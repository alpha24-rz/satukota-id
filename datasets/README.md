# Dataset 5 OPD Kota Makassar — SATUKOTA AI

Folder ini berisi **dataset mentah terpisah untuk 5 OPD Pemerintah Kota Makassar** dengan struktur kolom berbeda-beda (meniru sistem web eksisting tiap dinas yang masih terpisah/silo), mencakup **seluruh 15 Kecamatan Kota Makassar** (kode BPS `737101`–`737115`).

Seluruh file di folder ini dipakai langsung oleh backend **SATUKOTA AI** dan juga dapat Anda unggah manual (*drag-and-drop*) melalui menu **`Sambungkan OPD`** saat demonstrasi.

---

## Ringkasan File Dataset (Total 225 Baris Utama + 12 Baris Update)

| No | File CSV | OPD Sumber | Jumlah Baris | Status Awal Demo | Skenario Uji Silang yang Ditanam |
| :-: | :--- | :--- | :-: | :--- | :--- |
| 1 | `disdukcapil_siak_makassar.csv` | **Disdukcapil** | **50** | Aktif (Rujukan) | 37 Aktif, **7 Meninggal** (No. Akta Kematian), **6 Pindah Keluar** (SKPWNI ke Gowa/Maros/Pangkep/Takalar/Parepare). |
| 2 | `dinsos_dtsen_makassar.csv` | **Dinas Sosial** | **55** | **Silo** *(Demo 1)* | Format SIKS-NG/DTSEN Desil 1–5 + typo kecamatan (`Manggalaa`, `Talo`, `Panakukang`, `Bonto ala`) & variasi nama (`Muh.`, `Dg.`, `A.`, `H.`). Memicu **10 Konflik Salah Sasaran**, **4 Pasang Duplikat Ganda**, dan **Prioritas Ganda** (plus 3 baris yang sudah nonaktif). |
| 3 | `dinkes_surveilans_stunting_makassar.csv` | **Dinas Kesehatan** | **45** | **Silo** *(Demo 2)* | Laporan 45 Puskesmas nyata Makassar (Antang Perumnas, Batua Raya, Kaluku Bodoa, Jongaya, Layang, Sudiang Raya, dll.) berisi kasus DBD, Diare, & balita risiko stunting + typo wilayah. |
| 4 | `pu_drainase_banjir_makassar.csv` | **Dinas PU** | **40** | Aktif (Baseline) | Aset drainase & titik banjir nyata (Perumnas Antang Blok 6–10, Jl. Kecaping Raya–Nipa-Nipa, Pettarani, Pampang, Pannampu, Daeng Tata, Perintis KM 10–14). |
| 5 | `dlh_tps_persampahan_makassar.csv` | **DLH** | **35** | Aktif (Baseline) | Jaringan TPS & zona TPA Tamangapa lengkap dengan beban kapasitas (%) dan status pengangkutan. |
| 6 | `pu_update_raw.csv` | **Dinas PU** *(Tambahan)* | **6** | Opsional Upload | Update drainase dengan typo wilayah + **1 titik uji anomali koordinat GPS** di luar Kota Makassar (`-3.8120, 120.1945`). |
| 7 | `dlh_update_raw.csv` | **DLH** *(Tambahan)* | **6** | Opsional Upload | Update harian beban TPS kritis di Antang, Masale, Pasar Terong, dan Pannampu. |

---

## Perbedaan Nama Kolom Antar-OPD (Bukti Masalah Silo)

| Konsep Standar Satu Data | Disdukcapil (SIAK) | Dinas Sosial (DTSEN) | Dinas Kesehatan | Dinas PU | DLH |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Kecamatan (BPS)** | `kecamatan` | `domisili_kec` | `nm_wil_kec` | `kd_wil` | `nm_kec` |
| **Kelurahan** | `kelurahan` | `kelurahan_warga` | `kel_area` | `kel_lokasi` | `kel_area` |
| **ID / NIK / Kode** | `nik` | `nik_terdaftar` | *(auto)* | `kode_aset_pu` | `id_tps` |
| **Nama Entitas** | `nama_lengkap` | `nama_kepala_kk` | `faskes_puskesmas` | `ruas_lokasi` | `nama_tps` |
| **Status** | `status_kependudukan` | `status_bansos` | `status_waspada` | `status_saluran` | `status_angkut` |

AI Schema Mapping (`BGE-M3` + `bge-reranker-v2-m3` / Fallback Lokal) memetakan seluruh perbedaan kolom ini secara otomatis tanpa mengubah sistem internal masing-masing OPD.

---

## Catatan Etika & Kepatuhan UU PDP (UU No. 27 Tahun 2022)
- Seluruh **NIK, nama individu, dan nomor akta/SKPWNI** pada dataset Disdukcapil dan Dinas Sosial adalah **100% data sintetis** yang dirancang untuk demonstrasi tanpa menggunakan data pribadi warga nyata.
- Secara bawaan, seluruh NIK dan nama warga tampil **tersamar (*masked*)** di antarmuka web dan API Gateway, dan hanya dapat dibuka pada mode verifikasi Walidata yang tercatat otomatis di Audit Trail.

