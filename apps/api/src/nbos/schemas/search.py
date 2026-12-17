"""Global tenant-scoped search response schemas."""

from __future__ import annotations

from pydantic import BaseModel


class SearchResultItem(BaseModel):
    id: str
    entity_type: str
    module_code: str
    title: str
    subtitle: str = ""
    badge: str = ""
    href: str


class SearchResultGroup(BaseModel):
    group_key: str
    label: str
    items: list[SearchResultItem]


class GlobalSearchResponse(BaseModel):
    query: str
    total: int
    groups: list[SearchResultGroup]
