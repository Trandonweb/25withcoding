# Worker recovery log — 2026-12-28

## Production restoration

- Worker: `25withcoding-security`
- Restored version: `129`
- Version ID: `87835ea2-afe6-4f94-b938-327d884b3d39`
- Deployment ID: `50924361-2222-476d-aa10-deaf3f3abbf6`
- Traffic allocation: 100%
- Handler verified in version metadata: `fetch`
- Binding verified in version metadata: `SECURITY_KV`
- KV namespace ID: `81bf43ec03e94d9e88f6235a029cc15e` (existing namespace; not recreated)
- Source: repository `cloudflare/25withcoding-security/worker.js`, documented as a recovery candidate based on verified version 8.
- The uploaded version passed JavaScript syntax parsing before upload.

## Historical version 24

- Version number: `24`
- Version ID: `22886c93-f51a-4741-a476-35c1d27fe6ac`
- Metadata confirms `fetch` handler and `SECURITY_KV` binding to the same namespace.
- Cloudflare rejected attempts to create a new deployment from the historical v24 and v17 version IDs with `Version not found`.
- The Cloudflare API content retrieval attempt did not return the historical version's source bytes. Therefore this repository does NOT claim that the v129 source is an exact copy of v24.
- Exact v24 source backup remains pending until its source can be recovered from an accessible backup/export.

## Verification still required

- Version metadata and 100% deployment allocation were confirmed.
- An end-to-end request test with a signed-in administrator account remains to be completed.
- Do not delete or recreate the existing `SECURITY_KV` namespace.
- Do not deploy any version unless metadata confirms both `fetch` and `SECURITY_KV`.
