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
