"""Masks of a segmentation label set (labeling.py): one palette PNG per image in
``TRAINING_DIR/labelsets/<id>/masks/<image path>.png``, a class id per pixel and 255 where
nothing is labeled (the training ignores such pixels, brickdnn.training.segmentation)."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from django.utils.translation import gettext

from .labeling import grouped
from .models import LabelSet

MASKS = "masks"
IGNORE = 255


def mask_path(label_set: LabelSet, item: str) -> Path:
    from .labeling import set_dir

    return set_dir(label_set.pk) / MASKS / (item + ".png")


def remove_mask(label_set: LabelSet, item: str) -> None:
    path = mask_path(label_set, item)
    path.unlink(missing_ok=True)


# A merge of two classes rewrites the masks within one request for at most this long; the
# rest is done by merging again (the class to merge stays until every mask is done).
MERGE_SECONDS = 120


def merge_class(
    label_set: LabelSet, source: int | None, into: int | None, seconds: float | None = None
) -> int:
    """Paint the pixels of class ``source`` with ``into`` in every mask, for at most
    ``seconds`` (default MERGE_SECONDS). Returns how many masks may be left (0: done)."""
    if source is None or into is None:
        return 0
    import time

    import numpy as np
    from PIL import Image

    from .labeling import set_dir

    deadline = time.monotonic() + (MERGE_SECONDS if seconds is None else seconds)
    paths = sorted((set_dir(label_set.pk) / MASKS).rglob("*.png"))
    done = 0
    for position, path in enumerate(paths):
        # Every call rewrites at least one mask: merging again always gets further.
        if done and time.monotonic() > deadline:
            return len(paths) - position
        with Image.open(path) as image:
            palette = image.getpalette()
            pixels = np.array(image)
        if not (pixels == source).any():
            continue
        pixels[pixels == source] = into
        merged = Image.fromarray(pixels.astype(np.uint8), mode="P")
        if palette:
            merged.putpalette(palette)
        merged.save(path)
        done += 1
        _replace_class(label_set, path, source, into)
    return 0


def _replace_class(label_set: LabelSet, path: Path, source: int, into: int) -> None:
    """The kept classes of the mask at ``path`` after ``source`` was painted ``into``."""
    from .labeling import set_dir
    from .models import Label

    item = path.relative_to(set_dir(label_set.pk) / MASKS).as_posix()[: -len(".png")]
    label = Label.objects.filter(label_set=label_set, item=item).first()
    if label is not None and label.mask_classes is not None:
        held = sorted({into if v == source else v for v in label.mask_classes})
        Label.objects.filter(pk=label.pk).update(mask_classes=held)


# --------------------------------------------------------------------------- #
# Reading and writing masks (L12, L13)
# --------------------------------------------------------------------------- #

# The training reads masks of class indices below this (brickdnn.training.segmentation).
MAX_MASK_CLASSES = 32
# Images for masks are stored at most this large a side (labeling_images.py scales them).
MAX_MASK_SIDE = 4096
# Imports of masks: points of one polygon, points of a file, and pixels of the masks one
# file writes (a mask of 4096 × 4096 pixels takes about 0.2 seconds).
MAX_POLYGON_POINTS = 10_000
MAX_IMPORT_POINTS = 500_000
MAX_IMPORT_PIXELS = 4_000_000_000


class MaskError(ValueError):
    """A mask that cannot be used; the message is for the user."""


def image_size(label_set: LabelSet, item: str) -> tuple[int, int]:
    """``(width, height)`` of the image ``item`` of the set."""
    from PIL import Image

    from .labeling_images import IMAGES, set_dir

    with Image.open(set_dir(label_set) / IMAGES / item) as image:
        return image.size


def class_ids(label_set: LabelSet) -> dict[str, int]:
    return {str(c["name"]): int(c["id"]) for c in label_set.classes}


def palette(label_set: LabelSet) -> list[int]:
    """A PNG palette: each class id gets its colour, 255 (open) black."""
    colors = [0] * (256 * 3)
    for entry in label_set.classes:
        value = str(entry.get("color") or "#888888").lstrip("#")
        try:
            rgb = [int(value[i : i + 2], 16) for i in (0, 2, 4)]
        except ValueError:
            rgb = [136, 136, 136]
        colors[int(entry["id"]) * 3 : int(entry["id"]) * 3 + 3] = rgb
    return colors


def read_mask(label_set: LabelSet, item: str):
    """The mask of ``item`` as an array of class ids (255: open), or None."""
    import numpy as np
    from PIL import Image

    path = mask_path(label_set, item)
    if not path.is_file():
        return None
    with Image.open(path) as image:
        return np.array(image.convert("P") if image.mode != "P" else image, dtype=np.uint8)


def held_classes(pixels) -> list[int]:
    """The class ids a mask holds (without 255, open)."""
    import numpy as np

    present = np.flatnonzero(
        np.bincount(np.asarray(pixels, dtype=np.uint8).reshape(-1), minlength=256)
    )
    return [int(v) for v in present if v != IGNORE]


def mask_class_counts(label_set: LabelSet, states) -> dict[str, int]:
    """Masks per class name (a mask counts once for every class it holds). Masks saved
    before their classes were kept are read once."""
    from .models import Label

    names = {int(c["id"]): str(c["name"]) for c in label_set.classes}
    found: dict[str, int] = {}
    labels = Label.objects.filter(label_set=label_set, has_mask=True, state__in=list(states))
    for label in labels.only("pk", "item", "mask_classes"):
        held = label.mask_classes
        if held is None:
            pixels = read_mask(label_set, label.item)
            held = held_classes(pixels) if pixels is not None else []
            Label.objects.filter(pk=label.pk).update(mask_classes=held)
        for class_id in held:
            if class_id in names:
                found[names[class_id]] = found.get(names[class_id], 0) + 1
    return found


def class_ids_in_use(label_set: LabelSet) -> set[int]:
    """The class ids that some mask of the set holds."""
    from .models import Label

    mask_class_counts(label_set, ("suggested", "confirmed", "skipped"))  # reads old masks once
    used: set[int] = set()
    labels = Label.objects.filter(label_set=label_set, has_mask=True)
    for held in labels.values_list("mask_classes", flat=True):
        used.update(held or [])
    return used


def check_pixels(label_set: LabelSet, item: str, pixels) -> None:
    """The mask fits the image and holds only class ids of the set and 255."""
    import numpy as np

    width, height = image_size(label_set, item)
    if pixels.shape != (height, width):
        raise MaskError(
            gettext(
                "The mask of “%(item)s” is %(mask_width)s × %(mask_height)s pixels; the image is %(width)s × %(height)s."
            )
            % {
                "item": item,
                "mask_width": pixels.shape[1],
                "mask_height": pixels.shape[0],
                "width": width,
                "height": height,
            }
        )
    allowed = set(class_ids(label_set).values()) | {IGNORE}
    found = {int(v) for v in np.unique(pixels)}
    if found - allowed:
        raise MaskError(
            gettext("The mask of “%(item)s” holds values that are no class of this set: %(join)s.")
            % {"item": item, "join": ", ".join(str(v) for v in sorted(found - allowed)[:5])}
        )


def write_mask(
    label_set: LabelSet,
    item: str,
    pixels,
    *,
    state: str,
    source: str,
    user=None,
    origin: str = "",
    confidence: float | None = None,
    run=None,
) -> bool:
    """Save ``pixels`` (class ids, 255 open) as the mask of ``item`` with its label. A
    suggestion never replaces a confirmed mask (returns False then). A mask without any
    labeled pixel removes the mask."""
    import numpy as np
    from PIL import Image

    from .labeling import changed
    from .models import Label

    check_pixels(label_set, item, pixels)
    label = Label.objects.filter(label_set=label_set, item=item).first()
    if label is not None and label.state == "confirmed" and state == "suggested":
        return False
    path = mask_path(label_set, item)
    before = path.stat().st_size if path.is_file() else 0
    if not (pixels != IGNORE).any():
        remove_mask(label_set, item)
        if label is not None:
            label.delete()
        after = 0
    else:
        import io

        from . import budgets

        image = Image.fromarray(np.asarray(pixels, dtype=np.uint8), mode="P")
        image.putpalette(palette(label_set))
        encoded = io.BytesIO()
        image.save(encoded, "PNG", optimize=True)
        data = encoded.getvalue()
        if len(data) > before:
            # Masks are the owner's storage like the images (StorageQuotaExceeded).
            budgets.check_storage(label_set.owner, len(data) - before)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        after = len(data)
        label = label or Label(label_set=label_set, item=item)
        label.value, label.state, label.source = None, state, source
        label.has_mask, label.confidence, label.margin = True, confidence, None
        label.mask_classes = held_classes(pixels)
        label.run, label.origin, label.note = run, origin[:120], ""
        label.updated_by = user
        label.save()
    if after != before:
        LabelSet.objects.filter(pk=label_set.pk).update(
            size_bytes=max(0, (label_set.size_bytes or 0) + after - before)
        )
        label_set.refresh_from_db(fields=["size_bytes"])
    changed(label_set)
    return True


def rasterize(size: tuple[int, int], shapes: list[tuple[int, list[float]]]):
    """Polygons ``[(class id, [x0, y0, x1, y1, …]), …]`` in pixels on a mask of ``size``
    (width, height): later shapes paint over earlier ones, the rest stays 255 (open)."""
    import numpy as np
    from PIL import Image, ImageDraw

    canvas = Image.new("L", size, IGNORE)
    draw = ImageDraw.Draw(canvas)
    for class_id, points in shapes:
        pairs = [(float(points[i]), float(points[i + 1])) for i in range(0, len(points) - 1, 2)]
        if len(pairs) >= 3:
            draw.polygon(pairs, fill=int(class_id))
    return np.array(canvas, dtype=np.uint8)


def _new_class_ids(label_set: LabelSet, names: list[str], user=None) -> dict[str, int]:
    """The ids of ``names``, adding the classes that are missing (the owner only)."""
    from .labeling import adds_classes, clean_classes

    known = class_ids(label_set)
    missing = [n for n in dict.fromkeys(names) if n not in known]
    if missing and not adds_classes(label_set, user):
        raise MaskError(
            gettext(
                "“%(missing)s” is no class of this label set. Only the owner of the label set adds classes."
            )
            % {"missing": missing[0]}
        )
    if missing:
        label_set.classes = clean_classes(
            [*label_set.classes, *({"name": n} for n in missing)], "segmentation", label_set.classes
        )
        label_set.save(update_fields=["classes"])
        known = class_ids(label_set)
    too_high = [n for n, cid in known.items() if cid >= MAX_MASK_CLASSES]
    if too_high:
        raise MaskError(
            gettext("Masks can have at most %(max_mask_classes)s classes.")
            % {"max_mask_classes": MAX_MASK_CLASSES}
        )
    return known


def _match_items(label_set: LabelSet) -> tuple[set[str], dict[str, str]]:
    from .labeling import all_items

    known = set(all_items(label_set))
    return known, {item.rsplit("/", 1)[-1]: item for item in known}


def _item_of(name: str, known: set[str], by_name: dict[str, str]) -> str | None:
    if name in known:
        return name
    base = name.replace("\\", "/").rsplit("/", 1)[-1].split("?", 1)[0]
    if base in by_name:
        return by_name[base]
    # Label Studio stores uploads as /data/upload/1/abc123-photo.jpg.
    if "-" in base and base.split("-", 1)[1] in by_name:
        return by_name[base.split("-", 1)[1]]
    return None


def import_coco(label_set: LabelSet, data: dict, as_state: str, user, origin: str) -> dict:
    """Masks from COCO instances (polygons; RLE masks are counted and skipped)."""
    images = {img.get("id"): img for img in data.get("images") or [] if isinstance(img, dict)}
    categories = {
        c.get("id"): str(c.get("name"))
        for c in data.get("categories") or []
        if isinstance(c, dict) and c.get("name")
    }
    known, by_name = _match_items(label_set)
    shapes: dict[str, list[tuple[str, list[float]]]] = {}
    skipped = unknown = 0
    for annotation in data.get("annotations") or []:
        if not isinstance(annotation, dict):
            continue
        image = images.get(annotation.get("image_id"))
        item = _item_of(str((image or {}).get("file_name") or ""), known, by_name)
        if item is None:
            unknown += 1
            continue
        name = categories.get(annotation.get("category_id"))
        polygons = annotation.get("segmentation")
        if name is None or not isinstance(polygons, list):
            skipped += 1  # RLE masks ("counts") and annotations without a category
            continue
        for polygon in polygons:
            if isinstance(polygon, list) and all(isinstance(v, (int, float)) for v in polygon):
                shapes.setdefault(item, []).append((name, _points(polygon)))
    return _write_shapes(label_set, shapes, {}, as_state, user, origin, skipped, unknown)


def _points(values: list) -> list[float]:
    """The coordinates of a polygon (x0, y0, x1, y1 …), at most MAX_POLYGON_POINTS points."""
    if len(values) > 2 * MAX_POLYGON_POINTS:
        raise MaskError(
            gettext("A polygon of the file has more than %(max_polygon_points)s points.")
            % {"max_polygon_points": grouped(MAX_POLYGON_POINTS)}
        )
    return [float(v) for v in values]


def _check_import_size(
    label_set: LabelSet,
    shapes: dict[str, list[tuple[str, list[float]]]],
    brushes: dict[str, list[tuple[str, Any]]],
) -> None:
    """Refuse files whose masks would take long to write (before anything is written)."""
    from .labeling_images import read_index

    points = sum(len(p) // 2 for found in shapes.values() for _, p in found)
    if points > MAX_IMPORT_POINTS:
        raise MaskError(
            gettext(
                "The polygons of the file have more than %(max_import_points)s points. Import them in several files."
            )
            % {"max_import_points": grouped(MAX_IMPORT_POINTS)}
        )
    sizes = {entry["path"]: entry for entry in read_index(label_set)}
    pixels = sum(
        int(sizes.get(item, {}).get("width") or 0) * int(sizes.get(item, {}).get("height") or 0)
        for item in {*shapes, *brushes}
    )
    if pixels > MAX_IMPORT_PIXELS:
        raise MaskError(
            gettext("The file holds the masks of too many images at once. Split it up.")
        )


def _write_shapes(
    label_set: LabelSet,
    shapes: dict[str, list[tuple[str, list[float]]]],
    brushes: dict[str, list[tuple[str, Any]]],
    as_state: str,
    user,
    origin: str,
    skipped: int,
    unknown: int,
) -> dict:
    import numpy as np

    from .labeling import counts

    _check_import_size(label_set, shapes, brushes)
    names = [n for found in shapes.values() for n, _ in found]
    names += [n for found in brushes.values() for n, _ in found]
    ids = _new_class_ids(label_set, names, user)
    written = kept = 0
    for item in dict.fromkeys([*shapes, *brushes]):
        size = image_size(label_set, item)
        pixels = rasterize(size, [(ids[n], p) for n, p in shapes.get(item, [])])
        for name, area in brushes.get(item, []):
            if area.shape == pixels.shape:
                pixels[area] = ids[name]
            else:
                skipped += 1
        if not (pixels != IGNORE).any():
            continue
        done = write_mask(
            label_set,
            item,
            np.asarray(pixels),
            state=as_state,
            source="import",
            user=user,
            origin=origin,
        )
        written += int(done)
        kept += int(not done)
    return {
        "imported": written,
        "kept_confirmed": kept,
        "unknown_items": unknown,
        "without_value": skipped,
        "new_classes": [],
        "counts": counts(label_set),
    }


# Label Studio's brush masks: a run-length code of the RGBA pixels, bit-packed
# (label-studio-converter, brush.py). Each class of an image is one "brushlabels" result.
# The size of a brush is always the size of the image in the set, never what the file says,
# and both ways are limited: masks of at most MAX_MASK_SIDE pixels a side, MAX_RLE_RUNS runs
# per brush, and MAX_EXPORT_RLE_BYTES of brushes in one export.

RLE_SIZES = (3, 6, 10, 16)
MAX_RLE_RUNS = 1_000_000
MAX_EXPORT_RLE_BYTES = 32 * 1024 * 1024


def check_side(width: int, height: int) -> None:
    if width < 1 or height < 1 or max(width, height) > MAX_MASK_SIDE:
        raise MaskError(
            gettext("Masks can be at most %(max_mask_side)s pixels wide and high.")
            % {"max_mask_side": MAX_MASK_SIDE}
        )


def rle_decode(rle: Any, width: int, height: int):
    """The pixels a Label Studio brush covers, as a boolean array (height, width), for an
    image of ``width`` × ``height`` pixels (the brush must have exactly its size)."""
    import numpy as np

    check_side(width, height)
    total = width * height * 4
    broken = MaskError(gettext("A brush mask of the Label Studio file is broken."))
    # Even a brush that lists every value one by one needs no more bytes than this.
    if not isinstance(rle, list) or len(rle) > total + 3 * MAX_RLE_RUNS + 16:
        raise broken
    try:
        packed = np.asarray(rle, dtype=np.int64) & 0xFF
    except (TypeError, ValueError, OverflowError):
        raise broken from None
    bits = np.unpackbits(packed.astype(np.uint8))
    text = (bits + ord("0")).tobytes().decode("ascii")
    position = 0

    def read(n: int) -> int:
        nonlocal position
        if position + n > len(text):
            raise broken
        value = int(text[position : position + n], 2) if n else 0
        position += n
        return value

    if read(32) != total:
        raise MaskError(gettext("A brush mask of the Label Studio file does not fit its image."))
    word = read(5) + 1
    sizes = [read(4) + 1 for _ in range(4)]
    # The alpha value of pixel p is value 4p + 3; a run of values [i, j) covers the pixels
    # [i // 4, j // 4).
    alpha = np.zeros(width * height, dtype=bool)
    i = runs = 0
    while i < total:
        runs += 1
        if runs > MAX_RLE_RUNS:
            raise MaskError(
                gettext(
                    "A brush mask of the Label Studio file has more than %(max_rle_runs)s runs."
                )
                % {"max_rle_runs": grouped(MAX_RLE_RUNS)}
            )
        repeat = read(1)
        j = i + 1 + read(sizes[read(2)])
        if j > total:
            raise broken
        if repeat:
            if read(word):
                alpha[i // 4 : j // 4] = True
        else:
            end = position + (j - i) * word
            if end > len(bits):
                raise broken
            values = bits[position:end].reshape(j - i, word)
            first = (3 - i) % 4  # the first alpha value of the run
            covered = values[first::4].any(axis=1)
            start = (i + first) // 4
            alpha[start : start + covered.size] = covered
            position = end
        i = j
    return alpha.reshape(height, width)


def rle_encode(area) -> list[int]:
    """A boolean array (height, width) as a Label Studio brush (white, opaque pixels)."""
    import numpy as np

    height, width = area.shape
    check_side(width, height)
    flat = np.asarray(area, dtype=bool).reshape(-1)
    changes = np.flatnonzero(flat[1:] != flat[:-1]) + 1
    starts = np.concatenate(([0], changes))
    ends = np.concatenate((changes, [flat.size]))
    values = flat[starts].astype(np.uint64) * 255
    lengths = (ends - starts).astype(np.int64) * 4  # RGBA values per run
    longest = 1 << RLE_SIZES[-1]
    pieces = (lengths + longest - 1) // longest
    if int(pieces.sum()) > MAX_RLE_RUNS:
        raise MaskError(
            gettext(
                "A mask has more than %(max_rle_runs)s runs, too many for Label Studio's format. Download the masks as a ZIP file instead."
            )
            % {"max_rle_runs": grouped(MAX_RLE_RUNS)}
        )
    # Runs longer than the code allows are split: full pieces, then the rest.
    last = np.repeat(np.cumsum(pieces) - 1, pieces)
    run_lengths = np.where(
        np.arange(int(pieces.sum())) == last,
        np.repeat(lengths - (pieces - 1) * longest, pieces),
        longest,
    ).astype(np.uint64)
    run_values = np.repeat(values, pieces)
    size_bits = np.asarray(RLE_SIZES, dtype=np.uint64)
    index = np.searchsorted(np.left_shift(np.uint64(1), size_bits), run_lengths, side="left")
    width_bits = size_bits[index]
    codes = (
        (np.uint64(1) << (width_bits + np.uint64(10)))
        | (index.astype(np.uint64) << (width_bits + np.uint64(8)))
        | ((run_lengths - np.uint64(1)) << np.uint64(8))
        | run_values
    )
    lengths_bits = (width_bits + np.uint64(11)).astype(np.int64)
    widest = 11 + RLE_SIZES[-1]
    shifts = np.arange(widest - 1, -1, -1, dtype=np.uint64)
    table = ((codes[:, None] >> shifts[None, :]) & np.uint64(1)).astype(np.uint8)
    keep = np.arange(widest)[None, :] >= (widest - lengths_bits)[:, None]
    header = f"{flat.size * 4:032b}" + f"{7:05b}" + "".join(f"{s - 1:04b}" for s in RLE_SIZES)
    stream = np.concatenate(
        (np.frombuffer(header.encode("ascii"), dtype=np.uint8) - ord("0"), table[keep])
    )
    return np.packbits(stream).tolist()


def import_label_studio(label_set: LabelSet, tasks: list, as_state: str, user, origin: str):
    """Masks from a Label Studio export: "polygonlabels" (points in percent) and
    "brushlabels" (RLE); the first annotation of a task, or else its best prediction."""
    known, by_name = _match_items(label_set)
    shapes: dict[str, list[tuple[str, list[float]]]] = {}
    brushes: dict[str, list[tuple[str, Any]]] = {}
    skipped = unknown = 0
    for task in tasks:
        if not isinstance(task, dict):
            continue
        data = task.get("data") if isinstance(task.get("data"), dict) else {}
        source = next((str(data[k]) for k in ("item", "image", "path", "file") if data.get(k)), "")
        item = _item_of(source, known, by_name)
        if item is None:
            unknown += 1
            continue
        results = None
        for annotation in task.get("annotations") or []:
            if isinstance(annotation, dict) and not annotation.get("was_cancelled"):
                results = annotation.get("result")
                break
        if results is None:
            predictions = [p for p in task.get("predictions") or [] if isinstance(p, dict)]
            predictions.sort(key=lambda p: -(p.get("score") or 0))
            results = predictions[0].get("result") if predictions else []
        for result in results if isinstance(results, list) else []:
            value = result.get("value") if isinstance(result, dict) else None
            if not isinstance(value, dict):
                continue
            # The size of the image in the set, never the one the file claims.
            width, height = image_size(label_set, item)
            if result.get("type") == "polygonlabels" and value.get("polygonlabels"):
                points = []
                corners = value.get("points") or []
                if not isinstance(corners, list) or len(corners) > MAX_POLYGON_POINTS:
                    raise MaskError(
                        gettext(
                            "A polygon of the file has more than %(max_polygon_points)s points."
                        )
                        % {"max_polygon_points": grouped(MAX_POLYGON_POINTS)}
                    )
                for point in corners:
                    try:
                        points += [float(point[0]) * width / 100, float(point[1]) * height / 100]
                    except (TypeError, ValueError, IndexError, KeyError):
                        raise MaskError(
                            gettext("A polygon of the file has a broken point.")
                        ) from None
                shapes.setdefault(item, []).append((str(value["polygonlabels"][0]), points))
            elif result.get("type") == "brushlabels" and value.get("brushlabels"):
                area = rle_decode(value.get("rle") or [], width, height)
                brushes.setdefault(item, []).append((str(value["brushlabels"][0]), area))
            else:
                skipped += 1
    return _write_shapes(label_set, shapes, brushes, as_state, user, origin, skipped, unknown)


def label_studio_tasks(label_set: LabelSet) -> list[dict]:
    """Every image as a task; each class of a mask as a brush (confirmed masks as
    annotations, suggested ones as predictions)."""
    from .labeling import all_items
    from .models import Label

    labels = {
        label.item: label for label in Label.objects.filter(label_set=label_set, has_mask=True)
    }
    names = {int(c["id"]): str(c["name"]) for c in label_set.classes}
    tasks = []
    written = 0
    for number, item in enumerate(all_items(label_set), start=1):
        task: dict[str, Any] = {"id": number, "data": {"image": item, "item": item}}
        label = labels.get(item)
        pixels = read_mask(label_set, item) if label is not None else None
        if pixels is not None:
            height, width = pixels.shape
            result = []
            for cid, name in names.items():
                area = pixels == cid
                if not area.any():
                    continue
                rle = rle_encode(area)
                written += len(rle)
                if written > MAX_EXPORT_RLE_BYTES:
                    raise MaskError(
                        gettext(
                            "The masks are too large for one Label Studio file. Download them as a ZIP file instead."
                        )
                    )
                result.append(
                    {
                        "from_name": "tag",
                        "to_name": "image",
                        "type": "brushlabels",
                        "original_width": width,
                        "original_height": height,
                        "value": {"format": "rle", "rle": rle, "brushlabels": [name]},
                    }
                )
            if label.state == "confirmed":
                task["annotations"] = [{"result": result}]
            else:
                task["predictions"] = [
                    {"model_version": label.origin, "score": label.confidence, "result": result}
                ]
        tasks.append(task)
    return tasks


def masks_zip(label_set: LabelSet) -> Path:
    """A ZIP of ``images/`` and ``masks/`` (the confirmed masks) with ``classes.txt``: the
    folder layout of a segmentation dataset. Made once per version of the labels
    (labeling_exchange.cached_zip); PNG and JPEG files are stored, not compressed again."""
    import csv
    import io
    import zipfile

    from .labeling_exchange import _safe_cell, cached_zip, check_download_size
    from .labeling_images import IMAGES, set_dir
    from .models import Label

    items = list(
        Label.objects.filter(label_set=label_set, has_mask=True, state="confirmed")
        .order_by("item")
        .values_list("item", flat=True)
    )
    if not items:
        raise MaskError(gettext("No image has a confirmed mask yet."))
    folder = set_dir(label_set)
    names = {int(c["id"]): str(c["name"]) for c in label_set.classes}

    def files() -> list[Path]:
        return [folder / IMAGES / item for item in items] + [
            mask_path(label_set, item) for item in items
        ]

    def build(target: Path) -> None:
        with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as archive:
            for number, item in enumerate(items):
                stem = f"{number:05d}"
                suffix = Path(item).suffix.lower() or ".png"
                archive.write(folder / IMAGES / item, f"images/{stem}{suffix}")
                archive.write(mask_path(label_set, item), f"masks/{stem}.png")
            top = max(names) if names else -1
            archive.writestr(
                "classes.txt",
                "".join(f"{names.get(i, f'class {i}')}\n" for i in range(top + 1)),
                compress_type=zipfile.ZIP_DEFLATED,
            )
            table = io.StringIO()
            writer = csv.writer(table, lineterminator="\n")
            writer.writerow(["image", "item"])
            for number, item in enumerate(items):
                writer.writerow([f"{number:05d}", _safe_cell(item)])
            archive.writestr("files.csv", table.getvalue(), compress_type=zipfile.ZIP_DEFLATED)

    check_download_size(files())
    return cached_zip(label_set, "masks", build)


# --------------------------------------------------------------------------- #
# Masks suggested by a segmentation network (L12) and the training dataset
# --------------------------------------------------------------------------- #


def suggest_masks(label_set: LabelSet, run, items: list[str], job) -> dict[str, Any]:
    """Every image without a confirmed mask through the run's network: its class map,
    scaled to the image, becomes a suggested mask (classes by name; others stay open)."""
    import base64
    import io

    import numpy as np
    from PIL import Image

    from brickdnn.training import inference
    from brickdnn.training.predict import load

    from .labeling_images import IMAGES, set_dir
    from .labeling_jobs import IMAGE_BATCH, _class_names, _preprocessing
    from .training_service import run_dir

    names = _class_names(run) or []
    ids = class_ids(label_set)
    lookup = np.full(256, IGNORE, dtype=np.uint8)
    for index, name in enumerate(names):
        if name in ids:
            lookup[index] = ids[name]
    if not (lookup != IGNORE).any():
        from .labeling_jobs import SuggestError

        raise SuggestError(gettext("The training knows none of the classes of these masks."))
    target = (run.plan.get("targets") or [{}])[0]
    predictor = load(run_dir(run.pk))
    image = inference.image_request(_preprocessing(run))
    folder = set_dir(label_set) / IMAGES
    written = 0
    for start in range(0, len(items), IMAGE_BATCH):
        batch = items[start : start + IMAGE_BATCH]
        files = [base64.b64encode((folder / item).read_bytes()).decode() for item in batch]
        answer = predictor(
            {
                "images": files,
                "image": image,
                "segmentation": {
                    "binary": bool(target.get("binary")),
                    "num_classes": len(names),
                    "mask": "png",
                },
            }
        )
        for item, mask in zip(batch, answer.get("masks") or [], strict=False):
            with Image.open(io.BytesIO(base64.b64decode(mask["png"]))) as picture:
                size = image_size(label_set, item)
                scaled = picture.resize(size, Image.NEAREST)
                classes = lookup[np.array(scaled, dtype=np.uint8)]
            written += int(
                write_mask(
                    label_set,
                    item,
                    classes,
                    state="suggested",
                    source="model",
                    origin=run.name,
                    run=run,
                )
            )
    return {"suggested": written}


def export_dataset(label_set: LabelSet, user) -> tuple[Any, bool]:
    """A segmentation dataset of the confirmed masks: images/, masks/ (links to the set's
    files where the file system allows, copies otherwise) and classes.txt. Unchanged masks
    give the dataset made before."""
    import os
    import shutil
    import uuid

    from brickdnn.training.segmentation import inspect_segmentation_folder

    from . import budgets
    from .labeling import touch
    from .labeling_images import IMAGES, export_fingerprint, set_dir
    from .models import Dataset, Label
    from .training_service import dataset_dir, training_dir

    items = list(
        Label.objects.filter(label_set=label_set, has_mask=True, state="confirmed")
        .order_by("item")
        .values_list("item", flat=True)
    )
    if len(items) < 2:
        raise MaskError(gettext("Paint and confirm the masks of at least two images first."))
    if any(int(c["id"]) >= MAX_MASK_CLASSES for c in label_set.classes):
        raise MaskError(
            gettext("Masks can have at most %(max_mask_classes)s classes.")
            % {"max_mask_classes": MAX_MASK_CLASSES}
        )
    fingerprint = export_fingerprint(label_set, {"masks": True})
    touch(label_set)
    found = (
        Dataset.objects.filter(owner=label_set.owner, label_set=label_set, fingerprint=fingerprint)
        .order_by("-created_at", "-id")
        .first()
    )
    if found is not None and (dataset_dir(found.pk) / "masks").is_dir():
        return found, True
    datasets = training_dir() / "datasets"
    datasets.mkdir(parents=True, exist_ok=True)
    work = datasets / f".upload-{uuid.uuid4().hex}"
    (work / "images").mkdir(parents=True)
    (work / "masks").mkdir()
    dataset = None

    def place(source: Path, target: Path) -> None:
        try:
            os.link(source, target)
        except OSError:
            shutil.copyfile(source, target)

    try:
        for number, item in enumerate(items):
            stem = f"{number:05d}"
            place(
                set_dir(label_set) / IMAGES / item, work / "images" / f"{stem}{Path(item).suffix}"
            )
            place(mask_path(label_set, item), work / "masks" / f"{stem}.png")
        names = {int(c["id"]): str(c["name"]) for c in label_set.classes}
        top = max(names) if names else 0
        (work / "classes.txt").write_text(
            "".join(f"{names.get(i, f'class {i}')}\n" for i in range(top + 1)), encoding="utf-8"
        )
        dataset = Dataset.objects.create(
            owner=label_set.owner, name=label_set.name, kind="segmentation", label_set=label_set
        )
        final = dataset_dir(dataset.pk)
        shutil.rmtree(final, ignore_errors=True)
        os.replace(work, final)
        data = inspect_segmentation_folder(final, name=label_set.name).to_dict()
        data["labels"] = {
            "confirmed": len(items),
            "suggested": 0,
            "by_source": {},
            "label_set": label_set.pk,
        }
        dataset.info = data
        dataset.size_bytes = budgets.folder_size(final)
        dataset.fingerprint = fingerprint
        dataset.save(update_fields=["info", "size_bytes", "fingerprint"])
    except BaseException:
        shutil.rmtree(work, ignore_errors=True)
        if dataset is not None:
            shutil.rmtree(dataset_dir(dataset.pk), ignore_errors=True)
            dataset.delete()
        raise
    return dataset, False


# --------------------------------------------------------------------------- #
# Click to mask (phase E): interactive segmentation on the existing worker
# --------------------------------------------------------------------------- #

CLICK_SIDE = 1024
MAX_CLICKS = 30


def click_region(label_set: LabelSet, item: str, points: Any):
    """The region a few clicks mean: ``points`` ``[{x, y, positive}]`` in image pixels
    (positive: inside the object; negative: outside). A watershed from these markers on the
    colour gradient of the image (SciPy's ``watershed_ift``; the image border counts as
    outside) grows the inside clicks up to the strongest edges between them and the outside.
    Returns a boolean array of at most CLICK_SIDE pixels a side (the image made smaller; the
    editor scales it to the mask), so that a click on a large image answers with little.
    No model, no new library: it runs in the web process in well under a second."""
    import numpy as np
    from PIL import Image
    from scipy import ndimage

    from .labeling_images import IMAGES, set_dir

    if not isinstance(points, list) or not points or len(points) > MAX_CLICKS:
        raise MaskError(gettext("Send 1 to %(max_clicks)s clicks.") % {"max_clicks": MAX_CLICKS})
    width, height = image_size(label_set, item)
    scale = min(1.0, CLICK_SIDE / max(width, height))
    with Image.open(set_dir(label_set) / IMAGES / item) as image:
        if scale < 1:
            # draft: a JPEG is read at a fraction of its size already.
            size = (max(1, round(width * scale)), max(1, round(height * scale)))
            image.draft("RGB", size)
            rgb = image.convert("RGB").resize(size)
        else:
            rgb = image.convert("RGB")
        pixels = np.asarray(rgb, dtype=np.float32) / 255.0
    rows, columns = pixels.shape[:2]
    gradient = np.zeros((rows, columns), dtype=np.float32)
    for channel in range(3):
        smooth = ndimage.gaussian_filter(pixels[:, :, channel], 1.0)
        gradient = np.maximum(
            gradient, np.hypot(ndimage.sobel(smooth, 0), ndimage.sobel(smooth, 1))
        )
    gradient = np.round(255 * gradient / max(float(gradient.max()), 1e-6)).astype(np.uint8)
    markers = np.zeros((rows, columns), dtype=np.int16)
    markers[0, :] = markers[-1, :] = markers[:, 0] = markers[:, -1] = 2
    inside = False
    for point in points:
        if not isinstance(point, dict):
            raise MaskError(gettext("A click is {x, y, positive}."))
        try:
            x = float(point.get("x")) * scale
            y = float(point.get("y")) * scale
        except (TypeError, ValueError):
            raise MaskError(gettext("A click needs x and y in pixels.")) from None
        if not (0 <= x < columns and 0 <= y < rows):
            raise MaskError(gettext("A click lies outside the image."))
        positive = point.get("positive", True) is not False
        inside = inside or positive
        r, c = int(y), int(x)
        markers[max(0, r - 2) : r + 3, max(0, c - 2) : c + 3] = 1 if positive else 2
    if not inside:
        raise MaskError(gettext("Click inside the object at least once."))
    return ndimage.binary_fill_holes(ndimage.watershed_ift(gradient, markers) == 1)
