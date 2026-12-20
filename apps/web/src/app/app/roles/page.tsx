"use client";

import { useState, type FormEvent } from "react";
import { ModuleAccessGuard } from "@/components/modules/module-shared";
import { AppShell } from "@/components/shell/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormField, Input } from "@/components/ui/form-field";
import { PagePanel } from "@/components/ui/page-panel";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { useAsyncResource } from "@/lib/use-async-resource";
import type { PermissionRead, RoleRead } from "@/lib/types";

interface RoleTemplateItem {
  slug: string;
  name: string;
  description: string;
  permissions: string[];
}

interface RolesBundle {
  roles: RoleRead[];
  catalog: PermissionRead[];
  templates: RoleTemplateItem[];
}

export default function RolesPage() {
  return (
    <ModuleAccessGuard
      moduleName="Roles & Permissions"
      permission="roles.read"
      loadingLabel="Loading roles and permissions..."
    >
      <RolesPageInner />
    </ModuleAccessGuard>
  );
}

function RolesPageInner() {
  const { activeMembership, hasPermission } = useAuth();
  const orgId = activeMembership?.organization_id;

  const { data, loading, error, reload, setData } = useAsyncResource<RolesBundle>(
    async () => {
      const [rData, pData, tData] = await Promise.all([
        apiFetch<RoleRead[]>(`/api/v1/organizations/${orgId}/roles`),
        apiFetch<PermissionRead[]>("/api/v1/permissions"),
        apiFetch<RoleTemplateItem[]>("/api/v1/role-templates"),
      ]);
      return { roles: rData, catalog: pData, templates: tData };
    },
    { roles: [], catalog: [], templates: [] },
    Boolean(orgId),
    [orgId]
  );

  const [mutationError, setMutationError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [description, setDescription] = useState("");
  const [selectedPerms, setSelectedPerms] = useState<string[]>(["org.read"]);
  const [creating, setCreating] = useState(false);
  const [instantiating, setInstantiating] = useState<string | null>(null);

  const onCreateFromTemplate = async (tpl: RoleTemplateItem) => {
    if (!orgId) return;
    setInstantiating(tpl.slug);
    setMutationError(null);
    try {
      const created = await apiFetch<RoleRead>(
        `/api/v1/organizations/${orgId}/roles/from-template`,
        {
          method: "POST",
          body: JSON.stringify({ template_slug: tpl.slug }),
        }
      );
      setData((prev) => ({ ...prev, roles: [...prev.roles, created] }));
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to instantiate role template."
      );
    } finally {
      setInstantiating(null);
    }
  };

  const togglePerm = (code: string) => {
    setSelectedPerms((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const onCreateRole = async (e: FormEvent) => {
    e.preventDefault();
    if (!orgId || selectedPerms.length === 0) return;
    setCreating(true);
    setMutationError(null);
    try {
      const created = await apiFetch<RoleRead>(
        `/api/v1/organizations/${orgId}/roles`,
        {
          method: "POST",
          body: JSON.stringify({
            name,
            slug,
            description,
            permissions: selectedPerms,
          }),
        }
      );
      setData((prev) => ({ ...prev, roles: [...prev.roles, created] }));
      setName("");
      setSlug("");
      setDescription("");
    } catch (err) {
      setMutationError(
        err instanceof ApiClientError ? err.message : "Failed to create role."
      );
    } finally {
      setCreating(false);
    }
  };

  const displayError = mutationError ?? error;

  return (
    <AppShell
      title="Roles & Permissions"
      subtitle="Organization-scoped RBAC definitions enforced at every FastAPI dependency boundary."
    >
      <div className="space-y-8">
        {displayError && <ErrorState message={displayError} onRetry={reload} />}

        {loading ? (
          <LoadingState />
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            {data.roles.map((role) => (
              <div
                key={role.id}
                className="rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-5 shadow-[var(--nbos-shadow-card)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold">{role.name}</h2>
                    <p className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
                      {role.slug}
                    </p>
                  </div>
                  <Badge tone={role.is_system ? "neutral" : "accent"}>
                    {role.is_system ? "System" : "Custom"}
                  </Badge>
                </div>
                {role.description && (
                  <p className="mt-2 text-xs text-[var(--nbos-ink-secondary)]">
                    {role.description}
                  </p>
                )}
                <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[var(--nbos-border-subtle)] pt-3">
                  {role.permissions.map((perm) => (
                    <span
                      key={perm}
                      className="nbos-mono rounded bg-[var(--nbos-surface-2)] px-1.5 py-0.5 text-[11px] text-[var(--nbos-ink-secondary)]"
                    >
                      {perm}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {hasPermission("roles.manage") && data.templates.length > 0 && (
          <PagePanel
            title="Configurable V2 Role Templates"
            subtitle="Instantiate editable organization roles pre-configured for enterprise operations modules. Templates never restrict later customization."
          >
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {data.templates.map((tpl) => {
                const alreadyExists = data.roles.some((r) => r.slug === tpl.slug);
                return (
                  <div
                    key={tpl.slug}
                    className="flex flex-col justify-between gap-3 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/50 p-3.5"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-bold">{tpl.name}</p>
                        <Badge tone="neutral">{tpl.permissions.length} perms</Badge>
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--nbos-ink-muted)]">
                        {tpl.description}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant={alreadyExists ? "ghost" : "secondary"}
                      disabled={alreadyExists}
                      loading={instantiating === tpl.slug}
                      onClick={() => void onCreateFromTemplate(tpl)}
                    >
                      {alreadyExists ? "Added to workspace" : "Create from template"}
                    </Button>
                  </div>
                );
              })}
            </div>
          </PagePanel>
        )}

        {hasPermission("roles.manage") && data.catalog.length > 0 && (
          <PagePanel title="Create custom role">
            <form
              onSubmit={(e) => void onCreateRole(e)}
              className="space-y-4"
            >
              <div className="grid gap-4 sm:grid-cols-3">
                <FormField label="Role Name" htmlFor="role-name" required>
                  <Input
                    id="role-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Finance Analyst"
                  />
                </FormField>
                <FormField label="Slug" htmlFor="role-slug" required>
                  <Input
                    id="role-slug"
                    required
                    pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="finance-analyst"
                  />
                </FormField>
                <FormField label="Description" htmlFor="role-desc">
                  <Input
                    id="role-desc"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Optional role scope summary"
                  />
                </FormField>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                  Permissions ({selectedPerms.length} selected)
                </p>
                <div className="grid gap-2 sm:grid-cols-3">
                  {data.catalog.map((p) => (
                    <label
                      key={p.code}
                      className="flex cursor-pointer items-start gap-2 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/60 p-2.5 text-xs hover:border-[var(--nbos-border-strong)]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedPerms.includes(p.code)}
                        onChange={() => togglePerm(p.code)}
                        className="mt-0.5"
                      />
                      <div>
                        <span className="nbos-mono block font-semibold">
                          {p.code}
                        </span>
                        <span className="text-[11px] text-[var(--nbos-ink-muted)]">
                          {p.description}
                        </span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <Button type="submit" loading={creating}>
                Create custom role
              </Button>
            </form>
          </PagePanel>
        )}
      </div>
    </AppShell>
  );
}
