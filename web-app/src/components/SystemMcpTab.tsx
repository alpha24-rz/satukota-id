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

  const [simResult, setSimResult] = useState<ExchangeSimulationResponse | null>(null);
  const [gatewayError, setGatewayError] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);
  const [simulating, setSimulating] = useState(false);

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
    <div className="space-y-4">
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h1 className="text-[22px] font-semibold tracking-tight text-zinc-950">
            MCP Server &amp; Keamanan UU PDP
          </h1>
          <p className="text-xs text-zinc-600">
            Inspektor 10 MCP Tools, simulasi API bermasking UU PDP, audit trail SPBE, dan koneksi Google Colab GPU.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Submenu MCP dan Keamanan"
          className="inline-flex flex-wrap bg-[#ECECEF] p-1 rounded-lg gap-0.5 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'mcp'}
            onClick={() => setSubTab('mcp')}
            className={`h-8 px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
              subTab === 'mcp'
                ? 'bg-white text-zinc-950 shadow-[var(--sk-shadow-card)]'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            <Plug aria-hidden="true" className="w-3.5 h-3.5 text-[#0369A1]" />
            <span>MCP Server</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'gateway'}
            onClick={() => setSubTab('gateway')}
            className={`h-8 px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
              subTab === 'gateway'
                ? 'bg-white text-zinc-950 shadow-[var(--sk-shadow-card)]'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            <KeyRound aria-hidden="true" className="w-3.5 h-3.5 text-[#0369A1]" />
            <span>API Gateway</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'colab'}
            onClick={() => setSubTab('colab')}
            className={`h-8 px-3 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors ${
              subTab === 'colab'
                ? 'bg-white text-zinc-950 shadow-[var(--sk-shadow-card)]'
                : 'text-zinc-600 hover:text-zinc-950'
            }`}
          >
            <Cloud aria-hidden="true" className="w-3.5 h-3.5 text-[#0369A1]" />
            <span>Colab GPU</span>
          </button>
        </div>
      </section>

      {loadError && (
        <div
          role="alert"
          className="px-4 py-3 rounded-xl bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239] flex items-center justify-between gap-2"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
            {loadError}
          </span>
          <button
            type="button"
            onClick={loadAll}
            className="h-8 px-3 rounded-lg bg-[#BE123C] text-white font-medium"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {subTab === 'mcp' && (
        <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          <section className="lg:col-span-4 sk-tray flex flex-col">
            <div className="px-3 pt-1 pb-2 flex items-center justify-between">
              <h2 className="sk-mono-label">PILIH MCP TOOL</h2>
              <span className="font-mono text-[11px] text-[#065F46] font-medium">MCP v2</span>
            </div>
            <div className="sk-tray-inner overflow-hidden divide-y divide-zinc-100 flex-1">
              {manifest?.tools.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  aria-pressed={selectedTool === t.name}
                  onClick={() => handleSelectTool(t.name)}
                  className={`w-full min-h-[40px] text-left px-3.5 py-2.5 transition-colors border-l-2 ${
                    selectedTool === t.name
                      ? 'bg-[#F0F9FF] text-zinc-950 font-semibold border-l-[#0EA5E9]'
                      : 'text-zinc-700 hover:bg-zinc-50 border-l-transparent'
                  }`}
                >
                  <div className="font-mono text-xs">{t.name}</div>
                </button>
              ))}
            </div>
          </section>

          <div className="lg:col-span-8 space-y-3.5">
            <section className="sk-tray">
              <div className="px-3 pt-1 pb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="sk-mono-label">EKSEKUSI JSON-RPC 2.0</h2>
                <span className="font-mono text-[11px] text-zinc-600">{selectedTool}</span>
              </div>

              <div className="sk-tray-inner p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-mono text-sm font-semibold text-zinc-950">{selectedTool}</div>
                    <p className="text-xs text-zinc-600 mt-0.5">{currentTool?.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRunMcp}
                    disabled={runningMcp}
                    className="h-9 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Play aria-hidden="true" className="w-3.5 h-3.5" />
                    <span>{runningMcp ? 'Menjalankan...' : 'Jalankan Tool'}</span>
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="mcp-args-input"
                    className="text-xs font-medium text-zinc-700 block mb-1.5"
                  >
                    Argumen JSON
                  </label>
                  <textarea
                    id="mcp-args-input"
                    rows={3}
                    value={argsText}
                    onChange={(e) => setArgsText(e.target.value)}
                    className="w-full font-mono text-xs p-3 rounded-lg border border-zinc-200 bg-[#FAFAFB] focus:bg-white text-zinc-950"
                  />
                </div>

                {mcpError && (
                  <div
                    role="alert"
                    className="px-3.5 py-2.5 rounded-lg bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239] flex items-center gap-2"
                  >
                    <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0" />
                    <span>{mcpError}</span>
                  </div>
                )}

                <div className="bg-zinc-950 text-zinc-100 rounded-xl p-4">
                  <div className="flex items-center justify-between text-xs font-mono text-zinc-400 pb-2 mb-2 border-b border-zinc-800">
                    <span className="flex items-center gap-1.5 text-[#7DD3FC]">
                      <Terminal aria-hidden="true" className="w-3.5 h-3.5" />
                      JSON-RPC 2.0 Output
                    </span>
                    {mcpResult && (
                      <span className="sk-tabular text-[#6EE7B7]">
                        {mcpResult.status} ({mcpResult.latency_ms} ms)
                      </span>
                    )}
                  </div>
                  <pre className="text-xs font-mono overflow-x-auto max-h-[260px] leading-relaxed text-zinc-100">
                    {mcpResult
                      ? JSON.stringify(mcpResult, null, 2)
                      : '// Klik "Jalankan Tool" untuk melihat output MCP secara langsung.'}
                  </pre>
                </div>
              </div>
            </section>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <section className="sk-tray">
                <div className="px-3 pt-1 pb-2">
                  <h3 className="sk-mono-label">LOG PANGGILAN MCP</h3>
                </div>
                <div className="sk-tray-inner p-4 space-y-2 max-h-[190px] overflow-y-auto">
                  {mcpLogs.length === 0 ? (
                    <p className="text-xs text-zinc-600">Belum ada panggilan MCP pada sesi ini.</p>
                  ) : (
                    mcpLogs.slice(0, 5).map((l) => (
                      <div
                        key={l.id}
                        className="text-xs border-b border-zinc-100 pb-2 last:border-0"
                      >
                        <div className="flex justify-between gap-2 font-mono">
                          <span className="font-medium text-zinc-950 truncate">{l.tool_name}</span>
                          <span className="sk-tabular text-zinc-600 shrink-0">{l.latency_ms} ms</span>
                        </div>
                        <p className="text-xs text-zinc-600 truncate mt-0.5">{l.result_summary}</p>
                      </div>
                    ))
                  )}
                </div>
              </section>

              <section className="sk-tray">
                <div className="px-3 pt-1 pb-2 flex items-center justify-between">
                  <h3 className="sk-mono-label">KONFIGURASI AI CLIENT</h3>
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
                    className="text-xs text-[#0369A1] hover:underline font-medium inline-flex items-center gap-1"
                  >
                    {copiedCfg ? (
                      <Check aria-hidden="true" className="w-3.5 h-3.5" />
                    ) : (
                      <Copy aria-hidden="true" className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedCfg ? 'Disalin' : 'Salin'}</span>
                  </button>
                </div>
                <div className="sk-tray-inner p-3">
                  <pre className="text-[11px] font-mono bg-[#FAFAFB] p-2.5 rounded-lg border border-zinc-200/80 overflow-x-auto text-zinc-800">
                    {manifest ? JSON.stringify(manifest.mcp_client_config, null, 2) : 'Memuat...'}
                  </pre>
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {subTab === 'gateway' && (
        <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          <section className="lg:col-span-7 sk-tray">
            <div className="px-3 pt-1 pb-2">
              <h2 className="sk-mono-label">UJI PERTUKARAN API ANTAR-OPD</h2>
            </div>

            <div className="sk-tray-inner p-4 sm:p-5 space-y-4">
              <p className="text-xs text-zinc-600 leading-relaxed">
                Uji penyamaran NIK otomatis sesuai UU PDP serta penolakan akses lintas-OPD tanpa kebijakan resmi.
              </p>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={simulating}
                  onClick={() => handleRunGateway('DINSOS', 'DISDUKCAPIL')}
                  className="h-9 px-3 rounded-lg bg-white hover:bg-zinc-50 text-zinc-900 border border-zinc-200 text-xs font-medium disabled:opacity-50"
                >
                  Dinsos dari Disdukcapil (PII Tersamar)
                </button>
                <button
                  type="button"
                  disabled={simulating}
                  onClick={() => handleRunGateway('DINKES', 'PU')}
                  className="h-9 px-3 rounded-lg bg-white hover:bg-zinc-50 text-zinc-900 border border-zinc-200 text-xs font-medium disabled:opacity-50"
                >
                  Dinkes dari Dinas PU
                </button>
                <button
                  type="button"
                  disabled={simulating}
                  onClick={() => handleRunGateway('PU', 'DINSOS')}
                  className="h-9 px-3 rounded-lg bg-[#FFF1F2] hover:bg-rose-100 text-[#9F1239] border border-rose-200 text-xs font-medium disabled:opacity-50"
                >
                  PU dari Dinsos (Uji Ditolak)
                </button>
              </div>

              {gatewayError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239]"
                >
                  {gatewayError}
                </div>
              )}

              <div className="bg-zinc-950 text-zinc-100 rounded-xl p-4">
                <pre className="text-xs font-mono overflow-x-auto max-h-[300px] leading-relaxed text-zinc-100">
                  {simResult
                    ? JSON.stringify(simResult, null, 2)
                    : '// Pilih skenario di atas untuk melihat respons JSON bermasking UU PDP.'}
                </pre>
              </div>
            </div>
          </section>

          <section className="lg:col-span-5 sk-tray flex flex-col">
            <div className="px-3 pt-1 pb-2 flex items-center justify-between">
              <h2 className="sk-mono-label">AUDIT TRAIL SPBE</h2>
              <span className="font-mono text-[11px] text-zinc-600">{auditLogs.length} catatan</span>
            </div>

            <div className="sk-tray-inner p-4 flex-1 space-y-2.5 max-h-[420px] overflow-y-auto">
              {auditLogs.map((l) => (
                <div
                  key={l.id}
                  className="p-3 rounded-lg bg-[#FAFAFB] border border-zinc-200/80 text-xs"
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-zinc-950 text-[11px] block">
                        {l.action_type}
                      </span>
                      <span className="font-mono text-[11px] text-[#0369A1]">
                        {l.actor_role} ({l.actor_agency})
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 ${
                        l.status === 'DENIED'
                          ? 'bg-[#FFF1F2] text-[#9F1239]'
                          : 'bg-[#ECFDF5] text-[#065F46]'
                      }`}
                    >
                      {l.status}
                    </span>
                  </div>
                  <p className="text-zinc-600 text-xs leading-relaxed">{l.resource_summary}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {subTab === 'colab' && (
        <div role="tabpanel" className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
          <section className="lg:col-span-6 sk-tray">
            <div className="px-3 pt-1 pb-2 flex items-center justify-between gap-2">
              <h2 className="sk-mono-label">KONEKSI GOOGLE COLAB GPU</h2>
              <span
                className={`font-mono text-[10px] font-medium px-2.5 py-0.5 rounded-full ${
                  status?.mode === 'COLAB_REMOTE'
                    ? 'bg-[#ECFDF5] text-[#065F46]'
                    : 'bg-white border border-zinc-200 text-zinc-700'
                }`}
              >
                {status?.mode === 'COLAB_REMOTE' ? 'Colab GPU Aktif' : 'Fallback Lokal'}
              </span>
            </div>

            <div className="sk-tray-inner p-4 sm:p-5 space-y-4">
              <p className="text-xs text-zinc-600 leading-relaxed">
                Jalankan{' '}
                <code className="font-mono bg-zinc-100 text-zinc-900 px-1.5 py-0.5 rounded">
                  ai-service/satukota_ai_colab.ipynb
                </code>{' '}
                di Google Colab Pro (A100 / L4) untuk stack BGE-M3, BGE-Reranker-v2-M3, dan Gemma-2-9B / Qwen2.5-7B, lalu tempel URL{' '}
                <code className="font-mono bg-zinc-100 text-zinc-900 px-1.5 py-0.5 rounded">
                  trycloudflare.com
                </code>{' '}
                di bawah.
              </p>

              <div className="space-y-1.5">
                <label
                  htmlFor="colab-url-input"
                  className="text-xs font-medium text-zinc-700 block"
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
                    className="flex-1 h-9 px-3 rounded-lg border border-zinc-200 text-xs font-mono text-zinc-900 placeholder:text-zinc-500 bg-white"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={savingUrl}
                      onClick={() => handleSaveColab(colabUrl)}
                      className="h-9 px-3.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium disabled:opacity-50"
                    >
                      {savingUrl ? 'Menyimpan...' : 'Hubungkan'}
                    </button>
                    <button
                      type="button"
                      disabled={savingUrl}
                      onClick={() => handleSaveColab('')}
                      className="h-9 px-3 rounded-lg border border-zinc-200 bg-white text-zinc-800 text-xs font-medium hover:bg-zinc-50 disabled:opacity-50"
                    >
                      Lokal
                    </button>
                  </div>
                </div>
              </div>

              {colabError && (
                <div
                  role="alert"
                  className="px-3.5 py-2.5 rounded-lg bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239]"
                >
                  {colabError}
                </div>
              )}

              {status?.colab_url && status.mode !== 'COLAB_REMOTE' && (
                <div
                  role="status"
                  className="px-3.5 py-2.5 rounded-lg bg-[#FFFBEB] border border-amber-200 text-xs text-[#92400E] flex flex-wrap items-center justify-between gap-2"
                >
                  <span>
                    <strong>Server Colab tidak merespons:</strong>{' '}
                    {status.last_error || 'Tunnel mati atau belum dijalankan.'} Memakai Fallback Lokal.
                  </span>
                  <button
                    type="button"
                    disabled={savingUrl}
                    onClick={() => handleSaveColab(colabUrl || status.colab_url)}
                    className="h-7 px-2.5 rounded-md bg-white border border-amber-300 text-[#92400E] hover:bg-amber-50 font-medium shrink-0"
                  >
                    Cek Ulang
                  </button>
                </div>
              )}

              <div className="p-3.5 rounded-lg bg-[#FAFAFB] border border-zinc-200/80 text-xs text-zinc-700 space-y-1">
                <div>
                  Engine aktif:{' '}
                  <strong className="text-zinc-950">{status?.engine_label || '-'}</strong>
                </div>
                {status?.llm_model && (
                  <div>
                    LLM Policy Copilot:{' '}
                    <strong className="text-[#0369A1] font-mono">{status.llm_model}</strong>
                    {status.vram_gb ? ` (${status.vram_gb} GB VRAM)` : ''}
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="lg:col-span-6 sk-tray">
            <div className="px-3 pt-1 pb-2">
              <h2 className="sk-mono-label">BENCHMARK AKURASI AI</h2>
            </div>

            <div className="sk-tray-inner p-4 sm:p-5">
              {m ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-4 rounded-xl bg-[#FAFAFB] border border-zinc-200/80">
                    <div className="sk-mono-label">Schema Mapping</div>
                    <div className="font-mono sk-tabular text-2xl font-semibold text-zinc-950 mt-1.5">
                      {Math.round(m.schema_mapping_accuracy * 100)}%
                    </div>
                    <div className="text-xs text-zinc-600 mt-1">
                      {m.schema_mapping_samples} kasus uji
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAFAFB] border border-zinc-200/80">
                    <div className="sk-mono-label">Typo 15 Wilayah</div>
                    <div className="font-mono sk-tabular text-2xl font-semibold text-zinc-950 mt-1.5">
                      {Math.round(m.wilayah_resolution_accuracy * 100)}%
                    </div>
                    <div className="text-xs text-zinc-600 mt-1">
                      {m.wilayah_samples} kasus uji
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#FAFAFB] border border-zinc-200/80">
                    <div className="sk-mono-label">Entity F1-Score</div>
                    <div className="font-mono sk-tabular text-2xl font-semibold text-zinc-950 mt-1.5">
                      {Math.round(m.entity_resolution_f1 * 100)}%
                    </div>
                    <div className="text-xs text-zinc-600 mt-1">
                      {m.entity_resolution_samples} pasangan uji
                    </div>
                  </div>
                </div>
              ) : (
                <div role="status" className="text-xs text-zinc-600 py-8 text-center">
                  Memuat hasil benchmark evaluasi...
                </div>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
