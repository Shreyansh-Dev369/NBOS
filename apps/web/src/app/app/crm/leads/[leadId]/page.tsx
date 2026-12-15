"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, UserCheck } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { CRMLeadDetailRead } from "@/lib/types";

export default function LeadDetailPage() {
  const params = useParams<{ leadId: string }>();
  const leadId = params.leadId;
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;

  const { data: lead, loading, error, reload } =
    useAsyncResource<CRMLeadDetailRead | null>(
      () =>
        apiFetch<CRMLeadDetailRead>(
          `/api/v1/organizations/${orgId}/crm/leads/${leadId}`
        ),
      null,
      Boolean(orgId && leadId),
      [orgId, leadId]
    );

  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState("medium");
  const [taskDue, setTaskDue] = useState("");
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const canWrite = hasPermission("crm.write");

  const convertLead = async () => {
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/leads/${leadId}/convert`,
        { method: "POST" }
      );
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Conversion failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const addInteraction = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/leads/${leadId}/interactions`,
        {
          method: "POST",
          body: JSON.stringify({ interaction_type: "note", subject, body }),
        }
      );
      setSubject("");
      setBody("");
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to log note."
      );
    } finally {
      setBusy(false);
    }
  };

  const addFollowUpTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/leads/${leadId}/tasks`,
        {
          method: "POST",
          body: JSON.stringify({
            title: taskTitle,
            priority: taskPriority,
            due_at: taskDue ? new Date(`${taskDue}T17:00:00Z`).toISOString() : null,
          }),
        }
      );
      setTaskTitle("");
      setTaskDue("");
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to create task."
      );
    } finally {
      setBusy(false);
    }
  };

  const activeError = mutationError ?? error;

  return (
    <AppShell
      title={lead ? lead.full_name : "Lead Detail"}
      subtitle={lead ? `${lead.company_name || "No company"} · ${lead.source}` : ""}
      actions={
        <div className="flex items-center gap-2">
          <Link
            href="/app/crm"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--nbos-accent)] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            CRM
          </Link>
          {canWrite && lead && lead.status !== "converted" && (
            <Button size="sm" loading={busy} onClick={() => void convertLead()}>
              <UserCheck className="h-3.5 w-3.5" />
              Convert to Customer
            </Button>
          )}
        </div>
      }
    >
      {loading ? (
        <LoadingState />
      ) : !lead ? (
        <ErrorState message={activeError || "Lead not found."} onRetry={reload} />
      ) : (
        <div className="space-y-6">
          {activeError && <ErrorState message={activeError} />}

          <section className="grid divide-y divide-[var(--nbos-border-subtle)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="p-4">
              <p className="text-[11px] uppercase text-[var(--nbos-ink-muted)]">Status</p>
              <div className="mt-1">
                <Badge tone={lead.status === "converted" ? "success" : "accent"}>
                  {lead.status}
                </Badge>
              </div>
            </div>
            <div className="p-4">
              <p className="text-[11px] uppercase text-[var(--nbos-ink-muted)]">Email</p>
              <p className="mt-1 text-xs">{lead.email || "—"}</p>
            </div>
            <div className="p-4">
              <p className="text-[11px] uppercase text-[var(--nbos-ink-muted)]">Owner</p>
              <p className="mt-1 text-xs">{lead.owner_name || "Unassigned"}</p>
            </div>
            <div className="p-4">
              <p className="text-[11px] uppercase text-[var(--nbos-ink-muted)]">
                ERP Customer Link
              </p>
              <p className="nbos-mono mt-1 text-xs">
                {lead.converted_erp_customer_id
                  ? lead.converted_erp_customer_id.slice(0, 8)
                  : "Not converted"}
              </p>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Shared Follow-up Tasks */}
            <section className="space-y-4 border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-5">
              <h2 className="text-sm font-semibold">
                Follow-up Tasks ({lead.tasks.length})
              </h2>
              {lead.tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between border border-[var(--nbos-border-subtle)] p-3 text-xs"
                >
                  <Link
                    href={`/app/tasks/${t.id}`}
                    className="font-medium hover:underline"
                  >
                    {t.title}
                  </Link>
                  <Badge tone={t.status === "completed" ? "success" : "accent"}>
                    {t.status}
                  </Badge>
                </div>
              ))}
              {canWrite && (
                <form
                  onSubmit={(e) => void addFollowUpTask(e)}
                  className="space-y-3 border-t border-[var(--nbos-border-subtle)] pt-3"
                >
                  <FormField label="Schedule Shared Follow-up Task" htmlFor="ft-title" required>
                    <Input
                      id="ft-title"
                      required
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      placeholder="Follow up on proposal"
                    />
                  </FormField>
                  <div className="grid grid-cols-2 gap-2">
                    <Select
                      aria-label="Priority"
                      value={taskPriority}
                      onChange={(e) => setTaskPriority(e.target.value)}
                    >
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                    </Select>
                    <Input
                      type="date"
                      value={taskDue}
                      onChange={(e) => setTaskDue(e.target.value)}
                    />
                  </div>
                  <Button type="submit" size="sm" loading={busy}>
                    Create task
                  </Button>
                </form>
              )}
            </section>

            {/* Customer Interactions */}
            <section className="space-y-4 border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5">
              <h2 className="text-sm font-semibold">
                Interaction History ({lead.interactions.length})
              </h2>
              <div className="divide-y divide-[var(--nbos-border-subtle)]">
                {lead.interactions.map((i) => (
                  <div key={i.id} className="space-y-1 py-2.5 text-xs">
                    <div className="flex justify-between">
                      <span className="font-medium">{i.subject}</span>
                      <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                        {new Date(i.occurred_at).toLocaleDateString()}
                      </span>
                    </div>
                    {i.body && (
                      <p className="text-[var(--nbos-ink-secondary)]">{i.body}</p>
                    )}
                  </div>
                ))}
              </div>
              {canWrite && (
                <form
                  onSubmit={(e) => void addInteraction(e)}
                  className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3"
                >
                  <Input
                    required
                    placeholder="Interaction subject (e.g. Discovery call)"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                  <Textarea
                    placeholder="Notes..."
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                  />
                  <Button type="submit" size="sm" variant="secondary" loading={busy}>
                    Log interaction
                  </Button>
                </form>
              )}
            </section>
          </div>
        </div>
      )}
    </AppShell>
  );
}
