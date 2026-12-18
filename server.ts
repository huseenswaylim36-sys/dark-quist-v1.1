import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import dotenv from 'dotenv';
import cookieParser from 'cookie-parser';
import express, { type NextFunction, type Request, type Response } from 'express';
import WebSocket from 'ws';
import {
  OAUTH_SESSION_COOKIE_NAME,
  OAUTH_STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  deleteOAuthSession,
  getOAuthSession,
  getRedirectUri,
  isAllowedRequestOrigin,
  renderOAuthCallbackHtml,
  saveOAuthSession,
  type DiscordOAuthUser,
} from './server/oauthHelpers.ts';
import {
  clearOwnerVaultTokens,
  getLinkedFirebaseUid,
  getOwnerVaultMeta,
  listSavedOwnerWorkspaces,
  loadLastPublicOrigin,
  loadOwnerAccountTokens,
  loadOwnerBotToken,
  loadOwnerPreferences,
  loadUploadedMediaFromDisk,
  normalizeOwnerKey,
  removeLegacyGlobalPreferencesFile,
  removeOwnerAccountToken,
  saveIdentityLink,
  saveLastPublicOrigin,
  saveOwnerAccountToken,
  saveOwnerBotToken,
  saveOwnerPreferences,
  saveUploadedMediaToDisk,
  sealAccountTokenForClientUid,
  loadProfileBackupsForOwnerAccount,
  saveProfileBackupsForOwnerAccount,
  verifyFirebaseIdToken,
  type ProfileBackupRecord,
} from './server/workspaceStore.ts';
import {
  DEFAULT_APP_ID_BY_ACTIVITY_TYPE,
  FALLBACK_DISCORD_RPC_APP_IDS,
  advanceActivityQueueIfNeeded,
  advanceScheduledMessageTask,
  advanceStatusRotatorIfNeeded,
  allocateUniqueActivityAppId,
  buildGatewayActivitiesPayload,
  computeRateLimitBackoffMs,
  createDefaultActivityItem,
  createDefaultPresenceConfig,
  createInitialEngineState,
  decodeDiscordPublicFlagsBadges,
  decodeDiscordSnowflakeTimestamp,
  filterDetectableGames,
  getActivityTypeLabel,
  getEffectiveDurationSeconds,
  getNextPrimaryAccountId,
  getNextScheduledMessageRun,
  isQuestAutoSolveEligible,
  parseDiscordInviteCode,
  parseDiscordQuestsWithStats,
  pickNextEligibleAutoQuest,
  pickRunningQuestActivityForPresence,
  resolveAccountEffectivePresence,
  resolveAccountRole,
  resolveActiveScheduledActivities,
  sanitizeHttpUrl,
  startAllIncompleteQuests,
  tickVoiceSession,
  validateDiscordTokenFormat,
  validateSnowflake,
  type RawDiscordQuest,
} from './src/lib/questEngine.ts';
import type {
  AccountGuildInspectorEntry,
  AccountInspectorDetails,
  AccountRelationshipSummary,
  AccountVoiceConfig,
  ActivityImageCheckResult,
  ActivityItem,
  ActivityTimerMode,
  ActivityType,
  AppEngineState,
  AutomationLogEntry,
  DetectableGame,
  DiscordBadgeInfo,
  DiscordConnectionItem,
  DiscordDmChannelSummary,
  DiscordDmSelfMessage,
  DiscordGuildInfo,
  DiscordInviteInspection,
  DiscordMutualsResult,
  DiscordOnlineStatus,
  DiscordPersonalSettings,
  DiscordProfileInfo,
  DiscordQuest,
  DiscordUserLookupResult,
  EmbedStudioPayload,
  GatewayStatus,
  GuildAssetsResult,
  ManagedAccountSummary,
  MediaShowResult,
  MusicTrackResult,
  NitroBoostSlotInfo,
  PresenceConfig,
  PresenceScheduleMode,
  ProfileBackupSummary,
  ProfileIdeaResult,
  ProfileSearchCategory,
  QueueEpisodeItem,
  QueueTrackItem,
  ScheduledMessageTask,
  StatusRotatorConfig,
  VoiceAnchorConfig,
  WebhookAlertConfig,
} from './src/lib/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DISCORD_API_V9 = 'https://discord.com/api/v9';
const DISCORD_API_V10 = 'https://discord.com/api/v10';
const DISCORD_GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';
const SESSION_COOKIE_NAME = 'nujuz_sid';

const FIREBASE_PROJECT_ID = (() => {
  try {
    const raw = fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return parsed.projectId || 'gen-lang-client-0402859988';
  } catch {
    return 'gen-lang-client-0402859988';
  }
})();

const DISCORD_DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const DISCORD_ELECTRON_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9175 Chrome/128.0.6613.186 Electron/32.2.2 Safari/537.36';

let cachedBuildNumber = 698700;
let cachedBuildNumberAt = 0;

async function getLiveClientBuildNumber(): Promise<number> {
  const now = Date.now();
  if (now - cachedBuildNumberAt < 6 * 3600 * 1000) {
    return cachedBuildNumber;
  }
  try {
    const res = await fetch('https://discord.com/app', {
      headers: { 'User-Agent': DISCORD_DESKTOP_UA },
      signal: AbortSignal.timeout(3500),
    });
    if (res.ok) {
      const html = await res.text();
      const match =
        html.match(/build_number["':\s=]+(\d{5,7})/i) ??
        html.match(/BUILD_NUMBER["':\s=]+(\d{5,7})/i);
      if (match && match[1]) {
        const parsed = Number(match[1]);
        if (parsed >= 300000 && parsed <= 9999999) {
          cachedBuildNumber = parsed;
          cachedBuildNumberAt = now;
        }
      }
    }
  } catch {
    // Keep fallback build number silently
  }
  cachedBuildNumberAt = now;
  return cachedBuildNumber;
}

async function getDiscordClientProperties() {
  const buildNumber = await getLiveClientBuildNumber();
  return {
    os: 'Windows',
    browser: 'Chrome',
    device: '',
    system_locale: 'en-US',
    has_client_mods: false,
    browser_user_agent: DISCORD_DESKTOP_UA,
    browser_version: '131.0.0.0',
    os_version: '10',
    referrer: '',
    referring_domain: '',
    referrer_current: '',
    referring_domain_current: '',
    release_channel: 'stable',
    client_build_number: buildNumber,
    client_event_source: null,
  };
}

async function getDiscordDesktopQuestProperties() {
  const buildNumber = await getLiveClientBuildNumber();
  return {
    os: 'Windows',
    browser: 'Discord Client',
    release_channel: 'stable',
    client_version: '1.0.9175',
    os_version: '10.0.26100',
    os_arch: 'x64',
    app_arch: 'x64',
    system_locale: 'en-US',
    has_client_mods: false,
    browser_user_agent: DISCORD_ELECTRON_UA,
    browser_version: '32.2.2',
    client_build_number: buildNumber,
    native_build_number: 56907,
    client_event_source: null,
    design_id: 0,
  };
}

async function buildDiscordUserHeaders(token: string): Promise<Record<string, string>> {
  const props = await getDiscordClientProperties();
  const superProps = Buffer.from(JSON.stringify(props)).toString('base64');

  return {
    Authorization: token,
    Accept: '*/*',
    'Accept-Language': 'en-US,en;q=0.9',
    'Content-Type': 'application/json',
    'User-Agent': DISCORD_DESKTOP_UA,
    'X-Super-Properties': superProps,
    'X-Discord-Locale': 'en-US',
    'X-Discord-Timezone': 'Asia/Riyadh',
    'X-Debug-Options': 'bugReporterEnabled',
    'Sec-Fetch-Dest': 'empty',
    'Sec-Fetch-Mode': 'cors',
    'Sec-Fetch-Site': 'same-origin',
    Origin: 'https://discord.com',
    Referer: 'https://discord.com/channels/@me',
  };
}

async function buildDiscordDesktopQuestHeaders(token: string): Promise<Record<string, string>> {
  const props = await getDiscordDesktopQuestProperties();
  const superProps = Buffer.from(JSON.stringify(props)).toString('base64');

  return {
    Authorization: token,
    Accept: '*/*',
    'Accept-Language': 'en-US',
    'Content-Type': 'application/json',
    'User-Agent': DISCORD_ELECTRON_UA,
    'X-Super-Properties': superProps,
    'X-Discord-Locale': 'en-US',
    'X-Discord-Timezone': 'Asia/Riyadh',
    'X-Debug-Options': 'bugReporterEnabled',
    Origin: 'https://discord.com',
    Referer: 'https://discord.com/quests',
  };
}

function toBackupSummaries(records: ProfileBackupRecord[]): ProfileBackupSummary[] {
  return records.map(({ avatarDataUri: _a, bannerDataUri: _b, ...rest }) => rest);
}

function sanitizeAccountVoiceConfigsMap(
  raw: unknown
): Record<string, AccountVoiceConfig> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, AccountVoiceConfig> = {};
  for (const [accId, val] of Object.entries(raw as Record<string, unknown>).slice(0, 25)) {
    if (!validateSnowflake(accId) || !val || typeof val !== 'object') continue;
    const v = val as Partial<AccountVoiceConfig>;
    result[accId] = {
      accountId: accId,
      enabled: Boolean(v.enabled),
      guildId: typeof v.guildId === 'string' && validateSnowflake(v.guildId) ? v.guildId.trim() : '',
      guildName: typeof v.guildName === 'string' && v.guildName.trim() ? v.guildName.trim().slice(0, 100) : 'لم يتم الاختيار',
      channelId: typeof v.channelId === 'string' && validateSnowflake(v.channelId) ? v.channelId.trim() : '',
      channelName: typeof v.channelName === 'string' && v.channelName.trim() ? v.channelName.trim().slice(0, 100) : 'لم يتم الاختيار',
      selfMute: typeof v.selfMute === 'boolean' ? v.selfMute : true,
      selfDeaf: typeof v.selfDeaf === 'boolean' ? v.selfDeaf : true,
      autoReconnect: typeof v.autoReconnect === 'boolean' ? v.autoReconnect : true,
      goLiveEnabled: Boolean(v.goLiveEnabled),
    };
  }
  return result;
}

interface GatewayHandle {
  ws: WebSocket | null;
  heartbeatTimer: NodeJS.Timeout | null;
  reconnectTimer: NodeJS.Timeout | null;
  connectTimeoutTimer: NodeJS.Timeout | null;
  seq: number | null;
  sessionId: string | null;
  resumeGatewayUrl: string | null;
  intentionalClose: boolean;
  heartbeatIntervalMs: number;
  awaitingHeartbeatAck: boolean;
  lastHeartbeatSentAt: number;
  lastHeartbeatAckAt: number;
  pingMs: number | null;
  connectedSince: number | null;
  connectingStartedAt: number;
  reconnectCount: number;
  consecutiveFailures: number;
  lastPresenceKeepAliveAt: number;
  lastCloseCode: number | null;
}

function createGatewayHandle(): GatewayHandle {
  return {
    ws: null,
    heartbeatTimer: null,
    reconnectTimer: null,
    connectTimeoutTimer: null,
    seq: null,
    sessionId: null,
    resumeGatewayUrl: null,
    intentionalClose: false,
    heartbeatIntervalMs: 41250,
    awaitingHeartbeatAck: false,
    lastHeartbeatSentAt: 0,
    lastHeartbeatAckAt: 0,
    pingMs: null,
    connectedSince: null,
    connectingStartedAt: 0,
    reconnectCount: 0,
    consecutiveFailures: 0,
    lastPresenceKeepAliveAt: 0,
    lastCloseCode: null,
  };
}

interface VoiceGatewayHandle {
  ws: WebSocket | null;
  heartbeatTimer: NodeJS.Timeout | null;
  connectTimeoutTimer: NodeJS.Timeout | null;
  rejoinTimer: NodeJS.Timeout | null;
  sessionId: string | null;
  endpoint: string | null;
  token: string | null;
  guildId: string | null;
  expectedGuildId: string | null;
  expectedChannelId: string | null;
  actualChannelId: string | null;
  lastJoinSignature: string;
  lastStreamSignature: string;
  voiceWsConnected: boolean;
  awaitingVoiceAck: boolean;
  lastVoiceHeartbeatSentAt: number;
  voicePingMs: number | null;
  voiceSsrc: number | null;
  voiceSeq: number | null;
  voiceLastCloseCode: number | null;
  voiceLastError: string | null;
  voiceConsecutiveFailures: number;
  voiceRejoinCycleAt: number;
  voiceWsDisconnectedAt: number;
  lastSpeakKeepAliveAt: number;
  reconnectCount: number;
  lastVerifyAt: number;
  lastAlertAt: number;
}

function createVoiceGatewayHandle(): VoiceGatewayHandle {
  return {
    ws: null,
    heartbeatTimer: null,
    connectTimeoutTimer: null,
    rejoinTimer: null,
    sessionId: null,
    endpoint: null,
    token: null,
    guildId: null,
    expectedGuildId: null,
    expectedChannelId: null,
    actualChannelId: null,
    lastJoinSignature: '',
    lastStreamSignature: '',
    voiceWsConnected: false,
    awaitingVoiceAck: false,
    lastVoiceHeartbeatSentAt: 0,
    voicePingMs: null,
    voiceSsrc: null,
    voiceSeq: null,
    voiceLastCloseCode: null,
    voiceLastError: null,
    voiceConsecutiveFailures: 0,
    voiceRejoinCycleAt: 0,
    voiceWsDisconnectedAt: 0,
    lastSpeakKeepAliveAt: 0,
    reconnectCount: 0,
    lastVerifyAt: 0,
    lastAlertAt: 0,
  };
}

interface AccountRuntime {
  id: string;
  token: string; // Strictly in server RAM only
  gw: GatewayHandle;
  voice: VoiceGatewayHandle;
  summary: ManagedAccountSummary;
  nextQuestTickAt: Map<string, number>;
  questCooldownUntilMs: Map<string, number>;
  lastQuestErrorById: Map<string, string>;
  nextAutoQueueAt: number;
  rateLimitedUntilMs: number;
  lastQuestsFetchMs: number;
  lastRestRequestAtMs: number;
  restQueueTail: Promise<void>;
  questScanInFlight: boolean;
  lastPresenceSignature: string;
  lastSettingsSignature: string;
  lastSettingsSyncAt: number;
  presenceResyncTimer: NodeJS.Timeout | null;
}

interface ServerSession {
  id: string;
  ownerKey: string | null;
  createdAt: number;
  lastSeenAt: number;
  lastPublicOrigin: string | null;
  state: AppEngineState;
  accounts: Map<string, AccountRuntime>;
  botToken: string | null; // Strictly in server RAM only
  botUserId: string | null;
  botGw: GatewayHandle;
  botVoice: VoiceGatewayHandle;
  vaultRestored: boolean;
  vaultRestorePromise: Promise<void> | null;
}

const sessions = new Map<string, ServerSession>();
const ownerSessions = new Map<string, ServerSession>();
const externalAssetCache = new Map<string, { assetPath: string; appId: string }>();
const failedExternalAssetCache = new Map<string, number>();
const uploadedMediaMap = new Map<string, { mime: string; data: Buffer; createdAt: number }>();

async function discordUserRestFetch(
  session: ServerSession,
  account: AccountRuntime,
  url: string,
  init: RequestInit = {},
  contextLabel = 'Discord API'
): Promise<globalThis.Response> {
  const runRequest = async (): Promise<globalThis.Response> => {
    const now = Date.now();
    if (now < account.rateLimitedUntilMs) {
      return new Response(
        JSON.stringify({ message: 'Local protection cooldown active', retry_after: Math.ceil((account.rateLimitedUntilMs - now) / 1000) }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const elapsedSinceLast = now - account.lastRestRequestAtMs;
    const minPacingGapMs = 950;
    if (elapsedSinceLast < minPacingGapMs) {
      await new Promise((r) => setTimeout(r, minPacingGapMs - elapsedSinceLast));
    }

    const headers = await buildDiscordUserHeaders(account.token);
    const mergedHeaders: Record<string, string> = {
      ...headers,
      ...(init.headers as Record<string, string> | undefined),
    };
    const methodUpper = (init.method ?? 'GET').toUpperCase();
    if (!init.body && (methodUpper === 'GET' || methodUpper === 'DELETE' || methodUpper === 'HEAD')) {
      const explicitHeaders = init.headers as Record<string, string> | undefined;
      if (!explicitHeaders || !('Content-Type' in explicitHeaders)) {
        delete mergedHeaders['Content-Type'];
      }
    }
    account.lastRestRequestAtMs = Date.now();

    const res = await fetch(url, {
      ...init,
      headers: mergedHeaders,
      signal: init.signal ?? AbortSignal.timeout(9000),
    });

    if (res.status === 429) {
      let retrySec = 15;
      try {
        const cloneJson = (await res.clone().json()) as { retry_after?: number };
        if (typeof cloneJson.retry_after === 'number' && Number.isFinite(cloneJson.retry_after)) {
          retrySec = cloneJson.retry_after;
        }
      } catch {
        const h = Number(res.headers.get('retry-after'));
        if (Number.isFinite(h) && h > 0) retrySec = h;
      }
      triggerAccountRateLimit(session, account, retrySec, contextLabel);
      return res;
    }

    // Proactive Discord rate-limit header pacing BEFORE hitting 429
    const proactiveMs = computeRateLimitBackoffMs(
      res.headers.get('x-ratelimit-remaining'),
      res.headers.get('x-ratelimit-reset-after')
    );
    if (proactiveMs > 0) {
      account.lastRestRequestAtMs = Date.now() + Math.min(proactiveMs, 15_000);
      account.summary.safePacingActive = true;
    }
    return res;
  };

  const task = account.restQueueTail.then(runRequest, runRequest);
  account.restQueueTail = task.then(() => undefined, () => undefined);
  return task;
}
const serverStartedAtIso = new Date().toISOString();
let persistedPublicOrigin: string | null = loadLastPublicOrigin() || process.env.APP_URL?.trim() || null;
let lastSelfPingAtIso: string | null = null;
let cachedDetectableGames: DetectableGame[] = [];
let cachedGamesAt = 0;

function recordPublicOrigin(session: ServerSession | null, origin: string | null) {
  if (!origin) return;
  if (session) {
    session.lastPublicOrigin = origin;
  }
  if (origin !== persistedPublicOrigin) {
    persistedPublicOrigin = origin;
    saveLastPublicOrigin(origin);
  }
}

function syncUptimeMeta(session: ServerSession) {
  session.state.uptimeInfo = {
    startedAt: serverStartedAtIso,
    publicOrigin: session.lastPublicOrigin || persistedPublicOrigin || null,
    lastSelfPingAt: lastSelfPingAtIso,
  };
}

function redactSensitiveText(raw: string): string {
  return raw
    .replace(/[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{18,}/g, '[REDACTED_TOKEN]')
    .replace(/\b(Bot|Bearer)\s+[A-Za-z0-9._-]{12,}\b/gi, '$1 [REDACTED]');
}

function syncSecurityMeta(session: ServerSession) {
  const vaultMeta = session.ownerKey
    ? getOwnerVaultMeta(session.ownerKey)
    : { savedAccountsCount: 0, savedBotToken: false, lastSavedAt: null };
  session.state.security = {
    vaultEncrypted: true,
    cipherSuite: 'AES-256-GCM',
    savedAccountsCount: vaultMeta.savedAccountsCount,
    savedBotToken: vaultMeta.savedBotToken,
    lastSavedAt: vaultMeta.lastSavedAt,
    keepAlive247Active: session.state.presence.keepAlive247 !== false,
  };
  syncUptimeMeta(session);
}

function persistSessionPreferences(session: ServerSession) {
  if (!session.ownerKey) return;
  saveOwnerPreferences(session.ownerKey, session.state);
  syncSecurityMeta(session);
}

function sanitizePresenceConfig(raw: unknown): PresenceConfig {
  const pr = (raw && typeof raw === 'object' ? raw : {}) as Partial<PresenceConfig>;
  const rawActs = Array.isArray(pr.activities) ? pr.activities : [];
  const defaultTypes: ActivityType[] = [0, 2, 3, 1, 5];
  const hydratedActivities = defaultTypes.map((t) => {
    const match = rawActs.find((a) => a && Number(a.activityType) === t);
    return match ? createDefaultActivityItem(t, match) : createDefaultActivityItem(t);
  });
  const allowedStatus: DiscordOnlineStatus[] = ['online', 'idle', 'dnd', 'invisible'];
  const onlineStatus: DiscordOnlineStatus = allowedStatus.includes(pr.onlineStatus as DiscordOnlineStatus)
    ? (pr.onlineStatus as DiscordOnlineStatus)
    : 'online';
  return {
    active: Boolean(pr.active),
    onlineStatus,
    applyToAllAccounts: Boolean(pr.applyToAllAccounts),
    scheduleMode: pr.scheduleMode === 'scheduled' ? 'scheduled' : 'simultaneous',
    timezone:
      typeof pr.timezone === 'string' && pr.timezone.trim()
        ? pr.timezone.trim().slice(0, 64)
        : 'Asia/Riyadh',
    keepAlive247: typeof pr.keepAlive247 === 'boolean' ? pr.keepAlive247 : true,
    customStatusText: typeof pr.customStatusText === 'string' ? pr.customStatusText.slice(0, 128) : '',
    customStatusEmoji: typeof pr.customStatusEmoji === 'string' ? pr.customStatusEmoji.slice(0, 16) : '',
    activities: hydratedActivities,
    startedAt: typeof pr.startedAt === 'string' ? pr.startedAt : null,
    lastBroadcastAt: typeof pr.lastBroadcastAt === 'string' ? pr.lastBroadcastAt : null,
    lastBroadcastSummary: typeof pr.lastBroadcastSummary === 'string' ? pr.lastBroadcastSummary : null,
  };
}

function sanitizeAccountPresencesMap(raw: unknown): Record<string, PresenceConfig> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, PresenceConfig> = {};
  for (const [accId, val] of Object.entries(raw as Record<string, unknown>).slice(0, 25)) {
    if (!validateSnowflake(accId) || !val || typeof val !== 'object') continue;
    result[accId] = sanitizePresenceConfig(val);
  }
  return result;
}

function getEffectiveAccountPresence(session: ServerSession, accountId?: string | null): PresenceConfig {
  return resolveAccountEffectivePresence(session.state.accountPresences, session.state.presence, accountId);
}

function hydrateSessionPreferencesFromDisk(session: ServerSession, ownerKey: string) {
  const prefs = loadOwnerPreferences(ownerKey);
  if (prefs.selectedAccountId && validateSnowflake(prefs.selectedAccountId)) {
    session.state.selectedAccountId = prefs.selectedAccountId;
  }
  if (prefs.primaryAccountId && validateSnowflake(prefs.primaryAccountId)) {
    session.state.primaryAccountId = prefs.primaryAccountId;
  } else if (session.state.selectedAccountId) {
    session.state.primaryAccountId = session.state.selectedAccountId;
  }
  if (typeof prefs.badgeHoursTotal === 'number' && Number.isFinite(prefs.badgeHoursTotal) && prefs.badgeHoursTotal >= 0) {
    session.state.voiceSession.badgeHoursTotal = Math.max(
      session.state.voiceSession.badgeHoursTotal,
      prefs.badgeHoursTotal
    );
  }
  if (prefs.voiceConfig) {
    session.state.voiceConfig = {
      ...session.state.voiceConfig,
      ...prefs.voiceConfig,
      watchStreamAccountIds: Array.isArray(prefs.voiceConfig.watchStreamAccountIds)
        ? prefs.voiceConfig.watchStreamAccountIds
        : [],
    };
  }
  if (prefs.voiceConnectedActive && validateSnowflake(session.state.voiceConfig.guildId) && validateSnowflake(session.state.voiceConfig.channelId)) {
    session.state.voiceSession.connected = true;
  }
  if (prefs.accountVoiceConfigs) {
    session.state.accountVoiceConfigs = sanitizeAccountVoiceConfigsMap(prefs.accountVoiceConfigs);
  }
  if (prefs.accountPresences && typeof prefs.accountPresences === 'object') {
    session.state.accountPresences = sanitizeAccountPresencesMap(prefs.accountPresences);
  } else {
    session.state.accountPresences = {};
  }
  if (prefs.presence) {
    session.state.presence = sanitizePresenceConfig(prefs.presence);
  }
  const activeSelId = session.state.selectedAccountId ?? session.state.primaryAccountId;
  if (
    activeSelId &&
    !session.state.presence.applyToAllAccounts &&
    session.state.accountPresences?.[activeSelId]
  ) {
    session.state.presence = sanitizePresenceConfig(session.state.accountPresences[activeSelId]);
  } else if (
    activeSelId &&
    prefs.presence &&
    !session.state.accountPresences?.[activeSelId]
  ) {
    session.state.accountPresences[activeSelId] = sanitizePresenceConfig(session.state.presence);
  }
  if (prefs.statusRotator && typeof prefs.statusRotator === 'object') {
    const rawRot = prefs.statusRotator;
    session.state.statusRotator = {
      enabled: Boolean(rawRot.enabled),
      intervalSeconds: Math.max(20, Math.min(3600, Math.round(Number(rawRot.intervalSeconds) || 60))),
      currentIndex: Math.max(0, Math.round(Number(rawRot.currentIndex) || 0)),
      lastRotatedAt: typeof rawRot.lastRotatedAt === 'string' ? rawRot.lastRotatedAt : null,
      items: Array.isArray(rawRot.items)
        ? rawRot.items.slice(0, 8).map((item, idx) => ({
            id: typeof item?.id === 'string' && item.id ? item.id : `rot-${idx + 1}`,
            emoji: typeof item?.emoji === 'string' ? item.emoji.slice(0, 16) : '',
            text: typeof item?.text === 'string' ? item.text.slice(0, 128) : '',
          }))
        : session.state.statusRotator?.items ?? [],
    };
  }
  if (prefs.alertConfig && typeof prefs.alertConfig === 'object') {
    const rawAlert = prefs.alertConfig;
    session.state.alertConfig = {
      webhookUrl: typeof rawAlert.webhookUrl === 'string' ? rawAlert.webhookUrl.trim().slice(0, 300) : '',
      notifyOnQuestComplete: rawAlert.notifyOnQuestComplete !== false,
      notifyOnNewQuest: Boolean(rawAlert.notifyOnNewQuest),
      notifyOnVoiceDrop: rawAlert.notifyOnVoiceDrop !== false,
      notifyOnReconnect: Boolean(rawAlert.notifyOnReconnect),
    };
  }
  if (Array.isArray(prefs.scheduledMessages)) {
    session.state.scheduledMessages = prefs.scheduledMessages
      .slice(0, 5)
      .filter((t) => t && validateSnowflake(t.guildId) && validateSnowflake(t.channelId))
      .map((t, idx) => ({
        id: typeof t.id === 'string' && t.id ? t.id : `sched-${idx + 1}`,
        accountId: typeof t.accountId === 'string' ? t.accountId : '',
        guildId: t.guildId,
        guildName: typeof t.guildName === 'string' ? t.guildName.slice(0, 100) : 'سيرفر',
        channelId: t.channelId,
        channelName: typeof t.channelName === 'string' ? t.channelName.slice(0, 100) : 'روم نصي',
        content: typeof t.content === 'string' ? t.content.slice(0, 1500) : '',
        intervalMinutes: Math.max(5, Math.min(1440, Math.round(Number(t.intervalMinutes) || 60))),
        enabled: Boolean(t.enabled),
        lastSentAt: typeof t.lastSentAt === 'string' ? t.lastSentAt : null,
        sentCount: Math.max(0, Math.round(Number(t.sentCount) || 0)),
        lastError: typeof t.lastError === 'string' ? t.lastError : null,
      }));
  }
  if (typeof prefs.safeQuestMode === 'boolean') {
    session.state.safeQuestMode = prefs.safeQuestMode;
  }
  if (typeof prefs.autoSolveNewQuests === 'boolean') {
    session.state.autoSolveNewQuests = prefs.autoSolveNewQuests;
  }
  if (typeof prefs.includeDesktopPlayInAutoSolve === 'boolean') {
    session.state.includeDesktopPlayInAutoSolve = prefs.includeDesktopPlayInAutoSolve;
  }
  syncSecurityMeta(session);
}

function addLog(
  session: ServerSession,
  source: AutomationLogEntry['source'],
  message: string,
  level: AutomationLogEntry['level'] = 'info'
) {
  const entry: AutomationLogEntry = {
    id: crypto.randomUUID(),
    timestamp: new Date().toISOString(),
    source,
    message: redactSensitiveText(message),
    level,
  };
  session.state.logs = [entry, ...session.state.logs].slice(0, 60);
}

function syncAccountsArray(session: ServerSession) {
  const accountIds = Array.from(session.accounts.keys());
  session.state.primaryAccountId = getNextPrimaryAccountId(
    session.state.primaryAccountId,
    accountIds
  );
  const now = Date.now();
  session.state.accounts = Array.from(session.accounts.values()).map((a) => {
    a.summary.role = resolveAccountRole(a.id, session.state.primaryAccountId, accountIds);
    a.summary.safePacingActive = Boolean(
      a.rateLimitedUntilMs > now || session.state.safeQuestMode
    );
    a.summary.voicePingMs = a.voice.voicePingMs;
    a.summary.voiceLastCloseCode = a.voice.voiceLastCloseCode;
    a.summary.voiceLastError = a.voice.voiceLastError;
    a.summary.gatewayLastCloseCode = a.gw.lastCloseCode;
    return a.summary;
  });
  if (
    session.state.selectedAccountId &&
    !session.accounts.has(session.state.selectedAccountId)
  ) {
    session.state.selectedAccountId =
      session.state.primaryAccountId ?? session.state.accounts[0]?.id ?? null;
  } else if (!session.state.selectedAccountId && session.state.accounts[0]) {
    session.state.selectedAccountId =
      session.state.primaryAccountId ?? session.state.accounts[0].id;
  }
  syncSecurityMeta(session);
}

function getSelectedAccount(session: ServerSession): AccountRuntime | null {
  if (session.state.selectedAccountId) {
    const found = session.accounts.get(session.state.selectedAccountId);
    if (found) return found;
  }
  if (session.state.primaryAccountId) {
    const primary = session.accounts.get(session.state.primaryAccountId);
    if (primary) return primary;
  }
  const first = session.accounts.values().next().value as AccountRuntime | undefined;
  return first ?? null;
}

function getPrimaryAccount(session: ServerSession): AccountRuntime | null {
  if (session.state.primaryAccountId) {
    const found = session.accounts.get(session.state.primaryAccountId);
    if (found) return found;
  }
  return getSelectedAccount(session);
}

function createSession(ownerKey: string | null = null): ServerSession {
  const normalizedOwner = normalizeOwnerKey(ownerKey);
  const id = crypto.randomBytes(24).toString('hex');
  const initialState = createInitialEngineState();

  const session: ServerSession = {
    id,
    ownerKey: normalizedOwner,
    createdAt: Date.now(),
    lastSeenAt: Date.now(),
    lastPublicOrigin: null,
    state: initialState,
    accounts: new Map(),
    botToken: null,
    botUserId: null,
    botGw: createGatewayHandle(),
    botVoice: createVoiceGatewayHandle(),
    vaultRestored: false,
    vaultRestorePromise: null,
  };

  if (normalizedOwner) {
    hydrateSessionPreferencesFromDisk(session, normalizedOwner);
    ownerSessions.set(normalizedOwner, session);
  }
  sessions.set(id, session);
  return session;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

function setSessionCookie(req: Request, res: Response, sessionId: string) {
  const isHttps =
    req.secure ||
    String(req.headers['x-forwarded-proto'] || '')
      .toLowerCase()
      .includes('https');

  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=604800',
  ];
  if (isHttps) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  res.setHeader('Set-Cookie', parts.join('; '));
}

function closeGatewayHandle(handle: GatewayHandle, resetResume = false) {
  handle.intentionalClose = true;
  handle.awaitingHeartbeatAck = false;
  if (handle.heartbeatTimer) {
    clearInterval(handle.heartbeatTimer);
    handle.heartbeatTimer = null;
  }
  if (handle.reconnectTimer) {
    clearTimeout(handle.reconnectTimer);
    handle.reconnectTimer = null;
  }
  if (handle.connectTimeoutTimer) {
    clearTimeout(handle.connectTimeoutTimer);
    handle.connectTimeoutTimer = null;
  }
  if (handle.ws) {
    const oldWs = handle.ws;
    handle.ws = null;
    try {
      oldWs.removeAllListeners();
      oldWs.on('error', () => {
        // Prevent unhandled socket error when terminating CONNECTING WebSocket
      });
      if (oldWs.readyState === WebSocket.OPEN) {
        oldWs.close(1000, 'Reset');
      } else {
        oldWs.terminate();
      }
    } catch {
      // Ignore already closed socket
    }
  }
  if (resetResume) {
    handle.seq = null;
    handle.sessionId = null;
    handle.resumeGatewayUrl = null;
    handle.connectedSince = null;
  }
}

function isSafeDiscordWebhookUrl(rawUrl: string | undefined | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  try {
    const parsed = new URL(rawUrl.trim());
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'discord.com' || parsed.hostname === 'discordapp.com' || parsed.hostname === 'canary.discord.com' || parsed.hostname === 'ptb.discord.com') &&
      /^\/api\/(?:v\d+\/)?webhooks\/[0-9]{15,24}\/[A-Za-z0-9_-]{20,}$/.test(parsed.pathname)
    ) {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }
  return null;
}

async function dispatchWebhookAlert(
  session: ServerSession,
  eventType: 'questComplete' | 'newQuest' | 'voiceDrop' | 'reconnect' | 'test',
  title: string,
  description: string,
  color = 0x10b981
): Promise<boolean> {
  const cfg = session.state.alertConfig;
  const safeWebhook = isSafeDiscordWebhookUrl(cfg?.webhookUrl);
  if (!safeWebhook) return false;
  if (eventType === 'questComplete' && cfg?.notifyOnQuestComplete === false) return false;
  if (eventType === 'newQuest' && !cfg?.notifyOnNewQuest) return false;
  if (eventType === 'voiceDrop' && cfg?.notifyOnVoiceDrop === false) return false;
  if (eventType === 'reconnect' && !cfg?.notifyOnReconnect) return false;

  try {
    const res = await fetch(safeWebhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: 'Damnit 24/7 Sentinel',
        embeds: [
          {
            title,
            description: redactSensitiveText(description).slice(0, 1500),
            color,
            timestamp: new Date().toISOString(),
            footer: { text: 'Damnit Cloud Automation' },
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function closeVoiceWebSocket(voice: VoiceGatewayHandle, clearExpected = false) {
  voice.voiceWsConnected = false;
  voice.awaitingVoiceAck = false;
  voice.voiceSsrc = null;
  voice.voiceSeq = null;
  voice.lastStreamSignature = '';
  if (voice.heartbeatTimer) {
    clearInterval(voice.heartbeatTimer);
    voice.heartbeatTimer = null;
  }
  if (voice.connectTimeoutTimer) {
    clearTimeout(voice.connectTimeoutTimer);
    voice.connectTimeoutTimer = null;
  }
  if (voice.rejoinTimer) {
    clearTimeout(voice.rejoinTimer);
    voice.rejoinTimer = null;
  }
  if (voice.ws) {
    const oldWs = voice.ws;
    voice.ws = null;
    try {
      oldWs.removeAllListeners();
      oldWs.on('error', () => {
        // Ignore termination socket errors
      });
      if (oldWs.readyState === WebSocket.OPEN) {
        oldWs.close(1000, 'Voice reset');
      } else {
        oldWs.terminate();
      }
    } catch {
      // Ignore already closed socket
    }
  }
  if (clearExpected) {
    voice.expectedGuildId = null;
    voice.expectedChannelId = null;
    voice.actualChannelId = null;
    voice.lastJoinSignature = '';
    voice.endpoint = null;
    voice.token = null;
    voice.voiceLastCloseCode = null;
    voice.voiceLastError = null;
    voice.voiceConsecutiveFailures = 0;
    voice.voiceWsDisconnectedAt = 0;
  }
}

function connectVoiceWebSocket(
  session: ServerSession,
  voice: VoiceGatewayHandle,
  mainGw: GatewayHandle,
  userId: string,
  guildId: string,
  sessionId: string,
  endpoint: string,
  token: string,
  onStateChanged?: () => void
) {
  if (!endpoint || !token || !sessionId || !guildId || !userId) return;
  const cleanEndpoint = endpoint.replace(/^wss?:\/\//i, '').replace(/:\d+$/, '').trim();
  if (!cleanEndpoint || !/^[a-zA-Z0-9.-]+\.(discord\.media|discord\.gg)$/.test(cleanEndpoint)) {
    return;
  }

  closeVoiceWebSocket(voice, false);
  voice.endpoint = cleanEndpoint;
  voice.token = token;
  voice.sessionId = sessionId;
  voice.guildId = guildId;

  // Voice Gateway v8 + max_dave_protocol_version prevents Discord close code 4017 (E2EE/DAVE required) drops
  const wsUrl = `wss://${cleanEndpoint}/?v=8`;
  const ws = new WebSocket(wsUrl);
  voice.ws = ws;

  voice.connectTimeoutTimer = setTimeout(() => {
    if (voice.ws === ws && !voice.voiceWsConnected) {
      try {
        ws.terminate();
      } catch {
        // Ignore
      }
    }
  }, 15_000);

  ws.on('open', () => {
    if (voice.ws !== ws) return;
    ws.send(
      JSON.stringify({
        op: 0,
        d: {
          server_id: guildId,
          user_id: userId,
          session_id: sessionId,
          token,
          max_dave_protocol_version: 1,
        },
      })
    );
  });

  ws.on('message', (raw) => {
    try {
      const payload = JSON.parse(raw.toString()) as {
        op: number;
        seq?: number;
        d?: Record<string, unknown> | number | null;
      };

      if (typeof payload.seq === 'number' && Number.isFinite(payload.seq)) {
        voice.voiceSeq = payload.seq;
      } else if (
        payload.d &&
        typeof payload.d === 'object' &&
        typeof (payload.d as Record<string, unknown>).seq === 'number'
      ) {
        voice.voiceSeq = (payload.d as Record<string, unknown>).seq as number;
      }

      // OP 6: Voice Heartbeat ACK -> supports both Voice v8 ({ t }) and v4 (number)
      if (payload.op === 6) {
        voice.awaitingVoiceAck = false;
        if (voice.lastVoiceHeartbeatSentAt > 0) {
          voice.voicePingMs = Math.max(1, Date.now() - voice.lastVoiceHeartbeatSentAt);
        }
        onStateChanged?.();
        return;
      }

      if (payload.op === 9) {
        voice.voiceWsConnected = true;
        voice.voiceConsecutiveFailures = 0;
        voice.voiceWsDisconnectedAt = 0;
        voice.voiceLastError = null;
        onStateChanged?.();
        return;
      }

      if (payload.op === 8 && payload.d && typeof payload.d === 'object') {
        const dObj = payload.d as Record<string, unknown>;
        const rawInterval = Number(dObj.heartbeat_interval) || 13750;
        const intervalMs = Math.max(5000, Math.min(35000, Math.floor(rawInterval * 0.72)));
        voice.awaitingVoiceAck = false;
        voice.lastSpeakKeepAliveAt = Date.now();
        if (voice.heartbeatTimer) clearInterval(voice.heartbeatTimer);

        const sendVoiceHeartbeat = () => {
          if (voice.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
          if (voice.awaitingVoiceAck) {
            try {
              ws.terminate();
            } catch {
              // Ignore terminate error
            }
            return;
          }
          voice.awaitingVoiceAck = true;
          voice.lastVoiceHeartbeatSentAt = Date.now();
          ws.send(
            JSON.stringify({
              op: 3,
              d: {
                t: voice.lastVoiceHeartbeatSentAt,
                seq_ack: voice.voiceSeq ?? -1,
              },
            })
          );

          if (
            voice.voiceWsConnected &&
            voice.voiceSsrc !== null &&
            Date.now() - voice.lastSpeakKeepAliveAt >= 180_000
          ) {
            voice.lastSpeakKeepAliveAt = Date.now();
            ws.send(
              JSON.stringify({
                op: 5,
                d: { speaking: 0, delay: 0, ssrc: voice.voiceSsrc },
              })
            );
          }
        };

        voice.heartbeatTimer = setInterval(sendVoiceHeartbeat, intervalMs);
        sendVoiceHeartbeat();
        return;
      }

      if (payload.op === 2 && payload.d && typeof payload.d === 'object') {
        if (voice.connectTimeoutTimer) {
          clearTimeout(voice.connectTimeoutTimer);
          voice.connectTimeoutTimer = null;
        }
        voice.voiceWsConnected = true;
        voice.voiceConsecutiveFailures = 0;
        voice.voiceWsDisconnectedAt = 0;
        voice.voiceLastCloseCode = null;
        voice.voiceLastError = null;
        const ssrc = Number((payload.d as Record<string, unknown>).ssrc);
        if (Number.isFinite(ssrc) && ws.readyState === WebSocket.OPEN) {
          voice.voiceSsrc = ssrc;
          voice.lastSpeakKeepAliveAt = Date.now();
          ws.send(
            JSON.stringify({
              op: 5,
              d: { speaking: 0, delay: 0, ssrc },
            })
          );
        }
        onStateChanged?.();
      }
    } catch {
      // Ignore malformed voice frame
    }
  });

  ws.on('close', (code) => {
    if (voice.heartbeatTimer) {
      clearInterval(voice.heartbeatTimer);
      voice.heartbeatTimer = null;
    }
    if (voice.connectTimeoutTimer) {
      clearTimeout(voice.connectTimeoutTimer);
      voice.connectTimeoutTimer = null;
    }
    voice.voiceWsConnected = false;
    voice.voiceLastCloseCode = code;
    if (!voice.voiceWsDisconnectedAt) {
      voice.voiceWsDisconnectedAt = Date.now();
    }
    if (voice.ws === ws && code !== 1000) {
      voice.voiceConsecutiveFailures += 1;
      if (code === 4017) {
        voice.voiceLastError = 'يتطلب ديسكورد تجديد جلسة الصوت (4017 E2EE) — جاري إعادة التثبيت التلقائي.';
      } else if (code === 4014) {
        voice.voiceLastError = 'تم فصل أو سحب الحساب من الروم الصوتي (4014) — جاري إرجاعه تلقائياً.';
      } else if (code === 4006 || code === 4009) {
        voice.voiceLastError = `انتهت جلسة الصوت (${code}) — جاري طلب جلسة صوتية جديدة.`;
      } else {
        voice.voiceLastError = `انقطاع مؤقت بخادم الصوت (رمز ${code}) — جاري إعادة الوصل.`;
      }
    }
    onStateChanged?.();

    if (
      voice.ws === ws &&
      voice.expectedGuildId &&
      voice.expectedChannelId &&
      mainGw.ws &&
      mainGw.ws.readyState === WebSocket.OPEN
    ) {
      if (voice.rejoinTimer) clearTimeout(voice.rejoinTimer);
      const needsFreshVoiceSession = code === 4006 || code === 4009 || code === 4015 || code === 4017 || voice.voiceConsecutiveFailures >= 2;
      const delayMs = Math.min(12_000, 2200 + voice.voiceConsecutiveFailures * 800);
      voice.rejoinTimer = setTimeout(() => {
        voice.rejoinTimer = null;
        if (!voice.expectedGuildId || !voice.expectedChannelId) return;
        if (needsFreshVoiceSession && mainGw.ws && mainGw.ws.readyState === WebSocket.OPEN) {
          // Force fresh VOICE_SERVER_UPDATE by briefly sending channel_id: null then rejoining
          voice.voiceRejoinCycleAt = Date.now();
          sendGatewayPayload(mainGw, 4, {
            guild_id: voice.expectedGuildId,
            channel_id: null,
            self_mute: true,
            self_deaf: true,
          });
          setTimeout(() => {
            if (voice.expectedGuildId && voice.expectedChannelId) {
              voice.lastJoinSignature = '';
              syncVoiceAndStreamGateway(session);
            }
          }, 700);
        } else {
          voice.lastJoinSignature = '';
          syncVoiceAndStreamGateway(session);
        }
      }, delayMs);
    }
  });

  ws.on('error', () => {
    voice.voiceWsConnected = false;
  });
}

function handleGatewayVoiceStateUpdate(
  session: ServerSession,
  voice: VoiceGatewayHandle,
  mainGw: GatewayHandle,
  userId: string,
  label: string,
  rawData: Record<string, unknown>,
  accountSummary?: ManagedAccountSummary
) {
  const eventUserId = typeof rawData.user_id === 'string' ? rawData.user_id : '';
  if (eventUserId !== userId) return;

  const nextChannelId = typeof rawData.channel_id === 'string' ? rawData.channel_id : null;
  const nextSessionId = typeof rawData.session_id === 'string' ? rawData.session_id : null;
  voice.actualChannelId = nextChannelId;
  if (nextSessionId) {
    voice.sessionId = nextSessionId;
  }

  if (
    voice.expectedGuildId &&
    voice.expectedChannelId &&
    nextChannelId !== voice.expectedChannelId
  ) {
    voice.voiceWsConnected = false;
    voice.reconnectCount += 1;
    if (accountSummary) {
      accountSummary.voiceWsConnected = false;
      accountSummary.voiceReconnectCount = voice.reconnectCount;
    }
    session.state.voiceSession.reconnectCount += 1;

    const now = Date.now();
    if (now - voice.lastAlertAt > 45_000) {
      voice.lastAlertAt = now;
      addLog(
        session,
        'voice',
        `تم رصد خروج أو نقل (${label}) من الروم الصوتي — يتم إعادة التثبيت التلقائي AFK الآن...`,
        'warning'
      );
      void dispatchWebhookAlert(
        session,
        'voiceDrop',
        'إعادة تثبيت الروم الصوتي AFK تلقائياً',
        `خرج (${label}) من الروم الصوتي وجاري إرجاعه فوراً للحفاظ على التواجد 24/7.`,
        0xf59e0b
      );
    }

    if (voice.rejoinTimer) clearTimeout(voice.rejoinTimer);
    voice.rejoinTimer = setTimeout(() => {
      voice.rejoinTimer = null;
      if (voice.expectedGuildId && voice.expectedChannelId && mainGw.ws?.readyState === WebSocket.OPEN) {
        voice.lastJoinSignature = '';
        syncVoiceAndStreamGateway(session);
      }
    }, 1500);
  } else if (nextChannelId && nextChannelId === voice.expectedChannelId && accountSummary) {
    accountSummary.voiceConnected = true;
    accountSummary.voiceWsConnected = voice.voiceWsConnected;
  }
  syncAccountsArray(session);
}

function handleGatewayVoiceServerUpdate(
  session: ServerSession,
  voice: VoiceGatewayHandle,
  mainGw: GatewayHandle,
  userId: string,
  rawData: Record<string, unknown>,
  accountSummary?: ManagedAccountSummary
) {
  const token = typeof rawData.token === 'string' ? rawData.token : '';
  const guildId = typeof rawData.guild_id === 'string' ? rawData.guild_id : '';
  const endpoint = typeof rawData.endpoint === 'string' ? rawData.endpoint : '';
  if (!token || !guildId || !endpoint) return;
  if (!voice.expectedChannelId || voice.expectedGuildId !== guildId) return;
  if (!voice.sessionId) return;

  connectVoiceWebSocket(
    session,
    voice,
    mainGw,
    userId,
    guildId,
    voice.sessionId,
    endpoint,
    token,
    () => {
      if (accountSummary) {
        accountSummary.voiceWsConnected = voice.voiceWsConnected;
        syncAccountsArray(session);
      }
    }
  );
}

function sendGatewayPayload(handle: GatewayHandle, op: number, d: unknown): boolean {
  if (!handle.ws || handle.ws.readyState !== WebSocket.OPEN) return false;
  handle.ws.send(JSON.stringify({ op, d }));
  return true;
}

function computePresenceSignature(
  session: ServerSession,
  account: AccountRuntime,
  nowMs: number = Date.now()
): string {
  const effective = getEffectiveAccountPresence(session, account.id);
  const hasEnabled =
    effective.activities.some(
      (a) => a.enabled && a.name.trim().length > 0
    ) ||
    Boolean(effective.customStatusText?.trim()) ||
    Boolean(effective.customStatusEmoji?.trim());
  const targetAccountId = session.state.primaryAccountId ?? session.state.selectedAccountId;
  const hasOwnAccountPresence = Boolean(session.state.accountPresences?.[account.id]);
  const shouldUse =
    effective.active &&
    hasEnabled &&
    (session.state.presence.applyToAllAccounts ||
      hasOwnAccountPresence ||
      account.id === targetAccountId);
  if (!shouldUse) {
    return `idle:${effective.onlineStatus}`;
  }
  const activeItems = resolveActiveScheduledActivities(effective, nowMs);
  const sig = activeItems
    .map(
      (a) =>
        `${a.activityType}:${a.name}:${a.details}:${a.stateText}:${a.imageUrl}:${a.button1Url}:${a.button2Url}:${a.episodeNumber}:${a.timerMode}:${getEffectiveDurationSeconds(a) ?? ''}:${a.startedAt ?? ''}:${a.startTime}-${a.endTime}`
    )
    .join('|');
  const customSig = `${effective.customStatusEmoji || ''}:${effective.customStatusText || ''}`;
  return `custom:${effective.onlineStatus}:${effective.scheduleMode}:${customSig}:${sig}`;
}

function syncAccountPresence(session: ServerSession, account: AccountRuntime) {
  if (account.summary.gatewayStatus !== 'ready') return;

  const nowMs = Date.now();
  const effective = getEffectiveAccountPresence(session, account.id);
  account.lastPresenceSignature = computePresenceSignature(session, account, nowMs);
  account.gw.lastPresenceKeepAliveAt = nowMs;

  const hasEnabledActivities =
    effective.activities.some(
      (a) => a.enabled && a.name.trim().length > 0
    ) ||
    Boolean(effective.customStatusText?.trim()) ||
    Boolean(effective.customStatusEmoji?.trim());

  const targetAccountId = session.state.primaryAccountId ?? session.state.selectedAccountId;
  const hasOwnAccountPresence = Boolean(session.state.accountPresences?.[account.id]);
  const shouldUseCustomPresence =
    effective.active &&
    hasEnabledActivities &&
    (session.state.presence.applyToAllAccounts ||
      hasOwnAccountPresence ||
      account.id === targetAccountId);

  const status = effective.onlineStatus || 'online';
  const sinceVal = status === 'idle' ? nowMs : 0;
  const isSelectedView = account.id === (session.state.selectedAccountId ?? session.state.primaryAccountId);

  const questPlayingActivity = pickRunningQuestActivityForPresence(
    account.summary.quests,
    nowMs
  );

  if (shouldUseCustomPresence) {
    const activitiesPayload = buildGatewayActivitiesPayload(
      effective,
      (appId, imageUrl) => externalAssetCache.get(`${appId}::${imageUrl}`) ?? null,
      nowMs
    );
    if (
      questPlayingActivity &&
      activitiesPayload.length < 5 &&
      !activitiesPayload.some(
        (a) =>
          (questPlayingActivity.application_id &&
            a.application_id === questPlayingActivity.application_id) ||
          a.type === 0
      )
    ) {
      activitiesPayload.push(questPlayingActivity);
    }
    const sent = sendGatewayPayload(account.gw, 3, {
      since: sinceVal,
      status,
      afk: status === 'idle',
      activities: activitiesPayload,
    });
    if (sent) {
      const broadcastAt = new Date(nowMs).toISOString();
      const parts: string[] = [];
      if (effective.customStatusText?.trim() || effective.customStatusEmoji?.trim()) {
        parts.push('حالة نصية');
      }
      const richCount = activitiesPayload.filter((a) => a.type !== 4).length;
      if (richCount > 0) parts.push(`${richCount} نشاط`);
      const summaryText = parts.length > 0 ? `${parts.join(' + ')} · ${status}` : status;
      if (session.state.accountPresences?.[account.id]) {
        session.state.accountPresences[account.id].lastBroadcastAt = broadcastAt;
        session.state.accountPresences[account.id].lastBroadcastSummary = summaryText;
      }
      if (isSelectedView || session.state.presence.applyToAllAccounts) {
        session.state.presence.lastBroadcastAt = broadcastAt;
        session.state.presence.lastBroadcastSummary = summaryText;
      }
    }
    return;
  }

  const fallbackActivities = questPlayingActivity ? [questPlayingActivity] : [];
  const sentIdle = sendGatewayPayload(account.gw, 3, {
    since: sinceVal,
    status,
    afk: status === 'idle',
    activities: fallbackActivities,
  });
  if (sentIdle && (isSelectedView || session.state.presence.applyToAllAccounts)) {
    session.state.presence.lastBroadcastAt = new Date(nowMs).toISOString();
    session.state.presence.lastBroadcastSummary = `حالة الاتصال: ${status}`;
  }
}

function syncAllAccountsPresence(session: ServerSession) {
  for (const account of session.accounts.values()) {
    syncAccountPresence(session, account);
  }
}

function syncVoiceAndStreamGateway(session: ServerSession) {
  const {
    guildId,
    channelId,
    selfMute,
    selfDeaf,
    goLiveEnabled,
    watcherEnabled,
    watchStreamAccountIds,
  } = session.state.voiceConfig;
  const globalConnected = session.state.voiceSession.connected;
  const globalChannel =
    globalConnected && validateSnowflake(guildId) && validateSnowflake(channelId) ? channelId : null;
  const broadcaster = getSelectedAccount(session);

  // 1) Handle independent per-account simultaneous voice channels first
  const independentAccountIds = new Set<string>();
  for (const account of session.accounts.values()) {
    const cfg = session.state.accountVoiceConfigs[account.id];
    if (cfg && cfg.enabled && validateSnowflake(cfg.guildId) && validateSnowflake(cfg.channelId)) {
      independentAccountIds.add(account.id);
      account.voice.expectedGuildId = cfg.guildId;
      account.voice.expectedChannelId = cfg.channelId;

      if (account.summary.gatewayStatus === 'ready') {
        const sig = `${cfg.guildId}:${cfg.channelId}:${cfg.selfMute}:${cfg.selfDeaf}`;
        const needsJoin =
          account.voice.lastJoinSignature !== sig ||
          account.voice.actualChannelId !== cfg.channelId ||
          !account.voice.voiceWsConnected;

        if (needsJoin) {
          account.voice.lastJoinSignature = sig;
          account.voice.lastVerifyAt = Date.now();
          sendGatewayPayload(account.gw, 4, {
            guild_id: cfg.guildId,
            channel_id: cfg.channelId,
            self_mute: cfg.selfMute,
            self_deaf: cfg.selfDeaf,
          });
        }
        account.summary.voiceConnected = true;
        account.summary.voiceWsConnected = account.voice.voiceWsConnected;
        account.summary.voiceReconnectCount = account.voice.reconnectCount;
        account.summary.voiceGuildId = cfg.guildId;
        account.summary.voiceGuildName = cfg.guildName;
        account.summary.voiceChannelId = cfg.channelId;
        account.summary.voiceChannelName = cfg.channelName;
        account.summary.voiceSelfMute = cfg.selfMute;
        account.summary.voiceSelfDeaf = cfg.selfDeaf;
        account.summary.voiceGoLiveEnabled = cfg.goLiveEnabled;
        if (cfg.goLiveEnabled) {
          account.summary.isStreaming = true;
          const streamSig = `guild:${cfg.guildId}:${cfg.channelId}:${account.id}`;
          if (needsJoin || account.voice.lastStreamSignature !== streamSig) {
            account.voice.lastStreamSignature = streamSig;
            sendGatewayPayload(account.gw, 18, {
              type: 'guild',
              guild_id: cfg.guildId,
              channel_id: cfg.channelId,
              preferred_region: null,
            });
            sendGatewayPayload(account.gw, 22, {
              stream_key: streamSig,
              paused: false,
            });
          }
        } else {
          account.summary.isStreaming = false;
          if (account.voice.lastStreamSignature) {
            const oldStreamKey = account.voice.lastStreamSignature;
            account.voice.lastStreamSignature = '';
            sendGatewayPayload(account.gw, 19, {
              stream_key: oldStreamKey,
            });
          }
        }
      }
    }
  }

  // 2) Fallback global Voice Anchor broadcaster & watchers for accounts NOT in independent rooms
  if (validateSnowflake(guildId)) {
    if (broadcaster && !independentAccountIds.has(broadcaster.id)) {
      if (globalChannel) {
        broadcaster.voice.expectedGuildId = guildId;
        broadcaster.voice.expectedChannelId = globalChannel;

        let broadcasterJoinedNow = false;
        if (broadcaster.summary.gatewayStatus === 'ready') {
          const sig = `${guildId}:${globalChannel}:${selfMute}:${selfDeaf}`;
          const needsJoin =
            broadcaster.voice.lastJoinSignature !== sig ||
            broadcaster.voice.actualChannelId !== globalChannel ||
            !broadcaster.voice.voiceWsConnected;

          if (needsJoin) {
            broadcasterJoinedNow = true;
            broadcaster.voice.lastJoinSignature = sig;
            broadcaster.voice.lastVerifyAt = Date.now();
            sendGatewayPayload(broadcaster.gw, 4, {
              guild_id: guildId,
              channel_id: globalChannel,
              self_mute: selfMute,
              self_deaf: selfDeaf,
            });
          }
        }
        broadcaster.summary.voiceConnected = true;
        broadcaster.summary.voiceWsConnected = broadcaster.voice.voiceWsConnected;
        broadcaster.summary.voiceReconnectCount = broadcaster.voice.reconnectCount;
        broadcaster.summary.voiceGuildId = guildId;
        broadcaster.summary.voiceGuildName = session.state.voiceConfig.guildName;
        broadcaster.summary.voiceChannelId = globalChannel;
        broadcaster.summary.voiceChannelName = session.state.voiceConfig.channelName;
        broadcaster.summary.voiceSelfMute = selfMute;
        broadcaster.summary.voiceSelfDeaf = selfDeaf;
        broadcaster.summary.voiceGoLiveEnabled = goLiveEnabled;
        if (goLiveEnabled && broadcaster.summary.gatewayStatus === 'ready') {
          broadcaster.summary.isStreaming = true;
          const streamSig = `guild:${guildId}:${globalChannel}:${broadcaster.id}`;
          if (broadcasterJoinedNow || broadcaster.voice.lastStreamSignature !== streamSig) {
            broadcaster.voice.lastStreamSignature = streamSig;
            sendGatewayPayload(broadcaster.gw, 18, {
              type: 'guild',
              guild_id: guildId,
              channel_id: globalChannel,
              preferred_region: null,
            });
            sendGatewayPayload(broadcaster.gw, 22, {
              stream_key: streamSig,
              paused: false,
            });
          }
        } else {
          broadcaster.summary.isStreaming = false;
          if (broadcaster.voice.lastStreamSignature && broadcaster.summary.gatewayStatus === 'ready') {
            const oldStreamKey = broadcaster.voice.lastStreamSignature;
            broadcaster.voice.lastStreamSignature = '';
            sendGatewayPayload(broadcaster.gw, 19, {
              stream_key: oldStreamKey,
            });
          }
        }
      } else {
        const hadVoice =
          Boolean(broadcaster.voice.expectedChannelId) ||
          Boolean(broadcaster.voice.actualChannelId) ||
          broadcaster.summary.voiceConnected;
        closeVoiceWebSocket(broadcaster.voice, true);
        if (hadVoice && broadcaster.summary.gatewayStatus === 'ready') {
          sendGatewayPayload(broadcaster.gw, 4, {
            guild_id: guildId,
            channel_id: null,
            self_mute: selfMute,
            self_deaf: selfDeaf,
          });
        }
        broadcaster.summary.voiceConnected = false;
        broadcaster.summary.voiceWsConnected = false;
        broadcaster.summary.voiceGuildId = null;
        broadcaster.summary.voiceGuildName = null;
        broadcaster.summary.voiceChannelId = null;
        broadcaster.summary.voiceChannelName = null;
        broadcaster.summary.isStreaming = false;
        if (validateSnowflake(channelId) && broadcaster.summary.gatewayStatus === 'ready') {
          sendGatewayPayload(broadcaster.gw, 19, {
            stream_key: `guild:${guildId}:${channelId}:${broadcaster.id}`,
          });
        }
      }
    }

    for (const account of session.accounts.values()) {
      if (independentAccountIds.has(account.id)) continue;
      if (broadcaster && account.id === broadcaster.id) continue;

      const shouldWatch =
        Boolean(globalChannel) &&
        watcherEnabled &&
        watchStreamAccountIds.includes(account.id);

      if (shouldWatch && globalChannel) {
        account.voice.expectedGuildId = guildId;
        account.voice.expectedChannelId = globalChannel;
        if (account.summary.gatewayStatus === 'ready') {
          const sig = `${guildId}:${globalChannel}:true:true`;
          const needsJoin =
            account.voice.lastJoinSignature !== sig ||
            account.voice.actualChannelId !== globalChannel ||
            !account.voice.voiceWsConnected;
          if (needsJoin) {
            account.voice.lastJoinSignature = sig;
            account.voice.lastVerifyAt = Date.now();
            sendGatewayPayload(account.gw, 4, {
              guild_id: guildId,
              channel_id: globalChannel,
              self_mute: true,
              self_deaf: true,
            });
          }
          if (goLiveEnabled && broadcaster) {
            sendGatewayPayload(account.gw, 20, {
              stream_key: `guild:${guildId}:${globalChannel}:${broadcaster.id}`,
            });
          }
        }
      } else {
        const hadVoice =
          Boolean(account.voice.expectedChannelId) ||
          Boolean(account.voice.actualChannelId) ||
          account.summary.voiceConnected;
        closeVoiceWebSocket(account.voice, true);
        if (hadVoice && account.summary.gatewayStatus === 'ready') {
          sendGatewayPayload(account.gw, 4, {
            guild_id: guildId,
            channel_id: null,
            self_mute: true,
            self_deaf: true,
          });
        }
      }

      account.summary.voiceConnected = shouldWatch;
      account.summary.voiceWsConnected = shouldWatch ? account.voice.voiceWsConnected : false;
      account.summary.voiceReconnectCount = account.voice.reconnectCount;
      account.summary.voiceGuildId = shouldWatch ? guildId : null;
      account.summary.voiceGuildName = shouldWatch ? session.state.voiceConfig.guildName : null;
      account.summary.voiceChannelId = shouldWatch ? globalChannel : null;
      account.summary.voiceChannelName = shouldWatch ? session.state.voiceConfig.channelName : null;
      account.summary.isStreaming = false;
    }

    if (session.state.bot.gatewayStatus === 'ready') {
      const botTargetChannel = watcherEnabled ? globalChannel : null;
      if (botTargetChannel) {
        session.botVoice.expectedGuildId = guildId;
        session.botVoice.expectedChannelId = botTargetChannel;
        const botSig = `${guildId}:${botTargetChannel}:true:true`;
        const botNeedsJoin =
          session.botVoice.lastJoinSignature !== botSig ||
          session.botVoice.actualChannelId !== botTargetChannel ||
          !session.botVoice.voiceWsConnected;
        if (botNeedsJoin) {
          session.botVoice.lastJoinSignature = botSig;
          session.botVoice.lastVerifyAt = Date.now();
          sendGatewayPayload(session.botGw, 4, {
            guild_id: guildId,
            channel_id: botTargetChannel,
            self_mute: true,
            self_deaf: true,
          });
        }
      } else if (session.botVoice.expectedChannelId || session.botVoice.actualChannelId) {
        closeVoiceWebSocket(session.botVoice, true);
        sendGatewayPayload(session.botGw, 4, {
          guild_id: guildId,
          channel_id: null,
          self_mute: true,
          self_deaf: true,
        });
      }
    }
  } else {
    // Ensure non-independent accounts disconnect cleanly if global guildId is cleared
    for (const account of session.accounts.values()) {
      if (independentAccountIds.has(account.id)) continue;
      closeVoiceWebSocket(account.voice, true);
      account.summary.voiceConnected = false;
      account.summary.voiceWsConnected = false;
      account.summary.voiceGuildId = null;
      account.summary.voiceGuildName = null;
      account.summary.voiceChannelId = null;
      account.summary.voiceChannelName = null;
      account.summary.isStreaming = false;
    }
  }

  syncAccountsArray(session);
}

function extractGuildInfoFromGateway(rawGuild: Record<string, unknown>): DiscordGuildInfo | null {
  const id = typeof rawGuild.id === 'string' ? rawGuild.id : '';
  if (!validateSnowflake(id)) return null;
  const props = (rawGuild.properties ?? rawGuild) as Record<string, unknown>;
  const name =
    typeof props.name === 'string' && props.name.trim()
      ? props.name.trim()
      : typeof rawGuild.name === 'string' && rawGuild.name.trim()
        ? rawGuild.name.trim()
        : `سيرفر (${id.slice(-4)})`;

  const rawChannels = Array.isArray(rawGuild.channels) ? rawGuild.channels : [];
  const voiceChannels: Array<{ id: string; name: string }> = [];
  const textChannels: Array<{ id: string; name: string }> = [];
  for (const ch of rawChannels) {
    if (!ch || typeof ch !== 'object') continue;
    const c = ch as { id?: unknown; name?: unknown; type?: unknown };
    if (typeof c.id !== 'string' || !validateSnowflake(c.id)) continue;
    if (c.type === 2 || c.type === 13) {
      voiceChannels.push({
        id: c.id,
        name: typeof c.name === 'string' && c.name.trim() ? c.name : `روم (${c.id.slice(-4)})`,
      });
    } else if (c.type === 0 || c.type === 5) {
      textChannels.push({
        id: c.id,
        name: typeof c.name === 'string' && c.name.trim() ? c.name : `قناة (${c.id.slice(-4)})`,
      });
    }
  }

  if (voiceChannels.length === 0 && textChannels.length === 0) return null;
  return { id, name, voiceChannels, textChannels };
}

function mergeGuildsIntoList(existing: DiscordGuildInfo[], incoming: DiscordGuildInfo[]): DiscordGuildInfo[] {
  const map = new Map<string, DiscordGuildInfo>();
  for (const g of existing) map.set(g.id, g);
  for (const g of incoming) map.set(g.id, g);
  return Array.from(map.values());
}

function maybeInitVoiceConfigFromGuilds(session: ServerSession, guilds: DiscordGuildInfo[]) {
  if (guilds.length === 0 || validateSnowflake(session.state.voiceConfig.guildId)) return;
  session.state.voiceConfig.guildId = guilds[0].id;
  session.state.voiceConfig.guildName = guilds[0].name;
  if (guilds[0].voiceChannels[0]) {
    session.state.voiceConfig.channelId = guilds[0].voiceChannels[0].id;
    session.state.voiceConfig.channelName = guilds[0].voiceChannels[0].name;
  }
  persistSessionPreferences(session);
}

function triggerAccountRateLimit(
  session: ServerSession,
  account: AccountRuntime,
  retryAfterSeconds: number,
  contextLabel: string
) {
  const waitMs = Math.min(300_000, Math.max(15_000, Math.ceil((retryAfterSeconds + 2) * 1000)));
  const until = Date.now() + waitMs;
  account.rateLimitedUntilMs = Math.max(account.rateLimitedUntilMs, until);
  account.summary.rateLimitedUntil = new Date(account.rateLimitedUntilMs).toISOString();
  addLog(
    session,
    'quests',
    `حماية الحساب (${account.summary.username}): إيقاف مؤقت تلقائي لمدة ${Math.ceil(waitMs / 1000)} ثانية عند ${contextLabel} لتفادي أي تقييد.`,
    'warning'
  );
}

function toSafeGatewayWsUrl(rawUrl: string | null | undefined): string {
  if (!rawUrl || typeof rawUrl !== 'string') return DISCORD_GATEWAY_URL;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'wss:' && parsed.hostname.endsWith('.discord.gg')) {
      parsed.searchParams.set('v', '10');
      parsed.searchParams.set('encoding', 'json');
      return parsed.toString();
    }
  } catch {
    // Fallback to default URL
  }
  return DISCORD_GATEWAY_URL;
}

function sendHeartbeatFrame(handle: GatewayHandle, ws: WebSocket): boolean {
  if (ws.readyState !== WebSocket.OPEN) return false;
  if (handle.awaitingHeartbeatAck) {
    // Zombie TCP/TLS socket detected (missed previous ACK) -> terminate immediately so reconnect/RESUME triggers
    try {
      ws.terminate();
    } catch {
      // Ignore terminate error
    }
    return false;
  }
  handle.awaitingHeartbeatAck = true;
  handle.lastHeartbeatSentAt = Date.now();
  ws.send(JSON.stringify({ op: 1, d: handle.seq }));
  return true;
}

function connectAccountGateway(
  session: ServerSession,
  account: AccountRuntime,
  useResume = true
) {
  const shouldForceFreshIdentify = account.gw.consecutiveFailures >= 2;
  const effectiveResume = useResume && !shouldForceFreshIdentify;
  closeGatewayHandle(account.gw, !effectiveResume);
  account.gw.intentionalClose = false;
  account.gw.lastCloseCode = null;
  account.gw.connectingStartedAt = Date.now();
  account.summary.gatewayStatus = 'connecting';
  syncAccountsArray(session);

  const canResume = Boolean(effectiveResume && account.gw.sessionId && account.gw.seq !== null);
  const gatewayUrl = canResume ? toSafeGatewayWsUrl(account.gw.resumeGatewayUrl) : DISCORD_GATEWAY_URL;

  const ws = new WebSocket(gatewayUrl);
  account.gw.ws = ws;

  // Handshake timeout guard (15s) so hung TLS/WS connects never stick forever in 'connecting'
  account.gw.connectTimeoutTimer = setTimeout(() => {
    if (account.gw.ws === ws && account.summary.gatewayStatus === 'connecting') {
      try {
        ws.terminate();
      } catch {
        // Ignore terminate error
      }
    }
  }, 15_000);

  ws.on('message', async (raw) => {
    try {
      const payload = JSON.parse(raw.toString()) as {
        op: number;
        t?: string;
        s?: number | null;
        d?: Record<string, unknown> | boolean | null;
      };

      if (payload.s !== undefined && payload.s !== null) {
        account.gw.seq = payload.s;
      }

      // OP 1: Immediate Heartbeat requested by Discord
      if (payload.op === 1) {
        if (ws.readyState === WebSocket.OPEN) {
          account.gw.lastHeartbeatSentAt = Date.now();
          ws.send(JSON.stringify({ op: 1, d: account.gw.seq }));
        }
        return;
      }

      // OP 11: Heartbeat ACK — measures live Gateway ping and clears watchdog
      if (payload.op === 11) {
        account.gw.awaitingHeartbeatAck = false;
        account.gw.lastHeartbeatAckAt = Date.now();
        if (account.gw.lastHeartbeatSentAt > 0) {
          account.gw.pingMs = Math.max(1, account.gw.lastHeartbeatAckAt - account.gw.lastHeartbeatSentAt);
          account.summary.gatewayPingMs = account.gw.pingMs;
        }
        account.summary.lastHeartbeatAckAt = new Date(account.gw.lastHeartbeatAckAt).toISOString();
        return;
      }

      // OP 7: Discord requested immediate reconnect + RESUME
      if (payload.op === 7) {
        try {
          ws.close(4000, 'Discord requested reconnect');
        } catch {
          // Ignore close errors
        }
        return;
      }

      // OP 9: Invalid Session (d === true means resumable, d === false means re-identify)
      if (payload.op === 9) {
        const resumable = payload.d === true;
        if (!resumable) {
          account.gw.sessionId = null;
          account.gw.resumeGatewayUrl = null;
          account.gw.seq = null;
        }
        try {
          ws.close(4000, 'Invalid session');
        } catch {
          // Ignore
        }
        return;
      }

      // OP 10: HELLO
      if (payload.op === 10 && payload.d && typeof payload.d === 'object') {
        const dObj = payload.d as Record<string, unknown>;
        const interval = Math.max(15_000, Number(dObj.heartbeat_interval) || 41250);
        account.gw.heartbeatIntervalMs = interval;
        account.gw.awaitingHeartbeatAck = false;
        if (account.gw.heartbeatTimer) clearInterval(account.gw.heartbeatTimer);

        // Jittered initial heartbeat + interval ACK watchdog
        const jitterMs = Math.min(2500, Math.floor(Math.random() * (interval * 0.15)) + 250);
        setTimeout(() => {
          if (account.gw.ws === ws && ws.readyState === WebSocket.OPEN) {
            sendHeartbeatFrame(account.gw, ws);
          }
        }, jitterMs);

        account.gw.heartbeatTimer = setInterval(() => {
          sendHeartbeatFrame(account.gw, ws);
        }, interval);

        if (canResume && account.gw.sessionId && account.gw.seq !== null) {
          ws.send(
            JSON.stringify({
              op: 6,
              d: {
                token: account.token,
                session_id: account.gw.sessionId,
                seq: account.gw.seq,
              },
            })
          );
          return;
        }

        const clientProps = await getDiscordClientProperties();
        const effectiveInitPresence = getEffectiveAccountPresence(session, account.id);
        const initialActivities = effectiveInitPresence.active
          ? buildGatewayActivitiesPayload(
              effectiveInitPresence,
              (appId, imageUrl) => externalAssetCache.get(`${appId}::${imageUrl}`) ?? null,
              Date.now()
            )
          : [];
        const initStatus = effectiveInitPresence.onlineStatus || 'online';
        ws.send(
          JSON.stringify({
            op: 2,
            d: {
              token: account.token,
              capabilities: 30717,
              properties: clientProps,
              presence: {
                status: initStatus,
                since: initStatus === 'idle' ? Date.now() : 0,
                activities: initialActivities,
                afk: initStatus === 'idle',
              },
              compress: false,
            },
          })
        );
        return;
      }

      if (payload.op === 0 && payload.t === 'RESUMED') {
        if (account.gw.connectTimeoutTimer) {
          clearTimeout(account.gw.connectTimeoutTimer);
          account.gw.connectTimeoutTimer = null;
        }
        account.summary.gatewayStatus = 'ready';
        account.gw.consecutiveFailures = 0;
        if (!account.gw.connectedSince) {
          account.gw.connectedSince = Date.now();
          account.summary.gatewayConnectedSince = new Date(account.gw.connectedSince).toISOString();
        }
        syncAccountsArray(session);
        syncAccountPresence(session, account);
        account.voice.lastJoinSignature = '';
        const hasAnyActiveAccountRoom = Object.values(session.state.accountVoiceConfigs).some((c) => c.enabled);
        if (session.state.voiceSession.connected || hasAnyActiveAccountRoom) {
          syncVoiceAndStreamGateway(session);
        }
        return;
      }

      if (payload.op === 0 && payload.t === 'READY' && payload.d && typeof payload.d === 'object') {
        if (account.gw.connectTimeoutTimer) {
          clearTimeout(account.gw.connectTimeoutTimer);
          account.gw.connectTimeoutTimer = null;
        }
        const dObj = payload.d as Record<string, unknown>;
        account.summary.gatewayStatus = 'ready';
        account.gw.consecutiveFailures = 0;
        account.gw.connectedSince = Date.now();
        account.summary.gatewayConnectedSince = new Date(account.gw.connectedSince).toISOString();
        if (typeof dObj.session_id === 'string' && dObj.session_id) {
          account.gw.sessionId = dObj.session_id;
        }
        if (typeof dObj.resume_gateway_url === 'string' && dObj.resume_gateway_url) {
          account.gw.resumeGatewayUrl = dObj.resume_gateway_url;
        }

        // Extract guilds & voice channels natively from Gateway READY (0 REST calls!)
        const rawGuilds = Array.isArray(dObj.guilds) ? dObj.guilds : [];
        const extracted: DiscordGuildInfo[] = [];
        for (const rg of rawGuilds) {
          if (rg && typeof rg === 'object') {
            const info = extractGuildInfoFromGateway(rg as Record<string, unknown>);
            if (info) extracted.push(info);
          }
        }
        if (extracted.length > 0) {
          account.summary.guilds = mergeGuildsIntoList(account.summary.guilds, extracted);
          maybeInitVoiceConfigFromGuilds(session, account.summary.guilds);
        }

        syncAccountsArray(session);
        const readyEffectivePresence = getEffectiveAccountPresence(session, account.id);
        if (readyEffectivePresence.active) {
          const activeItems = readyEffectivePresence.activities.filter((a) => a.enabled && a.name.trim());
          void resolveExternalAssetsForActivities(
            account.token,
            activeItems,
            session.botUserId,
            session.lastPublicOrigin
          )
            .catch(() => undefined)
            .finally(() => {
              syncAccountPresence(session, account);
            });
        } else {
          syncAccountPresence(session, account);
        }

        account.voice.lastJoinSignature = '';
        const hasAnyActiveAccountRoom = Object.values(session.state.accountVoiceConfigs).some((c) => c.enabled);
        if (session.state.voiceSession.connected || hasAnyActiveAccountRoom) {
          syncVoiceAndStreamGateway(session);
        }
        addLog(
          session,
          'bot',
          `اتصال 24/7 نشط للحساب (${account.summary.username}) · أونلاين دائم · ${account.summary.guilds.length} سيرفر.`,
          'success'
        );
      }

      if (payload.op === 0 && payload.t === 'VOICE_STATE_UPDATE' && payload.d && typeof payload.d === 'object') {
        handleGatewayVoiceStateUpdate(
          session,
          account.voice,
          account.gw,
          account.id,
          account.summary.username,
          payload.d as Record<string, unknown>,
          account.summary
        );
      }

      if (payload.op === 0 && payload.t === 'VOICE_SERVER_UPDATE' && payload.d && typeof payload.d === 'object') {
        handleGatewayVoiceServerUpdate(
          session,
          account.voice,
          account.gw,
          account.id,
          payload.d as Record<string, unknown>,
          account.summary
        );
      }

      // Immediately re-assert Damnit 24/7 Online + Presence via Gateway OP 3 if phone/desktop Discord connects or disconnects (never call REST PATCH from background)
      if (
        payload.op === 0 &&
        (payload.t === 'SESSIONS_REPLACE' || payload.t === 'USER_SETTINGS_UPDATE') &&
        getEffectiveAccountPresence(session, account.id).keepAlive247 !== false
      ) {
        if (account.presenceResyncTimer) {
          clearTimeout(account.presenceResyncTimer);
        }
        account.presenceResyncTimer = setTimeout(() => {
          account.presenceResyncTimer = null;
          if (account.summary.gatewayStatus === 'ready' && getEffectiveAccountPresence(session, account.id).keepAlive247 !== false) {
            syncAccountPresence(session, account);
          }
        }, 1800);
      }

      if (payload.op === 0 && payload.t === 'GUILD_CREATE' && payload.d && typeof payload.d === 'object') {
        const info = extractGuildInfoFromGateway(payload.d as Record<string, unknown>);
        if (info) {
          account.summary.guilds = mergeGuildsIntoList(account.summary.guilds, [info]);
          maybeInitVoiceConfigFromGuilds(session, account.summary.guilds);
          syncAccountsArray(session);
        }
      }
    } catch {
      // Ignore malformed frames
    }
  });

  ws.on('close', (code) => {
    if (account.gw.connectTimeoutTimer) {
      clearTimeout(account.gw.connectTimeoutTimer);
      account.gw.connectTimeoutTimer = null;
    }
    if (account.gw.heartbeatTimer) {
      clearInterval(account.gw.heartbeatTimer);
      account.gw.heartbeatTimer = null;
    }
    account.gw.awaitingHeartbeatAck = false;
    account.gw.lastCloseCode = code;
    if (account.gw.intentionalClose) {
      account.summary.gatewayStatus = 'disconnected';
      syncAccountsArray(session);
      return;
    }
    // 4004 Authentication Failed -> token invalid, do not spin
    if (code === 4004) {
      account.summary.gatewayStatus = 'error';
      account.summary.lastQuestsError = 'انتهت صلاحية توكن هذا الحساب في ديسكورد — أعد إضافته مرة أخرى.';
      addLog(session, 'bot', `تم رفض توكن (${account.summary.username}) من ديسكورد (رمز 4004).`, 'error');
      syncAccountsArray(session);
      return;
    }
    // Non-resumable close codes clear sessionId so next reconnect performs fresh IDENTIFY
    if (code === 4007 || code === 4009) {
      account.gw.sessionId = null;
      account.gw.resumeGatewayUrl = null;
      account.gw.seq = null;
    }

    account.summary.gatewayStatus = 'connecting';
    account.gw.consecutiveFailures += 1;
    account.gw.reconnectCount += 1;
    account.summary.gatewayReconnectCount = account.gw.reconnectCount;
    if (session.state.voiceSession.connected) {
      session.state.voiceSession.reconnectCount += 1;
    }
    if (account.gw.consecutiveFailures === 1 || account.gw.consecutiveFailures % 3 === 0) {
      addLog(
        session,
        'bot',
        `انقطع الاتصال المؤقت لحساب (${account.summary.username}) [رمز ${code}] — جاري إعادة الوصل التلقائي 24/7...`,
        'warning'
      );
      if (account.gw.consecutiveFailures === 1) {
        void dispatchWebhookAlert(
          session,
          'reconnect',
          'إعادة اتصال تلقائية 24/7',
          `انقطع اتصال حساب (${account.summary.username}) برمز ${code} وتم تفعيل إعادة الاتصال الفورية.`,
          0xf59e0b
        );
      }
    }
    syncAccountsArray(session);

    // Always auto-reconnect account Gateways 24/7 regardless of voice settings
    if (session.accounts.has(account.id)) {
      const delayMs = Math.min(
        25_000,
        Math.round(1800 * Math.pow(1.35, Math.min(5, account.gw.consecutiveFailures - 1)))
      );
      if (account.gw.reconnectTimer) clearTimeout(account.gw.reconnectTimer);
      account.gw.reconnectTimer = setTimeout(() => {
        if (session.accounts.has(account.id)) {
          connectAccountGateway(session, account, true);
        }
      }, delayMs);
    }
  });

  ws.on('error', () => {
    if (ws.readyState === WebSocket.CONNECTING) {
      try {
        ws.terminate();
      } catch {
        // Ignore
      }
    }
    account.summary.gatewayStatus = 'connecting';
    syncAccountsArray(session);
  });
}

function connectBotGateway(session: ServerSession, token: string, useResume = true) {
  const shouldForceFreshIdentify = session.botGw.consecutiveFailures >= 2;
  const effectiveResume = useResume && !shouldForceFreshIdentify;
  closeGatewayHandle(session.botGw, !effectiveResume);
  session.botGw.intentionalClose = false;
  session.botGw.lastCloseCode = null;
  session.botGw.connectingStartedAt = Date.now();
  session.state.bot.gatewayStatus = 'connecting';

  const canResume = Boolean(effectiveResume && session.botGw.sessionId && session.botGw.seq !== null);
  const gatewayUrl = canResume ? toSafeGatewayWsUrl(session.botGw.resumeGatewayUrl) : DISCORD_GATEWAY_URL;

  const ws = new WebSocket(gatewayUrl);
  session.botGw.ws = ws;

  session.botGw.connectTimeoutTimer = setTimeout(() => {
    if (session.botGw.ws === ws && session.state.bot.gatewayStatus === 'connecting') {
      try {
        ws.terminate();
      } catch {
        // Ignore
      }
    }
  }, 15_000);

  ws.on('message', (raw) => {
    try {
      const payload = JSON.parse(raw.toString()) as {
        op: number;
        t?: string;
        s?: number | null;
        d?: Record<string, unknown> | boolean | null;
      };
      if (payload.s !== undefined && payload.s !== null) {
        session.botGw.seq = payload.s;
      }
      if (payload.op === 1) {
        if (ws.readyState === WebSocket.OPEN) {
          session.botGw.lastHeartbeatSentAt = Date.now();
          ws.send(JSON.stringify({ op: 1, d: session.botGw.seq }));
        }
        return;
      }
      if (payload.op === 11) {
        session.botGw.awaitingHeartbeatAck = false;
        session.botGw.lastHeartbeatAckAt = Date.now();
        if (session.botGw.lastHeartbeatSentAt > 0) {
          session.botGw.pingMs = Math.max(1, session.botGw.lastHeartbeatAckAt - session.botGw.lastHeartbeatSentAt);
          session.state.bot.gatewayPingMs = session.botGw.pingMs;
        }
        return;
      }
      if (payload.op === 7 || payload.op === 9) {
        if (payload.op === 9 && payload.d !== true) {
          session.botGw.sessionId = null;
          session.botGw.resumeGatewayUrl = null;
          session.botGw.seq = null;
        }
        try {
          ws.close(4000, 'Bot gateway reconnect');
        } catch {
          // Ignore
        }
        return;
      }

      if (payload.op === 10 && payload.d && typeof payload.d === 'object') {
        const dObj = payload.d as Record<string, unknown>;
        const interval = Math.max(15_000, Number(dObj.heartbeat_interval) || 41250);
        session.botGw.heartbeatIntervalMs = interval;
        session.botGw.awaitingHeartbeatAck = false;
        if (session.botGw.heartbeatTimer) clearInterval(session.botGw.heartbeatTimer);

        const jitterMs = Math.min(2000, Math.floor(Math.random() * (interval * 0.12)) + 200);
        setTimeout(() => {
          if (session.botGw.ws === ws && ws.readyState === WebSocket.OPEN) {
            sendHeartbeatFrame(session.botGw, ws);
          }
        }, jitterMs);

        session.botGw.heartbeatTimer = setInterval(() => {
          sendHeartbeatFrame(session.botGw, ws);
        }, interval);

        if (canResume && session.botGw.sessionId && session.botGw.seq !== null) {
          ws.send(
            JSON.stringify({
              op: 6,
              d: {
                token,
                session_id: session.botGw.sessionId,
                seq: session.botGw.seq,
              },
            })
          );
          return;
        }

        ws.send(
          JSON.stringify({
            op: 2,
            d: {
              token,
              intents: 1 | (1 << 7),
              properties: {
                os: 'linux',
                browser: 'damnit-sentinel',
                device: 'damnit-sentinel',
              },
            },
          })
        );
        return;
      }

      if (payload.op === 0 && payload.t === 'RESUMED') {
        if (session.botGw.connectTimeoutTimer) {
          clearTimeout(session.botGw.connectTimeoutTimer);
          session.botGw.connectTimeoutTimer = null;
        }
        session.state.bot.gatewayStatus = 'ready';
        session.botGw.consecutiveFailures = 0;
        session.botVoice.lastJoinSignature = '';
        if (
          session.state.voiceSession.connected ||
          Object.values(session.state.accountVoiceConfigs).some((c) => c.enabled)
        ) {
          syncVoiceAndStreamGateway(session);
        }
        return;
      }

      if (payload.op === 0 && payload.t === 'READY' && payload.d && typeof payload.d === 'object') {
        if (session.botGw.connectTimeoutTimer) {
          clearTimeout(session.botGw.connectTimeoutTimer);
          session.botGw.connectTimeoutTimer = null;
        }
        const dObj = payload.d as Record<string, unknown>;
        session.state.bot.gatewayStatus = 'ready';
        session.botGw.consecutiveFailures = 0;
        session.botGw.connectedSince = Date.now();
        session.state.bot.gatewayConnectedSince = new Date(session.botGw.connectedSince).toISOString();
        if (typeof dObj.session_id === 'string' && dObj.session_id) {
          session.botGw.sessionId = dObj.session_id;
        }
        if (typeof dObj.resume_gateway_url === 'string' && dObj.resume_gateway_url) {
          session.botGw.resumeGatewayUrl = dObj.resume_gateway_url;
        }
        session.botVoice.lastJoinSignature = '';
        if (
          session.state.voiceSession.connected ||
          Object.values(session.state.accountVoiceConfigs).some((c) => c.enabled)
        ) {
          syncVoiceAndStreamGateway(session);
        }
        addLog(
          session,
          'bot',
          `اتصال البوت (${session.state.bot.username ?? 'Bot'}) جاهز ويعمل 24/7 عبر Gateway.`,
          'success'
        );
      }

      if (payload.op === 0 && payload.t === 'VOICE_STATE_UPDATE' && payload.d && typeof payload.d === 'object' && session.botUserId) {
        handleGatewayVoiceStateUpdate(
          session,
          session.botVoice,
          session.botGw,
          session.botUserId,
          session.state.bot.username ?? 'Bot',
          payload.d as Record<string, unknown>
        );
      }

      if (payload.op === 0 && payload.t === 'VOICE_SERVER_UPDATE' && payload.d && typeof payload.d === 'object' && session.botUserId) {
        handleGatewayVoiceServerUpdate(
          session,
          session.botVoice,
          session.botGw,
          session.botUserId,
          payload.d as Record<string, unknown>
        );
      }

      if (payload.op === 0 && payload.t === 'GUILD_CREATE' && payload.d && typeof payload.d === 'object') {
        const info = extractGuildInfoFromGateway(payload.d as Record<string, unknown>);
        if (info) {
          session.state.bot.guilds = mergeGuildsIntoList(session.state.bot.guilds, [info]);
          maybeInitVoiceConfigFromGuilds(session, session.state.bot.guilds);
        }
      }
    } catch {
      // Ignore malformed frames
    }
  });

  ws.on('close', (code) => {
    if (session.botGw.connectTimeoutTimer) {
      clearTimeout(session.botGw.connectTimeoutTimer);
      session.botGw.connectTimeoutTimer = null;
    }
    if (session.botGw.heartbeatTimer) {
      clearInterval(session.botGw.heartbeatTimer);
      session.botGw.heartbeatTimer = null;
    }
    session.botGw.awaitingHeartbeatAck = false;
    session.botGw.lastCloseCode = code;
    if (session.botGw.intentionalClose) {
      session.state.bot.gatewayStatus = 'disconnected';
      return;
    }
    if (code === 4004) {
      session.state.bot.gatewayStatus = 'error';
      return;
    }
    if (code === 4007 || code === 4009) {
      session.botGw.sessionId = null;
      session.botGw.resumeGatewayUrl = null;
      session.botGw.seq = null;
    }
    session.state.bot.gatewayStatus = 'connecting';
    session.botGw.consecutiveFailures += 1;
    session.botGw.reconnectCount += 1;
    session.state.bot.gatewayReconnectCount = session.botGw.reconnectCount;
    if (session.botToken) {
      const delayMs = Math.min(25_000, Math.round(1800 * Math.pow(1.35, Math.min(5, session.botGw.consecutiveFailures - 1))));
      if (session.botGw.reconnectTimer) clearTimeout(session.botGw.reconnectTimer);
      session.botGw.reconnectTimer = setTimeout(() => {
        if (session.botToken) connectBotGateway(session, session.botToken, true);
      }, delayMs);
    }
  });

  ws.on('error', () => {
    if (ws.readyState === WebSocket.CONNECTING) {
      try {
        ws.terminate();
      } catch {
        // Ignore
      }
    }
    session.state.bot.gatewayStatus = 'connecting';
  });
}

function getActiveQuestCooldownIds(
  account: AccountRuntime,
  nowMs: number = Date.now()
): Set<string> {
  const active = new Set<string>();
  for (const [qid, untilMs] of account.questCooldownUntilMs.entries()) {
    if (untilMs > nowMs) {
      active.add(qid);
    } else {
      account.questCooldownUntilMs.delete(qid);
    }
  }
  return active;
}

function formatDiscordQuestRejection(status: number, rawBody: string, questType: DiscordQuest['type']): string {
  let msg = '';
  let code: number | string | null = null;
  if (rawBody) {
    try {
      const parsed = JSON.parse(rawBody) as { message?: string; code?: number | string };
      if (typeof parsed.message === 'string') msg = parsed.message.trim();
      if (parsed.code !== undefined) code = parsed.code;
    } catch {
      msg = rawBody.replace(/\s+/g, ' ').trim().slice(0, 80);
    }
  }
  const detail = [code !== null ? `#${code}` : null, msg].filter(Boolean).join(' · ');
  if (
    (status === 401 || status === 403) &&
    (questType === 'PLAY_ON_DESKTOP' || questType === 'ACHIEVEMENT_IN_GAME')
  ) {
    return detail
      ? `يتطلب عميل ديسكورد الرسمي على الكمبيوتر (HTTP ${status} — ${detail})`
      : `يتطلب عميل ديسكورد الرسمي على الكمبيوتر (HTTP ${status})`;
  }
  if ((status === 401 || status === 403) && questType === 'ACHIEVEMENT_IN_ACTIVITY') {
    return detail
      ? `يتطلب تنفيذ الإنجاز من داخل النشاط نفسه (HTTP ${status} — ${detail})`
      : `يتطلب تنفيذ الإنجاز من داخل النشاط نفسه (HTTP ${status})`;
  }
  return detail
    ? `توقف احترازي (HTTP ${status} — ${detail})`
    : `توقف احترازي (HTTP ${status})`;
}

async function fetchRealQuests(
  session: ServerSession,
  account: AccountRuntime
): Promise<DiscordQuest[]> {
  if (Date.now() < account.rateLimitedUntilMs) {
    const secs = Math.ceil((account.rateLimitedUntilMs - Date.now()) / 1000);
    throw new Error(`الحساب في فترة تهدئة مؤقتة (${secs} ثانية) لحمايته من تقييد ديسكورد.`);
  }

  const prevById = new Map(account.summary.quests.map((q) => [q.id, q]));
  const runningIds = new Set(
    account.summary.quests.filter((q) => q.status === 'running').map((q) => q.id)
  );
  account.lastQuestsFetchMs = Date.now();

  let res = await discordUserRestFetch(session, account, `${DISCORD_API_V9}/quests/@me`, {}, 'جلب المهام');
  if (res.status === 404 || res.status === 400) {
    res = await discordUserRestFetch(session, account, `${DISCORD_API_V10}/quests/@me`, {}, 'جلب المهام');
  }

  if (res.status === 429) {
    throw new Error('طلب ديسكورد التباطؤ مؤقتاً — تم تفعيل الحماية التلقائية.');
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const msg = `رفض ديسكورد جلب المهام (HTTP ${res.status})${errBody ? `: ${errBody.slice(0, 140)}` : ''}`;
    account.summary.lastQuestsError = msg;
    throw new Error(msg);
  }

  const data = (await res.json()) as RawDiscordQuest[] | { quests?: RawDiscordQuest[] };
  const { quests: parsed, expiredHiddenCount } = parseDiscordQuestsWithStats(data, runningIds, Date.now(), {
    excludePlayQuests: false,
  });

  for (const q of parsed) {
    const prev = prevById.get(q.id);
    if (q.status === 'completed' || (prev && q.progressSeconds > prev.progressSeconds)) {
      account.questCooldownUntilMs.delete(q.id);
      account.lastQuestErrorById.delete(q.id);
      q.lastError = null;
    } else if (q.status === 'available') {
      const storedErr = account.lastQuestErrorById.get(q.id);
      if (storedErr) {
        q.lastError = storedErr;
      }
    }
  }

  account.summary.quests = parsed;
  account.summary.expiredHiddenCount = expiredHiddenCount;
  account.summary.lastQuestsSyncAt = new Date().toISOString();
  account.summary.lastQuestsError = null;
  return parsed;
}

async function enrollQuestOnDiscord(
  session: ServerSession,
  account: AccountRuntime,
  quest: DiscordQuest
): Promise<boolean> {
  if (!validateSnowflake(quest.id)) return false;
  if (quest.enrolled) return true;
  if (Date.now() < account.rateLimitedUntilMs) return false;

  try {
    const sendEnroll = async (base: string, body: Record<string, unknown>, useDesktop = false) => {
      const extraHeaders = useDesktop ? await buildDiscordDesktopQuestHeaders(account.token) : undefined;
      return discordUserRestFetch(
        session,
        account,
        `${base}/quests/${quest.id}/enroll`,
        {
          method: 'POST',
          ...(extraHeaders ? { headers: extraHeaders } : {}),
          body: JSON.stringify(body),
        },
        'التسجيل في مهمة'
      );
    };

    let res = await sendEnroll(DISCORD_API_V9, { location: 11, is_targeted: false, metadata_raw: null });
    if (res.status === 400 || res.status === 404) {
      res = await sendEnroll(DISCORD_API_V9, { location: 11, is_targeted: false });
    }
    if (res.status === 400 || res.status === 404 || res.status === 401 || res.status === 403) {
      res = await sendEnroll(DISCORD_API_V10, { location: 11, is_targeted: false }, true);
    }

    if (res.ok) {
      quest.enrolled = true;
      quest.lastError = null;
      account.lastQuestErrorById.delete(quest.id);
      account.questCooldownUntilMs.delete(quest.id);
      addLog(
        session,
        'quests',
        `تم التسجيل في مهمة «${quest.title}» على حساب (${account.summary.username}).`,
        'info'
      );
      return true;
    }
    if (res.status === 429) {
      quest.lastError = 'فترة تهدئة لحماية الحساب';
      return false;
    }
    const errText = await res.text().catch(() => '');
    const formattedErr = formatDiscordQuestRejection(res.status, errText, quest.type);
    quest.lastError = formattedErr;
    account.lastQuestErrorById.set(quest.id, formattedErr);
    if (res.status === 401 || res.status === 403 || res.status === 400) {
      quest.status = 'available';
      account.questCooldownUntilMs.set(quest.id, Date.now() + 8 * 60_000);
      account.nextAutoQueueAt = session.state.safeQuestMode ? Date.now() + 2000 : 0;
    }
    addLog(
      session,
      'quests',
      `تعذر التسجيل في مهمة «${quest.title}» (${res.status}): ${errText.slice(0, 120)}`,
      'warning'
    );
    return false;
  } catch {
    return false;
  }
}

function scheduleNextQuestTick(
  session: ServerSession,
  account: AccountRuntime,
  quest: DiscordQuest
) {
  const isVideo =
    quest.type === 'WATCH_VIDEO' || quest.type === 'WATCH_VIDEO_ON_MOBILE';
  // Conservative Discord Desktop intervals (~26-31s for Play/Stream, ~4.8-6.8s for Video)
  const baseMs = isVideo ? 4800 : 25_500;
  const jitterMs = isVideo
    ? Math.floor(Math.random() * 1900)
    : Math.floor(Math.random() * 5200);
  const safeExtra = session.state.safeQuestMode ? 1800 : 0;
  account.nextQuestTickAt.set(quest.id, Date.now() + baseMs + jitterMs + safeExtra);
}

async function sendRealQuestTick(
  session: ServerSession,
  account: AccountRuntime,
  quest: DiscordQuest
) {
  if (
    quest.status !== 'running' ||
    !validateSnowflake(quest.id)
  ) {
    return;
  }
  if (Date.now() < account.rateLimitedUntilMs) {
    return;
  }

  scheduleNextQuestTick(session, account, quest);

  if (!quest.enrolled) {
    const ok = await enrollQuestOnDiscord(session, account, quest);
    if (!ok) return;
    if (session.state.safeQuestMode) {
      await new Promise((r) => setTimeout(r, 2200));
    }
  }

  const isVideo =
    quest.type === 'WATCH_VIDEO' || quest.type === 'WATCH_VIDEO_ON_MOBILE';

  const postQuestEndpoint = async (
    base: string,
    suffix: 'video-progress' | 'heartbeat',
    body: Record<string, unknown>,
    desktopHeaders?: Record<string, string>
  ) =>
    discordUserRestFetch(
      session,
      account,
      `${base}/quests/${quest.id}/${suffix}`,
      {
        method: 'POST',
        ...(desktopHeaders ? { headers: desktopHeaders } : {}),
        body: JSON.stringify(body),
      },
      `${isVideo ? 'تقدم فيديو' : 'نبض مهمة'} «${quest.title}»`
    );

  try {
    let resp: globalThis.Response;

    if (isVideo) {
      const step = session.state.safeQuestMode ? 5 : 6;
      const nextTimestamp = Math.min(quest.targetSeconds, quest.progressSeconds + step);
      resp = await postQuestEndpoint(DISCORD_API_V9, 'video-progress', {
        timestamp: nextTimestamp,
      });
      if (resp.status === 400 || resp.status === 404) {
        const conservativeTs = Math.min(quest.targetSeconds, quest.progressSeconds + 3);
        resp = await postQuestEndpoint(DISCORD_API_V9, 'video-progress', {
          timestamp: conservativeTs,
        });
      }
      if (resp.status === 400 || resp.status === 404) {
        resp = await postQuestEndpoint(DISCORD_API_V10, 'video-progress', {
          timestamp: Math.min(quest.targetSeconds, quest.progressSeconds + 3),
        });
      }
    } else if (quest.type === 'STREAM_ON_DESKTOP') {
      const accVoice = session.state.accountVoiceConfigs[account.id];
      const streamGuildId =
        accVoice?.enabled && validateSnowflake(accVoice.guildId)
          ? accVoice.guildId
          : session.state.voiceConfig.guildId;
      const streamChannelId =
        accVoice?.enabled && validateSnowflake(accVoice.channelId)
          ? accVoice.channelId
          : session.state.voiceConfig.channelId;

      const streamKey =
        validateSnowflake(streamGuildId) && validateSnowflake(streamChannelId)
          ? `guild:${streamGuildId}:${streamChannelId}:${account.id}`
          : `call:${account.id}:1`;

      const desktopHeaders = await buildDiscordDesktopQuestHeaders(account.token);
      resp = await postQuestEndpoint(
        DISCORD_API_V9,
        'heartbeat',
        { stream_key: streamKey, terminal: false },
        desktopHeaders
      );
      if (resp.status === 400 || resp.status === 401 || resp.status === 403 || resp.status === 404) {
        resp = await postQuestEndpoint(
          DISCORD_API_V9,
          'heartbeat',
          { stream_key: `call:${account.id}:1`, terminal: false },
          desktopHeaders
        );
      }
      if (resp.status === 400 || resp.status === 401 || resp.status === 403 || resp.status === 404) {
        resp = await postQuestEndpoint(DISCORD_API_V10, 'heartbeat', {
          stream_key: streamKey,
          terminal: false,
        });
      }
    } else if (quest.type === 'PLAY_ON_DESKTOP' || quest.type === 'ACHIEVEMENT_IN_GAME') {
      // Ensure Discord Gateway presence advertises the quest game while solving desktop quests
      syncAccountPresence(session, account);
      const desktopHeaders = await buildDiscordDesktopQuestHeaders(account.token);
      const hasValidAppId = Boolean(quest.applicationId && validateSnowflake(quest.applicationId));

      const candidateBodies: Array<{ base: string; body: Record<string, unknown>; desktop: boolean }> = [];
      if (hasValidAppId) {
        candidateBodies.push(
          { base: DISCORD_API_V9, body: { application_id: quest.applicationId, terminal: false }, desktop: true },
          { base: DISCORD_API_V10, body: { application_id: quest.applicationId, terminal: false }, desktop: true }
        );
      }
      candidateBodies.push(
        { base: DISCORD_API_V9, body: { stream_key: `call:${account.id}:1`, terminal: false }, desktop: true },
        {
          base: DISCORD_API_V9,
          body: hasValidAppId
            ? { stream_key: `call:${account.id}:1`, application_id: quest.applicationId, terminal: false }
            : { stream_key: `call:${account.id}:1`, terminal: false },
          desktop: false,
        }
      );

      resp = await postQuestEndpoint(
        candidateBodies[0].base,
        'heartbeat',
        candidateBodies[0].body,
        candidateBodies[0].desktop ? desktopHeaders : undefined
      );
      for (let idx = 1; idx < candidateBodies.length; idx += 1) {
        if (resp.ok || resp.status === 429) break;
        const cand = candidateBodies[idx];
        resp = await postQuestEndpoint(
          cand.base,
          'heartbeat',
          cand.body,
          cand.desktop ? desktopHeaders : undefined
        );
      }
    } else {
      // PLAY_ACTIVITY / ACHIEVEMENT_IN_ACTIVITY (Embedded Activities inside Discord)
      const accVoice = session.state.accountVoiceConfigs[account.id];
      const activeGuildId =
        accVoice?.enabled && validateSnowflake(accVoice.guildId)
          ? accVoice.guildId
          : session.state.voiceConfig.guildId;
      const activeChannelId =
        accVoice?.enabled && validateSnowflake(accVoice.channelId)
          ? accVoice.channelId
          : session.state.voiceConfig.channelId;
      const hasValidAppId = Boolean(quest.applicationId && validateSnowflake(quest.applicationId));
      const desktopHeaders = await buildDiscordDesktopQuestHeaders(account.token);

      const candidates: Array<{ base: string; body: Record<string, unknown>; desktop: boolean }> = [
        { base: DISCORD_API_V9, body: { stream_key: `call:${account.id}:1`, terminal: false }, desktop: false },
        { base: DISCORD_API_V9, body: { stream_key: `call:${account.id}:1`, terminal: false }, desktop: true },
      ];
      if (validateSnowflake(activeGuildId) && validateSnowflake(activeChannelId)) {
        candidates.push({
          base: DISCORD_API_V9,
          body: { stream_key: `guild:${activeGuildId}:${activeChannelId}:${account.id}`, terminal: false },
          desktop: false,
        });
      }
      if (hasValidAppId) {
        candidates.push({
          base: DISCORD_API_V9,
          body: { application_id: quest.applicationId, terminal: false },
          desktop: true,
        });
      }
      candidates.push({
        base: DISCORD_API_V10,
        body: { stream_key: `call:${account.id}:1`, terminal: false },
        desktop: true,
      });

      resp = await postQuestEndpoint(
        candidates[0].base,
        'heartbeat',
        candidates[0].body,
        candidates[0].desktop ? desktopHeaders : undefined
      );
      for (let idx = 1; idx < candidates.length; idx += 1) {
        if (resp.ok || resp.status === 429) break;
        const cand = candidates[idx];
        resp = await postQuestEndpoint(
          cand.base,
          'heartbeat',
          cand.body,
          cand.desktop ? desktopHeaders : undefined
        );
      }
    }

    if (resp.status === 429) {
      account.nextQuestTickAt.set(quest.id, account.rateLimitedUntilMs + 1500);
      return;
    }

    if (resp.status === 401 || resp.status === 403) {
      const errBody = await resp.text().catch(() => '');
      const formattedErr = formatDiscordQuestRejection(resp.status, errBody, quest.type);
      quest.status = 'available';
      quest.lastError = formattedErr;
      account.lastQuestErrorById.set(quest.id, formattedErr);
      account.questCooldownUntilMs.set(quest.id, Date.now() + 8 * 60_000);
      // Immediately advance safe queue to another eligible quest (e.g. Video / Activity) instead of deadlocking
      account.nextAutoQueueAt = session.state.safeQuestMode ? Date.now() + 2000 : 0;
      addLog(
        session,
        'quests',
        `تم تخطي مهمة «${quest.title}» مؤقتاً: ${formattedErr}`,
        'warning'
      );
      syncAccountsArray(session);
      syncAccountPresence(session, account);
      return;
    }

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      const formattedErr = formatDiscordQuestRejection(resp.status, errBody, quest.type);
      quest.lastError = formattedErr;
      account.lastQuestErrorById.set(quest.id, formattedErr);
      if (resp.status === 400 || resp.status === 404) {
        quest.status = 'available';
        account.questCooldownUntilMs.set(quest.id, Date.now() + 5 * 60_000);
        account.nextAutoQueueAt = session.state.safeQuestMode ? Date.now() + 2000 : 0;
      }
      addLog(
        session,
        'quests',
        `ملاحظة لمهمة «${quest.title}» (${resp.status}): ${errBody.slice(0, 120)}`,
        'warning'
      );
      return;
    }

    const payload = (await resp.json()) as {
      completed_at?: string | null;
      progress?: Record<string, { value?: number }>;
      user_status?: {
        completed_at?: string | null;
        progress?: Record<string, { value?: number }>;
      } | null;
    };

    quest.lastError = null;
    account.lastQuestErrorById.delete(quest.id);
    account.questCooldownUntilMs.delete(quest.id);

    const progressMap = payload.progress ?? payload.user_status?.progress;
    const completedAt = payload.completed_at ?? payload.user_status?.completed_at;
    const directVal = Number(progressMap?.[quest.type]?.value);
    const fallbackVal = progressMap
      ? Number(Object.values(progressMap)[0]?.value)
      : NaN;
    const reportedVal = Number.isFinite(directVal) ? directVal : fallbackVal;
    if (Number.isFinite(reportedVal)) {
      quest.progressSeconds = Math.min(
        quest.targetSeconds,
        Math.max(quest.progressSeconds, reportedVal)
      );
    } else if (isVideo) {
      quest.progressSeconds = Math.min(quest.targetSeconds, quest.progressSeconds + 5);
    }

    if (completedAt || quest.progressSeconds >= quest.targetSeconds) {
      quest.completedAt = completedAt ?? new Date().toISOString();
      quest.progressSeconds = quest.targetSeconds;
      quest.status = 'completed';

      if (!isVideo) {
        const isDesktopTask =
          quest.type === 'PLAY_ON_DESKTOP' ||
          quest.type === 'ACHIEVEMENT_IN_GAME' ||
          quest.type === 'STREAM_ON_DESKTOP';
        const finishHeaders = isDesktopTask
          ? await buildDiscordDesktopQuestHeaders(account.token)
          : undefined;
        const finishBody =
          (quest.type === 'PLAY_ON_DESKTOP' || quest.type === 'ACHIEVEMENT_IN_GAME') &&
          quest.applicationId &&
          validateSnowflake(quest.applicationId)
            ? { application_id: quest.applicationId, terminal: true }
            : { stream_key: `call:${account.id}:1`, terminal: true };
        await postQuestEndpoint(
          DISCORD_API_V9,
          'heartbeat',
          finishBody,
          finishHeaders
        ).catch(() => undefined);
      }

      addLog(
        session,
        'quests',
        `اكتملت مهمة «${quest.title}» على حساب (${account.summary.username}) — المكافأة: ${quest.rewardName}.`,
        'success'
      );
      void dispatchWebhookAlert(
        session,
        'questComplete',
        `اكتملت مهمة ديسكورد: ${quest.title}`,
        `الحساب: **${account.summary.username}**\nالمكافأة: **${quest.rewardName}**`,
        0x10b981
      );
      syncAccountsArray(session);
      syncAccountPresence(session, account);

      // In safeQuestMode, wait 6-9 seconds before queueing next active quest
      if (session.state.safeQuestMode) {
        account.nextAutoQueueAt = Date.now() + 6000 + Math.floor(Math.random() * 3500);
      }
    } else {
      syncAccountsArray(session);
    }
  } catch {
    quest.lastError = 'تعذر الاتصال بخوادم ديسكورد';
  }
}

function getPublicOriginFromRequest(req?: Request): string | null {
  if (!req) return null;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').trim();
  if (!host || host.startsWith('localhost') || host.startsWith('127.0.0.1') || host.startsWith('0.0.0.0')) {
    return null;
  }
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  return `${proto === 'http' ? 'http' : 'https'}://${host}`;
}

function toResolvableExternalUrl(rawImg: string, publicOrigin?: string | null): string | null {
  const trimmed = rawImg.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/media/') || trimmed.startsWith('/src/assets/')) {
    return publicOrigin ? `${publicOrigin}${trimmed}` : null;
  }
  const safe = sanitizeHttpUrl(trimmed);
  return safe.startsWith('http://') || safe.startsWith('https://') ? safe : null;
}

async function resolveSingleExternalAsset(
  token: string,
  rawImgUrl: string,
  preferredAppIds: Array<string | null | undefined>,
  publicOrigin?: string | null,
  avoidAppIds?: Set<string>
): Promise<{ assetPath: string; appId: string } | null> {
  const trimmed = rawImgUrl.trim();
  if (!trimmed) return null;

  const filteredPreferred = preferredAppIds
    .filter((id): id is string => Boolean(id && validateSnowflake(id)))
    .map((id) => id.trim());
  const primaryCacheKeyId =
    filteredPreferred.find((id) => !avoidAppIds?.has(id)) ??
    filteredPreferred[0] ??
    FALLBACK_DISCORD_RPC_APP_IDS[0];

  if (trimmed.startsWith('mp:')) {
    return { assetPath: trimmed, appId: primaryCacheKeyId };
  }

  const targetUrl = toResolvableExternalUrl(trimmed, publicOrigin);
  if (!targetUrl) return null;

  const failCacheUntil = failedExternalAssetCache.get(targetUrl) ?? 0;
  if (Date.now() < failCacheUntil) {
    return null;
  }

  const allCandidates = Array.from(
    new Set([...filteredPreferred, ...FALLBACK_DISCORD_RPC_APP_IDS])
  );
  const candidates = avoidAppIds
    ? allCandidates.filter((id) => !avoidAppIds.has(id))
    : allCandidates;
  const effectiveCandidates = (candidates.length > 0 ? candidates : allCandidates).slice(0, 2);

  for (const appId of effectiveCandidates) {
    const cached = externalAssetCache.get(`${appId}::${trimmed}`);
    if (cached && (!avoidAppIds || !avoidAppIds.has(cached.appId))) {
      return cached;
    }
  }

  const headers = await buildDiscordUserHeaders(token);
  for (let i = 0; i < effectiveCandidates.length; i += 1) {
    const appId = effectiveCandidates[i];
    if (i > 0) {
      await new Promise((r) => setTimeout(r, 550));
    }
    try {
      const res = await fetch(`${DISCORD_API_V9}/applications/${appId}/external-assets`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ urls: [targetUrl] }),
        signal: AbortSignal.timeout(4500),
      });
      if (res.ok) {
        const list = (await res.json()) as Array<{ external_asset_path?: string }>;
        const assetPath = list?.[0]?.external_asset_path;
        if (assetPath && typeof assetPath === 'string') {
          const entry = {
            assetPath: assetPath.startsWith('mp:') ? assetPath : `mp:${assetPath}`,
            appId,
          };
          externalAssetCache.set(`${appId}::${trimmed}`, entry);
          if (primaryCacheKeyId !== appId) {
            externalAssetCache.set(`${primaryCacheKeyId}::${trimmed}`, entry);
          }
          return entry;
        }
      } else if (res.status === 429 || res.status === 401 || res.status === 403) {
        break;
      }
    } catch {
      // Try next candidate app ID
    }
  }
  failedExternalAssetCache.set(targetUrl, Date.now() + 15 * 60 * 1000);
  return null;
}

async function resolveExternalAssetsForActivities(
  token: string,
  activities: ActivityItem[],
  botUserId?: string | null,
  publicOrigin?: string | null
): Promise<{ resolvedCount: number; failedNames: string[] }> {
  let resolvedCount = 0;
  const failedNames: string[] = [];
  const usedAppIds = new Set<string>();

  for (const item of activities) {
    if (!item.enabled || !item.name.trim()) continue;
    const avoidSnapshot = new Set(usedAppIds);
    const slotAppId = allocateUniqueActivityAppId(
      item.applicationId,
      item.activityType,
      usedAppIds
    );
    const rawImg = (item.imageUrl || '').trim();
    if (!rawImg) continue;

    const resolved = await resolveSingleExternalAsset(
      token,
      rawImg,
      [slotAppId, DEFAULT_APP_ID_BY_ACTIVITY_TYPE[item.activityType], botUserId],
      publicOrigin,
      avoidSnapshot
    );
    if (resolved) {
      usedAppIds.add(resolved.appId);
      resolvedCount += 1;
    } else {
      failedNames.push(item.name || getActivityTypeLabel(item.activityType));
    }
  }
  return { resolvedCount, failedNames };
}

async function resolveImageSourceToDataUri(source: string): Promise<string | null> {
  const trimmed = source.trim();
  if (!trimmed) return null;

  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith('/src/assets/images/')) {
    const safeFile = path.basename(trimmed);
    const fullPath = path.resolve(process.cwd(), 'src/assets/images', safeFile);
    if (fullPath.startsWith(path.resolve(process.cwd(), 'src/assets/images')) && fs.existsSync(fullPath)) {
      const buf = fs.readFileSync(fullPath);
      const ext = path.extname(safeFile).toLowerCase();
      const mime =
        ext === '.png'
          ? 'image/png'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.gif'
              ? 'image/gif'
              : 'image/jpeg';
      return `data:${mime};base64,${buf.toString('base64')}`;
    }
    return null;
  }

  if (trimmed.startsWith('/api/media/')) {
    const id = trimmed.slice('/api/media/'.length).split('.')[0];
    const item = uploadedMediaMap.get(id) ?? loadUploadedMediaFromDisk(id);
    if (item) {
      uploadedMediaMap.set(id, item);
      return `data:${item.mime};base64,${item.data.toString('base64')}`;
    }
    return null;
  }

  const safeUrl = await validatePublicMediaUrl(trimmed);
  if (!safeUrl) {
    return null;
  }

  try {
    const res = await fetchWithSafeRedirects(safeUrl, {
      'User-Agent': DISCORD_DESKTOP_UA,
      Accept: 'image/jpeg,image/png,image/gif;q=0.9,image/webp;q=0.4,*/*;q=0.1',
    });
    if (!res || !res.ok) return null;
    const rawMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 6 * 1024 * 1024) {
      return null;
    }
    const buf = Buffer.from(arrayBuf);
    const detectedMime = detectImageMimeFromBuffer(buf);
    const mime =
      detectedMime ??
      (rawMime.startsWith('image/') && !rawMime.includes('svg')
        ? rawMime === 'image/jpg'
          ? 'image/jpeg'
          : rawMime
        : safeUrl.toLowerCase().includes('.gif')
          ? 'image/gif'
          : safeUrl.toLowerCase().includes('.png')
            ? 'image/png'
            : safeUrl.toLowerCase().includes('.webp')
              ? 'image/webp'
              : 'image/jpeg');
    if (mime === 'image/webp' || mime === 'image/avif') {
      // Discord avatar/banner PATCH endpoints reject WebP & AVIF with 400 Invalid Form Body
      return null;
    }
    return `data:${mime};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

function isBlockedIpAddress(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (version === 6) {
    const normalized = ip.toLowerCase();
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      return isBlockedIpAddress(normalized.slice(7));
    }
    return false;
  }
  return true;
}

async function validatePublicMediaUrl(rawUrl: string): Promise<string | null> {
  const safe = sanitizeHttpUrl(rawUrl);
  if (!safe.startsWith('http://') && !safe.startsWith('https://')) return null;
  try {
    const parsed = new URL(safe);
    const hostname = parsed.hostname.trim().toLowerCase().replace(/^\[(.*)\]$/, '$1');
    if (
      !hostname ||
      hostname === 'localhost' ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      hostname.endsWith('.localhost')
    ) {
      return null;
    }
    if (net.isIP(hostname) !== 0) {
      return isBlockedIpAddress(hostname) ? null : parsed.toString();
    }
    const resolved = await dns.lookup(hostname, { all: true, verbatim: true }).catch(() => []);
    if (!resolved || resolved.length === 0) return null;
    if (resolved.some((addr) => isBlockedIpAddress(addr.address))) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

async function fetchWithSafeRedirects(
  initialUrl: string,
  headers: Record<string, string>,
  maxHops = 3
): Promise<globalThis.Response | null> {
  let currentUrl: string | null = await validatePublicMediaUrl(initialUrl);
  for (let hop = 0; hop <= maxHops && currentUrl; hop++) {
    const res = await fetch(currentUrl, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(8000),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) return null;
      const nextAbsolute = new URL(location, currentUrl).toString();
      currentUrl = await validatePublicMediaUrl(nextAbsolute);
      continue;
    }
    return res;
  }
  return null;
}

function detectImageMimeFromBuffer(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif';
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

async function createAndStoreProfileBackup(
  session: ServerSession,
  account: AccountRuntime,
  label: string
): Promise<ProfileBackupRecord> {
  const prof = account.summary.profile;
  const avatarUrl = prof?.avatarUrl ?? account.summary.avatarUrl ?? null;
  const bannerUrl = prof?.bannerUrl ?? null;
  const [avatarDataUri, bannerDataUri] = await Promise.all([
    avatarUrl ? resolveImageSourceToDataUri(avatarUrl) : Promise.resolve(null),
    bannerUrl ? resolveImageSourceToDataUri(bannerUrl) : Promise.resolve(null),
  ]);

  const record: ProfileBackupRecord = {
    id: crypto.randomUUID(),
    accountId: account.id,
    label,
    globalName: prof?.globalName ?? account.summary.globalName ?? account.summary.username,
    bio: prof?.bio ?? '',
    accentColor: prof?.accentColor ?? null,
    avatarUrl,
    bannerUrl,
    avatarDataUri,
    bannerDataUri,
    canRestoreAvatar: Boolean(avatarDataUri),
    canRestoreBanner: Boolean(bannerDataUri),
    savedAt: new Date().toISOString(),
  };

  const existing = loadProfileBackupsForOwnerAccount(session.ownerKey, account.id);
  const nextList = [record, ...existing].slice(0, 5);
  saveProfileBackupsForOwnerAccount(session.ownerKey, account.id, nextList);
  account.summary.profileBackups = toBackupSummaries(nextList);
  return record;
}

async function fetchDiscordProfileAndBadges(
  session: ServerSession,
  account: AccountRuntime,
  preloadedMe?: {
    id: string;
    username: string;
    global_name?: string | null;
    avatar?: string | null;
    banner?: string | null;
    accent_color?: number | null;
    bio?: string | null;
    public_flags?: number;
    flags?: number;
    premium_type?: number;
  }
): Promise<DiscordProfileInfo | null> {
  if (Date.now() < account.rateLimitedUntilMs) {
    return account.summary.profile ?? null;
  }

  try {
    let me = preloadedMe;
    if (!me) {
      const meRes = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V10}/users/@me`,
        { signal: AbortSignal.timeout(7000) },
        'جلب البروفايل'
      );
      if (!meRes.ok) return account.summary.profile ?? null;
      me = (await meRes.json()) as typeof preloadedMe;
    }
    if (!me) return account.summary.profile ?? null;

    interface RawDiscordProfilePayload {
      user_profile?: { bio?: string | null; banner?: string | null; accent_color?: number | null };
      badges?: Array<{ id?: string; description?: string; icon?: string; link?: string }>;
      guild_badges?: Array<{ id?: string; description?: string; icon?: string; link?: string }>;
      premium_type?: number;
      premium_since?: string | null;
      premium_guild_since?: string | null;
      legacy_username?: string | null;
      user?: {
        public_flags?: number;
        flags?: number;
        banner?: string | null;
        accent_color?: number | null;
        bio?: string | null;
      };
    }
    let profileData: RawDiscordProfilePayload | null = null;
    let profileFetchWarning: string | null = null;

    // Single gentle request to /profile with mutual fields disabled so Discord responds fast without burst pressure
    try {
      const profRes = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/${account.id}/profile?with_mutual_guilds=false&with_mutual_friends=false&with_mutual_friends_count=false`,
        { signal: AbortSignal.timeout(8000) },
        'جلب الشارات'
      );
      if (profRes.status === 429) {
        profileFetchWarning = 'تم تفعيل تهدئة مؤقتة عند جلب الشارات من ديسكورد.';
      } else if (profRes.ok) {
        profileData = (await profRes.json()) as RawDiscordProfilePayload;
        profileFetchWarning = null;
      } else {
        profileFetchWarning = `استجابة ديسكورد عند جلب الشارات: HTTP ${profRes.status}`;
      }
    } catch {
      profileFetchWarning = 'انتهت مهلة الاتصال بسيرفر ديسكورد عند جلب الشارات التفصيلية.';
    }

    const mergedBadgesMap = new Map<string, DiscordBadgeInfo>();
    const hasAuthoritativeProfileBadges = Boolean(profileData && Array.isArray(profileData.badges));

    if (hasAuthoritativeProfileBadges) {
      // Strictly trust Discord's live /profile badges + guild_badges (zero guessed/fabricated badges)
      const rawBadgeArrays = [
        ...(Array.isArray(profileData?.badges) ? profileData.badges : []),
        ...(Array.isArray(profileData?.guild_badges) ? profileData.guild_badges : []),
      ];
      for (const b of rawBadgeArrays) {
        if (!b || !b.id) continue;
        const iconHash = typeof b.icon === 'string' && /^[a-zA-Z0-9_-]+$/.test(b.icon) ? b.icon : null;
        mergedBadgesMap.set(b.id, {
          id: b.id,
          description: b.description || b.id,
          iconUrl: iconHash ? `https://cdn.discordapp.com/badge-icons/${iconHash}.png` : null,
          link: b.link ?? null,
        });
      }
    } else {
      // Only fallback to public_flags + verified premium_type if /profile endpoint failed
      const publicFlags = Number(me.public_flags) || 0;
      const premValFallback = Number(me.premium_type ?? 0);
      for (const decoded of decodeDiscordPublicFlagsBadges(publicFlags, premValFallback)) {
        if (!mergedBadgesMap.has(decoded.id)) {
          mergedBadgesMap.set(decoded.id, decoded);
        }
      }
    }

    const premVal = Number(profileData?.premium_type ?? me.premium_type ?? 0);

    const bannerHash = profileData?.user_profile?.banner ?? profileData?.user?.banner ?? me.banner;
    const bannerUrl =
      bannerHash && /^[a-zA-Z0-9_-]+$/.test(bannerHash)
        ? `https://cdn.discordapp.com/banners/${me.id}/${bannerHash}.${
            bannerHash.startsWith('a_') ? 'gif' : 'png'
          }?size=600`
        : null;

    const avatarUrl =
      me.avatar && /^[a-zA-Z0-9_-]+$/.test(me.avatar)
        ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.${
            me.avatar.startsWith('a_') ? 'gif' : 'png'
          }?size=256`
        : account.summary.avatarUrl;

    const rawAccent =
      profileData?.user_profile?.accent_color ??
      profileData?.user?.accent_color ??
      me.accent_color;
    const accentColor =
      typeof rawAccent === 'number' && Number.isFinite(rawAccent)
        ? `#${rawAccent.toString(16).padStart(6, '0')}`
        : null;

    const profile: DiscordProfileInfo = {
      id: me.id,
      username: me.username,
      globalName: me.global_name ?? me.username,
      bio: profileData?.user_profile?.bio ?? profileData?.user?.bio ?? me.bio ?? '',
      avatarUrl,
      bannerUrl,
      accentColor,
      premiumType: premVal,
      badges: Array.from(mergedBadgesMap.values()),
      fetchedAt: new Date().toISOString(),
      profileFetchWarning,
    };

    account.summary.avatarUrl = avatarUrl;
    account.summary.globalName = profile.globalName;
    account.summary.profile = profile;
    const ownerBackups = loadProfileBackupsForOwnerAccount(session.ownerKey, account.id);
    account.summary.profileBackups = toBackupSummaries(ownerBackups);
    syncAccountsArray(session);
    return profile;
  } catch {
    return account.summary.profile ?? null;
  }
}

async function getDetectableGames(): Promise<DetectableGame[]> {
  const now = Date.now();
  if (cachedDetectableGames.length > 0 && now - cachedGamesAt < 3600_000) {
    return cachedDetectableGames;
  }

  try {
    const res = await fetch(`${DISCORD_API_V10}/applications/detectable`, {
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const raw = (await res.json()) as Array<{
        id?: string;
        name?: string;
        icon?: string | null;
        icon_hash?: string | null;
        cover_image_hash?: string | null;
      }>;
      cachedDetectableGames = raw
        .filter((g) => typeof g.id === 'string' && typeof g.name === 'string')
        .map((g) => {
          const iconHash = g.icon_hash || g.icon;
          const coverHash = g.cover_image_hash;
          return {
            id: g.id!,
            name: g.name!,
            iconUrl:
              iconHash && /^[a-zA-Z0-9_-]+$/.test(iconHash)
                ? `https://cdn.discordapp.com/app-icons/${g.id!}/${iconHash}.png?size=256`
                : null,
            coverUrl:
              coverHash && /^[a-zA-Z0-9_-]+$/.test(coverHash)
                ? `https://cdn.discordapp.com/app-icons/${g.id!}/${coverHash}.png?size=1024`
                : null,
          };
        });
      cachedGamesAt = now;
      return cachedDetectableGames;
    }
  } catch {
    // Fallback list below
  }

  return [
    { id: '700136079562375258', name: 'VALORANT', iconUrl: null },
    { id: '432980957394370572', name: 'Fortnite', iconUrl: null },
    { id: '356875221078245376', name: 'Minecraft', iconUrl: null },
    { id: '401518684763586560', name: 'League of Legends', iconUrl: null },
    { id: '1124381762939273236', name: 'Counter-Strike 2', iconUrl: null },
    { id: '363445589247131648', name: 'Grand Theft Auto V', iconUrl: null },
    { id: '363414141800742912', name: 'ROBLOX', iconUrl: null },
    { id: '1227687020969234532', name: 'Marvel Rivals', iconUrl: null },
  ];
}

async function autoScanAndSolveAccountQuests(
  session: ServerSession,
  account: AccountRuntime
) {
  if (account.questScanInFlight || Date.now() < account.rateLimitedUntilMs) {
    return;
  }
  account.questScanInFlight = true;
  try {
    const prevIds = new Set(account.summary.quests.map((q) => q.id));
    const quests = await fetchRealQuests(session, account);
    session.state.lastAutoQuestScanAt = new Date().toISOString();
    session.state.nextAutoQuestScanAt = new Date(Date.now() + 30_000).toISOString();

    const includeDesktop = Boolean(session.state.includeDesktopPlayInAutoSolve);
    const cooldownIds = getActiveQuestCooldownIds(account);
    const eligibleQuests = quests.filter(
      (q) => isQuestAutoSolveEligible(q.type, includeDesktop) && !cooldownIds.has(q.id)
    );
    const newQuests = eligibleQuests.filter((q) => !prevIds.has(q.id) && q.status === 'available');
    const availableQuests = eligibleQuests.filter((q) => q.status === 'available');
    const runningQuests = eligibleQuests.filter((q) => q.status === 'running');

    if (
      session.state.autoSolveNewQuests &&
      availableQuests.length > 0 &&
      (!session.state.safeQuestMode || runningQuests.length === 0)
    ) {
      account.summary.quests = startAllIncompleteQuests(
        account.summary.quests,
        session.state.safeQuestMode,
        includeDesktop,
        cooldownIds
      );
      syncAccountsArray(session);
      syncAccountPresence(session, account);

      const startedList = account.summary.quests.filter((q) => q.status === 'running');
      for (const q of startedList) {
        if (!account.nextQuestTickAt.has(q.id) || (account.nextQuestTickAt.get(q.id) ?? 0) === 0) {
          account.nextQuestTickAt.set(q.id, 0);
          void sendRealQuestTick(session, account, q);
        }
      }

      if (newQuests.length > 0) {
        addLog(
          session,
          'quests',
          `رصد الفحص التلقائي (${newQuests.length}) مهمة جديدة على (${account.summary.username}) وبدأ حلّها تلقائياً!`,
          'success'
        );
        void dispatchWebhookAlert(
          session,
          'newQuest',
          `رصد ${newQuests.length} مهمة ديسكورد جديدة`,
          `تم رصد المهام الجديدة على حساب **${account.summary.username}**: ${newQuests.map((q) => q.title).join('، ')}`,
          0x3b82f6
        );
      } else {
        addLog(
          session,
          'quests',
          `بدأ الحل التلقائي للمهام المتاحة على (${account.summary.username}).`,
          'info'
        );
      }
    }
  } catch {
    // Keep silent on transient auto-scan failures
  } finally {
    account.questScanInFlight = false;
  }
}

async function connectDiscordAccountToSession(
  session: ServerSession,
  rawToken: string,
  options?: { skipVaultSave?: boolean; preserveSelection?: boolean; silentLog?: boolean }
): Promise<
  | { ok: true; account: AccountRuntime }
  | { ok: false; status: number; invalidToken: boolean; error: string }
> {
  const cleanToken = rawToken.trim().replace(/^"(.*)"$/, '$1');
  const check = validateDiscordTokenFormat(cleanToken, 'user');
  if (!check.valid) {
    return {
      ok: false,
      status: 400,
      invalidToken: true,
      error: check.reason ?? 'صيغة التوكن غير صالحة.',
    };
  }

  try {
    const headers = await buildDiscordUserHeaders(cleanToken);
    const userRes = await fetch(`${DISCORD_API_V10}/users/@me`, {
      headers,
      signal: AbortSignal.timeout(9000),
    });
    if (userRes.status === 401 || userRes.status === 403) {
      return {
        ok: false,
        status: 401,
        invalidToken: true,
        error: 'رفضت خوادم ديسكورد هذا التوكن. تأكد من نسخه بشكل صحيح وأنه ما زال صالحاً.',
      };
    }
    if (!userRes.ok) {
      return {
        ok: false,
        status: 502,
        invalidToken: false,
        error: `استجابة غير متوقعة من ديسكورد (HTTP ${userRes.status}).`,
      };
    }

    const user = (await userRes.json()) as {
      id: string;
      username: string;
      global_name?: string | null;
      avatar?: string | null;
      banner?: string | null;
      accent_color?: number | null;
      bio?: string | null;
      public_flags?: number;
      flags?: number;
      premium_type?: number;
    };

    const existing = session.accounts.get(user.id);
    if (existing) {
      closeVoiceWebSocket(existing.voice, true);
      closeGatewayHandle(existing.gw, true);
    }

    const avatarUrl =
      user.avatar && /^[a-zA-Z0-9_-]+$/.test(user.avatar)
        ? `https://cdn.discordapp.com/avatars/${user.id}/${user.avatar}.png`
        : null;

    const summary: ManagedAccountSummary = {
      id: user.id,
      username: user.username,
      globalName: user.global_name ?? user.username,
      avatarUrl,
      gatewayStatus: 'connecting',
      gatewayConnectedSince: null,
      gatewayPingMs: null,
      gatewayReconnectCount: existing?.summary.gatewayReconnectCount ?? 0,
      lastHeartbeatAckAt: null,
      guilds: existing?.summary.guilds ?? [],
      quests: existing?.summary.quests ?? [],
      expiredHiddenCount: existing?.summary.expiredHiddenCount ?? 0,
      lastQuestsSyncAt: existing?.summary.lastQuestsSyncAt ?? null,
      lastQuestsError: null,
      rateLimitedUntil: null,
      safePacingActive: Boolean(session.state.safeQuestMode),
      voiceConnected: existing?.summary.voiceConnected ?? false,
      voiceWsConnected: false,
      voiceReconnectCount: existing?.summary.voiceReconnectCount ?? 0,
      voiceGuildId: existing?.summary.voiceGuildId ?? null,
      voiceChannelId: existing?.summary.voiceChannelId ?? null,
      isStreaming: existing?.summary.isStreaming ?? false,
    };

    const runtime: AccountRuntime = {
      id: user.id,
      token: cleanToken,
      gw: createGatewayHandle(),
      voice: createVoiceGatewayHandle(),
      summary,
      nextQuestTickAt: existing?.nextQuestTickAt ?? new Map(),
      questCooldownUntilMs: existing?.questCooldownUntilMs ?? new Map(),
      lastQuestErrorById: existing?.lastQuestErrorById ?? new Map(),
      nextAutoQueueAt: existing?.nextAutoQueueAt ?? 0,
      rateLimitedUntilMs: existing?.rateLimitedUntilMs ?? 0,
      lastQuestsFetchMs: existing?.lastQuestsFetchMs ?? 0,
      lastRestRequestAtMs: Date.now(),
      restQueueTail: Promise.resolve(),
      questScanInFlight: false,
      lastPresenceSignature: '',
      lastSettingsSignature: '',
      lastSettingsSyncAt: 0,
      presenceResyncTimer: null,
    };

    session.accounts.set(user.id, runtime);
    if (!session.state.primaryAccountId) {
      session.state.primaryAccountId = user.id;
    }
    if (!options?.preserveSelection || !session.state.selectedAccountId) {
      session.state.selectedAccountId = user.id;
    }

    if (session.ownerKey && !options?.skipVaultSave) {
      saveOwnerAccountToken(session.ownerKey, user.id, cleanToken);
    }

    syncAccountsArray(session);
    connectAccountGateway(session, runtime, false);

    // Gentle pacing before initial REST sync so Discord never flags rapid cloud bursts
    await new Promise((r) => setTimeout(r, options?.silentLog ? 350 : 650));

    try {
      const quests = await fetchRealQuests(session, runtime);
      if (!options?.silentLog) {
        const incompleteCount = quests.filter((q) => q.status !== 'completed').length;
        const completedCount = quests.filter((q) => q.status === 'completed').length;
        addLog(
          session,
          'quests',
          `تم ربط حساب (${user.username}) وجلب ${quests.length} مهمة نشطة (${incompleteCount} غير منجزة · ${completedCount} منجزة).`,
          'success'
        );
      }
    } catch (err) {
      if (!options?.silentLog) {
        addLog(
          session,
          'quests',
          err instanceof Error ? err.message : `تعذر جلب مهام حساب (${user.username}).`,
          'warning'
        );
      }
    }

    await fetchDiscordProfileAndBadges(session, runtime, user);
    syncAccountsArray(session);
    persistSessionPreferences(session);
    return { ok: true, account: runtime };
  } catch {
    return {
      ok: false,
      status: 502,
      invalidToken: false,
      error: 'تعذر الاتصال بخوادم ديسكورد حالياً.',
    };
  }
}

async function connectBotTokenToSession(
  session: ServerSession,
  rawToken: string,
  options?: { skipVaultSave?: boolean }
): Promise<
  | { ok: true }
  | { ok: false; status: number; invalidToken: boolean; error: string }
> {
  const cleanToken = rawToken.trim();
  const check = validateDiscordTokenFormat(cleanToken, 'bot');
  if (!check.valid) {
    return {
      ok: false,
      status: 400,
      invalidToken: true,
      error: check.reason ?? 'صيغة توكن البوت غير صالحة.',
    };
  }

  try {
    const userRes = await fetch(`${DISCORD_API_V10}/users/@me`, {
      headers: { Authorization: `Bot ${cleanToken}` },
      signal: AbortSignal.timeout(9000),
    });
    if (userRes.status === 401 || userRes.status === 403) {
      return {
        ok: false,
        status: 401,
        invalidToken: true,
        error: 'رفضت خوادم ديسكورد توكن البوت.',
      };
    }
    if (!userRes.ok) {
      return {
        ok: false,
        status: 502,
        invalidToken: false,
        error: 'تعذر التحقق من توكن البوت حالياً.',
      };
    }
    const botUser = (await userRes.json()) as { id?: string; username?: string };
    session.botToken = cleanToken;
    session.botUserId = botUser.id && validateSnowflake(botUser.id) ? botUser.id : null;
    session.state.bot.connected = true;
    session.state.bot.username = botUser.username ?? 'Watcher Bot';
    session.state.bot.guilds = [];

    if (session.ownerKey && !options?.skipVaultSave) {
      saveOwnerBotToken(session.ownerKey, cleanToken);
    }
    connectBotGateway(session, cleanToken, false);
    persistSessionPreferences(session);
    return { ok: true };
  } catch {
    return {
      ok: false,
      status: 502,
      invalidToken: false,
      error: 'تعذر الوصول إلى خوادم ديسكورد.',
    };
  }
}

async function restoreOwnerVaultIntoSession(session: ServerSession): Promise<void> {
  if (!session.ownerKey || session.vaultRestored) return;
  if (session.vaultRestorePromise) {
    await session.vaultRestorePromise;
    return;
  }

  session.vaultRestorePromise = (async () => {
    const ownerKey = session.ownerKey;
    if (!ownerKey) return;
    try {
      const savedPrefs = loadOwnerPreferences(ownerKey);
      const savedAccounts = loadOwnerAccountTokens(ownerKey);
      const savedBotToken = loadOwnerBotToken(ownerKey);

      let transientFailure = false;
      if (savedAccounts.length > 0) {
        let restoredCount = 0;
        for (let i = 0; i < savedAccounts.length; i += 1) {
          const item = savedAccounts[i];
          if (session.accounts.has(item.discordId)) continue;
          if (i > 0) {
            await new Promise((r) => setTimeout(r, 450));
          }
          const res = await connectDiscordAccountToSession(session, item.token, {
            skipVaultSave: true,
            preserveSelection: true,
            silentLog: true,
          });
          if (res.ok) {
            restoredCount += 1;
          } else if (res.invalidToken) {
            removeOwnerAccountToken(ownerKey, item.discordId);
          } else {
            transientFailure = true;
          }
        }
        if (savedPrefs.primaryAccountId && session.accounts.has(savedPrefs.primaryAccountId)) {
          session.state.primaryAccountId = savedPrefs.primaryAccountId;
        }
        if (savedPrefs.selectedAccountId && session.accounts.has(savedPrefs.selectedAccountId)) {
          session.state.selectedAccountId = savedPrefs.selectedAccountId;
        }
        if (restoredCount > 0) {
          addLog(
            session,
            'bot',
            `تمت استعادة ${restoredCount} حساب ديسكورد محفوظ من الخزنة المشفرة وتشغيل اتصال 24/7 تلقائياً.`,
            'success'
          );
        }
      }

      if (savedBotToken && !session.botToken) {
        const botRes = await connectBotTokenToSession(session, savedBotToken, {
          skipVaultSave: true,
        });
        if (!botRes.ok && botRes.invalidToken) {
          saveOwnerBotToken(ownerKey, null);
        } else if (!botRes.ok) {
          transientFailure = true;
        }
      }

      syncAccountsArray(session);
      syncSecurityMeta(session);
      // Do not permanently lock vaultRestored if transient Discord/network errors prevented restoring any saved tokens
      session.vaultRestored = !transientFailure;
    } finally {
      session.vaultRestorePromise = null;
    }
  })();

  await session.vaultRestorePromise;
}

async function sendScheduledDiscordMessage(
  session: ServerSession,
  task: ScheduledMessageTask
): Promise<{ ok: boolean; error?: string }> {
  const account = session.accounts.get(task.accountId) ?? getSelectedAccount(session);
  if (!account) {
    return { ok: false, error: 'الحساب المحدد غير متصل.' };
  }
  if (Date.now() < account.rateLimitedUntilMs) {
    return { ok: false, error: 'الحساب في فترة حماية مؤقتة.' };
  }
  const cleanText = task.content.trim().slice(0, 1500);
  if (!cleanText || !validateSnowflake(task.channelId)) {
    return { ok: false, error: 'محتوى الرسالة أو معرف القناة غير صالح.' };
  }
  try {
    const res = await fetch(`${DISCORD_API_V9}/channels/${task.channelId}/messages`, {
      method: 'POST',
      headers: await buildDiscordUserHeaders(account.token),
      body: JSON.stringify({ content: cleanText }),
      signal: AbortSignal.timeout(7000),
    });
    if (res.status === 429) {
      const rate = (await res.json().catch(() => ({}))) as { retry_after?: number };
      triggerAccountRateLimit(session, account, Number(rate.retry_after) || 20, 'إرسال الرسالة المجدولة');
      return { ok: false, error: 'تم إبطاء الإرسال تلقائياً لحماية الحساب.' };
    }
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      return { ok: false, error: `رفض ديسكورد (${res.status}): ${errBody.slice(0, 80) || 'تحقق من الصلاحية'}` };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'تعذر الوصول إلى قناة ديسكورد.' };
  }
}

async function bootSavedWorkspaces(): Promise<void> {
  const owners = listSavedOwnerWorkspaces();
  if (owners.length === 0) return;
  for (const entry of owners) {
    const existing = ownerSessions.get(entry.ownerKey) ?? createSession(entry.ownerKey);
    await restoreOwnerVaultIntoSession(existing).catch(() => undefined);
  }
}

// 2-minute server self keep-alive loop against persisted public origin + local loopback
setInterval(() => {
  const origin = persistedPublicOrigin || process.env.APP_URL?.trim() || null;
  lastSelfPingAtIso = new Date().toISOString();
  if (origin && /^https?:\/\//i.test(origin)) {
    void fetch(`${origin.replace(/\/+$/, '')}/api/uptime/ping`, {
      headers: { 'User-Agent': 'Damnit-SelfKeepAlive/1.0' },
      signal: AbortSignal.timeout(4500),
    }).catch(() => undefined);
  }
}, 120_000);

// 1-second scheduler for multi-account Safe Quests, 30s Auto-Quest Watcher, 24/7 Presence Keep-Alive, & Voice Rooms
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    const hasPersistentActivity =
      session.accounts.size > 0 ||
      Boolean(session.botToken) ||
      session.state.presence.active ||
      session.state.voiceSession.connected ||
      Object.values(session.state.accountVoiceConfigs).some((c) => c.enabled) ||
      Boolean(session.state.scheduledMessages?.some((t) => t.enabled));

    if (!hasPersistentActivity && now - session.lastSeenAt > 12 * 3600 * 1000) {
      for (const acc of session.accounts.values()) {
        closeVoiceWebSocket(acc.voice, true);
        closeGatewayHandle(acc.gw, true);
      }
      closeVoiceWebSocket(session.botVoice, true);
      closeGatewayHandle(session.botGw, true);
      sessions.delete(id);
      if (session.ownerKey && ownerSessions.get(session.ownerKey)?.id === id) {
        ownerSessions.delete(session.ownerKey);
      }
      continue;
    }

    // Auto-Rotator for Custom Status (24/7 server-side rotation)
    const rotatorRes = advanceStatusRotatorIfNeeded(session.state.statusRotator, now);
    if (rotatorRes.updated && rotatorRes.rotator && rotatorRes.activeItem) {
      session.state.statusRotator = rotatorRes.rotator;
      session.state.presence.active = true;
      session.state.presence.customStatusEmoji = rotatorRes.activeItem.emoji;
      session.state.presence.customStatusText = rotatorRes.activeItem.text;
      persistSessionPreferences(session);
      syncAllAccountsPresence(session);
      addLog(
        session,
        'presence',
        `تدوير الحالة التلقائي: ${[rotatorRes.activeItem.emoji, rotatorRes.activeItem.text].filter(Boolean).join(' ')}`,
        'info'
      );
    }

    // Auto-advance Watching Episodes & Listening Tracks when real duration completes
    if (session.state.presence.active && Array.isArray(session.state.presence.activities)) {
      const fallbackStart = session.state.presence.startedAt
        ? Date.parse(session.state.presence.startedAt)
        : now;
      const safeFallback = Number.isFinite(fallbackStart) ? fallbackStart : now;
      let anyQueueAdvanced = false;
      const updatedItems: ActivityItem[] = [];

      session.state.presence.activities = session.state.presence.activities.map((item) => {
        const res = advanceActivityQueueIfNeeded(item, now, safeFallback);
        if (res.updated) {
          anyQueueAdvanced = true;
          updatedItems.push(res.item);
          if (res.logMessage) {
            addLog(session, 'presence', res.logMessage, 'info');
          }
          return res.item;
        }
        return item;
      });

      if (anyQueueAdvanced) {
        persistSessionPreferences(session);
        const sel = getSelectedAccount(session);
        if (sel) {
          void resolveExternalAssetsForActivities(
            sel.token,
            updatedItems,
            session.botUserId,
            session.lastPublicOrigin
          ).then(() => {
            syncAllAccountsPresence(session);
          }).catch(() => {
            syncAllAccountsPresence(session);
          });
        } else {
          syncAllAccountsPresence(session);
        }
      }
    }

    let earliestNextScan = Number.POSITIVE_INFINITY;
    const includeDesktop = Boolean(session.state.includeDesktopPlayInAutoSolve);

    // Self-heal Watcher Bot Gateway if stalled or dropped
    if (
      session.botToken &&
      session.botGw.lastCloseCode !== 4004 &&
      !session.botGw.intentionalClose &&
      !session.botGw.reconnectTimer
    ) {
      const botStuckConnecting =
        session.state.bot.gatewayStatus === 'connecting' &&
        (!session.botGw.ws ||
          (session.botGw.ws.readyState !== WebSocket.OPEN && session.botGw.ws.readyState !== WebSocket.CONNECTING) ||
          now - session.botGw.connectingStartedAt > 25_000);
      const botDropped =
        (session.state.bot.gatewayStatus === 'ready' && (!session.botGw.ws || session.botGw.ws.readyState !== WebSocket.OPEN)) ||
        (session.state.bot.gatewayStatus === 'disconnected' && !session.botGw.ws);
      if (botDropped || botStuckConnecting) {
        connectBotGateway(session, session.botToken, !botStuckConnecting);
      }
    }

    let accountIndex = 0;
    for (const account of session.accounts.values()) {
      const idx = accountIndex;
      accountIndex += 1;
      if (account.rateLimitedUntilMs > 0 && now >= account.rateLimitedUntilMs) {
        account.rateLimitedUntilMs = 0;
        account.summary.rateLimitedUntil = null;
      }

      // Self-heal gateway if socket closed silently, dropped, or stuck in 'connecting' > 25s
      if (
        account.gw.lastCloseCode !== 4004 &&
        !account.gw.intentionalClose &&
        !account.gw.reconnectTimer
      ) {
        const stuckConnecting =
          account.summary.gatewayStatus === 'connecting' &&
          (!account.gw.ws ||
            (account.gw.ws.readyState !== WebSocket.OPEN && account.gw.ws.readyState !== WebSocket.CONNECTING) ||
            now - account.gw.connectingStartedAt > 25_000);
        const readyOrDisconnectedDrop =
          (account.summary.gatewayStatus === 'ready' && (!account.gw.ws || account.gw.ws.readyState !== WebSocket.OPEN)) ||
          (account.summary.gatewayStatus === 'disconnected' && !account.gw.ws);

        if (readyOrDisconnectedDrop || stuckConnecting) {
          connectAccountGateway(session, account, !stuckConnecting);
        }
      }

      if (now < account.rateLimitedUntilMs) {
        continue;
      }

      // Per-account voice streaming timer tick
      if (account.summary.voiceConnected && account.summary.isStreaming) {
        account.summary.voiceStreamDurationSeconds =
          (account.summary.voiceStreamDurationSeconds ?? 0) + 1;
      }

      // Staggered Safe Auto Quest Watcher & Solver (~35s-42s per account so multiple accounts never burst together)
      if (session.state.autoSolveNewQuests) {
        const staggerMs = 35_000 + Math.min(idx, 6) * 3000;
        const nextScanAt = account.lastQuestsFetchMs + staggerMs;
        if (nextScanAt < earliestNextScan) {
          earliestNextScan = nextScanAt;
        }
        if (!account.questScanInFlight && now >= nextScanAt) {
          void autoScanAndSolveAccountQuests(session, account);
        }
      }

      // Voice AFK Watchdog: ensure accounts expected inside a voice room NEVER silently drop out (every 20s)
      if (
        account.summary.gatewayStatus === 'ready' &&
        account.voice.expectedGuildId &&
        account.voice.expectedChannelId &&
        now - account.voice.lastVerifyAt >= 20_000
      ) {
        account.voice.lastVerifyAt = now;
        if (
          account.voice.actualChannelId !== account.voice.expectedChannelId ||
          !account.voice.voiceWsConnected
        ) {
          const sameChannelButNoWs =
            account.voice.actualChannelId === account.voice.expectedChannelId &&
            !account.voice.voiceWsConnected;
          const disconnectedDuration = account.voice.voiceWsDisconnectedAt
            ? now - account.voice.voiceWsDisconnectedAt
            : 0;
          if (
            sameChannelButNoWs &&
            disconnectedDuration >= 25_000 &&
            now - account.voice.voiceRejoinCycleAt >= 30_000
          ) {
            // Gateway thinks user is still in same room while Voice WS is dead -> cycle OP 4 null -> rejoin
            account.voice.voiceRejoinCycleAt = now;
            sendGatewayPayload(account.gw, 4, {
              guild_id: account.voice.expectedGuildId,
              channel_id: null,
              self_mute: true,
              self_deaf: true,
            });
            setTimeout(() => {
              if (account.voice.expectedGuildId && account.voice.expectedChannelId) {
                account.voice.lastJoinSignature = '';
                syncVoiceAndStreamGateway(session);
              }
            }, 700);
          } else {
            account.voice.lastJoinSignature = '';
            syncVoiceAndStreamGateway(session);
          }
        }
      }

      // Scheduled Presence Window Transition Check + 24/7 Dual Online Keep-Alive Rebroadcast via Gateway OP 3 (every 45s)
      if (account.summary.gatewayStatus === 'ready') {
        const effPresence = getEffectiveAccountPresence(session, account.id);
        const nextSig = computePresenceSignature(session, account, now);
        const keepAliveDue =
          (effPresence.active || effPresence.keepAlive247 !== false) &&
          now - account.gw.lastPresenceKeepAliveAt >= 45_000;

        if (nextSig !== account.lastPresenceSignature) {
          syncAccountPresence(session, account);
          if (effPresence.active) {
            const activeItems = resolveActiveScheduledActivities(effPresence, now);
            if (activeItems.length > 0) {
              addLog(
                session,
                'presence',
                `تحوّلت الحالة المجدولة تلقائياً إلى «${activeItems[0].name}» (${account.summary.username}).`,
                'info'
              );
            } else {
              addLog(
                session,
                'presence',
                `انتهى وقت الحالة المجدولة على (${account.summary.username}) بانتظار الموعد التالي.`,
                'info'
              );
            }
          }
        } else if (keepAliveDue) {
          syncAccountPresence(session, account);
        }
      }

      const runningQuests = account.summary.quests.filter((q) => q.status === 'running');

      // Sequential anti-ban auto-queue progression
      if (
        session.state.safeQuestMode &&
        runningQuests.length === 0 &&
        account.nextAutoQueueAt > 0 &&
        now >= account.nextAutoQueueAt
      ) {
        account.nextAutoQueueAt = 0;
        const cooldownIds = getActiveQuestCooldownIds(account, now);
        const nextAvail = pickNextEligibleAutoQuest(
          account.summary.quests,
          includeDesktop,
          cooldownIds
        );
        if (nextAvail) {
          nextAvail.status = 'running';
          nextAvail.lastError = null;
          syncAccountPresence(session, account);
          account.nextQuestTickAt.set(nextAvail.id, 0);
          addLog(
            session,
            'quests',
            `بدأت المهمة التالية في الطابور الآمن: «${nextAvail.title}» (${account.summary.username}).`,
            'info'
          );
        }
      }

      for (const quest of runningQuests) {
        const nextAt = account.nextQuestTickAt.get(quest.id) ?? 0;
        if (now >= nextAt) {
          account.nextQuestTickAt.set(quest.id, now + 35_000); // guard against concurrent overlap
          void sendRealQuestTick(session, account, quest);
        }
      }
    }

    if (session.state.autoSolveNewQuests && Number.isFinite(earliestNextScan)) {
      session.state.nextAutoQuestScanAt = new Date(Math.max(now, earliestNextScan)).toISOString();
    } else if (!session.state.autoSolveNewQuests) {
      session.state.nextAutoQuestScanAt = null;
    }

    if (session.state.voiceSession.connected) {
      const activeWatchers = session.state.voiceConfig.watchStreamAccountIds.filter(
        (accId) => accId !== session.state.selectedAccountId && session.accounts.has(accId)
      ).length;
      const watcherActive = session.state.bot.connected || activeWatchers > 0;
      session.state.voiceSession = tickVoiceSession(
        session.state.voiceSession,
        session.state.voiceConfig,
        1,
        new Date().toISOString(),
        watcherActive
      );
      if (watcherActive && activeWatchers > 0 && session.state.voiceSession.isStreaming) {
        session.state.voiceSession.viewerCount = activeWatchers + (session.state.bot.connected ? 1 : 0);
      }
      if (session.ownerKey && now % 60_000 < 1000) {
        persistSessionPreferences(session);
      }
    }

    // 24/7 Scheduled Channel Auto-Sender & Bump Bot execution
    if (Array.isArray(session.state.scheduledMessages) && session.state.scheduledMessages.length > 0) {
      for (let i = 0; i < session.state.scheduledMessages.length; i += 1) {
        const task = session.state.scheduledMessages[i];
        const scheduleStatus = getNextScheduledMessageRun(task, now);
        if (scheduleStatus.due) {
          // Stamp optimistic send time synchronously to avoid duplicate concurrent dispatches
          session.state.scheduledMessages[i] = {
            ...task,
            lastSentAt: new Date(now).toISOString(),
          };
          const taskIdx = i;
          void sendScheduledDiscordMessage(session, task).then((res) => {
            if (!session.state.scheduledMessages || !session.state.scheduledMessages[taskIdx]) return;
            session.state.scheduledMessages[taskIdx] = advanceScheduledMessageTask(
              session.state.scheduledMessages[taskIdx],
              res.ok,
              res.error ?? null,
              now
            );
            persistSessionPreferences(session);
            addLog(
              session,
              'bot',
              res.ok
                ? `إرسال مجدول تلقائي في «#${task.channelName}» (${task.guildName}): ${task.content.slice(0, 48)}`
                : `تعذر الإرسال المجدول في «#${task.channelName}»: ${res.error || 'خطأ غير محدد'}`,
              res.ok ? 'success' : 'warning'
            );
          });
          break; // Max 1 message send per cycle to prevent rate-limit bursts
        }
      }
    }
  }
}, 1000);

interface AuthedRequest extends Request {
  engineSession?: ServerSession;
}

function getSessionFromRequest(req: Request): ServerSession | null {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) {
    const token = auth.slice('Bearer '.length).trim();
    const s = sessions.get(token);
    if (s) return s;
  }
  const cookies = parseCookies(req.headers.cookie);
  const sid = cookies[SESSION_COOKIE_NAME];
  if (sid && sessions.has(sid)) {
    return sessions.get(sid)!;
  }
  return null;
}

function validateSameOriginOrXhr(req: Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  if (origin && host) {
    try {
      const parsed = new URL(origin);
      return parsed.host === host;
    } catch {
      return false;
    }
  }
  return false;
}

function requireSession(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!validateSameOriginOrXhr(req)) {
    res.status(403).json({ error: 'طلب غير موثق المصدر.' });
    return;
  }
  let session = getSessionFromRequest(req);
  if (!session || !session.ownerKey) {
    // Allow automatic binding only if caller holds a valid Discord OAuth cookie
    const oauthSid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const oauthEntry = getOAuthSession(oauthSid);
    if (oauthEntry?.user?.id) {
      const dcOwnerKey = normalizeOwnerKey(`dc:${oauthEntry.user.id}`);
      if (dcOwnerKey) {
        session = ownerSessions.get(dcOwnerKey) ?? createSession(dcOwnerKey);
      }
    }
  }
  if (!session || !session.ownerKey) {
    res.status(401).json({ error: 'يرجى تسجيل الدخول للمتابعة (الجلسة غير موثقة).' });
    return;
  }
  const detectedOrigin = getPublicOriginFromRequest(req);
  if (detectedOrigin) {
    recordPublicOrigin(session, detectedOrigin);
  }
  syncUptimeMeta(session);
  session.lastSeenAt = Date.now();
  req.engineSession = session;
  next();
}

async function startServer() {
  removeLegacyGlobalPreferencesFile();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    next();
  });
  app.use(express.json({ limit: '6mb' }));
  app.use(cookieParser());

  const DISCORD_OAUTH_AUTHORIZE_URL = 'https://discord.com/oauth2/authorize';
  const DISCORD_OAUTH_TOKEN_URL = 'https://discord.com/api/oauth2/token';
  const BASE_OAUTH_COOKIE_OPTIONS = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/',
  };
  const STATE_OAUTH_COOKIE_BASE = {
    httpOnly: true,
    secure: true,
    sameSite: 'none' as const,
    path: '/auth/callback',
  };

  function getConfiguredCallbackUrls(req?: Request): string[] {
    const current = getRedirectUri('/auth/callback', req);
    const devUrl = current.includes('://ais-pre-')
      ? current.replace('://ais-pre-', '://ais-dev-')
      : current;
    const preUrl = current.includes('://ais-dev-')
      ? current.replace('://ais-dev-', '://ais-pre-')
      : current;
    return Array.from(new Set([devUrl, preUrl]));
  }

  app.get('/api/auth/discord/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientId = process.env['DISCORD_CLIENT_ID'] || '';
    const clientSecret = process.env['DISCORD_CLIENT_SECRET'] || '';
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const oauthSession = getOAuthSession(sid);
    res.json({
      connected: Boolean(oauthSession),
      configured: Boolean(clientId && clientSecret),
      user: oauthSession?.user ?? null,
      callbackUrls: getConfiguredCallbackUrls(req),
      activeRedirectUri: getRedirectUri('/auth/callback', req),
    });
  });

  app.get('/api/auth/discord/url', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const clientId = process.env['DISCORD_CLIENT_ID'] || '';
    const clientSecret = process.env['DISCORD_CLIENT_SECRET'] || '';
    const activeRedirectUri = getRedirectUri('/auth/callback', req);
    if (!clientId || !clientSecret) {
      res.json({
        configured: false,
        callbackUrls: getConfiguredCallbackUrls(req),
        activeRedirectUri,
        error:
          'DISCORD_CLIENT_ID و DISCORD_CLIENT_SECRET غير مضافين بعد في Settings > Secrets.',
      });
      return;
    }

    const { state, nonce } = createOAuthState(activeRedirectUri);
    res.cookie(OAUTH_STATE_COOKIE_NAME, nonce, {
      ...STATE_OAUTH_COOKIE_BASE,
      maxAge: 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: activeRedirectUri,
      response_type: 'code',
      scope: 'identify',
      state,
      prompt: 'consent',
    });
    res.json({
      configured: true,
      activeRedirectUri,
      url: `${DISCORD_OAUTH_AUTHORIZE_URL}?${params.toString()}`,
    });
  });

  app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[OAUTH_STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(OAUTH_STATE_COOKIE_NAME, STATE_OAUTH_COOKIE_BASE);

    const stateCheck = consumeOAuthState(state, stateNonce);
    if (error || !code || !stateCheck.valid) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Invalid OAuth state'));
      return;
    }

    const effectiveRedirectUri = stateCheck.redirectUri || getRedirectUri('/auth/callback', req);

    try {
      const tokenResp = await fetch(DISCORD_OAUTH_TOKEN_URL, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: process.env['DISCORD_CLIENT_ID'] || '',
          client_secret: process.env['DISCORD_CLIENT_SECRET'] || '',
          code,
          redirect_uri: effectiveRedirectUri,
        }),
      });

      const tokenData = (await tokenResp.json()) as {
        access_token?: string;
        error?: string;
      };
      if (!tokenResp.ok || !tokenData.access_token) {
        throw new Error(tokenData.error || 'Token exchange failed');
      }

      const meResp = await fetch(`${DISCORD_API_V10}/users/@me`, {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      });
      if (!meResp.ok) {
        throw new Error('Failed to load Discord user profile');
      }
      const me = (await meResp.json()) as {
        id: string;
        username: string;
        global_name?: string | null;
        avatar?: string | null;
      };

      const avatarUrl =
        me.avatar && /^[a-zA-Z0-9_-]+$/.test(me.avatar)
          ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.${
              me.avatar.startsWith('a_') ? 'gif' : 'png'
            }?size=256`
          : null;

      const discordUser: DiscordOAuthUser = {
        id: me.id,
        username: me.username,
        globalName: me.global_name ?? me.username,
        avatarUrl,
      };

      const sessionId = crypto.randomBytes(32).toString('hex');
      saveOAuthSession(sessionId, tokenData.access_token, discordUser);
      res.cookie(OAUTH_SESSION_COOKIE_NAME, sessionId, {
        ...BASE_OAUTH_COOKIE_OPTIONS,
        maxAge: 30 * 24 * 60 * 60 * 1000,
      });
      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error('Discord OAuth callback error:', err);
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'تعذر إتمام الربط مع ديسكورد'));
    }
  });

  app.post('/api/auth/discord/logout', (req, res) => {
    const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '');
    if (!isAllowedRequestOrigin(req.headers.origin, hostHeader)) {
      res.status(403).json({ error: 'Forbidden origin' });
      return;
    }
    const sid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    deleteOAuthSession(sid);
    res.clearCookie(OAUTH_SESSION_COOKIE_NAME, BASE_OAUTH_COOKIE_OPTIONS);
    res.json({ ok: true });
  });

  app.post('/api/workspace/hydrate', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const body = req.body ?? {};
    if (
      typeof body.primaryAccountId === 'string' &&
      validateSnowflake(body.primaryAccountId) &&
      session.accounts.has(body.primaryAccountId)
    ) {
      session.state.primaryAccountId = body.primaryAccountId;
    }
    if (typeof body.safeQuestMode === 'boolean') {
      session.state.safeQuestMode = body.safeQuestMode;
    }
    if (typeof body.autoSolveNewQuests === 'boolean') {
      session.state.autoSolveNewQuests = body.autoSolveNewQuests;
      session.state.nextAutoQuestScanAt = body.autoSolveNewQuests
        ? new Date(Date.now() + 30_000).toISOString()
        : null;
    }
    if (typeof body.includeDesktopPlayInAutoSolve === 'boolean') {
      session.state.includeDesktopPlayInAutoSolve = body.includeDesktopPlayInAutoSolve;
    }
    if (typeof body.badgeHoursTotal === 'number' && Number.isFinite(body.badgeHoursTotal) && body.badgeHoursTotal >= 0) {
      session.state.voiceSession.badgeHoursTotal = Math.max(
        session.state.voiceSession.badgeHoursTotal,
        body.badgeHoursTotal
      );
    }
    if (body.voiceConfig && typeof body.voiceConfig === 'object') {
      const vc = body.voiceConfig as Partial<VoiceAnchorConfig>;
      session.state.voiceConfig = {
        ...session.state.voiceConfig,
        guildId: typeof vc.guildId === 'string' ? vc.guildId : session.state.voiceConfig.guildId,
        guildName: typeof vc.guildName === 'string' ? vc.guildName : session.state.voiceConfig.guildName,
        channelId: typeof vc.channelId === 'string' ? vc.channelId : session.state.voiceConfig.channelId,
        channelName: typeof vc.channelName === 'string' ? vc.channelName : session.state.voiceConfig.channelName,
        selfMute: typeof vc.selfMute === 'boolean' ? vc.selfMute : session.state.voiceConfig.selfMute,
        selfDeaf: typeof vc.selfDeaf === 'boolean' ? vc.selfDeaf : session.state.voiceConfig.selfDeaf,
        autoReconnect:
          typeof vc.autoReconnect === 'boolean' ? vc.autoReconnect : session.state.voiceConfig.autoReconnect,
        goLiveEnabled:
          typeof vc.goLiveEnabled === 'boolean' ? vc.goLiveEnabled : session.state.voiceConfig.goLiveEnabled,
        watcherEnabled:
          typeof vc.watcherEnabled === 'boolean' ? vc.watcherEnabled : session.state.voiceConfig.watcherEnabled,
      };
    }
    if (body.accountVoiceConfigs && typeof body.accountVoiceConfigs === 'object') {
      session.state.accountVoiceConfigs = {
        ...session.state.accountVoiceConfigs,
        ...sanitizeAccountVoiceConfigsMap(body.accountVoiceConfigs),
      };
    }
    if (body.accountPresences && typeof body.accountPresences === 'object') {
      session.state.accountPresences = {
        ...(session.state.accountPresences ?? {}),
        ...sanitizeAccountPresencesMap(body.accountPresences),
      };
    }

    if (body.presence && typeof body.presence === 'object') {
      const nextGlobalPresence = sanitizePresenceConfig({
        ...session.state.presence,
        ...body.presence,
      });
      const hasEnabledActs = nextGlobalPresence.activities.some((a) => a.enabled && a.name.trim());
      const hasCustom = Boolean(nextGlobalPresence.customStatusText?.trim() || nextGlobalPresence.customStatusEmoji?.trim());
      const nextActive = nextGlobalPresence.active || hasEnabledActs || hasCustom;
      nextGlobalPresence.active = nextActive;
      nextGlobalPresence.startedAt = nextActive
        ? nextGlobalPresence.startedAt || new Date().toISOString()
        : null;
      session.state.presence = nextGlobalPresence;

      const selId = session.state.selectedAccountId ?? session.state.primaryAccountId;
      if (selId && !nextGlobalPresence.applyToAllAccounts && !session.state.accountPresences?.[selId]) {
        if (!session.state.accountPresences) session.state.accountPresences = {};
        session.state.accountPresences[selId] = sanitizePresenceConfig(nextGlobalPresence);
      }
    }

    const hydratedActiveSel = session.state.selectedAccountId ?? session.state.primaryAccountId;
    if (
      hydratedActiveSel &&
      !session.state.presence.applyToAllAccounts &&
      session.state.accountPresences?.[hydratedActiveSel]
    ) {
      session.state.presence = sanitizePresenceConfig(session.state.accountPresences[hydratedActiveSel]);
    }

    if (body.statusRotator && typeof body.statusRotator === 'object') {
      const rawRot = body.statusRotator as Partial<StatusRotatorConfig>;
      session.state.statusRotator = {
        enabled: Boolean(rawRot.enabled),
        intervalSeconds: Math.max(20, Math.min(3600, Math.round(Number(rawRot.intervalSeconds) || 60))),
        currentIndex: Math.max(0, Math.round(Number(rawRot.currentIndex) || 0)),
        lastRotatedAt: typeof rawRot.lastRotatedAt === 'string' ? rawRot.lastRotatedAt : null,
        items: Array.isArray(rawRot.items)
          ? rawRot.items.slice(0, 8).map((item, idx) => ({
              id: typeof item?.id === 'string' && item.id ? item.id : `rot-${idx + 1}`,
              emoji: typeof item?.emoji === 'string' ? item.emoji.slice(0, 16) : '',
              text: typeof item?.text === 'string' ? item.text.slice(0, 128) : '',
            }))
          : session.state.statusRotator?.items ?? [],
      };
    }

    if (body.alertConfig && typeof body.alertConfig === 'object') {
      const rawAlert = body.alertConfig as Partial<WebhookAlertConfig>;
      session.state.alertConfig = {
        webhookUrl: typeof rawAlert.webhookUrl === 'string' ? rawAlert.webhookUrl.trim().slice(0, 300) : '',
        notifyOnQuestComplete: rawAlert.notifyOnQuestComplete !== false,
        notifyOnNewQuest: Boolean(rawAlert.notifyOnNewQuest),
        notifyOnVoiceDrop: rawAlert.notifyOnVoiceDrop !== false,
        notifyOnReconnect: Boolean(rawAlert.notifyOnReconnect),
      };
    }

    if (Array.isArray(body.scheduledMessages)) {
      const sanitizedTasks: ScheduledMessageTask[] = [];
      for (const rawTask of body.scheduledMessages.slice(0, 15)) {
        if (!rawTask || typeof rawTask !== 'object') continue;
        const t = rawTask as Partial<ScheduledMessageTask>;
        if (
          typeof t.accountId !== 'string' ||
          !validateSnowflake(t.accountId) ||
          typeof t.channelId !== 'string' ||
          !validateSnowflake(t.channelId)
        ) {
          continue;
        }
        const content = typeof t.content === 'string' ? t.content.trim().slice(0, 1500) : '';
        if (!content) continue;
        sanitizedTasks.push({
          id: typeof t.id === 'string' && t.id ? t.id.slice(0, 64) : crypto.randomUUID(),
          accountId: t.accountId,
          guildId: typeof t.guildId === 'string' ? t.guildId.slice(0, 32) : '',
          guildName: typeof t.guildName === 'string' ? t.guildName.slice(0, 100) : 'سيرفر ديسكورد',
          channelId: t.channelId,
          channelName: typeof t.channelName === 'string' ? t.channelName.slice(0, 100) : 'قناة نصية',
          content,
          intervalMinutes: Math.max(2, Math.min(10080, Math.round(Number(t.intervalMinutes) || 120))),
          enabled: Boolean(t.enabled),
          lastSentAt: typeof t.lastSentAt === 'string' ? t.lastSentAt : null,
          sentCount: Math.max(0, Math.round(Number(t.sentCount) || 0)),
          lastError: typeof t.lastError === 'string' ? t.lastError.slice(0, 200) : null,
        });
      }
      if (sanitizedTasks.length > 0) {
        session.state.scheduledMessages = sanitizedTasks;
      }
    }

    if (
      body.autoJoinVoice === true &&
      validateSnowflake(session.state.voiceConfig.guildId) &&
      validateSnowflake(session.state.voiceConfig.channelId)
    ) {
      session.state.voiceSession = {
        ...session.state.voiceSession,
        connected: true,
        accountInRoom: session.accounts.size > 0,
      };
    }

    persistSessionPreferences(session);
    const selected = getSelectedAccount(session);
    const activeActs = session.state.presence.activities.filter((a) => a.enabled && a.name.trim());
    if (selected && activeActs.length > 0) {
      void resolveExternalAssetsForActivities(
        selected.token,
        activeActs,
        session.botUserId,
        session.lastPublicOrigin
      )
        .then(() => syncAllAccountsPresence(session))
        .catch(() => syncAllAccountsPresence(session));
    } else if (session.accounts.size > 0) {
      syncAllAccountsPresence(session);
    }

    if (
      session.state.voiceSession.connected ||
      Object.values(session.state.accountVoiceConfigs).some((c) => c.enabled)
    ) {
      syncVoiceAndStreamGateway(session);
    }

    res.json({ state: session.state });
  });

  app.post('/api/session/bind-auth', async (req, res) => {
    if (!validateSameOriginOrXhr(req)) {
      res.status(403).json({ error: 'طلب غير موثق المصدر.' });
      return;
    }

    let resolvedOwnerKey: string | null = null;
    let verifiedFbUid: string | null = null;
    const oauthSid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const oauthEntry = getOAuthSession(oauthSid);
    const oauthDiscordId = oauthEntry?.user?.id ?? null;

    const rawIdToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (rawIdToken) {
      const verified = await verifyFirebaseIdToken(rawIdToken, FIREBASE_PROJECT_ID);
      if (!verified) {
        res.status(401).json({ error: 'رمز التحقق من الهوية غير صالح أو منتهي الصلاحية.' });
        return;
      }
      verifiedFbUid = verified.uid;
      resolvedOwnerKey = normalizeOwnerKey(`fb:${verified.uid}`);
      if (oauthDiscordId) {
        saveIdentityLink(oauthDiscordId, verified.uid);
      }
    } else if (oauthDiscordId) {
      resolvedOwnerKey = normalizeOwnerKey(`dc:${oauthDiscordId}`);
      void getLinkedFirebaseUid(oauthDiscordId);
    }

    if (!resolvedOwnerKey) {
      res.status(401).json({ error: 'لم يتم العثور على هوية موثقة لربط الجلسة.' });
      return;
    }

    const currentSession = getSessionFromRequest(req);
    let targetSession = ownerSessions.get(resolvedOwnerKey) ?? null;

    if (!targetSession) {
      if (
        currentSession &&
        currentSession.ownerKey === null &&
        currentSession.accounts.size === 0 &&
        !currentSession.botToken
      ) {
        currentSession.ownerKey = resolvedOwnerKey;
        ownerSessions.set(resolvedOwnerKey, currentSession);
        hydrateSessionPreferencesFromDisk(currentSession, resolvedOwnerKey);
        targetSession = currentSession;
      } else {
        targetSession = createSession(resolvedOwnerKey);
      }
    }

    // Merge accounts & preferences when upgrading from a Discord/transient session to a Google (fb:) owner session
    if (verifiedFbUid) {
      if (
        currentSession &&
        currentSession.id !== targetSession.id &&
        (currentSession.accounts.size > 0 || currentSession.botToken || currentSession.state.voiceSession.connected)
      ) {
        for (const acc of currentSession.accounts.values()) {
          saveOwnerAccountToken(resolvedOwnerKey, acc.id, acc.token);
          closeVoiceWebSocket(acc.voice, true);
          closeGatewayHandle(acc.gw, true);
        }
        if (currentSession.botToken) {
          saveOwnerBotToken(resolvedOwnerKey, currentSession.botToken);
          closeVoiceWebSocket(currentSession.botVoice, true);
          closeGatewayHandle(currentSession.botGw, true);
        }
        if (
          !targetSession.state.security?.lastSavedAt &&
          (currentSession.state.voiceSession.connected ||
            currentSession.state.presence.active ||
            validateSnowflake(currentSession.state.voiceConfig.guildId))
        ) {
          targetSession.state.voiceConfig = { ...currentSession.state.voiceConfig };
          targetSession.state.accountVoiceConfigs = {
            ...currentSession.state.accountVoiceConfigs,
            ...targetSession.state.accountVoiceConfigs,
          };
          targetSession.state.presence = { ...currentSession.state.presence };
          targetSession.state.voiceSession.connected = currentSession.state.voiceSession.connected;
          targetSession.state.safeQuestMode = currentSession.state.safeQuestMode;
          targetSession.state.autoSolveNewQuests = currentSession.state.autoSolveNewQuests;
          persistSessionPreferences(targetSession);
        }
        currentSession.accounts.clear();
        currentSession.botToken = null;
        targetSession.vaultRestored = false;
      }

      if (oauthDiscordId) {
        const dcKey = normalizeOwnerKey(`dc:${oauthDiscordId}`);
        if (dcKey) {
          const dcTokens = loadOwnerAccountTokens(dcKey);
          for (const item of dcTokens) {
            saveOwnerAccountToken(resolvedOwnerKey, item.discordId, item.token);
          }
          const dcBotToken = loadOwnerBotToken(dcKey);
          if (dcBotToken && !loadOwnerBotToken(resolvedOwnerKey)) {
            saveOwnerBotToken(resolvedOwnerKey, dcBotToken);
          }
          const dcPrefs = loadOwnerPreferences(dcKey);
          const fbPrefs = loadOwnerPreferences(resolvedOwnerKey);
          if (dcPrefs.lastSavedAt && !fbPrefs.lastSavedAt && targetSession.accounts.size === 0) {
            hydrateSessionPreferencesFromDisk(targetSession, dcKey);
            persistSessionPreferences(targetSession);
          }
          if (dcTokens.length > 0 || dcBotToken) {
            targetSession.vaultRestored = false;
          }
        }
      }
    }

    const origin = getPublicOriginFromRequest(req);
    if (origin) {
      recordPublicOrigin(targetSession, origin);
    }
    targetSession.lastSeenAt = Date.now();
    await restoreOwnerVaultIntoSession(targetSession);
    syncAccountsArray(targetSession);
    syncUptimeMeta(targetSession);
    persistSessionPreferences(targetSession);
    setSessionCookie(req, res, targetSession.id);
    res.json({ sessionToken: targetSession.id, state: targetSession.state, bound: true });
  });

  app.post('/api/workspace/sealed-cloud-export', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const rawIdToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    if (!rawIdToken) {
      res.status(401).json({ error: 'رمز التحقق من جوجل مطلوب لتشفير وتصدير التوكنات.' });
      return;
    }
    const verified = await verifyFirebaseIdToken(rawIdToken, FIREBASE_PROJECT_ID);
    if (!verified || session.ownerKey !== `fb:${verified.uid}`) {
      res.status(403).json({ error: 'هوية السحابة لا تطابق الجلسة الحالية.' });
      return;
    }

    const exportedMap = new Map<
      string,
      {
        discordId: string;
        username: string;
        globalName: string;
        avatarUrl: string | null;
        encryptedToken: string;
        completedQuestsCount: number;
      }
    >();

    for (const acc of session.accounts.values()) {
      exportedMap.set(acc.id, {
        discordId: acc.id,
        username: acc.summary.username,
        globalName: acc.summary.globalName,
        avatarUrl: acc.summary.avatarUrl,
        encryptedToken: sealAccountTokenForClientUid(verified.uid, acc.token),
        completedQuestsCount: acc.summary.quests.filter((q) => q.status === 'completed').length,
      });
    }

    const vaultAccounts = loadOwnerAccountTokens(session.ownerKey);
    for (const v of vaultAccounts) {
      if (exportedMap.has(v.discordId)) continue;
      exportedMap.set(v.discordId, {
        discordId: v.discordId,
        username: 'discord_user',
        globalName: 'Discord',
        avatarUrl: null,
        encryptedToken: sealAccountTokenForClientUid(verified.uid, v.token),
        completedQuestsCount: 0,
      });
    }

    const rawBot = session.botToken ?? loadOwnerBotToken(session.ownerKey);
    const sealedBotToken = rawBot
      ? sealAccountTokenForClientUid(verified.uid, rawBot)
      : null;

    res.json({
      accounts: Array.from(exportedMap.values()),
      sealedBotToken,
      botUsername: session.state.bot.username ?? 'WatcherBot',
    });
  });

  app.post('/api/session/logout', (req, res) => {
    if (!validateSameOriginOrXhr(req)) {
      res.status(403).json({ error: 'طلب غير موثق المصدر.' });
      return;
    }
    const session = getSessionFromRequest(req);
    if (session) {
      // Save latest workspace progress to encrypted vault before closing browser session handles
      persistSessionPreferences(session);
      for (const acc of session.accounts.values()) {
        closeVoiceWebSocket(acc.voice, true);
        closeGatewayHandle(acc.gw, true);
      }
      session.accounts.clear();
      closeVoiceWebSocket(session.botVoice, true);
      closeGatewayHandle(session.botGw, true);
      session.botToken = null;
      session.botUserId = null;
      sessions.delete(session.id);
      if (session.ownerKey && ownerSessions.get(session.ownerKey)?.id === session.id) {
        ownerSessions.delete(session.ownerKey);
      }
    }

    const oauthSid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    deleteOAuthSession(oauthSid);
    res.clearCookie(OAUTH_SESSION_COOKIE_NAME, BASE_OAUTH_COOKIE_OPTIONS);
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  app.post('/api/session/init', async (req, res) => {
    if (!validateSameOriginOrXhr(req)) {
      res.status(403).json({ error: 'طلب غير موثق المصدر.' });
      return;
    }
    const oauthSid = req.cookies?.[OAUTH_SESSION_COOKIE_NAME] as string | undefined;
    const oauthEntry = getOAuthSession(oauthSid);
    const oauthOwnerKey = oauthEntry?.user?.id ? normalizeOwnerKey(`dc:${oauthEntry.user.id}`) : null;

    let session = getSessionFromRequest(req);
    if (oauthOwnerKey) {
      session = ownerSessions.get(oauthOwnerKey) ?? createSession(oauthOwnerKey);
      await restoreOwnerVaultIntoSession(session);
    } else if (!session || session.ownerKey !== null) {
      // Unauthenticated browser init strictly receives an isolated empty transient state
      session = createSession(null);
    } else {
      session.lastSeenAt = Date.now();
    }

    const origin = getPublicOriginFromRequest(req);
    if (origin) {
      recordPublicOrigin(session, origin);
    }
    syncAccountsArray(session);
    syncUptimeMeta(session);
    setSessionCookie(req, res, session.id);
    res.json({ sessionToken: session.id, state: session.state, authenticated: Boolean(session.ownerKey) });
  });

  app.get('/api/state', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    syncAccountsArray(session);
    syncUptimeMeta(session);
    res.json({ state: session.state });
  });

  app.get('/api/games/search', requireSession, async (req: AuthedRequest, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const games = await getDetectableGames();
    res.json({ games: filterDetectableGames(games, q, 24) });
  });

  // Public Internet Music Search (iTunes API -> real song covers, genre, & track durationSeconds)
  app.get('/api/search/music', requireSession, async (req: AuthedRequest, res) => {
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim() || 'Fairuz';
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
        q.slice(0, 80)
      )}&media=music&entity=song&limit=15`;
      const r = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!r.ok) {
        res.json({ tracks: [] });
        return;
      }
      const data = (await r.json()) as {
        results?: Array<{
          trackId?: number;
          trackName?: string;
          artistName?: string;
          collectionName?: string;
          primaryGenreName?: string;
          trackTimeMillis?: number;
          artworkUrl100?: string;
          trackViewUrl?: string;
        }>;
      };
      const tracks: MusicTrackResult[] = (data.results ?? [])
        .filter((t) => t.trackName && t.artistName && t.artworkUrl100)
        .map((t, idx) => ({
          id: String(t.trackId ?? idx),
          title: t.trackName!,
          artist: t.artistName!,
          album: t.collectionName || '',
          genre: t.primaryGenreName || '',
          durationSeconds:
            typeof t.trackTimeMillis === 'number' && Number.isFinite(t.trackTimeMillis) && t.trackTimeMillis > 5000
              ? Math.round(t.trackTimeMillis / 1000)
              : 180,
          coverUrl: t.artworkUrl100!.replace('100x100bb', '600x600bb'),
          trackViewUrl: t.trackViewUrl,
        }));
      res.json({ tracks });
    } catch {
      res.json({ tracks: [] });
    }
  });

  // Fetch same-artist / same-genre related tracks to auto-build continuous listening queues
  app.get('/api/search/music/related', requireSession, async (req: AuthedRequest, res) => {
    const artist = (typeof req.query.artist === 'string' ? req.query.artist : '').trim();
    const genre = (typeof req.query.genre === 'string' ? req.query.genre : '').trim();
    const excludeId = (typeof req.query.excludeId === 'string' ? req.query.excludeId : '').trim();
    const queryTerm = artist || genre || 'Top Hits';
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
        queryTerm.slice(0, 80)
      )}&media=music&entity=song&limit=15`;
      const r = await fetch(url, { signal: AbortSignal.timeout(4500) });
      if (!r.ok) {
        res.json({ tracks: [] });
        return;
      }
      const data = (await r.json()) as {
        results?: Array<{
          trackId?: number;
          trackName?: string;
          artistName?: string;
          collectionName?: string;
          primaryGenreName?: string;
          trackTimeMillis?: number;
          artworkUrl100?: string;
          trackViewUrl?: string;
        }>;
      };
      const tracks: MusicTrackResult[] = (data.results ?? [])
        .filter((t) => t.trackName && t.artistName && t.artworkUrl100 && String(t.trackId ?? '') !== excludeId)
        .map((t, idx) => ({
          id: String(t.trackId ?? idx),
          title: t.trackName!,
          artist: t.artistName!,
          album: t.collectionName || '',
          genre: t.primaryGenreName || genre,
          durationSeconds:
            typeof t.trackTimeMillis === 'number' && Number.isFinite(t.trackTimeMillis) && t.trackTimeMillis > 5000
              ? Math.round(t.trackTimeMillis / 1000)
              : 180,
          coverUrl: t.artworkUrl100!.replace('100x100bb', '600x600bb'),
          trackViewUrl: t.trackViewUrl,
        }));
      res.json({ tracks: tracks.slice(0, 12) });
    } catch {
      res.json({ tracks: [] });
    }
  });

  // Custom Image Upload (in-RAM with strict PNG/JPEG/WEBP/GIF validation)
  app.post('/api/media/upload', requireSession, (req: AuthedRequest, res) => {
    const dataUri = typeof req.body?.dataUri === 'string' ? req.body.dataUri.trim() : '';
    const match = dataUri.match(/^data:(image\/(?:png|jpeg|jpg|webp|gif));base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) {
      res.status(400).json({ error: 'صيغة الصورة غير مدعومة (يرجى رفع PNG أو JPG أو WEBP أو GIF).' });
      return;
    }
    const rawMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 4 * 1024 * 1024) {
      res.status(400).json({ error: 'حجم الصورة يجب أن يكون أقل من 4 ميجابايت.' });
      return;
    }

    const ext =
      rawMime === 'image/png'
        ? 'png'
        : rawMime === 'image/webp'
          ? 'webp'
          : rawMime === 'image/gif'
            ? 'gif'
            : 'jpg';
    const id = crypto.randomBytes(12).toString('hex');
    uploadedMediaMap.set(id, { mime: rawMime, data: buf, createdAt: Date.now() });
    saveUploadedMediaToDisk(id, rawMime, buf);
    if (uploadedMediaMap.size > 120) {
      const oldestKey = uploadedMediaMap.keys().next().value;
      if (oldestKey) uploadedMediaMap.delete(oldestKey);
    }

    const url = `/api/media/${id}.${ext}`;
    res.json({ url });
  });

  app.get('/api/media/download', requireSession, async (req: AuthedRequest, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
    const rawName = typeof req.query.filename === 'string' ? req.query.filename.trim() : 'nujuz-image';
    const strippedName = rawName.replace(/\.(png|jpe?g|gif|webp)$/i, '');
    const baseName = strippedName.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'nujuz-image';

    if (!rawUrl) {
      res.status(400).json({ error: 'رابط الصورة مطلوب للتحميل.' });
      return;
    }

    if (rawUrl.startsWith('/src/assets/images/')) {
      const safeFile = path.basename(rawUrl);
      const localPath = path.resolve(process.cwd(), 'src/assets/images', safeFile);
      if (!fs.existsSync(localPath)) {
        res.status(404).json({ error: 'الملف غير موجود.' });
        return;
      }
      const ext = path.extname(localPath).toLowerCase() || '.jpg';
      const mime = ext === '.png' ? 'image/png' : ext === '.gif' ? 'image/gif' : 'image/jpeg';
      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}${ext}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(localPath);
      return;
    }

    if (rawUrl.startsWith('/api/media/')) {
      const id = rawUrl.slice('/api/media/'.length).split('.')[0];
      let entry = /^[a-f0-9]{16,32}$/.test(id) ? uploadedMediaMap.get(id) : undefined;
      if (!entry && /^[a-f0-9]{16,32}$/.test(id)) {
        const disk = loadUploadedMediaFromDisk(id);
        if (disk) {
          entry = { mime: disk.mime, data: disk.data, createdAt: Date.now() };
          uploadedMediaMap.set(id, entry);
        }
      }
      if (!entry) {
        res.status(404).json({ error: 'الصورة غير موجودة.' });
        return;
      }
      const ext = entry.mime === 'image/png' ? '.png' : entry.mime === 'image/gif' ? '.gif' : entry.mime === 'image/webp' ? '.webp' : '.jpg';
      res.setHeader('Content-Type', entry.mime);
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}${ext}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(entry.data);
      return;
    }

    const safeExternalUrl = await validatePublicMediaUrl(rawUrl);
    if (!safeExternalUrl) {
      res.status(400).json({ error: 'الرابط غير مسموح به أو يشير إلى عنوان داخلي محظور.' });
      return;
    }

    try {
      const imgRes = await fetchWithSafeRedirects(safeExternalUrl, {
        'User-Agent': 'NujuzApp/1.0',
        Accept: 'image/jpeg,image/png,image/gif,image/webp;q=0.8,*/*;q=0.1',
      });
      if (!imgRes || !imgRes.ok) {
        res.status(502).json({ error: 'تعذر تحميل الصورة من المصدر الخارجي.' });
        return;
      }
      const rawMime = (imgRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (!rawMime.startsWith('image/') || rawMime.includes('svg')) {
        res.status(400).json({ error: 'الملف البعيد ليس صورة صالحة للتحميل.' });
        return;
      }
      const arrayBuf = await imgRes.arrayBuffer();
      if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 15 * 1024 * 1024) {
        res.status(400).json({ error: 'حجم الصورة غير مناسب للتحميل.' });
        return;
      }
      const buf = Buffer.from(arrayBuf);
      const mime = detectImageMimeFromBuffer(buf) ?? (rawMime === 'image/jpg' ? 'image/jpeg' : rawMime);
      const ext =
        mime === 'image/png'
          ? '.png'
          : mime === 'image/gif'
            ? '.gif'
            : mime === 'image/webp'
              ? '.webp'
              : '.jpg';
      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Disposition', `attachment; filename="${baseName}${ext}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.send(buf);
    } catch {
      res.status(502).json({ error: 'تعذر إتمام تحميل الصورة.' });
    }
  });

  app.get('/api/media/:file', (req, res) => {
    const file = String(req.params.file || '');
    const id = file.split('.')[0];
    if (!/^[a-f0-9]{16,32}$/.test(id)) {
      res.status(404).end();
      return;
    }
    let entry = uploadedMediaMap.get(id);
    if (!entry) {
      const disk = loadUploadedMediaFromDisk(id);
      if (disk) {
        entry = { mime: disk.mime, data: disk.data, createdAt: Date.now() };
        uploadedMediaMap.set(id, entry);
      }
    }
    if (!entry) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', entry.mime);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(entry.data);
  });

  // Public Internet TV/Shows/Movies/Anime/Video Search (TVMaze + AniList + iTunes Music Videos)
  app.get('/api/search/shows', requireSession, async (req: AuthedRequest, res) => {
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim() || 'Attack on Titan';
    const results: MediaShowResult[] = [];
    const seenTitles = new Set<string>();

    const [tvmazeRes, anilistRes, itunesVideoRes] = await Promise.allSettled([
      fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q.slice(0, 80))}`, {
        signal: AbortSignal.timeout(4500),
      }),
      fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: `query ($search: String) {
            Page(perPage: 6) {
              media(search: $search, sort: POPULARITY_DESC) {
                id
                title { romaji english }
                format
                episodes
                duration
                coverImage { extraLarge large }
                bannerImage
                siteUrl
              }
            }
          }`,
          variables: { search: q.slice(0, 80) },
        }),
        signal: AbortSignal.timeout(4500),
      }),
      fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(q.slice(0, 80))}&media=musicVideo&limit=4`,
        { signal: AbortSignal.timeout(4000) }
      ),
    ]);

    if (tvmazeRes.status === 'fulfilled' && tvmazeRes.value.ok) {
      const data = (await tvmazeRes.value.json().catch(() => [])) as Array<{
        show?: {
          id?: number;
          name?: string;
          genres?: string[];
          runtime?: number | null;
          averageRuntime?: number | null;
          url?: string;
          image?: { medium?: string; original?: string } | null;
        };
      }>;
      for (const entry of data.slice(0, 8)) {
        const s = entry.show;
        if (!s?.name) continue;
        const img = s.image?.original || s.image?.medium || '';
        if (!img) continue;
        seenTitles.add(s.name.toLowerCase());
        const rt = Number(s.runtime || s.averageRuntime);
        results.push({
          id: `tv-${s.id ?? results.length}`,
          title: s.name,
          subtitle: (s.genres && s.genres.slice(0, 2).join(' · ')) || 'مسلسل / عرض',
          imageUrl: img,
          url: s.url || '',
          durationMinutes: Number.isFinite(rt) && rt > 0 ? Math.round(rt) : 42,
        });
      }
    }

    if (anilistRes.status === 'fulfilled' && anilistRes.value.ok) {
      const payload = (await anilistRes.value.json().catch(() => ({}))) as {
        data?: {
          Page?: {
            media?: Array<{
              id?: number;
              title?: { romaji?: string; english?: string };
              format?: string;
              episodes?: number | null;
              duration?: number | null;
              coverImage?: { extraLarge?: string; large?: string };
              bannerImage?: string;
              siteUrl?: string;
            }>;
          };
        };
      };
      for (const m of payload.data?.Page?.media ?? []) {
        const title = m.title?.english || m.title?.romaji;
        const img = m.coverImage?.extraLarge || m.coverImage?.large || m.bannerImage || '';
        if (!title || !img || seenTitles.has(title.toLowerCase())) continue;
        seenTitles.add(title.toLowerCase());
        results.push({
          id: `ani-${m.id ?? results.length}`,
          title,
          subtitle: m.format ? `أنمي / فيلم · ${m.format}` : 'أنمي / فيديو',
          imageUrl: img,
          url: m.siteUrl || '',
          durationMinutes: typeof m.duration === 'number' && m.duration > 0 ? Math.round(m.duration) : 24,
          episodeCount: typeof m.episodes === 'number' && m.episodes > 0 ? m.episodes : null,
        });
      }
    }

    if (itunesVideoRes.status === 'fulfilled' && itunesVideoRes.value.ok) {
      const mvPayload = (await itunesVideoRes.value.json().catch(() => ({}))) as {
        results?: Array<{
          trackId?: number;
          trackName?: string;
          artistName?: string;
          trackTimeMillis?: number;
          artworkUrl100?: string;
          trackViewUrl?: string;
        }>;
      };
      for (const mv of mvPayload.results ?? []) {
        if (!mv.trackName || !mv.artworkUrl100) continue;
        results.push({
          id: `mv-${mv.trackId ?? results.length}`,
          title: mv.trackName,
          subtitle: mv.artistName ? `فيديو موسيقي · ${mv.artistName}` : 'فيديو',
          imageUrl: mv.artworkUrl100.replace('100x100bb', '600x600bb'),
          url: mv.trackViewUrl || '',
        });
      }
    }

    res.json({ shows: results.slice(0, 12) });
  });

  // Fetch real season/episode numbers and real episode durations for a selected show
  app.get('/api/search/shows/:showId/episodes', requireSession, async (req: AuthedRequest, res) => {
    const showId = String(req.params.showId || '').trim();
    const fallbackMinutes = Math.max(1, Math.min(240, Number(req.query.durationMinutes) || 24));
    const totalEpisodesHint = Math.max(0, Math.min(2000, Number(req.query.episodeCount) || 0));

    const episodes: QueueEpisodeItem[] = [];

    if (showId.startsWith('tv-')) {
      const numericId = showId.slice(3).replace(/\D/g, '');
      if (numericId) {
        try {
          const epRes = await fetch(`https://api.tvmaze.com/shows/${numericId}/episodes`, {
            signal: AbortSignal.timeout(4500),
          });
          if (epRes.ok) {
            const rawEps = (await epRes.json().catch(() => [])) as Array<{
              id?: number;
              season?: number;
              number?: number;
              name?: string;
              runtime?: number | null;
              url?: string;
            }>;
            for (const ep of rawEps.slice(0, 150)) {
              const season = typeof ep.season === 'number' && ep.season > 0 ? ep.season : 1;
              const num = typeof ep.number === 'number' && ep.number > 0 ? ep.number : episodes.length + 1;
              const rtMin = typeof ep.runtime === 'number' && ep.runtime > 0 ? ep.runtime : fallbackMinutes;
              episodes.push({
                id: `tv-ep-${ep.id ?? `${season}-${num}`}`,
                season,
                episode: num,
                title: (ep.name || `الحلقة ${num}`).slice(0, 100),
                durationSeconds: Math.max(60, Math.round(rtMin * 60)),
                url: sanitizeHttpUrl(ep.url || ''),
              });
            }
          }
        } catch {
          // fallback below
        }
      }
    } else if (showId.startsWith('ani-')) {
      const numericId = Number(showId.slice(4).replace(/\D/g, ''));
      if (Number.isFinite(numericId) && numericId > 0) {
        try {
          const aniRes = await fetch('https://graphql.anilist.co', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
              query: `query ($id: Int) {
                Media(id: $id) {
                  episodes
                  duration
                  siteUrl
                  streamingEpisodes {
                    title
                    url
                  }
                }
              }`,
              variables: { id: numericId },
            }),
            signal: AbortSignal.timeout(4500),
          });
          if (aniRes.ok) {
            const payload = (await aniRes.json().catch(() => ({}))) as {
              data?: {
                Media?: {
                  episodes?: number | null;
                  duration?: number | null;
                  siteUrl?: string;
                  streamingEpisodes?: Array<{ title?: string; url?: string }>;
                };
              };
            };
            const m = payload.data?.Media;
            const epDurMin = typeof m?.duration === 'number' && m.duration > 0 ? m.duration : fallbackMinutes;
            const epDurSec = Math.max(60, Math.round(epDurMin * 60));
            const total =
              typeof m?.episodes === 'number' && m.episodes > 0
                ? Math.min(150, m.episodes)
                : Math.min(150, totalEpisodesHint || 24);
            const streamEps = Array.isArray(m?.streamingEpisodes) ? m.streamingEpisodes : [];
            for (let i = 1; i <= total; i += 1) {
              const streamMeta = streamEps[i - 1];
              episodes.push({
                id: `ani-${numericId}-ep-${i}`,
                season: 1,
                episode: i,
                title: (streamMeta?.title || `الحلقة ${i}`).slice(0, 100),
                durationSeconds: epDurSec,
                url: sanitizeHttpUrl(streamMeta?.url || m?.siteUrl || ''),
              });
            }
          }
        } catch {
          // fallback below
        }
      }
    }

    if (episodes.length === 0) {
      const count = Math.min(50, Math.max(12, totalEpisodesHint || 24));
      const epDurSec = Math.max(60, Math.round(fallbackMinutes * 60));
      for (let i = 1; i <= count; i += 1) {
        episodes.push({
          id: `${showId || 'show'}-ep-${i}`,
          season: 1,
          episode: i,
          title: `الحلقة ${i}`,
          durationSeconds: epDurSec,
          url: '',
        });
      }
    }

    res.json({ episodes });
  });

  // Multi-Source Luxury, Gaming, Anime, Video/GIF, Steam, Wallhaven & Discord Server Profile Search
  app.get('/api/search/profiles', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const rawQ = (typeof req.query.q === 'string' ? req.query.q : '').trim();
    const rawCat = typeof req.query.category === 'string' ? req.query.category : 'all';
    const category: ProfileSearchCategory =
      rawCat === 'luxury' ||
      rawCat === 'gaming' ||
      rawCat === 'anime' ||
      rawCat === 'video' ||
      rawCat === 'discord' ||
      rawCat === 'music'
        ? rawCat
        : 'all';

    const profiles: ProfileIdeaResult[] = [];
    const seenIds = new Set<string>();
    const pushProfile = (p: ProfileIdeaResult) => {
      if (!p.avatarUrl || seenIds.has(p.id)) return;
      seenIds.add(p.id);
      profiles.push(p);
    };

    const wantLuxury = category === 'all' || category === 'luxury';
    const wantGaming = category === 'all' || category === 'gaming';
    const wantAnime = category === 'all' || category === 'anime';
    const wantVideo = category === 'all' || category === 'video';
    const wantDiscord = category === 'all' || category === 'discord';
    const wantMusic = category === 'all' || category === 'music';

    const requests: Promise<void>[] = [];

    if (wantLuxury) {
      // 1) Wallhaven 4K Luxury / Dark Aesthetic / Minimalist Art
      requests.push(
        (async () => {
          try {
            const whQuery = rawQ || 'dark luxury aesthetic cyberpunk';
            const r = await fetch(
              `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(whQuery.slice(0, 80))}&sorting=favorites&purity=100`,
              {
                headers: { 'User-Agent': 'NujuzApp/1.0' },
                signal: AbortSignal.timeout(5000),
              }
            );
            if (!r.ok) return;
            const json = (await r.json()) as {
              data?: Array<{
                id?: string;
                url?: string;
                resolution?: string;
                category?: string;
                path?: string;
                thumbs?: { large?: string; original?: string };
              }>;
            };
            for (const w of (json.data ?? []).slice(0, category === 'luxury' ? 14 : 6)) {
              const avatar = w.thumbs?.large || w.path;
              const banner = w.path || w.thumbs?.original || null;
              if (!w.id || !avatar) continue;
              pushProfile({
                id: `wh-${w.id}`,
                title: `لوحة فخمة #${w.id.toUpperCase()} (${w.resolution || 'HD'})`,
                subtitle: `${w.category || '4K Art'} · Wallhaven`,
                avatarUrl: avatar,
                bannerUrl: banner,
                sourceUrl: w.url || 'https://wallhaven.cc',
                sourceName: 'Wallhaven 4K',
                category: 'aesthetic',
              });
            }
          } catch {
            // Ignore transient Wallhaven errors
          }
        })()
      );
    }

    if (wantDiscord) {
      // 2) Discord Real User Servers & Official Discord Discoverable Guilds
      requests.push(
        (async () => {
          const selected = getSelectedAccount(session);
          if (selected) {
            try {
              const headers = await buildDiscordUserHeaders(selected.token);
              const qLower = rawQ.toLowerCase();

              const [myGuildsRes, discoverRes] = await Promise.allSettled([
                fetch(`${DISCORD_API_V10}/users/@me/guilds?with_counts=true`, {
                  headers,
                  signal: AbortSignal.timeout(4500),
                }),
                fetch(
                  `${DISCORD_API_V9}/discoverable-guilds?limit=12${
                    rawQ ? `&query=${encodeURIComponent(rawQ.slice(0, 60))}` : ''
                  }`,
                  { headers, signal: AbortSignal.timeout(5000) }
                ),
              ]);

              if (discoverRes.status === 'fulfilled' && discoverRes.value.ok) {
                const discJson = (await discoverRes.value.json()) as {
                  guilds?: Array<{
                    id?: string;
                    name?: string;
                    description?: string;
                    icon?: string | null;
                    splash?: string | null;
                    banner?: string | null;
                    approximate_member_count?: number;
                  }>;
                };
                for (const g of discJson.guilds ?? []) {
                  if (!g.id || !g.name || !g.icon) continue;
                  const extIcon = g.icon.startsWith('a_') ? 'gif' : 'png';
                  const avatarUrl = `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.${extIcon}?size=512`;
                  const bannerHash = g.banner || g.splash;
                  const bannerUrl = bannerHash
                    ? g.banner
                      ? `https://cdn.discordapp.com/banners/${g.id}/${bannerHash}.${bannerHash.startsWith('a_') ? 'gif' : 'png'}?size=1024`
                      : `https://cdn.discordapp.com/splashes/${g.id}/${bannerHash}.jpg?size=1024`
                    : avatarUrl;
                  pushProfile({
                    id: `disc-pub-${g.id}`,
                    title: `${g.name} (سيرفر ديسكورد)`,
                    subtitle: g.approximate_member_count
                      ? `${g.approximate_member_count.toLocaleString('en-US')} عضو · Discord Discovery`
                      : g.description?.slice(0, 50) || 'Discord Community Server',
                    avatarUrl,
                    bannerUrl,
                    sourceUrl: `https://discord.com/servers/${g.id}`,
                    sourceName: 'Discord Discovery',
                    category: 'discord',
                    isVideoProfile: extIcon === 'gif',
                  });
                }
              }

              if (myGuildsRes.status === 'fulfilled' && myGuildsRes.value.ok) {
                const myGuilds = (await myGuildsRes.value.json()) as Array<{
                  id?: string;
                  name?: string;
                  icon?: string | null;
                  banner?: string | null;
                }>;
                const filtered = myGuilds.filter(
                  (g) => g.id && g.name && g.icon && (!qLower || g.name.toLowerCase().includes(qLower))
                );
                for (const g of filtered.slice(0, 10)) {
                  const extIcon = g.icon!.startsWith('a_') ? 'gif' : 'png';
                  const avatarUrl = `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.${extIcon}?size=512`;
                  const bannerUrl = g.banner
                    ? `https://cdn.discordapp.com/banners/${g.id}/${g.banner}.${g.banner.startsWith('a_') ? 'gif' : 'png'}?size=1024`
                    : avatarUrl;
                  pushProfile({
                    id: `disc-my-${g.id}`,
                    title: `${g.name}`,
                    subtitle: 'سيرفر مشترك بحسابك · أيقونة أصلية',
                    avatarUrl,
                    bannerUrl,
                    sourceUrl: `https://discord.com/channels/${g.id}`,
                    sourceName: 'Discord Guilds',
                    category: 'discord',
                    isVideoProfile: extIcon === 'gif',
                  });
                }
              }
            } catch {
              // Ignore Discord discovery errors gracefully
            }
          }

          // Fallback verified Discord Detectable Game Icons (official Discord CDN) + Wallhaven Discord PFP when browsing Discord tab
          try {
            const detectable = await getDetectableGames();
            const qLower = rawQ.toLowerCase();
            const genericDiscordQuery = !qLower || qLower === 'gaming' || qLower === 'discord';
            const withIcons = detectable.filter(
              (g) => g.iconUrl && (genericDiscordQuery || g.name.toLowerCase().includes(qLower))
            );
            for (const g of withIcons.slice(0, category === 'discord' ? 10 : 4)) {
              pushProfile({
                id: `disc-app-${g.id}`,
                title: g.name,
                subtitle: 'أيقونة وغلاف رسمي موثق · Discord CDN',
                avatarUrl: g.iconUrl!,
                bannerUrl: g.coverUrl ?? null,
                sourceUrl: 'https://discord.com/discovery/quests',
                sourceName: 'Discord Official',
                category: 'discord',
              });
            }
          } catch {
            // Ignore detectable icons error
          }

          if (category === 'discord') {
            try {
              const pfpQuery = rawQ && rawQ.toLowerCase() !== 'gaming' && rawQ.toLowerCase() !== 'discord' ? rawQ : 'neon dark';
              const whRes = await fetch(
                `https://wallhaven.cc/api/v1/search?q=${encodeURIComponent(pfpQuery.slice(0, 80))}&sorting=favorites&purity=100`,
                {
                  headers: { 'User-Agent': 'NujuzApp/1.0' },
                  signal: AbortSignal.timeout(4500),
                }
              );
              if (whRes.ok) {
                const json = (await whRes.json()) as {
                  data?: Array<{
                    id?: string;
                    url?: string;
                    resolution?: string;
                    path?: string;
                    thumbs?: { large?: string };
                  }>;
                };
                for (const w of (json.data ?? []).slice(0, 8)) {
                  const avatar = w.thumbs?.large || w.path;
                  if (!w.id || !avatar) continue;
                  pushProfile({
                    id: `disc-pfp-${w.id}`,
                    title: `Discord PFP & Banner #${w.id.toUpperCase()}`,
                    subtitle: `${w.resolution || 'HD'} · بروفايل وبنر ديسكورد`,
                    avatarUrl: avatar,
                    bannerUrl: w.path || avatar,
                    sourceUrl: w.url || 'https://wallhaven.cc',
                    sourceName: 'Discord Style · Wallhaven',
                    category: 'discord',
                  });
                }
              }
            } catch {
              // Ignore transient Wallhaven errors
            }
          }
        })()
      );
    }

    if (wantGaming) {
      // 3) Official Valorant API
      requests.push(
        (async () => {
          try {
            const vr = await fetch(
              'https://valorant-api.com/v1/agents?isPlayableCharacter=true',
              { signal: AbortSignal.timeout(4500) }
            );
            if (!vr.ok) return;
            const json = (await vr.json()) as {
              data?: Array<{
                uuid?: string;
                displayName?: string;
                role?: { displayName?: string };
                displayIcon?: string;
                fullPortrait?: string;
              }>;
            };
            const qLower = rawQ.toLowerCase();
            const list = (json.data ?? []).filter((a) => {
              if (!a.displayName || !a.displayIcon) return false;
              if (!qLower) return true;
              return (
                a.displayName.toLowerCase().includes(qLower) ||
                'valorant'.includes(qLower) ||
                (a.role?.displayName ?? '').toLowerCase().includes(qLower)
              );
            });
            for (const a of list.slice(0, rawQ ? 8 : 4)) {
              pushProfile({
                id: `val-${a.uuid ?? a.displayName}`,
                title: `${a.displayName} (VALORANT)`,
                subtitle: `${a.role?.displayName || 'Agent'} · Valorant Official`,
                avatarUrl: a.displayIcon!,
                bannerUrl: a.fullPortrait || null,
                sourceUrl: 'https://playvalorant.com/en-us/agents/',
                sourceName: 'Valorant Official',
                category: 'gaming',
              });
            }
          } catch {
            // Ignore transient Valorant API errors
          }
        })()
      );

      // 4) Steam Official Store HD Game Art & Wallpapers
      requests.push(
        (async () => {
          try {
            const steamTerm = rawQ || 'Cyberpunk Elden Ring Red Dead';
            const sr = await fetch(
              `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(
                steamTerm.slice(0, 80)
              )}&cc=US&l=en`,
              { signal: AbortSignal.timeout(4500) }
            );
            if (!sr.ok) return;
            const sj = (await sr.json()) as {
              items?: Array<{ id?: number; name?: string }>;
            };
            const items = (sj.items ?? []).filter((x) => x.id && x.name);
            const fallbackIds = [1091500, 1245620, 1174180, 730];
            const finalIds =
              items.length > 0
                ? items.slice(0, 6).map((x) => ({ id: x.id!, name: x.name! }))
                : fallbackIds.map((id) => ({ id, name: `Steam App #${id}` }));
            for (const g of finalIds) {
              pushProfile({
                id: `steam-${g.id}`,
                title: g.name,
                subtitle: 'غلاف وبنر HD · Steam Store',
                avatarUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${g.id}/header.jpg`,
                bannerUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${g.id}/page_bg_generated_v6b.jpg`,
                sourceUrl: `https://store.steampowered.com/app/${g.id}/`,
                sourceName: 'Steam Store',
                category: 'gaming',
              });
            }
          } catch {
            // Ignore Steam API errors
          }
        })()
      );

      // 5) Riot Games Official League of Legends DataDragon
      requests.push(
        (async () => {
          try {
            const verRes = await fetch(
              'https://ddragon.leagueoflegends.com/api/versions.json',
              { signal: AbortSignal.timeout(3500) }
            );
            const versions = verRes.ok ? ((await verRes.json()) as string[]) : ['16.24.1'];
            const ver = versions[0] || '16.24.1';
            const champRes = await fetch(
              `https://ddragon.leagueoflegends.com/cdn/${ver}/data/en_US/champion.json`,
              { signal: AbortSignal.timeout(4500) }
            );
            if (!champRes.ok) return;
            const champJson = (await champRes.json()) as {
              data?: Record<
                string,
                { id: string; name: string; title: string }
              >;
            };
            const allChamps = Object.values(champJson.data ?? {});
            const qLower = rawQ.toLowerCase();
            const featured = ['Yasuo', 'Yone', 'Zed', 'Akali', 'Jinx', 'Ahri', 'Kayn', 'Viego', 'Ekko', 'Katarina'];
            const matched = qLower
              ? allChamps.filter(
                  (c) =>
                    c.name.toLowerCase().includes(qLower) ||
                    c.title.toLowerCase().includes(qLower) ||
                    'league'.includes(qLower) ||
                    'lol'.includes(qLower)
                )
              : allChamps.filter((c) => featured.includes(c.id));

            for (const c of matched.slice(0, rawQ ? 8 : 5)) {
              pushProfile({
                id: `lol-${c.id}`,
                title: `${c.name} (LoL)`,
                subtitle: `${c.title} · Riot DataDragon`,
                avatarUrl: `https://ddragon.leagueoflegends.com/cdn/${ver}/img/champion/${c.id}.png`,
                bannerUrl: `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${c.id}_0.jpg`,
                sourceUrl: `https://www.leagueoflegends.com/en-us/champions/${c.id.toLowerCase()}/`,
                sourceName: 'League of Legends',
                category: 'gaming',
              });
            }
          } catch {
            // Ignore transient LoL DataDragon errors
          }
        })()
      );
    }

    if (wantAnime) {
      // 6) AniList Official GraphQL
      requests.push(
        (async () => {
          try {
            const gqlQuery = rawQ
              ? `query ($search: String) {
                  chars: Page(perPage: 10) {
                    characters(search: $search, sort: FAVOURITES_DESC) {
                      id
                      name { full native }
                      image { large }
                      siteUrl
                      media(perPage: 1, sort: POPULARITY_DESC) {
                        nodes { title { romaji } bannerImage coverImage { extraLarge } }
                      }
                    }
                  }
                }`
              : `{
                  chars: Page(perPage: 10) {
                    characters(sort: FAVOURITES_DESC) {
                      id
                      name { full native }
                      image { large }
                      siteUrl
                      media(perPage: 1, sort: POPULARITY_DESC) {
                        nodes { title { romaji } bannerImage coverImage { extraLarge } }
                      }
                    }
                  }
                }`;

            const r = await fetch('https://graphql.anilist.co', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(
                rawQ
                  ? { query: gqlQuery, variables: { search: rawQ.slice(0, 80) } }
                  : { query: gqlQuery }
              ),
              signal: AbortSignal.timeout(5500),
            });
            if (!r.ok) return;
            const json = (await r.json()) as {
              data?: {
                chars?: {
                  characters?: Array<{
                    id?: number;
                    name?: { full?: string; native?: string };
                    image?: { large?: string };
                    siteUrl?: string;
                    media?: {
                      nodes?: Array<{
                        title?: { romaji?: string };
                        bannerImage?: string | null;
                        coverImage?: { extraLarge?: string };
                      }>;
                    };
                  }>;
                };
              };
            };

            for (const c of json.data?.chars?.characters ?? []) {
              const avatar = c.image?.large;
              if (!c.name?.full || !avatar) continue;
              const node = c.media?.nodes?.[0];
              pushProfile({
                id: `ani-char-${c.id}`,
                title: c.name.full,
                subtitle: node?.title?.romaji
                  ? `${node.title.romaji} · AniList`
                  : 'AniList Character',
                avatarUrl: avatar,
                bannerUrl: node?.bannerImage || node?.coverImage?.extraLarge || null,
                sourceUrl: c.siteUrl || 'https://anilist.co',
                sourceName: 'AniList',
                category: 'anime',
              });
            }
          } catch {
            // Ignore AniList transient errors
          }
        })()
      );

      // 7) Nekos.best + Otakugifs (Crisp Anime Art + Animated GIFs!)
      requests.push(
        (async () => {
          try {
            const [nekoRes, gifRes1, gifRes2] = await Promise.allSettled([
              fetch('https://nekos.best/api/v2/husbando?amount=4', {
                headers: { 'User-Agent': 'NujuzApp/1.0' },
                signal: AbortSignal.timeout(4000),
              }),
              fetch('https://api.otakugifs.xyz/gif?reaction=cool&format=gif', {
                signal: AbortSignal.timeout(3500),
              }),
              fetch('https://api.otakugifs.xyz/gif?reaction=smug&format=gif', {
                signal: AbortSignal.timeout(3500),
              }),
            ]);

            if (nekoRes.status === 'fulfilled' && nekoRes.value.ok) {
              const nj = (await nekoRes.value.json()) as {
                results?: Array<{ url?: string; artist_name?: string; source_url?: string }>;
              };
              for (const [idx, item] of (nj.results ?? []).entries()) {
                if (!item.url) continue;
                pushProfile({
                  id: `nekos-${idx}-${item.url.slice(-10)}`,
                  title: item.artist_name ? `رسمة أنمي · ${item.artist_name}` : `شخصية أنمي فاخرة #${idx + 1}`,
                  subtitle: 'رسم فني أصلي · Nekos.best',
                  avatarUrl: item.url,
                  bannerUrl: item.url,
                  sourceUrl: item.source_url || 'https://nekos.best',
                  sourceName: 'Nekos.best Art',
                  category: 'anime',
                });
              }
            }

            const gifResponses = [gifRes1, gifRes2];
            for (const [idx, gRes] of gifResponses.entries()) {
              if (gRes.status === 'fulfilled' && gRes.value.ok) {
                const gj = (await gRes.value.json().catch(() => ({}))) as { url?: string };
                if (gj.url) {
                  pushProfile({
                    id: `otakugif-${idx}-${gj.url.slice(-12)}`,
                    title: idx === 0 ? 'صورة متحركة GIF — أسلوب Cool' : 'صورة متحركة GIF — أنمي نادر',
                    subtitle: 'صورة بروفايل متحركة (GIF) · Otakugifs',
                    avatarUrl: gj.url,
                    bannerUrl: gj.url,
                    sourceUrl: 'https://otakugifs.xyz',
                    sourceName: 'OtakuGIFs',
                    category: 'anime',
                    isVideoProfile: true,
                  });
                }
              }
            }
          } catch {
            // Ignore anime art errors
          }
        })()
      );

      // 8) Kitsu.io Anime API
      requests.push(
        (async () => {
          try {
            const kitsuUrl = rawQ
              ? `https://kitsu.io/api/edge/anime?filter[text]=${encodeURIComponent(rawQ.slice(0, 80))}&page[limit]=5`
              : 'https://kitsu.io/api/edge/anime?sort=-userCount&page[limit]=5';
            const kr = await fetch(kitsuUrl, { signal: AbortSignal.timeout(4500) });
            if (!kr.ok) return;
            const kj = (await kr.json()) as {
              data?: Array<{
                id?: string;
                attributes?: {
                  canonicalTitle?: string;
                  slug?: string;
                  posterImage?: { large?: string; original?: string };
                  coverImage?: { large?: string; original?: string } | null;
                };
              }>;
            };
            for (const a of kj.data ?? []) {
              const title = a.attributes?.canonicalTitle;
              const poster = a.attributes?.posterImage?.large || a.attributes?.posterImage?.original;
              const cover = a.attributes?.coverImage?.large || a.attributes?.coverImage?.original || null;
              if (!title || !poster) continue;
              pushProfile({
                id: `kitsu-${a.id}`,
                title,
                subtitle: 'أنمي · Kitsu Official',
                avatarUrl: poster,
                bannerUrl: cover,
                sourceUrl: a.attributes?.slug
                  ? `https://kitsu.io/anime/${a.attributes.slug}`
                  : 'https://kitsu.io',
                sourceName: 'Kitsu',
                category: 'anime',
              });
            }
          } catch {
            // Ignore Kitsu transient errors
          }
        })()
      );
    }

    if (wantVideo) {
      // 9) TVMaze HD Shows & Cinema Scenes
      requests.push(
        (async () => {
          try {
            const queries = rawQ
              ? [rawQ.slice(0, 80)]
              : ['Arcane', 'Peaky Blinders', 'Breaking Bad', 'Cyberpunk Edgerunners', 'Mr. Robot', 'The Last of Us'];

            const showObjects: Array<{
              id?: number;
              name?: string;
              genres?: string[];
              url?: string;
              image?: { medium?: string; original?: string } | null;
            }> = [];

            await Promise.all(
              queries.map(async (term) => {
                const tvRes = await fetch(
                  `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(term)}`,
                  { signal: AbortSignal.timeout(4500) }
                );
                if (!tvRes.ok) return;
                const shows = (await tvRes.json()) as Array<{
                  show?: {
                    id?: number;
                    name?: string;
                    genres?: string[];
                    url?: string;
                    image?: { medium?: string; original?: string } | null;
                  };
                }>;
                const sliceCount = rawQ ? 6 : 1;
                for (const entry of shows.slice(0, sliceCount)) {
                  if (entry.show?.id && entry.show?.image?.original) {
                    showObjects.push(entry.show);
                  }
                }
              })
            );

            await Promise.all(
              showObjects.slice(0, 6).map(async (show) => {
                let bgUrl: string | null = null;
                try {
                  const imgRes = await fetch(`https://api.tvmaze.com/shows/${show.id}/images`, {
                    signal: AbortSignal.timeout(3500),
                  });
                  if (imgRes.ok) {
                    const imgs = (await imgRes.json()) as Array<{
                      type?: string;
                      resolutions?: { original?: { url?: string } };
                    }>;
                    const bg = imgs.find((i) => i.type === 'background' && i.resolutions?.original?.url);
                    bgUrl = bg?.resolutions?.original?.url ?? null;
                  }
                } catch {
                  // Ignore background fetch timeout
                }
                pushProfile({
                  id: `tv-prof-${show.id}`,
                  title: show.name!,
                  subtitle: `${(show.genres && show.genres[0]) || 'مسلسل'} · TVMaze`,
                  avatarUrl: show.image!.original || show.image!.medium || '',
                  bannerUrl: bgUrl || show.image!.original || null,
                  sourceUrl: show.url || 'https://www.tvmaze.com',
                  sourceName: 'TVMaze',
                  category: 'video',
                  isVideoProfile: true,
                });
              })
            );
          } catch {
            // Ignore TVMaze errors
          }
        })()
      );
    }

    if (wantMusic) {
      // 10) Apple Music / iTunes High-Res Album Covers & Video Previews
      requests.push(
        (async () => {
          try {
            const musicTerm = rawQ || 'The Weeknd';
            const mr = await fetch(
              `https://itunes.apple.com/search?term=${encodeURIComponent(musicTerm.slice(0, 80))}&media=music&entity=album&limit=8`,
              { signal: AbortSignal.timeout(4000) }
            );
            if (!mr.ok) return;
            const mj = (await mr.json()) as {
              results?: Array<{
                collectionId?: number;
                collectionName?: string;
                artistName?: string;
                artworkUrl100?: string;
                collectionViewUrl?: string;
              }>;
            };
            for (const al of mj.results ?? []) {
              if (!al.collectionName || !al.artworkUrl100) continue;
              const hiRes = al.artworkUrl100.replace('100x100bb', '600x600bb');
              pushProfile({
                id: `music-${al.collectionId ?? al.collectionName}`,
                title: al.collectionName,
                subtitle: `${al.artistName || 'Artist'} · Apple Music`,
                avatarUrl: hiRes,
                bannerUrl: hiRes,
                sourceUrl: al.collectionViewUrl || 'https://music.apple.com',
                sourceName: 'Apple Music',
                category: 'music',
              });
            }
          } catch {
            // Ignore Apple Music API errors
          }
        })()
      );
    }

    await Promise.all(requests);
    res.json({ profiles: profiles.slice(0, 48) });
  });

  // Add or update a Discord user account (first account stays Primary; subsequent accounts stay Secondary unless promoted)
  app.post('/api/accounts/add', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const rawToken =
      typeof req.body?.userToken === 'string'
        ? req.body.userToken.trim().replace(/^"(.*)"$/, '$1')
        : '';

    const result = await connectDiscordAccountToSession(session, rawToken, {
      preserveSelection: session.accounts.size > 0,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      state: session.state,
      addedAccountId: result.account.id,
    });
  });

  app.post('/api/accounts/bulk-add', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const rawList = Array.isArray(req.body?.tokens) ? (req.body.tokens as unknown[]) : [];
    const tokens = Array.from(
      new Set(
        rawList
          .filter((t): t is string => typeof t === 'string')
          .map((t) => t.trim().replace(/^"(.*)"$/, '$1'))
          .filter(Boolean)
      )
    ).slice(0, 10);

    if (tokens.length === 0) {
      res.status(400).json({ error: 'يرجى إدخال توكن واحد على الأقل.' });
      return;
    }

    let addedCount = 0;
    const failed: Array<{ preview: string; error: string }> = [];
    for (const token of tokens) {
      const r = await connectDiscordAccountToSession(session, token, {
        preserveSelection: session.accounts.size > 0,
      });
      if (r.ok) {
        addedCount += 1;
      } else {
        failed.push({
          preview: `${token.slice(0, 6)}...`,
          error: r.error,
        });
      }
    }

    syncAccountsArray(session);
    res.json({
      state: session.state,
      addedCount,
      failed,
    });
  });

  app.post('/api/accounts/reconnect-all', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    if (session.accounts.size === 0 && !session.botToken) {
      res.status(400).json({ error: 'لا توجد حسابات أو بوت مرتبط لإعادة الاتصال.' });
      return;
    }
    for (const acc of session.accounts.values()) {
      connectAccountGateway(session, acc, false);
    }
    if (session.botToken) {
      connectBotGateway(session, session.botToken, false);
    }
    syncAccountsArray(session);
    addLog(session, 'bot', 'تم تجديد وتثبيت اتصال 24/7 لجميع الحسابات والبوت فوراً.', 'info');
    res.json({ state: session.state });
  });

  app.post('/api/accounts/quick-status', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const allowedOnline: DiscordOnlineStatus[] = ['online', 'idle', 'dnd', 'invisible'];
    const targetAccountId =
      typeof req.body?.accountId === 'string' && session.accounts.has(req.body.accountId.trim())
        ? req.body.accountId.trim()
        : session.state.selectedAccountId ?? session.state.primaryAccountId;

    const currentEffective = getEffectiveAccountPresence(session, targetAccountId);
    const onlineStatus: DiscordOnlineStatus = allowedOnline.includes(req.body?.onlineStatus)
      ? req.body.onlineStatus
      : currentEffective.onlineStatus || 'online';

    const nextCustomText =
      typeof req.body?.customStatusText === 'string'
        ? req.body.customStatusText.trim().slice(0, 128)
        : currentEffective.customStatusText ?? '';
    const nextCustomEmoji =
      typeof req.body?.customStatusEmoji === 'string'
        ? req.body.customStatusEmoji.trim().slice(0, 16)
        : currentEffective.customStatusEmoji ?? '';

    const updatedPresence: PresenceConfig = {
      ...currentEffective,
      onlineStatus,
      customStatusText: nextCustomText,
      customStatusEmoji: nextCustomEmoji,
      active:
        currentEffective.active ||
        Boolean(nextCustomText || nextCustomEmoji) ||
        currentEffective.activities.some((a) => a.enabled && a.name.trim()),
    };

    if (!session.state.accountPresences) session.state.accountPresences = {};
    if (targetAccountId) {
      session.state.accountPresences[targetAccountId] = updatedPresence;
    }
    if (
      updatedPresence.applyToAllAccounts ||
      !targetAccountId ||
      targetAccountId === session.state.selectedAccountId
    ) {
      session.state.presence = updatedPresence;
    }

    for (const acc of session.accounts.values()) {
      acc.lastPresenceSignature = '';
    }
    syncAllAccountsPresence(session);
    persistSessionPreferences(session);
    addLog(session, 'presence', `تم تحديث حالة التواجد السريع (${onlineStatus}) وحفظها 24/7.`, 'success');
    res.json({ state: session.state });
  });

  app.post('/api/workspace/save-now', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    for (const acc of session.accounts.values()) {
      if (session.ownerKey) {
        saveOwnerAccountToken(session.ownerKey, acc.id, acc.token);
      }
    }
    if (session.ownerKey && session.botToken) {
      saveOwnerBotToken(session.ownerKey, session.botToken);
    }
    persistSessionPreferences(session);
    syncSecurityMeta(session);
    addLog(session, 'bot', 'تم تأكيد حفظ جميع التوكنات والإعدادات في الخزنة المشفرة للأبد.', 'success');
    res.json({
      state: session.state,
      savedAt: session.state.security?.lastSavedAt ?? new Date().toISOString(),
    });
  });

  app.post('/api/accounts/:id/select', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.id || '');
    if (!session.accounts.has(accountId)) {
      res.status(404).json({ error: 'الحساب غير موجود في الجلسة.' });
      return;
    }
    session.state.selectedAccountId = accountId;
    if (!session.state.presence.applyToAllAccounts) {
      const storedForAcc = session.state.accountPresences?.[accountId];
      session.state.presence = storedForAcc
        ? sanitizePresenceConfig(storedForAcc)
        : createDefaultPresenceConfig({ applyToAllAccounts: false });
    }
    syncAccountsArray(session);
    persistSessionPreferences(session);
    res.json({ state: session.state });
  });

  app.post('/api/accounts/:id/set-primary', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.id || '');
    const targetAcc = session.accounts.get(accountId);
    if (!targetAcc) {
      res.status(404).json({ error: 'الحساب غير موجود في الجلسة.' });
      return;
    }
    session.state.primaryAccountId = accountId;
    session.state.selectedAccountId = accountId;
    if (!session.state.presence.applyToAllAccounts) {
      const storedForAcc = session.state.accountPresences?.[accountId];
      session.state.presence = storedForAcc
        ? sanitizePresenceConfig(storedForAcc)
        : createDefaultPresenceConfig({ applyToAllAccounts: false });
    }
    syncAccountsArray(session);
    for (const acc of session.accounts.values()) {
      acc.lastPresenceSignature = '';
    }
    syncAllAccountsPresence(session);
    persistSessionPreferences(session);
    addLog(session, 'bot', `تم تعيين (${targetAcc.summary.username}) كالحساب الأساسي للحضور والمهام.`, 'success');
    res.json({ state: session.state });
  });

  app.post('/api/accounts/:id/remove', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.id || '');
    const acc = session.accounts.get(accountId);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    closeVoiceWebSocket(acc.voice, true);
    closeGatewayHandle(acc.gw, true);
    session.accounts.delete(accountId);
    if (session.ownerKey) {
      removeOwnerAccountToken(session.ownerKey, accountId);
    }
    delete session.state.accountVoiceConfigs[accountId];
    if (session.state.accountPresences) {
      delete session.state.accountPresences[accountId];
    }
    session.state.voiceConfig.watchStreamAccountIds =
      session.state.voiceConfig.watchStreamAccountIds.filter((id) => id !== accountId);
    if (session.state.selectedAccountId === accountId) {
      session.state.selectedAccountId = null;
    }
    syncAccountsArray(session);
    persistSessionPreferences(session);
    addLog(session, 'bot', `تم فصل الحساب (${acc.summary.username}) وحذفه من الخزنة.`, 'info');
    res.json({ state: session.state });
  });

  app.post('/api/accounts/:id/refresh-quests', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.id || '');
    const acc = session.accounts.get(accountId) ?? getSelectedAccount(session);
    if (!acc) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    const sinceLastMs = Date.now() - acc.lastQuestsFetchMs;
    if (!acc.summary.lastQuestsError && sinceLastMs < 8000) {
      res.json({ state: session.state });
      return;
    }
    try {
      const quests = await fetchRealQuests(session, acc);
      syncAccountsArray(session);
      addLog(
        session,
        'quests',
        `تم تحديث مهام حساب (${acc.summary.username}): ${quests.length} مهمة نشطة.`,
        'info'
      );
      res.json({ state: session.state });
    } catch (err) {
      syncAccountsArray(session);
      res.status(502).json({
        error: err instanceof Error ? err.message : 'تعذر تحديث المهام من ديسكورد.',
      });
    }
  });

  app.post('/api/quests/safety-mode', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    session.state.safeQuestMode = Boolean(req.body?.safeQuestMode);
    persistSessionPreferences(session);
    addLog(
      session,
      'quests',
      session.state.safeQuestMode
        ? 'تم تفعيل وضع الحماية من حظر الكويستات (إنجاز متسلسل وتوقيت بشري آمن).'
        : 'تم التبديل إلى التشغيل المتوازي للمهام.',
      'info'
    );
    res.json({ state: session.state });
  });

  app.post('/api/quests/include-desktop-play', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    session.state.includeDesktopPlayInAutoSolve = Boolean(req.body?.includeDesktopPlayInAutoSolve);
    persistSessionPreferences(session);

    if (session.state.autoSolveNewQuests && session.accounts.size > 0) {
      await Promise.allSettled(
        Array.from(session.accounts.values()).map((acc) =>
          autoScanAndSolveAccountQuests(session, acc)
        )
      );
      syncAccountsArray(session);
    }

    addLog(
      session,
      'quests',
      session.state.includeDesktopPlayInAutoSolve
        ? 'تم تضمين مهام لعب الكمبيوتر (15 دقيقة) في الحل التلقائي مع ألعاب داخل ديسكورد والفيديو.'
        : 'التركيز التلقائي الآن على ألعاب وأنشطة داخل ديسكورد والفيديو والبث (ويمكن تشغيل مهام الكمبيوتر يدوياً).',
      'info'
    );
    res.json({ state: session.state });
  });

  app.post('/api/quests/auto-solve', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    session.state.autoSolveNewQuests = Boolean(req.body?.autoSolveNewQuests);
    if (!session.state.autoSolveNewQuests) {
      session.state.nextAutoQuestScanAt = null;
    } else {
      session.state.nextAutoQuestScanAt = new Date(Date.now() + 30_000).toISOString();
    }
    persistSessionPreferences(session);

    if (session.state.autoSolveNewQuests && session.accounts.size > 0) {
      await Promise.allSettled(
        Array.from(session.accounts.values()).map((acc) =>
          autoScanAndSolveAccountQuests(session, acc)
        )
      );
      syncAccountsArray(session);
    }

    addLog(
      session,
      'quests',
      session.state.autoSolveNewQuests
        ? 'تم تفعيل الحل التلقائي الفوري للمهام (ألعاب وأنشطة داخل ديسكورد، الفيديو، والبث كل 30 ثانية).'
        : 'تم إيقاف الفحص التلقائي كل 30 ثانية.',
      'info'
    );
    res.json({ state: session.state });
  });

  const handleStartAllForAccount = (session: ServerSession, account: AccountRuntime): number => {
    const includeDesktop = Boolean(session.state.includeDesktopPlayInAutoSolve);
    account.questCooldownUntilMs.clear();
    account.lastQuestErrorById.clear();
    const incomplete = account.summary.quests.filter(
      (q) => q.status === 'available' && isQuestAutoSolveEligible(q.type, includeDesktop)
    );
    if (incomplete.length === 0) return 0;

    account.summary.quests = startAllIncompleteQuests(
      account.summary.quests,
      session.state.safeQuestMode,
      includeDesktop
    );
    syncAccountsArray(session);
    syncAccountPresence(session, account);

    for (const q of account.summary.quests) {
      if (q.status === 'running') {
        account.nextQuestTickAt.set(q.id, 0);
        void sendRealQuestTick(session, account, q);
      }
    }
    return incomplete.length;
  };

  app.post('/api/quests/start-all', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const account = getSelectedAccount(session);
    if (!account) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    const count = handleStartAllForAccount(session, account);
    if (count > 0) {
      addLog(
        session,
        'quests',
        session.state.safeQuestMode
          ? `بدأ الطابور الآمن لإنجاز ${count} مهمة واحدة تلو الأخرى لحماية حساب (${account.summary.username}).`
          : `بدأ إنجاز ${count} مهام على حساب (${account.summary.username}).`,
        'success'
      );
    }
    res.json({ state: session.state });
  });

  app.post('/api/accounts/:id/quests/start-all', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.id || '');
    const account = session.accounts.get(accountId);
    if (!account) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const count = handleStartAllForAccount(session, account);
    if (count > 0) {
      addLog(
        session,
        'quests',
        `بدأ إنجاز ${count} مهمة على حساب (${account.summary.username}) بشكل مستقل دون تغيير الحساب الأساسي.`,
        'success'
      );
    }
    res.json({ state: session.state });
  });

  app.post('/api/quests/start-all-accounts', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    if (session.accounts.size === 0) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    let totalStarted = 0;
    let affectedAccounts = 0;
    for (const acc of session.accounts.values()) {
      const n = handleStartAllForAccount(session, acc);
      if (n > 0) {
        totalStarted += n;
        affectedAccounts += 1;
      }
    }
    if (totalStarted > 0) {
      addLog(
        session,
        'quests',
        `تم تشغيل المهام بالتوازي عبر ${affectedAccounts} حسابات (${totalStarted} مهمة) مع حماية الليميت.`,
        'success'
      );
    }
    res.json({ state: session.state, startedCount: totalStarted });
  });

  const handleToggleAccountQuest = async (
    session: ServerSession,
    account: AccountRuntime,
    questId: string
  ): Promise<{ ok: true } | { ok: false; status: number; error: string }> => {
    const quest = account.summary.quests.find((q) => q.id === questId);
    if (!quest) {
      return { ok: false, status: 404, error: 'المهمة غير موجودة أو انتهت صلاحيتها.' };
    }
    if (quest.status === 'completed') {
      return { ok: true };
    }

    const nextStatus = quest.status === 'running' ? 'available' : 'running';
    quest.status = nextStatus;
    quest.lastError = null;
    account.questCooldownUntilMs.delete(quest.id);
    account.lastQuestErrorById.delete(quest.id);
    syncAccountsArray(session);
    syncAccountPresence(session, account);

    if (nextStatus === 'running') {
      if (quest.type === 'STREAM_ON_DESKTOP' && !account.summary.voiceConnected) {
        const indCfg = session.state.accountVoiceConfigs[account.id];
        if (indCfg && validateSnowflake(indCfg.guildId) && validateSnowflake(indCfg.channelId)) {
          indCfg.enabled = true;
          indCfg.goLiveEnabled = true;
          persistSessionPreferences(session);
          syncVoiceAndStreamGateway(session);
        } else if (
          account.id === (session.state.primaryAccountId ?? session.state.selectedAccountId) &&
          !session.state.voiceSession.connected &&
          validateSnowflake(session.state.voiceConfig.guildId) &&
          validateSnowflake(session.state.voiceConfig.channelId)
        ) {
          session.state.voiceConfig.goLiveEnabled = true;
          session.state.voiceSession.connected = true;
          session.state.voiceSession.accountInRoom = true;
          session.state.voiceSession.isStreaming = true;
          persistSessionPreferences(session);
          syncVoiceAndStreamGateway(session);
        }
      }
      account.nextQuestTickAt.set(quest.id, 0);
      await sendRealQuestTick(session, account, quest);
      addLog(
        session,
        'quests',
        `بدأ إنجاز مهمة «${quest.title}» على حساب (${account.summary.username}).`,
        'info'
      );
    } else {
      account.nextAutoQueueAt = 0;
      addLog(session, 'quests', `تم إيقاف مهمة «${quest.title}» مؤقتاً (${account.summary.username}).`, 'warning');
    }

    return { ok: true };
  };

  app.post('/api/quests/:id/toggle', requireSession, async (req: AuthedRequest, res) => {
    const questId = String(req.params.id || '');
    const session = req.engineSession!;
    const account = getSelectedAccount(session);
    if (!account) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    const r = await handleToggleAccountQuest(session, account, questId);
    if (!r.ok) {
      res.status(r.status).json({ error: r.error });
      return;
    }
    res.json({ state: session.state });
  });

  app.post('/api/accounts/:id/quests/:questId/toggle', requireSession, async (req: AuthedRequest, res) => {
    const accountId = String(req.params.id || '');
    const questId = String(req.params.questId || '');
    const session = req.engineSession!;
    const account = session.accounts.get(accountId);
    if (!account) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    const r = await handleToggleAccountQuest(session, account, questId);
    if (!r.ok) {
      res.status(r.status).json({ error: r.error });
      return;
    }
    res.json({ state: session.state });
  });

  // Refresh real Discord profile & all account badges
  app.post('/api/accounts/:id/profile/refresh', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.id || '');
    const acc = session.accounts.get(accountId) ?? getSelectedAccount(session);
    if (!acc) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    const profile = await fetchDiscordProfileAndBadges(session, acc);
    if (!profile) {
      res.status(502).json({ error: 'تعذر جلب بيانات البروفايل والشارات من ديسكورد حالياً.' });
      return;
    }
    addLog(
      session,
      'profile',
      `تم تحديث بروفايل (${acc.summary.username}) وجلب ${profile.badges.length} شارة.`,
      'info'
    );
    res.json({ state: session.state });
  });

  // Update real Discord Display Name (global_name), Bio, Avatar, Banner & Accent Color with Automatic Backup
  app.post('/api/accounts/:id/profile/update', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.id || '');
    const acc = session.accounts.get(accountId) ?? getSelectedAccount(session);
    if (!acc) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    if (Date.now() < acc.rateLimitedUntilMs) {
      const secs = Math.ceil((acc.rateLimitedUntilMs - Date.now()) / 1000);
      res.status(429).json({ error: `الحساب في فترة تهدئة مؤقتة (${secs} ثانية) لحمايته.` });
      return;
    }

    const formatDiscordPatchError = (status: number, rawBody: string): string => {
      try {
        const parsed = JSON.parse(rawBody) as {
          message?: string;
          code?: number;
          captcha_key?: unknown;
          mfa?: unknown;
          errors?: Record<string, unknown>;
        };
        if (parsed.captcha_key) {
          return 'طلب ديسكورد التحقق البشري (Captcha) قبل تعديل هذا الحقل — جرّب التعديل من تطبيق ديسكورد مرة أو انتظر قليلاً.';
        }
        if (parsed.mfa || parsed.code === 60003) {
          return 'حسابك محمي بالتحقق بخطوتين (2FA/MFA) — يطلب ديسكورد تأكيد الرمز من التطبيق لتعديل بعض بيانات الحساب.';
        }
        const errJson = parsed.errors ? JSON.stringify(parsed.errors).slice(0, 140) : '';
        return `رفض ديسكورد التعديل (${status}): ${parsed.message || 'خطأ غير محدد'}${errJson ? ` — ${errJson}` : ''}`;
      } catch {
        return `رفض ديسكورد التعديل (${status})${rawBody ? `: ${rawBody.slice(0, 120)}` : ''}`;
      }
    };

    const globalName =
      typeof req.body?.globalName === 'string' ? req.body.globalName.trim().slice(0, 32) : undefined;
    const bio =
      typeof req.body?.bio === 'string' ? req.body.bio.trim().slice(0, 190) : undefined;
    const avatarSource =
      typeof req.body?.avatarDataUri === 'string' && req.body.avatarDataUri.trim()
        ? req.body.avatarDataUri.trim()
        : typeof req.body?.avatarUrl === 'string' && req.body.avatarUrl.trim()
          ? req.body.avatarUrl.trim()
          : undefined;
    const bannerSource =
      typeof req.body?.bannerDataUri === 'string' && req.body.bannerDataUri.trim()
        ? req.body.bannerDataUri.trim()
        : typeof req.body?.bannerUrl === 'string' && req.body.bannerUrl.trim()
          ? req.body.bannerUrl.trim()
          : undefined;
    const rawAccentInput =
      typeof req.body?.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.accentColor.trim())
        ? req.body.accentColor.trim().toLowerCase()
        : undefined;

    if (
      globalName === undefined &&
      bio === undefined &&
      avatarSource === undefined &&
      bannerSource === undefined &&
      rawAccentInput === undefined
    ) {
      res.status(400).json({ error: 'يرجى اختيار صورة أو بنر أو تعديل الاسم/البايو أولاً.' });
      return;
    }

    try {
      // 1) Save automatic backup of current Discord profile BEFORE applying changes
      if (!acc.summary.profile) {
        await fetchDiscordProfileAndBadges(session, acc);
      }
      await createAndStoreProfileBackup(
        session,
        acc,
        `نسخة تلقائية قبل التعديل (${new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })})`
      );

      const headers = await buildDiscordUserHeaders(acc.token);
      const warnings: string[] = [];
      let anySucceeded = false;

      // 2) Resolve Avatar & Banner to Data URIs if provided
      const hasFullNitro = (acc.summary.profile?.premiumType ?? 0) === 2;
      let avatarDataUri: string | null = null;
      if (avatarSource) {
        avatarDataUri = await resolveImageSourceToDataUri(avatarSource);
        if (!avatarDataUri) {
          warnings.push(
            'تعذر قبول صيغة هذه الصورة في ديسكورد (ديسكورد يقبل JPG أو PNG أو GIF فقط) — يمكنك استخدام زر «تحميل الصورة» بالأسفل لحفظها.'
          );
        }
      }

      let bannerDataUri: string | null = null;
      if (bannerSource) {
        if (!hasFullNitro) {
          warnings.push(
            'بنر البروفايل يتطلب اشتراك Discord Nitro الكامل على حسابك — يمكنك تحميل البنر بالضغط على زر «تحميل البنر».'
          );
        } else {
          bannerDataUri = await resolveImageSourceToDataUri(bannerSource);
          if (!bannerDataUri) {
            warnings.push('تعذر تحميل صورة البنر المختارة بصيغة متوافقة مع ديسكورد.');
          }
        }
      }

      // 3) Update /users/@me (global_name and/or avatar)
      const currentGlobalName = acc.summary.profile?.globalName ?? acc.summary.globalName;
      const shouldSendName =
        globalName !== undefined && globalName.length > 0 && globalName !== currentGlobalName;
      const mePatch: Record<string, unknown> = {};
      if (shouldSendName) mePatch.global_name = globalName;
      if (avatarDataUri) mePatch.avatar = avatarDataUri;

      if (Object.keys(mePatch).length > 0) {
        const meRes = await fetch(`${DISCORD_API_V9}/users/@me`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(mePatch),
        });
        if (meRes.status === 429) {
          const rate = (await meRes.json().catch(() => ({}))) as { retry_after?: number };
          triggerAccountRateLimit(session, acc, Number(rate.retry_after) || 20, 'تعديل الحساب');
          res.status(429).json({ error: 'تم إيقاف التعديل مؤقتاً لحماية الحساب من الليميت.' });
          return;
        }
        if (meRes.ok) {
          anySucceeded = true;
          const updatedMe = (await meRes.json().catch(() => null)) as {
            id?: string;
            global_name?: string | null;
            avatar?: string | null;
          } | null;
          if (updatedMe && acc.summary.profile) {
            if (updatedMe.global_name !== undefined) {
              acc.summary.globalName = updatedMe.global_name ?? acc.summary.username;
              acc.summary.profile.globalName = acc.summary.globalName;
            }
            if (updatedMe.avatar && /^[a-zA-Z0-9_-]+$/.test(updatedMe.avatar)) {
              const newAvatarUrl = `https://cdn.discordapp.com/avatars/${acc.id}/${updatedMe.avatar}.${
                updatedMe.avatar.startsWith('a_') ? 'gif' : 'png'
              }?size=256`;
              acc.summary.avatarUrl = newAvatarUrl;
              acc.summary.profile.avatarUrl = newAvatarUrl;
            }
          }
        } else {
          const errTxt = await meRes.text().catch(() => '');
          // If both avatar & global_name failed together, retry each individually
          if (mePatch.avatar && mePatch.global_name) {
            const retryAvatar = await fetch(`${DISCORD_API_V9}/users/@me`, {
              method: 'PATCH',
              headers,
              body: JSON.stringify({ avatar: mePatch.avatar }),
            });
            if (retryAvatar.ok) {
              anySucceeded = true;
              warnings.push('تم تحديث الصورة بنجاح، بينما رفض ديسكورد تغيير الاسم المعروض (ربما بسبب مهلة التغيير أو التحقق).');
            } else {
              const retryName = await fetch(`${DISCORD_API_V9}/users/@me`, {
                method: 'PATCH',
                headers,
                body: JSON.stringify({ global_name: mePatch.global_name }),
              });
              if (retryName.ok) {
                anySucceeded = true;
                warnings.push('تم تحديث الاسم بنجاح، بينما رفض ديسكورد الصورة المختارة (استخدم زر تحميل الصورة لحفظها).');
              } else {
                res.status(400).json({ error: formatDiscordPatchError(meRes.status, errTxt) });
                return;
              }
            }
          } else {
            res.status(400).json({ error: formatDiscordPatchError(meRes.status, errTxt) });
            return;
          }
        }
      }

      // 4) Update /users/@me/profile (bio, accent_color, banner)
      const currentBio = acc.summary.profile?.bio ?? '';
      const currentAccent = acc.summary.profile?.accentColor?.toLowerCase() ?? null;
      const shouldSendBio = bio !== undefined && bio !== currentBio;
      const shouldSendAccent =
        hasFullNitro &&
        rawAccentInput !== undefined &&
        rawAccentInput !== currentAccent &&
        rawAccentInput !== '#5865f2';
      const accentInt = shouldSendAccent ? parseInt(rawAccentInput!.slice(1), 16) : undefined;

      const profilePatch: Record<string, unknown> = {};
      if (shouldSendBio || (bio !== undefined && Object.keys(mePatch).length === 0 && !bannerDataUri && !shouldSendAccent)) {
        profilePatch.bio = bio;
      }
      if (accentInt !== undefined) profilePatch.accent_color = accentInt;
      if (bannerDataUri) profilePatch.banner = bannerDataUri;

      if (Object.keys(profilePatch).length > 0) {
        const profPatchRes = await fetch(`${DISCORD_API_V9}/users/@me/profile`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(profilePatch),
        });
        if (profPatchRes.status === 429) {
          const rate = (await profPatchRes.json().catch(() => ({}))) as { retry_after?: number };
          triggerAccountRateLimit(session, acc, Number(rate.retry_after) || 20, 'تعديل البروفايل');
          warnings.push('تم إبطاء تعديل البايو/البنر لحماية الحساب من الليميت.');
        } else if (profPatchRes.ok) {
          anySucceeded = true;
        } else {
          const profErrTxt = await profPatchRes.text().catch(() => '');
          if ((bannerDataUri || accentInt !== undefined) && bio !== undefined) {
            const bioOnlyRes = await fetch(`${DISCORD_API_V9}/users/@me/profile`, {
              method: 'PATCH',
              headers,
              body: JSON.stringify({ bio }),
            });
            if (bioOnlyRes.ok) {
              anySucceeded = true;
              warnings.push('ملاحظة: ديسكورد يشترط اشتراك Nitro لرفع صورة البنر وتلوين الخلفية، بينما تم تطبيق الصورة والبايو بنجاح.');
            } else {
              const bioErr = await bioOnlyRes.text().catch(() => '');
              if (!anySucceeded) {
                res.status(400).json({ error: formatDiscordPatchError(bioOnlyRes.status, bioErr) });
                return;
              }
              warnings.push(formatDiscordPatchError(bioOnlyRes.status, bioErr));
            }
          } else if (!anySucceeded) {
            res.status(400).json({ error: formatDiscordPatchError(profPatchRes.status, profErrTxt) });
            return;
          } else {
            warnings.push(formatDiscordPatchError(profPatchRes.status, profErrTxt));
          }
        }
      }

      if (!anySucceeded && warnings.length > 0) {
        res.status(400).json({ error: warnings.join(' ') });
        return;
      }

      await fetchDiscordProfileAndBadges(session, acc);
      syncAccountsArray(session);
      addLog(
        session,
        'profile',
        `تم تحديث بروفايل (${acc.summary.username}) على ديسكورد وحفظ نسخة احتياطية سابقة.`,
        warnings.length > 0 ? 'warning' : 'success'
      );
      res.json({
        state: session.state,
        warning: warnings.length > 0 ? warnings.join(' ') : undefined,
      });
    } catch {
      res.status(502).json({ error: 'تعذر الاتصال بخوادم ديسكورد لتحديث البروفايل.' });
    }
  });

  // Restore a saved Previous Profile Backup back to Discord
  app.post('/api/accounts/:id/profile/restore', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.id || '');
    const acc = session.accounts.get(accountId) ?? getSelectedAccount(session);
    if (!acc) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    const backupId = typeof req.body?.backupId === 'string' ? req.body.backupId.trim() : '';
    const list = loadProfileBackupsForOwnerAccount(session.ownerKey, acc.id);
    const target = backupId ? list.find((b) => b.id === backupId) : list[0];
    if (!target) {
      res.status(404).json({ error: 'لا توجد نسخة سابقة محفوظة لهذا الحساب.' });
      return;
    }

    try {
      const headers = await buildDiscordUserHeaders(acc.token);
      const warnings: string[] = [];

      const mePatch: Record<string, unknown> = {};
      if (target.globalName && target.globalName !== acc.summary.globalName) {
        mePatch.global_name = target.globalName;
      }
      if (target.avatarDataUri) {
        mePatch.avatar = target.avatarDataUri;
      }
      if (Object.keys(mePatch).length > 0) {
        const r = await fetch(`${DISCORD_API_V9}/users/@me`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(mePatch),
        });
        if (!r.ok && mePatch.avatar && mePatch.global_name) {
          await fetch(`${DISCORD_API_V9}/users/@me`, {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ avatar: mePatch.avatar }),
          }).catch(() => undefined);
          warnings.push('تمت استعادة الصورة، بينما تعذر تغيير الاسم حالياً.');
        }
      }

      const profPatch: Record<string, unknown> = { bio: target.bio || '' };
      if (target.accentColor && /^#[0-9a-fA-F]{6}$/.test(target.accentColor)) {
        profPatch.accent_color = parseInt(target.accentColor.slice(1), 16);
      }
      if (target.bannerDataUri) {
        profPatch.banner = target.bannerDataUri;
      }
      const pr = await fetch(`${DISCORD_API_V9}/users/@me/profile`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(profPatch),
      });
      if (!pr.ok && profPatch.banner) {
        delete profPatch.banner;
        await fetch(`${DISCORD_API_V9}/users/@me/profile`, {
          method: 'PATCH',
          headers,
          body: JSON.stringify(profPatch),
        }).catch(() => undefined);
        warnings.push('تمت استعادة الصورة والبايو (استعادة البنر تتطلب Nitro).');
      }

      await fetchDiscordProfileAndBadges(session, acc);
      syncAccountsArray(session);
      addLog(
        session,
        'profile',
        `تمت استعادة النسخة السابقة لبروفايل (${acc.summary.username}) على ديسكورد.`,
        'success'
      );
      res.json({
        state: session.state,
        warning: warnings.length > 0 ? warnings.join(' ') : undefined,
      });
    } catch {
      res.status(502).json({ error: 'تعذر استعادة البروفايل السابق من ديسكورد.' });
    }
  });

  // Check reachability & Discord Media Proxy readiness for ALL activity images
  app.post('/api/presence/check-images', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const incomingList = Array.isArray(req.body?.activities)
      ? (req.body.activities as Partial<ActivityItem>[])
      : [];
    const selected = getSelectedAccount(session);
    const publicOrigin = getPublicOriginFromRequest(req);
    const results: ActivityImageCheckResult[] = [];

    for (const raw of incomingList) {
      const activityType = Number(raw?.activityType ?? 0) as ActivityType;
      const rawUrl = typeof raw?.imageUrl === 'string' ? raw.imageUrl.trim() : '';
      if (!rawUrl) continue;

      if (rawUrl.startsWith('mp:')) {
        results.push({
          activityType,
          url: rawUrl,
          reachable: true,
          contentType: 'image/discord-proxy',
          discordAssetReady: true,
          resolvedAsset: rawUrl,
          effectiveAppId: raw.applicationId ?? FALLBACK_DISCORD_RPC_APP_IDS[0],
          message: 'جاهزة وموثقة بصيغة Discord Media Proxy.',
        });
        continue;
      }

      const checkUrl = toResolvableExternalUrl(rawUrl, publicOrigin) ?? sanitizeHttpUrl(rawUrl);
      let reachable = false;
      let contentType: string | null = null;

      if (rawUrl.startsWith('/src/assets/images/')) {
        const safeFile = path.basename(rawUrl);
        reachable = fs.existsSync(path.resolve(process.cwd(), 'src/assets/images', safeFile));
        contentType = reachable ? 'image/jpeg' : null;
      } else if (rawUrl.startsWith('/api/media/')) {
        const id = rawUrl.slice('/api/media/'.length).split('.')[0];
        let entry = uploadedMediaMap.get(id);
        if (!entry && /^[a-f0-9]{16,32}$/.test(id)) {
          const disk = loadUploadedMediaFromDisk(id);
          if (disk) {
            entry = { mime: disk.mime, data: disk.data, createdAt: Date.now() };
            uploadedMediaMap.set(id, entry);
          }
        }
        reachable = Boolean(entry);
        contentType = entry?.mime ?? null;
      } else if (checkUrl.startsWith('http://') || checkUrl.startsWith('https://')) {
        try {
          const imgRes = await fetch(checkUrl, {
            method: 'GET',
            headers: { 'User-Agent': DISCORD_DESKTOP_UA },
            signal: AbortSignal.timeout(4500),
          });
          const ct = (imgRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
          reachable = imgRes.ok && ct.startsWith('image/');
          contentType = ct || null;
        } catch {
          reachable = false;
        }
      }

      let resolvedAsset: string | null = null;
      let effectiveAppId: string | null = null;
      if (selected && reachable) {
        const resolved = await resolveSingleExternalAsset(
          selected.token,
          rawUrl,
          [raw.applicationId, DEFAULT_APP_ID_BY_ACTIVITY_TYPE[activityType], session.botUserId],
          publicOrigin
        );
        if (resolved) {
          resolvedAsset = resolved.assetPath;
          effectiveAppId = resolved.appId;
        }
      }

      const message = !reachable
        ? 'تعذر الوصول للصورة أو الرابط لا يشير إلى ملف صورة صالح.'
        : selected
          ? resolvedAsset
            ? 'الصورة صالحة وتم تجهيزها للظهور في ديسكورد بنجاح.'
            : publicOrigin === null && rawUrl.startsWith('/')
              ? 'الصورة تظهر بالمعاينة، لكن لإرسالها لديسكورد استخدم رابط إنترنت عام (https://).'
              : 'الصورة متاحة، لكن ديسكورد رفض تحويل هذا الرابط عبر Media Proxy.'
          : 'الصورة صالحة وتعمل بالمعاينة (اربط حسابك لإتمام فحص ديسكورد المباشر).';

      results.push({
        activityType,
        url: rawUrl,
        reachable,
        contentType,
        discordAssetReady: Boolean(resolvedAsset),
        resolvedAsset,
        effectiveAppId,
        message,
      });
    }

    res.json({ results });
  });

  // Scheduled or Simultaneous Multi-Activity Presence Studio (Playing + Listening + Watching + Streaming + Competing)
  app.post('/api/presence/set', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    if (session.accounts.size === 0) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً لتفعيل الحالة.' });
      return;
    }

    const allowedOnline: DiscordOnlineStatus[] = ['online', 'idle', 'dnd', 'invisible'];
    const onlineStatus: DiscordOnlineStatus = allowedOnline.includes(req.body?.onlineStatus)
      ? req.body.onlineStatus
      : 'online';
    const applyToAllAccounts = Boolean(req.body?.applyToAllAccounts);
    const scheduleMode: PresenceScheduleMode =
      req.body?.scheduleMode === 'scheduled' ? 'scheduled' : 'simultaneous';
    const keepAlive247 =
      typeof req.body?.keepAlive247 === 'boolean'
        ? req.body.keepAlive247
        : session.state.presence.keepAlive247 !== false;
    const customStatusText =
      typeof req.body?.customStatusText === 'string'
        ? req.body.customStatusText.trim().slice(0, 128)
        : '';
    const customStatusEmoji =
      typeof req.body?.customStatusEmoji === 'string'
        ? req.body.customStatusEmoji.trim().slice(0, 16)
        : '';
    const timezone =
      typeof req.body?.timezone === 'string' && req.body.timezone.trim()
        ? req.body.timezone.trim().slice(0, 64)
        : session.state.presence.timezone || 'Asia/Riyadh';

    const sanitizeHHMM = (val: unknown, fallback: string): string => {
      if (typeof val !== 'string') return fallback;
      const m = val.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
      if (!m) return fallback;
      return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
    };

    const allowedTypes: ActivityType[] = [0, 2, 3, 1, 5];
    const incomingList = Array.isArray(req.body?.activities) ? req.body.activities : [];
    const sanitizedActivities: ActivityItem[] = allowedTypes.map((t) => {
      const raw = incomingList.find((x: unknown) => {
        if (!x || typeof x !== 'object') return false;
        return Number((x as { activityType?: unknown }).activityType) === t;
      }) as Partial<ActivityItem> | undefined;

      const defaults = createDefaultActivityItem(t);
      const rawImg = typeof raw?.imageUrl === 'string' ? raw.imageUrl.trim().slice(0, 400) : '';
      const safeImg = rawImg.startsWith('mp:') ? rawImg : sanitizeHttpUrl(rawImg);
      const rawDuration = Number(raw?.durationMinutes);
      const durationMinutes =
        Number.isFinite(rawDuration) && rawDuration > 0 && rawDuration <= 720
          ? Math.round(rawDuration)
          : null;

      const rawDurationSeconds = Number(raw?.durationSeconds);
      const durationSeconds =
        Number.isFinite(rawDurationSeconds) && rawDurationSeconds > 0 && rawDurationSeconds <= 86400
          ? Math.round(rawDurationSeconds)
          : durationMinutes
            ? durationMinutes * 60
            : null;

      const rawTimerMode = raw?.timerMode;
      const timerMode: ActivityTimerMode =
        rawTimerMode === 'countup_limit' || rawTimerMode === 'countdown'
          ? rawTimerMode
          : 'countup_open';

      const sanitizedEpisodesQueue: QueueEpisodeItem[] = Array.isArray(raw?.episodesQueue)
        ? raw.episodesQueue
            .filter((ep) => ep && typeof ep === 'object')
            .slice(0, 150)
            .map((ep, idx) => ({
              id: typeof ep.id === 'string' && ep.id ? ep.id.slice(0, 80) : `ep-${idx + 1}`,
              season: Math.max(1, Math.round(Number(ep.season) || 1)),
              episode: Math.max(1, Math.round(Number(ep.episode) || idx + 1)),
              title: typeof ep.title === 'string' ? ep.title.trim().slice(0, 100) : `الحلقة ${idx + 1}`,
              durationSeconds: Math.max(60, Math.min(86400, Math.round(Number(ep.durationSeconds) || 1440))),
              url: typeof ep.url === 'string' ? sanitizeHttpUrl(ep.url) : '',
            }))
        : [];

      const sanitizedTracksQueue: QueueTrackItem[] = Array.isArray(raw?.tracksQueue)
        ? raw.tracksQueue
            .filter((tr) => tr && typeof tr === 'object' && typeof tr.title === 'string' && tr.title.trim())
            .slice(0, 50)
            .map((tr, idx) => ({
              id: typeof tr.id === 'string' && tr.id ? tr.id.slice(0, 80) : `tr-${idx + 1}`,
              title: tr.title.trim().slice(0, 128),
              artist: typeof tr.artist === 'string' ? tr.artist.trim().slice(0, 128) : '',
              album: typeof tr.album === 'string' ? tr.album.trim().slice(0, 128) : '',
              genre: typeof tr.genre === 'string' ? tr.genre.trim().slice(0, 64) : '',
              coverUrl: sanitizeHttpUrl(typeof tr.coverUrl === 'string' ? tr.coverUrl : ''),
              trackViewUrl: sanitizeHttpUrl(typeof tr.trackViewUrl === 'string' ? tr.trackViewUrl : ''),
              durationSeconds: Math.max(15, Math.min(3600, Math.round(Number(tr.durationSeconds) || 180))),
            }))
        : [];

      const maxQueueIdx =
        t === 2
          ? Math.max(0, sanitizedTracksQueue.length - 1)
          : t === 3
            ? Math.max(0, sanitizedEpisodesQueue.length - 1)
            : 0;
      const rawQueueIdx = Number(raw?.currentQueueIndex);
      const currentQueueIndex =
        Number.isFinite(rawQueueIdx) && rawQueueIdx >= 0
          ? Math.min(maxQueueIdx, Math.round(rawQueueIdx))
          : 0;

      return createDefaultActivityItem(t, {
        enabled: Boolean(raw?.enabled),
        name: typeof raw?.name === 'string' ? raw.name.trim().slice(0, 128) : '',
        details: typeof raw?.details === 'string' ? raw.details.trim().slice(0, 128) : '',
        stateText: typeof raw?.stateText === 'string' ? raw.stateText.trim().slice(0, 128) : '',
        streamUrl: sanitizeHttpUrl(typeof raw?.streamUrl === 'string' ? raw.streamUrl : '') || 'https://twitch.tv/discord',
        imageUrl: safeImg,
        imageText: typeof raw?.imageText === 'string' ? raw.imageText.trim().slice(0, 128) : '',
        button1Label: typeof raw?.button1Label === 'string' ? raw.button1Label.trim().slice(0, 32) : '',
        button1Url: sanitizeHttpUrl(typeof raw?.button1Url === 'string' ? raw.button1Url : ''),
        button2Label: typeof raw?.button2Label === 'string' ? raw.button2Label.trim().slice(0, 32) : '',
        button2Url: sanitizeHttpUrl(typeof raw?.button2Url === 'string' ? raw.button2Url : ''),
        applicationId:
          typeof raw?.applicationId === 'string' && validateSnowflake(raw.applicationId)
            ? raw.applicationId.trim()
            : null,
        startedAt:
          Boolean(raw?.enabled)
            ? typeof raw?.startedAt === 'string' && Number.isFinite(Date.parse(raw.startedAt))
              ? raw.startedAt
              : new Date().toISOString()
            : null,
        scheduleEnabled: typeof raw?.scheduleEnabled === 'boolean' ? raw.scheduleEnabled : false,
        startTime: sanitizeHHMM(raw?.startTime, defaults.startTime),
        endTime: sanitizeHHMM(raw?.endTime, defaults.endTime),
        episodeNumber:
          typeof raw?.episodeNumber === 'string' ? raw.episodeNumber.trim().slice(0, 48) : '',
        seasonNumber:
          typeof raw?.seasonNumber === 'string' ? raw.seasonNumber.trim().slice(0, 24) : '',
        showId:
          typeof raw?.showId === 'string' && raw.showId.trim()
            ? raw.showId.trim().slice(0, 64)
            : null,
        durationMinutes,
        durationSeconds,
        timerMode,
        autoStopOnTimerEnd: typeof raw?.autoStopOnTimerEnd === 'boolean' ? raw.autoStopOnTimerEnd : true,
        autoAdvanceQueue:
          typeof raw?.autoAdvanceQueue === 'boolean' ? raw.autoAdvanceQueue : t === 2 || t === 3,
        currentQueueIndex,
        episodesQueue: sanitizedEpisodesQueue,
        tracksQueue: sanitizedTracksQueue,
      });
    });

    const targetAccountId =
      typeof req.body?.targetAccountId === 'string' && session.accounts.has(req.body.targetAccountId.trim())
        ? req.body.targetAccountId.trim()
        : session.state.selectedAccountId ?? session.state.primaryAccountId;

    const activeEnabled = sanitizedActivities.filter((a) => a.enabled && a.name.trim());
    const hasCustomStatus = Boolean(customStatusText || customStatusEmoji);
    if (activeEnabled.length === 0 && !hasCustomStatus) {
      const nextStoppedPresence: PresenceConfig = {
        ...session.state.presence,
        active: false,
        onlineStatus,
        applyToAllAccounts,
        scheduleMode,
        timezone,
        keepAlive247,
        customStatusText,
        customStatusEmoji,
        activities: sanitizedActivities,
        startedAt: null,
      };
      if (!session.state.accountPresences) session.state.accountPresences = {};
      if (targetAccountId) {
        session.state.accountPresences[targetAccountId] = nextStoppedPresence;
      }
      if (applyToAllAccounts || targetAccountId === session.state.selectedAccountId || !targetAccountId) {
        session.state.presence = nextStoppedPresence;
      }
      for (const acc of session.accounts.values()) {
        acc.lastPresenceSignature = '';
      }
      persistSessionPreferences(session);
      syncAllAccountsPresence(session);
      addLog(
        session,
        'presence',
        `تم تحديث وضع التواجد (${onlineStatus}) وإيقاف الحالات المخصصة.`,
        'info'
      );
      res.json({ state: session.state, assetWarnings: [] });
      return;
    }

    const targetAccount = (targetAccountId ? session.accounts.get(targetAccountId) : null) ?? getSelectedAccount(session);
    const publicOrigin = getPublicOriginFromRequest(req);
    if (publicOrigin) {
      session.lastPublicOrigin = publicOrigin;
    }
    let assetWarnings: string[] = [];
    if (targetAccount && activeEnabled.length > 0) {
      const resolution = await resolveExternalAssetsForActivities(
        targetAccount.token,
        activeEnabled,
        session.botUserId,
        publicOrigin
      );
      assetWarnings = resolution.failedNames;
    }

    const savedPresence: PresenceConfig = {
      ...session.state.presence,
      active: true,
      onlineStatus,
      applyToAllAccounts,
      scheduleMode,
      timezone,
      keepAlive247,
      customStatusText,
      customStatusEmoji,
      activities: sanitizedActivities,
      startedAt: new Date().toISOString(),
    };

    if (!session.state.accountPresences) session.state.accountPresences = {};
    if (targetAccountId) {
      session.state.accountPresences[targetAccountId] = savedPresence;
    }
    if (applyToAllAccounts || targetAccountId === session.state.selectedAccountId || !targetAccountId) {
      session.state.presence = savedPresence;
    } else if (applyToAllAccounts !== session.state.presence.applyToAllAccounts) {
      session.state.presence = {
        ...session.state.presence,
        applyToAllAccounts,
      };
    }

    for (const acc of session.accounts.values()) {
      acc.lastPresenceSignature = '';
    }
    persistSessionPreferences(session);
    syncAllAccountsPresence(session);

    const activeNow = resolveActiveScheduledActivities(savedPresence, Date.now());
    const customLabel = [customStatusEmoji, customStatusText].filter(Boolean).join(' ');
    const summaryLabels =
      activeEnabled.length === 0 && customLabel
        ? `حالة شخصية: ${customLabel}`
        : scheduleMode === 'scheduled'
          ? activeNow.length > 0
            ? `النشط الآن: ${activeNow[0].name}`
            : `تمت جدولة (${activeEnabled.length}) حالات حسب أوقاتها`
          : activeEnabled
              .map((a) => `${getActivityTypeLabel(a.activityType).split(' ')[0]}: ${a.name}`)
              .join(' + ');

    addLog(
      session,
      'presence',
      `تم تفعيل وبث الحالات (${scheduleMode === 'scheduled' ? 'حسب الوقت' : 'معاً في نفس الوقت'}) لحساب (${targetAccount?.summary.username || 'النشط'}): ${summaryLabels}${
        applyToAllAccounts ? ' على جميع الحسابات' : ''
      }.${assetWarnings.length > 0 ? ` (تنبيه صور: ${assetWarnings.join('، ')})` : ''}`,
      assetWarnings.length > 0 ? 'warning' : 'success'
    );
    res.json({ state: session.state, assetWarnings });
  });

  app.post('/api/presence/clear', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const targetAccountId =
      typeof req.body?.targetAccountId === 'string' && session.accounts.has(req.body.targetAccountId.trim())
        ? req.body.targetAccountId.trim()
        : session.state.selectedAccountId ?? session.state.primaryAccountId;

    const clearedPresence: PresenceConfig = {
      ...getEffectiveAccountPresence(session, targetAccountId),
      active: false,
      startedAt: null,
      customStatusText: '',
      customStatusEmoji: '',
      activities: getEffectiveAccountPresence(session, targetAccountId).activities.map((a) => ({
        ...a,
        enabled: false,
        startedAt: null,
      })),
    };
    if (!session.state.accountPresences) session.state.accountPresences = {};
    if (targetAccountId) {
      session.state.accountPresences[targetAccountId] = clearedPresence;
    }
    if (session.state.presence.applyToAllAccounts || targetAccountId === session.state.selectedAccountId || !targetAccountId) {
      session.state.presence = clearedPresence;
    }
    for (const acc of session.accounts.values()) {
      acc.lastPresenceSignature = '';
    }
    persistSessionPreferences(session);
    syncAllAccountsPresence(session);
    addLog(session, 'presence', 'تم إيقاف الحالات المخصصة وإلغاء جميع المؤقتات فوراً.', 'info');
    res.json({ state: session.state });
  });

  app.post('/api/presence/broadcast', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    if (session.accounts.size === 0) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً لإعادة البث.' });
      return;
    }
    const origin = getPublicOriginFromRequest(req);
    if (origin) {
      session.lastPublicOrigin = origin;
    }
    const selected = getSelectedAccount(session);
    const effectiveSelected = getEffectiveAccountPresence(session, selected?.id);
    const activeEnabled = effectiveSelected.activities.filter((a) => a.enabled && a.name.trim());
    if (selected && activeEnabled.length > 0) {
      await resolveExternalAssetsForActivities(
        selected.token,
        activeEnabled,
        session.botUserId,
        origin
      ).catch(() => undefined);
    }
    for (const acc of session.accounts.values()) {
      acc.lastPresenceSignature = '';
    }
    syncAllAccountsPresence(session);
    addLog(session, 'presence', 'تمت إعادة بث الحالة والنشاط المخصص إلى ديسكورد فوراً.', 'success');
    res.json({ state: session.state });
  });

  app.post('/api/discord/connect-bot', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const rawToken = typeof req.body?.botToken === 'string' ? req.body.botToken.trim() : '';
    const result = await connectBotTokenToSession(session, rawToken);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ state: session.state });
  });

  app.post('/api/discord/disconnect', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    for (const acc of session.accounts.values()) {
      if (acc.summary.voiceConnected && acc.summary.voiceGuildId) {
        if (acc.summary.isStreaming && acc.summary.voiceChannelId) {
          sendGatewayPayload(acc.gw, 19, {
            stream_key: `guild:${acc.summary.voiceGuildId}:${acc.summary.voiceChannelId}:${acc.id}`,
          });
        }
        sendGatewayPayload(acc.gw, 4, {
          guild_id: acc.summary.voiceGuildId,
          channel_id: null,
          self_mute: true,
          self_deaf: true,
        });
      }
      closeVoiceWebSocket(acc.voice, true);
      closeGatewayHandle(acc.gw, true);
    }
    session.accounts.clear();
    closeVoiceWebSocket(session.botVoice, true);
    closeGatewayHandle(session.botGw, true);
    session.botToken = null;
    session.botUserId = null;
    if (session.ownerKey) {
      clearOwnerVaultTokens(session.ownerKey);
    }
    session.state = createInitialEngineState();
    persistSessionPreferences(session);
    addLog(session, 'bot', 'تم فصل جميع الحسابات والبوت وتنظيف الخزنة المشفرة.', 'info');
    res.json({ state: session.state });
  });

  app.post('/api/voice/config', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const body = req.body ?? {};
    const guildId =
      typeof body.guildId === 'string' ? body.guildId.trim() : session.state.voiceConfig.guildId;
    const channelId =
      typeof body.channelId === 'string'
        ? body.channelId.trim()
        : session.state.voiceConfig.channelId;

    if (!validateSnowflake(guildId) || !validateSnowflake(channelId)) {
      res.status(400).json({
        error: 'معرف السيرفر أو الروم الصوتي غير صالح (17 إلى 20 رقماً).',
      });
      return;
    }

    const watchIds: string[] = Array.isArray(body.watchStreamAccountIds)
      ? body.watchStreamAccountIds.filter((id: unknown) => typeof id === 'string' && validateSnowflake(id))
      : session.state.voiceConfig.watchStreamAccountIds;

    session.state.voiceConfig = {
      guildId,
      guildName:
        typeof body.guildName === 'string' && body.guildName.trim()
          ? body.guildName.trim().slice(0, 64)
          : session.state.voiceConfig.guildName,
      channelId,
      channelName:
        typeof body.channelName === 'string' && body.channelName.trim()
          ? body.channelName.trim().slice(0, 64)
          : session.state.voiceConfig.channelName,
      selfMute: typeof body.selfMute === 'boolean' ? body.selfMute : session.state.voiceConfig.selfMute,
      selfDeaf: typeof body.selfDeaf === 'boolean' ? body.selfDeaf : session.state.voiceConfig.selfDeaf,
      autoReconnect:
        typeof body.autoReconnect === 'boolean'
          ? body.autoReconnect
          : session.state.voiceConfig.autoReconnect,
      goLiveEnabled:
        typeof body.goLiveEnabled === 'boolean'
          ? body.goLiveEnabled
          : session.state.voiceConfig.goLiveEnabled,
      watcherEnabled:
        typeof body.watcherEnabled === 'boolean'
          ? body.watcherEnabled
          : session.state.voiceConfig.watcherEnabled,
      streamQuality: body.streamQuality === '1080p60' ? '1080p60' : '720p30',
      watchStreamAccountIds: watchIds,
    };

    persistSessionPreferences(session);
    if (session.state.voiceSession.connected) {
      syncVoiceAndStreamGateway(session);
    }

    addLog(
      session,
      'voice',
      `تم حفظ إعدادات الروم الصوتي (${session.state.voiceConfig.channelName}).`,
      'info'
    );
    res.json({ state: session.state });
  });

  app.post('/api/voice/join', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const { guildId, channelId, channelName, goLiveEnabled, watcherEnabled, watchStreamAccountIds } =
      session.state.voiceConfig;

    if (!validateSnowflake(guildId) || !validateSnowflake(channelId)) {
      res.status(400).json({ error: 'يرجى تحديد السيرفر والروم الصوتي أولاً.' });
      return;
    }
    const broadcaster = getSelectedAccount(session);
    if (!broadcaster && !session.botToken) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أو البوت أولاً لدخول الروم الصوتي.' });
      return;
    }

    const activeWatchers = watchStreamAccountIds.filter(
      (id) => id !== broadcaster?.id && session.accounts.has(id)
    ).length;
    const watcherActive = watcherEnabled && (session.state.bot.connected || activeWatchers > 0);

    session.state.voiceSession = {
      ...session.state.voiceSession,
      connected: true,
      accountInRoom: Boolean(broadcaster),
      watcherInRoom: watcherActive,
      isStreaming: Boolean(broadcaster && goLiveEnabled),
      viewerCount:
        broadcaster && goLiveEnabled && watcherActive
          ? activeWatchers + (session.state.bot.connected ? 1 : 0)
          : 0,
      lastHeartbeatAt: new Date().toISOString(),
    };

    persistSessionPreferences(session);
    syncVoiceAndStreamGateway(session);
    addLog(
      session,
      'voice',
      `تم الدخول وحفظ الجلسة في الروم الصوتي «${channelName}» بنجاح.`,
      'success'
    );
    res.json({ state: session.state });
  });

  app.post('/api/voice/leave', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    session.state.voiceSession = {
      ...session.state.voiceSession,
      connected: false,
      accountInRoom: false,
      watcherInRoom: false,
      isStreaming: false,
      viewerCount: 0,
    };
    persistSessionPreferences(session);
    syncVoiceAndStreamGateway(session);
    addLog(session, 'voice', 'تمت مغادرة الروم الصوتي وإيقاف البث.', 'warning');
    res.json({ state: session.state });
  });

  // Per-account simultaneous voice room controls (each account can enter a different server & channel at the same time)
  app.post('/api/voice/accounts/:accountId/join', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.accountId || '').trim();
    const acc = session.accounts.get(accountId);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود في جلستك الحالية.' });
      return;
    }

    const prev = session.state.accountVoiceConfigs[accountId];
    const body = req.body ?? {};
    const guildId =
      typeof body.guildId === 'string' && body.guildId.trim()
        ? body.guildId.trim()
        : prev?.guildId || session.state.voiceConfig.guildId;
    const channelId =
      typeof body.channelId === 'string' && body.channelId.trim()
        ? body.channelId.trim()
        : prev?.channelId || session.state.voiceConfig.channelId;

    if (!validateSnowflake(guildId) || !validateSnowflake(channelId)) {
      res.status(400).json({ error: 'يرجى تحديد السيرفر والروم الصوتي الصالح لهذا الحساب.' });
      return;
    }

    const matchedGuild = acc.summary.guilds.find((g) => g.id === guildId);
    const matchedCh = matchedGuild?.voiceChannels.find((c) => c.id === channelId);
    const guildName =
      typeof body.guildName === 'string' && body.guildName.trim()
        ? body.guildName.trim().slice(0, 100)
        : matchedGuild?.name || prev?.guildName || `سيرفر (${guildId.slice(-4)})`;
    const channelName =
      typeof body.channelName === 'string' && body.channelName.trim()
        ? body.channelName.trim().slice(0, 100)
        : matchedCh?.name || prev?.channelName || `روم (${channelId.slice(-4)})`;

    session.state.accountVoiceConfigs[accountId] = {
      accountId,
      enabled: true,
      guildId,
      guildName,
      channelId,
      channelName,
      selfMute: typeof body.selfMute === 'boolean' ? body.selfMute : (prev?.selfMute ?? true),
      selfDeaf: typeof body.selfDeaf === 'boolean' ? body.selfDeaf : (prev?.selfDeaf ?? true),
      autoReconnect:
        typeof body.autoReconnect === 'boolean' ? body.autoReconnect : (prev?.autoReconnect ?? true),
      goLiveEnabled:
        typeof body.goLiveEnabled === 'boolean' ? body.goLiveEnabled : (prev?.goLiveEnabled ?? false),
    };

    persistSessionPreferences(session);
    syncVoiceAndStreamGateway(session);
    addLog(
      session,
      'voice',
      `دخل حساب (${acc.summary.username}) الروم المستقل «${channelName}» في «${guildName}»${
        session.state.accountVoiceConfigs[accountId].goLiveEnabled ? ' مع بث Go-Live' : ''
      }.`,
      'success'
    );
    res.json({ state: session.state });
  });

  app.post('/api/voice/accounts/:accountId/leave', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.accountId || '').trim();
    const acc = session.accounts.get(accountId);
    if (!acc) {
      res.status(404).json({ error: 'الحساب غير موجود في جلستك الحالية.' });
      return;
    }

    const cfg = session.state.accountVoiceConfigs[accountId];
    const activeGuild = acc.summary.voiceGuildId || cfg?.guildId;
    const activeChan = acc.summary.voiceChannelId || cfg?.channelId;
    if (cfg) {
      cfg.enabled = false;
    }
    closeVoiceWebSocket(acc.voice, true);
    if (acc.summary.gatewayStatus === 'ready' && activeGuild && validateSnowflake(activeGuild)) {
      if (acc.summary.isStreaming && activeChan && validateSnowflake(activeChan)) {
        sendGatewayPayload(acc.gw, 19, {
          stream_key: `guild:${activeGuild}:${activeChan}:${acc.id}`,
        });
      }
      sendGatewayPayload(acc.gw, 4, {
        guild_id: activeGuild,
        channel_id: null,
        self_mute: true,
        self_deaf: true,
      });
    }
    acc.summary.voiceConnected = false;
    acc.summary.voiceWsConnected = false;
    acc.summary.voiceGuildId = null;
    acc.summary.voiceGuildName = null;
    acc.summary.voiceChannelId = null;
    acc.summary.voiceChannelName = null;
    acc.summary.isStreaming = false;

    persistSessionPreferences(session);
    syncVoiceAndStreamGateway(session);
    addLog(session, 'voice', `خرج حساب (${acc.summary.username}) من الروم الصوتي.`, 'warning');
    res.json({ state: session.state });
  });

  app.post('/api/voice/accounts/join-all', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    if (session.accounts.size === 0) {
      res.status(400).json({ error: 'يرجى ربط حساب واحد على الأقل أولاً.' });
      return;
    }
    let joinedCount = 0;
    for (const acc of session.accounts.values()) {
      const existing = session.state.accountVoiceConfigs[acc.id];
      const fallbackGuild = acc.summary.guilds[0];
      const guildId =
        existing?.guildId && validateSnowflake(existing.guildId)
          ? existing.guildId
          : validateSnowflake(session.state.voiceConfig.guildId)
            ? session.state.voiceConfig.guildId
            : fallbackGuild?.id || '';
      const channelId =
        existing?.channelId && validateSnowflake(existing.channelId)
          ? existing.channelId
          : validateSnowflake(session.state.voiceConfig.channelId)
            ? session.state.voiceConfig.channelId
            : fallbackGuild?.voiceChannels[0]?.id || '';
      if (!validateSnowflake(guildId) || !validateSnowflake(channelId)) continue;
      const g = acc.summary.guilds.find((x) => x.id === guildId);
      const c = g?.voiceChannels.find((x) => x.id === channelId);
      session.state.accountVoiceConfigs[acc.id] = {
        accountId: acc.id,
        enabled: true,
        guildId,
        guildName: existing?.guildName || g?.name || session.state.voiceConfig.guildName || `سيرفر (${guildId.slice(-4)})`,
        channelId,
        channelName: existing?.channelName || c?.name || session.state.voiceConfig.channelName || `روم (${channelId.slice(-4)})`,
        selfMute: existing?.selfMute ?? session.state.voiceConfig.selfMute,
        selfDeaf: existing?.selfDeaf ?? session.state.voiceConfig.selfDeaf,
        autoReconnect: existing?.autoReconnect ?? true,
        goLiveEnabled: existing?.goLiveEnabled ?? session.state.voiceConfig.goLiveEnabled,
      };
      joinedCount += 1;
    }
    if (joinedCount === 0) {
      res.status(400).json({ error: 'يرجى اختيار روم صوتي صالح لحساب واحد على الأقل أولاً.' });
      return;
    }
    persistSessionPreferences(session);
    syncVoiceAndStreamGateway(session);
    addLog(session, 'voice', `تم إدخال ${joinedCount} حساب في روماتهم الصوتية بالتوازي.`, 'success');
    res.json({ state: session.state });
  });

  app.post('/api/voice/accounts/leave-all', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    for (const acc of session.accounts.values()) {
      const cfg = session.state.accountVoiceConfigs[acc.id];
      const activeGuild = acc.summary.voiceGuildId || cfg?.guildId;
      const activeChan = acc.summary.voiceChannelId || cfg?.channelId;
      if (cfg) cfg.enabled = false;
      closeVoiceWebSocket(acc.voice, true);
      if (acc.summary.gatewayStatus === 'ready' && activeGuild && validateSnowflake(activeGuild)) {
        if (acc.summary.isStreaming && activeChan && validateSnowflake(activeChan)) {
          sendGatewayPayload(acc.gw, 19, {
            stream_key: `guild:${activeGuild}:${activeChan}:${acc.id}`,
          });
        }
        sendGatewayPayload(acc.gw, 4, {
          guild_id: activeGuild,
          channel_id: null,
          self_mute: true,
          self_deaf: true,
        });
      }
      acc.summary.voiceConnected = false;
      acc.summary.voiceWsConnected = false;
      acc.summary.voiceGuildId = null;
      acc.summary.voiceGuildName = null;
      acc.summary.voiceChannelId = null;
      acc.summary.voiceChannelName = null;
      acc.summary.isStreaming = false;
    }
    session.state.voiceSession = {
      ...session.state.voiceSession,
      connected: false,
      accountInRoom: false,
      watcherInRoom: false,
      isStreaming: false,
      viewerCount: 0,
    };
    persistSessionPreferences(session);
    syncVoiceAndStreamGateway(session);
    addLog(session, 'voice', 'تم إخراج جميع الحسابات من كافة الرومات الصوتية.', 'warning');
    res.json({ state: session.state });
  });

  app.get('/api/uptime/ping', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const reqOrigin = getPublicOriginFromRequest(req);
    if (reqOrigin) {
      recordPublicOrigin(null, reqOrigin);
    }
    if (listSavedOwnerWorkspaces().length > 0) {
      void bootSavedWorkspaces();
    }

    let connectedAccounts = 0;
    let readyAccounts = 0;
    let activeVoiceCount = 0;
    let readyBots = 0;

    for (const session of sessions.values()) {
      for (const acc of session.accounts.values()) {
        connectedAccounts += 1;
        if (acc.voice.voiceWsConnected || acc.summary.voiceConnected) {
          activeVoiceCount += 1;
        }
        if (acc.summary.gatewayStatus === 'ready') {
          readyAccounts += 1;
          if (acc.voice.expectedGuildId && acc.voice.expectedChannelId && !acc.voice.voiceWsConnected) {
            acc.voice.lastJoinSignature = '';
            syncVoiceAndStreamGateway(session);
          }
        } else if (
          acc.gw.lastCloseCode !== 4004 &&
          !acc.gw.intentionalClose &&
          (!acc.gw.ws || acc.gw.ws.readyState !== WebSocket.OPEN) &&
          !acc.gw.reconnectTimer
        ) {
          connectAccountGateway(session, acc, true);
        }
      }
      if (session.botToken) {
        if (session.state.bot.gatewayStatus === 'ready') {
          readyBots += 1;
        } else if (
          session.botGw.lastCloseCode !== 4004 &&
          !session.botGw.intentionalClose &&
          (!session.botGw.ws || session.botGw.ws.readyState !== WebSocket.OPEN) &&
          !session.botGw.reconnectTimer
        ) {
          connectBotGateway(session, session.botToken, true);
        }
      }
    }

    res.json({
      ok: true,
      status: 'alive',
      startedAt: serverStartedAtIso,
      publicOrigin: persistedPublicOrigin,
      lastSelfPingAt: lastSelfPingAtIso,
      uptimeSeconds: Math.floor(process.uptime()),
      activeWorkspaces: sessions.size,
      connectedAccounts,
      readyAccounts,
      activeVoiceCount,
      readyBots,
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/uptime/heal', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    let healedGateways = 0;
    let healedVoices = 0;

    for (const acc of session.accounts.values()) {
      if (acc.gw.lastCloseCode !== 4004 && (!acc.gw.ws || acc.gw.ws.readyState !== WebSocket.OPEN)) {
        connectAccountGateway(session, acc, false);
        healedGateways += 1;
      } else if (acc.summary.gatewayStatus === 'ready') {
        syncAccountPresence(session, acc);
      }

      if (acc.voice.expectedGuildId && acc.voice.expectedChannelId && !acc.voice.voiceWsConnected) {
        acc.voice.lastJoinSignature = '';
        healedVoices += 1;
      }
    }

    if (session.botToken && session.botGw.lastCloseCode !== 4004 && (!session.botGw.ws || session.botGw.ws.readyState !== WebSocket.OPEN)) {
      connectBotGateway(session, session.botToken, false);
      healedGateways += 1;
    }

    syncVoiceAndStreamGateway(session);
    syncAccountsArray(session);
    addLog(
      session,
      'bot',
      `فحص وإعادة إنعاش 24/7: تم تحديث ${healedGateways} بوابة و${healedVoices} قناة صوتية.`,
      'success'
    );
    res.json({ state: session.state, healedGateways, healedVoices });
  });

  // ===== Full Discord Account Tools & Inspector Routes =====

  app.get('/api/account/inspector', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }

    const headers = await buildDiscordUserHeaders(account.token);
    try {
      const [meRes, relRes, guildsRes, boostRes] = await Promise.all([
        fetch(`${DISCORD_API_V9}/users/@me`, { headers, signal: AbortSignal.timeout(8000) }),
        fetch(`${DISCORD_API_V9}/users/@me/relationships`, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null),
        fetch(`${DISCORD_API_V9}/users/@me/guilds`, { headers, signal: AbortSignal.timeout(8000) }).catch(() => null),
        fetch(`${DISCORD_API_V9}/users/@me/guilds/premium/subscription-slots`, { headers, signal: AbortSignal.timeout(7000) }).catch(() => null),
      ]);

      if (!meRes.ok) {
        res.status(502).json({ error: 'تعذر جلب بيانات الحساب التفصيلية من ديسكورد حالياً.' });
        return;
      }

      const me = (await meRes.json()) as {
        id: string;
        username: string;
        global_name?: string | null;
        mfa_enabled?: boolean;
        verified?: boolean;
        email?: string | null;
        phone?: string | null;
        locale?: string | null;
        premium_type?: number;
        public_flags?: number;
        flags?: number;
      };

      const flagsVal = Number(me.flags || 0) | Number(me.public_flags || 0);
      let hypeSquadHouse: 0 | 1 | 2 | 3 = 0;
      if ((flagsVal & (1 << 6)) !== 0) hypeSquadHouse = 1;
      else if ((flagsVal & (1 << 7)) !== 0) hypeSquadHouse = 2;
      else if ((flagsVal & (1 << 8)) !== 0) hypeSquadHouse = 3;

      if (hypeSquadHouse === 0 && account.summary.profile?.badges) {
        if (account.summary.profile.badges.some((b) => b.id === 'hypesquad_house_1')) hypeSquadHouse = 1;
        else if (account.summary.profile.badges.some((b) => b.id === 'hypesquad_house_2')) hypeSquadHouse = 2;
        else if (account.summary.profile.badges.some((b) => b.id === 'hypesquad_house_3')) hypeSquadHouse = 3;
      }

      const maskEmail = (email?: string | null) => {
        if (!email || !email.includes('@')) return null;
        const [u, d] = email.split('@');
        return `${u.slice(0, 2)}***@${d}`;
      };
      const maskPhone = (phone?: string | null) => {
        if (!phone) return null;
        return `***${phone.slice(-4)}`;
      };

      const rawGuilds = guildsRes && guildsRes.ok
        ? ((await guildsRes.json()) as Array<{
            id: string;
            name: string;
            icon?: string | null;
            owner?: boolean;
          }>)
        : [];

      const guildVoiceMap = new Map(account.summary.guilds.map((g) => [g.id, g]));
      const guilds: AccountGuildInspectorEntry[] = (Array.isArray(rawGuilds) ? rawGuilds : []).map((g) => {
        const gwGuild = guildVoiceMap.get(g.id);
        return {
          id: g.id,
          name: g.name,
          iconUrl:
            g.icon && /^[a-zA-Z0-9_-]+$/.test(g.icon)
              ? `https://cdn.discordapp.com/icons/${g.id}/${g.icon}.png?size=128`
              : null,
          owner: Boolean(g.owner),
          voiceChannelsCount: gwGuild?.voiceChannels.length ?? 0,
          firstVoiceChannelId: gwGuild?.voiceChannels[0]?.id ?? null,
          firstVoiceChannelName: gwGuild?.voiceChannels[0]?.name ?? null,
        };
      });

      const rawRels = relRes && relRes.ok
        ? ((await relRes.json()) as Array<{
            id: string;
            type: number;
            user?: {
              id?: string;
              username?: string;
              global_name?: string | null;
              avatar?: string | null;
            };
          }>)
        : [];
      const relList = Array.isArray(rawRels) ? rawRels : [];
      const mappedRels: AccountRelationshipSummary[] = relList.slice(0, 120).map((r) => {
        const uid = r.user?.id || r.id;
        const av = r.user?.avatar;
        return {
          id: uid,
          type: Number(r.type || 1),
          username: r.user?.username || 'user',
          globalName: r.user?.global_name || r.user?.username || 'Discord User',
          avatarUrl:
            av && /^[a-zA-Z0-9_-]+$/.test(av)
              ? `https://cdn.discordapp.com/avatars/${uid}/${av}.png?size=64`
              : null,
        };
      });

      const rawSlots = boostRes && boostRes.ok
        ? ((await boostRes.json()) as Array<{
            id?: string;
            cooldown_ends_at?: string | null;
            premium_guild_subscription?: { guild_id?: string | null } | null;
          }>)
        : [];
      const boostSlots: NitroBoostSlotInfo[] = (Array.isArray(rawSlots) ? rawSlots : []).map((s, idx) => ({
        id: typeof s.id === 'string' && s.id ? s.id : `slot-${idx + 1}`,
        guildId: s.premium_guild_subscription?.guild_id ?? null,
        cooldownEndsAt: typeof s.cooldown_ends_at === 'string' ? s.cooldown_ends_at : null,
      }));

      const created = decodeDiscordSnowflakeTimestamp(me.id);
      const details: AccountInspectorDetails = {
        id: me.id,
        username: me.username,
        globalName: me.global_name ?? me.username,
        createdAt: created?.createdAtIso ?? null,
        accountAgeDays: created?.ageDays ?? null,
        mfaEnabled: Boolean(me.mfa_enabled),
        verified: Boolean(me.verified),
        emailMasked: maskEmail(me.email),
        phoneMasked: maskPhone(me.phone),
        locale: me.locale ?? null,
        premiumType: Number(me.premium_type ?? 0),
        hypeSquadHouse,
        boostedSlotsCount: boostSlots.length || (Number(me.premium_type) === 2 ? 2 : 0),
        boostSlots,
        guildsCount: guilds.length || account.summary.guilds.length,
        ownedGuildsCount: guilds.filter((g) => g.owner).length,
        guilds,
        relationships: {
          totalFriends: relList.filter((r) => r.type === 1).length,
          blocked: relList.filter((r) => r.type === 2).length,
          pendingIncoming: relList.filter((r) => r.type === 3).length,
          pendingOutgoing: relList.filter((r) => r.type === 4).length,
          list: mappedRels,
        },
      };

      res.json({ details });
    } catch {
      res.status(502).json({ error: 'تعذر فحص تفاصيل الحساب من ديسكورد.' });
    }
  });

  // ===== 24/7 Channel Auto-Sender / Bump Bot Scheduler Routes =====
  app.post('/api/scheduler/update', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const rawTasks = Array.isArray(req.body?.tasks) ? req.body.tasks : [];
    const cleanTasks: ScheduledMessageTask[] = [];
    for (let i = 0; i < Math.min(5, rawTasks.length); i += 1) {
      const t = rawTasks[i] as Partial<ScheduledMessageTask>;
      const guildId = typeof t?.guildId === 'string' ? t.guildId.trim() : '';
      const channelId = typeof t?.channelId === 'string' ? t.channelId.trim() : '';
      if (!t || !validateSnowflake(guildId) || !validateSnowflake(channelId)) continue;
      const content = typeof t.content === 'string' ? t.content.trim().slice(0, 1500) : '';
      if (!content) continue;
      const accountId =
        typeof t.accountId === 'string' && session.accounts.has(t.accountId)
          ? t.accountId
          : getSelectedAccount(session)?.id ?? '';
      cleanTasks.push({
        id: typeof t.id === 'string' && t.id.trim() ? t.id.trim().slice(0, 40) : `sched-${Date.now()}-${i}`,
        accountId,
        guildId,
        guildName: typeof t.guildName === 'string' && t.guildName.trim() ? t.guildName.trim().slice(0, 100) : 'سيرفر',
        channelId,
        channelName: typeof t.channelName === 'string' && t.channelName.trim() ? t.channelName.trim().slice(0, 100) : 'قناة نصية',
        content,
        intervalMinutes: Math.max(5, Math.min(1440, Math.round(Number(t.intervalMinutes) || 120))),
        enabled: Boolean(t.enabled),
        lastSentAt: typeof t.lastSentAt === 'string' ? t.lastSentAt : null,
        sentCount: Math.max(0, Math.round(Number(t.sentCount) || 0)),
        lastError: typeof t.lastError === 'string' ? t.lastError : null,
      });
    }
    session.state.scheduledMessages = cleanTasks;
    persistSessionPreferences(session);
    addLog(
      session,
      'bot',
      `تم تحديث جدول الإرسال التلقائي 24/7 (${cleanTasks.filter((t) => t.enabled).length} مهام نشطة).`,
      'success'
    );
    res.json({ state: session.state });
  });

  app.post('/api/scheduler/:taskId/trigger', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const taskId = String(req.params.taskId || '').trim();
    const list = session.state.scheduledMessages ?? [];
    const idx = list.findIndex((t) => t.id === taskId);
    if (idx === -1) {
      res.status(404).json({ error: 'المهمة المجدولة غير موجودة.' });
      return;
    }
    const task = list[idx];
    const result = await sendScheduledDiscordMessage(session, task);
    const updated = advanceScheduledMessageTask(task, result.ok, result.error ?? null, Date.now());
    session.state.scheduledMessages![idx] = updated;
    persistSessionPreferences(session);
    addLog(
      session,
      'bot',
      result.ok
        ? `تم إرسال الرسالة المجدولة فوراً في «#${task.channelName}».`
        : `تعذر الإرسال الفوري في «#${task.channelName}»: ${result.error || 'خطأ'}`,
      result.ok ? 'success' : 'error'
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'فشل الإرسال إلى القناة.', state: session.state });
      return;
    }
    res.json({ state: session.state });
  });

  // ===== Discord Invite Inspector & Guild Assets Lab =====
  app.get('/api/tools/invite', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const rawCode = typeof req.query.code === 'string' ? req.query.code : '';
    const code = parseDiscordInviteCode(rawCode);
    if (!code) {
      res.status(400).json({ error: 'يرجى إدخال رابط دعوة ديسكورد أو كود دعوة صالح (مثل discord.gg/...).' });
      return;
    }

    const selected = getSelectedAccount(session);
    const headers = selected
      ? await buildDiscordUserHeaders(selected.token)
      : { 'User-Agent': DISCORD_DESKTOP_UA };

    try {
      const r = await fetch(`${DISCORD_API_V9}/invites/${encodeURIComponent(code)}?with_counts=true&with_expiration=true`, {
        headers,
        signal: AbortSignal.timeout(7000),
      });
      if (!r.ok) {
        res.status(r.status === 404 ? 404 : 502).json({
          error: r.status === 404 ? 'رابط الدعوة منتهي الصلاحية أو غير موجود.' : 'تعذر فحص الدعوة من ديسكورد.',
        });
        return;
      }
      const data = (await r.json()) as {
        code?: string;
        expires_at?: string | null;
        approximate_member_count?: number;
        approximate_presence_count?: number;
        guild?: {
          id?: string;
          name?: string;
          icon?: string | null;
          banner?: string | null;
          splash?: string | null;
          description?: string | null;
          verification_level?: number;
          premium_subscription_count?: number;
          vanity_url_code?: string | null;
        };
        channel?: {
          name?: string | null;
          type?: number | null;
        };
        inviter?: {
          id?: string;
          username?: string;
          avatar?: string | null;
        };
      };

      const g = data.guild;
      const gid = g?.id ?? null;
      const iconHash = g?.icon;
      const bannerHash = g?.banner;
      const splashHash = g?.splash;
      const invId = data.inviter?.id;
      const invAv = data.inviter?.avatar;

      const inspection: DiscordInviteInspection = {
        code: data.code || code,
        guildId: gid,
        guildName: g?.name || 'سيرفر ديسكورد',
        guildIconUrl:
          gid && iconHash && /^[a-zA-Z0-9_-]+$/.test(iconHash)
            ? `https://cdn.discordapp.com/icons/${gid}/${iconHash}.${iconHash.startsWith('a_') ? 'gif' : 'png'}?size=256`
            : null,
        guildBannerUrl:
          gid && bannerHash && /^[a-zA-Z0-9_-]+$/.test(bannerHash)
            ? `https://cdn.discordapp.com/banners/${gid}/${bannerHash}.${bannerHash.startsWith('a_') ? 'gif' : 'png'}?size=1024`
            : null,
        guildSplashUrl:
          gid && splashHash && /^[a-zA-Z0-9_-]+$/.test(splashHash)
            ? `https://cdn.discordapp.com/splashes/${gid}/${splashHash}.png?size=1024`
            : null,
        description: g?.description ?? null,
        memberCount: typeof data.approximate_member_count === 'number' ? data.approximate_member_count : null,
        onlineCount: typeof data.approximate_presence_count === 'number' ? data.approximate_presence_count : null,
        verificationLevel: typeof g?.verification_level === 'number' ? g.verification_level : null,
        boostCount: typeof g?.premium_subscription_count === 'number' ? g.premium_subscription_count : null,
        channelName: data.channel?.name ?? null,
        channelType: typeof data.channel?.type === 'number' ? data.channel.type : null,
        inviterUsername: data.inviter?.username ?? null,
        inviterAvatarUrl:
          invId && invAv && /^[a-zA-Z0-9_-]+$/.test(invAv)
            ? `https://cdn.discordapp.com/avatars/${invId}/${invAv}.png?size=128`
            : null,
        expiresAt: data.expires_at ?? null,
        vanityUrlCode: g?.vanity_url_code ?? null,
      };
      res.json({ inspection });
    } catch {
      res.status(502).json({ error: 'تعذر الاتصال بخوادم ديسكورد لفحص الدعوة.' });
    }
  });

  app.get('/api/tools/guild-assets', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const guildId = typeof req.query.guildId === 'string' ? req.query.guildId.trim() : '';
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    if (!validateSnowflake(guildId)) {
      res.status(400).json({ error: 'معرف السيرفر غير صالح.' });
      return;
    }

    const headers = await buildDiscordUserHeaders(account.token);
    try {
      const [emojisRes, stickersRes] = await Promise.all([
        fetch(`${DISCORD_API_V9}/guilds/${guildId}/emojis`, { headers, signal: AbortSignal.timeout(7000) }),
        fetch(`${DISCORD_API_V9}/guilds/${guildId}/stickers`, { headers, signal: AbortSignal.timeout(7000) }).catch(() => null),
      ]);
      if (!emojisRes.ok) {
        res.status(502).json({ error: 'تعذر جلب إيموجيات هذا السيرفر من ديسكورد.' });
        return;
      }
      const rawEmojis = (await emojisRes.json()) as Array<{
        id?: string;
        name?: string;
        animated?: boolean;
      }>;
      const rawStickers = stickersRes && stickersRes.ok
        ? ((await stickersRes.json()) as Array<{
            id?: string;
            name?: string;
            format_type?: number;
          }>)
        : [];

      const guildName = account.summary.guilds.find((g) => g.id === guildId)?.name || `سيرفر (${guildId.slice(-4)})`;
      const result: GuildAssetsResult = {
        guildId,
        guildName,
        emojis: (Array.isArray(rawEmojis) ? rawEmojis : [])
          .filter((e) => typeof e.id === 'string' && validateSnowflake(e.id))
          .map((e) => {
            const animated = Boolean(e.animated);
            return {
              id: e.id!,
              name: e.name || 'emoji',
              animated,
              url: `https://cdn.discordapp.com/emojis/${e.id}.${animated ? 'gif' : 'png'}?size=128`,
            };
          }),
        stickers: (Array.isArray(rawStickers) ? rawStickers : [])
          .filter((s) => typeof s.id === 'string' && validateSnowflake(s.id))
          .map((s) => ({
            id: s.id!,
            name: s.name || 'sticker',
            formatType: Number(s.format_type ?? 1),
            url: `https://media.discordapp.net/stickers/${s.id}.${Number(s.format_type) === 4 ? 'gif' : 'png'}?size=240`,
          })),
      };
      res.json({ assets: result });
    } catch {
      res.status(502).json({ error: 'تعذر تحميل أصول السيرفر من ديسكورد.' });
    }
  });

  app.post('/api/account/hypesquad', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
    const houseId = Number(req.body?.houseId ?? 0);
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    if (![0, 1, 2, 3].includes(houseId)) {
      res.status(400).json({ error: 'رقم منزل HypeSquad غير صالح.' });
      return;
    }

    const sendHouseRequest = async (baseUrl: string, targetHouseId: number) => {
      return discordUserRestFetch(
        session,
        account,
        `${baseUrl}/hypesquad/online`,
        targetHouseId === 0
          ? { method: 'DELETE', signal: AbortSignal.timeout(8000) }
          : {
              method: 'POST',
              body: JSON.stringify({ house_id: targetHouseId }),
              signal: AbortSignal.timeout(8000),
            },
        'تبديل شارة HypeSquad'
      );
    };

    try {
      let discordRes = await sendHouseRequest(DISCORD_API_V9, houseId);

      // Some accounts reject direct switching unless existing house is cleared first
      if (!discordRes.ok && houseId !== 0 && (discordRes.status === 400 || discordRes.status === 403 || discordRes.status === 409)) {
        await sendHouseRequest(DISCORD_API_V9, 0).catch(() => null);
        await new Promise((r) => setTimeout(r, 450));
        discordRes = await sendHouseRequest(DISCORD_API_V9, houseId);
      }

      if (discordRes.status === 404 || discordRes.status === 405) {
        discordRes = await sendHouseRequest(DISCORD_API_V10, houseId);
      }

      if (!discordRes.ok) {
        const rawErrText = await discordRes.text().catch(() => '');
        let parsedErr: { message?: string; code?: number; captcha_key?: unknown } = {};
        try {
          parsedErr = JSON.parse(rawErrText) as typeof parsedErr;
        } catch {
          // Non-JSON response
        }

        let arabicError = `رفض ديسكورد تحديث شارة HypeSquad (رمز HTTP ${discordRes.status}).`;
        if (parsedErr.captcha_key) {
          arabicError = 'يطلب ديسكورد تحقق Captcha لتغيير شارة HypeSquad على هذا الحساب حالياً — يمكنك تنفيذ الطلب من متصفحك مباشرة على discord.com/app ثم الضغط على «تحديث».';
        } else if (parsedErr.code === 60003) {
          arabicError = 'يطلب ديسكورد تأكيد التحقق بخطوتين (2FA) لإتمام تغيير HypeSquad على هذا الحساب.';
        } else if (discordRes.status === 404 || discordRes.status === 403) {
          arabicError = `أوقف ديسكورد نقطة تغيير HypeSquad لهذا الحساب أو رفض التعديل (HTTP ${discordRes.status}${parsedErr.message ? `: ${parsedErr.message}` : ''}).`;
        } else if (discordRes.status === 429) {
          arabicError = 'تم تفعيل التهدئة المؤقتة لحماية الحساب — انتظر دقيقة وحاول مجدداً.';
        } else if (parsedErr.message) {
          arabicError = `رفض ديسكورد الطلب (HTTP ${discordRes.status}): ${parsedErr.message}`;
        }

        addLog(
          session,
          'profile',
          `تعذر تبديل HypeSquad لحساب (${account.summary.username}): HTTP ${discordRes.status}${parsedErr.message ? ` · ${parsedErr.message}` : ''}.`,
          'error'
        );
        res.status(discordRes.status >= 400 && discordRes.status < 600 ? discordRes.status : 400).json({
          error: arabicError,
        });
        return;
      }

      // Allow Discord edge flags cache to propagate briefly before verifying actual profile/flags
      await new Promise((r) => setTimeout(r, 450));
      await fetchDiscordProfileAndBadges(session, account);
      const verifyMeRes = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/@me`,
        { signal: AbortSignal.timeout(7000) },
        'تأكيد HypeSquad'
      ).catch(() => null);

      let actualHouse: 0 | 1 | 2 | 3 = 0;
      let verifiedFromApi = false;
      if (verifyMeRes && verifyMeRes.ok) {
        verifiedFromApi = true;
        const meJson = (await verifyMeRes.json()) as { flags?: number; public_flags?: number };
        const combinedFlags = Number(meJson.flags || 0) | Number(meJson.public_flags || 0);
        if ((combinedFlags & (1 << 6)) !== 0) actualHouse = 1;
        else if ((combinedFlags & (1 << 7)) !== 0) actualHouse = 2;
        else if ((combinedFlags & (1 << 8)) !== 0) actualHouse = 3;
        else actualHouse = 0;
      }

      if (actualHouse === 0 && account.summary.profile?.badges) {
        if (account.summary.profile.badges.some((b) => b.id === 'hypesquad_house_1')) actualHouse = 1;
        else if (account.summary.profile.badges.some((b) => b.id === 'hypesquad_house_2')) actualHouse = 2;
        else if (account.summary.profile.badges.some((b) => b.id === 'hypesquad_house_3')) actualHouse = 3;
      }

      syncAccountsArray(session);

      if (verifiedFromApi && actualHouse !== houseId) {
        addLog(
          session,
          'profile',
          `ديسكورد أعاد نجاحاً شكلياً لكن شارة HypeSquad لحساب (${account.summary.username}) بقيت دون تغيير.`,
          'warning'
        );
        res.status(409).json({
          error:
            'أرجع ديسكورد استجابة فارغة لكنه لم يفعّل شارة HypeSquad على الحساب — أوقف ديسكورد مؤخراً تسجيل أو تبديل HypeSquad من الخادم للعديد من الحسابات.',
          state: session.state,
          houseId: actualHouse,
        });
        return;
      }

      const confirmedHouse = verifiedFromApi ? actualHouse : (houseId as 0 | 1 | 2 | 3);
      const houseNames: Record<number, string> = {
        0: 'بدون منزل',
        1: 'Bravery (الشجاعة)',
        2: 'Brilliance (التألق)',
        3: 'Balance (التوازن)',
      };
      addLog(
        session,
        'profile',
        `تم تغيير منزل HypeSquad لحساب (${account.summary.username}) إلى: ${houseNames[confirmedHouse]}.`,
        'success'
      );
      res.json({ state: session.state, houseId: confirmedHouse });
    } catch {
      res.status(502).json({ error: 'تعذر تحديث HypeSquad في ديسكورد.' });
    }
  });

  app.post('/api/account/guilds/leave', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
    const guildId = typeof req.body?.guildId === 'string' ? req.body.guildId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    if (!validateSnowflake(guildId)) {
      res.status(400).json({ error: 'معرف السيرفر غير صالح.' });
      return;
    }

    try {
      const leaveRes = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/@me/guilds/${guildId}`,
        {
          method: 'DELETE',
          signal: AbortSignal.timeout(8000),
        },
        'مغادرة السيرفر'
      );
      if (!leaveRes.ok) {
        res.status(leaveRes.status).json({ error: 'تعذر مغادرة هذا السيرفر (قد تكون المالك).' });
        return;
      }
      account.summary.guilds = account.summary.guilds.filter((g) => g.id !== guildId);
      syncAccountsArray(session);
      addLog(session, 'bot', `تمت مغادرة السيرفر (${guildId}) من حساب (${account.summary.username}).`, 'info');
      res.json({ state: session.state });
    } catch {
      res.status(502).json({ error: 'تعذر التواصل مع ديسكورد لمغادرة السيرفر.' });
    }
  });

  app.get('/api/account/dms', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'الحساب غير موجود.' });
      return;
    }
    try {
      const dmRes = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/@me/channels`,
        { signal: AbortSignal.timeout(8000) },
        'جلب محادثات الخاص'
      );
      if (!dmRes.ok) {
        res.status(502).json({ error: 'تعذر جلب محادثات الخاص من ديسكورد.' });
        return;
      }
      const rawChannels = (await dmRes.json()) as Array<{
        id: string;
        type: number;
        name?: string | null;
        last_message_id?: string | null;
        recipients?: Array<{
          id?: string;
          username?: string;
          global_name?: string | null;
          avatar?: string | null;
        }>;
      }>;
      const dms: DiscordDmChannelSummary[] = (Array.isArray(rawChannels) ? rawChannels : [])
        .sort((a, b) => String(b.last_message_id || '0').localeCompare(String(a.last_message_id || '0')))
        .slice(0, 40)
        .map((ch) => {
          const r = ch.recipients?.[0];
          const av = r?.avatar;
          return {
            id: ch.id,
            type: Number(ch.type || 1),
            name: ch.name || r?.global_name || r?.username || `محادثة (${ch.id.slice(-4)})`,
            recipientUsername: r?.username ?? null,
            recipientAvatarUrl:
              r?.id && av && /^[a-zA-Z0-9_-]+$/.test(av)
                ? `https://cdn.discordapp.com/avatars/${r.id}/${av}.png?size=64`
                : null,
            lastMessageId: ch.last_message_id ?? null,
          };
        });
      res.json({ dms });
    } catch {
      res.status(502).json({ error: 'تعذر تحميل قائمة الخاص.' });
    }
  });

  app.get('/api/account/dms/:channelId/messages', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const channelId = String(req.params.channelId || '').trim();
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account || !validateSnowflake(channelId)) {
      res.status(400).json({ error: 'معرف الحساب أو المحادثة غير صالح.' });
      return;
    }
    try {
      const msgRes = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/channels/${channelId}/messages?limit=35`,
        { signal: AbortSignal.timeout(8000) },
        'قراءة رسائل الخاص'
      );
      if (!msgRes.ok) {
        res.status(502).json({ error: 'تعذر جلب رسائل هذه المحادثة.' });
        return;
      }
      const rawMsgs = (await msgRes.json()) as Array<{
        id: string;
        channel_id: string;
        content?: string;
        timestamp?: string;
        attachments?: unknown[];
        author?: { id?: string };
      }>;
      const ownMessages: DiscordDmSelfMessage[] = (Array.isArray(rawMsgs) ? rawMsgs : [])
        .filter((m) => m.author?.id === account.id)
        .map((m) => ({
          id: m.id,
          channelId: m.channel_id || channelId,
          content: m.content?.trim() || (Array.isArray(m.attachments) && m.attachments.length > 0 ? '[مرفق / صورة]' : '[رسالة بدون نص]'),
          timestamp: m.timestamp || new Date().toISOString(),
          hasAttachments: Array.isArray(m.attachments) && m.attachments.length > 0,
        }));
      res.json({ messages: ownMessages });
    } catch {
      res.status(502).json({ error: 'تعذر قراءة رسائل المحادثة.' });
    }
  });

  app.delete('/api/account/dms/:channelId/messages/:messageId', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const channelId = String(req.params.channelId || '').trim();
    const messageId = String(req.params.messageId || '').trim();
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account || !validateSnowflake(channelId) || !validateSnowflake(messageId)) {
      res.status(400).json({ error: 'بيانات حذف الرسالة غير صالحة.' });
      return;
    }
    try {
      const delRes = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/channels/${channelId}/messages/${messageId}`,
        {
          method: 'DELETE',
          signal: AbortSignal.timeout(8000),
        },
        'حذف رسالة خاص'
      );
      if (!delRes.ok) {
        res.status(delRes.status).json({ error: 'تعذر حذف الرسالة (تحقق من الصلاحية أو Rate Limit).' });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: 'فشل الاتصال بديسكورد أثناء حذف الرسالة.' });
    }
  });

  app.post('/api/rotator/update', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const body = (req.body ?? {}) as Partial<StatusRotatorConfig>;
    const cleanItems = Array.isArray(body.items)
      ? body.items
          .slice(0, 8)
          .map((item, idx) => ({
            id: typeof item?.id === 'string' && item.id ? item.id : `rot-${idx + 1}`,
            emoji: typeof item?.emoji === 'string' ? item.emoji.trim().slice(0, 16) : '',
            text: typeof item?.text === 'string' ? item.text.trim().slice(0, 128) : '',
          }))
          .filter((item) => item.emoji || item.text)
      : session.state.statusRotator?.items ?? [];

    session.state.statusRotator = {
      enabled: Boolean(body.enabled) && cleanItems.length > 0,
      intervalSeconds: Math.max(20, Math.min(3600, Math.round(Number(body.intervalSeconds) || 60))),
      currentIndex: 0,
      lastRotatedAt: null,
      items: cleanItems,
    };

    if (session.state.statusRotator.enabled && cleanItems[0]) {
      session.state.presence.active = true;
      session.state.presence.customStatusEmoji = cleanItems[0].emoji;
      session.state.presence.customStatusText = cleanItems[0].text;
      session.state.statusRotator.lastRotatedAt = new Date().toISOString();
      syncAllAccountsPresence(session);
    }

    persistSessionPreferences(session);
    addLog(
      session,
      'presence',
      session.state.statusRotator.enabled
        ? `تم تفعيل التدوير التلقائي للحالات (${cleanItems.length} حالات كل ${session.state.statusRotator.intervalSeconds}ث).`
        : 'تم إيقاف التدوير التلقائي للحالات.',
      'info'
    );
    res.json({ state: session.state });
  });

  app.post('/api/alerts/update', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const body = (req.body ?? {}) as Partial<WebhookAlertConfig>;
    const rawUrl = typeof body.webhookUrl === 'string' ? body.webhookUrl.trim() : '';
    if (rawUrl && !isSafeDiscordWebhookUrl(rawUrl)) {
      res.status(400).json({ error: 'يرجى إدخال رابط Discord Webhook رسمي يبدأ بـ https://discord.com/api/webhooks/.' });
      return;
    }
    session.state.alertConfig = {
      webhookUrl: rawUrl,
      notifyOnQuestComplete: body.notifyOnQuestComplete !== false,
      notifyOnNewQuest: Boolean(body.notifyOnNewQuest),
      notifyOnVoiceDrop: body.notifyOnVoiceDrop !== false,
      notifyOnReconnect: Boolean(body.notifyOnReconnect),
    };
    persistSessionPreferences(session);
    addLog(session, 'bot', 'تم حفظ إعدادات تنبيهات Webhook بنجاح.', 'success');
    res.json({ state: session.state });
  });

  app.post('/api/alerts/test', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const ok = await dispatchWebhookAlert(
      session,
      'test',
      'اختبار تنبيهات Damnit 24/7',
      'التنبيهات مفعّلة وتعمل بنجاح! ستصلك إشعارات فورية عند إكمال المهام أو أي حدث لحسابك.',
      0x10b981
    );
    if (!ok) {
      res.status(400).json({ error: 'تعذر إرسال التنبيه — تأكد من حفظ رابط Discord Webhook صالح أولاً.' });
      return;
    }
    res.json({ ok: true });
  });

  app.post('/api/tools/send-embed', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const body = (req.body ?? {}) as Partial<EmbedStudioPayload>;
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 256) : '';
    const description = typeof body.description === 'string' ? body.description.trim().slice(0, 2000) : '';
    const content = typeof body.content === 'string' ? body.content.trim().slice(0, 1500) : '';
    const footerText = typeof body.footerText === 'string' ? body.footerText.trim().slice(0, 128) : '';
    const rawColor = typeof body.color === 'string' ? body.color.trim() : '#10b981';
    const colorInt = /^#[0-9a-fA-F]{6}$/.test(rawColor) ? parseInt(rawColor.slice(1), 16) : 0x10b981;
    const thumbnailUrl = sanitizeHttpUrl(typeof body.thumbnailUrl === 'string' ? body.thumbnailUrl : '');
    const imageUrl = sanitizeHttpUrl(typeof body.imageUrl === 'string' ? body.imageUrl : '');

    if (!title && !description && !content) {
      res.status(400).json({ error: 'اكتب عنواناً أو وصفاً أو نصاً للإيمبد قبل الإرسال.' });
      return;
    }

    const embed: Record<string, unknown> = { color: colorInt };
    if (title) embed.title = title;
    if (description) embed.description = description;
    if (footerText) embed.footer = { text: footerText };
    if (thumbnailUrl && thumbnailUrl.startsWith('https://')) embed.thumbnail = { url: thumbnailUrl };
    if (imageUrl && imageUrl.startsWith('https://')) embed.image = { url: imageUrl };

    const targetMode = body.targetMode === 'webhook' ? 'webhook' : 'channel';
    if (targetMode === 'webhook') {
      const safeWebhook = isSafeDiscordWebhookUrl(body.webhookUrl);
      if (!safeWebhook) {
        res.status(400).json({ error: 'رابط Discord Webhook غير صالح.' });
        return;
      }
      try {
        const whRes = await fetch(safeWebhook, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(content ? { content } : {}),
            embeds: title || description ? [embed] : [],
          }),
          signal: AbortSignal.timeout(7000),
        });
        if (!whRes.ok) {
          res.status(400).json({ error: `رفض الويبهوك الإرسال (HTTP ${whRes.status}).` });
          return;
        }
        addLog(session, 'bot', 'تم إرسال رسالة Embed احترافية عبر Discord Webhook.', 'success');
        res.json({ ok: true });
        return;
      } catch {
        res.status(502).json({ error: 'تعذر الوصول إلى رابط Webhook.' });
        return;
      }
    }

    const accountId = typeof body.accountId === 'string' ? body.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getPrimaryAccount(session);
    const channelId = typeof body.channelId === 'string' ? body.channelId.trim() : '';
    if (!account) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    if (!validateSnowflake(channelId)) {
      res.status(400).json({ error: 'معرف القناة غير صالح.' });
      return;
    }
    try {
      const chRes = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/channels/${channelId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify({
            ...(content ? { content } : {}),
            embeds: title || description ? [embed] : [],
          }),
          signal: AbortSignal.timeout(8000),
        },
        'إرسال Embed للقناة'
      );
      if (!chRes.ok) {
        const errTxt = await chRes.text().catch(() => '');
        res.status(chRes.status === 429 ? 429 : 400).json({
          error: `تعذر الإرسال للقناة (${chRes.status}): ${errTxt.slice(0, 90) || 'تأكد من صلاحية Embed Links في القناة'}`,
        });
        return;
      }
      addLog(session, 'bot', `تم إرسال رسالة Embed إلى القناة (${channelId}) عبر (${account.summary.username}).`, 'success');
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: 'تعذر الإرسال إلى القناة في ديسكورد.' });
    }
  });

  app.get('/api/tools/user-lookup', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    if (!validateSnowflake(userId)) {
      res.status(400).json({ error: 'معرّف المستخدم (User ID) غير صالح — يجب أن يتكون من 17 إلى 20 رقماً.' });
      return;
    }

    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'يرجى ربط حساب ديسكورد واحد على الأقل لاستخدام فحص المستخدمين المباشر.' });
      return;
    }

    try {
      const userRes = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/${userId}`,
        { signal: AbortSignal.timeout(8000) },
        'فحص حساب عبر ID'
      );
      if (!userRes.ok) {
        res.status(userRes.status === 404 ? 404 : userRes.status === 429 ? 429 : 502).json({
          error:
            userRes.status === 404
              ? 'لم يتم العثور على مستخدم بهذا المعرّف في ديسكورد.'
              : 'تعذر جلب بيانات المستخدم من ديسكورد حالياً.',
        });
        return;
      }

      const raw = (await userRes.json()) as {
        id?: string;
        username?: string;
        global_name?: string | null;
        discriminator?: string;
        bot?: boolean;
        avatar?: string | null;
        banner?: string | null;
        banner_color?: string | null;
        accent_color?: number | null;
        public_flags?: number;
      };

      const id = raw.id || userId;
      const avatarHash = raw.avatar && /^[a-zA-Z0-9_-]+$/.test(raw.avatar) ? raw.avatar : null;
      const bannerHash = raw.banner && /^[a-zA-Z0-9_-]+$/.test(raw.banner) ? raw.banner : null;
      const created = decodeDiscordSnowflakeTimestamp(id);
      const flags = typeof raw.public_flags === 'number' ? raw.public_flags : 0;
      const badges = decodeDiscordPublicFlagsBadges(flags).map((b) => b.description);
      const accentColorHex =
        typeof raw.accent_color === 'number' && raw.accent_color >= 0
          ? `#${raw.accent_color.toString(16).padStart(6, '0').toUpperCase()}`
          : null;

      const user: DiscordUserLookupResult = {
        id,
        username: raw.username || 'unknown',
        globalName: raw.global_name || raw.username || 'مستخدم ديسكورد',
        discriminator: raw.discriminator || '0',
        bot: Boolean(raw.bot),
        avatarUrl: avatarHash
          ? `https://cdn.discordapp.com/avatars/${id}/${avatarHash}.${avatarHash.startsWith('a_') ? 'gif' : 'png'}?size=512`
          : null,
        bannerUrl: bannerHash
          ? `https://cdn.discordapp.com/banners/${id}/${bannerHash}.${bannerHash.startsWith('a_') ? 'gif' : 'png'}?size=1024`
          : null,
        bannerColor: typeof raw.banner_color === 'string' ? raw.banner_color : null,
        accentColorHex,
        createdAtIso: created?.createdAtIso ?? null,
        ageDays: created?.ageDays ?? null,
        badges,
      };
      res.json({ user });
    } catch {
      res.status(502).json({ error: 'تعذر الاتصال بخوادم ديسكورد أثناء الفحص.' });
    }
  });

  // ===== Personal Discord Account Live Settings Routes =====

  app.get('/api/account/settings', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    try {
      const r = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/@me/settings`,
        { signal: AbortSignal.timeout(7000) },
        'قراءة إعدادات الحساب'
      );
      if (!r.ok) {
        res.status(r.status).json({ error: 'تعذر قراءة إعدادات الحساب الشخصية.' });
        return;
      }
      const d = (await r.json()) as {
        status?: string;
        custom_status?: { text?: string | null; emoji_name?: string | null } | null;
        theme?: string;
        developer_mode?: boolean;
        message_display_compact?: boolean;
        default_guilds_restricted?: boolean;
        show_current_game?: boolean;
        allow_accessibility_detection?: boolean;
        inline_embed_media?: boolean;
        gif_auto_play?: boolean;
      };
      const allowedStatuses: DiscordOnlineStatus[] = ['online', 'idle', 'dnd', 'invisible'];
      const status = allowedStatuses.includes(d.status as DiscordOnlineStatus)
        ? (d.status as DiscordOnlineStatus)
        : 'online';
      const settings: DiscordPersonalSettings = {
        status,
        customStatusText: d.custom_status?.text ?? '',
        customStatusEmoji: d.custom_status?.emoji_name ?? '',
        theme: d.theme === 'light' ? 'light' : 'dark',
        developerMode: Boolean(d.developer_mode),
        messageDisplayCompact: Boolean(d.message_display_compact),
        defaultGuildsRestricted: Boolean(d.default_guilds_restricted),
        showCurrentGame: d.show_current_game !== false,
        allowAccessibilityDetection: Boolean(d.allow_accessibility_detection),
        inlineEmbedMedia: d.inline_embed_media !== false,
        gifAutoPlay: d.gif_auto_play !== false,
      };
      res.json({ settings });
    } catch {
      res.status(502).json({ error: 'تعذر تحميل إعدادات الحساب من ديسكورد.' });
    }
  });

  app.patch('/api/account/settings', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }

    const patch: Record<string, unknown> = {};
    const allowedStatuses: DiscordOnlineStatus[] = ['online', 'idle', 'dnd', 'invisible'];
    if (typeof req.body?.status === 'string' && allowedStatuses.includes(req.body.status as DiscordOnlineStatus)) {
      patch.status = req.body.status;
    }
    if (req.body?.customStatusText !== undefined || req.body?.customStatusEmoji !== undefined) {
      const txt = typeof req.body?.customStatusText === 'string' ? req.body.customStatusText.trim().slice(0, 128) : '';
      const emoji = typeof req.body?.customStatusEmoji === 'string' ? req.body.customStatusEmoji.trim().slice(0, 16) : '';
      patch.custom_status = txt || emoji ? { text: txt, ...(emoji ? { emoji_name: emoji } : {}), expires_at: null } : null;
    }
    if (req.body?.theme === 'dark' || req.body?.theme === 'light') patch.theme = req.body.theme;
    if (typeof req.body?.developerMode === 'boolean') patch.developer_mode = req.body.developerMode;
    if (typeof req.body?.messageDisplayCompact === 'boolean') patch.message_display_compact = req.body.messageDisplayCompact;
    if (typeof req.body?.defaultGuildsRestricted === 'boolean') patch.default_guilds_restricted = req.body.defaultGuildsRestricted;
    if (typeof req.body?.showCurrentGame === 'boolean') patch.show_current_game = req.body.showCurrentGame;
    if (typeof req.body?.allowAccessibilityDetection === 'boolean') patch.allow_accessibility_detection = req.body.allowAccessibilityDetection;
    if (typeof req.body?.inlineEmbedMedia === 'boolean') patch.inline_embed_media = req.body.inlineEmbedMedia;
    if (typeof req.body?.gifAutoPlay === 'boolean') patch.gif_auto_play = req.body.gifAutoPlay;

    if (Object.keys(patch).length === 0) {
      res.status(400).json({ error: 'لا توجد إعدادات صالحة للتحديث.' });
      return;
    }

    try {
      const r = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/@me/settings`,
        {
          method: 'PATCH',
          body: JSON.stringify(patch),
          signal: AbortSignal.timeout(8000),
        },
        'تحديث إعدادات الحساب'
      );
      if (!r.ok) {
        res.status(r.status).json({ error: 'رفض ديسكورد تحديث هذه الإعدادات.' });
        return;
      }
      const d = (await r.json()) as {
        status?: string;
        custom_status?: { text?: string | null; emoji_name?: string | null } | null;
        theme?: string;
        developer_mode?: boolean;
        message_display_compact?: boolean;
        default_guilds_restricted?: boolean;
        show_current_game?: boolean;
        allow_accessibility_detection?: boolean;
        inline_embed_media?: boolean;
        gif_auto_play?: boolean;
      };
      if (typeof patch.status === 'string') {
        session.state.presence.onlineStatus = patch.status as DiscordOnlineStatus;
        syncAccountPresence(session, account);
        persistSessionPreferences(session);
      }
      const settings: DiscordPersonalSettings = {
        status: allowedStatuses.includes(d.status as DiscordOnlineStatus) ? (d.status as DiscordOnlineStatus) : 'online',
        customStatusText: d.custom_status?.text ?? '',
        customStatusEmoji: d.custom_status?.emoji_name ?? '',
        theme: d.theme === 'light' ? 'light' : 'dark',
        developerMode: Boolean(d.developer_mode),
        messageDisplayCompact: Boolean(d.message_display_compact),
        defaultGuildsRestricted: Boolean(d.default_guilds_restricted),
        showCurrentGame: d.show_current_game !== false,
        allowAccessibilityDetection: Boolean(d.allow_accessibility_detection),
        inlineEmbedMedia: d.inline_embed_media !== false,
        gifAutoPlay: d.gif_auto_play !== false,
      };
      addLog(session, 'presence', `تم تحديث إعدادات حساب ديسكورد (${account.summary.username}) مباشرة.`, 'success');
      res.json({ settings, state: session.state });
    } catch {
      res.status(502).json({ error: 'تعذر حفظ إعدادات الحساب في ديسكورد.' });
    }
  });


  // 8. Mutual Guilds & Mutual Friends Inspector
  app.get('/api/tools/user-mutuals', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    if (!validateSnowflake(userId)) {
      res.status(400).json({ error: 'معرّف المستخدم غير صالح.' });
      return;
    }
    try {
      const r = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/${userId}/profile?with_mutual_guilds=true&with_mutual_friends=true`,
        { signal: AbortSignal.timeout(8000) },
        'فحص المشتركين'
      );
      if (!r.ok) {
        res.status(r.status).json({ error: 'تعذر جلب المشتركين (قد لا تتشارك مع المستخدم في سيرفر).' });
        return;
      }
      const p = (await r.json()) as {
        user?: { id?: string; username?: string; global_name?: string | null; avatar?: string | null };
        user_profile?: { bio?: string | null };
        mutual_guilds?: Array<{ id: string; nick?: string | null }>;
        mutual_friends?: Array<{ id: string; username?: string; global_name?: string | null; avatar?: string | null }>;
      };
      const uid = p.user?.id || userId;
      const uAv = p.user?.avatar;
      const guildNameMap = new Map(account.summary.guilds.map((g) => [g.id, g.name]));
      const result: DiscordMutualsResult = {
        userId: uid,
        username: p.user?.username ?? 'user',
        globalName: p.user?.global_name ?? p.user?.username ?? 'Discord User',
        avatarUrl: uAv && /^[a-zA-Z0-9_-]+$/.test(uAv) ? `https://cdn.discordapp.com/avatars/${uid}/${uAv}.png?size=256` : null,
        bio: p.user_profile?.bio ?? null,
        mutualGuilds: (Array.isArray(p.mutual_guilds) ? p.mutual_guilds : []).map((mg) => ({
          id: mg.id,
          name: guildNameMap.get(mg.id) ?? `سيرفر #${mg.id.slice(-4)}`,
          nick: mg.nick ?? null,
        })),
        mutualFriends: (Array.isArray(p.mutual_friends) ? p.mutual_friends : []).map((mf) => {
          const fav = mf.avatar;
          return {
            id: mf.id,
            username: mf.username ?? 'user',
            globalName: mf.global_name ?? mf.username ?? 'User',
            avatarUrl: fav && /^[a-zA-Z0-9_-]+$/.test(fav) ? `https://cdn.discordapp.com/avatars/${mf.id}/${fav}.png?size=64` : null,
          };
        }),
      };
      res.json({ mutuals: result });
    } catch {
      res.status(502).json({ error: 'تعذر فحص السيرفرات والأصدقاء المشتركين.' });
    }
  });

  // 9. Discord Private User Notes (GET / PUT)
  app.get('/api/tools/user-note', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account || !validateSnowflake(userId)) {
      res.status(400).json({ error: 'تحقق من الحساب ومعرف المستخدم.' });
      return;
    }
    try {
      const r = await discordUserRestFetch(session, account, `${DISCORD_API_V9}/users/@me/notes/${userId}`, { signal: AbortSignal.timeout(7000) }, 'جلب الملاحظة');
      if (r.status === 404) {
        res.json({ note: '' });
        return;
      }
      if (!r.ok) {
        res.status(r.status).json({ error: 'تعذر قراءة الملاحظة السرية.' });
        return;
      }
      const d = (await r.json()) as { note?: string };
      res.json({ note: d.note ?? '' });
    } catch {
      res.status(502).json({ error: 'تعذر قراءة الملاحظة.' });
    }
  });

  app.put('/api/tools/user-note', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
    const note = typeof req.body?.note === 'string' ? req.body.note.slice(0, 256) : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account || !validateSnowflake(userId)) {
      res.status(400).json({ error: 'تحقق من الحساب ومعرف المستخدم.' });
      return;
    }
    try {
      const r = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/@me/notes/${userId}`,
        { method: 'PUT', body: JSON.stringify({ note }), signal: AbortSignal.timeout(7000) },
        'حفظ الملاحظة'
      );
      if (!r.ok) {
        res.status(r.status).json({ error: 'تعذر حفظ الملاحظة على ديسكورد.' });
        return;
      }
      res.json({ ok: true, note });
    } catch {
      res.status(502).json({ error: 'تعذر حفظ الملاحظة.' });
    }
  });

  // 10. Relationship Quick Actions (Accept Incoming Request, Cancel/Unfriend/Unblock)
  app.post('/api/tools/relationships/action', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const userId = typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
    const action = req.body?.action === 'accept' ? 'accept' : 'remove';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account || !validateSnowflake(userId)) {
      res.status(400).json({ error: 'بيانات المستخدم غير صالحة.' });
      return;
    }
    try {
      const r = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/@me/relationships/${userId}`,
        action === 'accept'
          ? { method: 'PUT', body: JSON.stringify({}), signal: AbortSignal.timeout(7000) }
          : { method: 'DELETE', signal: AbortSignal.timeout(7000) },
        action === 'accept' ? 'قبول طلب الصداقة' : 'إزالة العلاقة أو فك الحظر'
      );
      if (!r.ok) {
        res.status(r.status).json({ error: 'تعذر تنفيذ الإجراء في ديسكورد.' });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: 'تعذر تحديث قائمة الأصدقاء.' });
    }
  });

  // 11. Guild Notification Settings (Mute / Suppress @everyone)
  app.post('/api/tools/guild-settings', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const guildId = typeof req.body?.guildId === 'string' ? req.body.guildId.trim() : '';
    const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId.trim() : '';
    const muted = typeof req.body?.muted === 'boolean' ? req.body.muted : undefined;
    const suppressEveryone = typeof req.body?.suppressEveryone === 'boolean' ? req.body.suppressEveryone : undefined;
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account || !validateSnowflake(guildId)) {
      res.status(400).json({ error: 'معرف السيرفر أو الحساب غير صالح.' });
      return;
    }
    const patch: Record<string, unknown> = {};
    if (muted !== undefined) patch.muted = muted;
    if (suppressEveryone !== undefined) patch.suppress_everyone = suppressEveryone;
    try {
      const r = await discordUserRestFetch(
        session,
        account,
        `${DISCORD_API_V9}/users/@me/guilds/${guildId}/settings`,
        { method: 'PATCH', body: JSON.stringify(patch), signal: AbortSignal.timeout(7000) },
        'تحديث إشعارات السيرفر'
      );
      if (!r.ok) {
        res.status(r.status).json({ error: 'تعذر تعديل إعدادات إشعارات هذا السيرفر.' });
        return;
      }
      res.json({ ok: true });
    } catch {
      res.status(502).json({ error: 'تعذر تحديث إعدادات السيرفر.' });
    }
  });

  // 12. Linked Account Connections Audit (Spotify, Twitch, YouTube, Steam, GitHub)
  app.get('/api/tools/account-connections', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId.trim() : '';
    const account = (accountId ? session.accounts.get(accountId) : null) ?? getSelectedAccount(session);
    if (!account) {
      res.status(404).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    try {
      const r = await discordUserRestFetch(session, account, `${DISCORD_API_V9}/users/@me/connections`, { signal: AbortSignal.timeout(7000) }, 'جلب الحسابات المرتبطة');
      if (!r.ok) {
        res.status(r.status).json({ error: 'تعذر قراءة التطبيقات المرتبطة.' });
        return;
      }
      const raw = (await r.json()) as Array<{ id: string; type: string; name: string; verified?: boolean; visibility?: number; show_activity?: boolean }>;
      const connections: DiscordConnectionItem[] = (Array.isArray(raw) ? raw : []).map((c) => ({
        id: c.id,
        type: c.type,
        name: c.name,
        verified: Boolean(c.verified),
        visibility: Number(c.visibility ?? 0),
        showActivity: Boolean(c.show_activity),
      }));
      res.json({ connections });
    } catch {
      res.status(502).json({ error: 'تعذر تحميل التطبيقات المرتبطة.' });
    }
  });

  // End of personal account Discord routes

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use('/src/assets/images', express.static(path.resolve(process.cwd(), 'src/assets/images')));
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
    void bootSavedWorkspaces();
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
