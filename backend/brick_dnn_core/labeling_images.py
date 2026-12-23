"""The images of a label set (labeling.py): uploads, thumbnails, signed links, datasets.

**Uploads.** A ZIP file (or single image files) is checked before anything is written: no
absolute paths, no ``..``, no links, only image files (hidden files and ``__MACOSX`` are
skipped), at most :data:`MAX_IMAGES` images, a limited size unpacked, and no entry that unpacks
to much more than it holds (a zip bomb). Every image is opened with Pillow (with a limit of
pixels against decompression bombs), turned upright, and written anew **without its metadata**
(EXIF: place, device, time); a thumbnail (longest side 256 px) is made from it. Images in
class folders of the ZIP (``cats/1.jpg``) come with their folder as an imported, confirmed
label; loose images are open.

**Size and time.** An image has at most :data:`MAX_PIXELS` pixels; larger JPEG photos (up to
:data:`MAX_JPEG_PIXELS`) are read at a half or a quarter of their size, which costs little,
and stored smaller; other formats are refused. Images for masks are stored at most
``labeling_masks.MAX_MASK_SIDE`` pixels a side. One request works on its images for at most
``BRICKDNN_LABEL_UPLOAD_SECONDS``: what is left is reported (``remaining``), and uploading
the same file again adds the rest (images already in the set are skipped). Work folders of
uploads that were interrupted are removed by the daily clean-up (:func:`remove_abandoned`).

Files: ``TRAINING_DIR/labelsets/<id>/images/<path>``, ``thumbs/<path>.jpg`` and ``index.json``
(the images with their size). They count as the owner's storage.

**Links.** An ``<img>`` sends no login, so the listing of items hands out short-lived signed
links (``…/file/?item=…&size=thumb&sig=…``) bound to the label set and the user; the link
only works while that user may still see the set, and only for the one image it names.

**Datasets.** "Train with this data" makes a ``Dataset(kind="images")`` whose folder holds
``labels.csv`` (path, class, source, state, split) over the images of the set, which are not
copied (brickdnn.training.datasets.list_image_files reads it).
"""

from __future__ import annotations

import contextlib
import csv
import hashlib
import io
import json
import math
import os
import shutil
import stat
import threading
import time
import uuid
import zipfile
import zlib
from collections import OrderedDict
from pathlib import Path, PurePosixPath
from typing import Any
from urllib.parse import urlencode

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core import signing
from django.db import transaction
from django.http import FileResponse, Http404
from django.urls import reverse
from django.utils.translation import gettext
from rest_framework import status
from rest_framework.request import Request
from rest_framework.response import Response

from . import budgets
from .labeling import grouped
from .models import Dataset, Label, LabelSet

INDEX_FILE = "index.json"
IMAGES = "images"
THUMBS = "thumbs"
MASKS = "masks"
THUMB_SIZE = 256
# Images in a label set at most, and pixels per stored image. A JPEG photo up to
# MAX_JPEG_PIXELS is read smaller (draft mode) and stored within MAX_PIXELS; other formats
# above MAX_PIXELS are refused (decoding them would take too much memory).
MAX_IMAGES = 20_000
MAX_PIXELS = 16_000_000
MAX_JPEG_PIXELS = 64_000_000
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


def upload_seconds() -> float:
    """How long one request may work on the images of an upload (the web server stops a
    request after 300 seconds)."""
    return float(getattr(settings, "LABEL_UPLOAD_SECONDS", 120))


def set_dir(label_set: LabelSet | int) -> Path:
    from .labeling import set_dir as folder

    return folder(label_set.pk if isinstance(label_set, LabelSet) else label_set)


# --------------------------------------------------------------------------- #
# The index of images
# --------------------------------------------------------------------------- #


# The index of a set is read for every signed file and every page: kept parsed per process
# while the file is unchanged (it is only ever replaced, never written in place).
_INDEX_CACHE: OrderedDict[str, tuple[tuple[int, int, int], list[dict], frozenset[str]]] = (
    OrderedDict()
)
_INDEX_CACHE_SIZE = 32
_INDEX_LOCK = threading.Lock()


def _cached_index(label_set: LabelSet | int) -> tuple[list[dict[str, Any]], frozenset[str]]:
    path = set_dir(label_set) / INDEX_FILE
    try:
        info = path.stat()
    except OSError:
        return [], frozenset()
    key = (info.st_mtime_ns, info.st_size, info.st_ino)
    with _INDEX_LOCK:
        found = _INDEX_CACHE.get(str(path))
        if found is not None and found[0] == key:
            _INDEX_CACHE.move_to_end(str(path))
            return found[1], found[2]
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return [], frozenset()
    entries = data if isinstance(data, list) else []
    paths = frozenset(entry["path"] for entry in entries if isinstance(entry, dict))
    with _INDEX_LOCK:
        _INDEX_CACHE[str(path)] = (key, entries, paths)
        _INDEX_CACHE.move_to_end(str(path))
        while len(_INDEX_CACHE) > _INDEX_CACHE_SIZE:
            _INDEX_CACHE.popitem(last=False)
    return entries, paths


def read_index(label_set: LabelSet | int) -> list[dict[str, Any]]:
    """``[{"path", "width", "height", "bytes"}]`` of the images, sorted by path."""
    return list(_cached_index(label_set)[0])


def index_paths(label_set: LabelSet | int) -> frozenset[str]:
    """The paths of the images of the set."""
    return _cached_index(label_set)[1]


def _write_index(folder: Path, entries: list[dict[str, Any]]) -> None:
    entries = sorted(entries, key=lambda e: e["path"])
    temporary = folder / f".{INDEX_FILE}.{uuid.uuid4().hex}"
    temporary.write_text(json.dumps(entries), encoding="utf-8")
    os.replace(temporary, folder / INDEX_FILE)


def image_entries(label_set: LabelSet, items: list[str]) -> dict[str, dict[str, Any]]:
    """What a listing shows of each image besides its label."""
    index = {entry["path"]: entry for entry in _cached_index(label_set)[0]}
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
        raise ImageError(
            gettext("The ZIP file contains an unsafe path: “%(name)s”.") % {"name": name[:80]}
        )
    if not parts or any(_hidden(part) for part in parts):
        return None
    path = PurePosixPath(*parts)
    if path.suffix.lower() not in IMAGE_EXTENSIONS:
        return None
    if len(str(path)) > MAX_PATH:
        raise ImageError(
            gettext("The path “%(path)s…” is too long (at most %(max_path)s).")
            % {"path": str(path)[:80], "max_path": MAX_PATH}
        )
    return path


def _zip_images(archive: Path, budget: int) -> list[tuple[PurePosixPath, zipfile.ZipInfo]]:
    """The image entries of a ZIP file, checked (see the module docstring)."""
    try:
        with zipfile.ZipFile(archive) as zf:
            members = zf.infolist()
    except (zipfile.BadZipFile, zlib.error, EOFError, OSError):
        raise ImageError(gettext("This is not a valid ZIP file.")) from None
    found: list[tuple[PurePosixPath, zipfile.ZipInfo]] = []
    declared = 0
    for member in members:
        if member.is_dir():
            continue
        path = safe_member_path(member.filename)
        if path is None:
            continue
        if stat.S_ISLNK(member.external_attr >> 16):
            raise ImageError(gettext("The ZIP file contains symbolic links."))
        if member.file_size > MAX_RATIO * max(member.compress_size, 1) and member.file_size > (
            1024 * 1024
        ):
            raise ImageError(
                gettext(
                    "“%(path)s” unpacks to %(file_size)s MB from %(compress_size)s KB: this is not an image."
                )
                % {
                    "path": str(path)[:80],
                    "file_size": grouped(member.file_size // 1024**2),
                    "compress_size": grouped(max(member.compress_size, 1) // 1024),
                }
            )
        declared += member.file_size
        if declared > budget:
            raise ImageError(
                gettext("The images in the ZIP file are larger than %(budget)s GB unpacked.")
                % {"budget": format(budget / 1024**3, ".1f")}
            )
        found.append((path, member))
        if len(found) > MAX_IMAGES:
            raise ImageError(
                gettext("A label set can hold at most %(max_images)s images.")
                % {"max_images": grouped(MAX_IMAGES)}
            )
    return found


def _too_many_pixels(name: str) -> ImageError:
    return ImageError(
        gettext(
            "“%(name)s” has too many pixels (at most %(max_pixels)s million, JPEG photos %(max_jpeg_pixels)s million)."
        )
        % {
            "name": name[:80],
            "max_pixels": format(MAX_PIXELS / 1000000.0, "g"),
            "max_jpeg_pixels": format(MAX_JPEG_PIXELS / 1000000.0, "g"),
        }
    )


def _clean_image(data: bytes, name: str, max_side: int | None = None):
    """Pillow image without metadata, upright, in a mode that can be saved, within
    MAX_PIXELS (and ``max_side`` pixels a side, if given). Raises :class:`ImageError`."""
    from PIL import Image, ImageOps

    try:
        with Image.open(io.BytesIO(data)) as probe:
            probe.verify()
        with Image.open(io.BytesIO(data)) as img:
            width, height = img.size
            jpeg = img.format == "JPEG"
            if width * height > (MAX_JPEG_PIXELS if jpeg else MAX_PIXELS):
                raise _too_many_pixels(name)
            if jpeg and width * height > MAX_PIXELS:
                # Decode at 1/2 or 1/4 of the size: cheap, and within MAX_PIXELS.
                factor = 2 ** math.ceil(math.log2(math.sqrt(width * height / MAX_PIXELS)))
                img.draft(img.mode, (math.ceil(width / factor), math.ceil(height / factor)))
            img.seek(0)
            upright = ImageOps.exif_transpose(img)
            upright.load()
    except Image.DecompressionBombError:
        raise _too_many_pixels(name) from None
    except ImageError:
        raise
    except Exception:
        raise ImageError(
            gettext("“%(name)s” is not an image that can be read.") % {"name": name[:80]}
        ) from None
    if upright.mode not in ("RGB", "L", "RGBA", "LA"):
        upright = upright.convert("RGBA" if "transparency" in upright.info else "RGB")
    width, height = upright.size
    scale = min(1.0, math.sqrt(MAX_PIXELS / (width * height)))
    if max_side is not None:
        scale = min(scale, max_side / max(width, height))
    if scale < 1:
        size = (max(1, int(width * scale)), max(1, int(height * scale)))
        upright = upright.resize(size, Image.LANCZOS)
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


def _max_side(label_set: LabelSet) -> int | None:
    """Images for masks are stored at most as large as a mask may be."""
    if label_set.kind != "segmentation":
        return None
    from .labeling_masks import MAX_MASK_SIDE

    return MAX_MASK_SIDE


def add_images(
    label_set: LabelSet,
    sources: list[tuple[PurePosixPath, Any]],
    user,
    *,
    imported: bool = True,
    deadline: float | None = None,
) -> dict[str, Any]:
    """Store images (``(path, reader)``, reader() -> bytes) into the set; images in class
    folders get their folder as an imported label. Stops at ``deadline`` (``time.monotonic``)
    and reports the images left (``remaining``). What was stored is counted also when an
    image fails. Returns what happened."""
    folder = set_dir(label_set)
    images, thumbs = folder / IMAGES, folder / THUMBS
    index = {entry["path"]: entry for entry in read_index(label_set)}
    folders = _class_folders([path for path, _ in sources]) if imported else set()
    max_side = _max_side(label_set)
    added = skipped = remaining = 0
    written = 0
    labels: dict[str, str] = {}
    try:
        for position, (path, reader) in enumerate(sources):
            stored = _stored_path(path)
            if str(stored) in index:
                skipped += 1
                continue
            if deadline is not None and added and time.monotonic() > deadline:
                remaining = sum(
                    1 for p, _ in sources[position:] if str(_stored_path(p)) not in index
                )
                break
            if len(index) >= MAX_IMAGES:
                raise ImageError(
                    gettext("A label set can hold at most %(max_images)s images.")
                    % {"max_images": grouped(MAX_IMAGES)}
                )
            clean = _clean_image(reader(), str(path), max_side)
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
    finally:
        if added:
            _save_added(label_set, folder, index, labels, user)
    return {
        "added": added,
        "skipped": skipped,
        "labeled": len(labels),
        "bytes": written,
        "remaining": remaining,
    }


def _save_added(
    label_set: LabelSet, folder: Path, index: dict[str, dict], labels: dict[str, str], user
) -> None:
    """The index, the labels of class folders, the number of images and their size."""
    from .labeling import changed, clean_classes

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
        label_set.size_bytes = budgets.folder_size(folder)
        label_set.save(update_fields=["classes", "n_items", "size_bytes", "updated_at"])
        changed(label_set)


def _upload_sources(
    upload, work: Path, stack: contextlib.ExitStack
) -> list[tuple[PurePosixPath, Any]]:
    """``(path, reader)`` of every image in an uploaded ZIP file or image file. A ZIP file is
    opened once (``stack`` closes it)."""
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

        try:
            zf = stack.enter_context(zipfile.ZipFile(archive))
        except (zipfile.BadZipFile, zlib.error, EOFError, OSError):
            raise ImageError(gettext("This is not a valid ZIP file.")) from None

        def reader(member: zipfile.ZipInfo):
            def read() -> bytes:
                try:
                    with zf.open(member) as handle:
                        data = handle.read(member.file_size + 1)
                except (zipfile.BadZipFile, zlib.error, EOFError, OSError):
                    raise ImageError(
                        gettext("“%(filename)s” cannot be read.")
                        % {"filename": member.filename[:80]}
                    ) from None
                if len(data) > member.file_size:
                    raise ImageError(gettext("The ZIP file lies about the size of an image."))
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
        return Response({"detail": gettext("Choose a ZIP file of images.")}, status=400)
    if int(upload.size or 0) > max_upload_bytes():
        return Response(
            {
                "detail": gettext(
                    "The file is too large. Uploads are limited to %(training_max_upload_mb)s MB."
                )
                % {"training_max_upload_mb": format(settings.TRAINING_MAX_UPLOAD_MB, "g")},
                "code": "upload_too_large",
            },
            status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )
    kind = request.data.get("kind") or "images"
    if kind not in KINDS:
        return Response({"detail": gettext("kind must be images or segmentation.")}, status=400)
    budgets.check_storage(request.user, int(upload.size or 0))
    try:
        name = clean_name(
            request.data.get("name"), default=Path(upload.name or "Images").stem[:120] or "Images"
        )
    except LabelingError as exc:
        return Response({"detail": str(exc)}, status=400)
    label_set = None
    deadline = time.monotonic() + upload_seconds()
    work = _work_dir()
    try:
        with contextlib.ExitStack() as stack:
            sources = _upload_sources(upload, work, stack)
            label_set = LabelSet.objects.create(owner=request.user, name=name, kind=kind)
            folder = set_dir(label_set)
            shutil.rmtree(folder, ignore_errors=True)  # left over from an earlier database
            folder.mkdir(parents=True)
            result = add_images(label_set, sources, request.user, deadline=deadline)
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
        return Response({"detail": gettext("A table has no images.")}, status=400)
    uploads = request.FILES.getlist("file")
    if not uploads:
        return Response({"detail": gettext("Choose a ZIP file or images.")}, status=400)
    total = sum(int(u.size or 0) for u in uploads)
    if total > max_upload_bytes():
        return Response({"detail": gettext("The files are too large.")}, status=413)
    budgets.check_storage(request.user, total)
    deadline = time.monotonic() + upload_seconds()
    work = _work_dir()
    try:
        with contextlib.ExitStack() as stack:
            sources: list[tuple[PurePosixPath, Any]] = []
            for upload in uploads:
                sources += _upload_sources(upload, work, stack)
            result = add_images(label_set, sources, request.user, deadline=deadline)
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
        raise Http404(gettext("This dataset does not exist (any more)."))
    from .training_service import dataset_dir

    info = dataset.info or {}
    root = dataset_dir(dataset.pk) / "images" / (info.get("subdir") or "")
    if (dataset_dir(dataset.pk) / "images" / LABELS_FILE).is_file():
        return Response(
            {"detail": gettext("This dataset was made from a label set: open that.")}, 400
        )
    if not root.is_dir():
        return Response({"detail": gettext("The images of this dataset are missing.")}, status=400)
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
        result = add_images(
            label_set, sources, request.user, deadline=time.monotonic() + upload_seconds()
        )
    except ImageError as exc:
        _drop(label_set)
        return Response({"detail": str(exc)}, status=400)
    except BaseException:
        _drop(label_set)
        raise
    label_set.refresh_from_db()
    return Response({**set_data(label_set), "added": result}, status=status.HTTP_201_CREATED)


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


# Work folders and sets of uploads that were interrupted (the web server stopped the
# request): removed by the daily clean-up after this long.
ABANDONED_AFTER = 6 * 3600


def remove_abandoned(now: float | None = None, dry_run: bool = False) -> dict[str, int]:
    """Called by the daily clean-up (retention.purge): the work folders of interrupted
    uploads and exports (``.upload-*`` in the folders of label sets and of datasets),
    downloads nobody asked for in a day, and label sets of images that never got one (their
    upload was interrupted)."""
    from datetime import UTC, datetime

    from .labeling import labelsets_dir
    from .training_service import training_dir

    cutoff = (now if now is not None else time.time()) - ABANDONED_AFTER
    folders = 0
    for root in (labelsets_dir(), training_dir() / "datasets"):
        for path in root.glob(".upload-*") if root.is_dir() else []:
            with contextlib.suppress(OSError):
                if path.stat().st_mtime < cutoff:
                    folders += 1
                    if not dry_run:
                        shutil.rmtree(path, ignore_errors=True)
    from .labeling_exchange import remove_downloads

    folders += remove_downloads(now=now) if not dry_run else 0
    empty = LabelSet.objects.filter(
        kind__in=KINDS,
        n_items=0,
        created_at__lt=datetime.fromtimestamp(cutoff, tz=UTC),
    ).exclude(datasets__isnull=False)
    sets = 0
    for label_set in empty:
        sets += 1
        if not dry_run:
            _drop(label_set)
    return {"folders": folders, "label_sets": sets}


# --------------------------------------------------------------------------- #
# Signed links to images, thumbnails and masks
# --------------------------------------------------------------------------- #


def _signer() -> signing.TimestampSigner:
    return signing.TimestampSigner(salt=SALT)


def signature(label_set: LabelSet, user, item: str) -> str:
    """Signs the set, the user and the item: a link opens the files of one image only."""
    return _signer().sign_object({"s": label_set.pk, "u": user.pk, "i": item})


def file_url(request: Request, label_set: LabelSet, item: str, size: str, sig: str) -> str:
    path = reverse("label-set-file", kwargs={"pk": label_set.pk})
    return f"{path}?{urlencode({'item': item, 'size': size, 'sig': sig})}"


def sign_page(request: Request, label_set: LabelSet, entries: list[dict[str, Any]]) -> None:
    """Add the signed links of the thumbnail, the image and the mask to listed items."""
    for entry in entries:
        sig = signature(label_set, request.user, entry["item"])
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
        raise Http404(gettext("This link has expired. Reload the page.")) from None
    if not isinstance(data, dict) or data.get("s") != set_id or data.get("i") != item:
        raise Http404
    user = get_user_model().objects.filter(pk=data.get("u"), is_active=True).first()
    from .labeling_team import visible

    # The owner's, or one shared with the user in a project (phase E).
    label_set = visible(user).filter(pk=set_id).first() if user else None
    if label_set is None or label_set.kind == "table":
        raise Http404
    if item not in index_paths(label_set):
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
        raise ImageError(gettext("min_confidence must be between 0.5 and 1."))
    state = readiness(label_set)
    if not state["ready"]:
        if state["reason"] == "classes":
            raise ImageError(gettext("Add at least two classes first."))
        raise ImageError(
            gettext(
                "Label at least %(min_per_class)s images of each of two classes first (%(missing)s more per class)."
            )
            % {"min_per_class": MIN_PER_CLASS, "missing": state["missing_per_class"]}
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
    known = index_paths(label_set)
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
