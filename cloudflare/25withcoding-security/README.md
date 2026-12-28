# 25withcoding-security Worker

## Production status

- Production Worker: `25withcoding-security`
- Active production version: `129` (restored 2026-12-28)
- Active version ID: `87835ea2-afe6-4f94-b938-327d884b3d39`
- Current deployment ID: `50924361-2222-476d-aa10-deaf3f3abbf6`
- Traffic allocation: 100%
- Route: `25withcoding.kr/api/security/*`
- Verified production binding: `SECURITY_KV` → existing namespace `81bf43ec03e94d9e88f6235a029cc15e`
- Verified handler: `fetch`
- Restored source: `worker.js`; this is the repository recovery candidate documented as based on verified v8, not a verified byte-for-byte copy of v24.
- Historical v24: `22886c93-f51a-4741-a476-35c1d27fe6ac` had `fetch` and `SECURITY_KV`, but Cloudflare rejected redeployment of its historical version ID.
- v34 and v35 are known broken uploads (no fetch handler and no bindings); do not deploy them.

## Authentication design

- The Worker validates Firebase ID tokens through Firebase Authentication.
- It reads `users/{studentId}` through the Firestore REST API using the same Firebase ID token.
- Firestore Security Rules remain in force for the read.
- The Worker checks the document's `role` against the allowed administrator roles.
- The student ID must contain exactly five digits.
- No service-account private key or service-account secrets are required by this implementation.
- The Firebase Web API key is a public client configuration value already used by the website; it is not a substitute for authentication or authorization.

## Deployment guard

- The only approved Wrangler config is `cloudflare/25withcoding-security/wrangler.toml`.
- It explicitly pins the production Worker name, compatibility date, and existing `SECURITY_KV` namespace ID.
- From the repository root, use only:
  `npx wrangler deploy --config cloudflare/25withcoding-security/wrangler.toml`
- Never deploy this Worker using a generic/root Wrangler config, a different Worker name, or an ad-hoc dashboard/quick-editor upload.
- Before any production deployment, inspect the uploaded version metadata and confirm it has a `fetch` handler and `SECURITY_KV` binding. If either is missing, do not deploy it.
- After deployment, confirm the deployment routes 100% traffic to the intended version and verify the security API.
- Do not modify unrelated Workers, routes, Firebase projects, or Firestore rules during this Worker deployment.

## Recovery history

- Versions 24, 17, 15, 13, 8, 7, 6, and 5 were the only versions in the inspected version history whose metadata included both a `fetch` handler and `SECURITY_KV`.
- Historical v24 was not deployable through the current Cloudflare deployment API (`Version not found`).
- Version 129 was uploaded from the repository recovery candidate and deployed to 100% traffic.
- Existing KV namespace and data were preserved; no namespace was recreated or reset.
- Exact v24 source bytes have not yet been recovered. See `recovery-log-2026-12-28.md`.
- A successful authenticated admin request still needs an end-to-end test with a signed-in administrator account.

## Safety

- Never commit ID tokens, private keys, or other secret values to this repository.
- Do not change the site's sign-in/sign-out pages or Firestore rules as part of this Worker recovery.
