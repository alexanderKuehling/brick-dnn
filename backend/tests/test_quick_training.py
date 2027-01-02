"""A whole table project in one call (MCP tool train_table, quick_training.py): the command,
the link (who it belongs to, one use, expiry), the preparation, real trainings, the report and
the predictions, and that no limit, budget or approval is skipped."""

# ruff: noqa: F811 (the fixtures are imported from other test modules)

from __future__ import annotations

import csv
import io
import json
import random
import re
import time
from datetime import timedelta
from types import SimpleNamespace
from urllib.parse import urlsplit

import pytest

pytest.importorskip("sklearn")

from django.contrib.auth import get_user_model  # noqa: E402
from django.core.files.uploadedfile import SimpleUploadedFile  # noqa: E402
from django.core.management import call_command  # noqa: E402
from django.utils import timezone  # noqa: E402
from rest_framework.test import APIClient  # noqa: E402

from brick_dnn_core import approvals, budgets, quick_models, quick_training  # noqa: E402
from brick_dnn_core.models import (  # noqa: E402
    ApiToken,
    DataPrep,
    DataSource,
    QuickTraining,
    TrainingRun,
)
from brickdnn.graph import analyze  # noqa: E402
from brickdnn.training.job import search_config  # noqa: E402
from brickdnn.training.predict_file import FileError, Layout, result_of  # noqa: E402

from .test_budgets import token_client  # noqa: E402
from .test_mcp import call  # noqa: E402
from .test_predict_file import real_processes  # noqa: E402, F401 (a fixture)
from .test_training_api import training_dir  # noqa: E402, F401 (a fixture)

pytestmark = pytest.mark.django_db
User = get_user_model()

BOOSTING = quick_models.BOOSTING  # before the fixture below makes the models small


@pytest.fixture(autouse=True)
def quick(settings, tmp_path, monkeypatch):
    """Small scikit-learn models only: fast, and there without the boosting libraries."""
    settings.DATA_PREP_DIR = tmp_path / "prepare"
    settings.DATA_PREP_ENABLED = True
    hist = quick_models.LIBRARIES["hist"]
    monkeypatch.setitem(hist, "params", {"max_iter": 20, "random_state": 0})
    small = {"learning_rate": 0.1, "max_leaf_nodes": 7}
    monkeypatch.setattr(
        quick_models, "BOOSTING", (("hist", small), ("hist", {**small, "max_leaf_nodes": 15}))
    )


@pytest.fixture
def ada():
    return User.objects.create_user("ada", password="correct-horse-battery")


@pytest.fixture
def mcp(ada):
    return token_client(ada, "agent")[0]


def customers(n: int = 260, target: bool = True, seed: int = 3) -> bytes:
    """A table with an id, numbers as text with gaps, categories and a Yes/No target."""
    rng = random.Random(seed)
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(["id", "months", "contract", "paid", *(["Left"] if target else [])])
    for i in range(n):
        months = rng.randint(1, 60)
        contract = rng.choice(["monthly", "yearly"])
        left = months < 20 and contract == "monthly" or rng.random() < 0.1
        paid = " " if i % 41 == 0 else f"{months * 12.5:.1f}"
        row = [f"C{i:04d}", months, contract, paid]
        writer.writerow([*row, *(["Yes" if left else "No"] if target else [])])
    return out.getvalue().encode()


def asked(client, **arguments) -> str:
    """The link in the command of a call."""
    arguments = {"target": "Left", "neural_networks": 0, "boosting_models": 2, **arguments}
    result, text = call(client, "train_table", **arguments)
    assert "isError" not in result, text
    url = result["structuredContent"]["command"].split('"')[1]
    parts = urlsplit(url)
    return f"{parts.path}?{parts.query}"


def refused(client, **arguments) -> str:
    result, text = call(client, "train_table", **{"target": "Left", **arguments})
    assert result.get("isError") is True, text
    return text


def send(path: str, train: bytes, predict: bytes | None = None):
    files = {"train": SimpleUploadedFile("train.csv", train)}
    if predict is not None:
        files["predict"] = SimpleUploadedFile("test.csv", predict)
    return APIClient().post(path, files, format="multipart")


def report(path: str, seconds: float = 90) -> tuple[int, str]:
    """Ask like ``curl --retry`` until the work is over."""
    for _ in range(int(seconds / 0.2)):
        response = APIClient().get(path)
        if response.status_code != 503:
            return response.status_code, response.content.decode()
        assert response["Retry-After"] == str(quick_training.RETRY_SECONDS)
        assert response.content == b""  # every byte printed while waiting costs tokens
        time.sleep(0.2)
    raise AssertionError("The quick training did not end.")


def rows_of(path: str, what: str) -> list[dict[str, str]]:
    answer = APIClient().get(f"{path}&get={what}")
    assert answer.status_code == 200
    return list(csv.DictReader(io.StringIO(b"".join(answer.streaming_content).decode())))


# --------------------------------------------------------------------------- #
# The whole way
# --------------------------------------------------------------------------- #


def test_one_call_cleans_trains_tunes_and_predicts(ada, mcp, real_processes):
    path = asked(
        mcp,
        predict_file="test.csv",
        ignore=["id"],
        features={"per_month": "paid / months"},
        tune_trials=2,
        ensemble=True,
        threshold="best_f1",
        keep_columns=["id"],
        probability_column="p",
        prediction_column="left",
    )
    response = send(path, customers(), customers(40, target=False, seed=9))
    assert response.status_code == 200, response.content
    status, text = report(path)
    assert status == 200, text
    assert text.startswith("# Predicting Left\n\n260 rows: 208 to train, 52 to validate ")
    assert "count as empty): paid (7); " in text
    assert "Filled 14 missing values in 2 columns with the median (paid, per_month)" in text, text
    assert "new columns per_month = paid/months; left out id." in text
    for row in ("HistGradientBoosting tuned|lr 0.", "(2 trials)|", "Ensemble|average of"):
        assert row in text
    assert "**Chosen: " in text
    assert "The ensemble is " in text
    assert "**Threshold: " in text and ", the best F1 on validation: F1 0." in text
    assert "The validation rows also chose the model and the threshold. **Cross-check" in text
    found = re.search(
        r"Cross-check, the safer figure: ROC AUC (0\.\d+), accuracy 0\.\d+ at 0\.5\*\* "
        r"\(Hist.* 5 folds of the 208 training rows\)",
        text,
    )
    assert found and 0.5 < float(found[1]) <= 1, text
    assert "contract" in text.split("**Most important columns:**")[1]
    assert "predictions.csv: 40 rows, columns id, p, left (No: " in text
    assert "Not trained" not in text
    # At most 300 words is a usual wish; above it, assistants write the whole report again.
    assert len(text.split()) < 280
    assert len(text) < 2400  # the assistant reads it again with every later step

    answer = APIClient().get(f"{path}&get=predictions")
    rows = list(csv.DictReader(io.StringIO(b"".join(answer.streaming_content).decode())))
    assert len(rows) == 40
    assert list(rows[0]) == ["id", "p", "left"]
    assert {row["left"] for row in rows} == {"Yes", "No"}  # the words of the file, not true/false
    threshold = QuickTraining.objects.get().state["threshold"]
    assert all((float(r["p"]) >= threshold) == (r["left"] == "Yes") for r in rows)

    # Everything is in the web app, made by this token; the uploaded rows are gone.
    runs = TrainingRun.objects.filter(owner=ada)
    assert runs.count() == 5  # two models, the search, the ensemble, the cross-check
    assert {run.api_token.name for run in runs} == {"agent"}
    assert DataSource.objects.get(owner=ada).name == "train"
    job = QuickTraining.objects.get()
    assert not (quick_training.folder(job.pk) / "input").exists()
    assert job.expires_at < timezone.now() + timedelta(minutes=61)  # the result: an hour


def test_a_value_that_is_missing_where_another_is_zero_is_zero(mcp, real_processes):
    lines = ["months,total,Left"]
    for i in range(200):
        months = i % 20
        lines.append(f"{months},{'' if months == 0 else months * 10},{'Yes' if i % 3 else 'No'}")
    path = asked(mcp, boosting_models=1)
    assert send(path, "\n".join(lines).encode()).status_code == 200
    status, text = report(path)
    assert status == 200, text
    assert "count as empty): total (10); " in text
    assert "Filled 10 missing values in 1 column with 0 (total)" in text
    assert "total was empty exactly where months is 0" in text
    assert "median" not in text


def test_the_report_says_what_is_empty(mcp, real_processes):
    kinds = ["?", "unknown", *"abababab"]
    rows = [f"{i % 50},{kinds[i % 10]},{'Yes' if i % 3 else 'No'}" for i in range(200)]
    lines = ["size,kind,Left", *rows]
    path = asked(mcp, boosting_models=1)
    assert send(path, "\n".join(lines).encode()).status_code == 200
    status, text = report(path)
    assert status == 200, text
    assert "empty ('?', '-' and NA count as empty): kind (20); empty text stays a case" in text
    assert "'unknown' in kind (20) is a category" in text


def test_a_number_is_predicted_in_its_own_units(mcp, real_processes):
    lines = ["size,price"] + [f"{i},{1000 * i + 50_000}" for i in range(1, 241)]
    path = asked(mcp, target="price", predict_file="test.csv", boosting_models=1)
    assert send(path, "\n".join(lines).encode(), b"size\n30\n200\n").status_code == 200
    status, text = report(path)
    assert status == 200, text
    assert "RMSE" in text and "Half of the predictions are off by at most" in text
    answer = APIClient().get(f"{path}&get=predictions")
    rows = list(csv.DictReader(io.StringIO(b"".join(answer.streaming_content).decode())))
    assert list(rows[0]) == ["size", "price"]
    assert 60_000 < float(rows[0]["price"]) < 120_000 < float(rows[1]["price"])


# --------------------------------------------------------------------------- #
# The call
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize(
    ("arguments", "words"),
    [
        ({"target": " "}, "'target' must be"),
        ({"train_file": 'a";rm -rf x;".csv'}, "'train_file' must be the name"),
        ({"train_file": "$(id).csv"}, "'train_file' must be the name"),
        ({"train_file": "train.exe"}, "CSV"),
        ({"predict_file": "test.xlsx"}, "'predict_file' must be one of"),
        ({"predict_file": "a;type=x.csv"}, "'predict_file' must be the name"),
        ({"neural_networks": 0, "boosting_models": 0}, "at least one model"),
        ({"boosting_models": 99}, "from 0 to 12"),
        ({"tune_trials": True}, "whole number"),
        ({"features": ["a / b"]}, "'features' must be an object"),
        ({"threshold": 1.5}, "'threshold' must be"),
        ({"ignore": [3]}, "list of column names"),
    ],
)
def test_wrong_options_are_refused(mcp, arguments, words):
    assert words in refused(mcp, **arguments)
    assert not QuickTraining.objects.exists()


@pytest.mark.parametrize(
    ("sent", "used"), [("best_f1", "best_f1"), ('"best_f1"', "best_f1"), ("0.4", 0.4), (0.4, 0.4)]
)
def test_a_threshold_may_come_as_text(sent, used):
    assert quick_training._threshold(sent) == used


def test_the_command_quotes_the_files_and_keeps_only_a_hash_of_the_key(mcp):
    result, _ = call(
        mcp, "train_table", target="Left", train_file="data/my train.csv", predict_file="test.csv"
    )
    command = result["structuredContent"]["command"]
    assert "-F 'train=@my train.csv' -F predict=@test.csv" in command
    assert command.startswith("set -o pipefail; ")  # a failure stays one behind "| tee"
    assert '&get=predictions" -o predictions.csv && wc -w report.md' in command
    assert command.endswith("wc -l predictions.csv && head -n 3 predictions.csv")
    assert command.count("http") == 1  # the address is written once
    key = command.split("?key=")[1].split('"')[0]
    job = QuickTraining.objects.get()
    assert key not in str(job.__dict__)
    assert job.key_hash == quick_training._hash(key)


def test_a_read_only_token_cannot_ask(ada):
    client, token = token_client(ada, "reader")
    ApiToken.objects.filter(pk=token.pk).update(read_only=True)
    assert "read-only" in refused(client)


# --------------------------------------------------------------------------- #
# The link
# --------------------------------------------------------------------------- #


def test_unknown_expired_and_unused_links(mcp):
    for key in ("", "?key=", "?key=nope"):
        assert APIClient().get(f"/api/quick-training/{key}").status_code == 403
        assert send(f"/api/quick-training/{key}", b"a\n1\n").status_code == 403
    path = asked(mcp)
    assert APIClient().get(path).status_code == 409  # no files yet
    QuickTraining.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    assert send(path, customers()).status_code == 403
    assert not DataSource.objects.exists()


def test_a_link_ends_with_its_token(ada, real_processes):
    client, token = token_client(ada, "agent")
    path = asked(client)
    ApiToken.objects.filter(pk=token.pk).update(read_only=True)
    assert send(path, customers()).status_code == 403
    ApiToken.objects.filter(pk=token.pk).update(
        read_only=False, expires_at=timezone.now() - timedelta(seconds=1)
    )
    assert send(path, customers()).status_code == 403
    ApiToken.objects.filter(pk=token.pk).update(expires_at=None)
    User.objects.filter(pk=ada.pk).update(is_active=False)
    assert send(path, customers()).status_code == 403
    User.objects.filter(pk=ada.pk).update(is_active=True)
    token.delete()
    assert send(path, customers()).status_code == 403
    assert not QuickTraining.objects.exists()
    assert not DataSource.objects.exists()


def test_the_files_are_taken_once(mcp, real_processes):
    path = asked(mcp, boosting_models=1, ignore=["id"])
    assert send(path, customers()).status_code == 200
    assert send(path, customers()).status_code == 409
    assert DataSource.objects.count() == 1
    assert report(path)[0] == 200
    assert APIClient().get(f"{path}&get=predictions").status_code == 404  # none asked for


def test_wrong_files_say_what_is_wrong_and_leave_nothing(mcp, real_processes):
    path = asked(mcp, target="left", ignore=["id"])
    response = send(path, customers())
    assert response.status_code == 422
    assert "has no column 'left'. It has: id, months, contract, paid, Left." in (
        response.content.decode()
    )
    assert send(path, customers(), customers()).status_code == 400  # no file to predict expected
    path = asked(mcp, features={"x": "months / nothing"})
    response = send(path, customers())
    assert response.status_code == 422
    assert "features: 'x': " in response.content.decode()
    assert "nothing" in response.content.decode()
    assert not DataSource.objects.exists()
    assert not TrainingRun.objects.exists()


def test_old_links_are_deleted_with_their_files(ada, mcp, real_processes):
    path = asked(mcp, boosting_models=1, predict_file="test.csv")
    assert send(path, customers(), customers(20, target=False)).status_code == 200
    job = QuickTraining.objects.get()
    folder = quick_training.folder(job.pk)
    assert folder.is_dir()
    assert quick_training.export_quick_trainings(ada)["quick_trainings"][0]["status"] == "training"
    assert report(path)[0] == 200
    QuickTraining.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
    call_command("purge_old_data")
    assert not QuickTraining.objects.exists()
    assert not folder.exists()


# --------------------------------------------------------------------------- #
# Limits
# --------------------------------------------------------------------------- #


def test_a_token_that_always_asks_waits_once_for_the_whole_call(ada, real_processes):
    client, token = token_client(ada, "agent")
    approvals.set_rule(ada, approvals.Rule(training_cpu_minutes=0), token=token)
    result, text = call(client, "train_table", target="Left", neural_networks=0, boosting_models=1)
    answer = result["structuredContent"]
    assert answer["approval_required"] is True, text
    assert not QuickTraining.objects.exists()
    web = APIClient()
    web.force_authenticate(ada)
    approval = answer["approval"]["id"]
    assert web.post(f"/api/approvals/{approval}/approve/").status_code == 200
    done = call(client, "get_approval", id=approval)[0]["structuredContent"]
    url = done["result"]["command"].split('"')[1]
    path = f"{urlsplit(url).path}?{urlsplit(url).query}"
    assert send(path, customers()).status_code == 200
    status, text = report(path)
    assert (status, "Not trained" in text) == (200, False)


def test_trainings_above_the_approval_limit_are_left_out(ada, real_processes):
    client, token = token_client(ada, "agent")
    approvals.set_rule(ada, approvals.Rule(training_cpu_minutes=0.000001), token=token)
    path = asked(client)
    assert send(path, customers()).status_code == 200
    status, text = report(path)
    assert status == 422
    assert "No training finished." in text
    assert "above the" in text
    assert "start_training" in text
    assert not TrainingRun.objects.exists()


def test_a_used_up_budget_stops_it(ada, real_processes, monkeypatch):
    client, _token = token_client(ada, "agent")

    def nothing_left(actor, *args, **kwargs):
        assert actor.token.name == "agent"  # the budget of the token counts, not only the user's
        raise budgets.BudgetError("The budget of this month is used up.")

    monkeypatch.setattr(budgets, "run_limit", nothing_left)
    path = asked(client)
    assert send(path, customers()).status_code == 200
    status, text = report(path)
    assert status == 422
    assert "The budget of this month is used up." in text


def test_trainings_wait_for_a_free_place(ada, mcp, real_processes, settings):
    settings.TRAINING_MAX_RUNS = 1
    path = asked(mcp, ignore=["id"])
    assert send(path, customers()).status_code == 200
    assert TrainingRun.objects.count() == 1
    status, text = report(path)
    assert status == 200, text
    assert TrainingRun.objects.filter(status="completed").count() == 3  # and the cross-check


def test_a_failed_cross_check_stops_nothing(mcp, real_processes, monkeypatch):
    monkeypatch.setattr(quick_models, "cross_checked", lambda state: None)
    path = asked(mcp, ignore=["id"], predict_file="test.csv")
    assert send(path, customers(), customers(20, target=False)).status_code == 200
    status, text = report(path)
    assert status == 200 and "No cross-check: " in text, text
    assert "expect slightly worse results on new data." in text
    assert len(rows_of(path, "predictions")) == 20


# --------------------------------------------------------------------------- #
# Parts
# --------------------------------------------------------------------------- #


def test_formulas_take_few_words_in_the_report():
    formula = "(`total - rooms` - beds) / households + x ** 2"
    assert quick_models._tight(formula) == "(`total - rooms`-beds)/households+x**2"


@pytest.mark.parametrize("family", list(quick_models.LIBRARIES))
@pytest.mark.parametrize("task", ["classification", "regression"])
def test_the_cross_check_keeps_the_settings_of_the_best_model(family, task, monkeypatch):
    monkeypatch.setattr(quick_models, "BOOSTING", BOOSTING)
    info = SimpleNamespace(task=task, features=4, classes=["a", "b"], rows=1000)
    index = next(i for i, (key, _) in enumerate(BOOSTING) if key == family)
    found = {"trees": 137, "tuned_values": {"learning_rate": 0.07}, "metrics": {"rank": 1}}
    best = {**quick_models._boosting(index, info), **found}
    state = {"task": task, "binary": task == "classification"}
    item = quick_models.check_item([best], [800, 200], state)
    analysis = analyze(item["graph"])
    assert analysis.valid and analysis.family == "classical", analysis.errors
    params = next(n for n in item["graph"]["nodes"] if n["id"] == "model")["params"]
    assert 137 in params.values() and params["learning_rate"] == 0.07
    tuning = search_config(item["tuning"], item["graph"])
    assert (tuning.trials, tuning.cv_folds, item["folds"]) == (1, 5, 5)
    assert best["graph"]["nodes"][1]["params"].get("learning_rate") != 0.07  # left as it was


def test_no_cross_check_where_it_says_nothing_new():
    info = SimpleNamespace(task="classification", features=4, classes=["a", "b"], rows=1000)
    state = {"task": "classification", "binary": True}
    best = {**quick_models._boosting(0, info), "trees": 50, "metrics": {"rank": 1}}
    network = {**quick_models._network(0, info), "metrics": {"rank": 2}}
    assert quick_models.check_item([best], [800, 200], state)
    assert quick_models.check_item([network, best], [800, 200], state) is None
    assert quick_models.check_item([best], [80_000, 20_000], state) is None  # exact enough
    assert quick_models.check_item([best], [8, 2], state) is None  # too few for five folds


def test_the_cross_check_costs_little_computing_time():
    info = SimpleNamespace(task="classification", features=4, classes=["a", "b"], rows=1000)
    state = {"task": "classification", "binary": True}
    best = {**quick_models._boosting(0, info), "trees": 50, "metrics": {"rank": 1}}

    def folds(seconds):
        item = quick_models.check_item([{**best, "fit_cpu": seconds}], [800, 200], state)
        return item and item["tuning"]["cv_folds"]

    assert (folds(2), folds(37), folds(60), folds(90)) == (5, 5, 3, None)
    trials = [{"trial": 1, "seconds": 30}, {"trial": 2, "seconds": 10}, {"trial": 3}]
    assert quick_models.fit_cpu(80, {"trials": trials, "best_trial": 2}) == 20
    assert quick_models.fit_cpu(80, {}) == 80  # no search


def test_an_ensemble_takes_the_best_of_every_kind_first():
    def item(name, kind, family=None):
        return {"name": name, "kind": kind, "family": family}

    ranked = [
        item("cat 1", "boosting", "catboost"),
        item("cat 2", "boosting", "catboost"),
        item("light", "boosting", "lightgbm"),
        item("net", "network"),
    ]
    names = [m["name"] for m in quick_models.ensemble_members(ranked, 3)]
    assert names == ["cat 1", "light", "net"]


def test_one_hot_columns_count_for_their_source_column():
    answer = {
        "features": [
            {"name": "contract=monthly", "mean": 0.03},
            {"name": "months", "mean": 0.04},
            {"name": "contract=yearly", "mean": 0.02},
            {"name": "noise", "mean": -0.01},
        ]
    }
    columns = ["months", "contract", "noise"]
    assert quick_models.important_columns(answer, columns, 5) == ["contract", "months"]


def test_the_probability_can_stand_next_to_the_label():
    layout = Layout(["id", "a"], True, False, [("a", 1)], None, None, False)
    options = {"columns": ["id"], "prediction_column": "left", "probability_column": "p"}
    result = result_of(layout, options, "classification", ["No", "Yes"])
    assert result.columns == ["id", "p", "left"]
    assert (result.output, result.class_at, result.cells) == ("label_and_probability", 1, 2)
    for wrong, names in (
        ({"probability_column": "left"}, ["No", "Yes"]),
        ({"probability_column": "id"}, ["No", "Yes"]),
        ({}, ["a", "b", "c"]),
        ({"output": "probability"}, ["No", "Yes"]),
    ):
        with pytest.raises(FileError):
            result_of(layout, {**options, **wrong}, "classification", names)


def test_a_table_with_coordinates_learns_from_its_neighbours(mcp, real_processes):
    rng = random.Random(1)
    lines = ["Longitude,Latitude,price"]
    for _ in range(250):
        x, y = rng.uniform(5, 15), rng.uniform(47, 55)
        lines.append(f"{x:.4f},{y:.4f},{1000 * (x + y) + rng.gauss(0, 50):.0f}")
    path = asked(mcp, target="price", predict_file="test.csv", boosting_models=1)
    assert (
        send(path, "\n".join(lines).encode(), b"Longitude,Latitude\n6,48\n14,54\n").status_code
        == 200
    )
    status, text = report(path)
    assert status == 200, text
    assert "the mean of 'price' of the 5, 10, 30 nearest training rows" in text
    steps = DataPrep.objects.get().steps
    assert [s["type"] for s in steps][:3] == ["formula", "formula", "nearby_rows"]
    answer = APIClient().get(f"{path}&get=predictions")
    rows = list(csv.DictReader(io.StringIO(b"".join(answer.streaming_content).decode())))
    assert float(rows[0]["price"]) < 60_000 < float(rows[1]["price"])


def test_the_lean_address_lists_only_what_a_table_needs(ada, mcp):
    def listed(client, address="/api/mcp/?tools=tables"):
        body = {"jsonrpc": "2.0", "id": 1, "method": "tools/list"}
        return client.post(address, body, format="json").json()["result"]["tools"]

    tools = listed(mcp)
    assert {tool["name"] for tool in tools} == {"train_table", "get_approval"}
    assert all(tool["_meta"]["anthropic/alwaysLoad"] for tool in tools)
    assert len(listed(mcp, "/api/mcp/?tools=unknown")) == len(listed(mcp, "/api/mcp/")) > 40
    start = {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}}
    lean = mcp.post("/api/mcp/?tools=tables", start, format="json").json()["result"]
    assert "train_table" in lean["instructions"] and "get_guide" not in lean["instructions"]
    client, token = token_client(ada, "reader")
    ApiToken.objects.filter(pk=token.pk).update(read_only=True)
    assert {tool["name"] for tool in listed(client)} == {"get_approval"}


# --------------------------------------------------------------------------- #
# What comes after the first answer
# --------------------------------------------------------------------------- #


def test_the_validation_rows_come_with_their_prediction(mcp, real_processes):
    """Questions about costs, errors and groups need rows no model learned from."""
    train = customers()
    path = asked(mcp, ignore=["id", "contract"], boosting_models=1, threshold=0.4)
    assert send(path, train).status_code == 200
    status, text = report(path)
    assert status == 200, text
    assert "validation.csv: the 52 validation rows (the same in every call) with `pred" in text

    rows = rows_of(path, "validation")
    assert len(rows) == 52
    # Also the columns the model does not know: differences between groups are asked about them.
    assert list(rows[0])[:5] == ["id", "months", "contract", "paid", "Left"]
    assert set(rows[0]) - set(list(rows[0])[:5]) == {"predicted", "predicted_probability"}
    given = {row["id"]: row for row in csv.DictReader(io.StringIO(train.decode()))}
    for row in rows:
        assert all(row[key].strip() == value.strip() for key, value in given[row["id"]].items())
        assert (float(row["predicted_probability"]) >= 0.4) == (row["predicted"] == "Yes")
    # The accuracy of the report is that of the same rows.
    right = sum((float(r["predicted_probability"]) >= 0.5) == (r["Left"] == "Yes") for r in rows)
    assert f"{right / 52:.4f}|" in text
    found = [r for r in rows if r["predicted"] == "Yes"]
    good = sum(r["Left"] == "Yes" for r in found)
    assert f"{len(found)} are predicted Yes, {good} of them rightly" in text

    # Another call with the same file: the same rows, so two models can be compared.
    again = asked(mcp, ignore=["id"], boosting_models=1)
    assert send(again, train).status_code == 200
    assert report(again)[0] == 200
    assert [row["id"] for row in rows_of(again, "validation")] == [row["id"] for row in rows]


def test_validation_rows_that_cannot_be_predicted_stop_nothing(mcp, real_processes, monkeypatch):
    def broken(*_args):
        raise quick_training.training.PredictionFailed("no")

    monkeypatch.setattr(quick_training, "_validation_rows", broken)
    path = asked(mcp, predict_file="test.csv", ignore=["id"], boosting_models=1)
    assert send(path, customers(), customers(20, target=False)).status_code == 200
    status, text = report(path)
    assert status == 200 and "validation.csv is empty" in text
    answer = APIClient().get(f"{path}&get=validation")
    assert answer.status_code == 200 and answer.content == b""
    assert len(rows_of(path, "predictions")) == 20


def model_of(text: str) -> dict:
    """The arguments the report names for the same model and another file."""
    return json.loads(text.split("without training: train_table ")[1].splitlines()[0])


def test_a_finished_model_predicts_another_file_without_training(ada, mcp, real_processes):
    test = customers(40, target=False, seed=9)
    path = asked(
        mcp,
        predict_file="test.csv",
        ignore=["id"],
        threshold=0.3,
        keep_columns=["id"],
        probability_column="p",
        ensemble=True,
    )
    assert send(path, customers(), test).status_code == 200
    status, text = report(path)
    assert status == 200, text
    first = rows_of(path, "predictions")
    runs = TrainingRun.objects.count()

    arguments = model_of(text)
    assert set(arguments) == {
        "model",
        "predict_file",
        "keep_columns",
        "prediction_column",
        "probability_column",
    }
    arguments["predict_file"] = "new.csv"
    result, answer = call(mcp, "train_table", **arguments)
    assert "isError" not in result, answer
    command = result["structuredContent"]["command"]
    assert "train=@" not in command and "report.md" not in command
    assert "-o predictions_new.csv" in command  # predictions.csv of the project stays
    parts = urlsplit(command.split('"')[1])
    path = f"{parts.path}?{parts.query}"
    both = {"predict": SimpleUploadedFile("new.csv", test), "train": SimpleUploadedFile("a", b"a")}
    assert APIClient().post(path, both, format="multipart").status_code == 400
    sent = {"predict": SimpleUploadedFile("new.csv", test)}
    assert APIClient().post(path, sent, format="multipart").status_code == 200
    status, text = report(path)
    assert status == 200, text
    assert "Nothing was trained" in text and "40 rows, columns id, p, Left" in text
    assert rows_of(path, "predictions") == first  # the same model, threshold and columns

    # A rule of the user with another threshold holds for this file, not for the model.
    result, _ = call(mcp, "train_table", **arguments, threshold=0.6)
    parts = urlsplit(result["structuredContent"]["command"].split('"')[1])
    path = f"{parts.path}?{parts.query}"
    sent = {"predict": SimpleUploadedFile("new.csv", test)}
    assert APIClient().post(path, sent, format="multipart").status_code == 200
    status, text = report(path)
    assert status == 200 and "the threshold 0.6 holds for this file only" in text
    for row in rows_of(path, "predictions"):
        assert (float(row["p"]) >= 0.6) == (row["Left"] == "Yes")
    assert TrainingRun.objects.get(pk=arguments["model"]).decision_threshold == 0.3
    assert TrainingRun.objects.count() == runs


def test_wrong_calls_with_a_model_say_what_is_wrong(ada, mcp, training_dir):  # noqa: F811
    model = "5b0c0c5e-0000-4000-8000-000000000000"
    assert "no such model" in refused(mcp, model=model, predict_file="new.csv")
    assert "must be the model id" in refused(mcp, model="best", predict_file="new.csv")
    assert "needs 'predict_file'" in refused(mcp, model=model)
    text = refused(mcp, model=model, predict_file="new.csv", ensemble=True, tune_trials=5)
    assert "Leave out tune_trials, ensemble" in text
    text = refused(mcp, model=model, predict_file="new.csv", threshold="best_f1")
    assert "With 'model', 'threshold' must be a number" in text
    # Somebody else's model is not there.
    other = User.objects.create_user("bob", password="correct-horse-battery")
    run = TrainingRun.objects.create(owner=other, name="Theirs", graph={}, dataset={}, config={})
    assert "no such model" in refused(mcp, model=str(run.pk), predict_file="new.csv")


def test_a_model_needs_no_approval_for_trainings(ada):
    client, token = token_client(ada, "careful")
    approvals.set_rule(ada, approvals.Rule(training_cpu_minutes=0), token=token)
    arguments = {"model": "5b0c0c5e-0000-4000-8000-000000000000", "predict_file": "new.csv"}
    assert "no such model" in refused(client, **arguments)


@pytest.mark.parametrize("folder", ["../up", "/tmp", "a/b", "..", "", "a;b", 3])
def test_a_folder_is_only_a_name(mcp, folder):
    assert "'folder' must be the name of a folder" in refused(mcp, folder=folder)


def test_an_experiment_gets_its_own_folder():
    options = quick_training.parse_options(
        {"target": "y", "predict_file": "test.csv", "folder": "no income"}
    )
    command = quick_training.command("https://example.com/?key=k", options)
    assert "mkdir -p 'no income' && curl" in command
    for name in ("report.md", "validation.csv", "predictions.csv"):
        assert f"'no income/{name}'" in command
    assert "-F train=@train.csv -F predict=@test.csv" in command  # those stay where they are
