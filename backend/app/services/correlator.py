"""Cross-OPD Correlation Engine: 360-degree Makassar Kecamatan profiles, Compound Risk & Semantic Search."""

from __future__ import annotations

from collections import defaultdict
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import MAKASSAR_KECAMATAN
from ..models import Agency, CanonicalRecord, DataConflict
from .ai_client import ai_client

SEVERITY_SCORE = {
    "KRITIS": 95.0,
    "BERAT": 85.0,
    "TINGGI": 78.0,
    "WASPADA": 72.0,
    "SEDANG": 50.0,
    "RINGAN": 25.0,
    "RENDAH": 20.0,
    "NORMAL": 18.0,
}


def _norm_sev(label: str) -> float:
    upper = (label or "").upper()
    for k, v in SEVERITY_SCORE.items():
        if k in upper:
            return v
    return 45.0


def _risk_tier(score: float) -> str:
    if score >= 75:
        return "KRITIS"
    if score >= 58:
        return "TINGGI"
    if score >= 38:
        return "SEDANG"
    return "RENDAH"


def build_kecamatan_profiles(db: Session) -> dict[str, Any]:
    records = db.execute(select(CanonicalRecord)).scalars().all()
    open_conflicts = (
        db.execute(select(DataConflict).where(DataConflict.resolution_status == "OPEN"))
        .scalars()
        .all()
    )

    by_kec_agency: dict[str, dict[str, list[CanonicalRecord]]] = defaultdict(lambda: defaultdict(list))
    for r in records:
        by_kec_agency[r.kecamatan_code][r.agency_code].append(r)

    conflicts_by_kec: dict[str, list[DataConflict]] = defaultdict(list)
    for c in open_conflicts:
        if c.kecamatan_code:
            conflicts_by_kec[c.kecamatan_code].append(c)

    profiles: list[dict[str, Any]] = []
    joint_recommendations: list[dict[str, Any]] = []

    for kec in MAKASSAR_KECAMATAN:
        code = kec["code"]
        ag_map = by_kec_agency.get(code, {})
        pu_recs = ag_map.get("PU", [])
        dlh_recs = ag_map.get("DLH", [])
        dinkes_recs = ag_map.get("DINKES", [])
        capil_recs = ag_map.get("DISDUKCAPIL", [])
        dinsos_recs = ag_map.get("DINSOS", [])
        kec_conflicts = conflicts_by_kec.get(code, [])

        # Domain 1: Infrastructure Risk (PU)
        infra_risk = 0.0
        if pu_recs:
            scores = []
            for r in pu_recs:
                base = _norm_sev(r.severity_level)
                if "TERSUMBAT" in r.status_label.upper() or "GENANGAN" in r.notes.upper():
                    base = min(100.0, base + 8.0)
                scores.append(base)
            infra_risk = round(sum(scores) / len(scores), 1)

        # Domain 2: Environment Risk (DLH)
        env_risk = 0.0
        if dlh_recs:
            scores = []
            for r in dlh_recs:
                if r.metric_value is not None:
                    scores.append(min(100.0, float(r.metric_value)))
                else:
                    scores.append(_norm_sev(r.severity_level))
            env_risk = round(sum(scores) / len(scores), 1)

        # Domain 3: Health Risk (DINKES)
        health_risk = 0.0
        dbd_total = 0
        diare_total = 0
        if dinkes_recs:
            scores = []
            for r in dinkes_recs:
                dbd = float(r.metric_value or 0)
                diare = float(r.secondary_metric or 0)
                dbd_total += int(dbd)
                diare_total += int(diare)
                case_score = min(100.0, dbd * 2.8 + diare * 1.4)
                scores.append(max(case_score, _norm_sev(r.severity_level)))
            health_risk = round(sum(scores) / len(scores), 1)

        # Domain 4: Social & Data Vulnerability Risk (DINSOS + DISDUKCAPIL + Conflicts)
        social_risk = 0.0
        if dinsos_recs or kec_conflicts:
            base_soc = min(60.0, len(dinsos_recs) * 14.0)
            conflict_boost = min(40.0, len(kec_conflicts) * 22.0)
            social_risk = round(min(100.0, base_soc + conflict_boost), 1)
        elif capil_recs:
            social_risk = 22.0

        active_domains: list[tuple[str, float, str]] = []
        if pu_recs:
            active_domains.append(("PU", infra_risk, "Dinas PU"))
        if dlh_recs:
            active_domains.append(("DLH", env_risk, "DLH"))
        if dinkes_recs:
            active_domains.append(("DINKES", health_risk, "Dinkes"))
        if dinsos_recs or kec_conflicts:
            active_domains.append(("DINSOS", social_risk, "Dinsos/Capil"))

        # Compound risk favors multi-OPD convergence (cross-agency synergy!)
        if active_domains:
            avg_risk = sum(s for _, s, _ in active_domains) / len(active_domains)
            high_agencies = [name for _, s, name in active_domains if s >= 68.0]
            convergence_bonus = 12.0 if len(high_agencies) >= 3 else (5.0 if len(high_agencies) == 2 else 0.0)
            compound_risk = round(min(99.0, avg_risk + convergence_bonus), 1)
        else:
            high_agencies = []
            compound_risk = 0.0

        connected_opds = sorted(list(ag_map.keys()))
        tier = _risk_tier(compound_risk) if connected_opds else "BELUM"

        pu_summary = (
            f"{len(pu_recs)} titik dipantau ({pu_recs[0].entity_name_raw}: {pu_recs[0].status_label})"
            if pu_recs
            else "Belum ada data PU"
        )
        dlh_summary = (
            f"{len(dlh_recs)} TPS ({dlh_recs[0].entity_name_raw}: beban {int(dlh_recs[0].metric_value or 0)}%)"
            if dlh_recs
            else "Belum ada data DLH"
        )
        dinkes_summary = (
            f"{dbd_total} kasus DBD, {diare_total} diare ({len(dinkes_recs)} faskes)"
            if dinkes_recs
            else "Menunggu sinkronisasi Dinkes"
        )
        social_summary = (
            f"{len(dinsos_recs)} penerima DTSEN, {len(kec_conflicts)} konflik lintas-OPD"
            if dinsos_recs or kec_conflicts
            else (
                f"{len(capil_recs)} data rujukan Disdukcapil (Dinsos menunggu sync)"
                if capil_recs
                else "Belum ada data Dinsos dan Disdukcapil"
            )
        )

        # Build actionable joint recommendation when >= 2 agencies show high risk
        is_compound_zone = len(high_agencies) >= 2 and compound_risk >= 65.0
        if is_compound_zone:
            actions = []
            involved = []
            if infra_risk >= 65:
                involved.append("Dinas PU")
                actions.append(f"Pengerukan/perbaikan {pu_recs[0].entity_name_raw} ({pu_recs[0].status_label})")
            if env_risk >= 65:
                involved.append("DLH")
                actions.append(f"Penambahan ritase angkut sampah {dlh_recs[0].entity_name_raw} (beban {int(dlh_recs[0].metric_value or 0)}%)")
            if health_risk >= 65:
                involved.append("Dinkes")
                actions.append(f"Fogging & surveilans cepat DBD/diare ({dbd_total} DBD, {diare_total} diare)")
            if social_risk >= 60:
                involved.append("Dinsos & Disdukcapil")
                actions.append(f"Verifikasi lapangan {len(kec_conflicts)} konflik DTSEN & perlindungan warga Desil 1-5")

            joint_recommendations.append(
                {
                    "kecamatan_code": code,
                    "kecamatan_name": kec["name"],
                    "compound_risk_score": compound_risk,
                    "risk_level": tier,
                    "involved_agencies": involved,
                    "title": f"Intervensi Terpadu {len(involved)} OPD: Kec. {kec['name']}",
                    "correlation_insight": (
                        f"Korelasi lintas-instansi terdeteksi di Kec. {kec['name']}: "
                        + " + ".join(
                            part
                            for part in [
                                f"Drainase {pu_recs[0].severity_level} (PU)" if infra_risk >= 65 and pu_recs else "",
                                f"TPS beban {int(dlh_recs[0].metric_value or 0)}% (DLH)" if env_risk >= 65 and dlh_recs else "",
                                f"{dbd_total} kasus DBD & {diare_total} diare (Dinkes)" if health_risk >= 65 and dinkes_recs else "",
                                f"{len(kec_conflicts)} konflik bansos-dukcapil (Dinsos)" if social_risk >= 60 and kec_conflicts else "",
                            ]
                            if part
                        )
                    ),
                    "recommended_actions": actions,
                }
            )

        profiles.append(
            {
                "kecamatan_code": code,
                "kecamatan_name": kec["name"],
                "lat": kec["lat"],
                "lng": kec["lng"],
                "population": kec["population"],
                "connected_opds": connected_opds,
                "connected_opd_count": len(connected_opds),
                "compound_risk_score": compound_risk,
                "risk_level": tier,
                "is_compound_zone": is_compound_zone,
                "high_risk_agencies": high_agencies,
                "open_conflict_count": len(kec_conflicts),
                "breakdown": {
                    "infra_risk": infra_risk,
                    "env_risk": env_risk,
                    "health_risk": health_risk,
                    "social_risk": social_risk,
                },
                "summaries": {
                    "PU": pu_summary,
                    "DLH": dlh_summary,
                    "DINKES": dinkes_summary,
                    "SOCIAL": social_summary,
                },
                "metrics": {
                    "dbd_cases": dbd_total,
                    "diare_cases": diare_total,
                    "pu_points": len(pu_recs),
                    "dlh_tps": len(dlh_recs),
                    "dinsos_recipients": len(dinsos_recs),
                    "capil_records": len(capil_recs),
                },
            }
        )

    profiles.sort(key=lambda x: x["compound_risk_score"], reverse=True)
    joint_recommendations.sort(key=lambda x: x["compound_risk_score"], reverse=True)

    return {
        "kecamatan_profiles": profiles,
        "joint_recommendations": joint_recommendations,
        "compound_zone_count": len(joint_recommendations),
    }


def run_cross_opd_semantic_search(db: Session, query: str, top_k: int = 6) -> dict[str, Any]:
    corr = build_kecamatan_profiles(db)
    open_conflicts = (
        db.execute(select(DataConflict).where(DataConflict.resolution_status == "OPEN"))
        .scalars()
        .all()
    )

    docs: list[dict[str, Any]] = []
    for p in corr["kecamatan_profiles"]:
        text = (
            f"Kecamatan {p['kecamatan_name']} Kota Makassar. Risiko gabungan {p['compound_risk_score']} ({p['risk_level']}). "
            f"Dinas PU infrastruktur drainase: {p['summaries']['PU']}. "
            f"DLH sampah TPS: {p['summaries']['DLH']}. "
            f"Dinkes kesehatan penyakit DBD diare: {p['summaries']['DINKES']}. "
            f"Dinsos Disdukcapil bansos konflik: {p['summaries']['SOCIAL']}. "
            f"OPD risiko tinggi: {', '.join(p['high_risk_agencies']) or 'tidak ada'}."
        )
        docs.append(
            {
                "id": f"KEC-{p['kecamatan_code']}",
                "text": text,
                "metadata": {
                    "result_type": "KECAMATAN_PROFILE",
                    "kecamatan_code": p["kecamatan_code"],
                    "kecamatan_name": p["kecamatan_name"],
                    "compound_risk_score": p["compound_risk_score"],
                    "risk_level": p["risk_level"],
                    "connected_opds": p["connected_opds"],
                    "summaries": p["summaries"],
                    "breakdown": p["breakdown"],
                },
            }
        )

    for c in open_conflicts:
        docs.append(
            {
                "id": f"CONFLICT-{c.conflict_code}",
                "text": (
                    f"Konflik data antar instansi {c.agency_a_code} vs {c.agency_b_code} tipe {c.conflict_type} "
                    f"tingkat {c.severity} di Kecamatan {c.kecamatan_name}: {c.summary}"
                ),
                "metadata": {
                    "result_type": "DATA_CONFLICT",
                    "conflict_id": c.id,
                    "conflict_code": c.conflict_code,
                    "conflict_type": c.conflict_type,
                    "severity": c.severity,
                    "kecamatan_name": c.kecamatan_name,
                    "summary": c.summary,
                    "agencies": [c.agency_a_code, c.agency_b_code],
                },
            }
        )

    ai_resp = ai_client.semantic_search(query=query, documents=docs, top_k=top_k)
    return {
        "query": query,
        "engine": ai_resp.get("engine", "AI"),
        "latency_ms": ai_resp.get("latency_ms", 0.0),
        "results": ai_resp.get("results", []),
    }


def build_overview_dashboard(db: Session) -> dict[str, Any]:
    agencies = db.execute(select(Agency)).scalars().all()
    total_records = sum(a.total_records for a in agencies)
    connected_agencies = [a for a in agencies if a.sync_status in ("CONNECTED", "NEEDS_REVIEW")]
    avg_quality = (
        round(sum(a.data_quality_score for a in connected_agencies) / len(connected_agencies), 1)
        if connected_agencies
        else 0.0
    )
    open_conflicts = (
        db.execute(select(DataConflict).where(DataConflict.resolution_status == "OPEN"))
        .scalars()
        .all()
    )
    resolved_conflicts = (
        db.execute(select(DataConflict).where(DataConflict.resolution_status != "OPEN"))
        .scalars()
        .all()
    )
    corr = build_kecamatan_profiles(db)

    # Interoperability readiness score (0-100)
    agency_coverage = (len(connected_agencies) / max(1, len(agencies))) * 100
    interoperability_score = round(agency_coverage * 0.55 + avg_quality * 0.45, 1)

    return {
        "kpis": {
            "connected_agencies": len(connected_agencies),
            "total_agencies": len(agencies),
            "total_canonical_records": total_records,
            "interoperability_score": interoperability_score,
            "average_data_quality": avg_quality,
            "open_conflicts": len(open_conflicts),
            "resolved_conflicts": len(resolved_conflicts),
            "compound_risk_zones": corr["compound_zone_count"],
        },
        "agencies": [
            {
                "code": a.code,
                "name": a.name,
                "short_name": a.short_name,
                "domain": a.domain,
                "color": a.color,
                "description": a.description,
                "sync_status": a.sync_status,
                "data_quality_score": a.data_quality_score,
                "completeness_score": a.completeness_score,
                "consistency_score": a.consistency_score,
                "timeliness_score": a.timeliness_score,
                "total_records": a.total_records,
                "last_synced_at": a.last_synced_at.isoformat() if a.last_synced_at else None,
            }
            for a in agencies
        ],
        "kecamatan_profiles": corr["kecamatan_profiles"],
        "joint_recommendations": corr["joint_recommendations"],
        "ai_status": ai_client.get_status(),
    }

