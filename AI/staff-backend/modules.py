"""WC AI STAFF business-module registry.

This registry describes approved responsibility areas. It deliberately does not
perform business-data reads or writes; those APIs require separate authorization
and data-contract decisions.
"""
from __future__ import annotations

from typing import Any

MODULES: dict[str, dict[str, Any]] = {
    "attendance": {
        "name": "출석 관리",
        "description": "출석 상태, 출석 기록, 휴무일 및 출석 제외 대상 관리",
        "capabilities": ["출석 현황 조회", "출석 기록 관리", "휴무일 관리", "출석 제외 대상 관리"],
    },
    "points": {
        "name": "상벌점 관리",
        "description": "상벌점 부여·차감, 보너스, 순위 및 상벌관리위원회 운영",
        "capabilities": ["개인별 상벌점 조회", "상벌점 부여·차감", "보너스 관리", "순위 조회", "위원회 관리"],
    },
    "wcp": {
        "name": "WC Chip (WCP) 관리",
        "description": "WCP 잔액, 지급·회수, 거래 내역 및 이상 거래 관리",
        "capabilities": ["잔액 조회", "지급·회수", "거래 내역 조회", "거래 사유 기록", "이상 거래 확인"],
    },
    "chat": {
        "name": "채팅 관리",
        "description": "채팅방, 참여자, 메시지, 첨부파일, 투표 및 읽음 상태 관리",
        "capabilities": ["채팅방 관리", "참여자 관리", "메시지 관리", "첨부파일 관리", "투표 관리", "읽음 상태 조회"],
    },
    "recruitment": {
        "name": "신규 부원 모집 관리",
        "description": "지원서, 지원자, 면접 진행 및 결과 관리",
        "capabilities": ["지원서 조회", "지원자 관리", "면접 단계 관리", "합격·불합격 결과 관리"],
    },
    "admin": {
        "name": "관리자 페이지 관리",
        "description": "관리자 화면과 운영 도구 및 사용자 관리",
        "capabilities": ["관리 도구 현황", "사용자 관리", "관리 화면 운영", "운영 상태 확인"],
    },
    "security": {
        "name": "보안 관리",
        "description": "인증, 권한, 접근 통제 및 보안 이벤트 관리",
        "capabilities": ["인증 상태 확인", "권한 정책 조회", "접근 통제", "보안 이벤트 확인"],
    },
    "announcements": {
        "name": "공지 및 알림 관리",
        "description": "공지사항, 최근 소식 및 회원 알림 관리",
        "capabilities": ["공지 조회·작성·수정", "알림 관리", "최근 소식 관리"],
    },
}


def list_modules() -> list[dict[str, Any]]:
    """Return the responsibility catalogue and honest implementation status."""
    return [
        {
            "id": module_id,
            **definition,
            "status": "api_available",
            "implementation": "api_available",
            "available_operations": {
                "attendance": ["attendance.read", "attendance.date_summary.read", "attendance.settings.read", "attendance.settings.write"],
                "points": ["points.read", "points.member.read"],
                "wcp": ["wcp.read", "wcp.member.read", "wcp.balance.adjust", "wcp.products.write", "wcp.orders.update"],
                "chat": ["chat.read", "chat.room.read", "chat.room.update", "chat.participants.update"],
                "recruitment": ["recruitment.read", "recruitment.status.update"],
                "admin": ["admin.console.read", "admin.users.read", "admin.users.role.update"],
                "security": ["security.read", "security.policy.read", "security.audit.read"],
                "announcements": ["announcements.read", "announcements.write", "notifications.read", "notifications.write"],
            }[module_id],
            "business_data_api_ready": True,
        }
        for module_id, definition in MODULES.items()
    ]


def get_module(module_id: str) -> dict[str, Any] | None:
    for item in list_modules():
        if item["id"] == module_id:
            return item
    return None
