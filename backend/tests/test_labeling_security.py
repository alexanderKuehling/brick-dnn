"""Findings of the security review of labeling: approvals, limits, roles and leaks."""
# ruff: noqa: F811 (fixtures are imported from other test modules)

from __future__ import annotations

import json
import signal
import time
import tracemalloc

import numpy as np
import pytest
from rest_framework.test import APIClient

from brick_dnn_core import api_tokens, approvals, labeling_masks
from brick_dnn_core.models import ApprovalRequest, Label, LabelSet

from .test_labeling_masks import cells, import_file  # noqa: F401
from .test_labeling_mcp import mcp
from .test_labeling_suggest import fake_model, finished_run, images  # noqa: F401

pytestmark = pytest.mark.django_db


ASKS = approvals.Rule(training_cpu_minutes=0, publishing=True, deleting=True)


def agent_of(user, rule: approvals.Rule | None = ASKS, name="Claude"):
    token, key = api_tokens.create_token(user, name)
    if rule is not None:
        approvals.set_rule(user, rule, token=token)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")
    return client


@pytest.fixture
def agent(ada):
    return agent_of(ada)


# --------------------------------------------------------------------------- #
# H1: the approval gates cannot be skipped
# --------------------------------------------------------------------------- #


@pytest.mark.parametrize("set_id", ["{pad}{pk}", "0{pk}", "{pk}"])
def test_confirming_with_any_spelling_of_the_id_waits_for_approval(ada, agent, images, set_id):
    Label.objects.create(
        label_set=images, item="img_05.png", value="good", state="suggested", source="agent"
    )
    result = mcp(
        agent,
        "confirm_labels",
        {"id": set_id.format(pad="0" * 20, pk=images.pk), "items": ["img_05.png"]},
    )
    assert Label.objects.get(item="img_05.png").state == "suggested"
    if result.get("isError"):
        assert not ApprovalRequest.objects.exists()
    else:
        assert result["structuredContent"]["approval_required"] is True


def test_deleting_with_a_padded_id_waits_for_approval(ada, agent, images):
    result = mcp(agent, "delete_label_set", {"id": "0" * 20 + str(images.pk)})
    assert LabelSet.objects.filter(pk=images.pk).exists()
    assert result.get("isError") or result["structuredContent"]["approval_required"] is True


def test_a_gate_that_cannot_find_the_set_refuses(ada, agent, images):
    result = mcp(agent, "confirm_labels", {"id": 999999, "items": ["img_05.png"]})
    assert result["isError"] is True and not ApprovalRequest.objects.exists()


# --------------------------------------------------------------------------- #
# H2: brush masks of Label Studio
# --------------------------------------------------------------------------- #


def _brush_task(rle, width, height, item="cell_1.png"):
    return {
        "data": {"image": item},
        "annotations": [
            {
                "result": [
                    {
                        "type": "brushlabels",
                        "original_width": width,
                        "original_height": height,
                        "value": {"format": "rle", "rle": rle, "brushlabels": ["cell"]},
                    }
                ]
            }
        ],
    }


def _header(total: int) -> list[int]:
    """The start of a brush whose pixels say ``total`` (and nothing after it)."""
    bits = f"{total:032b}" + f"{7:05b}" + "".join(f"{s - 1:04b}" for s in (3, 6, 10, 16))
    bits += "1" + "11" + f"{(1 << 16) - 1:016b}" + "11111111"
    bits += "0" * (-len(bits) % 8)
    return [int(bits[k : k + 8], 2) for k in range(0, len(bits), 8)]


def test_a_brush_cannot_claim_a_size_of_its_own(ada_client, cells):
    # The file says 6000 x 6000 pixels; the image has 40 x 30. Nothing that large is made.
    tracemalloc.start()
    try:
        response = import_file(
            ada_client, cells, [_brush_task(_header(6000 * 6000 * 4), 6000, 6000)]
        )
        _, peak = tracemalloc.get_traced_memory()
    finally:
        tracemalloc.stop()
    assert response.status_code == 400
    assert peak < 20 * 1024**2


def test_brushes_of_other_sizes_than_the_image_are_refused():
    area = np.zeros((30, 40), dtype=bool)
    area[2:5, 3:9] = True
    rle = labeling_masks.rle_encode(area)
    with pytest.raises(labeling_masks.MaskError):
        labeling_masks.rle_decode(rle, 41, 30)


def test_masks_above_the_largest_side_are_refused(monkeypatch):
    monkeypatch.setattr(labeling_masks, "MAX_MASK_SIDE", 32)
    area = np.zeros((30, 40), dtype=bool)
    with pytest.raises(labeling_masks.MaskError):
        labeling_masks.rle_decode(labeling_masks.rle_encode(area), 40, 30)
    with pytest.raises(labeling_masks.MaskError):
        labeling_masks.rle_encode(area)


def test_brushes_with_too_many_runs_are_refused(monkeypatch):
    monkeypatch.setattr(labeling_masks, "MAX_RLE_RUNS", 100)
    checkerboard = (np.indices((30, 40)).sum(axis=0) % 2).astype(bool)
    with pytest.raises(labeling_masks.MaskError):
        labeling_masks.rle_encode(checkerboard)
    monkeypatch.setattr(labeling_masks, "MAX_RLE_RUNS", 10_000)
    rle = labeling_masks.rle_encode(checkerboard)
    monkeypatch.setattr(labeling_masks, "MAX_RLE_RUNS", 100)
    with pytest.raises(labeling_masks.MaskError):
        labeling_masks.rle_decode(rle, 40, 30)


@pytest.mark.parametrize("seed", [0, 1, 2])
def test_the_brush_codec_round_trips_any_mask(seed):
    rng = np.random.default_rng(seed)
    height, width = rng.integers(1, 90, size=2)
    area = rng.random((height, width)) < rng.random()
    # Long runs too (longer than the largest run of the code).
    big = np.zeros((300, 300), dtype=bool)
    big[100:, :] = True
    for mask in (area, big, ~big):
        rle = labeling_masks.rle_encode(mask)
        assert (labeling_masks.rle_decode(rle, mask.shape[1], mask.shape[0]) == mask).all()


def test_literal_runs_of_other_tools_are_read():
    # Runs that list each value (repeat bit 0), as other tools may write them: 3 pixels in
    # one literal run of 8 values (index 0: 3 bits) and one of 4 (index 1: 6 bits).
    values = [0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0, 0]
    bits = f"{len(values):032b}" + f"{7:05b}" + "".join(f"{s - 1:04b}" for s in (3, 6, 10, 16))
    bits += "0" + "00" + f"{8 - 1:03b}" + "".join(f"{v:08b}" for v in values[:8])
    bits += "0" + "01" + f"{4 - 1:06b}" + "".join(f"{v:08b}" for v in values[8:])
    bits += "0" * (-len(bits) % 8)
    rle = [int(bits[k : k + 8], 2) for k in range(0, len(bits), 8)]
    assert labeling_masks.rle_decode(rle, 3, 1).tolist() == [[False, True, False]]


def test_the_label_studio_export_is_limited(ada_client, cells, monkeypatch):
    import_file(ada_client, cells, json.loads(json.dumps(_coco_square())))
    monkeypatch.setattr(labeling_masks, "MAX_EXPORT_RLE_BYTES", 3)
    response = ada_client.get(f"/api/labeling/sets/{cells.pk}/download/?format=label-studio")
    assert response.status_code == 400


def _coco_square():
    return {
        "images": [{"id": 1, "file_name": "cell_1.png"}],
        "categories": [{"id": 1, "name": "cell"}],
        "annotations": [
            {"image_id": 1, "category_id": 1, "segmentation": [[2, 2, 20, 2, 20, 20, 2, 20]]}
        ],
    }


# --------------------------------------------------------------------------- #
# M1: "Apply labels" reads only the labels of its own preparation
# --------------------------------------------------------------------------- #


def test_a_viewer_of_a_shared_preparation_cannot_read_other_labels(ada, ada_client):
    from django.contrib.auth import get_user_model

    from brick_dnn_core.models import DataPrep, Project, ProjectMember

    from .labeling_helpers import PASSWORD, client_of, make_prep, make_table_set, put_labels

    shared = make_prep(ada_client)
    secret = make_prep(ada_client)
    label_set = make_table_set(ada_client, secret["id"], key_column="customer")
    put_labels(ada_client, label_set["id"], [{"item": "c1", "value": "leave"}])
    vera = get_user_model().objects.create_user("vera", "vera@example.com", PASSWORD)
    project = Project.objects.create(owner=ada, name="Team")
    ProjectMember.objects.create(project=project, user=vera, role="viewer")
    DataPrep.objects.get(pk=shared["id"]).projects.add(project)
    step = {
        "id": "lab",
        "type": "apply_labels",
        "enabled": True,
        "params": {"label_set": label_set["id"]},
    }
    response = client_of(vera).post(
        f"/api/data/preps/{shared['id']}/preview/", {"steps": [step]}, format="json"
    )
    assert response.status_code in (200, 400), response.data
    if response.status_code == 200:
        report = response.data["steps"][0]
        assert report["status"] != "ok", report
    # Its own preparation reads them.
    own = {**step}
    response = ada_client.post(
        f"/api/data/preps/{secret['id']}/preview/", {"steps": [own]}, format="json"
    )
    assert response.data["steps"][0]["status"] == "ok", response.data["steps"][0]


# --------------------------------------------------------------------------- #
# M2: a shared set can always be taken out of a project
# --------------------------------------------------------------------------- #


@pytest.fixture
def bobs_project(ada, ada_client, images):
    """Ada's images shared in Bob's project, where Ada is an editor; Bob has items."""
    from django.contrib.auth import get_user_model

    from brick_dnn_core.models import LabelAssignment, Project, ProjectMember

    from .labeling_helpers import PASSWORD, client_of

    bob = get_user_model().objects.create_user("bob", "bob@example.com", PASSWORD)
    project = Project.objects.create(owner=bob, name="Bob's parts")
    member = ProjectMember.objects.create(project=project, user=ada, role="editor")
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/share/",
        {"project_id": project.pk, "shared": True},
        format="json",
    )
    assert response.status_code == 200, response.data
    LabelAssignment.objects.create(label_set=images, item="img_07.png", user=bob, assigned_by=ada)
    return {"project": project, "member": member, "bob": client_of(bob)}


def test_the_owner_unshares_after_losing_edit_rights(ada_client, images, bobs_project):
    from brick_dnn_core.models import ProjectMember

    # Demoted without the project's code noticing (an older database, a script).
    ProjectMember.objects.filter(pk=bobs_project["member"].pk).update(role="viewer")
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/share/",
        {"project_id": bobs_project["project"].pk, "shared": False},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert not images.projects.exists()


def test_the_project_owner_removes_a_shared_set(images, bobs_project):
    project = bobs_project["project"]
    url = f"/api/projects/{project.pk}/data/label_set/{images.pk}/"
    assert bobs_project["bob"].delete(url).status_code == 204
    assert not images.projects.exists()


@pytest.mark.parametrize("how", ["leave", "demote"])
def test_leaving_or_demotion_unshares_own_sets_and_drops_assignments(
    ada_client, images, bobs_project, how
):
    from brick_dnn_core.models import LabelAssignment

    project, member = bobs_project["project"], bobs_project["member"]
    url = f"/api/projects/{project.pk}/members/{member.pk}/"
    if how == "leave":
        assert ada_client.delete(url).status_code == 204
    else:
        response = bobs_project["bob"].patch(url, {"role": "viewer"}, format="json")
        assert response.status_code == 200, response.data
    assert not images.projects.exists()
    assert not LabelAssignment.objects.filter(label_set=images).exists()
    assert bobs_project["bob"].get(f"/api/labeling/sets/{images.pk}/").status_code == 404


# --------------------------------------------------------------------------- #
# M3: label jobs are billed, limited and the first to go when memory runs out
# --------------------------------------------------------------------------- #


def _suggest(client, label_set, run):
    return client.post(
        f"/api/labeling/sets/{label_set.pk}/suggest/", {"run_id": str(run.pk)}, format="json"
    )


def test_a_job_stopped_by_its_cpu_limit_is_billed(ada, ada_client, images, fake_model, monkeypatch):
    from brick_dnn_core import labeling_jobs
    from brick_dnn_core.models import LabelJob, UsageRecord

    def busy(job):
        deadline = time.process_time() + 0.05
        while time.process_time() < deadline:
            pass
        labeling_jobs.on_cpu_limit(signal.SIGXCPU, None)

    monkeypatch.setattr(labeling_jobs, "suggest", busy)
    response = _suggest(ada_client, images, finished_run(ada, images))
    assert response.status_code == 202, response.data
    job = LabelJob.objects.get()
    assert job.status == "failed" and "CPU time" in job.message
    assert job.cpu_seconds > 0
    assert UsageRecord.objects.filter(user=ada, kind="prediction").exists()


def test_a_job_whose_process_died_is_billed_from_outside(ada, images):
    from brick_dnn_core import labeling_jobs
    from brick_dnn_core.models import LabelJob, UsageRecord

    job = LabelJob.objects.create(owner=ada, label_set=images, status="running")
    labeling_jobs.finish_lost(job.pk, "The job stopped unexpectedly.", cpu_seconds=12.5)
    job.refresh_from_db()
    assert job.status == "failed" and job.cpu_seconds == 12.5
    record = UsageRecord.objects.get(user=ada, kind="prediction")
    assert record.quantity == pytest.approx(12.5)
    # Once only.
    labeling_jobs.finish_lost(job.pk, "Again.", cpu_seconds=12.5)
    assert UsageRecord.objects.get(user=ada, kind="prediction").quantity == pytest.approx(12.5)


def test_the_worker_reaps_label_jobs_with_their_cpu_time(ada, images, monkeypatch):
    import subprocess
    import sys

    from brick_dnn_core import labeling_jobs

    process = subprocess.Popen(
        [
            sys.executable,
            "-c",
            "import time\nt = time.process_time() + 0.2\nwhile time.process_time() < t: pass",
        ]
    )
    process_done = False
    for _ in range(200):
        process_done, seconds = labeling_jobs.reap(process)
        if process_done:
            break
        time.sleep(0.05)
    assert process_done and seconds >= 0.15


def test_one_job_at_a_time_per_account(ada, ada_client, images, monkeypatch):
    from brick_dnn_core import labeling_jobs
    from brick_dnn_core.models import LabelJob, LabelSet

    from .test_labeling_images import image_bytes, upload, zip_of

    monkeypatch.setattr(labeling_jobs, "check_run", lambda label_set, run: None)
    monkeypatch.setattr(labeling_jobs, "launch", lambda job: None)
    run = finished_run(ada, images)
    assert _suggest(ada_client, images, run).status_code == 202
    other = upload(ada_client, zip_of({"a.png": image_bytes(), "b.png": image_bytes()})).data
    other_set = LabelSet.objects.get(pk=other["id"])
    response = ada_client.post(
        f"/api/labeling/sets/{other_set.pk}/jobs/", {"kind": "groups"}, format="json"
    )
    assert response.status_code == 400 and "already" in response.data["detail"]
    assert LabelJob.objects.count() == 1


def test_without_a_worker_only_a_few_job_processes_run(
    ada, ada_client, images, settings, monkeypatch
):
    from django.contrib.auth import get_user_model

    from brick_dnn_core import labeling_jobs
    from brick_dnn_core.models import LabelJob

    settings.TRAINING_WORKER = False
    settings.LABEL_JOB_PROCESSES = 1
    monkeypatch.setattr(labeling_jobs, "start_process", lambda job: None)
    bob = get_user_model().objects.create_user("bob2", "bob2@example.com", "x-very-secret-1")
    bobs = LabelSet.objects.create(owner=bob, name="Bob's", kind="images")
    LabelJob.objects.create(owner=bob, label_set=bobs, status="running")
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/jobs/", {"kind": "groups"}, format="json"
    )
    assert response.status_code == 400, response.data
    assert "busy" in response.data["detail"]


def test_a_job_may_use_the_plans_cpu_per_run(ada, ada_client, images, monkeypatch):
    from brick_dnn_core import labeling_jobs
    from brick_dnn_core.models import LabelJob, UserProfile

    UserProfile.objects.update_or_create(user=ada, defaults={"cpu_minutes_per_run": 2})
    monkeypatch.setattr(labeling_jobs, "launch", lambda job: None)
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/jobs/", {"kind": "groups"}, format="json"
    )
    assert response.status_code == 202, response.data
    assert LabelJob.objects.get().params["cpu_limit"] == pytest.approx(120)


def test_label_jobs_reserve_compute_for_trainings(ada, images):
    from brick_dnn_core import budgets
    from brick_dnn_core.budgets import Actor
    from brick_dnn_core.models import LabelJob, UserProfile

    UserProfile.objects.update_or_create(user=ada, defaults={"cpu_minutes_per_month": 10})
    LabelJob.objects.create(
        owner=ada, label_set=images, status="running", params={"cpu_limit": 540}
    )
    limit = budgets.run_limit(Actor(ada))
    assert limit.seconds == pytest.approx(60)


def test_the_job_process_lowers_its_priority(monkeypatch, tmp_path):
    from brick_dnn_core import labeling_jobs

    written = {}
    limits = {}
    monkeypatch.setattr(labeling_jobs, "_oom_file", lambda: tmp_path / "oom_score_adj")
    monkeypatch.setattr(
        labeling_jobs.resource, "setrlimit", lambda kind, value: limits.setdefault(kind, value)
    )
    monkeypatch.setattr(
        labeling_jobs.signal, "signal", lambda kind, handler: written.setdefault(kind, handler)
    )
    labeling_jobs.prepare_process(90)
    assert (tmp_path / "oom_score_adj").read_text().strip() == "1000"
    assert limits[labeling_jobs.resource.RLIMIT_CPU][0] == 91
    assert labeling_jobs.resource.RLIMIT_AS in limits
    assert written[signal.SIGXCPU] is labeling_jobs.on_cpu_limit


def test_the_features_of_wide_tables_are_capped(monkeypatch):
    import pandas as pd

    from brick_dnn_core import labeling_ml

    monkeypatch.setattr(labeling_ml, "MAX_FEATURE_CELLS", 1000)
    frame = pd.DataFrame({f"c{i}": [f"v{j % 5}" for j in range(100)] for i in range(30)})
    kinds = {name: "categorical" for name in frame.columns}
    matrix = labeling_ml.feature_matrix(frame, kinds, skip=set())
    assert matrix.shape[0] == 100 and matrix.shape[0] * matrix.shape[1] <= 1000
    assert matrix.dtype == np.float32


# --------------------------------------------------------------------------- #
# M4: heavy work in the web process is bounded
# --------------------------------------------------------------------------- #


def _png(size, mode="RGB"):
    import io

    from PIL import Image

    out = io.BytesIO()
    Image.new(mode, size).save(out, "PNG")
    return out.getvalue()


def _jpeg(size):
    import io

    from PIL import Image

    out = io.BytesIO()
    Image.new("RGB", size, (120, 40, 200)).save(out, "JPEG")
    return out.getvalue()


def test_a_zip_is_opened_once_per_upload(ada_client, monkeypatch):
    import zipfile

    from .test_labeling_images import image_bytes, upload, zip_of

    opened = []
    original = zipfile.ZipFile

    class Counting(original):
        def __init__(self, *args, **kwargs):
            if (args[1] if len(args) > 1 else kwargs.get("mode", "r")) == "r":
                opened.append(1)
            super().__init__(*args, **kwargs)

    monkeypatch.setattr(zipfile, "ZipFile", Counting)
    entries = {f"img_{i:02d}.png": image_bytes() for i in range(15)}
    assert upload(ada_client, zip_of(entries)).status_code == 201
    assert len(opened) <= 2


def test_large_photos_are_stored_smaller_and_other_large_images_refused(ada_client, monkeypatch):
    from brick_dnn_core import labeling_images

    from .test_labeling_images import upload, zip_of

    monkeypatch.setattr(labeling_images, "MAX_PIXELS", 10_000)
    monkeypatch.setattr(labeling_images, "MAX_JPEG_PIXELS", 40_000)
    response = upload(ada_client, zip_of({"photo.jpg": _jpeg((200, 150))}))
    assert response.status_code == 201, response.data
    entry = labeling_images.read_index(response.data["id"])[0]
    assert entry["width"] * entry["height"] <= 10_000 and entry["width"] / entry["height"] == 4 / 3
    assert upload(ada_client, zip_of({"wide.png": _png((120, 100))})).status_code == 400
    assert upload(ada_client, zip_of({"huge.jpg": _jpeg((250, 200))})).status_code == 400


def test_images_for_masks_are_stored_within_the_largest_mask(ada_client, monkeypatch):
    from brick_dnn_core import labeling_images, labeling_masks

    from .test_labeling_images import upload, zip_of

    monkeypatch.setattr(labeling_masks, "MAX_MASK_SIDE", 32)
    response = upload(ada_client, zip_of({"cell.png": _png((80, 60))}), kind="segmentation")
    entry = labeling_images.read_index(response.data["id"])[0]
    assert (entry["width"], entry["height"]) == (32, 24)


def test_an_upload_stops_in_time_and_the_same_file_adds_the_rest(ada_client, settings):
    from .test_labeling_images import image_bytes, upload, zip_of

    settings.LABEL_UPLOAD_SECONDS = 0
    content = zip_of({f"img_{i}.png": image_bytes() for i in range(3)})
    created = upload(ada_client, content)
    assert created.status_code == 201
    assert (created.data["n_items"], created.data["added"]["remaining"]) == (1, 2)
    assert LabelSet.objects.get(pk=created.data["id"]).size_bytes > 0
    more = ada_client.post(
        f"/api/labeling/sets/{created.data['id']}/files/",
        {"file": _upload_file(content)},
        format="multipart",
    )
    assert (more.data["n_items"], more.data["added"]["remaining"]) == (2, 1)


def _upload_file(content, name="parts.zip"):
    from django.core.files.uploadedfile import SimpleUploadedFile

    return SimpleUploadedFile(name, content)


def test_a_failing_image_keeps_what_was_added_counted(ada_client, images):
    from .test_labeling_images import image_bytes, zip_of

    before = LabelSet.objects.get(pk=images.pk)
    content = zip_of({"new_1.png": image_bytes(), "new_2.png": b"not an image"})
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/files/",
        {"file": _upload_file(content)},
        format="multipart",
    )
    assert response.status_code == 400
    after = LabelSet.objects.get(pk=images.pk)
    assert after.n_items == before.n_items + 1 and after.size_bytes > before.size_bytes


def test_the_index_is_read_once_while_it_is_unchanged(ada_client, images, monkeypatch):
    from brick_dnn_core import labeling_images

    calls = []
    real = labeling_images.json

    class Counting:
        dumps = staticmethod(real.dumps)

        @staticmethod
        def loads(text):
            calls.append(1)
            return real.loads(text)

    monkeypatch.setattr(labeling_images, "json", Counting)
    labeling_images._INDEX_CACHE.clear()
    for _ in range(5):
        assert "img_01.png" in labeling_images.index_paths(images)
    assert len(calls) == 1


def test_the_daily_clean_up_removes_what_interrupted_uploads_left(ada, images, label_dirs):
    import os
    from datetime import timedelta

    from django.utils import timezone

    from brick_dnn_core import labeling, labeling_exchange, retention

    old = time.time() - 7 * 3600
    work = labeling.labelsets_dir() / ".upload-abc"
    work.mkdir(parents=True)
    os.utime(work, (old, old))
    fresh = labeling.labelsets_dir() / ".upload-new"
    fresh.mkdir()
    download = labeling_exchange.downloads_dir() / "99-classes-3.zip"
    download.parent.mkdir(parents=True, exist_ok=True)
    download.write_bytes(b"zip")
    os.utime(download, (old - 86400, old - 86400))
    broken = LabelSet.objects.create(owner=ada, name="Broken", kind="images")
    LabelSet.objects.filter(pk=broken.pk).update(created_at=timezone.now() - timedelta(hours=7))
    retention.purge(0, 0)
    assert not work.exists() and fresh.exists() and not download.exists()
    assert not LabelSet.objects.filter(pk=broken.pk).exists()
    assert LabelSet.objects.filter(pk=images.pk).exists()


def test_rules_write_their_suggestions_in_bulk(ada_client, django_assert_max_num_queries):
    from .labeling_helpers import churn_csv, import_table, make_table_set

    source = import_table(ada_client, churn_csv(rows=600, missing_every=2))
    prep = ada_client.post(
        "/api/data/preps/",
        {"name": "Churn", "source": source["id"], "settings": {"target": "churn"}},
        format="json",
    ).data
    label_set = make_table_set(ada_client, prep["id"], key_column="customer")
    rules = [{"value": "leave", "conditions": [{"column": "plan", "op": "==", "value": "pro"}]}]
    with django_assert_max_num_queries(80):
        response = ada_client.put(
            f"/api/labeling/sets/{label_set['id']}/rules/",
            {"rules": rules, "apply": True},
            format="json",
        )
    assert response.status_code == 200, response.data
    assert response.data["suggested"] == 300


def test_polygons_are_limited(ada_client, cells, monkeypatch):
    monkeypatch.setattr(labeling_masks, "MAX_POLYGON_POINTS", 4)
    data = _coco_square()
    data["annotations"][0]["segmentation"] = [[1, 1, 9, 1, 9, 9, 5, 12, 1, 9]]
    assert import_file(ada_client, cells, data).status_code == 400
    monkeypatch.setattr(labeling_masks, "MAX_POLYGON_POINTS", 100)
    monkeypatch.setattr(labeling_masks, "MAX_IMPORT_POINTS", 4)
    assert import_file(ada_client, cells, data).status_code == 400
    monkeypatch.setattr(labeling_masks, "MAX_IMPORT_POINTS", 100)
    monkeypatch.setattr(labeling_masks, "MAX_IMPORT_PIXELS", 100)
    assert import_file(ada_client, cells, data).status_code == 400
    assert not Label.objects.filter(label_set=cells).exists()


def test_downloads_are_made_once_per_version_and_limited(ada_client, images, settings):
    from brick_dnn_core import labeling_exchange

    url = f"/api/labeling/sets/{images.pk}/download/?format=folders"
    first = ada_client.get(url)
    assert first.status_code == 200
    b"".join(first.streaming_content)
    made = list(labeling_exchange.downloads_dir().glob(f"{images.pk}-classes-*.zip"))
    assert len(made) == 1
    stamp = made[0].stat().st_mtime_ns
    b"".join(ada_client.get(url).streaming_content)
    assert made[0].stat().st_ino == made[0].stat().st_ino and made[0].exists()
    assert list(labeling_exchange.downloads_dir().glob(f"{images.pk}-classes-*.zip")) == made
    assert made[0].stat().st_mtime_ns >= stamp
    settings.LABEL_DOWNLOAD_MAX_MB = 0.0001
    from .labeling_helpers import put_labels

    put_labels(ada_client, images.pk, [{"item": "img_09.png", "value": "good"}])
    assert ada_client.get(url).status_code == 400


def test_a_click_on_a_large_image_answers_at_a_smaller_size(ada_client):
    import io

    from PIL import Image, ImageDraw

    from .test_labeling_images import upload, zip_of

    picture = Image.new("RGB", (2400, 1800), (20, 20, 20))
    ImageDraw.Draw(picture).ellipse([800, 600, 1600, 1400], fill=(240, 200, 30))
    out = io.BytesIO()
    picture.save(out, "PNG")
    created = upload(ada_client, zip_of({"big.png": out.getvalue()}), kind="segmentation").data
    response = ada_client.post(
        f"/api/labeling/sets/{created['id']}/click-mask/",
        {"item": "big.png", "points": [{"x": 1200, "y": 1000}]},
        format="json",
    )
    assert response.status_code == 200, response.data
    assert (response.data["width"], response.data["height"]) == (1024, 768)


def test_a_long_merge_of_mask_classes_goes_on_when_asked_again(ada_client, cells, monkeypatch):
    for item in ("cell_1.png", "cell_2.png"):
        data = _coco_square()
        data["images"][0]["file_name"] = item
        assert import_file(ada_client, cells, data).status_code == 200
    ada_client.patch(
        f"/api/labeling/sets/{cells.pk}/",
        {"classes": [*LabelSet.objects.get(pk=cells.pk).classes, {"name": "other"}]},
        format="json",
    )
    monkeypatch.setattr(labeling_masks, "MERGE_SECONDS", 0)
    url = f"/api/labeling/sets/{cells.pk}/"
    merge = {"merge": {"from": "cell", "into": "other"}}
    first = ada_client.patch(url, merge, format="json")
    assert first.status_code == 400 and "Merge again" in first.data["detail"]
    assert "cell" in [c["name"] for c in LabelSet.objects.get(pk=cells.pk).classes]
    second = ada_client.patch(url, merge, format="json")
    assert second.status_code == 200, second.data
    label_set = LabelSet.objects.get(pk=cells.pk)
    assert "cell" not in [c["name"] for c in label_set.classes]
    other = labeling_masks.class_ids(label_set)["other"]
    for item in ("cell_1.png", "cell_2.png"):
        assert (labeling_masks.read_mask(label_set, item) == other).any()


# --------------------------------------------------------------------------- #
# M5: the REST API with a token follows the approval rules
# --------------------------------------------------------------------------- #


def _rest_agent(user, rule):
    token, key = api_tokens.create_token(user, "Script")
    approvals.set_rule(user, rule, token=token)
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {key}")
    return client


def test_a_token_cannot_delete_or_share_a_set_without_approval(ada, images):
    from brick_dnn_core.models import Project

    client = _rest_agent(ada, ASKS)
    assert client.delete(f"/api/labeling/sets/{images.pk}/").status_code == 403
    assert LabelSet.objects.filter(pk=images.pk).exists()
    project = Project.objects.create(owner=ada, name="Team")
    response = client.post(
        f"/api/labeling/sets/{images.pk}/share/",
        {"project_id": project.pk, "shared": True},
        format="json",
    )
    assert response.status_code == 403 and not images.projects.exists()
    # Without those switches the token may.
    free = _rest_agent(ada, approvals.Rule())
    assert free.delete(f"/api/labeling/sets/{images.pk}/").status_code == 204


def test_a_token_cannot_start_compute_above_its_limit(ada, images, monkeypatch):
    from brick_dnn_core import labeling_jobs
    from brick_dnn_core.models import LabelJob

    monkeypatch.setattr(labeling_jobs, "check_run", lambda label_set, run: None)
    monkeypatch.setattr(labeling_jobs, "launch", lambda job: None)
    client = _rest_agent(ada, approvals.Rule(training_cpu_minutes=0))
    run = finished_run(ada, images)
    response = client.post(
        f"/api/labeling/sets/{images.pk}/suggest/", {"run_id": str(run.pk)}, format="json"
    )
    assert response.status_code == 403, response.data
    response = client.post(
        f"/api/labeling/sets/{images.pk}/jobs/", {"kind": "groups"}, format="json"
    )
    assert response.status_code == 403, response.data
    assert not LabelJob.objects.exists()
    generous = _rest_agent(ada, approvals.Rule(training_cpu_minutes=600))
    response = generous.post(
        f"/api/labeling/sets/{images.pk}/jobs/", {"kind": "groups"}, format="json"
    )
    assert response.status_code == 202, response.data


# --------------------------------------------------------------------------- #
# Low findings
# --------------------------------------------------------------------------- #


def test_l1_practice_sets_are_few_and_count_as_storage(ada, ada_client):
    from brick_dnn_core import budgets

    first = ada_client.post("/api/labeling/sets/", {"practice": True}, format="json")
    assert first.status_code == 201 and first.data["size_bytes"] > 0
    assert budgets.storage_used(ada)["label_sets"] == first.data["size_bytes"]
    assert (
        ada_client.post("/api/labeling/sets/", {"practice": True}, format="json").status_code == 201
    )
    third = ada_client.post("/api/labeling/sets/", {"practice": True}, format="json")
    assert third.status_code == 400 and "practice" in third.data["detail"]


def test_l2_spreading_suggestions_follow_the_plan_limit(ada, ada_client, images, monkeypatch):
    from brick_dnn_core import budgets
    from brick_dnn_core.models import LabelJob

    monkeypatch.setattr(
        budgets, "plan_limit", lambda user, name: 3 if name == "label_suggest_items" else None
    )
    response = ada_client.post(
        f"/api/labeling/sets/{images.pk}/jobs/",
        {"kind": "semi", "method": "spreading", "embedding": "pixels"},
        format="json",
    )
    assert response.status_code == 403, response.data
    assert response.data["code"] == "plan_limit_exceeded"
    assert not LabelJob.objects.exists()


def test_l3_only_the_owner_sees_which_trainings_can_suggest(ada_client, images, bobs_project):
    url = f"/api/labeling/sets/{images.pk}/suggest/"
    assert ada_client.get(url).status_code == 200
    assert bobs_project["bob"].get(url).status_code == 403


def test_l4_an_approval_confirms_what_it_showed(ada, ada_client, agent, images):
    Label.objects.create(
        label_set=images, item="img_05.png", value="good", state="suggested", source="agent"
    )
    Label.objects.create(
        label_set=images, item="img_06.png", value="scratch", state="suggested", source="agent"
    )
    held = mcp(agent, "confirm_labels", {"id": images.pk, "items": ["img_05.png", "img_06.png"]})
    approval = ApprovalRequest.objects.get(pk=held["structuredContent"]["approval"]["id"])
    assert "good" in approval.summary and "scratch" in approval.summary
    # The agent changes a suggestion while the user looks at the request.
    Label.objects.filter(item="img_05.png").update(value="scratch")
    response = ada_client.post(f"/api/approvals/{approval.pk}/approve/", {}, format="json")
    assert response.status_code == 200, response.data
    assert Label.objects.get(item="img_05.png").state == "suggested"
    assert Label.objects.get(item="img_06.png").state == "confirmed"


def test_l4_arguments_are_checked_before_asking(ada, agent, images):
    for arguments in (
        {"items": "img_05.png"},
        {"min_confidence": 2},
        {"rename": {"from": "nope", "to": "x"}},
        {"merge": {"from": "good", "into": "good"}},
        {"items": ["img_05.png"]},  # no suggestion to confirm
    ):
        result = mcp(agent, "confirm_labels", {"id": images.pk, **arguments})
        assert result["isError"] is True, arguments
    assert not ApprovalRequest.objects.exists()


def test_l5_editors_cannot_add_classes(images, bobs_project, ada_client):
    from .labeling_helpers import put_labels

    bob = bobs_project["bob"]
    images.projects.add(bobs_project["project"])  # (already shared)
    response = put_labels(bob, images.pk, [{"item": "img_09.png", "value": "dent"}])
    assert response.status_code == 400
    content = b"item,value\nimg_09.png,dent\n"
    response = bob.post(
        f"/api/labeling/sets/{images.pk}/import/",
        {"file": _upload_file(content, "labels.csv"), "state": "suggested"},
        format="multipart",
    )
    assert response.status_code == 400
    assert "dent" not in [c["name"] for c in LabelSet.objects.get(pk=images.pk).classes]
    # Classes of the set are fine.
    assert put_labels(bob, images.pk, [{"item": "img_09.png", "value": "good"}]).status_code == 200


def test_l5_editors_cannot_add_classes_to_tables_or_masks(ada, ada_client, cells):
    from django.contrib.auth import get_user_model

    from brick_dnn_core.models import Project, ProjectMember

    from .labeling_helpers import PASSWORD, client_of, make_prep, make_table_set, put_labels

    bob = get_user_model().objects.create_user("bob", "bob@example.com", PASSWORD)
    project = Project.objects.create(owner=ada, name="Team")
    ProjectMember.objects.create(project=project, user=bob, role="editor")
    prep = make_prep(ada_client)
    table = make_table_set(ada_client, prep["id"], key_column="customer")
    for set_id in (table["id"], cells.pk):
        LabelSet.objects.get(pk=set_id).projects.add(project)
    response = put_labels(client_of(bob), table["id"], [{"item": "c1", "value": "unsure"}])
    assert response.status_code == 400
    rules = [{"value": "maybe", "conditions": [{"column": "plan", "op": "==", "value": "pro"}]}]
    response = client_of(bob).put(
        f"/api/labeling/sets/{table['id']}/rules/", {"rules": rules, "apply": True}, format="json"
    )
    assert response.status_code == 400
    response = import_file(client_of(bob), cells, _coco_square())  # the class "cell" exists
    assert response.status_code == 200, response.data
    data = _coco_square()
    data["categories"][0]["name"] = "nucleus"
    assert import_file(client_of(bob), cells, data).status_code == 400


def test_l6_masks_count_against_the_storage(ada, ada_client, cells, monkeypatch):
    from brick_dnn_core import budgets

    def full(user, adding=0):
        if adding > 0:
            raise budgets.StorageQuotaExceeded("Your storage is full.")

    monkeypatch.setattr(budgets, "check_storage", full)
    response = import_file(ada_client, cells, _coco_square())
    assert response.status_code in (400, 403, 413), response.data
    assert not Label.objects.filter(label_set=cells).exists()
    assert not list((labeling_masks.mask_path(cells, "cell_1.png")).parent.glob("*.png"))


def test_l7_the_file_list_of_the_masks_zip_holds_no_formulas(ada_client):
    import io
    import zipfile

    from .test_labeling_images import image_bytes, upload, zip_of

    created = upload(
        ada_client, zip_of({"=cmd.png": image_bytes(size=(40, 30))}), kind="segmentation"
    ).data
    label_set = LabelSet.objects.get(pk=created["id"])
    ada_client.patch(
        f"/api/labeling/sets/{label_set.pk}/", {"classes": [{"name": "cell"}]}, format="json"
    )
    data = _coco_square()
    data["images"][0]["file_name"] = "=cmd.png"
    assert import_file(ada_client, label_set, data).status_code == 200
    response = ada_client.get(f"/api/labeling/sets/{label_set.pk}/download/?format=masks")
    archive = zipfile.ZipFile(io.BytesIO(b"".join(response.streaming_content)))
    assert "'=cmd.png" in archive.read("files.csv").decode()


def test_l8_a_signed_link_opens_only_its_own_image(ada_client, images):
    page = ada_client.get(f"/api/labeling/sets/{images.pk}/items/?state=all").data["items"]
    link = page[0]["image"]
    assert ada_client.get(link).status_code == 200
    other = link.replace(page[0]["item"], page[1]["item"])
    assert ada_client.get(other).status_code == 404


def test_l9_job_errors_say_nothing_about_the_server(
    ada, ada_client, images, fake_model, monkeypatch
):
    from brick_dnn_core import labeling_jobs
    from brick_dnn_core.models import LabelJob

    def broken(job):
        raise RuntimeError("cannot open /srv/brickdnn/training/runs/123/weights.pt")

    monkeypatch.setattr(labeling_jobs, "suggest", broken)
    _suggest(ada_client, images, finished_run(ada, images))
    job = LabelJob.objects.get()
    assert (
        job.status == "failed" and "/srv" not in job.message and "RuntimeError" not in job.message
    )
    assert labeling_jobs.public_text("No file /srv/a/b.csv here") == "No file … here"


# --------------------------------------------------------------------------- #
# German messages of the server
# --------------------------------------------------------------------------- #


def test_labeling_messages_come_in_the_language_of_the_app(ada, ada_client, images):
    from brick_dnn_core import labeling_jobs
    from brick_dnn_core.models import LabelJob

    german = {"HTTP_ACCEPT_LANGUAGE": "de"}
    response = ada_client.get("/api/labeling/sets/999999/", **german)
    assert response.data["detail"] == "Diesen Bestand gibt es nicht (mehr)."
    labels = [{"item": f"img_{i}", "action": "set", "value": "good"} for i in range(501)]
    response = ada_client.put(
        f"/api/labeling/sets/{images.pk}/labels/", {"labels": labels}, format="json", **german
    )
    assert response.data["detail"] == "Höchstens 500 Kennzeichnungen pro Anfrage."
    # Stored in English, shown in the language of whoever looks.
    job = LabelJob.objects.create(
        owner=ada, label_set=images, status="failed", message=labeling_jobs.LOST_MESSAGE
    )
    response = ada_client.get(f"/api/labeling/jobs/{job.pk}/", **german)
    assert response.data["message"].startswith("Die Berechnung hat unerwartet aufgehört.")
    assert (
        ada_client.get(f"/api/labeling/jobs/{job.pk}/")
        .data["message"]
        .startswith("The job stopped")
    )


# --------------------------------------------------------------------------- #
# Smaller gaps: MCP tools and shared label sets
# --------------------------------------------------------------------------- #


def test_assistants_see_shared_sets_with_what_the_role_allows(ada, images, bobs_project):
    from django.contrib.auth import get_user_model

    from brick_dnn_core.models import ProjectMember

    bob = get_user_model().objects.get(username="bob")
    bobs_agent = agent_of(bob)
    listed = mcp(bobs_agent, "list_label_sets", {})["structuredContent"]["label_sets"]
    assert [(s["id"], s["role"], s["owner"]) for s in listed] == [(images.pk, "editor", "ada")]
    assert mcp(bobs_agent, "get_label_set", {"id": images.pk}).get("isError") is None
    proposal = {"id": images.pk, "labels": [{"item": "img_09.png", "value": "good"}]}
    assert mcp(bobs_agent, "propose_labels", proposal)["structuredContent"]["proposed"] == 1
    # Confirming waits for Bob's approval; renaming a class is for the owner only.
    held = mcp(bobs_agent, "confirm_labels", {"id": images.pk, "items": ["img_09.png"]})
    assert held["structuredContent"]["approval_required"] is True
    renamed = mcp(
        bobs_agent, "confirm_labels", {"id": images.pk, "rename": {"from": "good", "to": "ok"}}
    )
    assert renamed["isError"] is True and "owner" in renamed["content"][0]["text"]
    assert mcp(bobs_agent, "delete_label_set", {"id": images.pk})["isError"] is True
    assert LabelSet.objects.filter(pk=images.pk).exists()
    # A viewer reads, never proposes.
    ProjectMember.objects.create(
        project=bobs_project["project"],
        user=get_user_model().objects.create_user("vera", "vera@example.com", "x-very-secret-1"),
        role="viewer",
    )
    veras_agent = agent_of(get_user_model().objects.get(username="vera"))
    assert mcp(veras_agent, "get_label_items", {"id": images.pk}).get("isError") is None
    assert mcp(veras_agent, "propose_labels", proposal)["isError"] is True


def test_masks_are_counted_per_class(ada_client, cells):
    assert import_file(ada_client, cells, _coco_square()).status_code == 200
    data = ada_client.get(f"/api/labeling/sets/{cells.pk}/").data
    assert data["class_counts"] == {"cell": 1}
    # Masks saved before their classes were kept are read once.
    Label.objects.filter(label_set=cells).update(mask_classes=None)
    assert ada_client.get(f"/api/labeling/sets/{cells.pk}/").data["class_counts"] == {"cell": 1}
    # A class no mask holds can be removed; one that a mask holds cannot.
    classes = LabelSet.objects.get(pk=cells.pk).classes
    url = f"/api/labeling/sets/{cells.pk}/"
    without_background = [c for c in classes if c["name"] != "background"]
    assert ada_client.patch(url, {"classes": without_background}, format="json").status_code == 200
    without_cell = [c for c in without_background if c["name"] != "cell"]
    assert ada_client.patch(url, {"classes": without_cell}, format="json").status_code == 400
