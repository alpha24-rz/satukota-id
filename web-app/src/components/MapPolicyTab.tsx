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
  KRITIS: '#BE123C',
  TINGGI: '#D97706',
  SEDANG: '#0369A1',
  RENDAH: '#059669',
  BELUM: '#52525B',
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
      const color = RISK_COLOR[k.risk_level] || '#0369A1';
      const circle = L.circle([k.lat, k.lng], {
        radius: Math.max(550, Math.min(1650, 450 + k.compound_risk_score * 12)),
        color,
        fillColor: color,
        fillOpacity: k.is_compound_zone ? 0.32 : 0.14,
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
    <div className="space-y-4">
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-zinc-950">
            Peta Wilayah &amp; Memo Kebijakan
          </h1>
          <p className="text-xs text-zinc-600">
            Sebaran 15 kecamatan Kota Makassar dari Dinas PU, DLH, Dinkes, Dinsos, dan Disdukcapil.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {pendingAgencies.length > 0 && (
            <button
              type="button"
              onClick={() => onConnectAgency(pendingAgencies[0].code)}
              className="h-9 px-3 rounded-lg bg-white hover:bg-zinc-50 border border-zinc-200 text-zinc-800 text-xs font-medium"
            >
              Sambungkan {pendingAgencies[0].short_name}
            </button>
          )}
          <button
            type="button"
            onClick={handleGenerateBriefing}
            disabled={loadingBriefing}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium transition-colors disabled:opacity-50"
          >
            <FileText aria-hidden="true" className="w-3.5 h-3.5" />
            <span>{loadingBriefing ? 'Menyusun Memo...' : 'Buat Memo Kebijakan AI'}</span>
          </button>
        </div>
      </section>

      {briefingError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239] flex flex-wrap items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
            {briefingError}
          </span>
          <button
            type="button"
            onClick={handleGenerateBriefing}
            className="h-8 px-3 rounded-lg bg-[#BE123C] text-white font-medium"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {briefing && (
        <section aria-label="Hasil Memo Kebijakan AI" className="sk-tray">
          <div className="px-3 pt-1 pb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="sk-mono-label text-zinc-900">MEMO KEBIJAKAN LINTAS-OPD</h2>
              <span className="font-mono sk-tabular text-[11px] px-2 py-0.5 rounded-md bg-white border border-zinc-200 text-zinc-600">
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
              className="h-7 px-2.5 rounded-md bg-white border border-zinc-200 text-xs font-medium text-zinc-800 hover:bg-zinc-50 inline-flex items-center gap-1"
            >
              {copiedMemo ? (
                <Check aria-hidden="true" className="w-3.5 h-3.5 text-[#059669]" />
              ) : (
                <Copy aria-hidden="true" className="w-3.5 h-3.5" />
              )}
              <span>{copiedMemo ? 'Disalin' : 'Salin'}</span>
            </button>
          </div>
          <div className="sk-tray-inner p-4 text-xs text-zinc-800 whitespace-pre-wrap leading-relaxed max-h-[300px] overflow-y-auto">
            {briefing.briefing_markdown}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        <section aria-label="Peta spasial 15 kecamatan" className="lg:col-span-7 sk-tray flex flex-col">
          <div className="px-3 pt-1 pb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="sk-mono-label flex items-center gap-1.5">
              <MapPin aria-hidden="true" className="w-3.5 h-3.5 text-[#0369A1]" />
              <span>PETA RISIKO 15 KECAMATAN</span>
            </h2>
            <div className="flex items-center gap-3 text-[11px] text-zinc-600">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#BE123C]" /> Kritis
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#D97706]" /> Tinggi
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="w-2 h-2 rounded-full bg-[#0369A1]" /> Sedang
              </span>
            </div>
          </div>

          <div className="sk-tray-inner overflow-hidden flex-1 flex flex-col">
            <div
              ref={mapElRef}
              className="w-full h-[360px] sm:h-[380px]"
              aria-label="Peta interaktif 15 kecamatan Kota Makassar"
            />

            {selectedKec && (
              <div className="p-4 bg-[#FAFAFB] border-t border-zinc-200/80 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-sm text-zinc-950">
                      Kec. {selectedKec.kecamatan_name}
                    </h3>
                    <span className="text-xs text-zinc-600">
                      (
                      {selectedKec.connected_opds.length > 0
                        ? selectedKec.connected_opds.join(', ')
                        : 'Belum ada OPD tersambung'}
                      )
                    </span>
                  </div>
                  <span
                    className="font-mono sk-tabular text-[11px] font-medium px-2.5 py-0.5 rounded-full text-white"
                    style={{ backgroundColor: RISK_COLOR[selectedKec.risk_level] || '#52525B' }}
                  >
                    {selectedKec.risk_level === 'BELUM'
                      ? 'Belum ada data'
                      : `Risiko ${selectedKec.compound_risk_score} (${selectedKec.risk_level})`}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-zinc-700">
                  <div className="bg-white rounded-lg p-2.5 border border-zinc-200/80">
                    <strong className="text-zinc-950 block mb-0.5">Dinas PU</strong>
                    {selectedKec.summaries.PU}
                  </div>
                  <div className="bg-white rounded-lg p-2.5 border border-zinc-200/80">
                    <strong className="text-zinc-950 block mb-0.5">DLH</strong>
                    {selectedKec.summaries.DLH}
                  </div>
                  <div className="bg-white rounded-lg p-2.5 border border-zinc-200/80">
                    <strong className="text-zinc-950 block mb-0.5">Dinas Kesehatan</strong>
                    {selectedKec.summaries.DINKES}
                  </div>
                  <div className="bg-white rounded-lg p-2.5 border border-zinc-200/80">
                    <strong className="text-zinc-950 block mb-0.5">Dinsos / Disdukcapil</strong>
                    {selectedKec.summaries.SOCIAL}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        <div className="lg:col-span-5 flex flex-col gap-3.5">
          <section aria-label="Pencarian semantik lintas OPD" className="sk-tray">
            <div className="px-3 pt-1 pb-2">
              <h2 className="sk-mono-label">PENCARIAN SEMANTIK LINTAS-OPD</h2>
            </div>

            <div className="sk-tray-inner p-4 space-y-3">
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
                    className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2"
                  />
                  <input
                    id="map-semantic-search"
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Contoh: wilayah rawan banjir, stunting, DBD..."
                    className="w-full h-9 pl-8 pr-3 rounded-lg border border-zinc-200 text-xs text-zinc-900 placeholder:text-zinc-500 bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searching}
                  className="h-9 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium disabled:opacity-50"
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
                    className="min-h-[30px] text-[11px] px-2.5 py-1 rounded-md bg-[#F6F6F7] border border-zinc-200/80 hover:bg-zinc-100 text-zinc-700 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>

              {searchError && (
                <div role="alert" className="text-xs text-[#9F1239] bg-[#FFF1F2] px-3 py-2 rounded-lg">
                  {searchError}
                </div>
              )}

              {searchResult && (
                <div className="pt-2 border-t border-zinc-100 space-y-1.5">
                  {searchResult.results.length === 0 ? (
                    <p className="text-xs text-zinc-600 py-2">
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
                              const target = currentUser.permissions.allowed_verval_views.includes(
                                'ALL'
                              )
                                ? 'ALL'
                                : currentUser.permissions.default_verval_view;
                              onJump('verval', target);
                            } else if (meta.kecamatan_code) {
                              setSelectedCode(meta.kecamatan_code);
                            }
                          }}
                          className="w-full min-h-[38px] text-left p-2.5 rounded-lg bg-[#FAFAFB] hover:bg-[#F0F9FF] border border-zinc-200/80 flex items-center justify-between gap-2 text-xs transition-colors"
                        >
                          <span className="font-medium text-zinc-900 truncate">
                            {meta.result_type === 'DATA_CONFLICT'
                              ? `${meta.conflict_code}: ${meta.summary}`
                              : `Kec. ${meta.kecamatan_name} (Risiko ${meta.compound_risk_score})`}
                          </span>
                          <span className="font-mono sk-tabular text-xs font-semibold text-[#0369A1] shrink-0">
                            {Math.round(r.score * 100)}%
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </section>

          <section aria-label="Zona prioritas intervensi lintas OPD" className="sk-tray flex-1 flex flex-col">
            <div className="px-3 pt-1 pb-2 flex items-center justify-between gap-2">
              <h2 className="sk-mono-label">ZONA PRIORITAS INTERVENSI</h2>
              <button
                type="button"
                onClick={() => onJump('verval', currentUser.permissions.default_verval_view)}
                className="text-xs font-medium text-[#0369A1] hover:underline"
              >
                Buka Tabel
              </button>
            </div>

            <div className="sk-tray-inner p-4 flex-1 space-y-2.5">
              {dashboard.budget_vs_field_gaps.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-zinc-200 bg-[#FAFAFB] text-center space-y-2.5">
                  <p className="text-xs text-zinc-600 leading-relaxed">
                    Belum ada zona prioritas karena data Dinas PU, DLH, Dinkes, atau Dinsos belum tersambung.
                  </p>
                  <button
                    type="button"
                    onClick={() => onJump('connector')}
                    className="h-8 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium"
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
                      className={`w-full text-left p-3.5 rounded-xl border transition-colors ${
                        isActive
                          ? 'bg-[#F0F9FF] border-[#7DD3FC]'
                          : 'bg-[#FAFAFB] border-zinc-200/80 hover:border-zinc-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-zinc-950">
                          Kec. {gap.kecamatan_name}
                        </span>
                        <span
                          className="font-mono sk-tabular text-[11px] font-medium px-2 py-0.5 rounded-full text-white"
                          style={{ backgroundColor: RISK_COLOR[gap.risk_level] || '#BE123C' }}
                        >
                          Skor {gap.gap_priority_score}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-600 mt-1 leading-relaxed">
                        {gap.linked_budget_issues
                          .map((i) => i.detail)
                          .slice(0, 2)
                          .join(' ')}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {gap.linked_budget_issues.map((i) => (
                          <span
                            key={i.agency}
                            className="font-mono text-[10px] font-medium px-2 py-0.5 rounded-md bg-white border border-zinc-200 text-zinc-700"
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
