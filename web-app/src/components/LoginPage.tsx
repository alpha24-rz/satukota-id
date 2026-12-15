import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, Server, ShieldCheck } from 'lucide-react';
import {
  api,
  getApiBaseUrl,
  isLocalHostOrigin,
  setApiBaseUrl,
  setAuthToken,
} from '../api';
import type { AuthUser, DemoAccountOption } from '../types';

interface LoginPageProps {
  onLoginSuccess: (user: AuthUser) => void;
}

const DEMO_DEFAULT_PASS = 'makassar2026';
const REMEMBER_USER_KEY = 'simpul_remembered_username';
const LEGACY_REMEMBER_USER_KEY = 'satukota_remembered_username';

const OPD_SHORT_LABELS: Record<string, string> = {
  DISDUKCAPIL: 'Disdukcapil',
  DINSOS: 'Dinas Sosial',
  DINKES: 'Dinas Kesehatan',
  PU: 'Dinas PU',
  DLH: 'DLH',
};

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [username, setUsername] = useState(() => {
    try {
      return (
        window.localStorage.getItem(REMEMBER_USER_KEY) ||
        window.localStorage.getItem(LEGACY_REMEMBER_USER_KEY) ||
        ''
      );
    } catch {
      return '';
    }
  });
  const [rememberMe, setRememberMe] = useState(() => {
    try {
      return Boolean(
        window.localStorage.getItem(REMEMBER_USER_KEY) ||
        window.localStorage.getItem(LEGACY_REMEMBER_USER_KEY)
      );
    } catch {
      return false;
    }
  });
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountOption[]>([]);

  // Dynamic Backend URL support (for Vercel frontend -> Google Colab backend tunnel)
  const [backendUrlInput, setBackendUrlInput] = useState(() => getApiBaseUrl());
  const [showBackendConfig, setShowBackendConfig] = useState(false);
  const [checkingBackend, setCheckingBackend] = useState(false);
  const [backendNotice, setBackendNotice] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const loadDemoAccounts = useCallback(async () => {
    try {
      const list = await api.getDemoAccounts();
      setDemoAccounts(list);
      const currentBase = getApiBaseUrl();
      if (currentBase) {
        setBackendNotice({
          ok: true,
          message: `Terhubung ke backend: ${currentBase}`,
        });
      }
    } catch {
      setDemoAccounts([]);
      if (!isLocalHostOrigin()) {
        setShowBackendConfig(true);
        setBackendNotice({
          ok: false,
          message:
            'Backend Colab belum tersambung. Tempel URL https://xxxx.trycloudflare.com dari notebook Colab di bawah ini.',
        });
      }
    }
  }, []);

  useEffect(() => {
    loadDemoAccounts();
  }, [loadDemoAccounts]);

  const handleConnectBackend = async (rawUrl: string) => {
    setCheckingBackend(true);
    setError(null);
    setBackendNotice(null);
    try {
      const normalized = setApiBaseUrl(rawUrl);
      setBackendUrlInput(normalized);
      const health = await api.checkHealth(normalized);
      if (health.status !== 'ok') {
        throw new Error('Status backend tidak normal.');
      }
      const modeText =
        health.ai?.mode === 'COLAB_REMOTE'
          ? `Colab GPU (${health.ai.gpu_name || 'aktif'})`
          : 'Lokal';
      setBackendNotice({
        ok: true,
        message: `Backend terhubung (${modeText}). Siap masuk.`,
      });
      await loadDemoAccounts();
    } catch (err) {
      setBackendNotice({
        ok: false,
        message:
          err instanceof Error
            ? `Gagal terhubung ke backend (${err.message}). Pastikan cell Colab sedang berjalan.`
            : 'Gagal terhubung ke backend Colab.',
      });
    } finally {
      setCheckingBackend(false);
    }
  };

  const persistRemembered = (cleanUser: string, shouldRemember: boolean) => {
    try {
      if (shouldRemember && cleanUser) {
        window.localStorage.setItem(REMEMBER_USER_KEY, cleanUser);
        window.localStorage.removeItem(LEGACY_REMEMBER_USER_KEY);
      } else {
        window.localStorage.removeItem(REMEMBER_USER_KEY);
        window.localStorage.removeItem(LEGACY_REMEMBER_USER_KEY);
      }
    } catch {
      // Abaikan jika penyimpanan browser dibatasi
    }
  };

  const executeLogin = async (u: string, p: string, quickKey?: string) => {
    const cleanUser = u.trim();
    if (!cleanUser || !p) {
      setError('Masukkan username dan kata sandi terlebih dahulu.');
      return;
    }
    setError(null);
    if (quickKey) setQuickBusy(quickKey);
    else setSubmitting(true);

    try {
      const res = await api.login(cleanUser, p);
      persistRemembered(cleanUser, rememberMe);
      setAuthToken(res.access_token);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk ke SIMPUL. Pastikan server backend aktif.'
      );
      if (!isLocalHostOrigin()) {
        setShowBackendConfig(true);
      }
    } finally {
      setSubmitting(false);
      setQuickBusy(null);
    }
  };

  const walidataAccount = demoAccounts.find((a) => a.role === 'WALIDATA');
  const opdAccounts = demoAccounts.filter((a) => a.role === 'OPD_OPERATOR');

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-white text-zinc-900">
      {/* Left Half: Full-Bleed Makassar Landmark Background Panel */}
      <aside className="relative overflow-hidden min-h-[340px] sm:min-h-[400px] lg:min-h-screen bg-[#071320] text-white border-b lg:border-b-0 lg:border-r border-zinc-200/80 px-6 py-7 sm:px-10 sm:py-9 lg:px-12 lg:py-10 flex flex-col justify-between gap-10">
        {/* Full-bleed hero image (HTML img with intrinsic dimensions & high priority per R-40) */}
        <img
          src="/makassar-login-illustration.webp"
          alt=""
          aria-hidden="true"
          width={1024}
          height={683}
          fetchPriority="high"
          className="absolute inset-0 w-full h-full object-cover object-center select-none pointer-events-none"
        />

        {/* Purposeful top + bottom scrim leaving center landmarks clear while guaranteeing WCAG AA contrast (R-25) */}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#071320]/80 via-[#071320]/35 via-22% to-transparent pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-[#071320]/95 via-[#071320]/75 via-38% to-transparent pointer-events-none"
        />

        {/* Top Brand Row */}
        <div className="relative z-10 flex items-center justify-between gap-4">
          <div className="inline-flex items-center gap-3">
            <img
              src="/logo-simpul.webp"
              alt="Logo SIMPUL"
              width={44}
              height={44}
              className="w-10 h-10 sm:w-11 sm:h-11 object-contain shrink-0 drop-shadow-[0_2px_8px_rgba(7,19,32,0.55)]"
            />
            <span className="font-extrabold text-xl sm:text-[22px] tracking-[0.04em] leading-none text-white drop-shadow-[0_1px_6px_rgba(7,19,32,0.6)]">
              SIMPUL
            </span>
          </div>
          <span className="font-mono text-[11px] font-medium px-2.5 py-1 rounded-lg bg-[#071320]/70 border border-white/15 text-slate-100 shrink-0">
            Kota Makassar
          </span>
        </div>

        {/* Bottom Copy & Footer Over Deep Contrast Scrim */}
        <div className="relative z-10 mt-auto space-y-6 pt-24 lg:pt-32">
          <div className="max-w-lg">
            <div className="w-8 h-[3px] rounded-full bg-[#38BDF8] mb-4" aria-hidden="true" />
            <h2 className="text-xl sm:text-2xl lg:text-[30px] font-semibold leading-snug tracking-tight text-white">
              Verifikasi data lintas-OPD Kota Makassar dalam satu layar.
            </h2>
            <p className="mt-2.5 text-xs sm:text-sm text-slate-200 leading-relaxed">
              Masuk untuk menyelaraskan data antar-instansi, memeriksa hasil verval otomatis, dan menjaga kepatuhan privasi UU PDP.
            </p>
          </div>

          <div className="pt-4 border-t border-white/15 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-200">
            <span>&copy; 2026 SIMPUL &middot; Pemerintah Kota Makassar</span>
            <span>Kepatuhan UU PDP &amp; SPBE</span>
          </div>
        </div>
      </aside>

      {/* Right Half: Centered Pure White Login Form */}
      <main className="bg-white flex items-center justify-center px-6 py-10 sm:px-12">
        <div className="w-full max-w-[392px]">
          <div className="text-center">
            <h1 className="text-2xl sm:text-[26px] font-semibold tracking-tight text-zinc-950">
              Selamat Datang
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-zinc-600">
              Masukkan username dan kata sandi akun instansi Anda.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-6 p-3.5 rounded-lg bg-[#FFF1F2] border border-rose-200 text-xs text-[#9F1239] flex items-start gap-2"
            >
              <AlertCircle aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              executeLogin(username, password);
            }}
            className="mt-7 space-y-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="login-username" className="block text-xs font-medium text-zinc-800">
                Username
              </label>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="walidata atau opd.dinsos"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-lg border border-zinc-200 bg-white text-sm text-zinc-950 placeholder:text-zinc-500 focus:border-[#0EA5E9] transition-colors"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="login-password" className="block text-xs font-medium text-zinc-800">
                Kata Sandi
              </label>
              <div className="relative">
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  className="w-full min-h-[42px] pl-3.5 pr-11 py-2 rounded-lg border border-zinc-200 bg-white text-sm text-zinc-950 placeholder:text-zinc-500 focus:border-[#0EA5E9] transition-colors"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-md text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                >
                  {showPassword ? (
                    <EyeOff aria-hidden="true" className="w-4 h-4" />
                  ) : (
                    <Eye aria-hidden="true" className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between pt-0.5">
              <label
                htmlFor="login-remember"
                className="inline-flex items-center gap-2 text-xs text-zinc-700 select-none"
              >
                <input
                  id="login-remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRememberMe(checked);
                    if (!checked) persistRemembered('', false);
                  }}
                  className="w-4 h-4 rounded border-zinc-300 accent-[#18181B]"
                />
                <span>Ingat username saya</span>
              </label>
              <span className="text-xs text-zinc-600">Audit Trail Aktif</span>
            </div>

            <button
              type="submit"
              disabled={submitting || quickBusy !== null}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-sm font-medium transition-colors disabled:opacity-50"
            >
              {submitting ? 'Memverifikasi...' : 'Masuk'}
            </button>
          </form>

          {demoAccounts.length > 0 && (
            <div className="mt-7">
              <div className="relative flex items-center justify-center">
                <div className="w-full border-t border-zinc-200" />
                <span className="bg-white px-3 font-mono text-[10px] font-medium tracking-wider text-zinc-600 uppercase whitespace-nowrap">
                  Atau Masuk Cepat (Demo)
                </span>
                <div className="w-full border-t border-zinc-200" />
              </div>

              <div className="mt-4 space-y-2">
                {walidataAccount && (
                  <button
                    type="button"
                    disabled={submitting || quickBusy !== null}
                    onClick={() => {
                      setUsername(walidataAccount.username);
                      setPassword(DEMO_DEFAULT_PASS);
                      executeLogin(
                        walidataAccount.username,
                        DEMO_DEFAULT_PASS,
                        walidataAccount.username
                      );
                    }}
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 hover:border-zinc-300 text-zinc-950 text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                  >
                    <ShieldCheck aria-hidden="true" className="w-4 h-4 text-[#0369A1]" />
                    <span>
                      {quickBusy === walidataAccount.username
                        ? 'Masuk sebagai Walidata...'
                        : 'Walidata (Diskominfo & Bappeda)'}
                    </span>
                  </button>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {opdAccounts.map((acc) => {
                    const label =
                      OPD_SHORT_LABELS[acc.agency_code || ''] || acc.agency_code || acc.username;
                    return (
                      <button
                        key={acc.username}
                        type="button"
                        disabled={submitting || quickBusy !== null}
                        onClick={() => {
                          setUsername(acc.username);
                          setPassword(DEMO_DEFAULT_PASS);
                          executeLogin(acc.username, DEMO_DEFAULT_PASS, acc.username);
                        }}
                        className="min-h-[38px] px-2.5 py-2 rounded-lg border border-zinc-200 bg-white hover:bg-zinc-50 hover:border-zinc-300 text-zinc-800 text-xs font-medium transition-colors disabled:opacity-50 truncate"
                      >
                        {quickBusy === acc.username ? 'Masuk...' : label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          <p className="mt-6 text-center text-xs text-zinc-600">
            Sandi akun demo:{' '}
            <code className="font-mono font-semibold text-zinc-900">{DEMO_DEFAULT_PASS}</code>
            {' · '}
            <button
              type="button"
              onClick={() => setShowBackendConfig((v) => !v)}
              className="text-[#0369A1] font-medium hover:underline"
            >
              {showBackendConfig ? 'Tutup URL Server' : 'URL Server Backend'}
            </button>
          </p>

          {/* Optional Runtime Backend URL Connector (Vercel -> Google Colab Tunnel) */}
          {showBackendConfig && (
            <div className="mt-4 rounded-xl bg-[#F7F7F8] border border-zinc-200/90 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-900 inline-flex items-center gap-1.5">
                  <Server aria-hidden="true" className="w-3.5 h-3.5 text-[#0369A1]" />
                  <span>URL Server Backend (Colab / API)</span>
                </span>
                {getApiBaseUrl() && (
                  <button
                    type="button"
                    onClick={() => handleConnectBackend('')}
                    disabled={checkingBackend}
                    className="text-[11px] font-medium text-zinc-600 hover:text-zinc-950"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="flex gap-2">
                <label htmlFor="backend-url-input" className="sr-only">
                  URL Server Backend SIMPUL
                </label>
                <input
                  id="backend-url-input"
                  type="url"
                  value={backendUrlInput}
                  onChange={(e) => setBackendUrlInput(e.target.value)}
                  placeholder="https://xxxx.trycloudflare.com"
                  className="flex-1 h-9 px-3 rounded-lg border border-zinc-200 bg-white font-mono text-xs text-zinc-950 placeholder:text-zinc-500"
                />
                <button
                  type="button"
                  disabled={checkingBackend}
                  onClick={() => handleConnectBackend(backendUrlInput)}
                  className="h-9 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] text-white text-xs font-medium disabled:opacity-50 shrink-0"
                >
                  {checkingBackend ? 'Cek...' : 'Hubungkan'}
                </button>
              </div>

              {backendNotice && (
                <div
                  role={backendNotice.ok ? 'status' : 'alert'}
                  className={`text-[11px] leading-relaxed flex items-start gap-1.5 ${backendNotice.ok ? 'text-[#065F46]' : 'text-[#9F1239]'
                    }`}
                >
                  {backendNotice.ok ? (
                    <CheckCircle2 aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle aria-hidden="true" className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  )}
                  <span>{backendNotice.message}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
