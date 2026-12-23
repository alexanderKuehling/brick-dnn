"""Labeling with assistants (L7): MCP tools, approvals, the activity log, Label Studio."""
# ruff: noqa: F811 (fixtures are imported from another test module)

from __future__ import annotations

import json

import pytest
from rest_framework.test import APIClient

from brick_dnn_core import api_tokens
from brick_dnn_core.models import ApprovalRequest, Label

from .test_labeling_suggest import images  # noqa: F401

pytestmark = pytest.mark.django_db


# --------------------------------------------------------------------------- #
# Assistants (MCP)
# --------------------------------------------------------------------------- #


def mcp(client, name, arguments):
    response = client.post(
        "/api/mcp/",
        {
            "jsonrpc": "2.0",
            "id": 1,
            "method": "tools/call",
            "params": {"name": name, "arguments": arguments},
        },
        format="json",
    )
    return response.json()["result"]


@pytest.fixture
def agent(ada):
    _, key = api_tokens.create_token(ada, "Claude")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")
    return client


def test_an_assistant_proposes_and_never_confirms_without_approval(ada, agent, images):
    result = mcp(
        agent,
        "propose_labels",
        {
            "id": images.pk,
            "labels": [
                {"item": "img_00.png", "value": "good", "confidence": 0.9, "note": "bright"},
                {"item": "img_05.png", "value": "scratch", "note": "dent at the top"},
                {"item": "img_06.png", "value": "nope"},
            ],
        },
    )
    data = result["structuredContent"]
    assert data["proposed"] == 1 and data["kept_confirmed"] == 1
    assert "not a class" in data["problems"][0]
    label = Label.objects.get(item="img_05.png")
    assert (label.state, label.source, label.origin, label.note) == (
        "suggested",
        "agent",
        "Claude",
        "dent at the top",
    )
    # img_00 is confirmed (scratch): the proposal did not touch it.
    assert Label.objects.get(item="img_00.png").value == "scratch"
    assert Label.objects.filter(item="img_00.png", state="confirmed").exists()

    held = mcp(agent, "confirm_labels", {"id": images.pk, "items": ["img_05.png"]})
    assert held["structuredContent"]["approval_required"] is True
    assert Label.objects.get(item="img_05.png").state == "suggested"
    approval = ApprovalRequest.objects.get()
    assert approval.category == "labeling" and approval.tool == "confirm_labels"


def test_confirming_asks_even_without_a_rule(ada, agent, images):
    from brick_dnn_core.models import ApprovalRule

    ApprovalRule.objects.filter(owner=ada).delete()  # a token from before approvals
    Label.objects.create(
        label_set=images,
        item="img_05.png",
        value="good",
        state="suggested",
        source="agent",
        confidence=0.9,
    )
    held = mcp(agent, "confirm_labels", {"id": images.pk, "min_confidence": 0.5})
    assert held["structuredContent"]["approval_required"] is True
    assert Label.objects.get(item="img_05.png").state == "suggested"


def test_approved_confirmation_is_done(ada, ada_client, agent, images):
    Label.objects.create(
        label_set=images, item="img_05.png", value="good", state="suggested", source="agent"
    )
    mcp(agent, "confirm_labels", {"id": images.pk, "items": ["img_05.png"]})
    approval = ApprovalRequest.objects.get()
    response = ada_client.post(f"/api/approvals/{approval.pk}/approve/", {}, format="json")
    assert response.status_code == 200, response.data
    approval.refresh_from_db()
    assert approval.status == "executed", approval.error
    assert Label.objects.get(item="img_05.png").state == "confirmed"


def test_tools_find_only_own_label_sets_and_are_logged(ada, mallory, images):
    from brick_dnn_core.models import AgentAction

    _, key = api_tokens.create_token(mallory, "Other")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")
    result = mcp(client, "get_label_items", {"id": images.pk})
    assert result["isError"] is True and "No such label set" in result["content"][0]["text"]
    result = mcp(
        client,
        "propose_labels",
        {"id": images.pk, "labels": [{"item": "img_05.png", "value": "good"}]},
    )
    assert result["isError"] is True
    assert not Label.objects.filter(source="agent").exists()
    entry = AgentAction.objects.filter(tool="propose_labels").first()
    assert entry is not None and "label set" in entry.summary


def test_items_go_to_assistants_with_thumbnails(ada, agent, images):
    result = mcp(agent, "get_label_items", {"id": images.pk, "images": True, "limit": 2})
    items = result["structuredContent"]["items"]
    assert len(items) == 2 and items[0]["thumbnail_jpeg_base64"].startswith("/9j/")
    result = mcp(agent, "get_label_items", {"id": images.pk, "images": True, "limit": 9})
    assert result["isError"] is True


def test_label_studio_round_trip(ada, ada_client, images):
    exported = ada_client.get(f"/api/labeling/sets/{images.pk}/download/?format=label-studio")
    tasks = json.loads(exported.content)
    assert tasks[0]["annotations"][0]["result"][0]["value"]["choices"] == ["scratch"]
    Label.objects.all().delete()
    # Label Studio names uploads /data/upload/1/<hash>-<file name>.
    for task in tasks:
        task["data"]["image"] = "/data/upload/1/ab12cd-" + task["data"]["image"]
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/import/",
        {"file": _file(json.dumps(tasks).encode(), "export.json"), "state": "confirmed"},
        format="multipart",
    )
    assert response.status_code == 200, response.data
    assert response.data["imported"] == 4
    assert Label.objects.get(item="img_00.png").value == "scratch"


def _file(content: bytes, name: str):
    from django.core.files.uploadedfile import SimpleUploadedFile

    return SimpleUploadedFile(name, content)
