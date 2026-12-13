"""Phase E: the pretrained model for photo groups (embedding_model.py). The tests never
download it: they save a model of the same architecture with random weights."""

from __future__ import annotations

import io

import numpy as np
import pytest
import torch
from django.core.management import CommandError, call_command

from brick_dnn_core import embedding_model, labeling_jobs
from brick_dnn_core.models import LabelJob, LabelSet

from .test_labeling_images import image_bytes, upload, zip_of

pytestmark = pytest.mark.django_db


@pytest.fixture
def model(settings, tmp_path, monkeypatch):
    """Random weights of DINOv2 ViT-S/14 where the server keeps the model, checksum pinned."""
    settings.DATA_DIR = tmp_path
    torch.manual_seed(0)
    path = embedding_model.model_path()
    path.parent.mkdir(parents=True)
    torch.save(embedding_model.build().state_dict(), path)
    settings.EMBEDDING_MODEL_SHA256 = embedding_model.file_checksum(path)
    monkeypatch.setattr(embedding_model, "_model", None)
    monkeypatch.setattr(embedding_model, "_checked", None)
    monkeypatch.setattr(embedding_model, "SIDE", 56)  # small images keep the test fast
    return path


@pytest.fixture
def photos(ada_client):
    entries = {
        f"p_{i}.png": image_bytes((200 if i % 2 else 20, 60, 90), size=(30, 20)) for i in range(6)
    }
    return LabelSet.objects.get(pk=upload(ada_client, zip_of(entries)).data["id"])


def test_without_a_pinned_checksum_the_model_is_not_used(settings, model):
    settings.EMBEDDING_MODEL_SHA256 = ""
    assert not embedding_model.available()
    settings.EMBEDDING_MODEL_SHA256 = "0" * 64
    embedding_model._checked = None
    assert not embedding_model.available()


def test_photos_become_unit_vectors_once(model, photos, monkeypatch):
    items = ["p_0.png", "p_1.png", "p_2.png"]
    vectors = embedding_model.embed(photos, items)
    assert vectors.shape == (3, embedding_model.DIMENSIONS)
    assert np.allclose(np.linalg.norm(vectors, axis=1), 1, atol=1e-5)
    # The second time they come from the set's cache, without the model.
    monkeypatch.setattr(embedding_model, "load", lambda: pytest.fail("computed again"))
    assert np.allclose(embedding_model.embed(photos, items), vectors)


def test_groups_of_photos_use_the_pretrained_model(model, photos, ada_client, monkeypatch):
    monkeypatch.setattr(labeling_jobs, "launch", lambda job: labeling_jobs.run_job(job.pk))
    insights = ada_client.get(f"/api/labeling/sets/{photos.pk}/insights/").data
    assert insights["pretrained"] is True
    response = ada_client.post(
        f"/api/labeling/sets/{photos.pk}/jobs/", {"kind": "groups", "count": 2}, format="json"
    )
    job = LabelJob.objects.get(pk=response.data["id"])
    assert job.status == "completed", job.message
    assert job.result["embedding"] == "pretrained"


def test_asking_for_the_model_where_it_is_missing(photos, ada_client, settings, tmp_path):
    settings.DATA_DIR = tmp_path
    response = ada_client.post(
        f"/api/labeling/sets/{photos.pk}/jobs/",
        {"kind": "groups", "embedding": "pretrained"},
        format="json",
    )
    assert response.status_code == 400
    assert ada_client.get(f"/api/labeling/sets/{photos.pk}/insights/").data["pretrained"] is False


class Answer(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False


def test_the_download_keeps_only_a_file_with_the_pinned_checksum(settings, tmp_path, monkeypatch):
    settings.DATA_DIR = tmp_path
    payload = b"weights" * 1000
    monkeypatch.setattr("urllib.request.urlopen", lambda url, timeout=None: Answer(payload))
    settings.EMBEDDING_MODEL_SHA256 = ""
    with pytest.raises(CommandError, match="SHA-256"):
        call_command("fetch_embedding_model")
    assert not embedding_model.model_path().exists()
    settings.EMBEDDING_MODEL_SHA256 = "1" * 64
    with pytest.raises(CommandError, match="nothing was kept"):
        call_command("fetch_embedding_model")
    import hashlib

    settings.EMBEDDING_MODEL_SHA256 = hashlib.sha256(payload).hexdigest()
    call_command("fetch_embedding_model")
    assert embedding_model.model_path().read_bytes() == payload
    assert not list(embedding_model.model_path().parent.glob("*.part"))
