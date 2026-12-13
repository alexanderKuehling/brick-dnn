"""More from few labels (labeling concept 4, phase C): groups of similar items. It runs as a
label job (labeling_jobs.py) at the lowest priority of the queue and only uses scikit-learn
and the user's own data and trainings.

**Embeddings** (what "similar" means):

- images: the outputs of one of the user's trainings on them (its class scores), when a run
  is given; otherwise the pixels, made small (16 × 16) and reduced with PCA.
- tables: the number columns of the table, standardised, and the frequent categories of the
  category columns as 0/1 columns, reduced with PCA. Text columns are left out.

**Groups** (L8): k-means on the embeddings. Each item gets a group; a grid per group lets a
person label many similar items at once. The order "diversity" takes the groups in turn.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np

from .models import Label, LabelSet

PIXEL_SIDE = 16
PCA_DIMENSIONS = 32
MAX_CATEGORIES = 20
MAX_GROUPS = 50
MAX_ITEMS = 200_000


class MlError(ValueError):
    """The work cannot be done as asked; the message is for the user."""


# --------------------------------------------------------------------------- #
# Embeddings
# --------------------------------------------------------------------------- #


def _reduce(matrix: np.ndarray, dimensions: int = PCA_DIMENSIONS) -> np.ndarray:
    from sklearn.decomposition import PCA

    matrix = np.nan_to_num(matrix.astype(np.float32))
    if matrix.shape[1] <= dimensions or matrix.shape[0] <= dimensions:
        return matrix
    return PCA(n_components=dimensions, random_state=0).fit_transform(matrix)


def image_pixels(label_set: LabelSet, items: list[str]) -> np.ndarray:
    """Every image as 16 × 16 RGB pixels, flat (0 … 1)."""
    from PIL import Image

    from .labeling_images import THUMBS, set_dir

    folder = set_dir(label_set) / THUMBS
    rows = np.zeros((len(items), PIXEL_SIDE * PIXEL_SIDE * 3), dtype=np.float32)
    for index, item in enumerate(items):
        with Image.open(folder / (item + ".jpg")) as image:
            small = image.convert("RGB").resize((PIXEL_SIDE, PIXEL_SIDE), Image.BILINEAR)
            rows[index] = np.asarray(small, dtype=np.float32).reshape(-1) / 255.0
    return rows


def _run_outputs(label_set: LabelSet, run, items: list[str]) -> np.ndarray:
    """The class scores of the user's training for every image."""
    import base64

    from brickdnn.training import inference
    from brickdnn.training.predict import load

    from .labeling_images import IMAGES, set_dir
    from .labeling_jobs import IMAGE_BATCH, _preprocessing
    from .training_service import run_dir

    predictor = load(run_dir(run.pk))
    image = inference.image_request(_preprocessing(run))
    folder = set_dir(label_set) / IMAGES
    parts = []
    for start in range(0, len(items), IMAGE_BATCH):
        batch = items[start : start + IMAGE_BATCH]
        files = [base64.b64encode((folder / item).read_bytes()).decode() for item in batch]
        outputs = np.asarray(predictor({"images": files, "image": image})["outputs"][0], float)
        parts.append(outputs.reshape(len(batch), -1))
    return np.concatenate(parts) if parts else np.zeros((0, 1))


def table_features(label_set: LabelSet, items: list[str]) -> np.ndarray:
    """Number columns (standardised) and frequent categories (0/1) of the table's rows."""
    from .labeling import _row_keys, table_of

    table = table_of(label_set)
    keys = _row_keys(table, label_set.key_column)
    position = {key: i for i, key in enumerate(keys)}
    rows = [position[item] for item in items]
    frame = table.df.iloc[rows]
    columns = []
    skip = {label_set.target, label_set.key_column}
    for name, kind in table.kinds.items():
        if name in skip:
            continue
        series = frame[name]
        if kind in ("numeric", "boolean"):
            values = series.to_numpy(dtype=float, na_value=np.nan)
            mean = np.nanmean(values) if np.isfinite(values).any() else 0.0
            std = np.nanstd(values) or 1.0
            columns.append(np.nan_to_num((values - mean) / std)[:, None])
        elif kind == "categorical":
            for value in series.value_counts().index[:MAX_CATEGORIES]:
                columns.append((series == value).to_numpy(dtype=float)[:, None])
    if not columns:
        raise MlError("The table has no number or category columns to compare the rows by.")
    return np.hstack(columns)


def embeddings(label_set: LabelSet, items: list[str], run=None) -> tuple[np.ndarray, str]:
    """``(matrix, what)``: one row per item, and what it is made of ("columns", "training"
    or "pixels")."""
    if len(items) > MAX_ITEMS:
        raise MlError(f"At most {MAX_ITEMS:,} items can be compared at once.")
    if label_set.kind == "table":
        return _reduce(table_features(label_set, items)), "columns"
    if run is not None:
        return _run_outputs(label_set, run, items), "training"
    return _reduce(image_pixels(label_set, items)), "pixels"


# --------------------------------------------------------------------------- #
# Groups (L8)
# --------------------------------------------------------------------------- #


def groups(
    label_set: LabelSet, items: list[str], count: int | None = None, run=None
) -> dict[str, Any]:
    """k-means groups: ``{"groups": {item: group}, "summary": [...], "embedding": what}``."""
    from sklearn.cluster import KMeans

    if len(items) < 2:
        raise MlError("At least two items are needed to make groups.")
    matrix, what = embeddings(label_set, items, run)
    k = count or max(2, min(MAX_GROUPS, round(math.sqrt(len(items) / 2))))
    k = max(2, min(int(k), MAX_GROUPS, len(items)))
    model = KMeans(n_clusters=k, n_init=4, random_state=0)
    assigned = model.fit_predict(matrix)
    distance = np.linalg.norm(matrix - model.cluster_centers_[assigned], axis=1)
    confirmed = dict(
        Label.objects.filter(label_set=label_set, state="confirmed", item__in=items).values_list(
            "item", "value"
        )
    )
    summary = []
    for group in range(k):
        members = [items[i] for i in np.flatnonzero(assigned == group)]
        votes: dict[str, int] = {}
        for item in members:
            if confirmed.get(item):
                votes[confirmed[item]] = votes.get(confirmed[item], 0) + 1
        majority = max(votes, key=votes.get) if votes else None
        summary.append(
            {
                "group": group,
                "size": len(members),
                "confirmed": sum(votes.values()),
                "majority": majority,
                "majority_share": round(votes[majority] / sum(votes.values()), 3)
                if votes
                else None,
            }
        )
    # Within a group, the items closest to its centre first (the most typical). A list, not
    # a mapping: JSON columns of PostgreSQL do not keep the order of keys.
    order = np.lexsort((distance, assigned))
    return {
        "members": [[items[i], int(assigned[i])] for i in order],
        "summary": summary,
        "embedding": what,
    }
