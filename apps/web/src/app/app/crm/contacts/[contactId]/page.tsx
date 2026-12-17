"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowUpRight, Edit3, Trash2 } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  CRMCompanyRead,
  CRMContactDetailRead,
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

export default function ContactDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="crm"
      moduleName="CRM"
      permission="crm.read"
      loadingLabel="Loading contact profile..."
    >
      <ContactDetailInner />
    </ModuleAccessGuard>
  );
}

function ContactDetailInner() {
  const params = useParams<{ contactId: string }>();
  const router = useRouter();
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const contactId = params.contactId;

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

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [companyId, setCompanyId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [notes, setNotes] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, loading, error, reload } = useAsyncResource<{
    contact: CRMContactDetailRead | null;
    companies: CRMCompanyRead[];
    customers: ERPCustomerRead[];
    members: MemberRead[];
  }>(
    async () => {
      const [contact, compRes, custRes, members] = await Promise.all([
        apiFetch<CRMContactDetailRead>(
          `/api/v1/organizations/${orgId}/crm/contacts/${contactId}`
        ),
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
        contact,
        companies: compRes.items,
        customers: custRes.items,
        members,
      };
    },
    { contact: null, companies: [], customers: [], members: [] },
    Boolean(orgId && contactId),
    [orgId, contactId, canReadCustomers, canReadMembers]
  );

  const contact = data.contact;

  const openEditModal = () => {
    if (!contact) return;
    setFirstName(contact.first_name);
    setLastName(contact.last_name);
    setEmail(contact.email);
    setPhone(contact.phone);
    setJobTitle(contact.job_title);
    setCompanyId(contact.company_id ?? "");
    setCustomerId(contact.erp_customer_id ?? "");
    setOwnerId(contact.owner_user_id ?? "");
    setNotes(contact.notes);
    setEditError(null);
    setEditModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!contact) return;
    setEditError(null);
    setSaving(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/contacts/${contact.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            job_title: jobTitle.trim(),
            company_id: companyId || null,
            erp_customer_id: customerId || null,
            owner_user_id: ownerId || null,
            notes: notes.trim(),
          }),
        }
      );
      setEditModalOpen(false);
      toast.success("Contact updated", `${firstName.trim()} ${lastName.trim()}`);
      reload();
    } catch (err) {
      setEditError(
        err instanceof ApiClientError ? err.message : "Could not update contact."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!contact) return;
    setDeleting(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/crm/contacts/${contact.id}`,
        { method: "DELETE" }
      );
      toast.success("Contact deleted", `${contact.first_name} ${contact.last_name}`);
      router.push("/app/crm");
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof ApiClientError ? err.message : "Could not delete contact."
      );
      setDeleteDialogOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !contact) {
    return (
      <AppShell title="Contact Details">
        <LoadingState label="Loading contact..." />
      </AppShell>
    );
  }
  if (error || !contact) {
    return (
      <AppShell title="Contact Details">
        <ErrorState
          title="Contact unavailable"
          message={error ?? "Contact could not be loaded."}
          onRetry={reload}
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      title={`${contact.first_name} ${contact.last_name}`.trim()}
      subtitle={`${contact.job_title || "CRM Contact"}${
        contact.company_name ? ` · ${contact.company_name}` : ""
      }`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          {contact.erp_customer_id && canReadCustomers && (
            <Link href={`/app/erp/customers/${contact.erp_customer_id}`}>
              <Button size="sm" variant="secondary">
                Customer 360
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </Link>
          )}
          {canWrite && (
            <Button size="sm" variant="secondary" onClick={openEditModal}>
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              Edit contact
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
        <PagePanel title="Contact Information" className="lg:col-span-2">
          <dl className="grid gap-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Email</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {contact.email || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Phone</dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {contact.phone || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Company</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {contact.company_id ? (
                  <Link
                    href={`/app/crm/companies/${contact.company_id}`}
                    className="text-[var(--nbos-accent)] hover:underline"
                  >
                    {contact.company_name ?? "View Company"}
                  </Link>
                ) : (
                  "—"
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Account Owner</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {contact.owner_name ?? "Unassigned"}
              </dd>
            </div>
          </dl>
          {contact.notes && (
            <div className="mt-5 border-t border-[var(--nbos-border-subtle)] pt-4">
              <p className="text-xs font-semibold text-[var(--nbos-ink-muted)]">
                Notes
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--nbos-ink-secondary)]">
                {contact.notes}
              </p>
            </div>
          )}
        </PagePanel>

        <PagePanel
          title="Associated Deals"
          subtitle="Commercial opportunities involving this contact"
        >
          {contact.deals.length === 0 ? (
            <p className="text-xs text-[var(--nbos-ink-muted)]">
              No deals linked to this contact yet.
            </p>
          ) : (
            <ul className="space-y-2.5">
              {contact.deals.map((d) => (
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
        entityType="contact"
        entityId={contact.id}
        interactions={contact.interactions}
        tasks={contact.tasks}
        canWrite={canWrite}
        canWriteTasks={canWriteTasks}
        onReload={reload}
      />

      <Dialog
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        title="Edit Contact"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="First name" htmlFor="ec-first" required>
              <Input
                id="ec-first"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Last name" htmlFor="ec-last">
              <Input
                id="ec-last"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
              />
            </FormField>
            <FormField label="Email" htmlFor="ec-email">
              <Input
                id="ec-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>
            <FormField label="Phone" htmlFor="ec-phone">
              <Input
                id="ec-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </FormField>
            <FormField label="Job title" htmlFor="ec-title">
              <Input
                id="ec-title"
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
              />
            </FormField>
            <FormField label="Company" htmlFor="ec-comp">
              <Select
                id="ec-comp"
                value={companyId}
                onChange={(e) => setCompanyId(e.target.value)}
              >
                <option value="">Independent</option>
                {data.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          {data.customers.length > 0 && (
            <FormField label="ERP Customer" htmlFor="ec-cust">
              <Select
                id="ec-cust"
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
            <FormField label="Owner" htmlFor="ec-owner">
              <Select
                id="ec-owner"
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
          <FormField label="Notes" htmlFor="ec-notes">
            <Textarea
              id="ec-notes"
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
              Save contact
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
        title="Delete Contact"
        description={`Delete contact "${contact.first_name} ${contact.last_name}" permanently?`}
        confirmLabel="Delete contact"
      />
      </div>
    </AppShell>
  );
}
