"""Pydantic v2 request and response schemas for SATUKOTA AI."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class LoginRequest(BaseModel):
    username: str = Field(..., min_length=2, max_length=64)
    password: str = Field(..., min_length=4, max_length=128)


class CommitIngestionRequest(BaseModel):
    agency_code: str
    filename: str = "upload.csv"
    source_type: str = "CSV_UPLOAD"
    mapping: dict[str, str]
    rows: list[dict[str, Any]]


class ConflictResolutionRequest(BaseModel):
    resolution_status: str = Field(..., pattern="^(OPEN|VERIFIED_SYNCED|SENT_TO_OPD|DISMISSED)$")
    steward_note: str = ""
    actor_agency: str = "DISKOMINFO"


class SemanticSearchQuery(BaseModel):
    query: str = Field(..., min_length=2, max_length=300)
    top_k: int = Field(default=6, ge=1, le=15)


class ExchangeSimulationRequest(BaseModel):
    consumer_agency: str
    provider_agency: str
    kecamatan_code: str | None = None
    limit: int = Field(default=6, ge=1, le=20)
    override_masking_demo: bool | None = None


class PolicyUpdateRequest(BaseModel):
    pii_masked: bool | None = None
    is_active: bool | None = None


class ColabUrlRequest(BaseModel):
    colab_url: str = ""


class McpToolCallRequest(BaseModel):
    tool_name: str
    arguments: dict[str, Any] = Field(default_factory=dict)
    caller: str = "WEB_INSPECTOR"


