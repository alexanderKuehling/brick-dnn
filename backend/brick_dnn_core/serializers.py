from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.utils import timezone
from django.utils.translation import gettext
from rest_framework import serializers

from brickdnn.graph import MAX_EDGES, MAX_NODES

from . import example_runs, languages, legal, site_admins
from .api_tokens import EXPIRY_DAYS, SCOPES
from .models import (
    SIGNUP_SOURCES,
    ApiToken,
    DataPrep,
    Dataset,
    DataSource,
    Project,
    TrainingRun,
    UserProfile,
)

User = get_user_model()


def validate_graph_document(value):
    """Light structural check. Semantic errors are allowed: users may save work in progress."""
    if not isinstance(value, dict):
        raise serializers.ValidationError("The graph must be a JSON object.")
    nodes, edges = value.get("nodes", []), value.get("edges", [])
    if not isinstance(nodes, list) or not isinstance(edges, list):
        raise serializers.ValidationError("'nodes' and 'edges' must be lists.")
    if len(nodes) > MAX_NODES or len(edges) > MAX_EDGES:
        raise serializers.ValidationError(
            f"Graphs are limited to {MAX_NODES} layers and {MAX_EDGES} connections."
        )
    return value


class ProjectSerializer(serializers.ModelSerializer):
    num_layers = serializers.SerializerMethodField()

    class Meta:
        model = Project
        fields = ["id", "name", "description", "graph", "num_layers", "created_at", "updated_at"]
        read_only_fields = ["id", "created_at", "updated_at"]

    def get_num_layers(self, obj: Project) -> int:
        nodes = obj.graph.get("nodes", []) if isinstance(obj.graph, dict) else []
        return len(nodes)

    def validate_graph(self, value):
        return validate_graph_document(value)


class UserSerializer(serializers.ModelSerializer):
    # The language saved on the account ("en", "de"; "" if none was chosen yet).
    language = serializers.SerializerMethodField()
    # The first-steps tutorial starts after this login (new accounts, see accounts.py).
    tutorial_due = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "email", "date_joined", "language", "tutorial_due"]

    def get_language(self, obj) -> str:
        return languages.saved_language(obj) or ""

    def get_tutorial_due(self, obj) -> bool:
        from .accounts import tutorial_due

        return tutorial_due(obj)


class LanguageSerializer(serializers.Serializer):
    language = serializers.ChoiceField(choices=languages.LANGUAGE_CHOICES)


def email_field() -> serializers.EmailField:
    # Required: people are invited to shared networks by e-mail, too.
    return serializers.EmailField(
        max_length=254,
        error_messages={
            "required": gettext("Enter your e-mail address."),
            "blank": gettext("Enter your e-mail address."),
        },
    )


def clean_email(value: str, user=None) -> str:
    """A normalised e-mail address that no other account uses (``user``: the own account)."""
    value = User.objects.normalize_email(value.strip())
    others = User.objects.filter(email__iexact=value)
    if user is not None:
        others = others.exclude(pk=user.pk)
    if others.exists():
        raise serializers.ValidationError(
            gettext("An account with this e-mail address exists already.")
        )
    return value


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, style={"input_type": "password"})
    email = email_field()
    # Required when the server has terms of use (see legal.py).
    accept_terms = serializers.BooleanField(required=False, default=False, write_only=True)
    # The language of the app at sign-up; without it the request's (Accept-Language).
    language = serializers.ChoiceField(
        choices=languages.LANGUAGE_CHOICES, required=False, write_only=True
    )
    # The page of the website the sign-up link was on (its ?src=). Anything but a known page
    # is dropped without an error: the sign-up must not fail over it.
    source = serializers.CharField(required=False, allow_blank=True, write_only=True)

    class Meta:
        model = User
        fields = ["username", "email", "password", "accept_terms", "language", "source"]

    def validate_email(self, value: str) -> str:
        return clean_email(value)

    def validate_username(self, value: str) -> str:
        if site_admins.is_reserved(value) or example_runs.is_reserved(value):
            # As for a name that is taken: nothing says whose it is.
            raise serializers.ValidationError(gettext("A user with that username already exists."))
        return value

    def validate(self, attrs):
        self.legal_versions = legal.versions()
        if self.legal_versions["terms"] is not None and attrs.get("accept_terms") is not True:
            raise serializers.ValidationError(
                {"accept_terms": gettext("Please agree to the terms of use to create an account.")}
            )
        candidate = User(username=attrs.get("username"), email=attrs.get("email", ""))
        validate_password(attrs["password"], user=candidate)
        return attrs

    def create(self, validated_data):
        accepted = validated_data.pop("accept_terms", False)
        source = validated_data.pop("source", "")
        language = validated_data.pop("language", None) or languages.request_language(
            self.context.get("request")
        )
        user = User.objects.create_user(**validated_data)
        versions = getattr(self, "legal_versions", {})
        profile = UserProfile(
            user=user,
            language=language,
            signup_source=source if source in SIGNUP_SOURCES else None,
            # A new account: the first-steps tutorial starts after the first login.
            tutorial_completed_at=None,
        )
        if accepted and versions.get("terms"):
            profile.terms_accepted_at = timezone.now()
            profile.terms_version = versions["terms"]
            profile.privacy_version = versions.get("privacy") or ""
        profile.save()
        return user


# --------------------------------------------------------------------------- #
# Local training
# --------------------------------------------------------------------------- #


class UsageMixin(serializers.Serializer):
    """``used_cpu_minutes`` this month, from the ``usage`` in the context (budgets.token_usage)."""

    usage_key = "token"
    used_cpu_minutes = serializers.SerializerMethodField()

    def get_used_cpu_minutes(self, obj) -> float:
        usage = self.context.get("usage") or {}
        return round(usage.get((self.usage_key, obj.pk), 0.0), 2)


class ApiTokenSerializer(UsageMixin, serializers.ModelSerializer):
    class Meta:
        model = ApiToken
        fields = [
            "id",
            "name",
            "prefix",
            "read_only",
            "scope",
            "created_at",
            "last_used_at",
            "expires_at",
            "budget_cpu_minutes",
            "used_cpu_minutes",
        ]
        read_only_fields = fields


class BudgetSerializer(serializers.Serializer):
    """A monthly compute budget in CPU minutes; null removes it."""

    budget_cpu_minutes = serializers.FloatField(
        min_value=0,
        max_value=10_000_000,
        allow_null=True,
        error_messages={"invalid": "The budget must be a number of CPU minutes, or null."},
    )


class ApiTokenCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=100)
    read_only = serializers.BooleanField(default=False)
    # "runs:log": the token may only log runs trained elsewhere (tracking.py).
    scope = serializers.ChoiceField(choices=SCOPES, default="", required=False)
    expires_in_days = serializers.ChoiceField(
        choices=EXPIRY_DAYS, allow_null=True, required=False, default=None
    )


class DatasetSerializer(serializers.ModelSerializer):
    prepared_from = serializers.SerializerMethodField()
    owner = serializers.SerializerMethodField()
    mine = serializers.SerializerMethodField()
    shared_in = serializers.SerializerMethodField()

    class Meta:
        model = Dataset
        fields = [
            "id",
            "name",
            "kind",
            "size_bytes",
            "created_at",
            "info",
            "prepared_from",
            "owner",
            "mine",
            "shared_in",
        ]
        read_only_fields = fields

    def _user(self):
        request = self.context.get("request")
        return getattr(request, "user", None) or self.context.get("user")

    def get_owner(self, obj: Dataset) -> str:
        return obj.owner.get_username()

    def get_mine(self, obj: Dataset) -> bool:
        user = self._user()
        return user is not None and obj.owner_id == user.pk

    def get_shared_in(self, obj: Dataset) -> list:
        """Projects it is shared in (those the requesting user can see)."""
        from .shared_data import shared_in

        user = self._user()
        return shared_in(user, obj) if user is not None and user.is_authenticated else []

    def get_prepared_from(self, obj: Dataset) -> dict | None:
        """The data preparation (Data tab) the dataset was made from: ``{id, name}``."""
        prep = obj.prepared_from
        return {"id": prep.pk, "name": prep.name} if prep is not None else None


class RunSummarySerializer(serializers.ModelSerializer):
    task = serializers.SerializerMethodField()
    family = serializers.SerializerMethodField()
    epochs = serializers.SerializerMethodField()
    stop_requested = serializers.SerializerMethodField()

    class Meta:
        model = TrainingRun
        fields = [
            "id",
            "name",
            "status",
            "message",
            "dataset",
            "config",
            "tuning",
            "task",
            "family",
            "epochs",
            "epochs_done",
            "metrics",
            "best",
            "trials_done",
            "best_trial",
            "has_weights",
            "stop_requested",
            "total_params",
            "created_at",
            "finished_at",
            "project",
            "started_by",
            "started_via",
            "usage",
            "queue",
            "decision_threshold",
            "kind",
            "ensemble",
            "tags",
            "note",
            "starred",
            "external",
            "example",
        ]
        read_only_fields = fields

    started_by = serializers.SerializerMethodField()
    example = serializers.SerializerMethodField()

    def get_example(self, obj: TrainingRun) -> str | None:
        """A public example of the guest demo (example_runs.py): its key; null otherwise."""
        return obj.example or None

    external = serializers.SerializerMethodField()

    def get_external(self, obj: TrainingRun) -> dict | None:
        """A run logged from elsewhere (``kind`` "external", tracking.py): its client, points
        and last report; null for runs trained here."""
        from .tracking import describe

        return describe(obj)

    tags = serializers.SerializerMethodField()

    def get_tags(self, obj: TrainingRun) -> list[str]:
        """Labels of the experiment tracker (experiments.py); also ``note`` and ``starred``."""
        return list(obj.tags or [])

    ensemble = serializers.SerializerMethodField()

    def get_ensemble(self, obj: TrainingRun) -> dict | None:
        """An ensemble (``kind`` "ensemble"): its method and members with their weights, and
        why it cannot predict if a member is gone (see ensembles.describe); null for other
        runs."""
        from .ensembles import describe

        request = self.context.get("request")
        return describe(obj, getattr(request, "user", None) or self.context.get("user"))

    decision_threshold = serializers.SerializerMethodField()

    def get_decision_threshold(self, obj: TrainingRun) -> float | None:
        """Binary classification: predictions are the second class when its probability is
        at least this (default 0.5); null for every other run."""
        from .training_service import decision_threshold

        return decision_threshold(obj)

    started_via = serializers.SerializerMethodField()
    usage = serializers.SerializerMethodField()
    queue = serializers.SerializerMethodField()

    def get_queue(self, obj: TrainingRun) -> dict | None:
        """While the run waits for a training worker (status ``queued``): its position, a
        rough estimate of when it starts and whether a worker is running at all (see
        training_queue.run_info). Null otherwise."""
        if obj.status != "queued":
            return None
        from . import training_queue

        # One look at the queue per request, also for a list of runs.
        return training_queue.run_info(obj, training_queue.snapshot_in(self.context))

    def get_started_by(self, obj: TrainingRun) -> str:
        return obj.owner.get_username()

    def get_started_via(self, obj: TrainingRun) -> dict | None:
        """The API token or connected app that started the run (None: the web app)."""
        if obj.connection_id is not None:
            connection = obj.connection
            return {"source": "app", "name": connection.client.name if connection else None}
        if obj.api_token_id is not None:
            token = obj.api_token
            return {"source": "token", "name": token.name if token else None}
        return None

    def get_usage(self, obj: TrainingRun) -> dict:
        """CPU minutes used so far, the most it may use and the estimate before it started;
        ``cores``: the processor cores it may use at once (its CPU time grows up to that many
        times as fast as the clock; null before it started); ``stop_reason`` says why a
        stopped run stopped (user, budget, run_limit)."""

        def minutes(seconds: float | None) -> float | None:
            return round(seconds / 60, 2) if seconds is not None else None

        return {
            "cpu_minutes": minutes(obj.cpu_seconds or 0.0),
            "limit_cpu_minutes": minutes(obj.cpu_limit_seconds),
            "estimated_cpu_minutes": minutes(obj.estimated_cpu_seconds),
            "cores": obj.cores,
            "stop_reason": obj.stop_reason or None,
        }

    def get_task(self, obj: TrainingRun) -> str | None:
        return obj.plan.get("task") if isinstance(obj.plan, dict) else None

    def get_family(self, obj: TrainingRun) -> str:
        """``neural`` (PyTorch), ``classical`` (a scikit-learn model, fitted once), ``hybrid``
        (neural layers learn the features of a classical model) or ``ensemble`` (finished
        runs combined)."""
        from .training_service import run_family

        return run_family(obj)

    def get_epochs(self, obj: TrainingRun) -> int | None:
        if self.get_family(obj) in ("classical", "ensemble"):
            return 1  # fitted once, or combined once
        return obj.config.get("epochs") if isinstance(obj.config, dict) else None

    def get_stop_requested(self, obj: TrainingRun) -> bool:
        return obj.stop_requested_at is not None


class RunDetailSerializer(RunSummarySerializer):
    state = serializers.SerializerMethodField()
    limit_hint = serializers.SerializerMethodField()
    labels = serializers.SerializerMethodField()

    class Meta(RunSummarySerializer.Meta):
        fields = [
            *RunSummarySerializer.Meta.fields,
            "graph",
            "plan",
            "state",
            "limit_hint",
            "labels",
        ]
        read_only_fields = fields

    def get_labels(self, obj: TrainingRun) -> dict | None:
        """Trained on labeled data (labeling.py): how many labels were confirmed and how
        many were suggestions, by source. Null for other data."""
        upload = obj.upload
        labels = (upload.info or {}).get("labels") if upload is not None else None
        return labels if isinstance(labels, dict) else None

    def get_limit_hint(self, obj: TrainingRun) -> dict | None:
        """For a run that a limit stopped (or kept from starting), for who started it: which
        limit that was and the next plan that lifts it (budgets.stop_hint). Null otherwise."""
        user = getattr(self.context.get("request"), "user", None)
        if obj.stop_reason not in ("budget", "run_limit") or user is None:
            return None
        if user.pk != obj.owner_id:
            return None
        from . import budgets

        return budgets.stop_hint(obj)

    def get_state(self, obj: TrainingRun) -> dict | None:
        from .training_service import state_of

        return state_of(obj)


# --------------------------------------------------------------------------- #
# Data preparation
# --------------------------------------------------------------------------- #


class DataSourceSerializer(serializers.ModelSerializer):
    """An imported data file. Only the name can be changed."""

    name = serializers.CharField(max_length=120)

    class Meta:
        model = DataSource
        fields = [
            "id",
            "name",
            "filename",
            "size_bytes",
            "n_rows",
            "n_columns",
            "columns",
            "import_options",
            "report",
            "created_at",
        ]
        read_only_fields = [f for f in fields if f != "name"]


class PrepDatasetSerializer(serializers.ModelSerializer):
    class Meta:
        model = Dataset
        fields = ["id", "name", "created_at"]
        read_only_fields = fields


class DataPrepSerializer(serializers.ModelSerializer):
    """A preparation. ``steps`` and ``settings`` are checked with brickdnn.data.pipeline;
    the source must belong to the requesting user."""

    name = serializers.CharField(max_length=120, required=False, allow_blank=True)
    source = serializers.PrimaryKeyRelatedField(
        queryset=DataSource.objects.none(),
        error_messages={
            "does_not_exist": "This data source does not exist (any more).",
            "incorrect_type": "Choose one of your data sources.",
        },
    )
    source_name = serializers.CharField(source="source.name", read_only=True)
    steps = serializers.JSONField(required=False)
    settings = serializers.JSONField(required=False)
    # Training datasets made from this preparation, newest first.
    datasets = PrepDatasetSerializer(many=True, read_only=True)

    class Meta:
        model = DataPrep
        fields = [
            "id",
            "name",
            "source",
            "source_name",
            "steps",
            "settings",
            "datasets",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "source_name", "datasets", "created_at", "updated_at"]

    def get_fields(self):
        fields = super().get_fields()
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated:
            # Editors of a shared preparation choose among the owner's sources shared with
            # them.
            owner = self.instance.owner if isinstance(self.instance, DataPrep) else user
            sources = DataSource.objects.filter(owner=owner)
            if owner.pk != user.pk:
                from .shared_data import visible_sources

                sources = sources.filter(pk__in=visible_sources(user).values("pk"))
            fields["source"].queryset = sources
        return fields

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated and isinstance(instance, DataPrep):
            from .shared_data import prep_role, shared_in

            data["owner"] = instance.owner.get_username()
            data["role"] = prep_role(user, instance)
            data["shared_in"] = shared_in(user, instance)
        return data

    def validate_steps(self, value):
        from . import data_service

        request = self.context.get("request")
        try:
            steps = data_service.clean_steps(value)
            if isinstance(self.instance, DataPrep) and request is not None:
                data_service.check_step_sources(self.instance, steps, request.user)
        except data_service.DataInputError as exc:
            raise serializers.ValidationError(str(exc)) from None
        return steps

    def validate_settings(self, value):
        from . import data_service

        try:
            return data_service.clean_settings(value)
        except data_service.DataInputError as exc:
            raise serializers.ValidationError(str(exc)) from None

    def validate(self, attrs):
        if self.instance is None:
            attrs.setdefault("steps", [])
            if "settings" not in attrs:
                attrs["settings"] = self.validate_settings({})
        if "name" in attrs or self.instance is None:
            name = (attrs.get("name") or "").strip()
            if not name:
                source = attrs.get("source") or getattr(self.instance, "source", None)
                name = source.name if source is not None else "Data preparation"
            attrs["name"] = name[:120]
        return attrs
