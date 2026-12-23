"""Labeling data in the step Data (docs/labeling.md, docs/design/labeling-concept.md).

A :class:`LabelSet` is data that is being labeled:

- ``table``: the rows of the source table of a data preparation whose target is missing.
  An item is a row: the value of its key column, or its row number in the table. The labels
  reach training through the preparation step "Apply labels" (``apply_labels``).
- ``images``: uploaded images without classes. An item is the path of an image in the set.
  A training dataset made from it is a list of images and classes over the same files.
- ``segmentation``: images that get a mask (a class for every pixel; 255 = not labeled).

The data is never changed; :class:`Label` rows (one per item that has a label) live next to
it. Every endpoint (labeling_views.py) only finds the label sets of the logged-in account:
other accounts get 404 for them, their items, images and files.
"""

from __future__ import annotations

import contextlib
import math
import re
import shutil
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from django.conf import settings
from django.db import transaction
from django.db.models import Count, F, Q, QuerySet
from django.db.models.signals import post_delete
from django.dispatch import receiver
from django.utils import timezone
from django.utils.translation import gettext, gettext_lazy

from .models import DataPrep, Label, LabelSet, TrainingRun
from .retention import TOUCH_INTERVAL

# Labels written in one request at most.
MAX_LABELS_PER_REQUEST = 500
# Classes of a label set at most (the training reads up to 1000 classes as well).
MAX_CLASSES = 1000
MAX_CLASS_NAME = 100
MAX_VALUE = 255
MAX_NAME = 120
MAX_GUIDELINES = 10000
# Items listed per page at most.
MAX_PAGE = 200
DEFAULT_PAGE = 50
# Cells shown per row and characters per cell in a listing of table rows.
MAX_ROW_COLUMNS = 60
MAX_CELL_CHARS = 2000
# Masks: the pixel value of "not labeled" (the training ignores such pixels).
IGNORE_VALUE = 255
STATES = ("suggested", "confirmed", "skipped")
# Filters of the item list: "open" (no label), a state, "given" (a table row whose target
# has a value in the data and no label), or everything.
FILTERS = ("all", "open", "given", *STATES)
COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
# Colors of new classes, in turn (readable on light and dark backgrounds, see tokens).
PALETTE = (
    "#e8590c",
    "#1c7ed6",
    "#2f9e44",
    "#ae3ec9",
    "#f08c00",
    "#0c8599",
    "#c2255c",
    "#5f3dc4",
    "#66a80f",
    "#868e96",
)

NOT_FOUND = gettext_lazy("This label set does not exist (any more).")


def grouped(value: int | float) -> str:
    """A whole number for a message, grouped as the language writes it (20,000 / 20.000)."""
    from django.utils.formats import number_format

    return number_format(value, force_grouping=True)


class LabelingError(ValueError):
    """A request that cannot be done as asked; the message is for the user."""


def labelsets_dir() -> Path:
    return Path(settings.TRAINING_DIR) / "labelsets"


def set_dir(set_id: int) -> Path:
    return labelsets_dir() / str(set_id)


def owned(user) -> QuerySet[LabelSet]:
    """The label sets of ``user``: the only ones any endpoint finds."""
    if user is None or not user.is_authenticated:
        return LabelSet.objects.none()
    return LabelSet.objects.filter(owner=user)


def touch(label_set: LabelSet) -> None:
    """Remember that the label set was used now (at most once per TOUCH_INTERVAL); a use
    also ends a warning that it would be deleted."""
    now = timezone.now()
    last = label_set.last_used_at
    if label_set.pk is None or (last is not None and now - last < TOUCH_INTERVAL):
        return
    LabelSet.objects.filter(pk=label_set.pk).update(last_used_at=now, deletion_warned_at=None)
    label_set.last_used_at = now
    label_set.deletion_warned_at = None


def changed(label_set: LabelSet) -> None:
    """Count a change of the labels or classes: the version goes up (it is part of the
    fingerprint of datasets made from the set) and the set counts as used."""
    now = timezone.now()
    LabelSet.objects.filter(pk=label_set.pk).update(
        version=F("version") + 1, updated_at=now, last_used_at=now, deletion_warned_at=None
    )
    label_set.refresh_from_db(fields=["version", "updated_at", "last_used_at"])
    label_set.deletion_warned_at = None


# --------------------------------------------------------------------------- #
# Names, classes, guidelines
# --------------------------------------------------------------------------- #


def clean_name(value: Any, default: str = "") -> str:
    if value is None:
        value = default
    if not isinstance(value, str):
        raise LabelingError(gettext("The name must be text."))
    name = value.strip() or default
    if not name:
        raise LabelingError(gettext("Enter a name."))
    if len(name) > MAX_NAME:
        raise LabelingError(
            gettext("The name can be at most %(max_name)s characters long.")
            % {"max_name": MAX_NAME}
        )
    return name


def clean_guidelines(value: Any) -> str:
    if value is None:
        return ""
    if not isinstance(value, str):
        raise LabelingError(gettext("The notes on the classes must be text."))
    if len(value) > MAX_GUIDELINES:
        raise LabelingError(
            gettext("The notes can be at most %(max_guidelines)s characters long.")
            % {"max_guidelines": grouped(MAX_GUIDELINES)}
        )
    return value.strip()


def class_text(value: Any, what: str | None = None) -> str:
    """A class name or a value as stored: trimmed text without line breaks."""
    what = what or gettext("A class")
    if isinstance(value, bool):
        value = "true" if value else "false"
    elif isinstance(value, (int, float)) and not isinstance(value, bool):
        if not math.isfinite(float(value)):
            raise LabelingError(gettext("%(what)s must be a finite number.") % {"what": what})
        value = _number_text(float(value))
    if not isinstance(value, str):
        raise LabelingError(gettext("%(what)s must be text or a number.") % {"what": what})
    text = " ".join(value.split())
    if not text:
        raise LabelingError(gettext("%(what)s cannot be empty.") % {"what": what})
    if len(text) > MAX_CLASS_NAME:
        raise LabelingError(
            gettext("%(what)s can be at most %(max_class_name)s characters long.")
            % {"what": what, "max_class_name": MAX_CLASS_NAME}
        )
    return text


def _number_text(number: float) -> str:
    """``3.0`` -> ``"3"``, ``2.5`` -> ``"2.5"`` (as class names of numbers are written)."""
    if number.is_integer() and abs(number) < 1e15:
        return str(int(number))
    return repr(number)


def clean_classes(value: Any, kind: str, old: list[dict[str, Any]] | None = None) -> list[dict]:
    """Validate ``[{"name", "color"?, "id"?}]``: unique names, at most MAX_CLASSES. New
    classes get the next free id and a color; for masks the id is the pixel value (0–254)."""
    if not isinstance(value, list):
        raise LabelingError(gettext("The classes must be a list."))
    limit = IGNORE_VALUE if kind == "segmentation" else MAX_CLASSES
    if len(value) > limit:
        raise LabelingError(
            gettext("A label set can have at most %(limit)s classes.") % {"limit": grouped(limit)}
        )
    old_ids = {c.get("name"): c.get("id") for c in old or []}
    result: list[dict[str, Any]] = []
    seen: set[str] = set()
    used_ids: set[int] = set()
    for entry in value:
        if isinstance(entry, str):
            entry = {"name": entry}
        if not isinstance(entry, dict):
            raise LabelingError(gettext("Every class needs a name."))
        name = class_text(entry.get("name"), gettext("A class name"))
        if name.casefold() in seen:
            raise LabelingError(gettext("The class “%(name)s” is there twice.") % {"name": name})
        seen.add(name.casefold())
        color = entry.get("color")
        if color is not None and (not isinstance(color, str) or not COLOR.match(color)):
            raise LabelingError(
                gettext("The color of “%(name)s” must look like #1c7ed6.") % {"name": name}
            )
        cid = entry.get("id", old_ids.get(name))
        if cid is not None and (
            not isinstance(cid, int) or isinstance(cid, bool) or not 0 <= cid < limit
        ):
            raise LabelingError(
                gettext("The id of “%(name)s” must be a whole number below %(limit)s.")
                % {"name": name, "limit": limit}
            )
        if cid in used_ids:
            cid = None
        result.append({"name": name, "color": color, "id": cid})
        if cid is not None:
            used_ids.add(cid)
    free = (i for i in range(limit) if i not in used_ids)
    for number, entry in enumerate(result):
        if entry["id"] is None:
            entry["id"] = next(free)
        if entry["color"] is None:
            entry["color"] = PALETTE[number % len(PALETTE)]
        entry["key"] = str((number + 1) % 10) if number < 10 else None
    return result


def class_names(label_set: LabelSet) -> list[str]:
    return [c["name"] for c in label_set.classes or []]


# --------------------------------------------------------------------------- #
# Creating label sets
# --------------------------------------------------------------------------- #


def table_of(label_set_or_prep: LabelSet | DataPrep):
    """The source table (brickdnn.data.table.Table) of a table label set or preparation."""
    from . import data_service

    prep = label_set_or_prep.prep if isinstance(label_set_or_prep, LabelSet) else label_set_or_prep
    if prep is None:
        raise LabelingError(gettext("This label set has no table."))
    try:
        return data_service.source_table(prep.source)
    except data_service.DataInputError as exc:
        raise LabelingError(str(exc)) from None


def _row_keys(table, key_column: str) -> list[str]:
    """The item of every row of ``table``: the key column's value as text, or the row
    number. Raises if the key column has empty or repeated values."""
    if not key_column:
        return [str(i) for i in range(table.n_rows)]
    if key_column not in table.kinds:
        raise LabelingError(
            gettext("There is no column “%(key_column)s” in the table.")
            % {"key_column": key_column}
        )
    series = table.df[key_column]
    if series.isna().any():
        raise LabelingError(
            gettext(
                "The column “%(key_column)s” has empty cells, so it cannot name the rows. Choose another column or none (then the row numbers name them)."
            )
            % {"key_column": key_column}
        )
    keys = [_cell_key(v) for v in series.tolist()]
    if len(set(keys)) != len(keys):
        raise LabelingError(
            gettext(
                "The column “%(key_column)s” has values that repeat, so it cannot name the rows. Choose a column with a different value in every row, or none."
            )
            % {"key_column": key_column}
        )
    if any(len(key) > 255 for key in keys):
        raise LabelingError(
            gettext("The values of “%(key_column)s” are too long to name the rows.")
            % {"key_column": key_column}
        )
    return keys


def _cell_key(value: Any) -> str:
    if isinstance(value, float) and value.is_integer():
        return _number_text(value)
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _table_task(prep: DataPrep, table, target: str) -> str:
    """ "classification" or "regression" for the target of a table label set."""
    task = (prep.settings or {}).get("task")
    if task in ("classification", "regression"):
        return task
    if target in table.kinds:
        from brickdnn.data.pipeline import resolve_task

        resolved = resolve_task(table, {**(prep.settings or {}), "target": target})
        if resolved in ("classification", "regression"):
            return resolved
    return "classification"


def create_table_set(user, prep: DataPrep, body: dict[str, Any]) -> LabelSet:
    """A label set for the rows of ``prep``'s table: ``{"name"?, "key_column"?, "target"?,
    "task"?}``. The target is the preparation's unless another (possibly new) column is
    named; with a new one the preparation's target becomes it."""
    if prep.owner_id != user.pk:
        raise LabelingError(gettext("Only the owner of a data preparation can label its rows."))
    table = table_of(prep)
    target = body.get("target") or (prep.settings or {}).get("target") or ""
    if not isinstance(target, str) or not target.strip():
        raise LabelingError(gettext("Choose the target column to label, or name a new one."))
    target = target.strip()
    if len(target) > 200:
        raise LabelingError(gettext("The name of the target column is too long."))
    key_column = body.get("key_column") or ""
    if not isinstance(key_column, str):
        raise LabelingError(gettext("The key column must be the name of a column."))
    if key_column and key_column == target:
        raise LabelingError(gettext("The key column cannot be the target column."))
    _row_keys(table, key_column)
    task = body.get("task") or _table_task(prep, table, target)
    if task not in ("classification", "regression"):
        raise LabelingError(gettext('The task must be "classification" or "regression".'))
    classes: list[dict[str, Any]] = []
    if task == "classification" and target in table.kinds:
        from brickdnn.data.pipeline import class_labels

        present = table.df[target]
        names, _ = class_labels(present[present.notna()], table.kinds[target])
        if len(names) > MAX_CLASSES:
            raise LabelingError(
                gettext(
                    "“%(target)s” has more than %(max_classes)s different values; label it as numbers (regression) instead."
                )
                % {"target": target, "max_classes": grouped(MAX_CLASSES)}
            )
        classes = clean_classes([n for n in names if len(n) <= MAX_CLASS_NAME], "table")
    name = clean_name(body.get("name"), default=f"{prep.name}: {target}"[:MAX_NAME])
    with transaction.atomic():
        label_set = LabelSet.objects.create(
            owner=user,
            name=name,
            kind="table",
            prep=prep,
            key_column=key_column,
            target=target,
            task=task,
            classes=classes,
            n_items=table.n_rows,
        )
        if (prep.settings or {}).get("target") != target:
            prep.settings = {**(prep.settings or {}), "target": target}
            prep.save(update_fields=["settings", "updated_at"])
    return label_set


# --------------------------------------------------------------------------- #
# Counting
# --------------------------------------------------------------------------- #


def counts(label_set: LabelSet) -> dict[str, int]:
    """``{"total", "open", "suggested", "confirmed", "skipped", "given"}``; ``given``: rows of
    a table whose target has a value in the data and no label (not open)."""
    by_state = dict(
        Label.objects.filter(label_set=label_set)
        .values_list("state")
        .annotate(n=Count("id"))
        .values_list("state", "n")
    )
    labeled = sum(by_state.values())
    given = 0
    if label_set.kind == "table":
        given = len(_given_items(label_set) - set(_labeled_items(label_set)))
    total = int(label_set.n_items)
    return {
        "total": total,
        "open": max(0, total - labeled - given),
        "suggested": int(by_state.get("suggested", 0)),
        "confirmed": int(by_state.get("confirmed", 0)),
        "skipped": int(by_state.get("skipped", 0)),
        "given": given,
    }


def class_counts(label_set: LabelSet, states: Iterable[str] = ("confirmed",)) -> dict[str, int]:
    """Labels per class value (confirmed only by default); for masks, the masks that hold
    each class."""
    if label_set.kind == "segmentation":
        from .labeling_masks import mask_class_counts

        return mask_class_counts(label_set, states)
    rows = (
        Label.objects.filter(label_set=label_set, state__in=list(states), value__isnull=False)
        .values_list("value")
        .annotate(n=Count("id"))
        .values_list("value", "n")
    )
    return {value: int(n) for value, n in rows}


def _labeled_items(label_set: LabelSet) -> list[str]:
    return list(Label.objects.filter(label_set=label_set).values_list("item", flat=True))


def _given_items(label_set: LabelSet) -> set[str]:
    """Items (rows) whose target has a value in the table itself."""
    if label_set.kind != "table" or label_set.prep is None:
        return set()
    table = table_of(label_set)
    if label_set.target not in table.kinds:
        return set()
    keys = _row_keys(table, label_set.key_column)
    present = table.df[label_set.target].notna().to_numpy()
    return {key for key, has in zip(keys, present, strict=True) if has}


# --------------------------------------------------------------------------- #
# Listing items
# --------------------------------------------------------------------------- #


@dataclass
class Page:
    items: list[dict[str, Any]]
    total: int
    next_cursor: int | None


def label_data(label: Label | None) -> dict[str, Any] | None:
    """``Label`` in frontend/src/api/types.ts."""
    if label is None:
        return None
    run = label.run
    return {
        "value": label.value,
        "state": label.state,
        "source": label.source,
        "confidence": label.confidence,
        "margin": label.margin,
        "run": (
            {"id": str(run.pk), "name": run.name, "with_suggestions": _trained_on_suggestions(run)}
            if run is not None
            else None
        ),
        "origin": label.origin,
        "note": label.note,
        "suggested_value": label.suggested_value,
        "has_mask": label.has_mask,
        "updated_at": label.updated_at.isoformat() if label.updated_at else None,
    }


def _trained_on_suggestions(run: TrainingRun) -> bool:
    """Whether ``run`` was trained on a dataset that took suggestions into its training rows
    (protection rule 4 of the concept: a suggestion says where it comes from)."""
    upload = run.upload
    info = upload.info if upload is not None else None
    labels = (info or {}).get("labels") or {}
    return bool(labels.get("suggested"))


def _cell(value: Any) -> Any:
    from brickdnn.data.pipeline import json_safe

    value = json_safe(value)
    if isinstance(value, str) and len(value) > MAX_CELL_CHARS:
        return value[:MAX_CELL_CHARS] + "…"
    return value


def _page_args(query: dict[str, Any]) -> tuple[str, str, int, int, str | None]:
    state = query.get("state") or "all"
    if state not in FILTERS:
        raise LabelingError(
            gettext("state must be one of %(join)s.") % {"join": ", ".join(FILTERS)}
        )
    order = query.get("order") or "name"
    if order not in ("name", "uncertain", "confidence", "diversity"):
        raise LabelingError(gettext("order must be name, uncertain, confidence or diversity."))
    try:
        cursor = int(query.get("cursor") or 0)
        limit = int(query.get("limit") or DEFAULT_PAGE)
    except (TypeError, ValueError):
        raise LabelingError(gettext("cursor and limit must be whole numbers.")) from None
    cursor = max(0, cursor)
    limit = max(1, min(MAX_PAGE, limit))
    value = query.get("class") or None
    return state, order, cursor, limit, value


def all_items(label_set: LabelSet) -> list[str]:
    """Every item of the set in its natural order (row order, or image paths sorted)."""
    if label_set.kind == "table":
        return _row_keys(table_of(label_set), label_set.key_column)
    from . import labeling_images

    return [entry["path"] for entry in labeling_images.read_index(label_set)]


def list_items(label_set: LabelSet, query: dict[str, Any], user=None) -> Page:
    """A page of items with their labels: ``state`` (FILTERS), ``order`` ("name": natural
    order; "uncertain": suggestions with the smallest margin first, the classes taking
    turns; "confidence": the most certain suggestions first), ``class`` (only this value),
    ``cursor`` and ``limit``."""
    state, order, cursor, limit, value = _page_args(query)
    items = all_items(label_set)
    labels = {label.item: label for label in Label.objects.filter(label_set=label_set)}
    given = _given_items(label_set) if label_set.kind == "table" else set()

    def state_of(item: str) -> str:
        label = labels.get(item)
        if label is not None:
            return label.state
        return "given" if item in given else "open"

    chosen = [item for item in items if state == "all" or state_of(item) == state]
    if value is not None:
        chosen = [item for item in chosen if (labels.get(item) and labels[item].value) == value]
    if state == "open" or (state == "all" and order == "name"):
        # Skipped items go to the end ("skip: stays open, moves to the end").
        chosen.sort(key=lambda item: state_of(item) == "skipped")
    chosen = _by_group(label_set, chosen, query.get("group"), order)
    if query.get("flagged") in ("1", "true", 1, True):
        chosen = _flagged(label_set, chosen)
    if user is not None and query.get("assigned") == "me":
        from .labeling_team import assigned_items

        mine = assigned_items(label_set, user)
        chosen = [item for item in chosen if item in mine]
    if user is not None and query.get("review") == "pending":
        from .labeling_team import review_pending

        pending = review_pending(label_set, user)
        chosen = [item for item in chosen if item in pending]
    if order in ("uncertain", "confidence"):
        chosen = order_by_uncertainty(chosen, labels, most_certain=order == "confidence")
    window = chosen[cursor : cursor + limit]
    rows = _row_values(label_set, window) if label_set.kind == "table" else {}
    images = {}
    if label_set.kind != "table":
        from . import labeling_images

        images = labeling_images.image_entries(label_set, window)
    page = []
    for position, item in enumerate(window, start=cursor):
        entry: dict[str, Any] = {
            "item": item,
            "position": position,
            "state": state_of(item),
            "label": label_data(labels.get(item)),
        }
        if label_set.kind == "table":
            entry["values"] = rows.get(item, {})
        else:
            entry.update(images.get(item, {}))
        page.append(entry)
    following = cursor + limit
    return Page(page, len(chosen), following if following < len(chosen) else None)


def _flagged(label_set: LabelSet, items: list[str]) -> list[str]:
    """Only the items the newest search for wrong labels found, the most doubtful first."""
    from .labeling_jobs import flagged_items, latest_result

    found = latest_result(label_set, "errors")
    if found is None:
        raise LabelingError(gettext("Search for wrong labels first."))
    wanted = set(items)
    return [item for item in flagged_items(found[1]) if item in wanted]


def _by_group(label_set: LabelSet, items: list[str], group: Any, order: str) -> list[str]:
    """``group``: only the items of that group of the newest groups (labeling_ml.py), the most
    typical first; order "diversity": the groups take turns."""
    if (group in (None, "")) and order != "diversity":
        return items
    from .labeling_jobs import latest_result

    found = latest_result(label_set, "groups")
    if found is None:
        raise LabelingError(gettext("Make groups first."))
    members = [(str(item), int(number)) for item, number in found[1].get("members") or []]
    wanted = set(items)
    if group not in (None, ""):
        try:
            number = int(group)
        except (TypeError, ValueError):
            raise LabelingError(gettext("group must be a whole number.")) from None
        return [item for item, g in members if g == number and item in wanted]
    queues: dict[int, list[str]] = {}
    for item, g in members:
        if item in wanted:
            queues.setdefault(g, []).append(item)
    ordered: list[str] = []
    lists = list(queues.values())
    while lists:
        for queue in lists:
            ordered.append(queue.pop(0))
        lists = [queue for queue in lists if queue]
    seen = set(ordered)
    return ordered + [item for item in items if item not in seen]


def order_by_uncertainty(
    items: list[str], labels: dict[str, Label], most_certain: bool = False
) -> list[str]:
    """Suggestions first, by their margin (the gap between the two most likely classes;
    without one, the confidence), the classes taking turns so that the same class does not
    come fifty times in a row; then everything else in its order."""
    suggested = [i for i in items if labels.get(i) and labels[i].state == "suggested"]
    rest = [i for i in items if not (labels.get(i) and labels[i].state == "suggested")]

    def certainty(item: str) -> float:
        label = labels[item]
        margin = label.margin
        value = margin if margin is not None else label.confidence
        return float(value) if value is not None else 0.0

    by_class: dict[str, list[str]] = {}
    for item in sorted(suggested, key=certainty, reverse=most_certain):
        by_class.setdefault(labels[item].value or "", []).append(item)
    queues = list(by_class.values())
    ordered: list[str] = []
    while queues:
        # Each round takes the most (un)certain head of every class, in that order.
        heads = sorted(range(len(queues)), key=lambda q: certainty(queues[q][0]))
        if most_certain:
            heads.reverse()
        for q in heads:
            ordered.append(queues[q].pop(0))
        queues = [queue for queue in queues if queue]
    return ordered + rest


def _row_values(label_set: LabelSet, items: list[str]) -> dict[str, dict[str, Any]]:
    """The cells of the source table for the rows ``items``."""
    if not items:
        return {}
    table = table_of(label_set)
    keys = _row_keys(table, label_set.key_column)
    position = {key: i for i, key in enumerate(keys)}
    columns = table.columns[:MAX_ROW_COLUMNS]
    result = {}
    for item in items:
        index = position.get(item)
        if index is None:
            continue
        row = table.df.iloc[index]
        result[item] = {column: _cell(row[column]) for column in columns}
    return result


# --------------------------------------------------------------------------- #
# Writing labels
# --------------------------------------------------------------------------- #

ACTIONS = ("set", "confirm", "skip", "clear", "restore")


@dataclass
class Who:
    """Who writes labels: a person in the app, or an AI assistant (``source`` "agent",
    ``origin`` the name of its token or app), which may only write suggestions."""

    user: Any
    agent: str | None = None


def adds_classes(label_set: LabelSet, user) -> bool:
    """Whether ``user`` may add classes to the set: only its owner (editors of a project it
    is shared in label with the classes there are)."""
    return user is not None and getattr(user, "pk", None) == label_set.owner_id


def _check_value(
    label_set: LabelSet, value: Any, new_classes: list[str], may_add: bool = True
) -> str:
    """The value of a label as stored: a class of the set (tables: a new value becomes a new
    class, if ``may_add``) or, for regression, a number."""
    text = class_text(value, gettext("A value"))
    if label_set.kind == "segmentation":
        raise LabelingError(gettext("Masks are written with their own endpoint, not as values."))
    if label_set.kind == "table" and label_set.task == "regression":
        try:
            number = float(text.replace(",", "."))
        except ValueError:
            raise LabelingError(gettext("“%(text)s” is not a number.") % {"text": text}) from None
        if not math.isfinite(number):
            raise LabelingError(gettext("“%(text)s” is not a finite number.") % {"text": text})
        return _number_text(number)
    names = class_names(label_set)
    if text in names or text in new_classes:
        return text
    if label_set.kind == "table" and may_add:
        new_classes.append(text)  # typing a new value makes a new class
        return text
    if label_set.kind == "table":
        raise LabelingError(
            gettext("There is no class “%(text)s”. Only the owner of the label set adds classes.")
            % {"text": text}
        )
    raise LabelingError(gettext("There is no class “%(text)s”. Add it first.") % {"text": text})


def _known_items(label_set: LabelSet, wanted: set[str]) -> set[str]:
    if not wanted:
        return set()
    return wanted & set(all_items(label_set))


def write_labels(label_set: LabelSet, entries: Any, who: Who) -> dict[str, Any]:
    """Apply up to MAX_LABELS_PER_REQUEST changes ``[{"item", "action", "value"?, ...}]``:

    - ``set``: a person sets the value (confirmed). If it was the suggestion, the label keeps
      its source; otherwise the source becomes "human" and the suggestion is remembered.
    - ``confirm``: a person accepts the suggestion as it is.
    - ``skip``: put the item back (it stays open, at the end of the list).
    - ``clear``: remove the label.
    - ``restore``: put back a label exactly as it was (undo), ``{"label": Label or null}``.

    Returns the new counts. All or nothing: one invalid entry refuses the request."""
    if who.agent is not None:
        raise LabelingError(gettext("Assistants can only propose labels (propose_labels)."))
    if not isinstance(entries, list) or not entries:
        raise LabelingError(gettext("Send the labels as a list."))
    if len(entries) > MAX_LABELS_PER_REQUEST:
        raise LabelingError(
            gettext("At most %(max_labels_per_request)s labels per request.")
            % {"max_labels_per_request": MAX_LABELS_PER_REQUEST}
        )
    wanted: set[str] = set()
    for entry in entries:
        if not isinstance(entry, dict) or not isinstance(entry.get("item"), str):
            raise LabelingError(gettext("Every label needs an item."))
        if entry.get("action", "set") not in ACTIONS:
            raise LabelingError(
                gettext("action must be one of %(join)s.") % {"join": ", ".join(ACTIONS)}
            )
        wanted.add(entry["item"])
    known = _known_items(label_set, wanted)
    unknown = sorted(wanted - known)
    if unknown:
        raise LabelingError(
            gettext("There is no item “%(unknown)s” in this label set.")
            % {"unknown": unknown[0][:80]}
        )
    new_classes: list[str] = []
    with transaction.atomic():
        existing = {
            label.item: label
            for label in Label.objects.select_for_update().filter(
                label_set=label_set, item__in=wanted
            )
        }
        for entry in entries:
            _apply(label_set, entry, existing, who, new_classes)
        if new_classes:
            label_set.classes = clean_classes(
                [*label_set.classes, *({"name": n} for n in new_classes)],
                label_set.kind,
                label_set.classes,
            )
            label_set.save(update_fields=["classes"])
        changed(label_set)
    return {"counts": counts(label_set), "version": label_set.version}


def _apply(
    label_set: LabelSet,
    entry: dict[str, Any],
    existing: dict[str, Label],
    who: Who,
    new_classes: list[str],
) -> None:
    item, action = entry["item"], entry.get("action", "set")
    label = existing.get(item)
    if action == "clear":
        if label is not None:
            if label.has_mask:
                from . import labeling_masks

                labeling_masks.remove_mask(label_set, item)
            label.delete()
            existing.pop(item)
        return
    if action == "restore":
        _restore(label_set, item, entry.get("label"), existing, who, new_classes)
        return
    if action == "confirm":
        if label is None or label.state == "confirmed":
            return
        if label.value is None and not label.has_mask:
            raise LabelingError(
                gettext("“%(item)s” has no suggestion to accept.") % {"item": item[:80]}
            )
        label.state = "confirmed"
        label.updated_by = who.user
        label.save()
        return
    if action == "skip":
        if label is None:
            label = Label(label_set=label_set, item=item, source="human")
            existing[item] = label
        if label.state == "confirmed":
            label.value, label.source, label.confidence, label.run = None, "human", None, None
        label.state = "skipped"
        label.updated_by = who.user
        label.save()
        return
    value = _check_value(
        label_set, entry.get("value"), new_classes, adds_classes(label_set, who.user)
    )
    if label is None:
        label = Label(label_set=label_set, item=item)
        existing[item] = label
    elif label.state == "suggested" and label.value != value:
        label.suggested_value = label.value
    if not (label.pk and label.value == value and label.source != "human"):
        label.source = "human"
        label.confidence = None
        label.run = None
        label.origin = ""
        label.note = ""
    label.value = value
    label.state = "confirmed"
    label.updated_by = who.user
    label.save()


def _restore(
    label_set: LabelSet,
    item: str,
    data: Any,
    existing: dict[str, Label],
    who: Who,
    new_classes: list[str],
) -> None:
    """Undo: put the label back as it was (``data`` is a Label as the API returned it)."""
    label = existing.get(item)
    if data is None:
        if label is not None:
            label.delete()
            existing.pop(item)
        return
    if not isinstance(data, dict):
        raise LabelingError(gettext("label must be an object or null."))
    state = data.get("state")
    source = data.get("source", "human")
    if state not in STATES or source not in dict(Label.SOURCES):
        raise LabelingError(gettext("The label to restore has an unknown state or source."))
    value = data.get("value")
    if value is not None:
        value = _check_value(label_set, value, new_classes, adds_classes(label_set, who.user))
    confidence = data.get("confidence")
    if confidence is not None and (
        not isinstance(confidence, (int, float)) or not 0 <= float(confidence) <= 1
    ):
        raise LabelingError(gettext("confidence must be between 0 and 1."))
    run = None
    run_id = (data.get("run") or {}).get("id") if isinstance(data.get("run"), dict) else None
    if run_id:
        run = TrainingRun.objects.filter(pk=run_id, owner=label_set.owner).first()
    if label is None:
        label = Label(label_set=label_set, item=item)
        existing[item] = label
    label.value = value
    label.state = state
    label.source = source
    label.confidence = float(confidence) if confidence is not None else None
    label.run = run
    label.origin = str(data.get("origin") or "")[:120]
    label.note = str(data.get("note") or "")[:300]
    suggested = data.get("suggested_value")
    label.suggested_value = str(suggested)[:MAX_VALUE] if suggested is not None else None
    label.updated_by = who.user
    label.save()


# --------------------------------------------------------------------------- #
# Changing and deleting label sets
# --------------------------------------------------------------------------- #


def update_set(label_set: LabelSet, body: dict[str, Any]) -> LabelSet:
    """PATCH: ``name``, ``guidelines``, ``classes`` (renaming a class renames its labels:
    ``{"name", "renamed_from"?}``; a class that is gone must have no labels, or be merged
    into another with ``merge``: ``{"from": "Delle", "into": "Kratzer"}``)."""
    fields: list[str] = []
    with transaction.atomic():
        label_set = LabelSet.objects.select_for_update().get(pk=label_set.pk)
        if "name" in body:
            label_set.name = clean_name(body["name"])
            fields.append("name")
        if "guidelines" in body:
            label_set.guidelines = clean_guidelines(body["guidelines"])
            fields.append("guidelines")
        if "merge" in body:
            _merge(label_set, body["merge"])
            fields.append("classes")
        if "classes" in body:
            _set_classes(label_set, body["classes"])
            fields.append("classes")
        if fields:
            label_set.save(update_fields=[*dict.fromkeys(fields), "updated_at"])
            if "classes" in fields:
                changed(label_set)
    return label_set


def _set_classes(label_set: LabelSet, value: Any) -> None:
    if label_set.kind == "table" and label_set.task == "regression":
        raise LabelingError(gettext("A label set of numbers (regression) has no classes."))
    if not isinstance(value, list):
        raise LabelingError(gettext("The classes must be a list."))
    renames: dict[str, str] = {}
    entries = []
    for entry in value:
        if isinstance(entry, dict) and entry.get("renamed_from"):
            old = class_text(entry["renamed_from"], gettext("A class name"))
            renames[old] = class_text(entry.get("name"), gettext("A class name"))
            entry = {k: v for k, v in entry.items() if k != "renamed_from"}
            entry.setdefault("id", _class_id(label_set, old))
        entries.append(entry)
    classes = clean_classes(entries, label_set.kind, label_set.classes)
    names = {c["name"] for c in classes}
    for old, new in renames.items():
        Label.objects.filter(label_set=label_set, value=old).update(value=new)
        Label.objects.filter(label_set=label_set, suggested_value=old).update(suggested_value=new)
    in_use = set(
        Label.objects.filter(label_set=label_set, value__isnull=False)
        .values_list("value", flat=True)
        .distinct()
    )
    gone = sorted(in_use - names)
    if gone:
        raise LabelingError(
            gettext(
                "The class “%(gone)s” still has labels. Merge it into another class or remove its labels first."
            )
            % {"gone": gone[0]}
        )
    if label_set.kind == "segmentation":
        old_ids = {c["id"] for c in label_set.classes or []}
        new_ids = {c["id"] for c in classes}
        from .labeling_masks import class_ids_in_use

        if (old_ids - new_ids) & class_ids_in_use(label_set):
            raise LabelingError(
                gettext(
                    "A class of the masks cannot be removed while masks use it; merge it instead."
                )
            )
    label_set.classes = classes


def _class_id(label_set: LabelSet, name: str) -> int | None:
    for entry in label_set.classes or []:
        if entry["name"] == name:
            return entry["id"]
    return None


def _merge(label_set: LabelSet, value: Any) -> None:
    if not isinstance(value, dict):
        raise LabelingError(gettext('merge must be {"from": class, "into": class}.'))
    source = class_text(value.get("from"), gettext("The class to merge"))
    into = class_text(value.get("into"), gettext("The class to merge into"))
    names = class_names(label_set)
    if source not in names or into not in names or source == into:
        raise LabelingError(gettext("Choose two different classes of this label set to merge."))
    Label.objects.filter(label_set=label_set, value=source).update(value=into)
    Label.objects.filter(label_set=label_set, suggested_value=source).update(suggested_value=into)
    if label_set.kind == "segmentation":
        from . import labeling_masks

        left = labeling_masks.merge_class(
            label_set, _class_id(label_set, source), _class_id(label_set, into)
        )
        if left:
            # The masks done so far keep the merge; the class stays until all are done.
            raise LabelingError(
                gettext(
                    "“%(source)s” was merged into “%(into)s” in part of the masks (up to %(left)s are left). Merge again to finish."
                )
                % {"source": source, "into": into, "left": left}
            )
    label_set.classes = clean_classes(
        [c for c in label_set.classes if c["name"] != source], label_set.kind, label_set.classes
    )


def in_use_message(label_set: LabelSet) -> str | None:
    """Why the set cannot be deleted now (a training dataset uses its images), or None."""
    names = list(label_set.datasets.order_by("pk").values_list("name", flat=True)[:3])
    if not names:
        return None
    listed = ", ".join(f"“{n}”" for n in names)
    return gettext(
        "The training dataset %(names)s uses these images. Delete it first (Training → Your "
        "datasets), then the label set."
    ) % {"names": listed}


@receiver(post_delete, sender=LabelSet)
def _delete_files(sender, instance: LabelSet, **kwargs) -> None:
    def remove() -> None:
        from .labeling_exchange import remove_downloads

        with contextlib.suppress(OSError):
            shutil.rmtree(set_dir(instance.pk), ignore_errors=True)
            remove_downloads(instance.pk)

    transaction.on_commit(remove)


# --------------------------------------------------------------------------- #
# What the API shows
# --------------------------------------------------------------------------- #


def set_data(label_set: LabelSet, with_counts: bool = True) -> dict[str, Any]:
    """``LabelSet`` in frontend/src/api/types.ts."""
    data: dict[str, Any] = {
        "id": label_set.pk,
        "name": label_set.name,
        "kind": label_set.kind,
        "prep": label_set.prep_id,
        "prep_name": label_set.prep.name if label_set.prep_id else None,
        "key_column": label_set.key_column,
        "target": label_set.target,
        "task": label_set.task
        or ("segmentation" if label_set.kind == "segmentation" else "classification"),
        "classes": label_set.classes,
        "guidelines": label_set.guidelines,
        "n_items": label_set.n_items,
        "size_bytes": label_set.size_bytes,
        "version": label_set.version,
        "datasets": [
            {"id": d.pk, "name": d.name, "created_at": d.created_at.isoformat()}
            for d in label_set.datasets.order_by("-created_at", "-id")[:5]
        ],
        "created_at": label_set.created_at.isoformat() if label_set.created_at else None,
        "updated_at": label_set.updated_at.isoformat() if label_set.updated_at else None,
        "last_used_at": label_set.last_used_at.isoformat() if label_set.last_used_at else None,
    }
    if label_set.kind == "table":
        data["rules"] = label_set.rules or []
    from .labeling_jobs import ACTIVE, job_data

    active = label_set.jobs.filter(status__in=ACTIVE).select_related("run").first()
    data["active_job"] = job_data(active) if active is not None else None
    if with_counts:
        data["counts"] = counts(label_set)
        data["class_counts"] = class_counts(label_set)
        data["suggested_class_counts"] = class_counts(label_set, ("suggested",))
    return data


def labels_for_step(owner_id: int, prep_id: int, label_set_id: Any) -> dict[str, Any] | None:
    """What the preparation step "Apply labels" reads (brickdnn.data.steps.target): the table
    label set ``label_set_id`` of the rows of the preparation ``prep_id`` (of ``owner_id``)
    with every label, or None. Reading it counts as using it."""
    if not isinstance(label_set_id, int) or isinstance(label_set_id, bool):
        return None
    label_set = LabelSet.objects.filter(
        owner_id=owner_id, prep_id=prep_id, pk=label_set_id, kind="table"
    ).first()
    if label_set is None:
        return None
    touch(label_set)
    labels = Label.objects.filter(label_set=label_set).values_list(
        "item", "value", "state", "confidence"
    )
    return {
        "key_column": label_set.key_column,
        "target": label_set.target,
        "task": label_set.task,
        "version": label_set.version,
        "labels": [list(row) for row in labels],
    }


def sets_of_run(user, run_id: Any, sets: QuerySet[LabelSet]) -> QuerySet[LabelSet]:
    """The label sets whose data the run ``run_id`` of ``user`` learned from: the images of
    its dataset, or the rows of the preparation its dataset was made from."""
    try:
        run = TrainingRun.objects.select_related("upload").filter(pk=run_id, owner=user).first()
    except Exception:  # not a valid id
        run = None
    upload = run.upload if run is not None else None
    if upload is None:
        return sets.none()
    query = Q(pk=upload.label_set_id) if upload.label_set_id else Q()
    if upload.prepared_from_id:
        query |= Q(kind="table", prep_id=upload.prepared_from_id)
    return sets.filter(query) if query else sets.none()


def accept_suggestions(
    label_set: LabelSet, threshold: Any, value: Any, user, dry_run: bool = False
) -> dict[str, Any]:
    """Confirm every suggestion at or above ``threshold`` (of the class ``value``, or all).
    The labels keep their source; with ``dry_run`` they are only counted."""
    if isinstance(threshold, bool) or not isinstance(threshold, (int, float)):
        raise LabelingError(gettext("min_confidence must be a number between 0.5 and 1."))
    if not 0.5 <= float(threshold) <= 1:
        raise LabelingError(gettext("min_confidence must be between 0.5 and 1."))
    chosen = Label.objects.filter(
        label_set=label_set,
        state="suggested",
        value__isnull=False,
        confidence__gte=float(threshold),
    )
    if value not in (None, ""):
        chosen = chosen.filter(value=class_text(value, gettext("The class")))
    if dry_run:
        return {"confirmed": chosen.count(), "counts": counts(label_set)}
    with transaction.atomic():
        number = chosen.update(state="confirmed", updated_by=user, updated_at=timezone.now())
        if number:
            changed(label_set)
    return {"confirmed": number, "counts": counts(label_set)}


def owned_q(user) -> Q:
    return Q(owner=user)
