"""Groups of images that belong together, e.g. the frames of one video or the scans of one
patient (no PyTorch, NumPy or Pillow needed; :func:`similar_neighbours` needs Pillow).

Images of one group look alike. With a random split some of them are in the training and
others in the validation data, and the network is measured on images it has practically
seen: the result is too good. A split by groups keeps every group in one part.

The group of an image is the start of its file name, up to the first ``__``::

    patient01__frame001.png   patient01__frame002.png   → group patient01
    patient02__frame001.png                             → group patient02

Folders do not matter (a patient can be in several class folders). The names give groups if
at least half of the images have one and there are at least :data:`MIN_GROUPS` groups, fewer
than images; an image without a group then counts as a group of its own. In an image folder
every class needs images of at least two groups: names like ``cat__001.png`` name the class,
and a split by them would leave whole classes out of the training data.
"""

from __future__ import annotations

from collections import Counter
from collections.abc import Sequence
from pathlib import Path
from typing import Any

SEPARATOR = "__"
# Training, validation and test data need a group each.
MIN_GROUPS = 3
# How a training splits uploaded images: "auto" by groups if the file names give some and at
# random otherwise, "groups" (an error without groups) or "random".
SPLIT_BY = ("auto", "groups", "random")
# similar_neighbours(): pairs it compares, and the bits (of 64) in which two pictures of the
# same scene differ at most.
SIMILAR_PAIRS = 60
SIMILAR_BITS = 8


def group_of(stem: str) -> str | None:
    """The group in a file name without its ending, or None."""
    head, separator, rest = stem.partition(SEPARATOR)
    return head if separator and head and rest else None


def name_groups(
    stems: Sequence[str], classes: Sequence[int | str] | None = None
) -> list[str] | None:
    """The group of every image from its file name (without the ending), or None if the names
    give no groups (see the module). ``classes``: the class of every image of an image
    folder. An image without a group is one of its own."""
    found = [group_of(stem) for stem in stems]
    named = sum(1 for group in found if group is not None)
    if named * 2 < len(stems) or named == 0:
        return None
    groups = [g if g is not None else f"{SEPARATOR}{i}" for i, g in enumerate(found)]
    if classes is not None:
        per_class = Counter(label for label, _ in set(zip(classes, groups, strict=True)))
        if min(per_class.values()) < 2:
            return None
    count = len(set(groups))
    return groups if MIN_GROUPS <= count < len(groups) else None


def describe_groups(
    stems: Sequence[str], classes: Sequence[int | str] | None = None
) -> dict[str, Any] | None:
    """What a dataset says about its groups (``DatasetInfo.groups``), or None without any:
    ``{"count", "largest", "single", "examples"}`` (``largest``: the images of the largest
    group, ``single``: images without a group in their name)."""
    groups = name_groups(stems, classes)
    if groups is None:
        return None
    sizes = Counter(groups)
    named = [group for group in sizes if not group.startswith(SEPARATOR)]
    return {
        "count": len(sizes),
        "largest": max(sizes.values()),
        "single": len(sizes) - len(named),
        "examples": sorted(named)[:3],
    }


def splits_by_groups(split_by: str, groups: dict[str, Any] | None) -> bool:
    """Whether a training with the setting ``split_by`` keeps the ``groups`` of the dataset
    together."""
    return split_by != "random" and bool(groups)


def split_text(split: dict[str, Any]) -> str:
    """What the log says about a split by groups (``preprocessing["split"]``)."""
    names = ("training", "validation", "test")
    parts = [
        f"{count:,} {name} images from {groups:,} group{'s' if groups != 1 else ''}"
        for name, count, groups in zip(names, split["counts"], split["groups"], strict=True)
        if count
    ]
    return "Split by the groups in the file names: " + ", ".join(parts) + "."


def group_parts(groups: Sequence[str], wanted: Sequence[int], order: Sequence[int]) -> list[int]:
    """The part (0 training, 1 validation, 2 test) of every image, all images of a group in
    the same one. ``wanted``: the images every part should have (0: none); ``order``: a
    random order of the distinct groups (as they first occur).

    The largest groups are placed first, each into the part where it brings the number of
    images closest to the wanted one (ties: the part that misses the most). Every part that
    should have images gets at least one group.
    """
    sizes = Counter(groups)
    names = list(sizes)
    shuffled = sorted((names[i] for i in order), key=lambda name: -sizes[name])
    have = [0, 0, 0]
    part: dict[str, int] = {}
    open_parts = [p for p in range(3) if wanted[p] > 0]
    for name in shuffled:
        size = sizes[name]

        def cost(p: int, size: int = size) -> tuple[int, int]:
            need = wanted[p] - have[p]
            return abs(need - size) - abs(need), -need

        best = min(open_parts, key=cost)
        part[name] = best
        have[best] += size
    for p in open_parts:
        members = Counter(part.values())
        if members[p]:
            continue
        donor = max(open_parts, key=lambda q: members[q])
        if members[donor] > 1:
            smallest = min((n for n in names if part[n] == donor), key=lambda n: sizes[n])
            part[smallest] = p
    return [part[group] for group in groups]


# --------------------------------------------------------------------------- #
# Images that look alike
# --------------------------------------------------------------------------- #


def _fingerprint(Image: Any, path: Path) -> int | None:
    """64 bits that describe what an image looks like: whether the brightness rises from
    each of 9 × 8 fields to the next (a "difference hash")."""
    try:
        with Image.open(path) as img:
            small = img.convert("L").resize((9, 8), Image.BILINEAR)
            values = small.tobytes()
    except Exception:  # the training names unreadable images
        return None
    bits = 0
    for row in range(8):
        for column in range(8):
            at = row * 9 + column
            bits = bits << 1 | (values[at] < values[at + 1])
    return bits


def similar_neighbours(files: Sequence[Path]) -> bool:
    """True if images with neighbouring names mostly show the same scene, like the frames of
    a video, while other images differ: then a random split is too optimistic. Compares at
    most :data:`SIMILAR_PAIRS` pairs of the sorted ``files``."""
    try:
        from PIL import Image
    except ImportError:
        return False
    n = len(files)
    if n < 20:
        return False
    pairs = min(SIMILAR_PAIRS, n // 2)
    starts = [i * (n - 1) // pairs for i in range(pairs)]
    near, far = [], []
    prints = {}
    for i in {s for start in starts for s in (start, start + 1)}:
        prints[i] = _fingerprint(Image, files[i])
    for k, start in enumerate(starts):
        first, second = prints[start], prints[start + 1]
        other = prints[starts[(k + pairs // 2) % pairs]]
        if first is None or second is None or other is None:
            continue
        near.append((first ^ second).bit_count())
        far.append((first ^ other).bit_count())
    if len(near) < 5:
        return False
    alike = sum(1 for bits in near if bits <= SIMILAR_BITS) / len(near)
    others = sum(1 for bits in far if bits <= SIMILAR_BITS) / len(far)
    return alike >= 0.7 and others <= 0.3
