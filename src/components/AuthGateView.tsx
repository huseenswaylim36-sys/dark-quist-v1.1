import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';
import type { DiscordOAuthStatus } from '../lib/types';

interface AuthGateViewProps {
  googleLoading: boolean;
  authError: string | null;
  discordStatus: DiscordOAuthStatus;
  onSignInGoogle: () => Promise<void>;
  onDiscordConnected: () => Promise<void>;
}

export const AuthGateView: React.FC<AuthGateViewProps> = ({
  googleLoading,
  authError,
  onSignInGoogle,
  onDiscordConnected,
}) => {
  const [discordLoading, setDiscordLoading] = useState(false);
  const [discordNotice, setDiscordNotice] = useState<string | null>(null);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setDiscordLoading(false);
        setDiscordNotice(null);
        void onDiscordConnected();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setDiscordLoading(false);
        setDiscordNotice(event.data.error || 'تعذر إتمام تسجيل الدخول عبر ديسكورد.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [onDiscordConnected]);

  const handleDiscordLogin = async () => {
    setDiscordNotice(null);
    setDiscordLoading(true);
    try {
      const res = await fetch('/api/auth/discord/url', {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        configured?: boolean;
        url?: string;
        error?: string;
      };
      if (!data.configured || !data.url) {
        setDiscordLoading(false);
        setDiscordNotice(
          'خدمة الدخول عبر ديسكورد غير مهيأة حالياً، يمكنك تسجيل الدخول مباشرة عبر جوجل بالأسفل.'
        );
        return;
      }

      const popup = window.open(data.url, 'discord_oauth_popup', 'width=540,height=720');
      if (!popup) {
        setDiscordLoading(false);
        setDiscordNotice('يرجى السماح بالنوافذ المنبثقة (Popups) لإتمام تسجيل الدخول.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setDiscordLoading(false);
        try {
          const stRes = await fetch('/api/auth/discord/status', {
            credentials: 'include',
            cache: 'no-store',
          });
          if (stRes.ok) {
            const st = (await stRes.json()) as DiscordOAuthStatus;
            if (st.connected) {
              await onDiscordConnected();
              return;
            }
          }
          setDiscordNotice('أُغلقت نافذة ديسكورد قبل إتمام تسجيل الدخول. حاول مرة أخرى أو استخدم جوجل.');
        } catch {
          // Ignore transient status check errors
        }
      }, 500);
    } catch (err) {
      setDiscordLoading(false);
      setDiscordNotice(
        err instanceof Error ? err.message : 'تعذر الاتصال بخدمة تسجيل الدخول.'
      );
    }
  };

  return (
    <div className="min-h-screen bg-black text-white flex items-center justify-center p-5 sm:p-8">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 rounded-2xl border border-white/15 bg-[#090909] overflow-hidden">
        {/* Visual Monochrome Identity + Security Shield Column */}
        <section className="lg:col-span-5 bg-black border-b lg:border-b-0 lg:border-l border-white/12 p-8 flex flex-col items-center justify-center text-center gap-6">
          <div className="relative">
            <img
              src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
              alt="Damnit"
              className="h-36 w-36 rounded-2xl object-cover border border-white/25 bg-black"
            />
            <div
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300"
              data-testid="security-shield-badge"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>موقع آمن ومحمي · AES-256</span>
            </div>
          </div>

          <div className="space-y-2">
            <h1 className="font-display text-3xl font-bold tracking-tight text-white" dir="ltr">
              Damnit
            </h1>
            <p className="text-xs text-zinc-300 leading-relaxed max-w-xs mx-auto">
              ديميت لإنجاز الكويستات والتحكم بحسابك بشكل مثالي.
            </p>
          </div>

          <div className="w-full rounded-xl border border-white/12 bg-[#080808] p-4 space-y-2.5 text-right text-xs text-zinc-300">
            <div className="flex items-center gap-2 text-white font-semibold pb-1 border-b border-white/10">
              <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>ضمان الأمان والحماية الشاملة</span>
            </div>
            <div className="flex items-center gap-2">
              <Lock className="h-3.5 w-3.5 text-white shrink-0" aria-hidden="true" />
              <span>تشفير كامل للتوكنات بمعيار AES-256-GCM داخل خزنة خاصة</span>
            </div>
            <div className="flex items-center gap-2">
              <KeyRound className="h-3.5 w-3.5 text-white shrink-0" aria-hidden="true" />
              <span>عزل تام لكل مستخدم دون تداخل بين الأجهزة والحسابات</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>حفظ تلقائي دائم للتوكنات والتقدم واتصال 24/7 بلا انقطاع</span>
            </div>
          </div>
        </section>

        {/* Sign-In Actions Column */}
        <section className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-between gap-6 bg-[#090909]">
          <div className="space-y-6">
            <div>
              <span className="text-[11px] uppercase tracking-widest text-zinc-400 font-mono">
                DAMNIT · SECURE VAULT ACCESS
              </span>
              <h2 className="mt-1.5 font-display text-2xl font-bold text-white">
                تسجيل الدخول للمتابعة
              </h2>
              <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
                سجّل دخولك بحساب ديسكورد أو جوجل لتُحفظ حساباتك، التوكنات، التقدم، والحالات تلقائياً على حسابك للأبد من أي جهاز.
              </p>
            </div>

            <div className="space-y-3">
              <button
                type="button"
                data-testid="login-discord-oauth"
                disabled={discordLoading || googleLoading}
                onClick={() => void handleDiscordLogin()}
                className="w-full flex items-center justify-between gap-3 rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 px-5 py-3.5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span className="flex items-center gap-2.5">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-5 w-5 fill-current shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z" />
                  </svg>
                  <span>
                    {discordLoading
                      ? 'جاري فتح نافذة ديسكورد...'
                      : 'تسجيل الدخول عبر ديسكورد (Discord OAuth)'}
                  </span>
                </span>
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                data-testid="login-google-firebase"
                disabled={googleLoading || discordLoading}
                onClick={() => void onSignInGoogle()}
                className="w-full flex items-center justify-between gap-3 rounded-xl border border-white/20 bg-black text-white hover:bg-white/10 disabled:opacity-50 px-5 py-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <span className="flex items-center gap-2.5">
                  <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                    />
                  </svg>
                  <span>
                    {googleLoading
                      ? 'جاري تسجيل الدخول والحفظ السحابي...'
                      : 'تسجيل الدخول عبر جوجل (حفظ سحابي دائم)'}
                  </span>
                </span>
                <ArrowLeft className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden="true" />
              </button>
            </div>

            {authError && (
              <div
                role="alert"
                className="rounded-xl border border-white/25 bg-white/5 px-4 py-3 text-xs text-white"
              >
                {authError}
              </div>
            )}

            {discordNotice && (
              <div
                role="status"
                className="rounded-xl border border-white/20 bg-black px-4 py-3 text-xs text-zinc-200 space-y-2"
              >
                <p>{discordNotice}</p>
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>اتصال مشفّر · خزنة محمية داخلياً وخارجياً</span>
            </span>
            <span className="font-mono text-zinc-400" dir="ltr">
              Damnit · B/W Edition
            </span>
          </div>
        </section>
      </div>
    </div>
  );
};
