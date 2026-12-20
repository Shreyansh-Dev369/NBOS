"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PagePanel } from "@/components/ui/page-panel";
import { ProgressBar } from "@/components/ui/progress";
import { SectionTabs } from "@/components/ui/section-tabs";
import { useToast } from "@/components/ui/toast";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { formatWorkspaceDate, useUserPreferences } from "@/lib/preferences-context";
import type {
  CRMAnalyticsSummary,
  CRMDashboardHighlights,
  FinanceDashboardHighlights,
  FinanceSummaryRead,
  ProjectDashboardSummary,
  TaskDashboardSummary,
  TaskRead,
} from "@/lib/types";

export function TasksOverviewPanel({
  organizationId,
  summary,
  canWrite,
  onCreateTask,
  onMutated,
}: {
  organizationId: string;
  summary: TaskDashboardSummary;
  canWrite: boolean;
  onCreateTask: () => void;
  onMutated: () => void;
}) {
  const { notify } = useToast();
  const { prefs } = useUserPreferences();
  const [tab, setTab] = useState<"my" | "overdue" | "recent">("my");
  const [completingId, setCompletingId] = useState<string | null>(null);

  const myTasks = summary.my_tasks ?? summary.recent_tasks;
  const overdueTasks = summary.overdue_tasks ?? [];
  const activeRows: TaskRead[] =
    tab === "my" ? myTasks : tab === "overdue" ? overdueTasks : summary.recent_tasks;

  const completeTask = async (taskId: string) => {
    setCompletingId(taskId);
    try {
      await apiFetch(`/api/v1/organizations/${organizationId}/tasks/${taskId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "completed" }),
      });
      notify({ title: "Task marked completed", tone: "success" });
      onMutated();
    } catch (err) {
      notify({
        title: "Could not complete task",
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: "danger",
      });
    } finally {
      setCompletingId(null);
    }
  };

  return (
    <PagePanel
      title="Tasks Overview"
      subtitle="Personal assignments, today's deadlines, and overdue items."
      action={
        <div className="flex flex-wrap items-center gap-2">
          {canWrite && (
            <Button size="sm" variant="secondary" onClick={onCreateTask}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New task
            </Button>
          )}
          <Link
            href="/app/tasks"
            className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
          >
            All tasks →
          </Link>
        </div>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Assigned to me
          </p>
          <p className="nbos-num mt-0.5 text-base font-bold text-[var(--nbos-ink-primary)]">
            {summary.my_open_count}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Due today
          </p>
          <p className="nbos-num mt-0.5 text-base font-bold text-[var(--nbos-accent)]">
            {summary.my_due_today_count ?? 0}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Upcoming (7d)
          </p>
          <p className="nbos-num mt-0.5 text-base font-bold text-[var(--nbos-ink-primary)]">
            {summary.my_upcoming_count ?? summary.counts.upcoming ?? 0}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Overdue
          </p>
          <p className="nbos-num mt-0.5 text-base font-bold text-[var(--nbos-danger)]">
            {summary.counts.overdue}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Completed
          </p>
          <p className="nbos-num mt-0.5 text-base font-bold text-[var(--nbos-success)]">
            {summary.counts.completed}
          </p>
        </div>
      </div>

      {(summary.completion_trend?.length ?? 0) > 0 && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/50 px-3 py-2 text-[11px]">
          <span className="font-semibold text-[var(--nbos-ink-secondary)]">
            7-day completions
          </span>
          <div className="flex items-end gap-1.5" aria-label="7-day task completion trend">
            {summary.completion_trend!.map((pt) => (
              <div key={pt.date} className="flex flex-col items-center gap-0.5" title={`${pt.date}: ${pt.completed} completed`}>
                <span className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                  {pt.completed}
                </span>
                <span className="h-1.5 w-4 rounded-full bg-[var(--nbos-accent)]/25">
                  <span
                    className="block h-1.5 rounded-full bg-[var(--nbos-accent)]"
                    style={{ width: pt.completed > 0 ? "100%" : "0%" }}
                  />
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mb-3">
        <SectionTabs
          ariaLabel="Task queue filter"
          value={tab}
          onChange={setTab}
          tabs={[
            { code: "my", label: "My Tasks", count: myTasks.length },
            { code: "overdue", label: "Overdue", count: overdueTasks.length },
            { code: "recent", label: "All Recent", count: summary.recent_tasks.length },
          ]}
        />
      </div>

      {activeRows.length === 0 ? (
        <p className="py-5 text-center text-xs text-[var(--nbos-ink-muted)]">
          No tasks in this view.{" "}
          {canWrite && (
            <button
              type="button"
              onClick={onCreateTask}
              className="font-semibold text-[var(--nbos-accent)] hover:underline cursor-pointer"
            >
              Create a task
            </button>
          )}
        </p>
      ) : (
        <ul className="divide-y divide-[var(--nbos-border-subtle)]">
          {activeRows.map((t) => (
            <li
              key={t.id}
              className="flex items-center justify-between gap-3 py-2.5 text-xs"
            >
              <div className="min-w-0 flex-1">
                <Link
                  href={`/app/tasks/${t.id}`}
                  className="block truncate font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                >
                  {t.title}
                </Link>
                <p className="mt-0.5 truncate text-[11px] text-[var(--nbos-ink-muted)]">
                  {t.assignee_name || "Unassigned"} · {t.priority}
                  {t.due_at
                    ? ` · Due ${formatWorkspaceDate(t.due_at, prefs.dateFormat)}`
                    : ""}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <Badge
                  tone={
                    t.status === "completed"
                      ? "success"
                      : t.is_overdue || t.status === "blocked"
                        ? "danger"
                        : "neutral"
                  }
                >
                  {t.is_overdue ? "overdue" : t.status.replace(/_/g, " ")}
                </Badge>
                {canWrite &&
                  t.status !== "completed" &&
                  t.status !== "cancelled" &&
                  t.status !== "blocked" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Complete ${t.title}`}
                    loading={completingId === t.id}
                    onClick={() => void completeTask(t.id)}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </PagePanel>
  );
}

export function ProjectsOverviewPanel({
  summary,
}: {
  summary: ProjectDashboardSummary;
}) {
  const { prefs } = useUserPreferences();
  const milestones = summary.upcoming_milestones ?? [];

  return (
    <PagePanel
      title="Projects & Milestones"
      subtitle="Progress derived directly from project tasks and milestone completion."
      action={
        <Link
          href="/app/projects"
          className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
        >
          Open Projects →
        </Link>
      }
    >
      <div className="mb-3 grid grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Active
          </span>
          <p className="nbos-num mt-0.5 text-base font-bold">
            {summary.active_projects} / {summary.total_projects}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Delayed
          </span>
          <p
            className={`nbos-num mt-0.5 text-base font-bold ${
              (summary.delayed_projects_count ?? 0) > 0
                ? "text-[var(--nbos-warning)]"
                : "text-[var(--nbos-success)]"
            }`}
          >
            {summary.delayed_projects_count ?? 0}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Avg Progress
          </span>
          <p className="nbos-num mt-0.5 text-base font-bold text-[var(--nbos-accent)]">
            {summary.average_progress_percent}%
          </p>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-2 text-[11px] text-[var(--nbos-ink-muted)]">
        <span>Planned: {summary.planned_projects ?? 0}</span>
        <span>·</span>
        <span>On hold: {summary.on_hold_projects ?? 0}</span>
        <span>·</span>
        <span>Completed: {summary.completed_projects}</span>
        {(summary.overdue_milestones_count ?? 0) > 0 && (
          <>
            <span>·</span>
            <span className="font-semibold text-[var(--nbos-danger)]">
              {summary.overdue_milestones_count} overdue milestones
            </span>
          </>
        )}
      </div>

      {summary.recent_projects.length === 0 ? (
        <p className="py-4 text-center text-xs text-[var(--nbos-ink-muted)]">
          No accessible projects created yet.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--nbos-border-subtle)]">
          {summary.recent_projects.map((p) => (
            <li key={p.id} className="space-y-1.5 py-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <Link
                  href={`/app/projects/${p.id}`}
                  className="truncate font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                >
                  {p.code} — {p.name}
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  {p.overdue_tasks > 0 && (
                    <Badge tone="warning">{p.overdue_tasks} overdue</Badge>
                  )}
                  <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
                    {p.progress_percent}%
                  </span>
                </div>
              </div>
              <ProgressBar
                value={p.progress_percent}
                label={`${p.name} progress`}
                showValue={false}
              />
            </li>
          ))}
        </ul>
      )}

      {milestones.length > 0 && (
        <div className="mt-4 border-t border-[var(--nbos-border-subtle)] pt-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
            Upcoming Milestones
          </p>
          <ul className="space-y-1.5 text-xs">
            {milestones.slice(0, 4).map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2">
                <Link
                  href={`/app/projects/${m.project_id}`}
                  className="truncate font-medium text-[var(--nbos-ink-secondary)] hover:text-[var(--nbos-accent)] hover:underline"
                >
                  {m.title} ({m.project_code})
                </Link>
                <span className="nbos-mono shrink-0 text-[11px] text-[var(--nbos-ink-muted)]">
                  {m.due_date ? formatWorkspaceDate(m.due_date, prefs.dateFormat) : "No due date"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PagePanel>
  );
}

export function CrmOverviewPanel({
  currency,
  analytics,
  highlights,
}: {
  currency: string;
  analytics: CRMAnalyticsSummary;
  highlights?: CRMDashboardHighlights | null;
}) {
  const maxStageVal = Math.max(
    1,
    ...analytics.stages.map((s) => Number(s.total_value) || 0)
  );

  return (
    <PagePanel
      title="CRM Overview"
      subtitle="Pipeline conversion, open deals by stage, and scheduled customer follow-ups."
      action={
        <Link
          href="/app/crm"
          className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
        >
          Open CRM →
        </Link>
      }
    >
      <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Open Leads
          </span>
          <p className="nbos-num mt-0.5 text-base font-bold">
            {analytics.total_leads - analytics.converted_leads}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Active Deals
          </span>
          <p className="nbos-num mt-0.5 text-base font-bold">
            {analytics.open_deals_count}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Won Value
          </span>
          <p className="nbos-num mt-0.5 text-base font-bold text-[var(--nbos-success)]">
            {currency} {analytics.won_deals_value}
          </p>
        </div>
        <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/70 p-2.5">
          <span className="text-[10px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
            Follow-ups Due
          </span>
          <p className="nbos-num mt-0.5 text-base font-bold text-[var(--nbos-warning)]">
            {highlights?.followups_due_count ?? 0}
          </p>
        </div>
      </div>

      {analytics.stages.length === 0 ? (
        <p className="py-4 text-center text-xs text-[var(--nbos-ink-muted)]">
          No deals in pipeline stages yet.
        </p>
      ) : (
        <div className="space-y-2">
          {analytics.stages.map((st) => {
            const pct = Math.min(
              100,
              Math.round(((Number(st.total_value) || 0) / maxStageVal) * 100)
            );
            return (
              <div key={st.stage_id} className="space-y-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[var(--nbos-ink-primary)]">
                    {st.stage_name}{" "}
                    <span className="nbos-mono text-[11px] font-normal text-[var(--nbos-ink-muted)]">
                      ({st.deal_count})
                    </span>
                  </span>
                  <span className="nbos-mono font-medium text-[var(--nbos-ink-secondary)]">
                    {currency} {st.total_value}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--nbos-surface-2)]">
                  <div
                    className="h-full rounded-full bg-[var(--nbos-accent)]"
                    style={{ width: `${st.deal_count > 0 ? Math.max(6, pct) : 0}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {highlights && highlights.recent_leads.length > 0 && (
        <div className="mt-4 border-t border-[var(--nbos-border-subtle)] pt-3">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
            Recent Leads
          </p>
          <ul className="space-y-1.5 text-xs">
            {highlights.recent_leads.slice(0, 3).map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-2">
                <Link
                  href={`/app/crm/leads/${l.id}`}
                  className="truncate font-medium text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                >
                  {l.full_name}
                  {l.company_name ? ` · ${l.company_name}` : ""}
                </Link>
                <Badge tone={l.status === "converted" ? "success" : "neutral"}>
                  {l.status}
                </Badge>
              </li>
            ))}
          </ul>
        </div>
      )}
    </PagePanel>
  );
}

export function FinanceOverviewPanel({
  currency,
  summary,
  highlights,
}: {
  currency: string;
  summary: FinanceSummaryRead;
  highlights?: FinanceDashboardHighlights | null;
}) {
  const { prefs } = useUserPreferences();
  const outstanding = highlights?.outstanding_invoices ?? [];
  const transactions = highlights?.recent_transactions ?? [];

  return (
    <PagePanel
      title="Finance Receivables & Ledger"
      subtitle="Exact server-computed balances and recent operational transactions."
      action={
        <Link
          href="/app/finance"
          className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
        >
          Open Ledger →
        </Link>
      }
    >
      <div className="grid gap-5 md:grid-cols-2">
        <div className="min-w-0">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
            Outstanding Invoices ({summary.overdue_invoices_count} overdue)
          </p>
          {outstanding.length === 0 ? (
            <p className="rounded-[var(--nbos-radius-sm)] border border-dashed border-[var(--nbos-border-subtle)] p-3 text-xs text-[var(--nbos-ink-muted)]">
              No unpaid invoices awaiting settlement.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--nbos-border-subtle)] text-xs">
              {outstanding.slice(0, 4).map((inv) => (
                <li key={inv.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/app/finance/invoices/${inv.id}`}
                      className="nbos-mono block truncate font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                    >
                      {inv.invoice_number} · {inv.customer_name}
                    </Link>
                    <p className="truncate text-[11px] text-[var(--nbos-ink-muted)]">
                      Due {formatWorkspaceDate(inv.due_date, prefs.dateFormat)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="nbos-mono font-bold text-[var(--nbos-ink-primary)]">
                      {inv.currency} {inv.balance_due}
                    </span>
                    {inv.is_overdue && <Badge tone="danger">Overdue</Badge>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="min-w-0">
          <p className="mb-2 text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--nbos-ink-muted)]">
            Recent Transactions
          </p>
          {transactions.length === 0 ? (
            <p className="rounded-[var(--nbos-radius-sm)] border border-dashed border-[var(--nbos-border-subtle)] p-3 text-xs text-[var(--nbos-ink-muted)]">
              No ledger transactions in selected date window.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--nbos-border-subtle)] text-xs">
              {transactions.slice(0, 4).map((tx) => (
                <li key={tx.id} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-[var(--nbos-ink-primary)]">
                      {tx.description}
                    </p>
                    <p className="nbos-mono truncate text-[11px] text-[var(--nbos-ink-muted)]">
                      {formatWorkspaceDate(tx.transaction_date, prefs.dateFormat)}
                      {tx.category_name ? ` · ${tx.category_name}` : ""}
                    </p>
                  </div>
                  <span
                    className={`nbos-mono shrink-0 font-bold ${
                      tx.kind === "income"
                        ? "text-[var(--nbos-success)]"
                        : "text-[var(--nbos-ink-primary)]"
                    }`}
                  >
                    {tx.kind === "income" ? "+" : "-"}
                    {tx.currency || currency} {tx.amount}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </PagePanel>
  );
}
