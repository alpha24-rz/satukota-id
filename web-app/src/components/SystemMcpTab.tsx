import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  Copy,
  KeyRound,
  Play,
  Plug,
  Terminal,
} from 'lucide-react';
import { api } from '../api';
import type {
  AIMetricsResponse,
  AuditLogItem,
  ExchangeSimulationResponse,
  McpCallLogItem,
  McpCallResponse,
  McpManifestResponse,
} from '../types';

interface SystemMcpTabProps {
  refreshKey: number;
  onMutated: () => void;
}

const DEFAULT_ARGS: Record<string, Record<string, unknown>> = {
  list_makassar_agencies: { sync_status: 'ALL' },
  get_emonev_summary: { tahun: 2026 },
  map_opd_schema: { agency_code: 'DINSOS', use_sample: true },
  sync_opd_dataset: { agency_code: 'DINSOS' },
  get_kecamatan_360: { kecamatan: 'Manggalaa' },
  detect_budget_vs_field_gaps: { min_risk_score: 60 },
  list_cross_opd_conflicts: { status: 'OPEN' },
  resolve_data_conflict: {
    conflict_id: 1,
    resolution_status: 'VERIFIED_SYNCED',
    steward_note: 'Diverifikasi lewat SATUKOTA MCP.',
  },
  exchange_agency_data: {
    consumer_agency: 'DINSOS',
    provider_agency: 'DISDUKCAPIL',
    limit: 4,
  },
  generate_executive_briefing: { tahun: 2026 },
};

export function SystemMcpTab({ refreshKey, onMutated }: SystemMcpTabProps) {
  const [subTab, setSubTab] = useState<'mcp' | 'gateway' | 'colab'>('mcp');

  // MCP state
  const [manifest, setManifest] = useState<McpManifestResponse | null>(null);
  const [mcpLogs, setMcpLogs] = useState<McpCallLogItem[]>([]);
  const [selectedTool, setSelectedTool] = useState('detect_budget_vs_field_gaps');
  const [argsText, setArgsText] = useState(
    JSON.stringify(DEFAULT_ARGS.detect_budget_vs_field_gaps, null, 2)
  );
  const [mcpResult, setMcpResult] = useState<McpCallResponse | null>(null);
  const [mcpError, setMcpError] = useState<string | null>(null);
  const [runningMcp, setRunningMcp] = useState(false);
  const [copiedCfg, setCopiedCfg] = useState(false);

  // API Gateway state
  const [simResult, setSimResult] = useState<ExchangeSimulationResponse | null>(null);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [simulating, setSimulating] = useState(false);

  // Colab AI state
  const [aiMetrics, setAiMetrics] = useState<AIMetricsResponse | null>(null);
  const [colabUrl, setColabUrl] = useState('');
  const [colabError, setColabError] = useState<string | null>(null);
  const [savingUrl, setSavingUrl] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAll = async () => {
    try {
      const [man, logs, audits, metrics] = await Promise.all([
        api.getMcpManifest(),
        api.getMcpLogs(10),
        api.getAuditLogs(15),
        api.getAIMetrics(),
      ]);
      setManifest(man);
      setMcpLogs(logs);
      setAuditLogs(audits);
      setAiMetrics(metrics);
      setColabUrl((prev) => (prev ? prev : metrics.status.colab_url || ''));
      setLoadError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? `Sebagian data MCP/keamanan gagal dimuat (${err.message}).`
          : 'Sebagian data MCP/keamanan gagal dimuat.'
      );
    }
  };

  useEffect(() => {
    loadAll();
  }, [refreshKey]);

  const handleSelectTool = (name: string) => {
    setSelectedTool(name);
    setArgsText(JSON.stringify(DEFAULT_ARGS[name] ?? {}, null, 2));
    setMcpError(null);
  };

  const handleRunMcp = async () => {
    setRunningMcp(true);
    setMcpError(null);
    try {
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(argsText || '{}');
      } catch {
        setMcpError('Format JSON argumen tidak valid. Periksa tanda kutip dan kurung kurawal.');
        return;
      }
      const res = await api.callMcpTool(selectedTool, parsed, 'WEB_MCP_INSPECTOR');
      setMcpResult(res);
      api.getMcpLogs(10).then(setMcpLogs).catch(() => {});
      if (selectedTool === 'sync_opd_dataset' || selectedTool === 'resolve_data_conflict') {
        onMutated();
      }
    } catch (err) {
      setMcpError(
        err instanceof Error
          ? `Gagal menjalankan MCP tool: ${err.message}`
          : 'Gagal menjalankan MCP tool.'
      );
    } finally {
      setRunningMcp(false);
    }
  };

  const handleRunGateway = async (consumer: string, provider: string) => {
    setSimulating(true);
    setGatewayError(null);
    try {
      const res = await api.simulateExchange({
        consumer_agency: consumer,
        provider_agency: provider,
        limit: 4,
      });
      setSimResult(res);
      api.getAuditLogs(15).then(setAuditLogs).catch(() => {});
    } catch (err) {
      setGatewayError(
        err instanceof Error
          ? `Simulasi API Gateway gagal: ${err.message}`
          : 'Simulasi API Gateway gagal.'
      );
    } finally {
      setSimulating(false);
    }
  };

  const handleSaveColab = async (url: string) => {
    setSavingUrl(true);
    setColabError(null);
    try {
      await api.setColabUrl(url);
      setColabUrl(url);
      await loadAll();
      onMutated();
    } catch (err) {
      setColabError(
        err instanceof Error
          ? `Gagal menyimpan konfigurasi URL Colab: ${err.message}`
          : 'Gagal menyimpan konfigurasi URL Colab.'
      );
    } finally {
      setSavingUrl(false);
    }
  };

  const currentTool = manifest?.tools.find((t) => t.name === selectedTool);
  const m = aiMetrics?.metrics;
  const status = aiMetrics?.status;

  return (
    <div className="space-y-5">
      {/* Accessible 3-Segment Sub-Navigation */}
      <div
        role="tablist"
        aria-label="Submenu MCP dan Keamanan"
        className="inline-flex flex-wrap bg-white p-1 rounded-lg border border-[var(--sk-border)] gap-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'mcp'}
          onClick={() => setSubTab('mcp')}
          className={`min-h-[40px] px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-2 transition-colors ${
            subTab === 'mcp'
              ? 'bg-[#1E3A8A] text-[#FACC15]'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Plug aria-hidden="true" className="w-3.5 h-3.5" />
          <span>MCP Server (10 Tools)</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'gateway'}
          onClick={() => setSubTab('gateway')}
          className={`min-h-[40px] px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-2 transition-colors ${
            subTab === 'gateway'
              ? 'bg-[#1E3A8A] text-[#FACC15]'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <KeyRound aria-hidden="true" className="w-3.5 h-3.5" />
          <span>API Gateway (UU PDP)</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === 'colab'}
          onClick={() => setSubTab('colab')}
          className={`min-h-[40px] px-4 py-2 rounded-md text-xs font-semibold flex items-center gap-2 transition-colors ${
            subTab === 'colab'
              ? 'bg-[#1E3A8A] text-[#FACC15]'
              : 'text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Cloud aria-hidden="true" className="w-3.5 h-3.5" />
          <span>Google Colab AI &amp; Metrik</span>
        </button>
      </div>

      {loadError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-md bg-[#FFE4E6] border border-rose-300 text-xs text-[#9F1239] flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={loadAll}
            className="px-3 py-1.5 rounded-md bg-[#B91C1C] text-white font-semibold"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {/* SUB-TAB 1: MCP SERVER INSPECTOR */}
      {subTab === 'mcp' && (
        <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-4 sk-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--sk-border-subtle)] flex items-center justify-between">
              <h2 className="text-xs font-bold text-slate-900">Pilih MCP Tool</h2>
              <span className="text-xs text-[#047857] font-semibold">MCP SDK v2</span>
            </div>
            <div className="divide-y divide-[var(--sk-border-subtle)]">
              {manifest?.tools.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  aria-pressed={selectedTool === t.name}
                  onClick={() => handleSelectTool(t.name)}
                  className={`w-full min-h-[42px] text-left px-4 py-2.5 transition-colors ${
                    selectedTool === t.name
                      ? 'bg-[#EFF6FF] text-[#1E40AF] font-semibold border-l-4 border-l-[#2563EB]'
                      : 'text-slate-800 hover:bg-slate-50 border-l-4 border-l-transparent'
                  }`}
                >
                  <div className="font-mono text-xs">{t.name}</div>
                </button>
              ))}
            </div>
          </section>

          <div className="lg:col-span-8 space-y-4">
            <section className="sk-panel p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-mono text-sm font-bold text-[#1D4ED8]">{selectedTool}</h2>
                  <p className="text-xs text-slate-600 mt-0.5">{currentTool?.description}</p>
                </div>
                <button
                  type="button"
                  onClick={handleRunMcp}
                  disabled={runningMcp}
                  className="min-h-[42px] px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Play aria-hidden="true" className="w-3.5 h-3.5" />
                  <span>{runningMcp ? 'Menjalankan...' : 'Jalankan Tool'}</span>
                </button>
              </div>

              <div>
                <label
                  htmlFor="mcp-args-input"
                  className="text-xs font-semibold text-slate-700 block mb-1.5"
                >
                  Argumen JSON
                </label>
                <textarea
                  id="mcp-args-input"
                  rows={3}
                  value={argsText}
                  onChange={(e) => setArgsText(e.target.value)}
                  className="w-full font-mono text-xs p-3 rounded-md border border-[var(--sk-border)] bg-[var(--sk-surface-muted)] focus:bg-white text-slate-900"
                />
              </div>

              {mcpError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-md bg-[#FFE4E6] border border-rose-300 text-xs text-[#9F1239] flex items-center gap-2"
                >
                  <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
                  <span>{mcpError}</span>
                </div>
              )}

              <div className="bg-slate-950 text-slate-100 rounded-md p-4">
                <div className="flex items-center justify-between text-xs font-mono text-slate-300 pb-2 mb-2 border-b border-slate-800">
                  <span className="flex items-center gap-1.5 text-[#93C5FD]">
                    <Terminal aria-hidden="true" className="w-3.5 h-3.5" />
                    JSON-RPC 2.0 Output
                  </span>
                  {mcpResult && (
                    <span className="sk-tabular text-[#6EE7B7]">
                      {mcpResult.status} ({mcpResult.latency_ms} ms)
                    </span>
                  )}
                </div>
                <pre className="text-xs font-mono overflow-x-auto max-h-[260px] leading-relaxed text-slate-100">
                  {mcpResult
                    ? JSON.stringify(mcpResult, null, 2)
                    : '// Klik "Jalankan Tool" untuk melihat output MCP secara langsung.'}
                </pre>
              </div>
            </section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <section className="sk-panel p-4">
                <h3 className="text-xs font-bold text-slate-900 mb-2.5">Log Panggilan MCP</h3>
                <div className="space-y-2 max-h-[170px] overflow-y-auto">
                  {mcpLogs.slice(0, 5).map((l) => (
                    <div
                      key={l.id}
                      className="text-xs border-b border-[var(--sk-border-subtle)] pb-2 last:border-0"
                    >
                      <div className="flex justify-between gap-2 font-mono">
                        <span className="font-semibold text-[#1D4ED8] truncate">{l.tool_name}</span>
                        <span className="sk-tabular text-slate-600 shrink-0">{l.latency_ms} ms</span>
                      </div>
                      <p className="text-xs text-slate-600 truncate mt-0.5">{l.result_summary}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className="sk-panel p-4">
                <div className="flex items-center justify-between mb-2">
                  <h3 className="text-xs font-bold text-slate-900">Konfigurasi AI Client</h3>
                  <button
                    type="button"
                    onClick={() => {
                      if (!manifest) return;
                      navigator.clipboard.writeText(
                        JSON.stringify(manifest.mcp_client_config, null, 2)
                      );
                      setCopiedCfg(true);
                      setTimeout(() => setCopiedCfg(false), 1800);
                    }}
                    className="min-h-[34px] px-2.5 py-1 rounded-md text-xs text-[#1D4ED8] hover:bg-[#EFF6FF] font-semibold inline-flex items-center gap-1"
                  >
                    {copiedCfg ? (
                      <Check aria-hidden="true" className="w-3.5 h-3.5" />
                    ) : (
                      <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedCfg ? 'Disalin' : 'Salin JSON'}</span>
                  </button>
                </div>
                <pre className="text-[11px] font-mono bg-[var(--sk-surface-muted)] p-2.5 rounded-md border border-[var(--sk-border-subtle)] overflow-x-auto text-slate-800">
                  {manifest ? JSON.stringify(manifest.mcp_client_config, null, 2) : 'Memuat...'}
                </pre>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: INTER-OPD API GATEWAY (UU PDP) */}
      {subTab === 'gateway' && (
        <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-7 sk-panel p-4 sm:p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Uji Pertukaran Data Antar-OPD (Masking UU PDP)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                Pilih salah satu skenario di bawah untuk menguji sensor NIK dan nama otomatis serta pemblokiran akses tanpa kebijakan resmi.
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={simulating}
                onClick={() => handleRunGateway('DINSOS', 'DISDUKCAPIL')}
                className="min-h-[42px] px-3.5 py-2 rounded-md bg-[#ECFDF5] hover:bg-emerald-100 text-[#065F46] border border-emerald-300 text-xs font-semibold disabled:opacity-50"
              >
                Dinsos dari Disdukcapil (PII Tersamar)
              </button>
              <button
                type="button"
                disabled={simulating}
                onClick={() => handleRunGateway('DINKES', 'PU')}
                className="min-h-[42px] px-3.5 py-2 rounded-md bg-[#EFF6FF] hover:bg-blue-100 text-[#1E40AF] border border-blue-300 text-xs font-semibold disabled:opacity-50"
              >
                Dinkes dari Dinas PU (Drainase)
              </button>
              <button
                type="button"
                disabled={simulating}
                onClick={() => handleRunGateway('PU', 'DINSOS')}
                className="min-h-[42px] px-3.5 py-2 rounded-md bg-[#FFF1F2] hover:bg-rose-100 text-[#9F1239] border border-rose-300 text-xs font-semibold disabled:opacity-50"
              >
                PU dari Dinsos (Uji Ditolak)
              </button>
            </div>

            {gatewayError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-md bg-[#FFE4E6] border border-rose-300 text-xs text-[#9F1239]"
              >
                {gatewayError}
              </div>
            )}

            <div className="bg-slate-950 text-slate-100 rounded-md p-4">
              <pre className="text-xs font-mono overflow-x-auto max-h-[300px] leading-relaxed text-slate-100">
                {simResult
                  ? JSON.stringify(simResult, null, 2)
                  : '// Pilih skenario pertukaran API di atas untuk melihat respons JSON bermasking UU PDP.'}
              </pre>
            </div>
          </section>

          <section className="lg:col-span-5 sk-panel p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-bold text-slate-900">Audit Trail SPBE</h2>
            <div className="space-y-2.5 max-h-[360px] overflow-y-auto">
              {auditLogs.map((l) => (
                <div
                  key={l.id}
                  className="p-3 rounded-md bg-[var(--sk-surface-muted)] border border-[var(--sk-border-subtle)] text-xs"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="min-w-0">
                      <span className="font-mono font-bold text-slate-900 text-[11px] block">
                        {l.action_type}
                      </span>
                      <span className="font-mono text-[11px] text-[#1D4ED8]">
                        {l.actor_role} ({l.actor_agency})
                      </span>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded shrink-0 ${
                        l.status === 'DENIED'
                          ? 'bg-[#FFE4E6] text-[#9F1239]'
                          : 'bg-[#ECFDF5] text-[#065F46]'
                      }`}
                    >
                      {l.status}
                    </span>
                  </div>
                  <p className="text-slate-700 text-xs leading-relaxed">{l.resource_summary}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* SUB-TAB 3: GOOGLE COLAB AI & BENCHMARK METRICS */}
      {subTab === 'colab' && (
        <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <section className="lg:col-span-6 sk-panel p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900">Koneksi Google Colab GPU</h2>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded ${
                  status?.mode === 'COLAB_REMOTE'
                    ? 'bg-[#ECFDF5] text-[#065F46]'
                    : 'bg-[#EFF6FF] text-[#1E40AF]'
                }`}
              >
                {status?.mode === 'COLAB_REMOTE' ? 'Colab GPU Aktif' : 'Fallback Lokal Aktif'}
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Jalankan{' '}
              <code className="font-mono bg-slate-100 text-slate-900 px-1.5 py-0.5 rounded">
                ai-service/satukota_ai_colab.ipynb
              </code>{' '}
              di Google Colab Pro (A100 / L4) untuk stack 3 model: BGE-M3 (1024-d), BGE-Reranker-v2-M3, dan Gemma-2-9B / Qwen2.5-7B, lalu tempel URL{' '}
              <code className="font-mono bg-slate-100 text-slate-900 px-1.5 py-0.5 rounded">
                trycloudflare.com
              </code>{' '}
              di bawah ini.
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="colab-url-input"
                className="text-xs font-semibold text-slate-700 block"
              >
                URL Tunnel Google Colab
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="colab-url-input"
                  type="url"
                  value={colabUrl}
                  onChange={(e) => setColabUrl(e.target.value)}
                  placeholder="https://xxxx.trycloudflare.com"
                  className="flex-1 min-h-[42px] px-3 py-2 rounded-md border border-[var(--sk-border)] text-xs font-mono text-slate-900 placeholder:text-slate-600 bg-white"
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={savingUrl}
                    onClick={() => handleSaveColab(colabUrl)}
                    className="min-h-[42px] px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {savingUrl ? 'Menyimpan...' : 'Hubungkan'}
                  </button>
                  <button
                    type="button"
                    disabled={savingUrl}
                    onClick={() => handleSaveColab('')}
                    className="min-h-[42px] px-3.5 py-2 rounded-md border border-[var(--sk-border)] text-slate-800 text-xs font-semibold hover:bg-slate-100 disabled:opacity-50"
                  >
                    Lokal
                  </button>
                </div>
              </div>
            </div>

            {colabError && (
              <div
                role="alert"
                className="px-3.5 py-2.5 rounded-md bg-[#FFE4E6] border border-rose-300 text-xs text-[#9F1239]"
              >
                {colabError}
              </div>
            )}

            {status?.colab_url && status.mode !== 'COLAB_REMOTE' && (
              <div
                role="status"
                className="px-3.5 py-2.5 rounded-md bg-[#FFFBEB] border border-amber-300 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2"
              >
                <span>
                  <strong>Server Colab tidak merespons:</strong> {status.last_error || 'Tunnel mati atau belum dijalankan.'} Sistem otomatis memakai Fallback Lokal.
                </span>
                <button
                  type="button"
                  disabled={savingUrl}
                  onClick={() => handleSaveColab(colabUrl || status.colab_url)}
                  className="min-h-[34px] px-2.5 py-1 rounded-md bg-white border border-amber-400 text-[#92400E] hover:bg-amber-100 font-semibold shrink-0"
                >
                  Cek Ulang
                </button>
              </div>
            )}

            <div className="p-3.5 rounded-md bg-[var(--sk-surface-muted)] border border-[var(--sk-border-subtle)] text-xs text-slate-700 space-y-1">
              <div>
                Engine aktif:{' '}
                <strong className="text-slate-900">{status?.engine_label || '-'}</strong>
              </div>
              {status?.llm_model && (
                <div>
                  LLM Policy Copilot:{' '}
                  <strong className="text-[#1D4ED8] font-mono">{status.llm_model}</strong>
                  {status.vram_gb ? ` (${status.vram_gb} GB VRAM)` : ''}
                </div>
              )}
            </div>
          </section>

          <section className="lg:col-span-6 sk-panel p-4 sm:p-5 space-y-4">
            <h2 className="text-sm font-bold text-slate-900">Benchmark Akurasi AI (Terukur)</h2>
            {m ? (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-md bg-[var(--sk-surface-muted)] border border-[var(--sk-border)]">
                  <div className="text-xs font-medium text-slate-700">Schema Mapping</div>
                  <div className="sk-tabular text-2xl font-bold text-[#1D4ED8] mt-1">
                    {Math.round(m.schema_mapping_accuracy * 100)}%
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {m.schema_mapping_samples} kasus uji
                  </div>
                </div>
                <div className="p-4 rounded-md bg-[var(--sk-surface-muted)] border border-[var(--sk-border)]">
                  <div className="text-xs font-medium text-slate-700">Typo 15 Wilayah</div>
                  <div className="sk-tabular text-2xl font-bold text-[#047857] mt-1">
                    {Math.round(m.wilayah_resolution_accuracy * 100)}%
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {m.wilayah_samples} kasus uji
                  </div>
                </div>
                <div className="p-4 rounded-md bg-[var(--sk-surface-muted)] border border-[var(--sk-border)]">
                  <div className="text-xs font-medium text-slate-700">Entity F1-Score</div>
                  <div className="sk-tabular text-2xl font-bold text-slate-900 mt-1">
                    {Math.round(m.entity_resolution_f1 * 100)}%
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    {m.entity_resolution_samples} pasangan uji
                  </div>
                </div>
              </div>
            ) : (
              <div role="status" className="text-xs text-slate-600 py-6">
                Memuat hasil benchmark evaluasi...
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
