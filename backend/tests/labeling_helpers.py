"""Fixtures for the labeling tests (labeling.py): a table with missing targets, clients of two
accounts, and label sets made through the API."""

from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

PASSWORD = "correct-horse-battery"


@pytest.fixture
def label_dirs(settings, tmp_path):
    settings.DATA_PREP_DIR = tmp_path / "prepare"
    settings.TRAINING_DIR = tmp_path / "training"
    settings.DATA_PREP_ENABLED = True
    settings.TRAINING_ENABLED = True
    settings.DATA_MAX_UPLOAD_MB = 5
    return tmp_path


@pytest.fixture
def ada(label_dirs):
    return get_user_model().objects.create_user("ada", "ada@example.com", PASSWORD)


@pytest.fixture
def mallory(label_dirs):
    return get_user_model().objects.create_user("mallory", "mallory@example.com", PASSWORD)


def client_of(user) -> APIClient:
    client = APIClient()
    client.force_authenticate(user)
    return client


@pytest.fixture
def ada_client(ada):
    return client_of(ada)


@pytest.fixture
def mallory_client(mallory):
    return client_of(mallory)


def churn_csv(rows: int = 30, missing_every: int = 3) -> bytes:
    """``customer,age,plan,note,churn``; every ``missing_every``-th row has no churn value."""
    lines = ["customer,age,plan,note,churn"]
    for i in range(rows):
        churn = "" if i % missing_every == 0 else ("leave" if i % 2 else "stay")
        plan = "free" if i % 2 else "pro"
        lines.append(f"c{i + 1},{20 + (i * 7) % 50},{plan},note {i},{churn}")
    return ("\n".join(lines) + "\n").encode()


def import_table(client, content: bytes | None = None, filename: str = "churn.csv") -> dict:
    response = client.post(
        "/api/data/sources/",
        {"file": SimpleUploadedFile(filename, content or churn_csv())},
        format="multipart",
    )
    assert response.status_code == 201, response.data
    return response.data


def make_prep(client, settings=None, steps=None) -> dict:
    source = import_table(client)
    body = {"name": "Churn", "source": source["id"], "settings": settings or {"target": "churn"}}
    if steps is not None:
        body["steps"] = steps
    response = client.post("/api/data/preps/", body, format="json")
    assert response.status_code == 201, response.data
    return response.data


def make_table_set(client, prep_id: int, **body) -> dict:
    response = client.post("/api/labeling/sets/", {"prep_id": prep_id, **body}, format="json")
    assert response.status_code == 201, response.data
    return response.data


def put_labels(client, set_id: int, labels: list[dict]):
    return client.put(f"/api/labeling/sets/{set_id}/labels/", {"labels": labels}, format="json")
