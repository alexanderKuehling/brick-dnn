"""Phase E of labeling: labeling together in a shared project (labeling_team.py)."""

from __future__ import annotations

import pytest
from django.contrib.auth import get_user_model

from brick_dnn_core.models import LabelReview, LabelSet, Project, ProjectMember

from .labeling_helpers import PASSWORD, client_of, put_labels
from .test_labeling_images import image_bytes, upload, zip_of

pytestmark = pytest.mark.django_db


@pytest.fixture
def team(ada, mallory, ada_client):
    """Ada's images, shared in her project with Bob (editor) and Vera (viewer); Mallory is
    in no project."""
    users = get_user_model().objects
    bob = users.create_user("bob", "bob@example.com", PASSWORD)
    vera = users.create_user("vera", "vera@example.com", PASSWORD)
    project = Project.objects.create(owner=ada, name="Parts team")
    ProjectMember.objects.create(project=project, user=bob, role="editor")
    ProjectMember.objects.create(project=project, user=vera, role="viewer")
    entries = {f"img_{i:02d}.png": image_bytes((20 * i, 0, 0)) for i in range(8)}
    created = upload(ada_client, zip_of(entries)).data
    ada_client.patch(
        f"/api/labeling/sets/{created['id']}/",
        {"classes": [{"name": "good"}, {"name": "scratch"}]},
        format="json",
    )
    label_set = LabelSet.objects.get(pk=created["id"])
    return {
        "set": label_set,
        "project": project,
        "bob": client_of(bob),
        "vera": client_of(vera),
    }


def share(ada_client, team, shared=True):
    return ada_client.post(
        f"/api/labeling/sets/{team['set'].pk}/share/",
        {"project_id": team["project"].pk, "shared": shared},
        format="json",
    )


def test_members_see_a_shared_set_editors_label_it(ada_client, mallory_client, team):
    url = f"/api/labeling/sets/{team['set'].pk}/"
    assert team["bob"].get(url).status_code == 404  # not shared yet
    assert share(ada_client, team).data["shared_in"][0]["name"] == "Parts team"
    data = team["bob"].get(url).data
    assert (data["role"], data["owner"]) == ("editor", "ada")
    assert team["vera"].get(url).data["role"] == "viewer"
    assert mallory_client.get(url).status_code == 404
    label = [{"item": "img_01.png", "action": "set", "value": "good"}]
    assert put_labels(team["bob"], team["set"].pk, label).status_code == 200
    assert put_labels(team["vera"], team["set"].pk, label).status_code == 403
    assert put_labels(mallory_client, team["set"].pk, label).status_code == 404
    # The images of the page are signed for the member and open for them only.
    page = team["vera"].get(url + "items/?state=all").data["items"]
    thumb = page[0]["thumb"]
    assert team["vera"].get(thumb).status_code == 200
    # Owner only: deleting, sharing, assigning, datasets, suggestions.
    assert team["bob"].delete(url).status_code == 403
    assert team["bob"].post(url + "export/", {}, format="json").status_code == 403
    assert (
        team["bob"]
        .post(url + "assign/", {"username": "bob", "count": 2}, format="json")
        .status_code
        == 403
    )
    # Taken out of the project: gone for the members.
    share(ada_client, team, shared=False)
    assert team["bob"].get(url).status_code == 404


def test_items_are_assigned_and_filtered(ada_client, team):
    share(ada_client, team)
    url = f"/api/labeling/sets/{team['set'].pk}/"
    result = ada_client.post(url + "assign/", {"username": "bob", "count": 3}, format="json").data
    assert result["assigned"] == 3
    bob = next(p for p in result["people"] if p["username"] == "bob")
    assert (bob["assigned"], bob["done"]) == (3, 0)
    assert result["unassigned_open"] == 5
    mine = team["bob"].get(url + "items/?state=all&assigned=me").data["items"]
    assert [entry["item"] for entry in mine] == ["img_00.png", "img_01.png", "img_02.png"]
    # Viewers and strangers cannot be given items.
    refused = ada_client.post(url + "assign/", {"username": "vera", "count": 1}, format="json")
    assert refused.status_code == 400
    back = ada_client.post(
        url + "assign/", {"username": None, "items": ["img_00.png"]}, format="json"
    ).data
    assert next(p for p in back["people"] if p["username"] == "bob")["assigned"] == 2


def test_second_opinions_and_agreement(ada_client, team):
    share(ada_client, team)
    url = f"/api/labeling/sets/{team['set'].pk}/"
    put_labels(
        ada_client,
        team["set"].pk,
        [
            {"item": f"img_{i:02d}.png", "action": "set", "value": "good" if i < 4 else "scratch"}
            for i in range(8)
        ],
    )
    pending = team["bob"].get(url + "items/?state=all&review=pending").data["total"]
    assert pending == 8
    for i in range(8):
        value = "good" if i < 4 else "scratch"
        if i == 7:
            value = "good"  # Bob disagrees once
        response = team["bob"].post(
            url + "review/", {"item": f"img_{i:02d}.png", "value": value}, format="json"
        )
        assert response.status_code == 200, response.data
    assert team["bob"].get(url + "items/?state=all&review=pending").data["total"] == 0
    # Ada cannot give a second opinion on her own labels; viewers give none.
    own = ada_client.post(url + "review/", {"item": "img_00.png", "value": "good"}, format="json")
    assert own.status_code == 400
    assert (
        team["vera"].post(url + "review/", {"item": "img_00.png", "value": "good"}).status_code
        == 403
    )
    agreement = ada_client.get(url + "team/").data["agreement"]
    assert agreement["reviewed"] == 8 and agreement["agreement"] == 0.875
    assert agreement["kappa"] == 0.75
    assert agreement["pairs"][0]["labeler"] == "ada" and agreement["pairs"][0]["reviewer"] == "bob"
    assert agreement["disagreements"] == [
        {"item": "img_07.png", "label": "scratch", "by": "ada", "review": "good", "reviewer": "bob"}
    ]
    assert LabelReview.objects.count() == 8


def test_deleting_a_member_takes_their_second_opinions(ada_client, team):
    share(ada_client, team)
    put_labels(
        ada_client, team["set"].pk, [{"item": "img_00.png", "action": "set", "value": "good"}]
    )
    team["bob"].post(
        f"/api/labeling/sets/{team['set'].pk}/review/",
        {"item": "img_00.png", "value": "good"},
        format="json",
    )
    get_user_model().objects.get(username="bob").delete()
    assert LabelReview.objects.count() == 0
