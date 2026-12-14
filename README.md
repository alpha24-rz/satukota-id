# SATUKOTA AI (Satu Data, Satu Kota Makassar)

Jembatan interoperabilitas dan verifikasi silang data lintas-OPD berbasis **Artificial Intelligence (AI)** dan **Model Context Protocol (MCP)** untuk tata kelola pemerintahan Kota Makassar (Hackathon DevFest Makassar, Track 2: E-Governance).

SATUKOTA AI menghubungkan **5 OPD strategis Kota Makassar** (Disdukcapil, Dinas Sosial, Dinas Kesehatan, Dinas PU, dan DLH) tanpa mengganti sistem web internal tiap instansi, menggunakan dua kunci resmi Satu Data Indonesia:

1. **Verval Individu (Kunci NIK & Nama)**: rekonsiliasi dua arah penerima DTSEN Dinas Sosial terhadap rujukan kependudukan SIAK Disdukcapil untuk mendeteksi penerima meninggal, pindah keluar, atau terdaftar ganda dengan masking UU PDP bawaan.
2. **Korelasi Wilayah (15 Kode Kecamatan BPS `737101-737115`)**: penyatuan laporan drainase PU, beban TPS DLH, surveilans DBD/diare/stunting Dinkes, dan sebaran DTSEN Dinsos pada 15 kecamatan Kota Makassar.

---

## Struktur Proyek

- `backend/`: FastAPI Core Backend, SQLAlchemy 2.0 (SQLite WAL), Auth JWT + RBAC 2 peran, AI Hybrid Client (Colab Pro GPU + Fallback Lokal), UU PDP API Gateway, dan jembatan 10 MCP Tools.
- `web-app/`: Aplikasi web React + TypeScript + Tailwind CSS (arah visual *Civic Ledger* di `DESIGN.md`).
- `colab/`: Notebook all-in-one Google Colab (`satukota_backend_colab.ipynb`) untuk menjalankan Backend FastAPI + GPU AI Engine sekaligus lewat Cloudflare Tunnel.
- `ai-service/`: Notebook AI standalone (`satukota_ai_colab.ipynb`) dan server inferensi `BAAI/bge-m3` + `BAAI/bge-reranker-v2-m3` + LLM opsional.
- `mcp-server/`: Server MCP resmi (`satukota-makassar-mcp`) untuk klien AI eksternal.
- `datasets/`: Dataset sintetis 5 OPD Kota Makassar (225 baris utama lintas 15 kecamatan) + file uji format/delimiter berbeda di `datasets/uji_coba/`.
- `docs/`: Dokumen profil proyek (`SATUKOTA_AI_Makassar_Profil_Proyek.pdf`), referensi berita Desil DTSEN (`Referensi_Berita_Desil_DTSEN_Makassar.pdf` & `.md`), diskusi produk, dan panduan demo.

---

## Deploy Demo: Frontend di Vercel + Backend & AI di Google Colab (1 Repo)

1. **Deploy Frontend di Vercel:**
   - Hubungkan repo ini ke Vercel. Root `vercel.json` sudah dikonfigurasi untuk membangun frontend Vite di `web-app/`.
   - Di **Settings -> Build & Development Settings**, pastikan **Framework Preset** adalah **`Vite`** (bukan `Next.js`), lalu klik **Redeploy**.
2. **Jalankan Backend + AI GPU di Google Colab:**
   - Buka `colab/satukota_backend_colab.ipynb` di Google Colab (aktifkan GPU A100/L4 jika ingin memakai model GPU penuh, atau CPU untuk mode cepat).
   - Klik **Runtime -> Run all** (`Ctrl+F9`). Sel terakhir akan mencetak URL backend `https://xxxx.trycloudflare.com` sekaligus tautan 1-klik `https://<domain-vercel>/?api=https://xxxx.trycloudflare.com`.
   - Anda juga bisa menempel URL Colab tersebut langsung lewat tombol **URL Server Backend** pada halaman Login Vercel tanpa perlu deploy ulang.

---

## Menjalankan Secara Lokal

### 1. Backend (FastAPI di port `8000`)

```bash
cd backend
uv sync
uv run uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 2. Frontend (Vite di port `5173`)

```bash
cd web-app
npm install
npm run dev -- --host 0.0.0.0 --port 5173
```

Atau jalankan keduanya sekaligus via `./start_demo.sh`, lalu buka `http://localhost:5173`.

### 3. Menjalankan Uji Otomatis (`pytest`)

```bash
cd backend
uv run pytest -v
```

---

## Akun Demo (Auth + RBAC 2 Peran)

Sandi bawaan seluruh akun demo: `makassar2026` (disimpan dalam hash `PBKDF2-SHA256` di SQLite; tersedia tombol **Isi Cepat Akun Demo** pada halaman Login).

| Username | Peran | Cakupan |
| :--- | :--- | :--- |
| `walidata` | `WALIDATA` | Akses penuh 4 menu, 5 OPD, buka sensor NIK (tercatat di Audit Trail), MCP, kebijakan UU PDP, dan Reset Demo. |
| `opd.capil` | `OPD_OPERATOR` (`DISDUKCAPIL`) | Unggah & kelola data Disdukcapil, lihat `Verval Individu` (NIK tersamar) & Peta. |
| `opd.dinsos` | `OPD_OPERATOR` (`DINSOS`) | Unggah & kelola data Dinas Sosial, lihat `Verval Individu` (NIK tersamar) & Peta. |
| `opd.dinkes` | `OPD_OPERATOR` (`DINKES`) | Unggah & kelola data Dinas Kesehatan, lihat `Korelasi Wilayah` & Peta. |
| `opd.pu` | `OPD_OPERATOR` (`PU`) | Unggah & kelola data Dinas PU, lihat `Korelasi Wilayah` & Peta. |
| `opd.dlh` | `OPD_OPERATOR` (`DLH`) | Unggah & kelola data DLH, lihat `Korelasi Wilayah` & Peta. |

---

## Catatan Etika & UU PDP

Seluruh NIK, nama warga, dan nomor dokumen pada folder `datasets/` adalah **100% data sintetis** untuk keperluan demonstrasi dan pengujian kepatuhan **UU No. 27 Tahun 2022 tentang Pelindungan Data Pribadi (UU PDP)**.

