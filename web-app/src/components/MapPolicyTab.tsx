import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import {
  AlertCircle,
  Check,
  Copy,
  FileText,
  MapPin,
  Search,
} from 'lucide-react';
import { api } from '../api';
import type {
  AuthUser,
  EmonevDashboardData,
  KecamatanProfile,
  SearchResponse,
  VervalAgencyCode,
} from '../types';
import type { TabKey } from './Sidebar';

interface MapPolicyTabProps {
  currentUser: AuthUser;
  dashboard: EmonevDashboardData;
  onJump: (tab: TabKey, agencyCode?: VervalAgencyCode) => void;
  onConnectAgency: (agencyCode: string) => void;
}

const RISK_COLOR: Record<string, string> = {
  KRITIS: '#B91C1C',
  TINGGI: '#C2410C',
  SEDANG: '#1D4ED8',
  RENDAH: '#047857',
  BELUM: '#475569',
};

export function MapPolicyTab({
  currentUser,
  dashboard,
  onJump,
  onConnectAgency,
}: MapPolicyTabProps) {
  const [selectedCode, setSelectedCode] = useState<string>(
    dashboard.kecamatan_profiles[0]?.kecamatan_code || '737112'
  );
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [briefing, setBriefing] = useState<{
    generated_by: string;
    briefing_markdown: string;
    latency_ms: number;
  } | null>(null);
  const [loadingBriefing, setLoadingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState<string | null>(null);
  const [copiedMemo, setCopiedMemo] = useState(false);

  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      center: [-5.142, 119.448],
      zoom: 12,
      zoomControl: true,
      scrollWheelZoom: false,
    });
    L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap &copy; CARTO',
      maxZoom: 18,
    }).addTo(map);
    const lg = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = lg;
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const lg = layerRef.current;
    if (!lg) return;
    lg.clearLayers();

    dashboard.kecamatan_profiles.forEach((k) => {
      const color = RISK_COLOR[k.risk_level] || '#1D4ED8';
      const circle = L.circle([k.lat, k.lng], {
        radius: Math.max(550, Math.min(1650, 450 + k.compound_risk_score * 12)),
        color,
        fillColor: color,
        fillOpacity: k.is_compound_zone ? 0.36 : 0.16,
        weight: k.kecamatan_code === selectedCode ? 3 : 1.5,
      });
      circle.bindTooltip(
        k.risk_level === 'BELUM'
          ? `<div style="font-size:12px"><strong>Kec. ${k.kecamatan_name}</strong><br/>Belum ada data OPD tersambung</div>`
          : `<div style="font-size:12px"><strong>Kec. ${k.kecamatan_name}</strong><br/>Skor Risiko: <b>${k.compound_risk_score}</b> (${k.risk_level})<br/>OPD: ${k.connected_opds.join(', ')}</div>`,
        { sticky: true }
      );
      circle.on('click', () => setSelectedCode(k.kecamatan_code));
      circle.addTo(lg);
    });
  }, [dashboard, selectedCode]);

  const selectedKec: KecamatanProfile | undefined =
    dashboard.kecamatan_profiles.find((k) => k.kecamatan_code === selectedCode) ||
    dashboard.kecamatan_profiles[0];

  const handleGenerateBriefing = async () => {
    setLoadingBriefing(true);
    setBriefingError(null);
    try {
      const res = await api.generatePolicyBriefing(dashboard.tahun);
      setBriefing(res);
    } catch (err) {
      setBriefingError(
        err instanceof Error
          ? `Gagal menyusun Memo Kebijakan AI (${err.message}).`
          : 'Gagal menyusun Memo Kebijakan AI.'
      );
    } finally {
      setLoadingBriefing(false);
    }
  };

  const runSearch = async (text: string) => {
    const q = text.trim();
    if (q.length < 2) {
      setSearchError('Ketik minimal 2 huruf untuk mencari data lintas-OPD.');
      return;
    }
    setQuery(q);
    setSearching(true);
    setSearchError(null);
    try {
      const res = await api.semanticSearch(q, 4);
      setSearchResult(res);
    } catch (err) {
      setSearchError(
        err instanceof Error
          ? `Pencarian semantik gagal (${err.message}).`
          : 'Pencarian semantik gagal dijalankan.'
      );
    } finally {
      setSearching(false);
    }
  };

  const pendingAgencies = dashboard.agencies.filter(
    (a) =>
      a.sync_status === 'PENDING_SYNC' &&
      currentUser.permissions.allowed_upload_agencies.includes(a.code)
  );

  return (
    <div className="space-y-5">
      {/* Executive Memo Header Strip */}
      <section className="sk-panel p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-l-4 border-l-[#2563EB]">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-sm font-bold text-slate-900">
            Ringkasan Spasial 15 Kecamatan &amp; Memo Kebijakan Pimpinan
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Menyatukan hasil verval DTSEN, surveilans stunting dan DBD Dinkes, drainase PU, serta beban TPS DLH untuk rapat koordinasi pimpinan lintas-OPD.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pendingAgencies.length > 0 && (
            <button
              type="button"
              onClick={() => onConnectAgency(pendingAgencies[0].code)}
              className="min-h-[44px] px-3.5 py-2 rounded-md bg-[#FFFBEB] hover:bg-amber-100 border border-amber-300 text-[#92400E] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              Sambungkan {pendingAgencies[0].short_name}
            </button>
          )}
          <button
            type="button"
            onClick={handleGenerateBriefing}
            disabled={loadingBriefing}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E3A8A] text-white text-xs font-bold transition-colors disabled:opacity-50"
          >
            <FileText aria-hidden="true" className="w-4 h-4" />
            <span>{loadingBriefing ? 'Menyusun Memo Kebijakan...' : 'Buat Memo Kebijakan AI'}</span>
          </button>
        </div>
      </section>

      {briefingError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-md bg-[#FFE4E6] border border-rose-300 text-xs text-[#9F1239] flex flex-wrap items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
            {briefingError}
          </span>
          <button
            type="button"
            onClick={handleGenerateBriefing}
            className="px-3 py-1.5 rounded-md bg-[#B91C1C] text-white font-semibold"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Generated Executive Memo Output */}
      {briefing && (
        <section
          aria-label="Hasil Memo Kebijakan AI"
          className="rounded-lg bg-[#EFF6FF] border border-[#2563EB]/40 p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <FileText aria-hidden="true" className="w-4 h-4 text-[#1D4ED8]" />
              <h3 className="text-xs font-bold text-slate-900">
                Memo Kebijakan Lintas-OPD Kota Makassar
              </h3>
              <span className="sk-tabular text-xs font-medium px-2 py-0.5 rounded bg-white text-[#1E40AF] border border-blue-200">
                {briefing.generated_by} ({briefing.latency_ms} ms)
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(briefing.briefing_markdown);
                setCopiedMemo(true);
                setTimeout(() => setCopiedMemo(false), 1800);
              }}
              className="min-h-[36px] px-3 py-1 rounded-md bg-white border border-blue-300 text-xs font-semibold text-[#1E40AF] hover:bg-blue-100 inline-flex items-center gap-1.5"
            >
              {copiedMemo ? (
                <Check aria-hidden="true" className="w-3.5 h-3.5" />
              ) : (
                <Copy aria-hidden="true" className="w-3.5 h-3.5" />
              )}
              <span>{copiedMemo ? 'Disalin' : 'Salin Memo'}</span>
            </button>
          </div>
          <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed bg-white rounded-md p-4 border border-blue-200 max-h-[300px] overflow-y-auto">
            {briefing.briefing_markdown}
          </div>
        </section>
      )}

      {/* Main 2-Column Layout: Map + Cross-OPD Insights & Search */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Clean Makassar Map + Selected Kecamatan Breakdown */}
        <section className="lg:col-span-7 sk-panel overflow-hidden flex flex-col">
          <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--sk-border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <MapPin aria-hidden="true" className="w-4 h-4 text-[#2563EB]" />
              <span>Peta Risiko &amp; Verval 15 Kecamatan</span>
            </h2>
            <div className="flex items-center gap-3 text-xs text-slate-700">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-[#B91C1C]" /> Kritis
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-[#C2410C]" /> Tinggi
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full bg-[#1D4ED8]" /> Sedang
              </span>
            </div>
          </div>

          <div ref={mapElRef} className="w-full h-[360px] sm:h-[380px]" aria-label="Peta interaktif 15 kecamatan Kota Makassar" />

          {selectedKec && (
            <div className="p-4 bg-[var(--sk-surface-muted)] border-t border-[var(--sk-border)] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-bold text-sm text-slate-900">
                    Kec. {selectedKec.kecamatan_name}
                  </h3>
                  <span className="text-xs text-slate-600">
                    ({selectedKec.connected_opds.length > 0 ? selectedKec.connected_opds.join(', ') : 'Belum ada OPD tersambung'})
                  </span>
                </div>
                <span
                  className="sk-tabular text-xs font-bold px-2.5 py-0.5 rounded text-white"
                  style={{ backgroundColor: RISK_COLOR[selectedKec.risk_level] || '#475569' }}
                >
                  {selectedKec.risk_level === 'BELUM'
                    ? 'Belum ada data'
                    : `Risiko ${selectedKec.compound_risk_score} (${selectedKec.risk_level})`}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700">
                <div className="bg-white rounded-md p-2.5 border border-[var(--sk-border)]">
                  <strong className="text-slate-900 block mb-0.5">Dinas PU:</strong>
                  {selectedKec.summaries.PU}
                </div>
                <div className="bg-white rounded-md p-2.5 border border-[var(--sk-border)]">
                  <strong className="text-slate-900 block mb-0.5">DLH:</strong>
                  {selectedKec.summaries.DLH}
                </div>
                <div className="bg-white rounded-md p-2.5 border border-[var(--sk-border)]">
                  <strong className="text-slate-900 block mb-0.5">Dinas Kesehatan:</strong>
                  {selectedKec.summaries.DINKES}
                </div>
                <div className="bg-white rounded-md p-2.5 border border-[var(--sk-border)]">
                  <strong className="text-slate-900 block mb-0.5">Dinsos / Disdukcapil:</strong>
                  {selectedKec.summaries.SOCIAL}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right: Semantic Search + Top Cross-OPD Priority Zones */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Cross-OPD AI Search */}
          <section className="sk-panel p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Pencarian Semantik Lintas-OPD</h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(query);
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <label htmlFor="map-semantic-search" className="sr-only">
                  Kata kunci pencarian lintas OPD Kota Makassar
                </label>
                <Search
                  aria-hidden="true"
                  className="w-4 h-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2"
                />
                <input
                  id="map-semantic-search"
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Contoh: wilayah rawan banjir, stunting, DBD..."
                  className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-md border border-[var(--sk-border)] text-xs text-slate-900 placeholder:text-slate-600 bg-white"
                />
              </div>
              <button
                type="submit"
                disabled={searching}
                className="min-h-[42px] px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold disabled:opacity-50"
              >
                {searching ? 'Mencari...' : 'Cari'}
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {[
                'Kecamatan rawan drainase, sampah, dan DBD',
                'Konflik bansos DTSEN Dinsos dan Disdukcapil',
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => runSearch(q)}
                  className="min-h-[34px] text-xs px-2.5 py-1 rounded-md bg-slate-100 hover:bg-[#EFF6FF] text-slate-700 hover:text-[#1E40AF] transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>

            {searchError && (
              <div role="alert" className="text-xs text-[#9F1239] bg-[#FFE4E6] px-3 py-2 rounded-md">
                {searchError}
              </div>
            )}

            {searchResult && (
              <div className="pt-2 border-t border-[var(--sk-border-subtle)] space-y-1.5">
                {searchResult.results.length === 0 ? (
                  <p className="text-xs text-slate-600 py-2">
                    Tidak ditemukan kecocokan untuk kata kunci tersebut.
                  </p>
                ) : (
                  searchResult.results.map((r) => {
                    const meta = r.metadata as Record<string, string>;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => {
                          if (meta.result_type === 'DATA_CONFLICT') {
                            const target = currentUser.permissions.allowed_verval_views.includes('ALL')
                              ? 'ALL'
                              : currentUser.permissions.default_verval_view;
                            onJump('verval', target);
                          } else if (meta.kecamatan_code) {
                            setSelectedCode(meta.kecamatan_code);
                          }
                        }}
                        className="w-full min-h-[42px] text-left p-2.5 rounded-md bg-[var(--sk-surface-muted)] hover:bg-[#EFF6FF] border border-[var(--sk-border)] flex items-center justify-between gap-2 text-xs transition-colors"
                      >
                        <span className="font-medium text-slate-900 truncate">
                          {meta.result_type === 'DATA_CONFLICT'
                            ? `${meta.conflict_code}: ${meta.summary}`
                            : `Kec. ${meta.kecamatan_name} (Risiko ${meta.compound_risk_score})`}
                        </span>
                        <span className="font-mono sk-tabular text-xs font-bold text-[#1D4ED8] shrink-0">
                          {Math.round(r.score * 100)}%
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </section>

          {/* Top 3 Priority Cross-OPD Zones */}
          <section className="sk-panel p-4 sm:p-5 flex-1 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">
                Zona Prioritas Intervensi Lintas-OPD
              </h2>
              <button
                type="button"
                onClick={() => onJump('verval', currentUser.permissions.default_verval_view)}
                className="min-h-[34px] px-2.5 py-1 rounded-md text-xs font-semibold text-[#1D4ED8] hover:bg-[#EFF6FF]"
              >
                Buka Tabel Verval
              </button>
            </div>
            <div className="space-y-2.5">
              {dashboard.budget_vs_field_gaps.length === 0 ? (
                <div className="p-5 rounded-md border border-dashed border-[var(--sk-border)] bg-[var(--sk-surface-muted)] text-center space-y-2.5">
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Belum ada zona prioritas lintas-OPD karena data Dinas PU, DLH, Dinkes, atau Dinsos belum tersambung.
                  </p>
                  <button
                    type="button"
                    onClick={() => onJump('connector')}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold"
                  >
                    Sambungkan Data OPD
                  </button>
                </div>
              ) : (
                dashboard.budget_vs_field_gaps.slice(0, 3).map((gap) => {
                  const isActive = selectedCode === gap.kecamatan_code;
                  return (
                    <button
                      key={gap.kecamatan_code}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setSelectedCode(gap.kecamatan_code)}
                      className={`w-full text-left p-3.5 rounded-md border transition-colors ${
                        isActive
                          ? 'bg-[#EFF6FF] border-[#2563EB]'
                          : 'bg-[var(--sk-surface-muted)] border-[var(--sk-border)] hover:border-[#2563EB]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900">
                          Kec. {gap.kecamatan_name}
                        </span>
                        <span
                          className="sk-tabular text-[11px] font-bold px-2 py-0.5 rounded text-white"
                          style={{ backgroundColor: RISK_COLOR[gap.risk_level] || '#B91C1C' }}
                        >
                          Skor {gap.gap_priority_score}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                        {gap.linked_budget_issues.map((i) => i.detail).slice(0, 2).join(' ')}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {gap.linked_budget_issues.map((i) => (
                          <span
                            key={i.agency}
                            className="text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-blue-200 text-[#1E40AF]"
                          >
                            {i.agency}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
