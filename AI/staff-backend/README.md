# WC AI STAFF Backend

Independent administration backend for the 25withcoding club website.

## Isolation

- Separate Render service and source directory from the existing Coby backend.
- Does not import or modify `AI/backend`.
- Does not use DeepSeek, Coby, or the Coby `AI_API_KEY`.
- Firebase Admin is initialized only when Firebase Admin functionality is requested.

## Authority model

- **Owner**: Firebase ID token, matching `WC_OWNER_EMAIL`, with the Firebase custom claim `admin: true`. Priority: 200.
- **AI STAFF**: `X-WC-STAFF-KEY` matching `WC_AI_STAFF_TOKEN`. Logical identity: `chatgpt@auth.25withcoding.kr`. Priority: 100.
- Both principals receive wildcard (`*`) permissions.
- If commands conflict, the owner's command takes precedence.
- Authentication and authorization events are recorded in Render application logs. No Firestore audit writes are made.

## Required Render environment variables

Set these on the `wc-ai-staff` service only:

- `WC_OWNER_EMAIL`: the exact Firebase Auth email of the human owner.
- `WC_AI_STAFF_TOKEN`: a long, random secret used only by AI STAFF. Send it in the `X-WC-STAFF-KEY` header.
- `WC_STAFF_FIREBASE_SERVICE_ACCOUNT_JSON`: Firebase Admin service-account JSON for the existing `points2026` project.
- `WC_STAFF_FIREBASE_PROJECT_ID`: `points2026-f5e50`.

Never commit these values or put them in frontend code. Do not reuse Coby's Render environment variables or modify the Coby service.

## Endpoints

- `GET /` — service status.
- `GET /health` — public Render health check.
- `GET /auth/me` — authenticated principal details.
- `GET /admin/authority-policy` — authenticated authority policy.
- `GET /admin/owner-admin-claim` — authenticated, read-only check of whether the configured owner's Firebase custom claims contain `admin: true`. Returns only the claim's boolean value plus the account email and UID; it does not modify the account.

## Safe manual authentication check

1. Open `https://wc-ai-staff.onrender.com/docs` over HTTPS.
2. In Render Dashboard → `wc-ai-staff` → Environment, copy the value of `WC_AI_STAFF_TOKEN` locally. Never send it in chat, commit it, or put it in a URL.
3. In the API docs, choose **Authorize** and enter that value for `X-WC-STAFF-KEY`.
4. Call `GET /admin/owner-admin-claim`. A successful response reports whether the configured Firebase owner currently has `admin: true`; this endpoint is read-only.
5. When finished, clear the authorization in the docs using **Logout**.

## Current implementation boundary

The authentication and authority foundation is implemented. The owner-claim diagnostic is read-only. Individual attendance, member, points, settings, and security operations still need their own API handlers and verified Firestore data mapping before they can execute. No business-data writes are performed by this release.

## Run locally

```bash
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```
