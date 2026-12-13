"""Cross-OPD Verification & Per-Agency Focused Records Service (2 Join Keys: NIK & BPS Wilayah)."""

from __future__ import annotations

import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Agency, CanonicalRecord, DataConflict
from .correlator import build_kecamatan_profiles

VALID_AGENCY_FILTERS = ("ALL", "WILAYAH", "DINSOS", "DISDUKCAPIL", "DINKES", "PU", "DLH")

AGENCY_META_COPY: dict[str, tuple[str, str]] = {
    "ALL": (
        "Verval Individu: Dinsos vs Disdukcapil (Kunci NIK)",
        "Pencocokan per warga berbasis NIK dan nama untuk menemukan penerima DTSEN yang sudah meninggal, pindah keluar, atau tercatat ganda.",
    ),
    "WILAYAH": (
        "Korelasi Wilayah: PU, DLH, Dinkes & Dinsos (15 Kecamatan)",
        "Penyatuan data lintas dinas pada 15 kode kecamatan BPS Makassar (737101-737115) untuk membaca hubungan drainase, TPS, kesehatan, dan DTSEN.",
    ),
    "DINSOS": (
        "Dinas Sosial: Data Penerima DTSEN (Desil 1-5)",
        "Daftar penerima bansos (PKH, BPNT, BLT) yang diselaraskan ke Skema Satu Data Makassar.",
    ),
    "DISDUKCAPIL": (
        "Disdukcapil: Data Rujukan Kependudukan (SIAK)",
        "Status kependudukan resmi (Aktif, Meninggal, Pindah keluar) sebagai acuan verifikasi silang lintas-OPD.",
    ),
    "DINKES": (
        "Dinas Kesehatan: Surveilans Puskesmas (DBD, Diare & Stunting)",
        "Laporan faskes per kecamatan dan kelurahan untuk pemantauan DBD, diare, dan risiko stunting.",
    ),
    "PU": (
        "Dinas Pekerjaan Umum: Aset Drainase & Titik Genangan",
        "Pemantauan kondisi saluran primer/sekunder dan lokasi rawan genangan Kota Makassar.",
    ),
    "DLH": (
        "Dinas Lingkungan Hidup: Beban TPS & Persampahan",
        "Pemantauan kapasitas harian TPS dan status pengangkutan sampah di 15 kecamatan.",
    ),
}


def _safe_json(text: str | None) -> dict[str, Any]:
    if not text:
        return {}
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def _agency_status_list(agencies: list[Agency]) -> list[dict[str, Any]]:
    order = {"DISDUKCAPIL": 0, "DINSOS": 1, "DINKES": 2, "PU": 3, "DLH": 4}
    sorted_ag = sorted(agencies, key=lambda a: order.get(a.code, 99))
    return [
        {
            "code": a.code,
            "short_name": a.short_name,
            "name": a.name,
            "domain": a.domain,
            "color": a.color,
            "sync_status": a.sync_status,
            "total_records": a.total_records,
            "data_quality_score": a.data_quality_score,
        }
        for a in sorted_ag
    ]


def _serialize_conflict(c: DataConflict, reveal_pii: bool) -> dict[str, Any]:
    detail = _safe_json(c.detail_comparison_json)
    rec_a = dict(detail.get("record_a") or {})
    rec_b = dict(detail.get("record_b") or {})

    if not reveal_pii:
        rec_a.pop("entity_name_demo", None)
        rec_b.pop("entity_name_demo", None)
        if "address" in rec_a and c.agency_a_code in ("DINSOS", "DISDUKCAPIL"):
            rec_a["address"] = "*** (Disamarkan UU PDP)"
        if "address" in rec_b and c.agency_b_code in ("DINSOS", "DISDUKCAPIL"):
            rec_b["address"] = "*** (Disamarkan UU PDP)"

    return {
        "id": c.id,
        "conflict_code": c.conflict_code,
        "conflict_type": c.conflict_type,
        "severity": c.severity,
        "agency_a_code": c.agency_a_code,
        "agency_b_code": c.agency_b_code,
        "similarity_score": c.similarity_score,
        "kecamatan_code": c.kecamatan_code,
        "kecamatan_name": c.kecamatan_name,
        "summary": c.summary,
        "resolution_status": c.resolution_status,
        "steward_note": c.steward_note,
        "ai_explanation": detail.get("ai_explanation", ""),
        "record_a": rec_a,
        "record_b": rec_b,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None,
    }


def build_verval_records(
    db: Session,
    *,
    agency: str = "ALL",
    reveal_pii: bool = False,
) -> dict[str, Any]:
    selected = (agency or "ALL").upper().strip()
    if selected not in VALID_AGENCY_FILTERS:
        raise ValueError(
            f"Filter instansi tidak dikenal: {agency}. Gunakan salah satu dari {VALID_AGENCY_FILTERS}."
        )

    agencies = db.execute(select(Agency)).scalars().all()
    agencies_by_code = {a.code: a for a in agencies}
    connected_count = sum(1 for a in agencies if a.sync_status != "PENDING_SYNC")
    total_agencies = len(agencies) or 5
    agency_statuses = _agency_status_list(agencies)

    all_records = db.execute(select(CanonicalRecord).order_by(CanonicalRecord.id.asc())).scalars().all()
    all_conflicts = db.execute(select(DataConflict).order_by(DataConflict.id.desc())).scalars().all()

    title, subtitle = AGENCY_META_COPY[selected]

    if selected == "WILAYAH":
        return _build_wilayah_correlation_view(
            db=db,
            title=title,
            subtitle=subtitle,
            all_records=all_records,
            all_conflicts=all_conflicts,
            agency_statuses=agency_statuses,
            connected_count=connected_count,
            total_agencies=total_agencies,
            reveal_pii=reveal_pii,
        )

    if selected != "ALL":
        return _build_single_agency_view(
            selected=selected,
            title=title,
            subtitle=subtitle,
            agency_obj=agencies_by_code.get(selected),
            all_records=all_records,
            all_conflicts=all_conflicts,
            agency_statuses=agency_statuses,
            connected_count=connected_count,
            total_agencies=total_agencies,
            reveal_pii=reveal_pii,
        )

    return _build_citizen_reconciled_view(
        title=title,
        subtitle=subtitle,
        all_records=all_records,
        all_conflicts=all_conflicts,
        agency_statuses=agency_statuses,
        connected_count=connected_count,
        total_agencies=total_agencies,
        reveal_pii=reveal_pii,
    )


def _build_wilayah_correlation_view(
    *,
    db: Session,
    title: str,
    subtitle: str,
    all_records: list[CanonicalRecord],
    all_conflicts: list[DataConflict],
    agency_statuses: list[dict[str, Any]],
    connected_count: int,
    total_agencies: int,
    reveal_pii: bool,
) -> dict[str, Any]:
    corr = build_kecamatan_profiles(db)
    profiles = corr["kecamatan_profiles"]

    pu_connected = any(r.agency_code == "PU" for r in all_records)
    dlh_connected = any(r.agency_code == "DLH" for r in all_records)
    dinkes_connected = any(r.agency_code == "DINKES" for r in all_records)
    dinsos_connected = any(r.agency_code == "DINSOS" for r in all_records)
    wilayah_has_data = pu_connected or dlh_connected or dinkes_connected or dinsos_connected

    other_conflicts = [
        _serialize_conflict(c, reveal_pii)
        for c in all_conflicts
        if c.conflict_type not in ("STATUS_MISMATCH", "ENTITY_DUPLICATE")
    ]

    if not wilayah_has_data:
        kpis = [
            {
                "key": "kritis",
                "label": "Zona Kritis Lintas-OPD",
                "value": "0",
                "tone": "rose",
                "hint": "Belum ada data PU, DLH, Dinkes, atau Dinsos",
            },
            {
                "key": "tinggi",
                "label": "Zona Risiko Tinggi",
                "value": "0",
                "tone": "amber",
                "hint": "Terisi otomatis setelah data OPD masuk",
            },
            {
                "key": "terkendali",
                "label": "Sedang / Terkendali",
                "value": "0",
                "tone": "emerald",
                "hint": "Dari 15 kecamatan kode BPS Makassar",
            },
            {
                "key": "opd",
                "label": "OPD dalam Korelasi",
                "value": f"{connected_count}/{total_agencies}",
                "tone": "blue",
                "hint": "PU, DLH, Dinkes, Dinsos, Disdukcapil",
            },
        ]
        return {
            "agency": "WILAYAH",
            "title": title,
            "subtitle": subtitle,
            "sync_status": "PENDING_SYNC",
            "is_pii_domain": False,
            "pii_masked": False,
            "connected_agencies_count": connected_count,
            "total_agencies_count": total_agencies,
            "agency_statuses": agency_statuses,
            "kpis": kpis,
            "records": [],
            "other_conflicts": other_conflicts,
        }

    # Index records per (agency_code, kecamatan_code)
    by_ag_kec: dict[tuple[str, str], list[CanonicalRecord]] = {}
    for r in all_records:
        by_ag_kec.setdefault((r.agency_code, r.kecamatan_code), []).append(r)

    sev_rank = {"KRITIS": 4, "BERAT": 4, "TINGGI": 3, "SEDANG": 2, "RINGAN": 1, "RENDAH": 1, "NORMAL": 1}

    def _top_sev(rows: list[CanonicalRecord]) -> str:
        if not rows:
            return "BELUM"
        best = max(rows, key=lambda x: sev_rank.get((x.severity_level or "").upper(), 0))
        return (best.severity_level or "SEDANG").upper()

    rows_out: list[dict[str, Any]] = []
    for idx, prof in enumerate(profiles, start=1):
        kcode = prof["kecamatan_code"]
        pu_rows = by_ag_kec.get(("PU", kcode), [])
        dlh_rows = by_ag_kec.get(("DLH", kcode), [])
        dk_rows = by_ag_kec.get(("DINKES", kcode), [])
        ds_rows = by_ag_kec.get(("DINSOS", kcode), [])

        if pu_connected:
            pu_kritis = sum(1 for x in pu_rows if (x.severity_level or "").upper() in ("KRITIS", "BERAT"))
            pu_top_status = pu_rows[0].status_label if pu_rows else "Normal"
            pu_summary = (
                f"{len(pu_rows)} ruas ({pu_kritis} kritis): {pu_top_status}"
                if pu_kritis > 0
                else (f"{len(pu_rows)} ruas: {pu_top_status}" if pu_rows else "0 ruas terpantau")
            )
            pu_sev = _top_sev(pu_rows)
        else:
            pu_summary = "Belum tersambung"
            pu_sev = "SILO"

        if dlh_connected:
            max_tps = int(max((x.metric_value or 0 for x in dlh_rows), default=0))
            dlh_top_status = dlh_rows[0].status_label if dlh_rows else "Normal"
            dlh_summary = (
                f"{len(dlh_rows)} TPS (maks {max_tps}%): {dlh_top_status}"
                if dlh_rows
                else "0 TPS terpantau"
            )
            dlh_sev = _top_sev(dlh_rows)
        else:
            dlh_summary = "Belum tersambung"
            dlh_sev = "SILO"

        if dinkes_connected:
            dbd_sum = int(sum(x.metric_value or 0 for x in dk_rows))
            diare_sum = int(sum(x.secondary_metric or 0 for x in dk_rows))
            has_stunting = any("stunting" in (x.notes or "").lower() for x in dk_rows)
            dinkes_summary = (
                f"{len(dk_rows)} Puskesmas: {dbd_sum} DBD, {diare_sum} Diare"
                + (" (Risiko Stunting)" if has_stunting else "")
                if dk_rows
                else "0 laporan faskes"
            )
            dinkes_sev = _top_sev(dk_rows)
        else:
            dinkes_summary = "Belum tersambung"
            dinkes_sev = "SILO"

        open_kec_conflicts = prof["open_conflict_count"]
        if dinsos_connected:
            desil_1_2 = sum(
                1
                for x in ds_rows
                if "DESIL 1" in (x.indicator_name or "").upper() or "DESIL 2" in (x.indicator_name or "").upper()
            )
            dinsos_summary = f"{len(ds_rows)} penerima ({desil_1_2} Desil 1-2)"
            if open_kec_conflicts > 0:
                dinsos_summary += f", {open_kec_conflicts} konflik"
        else:
            dinsos_summary = "Belum tersambung"

        risk_level = prof["risk_level"]
        if risk_level == "KRITIS":
            bucket = "BERMASALAH"
        elif risk_level == "TINGGI":
            bucket = "PRIORITAS"
        else:
            bucket = "VALID"

        rows_out.append(
            {
                "id": idx,
                "agency_code": "WILAYAH",
                "entity_id": kcode,
                "entity_name": f"Kec. {prof['kecamatan_name']}",
                "kecamatan_code": kcode,
                "kecamatan_name": prof["kecamatan_name"],
                "kelurahan_name": f"{prof['population']:,} jiwa".replace(",", "."),
                "address": "",
                "pu_summary": pu_summary,
                "pu_severity": pu_sev,
                "dlh_summary": dlh_summary,
                "dlh_severity": dlh_sev,
                "dinkes_summary": dinkes_summary,
                "dinkes_severity": dinkes_sev,
                "dinsos_summary": dinsos_summary,
                "open_conflict_count": open_kec_conflicts,
                "compound_risk_score": prof["compound_risk_score"],
                "risk_level": risk_level,
                "connected_opds": prof["connected_opds"],
                "filter_bucket": bucket,
                "conflict": None,
            }
        )

    kritis_cnt = sum(1 for r in rows_out if r["risk_level"] == "KRITIS")
    tinggi_cnt = sum(1 for r in rows_out if r["risk_level"] == "TINGGI")
    terkendali_cnt = sum(1 for r in rows_out if r["risk_level"] in ("SEDANG", "RENDAH"))

    kpis = [
        {
            "key": "kritis",
            "label": "Zona Kritis Lintas-OPD",
            "value": str(kritis_cnt),
            "tone": "rose",
            "hint": "Drainase, TPS, & kesehatan butuh aksi bersama",
        },
        {
            "key": "tinggi",
            "label": "Zona Risiko Tinggi",
            "value": str(tinggi_cnt),
            "tone": "amber",
            "hint": "Perlu pencegahan & koordinasi kecamatan",
        },
        {
            "key": "terkendali",
            "label": "Sedang / Terkendali",
            "value": str(terkendali_cnt),
            "tone": "emerald",
            "hint": "Dari 15 kecamatan kode BPS Makassar",
        },
        {
            "key": "opd",
            "label": "OPD dalam Korelasi",
            "value": f"{connected_count}/{total_agencies}",
            "tone": "blue",
            "hint": "PU, DLH, Dinkes, Dinsos, Disdukcapil",
        },
    ]

    return {
        "agency": "WILAYAH",
        "title": title,
        "subtitle": subtitle,
        "sync_status": "CONNECTED" if connected_count == total_agencies else "PARTIAL",
        "is_pii_domain": False,
        "pii_masked": False,
        "connected_agencies_count": connected_count,
        "total_agencies_count": total_agencies,
        "agency_statuses": agency_statuses,
        "kpis": kpis,
        "records": rows_out,
        "other_conflicts": other_conflicts,
    }


def _build_single_agency_view(
    *,
    selected: str,
    title: str,
    subtitle: str,
    agency_obj: Agency | None,
    all_records: list[CanonicalRecord],
    all_conflicts: list[DataConflict],
    agency_statuses: list[dict[str, Any]],
    connected_count: int,
    total_agencies: int,
    reveal_pii: bool,
) -> dict[str, Any]:
    rows = [r for r in all_records if r.agency_code == selected]
    is_pii_domain = selected in ("DINSOS", "DISDUKCAPIL")
    pii_masked = is_pii_domain and (not reveal_pii)
    sync_status = agency_obj.sync_status if agency_obj else "PENDING_SYNC"

    conflict_by_record: dict[int, DataConflict] = {}
    for c in all_conflicts:
        for rid in (c.record_a_id, c.record_b_id):
            if rid is None:
                continue
            existing = conflict_by_record.get(rid)
            if existing is None or (existing.resolution_status != "OPEN" and c.resolution_status == "OPEN"):
                conflict_by_record[rid] = c

    serialized_rows: list[dict[str, Any]] = []
    for r in rows:
        linked = conflict_by_record.get(r.id)
        entity_id = r.entity_id_masked if pii_masked else r.entity_id_raw
        entity_name = r.entity_name_masked if pii_masked else r.entity_name_raw
        address = "*** (Disamarkan UU PDP)" if pii_masked else r.address

        status_upper = (r.status_label or "").upper()
        sev_upper = (r.severity_level or "").upper()
        if selected == "DISDUKCAPIL":
            bucket = "BERMASALAH" if ("MENINGGAL" in status_upper or "PINDAH" in status_upper) else "VALID"
        elif selected == "DINSOS":
            if linked and linked.resolution_status == "OPEN":
                bucket = "BERMASALAH"
            elif "NONAKTIF" in status_upper or "DIGABUNGKAN" in status_upper:
                bucket = "TERSINKRON"
            else:
                bucket = "VALID"
        else:
            if linked and linked.resolution_status == "OPEN":
                bucket = "BERMASALAH"
            elif sev_upper in ("KRITIS", "BERAT", "TINGGI"):
                bucket = "PRIORITAS"
            else:
                bucket = "VALID"

        serialized_rows.append(
            {
                "id": r.id,
                "agency_code": r.agency_code,
                "record_type": r.record_type,
                "entity_id": entity_id,
                "entity_name": entity_name,
                "kecamatan_code": r.kecamatan_code,
                "kecamatan_name": r.kecamatan_name,
                "kelurahan_name": r.kelurahan_name,
                "address": address,
                "indicator_name": r.indicator_name,
                "metric_value": r.metric_value,
                "secondary_metric": r.secondary_metric,
                "severity_level": r.severity_level,
                "status_label": r.status_label,
                "notes": r.notes,
                "recorded_at": r.recorded_at,
                "filter_bucket": bucket,
                "conflict": _serialize_conflict(linked, reveal_pii) if linked else None,
            }
        )

    if selected == "DISDUKCAPIL":
        aktif = sum(1 for r in rows if "AKTIF" in r.status_label.upper())
        meninggal = sum(1 for r in rows if "MENINGGAL" in r.status_label.upper())
        pindah = sum(1 for r in rows if "PINDAH" in r.status_label.upper())
        kpis = [
            {"key": "meninggal", "label": "Warga Meninggal", "value": str(meninggal), "tone": "rose", "hint": "Tercatat Akta Kematian resmi"},
            {"key": "pindah", "label": "Pindah Keluar", "value": str(pindah), "tone": "amber", "hint": "Tercatat SKPWNI pindah domisili"},
            {"key": "aktif", "label": "Status Aktif", "value": str(aktif), "tone": "emerald", "hint": "Terverifikasi e-KTP aktif"},
            {"key": "total", "label": "Total Data Rujukan", "value": str(len(rows)), "tone": "blue", "hint": "Penduduk sampel 15 kecamatan"},
        ]
    elif selected == "DINSOS":
        aktif_dtsen = sum(
            1
            for r in rows
            if "AKTIF" in r.status_label.upper() and "NONAKTIF" not in r.status_label.upper()
        )
        open_dinsos_conflicts = sum(
            1
            for c in all_conflicts
            if c.resolution_status == "OPEN" and (c.agency_a_code == "DINSOS" or c.agency_b_code == "DINSOS")
        )
        synced_count = sum(
            1
            for c in all_conflicts
            if c.resolution_status != "OPEN" and (c.agency_a_code == "DINSOS" or c.agency_b_code == "DINSOS")
        )
        kpis = [
            {"key": "konflik", "label": "Konflik Terbuka", "value": str(open_dinsos_conflicts), "tone": "rose", "hint": "Salah sasaran atau duplikat"},
            {"key": "total", "label": "Total Penerima DTSEN", "value": str(len(rows)), "tone": "blue", "hint": "Baris bansos Desil 1-5"},
            {"key": "aktif", "label": "Status Aktif DTSEN", "value": str(aktif_dtsen), "tone": "emerald", "hint": "PKH, BPNT & BLT aktif"},
            {"key": "synced", "label": "Tindak Lanjut Selesai", "value": str(synced_count), "tone": "amber", "hint": "Telah diverifikasi Walidata"},
        ]
    elif selected == "DINKES":
        total_dbd = int(sum(r.metric_value or 0 for r in rows))
        total_diare = int(sum(r.secondary_metric or 0 for r in rows))
        high_alert = sum(1 for r in rows if (r.severity_level or "").upper() in ("KRITIS", "TINGGI"))
        kpis = [
            {"key": "dbd", "label": "Total Kasus DBD", "value": str(total_dbd), "tone": "rose", "hint": "Akumulasi laporan Puskesmas"},
            {"key": "diare", "label": "Total Kasus Diare", "value": str(total_diare), "tone": "amber", "hint": "Terkait sanitasi & banjir"},
            {"key": "waspada", "label": "Zona Kritis / Tinggi", "value": str(high_alert), "tone": "emerald", "hint": "Termasuk fokus stunting"},
            {"key": "total", "label": "Faskes / Puskesmas", "value": str(len(rows)), "tone": "blue", "hint": "Laporan surveilans masuk"},
        ]
    elif selected == "PU":
        kritis_berat = sum(1 for r in rows if (r.severity_level or "").upper() in ("KRITIS", "BERAT"))
        tersumbat = sum(1 for r in rows if "NORMAL" not in (r.status_label or "").upper())
        panjang_m = int(sum(r.metric_value or 0 for r in rows))
        kpis = [
            {"key": "kritis", "label": "Rusak Kritis / Berat", "value": str(kritis_berat), "tone": "rose", "hint": "Prioritas pengerukan PU"},
            {"key": "tersumbat", "label": "Perlu Penanganan", "value": str(tersumbat), "tone": "amber", "hint": "Tersumbat / perlu keruk"},
            {"key": "total", "label": "Titik Drainase", "value": str(len(rows)), "tone": "blue", "hint": "Tersebar di 15 kecamatan"},
            {"key": "panjang", "label": "Total Ruas Terpantau", "value": f"{panjang_m:,} m".replace(",", "."), "tone": "emerald", "hint": "Panjang saluran tercatat"},
        ]
    else:  # DLH
        overkap = sum(
            1
            for r in rows
            if (r.metric_value or 0) >= 90 or (r.severity_level or "").upper() in ("KRITIS", "TINGGI")
        )
        avg_load = round(sum(r.metric_value or 0 for r in rows) / len(rows), 1) if rows else 0.0
        normal_cnt = sum(1 for r in rows if (r.severity_level or "").upper() in ("SEDANG", "RENDAH"))
        kpis = [
            {"key": "over", "label": "Overkapasitas / Padat", "value": str(overkap), "tone": "rose", "hint": "Butuh tambahan ritase"},
            {"key": "avg", "label": "Rata-rata Beban TPS", "value": f"{avg_load}%", "tone": "amber", "hint": "Rasio kapasitas harian"},
            {"key": "normal", "label": "Terjadwal / Normal", "value": str(normal_cnt), "tone": "emerald", "hint": "Pengangkutan terkendali"},
            {"key": "total", "label": "Total TPS Terpantau", "value": str(len(rows)), "tone": "blue", "hint": "Jaringan TPS Kota Makassar"},
        ]

    agency_conflicts = [
        _serialize_conflict(c, reveal_pii)
        for c in all_conflicts
        if c.agency_a_code == selected or c.agency_b_code == selected
    ]

    return {
        "agency": selected,
        "title": title,
        "subtitle": subtitle,
        "sync_status": sync_status,
        "is_pii_domain": is_pii_domain,
        "pii_masked": pii_masked,
        "connected_agencies_count": connected_count,
        "total_agencies_count": total_agencies,
        "agency_statuses": agency_statuses,
        "kpis": kpis,
        "records": serialized_rows,
        "other_conflicts": agency_conflicts,
    }


def _build_citizen_reconciled_view(
    *,
    title: str,
    subtitle: str,
    all_records: list[CanonicalRecord],
    all_conflicts: list[DataConflict],
    agency_statuses: list[dict[str, Any]],
    connected_count: int,
    total_agencies: int,
    reveal_pii: bool,
) -> dict[str, Any]:
    pii_masked = not reveal_pii

    capil_records = [r for r in all_records if r.agency_code == "DISDUKCAPIL"]
    dinsos_records = [r for r in all_records if r.agency_code == "DINSOS"]
    capil_connected = len(capil_records) > 0
    dinsos_connected = len(dinsos_records) > 0

    capil_by_id = {r.id: r for r in capil_records}
    capil_by_nik = {r.entity_id_raw.strip(): r for r in capil_records if r.entity_id_raw.strip()}

    mismatch_by_dinsos_id: dict[int, DataConflict] = {}
    duplicate_by_dinsos_id: dict[int, DataConflict] = {}
    other_conflicts: list[dict[str, Any]] = []

    for c in all_conflicts:
        if c.conflict_type == "STATUS_MISMATCH" and c.record_a_id is not None:
            mismatch_by_dinsos_id[c.record_a_id] = c
        elif c.conflict_type == "ENTITY_DUPLICATE":
            if c.record_a_id is not None:
                duplicate_by_dinsos_id.setdefault(c.record_a_id, c)
            if c.record_b_id is not None:
                duplicate_by_dinsos_id.setdefault(c.record_b_id, c)
        else:
            other_conflicts.append(_serialize_conflict(c, reveal_pii))

    reconciled_rows: list[dict[str, Any]] = []

    if not capil_connected and not dinsos_connected:
        kpis = [
            {
                "key": "mismatch",
                "label": "Tidak Cocok SIAK",
                "value": "0",
                "tone": "rose",
                "hint": "Menunggu data Disdukcapil dan Dinas Sosial",
            },
            {
                "key": "dup",
                "label": "Terdaftar Ganda",
                "value": "0",
                "tone": "amber",
                "hint": "Terdeteksi otomatis setelah data Dinsos masuk",
            },
            {
                "key": "status_capil",
                "label": "Data Disdukcapil",
                "value": "Belum masuk",
                "tone": "blue",
                "hint": "Unggah CSV SIAK rujukan kependudukan",
            },
            {
                "key": "status_dinsos",
                "label": "Data Dinas Sosial",
                "value": "Belum masuk",
                "tone": "emerald",
                "hint": "Unggah CSV DTSEN penerima bantuan",
            },
        ]
        return {
            "agency": "ALL",
            "title": title,
            "subtitle": subtitle,
            "sync_status": "PENDING_SYNC",
            "is_pii_domain": True,
            "pii_masked": pii_masked,
            "connected_agencies_count": connected_count,
            "total_agencies_count": total_agencies,
            "agency_statuses": agency_statuses,
            "kpis": kpis,
            "records": [],
            "other_conflicts": other_conflicts,
        }

    if not dinsos_connected:
        for cap in capil_records:
            cap_status_upper = (cap.status_label or "").upper()
            is_risk = "MENINGGAL" in cap_status_upper or "PINDAH" in cap_status_upper

            if is_risk:
                verdict = "PERLU_CEK_DINSOS"
                verdict_label = "Perlu cek Dinsos"
                bucket = "BERMASALAH"
                sort_rank = 1
            else:
                verdict = "MENUNGGU_DINSOS"
                verdict_label = "Menunggu data Dinsos"
                bucket = "VALID"
                sort_rank = 2

            reconciled_rows.append(
                {
                    "id": cap.id,
                    "sort_rank": sort_rank,
                    "entity_id": cap.entity_id_masked if pii_masked else cap.entity_id_raw,
                    "entity_name": cap.entity_name_masked if pii_masked else cap.entity_name_raw,
                    "dinsos_name": None,
                    "capil_name": cap.entity_name_masked if pii_masked else cap.entity_name_raw,
                    "kecamatan_code": cap.kecamatan_code,
                    "kecamatan_name": cap.kecamatan_name,
                    "kelurahan_name": cap.kelurahan_name,
                    "address": "*** (Disamarkan UU PDP)" if pii_masked else cap.address,
                    "dinsos_program": "Belum tersambung",
                    "dinsos_status": "",
                    "capil_status": cap.status_label,
                    "capil_notes": cap.notes,
                    "verdict": verdict,
                    "verdict_label": verdict_label,
                    "filter_bucket": bucket,
                    "ai_similarity": None,
                    "conflict": None,
                }
            )

        reconciled_rows.sort(key=lambda x: (x["sort_rank"], x["kecamatan_name"]))
        at_risk_capil = sum(1 for r in reconciled_rows if r["verdict"] == "PERLU_CEK_DINSOS")
        aktif_capil = len(capil_records) - at_risk_capil
        kpis = [
            {
                "key": "rawan",
                "label": "Meninggal / Pindah di SIAK",
                "value": str(at_risk_capil),
                "tone": "rose",
                "hint": "Perlu dicocokkan setelah data Dinsos masuk",
            },
            {
                "key": "siak",
                "label": "Data Rujukan SIAK",
                "value": str(len(capil_records)),
                "tone": "blue",
                "hint": "Catatan penduduk Disdukcapil",
            },
            {
                "key": "aktif",
                "label": "Status Aktif",
                "value": str(aktif_capil),
                "tone": "emerald",
                "hint": "Terverifikasi e-KTP aktif",
            },
            {
                "key": "status_dinsos",
                "label": "Data Dinas Sosial",
                "value": "Belum masuk",
                "tone": "amber",
                "hint": "Unggah CSV DTSEN untuk mulai pencocokan",
            },
        ]
    elif not capil_connected:
        for rec in dinsos_records:
            dup_c = duplicate_by_dinsos_id.get(rec.id)
            if dup_c and dup_c.resolution_status == "OPEN":
                verdict = "DUPLIKAT"
                verdict_label = "Terdaftar ganda"
                bucket = "BERMASALAH"
                sort_rank = 1
            elif dup_c and dup_c.resolution_status != "OPEN":
                verdict = "TERSINKRON"
                verdict_label = (
                    "Diperbarui"
                    if dup_c.resolution_status == "VERIFIED_SYNCED"
                    else "Dikirim ke OPD"
                )
                bucket = "VALID"
                sort_rank = 2
            elif "NONAKTIF" in (rec.status_label or "").upper() or "DIGABUNGKAN" in (rec.status_label or "").upper():
                verdict = "TERSINKRON"
                verdict_label = "Sudah nonaktif"
                bucket = "VALID"
                sort_rank = 2
            else:
                verdict = "MENUNGGU_CAPIL"
                verdict_label = "Menunggu data Disdukcapil"
                bucket = "VALID"
                sort_rank = 3

            dinsos_display_name = rec.entity_name_masked if pii_masked else rec.entity_name_raw
            reconciled_rows.append(
                {
                    "id": rec.id,
                    "sort_rank": sort_rank,
                    "entity_id": rec.entity_id_masked if pii_masked else rec.entity_id_raw,
                    "entity_name": dinsos_display_name,
                    "dinsos_name": dinsos_display_name,
                    "capil_name": None,
                    "kecamatan_code": rec.kecamatan_code,
                    "kecamatan_name": rec.kecamatan_name,
                    "kelurahan_name": rec.kelurahan_name,
                    "address": "*** (Disamarkan UU PDP)" if pii_masked else rec.address,
                    "dinsos_program": rec.indicator_name,
                    "dinsos_status": rec.status_label,
                    "capil_status": "Belum tersambung",
                    "capil_notes": "",
                    "verdict": verdict,
                    "verdict_label": verdict_label,
                    "filter_bucket": bucket,
                    "ai_similarity": round(dup_c.similarity_score * 100, 1) if dup_c else None,
                    "conflict": _serialize_conflict(dup_c, reveal_pii) if dup_c else None,
                }
            )

        reconciled_rows.sort(key=lambda x: (x["sort_rank"], x["kecamatan_name"], x["id"]))
        duplikat_rows = sum(1 for r in reconciled_rows if r["verdict"] == "DUPLIKAT")
        menunggu_capil = sum(1 for r in reconciled_rows if r["verdict"] == "MENUNGGU_CAPIL")
        open_dup_conflicts = sum(
            1 for c in all_conflicts if c.conflict_type == "ENTITY_DUPLICATE" and c.resolution_status == "OPEN"
        )
        kpis = [
            {
                "key": "dup",
                "label": "Terdaftar Ganda",
                "value": str(open_dup_conflicts),
                "tone": "rose" if open_dup_conflicts > 0 else "amber",
                "hint": f"{open_dup_conflicts} pasang ({duplikat_rows} baris penerima ganda)",
            },
            {
                "key": "total",
                "label": "Total Penerima DTSEN",
                "value": str(len(reconciled_rows)),
                "tone": "blue",
                "hint": "Data Dinas Sosial sudah masuk",
            },
            {
                "key": "status_capil",
                "label": "Data Disdukcapil",
                "value": "Belum masuk",
                "tone": "amber",
                "hint": "Unggah CSV SIAK untuk cek meninggal & pindah",
            },
            {
                "key": "menunggu",
                "label": "Menunggu Cek SIAK",
                "value": str(menunggu_capil),
                "tone": "emerald",
                "hint": "Otomatis dicocokkan per NIK setelah SIAK masuk",
            },
        ]
    else:
        for rec in dinsos_records:
            mismatch_c = mismatch_by_dinsos_id.get(rec.id)
            dup_c = duplicate_by_dinsos_id.get(rec.id)

            cap_match: CanonicalRecord | None = None
            if mismatch_c and mismatch_c.record_b_id:
                cap_match = capil_by_id.get(mismatch_c.record_b_id)
            if cap_match is None and rec.entity_id_raw.strip():
                cap_match = capil_by_nik.get(rec.entity_id_raw.strip())

            active_conflict: DataConflict | None = mismatch_c or dup_c

            if mismatch_c and mismatch_c.resolution_status == "OPEN":
                verdict = "SALAH_SASARAN"
                verdict_label = f"Tidak cocok SIAK ({cap_match.status_label.title() if cap_match else 'Beda status'})"
                bucket = "BERMASALAH"
                sort_rank = 1
            elif dup_c and dup_c.resolution_status == "OPEN":
                verdict = "DUPLIKAT"
                verdict_label = "Terdaftar ganda"
                bucket = "BERMASALAH"
                sort_rank = 2
            elif active_conflict and active_conflict.resolution_status != "OPEN":
                verdict = "TERSINKRON"
                verdict_label = (
                    "Diperbarui"
                    if active_conflict.resolution_status == "VERIFIED_SYNCED"
                    else "Dikirim ke OPD"
                )
                bucket = "VALID"
                sort_rank = 3
            elif "NONAKTIF" in (rec.status_label or "").upper() or "DIGABUNGKAN" in (rec.status_label or "").upper():
                verdict = "TERSINKRON"
                verdict_label = "Sudah nonaktif"
                bucket = "VALID"
                sort_rank = 3
            else:
                verdict = "VALID"
                verdict_label = "Sesuai"
                bucket = "VALID"
                sort_rank = 4

            dinsos_display_name = rec.entity_name_masked if pii_masked else rec.entity_name_raw
            capil_display_name = (
                (cap_match.entity_name_masked if pii_masked else cap_match.entity_name_raw)
                if cap_match
                else None
            )

            reconciled_rows.append(
                {
                    "id": rec.id,
                    "sort_rank": sort_rank,
                    "entity_id": rec.entity_id_masked if pii_masked else rec.entity_id_raw,
                    "entity_name": dinsos_display_name,
                    "dinsos_name": dinsos_display_name,
                    "capil_name": capil_display_name,
                    "kecamatan_code": rec.kecamatan_code,
                    "kecamatan_name": rec.kecamatan_name,
                    "kelurahan_name": rec.kelurahan_name,
                    "address": "*** (Disamarkan UU PDP)" if pii_masked else rec.address,
                    "dinsos_program": rec.indicator_name,
                    "dinsos_status": rec.status_label,
                    "capil_status": cap_match.status_label if cap_match else "BELUM DITEMUKAN",
                    "capil_notes": cap_match.notes if cap_match else "",
                    "verdict": verdict,
                    "verdict_label": verdict_label,
                    "filter_bucket": bucket,
                    "ai_similarity": round(active_conflict.similarity_score * 100, 1) if active_conflict else None,
                    "conflict": _serialize_conflict(active_conflict, reveal_pii) if active_conflict else None,
                }
            )

        reconciled_rows.sort(key=lambda x: (x["sort_rank"], x["kecamatan_name"], x["id"]))

        salah_sasaran = sum(1 for r in reconciled_rows if r["verdict"] == "SALAH_SASARAN")
        duplikat_rows = sum(1 for r in reconciled_rows if r["verdict"] == "DUPLIKAT")
        valid_or_synced = sum(1 for r in reconciled_rows if r["verdict"] in ("VALID", "TERSINKRON"))
        open_dup_conflicts = sum(
            1 for c in all_conflicts if c.conflict_type == "ENTITY_DUPLICATE" and c.resolution_status == "OPEN"
        )

        kpis = [
            {
                "key": "mismatch",
                "label": "Tidak Cocok SIAK",
                "value": str(salah_sasaran),
                "tone": "rose",
                "hint": "Aktif di Dinsos, tetapi meninggal atau pindah di SIAK",
            },
            {
                "key": "dup",
                "label": "Terdaftar Ganda",
                "value": str(open_dup_conflicts),
                "tone": "amber",
                "hint": f"{open_dup_conflicts} pasang ({duplikat_rows} baris penerima ganda)",
            },
            {
                "key": "valid",
                "label": "Sesuai / Diperbarui",
                "value": str(valid_or_synced),
                "tone": "emerald",
                "hint": "Cocok dengan data SIAK Disdukcapil",
            },
            {
                "key": "total",
                "label": "Total Diperiksa",
                "value": str(len(reconciled_rows)),
                "tone": "blue",
                "hint": "Penerima DTSEN dicocokkan per NIK",
            },
        ]

    for row in reconciled_rows:
        row.pop("sort_rank", None)

    has_open_citizen_conflicts = any(
        c.resolution_status == "OPEN" and c.conflict_type in ("STATUS_MISMATCH", "ENTITY_DUPLICATE")
        for c in all_conflicts
    )
    overall_status = (
        "NEEDS_REVIEW"
        if has_open_citizen_conflicts
        else ("CONNECTED" if (capil_connected and dinsos_connected) else "PARTIAL")
    )

    return {
        "agency": "ALL",
        "title": title,
        "subtitle": subtitle,
        "sync_status": overall_status,
        "is_pii_domain": True,
        "pii_masked": pii_masked,
        "connected_agencies_count": connected_count,
        "total_agencies_count": total_agencies,
        "agency_statuses": agency_statuses,
        "kpis": kpis,
        "records": reconciled_rows,
        "other_conflicts": other_conflicts,
    }
