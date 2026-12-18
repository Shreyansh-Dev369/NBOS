"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { CheckCircle2, Edit3, PackageCheck, Receipt, XCircle } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  ERPSaleRead,
  FinanceInvoiceRead,
  OrganizationRead,
} from "@/lib/types";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Textarea, ValidationMessage } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDecimalString,
  formatDisplayDate,
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";

export default function SaleDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="erp_core"
      moduleName="ERP Core"
      permission="erp_core.read"
      loadingLabel="Loading sale record..."
    >
      <SaleDetailInner />
    </ModuleAccessGuard>
  );
}

function SaleDetailInner() {
  const params = useParams<{ saleId: string }>();
  const router = useRouter();
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const saleId = params.saleId;

  const canWrite = hasPermission("erp_core.write");
  const canCreateInvoice =
    isModuleEnabled("finance") && hasPermission("finance.write");

  const [busyAction, setBusyAction] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [notesError, setNotesError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<{
    org: OrganizationRead | null;
    sale: ERPSaleRead | null;
  }>(
    async () => {
      const [org, sale] = await Promise.all([
        apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`).catch(
          () => null
        ),
        apiFetch<ERPSaleRead>(
          `/api/v1/organizations/${orgId}/erp/sales/${saleId}`
        ),
      ]);
      return { org, sale };
    },
    { org: null, sale: null },
    Boolean(orgId && saleId),
    [orgId, saleId]
  );

  const sale = data.sale;
  const currency = data.org?.currency ?? "USD";

  const updateStatus = async (
    nextStatus: "confirmed" | "fulfilled" | "cancelled"
  ) => {
    if (!sale) return;
    setBusyAction(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/erp/sales/${sale.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      toast.success("Sale status updated", `${sale.reference_number} -> ${nextStatus}`);
      reload();
    } catch (err) {
      toast.error(
        "Status transition blocked",
        err instanceof ApiClientError ? err.message : "Could not update sale."
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerateInvoice = async () => {
    if (!sale) return;
    setBusyAction(true);
    try {
      const inv = await apiFetch<FinanceInvoiceRead>(
        `/api/v1/organizations/${orgId}/erp/sales/${sale.id}/create-invoice`,
        { method: "POST" }
      );
      toast.success(
        "Invoice generated",
        `${inv.invoice_number} issued from ${sale.reference_number}.`
      );
      router.push(`/app/finance/invoices/${inv.id}`);
    } catch (err) {
      toast.error(
        "Invoice creation failed",
        err instanceof ApiClientError ? err.message : "Could not generate invoice."
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveNotes = async (e: FormEvent) => {
    e.preventDefault();
    if (!sale) return;
    setNotesError(null);
    setBusyAction(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/erp/sales/${sale.id}`, {
        method: "PATCH",
        body: JSON.stringify({ notes: notesDraft.trim() }),
      });
      setNotesOpen(false);
      toast.success("Notes updated", sale.reference_number);
      reload();
    } catch (err) {
      setNotesError(
        err instanceof ApiClientError ? err.message : "Could not save notes."
      );
    } finally {
      setBusyAction(false);
    }
  };

  if (loading && !sale) {
    return (
      <AppShell title="Sale Record">
        <LoadingState label="Loading sale order..." />
      </AppShell>
    );
  }
  if (error || !sale) {
    return (
      <AppShell title="Sale Record">
        <ErrorState
          title="Sale order unavailable"
          message={error ?? "Sale order could not be loaded."}
          onRetry={reload}
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      title={`Sale ${sale.reference_number}`}
      subtitle={`Customer: ${sale.customer_name} · Sale Date: ${formatDisplayDate(
        sale.sale_date
      )}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={getStatusBadgeTone(sale.status)}>{sale.status}</Badge>
          <Badge tone={getStatusBadgeTone(sale.financial_status)}>
            {sale.financial_status}
          </Badge>
          {canWrite && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  setNotesDraft(sale.notes);
                  setNotesError(null);
                  setNotesOpen(true);
                }}
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit notes
              </Button>
              {sale.status === "draft" && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyAction}
                  onClick={() => void updateStatus("confirmed")}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Confirm order
                </Button>
              )}
              {sale.status === "confirmed" && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={busyAction}
                  onClick={() => void updateStatus("fulfilled")}
                >
                  <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark fulfilled
                </Button>
              )}
              {(sale.status === "draft" || sale.status === "confirmed") && (
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busyAction}
                  onClick={() => void updateStatus("cancelled")}
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Cancel
                </Button>
              )}
            </>
          )}
          {canCreateInvoice &&
            sale.status !== "cancelled" &&
            sale.financial_status === "unbilled" && (
              <Button
                size="sm"
                loading={busyAction}
                onClick={() => void handleGenerateInvoice()}
              >
                <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                Generate invoice
              </Button>
            )}
        </div>
      }
    >
      <div className="space-y-6">

      <PagePanel title="Order Breakdown">
        <dl className="grid gap-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-[var(--nbos-ink-muted)]">Customer Account</dt>
            <dd className="mt-0.5 font-semibold">
              <Link
                href={`/app/erp/customers/${sale.customer_id}`}
                className="text-[var(--nbos-accent)] hover:underline"
              >
                {sale.customer_name}
              </Link>
            </dd>
          </div>
          <div>
            <dt className="text-[var(--nbos-ink-muted)]">Catalog Item</dt>
            <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
              {sale.product_id ? (
                <Link
                  href={`/app/erp/products/${sale.product_id}`}
                  className="text-[var(--nbos-accent)] hover:underline"
                >
                  {sale.product_name ?? "View product"}
                </Link>
              ) : (
                "Custom service / manual item"
              )}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--nbos-ink-muted)]">Quantity × Unit Price</dt>
            <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
              {formatDecimalString(sale.quantity, 2)} ×{" "}
              {formatMoney(sale.unit_price, currency)}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--nbos-ink-muted)]">Authoritative Total</dt>
            <dd className="nbos-mono mt-0.5 text-sm font-bold text-[var(--nbos-ink-primary)]">
              {formatMoney(sale.total_amount, currency)}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--nbos-ink-muted)]">Operational Status</dt>
            <dd className="mt-0.5 capitalize font-medium text-[var(--nbos-ink-primary)]">
              {sale.status}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--nbos-ink-muted)]">Billing Status</dt>
            <dd className="mt-0.5 capitalize font-medium text-[var(--nbos-ink-primary)]">
              {sale.financial_status}
            </dd>
          </div>
        </dl>

        {sale.notes && (
          <div className="mt-5 border-t border-[var(--nbos-border-subtle)] pt-4">
            <p className="text-xs font-semibold text-[var(--nbos-ink-muted)]">
              Order Notes
            </p>
            <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--nbos-ink-secondary)]">
              {sale.notes}
            </p>
          </div>
        )}
      </PagePanel>

      {isModuleEnabled("projects") && hasPermission("projects.read") && (
        <PagePanel
          title={`Linked Delivery Projects (${sale.linked_projects?.length ?? 0})`}
          subtitle="Project execution remains tracked independently from sales fulfillment status"
          action={
            <Link
              href="/app/projects"
              className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
            >
              Open Projects →
            </Link>
          }
        >
          {!sale.linked_projects || sale.linked_projects.length === 0 ? (
            <p className="text-xs text-[var(--nbos-ink-muted)]">
              No projects linked to this sales record yet. Associate this sale inside any project workspace.
            </p>
          ) : (
            <ul className="space-y-2">
              {sale.linked_projects.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/app/projects/${p.id}`}
                      className="block truncate font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                    >
                      {p.code} — {p.name}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                      {p.progress_percent}% complete · {p.priority} priority
                      {p.target_end_date ? ` · Target ${formatDisplayDate(p.target_end_date)}` : ""}
                    </p>
                  </div>
                  <Badge tone={getStatusBadgeTone(p.status)}>
                    {p.status.replace(/_/g, " ")}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </PagePanel>
      )}

      <Dialog
        open={notesOpen}
        onClose={() => setNotesOpen(false)}
        title="Edit Sale Notes"
      >
        <form onSubmit={handleSaveNotes} className="space-y-4">
          <FormField label="Order notes" htmlFor="esale-notes">
            <Textarea
              id="esale-notes"
              rows={3}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
            />
          </FormField>
          <ValidationMessage message={notesError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setNotesOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={busyAction}>
              Save notes
            </Button>
          </div>
        </form>
      </Dialog>
      </div>
    </AppShell>
  );
}
