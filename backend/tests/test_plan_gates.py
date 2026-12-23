"""What plans gate (budgets.plan_limit, has_feature) and the plan bought for some months.

The plans are brickdnn.com's as the owner approved them, read from
deploy/sites/brickdnn.com/settings.env, so these tests also check that file. ``selling``
switches paid plans on; without them (``site``) no gate applies. Enforced on the server for
the web app, the REST API and MCP; what an account or a network has above a limit stays.
"""

# ruff: noqa: F811 (fixtures are imported from other test modules)

from __future__ import annotations

import json
from datetime import datetime, timedelta
from datetime import timezone as dt_timezone
from pathlib import Path

import pytest
from django.contrib.auth import get_user_model
from django.core.exceptions import ImproperlyConfigured
from django.utils import timezone
from rest_framework.test import APIClient

from brick_dnn_core import billing, budgets, predict_files, recovery
from brick_dnn_core.api_tokens import create_token
from brick_dnn_core.models import (
    BillingEvent,
    Project,
    ProjectMember,
    RunComparison,
    TrainingRun,
    UserProfile,
)

from .fake_paddle import FakePaddle
from .test_billing import SECRET, notify, post_event  # noqa: F401
from .test_budgets import (  # noqa: F401 (fixtures)
    QUICK,
    ada,
    controlled,
    limits,
    spend,
    start,
    started,
    token_client,
    web,
)
from .test_mcp import call
from .test_training_api import DEMO_GRAPH, RANDOM, training_dir  # noqa: F401

pytestmark = pytest.mark.django_db

User = get_user_model()
SITE_ENV = (
    Path(__file__).resolve().parents[2] / "deploy" / "sites" / "brickdnn.com" / "settings.env"
)
PASSWORD = "correct-horse-battery"
SEARCH = {"method": "random", "space": {"learning_rate": {"min": 0.001, "max": 0.1}}}


def site_setting(name: str) -> str:
    for line in SITE_ENV.read_text(encoding="utf-8").splitlines():
        if line.startswith(f"{name}="):
            return line.split("=", 1)[1].strip()
    raise AssertionError(f"{name} is not in {SITE_ENV}")


@pytest.fixture
def site(limits):
    """The plans of brickdnn.com, paid plans still off."""
    limits.PLANS = json.loads(site_setting("BRICKDNN_PLANS"))
    limits.DEFAULT_PLAN = site_setting("BRICKDNN_DEFAULT_PLAN")
    limits.TRAINING_MAX_RUNS = 5
    limits.PUBLIC_URL = "https://brickdnn.com"
    limits.PADDLE_ENV = ""
    limits.EMAIL_ENABLED = False
    return limits


@pytest.fixture
def selling(site, monkeypatch):
    """brickdnn.com with paid plans, yearly prices and the semester pass switched on."""
    site.PADDLE_ENV = "sandbox"
    site.PADDLE_CLIENT_TOKEN = "test_0123456789abcdef"
    site.PADDLE_API_KEY = "pdl_sdbx_apikey_secret"
    site.PADDLE_WEBHOOK_SECRETS = [SECRET]
    site.PADDLE_PRICES = "starter=pri_starter,plus=pri_plus,pro=pri_pro"
    site.PADDLE_PRICES_YEARLY = "starter=pri_starter_year,plus=pri_plus_year,pro=pri_pro_year"
    site.PADDLE_PRICES_PASS = "starter=pri_starter_pass"
    site.PADDLE_OVERAGE_PRODUCT = "pro_overage"
    site.PADDLE_GRACE_DAYS = 7
    site.PADDLE_WEBHOOK_TOLERANCE = 300
    fake = FakePaddle()
    monkeypatch.setattr(billing, "client", lambda cfg=None: fake)
    site.paddle = fake
    return site


def client_of(user) -> APIClient:
    client = APIClient()
    client.force_authenticate(user)
    return client


# --------------------------------------------------------------------------- #
# The plans of brickdnn.com
# --------------------------------------------------------------------------- #


def test_the_plans_of_brickdnn_com(site):
    plans = budgets.plans()
    assert list(plans) == ["free", "starter", "plus", "pro"]
    free, starter, plus, pro = plans.values()
    # Prices per month and per year, and the semester pass of Starter.
    assert [p.price for p in plans.values()] == [0, 9, 24, 69]
    assert [p.price_per_year for p in plans.values()] == [None, 90, 240, 690]
    assert (starter.pass_price, starter.pass_months) == (39, 6)
    assert all(p.pass_price is None for p in (free, plus, pro))
    # Compute, the most per training, storage.
    assert [p.cpu_hours_per_month for p in plans.values()] == [1, 12, 40, 120]
    assert [p.cpu_minutes_per_run for p in plans.values()] == [15, 60, 180, 360]
    assert [p.storage_gb for p in plans.values()] == [0.5, 3, 10, 25]
    assert [p.overage_price_per_cpu_hour for p in plans.values()] == [None, 0.8, 0.7, 0.5]
    assert free.cpu_minutes_unconfirmed == 10
    # The queue: Plus before Starter and Free, Pro first.
    assert [p.priority for p in plans.values()] == [0, 0, 1, 2]
    assert [p.concurrent_trainings for p in plans.values()] == [1, 1, 1, 2]
    # What plans gate.
    assert [p.limit("search_trials") for p in plans.values()] == [5, 20, None, None]
    assert [p.limit("predict_file_rows") for p in plans.values()] == [10_000] + [1_000_000] * 3
    # Labeling: items one suggestion run predicts (labeling_jobs.py).
    assert [p.limit("label_suggest_items") for p in plans.values()] == [
        2_000,
        20_000,
        100_000,
        200_000,
    ]
    assert [p.limit("external_runs_per_month") for p in plans.values()] == [10, 200, None, None]
    assert [p.limit("collaborators") for p in plans.values()] == [1, 3, 10, None]
    assert free.features == ()
    assert all(p.features == ("share_comparisons",) for p in (starter, plus, pro))
    # Agents may do on every plan what the web app may: no plan lists agent_write.
    assert not any("agent_write" in p.features for p in plans.values())
    assert [p.support for p in plans.values()] == [
        "docs",
        "email",
        "email_preferred",
        "email_1_day",
    ]
    assert budgets.default_plan().key == "free"


def test_the_site_can_be_switched_on_with_its_prices(selling):
    cfg = billing.config()
    assert cfg.enabled, cfg.problems
    info = billing.info()
    assert info["yearly"] is True
    offered = {plan["key"]: plan for plan in info["plans"]}
    assert offered["starter"]["price_per_year"] == 90
    assert offered["starter"]["pass"] == {"price": 39, "months": 6}
    assert offered["plus"]["pass"] is None and offered["free"]["pass"] is None
    assert offered["pro"]["support"] == "email_1_day"
    # Teams and courses are named, not sold here.
    selling.PLANS_ON_REQUEST = json.loads(site_setting("BRICKDNN_PLANS_ON_REQUEST"))
    assert billing.info()["on_request"] == [
        {"key": "team", "price": 149, "seats": 5},
        {"key": "course", "price": None, "seats": None},
    ]
    assert offered["free"]["limits"]["search_trials"] == 5


def test_bad_gates_are_reported(site):
    site.PLANS = {**site.PLANS, "plus": {**site.PLANS["plus"], "limits": ["search_trials"]}}
    with pytest.raises(ImproperlyConfigured, match="limits of plan 'plus' must be an object"):
        budgets.plans()
    site.PLANS = {**site.PLANS, "plus": {"name": "Plus", "pass_price": 10}}
    with pytest.raises(ImproperlyConfigured, match="needs pass_price and pass_months together"):
        budgets.plans()


def test_a_pass_needs_its_amount_and_its_price(selling):
    selling.PADDLE_PRICES_PASS = "plus=pri_plus_pass,gold=pri_gold_pass"
    problems = " ".join(billing.config().problems)
    assert "the plan 'plus' has no pass_price and pass_months in BRICKDNN_PLANS" in problems
    assert "'gold' has no monthly price in BRICKDNN_PADDLE_PRICES" in problems


# --------------------------------------------------------------------------- #
# No gates without paid plans
# --------------------------------------------------------------------------- #


def test_a_server_that_sells_nothing_has_no_gates(site, web, ada, controlled):
    assert budgets.gates_on() is False
    assert budgets.plan_limit(ada, "search_trials") is None
    assert budgets.has_feature(ada, "agent_write") is True
    assert predict_files.max_rows(ada) == site.TRAINING_PREDICT_FILE_MAX_ROWS
    # A search with more trials than the free plan names, a comparison, an agent that writes.
    response = web.post(
        "/api/training/runs/",
        {
            "name": "Search",
            "graph": DEMO_GRAPH,
            "dataset": RANDOM,
            "config": QUICK,
            "tuning": {**SEARCH, "trials": 8},
        },
        format="json",
    )
    assert response.status_code == 201, response.data
    agent, _ = token_client(ada)
    result, _ = call(agent, "save_project", name="Net", graph=DEMO_GRAPH)
    assert "isError" not in result


def test_accounts_without_limits_have_no_gates(selling, ada):
    budgets.set_unlimited(ada, True)
    assert budgets.plan_limit(ada, "search_trials") is None
    assert budgets.has_feature(ada, "share_comparisons") is True


# --------------------------------------------------------------------------- #
# Trials of a hyperparameter search
# --------------------------------------------------------------------------- #


def search(client, trials: int):
    return client.post(
        "/api/training/runs/",
        {
            "name": "Search",
            "graph": DEMO_GRAPH,
            "dataset": RANDOM,
            "config": QUICK,
            "tuning": {**SEARCH, "trials": trials},
        },
        format="json",
    )


def test_search_trials_by_plan(selling, web, ada, controlled):
    response = search(web, 6)
    assert response.status_code == 403
    data = response.data
    assert data["code"] == "plan_limit_exceeded"
    assert data["limit"] == {
        "kind": "search_trials",
        "used": 6,
        "limit": 5.0,
        "unit": None,
        "resets_at": None,
    }
    assert data["plan"] == {"key": "free", "name": "Free"}
    assert data["upgrade"]["key"] == "starter" and data["upgrade"]["price"] == 9
    assert data["detail"].startswith(
        "Your plan (Free) searches with up to 5 trials; this search has 6."
    )
    assert "The Starter plan (9.00 EUR per month) includes" in data["detail"]
    assert data["detail"].endswith("https://brickdnn.com/pricing?plan=starter")
    assert not TrainingRun.objects.exists()
    # The check before the start says the same.
    body = {
        "graph": DEMO_GRAPH,
        "dataset": RANDOM,
        "config": QUICK,
        "tuning": {**SEARCH, "trials": 6},
    }
    budget = web.post("/api/training/check/", body, format="json").data["budget"]
    assert (budget["allowed"], budget["code"]) == (False, "plan_limit_exceeded")
    assert budget["limit"]["kind"] == "search_trials" and budget["upgrade"]["key"] == "starter"
    # Five trials are the free plan's.
    assert search(web, 5).status_code == 201


def test_more_trials_need_the_plan_that_has_them(selling, web, ada, controlled):
    # 30 trials: Starter stops at 20, Plus has no limit.
    assert search(web, 30).data["upgrade"]["key"] == "plus"
    budgets.set_plan(ada, "starter")
    response = search(web, 30)
    assert response.status_code == 403 and response.data["upgrade"]["key"] == "plus"
    budgets.set_plan(ada, "plus")
    assert search(web, 30).status_code == 201


def test_search_trials_over_mcp(selling, ada, controlled):
    budgets.set_plan(ada, "starter")  # 20 trials
    agent, _ = token_client(ada)
    result, text = call(
        agent,
        "start_training",
        graph=DEMO_GRAPH,
        dataset=RANDOM,
        config=QUICK,
        tuning={**SEARCH, "trials": 21},
    )
    assert result["isError"] is True
    assert "Your plan (Starter) searches with up to 20 trials" in text
    assert result["structuredContent"]["code"] == "plan_limit_exceeded"
    assert result["structuredContent"]["upgrade"]["key"] == "plus"


# --------------------------------------------------------------------------- #
# Rows of a file prediction
# --------------------------------------------------------------------------- #


def test_file_prediction_rows_by_plan(selling, ada):
    assert predict_files.max_rows(ada) == 10_000
    assert predict_files.limits(ada)["max_rows"] == 10_000
    budgets.set_plan(ada, "starter")
    assert predict_files.max_rows(ada) == 1_000_000
    # Never more than the server predicts.
    selling.TRAINING_PREDICT_FILE_MAX_ROWS = 50_000
    assert predict_files.max_rows(ada) == 50_000
    assert predict_files.max_rows() == 50_000


def test_a_file_with_too_many_rows_names_the_plan(selling, ada):
    error = budgets.plan_limit_error(
        ada, "predict_file_rows", "The file has more than 10,000 rows, the most your plan takes."
    )
    body = error.body()
    assert body["code"] == "plan_limit_exceeded"
    assert body["limit"]["kind"] == "predict_file_rows" and body["limit"]["limit"] == 10_000
    assert body["upgrade"]["key"] == "starter"
    assert "The Starter plan (9.00 EUR per month)" in body["detail"]


# --------------------------------------------------------------------------- #
# Runs logged from scripts, per month
# --------------------------------------------------------------------------- #


def tracker(user) -> APIClient:
    _, key = create_token(user, "laptop", scope="runs:log")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")
    return client


def test_logged_runs_per_month_by_plan(selling, ada, training_dir):
    selling.TRACKING_MAX_ACTIVE = 500
    script = tracker(ada)
    # Runs of last month do not count, and what is there stays.
    for index in range(12):
        run = TrainingRun.objects.create(
            owner=ada, kind="external", name=f"old {index}", graph={}, status="completed"
        )
        TrainingRun.objects.filter(pk=run.pk).update(created_at=timezone.now() - timedelta(days=45))
    for index in range(10):
        response = script.post("/api/tracking/runs/", {"name": f"run {index}"}, format="json")
        assert response.status_code == 201, response.data
    response = script.post("/api/tracking/runs/", {"name": "one more"}, format="json")
    assert response.status_code == 403
    data = response.data
    assert data["code"] == "plan_limit_exceeded"
    assert data["limit"]["kind"] == "external_runs_per_month"
    assert (data["limit"]["used"], data["limit"]["limit"]) == (11, 10)
    assert data["upgrade"]["key"] == "starter"
    assert data["detail"].startswith(
        "Your plan (Free) logs up to 10 runs per month from scripts, and 10 were logged"
    )
    assert TrainingRun.objects.filter(owner=ada, kind="external").count() == 22
    # A logging token is no agent with full access: it works on the free plan.
    budgets.set_plan(ada, "starter")
    assert script.post("/api/tracking/runs/", {"name": "paid"}, format="json").status_code == 201
    budgets.set_plan(ada, "plus")
    assert budgets.plan_limit(ada, "external_runs_per_month") is None


# --------------------------------------------------------------------------- #
# Sharing a comparison of runs
# --------------------------------------------------------------------------- #


def test_sharing_comparisons_is_for_paid_plans(selling, web, ada):
    kept = RunComparison.objects.create(owner=ada, name="before", token="kept", run_ids=[])
    response = web.post("/api/training/comparisons/", {"runs": []}, format="json")
    assert response.status_code == 403
    data = response.data
    assert data["code"] == "feature_not_in_plan"
    assert data["limit"]["kind"] == "feature" and data["limit"]["feature"] == "share_comparisons"
    assert data["upgrade"]["key"] == "starter"
    assert data["detail"].startswith(
        "Sharing a comparison of runs is not part of your plan (Free); it comes with Starter, "
        "Plus, Pro."
    )
    # What was shared before stays.
    assert [c["id"] for c in web.get("/api/training/comparisons/").data] == [kept.pk]
    budgets.set_plan(ada, "starter")
    response = web.post("/api/training/comparisons/", {"runs": []}, format="json")
    assert response.status_code != 403


# --------------------------------------------------------------------------- #
# People a network is shared with
# --------------------------------------------------------------------------- #


def invite(client, project, user, role="viewer"):
    return client.post(
        f"/api/projects/{project.pk}/members/",
        {"user": user.username, "role": role},
        format="json",
    )


def test_collaborators_by_plan(selling, web, ada):
    people = [
        User.objects.create_user(f"guest{i}", f"g{i}@example.com", PASSWORD) for i in range(5)
    ]
    project = Project.objects.create(owner=ada, name="Net")
    assert invite(web, project, people[0]).status_code == 201
    response = invite(web, project, people[1])
    assert response.status_code == 403
    data = response.data
    assert data["code"] == "plan_limit_exceeded"
    assert data["limit"]["kind"] == "collaborators"
    assert (data["limit"]["used"], data["limit"]["limit"]) == (2, 1)
    assert data["upgrade"]["key"] == "starter" and data["upgrade"]["limits"]["collaborators"] == 3
    assert "Your plan (Free) shares a network with up to 1 people." in data["detail"]
    assert "Sharing by link is not limited." in data["detail"]
    # Sharing by link stays free.
    link = web.post(f"/api/projects/{project.pk}/link/", {"enabled": True}, format="json")
    assert link.status_code == 200 and link.data["link_access"] == "view"
    # Each network has its own people; Starter shares with three.
    other = Project.objects.create(owner=ada, name="Other")
    assert invite(web, other, people[1]).status_code == 201
    budgets.set_plan(ada, "starter")
    assert invite(web, project, people[1]).status_code == 201
    assert invite(web, project, people[2]).status_code == 201
    assert invite(web, project, people[3]).data["upgrade"]["key"] == "plus"


def test_people_who_have_access_keep_it_after_a_downgrade(selling, web, ada):
    people = [
        User.objects.create_user(f"guest{i}", f"g{i}@example.com", PASSWORD) for i in range(4)
    ]
    project = Project.objects.create(owner=ada, name="Net")
    for user in people[:3]:
        ProjectMember.objects.create(project=project, user=user, role="editor")
    # Back on the free plan: nobody is removed, only a new invitation is refused.
    members = web.get(f"/api/projects/{project.pk}/members/").data["members"]
    assert len(members) == 3
    assert client_of(people[0]).get(f"/api/projects/{project.pk}/").status_code == 200
    assert invite(web, project, people[3]).status_code == 403


# --------------------------------------------------------------------------- #
# API tokens and AI assistants: what the web app may, on every plan
# --------------------------------------------------------------------------- #


def test_agents_on_the_free_plan_do_what_the_web_app_does(selling, ada, controlled):
    agent, _ = token_client(ada)
    assert budgets.has_feature(ada, "agent_write") is True
    # Saving networks and starting trainings work on Free, through MCP and the REST API.
    result, _ = call(agent, "save_project", name="Net", graph=DEMO_GRAPH)
    assert "isError" not in result
    response = agent.post("/api/projects/", {"name": "Two", "graph": DEMO_GRAPH}, format="json")
    assert response.status_code == 201
    result, _ = call(agent, "start_training", graph=DEMO_GRAPH, dataset=RANDOM, config=QUICK)
    assert "isError" not in result
    assert TrainingRun.objects.filter(owner=ada).count() == 1
    # With the free plan's limits: five trials per search, as in the web app.
    result, text = call(
        agent,
        "start_training",
        graph=DEMO_GRAPH,
        dataset=RANDOM,
        config=QUICK,
        tuning={**SEARCH, "trials": 6},
    )
    assert result["isError"] is True
    assert "Your plan (Free) searches with up to 5 trials" in text
    assert result["structuredContent"]["upgrade"]["key"] == "starter"
    # What is paid in the web app is paid for agents too.
    response = agent.post("/api/training/comparisons/", {"runs": []}, format="json")
    assert response.status_code == 403
    assert response.data["code"] == "feature_not_in_plan"
    assert response.data["limit"]["feature"] == "share_comparisons"
    # A read-only token stays read-only, whatever the plan.
    reader, _ = token_client(ada, "reader", read_only=True)
    result, text = call(reader, "save_project", name="Three", graph=DEMO_GRAPH)
    assert result["isError"] is True and "read-only" in text


def test_a_server_can_still_make_agents_read_only_on_some_plans(selling, ada, controlled):
    """``agent_write`` is a feature like the others: once a plan lists it, tokens and apps of
    the plans without it read, check and predict (brickdnn.com lists it nowhere)."""
    selling.PLANS = {
        key: {**plan, "features": [*plan.get("features", []), "agent_write"]}
        if key != "free"
        else plan
        for key, plan in selling.PLANS.items()
    }
    agent, token = token_client(ada)
    assert token.read_only is False  # the token itself has full access
    # Reading, checking and generating work.
    result, _ = call(agent, "list_projects")
    assert "isError" not in result
    result, _ = call(agent, "analyze_network", graph=DEMO_GRAPH)
    assert "isError" not in result
    assert agent.post("/api/analyze/", DEMO_GRAPH, format="json").status_code == 200
    # Changing things does not, with the plan that allows it.
    result, text = call(agent, "save_project", name="Net", graph=DEMO_GRAPH)
    assert result["isError"] is True
    assert text.startswith(
        "Changing things with an API token or a connected app is not part of your plan (Free); "
        "it comes with Starter, Plus, Pro."
    )
    assert result["structuredContent"]["limit"]["feature"] == "agent_write"
    response = agent.post("/api/projects/", {"name": "Net", "graph": DEMO_GRAPH}, format="json")
    assert response.status_code == 403
    assert response.data["code"] == "feature_not_in_plan"
    assert not Project.objects.exists()
    # The write tools stay listed: the assistant learns why when it calls one.
    listed = agent.post(
        "/api/mcp/",
        json.dumps({"jsonrpc": "2.0", "id": 1, "method": "tools/list"}),
        content_type="application/json",
    ).json()["result"]["tools"]
    assert "save_project" in {tool["name"] for tool in listed}
    # A paid plan has full access; the web app is never read-only, whatever the plan.
    budgets.set_plan(ada, "starter")
    result, _ = call(agent, "save_project", name="Net", graph=DEMO_GRAPH)
    assert "isError" not in result
    budgets.set_plan(ada, "free")
    web = client_of(ada)
    assert (
        web.post("/api/projects/", {"name": "Mine", "graph": DEMO_GRAPH}, format="json").status_code
        == 201
    )


# --------------------------------------------------------------------------- #
# The free plan before the e-mail address is confirmed
# --------------------------------------------------------------------------- #


def test_the_free_allowance_is_smaller_until_the_address_is_confirmed(selling, ada, controlled):
    ada.email = "ada@example.com"
    ada.save()
    web = client_of(ada)
    # Without e-mail on the server nobody can confirm anything: the whole allowance.
    assert budgets.limits_for(ada).monthly_seconds == 3600
    selling.EMAIL_ENABLED = True
    limits = budgets.limits_for(ada)
    assert (limits.monthly_seconds, limits.unconfirmed) == (600, True)
    usage = web.get("/api/account/usage/").data
    assert usage["compute"]["allowance"] == 10

    spend(ada, 600)
    response = start(web)
    assert response.status_code == 403
    data = response.data
    assert data["code"] == "budget_exceeded" and data["limit"]["kind"] == "cpu_time"
    assert data["confirm_email"] == {"cpu_minutes": 60.0}
    # Confirming lifts it, not a plan: nothing is offered for sale here.
    assert data["upgrade"] is None and "upgrade_url" not in data
    assert "Confirm the e-mail address of your account (Settings → Profile) to use the whole 1 CPU "
    assert "hour per month of your plan." in data["detail"]
    # The check before a training says the same, so that the app can point to the account
    # page instead of only "used up".
    check = web.post(
        "/api/training/check/", {"graph": DEMO_GRAPH, "dataset": {"kind": "random"}}, format="json"
    ).data["budget"]
    assert check["allowed"] is False and check["confirm_email"] == {"cpu_minutes": 60.0}

    recovery.mark_verified(ada)
    limits = budgets.limits_for(User.objects.get(pk=ada.pk))
    assert (limits.monthly_seconds, limits.unconfirmed) == (3600, False)
    assert start(web).status_code == 201


def test_paid_plans_and_older_accounts_are_not_held_back(selling, ada):
    ada.email = "ada@example.com"
    ada.save()
    selling.EMAIL_ENABLED = True
    budgets.set_plan(ada, "starter")
    assert budgets.limits_for(ada).monthly_seconds == 12 * 3600
    budgets.set_plan(ada, "free")
    UserProfile.objects.filter(user=ada).update(email_legacy=True)
    assert budgets.limits_for(User.objects.get(pk=ada.pk)).unconfirmed is False


# --------------------------------------------------------------------------- #
# The semester pass: a plan for some months, paid once
# --------------------------------------------------------------------------- #


def buy_pass(selling, web, user, at: datetime | None = None) -> dict:
    """Checkout of the pass and Paddle's notification that the transaction is completed."""
    answer = web.post(
        "/api/billing/checkout/", {"plan": "starter", "interval": "pass"}, format="json"
    )
    assert answer.status_code == 200, answer.content
    checkout = answer.json()
    assert (checkout["price_id"], checkout["interval"]) == ("pri_starter_pass", "pass")
    transaction = {
        "id": f"txn_{BillingEvent.objects.count()}",
        "status": "completed",
        "customer_id": checkout["customer_id"],
        "subscription_id": None,
        "custom_data": checkout["custom_data"],
        "items": [{"price": {"id": checkout["price_id"]}, "quantity": 1}],
    }
    selling.paddle.transactions[transaction["id"]] = transaction
    return notify(selling.paddle, "transaction.completed", transaction, at)


def login(user) -> APIClient:
    client = APIClient()
    response = client.post(
        "/api/auth/token/", {"username": user.username, "password": PASSWORD}, format="json"
    )
    assert response.status_code == 200, response.content
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.json()['access']}")
    return client


@pytest.fixture
def bea(selling):
    return User.objects.create_user("bea", "bea@example.com", PASSWORD)


def test_the_semester_pass_gives_the_plan_for_its_months(selling, bea):
    web = login(bea)
    bought = datetime(2026, 10, 31, 9, 0, tzinfo=dt_timezone.utc)
    assert buy_pass(selling, web, bea, bought)["outcome"] == "applied"
    profile = UserProfile.objects.get(user=bea)
    assert profile.pass_plan == "starter" and profile.plan == ""
    # Six months later; April has no 31st.
    assert profile.pass_until == datetime(2027, 4, 30, 9, 0, tzinfo=dt_timezone.utc)
    assert budgets.plan_of(bea).key == "starter"
    assert budgets.limits_for(bea).monthly_seconds == 12 * 3600
    assert budgets.has_feature(bea, "agent_write") is True
    state = web.get("/api/billing/subscription/").json()
    assert state["plan"]["key"] == "starter" and state["subscription"] is None
    assert state["pass"] == {
        "plan": "starter",
        "plan_name": "Starter",
        "until": "2027-04-30T09:00:00Z",
    }
    # No subscription: nothing renews, nothing to cancel, and a subscription can be bought.
    assert state["can_subscribe"] is True
    event = BillingEvent.objects.get(event_type="transaction.completed")
    assert event.outcome == "applied" and event.note == "pass, plan starter until 2027-04-30"


def test_the_pass_ends_by_itself(selling, bea):
    web = login(bea)
    buy_pass(selling, web, bea, timezone.now() - timedelta(days=190))
    assert budgets.plan_of(bea).key == "free"
    assert web.get("/api/billing/subscription/").json()["pass"] is None
    # Nothing was deleted, and nothing was changed on the profile.
    assert UserProfile.objects.get(user=bea).pass_plan == "starter"


def test_a_second_pass_follows_the_first(selling, bea):
    web = login(bea)
    first = timezone.now() - timedelta(days=30)
    buy_pass(selling, web, bea, first)
    until = UserProfile.objects.get(user=bea).pass_until
    buy_pass(selling, web, bea)
    assert UserProfile.objects.get(user=bea).pass_until == billing._months_later(until, 6)


def refund_pass(selling, transaction_id: str, **changes) -> dict:
    return notify(
        selling.paddle,
        "adjustment.updated",
        selling.paddle.adjustment(transaction_id, **changes),
    )


def test_a_refunded_pass_ends_at_once(selling, bea):
    web = login(bea)
    buy_pass(selling, web, bea, timezone.now() - timedelta(days=3))
    assert budgets.plan_of(bea).key == "starter"
    # A partial refund (e.g. for an outage) leaves the pass.
    until = UserProfile.objects.get(user=bea).pass_until
    assert refund_pass(selling, "txn_0", kind="partial")["outcome"] == "ignored"
    assert UserProfile.objects.get(user=bea).pass_until == until
    answer = refund_pass(selling, "txn_0")
    assert answer["outcome"] == "applied"
    assert budgets.plan_of(bea).key == "free"
    assert web.get("/api/billing/subscription/").json()["pass"] is None
    assert UserProfile.objects.get(user=bea).pass_until <= timezone.now()
    # Nothing to cancel at Paddle: a pass has no subscription.
    assert selling.paddle.called("cancel_subscription") == []


def test_a_refund_of_one_of_two_passes_takes_back_its_months(selling, bea):
    web = login(bea)
    # On a day every month has, so that six months on and back is the same day.
    buy_pass(selling, web, bea, timezone.now().replace(day=10) - timedelta(days=30))
    first_until = UserProfile.objects.get(user=bea).pass_until
    buy_pass(selling, web, bea)
    refund = selling.paddle.adjustment("txn_1")
    assert notify(selling.paddle, "adjustment.updated", refund)["outcome"] == "applied"
    profile = UserProfile.objects.get(user=bea)
    assert profile.pass_until == first_until
    assert budgets.plan_of(bea).key == "starter"
    # The same refund reported again (created, then updated) takes nothing more.
    assert notify(selling.paddle, "adjustment.updated", refund)["outcome"] == "ignored"
    assert UserProfile.objects.get(user=bea).pass_until == first_until


def test_the_same_notification_counts_once(selling, bea):
    web = login(bea)
    checkout = web.post(
        "/api/billing/checkout/", {"plan": "starter", "interval": "pass"}, format="json"
    ).json()
    event = selling.paddle.event(
        "transaction.completed",
        {
            "id": "txn_1",
            "status": "completed",
            "customer_id": checkout["customer_id"],
            "custom_data": checkout["custom_data"],
            "items": [{"price": {"id": "pri_starter_pass"}}],
        },
    )
    assert post_event(event).json()["new"] is True
    until = UserProfile.objects.get(user=bea).pass_until
    assert post_event(event).json()["new"] is False
    assert UserProfile.objects.get(user=bea).pass_until == until


def test_only_the_pass_price_of_the_own_customer_gives_a_pass(selling, bea):
    web = login(bea)
    checkout = web.post(
        "/api/billing/checkout/", {"plan": "starter", "interval": "pass"}, format="json"
    ).json()

    def completed(**changes):
        data = {
            "id": "txn_x",
            "status": "completed",
            "customer_id": checkout["customer_id"],
            "custom_data": checkout["custom_data"],
            "items": [{"price": {"id": "pri_starter_pass"}}],
            **changes,
        }
        return notify(selling.paddle, "transaction.completed", data)

    # Another price, another customer, another account named by the checkout.
    assert completed(items=[{"price": {"id": "pri_starter"}}])["outcome"] != "rejected"
    assert completed(customer_id="ctm_somebody")["outcome"] == "unknown"
    assert completed(custom_data={"user_id": "999"})["outcome"] == "rejected"
    assert UserProfile.objects.filter(user=bea, pass_plan="starter").count() == 0
    assert budgets.plan_of(bea).key == "free"
    assert completed()["outcome"] == "applied"
    assert budgets.plan_of(bea).key == "starter"


def test_a_subscription_decides_the_plan_while_it_runs(selling, bea):
    web = login(bea)
    buy_pass(selling, web, bea)
    checkout = web.post("/api/billing/checkout/", {"plan": "pro"}, format="json").json()
    entity = selling.paddle.subscribe(
        checkout["customer_id"], checkout["price_id"], checkout["custom_data"]
    )
    notify(selling.paddle, "subscription.created", entity)
    assert budgets.plan_of(User.objects.get(pk=bea.pk)).key == "pro"
    # When it ends, the pass that still runs is the plan again.
    notify(selling.paddle, "subscription.canceled", selling.paddle.end(entity["id"]))
    assert budgets.plan_of(User.objects.get(pk=bea.pk)).key == "starter"


def test_no_pass_without_its_price(selling, bea):
    selling.PADDLE_PRICES_PASS = ""
    web = login(bea)
    response = web.post(
        "/api/billing/checkout/", {"plan": "starter", "interval": "pass"}, format="json"
    )
    assert response.status_code == 409
    assert response.json()["detail"] == "This plan has no pass."
    assert billing.info()["plans"][1]["pass"] is None
