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
    tag: 'CSV SIAK',
    file: 'disdukcapil_siak_makassar.csv',
    desc: 'Dataset kependudukan rujukan NIK lintas 15 kecamatan mencakup status aktif, Akta Kematian, dan perpindahan SKPWNI.',
  },
  {
    code: 'DINSOS',
    title: 'Dinas Sosial (Verval DTSEN Desil 1-5)',
    tag: 'CSV DTSEN',
    file: 'dinsos_dtsen_makassar.csv',
    desc: 'Daftar penerima bantuan sosial lintas 15 kecamatan dengan variasi format kolom, ejaan nama, dan wilayah untuk uji pemadanan AI.',
  },
  {
    code: 'DINKES',
    title: 'Dinas Kesehatan (DBD, Diare & Stunting)',
    tag: 'CSV Faskes',
    file: 'dinkes_surveilans_stunting_makassar.csv',
    desc: 'Laporan surveilans Puskesmas Kota Makassar dengan nama kolom non-standar serta variasi penulisan nama kecamatan.',
  },
  {
    code: 'PU',
    title: 'Dinas PU (Drainase & Titik Genangan)',
    tag: 'CSV Aset PU',
    file: 'pu_drainase_banjir_makassar.csv',
    desc: 'Inventaris ruas drainase primer dan sekunder Kota Makassar mencakup panjang kerusakan, koordinat, dan status saluran.',
  },
  {
    code: 'DLH',
    title: 'DLH (TPS & Persampahan)',
    tag: 'CSV TPS',
    file: 'dlh_tps_persampahan_makassar.csv',
    desc: 'Pemantauan titik TPS dan zona TPA Tamangapa lengkap dengan rasio beban harian dan status pengangkutan.',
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
    <div className="space-y-4">
      <section className="space-y-0.5">
        <h1 className="text-[22px] font-semibold tracking-tight text-zinc-950">
          Sambungkan Data OPD
        </h1>
        <p className="text-xs text-zinc-600">
          Unggah file CSV atau JSON mentah dari sistem OPD untuk dipetakan otomatis ke standar Satu Data Makassar.
        </p>
      </section>

      {currentUser.role === 'OPD_OPERATOR' && (
        <div className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] px-4 py-3 text-xs text-zinc-800">
          <strong>Mode Operator OPD:</strong> Unggahan dan pemetaan dibatasi khusus untuk instansi{' '}
          <strong>
            {currentUser.agency_name} ({currentUser.agency_code})
          </strong>
          .
        </div>
      )}

      {/* 1. Upload Custom CSV + Sample Presets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <section aria-label="Unggah file CSV atau JSON OPD" className="lg:col-span-4 sk-tray flex flex-col">
          <div className="px-3 pt-1 pb-2">
            <h2 className="sk-mono-label">UNGGAH FILE CSV / JSON</h2>
          </div>

          <div className="sk-tray-inner p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div>
                <label
                  htmlFor="opd-upload-agency"
                  className="text-xs font-medium text-zinc-700 block mb-1.5"
                >
                  Instansi Pengirim
                </label>
                <select
                  id="opd-upload-agency"
                  value={agencyCode}
                  disabled={allowedUploads.length <= 1}
                  onChange={(e) => setAgencyCode(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-zinc-200 text-xs font-medium bg-white text-zinc-900 disabled:opacity-75"
                >
                  {visiblePresets.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.title.split('(')[0].trim()} ({p.code})
                    </option>
                  ))}
                </select>
              </div>

              <label
                htmlFor="opd-file-upload"
                className="border border-dashed border-zinc-300 hover:border-[#0EA5E9] hover:bg-[#F0F9FF]/50 rounded-xl p-6 text-center transition-colors bg-[#FAFAFB] block"
              >
                <Upload aria-hidden="true" className="w-5 h-5 text-[#0369A1] mx-auto mb-2" />
                <div className="text-xs font-medium text-zinc-900">
                  {loadingPreview ? 'AI sedang membaca skema...' : 'Pilih file .CSV atau .JSON'}
                </div>
                <div className="text-[11px] text-zinc-600 mt-1">
                  Mendukung delimiter koma (<code>,</code>) atau titik koma (<code>;</code>)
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
            </div>

            <p className="text-[11px] text-zinc-600 leading-relaxed">
              File uji format kolom berbeda tersedia di{' '}
              <code className="font-mono text-zinc-800">/datasets/uji_coba</code>.
            </p>
          </div>
        </section>

        <section aria-label="Pilih dataset sampel OPD" className="lg:col-span-8 sk-tray flex flex-col">
          <div className="px-3 pt-1 pb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="sk-mono-label">DATASET SAMPEL SIMULASI OPD</h2>
            <span className="text-[11px] text-zinc-600">
              1 klik menjalankan pratinjau AI Schema Mapping
            </span>
          </div>

          <div className="sk-tray-inner p-4 flex-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {visiblePresets.map((p, idx) => {
                const isActive = preview?.agency_code === p.code;
                const isFullRow =
                  visiblePresets.length === 1 || (visiblePresets.length === 5 && idx === 0);
                return (
                  <div
                    key={p.code}
                    className={`p-3.5 rounded-xl border transition-colors flex flex-col justify-between gap-3 ${
                      isFullRow ? 'sm:col-span-2' : ''
                    } ${
                      isActive
                        ? 'border-[#0EA5E9] bg-[#F0F9FF]/50'
                        : 'border-zinc-200/80 bg-[#FAFAFB] hover:border-zinc-300 hover:bg-white'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleLoadSample(p.code)}
                      disabled={loadingPreview}
                      className="text-left w-full"
                    >
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <span className="text-xs font-semibold text-zinc-950">{p.title}</span>
                        <span className="font-mono text-[10px] font-medium px-2 py-0.5 rounded-md bg-white border border-zinc-200 text-zinc-600 shrink-0">
                          {p.tag}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-600 leading-relaxed">{p.desc}</p>
                    </button>

                    <div className="pt-2.5 border-t border-zinc-200/70 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleLoadSample(p.code)}
                        disabled={loadingPreview}
                        className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium"
                      >
                        Muat &amp; Petakan AI
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadSample(p.code, p.file)}
                        className="h-8 px-2 inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-950"
                      >
                        <Download aria-hidden="true" className="w-3.5 h-3.5" />
                        <span>Unduh CSV</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3.5 rounded-xl bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239] flex items-center gap-2"
        >
          <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* 2. Sync Success Summary */}
      {commitResult && (
        <section
          aria-label="Ringkasan hasil sinkronisasi"
          className="rounded-xl bg-[#ECFDF5] border border-emerald-200 p-4 space-y-3"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 aria-hidden="true" className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-xs font-semibold text-[#065F46]">
                  {commitResult.agency_code} berhasil disinkronkan ({commitResult.mapped_row_count} baris, {commitResult.latency_ms} ms)
                </h2>
                <p className="text-xs text-[#065F46] mt-0.5">
                  {commitResult.normalized_wilayah_count} variasi wilayah dinormalisasi ke kode BPS;{' '}
                  {commitResult.conflicts_created} konflik terdeteksi.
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
                className="h-8 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1.5"
              >
                <span>Lihat Hasil Verval</span>
                <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onJump('map')}
                className="h-8 px-3.5 rounded-lg bg-white border border-emerald-300 text-[#065F46] hover:bg-emerald-100/70 text-xs font-medium"
              >
                Buka Peta
              </button>
            </div>
          </div>

          {commitResult.normalized_examples.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {commitResult.normalized_examples.slice(0, 6).map((ex, i) => (
                <span
                  key={i}
                  className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-0.5 rounded-md bg-white border border-emerald-200"
                >
                  <span className="line-through text-[#9F1239] font-mono">{ex.raw}</span>
                  <span aria-hidden="true" className="text-zinc-500">ke</span>
                  <span className="font-medium text-[#065F46]">{ex.standardized}</span>
                </span>
              ))}
            </div>
          )}

          {commitResult.conflicts_created > 0 && (
            <div className="bg-white rounded-lg p-3 border border-rose-200 space-y-1">
              <div className="text-xs font-semibold text-[#9F1239] flex items-center gap-1.5">
                <AlertTriangle aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Konflik Lintas-OPD Otomatis Terdeteksi:</span>
              </div>
              {commitResult.conflict_summaries.slice(0, 3).map((c) => (
                <p key={c.conflict_code} className="text-xs text-zinc-700">
                  <strong>[{c.severity}]</strong> {c.summary}
                </p>
              ))}
            </div>
          )}
        </section>
      )}

      {/* 3. AI Schema Mapping Verification Table */}
      {preview && (
        <section aria-label="Verifikasi pemetaan skema AI" className="sk-tray">
          <div className="px-3 pt-1.5 pb-2.5 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="sk-mono-label text-zinc-900">
                AI SCHEMA MAPPING: {preview.agency_code} ({preview.row_count} BARIS)
              </h2>
              <p className="text-[11px] text-zinc-600 mt-0.5">
                Engine: {preview.ai_engine} ({preview.latency_ms} ms). Sesuaikan kolom sebelum sinkronisasi.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-expanded={showRawTable}
                onClick={() => setShowRawTable((v) => !v)}
                className="h-8 px-3 rounded-lg bg-white border border-zinc-200 text-xs font-medium text-zinc-800 hover:bg-zinc-50 inline-flex items-center gap-1.5"
              >
                <Eye aria-hidden="true" className="w-3.5 h-3.5" />
                <span>{showRawTable ? 'Tutup CSV Mentah' : 'Lihat CSV Mentah'}</span>
              </button>
              <button
                type="button"
                onClick={handleCommit}
                disabled={committing}
                className="h-8 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Database aria-hidden="true" className="w-3.5 h-3.5" />
                <span>{committing ? 'Menyinkronkan...' : 'Konfirmasi & Sinkronkan'}</span>
              </button>
            </div>
          </div>

          <div className="sk-tray-inner overflow-hidden">
            {showRawTable && (
              <div className="p-4 bg-zinc-950 text-zinc-100 border-b border-zinc-800 overflow-x-auto">
                <table className="w-full text-xs font-mono">
                  <thead>
                    <tr className="border-b border-zinc-800 text-[#7DD3FC]">
                      {preview.headers.map((h) => (
                        <th key={h} scope="col" className="text-left py-2 px-2.5 whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.preview_rows.slice(0, 4).map((row, idx) => (
                      <tr key={idx} className="border-b border-zinc-900 text-zinc-200">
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
                  <tr className="bg-[#FAFAFB] border-b border-zinc-200/80 font-mono text-[11px] uppercase tracking-wide text-zinc-600">
                    <th scope="col" className="py-3 px-4 font-medium">Kolom Asli OPD</th>
                    <th scope="col" className="py-3 px-4 font-medium">Contoh Isi</th>
                    <th scope="col" className="py-3 px-4 font-medium">Standar Satu Data</th>
                    <th scope="col" className="py-3 px-4 font-medium">Keyakinan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 bg-white">
                  {preview.suggested_mappings.map((m) => {
                    const pct = Math.round(m.confidence * 100);
                    const samples = preview.preview_rows
                      .slice(0, 2)
                      .map((r) => r[m.source_column])
                      .filter(Boolean);
                    return (
                      <tr key={m.source_column} className="hover:bg-zinc-50/80">
                        <td className="py-3 px-4 font-mono font-medium text-zinc-950">
                          {m.source_column}
                        </td>
                        <td className="py-3 px-4 text-zinc-600 max-w-[240px] truncate">
                          {samples.join(', ')}
                        </td>
                        <td className="py-3 px-4">
                          <select
                            aria-label={`Pemetaan standar untuk kolom ${m.source_column}`}
                            value={mapping[m.source_column] || m.target_field}
                            onChange={(e) =>
                              setMapping((prev) => ({ ...prev, [m.source_column]: e.target.value }))
                            }
                            className="h-8 px-2.5 rounded-lg border border-zinc-200 bg-white text-zinc-900 text-xs w-full max-w-[260px]"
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
                            className={`font-mono sk-tabular font-medium px-2 py-0.5 rounded-full text-[11px] ${
                              pct >= 75
                                ? 'bg-[#ECFDF5] text-[#065F46]'
                                : 'bg-[#FFFBEB] text-[#92400E]'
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
          </div>
        </section>
      )}

      {/* 4. Recent Sync History */}
      <section aria-label="Riwayat sinkronisasi terakhir" className="sk-tray">
        <div className="px-3 pt-1 pb-2 flex items-center justify-between gap-2">
          <h2 className="sk-mono-label">RIWAYAT SINKRONISASI TERAKHIR</h2>
          <span className="font-mono sk-tabular text-[11px] text-zinc-600">
            {jobs.length} proses
          </span>
        </div>

        <div className="sk-tray-inner overflow-hidden">
          {jobsError ? (
            <div role="alert" className="p-4 text-xs text-[#9F1239] bg-[#FFF1F2]">
              {jobsError}
            </div>
          ) : jobs.length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-600">
              Belum ada riwayat sinkronisasi. Unggah file CSV/JSON atau pilih salah satu dataset sampel di atas.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[#FAFAFB] border-b border-zinc-200/80 font-mono text-[11px] uppercase tracking-wide text-zinc-600">
                    <th scope="col" className="py-3 px-4 font-medium">OPD</th>
                    <th scope="col" className="py-3 px-4 font-medium">File</th>
                    <th scope="col" className="py-3 px-4 font-medium">Baris</th>
                    <th scope="col" className="py-3 px-4 font-medium">Typo Wilayah</th>
                    <th scope="col" className="py-3 px-4 font-medium">Konflik</th>
                    <th scope="col" className="py-3 px-4 font-medium">Engine</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 bg-white">
                  {jobs.slice(0, 8).map((j) => (
                    <tr key={j.id} className="hover:bg-zinc-50/80">
                      <td className="py-3 px-4 font-medium text-zinc-950">{j.agency_code}</td>
                      <td className="py-3 px-4 text-zinc-600 font-mono text-[11px]">{j.filename}</td>
                      <td className="py-3 px-4 font-mono sk-tabular font-medium text-zinc-950">
                        {j.mapped_row_count}
                      </td>
                      <td className="py-3 px-4 font-mono sk-tabular text-[#065F46] font-medium">
                        {j.normalized_wilayah_count}
                      </td>
                      <td className="py-3 px-4 font-mono sk-tabular font-medium text-[#9F1239]">
                        {j.conflicts_created}
                      </td>
                      <td className="py-3 px-4 text-zinc-600">{j.ai_engine_used}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
