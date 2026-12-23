"""Preparation steps: the target column (class balancing)."""

from __future__ import annotations

from typing import Any

import numpy as np

from ..table import DataError, Table
from .base import Param, Step, StepContext, StepResult, register
from .encode import class_labels, class_name
from .outliers import fmt_count, fmt_share, plural

# Oversampling refuses to add more rows than this.
MAX_ADDED_ROWS = 5_000_000


def classification_target(table: Table, ctx: StepContext, what: str) -> str:
    """The target column for a step that needs classes; raises a helpful DataError."""
    target = ctx.target
    if not target:
        raise DataError(
            f"{what} needs a target. Choose the target column under 'Target & split' first."
        )
    if target not in table.kinds:
        raise DataError(f"The target column '{target}' does not exist (any more).")
    if ctx.task == "regression":
        raise DataError(f"{what} only works for classification; '{target}' is a regression target.")
    return target


@register
class BalanceClassesStep(Step):
    type = "balance_classes"
    label = "Balance classes"
    group = "target"
    description = (
        "Even out the class counts of the training rows by repeating rows of rare classes or "
        "dropping rows of common ones. Validation and test rows stay as they are."
    )
    training_only = True
    params = (
        Param(
            "method",
            "select",
            "Method",
            default="oversample",
            options=(
                ("oversample", "Oversample (repeat rows of smaller classes)"),
                ("undersample", "Undersample (drop rows of larger classes)"),
            ),
            help=(
                "Oversampling draws random copies of training rows until every class has as "
                "many rows as the largest one. Undersampling keeps a random subset of every "
                "class as large as the smallest one. Both are seeded with the split seed."
            ),
        ),
    )

    def run(self, table: Table, params: dict[str, Any], ctx: StepContext) -> StepResult:
        target = classification_target(table, ctx, "Balancing")
        y = table.df[target]
        train = table.train_mask()
        labelled = train & y.notna().to_numpy()
        classes = class_labels(y[labelled])
        if len(classes) < 2:
            raise DataError(f"The training rows have only one class of '{target}'.")
        positions = {c: np.flatnonzero(labelled & (y == c).to_numpy()) for c in classes}
        counts = {c: len(p) for c, p in positions.items()}
        rng = np.random.default_rng(ctx.seed)
        warnings = []
        unlabelled = int(train.sum() - labelled.sum())
        if unlabelled:
            warnings.append(
                f"Training rows without a target value ({fmt_count(unlabelled)}) were left as "
                "they are."
            )
        if len(set(counts.values())) == 1:
            size = next(iter(counts.values()))
            summary = (
                f"The classes are already balanced ({plural(size, 'training row')} each); "
                "nothing changed."
            )
            return StepResult(table, summary, warnings=warnings)

        if params["method"] == "oversample":
            size = max(counts.values())
            added = sum(size - n for n in counts.values())
            if added > MAX_ADDED_ROWS:
                raise DataError(
                    f"Oversampling would add {fmt_count(added)} rows. Undersample instead, or "
                    "merge small classes first."
                )
            extra = [rng.choice(p, size - len(p), replace=True) for p in positions.values()]
            rows = np.concatenate([np.arange(table.n_rows), *extra])
            changed = int(rows.size - table.n_rows)
            summary = (
                f"Oversampled the training rows to {fmt_count(size)} per class: added "
                f"{plural(changed, 'copy', 'copies')} of rows of "
                f"{plural(sum(n < size for n in counts.values()), 'class', 'classes')}."
            )
        else:
            size = min(counts.values())
            keep = np.ones(table.n_rows, dtype=bool)
            for p in positions.values():
                keep[p] = False
                keep[rng.choice(p, size, replace=False)] = True
            rows = np.flatnonzero(keep)
            changed = int(table.n_rows - rows.size)
            n_train = int(train.sum())
            summary = (
                f"Undersampled the training rows to {fmt_count(size)} per class: removed "
                f"{plural(changed, 'row')} ({fmt_share(changed, n_train)} of the training rows)."
            )
            if changed > n_train / 2:
                warnings.append(
                    "More than half of the training rows were removed; oversampling keeps "
                    "all of them."
                )
        details = [
            {
                "column": target,
                "text": f"{class_name(c)}: {fmt_count(counts[c])} → {fmt_count(size)} rows",
            }
            for c in classes[:50]
        ]
        return StepResult(table.take(rows), summary, details, None, warnings)

    def to_pandas(
        self, params: dict[str, Any], fitted: dict[str, Any] | None, ctx: StepContext
    ) -> list[str]:
        how = "oversampled" if params.get("method") != "undersample" else "undersampled"
        return [f"# The training rows were {how}; new data is not changed."]


def _label_key(value: Any) -> str:
    """The item of a row as the label set names it (labeling.py: ``_cell_key``)."""
    if isinstance(value, float) and value.is_integer():
        return str(int(value)) if abs(value) < 1e15 else repr(value)
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


# Labels of a yes/no target column (a boolean column of the table).
BOOLEAN_WORDS = {
    "true": True,
    "false": False,
    "yes": True,
    "no": False,
    "ja": True,
    "nein": False,
    "1": True,
    "0": False,
}


@register
class ApplyLabelsStep(Step):
    type = "apply_labels"
    label = "Apply labels"
    group = "target"
    description = (
        "Write the target values labeled in the step Data (Label rows) into the target column, "
        "before the rows are split. Rows still without a value stay open. Suggestions only go "
        "into training rows, never into validation or test rows."
    )
    # The labels describe the training rows; new rows to predict are not changed.
    training_only = True
    pre_split = True
    params = (
        Param("label_set", "int", "Label set", default=None, min=1),
        Param(
            "use",
            "select",
            "Use",
            default="confirmed",
            options=(
                ("confirmed", "Confirmed labels only"),
                ("suggestions", "Also suggestions from a confidence on"),
            ),
            help=(
                "Suggestions (of a model, a rule or an assistant) are only used for training "
                "rows: validation and test rows hold confirmed values only."
            ),
        ),
        Param(
            "min_confidence",
            "number",
            "From a confidence of",
            default=0.95,
            min=0.5,
            max=1.0,
            step=0.01,
            visible_if={"param": "use", "values": ["suggestions"]},
        ),
    )

    def clean(self, table: Table, ctx: StepContext) -> dict[str, Any]:
        params = super().clean(table, ctx)
        if params["label_set"] is None:
            raise DataError("Label set: choose the labels to apply (Data → Label rows).")
        return params

    def run(self, table: Table, params: dict[str, Any], ctx: StepContext) -> StepResult:
        import pandas as pd

        if ctx.load_labels is None:
            raise DataError("Labels are not available here.")
        data = ctx.load_labels(int(params["label_set"]))
        if data is None:
            raise DataError("These labels do not exist (any more). Remove this step.")
        target = data["target"]
        key_column = data.get("key_column") or ""
        if key_column and key_column not in table.kinds:
            raise DataError(
                f"The key column '{key_column}' of the labels does not exist (any more)."
            )
        threshold = float(params["min_confidence"]) if params["use"] == "suggestions" else None
        values: dict[str, str] = {}
        suggested: set[str] = set()
        skipped_low = 0
        for item, value, state, confidence in data["labels"]:
            if value is None:
                continue
            if state == "confirmed":
                values[item] = value
            elif state == "suggested" and threshold is not None:
                if confidence is not None and confidence >= threshold:
                    values[item] = value
                    suggested.add(item)
                else:
                    skipped_low += 1
        if key_column:
            keys = [_label_key(v) for v in table.df[key_column].tolist()]
        else:
            keys = [str(i) for i in range(table.n_rows)]
        task = data.get("task") or "classification"
        if target in table.kinds:
            column = table.df[target].copy()
            kind = table.kinds[target]
        else:
            column = pd.Series([None] * table.n_rows, dtype=object)
            kind = "numeric" if task == "regression" else "categorical"
        numeric = kind in ("numeric", "boolean")
        written = from_suggestions = 0
        pinned = np.zeros(table.n_rows, dtype=bool)
        non_binary = False
        new_values = column.astype(object).where(column.notna(), None).tolist()
        for row, key in enumerate(keys):
            value = values.get(key)
            if value is None:
                continue
            if kind == "boolean" and value.strip().lower() in BOOLEAN_WORDS:
                new_values[row] = BOOLEAN_WORDS[value.strip().lower()]
            elif numeric:
                try:
                    number = float(value)
                except ValueError:
                    raise DataError(
                        f"The label '{value}' of row {key} is not a number, but '{target}' is "
                        "a number column."
                    ) from None
                non_binary = non_binary or number not in (0, 1)
                new_values[row] = (
                    (number >= 0.5) if kind == "boolean" and number in (0, 1) else number
                )
            else:
                new_values[row] = value
            written += 1
            if key in suggested:
                pinned[row] = True
                from_suggestions += 1
        if kind == "boolean" and non_binary:
            kind = "numeric"  # a label that is a number other than 0 or 1
        out = table.with_column(target, pd.Series(new_values, dtype=object), kind)
        if from_suggestions:
            out = out.with_pinned(pinned)
        still_open = int(out.df[target].isna().sum())
        confirmed = written - from_suggestions
        if from_suggestions:
            summary = (
                f"Set {fmt_count(written)} target values: {fmt_count(confirmed)} confirmed, "
                f"{fmt_count(from_suggestions)} suggestions from "
                f"{float(params['min_confidence']):.0%} on (training rows only). "
                f"{plural(still_open, 'row')} still without a target value."
            )
        else:
            summary = (
                f"Set {plural(written, 'confirmed target value')}. "
                f"{plural(still_open, 'row')} still without a target value."
            )
        warnings = []
        if not written:
            warnings.append("No labels were applied: label rows in Data → Without target value.")
        fitted = {
            "written": written,
            "confirmed": confirmed,
            "suggested": from_suggestions,
            "open": still_open,
            "version": data.get("version"),
        }
        return StepResult(out, summary, fitted=fitted, warnings=warnings)

    def to_pandas(
        self, params: dict[str, Any], fitted: dict[str, Any] | None, ctx: StepContext
    ) -> list[str]:
        return [
            "# The labeled target values only describe the training data; download them as "
            "CSV from the label set."
        ]
