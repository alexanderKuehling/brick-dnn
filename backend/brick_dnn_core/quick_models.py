"""The models of a quick training (quick_training.py): which ones are tried, how they are
ranked and the short report about them.

The settings are a fixed list, strongest and most different first: a call that asks for three
boosting models gets three libraries, one that asks for eight also gets other settings of them.
"""

from __future__ import annotations

from typing import Any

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
SHORT = {
    "learning_rate": "lr",
    "num_leaves": "leaves",
    "max_leaf_nodes": "leaves",
    "max_depth": "depth",
}


def _settings(values: dict[str, Any]) -> str:
    return ", ".join(f"{SHORT.get(k, k)} {v:g}" for k, v in values.items())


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
    metric = "rmse" if task == "regression" else "roc_auc" if binary else "macro_f1"
    return {
        "kind": best["kind"],
        "name": f"{best['name'].split(' (')[0]} tuned",
        "settings": f"{trials} trials",
        "family": best.get("family"),
        "graph": best["graph"],
        "config": best["config"],
        "tuning": {"method": "random", "trials": trials, "metric": metric},
    }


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
        **found,
    }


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


def report(job: Any, ranked: list[dict[str, Any]]) -> str:
    """Markdown with everything a written report about the project needs, and no more."""
    state = job.state
    split = state.get("split") or [0, 0]
    lines = [
        f"{state['rows']:,} rows: {split[0]:,} train, {split[1]:,} validation (same split for "
        "all models; metrics are on validation rows)."
    ]
    if state["notes"]:
        lines.append(f"Prepared: {'; '.join(state['notes'])}.")
    if state["task"] == "regression":
        digits = _digits(ranked)
        columns = [("RMSE", "rmse", digits), ("MAE", "mae", digits), ("R²", "r2", 4)]
    elif state["binary"]:
        columns = [
            ("ROC AUC", "roc_auc", 4),
            ("F1 (best threshold)", "best_f1", 4),
            ("threshold", "best_f1_threshold", 3),
            ("accuracy (at 0.5)", "accuracy", 4),
        ]
    else:
        columns = [("macro F1", "macro_f1", 4), ("accuracy", "accuracy", 4)]
    lines += [
        "",
        "| model | settings | " + " | ".join(label for label, _, _ in columns) + " |",
        "|---" * (len(columns) + 2) + "|",
    ]
    for item in ranked:
        cells = [_value(item["metrics"].get(key), digits) for _, key, digits in columns]
        lines.append(f"| {item['name']} | {item['settings']} | " + " | ".join(cells) + " |")
    failed = [i for i in state["items"] if i.get("error")]
    lines += ["", *(f"Not trained: {i['name']}: {i['error']}" for i in failed)]
    lines.append(f"Used for the predictions: {ranked[0]['name']}.")
    if state.get("threshold") is not None:
        lines.append(f"Decision threshold: {state['threshold']:g}.")
    if state.get("important"):
        lines.append(f"Most important columns: {', '.join(state['important'])}.")
    done = state.get("predicted")
    if done:
        text = f"predictions.csv: {done['rows']:,} rows, columns {', '.join(done['columns'])}."
        if done.get("failed"):
            text += f" {done['failed']:,} rows without a prediction: {done['problems'][0]}"
        lines.append(text)
    return "\n".join(lines)
