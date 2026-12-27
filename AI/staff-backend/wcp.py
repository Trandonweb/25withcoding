"""Read-only WC Chip wallet administration API for WC AI STAFF."""
from __future__ import annotations

import re
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from security import Actor, authenticate_actor, get_firestore_db, require_permission

router = APIRouter(prefix="/admin/wcp", tags=["WC Chip"])


def _time_value(value: Any) -> float:
    if value is None:
        return 0.0
    if hasattr(value, "timestamp"):
        try:
            return float(value.timestamp())
        except Exception:
            pass
    if isinstance(value, dict) and "seconds" in value:
        return float(value.get("seconds") or 0)
    return 0.0


def _clean_document(snapshot) -> dict[str, Any]:
    data = snapshot.to_dict() or {}
    data["id"] = snapshot.id
    for key, value in list(data.items()):
        if isinstance(value, datetime):
            data[key] = value.isoformat()
    return data


def _recent(items: list[dict[str, Any]], count: int) -> list[dict[str, Any]]:
    return sorted(items, key=lambda item: _time_value(item.get("createdAt")), reverse=True)[:count]


def _member(snapshot) -> dict[str, Any]:
    data = snapshot.to_dict() or {}
    return {
        "studentId": snapshot.id,
        "name": str(data.get("name") or ""),
        "role": str(data.get("role") or "student"),
        "wcp": int(data.get("wcp") or 0),
    }


@router.get("")
async def get_wcp_overview(actor: Actor = Depends(authenticate_actor)):
    """Return member balances, products, recent ledger entries, orders, and admin notices."""
    require_permission(actor, "wcp.read")
    db = get_firestore_db()

    users = [
        _member(snapshot)
        for snapshot in db.collection("users").stream()
        if re.fullmatch(r"\d{5}", snapshot.id)
    ]
    users.sort(key=lambda item: item["studentId"])

    products = [_clean_document(snapshot) for snapshot in db.collection("wcp_products").stream()]
    products.sort(key=lambda item: str(item.get("name") or "").lower())

    orders = _recent(
        [_clean_document(snapshot) for snapshot in db.collection("wcp_orders").stream()],
        150,
    )
    history = _recent(
        [_clean_document(snapshot) for snapshot in db.collection("wcp_history").stream()],
        200,
    )

    admin_ids = {
        user["studentId"]
        for user in users
        if user["role"] in {"admin", "president", "vice", "committee_chair"}
    }
    admin_notifications = []
    for snapshot in db.collection("wcp_notifications").stream():
        item = _clean_document(snapshot)
        if item.get("audience") == "admins" or item.get("recipientStudentId") in admin_ids or item.get("recipientId") in admin_ids:
            admin_notifications.append(item)
    admin_notifications = _recent(admin_notifications, 100)

    pending_orders = sum(
        1 for order in orders
        if order.get("status") not in {"completed", "rejected"}
    )
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "summary": {
            "memberCount": len(users),
            "totalBalance": sum(user["wcp"] for user in users),
            "productCount": len(products),
            "pendingOrders": pending_orders,
        },
        "users": users,
        "products": products,
        "orders": orders,
        "history": history,
        "adminNotifications": admin_notifications,
    }


@router.get("/{student_id}")
async def get_member_wcp(student_id: str, actor: Actor = Depends(authenticate_actor)):
    """Return one member's wallet balance, ledger, orders, and notifications."""
    require_permission(actor, "wcp.read")
    if not re.fullmatch(r"\d{5}", student_id):
        raise HTTPException(status_code=422, detail="student_id must be a five-digit student ID.")

    db = get_firestore_db()
    member_snapshot = db.collection("users").document(student_id).get()
    if not member_snapshot.exists:
        raise HTTPException(status_code=404, detail="Student account not found.")

    history = [
        _clean_document(snapshot)
        for snapshot in db.collection("wcp_history").where("studentId", "==", student_id).stream()
    ]
    orders = [
        _clean_document(snapshot)
        for snapshot in db.collection("wcp_orders").where("studentId", "==", student_id).stream()
    ]
    notifications = []
    for snapshot in db.collection("wcp_notifications").stream():
        item = _clean_document(snapshot)
        if item.get("recipientId") == student_id or item.get("recipientStudentId") == student_id:
            notifications.append(item)

    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "member": _member(member_snapshot),
        "history": _recent(history, 100),
        "orders": _recent(orders, 100),
        "notifications": _recent(notifications, 100),
    }
