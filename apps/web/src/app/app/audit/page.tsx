"use client";

import { useState } from "react";
import { ModuleAccessGuard } from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/form-field";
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
  const [outcomeFilter, setOutcomeFilter] = useState("");
  const [entityTypeFilter, setEntityTypeFilter] = useState("");
  const [appliedOutcome, setAppliedOutcome] = useState("");
  const [appliedEntityType, setAppliedEntityType] = useState("");
  const [selectedEvent, setSelectedEvent] = useState<AuditEventRead | null>(null);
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
      if (appliedOutcome) qs.set("outcome", appliedOutcome);
      if (appliedEntityType) qs.set("entity_type", appliedEntityType);
      return apiFetch<PaginatedResponse<AuditEventRead>>(
        `/api/v1/organizations/${orgId}/audit-events?${qs.toString()}`
      );
    },
    { items: [], total: 0, limit: AUDIT_PAGE_SIZE, offset: 0 },
    Boolean(orgId),
    [orgId, page, appliedAction, appliedOutcome, appliedEntityType]
  );

  const applyFilter = () => {
    const cleanAction = actionFilter.trim();
    const cleanEntity = entityTypeFilter.trim();
    if (
      cleanAction === appliedAction &&
      outcomeFilter === appliedOutcome &&
      cleanEntity === appliedEntityType &&
      page === 1
    ) {
      reload();
    } else {
      setPage(1);
      setAppliedAction(cleanAction);
      setAppliedOutcome(outcomeFilter);
      setAppliedEntityType(cleanEntity);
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
      key: "actor",
      header: "Actor",
      render: (e) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {e.actor_user_id ? e.actor_user_id.slice(0, 8) : "system"}
        </span>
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
        <div className="flex items-center justify-end gap-2">
          <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
            {new Date(e.created_at).toLocaleString()}
          </span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setSelectedEvent(e)}
          >
            Inspect
          </Button>
        </div>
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
        <div className="flex flex-col gap-2 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 sm:flex-row sm:flex-wrap sm:items-center">
          <Input
            aria-label="Filter audit events by exact action"
            placeholder="Exact action (e.g. finance.invoice.create)"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") applyFilter();
            }}
            className="sm:w-64"
          />
          <Input
            aria-label="Filter audit events by entity type"
            placeholder="Entity type (e.g. crm_lead)"
            value={entityTypeFilter}
            onChange={(e) => setEntityTypeFilter(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") applyFilter();
            }}
            className="sm:w-48"
          />
          <Select
            aria-label="Filter audit events by outcome"
            value={outcomeFilter}
            onChange={(e) => setOutcomeFilter(e.target.value)}
            className="sm:w-36"
          >
            <option value="">All outcomes</option>
            <option value="success">success</option>
            <option value="denied">denied</option>
            <option value="failure">failure</option>
          </Select>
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

        <Dialog
          open={Boolean(selectedEvent)}
          onClose={() => setSelectedEvent(null)}
          title={selectedEvent ? `Audit Event: ${selectedEvent.action}` : "Audit Event"}
          description="Immutable server-recorded security and operational event detail."
        >
          {selectedEvent && (
            <div className="space-y-3 text-xs">
              <div className="grid gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 sm:grid-cols-2">
                <div>
                  <span className="font-semibold text-[var(--nbos-ink-muted)]">Actor ID:</span>{" "}
                  <span className="nbos-mono">{selectedEvent.actor_user_id || "system"}</span>
                </div>
                <div>
                  <span className="font-semibold text-[var(--nbos-ink-muted)]">Request ID:</span>{" "}
                  <span className="nbos-mono">{selectedEvent.request_id || "—"}</span>
                </div>
                <div>
                  <span className="font-semibold text-[var(--nbos-ink-muted)]">Entity:</span>{" "}
                  <span className="nbos-mono">
                    {selectedEvent.entity_type} {selectedEvent.entity_id || ""}
                  </span>
                </div>
                <div>
                  <span className="font-semibold text-[var(--nbos-ink-muted)]">IP / Outcome:</span>{" "}
                  <span className="nbos-mono">
                    {selectedEvent.ip_address || "—"} · {selectedEvent.outcome}
                  </span>
                </div>
              </div>
              <div>
                <p className="mb-1 font-semibold text-[var(--nbos-ink-secondary)]">
                  Sanitized Metadata JSON
                </p>
                <pre className="nbos-mono max-h-60 overflow-auto rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 text-[11px]">
                  {JSON.stringify(selectedEvent.metadata_json ?? {}, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </Dialog>
      </div>
    </AppShell>
  );
}
