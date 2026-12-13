"""Cross-OPD Conflict Detection & Agency Data Quality Scorer."""

from __future__ import annotations

import json
import uuid
from difflib import SequenceMatcher
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import MAKASSAR_BBOX
from ..models import Agency, CanonicalRecord, DataConflict
from .ai_client import ai_client, normalize_person_name


def _conflict_code(prefix: str) -> str:
    return f"CNF-{prefix}-{uuid.uuid4().hex[:6].upper()}"


def _make_entity_signature(rec: CanonicalRecord) -> str:
    id_hint = rec.entity_id_raw[-4:] if len(rec.entity_id_raw) >= 4 else rec.entity_id_raw
    return f"{rec.entity_name_raw} | {rec.kelurahan_name} {rec.kecamatan_name} | {rec.kecamatan_code}-{id_hint}"


def detect_conflicts_for_records(
    db: Session,
    agency_code: str,
    new_records: list[CanonicalRecord],
) -> list[DataConflict]:
    created: list[DataConflict] = []

    # 1. Geo Anomaly Detection (coordinates outside Makassar bbox)
    for rec in new_records:
        if rec.latitude is not None and rec.longitude is not None:
            out_lat = not (MAKASSAR_BBOX["lat_min"] <= rec.latitude <= MAKASSAR_BBOX["lat_max"])
            out_lng = not (MAKASSAR_BBOX["lng_min"] <= rec.longitude <= MAKASSAR_BBOX["lng_max"])
            if out_lat or out_lng:
                c = DataConflict(
                    conflict_code=_conflict_code("GEO"),
                    conflict_type="GEO_ANOMALY",
                    severity="SEDANG",
                    agency_a_code=agency_code,
                    agency_b_code="MASTER_GEO_BPS",
                    record_a_id=rec.id,
                    record_b_id=None,
                    similarity_score=0.0,
                    kecamatan_code=rec.kecamatan_code,
                    kecamatan_name=rec.kecamatan_name,
                    summary=(
                        f"Koordinat ({rec.latitude}, {rec.longitude}) pada '{rec.entity_name_raw}' "
                        f"berada di luar batas geografis Kota Makassar."
                    ),
                    detail_comparison_json=json.dumps(
                        {
                            "record_a": {
                                "agency": agency_code,
                                "entity": rec.entity_name_raw,
                                "kecamatan": rec.kecamatan_name,
                                "coordinate": f"{rec.latitude}, {rec.longitude}",
                            },
                            "record_b": {
                                "agency": "MASTER_GEO_BPS",
                                "expected_bbox": "Lat [-5.35..-4.95], Lng [119.25..119.65]",
                            },
                            "ai_explanation": "Validasi spasial otomatis mendeteksi anomali titik GPS.",
                        },
                        ensure_ascii=False,
                    ),
                )
                db.add(c)
                created.append(c)

    # 2. Bidirectional Cross-OPD Entity Resolution: DINSOS <-> DISDUKCAPIL (works in ANY upload order!)
    if agency_code in ("DINSOS", "DISDUKCAPIL"):
        if agency_code == "DINSOS":
            dinsos_batch = new_records
            capil_batch = (
                db.execute(select(CanonicalRecord).where(CanonicalRecord.agency_code == "DISDUKCAPIL"))
                .scalars()
                .all()
            )
        else:
            dinsos_batch = (
                db.execute(select(CanonicalRecord).where(CanonicalRecord.agency_code == "DINSOS"))
                .scalars()
                .all()
            )
            capil_batch = new_records

        if dinsos_batch and capil_batch:
            left_sigs = [_make_entity_signature(r) for r in dinsos_batch]
            right_sigs = [_make_entity_signature(r) for r in capil_batch]
            resolved = ai_client.resolve_entities(
                left_entities=left_sigs,
                right_entities=right_sigs,
                threshold=0.66,
            )
            matches = resolved.get("entity_matches", [])
            engine_used = resolved.get("engine", "AI")

            for m in matches:
                if not m.get("is_match"):
                    continue
                dinsos_rec = dinsos_batch[m["left_index"]]
                capil_rec = capil_batch[m["right_index"]]
                capil_status = capil_rec.status_label.upper()
                dinsos_status = dinsos_rec.status_label.upper()
                is_dinsos_active = "AKTIF" in dinsos_status and "NONAKTIF" not in dinsos_status

                if ("MENINGGAL" in capil_status or "PINDAH" in capil_status) and is_dinsos_active:
                    existing = db.execute(
                        select(DataConflict).where(
                            DataConflict.conflict_type == "STATUS_MISMATCH",
                            DataConflict.record_a_id == dinsos_rec.id,
                            DataConflict.record_b_id == capil_rec.id,
                        )
                    ).scalar_one_or_none()
                    if existing:
                        continue

                    sim_pct = round(float(m["similarity"]) * 100, 1)
                    c = DataConflict(
                        conflict_code=_conflict_code("MIS"),
                        conflict_type="STATUS_MISMATCH",
                        severity="KRITIS",
                        agency_a_code="DINSOS",
                        agency_b_code="DISDUKCAPIL",
                        record_a_id=dinsos_rec.id,
                        record_b_id=capil_rec.id,
                        similarity_score=float(m["similarity"]),
                        kecamatan_code=dinsos_rec.kecamatan_code,
                        kecamatan_name=dinsos_rec.kecamatan_name,
                        summary=(
                            f"Konflik Bansos vs Kependudukan di Kec. {dinsos_rec.kecamatan_name}: "
                            f"{dinsos_rec.entity_name_masked} masih '{dinsos_rec.status_label}' di Dinsos "
                            f"({dinsos_rec.indicator_name}), padahal berstatus '{capil_rec.status_label}' di Disdukcapil."
                        ),
                        detail_comparison_json=json.dumps(
                            {
                                "record_a": {
                                    "agency": "Dinas Sosial (DTSEN Desil 1-5)",
                                    "entity_id_masked": dinsos_rec.entity_id_masked,
                                    "entity_name_masked": dinsos_rec.entity_name_masked,
                                    "entity_name_demo": dinsos_rec.entity_name_raw,
                                    "kecamatan": dinsos_rec.kecamatan_name,
                                    "kelurahan": dinsos_rec.kelurahan_name,
                                    "address": dinsos_rec.address,
                                    "program": dinsos_rec.indicator_name,
                                    "status": dinsos_rec.status_label,
                                    "recorded_at": dinsos_rec.recorded_at,
                                },
                                "record_b": {
                                    "agency": "Disdukcapil (Data Kependudukan)",
                                    "entity_id_masked": capil_rec.entity_id_masked,
                                    "entity_name_masked": capil_rec.entity_name_masked,
                                    "entity_name_demo": capil_rec.entity_name_raw,
                                    "kecamatan": capil_rec.kecamatan_name,
                                    "kelurahan": capil_rec.kelurahan_name,
                                    "address": capil_rec.address,
                                    "status": capil_rec.status_label,
                                    "notes": capil_rec.notes,
                                    "recorded_at": capil_rec.recorded_at,
                                },
                                "ai_explanation": (
                                    f"AI Entity Resolution ({engine_used}) mencocokkan entitas lintas-OPD dengan skor {sim_pct}% "
                                    f"(semantik={round(m.get('semantic_similarity', 0)*100)}%, fuzzy={round(m.get('fuzzy_similarity', 0)*100)}%) "
                                    f"meskipun terdapat perbedaan penulisan nama/alamat."
                                ),
                            },
                            ensure_ascii=False,
                        ),
                    )
                    db.add(c)
                    created.append(c)
            if agency_code == "DISDUKCAPIL" and created:
                recompute_agency_quality(db, "DINSOS")

    if agency_code == "DINSOS":

        # 3. Internal Near-Duplicate Active Aid Detection inside DINSOS
        seen_pairs: set[tuple[int, int]] = set()
        if len(new_records) >= 2:
            for i in range(len(new_records)):
                for j in range(i + 1, len(new_records)):
                    r1, r2 = new_records[i], new_records[j]
                    if r1.kecamatan_code != r2.kecamatan_code:
                        continue
                    # Fast candidate pre-filter before calling remote/local AI entity resolver
                    same_id = bool(r1.entity_id_raw.strip() and r1.entity_id_raw.strip() == r2.entity_id_raw.strip())
                    name_sim = SequenceMatcher(
                        None,
                        normalize_person_name(r1.entity_name_raw),
                        normalize_person_name(r2.entity_name_raw),
                    ).ratio()
                    if not same_id and name_sim < 0.55:
                        continue
                    sig1 = _make_entity_signature(r1)
                    sig2 = _make_entity_signature(r2)
                    res = ai_client.resolve_entities(
                        left_entities=[sig1],
                        right_entities=[sig2],
                        threshold=0.72,
                    )
                    match = (res.get("entity_matches") or [None])[0]
                    if match and match.get("is_match") and (r1.id, r2.id) not in seen_pairs:
                        seen_pairs.add((r1.id, r2.id))
                        sim_pct = round(float(match["similarity"]) * 100, 1)
                        c = DataConflict(
                            conflict_code=_conflict_code("DUP"),
                            conflict_type="ENTITY_DUPLICATE",
                            severity="TINGGI",
                            agency_a_code="DINSOS",
                            agency_b_code="DINSOS",
                            record_a_id=r1.id,
                            record_b_id=r2.id,
                            similarity_score=float(match["similarity"]),
                            kecamatan_code=r1.kecamatan_code,
                            kecamatan_name=r1.kecamatan_name,
                            summary=(
                                f"Dugaan Penerima Bantuan Ganda di Kec. {r1.kecamatan_name}: "
                                f"{r1.entity_name_masked} ({r1.indicator_name}) sangat mirip ({sim_pct}%) "
                                f"dengan {r2.entity_name_masked} ({r2.indicator_name})."
                            ),
                            detail_comparison_json=json.dumps(
                                {
                                    "record_a": {
                                        "agency": "Dinas Sosial (Baris #1)",
                                        "entity_id_masked": r1.entity_id_masked,
                                        "entity_name_masked": r1.entity_name_masked,
                                        "entity_name_demo": r1.entity_name_raw,
                                        "kelurahan": r1.kelurahan_name,
                                        "address": r1.address,
                                        "program": r1.indicator_name,
                                        "status": r1.status_label,
                                    },
                                    "record_b": {
                                        "agency": "Dinas Sosial (Baris #2)",
                                        "entity_id_masked": r2.entity_id_masked,
                                        "entity_name_masked": r2.entity_name_masked,
                                        "entity_name_demo": r2.entity_name_raw,
                                        "kelurahan": r2.kelurahan_name,
                                        "address": r2.address,
                                        "program": r2.indicator_name,
                                        "status": r2.status_label,
                                    },
                                    "ai_explanation": (
                                        f"Terdeteksi kemiripan identitas & alamat sebesar {sim_pct}% pada dua baris DTSEN "
                                        f"dalam kecamatan yang sama meskipun ejaan nama/NIK sedikit berbeda."
                                    ),
                                },
                                ensure_ascii=False,
                            ),
                        )
                        db.add(c)
                        created.append(c)

    db.flush()
    return created


def recompute_agency_quality(db: Session, agency_code: str) -> Agency | None:
    agency = db.get(Agency, agency_code)
    if not agency:
        return None
    records = (
        db.execute(select(CanonicalRecord).where(CanonicalRecord.agency_code == agency_code))
        .scalars()
        .all()
    )
    agency.total_records = len(records)
    if not records:
        agency.sync_status = "PENDING_SYNC"
        agency.data_quality_score = 0.0
        agency.completeness_score = 0.0
        agency.consistency_score = 0.0
        agency.timeliness_score = 0.0
        db.flush()
        return agency

    # Completeness: % of key fields populated
    filled_ratios = []
    for r in records:
        fields = [r.kecamatan_code, r.kelurahan_name, r.entity_name_raw, r.status_label, r.recorded_at]
        filled_ratios.append(sum(1 for f in fields if str(f or "").strip()) / len(fields))
    completeness = round((sum(filled_ratios) / len(filled_ratios)) * 100, 1)

    # Consistency: penalized by open conflicts involving this agency
    open_conflicts = (
        db.execute(
            select(DataConflict).where(
                DataConflict.resolution_status == "OPEN",
                (DataConflict.agency_a_code == agency_code) | (DataConflict.agency_b_code == agency_code),
            )
        )
        .scalars()
        .all()
    )
    penalty = min(38.0, len(open_conflicts) * 7.5)
    consistency = round(max(55.0, 98.0 - penalty), 1)

    # Timeliness: high if recently synced
    timeliness = 96.0 if agency.last_synced_at else 72.0

    quality = round(completeness * 0.35 + consistency * 0.40 + timeliness * 0.25, 1)
    agency.completeness_score = completeness
    agency.consistency_score = consistency
    agency.timeliness_score = timeliness
    agency.data_quality_score = quality
    agency.sync_status = "NEEDS_REVIEW" if len(open_conflicts) >= 3 else "CONNECTED"
    db.flush()
    return agency

