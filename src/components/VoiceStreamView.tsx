import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Eye,
  Headphones,
  MicOff,
  MonitorPlay,
  PhoneOff,
  Radio,
  RefreshCw,
  RotateCcw,
  Users,
} from 'lucide-react';
import {
  computeStreamingBadgeState,
  formatDuration,
  validateSnowflake,
} from '../lib/questEngine';
import type {
  BotConnectionSummary,
  DiscordGuildInfo,
  ManagedAccountSummary,
  VoiceAnchorConfig,
  VoiceSessionState,
} from '../lib/types';

interface VoiceStreamViewProps {
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  bot: BotConnectionSummary;
  config: VoiceAnchorConfig;
  session: VoiceSessionState;
  onUpdateConfig: (next: VoiceAnchorConfig) => Promise<void>;
  onJoinVoice: () => Promise<void>;
  onLeaveVoice: () => Promise<void>;
  onGoConnect: () => void;
}

export const VoiceStreamView: React.FC<VoiceStreamViewProps> = ({
  accounts,
  selectedAccount,
  bot,
  config,
  session,
  onUpdateConfig,
  onJoinVoice,
  onLeaveVoice,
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

  const selectedGuild = availableGuilds.find((g) => g.id === draft.guildId);
  const badgeInfo = computeStreamingBadgeState(session.badgeHoursTotal);

  const secondaryAccounts = useMemo(
    () => accounts.filter((a) => a.id !== selectedAccount?.id),
    [accounts, selectedAccount?.id]
  );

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
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Configuration Column */}
      <section className="lg:col-span-7 rounded-xl bg-[#121722] border border-white/8 p-6 flex flex-col justify-between space-y-6">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/8">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                التحكم الفعلي بالروم الصوتي والبث
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                اختر أي روم صوتي من سيرفراتك ليدخل حسابك ويفتح الشير ويبقى محفوظاً حتى بعد إعادة تحديث الصفحة.
              </p>
            </div>
            {availableGuilds.length > 0 && (
              <button
                type="button"
                onClick={() => setUseCustomIds((v) => !v)}
                className="text-xs font-medium text-[#818CF8] hover:text-white underline-offset-4 hover:underline whitespace-nowrap shrink-0"
              >
                {useCustomIds ? 'الاختيار من السيرفرات' : 'إدخال المعرفات يدوياً (ID)'}
              </button>
            )}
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
                  className="block text-xs font-medium text-slate-300 mb-1.5"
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
                  className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="channel-id-input"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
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
                  className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2.5 text-xs text-white placeholder:text-slate-500 focus:border-[#5865F2] focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="guild-select"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  السيرفر
                </label>
                <select
                  id="guild-select"
                  value={draft.guildId}
                  onChange={(e) => handleGuildChange(e.target.value)}
                  className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2.5 text-xs text-white focus:border-[#5865F2] focus:outline-none"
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
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  الروم الصوتي المستهدف
                </label>
                <select
                  id="channel-select"
                  value={draft.channelId}
                  onChange={(e) => handleChannelChange(e.target.value)}
                  className="w-full rounded-lg bg-[#0B0E14] border border-white/10 px-3 py-2.5 text-xs text-white focus:border-[#5865F2] focus:outline-none"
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
            <div className="rounded-lg bg-[#0B0E14] border border-white/8 p-4 space-y-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <Users className="h-3.5 w-3.5 text-[#818CF8]" aria-hidden="true" />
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
                          ? 'bg-[#5865F2]/20 border-[#5865F2]/50 text-white'
                          : 'bg-[#121722] border-white/10 text-slate-300 hover:border-white/25'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleWatcherAccount(acc.id)}
                        className="h-3.5 w-3.5 accent-[#5865F2]"
                      />
                      <span>{acc.globalName || acc.username}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <div className="divide-y divide-white/8 border-t border-b border-white/8">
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
                      className="block text-sm font-medium text-slate-100 cursor-pointer"
                    >
                      {item.label}
                    </label>
                    <p className="text-xs text-slate-400">{item.description}</p>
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
                    className="h-5 w-5 accent-[#5865F2] rounded cursor-pointer shrink-0"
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
            <p className="text-xs text-emerald-400 font-medium">{savedToast}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAndApply(false)}
            className="rounded-lg border border-white/12 bg-white/5 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap shrink-0"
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
              className="inline-flex items-center gap-2 rounded-lg bg-[#5865F2] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4752C4] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Radio className="h-3.5 w-3.5" aria-hidden="true" />
              {session.connected ? 'تحديث الجلسة المحفوظة' : 'دخول وتثبيت الروم الآن'}
            </button>
          </div>
        </div>
      </section>

      {/* Right/Left Status Column */}
      <section className="lg:col-span-5 space-y-6 flex flex-col justify-between">
        <div className="rounded-xl bg-[#121722] border border-white/8 p-6 space-y-5">
          <div className="flex items-center gap-4">
            <img
              src="/src/assets/images/streaming_badge_emblem_1796928688834.jpg"
              alt="شارة الستريمنغ"
              referrerPolicy="no-referrer"
              className="h-16 w-16 rounded-xl object-cover border border-white/10 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs text-[#818CF8]">
                <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>المستوى {badgeInfo.tier}</span>
                <span aria-hidden="true">·</span>
                <span>{badgeInfo.tierNameAr}</span>
              </div>
              <h3 className="mt-1 font-display text-lg font-bold text-white">
                تطوير شارة الستريمنغ
              </h3>
              <p className="text-xs text-slate-400 font-mono-tabular">
                الجلسة الحالية: {session.badgeHoursTotal.toFixed(2)} س
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-300">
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
                className="h-full bg-[#5865F2] transition-all duration-300"
                style={{ width: `${badgeInfo.progressPercent}%` }}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-3 border-t border-white/8 text-xs">
            <div>
              <span className="text-slate-400 block">مدة البث الفعلي</span>
              <span className="mt-1 block font-mono-tabular text-base font-semibold text-white">
                {formatDuration(session.streamDurationSeconds)}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">إعادات الاتصال</span>
              <span className="mt-1 block font-mono-tabular text-base font-semibold text-white">
                {session.reconnectCount}
              </span>
            </div>
          </div>
        </div>

        <div
          data-testid="voice-room-roster"
          className="rounded-xl bg-[#121722] border border-white/8 p-6 space-y-4 flex-1"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/8">
            <div>
              <h3 className="font-display text-sm font-bold text-white">
                حالة الروم الصوتي المباشر
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {config.guildName} · {config.channelName}
              </p>
            </div>
            <span
              className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                session.connected ? 'text-emerald-400' : 'text-slate-400'
              }`}
            >
              {session.connected ? 'محفوظ ومتصل' : 'غير متصل'}
            </span>
          </div>

          <div className="divide-y divide-white/8">
            <div className="py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-[#5865F2]/25 border border-[#5865F2]/40 flex items-center justify-center text-xs font-bold text-white shrink-0">
                  أنت
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-white truncate">
                    {selectedAccount?.globalName || selectedAccount?.username || 'الحساب الأساسي'}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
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
                  session.isStreaming ? 'text-emerald-400' : 'text-slate-400'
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
                    src="/src/assets/images/bot_watcher_avatar_1796928688833.jpg"
                    alt="البوت"
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-lg object-cover border border-white/10 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {bot.username} (Bot)
                    </p>
                    <p className="text-xs text-slate-400">
                      {session.connected && config.watcherEnabled ? 'داخل الروم الصوتي' : 'متصل وجاهز'}
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-emerald-400 whitespace-nowrap shrink-0">
                  ثابت في الروم
                </span>
              </div>
            )}

            {activeWatchAccounts.map((acc) => (
              <div key={acc.id} className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={acc.avatarUrl || '/src/assets/images/bot_watcher_avatar_1796928688833.jpg'}
                    alt={acc.username}
                    referrerPolicy="no-referrer"
                    className="h-9 w-9 rounded-lg object-cover border border-white/10 shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-white truncate">
                      {acc.globalName || acc.username}
                    </p>
                    <p className="text-xs text-slate-400">حساب مراقب للبث</p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    session.viewerCount >= 1 ? 'text-[#818CF8]' : 'text-slate-400'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  {session.viewerCount >= 1 ? 'يشاهد البث' : 'بانتظار البث'}
                </span>
              </div>
            ))}
          </div>

          {!watcherConnected && (
            <div className="rounded-lg bg-white/5 border border-white/10 p-3 text-xs text-slate-300 flex items-center justify-between gap-2">
              <span className="flex items-center gap-2">
                <RefreshCw className="h-3.5 w-3.5 shrink-0 text-[#818CF8]" aria-hidden="true" />
                أضف حساباً ثانياً أو بوتاً لمشاهدة بثك تلقائياً.
              </span>
              <button
                type="button"
                onClick={onGoConnect}
                className="text-[#818CF8] hover:text-white font-medium whitespace-nowrap shrink-0"
              >
                إضافة حساب/بوت
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
