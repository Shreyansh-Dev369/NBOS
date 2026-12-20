"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import {
  Blocks,
  KeyRound,
  Palette,
  Plug,
  ScrollText,
  ShieldCheck,
  Users,
} from "lucide-react";
import { AppShell } from "@/components/shell/app-shell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmationDialog } from "@/components/ui/confirmation-dialog";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { SectionTabs } from "@/components/ui/section-tabs";
import { Switch } from "@/components/ui/selection-controls";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { useToast } from "@/components/ui/toast";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import {
  formatWorkspaceDate,
  useUserPreferences,
  type DateFormatPreference,
  type DensityPreference,
} from "@/lib/preferences-context";
import { useTheme } from "@/lib/theme-context";
import type { ModuleRead, OrganizationRead, UserSessionRead } from "@/lib/types";
import { useAsyncResource } from "@/lib/use-async-resource";

type SettingsTab = "all" | "personal" | "organization" | "security" | "modules";

export default function SettingsPage() {
  const { user, activeMembership, hasPermission, refreshMe } = useAuth();
  const { theme, setTheme } = useTheme();
  const { prefs, updatePreferences } = useUserPreferences();
  const { notify } = useToast();

  const orgId = activeMembership?.organization_id;
  const canReadOrg = hasPermission("org.read");
  const canUpdateOrg = hasPermission("org.update");
  const canReadModules = hasPermission("modules.read");
  const canConfigModules = hasPermission("modules.configure");

  const [tab, setTab] = useState<SettingsTab>("all");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const qTab = sp.get("tab");
    if (
      qTab === "personal" ||
      qTab === "organization" ||
      qTab === "security" ||
      qTab === "modules"
    ) {
      queueMicrotask(() => setTab(qTab));
    }
  }, []);

  const {
    data: org,
    loading: loadingOrg,
    error: orgError,
    reload: reloadOrg,
  } = useAsyncResource<OrganizationRead | null>(
    () => apiFetch<OrganizationRead>(`/api/v1/organizations/${orgId}`),
    null,
    Boolean(orgId && canReadOrg),
    [orgId, canReadOrg]
  );

  const {
    data: sessions,
    loading: loadingSessions,
    reload: reloadSessions,
  } = useAsyncResource<UserSessionRead[]>(
    async () => {
      const res = await apiFetch<UserSessionRead[]>("/api/v1/auth/sessions");
      return Array.isArray(res) ? res : [];
    },
    [],
    Boolean(user),
    [user?.id]
  );

  const {
    data: modules,
    reload: reloadModules,
  } = useAsyncResource<ModuleRead[]>(
    async () => {
      const res = await apiFetch<ModuleRead[]>(
        `/api/v1/organizations/${orgId}/modules`
      );
      return Array.isArray(res) ? res : [];
    },
    [],
    Boolean(orgId && canReadModules),
    [orgId, canReadModules]
  );

  // Organization form state
  const [savingOrg, setSavingOrg] = useState(false);
  const [savedOrgMsg, setSavedOrgMsg] = useState<string | null>(null);
  const [orgMutationError, setOrgMutationError] = useState<string | null>(null);

  // Personal profile & preferences state
  const [confirmDisableMod, setConfirmDisableMod] = useState<ModuleRead | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Password & session state
  const [changingPw, setChangingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [togglingModule, setTogglingModule] = useState<string | null>(null);

  const onSaveOrg = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!orgId || !canUpdateOrg) return;
    const fd = new FormData(e.currentTarget);
    setSavingOrg(true);
    setSavedOrgMsg(null);
    setOrgMutationError(null);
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
      await reloadOrg();
      setSavedOrgMsg("Organization settings updated.");
    } catch (err) {
      setOrgMutationError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to update organization settings."
      );
    } finally {
      setSavingOrg(false);
    }
  };

  const onSaveProfile = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const fullName = String(fd.get("full_name") || "").trim();
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileError(null);
    try {
      await apiFetch("/api/v1/auth/me", {
        method: "PATCH",
        body: JSON.stringify({ full_name: fullName }),
      });
      await refreshMe();
      setProfileMsg("Personal profile updated.");
      notify({ title: "Profile updated", tone: "success" });
    } catch (err) {
      setProfileError(
        err instanceof ApiClientError ? err.message : "Unable to update profile."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const syncPrefPatch = (patch: Record<string, unknown>) => {
    void apiFetch("/api/v1/auth/me", {
      method: "PATCH",
      body: JSON.stringify({ preferences: patch }),
    }).catch((err) => {
      notify({
        title: "Preference sync failed",
        description:
          err instanceof ApiClientError
            ? err.message
            : "Saved in browser storage, but server persistence failed.",
        tone: "danger",
      });
    });
  };

  const onChangePassword = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const currentPassword = String(fd.get("current_password") || "");
    const newPassword = String(fd.get("new_password") || "");
    setChangingPw(true);
    setPwMsg(null);
    setPwError(null);
    try {
      await apiFetch<void>("/api/v1/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      form.reset();
      setPwMsg("Password updated successfully.");
      notify({ title: "Password updated", tone: "success" });
      reloadSessions();
    } catch (err) {
      setPwError(
        err instanceof ApiClientError ? err.message : "Unable to change password."
      );
    } finally {
      setChangingPw(false);
    }
  };

  const revokeSession = async (sessionId: string) => {
    setRevokingId(sessionId);
    try {
      await apiFetch<void>(`/api/v1/auth/sessions/${sessionId}/revoke`, {
        method: "POST",
      });
      notify({ title: "Session revoked", tone: "success" });
      reloadSessions();
    } catch (err) {
      notify({
        title: "Could not revoke session",
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: "danger",
      });
    } finally {
      setRevokingId(null);
    }
  };

  const executeToggleModule = async (mod: ModuleRead) => {
    if (!orgId || !canConfigModules) return;
    setTogglingModule(mod.code);
    try {
      await apiFetch(`/api/v1/organizations/${orgId}/modules/${mod.code}`, {
        method: "PUT",
        body: JSON.stringify({ enabled: !mod.enabled }),
      });
      await refreshMe();
      reloadModules();
      notify({
        title: `${mod.name} ${!mod.enabled ? "enabled" : "disabled"}`,
        tone: "success",
      });
    } catch (err) {
      notify({
        title: "Unable to update module",
        description: err instanceof ApiClientError ? err.message : undefined,
        tone: "danger",
      });
    } finally {
      setTogglingModule(null);
      setConfirmDisableMod(null);
    }
  };

  const toggleModule = (mod: ModuleRead) => {
    if (!orgId || !canConfigModules) return;
    if (mod.enabled) {
      setConfirmDisableMod(mod);
      return;
    }
    void executeToggleModule(mod);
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

  const showOrganization = tab === "all" || tab === "organization";
  const showPersonal = tab === "all" || tab === "personal";
  const showSecurity = tab === "all" || tab === "security";
  const showModules = tab === "all" || tab === "modules";

  return (
    <AppShell
      title="Settings"
      subtitle="Personal profile, workspace preferences, organization configuration, access security, and modules."
    >
      <div className="space-y-6">
        <SectionTabs
          ariaLabel="Settings sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { code: "all", label: "All Sections" },
            { code: "personal", label: "Personal & Preferences" },
            ...(canReadOrg ? [{ code: "organization" as const, label: "Organization" }] : []),
            { code: "security", label: "Access & Security" },
            ...(canReadModules ? [{ code: "modules" as const, label: "Modules" }] : []),
          ]}
        />

        {/* Organization + Governance */}
        {showOrganization && canReadOrg && (
          <>
            {loadingOrg && !org ? (
              <LoadingState label="Loading organization settings..." />
            ) : orgError ? (
              <ErrorState message={orgError} onRetry={reloadOrg} />
            ) : org ? (
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="min-w-0 lg:col-span-7">
                  <PagePanel
                    title="Organization Profile"
                    subtitle={`Tenant slug: /${org.slug}`}
                    action={<Badge tone="success">{org.status}</Badge>}
                  >
                    {orgMutationError && (
                      <div className="mb-4">
                        <ErrorState title="Save failed" message={orgMutationError} />
                      </div>
                    )}
                    {savedOrgMsg && (
                      <div
                        role="status"
                        className="mb-4 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-success)]/30 bg-[var(--nbos-success-tint)] px-3.5 py-2.5 text-xs font-semibold text-[var(--nbos-success)]"
                      >
                        {savedOrgMsg}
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
                          disabled={!canUpdateOrg}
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
                            disabled={!canUpdateOrg}
                            required
                          />
                        </FormField>

                        <FormField label="Reporting Currency" htmlFor="set-currency">
                          <Select
                            id="set-currency"
                            name="currency"
                            defaultValue={org.currency}
                            disabled={!canUpdateOrg}
                          >
                            {Array.from(
                              new Set(["USD", "INR", "EUR", "GBP", org.currency].filter(Boolean))
                            ).map((cur) => (
                              <option key={cur} value={cur}>
                                {cur}
                              </option>
                            ))}
                          </Select>
                        </FormField>
                      </div>

                      <FormField label="Timezone" htmlFor="set-timezone">
                        <Select
                          id="set-timezone"
                          name="timezone"
                          defaultValue={org.timezone}
                          disabled={!canUpdateOrg}
                        >
                          {Array.from(
                            new Set(
                              [
                                "UTC",
                                "Asia/Kolkata",
                                "America/New_York",
                                "Europe/London",
                                org.timezone,
                              ].filter(Boolean)
                            )
                          ).map((tz) => (
                            <option key={tz} value={tz}>
                              {tz}
                            </option>
                          ))}
                        </Select>
                      </FormField>

                      {canUpdateOrg ? (
                        <div className="flex justify-end border-t border-[var(--nbos-border-subtle)] pt-4">
                          <Button type="submit" loading={savingOrg}>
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

                <aside className="min-w-0 lg:col-span-5">
                  <PagePanel
                    title="Governance & Administration"
                    subtitle="Entry points available to your active role."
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
                              <Icon
                                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--nbos-accent)]"
                                aria-hidden="true"
                              />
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
          </>
        )}

        {/* Personal Profile & Preferences */}
        {showPersonal && user && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-6">
              <PagePanel
                title="Personal Profile"
                subtitle="Your authenticated identity across NBOS organizations."
              >
                {profileError && (
                  <div className="mb-4">
                    <ErrorState title="Update failed" message={profileError} />
                  </div>
                )}
                {profileMsg && (
                  <div
                    role="status"
                    className="mb-4 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-success)]/30 bg-[var(--nbos-success-tint)] px-3.5 py-2.5 text-xs font-semibold text-[var(--nbos-success)]"
                  >
                    {profileMsg}
                  </div>
                )}

                <div className="mb-4 flex items-center gap-3 border-b border-[var(--nbos-border-subtle)] pb-4">
                  <Avatar name={user.full_name} size="lg" status="online" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--nbos-ink-primary)]">
                      {user.full_name}
                    </p>
                    <p className="truncate text-xs text-[var(--nbos-ink-muted)]">
                      {user.email}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-2">
                      <Badge tone="accent">{activeMembership?.role_name ?? "Member"}</Badge>
                      <span className="nbos-mono text-[10px] text-[var(--nbos-ink-muted)]">
                        Joined {formatWorkspaceDate(user.created_at, prefs.dateFormat)}
                      </span>
                    </div>
                  </div>
                </div>

                <form
                  key={user.full_name}
                  onSubmit={(e) => void onSaveProfile(e)}
                  className="space-y-4"
                >
                  <FormField label="Full Name" htmlFor="prof-name" required>
                    <Input
                      id="prof-name"
                      name="full_name"
                      defaultValue={user.full_name}
                      required
                      minLength={2}
                    />
                  </FormField>
                  <FormField label="Work Email" htmlFor="prof-email">
                    <Input id="prof-email" value={user.email} disabled />
                  </FormField>
                  <div className="flex justify-end">
                    <Button type="submit" loading={savingProfile}>
                      Update profile
                    </Button>
                  </div>
                </form>
              </PagePanel>
            </div>

            <div className="min-w-0 lg:col-span-6">
              <PagePanel
                title="Display & Shell Preferences"
                subtitle="Persisted across sessions and synced to your account."
              >
                <div className="space-y-5">
                  <FormField label="Color Theme" htmlFor="pref-theme">
                    <Select
                      id="pref-theme"
                      value={theme}
                      onChange={(e) => {
                        const next = e.target.value === "dark" ? "dark" : "light";
                        setTheme(next);
                        syncPrefPatch({ theme: next });
                      }}
                    >
                      <option value="light">Light (Architectural Paper)</option>
                      <option value="dark">Dark (Obsidian Slate)</option>
                    </Select>
                  </FormField>

                  <Switch
                    checked={prefs.sidebarCollapsed}
                    onChange={(next) => {
                      updatePreferences({ sidebarCollapsed: next });
                      syncPrefPatch({ sidebar_collapsed: next });
                    }}
                    label="Collapse navigation sidebar by default"
                    description="Uses compact icon-only rail with hover tooltips on desktop."
                  />

                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="Date Format" htmlFor="pref-date">
                      <Select
                        id="pref-date"
                        value={prefs.dateFormat}
                        onChange={(e) => {
                          const next = e.target.value as DateFormatPreference;
                          updatePreferences({ dateFormat: next });
                          syncPrefPatch({ date_format: next });
                        }}
                      >
                        <option value="iso">YYYY-MM-DD (ISO)</option>
                        <option value="short">MMM D, YYYY</option>
                        <option value="eu">DD/MM/YYYY</option>
                      </Select>
                    </FormField>

                    <FormField label="Workspace Density" htmlFor="pref-density">
                      <Select
                        id="pref-density"
                        value={prefs.density}
                        onChange={(e) => {
                          const next = e.target.value as DensityPreference;
                          updatePreferences({ density: next });
                          syncPrefPatch({ density: next });
                        }}
                      >
                        <option value="comfortable">Comfortable</option>
                        <option value="compact">Compact</option>
                      </Select>
                    </FormField>
                  </div>
                </div>
              </PagePanel>
            </div>
          </div>
        )}

        {/* Access & Security */}
        {showSecurity && user && (
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-5">
              <PagePanel
                title="Password Security"
                subtitle="Argon2id hashed credentials with complexity enforcement."
                action={<KeyRound className="h-4 w-4 text-[var(--nbos-ink-muted)]" />}
              >
                {pwError && (
                  <div className="mb-4">
                    <ErrorState title="Password update failed" message={pwError} />
                  </div>
                )}
                {pwMsg && (
                  <div
                    role="status"
                    className="mb-4 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-success)]/30 bg-[var(--nbos-success-tint)] px-3.5 py-2.5 text-xs font-semibold text-[var(--nbos-success)]"
                  >
                    {pwMsg}
                  </div>
                )}
                <form onSubmit={(e) => void onChangePassword(e)} className="space-y-4">
                  <FormField
                    label="Current Password"
                    htmlFor="sec-cur-pw"
                    required
                  >
                    <Input
                      id="sec-cur-pw"
                      name="current_password"
                      type="password"
                      required
                    />
                  </FormField>
                  <FormField
                    label="New Password"
                    htmlFor="sec-new-pw"
                    hint="At least 10 characters including letters and numbers."
                    required
                  >
                    <Input
                      id="sec-new-pw"
                      name="new_password"
                      type="password"
                      minLength={10}
                      required
                    />
                  </FormField>
                  <div className="flex justify-end">
                    <Button type="submit" loading={changingPw}>
                      Change password
                    </Button>
                  </div>
                </form>
              </PagePanel>
            </div>

            <div className="min-w-0 lg:col-span-7">
              <PagePanel
                title="Active Sessions"
                subtitle="Rotating refresh sessions issued for your account."
              >
                {loadingSessions && sessions.length === 0 ? (
                  <LoadingState label="Loading sessions..." />
                ) : sessions.length === 0 ? (
                  <p className="text-xs text-[var(--nbos-ink-muted)]">
                    No active session records returned.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--nbos-border-subtle)] text-xs">
                    {sessions.map((s) => (
                      <li
                        key={s.id}
                        className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-semibold text-[var(--nbos-ink-primary)]">
                              {s.user_agent || "Browser session"}
                            </span>
                            {s.is_current && <Badge tone="success">Current</Badge>}
                          </div>
                          <p className="nbos-mono mt-0.5 text-[11px] text-[var(--nbos-ink-muted)]">
                            IP: {s.ip_address || "unknown"} · Last used{" "}
                            {formatWorkspaceDate(s.last_used_at, prefs.dateFormat)}
                          </p>
                        </div>
                        {!s.is_current && (
                          <Button
                            size="sm"
                            variant="secondary"
                            loading={revokingId === s.id}
                            onClick={() => void revokeSession(s.id)}
                          >
                            Revoke
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </PagePanel>
            </div>
          </div>
        )}

        {/* Module Configuration Overview */}
        {showModules && canReadModules && (
          <PagePanel
            title="Organization Module Configuration"
            subtitle="Active and inactive modules for this workspace. Disabling preserves existing data."
            action={
              <Link
                href="/app/modules"
                className="text-xs font-semibold text-[var(--nbos-accent)] hover:underline"
              >
                Full module registry →
              </Link>
            }
          >
            {modules.length === 0 ? (
              <p className="text-xs text-[var(--nbos-ink-muted)]">
                Module catalog unavailable.
              </p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {modules.map((mod) => (
                  <div
                    key={mod.code}
                    className="flex flex-col justify-between rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/60 p-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[var(--nbos-ink-primary)]">
                          {mod.name}
                        </span>
                        <Badge tone={mod.enabled ? "success" : "neutral"}>
                          {mod.enabled ? "Enabled" : "Disabled"}
                        </Badge>
                      </div>
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--nbos-ink-secondary)]">
                        {mod.summary}
                      </p>
                    </div>
                    {canConfigModules && (
                      <div className="mt-3 flex justify-end border-t border-[var(--nbos-border-subtle)] pt-2.5">
                        <Button
                          size="sm"
                          variant={mod.enabled ? "secondary" : "primary"}
                          loading={togglingModule === mod.code}
                          onClick={() => void toggleModule(mod)}
                        >
                          {mod.enabled ? "Disable" : "Enable"}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </PagePanel>
        )}
      </div>

      <ConfirmationDialog
        open={Boolean(confirmDisableMod)}
        title={`Disable ${confirmDisableMod?.name ?? "module"}?`}
        description="Users will lose workspace access to this module until re-enabled. Existing database records remain intact."
        confirmLabel="Disable module"
        tone="danger"
        loading={Boolean(confirmDisableMod && togglingModule === confirmDisableMod.code)}
        onConfirm={() =>
          confirmDisableMod ? executeToggleModule(confirmDisableMod) : undefined
        }
        onClose={() => setConfirmDisableMod(null)}
      />
    </AppShell>
  );
}
