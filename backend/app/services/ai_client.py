"""
Hybrid AI Client for SATUKOTA AI:
- Primary: Remote Google Colab GPU Inference Service (intfloat/multilingual-e5-base via cloudflared)
- Fallback: Lightweight Local ML Engine (scikit-learn TF-IDF + value-pattern heuristics + fuzzy matching)
  so the DevFest Makassar stage demo never crashes even if venue Wi-Fi drops.
"""

from __future__ import annotations

import json
import re
import threading
import time
from difflib import SequenceMatcher
from typing import Any

import httpx
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from ..config import CANONICAL_FIELDS, EVAL_BENCHMARK_PATH, MAKASSAR_KECAMATAN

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


def value_pattern_boosts(col_name: str, samples: list[str]) -> dict[str, float]:
    col = normalize_text(col_name.replace("_", " "))
    non_empty = [str(s).strip() for s in samples if str(s).strip()]
    boosts: dict[str, float] = {k: 0.0 for k in CANONICAL_FIELDS}

    if any(tok in col for tok in ["kec", "wilayah", "wil "]):
        boosts["kecamatan"] += 0.30
    if any(tok in col for tok in ["kel ", "kelurahan", "kel_", "desa"]) or col.startswith("kel"):
        boosts["kelurahan"] += 0.32
    if any(tok in col for tok in ["nik", "kode", "id ", "nomor", "no kk"]) or col.endswith(" id"):
        boosts["entity_id"] += 0.32
    if any(tok in col for tok in ["nama", "kepala", "warga", "faskes", "puskesmas", "tps", "fasilitas"]):
        if "kel" not in col and "kec" not in col:
            boosts["entity_name"] += 0.28
    if any(tok in col for tok in ["alamat", "ruas", "jalan", "lokasi", "domisili"]):
        if "kec" not in col and "kel" not in col:
            boosts["address"] += 0.30
    if any(tok in col for tok in ["jenis", "program", "kategori", "indikator", "tipe"]):
        boosts["indicator_name"] += 0.30
    if any(tok in col for tok in ["lat", "lintang"]):
        boosts["latitude"] += 0.45
    if any(tok in col for tok in ["lon", "lng", "bujur"]):
        boosts["longitude"] += 0.45
    if any(tok in col for tok in ["tgl", "tanggal", "date", "waktu", "periode"]):
        boosts["recorded_at"] += 0.42
    if any(tok in col for tok in ["tingkat", "kerusakan", "waspada", "keparahan", "risiko", "severity"]):
        boosts["severity_level"] += 0.32
    if any(tok in col for tok in ["status", "kondisi"]) and "waspada" not in col:
        boosts["status_label"] += 0.30
    if any(tok in col for tok in ["catatan", "ket", "deskripsi", "note", "uraian"]):
        boosts["notes"] += 0.35
    if any(tok in col for tok in ["diare", "frekuensi", "kapasitas ton", "sekunder", "anggota"]):
        boosts["secondary_metric"] += 0.35
    if any(tok in col for tok in ["dbd", "kasus", "beban", "persen", "pct", "volume", "jumlah", "panjang", "nilai"]):
        if "diare" not in col:
            boosts["metric_value"] += 0.28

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
        boosts["latitude"] += 0.42
    if lon_hits / n >= 0.6:
        boosts["longitude"] += 0.42
    if date_hits / n >= 0.6:
        boosts["recorded_at"] += 0.42
    if (nik_hits + code_hits) / n >= 0.6:
        boosts["entity_id"] += 0.38
    if kec_hits / n >= 0.6 and "kel" not in col and "alamat" not in col and "faskes" not in col and "tps" not in col:
        boosts["kecamatan"] += 0.30
    if addr_hits / n >= 0.5:
        boosts["address"] += 0.34
    if (sev_hits / n >= 0.6 and "status" not in col) or ("waspada" in col and sev_hits / n >= 0.5):
        boosts["severity_level"] += 0.30
    if stat_hits / n >= 0.6:
        boosts["status_label"] += 0.30
    if long_text_hits / n >= 0.5 and addr_hits == 0:
        boosts["notes"] += 0.32
    if num_hits / n >= 0.8 and lat_hits == 0 and lon_hits == 0 and nik_hits == 0:
        if "diare" in col or "frekuensi" in col or "sekunder" in col:
            boosts["secondary_metric"] += 0.28
        else:
            boosts["metric_value"] += 0.28

    return boosts


class LocalFallbackAIEngine:
    """Ultra-lightweight CPU ML engine (<30 MB RAM) using TF-IDF char/word n-grams + fuzzy matching."""

    def __init__(self) -> None:
        self.canonical_keys = list(CANONICAL_FIELDS.keys())
        self.schema_docs = [
            f"{k} {info['label']} {info['description']} {' '.join(info['examples'])}"
            for k, info in CANONICAL_FIELDS.items()
        ]
        self.schema_vectorizer = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5))
        self.schema_matrix = self.schema_vectorizer.fit_transform(self.schema_docs)
        self.metrics_cache = self.run_benchmark()

    def map_schema(self, columns: list[dict[str, Any]]) -> list[dict[str, Any]]:
        if not columns:
            return []
        queries = [
            f"{c['column_name'].replace('_', ' ')} {' '.join(str(v) for v in c.get('sample_values', [])[:5])}"
            for c in columns
        ]
        q_mat = self.schema_vectorizer.transform(queries)
        sims = cosine_similarity(q_mat, self.schema_matrix)

        results = []
        for idx, col_info in enumerate(columns):
            col_name = col_info["column_name"]
            samples = [str(v) for v in col_info.get("sample_values", [])[:5]]
            boosts = value_pattern_boosts(col_name, samples)
            combined = []
            for j, key in enumerate(self.canonical_keys):
                lex_score = float(sims[idx, j])
                total = min(0.98, max(0.08, lex_score * 0.58 + boosts[key] + 0.12))
                combined.append((key, total, lex_score))
            combined.sort(key=lambda x: x[1], reverse=True)
            best_key, best_score, best_lex = combined[0]
            top_3 = [
                {
                    "field": k,
                    "label": CANONICAL_FIELDS[k]["label"],
                    "confidence": round(sc, 4),
                }
                for k, sc, _ in combined[:3]
            ]
            sample_preview = ", ".join(samples[:3]) if samples else "-"
            reason = (
                f"Kolom '{col_name}' (sampel: {sample_preview}) dipetakan ke '{CANONICAL_FIELDS[best_key]['label']}' "
                f"(TF-IDF+Heuristik={round(best_score * 100)}%, kemiripan teks={round(best_lex * 100)}%)."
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
        output = []
        for raw in raw_values:
            cleaned = normalize_text(raw)
            cleaned_no_prefix = re.sub(r"\bkec(amatan)?\.?\b", "", cleaned).strip()
            best_kec = MAKASSAR_KECAMATAN[0]
            best_score = -1.0
            for kec in MAKASSAR_KECAMATAN:
                if kec["code"] in cleaned:
                    score = 0.99
                else:
                    candidates = [kec["name"].lower(), *kec["aliases"]]
                    alias_fuzzy = max(
                        SequenceMatcher(None, cleaned_no_prefix, alias).ratio()
                        for alias in candidates
                    )
                    exact_sub = (
                        0.96
                        if any(alias in cleaned_no_prefix and len(alias) >= 4 for alias in candidates)
                        else 0.0
                    )
                    score = max(exact_sub, alias_fuzzy)
                if score > best_score:
                    best_score = score
                    best_kec = kec
            output.append(
                {
                    "raw_value": raw,
                    "kecamatan_code": best_kec["code"],
                    "kecamatan_name": best_kec["name"],
                    "confidence": round(min(0.99, best_score), 4),
                    "normalized": normalize_text(raw) != best_kec["name"].lower(),
                }
            )
        return output

    def match_entity_pairs(
        self, left_texts: list[str], right_texts: list[str], threshold: float = 0.72
    ) -> list[dict[str, Any]]:
        if not left_texts or not right_texts:
            return []
        left_norm = [normalize_person_name(t) for t in left_texts]
        right_norm = [normalize_person_name(t) for t in right_texts]
        vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4))
        corpus = left_norm + right_norm
        mat = vec.fit_transform(corpus)
        l_mat = mat[: len(left_norm)]
        r_mat = mat[len(left_norm) :]
        sims = cosine_similarity(l_mat, r_mat)

        matches = []
        for i, l_raw in enumerate(left_texts):
            best_j = int(np.argmax(sims[i]))
            tfidf_sim = float(sims[i, best_j])
            fuzzy_sim = SequenceMatcher(None, left_norm[i], right_norm[best_j]).ratio()
            l_tokens = set(left_norm[i].split())
            r_tokens = set(right_norm[best_j].split())
            jaccard = len(l_tokens & r_tokens) / max(1, len(l_tokens | r_tokens))
            combined = tfidf_sim * 0.45 + fuzzy_sim * 0.40 + jaccard * 0.15
            matches.append(
                {
                    "left_index": i,
                    "right_index": best_j,
                    "left_text": l_raw,
                    "right_text": right_texts[best_j],
                    "similarity": round(min(0.99, combined), 4),
                    "semantic_similarity": round(tfidf_sim, 4),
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
        # Expand common Indonesian/Makassar synonyms so fallback search stays sharp
        synonyms = {
            "banjir": "banjir genangan drainase tersumbat hujan saluran pu",
            "penyakit": "penyakit dbd diare puskesmas dinkes kesehatan menular",
            "sampah": "sampah tps dlh meluber overkapasitas angkut kebersihan",
            "bansos": "bansos pkh bpnt dtks dinsos konflik meninggal pindah disdukcapil",
            "konflik": "konflik bentrok ganda duplikat meninggal pindah bansos disdukcapil",
            "kritis": "kritis tinggi risiko bahaya parah darurat prioritas",
        }
        q_expanded = query.lower()
        for k, exp in synonyms.items():
            if k in q_expanded:
                q_expanded += " " + exp

        doc_texts = [d["text"].lower() for d in documents]
        vec_word = TfidfVectorizer(ngram_range=(1, 2))
        vec_char = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5))
        w_mat = vec_word.fit_transform(doc_texts + [q_expanded])
        c_mat = vec_char.fit_transform(doc_texts + [q_expanded])
        w_scores = cosine_similarity(w_mat[-1], w_mat[:-1])[0]
        c_scores = cosine_similarity(c_mat[-1], c_mat[:-1])[0]
        scores = w_scores * 0.65 + c_scores * 0.35
        ranked_idx = np.argsort(scores)[::-1][:top_k]
        return [
            {
                "id": documents[int(i)]["id"],
                "score": round(float(scores[int(i)]), 4),
                "metadata": documents[int(i)].get("metadata", {}),
            }
            for i in ranked_idx
        ]

    def run_benchmark(self) -> dict[str, Any]:
        if not EVAL_BENCHMARK_PATH.exists():
            return {"status": "benchmark_missing"}
        data = json.loads(EVAL_BENCHMARK_PATH.read_text(encoding="utf-8"))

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
            res = self.match_entity_pairs([pair["left"]], [pair["right"]], threshold=0.68)[0]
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
            "engine": "Fallback Lokal (TF-IDF + Fuzzy Matching)",
            "model_name": "tfidf-char-word + fuzzy-makassar",
            "device": "cpu",
            "embedding_dim": None,
            "schema_mapping_accuracy": round(schema_correct / max(1, len(schema_cases)), 4),
            "schema_mapping_samples": len(schema_cases),
            "wilayah_resolution_accuracy": round(wil_correct / max(1, len(wil_cases)), 4),
            "wilayah_samples": len(wil_cases),
            "entity_resolution_precision": round(precision, 4),
            "entity_resolution_recall": round(recall, 4),
            "entity_resolution_f1": round(f1, 4),
            "entity_resolution_samples": len(pairs),
        }


class HybridAIClient:
    """Manages connection to Google Colab GPU AI Service with seamless local fallback."""

    def __init__(self) -> None:
        self.colab_url: str = ""
        self.remote_online: bool = False
        self.remote_info: dict[str, Any] = {}
        self.last_error: str | None = None
        self.fallback = LocalFallbackAIEngine()
        self.timeout_seconds: float = 8.0
        self.health_ttl_seconds: float = 15.0
        self._last_health_check: float = 0.0
        self._health_lock = threading.Lock()

    def set_colab_url(self, url: str) -> dict[str, Any]:
        cleaned = url.strip().rstrip("/")
        with self._health_lock:
            self.colab_url = cleaned
            self._last_health_check = 0.0
            if not cleaned:
                self.remote_online = False
                self.remote_info = {}
                self.last_error = None
                return self._build_status_payload()
        return self.check_remote_health()

    def check_remote_health(self) -> dict[str, Any]:
        with self._health_lock:
            url = self.colab_url
            if not url:
                self.remote_online = False
                self.remote_info = {}
                self._last_health_check = time.monotonic()
                return self._build_status_payload()
            try:
                with httpx.Client(timeout=2.5) as client:
                    resp = client.get(f"{url}/health")
                    resp.raise_for_status()
                    data = resp.json()
                    if not isinstance(data, dict) or data.get("status") != "ok":
                        raise ValueError("Respons /health Colab tidak valid")
                    self.remote_info = data
                    self.remote_online = True
                    self.last_error = None
            except Exception as exc:
                self.remote_online = False
                self.remote_info = {}
                self.last_error = f"Server Colab tidak merespons ({type(exc).__name__})"
            self._last_health_check = time.monotonic()
            return self._build_status_payload()

    def _build_status_payload(self) -> dict[str, Any]:
        if self.remote_online and self.colab_url:
            gpu = self.remote_info.get("gpu_name") or str(self.remote_info.get("device", "gpu")).upper()
            model = self.remote_info.get("model", "BAAI/bge-m3 + bge-reranker-v2-m3")
            llm_model = self.remote_info.get("llm_model")
            return {
                "mode": "COLAB_REMOTE",
                "online": True,
                "colab_url": self.colab_url,
                "engine_label": f"Colab Pro {gpu} ({model})",
                "model": model,
                "llm_model": llm_model,
                "device": self.remote_info.get("device", "cuda"),
                "gpu_name": self.remote_info.get("gpu_name"),
                "vram_gb": self.remote_info.get("vram_gb"),
                "embedding_dim": self.remote_info.get("embedding_dim", 1024),
                "last_error": None,
            }
        return {
            "mode": "LOCAL_FALLBACK",
            "online": True,
            "colab_url": self.colab_url,
            "engine_label": "Fallback Lokal (TF-IDF + Fuzzy Makassar)",
            "model": "tfidf-char-word + fuzzy-makassar",
            "llm_model": None,
            "device": "cpu",
            "gpu_name": None,
            "vram_gb": None,
            "embedding_dim": None,
            "last_error": self.last_error,
        }

    def get_status(self, force_check: bool = False) -> dict[str, Any]:
        if self.colab_url and (
            force_check or (time.monotonic() - self._last_health_check) >= self.health_ttl_seconds
        ):
            return self.check_remote_health()
        return self._build_status_payload()

    def map_schema(self, columns: list[dict[str, Any]]) -> dict[str, Any]:
        if self.colab_url and self.remote_online:
            try:
                with httpx.Client(timeout=self.timeout_seconds) as client:
                    resp = client.post(f"{self.colab_url}/ai/map-schema", json={"columns": columns})
                    resp.raise_for_status()
                    return resp.json()
            except Exception as exc:
                self.remote_online = False
                self._last_health_check = time.monotonic()
                self.last_error = f"Server Colab tidak merespons ({type(exc).__name__})"
        t0 = time.perf_counter()
        mappings = self.fallback.map_schema(columns)
        return {
            "engine": "Fallback Lokal (TF-IDF + Fuzzy)",
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
            "mappings": mappings,
        }

    def resolve_entities(
        self,
        wilayah_values: list[str] | None = None,
        left_entities: list[str] | None = None,
        right_entities: list[str] | None = None,
        threshold: float = 0.72,
    ) -> dict[str, Any]:
        w_vals = wilayah_values or []
        l_ents = left_entities or []
        r_ents = right_entities or []
        if self.colab_url and self.remote_online:
            try:
                with httpx.Client(timeout=self.timeout_seconds) as client:
                    resp = client.post(
                        f"{self.colab_url}/ai/resolve-entities",
                        json={
                            "wilayah_values": w_vals,
                            "left_entities": l_ents,
                            "right_entities": r_ents,
                            "threshold": max(threshold, 0.76),
                        },
                    )
                    resp.raise_for_status()
                    return resp.json()
            except Exception as exc:
                self.remote_online = False
                self._last_health_check = time.monotonic()
                self.last_error = f"Server Colab tidak merespons ({type(exc).__name__})"
        t0 = time.perf_counter()
        return {
            "engine": "Fallback Lokal (TF-IDF + Fuzzy)",
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
            "wilayah": self.fallback.resolve_wilayah(w_vals),
            "entity_matches": self.fallback.match_entity_pairs(l_ents, r_ents, threshold=threshold),
        }

    def semantic_search(
        self, query: str, documents: list[dict[str, Any]], top_k: int = 6
    ) -> dict[str, Any]:
        if self.colab_url and self.remote_online:
            try:
                with httpx.Client(timeout=self.timeout_seconds) as client:
                    resp = client.post(
                        f"{self.colab_url}/ai/semantic-search",
                        json={"query": query, "documents": documents, "top_k": top_k},
                    )
                    resp.raise_for_status()
                    return resp.json()
            except Exception as exc:
                self.remote_online = False
                self._last_health_check = time.monotonic()
                self.last_error = f"Server Colab tidak merespons ({type(exc).__name__})"
        t0 = time.perf_counter()
        return {
            "engine": "Fallback Lokal (TF-IDF + Sinonim)",
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
            "results": self.fallback.semantic_search(query, documents, top_k=top_k),
        }

    def get_metrics(self) -> dict[str, Any]:
        if self.colab_url and self.remote_online:
            try:
                with httpx.Client(timeout=self.timeout_seconds) as client:
                    resp = client.get(f"{self.colab_url}/ai/metrics")
                    resp.raise_for_status()
                    return resp.json()
            except Exception as exc:
                self.remote_online = False
                self._last_health_check = time.monotonic()
                self.last_error = f"Server Colab tidak merespons ({type(exc).__name__})"
        return self.fallback.metrics_cache

    def generate_policy_briefing(self, context: dict[str, Any]) -> dict[str, Any]:
        if self.colab_url and self.remote_online and self.remote_info.get("llm_model"):
            try:
                with httpx.Client(timeout=60.0) as client:
                    resp = client.post(
                        f"{self.colab_url}/ai/policy-briefing",
                        json={"context": context},
                    )
                    resp.raise_for_status()
                    data = resp.json()
                    if "LLM nonaktif" not in str(data.get("generated_by", "")):
                        return data
            except Exception as exc:
                self.last_error = f"Colab LLM fallback: {exc}"

        t0 = time.perf_counter()
        kpis = context.get("kpis", {})
        gaps = context.get("top_gaps", [])
        conflicts = context.get("open_conflicts_summary", [])
        pending = context.get("pending_agencies", [])

        lines = [
            "### Memo Kebijakan Eksekutif: SATUKOTA AI Kota Makassar",
            "",
            "**1. Status Interoperabilitas Data Antar-OPD (SPBE Substantif)**",
            f"- Saat ini **{kpis.get('connected_agencies', 0)}/{kpis.get('total_agencies', 5)} OPD** telah terhubung ke SATUKOTA MCP Hub dengan **{kpis.get('total_canonical_records', 0)} record** dan skor interoperabilitas **{kpis.get('interoperability_score', 0)}/100**.",
        ]
        if pending:
            lines.append(
                f"- **Tindakan segera**: Instansi **{', '.join(pending)}** masih terpisah (silo). Segera sambungkan via AI Schema Mapping agar korelasi stunting, DBD, dan verval DTSEN Desil 1-5 menyeluruh."
            )
        lines.extend(["", "**2. Prioritas Aksi Keroyokan Lintas-OPD (Anggaran vs Lapangan)**"])
        for g in gaps[:3]:
            actions = "; ".join(g.get("recommended_joint_actions", [])[:2])
            lines.append(
                f"- **Kec. {g['kecamatan_name']} (Skor Gap {g['gap_priority_score']})**: {actions}."
            )
        lines.extend(["", "**3. Tindak Lanjut Verval DTSEN (Desil 1-5) & Konflik Data**"])
        if conflicts:
            lines.append(
                f"- Terdeteksi **{len(conflicts)} konflik lintas-OPD terbuka** (termasuk penerima bansos aktif di Dinsos yang tercatat Meninggal/Pindah di Disdukcapil serta dugaan penerima ganda). Seluruh NIK disensor otomatis sesuai UU PDP."
            )
            lines.append(
                "- Rekomendasi: Instruksikan Data Steward Diskominfo bersama Dinsos dan Disdukcapil menuntaskan sinkronisasi status sebelum pencairan tahap berikutnya."
            )
        else:
            lines.append(
                "- Belum ada lonjakan konflik DTSEN; tetap aktifkan validasi silang otomatis Dinsos <-> Disdukcapil melalui SATUKOTA MCP."
            )

        return {
            "generated_by": "Ringkasan Terstruktur Lokal (Hubungkan Colab Pro A100/L4 untuk narasi LLM Gemma/Qwen)",
            "briefing_markdown": "\n".join(lines),
            "latency_ms": round((time.perf_counter() - t0) * 1000, 1),
        }


ai_client = HybridAIClient()

