import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Menu, Play, Radio } from 'lucide-react';
import { AuthGateView } from './components/AuthGateView';
import { ConnectExportView } from './components/ConnectExportView';
import { DiscordProfileView } from './components/DiscordProfileView';
import { PresenceStudioView } from './components/PresenceStudioView';
import { QuestsView } from './components/QuestsView';
import { SidebarNav, type ActiveTab } from './components/SidebarNav';
import { VoiceStreamView } from './components/VoiceStreamView';
import {
  buildWorkspaceVoicePatch,
  ensureAndLoadCloudWorkspace,
  linkDiscordIdentityInCloud,
  removeDiscordAccountFromCloud,
  saveDiscordAccountToCloud,
  syncWorkspaceProgressToCloud,
} from './lib/cloudWorkspace';
import { auth, googleProvider } from './lib/firebase';
import { isPlayQuestType } from './lib/questEngine';
import type {
  ActivityImageCheckResult,
  ActivityItem,
  AppEngineState,
  DetectableGame,
  DiscordOAuthStatus,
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

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [discordStatus, setDiscordStatus] = useState<DiscordOAuthStatus>({
    connected: false,
    configured: false,
    user: null,
    callbackUrls: [],
  });
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'synced' | 'syncing' | 'discord-session'>('synced');

  const sessionTokenRef = useRef<string | null>(null);
  const cloudHydratedUidRef = useRef<string | null>(null);
  const lastSyncedSignatureRef = useRef<string>('');
  const latestStateRef = useRef<AppEngineState | null>(null);

  useEffect(() => {
    latestStateRef.current = engineState;
  }, [engineState]);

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

  const fetchDiscordStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/discord/status', {
        credentials: 'include',
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as DiscordOAuthStatus;
        setDiscordStatus(data);
        return data;
      }
    } catch {
      // Ignore transient status fetch failure
    }
    return null;
  }, []);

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
    let firebaseLoaded = false;
    let discordLoaded = false;
    const maybeReady = () => {
      if (firebaseLoaded && discordLoaded) setAuthReady(true);
    };

    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
        cloudHydratedUidRef.current = null;
        lastSyncedSignatureRef.current = '';
      }
      firebaseLoaded = true;
      maybeReady();
    });

    void fetchDiscordStatus().finally(() => {
      discordLoaded = true;
      maybeReady();
    });

    void initSession();

    return () => unsub();
  }, [fetchDiscordStatus, initSession]);

  const isAuthenticated = Boolean(firebaseUser || discordStatus.connected);

  // Hydrate cloud workspace & auto-restore saved Discord accounts once signed in with Firebase
  useEffect(() => {
    if (!authReady || !firebaseUser || !engineState || !sessionTokenRef.current) return;
    if (cloudHydratedUidRef.current === firebaseUser.uid) return;
    cloudHydratedUidRef.current = firebaseUser.uid;

    let cancelled = false;
    const hydrateFromCloud = async () => {
      setCloudSyncStatus('syncing');
      try {
        const { workspace, savedAccounts } = await ensureAndLoadCloudWorkspace({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          photoUrl: firebaseUser.photoURL,
          discordUser: discordStatus.user,
          fallbackState: engineState,
        });
        if (cancelled) return;

        const nextVoice = buildWorkspaceVoicePatch(workspace, engineState.voiceConfig);
        const hydrateRes = await authorizedFetch('/api/workspace/hydrate', {
          method: 'POST',
          body: JSON.stringify({
            safeQuestMode: workspace.safeQuestMode,
            autoSolveNewQuests: workspace.autoSolveNewQuests,
            badgeHoursTotal: workspace.badgeHoursTotal,
            voiceConfig: nextVoice,
            presence: {
              onlineStatus: workspace.presenceOnlineStatus,
              scheduleMode: workspace.presenceScheduleMode,
              timezone: workspace.presenceTimezone,
              activities: workspace.presenceActivities,
            },
          }),
        });
        if (hydrateRes.ok && !cancelled) {
          const payload = (await hydrateRes.json()) as { state: AppEngineState };
          setEngineState(payload.state);
        }

        // Restore saved Discord accounts not yet connected in RAM
        const currentIds = new Set(
          (latestStateRef.current?.accounts ?? []).map((a) => a.id)
        );
        for (const saved of savedAccounts) {
          if (cancelled) break;
          if (currentIds.has(saved.discordId)) continue;
          try {
            const addRes = await authorizedFetch('/api/accounts/add', {
              method: 'POST',
              body: JSON.stringify({ userToken: saved.token }),
            });
            if (addRes.ok && !cancelled) {
              const added = (await addRes.json()) as { state?: AppEngineState };
              if (added.state) setEngineState(added.state);
            }
          } catch {
            // Keep loading remaining saved accounts
          }
        }
      } catch (err) {
        console.error('Cloud hydration error:', err);
      } finally {
        if (!cancelled) setCloudSyncStatus('synced');
      }
    };

    void hydrateFromCloud();
    return () => {
      cancelled = true;
    };
  }, [authReady, firebaseUser, engineState, discordStatus.user, authorizedFetch]);

  // Link Discord OAuth user metadata into Firebase doc if user links Discord after Google sign-in
  useEffect(() => {
    if (!firebaseUser || !discordStatus.user) return;
    void linkDiscordIdentityInCloud(firebaseUser.uid, discordStatus.user).catch(() => undefined);
  }, [firebaseUser, discordStatus.user]);

  // Debounced cloud progress sync whenever meaningful workspace state changes
  useEffect(() => {
    if (!firebaseUser || !engineState || cloudHydratedUidRef.current !== firebaseUser.uid) {
      return;
    }

    const completedQuestsCount = engineState.accounts.reduce(
      (sum, acc) => sum + acc.quests.filter((q) => q.status === 'completed').length,
      0
    );
    const sig = JSON.stringify({
      safeQuestMode: engineState.safeQuestMode,
      autoSolveNewQuests: engineState.autoSolveNewQuests,
      badgeHoursTotal: Math.floor(engineState.voiceSession.badgeHoursTotal * 100) / 100,
      completedQuestsCount,
      presence: {
        onlineStatus: engineState.presence.onlineStatus,
        scheduleMode: engineState.presence.scheduleMode,
        timezone: engineState.presence.timezone,
        activities: engineState.presence.activities,
      },
      voiceConfig: engineState.voiceConfig,
    });

    if (!lastSyncedSignatureRef.current) {
      lastSyncedSignatureRef.current = sig;
      return;
    }
    if (sig === lastSyncedSignatureRef.current) return;

    const timer = window.setTimeout(() => {
      lastSyncedSignatureRef.current = sig;
      setCloudSyncStatus('syncing');
      void syncWorkspaceProgressToCloud(firebaseUser.uid, engineState)
        .catch(() => undefined)
        .finally(() => setCloudSyncStatus('synced'));
    }, 1500);

    return () => window.clearTimeout(timer);
  }, [firebaseUser, engineState]);

  const selectedAccount = useMemo(() => {
    if (!engineState || engineState.accounts.length === 0) return null;
    return (
      engineState.accounts.find((a) => a.id === engineState.selectedAccountId) ??
      engineState.accounts[0]
    );
  }, [engineState]);

  // Poll server state smoothly when authenticated & connected
  useEffect(() => {
    if (!engineState || !isAuthenticated) return;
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
  }, [engineState, isAuthenticated, authorizedFetch, initSession]);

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

  const handleSignInGoogle = async () => {
    setAuthError(null);
    setGoogleLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'تعذر إتمام تسجيل الدخول عبر جوجل.'
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleDiscordConnected = async () => {
    await fetchDiscordStatus();
  };

  const handleSignOut = async () => {
    try {
      await signOut(auth).catch(() => undefined);
      await fetch('/api/auth/discord/logout', {
        method: 'POST',
        credentials: 'include',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      }).catch(() => undefined);
      cloudHydratedUidRef.current = null;
      lastSyncedSignatureRef.current = '';
      setDiscordStatus((prev) => ({ ...prev, connected: false, user: null }));
    } catch {
      // Ignore signout error
    }
  };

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
    const cleanToken = userToken.trim().replace(/^"(.*)"$/, '$1');
    const data = await postMutation<{ state?: AppEngineState; error?: string }>(
      '/api/accounts/add',
      { userToken: cleanToken }
    );
    if (firebaseUser && data.state) {
      const added =
        data.state.accounts.find((a) => a.id === data.state?.selectedAccountId) ??
        data.state.accounts[0];
      if (added) {
        await saveDiscordAccountToCloud({
          uid: firebaseUser.uid,
          discordId: added.id,
          username: added.username,
          globalName: added.globalName,
          avatarUrl: added.avatarUrl,
          token: cleanToken,
          completedQuestsCount: added.quests.filter((q) => q.status === 'completed').length,
        }).catch(() => undefined);
      }
    }
  };

  const handleSelectAccount = async (accountId: string) => {
    await postMutation(`/api/accounts/${encodeURIComponent(accountId)}/select`);
  };

  const handleRemoveAccount = async (accountId: string) => {
    await postMutation(`/api/accounts/${encodeURIComponent(accountId)}/remove`);
    if (firebaseUser) {
      await removeDiscordAccountFromCloud(firebaseUser.uid, accountId).catch(() => undefined);
    }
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
      <div className="min-h-screen bg-black text-white flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-[#0A0A0A] border border-white/15 p-6 text-center space-y-4">
          <h1 className="font-display text-lg font-bold text-white">
            تعذر تشغيل Damnit
          </h1>
          <p className="text-xs text-zinc-400">{initError}</p>
          <button
            type="button"
            onClick={() => void initSession()}
            className="rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black hover:bg-zinc-200"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  if (!authReady || !engineState) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center p-6">
        <div className="w-full max-w-4xl space-y-6 animate-pulse">
          <div className="h-12 rounded-xl bg-[#0B0B0B] border border-white/10" />
          <div className="h-64 rounded-xl bg-[#0B0B0B] border border-white/10" />
        </div>
      </div>
    );
  }

  // Strictly gate ALL controls behind Authentication (Discord OAuth or Google Sign-In)
  if (!isAuthenticated) {
    return (
      <AuthGateView
        googleLoading={googleLoading}
        authError={authError}
        discordStatus={discordStatus}
        onSignInGoogle={handleSignInGoogle}
        onDiscordConnected={handleDiscordConnected}
      />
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

  const authUserLabel =
    discordStatus.user?.globalName ||
    firebaseUser?.displayName ||
    firebaseUser?.email ||
    'مستخدم Damnit';
  const authUserAvatar =
    discordStatus.user?.avatarUrl || firebaseUser?.photoURL || null;

  return (
    <div className="min-h-screen bg-black text-white flex">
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
        authUserLabel={authUserLabel}
        authUserAvatar={authUserAvatar}
        discordOAuthUser={discordStatus.user}
        cloudSyncStatus={firebaseUser ? cloudSyncStatus : 'discord-session'}
        onSignOut={handleSignOut}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="border-b border-white/12 bg-black/95 px-5 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="فتح قائمة التنقل"
              className="lg:hidden rounded-lg border border-white/15 bg-[#0A0A0A] p-2 text-white hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <p className="hidden sm:block text-xs text-zinc-400 truncate">
                <span dir="ltr">Damnit</span> / {pageTitleMap[activeTab]}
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
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black hover:bg-zinc-200 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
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
                  className="inline-flex items-center gap-2 rounded-lg border border-white/20 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15 whitespace-nowrap shrink-0"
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
                className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  engineState.voiceSession.connected
                    ? 'bg-black text-white border border-white/30 hover:bg-white/10'
                    : 'bg-white text-black hover:bg-zinc-200'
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
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/8 px-4 py-2 text-xs font-medium text-white hover:bg-white/15 whitespace-nowrap shrink-0"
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
              className="mb-6 rounded-lg bg-[#0A0A0A] border border-white/25 px-4 py-3 text-xs text-white"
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
