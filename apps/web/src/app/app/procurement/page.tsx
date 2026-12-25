"use client";

import { useState, type FormEvent } from "react";
import { CheckCircle2, Download, FileText, Plus, RefreshCw, Upload } from "lucide-react";
import {
  ModuleAccessGuard,
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, Input, Select, Textarea } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch, downloadAuthenticatedFile } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

type ProcTab = "suppliers" | "prs" | "rfqs" | "pos" | "invoices" | "grns" | "returns";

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
  vendor_id: string;
  vendor_name: string;
  warehouse_name: string | null;
  order_date: string;
  expected_delivery_date: string | null;
  currency: string;
  total_amount: string;
  status: string;
  items: {
    id: string;
    product_id: string | null;
    description: string;
    quantity: string;
    received_qty: string;
    unit_cost: string;
  }[];
}

interface RFQRow {
  id: string;
  rfq_number: string;
  title: string;
  purchase_request_id: string | null;
  due_date: string | null;
  status: string;
  notes: string;
  quotation_count: number;
}

interface QuotationRow {
  id: string;
  rfq_id: string;
  vendor_id: string;
  vendor_name: string;
  quote_reference: string;
  currency: string;
  total_amount: string;
  valid_until: string | null;
  lead_time_days: number;
  status: string;
  notes: string;
}

interface SupplierDocRow {
  id: string;
  vendor_id: string;
  title: string;
  category: string;
  filename: string;
  file_size_bytes: number;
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
  rfqs: RFQRow[];
  quotations: QuotationRow[];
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
  const [rfqModal, setRfqModal] = useState(false);
  const [rfqForm, setRfqForm] = useState({
    title: "",
    due_date: "",
    description: "",
    quantity: "10",
    notes: "",
  });
  const [quoteModal, setQuoteModal] = useState(false);
  const [quoteForm, setQuoteForm] = useState({
    rfq_id: "",
    vendor_id: "",
    quote_reference: "",
    currency: "USD",
    lead_time_days: "7",
    description: "",
    quantity: "10",
    unit_cost: "20.00",
    notes: "",
  });
  const [compareRfqId, setCompareRfqId] = useState<string>("");
  const [retModal, setRetModal] = useState(false);
  const [retForm, setRetForm] = useState({
    purchase_order_id: "",
    product_id: "",
    quantity: "1",
    reason: "",
  });
  const [docVendor, setDocVendor] = useState<SupplierRow | null>(null);
  const [vendorDocs, setVendorDocs] = useState<SupplierDocRow[]>([]);
  const [docTitle, setDocTitle] = useState("");
  const [docCategory, setDocCategory] = useState("contract");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docInputKey, setDocInputKey] = useState(0);
  const [docLoading, setDocLoading] = useState(false);
  const [supplierSearch, setSupplierSearch] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<ProcBundle>(
    async () => {
      const [suppliers, prs, rfqs, quotations, pos, invoices, grns, returns] = await Promise.all([
        apiFetch<SupplierRow[]>(`/api/v1/organizations/${orgId}/procurement/suppliers`),
        apiFetch<PRRow[]>(`/api/v1/organizations/${orgId}/procurement/purchase-requests`),
        apiFetch<RFQRow[]>(`/api/v1/organizations/${orgId}/procurement/rfqs`),
        apiFetch<QuotationRow[]>(`/api/v1/organizations/${orgId}/procurement/quotations`),
        apiFetch<PORow[]>(`/api/v1/organizations/${orgId}/procurement/purchase-orders`),
        apiFetch<SupInvRow[]>(`/api/v1/organizations/${orgId}/procurement/supplier-invoices`),
        apiFetch<GRNRow[]>(`/api/v1/organizations/${orgId}/procurement/goods-receipts`),
        apiFetch<ReturnRow[]>(`/api/v1/organizations/${orgId}/procurement/returns`),
      ]);
      return { suppliers, prs, rfqs, quotations, pos, invoices, grns, returns };
    },
    { suppliers: [], prs: [], rfqs: [], quotations: [], pos: [], invoices: [], grns: [], returns: [] },
    Boolean(orgId),
    [orgId]
  );

  const openSupplierDocs = async (s: SupplierRow) => {
    if (!orgId) return;
    setDocVendor(s);
    setDocLoading(true);
    setErr(null);
    try {
      const docs = await apiFetch<SupplierDocRow[]>(
        `/api/v1/organizations/${orgId}/procurement/suppliers/${s.vendor_id}/documents`
      );
      setVendorDocs(docs);
    } catch (e2) {
      setVendorDocs([]);
      setErr(e2 instanceof ApiClientError ? e2.message : "Failed to load supplier documents.");
    } finally {
      setDocLoading(false);
    }
  };

  const handleUploadSupplierDoc = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !docVendor || !docFile) return;
    setErr(null);
    try {
      const fd = new FormData();
      fd.append("file", docFile);
      fd.append("title", docTitle || docFile.name);
      fd.append("category", docCategory);
      await apiFetch(
        `/api/v1/organizations/${orgId}/procurement/suppliers/${docVendor.vendor_id}/documents`,
        { method: "POST", body: fd }
      );
      setDocTitle("");
      setDocFile(null);
      setDocInputKey((k) => k + 1);
      setMsg("Supplier document uploaded securely.");
      await openSupplierDocs(docVendor);
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Supplier document upload failed.");
    }
  };

  const handleDownloadSupplierDoc = async (doc: SupplierDocRow) => {
    if (!orgId) return;
    setErr(null);
    try {
      await downloadAuthenticatedFile(
        `/api/v1/organizations/${orgId}/procurement/supplier-documents/${doc.id}/download`,
        doc.filename
      );
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Document download failed.");
    }
  };

  const handleCreateRFQ = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/procurement/rfqs`, {
        method: "POST",
        body: JSON.stringify({
          title: rfqForm.title,
          due_date: rfqForm.due_date || null,
          notes: rfqForm.notes,
          items: [{ description: rfqForm.description, quantity: rfqForm.quantity }],
        }),
      });
      setRfqModal(false);
      setRfqForm({ title: "", due_date: "", description: "", quantity: "10", notes: "" });
      setMsg("RFQ created.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Failed to create RFQ.");
    }
  };

  const handleCreateQuotation = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/procurement/quotations`, {
        method: "POST",
        body: JSON.stringify({
          rfq_id: quoteForm.rfq_id,
          vendor_id: quoteForm.vendor_id,
          quote_reference: quoteForm.quote_reference,
          currency: quoteForm.currency,
          lead_time_days: Number(quoteForm.lead_time_days) || 7,
          notes: quoteForm.notes,
          items: [
            {
              description: quoteForm.description,
              quantity: quoteForm.quantity,
              unit_cost: quoteForm.unit_cost,
            },
          ],
        }),
      });
      setQuoteModal(false);
      setMsg("Supplier quotation recorded.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Failed to record quotation.");
    }
  };

  const handleSelectQuotation = async (q: QuotationRow) => {
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/procurement/quotations/${q.id}/select`, {
        method: "POST",
      });
      setMsg(`Selected ${q.vendor_name} for RFQ award. Other bids marked rejected.`);
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Supplier selection failed.");
    }
  };

  const handleCreateReturn = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/procurement/returns`, {
        method: "POST",
        body: JSON.stringify({
          purchase_order_id: retForm.purchase_order_id,
          reason: retForm.reason,
          items: [{ product_id: retForm.product_id, quantity: retForm.quantity }],
        }),
      });
      setRetModal(false);
      setRetForm({ purchase_order_id: "", product_id: "", quantity: "1", reason: "" });
      setMsg("Purchase return processed and inventory adjusted.");
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Purchase return failed.");
    }
  };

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
                { code: "rfqs", label: "RFQs & Quotes", count: data.rfqs.length },
                { code: "pos", label: "Purchase Orders", count: data.pos.length },
                { code: "invoices", label: "Supplier Invoices", count: data.invoices.length },
                { code: "grns", label: "Goods Receipts", count: data.grns.length },
                { code: "returns", label: "Returns", count: data.returns.length },
              ]}
            />

            {tab === "suppliers" && (
              <PagePanel
                title="Suppliers & Actual Performance (Shared ERP Vendors)"
                action={
                  <Input
                    aria-label="Filter suppliers"
                    placeholder="Search code, name..."
                    value={supplierSearch}
                    onChange={(e) => setSupplierSearch(e.target.value)}
                    className="h-8 w-48 text-xs"
                  />
                }
                padded={false}
              >
                {(() => {
                  const visibleSuppliers = data.suppliers.filter((s) => {
                    const q = supplierSearch.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      s.vendor_code.toLowerCase().includes(q) ||
                      s.vendor_name.toLowerCase().includes(q) ||
                      s.category.toLowerCase().includes(q)
                    );
                  });
                  if (visibleSuppliers.length === 0) {
                    return (
                      <div className="p-6">
                        <EmptyState
                          title="No suppliers"
                          description="Add vendors in ERP Core or clear your search filter."
                        />
                      </div>
                    );
                  }
                  return (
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
                          <th className="px-4 py-3">Docs</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                        {visibleSuppliers.map((s) => (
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
                            <td className="px-4 py-3">
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => void openSupplierDocs(s)}
                              >
                                <FileText className="h-3 w-3" aria-hidden="true" />
                                Docs
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  );
                })()}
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

            {tab === "rfqs" && (
              <div className="space-y-4">
                <PagePanel
                  title="Requests for Quotation (RFQ)"
                  action={
                    hasPermission("procurement.write") ? (
                      <div className="flex flex-wrap gap-2">
                        {data.rfqs.length > 0 && data.suppliers.length > 0 && (
                          <Button size="sm" variant="secondary" onClick={() => setQuoteModal(true)}>
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Add Quotation
                          </Button>
                        )}
                        <Button size="sm" onClick={() => setRfqModal(true)}>
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          New RFQ
                        </Button>
                      </div>
                    ) : undefined
                  }
                  padded={false}
                >
                  {data.rfqs.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        title="No RFQs created"
                        description="Create an RFQ to collect and compare supplier quotations."
                      />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                          <tr>
                            <th className="px-4 py-3">RFQ #</th>
                            <th className="px-4 py-3">Title</th>
                            <th className="px-4 py-3">Due</th>
                            <th className="px-4 py-3">Quotes</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Compare</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                          {data.rfqs.map((rfq) => (
                            <tr key={rfq.id}>
                              <td className="nbos-mono px-4 py-3 font-medium">{rfq.rfq_number}</td>
                              <td className="px-4 py-3 font-semibold">{rfq.title}</td>
                              <td className="nbos-mono px-4 py-3">{rfq.due_date || "—"}</td>
                              <td className="nbos-num px-4 py-3">{rfq.quotation_count}</td>
                              <td className="px-4 py-3">
                                <Badge tone={getStatusBadgeTone(rfq.status)}>{rfq.status}</Badge>
                              </td>
                              <td className="px-4 py-3">
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  onClick={() => setCompareRfqId(compareRfqId === rfq.id ? "" : rfq.id)}
                                >
                                  {compareRfqId === rfq.id ? "Show All" : "Compare Bids"}
                                </Button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </PagePanel>

                <PagePanel
                  title={
                    compareRfqId
                      ? `Quotation Comparison — ${data.rfqs.find((r) => r.id === compareRfqId)?.rfq_number ?? ""}`
                      : "Supplier Quotations (Sorted Lowest Total First)"
                  }
                  padded={false}
                >
                  {(() => {
                    const visible = data.quotations
                      .filter((q) => !compareRfqId || q.rfq_id === compareRfqId)
                      .slice()
                      .sort((a, b) => Number(a.total_amount) - Number(b.total_amount));
                    if (visible.length === 0) {
                      return (
                        <div className="p-6">
                          <EmptyState
                            title="No supplier quotations"
                            description="Enter supplier quotes against an open RFQ to compare pricing and lead times."
                          />
                        </div>
                      );
                    }
                    const bestByRfq = new Map<string, number>();
                    for (const q of visible) {
                      const amt = Number(q.total_amount);
                      const prev = bestByRfq.get(q.rfq_id);
                      if (prev === undefined || amt < prev) {
                        bestByRfq.set(q.rfq_id, amt);
                      }
                    }
                    const rfqNumMap = new Map(data.rfqs.map((r) => [r.id, r.rfq_number]));
                    return (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                            <tr>
                              <th className="px-4 py-3">Supplier</th>
                              <th className="px-4 py-3">RFQ / Quote Ref</th>
                              <th className="px-4 py-3">Total Amount</th>
                              <th className="px-4 py-3">Lead Time</th>
                              <th className="px-4 py-3">Status</th>
                              <th className="px-4 py-3">Selection</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                            {visible.map((q) => {
                              const isBestForRfq =
                                Number(q.total_amount) === bestByRfq.get(q.rfq_id);
                              return (
                              <tr key={q.id}>
                                <td className="px-4 py-3 font-semibold">
                                  {q.vendor_name}{" "}
                                  {isBestForRfq && (
                                    <Badge tone="success">Lowest</Badge>
                                  )}
                                </td>
                                <td className="nbos-mono px-4 py-3">
                                  {rfqNumMap.get(q.rfq_id) ?? "—"}
                                  {q.quote_reference ? ` · ${q.quote_reference}` : ""}
                                </td>
                                <td className="nbos-num px-4 py-3 font-semibold">
                                  {formatMoney(q.total_amount, q.currency)}
                                </td>
                                <td className="nbos-num px-4 py-3">{q.lead_time_days}d</td>
                                <td className="px-4 py-3">
                                  <Badge tone={getStatusBadgeTone(q.status)}>{q.status}</Badge>
                                </td>
                                <td className="px-4 py-3">
                                  {q.status === "selected" ? (
                                    <Badge tone="success">
                                      <CheckCircle2 className="mr-1 h-3 w-3" aria-hidden="true" />
                                      Awarded
                                    </Badge>
                                  ) : hasPermission("procurement.approve") &&
                                    q.status === "submitted" ? (
                                    <Button
                                      size="sm"
                                      variant="secondary"
                                      onClick={() => void handleSelectQuotation(q)}
                                    >
                                      Select Supplier
                                    </Button>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                              </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </PagePanel>
              </div>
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
              <PagePanel
                title="Purchase Returns"
                subtitle="Atomically records supplier returns and adjusts inventory."
                action={
                  hasPermission("procurement.write") &&
                  data.pos.some((p) =>
                    ["partially_received", "received", "closed"].includes(p.status)
                  ) ? (
                    <Button size="sm" onClick={() => setRetModal(true)}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      New Return
                    </Button>
                  ) : undefined
                }
                padded={false}
              >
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

      <Dialog open={rfqModal} title="Create RFQ" onClose={() => setRfqModal(false)}>
        <form onSubmit={(e) => void handleCreateRFQ(e)} className="space-y-4">
          <FormField label="Title" required>
            <Input
              required
              value={rfqForm.title}
              onChange={(e) => setRfqForm({ ...rfqForm, title: e.target.value })}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Item Description" required>
              <Input
                required
                value={rfqForm.description}
                onChange={(e) => setRfqForm({ ...rfqForm, description: e.target.value })}
              />
            </FormField>
            <FormField label="Quantity" required>
              <Input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={rfqForm.quantity}
                onChange={(e) => setRfqForm({ ...rfqForm, quantity: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Due Date">
            <Input
              type="date"
              value={rfqForm.due_date}
              onChange={(e) => setRfqForm({ ...rfqForm, due_date: e.target.value })}
            />
          </FormField>
          <FormField label="Notes">
            <Textarea
              value={rfqForm.notes}
              onChange={(e) => setRfqForm({ ...rfqForm, notes: e.target.value })}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setRfqModal(false)}>Cancel</Button>
            <Button type="submit">Create RFQ</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={quoteModal} title="Enter Supplier Quotation" onClose={() => setQuoteModal(false)}>
        <form onSubmit={(e) => void handleCreateQuotation(e)} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="RFQ (Open)" required>
              <Select
                required
                value={quoteForm.rfq_id}
                onChange={(e) => setQuoteForm({ ...quoteForm, rfq_id: e.target.value })}
              >
                <option value="">Select open RFQ...</option>
                {data.rfqs
                  .filter((r) => r.status === "open")
                  .map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.rfq_number} — {r.title}
                    </option>
                  ))}
              </Select>
            </FormField>
            <FormField label="Supplier" required>
              <Select
                required
                value={quoteForm.vendor_id}
                onChange={(e) => setQuoteForm({ ...quoteForm, vendor_id: e.target.value })}
              >
                <option value="">Select supplier...</option>
                {data.suppliers.map((s) => (
                  <option key={s.vendor_id} value={s.vendor_id}>
                    {s.vendor_code} — {s.vendor_name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Quote Reference">
              <Input
                value={quoteForm.quote_reference}
                onChange={(e) => setQuoteForm({ ...quoteForm, quote_reference: e.target.value })}
              />
            </FormField>
            <FormField label="Lead Time (Days)">
              <Input
                type="number"
                min={0}
                value={quoteForm.lead_time_days}
                onChange={(e) => setQuoteForm({ ...quoteForm, lead_time_days: e.target.value })}
              />
            </FormField>
          </div>
          <FormField label="Line Item Description" required>
            <Input
              required
              value={quoteForm.description}
              onChange={(e) => setQuoteForm({ ...quoteForm, description: e.target.value })}
            />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Quantity" required>
              <Input
                type="number"
                step="0.001"
                required
                value={quoteForm.quantity}
                onChange={(e) => setQuoteForm({ ...quoteForm, quantity: e.target.value })}
              />
            </FormField>
            <FormField label="Unit Cost" required>
              <Input
                type="number"
                step="0.01"
                required
                value={quoteForm.unit_cost}
                onChange={(e) => setQuoteForm({ ...quoteForm, unit_cost: e.target.value })}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setQuoteModal(false)}>Cancel</Button>
            <Button type="submit">Save Quotation</Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={retModal} title="Process Purchase Return" onClose={() => setRetModal(false)}>
        <form onSubmit={(e) => void handleCreateReturn(e)} className="space-y-4">
          <FormField label="Purchase Order (With Receipts)" required>
            <Select
              required
              value={retForm.purchase_order_id}
              onChange={(e) => {
                const po = data.pos.find((p) => p.id === e.target.value);
                const firstProd =
                  po?.items.find((i) => i.product_id && Number(i.received_qty) > 0)?.product_id ??
                  "";
                setRetForm({ ...retForm, purchase_order_id: e.target.value, product_id: firstProd });
              }}
            >
              <option value="">Select received PO...</option>
              {data.pos
                .filter((p) => ["partially_received", "received", "closed"].includes(p.status))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.po_number} — {p.vendor_name}
                  </option>
                ))}
            </Select>
          </FormField>
          <FormField label="Tracked Product from PO" required>
            <Select
              required
              value={retForm.product_id}
              onChange={(e) => setRetForm({ ...retForm, product_id: e.target.value })}
            >
              <option value="">Select product...</option>
              {(data.pos.find((p) => p.id === retForm.purchase_order_id)?.items ?? [])
                .filter((it) => Boolean(it.product_id) && Number(it.received_qty) > 0)
                .map((it) => (
                  <option key={it.id} value={it.product_id ?? ""}>
                    {it.description} (Received: {it.received_qty})
                  </option>
                ))}
            </Select>
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Return Quantity" required>
              <Input
                type="number"
                step="0.001"
                min="0.001"
                required
                value={retForm.quantity}
                onChange={(e) => setRetForm({ ...retForm, quantity: e.target.value })}
              />
            </FormField>
            <FormField label="Reason" required>
              <Input
                required
                minLength={2}
                placeholder="Damaged on arrival"
                value={retForm.reason}
                onChange={(e) => setRetForm({ ...retForm, reason: e.target.value })}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setRetModal(false)}>Cancel</Button>
            <Button type="submit">Process Return</Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={docVendor !== null}
        title={docVendor ? `Supplier Documents — ${docVendor.vendor_code} (${docVendor.vendor_name})` : ""}
        size="lg"
        onClose={() => setDocVendor(null)}
      >
        {docVendor && (
          <div className="space-y-4 text-xs">
            {docLoading ? (
              <LoadingState label="Loading supplier documents..." />
            ) : vendorDocs.length === 0 ? (
              <EmptyState title="No supplier documents" description="Upload vendor contracts, certifications, or tax records (max 5 MB)." />
            ) : (
              <div className="space-y-2">
                {vendorDocs.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3"
                  >
                    <div>
                      <p className="font-semibold">{d.title}</p>
                      <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                        {d.filename} · {d.category} · {(d.file_size_bytes / 1024).toFixed(1)} KB
                      </p>
                    </div>
                    <Button size="sm" variant="secondary" onClick={() => void handleDownloadSupplierDoc(d)}>
                      <Download className="h-3 w-3" aria-hidden="true" />
                      Download
                    </Button>
                  </div>
                ))}
              </div>
            )}
            {hasPermission("procurement.write") && (
              <form
                onSubmit={(e) => void handleUploadSupplierDoc(e)}
                className="space-y-3 border-t border-[var(--nbos-border-subtle)] pt-4"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <FormField label="Title" required>
                    <Input required value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
                  </FormField>
                  <FormField label="Category">
                    <Select value={docCategory} onChange={(e) => setDocCategory(e.target.value)}>
                      <option value="contract">Contract</option>
                      <option value="certificate">Certificate</option>
                      <option value="compliance">Compliance</option>
                      <option value="general">General</option>
                    </Select>
                  </FormField>
                </div>
                <FormField label="Document File (max 5 MB)" required>
                  <input
                    key={docInputKey}
                    type="file"
                    required
                    onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                    className="block w-full text-xs text-[var(--nbos-ink-secondary)]"
                  />
                </FormField>
                <div className="flex justify-end">
                  <Button type="submit" size="sm" disabled={!docFile}>
                    <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                    Upload Document
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}
      </Dialog>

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
