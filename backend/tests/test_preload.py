"""The web server's entry points import the data preparation steps before the first request
(brick_dnn_site/preload.py): two first requests at once in a threaded server (``manage.py
runserver``, Daphne) imported them from two threads and failed with ``_DeadlockError``."""

from __future__ import annotations

import os
import subprocess
import sys
import textwrap
from pathlib import Path

import pytest

BACKEND = Path(__file__).resolve().parent.parent

# Two "first requests" at once: threads that import the step modules, as the views do.
SCRIPT = textwrap.dedent(
    """
    import importlib, sys, threading
    {entry}
    assert "brickdnn.data.steps" in sys.modules, "not preloaded"
    names = ["brickdnn.data.steps", "brickdnn.data.steps.base", "brickdnn.data.steps.columns",
             "brickdnn.data.pipeline", "brickdnn.data.steps.target"]
    barrier = threading.Barrier(len(names))
    errors = []
    def load(name):
        barrier.wait()
        try:
            importlib.import_module(name)
        except Exception as exc:
            errors.append(repr(exc))
    threads = [threading.Thread(target=load, args=(name,)) for name in names]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    print(errors)
    sys.exit(1 if errors else 0)
    """
)


def _run(entry: str, tmp_path: Path) -> subprocess.CompletedProcess:
    env = {
        **os.environ,
        "DJANGO_SETTINGS_MODULE": "brick_dnn_site.settings",
        "BRICKDNN_DATA_DIR": str(tmp_path),
        "PYTHONPATH": str(BACKEND),
    }
    return subprocess.run(
        [sys.executable, "-c", SCRIPT.format(entry=entry)],
        cwd=BACKEND,
        env=env,
        capture_output=True,
        text=True,
        timeout=120,
    )


@pytest.mark.parametrize("module", ["brick_dnn_site.wsgi", "brick_dnn_site.asgi"])
def test_the_entry_points_import_the_steps_before_any_request(module, tmp_path):
    result = _run(f"import {module}", tmp_path)
    assert result.returncode == 0, result.stdout + result.stderr
