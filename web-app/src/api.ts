import type {
  AIMetricsResponse,
  AIStatus,
  AuditLogItem,
  AuthUser,
  CommitIngestionResponse,
  ConflictItem,
  DashboardOverview,
  DemoAccountOption,
  EmonevDashboardData,
  ExchangeSimulationResponse,
  IngestionJobItem,
  IngestionPreviewResponse,
  LoginResponse,
  MapDataResponse,
  McpCallLogItem,
  McpCallResponse,
  McpManifestResponse,
  PolicyItem,
  SearchResponse,
  VervalAgencyCode,
  VervalResponse,
} from './types';

const AUTH_TOKEN_KEY = 'simpul_auth_token';
const LEGACY_AUTH_TOKEN_KEY = 'satukota_auth_token';
const BACKEND_URL_KEY = 'simpul_backend_url';
const LEGACY_BACKEND_URL_KEY = 'satukota_backend_url';

let unauthorizedHandler: (() => void) | null = null;

function normalizeBaseUrl(raw: string): string {
  let cleaned = raw.trim();
  if (!cleaned) return '';
  // If user pasted a full 1-click link like https://app.vercel.app/?api=https://xxxx.trycloudflare.com
  try {
    const maybeUrl = new URL(/^https?:\/\//i.test(cleaned) ? cleaned : `https://${cleaned}`);
    const nested = maybeUrl.searchParams.get('api') || maybeUrl.searchParams.get('backend');
    if (nested) {
      cleaned = nested.trim();
    } else {
      cleaned = `${maybeUrl.protocol}//${maybeUrl.host}`;
    }
  } catch {
    cleaned = cleaned.replace(/\/+$/, '');
    if (!/^https?:\/\//i.test(cleaned)) {
      cleaned = `https://${cleaned}`;
    }
  }
  return cleaned.replace(/\/+$/, '');
}

// Capture ?api=https://xxxx.trycloudflare.com once on page load for 1-click Colab demo linking
function bootstrapBackendUrlFromQuery(): void {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramUrl = params.get('api') || params.get('backend');
    if (paramUrl !== null) {
      const normalized = normalizeBaseUrl(paramUrl);
      if (normalized) {
        window.localStorage.setItem(BACKEND_URL_KEY, normalized);
        window.localStorage.removeItem(LEGACY_BACKEND_URL_KEY);
      } else {
        window.localStorage.removeItem(BACKEND_URL_KEY);
        window.localStorage.removeItem(LEGACY_BACKEND_URL_KEY);
      }
      params.delete('api');
      params.delete('backend');
      const remaining = params.toString();
      const nextUrl = `${window.location.pathname}${remaining ? `?${remaining}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  } catch {
    // Abaikan jika browser membatasi akses URL/storage
  }
}

if (typeof window !== 'undefined') {
  bootstrapBackendUrlFromQuery();
}

export function getApiBaseUrl(): string {
  try {
    const saved =
      window.localStorage.getItem(BACKEND_URL_KEY) ||
      window.localStorage.getItem(LEGACY_BACKEND_URL_KEY);
    if (saved && saved.trim()) {
      return normalizeBaseUrl(saved);
    }
  } catch {
    // Lanjut ke fallback env
  }
  const envUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
  return normalizeBaseUrl(envUrl);
}

export function setApiBaseUrl(rawUrl: string): string {
  const normalized = normalizeBaseUrl(rawUrl);
  try {
    if (normalized) {
      window.localStorage.setItem(BACKEND_URL_KEY, normalized);
      window.localStorage.removeItem(LEGACY_BACKEND_URL_KEY);
    } else {
      window.localStorage.removeItem(BACKEND_URL_KEY);
      window.localStorage.removeItem(LEGACY_BACKEND_URL_KEY);
    }
  } catch {
    // Abaikan jika browser membatasi storage
  }
  return normalized;
}

export function buildApiUrl(path: string): string {
  const base = getApiBaseUrl();
  return base ? `${base}${path}` : path;
}

export function buildWsUrl(path: string): string {
  const base = getApiBaseUrl();
  if (base) {
    const wsBase = base.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return `${wsBase}${path}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}${path}`;
}

export function isLocalHostOrigin(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export function getAuthToken(): string | null {
  try {
    return (
      window.localStorage.getItem(AUTH_TOKEN_KEY) ||
      window.localStorage.getItem(LEGACY_AUTH_TOKEN_KEY)
    );
  } catch {
    return null;
  }
}

export function setAuthToken(token: string): void {
  try {
    window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    window.localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
  } catch {
    // Abaikan jika penyimpanan browser dibatasi
  }
}

export function clearAuthToken(): void {
  try {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    window.localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
  } catch {
    // Abaikan jika penyimpanan browser dibatasi
  }
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function parseErrorMessage(res: Response): Promise<string> {
  const text = await res.text();
  if (!text) return `HTTP ${res.status}`;
  try {
    const parsed = JSON.parse(text) as { detail?: string };
    if (typeof parsed.detail === 'string' && parsed.detail.trim()) {
      return parsed.detail;
    }
  } catch {
    // Gunakan teks mentah jika bukan JSON
  }
  return text;
}

async function request<T>(
  path: string,
  options?: RequestInit,
  opts?: { skipAuth?: boolean; suppressUnauthorizedCallback?: boolean }
): Promise<T> {
  const headers = new Headers(options?.headers);
  if (!(options?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!opts?.skipAuth) {
    const token = getAuthToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(buildApiUrl(path), {
    ...options,
    headers,
  });

  if (res.status === 401 && !opts?.skipAuth && !opts?.suppressUnauthorizedCallback) {
    clearAuthToken();
    unauthorizedHandler?.();
  }

  if (!res.ok) {
    const msg = await parseErrorMessage(res);
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export interface HealthCheckResponse {
  status: string;
  service: string;
  ai?: AIStatus;
}

export const api = {
  checkHealth: async (overrideBaseUrl?: string): Promise<HealthCheckResponse> => {
    const base =
      overrideBaseUrl !== undefined ? normalizeBaseUrl(overrideBaseUrl) : getApiBaseUrl();
    const target = base ? `${base}/api/health` : '/api/health';
    const res = await fetch(target);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      throw new Error('Server tidak mengembalikan JSON API yang valid.');
    }
    return res.json() as Promise<HealthCheckResponse>;
  },

  getDemoAccounts: () =>
    request<DemoAccountOption[]>('/api/auth/demo-accounts', undefined, { skipAuth: true }),
  login: (username: string, password: string) =>
    request<LoginResponse>(
      '/api/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      },
      { skipAuth: true }
    ),
  getMe: () =>
    request<AuthUser>('/api/auth/me', undefined, { suppressUnauthorizedCallback: true }),
  logout: () =>
    request<{ status: string }>(
      '/api/auth/logout',
      { method: 'POST' },
      { suppressUnauthorizedCallback: true }
    ),

  getOverview: () => request<DashboardOverview>('/api/dashboard/overview'),
  getEmonevDashboard: (tahun = 2026) =>
    request<EmonevDashboardData>(`/api/emonev/dashboard?tahun=${tahun}`),
  getVervalRecords: (agency: VervalAgencyCode = 'ALL', revealPii = false) =>
    request<VervalResponse>(
      `/api/verval/records?agency=${encodeURIComponent(agency)}&reveal_pii=${revealPii ? 'true' : 'false'}`
    ),
  getMcpManifest: () => request<McpManifestResponse>('/api/mcp/tools'),
  callMcpTool: (tool_name: string, argumentsObj: Record<string, unknown>, caller = 'WEB_INSPECTOR') =>
    request<McpCallResponse>('/api/mcp/call', {
      method: 'POST',
      body: JSON.stringify({ tool_name, arguments: argumentsObj, caller }),
    }),
  readMcpResource: (uri: string) =>
    request<{ uri: string; content: unknown }>(`/api/mcp/resource?uri=${encodeURIComponent(uri)}`),
  getMcpLogs: (limit = 20) => request<McpCallLogItem[]>(`/api/mcp/logs?limit=${limit}`),
  getMapData: () => request<MapDataResponse>('/api/analytics/map'),
  semanticSearch: (query: string, top_k = 6) =>
    request<SearchResponse>('/api/analytics/search', {
      method: 'POST',
      body: JSON.stringify({ query, top_k }),
    }),
  downloadSample: async (agencyCode: string, filename: string) => {
    const token = getAuthToken();
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const res = await fetch(buildApiUrl(`/api/samples/${encodeURIComponent(agencyCode)}/download`), {
      headers,
    });
    if (res.status === 401) {
      clearAuthToken();
      unauthorizedHandler?.();
      throw new Error('Sesi berakhir. Silakan login kembali.');
    }
    if (!res.ok) {
      throw new Error(await parseErrorMessage(res));
    }
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(blobUrl);
  },
  previewSample: (agencyCode: string) =>
    request<IngestionPreviewResponse>(`/api/ingestion/preview-sample/${agencyCode}`, {
      method: 'POST',
    }),
  previewUpload: (agencyCode: string, file: File) => {
    const form = new FormData();
    form.append('agency_code', agencyCode);
    form.append('file', file);
    return request<IngestionPreviewResponse>('/api/ingestion/preview', {
      method: 'POST',
      body: form,
    });
  },
  commitIngestion: (payload: {
    agency_code: string;
    filename: string;
    source_type?: string;
    mapping: Record<string, string>;
    rows: Record<string, string>[];
  }) =>
    request<CommitIngestionResponse>('/api/ingestion/commit', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getJobs: () => request<IngestionJobItem[]>('/api/ingestion/jobs'),
  getConflicts: (status = 'ALL') =>
    request<ConflictItem[]>(`/api/conflicts?status=${encodeURIComponent(status)}`),
  resolveConflict: (
    conflictId: number,
    payload: { resolution_status: string; steward_note: string }
  ) =>
    request<{ id: number; resolution_status: string }>(`/api/conflicts/${conflictId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  getPolicies: () => request<PolicyItem[]>('/api/governance/policies'),
  updatePolicy: (policyId: number, payload: { pii_masked?: boolean; is_active?: boolean }) =>
    request<{ id: number; pii_masked: boolean; is_active: boolean }>(
      `/api/governance/policies/${policyId}`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),
  simulateExchange: (payload: {
    consumer_agency: string;
    provider_agency: string;
    kecamatan_code?: string;
    limit?: number;
    override_masking_demo?: boolean;
  }) =>
    request<ExchangeSimulationResponse>('/api/governance/exchange', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAuditLogs: (limit = 40) => request<AuditLogItem[]>(`/api/governance/audit-logs?limit=${limit}`),
  getAIMetrics: () => request<AIMetricsResponse>('/api/ai/metrics'),
  generatePolicyBriefing: (tahun = 2026) =>
    request<{ generated_by: string; briefing_markdown: string; latency_ms: number }>(
      `/api/ai/policy-briefing?tahun=${tahun}`,
      { method: 'POST' }
    ),
  setColabUrl: (colab_url: string) =>
    request<AIStatus>('/api/settings/ai-url', {
      method: 'PUT',
      body: JSON.stringify({ colab_url }),
    }),
  resetDemo: () =>
    request<{ status: string }>('/api/demo/reset', {
      method: 'POST',
    }),
};
