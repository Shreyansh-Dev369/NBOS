"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  Download,
  FileText,
  Landmark,
  Plus,
  Receipt,
  TrendingUp,
  Wallet,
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
  FinanceCategoryRead,
  FinanceInvoiceRead,
  FinancePaymentHistoryRead,
  FinanceReceivablesReportRead,
  FinanceSummaryRead,
  FinanceTransactionRead,
  OrganizationRead,
  PaginatedResponse,
} from "@/lib/types";
import {
  computeDatePreset,
  type DatePresetKey,
} from "@/components/dashboard/dashboard-utils";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ChartContainer } from "@/components/ui/chart-container";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { TintedMetricCard } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { Pagination } from "@/components/ui/pagination";
import { SearchField } from "@/components/ui/search-field";
import { Select } from "@/components/ui/form-field";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { AreaTrendChart } from "@/components/ui/trend-chart";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDisplayDate,
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import {
  CreateTransactionDialog,
  InvoiceBuilderDialog,
} from "@/components/modules/finance-modals";

type FinanceTab =
  | "overview"
  | "invoices"
  | "drafts"
  | "transactions"
  | "payments"
  | "reports";

const PAGE_SIZE = 20;
const EMPTY_PAGE = { items: [], total: 0, limit: PAGE_SIZE, offset: 0 };

interface FinanceWorkspacePayload {
  org: OrganizationRead | null;
  summary: FinanceSummaryRead | null;
  categories: FinanceCategoryRead[];
  invoices: PaginatedResponse<FinanceInvoiceRead>;
  drafts: PaginatedResponse<FinanceInvoiceRead>;
  transactions: PaginatedResponse<FinanceTransactionRead>;
  payments: PaginatedResponse<FinancePaymentHistoryRead>;
  receivables: FinanceReceivablesReportRead | null;
  customers: ERPCustomerRead[];
  products: ERPProductRead[];
}

export default function FinancePage() {
  return (
    <ModuleAccessGuard
      moduleCode="finance"
      moduleName="Finance"
      permission="finance.read"
      loadingLabel="Loading Finance workspace..."
    >
      <FinanceWorkspaceInner />
    </ModuleAccessGuard>
  );
}

function FinanceWorkspaceInner() {
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";

  const canWrite = hasPermission("finance.write");
  const canReadERP =
    isModuleEnabled("erp_core") && hasPermission("erp_core.read");

  const [tab, setTab] = useState<FinanceTab>("overview");
  const [datePreset, setDatePreset] = useState<DatePresetKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState("");
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [txKindFilter, setTxKindFilter] = useState("");
  const [payMethodFilter, setPayMethodFilter] = useState("");

  const [invoicesPage, setInvoicesPage] = useState(1);
  const [txPage, setTxPage] = useState(1);
  const [paymentsPage, setPaymentsPage] = useState(1);

  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [prefillCustomerId, setPrefillCustomerId] = useState("");
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [syncingOverdue, setSyncingOverdue] = useState(false);

  // Check optional deep-link query params `?createInvoiceFor=<customerId>` or `?create=invoice` safely
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const customerParam = params.get("createInvoiceFor");
    const createParam = params.get("create");
    if (customerParam && canWrite) {
      queueMicrotask(() => {
        setPrefillCustomerId(customerParam);
        setInvoiceModalOpen(true);
      });
    } else if (createParam === "invoice" && canWrite) {
      queueMicrotask(() => {
        setPrefillCustomerId("");
        setInvoiceModalOpen(true);
      });
    }
  }, [canWrite]);

  const dateRange = computeDatePreset(datePreset);

  const { data, loading, error, reload } =
    useAsyncResource<FinanceWorkspacePayload>(
      async () => {
        const sumParams = new URLSearchParams();
        if (dateRange.dateFrom) sumParams.set("date_from", dateRange.dateFrom);
        if (dateRange.dateTo) sumParams.set("date_to", dateRange.dateTo);
        const sumQs = sumParams.toString();

        const invParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((invoicesPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim()) invParams.set("search", searchQuery.trim());
        if (invoiceStatusFilter) invParams.set("status", invoiceStatusFilter);
        if (overdueOnly) invParams.set("overdue_only", "true");

        const txParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((txPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim()) txParams.set("search", searchQuery.trim());
        if (txKindFilter) txParams.set("kind", txKindFilter);
        if (dateRange.dateFrom) txParams.set("date_from", dateRange.dateFrom);
        if (dateRange.dateTo) txParams.set("date_to", dateRange.dateTo);

        const payParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((paymentsPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim()) payParams.set("search", searchQuery.trim());
        if (payMethodFilter) payParams.set("method", payMethodFilter);

        const [
          org,
          summary,
          categories,
          invoices,
          drafts,
          transactions,
          paymentsRaw,
          receivablesRaw,
          customersRes,
          productsRes,
        ] = await Promise.all([
          apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`).catch(
            () => null
          ),
          apiFetch<FinanceSummaryRead>(
            `/api/v1/organizations/${orgId}/finance/summary${
              sumQs ? `?${sumQs}` : ""
            }`
          ),
          apiFetch<FinanceCategoryRead[]>(
            `/api/v1/organizations/${orgId}/finance/categories`
          ),
          apiFetch<PaginatedResponse<FinanceInvoiceRead>>(
            `/api/v1/organizations/${orgId}/finance/invoices?${invParams.toString()}`
          ),
          apiFetch<PaginatedResponse<FinanceInvoiceRead>>(
            `/api/v1/organizations/${orgId}/finance/invoices?status=draft&limit=50`
          ).catch(() => EMPTY_PAGE),
          apiFetch<PaginatedResponse<FinanceTransactionRead>>(
            `/api/v1/organizations/${orgId}/finance/transactions?${txParams.toString()}`
          ),
          apiFetch<PaginatedResponse<FinancePaymentHistoryRead>>(
            `/api/v1/organizations/${orgId}/finance/payments?${payParams.toString()}`
          ).catch(() => EMPTY_PAGE),
          apiFetch<FinanceReceivablesReportRead>(
            `/api/v1/organizations/${orgId}/finance/reports/receivables`
          ).catch(() => null),
          canReadERP
            ? apiFetch<PaginatedResponse<ERPCustomerRead>>(
                `/api/v1/organizations/${orgId}/erp/customers?limit=100`
              ).catch(() => EMPTY_PAGE)
            : Promise.resolve(EMPTY_PAGE),
          canReadERP
            ? apiFetch<PaginatedResponse<ERPProductRead>>(
                `/api/v1/organizations/${orgId}/erp/products?limit=100`
              ).catch(() => EMPTY_PAGE)
            : Promise.resolve(EMPTY_PAGE),
        ]);

        const normalizePage = <T,>(res: unknown): PaginatedResponse<T> => {
          if (
            res &&
            typeof res === "object" &&
            !Array.isArray(res) &&
            Array.isArray((res as PaginatedResponse<T>).items)
          ) {
            return res as PaginatedResponse<T>;
          }
          return EMPTY_PAGE as PaginatedResponse<T>;
        };

        const receivables =
          receivablesRaw &&
          typeof receivablesRaw === "object" &&
          !Array.isArray(receivablesRaw) &&
          Array.isArray(receivablesRaw.aging_buckets)
            ? receivablesRaw
            : null;

        return {
          org: org && !Array.isArray(org) ? org : null,
          summary: summary && !Array.isArray(summary) ? summary : null,
          categories: Array.isArray(categories) ? categories : [],
          invoices: normalizePage(invoices),
          drafts: normalizePage(drafts),
          transactions: normalizePage(transactions),
          payments: normalizePage(paymentsRaw),
          receivables,
          customers: normalizePage<ERPCustomerRead>(customersRes).items,
          products: normalizePage<ERPProductRead>(productsRes).items,
        };
      },
      {
        org: null,
        summary: null,
        categories: [],
        invoices: EMPTY_PAGE,
        drafts: EMPTY_PAGE,
        transactions: EMPTY_PAGE,
        payments: EMPTY_PAGE,
        receivables: null,
        customers: [],
        products: [],
      },
      Boolean(orgId),
      [
        orgId,
        datePreset,
        searchQuery,
        invoiceStatusFilter,
        overdueOnly,
        txKindFilter,
        payMethodFilter,
        invoicesPage,
        txPage,
        paymentsPage,
        canReadERP,
      ]
    );

  const currency = data.org?.currency ?? "USD";
  const summary = data.summary;

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const qs = new URLSearchParams();
      if (txKindFilter) qs.set("kind", txKindFilter);
      if (dateRange.dateFrom) qs.set("date_from", dateRange.dateFrom);
      if (dateRange.dateTo) qs.set("date_to", dateRange.dateTo);
      const q = qs.toString();
      const filename = await downloadAuthenticatedFile(
        `/api/v1/organizations/${orgId}/finance/export/transactions.csv${
          q ? `?${q}` : ""
        }`,
        "nbos-transactions.csv"
      );
      toast.success("CSV Exported", filename);
    } catch (err) {
      toast.error(
        "CSV export failed",
        err instanceof ApiClientError ? err.message : "Could not export ledger."
      );
    } finally {
      setExportingCsv(false);
    }
  };

  const handleSyncOverdue = async () => {
    setSyncingOverdue(true);
    try {
      const res = await apiFetch<{
        overdue_invoices: number;
        notifications_created: number;
      }>(
        `/api/v1/organizations/${orgId}/finance/notifications/sync-overdue`,
        { method: "POST" }
      );
      toast.success(
        "Overdue scan complete",
        `${res.overdue_invoices} overdue invoices scanned (${res.notifications_created} new alerts queued).`
      );
    } catch (err) {
      toast.error(
        "Overdue sync failed",
        err instanceof ApiClientError ? err.message : "Could not scan overdue."
      );
    } finally {
      setSyncingOverdue(false);
    }
  };

  const invoiceColumns: TableColumn<FinanceInvoiceRead>[] = [
    {
      key: "number",
      header: "Invoice #",
      render: (inv) => (
        <div>
          <Link
            href={`/app/finance/invoices/${inv.id}`}
            className="nbos-mono nbos-focusable font-semibold text-[var(--nbos-accent)] hover:underline"
          >
            {inv.invoice_number}
          </Link>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {inv.payment_terms ?? "Net 30"}
          </p>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (inv) =>
        canReadERP ? (
          <Link
            href={`/app/erp/customers/${inv.customer_id}`}
            className="text-xs font-medium text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
          >
            {inv.customer_name}
          </Link>
        ) : (
          inv.customer_name
        ),
    },
    {
      key: "dates",
      header: "Issued / Due",
      render: (inv) => (
        <div className="nbos-mono text-xs">
          <p className="text-[var(--nbos-ink-primary)]">
            {formatDisplayDate(inv.issue_date)}
          </p>
          <p
            className={`text-[11px] ${
              inv.is_overdue
                ? "font-semibold text-[var(--nbos-danger)]"
                : "text-[var(--nbos-ink-muted)]"
            }`}
          >
            Due {formatDisplayDate(inv.due_date)}
          </p>
        </div>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      render: (inv) => (
        <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
          {formatMoney(inv.total_amount, inv.currency)}
        </span>
      ),
    },
    {
      key: "balance",
      header: "Balance Due",
      align: "right",
      render: (inv) => (
        <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
          {formatMoney(inv.balance_due, inv.currency)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (inv) => (
        <div className="flex flex-wrap items-center gap-1">
          <Badge tone={getStatusBadgeTone(inv.status)}>
            {inv.status.replace("_", " ")}
          </Badge>
          {inv.is_overdue && <Badge tone="danger">Overdue</Badge>}
        </div>
      ),
    },
  ];

  const txColumns: TableColumn<FinanceTransactionRead>[] = [
    {
      key: "date",
      header: "Date",
      render: (t) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-secondary)]">
          {formatDisplayDate(t.transaction_date)}
        </span>
      ),
    },
    {
      key: "desc",
      header: "Description",
      render: (t) => (
        <div>
          <p className="font-medium text-[var(--nbos-ink-primary)]">
            {t.description}
          </p>
          <p className="text-[11px] text-[var(--nbos-ink-muted)]">
            {t.category_name ?? "Uncategorized"}
            {t.customer_name ? ` · ${t.customer_name}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "kind",
      header: "Type",
      render: (t) => (
        <Badge tone={t.kind === "income" ? "success" : "warning"}>
          {t.kind}
        </Badge>
      ),
    },
    {
      key: "amount",
      header: "Amount",
      align: "right",
      render: (t) => (
        <span
          className={`nbos-mono font-semibold ${
            t.kind === "income"
              ? "text-[var(--nbos-success)]"
              : "text-[var(--nbos-ink-primary)]"
          }`}
        >
          {formatMoney(t.amount, t.currency)}
        </span>
      ),
    },
  ];

  const paymentColumns: TableColumn<FinancePaymentHistoryRead>[] = [
    {
      key: "date",
      header: "Payment Date",
      render: (p) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-secondary)]">
          {formatDisplayDate(p.payment_date)}
        </span>
      ),
    },
    {
      key: "invoice",
      header: "Invoice",
      render: (p) => (
        <Link
          href={`/app/finance/invoices/${p.invoice_id}`}
          className="nbos-mono font-semibold text-[var(--nbos-accent)] hover:underline"
        >
          {p.invoice_number}
        </Link>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (p) =>
        canReadERP ? (
          <Link
            href={`/app/erp/customers/${p.customer_id}`}
            className="text-xs font-medium text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
          >
            {p.customer_name}
          </Link>
        ) : (
          p.customer_name
        ),
    },
    {
      key: "method",
      header: "Method / Ref",
      render: (p) => (
        <div className="text-xs">
          <span className="capitalize">{p.method.replace("_", " ")}</span>
          {p.reference && (
            <span className="nbos-mono ml-1.5 text-[11px] text-[var(--nbos-ink-muted)]">
              ({p.reference})
            </span>
          )}
        </div>
      ),
    },
    {
      key: "amount",
      header: "Amount Paid",
      align: "right",
      render: (p) => (
        <span className="nbos-mono font-semibold text-[var(--nbos-success)]">
          {formatMoney(p.amount, p.currency)}
        </span>
      ),
    },
  ];

  const tabDefs: { id: FinanceTab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "invoices", label: "Invoices", count: data.invoices.total },
    { id: "drafts", label: "Drafts", count: data.drafts.total },
    { id: "transactions", label: "Ledger", count: data.transactions.total },
    { id: "payments", label: "Payments", count: data.payments.total },
    { id: "reports", label: "AR Reports" },
  ];

  return (
    <AppShell
      title="Finance & Receivables"
      subtitle="Authoritative server Decimal accounting: invoicing, cash payments, general ledger, and AR aging reports."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Finance summary period"
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DatePresetKey)}
            className="h-9 !w-auto min-w-[140px]"
          >
            <option value="all">All time</option>
            <option value="30d">Last 30 days</option>
            <option value="month">This month</option>
            <option value="qtd">Quarter to date</option>
          </Select>
          <Button
            size="sm"
            variant="secondary"
            loading={exportingCsv}
            onClick={() => void handleExportCsv()}
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export CSV
          </Button>
          {canWrite && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setTxModalOpen(true)}
              >
                Record transaction
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setPrefillCustomerId("");
                  setInvoiceModalOpen(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New invoice
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="space-y-6">

      {error && (
        <ErrorState
          title="Unable to load Finance workspace"
          message={error}
          onRetry={reload}
        />
      )}

      {loading && !summary ? (
        <LoadingState label="Loading Finance summary and ledger..." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <TintedMetricCard
              tint="ice"
              label="Total Invoiced"
              value={summary?.total_invoiced ?? "0.00"}
              meta={currency}
              sublabel={`${summary?.issued_invoices_count ?? 0} issued · ${
                summary?.draft_invoices_count ?? 0
              } draft`}
              icon={<Receipt className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="sage"
              label="Cash Received"
              value={summary?.cash_received ?? "0.00"}
              meta={currency}
              sublabel={`${summary?.paid_invoices_count ?? 0} paid · ${
                summary?.partially_paid_invoices_count ?? 0
              } partial`}
              icon={<Wallet className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="sand"
              label="Outstanding AR"
              value={summary?.outstanding_balance ?? "0.00"}
              meta={currency}
              sublabel={`${summary?.overdue_invoices_count ?? 0} overdue`}
              icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="neutral"
              label="Ledger Income"
              value={summary?.total_income ?? "0.00"}
              meta={currency}
              sublabel="Posted cash-basis income"
              icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="slate"
              label="Ledger Expenses"
              value={summary?.total_expenses ?? "0.00"}
              meta={currency}
              sublabel={`Net ${summary?.net_operating_difference ?? "0.00"}`}
              icon={<Landmark className="h-4 w-4" aria-hidden="true" />}
            />
          </div>

          <nav
            aria-label="Finance sections"
            className="flex flex-wrap gap-1 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-1"
          >
            {tabDefs.map((t) => {
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTab(t.id)}
                  className={`nbos-focusable inline-flex items-center gap-1.5 rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? "bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] shadow-[var(--nbos-shadow-card)]"
                      : "text-[var(--nbos-ink-muted)] hover:text-[var(--nbos-ink-primary)]"
                  }`}
                >
                  <span>{t.label}</span>
                  {typeof t.count === "number" && (
                    <span
                      aria-hidden="true"
                      className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--nbos-ink-muted)]"
                    >
                      {t.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* OVERVIEW */}
          {tab === "overview" && (
            <div className="space-y-6">
              <ChartContainer
                title="Monthly Cash-Basis Income vs Expenses"
                subtitle="Rendered exclusively from posted organization ledger transactions"
                legend={[
                  { label: "Income", colorClass: "bg-[var(--nbos-accent)]" },
                  { label: "Expenses", colorClass: "bg-[var(--nbos-ink-muted)]" },
                ]}
              >
                <AreaTrendChart
                  primaryLabel="Income"
                  secondaryLabel="Expense"
                  points={(summary?.monthly_trends ?? []).map((pt) => ({
                    label: pt.month,
                    value: Number(pt.income),
                    secondaryValue: Number(pt.expense),
                    displayValue: formatMoney(pt.income, currency),
                    secondaryDisplay: formatMoney(pt.expense, currency),
                  }))}
                  emptyLabel="No posted ledger income or expense entries found for this period."
                />
              </ChartContainer>

              <div className="grid gap-6 lg:grid-cols-2">
                <PagePanel
                  title="Recent Invoices"
                  subtitle="Latest customer bills & open receivables"
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setTab("invoices")}
                    >
                      View all invoices
                    </Button>
                  }
                >
                  {data.invoices.items.length === 0 ? (
                    <EmptyState
                      title="No invoices created yet"
                      description="Issue a draft or live invoice for any canonical ERP customer."
                    />
                  ) : (
                    <ul className="space-y-2.5">
                      {data.invoices.items.slice(0, 6).map((inv) => (
                        <li
                          key={inv.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <Link
                              href={`/app/finance/invoices/${inv.id}`}
                              className="nbos-mono font-semibold text-[var(--nbos-accent)] hover:underline"
                            >
                              {inv.invoice_number}
                            </Link>
                            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                              {inv.customer_name} · Due{" "}
                              {formatDisplayDate(inv.due_date)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="nbos-mono font-semibold">
                              {formatMoney(inv.balance_due, inv.currency)} due
                            </span>
                            <Badge tone={getStatusBadgeTone(inv.status)}>
                              {inv.status.replace("_", " ")}
                            </Badge>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </PagePanel>

                <PagePanel
                  title="Recent Recorded Payments"
                  subtitle="Settlements applied against customer invoices"
                  action={
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => setTab("payments")}
                    >
                      Payment history
                    </Button>
                  }
                >
                  {data.payments.items.length === 0 ? (
                    <EmptyState
                      title="No payments recorded yet"
                      description="Open an issued invoice to record a partial or full payment."
                    />
                  ) : (
                    <ul className="space-y-2.5">
                      {data.payments.items.slice(0, 6).map((pay) => (
                        <li
                          key={pay.id}
                          className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <Link
                              href={`/app/finance/invoices/${pay.invoice_id}`}
                              className="nbos-mono font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                            >
                              {pay.invoice_number}
                            </Link>
                            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                              {pay.customer_name} ·{" "}
                              {formatDisplayDate(pay.payment_date)}
                            </p>
                          </div>
                          <span className="nbos-mono font-semibold text-[var(--nbos-success)]">
                            +{formatMoney(pay.amount, pay.currency)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </PagePanel>
              </div>
            </div>
          )}

          {/* INVOICES */}
          {tab === "invoices" && (
            <PagePanel
              title="Invoices Ledger"
              subtitle="Draft, issued, partially paid, settled, and voided customer invoices"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    id="inv-search"
                    aria-label="Search invoices"
                    placeholder="Search invoices by invoice number or customer..."
                    value={searchQuery}
                    onChange={(value) => {
                      setInvoicesPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setInvoicesPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
                <Select
                  aria-label="Filter invoices by status"
                  value={invoiceStatusFilter}
                  onChange={(e) => {
                    setInvoicesPage(1);
                    setInvoiceStatusFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[150px]"
                >
                  <option value="">All statuses</option>
                  <option value="draft">Draft</option>
                  <option value="issued">Issued</option>
                  <option value="partially_paid">Partially paid</option>
                  <option value="paid">Paid</option>
                  <option value="void">Void</option>
                </Select>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--nbos-ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={overdueOnly}
                    onChange={(e) => {
                      setInvoicesPage(1);
                      setOverdueOnly(e.target.checked);
                    }}
                  />
                  Overdue only
                </label>
              </div>
              <DataTable
                rows={data.invoices.items}
                columns={invoiceColumns}
                rowKey={(inv) => inv.id}
                emptyTitle="No matching invoices"
                emptyDescription="Create an invoice for an existing ERP or CRM-converted customer."
              />
              <Pagination
                page={invoicesPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.invoices.total / PAGE_SIZE)
                )}
                totalItems={data.invoices.total}
                pageSize={PAGE_SIZE}
                onPageChange={setInvoicesPage}
              />
            </PagePanel>
          )}

          {/* DRAFTS */}
          {tab === "drafts" && (
            <PagePanel
              title="Editable Draft Invoices"
              subtitle="Draft invoices can be edited or deleted safely before issuance locks amounts."
            >
              {data.drafts.items.length === 0 ? (
                <EmptyState
                  icon={<FileText className="h-5 w-5" aria-hidden="true" />}
                  title="No draft invoices"
                  description="Use 'Save as draft' when creating a new invoice to stage line items before finalizing."
                />
              ) : (
                <DataTable
                  rows={data.drafts.items}
                  columns={invoiceColumns}
                  rowKey={(inv) => inv.id}
                />
              )}
            </PagePanel>
          )}

          {/* TRANSACTIONS */}
          {tab === "transactions" && (
            <PagePanel
              title="General Ledger Transactions"
              subtitle="Cash-basis income & operational expense entries across the selected period"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search transactions"
                    placeholder="Search transaction descriptions..."
                    value={searchQuery}
                    onChange={(value) => {
                      setTxPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setTxPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
                <Select
                  aria-label="Filter transactions by kind"
                  value={txKindFilter}
                  onChange={(e) => {
                    setTxPage(1);
                    setTxKindFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[140px]"
                >
                  <option value="">All entries</option>
                  <option value="income">Income</option>
                  <option value="expense">Expense</option>
                </Select>
              </div>
              <DataTable
                rows={data.transactions.items}
                columns={txColumns}
                rowKey={(t) => t.id}
                emptyTitle="No ledger transactions found"
                emptyDescription="Record an expense or receive an invoice payment to populate the ledger."
              />
              <Pagination
                page={txPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.transactions.total / PAGE_SIZE)
                )}
                totalItems={data.transactions.total}
                pageSize={PAGE_SIZE}
                onPageChange={setTxPage}
              />
            </PagePanel>
          )}

          {/* PAYMENTS */}
          {tab === "payments" && (
            <PagePanel
              title="Organization Payment History"
              subtitle="Complete audit trail of recorded payments with invoice & customer attribution"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search payments"
                    placeholder="Search by reference or notes..."
                    value={searchQuery}
                    onChange={(value) => {
                      setPaymentsPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setPaymentsPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
                <Select
                  aria-label="Filter by payment method"
                  value={payMethodFilter}
                  onChange={(e) => {
                    setPaymentsPage(1);
                    setPayMethodFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[150px]"
                >
                  <option value="">All methods</option>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="card">Card</option>
                  <option value="cash">Cash</option>
                  <option value="upi">UPI</option>
                  <option value="other">Other</option>
                </Select>
              </div>
              <DataTable
                rows={data.payments.items}
                columns={paymentColumns}
                rowKey={(p) => p.id}
                emptyTitle="No payments recorded"
                emptyDescription="Payments recorded on invoices appear automatically here."
              />
              <Pagination
                page={paymentsPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.payments.total / PAGE_SIZE)
                )}
                totalItems={data.payments.total}
                pageSize={PAGE_SIZE}
                onPageChange={setPaymentsPage}
              />
            </PagePanel>
          )}

          {/* AR REPORTS */}
          {tab === "reports" && (
            <div className="space-y-6">
              <PagePanel
                title="Accounts Receivable Aging & Collections"
                subtitle={
                  data.receivables
                    ? `As of ${formatDisplayDate(
                        data.receivables.as_of_date
                      )} · Invoiced revenue (${formatMoney(
                        data.receivables.total_invoiced,
                        currency
                      )}) vs Cash collected (${formatMoney(
                        data.receivables.cash_received,
                        currency
                      )}) vs Open AR (${formatMoney(
                        data.receivables.outstanding_receivables,
                        currency
                      )})`
                    : "Accounts receivable reporting"
                }
                action={
                  canWrite ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      loading={syncingOverdue}
                      onClick={() => void handleSyncOverdue()}
                    >
                      <BellRing className="h-3.5 w-3.5" aria-hidden="true" />
                      Sync Overdue Alerts
                    </Button>
                  ) : null
                }
              >
                {!data.receivables ? (
                  <EmptyState
                    title="Receivables report unavailable"
                    description="Issue invoices to analyze AR aging buckets and customer balances."
                  />
                ) : (
                  <div className="space-y-6">
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {data.receivables.aging_buckets.map((b) => (
                        <div
                          key={b.bucket}
                          className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3.5"
                        >
                          <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                            {b.bucket}
                          </p>
                          <p className="nbos-mono mt-1 text-base font-bold text-[var(--nbos-ink-primary)]">
                            {formatMoney(b.total_balance, currency)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-secondary)]">
                            {b.invoices_count}{" "}
                            {b.invoices_count === 1 ? "invoice" : "invoices"}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="grid gap-6 lg:grid-cols-2">
                      <div>
                        <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                          Open Customer Balances
                        </h3>
                        {data.receivables.customer_balances.length === 0 ? (
                          <p className="text-xs text-[var(--nbos-ink-muted)]">
                            All customer accounts are settled.
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {data.receivables.customer_balances.map((cb) => (
                              <li
                                key={cb.customer_id}
                                className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                              >
                                <div>
                                  {canReadERP ? (
                                    <Link
                                      href={`/app/erp/customers/${cb.customer_id}`}
                                      className="font-semibold text-[var(--nbos-accent)] hover:underline"
                                    >
                                      {cb.customer_name}
                                    </Link>
                                  ) : (
                                    <span className="font-semibold">
                                      {cb.customer_name}
                                    </span>
                                  )}
                                  <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                                    {cb.open_invoices_count} open ·{" "}
                                    {cb.overdue_invoices_count} overdue
                                  </p>
                                </div>
                                <span className="nbos-mono font-bold text-[var(--nbos-ink-primary)]">
                                  {formatMoney(cb.outstanding_balance, currency)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>

                      <div>
                        <h3 className="mb-3 text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-muted)]">
                          Overdue Invoices Requiring Collection
                        </h3>
                        {data.receivables.overdue_invoices.length === 0 ? (
                          <p className="text-xs text-[var(--nbos-ink-muted)]">
                            No overdue invoices as of{" "}
                            {formatDisplayDate(data.receivables.as_of_date)}.
                          </p>
                        ) : (
                          <ul className="space-y-2">
                            {data.receivables.overdue_invoices.map((inv) => (
                              <li
                                key={inv.id}
                                className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-danger-border)] bg-[var(--nbos-danger-tint)] px-3.5 py-2.5 text-xs"
                              >
                                <div>
                                  <Link
                                    href={`/app/finance/invoices/${inv.id}`}
                                    className="nbos-mono font-semibold text-[var(--nbos-danger)] hover:underline"
                                  >
                                    {inv.invoice_number}
                                  </Link>
                                  <p className="text-[11px] text-[var(--nbos-ink-secondary)]">
                                    {inv.customer_name} · Due{" "}
                                    {formatDisplayDate(inv.due_date)}
                                  </p>
                                </div>
                                <span className="nbos-mono font-bold text-[var(--nbos-danger)]">
                                  {formatMoney(inv.balance_due, inv.currency)}
                                </span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </PagePanel>
            </div>
          )}
        </>
      )}

      {invoiceModalOpen && (
        <InvoiceBuilderDialog
          open={invoiceModalOpen}
          orgId={orgId}
          customers={data.customers}
          products={data.products}
          defaultCurrency={currency}
          initialCustomerId={prefillCustomerId}
          onClose={() => {
            setInvoiceModalOpen(false);
            setPrefillCustomerId("");
          }}
          onSaved={() => reload()}
        />
      )}

      <CreateTransactionDialog
        open={txModalOpen}
        orgId={orgId}
        categories={data.categories}
        customers={data.customers}
        defaultCurrency={currency}
        onClose={() => setTxModalOpen(false)}
        onCreated={reload}
      />
      </div>
    </AppShell>
  );
}
