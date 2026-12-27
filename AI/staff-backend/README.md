# WC AI STAFF Backend

Independent administration backend for the 25withcoding club website.

## Isolation
- Separate Render service and source directory from the existing Coby backend.
- Does not import or modify `AI/backend`.
- Does not use DeepSeek, Coby, or the Coby `AI_API_KEY`.
- Firebase Admin is initialized only when needed.

## Authority model
- The current owner is identified by Firebase UID in the server-only Firestore document `_system/wc_ai_staff_authority`.
- On first valid sign-in, the account matching `WC_OWNER_EMAIL` bootstraps that registry. The backend grants that account the Firebase custom claim `admin: true`, preserving other claims.
- AI STAFF authenticates with `X-WC-STAFF-KEY` matching `WC_AI_STAFF_TOKEN`.
- Owner priority is 200; AI STAFF priority is 100. Both currently have wildcard authority, and the owner's command wins conflicts.
- The AI STAFF credential cannot issue or complete an ownership transfer.

## Ownership transfer (target-bound)
1. The current owner signs in with their Firebase ID token.
2. The current owner calls `POST /admin/ownership-transfer/issue` with the exact email of an already-created Firebase account.
3. The backend generates a cryptographically random one-time key, stores only its SHA-256 hash, binds it to the target account's Firebase UID and email, and expires it after 24 hours. The raw key is returned once.
4. The target account signs in and calls `POST /admin/ownership-transfer/complete` with its own Firebase ID token and the key.
5. The backend verifies both the key and exact target UID/email, grants the target `admin: true`, atomically changes the server-side owner registry, then removes the former owner's admin claim. The registry is authoritative, so the former owner is denied even if claim cleanup encounters an error.
6. The key is consumed on successful transfer and cannot be reused.

The target Firebase account must exist before key issuance. Do not send transfer keys or Firebase ID tokens in chat, URLs, screenshots, or logs. Transfer keys are displayed only once.

## Required Render environment variables
- `WC_OWNER_EMAIL`: initial bootstrap owner's Firebase Auth email. After registry initialization, the Firestore owner UID is authoritative.
- `WC_AI_STAFF_TOKEN`: long random secret for the AI STAFF principal.
- `WC_STAFF_FIREBASE_SERVICE_ACCOUNT_JSON`: Firebase Admin service-account JSON for the existing project.
- `WC_STAFF_FIREBASE_PROJECT_ID`: `points2026-f5e50`.

Never commit secrets or put them in frontend code. Do not reuse Coby's environment variables or modify the Coby service.

## Endpoints
- `GET /` and `GET /health`: public status and health.
- `GET /auth/me`: authenticated principal.
- `GET /admin/authority-policy`: authenticated authority policy.
- `GET /admin/owner-admin-claim`: read-only current owner claim status.
- `GET /admin/modules`: authenticated list of all eight responsibility modules and implementation status.
- `GET /admin/modules/{module_id}`: authenticated detail for one module.
- `GET /admin/attendance/{YYYY-MM-DD}`: authenticated read-only student attendance detail for a date.
- `GET /admin/attendance?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD`: authenticated read-only stored attendance summary for a date range (maximum 94 days).
- `GET /admin/points`: authenticated read-only current member scores, overall/grade rankings, and shared reward-goal status.
- `GET /admin/points/{student_id}`: authenticated read-only current score and rank for one member.
- `GET /admin/wcp`: authenticated read-only WC Chip member balances, products, recent orders, ledger entries, and administrator notifications.
- `GET /admin/wcp/{student_id}`: authenticated read-only WC Chip balance, ledger, orders, and notifications for one member.
- `GET /admin/chat`: authenticated read-only chat-room metadata and latest-message metadata.
- `GET /admin/chat/{room_id}`: authenticated read-only room participants and recent message metadata (maximum 150).
- `POST /admin/ownership-transfer/issue`: current owner only; requires `target_email`.
- `POST /admin/ownership-transfer/complete`: destination Firebase account only; requires `one_time_key` and its own Firebase ID token.

## Registered responsibility modules
- `attendance`: 출석 관리
- `points`: 상벌점 관리
- `wcp`: WC Chip (WCP) 관리
- `chat`: 채팅 관리
- `recruitment`: 신규 부원 모집 관리
- `admin`: 관리자 페이지 관리
- `security`: 보안 관리
- `announcements`: 공지 및 알림 관리

Attendance, points, and WC Chip are the first operational modules. All three APIs are read-only. Attendance returns stored attendance records and student-level statuses; it does not finalize pending attendance, change scores, or modify settings. Points returns current scores and rankings; it does not change scores. A complete score ledger is not maintained by every existing score-changing workflow, so the points API explicitly does not claim to provide complete history. WC Chip returns current wallet balances, products, orders, notifications, and existing ledger records; it does not issue or deduct chips, edit products, or process orders. Chat returns room and member metadata plus message type, timestamp, sender ID, and read counts. Conversation bodies and file contents are deliberately excluded from the overview endpoints. The remaining modules are still catalogue-only. No Firestore security rules or existing website pages were changed.

## Current implementation boundary
This release includes authentication, owner registry bootstrap, target-bound ownership transfer, and the authenticated module catalogue. The eight business areas are registered, but their data operations remain unimplemented pending exact field definitions, read/write boundaries, and approval rules. No Firestore security rules or existing website pages were changed.
