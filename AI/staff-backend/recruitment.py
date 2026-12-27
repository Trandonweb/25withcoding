"""Recruitment administration API backed by the existing apply collection."""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from audit import add_audit_event
from security import Actor, authenticate_actor, get_firestore_db, require_permission

router = APIRouter(prefix="/admin/recruitment", tags=["Recruitment"])
ALLOWED_STATUSES = {"접수", "면접 대상", "최종 합격", "불합격", "예비"}


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _application(student_id: str, data: dict[str, Any], include_private: bool = False) -> dict[str, Any]:
    result = {
        "studentId": student_id,
        "name": str(data.get("name") or ""),
        "status": str(data.get("status") or "접수"),
        "createdAt": _iso(data.get("createdAt")),
        "updatedAt": _iso(data.get("updatedAt")),
        "resultUpdatedAt": _iso(data.get("resultUpdatedAt")),
        "resultUpdatedBy": str(data.get("resultUpdatedBy") or ""),
    }
    if include_private:
        result.update(
            {
                "phone": str(data.get("phone") or ""),
                "motivation": str(data.get("motivation") or ""),
                "privacyConsent": data.get("privacyConsent") is True,
                "privacyNotice": data.get("privacyNotice") is True,
                "consentedAt": _iso(data.get("consentedAt")),
            }
        )
    return result


class StatusUpdate(BaseModel):
    status: Literal["접수", "면접 대상", "최종 합격", "불합격", "예비"]


@router.get("")
async def list_applications(actor: Actor = Depends(authenticate_actor)):
    """List applications using the same status vocabulary as the existing recruitment page."""
    require_permission(actor, "recruitment.read")
    db = get_firestore_db()
    applications = [
        _application(snapshot.id, snapshot.to_dict() or {})
        for snapshot in db.collection("apply").stream()
        if re.fullmatch(r"\d{5}", snapshot.id)
    ]
    applications.sort(key=lambda item: item["studentId"])
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "summary": {
            "total": len(applications),
            "byStatus": {
                status: sum(1 for item in applications if item["status"] == status)
                for status in sorted(ALLOWED_STATUSES)
            },
        },
        "applications": applications,
    }


@router.get("/{student_id}")
async def get_application(student_id: str, actor: Actor = Depends(authenticate_actor)):
    """Return one application, including its private review fields."""
    require_permission(actor, "recruitment.read")
    if not re.fullmatch(r"\d{5}", student_id):
        raise HTTPException(status_code=422, detail="student_id must be a five-digit student ID.")
    snapshot = get_firestore_db().collection("apply").document(student_id).get()
    if not snapshot.exists:
        raise HTTPException(status_code=404, detail="Application not found.")
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "application": _application(student_id, snapshot.to_dict() or {}, include_private=True),
    }


@router.patch("/{student_id}/status")
async def update_application_status(
    student_id: str,
    body: StatusUpdate,
    actor: Actor = Depends(authenticate_actor),
):
    """Update only the recruitment status; the application itself is never deleted."""
    require_permission(actor, "recruitment.status.update")
    if not re.fullmatch(r"\d{5}", student_id):
        raise HTTPException(status_code=422, detail="student_id must be a five-digit student ID.")

    db = get_firestore_db()
    ref = db.collection("apply").document(student_id)
    snapshot = ref.get()
    if not snapshot.exists:
        raise HTTPException(status_code=404, detail="Application not found.")

    now = datetime.now(timezone.utc)
    batch = db.batch()
    batch.update(
        ref,
        {
            "status": body.status,
            "resultUpdatedAt": now,
            "resultUpdatedBy": actor.actor_id,
            "updatedAt": now,
        },
    )
    add_audit_event(
        batch, db, actor, "recruitment.status.update", student_id,
        {"status": body.status},
    )
    batch.commit()
    return {
        "success": True,
        "studentId": student_id,
        "status": body.status,
        "updatedAt": now.isoformat(),
        "readOnly": False,
    }
