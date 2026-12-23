"""Usage and budgets: the compute and storage each account uses, and its limits.

**Compute** is CPU time. A training measures its own: the runner reports it in state.json
(``usage``), so that every server process that reads the state counts it, also for a run
that another process started. A prediction reports its CPU time when it ends. Both go into
the ledger, :class:`UsageRecord`: one row per run and calendar month (UTC), which grows while
the run is active, and one per prediction, each with the API token or connected app that
caused it. Read-only actions (analysing a network, generating code, listing) never count.

**Storage** is not a monthly amount but what an account stores now: its imported files
(Data tab), datasets and the files of its training runs, from the sizes in the database.

**Limits** come from the account's **plan** (``BRICKDNN_PLANS``, see :func:`plans`; without
it one plan from ``BRICKDNN_BUDGET_…``, unlimited by default). A plan has

- a monthly compute allowance (CPU hours);
- the most compute one training run may use;
- a storage quota;
- how many trainings may run at the same time and how many may wait in the queue, and a
  queue priority: with a training worker (training_queue.py) the runs of plans with a
  higher priority start first;
- optionally a price per CPU hour beyond the allowance (*overage*), which users of the plan
  can switch on for their account, with a cap of their own;
- optionally *features* and *named limits* (``"features": […]``, ``"limits": {…}``): what
  only some plans include, and how much of something a plan allows (trials of a search,
  collaborators of a network …). These are **gates** (:func:`gates_on`): they only apply on
  a server that sells its plans, so that everybody who meets one can lift it. A server of
  your own has none.

:func:`set_plan` changes an account's plan (billing.py calls it), :func:`limits_for` gives
the limits that apply. Accounts can be marked **unlimited** (:func:`set_unlimited`; staff and
superusers are by default): they are still measured, but no limit of a plan applies. The
operator can override single limits per account in the Django admin (user profile).

Users can set a lower monthly budget for their own account and a monthly budget for each
of their API tokens and connected apps (the budgets of agents); these apply to unlimited
accounts too. Every budget is in CPU minutes; with ``BRICKDNN_PRICE_PER_CPU_HOUR``, usage is
also shown in money.

**Enforcement.** A training only starts if every budget that applies (the account's, and
that of the token or app starting it) has CPU time left, and the storage quota is not used
up. The run gets the CPU time that is left as its limit (at most the per-run limit), which
the runner enforces itself: it stops like after a stop request, keeping the weights trained
so far. Runs that are active at the same time (waiting in the queue or training) reserve what
their limits allow, so two runs started at once cannot spend the same remaining time; starts
are serialised by the start lock of training_service. A run that waited in the queue is
checked again when a worker takes it: it gets what is left then, or ends with the budget's
message if nothing is. Every look at an active run also compares the counted usage with
the budgets (e.g. after one was lowered) and stops the run when one is used up.
Predictions need compute left, uploads and imports room in the storage quota.
"""

from __future__ import annotations

import calendar
import contextlib
import math
import os
from dataclasses import dataclass
from datetime import date, datetime
from datetime import timezone as dt_timezone
from pathlib import Path
from typing import Any

from django.conf import settings
from django.db import transaction
from django.db.models import F, Q, Sum
from django.utils import timezone
from rest_framework import status
from rest_framework.exceptions import APIException

from brickdnn.training import ACTIVE_STATUSES, TERMINAL_STATUSES
from brickdnn.training import state as training_state
from brickdnn.training.estimate import Estimate

from .models import (
    ApiToken,
    Dataset,
    DataSource,
    LabelSet,
    OAuthConnection,
    TrainingRun,
    UsageRecord,
    UserProfile,
)

UNIT = "cpu_second"
# Budgets that limit the whole account (not only a token or an app).
ACCOUNT_KINDS = ("allowance", "overage", "own")
# Usage of an active run is written to the ledger once this much has come together (and
# always when the run ends), not on every look at the run.
RECORD_STEP_SECONDS = 2.0
# A new run needs at least this much CPU time (otherwise it would stop right away).
MIN_RUN_SECONDS = 5.0
# A run is refused if even the low end of its estimate exceeds what it may use.
ESTIMATE_NOTE = (
    "A rough estimate from the network, the number of samples and epochs; the real CPU time "
    "is often two or three times lower or higher. Only the CPU time a training really uses "
    "is counted."
)


# --------------------------------------------------------------------------- #
# Who causes the usage
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class Actor:
    """The account that pays, and the personal API token or connected app acting for it
    (both None in the web app)."""

    user: Any
    token: ApiToken | None = None
    connection: OAuthConnection | None = None

    @classmethod
    def of(cls, request) -> Actor:
        auth = getattr(request, "auth", None)
        if isinstance(auth, ApiToken):
            if auth.connection_id is not None:
                connection = OAuthConnection.objects.select_related("client").get(
                    pk=auth.connection_id
                )
                return cls(request.user, connection=connection)
            return cls(request.user, token=auth)
        return cls(request.user)

    @classmethod
    def of_run(cls, run: TrainingRun) -> Actor:
        return cls(run.owner, run.api_token, run.connection)

    @property
    def source(self) -> str:
        if self.connection is not None:
            return "app"
        return "token" if self.token is not None else "web"

    @property
    def via(self) -> str:
        """The name of the token or app (empty in the web app)."""
        if self.connection is not None:
            return self.connection.client.name[:200]
        return self.token.name if self.token is not None else ""


# --------------------------------------------------------------------------- #
# Months
# --------------------------------------------------------------------------- #


def period_of(moment: datetime | None = None) -> date:
    """The first day of the calendar month (UTC) of ``moment`` (default: now)."""
    moment = (moment or timezone.now()).astimezone(dt_timezone.utc)
    return date(moment.year, moment.month, 1)


def period_end(period: date) -> datetime:
    """When the month starting on ``period`` ends: the moment budgets reset (UTC)."""
    days = calendar.monthrange(period.year, period.month)[1]
    last = period.replace(day=days)
    year, month = (last.year + 1, 1) if last.month == 12 else (last.year, last.month + 1)
    return datetime(year, month, 1, tzinfo=dt_timezone.utc)


def _day(moment: datetime) -> str:
    return f"{moment.day} {moment:%B %Y}"


# --------------------------------------------------------------------------- #
# Limits
# --------------------------------------------------------------------------- #


def _minutes_setting(value: float | None) -> float | None:
    """CPU minutes from a setting or override (0 or less: unlimited) in seconds."""
    if value is None or not math.isfinite(value) or value <= 0:
        return None
    return float(value) * 60


# The plan of a server without BRICKDNN_PLANS (its limits are BRICKDNN_BUDGET_…).
IMPLICIT_PLAN = "default"
PLAN_FIELDS = {
    "name": str,
    "price": float,
    "price_per_year": float,
    "cpu_hours_per_month": float,
    "storage_gb": float,
    "cpu_minutes_per_run": float,
    "concurrent_trainings": int,
    "queued_trainings": int,
    "priority": int,
    "overage_price_per_cpu_hour": float,
    "cpu_minutes_unconfirmed": float,
    "pass_price": float,
    "pass_months": int,
    "support": str,
}
# Settings of a plan that are no single value (see :func:`_plan`).
PLAN_GROUPS = ("features", "limits")


@dataclass(frozen=True)
class Plan:
    """A plan (subscription tier) and its limits; None (or 0 in the settings): unlimited.

    ``price`` per month, ``price_per_year`` and ``overage_price_per_cpu_hour`` are in
    BRICKDNN_PRICE_CURRENCY. The prices are for display (with paid plans the customer pays
    the price set in Paddle, see billing.py); overage is billed at its price.
    ``price_per_year`` is only offered together with a yearly Paddle price for the plan
    (BRICKDNN_PADDLE_PRICES_YEARLY; billing.info adds it to the plan it shows). ``priority`` is for the job queue
    (training_queue.py): runs of plans with a higher priority start first.
    ``queued_trainings``: how many trainings of an account may wait in the queue (None: the
    server's default, BRICKDNN_QUEUE_MAX_WAITING)."""

    key: str
    name: str
    price: float | None = None
    cpu_hours_per_month: float | None = None
    storage_gb: float | None = None
    cpu_minutes_per_run: float | None = None
    concurrent_trainings: int | None = None
    priority: int = 0
    overage_price_per_cpu_hour: float | None = None
    queued_trainings: int | None = None
    price_per_year: float | None = None
    # Features only some plans include (``"features": ["…"]`` in BRICKDNN_PLANS), see
    # :func:`has_feature`. Nothing is gated unless a plan lists it.
    features: tuple[str, ...] = ()
    # How much of something the plan allows (``"limits": {"search_trials": 5, …}``), see
    # :func:`plan_limit`; a name that is missing (or 0) is unlimited.
    limits: tuple[tuple[str, float], ...] = ()
    # The monthly compute while the account's e-mail address is not confirmed (None: the
    # whole allowance). Only on a server that sends e-mail.
    cpu_minutes_unconfirmed: float | None = None
    # The plan for ``pass_months`` months, paid once (billing.py: a semester pass).
    pass_price: float | None = None
    pass_months: int | None = None
    # What help comes with the plan, a key the pricing page has words for ("docs",
    # "email", "email_preferred", "email_1_day").
    support: str = ""

    def limit(self, name: str) -> float | None:
        """The plan's named limit (None: unlimited)."""
        return dict(self.limits).get(name)

    @property
    def unlimited(self) -> bool:
        return (
            not any((self.cpu_hours_per_month, self.storage_gb, self.cpu_minutes_per_run))
            and not self.concurrent_trainings
        )

    def to_dict(self) -> dict[str, Any]:
        """``Plan`` in frontend/src/api/types.ts."""
        currency = settings.PRICE_CURRENCY
        return {
            "key": self.key,
            "name": self.name,
            "price": self.price,
            "currency": currency if self.price is not None else None,
            "cpu_hours_per_month": self.cpu_hours_per_month,
            "storage_gb": self.storage_gb,
            "cpu_minutes_per_run": self.cpu_minutes_per_run,
            "concurrent_trainings": self.concurrent_trainings,
            "queued_trainings": self.queued_trainings,
            "priority": self.priority,
            "overage_price_per_cpu_hour": self.overage_price_per_cpu_hour,
            "features": list(self.features),
            "limits": dict(self.limits),
            "support": self.support or None,
            # The monthly compute until the e-mail address is confirmed (only on a server
            # that sends e-mail; None: the whole allowance).
            "cpu_minutes_unconfirmed": (self.cpu_minutes_unconfirmed if _sends_email() else None),
        }


def _sends_email() -> bool:
    from . import mail

    return mail.enabled()


def _plan(key: str, raw: Any) -> Plan:
    from django.core.exceptions import ImproperlyConfigured

    if not isinstance(raw, dict):
        raise ImproperlyConfigured(f"BRICKDNN_PLANS: plan {key!r} must be an object.")
    values: dict[str, Any] = {}
    for field, kind in PLAN_FIELDS.items():
        value = raw.get(field)
        if value is None or value == "":
            continue
        try:
            value = kind(value)
        except (TypeError, ValueError):
            raise ImproperlyConfigured(
                f"BRICKDNN_PLANS: {field} of plan {key!r} must be a {kind.__name__}."
            ) from None
        # 0 means unlimited for the limits (and "free" for prices, which is kept).
        if kind is str:
            values[field] = value.strip()
            continue
        if field not in ("name", "price", "price_per_year", "priority") and value <= 0:
            continue
        values[field] = value
    features = raw.get("features")
    if features not in (None, ""):
        if not isinstance(features, list) or not all(
            isinstance(name, str) and name.strip() for name in features
        ):
            raise ImproperlyConfigured(
                f"BRICKDNN_PLANS: features of plan {key!r} must be a list of names."
            )
        values["features"] = tuple(dict.fromkeys(name.strip() for name in features))
    limits = raw.get("limits")
    if limits not in (None, ""):
        if not isinstance(limits, dict) or not all(
            isinstance(amount, (int, float)) and not isinstance(amount, bool)
            for amount in limits.values()
        ):
            raise ImproperlyConfigured(
                f"BRICKDNN_PLANS: limits of plan {key!r} must be an object of numbers."
            )
        # 0 means unlimited, as for the other limits.
        values["limits"] = tuple(
            (str(name), float(amount)) for name, amount in limits.items() if amount > 0
        )
    if ("pass_price" in values) != ("pass_months" in values):
        raise ImproperlyConfigured(
            f"BRICKDNN_PLANS: plan {key!r} needs pass_price and pass_months together."
        )
    unknown = set(raw) - set(PLAN_FIELDS) - set(PLAN_GROUPS)
    if unknown:
        raise ImproperlyConfigured(
            f"BRICKDNN_PLANS: unknown setting {sorted(unknown)[0]!r} in plan {key!r}."
        )
    values.setdefault("name", key.replace("_", " ").title())
    return Plan(key=key, **values)


def plans() -> dict[str, Plan]:
    """The plans of this server by key, in the order of BRICKDNN_PLANS (an object of plans by
    key). Without it: one plan with the limits of BRICKDNN_BUDGET_… (all unlimited unless
    they are set)."""
    raw = settings.PLANS
    if not raw:
        hours = settings.BUDGET_CPU_MINUTES_PER_MONTH / 60
        return {
            IMPLICIT_PLAN: _plan(
                IMPLICIT_PLAN,
                {
                    "name": "Default",
                    "cpu_hours_per_month": hours,
                    "storage_gb": settings.BUDGET_STORAGE_MB / 1024,
                    "cpu_minutes_per_run": settings.BUDGET_CPU_MINUTES_PER_RUN,
                },
            )
        }
    from django.core.exceptions import ImproperlyConfigured

    if not isinstance(raw, dict) or not raw:
        raise ImproperlyConfigured("BRICKDNN_PLANS must be an object of plans by key.")
    return {str(key): _plan(str(key), value) for key, value in raw.items()}


def default_plan() -> Plan:
    """BRICKDNN_DEFAULT_PLAN, else the first plan."""
    available = plans()
    return available.get(settings.DEFAULT_PLAN) or next(iter(available.values()))


def _profile(user) -> UserProfile | None:
    return UserProfile.objects.filter(user=user).first()


def plan_of(user, profile: UserProfile | None = None) -> Plan:
    """The account's plan (the default plan if it has none, or one that no longer exists)."""
    profile = profile if profile is not None else _profile(user)
    key = profile.plan if profile is not None else ""
    available = plans()
    # Without a plan of its own (a subscription's, or one the operator set), a plan the
    # account bought for some months applies while it runs.
    own = key in available and key != default_plan().key
    if not own and pass_active(profile) and profile.pass_plan in available:  # type: ignore[union-attr]
        key = profile.pass_plan  # type: ignore[union-attr]
    return available.get(key) or default_plan()


def pass_active(profile: UserProfile | None, now: datetime | None = None) -> bool:
    """Whether the account has a plan it bought for some months (billing.py) that still
    runs."""
    return bool(
        profile is not None
        and profile.pass_plan
        and profile.pass_until is not None
        and profile.pass_until > (now or timezone.now())
    )


def is_unlimited(user, profile: UserProfile | None = None) -> bool:
    """No limit of the plan applies: marked so, or (unless marked otherwise) a staff member
    or superuser (BRICKDNN_STAFF_UNLIMITED)."""
    profile = profile if profile is not None else _profile(user)
    if profile is not None and profile.unlimited is not None:
        return profile.unlimited
    return bool(settings.STAFF_UNLIMITED and (user.is_staff or user.is_superuser))


def set_plan(user, key: str) -> Plan:
    """Give the account the plan ``key`` (a key of :func:`plans`, or "" for the default
    plan). Takes effect at once, also for running trainings. Raises ``KeyError``."""
    if key and key not in plans():
        raise KeyError(key)
    UserProfile.objects.update_or_create(user=user, defaults={"plan": key})
    return plan_of(user)


def set_unlimited(user, unlimited: bool | None) -> None:
    """Mark the account as unlimited (True), limited by its plan (False) or the default for
    its kind of account (None: unlimited for staff and superusers)."""
    UserProfile.objects.update_or_create(user=user, defaults={"unlimited": unlimited})


@dataclass(frozen=True)
class Limits:
    """The limits of one account, in seconds and bytes (None: unlimited)."""

    monthly_seconds: float | None
    own_seconds: float | None
    run_seconds: float | None
    storage_bytes: int | None
    plan: Plan = Plan(IMPLICIT_PLAN, "Default")
    unlimited: bool = False
    concurrent_trainings: int | None = None
    # Trainings that may wait in the queue of the training worker (None: no limit).
    queued_trainings: int | None = None
    # Overage switched on (only with a plan that has an overage price): usage beyond the
    # allowance is allowed up to the cap (None: no cap).
    overage: bool = False
    overage_cap_seconds: float | None = None
    # The monthly allowance is the smaller one of an account whose e-mail address is not
    # confirmed yet (``Plan.cpu_minutes_unconfirmed``).
    unconfirmed: bool = False


def _awaits_confirmation(user, profile: UserProfile | None) -> bool:
    """Whether the account still has to confirm its e-mail address: on a server that sends
    e-mail, for accounts that could confirm it (recovery.py)."""
    from . import mail, recovery

    if not mail.enabled() or (profile is not None and profile.email_legacy):
        return False
    return not recovery.is_verified(user, profile)


def limits_for(user) -> Limits:
    """The limits that apply to the account: those of its plan, unless the operator
    overrides one (Django admin), none of them for an unlimited account. The user's own
    monthly budget applies in any case."""
    profile = _profile(user)
    plan = plan_of(user, profile)
    unlimited = is_unlimited(user, profile)
    own = profile.budget_cpu_minutes if profile is not None else None
    own_seconds = float(own) * 60 if own is not None else None
    if unlimited:
        return Limits(None, own_seconds, None, None, plan=plan, unlimited=True)

    def setting(field: str, default: float | None) -> float:
        override = getattr(profile, field) if profile is not None else None
        value = override if override is not None else default
        return value or 0.0

    monthly = _minutes_setting(
        setting("cpu_minutes_per_month", (plan.cpu_hours_per_month or 0) * 60)
    )
    # Until the e-mail address is confirmed the plan allows less (unless the operator set
    # the account's allowance by hand).
    unconfirmed = bool(
        plan.cpu_minutes_unconfirmed
        and monthly is not None
        and (profile is None or profile.cpu_minutes_per_month is None)
        and plan.cpu_minutes_unconfirmed * 60 < monthly
        and _awaits_confirmation(user, profile)
    )
    if unconfirmed:
        monthly = float(plan.cpu_minutes_unconfirmed or 0) * 60
    run = _minutes_setting(setting("cpu_minutes_per_run", plan.cpu_minutes_per_run))
    storage_mb = setting("storage_mb", (plan.storage_gb or 0) * 1024)
    storage = int(storage_mb * 1024 * 1024) if storage_mb > 0 else None
    overage = bool(
        profile is not None
        and profile.overage_enabled
        and plan.overage_price_per_cpu_hour is not None
        and monthly is not None
        and overage_billable(user)
    )
    cap = profile.overage_cap_cpu_hours if overage and profile is not None else None
    return Limits(
        monthly_seconds=monthly,
        own_seconds=own_seconds,
        run_seconds=run,
        storage_bytes=storage,
        plan=plan,
        concurrent_trainings=plan.concurrent_trainings,
        queued_trainings=plan.queued_trainings or default_waiting(),
        overage=overage,
        overage_cap_seconds=cap * 3600 if cap is not None else None,
        unconfirmed=unconfirmed,
    )


def overage_billable(user) -> bool:
    """Whether compute beyond the allowance could be billed to the account. Always on a
    server without paid plans (billing.py), where that is up to the operator; with them it
    needs a subscription that is paid and goes on."""
    from . import billing  # billing.py builds on this module

    return billing.overage_allowed(user)


def overage_used_seconds(user) -> float:
    """Overage the account's cap may not go below: what it used beyond the allowance this
    month and, with paid plans, in months that are not billed yet. A cap set lower would not
    undo that usage, only hide it from the limit (and from the bill)."""
    from . import billing  # billing.py builds on this module

    this_month = float(
        UsageRecord.objects.filter(user=user, period=period_of()).aggregate(n=Sum("overage"))["n"]
        or 0.0
    )
    if billing.config().enabled:
        return max(this_month, billing.unbilled_overage_seconds(user))
    return this_month


def pricing_url() -> str | None:
    """Where a higher plan can be bought, on a server that sells plans (billing.py)."""
    from . import billing

    return billing.pricing_url()


# --------------------------------------------------------------------------- #
# Where a limit leads: the next plan that lifts it
# --------------------------------------------------------------------------- #

# The limits of a plan that a higher plan can lift (fields of :class:`Plan`).
PLAN_LIMITS = (
    "cpu_hours_per_month",
    "storage_gb",
    "cpu_minutes_per_run",
    "concurrent_trainings",
    "queued_trainings",
)


def _amount(plan: Plan, field: str) -> float | None:
    """What ``plan`` allows of ``field``, one of PLAN_LIMITS or a named limit (None:
    unlimited)."""
    if field == "queued_trainings":
        return plan.queued_trainings or default_waiting()
    if field not in PLAN_LIMITS:
        return plan.limit(field)
    return getattr(plan, field)


def _amounts(limits: Limits) -> dict[str, float | None]:
    """What the account may use now, in the units of :class:`Plan` (None: unlimited). These
    are its limits as they apply, the operator's overrides included."""
    return {
        "cpu_hours_per_month": (
            limits.monthly_seconds / 3600 if limits.monthly_seconds is not None else None
        ),
        "storage_gb": limits.storage_bytes / 1024**3 if limits.storage_bytes is not None else None,
        "cpu_minutes_per_run": limits.run_seconds / 60 if limits.run_seconds is not None else None,
        "concurrent_trainings": limits.concurrent_trainings,
        "queued_trainings": limits.queued_trainings,
    }


def next_plan(user, field: str, needed: dict[str, float] | None = None) -> dict[str, Any] | None:
    """The cheapest plan on sale that lifts the account's limit ``field`` (one of
    PLAN_LIMITS): it allows more of it than the account has now, and at least ``needed``
    (amounts by field, in the units of :class:`Plan`). The plan as a dict (billing.offer)
    with ``url``, the pricing page with that plan preselected.

    None on a server that sells no plans (billing.py), for an account without limits, and
    when no plan lifts it: then nothing is suggested."""
    from . import billing  # billing.py builds on this module

    cfg = billing.config()
    if not cfg.enabled:
        return None
    limits = limits_for(user)
    have = _amounts(limits)[field] if field in PLAN_LIMITS else limits.plan.limit(field)
    if limits.unlimited or have is None:
        return None
    # A plan on sale that costs at least what the account's plan costs: an upgrade.
    candidates = [
        plan
        for key, plan in plans().items()
        if key in cfg.prices
        and key != limits.plan.key
        and plan.price is not None
        and plan.price >= (limits.plan.price or 0.0)
    ]
    for plan in sorted(candidates, key=lambda item: item.price or 0.0):
        amount = _amount(plan, field)
        if amount is not None and amount <= have:
            continue
        enough = True
        for other, minimum in (needed or {}).items():
            allowed = _amount(plan, other)
            enough = enough and (allowed is None or allowed >= minimum)
        if enough:
            return billing.offer(plan, cfg)
    return None


def gates_on() -> bool:
    """Whether the features and named limits of plans are enforced: only on a server that
    sells its plans (billing.py), where whoever meets a gate can lift it. A server of your
    own, and one whose paid plans are not switched on yet, has no gates."""
    from . import billing  # billing.py builds on this module

    return billing.config().enabled


def plan_limit(user, name: str) -> float | None:
    """How much of ``name`` the account's plan allows (``"limits"`` in BRICKDNN_PLANS), or
    None: no limit (the plan sets none, the account has no limits, or the gates are off)."""
    if not gates_on():
        return None
    profile = _profile(user)
    if is_unlimited(user, profile):
        return None
    return plan_of(user, profile).limit(name)


def plan_limit_error(user, name: str, message: str, wanted: float | None = None) -> BudgetError:
    """The refusal of something beyond the plan's limit ``name``: ``message`` with the next
    plan that allows ``wanted`` (or more than now), and the same as data."""
    limit = plan_limit(user, name)
    data = limit_data(
        user,
        name,
        used=wanted,
        limit=limit,
        field=name,
        needed={name: wanted} if wanted is not None else None,
    )
    sentence = upgrade_sentence(data["upgrade"])
    return PlanLimitExceeded(f"{message} {sentence}".strip(), data)


def check_plan_limit(user, name: str, wanted: float, message: str) -> None:
    """Raise :class:`PlanLimitExceeded` if ``wanted`` is more than the plan's limit ``name``.
    ``message`` may use ``{limit}`` and ``{plan}``."""
    limit = plan_limit(user, name)
    if limit is None or wanted <= limit:
        return
    text = message.format(limit=f"{limit:,.0f}", plan=plan_of(user).name)
    raise plan_limit_error(user, name, text, wanted)


def has_feature(user, feature: str) -> bool:
    """Whether the account may use ``feature``. A feature belongs to plans only once a plan
    lists it (``"features"`` in BRICKDNN_PLANS) and only while the gates are on
    (:func:`gates_on`): otherwise everybody has it. Accounts without limits have every
    feature."""
    if not gates_on() or not any(feature in plan.features for plan in plans().values()):
        return True
    profile = _profile(user)
    return is_unlimited(user, profile) or feature in plan_of(user, profile).features


def require_feature(user, feature: str, what: str) -> None:
    """Raise :class:`FeatureNotInPlan` unless the account :func:`has_feature`. ``what``
    names the feature in the message ("Sharing a comparison")."""
    if has_feature(user, feature):
        return
    from . import billing  # billing.py builds on this module

    plan = plan_of(user)
    cfg = billing.config()
    offers = [
        other
        for key, other in plans().items()
        if cfg.enabled and key in cfg.prices and feature in other.features
    ]
    offer = billing.offer(min(offers, key=lambda item: item.price or 0.0), cfg) if offers else None
    included = ", ".join(p.name for p in plans().values() if feature in p.features)
    sentence = upgrade_sentence(offer)
    raise FeatureNotInPlan(
        f"{what} is not part of your plan ({plan.name}); it comes with {included}."
        + (f" {sentence}" if sentence else ""),
        {
            "limit": {
                "kind": "feature",
                "feature": feature,
                "used": None,
                "limit": None,
                "unit": None,
                "resets_at": None,
            },
            "plan": {"key": plan.key, "name": plan.name},
            "upgrade": offer,
        },
    )


def plan_includes(plan: dict[str, Any]) -> str:
    """ "10 CPU hours per month, 3 GB of storage, up to 60 CPU minutes per training and 1
    training at a time": what a plan (``Plan.to_dict``) includes, in words."""
    hours, storage = plan.get("cpu_hours_per_month"), plan.get("storage_gb")
    parts = [
        f"{hours:g} CPU hour{'' if hours == 1 else 's'} per month"
        if hours is not None
        else "unlimited compute",
        f"{storage:g} GB of storage" if storage is not None else "unlimited storage",
    ]
    if plan.get("cpu_minutes_per_run") is not None:
        parts.append(f"up to {plan['cpu_minutes_per_run']:g} CPU minutes per training")
    if plan.get("concurrent_trainings") is not None:
        count = plan["concurrent_trainings"]
        parts.append(f"{count} training{'' if count == 1 else 's'} at a time")
    return ", ".join(parts[:-1]) + " and " + parts[-1]


def upgrade_sentence(offer: dict[str, Any] | None) -> str:
    """ "The Starter plan (5.00 EUR per month) includes …: <url>" for a plan of
    :func:`next_plan` ("" for None): what the messages for scripts and AI assistants say."""
    if offer is None:
        return ""
    return (
        f"The {offer['name']} plan ({offer['price']:.2f} {offer['currency']} per month) includes "
        f"{plan_includes(offer)}: {offer['url']}"
    )


def limit_data(
    user,
    kind: str,
    *,
    used: float | None = None,
    limit: float | None = None,
    unit: str | None = None,
    resets_at: datetime | None = None,
    field: str | None = None,
    needed: dict[str, float] | None = None,
) -> dict[str, Any]:
    """What an error says about the limit that stopped a request, for clients that do not
    read its text (``LimitInfo`` in frontend/src/api/types.ts): ``limit`` (which one and how
    much of it is used), ``plan`` (the account's; None on a server without plans) and
    ``upgrade`` (:func:`next_plan` for ``field``; None when no plan on sale lifts it)."""
    plan = plan_of(user)
    return {
        "limit": {
            "kind": kind,
            "used": used,
            "limit": limit,
            "unit": unit,
            "resets_at": _iso(resets_at),
        },
        "plan": {"key": plan.key, "name": plan.name} if plan.key != IMPLICIT_PLAN else None,
        "upgrade": next_plan(user, field, needed) if field else None,
    }


@dataclass(frozen=True)
class Refusal:
    """A request refused by a limit that is no budget (trainings at a time, trainings
    waiting): the message, and what training_service.TrainingBusy carries for clients
    (``code``, ``limit``, ``plan``, ``upgrade``)."""

    message: str
    data: dict[str, Any]

    def __str__(self) -> str:
        return self.message


def _refusal(message: str, code: str, data: dict[str, Any]) -> Refusal:
    sentence = upgrade_sentence(data.get("upgrade"))
    return Refusal(f"{message} {sentence}".strip(), {"code": code, **data})


def concurrency_refusal(user, active: int) -> Refusal | None:
    """Why the account cannot start another training while ``active`` of its trainings run
    (its plan allows fewer at a time), or None."""
    limits = limits_for(user)
    allowed = limits.concurrent_trainings
    if allowed is None or active < allowed:
        return None
    count = "1 training" if allowed == 1 else f"{allowed} trainings"
    return _refusal(
        f"Your plan ({limits.plan.name}) allows {count} at a time. Wait until your running "
        "training finishes, or stop it.",
        "concurrent_trainings_limit",
        limit_data(
            user,
            "concurrent_trainings",
            used=active,
            limit=allowed,
            unit="trainings",
            field="concurrent_trainings",
        ),
    )


# Trainings of an account that may wait in the queue on a server with plans, unless
# BRICKDNN_QUEUE_MAX_WAITING or the plan ("queued_trainings") says otherwise.
DEFAULT_WAITING = 3


def default_waiting() -> int | None:
    """How many trainings of an account may wait in the queue if its plan does not say
    (None: no limit): BRICKDNN_QUEUE_MAX_WAITING, else 3 on a server with plans and no limit
    on one without (a server of your own)."""
    configured = settings.QUEUE_MAX_WAITING
    if configured is not None:
        return configured or None
    return DEFAULT_WAITING if settings.PLANS else None


def waiting_refusal(user, waiting: int) -> Refusal | None:
    """Why the account cannot put another training into the queue while ``waiting`` of its
    trainings wait there, or None."""
    limits = limits_for(user)
    allowed = limits.queued_trainings
    if allowed is None or waiting < allowed:
        return None
    count = "1 training" if allowed == 1 else f"{allowed} trainings"
    where = "This server" if limits.plan.key == IMPLICIT_PLAN else f"Your plan ({limits.plan.name})"
    return _refusal(
        f"{where} lets {count} of an account wait in the queue. Wait until one of yours has "
        "started, or cancel one.",
        "queued_trainings_limit",
        limit_data(
            user,
            "queued_trainings",
            used=waiting,
            limit=allowed,
            unit="trainings",
            field="queued_trainings",
        ),
    )


def cpu_price() -> float | None:
    """Price of one CPU hour (None: no price configured)."""
    price = settings.PRICE_PER_CPU_HOUR
    return price if price and price > 0 else None


def storage_price() -> float | None:
    price = settings.PRICE_PER_GB_MONTH
    return price if price and price > 0 else None


def cost(seconds: float | None) -> float | None:
    """What ``seconds`` of CPU time cost (None without a price)."""
    price = cpu_price()
    if price is None or seconds is None:
        return None
    return round(seconds / 3600 * price, 4)


def _money(amount: float) -> str:
    return f"{amount:.2f} {settings.PRICE_CURRENCY}"


def minutes(seconds: float | None, digits: int = 2) -> float | None:
    return round(seconds / 60, digits) if seconds is not None else None


def _min_text(seconds: float, money: bool = False) -> str:
    """``"12.5 CPU minutes"`` (with ``money``, also what they cost, if there is a price)."""
    value = seconds / 60
    number = f"{value:.1f}" if value >= 10 else f"{value:.2f}".rstrip("0").rstrip(".")
    text = f"{number or '0'} CPU minute{'' if number == '1' else 's'}"
    amount = cost(seconds)
    # Amounts below a cent would only clutter the messages.
    if money and amount is not None and amount >= 0.005:
        return f"{text} ({_money(amount)})"
    return text


def _iso(moment: datetime | None) -> str | None:
    """``2026-12-01T00:00:00Z``, the same in the REST API and in MCP tool results."""
    if moment is None:
        return None
    return moment.astimezone(dt_timezone.utc).isoformat().replace("+00:00", "Z")


# --------------------------------------------------------------------------- #
# Usage so far
# --------------------------------------------------------------------------- #


def used_seconds(
    user,
    token: ApiToken | None = None,
    connection: OAuthConnection | None = None,
    period: date | None = None,
) -> float:
    """CPU seconds counted this month (``period``) for the account, or only those caused by
    ``token`` or ``connection``."""
    records = UsageRecord.objects.filter(user=user, period=period or period_of())
    if token is not None:
        records = records.filter(api_token=token)
    if connection is not None:
        records = records.filter(connection=connection)
    return float(records.aggregate(total=Sum("quantity"))["total"] or 0.0)


@dataclass
class Budget:
    """One limit on compute this month: the account's allowance (``allowance``), the user's
    own budget for the account (``own``), or that of an API token (``token``) or a connected
    app (``app``). Seconds."""

    kind: str
    limit: float
    used: float
    name: str = ""
    resets_at: datetime | None = None
    # The account it limits (for the plan that would lift it).
    user: Any = None
    # The allowance is the smaller one of an account that has not confirmed its e-mail
    # address: confirming it lifts the limit, not a plan.
    unconfirmed: bool = False

    @property
    def remaining(self) -> float:
        return max(0.0, self.limit - self.used)

    @property
    def exhausted(self) -> bool:
        return self.used >= self.limit

    @property
    def label(self) -> str:
        return {
            "allowance": "the monthly compute allowance of this account"
            + (f" ({self.name} plan)" if self.name else ""),
            "overage": "the monthly allowance and the overage cap of this account",
            "own": "the monthly budget set for this account",
            "token": f"the monthly budget of the API token “{self.name}”",
            "app": f"the monthly budget of the connected app “{self.name}”",
        }[self.kind]

    @property
    def limit_kind(self) -> str:
        """The ``limit.kind`` of errors about this budget (:func:`limit_data`)."""
        return {
            "allowance": "cpu_time",
            "overage": "overage_cap",
            "own": "own_budget",
            "token": "token_budget",
            "app": "app_budget",
        }[self.kind]

    def upgrade(self, needed_seconds: float = 0.0) -> dict[str, Any] | None:
        """The next plan whose monthly allowance has room for what is used and
        ``needed_seconds`` more in one training (:func:`next_plan`); only the plan's
        allowance leads to one."""
        if self.kind != "allowance" or self.user is None or self.unconfirmed:
            return None
        needed = {"cpu_hours_per_month": (self.used + max(needed_seconds, MIN_RUN_SECONDS)) / 3600}
        if needed_seconds > 0:
            needed["cpu_minutes_per_run"] = needed_seconds / 60
        return next_plan(self.user, "cpu_hours_per_month", needed)

    def overage_offer(self) -> dict[str, Any] | None:
        """``{"price_per_cpu_hour", "currency"}`` when the account could switch on compute
        beyond its plan's allowance (Settings → Plan & usage) and has not: the way on without a higher
        plan."""
        if self.kind != "allowance" or self.user is None or self.unconfirmed:
            return None
        plan = plan_of(self.user)
        if plan.overage_price_per_cpu_hour is None or not overage_billable(self.user):
            return None
        return {
            "price_per_cpu_hour": plan.overage_price_per_cpu_hour,
            "currency": settings.PRICE_CURRENCY,
        }

    def data(self, needed_seconds: float = 0.0) -> dict[str, Any]:
        """What an error about this budget carries (see :class:`BudgetError`)."""
        data = {
            "budget": self.to_dict(),
            "resets_at": _iso(self.resets_at),
            **limit_data(
                self.user,
                self.limit_kind,
                used=minutes(self.used),
                limit=minutes(self.limit),
                unit="cpu_minutes",
                resets_at=self.resets_at,
            ),
        }
        if self.unconfirmed:
            # Confirming the e-mail address gives the whole allowance of the plan.
            plan = plan_of(self.user)
            data["confirm_email"] = {"cpu_minutes": (plan.cpu_hours_per_month or 0) * 60}
        if self.kind == "allowance":
            data["upgrade"] = self.upgrade(needed_seconds)
            data["overage"] = self.overage_offer()
            if pricing_url() and not self.unconfirmed:
                data["upgrade_url"] = pricing_url()  # where plans are compared and bought
        return data

    @property
    def how_to_raise(self) -> str:
        pricing = pricing_url()
        offer, overage = self.upgrade(), self.overage_offer()
        if self.unconfirmed:
            hours = plan_of(self.user).cpu_hours_per_month or 0
            higher = (
                "Confirm the e-mail address of your account (Settings → Profile) to use the whole "
                f"{hours:g} CPU hour{'' if hours == 1 else 's'} per month of your plan."
            )
        elif offer is not None:
            higher = upgrade_sentence(offer)
        elif overage is not None:
            higher = (
                "You can allow compute beyond the allowance in Settings → Plan & usage, at "
                f"{overage['price_per_cpu_hour']:.2f} {overage['currency']} per CPU hour."
            )
        elif pricing:
            higher = f"Higher plans include more: {pricing}"
        elif len(plans()) > 1:
            higher = "Higher plans include more (see Settings → Plan & usage)."
        else:
            higher = "Ask the operator of this server for a higher allowance."
        return {
            "allowance": higher,
            "overage": "You can raise the overage cap in Settings → Plan & usage.",
            "own": "You can raise it in Settings → Plan & usage.",
            "token": "Its owner can raise it in Settings → API & agents.",
            "app": "Its owner can raise it in Settings → API & agents (connected apps).",
        }[self.kind]

    def exhausted_message(self) -> str:
        resets = f" It resets on {_day(self.resets_at)} (UTC)." if self.resets_at else ""
        return (
            f"{self.label[0].upper()}{self.label[1:]} is used up: {_min_text(self.used, True)} of "
            f"{_min_text(self.limit, True)} this month.{resets} {self.how_to_raise}"
        )

    def to_dict(self) -> dict[str, Any]:
        return {
            "kind": self.kind,
            "name": self.name or None,
            "limit_cpu_minutes": minutes(self.limit),
            "used_cpu_minutes": minutes(self.used),
            "remaining_cpu_minutes": minutes(self.remaining),
            "exhausted": self.exhausted,
        }


def compute_budgets(actor: Actor, period: date | None = None) -> list[Budget]:
    """The budgets on compute that apply to ``actor`` this month."""
    period = period or period_of()
    resets = period_end(period)
    limits = limits_for(actor.user)
    budgets: list[Budget] = []
    account = None
    allowance = ("allowance", limits.monthly_seconds)
    if limits.overage:
        # Beyond the allowance up to the user's cap (no cap: no limit but their own budget).
        cap = limits.overage_cap_seconds
        allowance = ("overage", limits.monthly_seconds + cap if cap is not None else None)  # type: ignore[operator]
    for kind, limit in (allowance, ("own", limits.own_seconds)):
        if limit is not None:
            if account is None:
                account = used_seconds(actor.user, period=period)
            named = kind == "allowance" and limits.plan.key != IMPLICIT_PLAN
            name = limits.plan.name if named else ""
            unconfirmed = kind == "allowance" and limits.unconfirmed
            budgets.append(Budget(kind, limit, account, name, resets, actor.user, unconfirmed))
    token, connection = actor.token, actor.connection
    if token is not None and token.budget_cpu_minutes is not None:
        used = used_seconds(actor.user, token=token, period=period)
        limit = token.budget_cpu_minutes * 60
        budgets.append(Budget("token", limit, used, token.name, resets, actor.user))
    if connection is not None and connection.budget_cpu_minutes is not None:
        used = used_seconds(actor.user, connection=connection, period=period)
        name = connection.client.name
        limit = connection.budget_cpu_minutes * 60
        budgets.append(Budget("app", limit, used, name, resets, actor.user))
    return budgets


# --------------------------------------------------------------------------- #
# Errors
# --------------------------------------------------------------------------- #


class BudgetError(APIException):
    """A budget or quota does not allow the request (403). The message says which one, how
    much is used and how to get more; ``data`` is the same for clients that do not read text:
    ``code``, ``limit`` and ``plan`` (:func:`limit_data`) and ``upgrade``, the next plan that
    lifts the limit, with its price, what it includes and where to get it (null: none)."""

    status_code = status.HTTP_403_FORBIDDEN
    default_code = "budget_exceeded"

    def __init__(self, message: str, data: dict[str, Any] | None = None, code: str | None = None):
        super().__init__(message, code or self.default_code)
        self.message = message
        self.data = {"code": code or self.default_code, **(data or {})}

    def body(self) -> dict[str, Any]:
        return {"detail": self.message, **self.data}


class BudgetExceeded(BudgetError):
    """A compute budget is used up (or reserved by running trainings)."""


class EstimateTooHigh(BudgetError):
    """The training would clearly need more CPU time than it may use."""

    default_code = "estimate_too_high"


class StorageQuotaExceeded(BudgetError):
    default_code = "storage_quota_exceeded"


class FeatureNotInPlan(BudgetError):
    """The account's plan does not include a feature (:func:`require_feature`)."""

    default_code = "feature_not_in_plan"


class PlanLimitExceeded(BudgetError):
    """More of something than the account's plan allows (:func:`check_plan_limit`)."""

    default_code = "plan_limit_exceeded"


def _exceeded(budget: Budget) -> BudgetExceeded:
    return BudgetExceeded(budget.exhausted_message(), budget.data())


def exception_handler(exc: Exception, context: dict[str, Any]):
    """Django REST framework's handler, with the whole body of a :class:`BudgetError` in the
    answer (``code``, ``limit``, ``upgrade`` …) wherever a view lets one through."""
    from rest_framework.views import exception_handler as default_handler

    response = default_handler(exc, context)
    if response is not None and isinstance(exc, BudgetError):
        response.data = exc.body()
    return response


def check_compute(actor: Actor) -> list[Budget]:
    """Raise :class:`BudgetExceeded` if a budget of ``actor`` is used up."""
    budgets = compute_budgets(actor)
    for budget in budgets:
        if budget.exhausted:
            raise _exceeded(budget)
    return budgets


# --------------------------------------------------------------------------- #
# Starting a training
# --------------------------------------------------------------------------- #


@dataclass
class RunLimit:
    """The CPU time a new run may use (None: unlimited), why, and the message the run
    stops with when it is used up."""

    seconds: float | None
    reason: str | None = None  # "budget" | "run_limit"
    message: str = ""
    budget: Budget | None = None
    # For the per-run limit: "the most one training may use with the Free plan".
    per_run: str = ""

    def job(self) -> dict[str, Any] | None:
        """``limits`` for job.json (see brickdnn.training.state)."""
        if self.seconds is None:
            return None
        return {"cpu_seconds": self.seconds, "reason": self.reason, "message": self.message}


def _reserved(runs) -> float:
    """CPU time the active ``runs`` (waiting in the queue or training) may still use within
    their limits."""
    return sum(
        max(0.0, run.cpu_limit_seconds - run.cpu_seconds)
        for run in runs
        if run.cpu_limit_seconds is not None
    )


def _label_jobs_reserved(actor: Actor, kind: str) -> float:
    """CPU time the active jobs of label sets (labeling_jobs.py) may still use: they
    reserve their limit like trainings do."""
    from .models import LabelJob

    jobs = LabelJob.objects.filter(owner=actor.user, status__in=("queued", "running"))
    if kind == "token":
        jobs = jobs.filter(params__token=actor.token.pk if actor.token else None)
    elif kind == "app":
        jobs = jobs.filter(params__connection=actor.connection.pk if actor.connection else None)
    return sum(
        max(0.0, float((job.params or {}).get("cpu_limit") or 0) - job.cpu_seconds)
        for job in jobs.only("params", "cpu_seconds")
    )


def run_limit(actor: Actor, exclude: Any = None) -> RunLimit:
    """The limit for a new run of ``actor``. Raises :class:`BudgetExceeded` if a budget is
    used up or the rest is reserved by active runs (``exclude``: a run not to count).

    Call it under the start lock, after the active runs were synced."""
    budgets = check_compute(actor)
    active = TrainingRun.objects.filter(owner=actor.user, status__in=ACTIVE_STATUSES)
    if exclude is not None:
        active = active.exclude(pk=exclude)
    candidates: list[tuple[float, str, Budget | None]] = []
    cap = limits_for(actor.user).run_seconds
    if cap is not None:
        candidates.append((cap, "run_limit", None))
    for budget in budgets:
        runs = active
        if budget.kind == "token":
            runs = active.filter(api_token=actor.token)
        elif budget.kind == "app":
            runs = active.filter(connection=actor.connection)
        reserved = _reserved(runs) + _label_jobs_reserved(actor, budget.kind)
        available = budget.remaining - reserved
        if available < MIN_RUN_SECONDS:
            if reserved <= 0 and budget.exhausted:
                raise _exceeded(budget)
            if reserved <= 0:
                label = budget.label[0].upper() + budget.label[1:]
                resets = (
                    f" It resets on {_day(budget.resets_at)} (UTC)." if budget.resets_at else ""
                )
                raise BudgetExceeded(
                    f"{label} is almost used up: {_min_text(budget.used, True)} of "
                    f"{_min_text(budget.limit, True)} this month, too little is left for a training."
                    f"{resets} {budget.how_to_raise}",
                    budget.data(),
                )
            # Waiting helps here, so no plan is suggested.
            data = {**budget.data(), "upgrade": None, "overage": None, "reserved": True}
            data.pop("upgrade_url", None)
            raise BudgetExceeded(
                f"What is left of {budget.label} ({_min_text(budget.remaining)}) is reserved by "
                "trainings that are still running. Wait until they finish, or stop one.",
                data,
            )
        candidates.append((available, "budget", budget))
    if not candidates:
        return RunLimit(None)
    seconds, reason, budget = min(candidates, key=lambda item: item[0])
    if budget is None:
        message = f"Stopped: this run used {_min_text(seconds)}, {_per_run(actor.user)}."
    else:
        message = (
            f"Stopped: the compute budget ran out ({budget.label}; "
            f"{_min_text(budget.remaining)} were left when the run started)."
        )
    return RunLimit(seconds, reason, message, budget, _per_run(actor.user))


def _per_run(user) -> str:
    """ "the most one training may use with the Free plan" (or "on this server")."""
    plan = plan_of(user)
    where = "on this server" if plan.key == IMPLICIT_PLAN else f"with the {plan.name} plan"
    return f"the most one training may use {where}"


def estimate_verdict(estimate: Estimate | None, limit: RunLimit) -> tuple[str | None, str | None]:
    """``(refusal, warning)`` for a run with ``estimate`` that may use ``limit``."""
    if estimate is None or limit.seconds is None:
        return None, None
    what = (
        limit.per_run
        if limit.reason == "run_limit"
        else f"what is left of {limit.budget.label}"
        if limit.budget
        else "what is left"
    )
    estimated = (
        f"The estimated CPU time of this training is {_min_text(estimate.cpu_seconds)} "
        f"(roughly {_min_text(estimate.low)} to {_min_text(estimate.high)})"
    )
    if estimate.low > limit.seconds:
        return (
            f"{estimated}, far more than it can use: {_min_text(limit.seconds)}, {what}. "
            "Train fewer epochs, on fewer samples (Max. samples) or a smaller network.",
            None,
        )
    if estimate.cpu_seconds > limit.seconds:
        return None, (
            f"{estimated}, more than it can use ({_min_text(limit.seconds)}, {what}): it will "
            "probably be stopped before it finishes, keeping the weights trained so far."
        )
    return None, None


# What a refusal, warning or stopped run says about its limit besides the message
# (:func:`limit_data`, :meth:`Budget.data`). "confirm_email": the limit is the smaller
# allowance of an account whose e-mail address is not confirmed, so the app can say that
# confirming it helps instead of only "used up".
HINT_KEYS = ("limit", "plan", "upgrade", "overage", "confirm_email")


def estimate_hint(actor: Actor, estimate: Estimate, limit: RunLimit) -> dict[str, Any]:
    """``{"limit", "plan", "upgrade", …}`` for a run whose estimate exceeds what it may use
    (``limit``): which limit that is, and the next plan with room for the whole training."""
    if limit.budget is not None:
        return {
            key: value
            for key, value in limit.budget.data(estimate.cpu_seconds).items()
            if key in (*HINT_KEYS, "upgrade_url")
        }
    user = actor.user
    needed = {
        "cpu_minutes_per_run": estimate.cpu_seconds / 60,
        "cpu_hours_per_month": (used_seconds(user) + estimate.cpu_seconds) / 3600,
    }
    return limit_data(
        user,
        "run_time",
        limit=minutes(limit.seconds),
        unit="cpu_minutes",
        field="cpu_minutes_per_run",
        needed=needed,
    )


def estimate_check(
    actor: Actor, estimate: Estimate | None, limit: RunLimit
) -> tuple[str | None, str | None, dict[str, Any]]:
    """:func:`estimate_verdict` with where it leads: ``(refusal, warning, hint)``. The
    message names the plan of :func:`estimate_hint`, if there is one."""
    refusal, warning = estimate_verdict(estimate, limit)
    if estimate is None or (refusal is None and warning is None):
        return None, None, {}
    hint = estimate_hint(actor, estimate, limit)
    sentence = upgrade_sentence(hint.get("upgrade"))
    if sentence:
        refusal = f"{refusal} Or: {sentence}" if refusal else None
        warning = f"{warning} {sentence}" if warning else None
    return refusal, warning, hint


def estimate_too_high(
    actor: Actor, estimate: Estimate | None, refusal: str, hint: dict[str, Any]
) -> EstimateTooHigh:
    """The error of a start that :func:`estimate_check` refuses."""
    return EstimateTooHigh(refusal, {**estimate_data(actor, estimate), **hint})


def estimate_data(actor: Actor, estimate: Estimate | None, exclude: Any = None) -> dict[str, Any]:
    """``{"estimate", "budget"}`` for the training check (web, REST and MCP): the estimated
    CPU time of a planned run and whether the budgets allow it. A refusal or warning comes
    with ``limit``, ``plan`` and ``upgrade`` like the errors (:func:`limit_data`)."""
    data: dict[str, Any] = {"estimate": None, "budget": None}
    if estimate is not None:
        data["estimate"] = {
            "cpu_minutes": minutes(estimate.cpu_seconds),
            "low_cpu_minutes": minutes(estimate.low),
            "high_cpu_minutes": minutes(estimate.high),
            "cost": cost(estimate.cpu_seconds),
            "currency": settings.PRICE_CURRENCY if cpu_price() is not None else None,
            "basis": estimate.basis,
            "note": ESTIMATE_NOTE,
            "details": estimate.details,
            # The processor cores it may use at once: a minute of training is up to this
            # many CPU minutes.
            "cores": training_cores(),
        }
    period = period_of()
    remaining = [b.remaining for b in compute_budgets(actor, period)]
    budget: dict[str, Any] = {
        "allowed": True,
        "reason": None,
        "warning": None,
        "run_limit_cpu_minutes": None,
        "limit_reason": None,
        # What is left this month of the budgets that apply (null: none applies).
        "remaining_cpu_minutes": minutes(min(remaining)) if remaining else None,
        "resets_at": _iso(period_end(period)),
    }
    try:
        check_storage(actor.user)
        limit = run_limit(actor, exclude=exclude)
    except BudgetError as exc:
        budget.update(allowed=False, reason=exc.message, code=exc.data["code"])
        budget.update({key: exc.data[key] for key in HINT_KEYS if key in exc.data})
    else:
        refusal, warning, hint = estimate_check(actor, estimate, limit)
        budget.update(
            allowed=refusal is None,
            reason=refusal,
            warning=warning,
            run_limit_cpu_minutes=minutes(limit.seconds),
            limit_reason=limit.reason,
        )
        budget.update(hint)
        if refusal is not None:
            budget["code"] = "estimate_too_high"
        elif warning is not None:
            budget["warning_code"] = "estimate_above_limit"
    data["budget"] = budget
    return data


# --------------------------------------------------------------------------- #
# Counting usage
# --------------------------------------------------------------------------- #


def fallback_threads() -> int:
    """CPU threads a training uses, for runs that did not report their CPU time."""
    with contextlib.suppress(ValueError):
        threads = int(os.environ.get("OMP_NUM_THREADS", ""))
        if threads > 0:
            return threads
    return os.cpu_count() or 1


def training_cores() -> int:
    """The processor cores a training started now may use at once, the same for every plan
    and model: the CPU threads the training workers give each training (the fewest of those
    online), or, when the web server trains itself or no worker is online, OMP_NUM_THREADS
    (all CPUs without it; deploy/server/compose.yml gives the web server the worker's
    number). Its CPU time grows up to this many times as fast as the clock."""
    from . import training_queue

    if training_queue.enabled():
        workers = training_queue.alive_workers()
        if workers:
            return max(1, min(worker.threads for worker in workers))
    return training_state.training_cores()


def measured_cpu(run: TrainingRun, state: dict[str, Any] | None) -> float | None:
    """The CPU time ``run`` used so far: what the runner reported, or for a run that ended
    without a report, its wall time × the CPU threads of a training."""
    usage = state.get("usage") if isinstance(state, dict) else None
    value = usage.get("cpu_seconds") if isinstance(usage, dict) else None
    if isinstance(value, (int, float)) and not isinstance(value, bool) and value >= 0:
        return float(value)
    if run.status in TERMINAL_STATUSES:
        start = run.started_at or run.created_at
        end = run.finished_at or timezone.now()
        if start is not None and end > start:
            return (end - start).total_seconds() * (run.cores or fallback_threads())
    return None


def overage_part(user, seconds: float) -> float:
    """How much of ``seconds`` that the account uses now is beyond its plan's monthly
    allowance, with overage switched on (0 otherwise). Call before counting them."""
    limits = limits_for(user)
    if not limits.overage or limits.monthly_seconds is None:
        return 0.0
    before = used_seconds(user)
    return max(0.0, min(seconds, before + seconds - limits.monthly_seconds))


def _record(
    actor: Actor, kind: str, seconds: float, run: TrainingRun | None, overage: float = 0.0
) -> UsageRecord:
    return UsageRecord.objects.create(
        overage=overage,
        user=actor.user,
        source=actor.source,
        api_token=actor.token,
        connection=actor.connection,
        via=actor.via,
        kind=kind,
        quantity=seconds,
        unit=UNIT,
        run=run,
        run_name=run.name if run is not None else "",
        period=period_of(),
    )


def record_run(run: TrainingRun, measured: float, final: bool = False) -> float:
    """Count the CPU time of ``run`` up to ``measured`` (its total so far) in the ledger and
    return what was added. Safe across server processes: what another process counted
    already is not counted again. Small amounts wait for the next call unless ``final``."""
    previous = run.cpu_seconds or 0.0
    delta = measured - previous
    if delta <= 0 or (delta < RECORD_STEP_SECONDS and not final):
        return 0.0
    with transaction.atomic():
        updated = TrainingRun.objects.filter(pk=run.pk, cpu_seconds=previous).update(
            cpu_seconds=measured
        )
        if not updated:  # counted by another process meanwhile
            current = TrainingRun.objects.filter(pk=run.pk).values_list("cpu_seconds", flat=True)
            run.cpu_seconds = next(iter(current), previous)
            return 0.0
        period = period_of()
        over = overage_part(run.owner, delta)
        rows = UsageRecord.objects.filter(run=run, kind="training", period=period).update(
            quantity=F("quantity") + delta, overage=F("overage") + over, updated_at=timezone.now()
        )
        if not rows:
            _record(Actor.of_run(run), "training", delta, run, over)
    run.cpu_seconds = measured
    return delta


def record_prediction(actor: Actor, run: TrainingRun, seconds: float) -> None:
    if seconds > 0:
        _record(actor, "prediction", seconds, run, overage_part(actor.user, seconds))


def over_budget(run: TrainingRun) -> tuple[str, str] | None:
    """``(reason, message)`` if the active ``run`` must stop: it used the most one run may
    use, or a budget it counts against is used up."""
    cap = limits_for(run.owner).run_seconds
    if cap is not None and run.cpu_seconds >= cap:
        return "run_limit", (
            f"Stopped: this run used {_min_text(run.cpu_seconds)}, {_per_run(run.owner)}."
        )
    for budget in compute_budgets(Actor.of_run(run)):
        if budget.exhausted:
            return "budget", f"Stopped: {budget.exhausted_message()}"
    return None


def stop_hint(run: TrainingRun) -> dict[str, Any] | None:
    """For a run that a limit stopped or kept from starting (``stop_reason`` "run_limit" or
    "budget"): ``{"limit", "plan", "upgrade", …}`` like the errors (:func:`limit_data`), as
    things are now. None for other runs, and once the budget has room again."""
    if run.stop_reason == "run_limit":
        cap = run.cpu_limit_seconds or limits_for(run.owner).run_seconds
        return limit_data(
            run.owner,
            "run_time",
            used=minutes(run.cpu_seconds or 0.0),
            limit=minutes(cap),
            unit="cpu_minutes",
            field="cpu_minutes_per_run",
        )
    if run.stop_reason == "budget":
        for budget in compute_budgets(Actor.of_run(run)):
            if budget.exhausted:
                return {key: value for key, value in budget.data().items() if key in HINT_KEYS}
    return None


# --------------------------------------------------------------------------- #
# Storage
# --------------------------------------------------------------------------- #


def folder_size(path: Path) -> int:
    total = 0
    with contextlib.suppress(OSError):
        for item in path.rglob("*"):
            with contextlib.suppress(OSError):
                if item.is_file() and not item.is_symlink():
                    total += item.stat().st_size
    return total


def storage_used(user) -> dict[str, int]:
    """Bytes the account stores now: ``{"data_sources", "datasets", "training_runs",
    "label_sets", "total"}``. Runs that finished before sizes were recorded are measured once."""
    from .training_service import run_dir

    for run in TrainingRun.objects.filter(
        owner=user, size_bytes__isnull=True, status__in=TERMINAL_STATUSES
    ).only("pk"):
        TrainingRun.objects.filter(pk=run.pk).update(size_bytes=folder_size(run_dir(run.pk)))
    sources = DataSource.objects.filter(owner=user).aggregate(n=Sum("size_bytes"))["n"] or 0
    datasets = Dataset.objects.filter(owner=user).aggregate(n=Sum("size_bytes"))["n"] or 0
    runs = TrainingRun.objects.filter(owner=user).aggregate(n=Sum("size_bytes"))["n"] or 0
    # Images, thumbnails and masks of label sets (labeling.py); the labels themselves are rows
    # in the database and do not count.
    labels = LabelSet.objects.filter(owner=user).aggregate(n=Sum("size_bytes"))["n"] or 0
    return {
        "data_sources": int(sources),
        "datasets": int(datasets),
        "training_runs": int(runs),
        "label_sets": int(labels),
        "total": int(sources + datasets + runs + labels),
    }


def _size(size: float) -> str:
    for unit, factor in (("GB", 1024**3), ("MB", 1024**2), ("kB", 1024)):
        if size >= factor:
            return f"{size / factor:.1f} {unit}"
    return f"{int(size)} bytes"


def check_storage(user, adding: int = 0) -> None:
    """Raise :class:`StorageQuotaExceeded` if ``adding`` more bytes do not fit (with 0:
    if the quota is used up)."""
    limit = limits_for(user).storage_bytes
    if limit is None:
        return
    used = storage_used(user)["total"]
    if used + max(0, adding) <= limit and (adding > 0 or used < limit):
        return
    if adding > 0 and used < limit:
        message = (
            f"This upload ({_size(adding)}) does not fit into the storage of this account: "
            f"{_size(used)} of {_size(limit)} are used."
        )
    else:
        message = f"The storage of this account is full: {_size(used)} of {_size(limit)}."
    pricing = pricing_url()
    hint = limit_data(
        user,
        "storage",
        used=used,
        limit=limit,
        unit="bytes",
        field="storage_gb",
        # Room for what is stored and the upload (or a little more, if it is just full).
        needed={"storage_gb": (used + max(adding, 1)) / 1024**3},
    )
    sentence = upgrade_sentence(hint["upgrade"])
    message += " Delete data sources, datasets, label sets or training runs you no longer need" + (
        f". Or: {sentence}"
        if sentence
        else f", or choose a plan with more storage: {pricing}"
        if pricing
        else ", or ask the operator of this server for more space."
    )
    data: dict[str, Any] = {
        "storage": {"used_bytes": used, "limit_bytes": limit, "adding_bytes": adding},
        **hint,
    }
    if pricing:
        data["upgrade_url"] = pricing
    raise StorageQuotaExceeded(message, data)


# --------------------------------------------------------------------------- #
# Overview (Settings → Plan & usage, API, MCP)
# --------------------------------------------------------------------------- #


def _sources(user, period: date) -> list[dict[str, Any]]:
    """This month's usage by the web app, each API token and each connected app."""
    rows = (
        UsageRecord.objects.filter(user=user, period=period)
        .values("source", "api_token", "connection", "via")
        .annotate(total=Sum("quantity"))
        .order_by("-total")
    )
    tokens = {t.pk: t for t in ApiToken.objects.filter(owner=user, connection__isnull=True)}
    apps = {c.pk: c for c in OAuthConnection.objects.filter(owner=user).select_related("client")}
    result: list[dict[str, Any]] = []
    for row in rows:
        token = tokens.get(row["api_token"])
        app = apps.get(row["connection"])
        budget = None
        if token is not None:
            budget = token.budget_cpu_minutes
        elif app is not None:
            budget = app.budget_cpu_minutes
        name = row["via"] or ("Web app" if row["source"] == "web" else "")
        result.append(
            {
                "source": row["source"],
                "id": row["api_token"] or row["connection"],
                "name": name,
                "deleted": row["source"] != "web" and token is None and app is None,
                "used_cpu_minutes": minutes(row["total"]),
                "budget_cpu_minutes": budget,
                "cost": cost(row["total"]),
            }
        )
    return result


def usage_summary(actor: Actor) -> dict[str, Any]:
    """This month's usage, limits, what is left and when it resets (``Usage`` in
    frontend/src/api/types.ts). Sync the account's active runs first."""
    user = actor.user
    period = period_of()
    limits = limits_for(user)
    used = used_seconds(user, period=period)
    by_kind = {
        row["kind"]: minutes(row["total"])
        for row in UsageRecord.objects.filter(user=user, period=period)
        .values("kind")
        .annotate(total=Sum("quantity"))
    }
    account_limits = [
        b.limit for b in compute_budgets(Actor(user), period) if b.kind in ACCOUNT_KINDS
    ]
    limit = min(account_limits) if account_limits else None
    overage_used = float(
        UsageRecord.objects.filter(user=user, period=period).aggregate(n=Sum("overage"))["n"] or 0.0
    )
    plan = limits.plan
    # Other plans are only mentioned when the server sells some (plans with prices).
    offered = [p.to_dict() for p in plans().values() if p.price is not None]
    storage = storage_used(user)
    price, gb_price = cpu_price(), storage_price()
    caller = None
    if actor.source != "web":
        own = [b for b in compute_budgets(actor, period) if b.kind in ("token", "app")]
        caller = {
            "source": actor.source,
            "id": actor.token.pk if actor.token else actor.connection.pk,  # type: ignore[union-attr]
            "name": actor.via,
            "used_cpu_minutes": minutes(
                used_seconds(user, token=actor.token, connection=actor.connection, period=period)
            ),
            "budget_cpu_minutes": minutes(own[0].limit) if own else None,
            "remaining_cpu_minutes": minutes(own[0].remaining) if own else None,
        }
    remaining = [b.remaining for b in compute_budgets(actor, period)]
    active = TrainingRun.objects.filter(owner=user, status__in=ACTIVE_STATUSES)
    return {
        "period": {"start": period.isoformat(), "resets_at": _iso(period_end(period))},
        "plan": plan.to_dict(),
        # No limit of the plan applies (still measured); the own budgets do.
        "unlimited": limits.unlimited,
        "plans": offered if len(offered) > 1 else [],
        # Where plans can be bought, on a server that sells them (else null).
        "upgrade_url": pricing_url(),
        # The next plan on sale with more compute and with more storage (null: none, or no
        # plans are sold): what the usage indicator links to when a limit comes close.
        "next_plans": {
            "compute": next_plan(user, "cpu_hours_per_month"),
            "storage": next_plan(user, "storage_gb"),
        },
        "overage": {
            "available": plan.overage_price_per_cpu_hour is not None
            and not limits.unlimited
            and overage_billable(user),
            "enabled": limits.overage,
            "price_per_cpu_hour": plan.overage_price_per_cpu_hour,
            "currency": settings.PRICE_CURRENCY,
            "cap_cpu_hours": (
                round(limits.overage_cap_seconds / 3600, 3)
                if limits.overage_cap_seconds is not None
                else None
            ),
            "used_cpu_minutes": minutes(overage_used),
            "cost": (
                round(overage_used / 3600 * plan.overage_price_per_cpu_hour, 4)
                if plan.overage_price_per_cpu_hour is not None
                else None
            ),
        },
        "compute": {
            "unit": "cpu_minutes",
            "used": minutes(used),
            "limit": minutes(limit),
            "remaining": minutes(max(0.0, limit - used)) if limit is not None else None,
            # What the caller (with its token or app budget) can still use.
            "available": minutes(min(remaining)) if remaining else None,
            "allowance": minutes(limits.monthly_seconds),
            "own_budget": minutes(limits.own_seconds),
            "run_limit": minutes(limits.run_seconds),
            # The processor cores a training may use at once (the same for every plan): a
            # minute of training is up to this many CPU minutes.
            "cores_per_training": training_cores(),
            "reserved_by_active_runs": minutes(_reserved(active)),
            "by_kind": {kind: by_kind.get(kind, 0.0) for kind in ("training", "prediction")},
            "by_source": _sources(user, period),
        },
        "storage": {
            "used_bytes": storage["total"],
            "limit_bytes": limits.storage_bytes,
            "remaining_bytes": (
                max(0, limits.storage_bytes - storage["total"])
                if limits.storage_bytes is not None
                else None
            ),
            "by_kind": {k: v for k, v in storage.items() if k != "total"},
        },
        "prices": {
            "currency": settings.PRICE_CURRENCY if (price or gb_price) else None,
            "per_cpu_hour": price,
            "per_gb_month": gb_price,
            "compute_cost": cost(used),
            "compute_limit_cost": cost(limit),
            "storage_cost_per_month": (
                round(storage["total"] / 1024**3 * gb_price, 4) if gb_price else None
            ),
        },
        "caller": caller,
    }


def token_usage(user, period: date | None = None) -> dict[tuple[str, int], float]:
    """This month's CPU minutes by ``("token", id)`` and ``("app", id)``."""
    rows = (
        UsageRecord.objects.filter(user=user, period=period or period_of())
        .filter(Q(api_token__isnull=False) | Q(connection__isnull=False))
        .values("api_token", "connection")
        .annotate(total=Sum("quantity"))
    )
    usage: dict[tuple[str, int], float] = {}
    for row in rows:
        key = ("token", row["api_token"]) if row["api_token"] else ("app", row["connection"])
        usage[key] = usage.get(key, 0.0) + (minutes(row["total"]) or 0.0)
    return usage


def export_records(user) -> dict[str, Any]:
    """usage.json of the account's data export: the ledger and the limits."""
    limits = limits_for(user)
    return {
        "plan": limits.plan.key,
        "plan_bought_until": (
            {"plan": profile.pass_plan, "until": profile.pass_until}
            if (profile := _profile(user)) is not None and profile.pass_plan
            else None
        ),
        "unlimited": limits.unlimited,
        "overage_enabled": limits.overage,
        "overage_cap_cpu_hours": (
            limits.overage_cap_seconds / 3600 if limits.overage_cap_seconds is not None else None
        ),
        "limits": {
            "cpu_minutes_per_month": minutes(limits.monthly_seconds),
            "own_monthly_budget_cpu_minutes": minutes(limits.own_seconds),
            "cpu_minutes_per_run": minutes(limits.run_seconds),
            "storage_bytes": limits.storage_bytes,
        },
        "records": [
            {
                "month": record.period.isoformat()[:7],
                "kind": record.kind,
                "quantity": record.quantity,
                "overage": record.overage,
                "unit": record.unit,
                "source": record.source,
                "via": record.via or None,
                "training_run": str(record.run_id) if record.run_id else None,
                "run_name": record.run_name or None,
                "created_at": record.created_at,
                "updated_at": record.updated_at,
            }
            for record in UsageRecord.objects.filter(user=user).order_by("created_at", "pk")
        ],
    }
