"""WC Chip wallet administration API for WC AI STAFF, including audited balance and order operations."""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from google.cloud import firestore

from audit import add_audit_event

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
    try:
        balance = int(data.get("wcp") or 0)
    except (TypeError, ValueError, OverflowError):
        balance = 0
    return {
        "studentId": snapshot.id,
        "name": str(data.get("name") or ""),
        "role": str(data.get("role") or "student"),
        "wcp": balance,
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

    all_orders = [_clean_document(snapshot) for snapshot in db.collection("wcp_orders").stream()]
    orders = _recent(all_orders, 150)
    history = _recent(
        [_clean_document(snapshot) for snapshot in db.collection("wcp_history").stream()],
        200,
    )

    admin_notifications = []
    for snapshot in db.collection("wcp_notifications").stream():
        item = _clean_document(snapshot)
        if item.get("audience") == "admins":
            admin_notifications.append(item)
    admin_notifications = _recent(admin_notifications, 100)

    pending_orders = sum(
        1 for order in all_orders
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
    require_permission(actor, "wcp.member.read")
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


class WCPAdjustment(BaseModel):
    student_id: str = Field(pattern=r"^\d{5}$")
    amount: int = Field(ge=-100000, le=100000)
    reason: str = Field(min_length=2, max_length=180)
    request_id: str = Field(pattern=r"^[A-Za-z0-9_-]{12,80}$")


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    description: str = Field(default="", max_length=240)
    price: int = Field(ge=1, le=100000)
    stock: int | None = Field(default=None, ge=0)


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=60)
    description: str | None = Field(default=None, max_length=240)
    price: int | None = Field(default=None, ge=1, le=100000)
    stock: int | None = Field(default=None, ge=0)
    active: bool | None = None


class OrderStatusUpdate(BaseModel):
    status: str = Field(pattern=r"^(processing|completed|rejected)$")


@router.post("/adjust")
async def adjust_member_wcp(body: WCPAdjustment, actor: Actor = Depends(authenticate_actor)):
    """Apply an audited wallet adjustment using the same balance rules as the existing WCP page."""
    require_permission(actor, "wcp.balance.adjust")
    if body.amount == 0 or not body.reason.strip():
        raise HTTPException(status_code=422, detail="amount must be non-zero and reason must not be blank.")

    db = get_firestore_db()
    user_ref = db.collection("users").document(body.student_id)
    history_ref = db.collection("wcp_history").document()
    notification_ref = db.collection("wcp_notifications").document()
    request_digest = hashlib.sha256(
        json.dumps(
            {"student_id": body.student_id, "amount": body.amount, "reason": body.reason.strip()},
            sort_keys=True,
            separators=(",", ":"),
        ).encode("utf-8")
    ).hexdigest()
    request_key = hashlib.sha256(
        f"wcp.balance.adjust:{body.request_id}".encode("utf-8")
    ).hexdigest()
    idempotency_ref = db.collection("wc_ai_staff_idempotency").document(request_key)
    now = datetime.now().astimezone()

    @firestore.transactional
    def commit(tx):
        previous_request = idempotency_ref.get(transaction=tx)
        if previous_request.exists:
            previous = previous_request.to_dict() or {}
            if previous.get("payloadHash") != request_digest:
                raise HTTPException(status_code=409, detail="request_id was already used for a different WC Chip adjustment.")
            return {
                "before": previous.get("before"),
                "after": previous.get("after"),
                "replayed": True,
            }
        user_snapshot = user_ref.get(transaction=tx)
        if not user_snapshot.exists:
            raise HTTPException(status_code=404, detail="Student account not found.")
        raw_balance = (user_snapshot.to_dict() or {}).get("wcp")
        try:
            before = int(raw_balance or 0)
        except (TypeError, ValueError, OverflowError) as exc:
            raise HTTPException(status_code=409, detail="The member wallet balance is invalid.") from exc
        if isinstance(raw_balance, float) and not raw_balance.is_integer():
            raise HTTPException(status_code=409, detail="The member wallet balance is invalid.")
        after = before + body.amount
        if after < 0:
            raise HTTPException(status_code=409, detail="The member does not have enough WC Chip.")
        tx.update(user_ref, {"wcp": after})
        tx.set(
            history_ref,
            {
                "studentId": body.student_id,
                "type": "earn" if body.amount > 0 else "deduct",
                "amount": abs(body.amount),
                "reason": body.reason.strip(),
                "actorStudentId": actor.actor_id,
                "balanceAfter": after,
                "createdAt": now,
            },
        )
        tx.set(
            notification_ref,
            {
                "recipientId": body.student_id,
                "title": "WC칩 지급" if body.amount > 0 else "WC칩 차감",
                "message": f"{abs(body.amount)} WC가 {'지급' if body.amount > 0 else '차감'}되었습니다. 사유: {body.reason.strip()}",
                "read": False,
                "createdAt": now,
                "fromStudentId": actor.actor_id,
            },
        )
        add_audit_event(
            tx, db, actor, "wcp.balance.adjust", body.student_id,
            {"amount": body.amount, "balanceAfter": after, "requestId": body.request_id},
        )
        tx.set(
            idempotency_ref,
            {
                "action": "wcp.balance.adjust",
                "actorId": actor.actor_id,
                "studentId": body.student_id,
                "payloadHash": request_digest,
                "before": before,
                "after": after,
                "createdAt": now,
            },
        )
        return {"before": before, "after": after, "replayed": False}

    result = commit(db.transaction())
    return {"success": True, "studentId": body.student_id, **result}


@router.post("/products")
async def create_wcp_product(body: ProductCreate, actor: Actor = Depends(authenticate_actor)):
    require_permission(actor, "wcp.products.write")
    name = body.name.strip()
    if not name:
        raise HTTPException(status_code=422, detail="Product name must not be blank.")
    db = get_firestore_db()
    ref = db.collection("wcp_products").document()
    now = datetime.now().astimezone()
    data = {
        "name": name,
        "description": body.description.strip(),
        "price": body.price,
        "stock": body.stock,
        "active": True,
        "createdBy": actor.actor_id,
        "createdAt": now,
    }
    batch = db.batch()
    batch.set(ref, data)
    add_audit_event(batch, db, actor, "wcp.products.create", ref.id, {"price": body.price})
    batch.commit()
    return {"success": True, "productId": ref.id, "product": {**data, "createdAt": now.isoformat()}}


@router.patch("/products/{product_id}")
async def update_wcp_product(product_id: str, body: ProductUpdate, actor: Actor = Depends(authenticate_actor)):
    require_permission(actor, "wcp.products.write")
    changes = body.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="At least one product field must be supplied.")
    if any(value is None for key, value in changes.items() if key != "stock"):
        raise HTTPException(status_code=422, detail="Only stock may be explicitly set to null.")
    if "name" in changes and changes["name"] is not None:
        changes["name"] = changes["name"].strip()
        if not changes["name"]:
            raise HTTPException(status_code=422, detail="Product name must not be blank.")
    if "description" in changes and changes["description"] is not None:
        changes["description"] = changes["description"].strip()

    db = get_firestore_db()
    ref = db.collection("wcp_products").document(product_id)
    if not ref.get().exists:
        raise HTTPException(status_code=404, detail="Product not found.")
    now = datetime.now().astimezone()
    changes.update({"updatedAt": now, "updatedBy": actor.actor_id})
    batch = db.batch()
    batch.update(ref, changes)
    add_audit_event(batch, db, actor, "wcp.products.update", product_id, {"fields": sorted(changes)})
    batch.commit()
    return {"success": True, "productId": product_id, "updatedAt": now.isoformat()}


@router.delete("/products/{product_id}")
async def archive_wcp_product(product_id: str, actor: Actor = Depends(authenticate_actor)):
    """Stop selling a product without deleting historical order references."""
    require_permission(actor, "wcp.products.write")
    db = get_firestore_db()
    ref = db.collection("wcp_products").document(product_id)
    if not ref.get().exists:
        raise HTTPException(status_code=404, detail="Product not found.")
    now = datetime.now().astimezone()
    batch = db.batch()
    batch.update(ref, {"active": False, "archivedAt": now, "updatedBy": actor.actor_id})
    add_audit_event(batch, db, actor, "wcp.products.archive", product_id)
    batch.commit()
    return {"success": True, "productId": product_id, "active": False}


@router.patch("/orders/{order_id}")
async def update_wcp_order_status(
    order_id: str,
    body: OrderStatusUpdate,
    actor: Actor = Depends(authenticate_actor),
):
    """Process an order; rejection atomically refunds the member and restores stock."""
    require_permission(actor, "wcp.orders.update")
    db = get_firestore_db()
    order_ref = db.collection("wcp_orders").document(order_id)
    now = datetime.now().astimezone()

    @firestore.transactional
    def commit(tx):
        order_snapshot = order_ref.get(transaction=tx)
        if not order_snapshot.exists:
            raise HTTPException(status_code=404, detail="Order not found.")
        order = order_snapshot.to_dict() or {}
        if order.get("status") in {"completed", "rejected"}:
            raise HTTPException(status_code=409, detail="The order is already closed.")
        student_id = str(order.get("studentId") or "")
        if not re.fullmatch(r"\d{5}", student_id):
            raise HTTPException(status_code=409, detail="The order has an invalid student ID.")
        user_ref = db.collection("users").document(student_id)
        product_id = str(order.get("productId") or "")
        product_ref = db.collection("wcp_products").document(product_id) if product_id else None
        user_snapshot = user_ref.get(transaction=tx)
        product_snapshot = product_ref.get(transaction=tx) if product_ref is not None else None
        if not user_snapshot.exists:
            raise HTTPException(status_code=404, detail="Order member account not found.")

        tx.update(
            order_ref,
            {"status": body.status, "updatedAt": now, "processedBy": actor.actor_id},
        )
        if body.status == "rejected":
            raw_total = order.get("total")
            raw_balance = (user_snapshot.to_dict() or {}).get("wcp")
            raw_quantity = order.get("quantity")
            try:
                refund = int(raw_total or 0)
                balance = int(raw_balance or 0)
                quantity = int(raw_quantity if raw_quantity is not None else 1)
            except (TypeError, ValueError, OverflowError) as exc:
                raise HTTPException(status_code=409, detail="The order refund, wallet balance, or quantity is invalid.") from exc
            if refund < 0 or balance < 0 or quantity <= 0:
                raise HTTPException(status_code=409, detail="The order refund, wallet balance, or quantity is invalid.")
            if any(isinstance(value, float) and not value.is_integer() for value in (raw_total, raw_balance, raw_quantity)):
                raise HTTPException(status_code=409, detail="The order refund, wallet balance, or quantity must be whole numbers.")
            after = balance + refund
            tx.update(user_ref, {"wcp": after})
            if product_snapshot is not None and product_snapshot.exists:
                product = product_snapshot.to_dict() or {}
                if product.get("stock") is not None:
                    raw_stock = product.get("stock")
                    try:
                        current_stock = int(raw_stock or 0)
                    except (TypeError, ValueError, OverflowError) as exc:
                        raise HTTPException(status_code=409, detail="The product stock value is invalid.") from exc
                    if (isinstance(raw_stock, float) and not raw_stock.is_integer()) or current_stock < 0:
                        raise HTTPException(status_code=409, detail="The product stock value is invalid.")
                    tx.update(
                        product_ref,
                        {"stock": current_stock + quantity},
                    )
            history_ref = db.collection("wcp_history").document()
            tx.set(
                history_ref,
                {
                    "studentId": student_id,
                    "type": "refund",
                    "amount": refund,
                    "reason": str(order.get("productName") or "상품") + " 구매 취소 환불",
                    "actorStudentId": actor.actor_id,
                    "orderId": order_id,
                    "balanceAfter": after,
                    "createdAt": now,
                },
            )
        notification_ref = db.collection("wcp_notifications").document()
        tx.set(
            notification_ref,
            {
                "recipientId": student_id,
                "title": "WC칩 구매 완료" if body.status == "completed" else "WC칩 구매 취소" if body.status == "rejected" else "WC칩 구매 처리 중",
                "message": (
                    str(order.get("productName") or "상품") + " 구매가 완료되었습니다."
                    if body.status == "completed"
                    else str(order.get("productName") or "상품") + f" 구매가 취소되어 {int(order.get('total') or 0)} WC가 환불되었습니다."
                    if body.status == "rejected"
                    else str(order.get("productName") or "상품") + " 구매 요청을 처리하고 있습니다."
                ),
                "read": False,
                "orderId": order_id,
                "createdAt": now,
                "fromStudentId": actor.actor_id,
            },
        )
        add_audit_event(tx, db, actor, "wcp.orders.status.update", order_id, {"status": body.status})
        return {"studentId": student_id, "status": body.status}

    result = commit(db.transaction())
    return {"success": True, "orderId": order_id, **result}
