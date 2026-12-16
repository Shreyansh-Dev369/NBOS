"use client";

import Link from "next/link";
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
  CRMAnalyticsSummary,
  CRMCompanyRead,
  CRMContactRead,
  CRMDealRead,
  CRMLeadRead,
  CRMPipelineRead,
  PaginatedResponse,
} from "@/lib/types";

type CrmTab = "pipeline" | "leads" | "deals" | "contacts" | "companies";

interface CrmBundle {
  analytics: CRMAnalyticsSummary;
  pipeline: CRMPipelineRead | null;
  leads: CRMLeadRead[];
  deals: CRMDealRead[];
  contacts: CRMContactRead[];
  companies: CRMCompanyRead[];
}

const INITIAL_CRM: CrmBundle = {
  analytics: {
    total_leads: 0,
    qualified_leads: 0,
    converted_leads: 0,
    open_deals_count: 0,
    open_pipeline_value: "0.00",
    won_deals_count: 0,
    won_deals_value: "0.00",
    stages: [],
  },
  pipeline: null,
  leads: [],
  deals: [],
  contacts: [],
  companies: [],
};

export default function CrmPage() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canWrite = hasPermission("crm.write");

  const [tab, setTab] = useState<CrmTab>("pipeline");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState<"lead" | "deal" | "contact" | "company" | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<CrmBundle>(
    async () => {
      const q = search.trim() ? `&search=${encodeURIComponent(search.trim())}` : "";
      const [analytics, pipeline, leadsRes, dealsRes, contactsRes, companiesRes] =
        await Promise.all([
          apiFetch<CRMAnalyticsSummary>(
            `/api/v1/organizations/${orgId}/crm/analytics`
          ),
          apiFetch<CRMPipelineRead>(`/api/v1/organizations/${orgId}/crm/pipeline`),
          apiFetch<PaginatedResponse<CRMLeadRead>>(
            `/api/v1/organizations/${orgId}/crm/leads?limit=100${q}`
          ),
          apiFetch<PaginatedResponse<CRMDealRead>>(
            `/api/v1/organizations/${orgId}/crm/deals?limit=100${q}`
          ),
          apiFetch<PaginatedResponse<CRMContactRead>>(
            `/api/v1/organizations/${orgId}/crm/contacts?limit=100${q}`
          ),
          apiFetch<PaginatedResponse<CRMCompanyRead>>(
            `/api/v1/organizations/${orgId}/crm/companies?limit=100${q}`
          ),
        ]);
      return {
        analytics,
        pipeline,
        leads: leadsRes.items,
        deals: dealsRes.items,
        contacts: contactsRes.items,
        companies: companiesRes.items,
      };
    },
    INITIAL_CRM,
    Boolean(orgId),
    [orgId]
  );

  const moveDealStage = async (dealId: string, stageId: string) => {
    if (!orgId) return;
    setMutationError(null);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals/${dealId}`, {
        method: "PATCH",
        body: JSON.stringify({ stage_id: stageId }),
      });
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to move deal stage."
      );
    }
  };

  const handleCreate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!orgId || !modal) return;
    const fd = new FormData(e.currentTarget);
    setSubmitting(true);
    setMutationError(null);
    try {
      if (modal === "lead") {
        await apiFetch(`/api/v1/organizations/${orgId}/crm/leads`, {
          method: "POST",
          body: JSON.stringify({
            full_name: String(fd.get("full_name") || ""),
            email: String(fd.get("email") || ""),
            phone: String(fd.get("phone") || ""),
            company_name: String(fd.get("company_name") || ""),
            source: String(fd.get("source") || "inbound"),
            status: String(fd.get("status") || "new"),
          }),
        });
      } else if (modal === "deal") {
        await apiFetch(`/api/v1/organizations/${orgId}/crm/deals`, {
          method: "POST",
          body: JSON.stringify({
            title: String(fd.get("title") || ""),
            value_amount: String(fd.get("value_amount") || "0.00"),
            company_id: String(fd.get("company_id") || "") || null,
            contact_id: String(fd.get("contact_id") || "") || null,
            stage_id: String(fd.get("stage_id") || "") || null,
            expected_close_date:
              String(fd.get("expected_close_date") || "") || null,
          }),
        });
      } else if (modal === "company") {
        await apiFetch(`/api/v1/organizations/${orgId}/crm/companies`, {
          method: "POST",
          body: JSON.stringify({
            name: String(fd.get("name") || ""),
            industry: String(fd.get("industry") || ""),
            website: String(fd.get("website") || ""),
          }),
        });
      } else if (modal === "contact") {
        await apiFetch(`/api/v1/organizations/${orgId}/crm/contacts`, {
          method: "POST",
          body: JSON.stringify({
            first_name: String(fd.get("first_name") || ""),
            last_name: String(fd.get("last_name") || ""),
            email: String(fd.get("email") || ""),
            job_title: String(fd.get("job_title") || ""),
            company_id: String(fd.get("company_id") || "") || null,
          }),
        });
      }
      setModal(null);
      reload();
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to save CRM record."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const leadCols: TableColumn<CRMLeadRead>[] = [
    {
      key: "name",
      header: "Lead",
      render: (l) => (
        <div>
          <Link
            href={`/app/crm/leads/${l.id}`}
            className="font-semibold hover:text-[var(--nbos-accent)] hover:underline"
          >
            {l.full_name}
          </Link>
          <p className="text-xs text-[var(--nbos-ink-muted)]">
            {l.company_name || l.email || "No company"}
          </p>
        </div>
      ),
    },
    {
      key: "source",
      header: "Source",
      render: (l) => <Badge tone="neutral">{l.source}</Badge>,
    },
    {
      key: "status",
      header: "Status",
      render: (l) => (
        <Badge
          tone={
            l.status === "converted"
              ? "success"
              : l.status === "qualified"
                ? "accent"
                : "neutral"
          }
        >
          {l.status}
        </Badge>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      align: "right",
      render: (l) => (
        <span className="text-xs text-[var(--nbos-ink-secondary)]">
          {l.owner_name || "Unassigned"}
        </span>
      ),
    },
  ];

  const dealCols: TableColumn<CRMDealRead>[] = [
    {
      key: "title",
      header: "Deal",
      render: (d) => (
        <div>
          <Link
            href={`/app/crm/deals/${d.id}`}
            className="font-semibold hover:text-[var(--nbos-accent)] hover:underline"
          >
            {d.title}
          </Link>
          <p className="text-xs text-[var(--nbos-ink-muted)]">
            {d.company_name || d.contact_name || "Direct opportunity"}
          </p>
        </div>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      render: (d) => <Badge tone="accent">{d.stage_name}</Badge>,
    },
    {
      key: "status",
      header: "Outcome",
      render: (d) => (
        <Badge
          tone={
            d.status === "won"
              ? "success"
              : d.status === "lost"
                ? "danger"
                : "neutral"
          }
        >
          {d.status}
        </Badge>
      ),
    },
    {
      key: "val",
      header: "Value",
      align: "right",
      render: (d) => (
        <span className="nbos-mono font-semibold">
          {d.currency} {d.value_amount}
        </span>
      ),
    },
  ];

  const contactCols: TableColumn<CRMContactRead>[] = [
    {
      key: "name",
      header: "Contact",
      render: (c) => (
        <div>
          <p className="font-semibold">
            {c.first_name} {c.last_name}
          </p>
          <p className="text-xs text-[var(--nbos-ink-muted)]">
            {c.job_title || c.email || "—"}
          </p>
        </div>
      ),
    },
    {
      key: "company",
      header: "Company",
      render: (c) => <span className="text-xs">{c.company_name || "—"}</span>,
    },
    {
      key: "erp",
      header: "ERP Customer Link",
      align: "right",
      render: (c) =>
        c.erp_customer_id ? (
          <Badge tone="success">Linked to ERP</Badge>
        ) : (
          <Badge tone="neutral">Contact only</Badge>
        ),
    },
  ];

  const companyCols: TableColumn<CRMCompanyRead>[] = [
    {
      key: "name",
      header: "Company",
      render: (c) => <span className="font-semibold">{c.name}</span>,
    },
    {
      key: "industry",
      header: "Industry",
      render: (c) => <span className="text-xs">{c.industry || "—"}</span>,
    },
    {
      key: "website",
      header: "Website",
      align: "right",
      render: (c) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {c.website || "—"}
        </span>
      ),
    },
  ];

  const stages = data.pipeline?.stages ?? [];
  const activeError = mutationError ?? error;

  return (
    <AppShell
      title="CRM"
      subtitle="Leads, conversion into canonical ERP customers, deals pipeline, and shared follow-up tasks."
      actions={
        canWrite ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setModal("lead")}>
              <Plus className="h-4 w-4" />
              New lead
            </Button>
            <Button size="sm" onClick={() => setModal("deal")}>
              <Plus className="h-4 w-4" />
              New deal
            </Button>
          </div>
        ) : null
      }
    >
      <div className="space-y-6">
        {activeError && (
          <ErrorState title="CRM error" message={activeError} onRetry={reload} />
        )}

        <MetricStrip
          items={[
            {
              label: "Total Leads",
              value: data.analytics.total_leads,
              hint: `${data.analytics.qualified_leads} qualified`,
            },
            {
              label: "Converted Leads",
              value: data.analytics.converted_leads,
              tone: "success",
            },
            {
              label: "Open Pipeline",
              value: data.analytics.open_pipeline_value,
              tone: "accent",
              hint: `${data.analytics.open_deals_count} active deals`,
            },
            {
              label: "Closed Won Value",
              value: data.analytics.won_deals_value,
              tone: "success",
              hint: `${data.analytics.won_deals_count} deals won`,
            },
          ]}
        />

        {/* Workspace Controls */}
        <div className="flex flex-col justify-between gap-3 rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 lg:flex-row lg:items-center">
          <div className="inline-flex flex-wrap gap-1 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-surface-2)] p-1">
            {(
              [
                ["pipeline", "Pipeline Kanban"],
                ["leads", "Leads"],
                ["deals", "Deals"],
                ["contacts", "Contacts"],
                ["companies", "Companies"],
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

          <div className="flex flex-wrap items-center gap-2">
            {canWrite && (
              <>
                <Button size="sm" variant="ghost" onClick={() => setModal("contact")}>
                  + Contact
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setModal("company")}>
                  + Company
                </Button>
              </>
            )}
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--nbos-ink-muted)]" />
              <Input
                placeholder="Search CRM..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") reload();
                }}
                className="h-8 w-44 pl-8 text-xs"
              />
            </div>
            <Button variant="secondary" size="sm" onClick={reload}>
              Filter
            </Button>
          </div>
        </div>

        {loading ? (
          <LoadingState />
        ) : tab === "pipeline" ? (
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {stages.map((stage) => {
              const stageDeals = data.deals.filter((d) => d.stage_id === stage.id);
              const stageStat = data.analytics.stages.find(
                (s) => s.stage_id === stage.id
              );
              return (
                <div
                  key={stage.id}
                  className="flex flex-col rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)]/70"
                >
                  <div className="border-b border-[var(--nbos-border-subtle)] p-3.5">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                        {stage.name}
                      </span>
                      <span className="nbos-mono rounded bg-[var(--nbos-surface-1)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--nbos-ink-muted)]">
                        {stageDeals.length}
                      </span>
                    </div>
                    <p className="nbos-mono mt-1 text-[11px] font-medium text-[var(--nbos-ink-muted)]">
                      {stageStat?.total_value ?? "0.00"}
                    </p>
                  </div>
                  <div className="space-y-2.5 p-2.5">
                    {stageDeals.length === 0 ? (
                      <p className="py-6 text-center text-xs text-[var(--nbos-ink-muted)]">
                        No deals
                      </p>
                    ) : (
                      stageDeals.map((d) => (
                        <div
                          key={d.id}
                          className="space-y-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 shadow-[var(--nbos-shadow-card)]"
                        >
                          <Link
                            href={`/app/crm/deals/${d.id}`}
                            className="block text-xs font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                          >
                            {d.title}
                          </Link>
                          <p className="nbos-mono text-xs font-bold text-[var(--nbos-ink-primary)]">
                            {d.currency} {d.value_amount}
                          </p>
                          {d.company_name && (
                            <p className="truncate text-[11px] text-[var(--nbos-ink-muted)]">
                              {d.company_name}
                            </p>
                          )}
                          {canWrite && (
                            <Select
                              aria-label={`Move deal ${d.title}`}
                              value={d.stage_id}
                              onChange={(e) =>
                                void moveDealStage(d.id, e.target.value)
                              }
                              className="h-7 text-[11px]"
                            >
                              {stages.map((st) => (
                                <option key={st.id} value={st.id}>
                                  {st.name}
                                </option>
                              ))}
                            </Select>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : tab === "leads" ? (
          <DataTable columns={leadCols} rows={data.leads} rowKey={(r) => r.id} />
        ) : tab === "deals" ? (
          <DataTable columns={dealCols} rows={data.deals} rowKey={(r) => r.id} />
        ) : tab === "contacts" ? (
          <DataTable columns={contactCols} rows={data.contacts} rowKey={(r) => r.id} />
        ) : (
          <DataTable columns={companyCols} rows={data.companies} rowKey={(r) => r.id} />
        )}
      </div>

      <Dialog
        open={Boolean(modal)}
        title={`Create ${modal ?? ""}`}
        onClose={() => setModal(null)}
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          {modal === "lead" && (
            <>
              <FormField label="Full Name" htmlFor="l-name" required>
                <Input id="l-name" name="full_name" required />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Email" htmlFor="l-email">
                  <Input id="l-email" name="email" type="email" />
                </FormField>
                <FormField label="Company" htmlFor="l-comp">
                  <Input id="l-comp" name="company_name" />
                </FormField>
                <FormField label="Source" htmlFor="l-src">
                  <Select id="l-src" name="source" defaultValue="inbound">
                    <option value="inbound">Inbound</option>
                    <option value="website">Website</option>
                    <option value="referral">Referral</option>
                    <option value="outbound">Outbound</option>
                    <option value="partner">Partner</option>
                  </Select>
                </FormField>
                <FormField label="Status" htmlFor="l-status">
                  <Select id="l-status" name="status" defaultValue="new">
                    <option value="new">New</option>
                    <option value="contacted">Contacted</option>
                    <option value="qualified">Qualified</option>
                  </Select>
                </FormField>
              </div>
            </>
          )}

          {modal === "deal" && (
            <>
              <FormField label="Deal Title" htmlFor="d-title" required>
                <Input id="d-title" name="title" required />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Value" htmlFor="d-val" required>
                  <Input
                    id="d-val"
                    name="value_amount"
                    type="number"
                    step="0.01"
                    defaultValue="0.00"
                    required
                  />
                </FormField>
                <FormField label="Stage" htmlFor="d-stage">
                  <Select id="d-stage" name="stage_id">
                    {stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Company" htmlFor="d-comp">
                  <Select id="d-comp" name="company_id">
                    <option value="">None</option>
                    {data.companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Contact" htmlFor="d-cont">
                  <Select id="d-cont" name="contact_id">
                    <option value="">None</option>
                    {data.contacts.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.first_name} {c.last_name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>
              <FormField label="Expected Close Date" htmlFor="d-close">
                <Input id="d-close" name="expected_close_date" type="date" />
              </FormField>
            </>
          )}

          {modal === "company" && (
            <>
              <FormField label="Company Name" htmlFor="co-name" required>
                <Input id="co-name" name="name" required />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Industry" htmlFor="co-ind">
                  <Input id="co-ind" name="industry" />
                </FormField>
                <FormField label="Website" htmlFor="co-web">
                  <Input id="co-web" name="website" />
                </FormField>
              </div>
            </>
          )}

          {modal === "contact" && (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="First Name" htmlFor="ct-fn" required>
                  <Input id="ct-fn" name="first_name" required />
                </FormField>
                <FormField label="Last Name" htmlFor="ct-ln">
                  <Input id="ct-ln" name="last_name" />
                </FormField>
              </div>
              <FormField label="Email" htmlFor="ct-em">
                <Input id="ct-em" name="email" type="email" />
              </FormField>
              <div className="grid gap-3 sm:grid-cols-2">
                <FormField label="Job Title" htmlFor="ct-jt">
                  <Input id="ct-jt" name="job_title" />
                </FormField>
                <FormField label="Company" htmlFor="ct-co">
                  <Select id="ct-co" name="company_id">
                    <option value="">None</option>
                    {data.companies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModal(null)}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              Create record
            </Button>
          </div>
        </form>
      </Dialog>
    </AppShell>
  );
}
