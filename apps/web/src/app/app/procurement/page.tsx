"use client";

import { useState, type FormEvent } from "react";
import { Plus, RefreshCw } from "lucide-react";
import {
  ModuleAccessGuard,
  formatMoney,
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

type ProcTab = "suppliers" | "prs" | "pos" | "invoices" | "grns" | "returns";

interface SupplierRow {
  vendor_id: string;
  vendor_code: string;
  vendor_name: string;
  category: string;
  supplier_tier: string;
  lead_time_days: number;
  total_purchase_orders: number;
  received_purchase_orders: number;
  delayed_purchase_orders: number;
  total_spend: string;
  return_count: number;
}

interface PRRow {
  id: string;
  pr_number: string;
  title: string;
  estimated_total: string;
  currency: string;
  status: string;
}

interface PORow {
  id: string;
  po_number: string;
  vendor_name: string;
  warehouse_name: string | null;
  order_date: string;
  expected_delivery_date: string | null;
  currency: string;
  total_amount: string;
  status: string;
  items: { id: string; description: string; quantity: string; received_qty: string; unit_cost: string }[];
}

interface SupInvRow {
  id: string;
  invoice_number: string;
  vendor_name: string;
  po_number: string | null;
  due_date: string;
  currency: string;
  amount: string;
  status: string;
  finance_transaction_id: string | null;
}

interface GRNRow {
  id: string;
  grn_number: string;
  po_number: string;
  received_date: string;
}

interface ReturnRow {
  id: string;
  return_number: string;
  po_number: string;
  vendor_name: string;
  return_date: string;
  reason: string;
}

interface ProcBundle {
  suppliers: SupplierRow[];
  prs: PRRow[];
  pos: PORow[];
  invoices: SupInvRow[];
  grns: GRNRow[];
  returns: ReturnRow[];
}

export default function ProcurementPage() {
  return (
    <ModuleAccessGuard
      moduleCode="procurement"
      moduleName="Procurement & Suppliers"
      permission="procurement.read"
      loadingLabel="Loading procurement workspace..."
    >
      <ProcurementPageInner />
    </ModuleAccessGuard>
  );
}

function ProcurementPageInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const [tab, setTab] = useState<ProcTab>("suppliers");
  const [poModal, setPoModal] = useState(false);
  const [poForm, setPoForm] = useState({
    vendor_id: "",
    description: "",
    quantity: "10",
    unit_cost: "25.00",
    expected_delivery_date: "",
  });
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<ProcBundle>(
    async () => {
      const [suppliers, prs, pos, invoices, grns, returns] = await Promise.all([
        apiFetch<SupplierRow[]>(`/api/v1/organizations/${orgId}/procurement/suppliers`),
        apiFetch<PRRow[]>(`/api/v1/organizations/${orgId}/procurement/purchase-requests`),
        apiFetch<PORow[]>(`/api/v1/organizations/${orgId}/procurement/purchase-orders`),
        apiFetch<SupInvRow[]>(`/api/v1/organizations/${orgId}/procurement/supplier-invoices`),
        apiFetch<GRNRow[]>(`/api/v1/organizations/${orgId}/procurement/goods-receipts`),
        apiFetch<ReturnRow[]>(`/api/v1/organizations/${orgId}/procurement/returns`),
      ]);
      return { suppliers, prs, pos, invoices, grns, returns };
    },
    { suppliers: [], prs: [], pos: [], invoices: [], grns: [], returns: [] },
    Boolean(orgId),
    [orgId]
  );

  const handleCreatePO = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/procurement/purchase-orders`, {
        method: "POST",
        body: JSON.stringify({
          vendor_id: poForm.vendor_id,
          expected_delivery_date: poForm.expected_delivery_date || null,
          items: [
            {
              description: poForm.description,
              quantity: poForm.quantity,
              unit_cost: poForm.unit_cost,
            },
          ],
        }),
      });
      setPoModal(false);
      setMsg("Purchase order created in draft status.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Failed to create PO.");
    }
  };

  const handleApprovePO = async (poId: string) => {
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/procurement/purchase-orders/${poId}/approve`, {
        method: "POST",
      });
      setMsg("Purchase order approved.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Approval failed.");
    }
  };

  const handleReceiveFullPO = async (po: PORow) => {
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/procurement/goods-receipts`, {
        method: "POST",
        body: JSON.stringify({
          purchase_order_id: po.id,
          items: po.items.map((i) => ({
            po_item_id: i.id,
            received_qty: String(Math.max(0, Number(i.quantity) - Number(i.received_qty))),
          })),
        }),
      });
      setMsg(`Goods receipt recorded for ${po.po_number}. Inventory updated.`);
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Goods receipt failed.");
    }
  };

  const handleReconcileInvoice = async (invId: string) => {
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/procurement/supplier-invoices/${invId}/reconcile`, {
        method: "POST",
      });
      setMsg("Supplier invoice reconciled to Finance expense ledger.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Reconciliation failed.");
    }
  };

  const handleDecidePR = async (prId: string, decision: "approve" | "reject") => {
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/procurement/purchase-requests/${prId}/decide`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          rejection_reason: decision === "reject" ? "Budget review required" : "",
        }),
      });
      setMsg(`Purchase request ${decision}d.`);
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "PR decision failed.");
    }
  };

  return (
    <AppShell
      title="Procurement & Suppliers"
      subtitle="Connected workflow: Purchase Request → Approval → PO → Goods Receipt → Inventory → Supplier Invoice → Finance."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {hasPermission("procurement.write") && data.suppliers.length > 0 && (
            <Button size="sm" onClick={() => setPoModal(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New PO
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
          <LoadingState label="Loading procurement records..." />
        ) : (
          <>
            <SectionTabs<ProcTab>
              value={tab}
              onChange={setTab}
              tabs={[
                { code: "suppliers", label: "Suppliers", count: data.suppliers.length },
                { code: "prs", label: "Purchase Requests", count: data.prs.length },
                { code: "pos", label: "Purchase Orders", count: data.pos.length },
                { code: "invoices", label: "Supplier Invoices", count: data.invoices.length },
                { code: "grns", label: "Goods Receipts", count: data.grns.length },
                { code: "returns", label: "Returns", count: data.returns.length },
              ]}
            />

            {tab === "suppliers" && (
              <PagePanel title="Suppliers & Actual Performance (Shared ERP Vendors)" padded={false}>
                {data.suppliers.length === 0 ? (
                  <div className="p-6">
                    <EmptyState title="No suppliers" description="Add vendors in ERP Core to manage procurement." />
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                        <tr>
                          <th className="px-4 py-3">Code</th>
                          <th className="px-4 py-3">Supplier</th>
                          <th className="px-4 py-3">Tier</th>
                          <th className="px-4 py-3">Lead Time</th>
                          <th className="px-4 py-3">POs (Delayed)</th>
                          <th className="px-4 py-3">Returns</th>
                          <th className="px-4 py-3">Total Spend</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {data.suppliers.map((s) => (
                          <tr key={s.vendor_id}>
                            <td className="nbos-mono px-4 py-3">{s.vendor_code}</td>
                            <td className="px-4 py-3">
                              <p className="font-semibold">{s.vendor_name}</p>
                              <p className="text-[11px] text-[var(--nbos-ink-muted)]">{s.category}</p>
                            </td>
                            <td className="px-4 py-3"><Badge tone="neutral">{s.supplier_tier}</Badge></td>
                            <td className="nbos-num px-4 py-3">{s.lead_time_days}d</td>
                            <td className="nbos-num px-4 py-3">
                              {s.total_purchase_orders}{" "}
                              {s.delayed_purchase_orders > 0 && (
                                <span className="text-[var(--nbos-danger)]">({s.delayed_purchase_orders} delayed)</span>
                              )}
                            </td>
                            <td className="nbos-num px-4 py-3">{s.return_count}</td>
                            <td className="nbos-num px-4 py-3 font-semibold">{formatMoney(s.total_spend)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </PagePanel>
            )}

            {tab === "prs" && (
              <PagePanel title="Purchase Requests" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">PR #</th>
                        <th className="px-4 py-3">Title</th>
                        <th className="px-4 py-3">Est. Total</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.prs.map((pr) => (
                        <tr key={pr.id}>
                          <td className="nbos-mono px-4 py-3">{pr.pr_number}</td>
                          <td className="px-4 py-3 font-semibold">{pr.title}</td>
                          <td className="nbos-num px-4 py-3">{formatMoney(pr.estimated_total, pr.currency)}</td>
                          <td className="px-4 py-3">
                            <Badge tone={getStatusBadgeTone(pr.status)}>{pr.status.replace("_", " ")}</Badge>
                          </td>
                          <td className="px-4 py-3">
                            {pr.status === "pending_approval" && hasPermission("procurement.approve") ? (
                              <div className="flex gap-1.5">
                                <Button size="sm" variant="secondary" onClick={() => void handleDecidePR(pr.id, "approve")}>Approve</Button>
                                <Button size="sm" variant="ghost" onClick={() => void handleDecidePR(pr.id, "reject")}>Reject</Button>
                              </div>
                            ) : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "pos" && (
              <PagePanel title="Purchase Orders" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">PO #</th>
                        <th className="px-4 py-3">Supplier</th>
                        <th className="px-4 py-3">Order Date</th>
                        <th className="px-4 py-3">Total</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.pos.map((po) => (
                        <tr key={po.id}>
                          <td className="nbos-mono px-4 py-3 font-medium">{po.po_number}</td>
                          <td className="px-4 py-3">{po.vendor_name}</td>
                          <td className="nbos-mono px-4 py-3">{po.order_date}</td>
                          <td className="nbos-num px-4 py-3 font-semibold">{formatMoney(po.total_amount, po.currency)}</td>
                          <td className="px-4 py-3">
                            <Badge tone={getStatusBadgeTone(po.status)}>{po.status.replace("_", " ")}</Badge>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex gap-1.5">
                              {po.status === "draft" && hasPermission("procurement.approve") && (
                                <Button size="sm" variant="secondary" onClick={() => void handleApprovePO(po.id)}>Approve</Button>
                              )}
                              {(po.status === "approved" || po.status === "partially_received") && hasPermission("procurement.write") && (
                                <Button size="sm" onClick={() => void handleReceiveFullPO(po)}>Receive Goods</Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "invoices" && (
              <PagePanel title="Supplier Invoices & Finance Reconciliation" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Invoice #</th>
                        <th className="px-4 py-3">Supplier</th>
                        <th className="px-4 py-3">PO #</th>
                        <th className="px-4 py-3">Due</th>
                        <th className="px-4 py-3">Amount</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.invoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="nbos-mono px-4 py-3">{inv.invoice_number}</td>
                          <td className="px-4 py-3">{inv.vendor_name}</td>
                          <td className="nbos-mono px-4 py-3">{inv.po_number || "—"}</td>
                          <td className="nbos-mono px-4 py-3">{inv.due_date}</td>
                          <td className="nbos-num px-4 py-3 font-semibold">{formatMoney(inv.amount, inv.currency)}</td>
                          <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(inv.status)}>{inv.status}</Badge></td>
                          <td className="px-4 py-3">
                            {inv.status !== "reconciled" && hasPermission("procurement.approve") ? (
                              <Button size="sm" variant="secondary" onClick={() => void handleReconcileInvoice(inv.id)}>
                                Reconcile to Finance
                              </Button>
                            ) : <Badge tone="success">Ledger Posted</Badge>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "grns" && (
              <PagePanel title="Goods Receipt Notes (GRN)" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">GRN #</th>
                        <th className="px-4 py-3">PO #</th>
                        <th className="px-4 py-3">Received Date</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.grns.map((g) => (
                        <tr key={g.id}>
                          <td className="nbos-mono px-4 py-3 font-medium">{g.grn_number}</td>
                          <td className="nbos-mono px-4 py-3">{g.po_number}</td>
                          <td className="nbos-mono px-4 py-3">{g.received_date}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "returns" && (
              <PagePanel title="Purchase Returns" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Return #</th>
                        <th className="px-4 py-3">PO #</th>
                        <th className="px-4 py-3">Supplier</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Reason</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.returns.map((r) => (
                        <tr key={r.id}>
                          <td className="nbos-mono px-4 py-3">{r.return_number}</td>
                          <td className="nbos-mono px-4 py-3">{r.po_number}</td>
                          <td className="px-4 py-3">{r.vendor_name}</td>
                          <td className="nbos-mono px-4 py-3">{r.return_date}</td>
                          <td className="px-4 py-3">{r.reason}</td>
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

      <Dialog open={poModal} title="Create Purchase Order" onClose={() => setPoModal(false)}>
        <form onSubmit={(e) => void handleCreatePO(e)} className="space-y-4">
          <FormField label="Supplier" required>
            <Select required value={poForm.vendor_id} onChange={(e) => setPoForm({ ...poForm, vendor_id: e.target.value })}>
              <option value="">Select supplier...</option>
              {data.suppliers.map((s) => (
                <option key={s.vendor_id} value={s.vendor_id}>
                  {s.vendor_code} — {s.vendor_name}
                </option>
              ))}
            </Select>
          </FormField>
          <FormField label="Item Description" required>
            <Input required value={poForm.description} onChange={(e) => setPoForm({ ...poForm, description: e.target.value })} />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Quantity" required>
              <Input type="number" step="0.001" required value={poForm.quantity} onChange={(e) => setPoForm({ ...poForm, quantity: e.target.value })} />
            </FormField>
            <FormField label="Unit Cost" required>
              <Input type="number" step="0.01" required value={poForm.unit_cost} onChange={(e) => setPoForm({ ...poForm, unit_cost: e.target.value })} />
            </FormField>
          </div>
          <FormField label="Expected Delivery Date">
            <Input type="date" value={poForm.expected_delivery_date} onChange={(e) => setPoForm({ ...poForm, expected_delivery_date: e.target.value })} />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setPoModal(false)}>Cancel</Button>
            <Button type="submit">Create Draft PO</Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
