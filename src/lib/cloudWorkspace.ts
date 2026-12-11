import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { OperationType, db, handleFirestoreError } from './firebase';
import type { DiscordOAuthUser } from './types';
import type {
  AccountVoiceConfig,
  ActivityItem,
  AppEngineState,
  DiscordOnlineStatus,
  PresenceScheduleMode,
  VoiceAnchorConfig,
} from './types';

export interface CloudWorkspacePayload {
  safeQuestMode: boolean;
  autoSolveNewQuests: boolean;
  includeDesktopPlayInAutoSolve?: boolean;
  badgeHoursTotal: number;
  completedQuestsCount: number;
  discordId?: string;
  discordUsername?: string;
  discordAvatarUrl?: string;
  presenceOnlineStatus?: DiscordOnlineStatus;
  presenceScheduleMode?: PresenceScheduleMode;
  presenceTimezone?: string;
  presenceActivities?: ActivityItem[];
  voiceGuildId?: string;
  voiceGuildName?: string;
  voiceChannelId?: string;
  voiceChannelName?: string;
  voiceSelfMute?: boolean;
  voiceSelfDeaf?: boolean;
  voiceAutoReconnect?: boolean;
  voiceGoLiveEnabled?: boolean;
  voiceWatcherEnabled?: boolean;
  accountVoiceConfigs?: Record<string, AccountVoiceConfig>;
}

export interface DecryptedSavedAccount {
  discordId: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
  token: string;
  completedQuestsCount: number;
}

const KEY_DERIVE_SALT = 'damnit-workspace-aes-gcm-v1';

async function deriveUserAesKey(uid: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(`${uid}:${KEY_DERIVE_SALT}`),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(KEY_DERIVE_SALT),
      iterations: 60000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function encryptAccountTokenForUser(uid: string, token: string): Promise<string> {
  const key = await deriveUserAesKey(uid);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(token);
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  return `v1.${bytesToBase64(iv)}.${bytesToBase64(new Uint8Array(cipherBuf))}`;
}

export async function decryptAccountTokenForUser(
  uid: string,
  payload: string
): Promise<string | null> {
  try {
    const parts = payload.split('.');
    if (parts.length !== 3 || parts[0] !== 'v1') return null;
    const iv = base64ToBytes(parts[1]);
    const data = base64ToBytes(parts[2]);
    const key = await deriveUserAesKey(uid);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) },
      key,
      new Uint8Array(data)
    );
    return new TextDecoder().decode(plainBuf);
  } catch {
    return null;
  }
}

function sanitizeAccountVoiceConfigsForFirestore(
  configs: Record<string, AccountVoiceConfig> | undefined
): Record<string, AccountVoiceConfig> {
  if (!configs || typeof configs !== 'object') return {};
  const result: Record<string, AccountVoiceConfig> = {};
  for (const [accountId, cfg] of Object.entries(configs).slice(0, 20)) {
    if (!/^[0-9]{10,32}$/.test(accountId) || !cfg || typeof cfg !== 'object') continue;
    result[accountId] = {
      accountId,
      enabled: Boolean(cfg.enabled),
      guildId: String(cfg.guildId || '').slice(0, 32),
      guildName: String(cfg.guildName || 'لم يتم الاختيار').slice(0, 100),
      channelId: String(cfg.channelId || '').slice(0, 32),
      channelName: String(cfg.channelName || 'لم يتم الاختيار').slice(0, 100),
      selfMute: Boolean(cfg.selfMute),
      selfDeaf: Boolean(cfg.selfDeaf),
      autoReconnect: cfg.autoReconnect !== false,
      goLiveEnabled: Boolean(cfg.goLiveEnabled),
    };
  }
  return result;
}

function sanitizeActivityForFirestore(item: ActivityItem): Record<string, unknown> {
  const safeTracks = Array.isArray(item.tracksQueue)
    ? item.tracksQueue.slice(0, 15).map((t) => ({
        id: String(t.id || '').slice(0, 48),
        title: String(t.title || '').slice(0, 128),
        artist: String(t.artist || '').slice(0, 128),
        album: String(t.album || '').slice(0, 128),
        genre: t.genre ? String(t.genre).slice(0, 64) : '',
        coverUrl: String(t.coverUrl || '').slice(0, 350),
        trackViewUrl: t.trackViewUrl ? String(t.trackViewUrl).slice(0, 350) : '',
        durationSeconds: Math.max(15, Math.min(36000, Math.round(Number(t.durationSeconds) || 180))),
      }))
    : [];
  const safeEpisodes = Array.isArray(item.episodesQueue)
    ? item.episodesQueue.slice(0, 40).map((ep) => ({
        id: String(ep.id || '').slice(0, 48),
        season: Math.max(1, Math.min(200, Math.round(Number(ep.season) || 1))),
        episode: Math.max(1, Math.min(5000, Math.round(Number(ep.episode) || 1))),
        title: String(ep.title || '').slice(0, 128),
        durationSeconds: Math.max(60, Math.min(43200, Math.round(Number(ep.durationSeconds) || 1440))),
        url: ep.url ? String(ep.url).slice(0, 350) : '',
      }))
    : [];

  return {
    id: String(item.id || '').slice(0, 64),
    enabled: Boolean(item.enabled),
    activityType: Number(item.activityType),
    name: String(item.name || '').slice(0, 128),
    details: String(item.details || '').slice(0, 128),
    stateText: String(item.stateText || '').slice(0, 128),
    streamUrl: String(item.streamUrl || '').slice(0, 400),
    imageUrl: String(item.imageUrl || '').slice(0, 400),
    imageText: String(item.imageText || '').slice(0, 128),
    button1Label: String(item.button1Label || '').slice(0, 32),
    button1Url: String(item.button1Url || '').slice(0, 400),
    button2Label: String(item.button2Label || '').slice(0, 32),
    button2Url: String(item.button2Url || '').slice(0, 400),
    applicationId: item.applicationId ? String(item.applicationId).slice(0, 32) : null,
    startedAt: item.startedAt ? String(item.startedAt).slice(0, 64) : null,
    scheduleEnabled: Boolean(item.scheduleEnabled),
    startTime: String(item.startTime || '09:00').slice(0, 10),
    endTime: String(item.endTime || '17:00').slice(0, 10),
    episodeNumber: String(item.episodeNumber || '').slice(0, 48),
    seasonNumber: String(item.seasonNumber || '').slice(0, 24),
    showId: item.showId ? String(item.showId).slice(0, 64) : null,
    durationMinutes:
      typeof item.durationMinutes === 'number' && Number.isFinite(item.durationMinutes)
        ? Math.max(1, Math.min(720, Math.round(item.durationMinutes)))
        : null,
    durationSeconds:
      typeof item.durationSeconds === 'number' && Number.isFinite(item.durationSeconds)
        ? Math.max(10, Math.min(43200, Math.round(item.durationSeconds)))
        : null,
    timerMode: item.timerMode || 'countup_open',
    autoStopOnTimerEnd: item.autoStopOnTimerEnd !== false,
    autoAdvanceQueue: Boolean(item.autoAdvanceQueue),
    currentQueueIndex: Math.max(0, Math.round(Number(item.currentQueueIndex) || 0)),
    episodesQueue: safeEpisodes,
    tracksQueue: safeTracks,
  };
}

export async function ensureAndLoadCloudWorkspace(params: {
  uid: string;
  email: string | null;
  displayName: string | null;
  photoUrl: string | null;
  discordUser: DiscordOAuthUser | null;
  fallbackState: AppEngineState;
}): Promise<{
  workspace: CloudWorkspacePayload;
  savedAccounts: DecryptedSavedAccount[];
}> {
  const { uid, email, displayName, photoUrl, discordUser, fallbackState } = params;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let existingData: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      existingData = snap.data() as Record<string, unknown>;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const completedCount = fallbackState.accounts.reduce(
    (sum, acc) => sum + acc.quests.filter((q) => q.status === 'completed').length,
    0
  );

  if (!existingData) {
    const initialDoc: Record<string, unknown> = {
      ownerId: uid,
      safeQuestMode: fallbackState.safeQuestMode,
      autoSolveNewQuests: fallbackState.autoSolveNewQuests,
      badgeHoursTotal: Number(fallbackState.voiceSession.badgeHoursTotal.toFixed(4)),
      completedQuestsCount: Math.max(0, Math.trunc(completedCount)),
      presenceOnlineStatus: fallbackState.presence.onlineStatus,
      presenceScheduleMode: fallbackState.presence.scheduleMode,
      presenceTimezone: (fallbackState.presence.timezone || 'Asia/Riyadh').slice(0, 64),
      presenceActivities: fallbackState.presence.activities
        .slice(0, 5)
        .map(sanitizeActivityForFirestore),
      voiceGuildId: (fallbackState.voiceConfig.guildId || '').slice(0, 32),
      voiceGuildName: (fallbackState.voiceConfig.guildName || '').slice(0, 100),
      voiceChannelId: (fallbackState.voiceConfig.channelId || '').slice(0, 32),
      voiceChannelName: (fallbackState.voiceConfig.channelName || '').slice(0, 100),
      voiceSelfMute: Boolean(fallbackState.voiceConfig.selfMute),
      voiceSelfDeaf: Boolean(fallbackState.voiceConfig.selfDeaf),
      voiceAutoReconnect: Boolean(fallbackState.voiceConfig.autoReconnect),
      voiceGoLiveEnabled: Boolean(fallbackState.voiceConfig.goLiveEnabled),
      voiceWatcherEnabled: Boolean(fallbackState.voiceConfig.watcherEnabled),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (email) initialDoc.email = email.slice(0, 254);
    if (displayName) initialDoc.displayName = displayName.slice(0, 100);
    if (photoUrl) initialDoc.photoUrl = photoUrl.slice(0, 500);
    if (discordUser) {
      initialDoc.discordId = discordUser.id.slice(0, 32);
      initialDoc.discordUsername = discordUser.username.slice(0, 100);
      if (discordUser.avatarUrl) {
        initialDoc.discordAvatarUrl = discordUser.avatarUrl.slice(0, 500);
      }
    }
    try {
      await setDoc(userRef, initialDoc);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
    existingData = initialDoc;
  } else {
    const identityPatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    let hasIdentityChange = false;
    if (email && existingData.email !== email) {
      identityPatch.email = email.slice(0, 254);
      hasIdentityChange = true;
    }
    if (displayName && existingData.displayName !== displayName) {
      identityPatch.displayName = displayName.slice(0, 100);
      hasIdentityChange = true;
    }
    if (photoUrl && existingData.photoUrl !== photoUrl) {
      identityPatch.photoUrl = photoUrl.slice(0, 500);
      hasIdentityChange = true;
    }
    if (discordUser && existingData.discordId !== discordUser.id) {
      identityPatch.discordId = discordUser.id.slice(0, 32);
      identityPatch.discordUsername = discordUser.username.slice(0, 100);
      if (discordUser.avatarUrl) {
        identityPatch.discordAvatarUrl = discordUser.avatarUrl.slice(0, 500);
      }
      hasIdentityChange = true;
    }
    if (hasIdentityChange) {
      try {
        await updateDoc(userRef, identityPatch);
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, userPath);
      }
    }
  }

  const accountsPath = `users/${uid}/accounts`;
  const savedAccounts: DecryptedSavedAccount[] = [];
  try {
    const q = query(
      collection(db, 'users', uid, 'accounts'),
      where('ownerId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    for (const docSnap of snap.docs) {
      const data = docSnap.data() as {
        discordId?: string;
        username?: string;
        globalName?: string;
        avatarUrl?: string;
        encryptedToken?: string;
        completedQuestsCount?: number;
      };
      if (!data.discordId || !data.encryptedToken) continue;
      const token = await decryptAccountTokenForUser(uid, data.encryptedToken);
      if (!token) continue;
      savedAccounts.push({
        discordId: data.discordId,
        username: data.username || 'discord_user',
        globalName: data.globalName || data.username || 'Discord',
        avatarUrl: data.avatarUrl || null,
        token,
        completedQuestsCount: Number(data.completedQuestsCount || 0),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, accountsPath);
  }

  const workspace: CloudWorkspacePayload = {
    safeQuestMode:
      typeof existingData.safeQuestMode === 'boolean'
        ? existingData.safeQuestMode
        : fallbackState.safeQuestMode,
    autoSolveNewQuests:
      typeof existingData.autoSolveNewQuests === 'boolean'
        ? existingData.autoSolveNewQuests
        : fallbackState.autoSolveNewQuests,
    includeDesktopPlayInAutoSolve:
      typeof existingData.includeDesktopPlayInAutoSolve === 'boolean'
        ? existingData.includeDesktopPlayInAutoSolve
        : Boolean(fallbackState.includeDesktopPlayInAutoSolve),
    badgeHoursTotal:
      typeof existingData.badgeHoursTotal === 'number'
        ? existingData.badgeHoursTotal
        : fallbackState.voiceSession.badgeHoursTotal,
    completedQuestsCount:
      typeof existingData.completedQuestsCount === 'number'
        ? existingData.completedQuestsCount
        : 0,
    discordId:
      typeof existingData.discordId === 'string' ? existingData.discordId : undefined,
    discordUsername:
      typeof existingData.discordUsername === 'string'
        ? existingData.discordUsername
        : undefined,
    discordAvatarUrl:
      typeof existingData.discordAvatarUrl === 'string'
        ? existingData.discordAvatarUrl
        : undefined,
    presenceOnlineStatus:
      typeof existingData.presenceOnlineStatus === 'string'
        ? (existingData.presenceOnlineStatus as DiscordOnlineStatus)
        : fallbackState.presence.onlineStatus,
    presenceScheduleMode:
      typeof existingData.presenceScheduleMode === 'string'
        ? (existingData.presenceScheduleMode as PresenceScheduleMode)
        : fallbackState.presence.scheduleMode,
    presenceTimezone:
      typeof existingData.presenceTimezone === 'string'
        ? existingData.presenceTimezone
        : fallbackState.presence.timezone,
    presenceActivities: Array.isArray(existingData.presenceActivities)
      ? (existingData.presenceActivities as ActivityItem[])
      : fallbackState.presence.activities,
    voiceGuildId:
      typeof existingData.voiceGuildId === 'string'
        ? existingData.voiceGuildId
        : fallbackState.voiceConfig.guildId,
    voiceGuildName:
      typeof existingData.voiceGuildName === 'string'
        ? existingData.voiceGuildName
        : fallbackState.voiceConfig.guildName,
    voiceChannelId:
      typeof existingData.voiceChannelId === 'string'
        ? existingData.voiceChannelId
        : fallbackState.voiceConfig.channelId,
    voiceChannelName:
      typeof existingData.voiceChannelName === 'string'
        ? existingData.voiceChannelName
        : fallbackState.voiceConfig.channelName,
    voiceSelfMute:
      typeof existingData.voiceSelfMute === 'boolean'
        ? existingData.voiceSelfMute
        : fallbackState.voiceConfig.selfMute,
    voiceSelfDeaf:
      typeof existingData.voiceSelfDeaf === 'boolean'
        ? existingData.voiceSelfDeaf
        : fallbackState.voiceConfig.selfDeaf,
    voiceAutoReconnect:
      typeof existingData.voiceAutoReconnect === 'boolean'
        ? existingData.voiceAutoReconnect
        : fallbackState.voiceConfig.autoReconnect,
    voiceGoLiveEnabled:
      typeof existingData.voiceGoLiveEnabled === 'boolean'
        ? existingData.voiceGoLiveEnabled
        : fallbackState.voiceConfig.goLiveEnabled,
    voiceWatcherEnabled:
      typeof existingData.voiceWatcherEnabled === 'boolean'
        ? existingData.voiceWatcherEnabled
        : fallbackState.voiceConfig.watcherEnabled,
    accountVoiceConfigs:
      existingData.accountVoiceConfigs && typeof existingData.accountVoiceConfigs === 'object'
        ? sanitizeAccountVoiceConfigsForFirestore(
            existingData.accountVoiceConfigs as Record<string, AccountVoiceConfig>
          )
        : fallbackState.accountVoiceConfigs,
  };

  return { workspace, savedAccounts };
}

export async function syncWorkspaceProgressToCloud(
  uid: string,
  state: AppEngineState
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  const completedQuestsCount = state.accounts.reduce(
    (sum, acc) => sum + acc.quests.filter((q) => q.status === 'completed').length,
    0
  );

  const patch: Record<string, unknown> = {
    safeQuestMode: Boolean(state.safeQuestMode),
    autoSolveNewQuests: Boolean(state.autoSolveNewQuests),
    badgeHoursTotal: Number(Math.max(0, state.voiceSession.badgeHoursTotal).toFixed(4)),
    completedQuestsCount: Math.max(0, Math.trunc(completedQuestsCount)),
    presenceOnlineStatus: state.presence.onlineStatus || 'online',
    presenceScheduleMode: state.presence.scheduleMode || 'simultaneous',
    presenceTimezone: (state.presence.timezone || 'Asia/Riyadh').slice(0, 64),
    presenceActivities: state.presence.activities
      .slice(0, 5)
      .map(sanitizeActivityForFirestore),
    voiceGuildId: (state.voiceConfig.guildId || '').slice(0, 32),
    voiceGuildName: (state.voiceConfig.guildName || '').slice(0, 100),
    voiceChannelId: (state.voiceConfig.channelId || '').slice(0, 32),
    voiceChannelName: (state.voiceConfig.channelName || '').slice(0, 100),
    voiceSelfMute: Boolean(state.voiceConfig.selfMute),
    voiceSelfDeaf: Boolean(state.voiceConfig.selfDeaf),
    voiceAutoReconnect: Boolean(state.voiceConfig.autoReconnect),
    voiceGoLiveEnabled: Boolean(state.voiceConfig.goLiveEnabled),
    voiceWatcherEnabled: Boolean(state.voiceConfig.watcherEnabled),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(userRef, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function linkDiscordIdentityInCloud(
  uid: string,
  discordUser: DiscordOAuthUser
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  const patch: Record<string, unknown> = {
    discordId: discordUser.id.slice(0, 32),
    discordUsername: discordUser.username.slice(0, 100),
    updatedAt: serverTimestamp(),
  };
  if (discordUser.avatarUrl) {
    patch.discordAvatarUrl = discordUser.avatarUrl.slice(0, 500);
  }
  try {
    await updateDoc(userRef, patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, userPath);
  }
}

export async function saveDiscordAccountToCloud(params: {
  uid: string;
  discordId: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
  token: string;
  completedQuestsCount?: number;
}): Promise<void> {
  const { uid, discordId, username, globalName, avatarUrl, token, completedQuestsCount = 0 } =
    params;
  if (!/^[0-9]{10,32}$/.test(discordId)) return;
  const accountPath = `users/${uid}/accounts/${discordId}`;
  const accountRef = doc(db, 'users', uid, 'accounts', discordId);
  const encryptedToken = await encryptAccountTokenForUser(uid, token);

  let exists = false;
  try {
    const snap = await getDoc(accountRef);
    exists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, accountPath);
  }

  if (!exists) {
    const payload: Record<string, unknown> = {
      ownerId: uid,
      discordId,
      username: username.slice(0, 64),
      globalName: (globalName || username).slice(0, 64),
      encryptedToken: encryptedToken.slice(0, 2048),
      completedQuestsCount: Math.max(0, Math.trunc(completedQuestsCount)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (avatarUrl) payload.avatarUrl = avatarUrl.slice(0, 500);
    try {
      await setDoc(accountRef, payload);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, accountPath);
    }
  } else {
    const patch: Record<string, unknown> = {
      username: username.slice(0, 64),
      globalName: (globalName || username).slice(0, 64),
      encryptedToken: encryptedToken.slice(0, 2048),
      completedQuestsCount: Math.max(0, Math.trunc(completedQuestsCount)),
      updatedAt: serverTimestamp(),
    };
    if (avatarUrl) patch.avatarUrl = avatarUrl.slice(0, 500);
    try {
      await updateDoc(accountRef, patch);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, accountPath);
    }
  }
}

export async function removeDiscordAccountFromCloud(
  uid: string,
  discordId: string
): Promise<void> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(discordId)) return;
  const accountPath = `users/${uid}/accounts/${discordId}`;
  const accountRef = doc(db, 'users', uid, 'accounts', discordId);
  try {
    await deleteDoc(accountRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, accountPath);
  }
}

export function buildWorkspaceVoicePatch(
  ws: CloudWorkspacePayload,
  current: VoiceAnchorConfig
): VoiceAnchorConfig {
  return {
    ...current,
    guildId: ws.voiceGuildId ?? current.guildId,
    guildName: ws.voiceGuildName ?? current.guildName,
    channelId: ws.voiceChannelId ?? current.channelId,
    channelName: ws.voiceChannelName ?? current.channelName,
    selfMute: typeof ws.voiceSelfMute === 'boolean' ? ws.voiceSelfMute : current.selfMute,
    selfDeaf: typeof ws.voiceSelfDeaf === 'boolean' ? ws.voiceSelfDeaf : current.selfDeaf,
    autoReconnect:
      typeof ws.voiceAutoReconnect === 'boolean'
        ? ws.voiceAutoReconnect
        : current.autoReconnect,
    goLiveEnabled:
      typeof ws.voiceGoLiveEnabled === 'boolean'
        ? ws.voiceGoLiveEnabled
        : current.goLiveEnabled,
    watcherEnabled:
      typeof ws.voiceWatcherEnabled === 'boolean'
        ? ws.voiceWatcherEnabled
        : current.watcherEnabled,
  };
}
