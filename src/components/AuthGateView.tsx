import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  KeyRound,
  Layers,
  ListChecks,
  Lock,
  Radio,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';
import type { DiscordOAuthStatus } from '../lib/types';

interface AuthGateViewProps {
  googleLoading: boolean;
  authError: string | null;
  discordStatus: DiscordOAuthStatus;
  onSignInGoogle: () => Promise<void>;
  onDiscordConnected: () => Promise<void>;
}

type ExampleTabId = 'quests' | 'presence' | 'voice' | 'accounts';

interface ExampleShowcaseItem {
  id: ExampleTabId;
  label: string;
  headline: string;
  summary: string;
  metrics: Array<{ label: string; value: string }>;
  highlights: string[];
  previewTitle: string;
  previewSubtitle: string;
  previewMeta: string;
  previewProgress?: number;
}

const EXAMPLE_TABS: ExampleShowcaseItem[] = [
  {
    id: 'quests',
    label: 'الكويستات التلقائية 30ث',
    headline: 'فحص كل 30 ثانية وإنجاز فوري لكويستات الألعاب التفاعلية والفيديو والبث',
    summary:
      'يعمل الخادم على التقاط أي مهمة جديدة في حساباتك وتنفيذ نبضاتها بتسلسل آمن يمنع تجاوز حدود ديسكورد، بالتوازي عبر الحساب الأساسي والحسابات الفرعية.',
    metrics: [
      { label: 'دورة الفحص', value: 'كل 30 ثانية' },
      { label: 'طابور الأمان', value: 'Anti-Limit نشط' },
      { label: 'دعم الحسابات', value: 'متعدد بالتوازي' },
    ],
    highlights: [
      'أولوية تلقائية لألعاب شاشة ديسكورد التفاعلية (PLAY_ACTIVITY) والفيديو والبث.',
      'تشغيل مهام حساب واحد أو جميع الحسابات المربوطة بضغطة واحدة.',
      'إيقاف وقراءة ترويسات Rate-Limit قبل حدوث أي تقييد أو تسجيل خروج.',
    ],
    previewTitle: 'VALORANT Champions · PLAY_ACTIVITY',
    previewSubtitle: 'مكافأة: إطار أفاتار موسمي · قيد الإنجاز التلقائي',
    previewMeta: '12:24 / 15:00 · متبقي 02:36',
    previewProgress: 83,
  },
  {
    id: 'presence',
    label: 'الحالات والأنشطة',
    headline: 'تحكم كامل بالحالة النصية، اللعب، الاستماع، المشاهدة، والمنافسة',
    summary:
      'شغّل عدة أنشطة متزامنة أو وزّعها على جداول زمنية دقيقة (من — إلى) مع طابور أغانٍ وحلقات تتقدم تلقائياً عند انتهاء مدة كل مقطع.',
    metrics: [
      { label: 'أنماط النشاط', value: '5 أنواع + نصية' },
      { label: 'الجدولة الزمنية', value: 'من — إلى تلقائي' },
      { label: 'التزامن المباشر', value: 'Gateway حي' },
    ],
    highlights: [
      'عد تصاعدي وتنازلي حقيقي مع أزرار روابط مخصصة وصور متوافقة.',
      'طابور تلقائي للأغاني والحلقات مع انتقال ذكي للحلقة التالية.',
      'تدوير آلي للحالة الشخصية (Status Rotator) بفواصل زمنية آمنة.',
    ],
    previewTitle: 'يشاهد: Attack on Titan · الموسم الأخير',
    previewSubtitle: 'الحلقة 12 · متبقي 14:10 على نهاية الحلقة',
    previewMeta: 'حالة نصية: متصل 24/7 على ديميت',
    previewProgress: 64,
  },
  {
    id: 'voice',
    label: 'الروم الصوتي 24/7',
    headline: 'ثبات مستمر داخل الرومات الصوتية مع إعادة وصل ذاتية وبث Go-Live',
    summary:
      'أدخل الحساب الأساسي والحسابات الفرعية في رومات صوتية مستقلة في وقت واحد مع نبض Voice WebSocket مستمر ورفع ساعات شارة البث.',
    metrics: [
      { label: 'اتصال الصوت', value: 'Voice WS ثنائي' },
      { label: 'التحكم الفردي', value: 'مستقل لكل حساب' },
      { label: 'استعادة السكون', value: '/api/uptime/ping' },
    ],
    highlights: [
      'دخول وإخراج جماعي أو فردي لكل حساب في سيرفر وروم مخصص.',
      'إعادة دخول خلال لحظات في حال النقل أو الطرد من الروم.',
      'رابط جاهز لـ UptimeRobot لإبقاء الخادم مستيقظاً 24/7 عند إطفاء جهازك.',
    ],
    previewTitle: 'غرفة #AFK Lounge · ثبات صوتي مشترك',
    previewSubtitle: '3 حسابات متصلة بالتوازي · Go-Live + مراقب بث',
    previewMeta: 'صامت · مكتوم · استمرارية 14.5 ساعة',
    previewProgress: 92,
  },
  {
    id: 'accounts',
    label: 'الأساسي والفرعية',
    headline: 'عزل ذكي بين الحساب الأساسي والحسابات الفرعية داخل خزنة AES-256',
    summary:
      'أول حساب تضيفه يصبح تلقائياً الحساب الأساسي للقيادة والحالة الرئيسية، بينما تنفذ الحسابات الإضافية مهامها وروماتها دون خطف الدور أو تضارب التوكنات.',
    metrics: [
      { label: 'التشفير', value: 'AES-256-GCM' },
      { label: 'العزل', value: 'لكل مستخدم فقط' },
      { label: 'ترقية الأساسي', value: 'بضغطة زر واحدة' },
    ],
    highlights: [
      'حفظ دائم للتوكنات والإعدادات على حسابك في ديسكورد أو جوجل السحابي.',
      'دمج تلقائي بين جلسة ديسكورد وجوجل حتى لا تفقد بياناتك أبداً.',
      'استيراد وتصدير نسخة احتياطية محمولة ومشفّرة بصيغة .damnit.',
    ],
    previewTitle: 'الأساسي: @MainAccount · الفرعية: 3 حسابات',
    previewSubtitle: 'خزنة معزولة ومشفّرة · استرجاع فوري من أي متصفح',
    previewMeta: 'مزامنة سحابية محمية · صفر تسريب للتوكن',
    previewProgress: 100,
  },
];

export const AuthGateView: React.FC<AuthGateViewProps> = ({
  googleLoading,
  authError,
  onSignInGoogle,
  onDiscordConnected,
}) => {
  const [discordLoading, setDiscordLoading] = useState(false);
  const [discordNotice, setDiscordNotice] = useState<string | null>(null);
  const [activeExample, setActiveExample] = useState<ExampleTabId>('quests');
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const authPanelRef = useRef<HTMLDivElement | null>(null);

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
          'خدمة الدخول عبر ديسكورد غير مهيأة حالياً، يمكنك تسجيل الدخول مباشرة عبر جوجل.'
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
          // Ignore transient status errors
        }
      }, 500);
    } catch (err) {
      setDiscordLoading(false);
      setDiscordNotice(
        err instanceof Error ? err.message : 'تعذر الاتصال بخدمة تسجيل الدخول.'
      );
    }
  };

  const scrollToSignIn = () => {
    authPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const currentExample =
    EXAMPLE_TABS.find((t) => t.id === activeExample) ?? EXAMPLE_TABS[0];

  return (
    <div className="min-h-screen ambient-canvas text-white flex flex-col">
      {/* Sticky 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          <span
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0"
            dir="ltr"
          >
            Damnit
          </span>

          <nav
            aria-label="التنقل التعريفي"
            className="hidden md:flex items-center gap-7 text-xs font-medium text-zinc-300"
          >
            <a href="#features" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              المميزات
            </a>
            <a href="#examples" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              أمثلة حية
            </a>
            <a href="#accounts" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              الحسابات
            </a>
            <a href="#security" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              الأمان
            </a>
          </nav>

          <button
            type="button"
            onClick={scrollToSignIn}
            data-testid="topbar-login-cta"
            className="inline-flex items-center gap-2 rounded-lg bg-white text-black hover:bg-zinc-200 px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span>تسجيل الدخول للتحكم بحسابك</span>
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Split Section */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-14 lg:pt-14 lg:pb-18">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Value Proposition + Direct Auth Access */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-between gap-8"
            >
              <div className="space-y-4">
                <p
                  className="text-[11px] font-mono tracking-widest uppercase text-emerald-400"
                  data-testid="security-shield-badge"
                >
                  DAMNIT · AES-256 VAULT · ANTI-LIMIT SHIELD
                </p>

                <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.16]">
                  ديميت لإنجاز الكويستات والتحكم بحسابك بشكل مثالي.
                </h1>

                <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-xl">
                  منصة تحكم متكاملة لحسابات ديسكورد: فحص وحل المهام كل 30 ثانية، تخصيص الحالات والأنشطة بالجدولة، تثبيت الروم الصوتي 24/7، وإدارة حساب أساسي مع حسابات فرعية بأمان تام.
                </p>
              </div>

              {/* Integrated Sign-In Box */}
              <div
                id="auth-access"
                ref={authPanelRef}
                className="rounded-2xl border border-white/15 bg-[#0A0A0A] p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-white">
                      ابدأ الدخول إلى مساحتك الخاصة
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      كل مستخدم يملك مساحة معزولة تُحفظ فيها التوكنات والإعدادات للأبد.
                    </p>
                  </div>
                  <ShieldCheck className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    data-testid="login-discord-oauth"
                    disabled={discordLoading || googleLoading}
                    onClick={() => void handleDiscordLogin()}
                    className="w-full flex items-center justify-between gap-2.5 rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 px-4 py-3 text-xs font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <svg
                        viewBox="0 0 24 24"
                        className="h-4 w-4 fill-current shrink-0"
                        aria-hidden="true"
                      >
                        <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z" />
                      </svg>
                      <span className="truncate">
                        {discordLoading ? 'جاري فتح ديسكورد...' : 'دخول عبر ديسكورد'}
                      </span>
                    </span>
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    data-testid="login-google-firebase"
                    disabled={googleLoading || discordLoading}
                    onClick={() => void onSignInGoogle()}
                    className="w-full flex items-center justify-between gap-2.5 rounded-xl border border-white/20 bg-black text-white hover:bg-white/10 disabled:opacity-50 px-4 py-3 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                        />
                      </svg>
                      <span className="truncate">
                        {googleLoading ? 'جاري الربط...' : 'دخول عبر جوجل السحابي'}
                      </span>
                    </span>
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                  </button>
                </div>

                {authError && (
                  <div
                    role="alert"
                    className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200"
                  >
                    {authError}
                  </div>
                )}

                {discordNotice && (
                  <div
                    role="status"
                    className="rounded-lg border border-white/15 bg-black px-3.5 py-2.5 text-xs text-zinc-200"
                  >
                    {discordNotice}
                  </div>
                )}
              </div>
            </motion.div>

            {/* Live Workspace Visual Snapshot */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 rounded-2xl border border-white/15 bg-[#0A0A0A] p-5 sm:p-6 flex flex-col justify-between gap-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
                    alt="معاينة Damnit"
                    className="h-11 w-11 rounded-xl object-cover border border-white/25 bg-black shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white">
                      معاينة لوحة التحكم الحية
                    </p>
                    <p className="text-xs text-zinc-400">
                      الأساسي + الفرعية · مهام تلقائية · حماية الليميت
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-emerald-400 whitespace-nowrap shrink-0">
                  AES-256 · READY
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="rounded-xl bg-black border border-white/10 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>كويست تفاعلي قيد الحل</span>
                    <ListChecks className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-bold text-white truncate">
                    Putt Party · PLAY_ACTIVITY
                  </p>
                  <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                    <div className="h-full w-4/5 bg-emerald-500" />
                  </div>
                  <p className="text-[11px] font-mono-tabular text-zinc-400">
                    80% · فحص دوري كل 30ث
                  </p>
                </div>

                <div className="rounded-xl bg-black border border-white/10 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>درع منع التقييد</span>
                    <ShieldCheck className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-bold text-white">
                    موازن طلبات ذكي
                  </p>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    بصمة عميل موحدة وقراءة حدود ديسكورد قبل كل طلب لمنع الخروج المفاجئ.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-black border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">توزيع الحسابات المربوطة</span>
                  <span className="text-zinc-400 font-mono-tabular">بالتوازي</span>
                </div>
                <div className="divide-y divide-white/10 text-xs">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-white font-medium">حساب القيادة · أساسي</span>
                    <span className="text-emerald-400">الحالة + الروم + المهام</span>
                  </div>
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-zinc-300">حساب إضافي #2 · فرعي</span>
                    <span className="text-zinc-400">مهام متوازية + روم مستقل</span>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </section>

        {/* Interactive Feature Examples */}
        <section
          id="examples"
          className="border-t border-white/10 bg-[#060606] py-14"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-mono text-emerald-400 uppercase tracking-wider">
                  أمثلة حية على ما يمكنك فعله داخل Damnit
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  جرّب استكشاف الأدوات قبل تسجيل الدخول
                </h2>
              </div>

              {/* Interactive Switcher Tabs */}
              <div
                role="tablist"
                aria-label="أمثلة خصائص المنصة"
                className="inline-flex flex-wrap gap-1.5 rounded-xl bg-black border border-white/12 p-1.5"
              >
                {EXAMPLE_TABS.map((tab) => {
                  const active = tab.id === activeExample;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveExample(tab.id)}
                      className={`relative rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active ? 'text-black' : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="landingExampleTabBg"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-white"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={currentExample.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-6 rounded-2xl border border-white/12 bg-[#0A0A0A] p-6 sm:p-8"
              >
                <div className="lg:col-span-7 space-y-5">
                  <div className="space-y-2">
                    <h3 className="font-display text-xl font-bold text-white">
                      {currentExample.headline}
                    </h3>
                    <p className="text-sm text-zinc-300 leading-relaxed">
                      {currentExample.summary}
                    </p>
                  </div>

                  <ul className="space-y-2.5 text-xs sm:text-sm text-zinc-200">
                    {currentExample.highlights.map((line) => (
                      <li key={line} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-xl bg-black border border-white/12 p-5">
                  <div className="grid grid-cols-3 gap-2.5 text-right border-b border-white/10 pb-4">
                    {currentExample.metrics.map((m) => (
                      <div key={m.label}>
                        <span className="block text-[11px] text-zinc-400">{m.label}</span>
                        <span className="mt-1 block text-xs font-bold font-mono-tabular text-white">
                          {m.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-sm font-bold text-white">
                      {currentExample.previewTitle}
                    </p>
                    <p className="text-xs text-zinc-300">
                      {currentExample.previewSubtitle}
                    </p>
                    {typeof currentExample.previewProgress === 'number' && (
                      <div className="h-2 w-full rounded bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-emerald-500 transition-all duration-300"
                          style={{ width: `${currentExample.previewProgress}%` }}
                        />
                      </div>
                    )}
                    <p className="text-[11px] font-mono-tabular text-zinc-400">
                      {currentExample.previewMeta}
                    </p>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </section>

        {/* Core Capabilities Grid */}
        <section id="features" className="max-w-7xl mx-auto px-5 sm:px-8 py-14 space-y-8">
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-white">
              أدوات كاملة في مكان واحد
            </h2>
            <p className="text-sm text-zinc-400">
              كل ما تحتاجه لإدارة حسابك الأساسي وحساباتك الفرعية بسرعة، ثبات، وبدون تعقيد.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              {
                icon: <Zap className="h-4 w-4 text-emerald-400" aria-hidden="true" />,
                title: 'حماية Anti-Limit ومنع الخروج',
                desc: 'طابور طلبات متسلسل لكل حساب يقرأ حدود ديسكورد ويحفظ بصمة عميل موحدة لمنع التسجيل المفاجئ.',
              },
              {
                icon: <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />,
                title: 'استوديو الحالات والأنشطة',
                desc: 'تشغيل حالات اللعب والاستماع والمشاهدة والبث والمنافسة مع جدولة بالساعة وطوابير تلقائية.',
              },
              {
                icon: <Radio className="h-4 w-4 text-white" aria-hidden="true" />,
                title: 'رومات صوتية متوازية 24/7',
                desc: 'ثبّت عدة حسابات في رومات مختلفة بنفس الوقت مع بث شاشة ورفع ساعات الشارة تلقائياً.',
              },
              {
                icon: <Clock className="h-4 w-4 text-white" aria-hidden="true" />,
                title: 'مجدول القنوات + الإيمبد والتوقيت',
                desc: 'إرسال رسائل مجدولة، تصميم رسائل Embed احترافية، وتوليد أكواد التوقيت التفاعلية <t:UNIX:R>.',
              },
              {
                icon: <Layers className="h-4 w-4 text-white" aria-hidden="true" />,
                title: 'البروفايل، الشارات، والنسخ الاحتياطي',
                desc: 'استعراض شاراتك وتعديل الاسم والبايو والأفاتار مع حفظ نسخة احتياطية قبل أي تغيير.',
              },
              {
                icon: <KeyRound className="h-4 w-4 text-emerald-400" aria-hidden="true" />,
                title: 'تصدير استضافة Java مستقلة',
                desc: 'احصل على مشروع Java 17 كامل مع لوحة تحكم لتشغيل بوتك وحساباتك على أي VPS.',
              },
            ].map((card) => (
              <article
                key={card.title}
                className="surface-card rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-2.5"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/8 border border-white/12">
                  {card.icon}
                </div>
                <h3 className="font-display text-sm font-bold text-white">{card.title}</h3>
                <p className="text-xs text-zinc-400 leading-relaxed">{card.desc}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Primary vs Sub-Accounts + Security & Uptime Guarantee */}
        <section className="border-t border-white/10 bg-[#060606] py-14">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div
              id="accounts"
              className="rounded-2xl border border-white/12 bg-[#0A0A0A] p-6 space-y-4"
            >
              <div className="flex items-center gap-2.5 text-white">
                <Users className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold">
                  نظام الحساب الأساسي والحسابات الفرعية
                </h2>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                عند إضافة أول حساب يصبح تلقائياً الحساب الأساسي (Primary) للواجهة والحالة الرئيسية، وعند إضافة حسابات أخرى تبقى فرعية (Secondary) لإنجاز الكويستات أو دخول الرومات دون تغيير حسابك الأساسي إلا بقرارك.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                <div className="rounded-xl bg-black border border-white/10 p-3.5 space-y-1">
                  <p className="font-bold text-emerald-400">الحساب الأساسي</p>
                  <p className="text-zinc-400">
                    يتحكم بالبروفايل الرئيسي، البث، الروم الأساسي، ويشارك مع البقية في الكويستات.
                  </p>
                </div>
                <div className="rounded-xl bg-black border border-white/10 p-3.5 space-y-1">
                  <p className="font-bold text-white">الحسابات الفرعية</p>
                  <p className="text-zinc-400">
                    تنجز مهامها وتبقى بالرومات الصوتية بالتوازي أو كمراقب بث لحسابك الأساسي.
                  </p>
                </div>
              </div>
            </div>

            <div
              id="security"
              className="rounded-2xl border border-white/12 bg-[#0A0A0A] p-6 space-y-4"
            >
              <div className="flex items-center gap-2.5 text-white">
                <Lock className="h-5 w-5 text-emerald-400 shrink-0" aria-hidden="true" />
                <h2 className="font-display text-lg font-bold">
                  خزنة AES-256 وحفظ دائم على حسابك
                </h2>
              </div>
              <p className="text-xs text-zinc-300 leading-relaxed">
                تُشفَّر جميع التوكنات بمعيار AES-256-GCM وتُعزل داخل مساحة مخصصة لهويتك فقط، كما تُحفظ إعداداتك وتقدمك سحابياً عند الدخول بجوجل وتستمر بالعمل حتى مع إغلاق المتصفح عند ربط رابط الفحص بـ UptimeRobot.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10 text-xs text-zinc-400">
                <span>مزامنة فورية بين جلسة ديسكورد وجوجل</span>
                <button
                  type="button"
                  onClick={scrollToSignIn}
                  className="font-bold text-white hover:underline whitespace-nowrap"
                >
                  الانتقال لتسجيل الدخول ↑
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 bg-black py-6">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
          <span className="font-display font-bold text-zinc-300" dir="ltr">
            Damnit
          </span>
          <span>حماية AES-256-GCM · درع منع الليميت · استمرارية 24/7</span>
        </div>
      </footer>
    </div>
  );
};
