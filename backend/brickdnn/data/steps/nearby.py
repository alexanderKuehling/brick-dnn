"""Nearby rows: what the training rows around a place have as their target.

Neighbourhoods decide a lot in data with coordinates (the price of a house, the turnover of a
shop, the yield of a field), but a model only sees two numbers and has to cut the map into
rectangles to get there. This step gives it the mean target of the 5, 10 … nearest training
rows instead.

Only training rows teach it. A training row never counts as its own neighbour: it would hand
the model its own answer. Like in :mod:`.features`, the columns are computed by the code that
the exported script contains; the nearest rows are found with SciPy's k-d tree.
"""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from ..table import DataError, Table
from .base import Param, Step, StepContext, StepResult, register
from .columns import comment
from .encode import _target_info
from .features import _add_numeric, _execute, _leak_error, _source
from .outliers import check_new_names, plain, plural

# More training rows than this are thinned out evenly: the places stay covered, and the
# exported script, which contains them, stays readable for editors.
MAX_POINTS = 30_000
MAX_CLASSES = 10
COUNTS = ("3", "5", "10", "30", "100")


def nearby_means(df, x, y, points, counts, scale=1.0):
    """For every row the means of the values of its nearest points: an array of rows ×
    counts × values. points: [x, y, value, ...]; scale: what one unit of x is in units of y.
    Rows without a place get missing values."""
    from scipy.spatial import cKDTree

    points = np.asarray(points, dtype=float)
    places = [df[c].to_numpy(dtype=float, na_value=np.nan) for c in (x, y)]
    places = np.column_stack(places) * [scale, 1.0]
    known = np.isfinite(places).all(axis=1)
    result = np.full((len(df), len(counts), points.shape[1] - 2), np.nan)
    if known.any():
        tree = cKDTree(points[:, :2] * [scale, 1.0])
        _, near = tree.query(places[known], k=range(1, max(counts) + 1))
        for i, count in enumerate(counts):
            result[known, i] = points[near[:, :count], 2:].mean(axis=1)
    return result


def _scipy() -> Any:
    try:
        from scipy.spatial import cKDTree
    except ImportError:
        raise DataError("This step needs SciPy, which is not installed here.") from None
    return cKDTree


def _without_themselves(
    places: np.ndarray, points: np.ndarray, own: np.ndarray, counts: list[int], scale: float
) -> np.ndarray:
    """``nearby_means`` for training rows: ``own`` is the point a row is itself (or -1)."""
    tree = _scipy()(points[:, :2] * [scale, 1.0])
    _, near = tree.query(places * [scale, 1.0], k=range(1, max(counts) + 2))
    # The row itself goes to the end; the others keep their order from near to far.
    order = np.argsort(near == own[:, None], axis=1, kind="stable")
    near = np.take_along_axis(near, order, axis=1)
    return np.stack([points[near[:, :n], 2:].mean(axis=1) for n in counts], axis=1)


@register
class NearbyRows(Step):
    type = "nearby_rows"
    label = "Nearby rows"
    group = "features"
    description = (
        "For data with coordinates: the mean target of the nearest training rows, e.g. the "
        "price of the 5, 10 and 30 nearest houses. A training row is never its own neighbour."
    )
    fitted = True
    example = {"x": "longitude", "y": "latitude"}
    params = (
        Param("x", "column", "Longitude or x", default=None, column_kinds=("numeric",)),
        Param("y", "column", "Latitude or y", default=None, column_kinds=("numeric",)),
        Param(
            "counts",
            "multiselect",
            "Nearest rows",
            default=["5", "10", "30"],
            options=tuple((c, c) for c in COUNTS),
            help="One new column each (with more than two classes: one per class). Few rows "
            "follow the place closely, many are less noisy.",
        ),
        Param(
            "degrees",
            "bool",
            "Longitude and latitude in degrees",
            default=True,
            help="A degree of longitude gets shorter towards the poles; the distances take "
            "that into account. Switch it off for x and y in the same unit.",
        ),
    )

    def clean(self, table: Table, ctx: StepContext) -> dict[str, Any]:
        params = super().clean(table, ctx)
        x, y = params["x"], params["y"]
        if x == y:
            raise DataError("Longitude and latitude must be two different columns.")
        _leak_error(ctx, [x, y], "Coordinates")
        if not ctx.target:
            raise DataError("Choose the target column first: this step averages it.")
        if not params["counts"]:
            raise DataError("Nearest rows: choose at least one number.")
        if params["degrees"]:
            for name, limit in ((x, 360), (y, 90)):
                values = table.df[name].to_numpy(dtype=float)
                if np.nanmax(np.abs(values), initial=0) > limit:
                    raise DataError(
                        f"'{name}' has values beyond {limit} degrees. Switch “Longitude and "
                        "latitude in degrees” off for other coordinates."
                    )
        params["counts"] = sorted(params["counts"], key=int)
        return params

    def run(self, table: Table, params: dict[str, Any], ctx: StepContext) -> StepResult:
        _scipy()
        x, y = params["x"], params["y"]
        counts = [int(c) for c in params["counts"]]
        train = table.train_mask()
        info = _target_info(table, ctx, train)
        if len(info["y"]) > MAX_CLASSES:
            raise DataError(f"This step takes a target with at most {MAX_CLASSES} classes.")
        places = table.df[[x, y]].to_numpy(dtype=float)
        rows = np.flatnonzero(info["rows"] & np.isfinite(places).all(axis=1))
        if len(rows) > MAX_POINTS:
            rows = rows[np.linspace(0, len(rows) - 1, MAX_POINTS).round().astype(int)]
        if len(rows) <= max(counts):
            raise DataError(
                f"Only {plural(len(rows), 'training row')} with a place and a target: choose "
                "fewer nearest rows."
            )
        values = [series.to_numpy(dtype=float)[rows] for series in info["y"].values()]
        points = np.column_stack([places[rows], *values])
        scale = math.cos(math.radians(float(points[:, 1].mean()))) if params["degrees"] else 1.0
        labels = [info["target"] if c is None else f"{info['target']}={c}" for c in info["y"]]
        names = [f"nearby_{label}_{n}" for n in counts for label in labels]
        check_new_names(table, names)
        fitted = {
            "names": names,
            "scale": plain(scale),
            "points": len(points),
            "_points": [[plain(v) for v in point] for point in points],
        }
        out = _execute(self.to_pandas(params, fitted, ctx), table.df[[x, y]].copy())
        new = {name: out[name].to_numpy(dtype=float, copy=True) for name in names}
        taught = np.flatnonzero(train & np.isfinite(places).all(axis=1))
        own = np.full(len(table.df), -1)
        own[rows] = np.arange(len(rows))
        means = _without_themselves(places[taught], points, own[taught], counts, scale)
        for i, column in enumerate(new.values()):
            column[taught] = means.reshape(len(taught), -1)[:, i]
        index = table.df.index
        result = _add_numeric(table, {n: pd.Series(v, index=index) for n, v in new.items()})
        summary = (
            f"Added {plural(len(names), 'column')}: the mean of '{info['target']}' of the "
            f"{', '.join(map(str, counts))} nearest training rows by {x} and {y}"
        )
        notes = []
        missing = len(table.df) - int(np.isfinite(places).all(axis=1).sum())
        if missing:
            notes.append(f"{plural(missing, 'row')} without a place")
        summary += ("; " + "; ".join(notes) if notes else "") + "."
        return StepResult(result, summary, fitted=fitted)

    def to_pandas(
        self, params: dict[str, Any], fitted: dict[str, Any] | None, ctx: StepContext
    ) -> list[str]:
        params = {**self.defaults(), **params}
        fitted = fitted or {}
        names = fitted.get("names") or []
        counts = [int(c) for c in params["counts"]]
        return [
            *_source(nearby_means),
            "",
            f"# Places and targets of {fitted.get('points', 0):,} training rows "
            f"({comment(params['x'])}, {comment(params['y'])}, target)",
            f"points = {fitted.get('_points') or []!r}",
            f"near = nearby_means(df, {params['x']!r}, {params['y']!r}, points, {counts!r}, "
            f"scale={fitted.get('scale', 1.0)!r})",
            f"near = pd.DataFrame(near.reshape(len(df), -1), columns={names!r}, index=df.index)",
            "df = pd.concat([df, near], axis=1)",
        ]
