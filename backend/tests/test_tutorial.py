"""The first-steps tutorial of the web app: who gets it, and ending it."""

from __future__ import annotations

from importlib import import_module

import pytest
from django.apps import apps
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from brick_dnn_core.api_tokens import create_token
from brick_dnn_core.models import UserProfile

from .test_account import PASSWORD, ada, login  # noqa: F401 (fixture)

pytestmark = pytest.mark.django_db

User = get_user_model()


def sign_up(name: str = "grace") -> APIClient:
    client = APIClient()
    response = client.post(
        "/api/auth/register/",
        {"username": name, "email": f"{name}@example.com", "password": PASSWORD},
        format="json",
    )
    assert response.status_code == 201, response.data
    assert response.data["user"]["tutorial_due"] is True
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
    return client


def test_a_new_account_gets_the_tutorial_until_it_ends():
    client = sign_up()
    assert client.get("/api/auth/me/").data["tutorial_due"] is True
    # Logging in again (another device) does not end it.
    other, _ = login("grace")
    assert other.get("/api/auth/me/").data["tutorial_due"] is True

    response = client.post("/api/auth/account/tutorial/", {}, format="json")
    assert response.status_code == 200, response.data
    assert response.data["tutorial_due"] is False
    assert response.data["tutorial_exit"] == "completed"
    assert client.get("/api/auth/me/").data["tutorial_due"] is False
    assert other.get("/api/auth/me/").data["tutorial_due"] is False
    profile = UserProfile.objects.get(user__username="grace")
    assert profile.tutorial_completed_at is not None


def test_how_it_ended_is_kept_once():
    client = sign_up()
    response = client.post("/api/auth/account/tutorial/", {"exit": "connect_agent"}, format="json")
    assert response.data["tutorial_exit"] == "connect_agent"
    first = UserProfile.objects.get(user__username="grace").tutorial_completed_at
    # Ending it again (another tab) changes nothing.
    response = client.post("/api/auth/account/tutorial/", {"exit": "skipped"}, format="json")
    assert response.status_code == 200
    profile = UserProfile.objects.get(user__username="grace")
    assert (profile.tutorial_completed_at, profile.tutorial_exit) == (first, "connect_agent")


def test_unknown_ends_are_refused():
    client = sign_up()
    response = client.post("/api/auth/account/tutorial/", {"exit": "bored"}, format="json")
    assert response.status_code == 400
    assert client.get("/api/auth/me/").data["tutorial_due"] is True


def test_accounts_without_a_sign_up_do_not_get_it(ada):  # noqa: F811
    # Created by the operator (or before the tutorial): the profile counts as done.
    client, _ = login("ada")
    assert client.get("/api/auth/me/").data["tutorial_due"] is False
    assert UserProfile.objects.get(user=ada).tutorial_completed_at is not None


def test_staff_members_never_get_it():
    sign_up("admin")
    User.objects.filter(username="admin").update(is_staff=True)
    client, _ = login("admin")
    assert client.get("/api/auth/me/").data["tutorial_due"] is False


def test_only_a_website_login_ends_it():
    sign_up()
    _, key = create_token(User.objects.get(username="grace"), name="script")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")
    assert client.post("/api/auth/account/tutorial/", {}, format="json").status_code == 403
    assert APIClient().post("/api/auth/account/tutorial/", {}, format="json").status_code == 401
    assert UserProfile.objects.get(user__username="grace").tutorial_completed_at is None


def test_the_migration_marks_existing_accounts_as_done(ada):  # noqa: F811
    """What 0028 does: accounts that exist when it runs never get the tutorial."""
    sign_up()
    UserProfile.objects.filter(user=ada).update(tutorial_completed_at=None)
    migration = import_module("brick_dnn_core.migrations.0028_first_steps_tutorial")
    migration.mark_existing_accounts(apps, None)
    assert not UserProfile.objects.filter(tutorial_completed_at__isnull=True).exists()


def test_plans_say_how_much_compute_comes_before_the_email_is_confirmed(settings):
    """The tutorial names it (read from the plans, not written into the app)."""
    from brick_dnn_core.budgets import Plan

    plan = Plan(key="free", name="Free", cpu_hours_per_month=1, cpu_minutes_unconfirmed=10)
    settings.EMAIL_ENABLED = True
    assert plan.to_dict()["cpu_minutes_unconfirmed"] == 10
    # Without e-mail nobody can confirm an address: the whole allowance applies.
    settings.EMAIL_ENABLED = False
    assert plan.to_dict()["cpu_minutes_unconfirmed"] is None
