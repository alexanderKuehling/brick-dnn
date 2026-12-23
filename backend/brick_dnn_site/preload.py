"""Modules the web server imports before it answers the first request.

The views import the data preparation steps (``brickdnn.data.steps``, with pandas) when they
first need them. In a server that answers requests in threads (``manage.py runserver``,
Daphne's thread pool for the synchronous views), two first requests at once imported the
package and its modules from two threads, and Python's import locks saw a cycle between them:
``_DeadlockError``, answered with 500. Imported here, once, before any thread runs, it is
already there for every request. Management commands (migrate, the training worker) do not
load the web server's entry points and keep starting quickly.
"""

from __future__ import annotations

import importlib

# Imported lazily by views, and from more than one module at the same time.
MODULES = ("brickdnn.data.steps", "brickdnn.data.pipeline")


def preload() -> None:
    for name in MODULES:
        importlib.import_module(name)
