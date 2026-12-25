"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowUpRight, CheckCircle2, Edit3, FolderKanban, Package, Trash2, XCircle } from "lucide-react";
import { useAuth } from "@/lib/auth-context";
import { apiFetch, ApiClientError } from "@/lib/api-client";
import { useAsyncResource } from "@/lib/use-async-resource";
import type {
  CRMCompanyRead,
  CRMContactRead,
  CRMDealDetailRead,
  CRMPipelineRead,
  ERPCustomerRead,
  MemberRead,
  PaginatedResponse,
  ProjectDetailRead,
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
  formatMoney,
  getStatusBadgeTone,
} from "@/components/modules/module-shared";
import { CRMInteractionAndTaskPanel } from "@/components/modules/crm-timeline-panel";

export default function DealDetailPage() {
  return (
    <ModuleAccessGuard
      moduleCode="crm"
      moduleName="CRM"
      permission="crm.read"
      loadingLabel="Loading deal details..."
    >
      <DealDetailInner />
    </ModuleAccessGuard>
  );
}

function DealDetailInner() {
  const params = useParams<{ dealId: string }>();
  const router = useRouter();
  const { activeOrgId, hasPermission, isModuleEnabled } = useAuth();
  const toast = useToast();
  const orgId = activeOrgId ?? "";
  const dealId = params.dealId;

  const canWrite = hasPermission("crm.write");
  const canDelete = hasPermission("crm.delete");
  const canWriteTasks =
    isModuleEnabled("tasks") && hasPermission("tasks.write");
  const canReadCustomers =
    isModuleEnabled("erp_core") && hasPermission("erp_core.read");
  const canReadProjects =
    isModuleEnabled("projects") && hasPermission("projects.read");
  const canWriteProjects =
    isModuleEnabled("projects") && hasPermission("projects.write");
  const canReadInventory =
    isModuleEnabled("inventory") &&
    isModuleEnabled("warehouse") &&
    hasPermission("inventory.read");
  const canWriteInventory =
    isModuleEnabled("inventory") &&
    isModuleEnabled("warehouse") &&
    hasPermission("inventory.write");
  const canReadMembers = hasPermission("members.read");

  const [updatingStage, setUpdatingStage] = useState(false);
  const [launchingProject, setLaunchingProject] = useState(false);
  const [stockBusy, setStockBusy] = useState(false);
  const [lostModalOpen, setLostModalOpen] = useState(false);
  const [lostReason, setLostReason] = useState("");
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Edit deal state
  const [editTitle, setEditTitle] = useState("");
  const [editValue, setEditValue] = useState("0.00");
  const [editProb, setEditProb] = useState("20");
  const [editStageId, setEditStageId] = useState("");
  const [editCompanyId, setEditCompanyId] = useState("");
  const [editContactId, setEditContactId] = useState("");
  const [editCustomerId, setEditCustomerId] = useState("");
  const [editOwnerId, setEditOwnerId] = useState("");
  const [editCloseDate, setEditCloseDate] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editProductId, setEditProductId] = useState("");
  const [editWarehouseId, setEditWarehouseId] = useState("");
  const [editProductQty, setEditProductQty] = useState("");
  const [editAutoReserve, setEditAutoReserve] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const { data, loading, error, reload } = useAsyncResource<{
    deal: CRMDealDetailRead | null;
    pipeline: CRMPipelineRead | null;
    companies: CRMCompanyRead[];
    contacts: CRMContactRead[];
    customers: ERPCustomerRead[];
    products: { id: string; sku: string; name: string }[];
    warehouses: { id: string; code: string; name: string }[];
    members: MemberRead[];
  }>(
    async () => {
      const [deal, pipeline, compRes, contRes, custRes, prodRes, whRes, members] =
        await Promise.all([
          apiFetch<CRMDealDetailRead>(
            `/api/v1/organizations/${orgId}/crm/deals/${dealId}`
          ),
          apiFetch<CRMPipelineRead>(
            `/api/v1/organizations/${orgId}/crm/pipeline`
          ).catch(() => null),
          apiFetch<PaginatedResponse<CRMCompanyRead>>(
            `/api/v1/organizations/${orgId}/crm/companies?limit=100`
          ).catch(() => ({ items: [], total: 0, limit: 100, offset: 0 })),
          apiFetch<PaginatedResponse<CRMContactRead>>(
            `/api/v1/organizations/${orgId}/crm/contacts?limit=100`
          ).catch(() => ({ items: [], total: 0, limit: 100, offset: 0 })),
          canReadCustomers
            ? apiFetch<PaginatedResponse<ERPCustomerRead>>(
                `/api/v1/organizations/${orgId}/erp/customers?limit=100`
              ).catch(() => ({ items: [], total: 0, limit: 100, offset: 0 }))
            : Promise.resolve({ items: [], total: 0, limit: 100, offset: 0 }),
          canReadInventory
            ? apiFetch<PaginatedResponse<{ id: string; sku: string; name: string }>>(
                `/api/v1/organizations/${orgId}/erp/products?limit=100`
              ).catch(() => ({ items: [], total: 0, limit: 100, offset: 0 }))
            : Promise.resolve({ items: [], total: 0, limit: 100, offset: 0 }),
          canReadInventory
            ? apiFetch<{ id: string; code: string; name: string }[]>(
                `/api/v1/organizations/${orgId}/warehouses`
              ).catch(() => [])
            : Promise.resolve([]),
          canReadMembers
            ? apiFetch<MemberRead[]>(
                `/api/v1/organizations/${orgId}/members`
              ).catch(() => [])
            : Promise.resolve<MemberRead[]>([]),
        ]);
      return {
        deal,
        pipeline,
        companies: compRes.items,
        contacts: contRes.items,
        customers: custRes.items,
        products: prodRes.items,
        warehouses: whRes,
        members,
      };
    },
    {
      deal: null,
      pipeline: null,
      companies: [],
      contacts: [],
      customers: [],
      products: [],
      warehouses: [],
      members: [],
    },
    Boolean(orgId && dealId),
    [orgId, dealId, canReadCustomers, canReadInventory, canReadMembers]
  );

  const deal = data.deal;
  const stages = data.pipeline?.stages ?? [];
  const wonStage = stages.find((s) => s.is_won);
  const lostStage = stages.find((s) => s.is_lost);

  const moveStage = async (targetStageId: string, reason?: string) => {
    if (!deal) return;
    setUpdatingStage(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals/${deal.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          stage_id: targetStageId,
          ...(reason !== undefined ? { lost_reason: reason } : {}),
        }),
      });
      toast.success("Deal stage updated", "Pipeline status persisted.");
      reload();
    } catch (err) {
      toast.error(
        "Update failed",
        err instanceof ApiClientError ? err.message : "Could not move deal."
      );
    } finally {
      setUpdatingStage(false);
    }
  };

  const handleMarkLostSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!lostStage) return;
    setLostModalOpen(false);
    await moveStage(lostStage.id, lostReason.trim());
  };

  const launchDeliveryProject = async () => {
    if (!deal) return;
    setLaunchingProject(true);
    try {
      const created = await apiFetch<ProjectDetailRead>(
        `/api/v1/organizations/${orgId}/crm/deals/${deal.id}/create-project`,
        {
          method: "POST",
          body: JSON.stringify({}),
        }
      );
      toast.success("Delivery project ready", `${created.code} — ${created.name}`);
      reload();
      router.push(`/app/projects/${created.id}`);
    } catch (err) {
      toast.error(
        "Project handoff failed",
        err instanceof ApiClientError ? err.message : "Could not launch project."
      );
    } finally {
      setLaunchingProject(false);
    }
  };

  const openEditModal = () => {
    if (!deal) return;
    setEditTitle(deal.title);
    setEditValue(deal.value_amount);
    setEditProb(String(deal.probability ?? 20));
    setEditStageId(deal.stage_id);
    setEditCompanyId(deal.company_id ?? "");
    setEditContactId(deal.contact_id ?? "");
    setEditCustomerId(deal.erp_customer_id ?? "");
    setEditOwnerId(deal.owner_user_id ?? "");
    setEditCloseDate(deal.expected_close_date ?? "");
    setEditNotes(deal.notes);
    setEditProductId(deal.product_id ?? "");
    setEditWarehouseId(deal.warehouse_id ?? "");
    setEditProductQty(deal.product_quantity ?? "");
    setEditAutoReserve(Boolean(deal.auto_reserve_on_win));
    setEditError(null);
    setEditModalOpen(true);
  };

  const handleReserveStock = async () => {
    if (!deal) return;
    setStockBusy(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals/${deal.id}/reserve-stock`, {
        method: "POST",
      });
      toast.success("Stock reserved", "Reservation recorded against linked warehouse.");
      reload();
    } catch (err) {
      toast.error(
        "Reservation failed",
        err instanceof ApiClientError ? err.message : "Could not reserve stock."
      );
    } finally {
      setStockBusy(false);
    }
  };

  const handleReleaseStock = async () => {
    if (!deal) return;
    setStockBusy(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals/${deal.id}/release-stock`, {
        method: "POST",
      });
      toast.success("Reservation released", "Reserved inventory returned to available stock.");
      reload();
    } catch (err) {
      toast.error(
        "Release failed",
        err instanceof ApiClientError ? err.message : "Could not release stock."
      );
    } finally {
      setStockBusy(false);
    }
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!deal) return;
    setEditError(null);
    setSavingEdit(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals/${deal.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editTitle.trim(),
          stage_id: editStageId || undefined,
          company_id: editCompanyId || null,
          contact_id: editContactId || null,
          erp_customer_id: editCustomerId || null,
          owner_user_id: editOwnerId || null,
          value_amount: editValue.trim(),
          probability: Number(editProb),
          expected_close_date: editCloseDate || null,
          notes: editNotes.trim(),
          ...(canReadInventory
            ? {
                product_id: editProductId || null,
                warehouse_id: editWarehouseId || null,
                product_quantity: editProductQty ? editProductQty.trim() : null,
                auto_reserve_on_win: editAutoReserve,
              }
            : {}),
        }),
      });
      setEditModalOpen(false);
      toast.success("Deal updated", editTitle.trim());
      reload();
    } catch (err) {
      setEditError(
        err instanceof ApiClientError ? err.message : "Could not update deal."
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async () => {
    if (!deal) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/crm/deals/${deal.id}`, {
        method: "DELETE",
      });
      toast.success("Deal deleted", deal.title);
      router.push("/app/crm");
    } catch (err) {
      toast.error(
        "Delete failed",
        err instanceof ApiClientError ? err.message : "Could not delete deal."
      );
      setDeleteDialogOpen(false);
    } finally {
      setDeleting(false);
    }
  };

  if (loading && !deal) {
    return (
      <AppShell title="Deal Details">
        <LoadingState label="Loading deal workspace..." />
      </AppShell>
    );
  }

  if (error || !deal) {
    return (
      <AppShell title="Deal Details">
        <ErrorState
          title="Deal record unavailable"
          message={error ?? "Deal could not be loaded."}
          onRetry={reload}
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      title={deal.title}
      subtitle={`${formatMoney(deal.value_amount, deal.currency)} · Stage: ${
        deal.stage_name
      } (${deal.probability ?? 0}%)`}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={getStatusBadgeTone(deal.status)}>{deal.status}</Badge>
          {canWrite && (
            <>
              <Button variant="secondary" size="sm" onClick={openEditModal}>
                <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                Edit deal
              </Button>
              {wonStage && deal.status !== "won" && (
                <Button
                  size="sm"
                  disabled={updatingStage}
                  onClick={() => void moveStage(wonStage.id)}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark Won
                </Button>
              )}
              {lostStage && deal.status !== "lost" && (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={updatingStage}
                  onClick={() => {
                    setLostReason(deal.lost_reason ?? "");
                    setLostModalOpen(true);
                  }}
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Mark Lost
                </Button>
              )}
            </>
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

      {stages.length > 0 && (
        <PagePanel
          title="Stage Progression"
          subtitle="Select a stage below to update deal status and preserve conversion analytics"
        >
          <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {stages.map((s) => {
              const current = s.id === deal.stage_id;
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={!canWrite || updatingStage}
                  onClick={() =>
                    s.is_lost
                      ? setLostModalOpen(true)
                      : void moveStage(s.id)
                  }
                  className={`nbos-focusable rounded-[var(--nbos-radius-sm)] border px-3 py-2 text-left text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default ${
                    current
                      ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent-tint)] text-[var(--nbos-accent)]"
                      : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] text-[var(--nbos-ink-secondary)] hover:border-[var(--nbos-border-strong)]"
                  }`}
                >
                  <span className="block truncate">{s.name}</span>
                </button>
              );
            })}
          </div>
        </PagePanel>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <PagePanel title="Opportunity Details" className="lg:col-span-2">
          <dl className="grid gap-4 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Expected Value</dt>
              <dd className="nbos-mono mt-0.5 text-sm font-bold text-[var(--nbos-ink-primary)]">
                {formatMoney(deal.value_amount, deal.currency)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Win Probability</dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {deal.probability ?? 0}%
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">
                Expected Close Date
              </dt>
              <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {formatDisplayDate(deal.expected_close_date)}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--nbos-ink-muted)]">Deal Owner</dt>
              <dd className="mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                {deal.owner_name ?? "Unassigned"}
              </dd>
            </div>
            {deal.closed_at && (
              <div>
                <dt className="text-[var(--nbos-ink-muted)]">Closed At</dt>
                <dd className="nbos-mono mt-0.5 font-medium text-[var(--nbos-ink-primary)]">
                  {formatDisplayDateTime(deal.closed_at)}
                </dd>
              </div>
            )}
            {deal.lost_reason && (
              <div>
                <dt className="text-[var(--nbos-ink-muted)]">Lost Reason</dt>
                <dd className="mt-0.5 font-medium text-[var(--nbos-danger)]">
                  {deal.lost_reason}
                </dd>
              </div>
            )}
          </dl>
          {deal.notes && (
            <div className="mt-5 border-t border-[var(--nbos-border-subtle)] pt-4">
              <p className="text-xs font-semibold text-[var(--nbos-ink-muted)]">
                Notes
              </p>
              <p className="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-[var(--nbos-ink-secondary)]">
                {deal.notes}
              </p>
            </div>
          )}
        </PagePanel>

        <PagePanel
          title="Connected Accounts & Operations"
          subtitle="Shared CRM & ERP identities"
        >
          <div className="space-y-3 text-xs">
            {deal.company_id ? (
              <Link
                href={`/app/crm/companies/${deal.company_id}`}
                className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3 py-2 font-semibold text-[var(--nbos-ink-primary)] hover:border-[var(--nbos-border-strong)]"
              >
                <span>Company: {deal.company_name ?? "View Company"}</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <p className="text-[var(--nbos-ink-muted)]">No linked company</p>
            )}

            {deal.contact_id ? (
              <Link
                href={`/app/crm/contacts/${deal.contact_id}`}
                className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3 py-2 font-semibold text-[var(--nbos-ink-primary)] hover:border-[var(--nbos-border-strong)]"
              >
                <span>Contact: {deal.contact_name ?? "View Contact"}</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <p className="text-[var(--nbos-ink-muted)]">No linked contact</p>
            )}

            {deal.erp_customer_id ? (
              <Link
                href={
                  canReadCustomers
                    ? `/app/erp/customers/${deal.erp_customer_id}`
                    : "/app/erp"
                }
                className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-accent)]/40 bg-[var(--nbos-accent-tint)] px-3 py-2 font-semibold text-[var(--nbos-accent)] hover:border-[var(--nbos-accent)]"
              >
                <span>Open Canonical Customer 360</span>
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <p className="text-[var(--nbos-ink-muted)]">
                Link an ERP customer via Edit Deal or mark as won with a linked
                company/contact.
              </p>
            )}

            {canReadProjects && deal.linked_project ? (
              <Link
                href={`/app/projects/${deal.linked_project.id}`}
                className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-3 py-2 font-semibold text-[var(--nbos-ink-primary)] hover:border-[var(--nbos-accent)]"
              >
                <span className="flex items-center gap-2 truncate">
                  <FolderKanban className="h-3.5 w-3.5 text-[var(--nbos-accent)]" aria-hidden="true" />
                  <span className="truncate">
                    {deal.linked_project.code} — {deal.linked_project.name} ({deal.linked_project.progress_percent}%)
                  </span>
                </span>
                <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </Link>
            ) : (
              deal.status === "won" &&
              canWriteProjects && (
                <Button
                  size="sm"
                  variant="secondary"
                  className="w-full"
                  loading={launchingProject}
                  onClick={() => void launchDeliveryProject()}
                >
                  <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                  Launch Delivery Project
                </Button>
              )
            )}

            {canReadInventory && (
              <div className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-3">
                <p className="flex items-center gap-1.5 font-semibold text-[var(--nbos-ink-primary)]">
                  <Package className="h-3.5 w-3.5 text-[var(--nbos-accent)]" aria-hidden="true" />
                  Inventory Reservation
                </p>
                {deal.product_sku && deal.warehouse_name && deal.product_quantity ? (
                  <p className="text-[11px] text-[var(--nbos-ink-secondary)]">
                    {deal.product_quantity} × {deal.product_sku} ({deal.warehouse_name})
                    {deal.auto_reserve_on_win ? " · Auto-reserve on Win" : " · Manual reserve"}
                  </p>
                ) : (
                  <p className="text-[11px] text-[var(--nbos-ink-muted)]">
                    Link a product, warehouse, and quantity in Edit Deal to enable stock reservation.
                  </p>
                )}
                {deal.linked_reservation && (
                  <div className="flex items-center justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-2)] px-2.5 py-2">
                    <span className="nbos-mono text-[11px]">
                      {deal.linked_reservation.quantity} × {deal.linked_reservation.product_sku}
                    </span>
                    <Badge tone={getStatusBadgeTone(deal.linked_reservation.status)}>
                      {deal.linked_reservation.status}
                    </Badge>
                  </div>
                )}
                {canWriteInventory && deal.product_id && deal.warehouse_id && deal.product_quantity && (
                  deal.linked_reservation?.status === "active" ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="w-full"
                      loading={stockBusy}
                      onClick={() => void handleReleaseStock()}
                    >
                      Release Reserved Stock
                    </Button>
                  ) : (
                    deal.status !== "lost" &&
                    deal.linked_reservation?.status !== "fulfilled" && (
                      <Button
                        size="sm"
                        variant="secondary"
                        className="w-full"
                        loading={stockBusy}
                        onClick={() => void handleReserveStock()}
                      >
                        Reserve Stock
                      </Button>
                    )
                  )
                )}
              </div>
            )}
          </div>
        </PagePanel>
      </div>

      <CRMInteractionAndTaskPanel
        orgId={orgId}
        entityType="deal"
        entityId={deal.id}
        interactions={deal.interactions}
        tasks={deal.tasks}
        canWrite={canWrite}
        canWriteTasks={canWriteTasks}
        onReload={reload}
      />

      <Dialog
        open={lostModalOpen}
        onClose={() => setLostModalOpen(false)}
        title="Close Deal as Lost"
      >
        <form onSubmit={handleMarkLostSubmit} className="space-y-4">
          <FormField label="Lost reason" htmlFor="deal-lost-reason">
            <Input
              id="deal-lost-reason"
              value={lostReason}
              onChange={(e) => setLostReason(e.target.value)}
              placeholder="Pricing, timeline, feature gap..."
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setLostModalOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="danger">
              Mark Deal Lost
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        size="lg"
        title="Edit Deal"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="Title" htmlFor="ed-title" required>
              <Input
                id="ed-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Value amount" htmlFor="ed-val" required>
              <Input
                id="ed-val"
                value={editValue}
                onChange={(e) => setEditValue(e.target.value)}
                required
              />
            </FormField>
            <FormField label="Stage" htmlFor="ed-stage">
              <Select
                id="ed-stage"
                value={editStageId}
                onChange={(e) => setEditStageId(e.target.value)}
              >
                {stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Probability (%)" htmlFor="ed-prob">
              <Input
                id="ed-prob"
                type="number"
                min={0}
                max={100}
                value={editProb}
                onChange={(e) => setEditProb(e.target.value)}
              />
            </FormField>
            <FormField label="Company" htmlFor="ed-comp">
              <Select
                id="ed-comp"
                value={editCompanyId}
                onChange={(e) => setEditCompanyId(e.target.value)}
              >
                <option value="">None</option>
                {data.companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField label="Contact" htmlFor="ed-cont">
              <Select
                id="ed-cont"
                value={editContactId}
                onChange={(e) => setEditContactId(e.target.value)}
              >
                <option value="">None</option>
                {data.contacts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.first_name} {c.last_name}
                  </option>
                ))}
              </Select>
            </FormField>
            {data.customers.length > 0 && (
              <FormField label="ERP Customer" htmlFor="ed-cust">
                <Select
                  id="ed-cust"
                  value={editCustomerId}
                  onChange={(e) => setEditCustomerId(e.target.value)}
                >
                  <option value="">Auto-inferred</option>
                  {data.customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.customer_code})
                    </option>
                  ))}
                </Select>
              </FormField>
            )}
            <FormField label="Expected close date" htmlFor="ed-close">
              <Input
                id="ed-close"
                type="date"
                value={editCloseDate}
                onChange={(e) => setEditCloseDate(e.target.value)}
              />
            </FormField>
          </div>
          {data.members.length > 0 && (
            <FormField label="Owner" htmlFor="ed-owner">
              <Select
                id="ed-owner"
                value={editOwnerId}
                onChange={(e) => setEditOwnerId(e.target.value)}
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
          {canReadInventory && (
            <div className="space-y-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] p-3">
              <p className="text-xs font-semibold">Inventory Linkage (Optional)</p>
              <div className="grid gap-3 sm:grid-cols-3">
                <FormField label="Product SKU" htmlFor="ed-prod">
                  <Select
                    id="ed-prod"
                    value={editProductId}
                    onChange={(e) => setEditProductId(e.target.value)}
                  >
                    <option value="">None</option>
                    {data.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.sku} — {p.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Warehouse" htmlFor="ed-wh">
                  <Select
                    id="ed-wh"
                    value={editWarehouseId}
                    onChange={(e) => setEditWarehouseId(e.target.value)}
                  >
                    <option value="">None</option>
                    {data.warehouses.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.code} — {w.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField label="Quantity" htmlFor="ed-qty">
                  <Input
                    id="ed-qty"
                    type="number"
                    step="0.001"
                    min="0.001"
                    value={editProductQty}
                    onChange={(e) => setEditProductQty(e.target.value)}
                  />
                </FormField>
              </div>
              {canWriteInventory && (
                <label className="flex cursor-pointer items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={editAutoReserve}
                    onChange={(e) => setEditAutoReserve(e.target.checked)}
                  />
                  Auto-reserve stock when moved to Won (auto-releases if Lost)
                </label>
              )}
            </div>
          )}
          <FormField label="Notes" htmlFor="ed-notes">
            <Textarea
              id="ed-notes"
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
              Save deal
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
        title="Delete Deal"
        description={`Delete "${deal.title}" permanently?`}
        confirmLabel="Delete deal"
      />
      </div>
    </AppShell>
  );
}
