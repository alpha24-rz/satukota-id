import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  Database,
  Download,
  Eye,
  EyeOff,
  FileText,
  MapPin,
  RefreshCw,
  Search,
  Send,
  Shield,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api';
import type {
  AuthUser,
  EmonevDashboardData,
  KecamatanProfile,
  VervalAgencyCode,
  VervalConflictDetail,
  VervalRecordRow,
  VervalResponse,
} from '../types';
import type { TabKey } from './Sidebar';

interface VervalDashboardTabProps {
  currentUser: AuthUser;
  dashboard: EmonevDashboardData;
  selectedAgency: VervalAgencyCode;
  onSelectAgency: (agency: VervalAgencyCode) => void;
  refreshKey: number;
  onJumpToConnect: (agencyCode: string) => void;
  onJumpTab: (tab: TabKey) => void;
  onMutated: () => void;
}

const COMBINED_DROPDOWN_OPTIONS: { value: VervalAgencyCode; label: string }[] = [
  { value: 'ALL', label: 'Verval Individu: Dinsos vs Disdukcapil' },
  { value: 'WILAYAH', label: 'Korelasi Wilayah: 15 Kecamatan' },
];

const AGENCY_DROPDOWN_OPTIONS: { value: VervalAgencyCode; label: string }[] = [
  { value: 'DINSOS', label: 'Dinas Sosial (DTSEN)' },
  { value: 'DISDUKCAPIL', label: 'Disdukcapil (SIAK)' },
  { value: 'DINKES', label: 'Dinas Kesehatan (DBD & Stunting)' },
  { value: 'PU', label: 'Dinas PU (Drainase)' },
  { value: 'DLH', label: 'DLH (TPS & Sampah)' },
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

const OPD_SHORT_CODE: Record<string, string> = {
  DISDUKCAPIL: 'Capil',
  DINSOS: 'Dinsos',
  DINKES: 'Dinkes',
  PU: 'PU',
  DLH: 'DLH',
};

const KECAMATAN_ABBR: Record<string, string> = {
  '737101': 'MRS',
  '737102': 'MMJ',
  '737103': 'MKS',
  '737104': 'UJP',
  '737105': 'WJO',
  '737106': 'BNT',
  '737107': 'TLO',
  '737108': 'UJT',
  '737109': 'PNK',
  '737110': 'TMN',
  '737111': 'BRK',
  '737112': 'MGL',
  '737113': 'RPP',
  '737114': 'TML',
  '737115': 'SKR',
};

function getKecAbbr(k: KecamatanProfile): string {
  return KECAMATAN_ABBR[k.kecamatan_code] || k.kecamatan_name.slice(0, 3).toUpperCase();
}

function getKecRecordTotal(k: KecamatanProfile): number {
  return (
    k.metrics.capil_records +
    k.metrics.dinsos_recipients +
    k.metrics.pu_points +
    k.metrics.dlh_tps +
    k.metrics.dbd_cases +
    k.metrics.diare_cases
  );
}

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
    return <span className="text-xs text-zinc-600">{label}</span>;
  }
  if (upper.includes('MENINGGAL')) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9F1239]">
        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#BE123C] shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (upper.includes('PINDAH')) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#92400E]">
        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#D97706] shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-zinc-800">
      <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#059669] shrink-0" />
      <span>{label}</span>
    </span>
  );
}

function renderSeverityText(raw?: string | null) {
  const upper = (raw || '').toUpperCase();
  const label = formatHumanLabel(raw);
  if (upper === 'KRITIS' || upper === 'BERAT') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#FFF1F2] text-[#9F1239]">
        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#BE123C]" />
        {label}
      </span>
    );
  }
  if (upper === 'TINGGI') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#FFFBEB] text-[#92400E]">
        <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
        {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 text-zinc-700">
      {label}
    </span>
  );
}

const RISK_LEVEL_BADGE: Record<string, string> = {
  KRITIS: 'bg-[#FFF1F2] text-[#9F1239]',
  TINGGI: 'bg-[#FFFBEB] text-[#92400E]',
  SEDANG: 'bg-[#F0F9FF] text-[#0369A1]',
  RENDAH: 'bg-[#ECFDF5] text-[#065F46]',
};

function escapeCsvCell(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function buildCsvContent(agency: VervalAgencyCode, rows: VervalRecordRow[]): string {
  let headers: string[];
  let body: unknown[][];

  if (agency === 'ALL') {
    headers = [
      'NIK',
      'Nama',
      'Kecamatan',
      'Kelurahan',
      'Program Dinsos',
      'Status Dinsos',
      'Status Disdukcapil',
      'Hasil Pencocokan',
      'Skor AI (%)',
    ];
    body = rows.map((r) => [
      r.entity_id,
      r.entity_name,
      r.kecamatan_name,
      r.kelurahan_name,
      r.dinsos_program || '-',
      r.dinsos_status || '-',
      formatHumanLabel(r.capil_status),
      r.verdict_label || r.verdict || '-',
      r.ai_similarity ?? '-',
    ]);
  } else if (agency === 'WILAYAH') {
    headers = [
      'Kode BPS',
      'Kecamatan',
      'Dinas PU',
      'DLH',
      'Dinkes',
      'Dinsos',
      'Skor Risiko',
      'Level Risiko',
    ];
    body = rows.map((r) => [
      r.kecamatan_code,
      r.entity_name,
      r.pu_summary || '-',
      r.dlh_summary || '-',
      r.dinkes_summary || '-',
      r.dinsos_summary || '-',
      r.compound_risk_score ?? 0,
      formatHumanLabel(r.risk_level),
    ]);
  } else {
    headers = [
      'Kode / ID',
      'Nama / Entitas',
      'Kecamatan',
      'Kelurahan',
      'Indikator',
      'Nilai',
      'Status',
      'Catatan',
    ];
    body = rows.map((r) => [
      r.entity_id,
      r.entity_name,
      r.kecamatan_name,
      r.kelurahan_name,
      r.indicator_name || '-',
      r.metric_value ?? '-',
      r.status_label || formatHumanLabel(r.severity_level),
      r.notes || '-',
    ]);
  }

  const lines = [headers, ...body].map((row) => row.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

/* Razor-slim neutral vertical bar sparkline matching reference card geometry */
function SlimMetricBars({
  ratios,
  highlightColor = '#18181B',
}: {
  ratios: number[];
  highlightColor?: string;
}) {
  const maxVal = Math.max(...ratios, 0);
  const peakIdx = maxVal > 0 ? ratios.indexOf(maxVal) : -1;

  return (
    <svg
      aria-hidden="true"
      width="42"
      height="32"
      viewBox="0 0 42 32"
      className="shrink-0"
    >
      {ratios.slice(0, 5).map((val, idx) => {
        const ratio = maxVal > 0 ? Math.max(0.18, val / maxVal) : 0.14;
        const barH = Math.round(ratio * 24);
        const y = 28 - barH;
        const x = idx * 8 + 4;
        const isPeak = idx === peakIdx && maxVal > 0;
        return (
          <g key={idx}>
            <rect x={x} y={4} width={2} height={24} rx={1} fill="#ECECEF" />
            <rect
              x={x}
              y={y}
              width={2}
              height={barH}
              rx={1}
              fill={isPeak ? highlightColor : maxVal > 0 ? '#A1A1AA' : '#D4D4D8'}
            />
          </g>
        );
      })}
    </svg>
  );
}

export function VervalDashboardTab({
  currentUser,
  dashboard,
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
  const [kecamatanFilter, setKecamatanFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedRowId, setExpandedRowId] = useState<number | null>(null);
  const [busyConflictId, setBusyConflictId] = useState<number | null>(null);
  const [stewardNote, setStewardNote] = useState('');

  // Analytics state (100% live backend data)
  const [chartMode, setChartMode] = useState<'risk' | 'records'>('risk');
  const [activeKecCode, setActiveKecCode] = useState<string>(
    dashboard.kecamatan_profiles[0]?.kecamatan_code || '737112'
  );

  // Quick AI Policy Memo modal
  const [memoOpen, setMemoOpen] = useState(false);
  const [memoLoading, setMemoLoading] = useState(false);
  const [memoError, setMemoError] = useState<string | null>(null);
  const [memoData, setMemoData] = useState<{
    generated_by: string;
    briefing_markdown: string;
    latency_ms: number;
  } | null>(null);
  const [copiedMemo, setCopiedMemo] = useState(false);

  useEffect(() => {
    if (!canRevealPii && revealPii) {
      setRevealPii(false);
    }
  }, [canRevealPii, revealPii]);

  useEffect(() => {
    if (!memoOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMemoOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [memoOpen]);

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
    setKecamatanFilter(null);
    setSearchQuery('');
    setExpandedRowId(null);
    setActionError(null);
  }, [effectiveAgency]);

  useEffect(() => {
    if (!dashboard.kecamatan_profiles.length) return;
    const sorted = [...dashboard.kecamatan_profiles].sort(
      (a, b) => b.compound_risk_score - a.compound_risk_score
    );
    if (sorted[0] && sorted[0].compound_risk_score > 0) {
      setActiveKecCode(sorted[0].kecamatan_code);
    }
  }, [dashboard.kpis.connected_agencies, dashboard.kpis.total_canonical_records]);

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

  const handleQuickMemo = async () => {
    setMemoOpen(true);
    setMemoLoading(true);
    setMemoError(null);
    try {
      const res = await api.generatePolicyBriefing(dashboard.tahun);
      setMemoData(res);
    } catch (err) {
      setMemoError(
        err instanceof Error
          ? `Gagal menyusun Memo Kebijakan AI (${err.message}).`
          : 'Gagal menyusun Memo Kebijakan AI.'
      );
    } finally {
      setMemoLoading(false);
    }
  };

  const filteredRecords = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    return data.records.filter((r) => {
      if (bucketFilter !== 'ALL' && r.filter_bucket !== bucketFilter) {
        return false;
      }
      if (kecamatanFilter && r.kecamatan_code !== kecamatanFilter) {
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
  }, [data, bucketFilter, kecamatanFilter, searchQuery]);

  const handleExportCsv = () => {
    if (filteredRecords.length === 0) return;
    const csv = buildCsvContent(effectiveAgency, filteredRecords);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `satukota_${effectiveAgency.toLowerCase()}_${dateStamp}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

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

  const agencyStatuses = data?.agency_statuses || dashboard.agencies;
  const capilStatus = agencyStatuses.find((a) => a.code === 'DISDUKCAPIL');
  const dinsosStatus = agencyStatuses.find((a) => a.code === 'DINSOS');
  const dinkesStatus = agencyStatuses.find((a) => a.code === 'DINKES');
  const puStatus = agencyStatuses.find((a) => a.code === 'PU');
  const dlhStatus = agencyStatuses.find((a) => a.code === 'DLH');
  const pendingWilayahOpds = [puStatus, dlhStatus, dinkesStatus, dinsosStatus].filter(
    (ag): ag is NonNullable<typeof ag> => Boolean(ag && ag.sync_status === 'PENDING_SYNC')
  );
  const openOtherConflicts = (data?.other_conflicts || []).filter(
    (c) => c.resolution_status === 'OPEN'
  );

  const orderedKecamatan = useMemo(() => {
    return [...dashboard.kecamatan_profiles].sort((a, b) =>
      a.kecamatan_code.localeCompare(b.kecamatan_code)
    );
  }, [dashboard.kecamatan_profiles]);

  const hasKecData = useMemo(
    () =>
      orderedKecamatan.some(
        (k) => k.risk_level !== 'BELUM' || getKecRecordTotal(k) > 0
      ),
    [orderedKecamatan]
  );

  const maxKecRecords = useMemo(
    () => Math.max(...orderedKecamatan.map(getKecRecordTotal), 1),
    [orderedKecamatan]
  );

  const avgKecRisk = useMemo(() => {
    const active = orderedKecamatan.filter((k) => k.risk_level !== 'BELUM');
    if (active.length === 0) return 0;
    const sum = active.reduce((acc, k) => acc + k.compound_risk_score, 0);
    return Math.round(sum / active.length);
  }, [orderedKecamatan]);

  const activeKec = useMemo(
    () =>
      orderedKecamatan.find((k) => k.kecamatan_code === activeKecCode) ||
      orderedKecamatan[0],
    [orderedKecamatan, activeKecCode]
  );

  const filteredKecProfile = useMemo(
    () =>
      kecamatanFilter
        ? orderedKecamatan.find((k) => k.kecamatan_code === kecamatanFilter) || null
        : null,
    [orderedKecamatan, kecamatanFilter]
  );

  const maxOpdRecords = useMemo(
    () => Math.max(...dashboard.agencies.map((a) => a.total_records), 1),
    [dashboard.agencies]
  );

  const opdRecordSeries = useMemo(
    () => dashboard.agencies.map((a) => a.total_records),
    [dashboard.agencies]
  );
  const topFiveRiskSeries = useMemo(() => {
    const scores = [...dashboard.kecamatan_profiles]
      .sort((a, b) => b.compound_risk_score - a.compound_risk_score)
      .slice(0, 5)
      .map((k) => k.compound_risk_score);
    return scores.length === 5 ? scores : [0, 0, 0, 0, 0];
  }, [dashboard.kecamatan_profiles]);
  const opdConnectedSeries = useMemo(
    () => dashboard.agencies.map((a) => (a.sync_status === 'PENDING_SYNC' ? 0 : 1)),
    [dashboard.agencies]
  );

  const renderVerdictBadge = (row: VervalRecordRow) => {
    switch (row.verdict) {
      case 'SALAH_SASARAN':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#FFF1F2] text-[#9F1239]">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#BE123C]" />
            Tidak cocok SIAK
          </span>
        );
      case 'DUPLIKAT':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#FFFBEB] text-[#92400E]">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#D97706]" />
            Terdaftar ganda
          </span>
        );
      case 'TERSINKRON':
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#ECFDF5] text-[#065F46]">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
            Diperbarui
          </span>
        );
      case 'PERLU_CEK_DINSOS':
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 text-zinc-700">
            Perlu cek Dinsos
          </span>
        );
      case 'MENUNGGU_DINSOS':
        return <span className="text-xs text-zinc-600">Menunggu Dinsos</span>;
      case 'MENUNGGU_CAPIL':
        return <span className="text-xs text-zinc-600">Menunggu Disdukcapil</span>;
      default:
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[#ECFDF5] text-[#065F46]">
            <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
            Sesuai
          </span>
        );
    }
  };

  const selectedAgencyShortTitle = data ? data.title.split(':')[0].trim() : '';

  const tableSectionLabel =
    effectiveAgency === 'ALL'
      ? 'VERVAL INDIVIDU LINTAS-OPD'
      : effectiveAgency === 'WILAYAH'
        ? 'KORELASI 15 KECAMATAN'
        : `DATA ${AGENCY_SHORT_LABEL[effectiveAgency].toUpperCase()}`;

  return (
    <div className="space-y-4">
      {/* 1. Calm Greeting & Unified Sleek Controls */}
      <section
        aria-label="Sapaan dan kontrol tampilan data"
        className="flex flex-col lg:flex-row lg:items-center justify-between gap-3"
      >
        <h1 className="text-[22px] font-semibold tracking-tight text-zinc-950">
          Selamat datang, {currentUser.full_name}
        </h1>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="relative min-w-[220px] sm:min-w-[260px]">
            <label htmlFor="agency-dropdown" className="sr-only">
              Pilih tampilan data atau instansi OPD
            </label>
            <select
              id="agency-dropdown"
              value={effectiveAgency}
              onChange={(e) => onSelectAgency(e.target.value as VervalAgencyCode)}
              className="w-full h-9 appearance-none pl-3 pr-8 rounded-lg border border-zinc-200 bg-white hover:border-zinc-300 text-xs font-medium text-zinc-900 transition-colors"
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
              className="w-3.5 h-3.5 text-zinc-500 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2"
            />
          </div>

          {data?.is_pii_domain ? (
            canRevealPii ? (
              <button
                type="button"
                role="switch"
                aria-checked={!revealPii}
                onClick={() => setRevealPii((v) => !v)}
                className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium border border-zinc-200 bg-white hover:border-zinc-300 text-zinc-800 transition-colors"
              >
                <span
                  aria-hidden="true"
                  className={`w-1.5 h-1.5 rounded-full ${
                    !revealPii ? 'bg-[#059669]' : 'bg-[#D97706]'
                  }`}
                />
                <span>{!revealPii ? 'Sensor UU PDP' : 'NIK Terbuka'}</span>
                {!revealPii ? (
                  <Eye aria-hidden="true" className="w-3.5 h-3.5 text-zinc-500" />
                ) : (
                  <EyeOff aria-hidden="true" className="w-3.5 h-3.5 text-[#92400E]" />
                )}
              </button>
            ) : (
              <span className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium bg-white text-zinc-700 border border-zinc-200">
                <Shield aria-hidden="true" className="w-3.5 h-3.5 text-[#059669]" />
                <span>Sensor UU PDP</span>
              </span>
            )
          ) : (
            <span className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs font-medium bg-white text-zinc-600 border border-zinc-200">
              <Shield aria-hidden="true" className="w-3.5 h-3.5 text-zinc-500" />
              <span>Non-PII</span>
            </span>
          )}

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRecords.length === 0}
            title={
              filteredRecords.length === 0
                ? 'Hubungkan data OPD terlebih dahulu untuk mengunduh CSV'
                : 'Unduh baris tabel aktif sebagai file CSV'
            }
            className="h-9 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-40"
          >
            <Download aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Ekspor CSV</span>
          </button>
        </div>
      </section>

      {(error || actionError) && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239] flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span>{error || actionError}</span>
          </div>
          <button
            type="button"
            onClick={loadRecords}
            className="h-8 px-3 rounded-lg bg-[#BE123C] hover:bg-rose-800 text-white font-medium inline-flex items-center gap-1.5"
          >
            <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
            <span>Muat Ulang</span>
          </button>
        </div>
      )}

      {/* 2. Four Double-Layer KPI Cards */}
      {data && data.kpis.length > 0 && (
        <section
          aria-label="Ringkasan metrik verifikasi"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5"
        >
          {data.kpis.map((kpi, idx) => {
            const isZero = kpi.value === '0' || kpi.value.startsWith('0/');
            const isAlert = kpi.tone === 'rose' && !isZero;
            const ratios =
              idx === 0
                ? topFiveRiskSeries
                : idx === 1
                  ? opdConnectedSeries
                  : opdRecordSeries;

            return (
              <div key={kpi.key} className="sk-tray flex flex-col justify-between">
                <div className="sk-tray-inner px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="sk-mono-label truncate">{kpi.label}</div>
                    <div className="font-mono sk-tabular mt-1 text-[22px] font-semibold tracking-tight text-zinc-950">
                      {kpi.value}
                    </div>
                  </div>
                  <SlimMetricBars
                    ratios={ratios}
                    highlightColor={isAlert ? '#BE123C' : idx === 0 ? '#0284C7' : '#18181B'}
                  />
                </div>
                <div className="px-2.5 pt-2 pb-1 flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-zinc-600 truncate">{kpi.hint}</span>
                  {isAlert && (
                    <span className="font-medium text-[#9F1239] shrink-0">Perlu cek</span>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* 3. Slim 2-Column Visual Analytics Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
        <section
          aria-label="Sebaran risiko dan data 15 kecamatan Makassar"
          className="xl:col-span-8 sk-tray flex flex-col"
        >
          <div className="px-3 pt-1 pb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="sk-mono-label">SEBARAN 15 KECAMATAN</h2>
            <div
              role="group"
              aria-label="Pilih metrik grafik kecamatan"
              className="inline-flex items-center bg-[#ECECEF] rounded-lg p-0.5"
            >
              <button
                type="button"
                aria-pressed={chartMode === 'risk'}
                onClick={() => setChartMode('risk')}
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors ${
                  chartMode === 'risk'
                    ? 'bg-white text-zinc-950 shadow-[var(--sk-shadow-card)]'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                Skor Risiko
              </button>
              <button
                type="button"
                aria-pressed={chartMode === 'records'}
                onClick={() => setChartMode('records')}
                className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors ${
                  chartMode === 'records'
                    ? 'bg-white text-zinc-950 shadow-[var(--sk-shadow-card)]'
                    : 'text-zinc-600 hover:text-zinc-950'
                }`}
              >
                Catatan
              </button>
            </div>
          </div>

          <div className="sk-tray-inner px-4 py-4 sm:px-5 flex-1 flex flex-col justify-between gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-baseline gap-2">
                <span className="text-xs text-zinc-600">
                  {chartMode === 'risk' ? 'Rata-rata Risiko:' : 'Total Catatan:'}
                </span>
                <span className="font-mono sk-tabular text-lg font-semibold text-zinc-950">
                  {chartMode === 'risk' ? `${avgKecRisk}/100` : dashboard.kpis.total_canonical_records}
                </span>
              </div>

              {hasKecData && activeKec ? (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-zinc-700 font-medium">
                    Kec. {activeKec.kecamatan_name}
                  </span>
                  <span className="font-mono sk-tabular text-[11px] text-zinc-600">
                    {chartMode === 'risk'
                      ? `Skor ${activeKec.compound_risk_score}`
                      : `${getKecRecordTotal(activeKec)} baris`}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setKecamatanFilter((curr) =>
                        curr === activeKec.kecamatan_code ? null : activeKec.kecamatan_code
                      )
                    }
                    className={`h-7 px-2.5 rounded-md text-[11px] font-medium border transition-colors ${
                      kecamatanFilter === activeKec.kecamatan_code
                        ? 'bg-[#F0F9FF] text-[#0369A1] border-[#BAE6FD]'
                        : 'bg-white text-zinc-700 border-zinc-200 hover:border-zinc-300'
                    }`}
                  >
                    {kecamatanFilter === activeKec.kecamatan_code ? 'Hapus filter' : 'Filter tabel'}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-[11px] text-zinc-600">
                  <span>Belum ada data OPD tersambung</span>
                  {allowedUploads.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onJumpTab('connector')}
                      className="text-[#0369A1] font-semibold hover:underline"
                    >
                      Sambungkan
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="overflow-x-auto">
              <div className="min-w-[520px] flex items-stretch gap-3 pt-1">
                <div
                  aria-hidden="true"
                  className="flex flex-col justify-between pb-5 text-right font-mono text-[10px] text-zinc-500 w-6 shrink-0 select-none"
                >
                  <span>{chartMode === 'risk' ? '100' : maxKecRecords}</span>
                  <span>{chartMode === 'risk' ? '50' : Math.round(maxKecRecords / 2)}</span>
                  <span>0</span>
                </div>

                <div className="flex-1 grid grid-cols-[repeat(15,minmax(0,1fr))] gap-1.5 items-end">
                  {orderedKecamatan.map((k) => {
                    const totalRec = getKecRecordTotal(k);
                    const rawMetric = chartMode === 'risk' ? k.compound_risk_score : totalRec;
                    const maxMetric = chartMode === 'risk' ? 100 : maxKecRecords;
                    const filledBlocks =
                      rawMetric > 0
                        ? Math.max(1, Math.min(10, Math.round((rawMetric / maxMetric) * 10)))
                        : 0;
                    const isSelected = activeKec?.kecamatan_code === k.kecamatan_code;
                    const isFiltered = kecamatanFilter === k.kecamatan_code;

                    return (
                      <button
                        key={k.kecamatan_code}
                        type="button"
                        onClick={() => setActiveKecCode(k.kecamatan_code)}
                        onMouseEnter={() => setActiveKecCode(k.kecamatan_code)}
                        aria-pressed={isSelected}
                        aria-label={`Kecamatan ${k.kecamatan_name}: skor risiko ${k.compound_risk_score}, ${totalRec} catatan`}
                        title={`Kec. ${k.kecamatan_name} (${k.kecamatan_code})`}
                        className="group flex flex-col items-center gap-1.5 py-0.5 rounded-md focus-visible:outline-[#0EA5E9]"
                      >
                        <div className="w-full flex flex-col-reverse gap-[3px] items-center">
                          {Array.from({ length: 10 }).map((_, blockIdx) => {
                            const isFilled = blockIdx < filledBlocks;
                            let cellColor = '#F1F1F4';
                            if (isFilled) {
                              if (isSelected) {
                                cellColor = '#0284C7';
                              } else if (
                                chartMode === 'risk' &&
                                k.risk_level === 'KRITIS' &&
                                blockIdx >= filledBlocks - 2
                              ) {
                                cellColor = '#BE123C';
                              } else {
                                cellColor = '#18181B';
                              }
                            }
                            return (
                              <span
                                key={blockIdx}
                                aria-hidden="true"
                                className="w-full max-w-[14px] h-[7px] rounded-[1.5px] transition-colors"
                                style={{ backgroundColor: cellColor }}
                              />
                            );
                          })}
                        </div>
                        <span
                          className={`font-mono text-[10px] tracking-tight ${
                            isFiltered
                              ? 'font-semibold text-[#0369A1] underline'
                              : isSelected
                                ? 'font-semibold text-zinc-950'
                                : 'text-zinc-600'
                          }`}
                        >
                          {getKecAbbr(k)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          aria-label="Ringkasan keterhubungan 5 OPD dan memo kebijakan AI"
          className="xl:col-span-4 sk-tray flex flex-col"
        >
          <div className="px-3 pt-1 pb-2 flex items-center justify-between gap-2">
            <h2 className="sk-mono-label">KETERHUBUNGAN 5 OPD</h2>
            <span className="font-mono sk-tabular text-[11px] text-zinc-600">
              {dashboard.kpis.connected_agencies}/{dashboard.kpis.total_agencies} aktif
            </span>
          </div>

          <div className="sk-tray-inner px-4 py-4 sm:px-5 flex-1 flex flex-col justify-between gap-3.5">
            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <div>
                  <div className="text-[11px] text-zinc-600">Total Catatan Terselaraskan</div>
                  <div className="font-mono sk-tabular text-xl font-semibold text-zinc-950 mt-0.5">
                    {dashboard.kpis.total_canonical_records}
                    <span className="text-xs font-sans font-normal text-zinc-600 ml-1">baris</span>
                  </div>
                </div>
                <span className="font-mono text-[11px] text-zinc-600">TA {dashboard.tahun}</span>
              </div>

              <button
                type="button"
                onClick={handleQuickMemo}
                disabled={memoLoading}
                className="w-full h-9 px-3 rounded-lg bg-[#F6F6F7] hover:bg-[#F0F9FF] border border-zinc-200/80 hover:border-[#BAE6FD] text-left flex items-center justify-between gap-2 transition-colors disabled:opacity-60"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <FileText aria-hidden="true" className="w-3.5 h-3.5 text-[#0369A1] shrink-0" />
                  <span className="text-xs font-medium text-zinc-800 truncate">
                    {memoLoading ? 'Menyusun Memo Kebijakan...' : 'Susun Memo Kebijakan AI'}
                  </span>
                </span>
                <ArrowRight aria-hidden="true" className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
              </button>
            </div>

            <div className="relative pt-1">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-1 top-6 bottom-8 flex flex-col justify-between"
              >
                <div className="border-t border-dashed border-zinc-200/80" />
                <div className="border-t border-dashed border-zinc-200/80" />
                <div className="border-t border-dashed border-zinc-200/80" />
              </div>

              <div className="relative grid grid-cols-5 gap-1.5 items-end">
                {dashboard.agencies.map((ag) => {
                  const isPending = ag.sync_status === 'PENDING_SYNC';
                  const isReview = ag.sync_status === 'NEEDS_REVIEW';
                  const isCurrent = effectiveAgency === ag.code;
                  const canOpen = allowedViews.includes(ag.code as VervalAgencyCode);
                  const canConnect = isPending && canUpload(ag.code);
                  const heightPct = isPending
                    ? 0
                    : Math.max(16, Math.round((ag.total_records / maxOpdRecords) * 100));
                  const barColor = isCurrent
                    ? '#0284C7'
                    : isReview
                      ? '#BE123C'
                      : '#18181B';

                  const inner = (
                    <>
                      <span className="font-mono sk-tabular text-[10px] text-zinc-600">
                        {isPending ? '0' : ag.total_records}
                      </span>
                      <div className="w-[5px] h-20 rounded-full bg-[#ECECEF] flex items-end overflow-hidden">
                        {heightPct > 0 && (
                          <div
                            className="w-full rounded-full transition-all"
                            style={{
                              height: `${heightPct}%`,
                              backgroundColor: barColor,
                            }}
                          />
                        )}
                      </div>
                      <span
                        className={`font-mono text-[10px] truncate max-w-full ${
                          isCurrent ? 'font-semibold text-[#0369A1]' : 'text-zinc-600'
                        }`}
                      >
                        {OPD_SHORT_CODE[ag.code] || ag.short_name}
                      </span>
                    </>
                  );

                  if (canConnect || canOpen) {
                    return (
                      <button
                        key={ag.code}
                        type="button"
                        onClick={() => {
                          if (canConnect) {
                            onJumpToConnect(ag.code);
                          } else if (canOpen) {
                            onSelectAgency(ag.code as VervalAgencyCode);
                          }
                        }}
                        title={
                          canConnect
                            ? `Sambungkan data ${ag.short_name}`
                            : `Lihat data ${ag.short_name} (${ag.total_records} baris)`
                        }
                        className={`flex flex-col items-center gap-1.5 py-1.5 px-1 rounded-lg transition-colors ${
                          isCurrent ? 'bg-[#F0F9FF]' : 'hover:bg-zinc-50'
                        }`}
                      >
                        {inner}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={ag.code}
                      title={`${ag.short_name}: ${isPending ? 'Belum tersambung' : `${ag.total_records} baris`}`}
                      className="flex flex-col items-center gap-1.5 py-1.5 px-1 opacity-80"
                    >
                      {inner}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 4. Contextual Partial-Sync Guidance */}
      {data &&
        effectiveAgency === 'ALL' &&
        capilStatus?.sync_status !== 'PENDING_SYNC' &&
        dinsosStatus?.sync_status === 'PENDING_SYNC' && (
          <section
            aria-label="Langkah sinkronisasi Dinas Sosial"
            className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-xs text-zinc-800">
              <Database aria-hidden="true" className="w-4 h-4 text-[#0369A1] shrink-0" />
              <span>
                <strong>Disdukcapil terhubung ({capilStatus?.total_records ?? 0} baris).</strong>{' '}
                {canUpload('DINSOS')
                  ? 'Sambungkan data DTSEN Dinas Sosial untuk mulai mendeteksi konflik NIK secara otomatis.'
                  : 'Menunggu data DTSEN Dinas Sosial disambungkan.'}
              </span>
            </div>
            {canUpload('DINSOS') && (
              <button
                type="button"
                onClick={() => onJumpToConnect('DINSOS')}
                className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                <span>Sambungkan Dinsos</span>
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
            className="rounded-xl bg-[#F0F9FF] border border-[#BAE6FD] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2.5 text-xs text-zinc-800">
              <Database aria-hidden="true" className="w-4 h-4 text-[#0369A1] shrink-0" />
              <span>
                <strong>Dinas Sosial terhubung ({dinsosStatus?.total_records ?? 0} baris).</strong>{' '}
                {canUpload('DISDUKCAPIL')
                  ? 'Sambungkan data SIAK Disdukcapil untuk mendeteksi penerima meninggal atau pindah keluar.'
                  : 'Menunggu data SIAK Disdukcapil disambungkan.'}
              </span>
            </div>
            {canUpload('DISDUKCAPIL') && (
              <button
                type="button"
                onClick={() => onJumpToConnect('DISDUKCAPIL')}
                className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
              >
                <span>Sambungkan Disdukcapil</span>
                <ArrowRight aria-hidden="true" className="w-3.5 h-3.5" />
              </button>
            )}
          </section>
        )}

      {data &&
        effectiveAgency === 'WILAYAH' &&
        data.records.length > 0 &&
        pendingWilayahOpds.length > 0 && (
          <section
            aria-label="Lengkapi OPD pada Korelasi Wilayah"
            className="rounded-xl bg-[#F6F6F7] border border-zinc-200 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="text-xs text-zinc-700">
              <strong className="text-zinc-950">
                {pendingWilayahOpds.length} OPD belum tersambung:
              </strong>{' '}
              {pendingWilayahOpds.map((ag) => ag.short_name).join(', ')}.
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {pendingWilayahOpds
                .filter((ag) => canUpload(ag.code))
                .slice(0, 2)
                .map((ag) => (
                  <button
                    key={ag.code}
                    type="button"
                    onClick={() => onJumpToConnect(ag.code)}
                    className="h-8 px-3 rounded-lg bg-white border border-zinc-200 hover:border-zinc-300 text-zinc-900 text-xs font-medium"
                  >
                    Sambungkan {ag.short_name}
                  </button>
                ))}
            </div>
          </section>
        )}

      {/* 5. Bottom Full-Width Double-Layer Table Panel */}
      {loading && !data ? (
        <div role="status" className="sk-tray">
          <div className="sk-tray-inner py-16 text-center text-sm text-zinc-600">
            Memuat data verifikasi instansi...
          </div>
        </div>
      ) : data && data.sync_status === 'PENDING_SYNC' && data.records.length === 0 ? (
        <section aria-label="Status data kosong" className="sk-tray">
          <div className="px-3 pt-1 pb-2 flex items-center justify-between gap-2">
            <h2 className="sk-mono-label">{tableSectionLabel}</h2>
            <span className="font-mono text-[11px] text-zinc-600">0 baris</span>
          </div>
          <div className="sk-tray-inner px-6 py-10 text-center space-y-3.5">
            <div className="w-10 h-10 rounded-xl bg-zinc-100 border border-zinc-200 text-zinc-600 mx-auto flex items-center justify-center">
              <Clock aria-hidden="true" className="w-4 h-4" />
            </div>

            {effectiveAgency === 'ALL' ? (
              <>
                <div className="max-w-lg mx-auto space-y-1">
                  <h3 className="text-sm font-semibold text-zinc-950">
                    Belum ada data individu masuk ({data.connected_agencies_count}/{data.total_agencies_count} OPD)
                  </h3>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Sambungkan data Disdukcapil dan Dinas Sosial untuk memulai pencocokan NIK otomatis antar-instansi.
                  </p>
                </div>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  {canUpload('DISDUKCAPIL') && (
                    <button
                      type="button"
                      onClick={() => onJumpToConnect('DISDUKCAPIL')}
                      className="h-9 px-4 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Database aria-hidden="true" className="w-3.5 h-3.5" />
                      <span>Sambungkan Disdukcapil</span>
                    </button>
                  )}
                  {canUpload('DINSOS') && (
                    <button
                      type="button"
                      onClick={() => onJumpToConnect('DINSOS')}
                      className="h-9 px-4 rounded-lg bg-white border border-zinc-200 hover:border-zinc-300 text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Database aria-hidden="true" className="w-3.5 h-3.5 text-[#0369A1]" />
                      <span>Sambungkan Dinas Sosial</span>
                    </button>
                  )}
                </div>
              </>
            ) : effectiveAgency === 'WILAYAH' ? (
              <>
                <div className="max-w-lg mx-auto space-y-1">
                  <h3 className="text-sm font-semibold text-zinc-950">
                    Belum ada data korelasi 15 kecamatan
                  </h3>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Sambungkan data Dinas PU, DLH, Dinas Kesehatan, atau Dinas Sosial untuk melihat perbandingan wilayah per kode BPS.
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
                            ? 'h-9 px-4 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium'
                            : 'h-9 px-3.5 rounded-lg bg-white border border-zinc-200 hover:border-zinc-300 text-zinc-900 text-xs font-medium'
                        }
                      >
                        Sambungkan {AGENCY_SHORT_LABEL[code]}
                      </button>
                    ))}
                </div>
              </>
            ) : (
              <>
                <div className="max-w-md mx-auto space-y-1">
                  <h3 className="text-sm font-semibold text-zinc-950">
                    Data {selectedAgencyShortTitle} belum terhubung
                  </h3>
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Unggah file CSV atau JSON mentah instansi ini melalui AI Schema Mapping untuk menyelaraskan kolom secara otomatis.
                  </p>
                </div>
                {canUpload(effectiveAgency) && (
                  <div className="pt-1 flex items-center justify-center">
                    <button
                      type="button"
                      onClick={() => onJumpToConnect(effectiveAgency)}
                      className="h-9 px-4 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Database aria-hidden="true" className="w-3.5 h-3.5" />
                      <span>Sambungkan {AGENCY_SHORT_LABEL[effectiveAgency]}</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      ) : data ? (
        <section aria-label="Tabel data verifikasi instansi" className="sk-tray">
          <div className="px-3 pt-1 pb-2 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="sk-mono-label">{tableSectionLabel}</h2>
              {filteredKecProfile && (
                <button
                  type="button"
                  onClick={() => setKecamatanFilter(null)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F0F9FF] border border-[#BAE6FD] text-[11px] font-medium text-[#0369A1] hover:bg-[#E0F2FE]"
                >
                  <span>Kec. {filteredKecProfile.kecamatan_name}</span>
                  <X aria-hidden="true" className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                className="inline-flex items-center bg-[#ECECEF] p-0.5 rounded-lg"
                role="group"
                aria-label="Filter status baris"
              >
                {(
                  [
                    { key: 'ALL', label: `Semua (${bucketCounts.ALL})` },
                    ...(bucketCounts.BERMASALAH > 0
                      ? [{ key: 'BERMASALAH', label: `Bermasalah (${bucketCounts.BERMASALAH})` }]
                      : []),
                    ...(bucketCounts.PRIORITAS > 0
                      ? [{ key: 'PRIORITAS', label: `Prioritas (${bucketCounts.PRIORITAS})` }]
                      : []),
                    { key: 'VALID', label: `Valid (${bucketCounts.VALID})` },
                  ] as { key: string; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    aria-pressed={bucketFilter === tab.key}
                    onClick={() => setBucketFilter(tab.key)}
                    className={`h-7 px-2.5 rounded-md text-[11px] font-medium transition-colors ${
                      bucketFilter === tab.key
                        ? 'bg-white text-zinc-950 shadow-[var(--sk-shadow-card)]'
                        : 'text-zinc-600 hover:text-zinc-950'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full sm:w-56">
                <label htmlFor="verval-search" className="sr-only">
                  Cari nama warga, NIK, kecamatan, atau kode aset
                </label>
                <Search
                  aria-hidden="true"
                  className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-1/2 -translate-y-1/2"
                />
                <input
                  id="verval-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama, wilayah, kode..."
                  className="w-full h-8 pl-8 pr-3 rounded-lg border border-zinc-200 text-xs text-zinc-900 placeholder:text-zinc-500 bg-white"
                />
              </div>
            </div>
          </div>

          <div className="sk-tray-inner overflow-hidden">
            <div className="overflow-x-auto">
              {effectiveAgency === 'ALL' && (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#FAFAFB] border-b border-zinc-200/80 font-mono text-[11px] uppercase tracking-wide text-zinc-600">
                      <th scope="col" className="py-3 px-4 font-medium">Warga &amp; NIK</th>
                      <th scope="col" className="py-3 px-4 font-medium">Wilayah</th>
                      <th scope="col" className="py-3 px-4 font-medium">Dinas Sosial</th>
                      <th scope="col" className="py-3 px-4 font-medium">Disdukcapil</th>
                      <th scope="col" className="py-3 px-4 font-medium">Status</th>
                      <th scope="col" className="py-3 px-4 font-medium text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {filteredRecords.map((row) => {
                      const hasOpenConflict = row.conflict?.resolution_status === 'OPEN';
                      const isExpanded = expandedRowId === row.id;
                      const spellingDiff =
                        row.dinsos_name && row.capil_name && row.dinsos_name !== row.capil_name;
                      return (
                        <Fragment key={row.id}>
                          <tr className="hover:bg-zinc-50/80 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="font-medium text-zinc-950">{row.entity_name}</div>
                              <div className="font-mono sk-tabular text-[11px] text-zinc-600 mt-0.5">
                                {row.entity_id}
                              </div>
                              {spellingDiff && (
                                <div className="text-[11px] text-[#0369A1] mt-0.5">
                                  SIAK: {row.capil_name}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="text-zinc-900">Kec. {row.kecamatan_name}</div>
                              <div className="text-[11px] text-zinc-600">Kel. {row.kelurahan_name}</div>
                            </td>
                            <td className="py-3.5 px-4">
                              {row.dinsos_status ? (
                                <>
                                  <div className="text-zinc-900">{row.dinsos_program}</div>
                                  <div className="text-[11px] text-zinc-600">{row.dinsos_status}</div>
                                </>
                              ) : (
                                <span className="text-xs text-zinc-600">{row.dinsos_program}</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <div>{renderCapilStatusText(row.capil_status)}</div>
                              {row.capil_notes && (
                                <div
                                  className="text-[11px] text-zinc-600 mt-0.5 max-w-[220px] truncate"
                                  title={row.capil_notes}
                                >
                                  {row.capil_notes}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">
                              <div>{renderVerdictBadge(row)}</div>
                              {row.ai_similarity !== null && row.ai_similarity !== undefined && (
                                <div className="text-[11px] text-zinc-600 mt-0.5 font-mono sk-tabular">
                                  Cocok {row.ai_similarity}%
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-right whitespace-nowrap">
                              {hasOpenConflict && row.conflict ? (
                                <div className="inline-flex items-center gap-1.5">
                                  {canResolveThisConflict(row.conflict) && (
                                    <button
                                      type="button"
                                      onClick={() => handleResolveConflict(row.conflict!, 'VERIFIED_SYNCED')}
                                      disabled={busyConflictId === row.conflict.id}
                                      className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium disabled:opacity-50 transition-colors"
                                    >
                                      {busyConflictId === row.conflict.id ? 'Menyimpan...' : 'Sinkronkan'}
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    aria-expanded={isExpanded}
                                    onClick={() => setExpandedRowId(isExpanded ? null : row.id)}
                                    className="h-8 px-2.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-medium inline-flex items-center gap-1"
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
                                  className="h-8 px-2.5 rounded-lg border border-zinc-200 text-xs text-zinc-700 hover:bg-zinc-50"
                                >
                                  {isExpanded ? 'Tutup' : 'Riwayat'}
                                </button>
                              ) : (
                                <span className="text-xs text-zinc-500">-</span>
                              )}
                            </td>
                          </tr>

                          {isExpanded && row.conflict && (
                            <tr className="bg-[#FAFAFB]">
                              <td colSpan={6} className="p-4">
                                <div className="bg-white rounded-xl border border-zinc-200 p-4 space-y-3">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex items-center gap-2">
                                      <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded-md bg-[#18181B] text-white">
                                        {row.conflict.conflict_code}
                                      </span>
                                      <span className="text-xs font-semibold text-zinc-950">
                                        Perbandingan Data Lintas-OPD
                                      </span>
                                    </div>
                                    <span className="font-mono sk-tabular text-[11px] font-medium text-[#0369A1] bg-[#F0F9FF] px-2.5 py-0.5 rounded-md border border-[#BAE6FD]">
                                      Kemiripan AI: {Math.round(row.conflict.similarity_score * 100)}%
                                    </span>
                                  </div>

                                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="p-3 rounded-lg bg-[#FAFAFB] border border-zinc-200/80 space-y-1">
                                      <div className="text-xs font-semibold text-zinc-950">
                                        {String(row.conflict.record_a?.agency || row.conflict.agency_a_code)}
                                      </div>
                                      {Object.entries(row.conflict.record_a || {})
                                        .filter(([k]) => k !== 'agency' && k !== 'entity_name_demo')
                                        .map(([k, v]) => (
                                          <div key={k} className="flex justify-between gap-2 text-xs">
                                            <span className="text-zinc-600">{k.replace(/_/g, ' ')}</span>
                                            <span className="font-medium text-zinc-900 text-right">
                                              {String(v)}
                                            </span>
                                          </div>
                                        ))}
                                    </div>
                                    <div className="p-3 rounded-lg bg-[#FAFAFB] border border-zinc-200/80 space-y-1">
                                      <div className="text-xs font-semibold text-zinc-950">
                                        {String(row.conflict.record_b?.agency || row.conflict.agency_b_code)}
                                      </div>
                                      {Object.entries(row.conflict.record_b || {})
                                        .filter(([k]) => k !== 'agency' && k !== 'entity_name_demo')
                                        .map(([k, v]) => (
                                          <div key={k} className="flex justify-between gap-2 text-xs">
                                            <span className="text-zinc-600">{k.replace(/_/g, ' ')}</span>
                                            <span className="font-medium text-zinc-900 text-right">
                                              {String(v)}
                                            </span>
                                          </div>
                                        ))}
                                    </div>
                                  </div>

                                  {row.conflict.ai_explanation && (
                                    <div className="text-xs text-zinc-800 bg-[#F0F9FF] border border-[#BAE6FD] rounded-lg px-3 py-2">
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
                                        className="flex-1 h-9 px-3 rounded-lg border border-zinc-200 text-xs text-zinc-900 placeholder:text-zinc-500"
                                      />
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => handleResolveConflict(row.conflict!, 'VERIFIED_SYNCED')}
                                          disabled={busyConflictId === row.conflict.id}
                                          className="h-9 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1"
                                        >
                                          <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5" />
                                          <span>Sinkronkan</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleResolveConflict(row.conflict!, 'SENT_TO_OPD')}
                                          disabled={busyConflictId === row.conflict.id}
                                          className="h-9 px-3 rounded-lg bg-[#0369A1] hover:bg-[#075985] text-white text-xs font-medium inline-flex items-center gap-1"
                                        >
                                          <Send aria-hidden="true" className="w-3.5 h-3.5" />
                                          <span>Kirim ke OPD</span>
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => handleResolveConflict(row.conflict!, 'DISMISSED')}
                                          disabled={busyConflictId === row.conflict.id}
                                          className="h-9 px-3 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-medium inline-flex items-center gap-1"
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
                    <tr className="bg-[#FAFAFB] border-b border-zinc-200/80 font-mono text-[11px] uppercase tracking-wide text-zinc-600">
                      <th scope="col" className="py-3 px-4 font-medium">Kecamatan</th>
                      <th scope="col" className="py-3 px-4 font-medium">Dinas PU</th>
                      <th scope="col" className="py-3 px-4 font-medium">DLH</th>
                      <th scope="col" className="py-3 px-4 font-medium">Dinkes</th>
                      <th scope="col" className="py-3 px-4 font-medium">Dinsos</th>
                      <th scope="col" className="py-3 px-4 font-medium text-right">Prioritas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {filteredRecords.map((row) => (
                      <tr key={row.id} className="hover:bg-zinc-50/80 transition-colors">
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="font-medium text-zinc-950">{row.entity_name}</div>
                          <div className="font-mono sk-tabular text-[11px] text-zinc-600">
                            BPS {row.kecamatan_code}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-zinc-700">{row.pu_summary}</td>
                        <td className="py-3.5 px-4 text-zinc-700">{row.dlh_summary}</td>
                        <td className="py-3.5 px-4 text-zinc-700">{row.dinkes_summary}</td>
                        <td className="py-3.5 px-4 text-zinc-700">{row.dinsos_summary}</td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {row.risk_level === 'BELUM' ? (
                              <span className="text-xs text-zinc-600">Belum ada data</span>
                            ) : (
                              <span
                                className={`font-mono sk-tabular text-[11px] font-medium px-2.5 py-0.5 rounded-full ${
                                  RISK_LEVEL_BADGE[row.risk_level || 'SEDANG'] ||
                                  'bg-zinc-100 text-zinc-800'
                                }`}
                              >
                                {row.compound_risk_score} ({formatHumanLabel(row.risk_level)})
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => onJumpTab('map')}
                              className="h-8 px-2.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-medium inline-flex items-center gap-1"
                            >
                              <MapPin aria-hidden="true" className="w-3 h-3 text-[#0369A1]" />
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
                    <tr className="bg-[#FAFAFB] border-b border-zinc-200/80 font-mono text-[11px] uppercase tracking-wide text-zinc-600">
                      <th scope="col" className="py-3 px-4 font-medium">NIK</th>
                      <th scope="col" className="py-3 px-4 font-medium">Nama Lengkap</th>
                      <th scope="col" className="py-3 px-4 font-medium">Wilayah</th>
                      <th scope="col" className="py-3 px-4 font-medium">Status SIAK</th>
                      <th scope="col" className="py-3 px-4 font-medium">Dokumen</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {filteredRecords.map((row) => (
                      <tr key={row.id} className="hover:bg-zinc-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono sk-tabular text-zinc-700">{row.entity_id}</td>
                        <td className="py-3.5 px-4 font-medium text-zinc-950">{row.entity_name}</td>
                        <td className="py-3.5 px-4">
                          <span className="text-zinc-900">Kec. {row.kecamatan_name}</span>
                          <span className="text-zinc-600">, Kel. {row.kelurahan_name}</span>
                        </td>
                        <td className="py-3.5 px-4">{renderCapilStatusText(row.status_label)}</td>
                        <td className="py-3.5 px-4 text-zinc-600">{row.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {effectiveAgency === 'DINSOS' && (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#FAFAFB] border-b border-zinc-200/80 font-mono text-[11px] uppercase tracking-wide text-zinc-600">
                      <th scope="col" className="py-3 px-4 font-medium">NIK</th>
                      <th scope="col" className="py-3 px-4 font-medium">Nama Kepala KK</th>
                      <th scope="col" className="py-3 px-4 font-medium">Wilayah</th>
                      <th scope="col" className="py-3 px-4 font-medium">Program DTSEN</th>
                      <th scope="col" className="py-3 px-4 font-medium">Status</th>
                      <th scope="col" className="py-3 px-4 font-medium text-right">Cek Silang</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {filteredRecords.map((row) => (
                      <tr key={row.id} className="hover:bg-zinc-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono sk-tabular text-zinc-700">{row.entity_id}</td>
                        <td className="py-3.5 px-4 font-medium text-zinc-950">{row.entity_name}</td>
                        <td className="py-3.5 px-4">
                          <span className="text-zinc-900">Kec. {row.kecamatan_name}</span>
                          <span className="text-zinc-600">, Kel. {row.kelurahan_name}</span>
                        </td>
                        <td className="py-3.5 px-4 text-zinc-800">{row.indicator_name}</td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-medium ${
                              (row.status_label || '').toUpperCase().includes('NONAKTIF') ||
                              (row.status_label || '').toUpperCase().includes('DIGABUNGKAN')
                                ? 'bg-zinc-100 text-zinc-700'
                                : 'bg-[#F0F9FF] text-[#0369A1]'
                            }`}
                          >
                            {row.status_label}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {row.conflict?.resolution_status === 'OPEN' ? (
                            <button
                              type="button"
                              onClick={() => onSelectAgency('ALL')}
                              className="h-8 px-2.5 rounded-lg bg-[#FFF1F2] hover:bg-rose-100 text-[#9F1239] text-xs font-medium"
                            >
                              {row.conflict.conflict_type === 'STATUS_MISMATCH'
                                ? 'Lihat Konflik'
                                : 'Lihat Duplikat'}
                            </button>
                          ) : row.conflict ? (
                            <span className="text-xs font-medium text-[#065F46]">Tersinkron</span>
                          ) : (
                            <span className="text-xs text-zinc-600">Sesuai</span>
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
                    <tr className="bg-[#FAFAFB] border-b border-zinc-200/80 font-mono text-[11px] uppercase tracking-wide text-zinc-600">
                      <th scope="col" className="py-3 px-4 font-medium">Puskesmas</th>
                      <th scope="col" className="py-3 px-4 font-medium">Wilayah</th>
                      <th scope="col" className="py-3 px-4 font-medium text-center">DBD</th>
                      <th scope="col" className="py-3 px-4 font-medium text-center">Diare</th>
                      <th scope="col" className="py-3 px-4 font-medium">Status</th>
                      <th scope="col" className="py-3 px-4 font-medium">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {filteredRecords.map((row) => (
                      <tr key={row.id} className="hover:bg-zinc-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-medium text-zinc-950">{row.entity_name}</td>
                        <td className="py-3.5 px-4">
                          <span className="text-zinc-900">Kec. {row.kecamatan_name}</span>
                          <span className="text-zinc-600">, Kel. {row.kelurahan_name}</span>
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono sk-tabular font-semibold text-[#9F1239]">
                          {row.metric_value ?? 0}
                        </td>
                        <td className="py-3.5 px-4 text-center font-mono sk-tabular font-medium text-[#92400E]">
                          {row.secondary_metric ?? 0}
                        </td>
                        <td className="py-3.5 px-4">{renderSeverityText(row.severity_level)}</td>
                        <td className="py-3.5 px-4 text-zinc-600 max-w-md">{row.notes}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {effectiveAgency === 'PU' && (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#FAFAFB] border-b border-zinc-200/80 font-mono text-[11px] uppercase tracking-wide text-zinc-600">
                      <th scope="col" className="py-3 px-4 font-medium">Kode Aset</th>
                      <th scope="col" className="py-3 px-4 font-medium">Ruas Drainase</th>
                      <th scope="col" className="py-3 px-4 font-medium">Wilayah</th>
                      <th scope="col" className="py-3 px-4 font-medium text-right">Panjang</th>
                      <th scope="col" className="py-3 px-4 font-medium">Kerusakan</th>
                      <th scope="col" className="py-3 px-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {filteredRecords.map((row) => (
                      <tr key={row.id} className="hover:bg-zinc-50/80 transition-colors">
                        <td className="py-3.5 px-4 font-mono sk-tabular font-medium text-[#0369A1]">
                          {row.entity_id}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-medium text-zinc-950">{row.entity_name}</div>
                          <div className="text-[11px] text-zinc-600">{row.notes}</div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="text-zinc-900">Kec. {row.kecamatan_name}</div>
                          <div className="text-[11px] text-zinc-600">Kel. {row.kelurahan_name}</div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono sk-tabular font-medium text-zinc-950">
                          {row.metric_value ?? 0} m
                        </td>
                        <td className="py-3.5 px-4">{renderSeverityText(row.severity_level)}</td>
                        <td className="py-3.5 px-4 text-zinc-700">{row.status_label}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {effectiveAgency === 'DLH' && (
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="bg-[#FAFAFB] border-b border-zinc-200/80 font-mono text-[11px] uppercase tracking-wide text-zinc-600">
                      <th scope="col" className="py-3 px-4 font-medium">Kode TPS</th>
                      <th scope="col" className="py-3 px-4 font-medium">Lokasi TPS</th>
                      <th scope="col" className="py-3 px-4 font-medium">Wilayah</th>
                      <th scope="col" className="py-3 px-4 font-medium">Kapasitas</th>
                      <th scope="col" className="py-3 px-4 font-medium">Status Angkut</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white">
                    {filteredRecords.map((row) => {
                      const pct = Math.round(row.metric_value ?? 0);
                      return (
                        <tr key={row.id} className="hover:bg-zinc-50/80 transition-colors">
                          <td className="py-3.5 px-4 font-mono sk-tabular font-medium text-zinc-900">
                            {row.entity_id}
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-zinc-950">{row.entity_name}</div>
                            <div className="text-[11px] text-zinc-600">{row.notes}</div>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <div className="text-zinc-900">Kec. {row.kecamatan_name}</div>
                            <div className="text-[11px] text-zinc-600">Kel. {row.kelurahan_name}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-mono sk-tabular font-medium text-zinc-900">
                                {pct}%
                              </span>
                              <div className="w-16 h-1.5 rounded-full bg-zinc-200 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    pct >= 90
                                      ? 'bg-[#BE123C]'
                                      : pct >= 75
                                        ? 'bg-[#D97706]'
                                        : 'bg-[#18181B]'
                                  }`}
                                  style={{ width: `${Math.min(100, pct)}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 text-zinc-700">{row.status_label}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {filteredRecords.length === 0 && (
                <div className="py-12 px-4 text-center space-y-2.5">
                  <p className="text-xs font-medium text-zinc-700">
                    Tidak ada baris yang cocok dengan filter atau kata kunci saat ini.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setBucketFilter('ALL');
                      setKecamatanFilter(null);
                      setSearchQuery('');
                    }}
                    className="h-8 px-3 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-900 hover:bg-zinc-50"
                  >
                    Tampilkan Semua Baris
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>
      ) : null}

      {/* 6. Technical Wilayah / GPS Anomalies */}
      {openOtherConflicts.length > 0 &&
        (effectiveAgency === 'WILAYAH' || effectiveAgency === 'PU' || effectiveAgency === 'DLH') && (
          <section
            aria-label="Anomali standar wilayah dan GPS"
            className="rounded-xl bg-[#FFFBEB] border border-amber-200 p-4 space-y-2.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-[#92400E] flex items-center gap-1.5">
                <AlertTriangle aria-hidden="true" className="w-4 h-4 text-[#D97706]" />
                <span>Anomali Standar Wilayah / GPS Terbuka ({openOtherConflicts.length})</span>
              </h2>
              <button
                type="button"
                onClick={() => onJumpTab('map')}
                className="text-xs font-medium text-[#0369A1] hover:underline"
              >
                Buka Peta Wilayah
              </button>
            </div>
            <div className="space-y-2">
              {openOtherConflicts.map((c) => (
                <div
                  key={c.id}
                  className="bg-white rounded-lg border border-amber-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="text-xs text-zinc-800">
                    <span className="font-mono font-semibold text-[#92400E] mr-2">
                      {c.conflict_code}
                    </span>
                    {c.summary}
                  </div>
                  {canResolveThisConflict(c) && (
                    <button
                      type="button"
                      onClick={() => handleResolveConflict(c, 'VERIFIED_SYNCED')}
                      disabled={busyConflictId === c.id}
                      className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium disabled:opacity-50"
                    >
                      {busyConflictId === c.id ? 'Menyimpan...' : 'Tandai Selesai'}
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

      {/* 7. Quick AI Policy Memo Modal (Escape-closable) */}
      {memoOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-memo-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label="Tutup jendela memo kebijakan"
            onClick={() => setMemoOpen(false)}
            className="fixed inset-0 bg-zinc-950/40"
          />
          <div className="relative z-10 w-full max-w-2xl sk-tray shadow-[var(--sk-shadow-overlay)]">
            <div className="px-3.5 pt-1.5 pb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText aria-hidden="true" className="w-4 h-4 text-[#0369A1]" />
                <h2 id="quick-memo-title" className="sk-mono-label text-zinc-900">
                  MEMO KEBIJAKAN LINTAS-OPD KOTA MAKASSAR
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMemoOpen(false)}
                aria-label="Tutup memo"
                className="h-8 w-8 inline-flex items-center justify-center rounded-lg bg-white border border-zinc-200 text-zinc-600 hover:text-zinc-950"
              >
                <X aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>

            <div className="sk-tray-inner p-4 sm:p-5 space-y-3">
              {memoLoading ? (
                <div role="status" className="py-10 text-center text-xs text-zinc-600">
                  Menyusun ringkasan kebijakan dari data lintas-OPD yang tersambung...
                </div>
              ) : memoError ? (
                <div role="alert" className="space-y-3">
                  <div className="p-3 rounded-lg bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239]">
                    {memoError}
                  </div>
                  <button
                    type="button"
                    onClick={handleQuickMemo}
                    className="h-9 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : memoData ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono sk-tabular text-[11px] font-medium px-2.5 py-1 rounded-md bg-zinc-100 text-zinc-700">
                      {memoData.generated_by} ({memoData.latency_ms} ms)
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(memoData.briefing_markdown);
                          setCopiedMemo(true);
                          setTimeout(() => setCopiedMemo(false), 1800);
                        }}
                        className="h-8 px-3 rounded-lg bg-white border border-zinc-200 text-xs font-medium text-zinc-800 hover:bg-zinc-50 inline-flex items-center gap-1.5"
                      >
                        {copiedMemo ? (
                          <Check aria-hidden="true" className="w-3.5 h-3.5 text-[#059669]" />
                        ) : (
                          <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedMemo ? 'Disalin' : 'Salin Memo'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMemoOpen(false);
                          onJumpTab('map');
                        }}
                        className="h-8 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium"
                      >
                        Buka Peta
                      </button>
                    </div>
                  </div>
                  <div className="text-xs text-zinc-800 whitespace-pre-wrap leading-relaxed bg-[#FAFAFB] rounded-xl p-4 border border-zinc-200/80 max-h-[360px] overflow-y-auto">
                    {memoData.briefing_markdown}
                  </div>
                </>
              ) : null}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
