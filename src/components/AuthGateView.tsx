import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  ListChecks,
  Lock,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserSearch,
  Users,
  Wand2,
  Webhook,
  X,
  Zap,
} from 'lucide-react';
import { isTrustedOAuthOrigin } from '../lib/oauthOrigin';
import type { DiscordOAuthStatus } from '../lib/types';

interface AuthGateViewProps {
  googleLoading: boolean;
  authError: string | null;
  discordStatus: DiscordOAuthStatus;
  onSignInGoogle: () => Promise<void>;
  onCancelGoogleSignIn?: () => void;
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

interface PowerToolFeatureCard {
  id: string;
  title: string;
  tag: string;
  summary: string;
  details: string[];
  icon: React.ReactNode;
}

interface ServerHealthPayload {
  ok: boolean;
  status: string;
  uptimeSeconds: number;
  activeWorkspaces: number;
  connectedAccounts: number;
  readyAccounts: number;
  activeVoiceCount: number;
  readyBots: number;
  timestamp: string;
}

function formatUptimeShort(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (days > 0) return `${days}ي ${hours}س ${mins}د`;
  if (hours > 0) return `${hours}س ${mins}د ${secs}ث`;
  if (mins > 0) return `${mins}د ${secs}ث`;
  return `${secs}ث`;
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
    label: 'أونلاين + فويس 24/7',
    headline: 'بقاء حسابك أونلاين وداخل الروم الصوتي AFK في نفس الوقت 24 ساعة للأبد',
    summary:
      'يعمل الخادم على تثبيت حالتك أونلاين على الـ Gateway وبقاء دخولك في الروم الصوتي (Voice v8) بالتوازي دون انقطاع حتى عند إغلاق المتصفح أو تبديل أجهزتك.',
    metrics: [
      { label: 'الأونلاين + الصوت', value: 'معاً 24/7' },
      { label: 'التحكم الفردي', value: 'مستقل لكل حساب' },
      { label: 'استعادة السكون', value: '/api/uptime/ping' },
    ],
    highlights: [
      'إعادة تثبيت فورية للحالة أونلاين والروم الصوتي إذا اتصلت من الهاتف أو المتصفح.',
      'دخول وإخراج جماعي أو فردي لكل حساب في سيرفر وروم مخصص.',
      'رابط جاهز لـ UptimeRobot لإبقاء الخادم مستيقظاً 24/7 عند إطفاء جهازك.',
    ],
    previewTitle: 'متصل أونلاين 24/7 · #AFK Lounge',
    previewSubtitle: 'بقاء مزدوج بالحالة أونلاين والروم الصوتي + Go-Live',
    previewMeta: 'صامت · مكتوم · استمرارية 24/7 دون فصل',
    previewProgress: 96,
  },
  {
    id: 'accounts',
    label: 'الحفظ السحابي والأساسي',
    headline: 'مزامنة سحابية مشفرة بين جوجل وديسكورد وعزل ذكي للحساب الأساسي والفرعية',
    summary:
      'سجّل بديسكورد وجوجل لتُحفظ توكناتك وإعداداتك وتقدمك سحابياً في السحابة وتُستعاد فوراً من أي متصفح دون فقدان البيانات.',
    metrics: [
      { label: 'التشفير', value: 'AES-256-GCM' },
      { label: 'المزامنة السحابية', value: 'جوجل + ديسكورد' },
      { label: 'ترقية الأساسي', value: 'بضغطة زر واحدة' },
    ],
    highlights: [
      'حفظ تلقائي مشفر للتوكنات والإعدادات داخل السحابة واسترجاعها من أي جهاز.',
      'دمج ذكي بين جلسة ديسكورد وجوجل حتى لا تفقد حساباتك أو إعداداتك أبداً.',
      'استيراد وتصدير نسخة احتياطية محمولة ومشفّرة بصيغة .damnit.',
    ],
    previewTitle: 'الأساسي: @MainAccount · الفرعية: 3 حسابات',
    previewSubtitle: 'خزنة سحابية مشفرة · استرجاع فوري من أي متصفح',
    previewMeta: 'مزامنة سحابية جوجل + ديسكورد · صفر تسريب للتوكن',
    previewProgress: 100,
  },
];

const POWER_TOOLS_SHOWCASE: PowerToolFeatureCard[] = [
  {
    id: 'account_presences',
    title: 'تخزين الحالة والنشاط لكل حساب',
    tag: 'Per-Account Presence',
    summary: 'حفظ حالة الأونلاين والـ Custom Status والأنشطة بشكل مستقل لكل حساب أو نسخها بضغطة زر.',
    details: [
      'إعداد مختلف لكل حساب ديسكورد يُحفظ تلقائياً في السحابة وفي الجلسة المشفرة.',
      'زر نسخ فوري لنقل الحالة والنشاط من أي حساب مربوط إلى آخر دون إعادة الكتابة.',
      'مزامنة حية مع البوابة 24/7 مع إمكانية التطبيق على كل الحسابات أو حساب محدد.',
    ],
    icon: <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'unlimited_profiles',
    title: 'بروفايلات جاهزة ومولّد لا محدود',
    tag: 'Infinite Profiles',
    summary: 'تبويبات منظمة للبروفايل والشارات مع مولّد لا محدود للصور والبنرات والأسماء المزخرفة.',
    details: [
      'توليد دفعات جديدة لا محدودة من البروفايلات (ألعاب، أنمي، مسلسلات، فاخر أبيض وأسود).',
      'معاينة فورية وحفظ نسخة احتياطية كاملة لبروفايلك السابق قبل كل تغيير على ديسكورد.',
      'تحميل مباشر للصور والبنرات 4K وبحث موسّع عبر مصادر ديسكورد وWallhaven وAniList.',
    ],
    icon: <Wand2 className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'people_mutuals',
    title: 'فحص الأشخاص والمشتركين والملاحظات',
    tag: 'Mutuals & Notes',
    summary: 'جلب أفاتار وبانر أي شخص HD، السيرفرات والأصدقاء المشتركين، وتعديل ملاحظتك السرية.',
    details: [
      'معرفة السيرفرات والأصدقاء المشتركين بينك وبين أي حساب عبر المعرف ID.',
      'قراءة وحفظ الملاحظة الخاصة السرية على بروفايل أي مستخدم مباشرة.',
      'تنزيل الأفاتار والبانر المتحرك HD واستخراج تاريخ إنشاء الحساب بدقة.',
    ],
    icon: <UserSearch className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'inspector',
    title: 'فحص الحساب والنيترو و HypeSquad',
    tag: 'Inspector & Nitro',
    summary: 'فحص خانات البوست (Boost Slots)، الحسابات المرتبطة، وتبديل شارة HypeSquad فوراً.',
    details: [
      'مراجعة جميع الحسابات المرتبطة ببروفايلك مثل Spotify وSteam وGitHub.',
      'مراقبة خانات Nitro Boost المتاحة وتاريخ انتهاء التجميد لكل خانة.',
      'تبديل شارة HypeSquad (Bravery / Brilliance / Balance) مع التحقق الفوري.',
    ],
    icon: <Award className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'dual_247',
    title: 'أونلاين + فويس AFK 24/7 معاً',
    tag: 'Dual Keep-Alive',
    summary: 'تثبيت الحالة أونلاين ودخول الروم الصوتي AFK معاً 24 ساعة حتى عند إطفاء جهازك.',
    details: [
      'نبض متزامن للـ Gateway ولـ Discord Voice WebSocket لمنع الفصل التلقائي.',
      'إعادة فرض الحالة أونلاين فوراً إذا فُصلت جلسة هاتفك أو حاسوبك.',
      'إعادة دخول الروم الصوتي خلال لحظات عند النقل أو انقطاع الاتصال.',
    ],
    icon: <Radio className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'cloud_sync',
    title: 'المزامنة السحابية عبر جوجل وديسكورد',
    tag: 'Cloud Save AES',
    summary: 'حفظ التقدم والتوكنات المشفرة وإعدادات الروم سحابياً لاسترجاعها من أي مكان.',
    details: [
      'تشفير AES-256-GCM قبل الحفظ في السحابة لخصوصية وأمان تامين.',
      'دمج ذكي عند تسجيل الدخول بديسكورد وجوجل في نفس الوقت.',
      'استمرارية تلقائية لجميع حساباتك عند فتح المنصة من أي متصفح جديد.',
    ],
    icon: <Lock className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'explorer',
    title: 'إدارة السيرفرات والأصدقاء والمحظورين',
    tag: 'Guilds & Friends',
    summary: 'البحث في سيرفراتك، كتم إشعاراتها، المغادرة الآمنة، وإدارة طلبات الصداقة والمحظورين.',
    details: [
      'قبول طلبات الصداقة الواردة أو إلغاء المرسلة أو فك الحظر بضغطة زر.',
      'كتم إشعارات ومنشن @everyone لأي سيرفر مزعج أو مغادرته بأمان.',
      'تثبيت AFK السريع في أول روم صوتي لأي سيرفر من نفس البطاقة.',
    ],
    icon: <Users className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'transcript',
    title: 'منظف رسائل الخاص وأرشيف .txt',
    tag: 'DM Cleaner',
    summary: 'تنظيف رسائلك المرسلة في الخاص بالتتابع بأمان وتصديرها كأرشيف .txt قبل الحذف.',
    details: [
      'جلب رسائلك المرسلة فقط في أي محادثة خاصة وتحديدها فردياً أو دفعة واحدة.',
      'حذف متتابع بفاصل أمان زمني يمنع تماماً تجاوز حدود ديسكورد (Rate Limit).',
      'تصدير سجل كامل للرسائل بصيغة UTF-8 عربية قبل الحذف.',
    ],
    icon: <Download className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'rotator_alerts',
    title: 'تدوير الحالة التلقائي وتنبيهات Webhook',
    tag: 'Auto Status 24/7',
    summary: 'تبديل Custom Status تلقائياً وإرسال إشعارات فورية لإتمام المهام أو فصل الصوت.',
    details: [
      'حتى 8 جمل وإيموجيات تتبدل تلقائياً بفواصل زمنية مخصصة على حسابك.',
      'تنبيهات Webhook فورية عند إكمال الكويستات أو إعادة تثبيت الروم الصوتي.',
      'مجدول رسائل تلقائي في القنوات مع دعم القوالب الجاهزة و!d bump.',
    ],
    icon: <Webhook className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'launcher',
    title: 'نافذة الأوامر والانتقال السريع',
    tag: 'Ctrl + K Popup',
    summary: 'نافذة منبثقة تفاعلية للقفز بين أقسام حسابك أو تثبيت اتصال 24/7 فوراً.',
    details: [
      'تفتح من الزر العلوي أو باختصار لوحة المفاتيح Ctrl + K.',
      'انتقال سلس برسوم Spring Pop-up إلى المهام، الصوت، البروفايل، أو مركز الأدوات.',
      'تشغيل فحص وإعادة وصل الحسابات أونلاين والصوت 24/7 بضغطة واحدة.',
    ],
    icon: <Zap className="h-4 w-4 text-white" aria-hidden="true" />,
  },
];

export const AuthGateView: React.FC<AuthGateViewProps> = ({
  googleLoading,
  authError,
  onSignInGoogle,
  onCancelGoogleSignIn,
  onDiscordConnected,
}) => {
  const [discordLoading, setDiscordLoading] = useState(false);
  const [discordNotice, setDiscordNotice] = useState<string | null>(null);
  const [activeExample, setActiveExample] = useState<ExampleTabId>('quests');
  const [activePopupTool, setActivePopupTool] = useState<PowerToolFeatureCard | null>(null);
  const [serverPopupOpen, setServerPopupOpen] = useState(false);
  const [serverHealth, setServerHealth] = useState<{
    loading: boolean;
    error: string | null;
    pingMs: number | null;
    checkedAt: string | null;
    data: ServerHealthPayload | null;
  }>({
    loading: false,
    error: null,
    pingMs: null,
    checkedAt: null,
    data: null,
  });
  const [copiedAuthHost, setCopiedAuthHost] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const authPanelRef = useRef<HTMLDivElement | null>(null);
  const serverSectionRef = useRef<HTMLElement | null>(null);

  const fetchServerHealth = async () => {
    setServerHealth((prev) => ({ ...prev, loading: true, error: null }));
    const started = performance.now();
    try {
      const res = await fetch('/api/uptime/ping', { cache: 'no-store' });
      const elapsed = Math.max(1, Math.round(performance.now() - started));
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = (await res.json()) as ServerHealthPayload;
      setServerHealth({
        loading: false,
        error: null,
        pingMs: elapsed,
        checkedAt: new Date().toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        data,
      });
    } catch (err) {
      setServerHealth((prev) => ({
        ...prev,
        loading: false,
        error: err instanceof Error ? err.message : 'تعذر قياس استجابة الخادم',
      }));
    }
  };

  useEffect(() => {
    if (serverPopupOpen) {
      void fetchServerHealth();
    }
  }, [serverPopupOpen]);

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

  useEffect(() => {
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePopupTool(null);
        setServerPopupOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, []);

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

  const scrollToServerPreview = () => {
    serverSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const currentExample =
    EXAMPLE_TABS.find((t) => t.id === activeExample) ?? EXAMPLE_TABS[0];

  const marqueeTool =
    POWER_TOOLS_SHOWCASE.find((t) => t.id === 'dual_247') ?? POWER_TOOLS_SHOWCASE[4];
  const primaryToolHighlight =
    POWER_TOOLS_SHOWCASE.find((t) => t.id === 'account_presences') ?? POWER_TOOLS_SHOWCASE[0];
  const gridTools = POWER_TOOLS_SHOWCASE.filter(
    (t) => t.id !== marqueeTool.id && t.id !== primaryToolHighlight.id
  );

  return (
    <div className="min-h-screen ambient-canvas text-white flex flex-col overflow-x-clip">
      {/* Minimal EnzoCord-style Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-black/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
              alt=""
              className="h-8 w-8 rounded-full object-cover border border-white/30 bg-black shrink-0"
            />
            <span
              className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap"
              dir="ltr"
            >
              Damnit
            </span>
          </div>

          <nav
            aria-label="التنقل التعريفي"
            className="hidden md:flex items-center gap-7 text-xs font-medium text-zinc-400"
          >
            <a href="#examples" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              المعاينة الحية
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              كيف يعمل
            </a>
            <a href="#power-tools" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              أدوات المنصة
            </a>
            <a href="#cloud-vault" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              الحفظ السحابي
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setServerPopupOpen(true)}
              data-testid="open-server-popup-btn"
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black hover:bg-white/10 px-3 py-2 text-xs font-medium text-zinc-200 transition-colors whitespace-nowrap shrink-0"
            >
              <span>حالة الخادم</span>
            </button>

            <motion.button
              type="button"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.97 }}
              onClick={scrollToSignIn}
              data-testid="topbar-login-cta"
              className="inline-flex items-center gap-2 rounded-lg bg-white text-black hover:bg-zinc-200 px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <span>تسجيل الدخول</span>
              <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </motion.button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* SECTION 1: EnzoCord Split Hero + Unified 4-Column Stat Strip */}
        <section className="max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-14 lg:pt-16 lg:pb-20 space-y-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8 items-center">
            {/* Right Column (RTL Start): Headline, Subheadline & Direct Auth CTAs */}
            <motion.div
              id="auth-access"
              ref={authPanelRef}
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-7 space-y-6 text-right"
            >
              <p
                className="text-xs font-mono tracking-wider uppercase text-zinc-400"
                data-testid="security-shield-badge"
              >
                أتمتة ديسكورد 24/7 · AES-256 VAULT · ANTI-LIMIT
              </p>

              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.16]">
                أكمل كويستات ديسكورد وثبّت حسابك{' '}
                <span className="text-zinc-400">أونلاين وفويس 24/7</span>
              </h1>

              <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-2xl">
                شغّل مهام ديسكورد التفاعلية والفيديو كل 30 ثانية، ثبّت حضورك أونلاين وفي الرومات الصوتية حتى بعد إغلاق المتصفح، واحفظ بروفايلاتك وحالاتك سحابياً بتشفير كامل.
              </p>

              {/* Direct Inline Login Buttons */}
              <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1 max-w-xl">
                <motion.button
                  type="button"
                  whileHover={{ y: -2 }}
                  whileTap={{ scale: 0.98 }}
                  data-testid="login-discord-oauth"
                  disabled={discordLoading || googleLoading}
                  onClick={() => void handleDiscordLogin()}
                  className="inline-flex items-center justify-between gap-3 rounded-xl bg-white text-black hover:bg-zinc-200 disabled:opacity-50 px-5 py-3.5 text-xs font-bold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white sm:flex-1"
                >
                  <span className="flex items-center gap-2.5 min-w-0 truncate">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4 w-4 fill-current shrink-0"
                      aria-hidden="true"
                    >
                      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994.021-.041.001-.09-.041-.106a13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028z" />
                    </svg>
                    <span className="truncate">
                      {discordLoading ? 'جاري فتح ديسكورد...' : 'ابدأ الآن عبر ديسكورد'}
                    </span>
                  </span>
                  <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </motion.button>

                <div className="flex items-center gap-2 sm:flex-1">
                  <motion.button
                    type="button"
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    data-testid="login-google-firebase"
                    disabled={googleLoading || discordLoading}
                    onClick={() => void onSignInGoogle()}
                    className="flex-1 inline-flex items-center justify-between gap-2.5 rounded-xl border border-white/15 bg-[#0A0A0A] text-white hover:bg-white/10 disabled:opacity-50 px-5 py-3.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  >
                    <span className="flex items-center gap-2 min-w-0 truncate">
                      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" aria-hidden="true">
                        <path
                          fill="currentColor"
                          d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z"
                        />
                      </svg>
                      <span className="truncate">
                        {googleLoading ? 'جاري الربط...' : 'دخول جوجل السحابي'}
                      </span>
                    </span>
                    <ArrowLeft className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
                  </motion.button>
                  {googleLoading && onCancelGoogleSignIn && (
                    <button
                      type="button"
                      onClick={onCancelGoogleSignIn}
                      data-testid="cancel-google-auth-btn"
                      className="rounded-xl border border-white/25 bg-black px-3.5 py-3.5 text-xs font-semibold text-zinc-200 hover:bg-white/10 hover:text-white shrink-0"
                    >
                      إلغاء
                    </button>
                  )}
                </div>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="max-w-xl rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200 space-y-2 leading-relaxed"
                >
                  <p>{authError}</p>
                  {typeof window !== 'undefined' && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard
                            .writeText(window.location.hostname)
                            .then(() => {
                              setCopiedAuthHost(true);
                              setTimeout(() => setCopiedAuthHost(false), 1600);
                            })
                            .catch(() => undefined);
                        }}
                        className="inline-flex items-center gap-1 rounded border border-white/20 bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-black"
                      >
                        {copiedAuthHost ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span dir="ltr">{copiedAuthHost ? 'تم النسخ' : window.location.hostname}</span>
                      </button>
                      <a
                        href={window.location.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-white/20 bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-black"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>فتح في نافذة مستقلة</span>
                      </a>
                    </div>
                  )}
                </div>
              )}

              {discordNotice && (
                <div
                  role="status"
                  className="max-w-xl rounded-xl border border-white/15 bg-[#0A0A0A] px-4 py-3 text-xs text-zinc-200"
                >
                  {discordNotice}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-zinc-400">
                <button
                  type="button"
                  onClick={scrollToServerPreview}
                  className="inline-flex items-center gap-1.5 text-zinc-300 hover:text-white transition-colors"
                >
                  <span>استعراض المعاينة الحية</span>
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span aria-hidden="true">·</span>
                <span>مزامنة فورية بين ديسكورد وجوجل</span>
              </div>
            </motion.div>

            {/* Left Column (RTL End): Animated Circular Brand GIF + White Rotating Dots Stage */}
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 14 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-5 relative flex items-center justify-center py-4"
            >
              <div className="relative flex items-center justify-center w-64 h-64 sm:w-72 sm:h-72">
                {/* White Rotating Dots Circular Ring */}
                <svg
                  viewBox="0 0 220 220"
                  data-testid="hero-dots-ring"
                  className="damnit-slow-spin h-56 w-56 sm:h-64 sm:w-64 text-white pointer-events-none"
                  aria-hidden="true"
                >
                  <circle
                    cx="110"
                    cy="110"
                    r="103"
                    fill="none"
                    stroke="rgba(255,255,255,0.9)"
                    strokeWidth="3"
                    strokeDasharray="1 12"
                    strokeLinecap="round"
                  />
                  <circle
                    cx="110"
                    cy="110"
                    r="91"
                    fill="none"
                    stroke="rgba(255,255,255,0.16)"
                    strokeWidth="1"
                  />
                </svg>

                {/* Circular Animated GIF Brand Avatar */}
                <div className="damnit-float absolute inset-0 flex items-center justify-center">
                  <div className="rounded-full p-1.5 bg-gradient-to-b from-white/40 via-white/10 to-transparent shadow-2xl">
                    <img
                      src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
                      alt="شعار ديميت Damnit"
                      data-testid="hero-brand-avatar"
                      className="h-32 w-32 sm:h-36 sm:w-36 rounded-full object-cover border-2 border-white/60 bg-black"
                    />
                  </div>
                </div>
              </div>
            </motion.div>
          </div>

          {/* Unified 4-Column Connected Metric Bar (EnzoCord Signature Strip) */}
          <div className="rounded-2xl border border-white/12 bg-[#0A0A0A] grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-white/10 overflow-hidden">
            {[
              {
                value: '24/7',
                label: 'أونلاين + فويس AFK معاً',
                icon: <Radio className="h-4 w-4 text-white" aria-hidden="true" />,
              },
              {
                value: '30s',
                label: 'رصد وإنجاز المهام تلقائياً',
                icon: <ListChecks className="h-4 w-4 text-white" aria-hidden="true" />,
              },
              {
                value: 'AES-256',
                label: 'خزنة وحفظ سحابي مشفّر',
                icon: <ShieldCheck className="h-4 w-4 text-white" aria-hidden="true" />,
              },
              {
                value: '∞',
                label: 'بروفايلات وحالات مستقلة',
                icon: <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />,
              },
            ].map((stat) => (
              <div key={stat.label} className="p-5 sm:p-6 flex items-center justify-between gap-4">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/12 bg-black shrink-0">
                  {stat.icon}
                </div>
                <div className="text-left sm:text-right min-w-0">
                  <p className="font-mono-tabular text-xl sm:text-2xl font-bold text-white leading-none">
                    {stat.value}
                  </p>
                  <p className="mt-1.5 text-xs text-zinc-400 truncate">{stat.label}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* SECTION 2: Interactive Live Feature Preview (EnzoCord Tabs + Connected Showcase Frame) */}
        <section
          id="examples"
          ref={serverSectionRef}
          className="scroll-mt-16 border-t border-white/10 bg-[#050505] py-16"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-8">
            <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-5">
              <div className="space-y-1.5">
                <p className="text-xs font-mono text-zinc-400 uppercase tracking-wider">
                  المعاينة الحية
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  استعرض محرك Damnit قبل تسجيل الدخول
                </h2>
              </div>

              <div
                role="tablist"
                aria-label="أمثلة خصائص المنصة"
                className="inline-flex flex-wrap gap-1 rounded-xl bg-[#0A0A0A] border border-white/12 p-1"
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
                        active ? 'text-black' : 'text-zinc-400 hover:text-white'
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
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                className="rounded-2xl border border-white/12 bg-[#0A0A0A] grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-white/10 overflow-hidden"
              >
                <div className="lg:col-span-7 p-6 sm:p-8 space-y-5">
                  <div className="space-y-2">
                    <h3 className="font-display text-xl font-bold text-white leading-snug">
                      {currentExample.headline}
                    </h3>
                    <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                      {currentExample.summary}
                    </p>
                  </div>

                  <ul className="space-y-2.5 text-xs sm:text-sm text-zinc-200">
                    {currentExample.highlights.map((line) => (
                      <li key={line} className="flex items-start gap-2.5">
                        <CheckCircle2
                          className="h-4 w-4 text-white shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="lg:col-span-5 p-6 sm:p-8 bg-black/50 flex flex-col justify-between gap-6">
                  <div className="grid grid-cols-3 gap-3 pb-4 border-b border-white/10">
                    {currentExample.metrics.map((m) => (
                      <div key={m.label}>
                        <span className="block text-[11px] text-zinc-400">{m.label}</span>
                        <span className="mt-1 block text-xs font-bold font-mono-tabular text-white">
                          {m.value}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-bold text-white">
                        {currentExample.previewTitle}
                      </p>
                      <button
                        type="button"
                        onClick={() => setServerPopupOpen(true)}
                        className="text-[11px] font-semibold text-zinc-300 hover:text-white underline whitespace-nowrap"
                      >
                        تفاصيل الخادم
                      </button>
                    </div>
                    <p className="text-xs text-zinc-400">
                      {currentExample.previewSubtitle}
                    </p>
                    {typeof currentExample.previewProgress === 'number' && (
                      <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-white transition-all duration-300"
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

        {/* SECTION 3: How It Works (EnzoCord 3-Column Connected Strip) */}
        <section
          id="how-it-works"
          className="scroll-mt-16 border-t border-white/10 bg-black py-16"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-6">
            <div className="space-y-1.5 text-right">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                كيف يشتغل الموقع
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                إعداد مباشر من المتصفح خلال ثوانٍ ودون الحاجة لتثبيت ملفات إضافية.
              </p>
            </div>

            <div className="rounded-2xl border border-white/12 bg-[#0A0A0A] grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x md:divide-x-reverse divide-white/10 overflow-hidden">
              {[
                {
                  step: '01',
                  title: 'أضف حسابك بأمان',
                  desc: 'سجّل عبر ديسكورد أو جوجل السحابي ثم اربط توكن حسابك الأساسي أو الفرعية داخل خزنة AES-256.',
                  icon: <Lock className="h-5 w-5 text-white" aria-hidden="true" />,
                },
                {
                  step: '02',
                  title: 'اختر المهام أو الحالة والفويس',
                  desc: 'حدّد كويستات ديسكورد أو الحالة الشخصية والنشاط والروم الصوتي لكل حساب بشكل مستقل.',
                  icon: <Sparkles className="h-5 w-5 text-white" aria-hidden="true" />,
                },
                {
                  step: '03',
                  title: 'تشغيل 24/7 واستلم المكافآت',
                  desc: 'يواصل المحرك إرسال النبضات الآمنة كل 30 ثانية وتثبيت اتصالك أونلاين وفويس حتى بعد إغلاق المتصفح.',
                  icon: <ShieldCheck className="h-5 w-5 text-white" aria-hidden="true" />,
                },
              ].map((item) => (
                <div key={item.step} className="p-6 sm:p-8 space-y-4">
                  <div className="flex items-center justify-between">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/12 bg-black">
                      {item.icon}
                    </div>
                    <span className="font-mono text-xs font-semibold text-zinc-500" dir="ltr">
                      {item.step}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-white">{item.title}</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 4: Platform Tools (EnzoCord 2 Top Wide Cards + Connected 4x2 Grid) */}
        <section id="power-tools" className="scroll-mt-16 border-t border-white/10 bg-[#050505] py-16">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-6">
            <div className="space-y-1.5 text-right">
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                أدوات المنصة
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400">
                أدوات إدارة حساباتك، مهامك، وبروفايلاتك في واجهة واحدة مرتبة.
              </p>
            </div>

            {/* 2 Wide Feature Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <motion.button
                type="button"
                onClick={() => setActivePopupTool(primaryToolHighlight)}
                data-testid={`landing-tool-card-${primaryToolHighlight.id}`}
                whileHover={{ y: -2 }}
                className="text-right rounded-2xl border border-white/12 hover:border-white/35 bg-gradient-to-b from-[#121212] to-[#0A0A0A] p-6 sm:p-7 space-y-3 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-black">
                    {primaryToolHighlight.icon}
                  </div>
                  <span className="text-[11px] font-mono text-zinc-400" dir="ltr">
                    {primaryToolHighlight.tag}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-white">
                  {primaryToolHighlight.title}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  {primaryToolHighlight.summary}
                </p>
              </motion.button>

              <motion.button
                type="button"
                onClick={() => setActivePopupTool(marqueeTool)}
                data-testid={`landing-tool-card-${marqueeTool.id}`}
                whileHover={{ y: -2 }}
                className="text-right rounded-2xl border border-white/12 hover:border-white/35 bg-gradient-to-b from-[#121212] to-[#0A0A0A] p-6 sm:p-7 space-y-3 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-black">
                    {marqueeTool.icon}
                  </div>
                  <span className="text-[11px] font-mono text-zinc-400" dir="ltr">
                    {marqueeTool.tag}
                  </span>
                </div>
                <h3 className="font-display text-lg font-bold text-white">
                  {marqueeTool.title}
                </h3>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  {marqueeTool.summary}
                </p>
              </motion.button>
            </div>

            {/* Unified Connected 4-Column Bento Grid for Remaining 8 Tools */}
            <div className="rounded-2xl border border-white/12 bg-[#0A0A0A] overflow-hidden grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:gap-px sm:bg-white/10">
              {gridTools.map((tool) => (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setActivePopupTool(tool)}
                  data-testid={`landing-tool-card-${tool.id}`}
                  className="bg-[#0A0A0A] hover:bg-[#111111] text-right p-5 sm:p-6 flex flex-col justify-between gap-4 transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-black border border-white/12">
                        {tool.icon}
                      </div>
                      <span className="text-[10px] font-mono text-zinc-500" dir="ltr">
                        {tool.tag}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-white">{tool.title}</h3>
                    <p className="text-xs text-zinc-400 leading-relaxed">{tool.summary}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-200">
                    معاينة التفاصيل
                    <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5: Accounts Architecture + AES-256 Cloud Vault */}
        <section id="cloud-vault" className="scroll-mt-16 border-t border-white/10 bg-black py-16">
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <div className="rounded-2xl border border-white/12 bg-[#0A0A0A] grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x lg:divide-x-reverse divide-white/10 overflow-hidden">
              <div id="accounts" className="p-6 sm:p-8 space-y-4">
                <div className="flex items-center gap-2.5 text-white">
                  <Users className="h-5 w-5 text-white shrink-0" aria-hidden="true" />
                  <h2 className="font-display text-lg font-bold">
                    نظام الحساب الأساسي والحسابات الفرعية
                  </h2>
                </div>
                <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                  أول حساب تضيفه يصبح الأساسي للواجهة والبروفايل، بينما تعمل الحسابات الفرعية بالتوازي لإنجاز الكويستات أو التواجد الصوتي أو مراقبة البث دون لمس حسابك الأساسي إلا باختيارك.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs">
                  <div className="rounded-xl bg-black border border-white/10 p-3.5 space-y-1">
                    <p className="font-bold text-white">الحساب الأساسي</p>
                    <p className="text-zinc-400">يتحكم بالبروفايل الرئيسي والروم الأساسي والحالة.</p>
                  </div>
                  <div className="rounded-xl bg-black border border-white/10 p-3.5 space-y-1">
                    <p className="font-bold text-zinc-200">الحسابات الفرعية</p>
                    <p className="text-zinc-400">تنجز مهامها وتدخل روماتها باستقلالية كاملة.</p>
                  </div>
                </div>
              </div>

              <div className="p-6 sm:p-8 space-y-4 flex flex-col justify-between">
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5 text-white">
                    <Lock className="h-5 w-5 text-white shrink-0" aria-hidden="true" />
                    <h2 className="font-display text-lg font-bold">
                      خزنة AES-256 والحفظ السحابي الدائم
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-zinc-400 leading-relaxed">
                    تُشفَّر التوكنات والإعدادات بمعيار AES-256-GCM وتُحفظ داخل مساحتك المعزولة على السحابة عند الربط بجوجل وديسكورد، مع استمرارية 24/7 عند ربط{' '}
                    <span dir="ltr" className="text-zinc-200 font-mono">UptimeRobot</span>.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10 text-xs text-zinc-400">
                  <span>مزامنة فورية بين الأجهزة</span>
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
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 bg-[#050505] py-6">
        <div className="max-w-7xl mx-auto px-5 sm:px-8 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-500">
          <span className="font-display font-bold text-zinc-300" dir="ltr">
            Damnit
          </span>
          <span>حماية AES-256-GCM · أونلاين + فويس AFK 24/7 · مزامنة سحابية جوجل وديسكورد</span>
        </div>
      </footer>

      {/* Interactive Tool Details Pop-Up Modal */}
      <AnimatePresence>
        {activePopupTool && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setActivePopupTool(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label={activePopupTool.title}
              initial={{ opacity: 0, scale: 0.9, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
              data-testid="tool-detail-popup"
              className="w-full max-w-lg rounded-2xl border border-white/25 bg-[#0D0D0D] p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3 pb-3 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/8 border border-white/15">
                    {activePopupTool.icon}
                  </div>
                  <div>
                    <p className="text-[10px] font-mono text-zinc-400" dir="ltr">
                      {activePopupTool.tag}
                    </p>
                    <h3 className="font-display text-base font-bold text-white">
                      {activePopupTool.title}
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActivePopupTool(null)}
                  aria-label="إغلاق المعاينة"
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                {activePopupTool.summary}
              </p>

              <ul className="space-y-2.5 text-xs text-zinc-200">
                {activePopupTool.details.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <CheckCircle2 className="h-4 w-4 text-white shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setActivePopupTool(null)}
                  className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActivePopupTool(null);
                    scrollToSignIn();
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200"
                >
                  <span>تسجيل الدخول لاستخدام الأداة</span>
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Interactive Live Server Status Pop-Up Modal */}
      <AnimatePresence>
        {serverPopupOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setServerPopupOpen(false)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="حالة خادم ديميت المباشرة"
              initial={{ opacity: 0, scale: 0.9, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 10 }}
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
              onClick={(e) => e.stopPropagation()}
              data-testid="server-detail-popup"
              className="w-full max-w-lg rounded-2xl border border-white/25 bg-[#0D0D0D] p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div className="flex items-center gap-3">
                  <img
                    src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
                    alt="Damnit"
                    className="h-10 w-10 rounded-full object-cover border border-white/30"
                  />
                  <div>
                    <h3 className="font-display text-base font-bold text-white">
                      حالة محرك Damnit والاتصال المباشر
                    </h3>
                    <p className="text-[11px] font-mono text-zinc-400" dir="ltr">
                      /api/uptime/ping {serverHealth.checkedAt ? `· ${serverHealth.checkedAt}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={serverHealth.loading}
                    onClick={() => void fetchServerHealth()}
                    data-testid="refresh-server-health-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-white/10 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${serverHealth.loading ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    <span>تحديث الفحص</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setServerPopupOpen(false)}
                    aria-label="إغلاق"
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {serverHealth.error ? (
                <div
                  role="alert"
                  className="rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs text-red-200"
                >
                  تعذر الوصول إلى المحرك: {serverHealth.error}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl bg-black border border-white/10 p-3.5">
                    <span className="text-zinc-400 block">حالة الاتصال</span>
                    <span
                      className="font-bold text-white mt-1 flex items-center gap-2"
                      data-testid="server-health-status"
                    >
                      <span
                        className={`h-2 w-2 rounded-full ${
                          serverHealth.data?.ok ? 'bg-white damnit-live-dot' : 'bg-zinc-500'
                        }`}
                        aria-hidden="true"
                      />
                      {serverHealth.loading && !serverHealth.data
                        ? 'جاري الفحص...'
                        : serverHealth.data?.ok
                          ? 'متصل ونشط (Alive)'
                          : 'غير متاح'}
                    </span>
                  </div>

                  <div className="rounded-xl bg-black border border-white/10 p-3.5">
                    <span className="text-zinc-400 block">سرعة الاستجابة (Ping)</span>
                    <span
                      className="font-bold font-mono text-white mt-1 block"
                      dir="ltr"
                      data-testid="server-health-ping"
                    >
                      {serverHealth.pingMs !== null ? `${serverHealth.pingMs} ms` : '—'}
                    </span>
                  </div>

                  <div className="rounded-xl bg-black border border-white/10 p-3.5">
                    <span className="text-zinc-400 block">مدة تشغيل الخادم</span>
                    <span
                      className="font-bold font-mono text-white mt-1 block"
                      data-testid="server-health-uptime"
                    >
                      {serverHealth.data
                        ? formatUptimeShort(serverHealth.data.uptimeSeconds)
                        : '—'}
                    </span>
                  </div>

                  <div className="rounded-xl bg-black border border-white/10 p-3.5">
                    <span className="text-zinc-400 block">بوابات ديسكورد الجاهزة</span>
                    <span
                      className="font-bold font-mono text-white mt-1 block"
                      dir="ltr"
                      data-testid="server-health-gateways"
                    >
                      {serverHealth.data
                        ? `${serverHealth.data.readyAccounts} / ${serverHealth.data.connectedAccounts} Ready`
                        : '—'}
                    </span>
                  </div>

                  <div className="rounded-xl bg-black border border-white/10 p-3.5">
                    <span className="text-zinc-400 block">اتصالات الصوت الفعالة</span>
                    <span className="font-bold font-mono text-white mt-1 block" dir="ltr">
                      {serverHealth.data ? `${serverHealth.data.activeVoiceCount} Voice WS` : '—'}
                    </span>
                  </div>

                  <div className="rounded-xl bg-black border border-white/10 p-3.5">
                    <span className="text-zinc-400 block">مساحات العمل النشطة</span>
                    <span className="font-bold font-mono text-white mt-1 block" dir="ltr">
                      {serverHealth.data
                        ? `${serverHealth.data.activeWorkspaces} Workspaces · ${serverHealth.data.readyBots} Bots`
                        : '—'}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => setServerPopupOpen(false)}
                  className="rounded-lg border border-white/15 px-4 py-2 text-xs font-medium text-zinc-300 hover:text-white"
                >
                  إغلاق
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setServerPopupOpen(false);
                    scrollToSignIn();
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200"
                >
                  <span>دخول للتحكم الآن</span>
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
