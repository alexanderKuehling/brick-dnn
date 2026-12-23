"""Labeling together (labeling concept, phase E): a label set shared in a project, items
assigned to people, second opinions and how far people agree.

- **Sharing** follows the projects (shared_data.py): the owner adds a label set to a project
  where they are owner or editor. Members see it with its images; editors of the project label
  it (labels, masks, imports, accepting suggestions, rules, second opinions). The owner keeps
  what costs storage or compute or changes the set as a whole: adding images, classes and name,
  suggestions and other jobs, datasets, sharing, assigning and deleting. Other accounts never
  find it (404).
- **Assigning** gives open items to people (a member or the owner), in the set's order; the
  view filters "Assigned to me".
- **Second opinion**: another person gives the class of an item with a confirmed label without
  seeing it (:class:`LabelReview`); the label stays. **Agreement** compares the labels with the
  second opinions: the share of agreeing items and Cohen's kappa, per pair of people and in
  all, and lists the disagreements to settle.
- The number of people follows the plan's ``collaborators`` of projects, as for networks.
"""

from __future__ import annotations

from typing import Any

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import Q, QuerySet
from django.utils.translation import gettext

from .models import Label, LabelAssignment, LabelReview, LabelSet, Project, ProjectMember

MAX_ASSIGN = 5000
MAX_DISAGREEMENTS = 200


class TeamError(ValueError):
    """Something that cannot be done as asked; the message is for the user."""


def _projects(user) -> QuerySet[Project]:
    from .projects import projects_for

    return projects_for(user)


def visible(user) -> QuerySet[LabelSet]:
    """The user's own label sets and those shared in a project the user is in."""
    if user is None or not user.is_authenticated:
        return LabelSet.objects.none()
    shared = LabelSet.objects.filter(projects__in=_projects(user).values("pk")).values("pk")
    return LabelSet.objects.filter(Q(owner=user) | Q(pk__in=shared))


def role(user, label_set: LabelSet) -> str | None:
    """ "owner", "editor" (an editor of a project the set is shared in), "viewer" or None."""
    if label_set.owner_id == user.pk:
        return "owner"
    projects = label_set.projects.all()
    if not projects.exists():
        return None
    if projects.filter(owner=user).exists():
        return "editor"
    roles = set(
        ProjectMember.objects.filter(project__in=projects, user=user).values_list("role", flat=True)
    )
    if "editor" in roles:
        return "editor"
    return "viewer" if roles else None


def people(label_set: LabelSet) -> list[dict[str, Any]]:
    """Everyone who can label the set: the owner and the editors of its projects."""
    users = {label_set.owner_id: ("owner", label_set.owner)}
    for project in label_set.projects.select_related("owner"):
        users.setdefault(project.owner_id, ("editor", project.owner))
        for member in project.members.select_related("user"):
            if member.role == "editor":
                users.setdefault(member.user_id, ("editor", member.user))
    return [
        {"id": user.pk, "username": user.get_username(), "role": kind}
        for kind, user in sorted(users.values(), key=lambda pair: pair[1].get_username())
    ]


def shared_in(user, label_set: LabelSet) -> list[dict[str, Any]]:
    visible_ids = _projects(user).values("pk")
    return [
        {"id": p.pk, "name": p.name}
        for p in label_set.projects.filter(pk__in=visible_ids).order_by("name")
    ]


def _number(value: Any) -> int | None:
    if isinstance(value, str) and value.isascii() and value.isdigit() and len(value) < 18:
        value = int(value)
    if isinstance(value, int) and not isinstance(value, bool) and 0 < value < 2**63:
        return value
    return None


def share(user, label_set: LabelSet, project_id: Any, shared: bool) -> list[dict[str, Any]]:
    """Add the set to a project where ``user`` is owner or editor, or take it out of any
    project it is in (also one where the owner can no longer edit)."""
    from .shared_data import editable_projects

    number = _number(project_id)
    if shared:
        project = editable_projects(user).filter(pk=number).first() if number else None
        if project is None:
            raise TeamError(gettext("Choose a project you own or edit."))
        label_set.projects.add(project)
    else:
        project = label_set.projects.filter(pk=number).first() if number else None
        if project is None:
            raise TeamError(gettext("The label set is not shared in this project."))
        unshare(label_set, project)
    return shared_in(user, label_set)


def unshare(label_set: LabelSet, project: Project) -> None:
    """Take the set out of ``project``; people who can no longer label it keep nothing
    assigned."""
    label_set.projects.remove(project)
    drop_assignments(label_set)


def drop_assignments(label_set: LabelSet) -> None:
    """Items assigned to people who are no longer the owner or an editor go back."""
    allowed = {entry["id"] for entry in people(label_set)}
    LabelAssignment.objects.filter(label_set=label_set).exclude(user__in=allowed).delete()


def member_changed(project: Project, user) -> None:
    """``user`` left ``project`` or became a viewer there (projects.py): their own label sets
    leave the project, and items of the project's sets that they can no longer label go back."""
    if project.owner_id == user.pk:
        return
    role = ProjectMember.objects.filter(project=project, user=user).values_list("role", flat=True)
    if "editor" in set(role):
        return
    for label_set in LabelSet.objects.filter(projects=project, owner=user):
        unshare(label_set, project)
    for label_set in LabelSet.objects.filter(assignments__user=user).distinct():
        drop_assignments(label_set)


def assign(label_set: LabelSet, by, username: Any, count: Any, items: Any) -> dict[str, Any]:
    """Give ``count`` open, unassigned items (or the listed ``items``) to ``username``; with
    ``username`` null take the listed items back."""
    from .labeling import all_items

    if items is not None:
        if not isinstance(items, list) or not all(isinstance(i, str) for i in items):
            raise TeamError(gettext("items must be a list of items."))
        if len(items) > MAX_ASSIGN:
            raise TeamError(
                gettext("At most %(max_assign)s items at a time.") % {"max_assign": MAX_ASSIGN}
            )
    if username in (None, ""):
        if items is None:
            raise TeamError(gettext("Name the items to take back."))
        LabelAssignment.objects.filter(label_set=label_set, item__in=items).delete()
        return summary(label_set)
    allowed = {entry["username"]: entry["id"] for entry in people(label_set)}
    if username not in allowed:
        raise TeamError(
            gettext("Only the owner and editors of the set's projects can be given items.")
        )
    user = get_user_model().objects.get(pk=allowed[username])
    known = all_items(label_set)
    if items is None:
        if isinstance(count, bool) or not isinstance(count, int) or not 1 <= count <= MAX_ASSIGN:
            raise TeamError(
                gettext("count must be a whole number from 1 to %(max_assign)s.")
                % {"max_assign": MAX_ASSIGN}
            )
        decided = set(
            Label.objects.filter(
                label_set=label_set, state__in=("confirmed", "skipped")
            ).values_list("item", flat=True)
        )
        taken = set(
            LabelAssignment.objects.filter(label_set=label_set).values_list("item", flat=True)
        )
        items = [i for i in known if i not in decided and i not in taken][:count]
    else:
        wanted = set(known)
        items = [i for i in items if i in wanted]
    with transaction.atomic():
        LabelAssignment.objects.filter(label_set=label_set, item__in=items).delete()
        LabelAssignment.objects.bulk_create(
            [LabelAssignment(label_set=label_set, item=i, user=user, assigned_by=by) for i in items]
        )
    return {**summary(label_set), "assigned": len(items)}


def summary(label_set: LabelSet) -> dict[str, Any]:
    """Per person: items assigned, and how many of them have a confirmed label."""
    confirmed = set(
        Label.objects.filter(label_set=label_set, state="confirmed").values_list("item", flat=True)
    )
    rows = []
    for person in people(label_set):
        mine = list(
            LabelAssignment.objects.filter(label_set=label_set, user_id=person["id"]).values_list(
                "item", flat=True
            )
        )
        rows.append({**person, "assigned": len(mine), "done": sum(i in confirmed for i in mine)})
    return {
        "people": rows,
        "unassigned_open": max(
            0,
            len(_open_items(label_set))
            - LabelAssignment.objects.filter(label_set=label_set).count(),
        ),
    }


def _open_items(label_set: LabelSet) -> list[str]:
    from .labeling import all_items

    decided = set(
        Label.objects.filter(label_set=label_set, state__in=("confirmed", "skipped")).values_list(
            "item", flat=True
        )
    )
    return [i for i in all_items(label_set) if i not in decided]


def assigned_items(label_set: LabelSet, user) -> set[str]:
    return set(
        LabelAssignment.objects.filter(label_set=label_set, user=user).values_list(
            "item", flat=True
        )
    )


def review_pending(label_set: LabelSet, user) -> set[str]:
    """Items with a confirmed label that someone else set and ``user`` has not reviewed."""
    reviewed = set(
        LabelReview.objects.filter(label_set=label_set, user=user).values_list("item", flat=True)
    )
    return {
        item
        for item in Label.objects.filter(
            label_set=label_set, state="confirmed", value__isnull=False
        )
        .exclude(updated_by=user)
        .values_list("item", flat=True)
        if item not in reviewed
    }


def review(label_set: LabelSet, user, item: Any, value: Any) -> dict[str, Any]:
    """``user``'s second opinion on ``item``: never on a label they confirmed themselves."""
    from .labeling import class_text

    if label_set.kind == "segmentation":
        raise TeamError(gettext("Second opinions are for classes, not masks."))
    label = Label.objects.filter(label_set=label_set, item=item, state="confirmed").first()
    if label is None or label.value is None:
        raise TeamError(gettext("Only items with a confirmed label get a second opinion."))
    if label.updated_by_id == user.pk:
        raise TeamError(
            gettext("A second opinion comes from someone else than who confirmed the label.")
        )
    text = class_text(value, gettext("The class"))
    if label_set.task != "regression" and text not in {c["name"] for c in label_set.classes}:
        raise TeamError(gettext("“%(text)s” is no class of this set.") % {"text": text})
    LabelReview.objects.update_or_create(
        label_set=label_set, item=item, user=user, defaults={"value": text}
    )
    return {"agrees": text == label.value}


def _kappa(pairs: list[tuple[str, str]]) -> float | None:
    """Cohen's kappa of two raters' classes; None when it is not defined."""
    if not pairs:
        return None
    n = len(pairs)
    observed = sum(a == b for a, b in pairs) / n
    first: dict[str, int] = {}
    second: dict[str, int] = {}
    for a, b in pairs:
        first[a] = first.get(a, 0) + 1
        second[b] = second.get(b, 0) + 1
    expected = sum(first.get(k, 0) * second.get(k, 0) for k in set(first) | set(second)) / n**2
    if expected >= 1:
        return None
    return round((observed - expected) / (1 - expected), 3)


def agreement(label_set: LabelSet) -> dict[str, Any]:
    """How far confirmed labels and second opinions agree, in all and per pair of people."""
    labels = {
        label.item: label
        for label in Label.objects.filter(
            label_set=label_set, state="confirmed", value__isnull=False
        ).select_related("updated_by")
    }
    reviews = LabelReview.objects.filter(label_set=label_set).select_related("user")
    pairs: list[tuple[str, str]] = []
    by_pair: dict[tuple[str, str], list[tuple[str, str]]] = {}
    disagreements = []
    for entry in reviews.order_by("item", "user_id"):
        label = labels.get(entry.item)
        if label is None:
            continue
        who = label.updated_by.get_username() if label.updated_by else ""
        pairs.append((label.value, entry.value))
        by_pair.setdefault((who, entry.user.get_username()), []).append((label.value, entry.value))
        if label.value != entry.value and len(disagreements) < MAX_DISAGREEMENTS:
            disagreements.append(
                {
                    "item": entry.item,
                    "label": label.value,
                    "by": who,
                    "review": entry.value,
                    "reviewer": entry.user.get_username(),
                }
            )
    return {
        "reviewed": len(pairs),
        "agreement": round(sum(a == b for a, b in pairs) / len(pairs), 3) if pairs else None,
        "kappa": _kappa(pairs),
        "pairs": [
            {
                "labeler": labeler,
                "reviewer": reviewer,
                "items": len(found),
                "agreement": round(sum(a == b for a, b in found) / len(found), 3),
                "kappa": _kappa(found),
            }
            for (labeler, reviewer), found in sorted(by_pair.items())
        ],
        "disagreements": disagreements,
    }
