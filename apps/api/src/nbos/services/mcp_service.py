"""MCP server lifecycle management, tool allowlisting, discovery, and governed execution."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from nbos.ai.mcp_client import (
    MCPAuthRequiredError,
    _validate_stdio_command,
    discover_mcp_server,
    execute_mcp_tool,
)
from nbos.ai.security import decrypt_secret, encrypt_secret, validate_outbound_url
from nbos.core.config import Settings
from nbos.core.errors import (
    AppError,
    AuthorizationError,
    ConflictError,
    ModuleDisabledError,
    NotFoundError,
    ValidationError,
)
from nbos.db.models import MCPServerConfig, MCPToolEntry
from nbos.db.repository import TenantContext
from nbos.domain.permissions import VALID_PERMISSION_CODES
from nbos.schemas.ai import (
    MCPServerCreate,
    MCPServerRead,
    MCPServerUpdate,
    MCPToolExecuteRequest,
    MCPToolExecuteResponse,
    MCPToolRead,
    MCPToolUpdate,
)
from nbos.services.ai_usage_service import record_ai_execution
from nbos.services.audit_service import record_audit_event


def _tool_to_read(tool: MCPToolEntry) -> MCPToolRead:
    return MCPToolRead(
        id=tool.id,
        server_id=tool.server_id,
        tool_name=tool.tool_name,
        description=tool.description,
        input_schema_json=dict(tool.input_schema_json or {}),
        required_permission=tool.required_permission,
        risk_level=tool.risk_level,
        is_enabled=tool.is_enabled,
        last_seen_at=tool.last_seen_at,
    )


def _server_to_read(server: MCPServerConfig) -> MCPServerRead:
    return MCPServerRead(
        id=server.id,
        organization_id=server.organization_id,
        name=server.name,
        slug=server.slug,
        transport=server.transport,
        endpoint_url=server.endpoint_url,
        stdio_command=server.stdio_command,
        stdio_args_json=list(server.stdio_args_json or []),
        auth_type=server.auth_type,
        auth_header_name=server.auth_header_name,
        has_auth_secret=bool(server.encrypted_auth_secret),
        allow_private_network=server.allow_private_network,
        status=server.status,
        is_enabled=server.is_enabled,
        server_capabilities_json=dict(server.server_capabilities_json or {}),
        last_connected_at=server.last_connected_at,
        last_error=server.last_error,
        tools=[_tool_to_read(t) for t in server.tools],
        created_at=server.created_at,
        updated_at=server.updated_at,
    )


async def list_mcp_servers(
    session: AsyncSession, *, tenant: TenantContext
) -> list[MCPServerRead]:
    rows = (
        await session.execute(
            select(MCPServerConfig)
            .where(MCPServerConfig.organization_id == tenant.organization_id)
            .options(selectinload(MCPServerConfig.tools))
            .order_by(MCPServerConfig.created_at.desc())
        )
    ).scalars().all()
    return [_server_to_read(s) for s in rows]


async def create_mcp_server(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    payload: MCPServerCreate,
    settings: Settings,
    ip_address: str,
) -> MCPServerRead:
    existing = (
        await session.execute(
            select(MCPServerConfig).where(
                MCPServerConfig.organization_id == tenant.organization_id,
                MCPServerConfig.slug == payload.slug.strip(),
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"MCP server with slug '{payload.slug}' already exists.")

    clean_url = ""
    if payload.transport in {"streamable_http", "sse"}:
        if not payload.endpoint_url.strip():
            raise ValidationError("HTTP/SSE MCP server requires a valid endpoint_url.")
        clean_url = validate_outbound_url(
            payload.endpoint_url, allow_private_loopback=payload.allow_private_network
        )
    else:
        if not payload.stdio_command.strip():
            raise ValidationError("Stdio MCP server requires an allowlisted command.")
        _validate_stdio_command(
            command=payload.stdio_command, args=list(payload.stdio_args), settings=settings
        )

    enc_secret = (
        encrypt_secret(payload.auth_secret, settings.jwt_secret_key)
        if payload.auth_secret.strip()
        else ""
    )
    server = MCPServerConfig(
        organization_id=tenant.organization_id,
        name=payload.name.strip(),
        slug=payload.slug.strip(),
        transport=payload.transport,
        endpoint_url=clean_url,
        stdio_command=payload.stdio_command.strip(),
        stdio_args_json=list(payload.stdio_args),
        auth_type=payload.auth_type,
        auth_header_name=payload.auth_header_name.strip() or "Authorization",
        encrypted_auth_secret=enc_secret,
        allow_private_network=payload.allow_private_network,
        status="configured" if payload.is_enabled else "disabled",
        is_enabled=payload.is_enabled,
        created_by_user_id=tenant.user_id,
    )
    session.add(server)
    await session.flush()

    await record_audit_event(
        session,
        action="mcp.server.create",
        entity_type="mcp_server",
        entity_id=str(server.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "slug": server.slug,
            "transport": server.transport,
            "is_enabled": server.is_enabled,
        },
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(MCPServerConfig)
            .where(MCPServerConfig.id == server.id)
            .options(selectinload(MCPServerConfig.tools))
            .execution_options(populate_existing=True)
        )
    ).scalar_one()
    return _server_to_read(loaded)


async def update_mcp_server(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    server_id: uuid.UUID,
    payload: MCPServerUpdate,
    settings: Settings,
    ip_address: str,
) -> MCPServerRead:
    server = (
        await session.execute(
            select(MCPServerConfig)
            .where(
                MCPServerConfig.id == server_id,
                MCPServerConfig.organization_id == tenant.organization_id,
            )
            .options(selectinload(MCPServerConfig.tools))
        )
    ).scalar_one_or_none()
    if server is None:
        raise NotFoundError("MCP server was not found.")

    if payload.allow_private_network is not None:
        server.allow_private_network = payload.allow_private_network
    if payload.name is not None:
        server.name = payload.name.strip()
    if payload.endpoint_url is not None and server.transport in {"streamable_http", "sse"}:
        server.endpoint_url = validate_outbound_url(
            payload.endpoint_url, allow_private_loopback=server.allow_private_network
        )
    elif (
        payload.allow_private_network is False
        and server.transport in {"streamable_http", "sse"}
        and server.endpoint_url
    ):
        validate_outbound_url(server.endpoint_url, allow_private_loopback=False)
    if payload.stdio_command is not None:
        raw_args = (
            payload.stdio_args
            if payload.stdio_args is not None
            else server.stdio_args_json
        )
        _validate_stdio_command(
            command=payload.stdio_command,
            args=list(raw_args),
            settings=settings,
        )
        server.stdio_command = payload.stdio_command.strip()
    if payload.stdio_args is not None:
        _validate_stdio_command(
            command=server.stdio_command,
            args=list(payload.stdio_args),
            settings=settings,
        )
        server.stdio_args_json = list(payload.stdio_args)
    if payload.auth_type is not None:
        server.auth_type = payload.auth_type
    if payload.auth_header_name is not None:
        server.auth_header_name = payload.auth_header_name.strip() or "Authorization"
    if payload.auth_secret is not None:
        server.encrypted_auth_secret = (
            encrypt_secret(payload.auth_secret, settings.jwt_secret_key)
            if payload.auth_secret.strip()
            else ""
        )
    if payload.is_enabled is not None:
        server.is_enabled = payload.is_enabled
        if not payload.is_enabled:
            server.status = "disabled"
        elif server.status == "disabled":
            server.status = "configured"

    await record_audit_event(
        session,
        action="mcp.server.update",
        entity_type="mcp_server",
        entity_id=str(server.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"is_enabled": server.is_enabled, "status": server.status},
    )
    await session.commit()
    await session.refresh(server)
    return _server_to_read(server)


async def delete_mcp_server(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    server_id: uuid.UUID,
    ip_address: str,
) -> None:
    server = (
        await session.execute(
            select(MCPServerConfig).where(
                MCPServerConfig.id == server_id,
                MCPServerConfig.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if server is None:
        raise NotFoundError("MCP server was not found.")
    slug = server.slug
    await session.delete(server)
    await record_audit_event(
        session,
        action="mcp.server.delete",
        entity_type="mcp_server",
        entity_id=str(server_id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"slug": slug},
    )
    await session.commit()


async def discover_server_tools(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    server_id: uuid.UUID,
    settings: Settings,
    ip_address: str,
) -> MCPServerRead:
    server = (
        await session.execute(
            select(MCPServerConfig)
            .where(
                MCPServerConfig.id == server_id,
                MCPServerConfig.organization_id == tenant.organization_id,
            )
            .options(selectinload(MCPServerConfig.tools))
        )
    ).scalar_one_or_none()
    if server is None:
        raise NotFoundError("MCP server was not found.")
    if not server.is_enabled:
        raise AuthorizationError("MCP server is disabled and cannot be discovered.")

    secret = decrypt_secret(server.encrypted_auth_secret, settings.jwt_secret_key)
    server.status = "connecting"
    await session.flush()

    try:
        result = await discover_mcp_server(
            transport=server.transport,
            endpoint_url=server.endpoint_url,
            stdio_command=server.stdio_command,
            stdio_args=list(server.stdio_args_json or []),
            auth_type=server.auth_type,
            auth_header_name=server.auth_header_name,
            auth_secret=secret,
            allow_private_network=server.allow_private_network,
            settings=settings,
        )
    except MCPAuthRequiredError as exc:
        server.status = "auth_required"
        server.last_error = exc.message
        await record_audit_event(
            session,
            action="mcp.server.discover",
            entity_type="mcp_server",
            entity_id=str(server.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            outcome="failure",
            ip_address=ip_address,
            metadata={"slug": server.slug, "status": "auth_required"},
        )
        await session.commit()
        raise
    except AppError as exc:
        server.status = "connection_failed"
        server.last_error = exc.message
        await record_audit_event(
            session,
            action="mcp.server.discover",
            entity_type="mcp_server",
            entity_id=str(server.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            outcome="failure",
            ip_address=ip_address,
            metadata={"slug": server.slug, "status": "connection_failed", "code": exc.code},
        )
        await session.commit()
        raise

    now = datetime.now(UTC)
    existing_by_name = {t.tool_name: t for t in server.tools}
    for disc in result.tools:
        if disc.name in existing_by_name:
            entry = existing_by_name[disc.name]
            entry.description = disc.description
            entry.input_schema_json = disc.input_schema
            entry.last_seen_at = now
        else:
            # Discovered external tools ALWAYS default to disabled until explicitly allowlisted!
            session.add(
                MCPToolEntry(
                    organization_id=tenant.organization_id,
                    server_id=server.id,
                    tool_name=disc.name,
                    description=disc.description,
                    input_schema_json=disc.input_schema,
                    required_permission="integrations.manage",
                    risk_level="sensitive_write",
                    is_enabled=False,
                    last_seen_at=now,
                )
            )

    server.server_capabilities_json = result.capabilities
    server.status = "connected" if server.is_enabled else "disabled"
    server.last_connected_at = now
    server.last_error = ""

    await record_audit_event(
        session,
        action="mcp.server.discover",
        entity_type="mcp_server",
        entity_id=str(server.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={"discovered_tools": len(result.tools), "status": server.status},
    )
    await session.commit()
    loaded = (
        await session.execute(
            select(MCPServerConfig)
            .where(MCPServerConfig.id == server.id)
            .options(selectinload(MCPServerConfig.tools))
            .execution_options(populate_existing=True)
        )
    ).scalar_one()
    return _server_to_read(loaded)


async def update_mcp_tool(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    server_id: uuid.UUID,
    tool_id: uuid.UUID,
    payload: MCPToolUpdate,
    ip_address: str,
) -> MCPToolRead:
    tool = (
        await session.execute(
            select(MCPToolEntry).where(
                MCPToolEntry.id == tool_id,
                MCPToolEntry.server_id == server_id,
                MCPToolEntry.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if tool is None:
        raise NotFoundError("MCP tool was not found.")

    if payload.required_permission is not None:
        if payload.required_permission not in VALID_PERMISSION_CODES:
            raise ValidationError(f"Unknown permission '{payload.required_permission}'.")
        tool.required_permission = payload.required_permission
    if payload.risk_level is not None:
        tool.risk_level = payload.risk_level
    if payload.is_enabled is not None:
        tool.is_enabled = payload.is_enabled

    await record_audit_event(
        session,
        action="mcp.tool.configure",
        entity_type="mcp_tool",
        entity_id=str(tool.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        metadata={
            "tool_name": tool.tool_name,
            "is_enabled": tool.is_enabled,
            "required_permission": tool.required_permission,
        },
    )
    await session.commit()
    await session.refresh(tool)
    return _tool_to_read(tool)


async def run_mcp_tool(
    session: AsyncSession,
    *,
    tenant: TenantContext,
    server_id: uuid.UUID,
    tool_id: uuid.UUID,
    payload: MCPToolExecuteRequest,
    settings: Settings,
    ip_address: str,
) -> MCPToolExecuteResponse:
    if "ai_assistant" not in tenant.enabled_modules:
        raise ModuleDisabledError("ai_assistant")

    server = (
        await session.execute(
            select(MCPServerConfig).where(
                MCPServerConfig.id == server_id,
                MCPServerConfig.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if server is None:
        raise NotFoundError("MCP server was not found.")
    if not server.is_enabled:
        raise ValidationError("MCP server is disabled. Enable the server before executing tools.")

    tool = (
        await session.execute(
            select(MCPToolEntry).where(
                MCPToolEntry.id == tool_id,
                MCPToolEntry.server_id == server.id,
                MCPToolEntry.organization_id == tenant.organization_id,
            )
        )
    ).scalar_one_or_none()
    if tool is None:
        raise NotFoundError("MCP tool was not found.")
    if not tool.is_enabled:
        await record_audit_event(
            session,
            action="mcp.tool.execute",
            entity_type="mcp_tool",
            entity_id=str(tool.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            outcome="denied",
            metadata={
                "server_slug": server.slug,
                "tool_name": tool.tool_name,
                "reason": "disabled",
            },
        )
        await session.commit()
        raise AuthorizationError(
            f"MCP tool '{tool.tool_name}' is not allowlisted/enabled by administrator."
        )
    if tool.required_permission not in tenant.permissions:
        await record_audit_event(
            session,
            action="mcp.tool.execute",
            entity_type="mcp_tool",
            entity_id=str(tool.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            outcome="denied",
            metadata={
                "server_slug": server.slug,
                "tool_name": tool.tool_name,
                "required_permission": tool.required_permission,
            },
        )
        await session.commit()
        raise AuthorizationError(
            f"Permission '{tool.required_permission}' required for MCP tool '{tool.tool_name}'."
        )

    secret = decrypt_secret(server.encrypted_auth_secret, settings.jwt_secret_key)
    try:
        call_res = await execute_mcp_tool(
            transport=server.transport,
            endpoint_url=server.endpoint_url,
            stdio_command=server.stdio_command,
            stdio_args=list(server.stdio_args_json or []),
            auth_type=server.auth_type,
            auth_header_name=server.auth_header_name,
            auth_secret=secret,
            allow_private_network=server.allow_private_network,
            settings=settings,
            tool_name=tool.tool_name,
            input_schema=dict(tool.input_schema_json or {}),
            arguments=payload.arguments,
        )
    except AppError as exc:
        await record_ai_execution(
            session,
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            provider=f"mcp:{server.slug}",
            model=tool.tool_name,
            request_type="mcp_tool",
            action_type=f"mcp.execute.{tool.tool_name}",
            prompt_summary=f"MCP call {server.slug}/{tool.tool_name}",
            status="failed",
            error_code=exc.code,
        )
        await record_audit_event(
            session,
            action="mcp.tool.execute",
            entity_type="mcp_tool",
            entity_id=str(tool.id),
            organization_id=tenant.organization_id,
            actor_user_id=tenant.user_id,
            ip_address=ip_address,
            outcome="failure",
            metadata={
                "server_slug": server.slug,
                "tool_name": tool.tool_name,
                "error_code": exc.code,
            },
        )
        await session.commit()
        raise

    await record_ai_execution(
        session,
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        provider=f"mcp:{server.slug}",
        model=tool.tool_name,
        request_type="mcp_tool",
        action_type=f"mcp.execute.{tool.tool_name}",
        prompt_summary=f"MCP call {server.slug}/{tool.tool_name}",
        status="success" if call_res.status == "ok" else "failed",
        latency_ms=call_res.latency_ms,
        metadata={"truncated": call_res.truncated},
    )
    await record_audit_event(
        session,
        action="mcp.tool.execute",
        entity_type="mcp_tool",
        entity_id=str(tool.id),
        organization_id=tenant.organization_id,
        actor_user_id=tenant.user_id,
        ip_address=ip_address,
        outcome="success" if call_res.status == "ok" else "failure",
        metadata={
            "server_slug": server.slug,
            "tool_name": tool.tool_name,
            "truncated": call_res.truncated,
        },
    )
    await session.commit()

    return MCPToolExecuteResponse(
        server_id=server.id,
        tool_name=tool.tool_name,
        status=call_res.status,
        truncated=call_res.truncated,
        content=call_res.content,
        structured_content=call_res.structured_content,
        latency_ms=call_res.latency_ms,
    )
