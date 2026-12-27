"""Admin console and guarded member-role management API."""
from __future__ import annotations

import os
import re
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from google.cloud import firestore

from audit import add_audit_event
from modules import list_modules
from security import Actor, authenticate_actor, get_firestore_db, require_permission

router = APIRouter(prefix="/admin/console", tags=["Admin Console"])
ALLOWED_ROLES = {"student", "vice", "president", "committee_chair", "admin"}


def _member(student_id: str, data: dict[str, Any]) -> dict[str, Any]:
    return {
        "studentId": student_id,
        "name": str(data.get("name") or ""),
        "role": str(data.get("role") or "student"),
        "grade": data.get("grade"),
        "score": data.get("score", 0),
        "wcp": data.get("wcp", 0),
        "mustChangePassword": data.get("mustChangePassword") is True,
    }


def _actor_student_id(actor: Actor) -> str | None:
    match = re.fullmatch(r"(\d{5})@auth\.25withcoding\.kr", actor.email, re.IGNORECASE)
    return match.group(1) if match else None


class RoleUpdate(BaseModel):
    role: Literal["student", "vice", "president", "committee_chair"]


@router.get("")
async def get_admin_console_overview(actor: Actor = Depends(authenticate_actor)):
    """Return an operational summary without exposing account credentials."""
    require_permission(actor, "admin.console.read")
    db = get_firestore_db()
    users = [
        _member(snapshot.id, snapshot.to_dict() or {})
        for snapshot in db.collection("users").stream()
        if re.fullmatch(r"\d{5}", snapshot.id)
    ]
    roles = {
        role: sum(1 for user in users if user["role"] == role)
        for role in sorted(ALLOWED_ROLES)
    }
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "summary": {
            "memberCount": len(users),
            "roles": roles,
            "modulesRegistered": len(list_modules()),
        },
        "availableOperations": [
            "admin.console.read",
            "admin.users.read",
            "admin.users.role.update",
        ],
        "restrictedOperationsNotExposed": [
            "account.create",
            "account.delete",
            "password.reset",
            "ownership.transfer",
        ],
    }


@router.get("/users")
async def list_admin_users(actor: Actor = Depends(authenticate_actor)):
    """List member account metadata; never returns passwords, tokens, or emails."""
    require_permission(actor, "admin.users.read")
    db = get_firestore_db()
    users = [
        _member(snapshot.id, snapshot.to_dict() or {})
        for snapshot in db.collection("users").stream()
        if re.fullmatch(r"\d{5}", snapshot.id)
    ]
    users.sort(key=lambda item: item["studentId"])
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "count": len(users),
        "users": users,
    }


@router.patch("/users/{student_id}/role")
async def update_member_role(
    student_id: str,
    body: RoleUpdate,
    actor: Actor = Depends(authenticate_actor),
):
    """Change a member role with self-protection and a single committee-chair guard."""
    require_permission(actor, "admin.users.role.update")
    if not re.fullmatch(r"\d{5}", student_id):
        raise HTTPException(status_code=422, detail="student_id must be a five-digit student ID.")

    actor_student_id = _actor_student_id(actor)
    db = get_firestore_db()
    target_ref = db.collection("users").document(student_id)

    @firestore.transactional
    def commit(tx):
        authority_ref = db.collection("_system").document("wc_ai_staff_authority")
        authority_snapshot = authority_ref.get(transaction=tx)
        authority = authority_snapshot.to_dict() if authority_snapshot.exists else {}
        owner_email = str(authority.get("ownerEmail") or os.getenv("WC_OWNER_EMAIL", ""))
        owner_match = re.fullmatch(r"(\d{5})@auth\.25withcoding\.kr", owner_email, re.IGNORECASE)
        registered_owner_student_id = owner_match.group(1) if owner_match else None
        if (actor_student_id and actor_student_id == student_id) or registered_owner_student_id == student_id:
            raise HTTPException(status_code=409, detail="The current owner account's member role is protected.")

        target_snapshot = target_ref.get(transaction=tx)
        if not target_snapshot.exists:
            raise HTTPException(status_code=404, detail="Member account not found.")
        previous_role = str((target_snapshot.to_dict() or {}).get("role") or "student")
        if previous_role == body.role:
            return {"previousRole": previous_role, "changed": False}

        now = datetime.now(timezone.utc)
        if body.role == "committee_chair":
            chair_snapshots = db.collection("users").where("role", "==", "committee_chair").stream(transaction=tx)
            for snapshot in chair_snapshots:
                if snapshot.id != student_id and re.fullmatch(r"\d{5}", snapshot.id):
                    tx.update(
                        snapshot.reference,
                        {"role": "student", "roleUpdatedAt": now, "roleUpdatedBy": actor.actor_id},
                    )

        tx.update(
            target_ref,
            {"role": body.role, "roleUpdatedAt": now, "roleUpdatedBy": actor.actor_id},
        )
        add_audit_event(
            tx, db, actor, "admin.users.role.update", student_id,
            {"from": previous_role, "to": body.role},
        )
        return {"previousRole": previous_role, "changed": True, "updatedAt": now.isoformat()}

    result = commit(db.transaction())
    if not result["changed"]:
        return {"success": True, "studentId": student_id, "role": body.role, "changed": False}
    return {
        "success": True,
        "studentId": student_id,
        "previousRole": result["previousRole"],
        "role": body.role,
        "updatedAt": result["updatedAt"],
    }
