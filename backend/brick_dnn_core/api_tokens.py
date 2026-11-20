"""Personal API tokens: create them, and log requests in with them.

A token looks like ``bdnn_<43 random characters>`` and is sent as
``Authorization: Bearer <token>``, like the JWT access tokens of the web app. Only its
SHA-256 hash is stored: the token is random enough that a plain hash is safe, and a lookup
by hash is fast.
"""

from __future__ import annotations

import hashlib
import secrets
import weakref
from datetime import timedelta

from django.utils import timezone
from rest_framework import authentication, exceptions, permissions
from rest_framework.request import Request

from .models import ApiToken, OAuthConnection
from .retention import record_activity

PREFIX = "bdnn_"
# Shown in the list of tokens, so users can tell them apart.
VISIBLE_CHARS = 8
MAX_TOKENS_PER_USER = 20
EXPIRY_DAYS = (7, 30, 90, 365)
# last_used_at is written at most this often, not on every request.
LAST_USED_INTERVAL = timedelta(minutes=1)
# POST endpoints that change nothing: read-only tokens may use them.
MCP_URL_NAMES = {"mcp", "mcp-no-slash"}
# The MCP server itself only offers read-only tokens the tools that change nothing.
READ_ONLY_POSTS = {
    "analyze",
    "generate",
    "training-check",
    "training-run-predict",
    "training-run-predict-file",
    *MCP_URL_NAMES,
}
# What a token with the scope "runs:log" may use: logging runs trained elsewhere.
LOG_SCOPE = "runs:log"
TRACKING_URL_NAMES = {"tracking-runs", "tracking-run", "tracking-run-log", "tracking-run-finish"}
SCOPES = ("", LOG_SCOPE)


AGENT_WRITE = "agent_write"


def full_access(user) -> bool:
    """Whether the account's API tokens and connected apps may change things: a feature of
    plans where plans list it (``agent_write``); everybody's otherwise (budgets.has_feature).
    Without it they read, check, predict and log runs from scripts."""
    from . import budgets

    return budgets.has_feature(user, AGENT_WRITE)


def require_full_access(user) -> None:
    """Raise budgets.FeatureNotInPlan unless :func:`full_access`."""
    from . import budgets

    budgets.require_feature(
        user, AGENT_WRITE, "Changing things with an API token or a connected app"
    )


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def create_token(
    user,
    name: str,
    read_only: bool = False,
    expires_in_days: int | None = None,
    scope: str = "",
) -> tuple[ApiToken, str]:
    """Create a token and return it with its secret, which is not stored anywhere."""
    key = PREFIX + secrets.token_urlsafe(32)
    expires_at = timezone.now() + timedelta(days=expires_in_days) if expires_in_days else None
    token = ApiToken.objects.create(
        owner=user,
        name=name,
        prefix=key[: len(PREFIX) + VISIBLE_CHARS],
        key_hash=hash_key(key),
        read_only=read_only and scope != LOG_SCOPE,
        expires_at=expires_at,
        scope=scope,
    )
    return token, key


class ApiTokenAuthentication(authentication.BaseAuthentication):
    """``Authorization: Bearer bdnn_…``. Other bearer tokens are left to the JWT login."""

    keyword = "Bearer"

    def authenticate(self, request: Request):
        header = authentication.get_authorization_header(request).split()
        if len(header) != 2 or header[0].decode(errors="replace") != self.keyword:
            return None
        key = header[1].decode(errors="replace")
        if not key.startswith(PREFIX):
            return None

        token = ApiToken.objects.select_related("owner").filter(key_hash=hash_key(key)).first()
        if token is None:
            raise exceptions.AuthenticationFailed("Invalid API token.")
        now = timezone.now()
        if token.expires_at is not None and token.expires_at <= now:
            raise exceptions.AuthenticationFailed("This API token has expired.")
        if not token.owner.is_active:
            raise exceptions.AuthenticationFailed("This account is disabled.")
        # The activity log of agents (agent_activity.py) records what the token does, also
        # when it is refused below.
        request._request.agent_token = token
        request._request.agent_request = weakref.ref(request)
        match = request._request.resolver_match
        url_name = match.url_name if match is not None else None
        # Apps connected with OAuth were allowed to use the MCP server, nothing else.
        if token.connection_id is not None and url_name not in MCP_URL_NAMES:
            raise exceptions.AuthenticationFailed("This token is only valid for the MCP server.")
        if token.scope == LOG_SCOPE and url_name not in TRACKING_URL_NAMES:
            raise exceptions.PermissionDenied(
                "This API token may only log training runs (POST /api/tracking/runs/)."
            )
        writes = request.method not in permissions.SAFE_METHODS
        if token.read_only and writes and url_name not in READ_ONLY_POSTS:
            raise exceptions.PermissionDenied("This API token is read-only.")
        if writes and token.scope != LOG_SCOPE and url_name not in READ_ONLY_POSTS:
            require_full_access(token.owner)
        if writes and token.connection_id is None:
            # Sharing and deleting the token's approval rule covers (approvals.py).
            from .approvals import refuse_rest

            refuse_rest(token, url_name, request.method)

        if token.last_used_at is None or now - token.last_used_at > LAST_USED_INTERVAL:
            ApiToken.objects.filter(pk=token.pk).update(last_used_at=now)
            token.last_used_at = now
            if token.connection_id is not None:
                OAuthConnection.objects.filter(pk=token.connection_id).update(last_used_at=now)
            record_activity(token.owner_id)
        return token.owner, token

    def authenticate_header(self, request: Request) -> str:
        return f'{self.keyword} realm="api"'


def uses_api_token(request: Request) -> bool:
    return isinstance(request.auth, ApiToken)


class IsLoggedInUser(permissions.IsAuthenticated):
    """Logged in with username and password (JWT), not with an API token.

    For managing API tokens: a leaked token must not be able to create more tokens.
    """

    message = "Manage API tokens after logging in on the website; API tokens cannot do this."

    def has_permission(self, request, view) -> bool:
        return super().has_permission(request, view) and not uses_api_token(request)
