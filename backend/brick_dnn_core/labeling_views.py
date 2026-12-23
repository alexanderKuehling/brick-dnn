"""API of labeling (``/api/labeling/``, see labeling.py and docs/api.md).

Every endpoint needs a login and only finds the label sets of the logged-in account: a label
set of someone else answers 404, like one that does not exist. API tokens (scripts, AI
assistants) may read and propose labels, never confirm them: confirming is for people in the
app, or for an assistant whose request its owner approved (MCP tool confirm_labels).
"""

from __future__ import annotations

from django.db.models import RestrictedError
from django.http import FileResponse, Http404, HttpResponse
from django.utils.translation import gettext, gettext_lazy
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import (
    action,
    api_view,
    permission_classes,
    throttle_classes,
)
from rest_framework.exceptions import PermissionDenied
from rest_framework.parsers import MultiPartParser
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from . import labeling
from .api_tokens import uses_api_token
from .data_views import IgnoreFormatParam
from .models import DataPrep, LabelSet
from .parsers import SafeJSONParser
from .views import Conflict

AGENT_WRITE = gettext_lazy(
    "API tokens can only propose labels (POST …/propose/ or the MCP tool propose_labels); "
    "people confirm them in the app."
)


def _bad(exc: Exception) -> Response:
    return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)


def _refuse_rest_compute(request: Request, minutes: float, what: str) -> None:
    """Suggestions and other jobs with an API token over REST: refused above the token's
    approval limit for trainings (the REST API cannot ask; MCP's suggest_labels asks)."""
    from .approvals import REST_HINT, _minutes, rule_of
    from .models import ApiToken

    token = getattr(request, "auth", None)
    if not isinstance(token, ApiToken):
        return
    limit = rule_of(token).training_cpu_minutes
    if limit is None or minutes <= limit:
        return
    raise PermissionDenied(
        f"{what} needs the user's approval with this API token: the estimated CPU time "
        f"({_minutes(minutes)}) is above the {_minutes(limit)} that may be used without "
        f"approval. {REST_HINT}"
    )


class LabelSetViewSet(viewsets.GenericViewSet):
    """Label sets: list, create, read, change, delete; items and labels."""

    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [SafeJSONParser, MultiPartParser]
    http_method_names = ["get", "post", "put", "patch", "delete", "head", "options"]
    lookup_value_regex = r"\d+"

    # Labeling together (labeling_team.py): what members of a project the set is shared in may
    # do. Everything else is the owner's; viewers only look.
    OWNER_ACTIONS = frozenset(
        {"partial_update", "destroy", "files", "export", "suggest", "jobs", "share", "assign"}
    )
    EDIT_ACTIONS = frozenset({"labels", "click_mask", "accept", "import_labels", "review"})

    def get_queryset(self):
        from . import labeling_team

        return labeling_team.visible(self.request.user).select_related("prep")

    def get_object(self) -> LabelSet:
        from . import labeling_team

        try:
            label_set = self.get_queryset().get(pk=int(self.kwargs["pk"]))
        except (LabelSet.DoesNotExist, ValueError, TypeError):
            raise Http404(labeling.NOT_FOUND) from None
        need = "view"
        reading = self.request.method in ("GET", "HEAD", "OPTIONS")
        if self.action in self.OWNER_ACTIONS:
            need = "owner"  # also GET suggest: it lists the owner's trainings
        elif self.action in self.EDIT_ACTIONS or (self.action in ("mask", "rules") and not reading):
            need = "edit"
        if need != "view":
            role = labeling_team.role(self.request.user, label_set)
            if need == "owner" and role != "owner":
                raise PermissionDenied(gettext("Only the owner of the label set can do this."))
            if need == "edit" and role not in ("owner", "editor"):
                raise PermissionDenied(
                    gettext("Viewers of a project can look at its labels, not change them.")
                )
        labeling.touch(label_set)
        return label_set

    def _data(self, label_set: LabelSet) -> dict:
        """A label set as the frontend shows it, with what the user may do with it."""
        from . import labeling_team

        data = labeling.set_data(label_set)
        data["role"] = labeling_team.role(self.request.user, label_set)
        data["owner"] = label_set.owner.get_username()
        data["shared_in"] = labeling_team.shared_in(self.request.user, label_set)
        return data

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
        run_id = request.query_params.get("run")
        if run_id:
            sets = labeling.sets_of_run(request.user, run_id, sets)
        return Response([self._data(s) for s in sets.select_related("owner")])

    def create(self, request: Request) -> Response:
        """JSON ``{"prep_id", "name"?, "key_column"?, "target"?, "task"?}``: the rows of a
        table; JSON ``{"dataset_id", "name"?}``: a dataset of class folders; multipart
        ``file`` (a ZIP of images), ``name``, ``kind`` (images|segmentation): images."""
        from . import labeling_images

        if request.content_type.startswith("multipart/"):
            return labeling_images.create_from_upload(request)
        body = request.data if isinstance(request.data, dict) else {}
        if body.get("dataset_id") is not None:
            return labeling_images.create_from_dataset(request, body)
        if body.get("practice") is True:
            from .labeling_exchange import create_practice_set

            try:
                name = labeling.clean_name(body.get("name"), default="Practice: shapes")
            except labeling.LabelingError as exc:
                return _bad(exc)
            from .labeling_exchange import ExchangeError

            try:
                label_set = create_practice_set(request.user, name)
            except ExchangeError as exc:
                return _bad(exc)
            return Response(labeling.set_data(label_set), status=status.HTTP_201_CREATED)
        prep_id = body.get("prep_id")
        prep = (
            DataPrep.objects.filter(pk=prep_id, owner=request.user).first()
            if (isinstance(prep_id, int) and not isinstance(prep_id, bool))
            else None
        )
        if prep is None:
            raise Http404(gettext("This data preparation does not exist (any more)."))
        try:
            label_set = labeling.create_table_set(request.user, prep, body)
        except labeling.LabelingError as exc:
            return _bad(exc)
        return Response(labeling.set_data(label_set), status=status.HTTP_201_CREATED)

    def retrieve(self, request: Request, pk=None) -> Response:
        return Response(self._data(self.get_object()))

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
            page = labeling.list_items(label_set, request.query_params, request.user)
        except labeling.LabelingError as exc:
            return _bad(exc)
        if label_set.kind != "table":
            from . import labeling_images

            labeling_images.sign_page(request, label_set, page.items)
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

    @action(detail=True, methods=["post"], parser_classes=[MultiPartParser])
    def files(self, request: Request, pk=None) -> Response:
        """More images: a ZIP file or image files (``file``, repeated)."""
        from . import labeling_images

        self._people_only(request)
        return labeling_images.add_files(request, self.get_object())

    @action(detail=True, methods=["post"])
    def export(self, request: Request, pk=None) -> Response:
        """A training dataset of the labeled images: ``{"include_suggestions"?,
        "min_confidence"?}``. Unchanged labels give the dataset made before (``reused``)."""
        from . import labeling_images
        from .serializers import DatasetSerializer

        label_set = self.get_object()
        if label_set.kind == "table":
            return _bad(
                labeling.LabelingError(
                    gettext("Rows of a table reach training through their preparation.")
                )
            )
        body = request.data if isinstance(request.data, dict) else {}
        try:
            if label_set.kind == "segmentation":
                from . import labeling_masks

                dataset, reused = labeling_masks.export_dataset(label_set, request.user)
            else:
                dataset, reused = labeling_images.export_dataset(label_set, body, request.user)
        except (labeling_images.ImageError, ValueError) as exc:
            return _bad(exc)
        answer = DatasetSerializer(dataset, context={"request": request}).data
        return Response(
            {**answer, "reused": reused},
            status=status.HTTP_200_OK if reused else status.HTTP_201_CREATED,
        )

    @action(detail=True, methods=["get", "put"])
    def mask(self, request: Request, pk=None) -> Response:
        """The mask of one image as class ids (one byte per pixel, row by row, base64; 255
        open). GET ``?item=``: ``{width, height, data}`` (``data`` null without a mask). PUT
        ``{item, width, height, data}``: the mask painted in the editor, confirmed (people
        only)."""
        import base64
        import binascii

        import numpy as np

        from . import labeling_masks

        label_set = self.get_object()
        if label_set.kind != "segmentation":
            return _bad(labeling.LabelingError(gettext("Only label sets of masks have masks.")))
        body = request.data if isinstance(request.data, dict) else {}
        item = request.query_params.get("item") if request.method == "GET" else body.get("item")
        if not isinstance(item, str) or item not in set(labeling.all_items(label_set)):
            raise Http404(gettext("This image is not in the label set."))
        width, height = labeling_masks.image_size(label_set, item)
        if request.method == "GET":
            pixels = labeling_masks.read_mask(label_set, item)
            data = base64.b64encode(pixels.tobytes()).decode() if pixels is not None else None
            return Response({"width": width, "height": height, "data": data})
        self._people_only(request)
        if body.get("width") != width or body.get("height") != height:
            return _bad(
                labeling.LabelingError(
                    gettext("The image is %(width)s × %(height)s pixels.")
                    % {"width": width, "height": height}
                )
            )
        try:
            raw = base64.b64decode(str(body.get("data") or ""), validate=True)
        except (binascii.Error, ValueError):
            return _bad(labeling.LabelingError(gettext("data must be the pixels in base64.")))
        if len(raw) != width * height:
            return _bad(labeling.LabelingError(gettext("data must hold one byte per pixel.")))
        pixels = np.frombuffer(raw, dtype=np.uint8).reshape(height, width)
        try:
            labeling_masks.write_mask(
                label_set, item, pixels, state="confirmed", source="human", user=request.user
            )
        except labeling_masks.MaskError as exc:
            return _bad(exc)
        label = labeling.Label.objects.filter(label_set=label_set, item=item).first()
        return Response({"label": labeling.label_data(label), "counts": labeling.counts(label_set)})

    @action(detail=True, methods=["post"], url_path="click-mask")
    def click_mask(self, request: Request, pk=None) -> Response:
        """``{item, points: [{x, y, positive}]}``: the region a few clicks mean (phase E), as
        ``{width, height, data}`` (one byte per pixel, 1 inside; base64). Nothing is saved: the
        editor paints the region with the chosen class."""
        import base64

        from . import labeling_masks

        label_set = self.get_object()
        if label_set.kind != "segmentation":
            return _bad(labeling.LabelingError(gettext("Only label sets of masks have masks.")))
        body = request.data if isinstance(request.data, dict) else {}
        item = body.get("item")
        if not isinstance(item, str) or item not in set(labeling.all_items(label_set)):
            raise Http404(gettext("This image is not in the label set."))
        try:
            region = labeling_masks.click_region(label_set, item, body.get("points"))
        except labeling_masks.MaskError as exc:
            return _bad(exc)
        height, width = region.shape
        data = base64.b64encode(region.astype("uint8").tobytes()).decode()
        return Response({"width": width, "height": height, "data": data})

    @action(detail=True, methods=["get", "post"])
    def suggest(self, request: Request, pk=None) -> Response:
        """GET: the trainings that can suggest, the estimate and the latest jobs. POST
        ``{"run_id", "limit"?}``: queue suggestions of that training."""
        from . import labeling_jobs
        from .budgets import Actor

        label_set = self.get_object()
        if request.method == "GET":
            return Response(
                {
                    "runs": labeling_jobs.candidates(label_set),
                    "estimate": labeling_jobs.estimate(label_set, user=request.user),
                    "jobs": labeling_jobs.jobs_of(label_set),
                }
            )
        body = request.data if isinstance(request.data, dict) else {}
        from .models import TrainingRun

        try:
            run = TrainingRun.objects.filter(pk=body.get("run_id"), owner=request.user).first()
        except Exception:
            run = None
        if run is None:
            raise Http404(gettext("This training does not exist (any more)."))
        limit = body.get("limit") if isinstance(body.get("limit"), int) else None
        _refuse_rest_compute(
            request,
            labeling_jobs.estimate(label_set, limit, request.user)["cpu_minutes"],
            "Getting suggestions",
        )
        try:
            job = labeling_jobs.start(label_set, run, Actor.of(request), limit=body.get("limit"))
        except labeling_jobs.SuggestError as exc:
            return _bad(exc)
        return Response(labeling_jobs.job_data(job), status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=["post"])
    def jobs(self, request: Request, pk=None) -> Response:
        """``{"kind": "groups", "count"?, "run_id"?}``: queue work that helps to label
        (labeling concept 4, phase C)."""
        from . import labeling_jobs
        from .budgets import Actor

        label_set = self.get_object()
        body = request.data if isinstance(request.data, dict) else {}
        _refuse_rest_compute(
            request, labeling_jobs.estimate_ml(label_set, body.get("kind"), body), "This job"
        )
        try:
            job = labeling_jobs.start_ml(label_set, body.get("kind"), Actor.of(request), body)
        except labeling_jobs.SuggestError as exc:
            return _bad(exc)
        return Response(labeling_jobs.job_data(job), status=status.HTTP_202_ACCEPTED)

    @action(detail=True, methods=["get", "put"])
    def rules(self, request: Request, pk=None) -> Response:
        """Rules for table rows (L9). GET: the rules and what they would do. PUT ``{"rules",
        "apply"?}``: check and keep them, with ``apply`` also write their suggestions."""
        from . import labeling_rules

        label_set = self.get_object()
        try:
            if request.method == "GET":
                rules = labeling_rules.clean_rules(label_set, label_set.rules or [])
                result = labeling_rules.evaluate(label_set, rules)
                result.pop("suggestions")
                return Response({**result, "saved": rules})
            body = request.data if isinstance(request.data, dict) else {}
            rules = labeling_rules.clean_rules(label_set, body.get("rules"))
            label_set.rules = rules
            label_set.save(update_fields=["rules"])
            if body.get("apply") is True:
                result = labeling_rules.apply(label_set, rules, request.user)
            else:
                result = labeling_rules.evaluate(label_set, rules)
                result.pop("suggestions")
        except labeling_rules.RuleError as exc:
            return _bad(exc)
        return Response({**result, "saved": rules})

    # ------------------------------------------------------------------ together (phase E)

    @action(detail=True, methods=["post"])
    def share(self, request: Request, pk=None) -> Response:
        """``{project_id, shared}``: show the set to a project's members (owner only)."""
        from . import labeling_team

        label_set = self.get_object()
        body = request.data if isinstance(request.data, dict) else {}
        try:
            shared = labeling_team.share(
                request.user, label_set, body.get("project_id"), body.get("shared") is not False
            )
        except labeling_team.TeamError as exc:
            return _bad(exc)
        return Response({"shared_in": shared, **labeling_team.summary(label_set)})

    @action(detail=True, methods=["get"])
    def team(self, request: Request, pk=None) -> Response:
        """Who labels the set, how many items each has and has done, and the agreement."""
        from . import labeling_team

        label_set = self.get_object()
        return Response(
            {
                "shared_in": labeling_team.shared_in(request.user, label_set),
                **labeling_team.summary(label_set),
                "agreement": labeling_team.agreement(label_set),
            }
        )

    @action(detail=True, methods=["post"])
    def assign(self, request: Request, pk=None) -> Response:
        """``{username, count}`` or ``{username, items}``: give open items to a person;
        ``{username: null, items}`` takes them back (owner only)."""
        from . import labeling_team

        label_set = self.get_object()
        body = request.data if isinstance(request.data, dict) else {}
        try:
            result = labeling_team.assign(
                label_set, request.user, body.get("username"), body.get("count"), body.get("items")
            )
        except labeling_team.TeamError as exc:
            return _bad(exc)
        return Response(result)

    @action(detail=True, methods=["post"])
    def review(self, request: Request, pk=None) -> Response:
        """``{item, value}``: a second opinion on a confirmed label (people only)."""
        from . import labeling_team

        self._people_only(request)
        label_set = self.get_object()
        body = request.data if isinstance(request.data, dict) else {}
        try:
            result = labeling_team.review(
                label_set, request.user, body.get("item"), body.get("value")
            )
        except (labeling_team.TeamError, labeling.LabelingError) as exc:
            return _bad(exc)
        return Response(result)

    @action(detail=True, methods=["get"])
    def insights(self, request: Request, pk=None) -> Response:
        """What the newest groups (and the other work of phase C) found."""
        from . import labeling_jobs

        return Response(labeling_jobs.insights(self.get_object()))

    @action(detail=True, methods=["post"])
    def accept(self, request: Request, pk=None) -> Response:
        """Confirm the suggestions at or above ``min_confidence`` (of ``value``, or all);
        ``dry_run``: only count them. People only."""
        self._people_only(request)
        label_set = self.get_object()
        body = request.data if isinstance(request.data, dict) else {}
        try:
            result = labeling.accept_suggestions(
                label_set,
                body.get("min_confidence"),
                body.get("value"),
                request.user,
                dry_run=body.get("dry_run") is True,
            )
        except labeling.LabelingError as exc:
            return _bad(exc)
        return Response(result)

    @action(detail=True, methods=["get"], content_negotiation_class=IgnoreFormatParam)
    def download(self, request: Request, pk=None) -> HttpResponse:
        """``?format=csv`` (every label), ``folders`` (a ZIP of the confirmed images in one
        folder per class), ``label-studio`` (JSON) or ``masks`` (a ZIP of images and masks)."""
        from django.utils.text import slugify

        from . import labeling_exchange

        label_set = self.get_object()
        fmt = request.query_params.get("format", "csv")
        stem = slugify(label_set.name) or "labels"
        try:
            if fmt == "csv":
                response = HttpResponse(
                    labeling_exchange.labels_csv(label_set), content_type="text/csv; charset=utf-8"
                )
                response["Content-Disposition"] = f'attachment; filename="{stem}-labels.csv"'
                return response
            if fmt == "label-studio":
                response = HttpResponse(
                    labeling_exchange.label_studio_json(label_set),
                    content_type="application/json",
                )
                response["Content-Disposition"] = f'attachment; filename="{stem}-label-studio.json"'
                return response
            if fmt == "folders":
                path = labeling_exchange.folders_zip(label_set)
                handle = path.open("rb")  # kept while the labels are unchanged
                return FileResponse(
                    handle,
                    as_attachment=True,
                    filename=f"{stem}-classes.zip",
                    content_type="application/zip",
                )
            if fmt == "masks" and label_set.kind == "segmentation":
                from . import labeling_masks

                path = labeling_masks.masks_zip(label_set)
                handle = path.open("rb")
                return FileResponse(
                    handle,
                    as_attachment=True,
                    filename=f"{stem}-masks.zip",
                    content_type="application/zip",
                )
        except labeling_exchange.ExchangeError as exc:
            return _bad(exc)
        except ValueError as exc:  # labeling_masks.MaskError
            return _bad(exc)
        return _bad(
            labeling.LabelingError(gettext("format must be csv, folders, label-studio or masks."))
        )

    @action(detail=True, methods=["post"], url_path="import", parser_classes=[MultiPartParser])
    def import_labels(self, request: Request, pk=None) -> Response:
        """A CSV file of labels (``file``; ``state`` "suggested" or "confirmed")."""
        from . import labeling_exchange

        label_set = self.get_object()
        upload = request.FILES.get("file")
        if upload is None:
            return _bad(labeling.LabelingError(gettext("Choose a CSV file.")))
        state = request.data.get("state") or "suggested"
        if state == "confirmed":
            self._people_only(request)
        if int(upload.size or 0) > labeling_exchange.MAX_IMPORT_BYTES:
            return _bad(labeling.LabelingError(gettext("The file is too large.")))
        try:
            result = labeling_exchange.import_labels(
                label_set,
                b"".join(upload.chunks()),
                state,
                request.user,
                origin=(upload.name or "import")[:120],
            )
        except (labeling_exchange.ExchangeError, labeling.LabelingError) as exc:
            return _bad(exc)
        return Response(result)


class LabelFilesThrottle(ScopedRateThrottle):
    """Thumbnails come many at a time (a grid of 100), without a login: their own rate."""

    scope = "label_files"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


@api_view(["GET"])
@permission_classes([permissions.AllowAny])  # checked: the signature names user and set
@throttle_classes([LabelFilesThrottle])
def label_set_file(request: Request, pk: int) -> FileResponse:
    """An image, thumbnail or mask behind a signed link (``?item=&size=&sig=``)."""
    from . import labeling_images

    return labeling_images.serve_file(
        int(pk),
        request.query_params.get("item", ""),
        request.query_params.get("size", ""),
        request.query_params.get("sig", ""),
    )


@api_view(["GET"])
@permission_classes([permissions.IsAuthenticated])
def label_job(request: Request, pk: int) -> Response:
    """One job of a label set the user can see (others: 404)."""
    from . import labeling_jobs
    from .labeling_team import visible
    from .models import LabelJob

    job = (
        LabelJob.objects.filter(pk=pk, label_set__in=visible(request.user))
        .select_related("run")
        .first()
    )
    if job is None:
        raise Http404(gettext("This job does not exist."))
    return Response(labeling_jobs.job_data(job))
