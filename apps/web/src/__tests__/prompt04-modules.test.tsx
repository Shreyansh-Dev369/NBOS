import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CRMPage from "@/app/app/crm/page";
import ERPPage from "@/app/app/erp/page";
import CustomerDetailPage from "@/app/app/erp/customers/[customerId]/page";
import FinancePage from "@/app/app/finance/page";
import InvoiceDetailPage from "@/app/app/finance/invoices/[invoiceId]/page";

const pushMock = vi.fn();
let mockParams: Record<string, string> = {};

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/finance",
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
      id: "u1",
      email: "owner@acme.com",
      full_name: "Owner User",
      is_active: true,
      created_at: "2026-12-15T00:00:00Z",
    },
    memberships: [],
    activeOrgId: "org-1",
    activeMembership: {
      membership_id: "m1",
      organization_id: "org-1",
      organization_name: "Acme Corp",
      organization_slug: "acme",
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

function setupDefaultApiResponses(overrides?: { failCrmAnalytics?: boolean }) {
  apiFetchMock.mockImplementation((path: string, init?: RequestInit) => {
    if (path.endsWith("/organizations/org-1")) {
      return Promise.resolve({
        id: "org-1",
        name: "Acme Corp",
        slug: "acme",
        industry: "Software",
        timezone: "UTC",
        currency: "USD",
        status: "active",
        created_at: "2026-12-15T00:00:00Z",
        updated_at: "2026-12-15T00:00:00Z",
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
            id: "st-qual",
            pipeline_id: "pipe-1",
            code: "qualification",
            name: "Qualification",
            sort_order: 1,
            is_won: false,
            is_lost: false,
          },
          {
            id: "st-won",
            pipeline_id: "pipe-1",
            code: "won",
            name: "Won",
            sort_order: 5,
            is_won: true,
            is_lost: false,
          },
        ],
      });
    }
    if (path.includes("/crm/analytics")) {
      if (overrides?.failCrmAnalytics) {
        return Promise.reject(new Error("CRM service unavailable"));
      }
      return Promise.resolve({
        total_leads: 12,
        new_leads: 4,
        qualified_leads: 5,
        converted_leads: 3,
        conversion_rate_percent: "25.00",
        open_deals_count: 2,
        open_pipeline_value: "18500.00",
        won_deals_count: 1,
        lost_deals_count: 0,
        won_deals_value: "9500.00",
        upcoming_followups_count: 2,
        overdue_followups_count: 1,
        stages: [
          {
            stage_id: "st-qual",
            stage_name: "Qualification",
            deal_count: 2,
            total_value: "18500.00",
          },
        ],
      });
    }
    if (path.includes("/crm/activities")) {
      return Promise.resolve({
        recent_interactions: [],
        upcoming_followups: [],
        overdue_followups: [],
      });
    }
    if (path.includes("/crm/deals")) {
      return Promise.resolve({
        items: [
          {
            id: "deal-1",
            organization_id: "org-1",
            title: "Acme Expansion",
            pipeline_id: "pipe-1",
            stage_id: "st-qual",
            stage_code: "qualification",
            stage_name: "Qualification",
            company_id: null,
            company_name: "Globex",
            contact_id: null,
            contact_name: null,
            erp_customer_id: "cust-1",
            owner_user_id: "u1",
            owner_name: "Owner User",
            value_amount: "18500.00",
            currency: "USD",
            probability: 20,
            expected_close_date: null,
            status: "open",
            lost_reason: "",
            closed_at: null,
            notes: "",
            created_at: "2026-12-16T00:00:00Z",
            updated_at: "2026-12-16T00:00:00Z",
          },
        ],
        total: 1,
        limit: 20,
        offset: 0,
      });
    }
    if (path.includes("/crm/leads") || path.includes("/crm/contacts") || path.includes("/crm/companies")) {
      return Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 });
    }
    if (path.includes("/erp/summary")) {
      return Promise.resolve({
        products_count: 1,
        customers_count: 1,
        vendors_count: 0,
        sales_count: 1,
        sales_total: "2500.00",
        purchases_count: 0,
        purchases_total: "0.00",
        active_products_count: 1,
        active_customers_count: 1,
        unbilled_sales_count: 0,
        draft_sales_count: 0,
      });
    }
    if (path.includes("/erp/products")) {
      return Promise.resolve({
        items: [
          {
            id: "prod-1",
            organization_id: "org-1",
            sku: "SKU-001",
            name: "Control Unit",
            item_type: "product",
            category: "Hardware",
            unit: "unit",
            description: "",
            unit_price: "500.00",
            cost_price: mockPermissions.includes("finance.read") || mockPermissions.includes("erp_core.write") ? "280.00" : null,
            currency: "USD",
            track_inventory: true,
            stock_quantity: "14.000",
            is_active: true,
            created_at: "2026-12-16T00:00:00Z",
            updated_at: "2026-12-16T00:00:00Z",
          },
        ],
        total: 1,
        limit: 20,
        offset: 0,
      });
    }
    if (path.includes("/erp/customers/cust-1")) {
      return Promise.resolve({
        id: "cust-1",
        organization_id: "org-1",
        customer_code: "CUST-0001",
        name: "Globex Industries",
        email: "ap@globex.io",
        phone: "+1 555 1234",
        company_name: "Globex Industries LLC",
        billing_address: "100 Harbor Way",
        tax_id: "TX-991",
        status: "active",
        notes: "",
        created_at: "2026-12-16T00:00:00Z",
        updated_at: "2026-12-16T00:00:00Z",
        sales: [
          {
            id: "sale-1",
            organization_id: "org-1",
            reference_number: "SO-0001",
            customer_id: "cust-1",
            customer_name: "Globex Industries",
            product_id: "prod-1",
            product_name: "Control Unit",
            department_id: null,
            quantity: "5.000",
            unit_price: "500.00",
            total_amount: "2500.00",
            sale_date: "2026-12-16",
            status: "confirmed",
            financial_status: "invoiced",
            notes: "",
            created_at: "2026-12-16T00:00:00Z",
          },
        ],
        total_sales_amount: "2500.00",
        invoices: [
          {
            id: "inv-1",
            invoice_number: "INV-0001",
            issue_date: "2026-12-16",
            due_date: "2027-01-15",
            currency: "USD",
            status: "issued",
            total_amount: "2500.00",
            amount_paid: "0.00",
            balance_due: "2500.00",
          },
        ],
        payments: [],
        total_invoiced: "2500.00",
        total_paid: "0.00",
        outstanding_balance: "2500.00",
        crm_contacts: [],
        crm_deals: [],
        crm_interactions: [],
      });
    }
    if (path.includes("/erp/customers") || path.includes("/erp/vendors") || path.includes("/erp/sales") || path.includes("/erp/purchases")) {
      return Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 });
    }
    if (path.includes("/erp/departments") || path.includes("/finance/categories")) {
      return Promise.resolve([]);
    }
    if (path.includes("/finance/invoices/inv-issued/payments") && init?.method === "POST") {
      return Promise.resolve({
        id: "pay-1",
        invoice_id: "inv-issued",
        amount: "250.00",
        payment_date: "2026-12-17",
        method: "bank_transfer",
        reference: "WIRE-1",
        notes: "",
        created_at: "2026-12-17T00:00:00Z",
      });
    }
    if (path.includes("/finance/invoices/inv-issued")) {
      return Promise.resolve({
        id: "inv-issued",
        organization_id: "org-1",
        invoice_number: "INV-0010",
        customer_id: "cust-1",
        customer_name: "Globex Industries",
        erp_sale_id: null,
        issue_date: "2026-12-16",
        due_date: "2027-01-15",
        currency: "USD",
        status: "issued",
        payment_terms: "Net 30",
        is_overdue: false,
        subtotal_amount: "1000.00",
        discount_amount: "0.00",
        tax_amount: "0.00",
        total_amount: "1000.00",
        amount_paid: "0.00",
        balance_due: "1000.00",
        notes: "",
        sent_at: "2026-12-16T10:00:00Z",
        void_reason: "",
        voided_at: null,
        created_at: "2026-12-16T09:00:00Z",
        items: [
          {
            id: "li-1",
            product_id: null,
            description: "Platform Subscription",
            quantity: "1.000",
            unit_price: "1000.00",
            tax_rate_percent: "0.00",
            line_subtotal: "1000.00",
            line_tax: "0.00",
            line_total: "1000.00",
          },
        ],
        payments: [],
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
        paid_invoices_count: 1,
        overdue_invoices_count: 1,
        draft_invoices_count: 2,
        issued_invoices_count: 1,
        partially_paid_invoices_count: 1,
        void_invoices_count: 0,
        monthly_trends: [],
      });
    }
    if (path.includes("/finance/reports/receivables")) {
      return Promise.resolve({
        as_of_date: "2026-12-17",
        total_invoiced: "1000.00",
        cash_received: "400.00",
        outstanding_receivables: "600.00",
        overdue_receivables: "300.00",
        overdue_invoices_count: 1,
        status_counts: { issued: 1 },
        aging_buckets: [
          { bucket: "Current", invoices_count: 1, total_balance: "300.00" },
          { bucket: "1-30 Days Overdue", invoices_count: 1, total_balance: "300.00" },
        ],
        overdue_invoices: [],
        customer_balances: [
          {
            customer_id: "cust-1",
            customer_name: "Globex Industries",
            customer_code: "CUST-0001",
            open_invoices_count: 2,
            overdue_invoices_count: 1,
            total_invoiced: "1000.00",
            amount_paid: "400.00",
            outstanding_balance: "600.00",
          },
        ],
      });
    }
    if (path.includes("/finance/invoices") || path.includes("/finance/transactions") || path.includes("/finance/payments")) {
      return Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 });
    }
    return Promise.resolve([]);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockParams = {};
  mockPermissions = [
    "org.read",
    "crm.read",
    "crm.write",
    "erp_core.read",
    "erp_core.write",
    "finance.read",
    "finance.write",
    "finance.approve",
  ];
  mockEnabledModules = ["crm", "erp_core", "finance", "tasks"];
  setupDefaultApiResponses();
});

describe("Prompt 04 CRM, ERP Core & Finance Frontend Modules", () => {
  it("renders CRM overview conversion rate, switches to Kanban pipeline, and enforces permission hiding", async () => {
    mockPermissions = ["org.read", "crm.read"];
    render(<CRMPage />);

    await waitFor(() => {
      expect(screen.getByText("25.00%")).toBeInTheDocument();
    });
    expect(screen.queryByRole("button", { name: /new lead/i })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /pipeline/i }));
    await waitFor(() => {
      expect(screen.getByText("Acme Expansion")).toBeInTheDocument();
    });
  });

  it("displays CRM error state when analytics request fails", async () => {
    setupDefaultApiResponses({ failCrmAnalytics: true });
    render(<CRMPage />);

    await waitFor(() => {
      expect(screen.getByText("Unable to load CRM workspace")).toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("hides ERP product cost_price for users without erp_core.write or finance.read", async () => {
    mockPermissions = ["org.read", "erp_core.read"];
    render(<ERPPage />);

    await waitFor(() => {
      expect(screen.getByText("Canonical Customers")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /products/i }));
    await waitFor(() => {
      expect(screen.getAllByText("Control Unit")[0]).toBeInTheDocument();
    });
    expect(screen.queryByText("Cost Price")).not.toBeInTheDocument();
    expect(screen.queryByText(/280\.00/)).not.toBeInTheDocument();
  });

  it("gates Customer 360 financial panels cleanly when finance.read is absent", async () => {
    mockParams = { customerId: "cust-1" };
    mockPermissions = ["org.read", "erp_core.read"];
    render(<CustomerDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Globex Industries")).toBeInTheDocument();
    });
    expect(screen.getByText("SO-0001")).toBeInTheDocument();
    expect(screen.queryByText("Finance Invoices")).not.toBeInTheDocument();
    expect(screen.queryByText("Outstanding AR")).not.toBeInTheDocument();
  });

  it("renders Finance AR Reports tab and submits idempotency_key on Invoice payment", async () => {
    render(<FinancePage />);

    await waitFor(() => {
      expect(screen.getByText("Total Invoiced")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /ar reports/i }));
    await waitFor(() => {
      expect(screen.getByText("1-30 Days Overdue")).toBeInTheDocument();
    });
    expect(screen.getByText("Globex Industries")).toBeInTheDocument();

    mockParams = { invoiceId: "inv-issued" };
    render(<InvoiceDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Finalized")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/payment amount/i), {
      target: { value: "250.00" },
    });
    fireEvent.click(screen.getByRole("button", { name: /record payment/i }));

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/v1/organizations/org-1/finance/invoices/inv-issued/payments",
        expect.objectContaining({
          method: "POST",
        })
      );
    });
    const postCall = apiFetchMock.mock.calls.find(
      (c) =>
        typeof c[0] === "string" &&
        c[0].includes("/finance/invoices/inv-issued/payments")
    );
    const parsedBody = JSON.parse(String(postCall?.[1]?.body ?? "{}"));
    expect(parsedBody.amount).toBe("250.00");
    expect(parsedBody.idempotency_key).toMatch(/^pay-/);
  });

  it("renders module disabled state cleanly when Finance module is off", () => {
    mockEnabledModules = ["crm", "tasks"];
    render(<FinancePage />);
    expect(screen.getByText("Finance module is not enabled")).toBeInTheDocument();
  });
});
