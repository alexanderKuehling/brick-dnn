"""Database ids in the arguments of agents (MCP tools, their approval gates, the activity log).

There is one parser for all of them: an approval gate must find the same object as the tool it
guards, or a call could skip its approval by spelling the id differently.
"""

from __future__ import annotations

from typing import Any

MAX_ID = 2**63 - 1
# Digits of the largest id (with leading zeros, a string may not be longer).
MAX_DIGITS = len(str(MAX_ID))


def parse_id(value: Any) -> int | None:
    """The id in ``value`` (a number, or a text of the digits 0-9 such as "12"), or None.

    Only ASCII digits (``str.isdigit`` also accepts e.g. "²", which ``int`` rejects), at most
    :data:`MAX_DIGITS` of them, and 0 < id < 2**63."""
    if isinstance(value, str):
        if not (len(value) <= MAX_DIGITS and value.isascii() and value.isdigit()):
            return None
        value = int(value)
    if isinstance(value, int) and not isinstance(value, bool) and 0 < value <= MAX_ID:
        return value
    return None
