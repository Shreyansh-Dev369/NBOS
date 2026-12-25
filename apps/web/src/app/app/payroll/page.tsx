"use client";

import { useState, type FormEvent } from "react";
import { AlertTriangle, Eye, Pencil, Plus, RefreshCw } from "lucide-react";
import {
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

type PayrollTab =
  | "runs"
  | "periods"
  | "compensations"
  | "components"
  | "adjustments"
  | "rules"
  | "payslips";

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

interface PayrollRunItem {
  id: string;
  employee_code: string;
  employee_name: string;
  base_salary: string;
  total_earnings: string;
  total_adjustments: string;
  gross_pay: string;
  total_deductions: string;
  employer_contributions: string;
  net_pay: string;
}

interface PayrollRun {
  id: string;
  run_number: string;
  period_id: string;
  period_name: string;
  rule_set_name: string | null;
  currency: string;
  status: string;
  employee_count: number;
  total_gross: string;
  total_deductions: string;
  total_net: string;
  total_employer_contributions?: string;
  statutory_compliance_claimed: boolean;
  reconciled_transaction_id: string | null;
  rejection_reason?: string;
  items?: PayrollRunItem[];
}

interface PayrollComponent {
  id: string;
  code: string;
  name: string;
  kind: "earning" | "deduction" | "employer_contribution";
  calc_method: "fixed" | "percent_of_base";
  default_amount: string;
  default_percent: string;
  is_active: boolean;
}

interface PayrollAdjustment {
  id: string;
  period_id: string;
  employee_id: string;
  employee_name: string;
  kind: "bonus" | "reimbursement" | "deduction" | "correction";
  amount: string;
  reason: string;
  created_at: string;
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
  employee_id: string;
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
  statutory_compliance_claimed?: boolean;
  snapshot_json?: {
    run_number?: string;
    pay_date?: string;
    disclaimer?: string;
    breakdown?: {
      earnings?: { code?: string; label?: string; amount?: string }[];
      deductions?: { code?: string; label?: string; amount?: string }[];
      adjustments?: { kind?: string; reason?: string; amount?: string }[];
    };
  };
  issued_at: string;
}

interface PayrollBundle {
  summary: PayrollSummary | null;
  runs: PayrollRun[];
  periods: PayrollPeriod[];
  comps: PayrollComp[];
  components: PayrollComponent[];
  adjustments: PayrollAdjustment[];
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
  const [reviewRun, setReviewRun] = useState<PayrollRun | null>(null);
  const [selectedPayslip, setSelectedPayslip] = useState<Payslip | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [compModal, setCompModal] = useState(false);
  const [editingComp, setEditingComp] = useState<PayrollComponent | null>(null);
  const [compForm, setCompForm] = useState({
    code: "",
    name: "",
    kind: "earning" as "earning" | "deduction" | "employer_contribution",
    calc_method: "fixed" as "fixed" | "percent_of_base",
    default_amount: "0.00",
    default_percent: "0.00",
    is_active: true,
  });
  const [adjModal, setAdjModal] = useState(false);
  const [adjForm, setAdjForm] = useState({
    period_id: "",
    employee_id: "",
    kind: "bonus" as "bonus" | "reimbursement" | "deduction" | "correction",
    amount: "100.00",
    reason: "",
  });
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<PayrollBundle>(
    async () => {
      const payslips = await apiFetch<Payslip[]>(`/api/v1/organizations/${orgId}/payroll/payslips`);
      if (!canReadAll) {
        return {
          summary: null,
          runs: [],
          periods: [],
          comps: [],
          components: [],
          adjustments: [],
          ruleSets: [],
          payslips,
        };
      }
      const [summary, runs, periods, comps, components, adjustments, ruleSets] = await Promise.all([
        apiFetch<PayrollSummary>(`/api/v1/organizations/${orgId}/payroll/summary`),
        apiFetch<PayrollRun[]>(`/api/v1/organizations/${orgId}/payroll/runs`),
        apiFetch<PayrollPeriod[]>(`/api/v1/organizations/${orgId}/payroll/periods`),
        apiFetch<PayrollComp[]>(`/api/v1/organizations/${orgId}/payroll/compensations`),
        apiFetch<PayrollComponent[]>(`/api/v1/organizations/${orgId}/payroll/components`),
        apiFetch<PayrollAdjustment[]>(`/api/v1/organizations/${orgId}/payroll/adjustments`),
        apiFetch<PayrollRuleSet[]>(`/api/v1/organizations/${orgId}/payroll/rule-sets`),
      ]);
      return { summary, runs, periods, comps, components, adjustments, ruleSets, payslips };
    },
    {
      summary: null,
      runs: [],
      periods: [],
      comps: [],
      components: [],
      adjustments: [],
      ruleSets: [],
      payslips: [],
    },
    Boolean(orgId),
    [orgId, canReadAll]
  );

  const openRunReview = async (runId: string) => {
    if (!orgId) return;
    setActionErr(null);
    try {
      const detail = await apiFetch<PayrollRun>(`/api/v1/organizations/${orgId}/payroll/runs/${runId}`);
      setReviewRun(detail);
      setRejectReason("");
    } catch (err) {
      setActionErr(err instanceof ApiClientError ? err.message : "Failed to load run breakdown.");
    }
  };

  const openCreateComponent = () => {
    setEditingComp(null);
    setCompForm({
      code: "",
      name: "",
      kind: "earning",
      calc_method: "fixed",
      default_amount: "0.00",
      default_percent: "0.00",
      is_active: true,
    });
    setCompModal(true);
  };

  const openEditComponent = (c: PayrollComponent) => {
    setEditingComp(c);
    setCompForm({
      code: c.code,
      name: c.name,
      kind: c.kind,
      calc_method: c.calc_method,
      default_amount: c.default_amount,
      default_percent: c.default_percent,
      is_active: c.is_active,
    });
    setCompModal(true);
  };

  const handleSaveComponent = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setActionErr(null);
    try {
      if (editingComp) {
        await apiFetch(`/api/v1/organizations/${orgId}/payroll/components/${editingComp.id}`, {
          method: "PATCH",
          body: JSON.stringify({
            name: compForm.name,
            kind: compForm.kind,
            calc_method: compForm.calc_method,
            default_amount: compForm.default_amount,
            default_percent: compForm.default_percent,
            is_active: compForm.is_active,
          }),
        });
        setActionMsg(`Salary component ${editingComp.code} updated.`);
      } else {
        await apiFetch(`/api/v1/organizations/${orgId}/payroll/components`, {
          method: "POST",
          body: JSON.stringify({
            code: compForm.code,
            name: compForm.name,
            kind: compForm.kind,
            calc_method: compForm.calc_method,
            default_amount: compForm.default_amount,
            default_percent: compForm.default_percent,
          }),
        });
        setActionMsg("Salary component created.");
      }
      setCompModal(false);
      reload();
    } catch (err) {
      setActionErr(err instanceof ApiClientError ? err.message : "Failed to save component.");
    }
  };

  const handleCreateAdjustment = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setActionErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/payroll/adjustments`, {
        method: "POST",
        body: JSON.stringify(adjForm),
      });
      setAdjModal(false);
      setAdjForm({ ...adjForm, reason: "" });
      setActionMsg("Compensation adjustment recorded.");
      reload();
    } catch (err) {
      setActionErr(err instanceof ApiClientError ? err.message : "Failed to record adjustment.");
    }
  };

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

  const runAction = async (
    runId: string,
    path: string,
    body?: object,
    msg?: string
  ): Promise<boolean> => {
    if (!orgId) return false;
    setActionErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/payroll/runs/${runId}/${path}`, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      });
      setActionMsg(msg ?? "Payroll run updated.");
      reload();
      return true;
    } catch (err) {
      setActionErr(err instanceof ApiClientError ? err.message : "Payroll action failed.");
      return false;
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
                      { code: "components" as PayrollTab, label: "Components", count: data.components.length },
                      { code: "adjustments" as PayrollTab, label: "Adjustments", count: data.adjustments.length },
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
                              {r.status === "rejected" && r.rejection_reason && (
                                <p className="mt-1 text-[11px] text-[var(--nbos-danger)]">
                                  {r.rejection_reason}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1.5">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => void openRunReview(r.id)}
                                >
                                  <Eye className="h-3 w-3" aria-hidden="true" />
                                  Review
                                </Button>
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

            {tab === "components" && canReadAll && (
              <PagePanel
                title="Salary Components"
                subtitle="Org-configured earnings, deductions, and employer contributions."
                action={
                  canWrite ? (
                    <Button size="sm" onClick={openCreateComponent}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      New Component
                    </Button>
                  ) : undefined
                }
                padded={false}
              >
                {data.components.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No salary components"
                      description="Create fixed or percentage-based earnings and deductions."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Code</th>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Kind</th>
                          <th className="px-4 py-3">Method</th>
                          <th className="px-4 py-3">Default</th>
                          <th className="px-4 py-3">State</th>
                          <th className="px-4 py-3">Edit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.components.map((c) => (
                          <tr key={c.id}>
                            <td className="nbos-mono px-4 py-3 font-medium">{c.code}</td>
                            <td className="px-4 py-3 font-semibold">{c.name}</td>
                            <td className="px-4 py-3">
                              <Badge tone={c.kind === "earning" ? "success" : "warning"}>
                                {c.kind.replace("_", " ")}
                              </Badge>
                            </td>
                            <td className="nbos-mono px-4 py-3">{c.calc_method}</td>
                            <td className="nbos-num px-4 py-3">
                              {c.calc_method === "fixed" ? c.default_amount : `${c.default_percent}%`}
                            </td>
                            <td className="px-4 py-3">
                              <Badge tone={c.is_active ? "success" : "neutral"}>
                                {c.is_active ? "Active" : "Inactive"}
                              </Badge>
                            </td>
                            <td className="px-4 py-3">
                              {canWrite ? (
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => openEditComponent(c)}
                                >
                                  <Pencil className="h-3 w-3" aria-hidden="true" />
                                  Edit
                                </Button>
                              ) : (
                                "—"
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PagePanel>
            )}

            {tab === "adjustments" && canReadAll && (
              <PagePanel
                title="Compensation Adjustments"
                subtitle="Bonuses, reimbursements, deductions, and corrections applied to payroll periods."
                action={
                  canWrite && data.periods.length > 0 && data.comps.length > 0 ? (
                    <Button size="sm" onClick={() => setAdjModal(true)}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add Adjustment
                    </Button>
                  ) : undefined
                }
                padded={false}
              >
                {data.adjustments.length === 0 ? (
                  <div className="p-6">
                    <EmptyState
                      title="No adjustments recorded"
                      description="Record one-off bonuses, reimbursements, or deductions for a period."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Employee</th>
                          <th className="px-4 py-3">Kind</th>
                          <th className="px-4 py-3">Amount</th>
                          <th className="px-4 py-3">Reason</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.adjustments.map((a) => (
                          <tr key={a.id}>
                            <td className="px-4 py-3 font-medium">{a.employee_name}</td>
                            <td className="px-4 py-3">
                              <Badge tone={a.kind === "deduction" ? "warning" : "info"}>
                                {a.kind}
                              </Badge>
                            </td>
                            <td className="nbos-num px-4 py-3 font-semibold">{a.amount}</td>
                            <td className="px-4 py-3">{a.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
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
                          <th className="px-4 py-3">Breakdown</th>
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
                            <td className="px-4 py-3">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => setSelectedPayslip(ps)}
                              >
                                <Eye className="h-3 w-3" aria-hidden="true" />
                                View
                              </Button>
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

      <Dialog
        open={reviewRun !== null}
        title={reviewRun ? `Payroll Review — ${reviewRun.run_number} (${reviewRun.period_name})` : ""}
        size="xl"
        onClose={() => setReviewRun(null)}
      >
        {reviewRun && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <Badge tone={getStatusBadgeTone(reviewRun.status)}>
                  {reviewRun.status.replace("_", " ")}
                </Badge>
                <Badge tone="warning">Non-Statutory Generic Rules</Badge>
              </div>
              <p className="nbos-num font-semibold">
                Net Total: {formatMoney(reviewRun.total_net, reviewRun.currency)}
                {reviewRun.total_employer_contributions &&
                Number(reviewRun.total_employer_contributions) > 0
                  ? ` · Employer Contrib: ${formatMoney(reviewRun.total_employer_contributions, reviewRun.currency)}`
                  : ""}
              </p>
            </div>
            <div className="overflow-x-auto rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2">Employee</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Base</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Earnings</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Adjustments</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Gross</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Deductions</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Employer</th>
                    <th className="whitespace-nowrap px-3 py-2 text-right">Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                  {(reviewRun.items ?? []).map((it) => (
                    <tr key={it.id}>
                      <td className="whitespace-nowrap px-3 py-2">
                        <p className="font-semibold">{it.employee_name}</p>
                        <p className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                          {it.employee_code}
                        </p>
                      </td>
                      <td className="nbos-num whitespace-nowrap px-3 py-2 text-right">{formatMoney(it.base_salary, reviewRun.currency)}</td>
                      <td className="nbos-num whitespace-nowrap px-3 py-2 text-right">{formatMoney(it.total_earnings, reviewRun.currency)}</td>
                      <td className="nbos-num whitespace-nowrap px-3 py-2 text-right">{formatMoney(it.total_adjustments, reviewRun.currency)}</td>
                      <td className="nbos-num whitespace-nowrap px-3 py-2 text-right font-medium">{formatMoney(it.gross_pay, reviewRun.currency)}</td>
                      <td className="nbos-num whitespace-nowrap px-3 py-2 text-right">{formatMoney(it.total_deductions, reviewRun.currency)}</td>
                      <td className="nbos-num whitespace-nowrap px-3 py-2 text-right">{formatMoney(it.employer_contributions, reviewRun.currency)}</td>
                      <td className="nbos-num whitespace-nowrap px-3 py-2 text-right font-semibold text-[var(--nbos-success)]">
                        {formatMoney(it.net_pay, reviewRun.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {reviewRun.status === "pending_approval" && canApprove && (
              <div className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3">
                <Textarea
                  placeholder="Optional rejection reason (required if rejecting)..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!rejectReason.trim()}
                    onClick={() => {
                      void (async () => {
                        const ok = await runAction(
                          reviewRun.id,
                          "decide",
                          { decision: "reject", rejection_reason: rejectReason.trim() },
                          "Payroll run rejected."
                        );
                        if (ok) setReviewRun(null);
                      })();
                    }}
                  >
                    Reject Run
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      void (async () => {
                        const ok = await runAction(
                          reviewRun.id,
                          "decide",
                          { decision: "approve" },
                          "Payroll run approved."
                        );
                        if (ok) setReviewRun(null);
                      })();
                    }}
                  >
                    Approve Run
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        open={selectedPayslip !== null}
        title={
          selectedPayslip
            ? `Payslip ${selectedPayslip.payslip_number} — ${selectedPayslip.period_name}`
            : ""
        }
        onClose={() => setSelectedPayslip(null)}
      >
        {selectedPayslip && (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {selectedPayslip.employee_name} ({selectedPayslip.employee_code})
              </span>
              <Badge tone="warning">Non-Statutory</Badge>
            </div>
            <dl className="grid grid-cols-3 gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3">
              <div>
                <dt className="text-[var(--nbos-ink-muted)]">Gross Pay</dt>
                <dd className="nbos-num font-semibold">
                  {formatMoney(selectedPayslip.gross_pay, selectedPayslip.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--nbos-ink-muted)]">Deductions</dt>
                <dd className="nbos-num font-semibold">
                  {formatMoney(selectedPayslip.total_deductions, selectedPayslip.currency)}
                </dd>
              </div>
              <div>
                <dt className="text-[var(--nbos-ink-muted)]">Net Pay</dt>
                <dd className="nbos-num font-semibold text-[var(--nbos-success)]">
                  {formatMoney(selectedPayslip.net_pay, selectedPayslip.currency)}
                </dd>
              </div>
            </dl>
            {selectedPayslip.snapshot_json?.breakdown?.earnings &&
              selectedPayslip.snapshot_json.breakdown.earnings.length > 0 && (
                <div>
                  <p className="mb-1 font-semibold">Earnings</p>
                  <ul className="space-y-1">
                    {selectedPayslip.snapshot_json.breakdown.earnings.map((ln, idx) => (
                      <li key={idx} className="flex justify-between">
                        <span>{ln.label || ln.code}</span>
                        <span className="nbos-num">{ln.amount}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            {selectedPayslip.snapshot_json?.breakdown?.deductions &&
              selectedPayslip.snapshot_json.breakdown.deductions.length > 0 && (
                <div>
                  <p className="mb-1 font-semibold">Deductions</p>
                  <ul className="space-y-1">
                    {selectedPayslip.snapshot_json.breakdown.deductions.map((ln, idx) => (
                      <li key={idx} className="flex justify-between">
                        <span>{ln.label || ln.code}</span>
                        <span className="nbos-num">-{ln.amount}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            {selectedPayslip.snapshot_json?.disclaimer && (
              <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                {selectedPayslip.snapshot_json.disclaimer}
              </p>
            )}
          </div>
        )}
      </Dialog>

      <Dialog
        open={compModal}
        title={editingComp ? `Edit Component — ${editingComp.code}` : "New Salary Component"}
        onClose={() => setCompModal(false)}
      >
        <form onSubmit={(e) => void handleSaveComponent(e)} className="space-y-4">
          {!editingComp && (
            <FormField label="Code" required>
              <Input
                required
                placeholder="BONUS"
                value={compForm.code}
                onChange={(e) => setCompForm({ ...compForm, code: e.target.value.toUpperCase() })}
              />
            </FormField>
          )}
          <FormField label="Name" required>
            <Input
              required
              value={compForm.name}
              onChange={(e) => setCompForm({ ...compForm, name: e.target.value })}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Kind">
              <Select
                value={compForm.kind}
                onChange={(e) =>
                  setCompForm({
                    ...compForm,
                    kind: e.target.value as "earning" | "deduction" | "employer_contribution",
                  })
                }
              >
                <option value="earning">Earning</option>
                <option value="deduction">Deduction</option>
                <option value="employer_contribution">Employer Contribution</option>
              </Select>
            </FormField>
            <FormField label="Calculation Method">
              <Select
                value={compForm.calc_method}
                onChange={(e) =>
                  setCompForm({
                    ...compForm,
                    calc_method: e.target.value as "fixed" | "percent_of_base",
                  })
                }
              >
                <option value="fixed">Fixed Amount</option>
                <option value="percent_of_base">% of Base</option>
              </Select>
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Default Amount">
              <Input
                type="number"
                step="0.01"
                min={0}
                value={compForm.default_amount}
                onChange={(e) => setCompForm({ ...compForm, default_amount: e.target.value })}
              />
            </FormField>
            <FormField label="Default Percent (%)">
              <Input
                type="number"
                step="0.01"
                min={0}
                max={100}
                value={compForm.default_percent}
                onChange={(e) => setCompForm({ ...compForm, default_percent: e.target.value })}
              />
            </FormField>
          </div>
          {editingComp && (
            <label className="flex cursor-pointer items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={compForm.is_active}
                onChange={(e) => setCompForm({ ...compForm, is_active: e.target.checked })}
              />
              Component active
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCompModal(false)}>
              Cancel
            </Button>
            <Button type="submit">{editingComp ? "Save Changes" : "Create Component"}</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={adjModal}
        title="Add Compensation Adjustment"
        onClose={() => setAdjModal(false)}
      >
        <form onSubmit={(e) => void handleCreateAdjustment(e)} className="space-y-4">
          <FormField label="Payroll Period (Open)" required>
            <Select
              required
              value={adjForm.period_id}
              onChange={(e) => setAdjForm({ ...adjForm, period_id: e.target.value })}
            >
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
          <FormField label="Employee (Active Comp)" required>
            <Select
              required
              value={adjForm.employee_id}
              onChange={(e) => setAdjForm({ ...adjForm, employee_id: e.target.value })}
            >
              <option value="">Select employee...</option>
              {data.comps
                .filter((c) => c.is_active)
                .map((c) => (
                  <option key={c.employee_id} value={c.employee_id}>
                    {c.employee_code} — {c.employee_name}
                  </option>
                ))}
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Adjustment Kind">
              <Select
                value={adjForm.kind}
                onChange={(e) =>
                  setAdjForm({
                    ...adjForm,
                    kind: e.target.value as "bonus" | "reimbursement" | "deduction" | "correction",
                  })
                }
              >
                <option value="bonus">Bonus</option>
                <option value="reimbursement">Reimbursement</option>
                <option value="deduction">Deduction</option>
                <option value="correction">Correction</option>
              </Select>
            </FormField>
            <FormField label="Amount" required>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={adjForm.amount}
                onChange={(e) => setAdjForm({ ...adjForm, amount: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Reason" required>
            <Input
              required
              minLength={2}
              value={adjForm.reason}
              onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setAdjModal(false)}>
              Cancel
            </Button>
            <Button type="submit">Record Adjustment</Button>
          </div>
        </form>
      </Dialog>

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
