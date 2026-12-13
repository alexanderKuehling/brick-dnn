"""Masks of a segmentation label set (labeling.py): one palette PNG per image in
``TRAINING_DIR/labelsets/<id>/masks/<image path>.png``, a class id per pixel and 255 where
nothing is labeled (the training ignores such pixels, brickdnn.training.segmentation)."""

from __future__ import annotations

from pathlib import Path

from .models import LabelSet

MASKS = "masks"
IGNORE = 255


def mask_path(label_set: LabelSet, item: str) -> Path:
    from .labeling import set_dir

    return set_dir(label_set.pk) / MASKS / (item + ".png")


def remove_mask(label_set: LabelSet, item: str) -> None:
    path = mask_path(label_set, item)
    path.unlink(missing_ok=True)


def merge_class(label_set: LabelSet, source: int | None, into: int | None) -> None:
    """Paint the pixels of class ``source`` with ``into`` in every mask."""
    if source is None or into is None:
        return
    import numpy as np
    from PIL import Image

    from .labeling import set_dir

    for path in sorted((set_dir(label_set.pk) / MASKS).rglob("*.png")):
        with Image.open(path) as image:
            palette = image.getpalette()
            pixels = np.array(image)
        if not (pixels == source).any():
            continue
        pixels[pixels == source] = into
        merged = Image.fromarray(pixels.astype(np.uint8), mode="P")
        if palette:
            merged.putpalette(palette)
        merged.save(path)
