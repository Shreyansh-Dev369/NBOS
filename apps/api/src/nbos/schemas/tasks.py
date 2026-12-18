"""Task Management Pydantic request/response schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Any, Literal

from pydantic import BaseModel, Field

TaskStatus = Literal[
    "todo", "in_progress", "in_review", "blocked", "completed", "cancelled"
]
TaskPriority = Literal["low", "medium", "high", "urgent"]
RecurrenceRule = Literal["daily", "weekly", "monthly"]


class TaskLabelCreate(BaseModel):
    name: str = Field(min_length=1, max_length=48)
    color: str = Field(default="neutral", min_length=2, max_length=24)


class TaskLabelRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    name: str
    color: str
    created_at: datetime


class TaskCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=8000)
    status: TaskStatus = "todo"
    priority: TaskPriority = "medium"
    start_date: date | None = None
    due_at: datetime | None = None
    estimated_hours: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=6, decimal_places=2
    )
    assignee_user_id: uuid.UUID | None = None
    project_id: uuid.UUID | None = None
    milestone_id: uuid.UUID | None = None
    parent_task_id: uuid.UUID | None = None
    label_ids: list[uuid.UUID] = Field(default_factory=list)
    source_module: str = Field(default="tasks", min_length=2, max_length=48)
    source_entity_type: str = Field(default="", max_length=64)
    source_entity_id: uuid.UUID | None = None
    recurrence_rule: RecurrenceRule | None = None


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=8000)
    status: TaskStatus | None = None
    priority: TaskPriority | None = None
    start_date: date | None = None
    clear_start_date: bool = False
    due_at: datetime | None = None
    clear_due_at: bool = False
    estimated_hours: Decimal | None = Field(
        default=None, ge=Decimal("0.00"), max_digits=6, decimal_places=2
    )
    clear_estimated_hours: bool = False
    assignee_user_id: uuid.UUID | None = None
    unassign: bool = False
    project_id: uuid.UUID | None = None
    clear_project: bool = False
    milestone_id: uuid.UUID | None = None
    clear_milestone: bool = False
    parent_task_id: uuid.UUID | None = None
    clear_parent_task: bool = False
    label_ids: list[uuid.UUID] | None = None
    recurrence_rule: RecurrenceRule | None = None
    clear_recurrence: bool = False


class TaskCommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class TaskCommentUpdate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class TaskCommentRead(BaseModel):
    id: uuid.UUID
    task_id: uuid.UUID
    author_user_id: uuid.UUID | None
    author_name: str
    body: str
    created_at: datetime
    updated_at: datetime | None = None
    is_edited: bool = False


class TaskActivityRead(BaseModel):
    id: uuid.UUID
    task_id: uuid.UUID
    actor_user_id: uuid.UUID | None
    actor_name: str
    event_type: str
    summary: str
    metadata_json: dict[str, Any]
    created_at: datetime


class TaskDependencyCreate(BaseModel):
    depends_on_task_id: uuid.UUID


class TaskBlockingSummary(BaseModel):
    dependency_id: uuid.UUID
    depends_on_task_id: uuid.UUID
    title: str
    status: str


class TaskBlocksSummary(BaseModel):
    dependency_id: uuid.UUID
    task_id: uuid.UUID
    title: str
    status: str


class TaskRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    title: str
    description: str
    status: str
    priority: str
    start_date: date | None = None
    due_at: datetime | None
    completed_at: datetime | None
    estimated_hours: Decimal | None = None
    assignee_user_id: uuid.UUID | None
    assignee_name: str | None
    created_by_user_id: uuid.UUID | None
    creator_name: str | None = None
    source_module: str
    source_entity_type: str
    source_entity_id: uuid.UUID | None
    project_id: uuid.UUID | None = None
    project_code: str | None = None
    project_name: str | None = None
    milestone_id: uuid.UUID | None = None
    milestone_title: str | None = None
    parent_task_id: uuid.UUID | None = None
    parent_task_title: str | None = None
    subtask_count: int = 0
    completed_subtask_count: int = 0
    is_blocked_by_dependencies: bool = False
    is_due_soon: bool = False
    recurrence_rule: str | None
    is_overdue: bool
    labels: list[TaskLabelRead]
    created_at: datetime
    updated_at: datetime


class TaskDetailRead(TaskRead):
    comments: list[TaskCommentRead]
    activities: list[TaskActivityRead]
    blocked_by: list[TaskBlockingSummary]
    blocks: list[TaskBlocksSummary] = Field(default_factory=list)
    subtasks: list[TaskRead] = Field(default_factory=list)


class TaskSummaryCounts(BaseModel):
    total: int
    todo: int
    in_progress: int
    in_review: int
    blocked: int = 0
    completed: int
    cancelled: int = 0
    overdue: int
    due_today: int = 0
    upcoming: int = 0


class TaskListResponse(BaseModel):
    items: list[TaskRead]
    total: int
    limit: int
    offset: int
    summary: TaskSummaryCounts


class TaskNotificationSyncResponse(BaseModel):
    notifications_created: int
