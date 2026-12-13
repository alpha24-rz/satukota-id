#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "================================================================"
echo "  SATUKOTA AI — E-Monev & MCP Cross-OPD Hub Kota Makassar"
echo "  Hackathon DevFest Makassar Demo Launcher"
echo "================================================================"

cleanup() {
  echo ""
  echo "Menghentikan seluruh layanan SATUKOTA AI..."
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "[1/2] Core Backend (FastAPI + SQLite + E-Monev + MCP Bridge) -> http://127.0.0.1:8000"
(
  cd "$ROOT_DIR/backend"
  uv run uvicorn app.main:app --host 0.0.0.0 --port 8000
) &
BACKEND_PID=$!

echo "[2/2] Web Platform Gaya E-Monev (React + Vite + Leaflet)     -> http://127.0.0.1:5173"
(
  cd "$ROOT_DIR/web-app"
  npm run dev -- --host 0.0.0.0 --port 5173
) &
FRONTEND_PID=$!

echo ""
echo "  Dashboard E-Monev : http://localhost:5173"
echo "  Swagger API Docs  : http://localhost:8000/docs"
echo "  MCP Server (stdio): cd $ROOT_DIR/mcp-server && uv run python server.py"
echo "  MCP Server (HTTP) : cd $ROOT_DIR/mcp-server && uv run python server.py --transport streamable-http --port 8002"
echo "  Google Colab AI   : Upload ai-service/satukota_ai_colab.ipynb (GPU T4) -> paste URL trycloudflare.com"
echo ""
echo "Tekan Ctrl+C untuk menghentikan semua layanan."
wait
