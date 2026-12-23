"""Train a network from the command line (needs PyTorch; classical models need scikit-learn).

brickdnn train --example cnn_mnist --data mnist --epochs 5
brickdnn train graph.json --data random                # demo data with a hidden rule
brickdnn train graph.json --data houses.csv --save houses.pt
brickdnn train graph.json --data photos.zip            # or a folder with one folder per class
brickdnn train --example unet --data shapes            # segmentation: a class per pixel
brickdnn train --example unet --data cells             # cells and nuclei (3 classes)
brickdnn train --example transformer_classifier --data topics   # texts as token ids
brickdnn train unet.json --data scans.zip --previews out/   # images/ and masks/ in the ZIP
brickdnn train graph.json --data houses.csv --test-split 0.2       # hold out a test set
brickdnn train graph.json --data mnist --epochs 50 --patience 5    # early stopping
brickdnn train graph.json --data mnist --tune --trials 20          # hyperparameter search
brickdnn train graph.json --data mnist --tune-lr 1e-4:1e-2 --tune-batch-size 32,64
brickdnn train graph.json --data mnist --tune --metric balanced_accuracy  # rank by another metric
brickdnn train graph.json --data fraud.csv --loss weighted_cross_entropy --class-weights balanced
brickdnn train graph.json --data fraud.csv --tune-loss cross_entropy,focal --metric pr_auc
brickdnn train --example gp_regression --data houses.csv     # a classical model (scikit-learn)
brickdnn train svm.json --data iris.csv --tune-param C=0.1:100 --tune-param kernel=rbf,linear
brickdnn train gb.json --data fraud.csv --tune --metric pr_auc --cv-folds 5
brickdnn train hybrid.json --data mail.csv --tune-lr 1e-4:1e-2 --tune-param C=1:100  # both parts

Press Ctrl+C to stop after the current batch; the weights are saved anyway. Classical
models (Gaussian processes, SVMs, gradient boosting) are fitted once with scikit-learn and
saved with joblib (``<name>.joblib``); they do not need PyTorch.
"""

from __future__ import annotations

import argparse
import json
import os
import signal
import sys
import tempfile
from collections.abc import Callable
from pathlib import Path
from typing import Any, TextIO

from .. import EXAMPLES, analyze, get_example
from . import sklearn_installed, torch_installed
from .compat import check_compatibility
from .config import DEVICES, OPTIMIZERS, SELECT_METRICS, ConfigError, TrainingConfig
from .datasets import (
    BUILTIN_DATASETS,
    DEFAULT_DATA_ROOT,
    DatasetError,
    DatasetInfo,
    builtin_info,
    extract_image_zip,
    inspect_csv,
    inspect_image_folder,
    random_info,
)
from .groups import SPLIT_BY
from .job import TrainingJob
from .losses import LOSSES
from .objectives import DEFAULT_METRIC, METRICS, metric_error
from .objectives import format_value as format_metric
from .objectives import label as metric_label
from .reporting import Reporter
from .schedule import SCHEDULES
from .segmentation import inspect_segmentation_folder, is_segmentation_folder
from .state import preprocessing_path
from .tuning import (
    LABELS,
    METHODS,
    TUNABLE,
    TuningConfig,
    describe_params,
    format_value,
    param_label,
)

CSV_SUFFIXES = (".csv", ".tsv", ".txt")
INSTALL_HINT = 'Training needs PyTorch. Install it with: pip install "brickdnn[train]"'
SKLEARN_HINT = (
    'Classical models need scikit-learn. Install it with: pip install "brickdnn[classic]"'
)
NEURAL_OPTIONS_FOR_CLASSICAL = (
    "--tune-lr, --tune-batch-size, --tune-optimizer and --tune-weight-decay are for neural "
    "networks. A classical model tunes the parameters of its brick: --tune-param NAME=VALUES."
)
PARAM_OPTION_FOR_NEURAL = (
    "--tune-param is for classical models; a neural network tunes its training settings "
    "with --tune-lr, --tune-batch-size, --tune-optimizer and --tune-weight-decay."
)
# The final evaluation printed at the end: (row name, key of the split, format).
CLI_CLASSIFICATION = (
    ("loss", "loss", ".4g"),
    ("accuracy", "accuracy", ".1%"),
    ("balanced accuracy", "balanced_accuracy", ".1%"),
    ("macro F1", "macro_f1", ".3f"),
    ("weighted F1", "weighted_f1", ".3f"),
    ("top-3 accuracy", "top3", ".1%"),
    ("top-5 accuracy", "top5", ".1%"),
    ("ROC AUC", "roc_auc", ".3f"),  # two classes only (threshold_curve)
    ("PR AUC", "pr_auc", ".3f"),
)
CLI_REGRESSION = (
    ("loss", "loss", ".4g"),
    ("MAE", "mae", ".4g"),
    ("RMSE", "rmse", ".4g"),
    ("R²", "r2", ".3f"),
    ("MAPE", "mape", ".1%"),
    ("median abs. error", "median_absolute_error", ".4g"),
    ("max error", "max_error", ".4g"),
)
# Up to this many classes the values per class are printed.
CLI_CLASSES = 20


class ConsoleReporter(Reporter):
    """Prints the engine's progress, similar to the exported training script."""

    def __init__(self, epochs: int, save: Path, out: TextIO | None = None):
        self.epochs = epochs
        self.save = save
        self.out = out or sys.stdout
        self.live = self.out.isatty()
        self.stop = False
        self._line = False
        self._last_message = ""
        self._trial: dict[str, Any] | None = None
        self._trials: list[dict[str, Any]] = []
        self._preprocessing: dict[str, Any] | None = None
        self.classical = False
        # Hybrid networks: where the neural layers are saved (the classical model: save).
        self.features: Path | None = None
        self.previews: Path | None = None  # where a segmentation writes its preview images
        # A search: the classical model brick whose parameters it tunes, and its metric.
        self.model: str | None = None
        self.metric = DEFAULT_METRIC
        self.hybrid = False

    def _print(self, text: str, err: bool = False) -> None:
        self._clear()
        print(text, file=sys.stderr if err else self.out, flush=True)

    def _show(self, text: str) -> None:
        """An updating status line (only on a terminal)."""
        if self.live:
            self.out.write("\r\033[K" + text)
            self.out.flush()
            self._line = True

    def _clear(self) -> None:
        if self._line:
            self.out.write("\r\033[K")
            self._line = False

    def status(self, status: str, message: str) -> None:
        # Classical models are fitted in one go: say what they are doing meanwhile.
        if message == self._last_message or (status != "preparing" and not self.classical):
            return
        self._last_message = message
        if message.startswith(("Loading images", "Trial ")):
            self._show(message)
        else:
            self._print(message)

    def log(self, line: str) -> None:
        self._print(line)

    def setup(self, info: dict[str, Any]) -> None:
        self._preprocessing = info.get("preprocessing", self._preprocessing)
        self.classical = self.classical or info.get("family") == "classical"
        if self.classical:
            self._setup_classical(info)
            return
        if "train_size" not in info:
            if info.get("device_label"):
                self._print(f"Now training on {info['device_label']}.")
            return
        val = f"{info['val_size']:,} validation" if info.get("val_size") else "no validation"
        if info.get("test_size"):
            samples = (
                f"{info['train_size']:,} training, {val} and {info['test_size']:,} test samples"
            )
        else:
            samples = f"{info['train_size']:,} training and {val} samples"
        if info.get("tuning"):
            tuning = TuningConfig.from_dict(info["tuning"], self.model, hybrid=self.hybrid)
            self._print(
                f"Training on {info['device_label']}: {samples}, "
                f"{info['total_params']:,} parameters."
            )
            ranked = ""
            if tuning.metric != DEFAULT_METRIC:
                ranked = f", ranked by {metric_label(tuning.metric)}"
            self._print(
                f"Hyperparameter search: {tuning.describe()} of {self.epochs} "
                f"epoch{'s' if self.epochs != 1 else ''} each{ranked}."
            )
            return
        self._print(
            f"Training on {info['device_label']}: {samples}, {info['steps_per_epoch']:,} "
            f"steps per epoch, {info['total_params']:,} parameters."
        )

    def _setup_classical(self, info: dict[str, Any]) -> None:
        if info.get("tuning"):
            tuning = info["tuning"]
            folds = tuning.get("cv_folds")
            where = f"{folds}-fold cross-validation" if folds else "the validation rows"
            self._print(
                f"Hyperparameter search: {tuning['method']} search, {tuning['trials']} trials, "
                f"ranked by {metric_label(tuning.get('metric') or DEFAULT_METRIC)} on {where}."
            )
            return
        details = info.get("classical") or {}
        if "train_size" in info:
            samples = f"{info['train_size']:,} training and {info['val_size']:,} validation"
            if info.get("test_size"):
                samples = (
                    f"{info['train_size']:,} training, {info['val_size']:,} validation and "
                    f"{info['test_size']:,} test"
                )
            self._print(f"{details.get('label', 'Classical model')}: {samples} rows.")
            if details.get("initial_kernel"):
                self._print(f"Kernel: {details['initial_kernel']}")
            return
        if details.get("kernel"):
            self._print(f"Fitted kernel: {details['kernel']}")
        if details.get("log_marginal_likelihood") is not None:
            self._print(f"Log marginal likelihood: {details['log_marginal_likelihood']:.4g}")
        if details.get("support_vectors") is not None:
            self._print(f"Support vectors: {details['support_vectors']:,}")
        if details.get("iterations") is not None:
            self._print(
                f"Boosting iterations: {details['iterations']:,} of at most "
                f"{details['max_iterations']:,}"
            )

    def progress(self, progress: dict[str, Any]) -> None:
        trial = f"Trial {self._trial['trial']}/{self._trial['trials']}  " if self._trial else ""
        self._show(
            f"{trial}Epoch {progress['epoch']:3d}/{self.epochs}  step {progress['step']}/"
            f"{progress['steps']}  loss {progress['loss']:.4f}  "
            f"{progress['samples_per_second']:,.0f} samples/s"
        )

    def epoch_end(self, entry: dict[str, Any], best: dict[str, Any] | None) -> None:
        epoch = "Fitted" if self.classical else f"Epoch {entry['epoch']:3d}/{self.epochs}"
        line = f"{epoch}  train loss {entry['train_loss']:.4f}"
        if entry.get("val_loss") is not None:
            line += f"  val loss {entry['val_loss']:.4f}"
        elif entry.get("train_accuracy") is not None:  # no validation data
            line += f"  train acc {entry['train_accuracy']:.1%}"
        if entry.get("val_accuracy") is not None:
            line += f"  val acc {entry['val_accuracy']:.1%}"
        if entry.get("val_rmse") is not None:
            line += f"  val rmse {entry['val_rmse']:.4g}"
        if entry.get("val_r2") is not None:
            line += f"  val R² {entry['val_r2']:.3f}"
        if entry.get("val_fg_iou") is not None:
            line += f"  val IoU {entry['val_fg_iou']:.1%}"
        if entry.get("val_fg_dice") is not None:
            line += f"  val Dice {entry['val_fg_dice']:.1%}"
        if entry.get("val_pixel_accuracy") is not None:
            line += f"  val pixel acc {entry['val_pixel_accuracy']:.1%}"
        self._print(line + f"  ({entry['seconds']:.1f}s)")

    def trial_start(self, trial: dict[str, Any]) -> None:
        self._trial = trial
        self._print(
            f"\nTrial {trial['trial']}/{trial['trials']}: "
            f"{describe_params(trial['params'], self.model)}"
        )

    def trial_end(self, trial: dict[str, Any], best_trial: int | None) -> None:
        self._trials.append(trial)
        name = f"Trial {trial['trial']}/{self._trial['trials'] if self._trial else '?'}"
        if trial["status"] == "failed":
            self._print(f"{name} failed: {trial['message']}")
        elif trial["status"] == "completed":
            kept = trial.get("weights_epoch")
            epoch = f"epoch {kept}: " if kept and kept != trial.get("epochs_done") else ""
            early = "  (stopped early)" if trial.get("stopped_early") else ""
            best = "  (best so far)" if best_trial == trial["trial"] else ""
            folds = "  (cross-validated)" if trial.get("folds") else ""
            score = ""
            if self.metric != DEFAULT_METRIC:
                value = format_metric(self.metric, trial.get("score"))
                score = f", {metric_label(self.metric)} {value}"
            self._print(f"{name}: {epoch}{_metrics(trial, 'val')}{score}{early}{folds}{best}")

    def search_end(self, result: dict[str, Any]) -> None:
        self._trial = None
        if not self._trials:
            return
        if self.model is not None:
            names = list(self._trials[0]["params"])
            labels = [param_label(name, self.model) for name in names]
        else:
            names = [name for name in TUNABLE if name in self._trials[0]["params"]]
            labels = [LABELS[name] for name in names]
        metric = self.metric
        columns = ["trial", *labels, "val loss"]
        accuracy = any(t.get("val_accuracy") is not None for t in self._trials)
        rmse = any(t.get("val_rmse") is not None for t in self._trials)
        r2 = not accuracy and any(t.get("val_r2") is not None for t in self._trials)
        iou = any(t.get("val_fg_iou") is not None for t in self._trials)
        columns += ["val acc"] if accuracy else ["val rmse"] if rmse else []
        columns += ["val R²"] if r2 else []
        columns += ["val IoU"] if iou else []
        scored = metric not in (DEFAULT_METRIC, "accuracy", "rmse", "iou") and not (
            metric == "r2" and r2
        )
        columns += [metric_label(metric)] if scored else []
        maximize = METRICS[metric].maximize

        def rank(trial: dict[str, Any]) -> tuple[Any, ...]:
            value = trial.get("score") if metric != DEFAULT_METRIC else trial["val_loss"]
            if value is None:
                return (True, 0.0, trial["trial"])
            return (False, -value if maximize else value, trial["trial"])

        ranked = sorted(self._trials, key=rank)
        rows = []
        for trial in ranked:
            mark = "*" if trial["trial"] == result["best_trial"] else " "
            cells = [f"{mark}{trial['trial']}"]
            cells += [format_value(name, trial["params"][name]) for name in names]
            if trial["status"] != "completed":
                cells.append(trial["status"])
            else:
                cells.append(_number(trial["val_loss"], ".4f"))
                if accuracy:
                    cells.append(f"{trial['val_accuracy']:.1%}")
                elif rmse:
                    cells.append(f"{trial['val_rmse']:.4g}")
                if r2:
                    cells.append(_number(trial.get("val_r2"), ".3f"))
                if iou:
                    cells.append(_number(trial.get("val_fg_iou"), ".1%"))
                if scored:
                    cells.append(format_metric(metric, trial.get("score")))
            rows.append(cells)
        widths = [
            max([len(columns[i])] + [len(row[i]) for row in rows if i < len(row)])
            for i in range(len(columns))
        ]
        self._print("\nTrials, best first:")
        self._print("  ".join(c.rjust(w) for c, w in zip(columns, widths, strict=True)))
        for row in rows:
            self._print("  ".join(c.rjust(w) for c, w in zip(row, widths, strict=False)))
        best = describe_params(result["params"], self.model)
        self._print(f"Best: trial {result['best_trial']} ({best})")

    def test_end(self, result: dict[str, Any]) -> None:
        line = f"Test: loss {result['loss']:.4f}"
        if result.get("accuracy") is not None:
            line += f", accuracy {result['accuracy']:.1%}"
        if result.get("rmse") is not None:
            line += f", rmse {result['rmse']:.4g}"
        if result.get("r2") is not None:
            line += f", R² {result['r2']:.3f}"
        if result.get("fg_iou") is not None:
            line += f", IoU {result['fg_iou']:.1%}"
        if result.get("fg_dice") is not None:
            line += f", Dice {result['fg_dice']:.1%}"
        if result.get("pixel_accuracy") is not None:
            line += f", pixel accuracy {result['pixel_accuracy']:.1%}"
        self._print(line)

    def evaluation_end(self, result: dict[str, Any]) -> None:
        """A short table of the final evaluation: validation and test side by side (without
        either: the training rows), and for up to CLI_CLASSES classes precision, recall and
        F1 per class (validation)."""
        keys = (("val", "val"), ("test", "test"), ("train*", "training"))
        parts = [(label, result.get(key)) for label, key in keys]
        parts = [(label, part) for label, part in parts if isinstance(part, dict)]
        if not parts:
            return
        classification = result.get("task") == "classification"
        rows = CLI_CLASSIFICATION if classification else CLI_REGRESSION
        width = max(len(name) for name, _, _ in rows)
        what = "the fitted model" if self.classical else "the kept weights"
        self._print(f"\nFinal evaluation (of {what}):")
        self._print("  ".join([" " * width, *[label.rjust(10) for label, _ in parts]]))
        train_loss = (result.get("train") or {}).get("loss")
        self._print("  ".join(["train loss".ljust(width), _number(train_loss, ".4g").rjust(10)]))
        for name, key, spec in rows:
            values = [part.get(key) for _, part in parts]
            if key.startswith("top"):
                values = [(part.get("top_k_accuracy") or {}).get(key[3:]) for _, part in parts]
            if key in ("roc_auc", "pr_auc"):
                values = [(part.get("threshold_curve") or {}).get(key) for _, part in parts]
            if all(value is None for value in values):
                continue
            cells = [_number(value, spec).rjust(10) for value in values]
            self._print("  ".join([name.ljust(width), *cells]))
        if result.get("training"):
            self._print("* No validation or test data: measured on the training rows (optimistic).")
        names = [str(name) for name in result.get("class_names") or []]
        val = parts[0][1] if parts[0][0] == "val" else None
        if classification and val and names and len(names) <= CLI_CLASSES:
            per_class = val.get("per_class") or {}
            name_width = max(len("class"), *(len(name) for name in names))
            self._print("\nPer class (validation):")
            head = ["precision", "recall", "f1", "support"]
            self._print("  ".join(["class".ljust(name_width), *[h.rjust(9) for h in head]]))
            for index, name in enumerate(names):
                cells = [
                    _number((per_class.get(key) or [None] * len(names))[index], spec).rjust(9)
                    for key, spec in (("precision", ".1%"), ("recall", ".1%"), ("f1", ".3f"))
                ]
                support = (per_class.get("support") or [None] * len(names))[index]
                cells.append(_number(support, "d").rjust(9))
                self._print("  ".join([name.ljust(name_width), *cells]))

    def segmentation_end(self, result: dict[str, Any]) -> None:
        names = [str(name) for name in result.get("class_names") or []]
        parts = [
            (label, result.get(key)) for label, key in (("val", "validation"), ("test", "test"))
        ]
        parts = [(label, part) for label, part in parts if part]
        if names and parts:
            width = max(len("class"), *(len(name) for name in names))
            self._print("\nIoU per class (of the kept weights):")
            self._print("  ".join(["class".ljust(width), *[label.rjust(7) for label, _ in parts]]))
            for index, name in enumerate(names):
                cells = [
                    _number((part.get("class_iou") or [None] * len(names))[index], ".1%").rjust(7)
                    for _, part in parts
                ]
                self._print("  ".join([name.ljust(width), *cells]))
        previews = result.get("previews")
        if previews and self.previews is not None:
            self._print(
                f"Saved {previews['count']} preview images (image, mask, prediction, overlay) "
                f"to {self.previews}"
            )

    def finish(self, status: str, message: str, weights: bool) -> None:
        if status == "failed":
            self._print(f"error: {message}", err=True)
            return
        self._print(message)
        if weights:
            what = "the fitted model (joblib)" if self.classical else "weights"
            if self.features is not None:
                what = "the classical model (joblib)"
                self._print(f"Saved the neural layers (features) to {self.features}")
            self._print(f"Saved {what} to {self.save}")
            if (self._preprocessing or {}).get("kind", "demo") != "demo":
                path = preprocessing_path(self.features or self.save)
                self._print(f"Saved the preprocessing (needed to prepare new inputs) to {path}")

    def should_stop(self) -> bool:
        return self.stop


def _metrics(trial: dict[str, Any], prefix: str) -> str:
    text = f"{prefix} loss {trial[f'{prefix}_loss']:.4f}"
    if trial.get(f"{prefix}_accuracy") is not None:
        text += f", {prefix} acc {trial[f'{prefix}_accuracy']:.1%}"
    if trial.get(f"{prefix}_rmse") is not None:
        text += f", {prefix} rmse {trial[f'{prefix}_rmse']:.4g}"
    if trial.get(f"{prefix}_r2") is not None:
        text += f", {prefix} R² {trial[f'{prefix}_r2']:.3f}"
    if trial.get(f"{prefix}_iou") is not None:
        text += f", {prefix} IoU {trial[f'{prefix}_iou']:.1%}"
    return text


def _number(value: float | None, spec: str) -> str:
    """A table cell: ``value`` formatted with ``spec``, "–" for None (e.g. an R² of a
    validation split whose targets are all equal)."""
    return "–" if value is None else format(value, spec)


def parse_values(text: str, name: str) -> dict[str, Any] | list[Any]:
    """``"1e-4:1e-2"`` -> a range (``"5:100:linear"`` drawn uniformly), ``"32,64,128"`` ->
    a list (validated by TuningConfig)."""
    text = text.strip()
    if ":" in text:
        low, _, rest = text.partition(":")
        high, _, scale = rest.partition(":")
        values: dict[str, Any] = {"min": _to_number(low), "max": _to_number(high)}
        if scale.strip():
            values["scale"] = scale.strip().lower()
        return values
    items = [item.strip() for item in text.split(",") if item.strip()]
    if name in ("optimizer", "loss", "lr_schedule"):
        return items
    return [_to_number(item) for item in items]


def parse_param(text: str) -> tuple[str, dict[str, Any] | list[Any]]:
    """``"C=0.1:100"`` -> ("C", a range), ``"kernel=rbf,linear"`` -> ("kernel", a list)."""
    name, sign, values = text.partition("=")
    if not sign or not name.strip():
        raise ConfigError(f"--tune-param needs NAME=VALUES, e.g. C=0.1:100, not '{text}'.")
    return name.strip(), parse_values(values, name.strip())


def _to_number(text: str) -> float | str:
    try:
        return float(text)
    except ValueError:
        return text.strip()  # TuningConfig reports it


def build_parser() -> argparse.ArgumentParser:
    builtin = ", ".join(BUILTIN_DATASETS)
    parser = argparse.ArgumentParser(
        prog="brickdnn train",
        description="Train a Brick DNN network with PyTorch and save its weights, or fit a "
        "classical model (Gaussian process, SVM, gradient boosting) with scikit-learn and save "
        "it with joblib.",
        epilog="Ctrl+C stops after the current batch and still saves the weights (a classical "
        "model stops once it is fitted and is not saved).",
    )
    parser.add_argument("graph", nargs="?", help="graph JSON file ('-' for stdin)")
    parser.add_argument("--example", choices=sorted(EXAMPLES), help="use a bundled example graph")
    parser.add_argument(
        "--data",
        default="random",
        help=f"random (demo data, default), {builtin}, a .csv file, a .zip file or a folder "
        "with one sub-folder of images per class, or for segmentation with the folders "
        "images/ and masks/",
    )
    parser.add_argument("--epochs", type=int, help="number of epochs (default 10)")
    parser.add_argument("--batch-size", type=int, help="samples per batch (default 64)")
    parser.add_argument("--lr", type=float, help="learning rate (default 0.001)")
    parser.add_argument("--optimizer", choices=OPTIMIZERS, help="default adam")
    parser.add_argument("--weight-decay", type=float, help="default 0")
    parser.add_argument(
        "--val-split",
        type=float,
        help="share of the data used for validation (default 0.2; 0: none, the last epoch is kept)",
    )
    parser.add_argument(
        "--test-split",
        type=float,
        help="share of the data held out as a test set and only used after training "
        "(default 0: none; not used for built-in datasets, they are always tested on their "
        "official test images)",
    )
    parser.add_argument("--device", choices=DEVICES, help="default auto")
    parser.add_argument("--max-samples", type=int, help="train on at most this many samples")
    parser.add_argument("--seed", type=int, help="random seed for a repeatable run")
    parser.add_argument(
        "--patience",
        type=int,
        metavar="N",
        help="stop early when the validation loss (or --select-by) has not improved for N "
        "epochs (default: off)",
    )
    parser.add_argument(
        "--restore-best",
        action=argparse.BooleanOptionalAction,
        default=None,
        help="keep (test and save) the weights of the epoch with the lowest validation loss "
        "(or the best --select-by) instead of those of the last epoch (default: on)",
    )
    parser.add_argument(
        "--select-by",
        choices=SELECT_METRICS,
        help="what decides which epoch is the best: loss (default), or a metric of the "
        "validation data: classification: accuracy, balanced_accuracy, macro_f1; regression: "
        "rmse, r2; segmentation: iou, dice (without the background)",
    )
    parser.add_argument(
        "--split-by",
        choices=SPLIT_BY,
        help="images of a folder or ZIP file: auto (default) keeps images together whose file "
        "names start with the same group (patient01__frame001.png), groups requires them, "
        "random ignores them",
    )
    parser.add_argument(
        "--lr-schedule",
        choices=SCHEDULES,
        help="how the learning rate changes (--lr is its highest value): constant (default), "
        "cosine (falls to a hundredth), one_cycle (rises, then falls to nearly 0), step (a "
        "tenth after half and again after three quarters of the epochs)",
    )
    parser.add_argument(
        "--augment",
        metavar="CHANGES",
        help="images: change every training image a little in every epoch, e.g. "
        "flip_horizontal,rotate=10,shift,zoom,brightness (flip_vertical as well; without a "
        "number the default strength: rotate 15 degrees, shift 0.1, zoom 0.15, brightness 0.2)",
    )
    parser.add_argument(
        "--loss",
        choices=LOSSES,
        help="auto (default: cross_entropy, for a regression mse); classification: "
        "cross_entropy, weighted_cross_entropy, focal; regression: mse, mae, huber; "
        "segmentation: cross_entropy, cross_entropy_dice (adds a Dice term for classes with "
        "few pixels), dice, weighted_cross_entropy, focal",
    )
    parser.add_argument(
        "--class-weights",
        metavar="WEIGHTS",
        help="weighted_cross_entropy and focal: balanced (from the class counts of the "
        "training rows; the default of weighted_cross_entropy), a weight per class (1,10) "
        "or CLASS=WEIGHT pairs (fraud=10,ok=1)",
    )
    parser.add_argument(
        "--focal-gamma", type=float, help="focal: 0 to 10 (default 2; 0 is the cross-entropy)"
    )
    parser.add_argument(
        "--label-smoothing",
        type=float,
        help="cross_entropy and weighted_cross_entropy of a classification: 0 to 0.3 (default 0)",
    )
    parser.add_argument(
        "--huber-delta",
        type=float,
        help="huber: where the loss turns from squared to linear, in standard deviations of "
        "the target (default 1)",
    )
    parser.add_argument(
        "--previews",
        metavar="DIR",
        help="segmentation only: write what the trained network predicts for a few "
        "validation images (image, mask, prediction, overlay) into this folder",
    )
    parser.add_argument(
        "--frozen-features",
        action="store_true",
        help="hybrid networks only: do not train the neural layers before the classical "
        "model, fit it on their random features (a quick baseline)",
    )
    parser.add_argument(
        "--save",
        help="where to store the weights (default <graph name>.pt; classical models: "
        "<graph name>.joblib; hybrid networks: <graph name>.joblib and the neural layers "
        "in <graph name>.features.pt)",
    )
    parser.add_argument(
        "--data-root",
        default=str(DEFAULT_DATA_ROOT),
        help="folder for downloaded datasets (default %(default)s)",
    )
    search = parser.add_argument_group(
        "hyperparameter search",
        "Train several times with different settings on the same data and keep the trial "
        "with the best objective metric (default: the lowest validation loss). Any of these "
        "options starts a search. VALUES is a list (32,64,128) or a range MIN:MAX for the "
        "learning rate and weight decay, sampled log-uniformly. Without --tune-* options, "
        "the learning rate (1e-4:1e-2) and the batch size (32,64,128) are tuned. A classical "
        "model tunes the parameters of its brick instead (--tune-param; ranges MIN:MAX or "
        "MIN:MAX:linear); without --tune-param it tunes a default set per model. A hybrid "
        "network tunes its classical model like that, and with --tune-lr, --tune-batch-size, "
        "--tune-optimizer or --tune-weight-decay the training settings of its neural layers "
        "(every trial learns the features again; then --tune-param is optional).",
    )
    search.add_argument("--tune", action="store_true", help="run a hyperparameter search")
    search.add_argument("--search", choices=METHODS, help="random (default) or grid")
    search.add_argument("--trials", type=int, help="trials of a random search (default 10)")
    search.add_argument(
        "--metric",
        choices=list(METRICS),
        help="what ranks the trials (default loss); classification: accuracy, "
        "balanced_accuracy, macro_f1, with two classes roc_auc and pr_auc; regression: rmse, "
        "mae, r2; segmentation: iou, dice",
    )
    search.add_argument("--tune-lr", metavar="VALUES", help="learning rates to try")
    search.add_argument("--tune-batch-size", metavar="VALUES", help="batch sizes to try")
    search.add_argument("--tune-optimizer", metavar="VALUES", help="optimizers to try")
    search.add_argument("--tune-weight-decay", metavar="VALUES", help="weight decays to try")
    search.add_argument(
        "--tune-lr-schedule", metavar="VALUES", help="learning rate schedules to try"
    )
    search.add_argument(
        "--tune-loss",
        metavar="VALUES",
        help="losses to try, e.g. cross_entropy,focal (needs another --metric than loss)",
    )
    search.add_argument("--tune-focal-gamma", metavar="VALUES", help="focal gammas to try")
    search.add_argument("--tune-label-smoothing", metavar="VALUES", help="label smoothings to try")
    search.add_argument("--tune-huber-delta", metavar="VALUES", help="Huber deltas to try")
    search.add_argument(
        "--tune-param",
        metavar="NAME=VALUES",
        action="append",
        help="classical models: a parameter of the model brick to try, e.g. C=0.1:100 or "
        "kernel=rbf,linear (repeat it for several)",
    )
    search.add_argument(
        "--cv-folds",
        type=int,
        metavar="K",
        help="classical models: compare the trials by K-fold cross-validation on the "
        "training rows (always, with 5 folds, without validation rows)",
    )
    return parser


TUNE_OPTIONS = {
    "learning_rate": "tune_lr",
    "batch_size": "tune_batch_size",
    "optimizer": "tune_optimizer",
    "weight_decay": "tune_weight_decay",
    "lr_schedule": "tune_lr_schedule",
    "loss": "tune_loss",
    "focal_gamma": "tune_focal_gamma",
    "label_smoothing": "tune_label_smoothing",
    "huber_delta": "tune_huber_delta",
}


def parse_augment_option(text: str | None) -> Any:
    """``--augment``: names with an optional strength, ``"flip_horizontal,rotate=10"``
    (validated by TrainingConfig)."""
    if text is None:
        return None
    pairs = [item.partition("=") for item in text.split(",") if item.strip()]
    return {
        name.strip(): _to_number(value) if given else True
        for name, given, value in pairs
        if name.strip().lower() != "none"
    }


def parse_class_weights(text: str | None) -> Any:
    """``--class-weights``: "balanced", ``"1,10"`` (a weight per class) or
    ``"fraud=10,ok=1"`` (validated by TrainingConfig)."""
    if text is None:
        return None
    text = text.strip()
    if "=" in text:
        pairs = [item.partition("=") for item in text.split(",") if item.strip()]
        return {name.strip(): _to_number(value) for name, _, value in pairs}
    if "," in text or _is_number(text):
        return [_to_number(item) for item in text.split(",") if item.strip()]
    return text


def _is_number(text: str) -> bool:
    try:
        float(text)
    except ValueError:
        return False
    return True


def tuning_from_args(
    args: argparse.Namespace, model: str | None = None, hybrid: bool = False
) -> TuningConfig | None:
    """The search settings from the command line, or None for a normal training.
    ``model``: the type of the classical model brick (None: a neural network); ``hybrid``:
    neural layers learn its features, and the --tune-* options of networks search their
    training settings."""
    given = {
        name: getattr(args, option)
        for name, option in TUNE_OPTIONS.items()
        if getattr(args, option) is not None
    }
    params = list(getattr(args, "tune_param", None) or [])
    metric = getattr(args, "metric", None)
    folds = getattr(args, "cv_folds", None)
    started = given or params or metric or folds is not None
    if not (started or args.tune or args.search or args.trials is not None):
        return None
    if model is not None and given and not hybrid:
        raise ConfigError(NEURAL_OPTIONS_FOR_CLASSICAL)
    if model is None and params:
        raise ConfigError(PARAM_OPTION_FOR_NEURAL)
    if model is not None:
        space = dict(parse_param(text) for text in params) or None
    else:
        space = {name: parse_values(text, name) for name, text in given.items()} or None
    data = {"method": args.search, "trials": args.trials, "space": space, "metric": metric}
    if model is not None and hybrid and given:
        data["neural_space"] = {name: parse_values(text, name) for name, text in given.items()}
    if folds is not None:
        data["cv_folds"] = folds
    return TuningConfig.from_dict(data, model, hybrid=hybrid)


def resolve_data(value: str, workdir: Path) -> tuple[DatasetInfo, str | None]:
    """Turn ``--data`` into dataset metadata and the path the engine reads."""
    key = value.strip().lower().replace("-", "_")
    if key in ("random", "demo"):
        return random_info(), None
    if key in BUILTIN_DATASETS:
        return builtin_info(key), None
    path = Path(value).expanduser()
    if path.is_dir():
        if is_segmentation_folder(path):
            return inspect_segmentation_folder(path), str(path)
        return inspect_image_folder(path), str(path)
    if path.is_file() and path.suffix.lower() == ".zip":
        dest = workdir / "images"
        count = extract_image_zip(path, dest)
        print(f"Extracted {count:,} images from {path.name}.")
        if is_segmentation_folder(dest):
            return inspect_segmentation_folder(dest, name=path.stem), str(dest)
        return inspect_image_folder(dest, name=path.stem), str(dest)
    if path.is_file() and path.suffix.lower() in CSV_SUFFIXES:
        return inspect_csv(path), str(path)
    if path.is_file():
        raise DatasetError(f"'{value}' is not a .csv or .zip file.")
    names = ", ".join(["random", *BUILTIN_DATASETS])
    raise DatasetError(f"'{value}' is neither a dataset ({names}) nor a file or folder.")


def _load_graph(args: argparse.Namespace, parser: argparse.ArgumentParser):
    if args.example:
        return get_example(args.example)["graph"], args.example
    if not args.graph:
        parser.error("pass a graph file or --example NAME")
    try:
        text = sys.stdin.read() if args.graph == "-" else Path(args.graph).read_text()
        graph = json.loads(text)
    except (OSError, ValueError) as exc:
        raise SystemExit(f"error: cannot read the graph: {exc}") from exc
    return graph, "model" if args.graph == "-" else Path(args.graph).stem


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    graph, stem = _load_graph(args, parser)

    analysis = analyze(graph)
    classical = analysis.family == "classical"
    hybrid = analysis.family == "hybrid"
    if (classical or hybrid) and not sklearn_installed():
        print(f"error: {SKLEARN_HINT}", file=sys.stderr)
        return 1
    if not classical and not torch_installed():
        print(f"error: {INSTALL_HINT}", file=sys.stderr)
        return 1
    if not analysis.valid:
        for issue in analysis.errors:
            node = f" [{issue.node}]" if issue.node else ""
            print(f"error: {issue.message}{node}", file=sys.stderr)
        return 1
    try:
        config = TrainingConfig.from_dict(
            {
                "epochs": args.epochs,
                "batch_size": args.batch_size,
                "learning_rate": args.lr,
                "optimizer": args.optimizer,
                "weight_decay": args.weight_decay,
                "val_split": args.val_split,
                "test_split": args.test_split,
                "device": args.device,
                "max_samples": args.max_samples,
                "seed": args.seed,
                "patience": args.patience,
                "restore_best": args.restore_best,
                "select_by": args.select_by,
                "split_by": args.split_by,
                "lr_schedule": args.lr_schedule,
                "augment": parse_augment_option(args.augment),
                "loss": args.loss,
                "class_weights": parse_class_weights(args.class_weights),
                "focal_gamma": args.focal_gamma,
                "label_smoothing": args.label_smoothing,
                "huber_delta": args.huber_delta,
                "feature_training": "frozen" if args.frozen_features else "pretrain",
            }
        )
        fitted = (classical or hybrid) and analysis.model is not None
        model = analysis.model.type if fitted and analysis.model is not None else None
        tuning = tuning_from_args(args, model, hybrid)
    except ConfigError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1

    save = Path(args.save or f"{stem}{'.joblib' if classical or hybrid else '.pt'}")
    with tempfile.TemporaryDirectory(prefix="brickdnn-") as tmp:
        try:
            info, path = resolve_data(args.data, Path(tmp))
        except DatasetError as exc:
            print(f"error: {exc}", file=sys.stderr)
            return 1
        compat = check_compatibility(analysis, info, config, tuning=tuning)
        if tuning is not None and compat.ok and compat.plan is not None:
            error = metric_error(tuning.metric, compat.plan)
            if error is not None:
                print(f"error: {error}", file=sys.stderr)
                return 1
        for warning in compat.warnings:
            print(f"warning: {warning}")
        if not compat.ok or compat.plan is None:
            for error in compat.errors:
                print(f"error: {error}", file=sys.stderr)
            return 1
        print(compat.plan.summary)
        for note in compat.plan.notes:
            print(f"note: {note}")

        job = TrainingJob(
            graph=graph,
            dataset=info,
            config=config,
            path=path,
            data_root=args.data_root,
            name=stem,
            tuning=tuning,
        )
        reporter = ConsoleReporter(config.epochs, save)
        if hybrid:
            reporter.features = save.with_name(f"{save.stem}.features.pt")
            reporter.hybrid = True
        reporter.previews = Path(args.previews) if args.previews else None
        if tuning is not None:
            reporter.model, reporter.metric = tuning.model, tuning.metric
        restore = _catch_ctrl_c(reporter)
        try:
            if classical:
                from . import classical_engine

                result = classical_engine.train(job, reporter, save)
            elif hybrid:
                from . import hybrid_engine

                result = hybrid_engine.train(job, reporter, save, features_path=reporter.features)
            else:
                os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")
                from . import engine

                result = engine.train(job, reporter, save, reporter.previews)
        except KeyboardInterrupt:
            print("\nAborted, no weights saved.", file=sys.stderr)
            return 130
        finally:
            restore()
    return 1 if result.status == "failed" else 0


def _catch_ctrl_c(reporter: ConsoleReporter) -> Callable[[], None]:
    """First Ctrl+C: stop gracefully. Second Ctrl+C: abort. Returns a restore function."""

    def handler(signum: int, frame: Any) -> None:
        if reporter.stop:
            raise KeyboardInterrupt
        reporter.stop = True
        reporter._print("Stopping after the current batch … (press Ctrl+C again to abort)")

    try:
        previous = signal.signal(signal.SIGINT, handler)
    except ValueError:  # not in the main thread
        return lambda: None
    return lambda: signal.signal(signal.SIGINT, signal.SIG_DFL if previous is None else previous)
