"""Download the pretrained model for photo groups once (embedding_model.py, phase E)."""

from __future__ import annotations

import os
import tempfile
import urllib.request
from pathlib import Path

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError

from brick_dnn_core import embedding_model


class Command(BaseCommand):
    help = (
        "Download DINOv2 ViT-S/14 into DATA_DIR/models/ and check it against "
        "BRICKDNN_EMBEDDING_MODEL_SHA256. Without a pinned checksum nothing is kept."
    )

    def add_arguments(self, parser):
        parser.add_argument("--url", default=None, help="Another address of the same file")

    def handle(self, *args, **options):
        url = options["url"] or settings.EMBEDDING_MODEL_URL
        pinned = embedding_model.pinned_checksum()
        target = embedding_model.model_path()
        if target.is_file() and pinned and embedding_model.file_checksum(target) == pinned:
            self.stdout.write(f"{embedding_model.NAME} is already there: {target}")
            return
        target.parent.mkdir(parents=True, exist_ok=True)
        handle, name = tempfile.mkstemp(dir=target.parent, suffix=".part")
        os.close(handle)
        part = Path(name)
        try:
            with urllib.request.urlopen(url, timeout=120) as response, part.open("wb") as out:  # noqa: S310 (the operator's setting)
                while block := response.read(1 << 20):
                    out.write(block)
            found = embedding_model.file_checksum(part)
            if not pinned:
                raise CommandError(
                    f"Downloaded, SHA-256 {found}. Compare it with the published checksum, set "
                    "BRICKDNN_EMBEDDING_MODEL_SHA256 to it and run this again; nothing was kept."
                )
            if found != pinned:
                raise CommandError(
                    f"The file's SHA-256 is {found}, not {pinned}: nothing was kept."
                )
            os.replace(part, target)
        finally:
            part.unlink(missing_ok=True)
        self.stdout.write(self.style.SUCCESS(f"{embedding_model.NAME} is ready: {target}"))
