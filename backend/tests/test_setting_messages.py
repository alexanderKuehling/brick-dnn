"""The messages about the training settings in German."""

from __future__ import annotations

import pytest
from django.utils import translation

from brick_dnn_core.messages import translate_message
from brickdnn.training import TrainingConfig
from brickdnn.training.augment import text as augment_text
from brickdnn.training.config import ConfigError
from brickdnn.training.groups import split_text


def german(text: str) -> str:
    with translation.override("de"):
        return translate_message(text)


@pytest.mark.parametrize(
    ("wrong", "expected"),
    [
        ({"epochs": 0}, "Epochen: Der Wert muss zwischen 1 und 1.000 liegen."),
        ({"seed": "x"}, "Seed: Der Wert muss eine ganze Zahl sein."),
        (
            {"learning_rate": 0},
            "Lernrate: Der Wert muss größer als 0 und höchstens 10 sein.",
        ),
        (
            {"focal_gamma": 11},
            "Focal Gamma: Der Wert muss mindestens 0 und höchstens 10 sein.",
        ),
        ({"augment": {"rotate": 200}}, "Augmentierung: rotate muss eine Zahl von 0 bis 180 sein."),
        (
            {"class_weights": [1, -1]},
            "Klassengewichte müssen größer als 0 und höchstens 1000 sein.",
        ),
    ],
)
def test_wrong_settings(wrong, expected):
    with pytest.raises(ConfigError) as error:
        TrainingConfig.from_dict(wrong)
    assert german(str(error.value)) == expected


def test_the_log_of_a_training():
    changes = augment_text({"flip_horizontal": True, "rotate": 15.0, "zoom": 0.15})
    assert german(
        f"Augmentation: {changes}. The training images change in every epoch, so the training "
        "loss can be higher than the validation loss."
    ).startswith(
        "Augmentierung: links-rechts spiegeln, drehen (bis 15°), zoomen (bis 15\u00a0%). Die"
    )
    assert german("Learning rate: one cycle, at most 0.001, 1e-07 at the end.") == (
        "Lernrate: One-Cycle, höchstens 0,001, am Ende 1e-07."
    )
    split = split_text({"counts": [1200, 20, 0], "groups": [12, 1, 0]})
    assert german(split) == (
        "Aufgeteilt nach den Gruppen in den Dateinamen: 1.200 Trainingsbilder aus 12 Gruppen, "
        "20 Validierungsbilder aus 1 Gruppe."
    )


def test_a_loss_that_does_not_fit():
    text = "The loss 'mse' is for regression, and this is a segmentation. Possible: auto, dice."
    assert german(text) == (
        "Die Verlustfunktion „mse“ passt zu: Regression. Hier geht es um: Segmentierung. "
        "Möglich: auto, dice."
    )
    text = (
        "Class weights only work with weighted_cross_entropy and focal: the Dice loss ignores them."
    )
    assert german(text).endswith("nicht mit dieser Verlustfunktion: Dice-Verlust.")
