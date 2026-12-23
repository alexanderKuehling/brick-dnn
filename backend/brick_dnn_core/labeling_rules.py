"""Rules for table rows (labeling concept 4, L9): weak supervision without compute.

A rule says "if these conditions hold, the target is this value", e.g. ``plan == "free"`` and
``days_since_login > 90`` → ``churned``. Rules are kept with the label set in their order; the
first one that matches a row decides its suggestion (source "rule", origin the rule's name).
They never touch confirmed labels. Before applying them the user sees, per rule, how many rows
it matches, how often it agrees with the confirmed labels, and the rows on which rules
contradict each other. No "label model" learns to weigh them (as Snorkel would): the order is
the user's.
"""

from __future__ import annotations

import math
import re
from typing import Any

import numpy as np
import pandas as pd
from django.utils.translation import gettext

from .models import Label, LabelSet

OPS = ("==", "!=", ">", ">=", "<", "<=", "contains", "empty", "not_empty", "in")
MAX_RULES = 50
MAX_CONDITIONS = 10
MAX_TEXT = 200


class RuleError(ValueError):
    """A rule that cannot be used; the message is for the user."""


def clean_rules(label_set: LabelSet, value: Any) -> list[dict[str, Any]]:
    """Validate ``[{"name"?, "value", "conditions": [{"column", "op", "value"?}], "enabled"?}]``
    against the columns of the table."""
    from .labeling import class_text, table_of

    if label_set.kind != "table":
        raise RuleError(gettext("Rules are for the rows of a table."))
    if not isinstance(value, list):
        raise RuleError(gettext("The rules must be a list."))
    if len(value) > MAX_RULES:
        raise RuleError(gettext("At most %(max_rules)s rules.") % {"max_rules": MAX_RULES})
    columns = table_of(label_set).kinds
    rules = []
    for number, rule in enumerate(value, start=1):
        if not isinstance(rule, dict):
            raise RuleError(gettext("Rule %(number)s: expected an object.") % {"number": number})
        target = class_text(
            rule.get("value"), gettext("Rule %(number)s: the value") % {"number": number}
        )
        conditions = rule.get("conditions")
        if not isinstance(conditions, list) or not conditions:
            raise RuleError(
                gettext("Rule %(number)s: add at least one condition.") % {"number": number}
            )
        if len(conditions) > MAX_CONDITIONS:
            raise RuleError(
                gettext("Rule %(number)s: at most %(max_conditions)s conditions.")
                % {"number": number, "max_conditions": MAX_CONDITIONS}
            )
        cleaned = []
        for condition in conditions:
            if not isinstance(condition, dict) or condition.get("column") not in columns:
                raise RuleError(
                    gettext("Rule %(number)s: choose a column of the table.") % {"number": number}
                )
            op = condition.get("op")
            if op not in OPS:
                raise RuleError(
                    gettext("Rule %(number)s: the operator must be one of %(join)s.")
                    % {"number": number, "join": ", ".join(OPS)}
                )
            operand = condition.get("value")
            if op in ("empty", "not_empty"):
                operand = None
            elif op == "in":
                if not isinstance(operand, list) or not operand:
                    raise RuleError(
                        gettext("Rule %(number)s: 'in' needs a list of values.")
                        % {"number": number}
                    )
                operand = [str(v)[:MAX_TEXT] for v in operand][:100]
            elif op in (">", ">=", "<", "<="):
                try:
                    operand = float(str(operand).replace(",", "."))
                except ValueError:
                    raise RuleError(
                        gettext("Rule %(number)s: %(op)s needs a number.")
                        % {"number": number, "op": op}
                    ) from None
                if not math.isfinite(operand):
                    raise RuleError(
                        gettext("Rule %(number)s: %(op)s needs a finite number.")
                        % {"number": number, "op": op}
                    )
            else:
                if operand is None or isinstance(operand, (dict, list)):
                    raise RuleError(
                        gettext("Rule %(number)s: give a value to compare with.")
                        % {"number": number}
                    )
                operand = str(operand)[:MAX_TEXT]
            cleaned.append({"column": condition["column"], "op": op, "value": operand})
        name = rule.get("name") if isinstance(rule.get("name"), str) else ""
        rules.append(
            {
                "id": str(rule.get("id") or f"r{number}")[:20],
                "name": (name.strip() or f"Rule {number}")[:80],
                "value": target,
                "conditions": cleaned,
                "enabled": rule.get("enabled", True) is not False,
            }
        )
    return rules


def _text(series: pd.Series) -> pd.Series:
    def one(value: Any) -> str:
        if value is None or (isinstance(value, float) and not math.isfinite(value)):
            return ""
        if isinstance(value, float) and value.is_integer():
            return str(int(value))
        return str(value)

    return series.map(one)


def _mask(frame: pd.DataFrame, condition: dict[str, Any]) -> np.ndarray:
    series = frame[condition["column"]]
    op, operand = condition["op"], condition["value"]
    if op == "empty":
        return series.isna().to_numpy()
    if op == "not_empty":
        return series.notna().to_numpy()
    if op in (">", ">=", "<", "<="):
        numbers = pd.to_numeric(series, errors="coerce").to_numpy(dtype=float)
        with np.errstate(invalid="ignore"):
            return {
                ">": numbers > operand,
                ">=": numbers >= operand,
                "<": numbers < operand,
                "<=": numbers <= operand,
            }[op] & np.isfinite(numbers)
    text = _text(series)
    if op == "contains":
        return text.str.contains(re.escape(operand), case=False, regex=True).to_numpy()
    if op == "in":
        return text.isin(operand).to_numpy()
    numbers = pd.to_numeric(pd.Series([operand]), errors="coerce").iloc[0]
    if pd.notna(numbers) and series.dtype.kind in "fiub":
        equal = pd.to_numeric(series, errors="coerce").to_numpy(dtype=float) == float(numbers)
    else:
        equal = (text == operand).to_numpy()
    return equal if op == "==" else ~equal


def evaluate(label_set: LabelSet, rules: list[dict[str, Any]]) -> dict[str, Any]:
    """Per rule: rows it matches, how often it agrees with confirmed labels and the target
    values of the table; rows on which
    enabled rules disagree; the suggestion each open row would get."""
    from .labeling import _cell_key, _given_items, _row_keys, table_of

    table = table_of(label_set)
    keys = _row_keys(table, label_set.key_column)
    frame = table.df
    confirmed = dict(
        Label.objects.filter(label_set=label_set, state="confirmed").values_list("item", "value")
    )
    # Rows that need no suggestion: confirmed, skipped, or with a target value of their own.
    decided = set(confirmed) | _given_items(label_set)
    decided |= set(
        Label.objects.filter(label_set=label_set, state="skipped").values_list("item", flat=True)
    )
    # What a rule is checked against: confirmed labels, and the target values the table has.
    truth = dict(confirmed)
    if label_set.target in table.kinds:
        for key, cell in zip(keys, frame[label_set.target].tolist(), strict=True):
            if (
                key not in truth
                and cell is not None
                and not (isinstance(cell, float) and math.isnan(cell))
            ):
                # Labels of yes/no columns are written "true" and "false".
                truth[key] = (
                    ("true" if cell else "false")
                    if isinstance(cell, (bool, np.bool_))
                    or table.kinds[label_set.target] == "boolean"
                    else _cell_key(cell)
                )
    known = np.asarray([key in truth for key in keys])
    known_values = np.asarray([truth.get(key, "") for key in keys], dtype=object)
    report = []
    votes: list[tuple[np.ndarray, str, str]] = []
    for rule in rules:
        mask = np.ones(len(frame), dtype=bool)
        for condition in rule["conditions"]:
            mask &= _mask(frame, condition)
        checked = mask & known
        agree = int((known_values[checked] == rule["value"]).sum())
        report.append(
            {
                "id": rule["id"],
                "name": rule["name"],
                "matches": int(mask.sum()),
                "checked": int(checked.sum()),
                "agrees": agree,
                "accuracy": round(agree / int(checked.sum()), 3) if checked.any() else None,
            }
        )
        if rule["enabled"]:
            votes.append((mask, rule["value"], rule["name"]))
    suggestions: dict[str, tuple[str, str]] = {}
    contradictions = 0
    examples = []
    if votes:
        # With numpy, not row by row: which rules match a row, the first of them, and how
        # many different values the matching rules give.
        matches = np.vstack([mask for mask, _, _ in votes])
        any_match = matches.any(axis=0)
        first = matches.argmax(axis=0)
        values = [value for _, value, _ in votes]
        distinct = np.zeros(len(frame), dtype=np.int32)
        for value in dict.fromkeys(values):
            rows = [i for i, v in enumerate(values) if v == value]
            distinct += matches[rows].any(axis=0)
        disagree = np.flatnonzero(distinct > 1)
        contradictions = int(disagree.size)
        for index in disagree[:20]:
            examples.append(
                {
                    "item": keys[index],
                    "rules": [votes[r][2] for r in np.flatnonzero(matches[:, index])],
                }
            )
        for index in np.flatnonzero(any_match):
            key = keys[index]
            if key not in decided:
                _, value, name = votes[int(first[index])]
                suggestions[key] = (value, name)
    return {
        "rules": report,
        "covered": len(suggestions),
        "contradictions": contradictions,
        "contradiction_examples": examples,
        "suggestions": suggestions,
    }


def apply(label_set: LabelSet, rules: list[dict[str, Any]], user) -> dict[str, Any]:
    """Write the rules' suggestions (first matching rule wins) for rows without a confirmed
    label; old rule suggestions are replaced, other suggestions too."""
    from django.db import transaction
    from django.utils import timezone

    from .labeling import adds_classes, changed, clean_classes, counts

    now = timezone.now()
    result = evaluate(label_set, rules)
    suggestions = result.pop("suggestions")
    with transaction.atomic():
        if label_set.task != "regression":
            names = [c["name"] for c in label_set.classes]
            new = sorted({v for v, _ in suggestions.values()} - set(names))
            if new and not adds_classes(label_set, user):
                raise RuleError(
                    gettext(
                        "“%(new)s” is no class of this label set. Only the owner of the label set adds classes."
                    )
                    % {"new": new[0]}
                )
            if new:
                label_set.classes = clean_classes([*names, *new], "table", label_set.classes)
                label_set.save(update_fields=["classes"])
        Label.objects.filter(label_set=label_set, state="suggested", source="rule").exclude(
            item__in=list(suggestions)
        ).delete()
        existing = {
            label.item: label
            for label in Label.objects.select_for_update().filter(
                label_set=label_set, item__in=list(suggestions)
            )
        }
        created: list[Label] = []
        updated: list[Label] = []
        for item, (value, name) in suggestions.items():
            label = existing.get(item)
            if label is not None and label.state in ("confirmed", "skipped"):
                continue
            fields = {
                "value": value,
                "state": "suggested",
                "source": "rule",
                "confidence": None,
                "margin": None,
                "run": None,
                "origin": name[:120],
                "note": "",
                "updated_by": user,
            }
            if label is None:
                created.append(Label(label_set=label_set, item=item, **fields))
            else:
                for key, field_value in fields.items():
                    setattr(label, key, field_value)
                label.updated_at = now  # bulk_update leaves auto_now alone
                updated.append(label)
        Label.objects.bulk_create(created, batch_size=2000)
        Label.objects.bulk_update(updated, [*_FIELDS, "updated_at"], batch_size=2000)
        written = len(created) + len(updated)
        changed(label_set)
    return {**result, "suggested": written, "counts": counts(label_set)}


_FIELDS = (
    "value",
    "state",
    "source",
    "confidence",
    "margin",
    "run",
    "origin",
    "note",
    "updated_by",
)
