"""Labeling (L1): label sets of table rows, items, labels, ownership, storage, retention,
the account export and deletion."""

from __future__ import annotations

import io
import json
from datetime import timedelta
from zipfile import ZipFile

import pytest
from django.utils import timezone

from brick_dnn_core import api_tokens, budgets, labeling
from brick_dnn_core.accounts import delete_account, export_account
from brick_dnn_core.models import DataPrep, Label, LabelSet
from brick_dnn_core.retention import purge

from .labeling_helpers import (  # noqa: F401
    ada,
    ada_client,
    label_dirs,
    make_prep,
    make_table_set,
    mallory,
    mallory_client,
    put_labels,
)
from .mail_helpers import email_on  # noqa: F401

pytestmark = pytest.mark.django_db


@pytest.fixture
def prep(ada_client):
    return make_prep(ada_client)


@pytest.fixture
def table_set(ada_client, prep):
    return make_table_set(ada_client, prep["id"], key_column="customer")


# --------------------------------------------------------------------------- #
# Creating and reading
# --------------------------------------------------------------------------- #


def test_a_table_set_counts_rows_with_and_without_a_target(table_set):
    assert table_set["kind"] == "table"
    assert table_set["target"] == "churn" and table_set["task"] == "classification"
    assert [c["name"] for c in table_set["classes"]] == ["leave", "stay"]
    assert [c["key"] for c in table_set["classes"]] == ["1", "2"]
    # 30 rows, every third one without churn.
    assert table_set["counts"] == {
        "total": 30,
        "open": 10,
        "suggested": 0,
        "confirmed": 0,
        "skipped": 0,
        "given": 20,
    }


def test_open_rows_come_with_their_cells(ada_client, table_set):
    response = ada_client.get(f"/api/labeling/sets/{table_set['id']}/items/?state=open&limit=3")
    assert response.status_code == 200
    page = response.data
    assert page["total"] == 10 and page["next_cursor"] == 3
    first = page["items"][0]
    assert first["item"] == "c1" and first["state"] == "open" and first["label"] is None
    assert first["values"]["note"] == "note 0" and first["values"]["churn"] is None


def test_the_key_column_must_name_every_row_once(ada_client, prep):
    response = ada_client.post(
        "/api/labeling/sets/", {"prep_id": prep["id"], "key_column": "plan"}, format="json"
    )
    assert response.status_code == 400
    assert "repeat" in response.data["detail"]


def test_without_a_key_column_rows_are_numbered(ada_client, prep):
    label_set = make_table_set(ada_client, prep["id"])
    page = ada_client.get(f"/api/labeling/sets/{label_set['id']}/items/?state=open").data
    assert [i["item"] for i in page["items"][:2]] == ["0", "3"]


def test_a_new_target_column_makes_every_row_open(ada_client, prep):
    label_set = make_table_set(ada_client, prep["id"], target="risk", task="regression")
    assert label_set["counts"]["open"] == 30 and label_set["classes"] == []
    assert DataPrep.objects.get(pk=prep["id"]).settings["target"] == "risk"
    response = put_labels(ada_client, label_set["id"], [{"item": "0", "value": "0,25"}])
    assert response.status_code == 200, response.data
    assert Label.objects.get(item="0").value == "0.25"
    response = put_labels(ada_client, label_set["id"], [{"item": "1", "value": "high"}])
    assert response.status_code == 400 and "not a number" in response.data["detail"]


# --------------------------------------------------------------------------- #
# Writing labels
# --------------------------------------------------------------------------- #


def test_set_confirm_skip_clear_and_restore(ada_client, table_set):
    set_id = table_set["id"]
    response = put_labels(ada_client, set_id, [{"item": "c1", "value": "leave"}])
    assert response.status_code == 200
    assert response.data["counts"]["confirmed"] == 1 and response.data["counts"]["open"] == 9
    label = Label.objects.get(item="c1")
    assert (label.value, label.state, label.source) == ("leave", "confirmed", "human")
    assert label.updated_by.username == "ada"

    version = LabelSet.objects.get(pk=set_id).version
    put_labels(ada_client, set_id, [{"item": "c4", "action": "skip"}])
    assert LabelSet.objects.get(pk=set_id).version == version + 1
    page = ada_client.get(f"/api/labeling/sets/{set_id}/items/?state=open").data
    assert page["total"] == 8  # skipped items are not open
    put_labels(ada_client, set_id, [{"item": "c1", "action": "clear"}])
    assert not Label.objects.filter(item="c1").exists()
    old = {"value": "stay", "state": "suggested", "source": "model", "confidence": 0.7}
    response = put_labels(ada_client, set_id, [{"item": "c1", "action": "restore", "label": old}])
    assert response.status_code == 200
    label = Label.objects.get(item="c1")
    assert (label.state, label.source, label.confidence) == ("suggested", "model", 0.7)
    # Confirming keeps the source; setting another value remembers the suggestion.
    put_labels(ada_client, set_id, [{"item": "c1", "action": "confirm"}])
    label.refresh_from_db()
    assert (label.state, label.source) == ("confirmed", "model")
    Label.objects.filter(pk=label.pk).update(state="suggested")
    put_labels(ada_client, set_id, [{"item": "c1", "value": "leave"}])
    label.refresh_from_db()
    assert (label.value, label.source, label.suggested_value) == ("leave", "human", "stay")


def test_typing_a_new_value_adds_a_class(ada_client, table_set):
    response = put_labels(ada_client, table_set["id"], [{"item": "c1", "value": "pause"}])
    assert response.status_code == 200
    classes = LabelSet.objects.get(pk=table_set["id"]).classes
    assert [c["name"] for c in classes] == ["leave", "stay", "pause"]


def test_unknown_items_and_too_many_labels_are_refused(ada_client, table_set):
    response = put_labels(ada_client, table_set["id"], [{"item": "nobody", "value": "leave"}])
    assert response.status_code == 400 and "no item" in response.data["detail"]
    many = [{"item": "c1", "value": "leave"}] * 501
    assert put_labels(ada_client, table_set["id"], many).status_code == 400
    assert not Label.objects.exists()


def test_classes_are_renamed_and_merged(ada_client, table_set):
    set_id = table_set["id"]
    put_labels(ada_client, set_id, [{"item": "c1", "value": "leave"}, {"item": "c4", "value": "stay"}])
    response = ada_client.patch(
        f"/api/labeling/sets/{set_id}/",
        {"classes": [{"name": "gone", "renamed_from": "leave"}, {"name": "stay"}]},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert Label.objects.get(item="c1").value == "gone"
    response = ada_client.patch(
        f"/api/labeling/sets/{set_id}/", {"merge": {"from": "gone", "into": "stay"}}, format="json"
    )
    assert response.status_code == 200
    assert [c["name"] for c in response.data["classes"]] == ["stay"]
    assert set(Label.objects.values_list("value", flat=True)) == {"stay"}
    # A class with labels cannot simply disappear.
    response = ada_client.patch(
        f"/api/labeling/sets/{set_id}/", {"classes": [{"name": "other"}]}, format="json"
    )
    assert response.status_code == 400 and "still has labels" in response.data["detail"]


# --------------------------------------------------------------------------- #
# Ownership
# --------------------------------------------------------------------------- #


def test_other_accounts_get_404_for_everything(mallory_client, ada_client, table_set, prep):
    set_id = table_set["id"]
    base = f"/api/labeling/sets/{set_id}/"
    assert mallory_client.get(base).status_code == 404
    assert mallory_client.get(base + "items/").status_code == 404
    assert put_labels(mallory_client, set_id, [{"item": "c1", "value": "leave"}]).status_code == 404
    assert mallory_client.patch(base, {"name": "mine"}, format="json").status_code == 404
    assert mallory_client.delete(base).status_code == 404
    assert mallory_client.get("/api/labeling/sets/").data == []
    # Nor can they label the rows of someone else's preparation.
    response = mallory_client.post("/api/labeling/sets/", {"prep_id": prep["id"]}, format="json")
    assert response.status_code == 404
    assert LabelSet.objects.get(pk=set_id).name == table_set["name"]
    assert not Label.objects.exists()


def test_a_login_is_needed(table_set):
    from rest_framework.test import APIClient

    assert APIClient().get("/api/labeling/sets/").status_code == 401
    assert APIClient().get(f"/api/labeling/sets/{table_set['id']}/").status_code == 401


def test_api_tokens_cannot_confirm_labels(ada, table_set):
    from rest_framework.test import APIClient

    _, key = api_tokens.create_token(ada, "script")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")
    assert client.get(f"/api/labeling/sets/{table_set['id']}/items/").status_code == 200
    response = put_labels(client, table_set["id"], [{"item": "c1", "value": "leave"}])
    assert response.status_code == 403
    assert not Label.objects.exists()


# --------------------------------------------------------------------------- #
# Deleting, storage, retention, export, account deletion
# --------------------------------------------------------------------------- #


def test_a_labeled_preparation_is_not_deleted_with_its_labels(ada_client, table_set, prep):
    response = ada_client.delete(f"/api/data/preps/{prep['id']}/")
    assert response.status_code == 409
    assert ada_client.delete(f"/api/labeling/sets/{table_set['id']}/").status_code == 204
    assert ada_client.delete(f"/api/data/preps/{prep['id']}/").status_code == 204


def test_label_sets_count_as_storage(ada, table_set):
    LabelSet.objects.filter(pk=table_set["id"]).update(size_bytes=1234)
    used = budgets.storage_used(ada)
    assert used["label_sets"] == 1234 and used["total"] >= 1234


def _label_many(label_set_id: int, count: int, ada) -> None:
    Label.objects.bulk_create(
        Label(
            label_set_id=label_set_id,
            item=f"c{i + 1}",
            value="stay",
            state="confirmed",
            updated_by=ada,
        )
        for i in range(count)
    )


def test_unused_label_sets_are_deleted_after_a_warning(ada, table_set, email_on):  # noqa: F811
    set_id = table_set["id"]
    LabelSet.objects.filter(pk=set_id).update(n_items=200)
    _label_many(set_id, 120, ada)
    now = timezone.now()
    old = now - timedelta(days=200)
    LabelSet.objects.filter(pk=set_id).update(last_used_at=old)
    DataPrep.objects.filter(pk=table_set["prep"]).update(updated_at=old)
    DataPrep.objects.get(pk=table_set["prep"]).source.__class__.objects.update(last_used_at=old)
    first = purge(180, 0, now=now)
    assert first.label_sets == 0 and first.label_sets_warned == 1
    assert LabelSet.objects.filter(pk=set_id).exists()
    message = email_on[-1]
    assert message.to == ["ada@example.com"]
    assert "120 confirmed labels" in message.body and f"/data/labels/{set_id}" in message.body
    # Not yet: the warning must be 14 days old.
    assert purge(180, 0, now=now + timedelta(days=5)).label_sets == 0
    later = purge(180, 0, now=now + timedelta(days=15))
    assert later.label_sets == 1 and later.data_sources == 1
    assert not LabelSet.objects.filter(pk=set_id).exists()


def test_small_unused_label_sets_go_without_a_warning(ada, table_set, email_on):  # noqa: F811
    old = timezone.now() - timedelta(days=200)
    LabelSet.objects.update(last_used_at=old)
    DataPrep.objects.update(updated_at=old)
    DataPrep.objects.get().source.__class__.objects.update(last_used_at=old)
    result = purge(180, 0)
    assert result.label_sets == 1 and email_on == []


def test_using_a_label_set_keeps_it(ada_client, table_set):
    old = timezone.now() - timedelta(days=200)
    LabelSet.objects.update(last_used_at=old)
    ada_client.get(f"/api/labeling/sets/{table_set['id']}/")
    assert purge(180, 0).label_sets == 0


def test_the_account_export_has_the_labels(ada, ada_client, table_set):
    put_labels(ada_client, table_set["id"], [{"item": "c1", "value": "leave"}])
    out = io.BytesIO()
    export_account(ada, out)
    with ZipFile(out) as archive:
        sets = json.loads(archive.read("label_sets.json"))
        readme = archive.read("README.txt").decode()
    assert sets[0]["name"] == table_set["name"]
    assert sets[0]["labels"][0] | {"updated_at": None} == {
        "item": "c1",
        "value": "leave",
        "state": "confirmed",
        "source": "human",
        "confidence": None,
        "run": None,
        "origin": "",
        "note": "",
        "suggested_value": None,
        "has_mask": False,
        "updated_by": "ada",
        "updated_at": None,
    }
    assert "label_sets.json" in readme
    assert ada_client.get("/api/auth/account/").data["stored"]["label_sets"] == 1


def test_deleting_the_account_deletes_its_label_sets(ada, table_set, label_dirs):
    folder = labeling.set_dir(table_set["id"])
    folder.mkdir(parents=True)
    (folder / "images").mkdir()
    delete_account(ada)
    assert not LabelSet.objects.exists() and not Label.objects.exists()
