"""Paid plans with Paddle Billing: a subscription at Paddle sets the account's plan.

Paddle is the merchant of record: it sells the plans, takes the payments, handles the tax and
sends the invoices (paddle.py has the API calls). Brick DNN keeps for each paying account its
customer and subscription at Paddle (:class:`BillingCustomer`) and gives it the plan the
subscription pays for (``budgets.set_plan``); the limits themselves are those of budgets.py.

**Off unless configured** (:func:`config`): the environment, the client-side token, the price
of at least one plan, the API key and the webhook secret. With billing off, :func:`info` says
so, every other endpoint answers 404 and the app shows no prices.

**Paying per year** is optional: with ``BRICKDNN_PADDLE_PRICES_YEARLY`` (a yearly Paddle
price per plan) and ``price_per_year`` in the plan, the pricing page offers both. The plan and
its monthly allowances are the same; only the price and the period Paddle bills differ. A
subscription keeps its interval when its plan is changed here.

**A plan for some months, paid once** (a semester pass) is optional too: with
``BRICKDNN_PADDLE_PRICES_PASS`` (a one-time Paddle price) and ``pass_price`` and
``pass_months`` in the plan. Its checkout makes a transaction at Paddle, not a subscription:
when Paddle reports it as completed, the account gets the plan until the months are over
(``UserProfile.pass_plan`` and ``pass_until``); nothing renews and nothing has to be
cancelled. A subscription, if the account has one, decides the plan while it runs.

**Buying a plan.** The account page asks for a checkout (:func:`checkout`): the account gets
a customer at Paddle with its e-mail address, and the browser opens Paddle's checkout for
that customer and the price of the plan. Nothing the browser says is trusted afterwards:
Paddle reports the subscription with a signed notification (:func:`handle_event`), and it
only counts for the account whose customer it belongs to; the plan comes from its price.

**What the status means** (:func:`entitled_plan`): ``active`` and ``trialing`` give the plan;
``past_due`` (a payment failed, Paddle retries) keeps it for ``BRICKDNN_PADDLE_GRACE_DAYS``;
``paused``, ``canceled`` or no subscription mean the default (free) plan. A cancellation to
the end of the paid period keeps the plan until Paddle reports the end. Nothing is deleted
when a plan ends; the limits of the default plan apply.

Accounts marked **unlimited** (budgets.py) need no subscription and their plan is never
touched. A plan the operator sets by hand stays until the account's subscription changes.

**Notifications** can arrive twice, late or in the wrong order: each is processed once (its
id is kept, :class:`BillingEvent`), and one that is older than what is already known about
the subscription is ignored. Once a day ``manage.py billing_sync`` (the cleanup service)
asks Paddle for every subscription again, in case a notification was lost, ends grace
periods and bills overage.

**Refunds** are made at Paddle. A refund of the whole payment for a plan ends the plan at once,
as the refund policy says (:func:`apply_refund`); a partial refund changes nothing.

**Overage** (compute beyond the allowance, which users of a paid plan can switch on): the
usage ledger marks it per calendar month (``UsageRecord.overage``). After the month, or when
the subscription is about to end, :func:`charge_overage` bills it to the subscription as a
one-time charge, at most up to the account's cap. The charge is saved as ``pending`` before
Paddle is asked and updated with the answer: if the answer is lost (a crash, a timeout), it
stays pending and is never billed again by itself.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from datetime import timezone as dt_timezone
from decimal import ROUND_HALF_UP, Decimal
from typing import Any

from django.conf import settings
from django.core import checks
from django.db import IntegrityError, transaction
from django.db.models import Sum
from django.db.models.signals import pre_delete
from django.dispatch import receiver
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.exceptions import APIException, NotFound

from . import budgets
from .models import BillingCustomer, BillingEvent, OverageCharge, UsageRecord
from .paddle import PaddleClient, PaddleError, PaddleUnavailable

logger = logging.getLogger(__name__)

ENVIRONMENTS = ("sandbox", "live")
# Statuses of a subscription that gives its plan, and of one that still exists at Paddle.
ENTITLED = ("active", "trialing")
# Paddle's error for an update whose immediate charge is below its minimum charge.
BELOW_CHARGE_LIMIT = "subscription_update_transaction_balance_less_than_charge_limit"
LIVE = (*ENTITLED, "past_due", "paused")
PRICING_PATH = "/pricing"
# How often a subscription is billed: every plan has a monthly price, some a yearly one too.
INTERVALS = ("month", "year")
# What a checkout can be for: a subscription with one of the intervals, or the plan for some
# months, paid once.
PASS = "pass"
# Paddle's error when a customer with the e-mail address exists already.
CUSTOMER_EXISTS = "customer_already_exists"
# A refused overage charge is tried again on the following days, this often in total.
MAX_CHARGE_ATTEMPTS = 5
# Currencies without a smaller unit (Paddle's amounts are in the smallest unit).
ZERO_DECIMAL = ("JPY", "KRW", "VND", "CLP")


# --------------------------------------------------------------------------- #
# Configuration
# --------------------------------------------------------------------------- #


@dataclass(frozen=True)
class Config:
    """The Paddle settings of this server. ``problems`` says what is missing or wrong when
    some of it is set; billing is on only without problems."""

    environment: str
    client_token: str
    api_key: str
    webhook_secrets: tuple[str, ...]
    # Plan key -> its Paddle prices; the first one is sold, the others are older prices that
    # existing subscriptions may still have.
    prices: dict[str, tuple[str, ...]]
    overage_product: str
    configured: bool
    problems: tuple[str, ...]
    # Plan key -> its yearly Paddle prices (BRICKDNN_PADDLE_PRICES_YEARLY; empty: plans are
    # only sold per month). The first one is sold, as with ``prices``.
    yearly_prices: dict[str, tuple[str, ...]] = field(default_factory=dict)
    # Plan key -> its one-time Paddle prices for the plan's pass (BRICKDNN_PADDLE_PRICES_PASS).
    pass_prices: dict[str, tuple[str, ...]] = field(default_factory=dict)

    @property
    def enabled(self) -> bool:
        return self.configured and not self.problems

    def price_of(self, plan: str, interval: str = "month") -> str | None:
        table = {"year": self.yearly_prices, PASS: self.pass_prices}.get(interval, self.prices)
        found = table.get(plan)
        return found[0] if found else None

    def pass_plan_of(self, price_id: str) -> str | None:
        """The plan whose pass has this one-time price (None: no pass)."""
        for plan, ids in self.pass_prices.items():
            if price_id in ids:
                return plan
        return None

    def plan_of(self, price_id: str) -> str | None:
        for prices in (self.prices, self.yearly_prices):
            for plan, ids in prices.items():
                if price_id in ids:
                    return plan
        return None

    def interval_of(self, price_id: str) -> str | None:
        """ "month" or "year" for a price of a plan (None: not one of them)."""
        if any(price_id in ids for ids in self.yearly_prices.values()):
            return "year"
        if any(price_id in ids for ids in self.prices.values()):
            return "month"
        return None


def _prices(
    raw: str, name: str = "BRICKDNN_PADDLE_PRICES"
) -> tuple[dict[str, tuple[str, ...]], list[str]]:
    """``BRICKDNN_PADDLE_PRICES`` (and ``…_YEARLY``): ``starter=pri_a,plus=pri_b|pri_old`` or
    the same as JSON (``{"starter": "pri_a", "plus": ["pri_b", "pri_old"]}``)."""
    problems: list[str] = []
    pairs: list[tuple[str, Any]] = []
    if raw.startswith("{"):
        try:
            parsed = json.loads(raw)
        except ValueError:
            return {}, [f"{name} is not valid JSON."]
        pairs = list(parsed.items()) if isinstance(parsed, dict) else []
    else:
        for part in raw.split(","):
            key, found, value = part.partition("=")
            if found:
                pairs.append((key.strip(), value.split("|")))
            elif part.strip():
                problems.append(f"{name}: {part.strip()!r} is not plan=price.")
    prices: dict[str, tuple[str, ...]] = {}
    for key, value in pairs:
        ids = tuple(
            str(item).strip()
            for item in (value if isinstance(value, list) else [value])
            if str(item).strip()
        )
        if key and ids:
            prices[str(key)] = ids
    return prices, problems


def config() -> Config:
    """The settings as they are now (tests change them), with what is wrong about them."""
    environment = settings.PADDLE_ENV
    token = settings.PADDLE_CLIENT_TOKEN
    api_key = settings.PADDLE_API_KEY
    secrets = tuple(secret for secret in settings.PADDLE_WEBHOOK_SECRETS if secret)
    prices, problems = _prices(settings.PADDLE_PRICES)
    yearly, yearly_problems = _prices(
        settings.PADDLE_PRICES_YEARLY, "BRICKDNN_PADDLE_PRICES_YEARLY"
    )
    problems += yearly_problems
    passes, pass_problems = _prices(settings.PADDLE_PRICES_PASS, "BRICKDNN_PADDLE_PRICES_PASS")
    problems += pass_problems
    configured = bool(
        environment
        or token
        or api_key
        or secrets
        or settings.PADDLE_PRICES
        or settings.PADDLE_PRICES_YEARLY
        or settings.PADDLE_PRICES_PASS
    )
    if configured:
        if environment not in ENVIRONMENTS:
            problems.append("BRICKDNN_PADDLE_ENV must be sandbox or live.")
        if not token:
            problems.append("BRICKDNN_PADDLE_CLIENT_TOKEN (the client-side token) is missing.")
        elif environment in ENVIRONMENTS and token.startswith(("test_", "live_")):
            expected = "test_" if environment == "sandbox" else "live_"
            if not token.startswith(expected):
                problems.append(
                    f"BRICKDNN_PADDLE_CLIENT_TOKEN is not a {environment} token ({expected}…)."
                )
        if not api_key:
            problems.append("BRICKDNN_PADDLE_API_KEY is missing (set it in the server's .env).")
        if not secrets:
            problems.append(
                "BRICKDNN_PADDLE_WEBHOOK_SECRET is missing (set it in the server's .env)."
            )
        if not prices:
            problems.append("BRICKDNN_PADDLE_PRICES names no price (plan=pri_…).")
        try:
            known = budgets.plans()
            default = budgets.default_plan().key
        except Exception as exc:  # BRICKDNN_PLANS is broken: that error is reported elsewhere
            known, default = {}, ""
            problems.append(f"The plans could not be read: {exc}")
        for key in prices:
            if known and key not in known:
                problems.append(f"BRICKDNN_PADDLE_PRICES: there is no plan {key!r}.")
            elif key == default:
                problems.append(
                    f"BRICKDNN_PADDLE_PRICES: {key!r} is the default plan, which is not sold."
                )
        for key in yearly:
            name = "BRICKDNN_PADDLE_PRICES_YEARLY"
            if key not in prices:
                problems.append(f"{name}: {key!r} has no monthly price in BRICKDNN_PADDLE_PRICES.")
            elif key in known and known[key].price_per_year is None:
                problems.append(
                    f"{name}: the plan {key!r} has no price_per_year in BRICKDNN_PLANS (the "
                    "amount that is shown)."
                )
        for key in passes:
            name = "BRICKDNN_PADDLE_PRICES_PASS"
            if key not in prices:
                problems.append(f"{name}: {key!r} has no monthly price in BRICKDNN_PADDLE_PRICES.")
            elif key in known and known[key].pass_price is None:
                problems.append(
                    f"{name}: the plan {key!r} has no pass_price and pass_months in BRICKDNN_PLANS."
                )
        seen: dict[str, str] = {}
        for interval, table in (("month", prices), ("year", yearly), (PASS, passes)):
            for key, ids in table.items():
                for price_id in ids:
                    if price_id in seen and seen[price_id] != f"{key}/{interval}":
                        problems.append(
                            f"BRICKDNN_PADDLE_PRICES: {price_id} is the price of two plans."
                            if interval == "month"
                            else f"BRICKDNN_PADDLE_PRICES_{interval.upper()}"
                            f"{'LY' if interval == 'year' else ''}: {price_id} is used twice."
                        )
                    seen[price_id] = f"{key}/{interval}"
    return Config(
        environment=environment,
        client_token=token,
        api_key=api_key,
        webhook_secrets=secrets,
        prices=prices,
        overage_product=settings.PADDLE_OVERAGE_PRODUCT,
        configured=configured,
        problems=tuple(problems),
        yearly_prices=yearly,
        pass_prices=passes,
    )


def enabled() -> bool:
    return config().enabled


def require() -> Config:
    """The configuration, or HTTP 404 when billing is off."""
    found = config()
    if not found.enabled:
        raise NotFound("This server has no paid plans.")
    return found


def client(cfg: Config | None = None) -> PaddleClient:
    """The Paddle API of this server (tests replace this function with a fake)."""
    cfg = cfg or config()
    return PaddleClient(cfg.api_key, cfg.environment, base_url=settings.PADDLE_API_URL)


@checks.register()
def check_configuration(app_configs, **kwargs) -> list[checks.CheckMessage]:
    """``manage.py check`` and every start say when billing is half configured (and off)."""
    try:
        found = config()
    except Exception as exc:  # pragma: no cover - settings broken beyond billing
        return [checks.Warning(f"Billing settings could not be read: {exc}", id="brickdnn.W001")]
    if not found.configured or not found.problems:
        return []
    return [
        checks.Warning(
            "Paid plans (Paddle) are switched off, because the settings are incomplete: "
            + " ".join(found.problems),
            hint="See docs/billing.md, or remove all BRICKDNN_PADDLE_… settings.",
            id="brickdnn.W001",
        )
    ]


# --------------------------------------------------------------------------- #
# Errors
# --------------------------------------------------------------------------- #


class BillingRefused(APIException):
    """The request does not fit the state of the account's subscription (409)."""

    status_code = status.HTTP_409_CONFLICT
    default_code = "billing_refused"


class BillingUnavailable(APIException):
    """Paddle did not answer or refused (503): nothing was changed here."""

    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_code = "billing_unavailable"
    default_detail = (
        "The payment provider (Paddle) did not answer. Nothing was changed; please try again "
        "in a moment."
    )


def _unavailable(exc: PaddleError, what: str) -> BillingUnavailable:
    logger.warning("Paddle: %s failed: %s", what, exc)
    if isinstance(exc, PaddleUnavailable):
        return BillingUnavailable()
    code = f" ({exc.code})" if exc.code else ""
    return BillingUnavailable(
        f"The payment provider (Paddle) refused the request{code}. Nothing was changed; "
        "please try again later or contact the operator of this site."
    )


# --------------------------------------------------------------------------- #
# What the frontend shows
# --------------------------------------------------------------------------- #


def pricing_url() -> str | None:
    """Where plans can be bought (None with billing off): the address of the pricing page,
    with the site's address if it is known (for messages to scripts and AI assistants)."""
    if not enabled():
        return None
    return f"{settings.PUBLIC_URL}{PRICING_PATH}"


def plan_dict(plan: budgets.Plan, cfg: Config) -> dict[str, Any]:
    """``Plan.to_dict`` with ``price_per_year``: the yearly price, if the plan is sold per
    year too (it needs a yearly Paddle price), else None."""
    yearly = plan.price_per_year if plan.key in cfg.yearly_prices else None
    # The plan for some months, paid once, where it is on sale.
    once = (
        {"price": plan.pass_price, "months": plan.pass_months}
        if plan.key in cfg.pass_prices and plan.pass_price and plan.pass_months
        else None
    )
    return {**plan.to_dict(), "price_per_year": yearly, "pass": once}


def offer(plan: budgets.Plan, cfg: Config | None = None) -> dict[str, Any]:
    """A plan on sale as the messages of a limit name it (budgets.next_plan): what it costs
    and includes, and ``url``, the pricing page with this plan preselected."""
    cfg = cfg or config()
    return {
        **plan_dict(plan, cfg),
        "url": f"{settings.PUBLIC_URL}{PRICING_PATH}?plan={plan.key}",
    }


def on_request() -> list[dict[str, Any]]:
    """``BRICKDNN_PLANS_ON_REQUEST``: offers named on the pricing page with a contact line
    (``{"key", "price"?, "seats"?}``; the page has the words for the keys it knows)."""
    raw = settings.PLANS_ON_REQUEST
    found = []
    for item in raw if isinstance(raw, list) else []:
        if isinstance(item, dict) and isinstance(item.get("key"), str) and item["key"]:
            price, seats = item.get("price"), item.get("seats")
            found.append(
                {
                    "key": item["key"],
                    "price": price if isinstance(price, (int, float)) else None,
                    "seats": seats if isinstance(seats, int) else None,
                }
            )
    return found


def info() -> dict[str, Any]:
    """``BillingInfo`` (frontend/src/api/types.ts): whether this server sells plans, what the
    browser needs for Paddle's checkout, and the plans. Public."""
    cfg = config()
    if not cfg.enabled:
        return {"enabled": False}
    default = budgets.default_plan().key
    offered = [
        {**plan_dict(plan, cfg), "purchasable": key in cfg.prices, "default": key == default}
        for key, plan in budgets.plans().items()
        if key in cfg.prices or key == default
    ]
    return {
        "enabled": True,
        "provider": "paddle",
        "environment": cfg.environment,
        "client_token": cfg.client_token,
        "currency": settings.PRICE_CURRENCY,
        # Paddle shows and charges the prices as configured there; these are for display.
        "prices_include_tax": True,
        "overage_billed": bool(cfg.overage_product),
        # Some plan can be paid per year too: the pricing page then offers both.
        "yearly": any(plan["price_per_year"] is not None for plan in offered),
        # Offers the operator makes on request (teams, courses …): named, not sold here.
        "on_request": on_request(),
        "plans": offered,
    }


def _grace() -> timedelta:
    return timedelta(days=max(0, settings.PADDLE_GRACE_DAYS))


def _customer(user, cfg: Config) -> BillingCustomer | None:
    """The account's customer at Paddle in the environment in use, if it has one."""
    return BillingCustomer.objects.filter(user=user, environment=cfg.environment).first()


def state(user) -> dict[str, Any]:
    """``BillingState`` (frontend/src/api/types.ts): the account's plan and subscription."""
    cfg = require()
    customer = _customer(user, cfg)
    if customer is not None:
        sync_plan(customer)  # a grace period may have ended since the last look
    unlimited = budgets.is_unlimited(user)
    subscription = None
    if customer is not None and customer.status:
        past_due = customer.status == "past_due"
        plan = budgets.plans().get(customer.plan)
        subscription = {
            "status": customer.status,
            "plan": customer.plan or None,
            "plan_name": plan.name if plan else None,
            # Billed every month or every year.
            "interval": cfg.interval_of(customer.price_id) or "month",
            # Renews then, unless it ends (cancelled to the end of the period).
            "renews_at": customer.next_billed_at
            if customer.status in ENTITLED and customer.cancel_at is None
            else None,
            "ends_at": customer.cancel_at if customer.status in LIVE else None,
            "ended_at": customer.canceled_at,
            "current_period_end": customer.current_period_end,
            "payment_failed": past_due or customer.payment_failed_at is not None,
            # Until then the plan is kept while Paddle retries the payment.
            "grace_until": (customer.past_due_since + _grace())
            if past_due and customer.past_due_since
            else None,
            # What the account can do now.
            "can_change_plan": customer.status in ENTITLED and customer.cancel_at is None,
            "can_cancel": customer.status in LIVE and customer.cancel_at is None,
            "can_reactivate": customer.status in LIVE and customer.cancel_at is not None,
        }
    live = customer is not None and customer.status in LIVE
    profile = getattr(user, "profile", None)
    bought = budgets.plans().get(profile.pass_plan) if budgets.pass_active(profile) else None
    return {
        "plan": budgets.plan_of(user).to_dict(),
        "unlimited": unlimited,
        "subscription": subscription,
        # A plan bought for some months without a subscription, while it runs.
        "pass": {"plan": bought.key, "plan_name": bought.name, "until": profile.pass_until}
        if bought is not None
        else None,
        "can_subscribe": not live and not unlimited,
        "has_billing_profile": customer is not None,
        "email_missing": not user.email,
    }


# --------------------------------------------------------------------------- #
# The plan an account has for its subscription
# --------------------------------------------------------------------------- #


def entitled_plan(customer: BillingCustomer, now: datetime | None = None) -> str:
    """The plan the subscription gives the account now ("" for the default plan)."""
    now = now or timezone.now()
    if customer.environment != config().environment:
        return ""  # e.g. a test subscription from the sandbox after going live
    if customer.status in ENTITLED:
        return customer.plan
    if customer.status == "past_due" and customer.past_due_since is not None:
        return customer.plan if now < customer.past_due_since + _grace() else ""
    return ""


def sync_plan(customer: BillingCustomer, now: datetime | None = None) -> bool:
    """Give the account the plan of its subscription if that changed. Returns whether the
    account's plan was changed."""
    if not customer.subscription_id:
        return False  # never bought anything: its plan is none of billing's business
    target = entitled_plan(customer, now)
    if target and target not in budgets.plans():
        logger.error(
            "Billing: account #%s pays for the plan %r, which does not exist.",
            customer.user_id,
            target,
        )
        return False
    if target == customer.granted_plan:
        return False
    user = customer.user
    if budgets.is_unlimited(user):
        return False  # unlimited accounts are never touched (nor downgraded)
    wanted = target or budgets.default_plan().key
    changed = budgets.plan_of(user).key != wanted
    if changed:
        budgets.set_plan(user, target)
        logger.info("Billing: account #%s now has the plan %r.", user.pk, wanted)
    BillingCustomer.objects.filter(pk=customer.pk).update(granted_plan=target)
    customer.granted_plan = target
    return changed


def _time(value: Any) -> datetime | None:
    parsed = parse_datetime(value) if isinstance(value, str) else None
    if parsed is not None and timezone.is_naive(parsed):
        parsed = parsed.replace(tzinfo=dt_timezone.utc)
    return parsed


def _sold_item(data: dict[str, Any], cfg: Config) -> tuple[str | None, str]:
    """``(plan key, price id)`` of the subscription's items (None: no plan has that price)."""
    first = ""
    for item in data.get("items") or []:
        price_id = str(((item or {}).get("price") or {}).get("id") or "")
        first = first or price_id
        plan = cfg.plan_of(price_id) if price_id else None
        if plan is not None:
            return plan, price_id
    return None, first


def apply_subscription(
    customer: BillingCustomer, data: dict[str, Any], at: datetime, cfg: Config
) -> tuple[str, str]:
    """Take over what Paddle says about a subscription of ``customer`` (``data``: Paddle's
    subscription entity, said at ``at``). Returns the outcome for the event log."""
    subscription_id = str(data.get("id") or "")
    new_status = str(data.get("status") or "")
    if not subscription_id or not new_status:
        return "ignored", "No subscription in the data."
    other = bool(customer.subscription_id) and customer.subscription_id != subscription_id
    if other:
        if new_status not in LIVE:
            return "ignored", "An ended subscription, not the one of the account."
        if customer.status in LIVE:
            logger.error(
                "Billing: account #%s has the subscription %s and now a second one, %s. "
                "Cancel and refund one of them in Paddle.",
                customer.user_id,
                customer.subscription_id,
                subscription_id,
            )
            return "rejected", f"The account already has {customer.subscription_id}."
    elif customer.last_event_at is not None and at < customer.last_event_at:
        return "stale", f"Known since {customer.last_event_at.isoformat()}."

    plan, price_id = _sold_item(data, cfg)
    if plan is None:
        logger.error(
            "Billing: the subscription %s of account #%s has the price %s, which is not in "
            "BRICKDNN_PADDLE_PRICES.",
            subscription_id,
            customer.user_id,
            price_id or "(none)",
        )
        plan = "" if other else customer.plan
    period = data.get("current_billing_period") or {}
    change = data.get("scheduled_change") or {}
    customer.subscription_id = subscription_id
    customer.status = new_status
    customer.plan = plan
    customer.price_id = price_id
    customer.current_period_start = _time(period.get("starts_at"))
    customer.current_period_end = _time(period.get("ends_at"))
    customer.next_billed_at = _time(data.get("next_billed_at"))
    customer.cancel_at = (
        _time(change.get("effective_at")) if change.get("action") == "cancel" else None
    )
    customer.canceled_at = _time(data.get("canceled_at"))
    if new_status == "past_due":
        customer.past_due_since = customer.past_due_since or at
    else:
        customer.past_due_since = None
        if new_status in ENTITLED:
            customer.payment_failed_at = None
    customer.last_event_at = at
    customer.save()
    sync_plan(customer)
    if new_status not in LIVE:
        write_off_overage(customer)
    return "applied", f"{new_status}, plan {plan or '-'}"[:300]


# --------------------------------------------------------------------------- #
# Notifications from Paddle (webhooks)
# --------------------------------------------------------------------------- #


class InvalidEvent(ValueError):
    """A notification that is not what Paddle sends."""


def _named_user(data: dict[str, Any]) -> str | None:
    """The account the checkout named in its custom data (the browser sent it)."""
    custom = data.get("custom_data")
    value = custom.get("user_id") if isinstance(custom, dict) else None
    return str(value) if value not in (None, "") else None


def _customer_of(data: dict[str, Any], subscription_id: str) -> BillingCustomer | None:
    """The account an entity from Paddle belongs to: the one with its subscription, else the
    one with its customer. Locked until the transaction ends."""
    rows = BillingCustomer.objects.select_for_update().select_related("user")
    found = rows.filter(subscription_id=subscription_id).first() if subscription_id else None
    customer_id = str(data.get("customer_id") or "")
    if found is None and customer_id:
        found = rows.filter(customer_id=customer_id).first()
    return found


def _process(
    event_type: str, data: dict[str, Any], at: datetime, cfg: Config
) -> tuple[str, str, BillingCustomer | None, str]:
    """``(outcome, note, account, subscription id)`` of one event."""
    if event_type.startswith("subscription."):
        subscription_id = str(data.get("id") or "")
    elif event_type.startswith(("transaction.", "adjustment.")):
        subscription_id = str(data.get("subscription_id") or "")
    else:
        return "ignored", "", None, ""
    customer = _customer_of(data, subscription_id)
    if customer is None:
        # Not bought through this site's checkout (or its account was deleted).
        logger.warning(
            "Billing: %s for the Paddle customer %s, which no account has.",
            event_type,
            data.get("customer_id"),
        )
        return "unknown", f"Customer {data.get('customer_id')}"[:300], None, subscription_id
    # The subscription only counts for the account that owns its customer at Paddle, which
    # this server created: neither the customer nor the account named by the checkout may
    # be another one.
    if str(data.get("customer_id") or "") != customer.customer_id:
        note = f"Belongs to the customer {data.get('customer_id')}, not {customer.customer_id}."
        logger.error("Billing: %s rejected for account #%s: %s", event_type, customer.user_id, note)
        return "rejected", note[:300], customer, subscription_id
    named = _named_user(data)
    if named is not None and named != str(customer.user_id):
        note = f"The checkout named account #{named}."
        logger.error("Billing: %s rejected for account #%s: %s", event_type, customer.user_id, note)
        return "rejected", note[:300], customer, subscription_id
    if customer.environment != cfg.environment:
        return "ignored", "From another Paddle environment.", customer, subscription_id

    if event_type.startswith("subscription."):
        outcome, note = apply_subscription(customer, data, at, cfg)
        return outcome, note, customer, subscription_id
    if event_type.startswith("adjustment."):
        outcome, note = apply_refund(customer, data, at, cfg)
        return outcome, note[:300], customer, subscription_id
    if subscription_id and subscription_id != customer.subscription_id:
        return "ignored", "", customer, subscription_id
    if event_type in ("transaction.payment_failed", "transaction.past_due"):
        if customer.payment_failed_at is None or at > customer.payment_failed_at:
            customer.payment_failed_at = at
            customer.save(update_fields=["payment_failed_at", "updated_at"])
        return "applied", "A payment failed.", customer, subscription_id
    if event_type == "transaction.completed" and not subscription_id:
        granted = grant_pass(customer, data, at, cfg)
        if granted is not None:
            return "applied", granted, customer, subscription_id
    if event_type in ("transaction.completed", "transaction.paid"):
        if customer.payment_failed_at is not None and at >= customer.payment_failed_at:
            customer.payment_failed_at = None
            customer.save(update_fields=["payment_failed_at", "updated_at"])
        return "applied", "Paid.", customer, subscription_id
    return "ignored", "", customer, subscription_id


def _months_later(moment: datetime, months: int) -> datetime:
    """The same day ``months`` later (the last day of that month if it is shorter)."""
    index = moment.month - 1 + months
    year, month = moment.year + index // 12, index % 12 + 1
    last = (date(year + month // 12, month % 12 + 1, 1) - timedelta(days=1)).day
    return moment.replace(year=year, month=month, day=min(moment.day, last))


def grant_pass(
    customer: BillingCustomer, data: dict[str, Any], at: datetime, cfg: Config
) -> str | None:
    """A completed transaction without a subscription: if it paid for the pass of a plan,
    the account gets that plan for the pass's months, after a pass of the same plan that
    still runs. Returns the note for the event log, or None if it paid for something else."""
    from .models import UserProfile

    plan_key = None
    for item in data.get("items") or []:
        price_id = str(((item or {}).get("price") or {}).get("id") or "")
        plan_key = plan_key or cfg.pass_plan_of(price_id)
    plan = budgets.plans().get(plan_key or "")
    if plan is None or not plan.pass_months:
        return None
    if str(data.get("status") or "completed") != "completed":
        return None
    profile, _ = UserProfile.objects.get_or_create(user=customer.user)
    running = profile.pass_plan == plan.key and budgets.pass_active(profile, at)
    start = profile.pass_until if running and profile.pass_until else at
    profile.pass_plan = plan.key
    profile.pass_until = _months_later(start, plan.pass_months)
    profile.save(update_fields=["pass_plan", "pass_until"])
    logger.info(
        "Billing: account #%s has the plan %r until %s (a pass).",
        customer.user_id,
        plan.key,
        profile.pass_until.date(),
    )
    return f"pass, plan {plan.key} until {profile.pass_until.date()}"[:300]


def _months_earlier(moment: datetime, months: int) -> datetime:
    return _months_later(moment, -months)


def apply_refund(
    customer: BillingCustomer, data: dict[str, Any], at: datetime, cfg: Config
) -> tuple[str, str]:
    """An adjustment Paddle reports (``data``: its adjustment entity). Only a refund of the
    whole amount of a payment for a plan, once approved, changes something (the refund
    policy promises it): the subscription it paid for is cancelled at once at Paddle, and the
    answer ends the plan (the ``subscription.canceled`` notification follows); a refunded
    pass ends now, or loses its months if another pass of the plan follows it. Partial
    refunds, credits and chargebacks are only recorded. Returns the outcome for the event
    log. Raises :class:`PaddleUnavailable` if Paddle does not answer, so that the
    notification is refused and Paddle sends it again."""
    from .models import UserProfile

    adjustment_id = str(data.get("id") or "")
    label = f"Refund {adjustment_id}:"
    action = str(data.get("action") or "")
    if action != "refund":
        return "ignored", f"An adjustment ({action or 'without action'}), not a refund."
    adjustment_status = str(data.get("status") or "")
    if adjustment_status != "approved":
        return "ignored", f"{label} {adjustment_status or 'without status'}."
    if data.get("type") != "full":
        logger.info(
            "Billing: a partial refund (%s) for account #%s; the plan stays.",
            adjustment_id,
            customer.user_id,
        )
        return "ignored", f"{label} partial, the plan stays."
    transaction_id = str(data.get("transaction_id") or "")
    if not transaction_id:
        return "ignored", f"{label} no transaction."
    done = BillingEvent.objects.filter(outcome="applied", note__startswith=label)
    if adjustment_id and done.exists():
        return "ignored", f"{label} applied before."
    api = client(cfg)
    try:
        paid = api.get_transaction(transaction_id)
    except PaddleUnavailable:
        raise
    except PaddleError as exc:
        logger.error(
            "Billing: the transaction %s of account #%s was refunded in full, but could not "
            "be read (%s). End its plan by hand if it paid for one.",
            transaction_id,
            customer.user_id,
            exc,
        )
        return "ignored", f"{label} the transaction could not be read."
    if str(paid.get("customer_id") or "") != customer.customer_id:
        return "rejected", f"{label} the transaction belongs to another customer."
    prices = [
        str(((item or {}).get("price") or {}).get("id") or "") for item in paid.get("items") or []
    ]
    subscription_id = str(paid.get("subscription_id") or "")
    if subscription_id:
        if not any(cfg.plan_of(price) for price in prices):
            return "ignored", f"{label} not a payment for a plan (e.g. overage)."
        if subscription_id != customer.subscription_id or customer.status not in LIVE:
            return "ignored", f"{label} the subscription has ended already."
        try:
            answer = api.cancel_subscription(subscription_id, immediately=True)
        except PaddleUnavailable:
            raise
        except PaddleError as exc:
            if exc.status == 404 or "cancel" in exc.code:
                return "ignored", f"{label} the subscription is cancelled already."
            logger.error(
                "Billing: the subscription %s of account #%s was refunded, but Paddle "
                "refused to cancel it (%s). Cancel it in Paddle.",
                subscription_id,
                customer.user_id,
                exc,
            )
            return "ignored", f"{label} Paddle refused to cancel the subscription."
        apply_subscription(customer, answer, _time(answer.get("updated_at")) or at, cfg)
        logger.info(
            "Billing: the subscription %s of account #%s was refunded and is cancelled.",
            subscription_id,
            customer.user_id,
        )
        return "applied", f"{label} subscription cancelled at once."
    plan = budgets.plans().get(next(filter(None, map(cfg.pass_plan_of, prices)), ""))
    if plan is None or not plan.pass_months:
        return "ignored", f"{label} not a payment for a plan."
    profile = UserProfile.objects.filter(user=customer.user).first()
    if (
        profile is None
        or profile.pass_until is None
        or profile.pass_plan != plan.key
        or not budgets.pass_active(profile, at)
    ):
        return "ignored", f"{label} the pass has ended already."
    profile.pass_until = max(_months_earlier(profile.pass_until, plan.pass_months), at)
    profile.save(update_fields=["pass_plan", "pass_until"])
    logger.info(
        "Billing: a pass of account #%s was refunded; it now ends %s.",
        customer.user_id,
        profile.pass_until.date(),
    )
    return "applied", f"{label} pass of plan {plan.key} until {profile.pass_until.date()}."


def handle_event(payload: Any) -> tuple[BillingEvent, bool]:
    """Process a notification whose signature was verified. Returns the log entry and whether
    it is new (False: the event was processed before; nothing happens). Raises
    :class:`InvalidEvent`."""
    cfg = require()
    if not isinstance(payload, dict):
        raise InvalidEvent("The notification is not an object.")
    event_id = payload.get("event_id")
    event_type = payload.get("event_type")
    at = _time(payload.get("occurred_at"))
    data = payload.get("data")
    if not (isinstance(event_id, str) and event_id and isinstance(event_type, str) and at):
        raise InvalidEvent("The notification has no event_id, event_type or occurred_at.")
    if len(event_id) > 64 or len(event_type) > 60:
        raise InvalidEvent("The event id or type is too long.")
    if not isinstance(data, dict):
        data = {}
    with transaction.atomic():
        try:
            with transaction.atomic():
                event = BillingEvent.objects.create(
                    event_id=event_id, event_type=event_type, occurred_at=at, outcome="ignored"
                )
        except IntegrityError:
            return BillingEvent.objects.get(event_id=event_id), False
        outcome, note, customer, subscription_id = _process(event_type, data, at, cfg)
        event.outcome = outcome
        event.note = note
        event.user_id = customer.user_id if customer is not None else None
        event.subscription_id = subscription_id[:64]
        if (
            outcome == "applied"
            and customer
            and subscription_id
            and subscription_id == customer.subscription_id
            and event_type.startswith(("subscription.", "adjustment."))
        ):
            # What the subscription was like from this event on (business_report.py).
            event.status = customer.status
            event.plan = customer.plan
            event.price_id = customer.price_id
        event.save()
    return event, True


# --------------------------------------------------------------------------- #
# Buying, changing and cancelling (the account page)
# --------------------------------------------------------------------------- #


def ensure_customer(user, cfg: Config) -> BillingCustomer:
    """The account's customer at Paddle, created with its e-mail address if needed."""
    existing = BillingCustomer.objects.filter(user=user).first()
    if existing is not None and existing.environment == cfg.environment:
        return existing
    if not user.email:
        raise BillingRefused("Add an e-mail address to your account first: Paddle needs one.")
    if existing is not None:
        sync_plan(existing)  # a plan from the other environment (a sandbox test) ends here
    mine = {"user_id": str(user.pk)}
    api = client(cfg)
    try:
        try:
            data = api.create_customer(user.email, mine)
        except PaddleError as exc:
            if exc.code != CUSTOMER_EXISTS and exc.status != 409:
                raise
            # Paddle knows the address already. Only a customer this server made for this
            # very account is taken over (e.g. its row was not saved last time): another one
            # may belong to somebody else, whose invoices this account must not get to see.
            data = next(
                (
                    found
                    for found in api.find_customers(user.email)
                    if _named_user(found) == mine["user_id"]
                ),
                None,
            )
            if data is None:
                logger.warning(
                    "Billing: Paddle already has a customer with the e-mail address of "
                    "account #%s that was not created for it.",
                    user.pk,
                )
                raise BillingRefused(
                    "The payment provider (Paddle) already has a billing profile for your "
                    "e-mail address, for example from an account that was deleted. Change "
                    "the e-mail address of your account, or contact the operator of this site."
                ) from None
    except PaddleError as exc:
        raise _unavailable(exc, "creating a customer") from None
    fields = {
        "environment": cfg.environment,
        "customer_id": str(data["id"]),
        # A row of the other environment (sandbox before going live) starts over.
        "subscription_id": None,
        "status": "",
        "plan": "",
        "price_id": "",
        "current_period_start": None,
        "current_period_end": None,
        "next_billed_at": None,
        "cancel_at": None,
        "canceled_at": None,
        "past_due_since": None,
        "payment_failed_at": None,
        "last_event_at": None,
    }
    try:
        with transaction.atomic():
            if existing is not None:
                for name, value in fields.items():
                    setattr(existing, name, value)
                existing.save()
                return existing
            return BillingCustomer.objects.create(user=user, **fields)
    except IntegrityError:
        raise BillingRefused(
            "This billing profile belongs to another account. Contact the operator of this site."
        ) from None


def checkout(user, plan_key: str, interval: str = "month") -> dict[str, Any]:
    """What the browser needs to open Paddle's checkout for ``plan_key``, paid every
    ``interval`` ("month" or "year"): the price, the account's customer and the custom data
    that names the account."""
    cfg = require()
    price_id = cfg.price_of(plan_key, interval)
    if price_id is None or plan_key not in budgets.plans():
        raise BillingRefused(
            "This plan cannot be paid per year."
            if interval == "year" and cfg.price_of(plan_key) is not None
            else "This plan has no pass."
            if interval == PASS and cfg.price_of(plan_key) is not None
            else "This plan cannot be bought."
        )
    if budgets.is_unlimited(user):
        raise BillingRefused("Your account has no limits; it does not need a plan.")
    current = _customer(user, cfg)
    if current is not None and current.status in LIVE:
        raise BillingRefused("You already have a subscription. Change its plan instead.")
    customer = ensure_customer(user, cfg)
    return {
        "plan": plan_key,
        "interval": interval,
        "price_id": price_id,
        "customer_id": customer.customer_id,
        "custom_data": {"user_id": str(user.pk)},
    }


def _subscribed(user, cfg: Config) -> BillingCustomer:
    customer = _customer(user, cfg)
    if customer is None or not customer.subscription_id or customer.status not in LIVE:
        raise BillingRefused("You have no subscription.")
    return customer


def _apply_answer(customer: BillingCustomer, data: dict[str, Any], cfg: Config) -> None:
    """Take over the subscription Paddle returned for a change this server asked for."""
    with transaction.atomic():
        locked = (
            BillingCustomer.objects.select_for_update().select_related("user").get(pk=customer.pk)
        )
        apply_subscription(locked, data, _time(data.get("updated_at")) or timezone.now(), cfg)


def _money(amount: Any, currency: str) -> float | None:
    """Paddle's amount (a string in the smallest unit of the currency) as a number."""
    try:
        value = Decimal(str(amount))
    except (ArithmeticError, ValueError):
        return None
    return float(value if currency.upper() in ZERO_DECIMAL else value / 100)


def _shown_price(plan: budgets.Plan | None, interval: str) -> float:
    if plan is None:
        return 0.0
    return (plan.price_per_year if interval == "year" else plan.price) or 0.0


def change_plan(user, plan_key: str, preview: bool, interval: str | None = None) -> dict[str, Any]:
    """Move the subscription to another plan. An upgrade starts at once and Paddle charges
    the difference for the rest of the period; a downgrade starts at once too and the
    difference is credited to the next invoice. With ``preview``, nothing changes and the
    answer says what Paddle would charge.

    The subscription keeps its interval (monthly or yearly): the new plan needs a price for
    it, and asking for the other ``interval`` is refused. Moving a running subscription to
    another billing period makes Paddle start a new period and bill it at once, which this
    server does not do for its users."""
    cfg = require()
    customer = _subscribed(user, cfg)
    if customer.status not in ENTITLED:
        raise BillingRefused(
            "The plan cannot be changed while a payment is open. Update your payment method first."
        )
    if customer.cancel_at is not None:
        raise BillingRefused("Your subscription ends soon. Continue it first, then change it.")
    current = cfg.interval_of(customer.price_id) or "month"
    if interval is not None and interval != current:
        raise BillingRefused(
            f"Your subscription is paid per {current}; that cannot be changed while it runs. "
            "Cancel it to the end of the period you paid for and choose the plan again then."
        )
    price_id = cfg.price_of(plan_key, current)
    plans = budgets.plans()
    if price_id is None or plan_key not in plans:
        raise BillingRefused(
            "This plan cannot be paid per year, as your subscription is."
            if current == "year" and cfg.price_of(plan_key) is not None
            else "This plan cannot be bought."
        )
    if plan_key == customer.plan:
        raise BillingRefused("You already have this plan.")
    new, old = plans[plan_key], plans.get(customer.plan)
    upgrade = old is None or _shown_price(new, current) >= _shown_price(old, current)
    proration = "prorated_immediately" if upgrade else "prorated_next_billing_period"
    api = client(cfg)
    try:
        try:
            data = api.change_price(customer.subscription_id, price_id, proration, preview=preview)
        except PaddleError as exc:
            # Paddle charges nothing below its minimum (70 US cents), e.g. when a credit from
            # an earlier downgrade covers almost all of the difference. The upgrade still
            # starts at once; the small rest is added to the next invoice instead.
            if exc.code != BELOW_CHARGE_LIMIT or proration != "prorated_immediately":
                raise
            data = api.change_price(
                customer.subscription_id,
                price_id,
                "prorated_next_billing_period",
                preview=preview,
            )
    except PaddleError as exc:
        raise _unavailable(exc, "changing the plan") from None
    if not preview:
        _apply_answer(customer, data, cfg)
        return state(user)
    summary = data.get("update_summary") or {}
    result = summary.get("result") or {}
    currency = str(result.get("currency_code") or data.get("currency_code") or "")
    amount = _money(result.get("amount"), currency) if result else None
    return {
        "plan": plan_dict(new, cfg),
        "interval": current,
        "upgrade": upgrade,
        # What Paddle charges now ("charge") or credits to the next invoice ("credit") for
        # the rest of the period that is paid already; null if Paddle did not say.
        "now": {"action": result.get("action"), "amount": amount, "currency": currency}
        if amount is not None
        else None,
        "next_billed_at": _time(data.get("next_billed_at")),
    }


def cancel(user) -> dict[str, Any]:
    """End the subscription with the period that is paid for; the plan stays until then."""
    cfg = require()
    customer = _subscribed(user, cfg)
    if customer.cancel_at is not None:
        raise BillingRefused("Your subscription is cancelled already.")
    # A paused subscription has no period to end with: it is cancelled at once.
    immediately = customer.status == "paused"
    try:
        data = client(cfg).cancel_subscription(customer.subscription_id, immediately=immediately)
    except PaddleError as exc:
        raise _unavailable(exc, "cancelling") from None
    _apply_answer(customer, data, cfg)
    customer.refresh_from_db()
    # No renewal will come: bill the overage that is open now.
    charge_due_overage(customer, cfg, final=True)
    return state(user)


def reactivate(user) -> dict[str, Any]:
    """Take a cancellation back: the subscription renews as before."""
    cfg = require()
    customer = _subscribed(user, cfg)
    if customer.cancel_at is None:
        raise BillingRefused("Your subscription is not cancelled.")
    try:
        data = client(cfg).remove_scheduled_change(customer.subscription_id)
    except PaddleError as exc:
        raise _unavailable(exc, "continuing the subscription") from None
    _apply_answer(customer, data, cfg)
    return state(user)


def portal_url(user) -> str:
    """A link to Paddle's customer portal for this account: payment method and invoices."""
    cfg = require()
    customer = _customer(user, cfg)
    if customer is None:
        raise BillingRefused("You have no billing profile yet.")
    subscriptions = [customer.subscription_id] if customer.subscription_id else []
    try:
        return client(cfg).create_portal_session(customer.customer_id, subscriptions)
    except PaddleError as exc:
        raise _unavailable(exc, "opening the customer portal") from None


def _pull(customer: BillingCustomer, cfg: Config) -> None:
    """Ask Paddle what the account's subscription is like now and take it over."""
    api = client(cfg)
    found = []
    if customer.subscription_id and customer.status in LIVE:
        found = [api.get_subscription(customer.subscription_id)]
    if not any(item.get("status") in LIVE for item in found):
        # No subscription that goes on is known: look for one, e.g. after a checkout whose
        # notification has not arrived (yet).
        found += [
            item
            for item in api.list_subscriptions(customer.customer_id)
            if item.get("status") in LIVE
        ]
    for data in found:
        if str(data.get("customer_id") or "") != customer.customer_id:
            continue
        named = _named_user(data)
        if named is not None and named != str(customer.user_id):
            continue
        _apply_answer(customer, data, cfg)


def refresh(user) -> dict[str, Any]:
    """Ask Paddle for the account's subscription instead of waiting for its notification."""
    cfg = require()
    customer = _customer(user, cfg)
    if customer is not None:
        try:
            _pull(customer, cfg)
        except PaddleError as exc:
            raise _unavailable(exc, "reading the subscription") from None
    return state(user)


def email_changed(user) -> None:
    """Tell Paddle the account's new e-mail address (invoices go there). Best effort."""
    cfg = config()
    customer = _customer(user, cfg) if cfg.enabled else None
    if customer is None or not user.email:
        return
    try:
        client(cfg).update_customer(customer.customer_id, email=user.email)
    except PaddleError as exc:
        logger.warning("Billing: the e-mail address of account #%s at Paddle: %s", user.pk, exc)


# --------------------------------------------------------------------------- #
# Deleting an account
# --------------------------------------------------------------------------- #


def has_live_subscription(user) -> bool:
    return BillingCustomer.objects.filter(user=user, status__in=LIVE).exists()


def cancel_for_deletion(user) -> None:
    """Before an account is deleted: cancel its subscription at Paddle at once. Raises
    :class:`BillingUnavailable` if that fails, so that the account is not deleted: its owner
    would go on paying for a subscription nobody can manage here any more. Overage that is
    open is billed first, as far as Paddle lets it."""
    customer = BillingCustomer.objects.filter(user=user, status__in=LIVE).first()
    if customer is None or not customer.subscription_id:
        return
    cfg = config()
    if not cfg.enabled or customer.environment != cfg.environment:
        logger.warning(
            "Billing: account #%s is deleted with the subscription %s (%s), which this "
            "server cannot cancel. Cancel it in Paddle.",
            user.pk,
            customer.subscription_id,
            customer.environment,
        )
        return
    try:
        charge_due_overage(customer, cfg, final=True)
    except Exception:  # the deletion matters more than the last charge
        logger.exception("Billing: the last overage of account #%s was not billed.", user.pk)
    try:
        data = client(cfg).cancel_subscription(customer.subscription_id, immediately=True)
    except PaddleError as exc:
        if exc.status == 404 or "cancel" in exc.code:
            # Gone or cancelled already: there is nothing left to pay for.
            BillingCustomer.objects.filter(pk=customer.pk).update(status="canceled")
            return
        logger.warning("Billing: cancelling for the deletion of account #%s: %s", user.pk, exc)
        raise BillingUnavailable(
            "Your subscription could not be cancelled, because the payment provider (Paddle) "
            "did not answer. Your account was not deleted; please try again in a moment."
        ) from None
    _apply_answer(customer, data, cfg)


@receiver(pre_delete, sender=settings.AUTH_USER_MODEL, dispatch_uid="brickdnn_billing_cancel")
def _cancel_before_delete(sender, instance, **kwargs) -> None:
    """Also when an account is deleted another way (the Django admin): no account goes
    while its subscription goes on. accounts.delete_account has done this before already."""
    cancel_for_deletion(instance)


# --------------------------------------------------------------------------- #
# Overage: compute beyond the allowance, billed to the subscription
# --------------------------------------------------------------------------- #


def overage_allowed(user) -> bool:
    """Whether usage beyond the allowance can be billed for this account, so that budgets.py
    may allow it. With billing off this is up to the operator (True). With billing on it
    needs an overage product and a subscription that is paid and goes on."""
    cfg = config()
    if not cfg.enabled:
        return True
    if not cfg.overage_product:
        return False
    customer = _customer(user, cfg)
    return customer is not None and customer.status in ENTITLED and customer.cancel_at is None


def _handled_seconds(user, period: date) -> float:
    """Overage of the month that is billed, being billed or written off already."""
    rows = OverageCharge.objects.filter(
        user=user, period=period, status__in=("pending", "charged", "skipped")
    )
    return float(rows.aggregate(total=Sum("cpu_seconds"))["total"] or 0.0)


def overage_seconds(user, period: date) -> float:
    """What the ledger recorded as overage in the month, at most the account's cap."""
    recorded = float(
        UsageRecord.objects.filter(user=user, period=period).aggregate(total=Sum("overage"))[
            "total"
        ]
        or 0.0
    )
    profile = getattr(user, "profile", None)
    cap = profile.overage_cap_cpu_hours if profile is not None else None
    if cap is not None:
        recorded = min(recorded, float(cap) * 3600)
    return max(0.0, recorded)


def unbilled_overage_seconds(user) -> float:
    """The most overage the ledger recorded in a month that is not billed yet (the running
    month included): the account's cap must not go below it, or the bill would shrink."""
    most = 0.0
    for period in _open_periods(user):
        recorded = float(
            UsageRecord.objects.filter(user=user, period=period).aggregate(total=Sum("overage"))[
                "total"
            ]
            or 0.0
        )
        if recorded - _handled_seconds(user, period) > 0:
            most = max(most, recorded)
    return most


def _open_periods(user) -> list[date]:
    """Months in which the account used overage, oldest first."""
    return list(
        UsageRecord.objects.filter(user=user, overage__gt=0)
        .order_by("period")
        .values_list("period", flat=True)
        .distinct()
    )


def _overage_price(customer: BillingCustomer) -> Decimal | None:
    """The price of a CPU hour of overage for the account: that of its plan, else that of
    the plan its subscription pays for."""
    plans = budgets.plans()
    for plan in (budgets.plan_of(customer.user), plans.get(customer.plan)):
        if plan is not None and plan.overage_price_per_cpu_hour:
            return Decimal(str(plan.overage_price_per_cpu_hour))
    return None


def _price_text(price: Decimal) -> str:
    """``0.40`` (more digits only if the price has them)."""
    return f"{price:.2f}" if price == price.quantize(Decimal("0.01")) else f"{price.normalize():f}"


def _minor(amount: Decimal, currency: str) -> int:
    return int(amount if currency in ZERO_DECIMAL else amount * 100)


def charge_overage(
    customer: BillingCustomer, period: date, cfg: Config | None = None
) -> OverageCharge | None:
    """Bill the overage of the month ``period`` that is not billed yet to the account's
    subscription. Returns the charge (``charged``, ``failed`` or ``pending``: see the module
    docstring), or None if there is nothing to bill."""
    cfg = cfg or require()
    currency = settings.PRICE_CURRENCY
    with transaction.atomic():
        locked = (
            BillingCustomer.objects.select_for_update().select_related("user").get(pk=customer.pk)
        )
        user = locked.user
        if not cfg.overage_product or not locked.subscription_id or locked.status not in ENTITLED:
            return None
        if budgets.is_unlimited(user):
            return None
        charges = OverageCharge.objects.filter(user=user, period=period)
        if charges.filter(status="pending").exists():
            return None  # asked before and the answer is unknown: the operator decides
        if charges.filter(status="failed").count() >= MAX_CHARGE_ATTEMPTS:
            return None
        seconds = overage_seconds(user, period) - _handled_seconds(user, period)
        price = _overage_price(locked)
        if seconds <= 0 or price is None:
            return None
        hours = Decimal(str(seconds)) / 3600
        cents = Decimal("1") if currency in ZERO_DECIMAL else Decimal("0.01")
        amount = (hours * price).quantize(cents, rounding=ROUND_HALF_UP)
        if amount <= 0 or amount < Decimal(str(settings.PADDLE_OVERAGE_MIN_CHARGE)):
            return None  # too little to bill (it may grow while the month goes on)
        try:
            with transaction.atomic():
                charge = OverageCharge.objects.create(
                    user=user,
                    subscription_id=locked.subscription_id,
                    period=period,
                    cpu_seconds=seconds,
                    price_per_cpu_hour=price,
                    amount=amount,
                    currency=currency,
                    status="pending",
                )
        except IntegrityError:
            return None  # another process is billing this month right now
    # The row is committed: from here on a crash leaves it pending, and it is not billed again.
    plan = budgets.plans().get(locked.plan)
    name = (
        f"Brick DNN: {hours.quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)} CPU hours beyond "
        f"the {plan.name + ' ' if plan else ''}plan in {period:%B %Y} "
        f"({_price_text(price)} {currency} per CPU hour)"
    )
    try:
        client(cfg).create_charge(
            locked.subscription_id,
            product_id=cfg.overage_product,
            description=name,
            amount_minor=_minor(amount, currency),
            currency=currency,
            immediately=True,
            custom_data={"brickdnn_overage_charge": str(charge.pk), "month": f"{period:%Y-%m}"},
        )
    except PaddleUnavailable as exc:
        charge.detail = f"No answer from Paddle: {exc}"[:300]
        charge.save(update_fields=["detail", "updated_at"])
        logger.error(
            "Billing: the overage charge #%s (account #%s, %s, %s %s) got no answer from "
            "Paddle. Check in Paddle whether it was billed and set its status in the admin.",
            charge.pk,
            user.pk,
            f"{period:%Y-%m}",
            amount,
            currency,
        )
        return charge
    except PaddleError as exc:
        charge.status = "failed"
        charge.detail = str(exc)[:300]
        charge.save(update_fields=["status", "detail", "updated_at"])
        logger.warning("Billing: the overage charge #%s was refused: %s", charge.pk, exc)
        return charge
    charge.status = "charged"
    charge.save(update_fields=["status", "updated_at"])
    logger.info(
        "Billing: billed %s %s of overage (%s) to account #%s.",
        amount,
        currency,
        f"{period:%Y-%m}",
        user.pk,
    )
    return charge


def charge_due_overage(
    customer: BillingCustomer,
    cfg: Config | None = None,
    final: bool = False,
    now: datetime | None = None,
) -> list[OverageCharge]:
    """Bill the overage of every month that is over. ``final`` (or a cancellation that is
    scheduled): also the running month, because no later chance will come."""
    cfg = cfg or require()
    if not cfg.overage_product or customer.status not in ENTITLED:
        return []
    current = budgets.period_of(now)
    done = []
    for period in _open_periods(customer.user):
        if period >= current and not (final or customer.cancel_at is not None):
            continue
        charge = charge_overage(customer, period, cfg)
        if charge is not None:
            done.append(charge)
    return done


def write_off_overage(customer: BillingCustomer) -> None:
    """The subscription ended: overage that was not billed cannot be billed any more. It is
    recorded as not charged, for the operator."""
    user = customer.user
    for period in _open_periods(user):
        if OverageCharge.objects.filter(user=user, period=period, status="pending").exists():
            continue
        seconds = overage_seconds(user, period) - _handled_seconds(user, period)
        price = _overage_price(customer)
        if seconds <= 0 or price is None:
            continue
        amount = (Decimal(str(seconds)) / 3600 * price).quantize(Decimal("0.01"), ROUND_HALF_UP)
        if amount <= 0:
            continue
        OverageCharge.objects.create(
            user=user,
            subscription_id=customer.subscription_id or "",
            period=period,
            cpu_seconds=seconds,
            price_per_cpu_hour=price,
            amount=amount,
            currency=settings.PRICE_CURRENCY,
            status="skipped",
            detail="The subscription ended before this was billed.",
        )
        logger.warning(
            "Billing: %s %s of overage of account #%s (%s) was not billed: its subscription ended.",
            amount,
            settings.PRICE_CURRENCY,
            user.pk,
            f"{period:%Y-%m}",
        )


# --------------------------------------------------------------------------- #
# Once a day (manage.py billing_sync)
# --------------------------------------------------------------------------- #


@dataclass
class SyncResult:
    checked: int = 0
    plans_changed: int = 0
    charges: int = 0
    errors: int = 0


def sync_all(log: Callable[[str], None] | None = None) -> SyncResult:
    """For every account with a subscription: ask Paddle how it is (a notification may have
    been lost), end grace periods, and bill the overage that is due."""
    cfg = config()
    result = SyncResult()
    if not cfg.enabled:
        return result
    say = log or (lambda line: None)
    for customer in BillingCustomer.objects.exclude(subscription_id=None).select_related("user"):
        result.checked += 1
        before = budgets.plan_of(customer.user).key
        try:
            if customer.environment == cfg.environment and customer.status in LIVE:
                _pull(customer, cfg)
                customer.refresh_from_db()
            sync_plan(customer)
            for charge in charge_due_overage(customer, cfg):
                result.charges += 1
                say(
                    f"Account #{customer.user_id}: overage of {charge.period:%Y-%m}, "
                    f"{charge.amount} {charge.currency}: {charge.status}"
                )
        except PaddleError as exc:
            result.errors += 1
            say(f"Account #{customer.user_id}: {exc}")
            continue
        after = budgets.plan_of(customer.user).key
        if after != before:
            result.plans_changed += 1
            say(f"Account #{customer.user_id}: plan {before} -> {after} ({customer.status})")
    return result


# --------------------------------------------------------------------------- #
# The data export of an account
# --------------------------------------------------------------------------- #


def export_records(user) -> dict[str, Any] | None:
    """billing.json of the account's data export (None: nothing is stored)."""
    customer = BillingCustomer.objects.filter(user=user).first()
    events = BillingEvent.objects.filter(user=user).order_by("occurred_at", "pk")
    charges = OverageCharge.objects.filter(user=user).order_by("created_at", "pk")
    if customer is None and not events.exists() and not charges.exists():
        return None
    return {
        "payment_provider": "Paddle (Paddle.com Market Ltd), the seller of the plans. It keeps "
        "your payment data, billing address and invoices; ask Paddle for those.",
        "customer": {
            "environment": customer.environment,
            "paddle_customer_id": customer.customer_id,
            "paddle_subscription_id": customer.subscription_id,
            "status": customer.status or None,
            "plan": customer.plan or None,
            "paddle_price_id": customer.price_id or None,
            "current_period_start": customer.current_period_start,
            "current_period_end": customer.current_period_end,
            "next_billed_at": customer.next_billed_at,
            "ends_at": customer.cancel_at,
            "ended_at": customer.canceled_at,
            "past_due_since": customer.past_due_since,
            "payment_failed_at": customer.payment_failed_at,
            "created_at": customer.created_at,
            "updated_at": customer.updated_at,
        }
        if customer is not None
        else None,
        "notifications": [
            {
                "type": event.event_type,
                "occurred_at": event.occurred_at,
                "received_at": event.received_at,
                "paddle_subscription_id": event.subscription_id or None,
                "outcome": event.outcome,
                "status": event.status or None,
                "plan": event.plan or None,
            }
            for event in events
        ],
        "overage_charges": [
            {
                "month": f"{charge.period:%Y-%m}",
                "cpu_hours": round(charge.cpu_seconds / 3600, 4),
                "price_per_cpu_hour": charge.price_per_cpu_hour,
                "amount": charge.amount,
                "currency": charge.currency,
                "status": charge.status,
                "created_at": charge.created_at,
            }
            for charge in charges
        ],
    }
