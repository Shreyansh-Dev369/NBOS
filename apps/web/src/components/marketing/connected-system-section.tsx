"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight, CheckCircle2 } from "lucide-react";

interface WorkflowStage {
  step: string;
  node: string;
  moduleSlug: string;
  headline: string;
  explanation: string;
  backendProof: string;
  outputRecord: string;
}

const CONNECTED_WORKFLOW_STAGES: readonly WorkflowStage[] = [
  {
    step: "01",
    node: "CRM Lead",
    moduleSlug: "crm",
    headline: "Lead captured inside qualification pipeline",
    explanation:
      "Commercial teams log inbound prospects cleanly with source context and discovery summaries in CRM.",
    backendProof: "Scoped via TenantScopedRepository to active organization UUID.",
    outputRecord: "CRMLead -> Prospect Active",
  },
  {
    step: "02",
    node: "ERP Customer",
    moduleSlug: "erp-core",
    headline: "Idempotent conversion into canonical ERP record",
    explanation:
      "Converting a qualified lead atomically provisions a single ERPCustomer, CRMCompany, and primary CRMContact.",
    backendProof: "Transactional FastAPI endpoint prevents duplicate company or billing profiles.",
    outputRecord: "ERPCustomer #C-104 Created",
  },
  {
    step: "03",
    node: "CRM Deal",
    moduleSlug: "crm",
    headline: "Deal progresses through server-verified stages",
    explanation:
      "Sales opportunities track stage values and outcomes while linking directly to the verified ERP Customer.",
    backendProof: "Stage movement validates organization permissions and writes audit events.",
    outputRecord: "CRMDeal -> Closed Won",
  },
  {
    step: "04",
    node: "Project Workspace",
    moduleSlug: "projects",
    headline: "Delivery project aligns client and team milestones",
    explanation:
      "Project owners configure milestones, associate the ERP customer, and assign contributor vs viewer roles.",
    backendProof: "Object-level project membership governs visibility before task access.",
    outputRecord: "Project + Milestones Active",
  },
  {
    step: "05",
    node: "Shared Tasks",
    moduleSlug: "tasks",
    headline: "Execution tasks carry owner & dependency checks",
    explanation:
      "Teams execute work across List or Kanban boards while dependency rules reject cyclic blockers.",
    backendProof: "Derived project completion recalculates from actual task completion status.",
    outputRecord: "DAG Verified · Completed",
  },
  {
    step: "06",
    node: "Finance Invoice",
    moduleSlug: "finance",
    headline: "Multi-line invoice issued & payment recorded",
    explanation:
      "Finance issues SKU/service line items tied to the ERP customer, records partial payments, and exports CSV/PDF.",
    backendProof: "Tax, subtotals, and remaining balance calculate strictly on the backend.",
    outputRecord: "INV-0018 -> Settled",
  },
  {
    step: "07",
    node: "NBOS Intelligence",
    moduleSlug: "ai-intelligence",
    headline: "Workspace metrics & permission-scoped AI brief",
    explanation:
      "Executives inspect real ledger totals on Overview and query indexed company records with human-approved AI.",
    backendProof: "RAG queries enforce collection/tenant ACLs; AI proposals require ai.approve.",
    outputRecord: "Grounded Summary + Proposal",
  },
];

export function ConnectedSystemSection() {
  const [activeIndex, setActiveIndex] = useState(0);
  const current =
    CONNECTED_WORKFLOW_STAGES[activeIndex] ?? CONNECTED_WORKFLOW_STAGES[0];
  if (!current) return null;

  return (
    <section
      id="connected-system"
      aria-labelledby="connected-heading"
      className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-16 sm:py-24"
    >
      <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
        <div className="max-w-3xl">
          <p className="nbos-label text-[var(--nbos-accent)]">Connected Ecosystem</p>
          <h2 id="connected-heading" className="nbos-display-lg mt-3">
            One commercial thread from first inquiry to settled ledger.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-[var(--nbos-ink-secondary)]">
            Inspect how business data travels across NBOS modules without re-entry. Transitions are
            deliberately user-initiated and audit-logged—never hidden black-box automations.
          </p>
        </div>

        {/* Connected node diagram ribbon */}
        <div
          role="tablist"
          aria-label="Connected business workflow stages"
          className="mt-10 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7"
        >
          {CONNECTED_WORKFLOW_STAGES.map((stage, idx) => {
            const isSelected = idx === activeIndex;
            const isCompleted = idx < activeIndex;
            return (
              <button
                key={stage.step}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveIndex(idx)}
                className={`group flex flex-col justify-between rounded-[var(--nbos-radius-md)] border p-3.5 text-left transition-all ${
                  isSelected
                    ? "border-[var(--nbos-accent)] bg-[var(--nbos-ink-primary)] text-[var(--nbos-surface-1)] shadow-[var(--nbos-shadow-card)]"
                    : isCompleted
                      ? "border-[var(--nbos-border-strong)] bg-[var(--nbos-tint-ice)] text-[var(--nbos-ink-primary)]"
                      : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] hover:border-[var(--nbos-border-strong)]"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`nbos-mono text-[10px] font-bold ${
                      isSelected ? "text-[var(--nbos-accent-muted)]" : "text-[var(--nbos-ink-muted)]"
                    }`}
                  >
                    {stage.step}
                  </span>
                  {isCompleted && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--nbos-accent)]" aria-hidden="true" />
                  )}
                </div>
                <p className="mt-3 text-xs font-bold leading-snug">{stage.node}</p>
              </button>
            );
          })}
        </div>

        {/* Selected stage architectural inspector card */}
        <div className="mt-6 grid grid-cols-1 gap-6 rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 shadow-[var(--nbos-shadow-card)] sm:p-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="flex items-center gap-2">
              <span className="nbos-mono rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-accent-tint)] px-2 py-0.5 text-[11px] font-bold text-[var(--nbos-accent)]">
                STAGE {current.step} OF 07
              </span>
              <span className="nbos-label text-[var(--nbos-ink-muted)]">{current.node}</span>
            </div>

            <h3 className="mt-3 text-xl font-bold tracking-tight text-[var(--nbos-ink-primary)] sm:text-2xl">
              {current.headline}
            </h3>
            <p className="mt-3 text-sm leading-relaxed text-[var(--nbos-ink-secondary)] sm:text-[15px]">
              {current.explanation}
            </p>

            <div className="mt-6 flex flex-wrap items-center gap-4">
              <Link
                href={`/modules/${current.moduleSlug}`}
                className="inline-flex items-center gap-1.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-4 py-2 text-xs font-bold text-[var(--nbos-surface-1)] transition-colors hover:bg-[var(--nbos-accent)]"
              >
                <span>Inspect {current.node} module</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>

              {activeIndex < CONNECTED_WORKFLOW_STAGES.length - 1 && (
                <button
                  type="button"
                  onClick={() => setActiveIndex((prev) => prev + 1)}
                  className="text-xs font-bold text-[var(--nbos-accent)] hover:underline"
                >
                  Next stage →
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] p-5 lg:col-span-5">
            <div>
              <p className="nbos-label text-[10px] text-[var(--nbos-ink-muted)]">
                Verified Backend Behavior
              </p>
              <p className="mt-2 text-xs leading-relaxed text-[var(--nbos-ink-primary)]">
                {current.backendProof}
              </p>
            </div>
            <div className="mt-5 border-t border-[var(--nbos-divider)] pt-4">
              <p className="nbos-label text-[10px] text-[var(--nbos-ink-muted)]">
                Resulting Workspace State
              </p>
              <p className="nbos-mono mt-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-3 py-2 text-xs font-semibold text-[var(--nbos-accent)]">
                {current.outputRecord}
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
