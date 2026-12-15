import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowLeft,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  ExternalLink,
  Gauge,
  KeyRound,
  Layers,
  ListChecks,
  Lock,
  Radio,
  Shield,
  ShieldCheck,
  Sparkles,
  UserSearch,
  Users,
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
    id: 'security_score',
    title: 'تقييم أمان الحساب وكشف المخاطر',
    tag: 'Security Audit',
    summary: 'مقياس أمان 0-100 يفحص التحقق الثنائي 2FA، البريد، الهاتف، والتطبيقات الخطرة.',
    details: [
      'تقييم شامل لحالة التحقق الثنائي 2FA وتوثيق البريد الإلكتروني ورقم الهاتف.',
      'تنبيهات فورية لأي تطبيقات خارجية تملك صلاحية إدخالك سيرفرات (guilds.join).',
      'توصيات واضحة لرفع أمان حسابك الشخصي إلى 100/100.',
    ],
    icon: <ShieldCheck className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'oauth_apps',
    title: 'التطبيقات المصرحة وسحب الصلاحيات',
    tag: 'OAuth2 Apps',
    summary: 'استعراض كل البوتات والتطبيقات المرتبطة بحسابك وإلغاء أي تطبيق مشبوه فوراً.',
    details: [
      'عرض اسم كل تطبيق وصلاحياته الدقيقة الممنوحة على حسابك الشخصي.',
      'تمييز الصلاحيات الحساسة مثل قراءة بريدك أو ضمك لسيرفرات تلقائياً.',
      'سحب التصريح بضغطة زر لتنظيف حسابك وحمايته من الاختراق.',
    ],
    icon: <KeyRound className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'active_sessions',
    title: 'الأجهزة النشطة وطرد الجلسات',
    tag: 'Devices Audit',
    summary: 'كشف جميع الهواتف والأجهزة المسجلة دخول على حسابك وتسجيل خروج أي جهاز عن بُعد.',
    details: [
      'عرض نظام التشغيل والمنصة وموقع الاتصال التقريبي وآخر وقت نشاط.',
      'تسجيل خروج أي جلسة غير معروفة أو مشبوهة عن بُعد بضغطة واحدة.',
      'مراقبة فورية لتأمين حسابك دون الحاجة لتغيير التوكن يدوياً.',
    ],
    icon: <Shield className="h-4 w-4 text-white" aria-hidden="true" />,
  },
  {
    id: 'live_settings',
    title: 'إعدادات الحساب والخصوصية الحية',
    tag: 'Privacy & Status',
    summary: 'تعديل الحالة (Online/DND/Idle)، وضع المطور، خصوصية الخاص، وحالة الثبات المباشرة.',
    details: [
      'تحكم مباشر في حالة الظهور الأونلاين على ديسكورد مع تثبيتها 24/7.',
      'تفعيل أو إيقاف رسائل الخاص من أعضاء السيرفرات ووضع المطور Developer Mode.',
      'حفظ ومزامنة مباشرة مع خوادم ديسكورد فور التعديل.',
    ],
    icon: <Gauge className="h-4 w-4 text-white" aria-hidden="true" />,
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
      'انتقال سلس برسوم Spring Pop-up إلى المهام، الصوت، البروفايل، أو أمان الحساب.',
      'تشغيل فحص وإعادة وصل الحسابات أونلاين والصوت 24/7 بضغطة واحدة.',
    ],
    icon: <Zap className="h-4 w-4 text-white" aria-hidden="true" />,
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
  const [activePopupTool, setActivePopupTool] = useState<PowerToolFeatureCard | null>(null);
  const [serverPopupOpen, setServerPopupOpen] = useState(false);
  const [copiedAuthHost, setCopiedAuthHost] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const authPanelRef = useRef<HTMLDivElement | null>(null);
  const serverSectionRef = useRef<HTMLElement | null>(null);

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

  return (
    <div className="min-h-screen ambient-canvas text-white flex flex-col overflow-x-clip">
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
            <a href="#server-preview" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              حالة السيرفر
            </a>
            <a href="#examples" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              أمثلة حية
            </a>
            <a href="#power-tools" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              أدوات الحساب الشخصي
            </a>
            <a href="#security" className="hover:text-white transition-colors whitespace-nowrap shrink-0">
              الأمان والحسابات
            </a>
          </nav>

          <motion.button
            type="button"
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            onClick={scrollToSignIn}
            data-testid="topbar-login-cta"
            className="inline-flex items-center gap-2 rounded-lg bg-white text-black hover:bg-zinc-200 px-4 py-2 text-xs font-bold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <span>تسجيل الدخول للتحكم بحسابك</span>
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </motion.button>
        </div>
      </header>

      <main className="flex-1">
        {/* SECTION 1: Brand-First Animated Top Hero Face */}
        <section className="relative max-w-7xl mx-auto px-5 sm:px-8 pt-10 pb-16 lg:pt-14 lg:pb-20">
          <div className="flex flex-col items-center text-center max-w-4xl mx-auto space-y-8">
            {/* Animated Brand Logo + Circular GIF Avatar Emblem Stage */}
            <motion.div
              initial={{ opacity: 0, scale: 0.88, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
              className="relative flex flex-col items-center gap-4"
            >
              <div className="relative flex items-center justify-center">
                {/* White Rotating Dots Circular Ring */}
                <svg
                  viewBox="0 0 220 220"
                  data-testid="hero-dots-ring"
                  className="damnit-slow-spin h-48 w-48 sm:h-52 sm:w-52 text-white pointer-events-none"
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
                    r="92"
                    fill="none"
                    stroke="rgba(255,255,255,0.18)"
                    strokeWidth="1"
                  />
                </svg>

                {/* Floating Circular Animated GIF Avatar */}
                <div className="damnit-float absolute inset-0 flex items-center justify-center">
                  <div className="relative rounded-full p-1.5 bg-gradient-to-b from-white/45 via-white/15 to-transparent shadow-2xl">
                    <img
                      src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
                      alt="شعار ديميت Damnit"
                      data-testid="hero-brand-avatar"
                      className="h-28 w-28 sm:h-32 sm:w-32 rounded-full object-cover border-2 border-white/60 bg-black"
                    />
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <p
                  className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
                  dir="ltr"
                >
                  Damnit
                </p>
                <p
                  className="text-[11px] font-mono tracking-widest uppercase text-zinc-300"
                  data-testid="security-shield-badge"
                >
                  AES-256 VAULT · ANTI-LIMIT SHIELD · 24/7 ENGINE
                </p>
              </div>
            </motion.div>

            {/* Primary Hero Headline & Concise Pitch */}
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              className="space-y-4"
            >
              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-tight text-white leading-[1.18]">
                ديميت لإدارة حسابك الشخصي أونلاين وفويس 24/7.
              </h1>
              <p className="text-sm sm:text-base text-zinc-300 leading-relaxed max-w-2xl mx-auto">
                تثبيت الأونلاين والروم الصوتي AFK معاً 24 ساعة، فحص وحل الكويستات كل 30 ثانية، تقييم أمان الحساب ومراجعة الأجهزة والتطبيقات، مع حفظ سحابي مشفر عبر جوجل وديسكورد.
              </p>
            </motion.div>

            {/* Centered Direct Auth Access Card */}
            <motion.div
              id="auth-access"
              ref={authPanelRef}
              initial={{ opacity: 0, y: 18, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.42, delay: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="w-full max-w-2xl rounded-2xl border border-white/18 bg-[#0B0B0B]/95 backdrop-blur-md p-5 sm:p-6 space-y-4 text-right shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-base font-bold text-white">
                    ابدأ الدخول إلى مساحتك الخاصة الآن
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    كل مستخدم يملك مساحة معزولة تُحفظ فيها التوكنات والإعدادات للأبد.
                  </p>
                </div>
                <ShieldCheck className="h-5 w-5 text-white shrink-0" aria-hidden="true" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <motion.button
                  type="button"
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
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
                </motion.button>

                <motion.button
                  type="button"
                  whileHover={{ y: -2, scale: 1.01 }}
                  whileTap={{ scale: 0.98 }}
                  data-testid="login-google-firebase"
                  disabled={googleLoading || discordLoading}
                  onClick={() => void onSignInGoogle()}
                  className="w-full flex items-center justify-between gap-2.5 rounded-xl border border-white/22 bg-black text-white hover:bg-white/10 disabled:opacity-50 px-4 py-3 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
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
                </motion.button>
              </div>

              {authError && (
                <div
                  role="alert"
                  className="rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 space-y-2 leading-relaxed"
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
                  className="rounded-lg border border-white/15 bg-black px-3.5 py-2.5 text-xs text-zinc-200"
                >
                  {discordNotice}
                </div>
              )}
            </motion.div>

            {/* Quick Scroll Trigger to Server Status Showcase Below */}
            <motion.button
              type="button"
              onClick={scrollToServerPreview}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: 0.25 }}
              whileHover={{ y: 2 }}
              className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
            >
              <span>استعرض حالة السيرفر وأدوات أمان حسابك بالأسفل</span>
              <ArrowDown className="h-3.5 w-3.5 text-white" aria-hidden="true" />
            </motion.button>
          </div>
        </section>

        {/* SECTION 2 (Moved Lower): Damnit Overview + Live Server Status Preview */}
        <section
          id="server-preview"
          ref={serverSectionRef}
          className="scroll-mt-16 border-t border-white/10 bg-[#080808] py-16"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
            {/* Right Column: Damnit Core Engine Summary */}
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.42, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 rounded-2xl border border-white/15 bg-[#0D0D0D] p-6 sm:p-7 flex flex-col justify-between gap-6"
            >
              <div className="space-y-3">
                <p className="text-[11px] font-mono text-zinc-400 uppercase tracking-wider">
                  DAMNIT CORE ENGINE · ARCHITECTURE
                </p>
                <h2 className="font-display text-2xl font-bold text-white leading-snug">
                  تشغيل متواصل 24/7 مع فصل تام بين الحساب الأساسي والفرعية
                </h2>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  يعمل محرك ديميت في الخلفية لإدارة مهامك، حضورك الصوتي، وجدول حالاتك بشكل مستمر حتى عند إغلاق المتصفح، مع طابور أمان يحمي حساباتك من الـ Rate Limit.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    title: 'حماية Anti-Limit ذكية',
                    desc: 'طابور طلبات متسلسل يقرأ ترويسات ديسكورد ويمنع تسجيل الخروج المفاجئ.',
                    icon: <ShieldCheck className="h-4 w-4 text-white" aria-hidden="true" />,
                  },
                  {
                    title: 'مزامنة سحابية للأبد',
                    desc: 'تشفير AES-256 للتوكنات وربطها بحسابك السحابي في جوجل وديسكورد.',
                    icon: <Lock className="h-4 w-4 text-white" aria-hidden="true" />,
                  },
                ].map((box) => (
                  <div
                    key={box.title}
                    className="rounded-xl bg-black/80 border border-white/10 p-4 space-y-2"
                  >
                    <div className="flex items-center gap-2 text-white text-xs font-bold">
                      {box.icon}
                      <span>{box.title}</span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">{box.desc}</p>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                <span className="text-xs text-zinc-400">
                  اضغط لمعاينة تفاصيل الاتصال الحي قبل تسجيل الدخول
                </span>
                <motion.button
                  type="button"
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.97 }}
                  onClick={() => setServerPopupOpen(true)}
                  data-testid="open-server-popup-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/30 bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  معاينة حالة الخادم المنبثقة
                </motion.button>
              </div>
            </motion.div>

            {/* Left Column: Live Server & Workspace Preview Card */}
            <motion.div
              initial={{ opacity: 0, y: 28, scale: 0.97 }}
              whileInView={{ opacity: 1, y: 0, scale: 1 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.46, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
              whileHover={{ y: -3 }}
              onClick={() => setServerPopupOpen(true)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setServerPopupOpen(true);
                }
              }}
              className="lg:col-span-6 cursor-pointer rounded-2xl border border-white/15 hover:border-white/45 bg-[#0D0D0D] p-6 sm:p-7 flex flex-col justify-between gap-5 transition-colors"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
                    alt="معاينة Damnit"
                    className="h-11 w-11 rounded-full object-cover border border-white/35 bg-black shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-white">
                      حالة السيرفر ولوحة التحكم الحية
                    </p>
                    <p className="text-xs text-zinc-400">
                      الأساسي + الفرعية · مهام تلقائية · حماية الليميت
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-mono text-zinc-300 whitespace-nowrap shrink-0">
                  AES-256 · ONLINE 24/7
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="rounded-xl bg-black/80 border border-white/10 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>كويست تفاعلي قيد الحل</span>
                    <ListChecks className="h-4 w-4 text-white" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-bold text-white truncate">
                    Putt Party · PLAY_ACTIVITY
                  </p>
                  <div className="h-1.5 w-full rounded bg-white/10 overflow-hidden">
                    <motion.div
                      initial={{ scaleX: 0 }}
                      whileInView={{ scaleX: 1 }}
                      viewport={{ once: true }}
                      transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                      style={{ transformOrigin: 'right' }}
                      className="h-full w-4/5 bg-white"
                    />
                  </div>
                  <p className="text-[11px] font-mono-tabular text-zinc-400">
                    80% · فحص دوري كل 30ث
                  </p>
                </div>

                <div className="rounded-xl bg-black/80 border border-white/10 p-4 space-y-2">
                  <div className="flex items-center justify-between text-xs text-zinc-400">
                    <span>الروم الصوتي والبث</span>
                    <Radio className="h-4 w-4 text-white" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-bold text-white">
                    Voice WS + Go-Live
                  </p>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    إعادة اتصال ذاتية في حال الفصل مع احتساب ساعات شارة البث تلقائياً.
                  </p>
                </div>
              </div>

              <div className="rounded-xl bg-black/80 border border-white/10 p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">توزيع الحسابات المربوطة</span>
                  <span className="text-zinc-400 font-mono-tabular">بالتوازي</span>
                </div>
                <div className="divide-y divide-white/10 text-xs">
                  <div className="py-2 flex items-center justify-between gap-2">
                    <span className="text-white font-medium">حساب القيادة · أساسي</span>
                    <span className="text-zinc-200">الحالة + الروم + المهام</span>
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

        {/* SECTION 3: Interactive Feature Examples */}
        <section
          id="examples"
          className="scroll-mt-16 border-t border-white/10 bg-[#050505] py-16"
        >
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-8">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.36 }}
              className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4"
            >
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-mono text-zinc-400 uppercase tracking-wider">
                  أمثلة حية على ما يمكنك فعله داخل Damnit
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  جرّب استكشاف المنصة بحركة سلسة قبل الدخول
                </h2>
              </div>

              {/* Interactive Switcher Tabs */}
              <div
                role="tablist"
                aria-label="أمثلة خصائص المنصة"
                className="inline-flex flex-wrap gap-1.5 rounded-xl bg-black border border-white/15 p-1.5"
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
            </motion.div>

            <AnimatePresence mode="wait">
              <motion.div
                key={currentExample.id}
                initial={{ opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.98 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="grid grid-cols-1 lg:grid-cols-12 gap-6 rounded-2xl border border-white/14 bg-[#0D0D0D] p-6 sm:p-8"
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
                          className="h-4 w-4 text-white shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="lg:col-span-5 flex flex-col justify-between gap-4 rounded-xl bg-black/85 border border-white/12 p-5">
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

        {/* SECTION 4: 12 New Discord Power Tools Grid with Scroll Pop-ups & Clickable Preview Modal */}
        <section id="power-tools" className="scroll-mt-16 border-t border-white/10 bg-[#080808] py-16">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-8">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.35 }}
              className="flex flex-wrap items-end justify-between gap-4"
            >
              <div className="space-y-2 max-w-2xl">
                <p className="text-xs font-mono text-zinc-400 tracking-wider" dir="ltr">
                  PERSONAL ACCOUNT SUITE · SECURITY &amp; 24/7 ENGINE
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
                  أدوات حقيقية مخصصة لحسابك الشخصي وأمانه
                </h2>
                <p className="text-sm text-zinc-400">
                  اضغط على أي أداة لاستعراض مميزاتها بالتفصيل قبل تسجيل الدخول بحسابك.
                </p>
              </div>
              <span className="text-xs text-zinc-400">
                اضغط على أي بطاقة للمعاينة الفورية ↓
              </span>
            </motion.div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {POWER_TOOLS_SHOWCASE.map((tool, index) => (
                <motion.button
                  key={tool.id}
                  type="button"
                  onClick={() => setActivePopupTool(tool)}
                  data-testid={`landing-tool-card-${tool.id}`}
                  initial={{ opacity: 0, y: index % 2 === 0 ? 24 : -12, scale: 0.95 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{
                    duration: 0.34,
                    delay: Math.min(index * 0.035, 0.24),
                    ease: [0.16, 1, 0.3, 1],
                  }}
                  whileHover={{ y: -4, scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="surface-card text-right rounded-xl bg-[#0D0D0D] border border-white/12 hover:border-white/45 p-5 space-y-3 flex flex-col justify-between transition-colors"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/8 border border-white/12">
                        {tool.icon}
                      </div>
                      <span className="text-[10px] font-mono text-zinc-400" dir="ltr">
                        {tool.tag}
                      </span>
                    </div>
                    <h3 className="font-display text-sm font-bold text-white">{tool.title}</h3>
                    <p className="text-xs text-zinc-400 leading-relaxed">{tool.summary}</p>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-white pt-1">
                    معاينة التفاصيل
                    <ArrowLeft className="h-3 w-3 text-white" aria-hidden="true" />
                  </span>
                </motion.button>
              ))}
            </div>
          </div>
        </section>

        {/* SECTION 5: Core Capabilities + Accounts & Security */}
        <section id="security" className="scroll-mt-16 border-t border-white/10 bg-[#050505] py-16">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 space-y-10">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  icon: <Clock className="h-4 w-4 text-white" aria-hidden="true" />,
                  title: 'أمان الحساب والخصوصية الحية',
                  desc: 'فحص التطبيقات المصرحة، الجلسات النشطة على أجهزتك، تعديل إعدادات ديسكورد، وتنظيف الخاص.',
                },
                {
                  icon: <Layers className="h-4 w-4 text-white" aria-hidden="true" />,
                  title: 'البروفايل، الشارات، والنسخ الاحتياطي',
                  desc: 'استعراض شاراتك وتعديل الاسم والبايو والأفاتار مع حفظ نسخة احتياطية قبل أي تغيير.',
                },
                {
                  icon: <KeyRound className="h-4 w-4 text-white" aria-hidden="true" />,
                  title: 'تصدير استضافة Java مستقلة',
                  desc: 'احصل على مشروع Java 17 كامل مع لوحة تحكم لتشغيل بوتك وحساباتك على أي VPS.',
                },
              ].map((card, i) => (
                <motion.article
                  key={card.title}
                  initial={{ opacity: 0, y: 20, scale: 0.96 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.34, delay: i * 0.06 }}
                  className="surface-card rounded-xl bg-[#0D0D0D] border border-white/12 p-5 space-y-2.5"
                >
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/8 border border-white/12">
                    {card.icon}
                  </div>
                  <h3 className="font-display text-sm font-bold text-white">{card.title}</h3>
                  <p className="text-xs text-zinc-400 leading-relaxed">{card.desc}</p>
                </motion.article>
              ))}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <motion.div
                id="accounts"
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.38 }}
                className="rounded-2xl border border-white/12 bg-[#0D0D0D] p-6 space-y-4"
              >
                <div className="flex items-center gap-2.5 text-white">
                  <Users className="h-5 w-5 text-white shrink-0" aria-hidden="true" />
                  <h2 className="font-display text-lg font-bold">
                    نظام الحساب الأساسي والحسابات الفرعية
                  </h2>
                </div>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  عند إضافة أول حساب يصبح تلقائياً الحساب الأساسي (Primary) للواجهة والحالة الرئيسية، وعند إضافة حسابات أخرى تبقى فرعية (Secondary) لإنجاز الكويستات أو دخول الرومات دون تغيير حسابك الأساسي إلا بقرارك.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                  <div className="rounded-xl bg-black/80 border border-white/10 p-3.5 space-y-1">
                    <p className="font-bold text-white">الحساب الأساسي</p>
                    <p className="text-zinc-400">
                      يتحكم بالبروفايل الرئيسي، البث، الروم الأساسي، ويشارك مع البقية في الكويستات.
                    </p>
                  </div>
                  <div className="rounded-xl bg-black/80 border border-white/10 p-3.5 space-y-1">
                    <p className="font-bold text-zinc-200">الحسابات الفرعية</p>
                    <p className="text-zinc-400">
                      تنجز مهامها وتبقى بالرومات الصوتية بالتوازي أو كمراقب بث لحسابك الأساسي.
                    </p>
                  </div>
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 24 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.38, delay: 0.08 }}
                className="rounded-2xl border border-white/12 bg-[#0D0D0D] p-6 space-y-4 flex flex-col justify-between"
              >
                <div className="space-y-4">
                  <div className="flex items-center gap-2.5 text-white">
                    <Lock className="h-5 w-5 text-white shrink-0" aria-hidden="true" />
                    <h2 className="font-display text-lg font-bold">
                      خزنة AES-256 وحفظ دائم على حسابك
                    </h2>
                  </div>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    تُشفَّر جميع التوكنات بمعيار AES-256-GCM وتُعزل داخل مساحة مخصصة لهويتك فقط، كما تُحفظ إعداداتك وتقدمك سحابياً عند الدخول بجوجل وتستمر بالعمل حتى مع إغلاق المتصفح عند ربط رابط الفحص بـ UptimeRobot.
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10 text-xs text-zinc-400">
                  <span>مزامنة فورية بين جلسة ديسكورد وجوجل</span>
                  <button
                    type="button"
                    onClick={scrollToSignIn}
                    className="font-bold text-white hover:underline whitespace-nowrap"
                  >
                    الانتقال لتسجيل الدخول ↑
                  </button>
                </div>
              </motion.div>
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
                      حالة محرك Damnit والاتصال 24/7
                    </h3>
                    <p className="text-[11px] font-mono text-zinc-400" dir="ltr">
                      GATEWAY · VOICE WS · ANTI-LIMIT
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setServerPopupOpen(false)}
                  aria-label="إغلاق"
                  className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-black border border-white/10 p-3.5">
                  <span className="text-zinc-400 block">فحص الكويستات</span>
                  <span className="font-bold text-white mt-1 block">كل 30 ثانية تلقائياً</span>
                </div>
                <div className="rounded-xl bg-black border border-white/10 p-3.5">
                  <span className="text-zinc-400 block">حماية الحساب</span>
                  <span className="font-bold text-white mt-1 block">AES-256 + Anti-Limit</span>
                </div>
                <div className="rounded-xl bg-black border border-white/10 p-3.5">
                  <span className="text-zinc-400 block">استمرارية 24/7</span>
                  <span className="font-bold text-white mt-1 block">أونلاين + فويس AFK معاً</span>
                </div>
                <div className="rounded-xl bg-black border border-white/10 p-3.5">
                  <span className="text-zinc-400 block">الحفظ السحابي</span>
                  <span className="font-bold text-white mt-1 block">جوجل + ديسكورد مشفّر</span>
                </div>
              </div>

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
