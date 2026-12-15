import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import TasksPage from "@/app/app/tasks/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/tasks",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const mockAuth = {
  loading: false,
  user: {
    id: "u1",
    email: "owner@acme.com",
    full_name: "Owner",
    is_active: true,
    created_at: "2026-12-15T00:00:00Z",
  },
  memberships: [
    {
      membership_id: "m1",
      organization_id: "o1",
      organization_name: "Acme",
      organization_slug: "acme",
      role_slug: "owner",
      role_name: "Owner",
      permissions: ["tasks.read", "tasks.write", "members.read", "notifications.read"],
      enabled_modules: ["tasks"],
    },
  ],
  activeOrgId: "o1",
  activeMembership: {
    membership_id: "m1",
    organization_id: "o1",
    organization_name: "Acme",
    organization_slug: "acme",
    role_slug: "owner",
    role_name: "Owner",
    permissions: ["tasks.read", "tasks.write", "members.read", "notifications.read"],
    enabled_modules: ["tasks"],
  },
  hasPermission: (p: string) =>
    ["tasks.read", "tasks.write", "members.read", "notifications.read"].includes(p),
  isModuleEnabled: (m: string) => m === "tasks",
  refreshMe: vi.fn(),
  applyAuthSession: vi.fn(),
  switchOrganization: vi.fn(),
  logout: vi.fn(),
};

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => mockAuth,
}));

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    apiFetch: vi.fn((path: string) => {
      if (path.includes("/tasks/labels")) return Promise.resolve([]);
      if (path.includes("/tasks?")) {
        return Promise.resolve({
          items: [
            {
              id: "t1",
              organization_id: "o1",
              title: "Prepare board deck",
              description: "",
              status: "in_progress",
              priority: "high",
              due_at: null,
              completed_at: null,
              assignee_user_id: "u1",
              assignee_name: "Owner",
              created_by_user_id: "u1",
              source_module: "tasks",
              source_entity_type: "",
              source_entity_id: null,
              recurrence_rule: null,
              is_overdue: false,
              labels: [],
              created_at: "2026-12-15T00:00:00Z",
              updated_at: "2026-12-15T00:00:00Z",
            },
          ],
          total: 1,
          limit: 100,
          offset: 0,
          summary: {
            total: 1,
            todo: 0,
            in_progress: 1,
            in_review: 0,
            completed: 0,
            overdue: 0,
          },
        });
      }
      return Promise.resolve([]);
    }),
  };
});

describe("TasksPage", () => {
  it("loads tasks from API and switches between list and kanban views", async () => {
    render(<TasksPage />);

    await waitFor(() => {
      expect(screen.getAllByText("Prepare board deck").length).toBeGreaterThan(0);
    });

    fireEvent.click(screen.getByRole("button", { name: /kanban view/i }));
    expect(
      screen.getByRole("combobox", { name: /move prepare board deck/i })
    ).toBeInTheDocument();
    expect(screen.getAllByText("In Review").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Prepare board deck").length).toBeGreaterThan(0);
  });
});
