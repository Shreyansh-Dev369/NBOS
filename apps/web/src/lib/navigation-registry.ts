import {
  BarChart3,
  Blocks,
  BookOpen,
  Bot,
  Briefcase,
  Building2,
  CheckSquare,
  Cpu,
  FileSpreadsheet,
  FolderKanban,
  GitBranch,
  Headphones,
  Inbox,
  Layers,
  LayoutDashboard,
  Megaphone,
  Package,
  Palette,
  Plug,
  ScrollText,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { BreadcrumbItem } from "@/components/ui/breadcrumbs";

export type NavGroupKey = "main" | "modules" | "additional" | "admin";
export type NavAvailabilityStatus = "active" | "planned";

export interface NavRegistryItem {
  id: string;
  label: string;
  href: string;
  icon: LucideIcon;
  group: NavGroupKey;
  moduleCode?: string;
  anyModuleCodes?: readonly string[];
  permission?: string;
  anyPermissions?: readonly string[];
  exact?: boolean;
  status: NavAvailabilityStatus;
  statusNote?: string;
  keywords: string;
}

export const NAVIGATION_REGISTRY: readonly NavRegistryItem[] = [
  // Primary workspace destinations
  {
    id: "overview",
    label: "Overview",
    href: "/app",
    icon: LayoutDashboard,
    group: "main",
    permission: "org.read",
    exact: true,
    status: "active",
    keywords: "dashboard summary home kpi overview",
  },
  {
    id: "my-work",
    label: "My Work",
    href: "/app/my-work",
    icon: Inbox,
    group: "main",
    anyModuleCodes: ["tasks", "projects"],
    anyPermissions: ["tasks.read", "projects.read"],
    status: "active",
    keywords: "my tasks assigned due today personal focus queue",
  },

  // Business operating modules
  {
    id: "tasks",
    label: "Tasks",
    href: "/app/tasks",
    icon: CheckSquare,
    group: "modules",
    moduleCode: "tasks",
    permission: "tasks.read",
    status: "active",
    keywords: "kanban list todo overdue assignments subtasks",
  },
  {
    id: "crm",
    label: "CRM",
    href: "/app/crm",
    icon: Briefcase,
    group: "modules",
    moduleCode: "crm",
    permission: "crm.read",
    status: "active",
    keywords: "leads deals pipeline contacts companies",
  },
  {
    id: "erp",
    label: "ERP Core",
    href: "/app/erp",
    icon: Layers,
    group: "modules",
    moduleCode: "erp_core",
    permission: "erp_core.read",
    status: "active",
    keywords: "products sku inventory customers vendors sales purchases",
  },
  {
    id: "finance",
    label: "Finance",
    href: "/app/finance",
    icon: FileSpreadsheet,
    group: "modules",
    moduleCode: "finance",
    permission: "finance.read",
    status: "active",
    keywords: "invoices payments expenses cashflow ledger",
  },
  {
    id: "projects",
    label: "Projects",
    href: "/app/projects",
    icon: FolderKanban,
    group: "modules",
    moduleCode: "projects",
    permission: "projects.read",
    status: "active",
    keywords: "milestones progress deliverables",
  },
  // V2 Enterprise Operations Modules
  {
    id: "hrms",
    label: "HRMS",
    href: "/app/hrms",
    icon: UserCog,
    group: "modules",
    moduleCode: "hrms",
    permission: "hr.employees.read",
    status: "active",
    keywords: "employees attendance leave recruitment ats org chart",
  },
  {
    id: "payroll",
    label: "Payroll",
    href: "/app/payroll",
    icon: Wallet,
    group: "modules",
    moduleCode: "payroll",
    anyPermissions: ["payroll.read", "payroll.payslips.self_read"],
    status: "active",
    keywords: "salary structures compensation runs payslips",
  },
  {
    id: "inventory",
    label: "Inventory",
    href: "/app/inventory",
    icon: Package,
    group: "modules",
    moduleCode: "inventory",
    permission: "inventory.read",
    status: "active",
    keywords: "sku stock movements reservations reconciliation reorder",
  },
  {
    id: "warehouse",
    label: "Warehouses",
    href: "/app/warehouse",
    icon: Building2,
    group: "modules",
    moduleCode: "warehouse",
    permission: "warehouse.read",
    status: "active",
    keywords: "zones bins sites stock transfers dispatch receipt",
  },
  {
    id: "procurement",
    label: "Procurement",
    href: "/app/procurement",
    icon: ShoppingCart,
    group: "modules",
    moduleCode: "procurement",
    permission: "procurement.read",
    status: "active",
    keywords: "suppliers purchase requests rfq quotations po grn returns",
  },
  {
    id: "supply-chain",
    label: "Supply Chain",
    href: "/app/supply-chain",
    icon: Truck,
    group: "modules",
    moduleCode: "supply_chain",
    permission: "supply_chain.read",
    status: "active",
    keywords: "incoming stock delayed po shipments exceptions",
  },
  {
    id: "marketing",
    label: "Marketing",
    href: "/app/marketing",
    icon: Megaphone,
    group: "modules",
    moduleCode: "marketing",
    permission: "marketing.read",
    status: "active",
    keywords: "campaigns segments budgets expenses lead attribution",
  },
  {
    id: "helpdesk",
    label: "Helpdesk",
    href: "/app/helpdesk",
    icon: Headphones,
    group: "modules",
    moduleCode: "helpdesk",
    permission: "helpdesk.read",
    status: "active",
    keywords: "support tickets sla escalation customer responses",
  },

  // Additional intelligence & reporting
  {
    id: "ai-assistant",
    label: "AI Assistant",
    href: "/app/ai",
    icon: Bot,
    group: "additional",
    moduleCode: "ai_assistant",
    permission: "ai.use",
    exact: true,
    status: "active",
    keywords: "chat assistant intelligence copilot",
  },
  {
    id: "ai-knowledge",
    label: "Knowledge",
    href: "/app/ai/knowledge",
    icon: BookOpen,
    group: "additional",
    moduleCode: "ai_assistant",
    permission: "ai.use",
    status: "active",
    keywords: "rag documents pdf collections upload",
  },
  {
    id: "ai-agents",
    label: "AI Agents",
    href: "/app/ai/agents",
    icon: Cpu,
    group: "additional",
    moduleCode: "ai_assistant",
    permission: "ai.use",
    status: "active",
    keywords: "agents specialist tools approvals bi crm finance project ops",
  },
  {
    id: "ai-workflows",
    label: "Automations",
    href: "/app/ai/workflows",
    icon: GitBranch,
    group: "additional",
    moduleCode: "ai_assistant",
    permission: "ai.workflows.read",
    status: "active",
    keywords: "workflows triggers automation rules events",
  },
  {
    id: "bi",
    label: "Business Intel",
    href: "/app/bi",
    icon: BarChart3,
    group: "additional",
    moduleCode: "bi",
    permission: "bi.read",
    status: "active",
    keywords: "analytics executive bi reports exports kpi",
  },

  // Governance & Administration
  {
    id: "team",
    label: "Team",
    href: "/app/team",
    icon: Users,
    group: "admin",
    permission: "members.read",
    status: "active",
    keywords: "members invitations roles",
  },
  {
    id: "roles",
    label: "Roles & RBAC",
    href: "/app/roles",
    icon: ShieldCheck,
    group: "admin",
    permission: "roles.read",
    status: "active",
    keywords: "permissions matrix security access control",
  },
  {
    id: "integrations",
    label: "Integrations",
    href: "/app/integrations",
    icon: Plug,
    group: "admin",
    permission: "integrations.read",
    status: "active",
    keywords: "connectors ai provider smtp mcp",
  },
  {
    id: "modules",
    label: "Modules",
    href: "/app/modules",
    icon: Blocks,
    group: "admin",
    permission: "modules.read",
    status: "active",
    keywords: "enable disable module registry",
  },
  {
    id: "audit",
    label: "Audit Trail",
    href: "/app/audit",
    icon: ScrollText,
    group: "admin",
    permission: "audit.read",
    status: "active",
    keywords: "security events logs audit history",
  },
  {
    id: "settings",
    label: "Settings",
    href: "/app/settings",
    icon: Settings,
    group: "admin",
    status: "active",
    keywords: "profile preferences organization currency timezone security",
  },
];

export interface NavVisibilityCheck {
  hasPermission: (code: string) => boolean;
  isModuleEnabled: (code: string) => boolean;
}

export function isNavItemVisible(
  item: NavRegistryItem,
  { hasPermission, isModuleEnabled }: NavVisibilityCheck
): boolean {
  if (item.moduleCode && !isModuleEnabled(item.moduleCode)) {
    return false;
  }
  if (
    item.anyModuleCodes &&
    item.anyModuleCodes.length > 0 &&
    !item.anyModuleCodes.some((code) => isModuleEnabled(code))
  ) {
    return false;
  }
  if (item.permission && !hasPermission(item.permission)) {
    return false;
  }
  if (
    item.anyPermissions &&
    item.anyPermissions.length > 0 &&
    !item.anyPermissions.some((code) => hasPermission(code))
  ) {
    return false;
  }
  return true;
}

export function isNavRouteActive(
  item: Pick<NavRegistryItem, "href" | "exact">,
  pathname: string
): boolean {
  if (item.exact) return pathname === item.href;
  if (item.href === "/app/ai") return pathname === "/app/ai";
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export interface ExtraCommandRoute {
  id: string;
  label: string;
  href: string;
  group: string;
  icon: LucideIcon;
  keywords: string;
  isAllowed: (check: NavVisibilityCheck) => boolean;
}

export const EXTRA_COMMAND_ROUTES: readonly ExtraCommandRoute[] = [
  {
    id: "ai-agents-cmd",
    label: "AI Specialist Agents",
    href: "/app/ai/agents",
    group: "AI",
    icon: Cpu,
    keywords: "ai agents tools specialist crm finance projects",
    isAllowed: ({ isModuleEnabled, hasPermission }) =>
      isModuleEnabled("ai_assistant") && hasPermission("ai.use"),
  },
  {
    id: "ai-workflows-cmd",
    label: "AI Workflow Automations",
    href: "/app/ai/workflows",
    group: "AI",
    icon: GitBranch,
    keywords: "ai workflow automation rules events triggers",
    isAllowed: ({ isModuleEnabled, hasPermission }) =>
      isModuleEnabled("ai_assistant") && hasPermission("ai.workflows.read"),
  },
  {
    id: "ai-actions",
    label: "AI Action Approvals",
    href: "/app/ai/actions",
    group: "AI",
    icon: ShieldCheck,
    keywords: "ai actions approve proposals",
    isAllowed: ({ isModuleEnabled, hasPermission }) =>
      isModuleEnabled("ai_assistant") && hasPermission("ai.use"),
  },
  {
    id: "ai-usage",
    label: "AI Usage & Quotas",
    href: "/app/ai/usage",
    group: "AI",
    icon: Bot,
    keywords: "ai tokens quota telemetry cost",
    isAllowed: ({ isModuleEnabled, hasPermission }) =>
      isModuleEnabled("ai_assistant") && hasPermission("ai.usage.read"),
  },
  {
    id: "notifications",
    label: "Notifications Inbox",
    href: "/app/notifications",
    group: "Workspace",
    icon: Inbox,
    keywords: "alerts inbox unread notifications",
    isAllowed: ({ hasPermission }) => hasPermission("notifications.read"),
  },
  {
    id: "design-system",
    label: "Design System Inspector",
    href: "/app/design-system",
    group: "System",
    icon: Palette,
    keywords: "tokens theme components design system",
    isAllowed: ({ hasPermission }) =>
      hasPermission("org.update") ||
      hasPermission("modules.configure") ||
      hasPermission("roles.manage"),
  },
];

export const MODULE_CATALOG_META: readonly {
  code: string;
  label: string;
  href: string;
  permission: string;
}[] = [
  { code: "tasks", label: "Tasks", href: "/app/tasks", permission: "tasks.read" },
  { code: "crm", label: "CRM", href: "/app/crm", permission: "crm.read" },
  { code: "erp_core", label: "ERP Core", href: "/app/erp", permission: "erp_core.read" },
  { code: "finance", label: "Finance", href: "/app/finance", permission: "finance.read" },
  { code: "projects", label: "Projects", href: "/app/projects", permission: "projects.read" },
  {
    code: "ai_assistant",
    label: "AI Assistant",
    href: "/app/ai",
    permission: "ai.use",
  },
  { code: "hrms", label: "HRMS", href: "/app/hrms", permission: "hr.employees.read" },
  { code: "payroll", label: "Payroll", href: "/app/payroll", permission: "payroll.read" },
  { code: "inventory", label: "Inventory", href: "/app/inventory", permission: "inventory.read" },
  { code: "warehouse", label: "Warehouses", href: "/app/warehouse", permission: "warehouse.read" },
  {
    code: "procurement",
    label: "Procurement",
    href: "/app/procurement",
    permission: "procurement.read",
  },
  {
    code: "supply_chain",
    label: "Supply Chain",
    href: "/app/supply-chain",
    permission: "supply_chain.read",
  },
  { code: "marketing", label: "Marketing", href: "/app/marketing", permission: "marketing.read" },
  { code: "helpdesk", label: "Helpdesk", href: "/app/helpdesk", permission: "helpdesk.read" },
  { code: "bi", label: "Business Intelligence", href: "/app/bi", permission: "bi.read" },
];

/**
 * Generates contextual breadcrumbs from the current route path and page title
 * so individual pages do not duplicate breadcrumb navigation manually.
 */
export function resolveBreadcrumbs(
  pathname: string,
  pageTitle: string
): BreadcrumbItem[] {
  const clean = pathname.replace(/\/+$/, "") || "/app";
  if (clean === "/app") {
    return [{ label: "Overview" }];
  }

  const trail: BreadcrumbItem[] = [{ label: "Overview", href: "/app" }];

  if (clean === "/app/my-work") {
    trail.push({ label: "My Work" });
    return trail;
  }
  if (clean.startsWith("/app/crm/leads/")) {
    trail.push({ label: "CRM", href: "/app/crm" });
    trail.push({ label: "Leads", href: "/app/crm" });
    trail.push({ label: pageTitle || "Lead Details" });
    return trail;
  }
  if (clean.startsWith("/app/crm/deals/")) {
    trail.push({ label: "CRM", href: "/app/crm" });
    trail.push({ label: "Deals", href: "/app/crm" });
    trail.push({ label: pageTitle || "Deal Details" });
    return trail;
  }
  if (clean.startsWith("/app/crm/contacts/")) {
    trail.push({ label: "CRM", href: "/app/crm" });
    trail.push({ label: "Contacts", href: "/app/crm" });
    trail.push({ label: pageTitle || "Contact Details" });
    return trail;
  }
  if (clean.startsWith("/app/crm/companies/")) {
    trail.push({ label: "CRM", href: "/app/crm" });
    trail.push({ label: "Companies", href: "/app/crm" });
    trail.push({ label: pageTitle || "Company Details" });
    return trail;
  }
  if (clean === "/app/crm") {
    trail.push({ label: "CRM" });
    return trail;
  }
  if (clean.startsWith("/app/finance/invoices/")) {
    trail.push({ label: "Finance", href: "/app/finance" });
    trail.push({ label: "Invoices", href: "/app/finance" });
    trail.push({ label: pageTitle || "Invoice Details" });
    return trail;
  }
  if (clean === "/app/finance") {
    trail.push({ label: "Finance" });
    return trail;
  }
  if (clean.startsWith("/app/projects/")) {
    trail.push({ label: "Projects", href: "/app/projects" });
    trail.push({ label: pageTitle || "Project Workspace" });
    return trail;
  }
  if (clean === "/app/projects") {
    trail.push({ label: "Projects" });
    return trail;
  }
  if (clean.startsWith("/app/tasks/")) {
    trail.push({ label: "Tasks", href: "/app/tasks" });
    trail.push({ label: pageTitle || "Task Details" });
    return trail;
  }
  if (clean === "/app/tasks") {
    trail.push({ label: "Tasks" });
    return trail;
  }
  if (clean.startsWith("/app/erp/customers/")) {
    trail.push({ label: "ERP Core", href: "/app/erp" });
    trail.push({ label: "Customers", href: "/app/erp" });
    trail.push({ label: pageTitle || "Customer 360" });
    return trail;
  }
  if (clean.startsWith("/app/erp/products/")) {
    trail.push({ label: "ERP Core", href: "/app/erp" });
    trail.push({ label: "Products", href: "/app/erp" });
    trail.push({ label: pageTitle || "Catalog Item" });
    return trail;
  }
  if (clean.startsWith("/app/erp/sales/")) {
    trail.push({ label: "ERP Core", href: "/app/erp" });
    trail.push({ label: "Sales", href: "/app/erp" });
    trail.push({ label: pageTitle || "Sale Record" });
    return trail;
  }
  if (clean === "/app/erp") {
    trail.push({ label: "ERP Core" });
    return trail;
  }
  if (clean.startsWith("/app/ai/knowledge/")) {
    trail.push({ label: "AI Assistant", href: "/app/ai" });
    trail.push({ label: "Knowledge Base", href: "/app/ai/knowledge" });
    trail.push({ label: pageTitle || "Document Details" });
    return trail;
  }
  if (clean === "/app/ai/knowledge") {
    trail.push({ label: "AI Assistant", href: "/app/ai" });
    trail.push({ label: "Knowledge Base" });
    return trail;
  }
  if (clean === "/app/ai/actions") {
    trail.push({ label: "AI Assistant", href: "/app/ai" });
    trail.push({ label: "Action Approvals" });
    return trail;
  }
  if (clean === "/app/ai/usage") {
    trail.push({ label: "AI Assistant", href: "/app/ai" });
    trail.push({ label: "Usage & Quotas" });
    return trail;
  }
  if (clean === "/app/ai/agents") {
    trail.push({ label: "AI Assistant", href: "/app/ai" });
    trail.push({ label: "Agents & Tools" });
    return trail;
  }
  if (clean === "/app/ai/workflows") {
    trail.push({ label: "AI Assistant", href: "/app/ai" });
    trail.push({ label: "Workflow Automations" });
    return trail;
  }
  if (clean === "/app/ai") {
    trail.push({ label: "AI Assistant" });
    return trail;
  }
  if (clean.startsWith("/app/modules/")) {
    trail.push({ label: "Modules", href: "/app/modules" });
    trail.push({ label: pageTitle });
    return trail;
  }

  const matched = NAVIGATION_REGISTRY.find((n) => n.href === clean);
  if (matched) {
    trail.push({ label: matched.label });
    return trail;
  }

  trail.push({ label: pageTitle });
  return trail;
}
