"use client";

import { useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { ModuleAccessGuard } from "@/components/modules/module-shared";
import { AISubNav } from "@/components/ai/ai-subnav";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { AIActionProposalRead } from "@/lib/types";

function actionStatusTone(
  status: string
): "success" | "warning" | "danger" | "neutral" {
  switch (status) {
    case "approved_executed":
      return "success";
    case "pending":
      return "warning";
    case "rejected":
    case "failed":
    case "expired":
      return "danger";
    default:
      return "neutral";
  }
}

export default function AIActionsPage() {
  return (
    <ModuleAccessGuard
      moduleCode="ai_assistant"
      moduleName="AI Action Approvals"
      permission="ai.use"
      loadingLabel="Loading AI action approval queue..."
    >
      <AIActionsInner />
    </ModuleAccessGuard>
  );
}

function AIActionsInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canApprove = hasPermission("ai.approve");

  const [statusFilter, setStatusFilter] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data: proposals, loading, error, reload } = useAsyncResource<
    AIActionProposalRead[]
  >(
    () => {
      const qs = statusFilter
        ? `?status=${encodeURIComponent(statusFilter)}`
        : "";
      return apiFetch<AIActionProposalRead[]>(
        `/api/v1/organizations/${orgId}/ai/actions${qs}`
      );
    },
    [],
    Boolean(orgId),
    [orgId, statusFilter]
  );

  const handleDecision = async (
    proposalId: string,
    decision: "approve" | "reject"
  ) => {
    if (!orgId) return;
    setBusyId(proposalId);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/ai/actions/${proposalId}/${decision}`,
        {
          method: "POST",
          body:
            decision === "reject"
              ? JSON.stringify({
                  reason: rejectReason.trim() || "Rejected by reviewer",
                })
              : undefined,
        }
      );
      setRejectReason("");
      await reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Action decision failed."
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <AppShell
      title="AI Action Approvals"
      subtitle="Human-in-the-loop governance for AI-proposed business mutations. Actions remain unexecuted until explicitly approved."
    >
      <AISubNav />

      {(error || mutationError) && (
        <div className="mb-4">
          <ErrorState
            title="Approval queue notice"
            message={mutationError ?? error ?? "Unexpected error"}
            onRetry={reload}
          />
        </div>
      )}

      <div className="mb-4 flex flex-col gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="w-full sm:w-56">
          <FormField label="Status Filter" htmlFor="act-status">
            <Select
              id="act-status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All proposals</option>
              <option value="pending">Pending approval</option>
              <option value="approved_executed">Approved & executed</option>
              <option value="rejected">Rejected</option>
              <option value="expired">Expired</option>
              <option value="failed">Failed</option>
            </Select>
          </FormField>
        </div>
        {canApprove && (
          <div className="w-full sm:w-72">
            <FormField label="Optional Rejection Note" htmlFor="act-rej-note">
              <Input
                id="act-rej-note"
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason if rejecting a pending action"
              />
            </FormField>
          </div>
        )}
      </div>

      {loading && proposals.length === 0 ? (
        <LoadingState label="Loading approval queue..." />
      ) : proposals.length === 0 ? (
        <EmptyState
          title="No AI action proposals recorded yet"
          description="When the AI Assistant stages a task, CRM follow-up, or draft invoice, it will appear here for review."
        />
      ) : (
        <div className="space-y-3">
          {proposals.map((prop) => (
            <div
              key={prop.id}
              className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-5 shadow-[var(--nbos-shadow-card)]"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold">
                      {prop.preview_summary}
                    </span>
                    <Badge tone={actionStatusTone(prop.status)}>
                      {prop.status}
                    </Badge>
                    <Badge tone="neutral">{prop.action_type}</Badge>
                    {prop.risk_level && (
                      <Badge
                        tone={
                          prop.risk_level === "sensitive_write"
                            ? "danger"
                            : "warning"
                        }
                      >
                        {prop.risk_level.replace(/_/g, " ")}
                      </Badge>
                    )}
                  </div>
                  <p className="nbos-mono mt-1 text-[11px] text-[var(--nbos-ink-muted)]">
                    Requires: {prop.required_permission}
                    {prop.target_entity_type ? ` · Target: ${prop.target_entity_type}` : ""}
                    {" · "}Expires: {new Date(prop.expires_at).toLocaleString()}
                  </p>
                  {prop.reason && (
                    <p className="mt-1 text-xs text-[var(--nbos-ink-secondary)]">
                      Reason: {prop.reason}
                    </p>
                  )}
                </div>

                {prop.status === "pending" && canApprove && (
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      loading={busyId === prop.id}
                      onClick={() => void handleDecision(prop.id, "approve")}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve & execute
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={busyId === prop.id}
                      onClick={() => void handleDecision(prop.id, "reject")}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Reject
                    </Button>
                  </div>
                )}
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                    Payload Bound Arguments
                  </p>
                  <pre className="nbos-mono overflow-x-auto rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-3 text-[11px]">
                    {JSON.stringify(prop.arguments_json, null, 2)}
                  </pre>
                </div>
                <div>
                  <p className="mb-1 text-[11px] font-semibold uppercase text-[var(--nbos-ink-muted)]">
                    Execution Outcome / Diagnostics
                  </p>
                  <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-3 text-xs">
                    {Object.keys(prop.execution_result_json).length > 0 ? (
                      <pre className="nbos-mono overflow-x-auto text-[11px]">
                        {JSON.stringify(prop.execution_result_json, null, 2)}
                      </pre>
                    ) : prop.error_message ? (
                      <p className="text-[var(--nbos-danger)]">
                        {prop.error_message}
                      </p>
                    ) : (
                      <p className="text-[var(--nbos-ink-muted)]">
                        Awaiting reviewer decision (nothing executed yet).
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </AppShell>
  );
}
