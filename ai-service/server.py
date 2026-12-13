"""
SATUKOTA AI — Colab Pro GPU (A100 / L4) High-Accuracy Inference Microservice
3-Model Production Stack (100% Open-Weights, Zero Paid API Keys):
  1. Embedding SOTA       : BAAI/bge-m3 (1024-d, multilingual + Bahasa Indonesia)
  2. Cross-Encoder Rerank : BAAI/bge-reranker-v2-m3 (two-stage verification for Entity Resolution & Search)
  3. Generative LLM       : google/gemma-2-9b-it (when HF_TOKEN is set — Google DevFest native!)
                            or Qwen/Qwen2.5-7B-Instruct (ungated zero-login fallback)
                            Auto-tuned: native BF16 on A100 (>=35 GB VRAM), 4-bit NF4 on L4/T4.

Endpoints:
  GET  /health
  POST /ai/map-schema
  POST /ai/resolve-entities
  POST /ai/semantic-search
  POST /ai/policy-briefing
  GET  /ai/metrics
"""

from __future__ import annotations

import json
import os
import re
import time
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

import numpy as np
import torch
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
from sentence_transformers import CrossEncoder, SentenceTransformer
from transformers import AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

EMBED_MODEL_NAME = os.getenv("SATUKOTA_EMBED_MODEL", "BAAI/bge-m3")
RERANK_MODEL_NAME = os.getenv("SATUKOTA_RERANK_MODEL", "BAAI/bge-reranker-v2-m3")
HF_TOKEN = os.getenv("HF_TOKEN", "").strip() or None
ENABLE_LLM = os.getenv("SATUKOTA_ENABLE_LLM", "true").lower() == "true"
BENCHMARK_PATH = Path(__file__).parent / "eval_benchmark.json"


def select_best_llm_name() -> str:
    explicit = os.getenv("SATUKOTA_LLM_MODEL", "").strip()
    if explicit:
        return explicit
    # Prefer Google's own Gemma when HF_TOKEN is available (ideal for Google DevFest Makassar!)
    if HF_TOKEN:
        return "google/gemma-2-9b-it"
    # Ungated high-accuracy Bahasa Indonesia open-weights LLM (zero login friction)
    return "Qwen/Qwen2.5-7B-Instruct"


MAKASSAR_KECAMATAN: list[dict[str, Any]] = [
    {"code": "737101", "name": "Mariso", "aliases": ["mariso", "mattoangin", "panambungan", "kunjung mae"]},
    {"code": "737102", "name": "Mamajang", "aliases": ["mamajang", "labuang baji", "sambung jawa", "maricaya selatan"]},
    {"code": "737103", "name": "Tamalate", "aliases": ["tamalate", "barombong", "jongaya", "mangasa", "mannuruki", "parang tambung", "daeng tata"]},
    {"code": "737104", "name": "Rappocini", "aliases": ["rappocini", "rapocini", "karunrung", "minasa upa", "gunung sari", "tidung", "banta-bantaeng", "hertasning"]},
    {"code": "737105", "name": "Makassar", "aliases": ["makassar", "bara-baraya", "maccini", "maricaya", "maradekaya", "lariang bangi"]},
    {"code": "737106", "name": "Ujung Pandang", "aliases": ["ujung pandang", "u pandang", "ujungpandang", "losari", "bulogading", "sawerigading", "mangkura"]},
    {"code": "737107", "name": "Wajo", "aliases": ["wajo", "butung", "malimongan", "pattunuang", "melayu"]},
    {"code": "737108", "name": "Bontoala", "aliases": ["bontoala", "bonto ala", "pasar terong", "layang", "gaddong", "parang layang", "tompo balang"]},
    {"code": "737109", "name": "Ujung Tanah", "aliases": ["ujung tanah", "ujung tnh", "u tanah", "pattingalloang", "cambaya", "tabaringan"]},
    {"code": "737110", "name": "Tallo", "aliases": ["tallo", "talo", "pannampu", "rappokalling", "kaluku bodoa", "buloa", "tammua"]},
    {"code": "737111", "name": "Panakkukang", "aliases": ["panakkukang", "panakukang", "pettarani", "masale", "paropo", "panaikang", "karuwisi", "pampang", "tello baru"]},
    {"code": "737112", "name": "Manggala", "aliases": ["manggala", "manggalaa", "antang", "tamangapa", "batua", "borong", "bangkala", "bitowa"]},
    {"code": "737113", "name": "Biringkanaya", "aliases": ["biringkanaya", "biring kanaya", "daya", "sudiang", "paccerakkang", "katimbang", "bulurokeng", "pai"]},
    {"code": "737114", "name": "Tamalanrea", "aliases": ["tamalanrea", "tamalanreaa", "perintis", "kapasa", "buntusu", "bira", "unhas"]},
    {"code": "737115", "name": "Kepulauan Sangkarrang", "aliases": ["kepulauan sangkarrang", "kep sangkarrang", "sangkarrang", "barrang lompo", "barrang caddi", "kodingareng"]},
]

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
        "examples": ["7371110904880001", "DRN-MGL-01", "TPS-PNK-03", "FASKES-012"],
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
        "label": "Jenis Indikator / Program / Desil DTSEN",
        "description": "jenis bantuan sosial program pkh bpnt dtsen desil jenis infrastruktur kategori layanan jenis_bantuan jenis_infrastruktur",
        "examples": ["PKH (DTSEN Desil 1)", "BPNT (DTSEN Desil 2)", "Drainase Primer", "Surveilans DBD & Stunting"],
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
        "description": "status kependudukan status bansos status dtsen status saluran kondisi operasional aktif pindah meninggal tersumbat terangkut",
        "examples": ["Penerima Aktif DTSEN", "Pindah Keluar", "Meninggal", "Tersumbat Parah", "Normal"],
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
        "label": "Nilai Metrik Pendukung (Diare / Stunting / Kapasitas)",
        "description": "jumlah tambahan indikator kedua kasus_diare risiko_stunting frekuensi angkut anggota keluarga kapasitas tonase",
        "examples": ["19", "14", "4", "12.5"],
    },
    "notes": {
        "label": "Catatan / Keterangan Lapangan",
        "description": "catatan lapangan keterangan uraian deskripsi kendala operasional catatan_lapangan ket",
        "examples": ["Genangan 40 cm saat hujan deras", "Balita risiko stunting di lingkungan sanitasi buruk"],
    },
}

KECAMATAN_ALIAS_SET = {
    alias for k in MAKASSAR_KECAMATAN for alias in [k["name"].lower(), *k["aliases"]]
}


def normalize_text(text: str) -> str:
    text = text.lower().strip()
    text = re.sub(r"[^a-z0-9\s\.\-]", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def normalize_person_name(text: str) -> str:
    t = normalize_text(text)
    replacements = {
        r"\bmuh\.?\b": "muhammad",
        r"\bm\.?\b": "muhammad",
        r"\babd\.?\b": "abdul",
        r"\bdg\.?\b": "daeng",
        r"\ba\.?\b": "andi",
        r"\bhj\.?\b": "hajah",
        r"\bh\.?\b": "haji",
        r"\bsj": "sy",
        r"\bdj": "j",
        r"\btj": "c",
        r"\bkec\.?\b": "",
        r"\bkel\.?\b": "",
        r"\bjl\.?\b": "jalan",
        r"\bbinti\b": "",
        r"\bbin\b": "",
    }
    for pat, rep in replacements.items():
        t = re.sub(pat, rep, t)
    return re.sub(r"\s+", " ", t).strip()


def sigmoid(x: float) -> float:
    return float(1.0 / (1.0 + np.exp(-np.clip(x, -20.0, 20.0))))


def value_pattern_boosts(col_name: str, samples: list[str]) -> dict[str, float]:
    col = normalize_text(col_name.replace("_", " "))
    non_empty = [str(s).strip() for s in samples if str(s).strip()]
    boosts: dict[str, float] = {k: 0.0 for k in CANONICAL_FIELDS}

    if any(tok in col for tok in ["kec", "wilayah", "wil "]):
        boosts["kecamatan"] += 0.22
    if any(tok in col for tok in ["kel ", "kelurahan", "kel_", "desa"]) or col.startswith("kel"):
        boosts["kelurahan"] += 0.24
    if any(tok in col for tok in ["nik", "kode", "id ", "nomor", "no kk"]) or col.endswith(" id"):
        boosts["entity_id"] += 0.24
    if any(tok in col for tok in ["nama", "kepala", "warga", "faskes", "puskesmas", "tps", "fasilitas"]):
        if "kel" not in col and "kec" not in col:
            boosts["entity_name"] += 0.20
    if any(tok in col for tok in ["alamat", "ruas", "jalan", "lokasi", "domisili"]):
        if "kec" not in col and "kel" not in col:
            boosts["address"] += 0.22
    if any(tok in col for tok in ["jenis", "program", "kategori", "indikator", "tipe", "desil"]):
        boosts["indicator_name"] += 0.22
    if any(tok in col for tok in ["lat", "lintang"]):
        boosts["latitude"] += 0.35
    if any(tok in col for tok in ["lon", "lng", "bujur"]):
        boosts["longitude"] += 0.35
    if any(tok in col for tok in ["tgl", "tanggal", "date", "waktu", "periode"]):
        boosts["recorded_at"] += 0.32
    if any(tok in col for tok in ["tingkat", "kerusakan", "waspada", "keparahan", "risiko", "severity"]):
        boosts["severity_level"] += 0.24
    if any(tok in col for tok in ["status", "kondisi"]) and "waspada" not in col:
        boosts["status_label"] += 0.22
    if any(tok in col for tok in ["catatan", "ket", "deskripsi", "note", "uraian"]):
        boosts["notes"] += 0.25
    if any(tok in col for tok in ["diare", "stunting", "frekuensi", "kapasitas ton", "sekunder", "anggota"]):
        boosts["secondary_metric"] += 0.26
    if any(tok in col for tok in ["dbd", "kasus", "beban", "persen", "pct", "volume", "jumlah", "panjang", "nilai"]):
        if "diare" not in col and "stunting" not in col:
            boosts["metric_value"] += 0.20

    if not non_empty:
        return boosts

    lat_hits = lon_hits = date_hits = nik_hits = code_hits = num_hits = kec_hits = addr_hits = sev_hits = stat_hits = long_text_hits = 0
    for val in non_empty:
        v_low = val.lower()
        if re.fullmatch(r"\d{12,18}", val) or re.fullmatch(r"\d{6}-\d{3,6}", val):
            nik_hits += 1
        elif re.fullmatch(r"[A-Za-z]{2,6}[-_][A-Za-z0-9]{2,6}([-_][A-Za-z0-9]{1,6})?", val):
            code_hits += 1
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}.*", val) or re.fullmatch(r"\d{2}/\d{2}/\d{4}", val):
            date_hits += 1
        try:
            fval = float(val.replace(",", "."))
            num_hits += 1
            if -6.0 <= fval <= -4.5:
                lat_hits += 1
            if 118.5 <= fval <= 120.5:
                lon_hits += 1
        except ValueError:
            pass
        cleaned_v = re.sub(r"\bkec\.?\b", "", v_low).strip()
        if any(alias in cleaned_v or SequenceMatcher(None, cleaned_v, alias).ratio() > 0.82 for alias in KECAMATAN_ALIAS_SET):
            kec_hits += 1
        if any(tok in v_low for tok in ["jl.", "jalan ", "perumnas", "blok ", "no.", "lorong"]):
            addr_hits += 1
        if any(tok in v_low for tok in ["kritis", "berat", "tinggi", "sedang", "ringan", "rendah", "waspada"]):
            sev_hits += 1
        if any(tok in v_low for tok in ["aktif", "pindah", "meninggal", "tersumbat", "terangkut", "normal", "pengerukan", "verifikasi"]):
            stat_hits += 1
        if len(val.split()) >= 5:
            long_text_hits += 1

    n = len(non_empty)
    if lat_hits / n >= 0.6:
        boosts["latitude"] += 0.35
    if lon_hits / n >= 0.6:
        boosts["longitude"] += 0.35
    if date_hits / n >= 0.6:
        boosts["recorded_at"] += 0.35
    if (nik_hits + code_hits) / n >= 0.6:
        boosts["entity_id"] += 0.32
    if kec_hits / n >= 0.6 and "kel" not in col and "alamat" not in col and "faskes" not in col and "tps" not in col:
        boosts["kecamatan"] += 0.25
    if addr_hits / n >= 0.5:
        boosts["address"] += 0.28
    if (sev_hits / n >= 0.6 and "status" not in col) or ("waspada" in col and sev_hits / n >= 0.5):
        boosts["severity_level"] += 0.25
    if stat_hits / n >= 0.6:
        boosts["status_label"] += 0.25
    if long_text_hits / n >= 0.5 and addr_hits == 0:
        boosts["notes"] += 0.26
    if num_hits / n >= 0.8 and lat_hits == 0 and lon_hits == 0 and nik_hits == 0:
        if "diare" in col or "stunting" in col or "frekuensi" in col or "sekunder" in col:
            boosts["secondary_metric"] += 0.22
        else:
            boosts["metric_value"] += 0.22

    return boosts


class SatuKotaProAIEngine:
    def __init__(self) -> None:
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        self.gpu_name = torch.cuda.get_device_name(0) if torch.cuda.is_available() else None
        self.vram_gb = (
            round(torch.cuda.get_device_properties(0).total_memory / (1024**3), 1)
            if torch.cuda.is_available()
            else 0.0
        )

        t0 = time.perf_counter()
        # 1. SOTA Multilingual Bi-Encoder (1024-d)
        self.embed_model_name = EMBED_MODEL_NAME
        self.embedder = SentenceTransformer(
            self.embed_model_name,
            device=self.device,
            model_kwargs={"torch_dtype": torch.float16} if self.device == "cuda" else {},
        )
        self.embedding_dim = int(self.embedder.get_sentence_embedding_dimension() or 1024)

        # 2. Cross-Encoder Reranker (Two-Stage Verification)
        self.rerank_model_name = RERANK_MODEL_NAME
        self.reranker = CrossEncoder(
            self.rerank_model_name,
            device=self.device,
            automodel_args={"torch_dtype": torch.float16} if self.device == "cuda" else {},
        )

        # 3. Generative Policy Copilot LLM (Auto-tuned for A100 BF16 / L4 4-bit)
        self.llm_model_name: str | None = None
        self.llm_tokenizer = None
        self.llm_model = None
        if ENABLE_LLM and self.device == "cuda":
            self._load_llm()

        self.load_seconds = round(time.perf_counter() - t0, 2)

        # Precompute Canonical Schema & 15 Kecamatan embeddings
        self.canonical_keys = list(CANONICAL_FIELDS.keys())
        self.schema_texts = [
            f"{key} — {info['label']}: {info['description']}. Contoh: {', '.join(info['examples'])}"
            for key, info in CANONICAL_FIELDS.items()
        ]
        self.schema_embeddings = self.embedder.encode(self.schema_texts, normalize_embeddings=True)

        kec_texts = [
            f"Kecamatan {k['name']} Kota Makassar kode BPS {k['code']} wilayah {', '.join(k['aliases'])}"
            for k in MAKASSAR_KECAMATAN
        ]
        self.kec_embeddings = self.embedder.encode(kec_texts, normalize_embeddings=True)

        self.metrics_cache = self.run_benchmark()

    def _load_llm(self) -> None:
        candidate = select_best_llm_name()
        try:
            use_full_bf16 = self.vram_gb >= 35.0  # A100 40GB / 80GB
            print(f"[SATUKOTA AI] Memuat LLM {candidate} ({'BF16 A100' if use_full_bf16 else '4-bit NF4'})...")
            self.llm_tokenizer = AutoTokenizer.from_pretrained(candidate, token=HF_TOKEN)
            if use_full_bf16:
                self.llm_model = AutoModelForCausalLM.from_pretrained(
                    candidate,
                    token=HF_TOKEN,
                    torch_dtype=torch.bfloat16,
                    device_map="auto",
                )
            else:
                bnb_cfg = BitsAndBytesConfig(
                    load_in_4bit=True,
                    bnb_4bit_quant_type="nf4",
                    bnb_4bit_compute_dtype=torch.bfloat16,
                    bnb_4bit_use_double_quant=True,
                )
                self.llm_model = AutoModelForCausalLM.from_pretrained(
                    candidate,
                    token=HF_TOKEN,
                    quantization_config=bnb_cfg,
                    device_map="auto",
                )
            self.llm_model_name = candidate
        except Exception as exc:
            print(f"[SATUKOTA AI] Peringatan: gagal memuat LLM {candidate}: {exc}. Melanjutkan dengan BGE-M3 + Reranker.")
            self.llm_model = None
            self.llm_tokenizer = None
            self.llm_model_name = None

    def map_schema(self, columns: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not columns:
            return []
        queries = [
            f"Kolom {c['column_name'].replace('_', ' ')} dengan sampel nilai: {', '.join(str(v) for v in c.get('sample_values', [])[:5])}"
            for c in columns
        ]
        q_vecs = self.embedder.encode(queries, normalize_embeddings=True)
        sims = np.matmul(q_vecs, self.schema_embeddings.T)

        results = []
        for idx, col_info in enumerate(columns):
            col_name = col_info["column_name"]
            samples = [str(v) for v in col_info.get("sample_values", [])[:5]]
            boosts = value_pattern_boosts(col_name, samples)

            # Stage 1: Bi-encoder + structural boost top-4 candidates
            stage1 = []
            for j, key in enumerate(self.canonical_keys):
                sem_score = float(sims[idx, j])
                prelim = sem_score * 0.65 + boosts[key]
                stage1.append((j, key, prelim, sem_score))
            stage1.sort(key=lambda x: x[2], reverse=True)
            top4 = stage1[:4]

            # Stage 2: Cross-Encoder reranking on top-4 candidates
            pairs = [(queries[idx], self.schema_texts[j]) for j, _, _, _ in top4]
            rerank_raw = self.reranker.predict(pairs)
            combined = []
            for (j, key, _, sem_score), rr_logit in zip(top4, rerank_raw):
                rr_prob = sigmoid(float(rr_logit))
                total = min(0.99, max(0.05, sem_score * 0.42 + rr_prob * 0.34 + boosts[key]))
                combined.append((key, total, sem_score, rr_prob))
            combined.sort(key=lambda x: x[1], reverse=True)

            best_key, best_score, best_sem, best_rr = combined[0]
            top_3 = [
                {
                    "field": k,
                    "label": CANONICAL_FIELDS[k]["label"],
                    "confidence": round(sc, 4),
                }
                for k, sc, _, _ in combined[:3]
            ]
            sample_preview = ", ".join(samples[:3]) if samples else "-"
            reason = (
                f"BGE-M3 ({round(best_sem*100)}%) + Reranker ({round(best_rr*100)}%) memetakan "
                f"'{col_name}' (sampel: {sample_preview}) ke '{CANONICAL_FIELDS[best_key]['label']}'."
            )
            results.append(
                {
                    "source_column": col_name,
                    "target_field": best_key,
                    "target_label": CANONICAL_FIELDS[best_key]["label"],
                    "confidence": round(best_score, 4),
                    "top_3": top_3,
                    "reason": reason,
                }
            )
        return results

    def resolve_wilayah(self, raw_values: list[str]) -> list[dict[str, Any]]:
        if not raw_values:
            return []
        q_vecs = self.embedder.encode(
            [f"Kecamatan {v} Kota Makassar" for v in raw_values], normalize_embeddings=True
        )
        sims = np.matmul(q_vecs, self.kec_embeddings.T)
        output = []
        for idx, raw in enumerate(raw_values):
            cleaned = normalize_text(raw)
            cleaned_no_prefix = re.sub(r"\bkec(amatan)?\.?\b", "", cleaned).strip()
            best_idx = 0
            best_score = -1.0
            for j, kec in enumerate(MAKASSAR_KECAMATAN):
                if kec["code"] in cleaned:
                    score = 0.99
                else:
                    candidates = [kec["name"].lower(), *kec["aliases"]]
                    alias_fuzzy = max(
                        SequenceMatcher(None, cleaned_no_prefix, alias).ratio() for alias in candidates
                    )
                    exact_sub = (
                        0.96
                        if any(alias in cleaned_no_prefix and len(alias) >= 4 for alias in candidates)
                        else 0.0
                    )
                    sem = float(sims[idx, j])
                    score = max(exact_sub, alias_fuzzy * 0.60 + sem * 0.40)
                if score > best_score:
                    best_score = score
                    best_idx = j
            matched = MAKASSAR_KECAMATAN[best_idx]
            output.append(
                {
                    "raw_value": raw,
                    "kecamatan_code": matched["code"],
                    "kecamatan_name": matched["name"],
                    "confidence": round(min(0.99, best_score), 4),
                    "normalized": normalize_text(raw) != matched["name"].lower(),
                }
            )
        return output

    def match_entity_pairs(
        self, left_texts: list[str], right_texts: list[str], threshold: float = 0.74
    ) -> list[dict[str, Any]]:
        if not left_texts or not right_texts:
            return []
        left_norm = [normalize_person_name(t) for t in left_texts]
        right_norm = [normalize_person_name(t) for t in right_texts]
        l_vecs = self.embedder.encode(left_norm, normalize_embeddings=True)
        r_vecs = self.embedder.encode(right_norm, normalize_embeddings=True)
        sims = np.matmul(l_vecs, r_vecs.T)

        # Stage 2: Cross-Encoder verify best candidate per left entity
        best_indices = [int(np.argmax(sims[i])) for i in range(len(left_texts))]
        rr_pairs = [(left_norm[i], right_norm[best_indices[i]]) for i in range(len(left_texts))]
        rr_logits = self.reranker.predict(rr_pairs)

        matches = []
        for i, l_raw in enumerate(left_texts):
            best_j = best_indices[i]
            sem_sim = float(sims[i, best_j])
            rr_prob = sigmoid(float(rr_logits[i]))
            fuzzy_sim = SequenceMatcher(None, left_norm[i], right_norm[best_j]).ratio()
            l_tokens = set(left_norm[i].split())
            r_tokens = set(right_norm[best_j].split())
            jaccard = len(l_tokens & r_tokens) / max(1, len(l_tokens | r_tokens))
            combined = sem_sim * 0.35 + rr_prob * 0.30 + fuzzy_sim * 0.25 + jaccard * 0.10
            matches.append(
                {
                    "left_index": i,
                    "right_index": best_j,
                    "left_text": l_raw,
                    "right_text": right_texts[best_j],
                    "similarity": round(min(0.99, combined), 4),
                    "semantic_similarity": round(sem_sim, 4),
                    "reranker_score": round(rr_prob, 4),
                    "fuzzy_similarity": round(fuzzy_sim, 4),
                    "is_match": combined >= threshold,
                }
            )
        return matches

    def semantic_search(
        self, query: str, documents: list[dict[str, Any]], top_k: int = 6
    ) -> list[dict[str, Any]]:
        if not documents:
            return []
        q_vec = self.embedder.encode([query], normalize_embeddings=True)[0]
        doc_texts = [d["text"] for d in documents]
        d_vecs = self.embedder.encode(doc_texts, normalize_embeddings=True)
        bi_scores = np.matmul(d_vecs, q_vec)

        # Rerank top-12 with Cross-Encoder
        cand_k = min(len(documents), max(top_k * 2, 10))
        cand_idx = np.argsort(bi_scores)[::-1][:cand_k]
        rr_pairs = [(query, doc_texts[int(i)]) for i in cand_idx]
        rr_logits = self.reranker.predict(rr_pairs)

        scored = []
        for idx_pos, rr_logit in zip(cand_idx, rr_logits):
            bi_s = float(bi_scores[int(idx_pos)])
            rr_p = sigmoid(float(rr_logit))
            final_s = bi_s * 0.45 + rr_p * 0.55
            scored.append((int(idx_pos), final_s))
        scored.sort(key=lambda x: x[1], reverse=True)

        return [
            {
                "id": documents[i]["id"],
                "score": round(s, 4),
                "metadata": documents[i].get("metadata", {}),
            }
            for i, s in scored[:top_k]
        ]

    def generate_policy_briefing(self, context: dict[str, Any]) -> dict[str, Any]:
        if not self.llm_model or not self.llm_tokenizer:
            return {
                "generated_by": "Structured Template (LLM nonaktif)",
                "briefing_markdown": (
                    "### Memo Eksekutif SATUKOTA AI\n"
                    "Model LLM generatif belum dimuat di worker Colab. Aktifkan GPU A100/L4 dan `SATUKOTA_ENABLE_LLM=true`."
                ),
            }

        system_prompt = (
            "Anda adalah Asisten Kebijakan Senior Pemerintah Kota Makassar (SATUKOTA AI). "
            "Tugas Anda menulis Memo Kebijakan Eksekutif yang RINGKAS, TAJAM, dan BERBASIS DATA "
            "dalam Bahasa Indonesia untuk Wali Kota Makassar, Sekda, dan Kepala OPD. "
            "WAJIB hanya menggunakan angka & fakta dari data JSON yang diberikan — dilarang mengarang angka baru. "
            "Format output dalam Markdown rapi: "
            "1) Ringkasan Situasi Interoperabilitas OPD, "
            "2) 3 Prioritas Aksi Keroyokan Lintas-OPD (sebut kecamatan, masalah lapangan, & serapan anggaran), "
            "3) Tindak Lanjut Verval DTSEN & Konflik Data (tanpa menyebut NIK mentah)."
        )
        user_prompt = (
            "Berikut snapshot data terintegrasi lintas-OPD Kota Makassar saat ini (JSON):\n"
            f"{json.dumps(context, ensure_ascii=False)}\n\n"
            "Susun Memo Kebijakan Eksekutif maksimal 260 kata."
        )

        messages = [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ]
        # Gemma-2 does not have a dedicated system role in some chat templates; fold cleanly
        if self.llm_model_name and "gemma" in self.llm_model_name.lower():
            messages = [{"role": "user", "content": f"{system_prompt}\n\n{user_prompt}"}]

        prompt_text = self.llm_tokenizer.apply_chat_template(
            messages, tokenize=False, add_generation_prompt=True
        )
        inputs = self.llm_tokenizer(prompt_text, return_tensors="pt").to(self.llm_model.device)
        with torch.inference_mode():
            output_ids = self.llm_model.generate(
                **inputs,
                max_new_tokens=450,
                do_sample=False,
                temperature=None,
                top_p=None,
                pad_token_id=self.llm_tokenizer.eos_token_id,
            )
        new_tokens = output_ids[0][inputs["input_ids"].shape[1] :]
        text = self.llm_tokenizer.decode(new_tokens, skip_special_tokens=True).strip()
        return {
            "generated_by": f"Colab {self.gpu_name or 'GPU'} ({self.llm_model_name})",
            "briefing_markdown": text,
        }

    def run_benchmark(self) -> dict[str, Any]:
        if not BENCHMARK_PATH.exists():
            return {"status": "benchmark_file_missing"}
        data = json.loads(BENCHMARK_PATH.read_text(encoding="utf-8"))

        schema_cases = data["schema_mapping_cases"]
        preds = self.map_schema(schema_cases)
        schema_correct = sum(
            1 for p, c in zip(preds, schema_cases) if p["target_field"] == c["expected_field"]
        )

        wil_cases = data["wilayah_resolution_cases"]
        wil_preds = self.resolve_wilayah([c["raw"] for c in wil_cases])
        wil_correct = sum(
            1 for p, c in zip(wil_preds, wil_cases) if p["kecamatan_code"] == c["expected_code"]
        )

        pairs = data["entity_resolution_pairs"]
        tp = fp = fn = tn = 0
        for pair in pairs:
            res = self.match_entity_pairs([pair["left"]], [pair["right"]], threshold=0.72)[0]
            pred = res["is_match"]
            gold = pair["is_match"]
            if pred and gold:
                tp += 1
            elif pred and not gold:
                fp += 1
            elif not pred and gold:
                fn += 1
            else:
                tn += 1
        precision = tp / max(1, tp + fp)
        recall = tp / max(1, tp + fn)
        f1 = (2 * precision * recall) / max(1e-9, precision + recall)

        return {
            "engine": f"Colab Pro {self.gpu_name or self.device.upper()} ({self.embed_model_name} + Reranker)",
            "model_name": f"{self.embed_model_name} + {self.rerank_model_name}",
            "llm_model": self.llm_model_name,
            "device": self.device,
            "gpu_name": self.gpu_name,
            "vram_gb": self.vram_gb,
            "embedding_dim": self.embedding_dim,
            "schema_mapping_accuracy": round(schema_correct / max(1, len(schema_cases)), 4),
            "schema_mapping_samples": len(schema_cases),
            "wilayah_resolution_accuracy": round(wil_correct / max(1, len(wil_cases)), 4),
            "wilayah_samples": len(wil_cases),
            "entity_resolution_precision": round(precision, 4),
            "entity_resolution_recall": round(recall, 4),
            "entity_resolution_f1": round(f1, 4),
            "entity_resolution_samples": len(pairs),
        }


# --- FastAPI Application ---

app = FastAPI(title="SATUKOTA AI — Colab Pro GPU Inference Service", version="2.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

engine: SatuKotaProAIEngine | None = None


def get_engine() -> SatuKotaProAIEngine:
    global engine
    if engine is None:
        engine = SatuKotaProAIEngine()
    return engine


class ColumnSample(BaseModel):
    column_name: str
    sample_values: list[str] = Field(default_factory=list)


class SchemaMapRequest(BaseModel):
    columns: list[ColumnSample]


class ResolveEntitiesRequest(BaseModel):
    wilayah_values: list[str] = Field(default_factory=list)
    left_entities: list[str] = Field(default_factory=list)
    right_entities: list[str] = Field(default_factory=list)
    threshold: float = 0.72


class SearchDocument(BaseModel):
    id: str
    text: str
    metadata: dict[str, Any] = Field(default_factory=dict)


class SemanticSearchRequest(BaseModel):
    query: str
    documents: list[SearchDocument]
    top_k: int = 6


class PolicyBriefingRequest(BaseModel):
    context: dict[str, Any]


@app.get("/health")
def health() -> dict[str, Any]:
    eng = get_engine()
    return {
        "status": "ok",
        "model": f"{eng.embed_model_name} + {eng.rerank_model_name}",
        "llm_model": eng.llm_model_name,
        "device": eng.device,
        "gpu_name": eng.gpu_name,
        "vram_gb": eng.vram_gb,
        "embedding_dim": eng.embedding_dim,
        "load_seconds": eng.load_seconds,
    }


@app.post("/ai/map-schema")
def api_map_schema(req: SchemaMapRequest) -> dict[str, Any]:
    t0 = time.perf_counter()
    eng = get_engine()
    mappings = eng.map_schema([c.model_dump() for c in req.columns])
    return {
        "engine": f"Colab {eng.gpu_name or 'GPU'} (BGE-M3 + Reranker)",
        "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        "mappings": mappings,
    }


@app.post("/ai/resolve-entities")
def api_resolve_entities(req: ResolveEntitiesRequest) -> dict[str, Any]:
    t0 = time.perf_counter()
    eng = get_engine()
    wilayah = eng.resolve_wilayah(req.wilayah_values)
    pairs = eng.match_entity_pairs(req.left_entities, req.right_entities, threshold=req.threshold)
    return {
        "engine": f"Colab {eng.gpu_name or 'GPU'} (BGE-M3 + Reranker)",
        "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        "wilayah": wilayah,
        "entity_matches": pairs,
    }


@app.post("/ai/semantic-search")
def api_semantic_search(req: SemanticSearchRequest) -> dict[str, Any]:
    t0 = time.perf_counter()
    eng = get_engine()
    results = eng.semantic_search(
        req.query, [d.model_dump() for d in req.documents], top_k=req.top_k
    )
    return {
        "engine": f"Colab {eng.gpu_name or 'GPU'} (BGE-M3 + Reranker)",
        "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        "results": results,
    }


@app.post("/ai/policy-briefing")
def api_policy_briefing(req: PolicyBriefingRequest) -> dict[str, Any]:
    t0 = time.perf_counter()
    eng = get_engine()
    res = eng.generate_policy_briefing(req.context)
    return {
        **res,
        "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
    }


@app.get("/ai/metrics")
def api_metrics() -> dict[str, Any]:
    eng = get_engine()
    return eng.metrics_cache


if __name__ == "__main__":
    import uvicorn

    get_engine()
    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8001")))
