"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { Building2, Check, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FormField, Input, Select } from "@/components/ui/form-field";
import { NbosWordmark } from "@/components/ui/nbos-mark";
import { ErrorState, LoadingState } from "@/components/ui/state-view";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { OrganizationRead } from "@/lib/types";

const MODULE_OPTIONS = [
  {
    code: "tasks",
    name: "Task Management",
    summary: "Shared lists, Kanban boards, priorities & dependencies",
    deps: [] as string[],
  },
  {
    code: "erp_core",
    name: "ERP Core",
    summary: "Products, SKUs, inventory movements, customers & vendors",
    deps: [] as string[],
  },
  {
    code: "crm",
    name: "CRM",
    summary: "Leads, conversion to ERP customers, pipeline & deals",
    deps: ["tasks", "erp_core"],
  },
  {
    code: "finance",
    name: "Finance",
    summary: "Income/expenses, multi-line invoices, payments & exports",
    deps: ["erp_core"],
  },
  {
    code: "projects",
    name: "Project Management",
    summary: "Milestones, project members & task-derived progress",
    deps: ["tasks"],
  },
  {
    code: "ai_assistant",
    name: "AI Business Intelligence",
    summary: "Grounded business assistant, RAG & approval-gated actions",
    deps: [] as string[],
  },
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
    <div className="min-h-screen bg-[var(--nbos-bg-canvas)] px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] px-5 py-4 shadow-[var(--nbos-shadow-card)]">
          <Link href="/">
            <NbosWordmark size={24} />
          </Link>
          <div className="flex items-center gap-3 text-xs">
            <span className="nbos-mono rounded-full bg-[var(--nbos-tint-ice)] px-3 py-1 font-medium text-[var(--nbos-accent)]">
              Step 2 of 2 · Workspace Setup
            </span>
            <span className="text-[var(--nbos-ink-muted)]">{user.email}</span>
          </div>
        </div>

        {error && <ErrorState title="Setup error" message={error} />}

        <div className="rounded-[var(--nbos-radius-xl)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-6 shadow-[var(--nbos-shadow-card)] sm:p-8">
          <div className="flex items-start gap-3 border-b border-[var(--nbos-border-subtle)] pb-5">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[var(--nbos-tint-ice)] text-[var(--nbos-accent)]">
              <Building2 className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-extrabold tracking-[-0.02em] text-[var(--nbos-ink-primary)]">
                Establish an organization
              </h1>
              <p className="mt-1 text-xs leading-relaxed text-[var(--nbos-ink-muted)]">
                Creates an isolated multi-tenant workspace with default roles,
                permissions, and your selected operational modules.
              </p>
            </div>
          </div>

          <form onSubmit={(e) => void onCreateOrg(e)} className="mt-6 space-y-6">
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

            <div className="space-y-3 border-t border-[var(--nbos-border-subtle)] pt-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-[0.05em] text-[var(--nbos-ink-secondary)]">
                  Select initial modules
                </p>
                <span className="nbos-mono text-xs text-[var(--nbos-ink-muted)]">
                  {selectedModules.length} of {MODULE_OPTIONS.length} selected
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {MODULE_OPTIONS.map((mod) => {
                  const checked = selectedModules.includes(mod.code);
                  return (
                    <label
                      key={mod.code}
                      className={`flex cursor-pointer items-start gap-3 rounded-[var(--nbos-radius-md)] border p-3.5 text-xs transition-colors ${
                        checked
                          ? "border-[var(--nbos-accent)] bg-[var(--nbos-tint-ice)]"
                          : "border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)]/50 hover:bg-[var(--nbos-surface-2)]/50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleModule(mod.code)}
                        className="sr-only"
                      />
                      <span
                        className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          checked
                            ? "border-[var(--nbos-accent)] bg-[var(--nbos-accent)] text-white"
                            : "border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)]"
                        }`}
                      >
                        {checked && <Check className="h-3 w-3" />}
                      </span>
                      <div>
                        <span className="block text-sm font-bold text-[var(--nbos-ink-primary)]">
                          {mod.name}
                        </span>
                        <span className="mt-0.5 block text-[11px] text-[var(--nbos-ink-secondary)]">
                          {mod.summary}
                        </span>
                        {mod.deps.length > 0 && (
                          <span className="nbos-mono mt-1 block text-[10px] text-[var(--nbos-ink-muted)]">
                            Requires: {mod.deps.join(", ")}
                          </span>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end">
              <Button type="submit" size="lg" loading={submitting}>
                Initialize organization workspace
              </Button>
            </div>
          </form>
        </div>

        <div className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] p-6">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[var(--nbos-accent)]" />
            <h2 className="text-sm font-bold text-[var(--nbos-ink-primary)]">
              Or accept an organization invitation
            </h2>
          </div>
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
