import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bell,
  ChevronRight,
  Database,
  LogOut,
  Menu,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  api,
  buildWsUrl,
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

const PAGE_BREADCRUMBS: Record<TabKey, { section: string; page: string }> = {
  verval: {
    section: 'Dashboard',
    page: 'Data & Verval OPD',
  },
  connector: {
    section: 'Dashboard',
    page: 'Sambungkan OPD',
  },
  map: {
    section: 'Dashboard',
    page: 'Peta Wilayah',
  },
  system: {
    section: 'Sistem',
    page: 'MCP & Keamanan',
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
    const wsUrl = buildWsUrl('/ws/live');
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
        className="min-h-screen bg-[#F7F7F8] flex items-center justify-center text-sm text-zinc-600"
      >
        Memeriksa sesi login SATUKOTA AI...
      </div>
    );
  }

  if (!currentUser) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  const crumb = PAGE_BREADCRUMBS[activeTab];
  const allowedUploads = currentUser.permissions.allowed_upload_agencies;
  const connectedCount = dashboard?.kpis.connected_agencies ?? 0;
  const totalAgencies = dashboard?.kpis.total_agencies ?? 5;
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
    <div className="min-h-screen flex bg-white text-zinc-900">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-lg focus:bg-[#18181B] focus:text-white focus:font-semibold focus:text-sm"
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

      <div className="flex-1 flex flex-col min-w-0 bg-white">
        {/* Whisper-Quiet Top Breadcrumb Bar */}
        <header className="h-[52px] bg-white border-b border-zinc-200/75 px-4 sm:px-7 flex items-center justify-between gap-3 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-expanded={mobileNavOpen}
              aria-controls="mobile-sidebar"
              className="lg:hidden min-h-[38px] px-3 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-900 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
            >
              <Menu aria-hidden="true" className="w-4 h-4 text-zinc-700" />
              <span>Menu</span>
            </button>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs min-w-0">
              <span className="text-zinc-600 hidden sm:inline">{crumb.section}</span>
              <ChevronRight
                aria-hidden="true"
                className="w-3.5 h-3.5 text-zinc-400 hidden sm:inline shrink-0"
              />
              <span className="font-semibold text-zinc-950 truncate">{crumb.page}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs text-zinc-600">
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full ${
                  connectedCount === totalAgencies
                    ? 'bg-[#059669]'
                    : connectedCount > 0
                      ? 'bg-[#0EA5E9]'
                      : 'bg-zinc-400'
                }`}
              />
              <span className="font-mono sk-tabular font-medium text-zinc-900">
                {connectedCount}/{totalAgencies}
              </span>
              <span>OPD</span>
            </span>

            {activeTab !== 'connector' && pendingFirst && (
              <button
                type="button"
                onClick={() => handleJumpToConnect(pendingFirst.code)}
                className="min-h-[34px] px-3 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 hover:border-zinc-300 text-zinc-900 text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Database aria-hidden="true" className="w-3.5 h-3.5 text-[#0369A1]" />
                <span>Sambungkan {pendingFirst.short_name}</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden min-h-[34px] px-2.5 py-1.5 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 hover:text-[#9F1239] text-xs font-medium inline-flex items-center gap-1.5"
            >
              <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </header>

        <main
          id="main-content"
          className="flex-1 px-4 sm:px-7 py-5 sm:py-6 max-w-[1360px] w-full mx-auto"
        >
          {dashboardError && !dashboard ? (
            <div role="alert" className="sk-tray max-w-xl mx-auto my-12">
              <div className="sk-tray-inner p-6 sm:p-8 text-center space-y-4">
                <div className="w-10 h-10 rounded-lg bg-[#FFF1F2] text-[#9F1239] mx-auto flex items-center justify-center">
                  <AlertCircle aria-hidden="true" className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h1 className="text-base font-semibold text-zinc-950">
                    Koneksi ke Backend SATUKOTA AI Terganggu
                  </h1>
                  <p className="text-xs text-zinc-600 leading-relaxed">{dashboardError}</p>
                </div>
                <button
                  type="button"
                  onClick={fetchDashboard}
                  className="min-h-[40px] px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium inline-flex items-center gap-2"
                >
                  <RefreshCw aria-hidden="true" className="w-3.5 h-3.5" />
                  Muat Ulang Data
                </button>
              </div>
            </div>
          ) : loadingDashboard && !dashboard ? (
            <div role="status" className="py-24 text-center text-sm text-zinc-600">
              Memuat data interoperabilitas SATUKOTA AI...
            </div>
          ) : dashboard ? (
            <>
              {dashboardError && (
                <div
                  role="alert"
                  className="mb-4 px-4 py-3 rounded-xl bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239] flex flex-wrap items-center justify-between gap-2"
                >
                  <span>{dashboardError}</span>
                  <button
                    type="button"
                    onClick={fetchDashboard}
                    className="px-3 py-1.5 rounded-lg bg-[#BE123C] hover:bg-rose-800 text-white font-semibold"
                  >
                    Coba Lagi
                  </button>
                </div>
              )}

              {activeTab === 'verval' && (
                <VervalDashboardTab
                  currentUser={currentUser}
                  dashboard={dashboard}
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

        {/* Subtle Single-Line Footer */}
        <footer className="border-t border-zinc-200/70 bg-white px-4 sm:px-7 py-3.5">
          <div className="max-w-[1360px] mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-[11px] text-zinc-600">
            <span>
              SATUKOTA AI Makassar: Indeks SPBE 4,02, Verval DTSEN 559.967 jiwa (Desil 1-5), Konvergensi Stunting Rp 126 M.
            </span>
            <span>
              NIK dan nama individu pada demo adalah data sintetis demi kepatuhan UU PDP.
            </span>
          </div>
        </footer>
      </div>

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#18181B] text-white rounded-xl p-4 shadow-[var(--sk-shadow-overlay)] flex items-start gap-3 border border-zinc-800"
        >
          <Bell aria-hidden="true" className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold">{toast.title}</div>
            <div className="text-xs text-zinc-300 mt-0.5">{toast.body}</div>
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="text-zinc-400 hover:text-white p-1 rounded"
          >
            <X aria-hidden="true" className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
