"""Read-only security posture API; external gateway operations stay separate."""
from __future__ import annotations

import re
from typing import Any

from fastapi import APIRouter, Depends, Query

from security import (
    Actor,
    authenticate_actor,
    authority_policy,
    get_firestore_db,
    inspect_owner_admin_claim,
    require_permission,
)

router = APIRouter(prefix="/admin/security", tags=["Security"])
ADMIN_ROLES = {"admin", "president", "vice", "committee_chair"}


@router.get("")
async def get_security_overview(actor: Actor = Depends(authenticate_actor)):
    """Return owner/claim state and account-role posture, without secret material."""
    require_permission(actor, "security.read")
    db = get_firestore_db()
    role_counts = {role: 0 for role in sorted(ADMIN_ROLES)}
    admin_accounts = []
    for snapshot in db.collection("users").stream():
        if not re.fullmatch(r"\d{5}", snapshot.id):
            continue
        data = snapshot.to_dict() or {}
        role = str(data.get("role") or "student")
        if role in role_counts:
            role_counts[role] += 1
            admin_accounts.append(
                {
                    "studentId": snapshot.id,
                    "name": str(data.get("name") or ""),
                    "role": role,
                }
            )

    owner_claim = inspect_owner_admin_claim()
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "ownerRegistry": {
            "initialized": owner_claim.get("initialized") is True,
            "email": owner_claim.get("email"),
            "adminClaim": owner_claim.get("admin"),
            "found": owner_claim.get("found"),
        },
        "clubAdminRoleCounts": role_counts,
        "clubAdminAccounts": sorted(admin_accounts, key=lambda item: item["studentId"]),
        "authorityPolicy": authority_policy(),
        "externalGateway": {
            "name": "Existing Cloudflare security gateway",
            "managedByThisApi": False,
            "eventsAvailable": False,
            "ipBlockManagementAvailable": False,
            "note": "The existing gateway has its own API and data plane. This backend does not proxy or modify it.",
        },
        "secretValuesExposed": False,
    }


@router.get("/policy")
async def get_security_policy(actor: Actor = Depends(authenticate_actor)):
    """Return the authority and access policy only."""
    require_permission(actor, "security.policy.read")
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "policy": authority_policy(),
    }



@router.get("/audit")
async def get_security_audit_log(
    limit: int = Query(default=100, ge=1, le=200),
    actor: Actor = Depends(authenticate_actor),
):
    """Return recent WC AI STAFF write audit events; secrets and message bodies are excluded."""
    require_permission(actor, "security.audit.read")
    db = get_firestore_db()
    snapshots = (
        db.collection("wc_ai_staff_audit_logs")
        .order_by("createdAt", direction="DESCENDING")
        .limit(limit)
        .stream()
    )
    events = []
    for snapshot in snapshots:
        data = snapshot.to_dict() or {}
        created_at = data.get("createdAt")
        events.append(
            {
                "id": snapshot.id,
                "actorId": str(data.get("actorId") or ""),
                "actorEmail": str(data.get("actorEmail") or ""),
                "actorType": str(data.get("actorType") or ""),
                "action": str(data.get("action") or ""),
                "target": str(data.get("target") or ""),
                "details": data.get("details") if isinstance(data.get("details"), dict) else {},
                "createdAt": created_at.isoformat() if hasattr(created_at, "isoformat") else None,
            }
        )
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "count": len(events),
        "events": events,
    }
