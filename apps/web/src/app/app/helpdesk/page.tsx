"use client";

import { useState, type FormEvent } from "react";
import { Download, Eye, Lock, Paperclip, Plus, RefreshCw, Upload } from "lucide-react";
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
import { SectionTabs } from "@/components/ui/section-tabs";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch, downloadAuthenticatedFile } from "@/lib/api-client";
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
  first_response_due_at: string | null;
  resolution_due_at: string | null;
  is_escalated: boolean;
  created_at: string;
}

interface AttachmentRow {
  id: string;
  ticket_id: string;
  is_internal: boolean;
  filename: string;
  file_size_bytes: number;
  created_at: string;
}

interface EscalationRuleRow {
  id: string;
  name: string;
  priority: string;
  escalate_after_minutes: number;
  target_role_slug: string;
  is_active: boolean;
}

interface SLARow {
  id: string;
  name: string;
  priority: string;
  first_response_minutes: number;
  resolution_minutes: number;
  is_active: boolean;
}

interface TicketDetail extends TicketRow {
  description: string;
  comments: { id: string; author_name: string; body: string; is_internal: boolean; created_at: string }[];
  attachments: AttachmentRow[];
  history: { id: string; event_type: string; summary: string; created_at: string }[];
}

type HelpdeskTab = "queue" | "sla";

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

  const [tab, setTab] = useState<HelpdeskTab>("queue");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({ subject: "", description: "", category: "general", priority: "medium" });
  const [selected, setSelected] = useState<TicketDetail | null>(null);
  const [customerView, setCustomerView] = useState(false);
  const [commentBody, setCommentBody] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [attFile, setAttFile] = useState<File | null>(null);
  const [attInternal, setAttInternal] = useState(false);
  const [attInputKey, setAttInputKey] = useState(0);
  const [slaModal, setSlaModal] = useState(false);
  const [slaForm, setSlaForm] = useState({
    name: "",
    priority: "high",
    first_response_minutes: "60",
    resolution_minutes: "480",
  });
  const [escModal, setEscModal] = useState(false);
  const [escForm, setEscForm] = useState({
    name: "",
    priority: "high",
    escalate_after_minutes: "120",
    target_role_slug: "manager",
  });
  const [statusFilter, setStatusFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [nowTs, setNowTs] = useState(() => Date.now());
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource(
    async () => {
      const [summary, tickets, slas, escalations] = await Promise.all([
        apiFetch<HDSummary>(`/api/v1/organizations/${orgId}/helpdesk/summary`),
        apiFetch<TicketRow[]>(`/api/v1/organizations/${orgId}/helpdesk/tickets`),
        apiFetch<SLARow[]>(`/api/v1/organizations/${orgId}/helpdesk/sla-policies`),
        apiFetch<EscalationRuleRow[]>(`/api/v1/organizations/${orgId}/helpdesk/escalation-rules`),
      ]);
      return { summary, tickets, slas, escalations };
    },
    {
      summary: null as HDSummary | null,
      tickets: [] as TicketRow[],
      slas: [] as SLARow[],
      escalations: [] as EscalationRuleRow[],
    },
    Boolean(orgId),
    [orgId]
  );

  const handleUploadAttachment = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !selected || !attFile) return;
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", attFile);
      fd.append("is_internal", attInternal ? "true" : "false");
      await apiFetch(
        `/api/v1/organizations/${orgId}/helpdesk/tickets/${selected.id}/attachments`,
        { method: "POST", body: fd }
      );
      setAttFile(null);
      setAttInputKey((k) => k + 1);
      setMsg("Attachment uploaded securely.");
      await loadTicket(selected.id, customerView);
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Attachment upload failed.");
    }
  };

  const handleDownloadAttachment = async (att: AttachmentRow) => {
    if (!orgId) return;
    setErr(null);
    try {
      await downloadAuthenticatedFile(
        `/api/v1/organizations/${orgId}/helpdesk/attachments/${att.id}/download`,
        att.filename
      );
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Attachment download denied or failed.");
    }
  };

  const handleCreateEscalation = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/helpdesk/escalation-rules`, {
        method: "POST",
        body: JSON.stringify({
          name: escForm.name,
          priority: escForm.priority,
          escalate_after_minutes: Number(escForm.escalate_after_minutes) || 120,
          target_role_slug: escForm.target_role_slug,
        }),
      });
      setEscModal(false);
      setEscForm({ name: "", priority: "high", escalate_after_minutes: "120", target_role_slug: "manager" });
      setMsg("Escalation rule saved.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Failed to save escalation rule.");
    }
  };

  const handleCreateSLA = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/helpdesk/sla-policies`, {
        method: "POST",
        body: JSON.stringify({
          name: slaForm.name,
          priority: slaForm.priority,
          first_response_minutes: Number(slaForm.first_response_minutes) || 60,
          resolution_minutes: Number(slaForm.resolution_minutes) || 480,
        }),
      });
      setSlaModal(false);
      setSlaForm({ name: "", priority: "high", first_response_minutes: "60", resolution_minutes: "480" });
      setMsg("SLA policy saved.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Failed to save SLA policy.");
    }
  };

  const filteredTickets = data.tickets.filter((t) => {
    if (statusFilter && t.status !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      t.ticket_number.toLowerCase().includes(q) ||
      t.subject.toLowerCase().includes(q) ||
      (t.customer_name ?? "").toLowerCase().includes(q) ||
      (t.company_name ?? "").toLowerCase().includes(q)
    );
  });

  const isSlaBreached = (t: TicketRow) => {
    if (!t.resolution_due_at || t.status === "resolved" || t.status === "closed") return false;
    return new Date(t.resolution_due_at).getTime() < nowTs;
  };

  const loadTicket = async (id: string, custView = false) => {
    if (!orgId) return;
    setErr(null);
    try {
      const suffix = custView ? "/customer-view" : "";
      const detail = await apiFetch<TicketDetail>(
        `/api/v1/organizations/${orgId}/helpdesk/tickets/${id}${suffix}`
      );
      setSelected(detail);
      setCustomerView(custView);
      if (custView) {
        setIsInternal(false);
        setAttInternal(false);
      }
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Could not load ticket details.");
    }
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
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setNowTs(Date.now());
              reload();
            }}
          >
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
        {msg && (
          <div role="status" className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-success-border)] bg-[var(--nbos-success-tint)] px-4 py-2 text-xs font-medium text-[var(--nbos-success)]">
            {msg}
          </div>
        )}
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

            <SectionTabs<HelpdeskTab>
              value={tab}
              onChange={setTab}
              tabs={[
                { code: "queue", label: "Support Queue", count: data.tickets.length },
                { code: "sla", label: "SLA & Escalations", count: data.slas.length + data.escalations.length },
              ]}
            />

            {tab === "queue" && (
            <PagePanel
              title="Support Queue"
              action={
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <div className="w-44 shrink-0">
                    <Input
                      aria-label="Search tickets"
                      placeholder="Search #, subject..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="w-40 shrink-0">
                    <Select
                      aria-label="Filter ticket status"
                      value={statusFilter}
                      onChange={(e) => setStatusFilter(e.target.value)}
                      className="h-8 text-xs"
                    >
                      <option value="">All Statuses</option>
                      <option value="open">Open</option>
                      <option value="assigned">Assigned</option>
                      <option value="in_progress">In Progress</option>
                      <option value="waiting">Waiting</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </Select>
                  </div>
                </div>
              }
              padded={false}
            >
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                    <tr>
                      <th className="px-4 py-3">Ticket #</th>
                      <th className="px-4 py-3">Subject</th>
                      <th className="px-4 py-3">Customer</th>
                      <th className="px-4 py-3">Priority</th>
                      <th className="px-4 py-3">SLA Resolution Due</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Open</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                    {filteredTickets.map((t) => (
                      <tr key={t.id} className="hover:bg-[var(--nbos-hover-bg)]">
                        <td className="nbos-mono px-4 py-3 font-medium">
                          {t.ticket_number} {t.is_escalated && <Badge tone="danger">Escalated</Badge>}
                        </td>
                        <td className="px-4 py-3 font-semibold">{t.subject}</td>
                        <td className="px-4 py-3">{t.customer_name || t.company_name || "—"}</td>
                        <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(t.priority)}>{t.priority}</Badge></td>
                        <td className="nbos-mono px-4 py-3 text-[var(--nbos-ink-muted)]">
                          {t.resolution_due_at ? formatDisplayDateTime(t.resolution_due_at) : "—"}{" "}
                          {isSlaBreached(t) && <Badge tone="danger">SLA Overdue</Badge>}
                        </td>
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
            )}

            {tab === "sla" && (
              <div className="grid gap-4 lg:grid-cols-2">
                <PagePanel
                  title="SLA Policies"
                  action={
                    hasPermission("helpdesk.manage") ? (
                      <Button size="sm" onClick={() => setSlaModal(true)}>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Add SLA
                      </Button>
                    ) : undefined
                  }
                  padded={false}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Policy</th>
                          <th className="px-4 py-3">Priority</th>
                          <th className="px-4 py-3">1st Response</th>
                          <th className="px-4 py-3">Resolution</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.slas.map((s) => (
                          <tr key={s.id}>
                            <td className="px-4 py-3 font-semibold">{s.name}</td>
                            <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(s.priority)}>{s.priority}</Badge></td>
                            <td className="nbos-num px-4 py-3">{s.first_response_minutes}m</td>
                            <td className="nbos-num px-4 py-3">{s.resolution_minutes}m</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </PagePanel>
                <PagePanel
                  title="Escalation Rules"
                  action={
                    hasPermission("helpdesk.manage") ? (
                      <Button size="sm" onClick={() => setEscModal(true)}>
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                        Add Rule
                      </Button>
                    ) : undefined
                  }
                  padded={false}
                >
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Rule</th>
                          <th className="px-4 py-3">Priority</th>
                          <th className="px-4 py-3">After</th>
                          <th className="px-4 py-3">Notify Role</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.escalations.map((r) => (
                          <tr key={r.id}>
                            <td className="px-4 py-3 font-semibold">{r.name}</td>
                            <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(r.priority)}>{r.priority}</Badge></td>
                            <td className="nbos-num px-4 py-3">{r.escalate_after_minutes}m</td>
                            <td className="nbos-mono px-4 py-3">{r.target_role_slug}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </PagePanel>
              </div>
            )}
          </>
        )}
      </div>

      <Dialog open={slaModal} title="Add SLA Policy" onClose={() => setSlaModal(false)}>
        <form onSubmit={(e) => void handleCreateSLA(e)} className="space-y-4">
          <FormField label="Policy Name" required>
            <Input
              required
              placeholder="High Priority SLA"
              value={slaForm.name}
              onChange={(e) => setSlaForm({ ...slaForm, name: e.target.value })}
            />
          </FormField>
          <FormField label="Priority">
            <Select
              value={slaForm.priority}
              onChange={(e) => setSlaForm({ ...slaForm, priority: e.target.value })}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="First Response (Minutes)" required>
              <Input
                type="number"
                min={5}
                required
                value={slaForm.first_response_minutes}
                onChange={(e) =>
                  setSlaForm({ ...slaForm, first_response_minutes: e.target.value })
                }
              />
            </FormField>
            <FormField label="Resolution (Minutes)" required>
              <Input
                type="number"
                min={10}
                required
                value={slaForm.resolution_minutes}
                onChange={(e) => setSlaForm({ ...slaForm, resolution_minutes: e.target.value })}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setSlaModal(false)}>Cancel</Button>
            <Button type="submit">Save SLA Policy</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={escModal} title="Add Escalation Rule" onClose={() => setEscModal(false)}>
        <form onSubmit={(e) => void handleCreateEscalation(e)} className="space-y-4">
          <FormField label="Rule Name" required>
            <Input
              required
              placeholder="Urgent Breach Escalation"
              value={escForm.name}
              onChange={(e) => setEscForm({ ...escForm, name: e.target.value })}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Priority">
              <Select
                value={escForm.priority}
                onChange={(e) => setEscForm({ ...escForm, priority: e.target.value })}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </Select>
            </FormField>
            <FormField label="Escalate After (Minutes)" required>
              <Input
                type="number"
                min={5}
                required
                value={escForm.escalate_after_minutes}
                onChange={(e) =>
                  setEscForm({ ...escForm, escalate_after_minutes: e.target.value })
                }
              />
            </FormField>
          </div>
          <FormField label="Target Role Slug" required>
            <Input
              required
              value={escForm.target_role_slug}
              onChange={(e) => setEscForm({ ...escForm, target_role_slug: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setEscModal(false)}>Cancel</Button>
            <Button type="submit">Save Rule</Button>
          </div>
        </form>
      </Dialog>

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

            {(selected.first_response_due_at || selected.resolution_due_at) && (
              <div className="flex flex-wrap gap-4 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3 py-2 text-[11px]">
                <span>
                  <strong>First Response Due:</strong>{" "}
                  {selected.first_response_due_at
                    ? formatDisplayDateTime(selected.first_response_due_at)
                    : "—"}
                </span>
                <span>
                  <strong>Resolution Due:</strong>{" "}
                  {selected.resolution_due_at
                    ? formatDisplayDateTime(selected.resolution_due_at)
                    : "—"}
                </span>
              </div>
            )}

            <div className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3">
              <p className="flex items-center gap-1.5 font-semibold">
                <Paperclip className="h-3.5 w-3.5" aria-hidden="true" />
                Attachments ({selected.attachments.length})
              </p>
              {selected.attachments.length > 0 && (
                <div className="space-y-1.5">
                  {selected.attachments.map((att) => (
                    <div
                      key={att.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3 py-2"
                    >
                      <span className="nbos-mono">
                        {att.filename} ({(att.file_size_bytes / 1024).toFixed(1)} KB){" "}
                        {att.is_internal ? (
                          <Badge tone="warning">Internal Only</Badge>
                        ) : (
                          <Badge tone="info">Customer Visible</Badge>
                        )}
                      </span>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void handleDownloadAttachment(att)}
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        Download
                      </Button>
                    </div>
                  ))}
                </div>
              )}
              {hasPermission("helpdesk.write") && !customerView && (
                <form
                  onSubmit={(e) => void handleUploadAttachment(e)}
                  className="flex flex-wrap items-center gap-2 pt-1"
                >
                  <input
                    key={attInputKey}
                    type="file"
                    onChange={(e) => setAttFile(e.target.files?.[0] ?? null)}
                    className="text-[11px] text-[var(--nbos-ink-secondary)]"
                  />
                  {canInternal && (
                    <label className="flex cursor-pointer items-center gap-1 text-[11px]">
                      <input
                        type="checkbox"
                        checked={attInternal}
                        onChange={(e) => setAttInternal(e.target.checked)}
                      />
                      Internal only
                    </label>
                  )}
                  <Button type="submit" size="sm" variant="secondary" disabled={!attFile}>
                    <Upload className="h-3 w-3" aria-hidden="true" />
                    Attach
                  </Button>
                </form>
              )}
            </div>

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
              <form
                onSubmit={(e) => void handleAddComment(e)}
                className={`space-y-2 rounded-[var(--nbos-radius-sm)] border p-3 ${
                  isInternal
                    ? "border-[var(--nbos-warning-border)] bg-[var(--nbos-warning-tint)]"
                    : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]"
                }`}
              >
                <div className="flex items-center justify-between text-[11px] font-semibold">
                  <span>
                    {isInternal ? "Internal Investigation Note (Hidden from Customer)" : "Customer-Visible Reply"}
                  </span>
                  <Badge tone={isInternal ? "warning" : "info"}>
                    {isInternal ? "Internal Only" : "Public Reply"}
                  </Badge>
                </div>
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
                  <Button type="submit" size="sm">
                    {isInternal ? "Post Internal Note" : "Post Customer Reply"}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Dialog>
    </AppShell>
  );
}
