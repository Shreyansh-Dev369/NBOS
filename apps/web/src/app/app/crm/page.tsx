"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  Activity,
  Archive,
  ArchiveRestore,
  CalendarClock,
  Kanban,
  Plus,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  CRMActivityFeedRead,
  CRMAnalyticsSummary,
  CRMCompanyRead,
  CRMContactRead,
  CRMDealRead,
  CRMLeadRead,
  CRMPipelineRead,
  CRMPipelineStageRead,
  ERPCustomerRead,
  MemberRead,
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
import { FormField, Input, Select } from "@/components/ui/form-field";
import { MetricStrip, TintedMetricCard } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { Pagination } from "@/components/ui/pagination";
import { SearchField } from "@/components/ui/search-field";
import {
  EmptyState,
  ErrorState,
  LoadingState,
} from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDisplayDate,
  formatDisplayDateTime,
  formatMoney,
  getStatusBadgeTone,
  isPastDate,
  sumDecimalStrings,
} from "@/components/modules/module-shared";
import {
  CreateCompanyDialog,
  CreateContactDialog,
  CreateDealDialog,
  CreateLeadDialog,
} from "@/components/modules/crm-modals";

type CRMTab =
  | "overview"
  | "pipeline"
  | "leads"
  | "deals"
  | "contacts"
  | "companies"
  | "activities";

const PAGE_SIZE = 20;

interface CRMWorkspacePayload {
  org: OrganizationRead | null;
  pipeline: CRMPipelineRead | null;
  analytics: CRMAnalyticsSummary | null;
  activities: CRMActivityFeedRead | null;
  leads: PaginatedResponse<CRMLeadRead>;
  deals: PaginatedResponse<CRMDealRead>;
  contacts: PaginatedResponse<CRMContactRead>;
  companies: PaginatedResponse<CRMCompanyRead>;
  members: MemberRead[];
  customers: ERPCustomerRead[];
  lookupCompanies: CRMCompanyRead[];
  lookupContacts: CRMContactRead[];
}

const EMPTY_PAGE = { items: [], total: 0, limit: PAGE_SIZE, offset: 0 };

export default function CRMPage() {
  return (
    <ModuleAccessGuard
      moduleCode="crm"
      moduleName="CRM"
      permission="crm.read"
      loadingLabel="Loading CRM workspace..."
    >
      <CRMWorkspaceInner />
    </ModuleAccessGuard>
  );
}

function CRMWorkspaceInner() {
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";

  const canWrite = hasPermission("crm.write");
  const canReadMembers = hasPermission("members.read");
  const canReadCustomers =
    isModuleEnabled("erp_core") && hasPermission("erp_core.read");

  const [tab, setTab] = useState<CRMTab>("overview");
  const [datePreset, setDatePreset] = useState<DatePresetKey>("all");

  // Search & Filter states
  const [searchQuery, setSearchQuery] = useState("");
  const [leadStatusFilter, setLeadStatusFilter] = useState("");
  const [leadSourceFilter, setLeadSourceFilter] = useState("");
  const [includeArchivedLeads, setIncludeArchivedLeads] = useState(false);
  const [dealStatusFilter, setDealStatusFilter] = useState("");
  const [dealStageFilter, setDealStageFilter] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");

  // Pagination states
  const [leadsPage, setLeadsPage] = useState(1);
  const [dealsPage, setDealsPage] = useState(1);
  const [contactsPage, setContactsPage] = useState(1);
  const [companiesPage, setCompaniesPage] = useState(1);

  // Dialog states
  const [leadModalOpen, setLeadModalOpen] = useState(false);
  const [dealModalOpen, setDealModalOpen] = useState(false);
  const [contactModalOpen, setContactModalOpen] = useState(false);
  const [companyModalOpen, setCompanyModalOpen] = useState(false);

  // Lost deal confirmation modal state
  const [lostModalTarget, setLostModalTarget] = useState<{
    deal: CRMDealRead;
    stage: CRMPipelineStageRead;
  } | null>(null);
  const [lostReason, setLostReason] = useState("");
  const [movingDealId, setMovingDealId] = useState<string | null>(null);

  const dateRange = computeDatePreset(datePreset);

  const { data, loading, error, reload, setData } =
    useAsyncResource<CRMWorkspacePayload>(
      async () => {
        const analyticsParams = new URLSearchParams();
        if (dateRange.dateFrom)
          analyticsParams.set("date_from", dateRange.dateFrom);
        if (dateRange.dateTo) analyticsParams.set("date_to", dateRange.dateTo);
        const analyticsQs = analyticsParams.toString();

        const leadParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((leadsPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim()) leadParams.set("search", searchQuery.trim());
        if (leadStatusFilter) leadParams.set("status", leadStatusFilter);
        if (leadSourceFilter) leadParams.set("source", leadSourceFilter);
        if (ownerFilter) leadParams.set("owner_user_id", ownerFilter);
        if (includeArchivedLeads) leadParams.set("include_archived", "true");

        const dealLimit = tab === "pipeline" ? 100 : PAGE_SIZE;
        const dealOffset =
          tab === "pipeline" ? 0 : (dealsPage - 1) * PAGE_SIZE;
        const dealParams = new URLSearchParams({
          limit: String(dealLimit),
          offset: String(dealOffset),
        });
        if (searchQuery.trim()) dealParams.set("search", searchQuery.trim());
        if (dealStatusFilter) dealParams.set("status", dealStatusFilter);
        if (dealStageFilter) dealParams.set("stage_id", dealStageFilter);
        if (ownerFilter) dealParams.set("owner_user_id", ownerFilter);

        const contactParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((contactsPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim())
          contactParams.set("search", searchQuery.trim());
        if (ownerFilter) contactParams.set("owner_user_id", ownerFilter);

        const companyParams = new URLSearchParams({
          limit: String(PAGE_SIZE),
          offset: String((companiesPage - 1) * PAGE_SIZE),
        });
        if (searchQuery.trim())
          companyParams.set("search", searchQuery.trim());
        if (ownerFilter) companyParams.set("owner_user_id", ownerFilter);

        const [
          org,
          pipeline,
          analytics,
          activities,
          leads,
          deals,
          contacts,
          companies,
          members,
          customersRes,
          lookupCompaniesRes,
          lookupContactsRes,
        ] = await Promise.all([
          apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`).catch(
            () => null
          ),
          apiFetch<CRMPipelineRead>(
            `/api/v1/organizations/${orgId}/crm/pipeline`
          ),
          apiFetch<CRMAnalyticsSummary>(
            `/api/v1/organizations/${orgId}/crm/analytics${
              analyticsQs ? `?${analyticsQs}` : ""
            }`
          ),
          apiFetch<CRMActivityFeedRead>(
            `/api/v1/organizations/${orgId}/crm/activities?limit=25`
          ),
          apiFetch<PaginatedResponse<CRMLeadRead>>(
            `/api/v1/organizations/${orgId}/crm/leads?${leadParams.toString()}`
          ),
          apiFetch<PaginatedResponse<CRMDealRead>>(
            `/api/v1/organizations/${orgId}/crm/deals?${dealParams.toString()}`
          ),
          apiFetch<PaginatedResponse<CRMContactRead>>(
            `/api/v1/organizations/${orgId}/crm/contacts?${contactParams.toString()}`
          ),
          apiFetch<PaginatedResponse<CRMCompanyRead>>(
            `/api/v1/organizations/${orgId}/crm/companies?${companyParams.toString()}`
          ),
          canReadMembers
            ? apiFetch<MemberRead[]>(
                `/api/v1/organizations/${orgId}/members`
              ).catch(() => [])
            : Promise.resolve<MemberRead[]>([]),
          canReadCustomers
            ? apiFetch<PaginatedResponse<ERPCustomerRead>>(
                `/api/v1/organizations/${orgId}/erp/customers?limit=100`
              ).catch(() => EMPTY_PAGE)
            : Promise.resolve<PaginatedResponse<ERPCustomerRead>>(EMPTY_PAGE),
          apiFetch<PaginatedResponse<CRMCompanyRead>>(
            `/api/v1/organizations/${orgId}/crm/companies?limit=100`
          ).catch(() => EMPTY_PAGE),
          apiFetch<PaginatedResponse<CRMContactRead>>(
            `/api/v1/organizations/${orgId}/crm/contacts?limit=100`
          ).catch(() => EMPTY_PAGE),
        ]);

        return {
          org,
          pipeline,
          analytics,
          activities,
          leads,
          deals,
          contacts,
          companies,
          members,
          customers: customersRes.items,
          lookupCompanies: lookupCompaniesRes.items,
          lookupContacts: lookupContactsRes.items,
        };
      },
      {
        org: null,
        pipeline: null,
        analytics: null,
        activities: null,
        leads: EMPTY_PAGE,
        deals: EMPTY_PAGE,
        contacts: EMPTY_PAGE,
        companies: EMPTY_PAGE,
        members: [],
        customers: [],
        lookupCompanies: [],
        lookupContacts: [],
      },
      Boolean(orgId),
      [
        orgId,
        tab,
        datePreset,
        searchQuery,
        leadStatusFilter,
        leadSourceFilter,
        includeArchivedLeads,
        dealStatusFilter,
        dealStageFilter,
        ownerFilter,
        leadsPage,
        dealsPage,
        contactsPage,
        companiesPage,
        canReadMembers,
        canReadCustomers,
      ]
    );

  const currency = data.org?.currency ?? "USD";
  const stages = data.pipeline?.stages ?? [];

  const handleStageTransition = async (
    deal: CRMDealRead,
    targetStageId: string,
    explicitLostReason?: string
  ) => {
    const targetStage = stages.find((s) => s.id === targetStageId);
    if (!targetStage || targetStage.id === deal.stage_id) return;

    if (targetStage.is_lost && explicitLostReason === undefined) {
      setLostReason(deal.lost_reason ?? "");
      setLostModalTarget({ deal, stage: targetStage });
      return;
    }

    const previousDeals = data.deals;
    const optimisticStatus = targetStage.is_won
      ? "won"
      : targetStage.is_lost
        ? "lost"
        : "open";

    setMovingDealId(deal.id);
    setData((prev) => ({
      ...prev,
      deals: {
        ...prev.deals,
        items: prev.deals.items.map((item) =>
          item.id === deal.id
            ? {
                ...item,
                stage_id: targetStage.id,
                stage_code: targetStage.code,
                stage_name: targetStage.name,
                status: optimisticStatus,
                lost_reason: explicitLostReason ?? item.lost_reason,
              }
            : item
        ),
      },
    }));

    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals/${deal.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          stage_id: targetStage.id,
          ...(targetStage.is_lost
            ? { lost_reason: explicitLostReason ?? "" }
            : {}),
        }),
      });
      toast.success(
        "Deal stage updated",
        `${deal.title} moved to ${targetStage.name}.`
      );
      reload();
    } catch (err) {
      setData((prev) => ({ ...prev, deals: previousDeals }));
      toast.error(
        "Could not update deal stage",
        err instanceof ApiClientError ? err.message : "Server rejected update."
      );
    } finally {
      setMovingDealId(null);
    }
  };

  const handleToggleLeadArchive = async (lead: CRMLeadRead) => {
    const nextArchived = !lead.is_archived;
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/leads/${lead.id}`, {
        method: "PATCH",
        body: JSON.stringify({ is_archived: nextArchived }),
      });
      toast.success(
        nextArchived ? "Lead archived" : "Lead restored",
        lead.full_name
      );
      reload();
    } catch (err) {
      toast.error(
        "Update failed",
        err instanceof ApiClientError ? err.message : "Could not update lead."
      );
    }
  };

  const handleConfirmLost = async (e: FormEvent) => {
    e.preventDefault();
    if (!lostModalTarget) return;
    const { deal, stage } = lostModalTarget;
    setLostModalTarget(null);
    await handleStageTransition(deal, stage.id, lostReason.trim());
  };

  const leadColumns: TableColumn<CRMLeadRead>[] = [
    {
      key: "name",
      header: "Lead",
      render: (l) => (
        <div className="space-y-0.5">
          <div className="flex items-center gap-1.5">
            <Link
              href={`/app/crm/leads/${l.id}`}
              className="nbos-focusable font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
            >
              {l.full_name}
            </Link>
            {l.is_archived && <Badge tone="neutral">Archived</Badge>}
          </div>
          {l.job_title && (
            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
              {l.job_title}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "company",
      header: "Company",
      render: (l) => l.company_name || "—",
    },
    {
      key: "contact",
      header: "Contact Info",
      render: (l) => (
        <div className="text-xs">
          <p className="text-[var(--nbos-ink-primary)]">{l.email || "—"}</p>
          {l.phone && (
            <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
              {l.phone}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "source",
      header: "Source",
      render: (l) => (
        <span className="capitalize text-xs text-[var(--nbos-ink-secondary)]">
          {l.source}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (l) => (
        <Badge tone={getStatusBadgeTone(l.status)}>{l.status}</Badge>
      ),
    },
    {
      key: "followup",
      header: "Next Follow-up",
      render: (l) => {
        if (!l.next_follow_up_at) return "—";
        const overdue =
          isPastDate(l.next_follow_up_at) && l.status !== "converted";
        return (
          <span
            className={`nbos-mono text-xs ${
              overdue
                ? "font-semibold text-[var(--nbos-danger)]"
                : "text-[var(--nbos-ink-secondary)]"
            }`}
          >
            {formatDisplayDate(l.next_follow_up_at)}
            {overdue ? " (Overdue)" : ""}
          </span>
        );
      },
    },
    {
      key: "owner",
      header: "Owner",
      render: (l) => l.owner_name ?? "Unassigned",
    },
    {
      key: "actions",
      header: "",
      align: "right",
      render: (l) =>
        canWrite ? (
          <div className="flex items-center justify-end gap-1">
            {l.converted_erp_customer_id && canReadCustomers && (
              <Link href={`/app/erp/customers/${l.converted_erp_customer_id}`}>
                <Button size="sm" variant="ghost">
                  Customer 360
                </Button>
              </Link>
            )}
            <Button
              size="sm"
              variant="ghost"
              aria-label={
                l.is_archived
                  ? `Restore lead ${l.full_name}`
                  : `Archive lead ${l.full_name}`
              }
              onClick={() => void handleToggleLeadArchive(l)}
            >
              {l.is_archived ? (
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </Button>
          </div>
        ) : null,
    },
  ];

  const dealColumns: TableColumn<CRMDealRead>[] = [
    {
      key: "title",
      header: "Deal",
      render: (d) => (
        <div className="space-y-0.5">
          <Link
            href={`/app/crm/deals/${d.id}`}
            className="nbos-focusable font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
          >
            {d.title}
          </Link>
          <p className="text-[11px] text-[var(--nbos-ink-muted)]">
            {d.company_name ?? d.contact_name ?? "Unlinked prospect"}
          </p>
        </div>
      ),
    },
    {
      key: "stage",
      header: "Stage",
      render: (d) => (
        <div className="flex items-center gap-1.5">
          <Badge tone={getStatusBadgeTone(d.status)}>{d.stage_name}</Badge>
          <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {d.probability ?? 0}%
          </span>
        </div>
      ),
    },
    {
      key: "value",
      header: "Value",
      align: "right",
      render: (d) => (
        <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
          {formatMoney(d.value_amount, d.currency)}
        </span>
      ),
    },
    {
      key: "close",
      header: "Expected Close",
      render: (d) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-secondary)]">
          {formatDisplayDate(d.expected_close_date)}
        </span>
      ),
    },
    {
      key: "owner",
      header: "Owner",
      render: (d) => d.owner_name ?? "Unassigned",
    },
  ];

  const contactColumns: TableColumn<CRMContactRead>[] = [
    {
      key: "name",
      header: "Contact",
      render: (c) => (
        <div className="space-y-0.5">
          <Link
            href={`/app/crm/contacts/${c.id}`}
            className="nbos-focusable font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
          >
            {c.first_name} {c.last_name}
          </Link>
          {c.job_title && (
            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
              {c.job_title}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "company",
      header: "Company",
      render: (c) =>
        c.company_id ? (
          <Link
            href={`/app/crm/companies/${c.company_id}`}
            className="nbos-focusable text-xs font-medium text-[var(--nbos-accent)] hover:underline"
          >
            {c.company_name ?? "View Company"}
          </Link>
        ) : (
          "—"
        ),
    },
    {
      key: "email",
      header: "Email / Phone",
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
      key: "customer",
      header: "ERP Customer",
      render: (c) =>
        c.erp_customer_id && canReadCustomers ? (
          <Link href={`/app/erp/customers/${c.erp_customer_id}`}>
            <Badge tone="accent">Linked Customer 360</Badge>
          </Link>
        ) : c.erp_customer_id ? (
          <Badge tone="success">Linked</Badge>
        ) : (
          "—"
        ),
    },
  ];

  const companyColumns: TableColumn<CRMCompanyRead>[] = [
    {
      key: "name",
      header: "Company",
      render: (c) => (
        <div className="space-y-0.5">
          <Link
            href={`/app/crm/companies/${c.id}`}
            className="nbos-focusable font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
          >
            {c.name}
          </Link>
          {c.website && (
            <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
              {c.website}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "industry",
      header: "Industry",
      render: (c) => c.industry || "—",
    },
    {
      key: "contact",
      header: "Contact",
      render: (c) => (
        <div className="text-xs">
          <p>{c.email || "—"}</p>
          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
            {c.phone || "—"}
          </p>
        </div>
      ),
    },
    {
      key: "owner",
      header: "Account Owner",
      render: (c) => c.owner_name ?? "Unassigned",
    },
    {
      key: "erp",
      header: "ERP Account",
      render: (c) =>
        c.erp_customer_id && canReadCustomers ? (
          <Link href={`/app/erp/customers/${c.erp_customer_id}`}>
            <Badge tone="accent">Customer 360</Badge>
          </Link>
        ) : (
          "—"
        ),
    },
  ];

  const analytics = data.analytics;
  const tabDefs: { id: CRMTab; label: string; count?: number }[] = [
    { id: "overview", label: "Overview" },
    { id: "pipeline", label: "Pipeline", count: analytics?.open_deals_count },
    { id: "leads", label: "Leads", count: data.leads.total },
    { id: "deals", label: "Deals", count: data.deals.total },
    { id: "contacts", label: "Contacts", count: data.contacts.total },
    { id: "companies", label: "Companies", count: data.companies.total },
    {
      id: "activities",
      label: "Activities",
      count:
        (data.activities?.overdue_followups.length ?? 0) +
        (data.activities?.upcoming_followups.length ?? 0),
    },
  ];

  return (
    <AppShell
      title="CRM & Revenue Pipeline"
      subtitle="Manage inbound leads, companies, contacts, stage progression, and follow-ups connected to ERP Customer 360."
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="CRM analytics period"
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
                variant="secondary"
                size="sm"
                onClick={() => setCompanyModalOpen(true)}
              >
                New company
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setContactModalOpen(true)}
              >
                New contact
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setDealModalOpen(true)}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New deal
              </Button>
              <Button size="sm" onClick={() => setLeadModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                New lead
              </Button>
            </>
          )}
        </div>
      }
    >
      <div className="space-y-6">

      {error && (
        <ErrorState
          title="Unable to load CRM workspace"
          message={error}
          onRetry={reload}
        />
      )}

      {loading && !analytics ? (
        <LoadingState label="Loading CRM analytics and pipeline..." />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <TintedMetricCard
              tint="ice"
              label="Total Leads"
              value={analytics?.total_leads ?? 0}
              sublabel={`${analytics?.new_leads ?? 0} new · ${
                analytics?.qualified_leads ?? 0
              } qualified`}
              icon={<Users className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="sage"
              label="Conversion Rate"
              value={`${analytics?.conversion_rate_percent ?? "0.00"}%`}
              sublabel={`${analytics?.converted_leads ?? 0} converted`}
              icon={<Target className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="sand"
              label="Open Pipeline"
              value={formatMoney(analytics?.open_pipeline_value, currency)}
              sublabel={`${analytics?.open_deals_count ?? 0} active deals`}
              icon={<Kanban className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="neutral"
              label="Won Revenue"
              value={formatMoney(analytics?.won_deals_value, currency)}
              sublabel={`${analytics?.won_deals_count ?? 0} won · ${
                analytics?.lost_deals_count ?? 0
              } lost`}
              icon={<TrendingUp className="h-4 w-4" aria-hidden="true" />}
            />
            <TintedMetricCard
              tint="slate"
              label="Follow-ups"
              value={
                (analytics?.overdue_followups_count ?? 0) +
                (analytics?.upcoming_followups_count ?? 0)
              }
              sublabel={`${analytics?.overdue_followups_count ?? 0} overdue · ${
                analytics?.upcoming_followups_count ?? 0
              } due`}
              icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
            />
          </div>

          <nav
            aria-label="CRM sections"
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

          {/* OVERVIEW TAB */}
          {tab === "overview" && (
            <div className="space-y-6">
              <PagePanel
                title="Sales Pipeline Breakdown"
                subtitle="Stage-by-stage opportunity volume sourced from live organization deals"
                action={
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setTab("pipeline")}
                  >
                    Open Kanban Board
                  </Button>
                }
              >
                {analytics && analytics.stages.length > 0 ? (
                  <MetricStrip
                    columnsClass="sm:grid-cols-3 lg:grid-cols-6"
                    items={analytics.stages.map((s) => ({
                      label: s.stage_name,
                      value: formatMoney(s.total_value, currency),
                      hint: `${s.deal_count} ${
                        s.deal_count === 1 ? "deal" : "deals"
                      }`,
                      tone: s.stage_name.toLowerCase().includes("won")
                        ? "success"
                        : s.stage_name.toLowerCase().includes("lost")
                          ? "danger"
                          : "default",
                    }))}
                  />
                ) : (
                  <EmptyState
                    title="No pipeline stages configured"
                    description="Create a deal to initialize your pipeline overview."
                  />
                )}
              </PagePanel>

              <div className="grid gap-6 lg:grid-cols-2">
                <PagePanel
                  title="Attention & Follow-up Queue"
                  subtitle="Overdue and upcoming commercial tasks across leads, contacts, and deals"
                >
                  {(data.activities?.overdue_followups.length ?? 0) === 0 &&
                  (data.activities?.upcoming_followups.length ?? 0) === 0 ? (
                    <EmptyState
                      title="No follow-ups scheduled"
                      description="Schedule follow-up tasks from any lead, deal, contact, or company detail view."
                    />
                  ) : (
                    <div className="space-y-2.5">
                      {data.activities?.overdue_followups.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-danger-border)] bg-[var(--nbos-danger-tint)] px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/app/tasks/${t.id}`}
                              className="text-xs font-semibold text-[var(--nbos-danger)] hover:underline"
                            >
                              {t.title}
                            </Link>
                            <p className="text-[11px] text-[var(--nbos-ink-secondary)]">
                              Due {formatDisplayDate(t.due_at)} ·{" "}
                              {t.assignee_name ?? "Unassigned"}
                            </p>
                          </div>
                          <Badge tone="danger">Overdue</Badge>
                        </div>
                      ))}
                      {data.activities?.upcoming_followups.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/app/tasks/${t.id}`}
                              className="text-xs font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                            >
                              {t.title}
                            </Link>
                            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                              Due {formatDisplayDate(t.due_at)} · Priority{" "}
                              {t.priority}
                            </p>
                          </div>
                          <Badge tone="info">{t.status.replace("_", " ")}</Badge>
                        </div>
                      ))}
                    </div>
                  )}
                </PagePanel>

                <PagePanel
                  title="Recent CRM Activity"
                  subtitle="Latest logged calls, meetings, emails, and deal notes"
                  action={
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setTab("activities")}
                    >
                      View all
                    </Button>
                  }
                >
                  {(data.activities?.recent_interactions.length ?? 0) === 0 ? (
                    <EmptyState
                      title="No recent customer interactions"
                      description="Open any lead, contact, company, or deal to log calls, emails, and notes."
                    />
                  ) : (
                    <ul className="space-y-2.5">
                      {data.activities?.recent_interactions.slice(0, 6).map((item) => (
                        <li
                          key={item.id}
                          className="flex items-start justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge tone="accent">
                                {item.interaction_type.replace("_", " ")}
                              </Badge>
                              <Link
                                href={`/app/crm/${
                                  item.entity_type === "company"
                                    ? "companies"
                                    : `${item.entity_type}s`
                                }/${item.entity_id}`}
                                className="text-xs font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                              >
                                {item.subject}
                              </Link>
                            </div>
                            <p className="mt-1 text-[11px] text-[var(--nbos-ink-muted)]">
                              {item.actor_name} ·{" "}
                              {formatDisplayDateTime(item.occurred_at)}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </PagePanel>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <PagePanel
                  title="Recent Leads"
                  subtitle="Latest prospect intake records"
                  action={
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setTab("leads")}
                    >
                      View leads
                    </Button>
                  }
                >
                  {data.leads.items.length === 0 ? (
                    <EmptyState
                      title="No leads captured"
                      description="Create a lead to begin qualification and conversion."
                    />
                  ) : (
                    <ul className="space-y-2.5">
                      {data.leads.items.slice(0, 5).map((l) => (
                        <li
                          key={l.id}
                          className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/app/crm/leads/${l.id}`}
                              className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                            >
                              {l.full_name}
                            </Link>
                            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                              {l.company_name || "Independent"} ·{" "}
                              {l.owner_name ?? "Unassigned"}
                            </p>
                          </div>
                          <Badge tone={getStatusBadgeTone(l.status)}>
                            {l.status}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  )}
                </PagePanel>

                <PagePanel
                  title="Recent Deals"
                  subtitle="Active commercial pipeline opportunities"
                  action={
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setTab("deals")}
                    >
                      View deals
                    </Button>
                  }
                >
                  {data.deals.items.length === 0 ? (
                    <EmptyState
                      title="No deals created"
                      description="Create a deal or convert a qualified lead with a linked opportunity."
                    />
                  ) : (
                    <ul className="space-y-2.5">
                      {data.deals.items.slice(0, 5).map((d) => (
                        <li
                          key={d.id}
                          className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <Link
                              href={`/app/crm/deals/${d.id}`}
                              className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                            >
                              {d.title}
                            </Link>
                            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                              {d.stage_name} ·{" "}
                              {d.company_name ?? "Direct prospect"}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
                              {formatMoney(d.value_amount, d.currency)}
                            </span>
                            <Badge tone={getStatusBadgeTone(d.status)}>
                              {d.status}
                            </Badge>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </PagePanel>
              </div>
            </div>
          )}

          {/* PIPELINE BOARD TAB */}
          {tab === "pipeline" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Filter pipeline deals"
                    placeholder="Filter pipeline by deal title..."
                    value={searchQuery}
                    onChange={(value) => setSearchQuery(value)}
                    onClear={() => setSearchQuery("")}
                  />
                </div>
                {canReadMembers && data.members.length > 0 && (
                  <Select
                    aria-label="Filter by deal owner"
                    value={ownerFilter}
                    onChange={(e) => setOwnerFilter(e.target.value)}
                    className="h-9 !w-auto min-w-[160px]"
                  >
                    <option value="">All deal owners</option>
                    {data.members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.full_name}
                      </option>
                    ))}
                  </Select>
                )}
              </div>

              {stages.length === 0 ? (
                <EmptyState
                  title="Pipeline not initialized"
                  description="Create your first deal to view stages on the pipeline board."
                />
              ) : (
                <div className="grid gap-4 overflow-x-auto pb-2 lg:grid-cols-3 xl:grid-cols-6">
                  {stages.map((stage) => {
                    const stageDeals = data.deals.items.filter(
                      (d) => d.stage_id === stage.id
                    );
                    const stageSum = sumDecimalStrings(
                      stageDeals.map((d) => d.value_amount)
                    );
                    return (
                      <div
                        key={stage.id}
                        className="flex min-h-[320px] flex-col rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3"
                      >
                        <div className="mb-3 flex items-start justify-between gap-2 border-b border-[var(--nbos-border-subtle)] pb-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-[var(--nbos-ink-primary)]">
                              {stage.name}
                            </p>
                            <p className="nbos-mono mt-0.5 text-[11px] font-semibold text-[var(--nbos-ink-secondary)]">
                              {formatMoney(stageSum, currency)}
                            </p>
                          </div>
                          <Badge
                            tone={
                              stage.is_won
                                ? "success"
                                : stage.is_lost
                                  ? "danger"
                                  : "neutral"
                            }
                          >
                            {stageDeals.length}
                          </Badge>
                        </div>

                        <div className="flex-1 space-y-2.5">
                          {stageDeals.length === 0 ? (
                            <p className="py-6 text-center text-[11px] text-[var(--nbos-ink-muted)]">
                              No deals in {stage.name}
                            </p>
                          ) : (
                            stageDeals.map((deal) => (
                              <div
                                key={deal.id}
                                className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-3 shadow-[var(--nbos-shadow-card)]"
                              >
                                <Link
                                  href={`/app/crm/deals/${deal.id}`}
                                  className="nbos-focusable block text-xs font-bold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                                >
                                  {deal.title}
                                </Link>
                                <p className="mt-1 truncate text-[11px] text-[var(--nbos-ink-muted)]">
                                  {deal.company_name ??
                                    deal.contact_name ??
                                    "Direct deal"}
                                </p>
                                <div className="mt-2 flex items-center justify-between text-[11px]">
                                  <span className="nbos-mono font-semibold text-[var(--nbos-ink-primary)]">
                                    {formatMoney(deal.value_amount, deal.currency)}
                                  </span>
                                  <span className="nbos-mono text-[var(--nbos-ink-muted)]">
                                    {deal.probability ?? 0}%
                                  </span>
                                </div>
                                {canWrite && (
                                  <div className="mt-2.5 border-t border-[var(--nbos-border-subtle)] pt-2">
                                    <Select
                                      aria-label={`Move stage for ${deal.title}`}
                                      disabled={movingDealId === deal.id}
                                      value={deal.stage_id}
                                      onChange={(e) =>
                                        void handleStageTransition(
                                          deal,
                                          e.target.value
                                        )
                                      }
                                      className="h-8 text-xs"
                                    >
                                      {stages.map((opt) => (
                                        <option key={opt.id} value={opt.id}>
                                          {opt.name}
                                        </option>
                                      ))}
                                    </Select>
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* LEADS TAB */}
          {tab === "leads" && (
            <PagePanel
              title="Leads Directory"
              subtitle="Qualify prospects, assign owners, track follow-ups, and convert into unified ERP customers"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    id="leads-search"
                    aria-label="Search leads"
                    placeholder="Search leads by name, email, or company..."
                    value={searchQuery}
                    onChange={(value) => {
                      setLeadsPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setLeadsPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
                <Select
                  aria-label="Filter leads by status"
                  value={leadStatusFilter}
                  onChange={(e) => {
                    setLeadsPage(1);
                    setLeadStatusFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[140px]"
                >
                  <option value="">All statuses</option>
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="qualified">Qualified</option>
                  <option value="converted">Converted</option>
                  <option value="disqualified">Disqualified</option>
                </Select>
                <Select
                  aria-label="Filter leads by source"
                  value={leadSourceFilter}
                  onChange={(e) => {
                    setLeadsPage(1);
                    setLeadSourceFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[140px]"
                >
                  <option value="">All sources</option>
                  <option value="inbound">Inbound</option>
                  <option value="website">Website</option>
                  <option value="referral">Referral</option>
                  <option value="outbound">Outbound</option>
                  <option value="partner">Partner</option>
                  <option value="event">Event</option>
                </Select>
                {canReadMembers && data.members.length > 0 && (
                  <Select
                    aria-label="Filter leads by owner"
                    value={ownerFilter}
                    onChange={(e) => {
                      setLeadsPage(1);
                      setOwnerFilter(e.target.value);
                    }}
                    className="h-9 !w-auto min-w-[150px]"
                  >
                    <option value="">All owners</option>
                    {data.members.map((m) => (
                      <option key={m.user_id} value={m.user_id}>
                        {m.full_name}
                      </option>
                    ))}
                  </Select>
                )}
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--nbos-ink-secondary)]">
                  <input
                    type="checkbox"
                    checked={includeArchivedLeads}
                    onChange={(e) => {
                      setLeadsPage(1);
                      setIncludeArchivedLeads(e.target.checked);
                    }}
                  />
                  Show archived
                </label>
              </div>

              <DataTable
                rows={data.leads.items}
                columns={leadColumns}
                rowKey={(r) => r.id}
                emptyTitle="No matching leads found"
                emptyDescription="Create a new lead or broaden your active search filters."
              />

              <Pagination
                page={leadsPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.leads.total / PAGE_SIZE)
                )}
                totalItems={data.leads.total}
                pageSize={PAGE_SIZE}
                onPageChange={setLeadsPage}
              />
            </PagePanel>
          )}

          {/* DEALS TAB */}
          {tab === "deals" && (
            <PagePanel
              title="Deals List"
              subtitle="Track expected contract values, probabilities, close dates, and outcomes"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search deals"
                    placeholder="Search deals by title..."
                    value={searchQuery}
                    onChange={(value) => {
                      setDealsPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setDealsPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
                <Select
                  aria-label="Filter deals by outcome"
                  value={dealStatusFilter}
                  onChange={(e) => {
                    setDealsPage(1);
                    setDealStatusFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[130px]"
                >
                  <option value="">All outcomes</option>
                  <option value="open">Open</option>
                  <option value="won">Won</option>
                  <option value="lost">Lost</option>
                </Select>
                <Select
                  aria-label="Filter deals by stage"
                  value={dealStageFilter}
                  onChange={(e) => {
                    setDealsPage(1);
                    setDealStageFilter(e.target.value);
                  }}
                  className="h-9 !w-auto min-w-[150px]"
                >
                  <option value="">All stages</option>
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              </div>

              <DataTable
                rows={data.deals.items}
                columns={dealColumns}
                rowKey={(d) => d.id}
                emptyTitle="No deals match the current filters"
                emptyDescription="Create a commercial deal or convert a qualified lead."
              />

              <Pagination
                page={dealsPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.deals.total / PAGE_SIZE)
                )}
                totalItems={data.deals.total}
                pageSize={PAGE_SIZE}
                onPageChange={setDealsPage}
              />
            </PagePanel>
          )}

          {/* CONTACTS TAB */}
          {tab === "contacts" && (
            <PagePanel
              title="Contacts Directory"
              subtitle="Individual stakeholders linked to CRM companies and canonical ERP accounts"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search contacts"
                    placeholder="Search contacts by name or email..."
                    value={searchQuery}
                    onChange={(value) => {
                      setContactsPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setContactsPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
              </div>

              <DataTable
                rows={data.contacts.items}
                columns={contactColumns}
                rowKey={(c) => c.id}
                emptyTitle="No contacts recorded"
                emptyDescription="Contacts are created directly or when converting qualified leads."
              />

              <Pagination
                page={contactsPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.contacts.total / PAGE_SIZE)
                )}
                totalItems={data.contacts.total}
                pageSize={PAGE_SIZE}
                onPageChange={setContactsPage}
              />
            </PagePanel>
          )}

          {/* COMPANIES TAB */}
          {tab === "companies" && (
            <PagePanel
              title="Companies & Accounts"
              subtitle="Business organizations connected to contacts, active deals, and ERP Customer 360"
            >
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <div className="min-w-[220px] flex-1">
                  <SearchField
                    aria-label="Search companies"
                    placeholder="Search companies by name or industry..."
                    value={searchQuery}
                    onChange={(value) => {
                      setCompaniesPage(1);
                      setSearchQuery(value);
                    }}
                    onClear={() => {
                      setCompaniesPage(1);
                      setSearchQuery("");
                    }}
                  />
                </div>
              </div>

              <DataTable
                rows={data.companies.items}
                columns={companyColumns}
                rowKey={(c) => c.id}
                emptyTitle="No companies found"
                emptyDescription="Create an account company or convert a lead with a company name."
              />

              <Pagination
                page={companiesPage}
                totalPages={Math.max(
                  1,
                  Math.ceil(data.companies.total / PAGE_SIZE)
                )}
                totalItems={data.companies.total}
                pageSize={PAGE_SIZE}
                onPageChange={setCompaniesPage}
              />
            </PagePanel>
          )}

          {/* ACTIVITIES TAB */}
          {tab === "activities" && (
            <div className="grid gap-6 lg:grid-cols-2">
              <PagePanel
                title="Overdue & Scheduled Follow-ups"
                subtitle="Actionable commercial follow-up queue ordered by due date"
              >
                <div className="space-y-3">
                  {(data.activities?.overdue_followups.length ?? 0) === 0 &&
                  (data.activities?.upcoming_followups.length ?? 0) === 0 ? (
                    <EmptyState
                      icon={
                        <CalendarClock
                          className="h-5 w-5"
                          aria-hidden="true"
                        />
                      }
                      title="Follow-up queue clear"
                      description="Schedule tasks on any lead, deal, contact, or company profile."
                    />
                  ) : (
                    <>
                      {data.activities?.overdue_followups.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-danger-border)] bg-[var(--nbos-danger-tint)] p-3"
                        >
                          <div>
                            <Link
                              href={`/app/tasks/${t.id}`}
                              className="text-xs font-semibold text-[var(--nbos-danger)] hover:underline"
                            >
                              {t.title}
                            </Link>
                            <p className="text-[11px] text-[var(--nbos-ink-secondary)]">
                              Due {formatDisplayDate(t.due_at)} · Priority{" "}
                              {t.priority}
                            </p>
                          </div>
                          <Badge tone="danger">Overdue</Badge>
                        </div>
                      ))}
                      {data.activities?.upcoming_followups.map((t) => (
                        <div
                          key={t.id}
                          className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] p-3"
                        >
                          <div>
                            <Link
                              href={`/app/tasks/${t.id}`}
                              className="text-xs font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                            >
                              {t.title}
                            </Link>
                            <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                              Due {formatDisplayDate(t.due_at)} · Priority{" "}
                              {t.priority}
                            </p>
                          </div>
                          <Badge tone="info">{t.status.replace("_", " ")}</Badge>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              </PagePanel>

              <PagePanel
                title="Chronological CRM Interactions"
                subtitle="Calls, emails, meetings, and notes across your organization"
              >
                {(data.activities?.recent_interactions.length ?? 0) === 0 ? (
                  <EmptyState
                    icon={<Activity className="h-5 w-5" aria-hidden="true" />}
                    title="No interactions logged"
                    description="Open a CRM record to log customer communication."
                  />
                ) : (
                  <ul className="space-y-3">
                    {data.activities?.recent_interactions.map((item) => (
                      <li
                        key={item.id}
                        className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge tone="accent">
                              {item.interaction_type.replace("_", " ")}
                            </Badge>
                            <Link
                              href={`/app/crm/${
                                item.entity_type === "company"
                                  ? "companies"
                                  : `${item.entity_type}s`
                              }/${item.entity_id}`}
                              className="text-xs font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                            >
                              {item.subject}
                            </Link>
                          </div>
                          <span className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                            {formatDisplayDateTime(item.occurred_at)}
                          </span>
                        </div>
                        {item.body && (
                          <p className="mt-1.5 text-xs text-[var(--nbos-ink-secondary)]">
                            {item.body}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </PagePanel>
            </div>
          )}
        </>
      )}

      {/* Lost Reason Modal when moving deal into a Lost stage */}
      <Dialog
        open={Boolean(lostModalTarget)}
        onClose={() => setLostModalTarget(null)}
        title="Mark Deal as Lost"
        description="Record why this commercial opportunity did not close so future analytics stay accurate."
      >
        <form onSubmit={handleConfirmLost} className="space-y-4">
          <FormField label="Lost reason (optional)" htmlFor="lost-reason">
            <Input
              id="lost-reason"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              placeholder="Budget frozen, selected competitor, timeline shifted..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setLostModalTarget(null)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Confirm Lost Outcome
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Create Modals */}
      <CreateLeadDialog
        open={leadModalOpen}
        orgId={orgId}
        members={data.members}
        onClose={() => setLeadModalOpen(false)}
        onCreated={reload}
      />
      <CreateDealDialog
        open={dealModalOpen}
        orgId={orgId}
        stages={stages}
        companies={data.lookupCompanies}
        contacts={data.lookupContacts}
        customers={data.customers}
        members={data.members}
        defaultCurrency={currency}
        onClose={() => setDealModalOpen(false)}
        onCreated={reload}
      />
      <CreateContactDialog
        open={contactModalOpen}
        orgId={orgId}
        companies={data.lookupCompanies}
        customers={data.customers}
        members={data.members}
        onClose={() => setContactModalOpen(false)}
        onCreated={reload}
      />
      <CreateCompanyDialog
        open={companyModalOpen}
        orgId={orgId}
        customers={data.customers}
        members={data.members}
        onClose={() => setCompanyModalOpen(false)}
        onCreated={reload}
      />
      </div>
    </AppShell>
  );
}
