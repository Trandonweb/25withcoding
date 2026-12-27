"""Authentication, authority registry, and secure owner transfer for WC AI STAFF."""
from __future__ import annotations

import hashlib
import hmac
import json
import logging
import os
import re
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import FrozenSet

from fastapi import HTTPException, Request, Security, status
from fastapi.security import APIKeyHeader, HTTPAuthorizationCredentials, HTTPBearer

logger = logging.getLogger("wc_ai_staff.security")
STAFF_EMAIL = "chatgpt@auth.25withcoding.kr"
ALL_PERMISSIONS: FrozenSet[str] = frozenset({"*"})
AUTHORITY_COLLECTION = "_system"
AUTHORITY_DOCUMENT = "wc_ai_staff_authority"
TRANSFER_TTL_HOURS = 24

_staff_key_header = APIKeyHeader(name="X-WC-STAFF-KEY", scheme_name="WC AI STAFF Key", auto_error=False)
_owner_bearer = HTTPBearer(scheme_name="Firebase Owner Bearer", auto_error=False)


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
def _firebase():
    raw = os.getenv("WC_STAFF_FIREBASE_SERVICE_ACCOUNT_JSON")
    if not raw:
        raise HTTPException(status_code=503, detail="Firebase Admin is not configured.")
    try:
        import firebase_admin
        from firebase_admin import auth, credentials, firestore
        try:
            app = firebase_admin.get_app("wc-ai-staff")
        except ValueError:
            service_account = json.loads(raw)
            app = firebase_admin.initialize_app(
                credentials.Certificate(service_account),
                {"projectId": os.getenv("WC_STAFF_FIREBASE_PROJECT_ID") or service_account.get("project_id")},
                name="wc-ai-staff",
            )
        return auth, firestore, app
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Firebase Admin initialization failed")
        raise HTTPException(status_code=503, detail="Firebase Admin initialization failed.") from exc


def _db():
    _, firestore, app = _firebase()
    return firestore.client(app=app)


def _authority_ref():
    return _db().collection(AUTHORITY_COLLECTION).document(AUTHORITY_DOCUMENT)


def _verify_bearer(request: Request) -> dict:
    authorization = request.headers.get("Authorization", "")
    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not token:
        raise HTTPException(status_code=401, detail="A Firebase ID token is required.", headers={"WWW-Authenticate": "Bearer"})
    auth, _, app = _firebase()
    try:
        return auth.verify_id_token(token, app=app, check_revoked=True)
    except Exception as exc:
        raise HTTPException(status_code=401, detail="The Firebase ID token is invalid or expired.") from exc


def _bootstrap_owner(claims: dict) -> dict:
    """Seed the owner registry only from a valid token matching the configured bootstrap email."""
    configured_email = os.getenv("WC_OWNER_EMAIL", "").strip().lower()
    token_email = str(claims.get("email", "")).strip().lower()
    if not configured_email or token_email != configured_email:
        raise HTTPException(status_code=403, detail="This account is not the configured owner.")
    uid = str(claims.get("uid", ""))
    if not uid:
        raise HTTPException(status_code=403, detail="The owner token has no UID.")
    ref = _authority_ref()
    snapshot = ref.get()
    if snapshot.exists:
        return snapshot.to_dict() or {}
    auth, _, app = _firebase()
    try:
        user = auth.get_user(uid, app=app)
        existing_claims = dict(user.custom_claims or {})
        existing_claims["admin"] = True
        auth.set_custom_user_claims(uid, existing_claims, app=app)
        initial = {
            "ownerUid": uid,
            "ownerEmail": user.email or configured_email,
            "ownerSince": datetime.now(timezone.utc).isoformat(),
            "pendingTransfer": None,
            "schemaVersion": 1,
        }
        # Create-if-absent semantics prevent overwriting a concurrently initialized owner.
        transaction = _db().transaction()
        from google.cloud import firestore as google_firestore

        @google_firestore.transactional
        def create_if_missing(txn):
            current = ref.get(transaction=txn)
            if not current.exists:
                txn.create(ref, initial)
                return initial
            return current.to_dict() or {}

        return create_if_missing(transaction)
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Owner registry bootstrap failed")
        raise HTTPException(status_code=503, detail="Owner registry initialization failed.") from exc


async def authenticate_actor(
    request: Request,
    supplied_staff_key: str | None = Security(_staff_key_header),
    owner_bearer: HTTPAuthorizationCredentials | None = Security(_owner_bearer),
) -> Actor:
    staff_key = os.getenv("WC_AI_STAFF_TOKEN", "")
    supplied_staff_key = supplied_staff_key or ""

    # If a Firebase bearer is supplied, resolve it first. A valid current-owner
    # identity must never be downgraded to AI STAFF merely because both headers
    # happen to be present on the same request.
    if request.headers.get("Authorization"):
        claims = _verify_bearer(request)
        uid = str(claims.get("uid", ""))
        record = _authority_ref().get()
        owner = record.to_dict() if record.exists else _bootstrap_owner(claims)
        if uid != str(owner.get("ownerUid", "")):
            raise HTTPException(status_code=403, detail="This account is not the current WC AI STAFF owner.")
        return Actor(uid, str(owner.get("ownerEmail") or claims.get("email") or ""), "owner", 200)

    if staff_key and supplied_staff_key and hmac.compare_digest(staff_key, supplied_staff_key):
        return Actor("chatgpt", STAFF_EMAIL, "ai_staff", 100)

    raise HTTPException(
        status_code=401,
        detail="A current-owner Firebase bearer or valid WC AI STAFF key is required.",
        headers={"WWW-Authenticate": "Bearer"},
    )

def require_permission(actor: Actor, permission: str) -> None:
    if not actor.can(permission):
        raise HTTPException(status_code=403, detail="This principal does not have the required permission.")


def incoming_command_wins(incoming: Actor, current: Actor) -> bool:
    return incoming.priority > current.priority


def authority_policy() -> dict:
    return {
        "owner": {"permissions": ["*"], "priority": 200, "wins_conflicts_against": ["ai_staff"]},
        "ai_staff": {"identity": STAFF_EMAIL, "permissions": ["*"], "priority": 100, "wins_conflicts_against": []},
        "conflict_rule": "The owner has priority 200 and AI STAFF has priority 100. The dedicated module APIs do not arbitrate simultaneous conflicting business writes; the umbrella API must apply this priority before dispatch.",
        "ownership": "The Firebase UID in the protected server-side authority registry is the source of truth.",
        "transfer": "One-time, 24-hour transfer key bound to one preselected Firebase UID and email.",
    }


def inspect_owner_admin_claim() -> dict:
    record_snapshot = _authority_ref().get()
    record = record_snapshot.to_dict() if record_snapshot.exists else None
    if not record:
        return {"initialized": False, "message": "Owner registry will initialize when the current owner authenticates."}
    auth, _, app = _firebase()
    try:
        user = auth.get_user(str(record["ownerUid"]), app=app)
        return {"initialized": True, "found": True, "email": user.email, "uid": user.uid,
                "admin": (user.custom_claims or {}).get("admin") is True}
    except Exception as exc:
        logger.exception("Owner claim lookup failed")
        raise HTTPException(status_code=503, detail="Owner lookup failed.") from exc


def issue_ownership_transfer(actor: Actor, target_email: str) -> dict:
    if actor.actor_type != "owner":
        raise HTTPException(status_code=403, detail="Only the current owner can issue a transfer key.")
    target_email = target_email.strip().lower()
    if not target_email or target_email == actor.email.strip().lower():
        raise HTTPException(status_code=400, detail="A different target account email is required.")
    auth, _, app = _firebase()
    try:
        target = auth.get_user_by_email(target_email, app=app)
    except auth.UserNotFoundError as exc:
        raise HTTPException(status_code=404, detail="The target Firebase account does not exist yet.") from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail="Could not verify the target Firebase account.") from exc

    raw_key = secrets.token_urlsafe(32)
    key_hash = hashlib.sha256(raw_key.encode("utf-8")).hexdigest()
    now = datetime.now(timezone.utc)
    expires = now + timedelta(hours=TRANSFER_TTL_HOURS)
    ref = _authority_ref()
    snapshot = ref.get()
    record = snapshot.to_dict() if snapshot.exists else {}
    if record.get("ownerUid") != actor.actor_id:
        raise HTTPException(status_code=403, detail="Only the registered current owner can issue a key.")
    record["pendingTransfer"] = {
        "keyHash": key_hash,
        "targetUid": target.uid,
        "targetEmail": target.email,
        "issuedByUid": actor.actor_id,
        "issuedAt": now.isoformat(),
        "expiresAt": expires.isoformat(),
        "status": "pending",
    }
    ref.set(record)
    logger.info("Ownership transfer key issued by current owner for a preselected account.")
    return {"issued": True, "targetEmail": target.email, "expiresAt": expires.isoformat(),
            "oneTimeKey": raw_key, "warning": "Copy this key now. It is shown only once."}


def complete_ownership_transfer(request: Request, one_time_key: str) -> dict:
    claims = _verify_bearer(request)
    new_uid = str(claims.get("uid", ""))
    new_email = str(claims.get("email", "")).strip().lower()
    if not new_uid or not new_email:
        raise HTTPException(status_code=403, detail="The target account token must include UID and email.")

    ref = _authority_ref()
    snapshot = ref.get()
    if not snapshot.exists:
        raise HTTPException(status_code=409, detail="The owner registry is not initialized.")
    record = snapshot.to_dict() or {}
    pending = record.get("pendingTransfer") or {}
    if pending.get("status") != "pending":
        raise HTTPException(status_code=404, detail="There is no pending ownership transfer.")
    expected_hash = str(pending.get("keyHash", ""))
    supplied_hash = hashlib.sha256(one_time_key.encode("utf-8")).hexdigest()
    if not expected_hash or not hmac.compare_digest(expected_hash, supplied_hash):
        raise HTTPException(status_code=403, detail="The transfer key is invalid.")
    expires_at = datetime.fromisoformat(str(pending["expiresAt"]))
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    if datetime.now(timezone.utc) >= expires_at:
        raise HTTPException(status_code=410, detail="The transfer key has expired.")
    if new_uid != str(pending.get("targetUid")) or new_email != str(pending.get("targetEmail", "")).lower():
        raise HTTPException(status_code=403, detail="This transfer key was issued for a different Firebase account.")

    auth, _, app = _firebase()
    from google.cloud import firestore as google_firestore
    new_user = auth.get_user(new_uid, app=app)
    if str(new_user.email or "").strip().lower() != new_email or new_user.disabled:
        raise HTTPException(status_code=403, detail="The target Firebase account is no longer active with the issued email.")
    old_uid = str(record.get("ownerUid", ""))
    old_user = auth.get_user(old_uid, app=app)
    new_claims = dict(new_user.custom_claims or {})
    new_claims["admin"] = True
    auth.set_custom_user_claims(new_uid, new_claims, app=app)

    now = datetime.now(timezone.utc)
    transaction = _db().transaction()

    @google_firestore.transactional
    def commit_transfer(txn):
        current = ref.get(transaction=txn)
        current_record = current.to_dict() if current.exists else {}
        current_pending = current_record.get("pendingTransfer") or {}
        if current_record.get("ownerUid") != old_uid or current_pending.get("keyHash") != expected_hash or current_pending.get("status") != "pending":
            raise HTTPException(status_code=409, detail="The transfer was already used or the owner changed.")
        current_expiry = datetime.fromisoformat(str(current_pending.get("expiresAt", "")))
        if current_expiry.tzinfo is None:
            current_expiry = current_expiry.replace(tzinfo=timezone.utc)
        if datetime.now(timezone.utc) >= current_expiry:
            raise HTTPException(status_code=410, detail="The transfer key has expired.")
        current_record.update({
            "ownerUid": new_uid,
            "ownerEmail": new_email,
            "ownerSince": now.isoformat(),
            "previousOwnerUid": old_uid,
            "previousOwnerEmail": old_user.email,
            "pendingTransfer": None,
            "lastTransferAt": now.isoformat(),
            "lastTransferKeyHash": expected_hash,
            "schemaVersion": 1,
        })
        txn.set(ref, current_record)
        return current_record

    try:
        commit_transfer(transaction)
    except Exception:
        # A concurrent request may have completed this exact one-time transfer first.
        # Never roll back the new owner's claim after the registry already records success.
        latest_snapshot = ref.get()
        latest_record = latest_snapshot.to_dict() if latest_snapshot.exists else {}
        already_committed = (
            latest_record.get("ownerUid") == new_uid
            and latest_record.get("lastTransferKeyHash") == expected_hash
            and latest_record.get("pendingTransfer") is None
        )
        if already_committed:
            logger.info("Concurrent ownership-transfer request observed the already-committed transfer.")
        else:
            try:
                latest_new_user = auth.get_user(new_uid, app=app)
                latest_new_claims = dict(latest_new_user.custom_claims or {})
                if (new_user.custom_claims or {}).get("admin") is True:
                    latest_new_claims["admin"] = True
                else:
                    latest_new_claims.pop("admin", None)
                auth.set_custom_user_claims(new_uid, latest_new_claims, app=app)
            except Exception:
                logger.exception("Could not roll back target admin claim after failed transfer.")
            raise

    try:
        latest_old_user = auth.get_user(old_uid, app=app)
        latest_old_claims = dict(latest_old_user.custom_claims or {})
        latest_old_claims.pop("admin", None)
        auth.set_custom_user_claims(old_uid, latest_old_claims, app=app)
    except Exception:
        # Registry UID is authoritative, so the former owner is still denied even if claim cleanup fails.
        logger.exception("Former owner custom-claim cleanup failed; registry already transferred.")
    logger.info("Ownership transfer completed. Previous owner access is denied by the authority registry.")
    return {"transferred": True, "owner": {"uid": new_uid, "email": new_email},
            "previousOwner": {"uid": old_uid, "email": old_user.email},
            "note": "Sign in again or refresh the Firebase ID token to receive updated custom claims."}


def get_firestore_db():
    """Return the initialized Firebase Admin Firestore client for business routers."""
    return _db()


def authenticate_student(request: Request) -> dict:
    """Verify a signed-in club student account for narrowly scoped self-service APIs."""
    claims = _verify_bearer(request)
    email = str(claims.get("email", "")).strip().lower()
    match = re.fullmatch(r"(\d{5})@auth\.25withcoding\.kr", email)
    uid = str(claims.get("uid", ""))
    if not match or not uid:
        raise HTTPException(status_code=403, detail="A signed-in club student account is required.")
    auth, _, app = _firebase()
    try:
        user = auth.get_user(uid, app=app)
    except Exception as exc:
        raise HTTPException(status_code=401, detail="The Firebase account could not be verified.") from exc
    if str(user.email or "").strip().lower() != email or user.disabled:
        raise HTTPException(status_code=403, detail="The Firebase account is not active or does not match.")
    return {"studentId": match.group(1), "uid": uid, "email": email}
