"""Labeling images (L3): uploads (with their safety checks), thumbnails behind signed links,
classes, and the training dataset of labeled images."""

from __future__ import annotations

import io
import zipfile
from pathlib import Path

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from brick_dnn_core import labeling, labeling_images
from brick_dnn_core.models import Dataset, Label, LabelSet
from brickdnn.training.datasets import inspect_image_folder, labeled_split, list_image_files

from .labeling_helpers import put_labels

pytestmark = pytest.mark.django_db


def image_bytes(color=(200, 30, 30), size=(12, 10), fmt="PNG", exif: bool = False) -> bytes:
    image = Image.new("RGB", size, color)
    out = io.BytesIO()
    if exif:
        data = Image.Exif()
        data[0x010F] = "SecretCam"  # Make
        data[0x8825] = {2: (52, 31, 0)}  # GPS latitude
        image.save(out, fmt, exif=data.tobytes())
    else:
        image.save(out, fmt)
    return out.getvalue()


def zip_of(entries: dict[str, bytes]) -> bytes:
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        for name, data in entries.items():
            archive.writestr(name, data)
    return out.getvalue()


def upload(client, content: bytes, name="parts.zip", kind="images"):
    return client.post(
        "/api/labeling/sets/",
        {"file": SimpleUploadedFile(name, content), "kind": kind, "name": "Parts"},
        format="multipart",
    )


@pytest.fixture
def parts(ada_client):
    entries = {f"loose/img_{i:02d}.png": image_bytes((i * 10, 0, 0)) for i in range(12)}
    response = upload(ada_client, zip_of(entries))
    assert response.status_code == 201, response.data
    return response.data


# --------------------------------------------------------------------------- #
# Uploads
# --------------------------------------------------------------------------- #


def test_unsorted_images_become_open_items_with_thumbnails(parts, ada_client):
    assert parts["kind"] == "images" and parts["n_items"] == 12
    assert parts["counts"]["open"] == 12 and parts["classes"] == []
    folder = labeling.set_dir(parts["id"])
    assert (folder / "images/loose/img_00.png").is_file()
    assert (folder / "thumbs/loose/img_00.png.jpg").is_file()
    assert LabelSet.objects.get(pk=parts["id"]).size_bytes > 0
    page = ada_client.get(f"/api/labeling/sets/{parts['id']}/items/?limit=2").data
    assert page["items"][0]["item"] == "loose/img_00.png"
    assert page["items"][0]["width"] == 12 and "sig=" in page["items"][0]["thumb"]


def test_class_folders_come_in_as_confirmed_imported_labels(ada_client):
    entries = {f"cats/{i}.png": image_bytes() for i in range(3)}
    entries |= {f"dogs/{i}.jpg": image_bytes(fmt="JPEG") for i in range(2)}
    entries["new.png"] = image_bytes()
    response = upload(ada_client, zip_of(entries))
    assert response.status_code == 201, response.data
    assert [c["name"] for c in response.data["classes"]] == ["cats", "dogs"]
    assert response.data["counts"]["confirmed"] == 5 and response.data["counts"]["open"] == 1
    label = Label.objects.get(item="dogs/0.jpg")
    assert (label.value, label.state, label.source) == ("dogs", "confirmed", "import")


def test_metadata_is_removed(ada_client):
    response = upload(ada_client, image_bytes(fmt="JPEG", exif=True), name="photo.jpg")
    assert response.status_code == 201, response.data
    stored = labeling.set_dir(response.data["id"]) / "images/photo.jpg"
    with Image.open(stored) as image:
        assert not image.getexif()
        assert "exif" not in image.info


@pytest.mark.parametrize(
    "name",
    ["../evil.png", "/etc/evil.png", "a/../../evil.png", "C:/evil.png", "a\\..\\..\\evil.png"],
)
def test_paths_that_leave_the_folder_are_refused(ada_client, label_dirs, name):
    response = upload(ada_client, zip_of({name: image_bytes()}))
    assert response.status_code == 400
    assert "unsafe path" in response.data["detail"]
    assert not LabelSet.objects.exists()
    assert not list(Path(label_dirs).rglob("evil.png"))


def test_zip_bombs_are_refused(ada_client):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", compression=zipfile.ZIP_DEFLATED) as archive:
        archive.writestr("bomb.png", b"\0" * (30 * 1024 * 1024))
    response = upload(ada_client, out.getvalue())
    assert response.status_code == 400
    assert "this is not an image" in response.data["detail"]
    assert not LabelSet.objects.exists()


def test_pixel_bombs_and_fake_images_are_refused(ada_client, monkeypatch):
    monkeypatch.setattr(labeling_images, "MAX_PIXELS", 100)
    response = upload(ada_client, zip_of({"big.png": image_bytes(size=(20, 20))}))
    assert response.status_code == 400 and "too many pixels" in response.data["detail"]
    response = upload(ada_client, zip_of({"fake.png": b"not really a png"}))
    assert response.status_code == 400 and "not an image" in response.data["detail"]


def test_symlinks_and_other_files_are_handled(ada_client):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as archive:
        link = zipfile.ZipInfo("link.png")
        link.external_attr = 0o120777 << 16
        archive.writestr(link, "/etc/passwd")
    assert upload(ada_client, out.getvalue()).status_code == 400
    response = upload(ada_client, zip_of({"notes.txt": b"hello", "x.exe": b"MZ"}))
    assert response.status_code == 400 and "no images" in response.data["detail"]


def test_storage_limits_apply_to_uploads(ada_client, monkeypatch):
    from brick_dnn_core import budgets

    def full(user, adding=0):
        raise budgets.StorageQuotaExceeded("The storage of this account is full.", {})

    monkeypatch.setattr(budgets, "check_storage", full)
    response = upload(ada_client, zip_of({"a.png": image_bytes()}))
    assert response.status_code == 403 and "full" in response.data["detail"]
    assert not LabelSet.objects.exists()


def test_more_images_can_be_added(parts, ada_client):
    response = ada_client.post(
        f"/api/labeling/sets/{parts['id']}/files/",
        {"file": [SimpleUploadedFile("extra.png", image_bytes())]},
        format="multipart",
    )
    assert response.status_code == 200, response.data
    assert response.data["n_items"] == 13


# --------------------------------------------------------------------------- #
# Signed links and ownership
# --------------------------------------------------------------------------- #


def test_signed_links_serve_the_owners_files_only(parts, ada_client, mallory_client):
    page = ada_client.get(f"/api/labeling/sets/{parts['id']}/items/?limit=1").data
    thumb = page["items"][0]["thumb"]
    from rest_framework.test import APIClient

    anonymous = APIClient()
    response = anonymous.get(thumb)
    assert response.status_code == 200
    assert response["Content-Type"] == "image/jpeg"
    assert b"".join(response.streaming_content)[:2] == b"\xff\xd8"
    # The signature names its item: another item, a changed signature or set get nothing.
    assert anonymous.get(thumb.replace("img_00", "img_01")).status_code == 404
    assert anonymous.get(thumb[:-3] + "xyz").status_code == 404
    assert anonymous.get(thumb.replace("img_00.png", "../index.json")).status_code == 404
    # Other users cannot list the items, and their own signature gets nothing.
    assert mallory_client.get(f"/api/labeling/sets/{parts['id']}/items/").status_code == 404
    other = labeling_images.signature(
        LabelSet.objects.get(pk=parts["id"]), _user("mallory"), page["items"][0]["item"]
    )
    forged = thumb.split("sig=")[0] + "sig=" + other
    assert anonymous.get(forged).status_code == 404


def test_links_end_when_the_set_is_gone(parts, ada_client):
    thumb = ada_client.get(f"/api/labeling/sets/{parts['id']}/items/?limit=1").data["items"][0][
        "thumb"
    ]
    assert ada_client.delete(f"/api/labeling/sets/{parts['id']}/").status_code == 204
    assert ada_client.get(thumb).status_code == 404


def _user(name):
    from django.contrib.auth import get_user_model

    return get_user_model().objects.get(username=name)


# --------------------------------------------------------------------------- #
# Classes and labels
# --------------------------------------------------------------------------- #


def test_images_get_classes_of_the_set_only(parts, ada_client):
    set_id = parts["id"]
    response = put_labels(ada_client, set_id, [{"item": "loose/img_00.png", "value": "good"}])
    assert response.status_code == 400 and "no class" in response.data["detail"]
    ada_client.patch(
        f"/api/labeling/sets/{set_id}/",
        {"classes": [{"name": "good"}, {"name": "scratch"}]},
        format="json",
    )
    response = put_labels(ada_client, set_id, [{"item": "loose/img_00.png", "value": "good"}])
    assert response.status_code == 200


# --------------------------------------------------------------------------- #
# The training dataset
# --------------------------------------------------------------------------- #


def label_all(ada_client, set_id: int, count: int = 12) -> None:
    ada_client.patch(
        f"/api/labeling/sets/{set_id}/",
        {"classes": [{"name": "good"}, {"name": "scratch"}]},
        format="json",
    )
    put_labels(
        ada_client,
        set_id,
        [
            {"item": f"loose/img_{i:02d}.png", "value": "good" if i % 2 else "scratch"}
            for i in range(count)
        ],
    )


def test_a_dataset_needs_enough_labels_per_class(parts, ada_client):
    response = ada_client.post(f"/api/labeling/sets/{parts['id']}/export/", {}, format="json")
    assert response.status_code == 400 and "two classes" in response.data["detail"]
    label_all(ada_client, parts["id"], count=6)
    response = ada_client.post(f"/api/labeling/sets/{parts['id']}/export/", {}, format="json")
    assert response.status_code == 400 and "2 more per class" in response.data["detail"]


def test_the_dataset_lists_the_images_without_copying_them(parts, ada_client):
    label_all(ada_client, parts["id"])
    response = ada_client.post(f"/api/labeling/sets/{parts['id']}/export/", {}, format="json")
    assert response.status_code == 201, response.data
    dataset = Dataset.objects.get(pk=response.data["id"])
    assert dataset.kind == "images" and dataset.label_set_id == parts["id"]
    assert dataset.info["class_names"] == ["good", "scratch"]
    assert dataset.info["labels"]["confirmed"] == 12
    assert sum(dataset.info["predefined_split"]) == 12
    assert dataset.size_bytes < 2000  # only labels.csv
    root = Path(dataset_dir(dataset.pk)) / "images"
    classes = list_image_files(root)
    assert sorted(len(v) for v in classes.values()) == [6, 6]
    assert all(path.is_file() for files in classes.values() for path in files)
    # Unchanged: the same dataset again; new labels: a new one.
    again = ada_client.post(f"/api/labeling/sets/{parts['id']}/export/", {}, format="json")
    assert again.status_code == 200 and again.data["reused"] is True
    # The label set cannot be deleted while the dataset uses its images.
    assert ada_client.delete(f"/api/labeling/sets/{parts['id']}/").status_code == 409


def test_suggestions_only_go_into_training_images(parts, ada_client):
    label_all(ada_client, parts["id"], count=10)
    for i in (10, 11):
        Label.objects.create(
            label_set_id=parts["id"],
            item=f"loose/img_{i:02d}.png",
            value="good",
            state="suggested",
            source="model",
            confidence=0.99,
        )
    response = ada_client.post(
        f"/api/labeling/sets/{parts['id']}/export/",
        {"include_suggestions": True, "min_confidence": 0.9},
        format="json",
    )
    assert response.status_code == 201, response.data
    root = Path(dataset_dir(response.data["id"])) / "images"
    split = labeled_split(root)
    suggested = [p for p in split if p.name in ("img_10.png", "img_11.png")]
    assert len(suggested) == 2 and all(split[p] == 0 for p in suggested)
    info = inspect_image_folder(root)
    assert info.predefined_split[0] >= 2


def test_lists_cannot_point_outside_of_the_training_data(tmp_path):
    root = tmp_path / "training/datasets/1/images"
    root.mkdir(parents=True)
    (root / "labels.csv").write_text(
        "path,class,source,state,split\n../../../../x.png,a,human,confirmed,train\n"
    )
    with pytest.raises(Exception, match="outside"):
        list_image_files(root)


def dataset_dir(pk):
    from brick_dnn_core.training_service import dataset_dir as folder

    return folder(pk)
