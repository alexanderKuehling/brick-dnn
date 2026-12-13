"""Masks (labeling concept 5.5, phase D): COCO and Label Studio in, Label Studio and a ZIP of
images and masks out (L13); the editor's masks (L12)."""

from __future__ import annotations

import io
import json
import zipfile

import numpy as np
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from brick_dnn_core import labeling_masks
from brick_dnn_core.models import Label, LabelSet

from .test_labeling_images import image_bytes, upload, zip_of

pytestmark = pytest.mark.django_db


@pytest.fixture
def cells(ada_client):
    entries = {f"cell_{i}.png": image_bytes((30 * i, 90, 90), size=(40, 30)) for i in range(4)}
    created = upload(ada_client, zip_of(entries), kind="segmentation").data
    response = ada_client.patch(
        f"/api/labeling/sets/{created['id']}/",
        {"classes": [{"name": "background"}, {"name": "cell"}]},
        format="json",
    )
    assert response.status_code == 200, response.data
    return LabelSet.objects.get(pk=created["id"])


def import_file(client, label_set, data, state="confirmed", name="masks.json"):
    return client.post(
        f"/api/labeling/sets/{label_set.pk}/import/",
        {
            "file": SimpleUploadedFile(name, json.dumps(data).encode()),
            "state": state,
        },
        format="multipart",
    )


def coco(file_name="cell_1.png"):
    return {
        "images": [{"id": 7, "file_name": f"some/folder/{file_name}", "width": 40, "height": 30}],
        "categories": [{"id": 3, "name": "cell"}, {"id": 4, "name": "nucleus"}],
        "annotations": [
            {
                "id": 1,
                "image_id": 7,
                "category_id": 3,
                "segmentation": [[5, 5, 25, 5, 25, 20, 5, 20]],
            },
            {"id": 2, "image_id": 7, "category_id": 4, "segmentation": [[10, 10, 14, 10, 14, 14]]},
            {
                "id": 3,
                "image_id": 7,
                "category_id": 3,
                "segmentation": {"counts": "abc", "size": [30, 40]},
            },
        ],
    }


def test_coco_polygons_become_masks_with_open_pixels(ada_client, cells):
    response = import_file(ada_client, cells, coco())
    assert response.status_code == 200, response.data
    assert response.data["imported"] == 1 and response.data["without_value"] == 1
    cells.refresh_from_db()
    ids = labeling_masks.class_ids(cells)
    assert "nucleus" in ids
    pixels = labeling_masks.read_mask(cells, "cell_1.png")
    assert pixels.shape == (30, 40)
    assert (
        pixels[0, 0] == 255 and pixels[15, 20] == ids["cell"] and pixels[11, 12] == ids["nucleus"]
    )
    label = Label.objects.get(label_set=cells, item="cell_1.png")
    assert (label.state, label.source, label.has_mask) == ("confirmed", "import", True)
    assert cells.size_bytes > 0


def test_suggested_masks_never_replace_confirmed_ones(ada_client, cells):
    import_file(ada_client, cells, coco())
    before = labeling_masks.read_mask(cells, "cell_1.png").copy()
    data = coco()
    data["annotations"][0]["segmentation"] = [[0, 0, 39, 0, 39, 29, 0, 29]]
    response = import_file(ada_client, cells, data, state="suggested")
    assert response.data["kept_confirmed"] == 1
    assert (labeling_masks.read_mask(cells, "cell_1.png") == before).all()


def test_label_studio_brushes_go_out_and_come_back(ada_client, cells):
    import_file(ada_client, cells, coco())
    exported = ada_client.get(f"/api/labeling/sets/{cells.pk}/download/?format=label-studio")
    assert exported.status_code == 200
    tasks = json.loads(
        b"".join(exported.streaming_content) if exported.streaming else exported.content
    )
    task = next(t for t in tasks if t["data"]["image"] == "cell_1.png")
    assert {r["value"]["brushlabels"][0] for r in task["annotations"][0]["result"]} == {
        "cell",
        "nucleus",
    }
    # Into a second set with the same images.
    entries = {f"cell_{i}.png": image_bytes((30 * i, 90, 90), size=(40, 30)) for i in range(4)}
    other = LabelSet.objects.get(
        pk=upload(ada_client, zip_of(entries), kind="segmentation").data["id"]
    )
    response = import_file(ada_client, other, tasks)
    assert response.status_code == 200, response.data
    other.refresh_from_db()
    cells.refresh_from_db()
    original = labeling_masks.read_mask(cells, "cell_1.png")
    copied = labeling_masks.read_mask(other, "cell_1.png")
    names = {v: k for k, v in labeling_masks.class_ids(cells).items()}
    again = labeling_masks.class_ids(other)
    expected = np.vectorize(lambda v: 255 if v == 255 else again[names[v]])(original)
    assert (copied == expected).all()


def test_label_studio_polygons_in_percent(ada_client, cells):
    tasks = [
        {
            "data": {"image": "/data/upload/1/a1b2c3-cell_2.png"},
            "annotations": [
                {
                    "result": [
                        {
                            "type": "polygonlabels",
                            "original_width": 40,
                            "original_height": 30,
                            "value": {
                                "points": [[0, 0], [50, 0], [50, 50], [0, 50]],
                                "polygonlabels": ["cell"],
                            },
                        }
                    ]
                }
            ],
        }
    ]
    assert import_file(ada_client, cells, tasks).data["imported"] == 1
    pixels = labeling_masks.read_mask(cells, "cell_2.png")
    assert pixels[5, 5] == labeling_masks.class_ids(cells)["cell"] and pixels[25, 35] == 255


def test_rle_round_trip():
    area = np.zeros((30, 40), dtype=bool)
    area[3:17, 8:31] = True
    area[20, 1] = True
    assert (labeling_masks.rle_decode(labeling_masks.rle_encode(area), 40, 30) == area).all()


def test_the_masks_zip_is_a_segmentation_dataset(ada_client, cells):
    assert (
        ada_client.get(f"/api/labeling/sets/{cells.pk}/download/?format=masks").status_code == 400
    )
    import_file(ada_client, cells, coco())
    response = ada_client.get(f"/api/labeling/sets/{cells.pk}/download/?format=masks")
    assert response.status_code == 200
    archive = zipfile.ZipFile(io.BytesIO(b"".join(response.streaming_content)))
    names = set(archive.namelist())
    assert {"images/00000.png", "masks/00000.png", "classes.txt"} <= names
    with Image.open(io.BytesIO(archive.read("masks/00000.png"))) as mask:
        assert mask.mode == "P" and mask.size == (40, 30)


def test_masks_of_others_are_not_found_and_bad_files_are_refused(ada_client, mallory_client, cells):
    assert import_file(mallory_client, cells, coco()).status_code == 404
    url = f"/api/labeling/sets/{cells.pk}/download/?format=masks"
    assert mallory_client.get(url).status_code == 404
    bad = coco("../../../etc/passwd")
    # A path outside the set names no image: every annotation of it is skipped.
    assert import_file(ada_client, cells, bad).data["unknown_items"] == 3
    assert import_file(ada_client, cells, {"images": []}, name="x.json").status_code in (200, 400)
    response = ada_client.post(
        f"/api/labeling/sets/{cells.pk}/import/",
        {"file": SimpleUploadedFile("x.csv", b"item,value\n"), "state": "confirmed"},
        format="multipart",
    )
    assert response.status_code == 400


def paint(client, label_set, item, pixels):
    import base64

    pixels = np.asarray(pixels, dtype=np.uint8)
    return client.put(
        f"/api/labeling/sets/{label_set.pk}/mask/",
        {
            "item": item,
            "width": pixels.shape[1],
            "height": pixels.shape[0],
            "data": base64.b64encode(pixels.tobytes()).decode(),
        },
        format="json",
    )


def test_the_editor_saves_a_painted_mask(ada_client, cells):
    ids = labeling_masks.class_ids(cells)
    pixels = np.full((30, 40), 255)
    pixels[2:8, 3:9] = ids["cell"]  # a few strokes are a mask
    response = paint(ada_client, cells, "cell_0.png", pixels)
    assert response.status_code == 200, response.data
    assert response.data["label"]["has_mask"] and response.data["label"]["state"] == "confirmed"
    assert (labeling_masks.read_mask(cells, "cell_0.png") == pixels).all()
    read = ada_client.get(f"/api/labeling/sets/{cells.pk}/mask/?item=cell_0.png").data
    assert (read["width"], read["height"]) == (40, 30) and read["data"]
    # Wrong size, unknown values, other users, API tokens.
    assert paint(ada_client, cells, "cell_0.png", np.zeros((10, 10))).status_code == 400
    assert paint(ada_client, cells, "cell_0.png", np.full((30, 40), 9)).status_code == 400
    assert paint(ada_client, cells, "../secret.png", pixels).status_code == 404


def test_others_cannot_paint(mallory_client, cells):
    assert paint(mallory_client, cells, "cell_0.png", np.full((30, 40), 255)).status_code == 404


def test_confirmed_masks_become_a_segmentation_dataset(ada_client, cells):
    from brick_dnn_core.models import Dataset

    url = f"/api/labeling/sets/{cells.pk}/export/"
    assert ada_client.post(url, {}, format="json").status_code == 400
    ids = labeling_masks.class_ids(cells)
    for i in range(4):
        pixels = np.full((30, 40), ids["background"])
        pixels[5 : 10 + i, 5:20] = ids["cell"]
        paint(ada_client, cells, f"cell_{i}.png", pixels)
    response = ada_client.post(url, {}, format="json")
    assert response.status_code == 201, response.data
    dataset = Dataset.objects.get(pk=response.data["id"])
    assert dataset.kind == "segmentation" and dataset.label_set_id == cells.pk
    assert dataset.info["class_names"][:2] == ["background", "cell"]
    assert ada_client.post(url, {}, format="json").data["reused"] is True


def test_a_segmentation_network_suggests_masks(ada_client, cells, monkeypatch):
    import base64

    from brick_dnn_core import labeling_jobs
    from brickdnn.training import inference, predict

    def fake_load(path):
        def run(request):
            out = io.BytesIO()
            picture = np.zeros((16, 16), dtype=np.uint8)
            picture[:8] = 1
            Image.fromarray(picture, mode="L").save(out, format="PNG")
            png = base64.b64encode(out.getvalue()).decode()
            return {"masks": [{"png": png} for _ in request["images"]]}

        return run

    monkeypatch.setattr(predict, "load", fake_load)
    monkeypatch.setattr(inference, "image_request", lambda preprocessing: {})
    monkeypatch.setattr(labeling_jobs, "_class_names", lambda run: ["background", "cell"])
    monkeypatch.setattr(labeling_jobs, "_preprocessing", lambda run: {})

    import uuid

    from brick_dnn_core.models import TrainingRun

    run = TrainingRun.objects.create(
        id=uuid.uuid4(),
        owner=cells.owner,
        name="U-Net",
        status="completed",
        plan={"targets": [{"kind": "mask"}]},
    )
    result = labeling_masks.suggest_masks(cells, run, ["cell_1.png", "cell_2.png"], None)
    assert result["suggested"] == 2
    pixels = labeling_masks.read_mask(cells, "cell_2.png")
    ids = labeling_masks.class_ids(cells)
    assert pixels[0, 0] == ids["cell"] and pixels[29, 39] == ids["background"]
    label = Label.objects.get(label_set=cells, item="cell_2.png")
    assert (label.state, label.source, label.origin) == ("suggested", "model", "U-Net")


@pytest.fixture
def disc(ada_client):
    """A bright disc on a dark background, and a dark square."""
    from PIL import ImageDraw

    picture = Image.new("RGB", (80, 60), (30, 30, 40))
    draw = ImageDraw.Draw(picture)
    draw.ellipse([10, 10, 40, 40], fill=(230, 120, 60))
    draw.rectangle([55, 15, 72, 45], fill=(20, 200, 90))
    out = io.BytesIO()
    picture.save(out, format="PNG")
    created = upload(ada_client, zip_of({"disc.png": out.getvalue()}), kind="segmentation").data
    return LabelSet.objects.get(pk=created["id"])


def click(client, label_set, points):
    return client.post(
        f"/api/labeling/sets/{label_set.pk}/click-mask/",
        {"item": "disc.png", "points": points},
        format="json",
    )


def test_a_click_finds_the_object_up_to_its_edge(ada_client, disc):
    import base64

    response = click(ada_client, disc, [{"x": 25, "y": 25, "positive": True}])
    assert response.status_code == 200, response.data
    assert (response.data["width"], response.data["height"]) == (80, 60)
    region = np.frombuffer(base64.b64decode(response.data["data"]), dtype=np.uint8).reshape(60, 80)
    assert region[25, 25] == 1 and region[12 + 13, 25] == 1  # inside the disc
    assert region[5, 5] == 0 and region[30, 63] == 0  # background and the square
    inside = region.sum()
    assert 0.7 * np.pi * 15**2 < inside < 1.4 * np.pi * 15**2
    # A click outside keeps the square out even when clicked in too.
    both = click(
        ada_client,
        disc,
        [{"x": 25, "y": 25}, {"x": 63, "y": 30}, {"x": 48, "y": 30, "positive": False}],
    )
    region = np.frombuffer(base64.b64decode(both.data["data"]), dtype=np.uint8).reshape(60, 80)
    assert region[30, 63] == 1 and region[30, 48] == 0


def test_clicks_are_checked(ada_client, mallory_client, disc):
    assert click(mallory_client, disc, [{"x": 1, "y": 1}]).status_code == 404
    assert click(ada_client, disc, []).status_code == 400
    assert click(ada_client, disc, [{"x": 500, "y": 1}]).status_code == 400
    assert click(ada_client, disc, [{"x": 5, "y": 5, "positive": False}]).status_code == 400
