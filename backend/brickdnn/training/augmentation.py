"""Random changes of a batch of training images and their masks (needs PyTorch); the settings
are in augment.py."""

from __future__ import annotations

import math
from typing import Any

import torch
import torch.nn.functional as F

from .augment import FLIPS, STRENGTHS

# Turning, shifting and zooming move the corners of an image: what comes into view is the image
# mirrored at its edge. A mask is filled the same way, so it still fits its image.
PADDING = "reflection"


class Augmenter:
    """Changes every image of a batch with its own random values, and the mask of a
    segmentation in the same way. ``preprocessing`` says how the images were normalised (the
    brightness changes before that) and laid out. The numbers come from a generator of their
    own, so a seed gives the same training again."""

    def __init__(self, augment: dict[str, Any], preprocessing: dict[str, Any], seed: int):
        self.augment = augment
        self.shape = tuple(int(preprocessing[key]) for key in ("channels", "height", "width"))
        self.layout = preprocessing.get("layout", "chw")
        self.mean = torch.tensor(preprocessing["mean"], dtype=torch.float32).view(1, -1, 1, 1)
        self.std = torch.tensor(preprocessing["std"], dtype=torch.float32).view(1, -1, 1, 1)
        self.generator = torch.Generator().manual_seed(seed)

    def _random(self, n: int) -> torch.Tensor:
        return torch.rand(n, generator=self.generator)

    def _spread(self, n: int, strength: float) -> torch.Tensor:
        """``n`` numbers from ``-strength`` to ``strength``."""
        return (self._random(n) * 2 - 1) * strength

    def __call__(
        self, inputs: list[torch.Tensor], targets: list[torch.Tensor], masks: bool
    ) -> tuple[list[torch.Tensor], list[torch.Tensor]]:
        """The changed batch; ``masks``: the first target is a map of classes (N, H, W)."""
        x = inputs[0]
        given = x.shape
        x = x.reshape(len(x), *self.shape)
        mask = targets[0] if masks else None
        x, mask = self._flip(x, mask)
        x, mask = self._move(x, mask)
        x = self._brighten(x)
        changed = [mask, *targets[1:]] if mask is not None else targets
        return [x.reshape(given), *inputs[1:]], changed

    def _flip(self, x: torch.Tensor, mask: torch.Tensor | None):
        for name, axis in zip(FLIPS, (-1, -2), strict=True):
            if name in self.augment:
                chosen = self._random(len(x)) < 0.5
                x = torch.where(chosen.view(-1, 1, 1, 1), x.flip(axis), x)
                if mask is not None:
                    mask = torch.where(chosen.view(-1, 1, 1), mask.flip(axis), mask)
        return x, mask

    def _move(self, x: torch.Tensor, mask: torch.Tensor | None):
        """Rotation, zoom and shift in one step, so the image is only sampled once."""
        angle, shift, zoom = (self.augment.get(name) for name in ("rotate", "shift", "zoom"))
        if not (angle or shift or zoom):
            return x, mask
        n, (_, height, width) = len(x), self.shape
        turn = self._spread(n, math.radians(angle)) if angle else torch.zeros(n)
        scale = 1 / (1 + self._spread(n, zoom)) if zoom else torch.ones(n)
        cos, sin = turn.cos() * scale, turn.sin() * scale
        # From positions in the new image to positions in the old one, both from -1 to 1 over
        # the width and the height: a rotation keeps its shape only in pixels.
        theta = torch.zeros(n, 2, 3)
        theta[:, 0, 0], theta[:, 0, 1] = cos, -sin * height / width
        theta[:, 1, 0], theta[:, 1, 1] = sin * width / height, cos
        if shift:
            theta[:, 0, 2], theta[:, 1, 2] = self._spread(n, 2 * shift), self._spread(n, 2 * shift)
        grid = F.affine_grid(theta, list(x.shape), align_corners=False)
        x = F.grid_sample(x, grid, mode="bilinear", padding_mode=PADDING, align_corners=False)
        if mask is not None:
            values = mask.unsqueeze(1).float()
            values = F.grid_sample(
                values, grid, mode="nearest", padding_mode=PADDING, align_corners=False
            )
            mask = values.squeeze(1).to(mask.dtype)
        return x, mask

    def _brighten(self, x: torch.Tensor) -> torch.Tensor:
        strength = self.augment.get("brightness")
        if not strength:
            return x
        factor = 1 + self._spread(len(x), strength).view(-1, 1, 1, 1)
        pixels = ((x * self.std + self.mean) * factor).clamp(0.0, 1.0)
        return (pixels - self.mean) / self.std


def augmenter_for(config: Any, preprocessing: Any, seed: int) -> Augmenter | None:
    """What changes the training images with the settings ``config`` (None: nothing does,
    also for data that are no images)."""
    augment = getattr(config, "augment", None)
    if not augment or not isinstance(preprocessing, dict):
        return None
    if not all(preprocessing.get(key) for key in ("channels", "height", "width", "std")):
        return None
    return Augmenter(
        {k: v for k, v in augment.items() if k in (*FLIPS, *STRENGTHS)}, preprocessing, seed
    )
