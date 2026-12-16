import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import NotificationsInboxPage from "@/app/app/notifications/page";
import SettingsPage from "@/app/app/settings/page";
import { AreaTrendChart } from "@/components/ui/trend-chart";

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/settings",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const patchSpy = vi.fn().mockResolvedValue({
  id: "o1",
  name: "Acme Updated",
  slug: "acme",
  industry: "Manufacturing",
  timezone: "UTC",
  currency: "USD",
  status: "active",
  created_at: "2026-12-15T00:00:00Z",
  updated_at: "2026-12-16T00:00:00Z",
});

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    loading: false,
    user: {
      id: "u1",
      email: "owner@acme.com",
      full_name: "Owner User",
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
        permissions: [
          "org.read",
          "org.update",
          "modules.read",
          "notifications.read",
        ],
        enabled_modules: ["tasks", "crm"],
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
      permissions: [
        "org.read",
        "org.update",
        "modules.read",
        "notifications.read",
      ],
      enabled_modules: ["tasks", "crm"],
    },
    hasPermission: (p: string) =>
      ["org.read", "org.update", "modules.read", "notifications.read"].includes(p),
    isModuleEnabled: (m: string) => ["tasks", "crm"].includes(m),
    refreshMe: vi.fn().mockResolvedValue(undefined),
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
    apiFetch: vi.fn((path: string, init?: RequestInit) => {
      if (path.endsWith("/organizations/o1") && init?.method === "PATCH") {
        return patchSpy(path, init);
      }
      if (path.endsWith("/organizations/o1")) {
        return Promise.resolve({
          id: "o1",
          name: "Acme",
          slug: "acme",
          industry: "Technology",
          timezone: "UTC",
          currency: "USD",
          status: "active",
          created_at: "2026-12-15T00:00:00Z",
          updated_at: "2026-12-15T00:00:00Z",
        });
      }
      if (path.endsWith("/notifications")) {
        return Promise.resolve([
          {
            id: "n1",
            organization_id: "o1",
            category: "workspace",
            title: "Workspace initialized",
            body: "Configure modules and invite your team.",
            action_url: "/app/modules",
            read_at: null,
            created_at: "2026-12-15T00:00:00Z",
          },
        ]);
      }
      return Promise.resolve([]);
    }),
  };
});

describe("Redesigned NBOS Marketing & New Workspace Views", () => {
  it("renders marketing homepage sections and interactive module showcase", () => {
    render(<HomePage />);

    expect(
      screen.getByRole("heading", {
        name: /your entire business, operating as one\./i,
      })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", {
        name: /one platform\. every business\. its own operating system\./i,
      })
    ).toBeInTheDocument();

    // Switch module showcase tab to Finance
    fireEvent.click(screen.getByRole("tab", { name: "Finance" }));
    expect(
      screen.getByText(/INV-0001 · Multi-line Customer Invoice/i)
    ).toBeInTheDocument();

    // Switch onboarding journey step
    fireEvent.click(screen.getByRole("button", { name: /03 Invite your team\./i }));
    expect(screen.getByText(/STEP 03 OF 05/i)).toBeInTheDocument();
  });

  it("renders AreaTrendChart empty state and interactive data points", () => {
    const { rerender } = render(
      <AreaTrendChart points={[]} emptyLabel="No ledger entries yet." />
    );
    expect(screen.getByText("No ledger entries yet.")).toBeInTheDocument();

    rerender(
      <AreaTrendChart
        primaryLabel="Income"
        points={[
          { label: "2026-11", value: 1200, displayValue: "USD 1200.00" },
          { label: "2026-12", value: 2400, displayValue: "USD 2400.00" },
        ]}
      />
    );
    expect(screen.getByRole("img", { name: /income trend chart/i })).toBeInTheDocument();
    fireEvent.focus(screen.getByRole("button", { name: /2026-11: USD 1200\.00/i }));
    expect(screen.getByText(/Income: USD 1200\.00/i)).toBeInTheDocument();
  });

  it("renders SettingsPage and submits organization profile updates", async () => {
    render(<SettingsPage />);

    await waitFor(() => {
      expect(screen.getByLabelText(/organization name/i)).toHaveValue("Acme");
    });

    fireEvent.change(screen.getByLabelText(/organization name/i), {
      target: { value: "Acme Updated" },
    });
    fireEvent.click(screen.getByRole("button", { name: /save changes/i }));

    await waitFor(() => {
      expect(patchSpy).toHaveBeenCalled();
    });
    expect(screen.getByText("Organization settings updated.")).toBeInTheDocument();
  });

  it("renders NotificationsInboxPage with unread filter", async () => {
    render(<NotificationsInboxPage />);

    await waitFor(() => {
      expect(screen.getByText("Workspace initialized")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("tab", { name: /unread/i }));
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /unread/i })).toHaveAttribute(
        "aria-selected",
        "true"
      );
    });
    expect(screen.getByText("Workspace initialized")).toBeInTheDocument();
  });
});
