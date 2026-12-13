# Panduan Demo Panggung — SATUKOTA AI (Hackathon DevFest Makassar)

**SATUKOTA AI** adalah **Jembatan Pintar Berbasis MCP (Model Context Protocol) & AI** dengan tampilan **Dashboard E-Monev Kota Makassar** untuk memecahkan masalah utama pemerintahan daerah: **data antar-instansi (OPD) belum terhubung (*data silos*)**.

---

## 1. Gambaran 3 Bagian Sistem (Penjelasan 20 Detik ke Juri)
1. **SATUKOTA MCP Server (`mcp-server/`)**: "Colokan standar (USB-C)" berbasis **Model Context Protocol (MCP SDK v2)** dengan **10 Tools, 5 Resources, & 2 Prompts** tervalidasi (`0 errors`). OPD tidak perlu menghapus aplikasi lama — cukup dihubungkan melalui kontrak MCP terstandar lengkap dengan sensor privasi UU PDP dan Audit Trail.
2. **Colab Pro 3-Model AI Stack (`ai-service/satukota_ai_colab.ipynb` + Fallback Lokal)**:
   - **`BAAI/bge-m3` (1024-d)** — *AI Schema Mapping* & *Cross-OPD Semantic Search*.
   - **`BAAI/bge-reranker-v2-m3` (Cross-Encoder)** — verifikasi presisi tahap kedua untuk *Entity Resolution* (Verval **DTSEN Desil 1–5** lintas Dinsos ↔ Disdukcapil).
   - **`google/gemma-2-9b-it`** *(jika `HF_TOKEN` diisi di Colab Secrets — ekosistem Google!)* atau **`Qwen/Qwen2.5-7B-Instruct`** *(otomatis tanpa login)* dalam **BF16 penuh di A100** / 4-bit di L4 — menyusun **Memo Kebijakan Wali Kota Makassar** berbasis data live (anti-halusinasi).
   - Tetap memiliki **Fallback Lokal (TF-IDF + Fuzzy)** agar panggung tidak pernah crash meski Wi-Fi putus.
3. **Dashboard Web Minimalis (`web-app/`)**: 4 menu bersih (**Ringkasan**, **Hubungkan OPD**, **Konflik Data**, **MCP & Sistem**) yang langsung menjawab isu nyata Pemkot Makassar 2025–2026: **SPBE Substantif (Indeks naik 3,41 -> 4,02)**, **Verval DTSEN Desil 1–5 (559.967 jiwa)**, **Konvergensi Stunting (APBD Rp126 M)**, dan **Mitigasi Banjir Antang/Manggala**.

---

## 2. Cara Menjalankan Demo

### A. Jalankan Backend + Web Platform (1 Perintah)
```bash
cd /home/alpha/Documents/lontara
./start_demo.sh
```
Buka di browser:
- **Dashboard E-Monev SATUKOTA AI**: `http://localhost:5173`
- **Swagger OpenAPI**: `http://localhost:8000/docs`

### B. (Opsional) Jalankan MCP Server Standalone untuk Klien AI (Claude / Antigravity / Gemini CLI)
```bash
# Mode stdio (untuk mcp_config.json):
cd /home/alpha/Documents/lontara/mcp-server
uv run python server.py

# Atau mode Streamable HTTP di port 8002:
cd /home/alpha/Documents/lontara/mcp-server
uv run python server.py --transport streamable-http --port 8002
```
File konfigurasi siap salin tersedia di `mcp-server/mcp_config.json` (juga dapat disalin langsung dari tab **MCP Tool Inspector** di browser).

### C. (Direkomendasikan) Hubungkan AI GPU Google Colab
1. Upload **`ai-service/satukota_ai_colab.ipynb`** ke [Google Colab](https://colab.research.google.com).
2. Pilih **Runtime -> Change runtime type -> T4 GPU** -> klik **Run All**.
3. Salin URL `https://xxxx.trycloudflare.com` dari sel terakhir.
4. Tempel di **Dashboard -> Tab API UU PDP & Colab AI -> Hubungkan**.

---

## 3. Skrip Demo Live 3–4 Menit di Panggung DevFest Makassar

> Sebelum naik panggung, klik tombol **"Reset Demo DevFest"** di bawah sidebar biru agar kondisi kembali bersih (**3/5 OPD terhubung**; Dinkes & Dinsos menunggu disinkronkan secara live).

### Menit 0:00 – 0:45 | Tunjukkan Masalah Data Silo di Dashboard E-Monev
- Buka `http://localhost:5173`.
- Tunjukkan bahwa tampilan akrab seperti **E-Monev Pemda**, tetapi kartu biru pertama langsung memperlihatkan masalahnya: **OPD Terhubung baru `3/5`** (PU, DLH, Disdukcapil terhubung; **Dinkes & Dinsos masih "Belum Terhubung / Silo"**).
- Tunjukkan di daftar SKPD: **Dinas PU serapannya baru 43,2% (stagnan TW3-4)** padahal data lapangan mencatat drainase kritis di Antang/Pampang.

### Menit 0:45 – 1:45 | Live Demo 1: Hubungkan CSV Mentah Dinkes via AI Schema Mapping
- Klik tombol biru **"Hubungkan Dinkes via AI"** (atau Langkah 2 di bar atas).
- Klik preset **`DINKES`** -> tunjukkan tabel gelap **CSV Mentah Asli OPD**: nama kolom tidak standar (`nm_wil_kec`, `kasus_dbd`) dan kecamatan penuh typo (`Manggalaa`, `Panakukang`, `Talo`).
- Tunjukkan tabel **AI Schema Mapping Wizard** (persentase keyakinan + penjelasan semantik AI) lalu klik **"Konfirmasi & Sinkronkan ke Data Hub"**.
- Tunjukkan hasil normalisasi otomatis (`Manggalaa -> Manggala 737112`, `Panakukang -> Panakkukang 737111`).
- Kembali ke **Dashboard E-Monev** atau **Peta Makassar**: **Kec. Manggala & Panakkukang** langsung menyala merah — sistem otomatis menggabungkan *Anggaran PU rendah (43,2%) + Drainase tersumbat (PU) + TPS penuh (DLH) + Lonjakan 34 DBD (Dinkes)* dalam **Narasi Analisis** & **Rekomendasi Pakar**!

### Menit 1:45 – 2:45 | Live Demo 2: Hubungkan CSV Dinsos -> Deteksi Konflik vs Disdukcapil
- Di **Konektor OPD**, klik preset **`DINSOS`** (`dinsos_bansos_raw.csv`) -> klik **"Konfirmasi & Sinkronkan ke Data Hub"**.
- Seketika muncul notifikasi **6 konflik baru terdeteksi** -> klik **"Lihat Konflik Baru"** (**Tab Resolusi Konflik**).
- Tunjukkan bukti side-by-side: `Muh. Sjahrul` (Dinsos: **Penerima Aktif**) vs `Muhammad Syahrul` (Disdukcapil: **MENINGGAL**) dan `Hasnah Dg. Ngai` vs `Hasnah Daeng Ngai` (**PINDAH KELUAR**) — **AI Entity Resolution** menangkapnya walau ejaan berbeda, sambil menjaga **NIK tersamar UU PDP**!
- Klik **"Setujui & Sinkronkan Status"** pada 1 konflik.

### Menit 2:45 – 3:30 | Live Demo 3: MCP Tool Inspector & API Gateway UU PDP
- Buka tab **MCP Tool Inspector**:
  - Pilih tool `detect_budget_vs_field_gaps` atau `get_kecamatan_360` (dengan input typo `"Manggalaa"`) -> klik **"Jalankan Tool MCP"** -> tunjukkan respons JSON-RPC 2.0 real-time + **Live MCP Call Log** + `mcp_config.json`.
- Buka tab **API UU PDP & Colab AI**:
  - Klik preset **"Dinsos <- Disdukcapil (PII Masked)"** (terlihat NIK tersamar `737112******0041`) dan **"PU <- Dinsos (Uji Ditolak)"** (`DENIED` + tercatat di Audit Trail SPBE).

---

## 4. Perintah Verifikasi Teknis Sebelum Lomba
```bash
# 1. Validasi ketat manifest MCP (0 errors, 0 warnings)
python3 /home/alpha/.gemini/config/skills/mcp-server-builder/scripts/mcp_validator.py \
  --input /home/alpha/Documents/lontara/mcp-server/tool_manifest.json --strict --format text

# 2. Uji otomatis backend + E-Monev + MCP + konflik + UU PDP
cd /home/alpha/Documents/lontara/backend && uv run pytest -v

# 3. Uji kompilasi TypeScript & produksi frontend
cd /home/alpha/Documents/lontara/web-app && npm run build
```
