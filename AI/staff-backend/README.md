# WC AI STAFF Backend

An independent backend foundation for the 25withcoding AI staff system.

## Isolation

- This service is separate from the existing Coby backend.
- It does not import or modify `AI/backend`.
- It does not use DeepSeek or the Coby `AI_API_KEY`.
- No Firebase credentials or write-capable integrations are configured at this stage.

## Current endpoints

- `GET /` — service identity and online status.
- `GET /health` — health-check response.

Business/API endpoints will be added only when explicitly requested.

## Run locally

```bash
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```
