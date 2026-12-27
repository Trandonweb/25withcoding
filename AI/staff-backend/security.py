"""Authentication and authority policy for WC AI STAFF.

Both principals receive wildcard permissions. The human owner wins when
commands conflict; the AI staff principal otherwise has the same capabilities.
"""
from __future__ import annotations

import hmac
import json
import logging
import os
from dataclasses import dataclass
from functools import lru_cache
from typing import FrozenSet

from fastapi import HTTPException, Request, Security, status
from fastapi.security import APIKeyHeader

logger = logging.getLogger("wc_ai_staff.security")

STAFF_EMAIL = "chatgpt@auth.25withcoding.kr"
ALL_PERMISSIONS: FrozenSet[str] = frozenset({"*"})

_staff_key_header = APIKeyHeader(
    name="X-WC-STAFF-KEY",
    scheme_name="WC AI STAFF Key",
    auto_error=False,
)


@dataclass(frozen=True)
class Actor:
    actor_id: str
    email: str
    actor_type: str
    priority: int
    permissions: FrozenSet[str] = ALL_PERMISSIONS

    def can(self, permission: str) -> bool:
        return "*" in self.permissions or permission in self.permissions


@lru_cache(maxsize=1)
def _firebase_auth():
    """Initialize Firebase Admin only when Firebase Admin is needed."""
    raw = os.getenv("WC_STAFF_FIREBASE_SERVICE_ACCOUNT_JSON")
    if not raw:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase Admin is not configured on WC AI STAFF.",
        )

    try:
        import firebase_admin
        from firebase_admin import auth, credentials

        try:
            app = firebase_admin.get_app("wc-ai-staff")
        except ValueError:
            service_account = json.loads(raw)
            credential = credentials.Certificate(service_account)
            app = firebase_admin.initialize_app(
                credential,
                {"projectId": os.getenv("WC_STAFF_FIREBASE_PROJECT_ID") or service_account.get("project_id")},
                name="wc-ai-staff",
            )
        return auth, app
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Firebase Admin initialization failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase authentication is temporarily unavailable.",
        ) from exc


async def authenticate_actor(
    request: Request,
    supplied_staff_key: str | None = Security(_staff_key_header),
) -> Actor:
    """Authenticate either the owner (Firebase ID token) or AI STAFF (secret)."""
    staff_key = os.getenv("WC_AI_STAFF_TOKEN", "")
    supplied_staff_key = supplied_staff_key or ""
    if staff_key and supplied_staff_key and hmac.compare_digest(staff_key, supplied_staff_key):
        logger.info("Authenticated AI STAFF principal")
        return Actor(
            actor_id="chatgpt",
            email=STAFF_EMAIL,
            actor_type="ai_staff",
            priority=100,
        )

    authorization = request.headers.get("Authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="A valid owner Firebase ID token or AI STAFF credential is required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    auth, app = _firebase_auth()
    try:
        claims = auth.verify_id_token(token, app=app, check_revoked=True)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="The Firebase ID token is invalid or expired.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    owner_email = os.getenv("WC_OWNER_EMAIL", "").strip().lower()
    token_email = str(claims.get("email", "")).strip().lower()
    if not owner_email:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="WC_OWNER_EMAIL must be configured before owner access is enabled.",
        )
    if token_email != owner_email or claims.get("admin") is not True:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is not the configured WC AI STAFF owner.",
        )

    logger.info("Authenticated owner principal")
    return Actor(
        actor_id=str(claims.get("uid", "owner")),
        email=token_email,
        actor_type="owner",
        priority=200,
    )


def require_permission(actor: Actor, permission: str) -> None:
    if not actor.can(permission):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This principal does not have the required permission.",
        )


def incoming_command_wins(incoming: Actor, current: Actor) -> bool:
    """Return whether an incoming command outranks the current conflicting one."""
    return incoming.priority > current.priority


def authority_policy() -> dict:
    return {
        "owner": {
            "permissions": ["*"],
            "priority": 200,
            "wins_conflicts_against": ["ai_staff"],
        },
        "ai_staff": {
            "identity": STAFF_EMAIL,
            "permissions": ["*"],
            "priority": 100,
            "wins_conflicts_against": [],
        },
        "conflict_rule": "The owner's command always takes precedence.",
        "audit": "Authentication and authorization events are written to service logs.",
    }


def inspect_owner_admin_claim() -> dict:
    """Read only the configured owner's admin custom claim."""
    auth, app = _firebase_auth()
    owner_email = os.getenv("WC_OWNER_EMAIL", "").strip().lower()
    if not owner_email:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="WC_OWNER_EMAIL is not configured.",
        )
    try:
        user = auth.get_user_by_email(owner_email, app=app)
    except auth.UserNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The configured owner account was not found in Firebase Authentication.",
        ) from exc
    except Exception as exc:
        logger.exception("Owner custom-claim lookup failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase user lookup is temporarily unavailable.",
        ) from exc

    custom_claims = user.custom_claims or {}
    return {
        "found": True,
        "email": user.email,
        "uid": user.uid,
        "admin": custom_claims.get("admin") is True,
    }


def set_owner_admin_claim() -> dict:
    """Grant admin=true to the configured owner while preserving existing custom claims."""
    auth, app = _firebase_auth()
    owner_email = os.getenv("WC_OWNER_EMAIL", "").strip().lower()
    if not owner_email:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="WC_OWNER_EMAIL is not configured.",
        )
    try:
        user = auth.get_user_by_email(owner_email, app=app)
        claims = dict(user.custom_claims or {})
        claims["admin"] = True
        auth.set_custom_user_claims(user.uid, claims, app=app)
        verified = auth.get_user(user.uid, app=app)
        return {
            "found": True,
            "email": verified.email,
            "uid": verified.uid,
            "admin": (verified.custom_claims or {}).get("admin") is True,
        }
    except auth.UserNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The configured owner account was not found in Firebase Authentication.",
        ) from exc
    except Exception as exc:
        logger.exception("Owner admin custom-claim update failed")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Firebase custom-claim update is temporarily unavailable.",
        ) from exc
