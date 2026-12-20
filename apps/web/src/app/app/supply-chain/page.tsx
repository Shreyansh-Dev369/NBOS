"use client";

import { useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  ModuleAccessGuard,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

interface SCOverview {
  open_purchase_orders: number;
  delayed_purchase_orders: number;
  incoming_units_on_order: string;
  in_transit_shipments: number;
  low_stock_skus: number;
  active_warehouse_transfers: number;
  open_exceptions: number;
  tracking_disclaimer: string;
}

interface ShipmentRow {
  id: string;
  shipment_ref: string;
  po_number: string | null;
  carrier_name: string;
  tracking_number: string;
  tracking_source: string;
  status: string;
  expected_date: string | null;
  delivered_date: string | null;
}

interface ExceptionRow {
  id: string;
  exception_type: string;
  severity: string;
  title: string;
  status: string;
  resolution_notes: string;
}

export default function SupplyChainPage() {
  return (
    <ModuleAccessGuard
      moduleCode="supply_chain"
      moduleName="Supply Chain"
      permission="supply_chain.read"
      loadingLabel="Loading supply chain visibility..."
    >
      <SupplyChainInner />
    </ModuleAccessGuard>
  );
}

function SupplyChainInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const [tab, setTab] = useState<"shipments" | "exceptions">("shipments");
  const [err, setErr] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource(
    async () => {
      const [overview, shipments, exceptions] = await Promise.all([
        apiFetch<SCOverview>(`/api/v1/organizations/${orgId}/supply-chain/overview`),
        apiFetch<ShipmentRow[]>(`/api/v1/organizations/${orgId}/supply-chain/shipments`),
        apiFetch<ExceptionRow[]>(`/api/v1/organizations/${orgId}/supply-chain/exceptions`),
      ]);
      return { overview, shipments, exceptions };
    },
    { overview: null as SCOverview | null, shipments: [] as ShipmentRow[], exceptions: [] as ExceptionRow[] },
    Boolean(orgId),
    [orgId]
  );

  const resolveExc = async (id: string) => {
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/supply-chain/exceptions/${id}/resolve`, {
        method: "POST",
        body: JSON.stringify({ status: "resolved", resolution_notes: "Resolved via Supply Chain Console" }),
      });
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Resolution failed.");
    }
  };

  return (
    <AppShell
      title="Supply Chain Operations"
      subtitle="Incoming purchase order visibility, warehouse transfers, reorder risks, and operational exceptions."
      actions={
        <Button variant="secondary" size="sm" onClick={reload}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Refresh
        </Button>
      }
    >
      <div className="space-y-6">
        {data.overview && (
          <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-slate)] px-4 py-2.5 text-xs text-[var(--nbos-ink-secondary)]">
            <strong className="font-semibold text-[var(--nbos-ink-primary)]">Tracking Source:</strong>{" "}
            {data.overview.tracking_disclaimer}
          </div>
        )}
        {(err || error) && <ErrorState message={err ?? error ?? ""} onRetry={reload} />}
        {loading ? (
          <LoadingState label="Loading supply chain overview..." />
        ) : (
          <>
            {data.overview && (
              <MetricStrip
                items={[
                  { label: "Open POs", value: data.overview.open_purchase_orders },
                  {
                    label: "Delayed POs",
                    value: data.overview.delayed_purchase_orders,
                    tone: data.overview.delayed_purchase_orders > 0 ? "danger" : "success",
                  },
                  { label: "Incoming Units", value: data.overview.incoming_units_on_order, tone: "accent" },
                  { label: "Open Exceptions", value: data.overview.open_exceptions, tone: "warning" },
                ]}
              />
            )}

            <SectionTabs
              value={tab}
              onChange={(v) => setTab(v as "shipments" | "exceptions")}
              tabs={[
                { code: "shipments", label: "Internal Shipments", count: data.shipments.length },
                { code: "exceptions", label: "Exceptions", count: data.exceptions.length },
              ]}
            />

            {tab === "shipments" && (
              <PagePanel title="Recorded Delivery Updates (Manual / Internal)" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Ref #</th>
                        <th className="px-4 py-3">PO #</th>
                        <th className="px-4 py-3">Carrier / Tracking</th>
                        <th className="px-4 py-3">Source</th>
                        <th className="px-4 py-3">Expected</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.shipments.map((s) => (
                        <tr key={s.id}>
                          <td className="nbos-mono px-4 py-3 font-medium">{s.shipment_ref}</td>
                          <td className="nbos-mono px-4 py-3">{s.po_number || "—"}</td>
                          <td className="px-4 py-3">{s.carrier_name || "—"} {s.tracking_number ? `· ${s.tracking_number}` : ""}</td>
                          <td className="px-4 py-3"><Badge tone="neutral">{s.tracking_source}</Badge></td>
                          <td className="nbos-mono px-4 py-3">{s.expected_date || "—"}</td>
                          <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(s.status)}>{s.status}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "exceptions" && (
              <PagePanel title="Operational Exceptions" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Title</th>
                        <th className="px-4 py-3">Severity</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.exceptions.map((ex) => (
                        <tr key={ex.id}>
                          <td className="nbos-mono px-4 py-3">{ex.exception_type}</td>
                          <td className="px-4 py-3 font-semibold">{ex.title}</td>
                          <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(ex.severity)}>{ex.severity}</Badge></td>
                          <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(ex.status)}>{ex.status}</Badge></td>
                          <td className="px-4 py-3">
                            {ex.status !== "resolved" && hasPermission("supply_chain.write") ? (
                              <Button size="sm" variant="secondary" onClick={() => void resolveExc(ex.id)}>
                                Resolve
                              </Button>
                            ) : "—"}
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
    </AppShell>
  );
}
