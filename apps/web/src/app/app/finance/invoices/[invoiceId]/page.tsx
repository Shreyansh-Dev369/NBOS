"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, Download } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { API_BASE_URL, ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { FinanceInvoiceDetailRead } from "@/lib/types";

export default function InvoiceDetailPage() {
  const params = useParams<{ invoiceId: string }>();
  const invoiceId = params.invoiceId;
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;

  const { data: invoice, loading, error, reload } =
    useAsyncResource<FinanceInvoiceDetailRead | null>(
      () =>
        apiFetch<FinanceInvoiceDetailRead>(
          `/api/v1/organizations/${orgId}/finance/invoices/${invoiceId}`
        ),
      null,
      Boolean(orgId && invoiceId),
      [orgId, invoiceId]
    );

  const [amount, setAmount] = useState("");
  const [payDate, setPayDate] = useState(new Date().toISOString().slice(0, 10));
  const [method, setMethod] = useState("bank_transfer");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const canWrite = hasPermission("finance.write");
  const canApprove = hasPermission("finance.approve");

  const recordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/finance/invoices/${invoiceId}/payments`,
        {
          method: "POST",
          body: JSON.stringify({
            amount,
            payment_date: payDate,
            method,
            reference,
          }),
        }
      );
      setAmount("");
      setReference("");
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Payment failed."
      );
    } finally {
      setBusy(false);
    }
  };

  const voidInvoice = async () => {
    if (!orgId) return;
    setBusy(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/finance/invoices/${invoiceId}/void`,
        { method: "POST" }
      );
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Unable to void invoice."
      );
    } finally {
      setBusy(false);
    }
  };

  const activeError = mutationError ?? error;

  return (
    <AppShell
      title={invoice ? `Invoice ${invoice.invoice_number}` : "Invoice Detail"}
      subtitle={invoice ? `${invoice.customer_name} · Due ${invoice.due_date}` : ""}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/app/finance"
            className="inline-flex h-8 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-semibold text-[var(--nbos-ink-secondary)] hover:bg-[var(--nbos-surface-2)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Finance
          </Link>
          {orgId && invoice && (
            <a
              href={`${API_BASE_URL}/api/v1/organizations/${orgId}/finance/invoices/${invoice.id}/pdf`}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-semibold hover:bg-[var(--nbos-surface-2)]"
            >
              <Download className="h-3.5 w-3.5" />
              Download PDF
            </a>
          )}
          {canApprove &&
            invoice &&
            invoice.status !== "void" &&
            Number(invoice.amount_paid) === 0 && (
              <Button
                variant="danger"
                size="sm"
                loading={busy}
                onClick={() => void voidInvoice()}
              >
                Void
              </Button>
            )}
        </div>
      }
    >
      {loading ? (
        <LoadingState />
      ) : !invoice ? (
        <ErrorState message={activeError || "Invoice not found."} onRetry={reload} />
      ) : (
        <div className="space-y-6">
          {activeError && <ErrorState message={activeError} />}

          <MetricStrip
            columnsClass="sm:grid-cols-5"
            items={[
              {
                label: "Status",
                value: invoice.status.replace("_", " "),
                tone: invoice.status === "paid" ? "success" : "accent",
              },
              {
                label: "Subtotal",
                value: `${invoice.currency} ${invoice.subtotal_amount}`,
              },
              {
                label: "Total",
                value: `${invoice.currency} ${invoice.total_amount}`,
              },
              {
                label: "Paid",
                value: `${invoice.currency} ${invoice.amount_paid}`,
                tone: "success",
              },
              {
                label: "Balance Due",
                value: `${invoice.currency} ${invoice.balance_due}`,
                tone: Number(invoice.balance_due) > 0 ? "warning" : "success",
              },
            ]}
          />

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <PagePanel title="Line Items">
                <div className="divide-y divide-[var(--nbos-border-subtle)] text-xs">
                  {invoice.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between py-3"
                    >
                      <div>
                        <p className="font-semibold">{item.description}</p>
                        <p className="nbos-mono text-[var(--nbos-ink-muted)]">
                          {item.quantity} × {item.unit_price} (Tax{" "}
                          {item.tax_rate_percent}%)
                        </p>
                      </div>
                      <span className="nbos-mono font-bold">{item.line_total}</span>
                    </div>
                  ))}
                </div>
              </PagePanel>
            </div>

            <div className="lg:col-span-5">
              <PagePanel title={`Payments (${invoice.payments.length})`}>
                <div className="space-y-4">
                  {invoice.payments.length === 0 ? (
                    <p className="text-xs text-[var(--nbos-ink-muted)]">
                      No payments recorded yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {invoice.payments.map((p) => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/50 p-3 text-xs"
                        >
                          <div>
                            <p className="font-semibold capitalize">
                              {p.method.replace("_", " ")}
                            </p>
                            <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                              {p.payment_date}
                              {p.reference ? ` · ${p.reference}` : ""}
                            </p>
                          </div>
                          <Badge tone="success">
                            {invoice.currency} {p.amount}
                          </Badge>
                        </div>
                      ))}
                    </div>
                  )}

                  {canWrite &&
                    Number(invoice.balance_due) > 0 &&
                    invoice.status !== "void" &&
                    invoice.status !== "draft" && (
                      <form
                        onSubmit={(e) => void recordPayment(e)}
                        className="space-y-3 border-t border-[var(--nbos-border-subtle)] pt-4"
                      >
                        <FormField
                          label="Record Payment Amount"
                          htmlFor="pay-amt"
                          hint={`Max allowed: ${invoice.balance_due}`}
                          required
                        >
                          <Input
                            id="pay-amt"
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={amount}
                            onChange={(e) => setAmount(e.target.value)}
                          />
                        </FormField>
                        <div className="grid grid-cols-2 gap-2">
                          <Input
                            type="date"
                            value={payDate}
                            onChange={(e) => setPayDate(e.target.value)}
                            required
                          />
                          <Select
                            aria-label="Payment method"
                            value={method}
                            onChange={(e) => setMethod(e.target.value)}
                          >
                            <option value="bank_transfer">Bank transfer</option>
                            <option value="card">Card</option>
                            <option value="upi">UPI</option>
                            <option value="cash">Cash</option>
                          </Select>
                        </div>
                        <Input
                          placeholder="Reference (optional)"
                          value={reference}
                          onChange={(e) => setReference(e.target.value)}
                        />
                        <Button type="submit" size="sm" loading={busy}>
                          Record payment
                        </Button>
                      </form>
                    )}
                </div>
              </PagePanel>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
