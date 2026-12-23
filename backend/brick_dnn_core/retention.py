"""How long data is kept: "last used" times, and deleting old data automatically.

Uploads (data sources, datasets, label sets) and training runs remember when they were last
used, and
accounts when they were last logged in to or used with an API token. ``manage.py
purge_old_data`` deletes what nobody has used for ``BRICKDNN_DELETE_UNUSED_UPLOADS_DAYS``
(uploads, finished runs) or ``BRICKDNN_DELETE_INACTIVE_ACCOUNTS_DAYS`` days (accounts with
everything they own). Both are off by default. Entries of the activity log of AI agents are
deleted after ``BRICKDNN_AGENT_LOG_DAYS`` days (default 90, see agent_activity.py). See
docs/privacy.md.

With e-mail set up (mail.py), accounts with an e-mail address are warned before they are
deleted: ``BRICKDNN_INACTIVE_ACCOUNT_WARNING_DAYS`` (default 14 and 3) days before, with a link
to log in, which keeps the account. Such an account is only deleted once a warning went out
at least the smallest of these periods ago (and after its last use), so nobody is deleted
without notice: an account that is overdue when e-mail is switched on is warned first and
deleted that many days later; if sending fails, it is kept. Accounts without an address, and
all accounts while the server sends no e-mail, are deleted as before.

Label sets (labeling.py) hold manual work: one with at least
``LABEL_SET_WARNING_MIN_CONFIRMED`` confirmed labels is only deleted once its owner was told
by e-mail ``LABEL_SET_WARNING_DAYS`` days before (with the CSV download of the labels one
click away); if the e-mail cannot be sent, it is kept. Label sets that a training dataset
still uses are kept as long as the dataset is.

The purge never asks training processes for their state: Docker Compose runs it in a
container of its own, which cannot see them (they would look dead). It skips everything an
active run uses instead.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import datetime, timedelta
from typing import Any

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db.models import QuerySet
from django.db.models.functions import Coalesce
from django.utils import timezone

from brickdnn.training import ACTIVE_STATUSES, TERMINAL_STATUSES

from .example_runs import account_q
from .models import Dataset, DataSource, LabelSet, TrainingRun, UserProfile

# "Last used" times are written at most this often, not on every request.
TOUCH_INTERVAL = timedelta(hours=1)


# Label sets with at least this many confirmed labels are warned before they are deleted, this
# many days before.
LABEL_SET_WARNING_MIN_CONFIRMED = 100
LABEL_SET_WARNING_DAYS = 14


def touch(item: DataSource | Dataset | TrainingRun) -> None:
    """Remember that ``item`` was used now (at most once per TOUCH_INTERVAL)."""
    now = timezone.now()
    last = getattr(item, "last_used_at", None)
    if item.pk is None or (last is not None and now - last < TOUCH_INTERVAL):
        return
    type(item).objects.filter(pk=item.pk).update(last_used_at=now)
    item.last_used_at = now


def record_activity(user_id: Any) -> None:
    """Remember that the account was used now: a log-in, a token refresh or an API token."""
    if user_id is None:
        return
    now = timezone.now()
    recent = UserProfile.objects.filter(
        user_id=user_id, last_active_at__gte=now - TOUCH_INTERVAL
    ).exists()
    if not recent and get_user_model().objects.filter(pk=user_id).exists():
        UserProfile.objects.update_or_create(user_id=user_id, defaults={"last_active_at": now})


# --------------------------------------------------------------------------- #
# What is old
# --------------------------------------------------------------------------- #


def unused_sources(cutoff: datetime) -> QuerySet[DataSource]:
    """Imported files not used since ``cutoff``. Their preparations go with them; one that
    was changed since then keeps its source."""
    return (
        DataSource.objects.filter(last_used_at__lt=cutoff)
        .exclude(preps__updated_at__gte=cutoff)
        .exclude(preps__label_sets__last_used_at__gte=cutoff)
        .exclude(account_q())
        .select_related("owner")
        .order_by("pk")
    )


def unused_datasets(cutoff: datetime) -> QuerySet[Dataset]:
    """Training datasets not used since ``cutoff`` and not used by an active training."""
    return (
        Dataset.objects.filter(last_used_at__lt=cutoff)
        .exclude(runs__status__in=ACTIVE_STATUSES)
        .exclude(account_q())
        .select_related("owner")
        .order_by("pk")
    )


def unused_label_sets(cutoff: datetime) -> QuerySet[LabelSet]:
    """Label sets not used since ``cutoff`` and not used by a training dataset."""
    return (
        LabelSet.objects.filter(last_used_at__lt=cutoff)
        .exclude(datasets__isnull=False)
        .exclude(account_q())
        .select_related("owner")
        .order_by("pk")
        .distinct()
    )


def unused_runs(cutoff: datetime) -> QuerySet[TrainingRun]:
    """Finished training runs not looked at since ``cutoff`` (nor finished after it). The
    members of an ensemble stay as long as the ensemble does: it predicts with them."""
    return (
        TrainingRun.objects.filter(status__in=TERMINAL_STATUSES, last_used_at__lt=cutoff)
        .exclude(finished_at__gte=cutoff)
        .exclude(ensemble_memberships__isnull=False)
        .exclude(account_q())
        .select_related("owner")
        .order_by("created_at")
    )


def inactive_users(cutoff: datetime) -> QuerySet:
    """Accounts nobody has logged in to, refreshed a login of or used an API token or a
    connected app of since ``cutoff``. Staff accounts, accounts with an active training and
    accounts with a paid subscription (billing.py) are never included."""
    User = get_user_model()
    return (
        User.objects.filter(is_staff=False, is_superuser=False)
        .annotate(last_seen=Coalesce("profile__last_active_at", "last_login", "date_joined"))
        .filter(last_seen__lt=cutoff)
        .exclude(api_tokens__last_used_at__gte=cutoff)
        .exclude(oauth_connections__last_used_at__gte=cutoff)
        .exclude(training_runs__status__in=ACTIVE_STATUSES)
        .exclude(billing__status__in=("active", "trialing", "past_due", "paused"))
        .exclude(account_q(""))
        .order_by("pk")
    )


# --------------------------------------------------------------------------- #
# Deleting it
# --------------------------------------------------------------------------- #


@dataclass
class PurgeResult:
    accounts: int = 0
    data_sources: int = 0
    data_preps: int = 0
    datasets: int = 0
    label_sets: int = 0
    # Label sets kept because their owner was not warned in time yet, and warnings sent.
    label_sets_warned: int = 0
    label_sets_not_warned_yet: int = 0
    training_runs: int = 0
    tokens: int = 0
    agent_actions: int = 0
    # Deletion warnings sent, and inactive accounts kept because they were not warned yet.
    warned: int = 0
    not_warned_yet: int = 0
    lines: list[str] = field(default_factory=list)

    @property
    def total(self) -> int:
        return (
            self.accounts
            + self.data_sources
            + self.data_preps
            + self.datasets
            + self.label_sets
            + self.training_runs
        )


def _day(moment: datetime | None) -> str:
    return moment.date().isoformat() if moment else "never"


def purge(
    unused_uploads_days: int,
    inactive_accounts_days: int,
    dry_run: bool = False,
    log: Callable[[str], None] | None = None,
    now: datetime | None = None,
    agent_log_days: int | None = None,
) -> PurgeResult:
    """Delete old data (0 days: that kind is kept). Logs a line per deleted object, naming
    users by id only. With ``dry_run``, nothing is deleted. ``agent_log_days``: how long the
    activity log of agents is kept (default BRICKDNN_AGENT_LOG_DAYS; 0: the log is off, all
    of it is deleted)."""
    from . import agent_activity, approvals
    from .accounts import delete_account

    now = now or timezone.now()
    result = PurgeResult()
    verb = "Would delete" if dry_run else "Deleting"

    def say(line: str) -> None:
        result.lines.append(line)
        if log is not None:
            log(line)

    if inactive_accounts_days > 0:
        cutoff = now - timedelta(days=inactive_accounts_days)
        warn_days = warning_days(inactive_accounts_days)
        if warn_days:
            _warn_inactive(now, inactive_accounts_days, warn_days, dry_run, say, result)
        for user in inactive_users(cutoff).select_related("profile"):
            if warn_days and user.email and not _warned_in_time(user, now, warn_days):
                result.not_warned_yet += 1
                say(
                    f"Keeping account #{user.pk} until it was warned: last active "
                    f"{_day(user.last_seen)}"
                )
                continue
            say(f"{verb} account #{user.pk}: last active {_day(user.last_seen)}")
            result.accounts += 1
            if not dry_run:
                delete_account(user, stop_trainings=False)

    if unused_uploads_days > 0:
        cutoff = now - timedelta(days=unused_uploads_days)
        for dataset in unused_datasets(cutoff):
            say(
                f"{verb} dataset #{dataset.pk} of user #{dataset.owner_id}: "
                f"last used {_day(dataset.last_used_at)}"
            )
            result.datasets += 1
            if not dry_run:
                dataset.delete()
        kept = _purge_label_sets(now, unused_uploads_days, dry_run, say, result)
        for source in unused_sources(cutoff):
            preps = list(source.preps.order_by("pk"))
            waiting = [
                label_set.pk
                for prep in preps
                for label_set in prep.label_sets.all()
                if label_set.pk in kept or label_set.datasets.exists()
            ]
            if waiting:
                say(
                    f"Keeping data source #{source.pk} of user #{source.owner_id}: its label set "
                    f"#{waiting[0]} is kept"
                )
                continue
            names = "".join(f", with its preparation #{prep.pk}" for prep in preps)
            say(
                f"{verb} data source #{source.pk} of user #{source.owner_id}{names}: "
                f"last used {_day(source.last_used_at)}"
            )
            result.data_sources += 1
            result.data_preps += len(preps)
            if not dry_run:
                for prep in preps:
                    for label_set in prep.label_sets.all():
                        label_set.delete()  # unused like the preparation (checked above)
                    prep.delete()
                source.delete()  # the files are removed by a post_delete signal
        for run in unused_runs(cutoff):
            say(
                f"{verb} training run {run.pk} of user #{run.owner_id}: "
                f"last used {_day(run.last_used_at)}"
            )
            result.training_runs += 1
            if not dry_run:
                run.delete()

    if agent_log_days is None:
        agent_log_days = settings.AGENT_LOG_DAYS
    result.agent_actions = agent_activity.purge(now, agent_log_days, dry_run)
    approval_requests = approvals.purge(now, dry_run)
    if approval_requests:
        say(f"{verb} {approval_requests} approval requests older than {approvals.KEEP_DAYS} days")
    if result.agent_actions:
        kept = f"older than {agent_log_days} days" if agent_log_days > 0 else "(the log is off)"
        say(f"{verb} {result.agent_actions} entries of the agent activity log {kept}")

    # Housekeeping that needs no setting: logins that have expired anyway, and what
    # interrupted uploads of images left behind (labeling_images.py).
    result.tokens = _expired_tokens(now, dry_run)
    from .labeling_images import remove_abandoned

    abandoned = remove_abandoned(now.timestamp(), dry_run)
    if abandoned["folders"] or abandoned["label_sets"]:
        say(
            f"{verb} {abandoned['folders']} work folders of interrupted uploads and "
            f"{abandoned['label_sets']} label sets whose upload was interrupted"
        )
    return result


# --------------------------------------------------------------------------- #
# Warning inactive accounts before they are deleted
# --------------------------------------------------------------------------- #


def warning_days(inactive_days: int) -> list[int]:
    """How many days before the deletion accounts are warned, largest first; empty while
    the server sends no e-mail."""
    from . import mail

    if not mail.enabled():
        return []
    return sorted(
        {days for days in settings.INACTIVE_ACCOUNT_WARNING_DAYS if 0 < days < inactive_days},
        reverse=True,
    )


def _warned_at(user) -> datetime | None:
    """The last warning of the current period of inactivity, if any."""
    profile = getattr(user, "profile", None)  # None if the account has no profile
    warned = profile.deletion_warned_at if profile is not None else None
    if warned is None or (user.last_seen is not None and warned <= user.last_seen):
        return None  # none, or one from before the account was used again
    return warned


def _warned_in_time(user, now: datetime, warn_days: list[int]) -> bool:
    warned = _warned_at(user)
    return warned is not None and now >= warned + timedelta(days=warn_days[-1])


def _warn_inactive(
    now: datetime,
    inactive_days: int,
    warn_days: list[int],
    dry_run: bool,
    say: Callable[[str], None],
    result: PurgeResult,
) -> None:
    from . import notices

    soonest = now - timedelta(days=inactive_days - warn_days[0])
    candidates = inactive_users(soonest).exclude(email="").select_related("profile")
    for user in candidates:
        due = user.last_seen + timedelta(days=inactive_days)
        passed = [days for days in warn_days if now >= due - timedelta(days=days)]
        if not passed:
            continue
        warned = _warned_at(user)
        if warned is not None and warned >= due - timedelta(days=min(passed)):
            continue  # this warning went out already
        delete_on = max(due, now + timedelta(days=warn_days[-1]))
        if dry_run:
            say(f"Would warn account #{user.pk} of its deletion on {_day(delete_on)}")
            result.warned += 1
            continue
        if not notices.deletion_warning(user, delete_on.date(), inactive_days):
            say(f"Could not warn account #{user.pk}: the e-mail was not sent")
            continue
        profile, _ = UserProfile.objects.get_or_create(
            user=user, defaults={"last_active_at": user.last_seen}
        )
        UserProfile.objects.filter(pk=profile.pk).update(deletion_warned_at=now)
        say(f"Warned account #{user.pk} of its deletion on {_day(delete_on)}")
        result.warned += 1


# --------------------------------------------------------------------------- #
# Label sets: warned before they are deleted
# --------------------------------------------------------------------------- #


def _confirmed(label_set: LabelSet) -> int:
    return label_set.labels.filter(state="confirmed").count()


def _purge_label_sets(
    now: datetime,
    days: int,
    dry_run: bool,
    say: Callable[[str], None],
    result: PurgeResult,
) -> set[int]:
    """Warn the owners of label sets with much manual work LABEL_SET_WARNING_DAYS before
    they are deleted, and delete the unused ones that were warned in time (or need no
    warning). Returns the ids of unused label sets that are kept for now."""
    from . import mail, notices

    cutoff = now - timedelta(days=days)
    warns = mail.enabled() and days > LABEL_SET_WARNING_DAYS
    verb = "Would delete" if dry_run else "Deleting"
    kept: set[int] = set()
    if warns:
        soon = cutoff + timedelta(days=LABEL_SET_WARNING_DAYS)
        for label_set in unused_label_sets(soon).filter(deletion_warned_at__isnull=True):
            if not label_set.owner.email or _confirmed(label_set) < LABEL_SET_WARNING_MIN_CONFIRMED:
                continue
            delete_on = max(
                label_set.last_used_at + timedelta(days=days),
                now + timedelta(days=LABEL_SET_WARNING_DAYS),
            )
            if dry_run:
                say(f"Would warn user #{label_set.owner_id} of deleting label set #{label_set.pk}")
                result.label_sets_warned += 1
                continue
            if not notices.label_set_deletion_warning(label_set, delete_on.date(), days):
                say(f"Could not warn user #{label_set.owner_id}: the e-mail was not sent")
                continue
            LabelSet.objects.filter(pk=label_set.pk).update(deletion_warned_at=now)
            say(f"Warned user #{label_set.owner_id} of deleting label set #{label_set.pk}")
            result.label_sets_warned += 1
    for label_set in unused_label_sets(cutoff):
        needs_warning = (
            warns
            and bool(label_set.owner.email)
            and _confirmed(label_set) >= LABEL_SET_WARNING_MIN_CONFIRMED
        )
        warned = label_set.deletion_warned_at
        if needs_warning and (
            warned is None or now < warned + timedelta(days=LABEL_SET_WARNING_DAYS)
        ):
            kept.add(label_set.pk)
            result.label_sets_not_warned_yet += 1
            say(f"Keeping label set #{label_set.pk} until its owner was warned in time")
            continue
        if label_set.prep_id is not None and label_set.prep.source.last_used_at >= cutoff:
            continue  # its table is still in use: the label set stays with it
        say(
            f"{verb} label set #{label_set.pk} of user #{label_set.owner_id}: "
            f"last used {_day(label_set.last_used_at)}"
        )
        result.label_sets += 1
        if not dry_run:
            label_set.delete()  # the files are removed by a post_delete signal
    return kept


def _expired_tokens(now: datetime, dry_run: bool) -> int:
    """Expired refresh tokens (and their blacklist entries) and unused OAuth codes."""
    from rest_framework_simplejwt.token_blacklist.models import OutstandingToken

    from .models import OAuthCode

    tokens = OutstandingToken.objects.filter(expires_at__lte=now)
    codes = OAuthCode.objects.filter(expires_at__lte=now)
    count = tokens.count() + codes.count()
    if not dry_run:
        tokens.delete()
        codes.delete()
    return count
