"use client";

import { useState, type FormEvent } from "react";
import { Plus, Search } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  ERPCustomerRead,
  ERPDepartmentRead,
  ERPInventoryMovementRead,
  ERPOverviewSummary,
  ERPProductRead,
  ERPPurchaseRead,
  ERPSaleRead,
  ERPVendorRead,
  PaginatedResponse,
} from "@/lib/types";

type ErpTab =
  | "products"
  | "customers"
  | "vendors"
  | "sales"
  | "purchases"
  | "departments";

interface ErpBundle {
  summary: ERPOverviewSummary;
  products: ERPProductRead[];
  customers: ERPCustomerRead[];
  vendors: ERPVendorRead[];
  sales: ERPSaleRead[];
  purchases: ERPPurchaseRead[];
  departments: ERPDepartmentRead[];
}

const INITIAL_ERP: ErpBundle = {
  summary: {
    products_count: 0,
    customers_count: 0,
    vendors_count: 0,
    sales_count: 0,
    sales_total: "0.00",
    purchases_count: 0,
    purchases_total: "0.00",
  },
  products: [],
  customers: [],
  vendors: [],
  sales: [],
  purchases: [],
  departments: [],
};

export default function ErpCorePage() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canWrite = hasPermission("erp_core.write");

  const [tab, setTab] = useState<ErpTab>("products");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState<ErpTab | null>(null);
  const [stockTarget, setStockTarget] = useState<ERPProductRead | null>(null);
  const [movements, setMovements] = useState<ERPInventoryMovementRead[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<ErpBundle>(
    async () => {
      const q = search.trim() ? `&search=${encodeURIComponent(search.trim())}` : "";
      const [summary, prodRes, custRes, vendRes, saleRes, purRes, depts] =
        await Promise.all([
          apiFetch<ERPOverviewSummary>(`/api/v1/organizations/${orgId}/erp/summary`),
          apiFetch<PaginatedResponse<ERPProductRead>>(
            `/api/v1/organizations/${orgId}/erp/products?limit=100${q}`
          ),
          apiFetch<PaginatedResponse<ERPCustomerRead>>(
            `/api/v1/organizations/${orgId}/erp/customers?limit=100${q}`
          ),
          apiFetch<PaginatedResponse<ERPVendorRead>>(
            `/api/v1/organizations/${orgId}/erp/vendors?limit=100${q}`
          ),
          apiFetch<PaginatedResponse<ERPSaleRead>>(
            `/api/v1/organizations/${orgId}/erp/sales?limit=100`
          ),
          apiFetch<PaginatedResponse<ERPPurchaseRead>>(
            `/api/v1/organizations/${orgId}/erp/purchases?limit=100`
          ),
          apiFetch<ERPDepartmentRead[]>(
            `/api/v1/organizations/${orgId}/erp/departments`
          ),
        ]);
      return {
        summary,
        products: prodRes.items,
        customers: custRes.items,
        vendors: vendRes.items,
        sales: saleRes.items,
        purchases: purRes.items,
        departments: depts,
      };
    },
    INITIAL_ERP,
    Boolean(orgId),
    [orgId]
  );

  const openStockModal = async (product: ERPProductRead) => {
    if (!orgId) return;
    setStockTarget(product);
    try {
      const rows = await apiFetch<ERPInventoryMovementRead[]>(
        `/api/v1/organizations/${orgId}/erp/products/${product.id}/movements`
      );
      setMovements(rows);
    } catch {
      setMovements([]);
    }
  };

  const handleCreateSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!orgId || !modalOpen) return;
    const fd = new FormData(e.currentTarget);
    setSubmitting(true);
    setMutationError(null);
    try {
      if (modalOpen === "products") {
        await apiFetch(`/api/v1/organizations/${orgId}/erp/products`, {
          method: "POST",
          body: JSON.stringify({
            sku: String(fd.get("sku") || ""),
            name: String(fd.get("name") || ""),
            item_type: String(fd.get("item_type") || "product"),
            category: String(fd.get("category") || "General"),
            unit_price: String(fd.get("unit_price") || "0.00"),
            track_inventory: fd.get("track_inventory") === "on",
            stock_quantity: String(fd.get("stock_quantity") || "0.000"),
          }),
        });
      } else if (modalOpen === "customers") {
        await apiFetch(`/api/v1/organizations/${orgId}/erp/customers`, {
          method: "POST",
          body: JSON.stringify({
            name: String(fd.get("name") || ""),
            email: String(fd.get("email") || ""),
            phone: String(fd.get("phone") || ""),
            company_name: String(fd.get("company_name") || ""),
          }),
        });
      } else if (modalOpen === "vendors") {
        await apiFetch(`/api/v1/organizations/${orgId}/erp/vendors`, {
          method: "POST",
          body: JSON.stringify({
            name: String(fd.get("name") || ""),
            email: String(fd.get("email") || ""),
            category: String(fd.get("category") || "General"),
            payment_terms: String(fd.get("payment_terms") || "Net 30"),
          }),
        });
      } else if (modalOpen === "sales") {
        await apiFetch(`/api/v1/organizations/${orgId}/erp/sales`, {
          method: "POST",
          body: JSON.stringify({
            customer_id: String(fd.get("customer_id") || ""),
            product_id: String(fd.get("product_id") || "") || null,
            quantity: String(fd.get("quantity") || "1"),
            unit_price: String(fd.get("unit_price") || "0.00"),
            sale_date: String(
              fd.get("sale_date") || new Date().toISOString().slice(0, 10)
            ),
            status: String(fd.get("status") || "confirmed"),
          }),
        });
      } else if (modalOpen === "purchases") {
        await apiFetch(`/api/v1/organizations/${orgId}/erp/purchases`, {
          method: "POST",
          body: JSON.stringify({
            vendor_id: String(fd.get("vendor_id") || ""),
            product_id: String(fd.get("product_id") || "") || null,
            quantity: String(fd.get("quantity") || "1"),
            unit_cost: String(fd.get("unit_cost") || "0.00"),
            purchase_date: String(
              fd.get("purchase_date") || new Date().toISOString().slice(0, 10)
            ),
            status: String(fd.get("status") || "received"),
          }),
        });
      } else if (modalOpen === "departments") {
        await apiFetch(`/api/v1/organizations/${orgId}/erp/departments`, {
          method: "POST",
          body: JSON.stringify({
            code: String(fd.get("code") || "").toUpperCase(),
            name: String(fd.get("name") || ""),
          }),
        });
      }
      setModalOpen(null);
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Unable to save ERP record."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdjustStock = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!orgId || !stockTarget) return;
    const fd = new FormData(e.currentTarget);
    setSubmitting(true);
    setMutationError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/erp/products/${stockTarget.id}/adjust-stock`,
        {
          method: "POST",
          body: JSON.stringify({
            quantity_delta: String(fd.get("quantity_delta") || "0"),
            notes: String(fd.get("notes") || "Manual adjustment"),
          }),
        }
      );
      setStockTarget(null);
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Stock adjustment failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const productCols: TableColumn<ERPProductRead>[] = [
    {
      key: "sku",
      header: "SKU",
      render: (p) => <span className="nbos-mono text-xs">{p.sku}</span>,
    },
    {
      key: "name",
      header: "Product / Service",
      render: (p) => (
        <div>
          <p className="font-semibold">{p.name}</p>
          <p className="text-xs text-[var(--nbos-ink-muted)]">{p.category}</p>
        </div>
      ),
    },
    {
      key: "type",
      header: "Type",
      render: (p) => <Badge tone="neutral">{p.item_type}</Badge>,
    },
    {
      key: "price",
      header: "Unit Price",
      align: "right",
      render: (p) => (
        <span className="nbos-mono text-xs font-medium">
          {p.currency} {p.unit_price}
        </span>
      ),
    },
    {
      key: "stock",
      header: "Inventory",
      align: "right",
      render: (p) =>
        p.track_inventory ? (
          <button
            type="button"
            onClick={() => void openStockModal(p)}
            className="nbos-mono text-xs font-semibold text-[var(--nbos-accent)] hover:underline cursor-pointer"
          >
            {p.stock_quantity} units
          </button>
        ) : (
          <span className="text-xs text-[var(--nbos-ink-muted)]">Untracked</span>
        ),
    },
  ];

  const customerCols: TableColumn<ERPCustomerRead>[] = [
    {
      key: "code",
      header: "Code",
      render: (c) => <span className="nbos-mono text-xs">{c.customer_code}</span>,
    },
    {
      key: "name",
      header: "Customer",
      render: (c) => (
        <div>
          <p className="font-semibold">{c.name}</p>
          <p className="text-xs text-[var(--nbos-ink-muted)]">
            {c.company_name || "Individual"}
          </p>
        </div>
      ),
    },
    {
      key: "email",
      header: "Contact",
      render: (c) => <span className="text-xs">{c.email || c.phone || "—"}</span>,
    },
    {
      key: "status",
      header: "Status",
      align: "right",
      render: (c) => <Badge tone="success">{c.status}</Badge>,
    },
  ];

  const vendorCols: TableColumn<ERPVendorRead>[] = [
    {
      key: "code",
      header: "Code",
      render: (v) => <span className="nbos-mono text-xs">{v.vendor_code}</span>,
    },
    {
      key: "name",
      header: "Vendor",
      render: (v) => <span className="font-semibold">{v.name}</span>,
    },
    {
      key: "cat",
      header: "Category",
      render: (v) => <span className="text-xs">{v.category}</span>,
    },
    {
      key: "terms",
      header: "Terms",
      align: "right",
      render: (v) => <Badge tone="neutral">{v.payment_terms}</Badge>,
    },
  ];

  const saleCols: TableColumn<ERPSaleRead>[] = [
    {
      key: "ref",
      header: "Ref",
      render: (s) => <span className="nbos-mono text-xs">{s.reference_number}</span>,
    },
    {
      key: "customer",
      header: "Customer",
      render: (s) => <span className="font-semibold">{s.customer_name}</span>,
    },
    {
      key: "product",
      header: "Item",
      render: (s) => <span className="text-xs">{s.product_name || "Custom line"}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (s) => <Badge tone="accent">{s.status}</Badge>,
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      render: (s) => <span className="nbos-mono font-semibold">{s.total_amount}</span>,
    },
  ];

  const purchaseCols: TableColumn<ERPPurchaseRead>[] = [
    {
      key: "ref",
      header: "Ref",
      render: (p) => <span className="nbos-mono text-xs">{p.reference_number}</span>,
    },
    {
      key: "vendor",
      header: "Vendor",
      render: (p) => <span className="font-semibold">{p.vendor_name}</span>,
    },
    {
      key: "product",
      header: "Item",
      render: (p) => <span className="text-xs">{p.product_name || "Custom line"}</span>,
    },
    {
      key: "status",
      header: "Status",
      render: (p) => <Badge tone="success">{p.status}</Badge>,
    },
    {
      key: "total",
      header: "Total",
      align: "right",
      render: (p) => <span className="nbos-mono font-semibold">{p.total_amount}</span>,
    },
  ];

  const deptCols: TableColumn<ERPDepartmentRead>[] = [
    {
      key: "code",
      header: "Code",
      render: (d) => <span className="nbos-mono text-xs">{d.code}</span>,
    },
    {
      key: "name",
      header: "Department",
      render: (d) => <span className="font-semibold">{d.name}</span>,
    },
    {
      key: "active",
      header: "Status",
      align: "right",
      render: (d) => (
        <Badge tone={d.is_active ? "success" : "neutral"}>
          {d.is_active ? "Active" : "Inactive"}
        </Badge>
      ),
    },
  ];

  const activeError = mutationError ?? error;

  return (
    <AppShell
      title="ERP Core"
      subtitle="Canonical products, inventory ledger, customers, vendors, and operational trade records."
      actions={
        canWrite ? (
          <Button size="sm" onClick={() => setModalOpen(tab)}>
            <Plus className="h-4 w-4" />
            New {tab.slice(0, -1)}
          </Button>
        ) : null
      }
    >
      <div className="space-y-6">
        {activeError && (
          <ErrorState title="ERP operation error" message={activeError} onRetry={reload} />
        )}

        <MetricStrip
          columnsClass="sm:grid-cols-5"
          items={[
            { label: "Catalog Items", value: data.summary.products_count },
            { label: "Customers", value: data.summary.customers_count },
            { label: "Vendors", value: data.summary.vendors_count },
            {
              label: "Sales Total",
              value: data.summary.sales_total,
              tone: "accent",
            },
            {
              label: "Purchases Total",
              value: data.summary.purchases_total,
            },
          ]}
        />

        <div className="flex flex-col justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 lg:flex-row lg:items-center">
          <div className="inline-flex flex-wrap gap-1 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-surface-2)] p-1">
            {(
              [
                ["products", "Products & Services"],
                ["customers", "Customers"],
                ["vendors", "Vendors"],
                ["sales", "Sales"],
                ["purchases", "Purchases"],
                ["departments", "Departments"],
              ] as const
            ).map(([code, label]) => (
              <button
                key={code}
                type="button"
                onClick={() => setTab(code)}
                className={`nbos-focusable rounded-[var(--nbos-radius-sm)] px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  tab === code
                    ? "bg-[var(--nbos-surface-1)] text-[var(--nbos-ink-primary)] shadow-[0_1px_2px_rgba(17,19,24,0.06)]"
                    : "text-[var(--nbos-ink-secondary)] hover:text-[var(--nbos-ink-primary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--nbos-ink-muted)]" />
              <Input
                placeholder="Search catalog, customers, vendors..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") reload();
                }}
                className="h-8 w-56 pl-8 text-xs"
              />
            </div>
            <Button variant="secondary" size="sm" onClick={reload}>
              Search
            </Button>
          </div>
        </div>

        {loading ? (
          <LoadingState />
        ) : tab === "products" ? (
          <DataTable columns={productCols} rows={data.products} rowKey={(r) => r.id} />
        ) : tab === "customers" ? (
          <DataTable columns={customerCols} rows={data.customers} rowKey={(r) => r.id} />
        ) : tab === "vendors" ? (
          <DataTable columns={vendorCols} rows={data.vendors} rowKey={(r) => r.id} />
        ) : tab === "sales" ? (
          <DataTable columns={saleCols} rows={data.sales} rowKey={(r) => r.id} />
        ) : tab === "purchases" ? (
          <DataTable columns={purchaseCols} rows={data.purchases} rowKey={(r) => r.id} />
        ) : (
          <DataTable columns={deptCols} rows={data.departments} rowKey={(r) => r.id} />
        )}
      </div>

      {/* Creation Modal */}
      <Dialog
        open={Boolean(modalOpen)}
        title={`Create ${modalOpen ? modalOpen.slice(0, -1) : "record"}`}
        onClose={() => setModalOpen(null)}
      >
        <form onSubmit={(e) => void handleCreateSubmit(e)} className="space-y-4">
          {modalOpen === "products" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="SKU" htmlFor="p-sku" required>
                  <Input id="p-sku" name="sku" required placeholder="HW-100" />
                </FormField>
                <FormField label="Item Type" htmlFor="p-type">
                  <Select id="p-type" name="item_type" defaultValue="product">
                    <option value="product">Product</option>
                    <option value="service">Service</option>
                  </Select>
                </FormField>
              </div>
              <FormField label="Name" htmlFor="p-name" required>
                <Input id="p-name" name="name" required />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Category" htmlFor="p-cat">
                  <Input id="p-cat" name="category" defaultValue="General" />
                </FormField>
                <FormField label="Unit Price" htmlFor="p-price" required>
                  <Input
                    id="p-price"
                    name="unit_price"
                    type="number"
                    step="0.01"
                    required
                  />
                </FormField>
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" name="track_inventory" />
                Track physical inventory quantity
              </label>
              <FormField label="Opening Stock (if tracked)" htmlFor="p-stock">
                <Input
                  id="p-stock"
                  name="stock_quantity"
                  type="number"
                  step="0.001"
                  defaultValue="0"
                />
              </FormField>
            </>
          )}

          {modalOpen === "customers" && (
            <>
              <FormField label="Customer Name" htmlFor="c-name" required>
                <Input id="c-name" name="name" required />
              </FormField>
              <FormField label="Company" htmlFor="c-comp">
                <Input id="c-comp" name="company_name" />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Email" htmlFor="c-email">
                  <Input id="c-email" name="email" type="email" />
                </FormField>
                <FormField label="Phone" htmlFor="c-phone">
                  <Input id="c-phone" name="phone" />
                </FormField>
              </div>
            </>
          )}

          {modalOpen === "vendors" && (
            <>
              <FormField label="Vendor Name" htmlFor="v-name" required>
                <Input id="v-name" name="name" required />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Email" htmlFor="v-email">
                  <Input id="v-email" name="email" type="email" />
                </FormField>
                <FormField label="Category" htmlFor="v-cat">
                  <Input id="v-cat" name="category" defaultValue="General" />
                </FormField>
              </div>
              <FormField label="Payment Terms" htmlFor="v-terms">
                <Input id="v-terms" name="payment_terms" defaultValue="Net 30" />
              </FormField>
            </>
          )}

          {modalOpen === "sales" && (
            <>
              <FormField label="Customer" htmlFor="s-cust" required>
                <Select id="s-cust" name="customer_id" required>
                  <option value="">Select customer...</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.customer_code})
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Product / Service" htmlFor="s-prod">
                <Select id="s-prod" name="product_id">
                  <option value="">Custom line</option>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </Select>
              </FormField>
              <div className="grid gap-3 sm:grid-cols-3">
                <FormField label="Quantity" htmlFor="s-qty" required>
                  <Input
                    id="s-qty"
                    name="quantity"
                    type="number"
                    step="0.001"
                    defaultValue="1"
                    required
                  />
                </FormField>
                <FormField label="Unit Price" htmlFor="s-price" required>
                  <Input
                    id="s-price"
                    name="unit_price"
                    type="number"
                    step="0.01"
                    required
                  />
                </FormField>
                <FormField label="Date" htmlFor="s-date" required>
                  <Input
                    id="s-date"
                    name="sale_date"
                    type="date"
                    defaultValue={new Date().toISOString().slice(0, 10)}
                    required
                  />
                </FormField>
              </div>
            </>
          )}

          {modalOpen === "purchases" && (
            <>
              <FormField label="Vendor" htmlFor="pur-v" required>
                <Select id="pur-v" name="vendor_id" required>
                  <option value="">Select vendor...</option>
                  {data.vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.vendor_code})
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField label="Product" htmlFor="pur-p">
                <Select id="pur-p" name="product_id">
                  <option value="">Custom line</option>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.sku})
                    </option>
                  ))}
                </Select>
              </FormField>
              <div className="grid gap-3 sm:grid-cols-3">
                <FormField label="Quantity" htmlFor="pur-qty" required>
                  <Input
                    id="pur-qty"
                    name="quantity"
                    type="number"
                    step="0.001"
                    defaultValue="1"
                    required
                  />
                </FormField>
                <FormField label="Unit Cost" htmlFor="pur-cost" required>
                  <Input
                    id="pur-cost"
                    name="unit_cost"
                    type="number"
                    step="0.01"
                    required
                  />
                </FormField>
                <FormField label="Date" htmlFor="pur-date" required>
                  <Input
                    id="pur-date"
                    name="purchase_date"
                    type="date"
                    defaultValue={new Date().toISOString().slice(0, 10)}
                    required
                  />
                </FormField>
              </div>
            </>
          )}

          {modalOpen === "departments" && (
            <>
              <FormField label="Department Code" htmlFor="d-code" required>
                <Input id="d-code" name="code" required placeholder="OPS" />
              </FormField>
              <FormField label="Department Name" htmlFor="d-name" required>
                <Input id="d-name" name="name" required placeholder="Operations" />
              </FormField>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Save record
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Stock Adjustment & Movement History Dialog */}
      <Dialog
        open={Boolean(stockTarget)}
        title={`Inventory: ${stockTarget?.name ?? ""}`}
        description={`Current stock: ${stockTarget?.stock_quantity ?? "0"} units`}
        onClose={() => setStockTarget(null)}
      >
        <div className="space-y-4">
          {canWrite && (
            <form
              onSubmit={(e) => void handleAdjustStock(e)}
              className="space-y-3 border-b border-[var(--nbos-border-subtle)] pb-4"
            >
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Quantity Delta (+/-)" htmlFor="adj-delta" required>
                  <Input
                    id="adj-delta"
                    name="quantity_delta"
                    type="number"
                    step="0.001"
                    required
                  />
                </FormField>
                <FormField label="Reason" htmlFor="adj-notes" required>
                  <Input
                    id="adj-notes"
                    name="notes"
                    required
                    placeholder="Cycle count"
                  />
                </FormField>
              </div>
              <Button type="submit" size="sm" loading={submitting}>
                Apply stock adjustment
              </Button>
            </form>
          )}
          <div className="max-h-56 divide-y divide-[var(--nbos-border-subtle)] overflow-y-auto text-xs">
            {movements.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-2">
                <div>
                  <p className="font-semibold">
                    {m.movement_type} · {m.reference_type}
                  </p>
                  <p className="text-[var(--nbos-ink-muted)]">{m.notes}</p>
                </div>
                <span className="nbos-mono font-bold">{m.quantity_delta}</span>
              </div>
            ))}
          </div>
        </div>
      </Dialog>
    </AppShell>
  );
}
