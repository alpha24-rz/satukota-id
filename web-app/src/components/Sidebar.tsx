import { useEffect } from 'react';
import {
  Database,
  LogOut,
  MapPin,
  Plug,
  RefreshCw,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AIStatus, AuthUser, EmonevDashboardData } from '../types';

export type TabKey = 'verval' | 'connector' | 'map' | 'system';

interface SidebarProps {
  currentUser: AuthUser;
  activeTab: TabKey;
  onSelectTab: (tab: TabKey) => void;
  dashboard: EmonevDashboardData | null;
  aiStatus: AIStatus | null;
  onResetDemo: () => void;
  onLogout: () => void;
  resetting: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

interface NavItem {
  key: TabKey;
  label: string;
  icon: typeof ShieldCheck;
  count?: string;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SK';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function Sidebar({
  currentUser,
  activeTab,
  onSelectTab,
  dashboard,
  aiStatus,
  onResetDemo,
  onLogout,
  resetting,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const connectedCount = dashboard?.kpis.connected_agencies ?? 0;
  const totalAgencies = dashboard?.kpis.total_agencies ?? 5;
  const openConflicts = dashboard?.kpis.open_conflicts ?? 0;
  const isColab = aiStatus?.mode === 'COLAB_REMOTE';
  const colabOffline = !isColab && Boolean(aiStatus?.colab_url);
  const allowedTabs = currentUser.permissions.allowed_tabs;
  const canUseMcp = currentUser.permissions.can_use_mcp;
  const canResetDemo = currentUser.permissions.can_reset_demo;

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseMobile();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const primaryNav: NavItem[] = (
    [
      {
        key: 'verval',
        label: 'Data & Verval OPD',
        icon: ShieldCheck,
        count: openConflicts > 0 ? `${openConflicts}` : undefined,
      },
      {
        key: 'connector',
        label: 'Sambungkan OPD',
        icon: Database,
        count: `${connectedCount}/${totalAgencies}`,
      },
      {
        key: 'map',
        label: 'Peta Wilayah',
        icon: MapPin,
      },
    ] as NavItem[]
  ).filter((item) => allowedTabs.includes(item.key));

  const infraNav: NavItem[] = (
    [
      {
        key: 'system',
        label: 'MCP & Keamanan',
        icon: Plug,
      },
    ] as NavItem[]
  ).filter((item) => allowedTabs.includes(item.key));

  const handleSelect = (tab: TabKey) => {
    onSelectTab(tab);
    if (mobileOpen) {
      onCloseMobile();
    }
  };

  const renderNavButton = (item: NavItem) => {
    const Icon = item.icon;
    const active = activeTab === item.key;
    return (
      <button
        key={item.key}
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={() => handleSelect(item.key)}
        className={`w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] transition-colors border ${
          active
            ? 'bg-white text-zinc-950 font-semibold border-zinc-200/90 shadow-[var(--sk-shadow-active)]'
            : 'bg-transparent text-zinc-600 hover:bg-zinc-200/50 hover:text-zinc-950 font-medium border-transparent'
        }`}
      >
        <Icon
          aria-hidden="true"
          className={`w-4 h-4 shrink-0 ${active ? 'text-[#0369A1]' : 'text-zinc-500'}`}
        />
        <span className="flex-1 text-left truncate">{item.label}</span>
        {item.count && (
          <span
            className={`font-mono sk-tabular text-[11px] shrink-0 ${
              active ? 'text-[#0369A1] font-semibold' : 'text-zinc-600'
            }`}
          >
            {item.count}
          </span>
        )}
      </button>
    );
  };

  const sidebarInner = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-[#F7F7F8] text-zinc-900 border-r border-zinc-200/80">
      {/* Top Workspace Card */}
      <div className="p-3.5 shrink-0 flex items-center gap-2">
        <div className="flex-1 min-w-0 rounded-xl bg-white border border-zinc-200/90 shadow-[var(--sk-shadow-card)] px-3 py-2.5 flex items-center gap-2.5">
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-lg bg-[#18181B] text-white font-mono text-xs font-semibold flex items-center justify-center shrink-0 relative"
          >
            <span>SK</span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#38BDF8] absolute top-1.5 right-1.5" />
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-zinc-600 leading-tight truncate">
              {currentUser.role === 'WALIDATA' ? 'Pemkot Makassar' : currentUser.agency_name}
            </div>
            <div className="font-bold text-[13px] text-zinc-950 leading-tight truncate mt-0.5">
              SATUKOTA AI
            </div>
          </div>
        </div>

        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup menu navigasi"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg bg-white border border-zinc-200 text-zinc-700 hover:text-zinc-950 shrink-0"
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Clean Grouped Navigation */}
      <nav aria-label="Navigasi utama SATUKOTA AI" className="flex-1 px-3.5 py-2 space-y-5 overflow-y-auto">
        <div className="space-y-0.5">
          <div className="px-3 pb-1.5 text-[11px] font-medium text-zinc-600">
            Menu Utama
          </div>
          {primaryNav.map(renderNavButton)}
        </div>

        {infraNav.length > 0 && (
          <div className="space-y-0.5 pt-4 border-t border-zinc-200/70">
            <div className="px-3 pb-1.5 text-[11px] font-medium text-zinc-600">
              Sistem
            </div>
            {infraNav.map(renderNavButton)}
          </div>
        )}
      </nav>

      {/* Quiet Service Line + Pinned Bottom User Card */}
      <div className="px-3.5 pb-3.5 pt-2.5 border-t border-zinc-200/70 space-y-2.5 shrink-0">
        <div className="px-2 flex items-center justify-between gap-2 text-[11px] text-zinc-600">
          {canUseMcp ? (
            <button
              type="button"
              onClick={() => handleSelect('system')}
              className="inline-flex items-center gap-1.5 hover:text-zinc-950 transition-colors min-w-0"
              title={colabOffline ? 'Server Colab tidak merespons, memakai fallback lokal' : 'Buka status Engine AI'}
            >
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isColab ? 'bg-[#059669]' : colabOffline ? 'bg-[#D97706]' : 'bg-[#0EA5E9]'
                }`}
              />
              <span className="truncate font-medium">
                {isColab ? 'Colab GPU' : colabOffline ? 'Colab mati (Lokal)' : 'Engine Lokal'}
              </span>
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <span
                aria-hidden="true"
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isColab ? 'bg-[#059669]' : colabOffline ? 'bg-[#D97706]' : 'bg-[#0EA5E9]'
                }`}
              />
              <span className="truncate font-medium">
                {isColab ? 'Colab GPU' : colabOffline ? 'Colab mati (Lokal)' : 'Engine Lokal'}
              </span>
            </span>
          )}

          {canResetDemo && (
            <button
              type="button"
              onClick={onResetDemo}
              disabled={resetting}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-950 disabled:opacity-50 shrink-0"
            >
              <RefreshCw
                aria-hidden="true"
                className={`w-3 h-3 ${resetting ? 'animate-spin' : ''}`}
              />
              <span>{resetting ? 'Reset...' : 'Reset'}</span>
            </button>
          )}
        </div>

        <div className="rounded-xl bg-white border border-zinc-200/90 shadow-[var(--sk-shadow-card)] p-2.5 flex items-center gap-2.5">
          <div
            aria-hidden="true"
            className="w-8 h-8 rounded-lg bg-zinc-100 border border-zinc-200 text-zinc-800 font-mono text-[11px] font-semibold flex items-center justify-center shrink-0"
          >
            {getInitials(currentUser.full_name)}
          </div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold text-zinc-950 truncate leading-tight">
              {currentUser.full_name}
            </div>
            <div className="text-[11px] text-zinc-600 truncate mt-0.5">
              {currentUser.role === 'WALIDATA' ? 'Walidata Makassar' : currentUser.role_label}
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label={`Keluar dari akun ${currentUser.username}`}
            title="Keluar"
            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-100 hover:text-[#9F1239] transition-colors shrink-0"
          >
            <LogOut aria-hidden="true" className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-[236px] shrink-0 sticky top-0 h-screen">
        {sidebarInner(false)}
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div
          id="mobile-sidebar"
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi SATUKOTA AI"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <button
            type="button"
            aria-label="Tutup latar menu"
            onClick={onCloseMobile}
            className="fixed inset-0 bg-zinc-950/35"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-[var(--sk-shadow-overlay)]">
            {sidebarInner(true)}
          </aside>
        </div>
      )}
    </>
  );
}
