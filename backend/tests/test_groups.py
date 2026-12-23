"""Groups of images from their file names, splits that keep them together, and the check for
images that look alike (see brickdnn/training/groups.py)."""

from __future__ import annotations

from collections import Counter

import pytest

from brickdnn.training import (
    TrainingConfig,
    check_compatibility,
    inspect_image_folder,
)
from brickdnn.training.groups import (
    describe_groups,
    group_of,
    group_parts,
    name_groups,
    similar_neighbours,
    splits_by_groups,
)


@pytest.mark.parametrize(
    "stem, group",
    [
        ("patient01__frame001", "patient01"),
        ("a__b__c", "a"),
        ("frame_001", None),
        ("__frame", None),
        ("patient__", None),
        ("", None),
    ],
)
def test_the_group_of_a_name(stem, group):
    assert group_of(stem) == group


def test_names_give_groups_only_if_most_have_one():
    videos = [f"v{i // 4}__{i:03d}" for i in range(12)]
    assert name_groups(videos) == [f"v{i // 4}" for i in range(12)]
    assert describe_groups(videos) == {
        "count": 3,
        "largest": 4,
        "single": 0,
        "examples": ["v0", "v1", "v2"],
    }
    # Images without a group are groups of their own.
    some = describe_groups([*videos, "extra", "other"])
    assert some["count"] == 5 and some["single"] == 2
    assert describe_groups([*videos, *(f"x{i}" for i in range(13))]) is None  # too few
    assert describe_groups([f"v{i % 2}__{i}" for i in range(12)]) is None  # two groups
    assert describe_groups([f"v{i}__a" for i in range(12)]) is None  # every image its own
    assert describe_groups([]) is None


def test_names_that_start_with_the_class_are_no_groups():
    classes = [name for name in ("cat", "dog", "bird") for _ in range(4)]
    assert name_groups([f"{name}__{i}" for i, name in enumerate(classes)], classes) is None
    # Patients who all have images of one class: every class needs two of them.
    stems = [f"p{i // 2}__{i}" for i in range(12)]
    assert name_groups(stems, classes) is not None
    assert name_groups(["p0__a", "p0__b", "p1__a", "p2__a", "p2__b"], list("AABBB")) is None


@pytest.mark.parametrize("sizes", [[5] * 10, [30, 5, 5, 5, 5], [1, 2, 3, 4, 5, 6, 7], [9, 1, 1]])
def test_groups_are_never_split_and_the_parts_have_about_the_wanted_sizes(sizes):
    groups = [f"g{g}" for g, size in enumerate(sizes) for _ in range(size)]
    n = len(groups)
    wanted = [n - 2 * (n // 5), n // 5, n // 5]
    parts = group_parts(groups, wanted, list(range(len(sizes)))[::-1])
    assert len(parts) == n
    by_group = {}
    for group, part in zip(groups, parts, strict=True):
        by_group.setdefault(group, set()).add(part)
    assert all(len(found) == 1 for found in by_group.values())
    counts = Counter(parts)
    assert all(counts[part] for part in range(3))  # every part has a group
    assert all(abs(counts[p] - wanted[p]) <= max(sizes) for p in range(3))


def test_parts_that_are_not_wanted_stay_empty():
    groups = [f"g{i // 3}" for i in range(12)]
    assert set(group_parts(groups, [12, 0, 0], [0, 1, 2, 3])) == {0}
    assert set(group_parts(groups, [9, 3, 0], [3, 2, 1, 0])) == {0, 1}


def test_when_a_training_splits_by_groups():
    groups = {"count": 3}
    assert splits_by_groups("auto", groups) and splits_by_groups("groups", groups)
    assert not splits_by_groups("random", groups)
    assert not splits_by_groups("auto", {}) and not splits_by_groups("auto", None)


# --------------------------------------------------------------------------- #
# Datasets and the check before a training
# --------------------------------------------------------------------------- #

NETWORK = {
    "version": 1,
    "nodes": [
        {"id": "in", "type": "Input", "params": {"shape": [3, 16, 16]}},
        {"id": "flat", "type": "Flatten", "params": {}},
        {"id": "out", "type": "Linear", "params": {"out_features": 2}},
    ],
    "edges": [{"source": "in", "target": "flat"}, {"source": "flat", "target": "out"}],
}


def write_images(root, name, count=24, scenes=None):
    """Images in two class folders. ``scenes``: every so many images show the same picture
    with a bit of noise, like the frames of a video."""
    np = pytest.importorskip("numpy")
    image = pytest.importorskip("PIL.Image")
    rng = np.random.default_rng(0)
    base = None
    for index in range(count):
        if base is None or scenes is None or index % scenes == 0:
            base = rng.integers(0, 256, (8, 9), dtype=np.uint8).repeat(4, 0).repeat(4, 1)
        noisy = np.clip(base.astype(int) + rng.integers(-3, 4, base.shape), 0, 255)
        folder = root / ("a" if index < count // 2 else "b")
        folder.mkdir(parents=True, exist_ok=True)
        image.fromarray(noisy.astype(np.uint8)).save(folder / name(index))


def check(info, **config):
    return check_compatibility(NETWORK, info, TrainingConfig.from_dict(config))


def test_the_check_says_how_the_images_are_split(tmp_path):
    write_images(tmp_path, lambda i: f"p{i // 3}__{i:03d}.png")
    info = inspect_image_folder(tmp_path)
    assert info.groups["count"] == 8 and info.similar_images is False
    result = check(info)
    assert result.ok, result.errors
    assert any("Split by 8 groups from the file names" in note for note in result.plan.notes)
    assert not any("group" in text for text in result.warnings)
    random = check(info, split_by="random")
    assert random.ok and any("Split by groups instead" in text for text in random.warnings)


def test_the_check_warns_about_images_that_look_alike(tmp_path):
    write_images(tmp_path / "video", lambda i: f"{i:03d}.png", count=60, scenes=10)
    info = inspect_image_folder(tmp_path / "video")
    assert info.groups == {} and info.similar_images is True
    result = check(info)
    assert result.ok and any("look almost like the one before" in t for t in result.warnings)
    refused = check(info, split_by="groups")
    assert not refused.ok and any("give no groups to split by" in e for e in refused.errors)

    write_images(tmp_path / "photos", lambda i: f"{i:03d}.png", count=60)
    assert inspect_image_folder(tmp_path / "photos").similar_images is False
    # All images alike (e.g. a fixed camera): the neighbours say nothing.
    write_images(tmp_path / "camera", lambda i: f"{i:03d}.png", count=60, scenes=60)
    assert inspect_image_folder(tmp_path / "camera").similar_images is False
    assert similar_neighbours([]) is False
