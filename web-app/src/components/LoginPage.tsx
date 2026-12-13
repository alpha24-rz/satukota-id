import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  KeyRound,
  LogIn,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { api, setAuthToken } from '../api';
import type { AuthUser, DemoAccountOption } from '../types';

interface LoginPageProps {
  onLoginSuccess: (user: AuthUser) => void;
}

const DEMO_DEFAULT_PASS = 'makassar2026';

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [quickBusy, setQuickBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demoAccounts, setDemoAccounts] = useState<DemoAccountOption[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);

  useEffect(() => {
    api
      .getDemoAccounts()
      .then((list) => setDemoAccounts(list))
      .catch(() => setDemoAccounts([]))
      .finally(() => setLoadingAccounts(false));
  }, []);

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
      setAuthToken(res.access_token);
      onLoginSuccess(res.user);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal masuk ke SATUKOTA AI. Pastikan server backend aktif.'
      );
    } finally {
      setSubmitting(false);
      setQuickBusy(null);
    }
  };

  const walidataAccount = demoAccounts.find((a) => a.role === 'WALIDATA');
  const opdAccounts = demoAccounts.filter((a) => a.role === 'OPD_OPERATOR');

  return (
    <div className="min-h-screen bg-[var(--sk-canvas)] text-[var(--sk-ink-primary)] flex flex-col">
      {/* Makassar Civic Header Bar */}
      <header className="bg-[#2563EB] text-white border-b-4 border-[#FACC15] px-4 sm:px-8 py-4">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="font-extrabold text-lg tracking-wide leading-tight">SATUKOTA AI</div>
            <div className="text-xs text-[#EFF6FF]">
              Satu Data, Satu Kota Makassar: Jembatan Verifikasi Silang Lintas-OPD
            </div>
          </div>
          <div className="text-xs font-semibold px-3 py-1.5 rounded bg-[#1E3A8A] text-[#FACC15]">
            Autentikasi SPBE &amp; UU PDP
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Official Login Form */}
          <section
            aria-label="Formulir masuk akun SATUKOTA AI"
            className="lg:col-span-6 sk-panel p-6 sm:p-8 flex flex-col justify-between gap-6"
          >
            <div className="space-y-5">
              <div className="space-y-1.5">
                <h1 className="text-xl font-extrabold text-slate-900">
                  Masuk ke Portal Verifikasi OPD
                </h1>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Hak akses data, unggahan CSV instansi, serta izin buka sensor NIK (UU PDP) disesuaikan otomatis dengan peran akun yang masuk.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="p-3.5 rounded-md bg-[#FFE4E6] border border-rose-300 text-xs text-[#9F1239] flex items-start gap-2"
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
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label htmlFor="login-username" className="block text-xs font-bold text-slate-800">
                    Username Akun
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Contoh: walidata atau opd.dinsos"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-md border border-[var(--sk-border)] bg-white text-sm text-slate-900 placeholder:text-slate-500"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="block text-xs font-bold text-slate-800">
                    Kata Sandi
                  </label>
                  <div className="relative">
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi akun"
                      className="w-full min-h-[44px] pl-3.5 pr-11 py-2 rounded-md border border-[var(--sk-border)] bg-white text-sm text-slate-900 placeholder:text-slate-500"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    >
                      {showPassword ? (
                        <EyeOff aria-hidden="true" className="w-4 h-4" />
                      ) : (
                        <Eye aria-hidden="true" className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting || quickBusy !== null}
                  className="w-full min-h-[44px] px-4 py-2.5 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] active:bg-[#1E3A8A] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <LogIn aria-hidden="true" className="w-4 h-4" />
                  <span>{submitting ? 'Memverifikasi Akun...' : 'Masuk'}</span>
                </button>
              </form>
            </div>

            <div className="pt-4 border-t border-[var(--sk-border-subtle)] flex items-start gap-2.5 text-xs text-slate-600">
              <KeyRound aria-hidden="true" className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Seluruh aktivitas login, unggah data OPD, pembukaan sensor NIK, dan penyelesaian konflik dicatat otomatis pada Audit Trail SPBE.
              </p>
            </div>
          </section>

          {/* Right: 1-Click Demo Role Switcher Panel */}
          <section
            aria-label="Akses cepat akun demo"
            className="lg:col-span-6 sk-panel p-6 sm:p-7 flex flex-col justify-between gap-4 bg-[#F8FAFC]"
          >
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">
                    Isi Cepat Akun Demo (2 Peran)
                  </h2>
                  <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-white border border-[var(--sk-border)] text-slate-700">
                    Sandi: {DEMO_DEFAULT_PASS}
                  </span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Pilih salah satu akun di bawah untuk langsung masuk melalui autentikasi server dan menguji perbedaan hak akses Walidata vs Operator OPD.
                </p>
              </div>

              {loadingAccounts ? (
                <div role="status" className="py-10 text-center text-xs text-slate-600">
                  Memuat daftar akun demo...
                </div>
              ) : demoAccounts.length === 0 ? (
                <div className="p-4 rounded-md bg-white border border-[var(--sk-border)] text-xs text-slate-600">
                  Daftar akun demo tidak dapat dimuat. Masukkan username secara manual (misalnya <code>walidata</code> atau <code>opd.dinsos</code>).
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Role 1: WALIDATA */}
                  {walidataAccount && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#1E3A8A]">
                        Peran 1: Walidata &amp; Koordinator (Akses Penuh)
                      </div>
                      <button
                        type="button"
                        disabled={submitting || quickBusy !== null}
                        onClick={() => {
                          setUsername(walidataAccount.username);
                          setPassword(DEMO_DEFAULT_PASS);
                          executeLogin(walidataAccount.username, DEMO_DEFAULT_PASS, walidataAccount.username);
                        }}
                        className="w-full min-h-[56px] text-left p-3.5 rounded-md bg-[#1E3A8A] hover:bg-[#172554] active:bg-[#172554] text-white border-l-4 border-[#FACC15] transition-colors flex items-center justify-between gap-3 disabled:opacity-60"
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <ShieldCheck aria-hidden="true" className="w-5 h-5 text-[#FACC15] shrink-0 mt-0.5" />
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white flex flex-wrap items-center gap-2">
                              <span>{walidataAccount.full_name}</span>
                              <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-white/15 text-[#FACC15]">
                                {walidataAccount.username}
                              </span>
                            </div>
                            <div className="text-[11px] text-[#E0ECFF] mt-0.5">
                              Akses 5 OPD, buka sensor NIK, kelola konflik, MCP &amp; Audit Trail
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-bold text-[#FACC15] shrink-0">
                          {quickBusy === walidataAccount.username ? 'Masuk...' : 'Masuk'}
                        </span>
                      </button>
                    </div>
                  )}

                  {/* Role 2: 5 OPD Operators */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-700">
                      Peran 2: Operator Per OPD (Terisolasi per Instansi)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {opdAccounts.map((acc) => (
                        <button
                          key={acc.username}
                          type="button"
                          disabled={submitting || quickBusy !== null}
                          onClick={() => {
                            setUsername(acc.username);
                            setPassword(DEMO_DEFAULT_PASS);
                            executeLogin(acc.username, DEMO_DEFAULT_PASS, acc.username);
                          }}
                          className="min-h-[56px] text-left p-3 rounded-md bg-white hover:bg-[#EFF6FF] active:bg-blue-100 border border-[var(--sk-border)] hover:border-[#2563EB] transition-colors flex items-start justify-between gap-2 disabled:opacity-60"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <Building2 aria-hidden="true" className="w-3.5 h-3.5 text-[#2563EB] shrink-0" />
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {acc.agency_code}
                              </span>
                            </div>
                            <div className="font-mono text-[11px] text-[#1D4ED8] mt-0.5">
                              {acc.username}
                            </div>
                            <div className="text-[11px] text-slate-600 truncate">
                              {acc.title}
                            </div>
                          </div>
                          <span className="text-[11px] font-semibold text-[#1D4ED8] shrink-0 mt-0.5">
                            {quickBusy === acc.username ? '...' : 'Masuk'}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-[var(--sk-border)] flex items-center gap-2 text-xs text-slate-600">
              <UserCheck aria-hidden="true" className="w-4 h-4 text-[#047857] shrink-0" />
              <span>
                Operator OPD hanya dapat mengunggah dan melihat data sesuai kewenangan dinasnya (NIK tetap disamarkan).
              </span>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}

