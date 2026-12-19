"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  Building2,
  Package,
  Plus,
  Receipt,
  ShoppingCart,
  Truck,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  ERPCustomerRead,
  ERPDepartmentRead,
  ERPOverviewSummary,
  ERPProductRead,
  ERPPurchaseRead,
  ERPSaleRead,
  ERPVendorRead,
  FinanceInvoiceRead,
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
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, ValidationMessage } from "@/components/ui/form-field";
import { TintedMetricCard } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { Pagination } from "@/components/ui/pagination";
import { SearchField } from "@/components/ui/search-field";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDecimalString,
  formatDisplayDate,
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import {
  CreateCustomerDialog,
  CreateProductDialog,
  CreatePurchaseDialog,
  CreateSaleDialog,
  VendorFormDialog,
} from "@/components/modules/erp-modals";

type ERPTab =
  | "overview"
  | "products"
  | "customers"
  | "vendors"
  | "sales"
  | "purchases"
  | "departments";

const PAGE_SIZE = 20;
const EMPTY_PAGE = { items: [], total: 0, limit: PAGE_SIZE, offset: 0 };

interface ERPWorkspacePayload {
  org: OrganizationRead | null;
  summary: ERPOverviewSummary | null;
  products: PaginatedResponse<ERPProductRead>;
  customers: PaginatedResponse<ERPCustomerRead>;
  vendors: PaginatedResponse<ERPVendorRead>;
  sales: PaginatedResponse<ERPSaleRead>;
  purchases: PaginatedResponse<ERPPurchaseRead>;
  departments: ERPDepartmentRead[];
  lookupCustomers: ERPCustomerRead[];
  lookupProducts: ERPProductRead[];
  lookupVendors: ERPVendorRead[];
}

export default function ERPPage() {
  return (
    <ModuleAccessGuard
      moduleCode="erp_core"
      moduleName="ERP Core"
      permission="erp_core.read"
      loadingLabel="Loading ERP operations..."
    >
      <ERPWorkspaceInner />
    </ModuleAccessGuard>
  );
}

function ERPWorkspaceInner() {
  const router = useRouter();
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";

  const canWrite = hasPermission("erp_core.write");
  const canViewCost =
    hasPermission("erp_core.write") || hasPermission("finance.read");
  const canCreateInvoice =
    isModuleEnabled("finance") && hasPermission("finance.write");

  const [tab, setTab] = useState<ERPTab>("overview");
  const [datePreset, setDatePreset] = useState<DatePresetKey>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [productTypeFilter, setProductTypeFilter] = useState("");
  const [customerStatusFilter, setCustomerStatusFilter] = useState("");
  const [saleStatusFilter, setSaleStatusFilter] = useState("");
  const [purchaseStatusFilter, setPurchaseStatusFilter] = useState("");

  const [productsPage, setProductsPage] = useState(1);
  const [customersPage, setCustomersPage] = useState(1);
  const [vendorsPage, setVendorsPage] = useState(1);
  const [salesPage, setSalesPage] = useState(1);
  const [purchasesPage, setPurchasesPage] = useState(1);

  // Dialog states
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [vendorModalTarget, setVendorModalTarget] = useState<
    ERPVendorRead | "new" | null
  >(null);
  const [saleModalOpen, setSaleModalOpen] = useState(false);
  const [purchaseModalOpen, setPurchaseModalOpen] = useState(false);
  const [deptModalOpen, setDeptModalOpen] = useState(false);

  // Quick department form
  const [deptCode, setDeptCode] = useState("");
  const [deptName, setDeptName] = useState("");
  const [deptError, setDeptError] = useState<string | null>(null);
  const [creatingDept, setCreatingDept] = useState(false);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const dateRange = computeDatePreset(datePreset);

  const { data, loading, error, reload } =
    useAsyncResource<ERPWorkspacePayload>(
      async () => {
        const sumParams = new URLSearchParams();
        if (dateRange.dateFrom) sumParams.set("date_from", dateRange.dateFrom);
        if (dateRange.dateTo) sumParams.set("date_to", dateRange.dateTo);
        const sumQs = sumParams.toString();

        const prodParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((productsPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim()) prodParams.set("search", searchQuery.trim());
        if (productTypeFilter) prodParams.set("item_type", productTypeFilter);

        const custParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((customersPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim()) custParams.set("search", searchQuery.trim());
        if (customerStatusFilter) custParams.set("status", customerStatusFilter);

        const vendParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((vendorsPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim()) vendParams.set("search", searchQuery.trim());

        const saleParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((salesPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim()) saleParams.set("search", searchQuery.trim());
        if (saleStatusFilter) saleParams.set("status", saleStatusFilter);

        const purParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((purchasesPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim()) purParams.set("search", searchQuery.trim());
        if (purchaseStatusFilter) purParams.set("status", purchaseStatusFilter);

        const [
          org,
          summary,
          products,
          customers,
          vendors,
          sales,
          purchases,
          departments,
          lookupCustomersRes,
          lookupProductsRes,
          lookupVendorsRes,
        ] = await Promise.all([
          apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`).catch(
            () => null
          ),
          apiFetch<ERPOverviewSummary>(
            `/api/v1/organizations/${orgId}/erp/summary${
              sumQs ? `?${sumQs}` : ""
            }`
          ),
          apiFetch<PaginatedResponse<ERPProductRead>>(
            `/api/v1/organizations/${orgId}/erp/products?${prodParams.toString()}`
          ),
          apiFetch<PaginatedResponse<ERPCustomerRead>>(
            `/api/v1/organizations/${orgId}/erp/customers?${custParams.toString()}`
          ),
          apiFetch<PaginatedResponse<ERPVendorRead>>(
            `/api/v1/organizations/${orgId}/erp/vendors?${vendParams.toString()}`
          ),
          apiFetch<PaginatedResponse<ERPSaleRead>>(
            `/api/v1/organizations/${orgId}/erp/sales?${saleParams.toString()}`
          ),
          apiFetch<PaginatedResponse<ERPPurchaseRead>>(
            `/api/v1/organizations/${orgId}/erp/purchases?${purParams.toString()}`
          ),
          apiFetch<ERPDepartmentRead[]>(
            `/api/v1/organizations/${orgId}/erp/departments`
          ),
          apiFetch<PaginatedResponse<ERPCustomerRead>>(
            `/api/v1/organizations/${orgId}/erp/customers?limit=100`
          ).catch(() => EMPTY_PAGE),
          apiFetch<PaginatedResponse<ERPProductRead>>(
            `/api/v1/organizations/${orgId}/erp/products?limit=100`
          ).catch(() => EMPTY_PAGE),
          apiFetch<PaginatedResponse<ERPVendorRead>>(
            `/api/v1/organizations/${orgId}/erp/vendors?limit=100`
          ).catch(() => EMPTY_PAGE),
        ]);

        return {
          org,
          summary,
          products,
          customers,
          vendors,
          sales,
          purchases,
          departments,
          lookupCustomers: lookupCustomersRes.items,
          lookupProducts: lookupProductsRes.items,
          lookupVendors: lookupVendorsRes.items,
        };
      },
      {
        org: null,
        summary: null,
        products: EMPTY_PAGE,
        customers: EMPTY_PAGE,
        vendors: EMPTY_PAGE,
        sales: EMPTY_PAGE,
        purchases: EMPTY_PAGE,
        departments: [],
        lookupCustomers: [],
        lookupProducts: [],
        lookupVendors: [],
      },
      Boolean(orgId),
      [
        orgId,
        datePreset,
        searchQuery,
        productTypeFilter,
        customerStatusFilter,
        saleStatusFilter,
        purchaseStatusFilter,
        productsPage,
        customersPage,
        vendorsPage,
        salesPage,
        purchasesPage,
      ]
    );

  const currency = data.org?.currency ?? "USD";

  const handleGenerateInvoice = async (sale: ERPSaleRead) => {
    setBusyActionId(sale.id);
    try {
      const inv = await apiFetch<FinanceInvoiceRead>(
        `/api/v1/organizations/${orgId}/erp/sales/${sale.id}/create-invoice`,
        { method: "POST" }
      );
      toast.success(
        "Invoice generated",
        `${inv.invoice_number} created from ${sale.reference_number}.`
      );
      router.push(`/app/finance/invoices/${inv.id}`);
    } catch (err) {
      toast.error(
        "Invoice creation failed",
        err instanceof ApiClientError ? err.message : "Could not generate invoice."
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handlePurchaseStatus = async (
    purchase: ERPPurchaseRead,
    status: "received" | "cancelled"
  ) => {
    setBusyActionId(purchase.id);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/erp/purchases/${purchase.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status }),
        }
      );
      toast.success("Purchase updated", `${purchase.reference_number} is now ${status}.`);
      reload();
    } catch (err) {
      toast.error(
        "Update failed",
        err instanceof ApiClientError ? err.message : "Could not update purchase."
      );
    } finally {
      setBusyActionId(null);
    }
  };

  const handleCreateDept = async (e: FormEvent) => {
    e.preventDefault();
    setDeptError(null);
    setCreatingDept(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/erp/departments`, {
        method: "POST",
        body: JSON.stringify({
          code: deptCode.trim().toUpperCase(),
          name: deptName.trim(),
        }),
      });
      setDeptCode("");
      setDeptName("");
      setDeptModalOpen(false);
      toast.success("Department added", deptName.trim());
      reload();
    } catch (err) {
      setDeptError(
        err instanceof ApiClientError ? err.message : "Could not add department."
      );
    } finally {
      setCreatingDept(false);
    }
  };

  const productColumns: TableColumn<ERPProductRead>[] = [
    {
      key: "sku",
      header: "Catalog Item",
      render: (p) => (
        <div className="space-y-0.5">
          <Link
            href={`/app/erp/products/${p.id}`}
            className="nbos-focusable font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
          >
            {p.name}
          </Link>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {p.sku} · {p.category}
          </p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type / Unit",
      render: (p) => (
        <span className="capitalize text-xs text-[var(--nbos-ink-secondary)]">
          {p.item_type} / {p.unit ?? "unit"}
        </span>
      ),
    },
    {
      key: "price",
      header: "Selling Price",
      align: "right",
      render: (p) => (
        <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
          {formatMoney(p.unit_price, p.currency)}
        </span>
      ),
    },
    ...(canViewCost
      ? [
          {
            key: "cost",
            header: "Cost Price",
            align: "right" as const,
            render: (p: ERPProductRead) => (
              <span className="nbos-mono text-xs text-[var(--nbos-ink-secondary)]">
                {p.cost_price !== null && p.cost_price !== undefined
                  ? formatMoney(p.cost_price, p.currency)
                  : "—"}
              </span>
            ),
          },
        ]
      : []),
    {
      key: "stock",
      header: "Stock Qty",
      align: "right",
      render: (p) =>
        p.track_inventory ? (
          <span className="nbos-mono text-xs text-[var(--nbos-ink-primary)]">
            {formatDecimalString(p.stock_quantity, 2)}
          </span>
        ) : (
          <span className="text-xs text-[var(--nbos-ink-muted)]">Service / Untracked</span>
        ),
    },
    {
      key: "status",
      header: "Status",
      render: (p) => (
        <Badge tone={p.is_active ? "success" : "neutral"}>
          {p.is_active ? "Active" : "Inactive"}
        </Badge>
      ),
    },
  ];

  const customerColumns: TableColumn<ERPCustomerRead>[] = [
    {
      key: "name",
      header: "Customer",
      render: (c) => (
        <div className="space-y-0.5">
          <Link
            href={`/app/erp/customers/${c.id}`}
            className="nbos-focusable font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
          >
            {c.name}
          </Link>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {c.customer_code}
            {c.company_name ? ` · ${c.company_name}` : ""}
          </p>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Billing Contact",
      render: (c) => (
        <div className="text-xs">
          <p>{c.email || "—"}</p>
          {c.phone && (
            <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
              {c.phone}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "tax",
      header: "Tax ID",
      render: (c) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-secondary)]">
          {c.tax_id || "—"}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (c) => (
        <Badge tone={getStatusBadgeTone(c.status)}>{c.status}</Badge>
      ),
    },
    {
      key: "hub",
      header: "",
      align: "right",
      render: (c) => (
        <Link href={`/app/erp/customers/${c.id}`}>
          <Button size="sm" variant="ghost">
            Customer 360
          </Button>
        </Link>
      ),
    },
  ];

  const vendorColumns: TableColumn<ERPVendorRead>[] = [
    {
      key: "name",
      header: "Vendor",
      render: (v) => (
        <div>
          <p className="font-semibold text-[var(--nbos-ink-primary)]">{v.name}</p>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {v.vendor_code} · {v.category}
          </p>
        </div>
      ),
    },
    {
      key: "contact",
      header: "Contact",
      render: (v) => (
        <div className="text-xs">
          <p>{v.email || "—"}</p>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {v.phone || "—"}
          </p>
        </div>
      ),
    },
    {
      key: "terms",
      header: "Payment Terms",
      render: (v) => v.payment_terms,
    },
    {
      key: "status",
      header: "Status",
      render: (v) => (
        <Badge tone={getStatusBadgeTone(v.status)}>{v.status}</Badge>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (v) =>
        canWrite ? (
          <Button
            size="sm"
            variant="ghost"
            onClick={() => setVendorModalTarget(v)}
          >
            Edit
          </Button>
        ) : null,
    },
  ];

  const saleColumns: TableColumn<ERPSaleRead>[] = [
    {
      key: "ref",
      header: "Reference",
      render: (s) => (
        <div>
          <Link
            href={`/app/erp/sales/${s.id}`}
            className="nbos-mono nbos-focusable font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
          >
            {s.reference_number}
          </Link>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {formatDisplayDate(s.sale_date)}
          </p>
        </div>
      ),
    },
    {
      key: "customer",
      header: "Customer",
      render: (s) => (
        <Link
          href={`/app/erp/customers/${s.customer_id}`}
          className="text-xs font-medium text-[var(--nbos-accent)] hover:underline"
        >
          {s.customer_name}
        </Link>
      ),
    },
    {
      key: "product",
      header: "Item / Qty",
      render: (s) => (
        <span className="text-xs text-[var(--nbos-ink-secondary)]">
          {s.product_name ?? "Custom service"} × {formatDecimalString(s.quantity, 2)}
        </span>
      ),
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      render: (s) => (
        <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
          {formatMoney(s.total_amount, currency)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Operational / Billing",
      render: (s) => (
        <div className="flex flex-wrap gap-1">
          <Badge tone={getStatusBadgeTone(s.status)}>{s.status}</Badge>
          <Badge tone={getStatusBadgeTone(s.financial_status)}>
            {s.financial_status}
          </Badge>
        </div>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (s) =>
        canCreateInvoice &&
        s.status !== "cancelled" &&
        s.financial_status === "unbilled" ? (
          <Button
            size="sm"
            variant="secondary"
            loading={busyActionId === s.id}
            onClick={() => void handleGenerateInvoice(s)}
          >
            Generate Invoice
          </Button>
        ) : null,
    },
  ];

  const purchaseColumns: TableColumn<ERPPurchaseRead>[] = [
    {
      key: "ref",
      header: "Reference",
      render: (p) => (
        <div>
          <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
            {p.reference_number}
          </span>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {formatDisplayDate(p.purchase_date)}
          </p>
        </div>
      ),
    },
    {
      key: "vendor",
      header: "Vendor",
      render: (p) => p.vendor_name,
    },
    {
      key: "item",
      header: "Item / Qty",
      render: (p) => (
        <span className="text-xs text-[var(--nbos-ink-secondary)]">
          {p.product_name ?? "Procurement item"} ×{" "}
          {formatDecimalString(p.quantity, 2)}
        </span>
      ),
    },
    {
      key: "total",
      header: "Total Cost",
      align: "right",
      render: (p) => (
        <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
          {formatMoney(p.total_amount, currency)}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (p) => (
        <Badge tone={getStatusBadgeTone(p.status)}>{p.status}</Badge>
      ),
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (p) =>
        canWrite && p.status === "draft" ? (
          <div className="flex justify-end gap-1">
            <Button
              size="sm"
              variant="secondary"
              loading={busyActionId === p.id}
              onClick={() => void handlePurchaseStatus(p, "received")}
            >
              Mark Received
            </Button>
            <Button
              size="sm"
              variant="ghost"
              loading={busyActionId === p.id}
              onClick={() => void handlePurchaseStatus(p, "cancelled")}
            >
              Cancel
            </Button>
          </div>
        ) : null,
    },
  ];

  const summary = data.summary;
  const tabDefs: { id: ERPTab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "customers", label: "Customers", count: data.customers.total },
    { id: "products", label: "Products", count: data.products.total },
    { id: "sales", label: "Sales", count: data.sales.total },
    { id: "purchases", label: "Purchases", count: data.purchases.total },
    { id: "vendors", label: "Vendors", count: data.vendors.total },
    {
      id: "departments",
      label: "Departments",
      count: data.departments.length,
    },
  ];

  return (
    <AppShell
      title="ERP Core & Operations"
      subtitle="Manage canonical customer accounts, catalog products & services, sales orders, procurement, and departments."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="ERP metrics period"
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value as DatePresetKey)}
            className="h-9 !w-auto min-w-[140px]"
          >
            <option value="all">All time</option>
            <option value="30d">Last 30 days</option>
            <option value="month">This month</option>
            <option value="qtd">Quarter to date</option>
          </Select>
          {canWrite && (
            <>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setCustomerModalOpen(true)}
              >
                New customer
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setProductModalOpen(true)}
              >
                New product
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setPurchaseModalOpen(true)}
              >
                Record purchase
              </Button>
              <Button size="sm" onClick={() => setSaleModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Record sale
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="space-y-6">

      {error && (
        <ErrorState
          title="Unable to load ERP Core"
          message={error}
          onRetry={reload}
        />
      )}

      {loading && !summary ? (
        <LoadingState label="Loading ERP Core records..." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <TintedMetricCard
              tint="ice"
              label="Canonical Customers"
              value={summary?.customers_count ?? 0}
              sublabel={`${summary?.active_customers_count ?? 0} active accounts`}
              icon={<Users className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="sage"
              label="Catalog Items"
              value={summary?.products_count ?? 0}
              sublabel={`${summary?.active_products_count ?? 0} active SKUs`}
              icon={<Package className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="sand"
              label="Recorded Sales"
              value={formatMoney(summary?.sales_total, currency)}
              sublabel={`${summary?.sales_count ?? 0} orders · ${
                summary?.unbilled_sales_count ?? 0
              } unbilled`}
              icon={<Receipt className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="neutral"
              label="Procurement Spend"
              value={formatMoney(summary?.purchases_total, currency)}
              sublabel={`${summary?.purchases_count ?? 0} purchases`}
              icon={<ShoppingCart className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="slate"
              label="Vendors & Units"
              value={summary?.vendors_count ?? 0}
              sublabel={`${data.departments.length} departments`}
              icon={<Truck className="h-4 w-4" aria-hidden="true" />}
            />
          </div>

          <nav
            aria-label="ERP Core sections"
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

          {tab === "overview" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <PagePanel
                title="Unbilled & Active Sales"
                subtitle="Recent customer orders ready for fulfillment or invoice handoff"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setTab("sales")}
                  >
                    View all sales
                  </Button>
                }
              >
                {data.sales.items.length === 0 ? (
                  <EmptyState
                    title="No sales recorded yet"
                    description="Record an order for any canonical ERP or CRM-converted customer."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {data.sales.items.slice(0, 6).map((s) => (
                      <div
                        key={s.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <Link
                            href={`/app/erp/sales/${s.id}`}
                            className="nbos-mono font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                          >
                            {s.reference_number}
                          </Link>
                          <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                            {s.customer_name} ·{" "}
                            {s.product_name ?? "Custom service"}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="nbos-mono font-semibold">
                            {formatMoney(s.total_amount, currency)}
                          </span>
                          <Badge tone={getStatusBadgeTone(s.financial_status)}>
                            {s.financial_status}
                          </Badge>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </PagePanel>

              <PagePanel
                title="Recent Canonical Customers"
                subtitle="Shared customer identity across CRM, ERP operations, and Finance billing"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setTab("customers")}
                  >
                    Customer directory
                  </Button>
                }
              >
                {data.customers.items.length === 0 ? (
                  <EmptyState
                    title="No customers added yet"
                    description="Create a customer here or convert a qualified lead inside CRM."
                  />
                ) : (
                  <div className="space-y-2.5">
                    {data.customers.items.slice(0, 6).map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <Link
                            href={`/app/erp/customers/${c.id}`}
                            className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                          >
                            {c.name}
                          </Link>
                          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                            {c.customer_code}
                            {c.email ? ` · ${c.email}` : ""}
                          </p>
                        </div>
                        <Link href={`/app/erp/customers/${c.id}`}>
                          <Button size="sm" variant="ghost">
                            Open 360
                          </Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                )}
              </PagePanel>
            </div>
          )}

          {tab === "products" && (
            <PagePanel
              title="Products & Services Catalog"
              subtitle="Pricing, SKU metadata, inventory quantities, and cost visibility by permission"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search products"
                    placeholder="Search by SKU or product name..."
                    value={searchQuery}
                    onChange={(value) => {
                      setProductsPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setProductsPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
                <Select
                  aria-label="Filter catalog by type"
                  value={productTypeFilter}
                  onChange={(e) => {
                    setProductsPage(1);
                    setProductTypeFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[140px]"
                >
                  <option value="">All types</option>
                  <option value="product">Products</option>
                  <option value="service">Services</option>
                </Select>
              </div>
              <DataTable
                rows={data.products.items}
                columns={productColumns}
                rowKey={(p) => p.id}
                emptyTitle="No catalog items found"
                emptyDescription="Add a product or service to streamline sales order and invoice line items."
              />
              <Pagination
                page={productsPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.products.total / PAGE_SIZE)
                )}
                totalItems={data.products.total}
                pageSize={PAGE_SIZE}
                onPageChange={setProductsPage}
              />
            </PagePanel>
          )}

          {tab === "customers" && (
            <PagePanel
              title="Canonical Customer Directory"
              subtitle="Single customer identity shared by CRM, ERP sales, and Finance invoicing"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search customers"
                    placeholder="Search customers by name, code, or email..."
                    value={searchQuery}
                    onChange={(value) => {
                      setCustomersPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setCustomersPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
                <Select
                  aria-label="Filter customers by status"
                  value={customerStatusFilter}
                  onChange={(e) => {
                    setCustomersPage(1);
                    setCustomerStatusFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[140px]"
                >
                  <option value="">All statuses</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </Select>
              </div>
              <DataTable
                rows={data.customers.items}
                columns={customerColumns}
                rowKey={(c) => c.id}
                emptyTitle="No matching customers"
                emptyDescription="Create a customer directly or convert a CRM lead."
              />
              <Pagination
                page={customersPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.customers.total / PAGE_SIZE)
                )}
                totalItems={data.customers.total}
                pageSize={PAGE_SIZE}
                onPageChange={setCustomersPage}
              />
            </PagePanel>
          )}

          {tab === "vendors" && (
            <PagePanel
              title="Vendors & Suppliers"
              subtitle="Manage external suppliers and procurement payment terms"
              action={
                canWrite ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setVendorModalTarget("new")}
                  >
                    New vendor
                  </Button>
                ) : null
              }
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search vendors"
                    placeholder="Search vendors..."
                    value={searchQuery}
                    onChange={(value) => {
                      setVendorsPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setVendorsPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
              </div>
              <DataTable
                rows={data.vendors.items}
                columns={vendorColumns}
                rowKey={(v) => v.id}
                emptyTitle="No vendors registered"
                emptyDescription="Register a vendor to start tracking purchase orders."
              />
              <Pagination
                page={vendorsPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.vendors.total / PAGE_SIZE)
                )}
                totalItems={data.vendors.total}
                pageSize={PAGE_SIZE}
                onPageChange={setVendorsPage}
              />
            </PagePanel>
          )}

          {tab === "sales" && (
            <PagePanel
              title="Operational Sales Orders"
              subtitle="Validated operational workflow (Draft -> Confirmed -> Fulfilled) with one-click invoice handoff"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search sales"
                    placeholder="Search sales by reference number..."
                    value={searchQuery}
                    onChange={(value) => {
                      setSalesPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setSalesPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
                <Select
                  aria-label="Filter sales by status"
                  value={saleStatusFilter}
                  onChange={(e) => {
                    setSalesPage(1);
                    setSaleStatusFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[140px]"
                >
                  <option value="">All statuses</option>
                  <option value="draft">Draft</option>
                  <option value="confirmed">Confirmed</option>
                  <option value="fulfilled">Fulfilled</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </div>
              <DataTable
                rows={data.sales.items}
                columns={saleColumns}
                rowKey={(s) => s.id}
                emptyTitle="No sales match filters"
                emptyDescription="Record a sale to track fulfillment and invoicing."
              />
              <Pagination
                page={salesPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.sales.total / PAGE_SIZE)
                )}
                totalItems={data.sales.total}
                pageSize={PAGE_SIZE}
                onPageChange={setSalesPage}
              />
            </PagePanel>
          )}

          {tab === "purchases" && (
            <PagePanel
              title="Procurement & Purchase Orders"
              subtitle="Track vendor procurement, receipt confirmations, and restock movements"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search purchases"
                    placeholder="Search purchases by reference number..."
                    value={searchQuery}
                    onChange={(value) => {
                      setPurchasesPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setPurchasesPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
                <Select
                  aria-label="Filter purchases by status"
                  value={purchaseStatusFilter}
                  onChange={(e) => {
                    setPurchasesPage(1);
                    setPurchaseStatusFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[140px]"
                >
                  <option value="">All statuses</option>
                  <option value="draft">Draft</option>
                  <option value="received">Received</option>
                  <option value="cancelled">Cancelled</option>
                </Select>
              </div>
              <DataTable
                rows={data.purchases.items}
                columns={purchaseColumns}
                rowKey={(p) => p.id}
                emptyTitle="No purchases recorded"
                emptyDescription="Record a vendor purchase to update inventory or procurement spend."
              />
              <Pagination
                page={purchasesPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.purchases.total / PAGE_SIZE)
                )}
                totalItems={data.purchases.total}
                pageSize={PAGE_SIZE}
                onPageChange={setPurchasesPage}
              />
            </PagePanel>
          )}

          {tab === "departments" && (
            <PagePanel
              title="Operational Departments"
              subtitle="Internal cost centers associated with ERP sales and purchases"
              action={
                canWrite ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setDeptModalOpen(true)}
                  >
                    New department
                  </Button>
                ) : null
              }
            >
              {data.departments.length === 0 ? (
                <EmptyState
                  icon={<Building2 className="h-5 w-5" aria-hidden="true" />}
                  title="No departments configured"
                  description="Add operational departments such as Sales, Production, or Procurement."
                />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {data.departments.map((d) => (
                    <div
                      key={d.id}
                      className="flex items-center justify-between rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-4"
                    >
                      <div>
                        <p className="text-sm font-bold text-[var(--nbos-ink-primary)]">
                          {d.name}
                        </p>
                        <p className="nbos-mono mt-0.5 text-xs text-[var(--nbos-ink-muted)]">
                          {d.code}
                        </p>
                      </div>
                      <Badge tone={d.is_active ? "success" : "neutral"}>
                        {d.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </PagePanel>
          )}
        </>
      )}

      {/* Dialogs */}
      <CreateProductDialog
        open={productModalOpen}
        orgId={orgId}
        defaultCurrency={currency}
        canViewCost={canViewCost}
        onClose={() => setProductModalOpen(false)}
        onCreated={reload}
      />
      <CreateCustomerDialog
        open={customerModalOpen}
        orgId={orgId}
        onClose={() => setCustomerModalOpen(false)}
        onCreated={reload}
      />
      {vendorModalTarget !== null && (
        <VendorFormDialog
          open={vendorModalTarget !== null}
          orgId={orgId}
          vendor={vendorModalTarget === "new" ? null : vendorModalTarget}
          onClose={() => setVendorModalTarget(null)}
          onSaved={reload}
        />
      )}
      <CreateSaleDialog
        open={saleModalOpen}
        orgId={orgId}
        customers={data.lookupCustomers}
        products={data.lookupProducts}
        onClose={() => setSaleModalOpen(false)}
        onCreated={reload}
      />
      <CreatePurchaseDialog
        open={purchaseModalOpen}
        orgId={orgId}
        vendors={data.lookupVendors}
        products={data.lookupProducts}
        onClose={() => setPurchaseModalOpen(false)}
        onCreated={reload}
      />

      <Dialog
        open={deptModalOpen}
        onClose={() => setDeptModalOpen(false)}
        title="New Department"
      >
        <form onSubmit={handleCreateDept} className="space-y-4">
          <FormField
            label="Department code"
            htmlFor="dept-code"
            hint="Uppercase letters, digits, _ or -"
            required
          >
            <Input
              id="dept-code"
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
              placeholder="OPS"
              required
            />
          </FormField>
          <FormField label="Department name" htmlFor="dept-name" required>
            <Input
              id="dept-name"
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              placeholder="Operations & Fulfillment"
              required
            />
          </FormField>
          <ValidationMessage message={deptError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDeptModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={creatingDept}>
              Add department
            </Button>
          </div>
        </form>
      </Dialog>
      </div>
    </AppShell>
  );
}
