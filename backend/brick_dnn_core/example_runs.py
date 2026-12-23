"""The guest demo: finished trainings and a prepared table that visitors without an account
can look at (docs/training.md, "Examples for visitors").

They are real: an account of their own (:data:`USERNAME`, without a password, so nobody can
log in to it) owns a table of field trials (``example_data/field_trials.csv``, the same table
as in the pictures of the landing page) with a preparation and the dataset made from it, and
the trainings of :data:`SPECS`, which the training worker trains like anyone's. ``manage.py
seed_example_runs`` creates what is missing; the backend runs it when it starts (with
``BRICKDNN_EXAMPLE_RUNS=true``) and the cleanup service once a day, which also computes the
explanations the results page shows first once a training has finished.

What visitors may read is decided here and nowhere else (example_views.py only asks):

- runs of the examples account with ``example`` set (only the seed sets it) that finished
  successfully;
- the preparations and tables of the examples account, which only the seed writes.

Nothing else of any account is ever answered to a visitor, and nothing here can be changed
through the API: there is no login for the account.
"""

from __future__ import annotations

import logging
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.hashers import UNUSABLE_PASSWORD_PREFIX
from django.core.files.uploadedfile import SimpleUploadedFile
from django.db.models import OuterRef, Q, QuerySet, Subquery
from django.utils import timezone

from .models import DataPrep, Dataset, DataSource, TrainingRun, UserProfile

logger = logging.getLogger(__name__)

# The account that owns the examples. Nobody can register this name (serializers.py).
USERNAME = "brickdnn-examples"
EXAMPLE_DATA = Path(__file__).parent / "example_data"

TABLE_NAME = "Field trials 2021–2024"
PREP_NAME = "Field trials: high yield"
# The preparation of the landing page's pictures (frontend/landing/screenshots/setup.mjs).
PREP_STEPS = [
    {"id": "s1", "type": "drop_columns", "enabled": True, "params": {"columns": ["plot_id"]}},
    {
        "id": "s2",
        "type": "datetime_features",
        "enabled": True,
        "params": {
            "columns": ["sowing_date"],
            "parts": ["year", "dayofyear"],
            "drop_original": True,
        },
    },
    {
        "id": "s3",
        "type": "impute",
        "enabled": True,
        "params": {"columns": ["rainfall_mm", "seed_rate"], "strategy": "median"},
    },
    {
        "id": "s4",
        "type": "impute",
        "enabled": True,
        "params": {"columns": ["soil"], "strategy": "most_frequent"},
    },
    {
        "id": "s5",
        "type": "outliers",
        "enabled": True,
        "params": {"columns": ["nitrogen_kg_ha"], "method": "iqr", "iqr_k": 1.5, "action": "clip"},
    },
    {
        "id": "s6",
        "type": "encode",
        "enabled": True,
        "params": {"columns": ["site", "soil", "variety"], "method": "onehot"},
    },
]
PREP_SETTINGS = {
    "target": "high_yield",
    "task": "auto",
    "split": {"val": 0.15, "test": 0.15, "seed": 42, "stratify": True},
}

# The dataset of a spec that trains on the prepared table.
TABLE = "table"


@dataclass(frozen=True)
class ExampleSpec:
    """One example training. Its run is named like the example network it trains, so that a
    visitor who opens that network in the editor finds its results (the step bar matches
    unsaved networks by name)."""

    key: str
    # An example network (brickdnn/examples/<network>.json).
    network: str
    # A built-in dataset ({"kind": "builtin", "id": ...}) or TABLE.
    dataset: Any
    config: dict[str, Any] = field(default_factory=dict)


SPECS: tuple[ExampleSpec, ...] = (
    ExampleSpec(
        "cnn_mnist",
        "cnn_mnist",
        {"kind": "builtin", "id": "mnist"},
        {"epochs": 6, "batch_size": 64, "max_samples": 12000, "seed": 1, "patience": 3},
    ),
    ExampleSpec(
        "unet_shapes",
        "unet",
        {"kind": "builtin", "id": "shapes"},
        {"epochs": 14, "batch_size": 8, "learning_rate": 0.002, "seed": 2},
    ),
    ExampleSpec("boosting_field_trials", "gradient_boosting_classifier", TABLE, {"seed": 5}),
)
SPEC_KEYS = tuple(spec.key for spec in SPECS)


# --------------------------------------------------------------------------- #
# What visitors may read
# --------------------------------------------------------------------------- #


def enabled() -> bool:
    return bool(settings.EXAMPLE_RUNS)


def is_reserved(username: str) -> bool:
    return username.strip().casefold() == USERNAME.casefold()


def owner():
    """The examples account, or None. An account of that name that someone can log in to
    (a password, e.g. registered before the name was reserved) is never the owner: then no
    example is shown at all."""
    user = get_user_model().objects.filter(username=USERNAME).first()
    if user is None or user.has_usable_password():
        return None
    return user


def runs() -> QuerySet[TrainingRun]:
    """The example runs visitors may read: finished, of the examples account, marked by the
    seed, the newest of each example (one that was trained again replaces the one before).
    Newest first."""
    account = owner()
    if account is None:
        return TrainingRun.objects.none()
    finished = TrainingRun.objects.filter(owner=account, status="completed", example__in=SPEC_KEYS)
    newest = finished.filter(example=OuterRef("example")).order_by("-created_at").values("pk")[:1]
    return finished.filter(pk=Subquery(newest)).select_related("owner").order_by("-created_at")


def preps() -> QuerySet[DataPrep]:
    account = owner()
    if account is None:
        return DataPrep.objects.none()
    return DataPrep.objects.filter(owner=account).select_related("source", "owner")


def sources() -> QuerySet[DataSource]:
    account = owner()
    if account is None:
        return DataSource.objects.none()
    return DataSource.objects.filter(owner=account)


def account_q(path: str = "owner") -> Q:
    """Matches the examples account (``path``: the relation to the user). The automatic
    deletion of unused data and inactive accounts (retention.py) leaves it out: nobody logs in
    to it, and visitors look at its examples without leaving a trace."""
    prefix = f"{path}__" if path else ""
    return Q(
        **{
            f"{prefix}username": USERNAME,
            f"{prefix}password__startswith": UNUSABLE_PASSWORD_PREFIX,
        }
    )


# --------------------------------------------------------------------------- #
# Making them
# --------------------------------------------------------------------------- #


class SeedError(RuntimeError):
    """The examples cannot be made (the message says why)."""


def ensure_owner():
    """The examples account: made if missing, without a password and without limits."""
    User = get_user_model()
    user = User.objects.filter(username=USERNAME).first()
    if user is None:
        user = User(username=USERNAME, email="")
        user.set_unusable_password()
        user.save()
    elif user.has_usable_password():
        raise SeedError(
            f"An account named {USERNAME!r} exists that someone can log in to: it is not "
            "the examples account. Rename or delete it (Django admin), then run this again."
        )
    profile, _ = UserProfile.objects.get_or_create(user=user)
    profile.unlimited = True
    # It never gets the first-steps tutorial (nobody logs in).
    profile.tutorial_completed_at = profile.tutorial_completed_at or timezone.now()
    profile.save()
    return user


def ensure_table(user, log: Callable[[str], None]) -> Dataset | None:
    """The table of field trials, its preparation and the dataset made from it (None if data
    preparation is not available on this server)."""
    from . import data_service as data

    if data.unavailable_reason() is not None:
        log(f"Data preparation is not available: {data.unavailable_reason()}")
        return None
    source = DataSource.objects.filter(owner=user, name=TABLE_NAME).first()
    if source is None:
        log(f"Importing the table “{TABLE_NAME}”")
        content = (EXAMPLE_DATA / "field_trials.csv").read_bytes()
        upload = SimpleUploadedFile("field_trials.csv", content, content_type="text/csv")
        source = data.import_source(user, upload, {"name": TABLE_NAME})
    prep = DataPrep.objects.filter(owner=user, name=PREP_NAME).first()
    if prep is None:
        log(f"Creating the preparation “{PREP_NAME}”")
        prep = DataPrep.objects.create(
            owner=user,
            name=PREP_NAME,
            source=source,
            steps=data.clean_steps(PREP_STEPS),
            settings=data.clean_settings(PREP_SETTINGS),
        )
    return data.export_or_reuse(prep, PREP_NAME, user=user).dataset


def _graph(spec: ExampleSpec, dataset_ref: dict[str, Any], user) -> dict[str, Any]:
    """The example network with the fixes the training check proposes for the data (e.g.
    the number of features of the table)."""
    from brickdnn.examples import get_example

    from . import training_service as training

    graph = get_example(spec.network)["graph"]
    resolved = training.resolve_dataset(user, dataset_ref)
    fixes = {fix["node"]: fix["params"] for fix in training.check(graph, resolved).fixes}
    for node in graph["nodes"]:
        if node["id"] in fixes:
            node["params"] = {**node.get("params", {}), **fixes[node["id"]]}
    return graph


def _name(spec: ExampleSpec) -> str:
    from brickdnn.examples import get_example

    return get_example(spec.network)["name"]


@dataclass
class SeedResult:
    started: list[str] = field(default_factory=list)
    waiting: list[str] = field(default_factory=list)
    done: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    explained: int = 0


def seed(
    log: Callable[[str], None] = logger.info,
    *,
    wait: bool = False,
    explain: bool = True,
    timeout: float = 3600,
) -> SeedResult:
    """Make what is missing of the examples: the account, the table and the trainings of
    :data:`SPECS` (a training that failed or was stopped is started again). Runs that are
    still training are left alone. ``wait``: wait until every training has ended (they are
    started one after the other where the server trains only one at a time). ``explain``:
    compute the explanations of finished examples that the results page shows first."""
    from . import training_service as training

    result = SeedResult()
    user = ensure_owner()
    table = ensure_table(user, log)
    deadline = time.monotonic() + timeout
    for spec in SPECS:
        found = TrainingRun.objects.filter(owner=user, example=spec.key).exclude(
            status__in=("failed", "stopped")
        )
        run = found.order_by("-created_at").first()
        if run is not None:
            run = training.sync_run(run)
        if run is None or run.status in ("failed", "stopped"):
            if spec.dataset == TABLE and table is None:
                result.skipped.append(spec.key)
                continue
            ref = {"kind": "upload", "id": table.pk} if spec.dataset == TABLE else spec.dataset
            reason = training.unavailable_reason(_family(spec))
            if reason:
                log(f"{spec.key}: not started ({reason})")
                result.skipped.append(spec.key)
                continue
            try:
                run = training.start_run(
                    user, _name(spec), _graph(spec, ref, user), ref, spec.config
                )
            except training.TrainingBusy:
                log(f"{spec.key}: the server is busy, it starts next time")
                result.waiting.append(spec.key)
                continue
            except (
                training.TrainingInputError,
                training.TrainingUnavailable,
                training.IncompatibleNetwork,
            ) as exc:
                log(f"{spec.key}: cannot start ({exc})")
                result.skipped.append(spec.key)
                continue
            run.example = spec.key
            run.save(update_fields=["example"])
            log(f"{spec.key}: started “{run.name}” ({run.status})")
            result.started.append(spec.key)
        if wait:
            run = _wait(run, deadline, log)
        if run.status == "completed":
            result.done.append(spec.key)
            if explain:
                result.explained += explain_run(run, log)
        elif run.status in ("failed", "stopped"):
            log(f"{spec.key}: {run.status} ({run.message or 'no message'})")
            result.skipped.append(spec.key)
        else:
            result.waiting.append(spec.key)
    return result


def _family(spec: ExampleSpec) -> str:
    from brickdnn.examples import get_example

    from . import training_service as training

    return training.graph_family(get_example(spec.network)["graph"])


def _wait(run: TrainingRun, deadline: float, log: Callable[[str], None]) -> TrainingRun:
    from . import training_service as training

    reported = None
    while run.status in ("queued", "starting", "preparing", "running"):
        if time.monotonic() > deadline:
            log(f"{run.example}: still {run.status}, not waiting any longer")
            break
        if run.status != reported:
            log(f"{run.example}: {run.status} …")
            reported = run.status
        time.sleep(5)
        run = training.sync_run(TrainingRun.objects.get(pk=run.pk))
    return run


# --------------------------------------------------------------------------- #
# Explanations
# --------------------------------------------------------------------------- #

# Images the results page explains at first (frontend/src/explain/RunExplanations.tsx).
EXPLAINED_IMAGES = 3


def first_requests(run: TrainingRun, samples: list[dict[str, Any]] | None) -> list[dict]:
    """What the section "Explanation" of the results page asks for when it is opened: the
    importance of the features and the decision boundary of a tabular model; a few
    validation images of an image classifier (the first mistake and right ones)."""
    from . import explain_service as explaining

    info = explaining.available(run)
    if info["unavailable"] or info["demo"]:
        return []
    can = {m["id"] for m in info["methods"] if m["available"]}
    asked: list[dict[str, Any]] = []
    for method in ("permutation", "boundary"):
        if method in can:
            asked.append({"method": method})
    if info["kind"] == "image" and {"samples", "image"} <= can:
        asked.append({"method": "samples"})
        if samples:
            wrong = next((s for s in samples if s.get("correct") is False), None)
            right = [s for s in samples if s is not wrong][
                : EXPLAINED_IMAGES - 1 if wrong else EXPLAINED_IMAGES
            ]
            for sample in [*right, *([wrong] if wrong else [])]:
                asked.append({"method": "image", "sample": sample["index"]})
    return asked


def explain_run(run: TrainingRun, log: Callable[[str], None]) -> int:
    """Compute (once) the explanations the results page shows first; returns how many were
    new. Errors are logged, not raised: the page then offers to sign in for them."""
    from . import explain_service as explaining
    from . import training_service as training
    from .budgets import Actor

    made = 0
    samples: list[dict[str, Any]] | None = None
    done: set[str] = set()
    for _ in range(2):  # the images need the list of samples first
        for body in first_requests(run, samples):
            try:
                explanation = explaining.prepare(run, body)
                if explanation.key in done:
                    continue
                done.add(explanation.key)
                fresh = explaining.needs_process(explanation)
                answer = explaining.run_explanation(explanation, Actor(run.owner))
            except (
                training.TrainingUnavailable,
                training.TrainingInputError,
                training.PredictionUnavailable,
                training.PredictionFailed,
                training.TrainingBusy,
            ) as exc:
                log(f"{run.example}: no explanation {body} ({exc})")
                continue
            made += int(fresh)
            if body["method"] == "samples":
                samples = answer.get("samples") or []
        if samples is None:
            break
    if made:
        log(f"{run.example}: {made} explanation(s) computed")
    return made
