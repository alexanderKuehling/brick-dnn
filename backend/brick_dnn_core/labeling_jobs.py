"""Suggestions from a finished training (labeling concept 4, 6.5, L5).

A finished run of the owner predicts the items of a label set that have no confirmed label:
the most likely class becomes a suggestion with its probability (``confidence``) and the gap
to the second class (``margin``, for "uncertain first"); regression suggests the number. It
runs as a :class:`LabelJob`:

- **Queue.** With a training worker (``BRICKDNN_TRAINING_WORKER``) the job waits until a worker
  has a free slot and no training is waiting: suggestions have the lowest priority of the
  queue (training_worker.py). Without a worker the web server starts it in a process of its
  own (``manage.py run_label_job``), at a low priority.
- **Limits.** At most ``label_suggest_items`` items of the plan per run (budgets.py); the
  compute counts as a prediction of who started it (``UsageRecord``), also when a limit
  stops the job. A job may use ``BRICKDNN_LABEL_JOB_CPU_MINUTES`` (default 30) of CPU time,
  never more than one training of the plan may use, nor than is left of a budget after what
  active trainings and jobs reserve (it reserves its own limit in turn). One job per account
  at a time; without a worker at most ``BRICKDNN_LABEL_JOB_PROCESSES`` job processes run on
  the web server.
- **Memory.** The job's process is the first the kernel stops when memory runs out
  (``oom_score_adj`` 1000, like trainings) and has an address-space limit
  (``BRICKDNN_LABEL_JOB_MEMORY_MB``).
- **Rules.** Suggestions never replace a confirmed label; a new run replaces old suggestions.
  Tables predict raw rows of the preparation's table (the run must have been trained on a
  dataset exported from that preparation); images go through the image prediction of the run,
  restricted to the classes of the set.
"""

from __future__ import annotations

import base64
import contextlib
import csv
import json
import logging
import math
import os
import re
import resource
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from datetime import timedelta
from pathlib import Path
from typing import Any

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext, gettext_noop

from . import budgets
from .budgets import Actor
from .models import Label, LabelJob, LabelSet, TrainingRun

logger = logging.getLogger(__name__)

# The CPU seconds a suggestion takes per item, for the estimate shown before it starts.
SECONDS_PER_ROW = 0.0005
SECONDS_PER_IMAGE = 0.01
# Images predicted at a time (predict.py reads at most this many files per request).
IMAGE_BATCH = 8
ITEM_COLUMN = "__brickdnn_item__"
ACTIVE = ("queued", "running")


class SuggestError(ValueError):
    """Suggestions cannot be made as asked; the message is for the user."""


def cpu_limit_seconds() -> float:
    return float(getattr(settings, "LABEL_JOB_CPU_MINUTES", 30)) * 60


class CpuLimitReached(BaseException):  # noqa: N818 (not an error of the job's code)
    """Raised in the job's process when it used its CPU time (SIGXCPU)."""


# --------------------------------------------------------------------------- #
# Which runs can suggest
# --------------------------------------------------------------------------- #


def _preprocessing(run: TrainingRun) -> dict[str, Any]:
    from .training_service import state_of

    return (state_of(run) or {}).get("preprocessing") or {}


def _class_names(run: TrainingRun) -> list[str] | None:
    from brickdnn.training import inference

    try:
        return inference.class_names(run.plan, _preprocessing(run))
    except Exception:
        return None


def check_run(label_set: LabelSet, run: TrainingRun) -> str | None:
    """Why ``run`` cannot suggest labels for ``label_set``, or None."""
    from brickdnn.training import inference

    from .training_service import weights_path

    if run.owner_id != label_set.owner_id:
        return gettext("Only your own trainings can suggest labels.")
    if run.status != "completed" or run.kind == "external" or weights_path(run) is None:
        return gettext("Choose a finished training with trained weights.")
    plan = run.plan if isinstance(run.plan, dict) else {}
    if label_set.kind == "segmentation":
        if not inference.is_segmentation(plan):
            return gettext("Masks are suggested by a segmentation network (one class per pixel).")
        from . import labeling_masks

        if not hasattr(labeling_masks, "suggest_masks"):
            return gettext("Masks cannot be suggested on this server yet.")
        return None
    if inference.is_segmentation(plan):
        return gettext("A segmentation network suggests masks, not classes.")
    try:
        kind = inference.kind_of(plan, _preprocessing(run))
    except inference.UnknownPreprocessing as exc:
        return str(exc)
    if label_set.kind == "images":
        if kind != "image":
            return gettext("This training did not learn from images.")
        names = set(_class_names(run) or [])
        shared = names & {c["name"] for c in label_set.classes}
        if len(shared) < 2:
            return gettext("This training knows fewer than two of the classes of these images.")
        return None
    # A table: raw rows of the preparation's table.
    if kind != "tabular":
        return gettext("This training did not learn from a table.")
    upload = run.upload
    if upload is None or upload.prepared_from_id != label_set.prep_id:
        return gettext(
            "Choose a training on a dataset made from this preparation: it prepares the rows "
            "of the table like its training data."
        )
    from . import raw_predictions

    if raw_predictions.frozen_dir(run) is None:
        return gettext(
            "This training cannot prepare raw rows (its dataset was made before that existed)."
        )
    task = plan.get("task")
    wanted = "regression" if label_set.task == "regression" else "classification"
    if task != wanted and wanted == "regression":
        return gettext("This training predicts classes; the labels are numbers (regression).")
    if task != wanted:
        return gettext("This training predicts numbers (regression); the labels are classes.")
    return None


def candidates(label_set: LabelSet) -> list[dict[str, Any]]:
    """The owner's finished runs that can suggest, newest first, with or without a reason."""
    runs = (
        TrainingRun.objects.filter(owner_id=label_set.owner_id, status="completed")
        .exclude(kind="external")
        .select_related("upload")
        .order_by("-finished_at", "-created_at")[:50]
    )
    result = []
    for run in runs:
        reason = check_run(label_set, run)
        if reason is None:
            result.append(
                {
                    "id": str(run.pk),
                    "name": run.name,
                    "finished_at": run.finished_at.isoformat() if run.finished_at else None,
                    "summary": run.summary,
                    "dataset": (run.dataset or {}).get("name"),
                }
            )
    return result


def items_to_suggest(label_set: LabelSet) -> list[str]:
    """Items without a confirmed label, in the set's order. Skipped items stay skipped, and
    rows of a table that have a target value of their own ("given") need no suggestion."""
    from .labeling import _given_items, all_items

    decided = set(
        Label.objects.filter(label_set=label_set, state__in=("confirmed", "skipped")).values_list(
            "item", flat=True
        )
    )
    if label_set.kind == "table":
        decided |= _given_items(label_set)
    return [item for item in all_items(label_set) if item not in decided]


def estimate(label_set: LabelSet, limit: int | None = None, user=None) -> dict[str, Any]:
    """How many items a run would predict, the plan's limit and the CPU time it takes."""
    waiting = len(items_to_suggest(label_set))
    plan_limit = budgets.plan_limit(user or label_set.owner, "label_suggest_items")
    count = waiting if limit is None else min(waiting, max(0, int(limit)))
    per_item = SECONDS_PER_ROW if label_set.kind == "table" else SECONDS_PER_IMAGE
    return {
        "items": count,
        "waiting": waiting,
        "plan_limit": int(plan_limit) if plan_limit is not None else None,
        "cpu_minutes": round(count * per_item / 60 + 0.05, 2),
    }


def estimate_ml(label_set: LabelSet, kind: Any, params: dict[str, Any]) -> float:
    """Roughly the CPU minutes a job of phase C takes (for the approval limit of API
    tokens): per item, more for images than for rows, the most with the pretrained model."""
    if label_set.kind == "table":
        per_item = 0.002
    elif params.get("run_id"):
        per_item = SECONDS_PER_IMAGE
    elif (params.get("embedding") or "auto") in ("auto", "pretrained"):
        from . import embedding_model

        per_item = 0.05 if embedding_model.available() else 0.002
    else:
        per_item = 0.002
    if kind == "errors":
        per_item *= 2
    return round(label_set.n_items * per_item / 60 + 0.05, 2)


# --------------------------------------------------------------------------- #
# Starting, the queue, the process
# --------------------------------------------------------------------------- #


def job_data(job: LabelJob) -> dict[str, Any]:
    """``LabelJob`` in frontend/src/api/types.ts."""
    return {
        "id": job.pk,
        "label_set": job.label_set_id,
        "kind": job.kind,
        "run": {"id": str(job.run_id), "name": job.run.name} if job.run_id else None,
        "status": job.status,
        "message": gettext(job.message) if job.message else job.message,
        "items": job.items,
        "result": job.result,
        "cpu_seconds": round(job.cpu_seconds, 2),
        "created_at": job.created_at.isoformat(),
        "started_at": job.started_at.isoformat() if job.started_at else None,
        "finished_at": job.finished_at.isoformat() if job.finished_at else None,
    }


def start(
    label_set: LabelSet, run: TrainingRun, actor: Actor, limit: int | None = None
) -> LabelJob:
    """Check everything and queue (or start) a suggestion job. Raises :class:`SuggestError`
    or a budget error (no compute left, more items than the plan allows)."""
    reason = check_run(label_set, run)
    if reason is not None:
        raise SuggestError(reason)
    if limit is not None and (not isinstance(limit, int) or isinstance(limit, bool) or limit < 1):
        raise SuggestError(gettext("limit must be a whole number of at least 1."))
    planned = estimate(label_set, limit, actor.user)
    if planned["items"] == 0:
        raise SuggestError(
            gettext("Every item has a confirmed label: there is nothing to suggest.")
        )
    budgets.check_plan_limit(
        actor.user,
        "label_suggest_items",
        planned["items"],
        "Your plan ({plan}) suggests at most {limit} items per run. Choose fewer, or label "
        "some first.",
    )
    with transaction.atomic():
        seconds = _admit(label_set, actor)
        job = LabelJob.objects.create(
            owner=label_set.owner,
            label_set=label_set,
            run=run,
            kind="suggest",
            items=planned["items"],
            params={
                "limit": planned["items"],
                "cpu_limit": seconds,
                "token": actor.token.pk if actor.token else None,
                "connection": actor.connection.pk if actor.connection else None,
            },
        )
    from .labeling import touch

    touch(label_set)
    launch(job)
    return job


def jobs_per_account() -> int:
    return max(1, int(getattr(settings, "LABEL_JOBS_PER_ACCOUNT", 1)))


def processes_without_worker() -> int:
    return max(1, int(getattr(settings, "LABEL_JOB_PROCESSES", 2)))


def _admit(label_set: LabelSet, actor: Actor) -> float:
    """Whether a new job of ``label_set`` may start now, and the CPU seconds it may use.
    Call inside a transaction: the owner's row is locked while the jobs are counted."""
    from django.contrib.auth import get_user_model

    get_user_model().objects.select_for_update().filter(pk=label_set.owner_id).first()
    if LabelJob.objects.filter(label_set=label_set, status__in=ACTIVE).exists():
        raise SuggestError(gettext("Something is being worked out for these data already."))
    if LabelJob.objects.filter(owner_id=label_set.owner_id, status__in=ACTIVE).count() >= (
        jobs_per_account()
    ):
        raise SuggestError(
            gettext(
                "A job of yours (suggestions, groups …) is already running. Wait until it has finished."
            )
        )
    if not settings.TRAINING_WORKER:
        expire_stale()
        if LabelJob.objects.filter(status="running").count() >= processes_without_worker():
            raise SuggestError(
                gettext("The server is busy with other jobs. Try again in a few minutes.")
            )
    # Like a training: the plan's limit per run and what is left of the budgets (after what
    # active trainings and jobs reserve); BudgetExceeded when too little is left.
    limit = budgets.run_limit(actor)
    seconds = cpu_limit_seconds()
    if limit.seconds is not None:
        seconds = min(seconds, limit.seconds)
    return round(seconds, 1)


# --------------------------------------------------------------------------- #
# More from few labels (labeling concept 4, phase C): groups, wrong labels, spreading
# --------------------------------------------------------------------------- #

ML_KINDS = ("groups", "errors", "semi")
SEMI_METHODS = ("spreading", "self_training")


def _ml_run(label_set: LabelSet, run_id: Any, user) -> TrainingRun | None:
    """The training whose outputs describe the images (optional)."""
    if run_id in (None, ""):
        return None
    if label_set.kind == "table":
        raise SuggestError(gettext("Table rows are compared by their columns; choose no training."))
    try:
        run = TrainingRun.objects.filter(pk=run_id, owner=user).first()
    except Exception:  # not a valid id
        run = None
    if run is None:
        raise SuggestError(gettext("This training does not exist (any more)."))
    reason = check_run(label_set, run)
    if reason is not None:
        raise SuggestError(reason)
    return run


def start_ml(label_set: LabelSet, kind: Any, actor: Actor, params: dict[str, Any]) -> LabelJob:
    """Queue work of phase C on ``label_set`` (``kind`` one of :data:`ML_KINDS`)."""
    from . import labeling_ml

    if kind not in ML_KINDS:
        raise SuggestError(gettext("kind must be one of %(join)s.") % {"join": ", ".join(ML_KINDS)})
    if label_set.kind == "segmentation":
        raise SuggestError(gettext("This works with classes and target values, not with masks."))
    run = _ml_run(label_set, params.get("run_id"), actor.user)
    clean: dict[str, Any] = {}
    if kind == "groups":
        count = params.get("count")
        if count not in (None, ""):
            if (
                isinstance(count, bool)
                or not isinstance(count, int)
                or not 2 <= count <= labeling_ml.MAX_GROUPS
            ):
                raise SuggestError(
                    gettext("count must be a whole number from 2 to %(max_groups)s.")
                    % {"max_groups": labeling_ml.MAX_GROUPS}
                )
            clean["count"] = count
    source = params.get("embedding") or "auto"
    if source not in ("auto", "pixels", "pretrained"):
        raise SuggestError(gettext('embedding must be "auto", "pixels" or "pretrained".'))
    if source == "pretrained":
        from . import embedding_model

        if not embedding_model.available():
            raise SuggestError(
                gettext("The pretrained model for photos is not set up on this server.")
            )
    clean["embedding"] = source
    if kind == "semi":
        method = params.get("method") or "spreading"
        if method not in SEMI_METHODS:
            raise SuggestError(gettext('method must be "spreading" or "self_training".'))
        clean["method"] = method
        # Suggestions like those of a training: the plan's items per run.
        waiting = len(items_to_suggest(label_set))
        budgets.check_plan_limit(
            actor.user,
            "label_suggest_items",
            waiting,
            "Your plan ({plan}) suggests at most {limit} items per run. Label some first, or "
            "get suggestions from a training with fewer items.",
        )
        clean["limit"] = waiting
    with transaction.atomic():
        seconds = _admit(label_set, actor)
        job = LabelJob.objects.create(
            owner=label_set.owner,
            label_set=label_set,
            run=run,
            kind=kind,
            items=label_set.n_items,
            params={
                **clean,
                "cpu_limit": seconds,
                "token": actor.token.pk if actor.token else None,
                "connection": actor.connection.pk if actor.connection else None,
            },
        )
    from .labeling import touch

    touch(label_set)
    launch(job)
    return job


def latest_result(label_set: LabelSet, kind: str) -> tuple[LabelJob, dict[str, Any]] | None:
    """The newest completed job of ``kind`` with its result, or None."""
    job = (
        LabelJob.objects.filter(label_set=label_set, kind=kind, status="completed")
        .exclude(result__isnull=True)
        .order_by("-finished_at", "-pk")
        .first()
    )
    return (job, job.result) if job is not None and isinstance(job.result, dict) else None


def insights(label_set: LabelSet) -> dict[str, Any]:
    """What the newest groups (and other work of phase C) found, without the long lists."""
    from . import embedding_model

    data: dict[str, Any] = {
        "groups": None,
        "errors": None,
        # Images can be compared by the pretrained model for photos (phase E).
        "pretrained": label_set.kind != "table" and embedding_model.available(),
    }
    found = latest_result(label_set, "groups")
    if found is not None:
        job, result = found
        data["groups"] = {
            "job": job.pk,
            "finished_at": job.finished_at.isoformat() if job.finished_at else None,
            "embedding": result.get("embedding"),
            "summary": result.get("summary") or [],
        }
    found = latest_result(label_set, "errors")
    if found is not None:
        job, result = found
        data["errors"] = {
            "job": job.pk,
            "finished_at": job.finished_at.isoformat() if job.finished_at else None,
            "embedding": result.get("embedding"),
            "checked": result.get("checked", 0),
            "flagged": (result.get("flagged") or [])[:200],
            "conflicts": (result.get("conflicts") or [])[:50],
            "count": len(flagged_items(result)),
        }
    return data


def flagged_items(result: dict[str, Any]) -> list[str]:
    """The items a search for wrong labels found: flagged labels first (the most doubtful
    first), then the rows of conflicting groups."""
    items = [str(entry["item"]) for entry in result.get("flagged") or []]
    for conflict in result.get("conflicts") or []:
        items.extend(str(item) for item in conflict.get("items") or [])
    return list(dict.fromkeys(items))


def _run_ml(job: LabelJob) -> dict[str, Any]:
    from . import labeling_ml
    from .labeling import all_items

    label_set, params = job.label_set, job.params or {}
    source = params.get("embedding") or "auto"
    try:
        if job.kind == "groups":
            return labeling_ml.groups(
                label_set, all_items(label_set), params.get("count"), job.run, source
            )
        if job.kind == "errors":
            return labeling_ml.disagreements(label_set, job.run, source)
        if job.kind == "semi":
            method = params.get("method") or "spreading"
            predictions = labeling_ml.semi_supervised(label_set, method, job.run, source)
            limit = params.get("limit")
            wanted = items_to_suggest(label_set)
            wanted = set(wanted[: int(limit)] if isinstance(limit, int) else wanted)
            predictions = {k: v for k, v in predictions.items() if k in wanted}
            source = "group" if method == "spreading" else "model"
            origin = "Label spreading" if method == "spreading" else "Self-training"
            return {
                **write_suggestions(label_set, None, predictions, source, origin),
                "method": method,
            }
    except labeling_ml.MlError as exc:
        raise SuggestError(str(exc)) from None
    raise SuggestError(gettext("Unknown job: %(kind)s.") % {"kind": job.kind})


def launch(job: LabelJob) -> None:
    """Without a training worker the web server starts the job's process itself; with one,
    a worker takes it when it has room (training_worker.py)."""
    if settings.TRAINING_WORKER:
        return
    start_process(job)


def command(job_id: int) -> list[str]:
    manage = Path(settings.BASE_DIR) / "manage.py"
    return [sys.executable, str(manage), "run_label_job", str(job_id)]


def start_process(job: LabelJob) -> subprocess.Popen:
    """The job's process, detached and at a low priority (it must not slow trainings)."""
    log = Path(tempfile.gettempdir()) / f"brickdnn-label-job-{job.pk}.log"
    with log.open("ab") as out:
        return subprocess.Popen(  # noqa: S603 (our own command)
            command(job.pk),
            stdout=out,
            stderr=subprocess.STDOUT,
            start_new_session=True,
            preexec_fn=lambda: os.nice(19) if hasattr(os, "nice") else None,  # noqa: PLW1509
        )


def claim(worker) -> LabelJob | None:
    """The oldest queued job for a worker, if no training waits (the lowest priority)."""
    from brickdnn.training import QUEUED

    if TrainingRun.objects.filter(status=QUEUED).exists():
        return None
    for job in LabelJob.objects.filter(status="queued").order_by("created_at", "pk")[:5]:
        taken = LabelJob.objects.filter(pk=job.pk, status="queued").update(
            status="running", worker=worker, started_at=timezone.now()
        )
        if taken:
            job.refresh_from_db()
            return job
    return None


def expire_stale(label_set: LabelSet | None = None) -> None:
    """Jobs whose process is long gone (the server restarted): they end as failed."""
    cutoff = timezone.now() - timedelta(seconds=2 * cpu_limit_seconds() + 660)
    stale = LabelJob.objects.filter(status="running", started_at__lt=cutoff)
    if label_set is not None:
        stale = stale.filter(label_set=label_set)
    stale.update(
        status="failed",
        message=STALE_MESSAGE,
        finished_at=timezone.now(),
    )


def finish_lost(job_id: int, message: str, cpu_seconds: float = 0.0) -> None:
    """A job whose process ended without saying how it went: it failed, and the CPU time its
    process used (measured by whoever waited for it) is billed, once."""
    ended = LabelJob.objects.filter(pk=job_id, status__in=ACTIVE).update(
        status="failed",
        message=message,
        finished_at=timezone.now(),
        cpu_seconds=max(0.0, float(cpu_seconds)),
    )
    if ended and cpu_seconds > 0:
        job = LabelJob.objects.select_related("run", "owner").get(pk=job_id)
        try:
            budgets.record_prediction(_actor(job), job.run, float(cpu_seconds))
        except Exception:
            logger.exception("Could not record the compute of label job %s", job_id)


def reap(process) -> tuple[bool, float]:
    """Whether the process of a job has ended, and the CPU seconds it used (its own and its
    children's, from the kernel): billed when the job could not end itself (a limit killed
    it)."""
    pid = getattr(process, "pid", None)
    if (
        isinstance(pid, int)
        and getattr(process, "returncode", None) is None
        and hasattr(os, "wait4")
    ):
        try:
            done, status, usage = os.wait4(pid, os.WNOHANG)
        except ChildProcessError:
            return process.poll() is not None, 0.0
        if done == 0:
            return False, 0.0
        process.returncode = os.waitstatus_to_exitcode(status)
        return True, float(usage.ru_utime + usage.ru_stime)
    return process.poll() is not None, 0.0


# --------------------------------------------------------------------------- #
# Making the suggestions (in the job's process)
# --------------------------------------------------------------------------- #


def run_job(job_id: int) -> LabelJob:
    """Do the job ``job_id`` (``manage.py run_label_job``): predict, write suggestions, count
    the compute. Never raises for a problem of the job: it ends ``failed`` with a message
    (in the language of the set's owner)."""
    from django.utils import translation

    from .languages import user_language

    job = LabelJob.objects.select_related("label_set", "run", "owner").get(pk=job_id)
    with translation.override(user_language(job.owner)):
        return _run_job(job)


def _run_job(job: LabelJob) -> LabelJob:
    if job.status not in ACTIVE:
        return job
    LabelJob.objects.filter(pk=job.pk).update(
        status="running", started_at=job.started_at or timezone.now()
    )
    started = time.process_time()
    try:
        result = suggest(job)
    except CpuLimitReached:
        minutes = format(round(job_cpu_limit(job) / 60, 1), "g")
        message = gettext(
            "Stopped: the job used the CPU time it may use (%(minutes)s CPU minutes)."
        ) % {"minutes": minutes}
        _end(job, "failed", message, started)
    except SuggestError as exc:
        _end(job, "failed", str(exc), started)
    except Exception:  # a bug must not leave the job running
        logger.exception("Label job %s failed", job.pk)
        _end(job, "failed", FAILED_MESSAGE, started)
    else:
        _end(job, "completed", "", started, result)
    job.refresh_from_db()
    return job


# Messages without values are stored in English and translated when they are shown
# (job_data); messages with values are written in the language of the set's owner.
FAILED_MESSAGE = gettext_noop(
    "The job failed because of an error on the server. Try it again later."
)
LOST_MESSAGE = gettext_noop("The job stopped unexpectedly. Start it again.")
STALE_MESSAGE = gettext_noop("The job did not finish (the server restarted). Start it again.")
# Paths of files on the server (absolute, of two parts or more): never shown to the user.
SERVER_PATH = re.compile(r"(?:[A-Za-z]:)?(?:[/\\][\w.@~+-]+){2,}[/\\]?")


def public_text(text: str) -> str:
    """A message of a library for the user: without paths of the server."""
    return SERVER_PATH.sub("…", text)


def job_cpu_limit(job: LabelJob) -> float:
    """The CPU seconds ``job`` may use (set when it started; older jobs: the setting)."""
    value = (job.params or {}).get("cpu_limit")
    return float(value) if isinstance(value, (int, float)) and value > 0 else cpu_limit_seconds()


def on_cpu_limit(signum, frame) -> None:
    raise CpuLimitReached


def _oom_file() -> Path:
    return Path("/proc/self/oom_score_adj")


def memory_limit_bytes() -> int | None:
    megabytes = float(getattr(settings, "LABEL_JOB_MEMORY_MB", 6144) or 0)
    return int(megabytes * 1024 * 1024) if megabytes > 0 else None


def prepare_process(cpu_seconds: float) -> None:
    """The job's own process (``manage.py run_label_job``) before it starts: the first to be
    killed when memory runs out, an address-space limit, and a CPU limit that raises
    :class:`CpuLimitReached` (SIGXCPU) so that the job still ends and is billed; the hard
    limit a minute later kills it, and the worker bills it then (:func:`reap`)."""
    with contextlib.suppress(OSError):  # Linux only
        _oom_file().write_text("1000\n")
    memory = memory_limit_bytes()
    if memory is not None:
        with contextlib.suppress(ValueError, OSError):
            resource.setrlimit(resource.RLIMIT_AS, (memory, memory))
    with contextlib.suppress(ValueError, OSError, AttributeError):
        signal.signal(signal.SIGXCPU, on_cpu_limit)
        soft = int(cpu_seconds) + 1
        resource.setrlimit(resource.RLIMIT_CPU, (soft, soft + 60))


def _end(
    job: LabelJob, status: str, message: str, started: float, result: dict | None = None
) -> None:
    seconds = max(0.0, time.process_time() - started)
    LabelJob.objects.filter(pk=job.pk).update(
        status=status,
        message=message,
        result=result,
        cpu_seconds=seconds,
        finished_at=timezone.now(),
    )
    if seconds > 0:
        try:
            budgets.record_prediction(_actor(job), job.run, seconds)
        except Exception:
            logger.exception("Could not record the compute of label job %s", job.pk)


def _actor(job: LabelJob) -> Actor:
    from .models import ApiToken, OAuthConnection

    params = job.params or {}
    token = ApiToken.objects.filter(pk=params.get("token")).first() if params.get("token") else None
    connection = (
        OAuthConnection.objects.filter(pk=params.get("connection")).first()
        if params.get("connection")
        else None
    )
    return Actor(job.owner, token=token, connection=connection)


def suggest(job: LabelJob) -> dict[str, Any]:
    if job.kind != "suggest":
        return _run_ml(job)
    label_set, run = job.label_set, job.run
    if run is None:
        raise SuggestError(gettext("The training was deleted."))
    reason = check_run(label_set, run)
    if reason is not None:
        raise SuggestError(reason)
    items = items_to_suggest(label_set)[: int((job.params or {}).get("limit") or job.items)]
    if label_set.kind == "table":
        predictions = _predict_rows(label_set, run, items)
    elif label_set.kind == "images":
        predictions = _predict_images(label_set, run, items)
    else:
        from .labeling_masks import suggest_masks

        return suggest_masks(label_set, run, items, job)
    return write_suggestions(label_set, run, predictions)


def write_suggestions(
    label_set: LabelSet,
    run: TrainingRun | None,
    predictions: dict[str, tuple[str, float | None, float | None]],
    source: str = "model",
    origin: str | None = None,
) -> dict[str, Any]:
    """Store ``{item: (value, confidence, margin)}`` as suggestions of ``run`` (or of
    ``source`` and ``origin`` without one): never over a confirmed label (rule 3), old
    suggestions are replaced."""
    from .labeling import changed, clean_classes

    with transaction.atomic():
        existing = {
            label.item: label
            for label in Label.objects.select_for_update().filter(
                label_set=label_set, item__in=list(predictions)
            )
        }
        if label_set.kind == "table" and label_set.task != "regression":
            names = [c["name"] for c in label_set.classes]
            new = sorted({v for v, _, _ in predictions.values()} - set(names))
            if new:
                label_set.classes = clean_classes([*names, *new], "table", label_set.classes)
                label_set.save(update_fields=["classes"])
        created, updated = [], []
        for item, (value, confidence, margin) in predictions.items():
            label = existing.get(item)
            if label is not None and label.state == "confirmed":
                continue
            fields = {
                "value": value,
                "state": "suggested",
                "source": source,
                "confidence": confidence,
                "margin": margin,
                "run": run,
                "origin": (run.name if run is not None else origin or "")[:120],
                "note": "",
                "updated_by": None,
            }
            if label is None:
                created.append(Label(label_set=label_set, item=item, **fields))
            else:
                for key, field_value in fields.items():
                    setattr(label, key, field_value)
                updated.append(label)
        Label.objects.bulk_create(created, batch_size=2000)
        Label.objects.bulk_update(updated, list(_FIELDS), batch_size=2000)
        changed(label_set)
    by_class: dict[str, int] = {}
    for value, _, _ in predictions.values():
        by_class[value] = by_class.get(value, 0) + 1
    return {"suggested": len(created) + len(updated), "by_class": by_class}


_FIELDS = (
    "value",
    "state",
    "source",
    "confidence",
    "margin",
    "run",
    "origin",
    "note",
    "updated_by",
)


def _top_two(probabilities: dict[str, float]) -> tuple[str, float, float]:
    ordered = sorted(probabilities.items(), key=lambda kv: kv[1], reverse=True)
    best, p1 = ordered[0]
    p2 = ordered[1][1] if len(ordered) > 1 else 0.0
    return best, p1, p1 - p2


def _predict_rows(
    label_set: LabelSet, run: TrainingRun, items: list[str]
) -> dict[str, tuple[str, float | None, float | None]]:
    """Raw rows of the table through the run's file prediction, with all class probabilities."""
    from brickdnn.training.predict_file import predict_file

    from . import predict_files
    from .labeling import _cell_key, _row_keys, table_of

    table = table_of(label_set)
    keys = _row_keys(table, label_set.key_column)
    wanted = set(items)
    rows = [i for i, key in enumerate(keys) if key in wanted]
    job = predict_files.describe(run)
    regression = job.get("task") == "regression"
    work = Path(tempfile.mkdtemp(prefix="brickdnn-suggest-"))
    try:
        source = work / "input.csv"
        frame = table.df.iloc[rows].copy()
        if label_set.target in frame.columns:
            frame = frame.drop(columns=[label_set.target])
        frame.insert(0, ITEM_COLUMN, [keys[i] for i in rows])
        frame.to_csv(source, index=False)
        job.update(
            {
                "input": str(source),
                "output": str(work / "result.csv"),
                "input_format": "raw",
                "options": {
                    "columns": [ITEM_COLUMN],
                    "output": "value" if regression else "probabilities",
                    "prediction_column": "brickdnn_prediction",
                },
                "max_rows": len(rows) + 1,
            }
        )
        try:
            predict_file(job)
        except Exception as exc:
            logger.warning("Label job: the rows could not be predicted", exc_info=True)
            raise SuggestError(
                gettext("The training could not predict the rows: %(reason)s")
                % {"reason": public_text(str(exc))[:300]}
            ) from None
        names = job.get("class_names") or []
        result: dict[str, tuple[str, float | None, float | None]] = {}
        with (work / "result.csv").open(newline="", encoding="utf-8") as handle:
            for record in csv.DictReader(handle):
                item = record.get(ITEM_COLUMN)
                if not item:
                    continue
                if regression:
                    value = record.get("brickdnn_prediction") or ""
                    try:
                        number = float(value)
                    except ValueError:
                        continue
                    if math.isfinite(number):
                        result[item] = (_cell_key(round(number, 6)), None, None)
                    continue
                probabilities = {}
                for name in names:
                    cell = record.get(name) or record.get(f"brickdnn_prediction_{name}") or ""
                    with contextlib.suppress(ValueError):
                        probabilities[str(name)] = float(cell)
                if probabilities:
                    best, confidence, margin = _top_two(probabilities)
                    result[item] = (best, round(confidence, 4), round(margin, 4))
        return result
    finally:
        shutil.rmtree(work, ignore_errors=True)


def _predict_images(
    label_set: LabelSet, run: TrainingRun, items: list[str]
) -> dict[str, tuple[str, float | None, float | None]]:
    """The images through the run's network, restricted to the classes of the set."""
    import numpy as np

    from brickdnn.training import inference
    from brickdnn.training.predict import load

    from .labeling_images import IMAGES, set_dir
    from .training_service import run_dir

    preprocessing = _preprocessing(run)
    names = _class_names(run) or []
    allowed = [i for i, name in enumerate(names) if name in {c["name"] for c in label_set.classes}]
    predictor = load(run_dir(run.pk))
    image = inference.image_request(preprocessing)
    folder = set_dir(label_set) / IMAGES
    result: dict[str, tuple[str, float | None, float | None]] = {}
    for start in range(0, len(items), IMAGE_BATCH):
        batch = items[start : start + IMAGE_BATCH]
        files = [base64.b64encode((folder / item).read_bytes()).decode() for item in batch]
        answer = predictor({"images": files, "image": image})
        outputs = np.asarray(answer["outputs"][0], dtype=float)
        if outputs.ndim == 1:
            outputs = outputs[:, None]
        if outputs.shape[1] == 1:  # binary: one logit
            p = 1 / (1 + np.exp(-outputs[:, 0]))
            outputs = np.stack([1 - p, p], axis=1)
        else:
            outputs = outputs - outputs.max(axis=1, keepdims=True)
            outputs = np.exp(outputs)
            outputs = outputs / outputs.sum(axis=1, keepdims=True)
        for item, row in zip(batch, outputs, strict=True):
            kept = {names[i]: float(row[i]) for i in allowed}
            total = sum(kept.values()) or 1.0
            kept = {k: v / total for k, v in kept.items()}
            best, confidence, margin = _top_two(kept)
            result[item] = (best, round(confidence, 4), round(margin, 4))
    return result


def jobs_of(label_set: LabelSet) -> list[dict[str, Any]]:
    expire_stale(label_set)
    jobs = LabelJob.objects.filter(label_set=label_set).select_related("run").order_by("-pk")[:5]
    return [job_data(job) for job in jobs]


def active_q() -> Q:
    return Q(status__in=ACTIVE)


def dump(job: LabelJob) -> str:
    return json.dumps(job_data(job))
