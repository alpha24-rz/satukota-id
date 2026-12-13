"""Configuration, Makassar 15 Kecamatan master data, 5 OPDs, and Canonical Schema."""

from __future__ import annotations

from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)
DB_PATH = DATA_DIR / "lontara.db"
DATASETS_DIR = BASE_DIR.parent / "datasets"
SAMPLE_FILES_DIR = DATASETS_DIR
EVAL_BENCHMARK_PATH = BASE_DIR.parent / "ai-service" / "eval_benchmark.json"

MAKASSAR_BBOX = {
    "lat_min": -5.35,
    "lat_max": -4.95,
    "lng_min": 119.25,
    "lng_max": 119.65,
}

MAKASSAR_KECAMATAN: list[dict[str, Any]] = [
    {
        "code": "737101",
        "name": "Mariso",
        "lat": -5.1628,
        "lng": 119.4063,
        "population": 58420,
        "kelurahan": ["Mattoangin", "Panambungan", "Lette", "Kampung Buyang", "Mario", "Kunjung Mae"],
        "aliases": ["mariso", "mattoangin", "panambungan", "kunjung mae"],
    },
    {
        "code": "737102",
        "name": "Mamajang",
        "lat": -5.1589,
        "lng": 119.4192,
        "population": 56900,
        "kelurahan": ["Labuang Baji", "Sambung Jawa", "Maricaya Selatan", "Mandala", "Bonto Biraeng"],
        "aliases": ["mamajang", "labuang baji", "sambung jawa", "maricaya selatan"],
    },
    {
        "code": "737103",
        "name": "Tamalate",
        "lat": -5.1822,
        "lng": 119.4235,
        "population": 186500,
        "kelurahan": ["Barombong", "Jongaya", "Mangasa", "Mannuruki", "Parang Tambung", "Bongaya", "Tanjung Merdeka"],
        "aliases": ["tamalate", "barombong", "jongaya", "mangasa", "mannuruki", "parang tambung", "daeng tata"],
    },
    {
        "code": "737104",
        "name": "Rappocini",
        "lat": -5.1670,
        "lng": 119.4426,
        "population": 148200,
        "kelurahan": ["Karunrung", "Minasa Upa", "Gunung Sari", "Tidung", "Banta-Bantaeng", "Mapala", "Ballaparang"],
        "aliases": ["rappocini", "rapocini", "karunrung", "minasa upa", "gunung sari", "tidung", "banta-bantaeng", "hertasning"],
    },
    {
        "code": "737105",
        "name": "Makassar",
        "lat": -5.1436,
        "lng": 119.4265,
        "population": 83100,
        "kelurahan": ["Bara-Baraya", "Maccini", "Maricaya", "Maradekaya", "Lariang Bangi", "Barana"],
        "aliases": ["makassar", "bara-baraya", "maccini", "maricaya", "maradekaya", "lariang bangi"],
    },
    {
        "code": "737106",
        "name": "Ujung Pandang",
        "lat": -5.1380,
        "lng": 119.4095,
        "population": 25100,
        "kelurahan": ["Losari", "Bulogading", "Sawerigading", "Mangkura", "Pisang Selatan", "Baru"],
        "aliases": ["ujung pandang", "u pandang", "ujungpandang", "losari", "bulogading", "sawerigading", "mangkura"],
    },
    {
        "code": "737107",
        "name": "Wajo",
        "lat": -5.1255,
        "lng": 119.4125,
        "population": 30400,
        "kelurahan": ["Butung", "Malimongan", "Pattunuang", "Melayu", "Ende", "Mampu"],
        "aliases": ["wajo", "butung", "malimongan", "pattunuang", "melayu"],
    },
    {
        "code": "737108",
        "name": "Bontoala",
        "lat": -5.1287,
        "lng": 119.4227,
        "population": 55800,
        "kelurahan": ["Bontoala Tua", "Layang", "Gaddong", "Parang Layang", "Tompo Balang", "Wajo Baru"],
        "aliases": ["bontoala", "bonto ala", "pasar terong", "layang", "gaddong", "parang layang", "tompo balang"],
    },
    {
        "code": "737109",
        "name": "Ujung Tanah",
        "lat": -5.1112,
        "lng": 119.4162,
        "population": 36500,
        "kelurahan": ["Pattingalloang", "Cambaya", "Tabaringan", "Camba Berua", "Gusung", "Tamalabba"],
        "aliases": ["ujung tanah", "ujung tnh", "u tanah", "pattingalloang", "cambaya", "tabaringan"],
    },
    {
        "code": "737110",
        "name": "Tallo",
        "lat": -5.1182,
        "lng": 119.4398,
        "population": 146800,
        "kelurahan": ["Pannampu", "Rappokalling", "Kaluku Bodoa", "Buloa", "Tammua", "Suangga", "Lakkang"],
        "aliases": ["tallo", "talo", "pannampu", "rappokalling", "kaluku bodoa", "buloa", "tammua"],
    },
    {
        "code": "737111",
        "name": "Panakkukang",
        "lat": -5.1518,
        "lng": 119.4547,
        "population": 143900,
        "kelurahan": ["Masale", "Paropo", "Panaikang", "Karuwisi", "Pampang", "Tello Baru", "Pandang", "Tamamaung"],
        "aliases": ["panakkukang", "panakukang", "pettarani", "masale", "paropo", "panaikang", "karuwisi", "pampang", "tello baru"],
    },
    {
        "code": "737112",
        "name": "Manggala",
        "lat": -5.1665,
        "lng": 119.4892,
        "population": 152600,
        "kelurahan": ["Antang", "Tamangapa", "Batua", "Borong", "Bangkala", "Bitowa", "Manggala", "Biring Romang"],
        "aliases": ["manggala", "manggalaa", "antang", "tamangapa", "batua", "borong", "bangkala", "bitowa"],
    },
    {
        "code": "737113",
        "name": "Biringkanaya",
        "lat": -5.0955,
        "lng": 119.5150,
        "population": 215400,
        "kelurahan": ["Daya", "Sudiang", "Sudiang Raya", "Paccerakkang", "Katimbang", "Bulurokeng", "Pai", "Bakung"],
        "aliases": ["biringkanaya", "biring kanaya", "daya", "sudiang", "paccerakkang", "katimbang", "bulurokeng", "pai"],
    },
    {
        "code": "737114",
        "name": "Tamalanrea",
        "lat": -5.1275,
        "lng": 119.4930,
        "population": 106300,
        "kelurahan": ["Tamalanrea Indah", "Tamalanrea Jaya", "Kapasa", "Buntusu", "Bira", "Parang Loe"],
        "aliases": ["tamalanrea", "tamalanreaa", "perintis", "kapasa", "buntusu", "bira", "unhas"],
    },
    {
        "code": "737115",
        "name": "Kepulauan Sangkarrang",
        "lat": -5.0520,
        "lng": 119.3270,
        "population": 14600,
        "kelurahan": ["Barrang Lompo", "Barrang Caddi", "Kodingareng"],
        "aliases": ["kepulauan sangkarrang", "kep sangkarrang", "sangkarrang", "barrang lompo", "barrang caddi", "kodingareng"],
    },
]

KECAMATAN_BY_CODE = {k["code"]: k for k in MAKASSAR_KECAMATAN}
KECAMATAN_BY_NAME = {k["name"].lower(): k for k in MAKASSAR_KECAMATAN}

AGENCIES_MASTER: list[dict[str, Any]] = [
    {
        "code": "PU",
        "name": "Dinas Pekerjaan Umum",
        "short_name": "Dinas PU",
        "domain": "INFRASTRUCTURE",
        "color": "#2563eb",
        "description": "Data jaringan drainase, kondisi jalan, dan titik genangan Kota Makassar",
        "baseline_file": "pu_drainase_banjir_makassar.csv",
        "sample_file": "pu_drainase_banjir_makassar.csv",
    },
    {
        "code": "DLH",
        "name": "Dinas Lingkungan Hidup",
        "short_name": "DLH",
        "domain": "ENVIRONMENT",
        "color": "#059669",
        "description": "Data kapasitas TPS, beban timbulan sampah, dan armada pengangkutan",
        "baseline_file": "dlh_tps_persampahan_makassar.csv",
        "sample_file": "dlh_tps_persampahan_makassar.csv",
    },
    {
        "code": "DISDUKCAPIL",
        "name": "Dinas Kependudukan & Pencatatan Sipil",
        "short_name": "Disdukcapil",
        "domain": "POPULATION",
        "color": "#4f46e5",
        "description": "Basis data kependudukan (status aktif, pindah keluar, meninggal) sebagai rujukan tunggal",
        "baseline_file": "disdukcapil_siak_makassar.csv",
        "sample_file": "disdukcapil_siak_makassar.csv",
    },
    {
        "code": "DINKES",
        "name": "Dinas Kesehatan",
        "short_name": "Dinkes",
        "domain": "HEALTH",
        "color": "#e11d48",
        "description": "Surveilans kasus DBD, diare, dan balita risiko stunting puskesmas per kecamatan",
        "baseline_file": "dinkes_surveilans_stunting_makassar.csv",
        "sample_file": "dinkes_surveilans_stunting_makassar.csv",
    },
    {
        "code": "DINSOS",
        "name": "Dinas Sosial",
        "short_name": "Dinsos",
        "domain": "SOCIAL_AID",
        "color": "#d97706",
        "description": "Data penerima bantuan sosial DTSEN (Desil 1-5: PKH, BPNT, BLT) lintas kelurahan",
        "baseline_file": "dinsos_dtsen_makassar.csv",
        "sample_file": "dinsos_dtsen_makassar.csv",
    },
]

AGENCIES_BY_CODE = {a["code"]: a for a in AGENCIES_MASTER}

CANONICAL_FIELDS: dict[str, dict[str, Any]] = {
    "kecamatan": {
        "label": "Kecamatan (Wilayah BPS)",
        "description": "nama kecamatan wilayah administratif kota makassar kd_wil nm_wil_kec wil_kecamatan domisili_kec kecamatan_name",
        "examples": ["Panakkukang", "Manggala", "Tamalate", "Rappocini", "Biringkanaya"],
    },
    "kelurahan": {
        "label": "Kelurahan",
        "description": "nama kelurahan desa area administratif kel_area nama_kel kelurahan_domisili kelurahan_warga",
        "examples": ["Antang", "Masale", "Karunrung", "Tamangapa", "Paropo"],
    },
    "entity_id": {
        "label": "ID Entitas / NIK / Kode Aset",
        "description": "nomor induk kependudukan nik_terdaftar kode aset id unik registrasi kode_aset_pu id_tps nomor_kk",
        "examples": ["7371110904880001", "DRN-MGL-01", "TPS-PNK-03", "PKM-ANT-01"],
    },
    "entity_name": {
        "label": "Nama Entitas / Warga / Fasilitas",
        "description": "nama lengkap warga kepala keluarga nama_kepala_kk faskes puskesmas nama_tps nama_fasilitas objek",
        "examples": ["Muhammad Syahrul", "Puskesmas Antang", "TPS Pasar Terong", "Drainase Jl. Antang"],
    },
    "address": {
        "label": "Alamat / Ruas Lokasi",
        "description": "alamat domisili ruas jalan lokasi detail tempat tinggal ruas_lokasi alamat_domisili jl perumnas",
        "examples": ["Jl. A.P. Pettarani No. 14", "Perumnas Antang Blok 6", "Jl. Daeng Tata Lama"],
    },
    "indicator_name": {
        "label": "Jenis Indikator / Program / Layanan",
        "description": "jenis bantuan sosial program pkh bpnt jenis infrastruktur kategori layanan jenis_bantuan jenis_infrastruktur",
        "examples": ["PKH", "BPNT Sembako", "Drainase Primer", "Surveilans DBD"],
    },
    "metric_value": {
        "label": "Nilai Metrik Utama",
        "description": "jumlah kasus angka pengukuran persentase beban kapasitas volume skor kasus_dbd beban_kapasitas_pct panjang_rusak",
        "examples": ["24", "96", "105", "45.5"],
    },
    "severity_level": {
        "label": "Tingkat Keparahan / Risiko",
        "description": "tingkat kerusakan level kewaspadaan bahaya keparahan tingkat_kerusakan status_waspada prioritas kritis berat tinggi",
        "examples": ["Kritis", "Tinggi", "Berat", "Sedang", "Ringan"],
    },
    "status_label": {
        "label": "Status Entitas / Operasional",
        "description": "status kependudukan status bansos status saluran kondisi operasional aktif pindah meninggal tersumbat terangkut",
        "examples": ["Penerima Aktif", "Pindah Keluar", "Meninggal", "Tersumbat Parah", "Normal"],
    },
    "latitude": {
        "label": "Koordinat Latitude (Lintang)",
        "description": "koordinat garis lintang latitude lat lat_y posisi y geografis -5.1",
        "examples": ["-5.1665", "-5.1518", "-5.1822"],
    },
    "longitude": {
        "label": "Koordinat Longitude (Bujur)",
        "description": "koordinat garis bujur longitude lon lng lon_x posisi x geografis 119.4",
        "examples": ["119.4892", "119.4547", "119.4235"],
    },
    "recorded_at": {
        "label": "Tanggal Pencatatan",
        "description": "tanggal rekam waktu pembaruan periode pelaporan tgl_rekam tgl_verifikasi created_at",
        "examples": ["2026-12-08", "2026-12-09", "2026-12-10"],
    },
    "secondary_metric": {
        "label": "Nilai Metrik Pendukung",
        "description": "jumlah tambahan indikator kedua kasus_diare frekuensi angkut anggota keluarga kapasitas tonase",
        "examples": ["19", "14", "4", "12.5"],
    },
    "notes": {
        "label": "Catatan / Keterangan Lapangan",
        "description": "catatan lapangan keterangan uraian deskripsi kendala operasional catatan_lapangan ket",
        "examples": ["Genangan 40 cm saat hujan deras", "Sampah meluber ke bahu jalan"],
    },
}

