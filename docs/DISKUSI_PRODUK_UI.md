# Diskusi Produk & Rancangan Final UI — SATUKOTA AI
### Hackathon DevFest Makassar (Track 2: E-Governance)

> Dokumen ini mengunci keputusan produk dan desain antarmuka **SATUKOTA AI** (Opsi B + Dropdown Pemilih Instansi) sebelum implementasi dilakukan.

---

## 1. Masalah pada Tampilan Lama (Mengapa Kita Rombak)

1. Halaman depan versi lama mencampur terlalu banyak hal sekaligus (integrasi IT, anggaran DPA, peta, konflik) sehingga tujuannya kabur.
2. Menampilkan seluruh kolom dari 4–5 instansi secara bersamaan dalam 1 tabel terlalu penuh dan kurang efisien.

---

## 2. Keputusan Produk Final — **Opsi B + Dropdown Instansi (Terkunci)**

- **Nama Sistem**: **SATUKOTA AI** (*Satu Data, Satu Kota Makassar*)
- **Definisi Inti (1 Kalimat)**:
  > Jembatan otomatis berbasis **MCP & AI** untuk melakukan **verifikasi silang data antar-OPD Kota Makassar** — tanpa memaksa tiap OPD mengganti sistem web yang sudah mereka miliki — guna menggantikan proses verifikasi silang yang selama ini masih manual.
- **Pembagian Peran Pengguna (Mengacu Perpres 39/2019 Satu Data Indonesia)**:
  1. **Pengguna Utama — Tim Walidata & Koordinator Satu Data (Diskominfo & Bappeda Kota Makassar)**: membuka dropdown antar-OPD, melihat hasil verifikasi silang AI, mengoordinasikan penyelesaian konflik, serta menjaga kepatuhan UU PDP & Audit Trail SPBE.
  2. **Pengguna Pendukung A — Produsen Data (Operator Tiap OPD & Agen Verval Kecamatan)**: mengunggah/menyambungkan data dinasnya di menu `Sambungkan OPD` dan menindaklanjuti konflik yang menyangkut dinasnya.
  3. **Pengguna Pendukung B — Pengambil Keputusan (Wali Kota / Sekda / Kepala OPD)**: membuka `Peta Wilayah` dan `Buat Memo Kebijakan AI` untuk rapat pimpinan lintas-OPD.
- **Prinsip Tampilan Utama (Efisien & Tidak Sesak)**:
  - Menyediakan **1 Dropdown Pemilih Instansi / Tampilan Data** di bagian atas halaman utama.
  - Saat pengguna memilih satu instansi (mis. `Disdukcapil`, `Dinas Sosial`, `Dinas Kesehatan`, `Dinas PU`, atau `DLH`), **hanya kartu ringkasan dan tabel milik instansi tersebut** yang ditampilkan secara bersih dan fokus.
  - Saat pengguna memilih **`Gabungan Lintas-OPD (Hasil Verval AI)`**, sistem menampilkan hasil penyatuan & pencocokan otomatis oleh AI (konflik `Meninggal/Pindah`, `Duplikat`, `Prioritas Ganda Stunting/Banjir`, serta `Valid & Layak`).

---

## 3. Opsi di Dalam Dropdown Halaman Utama (`Data & Verval OPD`)

Penyatuan 5 OPD dipisah tegas berdasarkan **2 kunci penghubung resmi Satu Data Indonesia** agar tidak mencampur data individu dengan data wilayah:

| Pilihan Dropdown | Kunci Penghubung | Isi Ringkasan & Tabel yang Ditampilkan |
| :--- | :--- | :--- |
| **`Verval Individu: Dinsos vs Disdukcapil`** *(Default)* | **NIK & Nama (Individu)** | Tabel bersih 6 kolom per warga (`Warga & NIK`, `Wilayah`, `Dinas Sosial`, `Disdukcapil`, `Hasil Verval AI`, `Aksi`): khusus mendeteksi penerima bansos `Salah Sasaran (Meninggal/Pindah)` dan `Duplikat Ganda` tanpa dicampur kolom PU/DLH. |
| **`Korelasi Wilayah: PU, DLH, Dinkes & Dinsos`** | **Kode Wilayah BPS (15 Kecamatan)** | Tabel 15 kecamatan Makassar (`737101`-`737115`) menyilangkan drainase PU + beban TPS DLH + DBD/stunting Dinkes + konsentrasi DTSEN Dinsos menjadi skor prioritas wilayah. |
| **`Dinas Sosial: DTSEN Desil 1-5`** | Per OPD | Tabel khusus 55 penerima bansos DTSEN (silo di awal -> tombol 1-klik sambungkan CSV via AI). |
| **`Disdukcapil: Kependudukan (SIAK)`** | Per OPD | Tabel khusus 50 data rujukan kependudukan (`AKTIF`, `MENINGGAL`, `PINDAH KELUAR`). |
| **`Dinas Kesehatan: Stunting & DBD`** | Per OPD | Tabel khusus 45 Puskesmas nyata Makassar (DBD, Diare, kewaspadaan, & stunting). |
| **`Dinas PU: Drainase & Banjir`** | Per OPD | Tabel khusus 40 ruas drainase & titik genangan Makassar. |
| **`DLH: TPS & Persampahan`** | Per OPD | Tabel khusus 35 titik TPS & kapasitas harian (%). |

---

## 4. Struktur 4 Menu Sidebar (Biru `#2563EB`, Teks Putih, Aktif Emas `#FACC15`, Sticky)

| No | Nama Menu Sidebar | Tujuan Tunggal Halaman |
| :---: | :--- | :--- |
| **1** | **`Data & Verval OPD`** *(Utama)* | Dropdown pemilih instansi (`Gabungan Lintas-OPD`, `Dinsos`, `Disdukcapil`, `Dinkes`, `PU`, `DLH`) -> tampilkan data fokus per bagian + aksi verifikasi konflik & sakelar sensor UU PDP. |
| **2** | **`Sambungkan OPD`** | Upload / muat CSV mentah OPD -> **AI Schema Mapping Wizard** (`BGE-M3 + Reranker` Colab Pro) -> normalisasi 15 kecamatan -> sinkronkan ke Data Hub. |
| **3** | **`Peta Wilayah`** | Peta 15 Kecamatan Kota Makassar (sebaran konflik DTSEN, stunting/DBD, dan banjir) + tombol **`Buat Memo Kebijakan AI`** (LLM Colab Pro). |
| **4** | **`MCP & Keamanan`** | 3 sub-tab teknis untuk juri: **MCP Server (10 Tools)**, **API Gateway UU PDP & Audit Trail**, dan **Google Colab Pro AI & Benchmark (100%)**. |

---

## 5. Wireframe Halaman Utama (`Data & Verval OPD`)

```text
+--------------------+-------------------------------------------------------------------------+
| SATUKOTA AI        | Data & Verifikasi Lintas-OPD                                            |
| Kota Makassar      |                                                                         |
|                    | Tampilkan Data: [ Gabungan Lintas-OPD (Verval AI) v ]  [Sensor UU PDP]  |
| > Data & Verval    +-------------------------------------------------------------------------+
|   Sambungkan OPD   |  (Isi di bawah ini berubah dinamis sesuai pilihan dropdown di atas!)    |
|   Peta Wilayah     |                                                                         |
|   MCP & Keamanan   |  +--------------+  +--------------+  +---------------+  +------------+  |
|                    |  | Total Data   |  | Valid/Layak  |  | Salah Sasaran |  | Duplikat / |  |
|                    |  |      18      |  |      12      |  |       4       |  | Prioritas  |  |
|                    |  +--------------+  +--------------+  +---------------+  +------------+  |
|                    |                                                                         |
|                    |  Filter: [Semua] [Bermasalah] [Prioritas] [Valid]    [Cari kecamatan..] |
|                    |  +-------------------------------------------------------------------+  |
|                    |  | Tabel Fokus Sesuai Pilihan Dropdown                               |  |
|                    |  | - Jika pilih Disdukcapil -> hanya kolom & baris Disdukcapil       |  |
|                    |  | - Jika pilih Dinsos      -> hanya kolom & baris DTSEN Dinsos      |  |
|                    |  | - Jika pilih Dinkes      -> hanya kolom & baris Puskesmas Dinkes  |  |
|                    |  | - Jika pilih Gabungan    -> hasil pencocokan AI + tombol aksi     |  |
| [Engine: Colab GPU]|  +-------------------------------------------------------------------+  |
| [MCP: 10 Tools]    |                                                                         |
| [Reset Demo]       |                                                                         |
+--------------------+-------------------------------------------------------------------------+
```

---

## 6. Alur Demo Live dengan Dropdown (Super Jelas di Panggung DevFest!)

1. Buka **`Data & Verval OPD`** -> pilih dropdown **`Disdukcapil`**: tunjukkan data rujukan penduduk (ada yang berstatus `MENINGGAL` & `PINDAH KELUAR`).
2. Ganti dropdown ke **`Dinas Sosial (DTSEN)`**: terlihat *"Data Dinas Sosial belum terhubung (silo)"* -> klik 1 tombol **`Sambungkan CSV Dinsos via AI`** -> AI memetakan kolom & merapikan typo kecamatan -> **Konfirmasi & Sinkronkan**.
3. Kembali ke **`Data & Verval OPD`** -> pilih dropdown **`Gabungan Lintas-OPD (Verval AI)`**: seketika terlihat **4 penerima bansos salah sasaran (Meninggal/Pindah)** + **2 duplikat** terdeteksi AI meski ejaan nama berbeda (`Muh. Sjahrul` ↔ `Muhammad Syahrul`)! Klik **`Sinkronkan Status`** untuk menindaklanjuti.
4. Ganti dropdown ke **`Dinas Kesehatan`** -> klik **`Sambungkan CSV Dinkes via AI`** -> data Puskesmas (DBD, Diare, Stunting) masuk -> buka **`Peta Wilayah`** dan klik **`Buat Memo Kebijakan AI`** (LLM Colab Pro).
5. Buka **`MCP & Keamanan`** untuk menunjukkan **10 MCP Tools**, **API Gateway bermasking UU PDP**, dan **Benchmark AI 100%**.

---

## 7. Endpoint Backend Baru yang Dibutuhkan (Ringan & Bersih)
- **`GET /api/verval/records?agency=ALL|DINSOS|DISDUKCAPIL|DINKES|PU|DLH`**
  - Jika `agency` = salah satu OPD (`DINSOS`, `DISDUKCAPIL`, `DINKES`, `PU`, `DLH`): mengembalikan daftar record terstruktur milik OPD tersebut (dengan opsi masking UU PDP & metrik ringkas OPD tersebut).
  - Jika `agency` = `ALL` (*Gabungan Lintas-OPD*): mengembalikan hasil rekonsiliasi lintas instansi per warga (status Disdukcapil + status Dinsos + konteks Dinkes Stunting/DBD + konteks PU Banjir + status keputusan AI & `conflict_id` agar bisa langsung disinkronkan dalam 1 klik).
