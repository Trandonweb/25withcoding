"""Read-only points and ranking API for WC AI STAFF."""
from __future__ import annotations

import math
import re

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from security import Actor, authenticate_actor, get_firestore_db, require_permission

router = APIRouter(prefix="/admin/points", tags=["Points"])


def _score(value: Any) -> int | float:
    try:
        number = float(value or 0)
    except (TypeError, ValueError, OverflowError):
        return 0
    if not math.isfinite(number):
        return 0
    return int(number) if number.is_integer() else number


def _member(user_id: str, data: dict[str, Any]) -> dict[str, Any]:
    grade = data.get("grade", data.get("gradeLevel", data.get("schoolGrade")))
    return {
        "studentId": user_id,
        "name": str(data.get("name") or user_id),
        "student": str(data.get("student") or user_id),
        "grade": grade,
        "role": str(data.get("role") or "student"),
        "score": _score(data.get("score")),
    }


def _rank(items: list[dict[str, Any]], score_key: str = "score") -> None:
    ordered = sorted(items, key=lambda item: (-_score(item.get(score_key)), str(item["studentId"])))
    previous = None
    rank = 0
    for index, item in enumerate(ordered, start=1):
        score = _score(item.get(score_key))
        if previous is None or score != previous:
            rank = index
        item["rank"] = rank
        previous = score


@router.get("")
async def get_points_overview(actor: Actor = Depends(authenticate_actor)):
    """Return current member scores, rankings, and the shared reward goal."""
    require_permission(actor, "points.read")
    db = get_firestore_db()

    members = []
    for snapshot in db.collection("users").stream():
        if re.fullmatch(r"\d{5}", snapshot.id):
            members.append(_member(snapshot.id, snapshot.to_dict() or {}))

    _rank(members)
    grade_groups: dict[str, list[dict[str, Any]]] = {}
    for member in members:
        if member["grade"] is not None:
            grade_groups.setdefault(str(member["grade"]), []).append(member)

    for group in grade_groups.values():
        _rank(group)
    grade_rank_lookup = {
        member["studentId"]: member["rank"]
        for group in grade_groups.values()
        for member in group
    }
    for member in members:
        member["gradeRank"] = grade_rank_lookup.get(member["studentId"])

    reward_snapshot = db.collection("reward").document("main").get()
    reward = reward_snapshot.to_dict() if reward_snapshot.exists else None

    total_score = sum(_score(member["score"]) for member in members)
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "summary": {
            "memberCount": len(members),
            "totalScore": total_score,
        },
        "rewardGoal": (
            {
                "stage": reward.get("stage"),
                "totalScore": reward.get("totalScore"),
            }
            if reward is not None
            else None
        ),
        "members": members,
        "historyAvailable": False,
        "historyNote": "The current score is available. A complete score ledger is not maintained by every existing score-changing workflow.",
    }


@router.get("/{student_id}")
async def get_member_points(student_id: str, actor: Actor = Depends(authenticate_actor)):
    """Return one member's current score and rank."""
    require_permission(actor, "points.member.read")
    db = get_firestore_db()
    snapshots = db.collection("users").stream()
    members = [
        _member(snapshot.id, snapshot.to_dict() or {})
        for snapshot in snapshots
        if re.fullmatch(r"\d{5}", snapshot.id)
    ]
    target = next((member for member in members if member["studentId"] == student_id), None)
    if target is None:
        raise HTTPException(status_code=404, detail="Student account not found.")

    _rank(members)
    target = next(member for member in members if member["studentId"] == student_id)
    grade_members = [
        member for member in members
        if target["grade"] is not None and str(member["grade"]) == str(target["grade"])
    ]
    _rank(grade_members)
    grade_target = next((member for member in grade_members if member["studentId"] == student_id), None)
    target["gradeRank"] = grade_target["rank"] if grade_target else None
    return {
        "requestedBy": actor.actor_type,
        "readOnly": True,
        "member": target,
    }
