import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import FinancePage from "@/app/app/finance/page";
import WorkspaceOverviewPage from "@/app/app/page";

vi.mock("next/navigation", () => ({
  usePathname: () => "/app",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

let mockPermissions = [
  "org.read",
  "modules.read",
  "finance.read",
  "finance.write",
  "crm.read",
  "tasks.read",
];

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    loading: false,
    user: {
      id: "u1",
      email: "owner@acme.com",
      full_name: "Owner",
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
      permissions: mockPermissions,
      enabled_modules: ["tasks", "crm", "finance"],
    },
    hasPermission: (p: string) => mockPermissions.includes(p),
    isModuleEnabled: (m: string) => ["tasks", "crm", "finance"].includes(m),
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
      if (path.endsWith("/organizations/o1")) {
        return Promise.resolve({
          id: "o1",
          name: "Acme",
          slug: "acme",
          industry: "Software",
          timezone: "UTC",
          currency: "USD",
          status: "active",
          created_at: "2026-12-15T00:00:00Z",
          updated_at: "2026-12-15T00:00:00Z",
        });
      }
      if (path.endsWith("/modules")) {
        return Promise.resolve([]);
      }
      if (path.includes("/dashboard/summary")) {
        return Promise.resolve({
          organization_id: "o1",
          date_from: null,
          date_to: null,
          tasks: {
            counts: {
              total: 3,
              todo: 1,
              in_progress: 1,
              in_review: 0,
              completed: 1,
              overdue: 1,
            },
            my_open_count: 1,
            recent_tasks: [],
          },
          erp: null,
          crm: {
            total_leads: 2,
            qualified_leads: 1,
            converted_leads: 1,
            open_deals_count: 1,
            open_pipeline_value: "5000.00",
            won_deals_count: 0,
            won_deals_value: "0.00",
            stages: [],
          },
          finance: mockPermissions.includes("finance.read")
            ? {
                total_income: "400.00",
                total_expenses: "120.00",
                net_operating_difference: "280.00",
                total_invoiced: "1000.00",
                cash_received: "400.00",
                outstanding_balance: "600.00",
                paid_invoices_count: 0,
                overdue_invoices_count: 1,
                monthly_trends: [],
              }
            : null,
          projects: null,
        });
      }
      if (path.includes("/finance/summary")) {
        return Promise.resolve({
          total_income: "400.00",
          total_expenses: "120.00",
          net_operating_difference: "280.00",
          total_invoiced: "1000.00",
          cash_received: "400.00",
          outstanding_balance: "600.00",
          paid_invoices_count: 0,
          overdue_invoices_count: 1,
          monthly_trends: [],
        });
      }
      if (
        path.includes("/finance/categories") ||
        path.includes("/finance/transactions") ||
        path.includes("/finance/invoices")
      ) {
        return Promise.resolve(
          path.includes("/finance/categories") ? [] : { items: [], total: 0 }
        );
      }
      return Promise.resolve([]);
    }),
  };
});

describe("Finance & Role-Aware Dashboard views", () => {
  it("renders Finance ledger distinguishing cash received from invoiced and outstanding", async () => {
    mockPermissions = ["org.read", "finance.read", "finance.write"];
    render(<FinancePage />);

    await waitFor(() => {
      expect(screen.getByText("1000.00")).toBeInTheDocument();
    });
    expect(screen.getByText("600.00")).toBeInTheDocument();
    expect(screen.getByText("Cash Received")).toBeInTheDocument();
    expect(screen.getByText("Total Invoiced")).toBeInTheDocument();
  });

  it("hides Finance Summary on Dashboard for restricted users lacking finance.read", async () => {
    mockPermissions = ["org.read", "crm.read", "tasks.read"];
    render(<WorkspaceOverviewPage />);

    await waitFor(() => {
      expect(screen.getByText("CRM Pipeline")).toBeInTheDocument();
    });
    expect(screen.getByText(/5000\.00/)).toBeInTheDocument();
    expect(screen.queryByText("Finance Summary")).not.toBeInTheDocument();
  });
});
