# 25withcoding make-main API (Render)

This is a separate Node.js API service for the existing `/make_main/` editor.
It does not replace or modify the existing Cloudflare Worker.

## Render settings

- Runtime: Node
- Root Directory: `render/make-main-api`
- Build Command: `npm install`
- Start Command: `npm start`
- Instance: Free is sufficient for initial testing

## Environment

Add the existing GitHub fine-grained token as a Render Secret:

- `GITHUB_TOKEN`: GitHub token with the minimum required Contents read/write permission for `Trandonweb/25withcoding`
- `FIREBASE_SERVICE_ACCOUNT_JSON`: the complete Firebase service-account JSON for project `points2026-f5e50`. Create a private service-account key in Google Cloud / Firebase project settings and paste the entire JSON as a Render Secret. Never commit this value to GitHub or expose it in browser code.

The service-account identity needs Firebase Authentication user-management permission and Firestore read/write access. The account-management endpoints use this credential only on the Render server; browser requests still require a verified Firebase ID token and an administrator role.

Do not commit secrets to this repository.

## Health check

After deployment, open `/health`. It should return:

```json
{"ok":true,"service":"25withcoding-make-main-api"}
```

The browser editor still points to the Cloudflare Worker until its API endpoint is deliberately switched after Render is tested. Do not disable the Worker before that verification.

## Application SMS (Aligo)

The /apply application-complete notification is implemented through this Render API.
It is **disabled by default**: if ALIGO_ENABLED is unset or is not exactly true,
the API returns a skipped result and sends no message.

After the Aligo account and sender number are ready, add these values as Render environment
variables (never put them in browser code or GitHub):

- ALIGO_API_KEY: Aligo API key
- ALIGO_USER_ID: Aligo user ID
- ALIGO_SENDER: registered sender number
- ALIGO_ENABLED: set to true to enable the integration
- ALIGO_LIVE_SEND: leave unset or set to false for Aligo test mode; set to true
  only after a deliberate live-send approval

The server encodes form values as EUC-KR, validates the Firebase applicant token, reads the
phone number from the saved Firestore application, and records a deterministic notification
event in smsNotifications to prevent duplicate sends. A provider-accepted response is not
proof of final handset delivery; delivery status must be checked separately with Aligo.
## WC CHIP wallet and in-app notifications

The same Render API also provides the authenticated `/wcp/` wallet backend.
The browser never writes `users/{studentId}.wcp`, purchase orders, ledger entries, or
notifications directly. The API verifies the Firebase ID token, reads the member role
using Firebase Admin SDK, and performs balance/order changes in Firestore transactions.

Collections used:
- `users/{studentId}.wcp`: current balance (integer).
- `wcp_products`: administrator-managed store catalog.
- `wcp_orders`: member purchase requests and processing status.
- `wcp_history`: append-only issuance/spending/refund ledger.
- `wcp_notifications`: in-app notifications for the affected member and club administrators.

A member purchase deducts the balance and reserves stock immediately, creates a pending
order, and notifies administrators. Administrators can mark it processing/completed or
reject it; rejection refunds the chips and restores reserved stock. Every administrator
balance adjustment creates a history record and notifies the member.

The `/wcp/` page uses the existing Render service and Firebase service account. No additional
secrets are required. Keep production Firestore rules closed: all WCP reads/writes are
performed by the trusted API using the Admin SDK.
