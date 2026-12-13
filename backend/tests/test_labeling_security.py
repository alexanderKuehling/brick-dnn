"""Findings of the security review of labeling: approvals, limits, roles and leaks."""
# ruff: noqa: F811 (fixtures are imported from other test modules)

from __future__ import annotations

import pytest
from rest_framework.test import APIClient

from brick_dnn_core import api_tokens, approvals
from brick_dnn_core.models import ApprovalRequest, Label, LabelSet

from .test_labeling_mcp import mcp
from .test_labeling_suggest import images  # noqa: F401

pytestmark = pytest.mark.django_db


ASKS = approvals.Rule(training_cpu_minutes=0, publishing=True, deleting=True)


def agent_of(user, rule: approvals.Rule | None = ASKS, name="Claude"):
    token, key = api_tokens.create_token(user, name)
    if rule is not None:
        approvals.set_rule(user, rule, token=token)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")
    return client


@pytest.fixture
def agent(ada):
    return agent_of(ada)


# --------------------------------------------------------------------------- #
# H1: the approval gates cannot be skipped
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("set_id", ["{pad}{pk}", "0{pk}", "{pk}"])
def test_confirming_with_any_spelling_of_the_id_waits_for_approval(ada, agent, images, set_id):
    Label.objects.create(
        label_set=images, item="img_05.png", value="good", state="suggested", source="agent"
    )
    result = mcp(
        agent,
        "confirm_labels",
        {"id": set_id.format(pad="0" * 20, pk=images.pk), "items": ["img_05.png"]},
    )
    assert Label.objects.get(item="img_05.png").state == "suggested"
    if result.get("isError"):
        assert not ApprovalRequest.objects.exists()
    else:
        assert result["structuredContent"]["approval_required"] is True


def test_deleting_with_a_padded_id_waits_for_approval(ada, agent, images):
    result = mcp(agent, "delete_label_set", {"id": "0" * 20 + str(images.pk)})
    assert LabelSet.objects.filter(pk=images.pk).exists()
    assert result.get("isError") or result["structuredContent"]["approval_required"] is True


def test_a_gate_that_cannot_find_the_set_refuses(ada, agent, images):
    result = mcp(agent, "confirm_labels", {"id": 999999, "items": ["img_05.png"]})
    assert result["isError"] is True and not ApprovalRequest.objects.exists()
