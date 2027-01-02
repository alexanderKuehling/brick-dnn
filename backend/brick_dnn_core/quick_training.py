"""A whole table project with one call: the MCP tool ``train_table``.

An AI assistant pays for every step with the whole conversation it reads again, so many small
tool calls cost far more tokens than the work they save. Here it makes one call and runs one
shell command:

1. ``train_table {target, train_file, predict_file, …}`` checks the options and answers with a
   command: curl sends the files to ``/api/quick-training/?key=…``, waits and prints a report.
2. The ``POST`` imports the table (Data tab), prepares it (dropped columns, new features, the
   fixes the readiness check offers), makes the training dataset and starts the first trainings.
3. Every ``GET`` does the next step that is due (:func:`advance`): the trainings that could not
   start yet, the search for the best model, the ensemble, the decision threshold, the most
   important features, the predictions. Until all is done it answers 503 with ``Retry-After``,
   which ``curl --retry`` follows; then 200 with the report, or 422 and why it failed.
4. ``GET …&get=predictions`` is the predicted file, ``…&get=validation`` the validation rows
   with what the chosen model says about them: most follow-up questions (what do the errors
   cost, where are they, how far off can it be) are answered from it without another training.

With ``model`` (the id in an earlier report) nothing is trained: the link takes a file and the
finished model predicts it.

Everything goes through the same functions as the single steps in the web app and over MCP:
the limits, budgets and rate limits of the account and of the token or app hold for every
training, and the data, the preparation and the runs are in the web app afterwards.

**The link** is a random key of which only a hash is stored. It takes the files once, within
:data:`UPLOAD_MINUTES`, works for at most :data:`KEEP_HOURS` hours, and gives the result as long
as the result of a predicted file is kept (an hour). It belongs to the token or app
that asked for it and ends with it (the foreign keys cascade; an expired or read-only token is
refused). The key is in the query string, which the access logs leave out.

**Approvals.** A token or app that must ask before every training asks once for the whole call
(approvals.py). With a limit in CPU minutes, trainings estimated above it are left out and the
report says so: they can be started, and approved, one by one with start_training.
"""

from __future__ import annotations

import contextlib
import hashlib
import json
import logging
import re
import secrets
import shlex
import shutil
import uuid
from datetime import timedelta
from pathlib import Path
from typing import Any

from django.conf import settings
from django.core.cache import cache
from django.core.files import File
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.http import FileResponse, HttpResponse
from django.urls import reverse
from django.utils import timezone
from rest_framework import permissions
from rest_framework.parsers import MultiPartParser
from rest_framework.request import Request
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle
from rest_framework.views import APIView

from brickdnn.training import ACTIVE_STATUSES

from . import approvals, budgets, ensembles, predict_files
from . import data_service as data
from . import explain_service as explaining
from . import mcp_data as data_answers
from . import quick_models as models
from . import training_service as training
from .budgets import Actor
from .ids import parse_id
from .models import DataPrep, DataSource, QuickTraining, TrainingRun
from .oauth import site_url
from .serializers import DataPrepSerializer
from .shared_data import visible_runs

logger = logging.getLogger(__name__)

FOLDER = "quick-training"
UPLOAD_MINUTES = 30
KEEP_HOURS = 24
# How long a client waits before it asks again, and how long the command keeps asking.
RETRY_SECONDS = 4
COMMAND_SECONDS = 570
# The split: no test rows (the hidden rows are those of the file to predict).
SPLIT = {"val": 0.2, "test": 0, "seed": 42, "stratify": True}
MAX_FEATURES = 20
MAX_IGNORED = 200
MAX_TRIALS = 50
# What means something else for a finished model, or nothing.
NOT_WITH_MODEL = (
    "features",
    "neural_networks",
    "boosting_models",
    "tune_trials",
    "ensemble",
)
# File names that are safe in the curl command (";" and "," mean something to curl -F).
FILE_NAME = re.compile(r"[\w .()+-]{1,120}")
# Problems fixed before the new features are computed (a formula needs numbers, not text).
EARLY_FIXES = ("numbers_as_text", "dates_as_text", "inconsistent_categories")
# Warnings fixed like errors: such columns only teach a model the rows by heart.
WARNINGS_FIXED = ("id_like", "constant")
MAX_FIX_ROUNDS = 12
TOP_FEATURES = 5
# The report names the columns of a step up to this many.
NAMED_COLUMNS = 4
MAX_COUNTED = 6
# Fewer empty rows than this may match the zeros of another column by chance.
MIN_ZERO_ROWS = 3
# What people also write instead of leaving a cell empty; the import takes "?", "-", "NA" ... as
# empty, but these may be real categories.
PLACEHOLDERS = ("--", "unknown", "missing", "not available", "unbekannt")
ENSEMBLE_SIZE = 4
# The part of the split that chose the model (0 train, 1 validation, 2 test).
VALIDATION = 1
# The columns validation.csv has besides those of the file.
PREDICTED, PROBABILITY = "predicted", "predicted_probability"
NEW_CALL = "Call train_table again."


# The usual names of coordinates in degrees.
PLACE = (("x", ("longitude", "long", "lon", "lng")), ("y", ("latitude", "lat")))


class QuickTrainingError(Exception):
    """It cannot be done as asked; the message says why (for the assistant)."""


class _Scope:
    def __init__(self, name: str):
        self.throttle_scope = name


def _allowed(request: Request, scope: str) -> bool:
    return ScopedRateThrottle().allow_request(request, _Scope(scope))


# --------------------------------------------------------------------------- #
# The options of a call
# --------------------------------------------------------------------------- #


def _name_list(value: Any, what: str, limit: int) -> list[str]:
    if value is None:
        return []
    if isinstance(value, str):
        value = [value]
    if not isinstance(value, list) or not all(isinstance(v, str) and v.strip() for v in value):
        raise QuickTrainingError(f"'{what}' must be a list of column names.")
    if len(value) > limit:
        raise QuickTrainingError(f"'{what}' takes at most {limit} columns.")
    return list(dict.fromkeys(value))


def _count(args: dict[str, Any], what: str, default: int, most: int) -> int:
    value = args.get(what)
    if value is None:
        return default
    if isinstance(value, bool) or not isinstance(value, int) or not 0 <= value <= most:
        raise QuickTrainingError(f"'{what}' must be a whole number from 0 to {most}.")
    return value


def _file_name(value: Any, what: str, suffixes: tuple[str, ...] | None) -> str:
    name = Path(value).name if isinstance(value, str) else ""
    if not FILE_NAME.fullmatch(name) or value != str(value).strip():
        raise QuickTrainingError(
            f"'{what}' must be the name of a file with letters, digits, spaces, dots and dashes."
        )
    if suffixes is not None and Path(name).suffix.lower() not in suffixes:
        raise QuickTrainingError(f"'{what}' must be one of: {', '.join(suffixes)}.")
    return name


def _features(value: Any) -> list[dict[str, str]]:
    if value is None:
        return []
    if not isinstance(value, dict) or len(value) > MAX_FEATURES:
        raise QuickTrainingError(
            f"'features' must be an object {{new column: formula}} with at most {MAX_FEATURES} "
            'entries, e.g. {"rooms_per_person": "rooms / persons"}.'
        )
    for name, formula in value.items():
        if not name.strip() or not isinstance(formula, str) or not formula.strip():
            raise QuickTrainingError(f"'features': the formula of '{name}' must be text.")
    return [{"name": name, "expression": formula} for name, formula in value.items()]


def _threshold(value: Any) -> str | float | None:
    if isinstance(value, str):
        value = value.strip("\"' ")  # assistants also send the text in quotes of its own
        with contextlib.suppress(ValueError):
            value = float(value)
    if value is None or value == "best_f1":
        return value
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not 0 < value < 1:
        raise QuickTrainingError("'threshold' must be 'best_f1' or a number between 0 and 1.")
    return float(value)


def _output_name(args: dict[str, Any], what: str) -> str | None:
    value = args.get(what)
    if value is None:
        return None
    if not isinstance(value, str) or not value.strip() or len(value) > 120:
        raise QuickTrainingError(f"'{what}' must be a column name.")
    return value.strip()


def _output_options(args: dict[str, Any]) -> dict[str, Any]:
    """What the files look like and where they go."""
    return {
        "keep_columns": _name_list(args.get("keep_columns"), "keep_columns", MAX_IGNORED),
        "prediction_column": _output_name(args, "prediction_column"),
        "probability_column": _output_name(args, "probability_column"),
        "folder": None if args.get("folder") is None else _folder_name(args["folder"]),
    }


def _folder_name(value: Any) -> str:
    """A folder next to the files. No paths: the command may only write below where it runs."""
    if not isinstance(value, str) or not FILE_NAME.fullmatch(value) or not value.strip(". "):
        raise QuickTrainingError(
            "'folder' must be the name of a folder with letters, digits, spaces, dots and dashes."
        )
    return value


def _model_options(args: dict[str, Any]) -> dict[str, Any]:
    """The options of a call that only applies a finished model."""
    try:
        model = uuid.UUID(args["model"])
    except (AttributeError, TypeError, ValueError):
        raise QuickTrainingError(
            "'model' must be the model id in the report of an earlier call."
        ) from None
    unused = [name for name in NOT_WITH_MODEL if args.get(name) not in (None, False, 0)]
    if unused:
        raise QuickTrainingError(
            f"'model' applies a finished model as it is. Leave out {', '.join(unused)}, or leave "
            "out 'model' to train."
        )
    if args.get("predict_file") is None:
        raise QuickTrainingError("'model' needs 'predict_file', the file to predict.")
    name = _file_name(args["predict_file"], "predict_file", predict_files.SUFFIXES)
    threshold = _threshold(args.get("threshold"))
    if isinstance(threshold, str):
        raise QuickTrainingError("With 'model', 'threshold' must be a number between 0 and 1.")
    return {
        "name": name,
        "model": str(model),
        "predict_file": name,
        "threshold": threshold,
        **_output_options(args),
    }


def parse_options(args: dict[str, Any]) -> dict[str, Any]:
    """The checked options of ``train_table``. Raises :class:`QuickTrainingError`."""
    if args.get("model") is not None:
        return _model_options(args)
    target = args.get("target")
    if not isinstance(target, str) or not target.strip():
        raise QuickTrainingError("'target' must be the name of the column to predict.")
    name = args.get("name")
    if name is not None and (not isinstance(name, str) or len(name.strip()) > 80):
        raise QuickTrainingError("'name' must be a text of at most 80 characters.")
    train_file = _file_name(args.get("train_file") or "train.csv", "train_file", None)
    if not data._known_suffix(train_file):
        raise QuickTrainingError(data.WRONG_FILE_MESSAGE)
    predict_file = args.get("predict_file")
    if predict_file is not None:
        predict_file = _file_name(predict_file, "predict_file", predict_files.SUFFIXES)
    options = {
        "name": (name or "").strip() or Path(train_file).stem,
        "target": target,
        "train_file": train_file,
        "predict_file": predict_file,
        "ignore": [c for c in _name_list(args.get("ignore"), "ignore", MAX_IGNORED) if c != target],
        "features": _features(args.get("features")),
        "neural_networks": _count(args, "neural_networks", 1, models.MAX_NETWORKS),
        "boosting_models": _count(args, "boosting_models", 3, models.MAX_BOOSTING),
        "tune_trials": _count(args, "tune_trials", 0, MAX_TRIALS),
        "ensemble": args.get("ensemble") is True,
        "threshold": _threshold(args.get("threshold")),
        **_output_options(args),
    }
    if not options["neural_networks"] and not options["boosting_models"]:
        raise QuickTrainingError("Train at least one model: neural_networks or boosting_models.")
    return options


# --------------------------------------------------------------------------- #
# Creating the link
# --------------------------------------------------------------------------- #


def _hash(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def create(request: Request, args: dict[str, Any]) -> dict[str, Any]:
    """Keep the options and return the command that does the rest."""
    reason = data.unavailable_reason()
    if reason is not None:
        raise QuickTrainingError(reason)
    if not settings.TRAINING_ENABLED:
        raise QuickTrainingError(training.DISABLED_REASON)
    options = parse_options(args)
    actor = Actor.of(request)
    if options.get("model") and _model_run(options, request.user) is None:
        raise QuickTrainingError(
            "There is no such model (any more). Train again without 'model', or look it up with "
            "list_training_runs."
        )
    # A call that reaches this point was approved if every training needs approval.
    options["approved"] = approvals.rule_for(actor).training_cpu_minutes == 0
    remove_expired()
    key = secrets.token_urlsafe(18)
    now = timezone.now()
    QuickTraining.objects.create(
        owner=request.user,
        api_token=actor.token,
        connection=actor.connection,
        key_hash=_hash(key),
        options=options,
        expires_at=now + timedelta(minutes=UPLOAD_MINUTES),
    )
    return {
        "command": command(f"{site_url(request)}{reverse('quick-training')}?key={key}", options)
    }


def _model_run(options: dict[str, Any], user) -> TrainingRun | None:
    return visible_runs(user).filter(pk=options["model"]).first()


def predictions_name(options: dict[str, Any]) -> str:
    """Another file with a finished model must not replace the predictions of the project."""
    if options.get("model"):
        return f"predictions_{Path(options['predict_file']).stem}.csv"
    return "predictions.csv"


def command(url: str, options: dict[str, Any]) -> str:
    folder_name = options.get("folder")

    def place(name: str) -> str:
        return shlex.quote(f"{folder_name}/{name}" if folder_name else name)

    sent = [("train", options.get("train_file")), ("predict", options["predict_file"])]
    files = " ".join(f"-F {shlex.quote(f'{field}=@{name}')}" for field, name in sent if name)
    curl = "curl -sS --fail-with-body"
    made = f"mkdir -p {shlex.quote(folder_name)} && " if folder_name else ""
    # Without -S: curl would print a line for every time it asks again.
    wait = f'curl -s --fail-with-body --retry 200 --retry-max-time {COMMAND_SECONDS} "$U"'
    predictions = place(predictions_name(options))
    look = f"wc -l {predictions} && head -n 3 {predictions}"
    # pipefail: a failed training must not look like a success because tee worked.
    steps = [f'set -o pipefail; U="{url}"; {made}{curl} {files} "$U"']
    if options.get("model"):
        return " && ".join([*steps, wait, f'{curl} "$U&get=predictions" -o {predictions}', look])
    steps.append(f"{wait} | tee {place('report.md')}")
    steps.append(f'{curl} "$U&get=validation" -o {place("validation.csv")}')
    if options["predict_file"]:
        steps.append(f'{curl} "$U&get=predictions" -o {predictions}')
        # What an assistant would otherwise look up with one more request.
        steps.append(f"wc -w {place('report.md')} && {look}")
    return " && ".join(steps)


# --------------------------------------------------------------------------- #
# The files of a quick training
# --------------------------------------------------------------------------- #


def folder(job_id: int) -> Path:
    return training.training_dir() / FOLDER / str(job_id)


def remove_expired() -> int:
    """Delete the links that are over, with their files."""
    count = 0
    for job in QuickTraining.objects.filter(expires_at__lt=timezone.now()):
        job.delete()
        count += 1
    return count


@receiver(post_delete, sender=QuickTraining)
def _delete_files(sender, instance: QuickTraining, **kwargs) -> None:
    shutil.rmtree(folder(instance.pk), ignore_errors=True)


def export_quick_trainings(user) -> dict[str, Any]:
    """For the export of the account's data (accounts.py)."""
    return {
        "quick_trainings": [
            {
                "options": job.options,
                "status": job.status,
                "report": job.report,
                "created_at": job.created_at.isoformat(timespec="seconds"),
                "expires_at": job.expires_at.isoformat(timespec="seconds"),
            }
            for job in QuickTraining.objects.filter(owner=user)
        ]
    }


# --------------------------------------------------------------------------- #
# Step 1: data, preparation, dataset
# --------------------------------------------------------------------------- #


def _as_written(source: DataSource, columns: list[str] | None = None) -> Any:
    """The rows of the file as text, or None if it is no plain CSV file with a header."""
    import pandas as pd

    info = data.source_info(source)
    path = data.original_file(source.pk)
    if info["format"] != "csv" or path is None or not info["header"] or info.get("compression"):
        return None
    return pd.read_csv(
        path,
        usecols=columns,
        dtype=str,
        sep=info["delimiter"],
        encoding=info["encoding"],
        keep_default_na=False,
        skipinitialspace=True,
    )


def _raw_labels(source: DataSource, target: str) -> dict[str, str] | None:
    """How a yes/no target is written in the file: ``{"0": "No", "1": "Yes"}``. The import
    reads such a column as true/false; people want their own words back."""
    try:
        written = _as_written(source, [target])
        if written is None:
            return None
        column = written[target].str.strip()
        typed = data._load_table(source).df[target]
    except Exception:  # an unusual file: true/false is right as well
        logger.info("No original labels for the target of source %s", source.pk, exc_info=True)
        return None
    if len(column) != len(typed):
        return None
    found: dict[str, str] = {}
    for key, value in (("0", False), ("1", True)):
        words = column[(typed == value).fillna(False).to_numpy(dtype=bool)].unique()
        if len(words) != 1:
            return None
        found[key] = str(words[0])
    return found


def _save_prep(request: Request, prep: DataPrep | None, body: dict[str, Any]) -> DataPrep:
    serializer = DataPrepSerializer(
        prep, data=body, partial=prep is not None, context={"request": request}
    )
    if not serializer.is_valid():
        raise QuickTrainingError(data_answers.serializer_message(serializer.errors))
    return serializer.save(owner=request.user) if prep is None else serializer.save()


def _preview(prep: DataPrep, user) -> dict[str, Any]:
    result = data.preview(prep, {"sample_rows": data.MIN_SAMPLE_ROWS}, user=user)
    for step, report in zip(prep.steps, result["steps"], strict=False):
        if report.get("status") == "error" and step.get("type") == "formula":
            name = (step.get("params") or {}).get("name")
            raise QuickTrainingError(f"features: '{name}': {report.get('error')}")
    return result


def _fix(request: Request, prep: DataPrep, early: bool) -> DataPrep:
    """Apply the fixes of the readiness check until nothing is left that it can fix."""
    for _round in range(MAX_FIX_ROUNDS):
        result = _preview(prep, request.user)
        chosen = []
        for fix, issue in data_answers.fixes_of(result["readiness"]).values():
            error = issue["severity"] == "error" or issue["code"] in WARNINGS_FIXED
            if issue["code"] in EARLY_FIXES if early else error:
                chosen.append(fix)
        if not chosen:
            return prep
        steps, prep_settings = list(prep.steps), None
        for fix in chosen:
            step = {"type": fix["type"], "params": dict(fix.get("params") or {})}
            if step in [{"type": s["type"], "params": s["params"]} for s in steps]:
                continue
            steps, _created = data_answers.insert_step(steps, step, reports=result["steps"])
            if isinstance(fix.get("settings"), dict):
                base = prep_settings or dict(prep.settings or {})
                prep_settings = data_answers.settings_from(fix["settings"], base)
        if len(steps) == len(prep.steps):
            return prep
        changes: dict[str, Any] = {"steps": steps}
        if prep_settings is not None:
            changes["settings"] = prep_settings
        prep = _save_prep(request, prep, changes)
    return prep


def _gaps(prep: DataPrep, user, target: str) -> list[str]:
    """What is empty in the file, or says so in words. Without it, a reader (and an assistant)
    cannot tell "nothing is missing" from "nobody looked"."""
    table = data._run(prep, user=user).result.table
    columns = [c for c in table.columns if c != target]
    empty = {c: int(table.df[c].isna().sum()) for c in columns}
    words: dict[str, dict[str, int]] = {}
    for column in columns:
        if table.kinds[column] not in ("categorical", "text"):
            continue
        values = table.df[column].dropna().astype(str).str.strip()
        for word, count in values[values.str.lower().isin(PLACEHOLDERS)].value_counts().items():
            words.setdefault(str(word), {})[column] = int(count)
    notes = ["no empty values ('?', '-' and NA count as empty)"]
    if any(empty.values()):
        notes = [f"empty ('?', '-' and NA count as empty): {_counted(empty)}"]
        if any(count and table.kinds[c] in ("categorical", "text") for c, count in empty.items()):
            notes.append("empty text stays a case of its own (none of the categories)")
    return notes + [f"'{word}' in {_counted(found)} is a category" for word, found in words.items()]


def _counted(counts: dict[str, int]) -> str:
    """``workclass (700), occupation (701)``, the columns with the most first if there are many."""
    found = [(column, count) for column, count in counts.items() if count]
    if len(found) > MAX_COUNTED:
        found.sort(key=lambda item: item[1], reverse=True)
    text = ", ".join(f"{column} ({count:,})" for column, count in found[:MAX_COUNTED])
    return text + (f" and {len(found) - MAX_COUNTED} more" if len(found) > MAX_COUNTED else "")


def _zeros(prep: DataPrep, user, target: str) -> dict[str, str]:
    """Number columns that are empty exactly where another number is 0, with that number, e.g.
    the total of customers with 0 months. Their value is 0; the median would invent one."""
    table = data._run(prep, user=user).result.table
    numbers = [c for c in table.columns if table.kinds[c] == "numeric" and c != target]
    zero = {c: (table.df[c] == 0).fillna(False).to_numpy(dtype=bool) for c in numbers}
    found = {}
    for column in numbers:
        missing = table.df[column].isna().to_numpy()
        if MIN_ZERO_ROWS <= missing.sum() < len(missing):
            reason = next((c for c in numbers if (zero[c] == missing).all()), None)
            if reason is not None:
                found[column] = reason
    return found


def _done(prep: DataPrep, user, options: dict[str, Any]) -> list[str]:
    """What the preparation did, in the words of its steps, with the columns if they are few.
    The report names the formulas and the columns left out itself."""
    notes = []
    for step, report in zip(prep.steps, _preview(prep, user)["steps"], strict=False):
        columns = (step.get("params") or {}).get("columns") or []
        known = bool(columns) and columns in ([options["target"]], options["ignore"])
        note = str(report.get("summary") or "").strip().removesuffix(".")
        if known or not note or step["type"] == "formula":
            continue
        if 0 < len(columns) <= NAMED_COLUMNS:
            note += f" ({', '.join(columns)})"
        notes.append(note)
    return notes


def _place(prep: DataPrep, user) -> dict[str, str] | None:
    """The coordinates of a table with a number to predict: what is nearby usually says more
    about it than any other column, and hardly any assistant gets it without leaking answers."""
    result = _preview(prep, user)
    if result["task"] != "regression":
        return None
    numbers = {
        c["name"].lower(): c["name"] for c in result["profile"]["columns"] if c["kind"] == "numeric"
    }
    found = {axis: next((numbers[n] for n in names if n in numbers), None) for axis, names in PLACE}
    return found if all(found.values()) else None


def _prepare(job: QuickTraining, request: Request, upload) -> dict[str, Any]:
    """Import, prepare and export the training table; what the later steps need to know."""
    options, user = job.options, request.user
    source = prep = None
    try:
        source = data.import_source(user, upload, {"name": options["name"]})
        kinds = {c["name"]: c["kind"] for c in source.columns}
        wanted = [options["target"], *options["ignore"]]
        absent = [name for name in wanted if name not in kinds]
        if absent:
            raise QuickTrainingError(
                f"{options['train_file']} has no column {', '.join(map(repr, absent))}. It has: "
                f"{', '.join(kinds)}."
            )
        steps: list[dict[str, Any]] = []
        if options["ignore"]:
            steps.append({"type": "drop_columns", "params": {"columns": options["ignore"]}})
        target = options["target"]
        labels = _raw_labels(source, target) if kinds[target] == "boolean" else None
        if labels:
            steps.append({"type": "cast", "params": {"columns": [target], "to": "categorical"}})
            steps.append(
                {"type": "replace_values", "params": {"columns": [target], "mapping": labels}}
            )
        prep = _save_prep(
            request,
            None,
            {
                "source": source.pk,
                "name": options["name"],
                "steps": data_answers.complete_steps(steps),
                "settings": {"target": target, "task": "auto", "split": SPLIT},
            },
        )
        prep = _fix(request, prep, early=True)
        gaps = _gaps(prep, user, target)
        zeros = _zeros(prep, user, target)
        new = [
            {"type": "impute", "params": {"columns": [c], "strategy": "constant", "fill_value": 0}}
            for c in zeros
        ]
        new += [{"type": "formula", "params": feature} for feature in options["features"]]
        place = _place(prep, user)
        if place:
            # Trees cut along the axes; the diagonals let them follow a coast or a border.
            x, y = (f"`{place[axis]}`" for axis in "xy")
            new += [
                {"type": "formula", "params": {"name": name, "expression": expression}}
                for name, expression in (("diagonal_1", f"{x} + {y}"), ("diagonal_2", f"{x} - {y}"))
            ]
            new.append({"type": "nearby_rows", "params": place})
        if new:
            steps = data_answers.complete_steps([*prep.steps, *new])
            prep = _save_prep(request, prep, {"steps": steps})
        prep = _fix(request, prep, early=False)
        notes = [*gaps, *_done(prep, user, options)]
        notes += [f"{c} was empty exactly where {zero} is 0" for c, zero in zeros.items()]
        dataset = data.export_or_reuse(prep, options["name"], user=user).dataset
    except (data.DataInputError, QuickTrainingError, budgets.BudgetError) as exc:
        # The assistant corrects its call and sends the file again: keep no half-done copy.
        for made in (prep, source):
            if made is not None:
                made.delete()
        if not isinstance(exc, data.DataInputError):
            raise
        errors = [i["message"] for i in exc.issues or [] if i.get("severity") == "error"]
        raise QuickTrainingError(" ".join(errors) or str(exc)) from None
    return {
        "source": source.pk,
        "prep": prep.pk,
        "dataset": dataset.pk,
        "rows": source.n_rows,
        "split": (dataset.info or {}).get("predefined_split"),
        "columns": [name for name in kinds if name != target],
        "notes": notes,
    }


# --------------------------------------------------------------------------- #
# Step 2: the trainings
# --------------------------------------------------------------------------- #


def _start(job: QuickTraining, request: Request, item: dict[str, Any]) -> bool:
    """Start one training; False: not now (the queue of the account is full)."""
    user, actor = request.user, Actor(request.user, job.api_token, job.connection)
    if not _allowed(request, "training"):
        item["error"] = "too many trainings were started recently"
        return True
    dataset = {"kind": "upload", "id": job.state["dataset"]}
    name = f"{job.options['name']}: {item['name']}"[:120]
    try:
        if item["kind"] == "ensemble":
            run = ensembles.create_ensemble(user, name, item["members"], actor=actor)
        else:
            args = {
                "graph": item["graph"],
                "dataset": dataset,
                "config": item["config"],
                "tuning": item.get("tuning"),
            }
            if not job.options.get("approved"):
                reason = approvals.training_needs_approval(user, actor, args)
                if reason is not None:
                    item["error"] = f"{reason} Start it with start_training to ask for it."
                    return True
            run = training.start_run(
                user, name, args["graph"], dataset, args["config"], args["tuning"], actor=actor
            )
    except training.TrainingBusy:
        return False
    except training.IncompatibleNetwork as exc:
        item["error"] = str(exc)
        return True
    except (budgets.BudgetError, training.TrainingUnavailable, training.TrainingInputError) as exc:
        item["error"] = getattr(exc, "message", None) or str(exc)
        return True
    item["run"] = str(run.pk)
    return True


def _runs(job: QuickTraining) -> dict[str, TrainingRun]:
    ids = [item["run"] for item in job.state["items"] if item.get("run")]
    return {str(r.pk): r for r in TrainingRun.objects.filter(owner_id=job.owner_id, pk__in=ids)}


def _work(job: QuickTraining, request: Request) -> bool:
    """Start what waits and look at what runs; True while something is still to do."""
    runs = _runs(job)
    training.sync_runs(TrainingRun.objects.filter(pk__in=list(runs), status__in=ACTIVE_STATUSES))
    runs = _runs(job)
    for item in job.state["items"]:
        if item.get("run") or item.get("error"):
            continue
        if not _start(job, request, item):
            return True
    runs = _runs(job)
    active = False
    for item in job.state["items"]:
        if not item.get("run") or any(item.get(k) for k in ("metrics", "checked", "error")):
            continue
        run = runs.get(item["run"])
        if run is None:
            item["error"] = "the run was deleted"
        elif run.status in ACTIVE_STATUSES:
            active = True
        else:
            run_state = training.state_of(run)
            if item["kind"] == "check":
                item["checked"] = models.cross_checked(run_state)
                if item["checked"] is None:
                    item["error"] = run.message or run.status
                continue
            item["metrics"] = models.metrics_of(run_state)
            item.update(models.found_settings(run_state))
            item["fit_cpu"] = models.fit_cpu(run.cpu_seconds or 0, run_state)
            usable = item["kind"] == "ensemble" or training.weights_path(run) is not None
            if item["metrics"] is None or not usable:
                item["metrics"] = None
                item["error"] = run.message or run.status
    return active


def _ranked(job: QuickTraining) -> list[dict[str, Any]]:
    done = [item for item in job.state["items"] if item.get("metrics")]
    return sorted(done, key=lambda item: item["metrics"]["rank"], reverse=True)


def _next_items(job: QuickTraining, user) -> list[dict[str, Any]]:
    """What to train after everything so far has finished: the search, then the ensemble and
    the cross-check."""
    options, state = job.options, job.state
    ranked = _ranked(job)
    if not ranked:
        return []
    if options["tune_trials"] and not state.get("tuned"):
        state["tuned"] = True
        allowed = budgets.plan_limit(user, "search_trials")
        trials = int(min(options["tune_trials"], allowed or options["tune_trials"]))
        return [models.search_item(ranked[0], trials, state["task"], state["binary"])]
    items: list[dict[str, Any]] = []
    if options["ensemble"] and not state.get("combined"):
        state["combined"] = True
        members = models.ensemble_members(ranked, ENSEMBLE_SIZE)
        if len(members) > 1:
            names = ", ".join(member["name"].split(" (")[0] for member in members)
            items.append(
                {
                    "kind": "ensemble",
                    "name": "Ensemble",
                    "settings": f"average of {names}",
                    "members": [member["run"] for member in members],
                }
            )
    if not state.get("cross_checked"):
        state["cross_checked"] = True
        check = models.check_item(ranked, state["split"] or [0, 0], state)
        if check:
            items.append(check)
    return items


# --------------------------------------------------------------------------- #
# Step 3: threshold, important features, predictions, report
# --------------------------------------------------------------------------- #


def _important(job: QuickTraining, run: TrainingRun, actor: Actor) -> list[str]:
    """The columns of the table whose shuffled values make the best single model worse most."""
    try:
        explanation = explaining.prepare(run, {"method": "permutation"})
        answer = explaining.run_explanation(explanation, actor)
    except (
        budgets.BudgetError,
        training.TrainingBusy,
        training.TrainingInputError,
        training.TrainingUnavailable,
        training.PredictionUnavailable,
        training.PredictionFailed,
    ):
        logger.info("No feature importance for run %s", run.pk, exc_info=True)
        return []
    return models.important_columns(answer, job.state["columns"], TOP_FEATURES)


def _predict_file(
    job: QuickTraining, run: TrainingRun, actor: Actor, names: tuple[str, str], fields: dict
) -> dict[str, Any]:
    """Predict one of the files in the folder of the job into another one."""
    given, made = names
    shown = job.options["predict_file"] if given == "input" else given
    with (folder(job.pk) / given).open("rb") as handle:
        summary = predict_files.predict(
            run, File(handle, name=shown), {"input_format": "raw", **fields}, actor
        )
    result, _name, _size = predict_files.open_result(run, summary["id"], job.owner)
    with result, (folder(job.pk) / made).open("wb") as out:
        shutil.copyfileobj(result, out)
    return summary


def _predict(job: QuickTraining, run: TrainingRun, actor: Actor) -> dict[str, Any]:
    options = job.options
    fields: dict[str, Any] = {
        "columns": json.dumps(options["keep_columns"]) if options["keep_columns"] else "all",
        "prediction_column": options["prediction_column"] or options.get("target"),
    }
    if job.state["binary"] and options["probability_column"]:
        fields["probability_column"] = options["probability_column"]
    return _predict_file(job, run, actor, ("input", "predictions.csv"), fields)


def _validation_rows(prep: DataPrep, user, target: str) -> Any:
    """The validation rows as they are in the file, with every column and their answer."""
    table = data._run(prep, user=user).result.before
    rows = table.df
    written = _as_written(prep.source)
    if written is not None and len(written) == len(rows):
        rows = written
    return rows[(table.split == VALIDATION) & table.df[target].notna().to_numpy()]


def _check_rows(job: QuickTraining, run: TrainingRun, actor: Actor) -> dict[str, Any] | None:
    """validation.csv: what the chosen model says about the rows it did not learn from."""
    place = folder(job.pk)
    place.mkdir(parents=True, exist_ok=True)
    try:
        prep = DataPrep.objects.select_related("source").get(pk=job.state["prep"])
        rows = _validation_rows(prep, job.owner, job.options["target"])
        found, most = len(rows), predict_files.max_rows(job.owner)
        if found > most:
            rows = rows.sample(most, random_state=0).sort_index()
        rows.to_csv(place / "validation-input.csv", index=False)
        fields = {"columns": "all", "prediction_column": PREDICTED}
        if job.state["binary"]:
            fields["probability_column"] = PROBABILITY
        _predict_file(job, run, actor, ("validation-input.csv", "validation.csv"), fields)
    except (
        DataPrep.DoesNotExist,
        data.DataInputError,
        budgets.BudgetError,
        training.TrainingInputError,
        training.TrainingUnavailable,
        training.PredictionUnavailable,
        training.PredictionFailed,
        predict_files.ResultGone,
    ):
        logger.info("No validation rows for quick training %s", job.pk, exc_info=True)
        return None
    finally:
        (place / "validation-input.csv").unlink(missing_ok=True)
    return {"rows": len(rows), "of": found, "plain": _plain_numbers(job, run)}


def _plain_numbers(job: QuickTraining, run: TrainingRun) -> str | None:
    from . import quick_numbers  # pandas: not needed to start the server

    regression = job.state["task"] == "regression"
    classes = None if regression else predict_files.describe(run)["class_names"] or []
    try:
        return quick_numbers.plain_numbers(
            quick_numbers.read(folder(job.pk) / "validation.csv"),
            job.options["target"],
            classes,
            PREDICTED,
            PROBABILITY,
        )
    except Exception:  # a sentence less is better than no report
        logger.exception("No plain numbers for quick training %s", job.pk)
        return None


def _apply(job: QuickTraining, request: Request) -> None:
    """Predict the file with a finished model; nothing is trained."""
    run = _model_run(job.options, request.user)
    if run is None:
        raise QuickTrainingError("The model was deleted.")
    job.state["binary"] = len(predict_files.describe(run)["class_names"] or []) == 2
    if job.options["threshold"] is not None:
        if not job.state["binary"]:
            raise QuickTrainingError("'threshold' needs a model for two classes.")
        run.decision_threshold = job.options["threshold"]  # for this file; the run is not saved
    actor = Actor(request.user, job.api_token, job.connection)
    done = _predict(job, run, actor)
    job.report = models.applied_report(job.options, run, done)
    job.status = "done"


def _finish(job: QuickTraining, request: Request) -> None:
    actor = Actor(request.user, job.api_token, job.connection)
    state, options = job.state, job.options
    ranked = _ranked(job)
    if not ranked:
        reasons = dict.fromkeys(f"{i['name']}: {i.get('error')}" for i in state["items"])
        raise QuickTrainingError("No training finished. " + " ".join(reasons))
    runs = _runs(job)
    best = ranked[0]
    run = runs[best["run"]]
    if state["binary"] and options["threshold"] is not None:
        value = options["threshold"]
        if value == "best_f1":
            value = best["metrics"].get("best_f1_threshold")
        if value is not None:
            run = training.set_decision_threshold(run, value)
            state["threshold"] = run.decision_threshold
    single = next((item for item in ranked if item["kind"] != "ensemble"), None)
    if single is not None:
        state["important"] = _important(job, runs[single["run"]], actor)
    if options["predict_file"]:
        state["predicted"] = _predict(job, run, actor)
    state["checked"] = _check_rows(job, run, actor)
    state["model"] = str(run.pk)
    job.report = models.report(job, ranked)
    job.status = "done"


def advance(job: QuickTraining, request: Request) -> None:
    """Do everything that is due now. The status is ``done`` or ``failed`` at the end."""
    try:
        if job.options.get("model"):
            _apply(job, request)
            return
        if _work(job, request):
            return
        following = _next_items(job, request.user)
        if following:
            job.state["items"] += following
            _work(job, request)
            return
        _finish(job, request)
    except training.TrainingBusy:
        return  # all prediction slots are taken: the next request tries again
    except budgets.BudgetError as exc:
        _fail(job, exc.message)
    except (
        QuickTrainingError,
        training.TrainingInputError,
        training.TrainingUnavailable,
        training.PredictionUnavailable,
        training.PredictionFailed,
        predict_files.ResultGone,
    ) as exc:
        _fail(job, str(exc))
    finally:
        if job.status in ("done", "failed"):
            # The result of a predicted file is kept equally long, whoever asked for it.
            (folder(job.pk) / "input").unlink(missing_ok=True)
            job.expires_at = timezone.now() + timedelta(seconds=predict_files.keep_seconds())
        job.save(update_fields=["state", "status", "report", "expires_at"])


def _fail(job: QuickTraining, message: str) -> None:
    job.status = "failed"
    ranked = _ranked(job) if job.state.get("items") else []
    job.report = message + (f"\n\n{models.report(job, ranked)}" if ranked else "")


# --------------------------------------------------------------------------- #
# The link
# --------------------------------------------------------------------------- #


def _text(text: str, status: int = 200, retry: int | None = None) -> HttpResponse:
    response = HttpResponse(
        f"{text}\n" if text else "", status=status, content_type="text/plain; charset=utf-8"
    )
    response["Cache-Control"] = "no-store"
    response["X-Content-Type-Options"] = "nosniff"
    if retry is not None:
        response["Retry-After"] = str(retry)
        response._has_been_logged = True  # waiting is normal: no "Service Unavailable" in the log
    return response


def _find(key: Any) -> QuickTraining | None:
    """The quick training of a link that still holds."""
    if not isinstance(key, str) or not key:
        return None
    job = (
        QuickTraining.objects.select_related("owner", "api_token", "connection__client")
        .filter(key_hash=_hash(key), expires_at__gt=timezone.now(), owner__is_active=True)
        .first()
    )
    if job is None:
        return None
    agent = job.connection or job.api_token
    if agent is not None and agent.read_only:
        return None
    token = job.api_token
    if token is not None and token.expires_at is not None and token.expires_at <= timezone.now():
        return None
    return job


@contextlib.contextmanager
def _claimed(job: QuickTraining):
    """One request at a time works on a quick training (the others are told to wait)."""
    key = f"brickdnn-quick-training:{job.pk}"
    mine = cache.add(key, "busy", timeout=settings.TRAINING_PREDICT_FILE_TIMEOUT + 300)
    try:
        yield mine
    finally:
        if mine:
            cache.delete(key)


class QuickTrainingView(APIView):
    """``POST``/``GET /api/quick-training/?key=…``: the link of a ``train_table`` call."""

    authentication_classes: list = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AnonRateThrottle]
    parser_classes = [MultiPartParser]

    def _job(self, request: Request) -> QuickTraining | None:
        job = _find(request.query_params.get("key"))
        if job is not None:
            request.user = job.owner  # the rate limits count for the link's user
        return job

    def post(self, request: Request) -> HttpResponse:
        job = self._job(request)
        if job is None:
            return _text(f"This link is invalid or has expired. {NEW_CALL}", 403)
        with _claimed(job) as mine:
            job.refresh_from_db()
            if not mine or job.status != "waiting":
                return _text("This link already has its files. Ask it for the report.", 409)
            return self._upload(job, request)

    def _upload(self, job: QuickTraining, request: Request) -> HttpResponse:
        limit = data.max_upload_bytes() + predict_files.max_bytes() + 64 * 1024
        if int(request.META.get("CONTENT_LENGTH") or 0) > limit:
            return _text("The files are too large.", 413)
        if not _allowed(request, "uploads"):
            return _text("Too many files were uploaded recently. Try again later.", 429)
        table, rows = request.FILES.get("train"), request.FILES.get("predict")
        options = job.options
        trains = not options.get("model")
        if (table is None) == trains or (rows is None) != (options["predict_file"] is None):
            return _text("Send the files as in the command of train_table.", 400)
        if rows is not None and rows.size > predict_files.max_bytes():
            return _text(predict_files.too_large_message(), 413)
        if not trains:
            return self._begin(job, request, {}, rows)
        table.name = options["train_file"]
        try:
            state = _prepare(job, request, table)
            info = TrainingDataset(state["dataset"], request.user)
            state.update(task=info.task, binary=info.binary)
            state["items"] = models.first_items(
                options["neural_networks"], options["boosting_models"], info
            )
        except QuickTrainingError as exc:
            # The link stays open: the same call may be tried with other files.
            return _text(str(exc), 422)
        except budgets.BudgetError as exc:
            return _text(exc.message, 403)
        return self._begin(job, request, state, rows)

    def _begin(self, job: QuickTraining, request: Request, state: dict, rows) -> HttpResponse:
        """Keep the rows to predict and start."""
        if rows is not None:
            target = folder(job.pk)
            target.mkdir(parents=True, exist_ok=True)
            with (target / "input").open("wb") as out:
                for chunk in rows.chunks():
                    out.write(chunk)
        job.state, job.status = state, "training"
        job.expires_at = timezone.now() + timedelta(hours=KEEP_HOURS)
        job.save(update_fields=["state", "status", "expires_at"])
        advance(job, request)
        return _text("")

    def get(self, request: Request) -> HttpResponse | FileResponse:
        job = self._job(request)
        if job is None:
            return _text(f"This link is invalid or has expired. {NEW_CALL}", 403)
        if job.status == "waiting":
            return _text("Send the files first (the first command of train_table).", 409)
        if job.status == "training":
            with _claimed(job) as mine:
                if mine:
                    job.refresh_from_db()
                    if job.status == "training":
                        advance(job, request)
            if job.status == "training":
                return _text("", 503, retry=RETRY_SECONDS)
        if job.status == "failed":
            return _text(job.report, 422)
        wanted = request.query_params.get("get")
        if wanted not in ("predictions", "validation"):
            return _text(job.report)
        path = folder(job.pk) / f"{wanted}.csv"
        if not path.is_file():
            if wanted == "validation":
                return _text("")  # the report says so; the command goes on
            return _text("There are no predictions: the call had no predict_file.", 404)
        response = FileResponse(path.open("rb"), content_type="text/csv", as_attachment=True)
        response["Cache-Control"] = "no-store"
        return response


class TrainingDataset:
    """What the first models depend on: the task, the classes and the feature columns."""

    def __init__(self, dataset_id: int, user):
        resolved = training.resolve_dataset(user, {"kind": "upload", "id": parse_id(dataset_id)})
        info = resolved.info
        self.features = int(info.num_features or 0)
        self.classes = list(info.class_names or [])
        self.task = "classification" if self.classes else "regression"
        self.binary = len(self.classes) == 2
        self.rows = int((info.predefined_split or [info.num_samples or 0])[0])
