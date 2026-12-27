## ChatGPT plugin / MCP connection (v1.2.0)

The same Render service exposes a Streamable HTTP MCP endpoint at:

- `https://wc-ai-staff.onrender.com/mcp/`

The MCP bridge provides two tools:

- `wc_ai_staff_capabilities`: read the allowlisted operations and mutation metadata.
- `wc_ai_staff_execute`: invoke one allowlisted operation through `POST /api/execute`.

MCP requests must include the `X-WC-STAFF-KEY` header. The key is checked at the MCP edge and is never stored in the plugin package. The MCP bridge uses the server-side `WC_AI_STAFF_TOKEN` to call the umbrella API; do not expose or log this value.

For the portable ChatGPT plugin package, configure remote Streamable HTTP with API-key auth using custom header `X-WC-STAFF-KEY`. The user enters the existing key in the host's secure connection flow.

The MCP tool checks the capability registry before execution. For any operation marked `mutatesData: true`, it requires `confirm_change=true`; plugin instructions require explicit user approval for the exact change first. The umbrella API still performs its own authentication, allowlist, permission, validation, audit, and priority-queue checks.

## Umbrella API (v1.1.0)

The single entry point for the eight business modules is:

- `GET /api/capabilities`: authenticated list of supported module operations and authority/queue policy.
- `POST /api/execute`: authenticated allowlisted command dispatcher. It accepts only a module, operation, exact path parameters, query values, and an optional JSON body. It does not accept arbitrary URLs, HTTP methods, or internal paths.
- The dispatcher checks the caller's module permission, then forwards the request in-process to the existing business router. The business router authenticates and validates the command again, so its existing validation and audit behavior remain in force.

Example read request:

```json
{
  "module": "points",
  "operation": "overview.get"
}
```

Example member lookup:

```json
{
  "module": "wcp",
  "operation": "member.get",
  "path_params": {"student_id": "20623"}
}
```

Example balance adjustment (the `request_id` is required and must be unique for each intended adjustment):

```json
{
  "module": "wcp",
  "operation": "balance.adjust",
  "body": {
    "student_id": "20623",
    "amount": 10,
    "reason": "Approved club reward",
    "request_id": "reward-2026-12-001"
  }
}
```

### Priority arbitration

- Current owner: priority 200. AI STAFF: priority 100.
- Conflicting writes are serialized through Firestore-backed queue and lease documents. WCP mutations share one queue because balance refunds, order stock, and product changes can overlap; administrator role changes share one queue because committee-chair uniqueness is global. Attendance settings, chat rooms, recruitment applicants, and announcements use per-resource queues.
- Pending commands are ordered by priority (higher first), then queue time. A 200 ms collection window helps commands arriving together be ordered before dispatch.
- An already executing atomic operation is allowed to finish; a higher-priority command waiting behind it runs before lower-priority pending commands.
- Requests waiting longer than 45 seconds receive `503` and may be retried.
- This is per-resource conflict arbitration, not a cancellation mechanism. It does not interrupt a business operation already executing.

The umbrella API intentionally does not proxy ownership-transfer issue/complete routes. Those remain separate protected flows so one-time transfer credentials are not mixed into general command dispatch.

# WC AI STAFF Backend

Independent administration backend for the 25withcoding club website.

## Isolation
- Separate Render service and source directory from the existing Coby backend.
- Does not import or modify `AI/backend`.
- Does not use DeepSeek, Coby, or the Coby `AI_API_KEY`.
- Firebase Admin uses the existing `points2026-f5e50` project.
- No Firestore security rules are changed by this backend.

## Authority model
- The current owner is identified by Firebase UID in the server-only Firestore document `_system/wc_ai_staff_authority`.
- On first valid sign-in, the account matching `WC_OWNER_EMAIL` bootstraps that registry. The backend grants that account the Firebase custom claim `admin: true`, preserving other claims.
- AI STAFF authenticates with `X-WC-STAFF-KEY` matching `WC_AI_STAFF_TOKEN`.
- Owner priority is 200; AI STAFF priority is 100. Both currently have wildcard authority. The umbrella API serializes pending writes to the same resource through the Firestore-backed priority queue documented above.
- The AI STAFF credential cannot issue or complete an ownership transfer.
- Business writes made through the new APIs are recorded in `wc_ai_staff_audit_logs` in the same Firestore batch/transaction where supported.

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

## Common authentication
- Administrative routes accept either the AI STAFF key in `X-WC-STAFF-KEY` or a Firebase ID token belonging to the current registered owner.
- The personal notification route accepts a Firebase ID token for an active `NNNNN@auth.25withcoding.kr` student account and enforces self-only access.
- Public announcement listing exposes published announcement documents only.
- No endpoint returns service-account JSON, API keys, Firebase ID tokens, or password material.

## API endpoints

### Status and authority
- `GET /`, `GET /health`: public service status and health.
- `GET /auth/me`: authenticated principal.
- `GET /admin/authority-policy`: authenticated authority policy.
- `GET /admin/owner-admin-claim`: read-only current owner claim status.
- `GET /admin/modules`, `GET /admin/modules/{module_id}`: responsibility catalogue and API status.

### 1. Attendance
- `GET /admin/attendance/{YYYY-MM-DD}`: date-specific student statuses and counts.
- `GET /admin/attendance?start_date=YYYY-MM-DD&end_date=YYYY-MM-DD`: stored attendance summary; maximum 94 days.
- `GET /admin/attendance/settings`: current closed dates and date-specific exclusions.
- `POST /admin/attendance/settings/closed-dates/{YYYY-MM-DD}`: add a closed date.
- `DELETE /admin/attendance/settings/closed-dates/{YYYY-MM-DD}`: remove a closed date.
- `PUT /admin/attendance/settings/exclusions/{YYYY-MM-DD}`: replace exclusions for one date using `{"student_ids":["12345"]}`.
- Automatic attendance finalization and score changes are intentionally not duplicated here. Existing site logic awards +2 for attendance and applies -5 for unprocessed eligible students after the attendance window. That workflow remains in `attendance.js`.

### 2. Points
- `GET /admin/points`: current member scores, overall/grade rankings, and shared reward-goal status.
- `GET /admin/points/{student_id}`: one member's current score and rank.
- Score mutations and bonus issuance are intentionally not exposed. Existing discipline processing includes COBY validation and daily limits; the backend does not bypass that workflow. The site does not maintain a complete ledger for every score mutation, so no complete history is claimed.

### 3. WC Chip (WCP)
- `GET /admin/wcp`: member balances, products, recent orders, history, and administrator-audience notifications.
- `GET /admin/wcp/{student_id}`: one member's balance, history, orders, and notifications.
- `POST /admin/wcp/adjust`: audited, idempotent balance adjustment; body requires `student_id`, non-zero integer `amount`, `reason`, and a unique `request_id` (12–80 letters/numbers/`_`/`-`). Reusing the same `request_id` with the same payload returns the original result without applying the balance change twice; reusing it with a different payload returns `409`.
- `POST /admin/wcp/products`: create a product.
- `PATCH /admin/wcp/products/{product_id}`: update product fields.
- `DELETE /admin/wcp/products/{product_id}`: archive/deactivate a product; it does not erase historical orders.
- `PATCH /admin/wcp/orders/{order_id}`: set `processing`, `completed`, or `rejected`; rejection atomically refunds the wallet and restores finite stock.

### 4. Chat
- `GET /admin/chat`: room metadata and latest-message metadata.
- `POST /admin/chat`: create a room with a title and 1–200 existing student IDs.
- `GET /admin/chat/{room_id}`: room participants and up to 150 recent message metadata records.
- `PATCH /admin/chat/{room_id}`: rename a room and synchronize member indexes. Room closure is not exposed because the existing chat UI and Firestore rules do not enforce a closed-room write lock.
- `POST /admin/chat/{room_id}/participants`: add a student using `{"student_id":"12345"}`.
- `DELETE /admin/chat/{room_id}/participants/{student_id}`: remove a participant, except the room creator.
- Message bodies, poll choices/votes, and file contents are not returned or modified by these routes.

### 5. Recruitment
- `GET /admin/recruitment`: application list and status counts.
- `GET /admin/recruitment/{student_id}`: one application including private review fields.
- `PATCH /admin/recruitment/{student_id}/status`: update status to one of `접수`, `면접 대상`, `최종 합격`, `불합격`, `예비`.
- Applications are not deleted through this API.

### 6. Admin console
- `GET /admin/console`: member and role summary plus available operations.
- `GET /admin/console/users`: member account metadata; no email, password, or token fields.
- `PATCH /admin/console/users/{student_id}/role`: change a member role to `student`, `vice`, `president`, or `committee_chair`. The current owner account is protected; assigning a committee chair demotes any other committee chair.
- Account creation/deletion and password resets are not exposed.

### 7. Security
- `GET /admin/security`: owner claim and club-admin role posture.
- `GET /admin/security/policy`: authority policy.
- `GET /admin/security/audit?limit=100`: recent WC AI STAFF business-write audit events.
- The existing Cloudflare security gateway remains separate. Its access events and IP block/unblock operations are not proxied or changed by this API.

### 8. Announcements and notifications
- `GET /admin/announcements`: list WC AI STAFF announcements.
- `POST /admin/announcements`: create a draft or published announcement; optional `notify_members` creates one broadcast notification record.
- `PATCH /admin/announcements/{announcement_id}`: edit content or status.
- `DELETE /admin/announcements/{announcement_id}`: archive rather than permanently delete.
- `GET /public/announcements`: public published-only announcement feed.
- `GET /admin/notifications`, `POST /admin/notifications`: list and create individual/broadcast notification records.
- `GET /public/notifications/{student_id}`: self-only feed; requires a Firebase student ID token matching the requested student ID.
- These records use dedicated `wc_ai_staff_announcements` and `wc_ai_staff_notifications` collections. They do not modify the legacy memo database or GitHub-backed `/news/news.json`.

## Implementation boundaries and known integration gaps
- The legacy memo/notice feature uses a separate Firebase project (`memo-5123c)); this backend's service account is for `points2026-f5e50` and does not access that project.
- The existing news page reads a static `/news/news.json` file from GitHub Pages. The new announcement API is a separate collection and is not yet wired into that page.
- The Cloudflare security gateway owns IP block lists and detailed web security events. This API reports that boundary and exposes only its own audit log.
- Attendance and points mutations remain in their existing site workflows to avoid duplicating automatic attendance scoring or bypassing COBY discipline validation.
- No existing website pages, Cloudflare worker, Coby backend, or Firestore security rules were changed by this API work.
