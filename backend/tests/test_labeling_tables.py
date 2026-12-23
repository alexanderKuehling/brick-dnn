"""Labeling table rows (L2): the preparation step "Apply labels", its export and fingerprint,
and the protection rules (suggestions only in training rows)."""

from __future__ import annotations

import numpy as np
import pytest

from brick_dnn_core.models import Dataset, Label
from brickdnn.data.table import TRAIN

from .data_helpers import run, table
from .labeling_helpers import (
    make_prep,
    make_table_set,
    put_labels,
)

pytestmark = pytest.mark.django_db


def apply_step(set_id: int, **params) -> dict:
    return {
        "id": "lab",
        "type": "apply_labels",
        "enabled": True,
        "params": {"label_set": set_id, **params},
    }


def save_steps(client, prep_id: int, steps: list[dict]) -> None:
    response = client.patch(f"/api/data/preps/{prep_id}/", {"steps": steps}, format="json")
    assert response.status_code == 200, response.data


def preview(client, prep_id: int) -> dict:
    response = client.post(f"/api/data/preps/{prep_id}/preview/", {}, format="json")
    assert response.status_code == 200, response.data
    return response.data


@pytest.fixture
def labeled(ada_client):
    prep = make_prep(ada_client)
    label_set = make_table_set(ada_client, prep["id"], key_column="customer")
    return prep, label_set


def test_confirmed_labels_fill_the_target(ada_client, labeled):
    prep, label_set = labeled
    put_labels(
        ada_client,
        label_set["id"],
        [{"item": "c1", "value": "leave"}, {"item": "c4", "value": "stay"}],
    )
    save_steps(ada_client, prep["id"], [apply_step(label_set["id"])])
    result = preview(ada_client, prep["id"])
    report = result["steps"][0]
    assert report["status"] == "ok", report
    assert (
        report["summary"] == "Set 2 confirmed target values. 8 rows still without a target value."
    )
    missing = [i for i in result["readiness"]["issues"] if i["code"] == "target_missing"]
    assert "8 rows have no target value" in missing[0]["message"]


def test_suggestions_only_go_into_training_rows():
    """The pipeline itself: rows set from suggestions are pinned to the training part."""
    n = 200
    source = table({"id": [f"r{i}" for i in range(n)], "x": list(range(n)), "y": [None] * n})
    labels = [[f"r{i}", "a" if i % 2 else "b", "suggested", 0.99] for i in range(n)]
    labels[:20] = [[f"r{i}", "a" if i % 2 else "b", "confirmed", None] for i in range(20)]

    def load(set_id):
        return {"key_column": "id", "target": "y", "task": "classification", "labels": labels}

    result = run(
        source,
        ("apply_labels", {"label_set": 1, "use": "suggestions", "min_confidence": 0.9}),
        settings={"target": "y", "split": {"val": 0.2, "test": 0.2, "seed": 1, "stratify": False}},
        load_labels=load,
    )
    assert result.reports[0]["status"] == "ok", result.reports[0]
    split = result.table.split
    ids = result.table.df["id"].tolist()
    held_out = [ids[i] for i in np.flatnonzero(split != TRAIN)]
    assert held_out, "some rows are held out"
    assert all(int(item[1:]) < 20 for item in held_out)  # only confirmed rows
    assert result.fitted["s1"]["suggested"] == 180


def test_suggestions_below_the_threshold_are_left_out(ada_client, labeled):
    prep, label_set = labeled
    Label.objects.create(
        label_set_id=label_set["id"], item="c1", value="leave", state="suggested", confidence=0.6
    )
    save_steps(
        ada_client, prep["id"], [apply_step(label_set["id"], use="suggestions", min_confidence=0.9)]
    )
    report = preview(ada_client, prep["id"])["steps"][0]
    assert report["fitted"]["written"] == 0


def test_new_labels_make_a_new_dataset_unchanged_ones_reuse_it(ada_client):
    prep = make_prep(ada_client)
    label_set = make_table_set(ada_client, prep["id"], key_column="customer")
    items = ["c1", "c4", "c7", "c10", "c13", "c16", "c19", "c22", "c25", "c28"]
    put_labels(
        ada_client,
        label_set["id"],
        [{"item": item, "value": "leave" if i % 2 else "stay"} for i, item in enumerate(items[:9])],
    )
    steps = [
        apply_step(label_set["id"]),
        {"id": "d", "type": "drop_missing", "enabled": True, "params": {"columns": ["churn"]}},
        {
            "id": "c",
            "type": "drop_columns",
            "enabled": True,
            "params": {"columns": ["customer", "plan", "note"]},
        },
    ]
    save_steps(ada_client, prep["id"], steps)
    first = ada_client.post(f"/api/data/preps/{prep['id']}/export/", {}, format="json")
    assert first.status_code == 201, first.data
    again = ada_client.post(f"/api/data/preps/{prep['id']}/export/", {}, format="json")
    assert again.status_code == 200 and again.data["reused"] is True
    put_labels(ada_client, label_set["id"], [{"item": "c28", "value": "stay"}])
    third = ada_client.post(f"/api/data/preps/{prep['id']}/export/", {}, format="json")
    assert third.status_code == 201 and third.data["id"] != first.data["id"]
    assert Dataset.objects.get(pk=third.data["id"]).info["num_samples"] == 30


def test_the_labels_of_other_accounts_cannot_be_applied(ada_client, mallory_client):
    prep = make_prep(ada_client)
    theirs = make_table_set(ada_client, prep["id"], key_column="customer")
    put_labels(ada_client, theirs["id"], [{"item": "c1", "value": "leave"}])
    mine = make_prep(mallory_client)
    save_steps(mallory_client, mine["id"], [apply_step(theirs["id"])])
    report = preview(mallory_client, mine["id"])["steps"][0]
    assert report["status"] == "error"
    assert "do not exist" in report["error"]


def test_the_pandas_script_does_not_label_new_rows(ada_client, labeled):
    prep, label_set = labeled
    put_labels(ada_client, label_set["id"], [{"item": "c1", "value": "leave"}])
    save_steps(ada_client, prep["id"], [apply_step(label_set["id"])])
    response = ada_client.get(f"/api/data/preps/{prep['id']}/download/?format=python")
    assert response.status_code == 200
    script = response.content.decode()
    assert "Apply labels: only changes the training rows; not applied to new data." in script


def test_apply_labels_is_skipped_for_new_rows():
    from brickdnn.data.frozen import _runs_as_code

    step = {"type": "apply_labels", "status": "ok", "params": {}}
    assert _runs_as_code(step) is False


def test_a_yes_no_target_takes_words_and_numbers():
    """A boolean target column (yes/no in the file) takes true/false, yes/no and 1/0."""
    source = table(
        {"id": ["a", "b", "c", "d"], "y": [True, None, None, None]},
        kinds={"id": "categorical", "y": "boolean"},
    )
    labels = [
        ["b", "no", "confirmed", None],
        ["c", "true", "confirmed", None],
        ["d", "1", "confirmed", None],
    ]

    def load(set_id):
        return {"key_column": "id", "target": "y", "task": "classification", "labels": labels}

    result = run(
        source, ("apply_labels", {"label_set": 1}), settings={"target": "y"}, load_labels=load
    )
    assert result.reports[0]["status"] == "ok", result.reports[0]
    assert result.table.kinds["y"] == "boolean"
    assert [bool(v) for v in result.table.df["y"].tolist()] == [True, False, True, True]
