import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3,
  Calendar,
  Check,
  Copy,
  Download,
  GitBranch,
  MessageSquareText,
  Music2,
  Plus,
  RefreshCw,
  Search,
  Send,
  Server,
  ShieldCheck,
  Trash2,
  Webhook,
} from 'lucide-react';
import type {
  ChannelMessageItem,
  GuildDeepInspectorResult,
  GuildScheduledEventItem,
  GuildSoundboardItem,
  GuildThreadItem,
  ManagedAccountSummary,
  WebhookInspectionResult,
} from '../../lib/types';

interface ServerLiveToolsPanelProps {
  selectedAccount: ManagedAccountSummary | null;
  authorizedFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

type ServerLiveTab =
  | 'guild_inspector'
  | 'poll_builder'
  | 'channel_messages'
  | 'threads'
  | 'webhook_editor'
  | 'events'
  | 'soundboard';

const MENU: Array<{ id: ServerLiveTab; label: string; tag: string; icon: React.ReactNode }> = [
  { id: 'guild_inspector', label: 'فاحص السيرفر العميق', tag: 'Deep', icon: <Server className="h-3.5 w-3.5" /> },
  { id: 'poll_builder', label: 'منشئ استطلاعات ديسكورد', tag: 'Poll', icon: <BarChart3 className="h-3.5 w-3.5" /> },
  { id: 'channel_messages', label: 'مستعرض ومصدّر الرسائل', tag: 'Archive', icon: <MessageSquareText className="h-3.5 w-3.5" /> },
  { id: 'threads', label: 'الثريدات النشطة والإنشاء', tag: 'Threads', icon: <GitBranch className="h-3.5 w-3.5" /> },
  { id: 'webhook_editor', label: 'فاحص ومعدّل الويبهوك', tag: 'Hook', icon: <Webhook className="h-3.5 w-3.5" /> },
  { id: 'events', label: 'فعاليات السيرفر المجدولة', tag: 'Events', icon: <Calendar className="h-3.5 w-3.5" /> },
  { id: 'soundboard', label: 'مكتبة أصوات Soundboard', tag: 'Audio', icon: <Music2 className="h-3.5 w-3.5" /> },
];

export const ServerLiveToolsPanel: React.FC<ServerLiveToolsPanelProps> = ({
  selectedAccount,
  authorizedFetch,
}) => {
  const [tab, setTab] = useState<ServerLiveTab>('guild_inspector');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [guildId, setGuildId] = useState(selectedAccount?.guilds[0]?.id ?? '');
  const [guildData, setGuildData] = useState<GuildDeepInspectorResult | null>(null);
  const [guildBusy, setGuildBusy] = useState(false);
  const [guildErr, setGuildErr] = useState<string | null>(null);

  // Shared channel input for Polls / Messages / Thread creation
  const [channelId, setChannelId] = useState('');

  // Poll Builder state
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollHours, setPollHours] = useState(24);
  const [pollMulti, setPollMulti] = useState(false);
  const [pollAnswers, setPollAnswers] = useState<Array<{ emoji: string; text: string }>>([
    { emoji: '✅', text: 'نعم موافق' },
    { emoji: '❌', text: 'لا أوافق' },
  ]);
  const [pollBusy, setPollBusy] = useState(false);
  const [pollMsg, setPollMsg] = useState<string | null>(null);
  const [pollErr, setPollErr] = useState<string | null>(null);

  // Channel Messages state
  const [msgMode, setMsgMode] = useState<'recent' | 'pins'>('recent');
  const [messages, setMessages] = useState<ChannelMessageItem[]>([]);
  const [msgBusy, setMsgBusy] = useState(false);
  const [msgErr, setMsgErr] = useState<string | null>(null);

  // Threads state
  const [threads, setThreads] = useState<GuildThreadItem[]>([]);
  const [threadsBusy, setThreadsBusy] = useState(false);
  const [threadsErr, setThreadsErr] = useState<string | null>(null);
  const [newThreadName, setNewThreadName] = useState('');
  const [newThreadArchive, setNewThreadArchive] = useState(1440);
  const [threadToast, setThreadToast] = useState<string | null>(null);

  // Webhook Inspector & Editor
  const [whUrl, setWhUrl] = useState('');
  const [whInfo, setWhInfo] = useState<WebhookInspectionResult | null>(null);
  const [whNewName, setWhNewName] = useState('');
  const [whBusy, setWhBusy] = useState(false);
  const [whErr, setWhErr] = useState<string | null>(null);
  const [whToast, setWhToast] = useState<string | null>(null);

  // Events
  const [events, setEvents] = useState<GuildScheduledEventItem[]>([]);
  const [eventsBusy, setEventsBusy] = useState(false);
  const [eventsErr, setEventsErr] = useState<string | null>(null);

  // Soundboard
  const [sounds, setSounds] = useState<GuildSoundboardItem[]>([]);
  const [soundsBusy, setSoundsBusy] = useState(false);
  const [soundsErr, setSoundsErr] = useState<string | null>(null);

  const activeGuildId = useMemo(
    () => guildId || selectedAccount?.guilds[0]?.id || '',
    [guildId, selectedAccount?.guilds]
  );

  const copyText = async (key: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const loadDeepGuild = async (targetGid?: string) => {
    const gid = (targetGid ?? activeGuildId).trim();
    if (!selectedAccount || !gid) return;
    setGuildBusy(true);
    setGuildErr(null);
    try {
      const res = await authorizedFetch(
        `/api/tools/guild-inspector?guildId=${encodeURIComponent(gid)}&accountId=${encodeURIComponent(selectedAccount.id)}`
      );
      const data = (await res.json()) as { inspection?: GuildDeepInspectorResult; error?: string };
      if (!res.ok || !data.inspection) {
        throw new Error(data.error ?? 'تعذر فحص السيرفر.');
      }
      setGuildData(data.inspection);
      if (!channelId && data.inspection.textChannels[0]?.id) {
        setChannelId(data.inspection.textChannels[0].id);
      }
    } catch (err) {
      setGuildErr(err instanceof Error ? err.message : 'تعذر فحص السيرفر.');
    } finally {
      setGuildBusy(false);
    }
  };

  const handleSendPoll = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount) return;
    setPollBusy(true);
    setPollErr(null);
    setPollMsg(null);
    try {
      const res = await authorizedFetch('/api/tools/send-poll', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccount.id,
          channelId: channelId.trim(),
          question: pollQuestion.trim(),
          durationHours: pollHours,
          allowMultiselect: pollMulti,
          answers: pollAnswers.filter((a) => a.text.trim()),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر إرسال الاستطلاع.');
      setPollMsg('تم نشر الاستطلاع التفاعلي في القناة بنجاح!');
      setPollQuestion('');
    } catch (err) {
      setPollErr(err instanceof Error ? err.message : 'تعذر إرسال الاستطلاع.');
    } finally {
      setPollBusy(false);
    }
  };

  const handleLoadChannelMessages = async () => {
    if (!selectedAccount || !channelId.trim()) return;
    setMsgBusy(true);
    setMsgErr(null);
    try {
      const res = await authorizedFetch(
        `/api/tools/channel-messages?channelId=${encodeURIComponent(channelId.trim())}&mode=${msgMode}&accountId=${encodeURIComponent(selectedAccount.id)}`
      );
      const data = (await res.json()) as { messages?: ChannelMessageItem[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر تحميل الرسائل.');
      setMessages(data.messages ?? []);
    } catch (err) {
      setMsgErr(err instanceof Error ? err.message : 'تعذر تحميل الرسائل.');
    } finally {
      setMsgBusy(false);
    }
  };

  const handleExportMessages = (fmt: 'txt' | 'json') => {
    if (messages.length === 0) return;
    const content =
      fmt === 'json'
        ? JSON.stringify(messages, null, 2)
        : messages
            .map(
              (m) =>
                `[${new Date(m.timestamp).toISOString()}] @${m.authorUsername} (#${m.id}):\n${m.content || '[مرفق/إيمبد]'}\n`
            )
            .join('\n');
    const blob = new Blob([content], {
      type: fmt === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `damnit-channel-${channelId}.${fmt}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLoadThreads = async () => {
    if (!selectedAccount || !activeGuildId) return;
    setThreadsBusy(true);
    setThreadsErr(null);
    setThreadToast(null);
    try {
      const res = await authorizedFetch(
        `/api/tools/threads?guildId=${encodeURIComponent(activeGuildId)}&accountId=${encodeURIComponent(selectedAccount.id)}`
      );
      const data = (await res.json()) as { threads?: GuildThreadItem[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر جلب الثريدات.');
      setThreads(data.threads ?? []);
    } catch (err) {
      setThreadsErr(err instanceof Error ? err.message : 'تعذر جلب الثريدات.');
    } finally {
      setThreadsBusy(false);
    }
  };

  const handleCreateThread = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAccount || !channelId.trim() || !newThreadName.trim()) return;
    setThreadsBusy(true);
    setThreadsErr(null);
    setThreadToast(null);
    try {
      const res = await authorizedFetch('/api/tools/threads/create', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccount.id,
          channelId: channelId.trim(),
          name: newThreadName.trim(),
          autoArchiveDuration: newThreadArchive,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; name?: string; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر إنشاء الثريد.');
      setThreadToast(`تم إنشاء ثريد «${data.name || newThreadName}» بنجاح.`);
      setNewThreadName('');
      void handleLoadThreads();
    } catch (err) {
      setThreadsErr(err instanceof Error ? err.message : 'تعذر إنشاء الثريد.');
    } finally {
      setThreadsBusy(false);
    }
  };

  const handleInspectWebhook = async () => {
    if (!whUrl.trim()) return;
    setWhBusy(true);
    setWhErr(null);
    setWhToast(null);
    try {
      const res = await authorizedFetch(
        `/api/tools/webhook-inspect?webhookUrl=${encodeURIComponent(whUrl.trim())}`
      );
      const data = (await res.json()) as { webhook?: WebhookInspectionResult; error?: string };
      if (!res.ok || !data.webhook) throw new Error(data.error ?? 'تعذر فحص الويبهوك.');
      setWhInfo(data.webhook);
      setWhNewName(data.webhook.name);
    } catch (err) {
      setWhErr(err instanceof Error ? err.message : 'تعذر فحص الويبهوك.');
      setWhInfo(null);
    } finally {
      setWhBusy(false);
    }
  };

  const handleUpdateWebhookName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!whUrl.trim() || !whNewName.trim()) return;
    setWhBusy(true);
    setWhErr(null);
    setWhToast(null);
    try {
      const res = await authorizedFetch('/api/tools/webhook-edit', {
        method: 'PATCH',
        body: JSON.stringify({ webhookUrl: whUrl.trim(), name: whNewName.trim() }),
      });
      const data = (await res.json()) as { webhook?: WebhookInspectionResult; error?: string };
      if (!res.ok || !data.webhook) throw new Error(data.error ?? 'تعذر تعديل اسم الويبهوك.');
      setWhInfo((prev) => (prev ? { ...prev, name: data.webhook!.name } : data.webhook!));
      setWhToast('تم تحديث اسم الويبهوك مباشرة على ديسكورد.');
    } catch (err) {
      setWhErr(err instanceof Error ? err.message : 'تعذر تعديل الويبهوك.');
    } finally {
      setWhBusy(false);
    }
  };

  const handleLoadEvents = async () => {
    if (!selectedAccount || !activeGuildId) return;
    setEventsBusy(true);
    setEventsErr(null);
    try {
      const res = await authorizedFetch(
        `/api/tools/guild-events?guildId=${encodeURIComponent(activeGuildId)}&accountId=${encodeURIComponent(selectedAccount.id)}`
      );
      const data = (await res.json()) as { events?: GuildScheduledEventItem[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر جلب فعاليات السيرفر.');
      setEvents(data.events ?? []);
    } catch (err) {
      setEventsErr(err instanceof Error ? err.message : 'تعذر جلب الفعاليات.');
    } finally {
      setEventsBusy(false);
    }
  };

  const handleLoadSounds = async () => {
    if (!selectedAccount || !activeGuildId) return;
    setSoundsBusy(true);
    setSoundsErr(null);
    try {
      const res = await authorizedFetch(
        `/api/tools/soundboard?guildId=${encodeURIComponent(activeGuildId)}&accountId=${encodeURIComponent(selectedAccount.id)}`
      );
      const data = (await res.json()) as { sounds?: GuildSoundboardItem[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر جلب أصوات Soundboard.');
      setSounds(data.sounds ?? []);
    } catch (err) {
      setSoundsErr(err instanceof Error ? err.message : 'تعذر جلب الأصوات.');
    } finally {
      setSoundsBusy(false);
    }
  };

  const renderGuildAndChannelBar = (includeChannel: boolean) => (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-black border border-white/12 p-4">
      <div>
        <label htmlFor="live-guild-sel" className="block text-[11px] font-medium text-zinc-400 mb-1">
          السيرفر المستهدف
        </label>
        <div className="flex gap-2">
          <select
            id="live-guild-sel"
            value={activeGuildId}
            onChange={(e) => setGuildId(e.target.value)}
            className="flex-1 rounded-lg bg-[#0A0A0A] border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
          >
            {(selectedAccount?.guilds ?? []).length === 0 ? (
              <option value="">لا توجد سيرفرات محملة</option>
            ) : (
              (selectedAccount?.guilds ?? []).map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))
            )}
          </select>
          <button
            type="button"
            disabled={guildBusy || !activeGuildId}
            onClick={() => void loadDeepGuild()}
            className="rounded-lg border border-white/15 bg-white/8 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-45 shrink-0"
            title="جلب قنوات هذا السيرفر"
          >
            {guildBusy ? '...' : 'جلب القنوات'}
          </button>
        </div>
      </div>

      {includeChannel && (
        <div>
          <label htmlFor="live-channel-id" className="block text-[11px] font-medium text-zinc-400 mb-1">
            القناة النصية (اختر أو أدخل Channel ID)
          </label>
          <div className="flex gap-2">
            {guildData && guildData.textChannels.length > 0 && (
              <select
                aria-label="اختيار قناة من السيرفر"
                value={channelId}
                onChange={(e) => setChannelId(e.target.value)}
                className="w-40 rounded-lg bg-[#0A0A0A] border border-white/15 px-2.5 py-2 text-xs text-white focus:border-white focus:outline-none"
              >
                <option value="">-- اختر قناة --</option>
                {guildData.textChannels.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    #{ch.name}
                  </option>
                ))}
              </select>
            )}
            <input
              id="live-channel-id"
              type="text"
              dir="ltr"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              placeholder="Channel ID (17-20 digits)"
              className="flex-1 rounded-lg bg-[#0A0A0A] border border-white/15 px-3 py-2 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
            />
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-6" data-testid="server-live-tools-panel">
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
              <Server className="h-4 w-4 text-white" aria-hidden="true" />
              أدوات السيرفر المباشرة والمتقدمة (7 أدوات حية)
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              استطلاعات ديسكورد الحقيقية، فحص الرتب والقنوات، تصدير الرسائل والمثبتات، الثريدات، الفعاليات، والساوندبورد.
            </p>
          </div>
          <span className="text-[11px] font-mono text-zinc-400" dir="ltr">
            7 LIVE TOOLS
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 pt-2 border-t border-white/10">
          {MENU.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`live-tool-tab-${item.id}`}
                onClick={() => setTab(item.id)}
                className={`relative rounded-lg px-3 py-2.5 text-right text-xs font-semibold transition-colors overflow-hidden flex items-center justify-between gap-1.5 ${
                  active
                    ? 'text-black'
                    : 'bg-black border border-white/12 text-zinc-300 hover:text-white hover:border-white/30'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="serverLiveTabBg"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1.5 min-w-0 truncate">
                  {item.icon}
                  <span className="truncate">{item.label}</span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {!selectedAccount && tab !== 'webhook_editor' ? (
        <div className="rounded-xl bg-[#0A0A0A] border border-white/12 p-8 text-center text-xs text-zinc-400">
          اربط حساب ديسكورد لاستخدام أدوات السيرفر الحية (ما عدا فاحص الويبهوك الذي يعمل مباشرة بالرابط).
        </div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.section
            key={tab}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.18 }}
            className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5"
          >
            {/* 1. Deep Guild Inspector */}
            {tab === 'guild_inspector' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                  <div>
                    <h4 className="font-display text-sm font-bold text-white">
                      فاحص السيرفر العميق (الأعضاء، البوستات، الرتب، وتوزيع القنوات)
                    </h4>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      اعرض كل الرتب بألوانها، إجمالي القنوات النصية والصوتية والمنتديات، ومستوى الحماية.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={guildBusy || !activeGuildId}
                    onClick={() => void loadDeepGuild()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                  >
                    <Search className="h-3.5 w-3.5" />
                    {guildBusy ? 'جاري الفحص...' : 'فحص السيرفر الآن'}
                  </button>
                </div>

                {renderGuildAndChannelBar(false)}
                {guildErr && <p role="alert" className="text-xs text-red-400">{guildErr}</p>}

                {guildData && (
                  <div className="space-y-5">
                    <div className="rounded-xl bg-black border border-white/12 p-5 flex flex-wrap items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <img
                          src={guildData.iconUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                          alt={guildData.name}
                          referrerPolicy="no-referrer"
                          className="h-14 w-14 rounded-full object-cover border border-white/25 shrink-0"
                        />
                        <div className="min-w-0">
                          <h5 className="font-display text-base font-bold text-white truncate">
                            {guildData.name}
                          </h5>
                          <p className="text-xs text-zinc-400 font-mono" dir="ltr">
                            ID: {guildData.id} {guildData.vanityUrlCode ? `· discord.gg/${guildData.vanityUrlCode}` : ''}
                          </p>
                          {guildData.description && (
                            <p className="text-xs text-zinc-300 mt-1 line-clamp-2">{guildData.description}</p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                        <div className="rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2">
                          <span className="text-[10px] text-zinc-400 block">الأعضاء</span>
                          <span className="font-bold text-white font-mono-tabular">
                            {guildData.approximateMemberCount?.toLocaleString('en-US') ?? '—'}
                          </span>
                        </div>
                        <div className="rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2">
                          <span className="text-[10px] text-zinc-400 block">المتصلون</span>
                          <span className="font-bold text-white font-mono-tabular">
                            {guildData.approximatePresenceCount?.toLocaleString('en-US') ?? '—'}
                          </span>
                        </div>
                        <div className="rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2">
                          <span className="text-[10px] text-zinc-400 block">البوست</span>
                          <span className="font-bold text-white font-mono-tabular">
                            Tier {guildData.premiumTier} ({guildData.premiumSubscriptionCount})
                          </span>
                        </div>
                        <div className="rounded-lg bg-[#0A0A0A] border border-white/10 px-3 py-2">
                          <span className="text-[10px] text-zinc-400 block">القنوات ({guildData.channelsSummary.total})</span>
                          <span className="font-bold text-white font-mono-tabular">
                            {guildData.channelsSummary.text} نص · {guildData.channelsSummary.voice} صوت
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <h5 className="text-xs font-bold text-white">
                        الرتب وألوانها ({guildData.roles.length})
                      </h5>
                      <div className="flex flex-wrap gap-2 max-h-56 overflow-y-auto p-3 rounded-xl bg-black border border-white/12">
                        {guildData.roles.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => void copyText(`role-${r.id}`, r.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#0A0A0A] px-2.5 py-1.5 text-xs text-zinc-200 hover:border-white/35"
                            title={`اضغط لنسخ معرف الرتبة: ${r.id}`}
                          >
                            <span
                              className="h-2.5 w-2.5 rounded-full border border-white/25 shrink-0"
                              style={{ backgroundColor: r.colorHex === '#000000' ? '#71717a' : r.colorHex }}
                            />
                            <span>{r.name}</span>
                            {copiedKey === `role-${r.id}` && <Check className="h-3 w-3 text-white" />}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 2. Native Discord Poll Builder */}
            {tab === 'poll_builder' && (
              <form onSubmit={handleSendPoll} className="space-y-4">
                <div className="pb-3 border-b border-white/10">
                  <h4 className="font-display text-sm font-bold text-white">
                    منشئ استطلاعات ديسكورد الرسمية (Native Poll)
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    أرسل تصويتاً تفاعلياً رسمياً داخل أي قناة تملك فيها صلاحية الكتابة وإنشاء الاستطلاعات.
                  </p>
                </div>

                {renderGuildAndChannelBar(true)}

                <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                  <div className="md:col-span-6">
                    <label htmlFor="poll-q" className="block text-xs text-zinc-300 mb-1">سؤال التصويت</label>
                    <input
                      id="poll-q"
                      type="text"
                      value={pollQuestion}
                      onChange={(e) => setPollQuestion(e.target.value)}
                      placeholder="مثال: ما أفضل فعالية قادمة للسيرفر؟"
                      className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>
                  <div className="md:col-span-3">
                    <label htmlFor="poll-dur" className="block text-xs text-zinc-300 mb-1">مدة التصويت</label>
                    <select
                      id="poll-dur"
                      value={pollHours}
                      onChange={(e) => setPollHours(Number(e.target.value))}
                      className="w-full rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                    >
                      <option value={1}>ساعة واحدة</option>
                      <option value={8}>8 ساعات</option>
                      <option value={24}>24 ساعة</option>
                      <option value={72}>3 أيام</option>
                      <option value={168}>أسبوع (7 أيام)</option>
                    </select>
                  </div>
                  <div className="md:col-span-3 flex items-end pb-2">
                    <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pollMulti}
                        onChange={(e) => setPollMulti(e.target.checked)}
                        className="accent-white h-4 w-4"
                      />
                      <span>سماح باختيار أكثر من إجابة</span>
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-300">خيارات التصويت ({pollAnswers.length}/10)</span>
                    <button
                      type="button"
                      disabled={pollAnswers.length >= 10}
                      onClick={() => setPollAnswers((p) => [...p, { emoji: '✨', text: '' }])}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/8 px-2.5 py-1 text-xs text-white hover:bg-white/15 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      إضافة خيار
                    </button>
                  </div>
                  {pollAnswers.map((ans, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={ans.emoji}
                        onChange={(e) =>
                          setPollAnswers((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, emoji: e.target.value } : item))
                          )
                        }
                        aria-label={`إيموجي الخيار ${idx + 1}`}
                        className="w-14 rounded-lg bg-black border border-white/15 px-2 py-2 text-center text-xs text-white"
                      />
                      <input
                        type="text"
                        value={ans.text}
                        onChange={(e) =>
                          setPollAnswers((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, text: e.target.value } : item))
                          )
                        }
                        placeholder={`الخيار ${idx + 1}`}
                        className="flex-1 rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                      />
                      {pollAnswers.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setPollAnswers((prev) => prev.filter((_, i) => i !== idx))}
                          className="rounded-lg border border-red-500/25 bg-red-500/10 p-2 text-red-300"
                          aria-label="حذف الخيار"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {pollErr && <p role="alert" className="text-xs text-red-400">{pollErr}</p>}
                {pollMsg && <p className="text-xs text-white font-semibold">{pollMsg}</p>}

                <button
                  type="submit"
                  disabled={pollBusy}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  {pollBusy ? 'جاري النشر...' : 'نشر الاستطلاع الآن'}
                </button>
              </form>
            )}

            {/* 3. Channel Recent & Pinned Messages Exporter */}
            {tab === 'channel_messages' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                  <div>
                    <h4 className="font-display text-sm font-bold text-white">
                      مستعرض ومصدّر رسائل القناة والمثبتات (آخر 50 رسالة)
                    </h4>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      اقرأ آخر الرسائل أو الرسائل المثبتة (Pins) لأي قناة وصدّرها بصيغة TXT أو JSON.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setMsgMode('recent')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        msgMode === 'recent' ? 'bg-white text-black' : 'bg-black border border-white/15 text-zinc-300'
                      }`}
                    >
                      الأحدث
                    </button>
                    <button
                      type="button"
                      onClick={() => setMsgMode('pins')}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        msgMode === 'pins' ? 'bg-white text-black' : 'bg-black border border-white/15 text-zinc-300'
                      }`}
                    >
                      المثبتة (Pins)
                    </button>
                    <button
                      type="button"
                      disabled={msgBusy || !channelId.trim()}
                      onClick={() => void handleLoadChannelMessages()}
                      className="rounded-lg bg-white px-4 py-1.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                    >
                      {msgBusy ? 'جاري الجلب...' : 'جلب الرسائل'}
                    </button>
                  </div>
                </div>

                {renderGuildAndChannelBar(true)}
                {msgErr && <p role="alert" className="text-xs text-red-400">{msgErr}</p>}

                {messages.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-zinc-300">تم جلب {messages.length} رسالة</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => handleExportMessages('txt')}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                        >
                          <Download className="h-3.5 w-3.5" />
                          تصدير .txt
                        </button>
                        <button
                          type="button"
                          onClick={() => handleExportMessages('json')}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15"
                        >
                          <Download className="h-3.5 w-3.5" />
                          تصدير .json
                        </button>
                      </div>
                    </div>

                    <div className="rounded-xl bg-black border border-white/12 divide-y divide-white/10 max-h-96 overflow-y-auto">
                      {messages.map((m) => (
                        <div key={m.id} className="p-3.5 space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-400">
                            <span className="font-bold text-white" dir="ltr">@{m.authorUsername}</span>
                            <span className="font-mono-tabular">
                              {new Date(m.timestamp).toLocaleString('ar-EG')}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-200 whitespace-pre-wrap break-words">
                            {m.content || `[محتوى غير نصي: ${m.attachmentsCount} مرفق · ${m.embedsCount} إيمبد]`}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 4. Guild Active Threads & Creator */}
            {tab === 'threads' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                  <div>
                    <h4 className="font-display text-sm font-bold text-white">
                      مستعرض الثريدات النشطة ومنشئ ثريد جديد
                    </h4>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      اعرض كل الثريدات المفتوحة بالسيرفر مع عدد الأعضاء والرسائل، وأنشئ ثريداً عاماً جديداً بضغطة.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={threadsBusy || !activeGuildId}
                    onClick={() => void handleLoadThreads()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${threadsBusy ? 'animate-spin' : ''}`} />
                    عرض الثريدات النشطة
                  </button>
                </div>

                {renderGuildAndChannelBar(true)}

                <form onSubmit={handleCreateThread} className="flex flex-wrap items-end gap-3 rounded-xl bg-black border border-white/12 p-4">
                  <div className="flex-1 min-w-[200px]">
                    <label htmlFor="new-thread-name" className="block text-[11px] text-zinc-400 mb-1">اسم الثريد الجديد</label>
                    <input
                      id="new-thread-name"
                      type="text"
                      value={newThreadName}
                      onChange={(e) => setNewThreadName(e.target.value)}
                      placeholder="مثال: نقاش التحديث الجديد"
                      className="w-full rounded-lg bg-[#0A0A0A] border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="thread-archive" className="block text-[11px] text-zinc-400 mb-1">الأرشفة التلقائية</label>
                    <select
                      id="thread-archive"
                      value={newThreadArchive}
                      onChange={(e) => setNewThreadArchive(Number(e.target.value))}
                      className="rounded-lg bg-[#0A0A0A] border border-white/15 px-3 py-2 text-xs text-white"
                    >
                      <option value={60}>ساعة</option>
                      <option value={1440}>24 ساعة</option>
                      <option value={4320}>3 أيام</option>
                      <option value={10080}>أسبوع</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={threadsBusy || !channelId.trim() || !newThreadName.trim()}
                    className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                  >
                    إنشاء الثريد الآن
                  </button>
                </form>

                {threadsErr && <p role="alert" className="text-xs text-red-400">{threadsErr}</p>}
                {threadToast && <p className="text-xs text-white font-semibold">{threadToast}</p>}

                {threads.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-80 overflow-y-auto">
                    {threads.map((t) => (
                      <div key={t.id} className="rounded-xl bg-black border border-white/12 p-3.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">{t.name}</p>
                          <p className="text-[11px] text-zinc-400 font-mono-tabular">
                            {t.messageCount} رسالة · {t.memberCount} عضو {t.locked ? '· مغلق' : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void copyText(`th-${t.id}`, t.id)}
                          className="rounded-lg border border-white/15 bg-[#0A0A0A] px-2.5 py-1.5 text-[11px] text-zinc-300 hover:text-white shrink-0"
                        >
                          {copiedKey === `th-${t.id}` ? 'نُسخ ID' : 'نسخ ID'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 5. Webhook Inspector & Live Name Editor */}
            {tab === 'webhook_editor' && (
              <div className="space-y-4">
                <div className="pb-3 border-b border-white/10">
                  <h4 className="font-display text-sm font-bold text-white">
                    فاحص ومعدّل الويبهوك المباشر (Webhook Inspector & Editor)
                  </h4>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    تأكد من أن رابط Webhook ما زال يعمل واعرف اسم السيرفر والقناة المرتبطة به وعدّل اسمه مباشرة.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <input
                    type="url"
                    dir="ltr"
                    value={whUrl}
                    onChange={(e) => setWhUrl(e.target.value)}
                    placeholder="https://discord.com/api/webhooks/..."
                    className="flex-1 min-w-[240px] rounded-lg bg-black border border-white/15 px-3.5 py-2.5 text-xs font-mono text-white text-left focus:border-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={whBusy || !whUrl.trim()}
                    onClick={() => void handleInspectWebhook()}
                    className="rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                  >
                    {whBusy ? 'جاري الفحص...' : 'فحص الويبهوك'}
                  </button>
                </div>

                {whErr && <p role="alert" className="text-xs text-red-400">{whErr}</p>}
                {whToast && <p className="text-xs text-white font-semibold">{whToast}</p>}

                {whInfo && (
                  <form onSubmit={handleUpdateWebhookName} className="rounded-xl bg-black border border-white/15 p-5 space-y-4">
                    <div className="flex items-center gap-3">
                      <img
                        src={whInfo.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                        alt={whInfo.name}
                        referrerPolicy="no-referrer"
                        className="h-12 w-12 rounded-full object-cover border border-white/25"
                      />
                      <div>
                        <p className="text-sm font-bold text-white">{whInfo.name}</p>
                        <p className="text-[11px] text-zinc-400 font-mono" dir="ltr">
                          ID: {whInfo.id} · Channel: {whInfo.channelId || '—'} · Guild: {whInfo.guildId || '—'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2.5 pt-3 border-t border-white/10">
                      <input
                        type="text"
                        value={whNewName}
                        onChange={(e) => setWhNewName(e.target.value)}
                        placeholder="الاسم الجديد للويبهوك"
                        className="flex-1 rounded-lg bg-[#0A0A0A] border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={whBusy || !whNewName.trim()}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        حفظ الاسم الجديد
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* 6. Guild Scheduled Events */}
            {tab === 'events' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                  <div>
                    <h4 className="font-display text-sm font-bold text-white">
                      جدول فعاليات السيرفر المجدولة (Scheduled Events)
                    </h4>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      عرض مواعيد الفعاليات القادمة والحية، عدد المهتمين، والمكان أو القناة.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={eventsBusy || !activeGuildId}
                    onClick={() => void handleLoadEvents()}
                    className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                  >
                    {eventsBusy ? 'جاري الجلب...' : 'جلب الفعاليات'}
                  </button>
                </div>

                {renderGuildAndChannelBar(false)}
                {eventsErr && <p role="alert" className="text-xs text-red-400">{eventsErr}</p>}

                {events.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-6">
                    اضغط «جلب الفعاليات» لعرض جدول الأحداث المجدولة في هذا السيرفر.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {events.map((ev) => (
                      <div key={ev.id} className="rounded-xl bg-black border border-white/12 overflow-hidden">
                        {ev.imageUrl && (
                          <img src={ev.imageUrl} alt={ev.name} referrerPolicy="no-referrer" className="h-28 w-full object-cover border-b border-white/10" />
                        )}
                        <div className="p-4 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <h5 className="text-xs font-bold text-white truncate">{ev.name}</h5>
                            <span className="text-[11px] font-mono-tabular text-zinc-300 shrink-0">
                              {ev.userCount ?? 0} مهتم
                            </span>
                          </div>
                          {ev.description && (
                            <p className="text-xs text-zinc-400 line-clamp-2">{ev.description}</p>
                          )}
                          <p className="text-[11px] text-zinc-300 font-mono-tabular">
                            البدء: {new Date(ev.scheduledStartTime).toLocaleString('ar-EG')}
                          </p>
                          {ev.location && (
                            <p className="text-[11px] text-zinc-400">الموقع: {ev.location}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 7. Guild Soundboard Browser */}
            {tab === 'soundboard' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                  <div>
                    <h4 className="font-display text-sm font-bold text-white">
                      مكتبة أصوات السيرفر (Discord Soundboard Explorer)
                    </h4>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      استمع إلى كل أصوات Soundboard في السيرفر واحصل على رابطها المباشر للتنزيل.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={soundsBusy || !activeGuildId}
                    onClick={() => void handleLoadSounds()}
                    className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                  >
                    {soundsBusy ? 'جاري الجلب...' : 'جلب مكتبة الأصوات'}
                  </button>
                </div>

                {renderGuildAndChannelBar(false)}
                {soundsErr && <p role="alert" className="text-xs text-red-400">{soundsErr}</p>}

                {sounds.length === 0 ? (
                  <p className="text-xs text-zinc-400 text-center py-6">
                    اضغط «جلب مكتبة الأصوات» لاستعراض أصوات السيرفر وتشغيلها.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-96 overflow-y-auto">
                    {sounds.map((s) => (
                      <div key={s.soundId} className="rounded-xl bg-black border border-white/12 p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-white truncate">
                            {s.emojiName ? `${s.emojiName} ` : ''}{s.name}
                          </span>
                          <a
                            href={s.audioUrl}
                            target="_blank"
                            rel="noreferrer"
                            download={`${s.name}.ogg`}
                            className="inline-flex items-center gap-1 rounded border border-white/15 px-2 py-1 text-[10px] text-zinc-200 hover:bg-white hover:text-black shrink-0"
                          >
                            <Download className="h-3 w-3" />
                            تنزيل
                          </a>
                        </div>
                        <audio controls preload="none" src={s.audioUrl} className="w-full h-8" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </motion.section>
        </AnimatePresence>
      )}
    </div>
  );
};
