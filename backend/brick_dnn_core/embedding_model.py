"""A pretrained model that describes photos as vectors, for the groups of labeling (phase E).

**DINOv2 ViT-S/14** (Meta AI, Apache License 2.0; Oquab et al., "DINOv2: Learning Robust
Visual Features without Supervision", 2023): a vision transformer of 21 million parameters
trained without labels. Its class token (384 numbers) describes an image; similar photos get
similar vectors, which makes much better groups for photos than small pixels.

- **Not baked in.** The weights (about 85 MB) are downloaded once on the server by
  ``manage.py fetch_embedding_model`` from ``BRICKDNN_EMBEDDING_MODEL_URL`` (the official
  checkpoint by default) into ``DATA_DIR/models/`` (a volume), and used only if their SHA-256
  equals ``BRICKDNN_EMBEDDING_MODEL_SHA256``. Without them, groups use the user's own
  trainings or the pixels (labeling_ml.py), as before. CI and the tests never download them.
- **No new library.** The architecture below is plain PyTorch (the training's own
  dependency) and reads the checkpoint's state dict as published.
- **Within the worker.** Inference only, one batch of :data:`BATCH` images at 224 × 224 at a
  time, on the CPU, in the process of a label job (lowest priority of the queue): about
  200 MB of memory next to the 85 MB of weights. The vectors of an image are kept in
  ``labelsets/<id>/embeddings.npz`` and computed once.
"""

from __future__ import annotations

import hashlib
import math
from pathlib import Path
from typing import Any

from django.conf import settings

NAME = "DINOv2 ViT-S/14"
LICENSE = "Apache License 2.0"
FILE = "dinov2_vits14_pretrain.pth"
SIDE = 224
BATCH = 16
DIMENSIONS = 384
CACHE = "embeddings.npz"


class ModelError(RuntimeError):
    """The model is not set up or does not load; the message is for the operator or user."""


def model_path() -> Path:
    return Path(settings.DATA_DIR) / "models" / FILE


def pinned_checksum() -> str:
    return str(getattr(settings, "EMBEDDING_MODEL_SHA256", "") or "").strip().lower()


def file_checksum(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(1 << 20), b""):
            digest.update(block)
    return digest.hexdigest()


def available() -> bool:
    """Whether the weights are there and match the pinned checksum (checked once per
    process)."""
    global _checked
    path = model_path()
    if not pinned_checksum() or not path.is_file():
        return False
    key = (str(path), path.stat().st_size, path.stat().st_mtime, pinned_checksum())
    if _checked is None or _checked[0] != key:
        _checked = (key, file_checksum(path) == pinned_checksum())
    return _checked[1]


_checked: tuple[Any, bool] | None = None
_model: Any = None


# --------------------------------------------------------------------------- #
# The architecture (ViT-S/14 as in the DINOv2 repository, inference only)
# --------------------------------------------------------------------------- #


def build(depth: int = 12, width: int = DIMENSIONS, heads: int = 6, patch: int = 14):
    import torch
    from torch import nn

    class Attention(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.qkv = nn.Linear(width, width * 3)
            self.proj = nn.Linear(width, width)

        def forward(self, x):
            b, n, _ = x.shape
            qkv = self.qkv(x).reshape(b, n, 3, heads, width // heads).permute(2, 0, 3, 1, 4)
            out = nn.functional.scaled_dot_product_attention(qkv[0], qkv[1], qkv[2])
            return self.proj(out.transpose(1, 2).reshape(b, n, width))

    class Mlp(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.fc1 = nn.Linear(width, width * 4)
            self.fc2 = nn.Linear(width * 4, width)

        def forward(self, x):
            return self.fc2(nn.functional.gelu(self.fc1(x)))

    class Scale(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.gamma = nn.Parameter(torch.ones(width))

        def forward(self, x):
            return x * self.gamma

    class Block(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.norm1 = nn.LayerNorm(width, eps=1e-6)
            self.attn = Attention()
            self.ls1 = Scale()
            self.norm2 = nn.LayerNorm(width, eps=1e-6)
            self.mlp = Mlp()
            self.ls2 = Scale()

        def forward(self, x):
            x = x + self.ls1(self.attn(self.norm1(x)))
            return x + self.ls2(self.mlp(self.norm2(x)))

    class PatchEmbed(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.proj = nn.Conv2d(3, width, kernel_size=patch, stride=patch)

        def forward(self, x):
            return self.proj(x).flatten(2).transpose(1, 2)

    class Vit(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.patch_embed = PatchEmbed()
            self.cls_token = nn.Parameter(torch.zeros(1, 1, width))
            self.pos_embed = nn.Parameter(torch.zeros(1, 1 + 37 * 37, width))
            self.mask_token = nn.Parameter(torch.zeros(1, width))
            self.blocks = nn.ModuleList(Block() for _ in range(depth))
            self.norm = nn.LayerNorm(width, eps=1e-6)

        def positions(self, grid: int):
            cls, rest = self.pos_embed[:, :1], self.pos_embed[:, 1:]
            side = int(math.sqrt(rest.shape[1]))
            if side == grid:
                return self.pos_embed
            rest = rest.reshape(1, side, side, width).permute(0, 3, 1, 2)
            rest = nn.functional.interpolate(rest, size=(grid, grid), mode="bicubic")
            return torch.cat([cls, rest.permute(0, 2, 3, 1).reshape(1, grid * grid, width)], 1)

        def forward(self, x):
            tokens = self.patch_embed(x)
            grid = x.shape[-1] // patch
            tokens = torch.cat([self.cls_token.expand(len(x), -1, -1), tokens], dim=1)
            tokens = tokens + self.positions(grid)
            for block in self.blocks:
                tokens = block(tokens)
            return self.norm(tokens)[:, 0]

    return Vit()


def load():
    """The model with its weights (once per process)."""
    global _model
    if _model is not None:
        return _model
    if not available():
        raise ModelError("The pretrained model for photos is not set up on this server.")
    import torch

    model = build()
    state = torch.load(model_path(), map_location="cpu", weights_only=True)
    missing, unexpected = model.load_state_dict(state, strict=False)
    if missing or [key for key in unexpected if not key.startswith("register")]:
        raise ModelError("The weights do not fit DINOv2 ViT-S/14.")
    model.eval()
    _model = model
    return model


def _tensor(path: Path):
    """An image as the model expects it: RGB, 224 × 224, normalised like ImageNet."""
    import numpy as np
    import torch
    from PIL import Image

    with Image.open(path) as image:
        rgb = image.convert("RGB").resize((SIDE, SIDE), Image.BICUBIC)
        array = np.asarray(rgb, dtype=np.float32) / 255.0
    array = (array - np.array([0.485, 0.456, 0.406])) / np.array([0.229, 0.224, 0.225])
    return torch.from_numpy(array.transpose(2, 0, 1).astype(np.float32))


def embed(label_set: Any, items: list[str]):
    """One 384-number vector per image of ``items``; computed once and kept with the set."""
    import numpy as np
    import torch

    from .labeling_images import IMAGES, set_dir

    folder = set_dir(label_set)
    cache = folder / CACHE
    known: dict[str, np.ndarray] = {}
    if cache.is_file():
        with np.load(cache, allow_pickle=False) as stored:
            known = dict(zip(stored["items"].tolist(), stored["vectors"], strict=True))
    missing = [item for item in items if item not in known]
    if missing:
        model = load()
        torch.set_num_threads(max(1, min(2, torch.get_num_threads())))
        with torch.inference_mode():
            for start in range(0, len(missing), BATCH):
                batch = missing[start : start + BATCH]
                inputs = torch.stack([_tensor(folder / IMAGES / item) for item in batch])
                for item, vector in zip(batch, model(inputs).numpy(), strict=True):
                    known[item] = vector.astype(np.float32)
        names = sorted(known)
        np.savez(cache, items=np.asarray(names), vectors=np.stack([known[n] for n in names]))
    matrix = np.stack([known[item] for item in items])
    # Cosine similarity: unit vectors, so that k-means compares directions.
    return matrix / np.maximum(np.linalg.norm(matrix, axis=1, keepdims=True), 1e-8)
