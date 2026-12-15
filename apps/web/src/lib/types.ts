export interface UserSummary {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  created_at: string;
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

export interface AIKnowledgeSourceRead {
  id: string;
  organization_id: string;
  title: string;
  source_type: string;
  status: string;
  required_permission: string;
  chunk_count: number;
  metadata_json: Record<string, unknown>;
  created_at: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}
