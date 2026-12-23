"""Labels in and out of Brick DNN (labeling concept 3.3), and the practice set.

- **CSV** (tables and image classes): ``item, value, source, state, confidence``; readable in
  any spreadsheet. Downloading it is always one click away (also from the e-mail that warns
  before a label set is deleted). Importing it sets labels with the source "import": as
  suggestions (the default) or, by choice, as confirmed labels.
- **ZIP of class folders**: the confirmed images, one folder per class: the format Brick DNN
  and most training scripts read. ZIP downloads (also the masks) are made once per version of
  the labels and kept in ``labelsets/.downloads`` for a day (:func:`cached_zip`), at most
  ``BRICKDNN_LABEL_DOWNLOAD_MAX_MB`` each.
- **Practice set** (concept 7.5): 300 images of the built-in Shapes, one shape each, without
  classes; generated on the server. An account has at most :data:`MAX_PRACTICE_SETS` of them,
  and they count as its storage like any images.
"""

from __future__ import annotations

import contextlib
import csv
import io
import os
import time
import uuid
import zipfile
from collections.abc import Callable, Iterable
from pathlib import Path, PurePosixPath
from typing import Any

from django.conf import settings
from django.db import transaction
from django.utils.translation import gettext

from .labeling import grouped
from .models import Label, LabelSet

CSV_COLUMNS = ("item", "value", "source", "state", "confidence")
# Rows of an imported CSV file at most, and its size.
MAX_IMPORT_ROWS = 1_000_000
MAX_IMPORT_BYTES = 50 * 1024 * 1024
PRACTICE_IMAGES = 300
MAX_PRACTICE_SETS = 2
PRACTICE_CLASSES = ("square", "circle", "triangle")
# A cell of a CSV file that a spreadsheet would run as a formula starts with one of these.
FORMULA_START = ("=", "+", "-", "@", "\t", "\r")


class ExchangeError(ValueError):
    """A file that cannot be read or written as asked; the message is for the user."""


def _safe_cell(value: Any) -> str:
    """A cell that spreadsheets show as text (no formula injection), numbers unchanged."""
    text = "" if value is None else str(value)
    if text.startswith(FORMULA_START):
        try:
            float(text)
        except ValueError:
            return "'" + text
    return text


def labels_csv(label_set: LabelSet) -> bytes:
    """Every label of the set as CSV (UTF-8 with BOM, so that spreadsheets read umlauts)."""
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(CSV_COLUMNS)
    for label in Label.objects.filter(label_set=label_set).order_by("item"):
        writer.writerow(
            [
                _safe_cell(label.item),
                _safe_cell(label.value),
                label.source,
                label.state,
                "" if label.confidence is None else f"{label.confidence:.4f}",
            ]
        )
    return ("﻿" + out.getvalue()).encode("utf-8")


def downloads_dir() -> Path:
    from .labeling import labelsets_dir

    return labelsets_dir() / ".downloads"


# Downloads that nobody asked for again are removed by the daily clean-up after this long.
DOWNLOAD_KEEP_SECONDS = 24 * 3600


def max_download_bytes() -> int:
    return int(float(getattr(settings, "LABEL_DOWNLOAD_MAX_MB", 2048)) * 1024 * 1024)


def check_download_size(files: Iterable[Path]) -> None:
    """Refuse a ZIP download of more than BRICKDNN_LABEL_DOWNLOAD_MAX_MB."""
    total = 0
    for path in files:
        with contextlib.suppress(OSError):
            total += path.stat().st_size
    if total > max_download_bytes():
        raise ExchangeError(
            gettext(
                "These files are larger than %(max_download_bytes)s MB together: too large for one download. Make a training dataset of them instead, or download the labels as CSV."
            )
            % {"max_download_bytes": grouped(max_download_bytes() // 1024**2)}
        )


def cached_zip(label_set: LabelSet, kind: str, build: Callable[[Path], None]) -> Path:
    """The ZIP file ``kind`` of the set at its current version: made by ``build(path)`` the
    first time, then the same file while the labels are unchanged (older versions are
    removed). The caller must not delete it."""
    folder = downloads_dir()
    folder.mkdir(parents=True, exist_ok=True)
    final = folder / f"{label_set.pk}-{kind}-{label_set.version}.zip"
    if final.is_file():
        with contextlib.suppress(OSError):
            os.utime(final)  # used now: kept for another day
        return final
    work = folder / f".{final.stem}.{uuid.uuid4().hex}.zip"
    try:
        build(work)
        os.replace(work, final)
    finally:
        work.unlink(missing_ok=True)
    for old in folder.glob(f"{label_set.pk}-{kind}-*.zip"):
        if old != final:
            old.unlink(missing_ok=True)
    return final


def remove_downloads(set_id: int | None = None, now: float | None = None) -> int:
    """Delete the cached downloads of a set (``set_id``) or those older than a day."""
    folder = downloads_dir()
    if not folder.is_dir():
        return 0
    removed = 0
    cutoff = (now if now is not None else time.time()) - DOWNLOAD_KEEP_SECONDS
    pattern = f"{set_id}-*.zip" if set_id is not None else "*.zip"
    for path in [*folder.glob(pattern), *(folder.glob(".*.zip") if set_id is None else [])]:
        with contextlib.suppress(OSError):
            if set_id is not None or path.stat().st_mtime < cutoff:
                path.unlink()
                removed += 1
    return removed


def folders_zip(label_set: LabelSet) -> Path:
    """The ZIP file of the confirmed images in one folder per class (:func:`cached_zip`)."""
    from .labeling_images import IMAGES, index_paths, set_dir

    if label_set.kind != "images":
        raise ExchangeError(gettext("Only images with classes can be downloaded in class folders."))
    known = index_paths(label_set)
    labels = [
        (item, value)
        for item, value in Label.objects.filter(
            label_set=label_set, state="confirmed", value__isnull=False
        )
        .order_by("value", "item")
        .values_list("item", "value")
        if item in known
    ]
    root = set_dir(label_set) / IMAGES
    check_download_size(root / item for item, _ in labels)

    def build(path: Path) -> None:
        used: set[str] = set()
        with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_STORED) as archive:
            for item, value in labels:
                folder = _folder_name(value)
                name = PurePosixPath(item).name
                target = f"{folder}/{name}"
                number = 1
                while target in used:
                    stem, suffix = PurePosixPath(name).stem, PurePosixPath(name).suffix
                    target = f"{folder}/{stem}-{number}{suffix}"
                    number += 1
                used.add(target)
                archive.write(root / item, target)
            archive.writestr("classes.txt", "\n".join(c["name"] for c in label_set.classes) + "\n")

    return cached_zip(label_set, "classes", build)


def _folder_name(value: str) -> str:
    """A class name as a folder name: no path separators or leading dots."""
    name = value.replace("/", "_").replace("\\", "_").strip().lstrip(".") or "class"
    return name[:100]


# --------------------------------------------------------------------------- #
# Importing labels
# --------------------------------------------------------------------------- #


def _rows(content: bytes) -> list[dict[str, str]]:
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            text = content.decode("cp1252")
        except UnicodeDecodeError:
            raise ExchangeError(gettext("The file is not text (UTF-8).")) from None
    sample = text[:65536]
    try:
        dialect = csv.Sniffer().sniff(sample, delimiters=",;\t")
    except csv.Error:
        dialect = csv.excel
    reader = csv.DictReader(io.StringIO(text), dialect=dialect)
    if not reader.fieldnames:
        raise ExchangeError(gettext("The file is empty."))
    names = {name.strip().lower(): name for name in reader.fieldnames if name}
    item = names.get("item") or names.get("path") or names.get("file") or names.get("key")
    value = names.get("value") or names.get("label") or names.get("class")
    if not item or not value:
        raise ExchangeError(
            gettext(
                "The file needs the columns item and value (like the CSV download of a label set)."
            )
        )
    confidence = names.get("confidence")
    rows = []
    for number, record in enumerate(reader, start=2):
        if number > MAX_IMPORT_ROWS + 1:
            raise ExchangeError(
                gettext("The file has more than %(max_import_rows)s rows.")
                % {"max_import_rows": grouped(MAX_IMPORT_ROWS)}
            )
        key = (record.get(item) or "").strip()
        if key.startswith("'"):
            key = key[1:]
        if not key:
            continue
        rows.append(
            {
                "item": key,
                "value": (record.get(value) or "").strip().lstrip("'"),
                "confidence": (record.get(confidence) or "").strip() if confidence else "",
            }
        )
    return rows


def _import_masks(
    label_set: LabelSet, content: bytes, stripped: bytes, as_state: str, user, origin: str
) -> dict:
    """Masks from a COCO file (polygons) or a Label Studio export (polygons, brushes)."""
    import json

    from . import labeling_masks

    if stripped[:1] not in (b"[", b"{"):
        raise ExchangeError(gettext("Masks are imported from COCO or Label Studio files (JSON)."))
    try:
        data = json.loads(content.decode("utf-8-sig"))
    except (UnicodeDecodeError, ValueError):
        raise ExchangeError(gettext("The file is not valid JSON.")) from None
    try:
        with transaction.atomic():
            if isinstance(data, dict) and "annotations" in data and "images" in data:
                return labeling_masks.import_coco(label_set, data, as_state, user, origin)
            tasks = data if isinstance(data, list) else [data]
            return labeling_masks.import_label_studio(label_set, tasks, as_state, user, origin)
    except labeling_masks.MaskError as exc:
        raise ExchangeError(str(exc)) from None


def import_labels(label_set: LabelSet, content: bytes, as_state: str, user, origin: str) -> dict:
    """Set labels from a CSV file (source "import"). ``as_state``: "suggested" (they never
    replace a confirmed label) or "confirmed". Values that are no class yet become classes;
    rows of unknown items or without a value are counted and skipped."""
    from .labeling import (
        _check_value,
        adds_classes,
        all_items,
        changed,
        class_text,
        clean_classes,
        counts,
    )

    if as_state not in ("suggested", "confirmed"):
        raise ExchangeError(gettext('state must be "suggested" or "confirmed".'))
    if len(content) > MAX_IMPORT_BYTES:
        raise ExchangeError(
            gettext("The file is larger than %(max_import_bytes)s MB.")
            % {"max_import_bytes": MAX_IMPORT_BYTES // 1024**2}
        )
    stripped = content.lstrip(b"\xef\xbb\xbf \t\r\n")
    if label_set.kind == "segmentation":
        return _import_masks(label_set, content, stripped, as_state, user, origin)
    rows = label_studio_rows(content, label_set) if stripped[:1] in (b"[", b"{") else _rows(content)
    known = set(all_items(label_set))
    unknown = empty = kept = 0
    wanted: dict[str, tuple[str, float | None]] = {}
    new_classes: list[str] = []
    regression = label_set.kind == "table" and label_set.task == "regression"
    for row in rows:
        if row["item"] not in known:
            unknown += 1
            continue
        if not row["value"]:
            empty += 1
            continue
        try:
            value = class_text(row["value"], gettext("A value"))
        except Exception:
            empty += 1
            continue
        names = [c["name"] for c in label_set.classes]
        if not regression and value not in names and value not in new_classes:
            new_classes.append(value)
        confidence = None
        if row["confidence"]:
            try:
                confidence = min(1.0, max(0.0, float(row["confidence"].replace(",", "."))))
            except ValueError:
                confidence = None
        wanted[row["item"]] = (value, confidence)
    if new_classes and not adds_classes(label_set, user):
        raise ExchangeError(
            gettext(
                "“%(new_classes)s” is no class of this label set. Only the owner of the label set adds classes."
            )
            % {"new_classes": new_classes[0]}
        )
    with transaction.atomic():
        if new_classes:
            label_set.classes = clean_classes(
                [*label_set.classes, *({"name": n} for n in new_classes)],
                label_set.kind,
                label_set.classes,
            )
            label_set.save(update_fields=["classes"])
        existing = {
            label.item: label
            for label in Label.objects.select_for_update().filter(
                label_set=label_set, item__in=list(wanted)
            )
        }
        created: list[Label] = []
        updated: list[Label] = []
        for item, (raw, confidence) in wanted.items():
            value = _check_value(label_set, raw, [])
            label = existing.get(item)
            if label is not None and label.state == "confirmed" and as_state == "suggested":
                kept += 1  # suggestions never replace confirmed labels
                continue
            fields = {
                "value": value,
                "state": as_state,
                "source": "import",
                "confidence": confidence if as_state == "suggested" else None,
                "margin": None,
                "run": None,
                "origin": origin[:120],
                "note": "",
                "updated_by": user,
            }
            if label is None:
                created.append(Label(label_set=label_set, item=item, **fields))
            else:
                for key, field_value in fields.items():
                    setattr(label, key, field_value)
                updated.append(label)
        Label.objects.bulk_create(created, batch_size=2000)
        Label.objects.bulk_update(updated, list(_UPDATED_FIELDS), batch_size=2000)
        changed(label_set)
    return {
        "imported": len(created) + len(updated),
        "unknown_items": unknown,
        "without_value": empty,
        "kept_confirmed": kept,
        "new_classes": new_classes,
        "counts": counts(label_set),
    }


_UPDATED_FIELDS = (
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


# --------------------------------------------------------------------------- #
# The practice set
# --------------------------------------------------------------------------- #


def practice_images(count: int = PRACTICE_IMAGES) -> list[tuple[str, Any, str]]:
    """``(file name, image array, true class)`` of Shapes images with exactly one shape."""
    import numpy as np
    from scipy import ndimage

    from brickdnn.training.shapes import SHAPE_CLASSES, shapes_sample

    found = []
    index = 0
    while len(found) < count:
        image, mask = shapes_sample(index)
        classes = set(np.unique(mask).tolist()) - {0}
        # One shape: one class, and its pixels form one piece.
        if len(classes) == 1 and ndimage.label(mask > 0)[1] == 1:
            found.append((f"shape_{index:04d}.png", image, SHAPE_CLASSES[classes.pop()]))
        index += 1
    return found


def create_practice_set(user, name: str) -> LabelSet:
    """The practice set: 300 shapes without classes and the three classes to give them."""
    from PIL import Image

    from . import budgets
    from .labeling import clean_classes
    from .labeling_images import add_images, set_dir

    if LabelSet.objects.filter(owner=user, builtin="shapes").count() >= MAX_PRACTICE_SETS:
        raise ExchangeError(
            gettext(
                "You have %(max_practice_sets)s practice sets already. Delete one to make a new one."
            )
            % {"max_practice_sets": MAX_PRACTICE_SETS}
        )
    budgets.check_storage(user, 4 * 1024 * 1024)  # about what the images take
    label_set = LabelSet.objects.create(
        owner=user,
        name=name,
        kind="images",
        builtin="shapes",
        classes=clean_classes(list(PRACTICE_CLASSES), "images"),
        guidelines=(
            "Each image shows one shape: a square, a circle or a triangle. Its colour only "
            "hints at the class; look at the outline."
        ),
    )
    try:
        set_dir(label_set).mkdir(parents=True, exist_ok=True)
        sources = []
        for filename, array, _truth in practice_images():
            buffer = io.BytesIO()
            Image.fromarray(array).save(buffer, "PNG")
            data = buffer.getvalue()
            sources.append((PurePosixPath(filename), lambda data=data: data))
        add_images(label_set, sources, user, imported=False)
        label_set.refresh_from_db()
    except BaseException:
        label_set.delete()
        raise
    return label_set


# --------------------------------------------------------------------------- #
# Label Studio JSON (classes: "choices"; masks come with labeling_masks.py)
# --------------------------------------------------------------------------- #

FROM_NAME = "label"


def label_studio_json(label_set: LabelSet) -> bytes:
    """Every item as a Label Studio task: confirmed labels as annotations, suggestions as
    predictions with their score; images by their path in the set, rows by their cells."""
    import json

    from .labeling import _row_values, all_items

    if label_set.kind == "segmentation":
        from .labeling_masks import label_studio_tasks

        return json.dumps(label_studio_tasks(label_set), ensure_ascii=False).encode()
    labels = {label.item: label for label in Label.objects.filter(label_set=label_set)}
    items = all_items(label_set)
    rows = _row_values(label_set, items) if label_set.kind == "table" else {}
    to_name = "text" if label_set.kind == "table" else "image"
    tasks = []
    for number, item in enumerate(items, start=1):
        data = {"item": item}
        if label_set.kind == "table":
            data.update({k: v for k, v in rows.get(item, {}).items() if k != label_set.target})
        else:
            data["image"] = item
        task: dict[str, Any] = {"id": number, "data": data}
        label = labels.get(item)
        if label is not None and label.value is not None:
            result = [
                {
                    "from_name": FROM_NAME,
                    "to_name": to_name,
                    "type": "choices",
                    "value": {"choices": [label.value]},
                }
            ]
            if label.state == "confirmed":
                task["annotations"] = [{"result": result}]
            elif label.state == "suggested":
                task["predictions"] = [
                    {
                        "model_version": label.origin or label.source,
                        "score": label.confidence,
                        "result": result,
                    }
                ]
        tasks.append(task)
    return json.dumps(tasks, ensure_ascii=False, indent=1).encode()


def _task_item(task: dict[str, Any], known: set[str], by_name: dict[str, str]) -> str | None:
    data = task.get("data") if isinstance(task.get("data"), dict) else {}
    for key in ("item", "image", "path", "file"):
        value = data.get(key)
        if isinstance(value, str) and value:
            if value in known:
                return value
            # Label Studio stores uploads as /data/upload/1/abc123-photo.jpg.
            name = value.rsplit("/", 1)[-1].split("?", 1)[0]
            if name in by_name:
                return by_name[name]
            if "-" in name and name.split("-", 1)[1] in by_name:
                return by_name[name.split("-", 1)[1]]
    return None


def _choice(results: Any) -> str | None:
    for entry in results if isinstance(results, list) else []:
        value = entry.get("value") if isinstance(entry, dict) else None
        choices = value.get("choices") if isinstance(value, dict) else None
        if isinstance(choices, list) and choices and isinstance(choices[0], str):
            return choices[0]
    return None


def label_studio_rows(content: bytes, label_set: LabelSet) -> list[dict[str, str]]:
    """The labels of a Label Studio export (JSON) as rows of :func:`import_labels`: the first
    annotation's choice (or, without one, the best prediction with its score)."""
    import json

    from .labeling import all_items

    try:
        tasks = json.loads(content.decode("utf-8-sig"))
    except (UnicodeDecodeError, ValueError):
        raise ExchangeError(gettext("The file is not valid JSON.")) from None
    if isinstance(tasks, dict):
        tasks = [tasks]
    if not isinstance(tasks, list):
        raise ExchangeError(gettext("A Label Studio export is a list of tasks."))
    known = set(all_items(label_set))
    by_name = {item.rsplit("/", 1)[-1]: item for item in known}
    rows = []
    for task in tasks[:MAX_IMPORT_ROWS]:
        if not isinstance(task, dict):
            continue
        item = _task_item(task, known, by_name)
        if item is None:
            rows.append({"item": "\0unknown", "value": "x", "confidence": ""})
            continue
        annotations = task.get("annotations") or []
        value = None
        for annotation in annotations if isinstance(annotations, list) else []:
            if isinstance(annotation, dict) and not annotation.get("was_cancelled"):
                value = _choice(annotation.get("result"))
                if value:
                    rows.append({"item": item, "value": value, "confidence": "", "kind": "a"})
                    break
        if value:
            continue
        predictions = task.get("predictions") or []
        best = None
        for prediction in predictions if isinstance(predictions, list) else []:
            if isinstance(prediction, dict) and _choice(prediction.get("result")):
                score = prediction.get("score")
                if best is None or (isinstance(score, (int, float)) and score > (best[1] or 0)):
                    best = (_choice(prediction.get("result")), score)
        if best is not None:
            rows.append(
                {
                    "item": item,
                    "value": best[0],
                    "confidence": str(best[1]) if isinstance(best[1], (int, float)) else "",
                    "kind": "p",
                }
            )
    return rows
