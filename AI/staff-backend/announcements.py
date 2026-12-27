"""Announcements and notifications API using dedicated WC AI STAFF collections.

This is intentionally separate from the legacy memo project's Firebase database
and from the static GitHub-backed /news/news.json publication list.
"""
from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from audit import add_audit_event
from security import Actor, authenticate_actor, authenticate_student, get_firestore_db, require_permission

router = APIRouter(prefix="/admin/announcements", tags=["Announcements"])
public_router = APIRouter(prefix="/public/announcements", tags=["Public Announcements"])
notifications_router = APIRouter(prefix="/admin/notifications", tags=["Notifications"])
public_notifications_router = APIRouter(prefix="/public/notifications", tags=["Public Notifications"])

ANNOUNCEMENTS = "wc_ai_staff_announcements"
NOTIFICATIONS = "wc_ai_staff_notifications"


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def _announcement(snapshot) -> dict[str, Any]:
    data = snapshot.to_dict() or {}
    return {
        "id": snapshot.id,
        "title": str(data.get("title") or ""),
        "content": str(data.get("content") or ""),
        "category": str(data.get("category") or "일반"),
        "status": str(data.get("status") or "draft"),
        "createdAt": _iso(data.get("createdAt")),
        "updatedAt": _iso(data.get("updatedAt")),
        "publishedAt": _iso(data.get("publishedAt")),
        "createdBy": str(data.get("createdBy") or ""),
        "updatedBy": str(data.get("updatedBy") or ""),
    }


def _notification(snapshot) -> dict[str, Any]:
    data = snapshot.to_dict() or {}
    return {
        "id": snapshot.id,
        "audience": str(data.get("audience") or "member"),
        "recipientId": data.get("recipientId"),
        "title": str(data.get("title") or ""),
        "message": str(data.get("message") or ""),
        "announcementId": data.get("announcementId"),
        "createdAt": _iso(data.get("createdAt")),
        "createdBy": str(data.get("createdBy") or ""),
    }


class AnnouncementCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    content: str = Field(min_length=1, max_length=5000)
    category: str = Field(default="일반", max_length=30)
    status: Literal["draft", "published"] = "draft"
    notify_members: bool = False


class AnnouncementUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=120)
    content: str | None = Field(default=None, min_length=1, max_length=5000)
    category: str | None = Field(default=None, max_length=30)
    status: Literal["draft", "published", "archived"] | None = None


class NotificationCreate(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    message: str = Field(min_length=1, max_length=500)
    recipient_id: str | None = None
    audience: Literal["all", "member"] = "member"
    announcement_id: str | None = None


@router.get("")
async def list_announcements(actor: Actor = Depends(authenticate_actor)):
    require_permission(actor, "announcements.read")
    db = get_firestore_db()
    items = [_announcement(s) for s in db.collection(ANNOUNCEMENTS).stream()]
    items.sort(key=lambda item: item["updatedAt"] or "", reverse=True)
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "count": len(items),
        "announcements": items,
    }


@router.post("")
async def create_announcement(body: AnnouncementCreate, actor: Actor = Depends(authenticate_actor)):
    require_permission(actor, "announcements.write")
    title = body.title.strip()
    content = body.content.strip()
    category = body.category.strip() or "일반"
    if not title or not content:
        raise HTTPException(status_code=422, detail="title and content must not be blank.")

    db = get_firestore_db()
    ref = db.collection(ANNOUNCEMENTS).document()
    now = datetime.now(timezone.utc)
    data = {
        "title": title,
        "content": content,
        "category": category,
        "status": body.status,
        "createdAt": now,
        "updatedAt": now,
        "publishedAt": now if body.status == "published" else None,
        "createdBy": actor.actor_id,
        "updatedBy": actor.actor_id,
    }
    batch = db.batch()
    batch.set(ref, data)
    if body.notify_members and body.status == "published":
        notification_ref = db.collection(NOTIFICATIONS).document()
        batch.set(
            notification_ref,
            {
                "audience": "all",
                "title": title,
                "message": content[:500],
                "announcementId": ref.id,
                "createdAt": now,
                "createdBy": actor.actor_id,
            },
        )
    add_audit_event(
        batch, db, actor, "announcements.create", ref.id,
        {"status": body.status, "notifyMembers": body.notify_members},
    )
    batch.commit()
    return {"success": True, "announcement": {"id": ref.id, **{k: _iso(v) if isinstance(v, datetime) else v for k, v in data.items()}}}


@router.patch("/{announcement_id}")
async def update_announcement(
    announcement_id: str,
    body: AnnouncementUpdate,
    actor: Actor = Depends(authenticate_actor),
):
    require_permission(actor, "announcements.write")
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="At least one field must be supplied.")
    if any(value is None for value in changes.values()):
        raise HTTPException(status_code=422, detail="Announcement fields cannot be null.")
    for key in ("title", "content", "category"):
        if key in changes and isinstance(changes[key], str):
            changes[key] = changes[key].strip()
            if not changes[key]:
                raise HTTPException(status_code=422, detail=f"{key} must not be blank.")

    db = get_firestore_db()
    ref = db.collection(ANNOUNCEMENTS).document(announcement_id)
    snapshot = ref.get()
    if not snapshot.exists:
        raise HTTPException(status_code=404, detail="Announcement not found.")

    now = datetime.now(timezone.utc)
    changes.update({"updatedAt": now, "updatedBy": actor.actor_id})
    if changes.get("status") == "published" and not (snapshot.to_dict() or {}).get("publishedAt"):
        changes["publishedAt"] = now
    batch = db.batch()
    batch.update(ref, changes)
    add_audit_event(
        batch, db, actor, "announcements.update", announcement_id,
        {"fields": sorted(k for k in changes if k not in {"updatedAt", "updatedBy"})},
    )
    batch.commit()
    return {"success": True, "announcementId": announcement_id, "updatedAt": now.isoformat()}


@router.delete("/{announcement_id}")
async def archive_announcement(announcement_id: str, actor: Actor = Depends(authenticate_actor)):
    """Archive an announcement instead of permanently deleting it."""
    require_permission(actor, "announcements.write")
    db = get_firestore_db()
    ref = db.collection(ANNOUNCEMENTS).document(announcement_id)
    if not ref.get().exists:
        raise HTTPException(status_code=404, detail="Announcement not found.")
    now = datetime.now(timezone.utc)
    batch = db.batch()
    batch.update(ref, {"status": "archived", "updatedAt": now, "updatedBy": actor.actor_id})
    add_audit_event(batch, db, actor, "announcements.archive", announcement_id)
    batch.commit()
    return {"success": True, "announcementId": announcement_id, "status": "archived"}


@public_router.get("")
async def list_public_announcements():
    """Return published announcements only; draft and archived items remain private."""
    db = get_firestore_db()
    items = [
        _announcement(snapshot)
        for snapshot in db.collection(ANNOUNCEMENTS).where("status", "==", "published").stream()
    ]
    items.sort(key=lambda item: item["publishedAt"] or "", reverse=True)
    return {"count": len(items), "announcements": items}


@notifications_router.get("")
async def list_notifications(actor: Actor = Depends(authenticate_actor)):
    require_permission(actor, "announcements.read")
    db = get_firestore_db()
    items = [_notification(s) for s in db.collection(NOTIFICATIONS).stream()]
    items.sort(key=lambda item: item["createdAt"] or "", reverse=True)
    return {"requestedBy": actor.actor_type, "readOnly": True, "count": len(items), "notifications": items[:300]}


@notifications_router.post("")
async def create_notification(body: NotificationCreate, actor: Actor = Depends(authenticate_actor)):
    require_permission(actor, "announcements.write")
    title = body.title.strip()
    message = body.message.strip()
    if not title or not message:
        raise HTTPException(status_code=422, detail="title and message must not be blank.")

    db = get_firestore_db()
    if body.audience == "member":
        if not body.recipient_id or not re.fullmatch(r"\d{5}", body.recipient_id):
            raise HTTPException(status_code=422, detail="A five-digit recipient_id is required for a member notification.")
        if not db.collection("users").document(body.recipient_id).get().exists:
            raise HTTPException(status_code=404, detail="Recipient account not found.")
    elif body.recipient_id is not None:
        raise HTTPException(status_code=422, detail="recipient_id must be omitted for an all-member notification.")

    if body.announcement_id and not db.collection(ANNOUNCEMENTS).document(body.announcement_id).get().exists:
        raise HTTPException(status_code=404, detail="Linked announcement not found.")

    ref = db.collection(NOTIFICATIONS).document()
    now = datetime.now(timezone.utc)
    data = {
        "audience": body.audience,
        "recipientId": body.recipient_id,
        "title": title,
        "message": message,
        "announcementId": body.announcement_id,
        "createdAt": now,
        "createdBy": actor.actor_id,
    }
    batch = db.batch()
    batch.set(ref, data)
    add_audit_event(
        batch, db, actor, "notifications.create", ref.id,
        {"audience": body.audience, "recipientId": body.recipient_id},
    )
    batch.commit()
    return {"success": True, "notification": {"id": ref.id, **{k: _iso(v) if isinstance(v, datetime) else v for k, v in data.items()}}}


@public_notifications_router.get("/{student_id}")
async def get_member_notifications(student_id: str, identity: dict = Depends(authenticate_student)):
    """Return notifications addressed to one student plus broadcasts.

    This authenticated endpoint exposes only the caller's notification feed, not
    account, wallet, or application records. A future student-authenticated
    integration can narrow this endpoint further.
    """
    if not re.fullmatch(r"\d{5}", student_id):
        raise HTTPException(status_code=422, detail="student_id must be a five-digit student ID.")
    if identity["studentId"] != student_id:
        raise HTTPException(status_code=403, detail="You may only view your own notifications.")
    db = get_firestore_db()
    items = []
    for snapshot in db.collection(NOTIFICATIONS).stream():
        data = snapshot.to_dict() or {}
        if data.get("audience") == "all" or data.get("recipientId") == student_id:
            items.append(_notification(snapshot))
    items.sort(key=lambda item: item["createdAt"] or "", reverse=True)
    return {"count": len(items), "notifications": items[:100]}
