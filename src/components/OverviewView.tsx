import React, { useState } from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowUpLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Globe,
  ListChecks,
  PlugZap,
  Radio,
  RefreshCw,
  Sparkles,
  UserCheck,
  Wifi,
  Wrench,
} from 'lucide-react';
import {
  computeStreamingBadgeState,
  resolveAccountEffectivePresence,
  resolveActiveScheduledActivities,
} from '../lib/questEngine';
import type {
  AccountVoiceConfig,
  AutomationLogEntry,
  BotConnectionSummary,
  DiscordOnlineStatus,
  ManagedAccountSummary,
  PresenceConfig,
  VoiceAnchorConfig,
  VoiceSessionState,
  WorkspaceSecuritySummary,
} from '../lib/types';
import type { ActiveTab } from './SidebarNav';

interface OverviewViewProps {
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  primaryAccount?: ManagedAccountSummary | null;
  bot: BotConnectionSummary;
  presence: PresenceConfig;
  accountPresences?: Record<string, PresenceConfig>;
  voiceConfig: VoiceAnchorConfig;
  accountVoiceConfigs?: Record<string, AccountVoiceConfig>;
  voiceSession: VoiceSessionState;
  autoSolveNewQuests: boolean;
  statusRotatorEnabled?: boolean;
  security?: WorkspaceSecuritySummary;
  ownerEmail?: string | null;
  logs: AutomationLogEntry[];
  onSelectTab: (tab: ActiveTab) => void;
  onSelectAccount: (accountId: string) => Promise<void>;
  onSetPrimaryAccount?: (accountId: string) => Promise<void>;
  onReconnectAll: () => Promise<void>;
  onBroadcastPresence: () => Promise<void>;
  onQuickStatus: (status: DiscordOnlineStatus) => Promise<void>;
}

const STATUS_LABELS: Record<DiscordOnlineStatus, { label: string }> = {
  online: { label: 'متصل (Online)' },
  idle: { label: 'بالخارج (Idle)' },
  dnd: { label: 'مشغول (DND)' },
  invisible: { label: 'مخفي (Invisible)' },
};

export const OverviewView: React.FC<OverviewViewProps> = ({
  accounts,
  selectedAccount,
  primaryAccount,
  bot,
  presence,
  accountPresences,
  voiceConfig,
  accountVoiceConfigs,
  voiceSession,
  autoSolveNewQuests,
  statusRotatorEnabled = false,
  security,
  ownerEmail,
  logs,
  onSelectTab,
  onSelectAccount,
  onSetPrimaryAccount,
  onReconnectAll,
  onBroadcastPresence,
  onQuickStatus,
}) => {
  const [reconnecting, setReconnecting] = useState(false);
  const [broadcasting, setBroadcasting] = useState(false);
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [copiedPing, setCopiedPing] = useState(false);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  const isDarkHussein = ownerEmail?.trim().toLowerCase() === 'swaylimhuseen@gmail.com';
  const uptimePingUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/uptime/ping` : '/api/uptime/ping';

  const readyAccounts = accounts.filter((a) => a.gatewayStatus === 'ready');
  const pingValues = readyAccounts
    .map((a) => a.gatewayPingMs)
    .filter((v): v is number => typeof v === 'number' && v >= 0);
  const avgPing =
    pingValues.length > 0
      ? Math.round(pingValues.reduce((s, v) => s + v, 0) / pingValues.length)
      : null;

  const totalQuests = accounts.reduce((s, a) => s + a.quests.length, 0);
  const completedQuests = accounts.reduce(
    (s, a) => s + a.quests.filter((q) => q.status === 'completed').length,
    0
  );
  const runningQuests = accounts.reduce(
    (s, a) => s + a.quests.filter((q) => q.status === 'running').length,
    0
  );
  const questsPct =
    totalQuests > 0 ? Math.round((completedQuests / totalQuests) * 100) : 0;

  const selectedPresence = resolveAccountEffectivePresence(
    accountPresences,
    presence,
    selectedAccount?.id
  );
  const activePresence = selectedPresence.active
    ? resolveActiveScheduledActivities(selectedPresence)
    : [];
  const customStatusDisplay = [
    selectedPresence.customStatusEmoji?.trim(),
    selectedPresence.customStatusText?.trim(),
  ]
    .filter(Boolean)
    .join(' ');
  const statusMeta = STATUS_LABELS[selectedPresence.onlineStatus || 'online'];
  const badgeInfo = computeStreamingBadgeState(voiceSession.badgeHoursTotal);
  const anyVoiceActive =
    voiceSession.connected || accounts.some((a) => a.voiceConnected);

  const handleReconnect = async () => {
    setReconnecting(true);
    setStatusFeedback(null);
    try {
      await onReconnectAll();
      setStatusFeedback('تم تحديث وتثبيت اتصال البوابة 24/7 لجميع الحسابات.');
    } catch (err) {
      setStatusFeedback(err instanceof Error ? err.message : 'تعذر إعادة الاتصال.');
    } finally {
      setReconnecting(false);
    }
  };

  const handleBroadcast = async () => {
    setBroadcasting(true);
    setStatusFeedback(null);
    try {
      await onBroadcastPresence();
      setStatusFeedback('تم بث الحالة والنشاط المخصص مباشرة إلى خوادم ديسكورد.');
    } catch (err) {
      setStatusFeedback(err instanceof Error ? err.message : 'تعذر إعادة بث الحالة.');
    } finally {
      setBroadcasting(false);
    }
  };

  const moduleCards: Array<{
    tab: ActiveTab;
    title: string;
    desc: string;
    badge: string;
    icon: React.ReactNode;
  }> = [
    {
      tab: 'quests',
      title: 'مهام ديسكورد التلقائية',
      desc: 'متابعة وحل كويستات الألعاب التفاعلية والفيديو والبث بفحص تلقائي كل 30 ثانية.',
      badge: runningQuests > 0 ? `${runningQuests} قيد الإنجاز` : `${totalQuests} مهمة`,
      icon: <ListChecks className="h-4 w-4 text-white" aria-hidden="true" />,
    },
    {
      tab: 'presence',
      title: 'الحالة والنشاط المخصص',
      desc: 'تثبيت الأونلاين + الحالة الشخصية (Custom Status) + اللعب والاستماع والمشاهدة والبث.',
      badge:
        activePresence.length > 0
          ? `${activePresence.length} نشاط حي`
          : customStatusDisplay
            ? 'حالة شخصية مفعّلة'
            : 'جاهز للتخصيص',
      icon: <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />,
    },
    {
      tab: 'profile',
      title: 'بروفايل ديسكورد والشارات',
      desc: 'استعراض شاراتك، إنجازاتك، النسخ الاحتياطية التلقائية، وزخرفة الأسماء وتعديل البروفايل.',
      badge: selectedAccount?.profile
        ? `${selectedAccount.profile.badges.length} شارة`
        : 'مكتبة البروفايلات',
      icon: <UserCheck className="h-4 w-4 text-white" aria-hidden="true" />,
    },
    {
      tab: 'voice',
      title: 'الروم الصوتي والبث 24/7',
      desc: 'تثبيت الحسابات والـ Bot في الرومات الصوتية مع بث Go-Live وتجميع ساعات الشارة.',
      badge: anyVoiceActive ? 'متصل بالروم' : `${voiceSession.badgeHoursTotal.toFixed(1)} ساعة`,
      icon: <Radio className="h-4 w-4 text-white" aria-hidden="true" />,
    },
    {
      tab: 'tools',
      title: 'مركز الحساب والأدوات الذكية',
      desc: 'فحص الحساب والنيترو و HypeSquad، كاشف الأشخاص والمشتركين، منظف الخاص، وتدوير الحالة والمجدول.',
      badge: statusRotatorEnabled ? 'التدوير التلقائي نشط' : '5 وحدات ذكية',
      icon: <Wrench className="h-4 w-4 text-white" aria-hidden="true" />,
    },
    {
      tab: 'connect',
      title: 'الحسابات، الخزنة، والسكربتات',
      desc: 'إدارة التوكنات المشفرة AES-256، النسخ الاحتياطي المحمول .damnit، وسكربتات Node.js 24/7.',
      badge: `${accounts.length} حساب مربوط`,
      icon: <PlugZap className="h-4 w-4 text-white" aria-hidden="true" />,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Top Diagnostic Action Strip */}
      <motion.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        className="surface-card rounded-xl bg-[#0A0A0A] border border-white/12 p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4"
      >
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="font-display text-base font-bold text-white">
              {isDarkHussein
                ? 'نظرة دارك حسين الشاملة — مركز القيادة الموحد'
                : 'مركز قيادة ديميت — النظرة الشاملة'}
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-white/20 bg-white/8 px-2 py-0.5 text-[11px] font-semibold text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-white damnit-live-dot" aria-hidden="true" />
              متصل أونلاين 24/7 · فويس AFK 24/7
            </span>
            {ownerEmail && (
              <span
                dir="ltr"
                className="text-[11px] font-mono text-zinc-300 border border-white/12 bg-black px-2 py-0.5 rounded-md"
              >
                {ownerEmail}
              </span>
            )}
            <span className="text-[11px] font-medium text-zinc-400">
              خزنة {security?.cipherSuite || 'AES-256'} · درع الليميت
            </span>
          </div>
          <p className="text-xs text-zinc-400">
            إبقاء حساباتك أونلاين وفي الرومات الصوتية بحالتها ونشاطها الخاص بكل حساب 24 ساعة مع مزامنة سحابية كاملة.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={reconnecting || (accounts.length === 0 && !bot.connected)}
            onClick={() => void handleReconnect()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-45 whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${reconnecting ? 'animate-spin' : ''}`} aria-hidden="true" />
            تثبيت اتصال 24/7
          </button>

          <button
            type="button"
            disabled={broadcasting || accounts.length === 0}
            onClick={() => void handleBroadcast()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45 whitespace-nowrap"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {broadcasting ? 'جاري البث...' : 'إعادة بث الحالة لديسكورد'}
          </button>
        </div>
      </motion.section>

      {statusFeedback && (
        <div
          role="status"
          className="rounded-lg bg-white/10 border border-white/25 px-4 py-2.5 text-xs text-white font-medium"
        >
          {statusFeedback}
        </div>
      )}

      {/* 4 Core KPI Cards */}
      <section aria-label="ملخص الحالة الشاملة" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="surface-card rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>صحة اتصال ديسكورد 24/7</span>
            <Wifi
              className={`h-4 w-4 ${readyAccounts.length > 0 ? 'text-white' : 'text-zinc-500'}`}
              aria-hidden="true"
            />
          </div>
          <p className="font-mono-tabular text-2xl font-bold text-white">
            {readyAccounts.length} / {accounts.length}
          </p>
          <p className="text-xs text-zinc-400 flex items-center justify-between">
            <span>{avgPing !== null ? `متوسط البينغ ${avgPing}ms` : 'بانتظار الحسابات'}</span>
            <span className={bot.connected ? 'text-white font-medium' : 'text-zinc-500'}>
              {bot.connected ? 'Bot متصل' : 'بدون Bot'}
            </span>
          </p>
        </div>

        <div className="surface-card rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>إنجاز المهام والكويستات</span>
            <CheckCircle2 className="h-4 w-4 text-white" aria-hidden="true" />
          </div>
          <p className="font-mono-tabular text-2xl font-bold text-white">
            {completedQuests} / {totalQuests}
          </p>
          <div className="space-y-1">
            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-white transition-all"
                style={{ width: `${questsPct}%` }}
              />
            </div>
            <p className="text-[11px] text-zinc-400 flex items-center justify-between">
              <span>{autoSolveNewQuests ? 'الفحص كل 30ث نشط' : 'فحص يدوي'}</span>
              <span className="font-mono-tabular">{questsPct}%</span>
            </p>
          </div>
        </div>

        <div className="surface-card rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>الحالة والبث الشخصي</span>
            <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />
          </div>
          <p className="text-sm font-bold text-white truncate">
            {customStatusDisplay || activePresence[0]?.name || statusMeta.label}
          </p>
          <p className="text-xs text-zinc-400 truncate">
            {activePresence.length > 0
              ? `${activePresence.length} نشاط مفعّل · ${statusMeta.label}`
              : presence.lastBroadcastAt
                ? `آخر بث ${new Date(presence.lastBroadcastAt).toLocaleTimeString('ar-EG', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : statusMeta.label}
          </p>
        </div>

        <div className="surface-card rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>الشارة الصوتية وساعات البث</span>
            <Radio
              className={`h-4 w-4 ${anyVoiceActive ? 'text-white' : 'text-zinc-500'}`}
              aria-hidden="true"
            />
          </div>
          <p className="font-mono-tabular text-2xl font-bold text-white">
            {voiceSession.badgeHoursTotal.toFixed(1)}h
          </p>
          <p className="text-xs text-zinc-400 truncate">
            {anyVoiceActive
              ? `في روم ${voiceConfig.channelName}`
              : `المستوى ${badgeInfo.tier} · ${security?.savedAccountsCount ?? accounts.length} محفوظ بالخزنة`}
          </p>
        </div>
      </section>

      {/* Live Quick Status Bar + Connected Accounts Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Activity className="h-4 w-4 text-white" aria-hidden="true" />
              مصفوفة الحسابات النشطة
            </h3>

            {accounts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(['online', 'idle', 'dnd', 'invisible'] as DiscordOnlineStatus[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => void onQuickStatus(st)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      presence.onlineStatus === st
                        ? 'bg-white text-black'
                        : 'border border-white/12 bg-black text-zinc-300 hover:text-white'
                    }`}
                  >
                    {STATUS_LABELS[st].label.split(' ')[0]}
                  </button>
                ))}
              </div>
            )}
          </div>

          {accounts.length === 0 ? (
            <div className="rounded-lg bg-black border border-white/10 p-6 text-center space-y-3">
              <p className="text-xs text-zinc-300">
                لا يوجد حساب ديسكورد مربوط في هذه المساحة بعد.
              </p>
              <button
                type="button"
                onClick={() => onSelectTab('connect')}
                className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200"
              >
                إضافة أول حساب الآن
              </button>
            </div>
          ) : (
            <div className="divide-y divide-white/10">
              {accounts.map((acc) => {
                const isSelected = selectedAccount?.id === acc.id;
                const isPrimary =
                  acc.id === primaryAccount?.id ||
                  acc.role === 'primary' ||
                  (!primaryAccount && accounts[0]?.id === acc.id);
                const done = acc.quests.filter((q) => q.status === 'completed').length;
                const accPresence = resolveAccountEffectivePresence(
                  accountPresences,
                  presence,
                  acc.id
                );
                const accActiveAct = accPresence.active
                  ? resolveActiveScheduledActivities(accPresence)[0]
                  : undefined;
                const accCustom = [
                  accPresence.customStatusEmoji?.trim(),
                  accPresence.customStatusText?.trim(),
                ]
                  .filter(Boolean)
                  .join(' ');
                const accStatusShort =
                  STATUS_LABELS[accPresence.onlineStatus || 'online'].label.split(' ')[0];
                const accVoice = accountVoiceConfigs?.[acc.id];
                const voiceLabel =
                  acc.voiceConnected || accVoice?.enabled
                    ? [
                        acc.voiceGuildName || accVoice?.guildName,
                        acc.voiceChannelName || accVoice?.channelName,
                      ]
                        .filter(Boolean)
                        .join(' · #') || 'فويس AFK 24/7'
                    : 'بدون فويس';

                return (
                  <div
                    key={acc.id}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="relative shrink-0">
                        <img
                          src={acc.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                          alt={acc.username}
                          referrerPolicy="no-referrer"
                          className="h-9 w-9 rounded-full object-cover border border-white/20 bg-black"
                        />
                        <span
                          className={`absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0A0A0A] ${
                            acc.gatewayStatus === 'ready'
                              ? 'bg-white damnit-live-dot'
                              : acc.gatewayStatus === 'error'
                                ? 'bg-red-500'
                                : 'bg-amber-400'
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-bold text-white truncate flex flex-wrap items-center gap-1.5">
                          <span>{acc.globalName || acc.username}</span>
                          <span className={isPrimary ? 'text-white' : 'text-zinc-500'}>
                            · {isPrimary ? 'أساسي' : 'فرعي'}
                          </span>
                          <span className="text-[10px] font-normal text-zinc-400 border border-white/12 bg-black px-1.5 py-0.5 rounded">
                            {accStatusShort}
                          </span>
                        </p>
                        <p className="text-[11px] text-zinc-400 flex flex-wrap items-center gap-2">
                          <span dir="ltr">@{acc.username}</span>
                          <span
                            className={
                              acc.gatewayStatus === 'ready'
                                ? 'text-white'
                                : acc.gatewayStatus === 'error'
                                  ? 'text-red-400'
                                  : 'text-amber-300'
                            }
                          >
                            {acc.gatewayStatus === 'ready'
                              ? `أونلاين 24/7${typeof acc.gatewayPingMs === 'number' ? ` (${acc.gatewayPingMs}ms)` : ''}`
                              : acc.gatewayStatus === 'error'
                                ? 'خطأ بالتوكن'
                                : 'جاري الوصل'}
                          </span>
                          <span>· مهام {done}/{acc.quests.length}</span>
                          <span className={acc.voiceConnected ? 'text-white font-medium' : 'text-zinc-500'}>
                            · {voiceLabel}
                          </span>
                        </p>
                        {(accCustom || accActiveAct) && (
                          <p className="text-[11px] text-zinc-300 truncate">
                            النشاط المخزن: {[accCustom, accActiveAct?.name].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isPrimary && onSetPrimaryAccount && (
                        <button
                          type="button"
                          disabled={promotingId === acc.id}
                          onClick={async () => {
                            setPromotingId(acc.id);
                            try {
                              await onSetPrimaryAccount(acc.id);
                            } finally {
                              setPromotingId(null);
                            }
                          }}
                          className="rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white/20 disabled:opacity-50 whitespace-nowrap"
                        >
                          {promotingId === acc.id ? 'ترقية...' : 'تعيين كأساسي'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void onSelectAccount(acc.id)}
                        className={`rounded-lg px-3 py-1.5 text-[11px] font-medium whitespace-nowrap ${
                          isSelected
                            ? 'bg-white text-black'
                            : 'border border-white/12 bg-black text-zinc-300 hover:text-white'
                        }`}
                      >
                        {isSelected ? 'الحساب النشط' : 'عرض'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Recent Event Stream */}
        <section className="lg:col-span-5 rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Clock className="h-4 w-4 text-white" aria-hidden="true" />
              آخر أحداث الخادم وديسكورد
            </h3>
            <button
              type="button"
              onClick={() => onSelectTab('connect')}
              className="text-xs text-zinc-400 hover:text-white underline"
            >
              السجل الكامل
            </button>
          </div>

          <div className="divide-y divide-white/10 max-h-64 overflow-y-auto">
            {logs.slice(0, 7).map((entry) => (
              <div key={entry.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <p className="text-zinc-200 leading-relaxed">{entry.message}</p>
                <span
                  className={`font-mono-tabular whitespace-nowrap shrink-0 text-[11px] ${
                    entry.level === 'success'
                      ? 'text-white font-semibold'
                      : entry.level === 'warning'
                        ? 'text-amber-400'
                        : entry.level === 'error'
                          ? 'text-red-400'
                          : 'text-zinc-500'
                  }`}
                >
                  {new Date(entry.timestamp).toLocaleTimeString('ar-EG', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Honest 24/7 Server Wake & Sleep Protection Strip */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/25 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <Globe className="h-4 w-4 text-white shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-white">
              تشغيل 24/7 حتى بعد إطفاء المتصفح أو سكون جهازك
            </p>
            <p className="text-[11px] text-zinc-400">
              يستمر الخادم بالعمل بعد إغلاق المتصفح، لكن سحابة Cloud Run تدخل في وضع السكون بعد ~20 دقيقة دون طلبات خارجية. أضف رابط{' '}
              <code dir="ltr" className="font-mono text-zinc-200">/api/uptime/ping</code> في{' '}
              <span dir="ltr" className="text-white font-medium">UptimeRobot</span> كل 5 دقائق لإبقائه مستيقظاً للأبد.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(uptimePingUrl);
              setCopiedPing(true);
              setTimeout(() => setCopiedPing(false), 1800);
            } catch {
              // ignore clipboard fail
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-zinc-200 whitespace-nowrap shrink-0"
        >
          {copiedPing ? (
            <>
              <Check className="h-3.5 w-3.5 text-black" aria-hidden="true" />
              تم النسخ
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              نسخ رابط الفحص
            </>
          )}
        </button>
      </section>

      {/* Quick Module Shortcuts */}
      <section aria-label="أقسام المنصة" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {moduleCards.map((card, idx) => (
          <motion.button
            key={card.tab}
            type="button"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, delay: Math.min(idx * 0.04, 0.2) }}
            onClick={() => onSelectTab(card.tab)}
            className="surface-card group rounded-xl bg-[#0A0A0A] border border-white/12 p-5 text-right hover:border-white/40 flex flex-col justify-between gap-4"
          >
            <div className="flex items-center justify-between gap-2 w-full">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 border border-white/15">
                {card.icon}
              </span>
              <span className="text-[11px] text-zinc-300 font-medium">
                {card.badge}
              </span>
            </div>

            <div className="space-y-1 w-full">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-bold text-white">{card.title}</h3>
                <ArrowUpLeft
                  className="h-4 w-4 text-zinc-500 group-hover:text-white transition-colors shrink-0"
                  aria-hidden="true"
                />
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">{card.desc}</p>
            </div>
          </motion.button>
        ))}
      </section>
    </div>
  );
};
