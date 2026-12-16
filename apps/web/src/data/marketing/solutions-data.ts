import type { ModuleSlug } from "@/data/marketing/modules-catalog";

export interface SolutionScenario {
  id: string;
  audience: string;
  headline: string;
  summary: string;
  recommendedModules: readonly ModuleSlug[];
  optionalAddOns: readonly ModuleSlug[];
  configurationHighlights: readonly string[];
}

export const SOLUTION_SCENARIOS: readonly SolutionScenario[] = [
  {
    id: "startups",
    audience: "Startups",
    headline: "Establish operational discipline early without tool sprawl.",
    summary:
      "Launch quickly with Shared Tasks and CRM, preserving clean customer records before layering on formal invoicing or AI knowledge retrieval.",
    recommendedModules: ["tasks", "crm", "erp-core"],
    optionalAddOns: ["finance", "projects", "ai-intelligence"],
    configurationHighlights: [
      "Enable only needed modules during initial organization onboarding",
      "Convert early prospects directly into canonical ERP Customer entries",
      "Keep billing and executive dashboards clean until commercial scale arrives",
    ],
  },
  {
    id: "small-businesses",
    audience: "Small Businesses",
    headline: "Replace stitched spreadsheets with one shared source of truth.",
    summary:
      "Connect sales pipeline follow-ups, product/service catalogs, customer invoices, and daily team tasks under simple role assignments.",
    recommendedModules: ["crm", "erp-core", "finance", "tasks"],
    optionalAddOns: ["projects", "ai-intelligence"],
    configurationHighlights: [
      "Track partial invoice payments and overdue balances on the server",
      "Export CSV ledgers and formatted PDF invoices without third-party scripts",
      "Onboard staff with predefined Manager and Employee role boundaries",
    ],
  },
  {
    id: "service-businesses",
    audience: "Service & Agency Teams",
    headline: "Link client acquisition seamlessly to milestone delivery.",
    summary:
      "Bridge sales handoffs cleanly into client-scoped projects, assignable team tasks, and milestone-aligned customer billing.",
    recommendedModules: ["crm", "erp-core", "projects", "tasks", "finance"],
    optionalAddOns: ["ai-intelligence"],
    configurationHighlights: [
      "Associate projects directly with ERP Customers converted from CRM leads",
      "Enforce viewer vs contributor permissions per project assignment",
      "Monitor derived project completion alongside outstanding receivables",
    ],
  },
  {
    id: "growing-companies",
    audience: "Growing Companies",
    headline: "Scale headcount and departments without losing visibility.",
    summary:
      "Introduce custom RBAC permission matrices, department structures, document RAG indexing, and executive overviews as teams specialize.",
    recommendedModules: ["crm", "erp-core", "finance", "projects", "tasks", "ai-intelligence"],
    optionalAddOns: [],
    configurationHighlights: [
      "Tailor custom roles across 34 granular permissions when default roles no longer fit",
      "Index company SOPs and delivery playbooks inside Knowledge collections",
      "Review AI-proposed follow-up tasks through explicit approval queues",
    ],
  },
  {
    id: "project-based",
    audience: "Project-Based Organizations",
    headline: "Unify milestones, blocking dependencies, and auditability.",
    summary:
      "Give implementation managers control over multi-step schedules, blocking task hierarchies, and team accountability in one board.",
    recommendedModules: ["projects", "tasks", "erp-core"],
    optionalAddOns: ["finance", "crm", "ai-intelligence"],
    configurationHighlights: [
      "Block circular task dependencies automatically before persistence",
      "Derive project completion percentage from actual completed deliverables",
      "Maintain comment threads and immutable event logs on every workspace action",
    ],
  },
  {
    id: "enterprise",
    audience: "Enterprise Organizations",
    headline: "Strict tenant boundaries, custom RBAC, and fail-closed AI.",
    summary:
      "Operate dedicated or isolated multi-tenant deployments featuring explicit token quotas, security audit streams, and strict permission enforcement.",
    recommendedModules: ["crm", "erp-core", "finance", "projects", "tasks", "ai-intelligence"],
    optionalAddOns: [],
    configurationHighlights: [
      "Every query enforces organization UUID scoping and active role resolution on the server",
      "Dedicated PostgreSQL 16 + pgvector schema readiness with runtime secret validation",
      "Explicit quota governance tracking LLM token usage per tenant",
    ],
  },
];
