"""Augmentation: small random changes of the training images (no PyTorch needed; the changes
themselves are in augmentation.py).

In every epoch the network sees every training image a little differently: mirrored, turned,
shifted, larger or smaller, lighter or darker. It then learns what does not depend on these
changes, which helps most with few images. Validation and test images are never changed. The
masks of a segmentation change with their images.

The setting ``augment`` is None (off, the default) or an object with the changes to use and
how strong they are at most::

    {"flip_horizontal": true, "rotate": 15, "shift": 0.1, "zoom": 0.15, "brightness": 0.2}

``flip_horizontal`` and ``flip_vertical`` mirror half of the images; ``rotate`` is in degrees
(both ways), ``shift`` a share of the width and height, ``zoom`` and ``brightness`` how much
larger or smaller, lighter or darker. A list of names (or a text with commas) uses the default
strengths.
"""

from __future__ import annotations

import math
from typing import Any

FLIPS = ("flip_horizontal", "flip_vertical")
# Every change with a strength: (default, largest, unit).
STRENGTHS: dict[str, tuple[float, float]] = {
    "rotate": (15.0, 180.0),
    "shift": (0.1, 0.5),
    "zoom": (0.15, 0.5),
    "brightness": (0.2, 0.9),
}
AUGMENTATIONS = (*FLIPS, *STRENGTHS)
LABELS = {
    "flip_horizontal": "flip left-right",
    "flip_vertical": "flip upside down",
    "rotate": "rotate",
    "shift": "shift",
    "zoom": "zoom",
    "brightness": "brightness",
}
NO_IMAGES = (
    "Augmentation only changes images: this network does not learn from images, so the setting "
    "is ignored."
)


class AugmentError(ValueError):
    """An invalid augmentation setting. The message is shown to the user."""


def _names() -> str:
    return ", ".join(AUGMENTATIONS)


def _strength(name: str, value: Any) -> float | bool | None:
    """The strength of the change ``name`` (None: off)."""
    if value is None or value is False:
        return None
    if name in FLIPS:
        if value is True or value == 1:
            return True
        if value == 0:
            return None
        raise AugmentError(f"Augmentation: {name} must be true or false.")
    default, largest = STRENGTHS[name]
    if value is True:
        return default
    try:
        number = float(value) if isinstance(value, (int, float, str)) else math.nan
    except ValueError:
        number = math.nan
    if not 0 <= number <= largest:
        raise AugmentError(f"Augmentation: {name} must be a number from 0 to {largest:g}.")
    return number or None


def parse_augment(value: Any) -> dict[str, float | bool] | None:
    """``augment`` of the settings as ``{change: strength}`` with only the changes that are
    on, in their fixed order (None: no augmentation). Raises :class:`AugmentError`."""
    if value is None or value is False:
        return None
    if isinstance(value, str):
        value = [part.strip() for part in value.split(",")]
        value = [part for part in value if part and part.lower() != "none"]
    if isinstance(value, (list, tuple)):
        value = {str(name): True for name in value}
    if not isinstance(value, dict):
        raise AugmentError(f"Augmentation must be a list or an object of: {_names()}.")
    given = {str(name).strip().lower(): strength for name, strength in value.items()}
    for name in given:
        if name not in AUGMENTATIONS:
            raise AugmentError(f"Augmentation: '{name}' is unknown. Possible: {_names()}.")
    found: dict[str, float | bool] = {}
    for name in AUGMENTATIONS:
        strength = _strength(name, given.get(name))
        if strength is not None:
            found[name] = strength
    return found or None


def text(augment: dict[str, Any] | None) -> str:
    """``"flip left-right, rotate (up to 15°), shift (up to 10%)"`` for the log."""
    parts = []
    for name, strength in (augment or {}).items():
        if name in FLIPS:
            parts.append(LABELS[name])
        else:
            amount = f"{strength:g}°" if name == "rotate" else f"{strength:.0%}"
            parts.append(f"{LABELS[name]} (up to {amount})")
    return ", ".join(parts)


def capabilities() -> dict[str, Any]:
    """The changes for the training options of the API: the ones that are on or off, and the
    others with their default and largest strength."""
    return {
        name: {"kind": "flip"}
        if name in FLIPS
        else {"kind": "strength", "default": STRENGTHS[name][0], "max": STRENGTHS[name][1]}
        for name in AUGMENTATIONS
    }
