"""Makassar E-Monev 2026 integration & Budget-vs-Field Cross-OPD Correlator."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import MAKASSAR_KECAMATAN
from ..models import Agency, DataConflict
from .correlator import build_kecamatan_profiles, build_overview_dashboard

# Realistic Makassar 5-OPD E-Monev baseline (APBD & Realisasi Triwulan 1-4)
SKPD_EMONEV_DATA: dict[str, dict[str, Any]] = {
    "PU": {
        "kode_skpd": "1.03.0.00.0.00.01",
        "program_count": 6,
        "kegiatan_count": 19,
        "sub_kegiatan_count": 48,
        "paket_count": 74,
        "pagu_dpa": 485_000_000_000,
        "inputan_dpa": 472_500_000_000,
        "realisasi_keuangan": 209_520_000_000,
        "triwulan": {
            "keuangan": [14.5, 19.2, 6.8, 2.7],  # Total 43.2% (stagnan semester 2!)
            "fisik": [16.0, 22.5, 9.0, 4.5],     # Total 52.0%
            "kinerja": [15.0, 20.0, 10.5, 5.5],  # Total 51.0%
        },
        "tematik": "Penanganan Banjir & Drainase",
        "fokus_paket": "Pemeliharaan Drainase Primer Antang & Pampang",
    },
    "DLH": {
        "kode_skpd": "2.11.0.00.0.00.01",
        "program_count": 5,
        "kegiatan_count": 14,
        "sub_kegiatan_count": 34,
        "paket_count": 52,
        "pagu_dpa": 248_000_000_000,
        "inputan_dpa": 248_000_000_000,
        "realisasi_keuangan": 135_904_000_000,
        "triwulan": {
            "keuangan": [15.2, 18.6, 13.5, 7.5],  # Total 54.8%
            "fisik": [17.0, 20.0, 15.0, 9.0],     # Total 61.0%
            "kinerja": [16.0, 19.5, 15.5, 8.0],   # Total 59.0%
        },
        "tematik": "Persampahan & Lingkungan Hidup",
        "fokus_paket": "Armada Angkut & Optimalisasi TPS Antang / Pasar Terong",
    },
    "DINKES": {
        "kode_skpd": "1.02.0.00.0.00.01",
        "program_count": 7,
        "kegiatan_count": 22,
        "sub_kegiatan_count": 56,
        "paket_count": 68,
        "pagu_dpa": 412_000_000_000,
        "inputan_dpa": 398_000_000_000,
        "realisasi_keuangan": 297_464_000_000,
        "triwulan": {
            "keuangan": [18.4, 21.6, 19.2, 13.0],  # Total 72.2%
            "fisik": [20.0, 23.0, 21.0, 14.5],     # Total 78.5%
            "kinerja": [19.0, 22.0, 20.5, 13.5],   # Total 75.0%
        },
        "tematik": "Kesehatan & Pengendalian DBD",
        "fokus_paket": "Surveilans Epidemiologi & Fogging Puskesmas",
    },
    "DINSOS": {
        "kode_skpd": "1.06.0.00.0.00.01",
        "program_count": 4,
        "kegiatan_count": 13,
        "sub_kegiatan_count": 29,
        "paket_count": 41,
        "pagu_dpa": 215_000_000_000,
        "inputan_dpa": 215_000_000_000,
        "realisasi_keuangan": 168_990_000_000,
        "triwulan": {
            "keuangan": [21.0, 22.5, 20.1, 15.0],  # Total 78.6%
            "fisik": [22.0, 23.5, 21.0, 15.5],     # Total 82.0%
            "kinerja": [18.0, 19.0, 17.5, 11.5],   # Total 66.0% (terdampak konflik DTSEN!)
        },
        "tematik": "Perlindungan Sosial & Verval DTSEN",
        "fokus_paket": "Penyaluran PKH, BPNT & Verval DTSEN Desil 1-5",
    },
    "DISDUKCAPIL": {
        "kode_skpd": "2.12.0.00.0.00.01",
        "program_count": 4,
        "kegiatan_count": 11,
        "sub_kegiatan_count": 24,
        "paket_count": 29,
        "pagu_dpa": 125_000_000_000,
        "inputan_dpa": 125_000_000_000,
        "realisasi_keuangan": 103_125_000_000,
        "triwulan": {
            "keuangan": [22.0, 24.0, 21.5, 15.0],  # Total 82.5%
            "fisik": [23.0, 24.5, 22.0, 16.5],     # Total 86.0%
            "kinerja": [22.5, 24.0, 22.0, 17.0],   # Total 85.5%
        },
        "tematik": "Tertib Administrasi Kependudukan",
        "fokus_paket": "Pemutakhiran Data SIAK & Interoperabilitas NIK",
    },
}

KECAMATAN_PAKET_WEIGHT: dict[str, int] = {
    "737112": 32,  # Manggala
    "737111": 30,  # Panakkukang
    "737113": 27,  # Biringkanaya
    "737103": 26,  # Tamalate
    "737110": 24,  # Tallo
    "737104": 22,  # Rappocini
    "737114": 20,  # Tamalanrea
    "737108": 18,  # Bontoala
    "737105": 15,  # Makassar
    "737101": 11,  # Mariso
    "737102": 10,  # Mamajang
    "737109": 9,   # Ujung Tanah
    "737107": 8,   # Wajo
    "737106": 7,   # Ujung Pandang
    "737115": 5,   # Kepulauan Sangkarrang
}

SUMBER_DANA_MAKASSAR = [
    {"label": "Dana Alokasi Umum (DAU)", "total": 623_700_000_000, "persen": 42.0},
    {"label": "Pendapatan Asli Daerah (PAD)", "total": 490_050_000_000, "persen": 33.0},
    {"label": "Dana Alokasi Khusus (DAK)", "total": 222_750_000_000, "persen": 15.0},
    {"label": "Dana Bagi Hasil (DBH)", "total": 103_950_000_000, "persen": 7.0},
    {"label": "Lainnya", "total": 44_550_000_000, "persen": 3.0},
]

JENIS_BELANJA_MAKASSAR = [
    {"label": "Belanja Operasi", "total": 757_350_000_000, "persen": 51.0},
    {"label": "Belanja Modal (Infrastruktur & TPS)", "total": 445_500_000_000, "persen": 30.0},
    {"label": "Belanja Bantuan Sosial (DTSEN)", "total": 207_900_000_000, "persen": 14.0},
    {"label": "Belanja Tidak Terduga (Kebencanaan/KLB)", "total": 74_250_000_000, "persen": 5.0},
]


def _year_scale(tahun: int) -> float:
    return {2024: 0.91, 2025: 0.96, 2026: 1.0}.get(tahun, 1.0)


def detect_budget_vs_field_gaps(db: Session, min_risk_score: float = 60.0) -> list[dict[str, Any]]:
    """
    Core DevFest Insight: Connects E-Monev budget absorption with live cross-OPD field risk.
    Highlights Makassar kecamatan where low/stagnant SKPD absorption collides with high field urgency.
    """
    corr = build_kecamatan_profiles(db)
    agencies = {a.code: a for a in db.execute(select(Agency)).scalars().all()}
    gaps: list[dict[str, Any]] = []

    pu_pct = round(sum(SKPD_EMONEV_DATA["PU"]["triwulan"]["keuangan"]), 1)
    dlh_pct = round(sum(SKPD_EMONEV_DATA["DLH"]["triwulan"]["keuangan"]), 1)
    dinkes_pct = round(sum(SKPD_EMONEV_DATA["DINKES"]["triwulan"]["keuangan"]), 1)
    dinsos_pct = round(sum(SKPD_EMONEV_DATA["DINSOS"]["triwulan"]["keuangan"]), 1)

    for p in corr["kecamatan_profiles"]:
        if p["compound_risk_score"] < min_risk_score:
            continue
        br = p["breakdown"]
        linked_budget_issues: list[dict[str, Any]] = []
        joint_actions: list[str] = []

        if br["infra_risk"] >= 65:
            linked_budget_issues.append(
                {
                    "agency": "PU",
                    "realisasi_keuangan_pct": pu_pct,
                    "field_risk": br["infra_risk"],
                    "status": "SERAPAN RENDAH & STAGNAN TW3-4",
                    "detail": f"Serapan Dinas PU baru {pu_pct}%, sementara kondisi lapangan: {p['summaries']['PU']}",
                }
            )
            joint_actions.append(f"Percepatan realisasi paket drainase PU di Kec. {p['kecamatan_name']}")

        if br["env_risk"] >= 65:
            linked_budget_issues.append(
                {
                    "agency": "DLH",
                    "realisasi_keuangan_pct": dlh_pct,
                    "field_risk": br["env_risk"],
                    "status": "SERAPAN DI BAWAH TARGET",
                    "detail": f"Serapan DLH baru {dlh_pct}%, sementara lapangan: {p['summaries']['DLH']}",
                }
            )
            joint_actions.append(f"Tambahan armada & ritase TPS DLH di Kec. {p['kecamatan_name']}")

        if br["health_risk"] >= 65:
            linked_budget_issues.append(
                {
                    "agency": "DINKES",
                    "realisasi_keuangan_pct": dinkes_pct,
                    "field_risk": br["health_risk"],
                    "status": "ESKALASI KESEHATAN",
                    "detail": f"Dinkes mencatat {p['summaries']['DINKES']} yang berkorelasi dengan drainase/sampah.",
                }
            )
            joint_actions.append(f"Fogging & surveilans cepat Dinkes ({p['metrics']['dbd_cases']} DBD)")

        if p["open_conflict_count"] > 0:
            linked_budget_issues.append(
                {
                    "agency": "DINSOS",
                    "realisasi_keuangan_pct": dinsos_pct,
                    "field_risk": br["social_risk"],
                    "status": "KONFLIK DATA BANSOS",
                    "detail": f"Serapan Dinsos {dinsos_pct}%, namun terdeteksi {p['open_conflict_count']} konflik lintas Disdukcapil.",
                }
            )
            joint_actions.append(f"Rekonsiliasi {p['open_conflict_count']} konflik DTSEN Dinsos-Disdukcapil")

        if not linked_budget_issues:
            continue

        gap_score = round(
            min(
                99.0,
                p["compound_risk_score"] * 0.65
                + (100 - min(pu_pct, dlh_pct)) * 0.25
                + min(15.0, p["open_conflict_count"] * 5.0),
            ),
            1,
        )
        missing_opds = [
            code for code in ("DINKES", "DINSOS") if agencies.get(code) and agencies[code].total_records == 0
        ]
        gaps.append(
            {
                "kecamatan_code": p["kecamatan_code"],
                "kecamatan_name": p["kecamatan_name"],
                "compound_risk_score": p["compound_risk_score"],
                "gap_priority_score": gap_score,
                "risk_level": p["risk_level"],
                "connected_opds": p["connected_opds"],
                "missing_opds_hint": missing_opds,
                "linked_budget_issues": linked_budget_issues,
                "recommended_joint_actions": joint_actions,
                "headline": (
                    f"Kec. {p['kecamatan_name']}: Kesenjangan Anggaran vs Lapangan "
                    f"({len(linked_budget_issues)} OPD terhubung, skor gap {gap_score})"
                ),
            }
        )

    gaps.sort(key=lambda x: x["gap_priority_score"], reverse=True)
    return gaps


def build_emonev_unified_dashboard(db: Session, tahun: int = 2026) -> dict[str, Any]:
    """Unified payload powering the E-Monev-styled SATUKOTA AI Makassar Dashboard."""
    base = build_overview_dashboard(db)
    scale = _year_scale(tahun)
    agencies = base["agencies"]
    open_conflicts = (
        db.execute(select(DataConflict).where(DataConflict.resolution_status == "OPEN"))
        .scalars()
        .all()
    )
    budget_gaps = detect_budget_vs_field_gaps(db, min_risk_score=60.0)

    total_program = sum(v["program_count"] for v in SKPD_EMONEV_DATA.values())
    total_kegiatan = sum(v["kegiatan_count"] for v in SKPD_EMONEV_DATA.values())
    total_sub_kegiatan = sum(v["sub_kegiatan_count"] for v in SKPD_EMONEV_DATA.values())
    total_paket = sum(v["paket_count"] for v in SKPD_EMONEV_DATA.values())

    total_apbd = int(sum(v["pagu_dpa"] for v in SKPD_EMONEV_DATA.values()) * scale)
    total_inputan_dpa = int(sum(v["inputan_dpa"] for v in SKPD_EMONEV_DATA.values()) * scale)
    selisih_dpa = total_apbd - total_inputan_dpa
    total_realisasi_keuangan = int(sum(v["realisasi_keuangan"] for v in SKPD_EMONEV_DATA.values()) * scale)
    persen_keuangan = round((total_realisasi_keuangan / max(1, total_apbd)) * 100, 2)

    avg_fisik = round(
        sum(sum(v["triwulan"]["fisik"]) for v in SKPD_EMONEV_DATA.values()) / len(SKPD_EMONEV_DATA),
        2,
    )
    avg_kinerja = round(
        sum(sum(v["triwulan"]["kinerja"]) for v in SKPD_EMONEV_DATA.values()) / len(SKPD_EMONEV_DATA),
        2,
    )

    # Enrich each SKPD card with both E-Monev realization AND live Cross-OPD sync status
    skpd_ranking = []
    for ag in agencies:
        em = SKPD_EMONEV_DATA[ag["code"]]
        pagu = int(em["pagu_dpa"] * scale)
        inputan = int(em["inputan_dpa"] * scale)
        realisasi = int(em["realisasi_keuangan"] * scale)
        keu_sum = round(sum(em["triwulan"]["keuangan"]), 2)
        fisik_sum = round(sum(em["triwulan"]["fisik"]), 2)
        # Quality/Interoperability bar reflects live data quality score once synced
        data_quality_tw = (
            [
                round(ag["data_quality_score"] * 0.25, 1),
                round(ag["data_quality_score"] * 0.25, 1),
                round(ag["data_quality_score"] * 0.25, 1),
                round(ag["data_quality_score"] * 0.25, 1),
            ]
            if ag["total_records"] > 0
            else [0.0, 0.0, 0.0, 0.0]
        )
        ag_conflicts = [
            c for c in open_conflicts if c.agency_a_code == ag["code"] or c.agency_b_code == ag["code"]
        ]
        skpd_ranking.append(
            {
                **ag,
                "kode_skpd": em["kode_skpd"],
                "tematik": em["tematik"],
                "fokus_paket": em["fokus_paket"],
                "paket_count": em["paket_count"],
                "total_pagu": pagu,
                "total_inputan_dpa": inputan,
                "selisih": pagu - inputan,
                "realisasi_keuangan": realisasi,
                "persen_keuangan": keu_sum,
                "persen_fisik": fisik_sum,
                "open_conflict_count": len(ag_conflicts),
                "triwulan": {
                    "keuangan": em["triwulan"]["keuangan"],
                    "fisik": em["triwulan"]["fisik"],
                    "kualitas_data": data_quality_tw,
                },
            }
        )

    # Realisasi Tematik horizontal bar chart
    realisasi_tematik = []
    for ag in skpd_ranking:
        realisasi_tematik.append(
            {
                "agency_code": ag["code"],
                "nama_tematik": ag["tematik"],
                "total_pagu_miliar": round(ag["total_pagu"] / 1_000_000_000, 1),
                "total_realisasi_miliar": round(ag["realisasi_keuangan"] / 1_000_000_000, 1),
                "persen_keuangan": ag["persen_keuangan"],
                "sync_status": ag["sync_status"],
                "data_quality_score": ag["data_quality_score"],
            }
        )

    # Alokasi per Kecamatan (matching e_dashboard Daftar Alokasi widget!)
    total_weight = sum(KECAMATAN_PAKET_WEIGHT.values())
    alokasi_kecamatan = []
    for prof in base["kecamatan_profiles"]:
        w = KECAMATAN_PAKET_WEIGHT.get(prof["kecamatan_code"], 10)
        pct = round((w / total_weight) * 100, 1)
        alokasi_kecamatan.append(
            {
                "kecamatan_code": prof["kecamatan_code"],
                "nama": prof["kecamatan_name"],
                "total_paket": w,
                "persentase": pct,
                "total_anggaran": int(total_apbd * (w / total_weight)),
                "connected_opd_count": prof["connected_opd_count"],
                "compound_risk_score": prof["compound_risk_score"],
                "risk_level": prof["risk_level"],
            }
        )

    # Donut Chart Option 3: Distribusi Data Terhubung per OPD
    total_rec = max(1, base["kpis"]["total_canonical_records"])
    distribusi_opd_chart = [
        {
            "label": ag["short_name"],
            "code": ag["code"],
            "total": ag["total_records"],
            "persen": round((ag["total_records"] / total_rec) * 100, 1),
            "color": ag["color"],
            "sync_status": ag["sync_status"],
        }
        for ag in agencies
    ]

    # Expert System + ML + Pattern Intelligence (e_dashboard <x-ai-intelligence /> upgraded for Cross-OPD!)
    pending_agencies = [a["short_name"] for a in agencies if a["sync_status"] == "PENDING_SYNC"]
    expert_recs = []
    if pending_agencies:
        expert_recs.append(
            {
                "level": "warning",
                "title": "Data Silo Belum Terhubung",
                "message": f"{len(pending_agencies)} instansi ({', '.join(pending_agencies)}) belum disinkronkan via MCP. Hubungkan di Portal Connector OPD agar korelasi kota lengkap.",
            }
        )
    else:
        expert_recs.append(
            {
                "level": "good",
                "title": "Seluruh 5 Instansi Terhubung via MCP",
                "message": "Data PU, DLH, Disdukcapil, Dinkes, dan Dinsos kini menyatu dalam Skema Satu Data Makassar secara real-time.",
            }
        )

    expert_recs.append(
        {
            "level": "critical",
            "title": "Kesenjangan Anggaran vs Lapangan (Dinas PU)",
            "message": f"Serapan Dinas PU baru 43,2% (stagnan TW3-4), padahal data lapangan mencatat drainase tersumbat parah di Manggala & Panakkukang.",
        }
    )

    if len(open_conflicts) > 1:
        expert_recs.append(
            {
                "level": "critical",
                "title": f"{len(open_conflicts)} Konflik Lintas-OPD Aktif",
                "message": "AI Entity Resolution menemukan penerima bansos aktif di Dinsos yang berstatus Meninggal/Pindah di Disdukcapil serta penerima ganda. Segera verifikasi di tab Resolusi Konflik.",
            }
        )

    if budget_gaps:
        top_gap = budget_gaps[0]
        expert_recs.append(
            {
                "level": "warning",
                "title": f"Prioritas Intervensi: Kec. {top_gap['kecamatan_name']}",
                "message": f"Skor kesenjangan {top_gap['gap_priority_score']}/100 lintas {len(top_gap['linked_budget_issues'])} OPD. Disarankan rapat percepatan bersama.",
            }
        )

    city_risk_score = round(
        sum(p["compound_risk_score"] for p in base["kecamatan_profiles"][:5]) / 5.0, 1
    )
    ontime_probability = round(
        max(35.0, min(95.0, 100.0 - city_risk_score * 0.45 - len(pending_agencies) * 6.0)),
        1,
    )

    pattern_anomalies = [
        {
            "code": "GAP-PU-MGL",
            "severity": "critical",
            "text": "Stagnansi serapan TW3-4 Dinas PU (6,8% & 2,7%) beririsan dengan titik genangan kritis Antang & Pampang.",
        },
        {
            "code": "SILO-OPD",
            "severity": "warning" if pending_agencies else "good",
            "text": (
                f"Masih ada {len(pending_agencies)} OPD belum terhubung ({', '.join(pending_agencies)}) sehingga deteksi korelasi belum menyeluruh."
                if pending_agencies
                else "5/5 OPD terhubung penuh via SATUKOTA MCP Hub; seluruh 15 kecamatan memiliki profil 360 derajat."
            ),
        },
        {
            "code": "CONFLICT-DTSEN",
            "severity": "critical" if len(open_conflicts) >= 3 else "info",
            "text": f"{len(open_conflicts)} konflik data lintas instansi aktif terdeteksi oleh AI Entity Resolution.",
        },
    ]

    # Dynamic Auto-Narrative for the copyable "Narasi Analisis" box
    connected_names = [a["short_name"] for a in agencies if a["sync_status"] != "PENDING_SYNC"]
    connected_label = f" ({', '.join(connected_names)})" if connected_names else ""
    narrative_points = [
        f"Saat ini {base['kpis']['connected_agencies']} dari {base['kpis']['total_agencies']} instansi Kota Makassar{connected_label} telah terhubung ke SATUKOTA MCP Data Hub dengan {base['kpis']['total_canonical_records']} record kanonik dan skor interoperabilitas {base['kpis']['interoperability_score']}/100.",
        f"Total APBD 5 SKPD terpantau Tahun {tahun} sebesar Rp {total_apbd:,} dengan realisasi keuangan Rp {total_realisasi_keuangan:,} ({persen_keuangan}%) dan realisasi fisik {avg_fisik}%.".replace(",", "."),
        f"Dinas PU mencatat realisasi terendah (43,2%) dengan indikasi stagnansi semester 2, yang berkorelasi langsung dengan kondisi drainase kritis di Kec. Manggala dan Panakkukang.",
        (
            f"Terdeteksi {len(budget_gaps)} kecamatan zona kesenjangan lintas-OPD (tertinggi: Kec. {budget_gaps[0]['kecamatan_name']}, skor {budget_gaps[0]['gap_priority_score']}) serta {len(open_conflicts)} konflik data aktif antar-instansi."
            if budget_gaps
            else f"Terdeteksi {len(open_conflicts)} konflik data aktif antar-instansi yang perlu diverifikasi Data Steward."
        ),
        (
            f"Tindakan segera: sambungkan data {', '.join(pending_agencies)} melalui Portal Connector OPD (AI Schema Mapping) untuk melengkapi deteksi risiko lintas dinas."
            if pending_agencies
            else "Seluruh 5 instansi telah sinkron; pimpinan kota dapat langsung menindaklanjuti rekomendasi aksi bersama lintas-OPD dan verifikasi konflik DTSEN."
        ),
    ]

    return {
        "tahun": tahun,
        "kpis": {
            **base["kpis"],
            "total_program": total_program,
            "total_kegiatan": total_kegiatan,
            "total_sub_kegiatan": total_sub_kegiatan,
            "total_paket": total_paket,
        },
        "apbd": {
            "total_apbd": total_apbd,
            "total_inputan_dpa": total_inputan_dpa,
            "selisih": selisih_dpa,
            "rrk_status": "Sesuai" if selisih_dpa == 0 else ("Proses" if selisih_dpa > 0 else "Lebih"),
            "total_realisasi_keuangan": total_realisasi_keuangan,
            "persen_keuangan": persen_keuangan,
            "persen_fisik": avg_fisik,
            "persen_kinerja": avg_kinerja,
            "kategori_kinerja": {
                "label": "Sangat Baik" if base["kpis"]["interoperability_score"] >= 85 else ("Sedang" if base["kpis"]["interoperability_score"] >= 60 else "Perlu Integrasi"),
                "color": "#059669" if base["kpis"]["interoperability_score"] >= 85 else ("#d97706" if base["kpis"]["interoperability_score"] >= 60 else "#dc2626"),
            },
        },
        "charts": {
            "sumber_dana": [
                {**s, "total": int(s["total"] * scale)} for s in SUMBER_DANA_MAKASSAR
            ],
            "jenis_belanja": [
                {**b, "total": int(b["total"] * scale)} for b in JENIS_BELANJA_MAKASSAR
            ],
            "distribusi_opd": distribusi_opd_chart,
            "realisasi_tematik": realisasi_tematik,
            "alokasi_kecamatan": {
                "total_semua_paket": total_paket,
                "items": alokasi_kecamatan,
            },
        },
        "agencies": base["agencies"],
        "skpd_ranking": skpd_ranking,
        "kecamatan_profiles": base["kecamatan_profiles"],
        "joint_recommendations": base["joint_recommendations"],
        "budget_vs_field_gaps": budget_gaps,
        "narrative_points": narrative_points,
        "ai_intelligence": {
            "city_risk_score": city_risk_score,
            "ontime_probability": ontime_probability,
            "anomaly_count": len(open_conflicts) + len(pending_agencies),
            "expert_recommendations": expert_recs,
            "pattern_anomalies": pattern_anomalies,
            "ml_summary": (
                f"Model hibrida menilai risiko lintas-OPD Kota Makassar berada di {city_risk_score}/100 "
                f"dengan probabilitas ketepatan target {ontime_probability}%. Fokus percepatan: Manggala, Panakkukang, dan Tallo."
                if base["kpis"]["connected_agencies"] > 0
                else "Belum ada data OPD yang disinkronkan (0/5). Sambungkan minimal satu instansi untuk mengaktifkan korelasi risiko lintas-OPD."
            ),
        },
        "ai_status": base["ai_status"],
    }

