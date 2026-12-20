"use client";

import { useState, type FormEvent } from "react";
import { Plus, RefreshCw } from "lucide-react";
import {
  ModuleAccessGuard,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

type WhTab = "sites" | "stock" | "transfers";

interface WarehouseRow {
  id: string;
  code: string;
  name: string;
  warehouse_type: string;
  city: string;
  country: string;
  is_default: boolean;
}

interface StockRow {
  id: string;
  warehouse_code: string;
  warehouse_name: string;
  product_sku: string;
  product_name: string;
  on_hand_qty: string;
  reserved_qty: string;
  damaged_qty: string;
  in_transit_qty: string;
  available_qty: string;
}

interface TransferRow {
  id: string;
  transfer_number: string;
  source_warehouse_name: string;
  destination_warehouse_name: string;
  status: string;
  items: { id: string; product_sku: string; requested_qty: string; dispatched_qty: string; received_qty: string; discrepancy_qty: string }[];
}

interface WhBundle {
  warehouses: WarehouseRow[];
  stock: StockRow[];
  transfers: TransferRow[];
}

export default function WarehousePage() {
  return (
    <ModuleAccessGuard
      moduleCode="warehouse"
      moduleName="Warehouse Management"
      permission="warehouse.read"
      loadingLabel="Loading warehouses..."
    >
      <WarehousePageInner />
    </ModuleAccessGuard>
  );
}

function WarehousePageInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const [tab, setTab] = useState<WhTab>("sites");
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", city: "", country: "", warehouse_type: "fulfillment" });
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<WhBundle>(
    async () => {
      const [warehouses, stock, transfers] = await Promise.all([
        apiFetch<WarehouseRow[]>(`/api/v1/organizations/${orgId}/warehouses`),
        apiFetch<StockRow[]>(`/api/v1/organizations/${orgId}/warehouses/stock-levels`),
        apiFetch<TransferRow[]>(`/api/v1/organizations/${orgId}/warehouses/transfers`),
      ]);
      return { warehouses, stock, transfers };
    },
    { warehouses: [], stock: [], transfers: [] },
    Boolean(orgId),
    [orgId]
  );

  const handleCreateWh = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/warehouses`, {
        method: "POST",
        body: JSON.stringify(form),
      });
      setModalOpen(false);
      setForm({ code: "", name: "", city: "", country: "", warehouse_type: "fulfillment" });
      setMsg("Warehouse created.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Failed to create warehouse.");
    }
  };

  const handleTransferStep = async (tr: TransferRow, step: "approve" | "dispatch" | "receive" | "complete") => {
    if (!orgId) return;
    setErr(null);
    try {
      const body =
        step === "receive"
          ? JSON.stringify({
              items: tr.items.map((i) => ({
                item_id: i.id,
                received_qty: i.dispatched_qty,
                damaged_qty: "0.000",
              })),
            })
          : undefined;
      await apiFetch(`/api/v1/organizations/${orgId}/warehouses/transfers/${tr.id}/${step}`, {
        method: "POST",
        body,
      });
      setMsg(`Transfer ${tr.transfer_number} transitioned (${step}).`);
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Transfer step failed.");
    }
  };

  return (
    <AppShell
      title="Warehouse Management"
      subtitle="Multi-warehouse locations, site stock balances, and traceable inter-warehouse stock transfers (manual workflow; no barcode hardware connected)."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {hasPermission("warehouse.write") && (
            <Button size="sm" onClick={() => setModalOpen(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Warehouse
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
          <LoadingState label="Loading warehouses..." />
        ) : (
          <>
            <SectionTabs<WhTab>
              value={tab}
              onChange={setTab}
              tabs={[
                { code: "sites", label: "Warehouses", count: data.warehouses.length },
                { code: "stock", label: "Site Stock Levels", count: data.stock.length },
                { code: "transfers", label: "Stock Transfers", count: data.transfers.length },
              ]}
            />

            {tab === "sites" && (
              <PagePanel title="Warehouse Sites" padded={false}>
                {data.warehouses.length === 0 ? (
                  <div className="p-6">
                    <EmptyState title="No warehouses configured" description="Create your primary fulfillment warehouse to track site balances." />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Code</th>
                          <th className="px-4 py-3">Name</th>
                          <th className="px-4 py-3">Type</th>
                          <th className="px-4 py-3">Location</th>
                          <th className="px-4 py-3">Default</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.warehouses.map((w) => (
                          <tr key={w.id}>
                            <td className="nbos-mono px-4 py-3 font-medium">{w.code}</td>
                            <td className="px-4 py-3 font-semibold">{w.name}</td>
                            <td className="px-4 py-3">{w.warehouse_type}</td>
                            <td className="px-4 py-3">{[w.city, w.country].filter(Boolean).join(", ") || "—"}</td>
                            <td className="px-4 py-3">{w.is_default ? <Badge tone="accent">Default</Badge> : "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PagePanel>
            )}

            {tab === "stock" && (
              <PagePanel title="Per-Warehouse Stock Balances" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Warehouse</th>
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3">On Hand</th>
                        <th className="px-4 py-3">Reserved</th>
                        <th className="px-4 py-3">Damaged</th>
                        <th className="px-4 py-3">In Transit</th>
                        <th className="px-4 py-3">Available</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.stock.map((s) => (
                        <tr key={s.id}>
                          <td className="px-4 py-3 font-medium">{s.warehouse_name}</td>
                          <td className="nbos-mono px-4 py-3">{s.product_sku}</td>
                          <td className="nbos-num px-4 py-3">{s.on_hand_qty}</td>
                          <td className="nbos-num px-4 py-3">{s.reserved_qty}</td>
                          <td className="nbos-num px-4 py-3">{s.damaged_qty}</td>
                          <td className="nbos-num px-4 py-3">{s.in_transit_qty}</td>
                          <td className="nbos-num px-4 py-3 font-semibold">{s.available_qty}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "transfers" && (
              <PagePanel title="Inter-Warehouse Transfers (Requested → Approved → Dispatched → Received → Completed)" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Transfer #</th>
                        <th className="px-4 py-3">Route</th>
                        <th className="px-4 py-3">Items</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Next Stage</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.transfers.map((tr) => (
                        <tr key={tr.id}>
                          <td className="nbos-mono px-4 py-3 font-medium">{tr.transfer_number}</td>
                          <td className="px-4 py-3">
                            {tr.source_warehouse_name} → {tr.destination_warehouse_name}
                          </td>
                          <td className="nbos-mono px-4 py-3">
                            {tr.items.map((i) => `${i.product_sku} (${i.requested_qty})`).join(", ")}
                          </td>
                          <td className="px-4 py-3">
                            <Badge tone={getStatusBadgeTone(tr.status)}>{tr.status}</Badge>
                          </td>
                          <td className="px-4 py-3">
                            {tr.status === "requested" && hasPermission("warehouse.approve") && (
                              <Button size="sm" variant="secondary" onClick={() => void handleTransferStep(tr, "approve")}>
                                Approve
                              </Button>
                            )}
                            {tr.status === "approved" && hasPermission("warehouse.write") && (
                              <Button size="sm" variant="secondary" onClick={() => void handleTransferStep(tr, "dispatch")}>
                                Dispatch
                              </Button>
                            )}
                            {tr.status === "dispatched" && hasPermission("warehouse.write") && (
                              <Button size="sm" variant="secondary" onClick={() => void handleTransferStep(tr, "receive")}>
                                Confirm Receipt
                              </Button>
                            )}
                            {tr.status === "received" && hasPermission("warehouse.approve") && (
                              <Button size="sm" onClick={() => void handleTransferStep(tr, "complete")}>
                                Complete
                              </Button>
                            )}
                            {tr.status === "completed" && <Badge tone="success">Done</Badge>}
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

      <Dialog open={modalOpen} title="Create Warehouse" onClose={() => setModalOpen(false)}>
        <form onSubmit={(e) => void handleCreateWh(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Code" required>
              <Input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="WH-MAIN" />
            </FormField>
            <FormField label="Type">
              <Select value={form.warehouse_type} onChange={(e) => setForm({ ...form, warehouse_type: e.target.value })}>
                <option value="fulfillment">Fulfillment</option>
                <option value="raw_material">Raw Material</option>
                <option value="retail">Retail</option>
                <option value="staging">Staging</option>
              </Select>
            </FormField>
          </div>
          <FormField label="Name" required>
            <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="City">
              <Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
            </FormField>
            <FormField label="Country">
              <Input value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit">Create Warehouse</Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
