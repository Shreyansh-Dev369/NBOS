"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { BusinessRecordRead, PaginatedResponse } from "@/lib/types";

const MODULE_META: Record<string, { label: string; writePerm: string }> = {
  tasks: { label: "Task Management", writePerm: "tasks.write" },
  crm: { label: "CRM", writePerm: "crm.write" },
  erp_core: { label: "ERP Core", writePerm: "erp_core.write" },
  finance: { label: "Finance", writePerm: "finance.write" },
  projects: { label: "Project Management", writePerm: "projects.write" },
  ai_assistant: { label: "AI Business Intelligence", writePerm: "ai.knowledge.write" },
};

export default function ModuleWorkspacePage() {
  const params = useParams<{ moduleCode: string }>();
  const moduleCode = params.moduleCode;
  const meta = MODULE_META[moduleCode] ?? {
    label: moduleCode,
    writePerm: `${moduleCode}.write`,
  };

  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;

  const {
    data: records,
    loading,
    error,
    reload,
    setData: setRecords,
  } = useAsyncResource<BusinessRecordRead[]>(
    async () => {
      const res = await apiFetch<PaginatedResponse<BusinessRecordRead>>(
        `/api/v1/organizations/${orgId}/records?module_code=${encodeURIComponent(
          moduleCode
        )}`
      );
      return res.items;
    },
    [],
    Boolean(orgId),
    [orgId, moduleCode]
  );

  const [mutationError, setMutationError] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [recordType, setRecordType] = useState("item");
  const [status, setStatus] = useState("open");
  const [creating, setCreating] = useState(false);

  const onCreateRecord = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setCreating(true);
    setMutationError(null);
    try {
      const created = await apiFetch<BusinessRecordRead>(
        `/api/v1/organizations/${orgId}/records`,
        {
          method: "POST",
          body: JSON.stringify({
            module_code: moduleCode,
            record_type: recordType,
            title,
            status,
            data_json: {},
          }),
        }
      );
      setRecords((prev) => [created, ...prev]);
      setTitle("");
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to create record."
      );
    } finally {
      setCreating(false);
    }
  };

  const columns: TableColumn<BusinessRecordRead>[] = [
    {
      key: "title",
      header: "Title",
      render: (r) => <span className="font-semibold">{r.title}</span>,
    },
    {
      key: "type",
      header: "Record Type",
      render: (r) => <span className="nbos-mono text-xs">{r.record_type}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (r) => <Badge tone="accent">{r.status}</Badge>,
    },
    {
      key: "updated",
      header: "Created",
      align: "right",
      render: (r) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {new Date(r.created_at).toLocaleDateString()}
        </span>
      ),
    },
  ];

  const activeError = mutationError ?? error;

  return (
    <AppShell
      title={meta.label}
      subtitle={`Foundation operational ledger for '${moduleCode}' — tenant-isolated and RBAC-enforced.`}
      actions={
        <Link
          href="/app/modules"
          className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
        >
          Module settings
        </Link>
      }
    >
      <div className="space-y-6">
        {activeError && (
          <ErrorState
            title="Module access / request error"
            message={activeError}
            onRetry={reload}
          />
        )}

        {hasPermission(meta.writePerm) && !error && (
          <PagePanel title="Add Foundation Record">
            <form
              onSubmit={(e) => void onCreateRecord(e)}
              className="grid items-end gap-3 sm:grid-cols-12"
            >
              <div className="sm:col-span-5">
                <FormField label="Record Title" htmlFor="rec-title" required>
                  <Input
                    id="rec-title"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={`New ${moduleCode} entry`}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-3">
                <FormField label="Record Type" htmlFor="rec-type">
                  <Input
                    id="rec-type"
                    required
                    value={recordType}
                    onChange={(e) => setRecordType(e.target.value)}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <FormField label="Status" htmlFor="rec-status">
                  <Select
                    id="rec-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    <option value="open">Open</option>
                    <option value="active">Active</option>
                    <option value="closed">Closed</option>
                  </Select>
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" className="w-full" loading={creating}>
                  Add record
                </Button>
              </div>
            </form>
          </PagePanel>
        )}

        <DataTable
          columns={columns}
          rows={records}
          rowKey={(r) => r.id}
          loading={loading}
          emptyTitle={`No ${meta.label} records yet`}
          emptyDescription="Create an operational record above to verify tenant-isolated persistence and module gating."
        />
      </div>
    </AppShell>
  );
}
