import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from 'lucide-react';
import {
  formatDuration,
  getQuestProgressPercent,
  getQuestTypeLabel,
  isDesktopPlayQuestType,
  isEmbeddedActivityQuestType,
  resolveActiveScheduledActivities,
  validateDiscordTokenFormat,
} from '../lib/questEngine';
import { FALLBACK_QUEST_COVER, resolveLocalAssetUrl } from '../lib/localAssets';
import type {
  ManagedAccountSummary,
  PresenceConfig,
  QuestStatus,
} from '../lib/types';

interface QuestsViewProps {
  accounts: ManagedAccountSummary[];
  selectedAccount: ManagedAccountSummary | null;
  primaryAccount?: ManagedAccountSummary | null;
  presence: PresenceConfig;
  safeQuestMode: boolean;
  autoSolveNewQuests: boolean;
  includeDesktopPlayInAutoSolve: boolean;
  lastAutoQuestScanAt: string | null;
  nextAutoQuestScanAt: string | null;
  onAddAccount: (token: string) => Promise<void>;
  onSelectAccount: (accountId: string) => Promise<void>;
  onRefreshQuests: (accountId: string) => Promise<void>;
  onToggleSafeMode: (safe: boolean) => Promise<void>;
  onToggleAutoSolveQuests: (enabled: boolean) => Promise<void>;
  onToggleIncludeDesktopPlay: (enabled: boolean) => Promise<void>;
  onToggleQuest: (questId: string) => void;
  onToggleAccountQuest?: (accountId: string, questId: string) => void;
  onStartAllAccountQuests?: (accountId: string) => Promise<void>;
  onStartAllAccountsQuests?: () => Promise<void>;
  onGoPresence: () => void;
}

type FilterTab = 'all' | 'incomplete' | QuestStatus;

export const QuestsView: React.FC<QuestsViewProps> = ({
  accounts,
  selectedAccount,
  primaryAccount,
  presence,
  safeQuestMode,
  autoSolveNewQuests,
  includeDesktopPlayInAutoSolve,
  lastAutoQuestScanAt,
  nextAutoQuestScanAt,
  onAddAccount,
  onSelectAccount,
  onRefreshQuests,
  onToggleSafeMode,
  onToggleAutoSolveQuests,
  onToggleIncludeDesktopPlay,
  onToggleQuest,
  onToggleAccountQuest,
  onStartAllAccountQuests,
  onStartAllAccountsQuests,
  onGoPresence,
}) => {
  const [tokenInput, setTokenInput] = useState('');
  const [showAddAccountBox, setShowAddAccountBox] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [togglingAuto, setTogglingAuto] = useState(false);
  const [startingAccountAll, setStartingAccountAll] = useState(false);
  const [startingAllAccounts, setStartingAllAccounts] = useState(false);
  const [countdownSec, setCountdownSec] = useState<number | null>(null);

  const [filter, setFilter] = useState<FilterTab>('all');
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!autoSolveNewQuests || !nextAutoQuestScanAt) {
      setCountdownSec(null);
      return;
    }
    const update = () => {
      const targetMs = Date.parse(nextAutoQuestScanAt);
      if (!Number.isFinite(targetMs)) {
        setCountdownSec(null);
        return;
      }
      const diff = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setCountdownSec(diff);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [autoSolveNewQuests, nextAutoQuestScanAt]);

  const quests = useMemo(
    () => selectedAccount?.quests ?? [],
    [selectedAccount?.quests]
  );

  const counts = useMemo(() => {
    let available = 0;
    let running = 0;
    let completed = 0;
    for (const q of quests) {
      if (q.status === 'available') available += 1;
      else if (q.status === 'running') running += 1;
      else completed += 1;
    }
    return {
      available,
      running,
      incomplete: available + running,
      completed,
      total: quests.length,
    };
  }, [quests]);

  const filteredQuests = useMemo(() => {
    const qLower = query.trim().toLowerCase();
    return quests.filter((quest) => {
      if (filter === 'incomplete' && quest.status === 'completed') return false;
      if (
        filter !== 'all' &&
        filter !== 'incomplete' &&
        quest.status !== filter
      ) {
        return false;
      }
      if (!qLower) return true;
      return (
        quest.title.toLowerCase().includes(qLower) ||
        quest.gameTitle.toLowerCase().includes(qLower) ||
        quest.rewardName.toLowerCase().includes(qLower)
      );
    });
  }, [quests, filter, query]);

  const handleConnectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnectError(null);
    const check = validateDiscordTokenFormat(tokenInput, 'user');
    if (!check.valid) {
      setConnectError(check.reason ?? 'صيغة التوكن غير صالحة.');
      return;
    }
    setConnecting(true);
    try {
      await onAddAccount(tokenInput.trim());
      setTokenInput('');
      setShowAddAccountBox(false);
    } catch (err) {
      setConnectError(
        err instanceof Error ? err.message : 'تعذر ربط حساب ديسكورد.'
      );
    } finally {
      setConnecting(false);
    }
  };

  const handleRefresh = async () => {
    if (!selectedAccount) return;
    setRefreshing(true);
    try {
      await onRefreshQuests(selectedAccount.id);
    } finally {
      setRefreshing(false);
    }
  };

  const activePresenceList = presence.active
    ? resolveActiveScheduledActivities(presence)
    : [];
  const enabledPresenceCount = presence.active
    ? presence.activities.filter((a) => a.enabled && a.name.trim()).length
    : 0;

  const totalRunningAllAccounts = useMemo(
    () =>
      accounts.reduce(
        (sum, acc) => sum + acc.quests.filter((q) => q.status === 'running').length,
        0
      ),
    [accounts]
  );

  // Unconnected Screen: Direct Real Discord Account Connection
  if (!selectedAccount) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 sm:p-8 space-y-6">
          <div className="flex items-start gap-4">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 border border-white/40 text-white shrink-0">
              <KeyRound className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-xl font-bold text-white">
                اربط حسابك في ديسكورد لعرض مهامك الحقيقية
              </h2>
              <p className="mt-1.5 text-sm text-zinc-300 leading-relaxed">
                بمجرد إضافة حسابك (أو عدة حسابات معاً)، يجلب الخادم المهام الحقيقية (المنجزة وغير المنجزة) مباشرة من ديسكورد وينجزها بتوقيت آمن لمنع حظر الكويستات.
              </p>
            </div>
          </div>

          <form onSubmit={handleConnectSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="direct-user-token"
                className="block text-xs font-medium text-zinc-300 mb-2"
              >
                توكن حساب ديسكورد (Discord Account Token)
              </label>
              <input
                id="direct-user-token"
                type="password"
                autoComplete="off"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="الصق توكن حساب ديسكورد هنا..."
                className="w-full rounded-lg bg-black border border-white/12 px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
              />
            </div>

            {connectError && (
              <p role="alert" className="text-xs font-medium text-red-400">
                {connectError}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                <ShieldCheck className="h-4 w-4 text-white shrink-0" aria-hidden="true" />
                <span>التوكن يُحفظ في ذاكرة الجلسة المؤقتة فقط مع حماية ضد حظر الكويستات.</span>
              </div>

              <button
                type="submit"
                disabled={connecting}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-6 py-2.5 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                {connecting ? 'جاري التحقق وجلب المهام...' : 'ربط الحساب وجلب المهام الحقيقية'}
              </button>
            </div>
          </form>
        </section>

        <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-6 space-y-3">
          <h3 className="font-display text-sm font-bold text-white">
            المزايا المدمجة لحساباتك
          </h3>
          <ul className="space-y-2 text-xs text-zinc-300 leading-relaxed list-disc pr-5">
            <li>إضافة عدة حسابات ديسكورد في نفس الوقت والتبديل بينها أو تشغيلها معاً.</li>
            <li>جلب المهام الحقيقية عبر بوابة ديسكورد الحديثة وإنجازها بوضع الأمان المتسلسل (Anti-Ban).</li>
            <li>تفعيل وحفظ أي حالة نشاط: لعب لعبة، استماع لأغنية، مشاهدة، بث مباشر، أو منافسة (Competing).</li>
            <li>تثبيت الرومات الصوتية وحفظ الجلسة بحيث تبقى فعالة ومُظهرة حتى بعد تحديث الصفحة.</li>
          </ul>
        </section>
      </div>
    );
  }

  const filterButtons: Array<{ id: FilterTab; label: string; count: number }> = [
    { id: 'all', label: 'الكل', count: counts.total },
    { id: 'incomplete', label: 'غير المنجزة', count: counts.incomplete },
    { id: 'running', label: 'قيد الإنجاز', count: counts.running },
    { id: 'completed', label: 'المنجزة', count: counts.completed },
  ];

  return (
    <div className="space-y-6">
      {/* Multi-Account Switcher, Concurrent Actions & Quick Add */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/12 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 ml-1">
              <Users className="h-3.5 w-3.5 text-white" aria-hidden="true" />
              الحسابات ({accounts.length}):
            </span>
            {accounts.map((acc) => {
              const active = acc.id === selectedAccount.id;
              const isPrimary =
                acc.id === primaryAccount?.id ||
                acc.role === 'primary' ||
                (!primaryAccount && accounts[0]?.id === acc.id);
              const accRunning = acc.quests.filter((q) => q.status === 'running').length;
              return (
                <button
                  key={acc.id}
                  type="button"
                  onClick={() => void onSelectAccount(acc.id)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-white text-black border-white font-semibold'
                      : 'bg-black border-white/12 text-zinc-300 hover:border-white/30 hover:text-white'
                  }`}
                >
                  <span>{acc.globalName || acc.username}</span>
                  <span
                    className={`text-[10px] ${
                      active
                        ? 'text-zinc-700'
                        : isPrimary
                          ? 'text-white font-semibold'
                          : 'text-zinc-500'
                    }`}
                  >
                    {isPrimary ? 'أساسي' : 'فرعي'}
                    {accRunning > 0 ? ` · ${accRunning} نشط` : ''}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onStartAllAccountQuests && counts.incomplete > 0 && (
              <button
                type="button"
                disabled={startingAccountAll}
                onClick={async () => {
                  setStartingAccountAll(true);
                  try {
                    await onStartAllAccountQuests(selectedAccount.id);
                  } finally {
                    setStartingAccountAll(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/8 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Zap className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                {startingAccountAll ? 'جاري البدء...' : 'تشغيل مهام هذا الحساب'}
              </button>
            )}
            {onStartAllAccountsQuests && accounts.length > 1 && (
              <button
                type="button"
                disabled={startingAllAccounts}
                data-testid="start-all-accounts-quests"
                onClick={async () => {
                  setStartingAllAccounts(true);
                  try {
                    await onStartAllAccountsQuests();
                  } finally {
                    setStartingAllAccounts(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-bold text-black hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                {startingAllAccounts ? 'جاري التشغيل للجميع...' : 'تشغيل المهام لجميع الحسابات معاً'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAddAccountBox((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-black px-3 py-1.5 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              إضافة حساب
            </button>
          </div>
        </div>

        {/* Anti-Limit Safety Shield HUD */}
        <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-[11px]">
          <div className="flex flex-wrap items-center gap-2 text-zinc-200">
            <ShieldCheck className="h-3.5 w-3.5 text-white shrink-0" aria-hidden="true" />
            <span>
              درع منع الليميت مفعّل · طابور طلبات آمن وبصمة عميل موحدة لمنع تسجيل الخروج المفاجئ
            </span>
          </div>
          <span className="font-mono-tabular text-zinc-400">
            قيد الإنجاز بجميع الحسابات: {totalRunningAllAccounts}
          </span>
        </div>

        {showAddAccountBox && (
          <form
            onSubmit={handleConnectSubmit}
            className="pt-3 border-t border-white/12 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
          >
            <input
              type="password"
              autoComplete="off"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="الصق توكن الحساب الإضافي (يُضاف كحساب فرعي)..."
              className="flex-1 rounded-lg bg-black border border-white/12 px-3.5 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={connecting}
              className="rounded-lg bg-white px-4 py-2 text-xs font-semibold text-black hover:bg-zinc-200 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              {connecting ? 'جاري الإضافة...' : 'ربط الحساب الآن'}
            </button>
            {connectError && (
              <p role="alert" className="text-xs text-red-400 sm:mr-2">
                {connectError}
              </p>
            )}
          </form>
        )}
      </section>

      {/* Unified 4-Column Connected KPI Strip */}
      <section
        aria-label="ملخص المهام الحقيقية"
        className="rounded-2xl border border-white/12 overflow-hidden grid grid-cols-2 xl:grid-cols-4 gap-px bg-white/10"
      >
        <div className="bg-[#0A0A0A] p-5">
          <p className="text-xs text-zinc-400">مهام غير منجزة</p>
          <p className="mt-2 font-mono-tabular text-2xl font-bold text-white">
            {counts.incomplete}
          </p>
          <p className="mt-1 text-xs text-zinc-400">على حساب {selectedAccount.username}</p>
        </div>

        <div className="bg-[#0A0A0A] p-5">
          <p className="text-xs text-zinc-400">قيد الإنجاز الآن</p>
          <p className="mt-2 font-mono-tabular text-2xl font-bold text-white">
            {counts.running}
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            {safeQuestMode ? 'طابور آمن متسلسل' : 'تشغيل مباشر'}
          </p>
        </div>

        <div className="bg-[#0A0A0A] p-5">
          <p className="text-xs text-zinc-400">مهام منجزة</p>
          <p className="mt-2 font-mono-tabular text-2xl font-bold text-white">
            {counts.completed}
          </p>
          <p className="mt-1 text-xs text-zinc-400">مكتملة على حسابك</p>
        </div>

        <div className="bg-[#0A0A0A] p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs text-zinc-400">الحالات المخصصة النشطة</p>
            <p className="mt-2 text-sm font-semibold text-white truncate">
              {activePresenceList.length > 0
                ? presence.scheduleMode === 'simultaneous'
                  ? `${activePresenceList.length} حالات مفعّلة معاً`
                  : `نشط الآن: ${activePresenceList[0].name}`
                : enabledPresenceCount > 0
                  ? `${enabledPresenceCount} حالات مجدولة بالوقت`
                  : selectedAccount.gatewayStatus === 'ready'
                    ? 'جاهز للتخصيص'
                    : 'جاري المزامنة'}
            </p>
          </div>
          <button
            type="button"
            onClick={onGoPresence}
            className="mt-1 text-right text-xs text-zinc-300 hover:text-white hover:underline truncate"
          >
            {activePresenceList.length > 0
              ? activePresenceList.map((a) => a.name).join(' · ')
              : 'فتح استوديو الحالة والنشاط ←'}
          </button>
        </div>
      </section>

      {/* 1-Click Auto-Activate Any New Quest (Play Quests Excluded & Hidden) */}
      <section className="rounded-xl bg-[#0A0A0A] border border-white/30 px-4 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          <span
            className={`flex h-10 w-10 items-center justify-center rounded-lg border shrink-0 ${
              autoSolveNewQuests
                ? 'bg-white border-white text-black'
                : 'bg-white/15 border-white/35 text-white'
            }`}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <p className="text-xs sm:text-sm font-bold text-white">
              زر التفعيل التلقائي الفوري لأي كويست ينزل
            </p>
            <p className="text-[11px] text-zinc-400 mt-0.5 flex flex-wrap items-center gap-2">
              {autoSolveNewQuests ? (
                <>
                  <span className="inline-flex items-center gap-1 text-white font-semibold">
                    <Clock className="h-3 w-3" aria-hidden="true" />
                    مفعّل ·{' '}
                    {countdownSec !== null
                      ? `الفحص القادم خلال ${countdownSec} ثانية`
                      : 'يفحص كل 30 ثانية ويحل فوراً'}
                  </span>
                  {lastAutoQuestScanAt && (
                    <span className="text-zinc-500">
                      · آخر فحص: {new Date(lastAutoQuestScanAt).toLocaleTimeString('ar-EG')}
                    </span>
                  )}
                </>
              ) : (
                <span>اضغط الزر لإنجاز ألعاب وأنشطة داخل ديسكورد والفيديو والبث تلقائياً فور ظهورها.</span>
              )}
              <span className="text-zinc-500">· يدعم ألعاب شاشة ديسكورد التفاعلية والفيديو والبث.</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="one-click-auto-quests"
            disabled={togglingAuto}
            onClick={async () => {
              setTogglingAuto(true);
              try {
                await onToggleAutoSolveQuests(true);
              } finally {
                setTogglingAuto(false);
              }
            }}
            className={`inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              autoSolveNewQuests
                ? 'border border-white/35 bg-white/15 hover:bg-white/25 text-white'
                : 'bg-white hover:bg-zinc-200 text-black'
            } disabled:opacity-50`}
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {togglingAuto
              ? 'جاري الفحص والتفعيل...'
              : autoSolveNewQuests
                ? 'فحص وتفعيل فوري الآن'
                : 'تفعيل أي كويست ينزل تلقائياً'}
          </button>

          {autoSolveNewQuests && (
            <button
              type="button"
              disabled={togglingAuto}
              onClick={async () => {
                setTogglingAuto(true);
                try {
                  await onToggleAutoSolveQuests(false);
                } finally {
                  setTogglingAuto(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-black px-3 py-2.5 text-xs font-medium text-zinc-300 hover:bg-white/5 hover:text-white whitespace-nowrap shrink-0"
            >
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
              إيقاف
            </button>
          )}
        </div>
      </section>

      {/* Filter & Safe Anti-Ban Toolbar */}
      <section className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between border-b border-white/12 pb-5">
        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="تصفية مهام الحساب"
            className="inline-flex items-center gap-1 p-1 rounded-lg bg-[#0A0A0A] border border-white/12"
          >
            {filterButtons.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                    active
                      ? 'bg-white text-black'
                      : 'text-zinc-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {tab.label} ({tab.count})
                </button>
              );
            })}
          </div>

          <div className="relative">
            <Search
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400"
              aria-hidden="true"
            />
            <label htmlFor="quest-search" className="sr-only">
              بحث في مهام الحساب
            </label>
            <input
              id="quest-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث في مهامك..."
              className="w-52 rounded-lg bg-[#0A0A0A] border border-white/12 py-2 pr-9 pl-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-white focus:outline-none"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {(selectedAccount.expiredHiddenCount ?? 0) > 0 && (
            <span className="text-xs text-zinc-400 whitespace-nowrap">
              تم إخفاء {selectedAccount.expiredHiddenCount} مهمة منتهية
            </span>
          )}
          <label className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-zinc-200 cursor-pointer whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={includeDesktopPlayInAutoSolve}
              onChange={(e) => void onToggleIncludeDesktopPlay(e.target.checked)}
              className="h-3.5 w-3.5 accent-white"
            />
            <span>تضمين لعب الكمبيوتر (15 د) بالتلقائي</span>
          </label>
          <label className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-3 py-2 text-xs font-medium text-white cursor-pointer whitespace-nowrap shrink-0">
            <input
              type="checkbox"
              checked={safeQuestMode}
              onChange={(e) => void onToggleSafeMode(e.target.checked)}
              className="h-3.5 w-3.5 accent-white"
            />
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>حماية الحساب ومنع الليميت (Anti-Ban)</span>
          </label>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefresh()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#0A0A0A] px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-white/5 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            {refreshing ? 'جاري التحديث...' : 'تحديث المهام من ديسكورد'}
          </button>
        </div>
      </section>

      {selectedAccount.rateLimitedUntil && (
        <div
          role="status"
          className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 flex items-center gap-2.5 text-xs text-amber-200"
        >
          <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0" aria-hidden="true" />
          <span>
            حماية الحساب نشطة: تم إبطاء الطلبات مؤقتاً لحماية حسابك من أي تايم أوت أو ليميت من ديسكورد.
          </span>
        </div>
      )}

      {/* Diagnostic Alert if Discord rejected or returned an error for Quests */}
      {selectedAccount.lastQuestsError && (
        <div
          role="alert"
          className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-amber-200"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <p className="font-semibold text-white">تعذر جلب المهام من ديسكورد لهذا الحساب:</p>
              <p className="mt-0.5 text-amber-200/90">{selectedAccount.lastQuestsError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            className="rounded-lg bg-amber-500/20 px-3.5 py-1.5 font-semibold text-amber-200 hover:bg-amber-500/30 whitespace-nowrap shrink-0"
          >
            إعادة المحاولة
          </button>
        </div>
      )}

      {/* Quest Overall Progress Bar */}
      {quests.length > 0 && (
        <section className="rounded-xl bg-[#0A0A0A] border border-white/12 px-5 py-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-white">
              ملخص إنجاز المهام لحساب ({selectedAccount.globalName || selectedAccount.username})
            </span>
            <span className="font-mono-tabular text-zinc-300">
              {counts.completed} / {counts.total} مكتملة (
              {counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0}%) · متبقي إجمالاً{' '}
              {formatDuration(
                quests.reduce(
                  (sum, q) =>
                    q.status === 'completed'
                      ? sum
                      : sum + Math.max(0, q.targetSeconds - q.progressSeconds),
                  0
                )
              )}
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-white transition-all duration-300"
              style={{
                width: `${counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0}%`,
              }}
            />
          </div>
        </section>
      )}

      {/* Real Quests Grid */}
      {filteredQuests.length === 0 ? (
        <div className="rounded-xl bg-[#0A0A0A] border border-white/12 p-8 text-center space-y-2">
          <p className="text-sm font-medium text-zinc-200">
            {quests.length === 0
              ? 'لا توجد مهام (Quests) ظاهرة على هذا الحساب حالياً.'
              : 'لا توجد مهام مطابقة للتصفية الحالية.'}
          </p>
          <p className="text-xs text-zinc-400">
            {quests.length === 0
              ? 'اضغط «تحديث المهام من ديسكورد» للتأكد من مزامنة جميع المهام الحقيقية لحسابك.'
              : 'جرّب اختيار تبويب آخر لعرض باقي المهام.'}
          </p>
        </div>
      ) : (
        <section
          aria-label="مهام حساب ديسكورد"
          className="grid grid-cols-1 md:grid-cols-2 gap-5"
        >
          {filteredQuests.map((quest, idx) => {
            const percent = getQuestProgressPercent(quest);
            const remaining = Math.max(0, quest.targetSeconds - quest.progressSeconds);
            const isCompleted = quest.status === 'completed';
            const isRunning = quest.status === 'running';

            return (
              <motion.article
                key={quest.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18, delay: Math.min(idx * 0.03, 0.18) }}
                data-testid={`quest-card-${quest.id}`}
                className="surface-card rounded-xl bg-[#0A0A0A] border border-white/12 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative h-44 w-full bg-[#141414] overflow-hidden">
                    <img
                      src={resolveLocalAssetUrl(quest.coverImage) || FALLBACK_QUEST_COVER}
                      alt={quest.gameTitle}
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        const img = e.currentTarget;
                        if (img.dataset.fallbackStep === '2') return;
                        if (!img.dataset.fallbackStep && img.src.endsWith('.jpg')) {
                          img.dataset.fallbackStep = '1';
                          img.src = img.src.replace(/\.jpg$/, '.png');
                          return;
                        }
                        img.dataset.fallbackStep = '2';
                        img.src =
                          quest.gameTileUrl && quest.gameTileUrl !== img.src
                            ? quest.gameTileUrl
                            : FALLBACK_QUEST_COVER;
                      }}
                      className="h-full w-full object-cover"
                    />
                    <div
                      className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/45 to-transparent"
                      aria-hidden="true"
                    />
                    <div className="absolute bottom-3 right-4 left-4 flex items-end justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {quest.gameTileUrl && (
                          <img
                            src={quest.gameTileUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="h-10 w-10 rounded-lg object-cover border border-white/20 bg-black shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs text-zinc-300 truncate">{quest.gameTitle}</p>
                          <h3 className="font-display text-base font-bold text-white truncate">
                            {quest.title}
                          </h3>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                          isCompleted
                            ? 'text-white font-semibold'
                            : isRunning
                              ? 'text-zinc-200'
                              : 'text-amber-300'
                        }`}
                      >
                        {isCompleted
                          ? 'منجزة'
                          : isRunning
                            ? 'قيد الإنجاز'
                            : 'غير منجزة'}
                      </span>
                    </div>
                  </div>

                  <div className="p-5 space-y-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <span
                        className={
                          isEmbeddedActivityQuestType(quest.type)
                            ? 'text-white font-semibold'
                            : isDesktopPlayQuestType(quest.type)
                              ? 'text-zinc-300'
                              : undefined
                        }
                      >
                        {getQuestTypeLabel(quest.type)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>المكافأة: {quest.rewardName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-tabular">ينتهي {quest.expiresAt}</span>
                    </div>

                    {quest.lastError && (
                      <div className="rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-300 leading-relaxed">
                        {quest.lastError}
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-300 font-mono-tabular">
                          {formatDuration(quest.progressSeconds)} /{' '}
                          {formatDuration(quest.targetSeconds)}
                        </span>
                        <span className="text-zinc-400 font-mono-tabular">
                          {isCompleted
                            ? '100%'
                            : `${percent}% · متبقي ${formatDuration(remaining)}`}
                        </span>
                      </div>
                      <div
                        role="progressbar"
                        aria-valuenow={percent}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`تقدم ${quest.title}`}
                        className="h-2 w-full rounded-full bg-white/8 overflow-hidden"
                      >
                        <div
                          className={`h-full transition-all duration-300 ${
                            isCompleted
                              ? 'bg-white'
                              : isRunning
                                ? 'bg-zinc-200'
                                : 'bg-zinc-500'
                          }`}
                          style={{ width: `${percent}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-white/12 flex items-center justify-between gap-3">
                  <span className="text-xs text-zinc-400 truncate">
                    {isCompleted
                      ? 'تم استيفاء المطلوب على حسابك'
                      : isRunning
                        ? 'يرسل نبضات طبيعية آمنة إلى ديسكورد'
                        : quest.lastError
                          ? 'انقر إعادة المحاولة أو دع الطابور الآمن يكمل المهام الأخرى'
                          : quest.enrolled
                            ? 'مسجّل وجاهز للتشغيل'
                            : 'سيتم التسجيل والإنجاز تلقائياً'}
                  </span>

                  {isCompleted ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white whitespace-nowrap shrink-0">
                      <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      مكتملة
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        onToggleAccountQuest
                          ? onToggleAccountQuest(selectedAccount.id, quest.id)
                          : onToggleQuest(quest.id)
                      }
                      className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                        isRunning
                          ? 'bg-white/10 text-white hover:bg-white/15'
                          : 'bg-white text-black hover:bg-zinc-200'
                      }`}
                    >
                      {isRunning ? (
                        <>
                          <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                          إيقاف مؤقت
                        </>
                      ) : (
                        <>
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          تشغيل الإنجاز
                        </>
                      )}
                    </button>
                  )}
                </div>
              </motion.article>
            );
          })}
        </section>
      )}

    </div>
  );
};
