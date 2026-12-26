🤖 Coby AI

코딩과 함께라면(25withcoding.kr)의 전용 AI 개발 파트너

프로젝트 소개

Coby AI는 코딩과 함께라면에서 개발하는 코딩 특화 AI입니다.

범용 AI가 아닌, 코딩 학습과 프로젝트 개발을 돕는 것을 목표로 합니다.

지원 분야

Python
HTML
CSS
JavaScript
Firebase
GitHub
엔트리(Entry)
25withcoding.kr 프로젝트
프로젝트 목표

Coby AI는 다음 기능을 목표로 개발됩니다.

코드 생성
코드 수정
버그 분석
프로젝트 구조 분석
프로젝트 기억
코딩 질문 답변
개발 환경

Frontend

HTML
CSS
JavaScript

Backend

Python

Database

Firebase

AI

EXAONE(예정)
프로젝트 구조
AI/
├── index.html
├── style.css
├── app.js
├── firebase.js
├── backend/
├── knowledge/
└── README.md
개발 원칙
가능한 한 단순한 구조를 유지한다.
필요한 경우에만 새로운 폴더를 만든다.
기존 25withcoding 프로젝트 구조를 존중한다.
코드에는 충분한 주석을 작성한다.
유지보수하기 쉬운 코드를 작성한다.
개발 버전
v0.1
프로젝트 생성
UI 제작
Python 서버 연결
v0.2
AI 연결
프로젝트 기억
v0.3
코드 분석
코드 생성
v1.0
Coby AI 정식 출시
개발자

프로젝트 : Coby AI

개발 : 코딩과 함께라면

Copyright © 2026 With Coding. All Rights Reserved.


## WC AI STAFF API (읽기 전용)

기존 Coby API와 같은 Render 웹 서비스에서 별도 `/api/*` 경로로 제공합니다. 기존 `/chat`, `/discipline/apply`, `/committee/assign` 경로는 유지합니다.

### 인증 및 설정

- Firebase Auth 전용 계정: `chatgpt@auth.25withcoding.kr`
- Firestore 설정 문서: `apis/api`
- `enabled`가 `true`, `readOnly`가 `true`인 경우에만 API 요청을 허용합니다.
- 모든 데이터 API는 Firebase ID Token을 `Authorization: Bearer <token>` 헤더로 전달해야 합니다.
- WC AI STAFF 전용 Firebase 서비스 계정은 Render 환경변수 `WC_AI_STAFF_FIREBASE_SERVICE_ACCOUNT_JSON`에 JSON 전체를 비밀 값으로 설정합니다. 이 계정에는 Firestore 읽기 권한만 부여하는 것을 권장합니다.
- `WC_AI_STAFF_FIREBASE_PROJECT_ID`는 기본값이 `points2026-f5e50`입니다.
- 서비스 계정 JSON, 개인 키, 토큰은 GitHub에 커밋하지 않습니다.

### 엔드포인트

| Method | Path | 설명 |
|---|---|---|
| GET | `/healthz` | Render 상태 확인용 공개 헬스체크 |
| GET | `/api/health` | API 상태 확인 |
| GET | `/api/members` | 학생 회원의 최소 프로필 조회 |
| GET | `/api/points` | 학생별 상벌점 조회 |
| GET | `/api/attendance` | 출석 기록 조회. `start_date`, `end_date`는 YYYY-MM-DD, 기본 최근 30일 |
| GET | `/api/security` | API 활성화·읽기 전용 설정 상태 |
| GET | `/api/reports` | 회원·점수·출석 요약. 기본 최근 30일 |

현재 모든 WC AI STAFF 데이터 엔드포인트는 GET 전용이며 Firestore 쓰기 기능은 구현하지 않았습니다. `/api/security`는 설정 상태만 반환하며 보안 이벤트 로그는 아직 연결하지 않았습니다.
