"""Official MCP Python SDK client adapter with strict SSRF and payload safety controls."""

from __future__ import annotations

import json
import os
import re
import sys
import time
from dataclasses import dataclass
from typing import Any

import anyio
import jsonschema
import mcp.types as mcp_types
from mcp import ClientSession, StdioServerParameters
from mcp.client.sse import sse_client
from mcp.client.stdio import stdio_client
from mcp.client.streamable_http import streamablehttp_client

from nbos.ai.security import redact_secrets, sanitize_tool_output, validate_outbound_url
from nbos.core.config import Settings
from nbos.core.errors import AppError, ValidationError

_SAFE_STDIO_COMMANDS = frozenset({"python", "python3", "uv"})
_SHELL_META_RE = re.compile(r"[;&|`$><\n\r]")


@dataclass(frozen=True)
class MCPDiscoveredTool:
    name: str
    description: str
    input_schema: dict[str, Any]


@dataclass(frozen=True)
class MCPDiscoveryResult:
    capabilities: dict[str, Any]
    tools: list[MCPDiscoveredTool]


@dataclass(frozen=True)
class MCPCallResult:
    status: str  # ok | error
    content: str
    structured_content: Any | None
    truncated: bool
    latency_ms: int


class MCPAuthRequiredError(AppError):
    def __init__(self, message: str) -> None:
        super().__init__(
            code="mcp_auth_required",
            message=message,
            status_code=502,
        )


def _validate_stdio_command(
    *,
    command: str,
    args: list[str],
    settings: Settings,
) -> StdioServerParameters:
    if settings.environment in {"staging", "production"}:
        raise ValidationError(
            "Local stdio MCP subprocesses are disabled in staging/production environments."
        )
    cmd = command.strip()
    if not cmd or _SHELL_META_RE.search(cmd):
        raise ValidationError("Invalid MCP stdio command.")
    base_cmd = os.path.basename(cmd).lower()
    allowed_exe = os.path.abspath(cmd) == os.path.abspath(sys.executable)
    if not allowed_exe and base_cmd not in _SAFE_STDIO_COMMANDS and base_cmd != "python.exe":
        raise ValidationError(
            "MCP stdio command must use the Python interpreter or allowlisted runner."
        )
    clean_args: list[str] = []
    for arg in args:
        if not isinstance(arg, str) or _SHELL_META_RE.search(arg):
            raise ValidationError("MCP stdio arguments cannot contain shell metacharacters.")
        clean_args.append(arg)
    return StdioServerParameters(command=cmd, args=clean_args)


def _build_auth_headers(
    *, auth_type: str, auth_header_name: str, auth_secret: str
) -> dict[str, str]:
    if auth_type == "none" or not auth_secret.strip():
        return {}
    if auth_type == "bearer":
        return {"Authorization": f"Bearer {auth_secret.strip()}"}
    header = (auth_header_name or "Authorization").strip()
    if not re.match(r"^[A-Za-z0-9\-]+$", header):
        raise ValidationError("Invalid HTTP header name for MCP authentication.")
    return {header: auth_secret.strip()}


def _iter_leaf_exceptions(exc: BaseException) -> list[BaseException]:
    sub = getattr(exc, "exceptions", None)
    if isinstance(sub, (tuple, list)) and sub:
        leaves: list[BaseException] = []
        for child in sub:
            if isinstance(child, BaseException):
                leaves.extend(_iter_leaf_exceptions(child))
        return leaves
    return [exc]


def _classify_mcp_exception(exc: BaseException, fallback_prefix: str) -> AppError:
    leaves = _iter_leaf_exceptions(exc)
    combined = " | ".join(redact_secrets(str(item)) for item in [exc, *leaves])
    low = combined.lower()
    if "401" in low or "403" in low or "unauthorized" in low or "forbidden" in low:
        return MCPAuthRequiredError(
            f"{fallback_prefix}: MCP server rejected authentication credentials."
        )
    if isinstance(exc, TimeoutError) or any(isinstance(item, TimeoutError) for item in leaves):
        return AppError(
            code="mcp_timeout",
            message=f"{fallback_prefix}: connection timed out.",
            status_code=504,
        )
    detail = redact_secrets(str(leaves[0])) if leaves else redact_secrets(str(exc))
    return AppError(
        code="mcp_connection_failed",
        message=f"{fallback_prefix}: {detail[:240] or type(exc).__name__}",
        status_code=502,
    )


async def discover_mcp_server(
    *,
    transport: str,
    endpoint_url: str,
    stdio_command: str,
    stdio_args: list[str],
    auth_type: str,
    auth_header_name: str,
    auth_secret: str,
    allow_private_network: bool,
    settings: Settings,
    timeout_seconds: float = 15.0,
) -> MCPDiscoveryResult:
    """Connect to an MCP server via official SDK, initialize session, and discover tools."""
    try:
        with anyio.fail_after(timeout_seconds):
            if transport == "stdio":
                params = _validate_stdio_command(
                    command=stdio_command, args=stdio_args, settings=settings
                )
                async with stdio_client(params) as (read, write), ClientSession(
                    read, write
                ) as session:
                    return await _run_discovery(session)

            safe_url = validate_outbound_url(
                endpoint_url, allow_private_loopback=allow_private_network
            )
            headers = _build_auth_headers(
                auth_type=auth_type,
                auth_header_name=auth_header_name,
                auth_secret=auth_secret,
            )
            if transport == "streamable_http":
                async with streamablehttp_client(
                    safe_url, headers=headers or None, timeout=timeout_seconds
                ) as (read, write, _get_sid), ClientSession(read, write) as session:
                    return await _run_discovery(session)
            if transport == "sse":
                async with sse_client(
                    safe_url, headers=headers or None, timeout=timeout_seconds
                ) as (read, write), ClientSession(read, write) as session:
                    return await _run_discovery(session)

            raise ValidationError(f"Unsupported MCP transport '{transport}'.")
    except AppError:
        raise
    except Exception as exc:
        raise _classify_mcp_exception(exc, "MCP capability discovery failed") from exc


async def _run_discovery(session: ClientSession) -> MCPDiscoveryResult:
    init_res = await session.initialize()
    caps = init_res.capabilities.model_dump(mode="json") if init_res.capabilities else {}
    server_info = init_res.serverInfo.model_dump(mode="json") if init_res.serverInfo else {}
    tools_res = await session.list_tools()
    discovered: list[MCPDiscoveredTool] = []
    for tool in tools_res.tools:
        discovered.append(
            MCPDiscoveredTool(
                name=tool.name[:140],
                description=redact_secrets(tool.description or "")[:2000],
                input_schema=dict(tool.inputSchema or {"type": "object", "properties": {}}),
            )
        )
    return MCPDiscoveryResult(
        capabilities={
            "protocolVersion": str(init_res.protocolVersion),
            "serverInfo": server_info,
            "capabilities": caps,
        },
        tools=discovered,
    )


async def execute_mcp_tool(
    *,
    transport: str,
    endpoint_url: str,
    stdio_command: str,
    stdio_args: list[str],
    auth_type: str,
    auth_header_name: str,
    auth_secret: str,
    allow_private_network: bool,
    settings: Settings,
    tool_name: str,
    input_schema: dict[str, Any],
    arguments: dict[str, Any],
    timeout_seconds: float = 20.0,
) -> MCPCallResult:
    """Validate arguments against JSON Schema, call tool via MCP SDK, and sanitize output."""
    if input_schema:
        try:
            jsonschema.validate(instance=arguments, schema=input_schema)
        except jsonschema.ValidationError as exc:
            raise ValidationError(
                f"Arguments do not satisfy MCP tool schema for '{tool_name}': {exc.message}"
            ) from exc
        except jsonschema.SchemaError as exc:
            raise ValidationError(
                f"MCP tool '{tool_name}' defines an invalid JSON schema: {exc.message}"
            ) from exc

    started = time.perf_counter()
    try:
        with anyio.fail_after(timeout_seconds):
            if transport == "stdio":
                params = _validate_stdio_command(
                    command=stdio_command, args=stdio_args, settings=settings
                )
                async with stdio_client(params) as (read, write), ClientSession(
                    read, write
                ) as session:
                    return await _invoke_session_tool(session, tool_name, arguments, started)

            safe_url = validate_outbound_url(
                endpoint_url, allow_private_loopback=allow_private_network
            )
            headers = _build_auth_headers(
                auth_type=auth_type,
                auth_header_name=auth_header_name,
                auth_secret=auth_secret,
            )
            if transport == "streamable_http":
                async with streamablehttp_client(
                    safe_url, headers=headers or None, timeout=timeout_seconds
                ) as (read, write, _get_sid), ClientSession(read, write) as session:
                    return await _invoke_session_tool(session, tool_name, arguments, started)
            if transport == "sse":
                async with sse_client(
                    safe_url, headers=headers or None, timeout=timeout_seconds
                ) as (read, write), ClientSession(read, write) as session:
                    return await _invoke_session_tool(session, tool_name, arguments, started)

            raise ValidationError(f"Unsupported MCP transport '{transport}'.")
    except AppError:
        raise
    except Exception as exc:
        raise _classify_mcp_exception(exc, f"MCP tool execution '{tool_name}' failed") from exc


def _sanitize_structured_value(val: Any) -> Any:
    if isinstance(val, str):
        return redact_secrets(val)
    if isinstance(val, list):
        return [_sanitize_structured_value(v) for v in val[:100]]
    if isinstance(val, dict):
        return {str(k): _sanitize_structured_value(v) for k, v in val.items()}
    return val


async def _invoke_session_tool(
    session: ClientSession,
    tool_name: str,
    arguments: dict[str, Any],
    started: float,
) -> MCPCallResult:
    await session.initialize()
    res = await session.call_tool(tool_name, arguments=arguments)
    parts: list[str] = []
    for block in res.content:
        if isinstance(block, mcp_types.TextContent):
            parts.append(block.text)
        else:
            parts.append(json.dumps(block.model_dump(mode="json"), default=str))
    joined = "\n".join(parts).strip()
    if not joined and res.structuredContent is not None:
        joined = json.dumps(res.structuredContent, default=str)

    safe_text, truncated = sanitize_tool_output(joined, max_bytes=32_768)
    structured_safe = res.structuredContent
    if structured_safe is not None:
        structured_safe = _sanitize_structured_value(structured_safe)
        serialized_struct = json.dumps(structured_safe, default=str)
        if len(serialized_struct.encode("utf-8")) > 32_768:
            structured_safe = {"truncated": True}
            truncated = True
    latency_ms = int((time.perf_counter() - started) * 1000)
    return MCPCallResult(
        status="error" if res.isError else "ok",
        content=safe_text,
        structured_content=structured_safe,
        truncated=truncated,
        latency_ms=latency_ms,
    )
