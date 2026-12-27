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
