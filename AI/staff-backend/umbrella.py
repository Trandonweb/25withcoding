"""WC AI STAFF umbrella API.

Accepts a strict module/operation envelope, checks authority, serializes conflicting
writes with a Firestore-backed per-resource priority queue, and dispatches only to
the existing allowlisted business routers through the in-process ASGI app.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from google.cloud import firestore

from security import Actor, authenticate_actor, get_firestore_db, require_permission

logger = logging.getLogger("wc_ai_staff.umbrella")
router = APIRouter(prefix="/api", tags=["WC AI STAFF Umbrella"])

# method, internal path template, permission, mutates data
OPERATIONS: dict[str, dict[str, tuple[str, str, str, bool]]] = {
    "attendance": {
        "day.get": ("GET", "/admin/attendance/{attendance_date}", "attendance.read", False),
        "range.get": ("GET", "/admin/attendance", "attendance.date_summary.read", False),
        "settings.get": ("GET", "/admin/attendance/settings", "attendance.settings.read", False),
        "closed_date.add": ("POST", "/admin/attendance/settings/closed-dates/{closed_date}", "attendance.settings.write", True),
        "closed_date.remove": ("DELETE", "/admin/attendance/settings/closed-dates/{closed_date}", "attendance.settings.write", True),
        "exclusions.set": ("PUT", "/admin/attendance/settings/exclusions/{attendance_date}", "attendance.settings.write", True),
    },
    "points": {
        "overview.get": ("GET", "/admin/points", "points.read", False),
        "member.get": ("GET", "/admin/points/{student_id}", "points.member.read", False),
    },
    "wcp": {
        "overview.get": ("GET", "/admin/wcp", "wcp.read", False),
        "member.get": ("GET", "/admin/wcp/{student_id}", "wcp.member.read", False),
        "balance.adjust": ("POST", "/admin/wcp/adjust", "wcp.balance.adjust", True),
        "product.create": ("POST", "/admin/wcp/products", "wcp.products.write", True),
        "product.update": ("PATCH", "/admin/wcp/products/{product_id}", "wcp.products.write", True),
        "product.archive": ("DELETE", "/admin/wcp/products/{product_id}", "wcp.products.write", True),
        "order.update": ("PATCH", "/admin/wcp/orders/{order_id}", "wcp.orders.update", True),
    },
    "chat": {
        "overview.get": ("GET", "/admin/chat", "chat.read", False),
        "room.get": ("GET", "/admin/chat/{room_id}", "chat.room.read", False),
        "room.create": ("POST", "/admin/chat", "chat.room.create", True),
        "room.rename": ("PATCH", "/admin/chat/{room_id}", "chat.room.update", True),
        "participant.add": ("POST", "/admin/chat/{room_id}/participants", "chat.participants.update", True),
        "participant.remove": ("DELETE", "/admin/chat/{room_id}/participants/{student_id}", "chat.participants.update", True),
    },
    "recruitment": {
        "list.get": ("GET", "/admin/recruitment", "recruitment.read", False),
        "application.get": ("GET", "/admin/recruitment/{student_id}", "recruitment.read", False),
        "status.update": ("PATCH", "/admin/recruitment/{student_id}/status", "recruitment.status.update", True),
    },
    "admin": {
        "overview.get": ("GET", "/admin/console", "admin.console.read", False),
        "users.get": ("GET", "/admin/console/users", "admin.users.read", False),
        "user.role.update": ("PATCH", "/admin/console/users/{student_id}/role", "admin.users.role.update", True),
    },
    "security": {
        "overview.get": ("GET", "/admin/security", "security.read", False),
        "policy.get": ("GET", "/admin/security/policy", "security.policy.read", False),
        "audit.get": ("GET", "/admin/security/audit", "security.audit.read", False),
    },
    "announcements": {
        "list.get": ("GET", "/admin/announcements", "announcements.read", False),
        "create": ("POST", "/admin/announcements", "announcements.write", True),
        "update": ("PATCH", "/admin/announcements/{announcement_id}", "announcements.write", True),
        "archive": ("DELETE", "/admin/announcements/{announcement_id}", "announcements.write", True),
        "notifications.get": ("GET", "/admin/notifications", "notifications.read", False),
        "notification.create": ("POST", "/admin/notifications", "notifications.write", True),
    },
}

QUEUE_COLLECTION = "wc_ai_staff_command_queue"
LOCK_COLLECTION = "wc_ai_staff_command_locks"
QUEUE_GRACE_MS = 200
QUEUE_TIMEOUT_SECONDS = 45
LOCK_LEASE_SECONDS = 90


class ExecuteRequest(BaseModel):
    module: str = Field(min_length=1, max_length=40)
    operation: str = Field(min_length=1, max_length=60)
    path_params: dict[str, str] = Field(default_factory=dict)
    query: dict[str, str | int | float | bool] = Field(default_factory=dict)
    body: dict[str, Any] | None = None


def _resource_key(module: str, operation: str, path_params: dict[str, str], body: dict[str, Any] | None) -> str | None:
    """Return a stable lock key only for writes that can conflict on one resource."""
    body = body or {}
    target: str | None = None
    if module == "attendance" and operation in {"closed_date.add", "closed_date.remove"}:
        target = path_params.get("closed_date")
    elif module == "attendance" and operation == "exclusions.set":
        target = path_params.get("attendance_date")
    elif module == "wcp" and operation in {"balance.adjust", "product.create", "product.update", "product.archive", "order.update"}:
        # Wallet changes, order refunds, and stock/product changes can touch overlapping
        # records. A shared WCP queue keeps owner priority consistent across them.
        target = "wcp-global"
    elif module == "chat" and operation in {"room.rename", "participant.add", "participant.remove"}:
        target = path_params.get("room_id")
    elif module == "recruitment" and operation == "status.update":
        target = path_params.get("student_id")
    elif module == "admin" and operation == "user.role.update":
        # Role changes share the single committee-chair invariant.
        target = "admin-roles-global"
    elif module == "announcements" and operation in {"update", "archive"}:
        target = path_params.get("announcement_id")
    if not target:
        return None
    raw = f"{module}:{target}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def _sort_time(value: Any) -> float:
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.timestamp()
    return 0.0


async def _acquire_priority_lock(db, resource_key: str, actor: Actor, request_id: str) -> tuple[Any, Any]:
    """Queue same-resource writes across service instances; owner priority is 200, AI STAFF 100."""
    queue_ref = db.collection(QUEUE_COLLECTION).document(request_id)
    lock_ref = db.collection(LOCK_COLLECTION).document(resource_key)
    now = datetime.now(timezone.utc)
    queue_ref.create({
        "resourceKey": resource_key,
        "requestId": request_id,
        "actorId": actor.actor_id,
        "actorType": actor.actor_type,
        "priority": actor.priority,
        "status": "pending",
        "createdAt": now,
        "expiresAt": now + timedelta(seconds=QUEUE_TIMEOUT_SECONDS),
    })
    @firestore.transactional
    def claim(tx):
        current_time = datetime.now(timezone.utc)
        lock_snapshot = lock_ref.get(transaction=tx)
        lock_data = lock_snapshot.to_dict() if lock_snapshot.exists else {}
        lease_until = lock_data.get("leaseUntil")
        if lease_until is not None:
            if getattr(lease_until, "tzinfo", None) is None:
                lease_until = lease_until.replace(tzinfo=timezone.utc)
            if lease_until > current_time:
                return False

        pending_query = db.collection(QUEUE_COLLECTION).where("resourceKey", "==", resource_key)
        pending = list(pending_query.stream(transaction=tx))
        live = []
        for item in pending:
            data = item.to_dict() or {}
            if data.get("status") != "pending":
                continue
            expiry = data.get("expiresAt")
            if expiry is not None and getattr(expiry, "tzinfo", None) is None:
                expiry = expiry.replace(tzinfo=timezone.utc)
            if expiry is not None and expiry <= current_time:
                tx.update(item.reference, {"status": "expired"})
            else:
                live.append((item, data))
        live.sort(key=lambda pair: (-int(pair[1].get("priority", 0)), _sort_time(pair[1].get("createdAt")), pair[0].id))
        if not live or live[0][0].id != request_id:
            return False
        tx.set(lock_ref, {
            "resourceKey": resource_key,
            "holderRequestId": request_id,
            "holderActorId": actor.actor_id,
            "holderActorType": actor.actor_type,
            "holderPriority": actor.priority,
            "leaseUntil": current_time + timedelta(seconds=LOCK_LEASE_SECONDS),
            "updatedAt": current_time,
        })
        tx.update(queue_ref, {"status": "executing", "claimedAt": current_time})
        return True

    try:
        # Let a short batch of concurrent requests enter the shared queue before
        # the first caller claims the resource lock.
        await asyncio.sleep(QUEUE_GRACE_MS / 1000)
        deadline = asyncio.get_running_loop().time() + QUEUE_TIMEOUT_SECONDS
        while asyncio.get_running_loop().time() < deadline:
            if claim(db.transaction()):
                return queue_ref, lock_ref
            await asyncio.sleep(0.1)
        raise HTTPException(status_code=503, detail="A conflicting command is still running. Retry this request shortly.")
    except Exception:
        try:
            queue_ref.delete()
        except Exception:
            logger.exception("Could not remove an unclaimed umbrella queue entry.")
        raise


def _release_priority_lock(db, queue_ref, lock_ref, request_id: str) -> None:
    transaction = db.transaction()

    @firestore.transactional
    def release(tx):
        # Firestore transactions require all reads to happen before the first write.
        current = lock_ref.get(transaction=tx)
        queue = queue_ref.get(transaction=tx)
        data = current.to_dict() if current.exists else {}
        if data.get("holderRequestId") == request_id:
            tx.delete(lock_ref)
        if queue.exists:
            tx.delete(queue_ref)

    release(transaction)


@router.get("/capabilities")
async def get_capabilities(actor: Actor = Depends(authenticate_actor)):
    return {
        "service": "WC AI STAFF Umbrella API",
        "version": "1.1.0",
        "authenticatedAs": {"type": actor.actor_type, "priority": actor.priority},
        "authority": {
            "owner": {"priority": 200, "winsQueuedConflictsAgainst": ["ai_staff"]},
            "ai_staff": {"priority": 100},
        },
        "conflictArbitration": {
            "scope": "Same-resource write commands",
            "storage": "Firestore-backed distributed queue and lease",
            "ordering": "Higher priority first, then earlier queued request",
            "graceWindowMs": QUEUE_GRACE_MS,
            "note": "An already executing atomic operation is allowed to finish; higher-priority queued commands run before lower-priority pending commands.",
        },
        "modules": {
            module: sorted(operations.keys())
            for module, operations in OPERATIONS.items()
        },
        "operations": {
            module: {
                operation: {
                    "method": spec[0],
                    "permission": spec[2],
                    "mutatesData": spec[3],
                }
                for operation, spec in operations.items()
            }
            for module, operations in OPERATIONS.items()
        },
    }


@router.post("/execute")
async def execute_command(
    payload: ExecuteRequest,
    request: Request,
    actor: Actor = Depends(authenticate_actor),
):
    module_ops = OPERATIONS.get(payload.module)
    if module_ops is None:
        raise HTTPException(status_code=404, detail="Unknown business module.")
    spec = module_ops.get(payload.operation)
    if spec is None:
        raise HTTPException(status_code=404, detail="Unknown operation for this module.")

    method, path_template, permission, mutates = spec
    require_permission(actor, permission)

    required_params = {
        part[1:-1]
        for part in path_template.split("/")
        if part.startswith("{") and part.endswith("}")
    }
    supplied_params = set(payload.path_params)
    if supplied_params != required_params:
        raise HTTPException(
            status_code=422,
            detail={
                "message": "path_params must contain exactly the parameters required by this operation.",
                "required": sorted(required_params),
                "supplied": sorted(supplied_params),
            },
        )
    if len(payload.query) > 20:
        raise HTTPException(status_code=422, detail="Too many query parameters.")
    if payload.body is not None and len(json.dumps(payload.body, ensure_ascii=False).encode("utf-8")) > 20000:
        raise HTTPException(status_code=413, detail="The request body exceeds 20 KB.")

    internal_path = path_template
    for key, value in payload.path_params.items():
        internal_path = internal_path.replace("{" + key + "}", quote(str(value), safe=""))

    resource_key = _resource_key(payload.module, payload.operation, payload.path_params, payload.body) if mutates else None
    queue_ref = lock_ref = None
    request_id = uuid.uuid4().hex
    db = None
    if resource_key:
        db = get_firestore_db()
        queue_ref, lock_ref = await _acquire_priority_lock(db, resource_key, actor, request_id)

    headers = {}
    for header_name in ("authorization", "x-wc-staff-key"):
        value = request.headers.get(header_name)
        if value:
            headers[header_name] = value

    try:
        transport = httpx.ASGITransport(app=request.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://wc-ai-staff.internal", timeout=40.0) as client:
            response = await client.request(
                method,
                internal_path,
                params=payload.query,
                json=payload.body if method in {"POST", "PUT", "PATCH"} and payload.body is not None else None,
                headers=headers,
            )
        try:
            result = response.json()
        except ValueError:
            result = {"raw": response.text[:2000]}
        if response.status_code >= 400:
            raise HTTPException(status_code=response.status_code, detail=result.get("detail", result) if isinstance(result, dict) else result)
        return {
            "ok": True,
            "module": payload.module,
            "operation": payload.operation,
            "requestedBy": actor.actor_type,
            "priority": actor.priority,
            "mutating": mutates,
            "result": result,
        }
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=504, detail="The internal business API timed out.") from exc
    finally:
        if queue_ref is not None and lock_ref is not None and db is not None:
            try:
                _release_priority_lock(db, queue_ref, lock_ref, request_id)
            except Exception:
                logger.exception("Could not release umbrella command priority lock.")
