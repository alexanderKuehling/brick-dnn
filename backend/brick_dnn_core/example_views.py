"""``/api/examples/…``: the guest demo, read only and for everyone (example_runs.py).

Visitors without an account look at finished example trainings and the example table with its
preparation through these views, in the same shapes as the user's own (``/api/training/runs/``,
``/api/data/preps/``), so the app shows them with the same pages. They do not authenticate:
the answer is the same for everyone, and nothing here depends on who asks.

What they answer is only what :mod:`example_runs` lists. Everything that costs compute or
storage is not offered: no training, predictions, downloads of weights, annotations, exports or
uploads. Explanations come only from the cache the seed fills; the data previews run the saved
preparation (steps and settings in the request are ignored) of a small table.
"""

from __future__ import annotations

from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import FileResponse, Http404
from django.utils.translation import gettext
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle, ScopedRateThrottle

from . import data_service as data
from . import example_runs, experiments
from . import explain_service as explaining
from . import training_service as training
from .data_views import _bad_request, _check_available
from .models import DataPrep, TrainingRun
from .serializers import (
    DataPrepSerializer,
    DataSourceSerializer,
    RunDetailSerializer,
    RunSummarySerializer,
)


def _sign_in(message: str) -> Response:
    """403 with ``code`` "sign_in_required": the app offers to sign in instead."""
    return Response(
        {"detail": message, "code": "sign_in_required"}, status=status.HTTP_403_FORBIDDEN
    )


class ExampleViewSet(viewsets.GenericViewSet):
    """No authentication (the answer is the same for everyone), no writes, rate limited per
    address."""

    authentication_classes: list = []
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AnonRateThrottle]
    http_method_names = ["get", "post", "head", "options"]

    def scoped_throttle(self, scope: str) -> list:
        self.throttle_scope = scope
        return [*super().get_throttles(), ScopedRateThrottle()]


class ExampleRunViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, ExampleViewSet):
    """The finished example runs: ``list``, ``retrieve`` (as RunDetail), the runs ``table``
    and ``curves`` of the experiment tracker, the ``previews`` of a segmentation and its
    explanations (``explain``, only cached ones)."""

    lookup_value_regex = "[0-9a-fA-F-]{36}"

    def get_queryset(self):
        return example_runs.runs()

    def get_serializer_class(self):
        return RunSummarySerializer if self.action == "list" else RunDetailSerializer

    def get_throttles(self):
        if self.action == "explain" and self.request.method == "POST":
            return self.scoped_throttle("predict")
        return super().get_throttles()

    def get_object(self) -> TrainingRun:
        try:
            return super().get_object()
        except (DjangoValidationError, ValueError):
            raise Http404 from None

    @action(detail=False, methods=["get"])
    def table(self, request: Request) -> Response:
        """The runs table of the examples (see experiments.table for the parameters)."""
        try:
            return Response(experiments.table(None, request.query_params, self.get_queryset()))
        except experiments.ExperimentInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=False, methods=["get"])
    def curves(self, request: Request) -> Response:
        """``?ids=<id>,<id>``: the curves of up to 10 examples, for one chart."""
        ids = [i for i in (request.query_params.get("ids") or "").split(",") if i.strip()]
        try:
            return Response(experiments.curves(None, ids, self.get_queryset()))
        except experiments.ExperimentInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)

    @action(detail=True, methods=["get"])
    def previews(self, request: Request, pk=None) -> Response:
        """A segmentation example: what it predicts for a few validation images."""
        run = self.get_object()
        previews = training.previews_of(run, embed=request.query_params.get("embed") != "0")
        if previews is None:
            return Response(
                {"detail": "This run has no preview images."}, status=status.HTTP_404_NOT_FOUND
            )
        return Response(previews)

    def preview_file(self, request: Request, pk=None, name: str = "") -> Response | FileResponse:
        """One preview image as a PNG file (see urls.py)."""
        run = self.get_object()
        path = training.preview_file(run, name)
        if path is None:
            return Response({"detail": "No such preview image."}, status=status.HTTP_404_NOT_FOUND)
        response = FileResponse(path.open("rb"), content_type="image/png")
        response["Cache-Control"] = "public, max-age=3600"
        return response

    @action(detail=True, methods=["get", "post"])
    def explain(self, request: Request, pk=None) -> Response:
        """GET: which explanations work for the example. POST: one of them (same body as
        ``/api/training/runs/<id>/explain/``), if it was computed before (by the seed or by
        nobody else: only the examples account computes them); otherwise 403 with ``code``
        "sign_in_required"."""
        run = self.get_object()
        if request.method == "GET":
            return Response(explaining.available(run))
        try:
            explanation = explaining.prepare(run, request.data)
        except training.TrainingUnavailable as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        except training.TrainingInputError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except training.PredictionUnavailable as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_409_CONFLICT)
        if explaining.needs_process(explanation):
            return _sign_in(
                gettext(
                    "This explanation of the example has not been computed. Sign in to "
                    "explain your own trainings."
                )
            )
        cached = explaining.cached_answer(explanation)
        if cached is None:  # removed in the meantime
            raise Http404
        return Response(cached)


class ExamplePrepViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, ExampleViewSet):
    """The example preparations, read only (``role`` "viewer"), and the analysis of their
    saved steps: ``preview``, ``rows`` and ``similar`` take the same body as for a
    preparation of one's own, without ``steps`` and ``settings``."""

    serializer_class = DataPrepSerializer

    def initial(self, request: Request, *args, **kwargs) -> None:
        super().initial(request, *args, **kwargs)
        _check_available()

    def get_queryset(self):
        return example_runs.preps()

    def get_throttles(self):
        if self.action in ("preview", "rows", "similar"):
            return self.scoped_throttle("data")
        return super().get_throttles()

    def list(self, request: Request, *args, **kwargs) -> Response:
        return Response([_prep_data(prep) for prep in self.get_queryset()])

    def retrieve(self, request: Request, *args, **kwargs) -> Response:
        return Response(_prep_data(self.get_object()))

    @staticmethod
    def _saved(body) -> dict:
        """The request without unsaved steps or settings: only the saved preparation runs (as
        its owner's, the example account)."""
        body = body if isinstance(body, dict) else {}
        return {key: value for key, value in body.items() if key not in ("steps", "settings")}

    @action(detail=True, methods=["post"])
    def preview(self, request: Request, pk=None) -> Response:
        try:
            prep = self.get_object()
            return Response(data.preview(prep, self._saved(request.data), user=prep.owner))
        except data.DataInputError as exc:
            return _bad_request(exc)

    @action(detail=True, methods=["post"])
    def rows(self, request: Request, pk=None) -> Response:
        try:
            prep = self.get_object()
            return Response(data.row_analysis(prep, self._saved(request.data), user=prep.owner))
        except data.DataInputError as exc:
            return _bad_request(exc)

    @action(detail=True, methods=["post"])
    def similar(self, request: Request, pk=None) -> Response:
        try:
            prep = self.get_object()
            return Response(data.similar_rows(prep, self._saved(request.data), user=prep.owner))
        except data.DataInputError as exc:
            return _bad_request(exc)


def _prep_data(prep: DataPrep) -> dict:
    """A preparation as for a viewer it was shared with, marked as an example."""
    answer = DataPrepSerializer(prep).data
    answer.update({"owner": "", "role": "viewer", "shared_in": [], "example": True})
    return answer


class ExampleSourceViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, ExampleViewSet):
    """The tables of the example preparations (name, columns, rows), read only."""

    serializer_class = DataSourceSerializer

    def initial(self, request: Request, *args, **kwargs) -> None:
        super().initial(request, *args, **kwargs)
        _check_available()

    def get_queryset(self):
        return example_runs.sources()
