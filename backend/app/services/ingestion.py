"""Ingestion pipeline: parse raw OPD CSV/JSON, run AI Schema Mapping preview, and commit to Canonical Store."""

from __future__ import annotations

import csv
import io
import json
import time
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from ..config import AGENCIES_BY_CODE, CANONICAL_FIELDS, KECAMATAN_BY_CODE
from ..models import Agency, CanonicalRecord, IngestionJob
from .ai_client import ai_client
from .conflict_detector import detect_conflicts_for_records, recompute_agency_quality
from .governance import log_audit, mask_id, mask_person_name


def parse_uploaded_table(filename: str, content_bytes: bytes) -> tuple[list[str], list[dict[str, Any]]]:
    text = content_bytes.decode("utf-8-sig", errors="replace").strip()
    if not text:
        return [], []

    if filename.lower().endswith(".json") or text.startswith("[") or text.startswith("{"):
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            rows = parsed.get("records") or parsed.get("data") or [parsed]
        else:
            rows = parsed
        headers = list(rows[0].keys()) if rows else []
        cleaned_rows = [{str(k): ("" if v is None else str(v)) for k, v in r.items()} for r in rows]
        return headers, cleaned_rows

    # Detect comma vs semicolon CSV delimiter
    sample_line = text.splitlines()[0]
    delimiter = ";" if sample_line.count(";") > sample_line.count(",") else ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    headers = [h.strip() for h in (reader.fieldnames or []) if h and h.strip()]
    rows = []
    for raw_row in reader:
        cleaned = {
            k.strip(): (v.strip() if isinstance(v, str) else "")
            for k, v in raw_row.items()
            if k and k.strip()
        }
        if any(cleaned.values()):
            rows.append(cleaned)
    return headers, rows


def preview_schema_mapping(agency_code: str, filename: str, content_bytes: bytes) -> dict[str, Any]:
    headers, rows = parse_uploaded_table(filename, content_bytes)
    col_payload = []
    for h in headers:
        samples = [r.get(h, "") for r in rows[:6] if str(r.get(h, "")).strip()]
        col_payload.append({"column_name": h, "sample_values": samples[:5]})

    ai_resp = ai_client.map_schema(col_payload)
    mappings = ai_resp.get("mappings", [])

    # Deduplicate greedy target field collisions only if needed while keeping high-confidence matches
    used_targets: set[str] = set()
    for m in sorted(mappings, key=lambda x: x["confidence"], reverse=True):
        if m["target_field"] in used_targets:
            for alt in m.get("top_3", []):
                if alt["field"] not in used_targets and alt["confidence"] >= 0.45:
                    m["target_field"] = alt["field"]
                    m["target_label"] = alt["label"]
                    m["confidence"] = alt["confidence"]
                    break
        used_targets.add(m["target_field"])

    return {
        "agency_code": agency_code,
        "filename": filename,
        "row_count": len(rows),
        "headers": headers,
        "ai_engine": ai_resp.get("engine", "AI"),
        "latency_ms": ai_resp.get("latency_ms", 0.0),
        "suggested_mappings": mappings,
        "canonical_fields": [
            {"field": k, "label": v["label"]} for k, v in CANONICAL_FIELDS.items()
        ],
        "preview_rows": rows[:8],
        "all_rows": rows,
    }


def _to_float(val: Any) -> float | None:
    s = str(val or "").strip().replace(",", ".")
    if not s:
        return None
    try:
        return float(s)
    except ValueError:
        return None


def commit_ingestion(
    db: Session,
    *,
    agency_code: str,
    filename: str,
    rows: list[dict[str, Any]],
    mapping: dict[str, str],
    source_type: str = "CSV_UPLOAD",
    actor_role: str = "OPERATOR_OPD",
    actor_agency: str | None = None,
) -> dict[str, Any]:
    t0 = time.perf_counter()
    agency_meta = AGENCIES_BY_CODE.get(agency_code)
    if not agency_meta:
        raise ValueError(f"OPD tidak dikenal: {agency_code}")

    # Reverse mapping: canonical_field -> source_column
    rev: dict[str, str] = {}
    for src_col, target_field in mapping.items():
        if target_field and target_field != "IGNORE" and target_field not in rev:
            rev[target_field] = src_col

    raw_wilayah_list = [str(r.get(rev.get("kecamatan", ""), "")).strip() for r in rows]
    wil_resp = ai_client.resolve_entities(wilayah_values=raw_wilayah_list)
    wil_resolved = wil_resp.get("wilayah", [])
    engine_used = wil_resp.get("engine", ai_client.get_status()["engine_label"])

    normalized_examples: list[dict[str, Any]] = []
    normalized_count = 0
    for w in wil_resolved:
        if w.get("normalized"):
            normalized_count += 1
            if len(normalized_examples) < 8:
                normalized_examples.append(
                    {
                        "raw": w["raw_value"],
                        "standardized": f"{w['kecamatan_name']} ({w['kecamatan_code']})",
                        "confidence": w["confidence"],
                    }
                )

    job = IngestionJob(
        job_code=f"JOB-{agency_code}-{uuid.uuid4().hex[:6].upper()}",
        agency_code=agency_code,
        source_type=source_type,
        filename=filename,
        raw_row_count=len(rows),
        mapped_row_count=0,
        normalized_wilayah_count=normalized_count,
        conflicts_created=0,
        schema_mapping_json=json.dumps(mapping, ensure_ascii=False),
        ai_engine_used=engine_used,
        status="PROCESSING",
    )
    db.add(job)
    db.flush()

    record_type = agency_meta["domain"]
    is_pii_domain = record_type in ("POPULATION", "SOCIAL_AID")
    new_records: list[CanonicalRecord] = []

    for idx, row in enumerate(rows):
        wil = wil_resolved[idx] if idx < len(wil_resolved) else {"kecamatan_code": "737111", "kecamatan_name": "Panakkukang"}
        kec_code = wil["kecamatan_code"]
        kec_name = wil["kecamatan_name"]
        kec_meta = KECAMATAN_BY_CODE.get(kec_code, {"lat": -5.1476, "lng": 119.4327})

        raw_id = str(row.get(rev.get("entity_id", ""), "")).strip() or f"{agency_code}-{job.id}-{idx+1:03d}"
        kel_name = str(row.get(rev.get("kelurahan", ""), "")).strip()
        address = str(row.get(rev.get("address", ""), "")).strip()
        indicator = str(row.get(rev.get("indicator_name", ""), "")).strip() or agency_meta["short_name"]
        raw_name = (
            str(row.get(rev.get("entity_name", ""), "")).strip()
            or address
            or f"Entitas {agency_code} #{idx+1}"
        )
        metric_val = _to_float(row.get(rev.get("metric_value", "")))
        sec_metric = _to_float(row.get(rev.get("secondary_metric", "")))
        severity = str(row.get(rev.get("severity_level", ""), "")).strip() or "SEDANG"
        status_label = str(row.get(rev.get("status_label", ""), "")).strip() or "AKTIF"
        lat = _to_float(row.get(rev.get("latitude", "")))
        lng = _to_float(row.get(rev.get("longitude", "")))
        recorded_at = str(row.get(rev.get("recorded_at", ""), "")).strip() or datetime.now(timezone.utc).strftime("%Y-%m-%d")
        notes = str(row.get(rev.get("notes", ""), "")).strip()

        # Assign kecamatan centroid with slight deterministic offset if lat/lng absent
        if lat is None or lng is None:
            offset = ((idx % 7) - 3) * 0.0022
            lat = round(float(kec_meta["lat"]) + offset, 5)
            lng = round(float(kec_meta["lng"]) - offset * 0.8, 5)

        rec = CanonicalRecord(
            agency_code=agency_code,
            job_id=job.id,
            record_type=record_type,
            kecamatan_code=kec_code,
            kecamatan_name=kec_name,
            kelurahan_name=kel_name,
            entity_id_raw=raw_id,
            entity_id_masked=mask_id(raw_id) if is_pii_domain else raw_id,
            entity_name_raw=raw_name,
            entity_name_masked=mask_person_name(raw_name, is_person=is_pii_domain),
            address=address,
            indicator_name=indicator,
            metric_value=metric_val,
            secondary_metric=sec_metric,
            severity_level=severity.upper(),
            status_label=status_label,
            latitude=lat,
            longitude=lng,
            notes=notes,
            raw_attributes_json=json.dumps(row, ensure_ascii=False),
            recorded_at=recorded_at,
        )
        db.add(rec)
        new_records.append(rec)

    db.flush()

    # Run automated cross-OPD conflict detection
    conflicts = detect_conflicts_for_records(db, agency_code, new_records)

    # Update agency status & quality metrics
    agency = db.get(Agency, agency_code)
    if agency:
        agency.last_synced_at = datetime.now(timezone.utc)
        recompute_agency_quality(db, agency_code)

    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
    job.mapped_row_count = len(new_records)
    job.conflicts_created = len(conflicts)
    job.latency_ms = elapsed_ms
    job.status = "COMPLETED"

    log_audit(
        db,
        actor_role=actor_role,
        actor_agency=actor_agency or agency_code,
        target_agency="SATUKOTA_DATA_HUB",
        action_type="OPD_DATA_SYNC",
        resource_summary=(
            f"Sinkronisasi {len(new_records)} baris dari {filename} ({agency_code}) via {engine_used}; "
            f"{normalized_count} wilayah dinormalisasi, {len(conflicts)} konflik terdeteksi."
        ),
        pii_masked=is_pii_domain,
        record_count=len(new_records),
        status="SUCCESS",
    )
    db.commit()

    return {
        "job_code": job.job_code,
        "agency_code": agency_code,
        "filename": filename,
        "mapped_row_count": len(new_records),
        "normalized_wilayah_count": normalized_count,
        "normalized_examples": normalized_examples,
        "conflicts_created": len(conflicts),
        "conflict_summaries": [
            {
                "conflict_code": c.conflict_code,
                "conflict_type": c.conflict_type,
                "severity": c.severity,
                "summary": c.summary,
            }
            for c in conflicts
        ],
        "ai_engine_used": engine_used,
        "latency_ms": elapsed_ms,
    }

