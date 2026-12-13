"""The images of a label set (labeling.py): uploads, thumbnails, signed links, datasets.

**Uploads.** A ZIP file (or single image files) is checked before anything is written: no
absolute paths, no ``..``, no links, only image files (hidden files and ``__MACOSX`` are
skipped), at most :data:`MAX_IMAGES` images, a limited size unpacked, and no entry that unpacks
to much more than it holds (a zip bomb). Every image is opened with Pillow (with a limit of
pixels against decompression bombs), turned upright, and written anew **without its metadata**
(EXIF: place, device, time); a thumbnail (longest side 256 px) is made from it. Images in
class folders of the ZIP (``cats/1.jpg``) come with their folder as an imported, confirmed
label; loose images are open.

Files: ``TRAINING_DIR/labelsets/<id>/images/<path>``, ``thumbs/<path>.jpg`` and ``index.json``
(the images with their size). They count as the owner's storage.

**Links.** An ``<img>`` sends no login, so the listing of items hands out short-lived signed
links (``…/file/?item=…&size=thumb&sig=…``) bound to the label set and the user; the link
only works while that user still owns the set.

**Datasets.** "Train with this data" makes a ``Dataset(kind="images")`` whose folder holds
``labels.csv`` (path, class, source, state, split) over the images of the set, which are not
copied (brickdnn.training.datasets.list_image_files reads it).
"""

from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import shutil
import stat
import uuid
import zipfile
import zlib
from pathlib import Path, PurePosixPath
from typing import Any
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.db import transaction
from django.http import FileResponse, Http404
from django.urls import reverse
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response

from . import budgets
from .models import Dataset, Label, LabelSet

INDEX_FILE = "index.json"
IMAGES = "images"
THUMBS = "thumbs"
MASKS = "masks"
THUMB_SIZE = 256
# Images in a label set at most, and pixels per image (Pillow refuses more: a bomb).
MAX_IMAGES = 20_000
MAX_PIXELS = 40_000_000
# A ZIP entry that unpacks to more than this many times its packed size is refused (images
# hardly compress; a bomb does).
MAX_RATIO = 100
# Characters of an item's path at most (Label.item).
MAX_PATH = 240
IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".bmp", ".gif", ".webp")
SALT = "brick_dnn_core.labeling.files"
LINK_SECONDS = 30 * 60
KINDS = ("images", "segmentation")
CONTENT_TYPES = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}
# Confirmed labels per class before a dataset can be made (concept 6.4: the readiness warns
# under 5 training rows per class).
MIN_PER_CLASS = 5
LABELS_FILE = "labels.csv"


class ImageError(ValueError):
    """An upload or request that cannot be done; the message is for the user."""


def max_upload_bytes() -> int:
    return int(float(settings.TRAINING_MAX_UPLOAD_MB) * 1024 * 1024)


def set_dir(label_set: LabelSet | int) -> Path:
    from .labeling import set_dir as folder

    return folder(label_set.pk if isinstance(label_set, LabelSet) else label_set)


# --------------------------------------------------------------------------- #
# The index of images
# --------------------------------------------------------------------------- #


def read_index(label_set: LabelSet) -> list[dict[str, Any]]:
    """``[{"path", "width", "height", "bytes"}]`` of the images, sorted by path."""
    try:
        data = json.loads((set_dir(label_set) / INDEX_FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return data if isinstance(data, list) else []


def _write_index(folder: Path, entries: list[dict[str, Any]]) -> None:
    entries = sorted(entries, key=lambda e: e["path"])
    temporary = folder / f".{INDEX_FILE}.{uuid.uuid4().hex}"
    temporary.write_text(json.dumps(entries), encoding="utf-8")
    os.replace(temporary, folder / INDEX_FILE)


def image_entries(label_set: LabelSet, items: list[str]) -> dict[str, dict[str, Any]]:
    """What a listing shows of each image besides its label."""
    index = {entry["path"]: entry for entry in read_index(label_set)}
    return {
        item: {"width": index[item].get("width"), "height": index[item].get("height")}
        for item in items
        if item in index
    }


# --------------------------------------------------------------------------- #
# Reading uploads safely
# --------------------------------------------------------------------------- #


def _hidden(part: str) -> bool:
    return part.startswith(".") or part == "__MACOSX"


def safe_member_path(name: str) -> PurePosixPath | None:
    """The path of a ZIP entry inside the set, or None for entries that are skipped (hidden
    files, other files). Raises :class:`ImageError` for unsafe paths."""
    name = name.replace("\\", "/")
    parts = PurePosixPath(name).parts
    if name.startswith("/") or ".." in parts or (parts and ":" in parts[0]) or "\x00" in name:
        raise ImageError(f"The ZIP file contains an unsafe path: “{name[:80]}”.")
    if not parts or any(_hidden(part) for part in parts):
        return None
    path = PurePosixPath(*parts)
    if path.suffix.lower() not in IMAGE_EXTENSIONS:
        return None
    if len(str(path)) > MAX_PATH:
        raise ImageError(f"The path “{str(path)[:80]}…” is too long (at most {MAX_PATH}).")
    return path


def _zip_images(archive: Path, budget: int) -> list[tuple[PurePosixPath, zipfile.ZipInfo]]:
    """The image entries of a ZIP file, checked (see the module docstring)."""
    try:
        with zipfile.ZipFile(archive) as zf:
            members = zf.infolist()
    except (zipfile.BadZipFile, zlib.error, EOFError, OSError):
        raise ImageError("This is not a valid ZIP file.") from None
    found: list[tuple[PurePosixPath, zipfile.ZipInfo]] = []
    declared = 0
    for member in members:
        if member.is_dir():
            continue
        path = safe_member_path(member.filename)
        if path is None:
            continue
        if stat.S_ISLNK(member.external_attr >> 16):
            raise ImageError("The ZIP file contains symbolic links.")
        if member.file_size > MAX_RATIO * max(member.compress_size, 1) and member.file_size > (
            1024 * 1024
        ):
            raise ImageError(
                f"“{str(path)[:80]}” unpacks to {member.file_size // 1024**2:,} MB from "
                f"{max(member.compress_size, 1) // 1024:,} KB: this is not an image."
            )
        declared += member.file_size
        if declared > budget:
            raise ImageError(
                f"The images in the ZIP file are larger than {budget / 1024**3:.1f} GB unpacked."
            )
        found.append((path, member))
        if len(found) > MAX_IMAGES:
            raise ImageError(f"A label set can hold at most {MAX_IMAGES:,} images.")
    return found


def _clean_image(data: bytes, name: str):
    """Pillow image without metadata, upright, in a mode that can be saved. Raises."""
    from PIL import Image, ImageOps

    Image.MAX_IMAGE_PIXELS = MAX_PIXELS
    try:
        with Image.open(io.BytesIO(data)) as probe:
            probe.verify()
        with Image.open(io.BytesIO(data)) as img:
            if img.width * img.height > MAX_PIXELS:
                raise ImageError(f"“{name[:80]}” has too many pixels.")
            img.seek(0)
            upright = ImageOps.exif_transpose(img)
            upright.load()
    except Image.DecompressionBombError:
        raise ImageError(f"“{name[:80]}” has too many pixels.") from None
    except ImageError:
        raise
    except Exception:
        raise ImageError(f"“{name[:80]}” is not an image that can be read.") from None
    if upright.mode not in ("RGB", "L", "RGBA", "LA"):
        upright = upright.convert("RGBA" if "transparency" in upright.info else "RGB")
    # A new image of the pixels only: no EXIF, no XMP, no comments, no ICC profile.
    clean = Image.new(upright.mode, upright.size)
    clean.paste(upright)
    return clean


def _stored_path(path: PurePosixPath) -> PurePosixPath:
    """JPEG stays JPEG; every other format is stored as PNG (without its metadata)."""
    if path.suffix.lower() in (".jpg", ".jpeg"):
        return path
    return path.with_suffix(".png")


def _write_image(clean, target: Path, thumbs: Path, relative: PurePosixPath) -> int:
    """Store the image and its thumbnail; return the bytes written."""
    target.parent.mkdir(parents=True, exist_ok=True)
    if target.suffix.lower() in (".jpg", ".jpeg"):
        clean.convert("RGB").save(target, "JPEG", quality=92)
    else:
        clean.save(target, "PNG", optimize=False)
    thumb = thumbs / (str(relative) + ".jpg")
    thumb.parent.mkdir(parents=True, exist_ok=True)
    small = clean.convert("RGB")
    small.thumbnail((THUMB_SIZE, THUMB_SIZE))
    small.save(thumb, "JPEG", quality=80)
    return target.stat().st_size + thumb.stat().st_size


def _class_of(path: PurePosixPath, folders: set[str]) -> str | None:
    """The class folder of an image (``cats/1.jpg`` → ``cats``), if the ZIP is sorted so."""
    parts = path.parts
    return parts[-2] if len(parts) >= 2 and parts[-2] in folders else None


def _class_folders(paths: list[PurePosixPath]) -> set[str]:
    """Folders that hold images directly, when there are at least two: class folders."""
    folders = {p.parts[-2] for p in paths if len(p.parts) >= 2}
    return folders if len(folders) >= 2 else set()


def add_images(
    label_set: LabelSet, sources: list[tuple[PurePosixPath, Any]], user, *, imported: bool = True
) -> dict[str, Any]:
    """Store images (``(path, reader)``, reader() -> bytes) into the set; images in class
    folders get their folder as an imported label. Returns what happened."""
    from .labeling import changed, clean_classes

    folder = set_dir(label_set)
    images, thumbs = folder / IMAGES, folder / THUMBS
    index = {entry["path"]: entry for entry in read_index(label_set)}
    folders = _class_folders([path for path, _ in sources]) if imported else set()
    added = skipped = 0
    written = 0
    labels: dict[str, str] = {}
    for path, reader in sources:
        stored = _stored_path(path)
        if str(stored) in index:
            skipped += 1
            continue
        if len(index) >= MAX_IMAGES:
            raise ImageError(f"A label set can hold at most {MAX_IMAGES:,} images.")
        clean = _clean_image(reader(), str(path))
        written += _write_image(clean, images / stored, thumbs, stored)
        index[str(stored)] = {
            "path": str(stored),
            "width": clean.width,
            "height": clean.height,
        }
        added += 1
        if label_set.kind == "images":
            cls = _class_of(path, folders)
            if cls is not None:
                labels[str(stored)] = " ".join(cls.split())[:100] or cls
    _write_index(folder, list(index.values()))
    with transaction.atomic():
        if labels:
            names = list(dict.fromkeys([*(c["name"] for c in label_set.classes), *labels.values()]))
            label_set.classes = clean_classes(names, label_set.kind, label_set.classes)
            Label.objects.bulk_create(
                [
                    Label(
                        label_set=label_set,
                        item=item,
                        value=value,
                        state="confirmed",
                        source="import",
                        origin="class folders",
                        updated_by=user,
                    )
                    for item, value in labels.items()
                ],
                ignore_conflicts=True,
            )
        label_set.n_items = len(index)
        # A practice set of the server is not the account's storage.
        label_set.size_bytes = 0 if label_set.builtin else budgets.folder_size(folder)
        label_set.save(update_fields=["classes", "n_items", "size_bytes", "updated_at"])
        changed(label_set)
    return {"added": added, "skipped": skipped, "labeled": len(labels), "bytes": written}


def _upload_sources(upload, work: Path) -> list[tuple[PurePosixPath, Any]]:
    """``(path, reader)`` of every image in an uploaded ZIP file or image file."""
    filename = Path(getattr(upload, "name", "") or "").name
    suffix = Path(filename).suffix.lower()
    if suffix == ".zip":
        archive = work / "upload.zip"
        with archive.open("wb") as out:
            for chunk in upload.chunks():
                out.write(chunk)
        budget = max(2 * max_upload_bytes(), 64 * 1024 * 1024)
        members = _zip_images(archive, budget)
        if not members:
            raise ImageError(
                "The ZIP file contains no images. Supported formats: "
                + ", ".join(IMAGE_EXTENSIONS)
                + "."
            )

        def reader(member: zipfile.ZipInfo):
            def read() -> bytes:
                with zipfile.ZipFile(archive) as zf, zf.open(member) as handle:
                    data = handle.read(member.file_size + 1)
                if len(data) > member.file_size:
                    raise ImageError("The ZIP file lies about the size of an image.")
                return data

            return read

        return [(path, reader(member)) for path, member in members]
    path = safe_member_path(filename or "image")
    if path is None:
        raise ImageError(
            "Upload a ZIP file of images or image files (" + ", ".join(IMAGE_EXTENSIONS) + ")."
        )
    data = b"".join(upload.chunks())
    return [(PurePosixPath(path.name), lambda: data)]


def create_from_upload(request: Request) -> Response:
    """POST multipart ``file`` (a ZIP of images), ``name``, ``kind`` (images|segmentation)."""
    from .labeling import LabelingError, clean_name, set_data

    upload = request.FILES.get("file")
    if upload is None:
        return Response({"detail": "Choose a ZIP file of images."}, status=400)
    if int(upload.size or 0) > max_upload_bytes():
        return Response(
            {
                "detail": "The file is too large. Uploads are limited to "
                f"{settings.TRAINING_MAX_UPLOAD_MB:g} MB.",
                "code": "upload_too_large",
            },
            status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )
    kind = request.data.get("kind") or "images"
    if kind not in KINDS:
        return Response({"detail": "kind must be images or segmentation."}, status=400)
    budgets.check_storage(request.user, int(upload.size or 0))
    try:
        name = clean_name(
            request.data.get("name"), default=Path(upload.name or "Images").stem[:120] or "Images"
        )
    except LabelingError as exc:
        return Response({"detail": str(exc)}, status=400)
    label_set = None
    work = _work_dir()
    try:
        sources = _upload_sources(upload, work)
        label_set = LabelSet.objects.create(owner=request.user, name=name, kind=kind)
        folder = set_dir(label_set)
        shutil.rmtree(folder, ignore_errors=True)  # left over from an earlier database
        folder.mkdir(parents=True)
        result = add_images(label_set, sources, request.user)
        budgets.check_storage(request.user)  # unpacked, the images may not fit
    except ImageError as exc:
        _drop(label_set)
        return Response({"detail": str(exc)}, status=400)
    except BaseException:
        _drop(label_set)
        raise
    finally:
        shutil.rmtree(work, ignore_errors=True)
    label_set.refresh_from_db()
    return Response({**set_data(label_set), "added": result}, status=status.HTTP_201_CREATED)


def add_files(request: Request, label_set: LabelSet) -> Response:
    """POST ``sets/<id>/files/``: more images (a ZIP file or image files ``file``)."""
    from .labeling import set_data

    if label_set.kind == "table":
        return Response({"detail": "A table has no images."}, status=400)
    uploads = request.FILES.getlist("file")
    if not uploads:
        return Response({"detail": "Choose a ZIP file or images."}, status=400)
    total = sum(int(u.size or 0) for u in uploads)
    if total > max_upload_bytes():
        return Response({"detail": "The files are too large."}, status=413)
    budgets.check_storage(request.user, total)
    work = _work_dir()
    try:
        sources: list[tuple[PurePosixPath, Any]] = []
        for upload in uploads:
            sources += _upload_sources(upload, work)
        result = add_images(label_set, sources, request.user)
    except ImageError as exc:
        return Response({"detail": str(exc)}, status=400)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    label_set.refresh_from_db()
    return Response({**set_data(label_set), "added": result})


def create_from_dataset(request: Request, body: dict[str, Any]) -> Response:
    """JSON ``{"dataset_id", "name"?}``: open a dataset of class folders (own uploads) as a
    label set, its folders as imported, confirmed labels (the images are copied without
    their metadata, like an upload)."""
    from .labeling import LabelingError, clean_name, set_data

    dataset = Dataset.objects.filter(
        pk=body.get("dataset_id"), owner=request.user, kind="images"
    ).first()
    if dataset is None or not isinstance(body.get("dataset_id"), int):
        raise Http404("This dataset does not exist (any more).")
    from .training_service import dataset_dir

    info = dataset.info or {}
    root = dataset_dir(dataset.pk) / "images" / (info.get("subdir") or "")
    if (dataset_dir(dataset.pk) / "images" / LABELS_FILE).is_file():
        return Response({"detail": "This dataset was made from a label set: open that."}, 400)
    if not root.is_dir():
        return Response({"detail": "The images of this dataset are missing."}, status=400)
    try:
        name = clean_name(body.get("name"), default=dataset.name)
    except LabelingError as exc:
        return Response({"detail": str(exc)}, status=400)
    sources = []
    for path in sorted(root.rglob("*")):
        if path.is_file() and not path.is_symlink() and path.suffix.lower() in IMAGE_EXTENSIONS:
            relative = PurePosixPath(path.relative_to(root).as_posix())
            if not any(_hidden(p) for p in relative.parts):
                sources.append((relative, path.read_bytes))
    budgets.check_storage(request.user, budgets.folder_size(root))
    label_set = LabelSet.objects.create(owner=request.user, name=name, kind="images")
    try:
        set_dir(label_set).mkdir(parents=True, exist_ok=True)
        add_images(label_set, sources, request.user)
    except ImageError as exc:
        _drop(label_set)
        return Response({"detail": str(exc)}, status=400)
    except BaseException:
        _drop(label_set)
        raise
    label_set.refresh_from_db()
    return Response(set_data(label_set), status=status.HTTP_201_CREATED)


def _work_dir() -> Path:
    from .labeling import labelsets_dir

    root = labelsets_dir()
    root.mkdir(parents=True, exist_ok=True)
    work = root / f".upload-{uuid.uuid4().hex}"
    work.mkdir()
    return work


def _drop(label_set: LabelSet | None) -> None:
    if label_set is not None and label_set.pk is not None:
        folder = set_dir(label_set)
        label_set.delete()
        shutil.rmtree(folder, ignore_errors=True)


# --------------------------------------------------------------------------- #
# Signed links to images, thumbnails and masks
# --------------------------------------------------------------------------- #


def _signer() -> signing.TimestampSigner:
    return signing.TimestampSigner(salt=SALT)


def signature(label_set: LabelSet, user) -> str:
    return _signer().sign_object({"s": label_set.pk, "u": user.pk})


def file_url(request: Request, label_set: LabelSet, item: str, size: str, sig: str) -> str:
    path = reverse("label-set-file", kwargs={"pk": label_set.pk})
    return f"{path}?{urlencode({'item': item, 'size': size, 'sig': sig})}"


def sign_page(request: Request, label_set: LabelSet, entries: list[dict[str, Any]]) -> None:
    """Add the signed links of the thumbnail, the image and the mask to listed items."""
    sig = signature(label_set, request.user)
    for entry in entries:
        entry["thumb"] = file_url(request, label_set, entry["item"], "thumb", sig)
        entry["image"] = file_url(request, label_set, entry["item"], "image", sig)
        label = entry.get("label")
        entry["mask"] = (
            file_url(request, label_set, entry["item"], "mask", sig)
            if label and label.get("has_mask")
            else None
        )


def serve_file(set_id: int, item: str, size: str, sig: str) -> FileResponse:
    """The file behind a signed link; 404 for anything that is not right (an expired or
    foreign signature, a set the user cannot see, an unknown item)."""
    try:
        data = _signer().unsign_object(sig, max_age=LINK_SECONDS)
    except signing.BadSignature:  # includes SignatureExpired
        raise Http404("This link has expired. Reload the page.") from None
    if not isinstance(data, dict) or data.get("s") != set_id:
        raise Http404
    user = get_user_model().objects.filter(pk=data.get("u"), is_active=True).first()
    from .labeling_team import visible

    # The owner's, or one shared with the user in a project (phase E).
    label_set = visible(user).filter(pk=set_id).first() if user else None
    if label_set is None or label_set.kind == "table":
        raise Http404
    known = {entry["path"] for entry in read_index(label_set)}
    if item not in known:
        raise Http404
    folder = set_dir(label_set).resolve()
    if size == "thumb":
        path, content_type = folder / THUMBS / (item + ".jpg"), "image/jpeg"
    elif size == "image":
        path = folder / IMAGES / item
        content_type = CONTENT_TYPES.get(Path(item).suffix.lower(), "application/octet-stream")
    elif size == "mask":
        from .labeling_masks import mask_path

        path, content_type = mask_path(label_set, item), "image/png"
    else:
        raise Http404
    resolved = path.resolve()
    if folder not in resolved.parents or not resolved.is_file():
        raise Http404
    response = FileResponse(resolved.open("rb"), content_type=content_type)
    response["Cache-Control"] = "private, max-age=600"
    response["X-Content-Type-Options"] = "nosniff"
    return response


# --------------------------------------------------------------------------- #
# A training dataset of the labeled images
# --------------------------------------------------------------------------- #


def readiness(label_set: LabelSet) -> dict[str, Any]:
    """Whether a dataset can be made: ``{"ready", "reason", "missing_per_class", "classes"}``
    (classes with at least one confirmed label; each needs MIN_PER_CLASS)."""
    from .labeling import class_counts

    counts = class_counts(label_set)
    used = {
        name: counts[name] for name in (c["name"] for c in label_set.classes) if counts.get(name)
    }
    if len(label_set.classes) < 2:
        return {"ready": False, "reason": "classes", "missing_per_class": None, "classes": used}
    if len(used) < 2:
        return {
            "ready": False,
            "reason": "labels",
            "missing_per_class": MIN_PER_CLASS,
            "classes": used,
        }
    missing = max(0, MIN_PER_CLASS - min(used.values()))
    return {
        "ready": missing == 0,
        "reason": None if missing == 0 else "labels",
        "missing_per_class": missing or None,
        "classes": used,
    }


def export_fingerprint(label_set: LabelSet, options: dict[str, Any]) -> str:
    document = {"version": 1, "set": label_set.pk, "labels": label_set.version, **options}
    text = json.dumps(document, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(text.encode()).hexdigest()


def _split_items(
    by_class: dict[str, list[str]], seed: int, val: float = 0.15, test: float = 0.15
) -> dict[str, int]:
    """Stratified split of confirmed items: 0 train, 1 val, 2 test (seeded)."""
    import random

    rng = random.Random(seed)
    split: dict[str, int] = {}
    for items in by_class.values():
        items = sorted(items)
        rng.shuffle(items)
        n = len(items)
        n_val = max(1, round(n * val)) if n >= 5 else 0
        n_test = max(1, round(n * test)) if n >= 5 else 0
        for position, item in enumerate(items):
            split[item] = 1 if position < n_val else 2 if position < n_val + n_test else 0
    return split


def export_dataset(label_set: LabelSet, options: dict[str, Any], user) -> tuple[Dataset, bool]:
    """A training dataset of the confirmed labels (and, with ``include_suggestions``,
    suggestions from ``min_confidence`` on, in the training part only). Returns the dataset
    and whether an unchanged one was reused."""
    from brickdnn.training.datasets import inspect_image_folder

    from .labeling import touch
    from .training_service import dataset_dir, training_dir

    include = bool(options.get("include_suggestions"))
    threshold = float(options.get("min_confidence") or 0.95)
    if not 0.5 <= threshold <= 1:
        raise ImageError("min_confidence must be between 0.5 and 1.")
    state = readiness(label_set)
    if not state["ready"]:
        if state["reason"] == "classes":
            raise ImageError("Add at least two classes first.")
        raise ImageError(
            f"Label at least {MIN_PER_CLASS} images of each of two classes first "
            f"({state['missing_per_class']} more per class)."
        )
    settings_used = {
        "include_suggestions": include,
        "min_confidence": threshold if include else None,
    }
    fingerprint = export_fingerprint(label_set, settings_used)
    touch(label_set)
    found = (
        Dataset.objects.filter(owner=label_set.owner, label_set=label_set, fingerprint=fingerprint)
        .order_by("-created_at", "-id")
        .first()
    )
    if found is not None and (dataset_dir(found.pk) / "images" / LABELS_FILE).is_file():
        return found, True

    classes = list(state["classes"])
    confirmed: dict[str, list[str]] = {name: [] for name in classes}
    rows: list[tuple[str, str, str, str]] = []
    for label in Label.objects.filter(label_set=label_set, value__in=classes).order_by("item"):
        if label.state == "confirmed":
            confirmed[label.value].append(label.item)
            rows.append((label.item, label.value, label.source, "confirmed"))
        elif (
            include
            and label.state == "suggested"
            and label.confidence is not None
            and label.confidence >= threshold
        ):
            rows.append((label.item, label.value, label.source, "suggested"))
    split = _split_items(confirmed, seed=label_set.pk)
    known = {entry["path"] for entry in read_index(label_set)}
    rows = [row for row in rows if row[0] in known]

    datasets = training_dir() / "datasets"
    datasets.mkdir(parents=True, exist_ok=True)
    work = datasets / f".upload-{uuid.uuid4().hex}"
    (work / "images").mkdir(parents=True)
    dataset = None
    try:
        # From datasets/<id>/images/ to labelsets/<set>/images/.
        prefix = f"../../../labelsets/{label_set.pk}/{IMAGES}/"
        with (work / "images" / LABELS_FILE).open("w", newline="", encoding="utf-8") as out:
            writer = csv.writer(out)
            writer.writerow(["path", "class", "source", "state", "split"])
            for item, value, source, state_ in rows:
                part = split.get(item, 0) if state_ == "confirmed" else 0
                writer.writerow(
                    [prefix + item, value, source, state_, ("train", "val", "test")[part]]
                )
        dataset = Dataset.objects.create(
            owner=label_set.owner, name=label_set.name, kind="images", label_set=label_set
        )
        final = dataset_dir(dataset.pk)
        shutil.rmtree(final, ignore_errors=True)
        os.replace(work, final)
        info = inspect_image_folder(final / "images", name=label_set.name)
        by_state = {
            "confirmed": sum(1 for r in rows if r[3] == "confirmed"),
            "suggested": sum(1 for r in rows if r[3] == "suggested"),
        }
        by_source: dict[str, int] = {}
        for row in rows:
            by_source[row[2]] = by_source.get(row[2], 0) + 1
        data = info.to_dict()
        data["labels"] = {**by_state, "by_source": by_source, "label_set": label_set.pk}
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
