"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { CRMDealDetailRead, CRMPipelineRead } from "@/lib/types";

interface DealBundle {
  deal: CRMDealDetailRead | null;
  pipeline: CRMPipelineRead | null;
}

export default function DealDetailPage() {
  const params = useParams<{ dealId: string }>();
  const dealId = params.dealId;
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;

  const { data, loading, error, reload } = useAsyncResource<DealBundle>(
    async () => {
      const [deal, pipeline] = await Promise.all([
        apiFetch<CRMDealDetailRead>(
          `/api/v1/organizations/${orgId}/crm/deals/${dealId}`
        ),
        apiFetch<CRMPipelineRead>(`/api/v1/organizations/${orgId}/crm/pipeline`),
      ]);
      return { deal, pipeline };
    },
    { deal: null, pipeline: null },
    Boolean(orgId && dealId),
    [orgId, dealId]
  );

  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const canWrite = hasPermission("crm.write");

  const changeStage = async (stageId: string) => {
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals/${dealId}`, {
        method: "PATCH",
        body: JSON.stringify({ stage_id: stageId }),
      });
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to update stage."
      );
    } finally {
      setBusy(false);
    }
  };

  const addInteraction = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setBusy(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/deals/${dealId}/interactions`,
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
        err instanceof ApiClientError ? err.message : "Failed to log interaction."
      );
    } finally {
      setBusy(false);
    }
  };

  const addTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setBusy(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals/${dealId}/tasks`, {
        method: "POST",
        body: JSON.stringify({ title: taskTitle, priority: "medium" }),
      });
      setTaskTitle("");
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to create task."
      );
    } finally {
      setBusy(false);
    }
  };

  const deal = data.deal;
  const activeError = mutationError ?? error;

  return (
    <AppShell
      title={deal ? deal.title : "Deal Detail"}
      subtitle={deal ? `${deal.currency} ${deal.value_amount} · ${deal.stage_name}` : ""}
      actions={
        <Link
          href="/app/crm"
          className="inline-flex h-8 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-semibold text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          CRM Pipeline
        </Link>
      }
    >
      {loading ? (
        <LoadingState />
      ) : !deal ? (
        <ErrorState message={activeError || "Deal not found."} onRetry={reload} />
      ) : (
        <div className="space-y-6">
          {activeError && <ErrorState message={activeError} />}

          <section className="grid items-center gap-4 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-5 shadow-[var(--nbos-shadow-card)] sm:grid-cols-4">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Value
              </p>
              <p className="nbos-mono mt-1 text-lg font-bold">
                {deal.currency} {deal.value_amount}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Outcome
              </p>
              <div className="mt-1">
                <Badge
                  tone={
                    deal.status === "won"
                      ? "success"
                      : deal.status === "lost"
                        ? "danger"
                        : "accent"
                  }
                >
                  {deal.status}
                </Badge>
              </div>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                Account
              </p>
              <p className="mt-1 text-xs font-medium">
                {deal.company_name || deal.contact_name || "Direct"}
              </p>
            </div>
            <div>
              {canWrite && data.pipeline && (
                <FormField label="Pipeline Stage" htmlFor="deal-stage">
                  <Select
                    id="deal-stage"
                    value={deal.stage_id}
                    disabled={busy}
                    onChange={(e) => void changeStage(e.target.value)}
                  >
                    {data.pipeline.stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              )}
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <PagePanel title={`Deal Follow-up Tasks (${deal.tasks.length})`}>
              <div className="space-y-3">
                {deal.tasks.map((t) => (
                  <div
                    key={t.id}
                    className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/50 p-3 text-xs"
                  >
                    <Link
                      href={`/app/tasks/${t.id}`}
                      className="font-semibold hover:text-[var(--nbos-accent)] hover:underline"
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
                    onSubmit={(e) => void addTask(e)}
                    className="flex gap-2 border-t border-[var(--nbos-border-subtle)] pt-4"
                  >
                    <Input
                      required
                      placeholder="Add deal follow-up task..."
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                    />
                    <Button type="submit" size="sm" loading={busy}>
                      Add task
                    </Button>
                  </form>
                )}
              </div>
            </PagePanel>

            <PagePanel title={`Sales Activity (${deal.interactions.length})`}>
              <div className="space-y-4">
                <div className="divide-y divide-[var(--nbos-border-subtle)]">
                  {deal.interactions.map((i) => (
                    <div key={i.id} className="space-y-1 py-2.5 text-xs">
                      <p className="font-semibold">{i.subject}</p>
                      {i.body && (
                        <p className="text-[var(--nbos-ink-secondary)]">
                          {i.body}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
                {canWrite && (
                  <form
                    onSubmit={(e) => void addInteraction(e)}
                    className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-4"
                  >
                    <Input
                      required
                      placeholder="Activity subject"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                    />
                    <Textarea
                      placeholder="Call or meeting notes..."
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                    />
                    <Button
                      type="submit"
                      size="sm"
                      variant="secondary"
                      loading={busy}
                    >
                      Log activity
                    </Button>
                  </form>
                )}
              </div>
            </PagePanel>
          </div>
        </div>
      )}
    </AppShell>
  );
}
