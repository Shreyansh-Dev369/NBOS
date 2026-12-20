"use client";

import { useState, type FormEvent } from "react";
import { ModuleAccessGuard } from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable, type TableColumn } from "@/components/ui/data-table";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { MetricStrip } from "@/components/ui/metric-card";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { InvitationRead, MemberRead, RoleRead } from "@/lib/types";

interface TeamBundle {
  members: MemberRead[];
  invitations: InvitationRead[];
  roles: RoleRead[];
}

const EMPTY_TEAM: TeamBundle = { members: [], invitations: [], roles: [] };

export default function TeamPage() {
  return (
    <ModuleAccessGuard
      moduleName="Team & Members"
      permission="members.read"
      loadingLabel="Loading workspace members..."
    >
      <TeamPageInner />
    </ModuleAccessGuard>
  );
}

function TeamPageInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;

  const { data, loading, error, reload, setData } = useAsyncResource<TeamBundle>(
    async () => {
      const [mData, iData] = await Promise.all([
        apiFetch<MemberRead[]>(`/api/v1/organizations/${orgId}/members`),
        apiFetch<InvitationRead[]>(`/api/v1/organizations/${orgId}/invitations`),
      ]);
      const rData = hasPermission("roles.read")
        ? await apiFetch<RoleRead[]>(`/api/v1/organizations/${orgId}/roles`)
        : [];
      return { members: mData, invitations: iData, roles: rData };
    },
    EMPTY_TEAM,
    Boolean(orgId),
    [orgId]
  );

  const [mutationError, setMutationError] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState("");
  const [selectedRoleId, setSelectedRoleId] = useState("");
  const [latestInviteToken, setLatestInviteToken] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const defaultRoleId =
    selectedRoleId ||
    data.roles.find((r) => r.slug === "employee")?.id ||
    data.roles[0]?.id ||
    "";

  const onInvite = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || !defaultRoleId) return;
    setInviting(true);
    setMutationError(null);
    setLatestInviteToken(null);
    try {
      const created = await apiFetch<InvitationRead>(
        `/api/v1/organizations/${orgId}/invitations`,
        {
          method: "POST",
          body: JSON.stringify({ email: inviteEmail, role_id: defaultRoleId }),
        }
      );
      setData((prev) => ({
        ...prev,
        invitations: [created, ...prev.invitations],
      }));
      setLatestInviteToken(created.invitation_token ?? null);
      setInviteEmail("");
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to create invitation."
      );
    } finally {
      setInviting(false);
    }
  };

  const onChangeRole = async (membershipId: string, roleId: string) => {
    if (!orgId) return;
    setMutationError(null);
    try {
      const updated = await apiFetch<MemberRead>(
        `/api/v1/organizations/${orgId}/members/${membershipId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ role_id: roleId }),
        }
      );
      setData((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.membership_id === membershipId ? updated : m
        ),
      }));
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to update role."
      );
    }
  };

  const memberColumns: TableColumn<MemberRead>[] = [
    {
      key: "name",
      header: "Member",
      render: (m) => (
        <div>
          <p className="font-semibold">{m.full_name}</p>
          <p className="text-xs text-[var(--nbos-ink-muted)]">{m.email}</p>
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (m) =>
        hasPermission("members.manage") && data.roles.length > 0 ? (
          <Select
            aria-label={`Role for ${m.email}`}
            value={m.role_id}
            onChange={(e) => void onChangeRole(m.membership_id, e.target.value)}
            className="max-w-[180px]"
          >
            {data.roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </Select>
        ) : (
          <Badge tone="neutral">{m.role_name}</Badge>
        ),
    },
    {
      key: "status",
      header: "Status",
      render: (m) => (
        <Badge tone={m.status === "active" ? "success" : "warning"}>
          {m.status}
        </Badge>
      ),
    },
    {
      key: "joined",
      header: "Joined",
      align: "right",
      render: (m) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {new Date(m.joined_at).toLocaleDateString()}
        </span>
      ),
    },
  ];

  const inviteColumns: TableColumn<InvitationRead>[] = [
    {
      key: "email",
      header: "Email",
      render: (i) => <span className="text-sm font-medium">{i.email}</span>,
    },
    {
      key: "role",
      header: "Role",
      render: (i) => <Badge tone="neutral">{i.role_name}</Badge>,
    },
    {
      key: "status",
      header: "Status",
      render: (i) => (
        <Badge tone={i.status === "accepted" ? "success" : "accent"}>
          {i.status}
        </Badge>
      ),
    },
    {
      key: "expires",
      header: "Expires",
      align: "right",
      render: (i) => (
        <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
          {new Date(i.expires_at).toLocaleDateString()}
        </span>
      ),
    },
  ];

  const displayError = mutationError ?? error;

  return (
    <AppShell
      title="Team & Invitations"
      subtitle="Manage organization memberships, role assignments, and pending invitations."
    >
      <div className="space-y-6">
        {displayError && <ErrorState message={displayError} onRetry={reload} />}

        <MetricStrip
          columnsClass="sm:grid-cols-3"
          items={[
            { label: "Active Members", value: data.members.length },
            { label: "Issued Invitations", value: data.invitations.length },
            { label: "Available Roles", value: data.roles.length },
          ]}
        />

        {hasPermission("members.invite") && data.roles.length > 0 && (
          <PagePanel title="Invite team member">
            <form
              onSubmit={(e) => void onInvite(e)}
              className="grid items-end gap-3 sm:grid-cols-12"
            >
              <div className="sm:col-span-6">
                <FormField label="Email address" htmlFor="invite-email" required>
                  <Input
                    id="invite-email"
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="colleague@company.com"
                  />
                </FormField>
              </div>
              <div className="sm:col-span-4">
                <FormField label="Assigned Role" htmlFor="invite-role" required>
                  <Select
                    id="invite-role"
                    value={defaultRoleId}
                    onChange={(e) => setSelectedRoleId(e.target.value)}
                  >
                    {data.roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" className="w-full" loading={inviting}>
                  Send invite
                </Button>
              </div>
            </form>

            {latestInviteToken && (
              <div className="mt-4 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-accent)]/40 bg-[var(--nbos-tint-ice)] p-3.5 text-xs">
                <p className="font-semibold text-[var(--nbos-accent)]">
                  Invitation token generated (email delivery requires SMTP
                  integration):
                </p>
                <p className="nbos-mono mt-1 break-all text-[var(--nbos-ink-primary)]">
                  {latestInviteToken}
                </p>
              </div>
            )}
          </PagePanel>
        )}

        <section className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
            Active Members ({data.members.length})
          </h2>
          <DataTable
            columns={memberColumns}
            rows={data.members}
            rowKey={(m) => m.membership_id}
            loading={loading}
          />
        </section>

        <section className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
            Invitations ({data.invitations.length})
          </h2>
          <DataTable
            columns={inviteColumns}
            rows={data.invitations}
            rowKey={(i) => i.id}
            loading={loading}
            emptyTitle="No invitations issued"
            emptyDescription="Invite colleagues above to onboard them into this organization."
          />
        </section>
      </div>
    </AppShell>
  );
}
