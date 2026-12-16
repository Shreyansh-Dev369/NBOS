export interface PricingPlanTier {
  code: string;
  name: string;
  positioning: string;
  priceLabel: string;
  billingNote: string;
  featured?: boolean;
  ctaLabel: string;
  ctaHref: string;
  includedModulesSummary: string;
  features: readonly string[];
}

export const PRICING_PLANS: readonly PricingPlanTier[] = [
  {
    code: "foundation",
    name: "Workspace Foundation",
    positioning:
      "Core multi-tenant business operating environment for teams structuring initial workflows and permissions.",
    priceLabel: "Pricing TBD",
    billingNote: "Commercial pricing finalized upon release; schedule open via Contact.",
    ctaLabel: "Create workspace",
    ctaHref: "/register",
    includedModulesSummary: "Core Spine + Tasks + Projects",
    features: [
      "Isolated multi-tenant organization workspace",
      "Shared Tasks (List & Kanban) & Project Management",
      "System roles (Owner, Admin, Manager, Employee) & invite workflow",
      "Immutable security and operational audit trail",
    ],
  },
  {
    code: "unified_suite",
    name: "Unified Operations Suite",
    positioning:
      "Connected revenue, operational master data, finance invoicing, and governed AI inside one platform.",
    priceLabel: "Custom / Planned",
    billingNote: "Final per-module and workspace commercial terms currently configurable.",
    featured: true,
    ctaLabel: "Get started",
    ctaHref: "/register",
    includedModulesSummary: "All 6 Implemented Modules",
    features: [
      "Everything in Workspace Foundation",
      "CRM Pipeline, lead conversion & ERP Core inventory/vendor records",
      "Multi-line invoicing, partial payments, CSV & PDF exports",
      "PGVector Knowledge Base, SSE AI Assistant & Approval Queue",
    ],
  },
  {
    code: "enterprise_dedicated",
    name: "Enterprise & Dedicated",
    positioning:
      "Isolated cloud or self-hosted deployments tailored to strict security governance and quota policies.",
    priceLabel: "Contact Sales",
    billingNote: "Scoped to infrastructure, deployment topology, and governance needs.",
    ctaLabel: "Contact NBOS",
    ctaHref: "/contact",
    includedModulesSummary: "Custom Modules + Dedicated Deployment",
    features: [
      "Dedicated PostgreSQL 16 + pgvector hosting options",
      "Custom roles tailored across all 34 permission keys",
      "Tenant AI quota caps and provider-adapter configuration",
      "Guided architecture onboarding and Phase 4 integration planning",
    ],
  },
];

export const PRICING_MATRIX_ROWS: readonly {
  capability: string;
  foundation: string;
  unified: string;
  enterprise: string;
}[] = [
  {
    capability: "Multi-Tenant Isolation & Audit Trail",
    foundation: "Included",
    unified: "Included",
    enterprise: "Included",
  },
  {
    capability: "Shared Tasks & Project Management",
    foundation: "Included",
    unified: "Included",
    enterprise: "Included",
  },
  {
    capability: "CRM & ERP Core",
    foundation: "Configurable",
    unified: "Included",
    enterprise: "Included",
  },
  {
    capability: "Finance Invoicing & Payments",
    foundation: "Configurable",
    unified: "Included",
    enterprise: "Included",
  },
  {
    capability: "AI Assistant, RAG & Approvals",
    foundation: "Optional",
    unified: "Included (BYO / Env Key)",
    enterprise: "Custom Quotas",
  },
  {
    capability: "Custom Role Builder (34 Permissions)",
    foundation: "Included",
    unified: "Included",
    enterprise: "Included",
  },
  {
    capability: "Commercial Seat & Usage Pricing",
    foundation: "Finalizing",
    unified: "Finalizing",
    enterprise: "Custom Contract",
  },
];

export const PRICING_FAQS: readonly { q: string; a: string }[] = [
  {
    q: "Why are exact dollar figures marked TBD or Custom / Planned?",
    a: "NBOS Version 1 commercial licensing schedules are intentionally finalized separately from the core engineering release. Rather than displaying arbitrary placeholder prices, this page lets prospective teams inspect module availability transparently.",
  },
  {
    q: "Do we have to activate every module to adopt NBOS?",
    a: "No. During workspace initialization—or later under Workspace Modules—you can enable only the modules your team needs while respecting explicit prerequisite links (such as Finance depending on ERP Core).",
  },
  {
    q: "How are AI provider costs handled?",
    a: "NBOS separates platform software from inference adapters. Administrators configure Google Gemini or OpenAI credentials at the server layer and govern tenant token/request ceilings directly in AI Usage & Quotas.",
  },
  {
    q: "Can we invite team members with restricted financial visibility?",
    a: "Yes. Every organization includes system roles (Employee omits finance.read) alongside a custom role matrix across 34 granular permissions.",
  },
];
