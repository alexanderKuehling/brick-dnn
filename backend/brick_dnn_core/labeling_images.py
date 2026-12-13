"""The images of a label set (labeling.py): stored files, their index and thumbnails."""

from __future__ import annotations

import json
from typing import Any

from .models import LabelSet

INDEX_FILE = "index.json"


def read_index(label_set: LabelSet) -> list[dict[str, Any]]:
    """``[{"path", "width", "height", "bytes"}]`` of the images, sorted by path."""
    from .labeling import set_dir

    try:
        data = json.loads((set_dir(label_set.pk) / INDEX_FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    return data if isinstance(data, list) else []


def image_entries(label_set: LabelSet, items: list[str]) -> dict[str, dict[str, Any]]:
    """What a listing shows of each image besides its label."""
    index = {entry["path"]: entry for entry in read_index(label_set)}
    return {
        item: {"width": index[item].get("width"), "height": index[item].get("height")}
        for item in items
        if item in index
    }
