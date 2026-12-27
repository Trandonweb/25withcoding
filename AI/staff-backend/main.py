from fastapi import Depends, FastAPI, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field
from fastapi.middleware.cors import CORSMiddleware

from security import (
    Actor, authenticate_actor, authority_policy, complete_ownership_transfer,
    inspect_owner_admin_claim, issue_ownership_transfer,
)

app = FastAPI(
    title="WC AI STAFF",
    version="0.4.0",
    description="Independent, owner-governed administration backend for 25withcoding.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["https://25withcoding.kr", "https://www.25withcoding.kr"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["Authorization", "Content-Type", "X-WC-STAFF-KEY"],
)


class TransferIssueRequest(BaseModel):
    target_email: EmailStr = Field(description="The exact email of the already-created Firebase account that will receive ownership.")


class TransferCompleteRequest(BaseModel):
    one_time_key: str = Field(min_length=20, max_length=200, description="One-time transfer key issued to this exact Firebase account.")


@app.get("/")
async def root():
    return {"status": "online", "service": "WC AI STAFF", "version": app.version}


@app.get("/health")
async def health():
    return {"status": "healthy"}


@app.get("/auth/me")
async def who_am_i(actor: Actor = Depends(authenticate_actor)):
    return {"authenticated": True, "actor": {"id": actor.actor_id, "email": actor.email,
            "type": actor.actor_type, "priority": actor.priority, "permissions": ["*"]}}


@app.get("/admin/authority-policy")
async def get_authority_policy(actor: Actor = Depends(authenticate_actor)):
    return {"requested_by": actor.actor_type, "policy": authority_policy()}


@app.get("/admin/owner-admin-claim")
async def get_owner_admin_claim(actor: Actor = Depends(authenticate_actor)):
    return {"requested_by": actor.actor_type, "owner": inspect_owner_admin_claim()}


@app.post("/admin/ownership-transfer/issue")
async def issue_transfer(body: TransferIssueRequest, actor: Actor = Depends(authenticate_actor)):
    if actor.actor_type != "owner":
        raise HTTPException(status_code=403, detail="Only the current owner can issue a transfer key.")
    return {"requested_by": actor.actor_type, "transfer": issue_ownership_transfer(actor, str(body.target_email))}


@app.post("/admin/ownership-transfer/complete")
async def complete_transfer(body: TransferCompleteRequest, request: Request):
    # The destination account proves its identity with its own Firebase ID token.
    return {"transfer": complete_ownership_transfer(request, body.one_time_key)}
