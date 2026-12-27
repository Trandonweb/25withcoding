"""Read-only chat administration API for WC AI STAFF.

Conversation bodies and file contents are intentionally excluded from these
administrative overview responses. Only room/member metadata and message
metadata are returned.
"""
from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from google.cloud import firestore

from audit import add_audit_event

from google.cloud.firestore_v1 import Query

from security import Actor, authenticate_actor, get_firestore_db, require_permission

router = APIRouter(prefix="/admin/chat", tags=["Chat"])


def _iso(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def _room_data(snapshot) -> dict[str, Any]:
    data = snapshot.to_dict() or {}
    participants = data.get("participants")
    if not isinstance(participants, list):
        participants = []
    return {
        "roomId": snapshot.id,
        "title": str(data.get("title") or "이름 없는 채팅방"),
        "createdBy": str(data.get("createdBy") or ""),
        "status": str(data.get("status") or "active"),
        "participants": [str(item) for item in participants],
        "memberCount": len(participants),
        "createdAt": _iso(data.get("createdAt")),
    }


def _message_metadata(snapshot, participant_count: int) -> dict[str, Any]:
    data = snapshot.to_dict() or {}
    read_by = data.get("readBy")
    if not isinstance(read_by, list):
        read_by = []
    poll = data.get("poll") if isinstance(data.get("poll"), dict) else {}
    file_data = data.get("file") if isinstance(data.get("file"), dict) else {}
    return {
        "messageId": snapshot.id,
        "senderId": str(data.get("senderId") or ""),
        "type": str(data.get("type") or "unknown"),
        "createdAt": _iso(data.get("createdAt")),
        "readCount": len(read_by),
        "participantCount": participant_count,
        "pollOptionCount": len(poll.get("options") or []) if isinstance(poll.get("options"), list) else 0,
        "pollAllowsMultiple": bool(poll.get("multiple", False)),
        "file": (
            {
                "name": str(file_data.get("name") or ""),
                "mimeType": str(file_data.get("mimeType") or ""),
                "size": file_data.get("size"),
            }
            if file_data else None
        ),
    }


@router.get("")
async def get_chat_overview(actor: Actor = Depends(authenticate_actor)):
    """List chat rooms without exposing message bodies or file contents."""
    require_permission(actor, "chat.read")
    db = get_firestore_db()
    rooms = []

    for snapshot in db.collection("chat").stream():
        room = _room_data(snapshot)
        latest = next(
            iter(
                db.collection("chat")
                .document(snapshot.id)
                .collection("messages")
                .order_by("createdAt", direction=Query.DESCENDING)
                .limit(1)
                .stream()
            ),
            None,
        )
        if latest is not None:
            latest_data = latest.to_dict() or {}
            room["lastMessage"] = {
                "type": str(latest_data.get("type") or "unknown"),
                "senderId": str(latest_data.get("senderId") or ""),
                "createdAt": _iso(latest_data.get("createdAt")),
            }
        else:
            room["lastMessage"] = None
        rooms.append(room)

    rooms.sort(
        key=lambda item: str(item.get("createdAt") or ""),
        reverse=True,
    )
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "contentPolicy": "Message bodies and file contents are not included.",
        "summary": {
            "roomCount": len(rooms),
            "activeRooms": sum(1 for room in rooms if room["status"] != "closed"),
            "closedRooms": sum(1 for room in rooms if room["status"] == "closed"),
        },
        "rooms": rooms,
    }


@router.get("/{room_id}")
async def get_chat_room(room_id: str, actor: Actor = Depends(authenticate_actor)):
    """Return one room's participants and recent message metadata."""
    require_permission(actor, "chat.read")
    if not re.fullmatch(r"[A-Za-z0-9_-]{10,80}", room_id):
        raise HTTPException(status_code=422, detail="room_id is invalid.")

    db = get_firestore_db()
    room_snapshot = db.collection("chat").document(room_id).get()
    if not room_snapshot.exists:
        raise HTTPException(status_code=404, detail="Chat room not found.")

    room = _room_data(room_snapshot)
    member_snapshots = (
        db.collection("chat")
        .document(room_id)
        .collection("members")
        .stream()
    )
    members = []
    for snapshot in member_snapshots:
        data = snapshot.to_dict() or {}
        members.append(
            {
                "studentId": snapshot.id,
                "name": str(data.get("name") or snapshot.id),
                "role": str(data.get("role") or "member"),
                "grade": data.get("grade"),
                "joinedAt": _iso(data.get("joinedAt")),
            }
        )
    members.sort(key=lambda item: item["studentId"])

    message_snapshots = (
        db.collection("chat")
        .document(room_id)
        .collection("messages")
        .order_by("createdAt", direction=Query.DESCENDING)
        .limit(150)
        .stream()
    )
    messages = [
        _message_metadata(snapshot, room["memberCount"])
        for snapshot in message_snapshots
    ]
    messages.reverse()

    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "contentPolicy": "Message bodies and file contents are not included; only metadata is returned.",
        "room": room,
        "members": members,
        "recentMessages": messages,
        "recentMessageLimit": 150,
    }





class RoomCreate(BaseModel):
    title: str = Field(min_length=1, max_length=60)
    participant_ids: list[str] = Field(min_length=1, max_length=200)


@router.post("")
async def create_chat_room(body: RoomCreate, actor: Actor = Depends(authenticate_actor)):
    """Create a room and synchronize its member subcollection and per-user room indexes."""
    require_permission(actor, "chat.room.create")
    title = body.title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="Room title must not be blank.")
    participant_ids = sorted(set(body.participant_ids))
    if not participant_ids or len(participant_ids) > 200:
        raise HTTPException(status_code=422, detail="Select between 1 and 200 unique participants.")
    if any(not re.fullmatch(r"\d{5}", student_id) for student_id in participant_ids):
        raise HTTPException(status_code=422, detail="Every participant ID must contain five digits.")

    db = get_firestore_db()
    profiles = []
    for student_id in participant_ids:
        snapshot = db.collection("users").document(student_id).get()
        if not snapshot.exists:
            raise HTTPException(status_code=404, detail=f"Student account {student_id} not found.")
        data = snapshot.to_dict() or {}
        profiles.append(
            {
                "id": student_id,
                "name": str(data.get("name") or student_id),
                "role": str(data.get("role") or "member"),
                "grade": int(data.get("grade") or 0),
            }
        )

    room_ref = db.collection("chat").document()
    now = datetime.now().astimezone()
    batch = db.batch()
    batch.set(
        room_ref,
        {
            "title": title,
            "createdBy": actor.actor_id,
            "participants": participant_ids,
            "status": "active",
            "createdAt": now,
        },
    )
    for profile in profiles:
        batch.set(
            room_ref.collection("members").document(profile["id"]),
            {
                "name": profile["name"],
                "role": profile["role"],
                "grade": profile["grade"],
                "joinedAt": now,
            },
        )
        batch.set(
            db.collection("users").document(profile["id"]).collection("chatRooms").document(room_ref.id),
            {"roomId": room_ref.id, "title": title, "createdAt": now},
        )
    add_audit_event(
        batch, db, actor, "chat.room.create", room_ref.id,
        {"participantCount": len(participant_ids)},
    )
    batch.commit()
    return {
        "success": True,
        "roomId": room_ref.id,
        "title": title,
        "participantCount": len(participant_ids),
        "createdAt": now.isoformat(),
    }


class RoomUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=60)
    status: str | None = Field(default=None, pattern=r"^(active|closed)$")


class ParticipantUpdate(BaseModel):
    student_id: str = Field(pattern=r"^\d{5}$")


@router.patch("/{room_id}")
async def update_chat_room(room_id: str, body: RoomUpdate, actor: Actor = Depends(authenticate_actor)):
    """Rename or close/reopen a room; messages are never altered."""
    require_permission(actor, "chat.room.update")
    if not re.fullmatch(r"[A-Za-z0-9_-]{10,80}", room_id):
        raise HTTPException(status_code=422, detail="room_id is invalid.")
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="At least one room field must be supplied.")
    if any(value is None for value in changes.values()):
        raise HTTPException(status_code=422, detail="Room fields cannot be null.")
    if "title" in changes:
        changes["title"] = changes["title"].strip()
        if not changes["title"]:
            raise HTTPException(status_code=422, detail="Room title must not be blank.")

    db = get_firestore_db()
    room_ref = db.collection("chat").document(room_id)
    room_snapshot = room_ref.get()
    if not room_snapshot.exists:
        raise HTTPException(status_code=404, detail="Chat room not found.")
    room = room_snapshot.to_dict() or {}
    now = datetime.now().astimezone()
    changes["updatedAt"] = now
    batch = db.batch()
    batch.update(room_ref, changes)
    if "title" in changes:
        participants = room.get("participants") if isinstance(room.get("participants"), list) else []
        if len(participants) > 400:
            raise HTTPException(status_code=409, detail="Room has too many participants for a synchronized title update.")
        for student_id in participants:
            batch.set(
                db.collection("users").document(str(student_id)).collection("chatRooms").document(room_id),
                {"title": changes["title"], "updatedAt": now},
                merge=True,
            )
    add_audit_event(batch, db, actor, "chat.room.update", room_id, {"fields": sorted(changes)})
    batch.commit()
    return {"success": True, "roomId": room_id, "updatedAt": now.isoformat()}


@router.post("/{room_id}/participants")
async def add_chat_participant(room_id: str, body: ParticipantUpdate, actor: Actor = Depends(authenticate_actor)):
    require_permission(actor, "chat.participants.update")
    if not re.fullmatch(r"[A-Za-z0-9_-]{10,80}", room_id):
        raise HTTPException(status_code=422, detail="room_id is invalid.")
    db = get_firestore_db()
    room_ref = db.collection("chat").document(room_id)
    room_snapshot = room_ref.get()
    if not room_snapshot.exists:
        raise HTTPException(status_code=404, detail="Chat room not found.")
    room = room_snapshot.to_dict() or {}
    if room.get("status") == "closed":
        raise HTTPException(status_code=409, detail="Cannot add participants to a closed room.")
    user_ref = db.collection("users").document(body.student_id)
    user_snapshot = user_ref.get()
    if not user_snapshot.exists:
        raise HTTPException(status_code=404, detail="Student account not found.")
    participants = room.get("participants") if isinstance(room.get("participants"), list) else []
    if body.student_id in participants:
        return {"success": True, "roomId": room_id, "studentId": body.student_id, "changed": False}
    if len(participants) >= 400:
        raise HTTPException(status_code=409, detail="Room participant limit reached.")

    user = user_snapshot.to_dict() or {}
    now = datetime.now().astimezone()
    batch = db.batch()
    batch.update(room_ref, {"participants": firestore.ArrayUnion([body.student_id]), "updatedAt": now})
    batch.set(
        db.collection("chat").document(room_id).collection("members").document(body.student_id),
        {
            "name": str(user.get("name") or body.student_id),
            "role": str(user.get("role") or "member"),
            "grade": user.get("grade", 0),
            "joinedAt": now,
        },
    )
    batch.set(
        user_ref.collection("chatRooms").document(room_id),
        {"roomId": room_id, "title": str(room.get("title") or "채팅방"), "createdAt": now},
    )
    add_audit_event(batch, db, actor, "chat.participants.add", room_id, {"studentId": body.student_id})
    batch.commit()
    return {"success": True, "roomId": room_id, "studentId": body.student_id, "changed": True}


@router.delete("/{room_id}/participants/{student_id}")
async def remove_chat_participant(room_id: str, student_id: str, actor: Actor = Depends(authenticate_actor)):
    require_permission(actor, "chat.participants.update")
    if not re.fullmatch(r"[A-Za-z0-9_-]{10,80}", room_id):
        raise HTTPException(status_code=422, detail="room_id is invalid.")
    if not re.fullmatch(r"\d{5}", student_id):
        raise HTTPException(status_code=422, detail="student_id must be a five-digit student ID.")
    db = get_firestore_db()
    room_ref = db.collection("chat").document(room_id)
    room_snapshot = room_ref.get()
    if not room_snapshot.exists:
        raise HTTPException(status_code=404, detail="Chat room not found.")
    room = room_snapshot.to_dict() or {}
    if str(room.get("createdBy") or "") == student_id:
        raise HTTPException(status_code=409, detail="The room creator cannot be removed. Close the room instead.")
    participants = room.get("participants") if isinstance(room.get("participants"), list) else []
    if student_id not in participants:
        return {"success": True, "roomId": room_id, "studentId": student_id, "changed": False}

    now = datetime.now().astimezone()
    batch = db.batch()
    batch.update(room_ref, {"participants": firestore.ArrayRemove([student_id]), "updatedAt": now})
    batch.delete(db.collection("chat").document(room_id).collection("members").document(student_id))
    batch.delete(db.collection("users").document(student_id).collection("chatRooms").document(room_id))
    add_audit_event(batch, db, actor, "chat.participants.remove", room_id, {"studentId": student_id})
    batch.commit()
    return {"success": True, "roomId": room_id, "studentId": student_id, "changed": True}
