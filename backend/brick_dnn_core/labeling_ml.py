"""More from few labels (labeling concept 4, phase C): groups of similar items, the search
for wrong labels and semi-supervised suggestions. It runs as a
label job (labeling_jobs.py) at the lowest priority of the queue and only uses scikit-learn
and the user's own data and trainings.

**Embeddings** (what "similar" means):

- images: the outputs of one of the user's trainings on them (its class scores), when a run
  is given; otherwise the pixels, made small (16 × 16) and reduced with PCA.
- tables: the number columns of the table, standardised, and the frequent categories of the
  category columns as 0/1 columns, reduced with PCA. Text columns are left out.

**Groups** (L8): k-means on the embeddings. Each item gets a group; a grid per group lets a
person label many similar items at once. The order "diversity" takes the groups in turn.

**Wrong labels** (L10, "confident learning" in a simple form): a logistic regression is fitted
on the confirmed labels in 5 folds; an item whose confirmed class gets a probability below
:data:`DISAGREE_BELOW` out of fold while another class gets more than :data:`DISAGREE_ABOVE`
is flagged. Rows of a table with the same features and different confirmed labels are listed
too (the readiness check reports them as conflicting target values).

**Semi-supervised** (L11): ``LabelSpreading`` with a k-nearest-neighbour kernel (sparse, so it
scales; at most :data:`MAX_SPREAD_ROWS` items) or ``SelfTrainingClassifier`` around a logistic
regression turn the confirmed labels into suggestions for the open items (source "group" for
spreading, "model" for self-training, with their probability).
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
from django.utils.translation import gettext

from .labeling import grouped
from .models import Label, LabelSet

PIXEL_SIDE = 16
PCA_DIMENSIONS = 32
MAX_CATEGORIES = 20
# The features of table rows: columns at most, and cells (rows × columns) at most (float32,
# 80 MB).
MAX_FEATURE_COLUMNS = 400
MAX_FEATURE_CELLS = 20_000_000
MAX_GROUPS = 50
MAX_ITEMS = 200_000
MAX_SPREAD_ROWS = 50_000
DISAGREE_BELOW = 0.2
DISAGREE_ABOVE = 0.6
FOLDS = 5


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
    return feature_matrix(
        table.df.iloc[rows], table.kinds, skip={label_set.target, label_set.key_column}
    )


def feature_matrix(frame, kinds: dict[str, str], skip: set[str]) -> np.ndarray:
    """The columns of :func:`table_features` as float32, at most MAX_FEATURE_COLUMNS of them
    and MAX_FEATURE_CELLS cells in all (later columns are left out): a wide table with many
    categories must not take the memory of the server."""
    rows = len(frame)
    room = min(MAX_FEATURE_COLUMNS, max(1, MAX_FEATURE_CELLS // max(rows, 1)))
    columns: list[np.ndarray] = []
    for name, kind in kinds.items():
        if len(columns) >= room:
            break
        if name in skip or name not in frame:
            continue
        series = frame[name]
        if kind in ("numeric", "boolean"):
            values = series.to_numpy(dtype=float, na_value=np.nan)
            mean = np.nanmean(values) if np.isfinite(values).any() else 0.0
            std = np.nanstd(values) or 1.0
            columns.append(np.nan_to_num((values - mean) / std).astype(np.float32))
        elif kind == "categorical":
            for value in series.value_counts().index[:MAX_CATEGORIES]:
                if len(columns) >= room:
                    break
                columns.append((series == value).to_numpy(dtype=np.float32))
    if not columns:
        raise MlError(
            gettext("The table has no number or category columns to compare the rows by.")
        )
    return np.column_stack(columns).astype(np.float32, copy=False)


def embeddings(
    label_set: LabelSet, items: list[str], run=None, source: str = "auto"
) -> tuple[np.ndarray, str]:
    """``(matrix, what)``: one row per item, and what it is made of ("columns", "training",
    "pretrained" or "pixels"). Images: the outputs of ``run`` when one is given; otherwise
    ``source`` "auto" takes the pretrained model for photos where the server has it
    (embedding_model.py, phase E) and the pixels elsewhere."""
    from . import embedding_model

    if len(items) > MAX_ITEMS:
        raise MlError(
            gettext("At most %(max_items)s items can be compared at once.")
            % {"max_items": grouped(MAX_ITEMS)}
        )
    if label_set.kind == "table":
        return _reduce(table_features(label_set, items)), "columns"
    if run is not None:
        return _run_outputs(label_set, run, items), "training"
    if source in ("auto", "pretrained") and embedding_model.available():
        return embedding_model.embed(label_set, items), "pretrained"
    if source == "pretrained":
        raise MlError(gettext("The pretrained model for photos is not set up on this server."))
    return _reduce(image_pixels(label_set, items)), "pixels"


# --------------------------------------------------------------------------- #
# Groups (L8)
# --------------------------------------------------------------------------- #


def groups(
    label_set: LabelSet, items: list[str], count: int | None = None, run=None, source="auto"
) -> dict[str, Any]:
    """k-means groups: ``{"groups": {item: group}, "summary": [...], "embedding": what}``."""
    from sklearn.cluster import KMeans

    if len(items) < 2:
        raise MlError(gettext("At least two items are needed to make groups."))
    matrix, what = embeddings(label_set, items, run, source)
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


# --------------------------------------------------------------------------- #
# Labels a model disagrees with (L10)
# --------------------------------------------------------------------------- #


def disagreements(label_set: LabelSet, run=None, source: str = "auto") -> dict[str, Any]:
    """Confirmed labels whose class gets a low probability out of fold, and (tables) rows
    with the same features and different labels."""
    from sklearn.linear_model import LogisticRegression
    from sklearn.model_selection import StratifiedKFold

    labels = list(
        Label.objects.filter(label_set=label_set, state="confirmed", value__isnull=False)
        .order_by("item")
        .values_list("item", "value")
    )
    if label_set.kind == "table" and label_set.task == "regression":
        raise MlError(gettext("The search for wrong labels works with classes, not numbers."))
    values = [value for _, value in labels]
    classes = sorted(set(values))
    per_class = {c: values.count(c) for c in classes}
    if len(classes) < 2 or min(per_class.values()) < 2:
        raise MlError(gettext("Confirm at least two labels of each of two classes first."))
    items = [item for item, _ in labels]
    matrix, what = embeddings(label_set, items, run, source)
    target = np.asarray([classes.index(v) for v in values])
    folds = max(2, min(FOLDS, min(per_class.values())))
    probabilities = np.zeros((len(items), len(classes)))
    for train, test in StratifiedKFold(folds, shuffle=True, random_state=0).split(matrix, target):
        model = LogisticRegression(max_iter=500)
        model.fit(matrix[train], target[train])
        probabilities[np.ix_(test, model.classes_)] = model.predict_proba(matrix[test])
    flagged = []
    for index, item in enumerate(items):
        own = probabilities[index, target[index]]
        best = int(np.argmax(probabilities[index]))
        if (
            own < DISAGREE_BELOW
            and best != target[index]
            and probabilities[index, best] > (DISAGREE_ABOVE)
        ):
            flagged.append(
                {
                    "item": item,
                    "label": values[index],
                    "model": classes[best],
                    "probability": round(float(probabilities[index, best]), 3),
                    "own": round(float(own), 3),
                }
            )
    flagged.sort(key=lambda entry: entry["own"])
    conflicts = _conflicting_rows(label_set, labels) if label_set.kind == "table" else []
    return {"flagged": flagged, "conflicts": conflicts, "embedding": what, "checked": len(items)}


def _conflicting_rows(label_set: LabelSet, labels: list[tuple[str, str]]) -> list[dict]:
    """Rows with the same features and different confirmed labels."""
    from .labeling import _row_keys, table_of

    table = table_of(label_set)
    keys = _row_keys(table, label_set.key_column)
    position = {key: i for i, key in enumerate(keys)}
    features = [c for c in table.columns if c not in (label_set.target, label_set.key_column)]
    seen: dict[str, list[tuple[str, str]]] = {}
    for item, value in labels:
        if item not in position:
            continue
        row = table.df.iloc[position[item]][features]
        signature = "\x1f".join("" if v is None else str(v) for v in row.tolist())
        seen.setdefault(signature, []).append((item, value))
    groups = []
    for members in seen.values():
        if len({value for _, value in members}) > 1:
            groups.append(
                {"items": [item for item, _ in members], "values": [v for _, v in members]}
            )
    return groups[:200]


# --------------------------------------------------------------------------- #
# Semi-supervised suggestions (L11)
# --------------------------------------------------------------------------- #


def semi_supervised(
    label_set: LabelSet, method: str = "spreading", run=None, source: str = "auto"
) -> dict[str, tuple[str, float | None, float | None]]:
    """Suggestions for every item without a confirmed label from the confirmed ones:
    ``{item: (value, confidence, margin)}``."""
    from sklearn.linear_model import LogisticRegression
    from sklearn.semi_supervised import LabelSpreading, SelfTrainingClassifier

    from .labeling import all_items
    from .labeling_jobs import _top_two

    if label_set.kind == "table" and label_set.task == "regression":
        raise MlError(gettext("Semi-supervised suggestions work with classes, not numbers."))
    if method not in ("spreading", "self_training"):
        raise MlError(gettext('method must be "spreading" or "self_training".'))
    items = all_items(label_set)
    if method == "spreading" and len(items) > MAX_SPREAD_ROWS:
        raise MlError(
            gettext("Label spreading works with at most %(max_spread_rows)s items.")
            % {"max_spread_rows": grouped(MAX_SPREAD_ROWS)}
        )
    confirmed = dict(
        Label.objects.filter(
            label_set=label_set, state="confirmed", value__isnull=False
        ).values_list("item", "value")
    )
    classes = sorted(set(confirmed.values()))
    if len(classes) < 2:
        raise MlError(gettext("Confirm labels of at least two classes first."))
    matrix, _ = embeddings(label_set, items, run, source)
    target = np.asarray([classes.index(confirmed[i]) if i in confirmed else -1 for i in items])
    if method == "spreading":
        model = LabelSpreading(kernel="knn", n_neighbors=min(7, len(items) - 1), alpha=0.2)
    else:
        model = SelfTrainingClassifier(LogisticRegression(max_iter=500), threshold=0.9)
    model.fit(matrix, target)
    probabilities = model.predict_proba(matrix)
    result = {}
    for index, item in enumerate(items):
        if item in confirmed:
            continue
        row = {classes[c]: float(probabilities[index, c]) for c in range(len(classes))}
        best, confidence, margin = _top_two(row)
        result[item] = (best, round(confidence, 4), round(margin, 4))
    return result
