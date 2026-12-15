"""
SIMPUL: Official Model Context Protocol (MCP) Server for Kota Makassar
Menjadi "colokan standar" (USB-C) yang menghubungkan data 5 OPD Kota Makassar
(Dinas PU, DLH, Disdukcapil, Dinkes, Dinsos) + E-Monev ke AI Agent & Dashboard.

Usage:
  # 1. Mode stdio (untuk Claude Desktop / Antigravity / Cursor / Gemini CLI):
  uv run python server.py

  # 2. Mode Streamable HTTP (untuk klien jaringan / MCP Inspector):
  uv run python server.py --transport streamable-http --port 8002
"""

from __future__ import annotations

import argparse
import json
import os
from typing import Any

import httpx
from mcp.server.mcpserver import MCPServer

API_BASE_URL = (os.getenv("SIMPUL_API_URL") or os.getenv("SATUKOTA_API_URL") or "http://127.0.0.1:8000").rstrip("/")
HTTP_TIMEOUT = float(os.getenv("SIMPUL_API_TIMEOUT") or os.getenv("SATUKOTA_API_TIMEOUT") or "15.0")

mcp = MCPServer(
    name="simpul-makassar-mcp",
    title="SIMPUL: Kota Makassar Cross-OPD MCP Server",
    version="1.0.0",
    instructions=(
        "Server MCP resmi SIMPUL untuk interoperabilitas data lintas-OPD Kota Makassar "
        "(Dinas PU, DLH, Disdukcapil, Dinkes, Dinsos) dan E-Monev. Semua data warga "
        "dilindungi masking UU PDP dan setiap akses dicatat ke Audit Trail SPBE."
    ),
)


def _call_backend_tool(tool_name: str, arguments: dict[str, Any]) -> str:
    try:
        with httpx.Client(timeout=HTTP_TIMEOUT) as client:
            resp = client.post(
                f"{API_BASE_URL}/api/mcp/call",
                json={
                    "tool_name": tool_name,
                    "arguments": arguments,
                    "caller": "MCP_AGENT",
                },
            )
            resp.raise_for_status()
            return json.dumps(resp.json(), indent=2, ensure_ascii=False)
    except Exception as exc:
        return json.dumps(
            {
                "status": "ERROR",
                "tool": tool_name,
                "error": f"Gagal menghubungi SIMPUL Core Backend di {API_BASE_URL}: {exc}",
            },
            indent=2,
            ensure_ascii=False,
        )


def _read_backend_resource(uri: str) -> str:
    try:
        with httpx.Client(timeout=HTTP_TIMEOUT) as client:
            resp = client.get(f"{API_BASE_URL}/api/mcp/resource", params={"uri": uri})
            resp.raise_for_status()
            return json.dumps(resp.json(), indent=2, ensure_ascii=False)
    except Exception as exc:
        return json.dumps({"uri": uri, "error": str(exc)}, indent=2, ensure_ascii=False)


# =============================================================================
# 10 MCP TOOLS: Standar Interoperabilitas Antar-OPD & E-Monev Kota Makassar
# =============================================================================


@mcp.tool()
def list_makassar_agencies(sync_status: str = "ALL") -> str:
    """Mengambil daftar 5 OPD Kota Makassar beserta status keterhubungan data hub, skor kualitas data, dan ringkasan serapan E-Monev."""
    return _call_backend_tool("list_makassar_agencies", {"sync_status": sync_status})


@mcp.tool()
def get_emonev_summary(tahun: int = 2026) -> str:
    """Mengambil ringkasan E-Monev Kota Makassar (APBD, DPA, realisasi keuangan/fisik/kinerja, peringkat SKPD, dan status integrasi lintas-OPD)."""
    return _call_backend_tool("get_emonev_summary", {"tahun": tahun})


@mcp.tool()
def map_opd_schema(agency_code: str, use_sample: bool = True) -> str:
    """Menjalankan AI Semantic Schema Mapping untuk memetakan kolom CSV/JSON mentah dari OPD (DINKES, DINSOS, PU, DLH) ke Skema Kanonik Satu Data Makassar."""
    return _call_backend_tool(
        "map_opd_schema",
        {"agency_code": agency_code, "use_sample": use_sample},
    )


@mcp.tool()
def sync_opd_dataset(agency_code: str) -> str:
    """Menyinkronkan dataset mentah OPD (DINKES, DINSOS, PU, DLH) ke SIMPUL Data Hub: AI Schema Mapping, normalisasi 15 kecamatan BPS Makassar, dan deteksi konflik otomatis."""
    return _call_backend_tool("sync_opd_dataset", {"agency_code": agency_code})


@mcp.tool()
def get_kecamatan_360(kecamatan: str) -> str:
    """Mengambil profil terpadu 360 derajat satu kecamatan di Kota Makassar (anggaran paket E-Monev + drainase PU + TPS DLH + DBD Dinkes + bansos & konflik Dinsos-Capil). Mendukung nama typo seperti Panakukang/Manggalaa atau kode BPS."""
    return _call_backend_tool("get_kecamatan_360", {"kecamatan": kecamatan})


@mcp.tool()
def detect_budget_vs_field_gaps(min_risk_score: float = 60.0) -> str:
    """Mendeteksi kecamatan Kota Makassar yang mengalami kesenjangan antara serapan anggaran E-Monev rendah/stagnan dan risiko lapangan kritis lintas-OPD."""
    return _call_backend_tool(
        "detect_budget_vs_field_gaps",
        {"min_risk_score": min_risk_score},
    )


@mcp.tool()
def list_cross_opd_conflicts(status: str = "OPEN") -> str:
    """Mengambil daftar konflik data lintas-OPD (Bansos Dinsos vs Status Meninggal/Pindah Disdukcapil, penerima ganda, anomali wilayah) dengan PII tersamar UU PDP."""
    return _call_backend_tool("list_cross_opd_conflicts", {"status": status})


@mcp.tool()
def resolve_data_conflict(
    conflict_id: int,
    resolution_status: str,
    steward_note: str = "Diverifikasi melalui SIMPUL MCP Server.",
) -> str:
    """Menyelesaikan atau meneruskan temuan konflik data lintas-OPD (VERIFIED_SYNCED, SENT_TO_OPD, DISMISSED) oleh Data Steward dan mencatat Audit Trail SPBE."""
    return _call_backend_tool(
        "resolve_data_conflict",
        {
            "conflict_id": conflict_id,
            "resolution_status": resolution_status,
            "steward_note": steward_note,
        },
    )


@mcp.tool()
def exchange_agency_data(
    consumer_agency: str,
    provider_agency: str,
    limit: int = 4,
) -> str:
    """Mensimulasikan pertukaran data terkelola antar-OPD melalui Data Sharing Policy Matrix dengan PII Masking otomatis UU PDP dan Audit Trail."""
    return _call_backend_tool(
        "exchange_agency_data",
        {
            "consumer_agency": consumer_agency,
            "provider_agency": provider_agency,
            "limit": limit,
        },
    )


@mcp.tool()
def generate_executive_briefing(tahun: int = 2026) -> str:
    """Menyusun Memo Kebijakan Eksekutif untuk Wali Kota Makassar berbasis data live 5 OPD, kesenjangan anggaran vs lapangan, stunting/DBD, dan konflik verval DTSEN Desil 1-5 menggunakan LLM Colab Pro (Gemma/Qwen)."""
    return _call_backend_tool("generate_executive_briefing", {"tahun": tahun})


# =============================================================================
# 5 MCP RESOURCES: Read-Only URI Terstandar
# =============================================================================


@mcp.resource("simpul://makassar/kecamatan")
def resource_kecamatan() -> str:
    """Master 15 Kecamatan BPS Kota Makassar beserta profil risiko lintas-OPD."""
    return _read_backend_resource("simpul://makassar/kecamatan")


@mcp.resource("simpul://makassar/emonev/2026")
def resource_emonev_2026() -> str:
    """Snapshot E-Monev Kota Makassar 2026 (APBD, sumber dana, jenis belanja, realisasi 5 SKPD)."""
    return _read_backend_resource("simpul://makassar/emonev/2026")


@mcp.resource("simpul://makassar/policies")
def resource_policies() -> str:
    """Matriks kebijakan berbagi data antar-OPD (SPBE & UU PDP)."""
    return _read_backend_resource("simpul://makassar/policies")


@mcp.resource("simpul://makassar/audit-logs/recent")
def resource_audit_logs() -> str:
    """30 log audit SPBE terbaru."""
    return _read_backend_resource("simpul://makassar/audit-logs/recent")


@mcp.resource("simpul://makassar/ai-metrics")
def resource_ai_metrics() -> str:
    """Benchmark evaluasi akurasi AI (Schema Mapping, Wilayah Alignment, Entity Resolution F1)."""
    return _read_backend_resource("simpul://makassar/ai-metrics")


# =============================================================================
# 2 MCP PROMPTS: Workflow Eksekutif Siap Pakai
# =============================================================================


@mcp.prompt()
def briefing_walikota_makassar() -> str:
    """Menyusun memo eksekutif 1 halaman bagi Wali Kota Makassar lintas 5 OPD & E-Monev."""
    return (
        "Anda adalah Asisten Intelijen Tata Kelola Kota Makassar (SIMPUL). "
        "Panggil tool `list_makassar_agencies`, `get_emonev_summary`, `detect_budget_vs_field_gaps`, "
        "dan `list_cross_opd_conflicts` secara berurutan. Lalu susun Briefing Eksekutif 1 halaman "
        "dalam Bahasa Indonesia untuk Wali Kota Makassar mencakup: (1) status keterhubungan 5 OPD, "
        "(2) 3 kecamatan dengan kesenjangan anggaran vs kondisi lapangan paling mendesak beserta pembagian tugas OPD, "
        "dan (3) temuan konflik bansos-dukcapil yang harus segera ditindaklanjuti tanpa membocorkan NIK mentah."
    )


@mcp.prompt()
def audit_bansos_lintas_opd() -> str:
    """Memeriksa konflik bansos Dinsos vs Disdukcapil dan merumuskan rekomendasi verifikasi lapangan."""
    return (
        "Panggil tool `list_cross_opd_conflicts` (status='OPEN') dan `exchange_agency_data` "
        "(consumer_agency='DINSOS', provider_agency='DISDUKCAPIL'). Ringkas setiap konflik "
        "STATUS_MISMATCH dan ENTITY_DUPLICATE per kecamatan dengan tetap menjaga masking UU PDP, "
        "lalu berikan daftar prioritas verifikasi lapangan untuk Dinsos dan Disdukcapil Kota Makassar."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="SIMPUL: Kota Makassar MCP Server")
    parser.add_argument(
        "--transport",
        choices=["stdio", "streamable-http", "sse"],
        default="stdio",
        help="Transport MCP (default: stdio)",
    )
    parser.add_argument("--host", default="127.0.0.1", help="Host untuk mode HTTP/SSE")
    parser.add_argument("--port", type=int, default=8002, help="Port untuk mode HTTP/SSE")
    args = parser.parse_args()

    if args.transport == "stdio":
        mcp.run(transport="stdio")
    else:
        mcp.run(transport=args.transport, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
