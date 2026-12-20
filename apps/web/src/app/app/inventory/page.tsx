"use client";

import { useState, type FormEvent } from "react";
import { Plus, RefreshCw } from "lucide-react";
import {
  ModuleAccessGuard,
  formatDisplayDateTime,
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

type InvTab = "items" | "movements" | "reservations" | "reconciliations";

interface InvSummary {
  tracked_skus: number;
  total_on_hand_units: string;
  total_reserved_units: string;
  total_damaged_units: string;
  total_available_units: string;
  low_stock_count: number;
  active_reservations: number;
  estimated_stock_value: string | null;
}

interface InvItem {
  product_id: string;
  sku: string;
  name: string;
  category: string;
  unit: string;
  on_hand_qty: string;
  reserved_qty: string;
  damaged_qty: string;
  in_transit_qty: string;
  available_qty: string;
  reorder_point: string;
  stock_value: string | null;
  below_reorder: boolean;
}

interface InvMovement {
  id: string;
  product_sku: string;
  product_name: string;
  warehouse_name: string | null;
  movement_type: string;
  stock_bucket: string;
  quantity_delta: string;
  balance_after: string | null;
  source_module: string;
  reference_type: string;
  reference_id: string;
  notes: string;
  created_at: string;
}

interface InvReservation {
  id: string;
  product_sku: string;
  product_name: string;
  warehouse_name: string;
  quantity: string;
  reference_type: string;
  reference_id: string;
  status: string;
}

interface InvReconciliation {
  id: string;
  reference_number: string;
  warehouse_name: string;
  reconciliation_date: string;
  status: string;
  items: { id: string; product_sku: string; system_qty: string; counted_qty: string; variance_qty: string }[];
}

interface InvBundle {
  summary: InvSummary | null;
  items: InvItem[];
  movements: InvMovement[];
  reservations: InvReservation[];
  reconciliations: InvReconciliation[];
}

export default function InventoryPage() {
  return (
    <ModuleAccessGuard
      moduleCode="inventory"
      moduleName="Inventory Management"
      permission="inventory.read"
      loadingLabel="Loading inventory workspace..."
    >
      <InventoryPageInner />
    </ModuleAccessGuard>
  );
}

function InventoryPageInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const [tab, setTab] = useState<InvTab>("items");
  const [mvOpen, setMvOpen] = useState(false);
  const [mvForm, setMvForm] = useState({
    product_id: "",
    movement_type: "manual_adjustment",
    quantity_delta: "1",
    notes: "",
  });
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<InvBundle>(
    async () => {
      const [summary, items, movements, reservations, reconciliations] = await Promise.all([
        apiFetch<InvSummary>(`/api/v1/organizations/${orgId}/inventory/summary`),
        apiFetch<InvItem[]>(`/api/v1/organizations/${orgId}/inventory/items`),
        apiFetch<InvMovement[]>(`/api/v1/organizations/${orgId}/inventory/movements`),
        apiFetch<InvReservation[]>(`/api/v1/organizations/${orgId}/inventory/reservations`),
        apiFetch<InvReconciliation[]>(`/api/v1/organizations/${orgId}/inventory/reconciliations`),
      ]);
      return { summary, items, movements, reservations, reconciliations };
    },
    { summary: null, items: [], movements: [], reservations: [], reconciliations: [] },
    Boolean(orgId),
    [orgId]
  );

  const handleRecordMovement = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/inventory/movements`, {
        method: "POST",
        body: JSON.stringify({
          ...mvForm,
          idempotency_key: `ui-mv-${Date.now()}`,
        }),
      });
      setMvOpen(false);
      setMsg("Stock movement posted transactionally.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Stock movement failed.");
    }
  };

  const handleRelease = async (id: string, fulfill: boolean) => {
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/inventory/reservations/${id}/release?fulfill=${fulfill}`,
        { method: "POST" }
      );
      setMsg(fulfill ? "Reservation fulfilled and stock deducted." : "Reservation released.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Reservation action failed.");
    }
  };

  const handlePostRec = async (id: string) => {
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/inventory/reconciliations/${id}/post`, {
        method: "POST",
      });
      setMsg("Reconciliation variances posted to stock ledger.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Post failed.");
    }
  };

  return (
    <AppShell
      title="Inventory Management"
      subtitle="Transaction-safe SKU stock ledger, reservations, damaged buckets, reorder monitoring, and reconciliations."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {hasPermission("inventory.write") && (
            <Button size="sm" onClick={() => setMvOpen(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Record Movement
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {(err || error) && <ErrorState message={err ?? error ?? ""} onRetry={reload} />}
        {msg && (
          <div role="status" className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-success-border)] bg-[var(--nbos-success-tint)] px-4 py-2 text-xs font-medium text-[var(--nbos-success)]">
            {msg}
          </div>
        )}
        {loading ? (
          <LoadingState label="Loading inventory data..." />
        ) : (
          <>
            {data.summary && (
              <MetricStrip
                items={[
                  { label: "Tracked SKUs", value: data.summary.tracked_skus },
                  { label: "Available Units", value: data.summary.total_available_units, tone: "success" },
                  { label: "Low Stock Alerts", value: data.summary.low_stock_count, tone: data.summary.low_stock_count > 0 ? "danger" : "default" },
                  {
                    label: "Stock Valuation",
                    value:
                      data.summary.estimated_stock_value !== null
                        ? formatMoney(data.summary.estimated_stock_value)
                        : "Restricted",
                    tone: "accent",
                  },
                ]}
              />
            )}

            <SectionTabs<InvTab>
              value={tab}
              onChange={setTab}
              tabs={[
                { code: "items", label: "Stock Health", count: data.items.length },
                { code: "movements", label: "Movements", count: data.movements.length },
                { code: "reservations", label: "Reservations", count: data.reservations.length },
                { code: "reconciliations", label: "Reconciliations", count: data.reconciliations.length },
              ]}
            />

            {tab === "items" && (
              <PagePanel title="SKU Stock Health" padded={false}>
                {data.items.length === 0 ? (
                  <div className="p-6">
                    <EmptyState title="No inventory-tracked SKUs" description="Enable inventory tracking on products in ERP Core." />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">SKU</th>
                          <th className="px-4 py-3">Product</th>
                          <th className="px-4 py-3">On Hand</th>
                          <th className="px-4 py-3">Reserved</th>
                          <th className="px-4 py-3">Damaged</th>
                          <th className="px-4 py-3">In Transit</th>
                          <th className="px-4 py-3">Available</th>
                          <th className="px-4 py-3">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.items.map((it) => (
                          <tr key={it.product_id}>
                            <td className="nbos-mono px-4 py-3 font-medium">{it.sku}</td>
                            <td className="px-4 py-3 font-semibold">{it.name}</td>
                            <td className="nbos-num px-4 py-3">{it.on_hand_qty}</td>
                            <td className="nbos-num px-4 py-3">{it.reserved_qty}</td>
                            <td className="nbos-num px-4 py-3">{it.damaged_qty}</td>
                            <td className="nbos-num px-4 py-3">{it.in_transit_qty}</td>
                            <td className="nbos-num px-4 py-3 font-semibold">{it.available_qty}</td>
                            <td className="px-4 py-3">
                              {it.below_reorder ? (
                                <Badge tone="danger">Below Reorder ({it.reorder_point})</Badge>
                              ) : (
                                <Badge tone="success">Healthy</Badge>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PagePanel>
            )}

            {tab === "movements" && (
              <PagePanel title="Stock Movement Ledger" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Timestamp</th>
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Delta</th>
                        <th className="px-4 py-3">Balance After</th>
                        <th className="px-4 py-3">Source</th>
                        <th className="px-4 py-3">Warehouse</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.movements.map((mv) => (
                        <tr key={mv.id}>
                          <td className="nbos-mono px-4 py-3 text-[var(--nbos-ink-muted)]">
                            {formatDisplayDateTime(mv.created_at)}
                          </td>
                          <td className="nbos-mono px-4 py-3 font-medium">{mv.product_sku}</td>
                          <td className="px-4 py-3">{mv.movement_type.replaceAll("_", " ")}</td>
                          <td className="nbos-num px-4 py-3 font-semibold">{mv.quantity_delta}</td>
                          <td className="nbos-num px-4 py-3">{mv.balance_after ?? "—"}</td>
                          <td className="nbos-mono px-4 py-3">
                            {mv.source_module} {mv.reference_id ? `· ${mv.reference_id}` : ""}
                          </td>
                          <td className="px-4 py-3">{mv.warehouse_name || "Global"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "reservations" && (
              <PagePanel title="Active & Past Reservations" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">Warehouse</th>
                        <th className="px-4 py-3">Qty</th>
                        <th className="px-4 py-3">Reference</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.reservations.map((r) => (
                        <tr key={r.id}>
                          <td className="nbos-mono px-4 py-3">{r.product_sku}</td>
                          <td className="px-4 py-3">{r.warehouse_name}</td>
                          <td className="nbos-num px-4 py-3">{r.quantity}</td>
                          <td className="nbos-mono px-4 py-3">{r.reference_id || r.reference_type}</td>
                          <td className="px-4 py-3">
                            <Badge tone={getStatusBadgeTone(r.status)}>{r.status}</Badge>
                          </td>
                          <td className="px-4 py-3">
                            {r.status === "active" && hasPermission("inventory.write") ? (
                              <div className="flex gap-1.5">
                                <Button size="sm" variant="secondary" onClick={() => void handleRelease(r.id, true)}>
                                  Fulfill
                                </Button>
                                <Button size="sm" variant="ghost" onClick={() => void handleRelease(r.id, false)}>
                                  Release
                                </Button>
                              </div>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "reconciliations" && (
              <PagePanel title="Stock Reconciliations" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Ref #</th>
                        <th className="px-4 py-3">Warehouse</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Lines</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.reconciliations.map((rec) => (
                        <tr key={rec.id}>
                          <td className="nbos-mono px-4 py-3">{rec.reference_number}</td>
                          <td className="px-4 py-3">{rec.warehouse_name}</td>
                          <td className="nbos-mono px-4 py-3">{rec.reconciliation_date}</td>
                          <td className="nbos-num px-4 py-3">{rec.items.length}</td>
                          <td className="px-4 py-3">
                            <Badge tone={getStatusBadgeTone(rec.status)}>{rec.status}</Badge>
                          </td>
                          <td className="px-4 py-3">
                            {rec.status === "draft" && hasPermission("inventory.write") ? (
                              <Button size="sm" variant="secondary" onClick={() => void handlePostRec(rec.id)}>
                                Post Adjustments
                              </Button>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}
          </>
        )}
      </div>

      <Dialog open={mvOpen} title="Record Stock Movement" onClose={() => setMvOpen(false)}>
        <form onSubmit={(e) => void handleRecordMovement(e)} className="space-y-4">
          <FormField label="SKU / Product" required>
            <Select required value={mvForm.product_id} onChange={(e) => setMvForm({ ...mvForm, product_id: e.target.value })}>
              <option value="">Select product...</option>
              {data.items.map((it) => (
                <option key={it.product_id} value={it.product_id}>
                  {it.sku} — {it.name} (On hand: {it.on_hand_qty})
                </option>
              ))}
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Movement Type" required>
              <Select
                value={mvForm.movement_type}
                onChange={(e) => setMvForm({ ...mvForm, movement_type: e.target.value })}
              >
                <option value="opening_stock">Opening Stock</option>
                <option value="purchase_receipt">Purchase Receipt</option>
                <option value="manual_adjustment">Manual Adjustment</option>
                <option value="sales_deduction">Sales Deduction</option>
                <option value="return">Return</option>
                <option value="damaged">Damaged</option>
              </Select>
            </FormField>
            <FormField label="Quantity Delta" required>
              <Input
                type="number"
                step="0.001"
                required
                value={mvForm.quantity_delta}
                onChange={(e) => setMvForm({ ...mvForm, quantity_delta: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Notes">
            <Input value={mvForm.notes} onChange={(e) => setMvForm({ ...mvForm, notes: e.target.value })} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setMvOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Post Movement</Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
