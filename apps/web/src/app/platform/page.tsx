import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Database, Layers, Lock, ShieldCheck, Users } from "lucide-react";
import { MarketingHeroBand, MarketingPageShell } from "@/components/marketing/marketing-shell";
import { HeroWorkspaceComposition } from "@/components/marketing/previews/product-previews";
import { NBOS_MODULES } from "@/data/marketing/modules-catalog";
import { buildPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildPageMetadata({
  title: "Platform Architecture",
  description:
    "Explore NBOS modular workspace configuration, multi-tenant UUID isolation, 37-permission RBAC matrix, and connected business ledger design.",
  path: "/platform",
});

const RBAC_ROLES = [
  {
    role: "Owner",
    scope: "Unrestricted organization control",
    notes: "Manages billing/org profile, custom roles, modules, AI quotas, and all data modules.",
  },
  {
    role: "Admin",
    scope: "Operational & security administration",
    notes: "Configures teams, CRM/ERP/Finance workflows, and audit oversight across departments.",
  },
  {
    role: "Manager",
    scope: "Department & commercial execution",
    notes: "Oversees leads, deals, projects, tasks, invoicing, and team deliverables without role mutations.",
  },
  {
    role: "Employee",
    scope: "Scoped day-to-day collaboration",
    notes: "Executes assigned tasks and contributor projects; omits financial ledgers unless explicitly granted.",
  },
] as const;

const SECURITY_CONTROLS = [
  {
    name: "TenantScopedRepository",
    layer: "PostgreSQL / SQLAlchemy",
    detail:
      "Every tenant-owned model inherits organization UUID scoping enforced automatically at repository query boundaries.",
  },
  {
    name: "Argon2id + Rotating Tokens",
    layer: "Identity & Sessions",
    detail:
      "Passwords hash via Argon2id (time_cost=3); 15-minute HS256 JWTs pair with SHA-256 hashed single-use rotating refresh tokens.",
  },
  {
    name: "Origin + X-NBOS-CSRF Parity",
    layer: "BFF Mutation Defense",
    detail:
      "Every state-mutating request validates browser Origin against allowlists and verifies an HMAC-compared CSRF token.",
  },
  {
    name: "Immutable Security Audit Events",
    layer: "Governance & Compliance",
    detail:
      "Role mutations, module toggles, approval grants, and denied permission probes emit attributed AuditEvent records.",
  },
] as const;

export default function PlatformPage() {
  return (
    <MarketingPageShell>
      <MarketingHeroBand
        eyebrow="Platform Architecture"
        title="One multi-tenant foundation tailored to how your business operates."
        description="NBOS replaces fragile integrations between CRM, inventory, billing, and task trackers with one shared database architecture—configurable per organization without losing data integrity."
        breadcrumbs={[{ label: "Platform" }]}
        actions={
          <>
            <Link
              href="/register"
              className="inline-flex h-11 items-center gap-2 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-ink-primary)] px-5 text-sm font-bold text-[var(--nbos-surface-1)] hover:bg-[var(--nbos-accent)]"
            >
              <span>Create workspace</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/modules"
              className="inline-flex h-11 items-center rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] px-5 text-sm font-semibold text-[var(--nbos-ink-primary)] hover:bg-[var(--nbos-surface-2)]"
            >
              Browse 6 core modules
            </Link>
          </>
        }
      />

      {/* Core Workspace Model */}
      <section className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-surface-1)] py-16 sm:py-20">
        <div className="mx-auto grid max-w-[var(--nbos-container-marketing)] grid-cols-1 items-center gap-10 px-5 sm:px-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="nbos-label text-[var(--nbos-accent)]">Core Spine + Modules</p>
            <h2 className="nbos-display-lg mt-3">
              Modular by activation. Connected by schema.
            </h2>
            <p className="mt-4 text-sm leading-relaxed text-[var(--nbos-ink-secondary)]">
              Unlike all-in-one suites that force every employee through cluttered menus, NBOS reads
              your organization&apos;s active module list on the server. Disabled modules disappear from
              navigation cleanly while preserving historical audit integrity.
            </p>
            <div className="mt-6 space-y-3">
              {NBOS_MODULES.map((mod) => (
                <div
                  key={mod.slug}
                  className="flex items-center justify-between rounded-[var(--nbos-radius-md)] border border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] px-4 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-bold text-[var(--nbos-ink-primary)]">{mod.name}</span>
                    <span className="ml-2 text-[var(--nbos-ink-muted)]">
                      {mod.prerequisites.length > 0
                        ? `· Requires ${mod.prerequisites.join(", ")}`
                        : "· Standalone"}
                    </span>
                  </div>
                  <Link
                    href={`/modules/${mod.slug}`}
                    className="font-bold text-[var(--nbos-accent)] hover:underline"
                  >
                    View
                  </Link>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7">
            <HeroWorkspaceComposition />
          </div>
        </div>
      </section>

      {/* RBAC & Team Governance */}
      <section
        id="rbac"
        aria-labelledby="rbac-heading"
        className="border-b border-[var(--nbos-border-subtle)] bg-[var(--nbos-bg-canvas)] py-16 sm:py-20"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="max-w-3xl">
            <p className="nbos-label inline-flex items-center gap-1.5 text-[var(--nbos-accent)]">
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Access Governance</span>
            </p>
            <h2 id="rbac-heading" className="nbos-display-lg mt-3">
              4 default system roles. 37 customizable permission keys.
            </h2>
            <p className="mt-3 text-[15px] leading-relaxed text-[var(--nbos-ink-secondary)]">
              FastAPI resolves tenant role memberships on every API request before serving CRM
              deals, Finance invoices, project milestones, or AI citations.
            </p>
          </div>

          <div className="mt-9 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {RBAC_ROLES.map((item) => (
              <div
                key={item.role}
                className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-border-strong)] bg-[var(--nbos-surface-1)] p-5"
              >
                <span className="nbos-mono inline-block rounded-[var(--nbos-radius-xs)] bg-[var(--nbos-tint-ice)] px-2 py-0.5 text-[11px] font-bold text-[var(--nbos-info)]">
                  System Role
                </span>
                <h3 className="mt-3 text-base font-extrabold text-[var(--nbos-ink-primary)]">
                  {item.role}
                </h3>
                <p className="mt-1 text-xs font-semibold text-[var(--nbos-ink-secondary)]">
                  {item.scope}
                </p>
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--nbos-ink-muted)]">
                  {item.notes}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* AI & Security Architecture */}
      <section
        id="security"
        aria-labelledby="platform-security-heading"
        className="bg-[var(--nbos-shell-bg)] py-16 text-[var(--nbos-shell-ink)] sm:py-24"
      >
        <div className="mx-auto max-w-[var(--nbos-container-marketing)] px-5 sm:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="nbos-label inline-flex items-center gap-1.5 text-[var(--nbos-accent-muted)]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Verified Security Architecture</span>
              </p>
              <h2 id="platform-security-heading" className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
                Designed fail-closed from the database upward.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-[var(--nbos-shell-muted)]">
                NBOS enforces organization boundaries, session token rotation, CSRF checks, AI
                prompt untrusted-data framing, and SHA-256 human approval locks in backend code. We
                do not cite unverified certifications or planned SMTP delivery as finished.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  href="/resources"
                  className="inline-flex h-10 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] bg-[var(--nbos-shell-badge-bg)] px-4 text-xs font-bold text-[var(--nbos-shell-badge-ink)]"
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Read technical notes</span>
                </Link>
                <Link
                  href="/contact"
                  className="inline-flex h-10 items-center gap-1.5 rounded-[var(--nbos-radius-sm)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] px-4 text-xs font-semibold text-[var(--nbos-shell-ink)]"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Security inquiry</span>
                </Link>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:col-span-7">
              {SECURITY_CONTROLS.map((ctrl) => (
                <div
                  key={ctrl.name}
                  className="rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)] p-5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="nbos-mono text-[10.5px] font-semibold text-[var(--nbos-accent-muted)]">
                      {ctrl.layer}
                    </span>
                    <Database className="h-3.5 w-3.5 text-[var(--nbos-shell-muted)]" />
                  </div>
                  <h3 className="mt-2.5 text-sm font-bold text-[var(--nbos-shell-ink)]">
                    {ctrl.name}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[var(--nbos-shell-muted)]">
                    {ctrl.detail}
                  </p>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-10 rounded-[var(--nbos-radius-lg)] border border-[var(--nbos-shell-border)] bg-[var(--nbos-shell-elevated)]/60 px-6 py-4 text-xs text-[var(--nbos-shell-muted)]">
            <p className="flex items-center gap-2 font-medium text-[var(--nbos-shell-ink)]">
              <Check className="h-4 w-4 text-[var(--nbos-accent-muted)]" aria-hidden="true" />
              <span>
                Note on current operational boundaries: Outbound SMTP transactional email and Phase 4
                ML pipelines remain intentionally deferred rather than mocked behind the UI.
              </span>
            </p>
          </div>
        </div>
      </section>
    </MarketingPageShell>
  );
}
