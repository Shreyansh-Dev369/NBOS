"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import {
  Ban,
  CheckCircle2,
  Download,
  Edit3,
  Lock,
  Trash2,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import {
  apiFetch,
  ApiClientError,
  downloadAuthenticatedFile,
} from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  ERPCustomerRead,
  ERPProductRead,
  FinanceInvoiceDetailRead,
  PaginatedResponse,
} from "@/lib/types";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  Select,
  ValidationMessage,
} from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDecimalString,
  formatDisplayDate,
  formatDisplayDateTime,
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { InvoiceBuilderDialog } from "@/components/modules/finance-modals";

function generateIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `pay-${crypto.randomUUID()}`;
  }
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function InvoiceDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="finance"
      moduleName="Finance"
      permission="finance.read"
      loadingLabel="Loading invoice details..."
    >
      <InvoiceDetailInner />
    </ModuleAccessGuard>
  );
}

function InvoiceDetailInner() {
  const params = useParams<{ invoiceId: string }>();
  const router = useRouter();
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const invoiceId = params.invoiceId;

  const canWrite = hasPermission("finance.write");
  const canApprove = hasPermission("finance.approve");
  const canDelete = hasPermission("finance.delete");
  const canReadERP =
    isModuleEnabled("erp_core") && hasPermission("erp_core.read");

  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [issuing, setIssuing] = useState(false);
  const [editDraftOpen, setEditDraftOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Void dialog state
  const [voidDialogOpen, setVoidDialogOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voiding, setVoiding] = useState(false);

  // Payment recorder state (#pay-amt kept verbatim for E2E)
  const [payAmount, setPayAmount] = useState("");
  const [payDate, setPayDate] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [payMethod, setPayMethod] = useState("bank_transfer");
  const [payRef, setPayRef] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [payError, setPayError] = useState<string | null>(null);
  const [recordingPayment, setRecordingPayment] = useState(false);
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  const { data, loading, error, reload } = useAsyncResource<{
    invoice: FinanceInvoiceDetailRead | null;
    customers: ERPCustomerRead[];
    products: ERPProductRead[];
  }>(
    async () => {
      const [invoice, custRes, prodRes] = await Promise.all([
        apiFetch<FinanceInvoiceDetailRead>(
          `/api/v1/organizations/${orgId}/finance/invoices/${invoiceId}`
        ),
        canWrite && canReadERP
          ? apiFetch<PaginatedResponse<ERPCustomerRead>>(
              `/api/v1/organizations/${orgId}/erp/customers?limit=100`
            ).catch(() => ({ items: [], total: 0, limit: 100, offset: 0 }))
          : Promise.resolve({ items: [], total: 0, limit: 100, offset: 0 }),
        canWrite && canReadERP
          ? apiFetch<PaginatedResponse<ERPProductRead>>(
              `/api/v1/organizations/${orgId}/erp/products?limit=100`
            ).catch(() => ({ items: [], total: 0, limit: 100, offset: 0 }))
          : Promise.resolve({ items: [], total: 0, limit: 100, offset: 0 }),
      ]);
      return { invoice, customers: custRes.items, products: prodRes.items };
    },
    { invoice: null, customers: [], products: [] },
    Boolean(orgId && invoiceId),
    [orgId, invoiceId, canWrite, canReadERP]
  );

  const invoice = data.invoice;

  const handleDownloadPdf = async () => {
    if (!invoice) return;
    setDownloadingPdf(true);
    try {
      const filename = await downloadAuthenticatedFile(
        `/api/v1/organizations/${orgId}/finance/invoices/${invoice.id}/pdf`,
        `${invoice.invoice_number}.pdf`
      );
      toast.success("Invoice PDF downloaded", filename);
    } catch (err) {
      toast.error(
        "PDF download failed",
        err instanceof ApiClientError ? err.message : "Could not download PDF."
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleIssueDraft = async () => {
    if (!invoice) return;
    setIssuing(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/finance/invoices/${invoice.id}/issue`,
        { method: "POST" }
      );
      toast.success(
        "Invoice finalized & issued",
        `${invoice.invoice_number} is now open for payment collection.`
      );
      reload();
    } catch (err) {
      toast.error(
        "Could not issue invoice",
        err instanceof ApiClientError ? err.message : "Issue request failed."
      );
    } finally {
      setIssuing(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!invoice) return;
    setDeleting(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/finance/invoices/${invoice.id}`,
        { method: "DELETE" }
      );
      toast.success("Draft deleted", invoice.invoice_number);
      router.push("/app/finance");
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof ApiClientError ? err.message : "Could not delete draft."
      );
      setDeleteDialogOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  const handleVoidSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    setVoiding(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/finance/invoices/${invoice.id}/void`,
        {
          method: "POST",
          body: JSON.stringify({ reason: voidReason.trim() }),
        }
      );
      setVoidDialogOpen(false);
      toast.success("Invoice voided", invoice.invoice_number);
      reload();
    } catch (err) {
      toast.error(
        "Could not void invoice",
        err instanceof ApiClientError ? err.message : "Void request failed."
      );
    } finally {
      setVoiding(false);
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!invoice) return;
    setPayError(null);
    const cleanedAmt = payAmount.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(cleanedAmt) || cleanedAmt === "0" || cleanedAmt === "0.00") {
      setPayError("Enter a positive payment amount with up to 2 decimal places.");
      return;
    }

    setRecordingPayment(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/finance/invoices/${invoice.id}/payments`,
        {
          method: "POST",
          body: JSON.stringify({
            amount: cleanedAmt,
            payment_date: payDate,
            method: payMethod,
            reference: payRef.trim(),
            idempotency_key: idempotencyKeyRef.current,
            notes: payNotes.trim(),
          }),
        }
      );
      idempotencyKeyRef.current = generateIdempotencyKey();
      setPayAmount("");
      setPayRef("");
      setPayNotes("");
      toast.success("Payment recorded", "Invoice balance & cash ledger updated.");
      reload();
    } catch (err) {
      setPayError(
        err instanceof ApiClientError ? err.message : "Payment recording failed."
      );
    } finally {
      setRecordingPayment(false);
    }
  };

  if (loading && !invoice) {
    return (
      <AppShell title="Invoice Details">
        <LoadingState label="Loading invoice document..." />
      </AppShell>
    );
  }
  if (error || !invoice) {
    return (
      <AppShell title="Invoice Details">
        <ErrorState
          title="Invoice unavailable"
          message={error ?? "Invoice could not be found."}
          onRetry={reload}
        />
      </AppShell>
    );
  }

  const isDraft = invoice.status === "draft";
  const canRecordPayment =
    canWrite &&
    !isDraft &&
    invoice.status !== "void" &&
    invoice.status !== "paid" &&
    invoice.balance_due !== "0.00";

  return (
    <AppShell
      title={`Invoice ${invoice.invoice_number}`}
      subtitle={`Customer: ${invoice.customer_name} · Issued ${formatDisplayDate(
        invoice.issue_date
      )} · Due ${formatDisplayDate(invoice.due_date)} (${
        invoice.payment_terms ?? "Net 30"
      })`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={getStatusBadgeTone(invoice.status)}>
            {invoice.status.replace("_", " ")}
          </Badge>
          {invoice.is_overdue && <Badge tone="danger">Overdue</Badge>}
          {!isDraft && invoice.status !== "void" && (
            <Badge tone="neutral">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Finalized
            </Badge>
          )}
          <Button
            size="sm"
            variant="secondary"
            loading={downloadingPdf}
            onClick={() => void handleDownloadPdf()}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download PDF
          </Button>
          {canWrite && isDraft && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setEditDraftOpen(true)}
              >
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit draft
              </Button>
              <Button
                size="sm"
                loading={issuing}
                onClick={() => void handleIssueDraft()}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Issue invoice
              </Button>
            </>
          )}
          {canDelete && isDraft && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete draft
            </Button>
          )}
          {canApprove && !isDraft && invoice.status !== "void" && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => {
                setVoidReason("");
                setVoidDialogOpen(true);
              }}
            >
              <Ban className="h-3.5 w-3.5" aria-hidden="true" />
              Void invoice
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">

      {invoice.status === "void" && (
        <div
          role="status"
          className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-danger-border)] bg-[var(--nbos-danger-tint)] p-4 text-xs"
        >
          <p className="font-bold text-[var(--nbos-danger)]">
            Invoice Voided {invoice.voided_at ? `on ${formatDisplayDateTime(invoice.voided_at)}` : ""}
          </p>
          <p className="mt-0.5 text-[var(--nbos-ink-primary)]">
            {invoice.void_reason || "Voided by finance approver. Historical line items remain locked for auditability."}
          </p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <PagePanel title="Line Items & Totals" className="lg:col-span-2">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--nbos-border-subtle)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                <tr>
                  <th className="py-2 pr-3 font-semibold">Description</th>
                  <th className="py-2 px-3 text-right font-semibold">Qty</th>
                  <th className="py-2 px-3 text-right font-semibold">Unit Price</th>
                  <th className="py-2 px-3 text-right font-semibold">Tax %</th>
                  <th className="py-2 pl-3 text-right font-semibold">Line Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                {invoice.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-3 font-medium text-[var(--nbos-ink-primary)]">
                      {item.description}
                    </td>
                    <td className="nbos-mono py-2.5 px-3 text-right">
                      {formatDecimalString(item.quantity, 2)}
                    </td>
                    <td className="nbos-mono py-2.5 px-3 text-right">
                      {formatMoney(item.unit_price, invoice.currency)}
                    </td>
                    <td className="nbos-mono py-2.5 px-3 text-right">
                      {item.tax_rate_percent}%
                    </td>
                    <td className="nbos-mono py-2.5 pl-3 text-right font-semibold">
                      {formatMoney(item.line_total, invoice.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-5 flex flex-col items-end border-t border-[var(--nbos-border-subtle)] pt-4 text-xs">
            <dl className="w-full max-w-xs space-y-1.5">
              <div className="flex justify-between">
                <dt className="text-[var(--nbos-ink-muted)]">Subtotal</dt>
                <dd className="nbos-mono">{formatMoney(invoice.subtotal_amount, invoice.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--nbos-ink-muted)]">Discount</dt>
                <dd className="nbos-mono">-{formatMoney(invoice.discount_amount, invoice.currency)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[var(--nbos-ink-muted)]">Tax</dt>
                <dd className="nbos-mono">{formatMoney(invoice.tax_amount, invoice.currency)}</dd>
              </div>
              <div className="flex justify-between border-t border-[var(--nbos-border-subtle)] pt-1.5 text-sm font-bold text-[var(--nbos-ink-primary)]">
                <dt>Total Invoiced</dt>
                <dd className="nbos-mono">{formatMoney(invoice.total_amount, invoice.currency)}</dd>
              </div>
              <div className="flex justify-between text-[var(--nbos-success)]">
                <dt>Amount Paid</dt>
                <dd className="nbos-mono">{formatMoney(invoice.amount_paid, invoice.currency)}</dd>
              </div>
              <div className="flex justify-between border-t border-[var(--nbos-border-subtle)] pt-1.5 text-sm font-bold text-[var(--nbos-ink-primary)]">
                <dt>Remaining Balance Due</dt>
                <dd className="nbos-mono">{formatMoney(invoice.balance_due, invoice.currency)}</dd>
              </div>
            </dl>
          </div>
        </PagePanel>

        <div className="space-y-6">
          <PagePanel title="Customer & Origin">
            <dl className="space-y-3 text-xs">
              <div>
                <dt className="text-[var(--nbos-ink-muted)]">Customer Account</dt>
                <dd className="mt-0.5 font-semibold">
                  {canReadERP ? (
                    <Link
                      href={`/app/erp/customers/${invoice.customer_id}`}
                      className="text-[var(--nbos-accent)] hover:underline"
                    >
                      {invoice.customer_name}
                    </Link>
                  ) : (
                    invoice.customer_name
                  )}
                </dd>
              </div>
              {invoice.erp_sale_id && canReadERP && (
                <div>
                  <dt className="text-[var(--nbos-ink-muted)]">Source ERP Sale</dt>
                  <dd className="mt-0.5 font-medium">
                    <Link
                      href={`/app/erp/sales/${invoice.erp_sale_id}`}
                      className="text-[var(--nbos-accent)] hover:underline"
                    >
                      View Originating Sale Order
                    </Link>
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[var(--nbos-ink-muted)]">Finalized / Sent</dt>
                <dd className="nbos-mono mt-0.5">
                  {formatDisplayDateTime(invoice.sent_at)}
                </dd>
              </div>
            </dl>
            {invoice.notes && (
              <div className="mt-4 border-t border-[var(--nbos-border-subtle)] pt-3">
                <p className="text-xs font-semibold text-[var(--nbos-ink-muted)]">
                  Notes
                </p>
                <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--nbos-ink-secondary)]">
                  {invoice.notes}
                </p>
              </div>
            )}
          </PagePanel>

          {canRecordPayment && (
            <PagePanel
              title="Record Payment"
              subtitle="Records settlement against remaining balance with idempotency protection (not an external gateway charge)."
            >
              <form onSubmit={handleRecordPayment} className="space-y-3">
                <FormField
                  label={`Payment amount (${invoice.currency})`}
                  htmlFor="pay-amt"
                  required
                >
                  <Input
                    id="pay-amt"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder={invoice.balance_due}
                    required
                  />
                </FormField>
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Payment date" htmlFor="pay-date" required>
                    <Input
                      id="pay-date"
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      required
                    />
                  </FormField>
                  <FormField label="Method" htmlFor="pay-method">
                    <Select
                      id="pay-method"
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value)}
                    >
                      <option value="bank_transfer">Bank transfer</option>
                      <option value="card">Card (manual record)</option>
                      <option value="cash">Cash</option>
                      <option value="upi">UPI (manual record)</option>
                      <option value="other">Other</option>
                    </Select>
                  </FormField>
                </div>
                <FormField label="Reference #" htmlFor="pay-ref">
                  <Input
                    id="pay-ref"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="WIRE-9012"
                  />
                </FormField>
                <FormField label="Notes" htmlFor="pay-notes">
                  <Input
                    id="pay-notes"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                  />
                </FormField>
                <ValidationMessage message={payError ?? undefined} />
                <Button
                  type="submit"
                  className="w-full"
                  loading={recordingPayment}
                >
                  Record payment
                </Button>
              </form>
            </PagePanel>
          )}
        </div>
      </div>

      <PagePanel
        title="Applied Payments"
        subtitle="Chronological settlements recorded against this invoice"
      >
        {invoice.payments.length === 0 ? (
          <p className="text-xs text-[var(--nbos-ink-muted)]">
            No payments have been applied to this invoice yet.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {invoice.payments.map((p) => (
              <li
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
              >
                <div>
                  <p className="font-semibold text-[var(--nbos-ink-primary)] capitalize">
                    {p.method.replace("_", " ")}
                    {p.reference ? ` · Ref ${p.reference}` : ""}
                  </p>
                  <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                    Paid {formatDisplayDate(p.payment_date)}
                    {p.notes ? ` · ${p.notes}` : ""}
                  </p>
                </div>
                <span className="nbos-mono font-bold text-[var(--nbos-success)]">
                  {formatMoney(p.amount, invoice.currency)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </PagePanel>

      {editDraftOpen && isDraft && (
        <InvoiceBuilderDialog
          open={editDraftOpen}
          orgId={orgId}
          customers={data.customers}
          products={data.products}
          defaultCurrency={invoice.currency}
          existingDraft={invoice}
          onClose={() => setEditDraftOpen(false)}
          onSaved={() => reload()}
        />
      )}

      <Dialog
        open={voidDialogOpen}
        onClose={() => setVoidDialogOpen(false)}
        title={`Void ${invoice.invoice_number}`}
        description="Voiding marks the invoice cancelled without erasing audit history."
      >
        <form onSubmit={handleVoidSubmit} className="space-y-4">
          <FormField label="Reason for voiding" htmlFor="inv-void-reason" required>
            <Input
              id="inv-void-reason"
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Issued to wrong customer, pricing corrected on replacement invoice..."
              required
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setVoidDialogOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={voiding}>
              Confirm Void Invoice
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmationDialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirm={handleDeleteDraft}
        loading={deleting}
        tone="danger"
        title="Delete Draft Invoice"
        description={`Delete draft invoice "${invoice.invoice_number}"?`}
        confirmLabel="Delete draft"
      />
      </div>
    </AppShell>
  );
}
