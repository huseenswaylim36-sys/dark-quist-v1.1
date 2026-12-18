import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  Copy,
  Eye,
  Globe,
  Headphones,
  MicOff,
  MonitorPlay,
  PhoneOff,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  computeStreamingBadgeState,
  formatDuration,
  validateSnowflake,
} from '../lib/questEngine';
import { STREAMING_BADGE_EMBLEM } from '../lib/localAssets';
import type {
  AccountVoiceConfig,
  AppEngineState,
  BotConnectionSummary,
  DiscordGuildInfo,
  ManagedAccountSummary,
  VoiceAnchorConfig,
  VoiceSessionState,
} from '../lib/types';

interface VoiceStreamViewProps {
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  primaryAccount?: ManagedAccountSummary | null;
  bot: BotConnectionSummary;
  config: VoiceAnchorConfig;
  accountVoiceConfigs: Record<string, AccountVoiceConfig>;
  session: VoiceSessionState;
  authorizedFetch?: (url: string, options?: RequestInit) => Promise<Response>;
  onStateUpdate?: (state: AppEngineState) => void;
  onUpdateConfig: (next: VoiceAnchorConfig) => Promise<void>;
  onJoinVoice: () => Promise<void>;
  onLeaveVoice: () => Promise<void>;
  onJoinAccountVoice: (accountId: string, cfg: Partial<AccountVoiceConfig>) => Promise<void>;
  onLeaveAccountVoice: (accountId: string) => Promise<void>;
  onJoinAllAccounts: () => Promise<void>;
  onLeaveAllAccounts: () => Promise<void>;
  onGoConnect: () => void;
}

interface PerAccountVoiceDraft {
  guildId: string;
  guildName: string;
  channelId: string;
  channelName: string;
  selfMute: boolean;
  selfDeaf: boolean;
  goLiveEnabled: boolean;
  useCustom: boolean;
}

export const VoiceStreamView: React.FC<VoiceStreamViewProps> = ({
  accounts,
  selectedAccount,
  primaryAccount,
  bot,
  config,
  accountVoiceConfigs,
  session,
  authorizedFetch,
  onStateUpdate,
  onUpdateConfig,
  onJoinVoice,
  onLeaveVoice,
  onJoinAccountVoice,
  onLeaveAccountVoice,
  onJoinAllAccounts,
  onLeaveAllAccounts,
  onGoConnect,
}) => {
  const availableGuilds = useMemo(() => {
    const map = new Map<string, DiscordGuildInfo>();
    for (const g of selectedAccount?.guilds ?? []) map.set(g.id, g);
    for (const g of bot.guilds ?? []) {
      if (!map.has(g.id)) map.set(g.id, g);
    }
    return Array.from(map.values());
  }, [selectedAccount?.guilds, bot.guilds]);

  const [draft, setDraft] = useState<VoiceAnchorConfig>(config);
  const [useCustomIds, setUseCustomIds] = useState(availableGuilds.length === 0);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const [perAccountDrafts, setPerAccountDrafts] = useState<Record<string, PerAccountVoiceDraft>>({});
  const [busyAccountId, setBusyAccountId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [multiVoiceError, setMultiVoiceError] = useState<string | null>(null);
  const [multiVoiceToast, setMultiVoiceToast] = useState<string | null>(null);
  const [copiedMonitorUrl, setCopiedMonitorUrl] = useState(false);
  const [healBusy, setHealBusy] = useState(false);
  const [healNotice, setHealNotice] = useState<string | null>(null);

  const handleHealAllConnections = async () => {
    if (!authorizedFetch) return;
    setHealBusy(true);
    setHealNotice(null);
    try {
      const res = await authorizedFetch('/api/uptime/heal', { method: 'POST' });
      const data = (await res.json()) as {
        state?: AppEngineState;
        healedGateways?: number;
        healedVoices?: number;
        error?: string;
      };
      if (!res.ok) throw new Error(data.error ?? 'تعذر إنعاش الاتصالات.');
      if (data.state && onStateUpdate) onStateUpdate(data.state);
      setHealNotice(
        `تم فحص وإنعاش ${data.healedGateways ?? 0} بوابة و ${data.healedVoices ?? 0} قناة صوتية 24/7 بنجاح.`
      );
    } catch (err) {
      setHealNotice(err instanceof Error ? err.message : 'تعذر تنفيذ الفحص.');
    } finally {
      setHealBusy(false);
    }
  };

  const monitorPingUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/api/uptime/ping` : '/api/uptime/ping';

  const handleCopyMonitorUrl = async () => {
    try {
      await navigator.clipboard.writeText(monitorPingUrl);
      setCopiedMonitorUrl(true);
      setTimeout(() => setCopiedMonitorUrl(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const isDirtyRef = useRef(false);
  const lastConfigJsonRef = useRef<string>(JSON.stringify(config));

  const markDirty = () => {
    isDirtyRef.current = true;
    setIsDirty(true);
    setSavedToast(null);
  };

  useEffect(() => {
    const serialized = JSON.stringify(config);
    if (!isDirtyRef.current && serialized !== lastConfigJsonRef.current) {
      lastConfigJsonRef.current = serialized;
      setDraft(config);
    }
    if (availableGuilds.length === 0) {
      setUseCustomIds(true);
    } else if (!isDirtyRef.current && config.guildId) {
      setUseCustomIds(false);
    }
  }, [config, availableGuilds.length]);

  const dirtyPerAccountIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    setPerAccountDrafts((prev) => {
      const next: Record<string, PerAccountVoiceDraft> = { ...prev };
      for (const acc of accounts) {
        const existing = next[acc.id];
        if (existing && (dirtyPerAccountIdsRef.current.has(acc.id) || existing.guildId)) {
          continue;
        }
        const saved = accountVoiceConfigs[acc.id];
        const guilds = acc.guilds.length > 0 ? acc.guilds : bot.guilds;
        const defaultGuild = guilds.find((g) => g.id === saved?.guildId) ?? guilds[0];
        const defaultChan =
          defaultGuild?.voiceChannels.find((c) => c.id === saved?.channelId) ??
          defaultGuild?.voiceChannels[0];
        next[acc.id] = {
          guildId: saved?.guildId || acc.voiceGuildId || defaultGuild?.id || '',
          guildName: saved?.guildName || acc.voiceGuildName || defaultGuild?.name || 'لم يتم الاختيار',
          channelId: saved?.channelId || acc.voiceChannelId || defaultChan?.id || '',
          channelName: saved?.channelName || acc.voiceChannelName || defaultChan?.name || 'لم يتم الاختيار',
          selfMute: saved?.selfMute ?? true,
          selfDeaf: saved?.selfDeaf ?? true,
          goLiveEnabled: saved?.goLiveEnabled ?? false,
          useCustom: guilds.length === 0,
        };
      }
      return next;
    });
  }, [accounts, accountVoiceConfigs, bot.guilds]);

  const updateAccountDraft = (
    accountId: string,
    patch: Partial<PerAccountVoiceDraft>
  ) => {
    dirtyPerAccountIdsRef.current.add(accountId);
    setMultiVoiceError(null);
    setMultiVoiceToast(null);
    setPerAccountDrafts((prev) => {
      const cur = prev[accountId] ?? {
        guildId: '',
        guildName: 'لم يتم الاختيار',
        channelId: '',
        channelName: 'لم يتم الاختيار',
        selfMute: true,
        selfDeaf: true,
        goLiveEnabled: false,
        useCustom: true,
      };
      return { ...prev, [accountId]: { ...cur, ...patch } };
    });
  };

  const selectedGuild = availableGuilds.find((g) => g.id === draft.guildId);
  const badgeInfo = computeStreamingBadgeState(session.badgeHoursTotal);

  const primaryId = primaryAccount?.id ?? selectedAccount?.id ?? accounts[0]?.id ?? null;
  const secondaryAccounts = useMemo(
    () => accounts.filter((a) => a.id !== primaryId),
    [accounts, primaryId]
  );

  const connectedVoiceCount = accounts.filter((a) => a.voiceConnected).length;

  const handleGuildChange = (newGuildId: string) => {
    markDirty();
    if (!newGuildId) {
      setDraft((prev) => ({
        ...prev,
        guildId: '',
        guildName: 'لم يتم الاختيار',
        channelId: '',
        channelName: 'لم يتم الاختيار',
      }));
      return;
    }
    const guild = availableGuilds.find((g) => g.id === newGuildId);
    const firstChannel = guild?.voiceChannels[0];
    setDraft((prev) => ({
      ...prev,
      guildId: newGuildId,
      guildName: guild?.name ?? prev.guildName,
      channelId: firstChannel?.id ?? '',
      channelName: firstChannel?.name ?? 'لا توجد رومات صوتية',
    }));
  };

  const handleChannelChange = (newChannelId: string) => {
    markDirty();
    const channel = selectedGuild?.voiceChannels.find((c) => c.id === newChannelId);
    setDraft((prev) => ({
      ...prev,
      channelId: newChannelId,
      channelName: channel?.name ?? prev.channelName,
    }));
  };

  const toggleWatcherAccount = (accountId: string) => {
    markDirty();
    setDraft((prev) => {
      const exists = prev.watchStreamAccountIds.includes(accountId);
      const nextIds = exists
        ? prev.watchStreamAccountIds.filter((id) => id !== accountId)
        : [...prev.watchStreamAccountIds, accountId];
      return { ...prev, watchStreamAccountIds: nextIds };
    });
  };

  const handleDiscardChanges = () => {
    isDirtyRef.current = false;
    setIsDirty(false);
    lastConfigJsonRef.current = JSON.stringify(config);
    setDraft(config);
    setFormError(null);
    setSavedToast(null);
  };

  const handleSaveAndApply = async (alsoJoin: boolean) => {
    setFormError(null);
    setSavedToast(null);
    if (!validateSnowflake(draft.guildId) || !validateSnowflake(draft.channelId)) {
      setFormError('يرجى اختيار السيرفر والروم الصوتي (أو إدخال معرف صحيح من 17 إلى 20 رقماً).');
      return;
    }
    setSaving(true);
    try {
      await onUpdateConfig(draft);
      isDirtyRef.current = false;
      setIsDirty(false);
      lastConfigJsonRef.current = JSON.stringify(draft);
      if (alsoJoin) {
        await onJoinVoice();
        setSavedToast('تم تثبيت الروم الصوتي وحفظ الجلسة بنجاح.');
      } else {
        setSavedToast('تم حفظ إعدادات الروم الصوتي.');
      }
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'حدث خطأ أثناء تنفيذ الطلب.');
    } finally {
      setSaving(false);
    }
  };

  const handleSingleAccountJoin = async (acc: ManagedAccountSummary) => {
    const accDraft = perAccountDrafts[acc.id];
    if (!accDraft || !validateSnowflake(accDraft.guildId) || !validateSnowflake(accDraft.channelId)) {
      setMultiVoiceError(`يرجى اختيار السيرفر والروم الصوتي للحساب (${acc.globalName || acc.username}).`);
      return;
    }
    setMultiVoiceError(null);
    setMultiVoiceToast(null);
    setBusyAccountId(acc.id);
    try {
      await onJoinAccountVoice(acc.id, {
        guildId: accDraft.guildId,
        guildName: accDraft.guildName,
        channelId: accDraft.channelId,
        channelName: accDraft.channelName,
        selfMute: accDraft.selfMute,
        selfDeaf: accDraft.selfDeaf,
        goLiveEnabled: accDraft.goLiveEnabled,
        autoReconnect: true,
      });
      setMultiVoiceToast(`تم إدخال حساب (${acc.globalName || acc.username}) في «${accDraft.channelName}».`);
    } catch (err) {
      setMultiVoiceError(err instanceof Error ? err.message : 'تعذر إدخال الحساب للروم.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const handleSingleAccountLeave = async (acc: ManagedAccountSummary) => {
    setMultiVoiceError(null);
    setMultiVoiceToast(null);
    setBusyAccountId(acc.id);
    try {
      await onLeaveAccountVoice(acc.id);
      setMultiVoiceToast(`خرج حساب (${acc.globalName || acc.username}) من الروم.`);
    } catch (err) {
      setMultiVoiceError(err instanceof Error ? err.message : 'تعذر إخراج الحساب من الروم.');
    } finally {
      setBusyAccountId(null);
    }
  };

  const activeWatchAccounts = accounts.filter(
    (a) =>
      a.id !== selectedAccount?.id && config.watchStreamAccountIds.includes(a.id)
  );
  const watcherConnected = bot.connected || activeWatchAccounts.length > 0;

  const toggleItems: Array<{
    key: keyof Pick<
      VoiceAnchorConfig,
      'goLiveEnabled' | 'watcherEnabled' | 'selfMute' | 'selfDeaf' | 'autoReconnect'
    >;
    label: string;
    description: string;
  }> = [
    {
      key: 'goLiveEnabled',
      label: 'فتح بث الشاشة تلقائياً (Go Live)',
      description: 'يرسل إشارة بدء البث (Opcode 18) فور دخول حسابك إلى الروم الصوتي.',
    },
    {
      key: 'watcherEnabled',
      label: 'دخول البوت أو الحسابات الثانية لمشاهدة البث',
      description: 'يدخل المرافقون نفس الروم ويشاهدون بثك تلقائياً لاحتساب المشاهدين.',
    },
    {
      key: 'selfMute',
      label: 'كتم الميكروفون تلقائياً (Self-Mute)',
      description: 'يبقى المايك صامتاً طوال مدة التواجد في الروم.',
    },
    {
      key: 'selfDeaf',
      label: 'كتم السماعة تلقائياً (Self-Deaf)',
      description: 'كتم الصوت الوارد مع استمرار الجلسة.',
    },
    {
      key: 'autoReconnect',
      label: 'إعادة الاتصال التلقائي عند الانقطاع',
      description: 'إعادة ربط Gateway والبقاء في الروم تلقائياً دون انقطاع.',
    },
  ];

  return (
    <div className="space-y-6">
      {/* 24/7 Server & Voice Keep-Alive Sentinel Banner */}
      <section
        aria-label="حماية بقاء الحساب أونلاين والروم الصوتي 24/7"
        className="surface-card rounded-xl bg-[#0A0A0A] border border-white/15 p-5 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="h-9 w-9 rounded-lg bg-white/10 border border-white/25 flex items-center justify-center shrink-0 mt-0.5">
              <Globe className="h-4 w-4 text-white" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-sm font-bold text-white flex flex-wrap items-center gap-2">
                <span>ثبات الأونلاين + الروم الصوتي AFK 24/7 معاً حتى بعد إغلاق المتصفح</span>
                <span className="inline-flex items-center gap-1 rounded border border-white/20 bg-white/8 px-2 py-0.5 text-[10px] font-semibold text-white">
                  <span className="h-1.5 w-1.5 rounded-full bg-white damnit-live-dot" aria-hidden="true" />
                  ONLINE + VOICE
                </span>
              </h2>
              <p className="mt-1 text-xs text-zinc-300 leading-relaxed max-w-3xl">
                يحافظ الخادم على اتصالك أونلاين بالـ Gateway وتثبيت حضورك الصوتي (Voice v8) في نفس الوقت حتى لو فتحت ديسكورد من جهاز آخر أو أغلقت المتصفح. لمنع سكون السحابة المجانية بعد 30 دقيقة، أضف رابط الفحص التالي في{' '}
                <span dir="ltr" className="font-mono text-white">UptimeRobot</span> أو{' '}
                <span dir="ltr" className="font-mono text-white">cron-job.org</span> (كل 5 دقائق).
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleCopyMonitorUrl()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-zinc-200 shrink-0"
          >
            {copiedMonitorUrl ? (
              <>
                <Check className="h-3.5 w-3.5 text-black" aria-hidden="true" />
                تم نسخ الرابط!
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                نسخ رابط 24/7
              </>
            )}
          </button>
        </div>

        <div className="rounded-lg bg-black border border-white/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <code dir="ltr" className="font-mono text-white truncate">
            {monitorPingUrl}
          </code>
          <span className="text-zinc-400">
            Voice v8 (DAVE E2EE) + نبض مستمر + فحص ذاتي كل ثانية بالخادم
          </span>
        </div>

        {/* Live 24/7 Gateway & Voice Diagnostics + Heal Trigger */}
        {accounts.length > 0 && (
          <div className="pt-2 border-t border-white/10 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-white">
                مراقب الثبات الحي لكل حساب (Gateway Ping · Voice WS Ping · أكواد الإغلاق)
              </span>
              {authorizedFetch && (
                <button
                  type="button"
                  disabled={healBusy}
                  onClick={() => void handleHealAllConnections()}
                  data-testid="uptime-heal-btn"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-white hover:text-black transition-colors disabled:opacity-45"
                >
                  <RefreshCw className={`h-3 w-3 ${healBusy ? 'animate-spin' : ''}`} aria-hidden="true" />
                  {healBusy ? 'جاري الفحص...' : 'فحص وإنعاش جميع الاتصالات الآن'}
                </button>
              )}
            </div>

            {healNotice && <p className="text-xs text-white font-medium">{healNotice}</p>}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {accounts.map((acc) => (
                <div
                  key={`diag-${acc.id}`}
                  className="rounded-lg bg-black border border-white/10 px-3 py-2.5 text-[11px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-white truncate">
                      {acc.globalName || acc.username}
                    </span>
                    <span className="font-mono text-zinc-300 shrink-0" dir="ltr">
                      GW: {acc.gatewayPingMs ?? '—'}ms · VC: {acc.voicePingMs ?? '—'}ms
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-zinc-400 font-mono" dir="ltr">
                    <span>
                      {acc.voiceWsConnected ? 'Voice v8: OPEN' : acc.voiceConnected ? 'Voice: SYNC' : 'Voice: IDLE'}
                    </span>
                    <span>
                      {acc.voiceLastCloseCode ? `Code ${acc.voiceLastCloseCode}` : 'Stable'}
                    </span>
                  </div>
                  {acc.voiceLastError && (
                    <p className="text-[10px] text-amber-300 truncate">{acc.voiceLastError}</p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Simultaneous Per-Account Voice Rooms Panel */}
      {accounts.length > 0 && (
        <section
          aria-label="الغرف الصوتية المستقلة لكل حساب"
          className="rounded-xl bg-[#0A0A0A] border border-white/15 p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/12">
            <div>
              <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
                <Users className="h-4 w-4 text-white" aria-hidden="true" />
                رومات صوتية مستقلة لكل حساب بالتوازي ({connectedVoiceCount}/{accounts.length})
              </h2>
              <p className="mt-1 text-xs text-zinc-400">
                أدخل عدة حسابات ديسكورد في رومات صوتية وسيرفرات مختلفة في نفس الوقت بشكل مستقل مع حفظ اختيارات كل حساب.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={async () => {
                  setMultiVoiceError(null);
                  setMultiVoiceToast(null);
                  setBulkBusy(true);
                  try {
                    await onJoinAllAccounts();
                    setMultiVoiceToast('تم إدخال جميع الحسابات المتاحة في روماتها الصوتية.');
                  } catch (err) {
                    setMultiVoiceError(err instanceof Error ? err.message : 'تعذر إدخال الحسابات.');
                  } finally {
                    setBulkBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap"
              >
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                إدخال الجميع
              </button>
              {connectedVoiceCount > 0 && (
                <button
                  type="button"
                  disabled={bulkBusy}
                  onClick={async () => {
                    setMultiVoiceError(null);
                    setMultiVoiceToast(null);
                    setBulkBusy(true);
                    try {
                      await onLeaveAllAccounts();
                      setMultiVoiceToast('تم إخراج جميع الحسابات من الرومات.');
                    } catch (err) {
                      setMultiVoiceError(err instanceof Error ? err.message : 'تعذر الإخراج.');
                    } finally {
                      setBulkBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/12 px-3.5 py-2 text-xs font-semibold text-red-200 hover:bg-red-500/20 disabled:opacity-50 whitespace-nowrap"
                >
                  <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
                  إخراج الجميع
                </button>
              )}
            </div>
          </div>

          {multiVoiceError && (
            <p role="alert" className="text-xs font-medium text-red-400">
              {multiVoiceError}
            </p>
          )}
          {multiVoiceToast && (
            <p className="text-xs font-medium text-white">{multiVoiceToast}</p>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {accounts.map((acc) => {
              const accGuilds = acc.guilds.length > 0 ? acc.guilds : availableGuilds;
              const accDraft = perAccountDrafts[acc.id] ?? {
                guildId: acc.voiceGuildId || '',
                guildName: acc.voiceGuildName || 'لم يتم الاختيار',
                channelId: acc.voiceChannelId || '',
                channelName: acc.voiceChannelName || 'لم يتم الاختيار',
                selfMute: true,
                selfDeaf: true,
                goLiveEnabled: false,
                useCustom: accGuilds.length === 0,
              };
              const curGuildObj = accGuilds.find((g) => g.id === accDraft.guildId);
              const isBusy = busyAccountId === acc.id;
              const isPrimary = acc.id === primaryId || acc.role === 'primary';

              return (
                <div
                  key={acc.id}
                  data-testid={`account-voice-card-${acc.id}`}
                  className={`rounded-xl border p-4 space-y-3.5 ${
                    acc.voiceConnected
                      ? 'bg-white/8 border-white/35'
                      : 'bg-black border-white/12'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={acc.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                        alt={acc.username}
                        referrerPolicy="no-referrer"
                        className="h-9 w-9 rounded-full object-cover border border-white/20 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate flex flex-wrap items-center gap-1.5">
                          <span>{acc.globalName || acc.username}</span>
                          <span className={isPrimary ? 'text-white' : 'text-zinc-500'}>
                            · {isPrimary ? 'أساسي' : 'فرعي'}
                          </span>
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {acc.voiceConnected
                            ? `${acc.voiceGuildName || 'سيرفر'} · ${acc.voiceChannelName || 'روم صوتي'}`
                            : 'غير متصل بروم صوتي'}
                        </p>
                      </div>
                    </div>

                    <div className="text-left shrink-0">
                      <span
                        className={`inline-block text-[11px] font-semibold ${
                          acc.voiceConnected
                            ? acc.voiceWsConnected
                              ? 'text-white'
                              : 'text-amber-300'
                            : 'text-zinc-400'
                        }`}
                      >
                        {acc.voiceConnected
                          ? acc.voiceWsConnected
                            ? 'أونلاين + AFK 24/7 (WS)'
                            : 'جاري مزامنة الصوت'
                          : acc.gatewayStatus === 'ready'
                            ? 'أونلاين 24/7'
                            : 'جاهز'}
                      </span>
                      {(acc.voiceReconnectCount ?? 0) > 0 && (
                        <p className="text-[10px] text-zinc-400 font-mono-tabular">
                          إعادة تثبيت: {acc.voiceReconnectCount}
                        </p>
                      )}
                      {(acc.voiceStreamDurationSeconds ?? 0) > 0 && (
                        <p className="text-[11px] font-mono-tabular text-zinc-300" dir="ltr">
                          {formatDuration(acc.voiceStreamDurationSeconds ?? 0)}
                        </p>
                      )}
                    </div>
                  </div>

                  {accGuilds.length > 0 && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => updateAccountDraft(acc.id, { useCustom: !accDraft.useCustom })}
                        className="text-[11px] text-zinc-400 hover:text-white underline"
                      >
                        {accDraft.useCustom ? 'الاختيار من السيرفرات' : 'إدخال ID يدوياً'}
                      </button>
                    </div>
                  )}

                  {accDraft.useCustom || accGuilds.length === 0 ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        aria-label={`معرف سيرفر ${acc.username}`}
                        value={accDraft.guildId}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateAccountDraft(acc.id, {
                            guildId: val,
                            guildName: `سيرفر (${val.slice(-4)})`,
                          });
                        }}
                        placeholder="Guild ID"
                        className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                      />
                      <input
                        type="text"
                        aria-label={`معرف روم ${acc.username}`}
                        value={accDraft.channelId}
                        onChange={(e) => {
                          const val = e.target.value;
                          updateAccountDraft(acc.id, {
                            channelId: val,
                            channelName: `روم (${val.slice(-4)})`,
                          });
                        }}
                        placeholder="Channel ID"
                        className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <select
                        aria-label={`سيرفر ${acc.username}`}
                        value={accDraft.guildId}
                        onChange={(e) => {
                          const gid = e.target.value;
                          const g = accGuilds.find((x) => x.id === gid);
                          const ch = g?.voiceChannels[0];
                          updateAccountDraft(acc.id, {
                            guildId: gid,
                            guildName: g?.name || 'لم يتم الاختيار',
                            channelId: ch?.id || '',
                            channelName: ch?.name || 'لا توجد رومات',
                          });
                        }}
                        className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                      >
                        <option value="">-- اختر السيرفر --</option>
                        {accGuilds.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name}
                          </option>
                        ))}
                      </select>

                      <select
                        aria-label={`روم ${acc.username}`}
                        value={accDraft.channelId}
                        onChange={(e) => {
                          const cid = e.target.value;
                          const ch = curGuildObj?.voiceChannels.find((c) => c.id === cid);
                          updateAccountDraft(acc.id, {
                            channelId: cid,
                            channelName: ch?.name || accDraft.channelName,
                          });
                        }}
                        className="w-full rounded-lg bg-[#0A0A0A] border border-white/10 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
                      >
                        {(curGuildObj?.voiceChannels ?? []).length === 0 ? (
                          <option value="">-- اختر الروم --</option>
                        ) : (
                          (curGuildObj?.voiceChannels ?? []).map((ch) => (
                            <option key={ch.id} value={ch.id}>
                              {ch.name}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-300">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={accDraft.selfMute}
                          onChange={(e) =>
                            updateAccountDraft(acc.id, { selfMute: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-white"
                        />
                        <span>صامت</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={accDraft.selfDeaf}
                          onChange={(e) =>
                            updateAccountDraft(acc.id, { selfDeaf: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-white"
                        />
                        <span>مكتوم</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={accDraft.goLiveEnabled}
                          onChange={(e) =>
                            updateAccountDraft(acc.id, { goLiveEnabled: e.target.checked })
                          }
                          className="h-3.5 w-3.5 accent-white"
                        />
                        <span>بث شاشة</span>
                      </label>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {acc.voiceConnected && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSingleAccountLeave(acc)}
                          className="rounded-lg border border-red-500/35 bg-red-500/12 px-3 py-1.5 text-xs font-semibold text-red-200 hover:bg-red-500/20 disabled:opacity-50"
                        >
                          خروج
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleSingleAccountJoin(acc)}
                        className="rounded-lg bg-white px-3.5 py-1.5 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50"
                      >
                        {isBusy
                          ? 'جاري التنفيذ...'
                          : acc.voiceConnected
                            ? 'تحديث الروم'
                            : 'دخول الروم'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Configuration Column */}
        <section className="lg:col-span-7 rounded-xl bg-[#0A0A0A] border border-white/12 p-6 flex flex-col justify-between space-y-6">
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/12">
              <div>
                <h2 className="font-display text-lg font-bold text-white">
                  التحكم بالروم الرئيسي ومرساة البوت
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  اختر الروم الرئيسي ليدخل حسابك الأساسي مع البوت والمرافقين لرفع ساعات البث والشارة.
                </p>
              </div>
              {availableGuilds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setUseCustomIds((v) => !v)}
                  className="text-xs font-medium text-white hover:text-white underline-offset-4 hover:underline whitespace-nowrap shrink-0"
                >
                  {useCustomIds ? 'الاختيار من السيرفرات' : 'إدخال المعرفات يدوياً (ID)'}
                </button>
              )}
            </div>

            <div className="rounded-lg bg-white/6 border border-white/20 px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-zinc-100">
              <ShieldCheck className="h-4 w-4 text-white shrink-0" aria-hidden="true" />
              <span>
                حماية AFK 24/7 مفعّلة: يتصل الخادم مباشرة بـ Discord Voice WebSocket مع Heartbeat مستمر ويعيد إدخالك تلقائياً خلال 1.5 ثانية عند الطرد أو النقل لأي روم.
              </span>
            </div>

            {!selectedAccount && !bot.connected && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-amber-200">
                <span>اربط حسابك في ديسكورد أولاً لتحميل سيرفراتك وروماتك الصوتية مباشرة.</span>
                <button
                  type="button"
                  onClick={onGoConnect}
                  className="rounded-lg bg-amber-500/20 px-3 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/30 whitespace-nowrap shrink-0"
                >
                  ربط الحساب الآن
                </button>
              </div>
            )}

            {useCustomIds || availableGuilds.length === 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="guild-id-input"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    معرف السيرفر (Guild ID)
                  </label>
                  <input
                    id="guild-id-input"
                    type="text"
                    value={draft.guildId}
                    onChange={(e) => {
                      markDirty();
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        guildId: val,
                        guildName: `سيرفر (${val.slice(-4)})`,
                      }));
                    }}
                    placeholder="أدخل معرف السيرفر..."
                    className="w-full rounded-lg bg-black border border-white/10 px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="channel-id-input"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    معرف الروم الصوتي (Channel ID)
                  </label>
                  <input
                    id="channel-id-input"
                    type="text"
                    value={draft.channelId}
                    onChange={(e) => {
                      markDirty();
                      const val = e.target.value;
                      setDraft((prev) => ({
                        ...prev,
                        channelId: val,
                        channelName: `روم (${val.slice(-4)})`,
                      }));
                    }}
                    placeholder="أدخل معرف الروم الصوتي..."
                    className="w-full rounded-lg bg-black border border-white/10 px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="guild-select"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    السيرفر
                  </label>
                  <select
                    id="guild-select"
                    value={draft.guildId}
                    onChange={(e) => handleGuildChange(e.target.value)}
                    className="w-full rounded-lg bg-black border border-white/10 px-3 py-2.5 text-xs text-white focus:border-white focus:outline-none"
                  >
                    <option value="">-- اختر السيرفر --</option>
                    {availableGuilds.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="channel-select"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    الروم الصوتي المستهدف
                  </label>
                  <select
                    id="channel-select"
                    value={draft.channelId}
                    onChange={(e) => handleChannelChange(e.target.value)}
                    className="w-full rounded-lg bg-black border border-white/10 px-3 py-2.5 text-xs text-white focus:border-white focus:outline-none"
                  >
                    {(selectedGuild?.voiceChannels ?? []).length === 0 ? (
                      <option value="">-- اختر الروم الصوتي --</option>
                    ) : (
                      (selectedGuild?.voiceChannels ?? []).map((ch) => (
                        <option key={ch.id} value={ch.id}>
                          {ch.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>
              </div>
            )}

            {secondaryAccounts.length > 0 && (
              <div className="rounded-lg bg-black border border-white/12 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Users className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                  الحسابات الإضافية لمشاهدة البث في نفس الروم
                </div>
                <div className="flex flex-wrap gap-2">
                  {secondaryAccounts.map((acc) => {
                    const active = draft.watchStreamAccountIds.includes(acc.id);
                    return (
                      <label
                        key={acc.id}
                        className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs cursor-pointer transition-colors ${
                          active
                            ? 'bg-white/20 border-white/50 text-white'
                            : 'bg-[#0A0A0A] border-white/10 text-zinc-300 hover:border-white/25'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleWatcherAccount(acc.id)}
                          className="h-3.5 w-3.5 accent-white"
                        />
                        <span>{acc.globalName || acc.username}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="divide-y divide-white/12 border-t border-b border-white/12">
              {toggleItems.map((item) => {
                const checked = draft[item.key];
                return (
                  <div
                    key={item.key}
                    className="py-3.5 flex items-center justify-between gap-4"
                  >
                    <div>
                      <label
                        htmlFor={`toggle-${item.key}`}
                        className="block text-sm font-medium text-zinc-100 cursor-pointer"
                      >
                        {item.label}
                      </label>
                      <p className="text-xs text-zinc-400">{item.description}</p>
                    </div>
                    <input
                      id={`toggle-${item.key}`}
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => {
                        markDirty();
                        const isChecked = e.target.checked;
                        setDraft((prev) => ({
                          ...prev,
                          [item.key]: isChecked,
                        }));
                      }}
                      className="h-5 w-5 accent-white rounded cursor-pointer shrink-0"
                    />
                  </div>
                );
              })}
            </div>

            {isDirty && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-500/25 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200">
                <span>لديك اختيارات غير محفوظة — اضغط «دخول وتثبيت الروم الآن» أو «حفظ الإعدادات» لتطبيقها.</span>
                <button
                  type="button"
                  onClick={handleDiscardChanges}
                  className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-100 hover:bg-amber-500/30"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  تراجع
                </button>
              </div>
            )}

            {formError && (
              <p role="alert" className="text-xs text-red-400 font-medium">
                {formError}
              </p>
            )}
            {savedToast && (
              <p className="text-xs text-white font-medium">{savedToast}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSaveAndApply(false)}
              className="rounded-lg border border-white/12 bg-white/5 px-4 py-2.5 text-xs font-medium text-zinc-200 hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              حفظ الإعدادات
            </button>

            <div className="flex items-center gap-3">
              {session.connected && (
                <button
                  type="button"
                  onClick={() => void onLeaveVoice()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-500/20 whitespace-nowrap shrink-0"
                >
                  <PhoneOff className="h-3.5 w-3.5" aria-hidden="true" />
                  مغادرة الروم
                </button>
              )}
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveAndApply(true)}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                {session.connected ? 'تحديث الجلسة المحفوظة' : 'دخول وتثبيت الروم الآن'}
              </button>
            </div>
          </div>
        </section>

        {/* Right/Left Status Column */}
        <section className="lg:col-span-5 space-y-6 flex flex-col justify-between">
          <div className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
            <div className="flex items-center gap-4">
              <img
                src={STREAMING_BADGE_EMBLEM}
                alt="شارة الستريمنغ"
                referrerPolicy="no-referrer"
                className="h-16 w-16 rounded-xl object-cover border border-white/10 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-white">
                  <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>المستوى {badgeInfo.tier}</span>
                  <span aria-hidden="true">·</span>
                  <span>{badgeInfo.tierNameAr}</span>
                </div>
                <h3 className="mt-1 font-display text-lg font-bold text-white">
                  تطوير شارة الستريمنغ
                </h3>
                <p className="text-xs text-zinc-400 font-mono-tabular">
                  الجلسة الحالية: {session.badgeHoursTotal.toFixed(2)} س
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span>التقدم في هذه الجلسة</span>
                <span className="font-mono-tabular">{badgeInfo.progressPercent}%</span>
              </div>
              <div
                role="progressbar"
                aria-valuenow={badgeInfo.progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="تقدم شارة الستريمنغ"
                className="h-2.5 w-full rounded-full bg-white/8 overflow-hidden"
              >
                <div
                  className="h-full bg-white transition-all duration-300"
                  style={{ width: `${badgeInfo.progressPercent}%` }}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-3 border-t border-white/12 text-xs">
              <div>
                <span className="text-zinc-400 block">مدة البث الفعلي</span>
                <span className="mt-1 block font-mono-tabular text-base font-semibold text-white">
                  {formatDuration(session.streamDurationSeconds)}
                </span>
              </div>
              <div>
                <span className="text-zinc-400 block">إعادات الاتصال</span>
                <span className="mt-1 block font-mono-tabular text-base font-semibold text-white">
                  {session.reconnectCount}
                </span>
              </div>
            </div>
          </div>

          <div
            data-testid="voice-room-roster"
            className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-4 flex-1"
          >
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/12">
              <div>
                <h3 className="font-display text-sm font-bold text-white">
                  حالة الروم الصوتي المباشر
                </h3>
                <p className="text-xs text-zinc-400 truncate">
                  {config.guildName} · {config.channelName}
                </p>
              </div>
              <span
                className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                  session.connected
                    ? selectedAccount?.voiceWsConnected
                      ? 'text-white'
                      : 'text-amber-300'
                    : 'text-zinc-400'
                }`}
              >
                {session.connected
                  ? selectedAccount?.voiceWsConnected
                    ? 'AFK ثابت 24/7 (Voice WS)'
                    : 'محفوظ وجاري التثبيت'
                  : 'غير متصل'}
              </span>
            </div>

            <div className="divide-y divide-white/12">
              <div className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-9 w-9 rounded-lg bg-white/25 border border-white/40 flex items-center justify-center text-xs font-bold text-white shrink-0">
                    أنت
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {selectedAccount?.globalName || selectedAccount?.username || 'الحساب الأساسي'}
                    </p>
                    <div className="flex items-center gap-2 text-xs text-zinc-400">
                      {config.selfMute && (
                        <span className="inline-flex items-center gap-1">
                          <MicOff className="h-3 w-3" aria-hidden="true" />
                          صامت
                        </span>
                      )}
                      {config.selfDeaf && (
                        <span className="inline-flex items-center gap-1">
                          <Headphones className="h-3 w-3" aria-hidden="true" />
                          مكتوم
                        </span>
                      )}
                    </div>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    session.isStreaming ? 'text-white' : 'text-zinc-400'
                  }`}
                >
                  <MonitorPlay className="h-3.5 w-3.5" aria-hidden="true" />
                  {session.isStreaming ? 'يبث الشاشة' : 'غير باث'}
                </span>
              </div>

              {bot.connected && (
                <div className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="/assets/aistudio/damnit_avatar_3_4048e908.gif"
                      alt="البوت"
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 rounded-full object-cover border border-white/20 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {bot.username} (Bot)
                      </p>
                      <p className="text-xs text-zinc-400">
                        {session.connected && config.watcherEnabled ? 'داخل الروم الصوتي' : 'متصل وجاهز'}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-white whitespace-nowrap shrink-0">
                    ثابت في الروم
                  </span>
                </div>
              )}

              {activeWatchAccounts.map((acc) => (
                <div key={acc.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={acc.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                      alt={acc.username}
                      referrerPolicy="no-referrer"
                      className="h-9 w-9 rounded-full object-cover border border-white/20 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white truncate">
                        {acc.globalName || acc.username}
                      </p>
                      <p className="text-xs text-zinc-400">حساب مراقب للبث</p>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                      session.viewerCount >= 1 ? 'text-white' : 'text-zinc-400'
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {session.viewerCount >= 1 ? 'يشاهد البث' : 'بانتظار البث'}
                  </span>
                </div>
              ))}
            </div>

            {!watcherConnected && (
              <div className="rounded-lg bg-white/5 border border-white/10 p-3 text-xs text-zinc-300 flex items-center justify-between gap-2">
                <span className="flex items-center gap-2">
                  <RefreshCw className="h-3.5 w-3.5 shrink-0 text-white" aria-hidden="true" />
                  أضف حساباً ثانياً أو بوتاً لمشاهدة بثك تلقائياً.
                </span>
                <button
                  type="button"
                  onClick={onGoConnect}
                  className="text-white hover:text-white font-medium whitespace-nowrap shrink-0"
                >
                  إضافة حساب/بوت
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
