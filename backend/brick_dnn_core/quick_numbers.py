"""What the predictions of the validation rows mean, in plain words (quick_training.py).

An AUC or an RMSE says little to somebody who has to decide something. In every conversation of
our tests the assistant wrote a script for the same few numbers: how many are found, how many
alarms are false, what "always No" would reach, how far off a typical prediction is.
"""

from __future__ import annotations

from pathlib import Path

import pandas as pd

# A highest value that is this frequent is a ceiling of the data ("500,000 or more").
CEILING_SHARE = 0.01
CEILING_ROWS = 10
# The rows with the highest probabilities: whom to ask first.
FIRST_SHARE = 0.1
# A target with fewer different values is no amount.
AMOUNTS = 30


def read(path: Path) -> pd.DataFrame:
    return pd.read_csv(path, encoding="utf-8-sig", low_memory=False)


def _texts(column: pd.Series) -> pd.Series:
    """Class names as texts: "1", 1 and 1.0 are the same class, spaces do not count."""
    numbers = pd.to_numeric(column, errors="coerce")
    texts = column.astype(str).str.strip()
    return texts.where(numbers.isna(), numbers.map(lambda value: f"{value:g}"))


def _number(value: float) -> str:
    return f"{value:,.0f}" if abs(value) >= 1000 else f"{value:.3g}"


def _share(part: float, whole: float) -> str:
    share = 100 * part / whole
    return f"{share:.1f} %" if share < 10 or share > 90 else f"{share:.0f} %"


def plain_numbers(
    rows: pd.DataFrame,
    target: str,
    classes: list[str] | None,
    predicted: str = "predicted",
    probability: str = "predicted_probability",
) -> str | None:
    """The sentences for the report, or nothing if the columns do not fit together. ``rows`` is
    validation.csv; ``classes`` are the names of the classes, nothing if the target is a number."""
    rows = rows[rows[predicted].notna() & rows[target].notna()]
    if rows.empty:
        return None
    if classes is None:
        truth = pd.to_numeric(rows[target], errors="coerce")
        return _amounts(truth, rows[predicted].astype(float)) if truth.notna().all() else None
    truth, answer = _texts(rows[target]), _texts(rows[predicted])
    if not set(answer) & set(truth):
        return None
    if len(classes) != 2:
        return _classes(truth, answer)
    second = _texts(pd.Series([classes[1]])).iloc[0]
    return _two_classes(truth, answer, second, rows.get(probability))


def _two_classes(truth, answer, name: str, probability) -> str | None:
    true, marked = truth == name, answer == name
    count, found = int(true.sum()), int((true & marked).sum())
    if not 0 < count < len(true):
        return None
    other = truth[~true].iloc[0]
    parts = [f"{count:,} of {len(true):,} rows ({_share(count, len(true))}) are {name}."]
    if marked.any():
        parts.append(
            f"{int(marked.sum()):,} are predicted {name}, {found:,} of them rightly: "
            f"{_share(found, marked.sum())} of these predictions are right, and "
            f"{_share(found, count)} of all {name} are found."
        )
    else:
        parts.append(f"None is predicted {name}.")
    parts.append(
        f"{_share((true == marked).sum(), len(true))} of all answers are right; always answering "
        f"{name if count * 2 > len(true) else other} gives "
        f"{_share(max(count, len(true) - count), len(true))}."
    )
    first = int(len(true) * FIRST_SHARE)
    if probability is not None and first >= 10:
        best = true[probability.astype(float).sort_values(ascending=False, kind="stable").index]
        hits = int(best.iloc[:first].sum())
        parts.append(
            f"Of the {first:,} rows with the highest probability {hits:,} are {name} "
            f"({_share(hits, first)})."
        )
    return " ".join(parts)


def _classes(truth, answer) -> str:
    right = truth == answer
    frequent = truth.value_counts()
    text = (
        f"{_share(right.sum(), len(right))} of {len(right):,} answers are right; always answering "
        f"{frequent.index[0]} gives {_share(frequent.iloc[0], len(right))}."
    )
    if not right.all():
        mixed = pd.Series(list(zip(truth[~right], answer[~right], strict=True))).value_counts()
        (was, said), times = mixed.index[0], int(mixed.iloc[0])
        text += f" Most frequent mistake: {was} taken for {said} ({times:,} times)."
    return text


def _amounts(truth: pd.Series, predicted: pd.Series) -> str:
    off = (predicted - truth).abs()
    typical = f"Half of the predictions are off by at most {_number(off.median())}"
    near = ""
    if (truth > 0).all():
        typical += f" ({_share((off / truth).median(), 1)} of the true value)"
        near = f" {_share((off <= 0.2 * truth).sum(), len(off))} are within 20 % of the true value."
    text = f"{typical}, one in ten by more than {_number(off.quantile(0.9))}.{near}"
    return text + _ceiling(truth, predicted)


def _ceiling(truth: pd.Series, predicted: pd.Series) -> str:
    highest = truth.max()
    there = truth == highest
    count = int(there.sum())
    if truth.nunique() < AMOUNTS or count < max(CEILING_ROWS, CEILING_SHARE * len(truth)):
        return ""
    low = float((truth - predicted)[there].mean())
    text = (
        f" {count:,} rows have exactly the highest value, {_number(highest)}: it looks like a "
        "ceiling of the data"
    )
    if low > 0:
        text += f", and predictions there are {_number(low)} too low on average"
    return text + "."
