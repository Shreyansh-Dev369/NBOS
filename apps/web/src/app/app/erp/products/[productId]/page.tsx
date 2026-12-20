"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowUpDown, Edit3 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { ERPProductDetailRead } from "@/lib/types";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  Textarea,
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

export default function ProductDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="erp_core"
      moduleName="ERP Core"
      permission="erp_core.read"
      loadingLabel="Loading catalog item..."
    >
      <ProductDetailInner />
    </ModuleAccessGuard>
  );
}

function ProductDetailInner() {
  const params = useParams<{ productId: string }>();
  const { activeOrgId, hasPermission } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const productId = params.productId;

  const canWrite = hasPermission("erp_core.write");
  const canViewCost = canWrite || hasPermission("finance.read");

  const [editOpen, setEditOpen] = useState(false);
  const [stockOpen, setStockOpen] = useState(false);

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [unit, setUnit] = useState("unit");
  const [unitPrice, setUnitPrice] = useState("0.00");
  const [costPrice, setCostPrice] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [description, setDescription] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [qtyDelta, setQtyDelta] = useState("0");
  const [adjNotes, setAdjNotes] = useState("");
  const [adjError, setAdjError] = useState<string | null>(null);
  const [adjusting, setAdjusting] = useState(false);

  const { data: product, loading, error, reload } =
    useAsyncResource<ERPProductDetailRead | null>(
      () =>
        apiFetch<ERPProductDetailRead>(
          `/api/v1/organizations/${orgId}/erp/products/${productId}`
        ),
      null,
      Boolean(orgId && productId),
      [orgId, productId]
    );

  const openEditModal = () => {
    if (!product) return;
    setName(product.name);
    setCategory(product.category);
    setUnit(product.unit ?? "unit");
    setUnitPrice(product.unit_price);
    setCostPrice(product.cost_price ?? "");
    setIsActive(product.is_active);
    setDescription(product.description);
    setEditError(null);
    setEditOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setEditError(null);
    setSaving(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/erp/products/${product.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            category: category.trim(),
            unit: unit.trim(),
            description: description.trim(),
            unit_price: unitPrice.trim(),
            ...(canViewCost
              ? { cost_price: costPrice.trim() ? costPrice.trim() : null }
              : {}),
            is_active: isActive,
          }),
        }
      );
      setEditOpen(false);
      toast.success("Catalog item updated", name.trim());
      reload();
    } catch (err) {
      setEditError(
        err instanceof ApiClientError ? err.message : "Could not update item."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (e: FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setAdjError(null);
    setAdjusting(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/erp/products/${product.id}/adjust-stock`,
        {
          method: "POST",
          body: JSON.stringify({
            quantity_delta: qtyDelta.trim(),
            notes: adjNotes.trim(),
          }),
        }
      );
      setStockOpen(false);
      setQtyDelta("0");
      setAdjNotes("");
      toast.success("Stock adjusted", "Inventory balance updated.");
      reload();
    } catch (err) {
      setAdjError(
        err instanceof ApiClientError ? err.message : "Could not adjust stock."
      );
    } finally {
      setAdjusting(false);
    }
  };

  if (loading && !product) {
    return (
      <AppShell title="Catalog Item">
        <LoadingState label="Loading catalog item..." />
      </AppShell>
    );
  }
  if (error || !product) {
    return (
      <AppShell title="Catalog Item">
        <ErrorState
          title="Product unavailable"
          message={error ?? "Product could not be loaded."}
          onRetry={reload}
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      title={product.name}
      subtitle={`${product.sku} · ${product.category} · ${
        product.item_type
      } per ${product.unit ?? "unit"}`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={product.is_active ? "success" : "neutral"}>
            {product.is_active ? "Active" : "Inactive"}
          </Badge>
          {canWrite && (
            <>
              {product.track_inventory && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    setAdjError(null);
                    setStockOpen(true);
                  }}
                >
                  <ArrowUpDown className="h-3.5 w-3.5" aria-hidden="true" />
                  Adjust stock
                </Button>
              )}
              <Button size="sm" onClick={openEditModal}>
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit item
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="space-y-6">

      <div className="grid gap-6 lg:grid-cols-3">
        <PagePanel title="Catalog Specification">
          <dl className="space-y-3 text-xs">
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Selling Price</dt>
              <dd className="nbos-mono mt-0.5 text-sm font-bold text-[var(--nbos-ink-primary)]">
                {formatMoney(product.unit_price, product.currency)}
              </dd>
            </div>
            {canViewCost && (
              <div>
                <dt className="text-[var(--nbos-ink-muted)]">Unit Cost Price</dt>
                <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                  {product.cost_price !== null && product.cost_price !== undefined
                    ? formatMoney(product.cost_price, product.currency)
                    : "Not specified"}
                </dd>
              </div>
            )}
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Inventory Tracking</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {product.track_inventory
                  ? `${formatDecimalString(product.stock_quantity, 2)} ${
                      product.unit ?? "unit"
                    } on hand`
                  : "Not inventory-tracked"}
              </dd>
            </div>
          </dl>
          {product.description && (
            <div className="mt-4 border-t border-[var(--nbos-border-subtle)] pt-3">
              <p className="text-xs font-semibold text-[var(--nbos-ink-muted)]">
                Description
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--nbos-ink-secondary)]">
                {product.description}
              </p>
            </div>
          )}
        </PagePanel>

        <PagePanel
          title="Inventory Movement Log"
          subtitle="Audit history of manual adjustments, confirmed sales, and received purchases"
          className="lg:col-span-2"
        >
          {product.movements.length === 0 ? (
            <p className="text-xs text-[var(--nbos-ink-muted)]">
              No stock movements recorded yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {product.movements.map((m) => (
                <li
                  key={m.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge tone="neutral">{m.movement_type}</Badge>
                      <span className="font-medium text-[var(--nbos-ink-primary)]">
                        {m.notes || m.reference_type}
                      </span>
                    </div>
                    <p className="nbos-mono mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                      {formatDisplayDateTime(m.created_at)}
                    </p>
                  </div>
                  <span
                    className={`nbos-mono font-bold ${
                      m.quantity_delta.startsWith("-")
                        ? "text-[var(--nbos-danger)]"
                        : "text-[var(--nbos-success)]"
                    }`}
                  >
                    {m.quantity_delta.startsWith("-") ? "" : "+"}
                    {formatDecimalString(m.quantity_delta, 2)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </PagePanel>
      </div>

      <PagePanel title="Recent Sales Using This Item">
        {product.recent_sales.length === 0 ? (
          <p className="text-xs text-[var(--nbos-ink-muted)]">
            No sales orders recorded for this catalog item yet.
          </p>
        ) : (
          <ul className="space-y-2.5">
            {product.recent_sales.map((s) => (
              <li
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
                    {s.customer_name} · {formatDisplayDate(s.sale_date)} · Qty{" "}
                    {formatDecimalString(s.quantity, 2)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="nbos-mono font-semibold">
                    {formatMoney(s.total_amount, product.currency)}
                  </span>
                  <Badge tone={getStatusBadgeTone(s.status)}>{s.status}</Badge>
                </div>
              </li>
            ))}
          </ul>
        )}
      </PagePanel>

      <Dialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title={`Edit ${product.sku}`}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Name" htmlFor="ep-name" required>
              <Input
                id="ep-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Category" htmlFor="ep-cat">
              <Input
                id="ep-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              />
            </FormField>
            <FormField label="Unit" htmlFor="ep-unit">
              <Input
                id="ep-unit"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
              />
            </FormField>
            <FormField label="Selling price" htmlFor="ep-price" required>
              <Input
                id="ep-price"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                required
              />
            </FormField>
            {canViewCost && (
              <FormField label="Cost price" htmlFor="ep-cost">
                <Input
                  id="ep-cost"
                  value={costPrice}
                  onChange={(e) => setCostPrice(e.target.value)}
                />
              </FormField>
            )}
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--nbos-ink-primary)]">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
            />
            Catalog item active
          </label>
          <FormField label="Description" htmlFor="ep-desc">
            <Textarea
              id="ep-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </FormField>
          <ValidationMessage message={editError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save item
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={stockOpen}
        onClose={() => setStockOpen(false)}
        title="Adjust Stock Balance"
        description="Positive numbers add stock; negative numbers deduct stock."
      >
        <form onSubmit={handleAdjustStock} className="space-y-4">
          <FormField label="Quantity delta" htmlFor="stk-delta" required>
            <Input
              id="stk-delta"
              value={qtyDelta}
              onChange={(e) => setQtyDelta(e.target.value)}
              placeholder="e.g. 25 or -5"
              required
            />
          </FormField>
          <FormField label="Audit note" htmlFor="stk-note" required>
            <Input
              id="stk-note"
              value={adjNotes}
              onChange={(e) => setAdjNotes(e.target.value)}
              placeholder="Cycle count reconciliation"
              required
            />
          </FormField>
          <ValidationMessage message={adjError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setStockOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={adjusting}>
              Apply adjustment
            </Button>
          </div>
        </form>
      </Dialog>
      </div>
    </AppShell>
  );
}
