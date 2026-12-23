"""Dataset descriptions and file inspection (no PyTorch needed).

Five kinds of data can be used for training:

``random``   demo data generated to fit the network, with a hidden rule it can learn
``builtin``  MNIST, Fashion-MNIST or CIFAR-10 (downloaded on first use, needs torchvision),
             Shapes and Cells (generated images with a class for every pixel, see
             shapes.py, cells.py and generators.py), or Sentiment, Key lookup and Topics
             (generated texts of token ids with one class each, see textsets.py)
``csv``      a CSV file: every column but the last is a feature, the last one is the target
``images``   a folder (or ZIP file) with one sub-folder of images per class; images whose
             names start with the same ``<group>__`` stay in one part of the split
             (groups.py)
``segmentation``  a folder (or ZIP file) with images and one mask per image, see
             segmentation.py

The functions here only read metadata (columns, classes, counts) so that the API can
check a dataset against a network before any training starts. Loading the actual
tensors happens in :mod:`brickdnn.training.engine`.
"""

from __future__ import annotations

import contextlib
import csv
import itertools
import math
import shutil
import stat
import zipfile
import zlib
from collections.abc import Iterator
from dataclasses import asdict, dataclass, field, fields
from pathlib import Path, PurePosixPath
from typing import Any

from .groups import describe_groups, similar_neighbours

IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".bmp", ".gif", ".webp")
MAX_CLASSES = 1000
MIN_SAMPLES = 4
# Prepared CSV datasets (Data tab) store their split next to data.csv: one byte per data
# row, 0 training, 1 validation, 2 test (see DatasetInfo.predefined_split).
SPLIT_FILE = "split.bin"
# Where built-in datasets are downloaded when no other folder is configured (CLI).
DEFAULT_DATA_ROOT = Path.home() / ".cache" / "brickdnn" / "datasets"


class DatasetError(ValueError):
    """Raised for unusable data. The message is shown to the user."""


# --------------------------------------------------------------------------- #
# Built-in datasets
# --------------------------------------------------------------------------- #

# Shapes (shapes.py): statistics of its 400 training images, checked by the tests.
SHAPES_MEAN = (0.5556, 0.5575, 0.5419)
SHAPES_STD = (0.1903, 0.192, 0.2007)
SHAPES_PIXEL_SHARE = (0.8577, 0.0446, 0.0609, 0.0367)
# Cells (cells.py): the same for its 400 training images.
CELLS_MEAN = (0.1401, 0.0978, 0.136)
CELLS_STD = (0.1616, 0.0809, 0.1618)
CELLS_PIXEL_SHARE = (0.8079, 0.16, 0.032)


@dataclass(frozen=True)
class BuiltinDataset:
    id: str
    name: str
    description: str
    shape: tuple[int, ...]  # images: (channels, height, width); tokens: (sequence length,)
    class_names: tuple[str, ...]
    train_size: int
    test_size: int  # the official test split
    download_mb: int
    mean: tuple[float, ...]
    std: tuple[float, ...]
    # classification (one label per image) or segmentation (one label per pixel)
    task: str = "classification"
    # Generated on the fly instead of downloaded with torchvision.
    generated: bool = False
    # Segmentation: the share of the pixels of each class.
    class_pixel_share: tuple[float, ...] | None = None
    # "images", or "tokens": texts as token ids (padded to the length in ``shape``) for an
    # Input with data type long and an Embedding layer, see textsets.py.
    input_kind: str = "images"
    # Tokens: the number of words of the vocabulary (with <pad> and <unk>).
    vocab_size: int | None = None

    @property
    def is_text(self) -> bool:
        return self.input_kind == "tokens"

    def to_dict(self) -> dict[str, Any]:
        data = {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "task": self.task,
            "input_kind": self.input_kind,
            "sample_shape": list(self.shape),
            "num_classes": len(self.class_names),
            "class_names": list(self.class_names),
            "train_size": self.train_size,
            "test_size": self.test_size,
            "download_mb": self.download_mb,
        }
        if self.is_text:
            from .textsets import text_examples

            data["vocab_size"] = self.vocab_size
            data["sequence_length"] = self.shape[0]
            data["examples"] = text_examples(self.id)
        return data

    def info(self) -> DatasetInfo:
        info = DatasetInfo(
            kind="builtin",
            name=self.name,
            builtin=self.id,
            num_samples=self.train_size + self.test_size,
            sample_shape=list(self.shape),
            class_names=list(self.class_names),
            train_size=self.train_size,
            test_size=self.test_size,
        )
        if self.is_text:
            info.tokens = {"vocab_size": self.vocab_size, "length": self.shape[0]}
        if self.task == "segmentation":
            info.task = "segmentation"
            info.segmentation = {
                "mask_format": "indices",
                "ignore_index": None,
                "class_pixel_share": list(self.class_pixel_share or ()),
            }
        return info


def _text_dataset(dataset_id: str, name: str, description: str) -> BuiltinDataset:
    """A built-in text dataset of textsets.py."""
    from .textsets import TEXT_DATASETS

    _, vocabulary, length, classes, _, train, test = TEXT_DATASETS[dataset_id]
    return BuiltinDataset(
        id=dataset_id,
        name=name,
        description=description,
        shape=(length,),
        class_names=tuple(classes),
        train_size=train,
        test_size=test,
        download_mb=0,
        mean=(),
        std=(),
        generated=True,
        input_kind="tokens",
        vocab_size=len(vocabulary),
    )


BUILTIN_DATASETS: dict[str, BuiltinDataset] = {
    d.id: d
    for d in (
        BuiltinDataset(
            id="mnist",
            name="MNIST",
            description="Handwritten digits 0-9, grayscale 28×28.",
            shape=(1, 28, 28),
            class_names=tuple(str(i) for i in range(10)),
            train_size=60_000,
            test_size=10_000,
            download_mb=12,
            mean=(0.1307,),
            std=(0.3081,),
        ),
        BuiltinDataset(
            id="fashion_mnist",
            name="Fashion-MNIST",
            description="Clothing items in 10 classes, grayscale 28×28.",
            shape=(1, 28, 28),
            class_names=(
                "T-shirt/top",
                "Trouser",
                "Pullover",
                "Dress",
                "Coat",
                "Sandal",
                "Shirt",
                "Sneaker",
                "Bag",
                "Ankle boot",
            ),
            train_size=60_000,
            test_size=10_000,
            download_mb=30,
            mean=(0.2860,),
            std=(0.3530,),
        ),
        BuiltinDataset(
            id="cifar10",
            name="CIFAR-10",
            description="Small colour photos in 10 classes (planes, cars, animals …), RGB 32×32.",
            shape=(3, 32, 32),
            class_names=(
                "airplane",
                "automobile",
                "bird",
                "cat",
                "deer",
                "dog",
                "frog",
                "horse",
                "ship",
                "truck",
            ),
            train_size=50_000,
            test_size=10_000,
            download_mb=170,
            mean=(0.4914, 0.4822, 0.4465),
            std=(0.2470, 0.2435, 0.2616),
        ),
        BuiltinDataset(
            id="shapes",
            name="Shapes",
            description="Segmentation: squares, circles and triangles on noisy backgrounds, "
            "with a class for every pixel. Generated, RGB 64×64.",
            shape=(3, 64, 64),
            class_names=("background", "square", "circle", "triangle"),
            train_size=400,
            test_size=100,
            download_mb=0,
            mean=SHAPES_MEAN,
            std=SHAPES_STD,
            task="segmentation",
            generated=True,
            class_pixel_share=SHAPES_PIXEL_SHARE,
        ),
        BuiltinDataset(
            id="cells",
            name="Cells",
            description="Segmentation: cells with their nuclei, like fluorescence microscopy "
            "images, with a class for every pixel (the nuclei cover only 3 % of the pixels). "
            "Generated, RGB 96×96.",
            shape=(3, 96, 96),
            class_names=("background", "cell", "nucleus"),
            train_size=400,
            test_size=100,
            download_mb=0,
            mean=CELLS_MEAN,
            std=CELLS_STD,
            task="segmentation",
            generated=True,
            class_pixel_share=CELLS_PIXEL_SHARE,
        ),
        _text_dataset(
            "sentiment",
            "Sentiment",
            'Text: short reviews, positive or negative. Negations ("not good") flip a word '
            'and after "but" the second half decides, so the word order matters. Generated, '
            "151 words, 24 tokens per text.",
        ),
        _text_dataset(
            "lookup",
            "Key lookup",
            'Text: eight key-value pairs and a question ("c7 x2 m4 … ? x" → 2). Attention '
            "finds the asked pair; an average of the tokens stays near chance. Generated, "
            "289 tokens, 10 per text.",
        ),
        _text_dataset(
            "topics",
            "Topics",
            "Text: about science, sports, cooking or travel, recognisable by its words in any "
            "order. An easy first dataset. Generated, 161 words, 64 tokens per text.",
        ),
    )
}


def builtin_info(dataset_id: str) -> DatasetInfo:
    try:
        return BUILTIN_DATASETS[dataset_id].info()
    except KeyError:
        known = ", ".join(BUILTIN_DATASETS)
        raise DatasetError(f"Unknown dataset '{dataset_id}'. Available: {known}.") from None


# --------------------------------------------------------------------------- #
# Dataset metadata
# --------------------------------------------------------------------------- #


@dataclass
class DatasetInfo:
    """What is known about a dataset without loading it.

    Stored as JSON by the API (``to_dict``/``from_dict``) and written into every job file.
    """

    kind: str  # random | builtin | csv | images | segmentation
    name: str
    num_samples: int | None = None
    # builtin
    builtin: str | None = None
    # (channels, height, width); segmentation folders: of the most common image size
    sample_shape: list[int] | None = None
    train_size: int | None = None
    test_size: int | None = None  # the official test split
    # csv
    num_features: int | None = None
    columns: list[str] = field(default_factory=list)  # feature columns + target column (last)
    has_header: bool | None = None
    delimiter: str | None = None
    target_kind: str | None = None  # integer | number | text
    target_range: list[float] | None = None  # [min, max] of numeric targets
    # builtin, images, csv with integer or text targets
    class_names: list[str] | None = None
    # images
    class_counts: list[int] | None = None
    subdir: str | None = None  # folder (relative to the dataset dir) holding the class folders
    # csv made in the Data tab: [train, validation, test] rows of the split stored in
    # split.bin next to the CSV file. Training uses it instead of val_split / test_split.
    # Segmentation folders with train/, val/ (and test/) folders: their image counts.
    predefined_split: list[int] | None = None
    # "segmentation" for data with a class for every pixel (the built-in Shapes and
    # segmentation folders); None for one label or value per sample.
    task: str | None = None
    # Texts as token ids (the built-in Sentiment, Key lookup, Topics): {"vocab_size": V,
    # "length": L}; the samples are L token ids from 0 to V - 1 (0 is the padding).
    tokens: dict[str, Any] | None = None
    # Segmentation: how the masks are read and what was found (see segmentation.py):
    # {"mask_format": "binary" | "indices" | "levels" | "colors", "mask_values": [...] | None,
    #  "ignore_index": 255 | None, "ignored_share", "class_pixel_share": [share per class],
    #  "image_sizes": {"most_common": [w, h], "min", "max", "different"},
    #  "unmatched_images", "unmatched_masks", "unmatched_examples", "mask_size_mismatches",
    #  "mask_size_examples"}
    segmentation: dict[str, Any] | None = None
    # images, segmentation: the groups in the file names, whose images stay in one part of
    # the split (see groups.py): {"count", "largest", "single", "examples"}; {} if they give
    # none, None in datasets of older versions (never looked at).
    groups: dict[str, Any] | None = None
    # images, segmentation without groups or a split: images with neighbouring names mostly
    # show the same scene, e.g. the frames of a video (groups.similar_neighbours).
    similar_images: bool = False

    @property
    def num_classes(self) -> int | None:
        return len(self.class_names) if self.class_names is not None else None

    def to_dict(self) -> dict[str, Any]:
        data = asdict(self)
        data["num_classes"] = self.num_classes
        return data

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> DatasetInfo:
        names = {f.name for f in fields(cls)}
        return cls(**{k: v for k, v in data.items() if k in names})


def random_info() -> DatasetInfo:
    return DatasetInfo(kind="random", name="Demo data")


# --------------------------------------------------------------------------- #
# CSV files
# --------------------------------------------------------------------------- #


def parse_number(cell: str, decimal_comma: bool = False) -> float | None:
    """Parse a CSV cell as a finite number, or return ``None``."""
    text = cell.strip()
    if not text:
        return None
    try:
        value = float(text)
    except ValueError:
        if not decimal_comma or "," not in text:
            return None
        try:
            value = float(text.replace(".", "").replace(",", "."))
        except ValueError:
            return None
    return value if math.isfinite(value) else None


def _sniff_delimiter(sample: str) -> str:
    try:
        return csv.Sniffer().sniff(sample, delimiters=",;\t").delimiter
    except csv.Error:
        return ","


@contextlib.contextmanager
def open_csv(path: str | Path) -> Iterator[tuple[list[str] | None, Iterator[list[str]], str]]:
    """Open a CSV file for streaming: yields ``(header or None, rows, delimiter)``.

    The delimiter (``,``, ``;`` or tab) is detected automatically. The first row is
    treated as a header when one of its feature cells is not a number. Empty lines are
    skipped. Reading errors become :class:`DatasetError`.
    """
    try:
        f = Path(path).open(newline="", encoding="utf-8-sig")  # noqa: SIM115 (closed below)
    except OSError as exc:
        raise DatasetError(f"The CSV file cannot be opened: {exc.strerror}.") from exc
    with f:
        try:
            sample = f.read(64 * 1024)
            f.seek(0)
            delimiter = _sniff_delimiter(sample)
            rows = (
                row for row in csv.reader(f, delimiter=delimiter) if any(c.strip() for c in row)
            )
            first = next(rows, None)
            if first is None:
                raise DatasetError("The CSV file is empty.")
            decimal_comma = delimiter != ","
            is_header = len(first) < 2 or any(
                parse_number(cell, decimal_comma) is None for cell in first[:-1]
            )
            if is_header and all(parse_number(cell, decimal_comma) is not None for cell in first):
                is_header = False
            header = [c.strip() for c in first] if is_header else None
            yield header, rows if is_header else itertools.chain([first], rows), delimiter
        except UnicodeDecodeError as exc:
            raise DatasetError("The CSV file is not UTF-8 encoded text.") from exc
        except csv.Error as exc:
            raise DatasetError(f"The CSV file cannot be read: {exc}.") from exc


def read_csv(path: str | Path) -> tuple[list[str] | None, list[list[str]], str]:
    """Read a whole CSV file into ``(header or None, rows, delimiter)``, see :func:`open_csv`."""
    with open_csv(path) as (header, rows, delimiter):
        return header, list(rows), delimiter


def inspect_csv(path: str | Path, name: str | None = None) -> DatasetInfo:
    """Check a CSV file and describe it. Raises :class:`DatasetError` with a helpful message.

    The file is streamed, so memory use does not grow with its size.
    """
    with open_csv(path) as (header, rows, delimiter):
        decimal_comma = delimiter != ","
        offset = 2 if header is not None else 1  # line number of the first data row
        width = len(header) if header is not None else None
        columns = header
        count = 0
        numeric, integer = True, True
        low, high = math.inf, -math.inf
        labels: set[str] = set()  # distinct targets, up to MAX_CLASSES + 1

        for index, row in enumerate(rows):
            line = index + offset
            if width is None:
                width = len(row)
            if columns is None:
                columns = [*(f"column_{i + 1}" for i in range(width - 1)), "target"]
            if width < 2:
                break
            if len(row) != width:
                raise DatasetError(f"Line {line} has {len(row)} values, expected {width}.")
            for col, cell in enumerate(row[:-1]):
                if parse_number(cell, decimal_comma) is None:
                    shown = cell.strip()[:30] or "(empty)"
                    raise DatasetError(
                        f"Line {line}, column '{columns[col]}': '{shown}' is not a number. "
                        "All columns except the last (the target) must be numeric."
                    )
            target = row[-1].strip()
            if not target:
                raise DatasetError(f"Line {line}: the target (last column) is empty.")
            count += 1
            if len(labels) <= MAX_CLASSES:
                labels.add(target)
            if numeric:
                value = parse_number(target, decimal_comma)
                if value is None:
                    numeric = False
                else:
                    low, high = min(low, value), max(high, value)
                    integer = integer and value.is_integer()

    if width is None or width < 2:
        raise DatasetError(
            "The CSV file needs at least two columns: one or more features and the target "
            "in the last column."
        )
    if count < MIN_SAMPLES:
        raise DatasetError(f"The CSV file needs at least {MIN_SAMPLES} data rows.")

    info = DatasetInfo(
        kind="csv",
        name=name or Path(path).stem,
        num_samples=count,
        num_features=width - 1,
        columns=list(columns or []),
        has_header=header is not None,
        delimiter=delimiter,
    )
    if numeric:
        info.target_range = [low, high]
        if integer:
            info.target_kind = "integer"
            unique = sorted({int(parse_number(t, decimal_comma) or 0) for t in labels})
            if len(labels) <= MAX_CLASSES:
                info.class_names = [str(v) for v in unique]
        else:
            info.target_kind = "number"
    else:
        info.target_kind = "text"
        if len(labels) > MAX_CLASSES:
            raise DatasetError(
                f"The target column has more than {MAX_CLASSES:,} different text values. "
                f"Classification supports at most {MAX_CLASSES} classes."
            )
        info.class_names = sorted(labels)
    return info


# --------------------------------------------------------------------------- #
# Image folders
# --------------------------------------------------------------------------- #


def _hidden(name: str) -> bool:
    return name.startswith(".") or name == "__MACOSX"


def _is_image(path: Path) -> bool:
    return path.suffix.lower() in IMAGE_EXTENSIONS and not _hidden(path.name)


def _has_images(folder: Path) -> bool:
    return any(c.is_file() and _is_image(c) for c in folder.iterdir())


def find_image_root(path: str | Path) -> Path:
    """Skip wrapper folders: ``data.zip -> data/ -> cats/, dogs/`` gives ``data/``.

    A single folder that directly contains images is a class folder, not a wrapper.
    """
    root = Path(path)
    if (root / LABELS_FILE).is_file():
        return root
    for _ in range(5):
        children = [c for c in root.iterdir() if not _hidden(c.name)]
        dirs = [c for c in children if c.is_dir()]
        if len(dirs) == 1 and not _has_images(root) and not _has_images(dirs[0]):
            root = dirs[0]
        else:
            break
    return root


# A dataset of labeled images (Brick DNN's labeling, brick_dnn_core/labeling_images.py): a list
# of images with their classes instead of class folders, next to the images it names.
LABELS_FILE = "labels.csv"
SPLIT_NAMES = {"train": 0, "val": 1, "test": 2}


def _labeled_rows(root: Path) -> list[tuple[Path, str, int | None]]:
    """``(image, class, split)`` of a ``labels.csv`` in ``root``. The paths are relative to
    ``root`` and must stay inside the folder two levels above it (the training data)."""
    base = root.resolve().parent.parent.parent
    rows: list[tuple[Path, str, int | None]] = []
    with (root / LABELS_FILE).open(newline="", encoding="utf-8") as handle:
        for record in csv.DictReader(handle):
            relative = record.get("path") or ""
            name = (record.get("class") or "").strip()
            if not relative or not name:
                continue
            path = (root / relative).resolve()
            if not path.is_relative_to(base):
                raise DatasetError("The list of labeled images points outside of its data.")
            rows.append((path, name, SPLIT_NAMES.get((record.get("split") or "").strip())))
    return rows


def labeled_split(root: str | Path) -> dict[Path, int] | None:
    """The stored split of a dataset of labeled images (0 train, 1 val, 2 test), or None."""
    root = Path(root)
    if not (root / LABELS_FILE).is_file():
        return None
    rows = _labeled_rows(root)
    if any(split is None for _, _, split in rows):
        return None
    return {path: int(split) for path, _, split in rows if split is not None}


def list_image_files(root: str | Path) -> dict[str, list[Path]]:
    """Map every class folder (sorted by name) to its image files (sorted, recursive). A
    folder with ``labels.csv`` maps the classes named there to the images listed there."""
    root = Path(root)
    result: dict[str, list[Path]] = {}
    if (root / LABELS_FILE).is_file():
        for path, name, _ in sorted(_labeled_rows(root), key=lambda row: (row[1], str(row[0]))):
            if path.is_file() and _is_image(path):
                result.setdefault(name, []).append(path)
        return dict(sorted(result.items()))
    for class_dir in sorted(c for c in root.iterdir() if c.is_dir() and not _hidden(c.name)):
        files = sorted(
            p
            for p in class_dir.rglob("*")
            if p.is_file()
            and _is_image(p)
            and not any(_hidden(part) for part in p.relative_to(class_dir).parts)
        )
        if files:
            result[class_dir.name] = files
    return result


def inspect_image_folder(path: str | Path, name: str | None = None) -> DatasetInfo:
    """Check a folder with one sub-folder of images per class."""
    path = Path(path)
    if not path.is_dir():
        raise DatasetError(f"'{path}' is not a folder.")
    root = find_image_root(path)
    classes = list_image_files(root)
    if not classes:
        if any(_is_image(p) for p in root.iterdir()):
            raise DatasetError(
                "The images must be sorted into one folder per class, "
                "e.g. cats/001.jpg and dogs/001.jpg."
            )
        raise DatasetError(
            "No images found. Supported formats: " + ", ".join(IMAGE_EXTENSIONS) + "."
        )
    if len(classes) < 2:
        only = next(iter(classes))
        raise DatasetError(
            f"Found only one class folder ('{only}'). Classification needs at least two "
            "classes, one folder per class."
        )
    if len(classes) > MAX_CLASSES:
        raise DatasetError(f"Found {len(classes)} class folders; at most {MAX_CLASSES} allowed.")
    counts = [len(files) for files in classes.values()]
    if sum(counts) < MIN_SAMPLES:
        raise DatasetError(f"The dataset needs at least {MIN_SAMPLES} images.")
    subdir = root.relative_to(path).as_posix()
    predefined = None
    split = labeled_split(root)
    if split is not None:
        parts = [split.get(f.resolve(), 0) for files in classes.values() for f in files]
        predefined = [parts.count(0), parts.count(1), parts.count(2)]
    images = [file for files in classes.values() for file in files]
    groups = describe_groups(
        [file.stem for file in images],
        [name for name, files in classes.items() for _ in files],
    )
    return DatasetInfo(
        kind="images",
        name=name or path.name,
        num_samples=sum(counts),
        class_names=list(classes),
        class_counts=counts,
        subdir="" if subdir == "." else subdir,
        predefined_split=predefined,
        groups=groups or {},
        similar_images=groups is None and predefined is None and similar_neighbours(images),
    )


# Small text files that are extracted with the images: the class names of a segmentation
# dataset (see segmentation.py).
EXTRA_FILES = ("classes.txt", "classes.json")


def extract_image_zip(
    zip_path: str | Path,
    dest: str | Path,
    *,
    max_files: int = 200_000,
    max_bytes: int = 4 * 1024**3,
) -> int:
    """Safely extract the images of a ZIP file into ``dest`` and return their number.

    Only image files are extracted (and classes.txt / classes.json, which name the classes
    of a segmentation dataset). Absolute paths, ``..`` components and symbolic links
    are rejected, hidden files and ``__MACOSX`` folders are skipped, and the number of
    files and the uncompressed size are limited (also when the ZIP lies about sizes).
    """
    dest = Path(dest)
    dest.mkdir(parents=True, exist_ok=True)
    count = 0  # images
    files = 0  # everything that is extracted
    total = 0
    try:
        with zipfile.ZipFile(zip_path) as archive:
            for member in archive.infolist():
                if member.is_dir():
                    continue
                name = member.filename.replace("\\", "/")
                parts = PurePosixPath(name).parts
                if name.startswith("/") or ".." in parts or (parts and ":" in parts[0]):
                    raise DatasetError(f"The ZIP file contains an unsafe path: '{name[:80]}'.")
                if any(_hidden(part) for part in parts):
                    continue
                extra = PurePosixPath(name).name.lower() in EXTRA_FILES
                if not extra and PurePosixPath(name).suffix.lower() not in IMAGE_EXTENSIONS:
                    continue
                if stat.S_ISLNK(member.external_attr >> 16):
                    raise DatasetError("The ZIP file contains symbolic links.")
                files += 1
                if files > max_files:
                    raise DatasetError(f"The ZIP file contains more than {max_files:,} images.")
                count += 0 if extra else 1
                target = dest.joinpath(*parts)
                target.parent.mkdir(parents=True, exist_ok=True)
                with archive.open(member) as src, target.open("wb") as out:
                    while chunk := src.read(1024 * 1024):
                        total += len(chunk)
                        if total > max_bytes:
                            raise DatasetError(
                                "The images in the ZIP file are larger than "
                                f"{max_bytes / 1024**3:.1f} GB when unpacked."
                            )
                        out.write(chunk)
    except (zipfile.BadZipFile, zlib.error, EOFError) as exc:
        shutil.rmtree(dest, ignore_errors=True)
        raise DatasetError("This is not a valid ZIP file.") from exc
    except (DatasetError, OSError, RuntimeError, NotImplementedError) as exc:
        shutil.rmtree(dest, ignore_errors=True)
        if isinstance(exc, DatasetError):
            raise
        raise DatasetError(f"The ZIP file cannot be extracted: {exc}") from exc
    if count == 0:
        shutil.rmtree(dest, ignore_errors=True)
        raise DatasetError(
            "The ZIP file contains no images. Supported formats: "
            + ", ".join(IMAGE_EXTENSIONS)
            + "."
        )
    return count
