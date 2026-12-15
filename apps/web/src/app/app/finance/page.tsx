"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Download, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { API_BASE_URL, ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  ERPCustomerRead,
  ERPProductRead,
  ERPVendorRead,
  FinanceCategoryRead,
  FinanceInvoiceRead,
  FinanceSummaryRead,
  FinanceTransactionRead,
  PaginatedResponse,
} from "@/lib/types";

interface FinanceBundle {
  summary: FinanceSummaryRead;
  categories: FinanceCategoryRead[];
  transactions: FinanceTransactionRead[];
  invoices: FinanceInvoiceRead[];
  customers: ERPCustomerRead[];
  vendors: ERPVendorRead[];
  products: ERPProductRead[];
}

const INITIAL_FINANCE: FinanceBundle = {
  summary: {
    total_income: "0.00",
    total_expenses: "0.00",
    net_operating_difference: "0.00",
    total_invoiced: "0.00",
    cash_received: "0.00",
    outstanding_balance: "0.00",
    paid_invoices_count: 0,
    overdue_invoices_count: 0,
    monthly_trends: [],
  },
  categories: [],
  transactions: [],
  invoices: [],
  customers: [],
  vendors: [],
  products: [],
};

interface DraftInvoiceLine {
  description: string;
  quantity: string;
  unit_price: string;
  tax_rate_percent: string;
}

export default function FinancePage() {
  const { activeMembership, hasPermission, isModuleEnabled } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canWrite = hasPermission("finance.write");
  const canReadErp = isModuleEnabled("erp_core") && hasPermission("erp_core.read");

  const [tab, setTab] = useState<"transactions" | "invoices">("invoices");
  const [kindFilter, setKindFilter] = useState("");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [modal, setModal] = useState<"transaction" | "invoice" | null>(null);
  const [txKind, setTxKind] = useState<"income" | "expense">("expense");
  const [lines, setLines] = useState<DraftInvoiceLine[]>([
    { description: "", quantity: "1.000", unit_price: "0.00", tax_rate_percent: "0.00" },
  ]);
  const [submitting, setSubmitting] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<FinanceBundle>(
    async () => {
      const qs = new URLSearchParams({ limit: "100" });
      if (kindFilter) qs.set("kind", kindFilter);
      if (dateFrom) qs.set("date_from", dateFrom);
      if (dateTo) qs.set("date_to", dateTo);

      const [summary, categories, txRes, invRes] = await Promise.all([
        apiFetch<FinanceSummaryRead>(`/api/v1/organizations/${orgId}/finance/summary`),
        apiFetch<FinanceCategoryRead[]>(
          `/api/v1/organizations/${orgId}/finance/categories`
        ),
        apiFetch<PaginatedResponse<FinanceTransactionRead>>(
          `/api/v1/organizations/${orgId}/finance/transactions?${qs.toString()}`
        ),
        apiFetch<PaginatedResponse<FinanceInvoiceRead>>(
          `/api/v1/organizations/${orgId}/finance/invoices?limit=100`
        ),
      ]);

      let customers: ERPCustomerRead[] = [];
      let vendors: ERPVendorRead[] = [];
      let products: ERPProductRead[] = [];
      if (canReadErp) {
        const [cRes, vRes, pRes] = await Promise.all([
          apiFetch<PaginatedResponse<ERPCustomerRead>>(
            `/api/v1/organizations/${orgId}/erp/customers?limit=100`
          ),
          apiFetch<PaginatedResponse<ERPVendorRead>>(
            `/api/v1/organizations/${orgId}/erp/vendors?limit=100`
          ),
          apiFetch<PaginatedResponse<ERPProductRead>>(
            `/api/v1/organizations/${orgId}/erp/products?limit=100`
          ),
        ]);
        customers = cRes.items;
        vendors = vRes.items;
        products = pRes.items;
      }

      return {
        summary,
        categories,
        transactions: txRes.items,
        invoices: invRes.items,
        customers,
        vendors,
        products,
      };
    },
    INITIAL_FINANCE,
    Boolean(orgId),
    [orgId, kindFilter]
  );

  const onCreateTransaction = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!orgId) return;
    const fd = new FormData(e.currentTarget);
    setSubmitting(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/finance/transactions`, {
        method: "POST",
        body: JSON.stringify({
          kind: txKind,
          category_id: String(fd.get("category_id") || "") || null,
          amount: String(fd.get("amount") || "0"),
          transaction_date: String(
            fd.get("transaction_date") || new Date().toISOString().slice(0, 10)
          ),
          description: String(fd.get("description") || ""),
          customer_id:
            txKind === "income" ? String(fd.get("customer_id") || "") || null : null,
          vendor_id:
            txKind === "expense" ? String(fd.get("vendor_id") || "") || null : null,
        }),
      });
      setModal(null);
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to save transaction."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onCreateInvoice = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!orgId) return;
    const fd = new FormData(e.currentTarget);
    setSubmitting(true);
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/finance/invoices`, {
        method: "POST",
        body: JSON.stringify({
          customer_id: String(fd.get("customer_id") || ""),
          issue_date: String(
            fd.get("issue_date") || new Date().toISOString().slice(0, 10)
          ),
          due_date: String(
            fd.get("due_date") || new Date().toISOString().slice(0, 10)
          ),
          discount_amount: String(fd.get("discount_amount") || "0.00"),
          notes: String(fd.get("notes") || ""),
          items: lines,
        }),
      });
      setModal(null);
      setLines([
        { description: "", quantity: "1.000", unit_price: "0.00", tax_rate_percent: "0.00" },
      ]);
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to create invoice."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const txCols: TableColumn<FinanceTransactionRead>[] = [
    {
      key: "date",
      header: "Date",
      render: (t) => <span className="nbos-mono text-xs">{t.transaction_date}</span>,
    },
    {
      key: "desc",
      header: "Description",
      render: (t) => (
        <div>
          <p className="font-medium">{t.description}</p>
          <p className="text-xs text-[var(--nbos-ink-muted)]">
            {t.category_name || "Uncategorized"}
            {t.customer_name ? ` · ${t.customer_name}` : ""}
            {t.vendor_name ? ` · ${t.vendor_name}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "kind",
      header: "Type",
      render: (t) => (
        <Badge tone={t.kind === "income" ? "success" : "warning"}>{t.kind}</Badge>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (t) => (
        <span className="nbos-mono font-medium">
          {t.currency} {t.amount}
        </span>
      ),
    },
  ];

  const invCols: TableColumn<FinanceInvoiceRead>[] = [
    {
      key: "num",
      header: "Invoice",
      render: (i) => (
        <Link
          href={`/app/finance/invoices/${i.id}`}
          className="nbos-mono font-medium text-[var(--nbos-accent)] hover:underline"
        >
          {i.invoice_number}
        </Link>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (i) => <span className="font-medium">{i.customer_name}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (i) => (
        <Badge
          tone={
            i.status === "paid"
              ? "success"
              : i.is_overdue
                ? "danger"
                : i.status === "partially_paid"
                  ? "warning"
                  : "accent"
          }
        >
          {i.is_overdue ? `${i.status} (overdue)` : i.status.replace("_", " ")}
        </Badge>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      render: (i) => (
        <span className="nbos-mono">
          {i.currency} {i.total_amount}
        </span>
      ),
    },
    {
      key: "bal",
      header: "Balance Due",
      align: "right",
      render: (i) => (
        <span className="nbos-mono font-semibold">
          {i.currency} {i.balance_due}
        </span>
      ),
    },
  ];

  const activeError = mutationError ?? error;
  const maxTrend = Math.max(
    1,
    ...data.summary.monthly_trends.flatMap((m) => [
      Number(m.income),
      Number(m.expense),
    ])
  );

  return (
    <AppShell
      title="Finance"
      subtitle="Server-verified income/expense ledger, invoicing, partial payments, and cash summaries (operational tracking—not statutory tax accounting)."
      actions={
        canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setModal("transaction")}
            >
              <Plus className="h-4 w-4" />
              Record transaction
            </Button>
            <Button size="sm" onClick={() => setModal("invoice")}>
              <Plus className="h-4 w-4" />
              New invoice
            </Button>
          </div>
        ) : null
      }
    >
      <div className="space-y-6">
        {activeError && (
          <ErrorState title="Finance notice" message={activeError} onRetry={reload} />
        )}

        {/* Distinct Cash vs Invoiced vs Outstanding Strip */}
        <section className="grid divide-y divide-[var(--nbos-border-subtle)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] sm:grid-cols-6 sm:divide-x sm:divide-y-0">
          {[
            { label: "Total Income", val: data.summary.total_income },
            { label: "Total Expenses", val: data.summary.total_expenses },
            { label: "Net Operating", val: data.summary.net_operating_difference },
            { label: "Total Invoiced", val: data.summary.total_invoiced },
            { label: "Cash Received", val: data.summary.cash_received },
            {
              label: `Outstanding (${data.summary.overdue_invoices_count} overdue)`,
              val: data.summary.outstanding_balance,
            },
          ].map((s) => (
            <div key={s.label} className="p-3.5">
              <p className="text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                {s.label}
              </p>
              <p className="nbos-num mt-1 text-base font-semibold">{s.val}</p>
            </div>
          ))}
        </section>

        {/* Real Monthly Trend Breakdown */}
        {data.summary.monthly_trends.length > 0 && (
          <section className="border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
              Monthly Cashflow Trend (Database Ledger)
            </p>
            <div className="grid gap-3 sm:grid-cols-6">
              {data.summary.monthly_trends.map((m) => (
                <div key={m.month} className="space-y-1.5 border border-[var(--nbos-border-subtle)] p-2.5 text-xs">
                  <span className="nbos-mono font-medium">{m.month}</span>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span>In</span>
                      <span className="nbos-mono">{m.income}</span>
                    </div>
                    <div className="h-1.5 w-full bg-[var(--nbos-surface-2)]">
                      <div
                        className="h-1.5 bg-[var(--nbos-success)]"
                        style={{
                          width: `${Math.min(100, (Number(m.income) / maxTrend) * 100)}%`,
                        }}
                      />
                    </div>
                    <div className="flex justify-between text-[11px]">
                      <span>Out</span>
                      <span className="nbos-mono">{m.expense}</span>
                    </div>
                    <div className="h-1.5 w-full bg-[var(--nbos-surface-2)]">
                      <div
                        className="h-1.5 bg-[var(--nbos-warning)]"
                        style={{
                          width: `${Math.min(100, (Number(m.expense) / maxTrend) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Controls */}
        <div className="flex flex-col justify-between gap-3 border-b border-[var(--nbos-border-subtle)] pb-4 lg:flex-row lg:items-center">
          <div className="flex gap-1.5">
            {(
              [
                ["invoices", "Invoices"],
                ["transactions", "Income & Expenses"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => setTab(code)}
                className={`nbos-focusable rounded-[var(--nbos-radius-sm)] border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  tab === code
                    ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent)] text-[var(--nbos-accent-contrast)]"
                    : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-secondary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "transactions" && (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                aria-label="Filter transaction type"
                value={kindFilter}
                onChange={(e) => setKindFilter(e.target.value)}
                className="h-8 w-32 text-xs"
              >
                <option value="">All types</option>
                <option value="income">Income</option>
                <option value="expense">Expense</option>
              </Select>
              <Input
                type="date"
                aria-label="From date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-8 w-36 text-xs"
              />
              <Input
                type="date"
                aria-label="To date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-8 w-36 text-xs"
              />
              <Button variant="secondary" size="sm" onClick={reload}>
                Apply
              </Button>
              {orgId && (
                <a
                  href={`${API_BASE_URL}/api/v1/organizations/${orgId}/finance/export/transactions.csv`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-3 text-xs font-medium hover:bg-[var(--nbos-surface-2)]"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </a>
              )}
            </div>
          )}
        </div>

        {loading ? (
          <LoadingState />
        ) : tab === "invoices" ? (
          <DataTable
            columns={invCols}
            rows={data.invoices}
            rowKey={(i) => i.id}
            emptyTitle="No invoices issued"
            emptyDescription="Create an invoice linked to a customer to track line items and payments."
          />
        ) : (
          <DataTable
            columns={txCols}
            rows={data.transactions}
            rowKey={(t) => t.id}
            emptyTitle="No financial transactions"
            emptyDescription="Record income or expenses to view ledger trends."
          />
        )}
      </div>

      {/* Create Transaction Modal */}
      <Dialog
        open={modal === "transaction"}
        title="Record Income or Expense"
        onClose={() => setModal(null)}
      >
        <form onSubmit={(e) => void onCreateTransaction(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Type" htmlFor="tx-kind">
              <Select
                id="tx-kind"
                value={txKind}
                onChange={(e) => setTxKind(e.target.value as "income" | "expense")}
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
              </Select>
            </FormField>
            <FormField label="Category" htmlFor="tx-cat">
              <Select id="tx-cat" name="category_id">
                <option value="">Uncategorized</option>
                {data.categories
                  .filter((c) => c.kind === txKind)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </Select>
            </FormField>
            <FormField label="Amount" htmlFor="tx-amt" required>
              <Input id="tx-amt" name="amount" type="number" step="0.01" min="0.01" required />
            </FormField>
            <FormField label="Date" htmlFor="tx-date" required>
              <Input
                id="tx-date"
                name="transaction_date"
                type="date"
                defaultValue={new Date().toISOString().slice(0, 10)}
                required
              />
            </FormField>
          </div>
          <FormField label="Description" htmlFor="tx-desc" required>
            <Input id="tx-desc" name="description" required />
          </FormField>
          {txKind === "income" && data.customers.length > 0 && (
            <FormField label="Customer (optional)" htmlFor="tx-cust">
              <Select id="tx-cust" name="customer_id">
                <option value="">None</option>
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          {txKind === "expense" && data.vendors.length > 0 && (
            <FormField label="Vendor (optional)" htmlFor="tx-vend">
              <Select id="tx-vend" name="vendor_id">
                <option value="">None</option>
                {data.vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Save transaction
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Create Invoice Modal */}
      <Dialog
        open={modal === "invoice"}
        title="Create Customer Invoice"
        description="Line totals, tax, and invoice balances are computed strictly on the server."
        onClose={() => setModal(null)}
      >
        <form onSubmit={(e) => void onCreateInvoice(e)} className="space-y-4">
          <FormField label="Customer" htmlFor="inv-cust" required>
            <Select id="inv-cust" name="customer_id" required>
              <option value="">Select ERP customer...</option>
              {data.customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.customer_code})
                </option>
              ))}
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label="Issue Date" htmlFor="inv-issue" required>
              <Input
                id="inv-issue"
                name="issue_date"
                type="date"
                defaultValue={new Date().toISOString().slice(0, 10)}
                required
              />
            </FormField>
            <FormField label="Due Date" htmlFor="inv-due" required>
              <Input
                id="inv-due"
                name="due_date"
                type="date"
                defaultValue={new Date().toISOString().slice(0, 10)}
                required
              />
            </FormField>
            <FormField label="Discount" htmlFor="inv-disc">
              <Input
                id="inv-disc"
                name="discount_amount"
                type="number"
                step="0.01"
                defaultValue="0.00"
              />
            </FormField>
          </div>

          <div className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-[0.04em]">
                Line Items
              </span>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setLines((prev) => [
                    ...prev,
                    {
                      description: "",
                      quantity: "1.000",
                      unit_price: "0.00",
                      tax_rate_percent: "0.00",
                    },
                  ])
                }
              >
                + Line
              </Button>
            </div>
            {lines.map((line, idx) => (
              <div key={idx} className="grid items-center gap-2 sm:grid-cols-12">
                <Input
                  className="sm:col-span-5"
                  placeholder="Description"
                  required
                  value={line.description}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) =>
                        i === idx ? { ...l, description: e.target.value } : l
                      )
                    )
                  }
                />
                <Input
                  className="sm:col-span-2"
                  type="number"
                  step="0.001"
                  placeholder="Qty"
                  required
                  value={line.quantity}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) =>
                        i === idx ? { ...l, quantity: e.target.value } : l
                      )
                    )
                  }
                />
                <Input
                  className="sm:col-span-2"
                  type="number"
                  step="0.01"
                  placeholder="Price"
                  required
                  value={line.unit_price}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) =>
                        i === idx ? { ...l, unit_price: e.target.value } : l
                      )
                    )
                  }
                />
                <Input
                  className="sm:col-span-2"
                  type="number"
                  step="0.01"
                  placeholder="Tax%"
                  value={line.tax_rate_percent}
                  onChange={(e) =>
                    setLines((prev) =>
                      prev.map((l, i) =>
                        i === idx ? { ...l, tax_rate_percent: e.target.value } : l
                      )
                    )
                  }
                />
                {lines.length > 1 && (
                  <button
                    type="button"
                    aria-label="Remove line"
                    onClick={() =>
                      setLines((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-1 text-[var(--nbos-danger)] sm:col-span-1 cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Issue invoice
            </Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
