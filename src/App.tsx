import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, Play, Radio } from 'lucide-react';
import { ConnectExportView } from './components/ConnectExportView';
import { DiscordProfileView } from './components/DiscordProfileView';
import { PresenceStudioView } from './components/PresenceStudioView';
import { QuestsView } from './components/QuestsView';
import { SidebarNav, type ActiveTab } from './components/SidebarNav';
import { VoiceStreamView } from './components/VoiceStreamView';
import { isPlayQuestType } from './lib/questEngine';
import type {
  ActivityImageCheckResult,
  ActivityItem,
  AppEngineState,
  DetectableGame,
  DiscordOnlineStatus,
  MediaShowResult,
  MusicTrackResult,
  PresenceScheduleMode,
  ProfileIdeaResult,
  ProfileSearchCategory,
  VoiceAnchorConfig,
} from './lib/types';

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('quests');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [engineState, setEngineState] = useState<AppEngineState | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);
  const sessionTokenRef = useRef<string | null>(null);

  const authorizedFetch = useCallback(
    async (url: string, options?: RequestInit): Promise<Response> => {
      const token = sessionTokenRef.current;
      const headers = new Headers(options?.headers);
      headers.set('X-Requested-With', 'XMLHttpRequest');
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      if (options?.body && !headers.has('Content-Type')) {
        headers.set('Content-Type', 'application/json');
      }
      return fetch(url, {
        ...options,
        credentials: 'include',
        headers,
      });
    },
    []
  );

  const initSession = useCallback(async () => {
    try {
      setInitError(null);
      const res = await fetch('/api/session/init', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'XMLHttpRequest',
        },
      });
      if (!res.ok) {
        throw new Error('تعذر تهيئة جلسة التشغيل.');
      }
      const data = (await res.json()) as {
        sessionToken: string;
        state: AppEngineState;
      };
      sessionTokenRef.current = data.sessionToken;
      setEngineState(data.state);
    } catch (err) {
      setInitError(
        err instanceof Error ? err.message : 'حدث خطأ أثناء الاتصال بالخادم.'
      );
    }
  }, []);

  useEffect(() => {
    void initSession();
  }, [initSession]);

  const selectedAccount = useMemo(() => {
    if (!engineState || engineState.accounts.length === 0) return null;
    return (
      engineState.accounts.find((a) => a.id === engineState.selectedAccountId) ??
      engineState.accounts[0]
    );
  }, [engineState]);

  // Poll server state smoothly when connected or running quests/voice
  useEffect(() => {
    if (!engineState) return;
    const anyRunningQuests = engineState.accounts.some((acc) =>
      acc.quests.some((q) => q.status === 'running')
    );
    const anyConnecting = engineState.accounts.some(
      (acc) => acc.gatewayStatus === 'connecting'
    );
    const activeWork =
      engineState.voiceSession.connected || anyRunningQuests || anyConnecting;

    const intervalMs = activeWork
      ? 1500
      : engineState.accounts.length > 0
        ? 4000
        : 10000;

    const timer = setInterval(async () => {
      if (!sessionTokenRef.current) return;
      try {
        const res = await authorizedFetch('/api/state');
        if (res.status === 401) {
          await initSession();
          return;
        }
        if (res.ok) {
          const payload = (await res.json()) as { state: AppEngineState };
          setEngineState(payload.state);
        }
      } catch {
        // Ignore transient network hiccups
      }
    }, intervalMs);

    return () => clearInterval(timer);
  }, [engineState, authorizedFetch, initSession]);

  const postMutation = useCallback(
    async <T extends { state?: AppEngineState; error?: string } = { state?: AppEngineState; error?: string }>(
      url: string,
      body?: unknown
    ): Promise<T> => {
      setActionBanner(null);
      const res = await authorizedFetch(url, {
        method: 'POST',
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = (await res.json()) as T;
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر تنفيذ العملية.');
      }
      if (data.state) {
        setEngineState(data.state);
      }
      return data;
    },
    [authorizedFetch]
  );

  const handleSearchGames = useCallback(
    async (query: string): Promise<DetectableGame[]> => {
      const res = await authorizedFetch(
        `/api/games/search?q=${encodeURIComponent(query)}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { games?: DetectableGame[] };
      return data.games ?? [];
    },
    [authorizedFetch]
  );

  const handleSearchMusic = useCallback(
    async (query: string): Promise<MusicTrackResult[]> => {
      const res = await authorizedFetch(
        `/api/search/music?q=${encodeURIComponent(query)}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { tracks?: MusicTrackResult[] };
      return data.tracks ?? [];
    },
    [authorizedFetch]
  );

  const handleSearchShows = useCallback(
    async (query: string): Promise<MediaShowResult[]> => {
      const res = await authorizedFetch(
        `/api/search/shows?q=${encodeURIComponent(query)}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { shows?: MediaShowResult[] };
      return data.shows ?? [];
    },
    [authorizedFetch]
  );

  const handleSearchProfiles = useCallback(
    async (
      query: string,
      category: ProfileSearchCategory = 'all'
    ): Promise<ProfileIdeaResult[]> => {
      const res = await authorizedFetch(
        `/api/search/profiles?q=${encodeURIComponent(query)}&category=${encodeURIComponent(category)}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { profiles?: ProfileIdeaResult[] };
      return data.profiles ?? [];
    },
    [authorizedFetch]
  );

  const handleUploadMedia = useCallback(
    async (dataUri: string): Promise<string> => {
      const res = await authorizedFetch('/api/media/upload', {
        method: 'POST',
        body: JSON.stringify({ dataUri }),
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error ?? 'تعذر رفع الصورة المخصصة.');
      }
      return data.url;
    },
    [authorizedFetch]
  );

  const handleDownloadMedia = useCallback(
    async (url: string, filename: string): Promise<void> => {
      const cleanUrl = url.trim();
      if (!cleanUrl) {
        throw new Error('لا يوجد رابط صالح للتحميل.');
      }
      if (cleanUrl.startsWith('data:')) {
        const a = document.createElement('a');
        a.href = cleanUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }
      const res = await authorizedFetch(
        `/api/media/download?url=${encodeURIComponent(cleanUrl)}&filename=${encodeURIComponent(filename)}`
      );
      if (!res.ok) {
        let errorMsg = 'تعذر تحميل الملف.';
        try {
          const data = (await res.json()) as { error?: string };
          if (data.error) errorMsg = data.error;
        } catch {
          // Ignore JSON parse error
        }
        throw new Error(errorMsg);
      }
      const blob = await res.blob();
      const cd = res.headers.get('Content-Disposition') || '';
      const fnMatch = cd.match(/filename="([^"]+)"/);
      const resolvedFilename = fnMatch?.[1] || filename;
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = resolvedFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    },
    [authorizedFetch]
  );

  const handleCheckActivityImages = useCallback(
    async (activities: ActivityItem[]): Promise<ActivityImageCheckResult[]> => {
      const res = await authorizedFetch('/api/presence/check-images', {
        method: 'POST',
        body: JSON.stringify({ activities }),
      });
      const data = (await res.json()) as {
        results?: ActivityImageCheckResult[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? 'تعذر فحص صور الحالات.');
      }
      return data.results ?? [];
    },
    [authorizedFetch]
  );

  const handleAddAccount = async (userToken: string) => {
    await postMutation('/api/accounts/add', { userToken });
  };

  const handleSelectAccount = async (accountId: string) => {
    await postMutation(`/api/accounts/${encodeURIComponent(accountId)}/select`);
  };

  const handleRemoveAccount = async (accountId: string) => {
    await postMutation(`/api/accounts/${encodeURIComponent(accountId)}/remove`);
  };

  const handleRefreshQuests = async (accountId: string) => {
    try {
      await postMutation(`/api/accounts/${encodeURIComponent(accountId)}/refresh-quests`);
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'تعذر تحديث المهام.');
    }
  };

  const handleRefreshProfile = async (accountId: string) => {
    try {
      await postMutation(`/api/accounts/${encodeURIComponent(accountId)}/profile/refresh`);
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'تعذر تحديث البروفايل.');
    }
  };

  const handleUpdateProfile = async (
    accountId: string,
    payload: {
      globalName?: string;
      bio?: string;
      avatarUrl?: string;
      avatarDataUri?: string;
      bannerUrl?: string;
      bannerDataUri?: string;
      accentColor?: string;
    }
  ): Promise<{ warning?: string }> => {
    const data = await postMutation<{ state?: AppEngineState; warning?: string; error?: string }>(
      `/api/accounts/${encodeURIComponent(accountId)}/profile/update`,
      payload
    );
    return { warning: data.warning };
  };

  const handleRestoreProfileBackup = async (
    accountId: string,
    backupId?: string
  ): Promise<{ warning?: string }> => {
    const data = await postMutation<{ state?: AppEngineState; warning?: string; error?: string }>(
      `/api/accounts/${encodeURIComponent(accountId)}/profile/restore`,
      { backupId }
    );
    return { warning: data.warning };
  };

  const handleToggleSafeMode = async (safeQuestMode: boolean) => {
    await postMutation('/api/quests/safety-mode', { safeQuestMode });
  };

  const handleToggleAutoSolveQuests = async (autoSolveNewQuests: boolean) => {
    try {
      await postMutation('/api/quests/auto-solve', { autoSolveNewQuests });
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'تعذر تحديث الفحص التلقائي.');
    }
  };

  const handleStartAllQuests = async () => {
    try {
      await postMutation('/api/quests/start-all');
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'حدث خطأ.');
    }
  };

  const handleToggleQuest = async (questId: string) => {
    try {
      await postMutation(`/api/quests/${encodeURIComponent(questId)}/toggle`);
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'حدث خطأ.');
    }
  };

  const handleSetPresence = async (payload: {
    onlineStatus: DiscordOnlineStatus;
    applyToAllAccounts: boolean;
    scheduleMode?: PresenceScheduleMode;
    timezone?: string;
    activities: ActivityItem[];
  }): Promise<{ assetWarnings?: string[] }> => {
    const data = await postMutation<{
      state?: AppEngineState;
      assetWarnings?: string[];
      error?: string;
    }>('/api/presence/set', payload);
    return { assetWarnings: data.assetWarnings };
  };

  const handleClearPresence = async () => {
    await postMutation('/api/presence/clear');
  };

  const handleUpdateVoiceConfig = async (next: VoiceAnchorConfig) => {
    await postMutation('/api/voice/config', next);
  };

  const handleJoinVoice = async () => {
    await postMutation('/api/voice/join');
  };

  const handleLeaveVoice = async () => {
    await postMutation('/api/voice/leave');
  };

  const handleConnectBot = async (botToken: string) => {
    await postMutation('/api/discord/connect-bot', { botToken });
  };

  const handleDisconnectAll = async () => {
    await postMutation('/api/discord/disconnect');
  };

  if (initError) {
    return (
      <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-[#121722] border border-white/10 p-6 text-center space-y-4">
          <h1 className="font-display text-lg font-bold text-white">
            تعذر تشغيل مركز التحكم
          </h1>
          <p className="text-xs text-slate-400">{initError}</p>
          <button
            type="button"
            onClick={() => void initSession()}
            className="rounded-lg bg-[#5865F2] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#4752C4]"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  if (!engineState) {
    return (
      <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl space-y-6 animate-pulse">
          <div className="h-12 rounded-xl bg-[#121722] border border-white/8" />
          <div className="h-64 rounded-xl bg-[#121722] border border-white/8" />
        </div>
      </div>
    );
  }

  const quests = (selectedAccount?.quests ?? []).filter((q) => !isPlayQuestType(q.type));
  const runningQuestsCount = quests.filter((q) => q.status === 'running').length;

  const pageTitleMap: Record<ActiveTab, string> = {
    quests: 'مهام ديسكورد',
    presence: 'الحالة والنشاط المخصص',
    profile: 'بروفايل ديسكورد والشارات',
    voice: 'الروم الصوتي والبث',
    connect: 'الحسابات واستضافة جافا',
  };

  return (
    <div className="min-h-screen bg-[#0B0E14] text-slate-100 flex">
      <SidebarNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        accounts={engineState.accounts}
        selectedAccount={selectedAccount}
        bot={engineState.bot}
        presence={engineState.presence}
        voiceConnected={engineState.voiceSession.connected}
        runningQuestsCount={runningQuestsCount}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="border-b border-white/8 bg-[#0B0E14]/95 px-5 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح قائمة التنقل"
              className="lg:hidden rounded-lg border border-white/10 bg-[#121722] p-2 text-slate-200 hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#5865F2]"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="hidden sm:block text-xs text-slate-400 truncate">
                لوحة التحكم / {pageTitleMap[activeTab]}
              </p>
              <h1 className="font-display text-base sm:text-lg font-bold text-white truncate">
                {pageTitleMap[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {activeTab === 'quests' ? (
              selectedAccount ? (
                <button
                  type="button"
                  onClick={() => void handleToggleAutoSolveQuests(true)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#5865F2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#4752C4] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  {engineState.autoSolveNewQuests
                    ? 'فحص وتفعيل الكويستات فوراً'
                    : 'تفعيل أي كويست تلقائياً'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveTab('connect')}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap shrink-0"
                >
                  إدارة الحسابات والبوت
                </button>
              )
            ) : activeTab === 'voice' ? (
              <button
                type="button"
                onClick={() =>
                  void (engineState.voiceSession.connected
                    ? handleLeaveVoice()
                    : handleJoinVoice())
                }
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  engineState.voiceSession.connected
                    ? 'bg-red-500/15 text-red-300 border border-red-500/30 hover:bg-red-500/25'
                    : 'bg-[#5865F2] text-white hover:bg-[#4752C4]'
                }`}
              >
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                {engineState.voiceSession.connected
                  ? 'مغادرة الروم الصوتي'
                  : 'تثبيت الروم الآن'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('quests')}
                className="inline-flex items-center gap-2 rounded-lg border border-white/12 bg-white/5 px-4 py-2 text-xs font-medium text-white hover:bg-white/10 whitespace-nowrap shrink-0"
              >
                العودة للمهام
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-5 lg:px-8 py-6 max-w-[1360px] w-full mx-auto">
          {actionBanner && (
            <div
              role="alert"
              className="mb-6 rounded-lg bg-red-500/10 border border-red-500/25 px-4 py-3 text-xs text-red-300"
            >
              {actionBanner}
            </div>
          )}

          {activeTab === 'quests' && (
            <QuestsView
              accounts={engineState.accounts}
              selectedAccount={selectedAccount}
              presence={engineState.presence}
              safeQuestMode={engineState.safeQuestMode}
              autoSolveNewQuests={engineState.autoSolveNewQuests}
              lastAutoQuestScanAt={engineState.lastAutoQuestScanAt}
              nextAutoQuestScanAt={engineState.nextAutoQuestScanAt}
              onAddAccount={handleAddAccount}
              onSelectAccount={handleSelectAccount}
              onRefreshQuests={handleRefreshQuests}
              onToggleSafeMode={handleToggleSafeMode}
              onToggleAutoSolveQuests={handleToggleAutoSolveQuests}
              onToggleQuest={(id) => void handleToggleQuest(id)}
              onGoPresence={() => setActiveTab('presence')}
            />
          )}

          {activeTab === 'presence' && (
            <PresenceStudioView
              accounts={engineState.accounts}
              selectedAccount={selectedAccount}
              presence={engineState.presence}
              onSearchGames={handleSearchGames}
              onSearchMusic={handleSearchMusic}
              onSearchShows={handleSearchShows}
              onSearchProfiles={handleSearchProfiles}
              onUploadMedia={handleUploadMedia}
              onCheckImages={handleCheckActivityImages}
              onSetPresence={handleSetPresence}
              onClearPresence={handleClearPresence}
              onGoConnect={() => setActiveTab('connect')}
            />
          )}

          {activeTab === 'profile' && (
            <DiscordProfileView
              selectedAccount={selectedAccount}
              voiceSession={engineState.voiceSession}
              onRefreshProfile={handleRefreshProfile}
              onUpdateProfile={handleUpdateProfile}
              onRestoreBackup={handleRestoreProfileBackup}
              onSearchProfiles={handleSearchProfiles}
              onDownloadMedia={handleDownloadMedia}
              onApplyPresetPresence={handleSetPresence}
              onGoConnect={() => setActiveTab('connect')}
            />
          )}

          {activeTab === 'voice' && (
            <VoiceStreamView
              accounts={engineState.accounts}
              selectedAccount={selectedAccount}
              bot={engineState.bot}
              config={engineState.voiceConfig}
              session={engineState.voiceSession}
              onUpdateConfig={handleUpdateVoiceConfig}
              onJoinVoice={handleJoinVoice}
              onLeaveVoice={handleLeaveVoice}
              onGoConnect={() => setActiveTab('connect')}
            />
          )}

          {activeTab === 'connect' && (
            <ConnectExportView
              accounts={engineState.accounts}
              selectedAccountId={engineState.selectedAccountId}
              bot={engineState.bot}
              voiceConfig={engineState.voiceConfig}
              presence={engineState.presence}
              logs={engineState.logs}
              onAddAccount={handleAddAccount}
              onSelectAccount={handleSelectAccount}
              onRemoveAccount={handleRemoveAccount}
              onConnectBot={handleConnectBot}
              onDisconnectAll={handleDisconnectAll}
            />
          )}
        </main>
      </div>
    </div>
  );
}
