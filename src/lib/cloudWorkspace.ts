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
import { createInitialEngineState } from './questEngine';
import type {
  AccountVoiceConfig,
  ActivityItem,
  AppEngineState,
  DiscordOAuthUser,
  DiscordOnlineStatus,
  PresenceConfig,
  PresenceScheduleMode,
  ScheduledMessageTask,
  StatusRotatorConfig,
  VoiceAnchorConfig,
  WebhookAlertConfig,
} from './types';

export const BOT_ACCOUNT_MARKER = '__DAMNIT_BOT__';

export interface CloudWorkspacePayload {
  safeQuestMode: boolean;
  autoSolveNewQuests: boolean;
  includeDesktopPlayInAutoSolve?: boolean;
  badgeHoursTotal: number;
  completedQuestsCount: number;
  discordId?: string;
  discordUsername?: string;
  discordAvatarUrl?: string;
  presenceActive?: boolean;
  presenceOnlineStatus?: DiscordOnlineStatus;
  presenceApplyToAllAccounts?: boolean;
  presenceScheduleMode?: PresenceScheduleMode;
  presenceTimezone?: string;
  presenceCustomStatusText?: string;
  presenceCustomStatusEmoji?: string;
  presenceKeepAlive247?: boolean;
  presenceActivities?: ActivityItem[];
  voiceConnected?: boolean;
  voiceGuildId?: string;
  voiceGuildName?: string;
  voiceChannelId?: string;
  voiceChannelName?: string;
  voiceSelfMute?: boolean;
  voiceSelfDeaf?: boolean;
  voiceAutoReconnect?: boolean;
  voiceGoLiveEnabled?: boolean;
  voiceWatcherEnabled?: boolean;
  primaryAccountId?: string | null;
  accountVoiceConfigs?: Record<string, AccountVoiceConfig>;
  accountPresences?: Record<string, PresenceConfig>;
  statusRotator?: StatusRotatorConfig;
  alertConfig?: WebhookAlertConfig;
  scheduledMessages?: ScheduledMessageTask[];
}

export interface DecryptedSavedAccount {
  discordId: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
  token: string;
  completedQuestsCount: number;
}

export interface LocalVaultTokenEntry {
  discordId: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
  token: string;
}

export interface LocalVaultPayload {
  version: 2;
  updatedAt: string;
  accountTokens: LocalVaultTokenEntry[];
  botToken: string | null;
  workspaceSnapshot?: CloudWorkspacePayload;
}

interface EmbeddedWorkspaceMeta {
  primaryAccountId?: string | null;
  presenceActive?: boolean;
  presenceApplyToAllAccounts?: boolean;
  presenceCustomStatusText?: string;
  presenceCustomStatusEmoji?: string;
  presenceKeepAlive247?: boolean;
  includeDesktopPlayInAutoSolve?: boolean;
  voiceConnected?: boolean;
  accountVoiceConfigs?: Record<string, AccountVoiceConfig>;
  accountPresences?: Record<string, PresenceConfig>;
  statusRotator?: StatusRotatorConfig;
  alertConfig?: WebhookAlertConfig;
  scheduledMessages?: ScheduledMessageTask[];
}

const KEY_DERIVE_SALT = 'damnit-workspace-aes-gcm-v1';
const LOCAL_VAULT_PREFIX = 'damnit_vault_v2_';

export function extractDiscordIdFromToken(token: string): string | null {
  try {
    const clean = token.trim().replace(/^Bot\s+/i, '').replace(/^"(.*)"$/, '$1');
    const firstPart = clean.split('.')[0];
    if (!firstPart) return null;
    const base64 = firstPart.replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const decoded = atob(base64 + pad).trim();
    return /^[0-9]{10,32}$/.test(decoded) ? decoded : null;
  } catch {
    return null;
  }
}

const aesKeyCache = new Map<string, Promise<CryptoKey>>();

async function deriveUserAesKey(uid: string): Promise<CryptoKey> {
  const cached = aesKeyCache.get(uid);
  if (cached) {
    return cached;
  }

  const task = (async () => {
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
  })();

  aesKeyCache.set(uid, task);
  try {
    return await task;
  } catch (err) {
    aesKeyCache.delete(uid);
    throw err;
  }
}

async function derivePassphraseAesKey(
  passphrase: string,
  saltBytes: Uint8Array
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: new Uint8Array(saltBytes),
      iterations: 100000,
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

export async function saveLocalEncryptedVault(
  ownerKey: string,
  vaultData: Omit<LocalVaultPayload, 'version' | 'updatedAt'>
): Promise<void> {
  if (!ownerKey || typeof localStorage === 'undefined' || !crypto?.subtle) return;
  try {
    const payload: LocalVaultPayload = {
      version: 2,
      updatedAt: new Date().toISOString(),
      accountTokens: vaultData.accountTokens ?? [],
      botToken: vaultData.botToken ?? null,
      workspaceSnapshot: vaultData.workspaceSnapshot,
    };
    const encrypted = await encryptAccountTokenForUser(
      `vault:${ownerKey}`,
      JSON.stringify(payload)
    );
    localStorage.setItem(`${LOCAL_VAULT_PREFIX}${ownerKey}`, encrypted);
  } catch {
    // Ignore browser storage quota or subtle crypto unavailability
  }
}

export async function loadLocalEncryptedVault(
  ownerKey: string
): Promise<LocalVaultPayload | null> {
  if (!ownerKey || typeof localStorage === 'undefined' || !crypto?.subtle) return null;
  try {
    const raw = localStorage.getItem(`${LOCAL_VAULT_PREFIX}${ownerKey}`);
    if (!raw) return null;
    const json = await decryptAccountTokenForUser(`vault:${ownerKey}`, raw);
    if (!json) return null;
    const parsed = JSON.parse(json) as Partial<LocalVaultPayload>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      version: 2,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      accountTokens: Array.isArray(parsed.accountTokens)
        ? parsed.accountTokens.filter(
            (a) =>
              Boolean(a) &&
              typeof a.discordId === 'string' &&
              typeof a.token === 'string' &&
              a.token.length > 0
          )
        : [],
      botToken: typeof parsed.botToken === 'string' && parsed.botToken ? parsed.botToken : null,
      workspaceSnapshot: parsed.workspaceSnapshot,
    };
  } catch {
    return null;
  }
}

export function clearLocalEncryptedVault(ownerKey: string): void {
  if (!ownerKey || typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(`${LOCAL_VAULT_PREFIX}${ownerKey}`);
  } catch {
    // Ignore storage removal errors
  }
}

export async function exportEncryptedDamnitBackup(
  passphrase: string,
  vaultData: Omit<LocalVaultPayload, 'version' | 'updatedAt'>
): Promise<string> {
  const cleanPass = passphrase.trim();
  if (cleanPass.length < 4) {
    throw new Error('يرجى إدخال كلمة مرور لا تقل عن 4 أحرف لحماية ملف النسخة الاحتياطية.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derivePassphraseAesKey(cleanPass, salt);
  const payload: LocalVaultPayload = {
    version: 2,
    updatedAt: new Date().toISOString(),
    accountTokens: vaultData.accountTokens ?? [],
    botToken: vaultData.botToken ?? null,
    workspaceSnapshot: vaultData.workspaceSnapshot,
  };
  const encoded = new TextEncoder().encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);

  return JSON.stringify(
    {
      format: 'DAMNIT_VAULT_V1',
      cipher: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256-100K',
      exportedAt: payload.updatedAt,
      salt: bytesToBase64(salt),
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    },
    null,
    2
  );
}

export async function importEncryptedDamnitBackup(
  passphrase: string,
  rawText: string
): Promise<LocalVaultPayload> {
  const cleanPass = passphrase.trim();
  if (!cleanPass) {
    throw new Error('يرجى إدخال كلمة مرور فك التشفير.');
  }
  let wrapper: {
    format?: string;
    salt?: string;
    iv?: string;
    ciphertext?: string;
  };
  try {
    wrapper = JSON.parse(rawText) as typeof wrapper;
  } catch {
    throw new Error('صيغة ملف النسخة الاحتياطية غير صالحة.');
  }
  if (
    wrapper.format !== 'DAMNIT_VAULT_V1' ||
    !wrapper.salt ||
    !wrapper.iv ||
    !wrapper.ciphertext
  ) {
    throw new Error('هذا الملف لا يتبع صيغة خزنة Damnit المشفرة.');
  }
  try {
    const salt = base64ToBytes(wrapper.salt);
    const iv = base64ToBytes(wrapper.iv);
    const data = base64ToBytes(wrapper.ciphertext);
    const key = await derivePassphraseAesKey(cleanPass, salt);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) },
      key,
      new Uint8Array(data)
    );
    const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as Partial<LocalVaultPayload>;
    return {
      version: 2,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      accountTokens: Array.isArray(parsed.accountTokens)
        ? parsed.accountTokens.filter(
            (a) => Boolean(a) && typeof a.discordId === 'string' && typeof a.token === 'string'
          )
        : [],
      botToken: typeof parsed.botToken === 'string' && parsed.botToken ? parsed.botToken : null,
      workspaceSnapshot: parsed.workspaceSnapshot,
    };
  } catch {
    throw new Error('كلمة المرور غير صحيحة أو الملف تالف.');
  }
}

export function buildWorkspaceSnapshotFromState(state: AppEngineState): CloudWorkspacePayload {
  const completedQuestsCount = state.accounts.reduce(
    (sum, acc) => sum + acc.quests.filter((q) => q.status === 'completed').length,
    0
  );
  return {
    safeQuestMode: Boolean(state.safeQuestMode),
    autoSolveNewQuests: Boolean(state.autoSolveNewQuests),
    includeDesktopPlayInAutoSolve: Boolean(state.includeDesktopPlayInAutoSolve),
    badgeHoursTotal: Number(Math.min(100000, Math.max(0, state.voiceSession.badgeHoursTotal)).toFixed(4)),
    completedQuestsCount: Math.min(100000, Math.max(0, Math.trunc(completedQuestsCount))),
    primaryAccountId: state.primaryAccountId ?? null,
    presenceActive: Boolean(state.presence.active),
    presenceOnlineStatus: state.presence.onlineStatus || 'online',
    presenceApplyToAllAccounts: Boolean(state.presence.applyToAllAccounts),
    presenceScheduleMode: state.presence.scheduleMode || 'simultaneous',
    presenceTimezone: state.presence.timezone || 'Asia/Riyadh',
    presenceCustomStatusText: state.presence.customStatusText ?? '',
    presenceCustomStatusEmoji: state.presence.customStatusEmoji ?? '',
    presenceKeepAlive247: state.presence.keepAlive247 !== false,
    presenceActivities: state.presence.activities,
    voiceConnected: Boolean(state.voiceSession.connected),
    voiceGuildId: state.voiceConfig.guildId,
    voiceGuildName: state.voiceConfig.guildName,
    voiceChannelId: state.voiceConfig.channelId,
    voiceChannelName: state.voiceConfig.channelName,
    voiceSelfMute: Boolean(state.voiceConfig.selfMute),
    voiceSelfDeaf: Boolean(state.voiceConfig.selfDeaf),
    voiceAutoReconnect: state.voiceConfig.autoReconnect !== false,
    voiceGoLiveEnabled: Boolean(state.voiceConfig.goLiveEnabled),
    voiceWatcherEnabled: Boolean(state.voiceConfig.watcherEnabled),
    accountVoiceConfigs: sanitizeAccountVoiceConfigsForFirestore(state.accountVoiceConfigs),
    accountPresences: sanitizeAccountPresencesForFirestore(state.accountPresences),
    statusRotator: state.statusRotator,
    alertConfig: state.alertConfig,
    scheduledMessages: sanitizeScheduledMessagesForFirestore(state.scheduledMessages),
  };
}

function sanitizeScheduledMessagesForFirestore(
  tasks: ScheduledMessageTask[] | undefined
): ScheduledMessageTask[] {
  if (!Array.isArray(tasks)) return [];
  const out: ScheduledMessageTask[] = [];
  for (const t of tasks.slice(0, 15)) {
    if (!t || typeof t !== 'object') continue;
    if (!/^[0-9]{10,32}$/.test(String(t.accountId || '')) || !/^[0-9]{10,32}$/.test(String(t.channelId || ''))) {
      continue;
    }
    const content = String(t.content || '').trim().slice(0, 1500);
    if (!content) continue;
    out.push({
      id: String(t.id || '').slice(0, 64),
      accountId: String(t.accountId),
      guildId: String(t.guildId || '').slice(0, 32),
      guildName: String(t.guildName || 'سيرفر ديسكورد').slice(0, 100),
      channelId: String(t.channelId),
      channelName: String(t.channelName || 'قناة نصية').slice(0, 100),
      content,
      intervalMinutes: Math.max(2, Math.min(10080, Math.round(Number(t.intervalMinutes) || 120))),
      enabled: Boolean(t.enabled),
      lastSentAt: typeof t.lastSentAt === 'string' ? t.lastSentAt.slice(0, 64) : null,
      sentCount: Math.max(0, Math.round(Number(t.sentCount) || 0)),
      lastError: typeof t.lastError === 'string' ? t.lastError.slice(0, 200) : null,
    });
  }
  return out;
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

function sanitizeAccountPresencesForFirestore(
  configs: Record<string, PresenceConfig> | undefined
): Record<string, PresenceConfig> {
  if (!configs || typeof configs !== 'object') return {};
  const result: Record<string, PresenceConfig> = {};
  for (const [accountId, cfg] of Object.entries(configs).slice(0, 15)) {
    if (!/^[0-9]{10,32}$/.test(accountId) || !cfg || typeof cfg !== 'object') continue;
    const rawActs = Array.isArray(cfg.activities) ? cfg.activities.slice(0, 5) : [];
    const safeActivities = rawActs.map((act) =>
      sanitizeActivityForFirestore(act)
    ) as unknown as ActivityItem[];
    result[accountId] = {
      active: Boolean(cfg.active),
      onlineStatus:
        cfg.onlineStatus === 'idle' || cfg.onlineStatus === 'dnd' || cfg.onlineStatus === 'invisible'
          ? cfg.onlineStatus
          : 'online',
      applyToAllAccounts: Boolean(cfg.applyToAllAccounts),
      scheduleMode: cfg.scheduleMode === 'scheduled' ? 'scheduled' : 'simultaneous',
      timezone: String(cfg.timezone || 'Asia/Riyadh').slice(0, 64),
      keepAlive247: cfg.keepAlive247 !== false,
      customStatusText: String(cfg.customStatusText || '').slice(0, 128),
      customStatusEmoji: String(cfg.customStatusEmoji || '').slice(0, 16),
      activities: safeActivities,
      startedAt: typeof cfg.startedAt === 'string' ? cfg.startedAt.slice(0, 64) : null,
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

function buildPresenceActivitiesWithMeta(state: AppEngineState): Array<Record<string, unknown>> {
  const baseActs =
    state.presence.activities.length > 0
      ? state.presence.activities.slice(0, 5)
      : createInitialEngineState().presence.activities.slice(0, 5);
  const serialized = baseActs.map(sanitizeActivityForFirestore);
  if (serialized.length > 0) {
    const safeScheduled = sanitizeScheduledMessagesForFirestore(state.scheduledMessages);
    const meta: EmbeddedWorkspaceMeta = {
      primaryAccountId: state.primaryAccountId ?? null,
      presenceActive: Boolean(state.presence.active),
      presenceApplyToAllAccounts: Boolean(state.presence.applyToAllAccounts),
      presenceCustomStatusText: String(state.presence.customStatusText || '').slice(0, 128),
      presenceCustomStatusEmoji: String(state.presence.customStatusEmoji || '').slice(0, 16),
      presenceKeepAlive247: state.presence.keepAlive247 !== false,
      includeDesktopPlayInAutoSolve: Boolean(state.includeDesktopPlayInAutoSolve),
      voiceConnected: Boolean(state.voiceSession.connected),
      accountVoiceConfigs: sanitizeAccountVoiceConfigsForFirestore(state.accountVoiceConfigs),
      ...(state.accountPresences && Object.keys(state.accountPresences).length > 0
        ? { accountPresences: sanitizeAccountPresencesForFirestore(state.accountPresences) }
        : {}),
      ...(state.statusRotator ? { statusRotator: state.statusRotator } : {}),
      ...(state.alertConfig ? { alertConfig: state.alertConfig } : {}),
      ...(safeScheduled.length > 0 ? { scheduledMessages: safeScheduled } : {}),
    };
    serialized[0] = {
      ...serialized[0],
      _workspaceMeta: meta,
    };
  }
  return serialized;
}

function extractPresenceAndMeta(
  rawList: unknown,
  fallbackActivities: ActivityItem[]
): {
  activities: ActivityItem[];
  meta: EmbeddedWorkspaceMeta;
} {
  if (!Array.isArray(rawList) || rawList.length === 0) {
    return { activities: fallbackActivities, meta: {} };
  }
  let meta: EmbeddedWorkspaceMeta = {};
  const cleaned: ActivityItem[] = [];
  rawList.forEach((entry, idx) => {
    if (!entry || typeof entry !== 'object') return;
    const copy = { ...(entry as Record<string, unknown>) };
    if (idx === 0 && copy._workspaceMeta && typeof copy._workspaceMeta === 'object') {
      meta = copy._workspaceMeta as EmbeddedWorkspaceMeta;
    }
    delete copy._workspaceMeta;
    cleaned.push(copy as unknown as ActivityItem);
  });
  return {
    activities: cleaned.length > 0 ? cleaned : fallbackActivities,
    meta,
  };
}

const ensureParentInflightMap = new Map<string, Promise<void>>();

async function ensureParentWorkspaceDoc(
  uid: string,
  fallbackState?: AppEngineState
): Promise<void> {
  const inflight = ensureParentInflightMap.get(uid);
  if (inflight) {
    await inflight;
    return;
  }

  const task = (async () => {
    const userPath = `users/${uid}`;
    const userRef = doc(db, 'users', uid);
    const snap = await getDoc(userRef);
    if (snap.exists()) return;

    const base = fallbackState ?? createInitialEngineState();
    const completedCount = base.accounts.reduce(
      (sum, acc) => sum + acc.quests.filter((q) => q.status === 'completed').length,
      0
    );
    const initialDoc: Record<string, unknown> = {
      ownerId: uid,
      safeQuestMode: Boolean(base.safeQuestMode),
      autoSolveNewQuests: Boolean(base.autoSolveNewQuests),
      badgeHoursTotal: Number(Math.min(100000, Math.max(0, base.voiceSession.badgeHoursTotal)).toFixed(4)),
      completedQuestsCount: Math.min(100000, Math.max(0, Math.trunc(completedCount))),
      presenceOnlineStatus: base.presence.onlineStatus || 'online',
      presenceScheduleMode: base.presence.scheduleMode || 'simultaneous',
      presenceTimezone: (base.presence.timezone || 'Asia/Riyadh').slice(0, 64),
      presenceActivities: buildPresenceActivitiesWithMeta(base),
      voiceGuildId: (base.voiceConfig.guildId || '').slice(0, 32),
      voiceGuildName: (base.voiceConfig.guildName || '').slice(0, 100),
      voiceChannelId: (base.voiceConfig.channelId || '').slice(0, 32),
      voiceChannelName: (base.voiceConfig.channelName || '').slice(0, 100),
      voiceSelfMute: Boolean(base.voiceConfig.selfMute),
      voiceSelfDeaf: Boolean(base.voiceConfig.selfDeaf),
      voiceAutoReconnect: Boolean(base.voiceConfig.autoReconnect),
      voiceGoLiveEnabled: Boolean(base.voiceConfig.goLiveEnabled),
      voiceWatcherEnabled: Boolean(base.voiceConfig.watcherEnabled),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(userRef, initialDoc);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  })();

  ensureParentInflightMap.set(uid, task);
  try {
    await task;
  } finally {
    ensureParentInflightMap.delete(uid);
  }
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
  savedBotToken: string | null;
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
      badgeHoursTotal: Number(Math.min(100000, Math.max(0, fallbackState.voiceSession.badgeHoursTotal)).toFixed(4)),
      completedQuestsCount: Math.min(100000, Math.max(0, Math.trunc(completedCount))),
      presenceOnlineStatus: fallbackState.presence.onlineStatus,
      presenceScheduleMode: fallbackState.presence.scheduleMode,
      presenceTimezone: (fallbackState.presence.timezone || 'Asia/Riyadh').slice(0, 64),
      presenceActivities: buildPresenceActivitiesWithMeta(fallbackState),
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
  let savedBotToken: string | null = null;
  try {
    const q = query(
      collection(db, 'users', uid, 'accounts'),
      where('ownerId', '==', uid),
      limit(25)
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
      if (data.globalName === BOT_ACCOUNT_MARKER) {
        savedBotToken = token;
        continue;
      }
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

  const { activities: cleanedActivities, meta } = extractPresenceAndMeta(
    existingData.presenceActivities,
    fallbackState.presence.activities
  );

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
      typeof meta.includeDesktopPlayInAutoSolve === 'boolean'
        ? meta.includeDesktopPlayInAutoSolve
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
    presenceActive:
      typeof meta.presenceActive === 'boolean'
        ? meta.presenceActive
        : fallbackState.presence.active,
    presenceOnlineStatus:
      typeof existingData.presenceOnlineStatus === 'string'
        ? (existingData.presenceOnlineStatus as DiscordOnlineStatus)
        : fallbackState.presence.onlineStatus,
    presenceApplyToAllAccounts:
      typeof meta.presenceApplyToAllAccounts === 'boolean'
        ? meta.presenceApplyToAllAccounts
        : fallbackState.presence.applyToAllAccounts,
    presenceScheduleMode:
      typeof existingData.presenceScheduleMode === 'string'
        ? (existingData.presenceScheduleMode as PresenceScheduleMode)
        : fallbackState.presence.scheduleMode,
    presenceTimezone:
      typeof existingData.presenceTimezone === 'string'
        ? existingData.presenceTimezone
        : fallbackState.presence.timezone,
    presenceCustomStatusText:
      typeof meta.presenceCustomStatusText === 'string'
        ? meta.presenceCustomStatusText
        : fallbackState.presence.customStatusText ?? '',
    presenceCustomStatusEmoji:
      typeof meta.presenceCustomStatusEmoji === 'string'
        ? meta.presenceCustomStatusEmoji
        : fallbackState.presence.customStatusEmoji ?? '',
    presenceKeepAlive247:
      typeof meta.presenceKeepAlive247 === 'boolean'
        ? meta.presenceKeepAlive247
        : fallbackState.presence.keepAlive247 !== false,
    presenceActivities: cleanedActivities,
    voiceConnected:
      typeof meta.voiceConnected === 'boolean'
        ? meta.voiceConnected
        : Boolean(fallbackState.voiceSession.connected),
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
    primaryAccountId:
      typeof meta.primaryAccountId === 'string'
        ? meta.primaryAccountId
        : fallbackState.primaryAccountId ?? null,
    accountVoiceConfigs:
      meta.accountVoiceConfigs && typeof meta.accountVoiceConfigs === 'object'
        ? sanitizeAccountVoiceConfigsForFirestore(meta.accountVoiceConfigs)
        : fallbackState.accountVoiceConfigs,
    accountPresences:
      meta.accountPresences && typeof meta.accountPresences === 'object'
        ? sanitizeAccountPresencesForFirestore(meta.accountPresences)
        : fallbackState.accountPresences ?? {},
    statusRotator: meta.statusRotator ?? fallbackState.statusRotator,
    alertConfig: meta.alertConfig ?? fallbackState.alertConfig,
    scheduledMessages: sanitizeScheduledMessagesForFirestore(
      meta.scheduledMessages ?? fallbackState.scheduledMessages
    ),
  };

  return { workspace, savedAccounts, savedBotToken };
}

export async function syncWorkspaceProgressToCloud(
  uid: string,
  state: AppEngineState
): Promise<void> {
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  await ensureParentWorkspaceDoc(uid, state);

  const completedQuestsCount = state.accounts.reduce(
    (sum, acc) => sum + acc.quests.filter((q) => q.status === 'completed').length,
    0
  );

  const patch: Record<string, unknown> = {
    safeQuestMode: Boolean(state.safeQuestMode),
    autoSolveNewQuests: Boolean(state.autoSolveNewQuests),
    badgeHoursTotal: Number(Math.min(100000, Math.max(0, state.voiceSession.badgeHoursTotal)).toFixed(4)),
    completedQuestsCount: Math.min(100000, Math.max(0, Math.trunc(completedQuestsCount))),
    presenceOnlineStatus: state.presence.onlineStatus || 'online',
    presenceScheduleMode: state.presence.scheduleMode || 'simultaneous',
    presenceTimezone: (state.presence.timezone || 'Asia/Riyadh').slice(0, 64),
    presenceActivities: buildPresenceActivitiesWithMeta(state),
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
  await ensureParentWorkspaceDoc(uid);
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
  token?: string;
  encryptedTokenOverride?: string;
  completedQuestsCount?: number;
  fallbackState?: AppEngineState;
}): Promise<void> {
  const {
    uid,
    discordId,
    username,
    globalName,
    avatarUrl,
    token,
    encryptedTokenOverride,
    completedQuestsCount = 0,
    fallbackState,
  } = params;
  if (!/^[0-9]{10,32}$/.test(discordId)) return;
  const encryptedToken = encryptedTokenOverride
    ? encryptedTokenOverride
    : token
      ? await encryptAccountTokenForUser(uid, token)
      : '';
  if (!encryptedToken) return;
  await ensureParentWorkspaceDoc(uid, fallbackState);

  const accountPath = `users/${uid}/accounts/${discordId}`;
  const accountRef = doc(db, 'users', uid, 'accounts', discordId);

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
      username: (username || 'discord_user').slice(0, 64),
      globalName: (globalName || username || 'Discord').slice(0, 64),
      encryptedToken: encryptedToken.slice(0, 2048),
      completedQuestsCount: Math.min(100000, Math.max(0, Math.trunc(completedQuestsCount))),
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
      username: (username || 'discord_user').slice(0, 64),
      globalName: (globalName || username || 'Discord').slice(0, 64),
      encryptedToken: encryptedToken.slice(0, 2048),
      completedQuestsCount: Math.min(100000, Math.max(0, Math.trunc(completedQuestsCount))),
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

export async function saveBotTokenToCloud(params: {
  uid: string;
  botToken?: string;
  encryptedTokenOverride?: string;
  botId?: string | null;
  botUsername: string | null;
  fallbackState?: AppEngineState;
}): Promise<void> {
  const { uid, botToken, encryptedTokenOverride, botId, botUsername, fallbackState } = params;
  const resolvedBotId =
    (botId && /^[0-9]{10,32}$/.test(botId) ? botId : null) ??
    (botToken ? extractDiscordIdFromToken(botToken) : null);
  if (!resolvedBotId) return;
  await saveDiscordAccountToCloud({
    uid,
    discordId: resolvedBotId,
    username: (botUsername || 'WatcherBot').slice(0, 64),
    globalName: BOT_ACCOUNT_MARKER,
    avatarUrl: null,
    token: botToken,
    encryptedTokenOverride,
    completedQuestsCount: 0,
    fallbackState,
  });
}

export async function removeBotTokenFromCloud(uid: string): Promise<void> {
  try {
    const q = query(
      collection(db, 'users', uid, 'accounts'),
      where('ownerId', '==', uid),
      limit(25)
    );
    const snap = await getDocs(q);
    for (const d of snap.docs) {
      const data = d.data() as { globalName?: string };
      if (data.globalName === BOT_ACCOUNT_MARKER) {
        await deleteDoc(d.ref);
      }
    }
  } catch {
    // Ignore bot doc cleanup error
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
