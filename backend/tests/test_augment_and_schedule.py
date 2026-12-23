"""Augmentation of the training images and the schedule of the learning rate: the settings,
what they do to a batch, and real short trainings."""

from __future__ import annotations

import math

import pytest

from brickdnn.training import TrainingConfig, builtin_info, check_compatibility
from brickdnn.training.augment import AUGMENTATIONS, AugmentError, parse_augment, text
from brickdnn.training.cli import parse_augment_option
from brickdnn.training.config import ConfigError
from brickdnn.training.schedule import SCHEDULES, factor
from brickdnn.training.schedule import problems as schedule_problems
from brickdnn.training.tuning import TuningConfig, describe_params

from .segmentation_helpers import tiny_unet

# --------------------------------------------------------------------------- #
# Settings
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("off", [None, False, "", "none", [], {}, {"rotate": 0}, {"zoom": False}])
def test_no_augmentation(off):
    assert parse_augment(off) is None
    assert TrainingConfig.from_dict({"augment": off}).augment is None


def test_augmentation_in_every_form():
    assert parse_augment(["shift", "flip_horizontal"]) == {"flip_horizontal": True, "shift": 0.1}
    assert parse_augment("rotate, brightness") == {"rotate": 15.0, "brightness": 0.2}
    given = {"rotate": 30, "zoom": True, "shift": False, "flip_vertical": True}
    found = parse_augment(given)
    assert found == {"flip_vertical": True, "rotate": 30.0, "zoom": 0.15}
    assert parse_augment(found) == found  # as a run stores it
    assert text(found) == "flip upside down, rotate (up to 30°), zoom (up to 15%)"
    assert set(parse_augment(list(AUGMENTATIONS)) or {}) == set(AUGMENTATIONS)
    assert parse_augment_option("flip_horizontal,rotate=10") == {
        "flip_horizontal": True,
        "rotate": 10,
    }


@pytest.mark.parametrize(
    ("value", "message"),
    [
        (["mirror"], "'mirror' is unknown. Possible: flip_horizontal"),
        ({"rotate": 400}, "rotate must be a number from 0 to 180"),
        ({"shift": "far"}, "shift must be a number"),
        ({"zoom": math.nan}, "zoom must be a number"),
        ({"flip_vertical": 3}, "flip_vertical must be true or false"),
        (True, "must be a list or an object"),
    ],
)
def test_wrong_augmentation(value, message):
    with pytest.raises(AugmentError, match=message.replace("'", ".")):
        parse_augment(value)
    with pytest.raises(ConfigError):
        TrainingConfig.from_dict({"augment": value})


def test_the_schedules():
    def rates(name, epochs=10, steps=4):
        return [factor(name, step, steps, epochs) for step in range(steps * epochs)]

    assert set(rates("constant")) == {1.0}
    cosine = rates("cosine")
    assert cosine[0] == 1.0 and cosine[-1] == pytest.approx(0.01)
    assert cosine == sorted(cosine, reverse=True)
    cycle = rates("one_cycle")
    assert cycle[0] == pytest.approx(1 / 25) and max(cycle) == pytest.approx(1.0)
    assert cycle.index(max(cycle)) == 11 and cycle[-1] == pytest.approx(1e-4)  # after 30 %
    decay = rates("step")
    assert decay[:20] == [1.0] * 20
    assert decay[20:32] == pytest.approx([0.1] * 12) and decay[32:] == pytest.approx([0.01] * 8)
    for name in SCHEDULES:  # a training of a single step
        assert 0 < factor(name, 0, 1, 1) <= 1
    with pytest.raises(ConfigError, match="Learning rate schedule must be one of: constant"):
        TrainingConfig.from_dict({"lr_schedule": "linear"})


def test_the_check_warns():
    early = TrainingConfig.from_dict({"lr_schedule": "one_cycle", "patience": 3})
    assert "before the learning rate falls" in schedule_problems(early)[0]
    assert (
        schedule_problems(TrainingConfig.from_dict({"lr_schedule": "cosine", "patience": 3})) == []
    )

    shapes = builtin_info("shapes")
    config = TrainingConfig.from_dict(
        {"augment": ["rotate"], "lr_schedule": "one_cycle", "patience": 2}
    )
    found = check_compatibility(tiny_unet(), shapes, config)
    assert found.ok and any("one-cycle" in w for w in found.warnings)
    assert not any("only changes images" in w for w in found.warnings)
    table = {
        "nodes": [
            {"id": "in", "type": "Input", "params": {"shape": [4]}},
            {"id": "fc", "type": "Linear", "params": {"out_features": 2}},
        ],
        "edges": [{"source": "in", "target": "fc"}],
    }
    found = check_compatibility(table, _demo(), config)
    assert found.ok and any("only changes images" in w for w in found.warnings)


def _demo():
    from brickdnn.training.datasets import random_info

    return random_info()


def test_a_search_over_schedules():
    space = {"lr_schedule": ["constant", "cosine"], "learning_rate": [0.001, 0.01]}
    tuning = TuningConfig.from_dict({"method": "grid", "space": space})
    assert tuning.trials == 4
    assert describe_params({"lr_schedule": "one_cycle", "learning_rate": 0.01}) == (
        "learning rate 0.01, learning rate schedule one cycle"
    )
    with pytest.raises(ConfigError, match="learning rate schedule must be one of"):
        TuningConfig.from_dict({"space": {"lr_schedule": ["linear"]}})


# --------------------------------------------------------------------------- #
# What happens to a batch
# --------------------------------------------------------------------------- #

torch = pytest.importorskip("torch")

from brickdnn.training.augmentation import Augmenter, augmenter_for  # noqa: E402
from brickdnn.training.engine import Reporter, TrainingJob, train  # noqa: E402


def preprocessing(channels=3, height=16, width=24, layout="chw"):
    return {
        "kind": "image",
        "channels": channels,
        "height": height,
        "width": width,
        "layout": layout,
        "mean": [0.4] * channels,
        "std": [0.2] * channels,
    }


def picture_and_mask(n=12, height=16, width=24):
    """Smooth images whose first channel says the class of the pixel, in three stripes."""
    mask = torch.zeros(n, height, width, dtype=torch.long)
    mask[:, height // 4 : height // 2, width // 3 :] = 1
    mask[:, height // 2 :, : width // 2] = 2
    pixels = (mask.unsqueeze(1).float() / 2).expand(-1, 3, -1, -1)
    return (pixels - 0.4) / 0.2, mask


@pytest.mark.parametrize(
    "augment",
    [
        ["flip_horizontal"],
        ["flip_vertical"],
        ["rotate"],
        ["shift", "zoom"],
        list(AUGMENTATIONS[:5]),
    ],
)
def test_the_mask_moves_with_its_image(augment):
    x, mask = picture_and_mask()
    change = Augmenter(parse_augment(augment), preprocessing(), seed=1)
    (moved,), (moved_mask,) = change([x], [mask], masks=True)
    assert moved.shape == x.shape and moved_mask.dtype == mask.dtype
    assert not torch.equal(moved_mask, mask)
    assert set(moved_mask.unique().tolist()) <= {0, 1, 2}  # never a mix of classes
    shown = ((moved[:, 0] * 0.2 + 0.4) * 2).round().long()
    assert (shown == moved_mask).float().mean() > 0.93  # only edges are blurred
    # Every image changes in its own way.
    assert len({tuple(m.flatten().tolist()) for m in moved_mask}) > 1


def test_flips_are_exact_and_leave_half_of_the_images():
    x, mask = picture_and_mask(n=200)
    change = Augmenter({"flip_horizontal": True}, preprocessing(), seed=0)
    (moved,), (moved_mask,) = change([x], [mask], masks=True)
    same = (moved == x).flatten(1).all(dim=1)
    mirrored = (moved == x.flip(-1)).flatten(1).all(dim=1)
    assert (same ^ mirrored).all() and 70 < int(mirrored.sum()) < 130
    assert torch.equal(moved_mask[mirrored], mask[mirrored].flip(-1))


def test_a_rotation_keeps_shapes():
    """A disc stays a disc when a wide image is turned (the axes have different scales)."""
    height, width = 40, 80
    y, x = torch.meshgrid(torch.arange(height), torch.arange(width), indexing="ij")
    distance = (y - 19.5) ** 2 + (x - 39.5) ** 2
    disc = (distance < 12**2).long().expand(8, -1, -1)
    image = disc.unsqueeze(1).float()
    change = Augmenter({"rotate": 180.0}, preprocessing(1, height, width), seed=2)
    _, (turned,) = change([image], [disc], masks=True)
    # Farther out, the mirrored edges of the image come in.
    inside = distance < 19**2
    assert (turned == disc)[:, inside].float().mean() > 0.97

    # A bar keeps its length and width: the spread of its pixels along both main directions.
    bar = (((y - 19.5).abs() < 3) & ((x - 39.5).abs() < 14)).long().expand(8, -1, -1)
    change = Augmenter({"rotate": 180.0}, preprocessing(1, height, width), seed=3)
    _, (turned,) = change([bar.unsqueeze(1).float()], [bar], masks=True)

    def size(mask):
        points = torch.stack([y, x])[:, (mask == 1) & inside].float()
        return (torch.linalg.eigvalsh(torch.cov(points)) * 12).sqrt()

    for before, after in zip(bar, turned, strict=True):
        assert torch.allclose(size(after), size(before), rtol=0.08)


def test_brightness_and_layouts():
    x = (torch.full((64, 3, 16, 24), 0.5) - 0.4) / 0.2
    change = Augmenter({"brightness": 0.5}, preprocessing(), seed=0)
    (lit,), targets = change([x], [torch.arange(64)], masks=False)
    pixels = lit * 0.2 + 0.4
    assert torch.equal(targets[0], torch.arange(64))
    assert pixels.min() >= 0.25 - 1e-5 and pixels.max() <= 0.75 + 1e-5 and pixels.std() > 0.05
    assert torch.allclose(pixels, pixels[:, :1, :1, :1].expand_as(pixels))  # one per image

    # A flat input and rows of pixels are the same images as with channels.
    base, _ = picture_and_mask(n=4)
    expected = Augmenter({"rotate": 20.0}, preprocessing(), 5)([base], [], False)[0][0]
    flat = Augmenter({"rotate": 20.0}, preprocessing(layout="flat"), 5)(
        [base.flatten(1)], [], False
    )
    assert torch.equal(flat[0][0], expected.flatten(1))
    rows = Augmenter({"rotate": 20.0}, preprocessing(1, layout="hw"), 5)([base[:, 0]], [], False)
    assert torch.equal(rows[0][0], expected[:, 0])


def test_only_images_are_changed():
    config = TrainingConfig.from_dict({"augment": ["rotate"]})
    assert augmenter_for(config, preprocessing(), 0) is not None
    assert augmenter_for(TrainingConfig(), preprocessing(), 0) is None
    for other in ({"kind": "tabular", "mean": [0.0], "std": [1.0]}, {"kind": "demo"}, None):
        assert augmenter_for(config, other, 0) is None


# --------------------------------------------------------------------------- #
# Trainings
# --------------------------------------------------------------------------- #


class Recorder(Reporter):
    def __init__(self):
        self.logs: list[str] = []

    def log(self, message):
        self.logs.append(message)


def run(**settings):
    config = {"epochs": 4, "batch_size": 8, "learning_rate": 0.01, "max_samples": 96, "seed": 3}
    reporter = Recorder()
    config = TrainingConfig.from_dict({**config, "device": "cpu", **settings})
    result = train(TrainingJob(tiny_unet(), builtin_info("shapes"), config=config), reporter)
    assert result.status == "completed", result.message
    return result, reporter.logs


def test_a_training_with_both():
    settings = {"augment": ["flip_horizontal", "rotate", "zoom"], "lr_schedule": "cosine"}
    result, logs = run(**settings)
    rates = [entry["learning_rate"] for entry in result.history]
    assert rates == sorted(rates, reverse=True) and rates[-1] == pytest.approx(1e-4)
    assert any(line == "Learning rate: cosine, at most 0.01, 0.0001 at the end." for line in logs)
    assert any("Augmentation: flip left-right, rotate (up to 15°)" in line for line in logs)
    assert result.history[-1]["train_loss"] < result.history[0]["train_loss"]

    again, _ = run(**settings)  # a seed gives the same training again
    losses = [entry["train_loss"] for entry in result.history]
    assert [entry["train_loss"] for entry in again.history] == pytest.approx(losses, rel=1e-4)
    plain, logs = run()
    assert "learning_rate" not in plain.history[0]
    assert plain.history[0]["train_loss"] != pytest.approx(losses[0], rel=1e-4)
    assert not any("Augmentation" in line or "Learning rate" in line for line in logs)
