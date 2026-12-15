"""MCP Tool Registry, Live Executor, and Audit Logger shared between Web Inspector & SIMPUL MCP Server."""

from __future__ import annotations

import json
import time
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import AGENCIES_BY_CODE, KECAMATAN_BY_CODE, SAMPLE_FILES_DIR
from ..models import AuditLog, DataConflict, DataSharingPolicy, McpCallLog
from .ai_client import ai_client
from .conflict_detector import recompute_agency_quality
from .correlator import build_kecamatan_profiles, run_cross_opd_semantic_search
from .emonev import build_emonev_unified_dashboard, detect_budget_vs_field_gaps
from .governance import log_audit, simulate_inter_opd_exchange
from .ingestion import commit_ingestion, preview_schema_mapping

MCP_TOOL_MANIFEST: dict[str, Any] = {
    "server_name": "simpul-makassar-mcp",
    "version": "1.0.0",
    "protocol": "Model Context Protocol (MCP)",
    "description": "Standar konektor AI & interoperabilitas data lintas 5 OPD Kota Makassar (PU, DLH, Disdukcapil, Dinkes, Dinsos) + E-Monev dengan proteksi UU PDP.",
    "tools": [
        {
            "name": "list_makassar_agencies",
            "description": "Mengambil daftar 5 OPD Kota Makassar beserta status keterhubungan data hub, skor kualitas data, dan ringkasan serapan E-Monev.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "sync_status": {
                        "type": "string",
                        "description": "Filter status sinkronisasi opsional: ALL, CONNECTED, PENDING_SYNC, atau NEEDS_REVIEW.",
                        "enum": ["ALL", "CONNECTED", "PENDING_SYNC", "NEEDS_REVIEW"],
                    }
                },
                "required": [],
            },
        },
        {
            "name": "get_emonev_summary",
            "description": "Mengambil ringkasan E-Monev Kota Makassar (APBD, DPA, realisasi keuangan/fisik/kinerja, peringkat SKPD, dan status integrasi lintas-OPD).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "tahun": {
                        "type": "integer",
                        "description": "Tahun penganggaran (2024, 2025, atau 2026).",
                        "default": 2026,
                    }
                },
                "required": [],
            },
        },
        {
            "name": "map_opd_schema",
            "description": "Menjalankan AI Semantic Schema Mapping untuk memetakan kolom CSV/JSON mentah dari OPD tertentu ke Skema Kanonik Satu Data Makassar.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "agency_code": {
                        "type": "string",
                        "description": "Kode OPD sumber: DINKES, DINSOS, PU, DLH, atau DISDUKCAPIL.",
                        "enum": ["DINKES", "DINSOS", "PU", "DLH", "DISDUKCAPIL"],
                    },
                    "use_sample": {
                        "type": "boolean",
                        "description": "Jika true, memuat file CSV mentah sampel resmi milik OPD tersebut.",
                        "default": True,
                    },
                },
                "required": ["agency_code"],
            },
        },
        {
            "name": "sync_opd_dataset",
            "description": "Menyinkronkan dataset mentah OPD ke SIMPUL Data Hub: menjalankan AI Schema Mapping, normalisasi 15 kecamatan BPS Makassar, dan deteksi konflik otomatis.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "agency_code": {
                        "type": "string",
                        "description": "Kode OPD yang akan disinkronkan: DINKES, DINSOS, PU, atau DLH.",
                        "enum": ["DINKES", "DINSOS", "PU", "DLH"],
                    }
                },
                "required": ["agency_code"],
            },
        },
        {
            "name": "get_kecamatan_360",
            "description": "Mengambil profil terpadu 360 derajat satu kecamatan di Kota Makassar (anggaran paket E-Monev + drainase PU + TPS DLH + DBD Dinkes + bansos & konflik Dinsos-Capil).",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "kecamatan": {
                        "type": "string",
                        "description": "Nama kecamatan (mendukung typo seperti Panakukang/Manggalaa) atau kode BPS 6 digit (mis. 737112).",
                    }
                },
                "required": ["kecamatan"],
            },
        },
        {
            "name": "detect_budget_vs_field_gaps",
            "description": "Mendeteksi kecamatan Kota Makassar yang mengalami kesenjangan antara serapan anggaran E-Monev yang rendah/stagnan dan risiko lapangan kritis lintas-OPD.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "min_risk_score": {
                        "type": "number",
                        "description": "Ambang skor risiko gabungan minimum (0-100), default 60.",
                        "default": 60,
                    }
                },
                "required": [],
            },
        },
        {
            "name": "list_cross_opd_conflicts",
            "description": "Mengambil daftar konflik data lintas-OPD (Bansos Dinsos vs Status Meninggal/Pindah Disdukcapil, penerima ganda, anomali wilayah) dengan PII tersamar UU PDP.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "status": {
                        "type": "string",
                        "description": "Filter status resolusi: ALL, OPEN, VERIFIED_SYNCED, atau SENT_TO_OPD.",
                        "enum": ["ALL", "OPEN", "VERIFIED_SYNCED", "SENT_TO_OPD"],
                        "default": "OPEN",
                    }
                },
                "required": [],
            },
        },
        {
            "name": "resolve_data_conflict",
            "description": "Menyelesaikan atau meneruskan temuan konflik data lintas-OPD oleh Data Steward dan mencatat Audit Trail SPBE.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "conflict_id": {
                        "type": "integer",
                        "description": "ID numerik konflik dari list_cross_opd_conflicts.",
                    },
                    "resolution_status": {
                        "type": "string",
                        "description": "Status baru: VERIFIED_SYNCED, SENT_TO_OPD, atau DISMISSED.",
                        "enum": ["VERIFIED_SYNCED", "SENT_TO_OPD", "DISMISSED"],
                    },
                    "steward_note": {
                        "type": "string",
                        "description": "Catatan verifikasi petugas Data Steward.",
                    },
                },
                "required": ["conflict_id", "resolution_status"],
            },
        },
        {
            "name": "exchange_agency_data",
            "description": "Mensimulasikan pertukaran data terkelola antar-OPD melalui Data Sharing Policy Matrix dengan PII Masking otomatis sesuai UU PDP dan Audit Trail.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "consumer_agency": {
                        "type": "string",
                        "description": "OPD pemohon data: DINSOS, DINKES, PU, atau BAPPEDA.",
                        "enum": ["DINSOS", "DINKES", "PU", "BAPPEDA"],
                    },
                    "provider_agency": {
                        "type": "string",
                        "description": "OPD penyedia data: DISDUKCAPIL, DINSOS, PU, DLH, atau DINKES.",
                        "enum": ["DISDUKCAPIL", "DINSOS", "PU", "DLH", "DINKES"],
                    },
                    "limit": {
                        "type": "integer",
                        "description": "Batas jumlah record yang dikembalikan (1-10).",
                        "default": 4,
                    },
                },
                "required": ["consumer_agency", "provider_agency"],
            },
        },
        {
            "name": "generate_executive_briefing",
            "description": "Menyusun Memo Kebijakan Eksekutif untuk Wali Kota Makassar berbasis data live 5 OPD, kesenjangan anggaran vs lapangan, stunting/DBD, dan konflik verval DTSEN Desil 1-5 menggunakan LLM Colab Pro (Gemma/Qwen) atau fallback terstruktur.",
            "inputSchema": {
                "type": "object",
                "properties": {
                    "tahun": {
                        "type": "integer",
                        "description": "Tahun penganggaran acuan (default 2026).",
                        "default": 2026,
                    }
                },
                "required": [],
            },
        },
    ],
    "resources": [
        {
            "uri": "simpul://makassar/kecamatan",
            "name": "Master 15 Kecamatan Kota Makassar",
            "description": "Daftar 15 kecamatan BPS Kota Makassar beserta koordinat, populasi, dan profil risiko lintas-OPD.",
        },
        {
            "uri": "simpul://makassar/emonev/2026",
            "name": "Snapshot E-Monev Kota Makassar 2026",
            "description": "Ringkasan APBD, DPA, sumber dana, jenis belanja, dan realisasi 5 SKPD Kota Makassar.",
        },
        {
            "uri": "simpul://makassar/policies",
            "name": "Matriks Kebijakan Berbagi Data SPBE",
            "description": "Aturan izin akses dan masking PII antar-instansi sesuai UU PDP.",
        },
        {
            "uri": "simpul://makassar/audit-logs/recent",
            "name": "Log Audit SPBE Terbaru",
            "description": "30 catatan terbaru pertukaran API, sinkronisasi OPD, dan resolusi konflik.",
        },
        {
            "uri": "simpul://makassar/ai-metrics",
            "name": "Benchmark Evaluasi AI SIMPUL",
            "description": "Skor akurasi AI Schema Mapping, Normalisasi Wilayah Makassar, dan Entity Resolution F1-Score.",
        },
    ],
    "prompts": [
        {
            "name": "briefing_walikota_makassar",
            "description": "Menyusun memo eksekutif 1 halaman bagi Wali Kota Makassar dari data E-Monev, kesenjangan anggaran vs lapangan, dan konflik lintas-OPD.",
        },
        {
            "name": "audit_bansos_lintas_opd",
            "description": "Memeriksa seluruh konflik penerima bansos Dinsos vs Disdukcapil dan merekomendasikan tindakan verifikasi lapangan.",
        },
    ],
}


def build_policy_briefing(db: Session, tahun: int = 2026) -> dict[str, Any]:
    dash = build_emonev_unified_dashboard(db, tahun=tahun)
    open_conflicts = (
        db.execute(select(DataConflict).where(DataConflict.resolution_status == "OPEN"))
        .scalars()
        .all()
    )
    connected_list = [
        a["short_name"] for a in dash["agencies"] if a["sync_status"] != "PENDING_SYNC"
    ]
    pending_list = [
        a["short_name"] for a in dash["agencies"] if a["sync_status"] == "PENDING_SYNC"
    ]
    context = {
        "tahun": tahun,
        "kota": "Kota Makassar",
        "konteks_resmi_makassar": {
            "indeks_spbe": "Naik dari 3,41 (2023) menjadi 4,02 Sangat Baik (rilis 2025)",
            "target_verval_dtsen": "559.967 jiwa Desil 1-5 di 15 kecamatan",
            "anggaran_stunting_apbd": "Rp 126 miliar lintas-OPD (prevalensi turun 25,6% -> 22,9%)",
            "mitigasi_banjir": "Normalisasi drainase Antang (Manggala), Panakkukang, dan Tallo",
        },
        "status_keterhubungan_opd": {
            "ringkasan": f"{len(connected_list)} dari {len(dash['agencies'])} OPD sudah terhubung, {len(pending_list)} OPD masih terpisah (silo)",
            "opd_sudah_terhubung": connected_list,
            "jumlah_opd_sudah_terhubung": len(connected_list),
            "opd_belum_terhubung_silo": pending_list,
            "jumlah_opd_belum_terhubung": len(pending_list),
            "skor_interoperabilitas": dash["kpis"]["interoperability_score"],
            "total_record_tersinkron": dash["kpis"]["total_canonical_records"],
            "jumlah_konflik_terbuka": len(open_conflicts),
        },
        "kpis": dash["kpis"],
        "pending_agencies": pending_list,
        "top_gaps": [
            {
                "kecamatan_name": g["kecamatan_name"],
                "gap_priority_score": g["gap_priority_score"],
                "connected_opds": g["connected_opds"],
                "issues": [i["detail"] for i in g["linked_budget_issues"]],
                "recommended_joint_actions": g["recommended_joint_actions"],
            }
            for g in dash["budget_vs_field_gaps"][:3]
        ],
        "open_conflicts_summary": [
            {
                "code": c.conflict_code,
                "type": c.conflict_type,
                "severity": c.severity,
                "kecamatan": c.kecamatan_name,
                "summary": c.summary,
            }
            for c in open_conflicts[:6]
        ],
    }
    return ai_client.generate_policy_briefing(context)


def resolve_kecamatan_360(db: Session, kecamatan_query: str) -> dict[str, Any]:
    q = (kecamatan_query or "").strip()
    if q in KECAMATAN_BY_CODE:
        target_code = q
        resolved_note = f"Exact BPS code {q}"
    else:
        res = ai_client.resolve_entities(wilayah_values=[q])
        first = (res.get("wilayah") or [{}])[0]
        target_code = first.get("kecamatan_code", "737112")
        resolved_note = (
            f"Dinormalisasi oleh {res.get('engine', 'AI')}: '{q}' -> "
            f"{first.get('kecamatan_name', 'Manggala')} ({target_code}, conf={round(first.get('confidence', 0.9)*100)}%)"
        )

    dash = build_emonev_unified_dashboard(db, tahun=2026)
    profile = next(
        (p for p in dash["kecamatan_profiles"] if p["kecamatan_code"] == target_code),
        dash["kecamatan_profiles"][0],
    )
    alokasi = next(
        (a for a in dash["charts"]["alokasi_kecamatan"]["items"] if a["kecamatan_code"] == target_code),
        None,
    )
    gap = next(
        (g for g in dash["budget_vs_field_gaps"] if g["kecamatan_code"] == target_code),
        None,
    )
    return {
        "resolution": resolved_note,
        "profile_360": profile,
        "emonev_allocation": alokasi,
        "budget_vs_field_gap": gap,
    }


def execute_mcp_tool(
    db: Session,
    *,
    tool_name: str,
    arguments: dict[str, Any] | None = None,
    caller: str = "WEB_INSPECTOR",
) -> dict[str, Any]:
    t0 = time.perf_counter()
    args = arguments or {}
    status = "SUCCESS"
    summary = ""
    result: Any = None

    try:
        if tool_name == "list_makassar_agencies":
            sync_filter = str(args.get("sync_status", "ALL")).upper()
            dash = build_emonev_unified_dashboard(db, tahun=2026)
            items = dash["skpd_ranking"]
            if sync_filter != "ALL":
                items = [a for a in items if a["sync_status"] == sync_filter]
            result = {
                "connected_agencies": dash["kpis"]["connected_agencies"],
                "total_agencies": dash["kpis"]["total_agencies"],
                "interoperability_score": dash["kpis"]["interoperability_score"],
                "agencies": items,
            }
            summary = f"{len(items)} OPD dikembalikan (filter={sync_filter})"

        elif tool_name == "get_emonev_summary":
            tahun = int(args.get("tahun", 2026))
            dash = build_emonev_unified_dashboard(db, tahun=tahun)
            result = {
                "tahun": tahun,
                "kpis": dash["kpis"],
                "apbd": dash["apbd"],
                "narrative_points": dash["narrative_points"],
                "ai_intelligence": dash["ai_intelligence"],
            }
            summary = f"Ringkasan E-Monev {tahun}: {dash['kpis']['connected_agencies']}/5 OPD terhubung, realisasi {dash['apbd']['persen_keuangan']}%"

        elif tool_name == "map_opd_schema":
            code = str(args.get("agency_code", "DINKES")).upper()
            meta = AGENCIES_BY_CODE.get(code)
            if not meta or not meta.get("sample_file"):
                raise ValueError(f"Sample CSV mentah tidak tersedia untuk {code}")
            sample_path = SAMPLE_FILES_DIR / meta["sample_file"]
            prev = preview_schema_mapping(code, meta["sample_file"], sample_path.read_bytes())
            result = {
                "agency_code": prev["agency_code"],
                "filename": prev["filename"],
                "row_count": prev["row_count"],
                "ai_engine": prev["ai_engine"],
                "latency_ms": prev["latency_ms"],
                "suggested_mappings": prev["suggested_mappings"],
            }
            summary = f"AI memetakan {len(prev['suggested_mappings'])} kolom {code} ({prev['ai_engine']})"

        elif tool_name == "sync_opd_dataset":
            code = str(args.get("agency_code", "DINKES")).upper()
            meta = AGENCIES_BY_CODE.get(code)
            if not meta or not meta.get("sample_file"):
                raise ValueError(f"Sample CSV mentah tidak tersedia untuk {code}")
            sample_path = SAMPLE_FILES_DIR / meta["sample_file"]
            prev = preview_schema_mapping(code, meta["sample_file"], sample_path.read_bytes())
            auto_map = {m["source_column"]: m["target_field"] for m in prev["suggested_mappings"]}
            result = commit_ingestion(
                db,
                agency_code=code,
                filename=prev["filename"],
                rows=prev["all_rows"],
                mapping=auto_map,
                source_type="MCP_SYNC",
            )
            summary = f"MCP sync {code}: {result['mapped_row_count']} baris, {result['normalized_wilayah_count']} wilayah normal, {result['conflicts_created']} konflik"

        elif tool_name == "get_kecamatan_360":
            kec = str(args.get("kecamatan", "Manggala"))
            result = resolve_kecamatan_360(db, kec)
            summary = f"Profil 360 Kec. {result['profile_360']['kecamatan_name']} (risiko {result['profile_360']['compound_risk_score']})"

        elif tool_name == "detect_budget_vs_field_gaps":
            min_risk = float(args.get("min_risk_score", 60.0))
            gaps = detect_budget_vs_field_gaps(db, min_risk_score=min_risk)
            result = {"gap_count": len(gaps), "gaps": gaps}
            summary = f"Ditemukan {len(gaps)} kecamatan dengan kesenjangan anggaran vs risiko lapangan"

        elif tool_name == "list_cross_opd_conflicts":
            st = str(args.get("status", "OPEN")).upper()
            stmt = select(DataConflict).order_by(DataConflict.id.desc())
            if st != "ALL":
                stmt = stmt.where(DataConflict.resolution_status == st)
            rows = db.execute(stmt).scalars().all()
            items = [
                {
                    "id": c.id,
                    "conflict_code": c.conflict_code,
                    "conflict_type": c.conflict_type,
                    "severity": c.severity,
                    "agencies": [c.agency_a_code, c.agency_b_code],
                    "kecamatan_name": c.kecamatan_name,
                    "similarity_score": c.similarity_score,
                    "summary": c.summary,
                    "resolution_status": c.resolution_status,
                }
                for c in rows
            ]
            result = {"count": len(items), "pii_policy": "UU_PDP_MASKED", "conflicts": items}
            summary = f"{len(items)} konflik lintas-OPD dikembalikan (PII tersamar)"

        elif tool_name == "resolve_data_conflict":
            cid = int(args["conflict_id"])
            new_status = str(args.get("resolution_status", "VERIFIED_SYNCED")).upper()
            note = str(args.get("steward_note", "Diverifikasi melalui SIMPUL MCP Server."))
            conflict = db.get(DataConflict, cid)
            if not conflict:
                raise ValueError(f"Konflik ID {cid} tidak ditemukan")
            conflict.resolution_status = new_status
            conflict.steward_note = note
            for code in {conflict.agency_a_code, conflict.agency_b_code}:
                if code in AGENCIES_BY_CODE:
                    recompute_agency_quality(db, code)
            log_audit(
                db,
                actor_role=caller,
                actor_agency="DISKOMINFO",
                target_agency=f"{conflict.agency_a_code}/{conflict.agency_b_code}",
                action_type="MCP_CONFLICT_RESOLUTION",
                resource_summary=f"MCP menyelesaikan konflik {conflict.conflict_code} -> {new_status}",
                pii_masked=True,
                record_count=1,
                status="SUCCESS",
            )
            db.commit()
            result = {
                "conflict_id": conflict.id,
                "conflict_code": conflict.conflict_code,
                "resolution_status": conflict.resolution_status,
                "steward_note": conflict.steward_note,
            }
            summary = f"Konflik {conflict.conflict_code} diperbarui menjadi {new_status}"

        elif tool_name == "exchange_agency_data":
            consumer = str(args.get("consumer_agency", "DINSOS")).upper()
            provider = str(args.get("provider_agency", "DISDUKCAPIL")).upper()
            limit = int(args.get("limit", 4))
            result = simulate_inter_opd_exchange(
                db,
                consumer_agency=consumer,
                provider_agency=provider,
                limit=limit,
            )
            summary = f"Exchange {provider} -> {consumer}: {result['status']} ({result['record_count']} rec)"

        elif tool_name == "generate_executive_briefing":
            tahun = int(args.get("tahun", 2026))
            result = build_policy_briefing(db, tahun=tahun)
            summary = f"Memo Kebijakan Wali Kota ({tahun}) dihasilkan oleh {result.get('generated_by', 'AI')}"

        else:
            raise ValueError(f"MCP tool tidak dikenal: {tool_name}")

    except Exception as exc:
        status = "ERROR"
        summary = str(exc)
        result = {"error": str(exc)}

    elapsed_ms = round((time.perf_counter() - t0) * 1000, 1)
    log_entry = McpCallLog(
        caller=caller,
        tool_name=tool_name,
        arguments_json=json.dumps(args, ensure_ascii=False),
        result_summary=summary,
        status=status,
        latency_ms=elapsed_ms,
    )
    db.add(log_entry)
    db.commit()

    return {
        "jsonrpc": "2.0",
        "tool": tool_name,
        "caller": caller,
        "status": status,
        "latency_ms": elapsed_ms,
        "summary": summary,
        "result": result,
    }


def read_mcp_resource(db: Session, uri: str) -> dict[str, Any]:
    normalized_uri = uri.replace("satukota://", "simpul://", 1)
    if normalized_uri == "simpul://makassar/kecamatan":
        return build_kecamatan_profiles(db)
    if normalized_uri == "simpul://makassar/emonev/2026":
        return build_emonev_unified_dashboard(db, tahun=2026)
    if normalized_uri == "simpul://makassar/policies":
        rows = db.execute(select(DataSharingPolicy).order_by(DataSharingPolicy.id)).scalars().all()
        return {
            "policies": [
                {
                    "id": p.id,
                    "provider": p.provider_agency,
                    "consumer": p.consumer_agency,
                    "dataset_scope": p.dataset_scope,
                    "pii_masked": p.pii_masked,
                    "is_active": p.is_active,
                    "purpose": p.purpose,
                }
                for p in rows
            ]
        }
    if normalized_uri == "simpul://makassar/audit-logs/recent":
        rows = db.execute(select(AuditLog).order_by(AuditLog.id.desc()).limit(30)).scalars().all()
        return {
            "logs": [
                {
                    "id": l.id,
                    "actor": l.actor_agency,
                    "target": l.target_agency,
                    "action": l.action_type,
                    "summary": l.resource_summary,
                    "status": l.status,
                    "pii_masked": l.pii_masked,
                }
                for l in rows
            ]
        }
    if normalized_uri == "simpul://makassar/ai-metrics":
        return {"status": ai_client.get_status(), "metrics": ai_client.get_metrics()}
    raise ValueError(f"Resource URI tidak dikenal: {uri}")

