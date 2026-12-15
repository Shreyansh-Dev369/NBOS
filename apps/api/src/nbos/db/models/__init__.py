"""ORM model registry export (imported by Alembic env.py)."""

from nbos.db.base import Base
from nbos.db.models.crm import (
    CRMCompany,
    CRMContact,
    CRMDeal,
    CRMInteraction,
    CRMLead,
    CRMPipeline,
    CRMPipelineStage,
)
from nbos.db.models.erp import (
    ERPCustomer,
    ERPDepartment,
    ERPInventoryMovement,
    ERPProduct,
    ERPPurchaseRecord,
    ERPSaleRecord,
    ERPVendor,
)
from nbos.db.models.identity import (
    Invitation,
    Membership,
    Organization,
    Permission,
    Role,
    RolePermission,
    User,
    UserSession,
)
from nbos.db.models.integrations_ai import (
    AIExecutionRecord,
    AIKnowledgeChunk,
    AIKnowledgeSource,
    IntegrationConfig,
)
from nbos.db.models.platform import (
    AuditEvent,
    BusinessRecord,
    ModuleDefinition,
    Notification,
    OrganizationModule,
)
from nbos.db.models.tasks import (
    Task,
    TaskActivity,
    TaskComment,
    TaskDependency,
    TaskLabel,
    TaskLabelLink,
)

__all__ = [
    "AIExecutionRecord",
    "AIKnowledgeChunk",
    "AIKnowledgeSource",
    "AuditEvent",
    "Base",
    "BusinessRecord",
    "CRMCompany",
    "CRMContact",
    "CRMDeal",
    "CRMInteraction",
    "CRMLead",
    "CRMPipeline",
    "CRMPipelineStage",
    "ERPCustomer",
    "ERPDepartment",
    "ERPInventoryMovement",
    "ERPProduct",
    "ERPPurchaseRecord",
    "ERPSaleRecord",
    "ERPVendor",
    "IntegrationConfig",
    "Invitation",
    "Membership",
    "ModuleDefinition",
    "Notification",
    "Organization",
    "OrganizationModule",
    "Permission",
    "Role",
    "RolePermission",
    "Task",
    "TaskActivity",
    "TaskComment",
    "TaskDependency",
    "TaskLabel",
    "TaskLabelLink",
    "User",
    "UserSession",
]
