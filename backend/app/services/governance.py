"""Governance service: UU PDP PII masking, Inter-OPD Data Sharing Policies, and Audit Trail."""

from __future__ import annotations

import json
import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import AuditLog, CanonicalRecord, DataSharingPolicy


def mask_id(raw_id: str) -> str:
    val = (raw_id or "").strip()
    if not val:
        return ""
    if re.fullmatch(r"\d{12,18}", val):
        return f"{val[:6]}******{val[-4:]}"
    if len(val) >= 8 and any(ch.isdigit() for ch in val):
        return f"{val[:4]}****{val[-3:]}"
    return val


def mask_person_name(raw_name: str, is_person: bool = True) -> str:
    val = (raw_name or "").strip()
    if not val or not is_person:
        return val
    parts = val.split()
    masked_parts = []
    for p in parts:
        if len(p) <= 2:
            masked_parts.append(p[0] + "*")
        else:
            masked_parts.append(p[:3] + "*" * min(4, len(p) - 3))
    return " ".join(masked_parts)


def log_audit(
    db: Session,
    *,
    actor_role: str,
    actor_agency: str,
    target_agency: str,
    action_type: str,
    resource_summary: str,
    pii_masked: bool = True,
    record_count: int = 0,
    status: str = "SUCCESS",
) -> AuditLog:
    entry = AuditLog(
        actor_role=actor_role,
        actor_agency=actor_agency,
        target_agency=target_agency,
        action_type=action_type,
        resource_summary=resource_summary,
        pii_masked=pii_masked,
        record_count=record_count,
        status=status,
    )
    db.add(entry)
    db.flush()
    return entry


def simulate_inter_opd_exchange(
    db: Session,
    *,
    consumer_agency: str,
    provider_agency: str,
    kecamatan_code: str | None = None,
    limit: int = 6,
    override_masking_demo: bool | None = None,
) -> dict[str, Any]:
    policy = db.execute(
        select(DataSharingPolicy).where(
            DataSharingPolicy.provider_agency == provider_agency,
            DataSharingPolicy.consumer_agency == consumer_agency,
        )
    ).scalar_one_or_none()

    if not policy or not policy.is_active:
        log_audit(
            db,
            actor_role="API_GATEWAY_CLIENT",
            actor_agency=consumer_agency,
            target_agency=provider_agency,
            action_type="API_EXCHANGE_DENIED",
            resource_summary=f"Permintaan data {provider_agency} oleh {consumer_agency} ditolak (tidak ada kebijakan aktif)",
            pii_masked=True,
            record_count=0,
            status="DENIED",
        )
        db.commit()
        return {
            "allowed": False,
            "status": "DENIED",
            "reason": f"Tidak ada Data Sharing Policy aktif dari {provider_agency} ke {consumer_agency}.",
            "policy": None,
            "pii_masked": True,
            "record_count": 0,
            "records": [],
        }

    effective_masked = policy.pii_masked if override_masking_demo is None else override_masking_demo
    allowed_fields = json.loads(policy.allowed_fields_json or "[]")

    stmt = select(CanonicalRecord).where(CanonicalRecord.agency_code == provider_agency)
    if kecamatan_code:
        stmt = stmt.where(CanonicalRecord.kecamatan_code == kecamatan_code)
    stmt = stmt.order_by(CanonicalRecord.id.desc()).limit(limit)
    rows = db.execute(stmt).scalars().all()

    payload_records = []
    for r in rows:
        is_pii_domain = r.record_type in ("POPULATION", "SOCIAL_AID")
        entity_id_val = r.entity_id_masked if (effective_masked and is_pii_domain) else r.entity_id_raw
        entity_name_val = r.entity_name_masked if (effective_masked and is_pii_domain) else r.entity_name_raw
        full_obj = {
            "record_id": r.id,
            "provider_agency": r.agency_code,
            "kecamatan_code": r.kecamatan_code,
            "kecamatan_name": r.kecamatan_name,
            "kelurahan_name": r.kelurahan_name,
            "entity_id": entity_id_val,
            "entity_name": entity_name_val,
            "address": "*** (Disamarkan UU PDP)" if (effective_masked and is_pii_domain) else r.address,
            "indicator_name": r.indicator_name,
            "metric_value": r.metric_value,
            "severity_level": r.severity_level,
            "status_label": r.status_label,
            "recorded_at": r.recorded_at,
        }
        if allowed_fields:
            filtered = {k: v for k, v in full_obj.items() if k in allowed_fields or k in ("record_id", "provider_agency")}
        else:
            filtered = full_obj
        payload_records.append(filtered)

    log_audit(
        db,
        actor_role="API_GATEWAY_CLIENT",
        actor_agency=consumer_agency,
        target_agency=provider_agency,
        action_type="API_EXCHANGE_READ",
        resource_summary=(
            f"Pertukaran API {policy.dataset_scope} dari {provider_agency} -> {consumer_agency} "
            f"({'PII Tersamar' if effective_masked else 'Akses Penuh Terotorisasi'})"
        ),
        pii_masked=effective_masked,
        record_count=len(payload_records),
        status="SUCCESS",
    )
    db.commit()

    return {
        "allowed": True,
        "status": "AUTHORIZED",
        "policy": {
            "id": policy.id,
            "provider_agency": policy.provider_agency,
            "consumer_agency": policy.consumer_agency,
            "dataset_scope": policy.dataset_scope,
            "pii_masked": policy.pii_masked,
            "effective_masked": effective_masked,
            "purpose": policy.purpose,
            "allowed_fields": allowed_fields,
        },
        "pii_masked": effective_masked,
        "record_count": len(payload_records),
        "records": payload_records,
    }

