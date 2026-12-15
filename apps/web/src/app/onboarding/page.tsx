"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { NbosMark } from "@/components/ui/nbos-mark";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { OrganizationRead } from "@/lib/types";

const MODULE_OPTIONS = [
  { code: "tasks", name: "Task Management", deps: [] as string[] },
  { code: "erp_core", name: "ERP Core", deps: [] as string[] },
  { code: "crm", name: "CRM", deps: ["tasks", "erp_core"] },
  { code: "finance", name: "Finance", deps: ["erp_core"] },
  { code: "projects", name: "Project Management", deps: ["tasks"] },
  { code: "ai_assistant", name: "AI Business Intelligence", deps: [] as string[] },
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export default function OnboardingPage() {
  const router = useRouter();
  const { loading, user, refreshMe } = useAuth();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [industry, setIndustry] = useState("Technology");
  const [currency, setCurrency] = useState("USD");
  const [timezone, setTimezone] = useState("UTC");
  const [selectedModules, setSelectedModules] = useState<string[]>([
    "tasks",
    "erp_core",
    "crm",
    "finance",
    "projects",
    "ai_assistant",
  ]);
  const [inviteToken, setInviteToken] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) {
      router.replace("/login");
    }
  }, [loading, user, router]);

  if (loading || !user) {
    return (
      <div className="min-h-screen bg-[var(--nbos-bg-canvas)] p-8">
        <LoadingState />
      </div>
    );
  }

  const toggleModule = (code: string) => {
    setSelectedModules((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const onCreateOrg = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch<OrganizationRead>("/api/v1/organizations", {
        method: "POST",
        body: JSON.stringify({
          name,
          slug,
          industry,
          currency,
          timezone,
          enabled_modules: selectedModules,
        }),
      });
      await refreshMe();
      router.push("/app");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to create organization."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const onAcceptInvite = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/v1/invitations/accept", {
        method: "POST",
        body: JSON.stringify({ token: inviteToken }),
      });
      await refreshMe();
      router.push("/app");
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : "Unable to accept invitation."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--nbos-bg-canvas)] px-4 py-12">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <NbosMark size={22} />
            <span className="text-sm font-semibold tracking-tight">
              NBOS Workspace Setup
            </span>
          </div>
          <span className="text-xs text-[var(--nbos-ink-muted)]">
            Signed in as {user.email}
          </span>
        </div>

        {error && <ErrorState title="Setup error" message={error} />}

        <div className="border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 sm:p-8">
          <h1 className="text-xl font-semibold tracking-tight">
            Establish an organization
          </h1>
          <p className="mt-1 text-xs text-[var(--nbos-ink-muted)]">
            Creates an isolated multi-tenant workspace with default roles,
            permissions, and your selected operational modules.
          </p>

          <form onSubmit={(e) => void onCreateOrg(e)} className="mt-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="Organization Name" htmlFor="org-name" required>
                <Input
                  id="org-name"
                  required
                  value={name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setName(val);
                    if (!slugEdited) setSlug(slugify(val));
                  }}
                  placeholder="Narayana Precision Labs"
                />
              </FormField>

              <FormField
                label="Workspace Slug"
                htmlFor="org-slug"
                hint="Lowercase letters, numbers, and hyphens only."
                required
              >
                <Input
                  id="org-slug"
                  required
                  pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$"
                  value={slug}
                  onChange={(e) => {
                    setSlugEdited(true);
                    setSlug(e.target.value);
                  }}
                  placeholder="narayana-labs"
                />
              </FormField>

              <FormField label="Industry" htmlFor="org-industry">
                <Input
                  id="org-industry"
                  value={industry}
                  onChange={(e) => setIndustry(e.target.value)}
                />
              </FormField>

              <div className="grid grid-cols-2 gap-3">
                <FormField label="Currency" htmlFor="org-currency">
                  <Select
                    id="org-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value)}
                  >
                    <option value="USD">USD</option>
                    <option value="INR">INR</option>
                    <option value="EUR">EUR</option>
                    <option value="GBP">GBP</option>
                  </Select>
                </FormField>
                <FormField label="Timezone" htmlFor="org-tz">
                  <Select
                    id="org-tz"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                  >
                    <option value="UTC">UTC</option>
                    <option value="Asia/Kolkata">Asia/Kolkata</option>
                    <option value="America/New_York">America/New_York</option>
                    <option value="Europe/London">Europe/London</option>
                  </Select>
                </FormField>
              </div>
            </div>

            <div className="space-y-2 border-t border-[var(--nbos-border-subtle)] pt-4">
              <p className="text-xs font-semibold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                Select initial modules
              </p>
              <div className="grid gap-2 sm:grid-cols-2">
                {MODULE_OPTIONS.map((mod) => {
                  const checked = selectedModules.includes(mod.code);
                  return (
                    <label
                      key={mod.code}
                      className={`flex cursor-pointer items-start gap-2.5 border p-3 text-xs ${
                        checked
                          ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent-tint)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleModule(mod.code)}
                        className="mt-0.5"
                      />
                      <div>
                        <span className="block font-medium text-[var(--nbos-ink-primary)]">
                          {mod.name}
                        </span>
                        {mod.deps.length > 0 && (
                          <span className="text-[11px] text-[var(--nbos-ink-muted)]">
                            Requires: {mod.deps.join(", ")}
                          </span>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <Button type="submit" loading={submitting}>
              Initialize organization workspace
            </Button>
          </form>
        </div>

        <div className="border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-6">
          <h2 className="text-sm font-semibold">
            Or accept an organization invitation
          </h2>
          <form
            onSubmit={(e) => void onAcceptInvite(e)}
            className="mt-3 flex flex-col gap-3 sm:flex-row"
          >
            <Input
              placeholder="Paste invitation token"
              value={inviteToken}
              onChange={(e) => setInviteToken(e.target.value)}
              required
            />
            <Button
              type="submit"
              variant="secondary"
              loading={submitting}
              className="shrink-0"
            >
              Join workspace
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
}
