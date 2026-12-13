"""API of labeling (``/api/labeling/``, see labeling.py and docs/api.md).

Every endpoint needs a login and only finds the label sets of the logged-in account: a label
set of someone else answers 404, like one that does not exist. API tokens (scripts, AI
assistants) may read and propose labels, never confirm them: confirming is for people in the
app, or for an assistant whose request its owner approved (MCP tool confirm_labels).
"""

from __future__ import annotations

from django.db.models import RestrictedError
from django.http import Http404
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from . import labeling
from .api_tokens import uses_api_token
from .models import DataPrep, LabelSet
from .views import Conflict

AGENT_WRITE = (
    "API tokens can only propose labels (POST …/propose/ or the MCP tool propose_labels); "
    "people confirm them in the app."
)


def _bad(exc: Exception) -> Response:
    return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)


class LabelSetViewSet(viewsets.GenericViewSet):
    """Label sets: list, create, read, change, delete; items and labels."""

    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ["get", "post", "put", "patch", "delete", "head", "options"]
    lookup_value_regex = r"\d+"

    def get_queryset(self):
        return labeling.owned(self.request.user).select_related("prep")

    def get_object(self) -> LabelSet:
        try:
            label_set = self.get_queryset().get(pk=int(self.kwargs["pk"]))
        except (LabelSet.DoesNotExist, ValueError, TypeError):
            raise Http404(labeling.NOT_FOUND) from None
        labeling.touch(label_set)
        return label_set

    def get_throttles(self):
        if self.action in ("create", "files"):
            self.throttle_scope = "uploads"
            return [*super().get_throttles(), ScopedRateThrottle()]
        return super().get_throttles()

    def _people_only(self, request: Request) -> None:
        if uses_api_token(request):
            raise PermissionDenied(AGENT_WRITE)

    # ------------------------------------------------------------------ sets

    def list(self, request: Request) -> Response:
        sets = self.get_queryset().order_by("-updated_at", "-id")
        prep = request.query_params.get("prep")
        if prep and prep.isdigit():
            sets = sets.filter(prep_id=int(prep))
        return Response([labeling.set_data(s) for s in sets])

    def create(self, request: Request) -> Response:
        """JSON ``{"prep_id", "name"?, "key_column"?, "target"?, "task"?}``: the rows of a
        table."""
        body = request.data if isinstance(request.data, dict) else {}
        prep_id = body.get("prep_id")
        prep = (
            DataPrep.objects.filter(pk=prep_id, owner=request.user).first()
            if (isinstance(prep_id, int) and not isinstance(prep_id, bool))
            else None
        )
        if prep is None:
            raise Http404("This data preparation does not exist (any more).")
        try:
            label_set = labeling.create_table_set(request.user, prep, body)
        except labeling.LabelingError as exc:
            return _bad(exc)
        return Response(labeling.set_data(label_set), status=status.HTTP_201_CREATED)

    def retrieve(self, request: Request, pk=None) -> Response:
        return Response(labeling.set_data(self.get_object()))

    def partial_update(self, request: Request, pk=None) -> Response:
        label_set = self.get_object()
        body = request.data if isinstance(request.data, dict) else {}
        if "classes" in body or "merge" in body:
            self._people_only(request)
        try:
            label_set = labeling.update_set(label_set, body)
        except labeling.LabelingError as exc:
            return _bad(exc)
        return Response(labeling.set_data(label_set))

    def destroy(self, request: Request, pk=None) -> Response:
        label_set = self.get_object()
        reason = labeling.in_use_message(label_set)
        if reason:
            raise Conflict(reason)
        try:
            label_set.delete()  # the files go with a post_delete signal
        except RestrictedError:
            raise Conflict(labeling.in_use_message(label_set) or "It is in use.") from None
        return Response(status=status.HTTP_204_NO_CONTENT)

    # ------------------------------------------------------------------ items and labels

    @action(detail=True, methods=["get"])
    def items(self, request: Request, pk=None) -> Response:
        """``?state=&order=&class=&cursor=&limit=``: a page of items with their labels."""
        label_set = self.get_object()
        try:
            page = labeling.list_items(label_set, request.query_params)
        except labeling.LabelingError as exc:
            return _bad(exc)
        return Response(
            {
                "items": page.items,
                "total": page.total,
                "next_cursor": page.next_cursor,
                "counts": labeling.counts(label_set),
                "version": label_set.version,
            }
        )

    @action(detail=True, methods=["put"])
    def labels(self, request: Request, pk=None) -> Response:
        """``{"labels": [{"item", "action", "value"?}]}``: set, confirm, skip, clear or
        restore up to 500 labels (people only)."""
        self._people_only(request)
        label_set = self.get_object()
        body = request.data if isinstance(request.data, dict) else {}
        try:
            result = labeling.write_labels(
                label_set, body.get("labels"), labeling.Who(request.user)
            )
        except labeling.LabelingError as exc:
            return _bad(exc)
        return Response(result)
