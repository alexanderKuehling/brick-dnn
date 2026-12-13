"""The guest demo (brick_dnn_core/example_runs.py, example_views.py): visitors without an
account read the finished example runs and the example table, and nothing else of anyone;
they cannot write, download weights, predict or start anything that costs compute. The seed
command makes the examples once and is idempotent.
"""

# ruff: noqa: F811 (the fixture training_dir is imported from test_training_api)

from __future__ import annotations

import json
import sys
from datetime import timedelta

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.utils import timezone
from rest_framework.test import APIClient

from brick_dnn_core import example_runs, explain_service, retention
from brick_dnn_core import training_service as training
from brick_dnn_core.models import DataPrep, Dataset, DataSource, TrainingRun
from brickdnn.training.state import write_state

from .helpers import chain
from .test_training_api import training_dir  # noqa: F401 (a fixture)

pytestmark = pytest.mark.django_db

GRAPH = chain(("Input", {"shape": [4]}), ("Linear", {"out_features": 3}))
# Fails loudly if anything tries to start a prediction or explanation process.
NO_PROCESS = "import sys; sys.exit('a process was started')"


@pytest.fixture(autouse=True)
def dirs(settings, tmp_path, training_dir):
    settings.DATA_PREP_DIR = tmp_path / "prepare"
    settings.DATA_PREP_ENABLED = True
    script = tmp_path / "no_process.py"
    script.write_text(NO_PROCESS)
    settings.TRAINING_PREDICT_COMMAND = [sys.executable, str(script)]
    return tmp_path


@pytest.fixture
def ada():
    return get_user_model().objects.create_user("ada", password="correct-horse-1")


@pytest.fixture
def owner():
    return example_runs.ensure_owner()


def anonymous() -> APIClient:
    return APIClient()


def client_for(user) -> APIClient:
    client = APIClient()
    client.force_authenticate(user)
    return client


def make_run(owner, name: str, *, example: str = "", status: str = "completed") -> TrainingRun:
    """A run with a state and a weights file, as a finished training leaves it."""
    run = TrainingRun.objects.create(
        owner=owner,
        name=name,
        graph=GRAPH,
        dataset={"kind": "builtin", "id": "mnist", "name": "MNIST"},
        config={"epochs": 2, "batch_size": 16},
        plan={"task": "classification", "class_names": ["a", "b", "c"]},
        status=status,
        epochs_done=2,
        has_weights=status == "completed",
        metrics={"val_loss": 0.4, "val_accuracy": 0.8, "test_accuracy": 0.82},
        started_at=timezone.now() - timedelta(minutes=3),
        finished_at=timezone.now() if status == "completed" else None,
        example=example,
    )
    directory = training.run_dir(run.pk)
    directory.mkdir(parents=True, exist_ok=True)
    history = [
        {"epoch": e, "train_loss": 1 / e, "val_loss": 1 / e + 0.1, "val_accuracy": 0.7 + e / 20}
        for e in (1, 2)
    ]
    write_state(directory, {"status": status, "history": history, "weights_epoch": 2})
    (directory / "weights.pt").write_bytes(b"secret weights")
    return run


@pytest.fixture
def runs(owner, ada):
    """Two finished examples, an example still training, a run of the examples account that
    is no example, and Ada's runs: one of them marked as an example by mistake."""
    return {
        "cnn": make_run(owner, "Small CNN (MNIST)", example="cnn_mnist"),
        "unet": make_run(owner, "U-Net (image segmentation)", example="unet_shapes"),
        "training": make_run(
            owner, "Gradient boosting classifier", example="boosting_field_trials", status="running"
        ),
        "unmarked": make_run(owner, "Not an example"),
        "unknown_key": make_run(owner, "Old example", example="retired_example"),
        "ada": make_run(ada, "Ada's secret run"),
        "ada_marked": make_run(ada, "Ada's run marked by mistake", example="cnn_mnist"),
    }


def ids(response) -> set[str]:
    data = response.data
    rows = data["results"] if isinstance(data, dict) and "results" in data else data
    return {str(row["id"]) for row in rows}


# --------------------------------------------------------------------------- #
# Reading: only the examples
# --------------------------------------------------------------------------- #


def test_visitors_list_only_the_finished_examples(runs):
    examples = {str(runs["cnn"].pk), str(runs["unet"].pk)}
    response = anonymous().get("/api/examples/runs/")
    assert response.status_code == 200
    assert ids(response) == examples
    assert {row["example"] for row in response.data} == {"cnn_mnist", "unet_shapes"}

    table = anonymous().get("/api/examples/runs/table/")
    assert table.status_code == 200 and ids(table) == examples
    assert table.data["count"] == 2
    # Filters cannot widen it: "mine" of nobody is nothing, a project is not an example.
    assert anonymous().get("/api/examples/runs/table/?mine=true").data["count"] == 0
    everyone = ",".join(str(run.pk) for run in runs.values())
    assert ids(anonymous().get(f"/api/examples/runs/table/?ids={everyone}")) == examples


def test_an_example_trained_again_replaces_the_one_before(runs, owner):
    again = make_run(owner, "Small CNN (MNIST)", example="cnn_mnist")
    shown = ids(anonymous().get("/api/examples/runs/"))
    assert shown == {str(again.pk), str(runs["unet"].pk)}
    assert anonymous().get(f"/api/examples/runs/{runs['cnn'].pk}/").status_code == 404


def test_visitors_cannot_read_any_other_run(runs):
    client = anonymous()
    for key in ("training", "unmarked", "unknown_key", "ada", "ada_marked"):
        run = runs[key]
        for path in ("", "previews/", "explain/"):
            response = client.get(f"/api/examples/runs/{run.pk}/{path}")
            assert response.status_code == 404, (key, path, response.status_code)
        assert client.get(f"/api/examples/runs/{run.pk}/previews/x_image.png").status_code == 404
    curves = client.get(
        f"/api/examples/runs/curves/?ids={runs['cnn'].pk},{runs['ada'].pk},{runs['ada_marked'].pk}"
    )
    assert curves.status_code == 200
    assert [curve["id"] for curve in curves.data["runs"]] == [str(runs["cnn"].pk)]
    assert set(curves.data["missing"]) == {str(runs["ada"].pk), str(runs["ada_marked"].pk)}
    # Not a run id at all.
    assert client.get("/api/examples/runs/not-a-run/").status_code == 404


def test_an_example_reads_like_a_run_of_ones_own(runs):
    run = runs["cnn"]
    response = anonymous().get(f"/api/examples/runs/{run.pk}/")
    assert response.status_code == 200
    body = response.data
    assert body["example"] == "cnn_mnist" and body["status"] == "completed"
    assert body["state"]["history"][1]["epoch"] == 2
    assert body["graph"] == GRAPH
    # Signed-in users read it the same way (e.g. after signing in from its page), but their
    # own list never shows it.
    assert client_for_user_get(run) == 200


def client_for_user_get(run) -> int:
    someone = get_user_model().objects.create_user("bob", password="correct-horse-2")
    client = client_for(someone)
    assert str(run.pk) not in ids(client.get("/api/training/runs/"))
    assert client.get(f"/api/training/runs/{run.pk}/").status_code == 404
    return client.get(f"/api/examples/runs/{run.pk}/").status_code


def test_normal_runs_say_they_are_no_example(runs, ada):
    response = client_for(ada).get(f"/api/training/runs/{runs['ada'].pk}/")
    assert response.status_code == 200 and response.data["example"] is None


def test_an_account_of_that_name_with_a_password_shows_nothing(ada):
    impostor = get_user_model().objects.create_user(
        example_runs.USERNAME, password="registered-before-1"
    )
    run = make_run(impostor, "Looks like an example", example="cnn_mnist")
    assert example_runs.owner() is None
    assert anonymous().get("/api/examples/runs/").data == []
    assert anonymous().get(f"/api/examples/runs/{run.pk}/").status_code == 404
    with pytest.raises(example_runs.SeedError):
        example_runs.seed(lambda line: None)


# --------------------------------------------------------------------------- #
# No writes, weights, predictions or compute
# --------------------------------------------------------------------------- #


def test_visitors_cannot_change_examples(runs):
    client = anonymous()
    run = runs["cnn"]
    base = f"/api/examples/runs/{run.pk}/"
    assert client.post("/api/examples/runs/", {"name": "x"}, format="json").status_code == 405
    assert client.put(base, {"name": "x"}, format="json").status_code == 405
    assert client.patch(base, {"name": "x"}, format="json").status_code == 405
    assert client.delete(base).status_code == 405
    for action in ("stop", "predict", "annotations", "decision-threshold", "weights"):
        assert client.post(f"{base}{action}/", {}, format="json").status_code == 404, action
    assert client.get(f"{base}weights/").status_code == 404
    assert client.get(f"{base}predict-form/").status_code == 404
    run.refresh_from_db()
    assert run.name == "Small CNN (MNIST)" and run.status == "completed"


def test_the_user_endpoints_stay_closed_to_visitors(runs):
    client = anonymous()
    run = runs["cnn"]
    base = f"/api/training/runs/{run.pk}/"
    assert client.get("/api/training/runs/").status_code == 401
    assert client.get(base).status_code == 401
    assert client.get("/api/training/runs/table/").status_code == 401
    assert client.post(
        f"{base}predict/", {"inputs": [[1, 2, 3, 4]]}, format="json"
    ).status_code in (
        401,
        403,
    )
    assert client.post(f"{base}explain/", {"method": "weights"}, format="json").status_code == 401
    # Weights: neither with a login nor a signed link, for nobody but who may see the run.
    assert client.get(f"{base}weights/").status_code == 401
    assert client.post("/api/training/runs/", {"name": "x"}, format="json").status_code == 401
    assert client.delete(base).status_code == 401


def test_explanations_come_only_from_the_cache(runs, settings):
    run = runs["cnn"]
    url = f"/api/examples/runs/{run.pk}/explain/"
    methods = anonymous().get(url)
    assert methods.status_code == 200 and "methods" in methods.data

    # Not computed before: no process, an invitation to sign in.
    response = anonymous().post(url, {"method": "weights"}, format="json")
    assert response.status_code == 403, response.data
    assert response.data["code"] == "sign_in_required"

    # Computed in advance (by the seed): answered from the cache, still without a process.
    explanation = explain_service.prepare(run, {"method": "weights"})
    explain_service._store(run, explanation.key, {"method": "weights", "layers": []})
    response = anonymous().post(url, {"method": "weights"}, format="json")
    assert response.status_code == 200, response.data
    assert response.data["cached"] is True and response.data["method"] == "weights"


# --------------------------------------------------------------------------- #
# The example table
# --------------------------------------------------------------------------- #


@pytest.fixture
def table(owner):
    example_runs.ensure_table(owner, lambda line: None)
    return DataPrep.objects.get(owner=owner)


@pytest.fixture
def adas_prep(ada):
    from django.core.files.uploadedfile import SimpleUploadedFile

    from brick_dnn_core import data_service

    content = b"a,b,label\n" + b"".join(f"{i},{i * 2},{i % 2}\n".encode() for i in range(30))
    source = data_service.import_source(
        ada, SimpleUploadedFile("secret.csv", content), {"name": "Ada's secret table"}
    )
    return DataPrep.objects.create(owner=ada, name="Ada's secret prep", source=source, steps=[])


def test_visitors_read_the_example_table_only(table, adas_prep):
    client = anonymous()
    preps = client.get("/api/examples/data/preps/")
    assert preps.status_code == 200
    assert [prep["id"] for prep in preps.data] == [table.pk]
    shown = preps.data[0]
    assert shown["role"] == "viewer" and shown["example"] is True and shown["owner"] == ""
    sources = client.get("/api/examples/data/sources/")
    assert [source["id"] for source in sources.data] == [table.source_id]
    assert client.get(f"/api/examples/data/preps/{adas_prep.pk}/").status_code == 404
    assert client.get(f"/api/examples/data/sources/{adas_prep.source_id}/").status_code == 404
    for action in ("preview", "rows", "similar"):
        response = client.post(f"/api/examples/data/preps/{adas_prep.pk}/{action}/", {})
        assert response.status_code == 404, action
    # The user endpoints stay closed.
    assert client.get("/api/data/preps/").status_code == 401
    assert client.post(f"/api/data/preps/{table.pk}/preview/", {}).status_code == 401


def test_the_preview_runs_the_saved_steps_only(table):
    url = f"/api/examples/data/preps/{table.pk}/preview/"
    saved = anonymous().post(url, {}, format="json")
    assert saved.status_code == 200, saved.data
    assert len(saved.data["steps"]) == len(example_runs.PREP_STEPS)
    # Steps and settings sent along are ignored: nobody runs their own pipeline here.
    sent = anonymous().post(
        url,
        {"steps": [], "settings": {"target": "site", "task": "auto", "split": {}}},
        format="json",
    )
    assert sent.status_code == 200
    assert len(sent.data["steps"]) == len(example_runs.PREP_STEPS)
    assert sent.data["task"] == saved.data["task"]


def test_visitors_cannot_change_the_example_table(table):
    client = anonymous()
    prep_url = f"/api/examples/data/preps/{table.pk}/"
    assert client.patch(prep_url, {"name": "x"}, format="json").status_code == 405
    assert client.delete(prep_url).status_code == 405
    assert client.post("/api/examples/data/preps/", {"name": "x"}, format="json").status_code == 405
    assert client.post(f"{prep_url}export/", {}).status_code == 404
    assert client.get(f"{prep_url}download/?format=csv").status_code == 404
    assert client.post("/api/examples/data/sources/", {}).status_code == 405
    table.refresh_from_db()
    assert table.name == example_runs.PREP_NAME


# --------------------------------------------------------------------------- #
# The seed, the account and the deletion of old data
# --------------------------------------------------------------------------- #


def test_the_seed_makes_the_examples_once(settings, monkeypatch):
    settings.TRAINING_WORKER = True  # the runs are only queued
    monkeypatch.setattr(training, "torchvision_installed", lambda: True)
    lines: list[str] = []
    first = example_runs.seed(lines.append, explain=False)
    account = example_runs.owner()
    assert account is not None and not account.has_usable_password()
    assert account.profile.unlimited is True
    assert sorted(first.started) == sorted(example_runs.SPEC_KEYS)
    queued = TrainingRun.objects.filter(owner=account)
    assert {run.example for run in queued} == set(example_runs.SPEC_KEYS)
    assert all(run.status == "queued" for run in queued)
    # The tabular example trains on the example table, its Input fitted to its columns.
    boosting = queued.get(example="boosting_field_trials")
    dataset = Dataset.objects.get(owner=account)
    assert boosting.dataset["kind"] == "upload" and boosting.dataset["id"] == dataset.pk
    assert DataSource.objects.filter(owner=account).count() == 1

    # Again: nothing new.
    again = example_runs.seed(lines.append, explain=False)
    assert again.started == [] and TrainingRun.objects.filter(owner=account).count() == 3
    assert DataSource.objects.filter(owner=account).count() == 1
    assert Dataset.objects.filter(owner=account).count() == 1

    # A failed example is started again; the failed one stays out of sight.
    failed = queued.get(example="cnn_mnist")
    TrainingRun.objects.filter(pk=failed.pk).update(status="failed")
    third = example_runs.seed(lines.append, explain=False)
    assert third.started == ["cnn_mnist"]
    assert TrainingRun.objects.filter(owner=account, example="cnn_mnist").count() == 2
    # Still training: visitors see none of them yet.
    assert anonymous().get("/api/examples/runs/").data == []


def test_the_command_does_nothing_unless_enabled(settings):
    settings.EXAMPLE_RUNS = False
    call_command("seed_example_runs", "--if-enabled")
    assert example_runs.owner() is None
    assert not get_user_model().objects.filter(username=example_runs.USERNAME).exists()


def test_nobody_can_register_the_examples_name(settings):
    response = APIClient().post(
        "/api/auth/register/",
        {
            "username": example_runs.USERNAME.upper(),
            "email": "x@example.com",
            "password": "a-long-password-1",
            "accept_terms": True,
        },
        format="json",
    )
    assert response.status_code == 400
    assert "username" in json.dumps(response.data)


def test_old_data_rules_leave_the_examples_alone(runs, table, owner, ada):
    later = timezone.now() + timedelta(days=4000)
    TrainingRun.objects.update(last_used_at=timezone.now() - timedelta(days=4000))
    assert not retention.unused_runs(later).filter(owner=owner).exists()
    assert retention.unused_runs(later).filter(owner=ada).exists()
    assert not retention.unused_sources(later).filter(owner=owner).exists()
    assert not retention.unused_datasets(later).filter(owner=owner).exists()
    TrainingRun.objects.filter(owner=owner).update(status="completed")
    inactive = retention.inactive_users(later)
    assert owner not in inactive and ada in inactive
