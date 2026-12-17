"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  Edit3,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  CRMCompanyRead,
  CRMLeadConversionResponse,
  CRMLeadDetailRead,
  CRMPipelineRead,
  ERPCustomerRead,
  MemberRead,
  PaginatedResponse,
} from "@/lib/types";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  Select,
  Textarea,
  ValidationMessage,
} from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDisplayDate,
  formatDisplayDateTime,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { CRMInteractionAndTaskPanel } from "@/components/modules/crm-timeline-panel";

export default function LeadDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="crm"
      moduleName="CRM"
      permission="crm.read"
      loadingLabel="Loading lead details..."
    >
      <LeadDetailInner />
    </ModuleAccessGuard>
  );
}

function LeadDetailInner() {
  const params = useParams<{ leadId: string }>();
  const router = useRouter();
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const leadId = params.leadId;

  const canWrite = hasPermission("crm.write");
  const canDelete = hasPermission("crm.delete");
  const canWriteTasks =
    isModuleEnabled("tasks") && hasPermission("tasks.write");
  const canReadMembers = hasPermission("members.read");
  const canReadCustomers =
    isModuleEnabled("erp_core") && hasPermission("erp_core.read");

  const [converting, setConverting] = useState(false);
  const [convertModalOpen, setConvertModalOpen] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Convert + Deal modal state
  const [existingCompanyId, setExistingCompanyId] = useState("");
  const [existingCustomerId, setExistingCustomerId] = useState("");
  const [createDeal, setCreateDeal] = useState(true);
  const [dealTitle, setDealTitle] = useState("");
  const [dealValue, setDealValue] = useState("0.00");
  const [dealStageId, setDealStageId] = useState("");

  // Edit Lead state
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editCompany, setEditCompany] = useState("");
  const [editJobTitle, setEditJobTitle] = useState("");
  const [editSource, setEditSource] = useState("inbound");
  const [editStatus, setEditStatus] = useState("new");
  const [editOwner, setEditOwner] = useState("");
  const [editFollowUp, setEditFollowUp] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const [createdDealId, setCreatedDealId] = useState<string | null>(null);

  const { data, loading, error, reload } = useAsyncResource<{
    lead: CRMLeadDetailRead | null;
    pipeline: CRMPipelineRead | null;
    companies: CRMCompanyRead[];
    customers: ERPCustomerRead[];
    members: MemberRead[];
  }>(
    async () => {
      const [lead, pipeline, companiesRes, customersRes, members] =
        await Promise.all([
          apiFetch<CRMLeadDetailRead>(
            `/api/v1/organizations/${orgId}/crm/leads/${leadId}`
          ),
          apiFetch<CRMPipelineRead>(
            `/api/v1/organizations/${orgId}/crm/pipeline`
          ).catch(() => null),
          apiFetch<PaginatedResponse<CRMCompanyRead>>(
            `/api/v1/organizations/${orgId}/crm/companies?limit=100`
          ).catch(() => ({ items: [], total: 0, limit: 100, offset: 0 })),
          canReadCustomers
            ? apiFetch<PaginatedResponse<ERPCustomerRead>>(
                `/api/v1/organizations/${orgId}/erp/customers?limit=100`
              ).catch(() => ({ items: [], total: 0, limit: 100, offset: 0 }))
            : Promise.resolve({ items: [], total: 0, limit: 100, offset: 0 }),
          canReadMembers
            ? apiFetch<MemberRead[]>(
                `/api/v1/organizations/${orgId}/members`
              ).catch(() => [])
            : Promise.resolve<MemberRead[]>([]),
        ]);
      return {
        lead,
        pipeline,
        companies: companiesRes.items,
        customers: customersRes.items,
        members,
      };
    },
    {
      lead: null,
      pipeline: null,
      companies: [],
      customers: [],
      members: [],
    },
    Boolean(orgId && leadId),
    [orgId, leadId, canReadCustomers, canReadMembers]
  );

  const lead = data.lead;

  const openEditModal = () => {
    if (!lead) return;
    setEditName(lead.full_name);
    setEditEmail(lead.email);
    setEditPhone(lead.phone);
    setEditCompany(lead.company_name);
    setEditJobTitle(lead.job_title ?? "");
    setEditSource(lead.source);
    setEditStatus(lead.status);
    setEditOwner(lead.owner_user_id ?? "");
    setEditFollowUp(
      lead.next_follow_up_at ? lead.next_follow_up_at.slice(0, 10) : ""
    );
    setEditNotes(lead.notes);
    setEditError(null);
    setEditModalOpen(true);
  };

  const openAdvancedConvert = () => {
    if (!lead) return;
    setExistingCompanyId("");
    setExistingCustomerId("");
    setCreateDeal(true);
    setDealTitle(`${lead.company_name || lead.full_name} Opportunity`);
    setDealValue("0.00");
    setDealStageId(data.pipeline?.stages[0]?.id ?? "");
    setConvertModalOpen(true);
  };

  const handleDirectConvert = async () => {
    if (!lead) return;
    setConverting(true);
    try {
      const res = await apiFetch<CRMLeadConversionResponse>(
        `/api/v1/organizations/${orgId}/crm/leads/${lead.id}/convert`,
        { method: "POST", body: JSON.stringify({}) }
      );
      toast.success(
        res.already_converted
          ? "Lead already converted"
          : "Converted to Customer",
        "Unified Contact, Company, and ERP Customer records are ready."
      );
      reload();
    } catch (err) {
      toast.error(
        "Conversion failed",
        err instanceof ApiClientError ? err.message : "Could not convert lead."
      );
    } finally {
      setConverting(false);
    }
  };

  const handleAdvancedConvert = async (e: FormEvent) => {
    e.preventDefault();
    if (!lead) return;
    setConverting(true);
    try {
      const res = await apiFetch<CRMLeadConversionResponse>(
        `/api/v1/organizations/${orgId}/crm/leads/${lead.id}/convert`,
        {
          method: "POST",
          body: JSON.stringify({
            existing_company_id: existingCompanyId || null,
            existing_customer_id: existingCustomerId || null,
            create_deal: createDeal,
            deal_title: createDeal ? dealTitle.trim() : null,
            deal_value: createDeal ? dealValue.trim() || "0.00" : "0.00",
            deal_stage_id: createDeal && dealStageId ? dealStageId : null,
          }),
        }
      );
      if (res.deal) {
        setCreatedDealId(res.deal.id);
      }
      setConvertModalOpen(false);
      toast.success(
        "Lead converted",
        res.deal
          ? "Created customer records and associated commercial deal."
          : "Created linked Contact and ERP Customer records."
      );
      reload();
    } catch (err) {
      toast.error(
        "Conversion failed",
        err instanceof ApiClientError ? err.message : "Could not convert lead."
      );
    } finally {
      setConverting(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!lead) return;
    setEditError(null);
    if (editName.trim().length < 2) {
      setEditError("Full name must be at least 2 characters.");
      return;
    }
    setSavingEdit(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/leads/${lead.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          full_name: editName.trim(),
          email: editEmail.trim(),
          phone: editPhone.trim(),
          company_name: editCompany.trim(),
          job_title: editJobTitle.trim(),
          source: editSource,
          ...(lead.status !== "converted" ? { status: editStatus } : {}),
          owner_user_id: editOwner || null,
          next_follow_up_at: editFollowUp ? `${editFollowUp}T17:00:00Z` : null,
          notes: editNotes.trim(),
        }),
      });
      setEditModalOpen(false);
      toast.success("Lead updated", editName.trim());
      reload();
    } catch (err) {
      setEditError(
        err instanceof ApiClientError ? err.message : "Could not update lead."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!lead) return;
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
        err instanceof ApiClientError ? err.message : "Could not update archive status."
      );
    }
  };

  const handleDelete = async () => {
    if (!lead) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/leads/${lead.id}`, {
        method: "DELETE",
      });
      toast.success("Lead deleted", lead.full_name);
      router.push("/app/crm");
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof ApiClientError ? err.message : "Could not delete lead."
      );
      setDeleteDialogOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !lead) {
    return (
      <AppShell title="Lead Details">
        <LoadingState label="Loading lead record..." />
      </AppShell>
    );
  }

  if (error || !lead) {
    return (
      <AppShell title="Lead Details">
        <ErrorState
          title="Lead record unavailable"
          message={error ?? "Lead could not be found."}
          onRetry={reload}
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      title={lead.full_name}
      subtitle={`${lead.job_title ? `${lead.job_title} · ` : ""}${
        lead.company_name || "Independent Prospect"
      }`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={getStatusBadgeTone(lead.status)}>{lead.status}</Badge>
          {lead.is_archived && <Badge tone="neutral">Archived</Badge>}
          {canWrite && (
            <Button variant="secondary" size="sm" onClick={openEditModal}>
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit lead
            </Button>
          )}
          {canWrite && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleToggleArchive()}
            >
              {lead.is_archived ? (
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {lead.is_archived ? "Restore" : "Archive"}
            </Button>
          )}
          {canWrite && lead.status !== "converted" && (
            <>
              <Button
                size="sm"
                loading={converting}
                onClick={() => void handleDirectConvert()}
              >
                <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Convert to customer
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={openAdvancedConvert}
              >
                Convert + Deal
              </Button>
            </>
          )}
          {canDelete && lead.status !== "converted" && (
            <Button
              size="sm"
              variant="danger"
              onClick={() => setDeleteDialogOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </Button>
          )}
        </div>
      }
    >
      <div className="space-y-6">

      <div className="grid gap-6 lg:grid-cols-3">
        <PagePanel title="Lead Profile" className="lg:col-span-2">
          <dl className="grid gap-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Email</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {lead.email || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Phone</dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {lead.phone || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Source</dt>
              <dd className="mt-0.5 capitalize font-medium text-[var(--nbos-ink-primary)]">
                {lead.source}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Assigned Owner</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {lead.owner_name ?? "Unassigned"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Next Follow-up</dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {formatDisplayDate(lead.next_follow_up_at)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Last Activity</dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {formatDisplayDateTime(lead.last_activity_at)}
              </dd>
            </div>
          </dl>
          {lead.notes && (
            <div className="mt-5 border-t border-[var(--nbos-border-subtle)] pt-4">
              <p className="text-xs font-semibold text-[var(--nbos-ink-muted)]">
                Notes
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                {lead.notes}
              </p>
            </div>
          )}
        </PagePanel>

        <PagePanel
          title="Cross-Module Identity Links"
          subtitle="Connected CRM and ERP records created on conversion"
        >
          {lead.status === "converted" ? (
            <div className="space-y-3 text-xs">
              <p className="text-[var(--nbos-ink-secondary)]">
                Converted {formatDisplayDateTime(lead.converted_at)}.
              </p>
              {lead.converted_erp_customer_id && (
                <Link
                  href={
                    canReadCustomers
                      ? `/app/erp/customers/${lead.converted_erp_customer_id}`
                      : "/app/erp"
                  }
                  className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3 py-2 font-semibold text-[var(--nbos-accent)] hover:border-[var(--nbos-border-strong)]"
                >
                  <span>Canonical ERP Customer</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
              {lead.converted_contact_id && (
                <Link
                  href={`/app/crm/contacts/${lead.converted_contact_id}`}
                  className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3 py-2 font-semibold text-[var(--nbos-ink-primary)] hover:border-[var(--nbos-border-strong)]"
                >
                  <span>CRM Contact Record</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
              {lead.converted_company_id && (
                <Link
                  href={`/app/crm/companies/${lead.converted_company_id}`}
                  className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3 py-2 font-semibold text-[var(--nbos-ink-primary)] hover:border-[var(--nbos-border-strong)]"
                >
                  <span>CRM Company Account</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
              {createdDealId && (
                <Link
                  href={`/app/crm/deals/${createdDealId}`}
                  className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3 py-2 font-semibold text-[var(--nbos-accent)] hover:border-[var(--nbos-border-strong)]"
                >
                  <span>Opened Deal Opportunity</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              )}
            </div>
          ) : (
            <p className="text-xs leading-relaxed text-[var(--nbos-ink-muted)]">
              Convert this lead to create linked Contact, Company, and canonical
              ERP Customer records without duplication.
            </p>
          )}
        </PagePanel>
      </div>

      <CRMInteractionAndTaskPanel
        orgId={orgId}
        entityType="lead"
        entityId={lead.id}
        interactions={lead.interactions}
        tasks={lead.tasks}
        canWrite={canWrite}
        canWriteTasks={canWriteTasks}
        onReload={reload}
      />

      {/* Advanced Conversion Dialog */}
      <Dialog
        open={convertModalOpen}
        onClose={() => setConvertModalOpen(false)}
        title="Convert Lead to Customer & Deal"
        description="Link to existing company/customer accounts or generate unified records atomically."
      >
        <form onSubmit={handleAdvancedConvert} className="space-y-4">
          {data.companies.length > 0 && (
            <FormField label="Link existing CRM company (optional)" htmlFor="conv-comp">
              <Select
                id="conv-comp"
                value={existingCompanyId}
                onChange={(e) => setExistingCompanyId(e.target.value)}
              >
                <option value="">Auto-match or create new company</option>
                {data.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          {data.customers.length > 0 && (
            <FormField
              label="Link existing ERP customer (optional)"
              htmlFor="conv-cust"
            >
              <Select
                id="conv-cust"
                value={existingCustomerId}
                onChange={(e) => setExistingCustomerId(e.target.value)}
              >
                <option value="">Auto-match by email/company or create new</option>
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.customer_code})
                  </option>
                ))}
              </Select>
            </FormField>
          )}

          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--nbos-ink-primary)]">
            <input
              type="checkbox"
              checked={createDeal}
              onChange={(e) => setCreateDeal(e.target.checked)}
            />
            Create initial sales deal upon conversion
          </label>

          {createDeal && (
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="Deal title" htmlFor="conv-deal-title" required>
                <Input
                  id="conv-deal-title"
                  value={dealTitle}
                  onChange={(e) => setDealTitle(e.target.value)}
                  required={createDeal}
                />
              </FormField>
              <FormField label="Estimated value" htmlFor="conv-deal-val">
                <Input
                  id="conv-deal-val"
                  value={dealValue}
                  onChange={(e) => setDealValue(e.target.value)}
                />
              </FormField>
              {data.pipeline && (
                <div className="sm:col-span-2">
                  <FormField label="Initial pipeline stage" htmlFor="conv-deal-stage">
                    <Select
                      id="conv-deal-stage"
                      value={dealStageId}
                      onChange={(e) => setDealStageId(e.target.value)}
                    >
                      {data.pipeline.stages.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConvertModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={converting}>
              Confirm Conversion
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Edit Lead Modal */}
      <Dialog
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        size="lg"
        title="Edit Lead Details"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Full name" htmlFor="el-name" required>
              <Input
                id="el-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Email" htmlFor="el-email">
              <Input
                id="el-email"
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
              />
            </FormField>
            <FormField label="Phone" htmlFor="el-phone">
              <Input
                id="el-phone"
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
              />
            </FormField>
            <FormField label="Company name" htmlFor="el-comp">
              <Input
                id="el-comp"
                value={editCompany}
                onChange={(e) => setEditCompany(e.target.value)}
              />
            </FormField>
            <FormField label="Job title" htmlFor="el-title">
              <Input
                id="el-title"
                value={editJobTitle}
                onChange={(e) => setEditJobTitle(e.target.value)}
              />
            </FormField>
            <FormField label="Source" htmlFor="el-src">
              <Select
                id="el-src"
                value={editSource}
                onChange={(e) => setEditSource(e.target.value)}
              >
                <option value="inbound">Inbound</option>
                <option value="website">Website</option>
                <option value="referral">Referral</option>
                <option value="outbound">Outbound</option>
                <option value="partner">Partner</option>
                <option value="event">Event</option>
                <option value="other">Other</option>
              </Select>
            </FormField>
            {lead.status !== "converted" && (
              <FormField label="Status" htmlFor="el-status">
                <Select
                  id="el-status"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value)}
                >
                  <option value="new">New</option>
                  <option value="contacted">Contacted</option>
                  <option value="qualified">Qualified</option>
                  <option value="disqualified">Disqualified</option>
                </Select>
              </FormField>
            )}
            <FormField label="Next follow-up" htmlFor="el-fu">
              <Input
                id="el-fu"
                type="date"
                value={editFollowUp}
                onChange={(e) => setEditFollowUp(e.target.value)}
              />
            </FormField>
          </div>
          {data.members.length > 0 && (
            <FormField label="Assigned owner" htmlFor="el-owner">
              <Select
                id="el-owner"
                value={editOwner}
                onChange={(e) => setEditOwner(e.target.value)}
              >
                <option value="">Unassigned</option>
                {data.members.map((m) => (
                  <option key={m.user_id} value={m.user_id}>
                    {m.full_name}
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          <FormField label="Notes" htmlFor="el-notes">
            <Textarea
              id="el-notes"
              rows={3}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
            />
          </FormField>
          <ValidationMessage message={editError ?? undefined} />
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setEditModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={savingEdit}>
              Save changes
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmationDialog
        open={deleteDialogOpen}
        onClose={() => setDeleteDialogOpen(false)}
        onConfirm={handleDelete}
        loading={deleting}
        tone="danger"
        title="Delete Lead Record"
        description={`Delete "${lead.full_name}" permanently? This action cannot be undone.`}
        confirmLabel="Delete lead"
      />
      </div>
    </AppShell>
  );
}
