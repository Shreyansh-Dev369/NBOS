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
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";

interface MktSummary {
  total_campaigns: number;
  active_campaigns: number;
  total_budget: string;
  total_expenses: string;
  attributed_leads: number;
  converted_leads: number;
  won_deal_value: string;
  currency: string;
  integration_disclaimer: string;
}

interface CampaignRow {
  id: string;
  code: string;
  name: string;
  objective: string;
  channel: string;
  status: string;
  budget_amount: string;
  spent_amount: string;
  remaining_budget: string;
  currency: string;
  attributed_leads: number;
  converted_leads: number;
  won_deal_value: string;
}

interface AttributionRow {
  id: string;
  campaign_name: string;
  lead_name: string;
  lead_status: string;
  deal_title: string | null;
  touch_type: string;
}

export default function MarketingPage() {
  return (
    <ModuleAccessGuard
      moduleCode="marketing"
      moduleName="Marketing"
      permission="marketing.read"
      loadingLabel="Loading marketing workspace..."
    >
      <MarketingInner />
    </ModuleAccessGuard>
  );
}

function MarketingInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const [tab, setTab] = useState<"campaigns" | "attributions">("campaigns");
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState({ name: "", objective: "", channel: "multi_channel", budget_amount: "5000.00" });
  const [err, setErr] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource(
    async () => {
      const [summary, campaigns, attributions] = await Promise.all([
        apiFetch<MktSummary>(`/api/v1/organizations/${orgId}/marketing/summary`),
        apiFetch<CampaignRow[]>(`/api/v1/organizations/${orgId}/marketing/campaigns`),
        apiFetch<AttributionRow[]>(`/api/v1/organizations/${orgId}/marketing/attributions`),
      ]);
      return { summary, campaigns, attributions };
    },
    { summary: null as MktSummary | null, campaigns: [] as CampaignRow[], attributions: [] as AttributionRow[] },
    Boolean(orgId),
    [orgId]
  );

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId) return;
    setErr(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/marketing/campaigns`, {
        method: "POST",
        body: JSON.stringify({ ...form, status: "active" }),
      });
      setModal(false);
      setForm({ name: "", objective: "", channel: "multi_channel", budget_amount: "5000.00" });
      reload();
    } catch (e2) {
      setErr(e2 instanceof ApiClientError ? e2.message : "Failed to create campaign.");
    }
  };

  return (
    <AppShell
      title="Marketing Management"
      subtitle="Campaign planning, budgets, expenses, and CRM lead-to-deal attribution."
      actions={
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={reload}>
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            Refresh
          </Button>
          {hasPermission("marketing.write") && (
            <Button size="sm" onClick={() => setModal(true)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New Campaign
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">
        {data.summary && (
          <div className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-tint-slate)] px-4 py-2.5 text-xs text-[var(--nbos-ink-secondary)]">
            <strong className="font-semibold text-[var(--nbos-ink-primary)]">Channels:</strong>{" "}
            {data.summary.integration_disclaimer}
          </div>
        )}
        {(err || error) && <ErrorState message={err ?? error ?? ""} onRetry={reload} />}
        {loading ? (
          <LoadingState label="Loading marketing data..." />
        ) : (
          <>
            {data.summary && (
              <MetricStrip
                items={[
                  { label: "Active Campaigns", value: data.summary.active_campaigns },
                  { label: "Recorded Spend", value: formatMoney(data.summary.total_expenses, data.summary.currency), tone: "warning" },
                  { label: "Attributed Leads", value: data.summary.attributed_leads, tone: "accent" },
                  { label: "Won Deal Value", value: formatMoney(data.summary.won_deal_value, data.summary.currency), tone: "success" },
                ]}
              />
            )}

            <SectionTabs
              value={tab}
              onChange={(v) => setTab(v as "campaigns" | "attributions")}
              tabs={[
                { code: "campaigns", label: "Campaigns", count: data.campaigns.length },
                { code: "attributions", label: "CRM Attribution", count: data.attributions.length },
              ]}
            />

            {tab === "campaigns" && (
              <PagePanel title="Campaigns & Live CRM Performance" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Code</th>
                        <th className="px-4 py-3">Campaign</th>
                        <th className="px-4 py-3">Channel</th>
                        <th className="px-4 py-3">Budget / Spend</th>
                        <th className="px-4 py-3">Leads (Conv.)</th>
                        <th className="px-4 py-3">Won Value</th>
                        <th className="px-4 py-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.campaigns.map((c) => (
                        <tr key={c.id}>
                          <td className="nbos-mono px-4 py-3">{c.code}</td>
                          <td className="px-4 py-3">
                            <p className="font-semibold">{c.name}</p>
                            <p className="text-[11px] text-[var(--nbos-ink-muted)]">{c.objective || "—"}</p>
                          </td>
                          <td className="px-4 py-3">{c.channel}</td>
                          <td className="nbos-num px-4 py-3">
                            {formatMoney(c.spent_amount, c.currency)} / {formatMoney(c.budget_amount, c.currency)}
                          </td>
                          <td className="nbos-num px-4 py-3">{c.attributed_leads} ({c.converted_leads})</td>
                          <td className="nbos-num px-4 py-3 font-semibold text-[var(--nbos-success)]">
                            {formatMoney(c.won_deal_value, c.currency)}
                          </td>
                          <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(c.status)}>{c.status}</Badge></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </PagePanel>
            )}

            {tab === "attributions" && (
              <PagePanel title="Lead & Deal Attribution" padded={false}>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[11px] uppercase tracking-[0.04em] text-[var(--nbos-ink-muted)]">
                      <tr>
                        <th className="px-4 py-3">Campaign</th>
                        <th className="px-4 py-3">CRM Lead</th>
                        <th className="px-4 py-3">Lead Status</th>
                        <th className="px-4 py-3">Deal</th>
                        <th className="px-4 py-3">Touch</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--nbos-border-subtle)]">
                      {data.attributions.map((a) => (
                        <tr key={a.id}>
                          <td className="px-4 py-3 font-semibold">{a.campaign_name}</td>
                          <td className="px-4 py-3">{a.lead_name}</td>
                          <td className="px-4 py-3"><Badge tone={getStatusBadgeTone(a.lead_status)}>{a.lead_status}</Badge></td>
                          <td className="px-4 py-3">{a.deal_title || "—"}</td>
                          <td className="nbos-mono px-4 py-3">{a.touch_type}</td>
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

      <Dialog open={modal} title="Create Campaign" onClose={() => setModal(false)}>
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <FormField label="Campaign Name" required>
            <Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </FormField>
          <FormField label="Objective">
            <Input value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} />
          </FormField>
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Channel">
              <Select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })}>
                <option value="multi_channel">Multi-Channel</option>
                <option value="content">Content</option>
                <option value="events">Events</option>
                <option value="search">Search</option>
                <option value="social">Social</option>
                <option value="email">Email (Manual tracking)</option>
              </Select>
            </FormField>
            <FormField label="Budget Amount">
              <Input type="number" step="0.01" value={form.budget_amount} onChange={(e) => setForm({ ...form, budget_amount: e.target.value })} />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModal(false)}>Cancel</Button>
            <Button type="submit">Create Campaign</Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
