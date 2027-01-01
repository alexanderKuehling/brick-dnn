"""The preparation step “Nearby rows”: the mean target of the nearest training rows."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

pytest.importorskip("scipy")

from brickdnn.data.steps import StepContext, get_step
from brickdnn.data.steps import nearby as module
from brickdnn.data.table import DataError, Table


def table(n: int = 200, seed: int = 0, classes: int = 0) -> Table:
    rng = np.random.default_rng(seed)
    lon, lat = rng.uniform(-125, -114, n), rng.uniform(32, 42, n)
    price = 1000 * (lat - 32) + 500 * (lon + 125) + rng.normal(0, 50, n)
    df = pd.DataFrame({"lon": lon, "lat": lat, "price": price})
    kinds = {"lon": "numeric", "lat": "numeric", "price": "numeric"}
    if classes:
        df["price"] = pd.Series([f"k{i % classes}" for i in range(n)], dtype="string")
        kinds["price"] = "categorical"
    split = np.where(np.arange(n) % 5 == 0, 1, 0)
    return Table(df, kinds, split)


def run(t: Table, task: str | None = "regression", **params):
    step = get_step("nearby_rows")({"x": "lon", "y": "lat", **params})
    ctx = StepContext(target="price", task=task)
    clean = step.clean(t, ctx)
    return step, clean, ctx, step.run(t, clean, ctx)


def by_hand(t: Table, count: int, scale: float) -> np.ndarray:
    """Every distance, one row at a time."""
    df, train = t.df, t.train_mask()
    result = []
    for i in range(len(df)):
        far = ((df.lon - df.lon[i]) * scale) ** 2 + (df.lat - df.lat[i]) ** 2
        far[~train] = np.inf
        far[i] = np.inf  # never its own neighbour
        result.append(df.price[np.argsort(far.to_numpy())[:count]].mean())
    return np.array(result)


def test_it_gives_the_mean_of_the_nearest_training_rows_without_the_row_itself():
    t = table()
    _, _, _, result = run(t, counts=["3", "10"])
    scale = np.cos(np.radians(t.df.lat[t.train_mask()].mean()))
    assert result.fitted["scale"] == pytest.approx(scale)
    for count in (3, 10):
        made = result.table.df[f"nearby_price_{count}"].to_numpy()
        np.testing.assert_allclose(made, by_hand(t, count, scale))
    assert result.table.kinds["nearby_price_3"] == "numeric"
    assert list(t.df) == ["lon", "lat", "price"]  # the input table stays as it was


def test_the_answers_of_validation_rows_are_never_used():
    t = table()
    other = table()
    other.df.loc[~other.train_mask(), "price"] = 1e9
    first, second = run(t)[3].table.df, run(other)[3].table.df
    pd.testing.assert_frame_equal(first.filter(like="nearby"), second.filter(like="nearby"))


def test_rows_at_the_same_place_do_not_see_their_own_answer():
    t = table(39)  # 31 training rows: 30 others for each of them
    t.df[["lon", "lat"]] = [-120.0, 36.0]
    made = run(t, counts=["30"])[3].table.df.nearby_price_30[t.train_mask()]
    price = t.df.price[t.train_mask()]
    np.testing.assert_allclose(made, (price.sum() - price) / 30)


def test_the_exported_code_gives_new_rows_the_same_values():
    t = table()
    step, params, ctx, result = run(t)
    names = result.fitted["names"]
    new = t.df.loc[~t.train_mask(), ["lon", "lat"]].reset_index(drop=True)
    new.loc[len(new)] = [np.nan, 36.0]
    space = {"np": np, "pd": pd, "df": new}
    exec("\n".join(step.to_pandas(params, result.fitted, ctx)), space)  # noqa: S102
    expected = result.table.df.loc[~t.train_mask(), names].to_numpy()
    np.testing.assert_array_equal(space["df"][names].to_numpy()[:-1], expected)
    assert space["df"][names].iloc[-1].isna().all()


def test_classes_get_their_share_among_the_nearest_rows():
    two = run(table(classes=2), None, counts=["5"])[3]
    assert two.fitted["names"] == ["nearby_price=k1_5"]
    three = run(table(classes=3), None, counts=["5"])[3]
    assert len(three.fitted["names"]) == 3
    np.testing.assert_allclose(three.table.df[three.fitted["names"]].sum(axis=1), 1)
    with pytest.raises(DataError, match="at most 10 classes"):
        run(table(classes=12), None)


def test_many_rows_are_thinned_out(monkeypatch):
    monkeypatch.setattr(module, "MAX_POINTS", 50)
    t = table()
    result = run(t, counts=["3"])[3]
    assert result.fitted["points"] == 50
    assert result.table.df.nearby_price_3.notna().all()


@pytest.mark.parametrize(
    ("params", "words"),
    [
        ({"x": None}, "choose a column"),
        ({"x": "lat"}, "two different columns"),
        ({"x": "price"}, "is the target"),
        ({"counts": []}, "at least one number"),
        ({"x": "lat", "y": "lon"}, "beyond 90 degrees"),
    ],
)
def test_settings_that_cannot_work(params, words):
    with pytest.raises(DataError, match=words):
        run(table(), **params)


def test_too_few_rows_and_no_target():
    with pytest.raises(DataError, match="choose fewer nearest rows"):
        run(table(20), counts=["30"])
    step = get_step("nearby_rows")({"x": "lon", "y": "lat"})
    with pytest.raises(DataError, match="Choose the target column first"):
        step.clean(table(), StepContext())
