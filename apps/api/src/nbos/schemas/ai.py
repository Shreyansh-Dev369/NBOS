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
    content: str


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
    conversation_id: uuid.UUID | None = None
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
    current_24h_requests: int
    current_month_tokens: int
    policy: AITenantPolicyRead
    by_provider: list[AIUsageBreakdown]
    by_feature: list[AIUsageBreakdown]
    daily_series: list[AIUsageDailyPoint]
