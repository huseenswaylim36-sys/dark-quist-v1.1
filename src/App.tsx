import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Command, LayoutDashboard, ListChecks, Menu, Play, PlugZap, Radio, RefreshCw, Sparkles, UserCheck, Wrench, X } from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { AccountToolsView } from './components/AccountToolsView';
import { AuthGateView } from './components/AuthGateView';
import { ConnectExportView } from './components/ConnectExportView';
import { DiscordProfileView } from './components/DiscordProfileView';
import { OverviewView } from './components/OverviewView';
import { PresenceStudioView } from './components/PresenceStudioView';
import { QuestsView } from './components/QuestsView';
import { SidebarNav, type ActiveTab } from './components/SidebarNav';
import { VoiceStreamView } from './components/VoiceStreamView';
import {
  buildWorkspaceSnapshotFromState,
  buildWorkspaceVoicePatch,
  clearLocalEncryptedVault,
  ensureAndLoadCloudWorkspace,
  exportEncryptedDamnitBackup,
  extractDiscordIdFromToken,
  importEncryptedDamnitBackup,
  linkDiscordIdentityInCloud,
  loadLocalEncryptedVault,
  removeBotTokenFromCloud,
  removeDiscordAccountFromCloud,
  saveBotTokenToCloud,
  saveDiscordAccountToCloud,
  saveLocalEncryptedVault,
  syncWorkspaceProgressToCloud,
  type LocalVaultTokenEntry,
} from './lib/cloudWorkspace';
import { auth, browserPopupRedirectResolver, googleProvider } from './lib/firebase';
import { createInitialEngineState } from './lib/questEngine';
import type {
  AccountVoiceConfig,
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
  QueueEpisodeItem,
  VoiceAnchorConfig,
} from './lib/types';

interface LocalOwnerWorkspaceMirror {
  accountVoiceConfigs?: Record<string, AccountVoiceConfig>;
  includeDesktopPlayInAutoSolve?: boolean;
}

function readLocalOwnerMirror(ownerKey: string | null): LocalOwnerWorkspaceMirror {
  if (!ownerKey) return {};
  try {
    const raw = localStorage.getItem(`damnit_ws_${ownerKey}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LocalOwnerWorkspaceMirror;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalOwnerMirror(
  ownerKey: string | null,
  state: AppEngineState
) {
  if (!ownerKey) return;
  try {
    const payload: LocalOwnerWorkspaceMirror = {
      accountVoiceConfigs: state.accountVoiceConfigs ?? {},
      includeDesktopPlayInAutoSolve: Boolean(state.includeDesktopPlayInAutoSolve),
    };
    localStorage.setItem(`damnit_ws_${ownerKey}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('quests');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickPopupOpen, setQuickPopupOpen] = useState(false);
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
  const [cloudSyncStatus, setCloudSyncStatus] = useState<'synced' | 'syncing' | 'error' | 'discord-session'>('synced');
  const [cloudSyncError, setCloudSyncError] = useState<string | null>(null);

  const sessionTokenRef = useRef<string | null>(null);
  const boundOwnerKeyRef = useRef<string | null>(null);
  const hydratedOwnerKeyRef = useRef<string | null>(null);
  const lastSyncedSignatureRef = useRef<string>('');
  const latestStateRef = useRef<AppEngineState | null>(null);
  const cloudSyncTimerRef = useRef<number | null>(null);
  const pendingCloudUidRef = useRef<string | null>(null);
  const pendingCloudSigRef = useRef<string>('');
  const localTokensRef = useRef<Map<string, LocalVaultTokenEntry>>(new Map());
  const localBotTokenRef = useRef<string | null>(null);
  const localVaultTimerRef = useRef<number | null>(null);
  const lastLocalVaultSigRef = useRef<string>('');
  const googleAttemptRef = useRef<number>(0);
  const googleTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    latestStateRef.current = engineState;
  }, [engineState]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickPopupOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setQuickPopupOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const persistLocalVault = useCallback(
    async (ownerKey: string | null, state: AppEngineState | null) => {
      if (!ownerKey || !state) return;
      await saveLocalEncryptedVault(ownerKey, {
        accountTokens: Array.from(localTokensRef.current.values()),
        botToken: localBotTokenRef.current,
        workspaceSnapshot: buildWorkspaceSnapshotFromState(state),
      });
    },
    []
  );

  const scheduleLocalVaultPersist = useCallback(
    (ownerKey: string, state: AppEngineState) => {
      const sig = JSON.stringify({
        accounts: state.accounts.map((a) => ({ id: a.id, role: a.role })),
        primaryAccountId: state.primaryAccountId ?? null,
        voiceConfig: state.voiceConfig,
        accountVoiceConfigs: state.accountVoiceConfigs ?? {},
        presence: state.presence,
        accountPresences: state.accountPresences ?? {},
        statusRotator: state.statusRotator,
        alertConfig: state.alertConfig,
        scheduledMessages: state.scheduledMessages ?? [],
        safeQuestMode: state.safeQuestMode,
        autoSolveNewQuests: state.autoSolveNewQuests,
        includeDesktopPlayInAutoSolve: Boolean(state.includeDesktopPlayInAutoSolve),
      });
      if (sig === lastLocalVaultSigRef.current) return;
      lastLocalVaultSigRef.current = sig;

      if (localVaultTimerRef.current !== null) {
        window.clearTimeout(localVaultTimerRef.current);
      }
      localVaultTimerRef.current = window.setTimeout(() => {
        localVaultTimerRef.current = null;
        const latest = latestStateRef.current;
        if (!latest) return;
        void persistLocalVault(ownerKey, latest);
      }, 2500);
    },
    [persistLocalVault]
  );

  const activeOwnerKey = useMemo(() => {
    if (firebaseUser) return `fb:${firebaseUser.uid}`;
    if (discordStatus.connected && discordStatus.user?.id) {
      return `dc:${discordStatus.user.id}`;
    }
    return null;
  }, [firebaseUser, discordStatus.connected, discordStatus.user?.id]);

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

  const bindAuthenticatedSession = useCallback(
    async (user: User | null, discordConnected: boolean): Promise<AppEngineState | null> => {
      try {
        let payload: { idToken?: string } = {};
        if (user) {
          const idToken = await user.getIdToken();
          payload = { idToken };
        } else if (!discordConnected) {
          return null;
        }
        const res = await authorizedFetch('/api/session/bind-auth', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        if (!res.ok) return null;
        const data = (await res.json()) as {
          sessionToken: string;
          state: AppEngineState;
        };
        sessionTokenRef.current = data.sessionToken;
        setEngineState(data.state);
        return data.state;
      } catch {
        return null;
      }
    },
    [authorizedFetch]
  );

  useEffect(() => {
    let firebaseLoaded = false;
    let discordLoaded = false;
    const maybeReady = () => {
      if (firebaseLoaded && discordLoaded) setAuthReady(true);
    };

    const unsub = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (!user) {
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
  const hasEngineState = Boolean(engineState);

  // Bind authenticated owner session & hydrate per-owner cloud/local workspace
  useEffect(() => {
    if (!authReady || !hasEngineState) return;
    if (!activeOwnerKey) {
      boundOwnerKeyRef.current = null;
      hydratedOwnerKeyRef.current = null;
      return;
    }
    if (hydratedOwnerKeyRef.current === activeOwnerKey && boundOwnerKeyRef.current === activeOwnerKey) {
      return;
    }

    let cancelled = false;
    const bindAndHydrate = async () => {
      setCloudSyncError(null);
      setCloudSyncStatus(firebaseUser ? 'syncing' : 'discord-session');
      lastSyncedSignatureRef.current = '';
      let syncFailed = false;
      try {
        const boundState = await bindAuthenticatedSession(
          firebaseUser,
          discordStatus.connected
        );
        if (!boundState || cancelled) {
          return;
        }
        boundOwnerKeyRef.current = activeOwnerKey;

        const localMirror = readLocalOwnerMirror(activeOwnerKey);
        const localVault = await loadLocalEncryptedVault(activeOwnerKey);
        if (cancelled) return;

        // If user linked both Google and Discord, also reconcile any tokens saved under dc:<discordId>
        const extraDiscordVault =
          firebaseUser && discordStatus.user?.id
            ? await loadLocalEncryptedVault(`dc:${discordStatus.user.id}`)
            : null;
        if (cancelled) return;

        localTokensRef.current = new Map(
          (localVault?.accountTokens ?? []).map((t) => [t.discordId, t])
        );
        for (const extraToken of extraDiscordVault?.accountTokens ?? []) {
          if (!localTokensRef.current.has(extraToken.discordId)) {
            localTokensRef.current.set(extraToken.discordId, extraToken);
          }
        }
        localBotTokenRef.current = localVault?.botToken ?? extraDiscordVault?.botToken ?? null;

        if (firebaseUser) {
          const { workspace, savedAccounts, savedBotToken } = await ensureAndLoadCloudWorkspace({
            uid: firebaseUser.uid,
            email: firebaseUser.email,
            displayName: firebaseUser.displayName,
            photoUrl: firebaseUser.photoURL,
            discordUser: discordStatus.user,
            fallbackState: boundState,
          });
          if (cancelled) return;

          const cloudSavedIds = new Set(savedAccounts.map((acc) => acc.discordId));
          for (const acc of savedAccounts) {
            localTokensRef.current.set(acc.discordId, {
              discordId: acc.discordId,
              username: acc.username,
              globalName: acc.globalName,
              avatarUrl: acc.avatarUrl,
              token: acc.token,
            });
          }
          if (savedBotToken) {
            localBotTokenRef.current = savedBotToken;
          }

          // Export sealed tokens from the server session/vault so accounts added via another device or Discord session also reach Firestore
          try {
            const idToken = await firebaseUser.getIdToken();
            const sealedRes = await authorizedFetch('/api/workspace/sealed-cloud-export', {
              method: 'POST',
              body: JSON.stringify({ idToken }),
            });
            if (sealedRes.ok && !cancelled) {
              const sealedData = (await sealedRes.json()) as {
                accounts?: Array<{
                  discordId: string;
                  username: string;
                  globalName: string;
                  avatarUrl: string | null;
                  encryptedToken: string;
                  completedQuestsCount: number;
                }>;
                sealedBotToken?: string | null;
                botUsername?: string | null;
              };
              for (const sAcc of sealedData.accounts ?? []) {
                if (!cloudSavedIds.has(sAcc.discordId)) {
                  await saveDiscordAccountToCloud({
                    uid: firebaseUser.uid,
                    discordId: sAcc.discordId,
                    username: sAcc.username,
                    globalName: sAcc.globalName,
                    avatarUrl: sAcc.avatarUrl,
                    encryptedTokenOverride: sAcc.encryptedToken,
                    completedQuestsCount: sAcc.completedQuestsCount,
                    fallbackState: boundState,
                  });
                  cloudSavedIds.add(sAcc.discordId);
                }
              }
              if (!savedBotToken && sealedData.sealedBotToken) {
                const botId = boundState.bot.username ? extractDiscordIdFromToken(localBotTokenRef.current ?? '') : null;
                if (botId) {
                  await saveBotTokenToCloud({
                    uid: firebaseUser.uid,
                    botId,
                    encryptedTokenOverride: sealedData.sealedBotToken,
                    botUsername: sealedData.botUsername ?? boundState.bot.username,
                    fallbackState: boundState,
                  });
                }
              }
            }
          } catch (sealErr) {
            console.error('Sealed cloud token export warning:', sealErr);
          }

          // Push any local browser vault tokens still missing from Firestore
          for (const localTok of localTokensRef.current.values()) {
            if (!cloudSavedIds.has(localTok.discordId)) {
              try {
                await saveDiscordAccountToCloud({
                  uid: firebaseUser.uid,
                  discordId: localTok.discordId,
                  username: localTok.username,
                  globalName: localTok.globalName,
                  avatarUrl: localTok.avatarUrl,
                  token: localTok.token,
                  fallbackState: boundState,
                });
                cloudSavedIds.add(localTok.discordId);
              } catch (saveErr) {
                syncFailed = true;
                console.error('Cloud save missing account failed:', saveErr);
              }
            }
          }
          if (!savedBotToken && localBotTokenRef.current) {
            try {
              await saveBotTokenToCloud({
                uid: firebaseUser.uid,
                botToken: localBotTokenRef.current,
                botUsername: boundState.bot.username,
                fallbackState: boundState,
              });
            } catch (botSaveErr) {
              syncFailed = true;
              console.error('Cloud save bot token failed:', botSaveErr);
            }
          }

          const baseVoice = boundState.voiceConfig;
          const nextVoice = buildWorkspaceVoicePatch(workspace, baseVoice);
          const mergedAccountVoice = {
            ...(localMirror.accountVoiceConfigs ?? {}),
            ...(localVault?.workspaceSnapshot?.accountVoiceConfigs ?? {}),
            ...(workspace.accountVoiceConfigs ?? {}),
            ...(boundState.accountVoiceConfigs ?? {}),
          };
          const mergedAccountPresences = {
            ...(localVault?.workspaceSnapshot?.accountPresences ?? {}),
            ...(workspace.accountPresences ?? {}),
            ...(boundState.accountPresences ?? {}),
          };
          const serverHasPresence =
            boundState.presence.active ||
            boundState.presence.activities.some((a) => a.enabled && a.name.trim()) ||
            Boolean(boundState.presence.customStatusText?.trim()) ||
            Boolean(boundState.presence.customStatusEmoji?.trim());
          const cloudHasPresence = Boolean(
            workspace.presenceActive ||
              workspace.presenceActivities?.some((a) => a.enabled && a.name?.trim()) ||
              workspace.presenceCustomStatusText?.trim() ||
              workspace.presenceCustomStatusEmoji?.trim() ||
              (workspace.presenceOnlineStatus && workspace.presenceOnlineStatus !== 'online')
          );

          const serverHasConfiguredVoice = Boolean(
            boundState.voiceConfig.guildId && boundState.voiceConfig.channelId
          );
          const cloudHasConfiguredWorkspace = Boolean(
            (workspace.voiceGuildId && workspace.voiceChannelId) ||
              workspace.voiceConnected ||
              workspace.statusRotator?.enabled ||
              workspace.alertConfig?.webhookUrl ||
              (workspace.scheduledMessages?.length ?? 0) > 0
          );

          const hydratePayload: Record<string, unknown> = {
            badgeHoursTotal: Math.max(
              workspace.badgeHoursTotal || 0,
              localVault?.workspaceSnapshot?.badgeHoursTotal || 0,
              boundState.voiceSession.badgeHoursTotal || 0
            ),
            accountVoiceConfigs: mergedAccountVoice,
            accountPresences: mergedAccountPresences,
          };

          if (!boundState.security?.lastSavedAt || (!serverHasConfiguredVoice && cloudHasConfiguredWorkspace)) {
            hydratePayload.safeQuestMode = workspace.safeQuestMode;
            hydratePayload.autoSolveNewQuests = workspace.autoSolveNewQuests;
            hydratePayload.includeDesktopPlayInAutoSolve =
              typeof workspace.includeDesktopPlayInAutoSolve === 'boolean'
                ? workspace.includeDesktopPlayInAutoSolve
                : Boolean(localMirror.includeDesktopPlayInAutoSolve);
            if (!serverHasConfiguredVoice && workspace.voiceGuildId && workspace.voiceChannelId) {
              hydratePayload.voiceConfig = nextVoice;
            }
            if (workspace.voiceConnected && !boundState.voiceSession.connected) {
              hydratePayload.autoJoinVoice = true;
            }
            if (workspace.statusRotator && !boundState.statusRotator?.enabled) {
              hydratePayload.statusRotator = workspace.statusRotator;
            }
            if (workspace.alertConfig && !boundState.alertConfig?.webhookUrl) {
              hydratePayload.alertConfig = workspace.alertConfig;
            }
            if (
              Array.isArray(workspace.scheduledMessages) &&
              workspace.scheduledMessages.length > 0 &&
              (boundState.scheduledMessages?.length ?? 0) === 0
            ) {
              hydratePayload.scheduledMessages = workspace.scheduledMessages;
            }
          }

          if (!serverHasPresence && cloudHasPresence) {
            hydratePayload.presence = {
              active: Boolean(workspace.presenceActive),
              onlineStatus: workspace.presenceOnlineStatus,
              applyToAllAccounts: Boolean(workspace.presenceApplyToAllAccounts),
              scheduleMode: workspace.presenceScheduleMode,
              timezone: workspace.presenceTimezone,
              keepAlive247: workspace.presenceKeepAlive247 !== false,
              customStatusText: workspace.presenceCustomStatusText ?? '',
              customStatusEmoji: workspace.presenceCustomStatusEmoji ?? '',
              activities: workspace.presenceActivities,
            };
          }

          let latestBound = boundState;
          const hydrateRes = await authorizedFetch('/api/workspace/hydrate', {
            method: 'POST',
            body: JSON.stringify(hydratePayload),
          });
          if (hydrateRes.ok && !cancelled) {
            const payload = (await hydrateRes.json()) as { state: AppEngineState };
            latestBound = payload.state;
            setEngineState(payload.state);
          }

          // Restore saved accounts from Firestore + Local Vault if missing on server
          const mergedSavedTokens = new Map<string, string>();
          for (const saved of savedAccounts) {
            mergedSavedTokens.set(saved.discordId, saved.token);
          }
          for (const lv of localTokensRef.current.values()) {
            if (!mergedSavedTokens.has(lv.discordId)) {
              mergedSavedTokens.set(lv.discordId, lv.token);
            }
          }

          const currentIds = new Set(latestBound.accounts.map((a) => a.id));
          for (const [discordId, token] of mergedSavedTokens.entries()) {
            if (cancelled) break;
            if (currentIds.has(discordId)) continue;
            try {
              const addRes = await authorizedFetch('/api/accounts/add', {
                method: 'POST',
                body: JSON.stringify({ userToken: token }),
              });
              if (addRes.ok && !cancelled) {
                const added = (await addRes.json()) as { state?: AppEngineState };
                if (added.state) {
                  latestBound = added.state;
                  setEngineState(added.state);
                }
              }
            } catch {
              // Keep loading remaining saved accounts
            }
          }

          if (
            workspace.primaryAccountId &&
            latestBound.primaryAccountId !== workspace.primaryAccountId &&
            latestBound.accounts.some((a) => a.id === workspace.primaryAccountId) &&
            !cancelled
          ) {
            const primRes = await authorizedFetch('/api/workspace/hydrate', {
              method: 'POST',
              body: JSON.stringify({ primaryAccountId: workspace.primaryAccountId }),
            });
            if (primRes.ok && !cancelled) {
              const primData = (await primRes.json()) as { state?: AppEngineState };
              if (primData.state) {
                latestBound = primData.state;
                setEngineState(primData.state);
              }
            }
          }

          const botToRestore = savedBotToken || localVault?.botToken;
          if (botToRestore && !latestBound.bot.connected && !cancelled) {
            try {
              const botRes = await authorizedFetch('/api/discord/connect-bot', {
                method: 'POST',
                body: JSON.stringify({ botToken: botToRestore }),
              });
              if (botRes.ok && !cancelled) {
                const botData = (await botRes.json()) as { state?: AppEngineState };
                if (botData.state) {
                  latestBound = botData.state;
                  setEngineState(botData.state);
                }
              }
            } catch {
              // Ignore transient bot restore error
            }
          }

          if (!cancelled) {
            await persistLocalVault(activeOwnerKey, latestBound);
            if (discordStatus.user) {
              await linkDiscordIdentityInCloud(firebaseUser.uid, discordStatus.user).catch(() => undefined);
            }
            try {
              await syncWorkspaceProgressToCloud(firebaseUser.uid, latestBound);
              setCloudSyncError(
                syncFailed ? 'تعذر حفظ بعض التوكنات في السحابة — أعد المحاولة من زر المزامنة.' : null
              );
            } catch (syncErr) {
              syncFailed = true;
              console.error('Firestore initial sync warning:', syncErr);
              setCloudSyncError('تعذر مزامنة السحابة حالياً — تحقق من الاتصال أو اضغط «مزامنة السحابة».');
            }
          }
        } else {
          // Discord OAuth User: restore from Browser Encrypted AES-256 Vault + localMirror
          const snap = localVault?.workspaceSnapshot;
          const serverHasPresence =
            boundState.presence.active ||
            boundState.presence.activities.some((a) => a.enabled && a.name.trim()) ||
            Boolean(boundState.presence.customStatusText?.trim()) ||
            Boolean(boundState.presence.customStatusEmoji?.trim());

          const hydratePayload: Record<string, unknown> = {
            badgeHoursTotal: Math.max(
              snap?.badgeHoursTotal || 0,
              boundState.voiceSession.badgeHoursTotal || 0
            ),
            accountVoiceConfigs: {
              ...(localMirror.accountVoiceConfigs ?? {}),
              ...(snap?.accountVoiceConfigs ?? {}),
              ...(boundState.accountVoiceConfigs ?? {}),
            },
            accountPresences: {
              ...(snap?.accountPresences ?? {}),
              ...(boundState.accountPresences ?? {}),
            },
            includeDesktopPlayInAutoSolve:
              typeof snap?.includeDesktopPlayInAutoSolve === 'boolean'
                ? snap.includeDesktopPlayInAutoSolve
                : Boolean(localMirror.includeDesktopPlayInAutoSolve),
          };

          if (snap && !boundState.security?.lastSavedAt) {
            hydratePayload.safeQuestMode = snap.safeQuestMode;
            hydratePayload.autoSolveNewQuests = snap.autoSolveNewQuests;
            hydratePayload.voiceConfig = buildWorkspaceVoicePatch(snap, boundState.voiceConfig);
            if (snap.voiceConnected) {
              hydratePayload.autoJoinVoice = true;
            }
            if (snap.statusRotator) {
              hydratePayload.statusRotator = snap.statusRotator;
            }
            if (snap.alertConfig) {
              hydratePayload.alertConfig = snap.alertConfig;
            }
            if (Array.isArray(snap.scheduledMessages) && snap.scheduledMessages.length > 0) {
              hydratePayload.scheduledMessages = snap.scheduledMessages;
            }
          }

          if (
            !serverHasPresence &&
            snap &&
            (snap.presenceActive ||
              snap.presenceActivities?.some((a) => a.enabled && a.name?.trim()) ||
              snap.presenceCustomStatusText?.trim() ||
              snap.presenceCustomStatusEmoji?.trim() ||
              (snap.presenceOnlineStatus && snap.presenceOnlineStatus !== 'online'))
          ) {
            hydratePayload.presence = {
              active: Boolean(snap.presenceActive),
              onlineStatus: snap.presenceOnlineStatus,
              applyToAllAccounts: Boolean(snap.presenceApplyToAllAccounts),
              scheduleMode: snap.presenceScheduleMode,
              timezone: snap.presenceTimezone,
              keepAlive247: snap.presenceKeepAlive247 !== false,
              customStatusText: snap.presenceCustomStatusText ?? '',
              customStatusEmoji: snap.presenceCustomStatusEmoji ?? '',
              activities: snap.presenceActivities,
            };
          }

          let latestBound = boundState;
          const hydrateRes = await authorizedFetch('/api/workspace/hydrate', {
            method: 'POST',
            body: JSON.stringify(hydratePayload),
          });
          if (hydrateRes.ok && !cancelled) {
            const payload = (await hydrateRes.json()) as { state: AppEngineState };
            latestBound = payload.state;
            setEngineState(payload.state);
          }

          const currentIds = new Set(latestBound.accounts.map((a) => a.id));
          for (const lv of localVault?.accountTokens ?? []) {
            if (cancelled) break;
            if (currentIds.has(lv.discordId)) continue;
            try {
              const addRes = await authorizedFetch('/api/accounts/add', {
                method: 'POST',
                body: JSON.stringify({ userToken: lv.token }),
              });
              if (addRes.ok && !cancelled) {
                const added = (await addRes.json()) as { state?: AppEngineState };
                if (added.state) {
                  latestBound = added.state;
                  setEngineState(added.state);
                }
              }
            } catch {
              // Continue restoring remaining accounts
            }
          }

          if (
            snap?.primaryAccountId &&
            latestBound.primaryAccountId !== snap.primaryAccountId &&
            latestBound.accounts.some((a) => a.id === snap.primaryAccountId) &&
            !cancelled
          ) {
            const primRes = await authorizedFetch('/api/workspace/hydrate', {
              method: 'POST',
              body: JSON.stringify({ primaryAccountId: snap.primaryAccountId }),
            });
            if (primRes.ok && !cancelled) {
              const primData = (await primRes.json()) as { state?: AppEngineState };
              if (primData.state) {
                latestBound = primData.state;
                setEngineState(primData.state);
              }
            }
          }

          if (localVault?.botToken && !latestBound.bot.connected && !cancelled) {
            try {
              const botRes = await authorizedFetch('/api/discord/connect-bot', {
                method: 'POST',
                body: JSON.stringify({ botToken: localVault.botToken }),
              });
              if (botRes.ok && !cancelled) {
                const botData = (await botRes.json()) as { state?: AppEngineState };
                if (botData.state) {
                  latestBound = botData.state;
                  setEngineState(botData.state);
                }
              }
            } catch {
              // Ignore transient bot restore error
            }
          }

          if (!cancelled) {
            await persistLocalVault(activeOwnerKey, latestBound);
          }
        }

        if (!cancelled) {
          hydratedOwnerKeyRef.current = activeOwnerKey;
        }
      } catch (err) {
        syncFailed = true;
        console.error('Owner session bind/hydration error:', err);
        if (!cancelled && firebaseUser) {
          setCloudSyncError('حدث خطأ أثناء تحميل أو مزامنة مساحة جوجل السحابية — اضغط «مزامنة الآن».');
        }
      } finally {
        if (!cancelled) {
          setCloudSyncStatus(
            firebaseUser ? (syncFailed ? 'error' : 'synced') : 'discord-session'
          );
        }
      }
    };

    void bindAndHydrate();
    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    activeOwnerKey,
    firebaseUser,
    discordStatus.connected,
    discordStatus.user,
    hasEngineState,
    bindAuthenticatedSession,
    authorizedFetch,
    persistLocalVault,
  ]);

  // Keep owner-scoped local mirror AND debounced encrypted vault snapshot updated with state changes
  useEffect(() => {
    if (!engineState || !activeOwnerKey || boundOwnerKeyRef.current !== activeOwnerKey) {
      return;
    }
    writeLocalOwnerMirror(activeOwnerKey, engineState);
    scheduleLocalVaultPersist(activeOwnerKey, engineState);
  }, [engineState, activeOwnerKey, scheduleLocalVaultPersist]);

  // Non-cancelling trailing cloud progress sync whenever meaningful workspace state changes
  useEffect(() => {
    if (
      !firebaseUser ||
      !engineState ||
      hydratedOwnerKeyRef.current !== `fb:${firebaseUser.uid}`
    ) {
      return;
    }

    const completedQuestsCount = engineState.accounts.reduce(
      (sum, acc) => sum + acc.quests.filter((q) => q.status === 'completed').length,
      0
    );
    const sig = JSON.stringify({
      primaryAccountId: engineState.primaryAccountId ?? null,
      safeQuestMode: engineState.safeQuestMode,
      autoSolveNewQuests: engineState.autoSolveNewQuests,
      includeDesktopPlayInAutoSolve: Boolean(engineState.includeDesktopPlayInAutoSolve),
      badgeHoursTotal: Math.floor(engineState.voiceSession.badgeHoursTotal * 100) / 100,
      completedQuestsCount,
      presence: {
        active: engineState.presence.active,
        onlineStatus: engineState.presence.onlineStatus,
        applyToAllAccounts: engineState.presence.applyToAllAccounts,
        scheduleMode: engineState.presence.scheduleMode,
        timezone: engineState.presence.timezone,
        keepAlive247: engineState.presence.keepAlive247 !== false,
        customStatusText: engineState.presence.customStatusText ?? '',
        customStatusEmoji: engineState.presence.customStatusEmoji ?? '',
        activities: engineState.presence.activities,
      },
      voiceConnected: engineState.voiceSession.connected,
      voiceConfig: engineState.voiceConfig,
      accountVoiceConfigs: engineState.accountVoiceConfigs,
      accountPresences: engineState.accountPresences ?? {},
      statusRotator: engineState.statusRotator,
      alertConfig: engineState.alertConfig,
      scheduledMessages: engineState.scheduledMessages ?? [],
    });

    if (!lastSyncedSignatureRef.current) {
      lastSyncedSignatureRef.current = sig;
      return;
    }
    if (sig === lastSyncedSignatureRef.current) return;

    pendingCloudUidRef.current = firebaseUser.uid;
    pendingCloudSigRef.current = sig;

    if (cloudSyncTimerRef.current === null) {
      cloudSyncTimerRef.current = window.setTimeout(() => {
        cloudSyncTimerRef.current = null;
        const targetUid = pendingCloudUidRef.current;
        const targetState = latestStateRef.current;
        if (!targetUid || !targetState) return;
        lastSyncedSignatureRef.current = pendingCloudSigRef.current;
        setCloudSyncStatus('syncing');
        void syncWorkspaceProgressToCloud(targetUid, targetState)
          .then(() => {
            setCloudSyncError(null);
            setCloudSyncStatus('synced');
          })
          .catch((err) => {
            console.error('Firestore sync error:', err);
            setCloudSyncError('تعذر مزامنة السحابة — اضغط «مزامنة الآن» لإعادة المحاولة.');
            setCloudSyncStatus('error');
          });
      }, 1500);
    }
  }, [firebaseUser, engineState]);

  useEffect(() => {
    const flushOnLeave = () => {
      if (localVaultTimerRef.current !== null && activeOwnerKey && latestStateRef.current) {
        window.clearTimeout(localVaultTimerRef.current);
        localVaultTimerRef.current = null;
        void persistLocalVault(activeOwnerKey, latestStateRef.current);
      }
      if (cloudSyncTimerRef.current !== null && pendingCloudUidRef.current && latestStateRef.current) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
        void syncWorkspaceProgressToCloud(pendingCloudUidRef.current, latestStateRef.current).catch(
          () => undefined
        );
      }
    };
    window.addEventListener('pagehide', flushOnLeave);
    return () => {
      window.removeEventListener('pagehide', flushOnLeave);
      if (cloudSyncTimerRef.current !== null) {
        window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = null;
      }
      if (localVaultTimerRef.current !== null) {
        window.clearTimeout(localVaultTimerRef.current);
        localVaultTimerRef.current = null;
      }
    };
  }, [activeOwnerKey, persistLocalVault]);

  // Unthrottled Web-Worker Keep-Alive Ping (every 25s even in background/minimized browser tabs)
  useEffect(() => {
    if (!isAuthenticated) return;
    const ping = () => {
      void fetch('/api/uptime/ping', { cache: 'no-store' }).catch(() => undefined);
    };
    ping();

    let worker: Worker | null = null;
    let blobUrl: string | null = null;
    try {
      const workerCode = 'setInterval(() => postMessage("tick"), 25000);';
      blobUrl = URL.createObjectURL(new Blob([workerCode], { type: 'application/javascript' }));
      worker = new Worker(blobUrl);
      worker.onmessage = () => ping();
    } catch {
      worker = null;
    }
    const fallbackTimer = window.setInterval(ping, 25_000);

    return () => {
      window.clearInterval(fallbackTimer);
      if (worker) {
        worker.terminate();
      }
      if (blobUrl) {
        URL.revokeObjectURL(blobUrl);
      }
    };
  }, [isAuthenticated]);

  const selectedAccount = useMemo(() => {
    if (!engineState || engineState.accounts.length === 0) return null;
    return (
      engineState.accounts.find((a) => a.id === engineState.selectedAccountId) ??
      engineState.accounts[0]
    );
  }, [engineState]);

  const primaryAccount = useMemo(() => {
    if (!engineState || engineState.accounts.length === 0) return null;
    return (
      engineState.accounts.find((a) => a.id === engineState.primaryAccountId) ??
      engineState.accounts.find((a) => a.role === 'primary') ??
      engineState.accounts[0]
    );
  }, [engineState]);

  const accountsCount = engineState?.accounts.length ?? 0;
  const hasActivePollWork = Boolean(
    engineState &&
      (engineState.voiceSession.connected ||
        engineState.accounts.some(
          (acc) =>
            acc.voiceConnected ||
            acc.gatewayStatus === 'connecting' ||
            acc.quests.some((q) => q.status === 'running')
        ))
  );

  // Poll server state smoothly when authenticated & bound (primitive dependencies prevent interval thrash)
  useEffect(() => {
    if (!hasEngineState || !isAuthenticated || !activeOwnerKey) return;
    if (boundOwnerKeyRef.current !== activeOwnerKey) return;

    const intervalMs = hasActivePollWork
      ? 1500
      : accountsCount > 0
        ? 4000
        : 10000;

    const timer = setInterval(async () => {
      if (!sessionTokenRef.current) return;
      try {
        const res = await authorizedFetch('/api/state');
        if (res.status === 401) {
          await bindAuthenticatedSession(firebaseUser, discordStatus.connected);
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
  }, [
    hasEngineState,
    isAuthenticated,
    activeOwnerKey,
    accountsCount,
    hasActivePollWork,
    firebaseUser,
    discordStatus.connected,
    authorizedFetch,
    bindAuthenticatedSession,
  ]);

  const postMutation = useCallback(
    async <T extends { state?: AppEngineState; error?: string } = { state?: AppEngineState; error?: string }>(
      url: string,
      body?: unknown
    ): Promise<T> => {
      setActionBanner(null);
      if (!boundOwnerKeyRef.current && (firebaseUser || discordStatus.connected)) {
        await bindAuthenticatedSession(firebaseUser, discordStatus.connected);
      }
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
    [authorizedFetch, bindAuthenticatedSession, firebaseUser, discordStatus.connected]
  );

  const handleCancelGoogleSignIn = () => {
    googleAttemptRef.current += 1;
    if (googleTimeoutRef.current !== null) {
      window.clearTimeout(googleTimeoutRef.current);
      googleTimeoutRef.current = null;
    }
    setGoogleLoading(false);
    const msg =
      'تم إلغاء محاولة ربط جوجل. إذا لم تفتح النافذة، اسمح بالنوافذ المنبثقة أو افتح اللوحة في تبويب مستقل.';
    setAuthError(msg);
    if (isAuthenticated) {
      setActionBanner(msg);
    }
  };

  const handleSignInGoogle = async () => {
    googleAttemptRef.current += 1;
    const attemptId = googleAttemptRef.current;
    if (googleTimeoutRef.current !== null) {
      window.clearTimeout(googleTimeoutRef.current);
      googleTimeoutRef.current = null;
    }

    setAuthError(null);
    if (isAuthenticated) {
      setActionBanner(null);
    }
    setGoogleLoading(true);
    try {
      const popupPromise = signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
      const timeoutPromise = new Promise<never>((_, reject) => {
        googleTimeoutRef.current = window.setTimeout(() => {
          reject(
            Object.assign(new Error('انتهت مهلة نافذة تسجيل الدخول عبر جوجل.'), {
              code: 'auth/popup-timeout',
            })
          );
        }, 22_000);
      });

      await Promise.race([popupPromise, timeoutPromise]);
      if (googleAttemptRef.current !== attemptId) return;
      setAuthError(null);
      if (isAuthenticated) {
        setActionBanner('تم ربط حساب جوجل وتفعيل المزامنة السحابية بين الأجهزة بنجاح.');
      }
    } catch (err) {
      if (googleAttemptRef.current !== attemptId) return;
      const code =
        typeof (err as { code?: unknown })?.code === 'string'
          ? ((err as { code: string }).code)
          : '';
      const rawMsg = err instanceof Error ? err.message : '';
      const combined = `${code} ${rawMsg}`;
      const host = typeof window !== 'undefined' ? window.location.hostname : '';
      let friendlyMsg: string;

      if (combined.includes('auth/popup-timeout')) {
        friendlyMsg = `استغرقت نافذة جوجل وقتاً طويلاً دون رد (أو حُجبت داخل الإطار). افتح اللوحة في تبويب مستقل أو تأكد من السماح بالنوافذ المنبثقة وإضافة (${host}) في Firebase Authorized Domains.`;
      } else if (combined.includes('auth/unauthorized-domain')) {
        friendlyMsg = `الدومين (${host}) غير مُصرّح به في Firebase Authorized Domains. تأكد من إضافة هذا الدومين بالضبط (بدون https://) أو أعد قبول تفعيل Firebase.`;
      } else if (combined.includes('auth/popup-blocked')) {
        friendlyMsg = 'المتصفح منع نافذة تسجيل الدخول المنبثقة (Popup). اسمح بالنوافذ المنبثقة أو افتح اللوحة في نافذة مستقلة وحاول مجدداً.';
      } else if (
        combined.includes('auth/popup-closed-by-user') ||
        combined.includes('auth/cancelled-popup-request')
      ) {
        friendlyMsg = `أُغلقت نافذة جوجل قبل إتمام الدخول. يحدث ذلك إذا لم يكن الدومين (${host}) مضافاً في Firebase Authorized Domains، أو إذا منع المتصفح/الإضافة النوافذ داخل الإطار. جرّب فتح اللوحة في تبويب مستقل.`;
      } else if (combined.includes('auth/operation-not-allowed')) {
        friendlyMsg = 'مزود تسجيل الدخول عبر Google غير مفعّل في Firebase Console (Authentication -> Sign-in method -> Google).';
      } else if (combined.includes('auth/account-exists-with-different-credential')) {
        friendlyMsg = 'هذا البريد مرتبط بطريقة دخول أخرى في Firebase.';
      } else {
        friendlyMsg = rawMsg || 'تعذر إتمام تسجيل الدخول عبر جوجل.';
      }

      setAuthError(friendlyMsg);
      if (isAuthenticated) {
        setActionBanner(friendlyMsg);
      }
    } finally {
      if (googleTimeoutRef.current !== null) {
        window.clearTimeout(googleTimeoutRef.current);
        googleTimeoutRef.current = null;
      }
      if (googleAttemptRef.current === attemptId) {
        setGoogleLoading(false);
      }
    }
  };

  const handleDiscordConnected = async () => {
    await fetchDiscordStatus();
  };

  const handleSignOut = async () => {
    try {
      await authorizedFetch('/api/session/logout', { method: 'POST' }).catch(() => undefined);
      await signOut(auth).catch(() => undefined);
      sessionTokenRef.current = null;
      boundOwnerKeyRef.current = null;
      hydratedOwnerKeyRef.current = null;
      lastSyncedSignatureRef.current = '';
      setDiscordStatus((prev) => ({ ...prev, connected: false, user: null }));
      setEngineState(createInitialEngineState());
      await initSession();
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

  const handleFetchRelatedMusic = useCallback(
    async (
      artist: string,
      genre?: string,
      excludeId?: string
    ): Promise<MusicTrackResult[]> => {
      const params = new URLSearchParams({ artist });
      if (genre) params.set('genre', genre);
      if (excludeId) params.set('excludeId', excludeId);
      const res = await authorizedFetch(`/api/search/music/related?${params.toString()}`);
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

  const handleFetchShowEpisodes = useCallback(
    async (
      showId: string,
      durationMinutes?: number | null,
      episodeCount?: number | null
    ): Promise<QueueEpisodeItem[]> => {
      const params = new URLSearchParams();
      if (durationMinutes && durationMinutes > 0) {
        params.set('durationMinutes', String(durationMinutes));
      }
      if (episodeCount && episodeCount > 0) {
        params.set('episodeCount', String(episodeCount));
      }
      const res = await authorizedFetch(
        `/api/search/shows/${encodeURIComponent(showId)}/episodes?${params.toString()}`
      );
      if (!res.ok) return [];
      const data = (await res.json()) as { episodes?: QueueEpisodeItem[] };
      return data.episodes ?? [];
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
    const data = await postMutation<{
      state?: AppEngineState;
      addedAccountId?: string;
      error?: string;
    }>('/api/accounts/add', { userToken: cleanToken });
    if (data.state) {
      const added =
        (data.addedAccountId
          ? data.state.accounts.find((a) => a.id === data.addedAccountId)
          : null) ??
        data.state.accounts.find((a) => a.id === data.state?.selectedAccountId) ??
        data.state.accounts[0];
      if (added) {
        localTokensRef.current.set(added.id, {
          discordId: added.id,
          username: added.username,
          globalName: added.globalName,
          avatarUrl: added.avatarUrl,
          token: cleanToken,
        });
        await persistLocalVault(activeOwnerKey, data.state);
        if (firebaseUser) {
          try {
            await saveDiscordAccountToCloud({
              uid: firebaseUser.uid,
              discordId: added.id,
              username: added.username,
              globalName: added.globalName,
              avatarUrl: added.avatarUrl,
              token: cleanToken,
              completedQuestsCount: added.quests.filter((q) => q.status === 'completed').length,
              fallbackState: data.state,
            });
            await syncWorkspaceProgressToCloud(firebaseUser.uid, data.state);
            setCloudSyncError(null);
            setCloudSyncStatus('synced');
          } catch (err) {
            console.error('Firestore save account error:', err);
            setCloudSyncError('تم الحفظ بالخزنة المشفرة المحلية، وتعذر الوصول للسحابة مؤقتاً.');
            setCloudSyncStatus('error');
          }
        }
      }
    }
  };

  const handleBulkAddAccounts = async (
    tokens: string[]
  ): Promise<{ addedCount: number; failed: Array<{ preview: string; error: string }> }> => {
    const cleanList = tokens
      .map((t) => t.trim().replace(/^"(.*)"$/, '$1'))
      .filter(Boolean);
    const data = await postMutation<{
      state?: AppEngineState;
      addedCount: number;
      failed: Array<{ preview: string; error: string }>;
      error?: string;
    }>('/api/accounts/bulk-add', { tokens: cleanList });

    if (data.state) {
      const tokenById = new Map<string, string>();
      for (const tok of cleanList) {
        const id = extractDiscordIdFromToken(tok);
        if (id) tokenById.set(id, tok);
      }
      let cloudHadErr = false;
      for (const acc of data.state.accounts) {
        const tok = tokenById.get(acc.id);
        if (!tok) continue;
        localTokensRef.current.set(acc.id, {
          discordId: acc.id,
          username: acc.username,
          globalName: acc.globalName,
          avatarUrl: acc.avatarUrl,
          token: tok,
        });
        if (firebaseUser) {
          try {
            await saveDiscordAccountToCloud({
              uid: firebaseUser.uid,
              discordId: acc.id,
              username: acc.username,
              globalName: acc.globalName,
              avatarUrl: acc.avatarUrl,
              token: tok,
              completedQuestsCount: acc.quests.filter((q) => q.status === 'completed').length,
              fallbackState: data.state,
            });
          } catch {
            cloudHadErr = true;
          }
        }
      }
      await persistLocalVault(activeOwnerKey, data.state);
      if (firebaseUser) {
        if (cloudHadErr) {
          setCloudSyncStatus('error');
          setCloudSyncError('تعذر حفظ بعض التوكنات في السحابة — اضغط «مزامنة الآن».');
        } else {
          setCloudSyncStatus('synced');
          setCloudSyncError(null);
        }
      }
    }
    return { addedCount: data.addedCount ?? 0, failed: data.failed ?? [] };
  };

  const handleSelectAccount = async (accountId: string) => {
    await postMutation(`/api/accounts/${encodeURIComponent(accountId)}/select`);
  };

  const handleSetPrimaryAccount = async (accountId: string) => {
    const data = await postMutation<{ state?: AppEngineState }>(
      `/api/accounts/${encodeURIComponent(accountId)}/set-primary`
    );
    if (data.state && firebaseUser) {
      await syncWorkspaceProgressToCloud(firebaseUser.uid, data.state).catch(() => {
        setCloudSyncStatus('error');
      });
    }
  };

  const handleRemoveAccount = async (accountId: string) => {
    const data = await postMutation<{ state?: AppEngineState }>(
      `/api/accounts/${encodeURIComponent(accountId)}/remove`
    );
    localTokensRef.current.delete(accountId);
    if (data.state) {
      await persistLocalVault(activeOwnerKey, data.state);
      if (firebaseUser) {
        await removeDiscordAccountFromCloud(firebaseUser.uid, accountId).catch(() => undefined);
        await syncWorkspaceProgressToCloud(firebaseUser.uid, data.state).catch(() => undefined);
      }
    } else if (firebaseUser) {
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

  const handleToggleIncludeDesktopPlay = async (includeDesktopPlayInAutoSolve: boolean) => {
    try {
      await postMutation('/api/quests/include-desktop-play', { includeDesktopPlayInAutoSolve });
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'تعذر تحديث خيار مهام الكمبيوتر.');
    }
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

  const handleToggleAccountQuest = async (accountId: string, questId: string) => {
    try {
      await postMutation(
        `/api/accounts/${encodeURIComponent(accountId)}/quests/${encodeURIComponent(questId)}/toggle`
      );
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'حدث خطأ.');
    }
  };

  const handleStartAllAccountQuests = async (accountId: string) => {
    try {
      await postMutation(`/api/accounts/${encodeURIComponent(accountId)}/quests/start-all`);
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'تعذر بدء مهام الحساب.');
    }
  };

  const handleStartAllAccountsQuests = async () => {
    try {
      await postMutation('/api/quests/start-all-accounts');
    } catch (err) {
      setActionBanner(err instanceof Error ? err.message : 'تعذر تشغيل المهام لجميع الحسابات.');
    }
  };

  const handleSetPresence = async (payload: {
    onlineStatus: DiscordOnlineStatus;
    applyToAllAccounts: boolean;
    scheduleMode?: PresenceScheduleMode;
    timezone?: string;
    keepAlive247?: boolean;
    customStatusText?: string;
    customStatusEmoji?: string;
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

  const handleBroadcastPresence = async () => {
    await postMutation('/api/presence/broadcast');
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

  const handleJoinAccountVoice = async (
    accountId: string,
    payload: Partial<AccountVoiceConfig>
  ) => {
    await postMutation(`/api/voice/accounts/${encodeURIComponent(accountId)}/join`, payload);
  };

  const handleLeaveAccountVoice = async (accountId: string) => {
    await postMutation(`/api/voice/accounts/${encodeURIComponent(accountId)}/leave`);
  };

  const handleJoinAllAccountsVoice = async () => {
    await postMutation('/api/voice/accounts/join-all');
  };

  const handleLeaveAllAccountsVoice = async () => {
    await postMutation('/api/voice/accounts/leave-all');
  };

  const handleConnectBot = async (botToken: string) => {
    const cleanBot = botToken.trim();
    const data = await postMutation<{ state?: AppEngineState }>('/api/discord/connect-bot', {
      botToken: cleanBot,
    });
    localBotTokenRef.current = cleanBot;
    if (data.state) {
      await persistLocalVault(activeOwnerKey, data.state);
      if (firebaseUser) {
        try {
          await saveBotTokenToCloud({
            uid: firebaseUser.uid,
            botToken: cleanBot,
            botUsername: data.state.bot.username,
            fallbackState: data.state,
          });
          setCloudSyncStatus('synced');
          setCloudSyncError(null);
        } catch {
          setCloudSyncStatus('error');
          setCloudSyncError('تعذر حفظ توكن البوت في السحابة مؤقتاً.');
        }
      }
    }
  };

  const handleDisconnectAll = async () => {
    const prevIds = Array.from(localTokensRef.current.keys());
    await postMutation('/api/discord/disconnect');
    localTokensRef.current.clear();
    localBotTokenRef.current = null;
    if (activeOwnerKey) {
      clearLocalEncryptedVault(activeOwnerKey);
    }
    if (firebaseUser) {
      for (const accId of prevIds) {
        await removeDiscordAccountFromCloud(firebaseUser.uid, accId).catch(() => undefined);
      }
      await removeBotTokenFromCloud(firebaseUser.uid).catch(() => undefined);
    }
  };

  const handleReconnectAll = async () => {
    await postMutation('/api/accounts/reconnect-all');
  };

  const handleQuickStatus = async (onlineStatus: DiscordOnlineStatus) => {
    await postMutation('/api/accounts/quick-status', { onlineStatus });
  };

  const handleSaveWorkspaceNow = async () => {
    const data = await postMutation<{ state?: AppEngineState; savedAt?: string }>(
      '/api/workspace/save-now'
    );
    if (data.state) {
      await persistLocalVault(activeOwnerKey, data.state);
      if (firebaseUser) {
        setCloudSyncStatus('syncing');
        let hadCloudError = false;
        try {
          await syncWorkspaceProgressToCloud(firebaseUser.uid, data.state);

          const syncedIds = new Set<string>();
          for (const entry of localTokensRef.current.values()) {
            const matchedAcc = data.state.accounts.find((a) => a.id === entry.discordId);
            await saveDiscordAccountToCloud({
              uid: firebaseUser.uid,
              discordId: entry.discordId,
              username: matchedAcc?.username ?? entry.username,
              globalName: matchedAcc?.globalName ?? entry.globalName,
              avatarUrl: matchedAcc?.avatarUrl ?? entry.avatarUrl,
              token: entry.token,
              completedQuestsCount:
                matchedAcc?.quests.filter((q) => q.status === 'completed').length ?? 0,
              fallbackState: data.state,
            });
            syncedIds.add(entry.discordId);
          }

          // Also export any server-held tokens missing from localTokensRef
          const idToken = await firebaseUser.getIdToken();
          const sealedRes = await authorizedFetch('/api/workspace/sealed-cloud-export', {
            method: 'POST',
            body: JSON.stringify({ idToken }),
          });
          if (sealedRes.ok) {
            const sealedData = (await sealedRes.json()) as {
              accounts?: Array<{
                discordId: string;
                username: string;
                globalName: string;
                avatarUrl: string | null;
                encryptedToken: string;
                completedQuestsCount: number;
              }>;
              sealedBotToken?: string | null;
              botUsername?: string | null;
            };
            for (const sAcc of sealedData.accounts ?? []) {
              if (!syncedIds.has(sAcc.discordId)) {
                await saveDiscordAccountToCloud({
                  uid: firebaseUser.uid,
                  discordId: sAcc.discordId,
                  username: sAcc.username,
                  globalName: sAcc.globalName,
                  avatarUrl: sAcc.avatarUrl,
                  encryptedTokenOverride: sAcc.encryptedToken,
                  completedQuestsCount: sAcc.completedQuestsCount,
                  fallbackState: data.state,
                });
              }
            }
          }

          if (localBotTokenRef.current) {
            await saveBotTokenToCloud({
              uid: firebaseUser.uid,
              botToken: localBotTokenRef.current,
              botUsername: data.state.bot.username,
              fallbackState: data.state,
            });
          }
          setCloudSyncError(null);
          setCloudSyncStatus('synced');
        } catch (err) {
          hadCloudError = true;
          console.error('Manual cloud sync error:', err);
          setCloudSyncError('تعذر تحديث سحابة جوجل حالياً — تأكد من الاتصال وأعد المحاولة.');
          setCloudSyncStatus('error');
        } finally {
          if (!hadCloudError) {
            setCloudSyncStatus('synced');
          }
        }
      }
    }
  };

  const handleExportBackup = async (passphrase: string) => {
    if (!engineState) return;
    const encryptedJson = await exportEncryptedDamnitBackup(passphrase, {
      accountTokens: Array.from(localTokensRef.current.values()),
      botToken: localBotTokenRef.current,
      workspaceSnapshot: buildWorkspaceSnapshotFromState(engineState),
    });
    const blob = new Blob([encryptedJson], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `damnit-vault-${new Date().toISOString().slice(0, 10)}.damnit`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleImportBackup = async (passphrase: string, rawText: string): Promise<string> => {
    const imported = await importEncryptedDamnitBackup(passphrase, rawText);
    let latestState = latestStateRef.current;

    if (imported.workspaceSnapshot) {
      const s = imported.workspaceSnapshot;
      const res = await authorizedFetch('/api/workspace/hydrate', {
        method: 'POST',
        body: JSON.stringify({
          safeQuestMode: s.safeQuestMode,
          autoSolveNewQuests: s.autoSolveNewQuests,
          includeDesktopPlayInAutoSolve: s.includeDesktopPlayInAutoSolve,
          badgeHoursTotal: s.badgeHoursTotal,
          accountVoiceConfigs: s.accountVoiceConfigs ?? {},
          accountPresences: s.accountPresences ?? {},
          voiceConfig: s.voiceGuildId
            ? {
                guildId: s.voiceGuildId,
                guildName: s.voiceGuildName,
                channelId: s.voiceChannelId,
                channelName: s.voiceChannelName,
                selfMute: s.voiceSelfMute,
                selfDeaf: s.voiceSelfDeaf,
                autoReconnect: s.voiceAutoReconnect,
                goLiveEnabled: s.voiceGoLiveEnabled,
                watcherEnabled: s.voiceWatcherEnabled,
              }
            : undefined,
          presence: {
            active: s.presenceActive,
            onlineStatus: s.presenceOnlineStatus,
            applyToAllAccounts: s.presenceApplyToAllAccounts,
            scheduleMode: s.presenceScheduleMode,
            timezone: s.presenceTimezone,
            keepAlive247: s.presenceKeepAlive247,
            customStatusText: s.presenceCustomStatusText,
            customStatusEmoji: s.presenceCustomStatusEmoji,
            activities: s.presenceActivities,
          },
          ...(s.statusRotator ? { statusRotator: s.statusRotator } : {}),
          ...(s.alertConfig ? { alertConfig: s.alertConfig } : {}),
          ...(Array.isArray(s.scheduledMessages) ? { scheduledMessages: s.scheduledMessages } : {}),
          ...(s.primaryAccountId ? { primaryAccountId: s.primaryAccountId } : {}),
        }),
      });
      if (res.ok) {
        const d = (await res.json()) as { state?: AppEngineState };
        if (d.state) {
          latestState = d.state;
          setEngineState(d.state);
        }
      }
    }

    let restoredAccounts = 0;
    for (const acc of imported.accountTokens) {
      try {
        await handleAddAccount(acc.token);
        restoredAccounts += 1;
      } catch {
        // Ignore expired tokens inside archive while restoring valid ones
      }
    }

    let restoredBot = false;
    if (imported.botToken) {
      try {
        await handleConnectBot(imported.botToken);
        restoredBot = true;
      } catch {
        // Ignore invalid bot token in archive
      }
    }

    if (latestState) {
      await persistLocalVault(activeOwnerKey, latestState);
    }
    return `تمت استعادة ${restoredAccounts} حساب${restoredBot ? ' + البوت' : ''} وكافة الإعدادات من النسخة المشفرة بنجاح.`;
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
      <MotionConfig reducedMotion="user">
        <AuthGateView
          googleLoading={googleLoading}
          authError={authError}
          discordStatus={discordStatus}
          onSignInGoogle={handleSignInGoogle}
          onCancelGoogleSignIn={handleCancelGoogleSignIn}
          onDiscordConnected={handleDiscordConnected}
        />
      </MotionConfig>
    );
  }

  const quests = selectedAccount?.quests ?? [];
  const runningQuestsCount = engineState.accounts.reduce(
    (sum, acc) => sum + acc.quests.filter((q) => q.status === 'running').length,
    0
  );
  const anyVoiceConnected =
    engineState.voiceSession.connected ||
    engineState.accounts.some((acc) => acc.voiceConnected);

  const pageTitleMap: Record<ActiveTab, string> = {
    overview: 'النظرة الشاملة ومركز القيادة',
    quests: 'مهام ديسكورد',
    presence: 'الحالة والنشاط المخصص',
    profile: 'بروفايل ديسكورد والشارات',
    voice: 'الروم الصوتي والبث',
    tools: 'مركز الحساب والأدوات الذكية',
    connect: 'الحسابات والخزنة والسكربتات',
  };

  const authUserLabel =
    discordStatus.user?.globalName ||
    firebaseUser?.displayName ||
    firebaseUser?.email ||
    'مستخدم Damnit';
  const authUserAvatar =
    discordStatus.user?.avatarUrl || firebaseUser?.photoURL || null;
  const headerAccount = selectedAccount ?? primaryAccount;
  const headerAvatar =
    headerAccount?.avatarUrl ||
    authUserAvatar ||
    '/assets/aistudio/damnit_avatar_3_4048e908.gif';
  const headerDisplayName =
    headerAccount?.globalName || headerAccount?.username || authUserLabel;
  const headerOnline =
    headerAccount ? headerAccount.gatewayStatus === 'ready' : isAuthenticated;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen ambient-canvas text-white flex">
        <SidebarNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          accounts={engineState.accounts}
          selectedAccount={selectedAccount}
          primaryAccount={primaryAccount}
          bot={engineState.bot}
          presence={engineState.presence}
          voiceConnected={anyVoiceConnected}
          runningQuestsCount={runningQuestsCount}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
          authUserLabel={authUserLabel}
          authUserAvatar={authUserAvatar}
          discordOAuthUser={discordStatus.user}
          cloudSyncStatus={firebaseUser ? cloudSyncStatus : 'discord-session'}
          cloudSyncError={cloudSyncError}
          googleLoading={googleLoading}
          authError={authError}
          onSyncNow={firebaseUser ? () => void handleSaveWorkspaceNow() : undefined}
          onLinkGoogle={!firebaseUser ? () => void handleSignInGoogle() : undefined}
          onCancelGoogleSignIn={handleCancelGoogleSignIn}
          onSignOut={handleSignOut}
        />

        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-0 z-20 border-b border-white/10 bg-black/90 backdrop-blur-md px-5 lg:px-8 h-16 flex items-center justify-between gap-4">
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
                <p className="hidden sm:block text-[11px] text-zinc-500 truncate leading-tight">
                  <span dir="ltr">Damnit</span> / {pageTitleMap[activeTab]}
                </p>
                <h1 className="font-display text-sm sm:text-base font-bold text-white truncate">
                  {pageTitleMap[activeTab]}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                data-testid="header-account-status"
                title={headerDisplayName}
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-[#0A0A0A] hover:bg-white/10 px-2.5 py-1.5 text-xs transition-colors shrink-0 max-w-[190px]"
              >
                <span className="relative shrink-0">
                  <img
                    src={headerAvatar}
                    alt={headerDisplayName}
                    referrerPolicy="no-referrer"
                    className="h-6 w-6 rounded-full object-cover border border-white/30 bg-black"
                  />
                  <span
                    className={`absolute -bottom-0.5 -left-0.5 h-2.5 w-2.5 rounded-full border-2 border-black ${
                      headerAccount?.gatewayStatus === 'error'
                        ? 'bg-red-500'
                        : headerOnline
                          ? 'bg-white damnit-live-dot'
                          : 'bg-amber-400'
                    }`}
                    aria-hidden="true"
                  />
                </span>
                <span className="hidden md:inline font-semibold text-white truncate">
                  {headerDisplayName}
                </span>
                <span className="hidden xl:inline text-[10px] text-zinc-300 shrink-0">
                  {headerAccount?.gatewayStatus === 'error'
                    ? 'تنبيه'
                    : headerOnline
                      ? 'أونلاين'
                      : 'اتصال'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                data-testid="header-main-menu-btn"
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'overview'
                    ? 'border-white bg-white text-black'
                    : 'border-white/15 bg-white/6 text-white hover:bg-white/12'
                }`}
              >
                <LayoutDashboard className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">القائمة الرئيسية</span>
              </button>

              <button
                type="button"
                onClick={() => setQuickPopupOpen(true)}
                data-testid="quick-launcher-btn"
                className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/6 hover:bg-white/12 px-3 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
              >
                <Command className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                <span className="hidden sm:inline">انتقال سريع</span>
              </button>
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
                className="mb-6 rounded-lg bg-[#0A0A0A] border border-white/25 px-4 py-3 text-xs text-white flex flex-wrap items-center justify-between gap-3"
              >
                <span className="leading-relaxed">{actionBanner}</span>
                <div className="flex items-center gap-2 shrink-0">
                  {authError && !firebaseUser && typeof window !== 'undefined' && (
                    <a
                      href={window.location.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="rounded-md border border-white/25 bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                    >
                      فتح في تبويب مستقل
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setActionBanner(null)}
                    aria-label="إغلاق التنبيه"
                    className="rounded p-1 text-zinc-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            <AnimatePresence mode="wait">
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              >
                {activeTab === 'overview' && (
                  <OverviewView
                    accounts={engineState.accounts}
                    selectedAccount={selectedAccount}
                    primaryAccount={primaryAccount}
                    bot={engineState.bot}
                    presence={engineState.presence}
                    accountPresences={engineState.accountPresences ?? {}}
                    voiceConfig={engineState.voiceConfig}
                    accountVoiceConfigs={engineState.accountVoiceConfigs ?? {}}
                    voiceSession={engineState.voiceSession}
                    autoSolveNewQuests={engineState.autoSolveNewQuests}
                    statusRotatorEnabled={Boolean(engineState.statusRotator?.enabled)}
                    security={engineState.security}
                    ownerEmail={firebaseUser?.email ?? null}
                    logs={engineState.logs}
                    onSelectTab={setActiveTab}
                    onSelectAccount={handleSelectAccount}
                    onSetPrimaryAccount={handleSetPrimaryAccount}
                    onReconnectAll={handleReconnectAll}
                    onBroadcastPresence={handleBroadcastPresence}
                    onQuickStatus={handleQuickStatus}
                  />
                )}

                {activeTab === 'quests' && (
                  <QuestsView
                    accounts={engineState.accounts}
                    selectedAccount={selectedAccount}
                    primaryAccount={primaryAccount}
                    presence={engineState.presence}
                    safeQuestMode={engineState.safeQuestMode}
                    autoSolveNewQuests={engineState.autoSolveNewQuests}
                    includeDesktopPlayInAutoSolve={Boolean(engineState.includeDesktopPlayInAutoSolve)}
                    lastAutoQuestScanAt={engineState.lastAutoQuestScanAt}
                    nextAutoQuestScanAt={engineState.nextAutoQuestScanAt}
                    onAddAccount={handleAddAccount}
                    onSelectAccount={handleSelectAccount}
                    onRefreshQuests={handleRefreshQuests}
                    onToggleSafeMode={handleToggleSafeMode}
                    onToggleAutoSolveQuests={handleToggleAutoSolveQuests}
                    onToggleIncludeDesktopPlay={handleToggleIncludeDesktopPlay}
                    onToggleQuest={(id) => void handleToggleQuest(id)}
                    onToggleAccountQuest={(accountId, questId) =>
                      void handleToggleAccountQuest(accountId, questId)
                    }
                    onStartAllAccountQuests={handleStartAllAccountQuests}
                    onStartAllAccountsQuests={handleStartAllAccountsQuests}
                    onGoPresence={() => setActiveTab('presence')}
                  />
                )}

                {activeTab === 'presence' && (
                  <PresenceStudioView
                    accounts={engineState.accounts}
                    selectedAccount={selectedAccount}
                    presence={engineState.presence}
                    accountPresences={engineState.accountPresences ?? {}}
                    onSearchGames={handleSearchGames}
                    onSearchMusic={handleSearchMusic}
                    onFetchRelatedMusic={handleFetchRelatedMusic}
                    onSearchShows={handleSearchShows}
                    onFetchShowEpisodes={handleFetchShowEpisodes}
                    onSearchProfiles={handleSearchProfiles}
                    onUploadMedia={handleUploadMedia}
                    onCheckImages={handleCheckActivityImages}
                    onSetPresence={handleSetPresence}
                    onClearPresence={handleClearPresence}
                    onBroadcastPresence={handleBroadcastPresence}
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
                    primaryAccount={primaryAccount}
                    bot={engineState.bot}
                    config={engineState.voiceConfig}
                    accountVoiceConfigs={engineState.accountVoiceConfigs ?? {}}
                    session={engineState.voiceSession}
                    authorizedFetch={authorizedFetch}
                    onStateUpdate={(nextState) => setEngineState(nextState)}
                    onUpdateConfig={handleUpdateVoiceConfig}
                    onJoinVoice={handleJoinVoice}
                    onLeaveVoice={handleLeaveVoice}
                    onJoinAccountVoice={handleJoinAccountVoice}
                    onLeaveAccountVoice={handleLeaveAccountVoice}
                    onJoinAllAccounts={handleJoinAllAccountsVoice}
                    onLeaveAllAccounts={handleLeaveAllAccountsVoice}
                    onGoConnect={() => setActiveTab('connect')}
                  />
                )}

                {activeTab === 'tools' && (
                  <AccountToolsView
                    accounts={engineState.accounts}
                    selectedAccount={selectedAccount}
                    statusRotator={engineState.statusRotator}
                    alertConfig={engineState.alertConfig}
                    scheduledMessages={engineState.scheduledMessages ?? []}
                    presence={engineState.presence}
                    authorizedFetch={authorizedFetch}
                    onSelectAccount={handleSelectAccount}
                    onJoinVoiceChannel={async (accountId, guildId, guildName, channelId, channelName) => {
                      await handleJoinAccountVoice(accountId, {
                        guildId,
                        guildName,
                        channelId,
                        channelName,
                        selfMute: true,
                        selfDeaf: true,
                        autoReconnect: true,
                        goLiveEnabled: false,
                      });
                    }}
                    onStateUpdate={(nextState) => setEngineState(nextState)}
                    onGoConnect={() => setActiveTab('connect')}
                  />
                )}

                {activeTab === 'connect' && (
                  <ConnectExportView
                    accounts={engineState.accounts}
                    selectedAccountId={engineState.selectedAccountId}
                    primaryAccountId={primaryAccount?.id ?? engineState.primaryAccountId ?? null}
                    bot={engineState.bot}
                    voiceConfig={engineState.voiceConfig}
                    presence={engineState.presence}
                    logs={engineState.logs}
                    security={engineState.security}
                    onAddAccount={handleAddAccount}
                    onBulkAddAccounts={handleBulkAddAccounts}
                    onSelectAccount={handleSelectAccount}
                    onSetPrimaryAccount={handleSetPrimaryAccount}
                    onRemoveAccount={handleRemoveAccount}
                    onConnectBot={handleConnectBot}
                    onDisconnectAll={handleDisconnectAll}
                    onReconnectAll={handleReconnectAll}
                    onQuickStatus={handleQuickStatus}
                    onSaveWorkspaceNow={handleSaveWorkspaceNow}
                    onExportBackup={handleExportBackup}
                    onImportBackup={handleImportBackup}
                    showLinkGoogle={!firebaseUser}
                    googleLoading={googleLoading}
                    onLinkGoogle={() => void handleSignInGoogle()}
                  />
                )}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* Animated Quick Command Pop-Up Modal */}
        <AnimatePresence>
          {quickPopupOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
              onClick={() => setQuickPopupOpen(false)}
            >
              <motion.div
                role="dialog"
                aria-modal="true"
                aria-label="الانتقال والأوامر السريعة"
                initial={{ opacity: 0, scale: 0.93, y: 14 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 10 }}
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-xl rounded-2xl border border-white/20 bg-[#0A0B0D] p-5 sm:p-6 space-y-5 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-3 pb-3 border-b border-white/10">
                  <div className="flex items-center gap-2.5">
                    <Command className="h-4 w-4 text-white" aria-hidden="true" />
                    <h2 className="font-display text-sm font-bold text-white">
                      نافذة الانتقال والأدوات السريعة
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQuickPopupOpen(false)}
                    aria-label="إغلاق النافذة"
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    { id: 'overview' as const, label: 'النظرة الشاملة والقيادة', icon: <LayoutDashboard className="h-4 w-4 text-white" /> },
                    { id: 'quests' as const, label: 'مهام وكويستات ديسكورد', icon: <ListChecks className="h-4 w-4 text-white" /> },
                    { id: 'presence' as const, label: 'استوديو الحالات والأنشطة', icon: <Sparkles className="h-4 w-4 text-white" /> },
                    { id: 'profile' as const, label: 'البروفايل والشارات', icon: <UserCheck className="h-4 w-4 text-white" /> },
                    { id: 'voice' as const, label: 'الروم الصوتي 24/7 والبث', icon: <Radio className="h-4 w-4 text-white" /> },
                    { id: 'tools' as const, label: 'مركز الحساب والأدوات الذكية', icon: <Wrench className="h-4 w-4 text-white" /> },
                    { id: 'connect' as const, label: 'الحسابات والخزنة والسكربتات', icon: <PlugZap className="h-4 w-4 text-white" /> },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(item.id);
                        setQuickPopupOpen(false);
                      }}
                      className="flex items-center gap-3 rounded-xl border border-white/12 bg-black p-3 text-right text-xs font-semibold text-white hover:border-white/30 hover:bg-white/8 transition-colors"
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={() => {
                      void handleReconnectAll();
                      setQuickPopupOpen(false);
                    }}
                    className="flex items-center gap-3 rounded-xl border border-white/30 bg-white text-black p-3 text-right text-xs font-bold hover:bg-zinc-200 transition-colors"
                  >
                    <RefreshCw className="h-4 w-4 shrink-0" />
                    <span>إعادة وصل جميع الحسابات 24/7</span>
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
