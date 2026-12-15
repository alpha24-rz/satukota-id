# DESIGN.md: SIMPUL (Kota Makassar)

Dokumen arah visual resmi untuk antarmuka **SIMPUL**, platform jembatan verifikasi silang data antar-OPD Pemerintah Kota Makassar.

## 1. Identitas & Pembacaan Desain

- **Produk**: SIMPUL (Sistem Interoperabilitas & Verifikasi Data Lintas-OPD Kota Makassar)
- **Pengguna Utama**: Tim Walidata & Koordinator Satu Data (Diskominfo & Bappeda Kota Makassar), Operator OPD, serta Pimpinan Kota.
- **Bahasa Visual**: *Minimal Neutral Civic Workspace* (putih murni `#FFFFFF` + bingkai abu sangat halus `#F7F7F8` / `#F6F6F7` + tinta gelap netral `#18181B` + satu aksen tipis Sky Blue `#0369A1` / `#0EA5E9` hanya pada titik fokus aktif).
- **Dial**: `ENERGY 1 / RHYTHM 2 / MOTION 1`
  - **ENERGY 1 (Tenang & Jernih)**: permukaan bersih tanpa kotak berlebihan atau warna saling tabrak.
  - **RHYTHM 2 (Terstruktur dengan Proporsi Ramping)**: baris sapaan & kontrol ringkas, 4 kartu KPI bertingkat, baris grafik ramping (8+4 kolom), dan tabel verifikasi lebar penuh di bawah.
  - **MOTION 1 (Fungsional Saja)**: transisi hover/focus singkat (`150ms`), tanpa loop dekoratif, berhenti di `prefers-reduced-motion: reduce`.

## 2. Palet Warna & Token `:root` (Terverifikasi WCAG AA)

```css
:root {
  /* Permukaan Bersih Netral */
  --sk-canvas: #ffffff;
  --sk-sidebar: #f7f7f8;
  --sk-tray: #f6f6f7;
  --sk-surface: #ffffff;
  --sk-border: #e4e4e7;
  --sk-border-subtle: #ededf0;

  /* Tinta & Aksi */
  --sk-ink-primary: #111827;      /* 17.74:1 pada putih */
  --sk-ink-muted: #52525b;        /* 7.48:1 pada putih, 6.97:1 pada #F6F6F7 */
  --sk-action-dark: #18181b;      /* Tombol utama (17.74:1 dg putih) */

  /* Satu Aksen Halus Sky Blue */
  --sk-sky-accent: #0ea5e9;       /* Fokus keyboard & indikator aktif */
  --sk-sky-primary: #0369a1;      /* Ikon/tautan aktif (5.93:1 pada putih) */
  --sk-sky-soft: #f0f9ff;         /* Sorotan filter/baris aktif */
  --sk-sky-border: #bae6fd;
}
```

## 3. Tipografi

- **Sans Utama**: `'Plus Jakarta Sans', system-ui, -apple-system, sans-serif` untuk teks antarmuka Bahasa Indonesia yang jernih dan modern.
- **Monospace Teknis**: `'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace` (`tabular-nums`) untuk angka KPI, label mikro bingkai, kode BPS 15 kecamatan, NIK tersamar, dan output JSON-RPC MCP.

## 4. Prinsip Komponen

- **Sidebar Tenang (`236px`)**: hanya 2 kartu putih (identitas aplikasi di atas dan profil akun di bawah) serta 1 kartu putih timbul untuk menu aktif dengan ikon Sky Blue; status engine AI diletakkan sebagai satu baris ringkas di atas kartu akun.
- **Grafik Ramping Berbasis Data Nyata**: grafik blok matriks 15 kecamatan (batang gelap netral `#18181B`, sorotan aktif Sky Blue `#0284C7`, penanda kritis `#BE123C`) dan grafik batang vertikal tipis `5px` untuk 5 OPD.
- **Tanpa Em Dash & Tanpa Dekorasi AI**: nol karakter em dash, nol emoji, nol ikon generik (`Sparkles`), dan seluruh kontrol terhubung ke aksi nyata.
