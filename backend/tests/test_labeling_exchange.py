"""Labels in and out (L4): CSV download and import, a ZIP of class folders, the practice set."""

from __future__ import annotations

import csv
import io
import zipfile

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile

from brick_dnn_core import budgets
from brick_dnn_core.models import Label, LabelSet

from .labeling_helpers import make_prep, make_table_set, put_labels
from .test_labeling_images import image_bytes, upload, zip_of

pytestmark = pytest.mark.django_db


def csv_import(client, set_id, text: str, state="suggested"):
    return client.post(
        f"/api/labeling/sets/{set_id}/import/",
        {"file": SimpleUploadedFile("labels.csv", text.encode()), "state": state},
        format="multipart",
    )


@pytest.fixture
def table_set(ada_client):
    prep = make_prep(ada_client)
    return make_table_set(ada_client, prep["id"], key_column="customer")


def test_the_csv_download_has_every_label(ada_client, table_set):
    put_labels(ada_client, table_set["id"], [{"item": "c1", "value": "leave"}])
    Label.objects.create(
        label_set_id=table_set["id"],
        item="c4",
        value="=HYPERLINK()",
        state="suggested",
        source="agent",
        confidence=0.7,
    )
    response = ada_client.get(f"/api/labeling/sets/{table_set['id']}/download/?format=csv")
    assert response.status_code == 200
    assert response["Content-Disposition"].endswith('-labels.csv"')
    rows = list(csv.reader(io.StringIO(response.content.decode("utf-8-sig"))))
    assert rows[0] == ["item", "value", "source", "state", "confidence"]
    assert rows[1] == ["c1", "leave", "human", "confirmed", ""]
    # A value that a spreadsheet would run as a formula stays text.
    assert rows[2] == ["c4", "'=HYPERLINK()", "agent", "suggested", "0.7000"]


def test_importing_a_csv_suggests_and_never_replaces_confirmed_labels(ada_client, table_set):
    set_id = table_set["id"]
    put_labels(ada_client, set_id, [{"item": "c1", "value": "leave"}])
    text = "item;value;confidence\nc1;stay;0,9\nc4;stay;0,8\nc7;pause;\nnobody;stay;\nc10;;\n"
    response = csv_import(ada_client, set_id, text)
    assert response.status_code == 200, response.data
    assert response.data["imported"] == 2
    assert response.data["kept_confirmed"] == 1
    assert response.data["unknown_items"] == 1 and response.data["without_value"] == 1
    assert response.data["new_classes"] == ["pause"]
    assert Label.objects.get(item="c1").value == "leave"
    c4 = Label.objects.get(item="c4")
    assert (c4.state, c4.source, c4.confidence, c4.origin) == (
        "suggested",
        "import",
        0.8,
        "labels.csv",
    )
    # As confirmed labels, they replace.
    response = csv_import(ada_client, set_id, "item,value\nc1,stay\n", state="confirmed")
    assert Label.objects.get(item="c1").value == "stay"


def test_a_round_trip_restores_the_labels(ada_client, table_set):
    set_id = table_set["id"]
    put_labels(
        ada_client, set_id, [{"item": "c1", "value": "leave"}, {"item": "c4", "value": "stay"}]
    )
    exported = ada_client.get(f"/api/labeling/sets/{set_id}/download/?format=csv").content
    Label.objects.all().delete()
    response = csv_import(ada_client, set_id, exported.decode("utf-8-sig"), state="confirmed")
    assert response.data["imported"] == 2
    assert dict(Label.objects.values_list("item", "value")) == {"c1": "leave", "c4": "stay"}


def test_bad_files_are_refused(ada_client, table_set):
    response = csv_import(ada_client, table_set["id"], "a,b\n1,2\n")
    assert response.status_code == 400 and "item and value" in response.data["detail"]
    response = ada_client.post(
        f"/api/labeling/sets/{table_set['id']}/import/",
        {"file": SimpleUploadedFile("x.csv", b"\xff\xfe\x00\x00binary\x00")},
        format="multipart",
    )
    assert response.status_code == 400


def test_others_cannot_import_or_download(mallory_client, table_set):
    assert csv_import(mallory_client, table_set["id"], "item,value\nc1,leave\n").status_code == 404
    assert mallory_client.get(f"/api/labeling/sets/{table_set['id']}/download/").status_code == 404


def test_class_folders_zip_holds_the_confirmed_images(ada_client):
    entries = {f"cats/{i}.png": image_bytes() for i in range(2)}
    entries |= {f"dogs/{i}.png": image_bytes() for i in range(2)}
    entries["loose.png"] = image_bytes()
    created = upload(ada_client, zip_of(entries)).data
    response = ada_client.get(f"/api/labeling/sets/{created['id']}/download/?format=folders")
    assert response.status_code == 200
    data = b"".join(response.streaming_content)
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        names = sorted(archive.namelist())
    assert names == ["cats/0.png", "cats/1.png", "classes.txt", "dogs/0.png", "dogs/1.png"]


def test_the_practice_set_counts_as_storage(ada, ada_client):
    response = ada_client.post("/api/labeling/sets/", {"practice": True}, format="json")
    assert response.status_code == 201, response.data
    data = response.data
    assert data["n_items"] == 300 and data["size_bytes"] > 0
    assert [c["name"] for c in data["classes"]] == ["square", "circle", "triangle"]
    assert data["counts"]["open"] == 300
    assert budgets.storage_used(ada)["label_sets"] == data["size_bytes"]
    assert LabelSet.objects.get(pk=data["id"]).builtin == "shapes"
