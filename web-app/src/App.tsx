import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Bell, Database, LogOut, Menu, RefreshCw, X } from 'lucide-react';
import {
  api,
  clearAuthToken,
  getAuthToken,
  setUnauthorizedHandler,
} from './api';
import { LoginPage } from './components/LoginPage';
import { MapPolicyTab } from './components/MapPolicyTab';
import { OpdConnectorTab } from './components/OpdConnectorTab';
import { Sidebar, type TabKey } from './components/Sidebar';
import { SystemMcpTab } from './components/SystemMcpTab';
import { VervalDashboardTab } from './components/VervalDashboardTab';
import type { AuthUser, EmonevDashboardData, VervalAgencyCode } from './types';

interface LiveToast {
  id: number;
  title: string;
  body: string;
}

const PAGE_TITLES: Record<TabKey, { title: string; subtitle: string }> = {
  verval: {
    title: 'Data & Verifikasi Silang Lintas-OPD',
    subtitle: 'Jembatan otomatis antar-instansi Kota Makassar tanpa mengganti sistem web tiap OPD',
  },
  connector: {
    title: 'Sambungkan Data OPD (AI Schema Mapping)',
    subtitle: 'Unggah CSV atau JSON mentah OPD untuk diselaraskan otomatis ke Skema Satu Data Makassar',
  },
  map: {
    title: 'Peta Wilayah & Memo Kebijakan AI',
    subtitle: 'Sebaran 15 kecamatan lintas-OPD dan penyusunan memo rapat pimpinan berbasis data',
  },
  system: {
    title: 'MCP Server, Keamanan UU PDP & Engine AI',
    subtitle: 'Uji 10 MCP Tools, simulasi API Gateway bermasking UU PDP, dan koneksi Google Colab Pro',
  },
};

export function App() {
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<TabKey>('verval');
  const [selectedVervalAgency, setSelectedVervalAgency] = useState<VervalAgencyCode>('ALL');
  const [preselectedAgency, setPreselectedAgency] = useState<string | undefined>(undefined);
  const [autoLoadNonce, setAutoLoadNonce] = useState<number>(0);
  const [dashboard, setDashboard] = useState<EmonevDashboardData | null>(null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [loadingDashboard, setLoadingDashboard] = useState<boolean>(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState<LiveToast | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement | null>(null);

  const pushToast = useCallback((title: string, body: string) => {
    const id = Date.now();
    setToast({ id, title, body });
    setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 5000);
  }, []);

  // Restore session if token exists in localStorage
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setCurrentUser(null);
      setDashboard(null);
      setActiveTab('verval');
    });

    const token = getAuthToken();
    if (!token) {
      setAuthChecking(false);
      return () => setUnauthorizedHandler(null);
    }

    api
      .getMe()
      .then((user) => {
        setCurrentUser(user);
        setSelectedVervalAgency(user.permissions.default_verval_view);
        setPreselectedAgency(user.agency_code || undefined);
      })
      .catch(() => {
        clearAuthToken();
        setCurrentUser(null);
      })
      .finally(() => {
        setAuthChecking(false);
      });

    return () => setUnauthorizedHandler(null);
  }, []);

  const fetchDashboard = useCallback(async () => {
    if (!currentUser) return;
    setLoadingDashboard(true);
    try {
      const data = await api.getEmonevDashboard(2026);
      setDashboard(data);
      setDashboardError(null);
    } catch (err) {
      setDashboardError(
        err instanceof Error
          ? `Gagal terhubung ke server SATUKOTA AI (${err.message}).`
          : 'Gagal terhubung ke server SATUKOTA AI. Pastikan backend aktif di port 8000.'
      );
    } finally {
      setLoadingDashboard(false);
    }
  }, [currentUser]);

  const triggerRefresh = useCallback(() => {
    fetchDashboard();
    setRefreshKey((k) => k + 1);
  }, [fetchDashboard]);

  useEffect(() => {
    if (currentUser) {
      fetchDashboard();
    }
  }, [currentUser, fetchDashboard]);

  useEffect(() => {
    if (!currentUser) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${window.location.host}/ws/live`;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      try {
        ws = new WebSocket(wsUrl);
        ws.onclose = () => {
          reconnectTimer = setTimeout(connect, 4000);
        };
        ws.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg.event === 'OPD_SYNCED') {
              const p = msg.payload;
              pushToast(
                `${p.agency_name} Terhubung`,
                `${p.mapped_row_count} baris masuk, ${p.normalized_wilayah_count} wilayah dinormalisasi, ${p.conflicts_created} konflik.`
              );
              triggerRefresh();
            } else if (msg.event === 'MCP_TOOL_CALLED') {
              pushToast(`MCP: ${msg.payload.tool_name}`, msg.payload.summary);
              triggerRefresh();
            } else if (msg.event === 'CONFLICT_UPDATED') {
              pushToast(
                `Konflik ${msg.payload.conflict_code}`,
                `Status diperbarui menjadi ${msg.payload.resolution_status}.`
              );
              triggerRefresh();
            } else if (
              msg.event === 'AI_STATUS_CHANGED' ||
              msg.event === 'DEMO_RESET' ||
              msg.event === 'DATA_REFRESH'
            ) {
              triggerRefresh();
            }
          } catch {
            // Abaikan pesan WebSocket yang bukan JSON valid
          }
        };
      } catch {
        // Koneksi ulang otomatis saat backend tersedia
      }
    };

    connect();
    return () => {
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [currentUser, pushToast, triggerRefresh]);

  const handleLoginSuccess = (user: AuthUser) => {
    setCurrentUser(user);
    setActiveTab('verval');
    setSelectedVervalAgency(user.permissions.default_verval_view);
    setPreselectedAgency(user.agency_code || undefined);
    setAutoLoadNonce(0);
    setDashboardError(null);
    pushToast(
      `Selamat datang, ${user.full_name}`,
      `Masuk sebagai ${user.role_label} (${user.agency_name}).`
    );
  };

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // Tetap lanjut hapus sesi lokal
    } finally {
      clearAuthToken();
      setCurrentUser(null);
      setDashboard(null);
      setDashboardError(null);
      setMobileNavOpen(false);
      setActiveTab('verval');
    }
  };

  const handleCloseMobileNav = useCallback(() => {
    setMobileNavOpen(false);
    requestAnimationFrame(() => {
      menuButtonRef.current?.focus();
    });
  }, []);

  const handleSelectTab = (tab: TabKey) => {
    if (!currentUser?.permissions.allowed_tabs.includes(tab)) return;
    setActiveTab(tab);
  };

  const handleJumpToConnect = (agencyCode: string) => {
    if (!currentUser?.permissions.allowed_upload_agencies.includes(agencyCode)) return;
    setPreselectedAgency(agencyCode);
    setAutoLoadNonce((n) => n + 1);
    setActiveTab('connector');
  };

  const handleJumpTab = (tab: TabKey, vervalAgency?: VervalAgencyCode) => {
    if (!currentUser?.permissions.allowed_tabs.includes(tab)) return;
    if (vervalAgency && currentUser.permissions.allowed_verval_views.includes(vervalAgency)) {
      setSelectedVervalAgency(vervalAgency);
    }
    setActiveTab(tab);
  };

  const handleResetDemo = async () => {
    if (!currentUser?.permissions.can_reset_demo) return;
    setResetting(true);
    try {
      await api.resetDemo();
      setSelectedVervalAgency(currentUser.permissions.default_verval_view);
      setActiveTab('verval');
      pushToast(
        'Demo Direset',
        'Seluruh 5 OPD dikosongkan (0/5 terhubung). Siap unggah data tiap instansi dari awal.'
      );
      triggerRefresh();
    } catch (err) {
      pushToast(
        'Gagal Mereset Demo',
        err instanceof Error ? err.message : 'Server tidak merespons.'
      );
    } finally {
      setResetting(false);
    }
  };

  if (authChecking) {
    return (
      <div
        role="status"
        className="min-h-screen bg-[var(--sk-canvas)] flex items-center justify-center text-sm text-slate-600"
      >
        Memeriksa sesi login SATUKOTA AI...
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const pageMeta = PAGE_TITLES[activeTab];
  const allowedUploads = currentUser.permissions.allowed_upload_agencies;
  const pendingFirst =
    dashboard?.agencies.find(
      (a) =>
        a.code === 'DISDUKCAPIL' &&
        a.sync_status === 'PENDING_SYNC' &&
        allowedUploads.includes(a.code)
    ) ||
    dashboard?.agencies.find(
      (a) =>
        a.code === 'DINSOS' &&
        a.sync_status === 'PENDING_SYNC' &&
        allowedUploads.includes(a.code)
    ) ||
    dashboard?.agencies.find(
      (a) => a.sync_status === 'PENDING_SYNC' && allowedUploads.includes(a.code)
    );

  return (
    <div className="min-h-screen flex bg-[var(--sk-canvas)] text-[var(--sk-ink-primary)]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-md focus:bg-[#1E3A8A] focus:text-[#FACC15] focus:font-semibold focus:text-sm"
      >
        Langsung ke konten utama
      </a>

      <Sidebar
        currentUser={currentUser}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        dashboard={dashboard}
        aiStatus={dashboard?.ai_status ?? null}
        onResetDemo={handleResetDemo}
        onLogout={handleLogout}
        resetting={resetting}
        mobileOpen={mobileNavOpen}
        onCloseMobile={handleCloseMobileNav}
      />

      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Civic Top Header */}
        <header className="min-h-16 bg-white border-b border-[var(--sk-border)] px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-sidebar"
              className="lg:hidden min-h-[44px] px-3 rounded-md border border-[var(--sk-border)] bg-white hover:bg-slate-50 active:bg-slate-100 text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Menu aria-hidden="true" className="w-4 h-4 text-[#2563EB]" />
              <span>Menu</span>
            </button>

            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                {pageMeta.title}
              </h1>
              <p className="text-xs text-slate-600 truncate hidden sm:block">
                {pageMeta.subtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden md:block text-right pr-3 border-r border-[var(--sk-border)]">
              <div className="flex items-center justify-end gap-1.5">
                <span className="text-xs font-bold text-slate-900 leading-tight">
                  {currentUser.full_name}
                </span>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                    currentUser.role === 'WALIDATA'
                      ? 'bg-[#1E3A8A] text-[#FACC15]'
                      : 'bg-[#EFF6FF] text-[#1E40AF] border border-blue-200'
                  }`}
                >
                  {currentUser.role === 'WALIDATA' ? 'Walidata' : currentUser.agency_code}
                </span>
              </div>
              <div className="text-[11px] text-slate-600">{currentUser.title}</div>
            </div>

            {activeTab !== 'connector' && pendingFirst && (
              <button
                type="button"
                onClick={() => handleJumpToConnect(pendingFirst.code)}
                className="min-h-[40px] px-3.5 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E3A8A] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Database aria-hidden="true" className="w-3.5 h-3.5" />
                <span>Sambungkan {pendingFirst.short_name}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="hidden sm:inline-flex min-h-[40px] px-3 py-2 rounded-md border border-[var(--sk-border)] bg-white hover:bg-slate-100 text-slate-800 text-xs font-semibold items-center gap-1.5 transition-colors"
            >
              <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </header>

        <main id="main-content" className="flex-1 p-4 sm:p-6 max-w-[1320px] w-full mx-auto">
          {dashboardError && !dashboard ? (
            <div
              role="alert"
              className="sk-panel p-6 sm:p-8 max-w-xl mx-auto my-12 text-center space-y-4"
            >
              <div className="w-11 h-11 rounded-md bg-[#FFE4E6] text-[#9F1239] mx-auto flex items-center justify-center">
                <AlertCircle aria-hidden="true" className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-sm font-bold text-slate-900">
                  Koneksi ke Backend SATUKOTA AI Terganggu
                </h2>
                <p className="text-xs text-slate-600 leading-relaxed">{dashboardError}</p>
              </div>
              <button
                type="button"
                onClick={fetchDashboard}
                className="min-h-[44px] px-4 py-2 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-2"
              >
                <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
                Muat Ulang Data
              </button>
            </div>
          ) : loadingDashboard && !dashboard ? (
            <div role="status" className="py-24 text-center text-sm text-slate-600">
              Memuat data interoperabilitas SATUKOTA AI...
            </div>
          ) : dashboard ? (
            <>
              {dashboardError && (
                <div
                  role="alert"
                  className="mb-4 px-4 py-3 rounded-md bg-[#FFE4E6] border border-rose-300 text-xs text-[#9F1239] flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{dashboardError}</span>
                  <button
                    type="button"
                    onClick={fetchDashboard}
                    className="px-3 py-1.5 rounded-md bg-[#B91C1C] hover:bg-rose-900 text-white font-semibold"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}

              {activeTab === 'verval' && (
                <VervalDashboardTab
                  currentUser={currentUser}
                  selectedAgency={selectedVervalAgency}
                  onSelectAgency={setSelectedVervalAgency}
                  refreshKey={refreshKey}
                  onJumpToConnect={handleJumpToConnect}
                  onJumpTab={(t) => handleJumpTab(t)}
                  onMutated={triggerRefresh}
                />
              )}
              {activeTab === 'connector' && (
                <OpdConnectorTab
                  currentUser={currentUser}
                  preselectedAgency={preselectedAgency}
                  autoLoadNonce={autoLoadNonce}
                  onSyncComplete={triggerRefresh}
                  onJump={handleJumpTab}
                />
              )}
              {activeTab === 'map' && (
                <MapPolicyTab
                  currentUser={currentUser}
                  dashboard={dashboard}
                  onJump={handleJumpTab}
                  onConnectAgency={handleJumpToConnect}
                />
              )}
              {activeTab === 'system' && currentUser.permissions.can_use_mcp && (
                <SystemMcpTab refreshKey={refreshKey} onMutated={triggerRefresh} />
              )}
            </>
          ) : null}
        </main>

        {/* Single Semantic Governance Footer */}
        <footer className="border-t border-[var(--sk-border)] bg-white/80 px-4 sm:px-6 py-3.5">
          <div className="max-w-[1320px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs text-slate-600">
            <span>
              Konteks Makassar: Indeks SPBE 4,02 (Sangat Baik), Verval DTSEN 559.967 jiwa (Desil 1-5), Konvergensi Stunting Rp 126 M.
            </span>
            <span>
              Seluruh NIK dan nama individu pada demo adalah data sintetis demi kepatuhan UU PDP.
            </span>
          </div>
        </footer>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-slate-900 text-white rounded-lg p-4 shadow-[var(--sk-shadow-overlay)] flex items-start gap-3 border border-slate-700"
        >
          <Bell aria-hidden="true" className="w-4 h-4 text-[#FACC15] shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-bold">{toast.title}</div>
            <div className="text-xs text-slate-200 mt-0.5">{toast.body}</div>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="text-slate-300 hover:text-white p-1 rounded"
          >
            <X aria-hidden="true" className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
