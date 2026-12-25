import "@testing-library/jest-dom/vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BusinessIntelligencePage from "@/app/app/bi/page";
import HelpdeskPage from "@/app/app/helpdesk/page";
import HRMSPage from "@/app/app/hrms/page";
import InventoryPage from "@/app/app/inventory/page";
import PayrollPage from "@/app/app/payroll/page";
import ProcurementPage from "@/app/app/procurement/page";
import { apiFetch } from "@/lib/api-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/bi",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

let mockPerms: string[] = [];
let mockModules: string[] = [];

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    loading: false,
    switchingOrg: false,
    user: { id: "u1", email: "qa@nbos-qa.example", full_name: "QA Owner", is_active: true, created_at: "2026-12-01T00:00:00Z" },
    memberships: [{ membership_id: "m1", organization_id: "o1", organization_name: "QA Org", organization_slug: "qa-org", role_slug: "owner", role_name: "Owner", permissions: mockPerms, enabled_modules: mockModules }],
    activeMembership: { membership_id: "m1", organization_id: "o1", organization_name: "QA Org", organization_slug: "qa-org", role_slug: "owner", role_name: "Owner", permissions: mockPerms, enabled_modules: mockModules },
    hasPermission: (p: string) => mockPerms.includes(p),
    isModuleEnabled: (m: string) => mockModules.includes(m),
    switchOrganization: vi.fn(),
    logout: vi.fn(),
  }),
}));

vi.mock("@/lib/theme-context", () => ({
  useTheme: () => ({ theme: "light", toggleTheme: vi.fn() }),
}));

vi.mock("@/lib/preferences-context", () => ({
  useUserPreferences: () => ({ prefs: { sidebarCollapsed: false }, updatePreferences: vi.fn() }),
}));

vi.mock("@/lib/api-client", () => ({
  API_BASE_URL: "http://127.0.0.1:8000",
  ApiClientError: class extends Error {},
  apiFetch: vi.fn(),
  downloadAuthenticatedFile: vi.fn(),
}));

describe("NBOS V2 Enterprise Modules UI", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockModules = ["hrms", "payroll", "inventory", "procurement", "helpdesk", "bi"];
    mockPerms = [
      "org.read",
      "modules.read",
      "notifications.read",
      "hr.employees.read",
      "hr.employees.write",
      "hr.attendance.read",
      "hr.attendance.write",
      "hr.leave.read",
      "payroll.read",
      "payroll.write",
      "payroll.approve",
      "inventory.read",
      "procurement.read",
      "procurement.write",
      "procurement.approve",
      "helpdesk.read",
      "helpdesk.internal_notes",
      "bi.read",
      "bi.export",
    ];
  });

  it("renders Payroll with honest non-statutory disclaimer banner", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.includes("/payroll/summary")) {
        return {
          active_compensations: 1,
          open_periods: 1,
          pending_approval_runs: 0,
          finalized_runs: 1,
          total_finalized_gross: "5000.00",
          total_finalized_net: "4500.00",
          total_finalized_deductions: "500.00",
          currency: "USD",
          jurisdiction_disclaimer: "No statutory tax filing compliance is claimed.",
        };
      }
      return [];
    });
    render(<PayrollPage />);
    await waitFor(() => {
      expect(screen.getByText(/Non-Statutory Generic Rule Engine/i)).toBeInTheDocument();
      expect(screen.getByText(/USD 5,000.00/)).toBeInTheDocument();
    });
  });

  it("renders HRMS employee PII redaction indicator cleanly", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.includes("/hrms/summary")) {
        return {
          total_employees: 1,
          active_employees: 1,
          probation_employees: 0,
          on_leave_employees: 0,
          departments_count: 1,
          teams_count: 0,
          pending_attendance_corrections: 0,
          pending_leave_requests: 0,
          open_job_openings: 0,
          total_candidates: 0,
          active_applications: 0,
          attendance_today_present: 1,
          attendance_note: "Manual web check-in/out only.",
          recruitment_note: "Internal ATS only.",
        };
      }
      if (path.includes("/hrms/employees")) {
        return {
          items: [
            {
              id: "e1",
              employee_code: "EMP-001",
              full_name: "Priya Rao",
              work_email: "priya@nbos-qa.example",
              job_title: "Engineer",
              department_name: "Engineering",
              team_name: null,
              manager_name: null,
              employment_type: "full_time",
              employment_status: "active",
              joining_date: "2026-01-10",
              timezone: "UTC",
              sensitive_fields_visible: false,
              personal_email: null,
              national_id_masked: null,
            },
          ],
        };
      }
      if (path.includes("/hrms/org-chart")) {
        return { departments: [], employees: [] };
      }
      return [];
    });
    render(<HRMSPage />);
    await waitFor(() => {
      expect(screen.getByText("Priya Rao")).toBeInTheDocument();
      expect(screen.getByText("Redacted")).toBeInTheDocument();
    });
  });

  it("renders BI locked Payroll notice when caller lacks payroll access", async () => {
    vi.mocked(apiFetch).mockResolvedValue({
      filters: { date_from: null, date_to: null },
      finance: { total_income: "10000.00", total_expense: "2000.00", outstanding_receivables: "1500.00", currency: "USD" },
      crm: null,
      erp_core: null,
      projects: null,
      tasks: null,
      hrms: null,
      payroll: null,
      inventory: null,
      warehouse: null,
      procurement: null,
      supply_chain: null,
      marketing: null,
      helpdesk: null,
      restricted_or_disabled_sections: ["payroll"],
      data_integrity_note: "Live DB records only.",
    });
    render(<BusinessIntelligencePage />);
    await waitFor(() => {
      expect(screen.getByText(/requires payroll\.read/i)).toBeInTheDocument();
    });
  });

  it("guards Inventory when module is disabled", () => {
    mockModules = ["bi"];
    render(<InventoryPage />);
    expect(screen.getByText(/module is not enabled/i)).toBeInTheDocument();
  });

  it("renders Helpdesk internal-channel disclaimer and queue", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.includes("/helpdesk/summary")) {
        return {
          total_tickets: 1,
          open_tickets: 1,
          in_progress_tickets: 0,
          waiting_tickets: 0,
          resolved_tickets: 0,
          closed_tickets: 0,
          escalated_tickets: 0,
          avg_resolution_hours: null,
          integration_disclaimer: "No external email or WhatsApp ticket sync is connected.",
        };
      }
      return [
        {
          id: "t1",
          ticket_number: "TKT-001",
          subject: "Billing question",
          category: "billing",
          priority: "high",
          status: "open",
          customer_name: "Acme",
          company_name: null,
          is_escalated: false,
          created_at: "2026-12-20T00:00:00Z",
        },
      ];
    });
    render(<HelpdeskPage />);
    await waitFor(() => {
      expect(screen.getByText("Billing question")).toBeInTheDocument();
      expect(screen.getByText(/No external email or WhatsApp/i)).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /SLA & Escalations/i })).toBeInTheDocument();
    });
  });

  it("renders V2.1 Payroll Components/Adjustments tabs and Procurement RFQ/Docs controls", async () => {
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.includes("/payroll/summary")) {
        return {
          active_compensations: 0,
          open_periods: 0,
          pending_approval_runs: 0,
          finalized_runs: 0,
          total_finalized_gross: "0.00",
          total_finalized_net: "0.00",
          total_finalized_deductions: "0.00",
          currency: "USD",
          jurisdiction_disclaimer: "Non-statutory.",
        };
      }
      if (path.includes("/procurement/suppliers")) {
        return [
          {
            vendor_id: "v1",
            vendor_code: "V-01",
            vendor_name: "Apex Vendors",
            category: "Hardware",
            supplier_tier: "preferred",
            lead_time_days: 7,
            total_purchase_orders: 0,
            received_purchase_orders: 0,
            delayed_purchase_orders: 0,
            total_spend: "0.00",
            return_count: 0,
          },
        ];
      }
      return [];
    });
    const { unmount } = render(<PayrollPage />);
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /Components/i })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: /Adjustments/i })).toBeInTheDocument();
    });
    unmount();

    render(<ProcurementPage />);
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: /RFQs & Quotes/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Docs/i })).toBeInTheDocument();
    });
  });

  it("enforces hr.documents.read / hr.documents.write UI permissions on HRMS docs", async () => {
    mockPerms = ["org.read", "modules.read", "hr.employees.read"];
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.includes("/hrms/summary")) {
        return {
          total_employees: 1,
          active_employees: 1,
          probation_employees: 0,
          on_leave_employees: 0,
          departments_count: 1,
          teams_count: 0,
          pending_attendance_corrections: 0,
          pending_leave_requests: 0,
          open_job_openings: 0,
          total_candidates: 0,
          active_applications: 0,
          attendance_today_present: 0,
          attendance_note: "Manual web only.",
          recruitment_note: "Internal only.",
        };
      }
      if (path.includes("/hrms/employees")) {
        return {
          items: [
            {
              id: "e1",
              employee_code: "EMP-1",
              full_name: "Ada Lovelace",
              work_email: "ada@example.com",
              job_title: "Engineer",
              department_name: "Eng",
              team_name: null,
              manager_name: null,
              employment_type: "full_time",
              employment_status: "active",
              joining_date: "2026-01-01",
              timezone: "UTC",
              sensitive_fields_visible: false,
              personal_email: null,
              national_id_masked: null,
            },
          ],
        };
      }
      if (path.includes("/hrms/org-chart")) {
        return { departments: [], employees: [] };
      }
      return [];
    });
    render(<HRMSPage />);
    await waitFor(() => {
      expect(screen.getByText("Ada Lovelace")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Docs$/i })).not.toBeInTheDocument();
    });
  });

  it("renders exact backend BI finance and CRM field names without zeroing them out", async () => {
    mockModules = ["bi", "finance", "crm"];
    mockPerms = ["org.read", "modules.read", "bi.read", "finance.read", "crm.read"];
    vi.mocked(apiFetch).mockImplementation(async (path: string) => {
      if (path.includes("/bi/overview")) {
        return {
          filters: { date_from: null, date_to: null, department_id: null },
          finance: {
            total_income: "7000.00",
            total_expenses: "13493.40",
            outstanding_balance: "4950.00",
          },
          crm: {
            total_leads: 2,
            open_deals_count: 1,
            open_pipeline_value: "12500.00",
            won_deals_value: "8200.00",
          },
          erp_core: null,
          projects: null,
          tasks: null,
          hrms: null,
          payroll: null,
          inventory: null,
          warehouse: null,
          procurement: null,
          supply_chain: null,
          marketing: null,
          helpdesk: null,
          restricted_or_disabled_sections: [],
          data_integrity_note: "Live DB.",
        };
      }
      return [];
    });

    render(<BusinessIntelligencePage />);
    await waitFor(() => {
      expect(screen.getByText(/13,493\.40/)).toBeInTheDocument();
      expect(screen.getByText(/4,950\.00/)).toBeInTheDocument();
      expect(screen.getByText(/12,500\.00/)).toBeInTheDocument();
      expect(screen.getByText(/8,200\.00/)).toBeInTheDocument();
    });
  });
});
