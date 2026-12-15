import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppShell } from "@/components/shell/app-shell";
import { apiFetch } from "@/lib/api-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/app",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/api-client", () => ({
  apiFetch: vi.fn().mockResolvedValue([]),
  ApiClientError: class extends Error {},
}));

const mockAuthState = {
  loading: false,
  user: {
    id: "u1",
    email: "employee@acme.com",
    full_name: "Employee User",
    is_active: true,
    created_at: "2026-12-15T00:00:00Z",
  },
  memberships: [
    {
      membership_id: "m1",
      organization_id: "o1",
      organization_name: "Acme Operations",
      organization_slug: "acme-ops",
      role_slug: "employee",
      role_name: "Employee",
      permissions: ["org.read", "tasks.read", "crm.read", "notifications.read"],
      enabled_modules: ["tasks", "crm"],
    },
  ],
  activeOrgId: "o1",
  activeMembership: {
    membership_id: "m1",
    organization_id: "o1",
    organization_name: "Acme Operations",
    organization_slug: "acme-ops",
    role_slug: "employee",
    role_name: "Employee",
    permissions: ["org.read", "tasks.read", "crm.read", "notifications.read"],
    enabled_modules: ["tasks", "crm"],
  },
  hasPermission: (code: string) =>
    ["org.read", "tasks.read", "crm.read", "notifications.read"].includes(code),
  isModuleEnabled: (code: string) => ["tasks", "crm"].includes(code),
  refreshMe: vi.fn(),
  applyAuthSession: vi.fn(),
  switchOrganization: vi.fn(),
  logout: vi.fn(),
};

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => mockAuthState,
}));

describe("AppShell navigation & RBAC filtering", () => {
  it("renders only enabled modules and hides unauthorized governance routes", async () => {
    render(
      <AppShell title="Workspace Overview">
        <div>Main Content</div>
      </AppShell>
    );

    await waitFor(() => expect(apiFetch).toHaveBeenCalled());

    expect(screen.getByRole("link", { name: "Tasks" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "CRM" })).toBeInTheDocument();

    expect(screen.queryByRole("link", { name: "Finance" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Projects" })).not.toBeInTheDocument();

    expect(screen.queryByRole("link", { name: "Audit Trail" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Roles & RBAC" })).not.toBeInTheDocument();
  });
});
