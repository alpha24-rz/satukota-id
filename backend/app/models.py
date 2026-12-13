"""SQLAlchemy 2.0 ORM models for SATUKOTA AI Makassar Unified Data Hub."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from .database import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class Agency(Base):
    __tablename__ = "agencies"

    code: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    short_name: Mapped[str] = mapped_column(String(64), nullable=False)
    domain: Mapped[str] = mapped_column(String(32), nullable=False)
    color: Mapped[str] = mapped_column(String(16), default="#2563eb")
    description: Mapped[str] = mapped_column(Text, default="")
    sync_status: Mapped[str] = mapped_column(String(32), default="PENDING_SYNC")
    data_quality_score: Mapped[float] = mapped_column(Float, default=0.0)
    completeness_score: Mapped[float] = mapped_column(Float, default=0.0)
    consistency_score: Mapped[float] = mapped_column(Float, default=0.0)
    timeliness_score: Mapped[float] = mapped_column(Float, default=0.0)
    total_records: Mapped[int] = mapped_column(Integer, default=0)
    last_synced_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class IngestionJob(Base):
    __tablename__ = "ingestion_jobs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    job_code: Mapped[str] = mapped_column(String(48), unique=True, index=True)
    agency_code: Mapped[str] = mapped_column(String(32), index=True)
    source_type: Mapped[str] = mapped_column(String(32), default="CSV_UPLOAD")
    filename: Mapped[str] = mapped_column(String(255), default="")
    raw_row_count: Mapped[int] = mapped_column(Integer, default=0)
    mapped_row_count: Mapped[int] = mapped_column(Integer, default=0)
    normalized_wilayah_count: Mapped[int] = mapped_column(Integer, default=0)
    conflicts_created: Mapped[int] = mapped_column(Integer, default=0)
    schema_mapping_json: Mapped[str] = mapped_column(Text, default="{}")
    ai_engine_used: Mapped[str] = mapped_column(String(120), default="Fallback Lokal")
    latency_ms: Mapped[float] = mapped_column(Float, default=0.0)
    status: Mapped[str] = mapped_column(String(32), default="COMPLETED")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class CanonicalRecord(Base):
    __tablename__ = "canonical_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    agency_code: Mapped[str] = mapped_column(String(32), index=True)
    job_id: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    record_type: Mapped[str] = mapped_column(String(32), index=True)
    kecamatan_code: Mapped[str] = mapped_column(String(16), index=True)
    kecamatan_name: Mapped[str] = mapped_column(String(64), index=True)
    kelurahan_name: Mapped[str] = mapped_column(String(64), default="")
    entity_id_raw: Mapped[str] = mapped_column(String(128), default="")
    entity_id_masked: Mapped[str] = mapped_column(String(128), default="")
    entity_name_raw: Mapped[str] = mapped_column(String(200), default="")
    entity_name_masked: Mapped[str] = mapped_column(String(200), default="")
    address: Mapped[str] = mapped_column(Text, default="")
    indicator_name: Mapped[str] = mapped_column(String(128), default="")
    metric_value: Mapped[float | None] = mapped_column(Float, nullable=True)
    secondary_metric: Mapped[float | None] = mapped_column(Float, nullable=True)
    severity_level: Mapped[str] = mapped_column(String(32), default="SEDANG")
    status_label: Mapped[str] = mapped_column(String(64), default="AKTIF")
    latitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    longitude: Mapped[float | None] = mapped_column(Float, nullable=True)
    notes: Mapped[str] = mapped_column(Text, default="")
    raw_attributes_json: Mapped[str] = mapped_column(Text, default="{}")
    recorded_at: Mapped[str] = mapped_column(String(32), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class DataConflict(Base):
    __tablename__ = "data_conflicts"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    conflict_code: Mapped[str] = mapped_column(String(48), unique=True, index=True)
    conflict_type: Mapped[str] = mapped_column(String(48), index=True)
    severity: Mapped[str] = mapped_column(String(16), index=True)
    agency_a_code: Mapped[str] = mapped_column(String(32), index=True)
    agency_b_code: Mapped[str] = mapped_column(String(32), index=True)
    record_a_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    record_b_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    similarity_score: Mapped[float] = mapped_column(Float, default=0.0)
    kecamatan_code: Mapped[str] = mapped_column(String(16), default="")
    kecamatan_name: Mapped[str] = mapped_column(String(64), default="")
    summary: Mapped[str] = mapped_column(Text, default="")
    detail_comparison_json: Mapped[str] = mapped_column(Text, default="{}")
    resolution_status: Mapped[str] = mapped_column(String(32), default="OPEN", index=True)
    steward_note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class DataSharingPolicy(Base):
    __tablename__ = "data_sharing_policies"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    provider_agency: Mapped[str] = mapped_column(String(32), index=True)
    consumer_agency: Mapped[str] = mapped_column(String(32), index=True)
    dataset_scope: Mapped[str] = mapped_column(String(64), nullable=False)
    pii_masked: Mapped[bool] = mapped_column(Boolean, default=True)
    allowed_fields_json: Mapped[str] = mapped_column(Text, default="[]")
    purpose: Mapped[str] = mapped_column(Text, default="")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_role: Mapped[str] = mapped_column(String(48), default="OPERATOR_OPD")
    actor_agency: Mapped[str] = mapped_column(String(32), default="DISKOMINFO")
    target_agency: Mapped[str] = mapped_column(String(32), default="DATA_HUB")
    action_type: Mapped[str] = mapped_column(String(48), index=True)
    resource_summary: Mapped[str] = mapped_column(Text, default="")
    pii_masked: Mapped[bool] = mapped_column(Boolean, default=True)
    record_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(24), default="SUCCESS")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class SystemSetting(Base):
    __tablename__ = "system_settings"

    key: Mapped[str] = mapped_column(String(64), primary_key=True)
    value: Mapped[str] = mapped_column(Text, default="")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class McpCallLog(Base):
    __tablename__ = "mcp_call_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    caller: Mapped[str] = mapped_column(String(48), default="MCP_CLIENT")
    tool_name: Mapped[str] = mapped_column(String(64), index=True)
    arguments_json: Mapped[str] = mapped_column(Text, default="{}")
    result_summary: Mapped[str] = mapped_column(Text, default="")
    status: Mapped[str] = mapped_column(String(24), default="SUCCESS")
    latency_ms: Mapped[float] = mapped_column(Float, default=0.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(140), nullable=False)
    title: Mapped[str] = mapped_column(String(160), default="")
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[str] = mapped_column(String(32), index=True, nullable=False)  # WALIDATA | OPD_OPERATOR
    agency_code: Mapped[str | None] = mapped_column(String(32), nullable=True, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


