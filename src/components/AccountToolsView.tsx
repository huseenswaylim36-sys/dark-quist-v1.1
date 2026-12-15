import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BellOff,
  BellRing,
  Check,
  Clock,
  Copy,
  Download,
  Eraser,
  Headphones,
  KeyRound,
  Link2,
  LogOut,
  MessageSquare,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Server,
  Shield,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { formatDmTranscriptText } from '../lib/discordTools';
import { ChannelSchedulerPanel } from './tools/ChannelSchedulerPanel';
import { DiscordPowerSuite } from './tools/DiscordPowerSuite';
import { EmbedAndTimestampStudio } from './tools/EmbedAndTimestampStudio';
import { InviteAndAssetsLab } from './tools/InviteAndAssetsLab';
import { ServerLiveToolsPanel } from './tools/ServerLiveToolsPanel';
import { UtilityCalculatorsPanel } from './tools/UtilityCalculatorsPanel';
import type {
  AccountGuildInspectorEntry,
  AccountInspectorDetails,
  AppEngineState,
  DiscordConnectionItem,
  DiscordDmChannelSummary,
  DiscordDmSelfMessage,
  ManagedAccountSummary,
  PresenceConfig,
  ScheduledMessageTask,
  StatusRotatorConfig,
  StatusRotatorItem,
  WebhookAlertConfig,
} from '../lib/types';

interface AccountToolsViewProps {
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  statusRotator?: StatusRotatorConfig;
  alertConfig?: WebhookAlertConfig;
  scheduledMessages?: ScheduledMessageTask[];
  presence?: PresenceConfig;
  authorizedFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onSelectAccount: (accountId: string) => Promise<void>;
  onJoinVoiceChannel: (
    accountId: string,
    guildId: string,
    guildName: string,
    channelId: string,
    channelName: string
  ) => Promise<void>;
  onStateUpdate: (state: AppEngineState) => void;
  onGoConnect: () => void;
}

type ToolsSection =
  | 'power'
  | 'server_live'
  | 'calculators'
  | 'inspector'
  | 'explorer'
  | 'scheduler'
  | 'embed'
  | 'invites'
  | 'automation'
  | 'cleaner';

const HYPESQUAD_HOUSES: Array<{ id: 1 | 2 | 3 | 0; label: string; subtitle: string; badgeUrl?: string }> = [
  {
    id: 1,
    label: 'Bravery',
    subtitle: 'منزل الشجاعة',
    badgeUrl: 'https://cdn.discordapp.com/badge-icons/8a88d63823d8a71cd5e390baa45efa02.png',
  },
  {
    id: 2,
    label: 'Brilliance',
    subtitle: 'منزل التألق',
    badgeUrl: 'https://cdn.discordapp.com/badge-icons/011940fd013da3f7fb926e4a1cd2e618.png',
  },
  {
    id: 3,
    label: 'Balance',
    subtitle: 'منزل التوازن',
    badgeUrl: 'https://cdn.discordapp.com/badge-icons/3aa41de486fa12454c3761e8e223442e.png',
  },
  {
    id: 0,
    label: 'إزالة المنزل',
    subtitle: 'بدون شارة HypeSquad',
  },
];

const NITRO_LABELS: Record<number, string> = {
  0: 'بدون نيترو',
  1: 'Nitro Classic',
  2: 'Nitro Boost',
  3: 'Nitro Basic',
};

const RELATION_TYPE_LABEL: Record<number, { label: string; tone: string }> = {
  1: { label: 'صديق', tone: 'text-white border-white/25 bg-white/10' },
  2: { label: 'محظور', tone: 'text-red-400 border-red-500/30 bg-red-500/10' },
  3: { label: 'طلب وارد', tone: 'text-amber-300 border-amber-500/30 bg-amber-500/10' },
  4: { label: 'طلب مرسل', tone: 'text-sky-300 border-sky-500/30 bg-sky-500/10' },
};

export const AccountToolsView: React.FC<AccountToolsViewProps> = ({
  accounts,
  selectedAccount,
  statusRotator,
  alertConfig,
  scheduledMessages = [],
  presence,
  authorizedFetch,
  onSelectAccount,
  onJoinVoiceChannel,
  onStateUpdate,
  onGoConnect,
}) => {
  const [section, setSection] = useState<ToolsSection>('power');

  // Inspector state
  const [inspector, setInspector] = useState<AccountInspectorDetails | null>(null);
  const [connections, setConnections] = useState<DiscordConnectionItem[]>([]);
  const [inspectorLoading, setInspectorLoading] = useState(false);
  const [inspectorError, setInspectorError] = useState<string | null>(null);
  const [hypeBusy, setHypeBusy] = useState(false);
  const [hypeToast, setHypeToast] = useState<string | null>(null);

  // Guild & Relationship Explorer state
  const [explorerMode, setExplorerMode] = useState<'guilds' | 'relationships'>('guilds');
  const [explorerQuery, setExplorerQuery] = useState('');
  const [relFilter, setRelFilter] = useState<0 | 1 | 2 | 3 | 4>(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmLeaveGuildId, setConfirmLeaveGuildId] = useState<string | null>(null);
  const [guildActionBusyId, setGuildActionBusyId] = useState<string | null>(null);
  const [relActionBusyId, setRelActionBusyId] = useState<string | null>(null);
  const [mutedGuildIds, setMutedGuildIds] = useState<Record<string, boolean>>({});
  const [explorerFeedback, setExplorerFeedback] = useState<string | null>(null);

  // Status Rotator draft
  const [rotatorDraft, setRotatorDraft] = useState<StatusRotatorConfig>(() => ({
    enabled: statusRotator?.enabled ?? false,
    intervalSeconds: statusRotator?.intervalSeconds ?? 60,
    currentIndex: statusRotator?.currentIndex ?? 0,
    lastRotatedAt: statusRotator?.lastRotatedAt ?? null,
    items: statusRotator?.items?.length
      ? statusRotator.items
      : [
          { id: 'rot-1', emoji: '🔥', text: 'متصل 24/7 على ديميت' },
          { id: 'rot-2', emoji: '⚡', text: 'إنجاز مهام ديسكورد تلقائياً' },
        ],
  }));
  const [rotatorDirty, setRotatorDirty] = useState(false);
  const [rotatorSaving, setRotatorSaving] = useState(false);
  const [rotatorMsg, setRotatorMsg] = useState<string | null>(null);
  const [rotatorErr, setRotatorErr] = useState<string | null>(null);

  // Webhook Alerts draft
  const [alertsDraft, setAlertsDraft] = useState<WebhookAlertConfig>(() => ({
    webhookUrl: alertConfig?.webhookUrl ?? '',
    notifyOnQuestComplete: alertConfig?.notifyOnQuestComplete ?? true,
    notifyOnNewQuest: alertConfig?.notifyOnNewQuest ?? false,
    notifyOnVoiceDrop: alertConfig?.notifyOnVoiceDrop ?? true,
    notifyOnReconnect: alertConfig?.notifyOnReconnect ?? false,
  }));
  const [alertsDirty, setAlertsDirty] = useState(false);
  const [alertsSaving, setAlertsSaving] = useState(false);
  const [alertsTesting, setAlertsTesting] = useState(false);
  const [alertsMsg, setAlertsMsg] = useState<string | null>(null);
  const [alertsErr, setAlertsErr] = useState<string | null>(null);

  // DM Cleaner state
  const [dms, setDms] = useState<DiscordDmChannelSummary[]>([]);
  const [dmsLoading, setDmsLoading] = useState(false);
  const [dmsError, setDmsError] = useState<string | null>(null);
  const [dmSearch, setDmSearch] = useState('');
  const [selectedDm, setSelectedDm] = useState<DiscordDmChannelSummary | null>(null);
  const [dmMessages, setDmMessages] = useState<DiscordDmSelfMessage[]>([]);
  const [dmMessagesLoading, setDmMessagesLoading] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState<Set<string>>(new Set());
  const [deletingProgress, setDeletingProgress] = useState<{ done: number; total: number } | null>(null);
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [cleanerFeedback, setCleanerFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!rotatorDirty && statusRotator) {
      setRotatorDraft({
        enabled: statusRotator.enabled,
        intervalSeconds: statusRotator.intervalSeconds,
        currentIndex: statusRotator.currentIndex,
        lastRotatedAt: statusRotator.lastRotatedAt ?? null,
        items: statusRotator.items.length > 0 ? statusRotator.items : [{ id: 'rot-1', emoji: '🔥', text: 'متصل 24/7' }],
      });
    }
  }, [statusRotator, rotatorDirty]);

  useEffect(() => {
    if (!alertsDirty && alertConfig) {
      setAlertsDraft({
        webhookUrl: alertConfig.webhookUrl ?? '',
        notifyOnQuestComplete: alertConfig.notifyOnQuestComplete,
        notifyOnNewQuest: alertConfig.notifyOnNewQuest,
        notifyOnVoiceDrop: alertConfig.notifyOnVoiceDrop,
        notifyOnReconnect: alertConfig.notifyOnReconnect,
      });
    }
  }, [alertConfig, alertsDirty]);

  const selectedAccountId = selectedAccount?.id ?? null;

  const loadInspector = useCallback(async () => {
    if (!selectedAccountId) {
      setInspector(null);
      setConnections([]);
      return;
    }
    setInspectorLoading(true);
    setInspectorError(null);
    try {
      const [insRes, connRes] = await Promise.all([
        authorizedFetch(`/api/account/inspector?accountId=${encodeURIComponent(selectedAccountId)}`),
        authorizedFetch(`/api/tools/account-connections?accountId=${encodeURIComponent(selectedAccountId)}`).catch(() => null),
      ]);
      const data = (await insRes.json()) as { details?: AccountInspectorDetails; error?: string };
      if (!insRes.ok || !data.details) {
        throw new Error(data.error ?? 'تعذر فحص تفاصيل الحساب.');
      }
      setInspector(data.details);
      if (connRes && connRes.ok) {
        const cd = (await connRes.json()) as { connections?: DiscordConnectionItem[] };
        setConnections(cd.connections ?? []);
      } else {
        setConnections([]);
      }
    } catch (err) {
      setInspectorError(err instanceof Error ? err.message : 'تعذر فحص تفاصيل الحساب.');
    } finally {
      setInspectorLoading(false);
    }
  }, [authorizedFetch, selectedAccountId]);

  const prevAccountIdRef = React.useRef<string | null>(selectedAccountId);

  useEffect(() => {
    if (selectedAccountId) {
      void loadInspector();
    } else {
      setInspector(null);
    }
  }, [selectedAccountId, loadInspector]);

  useEffect(() => {
    if (prevAccountIdRef.current !== selectedAccountId) {
      prevAccountIdRef.current = selectedAccountId;
      setDms([]);
      setSelectedDm(null);
      setDmMessages([]);
      setSelectedMsgIds(new Set());
    }
  }, [selectedAccountId]);

  const handleCopyId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
    } catch {
      // Ignore clipboard permission failure
    }
  };

  const handleSetHypeSquad = async (houseId: 0 | 1 | 2 | 3) => {
    if (!selectedAccount) return;
    setHypeBusy(true);
    setHypeToast(null);
    setInspectorError(null);
    try {
      const res = await authorizedFetch('/api/account/hypesquad', {
        method: 'POST',
        body: JSON.stringify({ accountId: selectedAccount.id, houseId }),
      });
      const data = (await res.json()) as { state?: AppEngineState; houseId?: 0 | 1 | 2 | 3; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر تحديث منزل HypeSquad.');
      }
      if (data.state) onStateUpdate(data.state);
      const confirmed = data.houseId ?? houseId;
      setInspector((prev) => (prev ? { ...prev, hypeSquadHouse: confirmed } : prev));
      setHypeToast(
        confirmed === 0
          ? 'تمت إزالة شارة HypeSquad من الحساب والتحقق منها.'
          : 'تم تحديث منزل HypeSquad وحفظ الشارة في حسابك وتأكيدها من ديسكورد.'
      );
      void loadInspector();
    } catch (err) {
      setInspectorError(err instanceof Error ? err.message : 'تعذر تحديث HypeSquad.');
    } finally {
      setHypeBusy(false);
    }
  };

  const handleToggleGuildMute = async (guild: AccountGuildInspectorEntry) => {
    if (!selectedAccount) return;
    const nextMuted = !mutedGuildIds[guild.id];
    setGuildActionBusyId(guild.id);
    setExplorerFeedback(null);
    try {
      const res = await authorizedFetch('/api/tools/guild-settings', {
        method: 'POST',
        body: JSON.stringify({
          accountId: selectedAccount.id,
          guildId: guild.id,
          muted: nextMuted,
          suppressEveryone: nextMuted,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر تعديل إشعارات السيرفر.');
      setMutedGuildIds((prev) => ({ ...prev, [guild.id]: nextMuted }));
      setExplorerFeedback(
        nextMuted
          ? `تم كتم إشعارات ومنشن @everyone لسيرفر «${guild.name}».`
          : `تم إعادة تفعيل إشعارات سيرفر «${guild.name}».`
      );
    } catch (err) {
      setExplorerFeedback(err instanceof Error ? err.message : 'تعذر تحديث الإشعارات.');
    } finally {
      setGuildActionBusyId(null);
    }
  };

  const handleRelationshipAction = async (userId: string, username: string, action: 'accept' | 'remove') => {
    if (!selectedAccount) return;
    setRelActionBusyId(userId);
    setExplorerFeedback(null);
    try {
      const res = await authorizedFetch('/api/tools/relationships/action', {
        method: 'POST',
        body: JSON.stringify({ accountId: selectedAccount.id, userId, action }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) throw new Error(data.error ?? 'تعذر تنفيذ الإجراء.');
      setExplorerFeedback(
        action === 'accept'
          ? `تم قبول طلب الصداقة مع @${username}.`
          : `تمت إزالة العلاقة / فك الحظر عن @${username}.`
      );
      void loadInspector();
    } catch (err) {
      setExplorerFeedback(err instanceof Error ? err.message : 'تعذر تحديث العلاقة.');
    } finally {
      setRelActionBusyId(null);
    }
  };

  const handleQuickAfkGuild = async (guild: AccountGuildInspectorEntry) => {
    if (!selectedAccount || !guild.firstVoiceChannelId) return;
    setGuildActionBusyId(guild.id);
    setExplorerFeedback(null);
    try {
      await onJoinVoiceChannel(
        selectedAccount.id,
        guild.id,
        guild.name,
        guild.firstVoiceChannelId,
        guild.firstVoiceChannelName || 'روم صوتي'
      );
      setExplorerFeedback(
        `تم تثبيت الحساب في «${guild.firstVoiceChannelName || 'الروم الصوتي'}» داخل سيرفر «${guild.name}» 24/7.`
      );
    } catch (err) {
      setExplorerFeedback(err instanceof Error ? err.message : 'تعذر دخول السيرفر الصوتي.');
    } finally {
      setGuildActionBusyId(null);
    }
  };

  const handleLeaveGuild = async (guildId: string) => {
    if (!selectedAccount) return;
    setGuildActionBusyId(guildId);
    setExplorerFeedback(null);
    try {
      const res = await authorizedFetch('/api/account/guilds/leave', {
        method: 'POST',
        body: JSON.stringify({ accountId: selectedAccount.id, guildId }),
      });
      const data = (await res.json()) as { state?: AppEngineState; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر مغادرة السيرفر.');
      }
      if (data.state) onStateUpdate(data.state);
      setInspector((prev) =>
        prev
          ? {
              ...prev,
              guildsCount: Math.max(0, prev.guildsCount - 1),
              guilds: prev.guilds.filter((g) => g.id !== guildId),
            }
          : prev
      );
      setConfirmLeaveGuildId(null);
      setExplorerFeedback('تمت مغادرة السيرفر بنجاح.');
    } catch (err) {
      setExplorerFeedback(err instanceof Error ? err.message : 'تعذر مغادرة السيرفر.');
    } finally {
      setGuildActionBusyId(null);
    }
  };

  const handleSaveRotator = async () => {
    setRotatorSaving(true);
    setRotatorMsg(null);
    setRotatorErr(null);
    try {
      const res = await authorizedFetch('/api/rotator/update', {
        method: 'POST',
        body: JSON.stringify(rotatorDraft),
      });
      const data = (await res.json()) as { state?: AppEngineState; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر حفظ تدوير الحالات.');
      }
      if (data.state) onStateUpdate(data.state);
      setRotatorDirty(false);
      setRotatorMsg(
        rotatorDraft.enabled
          ? 'تم تفعيل وحفظ تدوير الحالات التلقائي 24/7.'
          : 'تم حفظ إعدادات التدوير (متوقف حالياً).'
      );
    } catch (err) {
      setRotatorErr(err instanceof Error ? err.message : 'تعذر حفظ إعدادات التدوير.');
    } finally {
      setRotatorSaving(false);
    }
  };

  const handleSaveAlerts = async () => {
    setAlertsSaving(true);
    setAlertsMsg(null);
    setAlertsErr(null);
    try {
      const res = await authorizedFetch('/api/alerts/update', {
        method: 'POST',
        body: JSON.stringify(alertsDraft),
      });
      const data = (await res.json()) as { state?: AppEngineState; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر حفظ تنبيهات Webhook.');
      }
      if (data.state) onStateUpdate(data.state);
      setAlertsDirty(false);
      setAlertsMsg('تم حفظ إعدادات تنبيهات Webhook بنجاح.');
    } catch (err) {
      setAlertsErr(err instanceof Error ? err.message : 'تعذر حفظ التنبيهات.');
    } finally {
      setAlertsSaving(false);
    }
  };

  const handleTestAlerts = async () => {
    setAlertsTesting(true);
    setAlertsMsg(null);
    setAlertsErr(null);
    try {
      if (alertsDirty) {
        const saveRes = await authorizedFetch('/api/alerts/update', {
          method: 'POST',
          body: JSON.stringify(alertsDraft),
        });
        const saveData = (await saveRes.json()) as { state?: AppEngineState; error?: string };
        if (!saveRes.ok) {
          throw new Error(saveData.error ?? 'تعذر حفظ رابط Webhook قبل الاختبار.');
        }
        if (saveData.state) onStateUpdate(saveData.state);
        setAlertsDirty(false);
      }

      const res = await authorizedFetch('/api/alerts/test', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر إرسال التنبيه التجريبي.');
      }
      setAlertsMsg('تم إرسال رسالة الاختبار إلى قناة ديسكورد بنجاح!');
    } catch (err) {
      setAlertsErr(err instanceof Error ? err.message : 'فشل إرسال التنبيه التجريبي.');
    } finally {
      setAlertsTesting(false);
    }
  };

  const handleLoadDms = async () => {
    if (!selectedAccount) return;
    setDmsLoading(true);
    setDmsError(null);
    setCleanerFeedback(null);
    try {
      const res = await authorizedFetch(
        `/api/account/dms?accountId=${encodeURIComponent(selectedAccount.id)}`
      );
      const data = (await res.json()) as { dms?: DiscordDmChannelSummary[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر تحميل محادثات الخاص.');
      }
      setDms(data.dms ?? []);
    } catch (err) {
      setDmsError(err instanceof Error ? err.message : 'تعذر تحميل محادثات الخاص.');
    } finally {
      setDmsLoading(false);
    }
  };

  const handleSelectDm = async (dm: DiscordDmChannelSummary) => {
    if (!selectedAccount) return;
    setSelectedDm(dm);
    setDmMessagesLoading(true);
    setDmsError(null);
    setCleanerFeedback(null);
    setSelectedMsgIds(new Set());
    setConfirmBatchDelete(false);
    try {
      const res = await authorizedFetch(
        `/api/account/dms/${encodeURIComponent(dm.id)}/messages?accountId=${encodeURIComponent(selectedAccount.id)}`
      );
      const data = (await res.json()) as { messages?: DiscordDmSelfMessage[]; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر قراءة رسائلك في هذه المحادثة.');
      }
      setDmMessages(data.messages ?? []);
    } catch (err) {
      setDmsError(err instanceof Error ? err.message : 'تعذر قراءة الرسائل.');
    } finally {
      setDmMessagesLoading(false);
    }
  };

  const handleDeleteSingleMessage = async (msg: DiscordDmSelfMessage) => {
    if (!selectedAccount) return;
    setDmsError(null);
    try {
      const res = await authorizedFetch(
        `/api/account/dms/${encodeURIComponent(msg.channelId)}/messages/${encodeURIComponent(msg.id)}?accountId=${encodeURIComponent(selectedAccount.id)}`,
        { method: 'DELETE' }
      );
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر حذف الرسالة.');
      }
      setDmMessages((prev) => prev.filter((m) => m.id !== msg.id));
      setSelectedMsgIds((prev) => {
        const next = new Set(prev);
        next.delete(msg.id);
        return next;
      });
    } catch (err) {
      setDmsError(err instanceof Error ? err.message : 'تعذر حذف الرسالة.');
    }
  };

  const handleBatchDeleteMessages = async () => {
    if (!selectedAccount || !selectedDm || selectedMsgIds.size === 0) return;
    const ids = Array.from(selectedMsgIds);
    setDeletingProgress({ done: 0, total: ids.length });
    setConfirmBatchDelete(false);
    setDmsError(null);
    setCleanerFeedback(null);

    let deletedCount = 0;
    for (let i = 0; i < ids.length; i += 1) {
      const msgId = ids[i];
      try {
        const res = await authorizedFetch(
          `/api/account/dms/${encodeURIComponent(selectedDm.id)}/messages/${encodeURIComponent(msgId)}?accountId=${encodeURIComponent(selectedAccount.id)}`,
          { method: 'DELETE' }
        );
        if (res.ok) {
          deletedCount += 1;
          setDmMessages((prev) => prev.filter((m) => m.id !== msgId));
          setSelectedMsgIds((prev) => {
            const next = new Set(prev);
            next.delete(msgId);
            return next;
          });
        }
      } catch {
        // Continue deleting remaining messages
      }
      setDeletingProgress({ done: i + 1, total: ids.length });
      if (i < ids.length - 1) {
        await new Promise((r) => setTimeout(r, 380));
      }
    }

    setDeletingProgress(null);
    setCleanerFeedback(`تم حذف ${deletedCount} من أصل ${ids.length} رسالة محددة بنجاح.`);
  };

  const filteredGuilds = useMemo(() => {
    const q = explorerQuery.trim().toLowerCase();
    const list = inspector?.guilds ?? [];
    if (!q) return list;
    return list.filter((g) => g.name.toLowerCase().includes(q) || g.id.includes(q));
  }, [inspector?.guilds, explorerQuery]);

  const filteredRelationships = useMemo(() => {
    const q = explorerQuery.trim().toLowerCase();
    const list = inspector?.relationships.list ?? [];
    return list.filter((r) => {
      if (relFilter !== 0 && r.type !== relFilter) return false;
      if (!q) return true;
      return (
        r.globalName.toLowerCase().includes(q) ||
        r.username.toLowerCase().includes(q) ||
        r.id.includes(q)
      );
    });
  }, [inspector?.relationships.list, relFilter, explorerQuery]);

  const filteredDms = useMemo(() => {
    const q = dmSearch.trim().toLowerCase();
    if (!q) return dms;
    return dms.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.recipientUsername ?? '').toLowerCase().includes(q) ||
        d.id.includes(q)
    );
  }, [dms, dmSearch]);

  const addRotatorItem = () => {
    if (rotatorDraft.items.length >= 8) return;
    setRotatorDirty(true);
    setRotatorDraft((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        { id: `rot-${Date.now()}`, emoji: '✨', text: 'نشط الآن 24/7' },
      ],
    }));
  };

  const updateRotatorItem = (id: string, patch: Partial<StatusRotatorItem>) => {
    setRotatorDirty(true);
    setRotatorDraft((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    }));
  };

  const removeRotatorItem = (id: string) => {
    setRotatorDirty(true);
    setRotatorDraft((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== id),
    }));
  };

  const sectionTabs: Array<{ id: ToolsSection; label: string; icon: React.ReactNode }> = [
    {
      id: 'power',
      label: 'أدوات ديسكورد المتقدمة (+10)',
      icon: <Zap className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'server_live',
      label: 'أدوات السيرفر الحية (7)',
      icon: <Server className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'calculators',
      label: 'الصلاحيات والروابط و QR (5)',
      icon: <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'inspector',
      label: 'فحص الحساب و Nitro',
      icon: <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'explorer',
      label: 'السيرفرات والأصدقاء',
      icon: <Users className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'scheduler',
      label: 'المجدول التلقائي 24/7',
      icon: <Clock className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'embed',
      label: 'الإيمبد والتوقيت',
      icon: <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'invites',
      label: 'فاحص الدعوات والـ ZIP',
      icon: <Link2 className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'automation',
      label: 'تدوير الحالة والتنبيهات',
      icon: <Repeat className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'cleaner',
      label: 'منظف رسائل الخاص',
      icon: <Eraser className="h-3.5 w-3.5" aria-hidden="true" />,
    },
  ];

  const handleExportDmTranscript = () => {
    if (!selectedDm || dmMessages.length === 0) return;
    const text = formatDmTranscriptText(selectedDm.name, dmMessages);
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `damnit-dm-${selectedDm.id}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Top Bar: Account Selector + Tools Navigation */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />
              مركز حساب ديسكورد والأدوات الذكية
            </h2>
            <p className="text-xs text-zinc-400">
              فحص الحساب، إدارة السيرفرات، الجدولة التلقائية، استوديو الإيمبد والتوقيت، وتنظيف الخاص.
            </p>
          </div>

          {accounts.length > 0 ? (
            <div className="flex items-center gap-2.5 shrink-0">
              <select
                aria-label="اختيار الحساب النشط للأدوات"
                value={selectedAccount?.id ?? ''}
                onChange={(e) => void onSelectAccount(e.target.value)}
                className="rounded-lg bg-black border border-white/15 px-3 py-2 text-xs text-white focus:border-white focus:outline-none"
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.globalName || acc.username} (@{acc.username})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={inspectorLoading}
                onClick={() => void loadInspector()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-white hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${inspectorLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
                تحديث
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onGoConnect}
              className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 shrink-0"
            >
              ربط حساب ديسكورد الآن
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
          {sectionTabs.map((tab) => {
            const active = section === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`relative inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap overflow-hidden ${
                  active
                    ? 'text-black'
                    : 'bg-black border border-white/12 text-zinc-300 hover:text-white hover:border-white/30'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="toolsSectionTabBg"
                    transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                    className="absolute inset-0 rounded-lg bg-white"
                    aria-hidden="true"
                  />
                )}
                <span className="relative z-10 inline-flex items-center gap-2">
                  {tab.icon}
                  {tab.label}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <AnimatePresence mode="wait">
        <motion.div
          key={section}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        >
          {/* SECTION POWER: 10 Advanced Discord Tools */}
          {section === 'power' && (
            <DiscordPowerSuite
              selectedAccount={selectedAccount}
              authorizedFetch={authorizedFetch}
            />
          )}

          {/* SECTION SERVER LIVE: 7 Live Server & Channel Tools */}
          {section === 'server_live' && (
            <ServerLiveToolsPanel
              selectedAccount={selectedAccount}
              authorizedFetch={authorizedFetch}
            />
          )}

          {/* SECTION CALCULATORS: Overwrites Solver, Deep-Link, QR, Live Markdown, Mutuals */}
          {section === 'calculators' && (
            <UtilityCalculatorsPanel
              selectedAccount={selectedAccount}
              authorizedFetch={authorizedFetch}
            />
          )}

          {/* SECTION A: Account Inspector & HypeSquad */}
          {section === 'inspector' && (
        <div className="space-y-6">
          {!selectedAccount ? (
            <div className="rounded-xl bg-[#0A0A0A] border border-white/12 p-8 text-center space-y-3">
              <p className="text-sm text-zinc-300">اربط حساب ديسكورد واحد على الأقل لعرض تفاصيله وفحصه.</p>
              <button
                type="button"
                onClick={onGoConnect}
                className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200"
              >
                إضافة حساب الآن
              </button>
            </div>
          ) : (
            <>
              {inspectorError && (
                <div role="alert" className="rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300">
                  {inspectorError}
                </div>
              )}

              <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-white/10">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={selectedAccount.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                      alt={selectedAccount.username}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-full object-cover border border-white/25 shrink-0"
                    />
                    <div className="min-w-0">
                      <h3 className="font-display text-base font-bold text-white truncate">
                        {inspector?.globalName || selectedAccount.globalName || selectedAccount.username}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span dir="ltr">@{inspector?.username || selectedAccount.username}</span>
                        <span>·</span>
                        <button
                          type="button"
                          onClick={() => void handleCopyId(selectedAccount.id)}
                          className="inline-flex items-center gap-1 font-mono-tabular text-zinc-300 hover:text-white"
                          dir="ltr"
                        >
                          {selectedAccount.id}
                          {copiedId === selectedAccount.id ? (
                            <Check className="h-3 w-3 text-white" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-xs">
                    <span
                      className={`rounded-md border px-2.5 py-1 font-medium ${
                        inspector?.mfaEnabled
                          ? 'border-white/30 bg-white/10 text-white'
                          : 'border-amber-500/35 bg-amber-500/10 text-amber-300'
                      }`}
                    >
                      {inspector?.mfaEnabled ? '2FA محمي' : '2FA غير مفعّل'}
                    </span>
                    <span className="rounded-md border border-white/15 bg-black px-2.5 py-1 font-medium text-zinc-200">
                      {NITRO_LABELS[inspector?.premiumType ?? 0] ?? 'بدون نيترو'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-lg bg-black border border-white/10 p-4 space-y-1">
                    <span className="text-[11px] text-zinc-400 block">تاريخ إنشاء الحساب</span>
                    <span className="text-sm font-bold text-white font-mono-tabular block" dir="ltr">
                      {inspector?.createdAt
                        ? new Date(inspector.createdAt).toLocaleDateString('en-CA')
                        : inspectorLoading
                          ? '...'
                          : '—'}
                    </span>
                    <span className="text-[11px] text-zinc-400 block">
                      {inspector?.accountAgeDays !== null && inspector?.accountAgeDays !== undefined
                        ? `العمر: ${inspector.accountAgeDays.toLocaleString('en-US')} يوم`
                        : 'بصمة Snowflake'}
                    </span>
                  </div>

                  <div className="rounded-lg bg-black border border-white/10 p-4 space-y-1">
                    <span className="text-[11px] text-zinc-400 block">السيرفرات والملكية</span>
                    <span className="text-sm font-bold text-white font-mono-tabular block">
                      {inspector?.guildsCount ?? selectedAccount.guilds.length} سيرفر
                    </span>
                    <span className="text-[11px] text-zinc-400 block">
                      تملك {inspector?.ownedGuildsCount ?? 0} سيرفر
                    </span>
                  </div>

                  <div className="rounded-lg bg-black border border-white/10 p-4 space-y-1">
                    <span className="text-[11px] text-zinc-400 block">شبكة الأصدقاء</span>
                    <span className="text-sm font-bold text-white font-mono-tabular block">
                      {inspector?.relationships.totalFriends ?? 0} صديق
                    </span>
                    <span className="text-[11px] text-zinc-400 block">
                      {inspector?.relationships.pendingIncoming ?? 0} وارد · {inspector?.relationships.blocked ?? 0} محظور
                    </span>
                  </div>

                  <div className="rounded-lg bg-black border border-white/10 p-4 space-y-1">
                    <span className="text-[11px] text-zinc-400 block">التحقق والبيانات</span>
                    <span className="text-sm font-bold text-white block truncate" dir="ltr">
                      {inspector?.emailMasked || 'بريد غير متاح'}
                    </span>
                    <span className="text-[11px] text-zinc-400 block truncate" dir="ltr">
                      {inspector?.verified ? 'Verified' : 'Unverified'} · {inspector?.phoneMasked || 'بدون هاتف'}
                    </span>
                  </div>
                </div>
              </section>

              {/* HypeSquad Switcher */}
              <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                      <Shield className="h-4 w-4 text-white" aria-hidden="true" />
                      تبديل شارة ومَنزِل HypeSquad مباشرة
                    </h3>
                    <p className="mt-1 text-xs text-zinc-400">
                      غيّر شارة HypeSquad على بروفايل ديسكورد الخاص بك فوراً بضغطة زر دون الحاجة لإعادة الاختبار.
                    </p>
                  </div>
                  {hypeToast && (
                    <span className="text-xs font-medium text-white">{hypeToast}</span>
                  )}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {HYPESQUAD_HOUSES.map((house) => {
                    const isCurrent = inspector?.hypeSquadHouse === house.id;
                    return (
                      <button
                        key={house.id}
                        type="button"
                        disabled={hypeBusy}
                        onClick={() => void handleSetHypeSquad(house.id)}
                        className={`rounded-xl border p-4 text-right transition-colors flex items-center gap-3 ${
                          isCurrent
                            ? 'bg-white text-black border-white'
                            : 'bg-black border-white/12 text-white hover:border-white/40'
                        }`}
                      >
                        {house.badgeUrl ? (
                          <img
                            src={house.badgeUrl}
                            alt={house.label}
                            referrerPolicy="no-referrer"
                            className="h-8 w-8 rounded-lg object-contain shrink-0 bg-black/20 p-1"
                          />
                        ) : (
                          <span className="h-8 w-8 rounded-lg border border-current/25 flex items-center justify-center text-xs font-bold shrink-0">
                            ×
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold truncate" dir="ltr">
                            {house.label}
                          </p>
                          <p className={`text-[11px] truncate ${isCurrent ? 'text-zinc-700' : 'text-zinc-400'}`}>
                            {isCurrent ? 'مفعّل حالياً' : house.subtitle}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Live Discord Card Preview + Nitro Boost Slots Tracker */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-6 rounded-xl bg-[#0A0A0A] border border-white/12 overflow-hidden">
                  <div
                    className="h-24 w-full relative"
                    style={{
                      backgroundColor: selectedAccount.profile?.accentColor || '#18181b',
                      backgroundImage: selectedAccount.profile?.bannerUrl
                        ? `url("${selectedAccount.profile.bannerUrl}")`
                        : undefined,
                      backgroundSize: 'cover',
                      backgroundPosition: 'center',
                    }}
                  >
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 to-transparent" />
                    <span className="absolute top-3 left-3 rounded bg-black/70 border border-white/15 px-2 py-0.5 text-[10px] font-semibold text-zinc-200">
                      معاينة بطاقة ديسكورد الحية
                    </span>
                  </div>
                  <div className="px-5 pb-5 -mt-8 relative space-y-3">
                    <div className="flex items-end justify-between gap-3">
                      <div className="relative">
                        <img
                          src={selectedAccount.profile?.avatarUrl || selectedAccount.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                          alt={selectedAccount.username}
                          referrerPolicy="no-referrer"
                          className="h-16 w-16 rounded-full object-cover border-4 border-[#0A0A0A] bg-black"
                        />
                        <span
                          className={`absolute bottom-0.5 right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[#0A0A0A] ${
                            presence?.onlineStatus === 'dnd'
                              ? 'bg-red-500'
                              : presence?.onlineStatus === 'idle'
                                ? 'bg-amber-400'
                                : presence?.onlineStatus === 'invisible'
                                  ? 'bg-zinc-500'
                                  : 'bg-white'
                          }`}
                        />
                      </div>

                      {selectedAccount.profile?.badges && selectedAccount.profile.badges.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-black/80 border border-white/10 px-2 py-1">
                          {selectedAccount.profile.badges.slice(0, 6).map((b) => (
                            <span key={b.id} title={b.description} className="inline-flex items-center">
                              {b.iconUrl ? (
                                <img src={b.iconUrl} alt={b.description} referrerPolicy="no-referrer" className="h-4 w-4 object-contain" />
                              ) : (
                                <Sparkles className="h-3.5 w-3.5 text-zinc-300" />
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    <div>
                      <h4 className="font-display text-sm font-bold text-white">
                        {selectedAccount.profile?.globalName || selectedAccount.globalName}
                      </h4>
                      <p className="text-xs text-zinc-400" dir="ltr">
                        @{selectedAccount.username}
                      </p>
                    </div>

                    {(presence?.customStatusText || presence?.customStatusEmoji) && (
                      <div className="rounded-lg bg-black border border-white/10 px-3 py-2 text-xs text-zinc-200">
                        {presence.customStatusEmoji ? `${presence.customStatusEmoji} ` : ''}
                        {presence.customStatusText}
                      </div>
                    )}

                    {selectedAccount.profile?.bio && (
                      <p className="text-xs text-zinc-300 whitespace-pre-line line-clamp-3 border-t border-white/10 pt-2.5">
                        {selectedAccount.profile.bio}
                      </p>
                    )}
                  </div>
                </section>

                <section className="lg:col-span-6 rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-white/10">
                    <div>
                      <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                        <Sparkles className="h-4 w-4 text-white" aria-hidden="true" />
                        خانات البوست والاشتراك (Nitro Boost Slots)
                      </h3>
                      <p className="mt-1 text-xs text-zinc-400">
                        مراقبة حالة التعزيزات المتاحة أو المستخدمة وتاريخ فك التجميد (Cooldown).
                      </p>
                    </div>
                    <span className="font-mono-tabular text-xs font-bold text-white">
                      {inspector?.boostSlots?.length ?? inspector?.boostedSlotsCount ?? 0} خانة
                    </span>
                  </div>

                  {inspector?.boostSlots && inspector.boostSlots.length > 0 ? (
                    <div className="space-y-2.5 max-h-[210px] overflow-y-auto pl-1">
                      {inspector.boostSlots.map((slot, idx) => {
                        const matchedGuild = inspector.guilds.find((g) => g.id === slot.guildId);
                        return (
                          <div
                            key={slot.id}
                            className="rounded-lg bg-black border border-white/10 p-3 flex items-center justify-between gap-3 text-xs"
                          >
                            <div>
                              <p className="font-semibold text-white">
                                خانة بوست #{idx + 1}{' '}
                                {slot.guildId
                                  ? `— ${matchedGuild?.name || `سيرفر ${slot.guildId.slice(-4)}`}`
                                  : '— متاحة للاستخدام الآن'}
                              </p>
                              <p className="text-[11px] text-zinc-400 mt-0.5">
                                {slot.cooldownEndsAt
                                  ? `إمكانية النقل بعد: ${new Date(slot.cooldownEndsAt).toLocaleDateString('ar-EG')}`
                                  : 'جاهزة للنقل الفوري لأي سيرفر'}
                              </p>
                            </div>
                            <span
                              className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                slot.guildId
                                  ? 'border-white/30 bg-white/15 text-white'
                                  : 'border-white/15 bg-white/5 text-zinc-200'
                              }`}
                            >
                              {slot.guildId ? 'مُفعّل' : 'متاح'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg bg-black border border-white/10 p-5 text-center space-y-1.5">
                      <p className="text-xs text-zinc-300">
                        {inspector?.premiumType === 2
                          ? 'جميع بيانات الخانات تظهر فور توفر اشتراك Nitro Boost نشط.'
                          : 'هذا الحساب لا يحتوي حالياً على خانات Boost نشطة.'}
                      </p>
                      <p className="text-[11px] text-zinc-500">
                        المستوى الحالي: {NITRO_LABELS[inspector?.premiumType ?? 0] ?? 'حساب قياسي'}
                      </p>
                    </div>
                  )}
                </section>
              </div>

              {/* Linked Account Connections Audit */}
              <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
                  <div>
                    <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                      <Link2 className="h-4 w-4 text-white" aria-hidden="true" />
                      الحسابات والتطبيقات المرتبطة بالبروفايل ({connections.length})
                    </h3>
                    <p className="mt-1 text-xs text-zinc-400">
                      مراجعة فورية لحسابات Spotify، Steam، Twitch، YouTube، GitHub، وغيرها المرتبطة بهذا الحساب.
                    </p>
                  </div>
                </div>

                {connections.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    لا توجد حسابات خارجية مرتبطة ظاهرَة على هذا الحساب حالياً.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {connections.map((conn) => (
                      <div
                        key={`${conn.type}-${conn.id}`}
                        className="rounded-lg bg-black border border-white/12 p-3.5 flex items-center justify-between gap-2.5 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-white truncate" dir="ltr">
                            {conn.name}
                          </p>
                          <p className="text-[11px] text-zinc-400 uppercase font-mono" dir="ltr">
                            {conn.type} · {conn.visibility === 1 ? 'ظاهر بالبروفايل' : 'مخفي'}
                          </p>
                        </div>
                        <span
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
                            conn.verified
                              ? 'bg-white text-black'
                              : 'border border-white/15 text-zinc-400'
                          }`}
                        >
                          {conn.verified ? 'موثق' : 'غير موثق'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}

      {/* SECTION B: Guilds & Relationships Explorer */}
      {section === 'explorer' && (
        <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
          {!selectedAccount ? (
            <p className="text-xs text-zinc-400 text-center py-6">اربط حساب ديسكورد لعرض السيرفرات والأصدقاء.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setExplorerMode('guilds')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                      explorerMode === 'guilds'
                        ? 'bg-white text-black'
                        : 'bg-black border border-white/12 text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Server className="h-3.5 w-3.5" aria-hidden="true" />
                    السيرفرات ({inspector?.guilds.length ?? 0})
                  </button>
                  <button
                    type="button"
                    onClick={() => setExplorerMode('relationships')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                      explorerMode === 'relationships'
                        ? 'bg-white text-black'
                        : 'bg-black border border-white/12 text-zinc-300 hover:text-white'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" aria-hidden="true" />
                    الأصدقاء والعلاقات ({inspector?.relationships.list.length ?? 0})
                  </button>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="h-3.5 w-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="text"
                    value={explorerQuery}
                    onChange={(e) => setExplorerQuery(e.target.value)}
                    placeholder="ابحث بالاسم أو ID..."
                    className="w-full rounded-lg bg-black border border-white/12 pr-9 pl-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                  />
                </div>
              </div>

              {explorerFeedback && (
                <p className="text-xs font-medium text-white">{explorerFeedback}</p>
              )}

              {explorerMode === 'guilds' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[520px] overflow-y-auto pr-1">
                  {filteredGuilds.map((guild) => {
                    const isConfirming = confirmLeaveGuildId === guild.id;
                    const isBusy = guildActionBusyId === guild.id;
                    return (
                      <div
                        key={guild.id}
                        className="rounded-xl bg-black border border-white/12 p-4 flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {guild.iconUrl ? (
                            <img
                              src={guild.iconUrl}
                              alt={guild.name}
                              referrerPolicy="no-referrer"
                              className="h-10 w-10 rounded-lg object-cover border border-white/15 shrink-0"
                            />
                          ) : (
                            <div className="h-10 w-10 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center text-xs font-bold text-white shrink-0">
                              {guild.name.slice(0, 2)}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-white truncate">
                              {guild.name}
                              {guild.owner && (
                                <span className="mr-1.5 text-[10px] text-amber-300 font-medium">(المالك)</span>
                              )}
                            </p>
                            <p className="text-[11px] text-zinc-400 font-mono-tabular truncate" dir="ltr">
                              {guild.id} · {guild.voiceChannelsCount} VC
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {guild.firstVoiceChannelId && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleQuickAfkGuild(guild)}
                              title={`تثبيت AFK في ${guild.firstVoiceChannelName || 'الروم الصوتي'}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-white/12 border border-white/20 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-white hover:text-black transition-colors"
                            >
                              <Headphones className="h-3 w-3" aria-hidden="true" />
                              تثبيت AFK
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleToggleGuildMute(guild)}
                            aria-label={`كتم إشعارات ${guild.name}`}
                            title={mutedGuildIds[guild.id] ? 'إلغاء كتم السيرفر' : 'كتم السيرفر و @everyone'}
                            className={`rounded-lg border p-1.5 transition-colors ${
                              mutedGuildIds[guild.id]
                                ? 'border-white bg-white text-black'
                                : 'border-white/12 bg-[#0A0A0A] text-zinc-300 hover:text-white'
                            }`}
                          >
                            <BellOff className="h-3.5 w-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleCopyId(guild.id)}
                            aria-label={`نسخ معرف ${guild.name}`}
                            className="rounded-lg border border-white/12 bg-[#0A0A0A] p-1.5 text-zinc-300 hover:text-white"
                          >
                            {copiedId === guild.id ? (
                              <Check className="h-3.5 w-3.5 text-white" />
                            ) : (
                              <Copy className="h-3.5 w-3.5" />
                            )}
                          </button>

                          {!guild.owner && (
                            isConfirming ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleLeaveGuild(guild.id)}
                                  className="rounded-lg bg-red-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-red-500"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmLeaveGuildId(null)}
                                  className="rounded-lg border border-white/15 px-2 py-1 text-[11px] text-zinc-300"
                                >
                                  إلغاء
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmLeaveGuildId(guild.id)}
                                aria-label={`مغادرة ${guild.name}`}
                                className="rounded-lg border border-red-500/25 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20"
                              >
                                <LogOut className="h-3.5 w-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {filteredGuilds.length === 0 && (
                    <p className="col-span-full text-center text-xs text-zinc-400 py-8">
                      لا توجد سيرفرات مطابقة للبحث.
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    {(
                      [
                        { val: 0, label: `الكل (${inspector?.relationships.list.length ?? 0})` },
                        { val: 1, label: `الأصدقاء (${inspector?.relationships.totalFriends ?? 0})` },
                        { val: 3, label: `طلبات واردة (${inspector?.relationships.pendingIncoming ?? 0})` },
                        { val: 4, label: `طلبات مرسلة (${inspector?.relationships.pendingOutgoing ?? 0})` },
                        { val: 2, label: `محظورين (${inspector?.relationships.blocked ?? 0})` },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.val}
                        type="button"
                        onClick={() => setRelFilter(f.val)}
                        className={`rounded-md px-2.5 py-1 font-medium border ${
                          relFilter === f.val
                            ? 'bg-white text-black border-white'
                            : 'bg-black border-white/12 text-zinc-300 hover:text-white'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[480px] overflow-y-auto pr-1">
                    {filteredRelationships.map((rel) => {
                      const badge = RELATION_TYPE_LABEL[rel.type] ?? RELATION_TYPE_LABEL[1];
                      return (
                        <div
                          key={`${rel.type}-${rel.id}`}
                          className="rounded-xl bg-black border border-white/12 p-3.5 flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={rel.avatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                              alt={rel.username}
                              referrerPolicy="no-referrer"
                              className="h-9 w-9 rounded-full object-cover border border-white/15 shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-white truncate">{rel.globalName}</p>
                              <p className="text-[11px] text-zinc-400 truncate" dir="ltr">
                                @{rel.username}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className={`rounded border px-2 py-0.5 text-[10px] font-semibold ${badge.tone}`}>
                              {badge.label}
                            </span>
                            {rel.type === 3 && (
                              <button
                                type="button"
                                disabled={relActionBusyId === rel.id}
                                onClick={() => void handleRelationshipAction(rel.id, rel.username, 'accept')}
                                aria-label={`قبول طلب ${rel.username}`}
                                title="قبول طلب الصداقة"
                                className="rounded-md bg-white px-2 py-1 text-[10px] font-bold text-black hover:bg-zinc-200 disabled:opacity-45"
                              >
                                قبول
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={relActionBusyId === rel.id}
                              onClick={() => void handleRelationshipAction(rel.id, rel.username, 'remove')}
                              aria-label={`إزالة ${rel.username}`}
                              title={rel.type === 2 ? 'فك الحظر' : 'حذف / إلغاء'}
                              className="rounded-md border border-red-500/25 bg-red-500/10 p-1 text-red-300 hover:bg-red-500/20 disabled:opacity-45"
                            >
                              <X className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopyId(rel.id)}
                              aria-label={`نسخ معرف ${rel.username}`}
                              className="rounded-md border border-white/12 bg-[#0A0A0A] p-1 text-zinc-400 hover:text-white"
                            >
                              {copiedId === rel.id ? (
                                <Check className="h-3 w-3 text-white" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {filteredRelationships.length === 0 && (
                      <p className="col-span-full text-center text-xs text-zinc-400 py-8">
                        لا توجد علاقات في هذا التصنيف.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* SECTION C: 24/7 Status Rotator & Discord Webhook Alerts */}
      {section === 'automation' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Auto-Status Rotator */}
          <section className="lg:col-span-6 rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
              <div>
                <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                  <Repeat className="h-4 w-4 text-white" aria-hidden="true" />
                  تدوير الحالة الشخصية تلقائياً 24/7
                </h3>
                <p className="mt-1 text-xs text-zinc-400">
                  بدّل جملة Custom Status والإيموجي على حسابك تلقائياً كل مدة محددة حتى لو أغلقت الصفحة.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                <input
                  type="checkbox"
                  checked={rotatorDraft.enabled}
                  onChange={(e) => {
                    setRotatorDirty(true);
                    setRotatorDraft((prev) => ({ ...prev, enabled: e.target.checked }));
                  }}
                  className="h-4 w-4 accent-white"
                />
                <span>تفعيل التدوير</span>
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="text-xs text-zinc-300 flex items-center gap-2">
                <span>فاصل التبديل:</span>
                <select
                  aria-label="فاصل تدوير الحالة"
                  value={rotatorDraft.intervalSeconds}
                  onChange={(e) => {
                    setRotatorDirty(true);
                    setRotatorDraft((prev) => ({ ...prev, intervalSeconds: Number(e.target.value) }));
                  }}
                  className="rounded-lg bg-black border border-white/15 px-3 py-1.5 text-xs text-white focus:border-white focus:outline-none"
                >
                  <option value={30}>كل 30 ثانية</option>
                  <option value={60}>كل دقيقة (60 ثانية)</option>
                  <option value={180}>كل 3 دقائق</option>
                  <option value={600}>كل 10 دقائق</option>
                </select>
              </label>

              <button
                type="button"
                disabled={rotatorDraft.items.length >= 8}
                onClick={addRotatorItem}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                إضافة حالة ({rotatorDraft.items.length}/8)
              </button>
            </div>

            <div className="space-y-2.5">
              {rotatorDraft.items.map((item, idx) => (
                <div key={item.id} className="flex items-center gap-2">
                  <span className="text-[11px] font-mono-tabular text-zinc-500 w-5 text-center shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={item.emoji}
                    onChange={(e) => updateRotatorItem(item.id, { emoji: e.target.value })}
                    placeholder="🔥"
                    aria-label={`إيموجي الحالة ${idx + 1}`}
                    className="w-14 rounded-lg bg-black border border-white/12 px-2 py-2 text-center text-xs text-white focus:border-white focus:outline-none shrink-0"
                  />
                  <input
                    type="text"
                    value={item.text}
                    onChange={(e) => updateRotatorItem(item.id, { text: e.target.value })}
                    placeholder="نص الحالة في ديسكورد..."
                    aria-label={`نص الحالة ${idx + 1}`}
                    className="flex-1 rounded-lg bg-black border border-white/12 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={rotatorDraft.items.length <= 1}
                    onClick={() => removeRotatorItem(item.id)}
                    aria-label={`حذف الحالة ${idx + 1}`}
                    className="rounded-lg border border-red-500/25 bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20 disabled:opacity-30 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            {rotatorErr && <p className="text-xs font-medium text-red-400">{rotatorErr}</p>}
            {rotatorMsg && <p className="text-xs font-medium text-white">{rotatorMsg}</p>}

            <button
              type="button"
              disabled={rotatorSaving}
              onClick={() => void handleSaveRotator()}
              className="w-full rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50"
            >
              {rotatorSaving ? 'جاري الحفظ...' : 'حفظ وتشغيل تدوير الحالات'}
            </button>
          </section>

          {/* Discord Webhook Alerts */}
          <section className="lg:col-span-6 rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
            <div className="pb-4 border-b border-white/10">
              <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                <BellRing className="h-4 w-4 text-white" aria-hidden="true" />
                تنبيهات ديسكورد الفورية (Discord Webhook Alerts)
              </h3>
              <p className="mt-1 text-xs text-zinc-400">
                أرسل إشعاراً فورياً لسيرفرك الخاص عند إكمال كويست، اكتشاف كويست جديد، أو عند إعادة تثبيت الروم الصوتي AFK.
              </p>
            </div>

            <div>
              <label htmlFor="webhook-url-input" className="block text-xs font-medium text-zinc-300 mb-1.5">
                رابط Discord Webhook الرسمي
              </label>
              <input
                id="webhook-url-input"
                type="url"
                dir="ltr"
                value={alertsDraft.webhookUrl}
                onChange={(e) => {
                  setAlertsDirty(true);
                  setAlertsDraft((prev) => ({ ...prev, webhookUrl: e.target.value }));
                }}
                placeholder="https://discord.com/api/webhooks/..."
                className="w-full rounded-lg bg-black border border-white/12 px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
              />
            </div>

            <div className="divide-y divide-white/10 border-t border-b border-white/10 text-xs">
              {(
                [
                  { key: 'notifyOnQuestComplete', label: 'تنبيه عند إكمال أي مهمة (Quest Complete)' },
                  { key: 'notifyOnNewQuest', label: 'تنبيه عند رصد مهمة جديدة في الحساب' },
                  { key: 'notifyOnVoiceDrop', label: 'تنبيه عند خروج أو إعادة تثبيت الروم الصوتي AFK' },
                  { key: 'notifyOnReconnect', label: 'تنبيه عند إعادة وصل بوابة الحساب 24/7' },
                ] as const
              ).map((opt) => (
                <label key={opt.key} className="py-3 flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-zinc-200">{opt.label}</span>
                  <input
                    type="checkbox"
                    checked={alertsDraft[opt.key]}
                    onChange={(e) => {
                      setAlertsDirty(true);
                      setAlertsDraft((prev) => ({ ...prev, [opt.key]: e.target.checked }));
                    }}
                    className="h-4 w-4 accent-white"
                  />
                </label>
              ))}
            </div>

            {alertsErr && <p className="text-xs font-medium text-red-400">{alertsErr}</p>}
            {alertsMsg && <p className="text-xs font-medium text-white">{alertsMsg}</p>}

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={alertsSaving}
                onClick={() => void handleSaveAlerts()}
                className="flex-1 rounded-lg bg-white px-4 py-2.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50"
              >
                {alertsSaving ? 'جاري الحفظ...' : 'حفظ إعدادات التنبيهات'}
              </button>
              <button
                type="button"
                disabled={alertsTesting || !alertsDraft.webhookUrl.trim()}
                onClick={() => void handleTestAlerts()}
                className="rounded-lg border border-white/15 bg-white/8 px-4 py-2.5 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-45 whitespace-nowrap"
              >
                {alertsTesting ? 'جاري الإرسال...' : 'إرسال تنبيه تجريبي'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* SECTION D: DM & Self-Message Cleaner */}
      {section === 'cleaner' && (
        <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-5">
          {!selectedAccount ? (
            <p className="text-xs text-zinc-400 text-center py-6">اربط حساب ديسكورد أولاً لإدارة رسائل الخاص.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
                <div>
                  <h3 className="font-display text-sm font-bold text-white flex items-center gap-2">
                    <Eraser className="h-4 w-4 text-white" aria-hidden="true" />
                    منظف رسائل الخاص (DM Self-Message Cleaner)
                  </h3>
                  <p className="mt-1 text-xs text-zinc-400">
                    اختر محادثة خاصة لاستعراض رسائلك المرسلة وحذف الرسائل المحددة بأمان وبالتتابع دون Rate Limit.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={dmsLoading}
                  onClick={() => void handleLoadDms()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50 shrink-0"
                >
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  {dmsLoading ? 'جاري التحميل...' : dms.length > 0 ? 'تحديث محادثات الخاص' : 'جلب محادثات الخاص'}
                </button>
              </div>

              {dmsError && <p role="alert" className="text-xs font-medium text-red-400">{dmsError}</p>}
              {cleanerFeedback && <p className="text-xs font-medium text-white">{cleanerFeedback}</p>}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* DM Channel List */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="relative">
                    <Search className="h-3.5 w-3.5 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                    <input
                      type="text"
                      value={dmSearch}
                      onChange={(e) => setDmSearch(e.target.value)}
                      placeholder="ابحث في محادثات الخاص..."
                      className="w-full rounded-lg bg-black border border-white/12 pr-9 pl-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="rounded-xl bg-black border border-white/12 divide-y divide-white/10 max-h-[400px] overflow-y-auto">
                    {filteredDms.length === 0 ? (
                      <p className="p-6 text-center text-xs text-zinc-400">
                        {dms.length === 0
                          ? 'اضغط «جلب محادثات الخاص» لعرض آخر المحادثات.'
                          : 'لا توجد محادثات مطابقة.'}
                      </p>
                    ) : (
                      filteredDms.map((dm) => {
                        const active = selectedDm?.id === dm.id;
                        return (
                          <button
                            key={dm.id}
                            type="button"
                            onClick={() => void handleSelectDm(dm)}
                            className={`w-full p-3 flex items-center gap-3 text-right transition-colors ${
                              active ? 'bg-white/15' : 'hover:bg-white/5'
                            }`}
                          >
                            <img
                              src={dm.recipientAvatarUrl || '/assets/aistudio/damnit_avatar_3_4048e908.gif'}
                              alt={dm.name}
                              referrerPolicy="no-referrer"
                              className="h-8 w-8 rounded-full object-cover border border-white/15 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-white truncate">{dm.name}</p>
                              <p className="text-[11px] text-zinc-400 truncate" dir="ltr">
                                {dm.recipientUsername ? `@${dm.recipientUsername}` : dm.id}
                              </p>
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Own Messages in Selected DM */}
                <div className="lg:col-span-7 rounded-xl bg-black border border-white/12 p-4 space-y-3 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
                    <div>
                      <p className="text-xs font-bold text-white">
                        {selectedDm ? `رسائلك في محادثة «${selectedDm.name}»` : 'اختر محادثة من القائمة'}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {selectedDm
                          ? `تم العثور على ${dmMessages.length} من رسائلك الأخيرة`
                          : 'سيتم عرض رسائلك فقط لحذفها بأمان'}
                      </p>
                    </div>

                    {dmMessages.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleExportDmTranscript}
                          className="inline-flex items-center gap-1 rounded-md border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />
                          تصدير .txt
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (selectedMsgIds.size === dmMessages.length) {
                              setSelectedMsgIds(new Set());
                            } else {
                              setSelectedMsgIds(new Set(dmMessages.map((m) => m.id)));
                            }
                          }}
                          className="rounded-md border border-white/15 px-2.5 py-1 text-[11px] text-zinc-200 hover:bg-white/10"
                        >
                          {selectedMsgIds.size === dmMessages.length ? 'إلغاء التحديد' : 'تحديد الكل'}
                        </button>

                        {selectedMsgIds.size > 0 && (
                          confirmBatchDelete ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={Boolean(deletingProgress)}
                                onClick={() => void handleBatchDeleteMessages()}
                                className="rounded-md bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-500"
                              >
                                تأكيد حذف ({selectedMsgIds.size})
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmBatchDelete(false)}
                                className="rounded-md border border-white/15 px-2 py-1 text-[11px] text-zinc-300"
                              >
                                إلغاء
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={Boolean(deletingProgress)}
                              onClick={() => setConfirmBatchDelete(true)}
                              className="inline-flex items-center gap-1 rounded-md bg-red-500/15 border border-red-500/35 px-2.5 py-1 text-[11px] font-semibold text-red-200 hover:bg-red-500/25"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                              حذف المحدد ({selectedMsgIds.size})
                            </button>
                          )
                        )}
                      </div>
                    )}
                  </div>

                  {deletingProgress && (
                    <div className="rounded-lg bg-white/5 border border-white/15 p-2.5 text-xs text-zinc-200 font-mono-tabular">
                      جاري الحذف التلقائي: {deletingProgress.done} / {deletingProgress.total}
                    </div>
                  )}

                  <div className="divide-y divide-white/10 max-h-[340px] overflow-y-auto flex-1">
                    {dmMessagesLoading ? (
                      <p className="py-10 text-center text-xs text-zinc-400">جاري تحميل رسائلك...</p>
                    ) : dmMessages.length === 0 ? (
                      <p className="py-10 text-center text-xs text-zinc-400">
                        {selectedDm ? 'لا توجد رسائل حديثة مرسلة من حسابك في هذه المحادثة.' : 'اختر محادثة لعرض الرسائل.'}
                      </p>
                    ) : (
                      dmMessages.map((msg) => {
                        const checked = selectedMsgIds.has(msg.id);
                        return (
                          <div key={msg.id} className="py-2.5 flex items-start justify-between gap-3">
                            <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  setSelectedMsgIds((prev) => {
                                    const next = new Set(prev);
                                    if (e.target.checked) next.add(msg.id);
                                    else next.delete(msg.id);
                                    return next;
                                  });
                                }}
                                className="mt-0.5 h-3.5 w-3.5 accent-white shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="text-xs text-zinc-100 break-words">{msg.content}</p>
                                <span className="text-[10px] text-zinc-500 font-mono-tabular">
                                  {new Date(msg.timestamp).toLocaleString('ar-EG', {
                                    month: 'short',
                                    day: 'numeric',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              </div>
                            </label>

                            <button
                              type="button"
                              disabled={Boolean(deletingProgress)}
                              onClick={() => void handleDeleteSingleMessage(msg)}
                              aria-label="حذف هذه الرسالة"
                              className="rounded-md border border-red-500/25 bg-red-500/10 p-1.5 text-red-300 hover:bg-red-500/20 shrink-0"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {/* SECTION E: 24/7 Channel Auto-Sender / Bump Bot */}
      {section === 'scheduler' && (
        <ChannelSchedulerPanel
          accounts={accounts}
          selectedAccount={selectedAccount}
          tasks={scheduledMessages}
          authorizedFetch={authorizedFetch}
          onStateUpdate={onStateUpdate}
        />
      )}

      {/* SECTION E2: Rich Embed & Dynamic Timestamp Studio */}
      {section === 'embed' && (
        <EmbedAndTimestampStudio
          accounts={accounts}
          selectedAccount={selectedAccount}
          authorizedFetch={authorizedFetch}
        />
      )}

      {/* SECTION F: Invite Inspector & Server Assets Lab */}
      {section === 'invites' && (
        <InviteAndAssetsLab
          selectedAccount={selectedAccount}
          authorizedFetch={authorizedFetch}
        />
      )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
};
