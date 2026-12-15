"""Project Management Pydantic schemas."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, Field

from nbos.schemas.tasks import TaskPriority, TaskRead

ProjectStatus = Literal["planned", "active", "on_hold", "completed", "archived"]
ProjectRole = Literal["lead", "contributor", "viewer"]


class ProjectCreate(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=32)
    name: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=4000)
    status: ProjectStatus = "active"
    owner_user_id: uuid.UUID | None = None
    customer_id: uuid.UUID | None = None
    start_date: date | None = None
    target_end_date: date | None = None


class ProjectUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = Field(default=None, max_length=4000)
    status: ProjectStatus | None = None
    owner_user_id: uuid.UUID | None = None
    start_date: date | None = None
    target_end_date: date | None = None


class ProjectMemberAdd(BaseModel):
    user_id: uuid.UUID
    project_role: ProjectRole = "contributor"


class ProjectMemberRead(BaseModel):
    id: uuid.UUID
    user_id: uuid.UUID
    full_name: str
    email: str
    project_role: str
    added_at: datetime


class ProjectMilestoneCreate(BaseModel):
    title: str = Field(min_length=2, max_length=180)
    description: str = Field(default="", max_length=2000)
    due_date: date | None = None


class ProjectMilestoneUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=180)
    status: Literal["open", "completed"] | None = None
    due_date: date | None = None


class ProjectMilestoneRead(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    title: str
    description: str
    due_date: date | None
    status: str
    completed_at: datetime | None
    created_at: datetime


class ProjectCommentCreate(BaseModel):
    body: str = Field(min_length=1, max_length=4000)


class ProjectCommentRead(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    author_user_id: uuid.UUID | None
    author_name: str
    body: str
    created_at: datetime


class ProjectActivityRead(BaseModel):
    id: uuid.UUID
    project_id: uuid.UUID
    actor_user_id: uuid.UUID | None
    actor_name: str
    event_type: str
    summary: str
    metadata_json: dict[str, Any]
    created_at: datetime


class ProjectTaskCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)
    priority: TaskPriority = "medium"
    due_at: datetime | None = None
    assignee_user_id: uuid.UUID | None = None
    milestone_id: uuid.UUID | None = None


class ProjectRead(BaseModel):
    id: uuid.UUID
    organization_id: uuid.UUID
    code: str
    name: str
    description: str
    status: str
    owner_user_id: uuid.UUID | None
    owner_name: str | None
    customer_id: uuid.UUID | None
    customer_name: str | None
    start_date: date | None
    target_end_date: date | None
    total_tasks: int
    completed_tasks: int
    overdue_tasks: int
    total_milestones: int
    completed_milestones: int
    progress_percent: int
    created_at: datetime
    updated_at: datetime


class ProjectDetailRead(ProjectRead):
    members: list[ProjectMemberRead]
    milestones: list[ProjectMilestoneRead]
    tasks: list[TaskRead]
    comments: list[ProjectCommentRead]
    activities: list[ProjectActivityRead]
