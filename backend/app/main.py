"""SIMPUL: FastAPI Core Interoperability & Cross-OPD Governance Backend."""

from __future__ import annotations

import asyncio
import json
import os
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timezone
from typing import Any

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from .config import AGENCIES_BY_CODE, SAMPLE_FILES_DIR
from .database import Base, SessionLocal, engine, get_db
from .models import (
    Agency,
    AuditLog,
    CanonicalRecord,
    DataConflict,
    DataSharingPolicy,
    IngestionJob,
    McpCallLog,
    SystemSetting,
    User,
)
from .schemas import (
    ColabUrlRequest,
    CommitIngestionRequest,
    ConflictResolutionRequest,
    ExchangeSimulationRequest,
    LoginRequest,
    McpToolCallRequest,
    PolicyUpdateRequest,
    SemanticSearchQuery,
)
from .services.ai_client import ai_client
from .services.auth import (
    actor_agency_for,
    actor_label_for,
    assert_agency_upload_access,
    assert_conflict_access,
    assert_verval_view_access,
    create_access_token,
    get_current_user,
    require_walidata,
    serialize_user,
    verify_password,
)
from .services.conflict_detector import recompute_agency_quality
from .services.correlator import (
    build_kecamatan_profiles,
    build_overview_dashboard,
    run_cross_opd_semantic_search,
)
from .services.emonev import build_emonev_unified_dashboard, detect_budget_vs_field_gaps
from .services.governance import log_audit, simulate_inter_opd_exchange
from .services.ingestion import commit_ingestion, preview_schema_mapping
from .services.mcp_bridge import (
    MCP_TOOL_MANIFEST,
    build_policy_briefing,
    execute_mcp_tool,
    read_mcp_resource,
    resolve_kecamatan_360,
)
from .services.verval import build_verval_records
from .seed import seed_initial_data


class ConnectionManager:
    def __init__(self) -> None:
        self.active: list[WebSocket] = []

    async def connect(self, ws: WebSocket) -> None:
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket) -> None:
        if ws in self.active:
            self.active.remove(ws)

    async def broadcast(self, event_type: str, payload: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        message = json.dumps({"event": event_type, "payload": payload, "ts": datetime.now(timezone.utc).isoformat()})
        for ws in list(self.active):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)


ws_manager = ConnectionManager()


async def _watch_colab_health() -> None:
    """Periodically verify remote Colab tunnel and broadcast live mode changes."""
    last_mode = ai_client._build_status_payload()["mode"]
    while True:
        await asyncio.sleep(20)
        if not ai_client.colab_url:
            last_mode = "LOCAL_FALLBACK"
            continue
        status = await asyncio.to_thread(ai_client.check_remote_health)
        if status["mode"] != last_mode:
            last_mode = status["mode"]
            await ws_manager.broadcast("AI_STATUS_CHANGED", status)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_initial_data(db, force_reset=False)
        env_ai_url = (os.getenv("SIMPUL_AI_URL") or os.getenv("SATUKOTA_AI_URL") or "").strip()
        if env_ai_url:
            ai_client.set_colab_url(env_ai_url)
        else:
            saved_url = db.get(SystemSetting, "colab_ai_url")
            if saved_url and saved_url.value:
                ai_client.set_colab_url(saved_url.value)
    finally:
        db.close()
    watcher = asyncio.create_task(_watch_colab_health())
    try:
        yield
    finally:
        watcher.cancel()
        with suppress(asyncio.CancelledError):
            await watcher


app = FastAPI(
    title="SIMPUL: Makassar Cross-OPD Interoperability & Governance Hub",
    description="API Inti Interoperabilitas Data Antar-Instansi Berbasis AI Kota Makassar (Hackathon DevFest Makassar)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "SIMPUL Core Backend",
        "ai": ai_client.get_status(),
    }


# --- Authentication & Role-Based Access Control (2 Peran: WALIDATA & OPD_OPERATOR) ---


@app.get("/api/auth/demo-accounts")
def api_auth_demo_accounts(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    users = (
        db.execute(select(User).where(User.is_active.is_(True)).order_by(User.id.asc()))
        .scalars()
        .all()
    )
    return [
        {
            "username": u.username,
            "full_name": u.full_name,
            "title": u.title,
            "role": u.role,
            "role_label": "Walidata" if u.role == "WALIDATA" else "Operator OPD",
            "agency_code": u.agency_code,
        }
        for u in users
    ]


@app.post("/api/auth/login")
def api_auth_login(req: LoginRequest, db: Session = Depends(get_db)) -> dict[str, Any]:
    username = req.username.strip().lower()
    user = db.execute(select(User).where(User.username == username)).scalar_one_or_none()
    if not user or not user.is_active or not verify_password(req.password, user.password_hash):
        log_audit(
            db,
            actor_role="ANONYMOUS",
            actor_agency="UNKNOWN",
            target_agency="AUTH_SERVICE",
            action_type="USER_LOGIN_FAILED",
            resource_summary=f"Percobaan login gagal untuk username '{username}'.",
            pii_masked=True,
            record_count=0,
            status="DENIED",
        )
        db.commit()
        raise HTTPException(
            status_code=401,
            detail="Username atau kata sandi salah. Periksa kembali akun Anda.",
        )

    user.last_login_at = datetime.now(timezone.utc)
    log_audit(
        db,
        actor_role=actor_label_for(user),
        actor_agency=actor_agency_for(user),
        target_agency="AUTH_SERVICE",
        action_type="USER_LOGIN",
        resource_summary=f"Login berhasil sebagai {user.full_name} ({user.role}{f' / {user.agency_code}' if user.agency_code else ''}).",
        pii_masked=True,
        record_count=0,
        status="SUCCESS",
    )
    db.commit()
    token = create_access_token(user)
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": serialize_user(user),
    }


@app.get("/api/auth/me")
def api_auth_me(current_user: User = Depends(get_current_user)) -> dict[str, Any]:
    return serialize_user(current_user)


@app.post("/api/auth/logout")
def api_auth_logout(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    log_audit(
        db,
        actor_role=actor_label_for(current_user),
        actor_agency=actor_agency_for(current_user),
        target_agency="AUTH_SERVICE",
        action_type="USER_LOGOUT",
        resource_summary=f"Logout akun {current_user.username} ({current_user.role}).",
        pii_masked=True,
        record_count=0,
        status="SUCCESS",
    )
    db.commit()
    return {"status": "logged_out"}


# --- Dashboard & Analytics ---


@app.get("/api/dashboard/overview")
def api_overview(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _ = current_user
    return build_overview_dashboard(db)


@app.get("/api/emonev/dashboard")
def api_emonev_dashboard(
    tahun: int = 2026,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _ = current_user
    return build_emonev_unified_dashboard(db, tahun=tahun)


@app.get("/api/analytics/budget-gaps")
def api_budget_gaps(
    min_risk_score: float = 60.0,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _ = current_user
    gaps = detect_budget_vs_field_gaps(db, min_risk_score=min_risk_score)
    return {"count": len(gaps), "min_risk_score": min_risk_score, "gaps": gaps}


@app.get("/api/analytics/kecamatan/{kecamatan}")
def api_kecamatan_360(
    kecamatan: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _ = current_user
    return resolve_kecamatan_360(db, kecamatan)


@app.get("/api/verval/records")
def api_verval_records(
    agency: str = "ALL",
    reveal_pii: bool = False,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    assert_verval_view_access(current_user, agency, reveal_pii)
    try:
        res = build_verval_records(db, agency=agency, reveal_pii=reveal_pii)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    if reveal_pii and res.get("is_pii_domain"):
        log_audit(
            db,
            actor_role=actor_label_for(current_user),
            actor_agency=actor_agency_for(current_user),
            target_agency=agency.upper(),
            action_type="PII_REVEAL",
            resource_summary=f"Walidata {current_user.username} membuka sensor NIK/nama (Mode Verifikasi UU PDP) pada tampilan {agency.upper()}.",
            pii_masked=False,
            record_count=len(res.get("records", [])),
            status="AUTHORIZED",
        )
        db.commit()
    return res


# --- MCP (Model Context Protocol) Bridge & Inspector (WALIDATA Only) ---


@app.get("/api/mcp/tools")
def api_mcp_manifest(current_user: User = Depends(require_walidata)) -> dict[str, Any]:
    _ = current_user
    return {
        **MCP_TOOL_MANIFEST,
        "mcp_client_config": {
            "mcpServers": {
                "simpul-makassar": {
                    "command": "uv",
                    "args": [
                        "--directory",
                        "/home/alpha/Documents/lontara/mcp-server",
                        "run",
                        "python",
                        "server.py",
                    ],
                    "env": {"SIMPUL_API_URL": "http://127.0.0.1:8000"},
                }
            }
        },
    }


@app.post("/api/mcp/call")
async def api_mcp_call(
    req: McpToolCallRequest,
    current_user: User = Depends(require_walidata),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    caller_name = f"{req.caller} ({current_user.username})"
    res = execute_mcp_tool(
        db,
        tool_name=req.tool_name,
        arguments=req.arguments,
        caller=caller_name,
    )
    await ws_manager.broadcast(
        "MCP_TOOL_CALLED",
        {
            "tool_name": req.tool_name,
            "caller": caller_name,
            "status": res["status"],
            "summary": res["summary"],
            "latency_ms": res["latency_ms"],
        },
    )
    if req.tool_name in ("sync_opd_dataset", "resolve_data_conflict") and res["status"] == "SUCCESS":
        await ws_manager.broadcast("DATA_REFRESH", {"source": f"MCP:{req.tool_name}"})
    return res


@app.get("/api/mcp/resource")
def api_mcp_resource(
    uri: str,
    current_user: User = Depends(require_walidata),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _ = current_user
    try:
        return {"uri": uri, "content": read_mcp_resource(db, uri)}
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@app.get("/api/mcp/logs")
def api_mcp_logs(
    limit: int = 25,
    current_user: User = Depends(require_walidata),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = current_user
    rows = db.execute(select(McpCallLog).order_by(McpCallLog.id.desc()).limit(limit)).scalars().all()
    return [
        {
            "id": l.id,
            "caller": l.caller,
            "tool_name": l.tool_name,
            "arguments": json.loads(l.arguments_json or "{}"),
            "result_summary": l.result_summary,
            "status": l.status,
            "latency_ms": l.latency_ms,
            "created_at": l.created_at.isoformat() if l.created_at else None,
        }
        for l in rows
    ]


@app.get("/api/analytics/map")
def api_map_data(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _ = current_user
    corr = build_kecamatan_profiles(db)
    records = db.execute(select(CanonicalRecord)).scalars().all()
    markers = []
    for r in records:
        if r.latitude is None or r.longitude is None:
            continue
        is_pii = r.record_type in ("POPULATION", "SOCIAL_AID")
        markers.append(
            {
                "id": r.id,
                "agency_code": r.agency_code,
                "record_type": r.record_type,
                "kecamatan_code": r.kecamatan_code,
                "kecamatan_name": r.kecamatan_name,
                "kelurahan_name": r.kelurahan_name,
                "label": r.entity_name_masked if is_pii else r.entity_name_raw,
                "indicator_name": r.indicator_name,
                "metric_value": r.metric_value,
                "secondary_metric": r.secondary_metric,
                "severity_level": r.severity_level,
                "status_label": r.status_label,
                "lat": r.latitude,
                "lng": r.longitude,
                "notes": r.notes,
            }
        )
    return {
        "kecamatan_profiles": corr["kecamatan_profiles"],
        "joint_recommendations": corr["joint_recommendations"],
        "markers": markers,
    }


@app.post("/api/analytics/search")
def api_semantic_search(
    req: SemanticSearchQuery,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _ = current_user
    return run_cross_opd_semantic_search(db, req.query, top_k=req.top_k)


# --- OPD Connector & AI Schema Mapping ---


@app.get("/api/agencies")
def api_agencies(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = current_user
    agencies = db.execute(select(Agency)).scalars().all()
    return [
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
            "sample_file": AGENCIES_BY_CODE.get(a.code, {}).get("sample_file"),
        }
        for a in agencies
    ]


@app.get("/api/samples")
def api_list_samples(current_user: User = Depends(get_current_user)) -> list[dict[str, Any]]:
    samples = [
        {
            "agency_code": "DISDUKCAPIL",
            "filename": "disdukcapil_siak_makassar.csv",
            "title": "CSV Disdukcapil (Data Rujukan SIAK 50 Warga)",
            "description": "50 baris rujukan penduduk 15 kecamatan termasuk 7 Meninggal (Akta Kematian) & 6 Pindah Keluar (SKPWNI).",
        },
        {
            "agency_code": "DINSOS",
            "filename": "dinsos_dtsen_makassar.csv",
            "title": "CSV Dinas Sosial (Verval DTSEN Desil 1-5)",
            "description": "55 baris penerima bansos DTSEN (15 kecamatan) dengan typo wilayah & variasi nama. Memicu 10 konflik Tidak cocok SIAK + 4 pasang ganda.",
        },
        {
            "agency_code": "DINKES",
            "filename": "dinkes_surveilans_stunting_makassar.csv",
            "title": "CSV Dinas Kesehatan (Surveilans DBD, Diare & Stunting)",
            "description": "45 laporan Puskesmas nyata Makassar dengan kolom non-standar & typo wilayah.",
        },
        {
            "agency_code": "PU",
            "filename": "pu_drainase_banjir_makassar.csv",
            "title": "CSV Dinas PU (40 Ruas Drainase & Titik Genangan)",
            "description": "40 ruas drainase Kota Makassar lintas 15 kecamatan lengkap dengan koordinat dan status saluran.",
        },
        {
            "agency_code": "DLH",
            "filename": "dlh_tps_persampahan_makassar.csv",
            "title": "CSV DLH (35 Titik TPS & Beban Kapasitas)",
            "description": "35 titik TPS dan zona TPA Tamangapa lengkap dengan persentase kapasitas dan status angkut.",
        },
    ]
    if current_user.role != "WALIDATA":
        return [s for s in samples if s["agency_code"] == current_user.agency_code]
    return samples


@app.get("/api/samples/{agency_code}/download")
def api_download_sample(
    agency_code: str,
    variant: str = "sample",
    current_user: User = Depends(get_current_user),
) -> FileResponse:
    code = agency_code.upper()
    meta = AGENCIES_BY_CODE.get(code)
    if not meta:
        raise HTTPException(status_code=404, detail=f"OPD tidak dikenal: {agency_code}")
    assert_agency_upload_access(current_user, code)
    filename = meta.get("baseline_file") if variant == "baseline" else meta.get("sample_file")
    if not filename:
        raise HTTPException(status_code=404, detail=f"File CSV tidak tersedia untuk {agency_code}")
    file_path = SAMPLE_FILES_DIR / filename
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File CSV tidak ditemukan di server")
    return FileResponse(path=file_path, media_type="text/csv", filename=filename)


@app.post("/api/ingestion/preview-sample/{agency_code}")
def api_preview_sample(
    agency_code: str,
    current_user: User = Depends(get_current_user),
) -> dict[str, Any]:
    code = agency_code.upper()
    meta = AGENCIES_BY_CODE.get(code)
    if not meta or not meta.get("sample_file"):
        raise HTTPException(status_code=404, detail=f"File sampel mentah tidak tersedia untuk {agency_code}")
    assert_agency_upload_access(current_user, code)
    sample_path = SAMPLE_FILES_DIR / meta["sample_file"]
    if not sample_path.exists():
        raise HTTPException(status_code=404, detail="File sampel tidak ditemukan di server")
    return preview_schema_mapping(code, meta["sample_file"], sample_path.read_bytes())


@app.post("/api/ingestion/preview")
async def api_preview_upload(
    agency_code: str = Form(...),
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
) -> dict[str, Any]:
    code = agency_code.upper()
    if code not in AGENCIES_BY_CODE:
        raise HTTPException(status_code=400, detail=f"Kode OPD tidak valid: {code}")
    assert_agency_upload_access(current_user, code)
    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="File kosong")
    return preview_schema_mapping(code, file.filename or "upload.csv", content)


@app.post("/api/ingestion/commit")
async def api_commit_ingestion(
    req: CommitIngestionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    code = req.agency_code.upper()
    if code not in AGENCIES_BY_CODE:
        raise HTTPException(status_code=400, detail=f"Kode OPD tidak valid: {code}")
    assert_agency_upload_access(current_user, code)
    result = commit_ingestion(
        db,
        agency_code=code,
        filename=req.filename,
        rows=req.rows,
        mapping=req.mapping,
        source_type=req.source_type,
        actor_role=actor_label_for(current_user),
        actor_agency=actor_agency_for(current_user),
    )
    await ws_manager.broadcast(
        "OPD_SYNCED",
        {
            "agency_code": code,
            "agency_name": AGENCIES_BY_CODE[code]["name"],
            "mapped_row_count": result["mapped_row_count"],
            "normalized_wilayah_count": result["normalized_wilayah_count"],
            "conflicts_created": result["conflicts_created"],
            "ai_engine_used": result["ai_engine_used"],
        },
    )
    return result


@app.get("/api/ingestion/jobs")
def api_ingestion_jobs(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(IngestionJob).order_by(IngestionJob.id.desc())
    if current_user.role != "WALIDATA" and current_user.agency_code:
        stmt = stmt.where(IngestionJob.agency_code == current_user.agency_code)
    jobs = db.execute(stmt.limit(25)).scalars().all()
    return [
        {
            "id": j.id,
            "job_code": j.job_code,
            "agency_code": j.agency_code,
            "source_type": j.source_type,
            "filename": j.filename,
            "raw_row_count": j.raw_row_count,
            "mapped_row_count": j.mapped_row_count,
            "normalized_wilayah_count": j.normalized_wilayah_count,
            "conflicts_created": j.conflicts_created,
            "ai_engine_used": j.ai_engine_used,
            "latency_ms": j.latency_ms,
            "status": j.status,
            "created_at": j.created_at.isoformat() if j.created_at else None,
        }
        for j in jobs
    ]


# --- Conflict Resolution ---


@app.get("/api/conflicts")
def api_list_conflicts(
    status: str | None = None,
    severity: str | None = None,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    stmt = select(DataConflict).order_by(DataConflict.id.desc())
    if current_user.role != "WALIDATA" and current_user.agency_code:
        stmt = stmt.where(
            or_(
                DataConflict.agency_a_code == current_user.agency_code,
                DataConflict.agency_b_code == current_user.agency_code,
            )
        )
    if status and status != "ALL":
        stmt = stmt.where(DataConflict.resolution_status == status)
    if severity and severity != "ALL":
        stmt = stmt.where(DataConflict.severity == severity)
    rows = db.execute(stmt).scalars().all()
    return [
        {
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
            "detail_comparison": json.loads(c.detail_comparison_json or "{}"),
            "resolution_status": c.resolution_status,
            "steward_note": c.steward_note,
            "created_at": c.created_at.isoformat() if c.created_at else None,
            "resolved_at": c.resolved_at.isoformat() if c.resolved_at else None,
        }
        for c in rows
    ]


@app.patch("/api/conflicts/{conflict_id}")
async def api_resolve_conflict(
    conflict_id: int,
    req: ConflictResolutionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    conflict = db.get(DataConflict, conflict_id)
    if not conflict:
        raise HTTPException(status_code=404, detail="Konflik tidak ditemukan")
    assert_conflict_access(current_user, conflict)

    conflict.resolution_status = req.resolution_status
    conflict.steward_note = req.steward_note
    conflict.resolved_at = None if req.resolution_status == "OPEN" else datetime.now(timezone.utc)

    # If verified synced on a DINSOS vs DISDUKCAPIL status mismatch or duplicate, update canonical status in hub
    if req.resolution_status == "VERIFIED_SYNCED" and conflict.conflict_type == "STATUS_MISMATCH" and conflict.record_a_id:
        rec_a = db.get(CanonicalRecord, conflict.record_a_id)
        if rec_a:
            rec_a.status_label = "DINONAKTIFKAN (SINKRON DUKCAPIL)"
    elif req.resolution_status == "VERIFIED_SYNCED" and conflict.conflict_type == "ENTITY_DUPLICATE" and conflict.record_b_id:
        rec_b = db.get(CanonicalRecord, conflict.record_b_id)
        if rec_b:
            rec_b.status_label = "DIGABUNGKAN (BEBAS DUPLIKAT)"

    for code in {conflict.agency_a_code, conflict.agency_b_code}:
        if code in AGENCIES_BY_CODE:
            recompute_agency_quality(db, code)

    log_audit(
        db,
        actor_role=actor_label_for(current_user),
        actor_agency=actor_agency_for(current_user),
        target_agency=f"{conflict.agency_a_code}/{conflict.agency_b_code}",
        action_type="CONFLICT_RESOLUTION",
        resource_summary=f"Konflik {conflict.conflict_code} diperbarui menjadi {req.resolution_status} oleh {current_user.username}. Catatan: {req.steward_note or '-'}",
        pii_masked=True,
        record_count=1,
        status="SUCCESS",
    )
    db.commit()

    await ws_manager.broadcast(
        "CONFLICT_UPDATED",
        {
            "conflict_code": conflict.conflict_code,
            "resolution_status": conflict.resolution_status,
            "kecamatan_name": conflict.kecamatan_name,
        },
    )
    return {
        "id": conflict.id,
        "conflict_code": conflict.conflict_code,
        "resolution_status": conflict.resolution_status,
        "steward_note": conflict.steward_note,
    }


# --- Governance, Policies, Inter-OPD API Gateway & Audit Logs (WALIDATA Only) ---


@app.get("/api/governance/policies")
def api_policies(
    current_user: User = Depends(require_walidata),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = current_user
    rows = db.execute(select(DataSharingPolicy).order_by(DataSharingPolicy.id)).scalars().all()
    return [
        {
            "id": p.id,
            "provider_agency": p.provider_agency,
            "consumer_agency": p.consumer_agency,
            "dataset_scope": p.dataset_scope,
            "pii_masked": p.pii_masked,
            "allowed_fields": json.loads(p.allowed_fields_json or "[]"),
            "purpose": p.purpose,
            "is_active": p.is_active,
        }
        for p in rows
    ]


@app.patch("/api/governance/policies/{policy_id}")
def api_update_policy(
    policy_id: int,
    req: PolicyUpdateRequest,
    current_user: User = Depends(require_walidata),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    policy = db.get(DataSharingPolicy, policy_id)
    if not policy:
        raise HTTPException(status_code=404, detail="Kebijakan tidak ditemukan")
    if req.pii_masked is not None:
        policy.pii_masked = req.pii_masked
    if req.is_active is not None:
        policy.is_active = req.is_active
    log_audit(
        db,
        actor_role=actor_label_for(current_user),
        actor_agency=actor_agency_for(current_user),
        target_agency=f"{policy.provider_agency}->{policy.consumer_agency}",
        action_type="POLICY_UPDATE",
        resource_summary=f"Kebijakan #{policy.id} ({policy.dataset_scope}) diubah oleh {current_user.username}: active={policy.is_active}, pii_masked={policy.pii_masked}",
        pii_masked=policy.pii_masked,
        record_count=0,
        status="SUCCESS",
    )
    db.commit()
    return {"id": policy.id, "pii_masked": policy.pii_masked, "is_active": policy.is_active}


@app.post("/api/governance/exchange")
def api_exchange(
    req: ExchangeSimulationRequest,
    current_user: User = Depends(require_walidata),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _ = current_user
    return simulate_inter_opd_exchange(
        db,
        consumer_agency=req.consumer_agency.upper(),
        provider_agency=req.provider_agency.upper(),
        kecamatan_code=req.kecamatan_code,
        limit=req.limit,
        override_masking_demo=req.override_masking_demo,
    )


@app.get("/api/governance/audit-logs")
def api_audit_logs(
    limit: int = 40,
    current_user: User = Depends(require_walidata),
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    _ = current_user
    rows = db.execute(select(AuditLog).order_by(AuditLog.id.desc()).limit(limit)).scalars().all()
    return [
        {
            "id": a.id,
            "actor_role": a.actor_role,
            "actor_agency": a.actor_agency,
            "target_agency": a.target_agency,
            "action_type": a.action_type,
            "resource_summary": a.resource_summary,
            "pii_masked": a.pii_masked,
            "record_count": a.record_count,
            "status": a.status,
            "created_at": a.created_at.isoformat() if a.created_at else None,
        }
        for a in rows
    ]


# --- AI Engine Settings (Google Colab GPU <-> Local Fallback) & Metrics ---


@app.get("/api/ai/status")
def api_ai_status(
    force: bool = False,
    current_user: User = Depends(get_current_user),
) -> dict[str, Any]:
    _ = current_user
    return ai_client.get_status(force_check=force)


@app.put("/api/settings/ai-url")
async def api_set_ai_url(
    req: ColabUrlRequest,
    current_user: User = Depends(require_walidata),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    url = req.colab_url.strip().rstrip("/")
    setting = db.get(SystemSetting, "colab_ai_url")
    if setting:
        setting.value = url
    else:
        db.add(SystemSetting(key="colab_ai_url", value=url))
    status = ai_client.set_colab_url(url)
    log_audit(
        db,
        actor_role=actor_label_for(current_user),
        actor_agency=actor_agency_for(current_user),
        target_agency="COLAB_AI_SERVICE",
        action_type="AI_ENGINE_CONFIG",
        resource_summary=f"Konfigurasi URL AI Service oleh {current_user.username}: {url or '(Mode Fallback Lokal)'} -> {status['engine_label']}",
        pii_masked=True,
        record_count=0,
        status="SUCCESS" if status["mode"] == "COLAB_REMOTE" or not url else "FALLBACK",
    )
    db.commit()
    await ws_manager.broadcast("AI_STATUS_CHANGED", status)
    return status


@app.get("/api/ai/metrics")
def api_ai_metrics(
    force: bool = False,
    current_user: User = Depends(require_walidata),
) -> dict[str, Any]:
    _ = current_user
    status = ai_client.get_status(force_check=force)
    return {
        "status": status,
        "metrics": ai_client.get_metrics(),
    }


@app.post("/api/ai/policy-briefing")
def api_policy_briefing(
    tahun: int = 2026,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    _ = current_user
    return build_policy_briefing(db, tahun=tahun)


# --- DevFest Stage Demo Controls (WALIDATA Only) ---


@app.post("/api/demo/reset")
async def api_demo_reset(
    mode: str = "empty",
    current_user: User = Depends(require_walidata),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    summary = seed_initial_data(db, force_reset=True, empty_start=(mode != "baseline"))
    log_audit(
        db,
        actor_role=actor_label_for(current_user),
        actor_agency=actor_agency_for(current_user),
        target_agency="SIMPUL_DATA_HUB",
        action_type="DEMO_RESET",
        resource_summary=f"Reset demo ({mode}) dijalankan oleh {current_user.username}.",
        pii_masked=True,
        record_count=0,
        status="SUCCESS",
    )
    db.commit()
    await ws_manager.broadcast("DEMO_RESET", summary)
    return {"status": "reset_ok", "mode": mode, "summary": summary}


# --- Real-Time WebSocket ---


@app.websocket("/ws/live")
async def websocket_endpoint(ws: WebSocket):
    await ws_manager.connect(ws)
    try:
        await ws.send_text(
            json.dumps(
                {
                    "event": "CONNECTED",
                    "payload": {"ai_status": ai_client.get_status()},
                    "ts": datetime.now(timezone.utc).isoformat(),
                }
            )
        )
        while True:
            _ = await ws.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(ws)
    except Exception:
        ws_manager.disconnect(ws)

