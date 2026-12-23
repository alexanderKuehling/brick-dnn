"""How the learning rate changes during a training (no PyTorch needed).

``learning_rate`` is the highest rate of a training; ``lr_schedule`` says what happens to it:

    constant   it stays (default)
    cosine     it falls along a cosine to a hundredth: large steps first, small ones at the end
    one_cycle  it rises from 1/25 for the first 30 % of the training and then falls to nearly 0
    step       it falls to a tenth after half and again after three quarters of the epochs

The planned number of epochs sets the pace. A training that early stopping ends before has not
reached the low rates (see :func:`problems`).
"""

from __future__ import annotations

import math
from typing import Any

SCHEDULES = ("constant", "cosine", "one_cycle", "step")
LABELS = {
    "constant": "constant",
    "cosine": "cosine",
    "one_cycle": "one cycle",
    "step": "step decay",
}
COSINE_END = 0.01
WARMUP_SHARE = 0.3
WARMUP_START = 1 / 25
ONE_CYCLE_END = 1e-4
STEP_DECAY = 0.1
STEP_POINTS = (0.5, 0.75)


def _cosine(start: float, end: float, progress: float) -> float:
    return end + (start - end) * (1 + math.cos(math.pi * min(max(progress, 0.0), 1.0))) / 2


def factor(schedule: str, step: int, steps_per_epoch: int, epochs: int) -> float:
    """What the learning rate is multiplied with for the optimizer step ``step`` (from 0)."""
    total = max(1, steps_per_epoch * epochs)
    if schedule == "cosine":
        return _cosine(1.0, COSINE_END, step / max(1, total - 1))
    if schedule == "one_cycle":
        peak = max(1.0, WARMUP_SHARE * total - 1)
        if step <= peak:
            return _cosine(WARMUP_START, 1.0, step / peak)
        return _cosine(1.0, ONE_CYCLE_END, (step - peak) / max(1.0, total - 1 - peak))
    if schedule == "step":
        done = (step // max(1, steps_per_epoch)) / max(1, epochs)
        return STEP_DECAY ** sum(done >= point for point in STEP_POINTS)
    return 1.0


def problems(config: Any) -> list[str]:
    """Warnings about the schedule of ``config``."""
    schedule = getattr(config, "lr_schedule", "constant")
    patience = getattr(config, "patience", None)
    if schedule == "one_cycle" and patience is not None:
        return [
            "Early stopping can end the one-cycle schedule before the learning rate falls, and "
            "the network improves most at the end of it. Turn early stopping off, or use the "
            "cosine schedule."
        ]
    return []
