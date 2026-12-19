import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AIAssistantPage from "@/app/app/ai/page";
import AIKnowledgePage from "@/app/app/ai/knowledge/page";
import AIActionsPage from "@/app/app/ai/actions/page";
import AIUsagePage from "@/app/app/ai/usage/page";
import { ApiClientError } from "@/lib/api-client";

vi.mock("next/navigation", () => ({
  usePathname: () => "/app/ai",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

let mockPermissions = [
  "org.read",
  "ai.use",
  "ai.knowledge.write",
  "ai.approve",
  "ai.usage.read",
  "crm.read",
  "finance.read",
  "tasks.read",
  "integrations.read",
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
      enabled_modules: ["tasks", "crm", "finance", "ai_assistant"],
    },
    hasPermission: (p: string) => mockPermissions.includes(p),
    isModuleEnabled: (m: string) =>
      ["tasks", "crm", "finance", "ai_assistant"].includes(m),
    refreshMe: vi.fn(),
    applyAuthSession: vi.fn(),
    switchOrganization: vi.fn(),
    logout: vi.fn(),
  }),
}));

const approveSpy = vi.fn().mockResolvedValue({});
const deleteDocSpy = vi.fn().mockResolvedValue(undefined);
let streamFail = false;

vi.mock("@/lib/api-client", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api-client")>(
    "@/lib/api-client"
  );
  return {
    ...actual,
    apiFetch: vi.fn((path: string, init?: RequestInit) => {
      if (path.endsWith("/ai/status")) {
        return Promise.resolve({
          configured: true,
          llm_provider: "openai",
          llm_model: "gpt-4o-mini",
          embedding_configured: true,
          embedding_provider: "openai",
          embedding_model: "text-embedding-3-small",
          message: "AI layer ready using openai (gpt-4o-mini).",
        });
      }
      if (path.endsWith("/ai/collections")) {
        return Promise.resolve([
          {
            id: "col-1",
            organization_id: "o1",
            name: "Operations Vault",
            description: "SOP docs",
            required_permission: "ai.use",
            created_at: "2026-12-15T00:00:00Z",
          },
        ]);
      }
      if (path.endsWith("/ai/conversations")) {
        return Promise.resolve([
          {
            id: "conv-1",
            organization_id: "o1",
            user_id: "u1",
            title: "Invoice & SLA check",
            created_at: "2026-12-15T00:00:00Z",
            updated_at: "2026-12-15T00:00:00Z",
          },
        ]);
      }
      if (path.includes("/ai/conversations/conv-1")) {
        return Promise.resolve({
          id: "conv-1",
          organization_id: "o1",
          user_id: "u1",
          title: "Invoice & SLA check",
          created_at: "2026-12-15T00:00:00Z",
          updated_at: "2026-12-15T00:00:00Z",
          messages: [
            {
              id: "m1",
              conversation_id: "conv-1",
              role: "assistant",
              content: "Retrieved Facts: SLA response time is 4 business hours.",
              citations: [
                {
                  source_type: "document",
                  source_id: "doc-1",
                  title: "Customer SLA Policy",
                  module_or_collection: "Operations Vault",
                  page_number: 1,
                  section: "SLA",
                  excerpt: "Standard SLA is 4 business hours.",
                },
              ],
              tool_calls: [
                {
                  tool_name: "search_knowledge_base",
                  status: "ok",
                  summary: "Retrieved 1 chunk",
                  record_count: 1,
                },
              ],
              proposed_actions: [],
              provider: "openai",
              model: "gpt-4o-mini",
              input_tokens: 150,
              output_tokens: 40,
              latency_ms: 420,
              created_at: "2026-12-15T00:00:00Z",
            },
          ],
        });
      }
      if (path.includes("/ai/knowledge") && init?.method === "DELETE") {
        return deleteDocSpy(path);
      }
      if (path.includes("/ai/knowledge")) {
        return Promise.resolve([
          {
            id: "doc-1",
            organization_id: "o1",
            collection_id: "col-1",
            collection_name: "Operations Vault",
            title: "Customer SLA Policy",
            source_type: "md",
            status: "indexed",
            required_permission: "ai.use",
            filename: "sla.md",
            version: 1,
            error_message: "",
            embedding_provider: "openai",
            embedding_model: "text-embedding-3-small",
            embedding_dim: 1536,
            chunk_count: 2,
            metadata_json: {},
            created_at: "2026-12-15T00:00:00Z",
          },
        ]);
      }
      if (path.includes("/approve") && init?.method === "POST") {
        return approveSpy(path);
      }
      if (path.includes("/ai/actions")) {
        return Promise.resolve([
          {
            id: "prop-1",
            organization_id: "o1",
            conversation_id: "conv-1",
            proposed_by_user_id: "u1",
            approved_by_user_id: null,
            action_type: "create_task",
            required_permission: "tasks.write",
            preview_summary: "Create task: Follow up Horizon invoice",
            arguments_json: { title: "Follow up Horizon invoice", priority: "high" },
            status: "pending",
            expires_at: "2026-12-16T12:00:00Z",
            executed_at: null,
            execution_result_json: {},
            error_message: "",
            created_at: "2026-12-15T00:00:00Z",
          },
        ]);
      }
      if (path.includes("/ai/usage")) {
        return Promise.resolve({
          days: 30,
          total_requests: 5,
          successful_requests: 5,
          failed_requests: 0,
          failure_rate_percent: 0,
          total_input_tokens: 750,
          total_output_tokens: 200,
          total_tokens: 950,
          total_estimated_cost_usd: "0.000233",
          current_24h_requests: 2,
          current_month_tokens: 950,
          policy: {
            daily_request_limit: 100,
            monthly_token_limit: 500000,
            updated_at: "2026-12-15T00:00:00Z",
          },
          by_provider: [
            {
              key: "openai",
              requests: 5,
              total_tokens: 950,
              failed_requests: 0,
              estimated_cost_usd: "0.000233",
            },
          ],
          by_feature: [
            {
              key: "chat",
              requests: 4,
              total_tokens: 800,
              failed_requests: 0,
              estimated_cost_usd: "0.000230",
            },
          ],
          daily_series: [],
        });
      }
      if (path.includes("/ai/executions")) {
        return Promise.resolve([]);
      }
      return Promise.resolve([]);
    }),
    apiStreamFetch: vi.fn(() => {
      if (streamFail) {
        return Promise.reject(
          new ApiClientError("No LLM provider configured.", {
            status: 503,
            code: "provider_not_configured",
          })
        );
      }
      const encoder = new TextEncoder();
      const body = new ReadableStream({
        start(controller) {
          controller.enqueue(
            encoder.encode(
              'event: delta\ndata: {"text":"Streamed grounded summary."}\n\n'
            )
          );
          controller.enqueue(
            encoder.encode(
              'event: done\ndata: {"conversation":{"id":"conv-1","organization_id":"o1","user_id":"u1","title":"Invoice & SLA check","created_at":"2026-12-15T00:00:00Z","updated_at":"2026-12-15T00:00:00Z"},"user_message":{"id":"u-m","conversation_id":"conv-1","role":"user","content":"Check SLA","citations":[],"tool_calls":[],"proposed_actions":[],"provider":"","model":"","input_tokens":0,"output_tokens":0,"latency_ms":0,"created_at":"2026-12-15T00:00:00Z"},"assistant_message":{"id":"a-m","conversation_id":"conv-1","role":"assistant","content":"Streamed grounded summary.","citations":[],"tool_calls":[],"proposed_actions":[],"provider":"openai","model":"gpt-4o-mini","input_tokens":50,"output_tokens":20,"latency_ms":120,"created_at":"2026-12-15T00:00:00Z"}}\n\n'
            )
          );
          controller.close();
        },
      });
      return Promise.resolve(new Response(body, { status: 200 }));
    }),
  };
});

describe("AI Intelligence Frontend Suite", () => {
  it("renders assistant conversations, citations, streaming, and error states", async () => {
    render(<AIAssistantPage />);

    await waitFor(() => {
      expect(screen.getByText("Invoice & SLA check")).toBeInTheDocument();
    });
    // Hide Usage & Quotas tab cleanly when ai.usage.read is removed later; currently visible
    expect(screen.getByText("Usage & Quotas")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Invoice & SLA check"));
    await waitFor(() => {
      expect(
        screen.getByText(/SLA response time is 4 business hours/i)
      ).toBeInTheDocument();
    });
    expect(screen.getByText("Customer SLA Policy")).toBeInTheDocument();

    // Streaming happy path
    streamFail = false;
    fireEvent.change(screen.getByLabelText("Business Question"), {
      target: { value: "Summarize SLA again" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ask assistant/i }));
    await waitFor(() => {
      expect(screen.getByLabelText("Business Question")).toHaveValue("");
    });

    // Unconfigured/error state surfaced cleanly
    streamFail = true;
    fireEvent.change(screen.getByLabelText("Business Question"), {
      target: { value: "Fail test" },
    });
    fireEvent.click(screen.getByRole("button", { name: /ask assistant/i }));
    await waitFor(() => {
      expect(
        screen.getByText(/No LLM provider configured/i)
      ).toBeInTheDocument();
    });
  });

  it("renders Knowledge Base documents, processing state, and deletion workflow", async () => {
    render(<AIKnowledgePage />);

    await waitFor(() => {
      expect(screen.getAllByText("Customer SLA Policy").length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText("indexed").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/2 · 1536d/).length).toBeGreaterThan(0);

    const delBtn = screen.getAllByLabelText("Delete Customer SLA Policy")[0];
    expect(delBtn).toBeDefined();
    if (delBtn) fireEvent.click(delBtn);
    await waitFor(() => {
      expect(screen.getByText("Confirm delete")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByText("Confirm delete"));
    await waitFor(() => {
      expect(deleteDocSpy).toHaveBeenCalled();
    });
  });

  it("renders Action Approvals and enforces ai.approve button visibility", async () => {
    render(<AIActionsPage />);

    await waitFor(() => {
      expect(
        screen.getByText("Create task: Follow up Horizon invoice")
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: /approve & execute/i }));
    await waitFor(() => {
      expect(approveSpy).toHaveBeenCalled();
    });

    // Permission-aware guard denies AIUsagePage without ai.usage.read and allows it when granted
    mockPermissions = ["org.read", "ai.use"];
    const { rerender } = render(<AIUsagePage />);
    expect(screen.getByText("Permission required")).toBeInTheDocument();

    mockPermissions = ["org.read", "ai.use", "ai.usage.read"];
    rerender(<AIUsagePage />);
    await waitFor(() => {
      expect(screen.getAllByText("950").length).toBeGreaterThan(0);
    });
  });
});
