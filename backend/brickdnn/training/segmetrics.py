"""Loss and metrics of a segmentation training (needs PyTorch).

The network outputs one score per class for every pixel, (N, K, H, W), or for two classes
one channel, (N, 1, H, W): the score (logit) of class 1. The masks are class maps (N, H, W);
pixels with the value IGNORE_INDEX count neither for the loss nor for the metrics.
"""

from __future__ import annotations

from typing import Any

import torch
import torch.nn as nn
import torch.nn.functional as F

from .segmentation import IGNORE_INDEX

# Added to both sides of the Dice ratio: a class without pixels in a batch counts as matched
# when nothing of it is predicted.
DICE_SMOOTH = 1.0


class SegmentationLoss(nn.Module):
    """The cross-entropy of every pixel (two classes with one output channel: the binary
    cross-entropy on logits), averaged over the pixels that are not ignored. With ``dice``,
    the soft Dice loss is added: one minus the Dice score of the predicted probabilities,
    averaged over the classes (of the whole batch). ``weight`` (one per class) weights the
    cross-entropy of every pixel by its class (the mean is then divided by the sum of the
    weights of the pixels, like ``torch.nn.functional.cross_entropy``). ``pixels`` False
    leaves only the Dice loss. ``gamma`` makes it the focal loss of every pixel (see
    loss_functions.FocalLoss, whose mean the weights do not divide)."""

    def __init__(
        self,
        num_classes: int,
        binary: bool,
        dice: bool = False,
        weight: torch.Tensor | None = None,
        pixels: bool = True,
        gamma: float | None = None,
    ):
        super().__init__()
        self.num_classes = num_classes
        self.binary = binary
        self.dice = dice
        self.weight = weight
        self.pixels = pixels
        self.gamma = gamma

    def _focal(self, output: torch.Tensor, target: torch.Tensor, valid: torch.Tensor):
        """The focal loss of every pixel that counts, averaged over them."""
        assert self.gamma is not None
        labels = target.clamp(max=self.num_classes - 1).long()
        if self.binary:  # the score of class 1, 0 for class 0
            output = torch.cat([torch.zeros_like(output), output], dim=1)
        log_p = F.log_softmax(output, dim=1).gather(1, labels.unsqueeze(1)).squeeze(1)
        loss = -((1.0 - log_p.exp()).clamp(min=0.0) ** self.gamma) * log_p
        if self.weight is not None:
            loss = loss * self.weight.to(output.device, output.dtype)[labels]
        known = valid.to(output.dtype)
        return (loss * known).sum() / known.sum().clamp(min=1.0)

    def forward(self, output: torch.Tensor, target: torch.Tensor) -> torch.Tensor:
        valid = target != IGNORE_INDEX
        if self.gamma is not None:
            return self._focal(output, target, valid)
        weight = self.weight.to(output.device, output.dtype) if self.weight is not None else None
        if self.binary:
            logits = output[:, 0]
            labels = (target == 1).to(logits.dtype)
            weights = valid.to(logits.dtype)
            if weight is not None:
                weights = weights * weight[(target == 1).long()]
            pixels = weights.sum().clamp(min=1e-12 if weight is not None else 1.0)
            loss = (
                (
                    F.binary_cross_entropy_with_logits(logits, labels, reduction="none") * weights
                ).sum()
                / pixels
                if self.pixels
                else output.new_zeros(())
            )
            if self.dice:
                mask = valid.to(logits.dtype)
                probability = torch.sigmoid(logits) * mask
                labels = labels * mask
                overlap = (probability * labels).sum()
                loss = (
                    loss
                    + 1
                    - (2 * overlap + DICE_SMOOTH) / (probability.sum() + labels.sum() + DICE_SMOOTH)
                )
            return loss
        if not bool(valid.any()):
            return output.sum() * 0.0  # a batch of ignored pixels only: nothing to learn
        loss = (
            F.cross_entropy(output, target, weight=weight, ignore_index=IGNORE_INDEX)
            if self.pixels
            else output.new_zeros(())
        )
        if self.dice:
            weights = valid.unsqueeze(1).to(output.dtype)
            probability = output.softmax(dim=1) * weights
            classes = output.shape[1]
            labels = F.one_hot(target.clamp(max=classes - 1), classes).permute(0, 3, 1, 2)
            labels = labels.to(output.dtype) * weights
            overlap = (probability * labels).sum(dim=(0, 2, 3))
            sizes = probability.sum(dim=(0, 2, 3)) + labels.sum(dim=(0, 2, 3))
            loss = loss + 1 - ((2 * overlap + DICE_SMOOTH) / (sizes + DICE_SMOOTH)).mean()
        return loss


def predicted_classes(output: torch.Tensor, binary: bool) -> torch.Tensor:
    """The class map (N, H, W) the network predicts: the class with the highest score, or
    for one output channel class 1 where its score is positive (probability above 0.5)."""
    return (output[:, 0] > 0).long() if binary else output.argmax(dim=1)


def confusion(truth: torch.Tensor, predicted: torch.Tensor, num_classes: int) -> torch.Tensor:
    """The confusion matrix (num_classes × num_classes, rows: true class, columns: predicted
    class) of class maps of any shape. Pixels whose true value is no class (IGNORE_INDEX) are
    left out."""
    truth = truth.reshape(-1).long()
    predicted = predicted.reshape(-1).long()
    valid = truth < num_classes
    pairs = truth[valid] * num_classes + predicted[valid].clamp(0, num_classes - 1)
    return torch.bincount(pairs, minlength=num_classes * num_classes).view(num_classes, num_classes)


def class_metric(matrix: torch.Tensor, name: str) -> float | None:
    """The ``balanced_accuracy`` or ``macro_f1`` of a classification from its confusion matrix
    (rows: true class), as the final evaluation computes them (evaluation.py)."""
    matrix = matrix.double()
    hits, support, predicted = matrix.diagonal(), matrix.sum(dim=1), matrix.sum(dim=0)
    if name == "balanced_accuracy":
        rows = support > 0
        return float((hits[rows] / support[rows]).mean()) if bool(rows.any()) else None
    occurring = (support + predicted) > 0
    if not bool(occurring.any()):
        return None
    return float((2 * hits[occurring] / (support + predicted)[occurring]).mean())


def confusion_metrics(matrix: torch.Tensor, background: int | None = None) -> dict[str, Any]:
    """IoU, Dice and pixel accuracy from a confusion matrix (rows: true class).

    Per class, IoU is hits / (true pixels + predicted pixels - hits) and Dice is 2 · hits /
    (true pixels + predicted pixels). ``class_iou`` and ``class_dice`` have one entry per
    class, None for a class that occurs neither in the masks nor in the predictions; ``iou``
    and ``dice`` are the means over the other classes. ``fg_iou`` and ``fg_dice`` leave out
    the class ``background`` as well (of two classes: the values of the foreground), and are
    the main metrics: the background covers most pixels and is easy to predict, so with it a
    poor mask looks good. None if none of their classes occurs; without a background
    (``background`` None) they equal ``iou`` and ``dice``. ``pixel_accuracy`` is the share of
    pixels with the right class. Everything is None without pixels.
    """
    matrix = matrix.double()
    hits = matrix.diagonal()
    true_pixels, predicted_pixels = matrix.sum(dim=1), matrix.sum(dim=0)
    union = true_pixels + predicted_pixels - hits
    present = union > 0
    total = float(matrix.sum())
    if total == 0:
        empty: list[float | None] = [None] * len(hits)
        return {
            "iou": None,
            "dice": None,
            "fg_iou": None,
            "fg_dice": None,
            "pixel_accuracy": None,
            "class_iou": empty,
            "class_dice": list(empty),
        }
    iou = hits / union.clamp(min=1)
    dice = 2 * hits / (true_pixels + predicted_pixels).clamp(min=1)
    front = present.clone()
    if background is not None:
        front[background] = False
    found = bool(front.any())
    return {
        "iou": float(iou[present].mean()),
        "dice": float(dice[present].mean()),
        "fg_iou": float(iou[front].mean()) if found else None,
        "fg_dice": float(dice[front].mean()) if found else None,
        "pixel_accuracy": float(hits.sum()) / total,
        "class_iou": [float(v) if p else None for v, p in zip(iou, present, strict=True)],
        "class_dice": [float(v) if p else None for v, p in zip(dice, present, strict=True)],
    }


class SegmentationMetrics:
    """Adds up the confusion matrix of a split batch by batch, so IoU and Dice are those of
    all its pixels together (not the mean over batches or images)."""

    def __init__(self, num_classes: int, binary: bool, background: int | None = None):
        self.num_classes = num_classes
        self.binary = binary
        self.background = background
        self.matrix = torch.zeros((num_classes, num_classes), dtype=torch.long)

    def add(self, output: torch.Tensor, target: torch.Tensor) -> None:
        predicted = predicted_classes(output.detach(), self.binary).cpu()
        self.matrix += confusion(target.cpu(), predicted, self.num_classes)

    def result(self) -> dict[str, Any]:
        return confusion_metrics(self.matrix, self.background)
