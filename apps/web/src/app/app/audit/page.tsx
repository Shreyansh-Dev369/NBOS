"use client";

import { useState } from "react";
import { ModuleAccessGuard } from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Input } from "@/components/ui/form-field";
import { Pagination } from "@/components/ui/pagination";
import { apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { AuditEventRead, PaginatedResponse } from "@/lib/types";

const AUDIT_PAGE_SIZE = 50;

export default function AuditTrailPage() {
  return (
    <ModuleAccessGuard
      moduleName="Audit Trail"
      permission="audit.read"
      loadingLabel="Loading audit events..."
    >
      <AuditTrailInner />
    </ModuleAccessGuard>
  );
}

function AuditTrailInner() {
  const { activeMembership } = useAuth();
  const orgId = activeMembership?.organization_id;
  const [actionFilter, setActionFilter] = useState("");
  const [appliedAction, setAppliedAction] = useState("");
  const [page, setPage] = useState(1);

  const { data, loading, error, reload } = useAsyncResource<
    PaginatedResponse<AuditEventRead>
  >(
    () => {
      const qs = new URLSearchParams({
        limit: String(AUDIT_PAGE_SIZE),
        offset: String((page - 1) * AUDIT_PAGE_SIZE),
      });
      if (appliedAction) qs.set("action", appliedAction);
      return apiFetch<PaginatedResponse<AuditEventRead>>(
        `/api/v1/organizations/${orgId}/audit-events?${qs.toString()}`
      );
    },
    { items: [], total: 0, limit: AUDIT_PAGE_SIZE, offset: 0 },
    Boolean(orgId),
    [orgId, page, appliedAction]
  );

  const applyFilter = () => {
    const clean = actionFilter.trim();
    if (clean === appliedAction && page === 1) {
      reload();
    } else {
      setPage(1);
      setAppliedAction(clean);
    }
  };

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

  const totalPages = Math.max(1, Math.ceil(data.total / AUDIT_PAGE_SIZE));

  return (
    <AppShell
      title="Audit Trail"
      subtitle={`Append-only security and operational event history (${data.total} recorded events).`}
    >
      <div className="space-y-4">
        <div className="flex flex-col gap-2 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 sm:flex-row sm:items-center">
          <Input
            aria-label="Filter audit events by exact action"
            placeholder="Filter by exact action (e.g. module.configure)"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") applyFilter();
            }}
            className="max-w-sm"
          />
          <Button variant="secondary" size="sm" onClick={applyFilter}>
            Apply &amp; refresh
          </Button>
        </div>

        <DataTable
          ariaLabel="Audit events table"
          columns={columns}
          rows={data.items}
          rowKey={(e) => e.id}
          loading={loading}
          error={error}
          onRetry={reload}
          emptyTitle="No matching audit events"
          emptyDescription="Events appear automatically as users authenticate, configure modules, and modify records."
        />

        {data.total > AUDIT_PAGE_SIZE && (
          <Pagination
            page={page}
            totalPages={totalPages}
            totalItems={data.total}
            pageSize={AUDIT_PAGE_SIZE}
            onPageChange={setPage}
          />
        )}
      </div>
    </AppShell>
  );
}
