"""Phase C of labeling (concept 4): groups (L8), rules (L9), wrong labels (L10) and
semi-supervised suggestions (L11)."""

from __future__ import annotations

import pytest

from brick_dnn_core import labeling_jobs
from brick_dnn_core.models import Label, LabelJob, LabelSet

from .labeling_helpers import make_prep, make_table_set, put_labels
from .test_labeling_images import image_bytes, upload, zip_of

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def at_once(monkeypatch):
    """Jobs run right away (as their process would)."""
    monkeypatch.setattr(labeling_jobs, "launch", lambda job: labeling_jobs.run_job(job.pk))


@pytest.fixture
def images(ada_client):
    # Two kinds of images: red ones and blue ones, in two sizes.
    entries = {}
    for i in range(16):
        color = (220, 20 + i, 20) if i % 2 else (20, 20 + i, 220)
        entries[f"img_{i:02d}.png"] = image_bytes(color, size=(24, 20))
    created = upload(ada_client, zip_of(entries)).data
    ada_client.patch(
        f"/api/labeling/sets/{created['id']}/",
        {"classes": [{"name": "red"}, {"name": "blue"}]},
        format="json",
    )
    put_labels(
        ada_client,
        created["id"],
        [
            {"item": f"img_{i:02d}.png", "action": "set", "value": "red" if i % 2 else "blue"}
            for i in range(6)
        ],
    )
    return LabelSet.objects.get(pk=created["id"])


def start(client, label_set, **body):
    return client.post(f"/api/labeling/sets/{label_set.pk}/jobs/", body, format="json")


def test_groups_of_similar_images_filter_and_order_the_items(ada_client, images):
    response = start(ada_client, images, kind="groups", count=2)
    assert response.status_code == 202, response.data
    job = LabelJob.objects.get(pk=response.data["id"])
    assert job.status == "completed", job.message
    insights = ada_client.get(f"/api/labeling/sets/{images.pk}/insights/").data
    groups = insights["groups"]
    assert groups["embedding"] == "pixels" and len(groups["summary"]) == 2
    assert sorted(g["size"] for g in groups["summary"]) == [8, 8]
    assert {g["majority"] for g in groups["summary"]} == {"red", "blue"}
    red = next(g["group"] for g in groups["summary"] if g["majority"] == "red")
    page = ada_client.get(f"/api/labeling/sets/{images.pk}/items/?group={red}&limit=50").data
    assert len(page["items"]) == 8
    assert all(int(entry["item"][4:6]) % 2 == 1 for entry in page["items"])
    mixed = ada_client.get(f"/api/labeling/sets/{images.pk}/items/?order=diversity&limit=4").data
    odd = [int(entry["item"][4:6]) % 2 for entry in mixed["items"]]
    assert odd in ([0, 1, 0, 1], [1, 0, 1, 0])


def test_groups_of_table_rows_compare_their_columns(ada_client):
    prep = make_prep(ada_client)
    table = LabelSet.objects.get(pk=make_table_set(ada_client, prep["id"])["id"])
    response = start(ada_client, table, kind="groups")
    assert response.status_code == 202
    assert LabelJob.objects.get(pk=response.data["id"]).status == "completed"
    groups = ada_client.get(f"/api/labeling/sets/{table.pk}/insights/").data["groups"]
    assert groups["embedding"] == "columns" and len(groups["summary"]) >= 2


def test_phase_c_needs_own_data_and_sensible_arguments(ada_client, mallory_client, images):
    assert start(mallory_client, images, kind="groups").status_code == 404
    assert mallory_client.get(f"/api/labeling/sets/{images.pk}/insights/").status_code == 404
    assert start(ada_client, images, kind="mine").status_code == 400
    assert start(ada_client, images, kind="groups", count=500).status_code == 400
    assert (
        ada_client.get(f"/api/labeling/sets/{images.pk}/items/?group=1").status_code == 400
    )  # no groups yet


def test_rules_suggest_open_rows_and_report_coverage_and_contradictions(ada_client):
    prep = make_prep(ada_client)
    table = LabelSet.objects.get(
        pk=make_table_set(ada_client, prep["id"], key_column="customer")["id"]
    )
    url = f"/api/labeling/sets/{table.pk}/rules/"
    rules = [
        {
            "name": "Free",
            "value": "leave",
            "conditions": [{"column": "plan", "op": "==", "value": "free"}],
        },
        {
            "name": "Young",
            "value": "stay",
            "conditions": [{"column": "age", "op": "<", "value": 30}],
        },
    ]
    preview = ada_client.put(url, {"rules": rules}, format="json")
    assert preview.status_code == 200, preview.data
    assert [r["matches"] for r in preview.data["rules"]] == [
        15,
        preview.data["rules"][1]["matches"],
    ]
    assert preview.data["rules"][0]["accuracy"] == 1.0  # every free row with a value leaves
    assert preview.data["contradictions"] > 0
    assert LabelSet.objects.get(pk=table.pk).rules[0]["name"] == "Free"
    # Only the rows without a target value get suggestions (10 of 30), never given ones.
    done = ada_client.put(url, {"rules": rules, "apply": True}, format="json").data
    assert 0 < done["suggested"] <= 10
    assert done["counts"]["given"] == 20
    label = Label.objects.filter(label_set=table, source="rule").first()
    assert label.state == "suggested" and label.origin in ("Free", "Young")
    # Bad rules are refused, others' sets are not found.
    bad = [{"value": "x", "conditions": [{"column": "nope", "op": "==", "value": 1}]}]
    assert ada_client.put(url, {"rules": bad}, format="json").status_code == 400
    assert ada_client.get(url).data["saved"][0]["name"] == "Free"


def test_others_cannot_read_or_change_rules(ada_client, mallory_client):
    prep = make_prep(ada_client)
    table = make_table_set(ada_client, prep["id"])
    url = f"/api/labeling/sets/{table['id']}/rules/"
    assert mallory_client.get(url).status_code == 404
    assert mallory_client.put(url, {"rules": []}, format="json").status_code == 404


def test_the_search_for_wrong_labels_finds_a_red_image_labeled_blue(ada_client, images):
    labels = [
        {"item": f"img_{i:02d}.png", "action": "set", "value": "red" if i % 2 else "blue"}
        for i in range(16)
    ]
    labels[7]["value"] = "blue"  # a red image
    put_labels(ada_client, images.pk, labels)
    response = start(ada_client, images, kind="errors")
    job = LabelJob.objects.get(pk=response.data["id"])
    assert job.status == "completed", job.message
    errors = ada_client.get(f"/api/labeling/sets/{images.pk}/insights/").data["errors"]
    assert errors["checked"] == 16
    assert [entry["item"] for entry in errors["flagged"]] == ["img_07.png"]
    assert errors["flagged"][0]["model"] == "red"
    page = ada_client.get(f"/api/labeling/sets/{images.pk}/items/?flagged=1").data
    assert [entry["item"] for entry in page["items"]] == ["img_07.png"]


def test_the_search_for_wrong_labels_needs_two_labels_of_two_classes(ada_client, images):
    put_labels(
        ada_client,
        images.pk,
        [{"item": item, "action": "clear"} for item in ("img_00.png", "img_02.png")],
    )
    response = start(ada_client, images, kind="errors")
    job = LabelJob.objects.get(pk=response.data["id"])
    assert job.status == "failed" and "two" in job.message


def test_conflicting_rows_of_a_table_are_listed(ada_client):
    prep = make_prep(ada_client)
    table = LabelSet.objects.get(pk=make_table_set(ada_client, prep["id"])["id"])
    rows = [f"{i}" for i in range(30)]
    open_rows = [r for r in rows if int(r) % 3 == 0]
    put_labels(
        ada_client,
        table.pk,
        [
            {"item": r, "action": "set", "value": "stay" if k % 2 else "leave"}
            for k, r in enumerate(open_rows)
        ],
    )
    response = start(ada_client, table, kind="errors")
    assert LabelJob.objects.get(pk=response.data["id"]).status == "completed"
    errors = ada_client.get(f"/api/labeling/sets/{table.pk}/insights/").data["errors"]
    assert errors["checked"] == len(open_rows)
    assert isinstance(errors["conflicts"], list)


@pytest.mark.parametrize("method", ["spreading", "self_training"])
def test_semi_supervised_suggestions_for_the_open_images(ada_client, images, method):
    response = start(ada_client, images, kind="semi", method=method)
    job = LabelJob.objects.get(pk=response.data["id"])
    assert job.status == "completed", job.message
    assert job.result["suggested"] == 10
    suggested = Label.objects.filter(label_set=images, state="suggested")
    assert suggested.count() == 10
    assert all(
        label.value == ("red" if int(label.item[4:6]) % 2 else "blue") for label in suggested
    )
    assert {label.source for label in suggested} == {"group" if method == "spreading" else "model"}
    # Confirmed labels stay.
    assert Label.objects.filter(label_set=images, state="confirmed").count() == 6


def test_semi_supervised_needs_a_known_method(ada_client, images):
    assert start(ada_client, images, kind="semi", method="magic").status_code == 400
