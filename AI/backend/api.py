"""Read-only API routes for WC AI STAFF.

All routes require the dedicated Firebase Auth identity and the Firestore
apis/api document to have enabled=true and readOnly=true.
"""
import re
from datetime import date, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query


STUDENT_ID_PATTERN = re.compile(r"^\d{5}$")
SEOUL = ZoneInfo("Asia/Seoul")


def _date_range(start_date: str | None, end_date: str | None) -> tuple[str, str]:
    today = datetime.now(SEOUL).date()
    default_end = today
    default_start = today - timedelta(days=29)

    try:
        start = date.fromisoformat(start_date) if start_date else default_start
        end = date.fromisoformat(end_date) if end_date else default_end
    except ValueError:
        raise HTTPException(status_code=400, detail="날짜는 YYYY-MM-DD 형식이어야 합니다.")

    if start > end:
        raise HTTPException(status_code=400, detail="시작 날짜는 종료 날짜보다 늦을 수 없습니다.")
    if (end - start).days > 90:
        raise HTTPException(status_code=400, detail="한 번에 최대 91일 범위만 조회할 수 있습니다.")

    return start.isoformat(), end.isoformat()


def _timestamp(value: Any) -> str | None:
    if value is None:
        return None
    if hasattr(value, "isoformat"):
        return value.isoformat()
    return str(value)


def create_staff_router(require_staff_context):
    router = APIRouter(prefix="/api", tags=["WC AI STAFF"])

    @router.get("/health")
    def api_health():
        return {"status": "ok", "service": "WC AI STAFF API"}

    @router.get("/members")
    def get_members(context: dict = Depends(require_staff_context)):
        db = context["db"]
        snapshots = list(db.collection("users").limit(500).stream())
        members = []
        for snapshot in snapshots:
            if not STUDENT_ID_PATTERN.fullmatch(snapshot.id):
                continue
            data = snapshot.to_dict() or {}
            members.append({
                "studentId": snapshot.id,
                "name": str(data.get("name") or snapshot.id),
                "student": str(data.get("student") or snapshot.id),
                "grade": data.get("grade"),
                "role": str(data.get("role") or "student"),
            })
        members.sort(key=lambda item: item["studentId"])
        return {"members": members, "count": len(members), "truncated": len(snapshots) >= 500}

    @router.get("/points")
    def get_points(context: dict = Depends(require_staff_context)):
        db = context["db"]
        snapshots = list(db.collection("users").limit(500).stream())
        records = []
        for snapshot in snapshots:
            if not STUDENT_ID_PATTERN.fullmatch(snapshot.id):
                continue
            data = snapshot.to_dict() or {}
            score = data.get("score", 0)
            records.append({
                "studentId": snapshot.id,
                "name": str(data.get("name") or snapshot.id),
                "score": score if isinstance(score, (int, float)) else 0,
            })
        records.sort(key=lambda item: item["studentId"])
        return {"points": records, "count": len(records), "truncated": len(snapshots) >= 500}

    @router.get("/attendance")
    def get_attendance(
        start_date: str | None = Query(default=None),
        end_date: str | None = Query(default=None),
        context: dict = Depends(require_staff_context),
    ):
        start, end = _date_range(start_date, end_date)
        db = context["db"]
        query = (
            db.collection("attendance")
            .where("date", ">=", start)
            .where("date", "<=", end)
            .limit(1000)
        )
        snapshots = list(query.stream())
        attendance = []
        for snapshot in snapshots:
            data = snapshot.to_dict() or {}
            attendance.append({
                "id": snapshot.id,
                "studentId": str(data.get("userId") or ""),
                "name": str(data.get("name") or ""),
                "student": str(data.get("student") or ""),
                "date": str(data.get("date") or ""),
                "status": str(data.get("status") or ""),
                "points": data.get("points", 0),
                "checkedAt": _timestamp(data.get("checkedAt")),
                "type": str(data.get("type") or ""),
            })
        attendance.sort(key=lambda item: (item["date"], item["studentId"]))
        return {
            "attendance": attendance,
            "count": len(attendance),
            "startDate": start,
            "endDate": end,
            "truncated": len(snapshots) >= 1000,
        }

    @router.get("/security")
    def get_security_status(context: dict = Depends(require_staff_context)):
        return {
            "service": "WC AI STAFF API",
            "authenticatedAs": context["email"],
            "enabled": True,
            "readOnly": context["readOnly"],
            "version": context["version"],
            "note": "이 엔드포인트는 API 보안 설정 상태만 반환하며 보안 이벤트 로그는 아직 제공하지 않습니다.",
        }

    @router.get("/reports")
    def get_reports(
        start_date: str | None = Query(default=None),
        end_date: str | None = Query(default=None),
        context: dict = Depends(require_staff_context),
    ):
        start, end = _date_range(start_date, end_date)
        db = context["db"]

        user_snapshots = list(db.collection("users").limit(500).stream())
        students = [
            (snapshot.id, snapshot.to_dict() or {})
            for snapshot in user_snapshots
            if STUDENT_ID_PATTERN.fullmatch(snapshot.id)
        ]
        role_counts: dict[str, int] = {}
        score_total = 0
        for _, data in students:
            role = str(data.get("role") or "student")
            role_counts[role] = role_counts.get(role, 0) + 1
            score = data.get("score", 0)
            if isinstance(score, (int, float)):
                score_total += score

        attendance_query = (
            db.collection("attendance")
            .where("date", ">=", start)
            .where("date", "<=", end)
            .limit(1000)
        )
        attendance_snapshots = list(attendance_query.stream())
        present = 0
        absent = 0
        other = 0
        for snapshot in attendance_snapshots:
            status = (snapshot.to_dict() or {}).get("status")
            if status == "present":
                present += 1
            elif status == "absent":
                absent += 1
            else:
                other += 1

        return {
            "period": {"startDate": start, "endDate": end},
            "members": {
                "count": len(students),
                "roleCounts": role_counts,
                "truncated": len(user_snapshots) >= 500,
            },
            "points": {"totalScore": score_total},
            "attendance": {
                "recordCount": len(attendance_snapshots),
                "present": present,
                "absent": absent,
                "other": other,
                "truncated": len(attendance_snapshots) >= 1000,
            },
        }

    return router
