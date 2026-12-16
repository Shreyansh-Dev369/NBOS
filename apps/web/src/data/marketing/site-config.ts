export interface NavDropdownItem {
  title: string;
  description: string;
  href: string;
}

export const PLATFORM_MENU: readonly NavDropdownItem[] = [
  {
    title: "Platform Overview",
    description: "How configurable workspaces replace disconnected SaaS tools.",
    href: "/platform",
  },
  {
    title: "Connected Ecosystem",
    description: "Trace CRM leads into ERP, Finance, Projects, Tasks, and AI.",
    href: "/#connected-system",
  },
  {
    title: "Security & Tenant Isolation",
    description: "Server-verified RBAC matrix, CSRF protection, and audit trail.",
    href: "/platform#security",
  },
];

export const MODULES_MENU: readonly NavDropdownItem[] = [
  {
    title: "CRM",
    description: "Pipeline stages, leads, deals, and canonical customer conversion.",
    href: "/modules/crm",
  },
  {
    title: "ERP Core",
    description: "SKU catalog, stock adjustments, customers, and vendor records.",
    href: "/modules/erp-core",
  },
  {
    title: "Finance",
    description: "Server-computed invoices, partial payments, expenses, CSV/PDF.",
    href: "/modules/finance",
  },
  {
    title: "Project Management",
    description: "Object-level project roles, milestones, and derived progress.",
    href: "/modules/projects",
  },
  {
    title: "Task Management",
    description: "Shared List/Kanban execution with cycle-guarded dependencies.",
    href: "/modules/tasks",
  },
  {
    title: "AI Business Assistant",
    description: "Streaming answers, pgvector RAG, citations, and approval queue.",
    href: "/modules/ai-intelligence",
  },
];

export const SOLUTIONS_MENU: readonly NavDropdownItem[] = [
  {
    title: "All Business Configurations",
    description: "Modular setups for startups, SMBs, services, and enterprises.",
    href: "/solutions",
  },
  {
    title: "Startups & Small Teams",
    description: "Begin with Tasks & CRM, then activate Finance as billing scales.",
    href: "/solutions#startups",
  },
  {
    title: "Service & Project Organizations",
    description: "Align client delivery milestones directly with Finance invoices.",
    href: "/solutions#service-businesses",
  },
  {
    title: "Multi-Department Enterprises",
    description: "Enforce 34 granular permissions across isolated org units.",
    href: "/solutions#enterprise",
  },
];

export const RESOURCES_MENU: readonly NavDropdownItem[] = [
  {
    title: "Resource Library",
    description: "Product guides, operating models, and technical notes.",
    href: "/resources",
  },
  {
    title: "About NBOS",
    description: "Our product philosophy and architectural commitments.",
    href: "/about",
  },
  {
    title: "Contact & Deployment Inquiry",
    description: "Reach the team or inspect deployment readiness.",
    href: "/contact",
  },
];

export interface FooterColumn {
  heading: string;
  links: readonly { label: string; href: string }[];
}

export const FOOTER_COLUMNS: readonly FooterColumn[] = [
  {
    heading: "Product",
    links: [
      { label: "Platform Overview", href: "/platform" },
      { label: "Connected Workflow", href: "/#connected-system" },
      { label: "AI Intelligence", href: "/#ai-intelligence" },
      { label: "Pricing & Plans", href: "/pricing" },
    ],
  },
  {
    heading: "Modules",
    links: [
      { label: "All Modules Directory", href: "/modules" },
      { label: "CRM", href: "/modules/crm" },
      { label: "ERP Core", href: "/modules/erp-core" },
      { label: "Finance", href: "/modules/finance" },
      { label: "Projects & Tasks", href: "/modules/projects" },
    ],
  },
  {
    heading: "Solutions",
    links: [
      { label: "Startups & SMBs", href: "/solutions#startups" },
      { label: "Service Businesses", href: "/solutions#service-businesses" },
      { label: "Growing Companies", href: "/solutions#growing-companies" },
      { label: "Enterprise Controls", href: "/solutions#enterprise" },
    ],
  },
  {
    heading: "Resources",
    links: [
      { label: "Guides & Architecture", href: "/resources" },
      { label: "Security Architecture", href: "/platform#security" },
      { label: "Product FAQs", href: "/#faq" },
      { label: "Sign in to Workspace", href: "/login" },
    ],
  },
  {
    heading: "Company & Contact",
    links: [
      { label: "About NBOS", href: "/about" },
      { label: "Contact NBOS", href: "/contact" },
      { label: "Create Workspace", href: "/register" },
    ],
  },
];
