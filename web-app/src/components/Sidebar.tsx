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
  badge?: string;
  badgeClass?: string;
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
        badge: openConflicts > 0 ? `${openConflicts}` : undefined,
        badgeClass:
          openConflicts >= 3
            ? 'bg-[#B91C1C] text-white'
            : 'bg-[#FACC15] text-[#1E3A8A]',
      },
      {
        key: 'connector',
        label: 'Sambungkan OPD',
        icon: Database,
        badge: `${connectedCount}/${totalAgencies}`,
        badgeClass:
          connectedCount < totalAgencies
            ? 'bg-[#FACC15] text-[#1E3A8A]'
            : 'bg-[#047857] text-white',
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
        className={`w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-md text-sm transition-colors focus-visible:outline-2 focus-visible:outline-[#FACC15] focus-visible:outline-offset-2 ${
          active
            ? 'bg-[#1E3A8A] text-[#FACC15] font-semibold border-l-4 border-[#FACC15]'
            : 'text-white hover:bg-white/12 active:bg-white/20 font-medium border-l-4 border-transparent'
        }`}
      >
        <Icon
          aria-hidden="true"
          className={`w-4 h-4 shrink-0 ${active ? 'text-[#FACC15]' : 'text-white'}`}
        />
        <span className="flex-1 text-left truncate">{item.label}</span>
        {item.badge && (
          <span
            className={`sk-tabular text-[11px] font-bold px-2 py-0.5 rounded shrink-0 ${item.badgeClass}`}
          >
            {item.badge}
          </span>
        )}
      </button>
    );
  };

  const sidebarInner = (isMobileDrawer: boolean) => (
    <div className="flex flex-col h-full bg-[#2563EB] text-white">
      {/* Brand Header (text-only per user preference) */}
      <div className="px-5 h-16 border-b border-white/20 flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="font-extrabold text-base text-white leading-tight tracking-wide">
            SATUKOTA AI
          </div>
          <div className="text-xs text-[#EFF6FF] truncate">Pemkot Makassar</div>
        </div>
        {isMobileDrawer && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup menu navigasi"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-md text-white hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-[#FACC15]"
          >
            <X aria-hidden="true" className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Grouped Navigation */}
      <nav aria-label="Navigasi utama SATUKOTA AI" className="flex-1 p-3 space-y-5 overflow-y-auto">
        <div className="space-y-1">
          <div className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-[#EFF6FF]">
            Verifikasi &amp; Data
          </div>
          {primaryNav.map(renderNavButton)}
        </div>

        {infraNav.length > 0 && (
          <div className="space-y-1 pt-2 border-t border-white/15">
            <div className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-[#EFF6FF]">
              Infrastruktur
            </div>
            {infraNav.map(renderNavButton)}
          </div>
        )}
      </nav>

      {/* Engine Status, Role Controls & Logout Footer */}
      <div className="p-4 border-t border-white/20 space-y-2.5 shrink-0">
        {canUseMcp ? (
          <button
            type="button"
            onClick={() => handleSelect('system')}
            className="w-full min-h-[44px] text-left px-3.5 py-2.5 rounded-md bg-[#1E3A8A] hover:bg-[#172554] active:bg-[#172554] border border-white/20 transition-colors focus-visible:outline-2 focus-visible:outline-[#FACC15]"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#E0ECFF] font-medium">Engine AI</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${isColab ? 'bg-[#34D399]' : 'bg-[#FACC15]'}`}
                />
                {isColab ? 'Colab GPU' : 'Lokal'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-[#E0ECFF] mt-1">
              <span>MCP Server</span>
              <span className="text-[#FACC15] font-semibold">10 Tools Aktif</span>
            </div>
            {colabOffline && (
              <div className="text-[11px] text-[#FDE68A] mt-1">
                Colab mati (pakai cadangan lokal)
              </div>
            )}
          </button>
        ) : (
          <div className="px-3.5 py-2.5 rounded-md bg-[#1E3A8A] border border-white/20">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#E0ECFF] font-medium">Engine AI</span>
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <span
                  aria-hidden="true"
                  className={`w-2 h-2 rounded-full ${isColab ? 'bg-[#34D399]' : 'bg-[#FACC15]'}`}
                />
                {isColab ? 'Colab GPU' : 'Lokal'}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-[#E0ECFF] mt-1">
              <span>Akses OPD</span>
              <span className="text-[#FACC15] font-semibold">{currentUser.agency_name}</span>
            </div>
            {colabOffline && (
              <div className="text-[11px] text-[#FDE68A] mt-1">
                Colab mati (pakai cadangan lokal)
              </div>
            )}
          </div>
        )}

        {canResetDemo && (
          <button
            type="button"
            onClick={onResetDemo}
            disabled={resetting}
            className="w-full min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-[#1E3A8A]/70 hover:bg-[#1E3A8A] active:bg-[#172554] border border-white/25 text-white text-xs font-semibold transition-colors disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-[#FACC15]"
          >
            <RefreshCw aria-hidden="true" className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            {resetting ? 'Mereset Data...' : 'Reset Demo'}
          </button>
        )}

        <button
          type="button"
          onClick={onLogout}
          className="w-full min-h-[42px] flex items-center justify-center gap-2 px-3 py-2 rounded-md bg-white/10 hover:bg-white/20 active:bg-white/25 border border-white/20 text-white text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-[#FACC15]"
        >
          <LogOut aria-hidden="true" className="w-3.5 h-3.5" />
          <span>Keluar ({currentUser.username})</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sticky Sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 sticky top-0 h-screen shadow-[var(--sk-shadow-shell)]">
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
            className="fixed inset-0 bg-slate-900/50"
          />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-[var(--sk-shadow-overlay)]">
            {sidebarInner(true)}
          </aside>
        </div>
      )}
    </>
  );
}
