import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AIAgentsPage from "@/app/app/ai/agents/page";
import AIWorkflowsPage from "@/app/app/ai/workflows/page";
import IntegrationsAndAIPage from "@/app/app/integrations/page";
import AIUsagePage from "@/app/app/ai/usage/page";
import AIKnowledgePage from "@/app/app/ai/knowledge/page";
import { ToastProvider } from "@/components/ui/toast";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/ai/agents",
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
  useParams: () => ({}),
}));

let mockPermissions: string[] = [];
let mockEnabledModules: string[] = [];

vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({
    loading: false,
    switchingOrg: false,
    user: {
      id: "u-owner",
      email: "owner@nbos.io",
      full_name: "Owner User",
      is_active: true,
      created_at: "2026-12-15T00:00:00Z",
    },
    memberships: [],
    activeOrgId: "org-1",
    activeMembership: {
      membership_id: "m1",
      organization_id: "org-1",
      organization_name: "Helios Operations",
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

function renderWithToast(ui: React.ReactElement) {
  return render(<ToastProvider>{ui}</ToastProvider>);
}

beforeEach(() => {
  vi.clearAllMocks();
  mockPermissions = [
    "org.read",
    "ai.use",
    "ai.approve",
    "ai.manage",
    "ai.usage.read",
    "ai.knowledge.write",
    "ai.workflows.read",
    "ai.workflows.manage",
    "integrations.read",
    "integrations.manage",
    "projects.read",
    "finance.read",
    "crm.read",
  ];
  mockEnabledModules = ["ai_assistant", "projects", "tasks", "crm", "finance"];
});

describe("Prompt 06 AI Intelligence Workspace", () => {
  it("renders specialist agents, tool registry, and executes an agent run", async () => {
    apiFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.endsWith("/ai/status")) {
        return Promise.resolve({
          configured: true,
          llm_provider: "openai",
          llm_model: "gpt-4o-mini",
          embedding_configured: true,
          embedding_provider: "openai",
          embedding_model: "text-embedding-3-small",
          message: "Provider configured.",
        });
      }
      if (path.endsWith("/ai/agents")) {
        return Promise.resolve([
          {
            agent_code: "business_intelligence",
            name: "Business Intelligence Agent",
            description: "Summarizes authorized operational performance.",
            mode: "read_only",
            allowed_tools: ["get_dashboard_summary"],
            required_modules: [],
            required_permission: "ai.use",
            max_steps: 1,
            timeout_seconds: 30,
            supports_write_proposals: false,
            caller_authorized: true,
          },
          {
            agent_code: "project_operations",
            name: "Project Operations Agent",
            description: "Monitors projects & tasks and stages approved updates.",
            mode: "staged_write",
            allowed_tools: ["create_project", "update_task"],
            required_modules: ["projects"],
            required_permission: "projects.read",
            max_steps: 1,
            timeout_seconds: 30,
            supports_write_proposals: true,
            caller_authorized: true,
          },
        ]);
      }
      if (path.endsWith("/ai/tools")) {
        return Promise.resolve([
          {
            tool_id: "get_dashboard_summary",
            name: "Get Dashboard Summary",
            description: "Reads verified module metrics.",
            risk_level: "read_only",
            required_modules: [],
            required_permission: "ai.use",
            requires_approval: false,
            idempotent: true,
            input_schema: { type: "object", properties: {} },
            allowed_for_caller: true,
          },
          {
            tool_id: "create_project",
            name: "Create Project",
            description: "Stages a new project proposal.",
            risk_level: "low_risk_write",
            required_modules: ["projects"],
            required_permission: "projects.write",
            requires_approval: true,
            idempotent: false,
            input_schema: { type: "object", required: ["name"] },
            allowed_for_caller: false,
          },
        ]);
      }
      if (path.endsWith("/ai/models")) {
        return Promise.resolve([
          {
            config_id: null,
            provider: "openai",
            model_id: "gpt-4o-mini",
            capability: "chat",
            display_name: "GPT-4o Mini",
            context_window: 128000,
            supports_streaming: true,
            supports_tools: true,
            embedding_dim: null,
            input_cost_per_1m: "0.15",
            output_cost_per_1m: "0.60",
            cost_known: true,
            is_enabled: true,
            is_default: true,
            configured_in_env: true,
            notes: "",
          },
        ]);
      }
      if (path.endsWith("/ai/collections")) return Promise.resolve([]);
      if (path.endsWith("/ai/agent-runs")) return Promise.resolve([]);
      if (
        path.endsWith("/ai/agents/business_intelligence/run") &&
        init?.method === "POST"
      ) {
        return Promise.resolve({
          id: "run-1",
          organization_id: "org-1",
          actor_user_id: "u-owner",
          agent_code: "business_intelligence",
          goal: "Review KPIs",
          status: "completed",
          summary: "All active operations remain within SLA.",
          steps_json: [{ step: 1, phase: "gateway_response" }],
          citations_json: [],
          proposed_actions: [],
          tool_calls_count: 1,
          provider: "openai",
          model: "gpt-4o-mini",
          input_tokens: 100,
          output_tokens: 40,
          total_tokens: 140,
          latency_ms: 85,
          error_message: "",
          created_at: "2026-12-18T10:00:00Z",
          completed_at: "2026-12-18T10:00:01Z",
        });
      }
      return Promise.resolve([]);
    });

    renderWithToast(<AIAgentsPage />);

    await waitFor(() => {
      expect(screen.getByText("Business Intelligence Agent")).toBeInTheDocument();
      expect(screen.getByText("Project Operations Agent")).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Goal \/ Question/i), {
      target: { value: "Review KPIs" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Run Business Intelligence Agent/i })
    );

    await waitFor(() => {
      expect(
        screen.getByText("All active operations remain within SLA.")
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("tab", { name: /Internal Tool Registry/i }));
    await waitFor(() => {
      expect(screen.getAllByText("get_dashboard_summary").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("create_project").length).toBeGreaterThanOrEqual(1);
    });
  });

  it("enforces RBAC on workflows and supports AI drafting, creation, and test execution", async () => {
    mockPermissions = ["org.read", "ai.use"];
    renderWithToast(<AIWorkflowsPage />);
    await waitFor(() => {
      expect(screen.getByText(/ai\.workflows\.read/i)).toBeInTheDocument();
    });

    mockPermissions = [
      "org.read",
      "ai.use",
      "ai.workflows.read",
      "ai.workflows.manage",
    ];
    let createdWorkflows: unknown[] = [];
    apiFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.endsWith("/ai/workflows") && (!init || init.method !== "POST")) {
        return Promise.resolve(createdWorkflows);
      }
      if (path.endsWith("/ai/workflows/runs")) {
        return Promise.resolve([
          {
            id: "wrun-failed",
            organization_id: "org-1",
            workflow_id: "wf-1",
            workflow_name: "Lead Follow-up",
            event_type: "lead.created",
            event_id: "ev-1",
            trigger_payload_json: { name: "Acme" },
            status: "failed",
            attempt_count: 1,
            action_results_json: [],
            error_message: "Transient timeout",
            started_at: "2026-12-18T10:00:00Z",
            completed_at: "2026-12-18T10:00:01Z",
          },
        ]);
      }
      if (path.endsWith("/ai/workflows/suggest") && init?.method === "POST") {
        return Promise.resolve({
          used_llm: false,
          provider_status: "unconfigured",
          explanation: "Deterministic template created for lead.created.",
          draft: {
            name: "Lead Qualification Rule",
            description: "Creates task on lead creation",
            trigger_event: "lead.created",
            conditions: [],
            actions: [
              {
                action_type: "create_task",
                config: { title: "Call {{name}}", priority: "high" },
              },
            ],
            is_enabled: true,
            retry_limit: 2,
          },
        });
      }
      if (path.endsWith("/ai/workflows") && init?.method === "POST") {
        const created = {
          id: "wf-new",
          organization_id: "org-1",
          name: "Lead Qualification Rule",
          description: "Creates task on lead creation",
          trigger_event: "lead.created",
          conditions_json: [],
          actions_json: [{ action_type: "create_task", config: {} }],
          is_enabled: true,
          retry_limit: 2,
          created_at: "2026-12-18T10:00:00Z",
          updated_at: "2026-12-18T10:00:00Z",
        };
        createdWorkflows = [created];
        return Promise.resolve(created);
      }
      if (path.endsWith("/ai/workflows/runs/wrun-failed/retry")) {
        return Promise.resolve({
          id: "wrun-failed",
          organization_id: "org-1",
          workflow_id: "wf-1",
          workflow_name: "Lead Follow-up",
          event_type: "lead.created",
          event_id: "ev-1",
          trigger_payload_json: {},
          status: "succeeded",
          attempt_count: 2,
          action_results_json: [],
          error_message: "",
          started_at: "2026-12-18T10:00:00Z",
          completed_at: "2026-12-18T10:01:00Z",
        });
      }
      return Promise.resolve([]);
    });

    renderWithToast(<AIWorkflowsPage />);
    await waitFor(() => {
      expect(screen.getByLabelText(/Automation goal/i)).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText(/Automation goal/i), {
      target: { value: "When a lead arrives, create a follow up task" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Draft structured rule/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Workflow Name/i)).toHaveValue(
        "Lead Qualification Rule"
      );
    });
    fireEvent.click(screen.getByRole("button", { name: /Save workflow/i }));

    await waitFor(() => {
      expect(screen.getAllByText("Lead Qualification Rule").length).toBeGreaterThanOrEqual(1);
    });

    fireEvent.click(screen.getByRole("tab", { name: /Execution History/i }));
    await waitFor(() => {
      expect(screen.getAllByText("Transient timeout").length).toBeGreaterThanOrEqual(1);
    });
    const retryBtns = screen.getAllByRole("button", { name: /Retry/i });
    expect(retryBtns.length).toBeGreaterThanOrEqual(1);
    fireEvent.click(retryBtns[0]!);
    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/v1/organizations/org-1/ai/workflows/runs/wrun-failed/retry",
        expect.objectContaining({ method: "POST" })
      );
    });
  });

  it("renders MCP console lifecycle, tool allowlisting, and model registry controls", async () => {
    const mcpServers = [
      {
        id: "srv-1",
        organization_id: "org-1",
        name: "Local Ops MCP",
        slug: "local-ops",
        transport: "stdio",
        endpoint_url: "",
        stdio_command: "python",
        stdio_args_json: ["-m", "server"],
        auth_type: "none",
        auth_header_name: "Authorization",
        has_auth_secret: false,
        allow_private_network: true,
        status: "connected",
        is_enabled: true,
        server_capabilities_json: {},
        last_connected_at: "2026-12-18T10:00:00Z",
        last_error: "",
        tools: [
          {
            id: "t-1",
            server_id: "srv-1",
            tool_name: "ping_erp",
            description: "Checks ERP status",
            input_schema_json: { type: "object" },
            required_permission: "integrations.read",
            risk_level: "read_only",
            is_enabled: false,
            last_seen_at: "2026-12-18T10:00:00Z",
          },
        ],
        created_at: "2026-12-18T10:00:00Z",
        updated_at: "2026-12-18T10:00:00Z",
      },
    ];
    apiFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.endsWith("/integrations")) return Promise.resolve([]);
      if (path.endsWith("/integrations/mcp")) return Promise.resolve(mcpServers);
      if (path.endsWith("/integrations/mcp/srv-1/tools/t-1") && init?.method === "PATCH") {
        const srv0 = mcpServers[0];
        const tool0 = srv0?.tools[0];
        if (tool0) tool0.is_enabled = true;
        return Promise.resolve(tool0);
      }
      if (path.endsWith("/ai/status")) {
        return Promise.resolve({
          configured: false,
          llm_provider: "none",
          llm_model: "none",
          embedding_configured: false,
          embedding_provider: "none",
          embedding_model: "none",
          message: "No API key configured.",
        });
      }
      if (path.endsWith("/ai/usage?days=30")) {
        return Promise.resolve({
          days: 30,
          total_requests: 4,
          successful_requests: 4,
          failed_requests: 0,
          failure_rate_percent: 0,
          total_input_tokens: 400,
          total_output_tokens: 200,
          total_tokens: 600,
          total_estimated_cost_usd: "0.0012",
          embedding_requests: 2,
          embedding_tokens: 150,
          cost_known_requests: 2,
          current_24h_requests: 4,
          current_month_tokens: 600,
          policy: { daily_request_limit: 500, monthly_token_limit: 1000000 },
          by_provider: [],
          by_feature: [],
          by_user: [
            {
              key: "owner@nbos.io",
              requests: 4,
              total_tokens: 600,
              failed_requests: 0,
              estimated_cost_usd: "0.0012",
            },
          ],
          daily_series: [],
        });
      }
      if (path.endsWith("/ai/models") && (!init || init.method !== "PUT")) {
        return Promise.resolve([
          {
            config_id: null,
            provider: "openai",
            model_id: "gpt-4o-mini",
            capability: "chat",
            display_name: "GPT-4o Mini",
            context_window: 128000,
            supports_streaming: true,
            supports_tools: true,
            embedding_dim: null,
            input_cost_per_1m: "0.15",
            output_cost_per_1m: "0.60",
            cost_known: true,
            is_enabled: true,
            is_default: true,
            configured_in_env: true,
            notes: "",
          },
        ]);
      }
      return Promise.resolve([]);
    });

    renderWithToast(<IntegrationsAndAIPage />);
    await waitFor(() => {
      expect(screen.getByText("Local Ops MCP")).toBeInTheDocument();
      expect(screen.getByText("ping_erp")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Blocked/i })).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /Blocked/i }));
    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/v1/organizations/org-1/integrations/mcp/srv-1/tools/t-1",
        expect.objectContaining({ method: "PATCH" })
      );
    });

    renderWithToast(<AIUsagePage />);
    await waitFor(() => {
      expect(screen.getByText("owner@nbos.io")).toBeInTheDocument();
      expect(screen.getByText("AI Model & Embedding Registry")).toBeInTheDocument();
      expect(screen.getByText("GPT-4o Mini")).toBeInTheDocument();
    });
  });

  it("supports pasted text ingestion and hybrid diagnostics on Knowledge Base", async () => {
    apiFetchMock.mockImplementation((path: string, init?: RequestInit) => {
      if (path.endsWith("/ai/collections")) return Promise.resolve([]);
      if (path.endsWith("/ai/knowledge") && (!init || init.method !== "POST")) {
        return Promise.resolve([]);
      }
      if (path.endsWith("/ai/knowledge") && init?.method === "POST") {
        return Promise.resolve({
          id: "src-paste",
          title: "SOP Handbook",
          status: "indexed",
          chunk_count: 1,
        });
      }
      if (path.endsWith("/ai/rag/search/diagnostics")) {
        return Promise.resolve({
          chunks: [
            {
              chunk_id: "ch-1",
              source_id: "src-paste",
              document_title: "SOP Handbook",
              collection_name: null,
              heading: "SOP",
              page_number: null,
              similarity: 0.91,
              lexical_score: 0.5,
              combined_score: 0.82,
              content: "All approvals require manager sign-off.",
            },
          ],
          diagnostics: {
            query_ms: 4,
            mode: "pgvector_hybrid",
            embedding_configured: true,
            embedding_model: "text-embedding-3-small",
            candidate_count: 1,
            returned_count: 1,
            stale_model_sources_count: 0,
          },
        });
      }
      return Promise.resolve([]);
    });

    renderWithToast(<AIKnowledgePage />);
    await waitFor(() => {
      expect(
        screen.getByLabelText(/Document Title/i, { selector: "#kb-paste-title" })
      ).toBeInTheDocument();
    });

    fireEvent.change(
      screen.getByLabelText(/Document Title/i, { selector: "#kb-paste-title" }),
      {
        target: { value: "SOP Handbook" },
      }
    );
    fireEvent.change(screen.getByLabelText(/Markdown or Plain Text/i), {
      target: { value: "All approvals require manager sign-off." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Index pasted text/i }));

    await waitFor(() => {
      expect(apiFetchMock).toHaveBeenCalledWith(
        "/api/v1/organizations/org-1/ai/knowledge",
        expect.objectContaining({ method: "POST" })
      );
    });

    fireEvent.change(screen.getByLabelText(/Search Query/i), {
      target: { value: "approvals sign-off" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: /Test pgvector retrieval/i })
    );

    await waitFor(() => {
      expect(screen.getByText(/pgvector_hybrid/i)).toBeInTheDocument();
      expect(screen.getByText(/comb 0\.820/i)).toBeInTheDocument();
    });
  });
});
