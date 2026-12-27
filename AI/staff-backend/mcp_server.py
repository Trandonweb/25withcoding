"""Authenticated MCP bridge for the WC AI STAFF umbrella REST API."""
from __future__ import annotations

import os
from typing import Any, Literal

import httpx
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("WC AI STAFF", stateless_http=True)
MODULES = Literal["attendance", "points", "wcp", "chat", "recruitment", "admin", "security", "announcements"]


def _base_url() -> str:
    return os.getenv("WC_AI_STAFF_BASE_URL", "https://wc-ai-staff.onrender.com").rstrip("/")


def _staff_key() -> str:
    key = os.getenv("WC_AI_STAFF_TOKEN", "")
    if not key:
        raise RuntimeError("WC AI STAFF server authentication is not configured.")
    return key


async def _request(method: str, path: str, *, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    headers = {"X-WC-STAFF-KEY": _staff_key()}
    async with httpx.AsyncClient(base_url=_base_url(), timeout=50.0) as client:
        response = await client.request(method, path, json=payload, headers=headers)
    try:
        data = response.json()
    except ValueError:
        data = {"message": response.text[:2000]}
    if response.status_code >= 400:
        detail = data.get("detail", data) if isinstance(data, dict) else data
        raise RuntimeError(f"WC AI STAFF API returned HTTP {response.status_code}: {detail}")
    if not isinstance(data, dict):
        return {"result": data}
    return data


@mcp.tool()
async def wc_ai_staff_capabilities() -> dict[str, Any]:
    """List all available WC AI STAFF modules, operations, required permissions, and which operations change data."""
    return await _request("GET", "/api/capabilities")


@mcp.tool()
async def wc_ai_staff_execute(
    module: MODULES,
    operation: str,
    path_params: dict[str, str] | None = None,
    query: dict[str, str | int | float | bool] | None = None,
    body: dict[str, Any] | None = None,
    confirm_change: bool = False,
) -> dict[str, Any]:
    """Execute one allowlisted operation through the WC AI STAFF umbrella API. Before any operation that changes club data, obtain the user's explicit approval for the exact change and set confirm_change=true. Never set it for a change inferred from context alone. Read-only operations do not require confirmation."""
    capabilities = await _request("GET", "/api/capabilities")
    operation_info = (
        capabilities.get("operations", {})
        .get(module, {})
        .get(operation)
    )
    if operation_info is None:
        raise ValueError("Unknown module operation. Call wc_ai_staff_capabilities to inspect supported operations.")
    if operation_info.get("mutatesData") is True and confirm_change is not True:
        raise PermissionError("This operation changes club data. Obtain the user's explicit approval for this exact change, then call again with confirm_change=true.")
    if operation_info.get("mutatesData") is False and confirm_change:
        raise ValueError("confirm_change must be false for read-only operations.")
    request_body: dict[str, Any] = {
        "module": module,
        "operation": operation,
        "path_params": path_params or {},
        "query": query or {},
    }
    if body is not None:
        request_body["body"] = body
    return await _request("POST", "/api/execute", payload=request_body)
