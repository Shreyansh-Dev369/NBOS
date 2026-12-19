"use client";

import { useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Cable,
  Play,
  Plus,
  RefreshCw,
  Shield,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  MCPServerRead,
  MCPToolExecuteResponse,
  MCPToolRead,
} from "@/lib/types";
import { formatDisplayDateTime } from "@/components/modules/module-shared";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  Select,
  Textarea,
  ValidationMessage,
} from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { Checkbox, Switch } from "@/components/ui/selection-controls";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";

function getMcpStatusTone(
  status: string
): "success" | "warning" | "danger" | "info" | "neutral" {
  if (status === "connected") return "success";
  if (status === "connection_failed" || status === "auth_required") return "danger";
  if (status === "connecting" || status === "configured") return "info";
  if (status === "disabled") return "neutral";
  return "warning";
}

function formatMcpStatusLabel(status: string): string {
  const labels: Record<string, string> = {
    not_configured: "Not configured",
    configured: "Configured",
    connecting: "Connecting",
    connected: "Connected",
    connection_failed: "Connection failed",
    disabled: "Disabled",
    auth_required: "Authentication required",
  };
  return labels[status] ?? status;
}

function getRiskTone(risk: string): "info" | "warning" | "danger" | "neutral" {
  if (risk === "read_only") return "info";
  if (risk === "low_risk_write") return "warning";
  if (risk === "sensitive_write") return "danger";
  return "neutral";
}

export function MCPConsole({
  orgId,
  canManage,
}: {
  orgId: string;
  canManage: boolean;
}) {
  const { hasPermission } = useAuth();
  const toast = useToast();

  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [transport, setTransport] = useState<"streamable_http" | "sse" | "stdio">(
    "streamable_http"
  );
  const [endpointUrl, setEndpointUrl] = useState("");
  const [stdioCommand, setStdioCommand] = useState("");
  const [stdioArgsRaw, setStdioArgsRaw] = useState("");
  const [authType, setAuthType] = useState<"none" | "bearer" | "header">("none");
  const [authHeaderName, setAuthHeaderName] = useState("Authorization");
  const [authSecret, setAuthSecret] = useState("");
  const [allowPrivateNetwork, setAllowPrivateNetwork] = useState(false);
  const [enableOnCreate, setEnableOnCreate] = useState(true);

  const [busyServerId, setBusyServerId] = useState<string | null>(null);
  const [busyToolId, setBusyToolId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MCPServerRead | null>(null);

  const [runTarget, setRunTarget] = useState<{
    server: MCPServerRead;
    tool: MCPToolRead;
  } | null>(null);
  const [runArgsJson, setRunArgsJson] = useState("{}");
  const [executing, setExecuting] = useState(false);
  const [execError, setExecError] = useState<string | null>(null);
  const [execResult, setExecResult] = useState<MCPToolExecuteResponse | null>(null);

  const { data: servers, loading, error, reload } = useAsyncResource<MCPServerRead[]>(
    async () => {
      try {
        return await apiFetch<MCPServerRead[]>(
          `/api/v1/organizations/${orgId}/integrations/mcp`
        );
      } catch (err) {
        if (err instanceof ApiClientError && err.status === 404) return [];
        throw err;
      }
    },
    [],
    Boolean(orgId),
    [orgId]
  );

  function resetCreateForm() {
    setFormError(null);
    setName("");
    setSlug("");
    setTransport("streamable_http");
    setEndpointUrl("");
    setStdioCommand("");
    setStdioArgsRaw("");
    setAuthType("none");
    setAuthHeaderName("Authorization");
    setAuthSecret("");
    setAllowPrivateNetwork(false);
    setEnableOnCreate(true);
  }

  async function handleCreateServer(e: FormEvent) {
    e.preventDefault();
    const cleanName = name.trim();
    const cleanSlug =
      slug.trim() ||
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "");
    if (cleanName.length < 2 || cleanSlug.length < 2) {
      setFormError("Provide a valid server name and URL-safe slug.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const argsList = stdioArgsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      await apiFetch<MCPServerRead>(
        `/api/v1/organizations/${orgId}/integrations/mcp`,
        {
          method: "POST",
          body: JSON.stringify({
            name: cleanName,
            slug: cleanSlug,
            transport,
            endpoint_url: transport === "stdio" ? "" : endpointUrl.trim(),
            stdio_command: transport === "stdio" ? stdioCommand.trim() : "",
            stdio_args: transport === "stdio" ? argsList : [],
            auth_type: authType,
            auth_header_name: authHeaderName.trim() || "Authorization",
            auth_secret: authSecret,
            allow_private_network: allowPrivateNetwork,
            is_enabled: enableOnCreate,
          }),
        }
      );
      toast.success(`MCP server '${cleanName}' registered.`);
      setCreateOpen(false);
      resetCreateForm();
      reload();
    } catch (err) {
      setFormError(
        err instanceof ApiClientError ? err.message : "Failed to register MCP server."
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDiscover(server: MCPServerRead) {
    setBusyServerId(server.id);
    try {
      const updated = await apiFetch<MCPServerRead>(
        `/api/v1/organizations/${orgId}/integrations/mcp/${server.id}/discover`,
        { method: "POST" }
      );
      if (updated.status === "connected") {
        toast.success(
          `Connected to '${updated.name}' (${updated.tools.length} tool${
            updated.tools.length === 1 ? "" : "s"
          } discovered; enable individually before use).`
        );
      } else {
        toast.error(
          updated.last_error || `Connection state: ${formatMcpStatusLabel(updated.status)}`
        );
      }
      reload();
    } catch (err) {
      toast.error(
        err instanceof ApiClientError ? err.message : "MCP capability discovery failed."
      );
      reload();
    } finally {
      setBusyServerId(null);
    }
  }

  async function handleToggleServer(server: MCPServerRead) {
    setBusyServerId(server.id);
    try {
      await apiFetch<MCPServerRead>(
        `/api/v1/organizations/${orgId}/integrations/mcp/${server.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ is_enabled: !server.is_enabled }),
        }
      );
      toast.success(
        `MCP server '${server.name}' ${!server.is_enabled ? "enabled" : "disabled"}.`
      );
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Update failed.");
    } finally {
      setBusyServerId(null);
    }
  }

  async function handleDeleteServer() {
    if (!deleteTarget) return;
    setBusyServerId(deleteTarget.id);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/integrations/mcp/${deleteTarget.id}`,
        { method: "DELETE" }
      );
      toast.success(`MCP server '${deleteTarget.name}' removed.`);
      setDeleteTarget(null);
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Delete failed.");
    } finally {
      setBusyServerId(null);
    }
  }

  async function handleUpdateTool(
    serverId: string,
    tool: MCPToolRead,
    patch: { is_enabled?: boolean; required_permission?: string; risk_level?: string }
  ) {
    setBusyToolId(tool.id);
    try {
      await apiFetch<MCPToolRead>(
        `/api/v1/organizations/${orgId}/integrations/mcp/${serverId}/tools/${tool.id}`,
        {
          method: "PATCH",
          body: JSON.stringify(patch),
        }
      );
      toast.success(`Updated tool policy for '${tool.tool_name}'.`);
      reload();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Failed to update tool.");
    } finally {
      setBusyToolId(null);
    }
  }

  async function handleExecuteTool(e: FormEvent) {
    e.preventDefault();
    if (!runTarget) return;
    let parsedArgs: Record<string, unknown>;
    try {
      parsedArgs = JSON.parse(runArgsJson || "{}") as Record<string, unknown>;
    } catch {
      setExecError("Arguments must be valid JSON matching the tool schema.");
      return;
    }
    setExecuting(true);
    setExecError(null);
    setExecResult(null);
    try {
      const res = await apiFetch<MCPToolExecuteResponse>(
        `/api/v1/organizations/${orgId}/integrations/mcp/${runTarget.server.id}/tools/${runTarget.tool.id}/execute`,
        {
          method: "POST",
          body: JSON.stringify({ arguments: parsedArgs }),
        }
      );
      setExecResult(res);
      toast.success(`Executed '${res.tool_name}' (${res.latency_ms}ms).`);
    } catch (err) {
      setExecError(
        err instanceof ApiClientError ? err.message : "Tool execution failed."
      );
    } finally {
      setExecuting(false);
    }
  }

  return (
    <PagePanel
      title="MCP Server Connections & Tool Governance"
      subtitle="Model Context Protocol servers are untrusted external integrations. Discovered tools stay disabled until an administrator allowlists each tool and assigns RBAC permission."
      action={
        canManage ? (
          <Button
            size="sm"
            onClick={() => {
              resetCreateForm();
              setCreateOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Add MCP server
          </Button>
        ) : undefined
      }
    >
      {loading && <LoadingState label="Loading registered MCP servers..." />}
      {error && !loading && <ErrorState message={error} onRetry={reload} />}

      {!loading && !error && servers.length === 0 && (
        <EmptyState
          title="No MCP servers configured"
          description="External MCP servers stay unconfigured until explicitly added by an organization administrator. No simulated tools or fake connections are shown."
          icon={<Cable className="h-5 w-5" aria-hidden="true" />}
          action={
            canManage ? (
              <Button
                size="sm"
                onClick={() => {
                  resetCreateForm();
                  setCreateOpen(true);
                }}
              >
                Register MCP Server
              </Button>
            ) : undefined
          }
        />
      )}

      {!loading && !error && servers.length > 0 && (
        <div className="space-y-4">
          {servers.map((server) => (
            <div
              key={server.id}
              className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                      {server.name}
                    </h3>
                    <span className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-2 py-0.5 text-[11px] text-[var(--nbos-ink-secondary)]">
                      {server.transport}
                    </span>
                    <Badge tone={getMcpStatusTone(server.status)}>
                      {formatMcpStatusLabel(server.status)}
                    </Badge>
                    <Badge tone={server.is_enabled ? "success" : "neutral"}>
                      {server.is_enabled ? "Enabled" : "Disabled"}
                    </Badge>
                  </div>
                  <p className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
                    {server.transport === "stdio"
                      ? `${server.stdio_command} ${server.stdio_args_json.join(" ")}`
                      : server.endpoint_url || "No endpoint configured"}
                    {server.has_auth_secret ? " · Encrypted secret stored" : ""}
                  </p>
                  {server.last_connected_at && (
                    <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                      Last verified: {formatDisplayDateTime(server.last_connected_at)}
                    </p>
                  )}
                  {server.last_error && (
                    <p
                      role="alert"
                      className="inline-flex items-center gap-1.5 text-xs text-[var(--nbos-danger)]"
                    >
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{server.last_error}</span>
                    </p>
                  )}
                </div>

                {canManage && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyServerId === server.id}
                      onClick={() => handleDiscover(server)}
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      Discover tools
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyServerId === server.id}
                      onClick={() => handleToggleServer(server)}
                    >
                      {server.is_enabled ? "Disable" : "Enable"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={`Delete MCP server ${server.name}`}
                      onClick={() => setDeleteTarget(server)}
                    >
                      <Trash2
                        className="h-3.5 w-3.5 text-[var(--nbos-danger)]"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                )}
              </div>

              {server.tools.length === 0 ? (
                <p className="mt-3 rounded bg-[var(--nbos-surface-2)]/60 px-3 py-2 text-xs text-[var(--nbos-ink-muted)]">
                  No tools discovered yet. Click &quot;Discover tools&quot; while the server is
                  enabled to inspect its capability schema.
                </p>
              ) : (
                <div className="mt-4 overflow-x-auto rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/70">
                        <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                          Tool Name
                        </th>
                        <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                          Description
                        </th>
                        <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                          Risk
                        </th>
                        <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                          Required Permission
                        </th>
                        <th className="px-3 py-2 font-semibold text-[var(--nbos-ink-muted)]">
                          Allowlisted
                        </th>
                        <th className="px-3 py-2 text-right font-semibold text-[var(--nbos-ink-muted)]">
                          Test
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {server.tools.map((tool) => {
                        const callerCanRun =
                          server.is_enabled &&
                          tool.is_enabled &&
                          hasPermission(tool.required_permission);
                        return (
                          <tr key={tool.id}>
                            <td className="nbos-mono px-3 py-2.5 font-semibold text-[var(--nbos-ink-primary)]">
                              {tool.tool_name}
                            </td>
                            <td className="max-w-xs px-3 py-2.5 text-[var(--nbos-ink-secondary)]">
                              {tool.description || "No description declared"}
                            </td>
                            <td className="px-3 py-2.5">
                              {canManage ? (
                                <Select
                                  aria-label={`Risk tier for ${tool.tool_name}`}
                                  value={tool.risk_level}
                                  disabled={busyToolId === tool.id}
                                  onChange={(e) =>
                                    handleUpdateTool(server.id, tool, {
                                      risk_level: e.target.value,
                                    })
                                  }
                                  className="h-7 text-xs"
                                >
                                  <option value="read_only">read_only</option>
                                  <option value="low_risk_write">low_risk_write</option>
                                  <option value="sensitive_write">sensitive_write</option>
                                </Select>
                              ) : (
                                <Badge tone={getRiskTone(tool.risk_level)}>
                                  {tool.risk_level}
                                </Badge>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              {canManage ? (
                                <Input
                                  aria-label={`Permission for ${tool.tool_name}`}
                                  defaultValue={tool.required_permission}
                                  disabled={busyToolId === tool.id}
                                  onBlur={(e) => {
                                    const next = e.target.value.trim();
                                    if (next && next !== tool.required_permission) {
                                      void handleUpdateTool(server.id, tool, {
                                        required_permission: next,
                                      });
                                    }
                                  }}
                                  className="nbos-mono h-7 w-40 text-xs"
                                />
                              ) : (
                                <span className="nbos-mono">{tool.required_permission}</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5">
                              <Button
                                size="sm"
                                variant={tool.is_enabled ? "secondary" : "ghost"}
                                disabled={!canManage || busyToolId === tool.id}
                                onClick={() =>
                                  handleUpdateTool(server.id, tool, {
                                    is_enabled: !tool.is_enabled,
                                  })
                                }
                              >
                                <Shield className="h-3 w-3" aria-hidden="true" />
                                {tool.is_enabled ? "Allowed" : "Blocked"}
                              </Button>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <Button
                                size="sm"
                                variant="secondary"
                                disabled={!callerCanRun}
                                onClick={() => {
                                  setRunTarget({ server, tool });
                                  setRunArgsJson("{}");
                                  setExecError(null);
                                  setExecResult(null);
                                }}
                              >
                                <Play className="h-3 w-3" aria-hidden="true" />
                                Run
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register MCP Server"
        description="Configure an allowlisted MCP endpoint or sandboxed stdio server. All discovered tools default to blocked until explicitly allowlisted."
        size="lg"
      >
        <form onSubmit={handleCreateServer} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Display Name" htmlFor="mcp-name" required>
              <Input
                id="mcp-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Warehouse Inventory MCP"
              />
            </FormField>
            <FormField
              label="Server Slug"
              htmlFor="mcp-slug"
              hint="Lowercase letters, numbers, hyphens."
            >
              <Input
                id="mcp-slug"
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="warehouse-inventory"
              />
            </FormField>
          </div>

          <FormField label="Transport" htmlFor="mcp-transport" required>
            <Select
              id="mcp-transport"
              value={transport}
              onChange={(e) =>
                setTransport(
                  e.target.value as "streamable_http" | "sse" | "stdio"
                )
              }
            >
              <option value="streamable_http">Streamable HTTP (Recommended)</option>
              <option value="sse">Server-Sent Events (SSE)</option>
              <option value="stdio">Local Subprocess (stdio allowlisted)</option>
            </Select>
          </FormField>

          {transport === "stdio" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Command" htmlFor="mcp-cmd" required>
                <Input
                  id="mcp-cmd"
                  value={stdioCommand}
                  onChange={(e) => setStdioCommand(e.target.value)}
                  placeholder="python"
                />
              </FormField>
              <FormField label="Arguments (comma-separated)" htmlFor="mcp-args">
                <Input
                  id="mcp-args"
                  value={stdioArgsRaw}
                  onChange={(e) => setStdioArgsRaw(e.target.value)}
                  placeholder="-m, my_mcp_server"
                />
              </FormField>
            </div>
          ) : (
            <FormField label="Endpoint URL" htmlFor="mcp-url" required>
              <Input
                id="mcp-url"
                value={endpointUrl}
                onChange={(e) => setEndpointUrl(e.target.value)}
                placeholder="https://mcp.example.com/mcp"
              />
            </FormField>
          )}

          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Authentication" htmlFor="mcp-auth-type">
              <Select
                id="mcp-auth-type"
                value={authType}
                onChange={(e) =>
                  setAuthType(e.target.value as "none" | "bearer" | "header")
                }
              >
                <option value="none">None</option>
                <option value="bearer">Bearer Token</option>
                <option value="header">Custom Header</option>
              </Select>
            </FormField>
            <FormField label="Header Name" htmlFor="mcp-auth-hdr">
              <Input
                id="mcp-auth-hdr"
                value={authHeaderName}
                disabled={authType === "none"}
                onChange={(e) => setAuthHeaderName(e.target.value)}
              />
            </FormField>
            <FormField label="Secret / Token" htmlFor="mcp-auth-secret">
              <Input
                id="mcp-auth-secret"
                type="password"
                value={authSecret}
                disabled={authType === "none"}
                onChange={(e) => setAuthSecret(e.target.value)}
                placeholder="Stored encrypted on server"
              />
            </FormField>
          </div>

          {transport !== "stdio" && (
            <Checkbox
              checked={allowPrivateNetwork}
              onChange={setAllowPrivateNetwork}
              label="Allow private / loopback hosts (SSRF override)"
              description="Disabled by default to prevent Server-Side Request Forgery against internal metadata and RFC1918 networks."
            />
          )}

          <Switch
            checked={enableOnCreate}
            onChange={setEnableOnCreate}
            label="Enable server for discovery"
            description="Even when enabled, newly discovered tools remain disabled until explicitly allowlisted."
          />

          {formError && <ValidationMessage message={formError} tone="error" />}

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Register MCP server
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(runTarget)}
        onClose={() => setRunTarget(null)}
        title={runTarget ? `Run MCP Tool: ${runTarget.tool.tool_name}` : "Run MCP Tool"}
        size="lg"
      >
        {runTarget && (
          <form onSubmit={handleExecuteTool} className="space-y-4">
            <p className="text-xs text-[var(--nbos-ink-secondary)]">
              {runTarget.tool.description || "Validated external MCP tool execution."}
            </p>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Input JSON Schema
              </p>
              <pre className="mt-1 max-h-36 overflow-auto rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-2.5 nbos-mono text-[11px]">
                {JSON.stringify(runTarget.tool.input_schema_json, null, 2)}
              </pre>
            </div>
            <FormField label="Arguments (JSON)" htmlFor="mcp-run-args" required>
              <Textarea
                id="mcp-run-args"
                rows={4}
                className="nbos-mono text-xs"
                value={runArgsJson}
                onChange={(e) => setRunArgsJson(e.target.value)}
              />
            </FormField>
            {execError && <ValidationMessage message={execError} tone="error" />}
            {execResult && (
              <div className="space-y-2 rounded border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={execResult.status === "ok" ? "success" : "danger"}>
                    {execResult.status}
                  </Badge>
                  <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
                    {execResult.latency_ms}ms
                  </span>
                  {execResult.truncated && (
                    <Badge tone="warning">Output truncated (32KB cap)</Badge>
                  )}
                </div>
                <pre className="max-h-56 overflow-auto whitespace-pre-wrap nbos-mono text-xs text-[var(--nbos-ink-primary)]">
                  {execResult.content}
                </pre>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setRunTarget(null)}>
                Close
              </Button>
              <Button type="submit" loading={executing}>
                Execute tool
              </Button>
            </div>
          </form>
        )}
      </Dialog>

      <ConfirmationDialog
        open={Boolean(deleteTarget)}
        title="Delete MCP server configuration"
        description={
          deleteTarget
            ? `Remove '${deleteTarget.name}' and revoke its ${deleteTarget.tools.length} discovered tool policies?`
            : ""
        }
        confirmLabel="Confirm delete"
        tone="danger"
        loading={Boolean(deleteTarget && busyServerId === deleteTarget.id)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeleteServer}
      />
    </PagePanel>
  );
}
