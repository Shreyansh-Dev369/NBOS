"use client";

import { useState } from "react";
import { Download, Lock, RefreshCw } from "lucide-react";
import { ModuleAccessGuard, formatMoney } from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch, downloadAuthenticatedFile } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

interface BIReport {
  filters: { date_from: string | null; date_to: string | null; department_id?: string | null };
  finance: { total_income?: string; total_expenses?: string; outstanding_balance?: string; currency?: string } | null;
  crm: { total_leads?: number; open_deals_count?: number; open_pipeline_value?: string; won_deals_value?: string } | null;
  erp_core: { products_count?: number; customers_count?: number; vendors_count?: number } | null;
  projects: { total_projects?: number; active_projects?: number; completed_projects?: number } | null;
  tasks: { total_tasks?: number; completed_tasks?: number; completion_rate_percent?: number } | null;
  hrms: {
    total_employees?: number;
    active_employees?: number;
    filtered_department_employees?: number;
    pending_leave_requests?: number;
    open_job_openings?: number;
  } | null;
  payroll: { finalized_runs?: number; total_finalized_gross?: string; total_finalized_net?: string; currency?: string } | null;
  inventory: { tracked_skus?: number; total_available_units?: string; low_stock_count?: number; estimated_stock_value?: string | null } | null;
  warehouse: { warehouse_count?: number; transfers_by_status?: Record<string, number> } | null;
  procurement: { supplier_count?: number; total_po_count?: number; delayed_po_count?: number; total_supplier_spend?: string; top_suppliers?: { vendor_name: string; total_spend: string; total_purchase_orders: number }[] } | null;
  supply_chain: { open_purchase_orders?: number; delayed_purchase_orders?: number; incoming_units_on_order?: string; open_exceptions?: number } | null;
  marketing: { total_campaigns?: number; total_expenses?: string; attributed_leads?: number; won_deal_value?: string } | null;
  helpdesk: { total_tickets?: number; open_tickets?: number; escalated_tickets?: number; avg_resolution_hours?: string | null } | null;
  restricted_or_disabled_sections: string[];
  data_integrity_note: string;
}

export default function BusinessIntelligencePage() {
  return (
    <ModuleAccessGuard
      moduleCode="bi"
      moduleName="Advanced Business Intelligence"
      permission="bi.read"
      loadingLabel="Loading executive BI..."
    >
      <BIInner />
    </ModuleAccessGuard>
  );
}

function BIInner() {
  const { activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canListDepts = isModuleEnabled("erp_core") && hasPermission("erp_core.read");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [departmentId, setDepartmentId] = useState("");
  const [exportErr, setExportErr] = useState<string | null>(null);

  const query = new URLSearchParams();
  if (dateFrom) query.set("date_from", dateFrom);
  if (dateTo) query.set("date_to", dateTo);
  if (departmentId) query.set("department_id", departmentId);
  const qs = query.toString() ? `?${query.toString()}` : "";

  const { data: depts } = useAsyncResource<{ id: string; code: string; name: string }[]>(
    async () =>
      canListDepts
        ? apiFetch<{ id: string; code: string; name: string }[]>(
            `/api/v1/organizations/${orgId}/erp/departments`
          ).catch(() => [])
        : [],
    [],
    Boolean(orgId && canListDepts),
    [orgId, canListDepts]
  );

  const { data, loading, error, reload } = useAsyncResource<BIReport | null>(
    async () => apiFetch<BIReport>(`/api/v1/organizations/${orgId}/bi/overview${qs}`),
    null,
    Boolean(orgId),
    [orgId, qs]
  );

  const downloadCsv = async (section: string) => {
    if (!orgId) return;
    setExportErr(null);
    const p = new URLSearchParams({ section });
    if (dateFrom) p.set("date_from", dateFrom);
    if (dateTo) p.set("date_to", dateTo);
    if (departmentId) p.set("department_id", departmentId);
    try {
      await downloadAuthenticatedFile(
        `/api/v1/organizations/${orgId}/bi/export?${p.toString()}`,
        `nbos-bi-${section}.csv`
      );
    } catch (e) {
      setExportErr(e instanceof ApiClientError ? e.message : "CSV export failed.");
    }
  };

  return (
    <AppShell
      title="Advanced Business Intelligence"
      subtitle="Permission-aware live executive reporting across all enabled NBOS V1 & V2 modules."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {hasPermission("bi.export") && (
            <Button size="sm" onClick={() => void downloadCsv("executive")}>
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              Export CSV
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <PagePanel title="Report Filters">
          <div className="grid gap-3 sm:grid-cols-4">
            <FormField label="Date From">
              <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            </FormField>
            <FormField label="Date To">
              <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </FormField>
            {canListDepts && (
              <FormField label="Department (HR Filter)">
                <Select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)}>
                  <option value="">All Departments</option>
                  {depts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.code} — {d.name}
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            <div className="flex items-end">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setDateFrom("");
                  setDateTo("");
                  setDepartmentId("");
                }}
              >
                Reset Filters
              </Button>
            </div>
          </div>
        </PagePanel>

        {(exportErr || error) && (
          <ErrorState message={exportErr ?? error ?? ""} onRetry={reload} />
        )}
        {loading || !data ? (
          <LoadingState label="Computing live BI metrics..." />
        ) : (
          <>
            <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-slate)] px-4 py-2.5 text-xs text-[var(--nbos-ink-secondary)]">
              <strong className="font-semibold text-[var(--nbos-ink-primary)]">Data Source:</strong>{" "}
              {data.data_integrity_note}
            </div>

            {data.finance && (
              <MetricStrip
                items={[
                  { label: "Income", value: formatMoney(data.finance.total_income, data.finance.currency), tone: "success" },
                  { label: "Expenses", value: formatMoney(data.finance.total_expenses, data.finance.currency), tone: "danger" },
                  { label: "Receivables", value: formatMoney(data.finance.outstanding_balance, data.finance.currency), tone: "warning" },
                  { label: "Pipeline Value", value: data.crm ? formatMoney(data.crm.open_pipeline_value) : "Restricted", tone: "accent" },
                ]}
              />
            )}

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {data.crm && (
                <PagePanel title="CRM Pipeline">
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between"><dt>Leads</dt><dd className="nbos-num font-semibold">{data.crm.total_leads ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Open Deals</dt><dd className="nbos-num font-semibold">{data.crm.open_deals_count ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Won Value</dt><dd className="nbos-num font-semibold text-[var(--nbos-success)]">{formatMoney(data.crm.won_deals_value)}</dd></div>
                  </dl>
                </PagePanel>
              )}

              {data.tasks && (
                <PagePanel title="Projects & Tasks">
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between"><dt>Projects (Active)</dt><dd className="nbos-num font-semibold">{data.projects?.total_projects ?? 0} ({data.projects?.active_projects ?? 0})</dd></div>
                    <div className="flex justify-between"><dt>Tasks Completed</dt><dd className="nbos-num font-semibold">{data.tasks.completed_tasks ?? 0} / {data.tasks.total_tasks ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Completion Rate</dt><dd className="nbos-num font-semibold">{data.tasks.completion_rate_percent ?? 0}%</dd></div>
                  </dl>
                </PagePanel>
              )}

              {data.hrms && (
                <PagePanel title="HRMS Workforce">
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between"><dt>Total / Active Staff</dt><dd className="nbos-num font-semibold">{data.hrms.total_employees ?? 0} / {data.hrms.active_employees ?? 0}</dd></div>
                    {typeof data.hrms.filtered_department_employees === "number" && (
                      <div className="flex justify-between"><dt>Selected Dept Staff</dt><dd className="nbos-num font-semibold text-[var(--nbos-accent)]">{data.hrms.filtered_department_employees}</dd></div>
                    )}
                    <div className="flex justify-between"><dt>Pending Leave</dt><dd className="nbos-num font-semibold">{data.hrms.pending_leave_requests ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Open Job Roles</dt><dd className="nbos-num font-semibold">{data.hrms.open_job_openings ?? 0}</dd></div>
                  </dl>
                </PagePanel>
              )}

              {data.payroll ? (
                <PagePanel title="Payroll Summary (Authorized)">
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between"><dt>Finalized Runs</dt><dd className="nbos-num font-semibold">{data.payroll.finalized_runs ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Finalized Gross</dt><dd className="nbos-num font-semibold">{formatMoney(data.payroll.total_finalized_gross, data.payroll.currency)}</dd></div>
                    <div className="flex justify-between"><dt>Finalized Net</dt><dd className="nbos-num font-semibold text-[var(--nbos-success)]">{formatMoney(data.payroll.total_finalized_net, data.payroll.currency)}</dd></div>
                  </dl>
                </PagePanel>
              ) : (
                <PagePanel title="Payroll Summary">
                  <div className="flex items-center gap-2 text-xs text-[var(--nbos-ink-muted)]">
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    Restricted — requires payroll.read and enabled Payroll module.
                  </div>
                </PagePanel>
              )}

              {data.inventory && (
                <PagePanel title="Inventory & Warehouses">
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between"><dt>Tracked SKUs</dt><dd className="nbos-num font-semibold">{data.inventory.tracked_skus ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Available Units</dt><dd className="nbos-num font-semibold">{data.inventory.total_available_units ?? "0.000"}</dd></div>
                    <div className="flex justify-between"><dt>Low Stock Alerts</dt><dd className="nbos-num font-semibold text-[var(--nbos-danger)]">{data.inventory.low_stock_count ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Warehouses</dt><dd className="nbos-num font-semibold">{data.warehouse?.warehouse_count ?? 0}</dd></div>
                  </dl>
                </PagePanel>
              )}

              {data.procurement && (
                <PagePanel title="Procurement & Supply Chain">
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between"><dt>Suppliers / POs</dt><dd className="nbos-num font-semibold">{data.procurement.supplier_count ?? 0} / {data.procurement.total_po_count ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Delayed POs</dt><dd className="nbos-num font-semibold text-[var(--nbos-danger)]">{data.procurement.delayed_po_count ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Supplier Spend</dt><dd className="nbos-num font-semibold">{formatMoney(data.procurement.total_supplier_spend)}</dd></div>
                    <div className="flex justify-between"><dt>SC Exceptions</dt><dd className="nbos-num font-semibold">{data.supply_chain?.open_exceptions ?? 0}</dd></div>
                  </dl>
                </PagePanel>
              )}

              {data.marketing && (
                <PagePanel title="Marketing Attribution">
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between"><dt>Campaigns</dt><dd className="nbos-num font-semibold">{data.marketing.total_campaigns ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Attributed Leads</dt><dd className="nbos-num font-semibold">{data.marketing.attributed_leads ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Won Deal Value</dt><dd className="nbos-num font-semibold text-[var(--nbos-success)]">{formatMoney(data.marketing.won_deal_value)}</dd></div>
                  </dl>
                </PagePanel>
              )}

              {data.helpdesk && (
                <PagePanel title="Helpdesk Support">
                  <dl className="space-y-2 text-xs">
                    <div className="flex justify-between"><dt>Total / Open</dt><dd className="nbos-num font-semibold">{data.helpdesk.total_tickets ?? 0} / {data.helpdesk.open_tickets ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Escalated</dt><dd className="nbos-num font-semibold text-[var(--nbos-danger)]">{data.helpdesk.escalated_tickets ?? 0}</dd></div>
                    <div className="flex justify-between"><dt>Avg Resolution</dt><dd className="nbos-num font-semibold">{data.helpdesk.avg_resolution_hours ? `${data.helpdesk.avg_resolution_hours}h` : "—"}</dd></div>
                  </dl>
                </PagePanel>
              )}
            </div>

            {data.restricted_or_disabled_sections.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--nbos-ink-muted)]">
                <span>Omitted (disabled or unauthorized):</span>
                {data.restricted_or_disabled_sections.map((s) => (
                  <Badge key={s} tone="neutral">{s}</Badge>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
