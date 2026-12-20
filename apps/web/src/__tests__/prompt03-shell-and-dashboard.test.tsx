import "@testing-library/jest-dom/vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import MyWorkPage from "@/app/app/my-work/page";
import WorkspaceOverviewPage from "@/app/app/page";
import SettingsPage from "@/app/app/settings/page";
import { AppShell } from "@/components/shell/app-shell";
import { GlobalSearchBox } from "@/components/shell/global-search";
import { ApiClientError, apiFetch } from "@/lib/api-client";
import { resolveBreadcrumbs } from "@/lib/navigation-registry";

const mockPush = vi.fn();
const mockReplace = vi.fn();
const mockSwitchOrg = vi.fn().mockResolvedValue(undefined);
const mockLogout = vi.fn().mockResolvedValue(undefined);
const mockRefreshMe = vi.fn().mockResolvedValue(undefined);

let mockPathname = "/app";
let mockPerms = [
  "org.read",
  "org.update",
  "modules.read",
  "modules.configure",
  "notifications.read",
  "audit.read",
  "integrations.read",
  "tasks.read",
  "tasks.write",
  "crm.read",
  "crm.write",
  "finance.read",
  "finance.write",
  "projects.read",
  "projects.manage",
];
let mockModules = ["tasks", "erp_core", "crm", "finance", "projects"];

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    loading: false,
    switchingOrg: false,
    user: {
      id: "u1",
      email: "exec@acme.io",
      full_name: "Aarav Executive",
      is_active: true,
      created_at: "2026-12-01T00:00:00Z",
    },
    memberships: [
      {
        membership_id: "m1",
        organization_id: "o1",
        organization_name: "Acme Operations",
        organization_slug: "acme-ops",
        role_slug: "owner",
        role_name: "Organization Owner",
        permissions: mockPerms,
        enabled_modules: mockModules,
      },
      {
        membership_id: "m2",
        organization_id: "o2",
        organization_name: "Nordic Holdings",
        organization_slug: "nordic-holdings",
        role_slug: "admin",
        role_name: "Administrator",
        permissions: mockPerms,
        enabled_modules: mockModules,
      },
    ],
    activeOrgId: "o1",
    activeMembership: {
      membership_id: "m1",
      organization_id: "o1",
      organization_name: "Acme Operations",
      organization_slug: "acme-ops",
      role_slug: "owner",
      role_name: "Organization Owner",
      permissions: mockPerms,
      enabled_modules: mockModules,
    },
    hasPermission: (code: string) => mockPerms.includes(code),
    isModuleEnabled: (code: string) => mockModules.includes(code),
    refreshMe: mockRefreshMe,
    applyAuthSession: vi.fn(),
    switchOrganization: mockSwitchOrg,
    logout: mockLogout,
  }),
}));

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    apiFetch: vi.fn(),
  };
});

const apiFetchMock = vi.mocked(apiFetch);

function setupDefaultApiMock() {
  apiFetchMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.endsWith("/notifications/read-all")) {
      return Promise.resolve({ updated_count: 1 });
    }
    if (path.endsWith("/notifications")) {
      return Promise.resolve([
        {
          id: "n1",
          organization_id: "o1",
          category: "tasks",
          title: "Task overdue alert",
          body: "Invoice reconciliation is past due.",
          action_url: "/app/tasks/t1",
          read_at: null,
          created_at: "2026-12-17T08:00:00Z",
        },
      ]);
    }
    if (path.includes("/search?")) {
      return Promise.resolve({
        query: "acme",
        total: 2,
        groups: [
          {
            group_key: "tasks",
            label: "Tasks",
            items: [
              {
                id: "t1",
                entity_type: "task",
                module_code: "tasks",
                title: "Acme Audit Follow-up",
                subtitle: "high priority · tasks",
                badge: "todo",
                href: "/app/tasks/t1",
              },
            ],
          },
          {
            group_key: "crm",
            label: "CRM",
            items: [
              {
                id: "l1",
                entity_type: "lead",
                module_code: "crm",
                title: "Acme Buyer Lead",
                subtitle: "Acme Corp",
                badge: "Lead · qualified",
                href: "/app/crm/leads/l1",
              },
            ],
          },
        ],
      });
    }
    if (path.endsWith("/organizations/o1")) {
      return Promise.resolve({
        id: "o1",
        name: "Acme Operations",
        slug: "acme-ops",
        industry: "Software",
        timezone: "UTC",
        currency: "USD",
        status: "active",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      });
    }
    if (path.endsWith("/modules")) {
      return Promise.resolve([
        {
          code: "tasks",
          name: "Task Management",
          summary: "Shared tasks",
          depends_on: [],
          enabled: mockModules.includes("tasks"),
          status_label: "active",
          sort_order: 1,
          config_json: {},
        },
        {
          code: "finance",
          name: "Finance",
          summary: "Ledger & invoices",
          depends_on: ["erp_core"],
          enabled: mockModules.includes("finance"),
          status_label: "active",
          sort_order: 4,
          config_json: {},
        },
      ]);
    }
    if (path.endsWith("/integrations")) {
      return Promise.resolve([
        {
          provider_code: "email_smtp",
          display_name: "SMTP Email",
          status: "disconnected",
          config_public_json: {},
          last_checked_at: null,
        },
      ]);
    }
    if (path.includes("/dashboard/summary")) {
      return Promise.resolve({
        organization_id: "o1",
        date_from: null,
        date_to: null,
        tasks: mockModules.includes("tasks")
          ? {
              counts: {
                total: 4,
                todo: 2,
                in_progress: 1,
                in_review: 0,
                completed: 1,
                overdue: 1,
              },
              my_open_count: 2,
              my_due_today_count: 1,
              my_overdue_count: 1,
              my_completed_count: 1,
              recent_tasks: [],
              my_tasks: [
                {
                  id: "t1",
                  organization_id: "o1",
                  title: "Verify Q4 receipts",
                  description: "",
                  status: "todo",
                  priority: "high",
                  due_at: "2026-12-17T17:00:00Z",
                  completed_at: null,
                  assignee_user_id: "u1",
                  assignee_name: "Aarav Executive",
                  created_by_user_id: "u1",
                  source_module: "tasks",
                  source_entity_type: "",
                  source_entity_id: null,
                  recurrence_rule: null,
                  is_overdue: true,
                  labels: [],
                  created_at: "2026-12-16T10:00:00Z",
                  updated_at: "2026-12-16T10:00:00Z",
                },
              ],
              overdue_tasks: [],
            }
          : null,
        erp: null,
        crm: mockModules.includes("crm")
          ? {
              total_leads: 5,
              qualified_leads: 2,
              converted_leads: 1,
              open_deals_count: 2,
              open_pipeline_value: "18500.00",
              won_deals_count: 1,
              won_deals_value: "6500.00",
              stages: [
                {
                  stage_id: "s1",
                  stage_name: "Proposal",
                  deal_count: 2,
                  total_value: "18500.00",
                },
              ],
            }
          : null,
        crm_highlights: mockModules.includes("crm")
          ? {
              followups_due_count: 2,
              recent_leads: [],
              recent_deals: [],
              recent_interactions: [],
            }
          : null,
        finance:
          mockModules.includes("finance") && mockPerms.includes("finance.read")
            ? {
                total_income: "12000.00",
                total_expenses: "3200.00",
                net_operating_difference: "8800.00",
                total_invoiced: "15000.00",
                cash_received: "12000.00",
                outstanding_balance: "3000.00",
                paid_invoices_count: 3,
                overdue_invoices_count: 1,
                monthly_trends: [
                  { month: "2026-12", income: "12000.00", expense: "3200.00" },
                ],
              }
            : null,
        finance_highlights:
          mockModules.includes("finance") && mockPerms.includes("finance.read")
            ? {
                recent_transactions: [],
                outstanding_invoices: [],
              }
            : null,
        projects: mockModules.includes("projects")
          ? {
              total_projects: 2,
              active_projects: 2,
              completed_projects: 0,
              delayed_projects_count: 1,
              overdue_tasks_count: 1,
              average_progress_percent: 65,
              recent_projects: [],
              upcoming_milestones: [],
            }
          : null,
        attention_items: [
          {
            id: "att-1",
            kind: "overdue_task",
            severity: "danger",
            module_code: "tasks",
            title: "Verify Q4 receipts",
            subtitle: "Aarav Executive · high priority",
            meta: "Overdue task",
            href: "/app/tasks/t1",
          },
        ],
        recent_activity: [
          {
            id: "act-1",
            event: "Created task",
            entity_type: "task",
            entity_label: "Verify Q4 receipts",
            actor_name: "Aarav Executive",
            outcome: "success",
            module_code: "tasks",
            href: "/app/tasks/t1",
            created_at: "2026-12-17T08:00:00Z",
          },
        ],
      });
    }
    if (path.endsWith("/auth/sessions")) {
      return Promise.resolve([
        {
          id: "sess-1",
          user_agent: "Chrome Desktop",
          ip_address: "127.0.0.1",
          active_organization_id: "o1",
          last_used_at: "2026-12-17T08:00:00Z",
          expires_at: "2026-12-31T08:00:00Z",
          created_at: "2026-12-17T08:00:00Z",
          is_current: true,
        },
      ]);
    }
    if (path === "/api/v1/auth/me" && init?.method === "PATCH") {
      return Promise.resolve({
        id: "u1",
        email: "exec@acme.io",
        full_name: "Aarav Updated",
        is_active: true,
        created_at: "2026-12-01T00:00:00Z",
      });
    }
    if (path.includes("/tasks?")) {
      return Promise.resolve({
        items: [
          {
            id: "t1",
            organization_id: "o1",
            title: "Verify Q4 receipts",
            description: "",
            status: "todo",
            priority: "high",
            due_at: new Date().toISOString(),
            completed_at: null,
            assignee_user_id: "u1",
            assignee_name: "Aarav Executive",
            created_by_user_id: "u1",
            source_module: "tasks",
            source_entity_type: "",
            source_entity_id: null,
            recurrence_rule: null,
            is_overdue: false,
            labels: [],
            created_at: "2026-12-16T10:00:00Z",
            updated_at: "2026-12-16T10:00:00Z",
          },
        ],
        total: 1,
        limit: 50,
        offset: 0,
        summary: { total: 1, todo: 1, in_progress: 0, in_review: 0, completed: 0, overdue: 0 },
      });
    }
    if (path.includes("/projects?")) {
      return Promise.resolve({ items: [], total: 0, limit: 30, offset: 0 });
    }
    return Promise.resolve([]);
  });
}

describe("Prompt 03 — AppShell, Workspace Switcher, Global Search, Notifications & Dashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.clear();
    mockPathname = "/app";
    mockPerms = [
      "org.read",
      "org.update",
      "modules.read",
      "modules.configure",
      "notifications.read",
      "audit.read",
      "integrations.read",
      "tasks.read",
      "tasks.write",
      "crm.read",
      "crm.write",
      "finance.read",
      "finance.write",
      "projects.read",
      "projects.manage",
    ];
    mockModules = ["tasks", "erp_core", "crm", "finance", "projects"];
    setupDefaultApiMock();
  });

  it("generates contextual breadcrumbs from route registry paths", () => {
    expect(resolveBreadcrumbs("/app", "Overview")).toEqual([{ label: "Overview" }]);
    expect(resolveBreadcrumbs("/app/crm/leads/123", "Elena Vance")).toEqual([
      { label: "Overview", href: "/app" },
      { label: "CRM", href: "/app/crm" },
      { label: "Leads", href: "/app/crm" },
      { label: "Elena Vance" },
    ]);
    expect(resolveBreadcrumbs("/app/finance/invoices/inv-1", "INV-0001")).toEqual([
      { label: "Overview", href: "/app" },
      { label: "Finance", href: "/app/finance" },
      { label: "Invoices", href: "/app/finance" },
      { label: "INV-0001" },
    ]);
  });

  it("supports persisted sidebar collapse, workspace switching, mobile drawer, notifications mark-all, and command palette", async () => {
    render(
      <AppShell title="Overview">
        <div>Body Content</div>
      </AppShell>
    );

    // Breadcrumb present; V1 Planned Reports placeholder replaced by configurable BI module
    expect(screen.getByRole("navigation", { name: "Breadcrumb" })).toBeInTheDocument();
    expect(screen.queryByText("Planned")).not.toBeInTheDocument();

    // Persist sidebar collapse
    fireEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem("nbos-user-prefs") || "{}").sidebarCollapsed).toBe(true);

    // Workspace switching
    fireEvent.click(screen.getByRole("button", { name: /switch workspace: acme operations/i }));
    fireEvent.click(screen.getByRole("option", { name: /nordic holdings/i }));
    await waitFor(() => expect(mockSwitchOrg).toHaveBeenCalledWith("o2"));

    // Notification center popover + Mark all
    await waitFor(() => {
      expect(screen.getByRole("button", { name: /workspace notifications \(1 unread\)/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /workspace notifications/i }));
    expect(screen.getByText("Task overdue alert")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /mark all/i }));
    });
    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/v1/organizations/o1/notifications/read-all",
        { method: "POST" }
      );
    });

    // Command palette Ctrl+K + Quick Action visibility
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: "Command Palette" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /create new task/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });

    // Mobile drawer accessibility
    fireEvent.click(screen.getByRole("button", { name: "Open navigation" }));
    expect(screen.getByRole("dialog", { name: "Workspace navigation menu" })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Workspace navigation menu" })).not.toBeInTheDocument();
  });

  it("executes debounced global search with grouped results, keyboard selection, and error retry", async () => {
    render(<GlobalSearchBox organizationId="o1" />);

    const input = screen.getByRole("combobox", { name: "Global workspace search" });
    fireEvent.change(input, { target: { value: "acme" } });

    await waitFor(() => {
      expect(screen.getByText("Acme Audit Follow-up")).toBeInTheDocument();
    });
    expect(screen.getByText("Acme Buyer Lead")).toBeInTheDocument();

    // Keyboard ArrowDown -> Enter selects second item
    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(mockPush).toHaveBeenCalledWith("/app/crm/leads/l1");

    // Error state + Retry
    apiFetchMock.mockRejectedValueOnce(new ApiClientError("Search timeout", { status: 503 }));
    fireEvent.change(input, { target: { value: "fail" } });
    await waitFor(() => {
      expect(screen.getByText("Search timeout")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("renders Executive Dashboard with attention center, business activity, quick actions, and role-aware lens", async () => {
    const { unmount } = render(<WorkspaceOverviewPage />);

    await waitFor(() => {
      expect(screen.getByText("Executive View")).toBeInTheDocument();
    });

    expect(screen.getByText("Attention & Action Center")).toBeInTheDocument();
    expect(screen.getAllByText("Verify Q4 receipts").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Business Activity")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: /new task/i }).length
    ).toBeGreaterThanOrEqual(1);

    unmount();

    // Role switch: Sales / restricted user lacking finance.read & org.update
    mockPerms = ["org.read", "crm.read", "crm.write", "tasks.read", "tasks.write", "notifications.read"];
    mockModules = ["tasks", "erp_core", "crm"];
    render(<WorkspaceOverviewPage />);

    await waitFor(() => {
      expect(screen.getByText("Sales & Pipeline View")).toBeInTheDocument();
    });
    expect(screen.queryByText("Finance Summary")).not.toBeInTheDocument();
  });

  it("renders empty/error states on dashboard and personal My Work + Settings sections", async () => {
    // Empty module state on dashboard
    mockModules = [];
    render(<WorkspaceOverviewPage />);
    await waitFor(() => {
      expect(screen.getByText("No active business modules accessible")).toBeInTheDocument();
    });

    // Restore modules and test My Work + Settings
    mockModules = ["tasks", "erp_core", "crm", "finance", "projects"];
    render(<MyWorkPage />);
    await waitFor(() => {
      expect(screen.getByText("Tasks Assigned to Me")).toBeInTheDocument();
    });

    render(<SettingsPage />);
    await waitFor(() => {
      expect(screen.getByText("Personal Profile")).toBeInTheDocument();
    });
    expect(screen.getByText("Active Sessions")).toBeInTheDocument();
    expect(screen.getByText("Chrome Desktop")).toBeInTheDocument();

    // Update profile
    fireEvent.change(screen.getByLabelText(/full name/i), {
      target: { value: "Aarav Updated" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /update profile/i }));
    });
    await waitFor(() => {
      expect(screen.getByText("Personal profile updated.")).toBeInTheDocument();
    });
  });
});
