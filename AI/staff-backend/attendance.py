"""Read-only attendance administration API for WC AI STAFF."""
from __future__ import annotations

from datetime import date, datetime
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query

from security import Actor, authenticate_actor, get_firestore_db, require_permission

router = APIRouter(prefix="/admin/attendance", tags=["Attendance"])


def _iso(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


@router.get("/{attendance_date}")
async def get_attendance_for_date(
    attendance_date: str,
    actor: Actor = Depends(authenticate_actor),
):
    """Return attendance status for each student on one ISO calendar date.

    This endpoint is read-only. It never runs absent finalization or changes scores.
    """
    require_permission(actor, "attendance.read")
    try:
        parsed = date.fromisoformat(attendance_date)
        if parsed.isoformat() != attendance_date:
            raise ValueError("Date must use YYYY-MM-DD.")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="attendance_date must use YYYY-MM-DD.") from exc

    db = get_firestore_db()
    settings_snapshot = db.collection("attendanceSettings").document("main").get()
    settings = settings_snapshot.to_dict() if settings_snapshot.exists else {}
    excluded_for_date = settings.get("excludedByDate", {}).get(attendance_date, [])
    if not isinstance(excluded_for_date, list):
        excluded_for_date = []
    excluded_ids = {str(item) for item in excluded_for_date}

    users_snapshot = db.collection("users").stream()
    students: dict[str, dict[str, Any]] = {}
    for user_snapshot in users_snapshot:
        user = user_snapshot.to_dict() or {}
        if user.get("role") != "student":
            continue
        user_id = user_snapshot.id
        is_fixed_exclusion = user.get("name") == "손승현"
        students[user_id] = {
            "userId": user_id,
            "name": str(user.get("name") or user_id),
            "student": str(user.get("student") or user_id),
            "excluded": is_fixed_exclusion or user_id in excluded_ids,
        }

    attendance_snapshot = (
        db.collection("attendance")
        .where("date", "==", attendance_date)
        .stream()
    )
    records: dict[str, dict[str, Any]] = {}
    for record_snapshot in attendance_snapshot:
        record = record_snapshot.to_dict() or {}
        user_id = str(record.get("userId") or "")
        if user_id not in students:
            continue
        records[user_id] = {
            "status": record.get("status", "unknown"),
            "points": record.get("points"),
            "checkedAt": _iso(record.get("checkedAt")),
            "reason": record.get("reason"),
        }

    rows = []
    for user_id, student in students.items():
        record = records.get(user_id)
        if student["excluded"]:
            status = "excluded"
        elif record:
            status = record["status"]
        else:
            status = "pending"
        rows.append({**student, "status": status, "record": record})

    rows.sort(key=lambda row: row["student"])
    eligible = [row for row in rows if not row["excluded"]]
    counts = {
        "totalStudents": len(rows),
        "excluded": sum(1 for row in rows if row["excluded"]),
        "present": sum(1 for row in eligible if row["status"] == "present"),
        "absent": sum(1 for row in eligible if row["status"] == "absent"),
        "pending": sum(1 for row in eligible if row["status"] == "pending"),
    }
    return {
        "requestedBy": actor.actor_type,
        "date": attendance_date,
        "readOnly": True,
        "counts": counts,
        "students": rows,
    }


@router.get("")
async def get_attendance_date_summary(
    start_date: str = Query(..., description="Inclusive YYYY-MM-DD"),
    end_date: str = Query(..., description="Inclusive YYYY-MM-DD"),
    actor: Actor = Depends(authenticate_actor),
):
    """Return stored attendance record counts for an inclusive date range."""
    require_permission(actor, "attendance.read")
    try:
        start = date.fromisoformat(start_date)
        end = date.fromisoformat(end_date)
        if start.isoformat() != start_date or end.isoformat() != end_date or end < start:
            raise ValueError("Invalid date range.")
        if (end - start).days > 93:
            raise ValueError("Date range too large.")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Use valid YYYY-MM-DD dates; range must be at most 94 days.") from exc

    db = get_firestore_db()
    snapshots = (
        db.collection("attendance")
        .where("date", ">=", start_date)
        .where("date", "<=", end_date)
        .stream()
    )
    by_date: dict[str, dict[str, int]] = {}
    for snapshot in snapshots:
        record = snapshot.to_dict() or {}
        day = str(record.get("date") or "")
        status = str(record.get("status") or "unknown")
        if day not in by_date:
            by_date[day] = {"present": 0, "absent": 0, "other": 0}
        if status in ("present", "absent"):
            by_date[day][status] += 1
        else:
            by_date[day]["other"] += 1

    return {
        "requestedBy": actor.actor_type,
        "startDate": start_date,
        "endDate": end_date,
        "readOnly": True,
        "dates": [{"date": day, **counts} for day, counts in sorted(by_date.items())],
    }
