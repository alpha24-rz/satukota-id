# DESIGN.md: SATUKOTA AI (Kota Makassar)

Dokumen arah visual resmi untuk antarmuka **SATUKOTA AI**, platform jembatan verifikasi silang data antar-OPD Pemerintah Kota Makassar.

## 1. Identitas & Pembacaan Desain

- **Produk**: SATUKOTA AI (Satu Data, Satu Kota Makassar)
- **Pengguna Utama**: Tim Walidata & Koordinator Satu Data (Diskominfo & Bappeda Kota Makassar), Operator OPD, serta Pimpinan Kota.
- **Bahasa Visual**: *Civic Ledger* (lembar kerja pemerintahan modern yang tegas, jernih, berbasis bukti data, dan bebas ornamen hiasan generik).
- **Dial**: `ENERGY 1 / RHYTHM 2 / MOTION 1`
  - **ENERGY 1 (Tenang & Resmi)**: nadanya wibawa seperti layanan publik tepercaya, fokus penuh pada keterbacaan data dan keputusan verifikasi.
  - **RHYTHM 2 (Terstruktur dengan Variasi Terukur)**: bukan tumpukan 4 kartu seragam. Tiap halaman punya satu titik fokus utama (misalnya bilah keputusan & tabel verval di halaman utama, peta spasial di Peta Wilayah, konsol inspeksi di MCP).
  - **MOTION 1 (Fungsional Saja)**: hanya transisi warna/hover/focus singkat (`150ms`) dan animasi putar saat memuat/reset; tanpa animasi loop dekoratif atau fade-in beruntun, dan seluruh gerak non-esensial berhenti di `prefers-reduced-motion: reduce`.

## 2. Motif Identitas Khas SATUKOTA Makassar

1. **Sidebar Biru Makassar & Aksen Emas Aktif**: navigasi vertikal berwarna `#2563EB` dengan teks putih bersih (`#FFFFFF`), sementara menu aktif memakai latar biru tua `#1E3A8A`, teks dan ikon emas `#FACC15`, serta bilah vertikal kiri 4px berwarna emas sebagai penanda posisi resmi.
2. **Garis Penanda Kerja (Civic Ledger Rule)**: alih-alih puluhan kapsul pil `rounded-full` atau bayangan mengambang di setiap kotak, area kerja menggunakan permukaan kertas putih solid di atas latar netral hangat `#F4F6FA` dengan border tegas `#CBD5E1` / `#E2E8F0` dan garis penekanan tipis hanya pada metrik prioritas yang menuntut tindakan Walidata.
3. **Fokus Satu Aksi per Layar**: pada halaman utama (`Data & Verval OPD`), mata diarahkan terlebih dahulu ke pemilih instansi (dropdown), angka anomali yang perlu disinkronkan, lalu tabel fokus satu instansi (atau hasil rekonsiliasi lintas-OPD).

## 3. Palet Warna & Token `:root` (Terverifikasi WCAG AA via `contrast-check.py`)

Palet inti dibatasi ketat menjadi **2 warna inti merek + 1 aksen khusus**, dengan warna status hanya dipakai untuk kondisi data nyata:

```css
:root {
  /* Merek Inti (2 core + 1 accent) */
  --sk-brand-blue: #2563eb;       /* Sidebar utama & aksi primer (5.17:1 dg putih) */
  --sk-brand-navy: #1e3a8a;       /* Latar menu aktif & aksen gelap (6.76:1 dg emas) */
  --sk-brand-gold: #facc15;       /* Aksen tunggal: penanda aktif & badge penting */

  /* Permukaan & Tinta Netral */
  --sk-canvas: #f4f6fa;           /* Latar kertas netral hangat */
  --sk-surface: #ffffff;          /* Permukaan panel & tabel data */
  --sk-surface-muted: #f8fafc;    /* Header tabel & panel perbandingan */
  --sk-border: #d8e0ec;           /* Garis tepi panel yang jelas */
  --sk-border-subtle: #e5ebf3;    /* Pemisah baris tabel */
  --sk-ink-primary: #0f172a;      /* Teks utama (17.85:1 pada putih) */
  --sk-ink-body: #334155;         /* Teks isi (10.35:1 pada putih) */
  --sk-ink-muted: #475569;        /* Teks sekunder / keterangan (7.58:1 pada putih) */

  /* Status Semantik (hanya untuk data/tindakan nyata, seluruhnya >= 5.0:1) */
  --sk-status-danger-fg: #9f1239;
  --sk-status-danger-bg: #ffe4e6;
  --sk-status-danger-solid: #b91c1c;
  --sk-status-warn-fg: #92400e;
  --sk-status-warn-bg: #fef3c7;
  --sk-status-warn-solid: #c2410c;
  --sk-status-ok-fg: #065f46;
  --sk-status-ok-bg: #ecfdf5;
  --sk-status-ok-solid: #047857;
  --sk-status-info-fg: #1e40af;
  --sk-status-info-bg: #eff6ff;

  /* Skala Radius 3 Tingkat */
  --sk-radius-panel: 8px;         /* Wadah data, tabel, panel utama */
  --sk-radius-control: 6px;       /* Tombol, dropdown, input, tab */
  --sk-radius-tag: 4px;           /* Label status teknis & kode */

  /* Elevasi Terukur */
  --sk-shadow-shell: 0 2px 10px rgba(15, 23, 42, 0.08);
  --sk-shadow-overlay: 0 12px 28px rgba(15, 23, 42, 0.22);
}
```

## 4. Tipografi

- **Sans Utama**: `'Plus Jakarta Sans', system-ui, -apple-system, sans-serif`
  - **Alasan**: dirancang dengan proporsi geometris humanis yang sangat jernih untuk teks Bahasa Indonesia pada kepadatan tabel pemerintahan dan heading resmi, sekaligus membedakan SATUKOTA AI dari tampilan default `Inter`.
- **Monospace Teknis**: `'IBM Plex Mono', ui-monospace, SFMono-Regular, monospace`
  - **Alasan**: angka tabular yang tegas untuk memindai NIK tersamar (`737112******0041`), kode aset (`DRN-MGL-01`), kode konflik (`CNF-MIS-...`), dan keluaran JSON-RPC MCP.
- **Angka Tabular**: seluruh sel angka, rasio, dan skor memakai `font-variant-numeric: tabular-nums`.

## 5. Aturan Komponen & Responsivitas

- **Sidebar Desktop & Drawer Mobile**: pada desktop (`lg`, >= 1024px) sidebar tetap sticky selebar `240px`. Di bawah `lg`, sidebar menjadi panel laci (*drawer*) dengan tombol pemicu eksplisit berlabel **`Menu`** di header, penutup `Escape`, dan pengembalian fokus ke tombol pemicu.
- **Target Sentuh**: seluruh tombol utama, tab, filter, dan aksi baris menyediakan target klik/sentuh nyaman (min-height `44px` di mobile, kompak namun jelas di desktop).
- **Tanpa Em Dash & Tanpa Ikon Dekoratif AI**: seluruh teks menggunakan tanda titik dua, koma, atau tanda kurung. Ikon hanya memakai simbol domain yang sesuai (dokumen, perisai, peta, basis data), tanpa ikon `Sparkles` atau panah dekoratif berulang.
- **Keadaan Data Lengkap**: setiap halaman data wajib menyediakan state *loading*, *empty* (dengan sebab + 1 aksi), dan *error* (dengan pesan + tombol `Muat Ulang`).

