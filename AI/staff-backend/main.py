from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, EmailStr, Field
from fastapi.middleware.cors import CORSMiddleware

from modules import get_module, list_modules
from attendance import router as attendance_router
from points import router as points_router
from wcp import router as wcp_router
from chat import router as chat_router
from recruitment import router as recruitment_router
from admin_console import router as admin_console_router
from security_api import router as security_router
from announcements import router as announcements_router, public_router as public_announcements_router, notifications_router, public_notifications_router
from umbrella import router as umbrella_router
from mcp_server import mcp as wc_mcp
import hmac
import os
from security import (
    Actor, authenticate_actor, authority_policy, complete_ownership_transfer,
    inspect_owner_admin_claim, issue_ownership_transfer,
)

wc_mcp.settings.streamable_http_path = "/"
mcp_app = wc_mcp.streamable_http_app()

app = FastAPI(
    title="WC AI STAFF",
    version="1.2.0",
    description="Independent, owner-governed administration backend for 25withcoding.",
    lifespan=mcp_app.router.lifespan_context,
)


@app.middleware("http")
async def protect_mcp_endpoint(request: Request, call_next):
    if request.url.path == "/mcp" or request.url.path.startswith("/mcp/"):
        expected = os.getenv("WC_AI_STAFF_TOKEN", "")
        supplied = request.headers.get("X-WC-STAFF-KEY", "")
        if not expected or not supplied or not hmac.compare_digest(expected, supplied):
            return JSONResponse(status_code=401, content={"detail": "A valid WC AI STAFF key is required for MCP access."})
    return await call_next(request)


app.include_router(umbrella_router)
app.mount("/mcp", mcp_app)
app.include_router(attendance_router)
app.include_router(points_router)
app.include_router(wcp_router)
app.include_router(chat_router)
app.include_router(recruitment_router)
app.include_router(admin_console_router)
app.include_router(security_router)
app.include_router(announcements_router)
app.include_router(public_announcements_router)
app.include_router(notifications_router)
app.include_router(public_notifications_router)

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


@app.get("/admin/modules")
async def get_admin_modules(actor: Actor = Depends(authenticate_actor)):
    """List the eight approved responsibility areas and their implementation status."""
    return {
        "requested_by": actor.actor_type,
        "count": len(list_modules()),
        "modules": list_modules(),
        "notice": "All eight responsibility modules now have dedicated API routers. Some actions remain read-only by design; see each module contract and the API documentation.",
    }


@app.get("/admin/modules/{module_id}")
async def get_admin_module(module_id: str, actor: Actor = Depends(authenticate_actor)):
    """Return one module's scope and current implementation status."""
    module = get_module(module_id)
    if module is None:
        raise HTTPException(status_code=404, detail="Unknown WC AI STAFF module.")
    return {"requested_by": actor.actor_type, "module": module}


@app.post("/admin/ownership-transfer/issue")
async def issue_transfer(body: TransferIssueRequest, actor: Actor = Depends(authenticate_actor)):
    if actor.actor_type != "owner":
        raise HTTPException(status_code=403, detail="Only the current owner can issue a transfer key.")
    return {"requested_by": actor.actor_type, "transfer": issue_ownership_transfer(actor, str(body.target_email))}


@app.post("/admin/ownership-transfer/complete")
async def complete_transfer(body: TransferCompleteRequest, request: Request):
    # The destination account proves its identity with its own Firebase ID token.
    return {"transfer": complete_ownership_transfer(request, body.one_time_key)}
