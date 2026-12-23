"""MCP tools for labeling (labeling concept 6.6, docs/mcp.md "Labeling").

An assistant proposes, a person confirms: ``propose_labels`` writes suggestions (source
"agent") and never touches a confirmed label; ``confirm_labels`` always waits for the user's
approval (category "labeling", approvals.py), whatever the token's rule says. The tools find
the user's own label sets and those shared with the user in a project, with what the user's
role there allows: viewers read, editors propose and confirm, the owner also renames and
merges classes, gets suggestions, makes datasets and deletes. Every call is in the agent
activity, with counts instead of contents.

Data path: ``get_label_items`` sends table rows, and with ``images`` thumbnails, to the
assistant's provider. That is said in the tool's description and on the page API & agents.
"""

from __future__ import annotations

import base64
from typing import Any

from rest_framework.request import Request

from . import labeling
from .models import Label, LabelSet

MAX_PROPOSALS = 500
MAX_ROWS = 50
MAX_IMAGES = 8


def _tool_error(message: str):
    from .mcp import ToolError

    return ToolError(message)


NO_SUCH_SET = "No such label set. list_label_sets lists the user's label sets."


def set_id(value: Any) -> int | None:
    """The id of a label set as the tools and their approval gates read it: one parser for
    both, so that a gate never misses a set that the tool then finds (``"0005"`` and
    ``"5"`` are the same number to both; ids of 18 digits or more are none)."""
    if isinstance(value, str) and value.isascii() and value.isdigit() and len(value) < 18:
        value = int(value)
    if isinstance(value, int) and not isinstance(value, bool) and 0 < value < 2**63:
        return value
    return None


def find_set(request: Request, args: dict[str, Any]) -> LabelSet | None:
    """The label set ``args["id"]`` names among those the user sees (own ones and those
    shared in a project of theirs, labeling_team.py), or None."""
    from .labeling_team import visible

    number = set_id(args.get("id"))
    if number is None:
        return None
    return visible(request.user).filter(pk=number).first()


# What a tool needs: "view" (any member), "edit" (owner or editor), "owner".
NEEDS = {"view": ("owner", "editor", "viewer"), "edit": ("owner", "editor"), "owner": ("owner",)}
ROLE_MESSAGES = {
    "edit": "The user only views this label set (a viewer of its project): it cannot be changed.",
    "owner": "Only the owner of the label set can do this; the user labels it in a shared project.",
}


def role_problem(request: Request, label_set: LabelSet, need: str) -> str | None:
    """Why the user's role on ``label_set`` does not allow ``need``, or None."""
    from .labeling_team import role

    if role(request.user, label_set) in NEEDS[need]:
        return None
    return ROLE_MESSAGES[need]


def _label_set(request: Request, args: dict[str, Any], need: str = "view") -> LabelSet:
    found = find_set(request, args)
    if found is None:
        raise _tool_error(NO_SUCH_SET)
    problem = role_problem(request, found, need)
    if problem:
        raise _tool_error(problem)
    labeling.touch(found)
    return found


def _confirm_need(args: dict[str, Any]) -> str:
    """Confirming is for editors; renaming and merging classes for the owner."""
    return "owner" if args.get("rename") is not None or args.get("merge") is not None else "edit"


def _brief(label_set: LabelSet) -> dict[str, Any]:
    data = labeling.set_data(label_set)
    return {
        key: data[key]
        for key in (
            "id",
            "name",
            "kind",
            "prep",
            "key_column",
            "target",
            "task",
            "classes",
            "n_items",
            "counts",
            "class_counts",
            "suggested_class_counts",
        )
    } | {"guidelines": label_set.guidelines[:4000]}


def list_label_sets(request: Request, args: dict[str, Any]) -> Any:
    from .labeling_team import role, visible

    sets = visible(request.user).select_related("owner").order_by("-updated_at", "-id")[:50]
    return {
        "label_sets": [
            {
                "id": s.pk,
                "name": s.name,
                "kind": s.kind,
                "n_items": s.n_items,
                "counts": labeling.counts(s),
                "role": role(request.user, s),
                "owner": s.owner.get_username(),
            }
            for s in sets
        ]
    }


def get_label_set(request: Request, args: dict[str, Any]) -> Any:
    return _brief(_label_set(request, args))


def get_label_items(request: Request, args: dict[str, Any]) -> Any:
    label_set = _label_set(request, args)
    images = args.get("images") is True and label_set.kind != "table"
    limit = args.get("limit", MAX_IMAGES if images else 20)
    cap = MAX_IMAGES if images else MAX_ROWS
    if isinstance(limit, bool) or not isinstance(limit, int) or not 1 <= limit <= cap:
        raise _tool_error(f"'limit' must be a whole number from 1 to {cap}.")
    query = {
        "state": args.get("state") or "open",
        "order": args.get("order") or "name",
        "cursor": args.get("cursor") or 0,
        "limit": limit,
        "class": args.get("class"),
    }
    try:
        page = labeling.list_items(label_set, query)
    except labeling.LabelingError as exc:
        raise _tool_error(str(exc)) from None
    items = []
    for entry in page.items:
        item = {"item": entry["item"], "state": entry["state"], "label": entry["label"]}
        if "values" in entry:
            item["values"] = entry["values"]
        if images:
            from .labeling_images import THUMBS, set_dir

            thumb = set_dir(label_set) / THUMBS / (entry["item"] + ".jpg")
            if thumb.is_file():
                item["thumbnail_jpeg_base64"] = base64.b64encode(thumb.read_bytes()).decode()
        items.append(item)
    return {
        "items": items,
        "total": page.total,
        "next_cursor": page.next_cursor,
        "classes": [c["name"] for c in label_set.classes],
        "guidelines": label_set.guidelines[:4000],
    }


def _agent_name(request: Request) -> str:
    from .models import ApiToken

    token = request.auth
    if isinstance(token, ApiToken):
        if token.connection_id is not None:
            return token.connection.client.name
        return token.name
    return "assistant"


def propose_labels(request: Request, args: dict[str, Any]) -> Any:
    """Suggestions of the assistant (never over confirmed labels)."""
    from django.db import transaction

    label_set = _label_set(request, args, "edit")
    proposals = args.get("labels")
    if not isinstance(proposals, list) or not proposals:
        raise _tool_error("'labels' must be a list of {item, value, confidence?, note?}.")
    if len(proposals) > MAX_PROPOSALS:
        raise _tool_error(f"At most {MAX_PROPOSALS} labels per call.")
    if label_set.kind == "segmentation":
        raise _tool_error("Masks cannot be proposed by assistants.")
    known = set(labeling.all_items(label_set))
    names = [c["name"] for c in label_set.classes]
    regression = label_set.kind == "table" and label_set.task == "regression"
    origin = _agent_name(request)[:120]
    written = kept = 0
    problems: list[str] = []
    cleaned: dict[str, tuple[str, float | None, str]] = {}
    for entry in proposals:
        if not isinstance(entry, dict) or not isinstance(entry.get("item"), str):
            raise _tool_error("Every label needs an 'item' (as get_label_items names it).")
        item = entry["item"]
        if item not in known:
            problems.append(f"No item “{item[:60]}”.")
            continue
        try:
            value = labeling.class_text(entry.get("value"), "A value")
        except labeling.LabelingError as exc:
            problems.append(f"{item[:60]}: {exc}")
            continue
        if regression:
            try:
                value = labeling._number_text(float(value.replace(",", ".")))
            except ValueError:
                problems.append(f"{item[:60]}: “{value}” is not a number.")
                continue
        elif value not in names:
            problems.append(f"{item[:60]}: “{value}” is not a class (classes: {', '.join(names)}).")
            continue
        confidence = entry.get("confidence")
        if confidence is not None and (
            isinstance(confidence, bool)
            or not isinstance(confidence, (int, float))
            or not 0 <= confidence <= 1
        ):
            problems.append(f"{item[:60]}: confidence must be between 0 and 1.")
            continue
        note = entry.get("note") if isinstance(entry.get("note"), str) else ""
        cleaned[item] = (value, float(confidence) if confidence is not None else None, note[:300])
    with transaction.atomic():
        existing = {
            label.item: label
            for label in Label.objects.select_for_update().filter(
                label_set=label_set, item__in=list(cleaned)
            )
        }
        for item, (value, confidence, note) in cleaned.items():
            label = existing.get(item)
            if label is not None and label.state == "confirmed":
                kept += 1
                continue
            if label is None:
                label = Label(label_set=label_set, item=item)
            label.value, label.state, label.source = value, "suggested", "agent"
            label.confidence, label.margin, label.run = confidence, None, None
            label.origin, label.note, label.updated_by = origin, note, None
            label.save()
            written += 1
        if written:
            labeling.changed(label_set)
    return {
        "proposed": written,
        "kept_confirmed": kept,
        "problems": problems[:20],
        "counts": labeling.counts(label_set),
        "next": "The user confirms suggestions in the app; confirm_labels asks for approval.",
    }


# Suggestions one approval may confirm at most (the request lists them).
MAX_PINNED = 5000


def _check_confirm(label_set: LabelSet, args: dict[str, Any]) -> None:
    """The arguments of confirm_labels, checked before the user is asked."""
    items = args.get("items")
    if items is not None:
        if not isinstance(items, list) or not all(isinstance(i, str) for i in items):
            raise _tool_error("'items' must be a list of items.")
        if len(items) > MAX_PROPOSALS:
            raise _tool_error(f"At most {MAX_PROPOSALS} items per call.")
    elif args.get("min_confidence") is not None:
        threshold = args["min_confidence"]
        if (
            isinstance(threshold, bool)
            or not isinstance(threshold, (int, float))
            or not 0.5 <= threshold <= 1
        ):
            raise _tool_error("'min_confidence' must be a number from 0.5 to 1.")
        if args.get("class") not in (None, "") and args["class"] not in labeling.class_names(
            label_set
        ):
            raise _tool_error(f"'class' must be a class of the set: {_names(label_set)}.")
    names = labeling.class_names(label_set)
    rename, merge = args.get("rename"), args.get("merge")
    if rename is not None:
        if not isinstance(rename, dict) or rename.get("from") not in names:
            raise _tool_error(
                f"'rename' is {{from, to}} with a class of the set: {_names(label_set)}."
            )
        try:
            new = labeling.class_text(rename.get("to"), "The new name")
        except labeling.LabelingError as exc:
            raise _tool_error(str(exc)) from None
        if new in names:
            raise _tool_error(f"There is a class “{new}” already; merge into it instead.")
    if merge is not None and (
        not isinstance(merge, dict)
        or merge.get("from") not in names
        or merge.get("into") not in names
        or merge.get("from") == merge.get("into")
    ):
        raise _tool_error(
            f"'merge' is {{from, into}} with two classes of the set: {_names(label_set)}."
        )
    if (
        (rename is not None or merge is not None)
        and label_set.kind == "table"
        and (label_set.task == "regression")
    ):
        raise _tool_error("A label set of numbers has no classes to rename or merge.")


def _names(label_set: LabelSet) -> str:
    return ", ".join(labeling.class_names(label_set)) or "none yet"


def _pinned(label_set: LabelSet, args: dict[str, Any]) -> dict[str, str]:
    """``{item: value}`` of the suggestions the call would confirm now: the approval
    confirms these and only while they are unchanged."""
    chosen = Label.objects.filter(label_set=label_set, state="suggested", value__isnull=False)
    if args.get("items") is not None:
        chosen = chosen.filter(item__in=args["items"])
    elif args.get("min_confidence") is not None:
        chosen = chosen.filter(confidence__gte=float(args["min_confidence"]))
        if args.get("class") not in (None, ""):
            chosen = chosen.filter(value=args["class"])
    else:
        return {}
    found = dict(chosen.order_by("item").values_list("item", "value")[: MAX_PINNED + 1])
    if len(found) > MAX_PINNED:
        raise _tool_error(
            f"More than {MAX_PINNED:,} suggestions match. Ask for fewer (a higher "
            "min_confidence, one class) or let the user confirm them in the app."
        )
    return found


def confirm_labels(request: Request, args: dict[str, Any]) -> Any:
    """Runs once the owner approved it (approvals.py, category labeling): confirms the
    suggestions the approval listed (``pinned``) that are still unchanged."""
    from django.db import transaction

    label_set = _label_set(request, args, _confirm_need(args))
    result: dict[str, Any] = {}
    pinned = args.get("pinned")
    if pinned is not None:
        if not isinstance(pinned, dict):
            raise _tool_error("Nothing to confirm.")
        by_value: dict[str, list[str]] = {}
        for item, value in pinned.items():
            by_value.setdefault(str(value), []).append(str(item))
        number = 0
        with transaction.atomic():
            for value, items in by_value.items():
                number += Label.objects.filter(
                    label_set=label_set, item__in=items, state="suggested", value=value
                ).update(state="confirmed", updated_by=request.user)
            if number:
                labeling.changed(label_set)
        result["confirmed"] = number
        if number < len(pinned):
            result["changed_meanwhile"] = len(pinned) - number
    else:
        _check_confirm(label_set, args)
        found = _pinned(label_set, args)
        if found or args.get("items") is not None or args.get("min_confidence") is not None:
            return confirm_labels(
                request,
                {
                    **{k: v for k, v in args.items() if k not in ("items", "min_confidence")},
                    "pinned": found,
                },
            )
    if isinstance(args.get("rename"), dict) or isinstance(args.get("merge"), dict):
        body: dict[str, Any] = {}
        if isinstance(args.get("merge"), dict):
            body["merge"] = args["merge"]
        if isinstance(args.get("rename"), dict):
            old, new = args["rename"].get("from"), args["rename"].get("to")
            body["classes"] = [
                {"name": new, "renamed_from": old} if c["name"] == old else {"name": c["name"]}
                for c in label_set.classes
            ]
        try:
            label_set = labeling.update_set(label_set, body)
        except labeling.LabelingError as exc:
            raise _tool_error(str(exc)) from None
        result["classes"] = [c["name"] for c in label_set.classes]
    if not result:
        raise _tool_error("Give 'items', 'min_confidence', 'rename' or 'merge'.")
    result["counts"] = labeling.counts(label_set)
    return result


def suggest_labels(request: Request, args: dict[str, Any]) -> Any:
    from . import labeling_jobs
    from .budgets import Actor
    from .models import TrainingRun

    label_set = _label_set(request, args, "owner")
    try:
        run = TrainingRun.objects.filter(pk=args.get("run_id"), owner=request.user).first()
    except Exception:
        run = None
    if run is None:
        raise _tool_error("No such training of the user. list_training_runs lists them.")
    try:
        job = labeling_jobs.start(label_set, run, Actor.of(request), limit=args.get("limit"))
    except labeling_jobs.SuggestError as exc:
        raise _tool_error(str(exc)) from None
    return {
        **labeling_jobs.job_data(job),
        "next": "get_label_set shows the counts once it ran; get_label_items with "
        "state 'suggested' and order 'uncertain' lists the suggestions.",
    }


def export_labeled_dataset(request: Request, args: dict[str, Any]) -> Any:
    from . import labeling_images
    from .serializers import DatasetSerializer

    label_set = _label_set(request, args, "owner")
    if label_set.kind == "table":
        raise _tool_error(
            "Labeled table rows reach training through their preparation: "
            f"export_training_dataset with the preparation {label_set.prep_id}."
        )
    options = {
        "include_suggestions": args.get("include_suggestions") is True,
        "min_confidence": args.get("min_confidence") or 0.95,
    }
    try:
        dataset, reused = labeling_images.export_dataset(label_set, options, request.user)
    except labeling_images.ImageError as exc:
        raise _tool_error(str(exc)) from None
    return {**DatasetSerializer(dataset).data, "reused": reused}


def delete_label_set(request: Request, args: dict[str, Any]) -> Any:
    label_set = _label_set(request, args, "owner")
    reason = labeling.in_use_message(label_set)
    if reason:
        raise _tool_error(reason)
    deleted = {"deleted": True, "id": label_set.pk, "name": label_set.name}
    label_set.delete()
    return deleted


# --------------------------------------------------------------------------- #
# Approval gates (approvals.py): they find the set exactly as the tool does and refuse
# when they cannot, so that no spelling of an id lets a call skip its approval.
# --------------------------------------------------------------------------- #


def _gated_set(request: Request, args: dict[str, Any], need: str) -> LabelSet:
    from .approvals import GateRefused

    found = find_set(request, args)
    if found is None:
        raise GateRefused(NO_SUCH_SET)
    problem = role_problem(request, found, need)
    if problem:
        raise GateRefused(problem)
    return found


def gate_confirm_labels(request: Request, args: dict[str, Any], rule):
    """Always asks (approvals.ALWAYS_ASK): an assistant proposes, a person confirms. The
    request lists the suggestions it confirms (``pinned``, with their classes); approved, it
    confirms those that are still unchanged, nothing else."""
    from .approvals import Gate, GateRefused

    label_set = _gated_set(request, args, _confirm_need(args))
    try:
        _check_confirm(label_set, args)
        pinned = _pinned(label_set, args)
    except Exception as exc:  # the ToolError of the checks
        raise GateRefused(str(exc)) from None
    if (args.get("items") is not None or args.get("min_confidence") is not None) and not pinned:
        raise GateRefused("None of these items has a suggestion to confirm.")
    ref = {"kind": "label_set", "id": label_set.pk, "name": label_set.name}
    what = []
    arguments: dict[str, Any] = {"id": label_set.pk}
    if pinned:
        by_class: dict[str, int] = {}
        for value in pinned.values():
            by_class[value] = by_class.get(value, 0) + 1
        classes = ", ".join(
            f"{name} {count}" for name, count in sorted(by_class.items(), key=lambda kv: -kv[1])
        )
        noun = "suggestion" if len(pinned) == 1 else "suggestions"
        what.append(f"confirm {len(pinned)} {noun} ({classes[:200]})")
        arguments["pinned"] = pinned
    rename, merge = args.get("rename"), args.get("merge")
    if isinstance(rename, dict):
        what.append(f"rename the class “{rename['from']}” to “{rename['to']}”")
        arguments["rename"] = {"from": rename["from"], "to": rename["to"]}
    if isinstance(merge, dict):
        what.append(f"merge the class “{merge['from']}” into “{merge['into']}”")
        arguments["merge"] = {"from": merge["from"], "into": merge["into"]}
    if not what:
        raise GateRefused("Give 'items', 'min_confidence', 'rename' or 'merge'.")
    phrase = f"{' and '.join(what)} in “{label_set.name}”"
    return Gate(
        "labeling",
        "confirm_labels",
        arguments,
        phrase,
        [ref],
        "Assistants propose labels; confirming them needs the user's approval.",
    )


def gate_suggest_labels(request: Request, args: dict[str, Any], rule):
    """Suggestions cost compute like a training would: the training threshold applies."""
    from . import labeling_jobs
    from .approvals import Gate, _minutes, _plain

    if rule.training_cpu_minutes is None:
        return None
    label_set = _gated_set(request, args, "owner")
    limit = args.get("limit") if isinstance(args.get("limit"), int) else None
    minutes = labeling_jobs.estimate(label_set, limit, request.user)["cpu_minutes"]
    if minutes <= rule.training_cpu_minutes:
        return None
    return Gate(
        "training",
        "suggest_labels",
        {**_plain(args), "id": label_set.pk},
        f"get suggestions for “{label_set.name}” (about {_minutes(minutes)})",
        [{"kind": "label_set", "id": label_set.pk, "name": label_set.name}],
        f"The estimated CPU time ({_minutes(minutes)}) is above the "
        f"{_minutes(rule.training_cpu_minutes)} that may be used without approval.",
        {"estimate": {"cpu_minutes": minutes}},
    )


def gate_delete_label_set(request: Request, args: dict[str, Any], rule):
    from .approvals import _deleting

    if not rule.deleting:
        return None
    label_set = _gated_set(request, args, "owner")
    ref = {"kind": "label_set", "id": label_set.pk, "name": label_set.name}
    return _deleting(
        "delete_label_set", f"delete the label set “{label_set.name}”", [ref], {"id": label_set.pk}
    )


ID = {"id": {"type": "integer", "description": "The label set (list_label_sets)"}}


def tools() -> list:
    from .mcp import Tool

    return [
        Tool(
            "list_label_sets",
            "List label sets",
            "The user's label sets (labeling) and those shared with the user in a project, with "
            "the user's role (owner, editor, viewer): rows of a table without a target value, "
            "images without classes, images for masks, with how many items are open, "
            "suggested, confirmed and skipped.",
            list_label_sets,
            {},
        ),
        Tool(
            "get_label_set",
            "Get a label set",
            "One label set: its classes (with number keys and counts), the notes on the classes "
            "(guidelines: read them before proposing labels), its task and counts.",
            get_label_set,
            ID,
            ("id",),
        ),
        Tool(
            "get_label_items",
            "Get items to label",
            "A page of items with their labels: table rows with their cells (at most 50), or "
            "images (images: true sends at most 8 thumbnails of 256 px as base64 JPEG). "
            "state: open (default), suggested, confirmed, skipped, given, all; order: name, "
            "uncertain (suggestions with the smallest margin first), confidence. Note: the "
            "rows and images go to the provider of this assistant.",
            get_label_items,
            {
                **ID,
                "state": {"type": "string"},
                "order": {"type": "string"},
                "class": {"type": "string", "description": "Only items with this value"},
                "cursor": {"type": "integer"},
                "limit": {"type": "integer"},
                "images": {"type": "boolean", "description": "Include thumbnails (images)"},
            },
            ("id",),
        ),
        Tool(
            "propose_labels",
            "Propose labels",
            "Write up to 500 suggestions [{item, value, confidence?, note?}] (source "
            "'assistant'). They never replace a confirmed label; the user confirms them in the "
            "app. value must be a class of the set (a number for regression). Masks cannot be "
            "proposed.",
            propose_labels,
            {
                **ID,
                "labels": {
                    "type": "array",
                    "items": {
                        "type": "object",
                        "properties": {
                            "item": {"type": "string"},
                            "value": {"type": ["string", "number"]},
                            "confidence": {"type": "number"},
                            "note": {"type": "string", "description": "A short reason"},
                        },
                        "required": ["item", "value"],
                    },
                },
            },
            ("id", "labels"),
            writes=True,
        ),
        Tool(
            "suggest_labels",
            "Get suggestions from a training",
            "Let a finished training of the user predict the items without a confirmed label "
            "(the most likely class with its confidence becomes a suggestion). Runs in the "
            "queue at the lowest priority and counts as predictions; limit: at most this many "
            "items (the plan allows label_suggest_items). Trainings estimated above the "
            "approval limit of this token ask first.",
            suggest_labels,
            {
                **ID,
                "run_id": {"type": "string", "description": "A finished training"},
                "limit": {"type": "integer"},
            },
            ("id", "run_id"),
            writes=True,
        ),
        Tool(
            "confirm_labels",
            "Confirm labels",
            "Confirm suggestions (items, or every one from min_confidence, optionally of one "
            "class), or rename a class (rename: {from, to}) or merge two (merge: {from, into}). "
            "Always waits for the user's approval (category 'labeling'): an assistant proposes, "
            "a person confirms.",
            confirm_labels,
            {
                **ID,
                "items": {"type": "array", "items": {"type": "string"}},
                "min_confidence": {"type": "number"},
                "class": {"type": "string"},
                "rename": {"type": "object"},
                "merge": {"type": "object"},
            },
            ("id",),
            writes=True,
        ),
        Tool(
            "export_labeled_dataset",
            "Make a dataset of labeled images",
            "A training dataset of the confirmed labels of a label set of images (with "
            "include_suggestions: also suggestions from min_confidence on, in training rows "
            "only). Unchanged labels give the dataset made before (reused). Tables: use "
            "export_training_dataset of their preparation.",
            export_labeled_dataset,
            {
                **ID,
                "include_suggestions": {"type": "boolean"},
                "min_confidence": {"type": "number"},
            },
            ("id",),
            writes=True,
        ),
        Tool(
            "delete_label_set",
            "Delete a label set",
            "Delete a label set with its images, masks and labels (not while a training "
            "dataset uses it). Asks for approval where the token's rule covers deleting.",
            delete_label_set,
            ID,
            ("id",),
            writes=True,
            destructive=True,
        ),
    ]
