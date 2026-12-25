export interface UserSummary {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
  preferences?: Record<string, unknown>;
}

export interface UserSessionRead {
  id: string;
  user_agent: string;
  ip_address: string;
  active_organization_id: string | null;
  last_used_at: string;
  expires_at: string;
  created_at: string;
  is_current: boolean;
}

export interface SearchResultItem {
  id: string;
  entity_type: string;
  module_code: string;
  title: string;
  subtitle: string;
  badge: string;
  href: string;
}

export interface SearchResultGroup {
  group_key: string;
  label: string;
  items: SearchResultItem[];
}

export interface GlobalSearchResponse {
  query: string;
  total: number;
  groups: SearchResultGroup[];
}

export interface MembershipSummary {
  membership_id: string;
  organization_id: string;
  organization_name: string;
  organization_slug: string;
  role_slug: string;
  role_name: string;
  permissions: string[];
  enabled_modules: string[];
}

export interface AuthSessionResponse {
  user: UserSummary;
  active_organization_id: string | null;
  memberships: MembershipSummary[];
  access_token: string;
  refresh_token?: string | null;
  token_type: string;
}

export interface AuthMeResponse {
  user: UserSummary;
  active_organization_id: string | null;
  memberships: MembershipSummary[];
}

export interface OrganizationRead {
  id: string;
  name: string;
  slug: string;
  industry: string;
  timezone: string;
  currency: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface ModuleRead {
  code: string;
  name: string;
  summary: string;
  depends_on: string[];
  enabled: boolean;
  status_label: string;
  sort_order: number;
  config_json: Record<string, unknown>;
}

export interface MemberRead {
  membership_id: string;
  user_id: string;
  email: string;
  full_name: string;
  role_id: string;
  role_slug: string;
  role_name: string;
  status: string;
  joined_at: string;
}

export interface RoleRead {
  id: string;
  organization_id: string;
  slug: string;
  name: string;
  description: string;
  is_system: boolean;
  permissions: string[];
}

export interface PermissionRead {
  code: string;
  module_code: string;
  description: string;
}

export interface InvitationRead {
  id: string;
  organization_id: string;
  email: string;
  role_id: string;
  role_name: string;
  status: string;
  expires_at: string;
  created_at: string;
  invitation_token?: string | null;
}

export interface AuditEventRead {
  id: string;
  organization_id: string | null;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string;
  outcome: string;
  request_id: string;
  ip_address: string;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface NotificationRead {
  id: string;
  organization_id: string;
  category: string;
  title: string;
  body: string;
  action_url: string;
  read_at: string | null;
  created_at: string;
}

export interface BusinessRecordRead {
  id: string;
  organization_id: string;
  module_code: string;
  record_type: string;
  title: string;
  status: string;
  owner_user_id: string | null;
  created_by_user_id: string | null;
  data_json: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface IntegrationRead {
  provider_code: string;
  display_name: string;
  status: string;
  config_public_json: Record<string, unknown>;
  last_checked_at: string | null;
}

export interface AIProviderStatusRead {
  configured: boolean;
  llm_provider: string;
  llm_model: string;
  embedding_configured: boolean;
  embedding_provider: string;
  embedding_model: string;
  message: string;
}

export interface AIKnowledgeCollectionRead {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  required_permission: string;
  created_at: string;
}

export interface AIKnowledgeChunkRead {
  id: string;
  source_id: string;
  chunk_index: number;
  heading: string;
  page_number: number | null;
  token_estimate: number;
  embedding_provider: string;
  embedding_model: string;
  embedding_dim: number;
  content: string;
  created_at: string;
}

export interface AIKnowledgeSourceRead {
  id: string;
  organization_id: string;
  collection_id?: string | null;
  collection_name?: string | null;
  title: string;
  source_type: string;
  status: string;
  required_permission: string;
  filename?: string;
  source_url?: string;
  sync_entity_type?: string;
  sync_entity_id?: string | null;
  mime_type?: string;
  file_size_bytes?: number;
  content_sha256?: string;
  version?: number;
  error_message?: string;
  embedding_provider?: string;
  embedding_model?: string;
  embedding_dim?: number;
  indexed_at?: string | null;
  chunk_count: number;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface AIKnowledgeVersionRead {
  id: string;
  source_id: string;
  version: number;
  content_sha256: string;
  chunk_count: number;
  embedding_provider: string;
  embedding_model: string;
  embedding_dim: number;
  status: string;
  notes: string;
  created_at: string;
}

export interface AIKnowledgeSourceDetailRead extends AIKnowledgeSourceRead {
  extracted_text_preview: string;
  chunks: AIKnowledgeChunkRead[];
  versions?: AIKnowledgeVersionRead[];
}

export interface RAGRetrievedChunkRead {
  chunk_id: string;
  source_id: string;
  document_title: string;
  collection_name: string | null;
  heading: string;
  page_number: number | null;
  similarity: number;
  lexical_score?: number;
  combined_score?: number;
  content: string;
}

export interface RAGSearchDiagnosticsRead {
  query_ms: number;
  mode: string;
  embedding_configured: boolean;
  embedding_model: string;
  candidate_count: number;
  returned_count: number;
  stale_model_sources_count: number;
}

export interface RAGSearchDiagnosticsResponse {
  chunks: RAGRetrievedChunkRead[];
  diagnostics: RAGSearchDiagnosticsRead;
}

export interface AICitationRead {
  source_type: "document" | "business_module";
  source_id: string;
  title: string;
  module_or_collection: string;
  page_number: number | null;
  section: string;
  excerpt: string;
}

export interface AIToolCallSummary {
  tool_name: string;
  status: string;
  summary: string;
  record_count: number;
}

export interface AIActionProposalRead {
  id: string;
  organization_id: string;
  conversation_id: string | null;
  proposed_by_user_id: string | null;
  approved_by_user_id: string | null;
  action_type: string;
  required_permission: string;
  risk_level?: string;
  target_entity_type?: string;
  target_entity_id?: string;
  reason?: string;
  agent_run_id?: string | null;
  workflow_run_id?: string | null;
  preview_summary: string;
  arguments_json: Record<string, unknown>;
  status: string;
  expires_at: string;
  executed_at: string | null;
  execution_result_json: Record<string, unknown>;
  error_message: string;
  created_at: string;
}

export interface AIMessageRead {
  id: string;
  conversation_id: string;
  role: string;
  content: string;
  citations: AICitationRead[];
  tool_calls: AIToolCallSummary[];
  proposed_actions: AIActionProposalRead[];
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  latency_ms: number;
  created_at: string;
}

export interface AIConversationRead {
  id: string;
  organization_id: string;
  user_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface AIConversationDetailRead extends AIConversationRead {
  messages: AIMessageRead[];
}

export interface AIAssistantChatResponse {
  conversation: AIConversationRead;
  user_message: AIMessageRead;
  assistant_message: AIMessageRead;
}

export interface AIExecutionRead {
  id: string;
  organization_id: string;
  actor_user_id: string | null;
  provider: string;
  model: string;
  request_type: string;
  action_type: string;
  prompt_summary: string;
  approval_status: string;
  status: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  estimated_cost_usd: string;
  cost_known?: boolean;
  correlation_id?: string;
  agent_code?: string;
  error_code: string;
  latency_ms: number;
  created_at: string;
}

export interface AITenantPolicyRead {
  daily_request_limit: number | null;
  monthly_token_limit: number | null;
  updated_at: string | null;
}

export interface AIUsageSummaryRead {
  days: number;
  total_requests: number;
  successful_requests: number;
  failed_requests: number;
  failure_rate_percent: number;
  total_input_tokens: number;
  total_output_tokens: number;
  total_tokens: number;
  total_estimated_cost_usd: string;
  embedding_requests?: number;
  embedding_tokens?: number;
  cost_known_requests?: number;
  current_24h_requests: number;
  current_month_tokens: number;
  policy: AITenantPolicyRead;
  by_provider: {
    key: string;
    requests: number;
    total_tokens: number;
    failed_requests: number;
    estimated_cost_usd: string;
  }[];
  by_feature: {
    key: string;
    requests: number;
    total_tokens: number;
    failed_requests: number;
    estimated_cost_usd: string;
  }[];
  by_user?: {
    key: string;
    requests: number;
    total_tokens: number;
    failed_requests: number;
    estimated_cost_usd: string;
  }[];
  daily_series: {
    date: string;
    requests: number;
    total_tokens: number;
  }[];
}

export interface AIModelConfigRead {
  config_id: string | null;
  provider: string;
  model_id: string;
  capability: string;
  display_name: string;
  context_window: number | null;
  supports_streaming: boolean;
  supports_tools: boolean;
  embedding_dim: number | null;
  input_cost_per_1m: string | null;
  output_cost_per_1m: string | null;
  cost_known: boolean;
  is_enabled: boolean;
  is_default: boolean;
  configured_in_env: boolean;
  notes: string;
}

export interface AIToolSpecRead {
  tool_id: string;
  name: string;
  description: string;
  risk_level: string;
  required_modules: string[];
  required_permission: string;
  requires_approval: boolean;
  idempotent: boolean;
  input_schema: Record<string, unknown>;
  allowed_for_caller: boolean;
}

export interface AIAgentSpecRead {
  agent_code: string;
  name: string;
  description: string;
  mode: string;
  allowed_tools: string[];
  required_modules: string[];
  required_permission: string;
  max_steps: number;
  timeout_seconds: number;
  supports_write_proposals: boolean;
  caller_authorized: boolean;
}

export interface AIAgentRunRead {
  id: string;
  organization_id: string;
  actor_user_id: string | null;
  agent_code: string;
  goal: string;
  status: string;
  summary: string;
  steps_json: Record<string, unknown>[];
  citations_json: Record<string, unknown>[];
  proposed_actions: AIActionProposalRead[];
  tool_calls_count: number;
  provider: string;
  model: string;
  input_tokens: number;
  output_tokens: number;
  total_tokens: number;
  latency_ms: number;
  error_message: string;
  created_at: string;
  completed_at: string | null;
}

export interface MCPToolRead {
  id: string;
  server_id: string;
  tool_name: string;
  description: string;
  input_schema_json: Record<string, unknown>;
  required_permission: string;
  risk_level: string;
  is_enabled: boolean;
  last_seen_at: string | null;
}

export interface MCPServerRead {
  id: string;
  organization_id: string;
  name: string;
  slug: string;
  transport: string;
  endpoint_url: string;
  stdio_command: string;
  stdio_args_json: string[];
  auth_type: string;
  auth_header_name: string;
  has_auth_secret: boolean;
  allow_private_network: boolean;
  status: string;
  is_enabled: boolean;
  server_capabilities_json: Record<string, unknown>;
  last_connected_at: string | null;
  last_error: string;
  tools: MCPToolRead[];
  created_at: string;
  updated_at: string;
}

export interface MCPToolExecuteResponse {
  server_id: string;
  tool_name: string;
  status: string;
  truncated: boolean;
  content: string;
  structured_content: unknown;
  latency_ms: number;
}

export interface AIWorkflowRead {
  id: string;
  organization_id: string;
  name: string;
  description: string;
  trigger_event: string;
  conditions_json: { field: string; op: string; value: unknown }[];
  actions_json: { action_type: string; config: Record<string, unknown> }[];
  is_enabled: boolean;
  retry_limit: number;
  created_at: string;
  updated_at: string;
}

export interface AIWorkflowRunRead {
  id: string;
  organization_id: string;
  workflow_id: string;
  workflow_name: string;
  event_type: string;
  event_id: string;
  trigger_payload_json: Record<string, unknown>;
  status: string;
  attempt_count: number;
  action_results_json: Record<string, unknown>[];
  error_message: string;
  started_at: string;
  completed_at: string | null;
}

export interface AIWorkflowSuggestResponse {
  used_llm: boolean;
  provider_status: string;
  explanation: string;
  draft: {
    name: string;
    description: string;
    trigger_event: string;
    conditions: { field: string; op: string; value: unknown }[];
    actions: { action_type: string; config: Record<string, unknown> }[];
    is_enabled: boolean;
    retry_limit: number;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface TaskLabelRead {
  id: string;
  organization_id: string;
  name: string;
  color: string;
  created_at: string;
}

export interface TaskRead {
  id: string;
  organization_id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  start_date?: string | null;
  due_at: string | null;
  completed_at: string | null;
  estimated_hours?: string | null;
  assignee_user_id: string | null;
  assignee_name: string | null;
  created_by_user_id: string | null;
  creator_name?: string | null;
  source_module: string;
  source_entity_type: string;
  source_entity_id: string | null;
  project_id?: string | null;
  project_code?: string | null;
  project_name?: string | null;
  milestone_id?: string | null;
  milestone_title?: string | null;
  parent_task_id?: string | null;
  parent_task_title?: string | null;
  subtask_count?: number;
  completed_subtask_count?: number;
  is_blocked_by_dependencies?: boolean;
  is_due_soon?: boolean;
  recurrence_rule: string | null;
  is_overdue: boolean;
  labels: TaskLabelRead[];
  created_at: string;
  updated_at: string;
}

export interface TaskCommentRead {
  id: string;
  task_id: string;
  author_user_id: string | null;
  author_name: string;
  body: string;
  created_at: string;
  updated_at?: string | null;
  is_edited?: boolean;
}

export interface TaskActivityRead {
  id: string;
  task_id: string;
  actor_user_id: string | null;
  actor_name: string;
  event_type: string;
  summary: string;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface TaskBlockingSummary {
  dependency_id: string;
  depends_on_task_id: string;
  title: string;
  status: string;
}

export interface TaskBlocksSummary {
  dependency_id: string;
  task_id: string;
  title: string;
  status: string;
}

export interface TaskDetailRead extends TaskRead {
  comments: TaskCommentRead[];
  activities: TaskActivityRead[];
  blocked_by: TaskBlockingSummary[];
  blocks?: TaskBlocksSummary[];
  subtasks?: TaskRead[];
}

export interface TaskListResponse {
  items: TaskRead[];
  total: number;
  limit: number;
  offset: number;
  summary: TaskSummaryCounts;
}

export interface ERPDepartmentRead {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  head_user_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface ERPProductRead {
  id: string;
  organization_id: string;
  sku: string;
  name: string;
  item_type: string;
  category: string;
  unit?: string;
  description: string;
  unit_price: string;
  cost_price?: string | null;
  currency: string;
  track_inventory: boolean;
  stock_quantity: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface ERPInventoryMovementRead {
  id: string;
  product_id: string;
  movement_type: string;
  quantity_delta: string;
  reference_type: string;
  reference_id: string;
  notes: string;
  created_at: string;
}

export interface ERPProductDetailRead extends ERPProductRead {
  movements: ERPInventoryMovementRead[];
  recent_sales: ERPSaleRead[];
}

export interface ERPVendorDetailRead extends ERPVendorRead {
  purchases: ERPPurchaseRead[];
}

export interface ERPCustomerLinkedInvoiceRead {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  currency: string;
  status: string;
  total_amount: string;
  amount_paid: string;
  balance_due: string;
}

export interface ERPCustomerLinkedPaymentRead {
  id: string;
  invoice_id: string;
  invoice_number: string;
  amount: string;
  currency: string;
  payment_date: string;
  method: string;
  reference: string;
}

export interface ERPCustomerLinkedContactRead {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  job_title: string;
  company_id: string | null;
  company_name: string | null;
}

export interface ERPCustomerLinkedDealRead {
  id: string;
  title: string;
  stage_name: string;
  status: string;
  value_amount: string;
  currency: string;
}

export interface ERPLinkedProjectRead {
  id: string;
  code: string;
  name: string;
  status: string;
  priority: string;
  progress_percent: number;
  target_end_date?: string | null;
}

export interface ERPCustomerDetailRead extends ERPCustomerRead {
  sales: ERPSaleRead[];
  total_sales_amount: string;
  invoices: ERPCustomerLinkedInvoiceRead[];
  payments: ERPCustomerLinkedPaymentRead[];
  total_invoiced: string | null;
  total_paid: string | null;
  outstanding_balance: string | null;
  crm_contacts: ERPCustomerLinkedContactRead[];
  crm_deals: ERPCustomerLinkedDealRead[];
  crm_interactions: CRMInteractionRead[];
  projects?: ERPLinkedProjectRead[];
}

export interface ERPCustomerRead {
  id: string;
  organization_id: string;
  customer_code: string;
  name: string;
  email: string;
  phone: string;
  company_name: string;
  billing_address: string;
  tax_id: string;
  status: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ERPVendorRead {
  id: string;
  organization_id: string;
  vendor_code: string;
  name: string;
  email: string;
  phone: string;
  category: string;
  payment_terms: string;
  status: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ERPSaleRead {
  id: string;
  organization_id: string;
  reference_number: string;
  customer_id: string;
  customer_name: string;
  product_id: string | null;
  product_name: string | null;
  department_id: string | null;
  quantity: string;
  unit_price: string;
  total_amount: string;
  sale_date: string;
  status: string;
  financial_status: string;
  notes: string;
  created_at: string;
  linked_projects?: ERPLinkedProjectRead[];
}

export interface ERPPurchaseRead {
  id: string;
  organization_id: string;
  reference_number: string;
  vendor_id: string;
  vendor_name: string;
  product_id: string | null;
  product_name: string | null;
  department_id: string | null;
  quantity: string;
  unit_cost: string;
  total_amount: string;
  purchase_date: string;
  status: string;
  financial_status: string;
  notes: string;
  created_at: string;
}

export interface ERPOverviewSummary {
  products_count: number;
  customers_count: number;
  vendors_count: number;
  sales_count: number;
  sales_total: string;
  purchases_count: number;
  purchases_total: string;
  active_products_count?: number;
  active_customers_count?: number;
  unbilled_sales_count?: number;
  draft_sales_count?: number;
}

export interface CRMPipelineStageRead {
  id: string;
  pipeline_id: string;
  code: string;
  name: string;
  sort_order: number;
  is_won: boolean;
  is_lost: boolean;
}

export interface CRMPipelineRead {
  id: string;
  organization_id: string;
  name: string;
  is_default: boolean;
  stages: CRMPipelineStageRead[];
}

export interface CRMCompanyRead {
  id: string;
  organization_id: string;
  name: string;
  industry: string;
  website: string;
  email?: string;
  phone: string;
  erp_customer_id?: string | null;
  owner_user_id: string | null;
  owner_name: string | null;
  notes: string;
  created_at: string;
}

export interface CRMContactRead {
  id: string;
  organization_id: string;
  company_id: string | null;
  company_name: string | null;
  erp_customer_id: string | null;
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
  job_title: string;
  owner_user_id: string | null;
  owner_name: string | null;
  notes: string;
  created_at: string;
}

export interface CRMLeadRead {
  id: string;
  organization_id: string;
  full_name: string;
  email: string;
  phone: string;
  company_name: string;
  job_title?: string;
  source: string;
  status: string;
  owner_user_id: string | null;
  owner_name: string | null;
  notes: string;
  next_follow_up_at?: string | null;
  last_activity_at?: string | null;
  is_archived?: boolean;
  converted_at: string | null;
  converted_contact_id: string | null;
  converted_company_id: string | null;
  converted_erp_customer_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface CRMDealRead {
  id: string;
  organization_id: string;
  title: string;
  pipeline_id: string;
  stage_id: string;
  stage_code: string;
  stage_name: string;
  company_id: string | null;
  company_name: string | null;
  contact_id: string | null;
  contact_name: string | null;
  erp_customer_id?: string | null;
  product_id?: string | null;
  product_sku?: string | null;
  product_name?: string | null;
  warehouse_id?: string | null;
  warehouse_name?: string | null;
  product_quantity?: string | null;
  auto_reserve_on_win?: boolean;
  owner_user_id: string | null;
  owner_name: string | null;
  value_amount: string;
  currency: string;
  probability?: number;
  expected_close_date: string | null;
  status: string;
  lost_reason?: string;
  closed_at: string | null;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface CRMLeadConversionResponse {
  lead: CRMLeadRead;
  contact: CRMContactRead;
  company: CRMCompanyRead | null;
  erp_customer_id: string;
  deal?: CRMDealRead | null;
  already_converted: boolean;
}

export interface CRMInteractionRead {
  id: string;
  entity_type: string;
  entity_id: string;
  interaction_type: string;
  subject: string;
  body: string;
  actor_user_id: string | null;
  actor_name: string;
  occurred_at: string;
}

export interface CRMLeadDetailRead extends CRMLeadRead {
  interactions: CRMInteractionRead[];
  tasks: TaskRead[];
}

export interface CRMDealLinkedProjectRead {
  id: string;
  code: string;
  name: string;
  status: string;
  progress_percent: number;
}

export interface CRMDealLinkedReservationRead {
  id: string;
  product_id: string;
  product_sku: string;
  product_name: string;
  warehouse_id: string;
  warehouse_name: string;
  quantity: string;
  status: string;
  created_at: string;
}

export interface CRMDealDetailRead extends CRMDealRead {
  interactions: CRMInteractionRead[];
  tasks: TaskRead[];
  linked_project?: CRMDealLinkedProjectRead | null;
  linked_reservation?: CRMDealLinkedReservationRead | null;
}

export interface CRMContactDetailRead extends CRMContactRead {
  deals: CRMDealRead[];
  interactions: CRMInteractionRead[];
  tasks: TaskRead[];
}

export interface CRMCompanyDetailRead extends CRMCompanyRead {
  contacts: CRMContactRead[];
  deals: CRMDealRead[];
  interactions: CRMInteractionRead[];
  tasks: TaskRead[];
}

export interface CRMAnalyticsSummary {
  total_leads: number;
  new_leads?: number;
  qualified_leads: number;
  converted_leads: number;
  conversion_rate_percent?: string;
  open_deals_count: number;
  open_pipeline_value: string;
  won_deals_count: number;
  lost_deals_count?: number;
  won_deals_value: string;
  upcoming_followups_count?: number;
  overdue_followups_count?: number;
  stages: {
    stage_id: string;
    stage_name: string;
    deal_count: number;
    total_value: string;
  }[];
}

export interface CRMActivityFeedRead {
  recent_interactions: CRMInteractionRead[];
  upcoming_followups: TaskRead[];
  overdue_followups: TaskRead[];
}

export interface FinanceCategoryRead {
  id: string;
  organization_id: string;
  name: string;
  kind: string;
  is_system: boolean;
}

export interface FinanceTransactionRead {
  id: string;
  organization_id: string;
  kind: string;
  category_id: string | null;
  category_name: string | null;
  amount: string;
  currency: string;
  transaction_date: string;
  description: string;
  customer_id: string | null;
  customer_name: string | null;
  vendor_id: string | null;
  vendor_name: string | null;
  invoice_id: string | null;
  created_at: string;
}

export interface FinanceInvoiceItemRead {
  id: string;
  product_id: string | null;
  description: string;
  quantity: string;
  unit_price: string;
  tax_rate_percent: string;
  line_subtotal: string;
  line_tax: string;
  line_total: string;
}

export interface FinancePaymentRead {
  id: string;
  invoice_id: string;
  amount: string;
  payment_date: string;
  method: string;
  reference: string;
  notes: string;
  created_at: string;
}

export interface FinancePaymentHistoryRead extends FinancePaymentRead {
  invoice_number: string;
  customer_id: string;
  customer_name: string;
  currency: string;
}

export interface FinanceInvoiceRead {
  id: string;
  organization_id: string;
  invoice_number: string;
  customer_id: string;
  customer_name: string;
  erp_sale_id: string | null;
  issue_date: string;
  due_date: string;
  currency: string;
  status: string;
  payment_terms?: string;
  is_overdue: boolean;
  subtotal_amount: string;
  discount_amount: string;
  tax_amount: string;
  total_amount: string;
  amount_paid: string;
  balance_due: string;
  notes: string;
  sent_at?: string | null;
  void_reason?: string;
  voided_at?: string | null;
  created_at: string;
}

export interface FinanceInvoiceDetailRead extends FinanceInvoiceRead {
  items: FinanceInvoiceItemRead[];
  payments: FinancePaymentRead[];
}

export interface FinanceSummaryRead {
  total_income: string;
  total_expenses: string;
  net_operating_difference: string;
  total_invoiced: string;
  cash_received: string;
  outstanding_balance: string;
  paid_invoices_count: number;
  overdue_invoices_count: number;
  draft_invoices_count?: number;
  issued_invoices_count?: number;
  partially_paid_invoices_count?: number;
  void_invoices_count?: number;
  monthly_trends: {
    month: string;
    income: string;
    expense: string;
  }[];
}

export interface FinanceAgingBucketRead {
  bucket: string;
  invoices_count: number;
  total_balance: string;
}

export interface FinanceReceivablesCustomerSummary {
  customer_id: string;
  customer_name: string;
  customer_code: string;
  open_invoices_count: number;
  overdue_invoices_count: number;
  total_invoiced: string;
  amount_paid: string;
  outstanding_balance: string;
}

export interface FinanceReceivablesReportRead {
  as_of_date: string;
  total_invoiced: string;
  cash_received: string;
  outstanding_receivables: string;
  overdue_receivables: string;
  overdue_invoices_count: number;
  status_counts: Record<string, number>;
  aging_buckets: FinanceAgingBucketRead[];
  overdue_invoices: FinanceInvoiceRead[];
  customer_balances: FinanceReceivablesCustomerSummary[];
}

export interface ProjectMemberRead {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  project_role: "lead" | "contributor" | "viewer" | string;
  added_at: string;
}

export interface ProjectMilestoneRead {
  id: string;
  project_id: string;
  title: string;
  description: string;
  due_date: string | null;
  status: "open" | "completed" | string;
  owner_user_id?: string | null;
  owner_name?: string | null;
  is_overdue?: boolean;
  total_tasks?: number;
  completed_tasks?: number;
  completed_at: string | null;
  created_at: string;
  updated_at?: string | null;
}

export interface ProjectCommentRead {
  id: string;
  project_id: string;
  author_user_id: string | null;
  author_name: string;
  body: string;
  created_at: string;
  updated_at?: string | null;
  is_edited?: boolean;
}

export interface ProjectActivityRead {
  id: string;
  project_id: string;
  actor_user_id: string | null;
  actor_name: string;
  event_type: string;
  summary: string;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface ProjectLinkedInvoiceRead {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  currency: string;
  status: string;
  total_amount: string;
  amount_paid: string;
  balance_due: string;
  is_overdue: boolean;
}

export interface ProjectFinancialContextRead {
  currency: string;
  total_invoiced: string;
  total_paid: string;
  outstanding_balance: string;
  invoices: ProjectLinkedInvoiceRead[];
}

export interface ProjectRead {
  id: string;
  organization_id: string;
  code: string;
  name: string;
  description: string;
  status: string;
  priority?: string;
  owner_user_id: string | null;
  owner_name: string | null;
  customer_id: string | null;
  customer_name: string | null;
  source_deal_id?: string | null;
  source_deal_title?: string | null;
  erp_sale_id?: string | null;
  erp_sale_reference?: string | null;
  erp_sale_status?: string | null;
  erp_sale_financial_status?: string | null;
  start_date: string | null;
  target_end_date: string | null;
  total_tasks: number;
  completed_tasks: number;
  overdue_tasks: number;
  total_milestones: number;
  completed_milestones: number;
  overdue_milestones?: number;
  member_count?: number;
  is_delayed?: boolean;
  progress_percent: number;
  created_at: string;
  updated_at: string;
}

export interface ProjectDetailRead extends ProjectRead {
  members: ProjectMemberRead[];
  milestones: ProjectMilestoneRead[];
  tasks: TaskRead[];
  comments: ProjectCommentRead[];
  activities: ProjectActivityRead[];
  financial_context?: ProjectFinancialContextRead | null;
}

export interface ProjectOverviewMilestoneItem {
  id: string;
  project_id: string;
  project_code: string;
  project_name: string;
  title: string;
  due_date: string | null;
  status: string;
  is_overdue: boolean;
  owner_name?: string | null;
  total_tasks?: number;
  completed_tasks?: number;
}

export interface ProjectOverviewSummary {
  total_projects: number;
  planned_projects: number;
  active_projects: number;
  on_hold_projects: number;
  completed_projects: number;
  cancelled_projects: number;
  archived_projects: number;
  delayed_projects_count: number;
  my_projects_count: number;
  upcoming_deadlines_count: number;
  overdue_tasks_count: number;
  overdue_milestones_count: number;
  average_progress_percent: number;
  upcoming_milestones: ProjectOverviewMilestoneItem[];
  attention_projects: ProjectRead[];
  recent_activities: ProjectActivityRead[];
}

export interface TaskSummaryCounts {
  total: number;
  todo: number;
  in_progress: number;
  in_review: number;
  blocked?: number;
  completed: number;
  cancelled?: number;
  overdue: number;
  due_today?: number;
  upcoming?: number;
}

export interface TaskCompletionTrendPoint {
  date: string;
  completed: number;
}

export interface TaskDashboardSummary {
  counts: TaskSummaryCounts;
  my_open_count: number;
  my_due_today_count?: number;
  my_upcoming_count?: number;
  my_overdue_count?: number;
  my_blocked_count?: number;
  my_completed_count?: number;
  recent_tasks: TaskRead[];
  my_tasks?: TaskRead[];
  overdue_tasks?: TaskRead[];
  completion_trend?: TaskCompletionTrendPoint[];
}

export interface DashboardMilestoneItem {
  id: string;
  project_id: string;
  project_code: string;
  project_name: string;
  title: string;
  due_date: string | null;
  status: string;
}

export interface ProjectDashboardSummary {
  total_projects: number;
  planned_projects?: number;
  active_projects: number;
  on_hold_projects?: number;
  completed_projects: number;
  cancelled_projects?: number;
  delayed_projects_count?: number;
  overdue_tasks_count: number;
  overdue_milestones_count?: number;
  average_progress_percent: number;
  recent_projects: ProjectRead[];
  upcoming_milestones?: DashboardMilestoneItem[];
}

export interface CRMDashboardHighlights {
  followups_due_count: number;
  recent_leads: CRMLeadRead[];
  recent_deals: CRMDealRead[];
  recent_interactions: CRMInteractionRead[];
}

export interface FinanceDashboardHighlights {
  recent_transactions: FinanceTransactionRead[];
  outstanding_invoices: FinanceInvoiceRead[];
}

export interface DashboardAttentionItem {
  id: string;
  kind: string;
  severity: "danger" | "warning" | "info" | string;
  module_code: string;
  title: string;
  subtitle: string;
  meta: string;
  href: string;
  due_at?: string | null;
}

export interface DashboardActivityItem {
  id: string;
  event: string;
  entity_type: string;
  entity_label: string;
  actor_name: string;
  outcome: string;
  module_code: string;
  href: string | null;
  created_at: string;
}

export interface DashboardSummaryRead {
  organization_id: string;
  date_from: string | null;
  date_to: string | null;
  tasks: TaskDashboardSummary | null;
  erp: ERPOverviewSummary | null;
  crm: CRMAnalyticsSummary | null;
  crm_highlights?: CRMDashboardHighlights | null;
  finance: FinanceSummaryRead | null;
  finance_highlights?: FinanceDashboardHighlights | null;
  projects: ProjectDashboardSummary | null;
  attention_items?: DashboardAttentionItem[];
  recent_activity?: DashboardActivityItem[];
}
