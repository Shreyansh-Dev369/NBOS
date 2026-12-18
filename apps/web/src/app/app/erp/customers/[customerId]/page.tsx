"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowUpRight, Edit3, Plus, Receipt } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  ERPCustomerDetailRead,
  ERPProductRead,
  OrganizationRead,
  PaginatedResponse,
} from "@/lib/types";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  FormField,
  Input,
  Select,
  Textarea,
  ValidationMessage,
} from "@/components/ui/form-field";
import { TintedMetricCard } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { Timeline } from "@/components/ui/timeline";
import { useToast } from "@/components/ui/toast";
import {
  ModuleAccessGuard,
  formatDecimalString,
  formatDisplayDate,
  formatDisplayDateTime,
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { CreateSaleDialog } from "@/components/modules/erp-modals";

export default function CustomerDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="erp_core"
      moduleName="ERP Core"
      permission="erp_core.read"
      loadingLabel="Loading Customer 360 hub..."
    >
      <CustomerDetailInner />
    </ModuleAccessGuard>
  );
}

function CustomerDetailInner() {
  const params = useParams<{ customerId: string }>();
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const customerId = params.customerId;

  const canWrite = hasPermission("erp_core.write");
  const canReadFinance =
    isModuleEnabled("finance") && hasPermission("finance.read");
  const canCreateInvoice =
    isModuleEnabled("finance") && hasPermission("finance.write");
  const canReadCRM = isModuleEnabled("crm") && hasPermission("crm.read");

  const [editOpen, setEditOpen] = useState(false);
  const [saleOpen, setSaleOpen] = useState(false);

  const [name, setName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [billingAddress, setBillingAddress] = useState("");
  const [taxId, setTaxId] = useState("");
  const [status, setStatus] = useState("active");
  const [notes, setNotes] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const { data, loading, error, reload } = useAsyncResource<{
    org: OrganizationRead | null;
    customer: ERPCustomerDetailRead | null;
    products: ERPProductRead[];
  }>(
    async () => {
      const [org, customer, productsRes] = await Promise.all([
        apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`).catch(
          () => null
        ),
        apiFetch<ERPCustomerDetailRead>(
          `/api/v1/organizations/${orgId}/erp/customers/${customerId}`
        ),
        canWrite
          ? apiFetch<PaginatedResponse<ERPProductRead>>(
              `/api/v1/organizations/${orgId}/erp/products?limit=100`
            ).catch(() => ({ items: [], total: 0, limit: 100, offset: 0 }))
          : Promise.resolve({ items: [], total: 0, limit: 100, offset: 0 }),
      ]);
      return { org, customer, products: productsRes.items };
    },
    { org: null, customer: null, products: [] },
    Boolean(orgId && customerId),
    [orgId, customerId, canWrite]
  );

  const customer = data.customer;
  const currency = data.org?.currency ?? "USD";

  const openEditModal = () => {
    if (!customer) return;
    setName(customer.name);
    setCompanyName(customer.company_name);
    setEmail(customer.email);
    setPhone(customer.phone);
    setBillingAddress(customer.billing_address);
    setTaxId(customer.tax_id);
    setStatus(customer.status);
    setNotes(customer.notes);
    setEditError(null);
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!customer) return;
    setEditError(null);
    setSaving(true);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/erp/customers/${customer.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            name: name.trim(),
            company_name: companyName.trim(),
            email: email.trim(),
            phone: phone.trim(),
            billing_address: billingAddress.trim(),
            tax_id: taxId.trim(),
            status,
            notes: notes.trim(),
          }),
        }
      );
      setEditOpen(false);
      toast.success("Customer updated", name.trim());
      reload();
    } catch (err) {
      setEditError(
        err instanceof ApiClientError ? err.message : "Could not update customer."
      );
    } finally {
      setSaving(false);
    }
  };

  if (loading && !customer) {
    return (
      <AppShell title="Customer 360">
        <LoadingState label="Loading canonical Customer 360 profile..." />
      </AppShell>
    );
  }
  if (error || !customer) {
    return (
      <AppShell title="Customer 360">
        <ErrorState
          title="Customer unavailable"
          message={error ?? "Customer could not be loaded."}
          onRetry={reload}
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      title={`${customer.name}`}
      subtitle={`${customer.customer_code}${
        customer.company_name ? ` · ${customer.company_name}` : ""
      } · Canonical identity shared across CRM, ERP & Finance`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={getStatusBadgeTone(customer.status)}>
            {customer.status}
          </Badge>
          {canWrite && (
            <>
              <Button size="sm" variant="secondary" onClick={openEditModal}>
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit customer
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setSaleOpen(true)}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Record sale
              </Button>
            </>
          )}
          {canCreateInvoice && (
            <Link href={`/app/finance?createInvoiceFor=${customer.id}`}>
              <Button size="sm">
                <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                Create invoice
              </Button>
            </Link>
          )}
        </div>
      }
    >
      <div className="space-y-6">

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <TintedMetricCard
          tint="ice"
          label="ERP Sales Total"
          value={formatMoney(customer.total_sales_amount, currency)}
          sublabel={`${customer.sales.length} operational orders`}
        />
        {canReadFinance && (
          <>
            <TintedMetricCard
              tint="sage"
              label="Total Invoiced"
              value={formatMoney(customer.total_invoiced ?? "0.00", currency)}
              sublabel={`${customer.invoices.length} invoices`}
            />
            <TintedMetricCard
              tint="sand"
              label="Payments Received"
              value={formatMoney(customer.total_paid ?? "0.00", currency)}
              sublabel={`${customer.payments.length} recorded payments`}
            />
            <TintedMetricCard
              tint="neutral"
              label="Outstanding AR"
              value={formatMoney(
                customer.outstanding_balance ?? "0.00",
                currency
              )}
              sublabel="Authoritative server balance"
            />
          </>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <PagePanel title="Customer Profile">
          <dl className="space-y-3 text-xs">
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Billing Email</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {customer.email || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Phone</dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {customer.phone || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Tax / VAT ID</dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {customer.tax_id || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Billing Address</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {customer.billing_address || "—"}
              </dd>
            </div>
          </dl>
          {customer.notes && (
            <div className="mt-4 border-t border-[var(--nbos-border-subtle)] pt-3">
              <p className="text-xs font-semibold text-[var(--nbos-ink-muted)]">
                Notes
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs text-[var(--nbos-ink-secondary)]">
                {customer.notes}
              </p>
            </div>
          )}
        </PagePanel>

        <PagePanel
          title="Operational Sales Orders"
          subtitle="ERP orders recorded under this account"
          className="lg:col-span-2"
        >
          {customer.sales.length === 0 ? (
            <p className="text-xs text-[var(--nbos-ink-muted)]">
              No sales orders recorded for this customer yet.
            </p>
          ) : (
            <div className="space-y-2.5">
              {customer.sales.map((s) => (
                <div
                  key={s.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <Link
                      href={`/app/erp/sales/${s.id}`}
                      className="nbos-mono font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                    >
                      {s.reference_number}
                    </Link>
                    <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                      {s.product_name ?? "Custom service"} ×{" "}
                      {formatDecimalString(s.quantity, 2)} ·{" "}
                      {formatDisplayDate(s.sale_date)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="nbos-mono font-semibold">
                      {formatMoney(s.total_amount, currency)}
                    </span>
                    <Badge tone={getStatusBadgeTone(s.status)}>{s.status}</Badge>
                    <Badge tone={getStatusBadgeTone(s.financial_status)}>
                      {s.financial_status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </PagePanel>
      </div>

      {canReadFinance && (
        <div className="grid gap-6 lg:grid-cols-2">
          <PagePanel
            title="Finance Invoices"
            subtitle="Billing history and live unpaid balances"
          >
            {customer.invoices.length === 0 ? (
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                No invoices issued for this customer yet.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {customer.invoices.map((inv) => (
                  <li
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <Link
                        href={`/app/finance/invoices/${inv.id}`}
                        className="nbos-mono font-semibold text-[var(--nbos-accent)] hover:underline"
                      >
                        {inv.invoice_number}
                      </Link>
                      <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                        Issued {formatDisplayDate(inv.issue_date)} · Due{" "}
                        {formatDisplayDate(inv.due_date)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <p className="nbos-mono font-semibold">
                          {formatMoney(inv.total_amount, inv.currency)}
                        </p>
                        <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                          Due {formatMoney(inv.balance_due, inv.currency)}
                        </p>
                      </div>
                      <Badge tone={getStatusBadgeTone(inv.status)}>
                        {inv.status}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </PagePanel>

          <PagePanel
            title="Customer Payments"
            subtitle="Recorded receipts settled against customer invoices"
          >
            {customer.payments.length === 0 ? (
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                No payments recorded yet.
              </p>
            ) : (
              <ul className="space-y-2.5">
                {customer.payments.map((pay) => (
                  <li
                    key={pay.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <Link
                        href={`/app/finance/invoices/${pay.invoice_id}`}
                        className="nbos-mono font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                      >
                        {pay.invoice_number}
                      </Link>
                      <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                        {formatDisplayDate(pay.payment_date)} ·{" "}
                        {pay.method.replace("_", " ")}
                        {pay.reference ? ` · Ref ${pay.reference}` : ""}
                      </p>
                    </div>
                    <span className="nbos-mono font-semibold text-[var(--nbos-success)]">
                      {formatMoney(pay.amount, pay.currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </PagePanel>
        </div>
      )}

      {canReadCRM && (
        <div className="grid gap-6 lg:grid-cols-2">
          <PagePanel
            title="Linked CRM Contacts & Deals"
            subtitle="Commercial stakeholders and opportunities"
          >
            <div className="space-y-4 text-xs">
              <div>
                <p className="mb-2 font-semibold text-[var(--nbos-ink-secondary)]">
                  Contacts ({customer.crm_contacts.length})
                </p>
                {customer.crm_contacts.length === 0 ? (
                  <p className="text-[var(--nbos-ink-muted)]">
                    No CRM contacts linked to this customer.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {customer.crm_contacts.map((ct) => (
                      <li
                        key={ct.id}
                        className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3 py-2"
                      >
                        <div>
                          <Link
                            href={`/app/crm/contacts/${ct.id}`}
                            className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                          >
                            {ct.full_name}
                          </Link>
                          <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                            {ct.job_title || ct.email || "—"}
                          </p>
                        </div>
                        <ArrowUpRight
                          className="h-3.5 w-3.5 text-[var(--nbos-ink-muted)]"
                          aria-hidden="true"
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <p className="mb-2 font-semibold text-[var(--nbos-ink-secondary)]">
                  Deals ({customer.crm_deals.length})
                </p>
                {customer.crm_deals.length === 0 ? (
                  <p className="text-[var(--nbos-ink-muted)]">
                    No CRM deals associated with this customer yet.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {customer.crm_deals.map((d) => (
                      <li
                        key={d.id}
                        className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3 py-2"
                      >
                        <div>
                          <Link
                            href={`/app/crm/deals/${d.id}`}
                            className="font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)]"
                          >
                            {d.title}
                          </Link>
                          <p className="nbos-mono text-[11px] text-[var(--nbos-ink-muted)]">
                            {formatMoney(d.value_amount, d.currency)} ·{" "}
                            {d.stage_name}
                          </p>
                        </div>
                        <Badge tone={getStatusBadgeTone(d.status)}>
                          {d.status}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </PagePanel>

          <PagePanel
            title="Customer CRM Timeline"
            subtitle="Recent calls, emails, meetings, and conversion events"
          >
            <Timeline
              entries={customer.crm_interactions.map((item) => ({
                id: item.id,
                title: item.subject,
                description: item.body || undefined,
                actor: item.actor_name,
                timestamp: formatDisplayDateTime(item.occurred_at),
                badge: item.interaction_type.replace("_", " "),
              }))}
              emptyLabel="No CRM interactions linked to this customer yet."
            />
          </PagePanel>
        </div>
      )}

      {isModuleEnabled("projects") && hasPermission("projects.read") && (
        <PagePanel
          title={`Delivery Projects (${customer.projects?.length ?? 0})`}
          subtitle="Active and completed engagements linked to this canonical customer"
          action={
            <Link
              href="/app/projects"
              className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
            >
              Projects workspace →
            </Link>
          }
        >
          {!customer.projects || customer.projects.length === 0 ? (
            <p className="text-xs text-[var(--nbos-ink-muted)]">
              No delivery projects linked to this customer yet.
            </p>
          ) : (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {customer.projects.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <Link
                      href={`/app/projects/${p.id}`}
                      className="block truncate font-semibold text-[var(--nbos-ink-primary)] hover:text-[var(--nbos-accent)] hover:underline"
                    >
                      {p.code} — {p.name}
                    </Link>
                    <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                      Priority: {p.priority} · Progress: {p.progress_percent}%
                      {p.target_end_date ? ` · Target ${formatDisplayDate(p.target_end_date)}` : ""}
                    </p>
                  </div>
                  <Badge tone={getStatusBadgeTone(p.status)}>
                    {p.status.replace(/_/g, " ")}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </PagePanel>
      )}

      <Dialog
        open={editOpen}
        onClose={() => setEditOpen(false)}
        size="lg"
        title="Edit Canonical Customer"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Customer name" htmlFor="ecust-name" required>
              <Input
                id="ecust-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Company name" htmlFor="ecust-comp">
              <Input
                id="ecust-comp"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
              />
            </FormField>
            <FormField label="Billing email" htmlFor="ecust-email">
              <Input
                id="ecust-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </FormField>
            <FormField label="Phone" htmlFor="ecust-phone">
              <Input
                id="ecust-phone"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </FormField>
            <FormField label="Tax / VAT ID" htmlFor="ecust-tax">
              <Input
                id="ecust-tax"
                value={taxId}
                onChange={(e) => setTaxId(e.target.value)}
              />
            </FormField>
            <FormField label="Status" htmlFor="ecust-status">
              <Select
                id="ecust-status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </Select>
            </FormField>
          </div>
          <FormField label="Billing address" htmlFor="ecust-addr">
            <Input
              id="ecust-addr"
              value={billingAddress}
              onChange={(e) => setBillingAddress(e.target.value)}
            />
          </FormField>
          <FormField label="Notes" htmlFor="ecust-notes">
            <Textarea
              id="ecust-notes"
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
              onClick={() => setEditOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" loading={saving}>
              Save customer
            </Button>
          </div>
        </form>
      </Dialog>

      <CreateSaleDialog
        open={saleOpen}
        orgId={orgId}
        customers={[customer]}
        products={data.products}
        defaultCustomerId={customer.id}
        onClose={() => setSaleOpen(false)}
        onCreated={reload}
      />
      </div>
    </AppShell>
  );
}
