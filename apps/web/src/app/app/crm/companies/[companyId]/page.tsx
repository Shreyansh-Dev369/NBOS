"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowUpRight, Edit3, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  CRMCompanyDetailRead,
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
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { CRMInteractionAndTaskPanel } from "@/components/modules/crm-timeline-panel";

export default function CompanyDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="crm"
      moduleName="CRM"
      permission="crm.read"
      loadingLabel="Loading company account..."
    >
      <CompanyDetailInner />
    </ModuleAccessGuard>
  );
}

function CompanyDetailInner() {
  const params = useParams<{ companyId: string }>();
  const router = useRouter();
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const companyId = params.companyId;

  const canWrite = hasPermission("crm.write");
  const canDelete = hasPermission("crm.delete");
  const canWriteTasks =
    isModuleEnabled("tasks") && hasPermission("tasks.write");
  const canReadCustomers =
    isModuleEnabled("erp_core") && hasPermission("erp_core.read");
  const canReadMembers = hasPermission("members.read");

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [website, setWebsite] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [notes, setNotes] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, loading, error, reload } = useAsyncResource<{
    company: CRMCompanyDetailRead | null;
    customers: ERPCustomerRead[];
    members: MemberRead[];
  }>(
    async () => {
      const [company, custRes, members] = await Promise.all([
        apiFetch<CRMCompanyDetailRead>(
          `/api/v1/organizations/${orgId}/crm/companies/${companyId}`
        ),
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
      return { company, customers: custRes.items, members };
    },
    { company: null, customers: [], members: [] },
    Boolean(orgId && companyId),
    [orgId, companyId, canReadCustomers, canReadMembers]
  );

  const company = data.company;

  const openEditModal = () => {
    if (!company) return;
    setName(company.name);
    setIndustry(company.industry);
    setWebsite(company.website);
    setEmail(company.email ?? "");
    setPhone(company.phone);
    setCustomerId(company.erp_customer_id ?? "");
    setOwnerId(company.owner_user_id ?? "");
    setNotes(company.notes);
    setEditError(null);
    setEditModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!company) return;
    setEditError(null);
    setSaving(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/companies/${company.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            industry: industry.trim(),
            website: website.trim(),
            email: email.trim(),
            phone: phone.trim(),
            erp_customer_id: customerId || null,
            owner_user_id: ownerId || null,
            notes: notes.trim(),
          }),
        }
      );
      setEditModalOpen(false);
      toast.success("Company updated", name.trim());
      reload();
    } catch (err) {
      setEditError(
        err instanceof ApiClientError ? err.message : "Could not update company."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!company) return;
    setDeleting(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/companies/${company.id}`,
        { method: "DELETE" }
      );
      toast.success("Company deleted", company.name);
      router.push("/app/crm");
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof ApiClientError ? err.message : "Could not delete company."
      );
      setDeleteDialogOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !company) {
    return (
      <AppShell title="Company Details">
        <LoadingState label="Loading company..." />
      </AppShell>
    );
  }
  if (error || !company) {
    return (
      <AppShell title="Company Details">
        <ErrorState
          title="Company unavailable"
          message={error ?? "Company could not be loaded."}
          onRetry={reload}
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      title={company.name}
      subtitle={`${company.industry || "Business Account"}${
        company.website ? ` · ${company.website}` : ""
      }`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {company.erp_customer_id && canReadCustomers && (
            <Link href={`/app/erp/customers/${company.erp_customer_id}`}>
              <Button size="sm" variant="secondary">
                Customer 360
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Link>
          )}
          {canWrite && (
            <Button size="sm" variant="secondary" onClick={openEditModal}>
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit company
            </Button>
          )}
          {canDelete && (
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
        <PagePanel title="Account Profile">
          <dl className="space-y-3 text-xs">
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Email</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {company.email || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Phone</dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {company.phone || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Website</dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {company.website || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Account Owner</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {company.owner_name ?? "Unassigned"}
              </dd>
            </div>
          </dl>
          {company.notes && (
            <div className="mt-4 border-t border-[var(--nbos-border-subtle)] pt-3">
              <p className="text-xs font-semibold text-[var(--nbos-ink-muted)]">
                Notes
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--nbos-ink-secondary)]">
                {company.notes}
              </p>
            </div>
          )}
        </PagePanel>

        <PagePanel title="Contacts" subtitle="People linked to this company">
          {company.contacts.length === 0 ? (
            <p className="text-xs text-[var(--nbos-ink-muted)]">
              No contacts linked yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {company.contacts.map((c) => (
                <li
                  key={c.id}
                  className="rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3 py-2 text-xs"
                >
                  <Link
                    href={`/app/crm/contacts/${c.id}`}
                    className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                  >
                    {c.first_name} {c.last_name}
                  </Link>
                  <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                    {c.job_title || c.email || "—"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </PagePanel>

        <PagePanel title="Deals" subtitle="Opportunities with this company">
          {company.deals.length === 0 ? (
            <p className="text-xs text-[var(--nbos-ink-muted)]">
              No associated deals yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {company.deals.map((d) => (
                <li
                  key={d.id}
                  className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3 py-2 text-xs"
                >
                  <div>
                    <Link
                      href={`/app/crm/deals/${d.id}`}
                      className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                    >
                      {d.title}
                    </Link>
                    <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                      {formatMoney(d.value_amount, d.currency)} · {d.stage_name}
                    </p>
                  </div>
                  <Badge tone={getStatusBadgeTone(d.status)}>{d.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </PagePanel>
      </div>

      <CRMInteractionAndTaskPanel
        orgId={orgId}
        entityType="company"
        entityId={company.id}
        interactions={company.interactions}
        tasks={company.tasks}
        canWrite={canWrite}
        canWriteTasks={canWriteTasks}
        onReload={reload}
      />

      <Dialog
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title="Edit Company"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Company name" htmlFor="eco-name" required>
              <Input
                id="eco-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Industry" htmlFor="eco-ind">
              <Input
                id="eco-ind"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
              />
            </FormField>
            <FormField label="Email" htmlFor="eco-email">
              <Input
                id="eco-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>
            <FormField label="Phone" htmlFor="eco-phone">
              <Input
                id="eco-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </FormField>
            <div className="sm:col-span-2">
              <FormField label="Website" htmlFor="eco-web">
                <Input
                  id="eco-web"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                />
              </FormField>
            </div>
          </div>
          {data.customers.length > 0 && (
            <FormField label="Canonical ERP Customer" htmlFor="eco-cust">
              <Select
                id="eco-cust"
                value={customerId}
                onChange={(e) => setCustomerId(e.target.value)}
              >
                <option value="">Not linked</option>
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.customer_code})
                  </option>
                ))}
              </Select>
            </FormField>
          )}
          {data.members.length > 0 && (
            <FormField label="Owner" htmlFor="eco-owner">
              <Select
                id="eco-owner"
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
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
          <FormField label="Notes" htmlFor="eco-notes">
            <Textarea
              id="eco-notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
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
            <Button type="submit" loading={saving}>
              Save company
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
        title="Delete Company"
        description={`Delete "${company.name}" permanently?`}
        confirmLabel="Delete company"
      />
      </div>
    </AppShell>
  );
}
