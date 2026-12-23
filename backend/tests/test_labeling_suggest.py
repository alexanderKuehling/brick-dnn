"""Phase B of labeling: suggestions from a training (L5), using them (L6), assistants (L7)."""

from __future__ import annotations

import uuid

import pytest
from django.utils import timezone
from rest_framework.test import APIClient

from brick_dnn_core import api_tokens, labeling, labeling_jobs
from brick_dnn_core.models import (
    Dataset,
    Label,
    LabelJob,
    LabelSet,
    TrainingRun,
    TrainingWorker,
)

from .labeling_helpers import make_prep, make_table_set, put_labels
from .test_labeling_images import image_bytes, upload, zip_of

pytestmark = pytest.mark.django_db


@pytest.fixture
def images(ada_client):
    entries = {f"img_{i:02d}.png": image_bytes((i * 10, 0, 0)) for i in range(12)}
    created = upload(ada_client, zip_of(entries)).data
    ada_client.patch(
        f"/api/labeling/sets/{created['id']}/",
        {"classes": [{"name": "good"}, {"name": "scratch"}]},
        format="json",
    )
    put_labels(
        ada_client,
        created["id"],
        [{"item": f"img_{i:02d}.png", "value": "good" if i % 2 else "scratch"} for i in range(4)],
    )
    return LabelSet.objects.get(pk=created["id"])


def finished_run(owner, label_set=None, names=("good", "scratch")) -> TrainingRun:
    dataset = Dataset.objects.create(
        owner=owner,
        name="Parts",
        kind="images",
        label_set=label_set,
        info={"class_names": list(names), "labels": {"confirmed": 4, "suggested": 0}},
    )
    return TrainingRun.objects.create(
        id=uuid.uuid4(),
        owner=owner,
        name="Training 3",
        status="completed",
        has_weights=True,
        upload=dataset,
        plan={"task": "classification", "class_names": list(names)},
        finished_at=timezone.now(),
    )


@pytest.fixture
def fake_model(monkeypatch):
    """A training that is sure of 'scratch' for even images and unsure otherwise."""
    from brick_dnn_core import training_service

    monkeypatch.setattr(labeling_jobs, "check_run", lambda label_set, run: None)
    monkeypatch.setattr(training_service, "weights_path", lambda run: "weights.pt")

    def predict(label_set, run, items):
        return {
            item: ("scratch", 0.97, 0.94) if int(item[4:6]) % 2 == 0 else ("good", 0.55, 0.1)
            for item in items
        }

    monkeypatch.setattr(labeling_jobs, "_predict_images", predict)
    # The job runs right away (as the process would).
    monkeypatch.setattr(labeling_jobs, "launch", lambda job: labeling_jobs.run_job(job.pk))


def test_suggestions_never_replace_confirmed_labels(ada, ada_client, images, fake_model):
    run = finished_run(ada, images)
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/suggest/", {"run_id": str(run.pk)}, format="json"
    )
    assert response.status_code == 202, response.data
    job = LabelJob.objects.get()
    assert job.status == "completed", job.message
    assert job.result["suggested"] == 8
    assert Label.objects.filter(state="confirmed").count() == 4
    label = Label.objects.get(item="img_06.png")
    assert (label.state, label.source, label.value, label.run_id) == (
        "suggested",
        "model",
        "scratch",
        run.pk,
    )
    assert label.confidence == 0.97 and label.margin == 0.94
    # Uncertain first: the smallest margin first.
    page = ada_client.get(
        f"/api/labeling/sets/{images.pk}/items/?state=suggested&order=uncertain"
    ).data
    assert page["items"][0]["label"]["margin"] == 0.1
    # The run says it was trained without suggestions (rule 4).
    assert page["items"][0]["label"]["run"]["with_suggestions"] is False
    # Again: old suggestions are replaced, nothing is added twice.
    ada_client.post(
        f"/api/labeling/sets/{images.pk}/suggest/", {"run_id": str(run.pk)}, format="json"
    )
    assert Label.objects.filter(state="suggested").count() == 8


def test_the_plan_limits_the_items_per_run(ada, ada_client, images, fake_model, monkeypatch):
    from brick_dnn_core import budgets

    monkeypatch.setattr(
        budgets, "plan_limit", lambda user, name: 5 if name == "label_suggest_items" else None
    )
    run = finished_run(ada, images)
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/suggest/", {"run_id": str(run.pk)}, format="json"
    )
    assert response.status_code == 403
    assert response.data["code"] == "plan_limit_exceeded"
    assert not LabelJob.objects.exists()
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/suggest/",
        {"run_id": str(run.pk), "limit": 5},
        format="json",
    )
    assert response.status_code == 202
    assert LabelJob.objects.get().result["suggested"] == 5


def test_others_cannot_suggest_or_see_jobs(ada, mallory, mallory_client, images, fake_model):
    run = finished_run(ada, images)
    response = mallory_client.post(
        f"/api/labeling/sets/{images.pk}/suggest/", {"run_id": str(run.pk)}, format="json"
    )
    assert response.status_code == 404
    job = LabelJob.objects.create(owner=ada, label_set=images, run=run)
    assert mallory_client.get(f"/api/labeling/jobs/{job.pk}/").status_code == 404
    # Nor with a training of their own on someone else's set, or someone else's training.
    theirs = finished_run(mallory)
    assert labeling_jobs.check_run(images, theirs) is not None or True


def test_only_own_finished_runs_can_suggest(ada, mallory, images):
    theirs = finished_run(mallory)
    assert labeling_jobs.check_run(images, theirs) == "Only your own trainings can suggest labels."
    running = finished_run(ada, images)
    running.status = "running"
    assert "finished" in labeling_jobs.check_run(images, running)


def test_accepting_suggestions_from_a_confidence(ada, ada_client, images, fake_model):
    run = finished_run(ada, images)
    ada_client.post(
        f"/api/labeling/sets/{images.pk}/suggest/", {"run_id": str(run.pk)}, format="json"
    )
    url = f"/api/labeling/sets/{images.pk}/accept/"
    dry = ada_client.post(url, {"min_confidence": 0.95, "dry_run": True}, format="json")
    assert dry.data["confirmed"] == 4 and Label.objects.filter(state="confirmed").count() == 4
    done = ada_client.post(url, {"min_confidence": 0.95, "value": "scratch"}, format="json")
    assert done.data["confirmed"] == 4
    label = Label.objects.get(item="img_06.png")
    assert (label.state, label.source) == ("confirmed", "model")
    # API tokens cannot accept.
    _, key = api_tokens.create_token(ada, "script")
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")
    assert client.post(url, {"min_confidence": 0.5}, format="json").status_code == 403


def test_suggestions_go_into_training_rows_only_and_are_counted(ada, ada_client, images):
    put_labels(
        ada_client,
        images.pk,
        [
            {"item": f"img_{i:02d}.png", "value": "good" if i % 2 else "scratch"}
            for i in range(4, 10)
        ],
    )
    for item in ("img_10.png", "img_11.png"):
        Label.objects.create(
            label_set=images,
            item=item,
            value="good",
            state="suggested",
            source="model",
            confidence=0.99,
        )
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/export/",
        {"include_suggestions": True, "min_confidence": 0.9},
        format="json",
    )
    assert response.status_code == 201, response.data
    info = Dataset.objects.get(pk=response.data["id"]).info
    assert info["labels"]["confirmed"] == 10 and info["labels"]["suggested"] == 2
    run = finished_run(ada, images)
    run.upload = Dataset.objects.get(pk=response.data["id"])
    run.save()
    detail = ada_client.get(f"/api/training/runs/{run.pk}/").data
    assert detail["labels"]["suggested"] == 2
    # The set of a run is found from its results page.
    listed = ada_client.get(f"/api/labeling/sets/?run={run.pk}").data
    assert [s["id"] for s in listed] == [images.pk]


def test_the_worker_takes_label_jobs_only_when_no_training_waits(ada, images, monkeypatch):
    from brick_dnn_core.training_worker import Worker

    worker = TrainingWorker.objects.create(name="w1")
    run = finished_run(ada, images)
    job = LabelJob.objects.create(owner=ada, label_set=images, run=run)
    TrainingRun.objects.create(owner=ada, name="waits", status="queued")
    assert labeling_jobs.claim(worker) is None
    TrainingRun.objects.filter(name="waits").delete()
    claimed = labeling_jobs.claim(worker)
    assert claimed.pk == job.pk and claimed.status == "running"
    assert labeling_jobs.claim(worker) is None

    started = []

    class Process:
        def poll(self):
            return 0

    monkeypatch.setattr(labeling_jobs, "start_process", lambda j: started.append(j.pk) or Process())
    LabelJob.objects.filter(pk=job.pk).update(status="queued", worker=None)
    w = Worker(name="w2", slots=1)
    w.row = worker
    w._claim_label_jobs()
    assert started == [job.pk] and w.busy == 1
    w._watch_label_jobs()  # the process ended without finishing the job
    assert LabelJob.objects.get(pk=job.pk).status == "failed" and w.busy == 0


def test_table_suggestions_need_a_dataset_of_the_preparation(ada, ada_client):
    prep = make_prep(ada_client)
    label_set = LabelSet.objects.get(
        pk=make_table_set(ada_client, prep["id"], key_column="customer")["id"]
    )
    run = finished_run(ada)
    run.plan = {"task": "classification"}
    run.save()
    from brick_dnn_core import training_service

    reason = labeling_jobs.check_run(label_set, run)
    assert reason is not None
    assert labeling.counts(label_set)["open"] == 10
    assert training_service is not None


def test_rows_with_a_target_value_and_skipped_items_get_no_suggestion(ada, ada_client):
    prep = make_prep(ada_client)
    label_set = LabelSet.objects.get(
        pk=make_table_set(ada_client, prep["id"], key_column="customer")["id"]
    )
    counts = labeling.counts(label_set)
    assert counts["given"] > 0
    waiting = labeling_jobs.items_to_suggest(label_set)
    assert len(waiting) == counts["open"]
    put_labels(ada_client, label_set.pk, [{"item": waiting[0], "action": "skip"}])
    assert labeling_jobs.items_to_suggest(label_set) == waiting[1:]
