"""AI provider readiness, RAG knowledge, assistant chat, approvals, and usage schemas."""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field


class AIProviderStatusRead(BaseModel):
    configured: bool
    llm_provider: str
    llm_model: str
    embedding_configured: bool
    embedding_provider: str
    embedding_model: str
    message: str


class AIKnowledgeCollectionUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    description: str | None = Field(default=None, max_length=2000)
    required_permission: str | None = Field(default=None, min_length=2, max_length=80)


class AIKnowledgeCollectionCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    description: str = Field(default="", max_length=2000)
    required_permission: str = Field(default="ai.use", min_length=2, max_length=80)


class AIKnowledgeCollectionRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    description: str
    required_permission: str
    created_at: datetime


class AIKnowledgeSourceCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    source_type: str = Field(default="document", min_length=2, max_length=48)
    required_permission: str = Field(default="ai.use", min_length=2, max_length=80)
    collection_id: uuid.UUID | None = None
    content_text: str | None = Field(default=None, max_length=200_000)
    metadata_json: dict[str, Any] = Field(default_factory=dict)


class AIKnowledgeChunkRead(BaseModel):
    id: uuid.UUID
    source_id: uuid.UUID
    chunk_index: int
    heading: str
    page_number: int | None
    token_estimate: int
    embedding_provider: str
    embedding_model: str
    embedding_dim: int
    content: str
    created_at: datetime


class AIKnowledgeSourceUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    collection_id: uuid.UUID | None = None
    clear_collection: bool = False
    required_permission: str | None = Field(default=None, min_length=2, max_length=80)
    content_text: str | None = Field(default=None, max_length=200_000)


class AIKnowledgeURLIngestCreate(BaseModel):
    url: str = Field(min_length=10, max_length=1024)
    title: str | None = Field(default=None, min_length=2, max_length=200)
    collection_id: uuid.UUID | None = None
    required_permission: str = Field(default="ai.use", min_length=2, max_length=80)


class AIKnowledgeBusinessSyncCreate(BaseModel):
    entity_type: Literal["project", "crm_deal", "crm_lead", "erp_customer"]
    entity_id: uuid.UUID
    collection_id: uuid.UUID | None = None


class AIKnowledgeVersionRead(BaseModel):
    id: uuid.UUID
    source_id: uuid.UUID
    version: int
    content_sha256: str
    chunk_count: int
    embedding_provider: str
    embedding_model: str
    embedding_dim: int
    status: str
    notes: str
    created_at: datetime


class AIKnowledgeSourceRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    collection_id: uuid.UUID | None = None
    collection_name: str | None = None
    title: str
    source_type: str
    status: str
    required_permission: str
    filename: str = ""
    source_url: str = ""
    sync_entity_type: str = ""
    sync_entity_id: uuid.UUID | None = None
    mime_type: str = ""
    file_size_bytes: int = 0
    content_sha256: str = ""
    version: int = 1
    error_message: str = ""
    embedding_provider: str = ""
    embedding_model: str = ""
    embedding_dim: int = 0
    indexed_at: datetime | None = None
    chunk_count: int
    metadata_json: dict[str, Any]
    created_at: datetime


class AIKnowledgeSourceDetailRead(AIKnowledgeSourceRead):
    extracted_text_preview: str = ""
    chunks: list[AIKnowledgeChunkRead] = Field(default_factory=list)
    versions: list[AIKnowledgeVersionRead] = Field(default_factory=list)


class RAGSearchRequest(BaseModel):
    query: str = Field(min_length=2, max_length=2000)
    collection_id: uuid.UUID | None = None
    top_k: int = Field(default=5, ge=1, le=20)
    min_similarity: float = Field(default=0.20, ge=-1.0, le=1.0)


class RAGRetrievedChunkRead(BaseModel):
    chunk_id: uuid.UUID
    source_id: uuid.UUID
    document_title: str
    collection_name: str | None
    heading: str
    page_number: int | None
    similarity: float
    lexical_score: float = 0.0
    combined_score: float = 0.0
    content: str


class RAGSearchDiagnosticsRead(BaseModel):
    query_ms: int
    mode: str
    embedding_configured: bool
    embedding_model: str
    candidate_count: int
    returned_count: int
    stale_model_sources_count: int = 0


class RAGSearchDiagnosticsResponse(BaseModel):
    chunks: list[RAGRetrievedChunkRead]
    diagnostics: RAGSearchDiagnosticsRead


class AICitationRead(BaseModel):
    source_type: Literal["document", "business_module"]
    source_id: str
    title: str
    module_or_collection: str = ""
    page_number: int | None = None
    section: str = ""
    excerpt: str = ""


class AIToolCallSummary(BaseModel):
    tool_name: str
    status: str
    summary: str
    record_count: int = 0


class AIActionProposalRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    conversation_id: uuid.UUID | None
    proposed_by_user_id: uuid.UUID | None
    approved_by_user_id: uuid.UUID | None
    action_type: str
    required_permission: str
    risk_level: str = "sensitive_write"
    target_entity_type: str = ""
    target_entity_id: str = ""
    reason: str = ""
    agent_run_id: uuid.UUID | None = None
    workflow_run_id: uuid.UUID | None = None
    preview_summary: str
    arguments_json: dict[str, Any]
    status: str
    expires_at: datetime
    executed_at: datetime | None
    execution_result_json: dict[str, Any]
    error_message: str
    created_at: datetime


class AIAssistantChatRequest(BaseModel):
    conversation_id: uuid.UUID | None = None
    message: str = Field(min_length=2, max_length=4000)
    collection_id: uuid.UUID | None = None
    include_knowledge: bool = True
    agent_code: str | None = Field(default=None, max_length=64)
    model_id: str | None = Field(default=None, max_length=120)
    date_from: str | None = Field(default=None, max_length=32)
    date_to: str | None = Field(default=None, max_length=32)


class AIMessageRead(BaseModel):
    id: uuid.UUID
    conversation_id: uuid.UUID
    role: str
    content: str
    citations: list[AICitationRead]
    tool_calls: list[AIToolCallSummary]
    proposed_actions: list[AIActionProposalRead] = Field(default_factory=list)
    provider: str
    model: str
    input_tokens: int
    output_tokens: int
    latency_ms: int
    created_at: datetime


class AIConversationRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    user_id: uuid.UUID
    title: str
    created_at: datetime
    updated_at: datetime


class AIConversationDetailRead(AIConversationRead):
    messages: list[AIMessageRead]


class AIAssistantChatResponse(BaseModel):
    conversation: AIConversationRead
    user_message: AIMessageRead
    assistant_message: AIMessageRead


class AIActionProposalCreate(BaseModel):
    action_type: str = Field(min_length=2, max_length=64)
    arguments: dict[str, Any]
    preview_summary: str | None = Field(default=None, max_length=300)
    reason: str = Field(default="", max_length=1000)
    conversation_id: uuid.UUID | None = None
    agent_run_id: uuid.UUID | None = None
    workflow_run_id: uuid.UUID | None = None
    idempotency_key: str | None = Field(default=None, max_length=80)


class AIActionDecisionRequest(BaseModel):
    reason: str = Field(default="", max_length=500)


class AIExecutionRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    actor_user_id: uuid.UUID | None
    provider: str
    model: str
    request_type: str
    action_type: str
    prompt_summary: str
    approval_status: str
    status: str
    input_tokens: int
    output_tokens: int
    total_tokens: int
    estimated_cost_usd: Decimal
    cost_known: bool = False
    correlation_id: str = ""
    agent_code: str = ""
    error_code: str
    latency_ms: int
    created_at: datetime


class AITenantPolicyUpdate(BaseModel):
    daily_request_limit: int | None = Field(default=None, ge=1, le=100_000)
    monthly_token_limit: int | None = Field(default=None, ge=100, le=500_000_000)


class AITenantPolicyRead(BaseModel):
    daily_request_limit: int | None
    monthly_token_limit: int | None
    updated_at: datetime | None = None


class AIUsageBreakdown(BaseModel):
    key: str
    requests: int
    total_tokens: int
    failed_requests: int
    estimated_cost_usd: Decimal


class AIUsageDailyPoint(BaseModel):
    date: str
    requests: int
    total_tokens: int


class AIUsageSummaryRead(BaseModel):
    days: int
    total_requests: int
    successful_requests: int
    failed_requests: int
    failure_rate_percent: float
    total_input_tokens: int
    total_output_tokens: int
    total_tokens: int
    total_estimated_cost_usd: Decimal
    embedding_requests: int = 0
    embedding_tokens: int = 0
    cost_known_requests: int = 0
    current_24h_requests: int
    current_month_tokens: int
    policy: AITenantPolicyRead
    by_provider: list[AIUsageBreakdown]
    by_feature: list[AIUsageBreakdown]
    by_user: list[AIUsageBreakdown] = Field(default_factory=list)
    daily_series: list[AIUsageDailyPoint]


class AIModelConfigRead(BaseModel):
    config_id: uuid.UUID | None = None
    provider: str
    model_id: str
    capability: str
    display_name: str
    context_window: int | None
    supports_streaming: bool
    supports_tools: bool
    embedding_dim: int | None
    input_cost_per_1m: Decimal | None
    output_cost_per_1m: Decimal | None
    cost_known: bool
    is_enabled: bool
    is_default: bool
    configured_in_env: bool
    notes: str = ""


class AIModelConfigUpsert(BaseModel):
    provider: str = Field(min_length=2, max_length=48)
    model_id: str = Field(min_length=2, max_length=120)
    capability: Literal["chat", "embedding"] = "chat"
    display_name: str = Field(min_length=2, max_length=140)
    context_window: int | None = Field(default=None, ge=128, le=10_000_000)
    supports_streaming: bool = True
    supports_tools: bool = True
    embedding_dim: int | None = Field(default=None, ge=16, le=16_384)
    input_cost_per_1m: Decimal | None = Field(default=None, ge=Decimal("0"))
    output_cost_per_1m: Decimal | None = Field(default=None, ge=Decimal("0"))
    is_enabled: bool = True
    is_default: bool = False
    notes: str = Field(default="", max_length=300)


class AIToolSpecRead(BaseModel):
    tool_id: str
    name: str
    description: str
    risk_level: str
    required_modules: list[str]
    required_permission: str
    requires_approval: bool
    idempotent: bool
    input_schema: dict[str, Any]
    allowed_for_caller: bool = False


class AIAgentSpecRead(BaseModel):
    agent_code: str
    name: str
    description: str
    mode: str
    allowed_tools: list[str]
    required_modules: list[str]
    required_permission: str
    max_steps: int
    timeout_seconds: int
    supports_write_proposals: bool
    caller_authorized: bool = False


class AIAgentRunRequest(BaseModel):
    goal: str = Field(min_length=3, max_length=4000)
    collection_id: uuid.UUID | None = None
    include_knowledge: bool = True
    model_id: str | None = Field(default=None, max_length=120)
    date_from: str | None = Field(default=None, max_length=32)
    date_to: str | None = Field(default=None, max_length=32)


class AIAgentRunRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    actor_user_id: uuid.UUID | None
    agent_code: str
    goal: str
    status: str
    summary: str
    steps_json: list[dict[str, Any]]
    citations_json: list[dict[str, Any]]
    proposed_actions: list[AIActionProposalRead] = Field(default_factory=list)
    tool_calls_count: int
    provider: str
    model: str
    input_tokens: int
    output_tokens: int
    total_tokens: int
    latency_ms: int
    error_message: str
    created_at: datetime
    completed_at: datetime | None = None


class MCPServerCreate(BaseModel):
    name: str = Field(min_length=2, max_length=140)
    slug: str = Field(min_length=2, max_length=80, pattern=r"^[a-z0-9][a-z0-9_-]*$")
    transport: Literal["streamable_http", "sse", "stdio"] = "streamable_http"
    endpoint_url: str = Field(default="", max_length=1024)
    stdio_command: str = Field(default="", max_length=255)
    stdio_args: list[str] = Field(default_factory=list)
    auth_type: Literal["none", "bearer", "header"] = "none"
    auth_header_name: str = Field(default="Authorization", max_length=80)
    auth_secret: str = Field(default="", max_length=2000)
    allow_private_network: bool = False
    is_enabled: bool = False


class MCPServerUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=140)
    endpoint_url: str | None = Field(default=None, max_length=1024)
    stdio_command: str | None = Field(default=None, max_length=255)
    stdio_args: list[str] | None = None
    auth_type: Literal["none", "bearer", "header"] | None = None
    auth_header_name: str | None = Field(default=None, max_length=80)
    auth_secret: str | None = Field(default=None, max_length=2000)
    allow_private_network: bool | None = None
    is_enabled: bool | None = None


class MCPToolRead(BaseModel):
    id: uuid.UUID
    server_id: uuid.UUID
    tool_name: str
    description: str
    input_schema_json: dict[str, Any]
    required_permission: str
    risk_level: str
    is_enabled: bool
    last_seen_at: datetime | None = None


class MCPToolUpdate(BaseModel):
    is_enabled: bool | None = None
    required_permission: str | None = Field(default=None, min_length=2, max_length=80)
    risk_level: Literal["read_only", "low_risk_write", "sensitive_write"] | None = None


class MCPToolExecuteRequest(BaseModel):
    arguments: dict[str, Any] = Field(default_factory=dict)


class MCPToolExecuteResponse(BaseModel):
    server_id: uuid.UUID
    tool_name: str
    status: str
    truncated: bool = False
    content: str
    structured_content: Any | None = None
    latency_ms: int


class MCPServerRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    slug: str
    transport: str
    endpoint_url: str
    stdio_command: str
    stdio_args_json: list[str]
    auth_type: str
    auth_header_name: str
    has_auth_secret: bool = False
    allow_private_network: bool
    status: str
    is_enabled: bool
    server_capabilities_json: dict[str, Any]
    last_connected_at: datetime | None = None
    last_error: str
    tools: list[MCPToolRead] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class AIWorkflowCondition(BaseModel):
    field: str = Field(min_length=1, max_length=80)
    op: Literal["eq", "neq", "contains", "gt", "gte", "lt", "lte", "in"] = "eq"
    value: Any


class AIWorkflowActionConfig(BaseModel):
    action_type: Literal[
        "create_task",
        "assign_task",
        "create_notification",
        "generate_summary",
        "prepare_draft",
        "request_approval",
    ]
    config: dict[str, Any] = Field(default_factory=dict)


class AIWorkflowCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    description: str = Field(default="", max_length=2000)
    trigger_event: Literal[
        "lead.created",
        "deal.won",
        "invoice.created",
        "invoice.overdue",
        "payment.recorded",
        "project.created",
        "project.delayed",
        "task.assigned",
        "task.overdue",
        "milestone.completed",
    ]
    conditions: list[AIWorkflowCondition] = Field(default_factory=list, max_length=10)
    actions: list[AIWorkflowActionConfig] = Field(min_length=1, max_length=5)
    is_enabled: bool = True
    retry_limit: int = Field(default=2, ge=0, le=5)


class AIWorkflowUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    description: str | None = Field(default=None, max_length=2000)
    conditions: list[AIWorkflowCondition] | None = None
    actions: list[AIWorkflowActionConfig] | None = None
    is_enabled: bool | None = None
    retry_limit: int | None = Field(default=None, ge=0, le=5)


class AIWorkflowRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    description: str
    trigger_event: str
    conditions_json: list[dict[str, Any]]
    actions_json: list[dict[str, Any]]
    is_enabled: bool
    retry_limit: int
    created_at: datetime
    updated_at: datetime


class AIWorkflowRunRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    workflow_id: uuid.UUID
    workflow_name: str = ""
    event_type: str
    event_id: str
    trigger_payload_json: dict[str, Any]
    status: str
    attempt_count: int
    action_results_json: list[dict[str, Any]]
    error_message: str
    started_at: datetime
    completed_at: datetime | None = None


class AIWorkflowTestRequest(BaseModel):
    payload: dict[str, Any] = Field(default_factory=dict)
    event_id: str | None = Field(default=None, max_length=120)


class AIWorkflowSuggestRequest(BaseModel):
    goal: str = Field(min_length=4, max_length=1000)


class AIWorkflowSuggestResponse(BaseModel):
    used_llm: bool
    provider_status: str
    explanation: str
    draft: AIWorkflowCreate
