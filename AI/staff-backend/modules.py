"""WC AI STAFF business-module registry and API capability catalogue.

Each module's concrete routes are mounted by main.py. This file only describes
their scopes and currently exposed operations.
"""
from __future__ import annotations

from typing import Any

MODULES: dict[str, dict[str, Any]] = {
    "attendance": {
        "name": "출석 관리",
        "description": "출석 현황 및 기록 조회, 휴무일과 날짜별 출석 제외 설정 관리",
        "capabilities": ["날짜별 출석 현황 조회", "기간별 출석 통계 조회", "휴무일 설정", "날짜별 출석 제외 설정"],
    },
    "points": {
        "name": "상벌점 관리",
        "description": "현재 상벌점, 전체·학년별 순위 및 공동 목표 현황 조회",
        "capabilities": ["개인별 점수 조회", "전체·학년별 순위 조회", "공동 목표 현황 조회", "전체 이력 제공 여부 확인"],
    },
    "wcp": {
        "name": "WC Chip (WCP) 관리",
        "description": "WCP 잔액 조정, 상품, 주문 처리 및 거래 내역 관리",
        "capabilities": ["회원별 잔액 조회", "지급·차감", "상품 등록·수정·판매 중지", "구매 요청 처리·환불", "거래 내역 조회"],
    },
    "chat": {
        "name": "채팅 관리",
        "description": "채팅방 생성·이름 변경, 참여자 관리 및 메시지 메타데이터 조회",
        "capabilities": ["채팅방 생성", "채팅방 이름 변경", "참여자 추가·제거", "메시지 유형·시간·읽음 수 조회"],
    },
    "recruitment": {
        "name": "신규 부원 모집 관리",
        "description": "지원서, 지원자, 면접 진행 및 결과 관리",
        "capabilities": ["지원서 조회", "지원자 관리", "면접 단계 관리", "합격·불합격 결과 관리"],
    },
    "admin": {
        "name": "관리자 페이지 관리",
        "description": "관리자 운영 현황 및 회원 계정 역할 관리",
        "capabilities": ["회원·역할 현황 조회", "회원 목록 조회", "회원 역할 변경"],
    },
    "security": {
        "name": "보안 관리",
        "description": "WC AI STAFF 소유자·권한 정책 및 자체 변경 감사 기록 조회",
        "capabilities": ["소유자 인증 상태 확인", "권한 정책 조회", "WC AI STAFF 감사 기록 조회", "외부 보안 게이트웨이 연동 경계 확인"],
    },
    "announcements": {
        "name": "공지 및 알림 관리",
        "description": "WC AI STAFF 전용 공지 및 회원 알림 관리",
        "capabilities": ["공지 조회·작성·수정·보관", "전체·개별 회원 알림 관리", "게시된 공지 공개 피드"],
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
                "chat": ["chat.read", "chat.room.read", "chat.room.create", "chat.room.update", "chat.participants.update"],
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
