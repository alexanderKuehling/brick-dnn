"""The models of a quick training (quick_training.py): which ones are tried, how they are
ranked and the short report about them.

The settings are a fixed list, strongest and most different first: a call that asks for three
boosting models gets three libraries, one that asks for eight also gets other settings of them.
"""

from __future__ import annotations

import json
import math
import re
from typing import Any

from brickdnn.training.classical_tuning import MIN_ROWS_PER_FOLD, trial_graph

from . import training_service as training

MAX_NETWORKS = 6
MAX_BOOSTING = 12

# (hidden layers, dropout, learning rate, schedule)
NETWORKS: tuple[tuple[tuple[int, ...], float, float, str], ...] = (
    ((128, 64), 0.1, 2e-3, "cosine"),
    ((256, 128, 64), 0.2, 2e-3, "one_cycle"),
    ((64, 32), 0.0, 3e-3, "step"),
    ((512, 256), 0.3, 1e-3, "cosine"),
    ((128, 128, 128), 0.1, 3e-3, "one_cycle"),
    ((32,), 0.0, 5e-3, "constant"),
)
EPOCHS = 60
PATIENCE = 12

# (library, its settings, how the report names them)
BOOSTING: tuple[tuple[str, dict[str, Any]], ...] = (
    ("catboost", {"learning_rate": 0.05, "depth": 6}),
    ("lightgbm", {"learning_rate": 0.03, "num_leaves": 31}),
    ("xgboost", {"learning_rate": 0.03, "max_depth": 6}),
    ("catboost", {"learning_rate": 0.05, "depth": 8}),
    ("lightgbm", {"learning_rate": 0.02, "num_leaves": 63}),
    ("xgboost", {"learning_rate": 0.05, "max_depth": 4}),
    ("hist", {"learning_rate": 0.05, "max_leaf_nodes": 31}),
    ("xgboost", {"learning_rate": 0.02, "max_depth": 8}),
    ("lightgbm", {"learning_rate": 0.05, "num_leaves": 15}),
    ("catboost", {"learning_rate": 0.03, "depth": 4}),
    ("hist", {"learning_rate": 0.03, "max_leaf_nodes": 63}),
    ("lightgbm", {"learning_rate": 0.01, "num_leaves": 127}),
)
LIBRARIES: dict[str, dict[str, Any]] = {
    "catboost": {
        "label": "CatBoost",
        "type": "CatBoost",
        "params": {"iterations": 3000, "early_stopping_rounds": 80, "random_state": 0},
    },
    "lightgbm": {
        "label": "LightGBM",
        "type": "LGBM",
        "params": {
            "n_estimators": 3000,
            "min_child_samples": 20,
            "subsample": 0.8,
            "colsample_bytree": 0.7,
            "early_stopping_rounds": 80,
            "random_state": 0,
        },
    },
    "xgboost": {
        "label": "XGBoost",
        "type": "XGB",
        "params": {
            "n_estimators": 3000,
            "subsample": 0.8,
            "colsample_bytree": 0.7,
            "early_stopping_rounds": 80,
            "random_state": 0,
        },
    },
    "hist": {
        "label": "HistGradientBoosting",
        "type": "HistGradientBoosting",
        "params": {"max_iter": 1000, "early_stopping": True, "random_state": 0},
    },
}
# The cross-check of the best model: as many folds as CHECK_CPU_SECONDS allow, or none; it comes
# out of the compute budget of the user. With ENOUGH_ROWS validation rows their metrics are
# exact enough.
CHECK_FOLDS = (5, 3)
CHECK_CPU_SECONDS = 150
ENOUGH_ROWS = 5_000
# The settings that fit as many trees as the validation rows asked for (None: that number).
FIXED_TREES: dict[str, dict[str, Any]] = {
    "catboost": {"iterations": None, "early_stopping_rounds": 0},
    "lightgbm": {"n_estimators": None, "early_stopping_rounds": 0},
    "xgboost": {"n_estimators": None, "early_stopping_rounds": 0},
    "hist": {"max_iter": None, "early_stopping": "off"},
}
SHORT = {
    "learning_rate": "lr",
    "num_leaves": "leaves",
    "max_leaf_nodes": "leaves",
    "max_depth": "depth",
}


def _settings(values: dict[str, Any]) -> str:
    return ", ".join(
        f"{SHORT.get(k, k)} {v:.3g}" if isinstance(v, float) else f"{SHORT.get(k, k)} {v}"
        for k, v in values.items()
    )


def _chain(nodes: list[dict[str, Any]]) -> dict[str, Any]:
    for i, node in enumerate(nodes):
        node["position"] = {"x": 280 * (i % 4), "y": 230 * (i // 4)}
    edges = [
        {"id": f"e-{a['id']}-{b['id']}", "source": a["id"], "target": b["id"]}
        for a, b in zip(nodes, nodes[1:], strict=False)
    ]
    return {"version": 1, "nodes": nodes, "edges": edges}


def _network(index: int, info: Any) -> dict[str, Any]:
    hidden, dropout, rate, schedule = NETWORKS[index]
    nodes: list[dict[str, Any]] = [
        {"id": "features", "type": "Input", "params": {"shape": [info.features]}}
    ]
    for i, size in enumerate(hidden, 1):
        nodes.append({"id": f"fc{i}", "type": "Linear", "params": {"out_features": size}})
        nodes.append({"id": f"relu{i}", "type": "Activation", "params": {"function": "relu"}})
        if dropout:
            nodes.append({"id": f"drop{i}", "type": "Dropout", "params": {"p": dropout}})
    nodes.append(
        {"id": "out", "type": "Linear", "params": {"out_features": len(info.classes) or 1}}
    )
    size = "-".join(map(str, hidden))
    return {
        "kind": "network",
        "name": f"Neural network {size}",
        "settings": f"lr {rate:g}, {schedule.replace('_', ' ')}, dropout {dropout:g}",
        "graph": _chain(nodes),
        "config": {
            "epochs": EPOCHS,
            "patience": PATIENCE,
            "batch_size": 64 if info.rows < 20_000 else 256,
            "learning_rate": rate,
            "lr_schedule": schedule,
            "optimizer": "adamw",
            "weight_decay": 1e-4,
            "seed": 42,
        },
    }


def _boosting(index: int, info: Any) -> dict[str, Any]:
    key, values = BOOSTING[index]
    library = LIBRARIES[key]
    suffix = "Classifier" if info.task == "classification" else "Regressor"
    return {
        "kind": "boosting",
        "name": f"{library['label']} ({_settings(values)})",
        "settings": "",
        "family": key,
        "graph": _chain(
            [
                {"id": "features", "type": "Input", "params": {"shape": [info.features]}},
                {
                    "id": "model",
                    "type": f"{library['type']}{suffix}",
                    "params": {**library["params"], **values},
                },
            ]
        ),
        "config": {"seed": 42},
    }


def _installed(key: str) -> bool:
    return key == "hist" or training._library_version(key) is not None


def first_items(networks: int, boosting: int, info: Any) -> list[dict[str, Any]]:
    """The first trainings: ``networks`` neural networks and ``boosting`` boosting models."""
    known = [i for i, (key, _) in enumerate(BOOSTING) if _installed(key)]
    return [_network(i, info) for i in range(networks)] + [
        _boosting(i, info) for i in known[:boosting]
    ]


def search_item(best: dict[str, Any], trials: int, task: str, binary: bool) -> dict[str, Any]:
    """A hyperparameter search of the best model so far, ranked like the models are."""
    return {
        "kind": best["kind"],
        "name": f"{best['name'].split(' (')[0]} tuned",
        "settings": f"{trials} trials",
        "family": best.get("family"),
        "graph": best["graph"],
        "config": best["config"],
        "tuning": {"method": "random", "trials": trials, "metric": _search_metric(task, binary)},
    }


def _search_metric(task: str, binary: bool) -> str:
    return "rmse" if task == "regression" else "roc_auc" if binary else "macro_f1"


def check_item(ranked: list[dict[str, Any]], split: list[int], state: dict[str, Any]) -> Any:
    """The best boosting model once more, by cross-validation with its settings fixed: every
    training row is predicted by a model that did not see it. The validation rows are few and
    have chosen the model, so their metrics alone are a little too good. Nothing if a neural
    network is the best single model, if there are validation rows enough, or if it takes too
    long."""
    single = next((item for item in ranked if item["kind"] != "ensemble"), None)
    if single is None or not single.get("trees") or single.get("family") not in LIBRARIES:
        return None
    if split[1] >= ENOUGH_ROWS or split[0] < CHECK_FOLDS[0] * MIN_ROWS_PER_FOLD:
        return None
    # Every fold is a training on the rest: five folds are four times all rows, three are two.
    fit = single.get("fit_cpu", 0)
    folds = next((k for k in CHECK_FOLDS if fit * (k - 1) <= CHECK_CPU_SECONDS), None)
    if folds is None:
        return None
    values = {**single.get("tuned_values", {}), **FIXED_TREES[single["family"]]}
    values = {key: single["trees"] if value is None else value for key, value in values.items()}
    graph = trial_graph(single["graph"], "model", values)
    rate = next(n for n in graph["nodes"] if n["id"] == "model")["params"]["learning_rate"]
    return {
        "kind": "check",
        "name": "Cross-check",
        "settings": "",
        "of": _named(single)[0],
        "folds": folds,
        "graph": graph,
        "config": single["config"],
        "tuning": {
            "method": "grid",
            "trials": 1,
            "metric": _search_metric(state["task"], state["binary"]),
            "space": {"learning_rate": [rate]},
            "cv_folds": folds,
        },
    }


def cross_checked(state: dict[str, Any] | None) -> dict[str, Any] | None:
    """The metrics of a finished cross-check: accuracy and ROC AUC or macro F1, or RMSE."""
    trial = next(
        (t for t in (state or {}).get("trials") or [] if t.get("status") == "completed"), None
    )
    if trial is None or trial.get("score") is None:
        return None
    return {"score": trial["score"], "accuracy": trial["val_accuracy"], "r2": trial["val_r2"]}


def ensemble_members(ranked: list[dict[str, Any]], most: int) -> list[dict[str, Any]]:
    """The best model of every kind first (different models make different mistakes), then
    the next best; networks that are far behind the best model would only drag it down."""
    singles = [item for item in ranked if item["kind"] != "ensemble"]
    chosen: list[dict[str, Any]] = []
    for item in singles:
        if all(_kind(item) != _kind(other) for other in chosen):
            chosen.append(item)
    chosen += [item for item in singles if item not in chosen]
    return chosen[:most]


def _kind(item: dict[str, Any]) -> str:
    return item.get("family") or item["kind"]


# --------------------------------------------------------------------------- #
# Metrics
# --------------------------------------------------------------------------- #


def metrics_of(state: dict[str, Any] | None) -> dict[str, Any] | None:
    """The validation metrics of a finished run; ``rank``: higher is better."""
    evaluation = (state or {}).get("evaluation") or {}
    val = evaluation.get("val") or {}
    if evaluation.get("task") == "regression":
        if val.get("rmse") is None:
            return None
        return {"rank": -val["rmse"], **{key: val.get(key) for key in ("rmse", "mae", "r2")}}
    if val.get("accuracy") is None:
        return None
    found = {key: val.get(key) for key in ("accuracy", "macro_f1")}
    best = (evaluation.get("binary") or {}).get("best_f1") or {}
    auc = (val.get("threshold_curve") or {}).get("roc_auc")
    if auc is None:
        return {"rank": val["macro_f1"], **found}
    return {
        "rank": auc,
        "roc_auc": auc,
        "best_f1": best.get("f1"),
        "best_f1_threshold": best.get("threshold"),
        "precision": best.get("precision"),
        "recall": best.get("recall"),
        **found,
    }


def found_settings(state: dict[str, Any]) -> dict[str, Any]:
    """What only the finished run knows: the settings a search found and the trees kept."""
    found: dict[str, Any] = {}
    best = next(
        (t for t in state.get("trials") or [] if t.get("trial") == state.get("best_trial")), None
    )
    if best is not None:
        found["tuned"] = _settings(best.get("params") or {})
        found["tuned_values"] = best.get("params") or {}
    trees = (state.get("classical") or {}).get("iterations")
    if isinstance(trees, int):
        found["trees"] = trees
    return found


def fit_cpu(cpu_seconds: float, state: dict[str, Any]) -> float:
    """The CPU seconds of fitting a finished model once: of a search, the part of its best
    trial."""
    spent = {t.get("trial"): t.get("seconds") or 0 for t in state.get("trials") or []}
    total = sum(spent.values())
    return cpu_seconds * spent.get(state.get("best_trial"), 0) / total if total else cpu_seconds


def important_columns(answer: dict[str, Any], columns: list[str], most: int) -> list[str]:
    """The source columns by permutation importance: the features made from one column
    (``Contract=One year``) count together."""
    totals: dict[str, float] = {}
    for feature in answer.get("features") or []:
        name, value = str(feature.get("name")), feature.get("mean")
        if not isinstance(value, (int, float)):
            continue
        origin = name
        for column in columns:
            if name.startswith((f"{column}=", f"{column}_missing")):
                origin = column
        totals[origin] = totals.get(origin, 0.0) + max(0.0, float(value))
    ranked = sorted(totals, key=lambda name: totals[name], reverse=True)
    return [name for name in ranked if totals[name] > 0][:most]


# --------------------------------------------------------------------------- #
# The report
# --------------------------------------------------------------------------- #


def _value(value: Any, digits: int) -> str:
    if value is None:
        return "–"
    return f"{value:.{digits}f}"


def _digits(items: list[dict[str, Any]]) -> int:
    """Decimals that tell values of this size apart: 41440 or 0.1234."""
    size = max((abs(item["metrics"].get("rmse") or 0) for item in items), default=0)
    return 0 if size >= 1000 else 2 if size >= 10 else 4


def _named(item: dict[str, Any]) -> tuple[str, str]:
    """Name and settings in two columns: ``CatBoost (lr 0.05, depth 6)``."""
    name, _, inside = item["name"].partition(" (")
    settings = item["settings"]
    if item.get("tuned"):
        settings = f"{item['tuned']} ({settings})"
    return name, settings or inside.removesuffix(")")


def _chosen(state: dict[str, Any], ranked: list[dict[str, Any]], digits: int) -> list[str]:
    """The choice and why, in the words a report needs."""
    best = ranked[0]
    key, label = ("rmse", "RMSE") if state["task"] == "regression" else ("macro_f1", "macro F1")
    if state["binary"]:
        key, label, digits = "roc_auc", "ROC AUC", 4
    elif key == "macro_f1":
        digits = 4
    name, settings = _named(best)
    if best["kind"] == "ensemble":
        settings = ""  # its members stand in the table
    elif best.get("trees"):
        settings += f", {best['trees']} trees"
    lines = [
        f"**Chosen: {name}**{f' ({settings})' if settings else ''}, the best validation {label}."
    ]
    singles = [item for item in ranked if item["kind"] != "ensemble"]
    combined = next((item for item in ranked if item["kind"] == "ensemble"), None)
    if combined is not None and singles:
        verdict = "is better" if combined is best else "is not better"
        lines.append(
            f"The ensemble {verdict} than the best single model ({_named(singles[0])[0]}, "
            f"{_value(singles[0]['metrics'].get(key), digits)})."
        )
    metrics = best["metrics"]
    if state.get("threshold") is not None:
        text = f"**Threshold: {state['threshold']:.4f}**"
        best_f1 = metrics.get("best_f1_threshold")
        if best_f1 is not None and math.isclose(state["threshold"], best_f1, abs_tol=1e-4):
            text += (
                f", the best F1 on validation: F1 {_value(metrics['best_f1'], 3)}, precision "
                f"{_value(metrics['precision'], 3)}, recall {_value(metrics['recall'], 3)}"
            )
        lines.append(text + ".")
    if state.get("important"):
        lines.append(f"**Most important columns:** {', '.join(state['important'])}.")
    chose = "The validation rows also chose the model"
    if state.get("threshold") is not None:
        chose += " and the threshold"
    check = next((i for i in state["items"] if i["kind"] == "check" and i.get("checked")), None)
    if check is None:
        lines.append(f"{chose}: expect slightly worse results on new data.")
    else:
        lines.append(f"{chose}. {_cross_check(check, state, label, digits)}")
    return lines


def _cross_check(item: dict[str, Any], state: dict[str, Any], label: str, digits: int) -> str:
    found = item["checked"]
    text = f"{label} {_value(found['score'], digits)}"
    if state["task"] == "regression":
        text += f", R² {_value(found['r2'], 4)}"
    else:
        text += f", accuracy {_value(found['accuracy'], 4)}"
        text += " at 0.5" if state["binary"] else ""
    return (
        f"**Cross-check, the safer figure: {text}** ({item['of']} with fixed settings, "
        f"{item['folds']} folds of the {state['split'][0]:,} training rows)."
    )


def report(job: Any, ranked: list[dict[str, Any]]) -> str:
    """The report.md of the project: everything about it a reader needs, and no more."""
    state, options = job.state, job.options
    split = state.get("split") or [0, 0]
    data = (
        f"{state['rows']:,} rows: {split[0]:,} to train, {split[1]:,} to validate (same split for "
        "all models)."
    )
    prepared = list(state["notes"])
    if options["features"]:
        made = ", ".join(f"{f['name']} = {_tight(f['expression'])}" for f in options["features"])
        prepared.append(f"new columns {made}")
    if options["ignore"]:
        prepared.append(f"left out {', '.join(options['ignore'])}")
    if prepared:
        data += f" Prepared: {'; '.join(prepared)}."
    digits = _digits(ranked)
    if state["task"] == "regression":
        columns = [("RMSE", "rmse", digits), ("MAE", "mae", digits), ("R²", "r2", 4)]
    elif state["binary"]:
        columns = [
            ("ROC AUC", "roc_auc", 4),
            ("F1*", "best_f1", 4),
            ("Accuracy", "accuracy", 4),
        ]
    else:
        columns = [("Macro F1", "macro_f1", 4), ("Accuracy", "accuracy", 4)]
    lines = [
        f"# Predicting {options['target']}",
        "",
        data,
        "",
        # Without spaces around the bars: shorter to read again, and word limits count bars.
        f"|Model|Settings|{'|'.join(label for label, _, _ in columns)}|",
        "|-" * (len(columns) + 2) + "|",
    ]
    for item in ranked:
        cells = [_value(item["metrics"].get(key), at) for _, key, at in columns]
        lines.append(f"|{'|'.join([*_named(item), *cells])}|")
    note = "Metrics on the validation rows."
    if state["binary"]:
        note += " \\*At the best threshold; accuracy at 0.5."
    lines += ["", note, ""]
    for item in state["items"]:
        if item.get("error"):
            what = "No cross-check" if item["kind"] == "check" else f"Not trained: {item['name']}"
            lines.append(f"{what}: {item['error']}")
    lines += _chosen(state, ranked, digits)
    if (state.get("checked") or {}).get("plain"):
        lines.append(f"**In plain numbers** (validation): {state['checked']['plain']}")
    lines.append("")
    if state.get("predicted"):
        lines.append(_predicted("predictions.csv", state["predicted"]))
    lines.append(_checked(state, options))
    lines.append(_again(state, options))
    return "\n".join(lines) + "\n"


def _tight(formula: str) -> str:
    """``(a + b) / c`` as ``(a+b)/c``: for a word limit, every operator between spaces is a word.
    Names in backticks may have spaces themselves."""
    parts = re.split(r"(`[^`]*`)", formula)
    return "".join(
        part if part.startswith("`") else re.sub(r" *([-+*/<>=]+) *", r"\1", part) for part in parts
    )


def _predicted(name: str, done: dict[str, Any]) -> str:
    text = f"{name}: {done['rows']:,} rows, columns {', '.join(done['columns'])}"
    if done.get("class_counts"):
        text += f" ({', '.join(f'{k}: {v:,}' for k, v in done['class_counts'].items())})"
    if done.get("failed"):
        text += f"; {done['failed']:,} rows without a prediction: {done['problems'][0]}"
    return text.removesuffix(".") + "."


def _checked(state: dict[str, Any], options: dict[str, Any]) -> str:
    """What validation.csv is for: without it, assistants train again for every question."""
    checked = state.get("checked")
    if not checked:
        return "validation.csv is empty: the validation rows could not be predicted."
    part = "" if checked["rows"] == checked["of"] else f"a random {checked['rows']:,} of "
    added = "`predicted`"
    if state["binary"]:
        added += " and `predicted_probability`"
    return (
        f"validation.csv: {part}the {checked['of']:,} validation rows (the same in every call) "
        f"with {added}, for questions about errors, costs or groups without training again."
    )


def _again(state: dict[str, Any], options: dict[str, Any]) -> str:
    """The call that applies this model to another file, ready to copy."""
    call = {"model": state["model"], "predict_file": "…"}
    for name in ("keep_columns", "prediction_column", "probability_column"):
        if options.get(name):
            call[name] = options[name]
    call.setdefault("prediction_column", options["target"])
    return (
        "This model on another file, without training: train_table "
        f"{json.dumps(call, ensure_ascii=False, separators=(',', ':'))}"
    )


def applied_report(options: dict[str, Any], run: Any, done: dict[str, Any]) -> str:
    """What is printed after a finished model predicted another file."""
    limit = options["threshold"]
    lines = [
        f"{options['predict_file']} predicted with the finished model “{run.name}” of "
        f"{run.created_at:%d %B %Y}. Nothing was trained: a row it has predicted before gets the "
        "same prediction again, no need to check"
        + ("." if limit is None else f"; the threshold {limit:g} holds for this file only."),
        _predicted("Result", done),
    ]
    return "\n".join(lines) + "\n"
