"use client";

import { useState, type FormEvent } from "react";
import { Eye, Lock, Plus, RefreshCw } from "lucide-react";
import {
  ModuleAccessGuard,
  formatDisplayDateTime,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

interface HDSummary {
  total_tickets: number;
  open_tickets: number;
  in_progress_tickets: number;
  waiting_tickets: number;
  resolved_tickets: number;
  closed_tickets: number;
  escalated_tickets: number;
  avg_resolution_hours: string | null;
  integration_disclaimer: string;
}

interface TicketRow {
  id: string;
  ticket_number: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  customer_name: string | null;
  company_name: string | null;
  is_escalated: boolean;
  created_at: string;
}

interface TicketDetail extends TicketRow {
  description: string;
  comments: { id: string; author_name: string; body: string; is_internal: boolean; created_at: string }[];
  history: { id: string; event_type: string; summary: string; created_at: string }[];
}

export default function HelpdeskPage() {
  return (
    <ModuleAccessGuard
      moduleCode="helpdesk"
      moduleName="Helpdesk & Support"
      permission="helpdesk.read"
      loadingLabel="Loading helpdesk..."
    >
      <HelpdeskInner />
    </ModuleAccessGuard>
  );
}

function HelpdeskInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canInternal = hasPermission("helpdesk.internal_notes");

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ subject: "", description: "", category: "general", priority: "medium" });
  const [selected, setSelected] = useState<TicketDetail | null>(null);
  const [customerView, setCustomerView] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource(
    async () => {
      const [summary, tickets] = await Promise.all([
        apiFetch<HDSummary>(`/api/v1/organizations/${orgId}/helpdesk/summary`),
        apiFetch<TicketRow[]>(`/api/v1/organizations/${orgId}/helpdesk/tickets`),
      ]);
      return { summary, tickets };
    },
    { summary: null as HDSummary | null, tickets: [] as TicketRow[] },
    Boolean(orgId),
    [orgId]
  );

  const loadTicket = async (id: string, custView = false) => {
    if (!orgId) return;
    setErr(null);
    const suffix = custView ? "/customer-view" : "";
    const detail = await apiFetch<TicketDetail>(
      `/api/v1/organizations/${orgId}/helpdesk/tickets/${id}${suffix}`
    );
    setSelected(detail);
    setCustomerView(custView);
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/helpdesk/tickets`, {
        method: "POST",
        body: JSON.stringify(form),
      });
      setCreateOpen(false);
      setForm({ subject: "", description: "", category: "general", priority: "medium" });
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Ticket creation failed.");
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !selected || !commentBody.trim()) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/helpdesk/tickets/${selected.id}/comments`, {
        method: "POST",
        body: JSON.stringify({ body: commentBody, is_internal: isInternal }),
      });
      setCommentBody("");
      await loadTicket(selected.id, customerView);
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Comment failed.");
    }
  };

  const handleTransition = async (status: string, escalate = false) => {
    if (!orgId || !selected) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/helpdesk/tickets/${selected.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status, ...(escalate ? { escalate: true } : {}) }),
      });
      await loadTicket(selected.id, customerView);
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Update failed.");
    }
  };

  return (
    <AppShell
      title="Helpdesk & Customer Support"
      subtitle="CRM-linked support tickets, SLA targets, escalations, and strictly isolated internal investigation notes."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {hasPermission("helpdesk.write") && (
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Ticket
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {data.summary && (
          <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-slate)] px-4 py-2.5 text-xs text-[var(--nbos-ink-secondary)]">
            <strong className="font-semibold text-[var(--nbos-ink-primary)]">Channels:</strong>{" "}
            {data.summary.integration_disclaimer}
          </div>
        )}
        {(err || error) && <ErrorState message={err ?? error ?? ""} onRetry={reload} />}
        {loading ? (
          <LoadingState label="Loading support tickets..." />
        ) : (
          <>
            {data.summary && (
              <MetricStrip
                items={[
                  { label: "Total Tickets", value: data.summary.total_tickets },
                  { label: "Open / Assigned", value: data.summary.open_tickets, tone: "warning" },
                  { label: "Escalated", value: data.summary.escalated_tickets, tone: data.summary.escalated_tickets > 0 ? "danger" : "default" },
                  {
                    label: "Avg Resolution",
                    value: data.summary.avg_resolution_hours ? `${data.summary.avg_resolution_hours}h` : "—",
                    tone: "accent",
                  },
                ]}
              />
            )}

            <PagePanel title="Support Queue" padded={false}>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                    <tr>
                      <th className="px-4 py-3">Ticket #</th>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Priority</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Open</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                    {data.tickets.map((t) => (
                      <tr key={t.id} className="hover:bg-[var(--nbos-hover-bg)]">
                        <td className="nbos-mono px-4 py-3 font-medium">
                          {t.ticket_number} {t.is_escalated && <Badge tone="danger">Escalated</Badge>}
                        </td>
                        <td className="px-4 py-3 font-semibold">{t.subject}</td>
                        <td className="px-4 py-3">{t.customer_name || t.company_name || "—"}</td>
                        <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(t.priority)}>{t.priority}</Badge></td>
                        <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(t.status)}>{t.status.replace("_", " ")}</Badge></td>
                        <td className="px-4 py-3">
                          <Button size="sm" variant="secondary" onClick={() => void loadTicket(t.id, false)}>
                            Inspect
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </PagePanel>
          </>
        )}
      </div>

      <Dialog open={createOpen} title="Create Support Ticket" onClose={() => setCreateOpen(false)}>
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <FormField label="Subject" required>
            <Input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Category">
              <Input value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
            </FormField>
            <FormField label="Priority">
              <Select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
          </div>
          <FormField label="Description">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button type="submit">Create Ticket</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={selected !== null}
        title={selected ? `${selected.ticket_number} — ${selected.subject}` : ""}
        size="lg"
        onClose={() => setSelected(null)}
      >
        {selected && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-2">
                <Badge tone={getStatusBadgeTone(selected.status)}>{selected.status}</Badge>
                <Badge tone={getStatusBadgeTone(selected.priority)}>{selected.priority}</Badge>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {canInternal && (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void loadTicket(selected.id, !customerView)}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {customerView ? "Back to Agent View" : "Preview Customer View"}
                  </Button>
                )}
                {hasPermission("helpdesk.write") && selected.status !== "resolved" && selected.status !== "closed" && (
                  <Button size="sm" variant="secondary" onClick={() => void handleTransition("resolved")}>
                    Resolve
                  </Button>
                )}
                {hasPermission("helpdesk.write") && (selected.status === "resolved" || selected.status === "closed") && (
                  <Button size="sm" variant="secondary" onClick={() => void handleTransition("open")}>
                    Reopen
                  </Button>
                )}
                {hasPermission("helpdesk.manage") && !selected.is_escalated && (
                  <Button size="sm" variant="ghost" onClick={() => void handleTransition(selected.status, true)}>
                    Escalate
                  </Button>
                )}
              </div>
            </div>

            <p className="text-[var(--nbos-ink-secondary)]">{selected.description || "No description provided."}</p>

            <div className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3">
              <p className="font-semibold">
                {customerView ? "Customer-Visible Replies Only (Internal Notes Stripped)" : "Conversation Thread"}
              </p>
              {selected.comments.length === 0 ? (
                <p className="text-[var(--nbos-ink-muted)]">No messages yet.</p>
              ) : (
                selected.comments.map((c) => (
                  <div
                    key={c.id}
                    className={`rounded-[var(--nbos-radius-sm)] border p-3 ${
                      c.is_internal
                        ? "border-[var(--nbos-warning-border)] bg-[var(--nbos-warning-tint)]"
                        : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{c.author_name}</span>
                      {c.is_internal ? (
                        <Badge tone="warning">
                          <Lock className="mr-1 h-2.5 w-2.5" aria-hidden="true" />
                          Internal Note
                        </Badge>
                      ) : (
                        <Badge tone="info">Customer Visible</Badge>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
                    <p className="nbos-mono mt-1 text-[10px] text-[var(--nbos-ink-muted)]">
                      {formatDisplayDateTime(c.created_at)}
                    </p>
                  </div>
                ))
              )}
            </div>

            {hasPermission("helpdesk.write") && !customerView && (
              <form onSubmit={(e) => void handleAddComment(e)} className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3">
                <Textarea
                  placeholder={isInternal ? "Write internal investigation note (hidden from customer)..." : "Write customer-visible response..."}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                />
                <div className="flex items-center justify-between gap-2">
                  {canInternal ? (
                    <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                      <input type="checkbox" checked={isInternal} onChange={(e) => setIsInternal(e.target.checked)} />
                      Internal agent note (never exposed to customers)
                    </label>
                  ) : (
                    <span />
                  )}
                  <Button type="submit" size="sm">Post Message</Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Dialog>
    </AppShell>
  );
}
