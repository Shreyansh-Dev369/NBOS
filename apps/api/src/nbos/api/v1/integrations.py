"""External & MCP integration readiness and governed MCP server endpoints."""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from nbos.api.dependencies import get_client_ip, require_permission
from nbos.core.config import Settings, get_settings
from nbos.db.repository import TenantContext
from nbos.db.session import get_db_session
from nbos.schemas.ai import (
    MCPServerCreate,
    MCPServerRead,
    MCPServerUpdate,
    MCPToolExecuteRequest,
    MCPToolExecuteResponse,
    MCPToolRead,
    MCPToolUpdate,
)
from nbos.schemas.platform import IntegrationRead
from nbos.services.integration_service import list_integrations
from nbos.services.mcp_service import (
    create_mcp_server,
    delete_mcp_server,
    discover_server_tools,
    list_mcp_servers,
    run_mcp_tool,
    update_mcp_server,
    update_mcp_tool,
)

router = APIRouter(
    prefix="/api/v1/organizations/{org_id}/integrations",
    tags=["Integrations"],
)


@router.get("", response_model=list[IntegrationRead])
async def list_integrations_endpoint(
    tenant: TenantContext = Depends(require_permission("integrations.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[IntegrationRead]:
    rows = await list_integrations(session, tenant=tenant)
    return [IntegrationRead.model_validate(r, from_attributes=True) for r in rows]


@router.get("/mcp", response_model=list[MCPServerRead])
async def list_mcp_servers_endpoint(
    tenant: TenantContext = Depends(require_permission("integrations.read")),
    session: AsyncSession = Depends(get_db_session),
) -> list[MCPServerRead]:
    return await list_mcp_servers(session, tenant=tenant)


@router.post("/mcp", response_model=MCPServerRead, status_code=status.HTTP_201_CREATED)
async def create_mcp_server_endpoint(
    payload: MCPServerCreate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("integrations.manage")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MCPServerRead:
    return await create_mcp_server(
        session,
        tenant=tenant,
        payload=payload,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.patch("/mcp/{server_id}", response_model=MCPServerRead)
async def update_mcp_server_endpoint(
    server_id: uuid.UUID,
    payload: MCPServerUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("integrations.manage")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MCPServerRead:
    return await update_mcp_server(
        session,
        tenant=tenant,
        server_id=server_id,
        payload=payload,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.delete("/mcp/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_mcp_server_endpoint(
    server_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("integrations.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> None:
    await delete_mcp_server(
        session,
        tenant=tenant,
        server_id=server_id,
        ip_address=get_client_ip(request),
    )


@router.post("/mcp/{server_id}/discover", response_model=MCPServerRead)
async def discover_mcp_server_endpoint(
    server_id: uuid.UUID,
    request: Request,
    tenant: TenantContext = Depends(require_permission("integrations.manage")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MCPServerRead:
    return await discover_server_tools(
        session,
        tenant=tenant,
        server_id=server_id,
        settings=settings,
        ip_address=get_client_ip(request),
    )


@router.patch("/mcp/{server_id}/tools/{tool_id}", response_model=MCPToolRead)
async def update_mcp_tool_endpoint(
    server_id: uuid.UUID,
    tool_id: uuid.UUID,
    payload: MCPToolUpdate,
    request: Request,
    tenant: TenantContext = Depends(require_permission("integrations.manage")),
    session: AsyncSession = Depends(get_db_session),
) -> MCPToolRead:
    return await update_mcp_tool(
        session,
        tenant=tenant,
        server_id=server_id,
        tool_id=tool_id,
        payload=payload,
        ip_address=get_client_ip(request),
    )


@router.post("/mcp/{server_id}/tools/{tool_id}/execute", response_model=MCPToolExecuteResponse)
async def execute_mcp_tool_endpoint(
    server_id: uuid.UUID,
    tool_id: uuid.UUID,
    payload: MCPToolExecuteRequest,
    request: Request,
    tenant: TenantContext = Depends(require_permission("integrations.read")),
    session: AsyncSession = Depends(get_db_session),
    settings: Settings = Depends(get_settings),
) -> MCPToolExecuteResponse:
    return await run_mcp_tool(
        session,
        tenant=tenant,
        server_id=server_id,
        tool_id=tool_id,
        payload=payload,
        settings=settings,
        ip_address=get_client_ip(request),
    )
