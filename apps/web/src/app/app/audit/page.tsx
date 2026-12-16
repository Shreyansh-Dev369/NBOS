"use client";

import { useState } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Input } from "@/components/ui/form-field";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { AuditEventRead, PaginatedResponse } from "@/lib/types";

export default function AuditTrailPage() {
  const { activeMembership } = useAuth();
  const orgId = activeMembership?.organization_id;
  const [actionFilter, setActionFilter] = useState("");

  const { data, loading, error, reload } = useAsyncResource<
    PaginatedResponse<AuditEventRead>
  >(
    () => {
      const qs = new URLSearchParams({ limit: "50", offset: "0" });
      if (actionFilter.trim()) qs.set("action", actionFilter.trim());
      return apiFetch<PaginatedResponse<AuditEventRead>>(
        `/api/v1/organizations/${orgId}/audit-events?${qs.toString()}`
      );
    },
    { items: [], total: 0, limit: 50, offset: 0 },
    Boolean(orgId),
    [orgId]
  );

  const columns: TableColumn<AuditEventRead>[] = [
    {
      key: "action",
      header: "Action",
      render: (e) => (
        <span className="nbos-mono text-xs font-semibold">{e.action}</span>
      ),
    },
    {
      key: "entity",
      header: "Entity",
      render: (e) => (
        <span className="text-xs text-[var(--nbos-ink-secondary)]">
          {e.entity_type} {e.entity_id ? `(${e.entity_id.slice(0, 8)})` : ""}
        </span>
      ),
    },
    {
      key: "outcome",
      header: "Outcome",
      render: (e) => (
        <Badge tone={e.outcome === "success" ? "success" : "danger"}>
          {e.outcome}
        </Badge>
      ),
    },
    {
      key: "ip",
      header: "Source IP",
      render: (e) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {e.ip_address || "—"}
        </span>
      ),
    },
    {
      key: "created",
      header: "Timestamp",
      align: "right",
      render: (e) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {new Date(e.created_at).toLocaleString()}
        </span>
      ),
    },
  ];

  return (
    <AppShell
      title="Audit Trail"
      subtitle={`Append-only security and operational event history (${data.total} recorded events).`}
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 sm:flex-row sm:items-center">
          <Input
            placeholder="Filter by exact action (e.g. module.configure)"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") reload();
            }}
            className="max-w-sm"
          />
          <Button variant="secondary" size="sm" onClick={reload}>
            Apply & refresh
          </Button>
        </div>

        <DataTable
          columns={columns}
          rows={data.items}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          onRetry={reload}
          emptyTitle="No matching audit events"
          emptyDescription="Events appear automatically as users authenticate, configure modules, and modify records."
        />
      </div>
    </AppShell>
  );
}
