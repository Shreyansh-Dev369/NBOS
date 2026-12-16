export type ModuleSlug =
  | "crm"
  | "erp-core"
  | "finance"
  | "projects"
  | "tasks"
  | "ai-intelligence";

export interface ModuleCatalogItem {
  slug: ModuleSlug;
  backendCode: "crm" | "erp_core" | "finance" | "projects" | "tasks" | "ai_assistant";
  name: string;
  shortTagline: string;
  purpose: string;
  whoUsesIt: string;
  problemSolved: string;
  connections: readonly string[];
  prerequisites: readonly string[];
  availability: "Available in v1";
  capabilities: readonly string[];
  keyWorkflows: readonly { title: string; detail: string }[];
  relatedSlugs: readonly ModuleSlug[];
  appRoute: string;
}

export const NBOS_MODULES: readonly ModuleCatalogItem[] = [
  {
    slug: "crm",
    backendCode: "crm",
    name: "CRM",
    shortTagline: "Pipeline, Leads, Customers, Deals",
    purpose:
      "Manage inbound revenue qualification, multi-stage deal movement, customer accounts, and follow-up commitments inside one relational workspace.",
    whoUsesIt: "Revenue teams, founders, account managers, and client operations leads.",
    problemSolved:
      "Eliminates duplicate customer spreadsheets and disconnected deal notes by converting qualified leads directly into canonical ERP Customer records.",
    connections: ["ERP Core (Canonical Customer)", "Shared Tasks (Follow-ups)", "AI Assistant"],
    prerequisites: ["Task Management", "ERP Core"],
    availability: "Available in v1",
    capabilities: [
      "6-stage interactive Kanban pipeline and structured table tabs",
      "Idempotent lead conversion creating ERPCustomer, CRMCompany, and CRMContact transactionally",
      "Server-enforced stage transitions and deal outcome summaries",
      "Shared follow-up tasks and timestamped sales interaction timelines",
    ],
    keyWorkflows: [
      {
        title: "Lead Qualification to ERP Conversion",
        detail:
          "Capture a prospect, record discovery notes, and convert once into a verified ERP Customer reused across Finance and Projects.",
      },
      {
        title: "Pipeline Stage Tracking",
        detail:
          "Advance opportunities cleanly from Prospecting through Closed Won/Lost while maintaining per-stage pipeline totals.",
      },
    ],
    relatedSlugs: ["erp-core", "finance", "tasks"],
    appRoute: "/app/crm",
  },
  {
    slug: "erp-core",
    backendCode: "erp_core",
    name: "ERP Core",
    shortTagline: "Products, Vendors, Operations, Master Records",
    purpose:
      "Provide the shared commercial master data layer—catalog items, inventory stock ledgers, canonical customers, suppliers, and operational transactions.",
    whoUsesIt: "Operations managers, procurement leads, inventory coordinators, and finance controllers.",
    problemSolved:
      "Prevents mismatched product SKUs, conflicting customer definitions, and silent stock discrepancies across CRM and billing.",
    connections: ["CRM Leads Conversion", "Finance Invoicing", "Departments & Staff"],
    prerequisites: ["Core Organization Spine"],
    availability: "Available in v1",
    capabilities: [
      "SKU-tracked physical goods and service catalog entries",
      "Transactional stock adjustment ledger blocking negative inventory balances",
      "Unified ERPCustomer and ERPVendor master registries",
      "Operational sales, purchase records, and department units",
    ],
    keyWorkflows: [
      {
        title: "Catalog & Inventory Control",
        detail:
          "Define trackable SKUs or service items and log server-audited quantity adjustments with immutable movement entries.",
      },
      {
        title: "Canonical Account Hub",
        detail:
          "Reference the exact same customer record across CRM opportunities, Finance invoices, and Project workspaces.",
      },
    ],
    relatedSlugs: ["crm", "finance", "projects"],
    appRoute: "/app/erp",
  },
  {
    slug: "finance",
    backendCode: "finance",
    name: "Finance",
    shortTagline: "Invoices, Payments, Expenses, Ledger Summaries",
    purpose:
      "Track multi-line customer invoices, partial payments, income/expense categories, and server-verified operating cash summaries.",
    whoUsesIt: "Finance teams, founders, billing administrators, and authorized controllers.",
    problemSolved:
      "Removes spreadsheet calculation drift and unauthorized edits by enforcing Decimal(14,2) server-computed invoice math and RBAC visibility.",
    connections: ["ERP Customers", "AI Financial Reads", "CSV & PDF Outputs"],
    prerequisites: ["ERP Core"],
    availability: "Available in v1",
    capabilities: [
      "Sequential customer invoices (INV-0001+) with line-item and tax server totals",
      "Partial and full payments with strict overpayment rejection and void protection",
      "Income/expense categorization and monthly cashflow trend visualization",
      "On-demand CSV exports and formatted PDF invoice downloads",
    ],
    keyWorkflows: [
      {
        title: "Multi-Line Invoice & Payment Recording",
        detail:
          "Issue itemized invoices against an ERP Customer, record partial settlements safely, and download PDF statements.",
      },
      {
        title: "Role-Gated Financial Overview",
        detail:
          "Cash totals and ledger routes stay hidden over the network from roles lacking finance.read permissions.",
      },
    ],
    relatedSlugs: ["erp-core", "crm", "ai-intelligence"],
    appRoute: "/app/finance",
  },
  {
    slug: "projects",
    backendCode: "projects",
    name: "Project Management",
    shortTagline: "Projects, Milestones, Member Roles, Derived Progress",
    purpose:
      "Organize structured client or internal initiatives with explicit project memberships, time-bound milestones, and live task completion rollups.",
    whoUsesIt: "Delivery leads, operations managers, implementation specialists, and contributors.",
    problemSolved:
      "Replaces static percentage sliders and unrestricted file shares with object-level RBAC and progress derived strictly from completed tasks and milestones.",
    connections: ["Shared Tasks Backlog", "ERP Customers", "Team Permissions"],
    prerequisites: ["Task Management"],
    availability: "Available in v1",
    capabilities: [
      "Object-level project membership enforcement (lead, contributor, viewer)",
      "Milestone tracking and server-derived completion percentages",
      "Embedded shared tasks created directly from the project detail view",
      "Discussion threads and chronological project activity history",
    ],
    keyWorkflows: [
      {
        title: "Milestone-Driven Client Delivery",
        detail:
          "Link a project to an ERP Customer, assign authorized contributors, and track automatic progress updates as tasks complete.",
      },
    ],
    relatedSlugs: ["tasks", "crm", "erp-core"],
    appRoute: "/app/projects",
  },
  {
    slug: "tasks",
    backendCode: "tasks",
    name: "Task Management",
    shortTagline: "Assignments, Priorities, Dependencies, Team Workflow",
    purpose:
      "Serve as the shared operational execution backbone across standalone work, CRM follow-ups, and Project deliverables.",
    whoUsesIt: "Every team member across sales, delivery, operations, and administration.",
    problemSolved:
      "Stops teams from splitting tasks across separate CRM reminders and standalone to-do lists by keeping all assignments on one shared queue.",
    connections: ["CRM Follow-up Tasks", "Project Deliverables", "Overview Queue"],
    prerequisites: ["Core Organization Spine"],
    availability: "Available in v1",
    capabilities: [
      "Switch cleanly between List and 5-column Kanban status workflows",
      "All Tasks, My Tasks, Team Tasks, Overdue, and Completed filters",
      "Cycle-guarded blocking task dependencies, labels, and comments",
      "Priority levels (low, medium, high, urgent) and due tracking",
    ],
    keyWorkflows: [
      {
        title: "Cross-Module Shared Queue",
        detail:
          "View follow-ups created inside CRM alongside milestone work created inside Projects in one prioritized board.",
      },
    ],
    relatedSlugs: ["projects", "crm", "ai-intelligence"],
    appRoute: "/app/tasks",
  },
  {
    slug: "ai-intelligence",
    backendCode: "ai_assistant",
    name: "AI Business Assistant",
    shortTagline: "Assistant, Knowledge Retrieval, Controlled Actions",
    purpose:
      "Enable authorized users to query live workspace tables and uploaded company documents with citations and explicit human sign-off on write proposals.",
    whoUsesIt: "Permitted executives, managers, analysts, and operators across enabled modules.",
    problemSolved:
      "Prevents unsafe black-box automations by filtering every query/vector search through caller RBAC and hashing write proposals for human approval.",
    connections: ["All Permitted Modules", "Knowledge Base (pgvector)", "Audit Trail"],
    prerequisites: ["Optional Adapter Configuration (Gemini or OpenAI)"],
    availability: "Available in v1",
    capabilities: [
      "SSE streaming Business Assistant grounded in authorized read-only data tools",
      "Knowledge Base supporting PDF, DOCX, Markdown, and TXT semantic indexing",
      "Human-in-the-loop Action Approval queue with SHA-256 payload integrity and 24h expiry",
      "Token usage ledger and per-organization quota policies",
    ],
    keyWorkflows: [
      {
        title: "Grounded Analysis with Human Sign-Off",
        detail:
          "Ask operational questions backed by citations or stage a proposed task/follow-up that executes only after explicit operator approval.",
      },
    ],
    relatedSlugs: ["finance", "crm", "projects", "tasks"],
    appRoute: "/app/ai",
  },
];

export function getModuleBySlug(slug: string): ModuleCatalogItem | undefined {
  return NBOS_MODULES.find((m) => m.slug === slug);
}
