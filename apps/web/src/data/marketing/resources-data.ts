export type ResourceCategory =
  | "Product Guides"
  | "Operations Playbooks"
  | "Technical & Security"
  | "Architecture Notes";

export interface ResourceEntry {
  id: string;
  category: ResourceCategory;
  title: string;
  summary: string;
  highlights: readonly string[];
  targetHref: string;
  ctaLabel: string;
  statusNote: string;
}

export const RESOURCE_CATEGORIES: readonly ResourceCategory[] = [
  "Product Guides",
  "Operations Playbooks",
  "Technical & Security",
  "Architecture Notes",
];

export const RESOURCES_CATALOG: readonly ResourceEntry[] = [
  {
    id: "guide-workspace-setup",
    category: "Product Guides",
    title: "Initializing a Multi-Tenant Organization & Choosing Modules",
    summary:
      "How workspace owners create an isolated organization slug, configure currency/timezone defaults, and enable business modules without breaking prerequisites.",
    highlights: [
      "Dependency checks enforce Tasks + ERP Core before activating CRM",
      "Disabling a module hides navigation cleanly while keeping database history",
      "System roles scaffold automatically on organization creation",
    ],
    targetHref: "/platform",
    ctaLabel: "Explore Platform Architecture",
    statusNote: "Available Documentation",
  },
  {
    id: "playbook-lead-to-cash",
    category: "Operations Playbooks",
    title: "Connected Workflow: Lead Conversion to Server-Verified Payment",
    summary:
      "End-to-end operational flow linking CRM prospect capture, transactional ERP Customer generation, shared follow-up tasks, project milestones, and Finance settlement.",
    highlights: [
      "Idempotent lead conversion prevents duplicate customer ledgers",
      "Line items, taxes, partial payments, and balances compute strictly on FastAPI",
      "PDF invoice generation and CSV exports reflect verified database figures",
    ],
    targetHref: "/modules/crm",
    ctaLabel: "Inspect CRM & Finance Flow",
    statusNote: "Product Guide",
  },
  {
    id: "security-rbac-isolation",
    category: "Technical & Security",
    title: "Multi-Tenant Isolation, Argon2id Sessions & 37-Permission RBAC",
    summary:
      "Deep technical breakdown of how NBOS enforces organization membership, cookie/CSRF parity, rotating refresh tokens, and fail-closed server authorization.",
    highlights: [
      "TenantScopedRepository binds every query to verified organization_id",
      "Cookie mutations verify both Origin header and HMAC-compared X-NBOS-CSRF token",
      "Denied permission probes log immutable audit trail events automatically",
    ],
    targetHref: "/platform#security",
    ctaLabel: "Read Security Breakdown",
    statusNote: "Verified Implementation",
  },
  {
    id: "ai-governance-architecture",
    category: "Technical & Security",
    title: "Permission-Scoped RAG & Human-Approved AI Actions",
    summary:
      "How the NBOS AI layer isolates retrieved document chunks, wraps untrusted file text in boundaries, and binds write proposals with SHA-256 verification.",
    highlights: [
      "SQL vector queries filter chunks against tenant and collection authorization",
      "Actions expire after 24h and never execute without explicit ai.approve sign-off",
      "Adapters report unconfigured status transparently when API keys are omitted",
    ],
    targetHref: "/modules/ai-intelligence",
    ctaLabel: "Explore AI Module",
    statusNote: "Implemented in v1",
  },
  {
    id: "arch-phase4-roadmap",
    category: "Architecture Notes",
    title: "Version 1 Scope vs. Phase 4 Extensions (ML & External Syncs)",
    summary:
      "Clear engineering boundary between shipped operational modules and upcoming capabilities such as ML forecasting pipelines and OAuth/SMTP external sync adapters.",
    highlights: [
      "Core 6 modules, RBAC, audit logging, RAG, Agents, Workflows, and governed MCP client are live in v1",
      "External Email, Google Calendar, and WhatsApp remain scaffolded/disconnected",
      "ML scoring/forecasting activates only once validated pipelines ship in Phase 4",
    ],
    targetHref: "/resources#scope",
    ctaLabel: "Review Scope Boundaries",
    statusNote: "Roadmap Transparency",
  },
];
