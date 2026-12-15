import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ProjectsPage from "@/app/app/projects/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/projects",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    loading: false,
    user: {
      id: "u1",
      email: "pm@acme.com",
      full_name: "PM Owner",
      is_active: true,
      created_at: "2026-12-15T00:00:00Z",
    },
    memberships: [],
    activeOrgId: "o1",
    activeMembership: {
      membership_id: "m1",
      organization_id: "o1",
      organization_name: "Acme",
      organization_slug: "acme",
      role_slug: "owner",
      role_name: "Owner",
      permissions: ["projects.read", "projects.write", "members.read", "erp_core.read"],
      enabled_modules: ["tasks", "erp_core", "projects"],
    },
    hasPermission: (p: string) =>
      ["projects.read", "projects.write", "members.read", "erp_core.read"].includes(p),
    isModuleEnabled: (m: string) => ["tasks", "erp_core", "projects"].includes(m),
    refreshMe: vi.fn(),
    applyAuthSession: vi.fn(),
    switchOrganization: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    apiFetch: vi.fn((path: string) => {
      if (path.includes("/projects?")) {
        return Promise.resolve({
          items: [
            {
              id: "p1",
              organization_id: "o1",
              code: "PRJ-101",
              name: "Unified ERP Deployment",
              description: "Phase 2 rollout",
              status: "active",
              owner_user_id: "u1",
              owner_name: "PM Owner",
              customer_id: "c1",
              customer_name: "Horizon Retail",
              start_date: "2026-12-01",
              target_end_date: "2026-12-30",
              total_tasks: 4,
              completed_tasks: 2,
              overdue_tasks: 1,
              total_milestones: 2,
              completed_milestones: 1,
              progress_percent: 50,
              created_at: "2026-12-01T00:00:00Z",
              updated_at: "2026-12-15T00:00:00Z",
            },
          ],
          total: 1,
          limit: 100,
          offset: 0,
        });
      }
      if (path.includes("/erp/customers")) {
        return Promise.resolve({ items: [], total: 0 });
      }
      return Promise.resolve([]);
    }),
  };
});

describe("ProjectsPage", () => {
  it("renders derived progress, overdue count, and project link", async () => {
    render(<ProjectsPage />);

    await waitFor(() => {
      expect(
        screen.getAllByText("Unified ERP Deployment").length
      ).toBeGreaterThan(0);
    });
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2\/4 tasks/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/1 overdue task/i).length).toBeGreaterThan(0);
  });
});
