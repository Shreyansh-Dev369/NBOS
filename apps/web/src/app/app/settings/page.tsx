"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Blocks, Palette, Plug, ScrollText, ShieldCheck, Users } from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { OrganizationRead } from "@/lib/types";

export default function SettingsPage() {
  const { activeMembership, hasPermission, refreshMe } = useAuth();
  const orgId = activeMembership?.organization_id;
  const canUpdate = hasPermission("org.update");

  const { data: org, loading, error, reload } =
    useAsyncResource<OrganizationRead | null>(
      () => apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`),
      null,
      Boolean(orgId),
      [orgId]
    );

  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);

  const onSaveOrg = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!orgId || !canUpdate) return;
    const fd = new FormData(e.currentTarget);
    setSaving(true);
    setSavedMsg(null);
    setMutationError(null);
    try {
      await apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`, {
        method: "PATCH",
        body: JSON.stringify({
          name: String(fd.get("name") || "").trim(),
          industry: String(fd.get("industry") || "").trim(),
          currency: String(fd.get("currency") || "USD").trim(),
          timezone: String(fd.get("timezone") || "UTC").trim(),
        }),
      });
      await refreshMe();
      await reload();
      setSavedMsg("Organization settings updated.");
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update organization settings."
      );
    } finally {
      setSaving(false);
    }
  };

  const governanceLinks = [
    {
      label: "Module Registry",
      desc: "Enable or disable workspace modules with prerequisite validation.",
      href: "/app/modules",
      perm: "modules.read",
      icon: Blocks,
    },
    {
      label: "Team & Invitations",
      desc: "Invite colleagues and manage membership roles.",
      href: "/app/team",
      perm: "members.read",
      icon: Users,
    },
    {
      label: "Roles & RBAC",
      desc: "Inspect system roles and configure custom permission sets.",
      href: "/app/roles",
      perm: "roles.read",
      icon: ShieldCheck,
    },
    {
      label: "Audit Trail",
      desc: "Review immutable security and mutation logs.",
      href: "/app/audit",
      perm: "audit.read",
      icon: ScrollText,
    },
    {
      label: "Integrations & AI Status",
      desc: "Inspect active LLM/embedding adapters and connector state.",
      href: "/app/integrations",
      perm: "integrations.read",
      icon: Plug,
    },
    {
      label: "Design System Inspector",
      desc: "Internal brand tokens, light/dark themes, and reusable UI primitives.",
      href: "/app/design-system",
      perm: "org.update",
      icon: Palette,
    },
  ].filter((item) => hasPermission(item.perm));

  return (
    <AppShell
      title="Workspace Settings"
      subtitle="Organization profile, locale and currency defaults, and governance administration."
    >
      {loading && !org ? (
        <LoadingState />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : org ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <PagePanel
              title="Organization Profile"
              subtitle={`Tenant slug: /${org.slug}`}
              action={<Badge tone="success">{org.status}</Badge>}
            >
              {mutationError && (
                <div className="mb-4">
                  <ErrorState title="Save failed" message={mutationError} />
                </div>
              )}
              {savedMsg && (
                <div
                  role="status"
                  className="mb-4 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-success)]/30 bg-[var(--nbos-success-tint)] px-3.5 py-2.5 text-xs font-semibold text-[var(--nbos-success)]"
                >
                  {savedMsg}
                </div>
              )}

              <form
                key={org.updated_at}
                onSubmit={(e) => void onSaveOrg(e)}
                className="space-y-4"
              >
                <FormField label="Organization Name" htmlFor="set-name" required>
                  <Input
                    id="set-name"
                    name="name"
                    defaultValue={org.name}
                    disabled={!canUpdate}
                    required
                    minLength={2}
                  />
                </FormField>

                <div className="grid gap-4 sm:grid-cols-2">
                  <FormField label="Industry" htmlFor="set-industry" required>
                    <Input
                      id="set-industry"
                      name="industry"
                      defaultValue={org.industry}
                      disabled={!canUpdate}
                      required
                    />
                  </FormField>

                  <FormField label="Reporting Currency" htmlFor="set-currency">
                    <Select
                      id="set-currency"
                      name="currency"
                      defaultValue={org.currency}
                      disabled={!canUpdate}
                    >
                      <option value="USD">USD</option>
                      <option value="INR">INR</option>
                      <option value="EUR">EUR</option>
                      <option value="GBP">GBP</option>
                    </Select>
                  </FormField>
                </div>

                <FormField label="Timezone" htmlFor="set-timezone">
                  <Select
                    id="set-timezone"
                    name="timezone"
                    defaultValue={org.timezone}
                    disabled={!canUpdate}
                  >
                    <option value="UTC">UTC</option>
                    <option value="Asia/Kolkata">Asia/Kolkata</option>
                    <option value="America/New_York">America/New_York</option>
                    <option value="Europe/London">Europe/London</option>
                  </Select>
                </FormField>

                {canUpdate ? (
                  <div className="flex justify-end border-t border-[var(--nbos-border-subtle)] pt-4">
                    <Button type="submit" loading={saving}>
                      Save changes
                    </Button>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    Read-only view. Editing requires the `org.update` permission.
                  </p>
                )}
              </form>
            </PagePanel>
          </div>

          <aside className="space-y-4 lg:col-span-5">
            <PagePanel
              title="Governance & Configuration"
              subtitle="Only areas permitted by your active role are displayed."
            >
              {governanceLinks.length === 0 ? (
                <p className="text-xs text-[var(--nbos-ink-muted)]">
                  No additional governance controls assigned to your role.
                </p>
              ) : (
                <div className="space-y-2">
                  {governanceLinks.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className="nbos-focusable flex items-start gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/60 p-3.5 transition-colors hover:border-[var(--nbos-border-strong)] hover:bg-[var(--nbos-surface-2)]/50"
                      >
                        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-accent)]" />
                        <div>
                          <p className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                            {item.label}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                            {item.desc}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </PagePanel>
          </aside>
        </div>
      ) : null}
    </AppShell>
  );
}
