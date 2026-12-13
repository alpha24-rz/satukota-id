import { useEffect, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  Download,
  Eye,
  Upload,
} from 'lucide-react';
import { api } from '../api';
import type {
  AuthUser,
  CommitIngestionResponse,
  IngestionJobItem,
  IngestionPreviewResponse,
  VervalAgencyCode,
} from '../types';
import type { TabKey } from './Sidebar';

interface OpdConnectorTabProps {
  currentUser: AuthUser;
  preselectedAgency?: string;
  autoLoadNonce?: number;
  onSyncComplete: () => void;
  onJump: (tab: TabKey, vervalAgency?: VervalAgencyCode) => void;
}

const SAMPLE_PRESETS = [
  {
    code: 'DISDUKCAPIL',
    title: 'Disdukcapil (Data Rujukan SIAK)',
    tag: '50 baris',
    file: 'disdukcapil_siak_makassar.csv',
    desc: '50 catatan penduduk 15 kecamatan termasuk 7 meninggal (Akta Kematian) dan 6 pindah keluar (SKPWNI) sebagai rujukan NIK.',
  },
  {
    code: 'DINSOS',
    title: 'Dinas Sosial (Verval DTSEN Desil 1-5)',
    tag: '55 baris',
    file: 'dinsos_dtsen_makassar.csv',
    desc: '55 penerima bansos (15 kecamatan) dengan variasi ejaan nama dan wilayah. Memicu 10 konflik Tidak cocok SIAK dan 4 pasang ganda.',
  },
  {
    code: 'DINKES',
    title: 'Dinas Kesehatan (DBD, Diare & Stunting)',
    tag: '45 baris',
    file: 'dinkes_surveilans_stunting_makassar.csv',
    desc: '45 laporan Puskesmas Kota Makassar dengan kolom non-standar serta typo wilayah (Manggalaa, Panakukang, Talo).',
  },
  {
    code: 'PU',
    title: 'Dinas PU (Drainase & Titik Genangan)',
    tag: '40 baris',
    file: 'pu_drainase_banjir_makassar.csv',
    desc: '40 ruas drainase primer dan sekunder Kota Makassar lengkap dengan panjang kerusakan, koordinat, dan status saluran.',
  },
  {
    code: 'DLH',
    title: 'DLH (TPS & Persampahan)',
    tag: '35 baris',
    file: 'dlh_tps_persampahan_makassar.csv',
    desc: '35 titik TPS dan zona TPA Tamangapa lengkap dengan rasio kapasitas harian dan status pengangkutan.',
  },
];

export function OpdConnectorTab({
  currentUser,
  preselectedAgency,
  autoLoadNonce,
  onSyncComplete,
  onJump,
}: OpdConnectorTabProps) {
  const allowedUploads = currentUser.permissions.allowed_upload_agencies;
  const visiblePresets = SAMPLE_PRESETS.filter((p) => allowedUploads.includes(p.code));
  const initialAgency =
    (preselectedAgency && allowedUploads.includes(preselectedAgency) && preselectedAgency) ||
    currentUser.agency_code ||
    allowedUploads[0] ||
    'DISDUKCAPIL';

  const [agencyCode, setAgencyCode] = useState<string>(initialAgency);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [preview, setPreview] = useState<IngestionPreviewResponse | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [showRawTable, setShowRawTable] = useState(false);
  const [commitResult, setCommitResult] = useState<CommitIngestionResponse | null>(null);
  const [jobs, setJobs] = useState<IngestionJobItem[]>([]);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadJobs = () => {
    api
      .getJobs()
      .then((res) => {
        setJobs(res);
        setJobsError(null);
      })
      .catch(() => {
        setJobsError('Gagal memuat riwayat sinkronisasi terakhir.');
      });
  };

  useEffect(() => {
    loadJobs();
  }, [currentUser.username]);

  useEffect(() => {
    if (preselectedAgency && allowedUploads.includes(preselectedAgency) && autoLoadNonce) {
      handleLoadSample(preselectedAgency);
    } else if (preselectedAgency && allowedUploads.includes(preselectedAgency)) {
      setAgencyCode(preselectedAgency);
    } else if (!allowedUploads.includes(agencyCode)) {
      setAgencyCode(allowedUploads[0] || 'DISDUKCAPIL');
    }
  }, [preselectedAgency, autoLoadNonce, currentUser.username]);

  const handleDownloadSample = async (code: string, filename: string) => {
    setError(null);
    try {
      await api.downloadSample(code, filename);
    } catch (err) {
      setError(
        err instanceof Error ? `Gagal mengunduh CSV: ${err.message}` : 'Gagal mengunduh CSV.'
      );
    }
  };

  const handleLoadSample = async (code: string) => {
    setAgencyCode(code);
    setError(null);
    setCommitResult(null);
    setLoadingPreview(true);
    try {
      const res = await api.previewSample(code);
      setPreview(res);
      const initialMap: Record<string, string> = {};
      res.suggested_mappings.forEach((m) => {
        initialMap[m.source_column] = m.target_field;
      });
      setMapping(initialMap);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Gagal membaca sampel dataset ${code}: ${err.message}`
          : `Gagal membaca sampel dataset ${code}.`
      );
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleFileUpload = async (file: File) => {
    setError(null);
    setCommitResult(null);
    setLoadingPreview(true);
    try {
      const res = await api.previewUpload(agencyCode, file);
      setPreview(res);
      const initialMap: Record<string, string> = {};
      res.suggested_mappings.forEach((m) => {
        initialMap[m.source_column] = m.target_field;
      });
      setMapping(initialMap);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Gagal memproses file unggahan: ${err.message}`
          : 'Gagal memproses file unggahan.'
      );
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleCommit = async () => {
    if (!preview) return;
    setCommitting(true);
    setError(null);
    try {
      const res = await api.commitIngestion({
        agency_code: preview.agency_code,
        filename: preview.filename,
        source_type: 'CSV_UPLOAD',
        mapping,
        rows: preview.all_rows,
      });
      setCommitResult(res);
      setPreview(null);
      loadJobs();
      onSyncComplete();
    } catch (err) {
      setError(
        err instanceof Error
          ? `Gagal menyinkronkan dataset ke Data Hub: ${err.message}`
          : 'Gagal menyinkronkan dataset ke Data Hub.'
      );
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      {currentUser.role === 'OPD_OPERATOR' && (
        <div className="rounded-lg bg-[#EFF6FF] border border-[#2563EB]/35 px-4 py-3 text-xs text-slate-800 flex flex-wrap items-center justify-between gap-2">
          <span>
            <strong>Mode Operator OPD:</strong> Anda masuk sebagai{' '}
            <strong>{currentUser.full_name}</strong>. Unggahan dan pemetaan data dibatasi khusus untuk instansi{' '}
            <strong>{currentUser.agency_name} ({currentUser.agency_code})</strong>.
          </span>
        </div>
      )}

      {/* 1. Pick Sample or Upload CSV */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-8 sk-panel p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900">1. Pilih Dataset Mentah OPD</h2>
            <span className="text-xs text-slate-600">
              1 klik langsung menjalankan AI Schema Mapping
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {visiblePresets.map((p, idx) => {
              const isActive = preview?.agency_code === p.code;
              const isFullRow = visiblePresets.length === 1 || (visiblePresets.length === 5 && idx === 0);
              return (
                <div
                  key={p.code}
                  className={`p-4 rounded-md border transition-colors flex flex-col justify-between gap-3 ${
                    isFullRow ? 'sm:col-span-2' : ''
                  } ${
                    isActive
                      ? 'border-[#2563EB] bg-[#EFF6FF]/60'
                      : 'border-[var(--sk-border)] bg-white hover:border-[#2563EB]/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handleLoadSample(p.code)}
                    disabled={loadingPreview}
                    className="text-left w-full"
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="text-xs font-bold text-slate-900">{p.title}</span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
                        {p.tag}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{p.desc}</p>
                  </button>

                  <div className="pt-2.5 border-t border-[var(--sk-border-subtle)] flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => handleLoadSample(p.code)}
                      disabled={loadingPreview}
                      className="min-h-[36px] px-2.5 py-1 rounded-md bg-[#EFF6FF] hover:bg-blue-100 text-[#1E40AF] text-xs font-semibold"
                    >
                      Muat &amp; Petakan AI
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadSample(p.code, p.file)}
                      className="min-h-[36px] px-2 inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
                    >
                      <Download aria-hidden="true" className="w-3.5 h-3.5" />
                      <span>Unduh CSV</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-4 sk-panel p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Atau Unggah File Sendiri</h2>
            <div>
              <label
                htmlFor="opd-upload-agency"
                className="text-xs font-semibold text-slate-700 block mb-1.5"
              >
                Instansi Pengirim
              </label>
              <select
                id="opd-upload-agency"
                value={agencyCode}
                disabled={allowedUploads.length <= 1}
                onChange={(e) => setAgencyCode(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-md border border-[var(--sk-border)] text-xs font-semibold bg-[var(--sk-surface-muted)] text-slate-900 disabled:opacity-80"
              >
                {visiblePresets.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.title.split('(')[0].trim()} ({p.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-2.5">
            <label
              htmlFor="opd-file-upload"
              className="border-2 border-dashed border-[var(--sk-border)] hover:border-[#2563EB] rounded-md p-5 text-center transition-colors bg-[var(--sk-surface-muted)] block"
            >
              <Upload aria-hidden="true" className="w-6 h-6 text-[#2563EB] mx-auto mb-1.5" />
              <div className="text-xs font-semibold text-slate-900">
                {loadingPreview ? 'AI sedang membaca skema...' : 'Pilih file .CSV atau .JSON'}
              </div>
              <div className="text-xs text-slate-600 mt-1">
                Dataset mentah juga tersimpan di folder <code>/datasets</code>
              </div>
              <input
                id="opd-file-upload"
                type="file"
                accept=".csv,.json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                  e.target.value = '';
                }}
              />
            </label>

            <p className="text-xs text-slate-600 px-1 leading-relaxed">
              Mendukung delimiter koma (<code>,</code>) maupun titik koma (<code>;</code>) dan label kolom bebas. File uji format beda tersedia di <code>/datasets/uji_coba</code>.
            </p>
          </div>
        </section>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-md bg-[#FFE4E6] border border-rose-300 text-xs text-[#9F1239] flex items-center gap-2"
        >
          <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 2. Sync Success Summary */}
      {commitResult && (
        <section
          aria-label="Ringkasan hasil sinkronisasi"
          className="rounded-lg bg-[#ECFDF5] border border-emerald-300 p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 aria-hidden="true" className="w-5 h-5 text-[#047857] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-[#065F46]">
                  {commitResult.agency_code} Berhasil Disinkronkan ({commitResult.mapped_row_count} baris, {commitResult.latency_ms} ms)
                </h2>
                <p className="text-xs text-[#065F46] mt-0.5">
                  {commitResult.normalized_wilayah_count} typo wilayah dinormalisasi ke kode BPS Makassar;{' '}
                  {commitResult.conflicts_created} konflik baru terdeteksi.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onJump(
                    'verval',
                    commitResult.agency_code === 'DINSOS' ||
                      (commitResult.agency_code === 'DISDUKCAPIL' && commitResult.conflicts_created > 0)
                      ? 'ALL'
                      : commitResult.agency_code === 'DINKES'
                        ? 'WILAYAH'
                        : (commitResult.agency_code as VervalAgencyCode)
                  )
                }
                className="min-h-[42px] px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>
                  {commitResult.agency_code === 'DINSOS' ||
                  (commitResult.agency_code === 'DISDUKCAPIL' && commitResult.conflicts_created > 0)
                    ? `Lihat Verval Individu (${commitResult.conflicts_created} Konflik)`
                    : commitResult.agency_code === 'DINKES'
                      ? 'Lihat Korelasi Wilayah (15 Kecamatan)'
                      : `Lihat Data ${commitResult.agency_code}`}
                </span>
                <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onJump('map')}
                className="min-h-[42px] px-4 py-2 rounded-md bg-[#047857] hover:bg-[#065F46] text-white text-xs font-semibold"
              >
                Buka Peta Wilayah
              </button>
            </div>
          </div>

          {commitResult.normalized_examples.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {commitResult.normalized_examples.slice(0, 6).map((ex, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded bg-white border border-emerald-300"
                >
                  <span className="line-through text-[#B91C1C] font-mono">{ex.raw}</span>
                  <span aria-hidden="true" className="text-slate-600">ke</span>
                  <span className="font-semibold text-[#065F46]">{ex.standardized}</span>
                </span>
              ))}
            </div>
          )}

          {commitResult.conflicts_created > 0 && (
            <div className="bg-white rounded-md p-3.5 border border-rose-300 space-y-1.5">
              <div className="text-xs font-bold text-[#9F1239] flex items-center gap-1.5">
                <AlertTriangle aria-hidden="true" className="w-4 h-4" />
                <span>Konflik Lintas-OPD Otomatis Terdeteksi:</span>
              </div>
              {commitResult.conflict_summaries.slice(0, 3).map((c) => (
                <p key={c.conflict_code} className="text-xs text-slate-800">
                  <strong>[{c.severity}]</strong> {c.summary}
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. AI Schema Mapping Verification Table */}
      {preview && (
        <section className="sk-panel border-[#2563EB]/40 overflow-hidden">
          <div className="px-4 sm:px-5 py-4 bg-[#EFF6FF] border-b border-blue-200 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                2. Verifikasi AI Schema Mapping: {preview.agency_code} ({preview.row_count} baris)
              </h2>
              <p className="text-xs text-slate-700 mt-0.5">
                Engine: {preview.ai_engine} ({preview.latency_ms} ms). Operator dapat menyesuaikan pemetaan kolom sebelum sinkronisasi.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-expanded={showRawTable}
                onClick={() => setShowRawTable((v) => !v)}
                className="min-h-[42px] px-3.5 py-2 rounded-md bg-white border border-[var(--sk-border)] text-xs font-semibold text-slate-800 hover:bg-slate-100 inline-flex items-center gap-1.5"
              >
                <Eye aria-hidden="true" className="w-3.5 h-3.5" />
                <span>{showRawTable ? 'Tutup CSV Mentah' : 'Lihat CSV Mentah'}</span>
              </button>
              <button
                type="button"
                onClick={handleCommit}
                disabled={committing}
                className="min-h-[42px] px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Database aria-hidden="true" className="w-3.5 h-3.5" />
                <span>{committing ? 'Menyinkronkan...' : 'Konfirmasi & Sinkronkan'}</span>
              </button>
            </div>
          </div>

          {showRawTable && (
            <div className="p-4 bg-slate-950 text-slate-100 border-b border-slate-800 overflow-x-auto">
              <table className="w-full text-xs font-mono">
                <thead>
                  <tr className="border-b border-slate-700 text-[#93C5FD]">
                    {preview.headers.map((h) => (
                      <th key={h} scope="col" className="text-left py-2 px-2.5 whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.preview_rows.slice(0, 4).map((row, idx) => (
                    <tr key={idx} className="border-b border-slate-800 text-slate-200">
                      {preview.headers.map((h) => (
                        <td key={h} className="py-2 px-2.5 whitespace-nowrap max-w-[200px] truncate">
                          {row[h]}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[var(--sk-surface-muted)] border-b border-[var(--sk-border)] text-slate-700 font-semibold">
                  <th scope="col" className="py-3 px-4">Kolom Asli OPD</th>
                  <th scope="col" className="py-3 px-4">Contoh Isi</th>
                  <th scope="col" className="py-3 px-4">Standar Satu Data Makassar</th>
                  <th scope="col" className="py-3 px-4">Keyakinan AI</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sk-border-subtle)]">
                {preview.suggested_mappings.map((m) => {
                  const pct = Math.round(m.confidence * 100);
                  const samples = preview.preview_rows
                    .slice(0, 2)
                    .map((r) => r[m.source_column])
                    .filter(Boolean);
                  return (
                    <tr key={m.source_column} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">
                        {m.source_column}
                      </td>
                      <td className="py-3 px-4 text-slate-700 max-w-[240px] truncate">
                        {samples.join(', ')}
                      </td>
                      <td className="py-3 px-4">
                        <select
                          aria-label={`Pemetaan standar untuk kolom ${m.source_column}`}
                          value={mapping[m.source_column] || m.target_field}
                          onChange={(e) =>
                            setMapping((prev) => ({ ...prev, [m.source_column]: e.target.value }))
                          }
                          className="min-h-[38px] px-2.5 py-1.5 rounded-md border border-[var(--sk-border)] bg-white font-medium text-slate-900 text-xs w-full max-w-[260px]"
                        >
                          {preview.canonical_fields.map((cf) => (
                            <option key={cf.field} value={cf.field}>
                              {cf.label} ({cf.field})
                            </option>
                          ))}
                          <option value="IGNORE">Abaikan Kolom</option>
                        </select>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`font-mono sk-tabular font-bold px-2 py-0.5 rounded text-xs ${pct >= 75
                            ? 'bg-[#ECFDF5] text-[#065F46]'
                            : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                        >
                          {pct}%
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* 4. Recent Sync History */}
      <section className="sk-panel overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--sk-border-subtle)] flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Riwayat Sinkronisasi Terakhir</h2>
          <span className="sk-tabular text-xs text-slate-600">{jobs.length} proses</span>
        </div>

        {jobsError ? (
          <div role="alert" className="p-4 text-xs text-[#9F1239] bg-[#FFF1F2]">
            {jobsError}
          </div>
        ) : jobs.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-600">
            Belum ada riwayat sinkronisasi. Pilih salah satu dataset OPD di atas atau unggah file CSV/JSON Anda untuk memulai.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-[var(--sk-surface-muted)] border-b border-[var(--sk-border)] text-slate-700 font-semibold">
                  <th scope="col" className="py-2.5 px-4">OPD</th>
                  <th scope="col" className="py-2.5 px-4">File</th>
                  <th scope="col" className="py-2.5 px-4">Baris</th>
                  <th scope="col" className="py-2.5 px-4">Typo Dirapikan</th>
                  <th scope="col" className="py-2.5 px-4">Konflik</th>
                  <th scope="col" className="py-2.5 px-4">Engine</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--sk-border-subtle)]">
                {jobs.slice(0, 8).map((j) => (
                  <tr key={j.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-bold text-[#1D4ED8]">{j.agency_code}</td>
                    <td className="py-2.5 px-4 text-slate-700 font-mono text-[11px]">{j.filename}</td>
                    <td className="py-2.5 px-4 sk-tabular font-semibold text-slate-900">
                      {j.mapped_row_count}
                    </td>
                    <td className="py-2.5 px-4 sk-tabular text-[#047857] font-semibold">
                      {j.normalized_wilayah_count}
                    </td>
                    <td className="py-2.5 px-4 sk-tabular font-semibold text-[#B91C1C]">
                      {j.conflicts_created}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700">{j.ai_engine_used}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
