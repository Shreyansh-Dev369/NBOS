# NBOS MCP Integration Layer (Model Context Protocol)

## 1. Architecture & Protocol SDK

NBOS integrates external Model Context Protocol (MCP) servers using the official maintained Python SDK (`mcp>=1.2.0,<2`, installed version `1.30.0`) inside `src/nbos/ai/mcp_client.py` and `src/nbos/services/mcp_service.py`.

Supported transports:
- `streamable_http` (via `mcp.client.streamable_http.streamablehttp_client`)
- `sse` (via `mcp.client.sse.sse_client`)
- `stdio` (via `mcp.client.stdio.stdio_client`, strictly command/args allowlisted)

No protocol methods are mocked or simulated: every configured integration moves through explicit lifecycle states:
`not_configured` -> `configured` -> `connecting` -> `connected` / `connection_failed` / `auth_required` / `disabled`.

---

## 2. Untrusted-External Security Model

Every external MCP server and tool output is treated as untrusted:

1. **SSRF Protection**: HTTP/SSE endpoints pass through `validate_outbound_url` blocking non-HTTP schemes, loopback/private RFC1918 IPs, and cloud metadata endpoints (`169.254.169.254`) unless `allow_private_network=True` is explicitly set by an administrator.
2. **Stdio Command Validation**: `_validate_stdio_command` runs at creation, update, and connection time, blocking shell metacharacters, disabling subprocess transports completely in `staging` and `production` environments, and restricting commands to the active Python interpreter (`sys.executable` / `python.exe`) or `_SAFE_STDIO_COMMANDS` (`python`, `python3`, `uv`).
3. **Encrypted Credential Storage**: Secrets (`auth_secret`) are encrypted at rest with Fernet (`encrypt_secret`) derived from the backend signing secret, and `MCPServerRead` exposes only `has_auth_secret: bool` (secrets are never returned to the frontend or logged).
4. **Default-Deny Tool Allowlisting**: `POST /integrations/mcp/{server_id}/discover` stores discovered `MCPToolEntry` records with `is_enabled=False` by default. Administrators must explicitly toggle each tool and set `required_permission` and `risk_level` via `PATCH /integrations/mcp/{server_id}/tools/{tool_id}`.
5. **Runtime Validation & Sanitization**: Tool execution validates input arguments against `input_schema_json` (`jsonschema`), verifies caller RBAC permission + tool/server enablement, applies 15s execution timeouts, truncates responses above 32 KB (`sanitize_tool_output` setting `truncated=True`), and masks credential patterns (`redact_secrets`).

---

## 3. Verification With Real Local MCP Server

Because production SaaS MCP endpoints require external deployment credentials, V1 verifies full end-to-end protocol handshaking, capability discovery, JSON Schema rejection, RBAC blocking, secret redaction, and 32 KB output truncation against a real local `FastMCP` server (`apps/api/tests/mcp_test_server.py`) over `stdio`.
