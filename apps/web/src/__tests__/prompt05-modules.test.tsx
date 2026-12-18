import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProjectsPage from "@/app/app/projects/page";
import ProjectDetailPage from "@/app/app/projects/[projectId]/page";
import TasksPage from "@/app/app/tasks/page";
import TaskDetailPage from "@/app/app/tasks/[taskId]/page";
import MyWorkPage from "@/app/app/my-work/page";
import DealDetailPage from "@/app/app/crm/deals/[dealId]/page";
import { ApiClientError } from "@/lib/api-client";
import { ToastProvider } from "@/components/ui/toast";

const pushMock = vi.fn();
let mockParams: Record<string, string> = {};

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/projects",
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  useParams: () => mockParams,
}));

let mockPermissions: string[] = [];
let mockEnabledModules: string[] = [];

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    loading: false,
    switchingOrg: false,
    user: {
      id: "u-owner",
      email: "owner@helios.io",
      full_name: "Owner User",
      is_active: true,
      created_at: "2026-12-15T00:00:00Z",
    },
    memberships: [],
    activeOrgId: "org-1",
    activeMembership: {
      membership_id: "m1",
      organization_id: "org-1",
      organization_name: "Helios Org",
      organization_slug: "helios",
      role_slug: "owner",
      role_name: "Owner",
      permissions: mockPermissions,
      enabled_modules: mockEnabledModules,
    },
    hasPermission: (p: string) => mockPermissions.includes(p),
    isModuleEnabled: (m: string) => mockEnabledModules.includes(m),
    refreshMe: vi.fn(),
    applyAuthSession: vi.fn(),
    switchOrganization: vi.fn(),
    logout: vi.fn(),
  }),
}));

const apiFetchMock = vi.fn();

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    apiFetch: (...args: unknown[]) => apiFetchMock(...args),
  };
});

const SAMPLE_PROJECT = {
  id: "proj-1",
  organization_id: "org-1",
  code: "HLS-101",
  name: "Enterprise SSO Rollout",
  description: "Rollout SAML across customer sites",
  status: "active",
  priority: "high",
  owner_user_id: "u-owner",
  owner_name: "Owner User",
  customer_id: "cust-1",
  customer_name: "Vance Systems",
  source_deal_id: "deal-1",
  source_deal_title: "Vance Annual Deal",
  erp_sale_id: null,
  erp_sale_reference: null,
  erp_sale_status: null,
  erp_sale_financial_status: null,
  start_date: "2026-12-01",
  target_end_date: "2026-12-30",
  total_tasks: 2,
  completed_tasks: 1,
  overdue_tasks: 1,
  total_milestones: 1,
  completed_milestones: 0,
  overdue_milestones: 1,
  member_count: 2,
  is_delayed: true,
  progress_percent: 50,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-10T00:00:00Z",
};

const TODAY_ISO = `${new Date().toISOString().slice(0, 10)}T17:00:00Z`;

const SAMPLE_TASK = {
  id: "task-1",
  organization_id: "org-1",
  title: "Configure SAML metadata",
  description: "Exchange IdP XML",
  status: "in_progress",
  priority: "urgent",
  start_date: "2026-12-10",
  due_at: TODAY_ISO,
  completed_at: null,
  estimated_hours: "4.00",
  assignee_user_id: "u-owner",
  assignee_name: "Owner User",
  created_by_user_id: "u-owner",
  creator_name: "Owner User",
  source_module: "projects",
  source_entity_type: "project",
  source_entity_id: "proj-1",
  project_id: "proj-1",
  project_code: "HLS-101",
  project_name: "Enterprise SSO Rollout",
  milestone_id: "ms-1",
  milestone_title: "Security Sign-Off",
  parent_task_id: null,
  parent_task_title: null,
  subtask_count: 1,
  completed_subtask_count: 0,
  is_blocked_by_dependencies: true,
  is_due_soon: true,
  recurrence_rule: null,
  is_overdue: false,
  labels: [],
  created_at: "2026-12-10T00:00:00Z",
  updated_at: "2026-12-10T00:00:00Z",
};

function setupMockApi(options?: { failTaskStatusPatch?: boolean; includeFinanceContext?: boolean }) {
  apiFetchMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.endsWith("/organizations/org-1")) {
      return Promise.resolve({
        id: "org-1",
        name: "Helios Org",
        slug: "helios",
        industry: "Software",
        timezone: "America/New_York",
        currency: "USD",
        status: "active",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-01T00:00:00Z",
      });
    }
    if (path.includes("/projects/summary")) {
      return Promise.resolve({
        total_projects: 1,
        planned_projects: 0,
        active_projects: 1,
        on_hold_projects: 0,
        completed_projects: 0,
        cancelled_projects: 0,
        archived_projects: 0,
        delayed_projects_count: 1,
        my_projects_count: 1,
        upcoming_deadlines_count: 1,
        overdue_tasks_count: 1,
        overdue_milestones_count: 1,
        average_progress_percent: 50,
        upcoming_milestones: [
          {
            id: "ms-1",
            project_id: "proj-1",
            project_code: "HLS-101",
            project_name: "Enterprise SSO Rollout",
            title: "Security Sign-Off",
            due_date: "2026-12-15",
            status: "open",
            is_overdue: true,
            owner_name: "Owner User",
            total_tasks: 1,
            completed_tasks: 0,
          },
        ],
        attention_projects: [SAMPLE_PROJECT],
        recent_activities: [],
      });
    }
    if (path.match(/\/projects\/proj-1$/)) {
      return Promise.resolve({
        ...SAMPLE_PROJECT,
        members: [
          {
            id: "pm-1",
            user_id: "u-owner",
            full_name: "Owner User",
            email: "owner@helios.io",
            project_role: "lead",
            added_at: "2026-12-01T00:00:00Z",
          },
        ],
        milestones: [
          {
            id: "ms-1",
            project_id: "proj-1",
            title: "Security Sign-Off",
            description: "External pentest",
            due_date: "2026-12-15",
            status: "open",
            owner_user_id: "u-owner",
            owner_name: "Owner User",
            is_overdue: true,
            total_tasks: 1,
            completed_tasks: 0,
            completed_at: null,
            created_at: "2026-12-01T00:00:00Z",
          },
        ],
        tasks: [SAMPLE_TASK],
        comments: [],
        activities: [
          {
            id: "act-1",
            project_id: "proj-1",
            actor_user_id: "u-owner",
            actor_name: "Owner User",
            event_type: "project.created",
            summary: "Created project 'Enterprise SSO Rollout' (HLS-101)",
            metadata_json: {},
            created_at: "2026-12-01T00:00:00Z",
          },
        ],
        financial_context: options?.includeFinanceContext
          ? {
              currency: "USD",
              total_invoiced: "12000.00",
              total_paid: "5000.00",
              outstanding_balance: "7000.00",
              invoices: [
                {
                  id: "inv-1",
                  invoice_number: "INV-0001",
                  issue_date: "2026-12-01",
                  due_date: "2026-12-20",
                  currency: "USD",
                  status: "partially_paid",
                  total_amount: "12000.00",
                  amount_paid: "5000.00",
                  balance_due: "7000.00",
                  is_overdue: false,
                },
              ],
            }
          : null,
      });
    }
    if (path.includes("/projects?")) {
      return Promise.resolve({
        items: [SAMPLE_PROJECT],
        total: 1,
        limit: 20,
        offset: 0,
      });
    }
    if (path.includes("/tasks/labels")) return Promise.resolve([]);
    if (path.match(/\/tasks\/task-1$/) && init?.method === "PATCH") {
      if (options?.failTaskStatusPatch) {
        return Promise.reject(
          new ApiClientError(
            "Task is blocked by open upstream dependency 'Provision IdP tenant'.",
            { status: 409, code: "conflict" }
          )
        );
      }
      return Promise.resolve(SAMPLE_TASK);
    }
    if (path.match(/\/tasks\/task-1$/)) {
      return Promise.resolve({
        ...SAMPLE_TASK,
        comments: [
          {
            id: "cmt-1",
            task_id: "task-1",
            author_user_id: "u-owner",
            author_name: "Owner User",
            body: "SAML cert uploaded",
            created_at: "2026-12-10T00:00:00Z",
            is_edited: false,
          },
          {
            id: "cmt-2",
            task_id: "task-1",
            author_user_id: "u-other",
            author_name: "Other User",
            body: "Security note from reviewer",
            created_at: "2026-12-10T01:00:00Z",
            is_edited: false,
          },
        ],
        activities: [],
        blocked_by: [
          {
            dependency_id: "dep-1",
            depends_on_task_id: "task-0",
            title: "Provision IdP tenant",
            status: "in_progress",
          },
        ],
        blocks: [
          {
            dependency_id: "dep-2",
            task_id: "task-2",
            title: "Run production smoke test",
            status: "todo",
          },
        ],
        subtasks: [
          {
            ...SAMPLE_TASK,
            id: "sub-1",
            title: "Verify SHA-256 fingerprint",
            status: "todo",
            parent_task_id: "task-1",
          },
        ],
      });
    }
    if (path.includes("/tasks?") || path.endsWith("/tasks")) {
      return Promise.resolve({
        items: [SAMPLE_TASK],
        total: 1,
        limit: 20,
        offset: 0,
        summary: {
          total: 1,
          todo: 0,
          in_progress: 1,
          in_review: 0,
          blocked: 0,
          completed: 0,
          cancelled: 0,
          overdue: 0,
          due_today: 1,
          upcoming: 1,
        },
      });
    }
    if (path.endsWith("/members") || path.includes("/members?")) {
      return Promise.resolve([
        {
          membership_id: "m-1",
          user_id: "u-owner",
          email: "owner@helios.io",
          full_name: "Owner User",
          role_id: "r1",
          role_name: "Owner",
          role_slug: "owner",
          status: "active",
          joined_at: "2026-12-01T00:00:00Z",
        },
      ]);
    }
    if (path.includes("/notifications")) {
      return Promise.resolve([
        {
          id: "notif-1",
          organization_id: "org-1",
          category: "task",
          title: "Task due soon: Configure SAML metadata",
          body: "Priority: urgent",
          action_url: "/app/tasks/task-1",
          read_at: null,
          created_at: "2026-12-18T00:00:00Z",
        },
      ]);
    }
    if (path.includes("/crm/deals/deal-1/create-project") && init?.method === "POST") {
      return Promise.resolve({
        ...SAMPLE_PROJECT,
        members: [],
        milestones: [],
        tasks: [],
        comments: [],
        activities: [],
      });
    }
    if (path.match(/\/crm\/deals\/deal-1$/)) {
      return Promise.resolve({
        id: "deal-1",
        organization_id: "org-1",
        title: "Vance Annual Deal",
        pipeline_id: "pipe-1",
        stage_id: "st-won",
        stage_code: "closed_won",
        stage_name: "Closed Won",
        company_id: null,
        company_name: "Vance Systems",
        contact_id: null,
        contact_name: null,
        erp_customer_id: "cust-1",
        owner_user_id: "u-owner",
        owner_name: "Owner User",
        value_amount: "12000.00",
        currency: "USD",
        probability: 100,
        expected_close_date: "2026-12-20",
        status: "won",
        lost_reason: "",
        closed_at: "2026-12-10T00:00:00Z",
        notes: "",
        created_at: "2026-12-01T00:00:00Z",
        updated_at: "2026-12-10T00:00:00Z",
        interactions: [],
        tasks: [],
        linked_project: null,
      });
    }
    if (path.includes("/crm/pipeline")) {
      return Promise.resolve({
        id: "pipe-1",
        organization_id: "org-1",
        name: "Default Sales",
        is_default: true,
        stages: [
          {
            id: "st-won",
            pipeline_id: "pipe-1",
            code: "closed_won",
            name: "Closed Won",
            sort_order: 1,
            is_won: true,
            is_lost: false,
          },
        ],
      });
    }
    if (path.includes("/erp/customers?") || path.includes("/erp/sales?") || path.includes("/crm/")) {
      return Promise.resolve({ items: [], total: 0, limit: 100, offset: 0 });
    }
    return Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 });
  });
}

describe("Prompt 05 — Projects, Tasks, My Work & Cross-Module UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockParams = {};
    mockPermissions = [
      "projects.read",
      "projects.write",
      "projects.manage",
      "projects.delete",
      "tasks.read",
      "tasks.write",
      "tasks.delete",
      "crm.read",
      "crm.write",
      "erp_core.read",
      "finance.read",
      "members.read",
      "notifications.read",
    ];
    mockEnabledModules = ["tasks", "projects", "crm", "erp_core", "finance"];
  });

  it("renders Project Overview KPIs, insights tabs, board view, and permission denial guard", async () => {
    setupMockApi();
    render(<ProjectsPage />);

    await waitFor(() => {
      expect(screen.getAllByText("Enterprise SSO Rollout").length).toBeGreaterThan(0);
    });
    expect(screen.getByText("Delayed Projects")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /overview & deadlines/i }));
    await waitFor(() => {
      expect(screen.getByText("Projects Requiring Attention")).toBeInTheDocument();
      expect(screen.getByText("Security Sign-Off")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /lifecycle board/i }));
    expect(screen.getByText("active (1)")).toBeInTheDocument();

    // Missing projects.read renders restricted permission state
    mockPermissions = ["tasks.read"];
    render(<ProjectsPage />);
    expect(screen.getByText(/Permission required/i)).toBeInTheDocument();
  });

  it("gates Project Financial Context strictly by finance.read and renders timeline & milestones", async () => {
    mockParams = { projectId: "proj-1" };
    mockPermissions = ["projects.read", "projects.write", "tasks.read", "members.read"];
    setupMockApi({ includeFinanceContext: false });

    const { unmount } = render(<ProjectDetailPage />);
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "HLS-101 — Enterprise SSO Rollout" })
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /timeline/i }));
    expect(screen.getByText("Project Schedule Timeline")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /activity & finance/i }));
    expect(screen.queryByText("Billing & Financial Context")).not.toBeInTheDocument();
    unmount();

    // With finance.read + financial_context populated -> displays invoice linkage
    mockPermissions = ["projects.read", "finance.read", "tasks.read"];
    setupMockApi({ includeFinanceContext: true });
    render(<ProjectDetailPage />);
    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "HLS-101 — Enterprise SSO Rollout" })
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("tab", { name: /activity & finance/i }));
    await waitFor(() => {
      expect(screen.getByText("Billing & Financial Context")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "INV-0001" })).toBeInTheDocument();
    });
  });

  it("renders Calendar view in TasksPage and rolls back optimistic Kanban transition on API failure", async () => {
    setupMockApi({ failTaskStatusPatch: true });
    render(
      <ToastProvider>
        <TasksPage />
      </ToastProvider>
    );

    await waitFor(() => {
      expect(screen.getAllByText("Configure SAML metadata").length).toBeGreaterThan(0);
    });

    // Switch to Calendar view
    fireEvent.click(screen.getByRole("button", { name: /calendar view/i }));
    expect(screen.getByText(/Due Date Calendar/i)).toBeInTheDocument();
    expect(screen.getByText(/America\/New_York/i)).toBeInTheDocument();

    // Switch to Kanban board & trigger rejected move -> verifies rollback
    fireEvent.click(screen.getByRole("button", { name: /kanban view/i }));
    const moveSelect = screen.getByRole("combobox", {
      name: /move configure saml metadata/i,
    }) as HTMLSelectElement;
    expect(moveSelect.value).toBe("in_progress");

    fireEvent.change(moveSelect, { target: { value: "completed" } });
    await waitFor(() => {
      const liveSelect = screen.getByRole("combobox", {
        name: /move configure saml metadata/i,
      }) as HTMLSelectElement;
      expect(liveSelect.value).toBe("in_progress");
      expect(screen.getByText(/Status transition blocked/i)).toBeInTheDocument();
    });
  });

  it("renders subtasks, bidirectional dependencies, and author-only comment edit controls on TaskDetailPage", async () => {
    mockParams = { taskId: "task-1" };
    setupMockApi();
    render(<TaskDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Verify SHA-256 fingerprint")).toBeInTheDocument();
    });
    expect(screen.getByText("Provision IdP tenant")).toBeInTheDocument();
    expect(screen.getByText("Run production smoke test")).toBeInTheDocument();

    // Only own comment (u-owner) renders Edit button; reviewer comment (u-other) does not get Edit
    expect(screen.getAllByRole("button", { name: /^Edit$/i }).length).toBe(1);
  });

  it("renders upcoming tasks, active projects, and unread notifications in MyWorkPage", async () => {
    setupMockApi();
    render(<MyWorkPage />);

    await waitFor(() => {
      expect(screen.getByText("Tasks Assigned to Me")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /upcoming/i }));
    expect(screen.getByText("Configure SAML metadata")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /my projects/i }));
    expect(screen.getByText("HLS-101 — Enterprise SSO Rollout")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /notifications/i }));
    expect(screen.getByText("Task due soon: Configure SAML metadata")).toBeInTheDocument();
  });

  it("allows launching a delivery project from a won CRM deal", async () => {
    mockParams = { dealId: "deal-1" };
    setupMockApi();
    render(<DealDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Vance Annual Deal")).toBeInTheDocument();
    });
    const launchBtn = screen.getByRole("button", {
      name: /launch delivery project/i,
    });
    fireEvent.click(launchBtn);
    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/app/projects/proj-1");
    });
  });
});
