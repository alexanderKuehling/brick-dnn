import json

from django.conf import settings
from django.http import FileResponse, HttpResponse
from django.utils import translation
from django.utils.translation import gettext
from rest_framework import mixins, permissions, renderers, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import APIException, NotAuthenticated, PermissionDenied
from rest_framework.parsers import MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView

import brickdnn
from brickdnn import service
from brickdnn.codegen import TRACKING_URL
from brickdnn.training import ACTIVE_STATUSES, DatasetError

from . import (
    approvals,
    catalog,
    downloads,
    ensembles,
    experiments,
    notices,
    raw_predictions,
    recovery,
    shared_data,
)
from . import health as health_checks
from . import training_service as training
from .accounts import LoginSerializer, tokens_for
from .api_tokens import MAX_TOKENS_PER_USER, IsLoggedInUser, create_token
from .budgets import Actor, BudgetError, token_usage
from .models import ApiToken, Dataset, TrainingRun
from .oauth import site_url
from .retention import touch
from .serializers import (
    ApiTokenCreateSerializer,
    ApiTokenSerializer,
    BudgetSerializer,
    DatasetSerializer,
    RegisterSerializer,
    RunDetailSerializer,
    RunSummarySerializer,
    UserSerializer,
)

# --------------------------------------------------------------------------- #
# Code generation (public, no login needed)
# The logic lives in brickdnn.service, which the browser demo uses as well.
# --------------------------------------------------------------------------- #


@api_view(["GET"])
def health(request: Request) -> Response:
    """Database, training worker and disk space (health.py); details only for staff or with
    the X-Health-Token header."""
    status_code, body = health_checks.report(details=health_checks.may_see_details(request))
    response = Response(body, status=status_code)
    response["Cache-Control"] = "no-store"
    return response


@api_view(["GET"])
def layers(request: Request) -> Response:
    """All layer types with their parameters: the UI builds its palette and forms from this.
    Descriptions in the request's language (catalog.py)."""
    return Response(catalog.layers(translation.get_language() or "en"))


@api_view(["GET"])
def examples(request: Request) -> Response:
    return Response(catalog.examples(translation.get_language() or "en"))


@api_view(["POST"])
def analyze_graph(request: Request) -> Response:
    """Validate a graph and return the inferred shape and parameter count of every layer."""
    return Response(service.analyze_graph(request.data))


@api_view(["POST"])
def generate(request: Request) -> Response | HttpResponse:
    """Generate a PyTorch script (see ``brickdnn.service.generate`` for the body).

    Add ``?download=1`` to get the file as an attachment instead of JSON. A script that
    logs its training to Brick DNN logs to this server unless ``tracking_url`` says otherwise.
    """
    data = request.data
    if isinstance(data, dict) and isinstance(data.get("options"), dict):
        options = data["options"]
        here = site_url(request)
        if "tracking_url" not in options and TRACKING_URL.match(here):
            data = {**data, "options": {**options, "tracking_url": here}}
    status_code, payload = service.generate(data)
    if status_code == status.HTTP_200_OK and request.query_params.get("download"):
        response = HttpResponse(payload["code"], content_type="text/x-python; charset=utf-8")
        response["Content-Disposition"] = f'attachment; filename="{payload["filename"]}"'
        return response
    return Response(payload, status=status_code)


# --------------------------------------------------------------------------- #
# Accounts
# --------------------------------------------------------------------------- #


class LoginView(TokenObtainPairView):
    serializer_class = LoginSerializer
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"


class RegisterView(APIView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request: Request) -> Response:
        if not settings.ALLOW_REGISTRATION:
            return Response(
                {"detail": gettext("Registration is disabled on this server.")},
                status=status.HTTP_403_FORBIDDEN,
            )
        serializer = RegisterSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        recovery.after_signup(user, request)  # a link to confirm the e-mail address
        return Response(
            {"user": UserSerializer(user).data, **tokens_for(user)},
            status=status.HTTP_201_CREATED,
        )


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def me(request: Request) -> Response:
    return Response(UserSerializer(request.user).data)


class ApiTokenViewSet(
    mixins.ListModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Personal API tokens of the logged-in user (for scripts and the MCP server).

    Only a website login can manage them, not an API token. The token itself is returned
    once, by ``create``; deleting a token revokes it at once. ``PATCH
    {"budget_cpu_minutes"}`` sets the token's monthly compute budget (null: none).
    """

    serializer_class = ApiTokenSerializer
    permission_classes = [IsLoggedInUser]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def get_queryset(self):
        # The access tokens of apps connected with OAuth are managed as connections.
        return ApiToken.objects.filter(owner=self.request.user, connection__isnull=True)

    def get_serializer_context(self):
        # This month's usage of every token, in one query.
        return {**super().get_serializer_context(), "usage": token_usage(self.request.user)}

    def partial_update(self, request: Request, pk=None) -> Response:
        token = self.get_object()
        serializer = BudgetSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token.budget_cpu_minutes = serializer.validated_data["budget_cpu_minutes"]
        token.save(update_fields=["budget_cpu_minutes"])
        return Response(self.get_serializer(token).data)

    def create(self, request: Request) -> Response:
        serializer = ApiTokenCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if self.get_queryset().count() >= MAX_TOKENS_PER_USER:
            return Response(
                {"detail": f"You can have at most {MAX_TOKENS_PER_USER} API tokens."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        token, key = create_token(request.user, **serializer.validated_data)
        # What it may do without asking: the account's default (approvals.py).
        approvals.adopt_default(request.user, token=token)
        notices.api_token_created(request.user, token.name, request)
        return Response(
            {**ApiTokenSerializer(token).data, "token": key}, status=status.HTTP_201_CREATED
        )


# --------------------------------------------------------------------------- #
# Saved projects
# --------------------------------------------------------------------------- #


# ProjectViewSet and sharing: see projects.py.


# --------------------------------------------------------------------------- #
# Local training
# --------------------------------------------------------------------------- #


class Conflict(APIException):
    status_code = status.HTTP_409_CONFLICT
    default_detail = "The request conflicts with the current state."
    default_code = "conflict"


class BinaryRenderer(renderers.BaseRenderer):
    """Lets clients ask for ``application/octet-stream`` (errors are still JSON)."""

    media_type = "application/octet-stream"
    format = "bin"
    charset = None
    render_style = "binary"

    def render(self, data, accepted_media_type=None, renderer_context=None):
        if isinstance(data, bytes):
            return data
        return json.dumps(data).encode()


class PngRenderer(BinaryRenderer):
    """Lets clients ask for ``image/png`` (errors are still JSON)."""

    media_type = "image/png"
    format = "png"


def _disabled_response() -> Response | None:
    if not settings.TRAINING_ENABLED:
        return Response(
            {"detail": training.DISABLED_REASON}, status=status.HTTP_503_SERVICE_UNAVAILABLE
        )
    return None


@api_view(["GET"])
def training_info(request: Request) -> Response:
    """Whether training is possible on this server: PyTorch version, devices, datasets,
    and with a training worker the state of the queue (``queue``)."""
    return Response(catalog.translate(training.capabilities(request.user)))


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def training_check(request: Request) -> Response:
    """Check a network against a dataset before training: ``{"graph", "dataset",
    "config"?, "tuning"?}``. With ``config`` (the training settings), the checks that depend
    on them are made too (e.g. Max. samples against the row limit of classical models).

    The answer also has the estimated CPU time of the run (``estimate``) and whether the
    budgets allow it (``budget``, see budgets.estimate_data). Checks are never counted."""
    if (response := _disabled_response()) is not None:
        return response
    data = request.data if isinstance(request.data, dict) else {}
    graph = data.get("graph")
    try:
        training.validate_graph(graph)
        dataset = training.resolve_dataset(request.user, data.get("dataset"))
        config = training.parse_config(data.get("config")) if "config" in data else None
        search = training.parse_tuning(data.get("tuning"), graph)
    except training.TrainingInputError as exc:
        return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
    result = training.check(graph, dataset, config, search)
    cost = training.budget_check(Actor.of(request), graph, dataset, config, result, search)
    return Response({**result.to_dict(), **cost})


class EnsembleView(APIView):
    """``POST /api/training/ensembles/``: combine finished runs into an ensemble (see
    ensembles.py). Counts against the rate limit of starting trainings."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = "training"

    def get_throttles(self):
        return [*super().get_throttles(), ScopedRateThrottle()]

    def post(self, request: Request) -> Response:
        """``{"members": [run ids], "method"?: "average" | "stacking", "weights"?: [one
        number per member], "name"?, "project"?}``. The ensemble is a run: it measures its
        members like a training (queued with a training worker) and is then read, predicted
        with and deleted like any run."""
        if (response := _disabled_response()) is not None:
            return response
        data = request.data if isinstance(request.data, dict) else {}
        try:
            run = ensembles.create_ensemble(
                request.user,
                data.get("name"),
                data.get("members"),
                data.get("method"),
                data.get("weights"),
                data.get("project"),
                actor=Actor.of(request),
            )
        except BudgetError as exc:
            return Response(exc.body(), status=exc.status_code)
        except training.TrainingUnavailable as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except training.TrainingInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except training.TrainingBusy as exc:
            return Response(exc.body(), status=status.HTTP_409_CONFLICT)
        body = RunDetailSerializer(run, context={"request": request}).data
        return Response(
            {**body, "budget_warning": run.budget_warning}, status=status.HTTP_201_CREATED
        )


class DatasetViewSet(
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Uploaded training data: a CSV file, a ZIP file with one folder of images per class,
    or a ZIP file with images and their masks (``images/`` and ``masks/``) for segmentation.
    The form field ``kind`` ("images" or "segmentation") says what a ZIP file holds; without
    it the folders decide."""

    serializer_class = DatasetSerializer
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser]
    throttle_scope = "uploads"

    def get_queryset(self):
        # Your own datasets and the ones shared in your projects; only your own can be
        # deleted.
        user = self.request.user
        datasets = (
            Dataset.objects.filter(owner=user)
            if self.action == "destroy"
            else shared_data.visible_datasets(user)
        )
        return datasets.select_related("prepared_from", "owner")

    def get_throttles(self):
        throttles = super().get_throttles()
        if self.action == "create":
            throttles.append(ScopedRateThrottle())
        return throttles

    def get_object(self) -> Dataset:
        dataset = super().get_object()
        if self.action == "retrieve":
            touch(dataset)
        return dataset

    def create(self, request: Request, *args, **kwargs) -> Response:
        if (response := _disabled_response()) is not None:
            return response
        limit = training.max_upload_bytes()
        too_large = Response(
            {
                "detail": "The file is too large. Uploads are limited to "
                f"{settings.TRAINING_MAX_UPLOAD_MB} MB.",
                # A limit of this server, the same for every plan.
                "code": "upload_too_large",
                "limit": {"kind": "upload_size", "limit": limit, "unit": "bytes"},
            },
            status=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
        )
        # Reject before the body is read (allowing a little room for the form fields).
        try:
            length = int(request.META.get("CONTENT_LENGTH") or 0)
        except ValueError:
            length = 0
        if length > limit + 64 * 1024:
            return too_large
        upload = request.FILES.get("file")
        if upload is None:
            return Response(
                {"detail": "Choose a file to upload."}, status=status.HTTP_400_BAD_REQUEST
            )
        if upload.size is not None and upload.size > limit:
            return too_large
        name = request.data.get("name")
        kind = request.data.get("kind")
        try:
            dataset = training.save_upload(
                request.user,
                upload,
                name if isinstance(name, str) else None,
                kind if isinstance(kind, str) else None,
            )
        except DatasetError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except BudgetError as exc:
            return Response(exc.body(), status=exc.status_code)
        return Response(
            DatasetSerializer(dataset, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )

    def perform_destroy(self, instance: Dataset) -> None:
        try:
            training.delete_dataset(instance)
        except training.DatasetInUse as exc:
            raise Conflict(str(exc)) from None


class TrainingRunViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    """Training runs of the logged-in user and of their shared projects (``?project=<id>``).
    Training happens in a separate process."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = "training"

    def get_queryset(self):
        runs = shared_data.visible_runs(self.request.user).select_related(
            "owner", "api_token", "connection__client", "worker"
        )
        project = self.request.query_params.get("project")
        if project is not None and project.isdigit():
            runs = runs.filter(project_id=int(project))
        return runs

    def get_serializer_class(self):
        return RunSummarySerializer if self.action == "list" else RunDetailSerializer

    def get_throttles(self):
        throttles = super().get_throttles()
        if self.action == "create":
            throttles.append(ScopedRateThrottle())
        return throttles

    def get_object(self) -> TrainingRun:
        run = super().get_object()
        touch(run)
        return training.sync_run(run)

    def list(self, request: Request, *args, **kwargs) -> Response:
        training.sync_runs(self.get_queryset().filter(status__in=ACTIVE_STATUSES))
        return super().list(request, *args, **kwargs)

    # The experiment tracker (experiments.py) --------------------------------

    @action(detail=False, methods=["get"])
    def table(self, request: Request) -> Response:
        """The runs table: every visible run with its settings and headline numbers,
        filtered, sorted and paged (see experiments.table for the parameters)."""
        try:
            return Response(experiments.table(request.user, request.query_params))
        except experiments.ExperimentInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=["get"])
    def curves(self, request: Request) -> Response:
        """``?ids=<id>,<id>``: the curves of up to 10 runs, for one chart."""
        ids = [i for i in (request.query_params.get("ids") or "").split(",") if i.strip()]
        try:
            return Response(experiments.curves(request.user, ids))
        except experiments.ExperimentInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=["get", "put"])
    def preferences(self, request: Request) -> Response:
        """The columns of the runs table the user chose, kept on the account."""
        if request.method == "GET":
            return Response(experiments.get_preferences(request.user))
        try:
            return Response(experiments.set_preferences(request.user, request.data))
        except experiments.ExperimentInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=["patch"])
    def annotations(self, request: Request, pk=None) -> Response:
        """``{tags?, note?, starred?}``: who started the run and the owner and editors of
        its network; 403 for viewers."""
        run = self.get_object()
        if not experiments.can_annotate(request.user, run):
            raise PermissionDenied(
                gettext("Only who started the run and the editors of its network can change this.")
            )
        try:
            run = experiments.annotate(request.user, run, request.data)
        except experiments.ExperimentInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(experiments.annotations(run))

    def create(self, request: Request) -> Response:
        """Start a training: ``{"name", "graph", "dataset", "config", "tuning"?, "project"?}``.

        With ``project`` (a project you own or edit), the run belongs to that project too.
        With a training worker the run is ``queued`` at first (``queue`` says where); 409
        then means that the account has as many trainings waiting as it may. Without one,
        409 means that the server is busy with another training."""
        data = request.data if isinstance(request.data, dict) else {}
        # An API token whose approval rule covers this training cannot start it here.
        approvals.refuse_rest_training(request, data)
        try:
            run = training.start_run(
                request.user,
                data.get("name"),
                data.get("graph"),
                data.get("dataset"),
                data.get("config"),
                data.get("tuning"),
                data.get("project"),
                actor=Actor.of(request),
            )
        except BudgetError as exc:
            return Response(exc.body(), status=exc.status_code)
        except training.TrainingUnavailable as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except training.TrainingInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except training.IncompatibleNetwork as exc:
            result = exc.compatibility
            return Response(
                {"detail": str(exc), "errors": result.errors, "warnings": result.warnings},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except training.TrainingBusy as exc:
            return Response(exc.body(), status=status.HTTP_409_CONFLICT)
        body = {**RunDetailSerializer(run).data, "budget_warning": run.budget_warning}
        return Response(body, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance: TrainingRun) -> None:
        if not shared_data.can_delete_run(self.request.user, instance):
            raise PermissionDenied("Only who started it and the project's owner can delete it.")
        try:
            training.delete_run(instance, self.request.user)
        except training.RunInUse as exc:
            raise Conflict(str(exc)) from None

    @action(detail=True, methods=["post"])
    def stop(self, request: Request, pk=None) -> Response:
        """Stop after the current batch; the weights trained so far are kept. A run that
        still waits in the queue is cancelled (it ends as stopped, without using compute)."""
        run = self.get_object()
        if not shared_data.can_stop_run(request.user, run):
            raise PermissionDenied("Only who started it and the project's editors can stop it.")
        run = training.stop_run(run)
        return Response(RunDetailSerializer(run, context={"request": request}).data)

    @action(detail=True, methods=["post"], throttle_scope="predict")
    def predict(self, request: Request, pk=None) -> Response:
        """Run the trained network on a few inputs: ``{"inputs", "input_scale"?, "top_k"?,
        "input_format"?}`` (see brickdnn.training.inference; "raw": rows of the source table
        of a data preparation, see raw_predictions.py). Image networks also take ``{"image"}``
        instead of ``inputs``: an image file (PNG, JPEG …) as base64 text, or a list of them.
        A segmentation answers with a class map per image; ``mask`` ("png", "rle" or "none")
        says how it is returned. An ensemble also returns what each member predicts with
        ``"members": true``. Everyone who can see the run may."""
        run = self.get_object()
        data = request.data if isinstance(request.data, dict) else {}
        try:
            prediction = training.prepare_prediction(
                run,
                data.get("inputs"),
                data.get("input_scale"),
                data.get("top_k"),
                data.get("image"),
                data.get("mask"),
                input_format=data.get("input_format"),
                members=data.get("members", False),
            )
        except training.TrainingUnavailable as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except training.TrainingInputError as exc:
            body = {"detail": str(exc), "inputs": training.describe_inputs(run)}
            if isinstance(exc, raw_predictions.RawRowsError):
                body["errors"] = exc.errors  # every row and column with a problem
            return Response(body, status=status.HTTP_400_BAD_REQUEST)
        except training.PredictionUnavailable as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        # Only requests that start a process count against the rate limit.
        throttle = ScopedRateThrottle()
        if not throttle.allow_request(request, self):
            self.throttled(request, throttle.wait())
        try:
            return Response(training.run_prediction(prediction, Actor.of(request)))
        except BudgetError as exc:
            return Response(exc.body(), status=exc.status_code)
        except training.TrainingBusy as exc:
            return Response(
                exc.body(),
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
                headers={"Retry-After": "5"},
            )
        except training.PredictionFailed as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_500_INTERNAL_SERVER_ERROR)

    @action(detail=True, methods=["post"], url_path="decision-threshold")
    def decision_threshold(self, request: Request, pk=None) -> Response:
        """Binary classification: the threshold its predictions use, ``{"threshold": 0.3}``
        (0 to 1; the second class when its probability is at least this). Only who
        started the run may; 400 for other runs and values."""
        run = self.get_object()
        if run.owner_id != request.user.pk:
            raise PermissionDenied("Only who started this run can change its decision threshold.")
        data = request.data if isinstance(request.data, dict) else {}
        try:
            run = training.set_decision_threshold(run, data.get("threshold"))
        except training.TrainingInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"id": str(run.pk), "decision_threshold": run.decision_threshold})

    @action(detail=True, methods=["patch"])
    def ensemble(self, request: Request, pk=None) -> Response:
        """An ensemble's weights for the weighted average, ``{"weights": [one number per
        member]}`` (scaled to add up to 1): measured again on the members' saved
        predictions. Only who created the ensemble may; 400 for other runs, stacking and
        unfinished ensembles. (The decision threshold: ``decision-threshold``.)"""
        run = self.get_object()
        if run.owner_id != request.user.pk:
            raise PermissionDenied("Only who created this ensemble can change its weights.")
        data = request.data if isinstance(request.data, dict) else {}
        try:
            run = ensembles.set_weights(run, data.get("weights"))
        except training.TrainingInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(RunDetailSerializer(run, context={"request": request}).data)

    @action(detail=True, methods=["get"], url_path="predict-form")
    def predict_form(self, request: Request, pk=None) -> Response:
        """What the prediction panel needs: the input columns (prepared or raw) with example
        rows, or the image size; why the run cannot predict otherwise."""
        run = self.get_object()
        return Response(raw_predictions.prediction_form(run, Actor.of(request)))

    @action(detail=True, methods=["get"])
    def previews(self, request: Request, pk=None) -> Response:
        """Segmentation runs: what the kept weights predict for a few validation images
        (image, mask, prediction and the prediction over the image, each a small PNG as a
        data URL; ``?embed=0`` only lists the file names) with the IoU of every sample.
        404 if the run has none. Everyone who can see the run may."""
        run = self.get_object()
        previews = training.previews_of(run, embed=request.query_params.get("embed") != "0")
        if previews is None:
            return Response(
                {"detail": "This run has no preview images."}, status=status.HTTP_404_NOT_FOUND
            )
        return Response(previews)

    def preview_file(self, request: Request, pk=None, name: str = "") -> Response | FileResponse:
        """One preview image of a segmentation run as a PNG file (the names are in
        ``previews``): ``GET /api/training/runs/<id>/previews/<name>``, see urls.py."""
        run = self.get_object()
        path = training.preview_file(run, name)
        if path is None:
            return Response({"detail": "No such preview image."}, status=status.HTTP_404_NOT_FOUND)
        response = FileResponse(path.open("rb"), content_type="image/png")
        response["Cache-Control"] = "private, max-age=3600"
        return response

    @action(
        detail=True,
        methods=["get"],
        renderer_classes=[renderers.JSONRenderer, BinaryRenderer],
        permission_classes=[permissions.AllowAny],  # checked below: login or signed link
    )
    def weights(self, request: Request, pk=None) -> Response | FileResponse:
        """The trained weights (``model.state_dict()``) as a ``.pt`` file; for a classical
        model the fitted scikit-learn pipeline as a ``.joblib`` file; for a hybrid network a
        ``.zip`` file with both parts and the script (training_service.weights_archive).

        Logged in, or with ``?sig=`` from a download link (see downloads.py), which works
        without logging in until it expires.
        """
        signature = request.query_params.get("sig")
        if signature is not None:
            run = downloads.run_for_link(signature, pk)
            touch(run)
        elif not request.user.is_authenticated:
            raise NotAuthenticated()
        else:
            run = self.get_object()
        path = training.weights_path(run)
        if path is None:
            return Response(
                {"detail": "No weights available for this run."},
                status=status.HTTP_404_NOT_FOUND,
            )
        if training.run_family(run) == "hybrid":
            # Two models (the neural layers and the classical one) and the script: a ZIP file.
            response = FileResponse(
                training.weights_archive(run, site_url(request)),
                as_attachment=True,
                filename=training.weights_filename(run),
                content_type="application/zip",
            )
        else:
            response = FileResponse(
                path.open("rb"),
                as_attachment=True,
                filename=training.weights_filename(run),
                content_type="application/octet-stream",
            )
        if signature is not None:
            response["Cache-Control"] = "private, no-store"
            response["Referrer-Policy"] = "no-referrer"
        return response


class ApiRoot(APIView):
    def get(self, request: Request) -> Response:
        base = request.build_absolute_uri("/api/")
        return Response(
            {
                "name": "Brick DNN API",
                "version": brickdnn.__version__,
                "endpoints": {
                    "layers": f"{base}layers/",
                    "examples": f"{base}examples/",
                    "analyze": f"{base}analyze/",
                    "generate": f"{base}generate/",
                    "register": f"{base}auth/register/",
                    "login": f"{base}auth/token/",
                    "api_tokens": f"{base}auth/api-tokens/",
                    "account": f"{base}auth/account/",
                    "usage": f"{base}account/usage/",
                    "agent_activity": f"{base}agent-activity/",
                    "legal": f"{base}legal/",
                    "mcp": f"{base}mcp/",
                    "projects": f"{base}projects/",
                    "training": f"{base}training/",
                    "training_check": f"{base}training/check/",
                    "training_datasets": f"{base}training/datasets/",
                    "training_runs": f"{base}training/runs/",
                    "training_ensembles": f"{base}training/ensembles/",
                    "data": f"{base}data/",
                    "data_steps": f"{base}data/steps/",
                    "data_sources": f"{base}data/sources/",
                    "data_preps": f"{base}data/preps/",
                },
            }
        )
