"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, Plus, RefreshCw } from "lucide-react";
import {
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Select } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

type PayrollTab = "runs" | "periods" | "compensations" | "rules" | "payslips";

interface PayrollSummary {
  active_compensations: number;
  open_periods: number;
  pending_approval_runs: number;
  finalized_runs: number;
  total_finalized_gross: string;
  total_finalized_net: string;
  total_finalized_deductions: string;
  currency: string;
  jurisdiction_disclaimer: string;
}

interface PayrollRun {
  id: string;
  run_number: string;
  period_name: string;
  rule_set_name: string | null;
  currency: string;
  status: string;
  employee_count: number;
  total_gross: string;
  total_deductions: string;
  total_net: string;
  statutory_compliance_claimed: boolean;
  reconciled_transaction_id: string | null;
}

interface PayrollPeriod {
  id: string;
  code: string;
  name: string;
  start_date: string;
  end_date: string;
  pay_date: string;
  status: string;
}

interface PayrollComp {
  id: string;
  employee_code: string;
  employee_name: string;
  salary_structure_name: string | null;
  base_salary: string;
  currency: string;
  pay_frequency: string;
  bank_account_last4: string;
  effective_from: string;
  is_active: boolean;
}

interface PayrollRuleSet {
  id: string;
  name: string;
  jurisdiction_code: string;
  version: string;
  effective_from: string;
  statutory_compliance_claimed: boolean;
  source_reference: string;
}

interface Payslip {
  id: string;
  payslip_number: string;
  period_name: string;
  employee_code: string;
  employee_name: string;
  currency: string;
  gross_pay: string;
  total_deductions: string;
  net_pay: string;
  issued_at: string;
}

interface PayrollBundle {
  summary: PayrollSummary | null;
  runs: PayrollRun[];
  periods: PayrollPeriod[];
  comps: PayrollComp[];
  ruleSets: PayrollRuleSet[];
  payslips: Payslip[];
}

export default function PayrollPage() {
  const { loading: authLoading, isModuleEnabled, hasPermission } = useAuth();
  if (authLoading) {
    return (
      <AppShell title="Payroll">
        <LoadingState label="Loading payroll workspace..." />
      </AppShell>
    );
  }
  if (!isModuleEnabled("payroll")) {
    return (
      <AppShell title="Payroll">
        <EmptyState
          title="Payroll module is not enabled"
          description="Enable Payroll in Workspace Modules after HRMS and Finance are active."
        />
      </AppShell>
    );
  }
  if (!hasPermission("payroll.read") && !hasPermission("payroll.payslips.self_read")) {
    return (
      <AppShell title="Payroll">
        <EmptyState
          title="Permission required"
          description="Payroll records require payroll.read or payroll.payslips.self_read."
        />
      </AppShell>
    );
  }
  return <PayrollPageInner />;
}

function PayrollPageInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canReadAll = hasPermission("payroll.read");
  const canWrite = hasPermission("payroll.write");
  const canApprove = hasPermission("payroll.approve");

  const [tab, setTab] = useState<PayrollTab>(canReadAll ? "runs" : "payslips");
  const [runModal, setRunModal] = useState(false);
  const [periodId, setPeriodId] = useState("");
  const [ruleSetId, setRuleSetId] = useState("");
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<PayrollBundle>(
    async () => {
      const payslips = await apiFetch<Payslip[]>(`/api/v1/organizations/${orgId}/payroll/payslips`);
      if (!canReadAll) {
        return { summary: null, runs: [], periods: [], comps: [], ruleSets: [], payslips };
      }
      const [summary, runs, periods, comps, ruleSets] = await Promise.all([
        apiFetch<PayrollSummary>(`/api/v1/organizations/${orgId}/payroll/summary`),
        apiFetch<PayrollRun[]>(`/api/v1/organizations/${orgId}/payroll/runs`),
        apiFetch<PayrollPeriod[]>(`/api/v1/organizations/${orgId}/payroll/periods`),
        apiFetch<PayrollComp[]>(`/api/v1/organizations/${orgId}/payroll/compensations`),
        apiFetch<PayrollRuleSet[]>(`/api/v1/organizations/${orgId}/payroll/rule-sets`),
      ]);
      return { summary, runs, periods, comps, ruleSets, payslips };
    },
    { summary: null, runs: [], periods: [], comps: [], ruleSets: [], payslips: [] },
    Boolean(orgId),
    [orgId, canReadAll]
  );

  const handleCreateRun = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !periodId) return;
    setActionErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/payroll/runs`, {
        method: "POST",
        body: JSON.stringify({
          period_id: periodId,
          rule_set_id: ruleSetId || null,
          idempotency_key: `ui-${periodId}-${Date.now()}`,
        }),
      });
      setRunModal(false);
      setActionMsg("Draft payroll run computed using Decimal arithmetic.");
      reload();
    } catch (err) {
      setActionErr(err instanceof ApiClientError ? err.message : "Failed to create payroll run.");
    }
  };

  const runAction = async (runId: string, path: string, body?: object, msg?: string) => {
    if (!orgId) return;
    setActionErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/payroll/runs/${runId}/${path}`, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      });
      setActionMsg(msg ?? "Payroll run updated.");
      reload();
    } catch (err) {
      setActionErr(err instanceof ApiClientError ? err.message : "Payroll action failed.");
    }
  };

  return (
    <AppShell
      title="Payroll Management"
      subtitle="Decimal-precision payroll engine with approval gates, payslip isolation, and Finance reconciliation."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {canWrite && (
            <Button size="sm" onClick={() => setRunModal(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Draft Run
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        <div className="flex items-start gap-2.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-warning-border)] bg-[var(--nbos-warning-tint)] px-4 py-3 text-xs text-[var(--nbos-warning)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <strong className="font-semibold">Non-Statutory Generic Rule Engine:</strong>{" "}
            {data.summary?.jurisdiction_disclaimer ??
              "Calculations use explicitly configured salary structures and org rule sets (Decimal ROUND_HALF_UP). No jurisdiction-specific statutory tax filing or labour-law compliance is claimed."}
          </div>
        </div>

        {(actionErr || error) && (
          <ErrorState message={actionErr ?? error ?? ""} onRetry={reload} />
        )}
        {actionMsg && (
          <div role="status" className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-success-border)] bg-[var(--nbos-success-tint)] px-4 py-2 text-xs font-medium text-[var(--nbos-success)]">
            {actionMsg}
          </div>
        )}

        {loading ? (
          <LoadingState label="Loading payroll data..." />
        ) : (
          <>
            {canReadAll && data.summary && (
              <MetricStrip
                items={[
                  { label: "Active Comp Records", value: data.summary.active_compensations },
                  { label: "Pending Approval", value: data.summary.pending_approval_runs, tone: "warning" },
                  {
                    label: "Finalized Gross",
                    value: formatMoney(data.summary.total_finalized_gross, data.summary.currency),
                    tone: "accent",
                  },
                  {
                    label: "Finalized Net",
                    value: formatMoney(data.summary.total_finalized_net, data.summary.currency),
                    tone: "success",
                  },
                ]}
              />
            )}

            <SectionTabs<PayrollTab>
              value={tab}
              onChange={setTab}
              tabs={[
                ...(canReadAll
                  ? [
                      { code: "runs" as PayrollTab, label: "Payroll Runs", count: data.runs.length },
                      { code: "periods" as PayrollTab, label: "Periods", count: data.periods.length },
                      { code: "compensations" as PayrollTab, label: "Compensation", count: data.comps.length },
                      { code: "rules" as PayrollTab, label: "Rule Sets", count: data.ruleSets.length },
                    ]
                  : []),
                { code: "payslips", label: canReadAll ? "Payslips" : "My Payslips", count: data.payslips.length },
              ]}
            />

            {tab === "runs" && canReadAll && (
              <PagePanel title="Payroll Runs" padded={false}>
                {data.runs.length === 0 ? (
                  <div className="p-6">
                    <EmptyState title="No payroll runs" description="Create a draft run from an open payroll period." />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Run #</th>
                          <th className="px-4 py-3">Period</th>
                          <th className="px-4 py-3">Staff</th>
                          <th className="px-4 py-3">Gross</th>
                          <th className="px-4 py-3">Deductions</th>
                          <th className="px-4 py-3">Net</th>
                          <th className="px-4 py-3">Status</th>
                          <th className="px-4 py-3">Workflow</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.runs.map((r) => (
                          <tr key={r.id}>
                            <td className="nbos-mono px-4 py-3 font-medium">{r.run_number}</td>
                            <td className="px-4 py-3">{r.period_name}</td>
                            <td className="nbos-num px-4 py-3">{r.employee_count}</td>
                            <td className="nbos-num px-4 py-3">{formatMoney(r.total_gross, r.currency)}</td>
                            <td className="nbos-num px-4 py-3">{formatMoney(r.total_deductions, r.currency)}</td>
                            <td className="nbos-num px-4 py-3 font-semibold">{formatMoney(r.total_net, r.currency)}</td>
                            <td className="px-4 py-3">
                              <Badge tone={getStatusBadgeTone(r.status)}>{r.status.replace("_", " ")}</Badge>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                {r.status === "draft" && canWrite && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() => void runAction(r.id, "submit", undefined, "Run submitted for approval.")}
                                  >
                                    Submit
                                  </Button>
                                )}
                                {r.status === "pending_approval" && canApprove && (
                                  <Button
                                    size="sm"
                                    variant="secondary"
                                    onClick={() =>
                                      void runAction(r.id, "decide", { decision: "approve" }, "Payroll run approved.")
                                    }
                                  >
                                    Approve
                                  </Button>
                                )}
                                {r.status === "approved" && canApprove && (
                                  <Button
                                    size="sm"
                                    onClick={() =>
                                      void runAction(
                                        r.id,
                                        "finalize?post_to_finance=true",
                                        undefined,
                                        "Payroll finalized, payslips issued, and reconciled to Finance."
                                      )
                                    }
                                  >
                                    Finalize & Post
                                  </Button>
                                )}
                                {r.reconciled_transaction_id && (
                                  <Badge tone="success">Reconciled</Badge>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PagePanel>
            )}

            {tab === "periods" && canReadAll && (
              <PagePanel title="Payroll Periods" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Code</th>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Window</th>
                        <th className="px-4 py-3">Pay Date</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.periods.map((p) => (
                        <tr key={p.id}>
                          <td className="nbos-mono px-4 py-3">{p.code}</td>
                          <td className="px-4 py-3 font-semibold">{p.name}</td>
                          <td className="nbos-mono px-4 py-3">
                            {p.start_date} → {p.end_date}
                          </td>
                          <td className="nbos-mono px-4 py-3">{p.pay_date}</td>
                          <td className="px-4 py-3">
                            <Badge tone={getStatusBadgeTone(p.status)}>{p.status}</Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "compensations" && canReadAll && (
              <PagePanel title="Employee Compensation Records" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Employee</th>
                        <th className="px-4 py-3">Structure</th>
                        <th className="px-4 py-3">Base Salary</th>
                        <th className="px-4 py-3">Bank</th>
                        <th className="px-4 py-3">Effective</th>
                        <th className="px-4 py-3">State</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.comps.map((c) => (
                        <tr key={c.id}>
                          <td className="px-4 py-3">
                            <p className="font-semibold">{c.employee_name}</p>
                            <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">{c.employee_code}</p>
                          </td>
                          <td className="px-4 py-3">{c.salary_structure_name || "Base only"}</td>
                          <td className="nbos-num px-4 py-3 font-semibold">{formatMoney(c.base_salary, c.currency)}</td>
                          <td className="nbos-mono px-4 py-3">
                            {c.bank_account_last4 ? `•••• ${c.bank_account_last4}` : "—"}
                          </td>
                          <td className="nbos-mono px-4 py-3">{c.effective_from}</td>
                          <td className="px-4 py-3">
                            <Badge tone={c.is_active ? "success" : "neutral"}>
                              {c.is_active ? "Active" : "Historical"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "rules" && canReadAll && (
              <PagePanel title="Versioned Rule Sets" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Name</th>
                        <th className="px-4 py-3">Jurisdiction</th>
                        <th className="px-4 py-3">Version</th>
                        <th className="px-4 py-3">Effective From</th>
                        <th className="px-4 py-3">Statutory Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.ruleSets.map((rs) => (
                        <tr key={rs.id}>
                          <td className="px-4 py-3 font-semibold">{rs.name}</td>
                          <td className="nbos-mono px-4 py-3">{rs.jurisdiction_code}</td>
                          <td className="nbos-mono px-4 py-3">v{rs.version}</td>
                          <td className="nbos-mono px-4 py-3">{rs.effective_from}</td>
                          <td className="px-4 py-3">
                            <Badge tone="warning">
                              {rs.statutory_compliance_claimed ? "Verified" : "Org-configured (Non-statutory)"}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "payslips" && (
              <PagePanel title={canReadAll ? "Issued Payslips" : "My Payslips"} padded={false}>
                {data.payslips.length === 0 ? (
                  <div className="p-6">
                    <EmptyState title="No payslips issued" description="Payslips appear once an approved payroll run is finalized." />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Payslip #</th>
                          <th className="px-4 py-3">Employee</th>
                          <th className="px-4 py-3">Period</th>
                          <th className="px-4 py-3">Gross</th>
                          <th className="px-4 py-3">Deductions</th>
                          <th className="px-4 py-3">Net Pay</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.payslips.map((ps) => (
                          <tr key={ps.id}>
                            <td className="nbos-mono px-4 py-3 font-medium">{ps.payslip_number}</td>
                            <td className="px-4 py-3">{ps.employee_name}</td>
                            <td className="px-4 py-3">{ps.period_name}</td>
                            <td className="nbos-num px-4 py-3">{formatMoney(ps.gross_pay, ps.currency)}</td>
                            <td className="nbos-num px-4 py-3">{formatMoney(ps.total_deductions, ps.currency)}</td>
                            <td className="nbos-num px-4 py-3 font-semibold text-[var(--nbos-success)]">
                              {formatMoney(ps.net_pay, ps.currency)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PagePanel>
            )}
          </>
        )}
      </div>

      <Dialog open={runModal} title="Create Draft Payroll Run" onClose={() => setRunModal(false)}>
        <form onSubmit={(e) => void handleCreateRun(e)} className="space-y-4">
          <FormField label="Payroll Period" required>
            <Select required value={periodId} onChange={(e) => setPeriodId(e.target.value)}>
              <option value="">Select open period...</option>
              {data.periods
                .filter((p) => p.status === "open")
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.code} — {p.name}
                  </option>
                ))}
            </Select>
          </FormField>
          <FormField label="Rule Set (Optional)">
            <Select value={ruleSetId} onChange={(e) => setRuleSetId(e.target.value)}>
              <option value="">No extra rule set (components only)</option>
              {data.ruleSets.map((rs) => (
                <option key={rs.id} value={rs.id}>
                  {rs.name} ({rs.jurisdiction_code} v{rs.version})
                </option>
              ))}
            </Select>
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setRunModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Compute Draft Run</Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
