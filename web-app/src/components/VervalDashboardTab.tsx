import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Database,
  Eye,
  EyeOff,
  Filter,
  MapPin,
  RefreshCw,
  Search,
  Send,
  Shield,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type {
  AuthUser,
  VervalAgencyCode,
  VervalConflictDetail,
  VervalRecordRow,
  VervalResponse,
} from '../types';
import type { TabKey } from './Sidebar';

interface VervalDashboardTabProps {
  currentUser: AuthUser;
  selectedAgency: VervalAgencyCode;
  onSelectAgency: (agency: VervalAgencyCode) => void;
  refreshKey: number;
  onJumpToConnect: (agencyCode: string) => void;
  onJumpTab: (tab: TabKey) => void;
  onMutated: () => void;
}

const COMBINED_DROPDOWN_OPTIONS: { value: VervalAgencyCode; label: string }[] = [
  { value: 'ALL', label: 'Verval Individu: Dinsos vs Disdukcapil (Kunci NIK)' },
  { value: 'WILAYAH', label: 'Korelasi Wilayah: PU, DLH, Dinkes & Dinsos (15 Kecamatan)' },
];

const AGENCY_DROPDOWN_OPTIONS: { value: VervalAgencyCode; label: string }[] = [
  { value: 'DINSOS', label: 'Dinas Sosial: DTSEN Desil 1-5' },
  { value: 'DISDUKCAPIL', label: 'Disdukcapil: Kependudukan (SIAK)' },
  { value: 'DINKES', label: 'Dinas Kesehatan: Stunting & DBD' },
  { value: 'PU', label: 'Dinas PU: Drainase & Banjir' },
  { value: 'DLH', label: 'DLH: TPS & Persampahan' },
];

const AGENCY_SHORT_LABEL: Record<VervalAgencyCode, string> = {
  ALL: 'Verval Individu',
  WILAYAH: 'Korelasi Wilayah',
  DISDUKCAPIL: 'Disdukcapil',
  DINSOS: 'Dinsos',
  DINKES: 'Dinkes',
  PU: 'Dinas PU',
  DLH: 'DLH',
};

function formatHumanLabel(raw?: string | null): string {
  const val = (raw || '').trim();
  if (!val) return '-';
  const map: Record<string, string> = {
    AKTIF: 'Aktif',
    MENINGGAL: 'Meninggal',
    'PINDAH KELUAR': 'Pindah keluar',
    'BELUM DITEMUKAN': 'Belum ditemukan',
    'BELUM TERSAMBUNG': 'Belum tersambung',
    BELUM: 'Belum ada data',
    KRITIS: 'Kritis',
    BERAT: 'Berat',
    TINGGI: 'Tinggi',
    SEDANG: 'Sedang',
    RINGAN: 'Ringan',
    RENDAH: 'Rendah',
    NORMAL: 'Normal',
  };
  return map[val.toUpperCase()] ?? val;
}

function renderCapilStatusText(raw?: string | null) {
  const upper = (raw || '').toUpperCase();
  const label = formatHumanLabel(raw);
  if (!upper || upper.includes('BELUM')) {
    return <span className="text-xs text-slate-600">{label}</span>;
  }
  if (upper.includes('MENINGGAL')) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9F1239]">
        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#B91C1C] shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (upper.includes('PINDAH')) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#92400E]">
        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#C2410C] shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800">
      <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#047857] shrink-0" />
      <span>{label}</span>
    </span>
  );
}

function renderSeverityText(raw?: string | null) {
  const upper = (raw || '').toUpperCase();
  const label = formatHumanLabel(raw);
  if (upper === 'KRITIS' || upper === 'BERAT') {
    return (
      <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FFE4E6] text-[#9F1239]">
        {label}
      </span>
    );
  }
  if (upper === 'TINGGI') {
    return (
      <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FEF3C7] text-[#92400E]">
        {label}
      </span>
    );
  }
  return <span className="text-xs font-medium text-slate-700">{label}</span>;
}

const RISK_LEVEL_BADGE: Record<string, string> = {
  KRITIS: 'bg-[#FFE4E6] text-[#9F1239]',
  TINGGI: 'bg-[#FEF3C7] text-[#92400E]',
  SEDANG: 'bg-slate-100 text-slate-800',
  RENDAH: 'bg-[#ECFDF5] text-[#065F46]',
};

const KPI_TONE_CLASS: Record<string, string> = {
  blue: 'text-[#1D4ED8]',
  emerald: 'text-[#047857]',
  rose: 'text-[#B91C1C]',
  amber: 'text-[#B45309]',
};

export function VervalDashboardTab({
  currentUser,
  selectedAgency,
  onSelectAgency,
  refreshKey,
  onJumpToConnect,
  onJumpTab,
  onMutated,
}: VervalDashboardTabProps) {
  const allowedViews = currentUser.permissions.allowed_verval_views;
  const allowedUploads = currentUser.permissions.allowed_upload_agencies;
  const canRevealPii = currentUser.permissions.can_reveal_pii;
  const effectiveAgency: VervalAgencyCode = allowedViews.includes(selectedAgency)
    ? selectedAgency
    : currentUser.permissions.default_verval_view;

  const [data, setData] = useState<VervalResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [revealPii, setRevealPii] = useState(false);
  const [bucketFilter, setBucketFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedRowId, setExpandedRowId] = useState<number | null>(null);
  const [busyConflictId, setBusyConflictId] = useState<number | null>(null);
  const [stewardNote, setStewardNote] = useState('');

  useEffect(() => {
    if (!canRevealPii && revealPii) {
      setRevealPii(false);
    }
  }, [canRevealPii, revealPii]);

  const loadRecords = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getVervalRecords(effectiveAgency, canRevealPii && revealPii);
      setData(res);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? `Gagal memuat data verifikasi instansi (${err.message}).`
          : 'Gagal memuat data verifikasi instansi dari server.'
      );
    } finally {
      setLoading(false);
    }
  }, [effectiveAgency, canRevealPii, revealPii]);

  const canUpload = (code: string) => allowedUploads.includes(code);
  const canResolveThisConflict = (conflict: VervalConflictDetail) =>
    currentUser.role === 'WALIDATA' ||
    conflict.agency_a_code === currentUser.agency_code ||
    conflict.agency_b_code === currentUser.agency_code;
  const allowedCombinedOptions = COMBINED_DROPDOWN_OPTIONS.filter((opt) =>
    allowedViews.includes(opt.value)
  );
  const allowedAgencyOptions = AGENCY_DROPDOWN_OPTIONS.filter((opt) =>
    allowedViews.includes(opt.value)
  );

  useEffect(() => {
    loadRecords();
  }, [loadRecords, refreshKey]);

  useEffect(() => {
    setBucketFilter('ALL');
    setSearchQuery('');
    setExpandedRowId(null);
    setActionError(null);
  }, [effectiveAgency]);

  const handleResolveConflict = async (
    conflict: VervalConflictDetail,
    resolutionStatus: 'VERIFIED_SYNCED' | 'SENT_TO_OPD' | 'DISMISSED'
  ) => {
    setBusyConflictId(conflict.id);
    setActionError(null);
    try {
      const defaultNote =
        resolutionStatus === 'VERIFIED_SYNCED'
          ? conflict.conflict_type === 'STATUS_MISMATCH'
            ? 'Diverifikasi Walidata bersama Disdukcapil: status bansos DTSEN dinonaktifkan.'
            : conflict.conflict_type === 'ENTITY_DUPLICATE'
              ? 'Diverifikasi Walidata: data ganda DTSEN digabungkan.'
              : 'Anomali data lintas-OPD telah diselaraskan.'
          : resolutionStatus === 'SENT_TO_OPD'
            ? 'Dikirim ke Operator OPD terkait untuk verifikasi lapangan.'
            : 'Ditandai bukan konflik oleh Walidata.';

      await api.resolveConflict(conflict.id, {
        resolution_status: resolutionStatus,
        steward_note: stewardNote.trim() || defaultNote,
      });
      setStewardNote('');
      setExpandedRowId(null);
      await loadRecords();
      onMutated();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? `Gagal menyimpan tindak lanjut konflik (${err.message}).`
          : 'Gagal menyimpan tindak lanjut konflik.'
      );
    } finally {
      setBusyConflictId(null);
    }
  };

  const filteredRecords = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.records.filter((r) => {
      if (bucketFilter !== 'ALL' && r.filter_bucket !== bucketFilter) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        r.entity_id,
        r.entity_name,
        r.capil_name,
        r.kecamatan_name,
        r.kelurahan_name,
        r.indicator_name,
        r.dinsos_program,
        r.pu_summary,
        r.dlh_summary,
        r.dinkes_summary,
        r.dinsos_summary,
        r.risk_level,
        r.status_label,
        r.capil_status,
        r.verdict_label,
        r.notes,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [data, bucketFilter, searchQuery]);

  const bucketCounts = useMemo(() => {
    const counts = { ALL: 0, BERMASALAH: 0, PRIORITAS: 0, VALID: 0 };
    if (!data) return counts;
    counts.ALL = data.records.length;
    data.records.forEach((r) => {
      if (r.filter_bucket === 'BERMASALAH') counts.BERMASALAH += 1;
      else if (r.filter_bucket === 'PRIORITAS') counts.PRIORITAS += 1;
      else counts.VALID += 1;
    });
    return counts;
  }, [data]);

  const capilStatus = data?.agency_statuses.find((a) => a.code === 'DISDUKCAPIL');
  const dinsosStatus = data?.agency_statuses.find((a) => a.code === 'DINSOS');
  const dinkesStatus = data?.agency_statuses.find((a) => a.code === 'DINKES');
  const puStatus = data?.agency_statuses.find((a) => a.code === 'PU');
  const dlhStatus = data?.agency_statuses.find((a) => a.code === 'DLH');
  const pendingWilayahOpds = [puStatus, dlhStatus, dinkesStatus, dinsosStatus].filter(
    (ag): ag is NonNullable<typeof ag> => Boolean(ag && ag.sync_status === 'PENDING_SYNC')
  );
  const openOtherConflicts = (data?.other_conflicts || []).filter(
    (c) => c.resolution_status === 'OPEN'
  );

  // Determine the single focal KPI (elevating urgent findings over passive totals per R-14)
  const focalKpiIndex = useMemo(() => {
    if (!data || data.kpis.length === 0) return 0;
    const roseIdx = data.kpis.findIndex((k) => k.tone === 'rose');
    return roseIdx >= 0 ? roseIdx : 0;
  }, [data]);

  const renderVerdictBadge = (row: VervalRecordRow) => {
    switch (row.verdict) {
      case 'SALAH_SASARAN':
        return (
          <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FFE4E6] text-[#9F1239]">
            Tidak cocok SIAK
          </span>
        );
      case 'DUPLIKAT':
        return (
          <span className="inline-block px-2 py-0.5 rounded text-[11px] font-semibold bg-[#FEF3C7] text-[#92400E]">
            Terdaftar ganda
          </span>
        );
      case 'TERSINKRON':
        return <span className="text-xs font-semibold text-[#065F46]">Diperbarui</span>;
      case 'PERLU_CEK_DINSOS':
        return <span className="text-xs font-medium text-slate-800">Perlu cek Dinsos</span>;
      case 'MENUNGGU_DINSOS':
        return <span className="text-xs text-slate-600">Menunggu data Dinsos</span>;
      case 'MENUNGGU_CAPIL':
        return <span className="text-xs text-slate-600">Menunggu data Disdukcapil</span>;
      default:
        return <span className="text-xs font-medium text-[#065F46]">Sesuai</span>;
    }
  };

  const selectedAgencyShortTitle = data ? data.title.split(':')[0].trim() : '';

  return (
    <div className="space-y-5">
      {/* 1. Primary Control Bar: Agency Dropdown + UU PDP Switch + Quick OPD Bar */}
      <section aria-label="Pemilih instansi dan kontrol privasi" className="sk-panel p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
            <label
              htmlFor="agency-dropdown"
              className="text-xs font-bold text-slate-700 shrink-0"
            >
              Tampilkan Data:
            </label>
            <div className="relative flex-1 max-w-lg">
              <select
                id="agency-dropdown"
                value={effectiveAgency}
                onChange={(e) => onSelectAgency(e.target.value as VervalAgencyCode)}
                className="w-full min-h-[44px] appearance-none pl-3.5 pr-10 py-2 rounded-md border-2 border-[#2563EB]/35 bg-[#EFF6FF]/60 hover:border-[#2563EB] focus:border-[#1E3A8A] focus:bg-white text-sm font-bold text-slate-900 transition-colors"
              >
                {allowedCombinedOptions.length > 0 && (
                  <optgroup label="Gabungan Lintas-OPD">
                    {allowedCombinedOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                )}
                {allowedAgencyOptions.length > 0 && (
                  <optgroup label="Data Per Instansi (OPD)">
                    {allowedAgencyOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <ChevronDown
                aria-hidden="true"
                className="w-4 h-4 text-[#1E3A8A] pointer-events-none absolute right-3 top-1/2 -translate-y-1/2"
              />
            </div>
          </div>

          {/* UU PDP Masking Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {data?.is_pii_domain ? (
              canRevealPii ? (
                <button
                  type="button"
                  role="switch"
                  aria-checked={!revealPii}
                  onClick={() => setRevealPii((v) => !v)}
                  className={`min-h-[44px] inline-flex items-center gap-2 px-3.5 py-2 rounded-md text-xs font-semibold border transition-colors ${
                    !revealPii
                      ? 'bg-[#ECFDF5] border-emerald-400 text-[#065F46] hover:bg-emerald-100'
                      : 'bg-[#FEF3C7] border-amber-400 text-[#92400E] hover:bg-amber-200/70'
                  }`}
                >
                  {!revealPii ? (
                    <>
                      <Shield aria-hidden="true" className="w-4 h-4 text-[#047857]" />
                      <span>Sensor UU PDP: Aktif</span>
                      <Eye aria-hidden="true" className="w-3.5 h-3.5" />
                    </>
                  ) : (
                    <>
                      <EyeOff aria-hidden="true" className="w-4 h-4 text-[#92400E]" />
                      <span>Mode Verifikasi Walidata (NIK Terbuka)</span>
                    </>
                  )}
                </button>
              ) : (
                <span className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold bg-[#ECFDF5] text-[#065F46] border border-emerald-300">
                  <Shield aria-hidden="true" className="w-3.5 h-3.5 text-[#047857]" />
                  <span>Sensor UU PDP: Aktif (Terkunci bagi Operator OPD)</span>
                </span>
              )
            ) : (
              <span className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-200">
                <Shield aria-hidden="true" className="w-3.5 h-3.5 text-slate-600" />
                Data Agregat / Aset (Non-PII)
              </span>
            )}
          </div>
        </div>

        {/* Subtitle + Compact OPD Status Switcher */}
        {data && (
          <div className="pt-3 border-t border-[var(--sk-border-subtle)] flex flex-col md:flex-row md:items-center justify-between gap-3">
            <p className="text-xs text-slate-600 leading-relaxed">{data.subtitle}</p>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Status 5 OPD">
              {data.agency_statuses.map((ag) => {
                const isSelected = effectiveAgency === ag.code;
                const canOpen = allowedViews.includes(ag.code as VervalAgencyCode);
                const pending = ag.sync_status === 'PENDING_SYNC';
                const review = ag.sync_status === 'NEEDS_REVIEW';
                const badgeStyle = isSelected
                  ? 'bg-[#1E3A8A] text-[#FACC15] border-[#1E3A8A]'
                  : pending
                    ? 'bg-[#FFFBEB] text-[#92400E] border-amber-300'
                    : review
                      ? 'bg-[#FFF1F2] text-[#9F1239] border-rose-300'
                      : 'bg-slate-50 text-slate-800 border-[var(--sk-border)]';
                const dotColor = isSelected
                  ? 'bg-[#FACC15]'
                  : pending
                    ? 'bg-[#C2410C]'
                    : review
                      ? 'bg-[#B91C1C]'
                      : 'bg-[#047857]';

                if (!canOpen) {
                  return (
                    <span
                      key={ag.code}
                      title={`Status ${ag.short_name} (di luar wewenang akses langsung akun ini)`}
                      className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border opacity-80 ${badgeStyle}`}
                    >
                      <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                      <span>{ag.short_name}</span>
                      <span className="sk-tabular font-normal">
                        ({pending ? 'Silo' : ag.total_records})
                      </span>
                    </span>
                  );
                }

                return (
                  <button
                    key={ag.code}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => onSelectAgency(ag.code as VervalAgencyCode)}
                    className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-semibold border transition-colors hover:brightness-95 ${badgeStyle}`}
                  >
                    <span aria-hidden="true" className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                    <span>{ag.short_name}</span>
                    <span className="sk-tabular font-normal">
                      ({pending ? 'Silo' : ag.total_records})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Error State Banner */}
      {(error || actionError) && (
        <div
          role="alert"
          className="px-4 py-3 rounded-md bg-[#FFE4E6] border border-rose-300 text-xs text-[#9F1239] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span>{error || actionError}</span>
          </div>
          <button
            type="button"
            onClick={loadRecords}
            className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#B91C1C] hover:bg-rose-900 text-white font-semibold inline-flex items-center gap-1.5"
          >
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
            Muat Ulang
          </button>
        </div>
      )}

      {/* 2. Hierarchical Civic Ledger Metrics Strip (focal metric emphasized over passive totals) */}
      {data && data.kpis.length > 0 && (
        <section aria-label="Ringkasan metrik verifikasi" className="sk-panel overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--sk-border-subtle)]">
            {/* Primary Focal Metric */}
            {(() => {
              const focal = data.kpis[focalKpiIndex];
              const isAlert = focal.tone === 'rose' && focal.value !== '0';
              return (
                <div
                  className={`lg:col-span-4 p-4 sm:p-5 border-t-4 ${
                    isAlert
                      ? 'border-t-[#B91C1C] bg-[#FFF1F2]/50'
                      : 'border-t-[#FACC15] bg-[#EFF6FF]/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-800">{focal.label}</span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                        isAlert
                          ? 'bg-[#FFE4E6] text-[#9F1239]'
                          : 'bg-[#1E3A8A] text-[#FACC15]'
                      }`}
                    >
                      {isAlert ? 'Prioritas Tindakan' : 'Ringkasan Utama'}
                    </span>
                  </div>
                  <div
                    className={`sk-tabular mt-2 text-3xl font-extrabold tracking-tight ${
                      KPI_TONE_CLASS[focal.tone] || 'text-slate-900'
                    }`}
                  >
                    {focal.value}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">{focal.hint}</div>
                </div>
              );
            })()}

            {/* Supporting Metrics Ledger */}
            <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-[var(--sk-border-subtle)]">
              {data.kpis
                .filter((_, idx) => idx !== focalKpiIndex)
                .map((kpi) => (
                  <div key={kpi.key} className="p-4 sm:p-5 flex flex-col justify-between bg-white">
                    <div className="text-xs font-semibold text-slate-600">{kpi.label}</div>
                    <div
                      className={`sk-tabular mt-1.5 text-2xl font-bold ${
                        KPI_TONE_CLASS[kpi.tone] || 'text-slate-900'
                      }`}
                    >
                      {kpi.value}
                    </div>
                    <div className="mt-1 text-xs text-slate-600">{kpi.hint}</div>
                  </div>
                ))}
            </div>
          </div>
        </section>
      )}

      {/* 3. Contextual Silo Banner in ALL & WILAYAH modes */}
      {data &&
        effectiveAgency === 'ALL' &&
        capilStatus?.sync_status !== 'PENDING_SYNC' &&
        dinsosStatus?.sync_status === 'PENDING_SYNC' && (
          <section
            aria-label="Langkah sinkronisasi Dinas Sosial"
            className="rounded-lg bg-[#EFF6FF] border border-[#2563EB]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <Database aria-hidden="true" className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Data Dinas Sosial belum terhubung
                </h2>
                <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
                  Tabel di bawah menampilkan {capilStatus?.total_records ?? 0} catatan rujukan Disdukcapil.
                  {canUpload('DINSOS')
                    ? ' Sambungkan CSV DTSEN Dinas Sosial untuk mulai mencocokkan penerima bantuan secara otomatis.'
                    : ' Menunggu Operator Dinas Sosial atau Walidata menyambungkan data DTSEN untuk mulai pencocokan NIK.'}
                </p>
              </div>
            </div>
            {canUpload('DINSOS') && (
              <button
                type="button"
                onClick={() => onJumpToConnect('DINSOS')}
                className="min-h-[44px] px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E3A8A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                <span>Sambungkan data Dinsos</span>
                <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            )}
          </section>
        )}

      {data &&
        effectiveAgency === 'ALL' &&
        dinsosStatus?.sync_status !== 'PENDING_SYNC' &&
        capilStatus?.sync_status === 'PENDING_SYNC' && (
          <section
            aria-label="Langkah sinkronisasi Disdukcapil"
            className="rounded-lg bg-[#EFF6FF] border border-[#2563EB]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <Database aria-hidden="true" className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Data Disdukcapil belum terhubung
                </h2>
                <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
                  Tabel di bawah menampilkan {dinsosStatus?.total_records ?? 0} penerima DTSEN Dinas Sosial (duplikat internal sudah diperiksa).
                  {canUpload('DISDUKCAPIL')
                    ? ' Sambungkan CSV SIAK Disdukcapil untuk mendeteksi penerima yang sudah meninggal atau pindah keluar secara otomatis.'
                    : ' Menunggu Operator Disdukcapil atau Walidata mengunggah data SIAK untuk cek status meninggal dan pindah keluar.'}
                </p>
              </div>
            </div>
            {canUpload('DISDUKCAPIL') && (
              <button
                type="button"
                onClick={() => onJumpToConnect('DISDUKCAPIL')}
                className="min-h-[44px] px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E3A8A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                <span>Sambungkan data Disdukcapil</span>
                <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            )}
          </section>
        )}

      {data &&
        effectiveAgency === 'ALL' &&
        capilStatus?.sync_status !== 'PENDING_SYNC' &&
        dinsosStatus?.sync_status !== 'PENDING_SYNC' && (
          <section
            aria-label="Status Verval Individu Aktif"
            className="rounded-lg bg-[#ECFDF5] border border-emerald-300 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <CheckCircle2 aria-hidden="true" className="w-5 h-5 text-[#047857] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-[#065F46]">
                  Verval Individu Dinsos vs Disdukcapil (Kunci NIK) Aktif
                </h2>
                <p className="text-xs text-[#065F46] mt-0.5 leading-relaxed">
                  {allowedViews.includes('WILAYAH')
                    ? 'Untuk melihat korelasi Dinas PU (drainase), DLH (TPS), Dinas Kesehatan (DBD & stunting), dan sebaran DTSEN per kecamatan, pindah ke tampilan Korelasi Wilayah.'
                    : 'Pencocokan NIK antara Dinas Sosial dan Disdukcapil berjalan otomatis dengan penyamaran data pribadi sesuai UU PDP.'}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {allowedViews.includes('WILAYAH') && (
                <button
                  type="button"
                  onClick={() => onSelectAgency('WILAYAH')}
                  className="min-h-[42px] px-3.5 py-2 rounded-md bg-[#047857] hover:bg-[#065F46] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <span>Buka Korelasi Wilayah (15 Kec)</span>
                  <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
                </button>
              )}
              {dinkesStatus?.sync_status === 'PENDING_SYNC' && canUpload('DINKES') && (
                <button
                  type="button"
                  onClick={() => onJumpToConnect('DINKES')}
                  className="min-h-[42px] px-3.5 py-2 rounded-md bg-white border border-emerald-400 text-[#065F46] hover:bg-emerald-100 text-xs font-semibold"
                >
                  Sambungkan Dinkes
                </button>
              )}
            </div>
          </section>
        )}

      {data &&
        effectiveAgency === 'WILAYAH' &&
        data.records.length > 0 &&
        pendingWilayahOpds.length > 0 && (
          <section
            aria-label="Lengkapi OPD pada Korelasi Wilayah"
            className="rounded-lg bg-[#EFF6FF] border border-[#2563EB]/35 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-start gap-3">
              <Database aria-hidden="true" className="w-5 h-5 text-[#1D4ED8] shrink-0 mt-0.5" />
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  Lengkapi Korelasi 15 Kecamatan ({pendingWilayahOpds.length} OPD belum tersambung)
                </h2>
                <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
                  OPD belum masuk: {pendingWilayahOpds.map((ag) => ag.short_name).join(', ')}. Setelah masing-masing OPD menyambungkan datanya, seluruh kolom korelasi per kode BPS terisi lengkap.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {pendingWilayahOpds
                .filter((ag) => canUpload(ag.code))
                .slice(0, 2)
                .map((ag, idx) => (
                  <button
                    key={ag.code}
                    type="button"
                    onClick={() => onJumpToConnect(ag.code)}
                    className={
                      idx === 0
                        ? 'min-h-[42px] px-3.5 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5'
                        : 'min-h-[42px] px-3.5 py-2 rounded-md bg-white border border-[#2563EB]/40 text-[#1E40AF] hover:bg-blue-100 text-xs font-semibold'
                    }
                  >
                    <span>Sambungkan {ag.short_name}</span>
                    {idx === 0 && <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />}
                  </button>
                ))}
              {currentUser.role === 'WALIDATA' && pendingWilayahOpds.length > 2 && (
                <button
                  type="button"
                  onClick={() => onJumpTab('connector')}
                  className="min-h-[42px] px-3.5 py-2 rounded-md bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 text-xs font-semibold"
                >
                  Lihat Semua OPD
                </button>
              )}
            </div>
          </section>
        )}

      {/* 4. Main Content Area: Loading / Clean Empty State / Focused Data Table */}
      {loading && !data ? (
        <div role="status" className="sk-panel py-20 text-center text-sm text-slate-600">
          Memuat data instansi...
        </div>
      ) : data && data.sync_status === 'PENDING_SYNC' && data.records.length === 0 ? (
        <section className="sk-panel border-2 border-dashed border-amber-400 p-8 sm:p-10 text-center space-y-4">
          <div className="w-12 h-12 rounded-md bg-[#FEF3C7] text-[#92400E] mx-auto flex items-center justify-center">
            <Clock aria-hidden="true" className="w-6 h-6" />
          </div>
          {effectiveAgency === 'ALL' ? (
            <>
              <div className="max-w-xl mx-auto space-y-1.5">
                <h2 className="text-base font-bold text-slate-900">
                  Belum Ada Data Individu yang Masuk ({data.connected_agencies_count}/{data.total_agencies_count} OPD)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Verval individu mencocokkan penerima bantuan Dinas Sosial dengan status kependudukan Disdukcapil berdasarkan NIK.
                  Unggah data Disdukcapil dan Dinas Sosial dalam urutan mana saja, sistem akan menyelaraskan kolom dan mendeteksi konflik secara otomatis.
                </p>
              </div>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
                {canUpload('DISDUKCAPIL') && (
                  <button
                    type="button"
                    onClick={() => onJumpToConnect('DISDUKCAPIL')}
                    className="min-h-[44px] px-4 py-2.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
                  >
                    <Database aria-hidden="true" className="w-4 h-4" />
                    <span>Sambungkan Disdukcapil (SIAK)</span>
                    <ArrowRight aria-hidden="true" className="w-4 h-4" />
                  </button>
                )}
                {canUpload('DINSOS') && (
                  <button
                    type="button"
                    onClick={() => onJumpToConnect('DINSOS')}
                    className={`min-h-[44px] px-4 py-2.5 rounded-md text-xs font-bold inline-flex items-center gap-2 transition-colors ${
                      canUpload('DISDUKCAPIL')
                        ? 'bg-white border border-[#2563EB] text-[#1E40AF] hover:bg-[#EFF6FF]'
                        : 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white'
                    }`}
                  >
                    <Database aria-hidden="true" className="w-4 h-4" />
                    <span>Sambungkan Dinas Sosial (DTSEN)</span>
                  </button>
                )}
              </div>
            </>
          ) : effectiveAgency === 'WILAYAH' ? (
            <>
              <div className="max-w-xl mx-auto space-y-1.5">
                <h2 className="text-base font-bold text-slate-900">
                  Belum Ada Data Korelasi Wilayah (15 Kecamatan)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tampilan ini menyatukan laporan Dinas PU (drainase), DLH (beban TPS), Dinas Kesehatan (DBD &amp; stunting), dan Dinas Sosial per kode BPS Makassar.
                  Sambungkan data instansi Anda untuk mulai melihat profil 15 kecamatan.
                </p>
              </div>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                {(['PU', 'DLH', 'DINKES', 'DINSOS'] as const)
                  .filter((code) => canUpload(code))
                  .map((code, idx) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onJumpToConnect(code)}
                      className={
                        idx === 0
                          ? 'min-h-[44px] px-4 py-2.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors'
                          : 'min-h-[44px] px-3.5 py-2.5 rounded-md bg-white border border-[#2563EB]/45 text-[#1E40AF] hover:bg-[#EFF6FF] text-xs font-semibold transition-colors'
                      }
                    >
                      <span>Sambungkan {AGENCY_SHORT_LABEL[code]}</span>
                    </button>
                  ))}
              </div>
            </>
          ) : (
            <>
              <div className="max-w-lg mx-auto space-y-1.5">
                <h2 className="text-base font-bold text-slate-900">
                  Data {selectedAgencyShortTitle} Belum Terhubung (Masih Silo)
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Instansi ini masih menyimpan datanya pada sistem web tersendiri dengan format kolom berbeda.
                  Gunakan AI Schema Mapping untuk menyelaraskan file CSV atau JSON mentah ke standar Satu Data Makassar tanpa mengubah sistem internal OPD.
                </p>
              </div>
              {canUpload(effectiveAgency) && (
                <div className="pt-1 flex items-center justify-center">
                  <button
                    type="button"
                    onClick={() => onJumpToConnect(effectiveAgency)}
                    className="min-h-[44px] px-5 py-2.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold inline-flex items-center gap-2 transition-colors"
                  >
                    <Database aria-hidden="true" className="w-4 h-4" />
                    <span>Sambungkan CSV {AGENCY_SHORT_LABEL[effectiveAgency]} via AI</span>
                    <ArrowRight aria-hidden="true" className="w-4 h-4" />
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      ) : data ? (
        <section aria-label="Tabel data verifikasi instansi" className="sk-panel overflow-hidden">
          {/* Table Toolbar: Filter Buttons + Labeled Search */}
          <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--sk-border-subtle)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter status baris">
              <Filter aria-hidden="true" className="w-3.5 h-3.5 text-slate-600 mr-1" />
              {(
                [
                  { key: 'ALL', label: `Semua (${bucketCounts.ALL})` },
                  ...(bucketCounts.BERMASALAH > 0
                    ? [{ key: 'BERMASALAH', label: `Bermasalah (${bucketCounts.BERMASALAH})` }]
                    : []),
                  ...(bucketCounts.PRIORITAS > 0
                    ? [{ key: 'PRIORITAS', label: `Prioritas (${bucketCounts.PRIORITAS})` }]
                    : []),
                  { key: 'VALID', label: `Valid / Normal (${bucketCounts.VALID})` },
                ] as { key: string; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  aria-pressed={bucketFilter === tab.key}
                  onClick={() => setBucketFilter(tab.key)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                    bucketFilter === tab.key
                      ? 'bg-[#1E3A8A] text-[#FACC15]'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <label htmlFor="verval-search" className="sr-only">
                Cari nama warga, NIK, kecamatan, atau kode aset
              </label>
              <Search
                aria-hidden="true"
                className="w-3.5 h-3.5 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2"
              />
              <input
                id="verval-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, kecamatan, kode..."
                className="w-full min-h-[40px] pl-8 pr-3 py-1.5 rounded-md border border-[var(--sk-border)] text-xs text-slate-900 placeholder:text-slate-600 bg-white"
              />
            </div>
          </div>

          {/* Focused Table Per Dropdown Mode */}
          <div className="overflow-x-auto">
            {effectiveAgency === 'ALL' && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sk-surface-muted)] border-b border-[var(--sk-border)] text-slate-700 font-semibold">
                    <th scope="col" className="py-3 px-4">Warga &amp; NIK</th>
                    <th scope="col" className="py-3 px-4">Wilayah</th>
                    <th scope="col" className="py-3 px-4">Dinas Sosial (DTSEN)</th>
                    <th scope="col" className="py-3 px-4">Disdukcapil (SIAK)</th>
                    <th scope="col" className="py-3 px-4">Status Pencocokan</th>
                    <th scope="col" className="py-3 px-4 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sk-border-subtle)] bg-white">
                  {filteredRecords.map((row) => {
                    const hasOpenConflict = row.conflict?.resolution_status === 'OPEN';
                    const isExpanded = expandedRowId === row.id;
                    const spellingDiff =
                      row.dinsos_name && row.capil_name && row.dinsos_name !== row.capil_name;
                    const leftAccent =
                      row.verdict === 'SALAH_SASARAN'
                        ? 'border-l-[3px] border-l-[#B91C1C]'
                        : row.verdict === 'DUPLIKAT'
                          ? 'border-l-[3px] border-l-[#C2410C]'
                          : 'border-l-[3px] border-l-transparent';
                    return (
                      <Fragment key={row.id}>
                        <tr className={`hover:bg-[#F8FAFC] transition-colors ${leftAccent}`}>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-900">{row.entity_name}</div>
                            <div className="font-mono sk-tabular text-[11px] text-slate-600">
                              {row.entity_id}
                            </div>
                            {spellingDiff && (
                              <div className="text-[11px] text-[#1D4ED8] mt-0.5">
                                SIAK: {row.capil_name}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-900">Kec. {row.kecamatan_name}</div>
                            <div className="text-[11px] text-slate-600">Kel. {row.kelurahan_name}</div>
                          </td>
                          <td className="py-3 px-4">
                            {row.dinsos_status ? (
                              <>
                                <div className="font-medium text-slate-900">{row.dinsos_program}</div>
                                <div className="text-[11px] text-slate-600">{row.dinsos_status}</div>
                              </>
                            ) : (
                              <span className="text-xs text-slate-600">{row.dinsos_program}</span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div>{renderCapilStatusText(row.capil_status)}</div>
                            {row.capil_notes && (
                              <div
                                className="text-[11px] text-slate-600 mt-0.5 max-w-[240px] truncate"
                                title={row.capil_notes}
                              >
                                {row.capil_notes}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div>{renderVerdictBadge(row)}</div>
                            {row.ai_similarity !== null && row.ai_similarity !== undefined && (
                              <div className="text-[11px] text-slate-600 mt-0.5 font-mono sk-tabular">
                                Skor cocok {row.ai_similarity}%
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            {hasOpenConflict && row.conflict ? (
                              <div className="inline-flex items-center gap-1.5">
                                {canResolveThisConflict(row.conflict) && (
                                  <button
                                    type="button"
                                    onClick={() => handleResolveConflict(row.conflict!, 'VERIFIED_SYNCED')}
                                    disabled={busyConflictId === row.conflict.id}
                                    className="min-h-[36px] px-3 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E3A8A] text-white text-xs font-semibold disabled:opacity-50 transition-colors"
                                  >
                                    {busyConflictId === row.conflict.id ? 'Menyimpan...' : 'Sinkronkan'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  onClick={() => setExpandedRowId(isExpanded ? null : row.id)}
                                  className="min-h-[36px] px-2.5 py-1.5 rounded-md border border-[var(--sk-border)] bg-white hover:bg-slate-100 text-slate-800 text-xs font-medium inline-flex items-center gap-1"
                                >
                                  <span>Detail</span>
                                  {isExpanded ? (
                                    <ChevronUp aria-hidden="true" className="w-3.5 h-3.5" />
                                  ) : (
                                    <ChevronDown aria-hidden="true" className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            ) : row.conflict ? (
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                onClick={() => setExpandedRowId(isExpanded ? null : row.id)}
                                className="min-h-[36px] px-3 py-1.5 rounded-md border border-[var(--sk-border)] text-xs text-slate-700 hover:bg-slate-100"
                              >
                                {isExpanded ? 'Tutup' : 'Riwayat'}
                              </button>
                            ) : (
                              <span className="text-xs text-slate-600">-</span>
                            )}
                          </td>
                        </tr>

                        {/* Expandable AI Comparison Drawer */}
                        {isExpanded && row.conflict && (
                          <tr className="bg-[var(--sk-surface-muted)]">
                            <td colSpan={6} className="p-4">
                              <div className="bg-white rounded-lg border border-[#2563EB]/40 p-4 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex items-center gap-2">
                                    <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-900 text-white">
                                      {row.conflict.conflict_code}
                                    </span>
                                    <span className="text-xs font-bold text-slate-900">
                                      Perbandingan Data Lintas-OPD
                                    </span>
                                  </div>
                                  <span className="sk-tabular text-xs font-semibold text-[#1E40AF] bg-[#EFF6FF] px-2.5 py-0.5 rounded border border-blue-200">
                                    Kemiripan Identitas AI: {Math.round(row.conflict.similarity_score * 100)}%
                                  </span>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                  <div className="p-3 rounded-md bg-[var(--sk-surface-muted)] border border-[var(--sk-border)] space-y-1">
                                    <div className="text-xs font-bold text-[#1D4ED8]">
                                      {String(row.conflict.record_a?.agency || row.conflict.agency_a_code)}
                                    </div>
                                    {Object.entries(row.conflict.record_a || {})
                                      .filter(([k]) => k !== 'agency' && k !== 'entity_name_demo')
                                      .map(([k, v]) => (
                                        <div key={k} className="flex justify-between gap-2 text-xs">
                                          <span className="text-slate-600">{k.replace(/_/g, ' ')}</span>
                                          <span className="font-medium text-slate-900 text-right">
                                            {String(v)}
                                          </span>
                                        </div>
                                      ))}
                                  </div>
                                  <div className="p-3 rounded-md bg-[var(--sk-surface-muted)] border border-[var(--sk-border)] space-y-1">
                                    <div className="text-xs font-bold text-[#047857]">
                                      {String(row.conflict.record_b?.agency || row.conflict.agency_b_code)}
                                    </div>
                                    {Object.entries(row.conflict.record_b || {})
                                      .filter(([k]) => k !== 'agency' && k !== 'entity_name_demo')
                                      .map(([k, v]) => (
                                        <div key={k} className="flex justify-between gap-2 text-xs">
                                          <span className="text-slate-600">{k.replace(/_/g, ' ')}</span>
                                          <span className="font-medium text-slate-900 text-right">
                                            {String(v)}
                                          </span>
                                        </div>
                                      ))}
                                  </div>
                                </div>

                                {row.conflict.ai_explanation && (
                                  <div className="text-xs text-slate-800 bg-[#EFF6FF] border border-blue-200 rounded-md px-3 py-2">
                                    <strong>Analisis AI:</strong> {row.conflict.ai_explanation}
                                  </div>
                                )}

                                {row.conflict.resolution_status === 'OPEN' &&
                                canResolveThisConflict(row.conflict) ? (
                                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
                                    <label htmlFor={`steward-note-${row.id}`} className="sr-only">
                                      Catatan Walidata
                                    </label>
                                    <input
                                      id={`steward-note-${row.id}`}
                                      type="text"
                                      value={stewardNote}
                                      onChange={(e) => setStewardNote(e.target.value)}
                                      placeholder="Catatan Walidata (opsional)..."
                                      className="flex-1 min-h-[40px] px-3 py-1.5 rounded-md border border-[var(--sk-border)] text-xs text-slate-900 placeholder:text-slate-600"
                                    />
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => handleResolveConflict(row.conflict!, 'VERIFIED_SYNCED')}
                                        disabled={busyConflictId === row.conflict.id}
                                        className="min-h-[40px] px-3 py-1.5 rounded-md bg-[#047857] hover:bg-[#065F46] text-white text-xs font-semibold inline-flex items-center gap-1"
                                      >
                                        <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />
                                        <span>Sinkronkan Status</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleResolveConflict(row.conflict!, 'SENT_TO_OPD')}
                                        disabled={busyConflictId === row.conflict.id}
                                        className="min-h-[40px] px-3 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1"
                                      >
                                        <Send aria-hidden="true" className="w-3.5 h-3.5" />
                                        <span>Kirim ke OPD</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleResolveConflict(row.conflict!, 'DISMISSED')}
                                        disabled={busyConflictId === row.conflict.id}
                                        className="min-h-[40px] px-3 py-1.5 rounded-md border border-[var(--sk-border)] bg-white hover:bg-slate-100 text-slate-800 text-xs font-medium inline-flex items-center gap-1"
                                      >
                                        <XCircle aria-hidden="true" className="w-3.5 h-3.5" />
                                        <span>Abaikan</span>
                                      </button>
                                    </div>
                                  </div>
                                ) : (
                                  <div className="text-xs text-[#065F46] font-medium">
                                    Status: <strong>{row.conflict.resolution_status}</strong> | Catatan:{' '}
                                    {row.conflict.steward_note || '-'}
                                  </div>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            )}

            {effectiveAgency === 'WILAYAH' && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sk-surface-muted)] border-b border-[var(--sk-border)] text-slate-700 font-semibold">
                    <th scope="col" className="py-3 px-4">Kecamatan (Kode BPS)</th>
                    <th scope="col" className="py-3 px-4">Dinas PU (Drainase)</th>
                    <th scope="col" className="py-3 px-4">DLH (Beban TPS)</th>
                    <th scope="col" className="py-3 px-4">Dinkes (DBD &amp; Stunting)</th>
                    <th scope="col" className="py-3 px-4">Dinsos (DTSEN &amp; Konflik)</th>
                    <th scope="col" className="py-3 px-4 text-right">Prioritas Wilayah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sk-border-subtle)] bg-white">
                  {filteredRecords.map((row) => (
                    <tr
                      key={row.id}
                      className={`hover:bg-[#F8FAFC] transition-colors ${
                        row.risk_level === 'KRITIS'
                          ? 'border-l-[3px] border-l-[#B91C1C]'
                          : row.risk_level === 'TINGGI'
                            ? 'border-l-[3px] border-l-[#C2410C]'
                            : 'border-l-[3px] border-l-transparent'
                      }`}
                    >
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{row.entity_name}</div>
                        <div className="font-mono sk-tabular text-[11px] text-slate-600">
                          BPS {row.kecamatan_code} ({row.kelurahan_name})
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={
                            row.pu_severity === 'SILO' ? 'text-slate-600' : 'text-slate-800'
                          }
                        >
                          {row.pu_summary}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={
                            row.dlh_severity === 'SILO' ? 'text-slate-600' : 'text-slate-800'
                          }
                        >
                          {row.dlh_summary}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={
                            row.dinkes_severity === 'SILO'
                              ? 'text-slate-600'
                              : 'text-slate-800'
                          }
                        >
                          {row.dinkes_summary}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={
                            (row.dinsos_summary || '').includes('Belum')
                              ? 'text-slate-600'
                              : 'text-slate-800'
                          }
                        >
                          {row.dinsos_summary}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          {row.risk_level === 'BELUM' ? (
                            <span className="text-xs text-slate-600">Belum ada data</span>
                          ) : (
                            <span
                              className={`sk-tabular text-[11px] font-semibold px-2 py-0.5 rounded ${
                                RISK_LEVEL_BADGE[row.risk_level || 'SEDANG'] ||
                                'bg-slate-100 text-slate-800'
                              }`}
                            >
                              {row.compound_risk_score} ({formatHumanLabel(row.risk_level)})
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => onJumpTab('map')}
                            className="min-h-[34px] px-2.5 py-1 rounded-md border border-[var(--sk-border)] bg-white hover:bg-[#EFF6FF] text-[#1D4ED8] text-xs font-semibold inline-flex items-center gap-1"
                          >
                            <MapPin aria-hidden="true" className="w-3 h-3" />
                            <span>Peta</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {effectiveAgency === 'DISDUKCAPIL' && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sk-surface-muted)] border-b border-[var(--sk-border)] text-slate-700 font-semibold">
                    <th scope="col" className="py-3 px-4">NIK</th>
                    <th scope="col" className="py-3 px-4">Nama Lengkap</th>
                    <th scope="col" className="py-3 px-4">Kecamatan / Kelurahan</th>
                    <th scope="col" className="py-3 px-4">Status SIAK</th>
                    <th scope="col" className="py-3 px-4">Catatan Dokumen (Akta / SKPWNI)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sk-border-subtle)]">
                  {filteredRecords.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono sk-tabular text-slate-800">{row.entity_id}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">{row.entity_name}</td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-900">Kec. {row.kecamatan_name}</span>
                        <span className="text-slate-600">, Kel. {row.kelurahan_name}</span>
                      </td>
                      <td className="py-3 px-4">{renderCapilStatusText(row.status_label)}</td>
                      <td className="py-3 px-4 text-slate-700">{row.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {effectiveAgency === 'DINSOS' && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sk-surface-muted)] border-b border-[var(--sk-border)] text-slate-700 font-semibold">
                    <th scope="col" className="py-3 px-4">NIK</th>
                    <th scope="col" className="py-3 px-4">Nama Kepala KK</th>
                    <th scope="col" className="py-3 px-4">Kecamatan / Kelurahan</th>
                    <th scope="col" className="py-3 px-4">Program &amp; Desil DTSEN</th>
                    <th scope="col" className="py-3 px-4">Status Bansos</th>
                    <th scope="col" className="py-3 px-4 text-right">Cek Silang AI</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sk-border-subtle)]">
                  {filteredRecords.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono sk-tabular text-slate-800">{row.entity_id}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">{row.entity_name}</td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-900">Kec. {row.kecamatan_name}</span>
                        <span className="text-slate-600">, Kel. {row.kelurahan_name}</span>
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{row.indicator_name}</td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold ${
                            (row.status_label || '').toUpperCase().includes('NONAKTIF') ||
                            (row.status_label || '').toUpperCase().includes('DIGABUNGKAN')
                              ? 'bg-slate-100 text-slate-700'
                              : 'bg-[#EFF6FF] text-[#1E40AF]'
                          }`}
                        >
                          {row.status_label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {row.conflict?.resolution_status === 'OPEN' ? (
                          <button
                            type="button"
                            onClick={() => onSelectAgency('ALL')}
                            className="min-h-[34px] px-2.5 py-1 rounded-md bg-[#FFE4E6] hover:bg-rose-200 text-[#9F1239] text-xs font-bold"
                          >
                            {row.conflict.conflict_type === 'STATUS_MISMATCH'
                              ? 'Lihat Konflik Capil'
                              : 'Lihat Duplikat'}
                          </button>
                        ) : row.conflict ? (
                          <span className="text-xs font-semibold text-[#065F46]">Tersinkron</span>
                        ) : (
                          <span className="text-xs text-[#047857] font-semibold">Aman</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {effectiveAgency === 'DINKES' && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sk-surface-muted)] border-b border-[var(--sk-border)] text-slate-700 font-semibold">
                    <th scope="col" className="py-3 px-4">Puskesmas / Faskes</th>
                    <th scope="col" className="py-3 px-4">Kecamatan / Kelurahan</th>
                    <th scope="col" className="py-3 px-4 text-center">Kasus DBD</th>
                    <th scope="col" className="py-3 px-4 text-center">Kasus Diare</th>
                    <th scope="col" className="py-3 px-4">Kewaspadaan</th>
                    <th scope="col" className="py-3 px-4">Catatan Lapangan &amp; Stunting</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sk-border-subtle)]">
                  {filteredRecords.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-bold text-slate-900">{row.entity_name}</td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-900">Kec. {row.kecamatan_name}</span>
                        <span className="text-slate-600">, Kel. {row.kelurahan_name}</span>
                      </td>
                      <td className="py-3 px-4 text-center sk-tabular font-bold text-[#B91C1C]">
                        {row.metric_value ?? 0}
                      </td>
                      <td className="py-3 px-4 text-center sk-tabular font-semibold text-[#B45309]">
                        {row.secondary_metric ?? 0}
                      </td>
                      <td className="py-3 px-4">{renderSeverityText(row.severity_level)}</td>
                      <td className="py-3 px-4 text-slate-700 max-w-md">{row.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {effectiveAgency === 'PU' && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sk-surface-muted)] border-b border-[var(--sk-border)] text-slate-700 font-semibold">
                    <th scope="col" className="py-3 px-4">Kode Aset</th>
                    <th scope="col" className="py-3 px-4">Ruas Drainase</th>
                    <th scope="col" className="py-3 px-4">Kecamatan / Kelurahan</th>
                    <th scope="col" className="py-3 px-4 text-right">Panjang (m)</th>
                    <th scope="col" className="py-3 px-4">Kerusakan</th>
                    <th scope="col" className="py-3 px-4">Status Saluran</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sk-border-subtle)]">
                  {filteredRecords.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono sk-tabular font-semibold text-[#1D4ED8]">
                        {row.entity_id}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{row.entity_name}</div>
                        <div className="text-[11px] text-slate-600">{row.notes}</div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">Kec. {row.kecamatan_name}</div>
                        <div className="text-[11px] text-slate-600">Kel. {row.kelurahan_name}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono sk-tabular font-semibold text-slate-900">
                        {row.metric_value ?? 0} m
                      </td>
                      <td className="py-3 px-4">{renderSeverityText(row.severity_level)}</td>
                      <td className="py-3 px-4 font-medium text-slate-800">{row.status_label}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {effectiveAgency === 'DLH' && (
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="bg-[var(--sk-surface-muted)] border-b border-[var(--sk-border)] text-slate-700 font-semibold">
                    <th scope="col" className="py-3 px-4">Kode TPS</th>
                    <th scope="col" className="py-3 px-4">Nama TPS &amp; Lokasi</th>
                    <th scope="col" className="py-3 px-4">Kecamatan / Kelurahan</th>
                    <th scope="col" className="py-3 px-4">Beban Kapasitas</th>
                    <th scope="col" className="py-3 px-4">Status Angkut</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--sk-border-subtle)]">
                  {filteredRecords.map((row) => {
                    const pct = Math.round(row.metric_value ?? 0);
                    return (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="py-3 px-4 font-mono sk-tabular font-semibold text-[#047857]">
                          {row.entity_id}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{row.entity_name}</div>
                          <div className="text-[11px] text-slate-600">{row.notes}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-semibold text-slate-900">Kec. {row.kecamatan_name}</div>
                          <div className="text-[11px] text-slate-600">Kel. {row.kelurahan_name}</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-mono sk-tabular font-bold ${
                                pct >= 90
                                  ? 'text-[#B91C1C]'
                                  : pct >= 75
                                    ? 'text-[#B45309]'
                                    : 'text-[#047857]'
                              }`}
                            >
                              {pct}%
                            </span>
                            <div className="w-20 h-2 rounded bg-slate-200 overflow-hidden">
                              <div
                                className={`h-full rounded ${
                                  pct >= 90
                                    ? 'bg-[#B91C1C]'
                                    : pct >= 75
                                      ? 'bg-[#C2410C]'
                                      : 'bg-[#047857]'
                                }`}
                                style={{ width: `${Math.min(100, pct)}%` }}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`text-xs ${
                              (row.severity_level || '').toUpperCase() === 'KRITIS'
                                ? 'font-semibold text-[#9F1239]'
                                : (row.severity_level || '').toUpperCase() === 'TINGGI'
                                  ? 'font-semibold text-[#92400E]'
                                  : 'font-medium text-slate-700'
                            }`}
                          >
                            {row.status_label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {filteredRecords.length === 0 && (
              <div className="py-12 px-4 text-center space-y-2">
                <p className="text-xs font-semibold text-slate-800">
                  Tidak ada baris yang cocok dengan filter atau kata kunci saat ini.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setBucketFilter('ALL');
                    setSearchQuery('');
                  }}
                  className="min-h-[36px] px-3 py-1.5 rounded-md border border-[var(--sk-border)] text-xs font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF]"
                >
                  Tampilkan Semua Baris
                </button>
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* 5. Non-Citizen Technical Anomalies (Wilayah / GPS) */}
      {openOtherConflicts.length > 0 &&
        (effectiveAgency === 'WILAYAH' || effectiveAgency === 'PU' || effectiveAgency === 'DLH') && (
          <section
            aria-label="Anomali standar wilayah dan GPS"
            className="rounded-lg bg-[#FFFBEB] border border-amber-300 p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold text-[#92400E] flex items-center gap-1.5">
                <AlertTriangle aria-hidden="true" className="w-4 h-4 text-[#B45309]" />
                <span>Anomali Standar Wilayah / GPS Terbuka ({openOtherConflicts.length})</span>
              </h2>
              <button
                type="button"
                onClick={() => onJumpTab('map')}
                className="min-h-[36px] px-2.5 py-1 rounded-md text-xs font-semibold text-[#1D4ED8] hover:bg-amber-100/80"
              >
                Buka Peta Wilayah
              </button>
            </div>
            <div className="space-y-2">
              {openOtherConflicts.map((c) => (
                <div
                  key={c.id}
                  className="bg-white rounded-md border border-amber-300 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="text-xs text-slate-800">
                    <span className="font-mono font-bold text-[#92400E] mr-2">
                      {c.conflict_code}
                    </span>
                    {c.summary}
                  </div>
                  {canResolveThisConflict(c) && (
                    <button
                      type="button"
                      onClick={() => handleResolveConflict(c, 'VERIFIED_SYNCED')}
                      disabled={busyConflictId === c.id}
                      className="min-h-[38px] px-3 py-1.5 rounded-md bg-[#047857] hover:bg-[#065F46] text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                    >
                      {busyConflictId === c.id ? 'Menyimpan...' : 'Tandai Selesai'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
    </div>
  );
}
