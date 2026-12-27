"""Shared audit event helper for WC AI STAFF write operations."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from security import Actor


def add_audit_event(
    batch,
    db,
    actor: Actor,
    action: str,
    target: str,
    details: dict[str, Any] | None = None,
) -> None:
    """Add an audit document to the same Firestore batch as the business write."""
    ref = db.collection("wc_ai_staff_audit_logs").document()
    batch.set(
        ref,
        {
            "actorId": actor.actor_id,
            "actorEmail": actor.email,
            "actorType": actor.actor_type,
            "action": action,
            "target": target,
            "details": details or {},
            "createdAt": datetime.now(timezone.utc),
        },
    )
