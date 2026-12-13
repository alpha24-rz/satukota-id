"""Deterministic realistic Kota Makassar seeder loading baseline OPD CSVs from /datasets."""

from __future__ import annotations

import csv
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .config import AGENCIES_MASTER, DATASETS_DIR, KECAMATAN_BY_CODE, KECAMATAN_BY_NAME
from .models import (
    Agency,
    AuditLog,
    CanonicalRecord,
    DataConflict,
    DataSharingPolicy,
    IngestionJob,
    McpCallLog,
    User,
)
from .services.auth import hash_password
from .services.conflict_detector import recompute_agency_quality
from .services.governance import log_audit, mask_id, mask_person_name

DEFAULT_DEMO_PASSWORD = "makassar2026"

DEFAULT_USERS_MASTER: list[dict[str, str | None]] = [
    {
        "username": "walidata",
        "full_name": "Tim Walidata Makassar",
        "title": "Koordinator Satu Data (Diskominfo & Bappeda)",
        "role": "WALIDATA",
        "agency_code": None,
    },
    {
        "username": "opd.capil",
        "full_name": "Operator SIAK Disdukcapil",
        "title": "Dinas Kependudukan & Pencatatan Sipil",
        "role": "OPD_OPERATOR",
        "agency_code": "DISDUKCAPIL",
    },
    {
        "username": "opd.dinsos",
        "full_name": "Operator Verval Dinsos",
        "title": "Dinas Sosial Kota Makassar",
        "role": "OPD_OPERATOR",
        "agency_code": "DINSOS",
    },
    {
        "username": "opd.dinkes",
        "full_name": "Operator Surveilans Dinkes",
        "title": "Dinas Kesehatan Kota Makassar",
        "role": "OPD_OPERATOR",
        "agency_code": "DINKES",
    },
    {
        "username": "opd.pu",
        "full_name": "Operator Drainase Dinas PU",
        "title": "Dinas Pekerjaan Umum Kota Makassar",
        "role": "OPD_OPERATOR",
        "agency_code": "PU",
    },
    {
        "username": "opd.dlh",
        "full_name": "Operator Persampahan DLH",
        "title": "Dinas Lingkungan Hidup Kota Makassar",
        "role": "OPD_OPERATOR",
        "agency_code": "DLH",
    },
]


def ensure_default_users(db: Session) -> int:
    """Ensure the 6 default accounts (1 Walidata + 5 OPD Operators) exist without wiping existing accounts."""
    created = 0
    for spec in DEFAULT_USERS_MASTER:
        existing = db.execute(
            select(User).where(User.username == spec["username"])
        ).scalar_one_or_none()
        if existing is None:
            db.add(
                User(
                    username=str(spec["username"]),
                    full_name=str(spec["full_name"]),
                    title=str(spec["title"]),
                    password_hash=hash_password(DEFAULT_DEMO_PASSWORD),
                    role=str(spec["role"]),
                    agency_code=spec["agency_code"],
                    is_active=True,
                )
            )
            created += 1
    if created:
        db.commit()
    return created


def _ts(hours_ago: int) -> datetime:
    return datetime.now(timezone.utc) - timedelta(hours=hours_ago)


def _read_csv(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as f:
        return [
            {k.strip(): (v.strip() if isinstance(v, str) else "") for k, v in row.items() if k}
            for row in csv.DictReader(f)
        ]


def _resolve_kec_meta(name_or_code: str) -> dict:
    val = (name_or_code or "").strip()
    if val in KECAMATAN_BY_CODE:
        return KECAMATAN_BY_CODE[val]
    low = val.lower()
    if low in KECAMATAN_BY_NAME:
        return KECAMATAN_BY_NAME[low]
    for km in KECAMATAN_BY_CODE.values():
        if low in km["aliases"]:
            return km
    return KECAMATAN_BY_CODE["737111"]


def seed_initial_data(
    db: Session,
    force_reset: bool = False,
    empty_start: bool = True,
) -> dict[str, int]:
    ensure_default_users(db)
    if not force_reset:
        existing = db.execute(select(Agency)).scalars().first()
        if existing is not None:
            return {"skipped": 1}

    # Clear operational tables while preserving SystemSetting (keeps Google Colab URL intact!)
    db.execute(delete(DataConflict))
    db.execute(delete(CanonicalRecord))
    db.execute(delete(IngestionJob))
    db.execute(delete(DataSharingPolicy))
    db.execute(delete(AuditLog))
    db.execute(delete(McpCallLog))
    db.execute(delete(Agency))
    db.flush()

    # 1. Seed 5 Makassar OPDs (all empty by default, or 3 baseline connected if empty_start=False)
    for meta in AGENCIES_MASTER:
        connected = (not empty_start) and (meta["code"] in ("PU", "DLH", "DISDUKCAPIL"))
        db.add(
            Agency(
                code=meta["code"],
                name=meta["name"],
                short_name=meta["short_name"],
                domain=meta["domain"],
                color=meta["color"],
                description=meta["description"],
                sync_status="CONNECTED" if connected else "PENDING_SYNC",
                last_synced_at=_ts(2) if connected else None,
            )
        )
    db.flush()

    # Always seed the 6 SPBE + UU PDP Inter-OPD Data Sharing Policies
    policies = [
        DataSharingPolicy(
            provider_agency="DISDUKCAPIL",
            consumer_agency="DINSOS",
            dataset_scope="Verifikasi Status Kependudukan (SIAK)",
            pii_masked=True,
            allowed_fields_json=json.dumps(
                ["kecamatan_code", "kecamatan_name", "kelurahan_name", "entity_id", "entity_name", "status_label", "recorded_at"]
            ),
            purpose="Validasi kelayakan penerima bantuan sosial DTSEN (Desil 1-5) & deteksi warga pindah/meninggal sesuai UU PDP",
            is_active=True,
        ),
        DataSharingPolicy(
            provider_agency="DISDUKCAPIL",
            consumer_agency="DINKES",
            dataset_scope="Agregasi Kependudukan per Kelurahan",
            pii_masked=True,
            allowed_fields_json=json.dumps(
                ["kecamatan_code", "kecamatan_name", "kelurahan_name", "entity_id", "status_label", "recorded_at"]
            ),
            purpose="Pemetaan cakupan layanan Puskesmas & surveilans epidemiologi",
            is_active=True,
        ),
        DataSharingPolicy(
            provider_agency="PU",
            consumer_agency="DINKES",
            dataset_scope="Titik Drainase Tersumbat & Genangan",
            pii_masked=False,
            allowed_fields_json=json.dumps(
                ["kecamatan_code", "kecamatan_name", "kelurahan_name", "entity_id", "entity_name", "address", "severity_level", "status_label", "recorded_at"]
            ),
            purpose="Deteksi dini korelasi genangan air terhadap lonjakan kasus DBD dan diare",
            is_active=True,
        ),
        DataSharingPolicy(
            provider_agency="DLH",
            consumer_agency="PU",
            dataset_scope="Beban TPS & Titik Tumpukan Sampah",
            pii_masked=False,
            allowed_fields_json=json.dumps(
                ["kecamatan_code", "kecamatan_name", "kelurahan_name", "entity_id", "entity_name", "metric_value", "severity_level", "status_label"]
            ),
            purpose="Koordinasi pencegahan penyumbatan saluran drainase oleh sampah TPS",
            is_active=True,
        ),
        DataSharingPolicy(
            provider_agency="DINSOS",
            consumer_agency="BAPPEDA",
            dataset_scope="Penerima Bansos DTSEN Desil 1-5 (PII Tersamar)",
            pii_masked=True,
            allowed_fields_json=json.dumps(
                ["kecamatan_code", "kecamatan_name", "kelurahan_name", "entity_id", "entity_name", "indicator_name", "status_label", "recorded_at"]
            ),
            purpose="Perencanaan anggaran pengentasan kemiskinan & program prioritas Wali Kota",
            is_active=True,
        ),
        DataSharingPolicy(
            provider_agency="DINKES",
            consumer_agency="BAPPEDA",
            dataset_scope="Surveilans DBD, Diare & Stunting per Kecamatan",
            pii_masked=False,
            allowed_fields_json=json.dumps(
                ["kecamatan_code", "kecamatan_name", "kelurahan_name", "entity_name", "metric_value", "severity_level", "status_label", "recorded_at"]
            ),
            purpose="Integrasi data kesehatan lingkungan dalam dashboard eksekutif kota",
            is_active=True,
        ),
    ]
    db.add_all(policies)

    if empty_start:
        for meta in AGENCIES_MASTER:
            recompute_agency_quality(db, meta["code"])
        log_audit(
            db,
            actor_role="SYSTEM_ORCHESTRATOR",
            actor_agency="DISKOMINFO",
            target_agency="SATUKOTA_DATA_HUB",
            action_type="CLEAN_RESET",
            resource_summary="Workspace dibersihkan (0/5 OPD terhubung). Siap menerima unggahan CSV/JSON dari tiap OPD.",
            pii_masked=True,
            record_count=0,
            status="SUCCESS",
        )
        db.commit()
        return {"agencies": 5, "records": 0, "policies": len(policies)}

    # Load baseline CSV datasets from /datasets
    pu_csv = _read_csv(DATASETS_DIR / "pu_drainase_banjir_makassar.csv")
    dlh_csv = _read_csv(DATASETS_DIR / "dlh_tps_persampahan_makassar.csv")
    capil_csv = _read_csv(DATASETS_DIR / "disdukcapil_siak_makassar.csv")

    # 2. Seed initial Ingestion Jobs for the 3 already-connected OPDs
    pu_job = IngestionJob(
        job_code="JOB-PU-SEED01",
        agency_code="PU",
        source_type="API_PUSH",
        filename="pu_drainase_banjir_makassar.csv",
        raw_row_count=len(pu_csv),
        mapped_row_count=len(pu_csv),
        normalized_wilayah_count=4,
        conflicts_created=1,
        schema_mapping_json=json.dumps(
            {
                "kode_aset_pu": "entity_id",
                "kd_wil": "kecamatan",
                "kel_lokasi": "kelurahan",
                "ruas_lokasi": "entity_name",
                "panjang_rusak_m": "metric_value",
                "tingkat_kerusakan": "severity_level",
                "status_saluran": "status_label",
            }
        ),
        ai_engine_used="Initial Sync (Satu Data Makassar)",
        latency_ms=42.5,
        status="COMPLETED",
        created_at=_ts(4),
    )
    dlh_job = IngestionJob(
        job_code="JOB-DLH-SEED01",
        agency_code="DLH",
        source_type="CSV_UPLOAD",
        filename="dlh_tps_persampahan_makassar.csv",
        raw_row_count=len(dlh_csv),
        mapped_row_count=len(dlh_csv),
        normalized_wilayah_count=3,
        conflicts_created=0,
        schema_mapping_json=json.dumps(
            {
                "id_tps": "entity_id",
                "nm_kec": "kecamatan",
                "kel_area": "kelurahan",
                "nama_tps": "entity_name",
                "beban_kapasitas_pct": "metric_value",
                "kapasitas_ton": "secondary_metric",
                "status_angkut": "status_label",
            }
        ),
        ai_engine_used="Initial Sync (Satu Data Makassar)",
        latency_ms=38.2,
        status="COMPLETED",
        created_at=_ts(3),
    )
    capil_job = IngestionJob(
        job_code="JOB-CAPIL-SEED01",
        agency_code="DISDUKCAPIL",
        source_type="API_PUSH",
        filename="disdukcapil_siak_makassar.csv",
        raw_row_count=len(capil_csv),
        mapped_row_count=len(capil_csv),
        normalized_wilayah_count=0,
        conflicts_created=0,
        schema_mapping_json=json.dumps(
            {
                "nik": "entity_id",
                "nama_lengkap": "entity_name",
                "alamat_ktp": "address",
                "kecamatan": "kecamatan",
                "kelurahan": "kelurahan",
                "status_kependudukan": "status_label",
            }
        ),
        ai_engine_used="Initial Sync (Satu Data Makassar)",
        latency_ms=31.0,
        status="COMPLETED",
        created_at=_ts(2),
    )
    db.add_all([pu_job, dlh_job, capil_job])
    db.flush()

    # 3. Seed PU Infrastructure & Drainage Data (40 rows across 15 Kecamatan)
    pu_records: list[CanonicalRecord] = []
    for row in pu_csv:
        km = _resolve_kec_meta(row.get("kd_wil", ""))
        lat = float(row["lat_y"]) if row.get("lat_y") else km["lat"] + 0.0018
        lng = float(row["lon_x"]) if row.get("lon_x") else km["lng"] - 0.0014
        rec = CanonicalRecord(
            agency_code="PU",
            job_id=pu_job.id,
            record_type="INFRASTRUCTURE",
            kecamatan_code=km["code"],
            kecamatan_name=km["name"],
            kelurahan_name=row.get("kel_lokasi", ""),
            entity_id_raw=row.get("kode_aset_pu", ""),
            entity_id_masked=row.get("kode_aset_pu", ""),
            entity_name_raw=row.get("ruas_lokasi", ""),
            entity_name_masked=row.get("ruas_lokasi", ""),
            address=row.get("ruas_lokasi", ""),
            indicator_name=row.get("jenis_infrastruktur", "Drainase"),
            metric_value=float(row.get("panjang_rusak_m") or 0),
            severity_level=(row.get("tingkat_kerusakan") or "SEDANG").upper(),
            status_label=row.get("status_saluran", "Normal"),
            latitude=lat,
            longitude=lng,
            notes=row.get("catatan_lapangan", ""),
            recorded_at=row.get("tgl_update", "2026-12-10"),
        )
        db.add(rec)
        pu_records.append(rec)

    # 4. Seed DLH Waste & TPS Data (35 rows across 15 Kecamatan)
    for idx, row in enumerate(dlh_csv):
        km = _resolve_kec_meta(row.get("nm_kec", ""))
        offset = ((idx % 5) - 2) * 0.0011
        db.add(
            CanonicalRecord(
                agency_code="DLH",
                job_id=dlh_job.id,
                record_type="ENVIRONMENT",
                kecamatan_code=km["code"],
                kecamatan_name=km["name"],
                kelurahan_name=row.get("kel_area", ""),
                entity_id_raw=row.get("id_tps", ""),
                entity_id_masked=row.get("id_tps", ""),
                entity_name_raw=row.get("nama_tps", ""),
                entity_name_masked=row.get("nama_tps", ""),
                address=row.get("nama_tps", ""),
                indicator_name="Beban Kapasitas TPS (%)",
                metric_value=float(row.get("beban_kapasitas_pct") or 0),
                secondary_metric=float(row.get("kapasitas_ton") or 0),
                severity_level=(row.get("tingkat_risiko") or "SEDANG").upper(),
                status_label=row.get("status_angkut", "Terjadwal"),
                latitude=round(km["lat"] - 0.0016 + offset, 5),
                longitude=round(km["lng"] + 0.0017 - offset, 5),
                notes=row.get("ket_operasional", ""),
                recorded_at=row.get("tgl_rekam", "2026-12-10"),
            )
        )

    # 5. Seed DISDUKCAPIL Authoritative Citizen Registry (50 rows including MENINGGAL & PINDAH KELUAR)
    for idx, row in enumerate(capil_csv):
        km = _resolve_kec_meta(row.get("kecamatan", ""))
        nik = row.get("nik", "")
        nama = row.get("nama_lengkap", "")
        status = row.get("status_kependudukan", "AKTIF")
        offset = ((idx % 7) - 3) * 0.0009
        db.add(
            CanonicalRecord(
                agency_code="DISDUKCAPIL",
                job_id=capil_job.id,
                record_type="POPULATION",
                kecamatan_code=km["code"],
                kecamatan_name=km["name"],
                kelurahan_name=row.get("kelurahan", ""),
                entity_id_raw=nik,
                entity_id_masked=mask_id(nik),
                entity_name_raw=nama,
                entity_name_masked=mask_person_name(nama, is_person=True),
                address=row.get("alamat_ktp", ""),
                indicator_name="Status Kependudukan SIAK",
                severity_level="RENDAH" if status.upper() == "AKTIF" else "TINGGI",
                status_label=status,
                latitude=round(km["lat"] + offset, 5),
                longitude=round(km["lng"] - offset, 5),
                notes=row.get("no_dokumen_ket", ""),
                recorded_at=row.get("tgl_pembaruan", "2026-12-10"),
            )
        )
    db.flush()

    # 6. Seed 1 initial baseline anomaly so Walidata sees immediate context before Dinsos sync
    db.add(
        DataConflict(
            conflict_code="CNF-WIL-INIT01",
            conflict_type="WILAYAH_ANOMALY",
            severity="SEDANG",
            agency_a_code="PU",
            agency_b_code="DLH",
            record_a_id=pu_records[0].id if pu_records else None,
            record_b_id=None,
            similarity_score=0.89,
            kecamatan_code="737112",
            kecamatan_name="Manggala",
            summary="Perbedaan kode wilayah lama pada dataset Drainase PU ('7371-MGL') vs kode BPS DLH ('737112') di Kel. Antang telah ditandai untuk pembaruan sistem sumber.",
            detail_comparison_json=json.dumps(
                {
                    "record_a": {
                        "agency": "Dinas PU",
                        "raw_wilayah_code": "7371-MGL",
                        "kelurahan": "Antang",
                        "entity": "Drainase Primer Perumnas Antang Blok 6-10",
                    },
                    "record_b": {
                        "agency": "DLH (Standar BPS)",
                        "bps_code": "737112",
                        "kecamatan": "Manggala",
                        "kelurahan": "Antang",
                    },
                    "ai_explanation": "AI Wilayah Alignment menormalisasi otomatis '7371-MGL' ke kode resmi BPS 737112 (Manggala) dengan confidence 97%.",
                },
                ensure_ascii=False,
            ),
            resolution_status="OPEN",
        )
    )

    # Recompute quality scores for all 5 OPDs
    for meta in AGENCIES_MASTER:
        recompute_agency_quality(db, meta["code"])

    total_seeded = len(pu_csv) + len(dlh_csv) + len(capil_csv)

    # Initial Audit Logs
    log_audit(
        db,
        actor_role="SYSTEM_ORCHESTRATOR",
        actor_agency="DISKOMINFO",
        target_agency="SATUKOTA_DATA_HUB",
        action_type="INITIAL_BOOTSTRAP",
        resource_summary=(
            f"Inisialisasi Makassar Unified Data Hub dari /datasets: "
            f"PU ({len(pu_csv)}), DLH ({len(dlh_csv)}), Disdukcapil ({len(capil_csv)}) terhubung; "
            f"Dinkes & Dinsos menunggu sinkronisasi."
        ),
        pii_masked=True,
        record_count=total_seeded,
        status="SUCCESS",
    )
    log_audit(
        db,
        actor_role="API_GATEWAY_CLIENT",
        actor_agency="PU",
        target_agency="DLH",
        action_type="API_EXCHANGE_READ",
        resource_summary="Pertukaran API Beban TPS & Titik Tumpukan Sampah dari DLH -> PU (Akses Operasional Terotorisasi)",
        pii_masked=False,
        record_count=len(dlh_csv),
        status="SUCCESS",
    )

    db.add_all(
        [
            McpCallLog(
                caller="SATUKOTA_HUB",
                tool_name="list_makassar_agencies",
                arguments_json="{}",
                result_summary=f"5 OPD dimuat ({total_seeded} baris baseline): PU, DLH, Disdukcapil aktif; Dinkes & Dinsos menunggu sync",
                status="SUCCESS",
                latency_ms=14.2,
                created_at=_ts(1),
            ),
            McpCallLog(
                caller="SATUKOTA_HUB",
                tool_name="detect_budget_vs_field_gaps",
                arguments_json='{"min_risk_score": 60}',
                result_summary="Terdeteksi kesenjangan serapan Dinas PU (43,2%) vs kondisi drainase kritis Manggala & Panakkukang",
                status="SUCCESS",
                latency_ms=19.8,
                created_at=_ts(1),
            ),
        ]
    )

    db.commit()
    return {"agencies": 5, "records": total_seeded, "policies": len(policies)}
