import uuid

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models
from django.utils import timezone


def empty_graph() -> dict:
    return {"version": 1, "nodes": [], "edges": []}


class Project(models.Model):
    """A saved network: the graph JSON exactly as the editor produced it.

    The owner can share it with other users (:class:`ProjectMember`) and by link.
    """

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="projects"
    )
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True, max_length=2000)
    graph = models.JSONField(default=empty_graph)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Goes up with every change: a save based on an older version is a conflict.
    version = models.PositiveIntegerField(default=1)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    # "view": anyone with the link /share/<share_token> can look at the network.
    link_access = models.CharField(
        max_length=10,
        choices=[("none", "No link"), ("view", "Anyone with the link can view")],
        default="none",
    )
    share_token = models.CharField(max_length=64, null=True, blank=True, unique=True)
    # When the link was switched on (null: off, or on since before this was recorded).
    link_shared_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-updated_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.owner})"


class ProjectMember(models.Model):
    """A user the owner shared a project with. The owner is not a member."""

    ROLES = [("editor", "Can edit"), ("viewer", "Can view")]

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="members")
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="project_memberships"
    )
    role = models.CharField(max_length=10, choices=ROLES)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["created_at", "id"]
        constraints = [
            models.UniqueConstraint(fields=["project", "user"], name="unique_project_member")
        ]

    def __str__(self) -> str:
        return f"{self.user} ({self.role}) in {self.project.name}"


def default_prep_settings() -> dict:
    """Target and split settings of a new preparation (see brickdnn.data.pipeline)."""
    return {
        "target": None,
        "task": "auto",
        "split": {"val": 0.15, "test": 0.15, "seed": 42, "stratify": True},
    }


class DataSource(models.Model):
    """An imported data file (Data tab). The files live in DATA_PREP_DIR/sources/<id>/:
    the uploaded or downloaded file (``original.csv``, ``original.xlsx`` ...) and the typed
    table (``table/``)."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="data_sources"
    )
    name = models.CharField(max_length=120)
    filename = models.CharField(max_length=255, blank=True)
    size_bytes = models.BigIntegerField(default=0)
    n_rows = models.BigIntegerField(default=0)
    n_columns = models.PositiveIntegerField(default=0)
    # [{"name", "kind", "missing"}, ...] in table order
    columns = models.JSONField(default=list)
    # brickdnn.data.io.ImportOptions as requested ("auto" = detect) and ImportReport (detected)
    import_options = models.JSONField(default=dict)
    report = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)
    # Opened, or its table read (preview, export, join): for deleting unused uploads
    # (BRICKDNN_DELETE_UNUSED_UPLOADS_DAYS, see retention.py).
    last_used_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.name} ({self.owner})"


class DataPrep(models.Model):
    """A data preparation: a main source, a list of steps and the target/split settings."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="data_preps"
    )
    name = models.CharField(max_length=120)
    # RESTRICT (not PROTECT): a source cannot be deleted while a preparation uses it, but
    # deleting the user deletes both.
    source = models.ForeignKey(DataSource, on_delete=models.RESTRICT, related_name="preps")
    # [{"id", "type", "enabled", "params"}, ...]
    steps = models.JSONField(default=list)
    # {"target", "task", "split": {"val", "test", "seed", "stratify"}}
    settings = models.JSONField(default=default_prep_settings)
    # Projects whose members may use it (editors of those projects may change it too).
    projects = models.ManyToManyField("Project", blank=True, related_name="data_preps")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]

    def __str__(self) -> str:
        return f"{self.name} ({self.owner})"


class Dataset(models.Model):
    """An uploaded training dataset. The files live in TRAINING_DIR/datasets/<id>/."""

    KINDS = [
        ("csv", "CSV file"),
        ("images", "Image folders"),
        ("segmentation", "Images with masks"),
    ]

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="datasets"
    )
    name = models.CharField(max_length=120)
    kind = models.CharField(max_length=20, choices=KINDS)
    size_bytes = models.BigIntegerField(default=0)
    # DatasetInfo.to_dict(): columns, classes, number of samples, ...
    info = models.JSONField(default=dict)
    # Created from a data preparation (Data tab) instead of an upload.
    prepared_from = models.ForeignKey(
        DataPrep, on_delete=models.SET_NULL, null=True, blank=True, related_name="datasets"
    )
    # Made from a preparation: a hash of everything that decides its files (steps, settings,
    # the versions of the data sources, see data_service.export_fingerprint). Exporting the
    # preparation again with nothing changed returns this dataset instead of writing the
    # same files once more. Empty for uploads and for exports made before it was stored:
    # those are never reused.
    fingerprint = models.CharField(max_length=64, null=True, blank=True, db_index=True)
    # Made from labeled images (labeling.py): a list of which image has which class over the
    # images of that label set, which are not copied. RESTRICT: the label set cannot be
    # deleted while a dataset uses its images (deleting the account deletes both).
    label_set = models.ForeignKey(
        "LabelSet", on_delete=models.RESTRICT, null=True, blank=True, related_name="datasets"
    )
    # Projects whose members may train on it.
    projects = models.ManyToManyField("Project", blank=True, related_name="datasets")
    created_at = models.DateTimeField(auto_now_add=True)
    # Opened or trained on (see retention.py).
    last_used_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.name} ({self.owner})"


class TrainingRun(models.Model):
    """One training of a network. Files (job, state, weights, log) live in TRAINING_DIR/runs/<id>/.

    The training process writes its progress to ``state.json``; the API copies the
    interesting parts into this row whenever an active run is looked at.

    With a training worker (BRICKDNN_TRAINING_WORKER, see training_queue.py) a new run is
    ``queued`` until a worker takes it; ``worker`` is the one that trains it.
    """

    STATUSES = [
        ("queued", "Queued"),
        ("starting", "Starting"),
        ("preparing", "Preparing"),
        ("running", "Running"),
        ("completed", "Completed"),
        ("stopped", "Stopped"),
        ("failed", "Failed"),
    ]
    KINDS = [("training", "Training"), ("ensemble", "Ensemble"), ("external", "Ran elsewhere")]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="training_runs"
    )
    name = models.CharField(max_length=120)
    graph = models.JSONField(default=empty_graph)
    # {"kind": "random"|"builtin"|"upload", "id": ..., "name": ...} as chosen by the user
    dataset = models.JSONField(default=dict)
    upload = models.ForeignKey(
        Dataset, on_delete=models.SET_NULL, null=True, blank=True, related_name="runs"
    )
    # Started from a shared project: its members see the run.
    project = models.ForeignKey(
        "Project", on_delete=models.SET_NULL, null=True, blank=True, related_name="runs"
    )
    config = models.JSONField(default=dict)
    # Hyperparameter search settings (TuningConfig.to_dict()); null for a normal training.
    tuning = models.JSONField(null=True, blank=True)
    plan = models.JSONField(default=dict)
    status = models.CharField(max_length=10, choices=STATUSES, default="starting")
    message = models.TextField(blank=True)
    total_params = models.BigIntegerField(null=True, blank=True)
    epochs_done = models.PositiveIntegerField(default=0)
    metrics = models.JSONField(null=True, blank=True)
    best = models.JSONField(null=True, blank=True)
    # Hyperparameter search: finished trials and {"trial", "params", "val_loss", ...} of
    # the best one so far.
    trials_done = models.PositiveIntegerField(default=0)
    best_trial = models.JSONField(null=True, blank=True)
    has_weights = models.BooleanField(default=False)
    stop_requested_at = models.DateTimeField(null=True, blank=True)
    pid = models.IntegerField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    # Opened, predicted with or its weights downloaded (see retention.py).
    last_used_at = models.DateTimeField(default=timezone.now)
    # Started with a personal API token or by an app connected with OAuth (both empty: in the
    # web app). Its usage counts against their budgets too (see budgets.py).
    api_token = models.ForeignKey(
        "ApiToken",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="training_runs",
    )
    connection = models.ForeignKey(
        "OAuthConnection",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="training_runs",
    )
    # CPU time counted in the usage records so far (the runner measures it, see budgets.py),
    # the CPU time after which the runner stops by itself (null: no limit) and the estimate
    # made before it started.
    cpu_seconds = models.FloatField(default=0)
    cpu_limit_seconds = models.FloatField(null=True, blank=True)
    estimated_cpu_seconds = models.FloatField(null=True, blank=True)
    # Neural networks: the speed of this server that the estimate counted in, learned from the
    # runs before (training_service.speed_factor). Null: other models and older runs.
    estimate_factor = models.FloatField(null=True, blank=True)
    # The processor cores the training may use at once, as its runner reports them (state.json
    # "usage"): its CPU time grows up to this many times as fast as the clock. Null: not
    # started yet, logged from elsewhere, or trained by a version from before.
    cores = models.PositiveSmallIntegerField(null=True, blank=True)
    # Why a stopped run stopped: "user", "budget" (a monthly budget was used up) or
    # "run_limit" (the most one run may use); empty otherwise.
    stop_reason = models.CharField(max_length=20, blank=True)
    # Bytes of its files (weights, log) once it has finished, for the storage quota.
    size_bytes = models.BigIntegerField(null=True, blank=True)
    # The queue (training_queue.py): since when the run waits for a worker (set again when
    # it is put back into the queue), the worker that took it, and how often it was put back
    # after a worker restarted or died. All empty when the web server trains itself.
    queued_at = models.DateTimeField(null=True, blank=True)
    worker = models.ForeignKey(
        "TrainingWorker", on_delete=models.SET_NULL, null=True, blank=True, related_name="runs"
    )
    # (The default is also in the database, so that a version from before the queue, which
    # does not know the column, can still create runs after it was deployed again.)
    restarts = models.PositiveSmallIntegerField(default=0, db_default=0)
    # Binary classification: predictions are the second class when its probability is at
    # least this (0 to 1, set by the owner; 0.5: the more probable class). Unused otherwise.
    decision_threshold = models.FloatField(default=0.5, db_default=0.5)
    # "ensemble": the run combines finished runs (its EnsembleMember rows, see ensembles.py)
    # instead of training a network. Its "training" predicts the validation and test rows
    # with every member and measures the combination; ``config`` holds the method.
    # "external": trained elsewhere (the user's own machine) by a script that logs its curves
    # here with an API token (tracking.py); nothing runs on the server, there are no weights.
    kind = models.CharField(max_length=10, choices=KINDS, default="training", db_default="training")
    # The experiment tracker (experiments.py): labels, a note and a star that its owner and
    # the editors of its project give the run, to find and compare it later. Null: no tags.
    tags = models.JSONField(null=True, blank=True)
    note = models.TextField(blank=True, default="", db_default="")
    starred = models.BooleanField(default=False, db_default=False)
    # The headline numbers of a finished run in one flat dict (val_loss, test_macro_f1,
    # val_pr_auc …), taken from its state once it ended (experiments.summary_of): the runs
    # table sorts and filters by them without reading every state.json. Null: not yet.
    summary = models.JSONField(null=True, blank=True)
    # A public example of the guest demo (example_runs.py): the key of its recipe there, e.g.
    # "cnn_mnist". Only the seed command sets it, and only on runs of the examples account;
    # anonymous visitors can read such runs (and nothing else). Empty for every other run.
    example = models.CharField(max_length=40, blank=True, default="", db_default="", db_index=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["status", "created_at"], name="run_status_created")]

    def __str__(self) -> str:
        return f"{self.name} ({self.owner}, {self.status})"


class EnsembleMember(models.Model):
    """A finished run that an ensemble (a :class:`TrainingRun` of kind "ensemble") combines,
    with its weight in the weighted average (the weights of an ensemble add up to 1).

    Deleting a member through the app is refused while an ensemble uses it. ``run`` only
    becomes empty when the member goes another way (with its owner's account, or deleted
    by its owner when the ensemble belongs to someone else): the ensemble keeps its
    evaluation, but cannot predict any more."""

    ensemble = models.ForeignKey(
        TrainingRun, on_delete=models.CASCADE, related_name="ensemble_members"
    )
    run = models.ForeignKey(
        TrainingRun,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="ensemble_memberships",
    )
    position = models.PositiveSmallIntegerField()
    weight = models.FloatField(default=1.0)
    # Copied, so that a deleted member is still named.
    name = models.CharField(max_length=120)

    class Meta:
        ordering = ["ensemble", "position"]
        constraints = [
            models.UniqueConstraint(
                fields=["ensemble", "position"], name="ensemble_member_position"
            )
        ]

    def __str__(self) -> str:
        return f"{self.name} in {self.ensemble_id}"


class RunComparison(models.Model):
    """Runs compared side by side and shared read-only with a link (``/compare/<token>``,
    see experiments.py). Only the runs, columns and options chosen here are shown; deleting
    the comparison turns the link off for good."""

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="run_comparisons"
    )
    name = models.CharField(max_length=120)
    token = models.CharField(max_length=64, unique=True)
    # The ids of the runs in the order chosen (a deleted run drops out).
    run_ids = models.JSONField(default=list)
    # The columns of the table, and the chart settings (metric, x axis, smoothing, scatter).
    columns = models.JSONField(default=list)
    options = models.JSONField(default=dict)
    # Whether the tags and notes of the runs are shown too (no by default).
    include_notes = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.name} ({self.owner})"


class TrainingWorker(models.Model):
    """A training worker process (``manage.py training_worker``): one row per start. It
    takes queued runs, trains them and says every few seconds that it is alive
    (``heartbeat_at``); a worker that stopped saying so is considered dead and its runs are
    put back into the queue (see training_queue.py)."""

    # BRICKDNN_WORKER_NAME, by default the host name: a worker that starts again under the
    # same name takes over what its predecessor left behind.
    name = models.CharField(max_length=120)
    hostname = models.CharField(max_length=255, blank=True)
    pid = models.IntegerField(null=True, blank=True)
    # Trainings it runs at the same time, and the CPU threads of each.
    slots = models.PositiveSmallIntegerField(default=1)
    threads = models.PositiveSmallIntegerField(default=1)
    # The memory limit of its container in megabytes, if it has one (for the operator).
    memory_mb = models.PositiveIntegerField(null=True, blank=True)
    started_at = models.DateTimeField(default=timezone.now)
    heartbeat_at = models.DateTimeField(default=timezone.now)
    # Set when it ended in an orderly way, or when it was found dead.
    stopped_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-started_at", "-id"]
        indexes = [models.Index(fields=["stopped_at", "heartbeat_at"], name="worker_alive")]

    def __str__(self) -> str:
        return f"{self.name} (started {self.started_at:%Y-%m-%d %H:%M})"


class TrainingAttempt(models.Model):
    """One start of a run by a worker: how long the run waited for it and how long the
    worker was busy with it. The numbers of the queue overview (waiting times, utilisation)
    come from these rows, which outlive the run; they name no user. Kept for 90 days."""

    OUTCOMES = [
        ("completed", "Completed"),
        ("stopped", "Stopped"),
        ("failed", "Failed"),
        ("requeued", "Put back into the queue (its worker restarted)"),
        ("lost", "Put back into the queue (its worker died)"),
        ("deleted", "Deleted while it ran"),
    ]

    run = models.ForeignKey(
        TrainingRun, on_delete=models.SET_NULL, null=True, blank=True, related_name="attempts"
    )
    worker = models.ForeignKey(
        TrainingWorker, on_delete=models.SET_NULL, null=True, blank=True, related_name="attempts"
    )
    # The plan of the account and its priority in the queue when the run started.
    plan = models.CharField(max_length=64, blank=True)
    priority = models.IntegerField(default=0)
    queued_at = models.DateTimeField()
    started_at = models.DateTimeField()
    ended_at = models.DateTimeField(null=True, blank=True)
    outcome = models.CharField(max_length=10, choices=OUTCOMES, blank=True)

    class Meta:
        ordering = ["-started_at", "-id"]
        indexes = [models.Index(fields=["started_at"], name="attempt_started")]

    def __str__(self) -> str:
        return f"{self.run_id or 'deleted run'} on {self.worker_id}: {self.outcome or 'running'}"


class ApiToken(models.Model):
    """A personal API token: lets scripts and AI assistants (MCP) act as its owner.

    Only a SHA-256 hash of the token is stored; the token itself is shown once, when it is
    created (see brick_dnn_core.api_tokens).
    """

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="api_tokens"
    )
    name = models.CharField(max_length=100)
    # The start of the token ("bdnn_" and 8 characters), so users can recognise it.
    prefix = models.CharField(max_length=20)
    key_hash = models.CharField(max_length=64, unique=True)
    # Read-only tokens can look at everything but change nothing.
    read_only = models.BooleanField(default=False)
    # "runs:log": the token may only log runs trained elsewhere (tracking.py), nothing else;
    # empty: everything ``read_only`` allows.
    SCOPES = [("", "Full access"), ("runs:log", "Only log training runs")]
    scope = models.CharField(max_length=20, blank=True, choices=SCOPES, default="", db_default="")
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    # Set for the short-lived access tokens of an app connected with OAuth (see oauth.py);
    # empty for the tokens users create themselves.
    connection = models.ForeignKey(
        "OAuthConnection",
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="access_tokens",
    )
    # Monthly compute budget of this token in CPU minutes, set by its owner (null: none,
    # only the account's limits apply). Not used for the access tokens of apps.
    budget_cpu_minutes = models.FloatField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.name} ({self.owner}, {self.prefix}…)"


class OAuthClient(models.Model):
    """An app that registered itself for OAuth sign-in (dynamic client registration)."""

    client_id = models.CharField(max_length=64, unique=True)
    # Empty for public clients, which prove themselves with PKCE only.
    secret_hash = models.CharField(max_length=64, blank=True)
    name = models.CharField(max_length=200)
    uri = models.URLField(max_length=500, blank=True)
    redirect_uris = models.JSONField(default=list)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self) -> str:
        return f"{self.name} ({self.client_id})"


class OAuthCode(models.Model):
    """An authorization code: a user allowed a client access; valid for a few minutes."""

    code_hash = models.CharField(max_length=64, unique=True)
    client = models.ForeignKey(OAuthClient, on_delete=models.CASCADE, related_name="codes")
    owner = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE)
    redirect_uri = models.CharField(max_length=2000)
    code_challenge = models.CharField(max_length=128)
    read_only = models.BooleanField(default=False)
    expires_at = models.DateTimeField()


class OAuthConnection(models.Model):
    """A user's permission for an app (an OAuth grant), with its current refresh token.

    Deleting it disconnects the app: its access tokens go with it.
    """

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="oauth_connections"
    )
    client = models.ForeignKey(OAuthClient, on_delete=models.CASCADE, related_name="connections")
    read_only = models.BooleanField(default=False)
    refresh_hash = models.CharField(max_length=64, unique=True)
    refresh_expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)
    last_used_at = models.DateTimeField(null=True, blank=True)
    # Monthly compute budget of this app in CPU minutes, set by the user (null: none).
    budget_cpu_minutes = models.FloatField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self) -> str:
        return f"{self.client.name} ({self.owner})"


class ProjectVersion(models.Model):
    """A saved state of a project for its history.

    Changes by the same person within a few minutes update the latest automatic entry
    instead of adding one each time (see history.py). Named versions are kept for good.
    """

    KINDS = [("auto", "Automatic"), ("named", "Named"), ("restore", "Restored")]

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="history")
    version = models.PositiveIntegerField()
    kind = models.CharField(max_length=10, choices=KINDS, default="auto")
    label = models.CharField(max_length=120, blank=True)
    name = models.CharField(max_length=120)
    description = models.TextField(blank=True, max_length=2000)
    graph = models.JSONField()
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]

    def __str__(self) -> str:
        return f"{self.project.name} v{self.version} ({self.kind})"


class Comment(models.Model):
    """A comment on a project, optionally on one of its layers (``node_id``).

    Replies point to the first comment of the thread (one level).
    """

    project = models.ForeignKey(Project, on_delete=models.CASCADE, related_name="comments")
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="comments"
    )
    parent = models.ForeignKey(
        "self", on_delete=models.CASCADE, null=True, blank=True, related_name="replies"
    )
    node_id = models.CharField(max_length=100, blank=True)
    text = models.TextField(max_length=5000)
    resolved = models.BooleanField(default=False)
    resolved_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["created_at", "id"]

    def __str__(self) -> str:
        return f"{self.author} on {self.project.name}: {self.text[:40]}"


# The pages of the website whose sign-up links carry a source (frontend/landing: ?src=).
SIGNUP_SOURCES = {
    "home": "Home page",
    "agents": "Page for AI agents",
    "guide": "A guide",
    "example": "An example page",
}


class UserProfile(models.Model):
    """What Brick DNN keeps about an account besides Django's user: when it was last used
    (for deleting inactive accounts, see retention.py) and which terms it accepted."""

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile"
    )
    # Log-ins, token refreshes and API token use; updated at most about once an hour.
    last_active_at = models.DateTimeField(default=timezone.now)
    # The terms of use and the privacy policy shown at sign-up (see legal.py): a hash of
    # each file, empty if the page was not set up.
    terms_accepted_at = models.DateTimeField(null=True, blank=True)
    terms_version = models.CharField(max_length=64, blank=True)
    privacy_version = models.CharField(max_length=64, blank=True)
    # The plan the limits come from (a key of BRICKDNN_PLANS; empty: the default plan) and
    # whether the account has no limits at all (empty: only staff and superusers). The
    # operator sets the plan (Django admin, `manage.py set_plan`), or a paid subscription
    # does (billing.py).
    plan = models.CharField(
        max_length=40,
        blank=True,
        help_text="A plan of BRICKDNN_PLANS, e.g. free or plus. Empty: the default plan.",
    )
    unlimited = models.BooleanField(
        null=True,
        blank=True,
        help_text="Yes: no limits of the plan apply (usage is still measured). Empty: only staff "
        "members and superusers are unlimited.",
    )
    # A plan bought for some months without a subscription (billing.py, a semester pass):
    # it applies until ``pass_until`` while the account has no other plan.
    pass_plan = models.CharField(max_length=40, blank=True)
    pass_until = models.DateTimeField(null=True, blank=True)
    # Paid plans: usage beyond the monthly allowance is allowed (and billed later) when the
    # user switched it on, up to their own cap in CPU hours (empty: no cap).
    overage_enabled = models.BooleanField(default=False)
    overage_cap_cpu_hours = models.FloatField(
        null=True, blank=True, validators=[MinValueValidator(0)]
    )
    # Limits of this account set by the operator (see budgets.py): empty = those of its plan,
    # 0 = unlimited.
    cpu_minutes_per_month = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
        help_text="Monthly compute allowance in CPU minutes. Empty: the server's setting "
        "(BRICKDNN_BUDGET_CPU_MINUTES_PER_MONTH); 0: unlimited.",
    )
    cpu_minutes_per_run = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
        help_text="The most CPU minutes one training may use. Empty: the server's setting "
        "(BRICKDNN_BUDGET_CPU_MINUTES_PER_RUN); 0: unlimited.",
    )
    storage_mb = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
        help_text="Storage quota in MB. Empty: the server's setting (BRICKDNN_BUDGET_STORAGE_MB); "
        "0: unlimited.",
    )
    # The monthly budget the user set for their own account (account page), in CPU minutes;
    # empty: none. It can only lower the allowance.
    budget_cpu_minutes = models.FloatField(
        null=True,
        blank=True,
        validators=[MinValueValidator(0)],
        help_text="The user's own monthly budget in CPU minutes (set on the account page).",
    )
    # E-mail (recovery.py): when and which address was verified (a link sent to it was
    # opened by the logged-in account). It is the account's address only while they match.
    email_verified_at = models.DateTimeField(null=True, blank=True)
    email_verified_for = models.EmailField(max_length=254, blank=True)
    # The address was entered before addresses were verified and has not changed since:
    # password reset links may still go to it (see recovery.trusted_email).
    email_legacy = models.BooleanField(
        default=False,
        help_text="The e-mail address dates from before addresses were verified; password "
        "reset links may go to it while it is unverified.",
    )
    # The last warning that the inactive account will be deleted (retention.py).
    deletion_warned_at = models.DateTimeField(null=True, blank=True)
    # The language of the app and of e-mails (languages.py): chosen with the app's switch, set
    # at sign-up. Empty: not chosen yet (e-mails then follow the request, else English).
    language = models.CharField(
        max_length=8,
        blank=True,
        choices=[("en", "English"), ("de", "Deutsch")],
        help_text="Language of the app and of e-mails. Empty: not chosen (English e-mails).",
    )
    # The page of the website whose sign-up link the account came from (the link's ``?src=``,
    # sent once with the sign-up; see SIGNUP_SOURCES). Null: none or an unknown one. Only for
    # the business report's numbers per page: nothing about visits is recorded.
    signup_source = models.CharField(
        max_length=16,
        null=True,
        blank=True,
        choices=list(SIGNUP_SOURCES.items()),
        help_text="The page of the website the sign-up link was on. Empty: none or unknown.",
    )
    # Settings of the app that follow the user from browser to browser, e.g. the columns of
    # the runs table (``{"runs_columns": [...]}``, see experiments.py). Null: the defaults.
    preferences = models.JSONField(null=True, blank=True)
    # The first-steps tutorial of the web app (frontend/src/tutorial): when it ended. A sign-up
    # sets it to null, so that the tutorial starts after the first login; accounts from before
    # the tutorial and profiles made any other way count as done (see accounts.tutorial_due).
    tutorial_completed_at = models.DateTimeField(
        null=True,
        blank=True,
        default=timezone.now,
        help_text="When the first-steps tutorial ended. Empty: it starts at the next login "
        "(staff members never get it).",
    )
    # How it ended: "completed", "skipped" (the last section skipped) or "connect_agent" (left
    # to connect an AI agent). Empty: not ended in the app (older accounts).
    TUTORIAL_EXITS = [
        ("completed", "Completed"),
        ("skipped", "Skipped the last section"),
        ("connect_agent", "Left to connect an AI agent"),
    ]
    tutorial_exit = models.CharField(max_length=20, blank=True, default="", choices=TUTORIAL_EXITS)

    def __str__(self) -> str:
        return f"Profile of {self.user}"


class TwoFactorAuth(models.Model):
    """Two-factor authentication of an account with an authenticator app (two_factor.py).

    The TOTP secret is stored encrypted with a key derived from the server's secret key and is
    never shown again after the setup. The recovery codes are stored as SHA-256 hashes; each
    works once. Until ``confirmed_at`` is set (the user typed a code), it is not switched on.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="two_factor"
    )
    secret = models.TextField()
    confirmed_at = models.DateTimeField(null=True, blank=True)
    # The time step (30 s) of the last accepted code: a code works only once.
    last_used_step = models.BigIntegerField(default=0)
    recovery_codes = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "two-factor authentication"
        verbose_name_plural = "two-factor authentication"

    def __str__(self) -> str:
        state = "on" if self.confirmed_at else "being set up"
        return f"Two-factor authentication of {self.user} ({state})"


class UsageRecord(models.Model):
    """Compute an account used: the ledger behind budgets (and billing; see budgets.py).

    One row per training run and calendar month, whose quantity grows while the run is
    active, and one per prediction. ``quantity`` is in ``unit`` (CPU seconds). The API token
    or connected app that caused it is kept for the budgets of agents; its name is copied
    (``via``), so that the row still says where it came from once the token is deleted.
    """

    KINDS = [("training", "Training"), ("prediction", "Prediction")]
    SOURCES = [("web", "Web app"), ("token", "API token"), ("app", "Connected app")]
    UNITS = [("cpu_second", "CPU seconds")]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="usage_records"
    )
    source = models.CharField(max_length=10, choices=SOURCES, default="web")
    api_token = models.ForeignKey(
        ApiToken, on_delete=models.SET_NULL, null=True, blank=True, related_name="usage_records"
    )
    connection = models.ForeignKey(
        OAuthConnection,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="usage_records",
    )
    # The name of the token or app at the time (empty for the web app).
    via = models.CharField(max_length=200, blank=True)
    kind = models.CharField(max_length=20, choices=KINDS)
    quantity = models.FloatField(default=0)
    # The part of ``quantity`` beyond the monthly allowance of the plan, used with overage
    # switched on (billed at the plan's overage price).
    overage = models.FloatField(default=0)
    unit = models.CharField(max_length=20, choices=UNITS, default="cpu_second")
    run = models.ForeignKey(
        TrainingRun, on_delete=models.SET_NULL, null=True, blank=True, related_name="usage_records"
    )
    run_name = models.CharField(max_length=120, blank=True)
    # The first day of the calendar month (UTC) the usage belongs to.
    period = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["user", "period"], name="usage_user_period"),
            models.Index(fields=["period"], name="usage_period"),
        ]

    def __str__(self) -> str:
        return f"{self.kind} of {self.user}: {self.quantity:.1f} {self.unit} ({self.period})"


class AgentAction(models.Model):
    """One thing an AI agent or a script did in a user's account: an MCP tool call, or a REST
    request made with an API token. The activity log (see agent_activity.py) shows them on the
    page "Agent activity"; ordinary use of the website is not logged.

    Arguments are summarised and redacted before they are stored: no file contents, no
    prediction inputs, no tokens or passwords. Entries are kept for BRICKDNN_AGENT_LOG_DAYS
    days and deleted with the account. They outlive the token or app that made them: the
    token or app is named here instead of being a foreign key.
    """

    SOURCES = [("mcp", "MCP tool"), ("api", "REST API")]
    AGENT_KINDS = [("token", "API token"), ("app", "Connected app")]
    OUTCOMES = [
        ("ok", "Done"),
        ("error", "Failed"),
        # Approvals (approvals.py): the call waits for the user, who approved it (and it was
        # done) or denied it.
        ("pending", "Waiting for approval"),
        ("approved", "Approved and done"),
        ("denied", "Denied"),
    ]

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="agent_actions"
    )
    # When the action finished (it started duration_ms before).
    created_at = models.DateTimeField(default=timezone.now)
    source = models.CharField(max_length=3, choices=SOURCES)
    # Who: a personal API token (ApiToken.pk) or an app connected with OAuth
    # (OAuthConnection.pk), by number only, with its name at the time.
    agent_kind = models.CharField(max_length=5, choices=AGENT_KINDS)
    agent_id = models.PositiveBigIntegerField()
    agent_name = models.CharField(max_length=200)
    # The start of the token used ("bdnn_" and 8 characters); apps get a new one every hour.
    token_prefix = models.CharField(max_length=20, blank=True)
    user_agent = models.CharField(max_length=200, blank=True)
    # What: the MCP tool, or the name of the REST route (e.g. "training-run-stop") and method.
    tool = models.CharField(max_length=64)
    method = models.CharField(max_length=7, blank=True)
    # Changes something (saves, uploads, starts, stops, deletes) rather than only reading.
    writes = models.BooleanField(default=False)
    outcome = models.CharField(max_length=10, choices=OUTCOMES, default="ok")
    # What went wrong (outcome "error"), as the agent was told.
    error = models.CharField(max_length=500, blank=True)
    # REST requests: the HTTP status of the answer.
    status_code = models.PositiveSmallIntegerField(null=True, blank=True)
    duration_ms = models.PositiveIntegerField(default=0)
    # A sentence for people, e.g. 'Started training “GP 1” on “houses.csv”'.
    summary = models.CharField(max_length=300)
    # The arguments, summarised: {"graph": "5 layers, 4 connections", "csv": "48 KB, …"}.
    arguments = models.JSONField(default=dict)
    # What it touched: [{"kind": "project" | "run" | "dataset" | "data_source" | "data_prep",
    # "id", "name"?}, ...]
    targets = models.JSONField(default=list)
    # The network it was about, if any (for filtering). Not enforced by the database, so that
    # the entry keeps the number when the network is deleted.
    project = models.ForeignKey(
        Project,
        on_delete=models.DO_NOTHING,
        db_constraint=False,
        null=True,
        blank=True,
        related_name="+",
    )
    # The approval request (ApprovalRequest.pk) the entry belongs to, if any: by number, so
    # that the entry outlives the request.
    approval_id = models.PositiveBigIntegerField(null=True, blank=True)

    class Meta:
        ordering = ["-id"]
        indexes = [
            models.Index(fields=["owner", "-id"], name="agent_action_owner_id"),
            models.Index(fields=["created_at"], name="agent_action_created"),
        ]

    def __str__(self) -> str:
        return f"{self.agent_name} ({self.owner}): {self.summary}"


class BillingCustomer(models.Model):
    """An account at Paddle (billing.py): its customer there and, once it bought a plan, its
    subscription as Paddle last reported it. There is at most one subscription per account.

    The plan the account really has is ``UserProfile.plan``; billing sets it from ``status``
    and ``plan`` here. Paddle keeps the payment data, addresses and invoices.
    """

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="billing"
    )
    # "sandbox" or "live": ids of one are unknown in the other.
    environment = models.CharField(max_length=10)
    customer_id = models.CharField(max_length=64, unique=True)
    subscription_id = models.CharField(max_length=64, unique=True, null=True, blank=True)
    # Paddle's status: active, trialing, past_due, paused, canceled; empty: no subscription.
    status = models.CharField(max_length=20, blank=True)
    # The plan the subscription pays for (a key of BRICKDNN_PLANS) and its Paddle price.
    plan = models.CharField(max_length=40, blank=True)
    price_id = models.CharField(max_length=64, blank=True)
    # The plan billing last gave the account for it (empty: the default plan). Billing only
    # changes the account's plan when this changes, so a plan the operator sets by hand
    # afterwards stays.
    granted_plan = models.CharField(max_length=40, blank=True)
    # The period that is paid for; it renews at its end unless a cancellation is scheduled.
    current_period_start = models.DateTimeField(null=True, blank=True)
    current_period_end = models.DateTimeField(null=True, blank=True)
    next_billed_at = models.DateTimeField(null=True, blank=True)
    # Cancelled to the end of the period: when the subscription ends.
    cancel_at = models.DateTimeField(null=True, blank=True)
    canceled_at = models.DateTimeField(null=True, blank=True)
    # A payment failed and Paddle is retrying: the plan is kept for a grace period.
    past_due_since = models.DateTimeField(null=True, blank=True)
    payment_failed_at = models.DateTimeField(null=True, blank=True)
    # When Paddle said so: the newest event (or API answer) that was applied. Older events
    # that arrive later are ignored.
    last_event_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-updated_at", "-id"]

    def __str__(self) -> str:
        return f"{self.user}: {self.plan or 'no plan'} ({self.status or 'no subscription'})"


class BillingEvent(models.Model):
    """A notification from Paddle that was received (billing.py): every event is processed
    once. Only what is needed to follow what happened is kept, not the event's content."""

    OUTCOMES = [
        ("applied", "Applied"),
        ("stale", "Older than what is known"),
        ("ignored", "Not needed"),
        ("unknown", "No account for it"),
        ("rejected", "Does not belong to the account"),
    ]

    event_id = models.CharField(max_length=64, unique=True)
    event_type = models.CharField(max_length=60)
    occurred_at = models.DateTimeField()
    received_at = models.DateTimeField(auto_now_add=True)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="billing_events",
    )
    subscription_id = models.CharField(max_length=64, blank=True)
    outcome = models.CharField(max_length=10, choices=OUTCOMES)
    note = models.CharField(max_length=300, blank=True)
    # For an applied event of a subscription: its status, plan and Paddle price from then
    # on. The history of paying accounts is read from these (business_report.py).
    status = models.CharField(max_length=20, blank=True)
    plan = models.CharField(max_length=40, blank=True)
    price_id = models.CharField(max_length=64, blank=True)

    class Meta:
        ordering = ["-occurred_at", "-id"]

    def __str__(self) -> str:
        return f"{self.event_type} ({self.event_id}): {self.outcome}"


class OverageCharge(models.Model):
    """Compute beyond the allowance of a month, billed to the account's subscription
    (billing.py). The row is saved as ``pending`` before Paddle is asked and updated with the
    answer, so that a crash in between cannot charge twice: a pending row is never charged
    again by itself (the operator decides in the Django admin)."""

    STATUSES = [
        ("pending", "Pending: Paddle was asked, the answer is unknown"),
        ("charged", "Charged"),
        ("failed", "Refused by Paddle"),
        ("skipped", "Not charged"),
    ]

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="overage_charges"
    )
    subscription_id = models.CharField(max_length=64, blank=True)
    # The first day of the calendar month (UTC) the usage belongs to, as in UsageRecord.
    period = models.DateField()
    # What this row bills: CPU seconds beyond the allowance, their price and the amount.
    cpu_seconds = models.FloatField()
    price_per_cpu_hour = models.DecimalField(max_digits=10, decimal_places=4)
    amount = models.DecimalField(max_digits=10, decimal_places=2)
    currency = models.CharField(max_length=3)
    status = models.CharField(max_length=10, choices=STATUSES, default="pending")
    detail = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            # At most one charge per account and month whose outcome is unknown.
            models.UniqueConstraint(
                fields=["user", "period"],
                condition=models.Q(status="pending"),
                name="one_pending_overage_charge",
            )
        ]

    def __str__(self) -> str:
        return f"{self.user} {self.period:%Y-%m}: {self.amount} {self.currency} ({self.status})"


class ApprovalRule(models.Model):
    """What an API token or a connected app may do without asking its owner (approvals.py).

    A rule with neither token nor app is the account's default, which new tokens and apps
    get a copy of. Tokens and apps without a rule (those from before approvals existed) never
    ask.
    """

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="approval_rules"
    )
    api_token = models.OneToOneField(
        ApiToken,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="approval_rule",
    )
    connection = models.OneToOneField(
        OAuthConnection,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="approval_rule",
    )
    # Trainings estimated above this many CPU minutes need approval (0: every training;
    # null: none).
    training_cpu_minutes = models.FloatField(null=True, blank=True)
    # Sharing in projects and public links need approval.
    publishing = models.BooleanField(default=False)
    # Deleting networks, runs, datasets and data need approval.
    deleting = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["owner"],
                condition=models.Q(api_token__isnull=True, connection__isnull=True),
                name="one_default_approval_rule",
            ),
            models.CheckConstraint(
                condition=models.Q(api_token__isnull=True) | models.Q(connection__isnull=True),
                name="approval_rule_token_or_app",
            ),
        ]

    def __str__(self) -> str:
        who = self.api_token or self.connection or "default"
        return f"Approvals of {who} ({self.owner})"


class ApprovalRequest(models.Model):
    """An action of an AI agent that waits for its owner's approval (approvals.py): the
    arguments to do it with, and once decided what came of it."""

    STATUSES = [
        ("pending", "Waiting for approval"),
        # Approved; the server is doing it right now.
        ("approved", "Approved, being done"),
        ("executed", "Approved and done"),
        ("failed", "Approved, but it failed"),
        ("denied", "Denied"),
        ("expired", "Expired"),
    ]
    CATEGORIES = [
        ("training", "Training above the limit"),
        ("publishing", "Sharing or a public link"),
        ("deleting", "Deleting"),
        # Confirming labels (labeling.py): an assistant only proposes; this always asks.
        ("labeling", "Confirming labels"),
    ]
    AGENT_KINDS = AgentAction.AGENT_KINDS

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="approval_requests"
    )
    agent_kind = models.CharField(max_length=5, choices=AGENT_KINDS)
    api_token = models.ForeignKey(
        ApiToken, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    connection = models.ForeignKey(
        OAuthConnection, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    # The token or app at the time (they may be revoked later).
    agent_id = models.PositiveBigIntegerField()
    agent_name = models.CharField(max_length=200)
    # The MCP tool the agent called, and what the server does once approved: the tool itself,
    # or a part of it (e.g. "share_dataset" after upload_dataset stored the file).
    tool = models.CharField(max_length=64)
    action = models.CharField(max_length=64)
    category = models.CharField(max_length=12, choices=CATEGORIES)
    # The validated arguments of the action, as the agent sent them (never file contents).
    arguments = models.JSONField(default=dict)
    # A hash of the action and its arguments: the same call again finds the waiting request.
    fingerprint = models.CharField(max_length=64, blank=True)
    # What it would do, for people: 'start training “GP 1” on dataset “Iris” (#3)'.
    summary = models.CharField(max_length=300)
    # Why it needs approval, the estimate, what it would make visible, its targets.
    details = models.JSONField(default=dict)
    status = models.CharField(max_length=10, choices=STATUSES, default="pending")
    created_at = models.DateTimeField(default=timezone.now)
    expires_at = models.DateTimeField()
    decided_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)
    # The user's message with a denial (the agent reads it).
    message = models.CharField(max_length=500, blank=True)
    # What the action returned once done (e.g. the run), or why it failed.
    result = models.JSONField(null=True, blank=True)
    error = models.CharField(max_length=1000, blank=True)

    class Meta:
        ordering = ["-id"]
        indexes = [
            models.Index(fields=["owner", "status"], name="approval_owner_status"),
        ]

    def __str__(self) -> str:
        return f"#{self.pk} {self.agent_name} ({self.owner}): {self.summary} [{self.status}]"


class QuickTraining(models.Model):
    """A whole table project of an AI assistant in one call (MCP train_table, see
    quick_training.py): its options, how far it is, and its report. Deleted with the token or
    app that asked for it, and when its link is over."""

    STATUSES = [
        ("waiting", "Waiting for the files"),
        ("training", "Training"),
        ("done", "Done"),
        ("failed", "Failed"),
    ]

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="quick_trainings"
    )
    api_token = models.ForeignKey(
        ApiToken, on_delete=models.CASCADE, null=True, blank=True, related_name="+"
    )
    connection = models.ForeignKey(
        OAuthConnection, on_delete=models.CASCADE, null=True, blank=True, related_name="+"
    )
    # SHA-256 of the key in the link.
    key_hash = models.CharField(max_length=64, unique=True)
    options = models.JSONField(default=dict)
    status = models.CharField(max_length=8, choices=STATUSES, default="waiting")
    # The data, the trainings with their metrics, and what was done with them.
    state = models.JSONField(default=dict)
    report = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField(db_index=True)

    class Meta:
        ordering = ["-id"]

    def __str__(self) -> str:
        return f"#{self.pk} {self.options.get('name')} ({self.owner}) [{self.status}]"


class LabelSet(models.Model):
    """Data being labeled (step Data, see labeling.py): the rows of a table whose target is
    missing, a set of images without classes, or images that get masks. The data itself is
    never changed: the labels live next to it (:class:`Label`) and are applied when a
    training dataset is made from it.

    Images, their thumbnails and masks live in TRAINING_DIR/labelsets/<id>/ and count as the
    owner's storage (``size_bytes``); the labels in the database do not. A label set belongs to
    one account; other accounts only see it when its owner shares it in a project
    (``projects``, labeling_team.py): members see it, editors label it.
    """

    KINDS = [
        ("table", "Rows of a table"),
        ("images", "Image classes"),
        ("segmentation", "Image masks"),
    ]

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="label_sets"
    )
    name = models.CharField(max_length=120)
    kind = models.CharField(max_length=20, choices=KINDS)
    # kind "table": the preparation whose target is labeled. RESTRICT: it cannot be deleted
    # while it has a label set (deleting the account deletes both).
    prep = models.ForeignKey(
        DataPrep, on_delete=models.RESTRICT, null=True, blank=True, related_name="label_sets"
    )
    # kind "table": the column that names a row (empty: the row number in the table) and the
    # target column the labels are written into (it may not exist yet).
    key_column = models.CharField(max_length=200, blank=True)
    target = models.CharField(max_length=200, blank=True)
    # kind "table": "classification" (the values are classes) or "regression" (numbers).
    task = models.CharField(max_length=20, blank=True)
    # [{"id", "name", "color", "key"}] in the order of the number keys; for masks ``id`` is
    # the pixel value.
    classes = models.JSONField(default=list, blank=True)
    # Notes on the classes, for people and for AI assistants that propose labels.
    guidelines = models.TextField(blank=True, max_length=10000)
    # Images (or rows of the table) and the bytes of the files (images, thumbnails, masks).
    n_items = models.BigIntegerField(default=0)
    size_bytes = models.BigIntegerField(default=0)
    # Goes up with every change of a label or class: part of the fingerprint of the datasets
    # made from it.
    version = models.PositiveIntegerField(default=1)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Opened, labeled, exported or read for suggestions (see retention.py).
    last_used_at = models.DateTimeField(default=timezone.now)
    # The last e-mail that warned that it will be deleted for not being used (retention.py).
    deletion_warned_at = models.DateTimeField(null=True, blank=True)
    # A practice set the server generated ("shapes", labeling_exchange.py): its images do not
    # count as the owner's storage. Empty for the user's own data.
    builtin = models.CharField(max_length=20, blank=True, default="", db_default="")
    # Tables (labeling_rules.py): "if these conditions hold, the target is this value", in
    # order; the first that matches a row suggests its label.
    rules = models.JSONField(default=list, blank=True)
    # Labeling together (phase E, labeling_team.py): the projects whose members see the set.
    projects = models.ManyToManyField("Project", blank=True, related_name="label_sets")

    class Meta:
        ordering = ["-updated_at", "-id"]

    def __str__(self) -> str:
        return f"{self.name} ({self.owner}, {self.kind})"


class Label(models.Model):
    """The label of one item of a :class:`LabelSet`: at most one per item, and only for items
    that have one (a table of 2 million rows with 300 labels has 300 rows here).

    ``source`` says where the value came from and ``state`` what a person made of it: a
    suggestion of a model that someone confirmed keeps the source "model"."""

    STATES = [("suggested", "Suggestion"), ("confirmed", "Confirmed"), ("skipped", "Skipped")]
    SOURCES = [
        ("human", "A person"),
        ("model", "A trained model"),
        ("rule", "A rule"),
        ("import", "An imported file"),
        ("agent", "An AI assistant"),
        ("group", "A group of similar items"),
    ]

    label_set = models.ForeignKey(LabelSet, on_delete=models.CASCADE, related_name="labels")
    # An image: its path in the set; a table row: the value of the key column or the row
    # number.
    item = models.CharField(max_length=255)
    # The class or target value as text (a number for regression); null for masks and for
    # skipped items.
    value = models.CharField(max_length=255, null=True, blank=True)
    state = models.CharField(max_length=10, choices=STATES)
    source = models.CharField(max_length=10, choices=SOURCES, default="human")
    # The probability of the suggested class (suggestions only).
    confidence = models.FloatField(null=True, blank=True)
    # The gap between the probabilities of the two most likely classes (suggestions of a
    # model): the smaller, the less sure the model is ("uncertain first").
    margin = models.FloatField(null=True, blank=True)
    # Source "model": the training it came from (null once that is deleted).
    run = models.ForeignKey(
        TrainingRun, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    # The rule, the imported file, or the token or app of an assistant.
    origin = models.CharField(max_length=120, blank=True)
    # A short reason given with a suggestion (an assistant's, a rule's).
    note = models.CharField(max_length=300, blank=True)
    # What was suggested, when a person set something else.
    suggested_value = models.CharField(max_length=255, null=True, blank=True)
    # Whether a mask is stored for the item (kind "segmentation").
    has_mask = models.BooleanField(default=False)
    # The class ids a mask holds (masks only; labeling_masks.py): counted per class without
    # reading the masks.
    mask_classes = models.JSONField(null=True, blank=True)
    updated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="+",
    )
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["label_set", "item"]
        constraints = [
            models.UniqueConstraint(fields=["label_set", "item"], name="one_label_per_item")
        ]
        indexes = [models.Index(fields=["label_set", "state"], name="label_set_state")]

    def __str__(self) -> str:
        return f"{self.item}: {self.value} ({self.state}, {self.source})"


class LabelJob(models.Model):
    """Work on a label set that runs in the queue (labeling_jobs.py): suggestions of a finished
    training, and later groups, rules and the search for wrong labels. With a training worker
    it waits until a worker has room and no training waits (the lowest priority)."""

    KINDS = [
        ("suggest", "Suggestions of a training"),
        ("groups", "Groups of similar items"),
        ("errors", "Labels a model disagrees with"),
        ("rules", "Rules"),
        ("semi", "Semi-supervised suggestions"),
    ]
    STATUSES = [
        ("queued", "Queued"),
        ("running", "Running"),
        ("completed", "Completed"),
        ("failed", "Failed"),
    ]

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="label_jobs"
    )
    label_set = models.ForeignKey(LabelSet, on_delete=models.CASCADE, related_name="jobs")
    run = models.ForeignKey(
        TrainingRun, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    kind = models.CharField(max_length=10, choices=KINDS, default="suggest")
    status = models.CharField(max_length=10, choices=STATUSES, default="queued")
    # What to do (limit, the token or app that started it …) and what came of it.
    params = models.JSONField(default=dict, blank=True)
    result = models.JSONField(null=True, blank=True)
    message = models.CharField(max_length=500, blank=True)
    items = models.PositiveIntegerField(default=0)
    cpu_seconds = models.FloatField(default=0)
    worker = models.ForeignKey(
        TrainingWorker, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)
    started_at = models.DateTimeField(null=True, blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["status", "created_at"], name="label_job_status")]

    def __str__(self) -> str:
        return f"{self.kind} for {self.label_set_id} ({self.status})"


class LabelAssignment(models.Model):
    """An item of a shared label set given to one person to label (labeling_team.py)."""

    label_set = models.ForeignKey(LabelSet, on_delete=models.CASCADE, related_name="assignments")
    item = models.CharField(max_length=255)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="label_assignments"
    )
    assigned_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["label_set", "item"], name="unique_label_assignment")
        ]
        indexes = [models.Index(fields=["label_set", "user"], name="label_assign_user")]

    def __str__(self) -> str:
        return f"{self.item} of {self.label_set_id} for {self.user_id}"


class LabelReview(models.Model):
    """A second opinion: another person's class for an item with a confirmed label, given
    without seeing it (labeling_team.py). The label itself stays as it is."""

    label_set = models.ForeignKey(LabelSet, on_delete=models.CASCADE, related_name="reviews")
    item = models.CharField(max_length=255)
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="label_reviews"
    )
    value = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["label_set", "item", "user"], name="unique_label_review"
            )
        ]

    def __str__(self) -> str:
        return f"{self.item}: {self.value} by {self.user_id}"
