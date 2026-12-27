from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from security import Actor, authenticate_actor, authority_policy, inspect_owner_admin_claim, set_owner_admin_claim

app = FastAPI(
    title="WC AI STAFF",
    version="0.3.0",
    description="Independent, owner-governed administration backend for 25withcoding.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://25withcoding.kr",
        "https://www.25withcoding.kr",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type", "X-WC-STAFF-KEY"],
)


@app.get("/")
async def root():
    return {
        "status": "online",
        "service": "WC AI STAFF",
        "version": app.version,
    }


@app.get("/health")
async def health():
    # Intentionally public so Render can perform health checks.
    return {"status": "healthy"}


@app.get("/auth/me")
async def who_am_i(actor: Actor = Depends(authenticate_actor)):
    return {
        "authenticated": True,
        "actor": {
            "id": actor.actor_id,
            "email": actor.email,
            "type": actor.actor_type,
            "priority": actor.priority,
            "permissions": ["*"],
        },
    }


@app.get("/admin/authority-policy")
async def get_authority_policy(actor: Actor = Depends(authenticate_actor)):
    return {
        "requested_by": actor.actor_type,
        "policy": authority_policy(),
    }


@app.post("/admin/owner-admin-claim")
async def enable_owner_admin_claim(actor: Actor = Depends(authenticate_actor)):
    """One-time setup: grant admin=true to the configured owner, preserving other claims."""
    if actor.actor_type != "ai_staff":
        from fastapi import HTTPException
        raise HTTPException(status_code=403, detail="Only AI STAFF may run this setup operation.")
    return {
        "requested_by": actor.actor_type,
        "owner": set_owner_admin_claim(),
    }


@app.get("/admin/owner-admin-claim")
async def get_owner_admin_claim(actor: Actor = Depends(authenticate_actor)):
    """Read the configured owner's admin custom claim; never changes account data."""
    return {
        "requested_by": actor.actor_type,
        "owner": inspect_owner_admin_claim(),
    }
