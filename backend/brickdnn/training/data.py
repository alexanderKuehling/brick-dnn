"""Turn a dataset into tensors the way the :class:`TrainingPlan` says.

Every dataset becomes two or three *sources*: training, validation (empty with a
validation split of 0, or a prepared split without validation rows) and, if the settings
ask for one, a test set that is only used once after training (built-in datasets always
have one: their official test split). A source knows its length
and returns ready-to-use batches for a tensor of sample indices; images are kept as
``uint8`` and only converted to normalised floats batch by batch, which keeps memory low
(CIFAR-10 as float32 would need about 600 MB).
"""

from __future__ import annotations

import math
import time
import traceback
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

import torch
import torch.nn.functional as F

from .compat import TrainingPlan
from .config import TrainingConfig
from .datasets import (
    BUILTIN_DATASETS,
    BuiltinDataset,
    DatasetError,
    DatasetInfo,
    labeled_split,
    list_image_files,
)
from .groups import group_parts, name_groups, split_text, splits_by_groups
from .reporting import Reporter, StopTraining, TrainingError, short_error
from .tabular import (
    CHANGED,
    csv_columns,
    csv_rows,
    held_out_size,
    read_split,
    split_sizes,
    val_size_for,
)

Batch = tuple[list[torch.Tensor], list[torch.Tensor]]

# Demo data: this many samples in total, split into training and validation (and test), but fewer
# for large inputs so that all demo tensors together stay below DEMO_BYTES.
DEMO_SAMPLES = 2560
DEMO_BYTES = 500 * 1024**2
# Token inputs of demo data only use the first ids of the vocabulary, so that every id
# is seen often enough to be learned within a few epochs.
DEMO_VOCAB = 256
# Image datasets up to this size (uint8) are loaded into memory before training.
PRELOAD_BYTES = 2 * 1024**3
# Mean/std of converted built-in images are estimated from at most this many images,
# converted in chunks of about this size (float32).
STATS_SAMPLES = 10_000
STATS_CHUNK_BYTES = 64 * 1024**2
# Built-in datasets come with an official test split, which always is the test set
# (test_split is not used); validation data is taken from the training split (val_split).
# With max_samples, the official test split is shrunk as if it were 20 % of all samples.
BUILTIN_TEST_SHARE = 0.2
# CSV files are parsed in blocks of this many rows.
CSV_BLOCK_ROWS = 4096
# Rows per chunk when computing statistics of tabular data.
STATS_CHUNK_ROWS = 65_536
LUMINANCE = (0.299, 0.587, 0.114)


class Source(Protocol):
    def __len__(self) -> int: ...

    def batch(self, indices: torch.Tensor) -> Batch: ...


@dataclass
class PreparedData:
    train: Source
    val: Source  # may be empty (no validation data): see ``has_val``
    preprocessing: dict[str, Any]
    # Regression on CSV data: standard deviation of the target, to report the
    # validation RMSE in the units of the CSV file.
    target_std: float | None = None
    # Held out until training is over (None: the settings ask for no test set).
    test: Source | None = None

    @property
    def has_val(self) -> bool:
        """True if there is validation data (it chooses the kept epoch, early stopping and
        the best trial of a search)."""
        return len(self.val) > 0


# --------------------------------------------------------------------------- #
# Sources
# --------------------------------------------------------------------------- #


class TensorSource:
    """Samples held in memory. ``transforms`` convert stored inputs (e.g. uint8 images)."""

    def __init__(
        self,
        inputs: list[torch.Tensor],
        targets: list[torch.Tensor],
        transforms: list[Callable[[torch.Tensor], torch.Tensor] | None] | None = None,
    ):
        self.inputs = inputs
        self.targets = targets
        self.transforms = transforms or [None] * len(inputs)

    def __len__(self) -> int:
        return len(self.targets[0])

    def batch(self, indices: torch.Tensor) -> Batch:
        inputs = [
            t(x[indices]) if t is not None else x[indices]
            for x, t in zip(self.inputs, self.transforms, strict=True)
        ]
        return inputs, [y[indices] for y in self.targets]


class Subset:
    """A view of some samples of another source (no copy)."""

    def __init__(self, source: Source, indices: torch.Tensor):
        self.source = source
        self.indices = indices

    def __len__(self) -> int:
        return len(self.indices)

    def batch(self, indices: torch.Tensor) -> Batch:
        return self.source.batch(self.indices[indices])


class ImageFileSource:
    """Images read from disk for every batch (datasets that do not fit into memory)."""

    def __init__(
        self,
        files: list[Path],
        labels: torch.Tensor,
        root: Path,
        image: dict[str, Any],
        transform: Callable[[torch.Tensor], torch.Tensor],
    ):
        self.files = files
        self.labels = labels
        self.root = root
        self.image = image
        self.transform = transform

    def __len__(self) -> int:
        return len(self.files)

    def batch(self, indices: torch.Tensor) -> Batch:
        images = torch.stack(
            [load_image(self.files[i], self.image, self.root) for i in indices.tolist()]
        )
        return [self.transform(images)], [self.labels[indices]]


# Labels are counted in chunks of this many values (masks hold one per pixel).
COUNT_CHUNK = 1 << 22


def _stored_labels(source: Any, index: int) -> torch.Tensor | None:
    """The targets ``index`` of every sample of ``source`` without loading its inputs, if
    the source keeps them (None: they are only known batch by batch). Masks are counted at
    their stored size."""
    if isinstance(source, Subset):
        labels = _stored_labels(source.source, index)
        return labels[source.indices] if labels is not None else None
    if isinstance(source, TensorSource):
        return source.targets[index]
    if index == 0 and isinstance(getattr(source, "labels", None), torch.Tensor):
        return source.labels  # ImageFileSource
    if index == 0 and isinstance(getattr(source, "masks", None), torch.Tensor):
        return source.masks  # segdata.MaskTensorSource
    return None


def _masks_of(source: Any) -> Callable[[torch.Tensor], torch.Tensor] | None:
    """Reads only the masks of samples (segmentation files), if the source can."""
    if isinstance(source, Subset):
        inner = _masks_of(source.source)
        return (lambda indices: inner(source.indices[indices])) if inner is not None else None
    return getattr(source, "masks_of", None)


def class_counts(
    source: Source, index: int, num_classes: int, batch_size: int = 256
) -> list[float]:
    """How often every one of ``num_classes`` classes occurs in the targets ``index`` of
    ``source`` (class indices, or the pixels of masks; other values such as ignored pixels
    are not counted). Sources that only read their samples batch by batch are read once
    (segmentation files: only their masks)."""
    counts = torch.zeros(num_classes, dtype=torch.float64)

    def add(labels: torch.Tensor) -> None:
        flat = labels.reshape(-1)
        for start in range(0, len(flat), COUNT_CHUNK):
            chunk = flat[start : start + COUNT_CHUNK].long()
            chunk = chunk[(chunk >= 0) & (chunk < num_classes)]
            counts.add_(torch.bincount(chunk, minlength=num_classes).double())

    stored = _stored_labels(source, index)
    if stored is not None:
        add(stored)
        return counts.tolist()
    order = torch.arange(len(source))
    masks_of = _masks_of(source)
    for indices in order.split(batch_size):
        if index == 0 and masks_of is not None:
            add(masks_of(indices))
        else:
            add(source.batch(indices)[1][index])
    return counts.tolist()


def iterate_batches(
    source: Source,
    batch_size: int,
    *,
    shuffle: bool = False,
    drop_last: bool = False,
    generator: torch.Generator | None = None,
):
    n = len(source)
    if n == 0:
        return  # torch.arange(0).split() would still give one empty batch
    order = torch.randperm(n, generator=generator) if shuffle else torch.arange(n)
    for indices in order.split(batch_size):
        if drop_last and len(indices) < batch_size:
            break
        yield source.batch(indices)


def split_indices(
    n: int,
    val_split: float,
    max_samples: int | None,
    generator: torch.Generator,
    test_split: float = 0.0,
) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor | None]:
    """Random (seeded) training/validation/test split; the test part is None without
    ``test_split``.

    ``max_samples`` caps the training part and shrinks the validation and test parts in
    proportion, so a quick experiment on a large dataset does not validate on all of it.
    """
    _, n_val, n_test = split_sizes(n, val_split, test_split)
    order = torch.randperm(n, generator=generator)
    test = order[:n_test] if n_test else None
    val = order[n_test : n_test + n_val]
    train = order[n_test + n_val :]
    if max_samples is not None:
        train_share = 1 - val_split - test_split
        train = train[:max_samples]
        val = val[: held_out_size(max_samples, val_split, train_share)]
        if test is not None:
            test = test[: held_out_size(max_samples, test_split, train_share)]
    return train, val, test


def grouped_split_indices(
    groups: list[str],
    val_split: float,
    max_samples: int | None,
    generator: torch.Generator,
    test_split: float = 0.0,
) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor | None]:
    """Like :func:`split_indices`, but all samples of a group are in the same part (see
    groups.py), so the parts have about the wanted sizes. Every part is in the order of the
    samples."""
    wanted = split_sizes(len(groups), val_split, test_split)
    order = torch.randperm(len(set(groups)), generator=generator).tolist()
    parts = torch.tensor(group_parts(groups, wanted, order), dtype=torch.uint8)
    return predefined_split_indices(parts, max_samples, generator)


def image_split(
    stems: list[str],
    config: TrainingConfig,
    generator: torch.Generator,
    by_groups: bool,
    classes: list[int] | None = None,
) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor | None, dict[str, Any] | None]:
    """The training, validation and test rows of uploaded images without a split of their
    own, by the groups in their file names (``stems``, without endings; ``classes``: the
    class of every image of an image folder) or at random, and for a split by groups what
    ``preprocessing["split"]`` says about it. The explanations repeat it (explain/data.py)."""
    groups = name_groups(stems, classes) if by_groups else None
    if groups is None:
        train, val, test = split_indices(
            len(stems), config.val_split, config.max_samples, generator, config.test_split
        )
        return train, val, test, None
    train, val, test = grouped_split_indices(
        groups, config.val_split, config.max_samples, generator, config.test_split
    )
    parts = [part.tolist() if part is not None else [] for part in (train, val, test)]
    return (
        train,
        val,
        test,
        {
            "source": "groups",
            "counts": [len(part) for part in parts],
            "groups": [len({groups[i] for i in part}) for part in parts],
        },
    )


def read_split_file(path: Path, n: int, expected: list[int] | None = None) -> torch.Tensor:
    """The split stored with a prepared CSV file as a uint8 tensor (see
    :func:`.tabular.read_split`)."""
    return torch.frombuffer(bytearray(read_split(path, n, expected)), dtype=torch.uint8)


def predefined_split_indices(
    split: torch.Tensor, max_samples: int | None, generator: torch.Generator
) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor | None]:
    """Training, validation and test rows of a stored split (the test part is None if it
    has no rows). ``max_samples`` caps the training part and shrinks the other parts in
    proportion (random rows, seeded), like :func:`split_indices`."""
    parts = [(split == label).nonzero().flatten() for label in range(3)]
    n_train = len(parts[0])
    if max_samples is not None and max_samples < n_train:
        sizes = [max_samples]
        sizes += [min(len(p), held_out_size(max_samples, len(p), n_train)) for p in parts[1:]]
        parts = [
            p[torch.randperm(len(p), generator=generator)[:size].sort().values]
            for p, size in zip(parts, sizes, strict=True)
        ]
    train, val, test = parts
    return train, val, test if len(test) else None


# --------------------------------------------------------------------------- #
# Images
# --------------------------------------------------------------------------- #


def convert_channels(x: torch.Tensor, channels: int) -> torch.Tensor:
    """(N, C, H, W) floats: RGB -> grayscale (luminance) or grayscale -> RGB."""
    have = x.shape[1]
    if have == channels:
        return x
    if channels == 1 and have == 3:
        weights = torch.tensor(LUMINANCE, dtype=x.dtype, device=x.device).view(1, 3, 1, 1)
        return (x * weights).sum(dim=1, keepdim=True)
    if channels == 1:
        return x.mean(dim=1, keepdim=True)
    if have == 1:
        return x.expand(-1, channels, -1, -1)
    raise TrainingError(f"Cannot convert images with {have} channels to {channels}.")


def resize(x: torch.Tensor, height: int, width: int) -> torch.Tensor:
    """Bilinear resize of (N, C, H, W) floats, antialiased when shrinking."""
    h, w = x.shape[-2:]
    if (h, w) == (height, width):
        return x
    shrink = height < h or width < w
    return F.interpolate(
        x, size=(height, width), mode="bilinear", align_corners=False, antialias=shrink
    )


def apply_layout(x: torch.Tensor, layout: str) -> torch.Tensor:
    """``chw`` keeps (N, C, H, W), ``hw`` gives (N, H, W), ``flat`` gives (N, C·H·W)."""
    if layout == "hw":
        return x[:, 0]
    if layout == "flat":
        return x.flatten(1)
    return x


class ImageTransform:
    """uint8 images (N, C, H, W) of any size -> normalised floats as the network expects."""

    def __init__(self, image: dict[str, Any], mean: list[float], std: list[float]):
        self.image = image
        self.mean = torch.tensor(mean, dtype=torch.float32).view(1, -1, 1, 1)
        self.std = torch.tensor(std, dtype=torch.float32).view(1, -1, 1, 1)

    def to_unit(self, images: torch.Tensor) -> torch.Tensor:
        """Converted and resized, values in [0, 1] (not normalised)."""
        x = images.float().div_(255.0)
        x = convert_channels(x, self.image["channels"])
        return resize(x, self.image["height"], self.image["width"])

    def __call__(self, images: torch.Tensor) -> torch.Tensor:
        x = (self.to_unit(images) - self.mean) / self.std
        return apply_layout(x, self.image["layout"])


def _pil():
    try:
        from PIL import Image
    except ImportError:  # pragma: no cover - Pillow comes with torchvision
        raise TrainingError(
            "Reading images needs Pillow. Install it with: pip install pillow"
        ) from None
    return Image


def load_image(path: Path, image: dict[str, Any], root: Path) -> torch.Tensor:
    """Read one image file as uint8 (C, H, W) with the planned channels and size."""
    Image = _pil()
    channels, height, width = image["channels"], image["height"], image["width"]
    try:
        with Image.open(path) as img:
            img = img.convert("L" if channels == 1 else "RGB")
            if img.size != (width, height):
                img = img.resize((width, height), Image.BILINEAR)
            data = bytearray(img.tobytes())
    except Exception as exc:
        try:
            name = path.relative_to(root).as_posix()
        except ValueError:
            name = path.name
        raise TrainingError(
            f"Cannot read the image '{name}'. Remove it from the dataset or replace it."
        ) from exc
    pixels = torch.frombuffer(data, dtype=torch.uint8).view(height, width, channels)
    return pixels.permute(2, 0, 1).contiguous()


def _image_preprocessing(
    image: dict[str, Any], mean: list[float], std: list[float], class_names: list[str]
) -> dict[str, Any]:
    return {
        "kind": "image",
        "channels": image["channels"],
        "height": image["height"],
        "width": image["width"],
        "layout": image["layout"],
        "resize": "bilinear",
        "scale": "pixel / 255",
        "mean": [round(m, 6) for m in mean],
        "std": [round(s, 6) for s in std],
        "class_names": class_names,
    }


# --------------------------------------------------------------------------- #
# Entry point
# --------------------------------------------------------------------------- #


def prepare_data(
    plan: TrainingPlan,
    info: DatasetInfo,
    path: str | Path | None,
    config: TrainingConfig,
    data_root: str | Path | None,
    reporter: Reporter,
    generator: torch.Generator,
) -> PreparedData:
    """Load (or generate) the data for ``plan``. Raises :class:`TrainingError`."""
    try:
        if plan.task == "segmentation":
            from .segdata import segmentation_data

            return segmentation_data(plan, info, path, config, reporter, generator)
        if info.kind == "random":
            return demo_data(plan, config, generator, reporter)
        if info.kind == "builtin" and info.tokens is not None:
            return text_data(plan, info, config, reporter, generator)
        if info.kind == "builtin":
            if data_root is None:
                raise TrainingError("No folder for downloaded datasets was configured.")
            return builtin_data(plan, info, Path(data_root), config, reporter, generator)
        if path is None:
            raise TrainingError("The dataset has no file. Upload it again.")
        if info.kind == "csv":
            return csv_data(plan, info, Path(path), config, reporter, generator)
        if info.kind == "images":
            return image_folder_data(plan, info, Path(path), config, reporter, generator)
    except DatasetError as exc:
        raise TrainingError(str(exc)) from exc
    raise TrainingError(f"Unknown dataset kind '{info.kind}'.")


# --------------------------------------------------------------------------- #
# Demo data
# --------------------------------------------------------------------------- #


def _pattern(shape: list[int], generator: torch.Generator) -> torch.Tensor:
    """A fixed pattern that survives pooling: for rank >= 2 it is the sum of a profile
    along the first axis (channels) and one along the last axis (features / width)."""
    if len(shape) <= 1:
        return torch.randn(shape, generator=generator)
    first = torch.randn(shape[0], generator=generator).view(-1, *[1] * (len(shape) - 1))
    last = torch.randn(shape[-1], generator=generator)
    return ((first + last) / math.sqrt(2)).expand(shape)


def demo_samples(
    plan: TrainingPlan, n: int, generator: torch.Generator, rule: torch.Generator
) -> tuple[list[torch.Tensor], list[torch.Tensor]]:
    """Generate ``n`` samples that follow a hidden rule.

    Every input carries a hidden 2-D direction ``u`` (radius 0.5-1, random angle): float
    inputs are noise plus ``u`` times two fixed patterns, token inputs draw their ids from
    four groups with probabilities that depend on ``u``. The directions of all inputs are
    added up; a class target is the sector (one of K equal slices of the circle) that the
    sum points to, a value target a fixed linear function of it (unit variance).
    The ``rule`` generator fixes the patterns, ``generator`` draws the samples.
    """
    total = torch.zeros(n, 2)
    inputs = []
    for spec in plan.inputs:
        shape = list(spec["shape"])
        angle = torch.rand(n, generator=generator) * (2 * math.pi)
        radius = 0.5 + 0.5 * torch.rand(n, generator=generator)
        u = torch.stack([radius * angle.cos(), radius * angle.sin()], dim=1)
        total += u
        if spec["dtype"] == "long":
            vocab = int(spec.get("vocab") or 2)
            group_size = max(1, min(vocab, DEMO_VOCAB) // 4)
            probs = torch.stack([1 + u[:, 0], 1 - u[:, 0], 1 + u[:, 1], 1 - u[:, 1]], 1) / 4
            length = math.prod(shape)
            groups = torch.multinomial(probs, length, replacement=True, generator=generator)
            offsets = torch.randint(0, group_size, (n, length), generator=generator)
            tokens = (groups * group_size + offsets).clamp(max=vocab - 1)
            inputs.append(tokens.view(n, *shape))
        else:
            p1, p2 = _pattern(shape, rule), _pattern(shape, rule)
            x = torch.randn(n, *shape, generator=generator)
            view = (-1, *[1] * len(shape))
            step = max(1, 2**22 // max(1, math.prod(shape)))  # add the signal in chunks
            for start in range(0, n, step):
                part = u[start : start + step]
                signal = part[:, 0].view(view) * p1 + part[:, 1].view(view) * p2
                x[start : start + step] += 1.5 * signal
            inputs.append(x)

    # E[radius²] = 7/12, so each coordinate of one direction has variance 7/24.
    scale = math.sqrt(len(plan.inputs) * 7 / 24)
    targets = []
    for target in plan.targets:
        if target["kind"] == "class":
            k = int(target["num_classes"])
            offset = float(torch.rand(1, generator=rule)) * 2 * math.pi
            angle = (torch.atan2(total[:, 1], total[:, 0]) - offset) % (2 * math.pi)
            targets.append((angle / (2 * math.pi / k)).long().clamp(0, k - 1))
        else:
            shape = list(target["shape"])
            weights = torch.randn(math.prod(shape), 2, generator=rule)
            weights = weights / weights.norm(dim=1, keepdim=True)
            targets.append((total @ weights.T / scale).view(n, *shape))
    return inputs, targets


def _demo_sample_bytes(plan: TrainingPlan) -> int:
    size = 0
    for spec in plan.inputs:
        size += math.prod(spec["shape"]) * (8 if spec["dtype"] == "long" else 4)
    for target in plan.targets:
        size += 8 if target["kind"] == "class" else 4 * math.prod(target["shape"])
    return max(size, 1)


def demo_data(
    plan: TrainingPlan,
    config: TrainingConfig,
    generator: torch.Generator,
    reporter: Reporter | None = None,
) -> PreparedData:
    val_split, test_split = config.val_split, config.test_split
    least = 1 + int(val_split > 0) + int(config.has_test)
    total = min(DEMO_SAMPLES, max(least, DEMO_BYTES // _demo_sample_bytes(plan)))
    n_train, n_val, n_test = split_sizes(total, val_split, test_split)
    if config.max_samples is not None and config.max_samples < n_train:
        n_train = config.max_samples
        train_share = 1 - val_split - test_split
        n_val = min(n_val, held_out_size(config.max_samples, val_split, train_share))
        if n_test:
            n_test = min(n_test, held_out_size(config.max_samples, test_split, train_share))
    if total < DEMO_SAMPLES and reporter is not None:
        reporter.log(
            f"The inputs are large, so the demo data has only {n_train + n_val + n_test:,} samples."
        )
    rule = torch.Generator().manual_seed(int(torch.randint(0, 2**31, (1,), generator=generator)))
    inputs, targets = demo_samples(plan, n_train + n_val + n_test, generator, rule)

    def part(start: int, stop: int) -> TensorSource:
        return TensorSource([x[start:stop] for x in inputs], [y[start:stop] for y in targets])

    end_val = n_train + n_val
    test = part(end_val, end_val + n_test) if n_test else None
    return PreparedData(part(0, n_train), part(n_train, end_val), {"kind": "demo"}, test=test)


# --------------------------------------------------------------------------- #
# Built-in datasets (torchvision)
# --------------------------------------------------------------------------- #


def open_torchvision(dataset_id: str, root: Path, train: bool, download: bool) -> Any:
    """Open a torchvision dataset (replaced by fake data in the tests)."""
    try:
        from torchvision import datasets
    except ImportError as exc:
        raise TrainingError(
            "The built-in datasets need torchvision. Install it with: pip install torchvision"
        ) from exc
    except Exception as exc:  # e.g. a torchvision build that does not match PyTorch
        traceback.print_exc()
        raise TrainingError(
            f"torchvision cannot be loaded ({short_error(exc)}). Install the torchvision "
            f"version that matches PyTorch {torch.__version__}."
        ) from exc

    classes = {
        "mnist": datasets.MNIST,
        "fashion_mnist": datasets.FashionMNIST,
        "cifar10": datasets.CIFAR10,
    }
    return classes[dataset_id](root=str(root), train=train, download=download)


def _as_nchw(data: Any) -> torch.Tensor:
    """torchvision ``.data`` (MNIST: tensor N×H×W, CIFAR: numpy N×H×W×C) -> uint8 N×C×H×W."""
    images = data if isinstance(data, torch.Tensor) else torch.as_tensor(data)
    images = images.to(torch.uint8)
    if images.dim() == 3:
        return images.unsqueeze(1)
    if images.dim() == 4 and images.shape[-1] in (1, 3) and images.shape[1] not in (1, 3):
        return images.permute(0, 3, 1, 2).contiguous()
    return images


def _channel_stats(
    images: torch.Tensor,
    transform: ImageTransform,
    generator: torch.Generator,
    indices: torch.Tensor | None = None,
) -> tuple[list[float], list[float]]:
    """Per-channel mean and std of converted images (estimated on a random subset),
    optionally only of the images at ``indices``."""
    if indices is not None:
        if len(indices) > STATS_SAMPLES:
            indices = indices[torch.randperm(len(indices), generator=generator)[:STATS_SAMPLES]]
        images = images[indices]
    elif len(images) > STATS_SAMPLES:
        images = images[torch.randperm(len(images), generator=generator)[:STATS_SAMPLES]]
    image = transform.image
    channels = image["channels"]
    largest = max(
        math.prod(images.shape[1:]),
        max(channels, images.shape[1]) * image["height"] * image["width"],
    )
    chunk = max(1, STATS_CHUNK_BYTES // (4 * largest))
    total = torch.zeros(channels, dtype=torch.float64)
    total_sq = torch.zeros(channels, dtype=torch.float64)
    count = 0
    for part in images.split(chunk):
        x = transform.to_unit(part)
        total += x.sum(dim=(0, 2, 3), dtype=torch.float64)
        total_sq += x.square().sum(dim=(0, 2, 3), dtype=torch.float64)
        count += x.shape[0] * x.shape[2] * x.shape[3]
    mean = total / count
    std = (total_sq / count - mean * mean).clamp_min(1e-12).sqrt()
    return mean.tolist(), [max(s, 1e-3) for s in std.tolist()]


def _open_splits(spec: BuiltinDataset, root: Path, download: bool) -> tuple[Any, Any]:
    return (
        open_torchvision(spec.id, root, True, download),
        open_torchvision(spec.id, root, False, download),
    )


def _open_builtin(spec: BuiltinDataset, root: Path, reporter: Reporter) -> tuple[Any, Any]:
    """Open the training and test split of a built-in dataset, downloading it if needed."""
    reporter.status("preparing", f"Loading {spec.name} …")
    try:
        return _open_splits(spec, root, download=False)
    except TrainingError:
        raise
    except Exception as exc:
        # torchvision: "Dataset not found [or corrupted]. You can use download=True …"
        if not (isinstance(exc, RuntimeError) and "not found" in str(exc).lower()):
            traceback.print_exc()
            raise TrainingError(
                f"Could not load {spec.name} ({short_error(exc)}). The downloaded files may be "
                f"damaged: delete the folder {root} and try again."
            ) from exc
    reporter.status("preparing", f"Downloading {spec.name} …")
    reporter.log(f"Downloading {spec.name} (about {spec.download_mb} MB) …")
    root.mkdir(parents=True, exist_ok=True)
    try:
        splits = _open_splits(spec, root, download=True)
    except TrainingError:
        raise
    except Exception as exc:
        traceback.print_exc()
        raise TrainingError(
            f"Could not download {spec.name}. Check the internet connection of the server."
        ) from exc
    reporter.log(f"Downloaded {spec.name}.")
    return splits


def builtin_data(
    plan: TrainingPlan,
    info: DatasetInfo,
    data_root: Path,
    config: TrainingConfig,
    reporter: Reporter,
    generator: torch.Generator,
) -> PreparedData:
    spec = BUILTIN_DATASETS.get(info.builtin or "")
    if spec is None or plan.image is None:
        raise TrainingError(f"Unknown built-in dataset '{info.builtin}'.")
    train_set, official_set = _open_builtin(spec, data_root / spec.id, reporter)
    train_images = _as_nchw(train_set.data)
    train_labels = torch.as_tensor(train_set.targets, dtype=torch.long)
    official_images = _as_nchw(official_set.data)
    official_labels = torch.as_tensor(official_set.targets, dtype=torch.long)

    # Validation samples come from the training split (as views, without copying the
    # images): they choose the kept epoch and the best trial, so the official test split
    # stays unseen until the kept weights are measured on it once (the test set).
    train_rows, val_rows, _ = split_indices(
        len(train_images), config.val_split, config.max_samples, generator
    )
    if config.max_samples is not None:
        n_official = val_size_for(config.max_samples, BUILTIN_TEST_SHARE)
        if n_official < len(official_images):
            keep = torch.randperm(len(official_images), generator=generator)[:n_official]
            official_images, official_labels = official_images[keep], official_labels[keep]

    image = plan.image
    native = (spec.shape[1], spec.shape[2]) == (image["height"], image["width"])
    if native and spec.shape[0] == image["channels"]:
        mean, std = list(spec.mean), list(spec.std)
    else:
        reporter.status("preparing", f"Converting {spec.name} images …")
        mean, std = _channel_stats(
            train_images, ImageTransform(image, [0.0], [1.0]), generator, train_rows
        )
    transform = ImageTransform(image, mean, std)
    class_names = list(plan.class_names or spec.class_names)
    preprocessing = _image_preprocessing(image, mean, std, class_names)
    preprocessing["dataset"] = spec.id
    training = TensorSource([train_images], [train_labels], [transform])
    official = TensorSource([official_images], [official_labels], [transform])
    return PreparedData(
        Subset(training, train_rows), Subset(training, val_rows), preprocessing, test=official
    )


# --------------------------------------------------------------------------- #
# Built-in text datasets (generated, see textsets.py)
# --------------------------------------------------------------------------- #


def text_data(
    plan: TrainingPlan,
    info: DatasetInfo,
    config: TrainingConfig,
    reporter: Reporter,
    generator: torch.Generator,
) -> PreparedData:
    """A built-in text dataset: token ids (long) and classes, generated here. Validation data
    comes from its training texts; its test texts are the test set (like the official test
    split of the other built-in datasets). The preprocessing keeps the vocabulary, so that
    predictions can turn new texts into token ids the same way."""
    from .textsets import TEXT_PAD, TEXT_UNK, text_dataset, text_vocabulary

    spec = BUILTIN_DATASETS.get(info.builtin or "")
    if spec is None or not spec.is_text:
        raise TrainingError(f"Unknown built-in dataset '{info.builtin}'.")
    reporter.status("preparing", f"Generating {spec.name} …")
    ids, labels = text_dataset(spec.id, 0, spec.train_size + spec.test_size)
    tokens = torch.tensor(ids, dtype=torch.long)
    classes = torch.tensor(labels, dtype=torch.long)
    train_rows, val_rows, _ = split_indices(
        spec.train_size, config.val_split, config.max_samples, generator
    )
    test_rows = torch.arange(spec.train_size, spec.train_size + spec.test_size)
    if config.max_samples is not None:
        n_test = val_size_for(config.max_samples, BUILTIN_TEST_SHARE)
        if n_test < len(test_rows):
            keep = torch.randperm(len(test_rows), generator=generator)[:n_test]
            test_rows = test_rows[keep.sort().values]
    vocabulary = list(text_vocabulary(spec.id))
    preprocessing = {
        "kind": "tokens",
        "dataset": spec.id,
        "length": spec.shape[0],
        # Token id i is vocabulary[i]; texts are lower-cased and split into words and
        # punctuation marks (textsets.tokenize), unknown words get the id of <unk>.
        "vocabulary": vocabulary,
        "pad_id": vocabulary.index(TEXT_PAD),
        "unknown_id": vocabulary.index(TEXT_UNK),
        "class_names": list(plan.class_names or spec.class_names),
    }
    source = TensorSource([tokens], [classes])
    return PreparedData(
        Subset(source, train_rows),
        Subset(source, val_rows),
        preprocessing,
        test=Subset(source, test_rows),
    )


# --------------------------------------------------------------------------- #
# CSV files
# --------------------------------------------------------------------------- #


TOO_LARGE = "The CSV file contains values that are too large to train on."


def _standardise(values: torch.Tensor, rows: torch.Tensor) -> tuple[torch.Tensor, torch.Tensor]:
    """Mean and std (float64, population, 1 where constant) of ``values[rows]``."""
    total = torch.zeros(values.shape[1:], dtype=torch.float64)
    for index in rows.split(STATS_CHUNK_ROWS):
        total += values[index].sum(dim=0, dtype=torch.float64)
    mean = total / max(len(rows), 1)
    squares = torch.zeros_like(mean)
    for index in rows.split(STATS_CHUNK_ROWS):
        squares += (values[index].double() - mean).square().sum(dim=0)
    std = (squares / max(len(rows), 1)).sqrt()
    std = torch.where(std > 1e-8, std, torch.ones_like(std))
    if not (torch.isfinite(mean).all() and torch.isfinite(std).all()):
        raise TrainingError(TOO_LARGE)
    return mean, std


def _read_csv_tensors(
    path: Path, info: DatasetInfo, plan: TrainingPlan
) -> tuple[torch.Tensor, torch.Tensor, list[str], str]:
    """Stream the CSV file into preallocated tensors: features (float32) and targets
    (float64: class indices or values). Returns them with the column names and delimiter."""
    rows_expected = info.num_samples or 0
    width = (info.num_features or 0) + 1
    changed = TrainingError(CHANGED)
    if rows_expected < 2 or width < 2:
        raise changed
    classification = plan.targets[0]["kind"] == "class"
    num_classes = int(plan.targets[0].get("num_classes") or 0)
    label_index = {name: i for i, name in enumerate(info.class_names or [])}
    features = torch.empty((rows_expected, width - 1), dtype=torch.float32)
    targets = torch.empty(rows_expected, dtype=torch.float64)
    columns = csv_columns(info)
    block: list[list[float]] = []
    block_targets: list[float] = []
    filled = 0

    with csv_rows(path, info) as (delimiter, offset, rows):

        def store() -> None:
            nonlocal filled
            values = torch.tensor(block, dtype=torch.float32)
            bad = (~torch.isfinite(values)).nonzero()
            if len(bad):
                row, col = (int(v) for v in bad[0])
                raise TrainingError(
                    f"Line {filled + row + offset}, column '{columns[col]}': the value is too "
                    "large (numbers up to about 3.4e38 are supported)."
                )
            features[filled : filled + len(block)] = values
            targets[filled : filled + len(block)] = torch.tensor(block_targets, dtype=torch.float64)
            filled += len(block)
            block.clear()
            block_targets.clear()

        for line, values, cell, number in rows:
            if classification and info.target_kind == "text":
                if cell not in label_index:
                    raise TrainingError(f"Line {line}: unknown class '{cell[:30]}'.")
                number = float(label_index[cell])
            elif number is None:
                raise TrainingError(f"Line {line}: the target '{cell[:30]}' is not a number.")
            elif classification and not (number.is_integer() and 0 <= number < num_classes):
                raise TrainingError(
                    f"Line {line}: the target {cell[:30]} is not a class index between 0 and "
                    f"{num_classes - 1}."
                )
            block.append(values)
            block_targets.append(number)
            if len(block) == CSV_BLOCK_ROWS:
                store()
        if block:
            store()
    if filled != rows_expected:
        raise changed
    return features, targets, columns, delimiter


def csv_data(
    plan: TrainingPlan,
    info: DatasetInfo,
    path: Path,
    config: TrainingConfig,
    reporter: Reporter,
    generator: torch.Generator,
) -> PreparedData:
    reporter.status("preparing", "Reading the CSV file …")
    if not path.is_file():
        raise TrainingError("The CSV file was not found. Upload it again.")
    x, targets, columns, delimiter = _read_csv_tensors(path, info, plan)
    if info.predefined_split is not None:
        # Prepared in the Data tab: its steps learned from the training rows of this split.
        split = read_split_file(path, len(x), info.predefined_split)
        train, val, test = predefined_split_indices(split, config.max_samples, generator)
    else:
        train, val, test = split_indices(
            len(x), config.val_split, config.max_samples, generator, config.test_split
        )
    mean, std = _standardise(x, train)
    x.sub_(mean.float()).div_(std.float())  # in place: the CSV may be large
    if not torch.isfinite(x).all():
        raise TrainingError(TOO_LARGE)
    preprocessing: dict[str, Any] = {
        "kind": "tabular",
        "columns": columns[:-1],
        "target": columns[-1],
        "delimiter": delimiter,
        "decimal_comma": delimiter != ",",
        "mean": mean.tolist(),
        "std": std.tolist(),
        "target_mean": None,
        "target_std": None,
        "class_names": None,
    }
    if info.predefined_split is not None:
        sizes = [len(train), len(val), len(test) if test is not None else 0]
        preprocessing["split"] = {"source": "dataset", "counts": sizes}
    target_std = None
    if plan.targets[0]["kind"] == "class":
        y = targets.long()
        preprocessing["class_names"] = list(plan.class_names or [])
    else:
        y_mean, y_std = _standardise(targets.unsqueeze(1), train)
        y = ((targets.unsqueeze(1) - y_mean) / y_std).float()
        if not torch.isfinite(y).all():
            raise TrainingError(TOO_LARGE)
        target_std = float(y_std[0])
        preprocessing["target_mean"] = float(y_mean[0])
        preprocessing["target_std"] = target_std
    data = TensorSource([x], [y])
    return PreparedData(
        Subset(data, train),
        Subset(data, val),
        preprocessing,
        target_std,
        test=Subset(data, test) if test is not None else None,
    )


# --------------------------------------------------------------------------- #
# Image folders
# --------------------------------------------------------------------------- #


def image_folder_data(
    plan: TrainingPlan,
    info: DatasetInfo,
    path: Path,
    config: TrainingConfig,
    reporter: Reporter,
    generator: torch.Generator,
) -> PreparedData:
    image = plan.image
    if image is None:
        raise TrainingError("The network does not take images.")
    root = path / (info.subdir or "")
    if not root.is_dir():
        raise TrainingError("The image folder was not found. Upload it again.")
    reporter.status("preparing", "Looking for images …")
    classes = list_image_files(root)
    if list(classes) != list(info.class_names or []):
        raise TrainingError(
            "The image folder has changed since it was checked. Upload or select it again."
        )
    files = [f for names in classes.values() for f in names]
    labels = torch.tensor(
        [label for label, names in enumerate(classes.values()) for _ in names], dtype=torch.long
    )
    stored = labeled_split(root) if info.predefined_split is not None else None
    if stored is not None:
        # Labeled images: the split made with the dataset (suggestions only in training).
        split = torch.tensor([stored.get(f.resolve(), 0) for f in files], dtype=torch.uint8)
        train, val, test = predefined_split_indices(split, config.max_samples, generator)
        described = None
    else:
        train, val, test, described = image_split(
            [file.stem for file in files],
            config,
            generator,
            splits_by_groups(config.split_by, info.groups),
            labels.tolist(),
        )
    channels = image["channels"]
    mean, std = [0.5] * channels, [0.5] * channels
    transform = ImageTransform(image, mean, std)
    preprocessing = _image_preprocessing(image, mean, std, list(plan.class_names or []))
    if described is not None:
        preprocessing["split"] = described
        reporter.log(split_text(described))

    parts = [train, val] if test is None else [train, val, test]
    used = torch.cat(parts)
    sample_bytes = channels * image["height"] * image["width"]
    if len(used) * sample_bytes > PRELOAD_BYTES:
        reporter.log("The images do not fit into memory and are read from disk during training.")
        source = ImageFileSource(files, labels, root, image, transform)
        return PreparedData(
            Subset(source, train),
            Subset(source, val),
            preprocessing,
            test=Subset(source, test) if test is not None else None,
        )

    images = torch.empty((len(used), channels, image["height"], image["width"]), dtype=torch.uint8)
    total = len(used)
    last = 0.0
    for i, index in enumerate(used.tolist()):
        now = time.monotonic()
        if now - last >= 0.5:
            last = now
            if reporter.should_stop():
                raise StopTraining
            reporter.status("preparing", f"Loading images {i:,} / {total:,}")
        images[i] = load_image(files[index], image, root)
    reporter.status("preparing", f"Loading images {total:,} / {total:,}")
    sources = []
    start = 0
    for rows in parts:
        stop = start + len(rows)
        sources.append(TensorSource([images[start:stop]], [labels[rows]], [transform]))
        start = stop
    return PreparedData(
        sources[0], sources[1], preprocessing, test=sources[2] if test is not None else None
    )
