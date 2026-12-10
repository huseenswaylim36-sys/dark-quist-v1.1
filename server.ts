import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import WebSocket from 'ws';
import {
  FALLBACK_DISCORD_RPC_APP_IDS,
  buildGatewayActivitiesPayload,
  createDefaultActivityItem,
  createInitialEngineState,
  decodeDiscordPublicFlagsBadges,
  deriveAdditionalDiscordBadges,
  filterDetectableGames,
  getActivityTypeLabel,
  parseDiscordQuestsWithStats,
  sanitizeHttpUrl,
  startAllIncompleteQuests,
  tickVoiceSession,
  validateDiscordTokenFormat,
  validateSnowflake,
  type RawDiscordQuest,
} from './src/lib/questEngine.ts';
import type {
  ActivityImageCheckResult,
  ActivityItem,
  ActivityType,
  AppEngineState,
  AutomationLogEntry,
  DetectableGame,
  DiscordBadgeInfo,
  DiscordGuildInfo,
  DiscordOnlineStatus,
  DiscordProfileInfo,
  DiscordQuest,
  GatewayStatus,
  ManagedAccountSummary,
  MediaShowResult,
  MusicTrackResult,
  PresenceConfig,
  ProfileBackupSummary,
  ProfileIdeaResult,
  VoiceAnchorConfig,
} from './src/lib/types.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const DISCORD_API_V9 = 'https://discord.com/api/v9';
const DISCORD_API_V10 = 'https://discord.com/api/v10';
const DISCORD_GATEWAY_URL = 'wss://gateway.discord.gg/?v=10&encoding=json';
const SESSION_COOKIE_NAME = 'nujuz_sid';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const PREFS_FILE = path.join(DATA_DIR, 'preferences.json');
const BACKUPS_FILE = path.join(DATA_DIR, 'profile-backups.json');

const DISCORD_DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9175 Chrome/131.0.6778.205 Electron/33.2.1 Safari/537.36';

let cachedBuildNumber = 495000;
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
      const match = html.match(/build_number["':\s]+(\d{5,7})/);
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

async function buildDiscordUserHeaders(token: string): Promise<Record<string, string>> {
  const buildNumber = await getLiveClientBuildNumber();
  const superProps = Buffer.from(
    JSON.stringify({
      os: 'Windows',
      browser: 'Discord Client',
      release_channel: 'stable',
      client_version: '1.0.9175',
      os_version: '10.0.22631',
      os_arch: 'x64',
      app_arch: 'x64',
      system_locale: 'en-US',
      has_client_mods: false,
      browser_user_agent: DISCORD_DESKTOP_UA,
      browser_version: '33.2.1',
      os_sdk_version: '22631',
      client_build_number: buildNumber,
      native_build_number: 56907,
      client_event_source: null,
    })
  ).toString('base64');

  return {
    Authorization: token,
    'Content-Type': 'application/json',
    'User-Agent': DISCORD_DESKTOP_UA,
    'X-Super-Properties': superProps,
    'X-Discord-Locale': 'en-US',
    'X-Discord-Timezone': 'Asia/Riyadh',
    Origin: 'https://discord.com',
    Referer: 'https://discord.com/channels/@me',
  };
}

interface ProfileBackupRecord extends ProfileBackupSummary {
  avatarDataUri: string | null;
  bannerDataUri: string | null;
}

function loadProfileBackupsStore(): Record<string, ProfileBackupRecord[]> {
  try {
    if (!fs.existsSync(BACKUPS_FILE)) return {};
    const raw = fs.readFileSync(BACKUPS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, ProfileBackupRecord[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveProfileBackupsStore(store: Record<string, ProfileBackupRecord[]>) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(BACKUPS_FILE, JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Ignore filesystem errors gracefully
  }
}

function toBackupSummaries(records: ProfileBackupRecord[]): ProfileBackupSummary[] {
  return records.map(({ avatarDataUri: _a, bannerDataUri: _b, ...rest }) => rest);
}

interface PersistedPreferences {
  voiceConfig?: VoiceAnchorConfig;
  presence?: PresenceConfig;
  safeQuestMode?: boolean;
}

function loadPersistedPreferences(): PersistedPreferences {
  try {
    if (!fs.existsSync(PREFS_FILE)) return {};
    const raw = fs.readFileSync(PREFS_FILE, 'utf8');
    const parsed = JSON.parse(raw) as PersistedPreferences;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function savePersistedPreferences(state: AppEngineState) {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    // Strictly non-secret UI/automation preferences only (NO tokens ever written to disk)
    const payload: PersistedPreferences = {
      voiceConfig: state.voiceConfig,
      presence: state.presence,
      safeQuestMode: state.safeQuestMode,
    };
    fs.writeFileSync(PREFS_FILE, JSON.stringify(payload, null, 2), 'utf8');
  } catch {
    // Ignore filesystem errors gracefully
  }
}

interface GatewayHandle {
  ws: WebSocket | null;
  heartbeatTimer: NodeJS.Timeout | null;
  reconnectTimer: NodeJS.Timeout | null;
  seq: number | null;
  intentionalClose: boolean;
}

function createGatewayHandle(): GatewayHandle {
  return {
    ws: null,
    heartbeatTimer: null,
    reconnectTimer: null,
    seq: null,
    intentionalClose: false,
  };
}

interface AccountRuntime {
  id: string;
  token: string; // Strictly in server RAM only
  gw: GatewayHandle;
  summary: ManagedAccountSummary;
  nextQuestTickAt: Map<string, number>;
  nextAutoQueueAt: number;
  rateLimitedUntilMs: number;
  lastQuestsFetchMs: number;
}

interface ServerSession {
  id: string;
  createdAt: number;
  lastSeenAt: number;
  state: AppEngineState;
  accounts: Map<string, AccountRuntime>;
  botToken: string | null; // Strictly in server RAM only
  botUserId: string | null;
  botGw: GatewayHandle;
}

const sessions = new Map<string, ServerSession>();
const externalAssetCache = new Map<string, { assetPath: string; appId: string }>();
const uploadedMediaMap = new Map<string, { mime: string; data: Buffer; createdAt: number }>();
let cachedDetectableGames: DetectableGame[] = [];
let cachedGamesAt = 0;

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
    message,
    level,
  };
  session.state.logs = [entry, ...session.state.logs].slice(0, 60);
}

function syncAccountsArray(session: ServerSession) {
  session.state.accounts = Array.from(session.accounts.values()).map((a) => a.summary);
  if (
    session.state.selectedAccountId &&
    !session.accounts.has(session.state.selectedAccountId)
  ) {
    session.state.selectedAccountId = session.state.accounts[0]?.id ?? null;
  } else if (!session.state.selectedAccountId && session.state.accounts[0]) {
    session.state.selectedAccountId = session.state.accounts[0].id;
  }
}

function getSelectedAccount(session: ServerSession): AccountRuntime | null {
  if (session.state.selectedAccountId) {
    const found = session.accounts.get(session.state.selectedAccountId);
    if (found) return found;
  }
  const first = session.accounts.values().next().value as AccountRuntime | undefined;
  return first ?? null;
}

function createSession(): ServerSession {
  const id = crypto.randomBytes(24).toString('hex');
  const initialState = createInitialEngineState();
  const prefs = loadPersistedPreferences();
  if (prefs.voiceConfig) {
    initialState.voiceConfig = {
      ...initialState.voiceConfig,
      ...prefs.voiceConfig,
      watchStreamAccountIds: Array.isArray(prefs.voiceConfig.watchStreamAccountIds)
        ? prefs.voiceConfig.watchStreamAccountIds
        : [],
    };
  }
  if (prefs.presence) {
    const rawActs = Array.isArray(prefs.presence.activities) ? prefs.presence.activities : [];
    const defaultTypes: ActivityType[] = [0, 2, 3, 1, 5];
    const hydratedActivities = defaultTypes.map((t) => {
      const match = rawActs.find((a) => a && a.activityType === t);
      return match ? createDefaultActivityItem(t, match) : createDefaultActivityItem(t);
    });
    initialState.presence = {
      active: Boolean(prefs.presence.active),
      onlineStatus: prefs.presence.onlineStatus || 'online',
      applyToAllAccounts: Boolean(prefs.presence.applyToAllAccounts),
      activities: hydratedActivities,
      startedAt: prefs.presence.startedAt ?? null,
    };
  }
  if (typeof prefs.safeQuestMode === 'boolean') {
    initialState.safeQuestMode = prefs.safeQuestMode;
  }

  const session: ServerSession = {
    id,
    createdAt: Date.now(),
    lastSeenAt: Date.now(),
    state: initialState,
    accounts: new Map(),
    botToken: null,
    botUserId: null,
    botGw: createGatewayHandle(),
  };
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

function closeGatewayHandle(handle: GatewayHandle) {
  handle.intentionalClose = true;
  if (handle.heartbeatTimer) {
    clearInterval(handle.heartbeatTimer);
    handle.heartbeatTimer = null;
  }
  if (handle.reconnectTimer) {
    clearTimeout(handle.reconnectTimer);
    handle.reconnectTimer = null;
  }
  if (handle.ws) {
    try {
      handle.ws.removeAllListeners();
      handle.ws.close();
    } catch {
      // Ignore already closed socket
    }
    handle.ws = null;
  }
}

function sendGatewayPayload(handle: GatewayHandle, op: number, d: unknown): boolean {
  if (!handle.ws || handle.ws.readyState !== WebSocket.OPEN) return false;
  handle.ws.send(JSON.stringify({ op, d }));
  return true;
}

function syncAccountPresence(session: ServerSession, account: AccountRuntime) {
  if (account.summary.gatewayStatus !== 'ready') return;

  const activePlayQuest = account.summary.quests.find(
    (q) =>
      q.status === 'running' &&
      (q.type === 'PLAY_ON_DESKTOP' ||
        q.type === 'PLAY_ACTIVITY' ||
        q.type === 'ACHIEVEMENT_IN_ACTIVITY' ||
        q.type === 'ACHIEVEMENT_IN_GAME')
  );

  const hasEnabledActivities = session.state.presence.activities.some(
    (a) => a.enabled && a.name.trim().length > 0
  );

  const shouldUseCustomPresence =
    session.state.presence.active &&
    hasEnabledActivities &&
    (session.state.presence.applyToAllAccounts ||
      account.id === session.state.selectedAccountId);

  const status = session.state.presence.onlineStatus || 'online';

  // If a quest is actively running on this account, pair the game presence so Discord validates it safely
  if (activePlayQuest) {
    sendGatewayPayload(account.gw, 3, {
      since: null,
      status,
      afk: false,
      activities: [
        {
          name: activePlayQuest.gameTitle,
          type: 0,
          ...(activePlayQuest.applicationId
            ? { application_id: activePlayQuest.applicationId }
            : {}),
          timestamps: { start: Date.now() },
        },
      ],
    });
    return;
  }

  if (shouldUseCustomPresence) {
    const activitiesPayload = buildGatewayActivitiesPayload(
      session.state.presence,
      (appId, imageUrl) => {
        const direct = externalAssetCache.get(`${appId}::${imageUrl}`);
        if (direct) return direct;
        return externalAssetCache.get(`auto::${imageUrl}`) ?? null;
      }
    );
    sendGatewayPayload(account.gw, 3, {
      since: null,
      status,
      afk: false,
      activities: activitiesPayload,
    });
    return;
  }

  sendGatewayPayload(account.gw, 3, {
    since: null,
    status,
    afk: false,
    activities: [],
  });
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
  const connected = session.state.voiceSession.connected;

  if (!validateSnowflake(guildId)) return;

  const targetChannel = connected && validateSnowflake(channelId) ? channelId : null;
  const broadcaster = getSelectedAccount(session);

  if (broadcaster && broadcaster.summary.gatewayStatus === 'ready') {
    sendGatewayPayload(broadcaster.gw, 4, {
      guild_id: guildId,
      channel_id: targetChannel,
      self_mute: selfMute,
      self_deaf: selfDeaf,
    });

    if (targetChannel) {
      broadcaster.summary.voiceConnected = true;
      broadcaster.summary.voiceGuildId = guildId;
      broadcaster.summary.voiceChannelId = targetChannel;
      if (goLiveEnabled) {
        broadcaster.summary.isStreaming = true;
        sendGatewayPayload(broadcaster.gw, 18, {
          type: 'guild',
          guild_id: guildId,
          channel_id: targetChannel,
          preferred_region: null,
        });
        sendGatewayPayload(broadcaster.gw, 22, {
          stream_key: `guild:${guildId}:${targetChannel}:${broadcaster.id}`,
          paused: false,
        });
      } else {
        broadcaster.summary.isStreaming = false;
      }
    } else {
      broadcaster.summary.voiceConnected = false;
      broadcaster.summary.voiceGuildId = null;
      broadcaster.summary.voiceChannelId = null;
      broadcaster.summary.isStreaming = false;
      if (validateSnowflake(channelId)) {
        sendGatewayPayload(broadcaster.gw, 19, {
          stream_key: `guild:${guildId}:${channelId}:${broadcaster.id}`,
        });
      }
    }
  }

  // Secondary accounts configured to watch the stream
  for (const account of session.accounts.values()) {
    if (broadcaster && account.id === broadcaster.id) continue;
    if (account.summary.gatewayStatus !== 'ready') continue;

    const shouldWatch =
      Boolean(targetChannel) &&
      watcherEnabled &&
      watchStreamAccountIds.includes(account.id);

    sendGatewayPayload(account.gw, 4, {
      guild_id: guildId,
      channel_id: shouldWatch ? targetChannel : null,
      self_mute: true,
      self_deaf: true,
    });

    account.summary.voiceConnected = shouldWatch;
    account.summary.voiceGuildId = shouldWatch ? guildId : null;
    account.summary.voiceChannelId = shouldWatch ? targetChannel : null;
    account.summary.isStreaming = false;

    if (shouldWatch && targetChannel && goLiveEnabled && broadcaster) {
      sendGatewayPayload(account.gw, 20, {
        stream_key: `guild:${guildId}:${targetChannel}:${broadcaster.id}`,
      });
    }
  }

  // Official Bot in Voice
  if (session.state.bot.gatewayStatus === 'ready') {
    sendGatewayPayload(session.botGw, 4, {
      guild_id: guildId,
      channel_id: watcherEnabled ? targetChannel : null,
      self_mute: true,
      self_deaf: true,
    });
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
  for (const ch of rawChannels) {
    if (!ch || typeof ch !== 'object') continue;
    const c = ch as { id?: unknown; name?: unknown; type?: unknown };
    if (
      typeof c.id === 'string' &&
      validateSnowflake(c.id) &&
      (c.type === 2 || c.type === 13)
    ) {
      voiceChannels.push({
        id: c.id,
        name: typeof c.name === 'string' && c.name.trim() ? c.name : `روم (${c.id.slice(-4)})`,
      });
    }
  }

  if (voiceChannels.length === 0) return null;
  return { id, name, voiceChannels };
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
  savePersistedPreferences(session.state);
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

function connectAccountGateway(session: ServerSession, account: AccountRuntime) {
  closeGatewayHandle(account.gw);
  account.gw.intentionalClose = false;
  account.summary.gatewayStatus = 'connecting';
  syncAccountsArray(session);

  const ws = new WebSocket(DISCORD_GATEWAY_URL);
  account.gw.ws = ws;

  ws.on('message', async (raw) => {
    try {
      const payload = JSON.parse(raw.toString()) as {
        op: number;
        t?: string;
        s?: number | null;
        d?: Record<string, unknown>;
      };

      if (payload.s !== undefined && payload.s !== null) {
        account.gw.seq = payload.s;
      }

      if (payload.op === 10 && payload.d) {
        const interval = Number(payload.d.heartbeat_interval) || 41250;
        if (account.gw.heartbeatTimer) clearInterval(account.gw.heartbeatTimer);
        account.gw.heartbeatTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ op: 1, d: account.gw.seq }));
          }
        }, interval);

        const buildNumber = await getLiveClientBuildNumber();
        ws.send(
          JSON.stringify({
            op: 2,
            d: {
              token: account.token,
              capabilities: 30717,
              properties: {
                os: 'Windows',
                browser: 'Discord Client',
                release_channel: 'stable',
                client_version: '1.0.9175',
                os_version: '10.0.22631',
                os_arch: 'x64',
                app_arch: 'x64',
                system_locale: 'en-US',
                browser_user_agent: DISCORD_DESKTOP_UA,
                browser_version: '33.2.1',
                client_build_number: buildNumber,
                native_build_number: 56907,
                client_event_source: null,
              },
              presence: {
                status: session.state.presence.onlineStatus || 'online',
                since: 0,
                activities: [],
                afk: false,
              },
              compress: false,
            },
          })
        );
      }

      if (payload.op === 0 && payload.t === 'READY' && payload.d) {
        account.summary.gatewayStatus = 'ready';

        // Extract guilds & voice channels natively from Gateway READY (0 REST calls!)
        const rawGuilds = Array.isArray(payload.d.guilds) ? payload.d.guilds : [];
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
        syncAccountPresence(session, account);
        if (session.state.voiceSession.connected) {
          syncVoiceAndStreamGateway(session);
        }
        addLog(
          session,
          'bot',
          `تم فتح اتصال Gateway للحساب (${account.summary.username}) وتحميل ${account.summary.guilds.length} سيرفر بأمان.`,
          'success'
        );
      }

      if (payload.op === 0 && payload.t === 'GUILD_CREATE' && payload.d) {
        const info = extractGuildInfoFromGateway(payload.d);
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

  ws.on('close', () => {
    if (account.gw.heartbeatTimer) {
      clearInterval(account.gw.heartbeatTimer);
      account.gw.heartbeatTimer = null;
    }
    if (account.gw.intentionalClose) {
      account.summary.gatewayStatus = 'disconnected';
      syncAccountsArray(session);
      return;
    }
    account.summary.gatewayStatus = 'error';
    syncAccountsArray(session);
    if (session.state.voiceConfig.autoReconnect && session.accounts.has(account.id)) {
      if (session.state.voiceSession.connected) {
        session.state.voiceSession.reconnectCount += 1;
      }
      account.gw.reconnectTimer = setTimeout(() => {
        if (session.accounts.has(account.id)) {
          connectAccountGateway(session, account);
        }
      }, 6500);
    }
  });

  ws.on('error', () => {
    account.summary.gatewayStatus = 'error';
    syncAccountsArray(session);
  });
}

function connectBotGateway(session: ServerSession, token: string) {
  closeGatewayHandle(session.botGw);
  session.botGw.intentionalClose = false;
  session.state.bot.gatewayStatus = 'connecting';

  const ws = new WebSocket(DISCORD_GATEWAY_URL);
  session.botGw.ws = ws;

  ws.on('message', (raw) => {
    try {
      const payload = JSON.parse(raw.toString()) as {
        op: number;
        t?: string;
        s?: number | null;
        d?: Record<string, unknown>;
      };
      if (payload.s !== undefined && payload.s !== null) {
        session.botGw.seq = payload.s;
      }
      if (payload.op === 10 && payload.d) {
        const interval = Number(payload.d.heartbeat_interval) || 41250;
        if (session.botGw.heartbeatTimer) clearInterval(session.botGw.heartbeatTimer);
        session.botGw.heartbeatTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ op: 1, d: session.botGw.seq }));
          }
        }, interval);

        ws.send(
          JSON.stringify({
            op: 2,
            d: {
              token,
              intents: 1 | (1 << 7),
              properties: {
                os: 'linux',
                browser: 'nujuz-sentinel',
                device: 'nujuz-sentinel',
              },
            },
          })
        );
      }

      if (payload.op === 0 && payload.t === 'READY') {
        session.state.bot.gatewayStatus = 'ready';
        if (session.state.voiceSession.connected) {
          syncVoiceAndStreamGateway(session);
        }
        addLog(
          session,
          'bot',
          `اتصال البوت (${session.state.bot.username ?? 'Bot'}) جاهز عبر Gateway.`,
          'success'
        );
      }

      if (payload.op === 0 && payload.t === 'GUILD_CREATE' && payload.d) {
        const info = extractGuildInfoFromGateway(payload.d);
        if (info) {
          session.state.bot.guilds = mergeGuildsIntoList(session.state.bot.guilds, [info]);
          maybeInitVoiceConfigFromGuilds(session, session.state.bot.guilds);
        }
      }
    } catch {
      // Ignore malformed frames
    }
  });

  ws.on('close', () => {
    if (session.botGw.heartbeatTimer) {
      clearInterval(session.botGw.heartbeatTimer);
      session.botGw.heartbeatTimer = null;
    }
    if (session.botGw.intentionalClose) {
      session.state.bot.gatewayStatus = 'disconnected';
      return;
    }
    session.state.bot.gatewayStatus = 'error';
    if (session.state.voiceConfig.autoReconnect && session.botToken) {
      session.botGw.reconnectTimer = setTimeout(() => {
        if (session.botToken) connectBotGateway(session, session.botToken);
      }, 6500);
    }
  });

  ws.on('error', () => {
    session.state.bot.gatewayStatus = 'error';
  });
}

async function fetchRealQuests(
  session: ServerSession,
  account: AccountRuntime
): Promise<DiscordQuest[]> {
  if (Date.now() < account.rateLimitedUntilMs) {
    const secs = Math.ceil((account.rateLimitedUntilMs - Date.now()) / 1000);
    throw new Error(`الحساب في فترة تهدئة مؤقتة (${secs} ثانية) لحمايته من تقييد ديسكورد.`);
  }

  const runningIds = new Set(
    account.summary.quests.filter((q) => q.status === 'running').map((q) => q.id)
  );
  const headers = await buildDiscordUserHeaders(account.token);
  account.lastQuestsFetchMs = Date.now();

  let res = await fetch(`${DISCORD_API_V9}/quests/@me`, { headers });
  if (res.status === 404 || res.status === 400) {
    res = await fetch(`${DISCORD_API_V10}/quests/@me`, { headers });
  }

  if (res.status === 429) {
    const rate = (await res.json().catch(() => ({}))) as { retry_after?: number };
    triggerAccountRateLimit(session, account, Number(rate.retry_after) || 15, 'جلب المهام');
    throw new Error('طلب ديسكورد التباطؤ مؤقتاً — تم تفعيل الحماية التلقائية.');
  }

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    const msg = `رفض ديسكورد جلب المهام (HTTP ${res.status})${errBody ? `: ${errBody.slice(0, 140)}` : ''}`;
    account.summary.lastQuestsError = msg;
    throw new Error(msg);
  }

  const data = (await res.json()) as RawDiscordQuest[] | { quests?: RawDiscordQuest[] };
  const { quests: parsed, expiredHiddenCount } = parseDiscordQuestsWithStats(data, runningIds);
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
    const headers = await buildDiscordUserHeaders(account.token);
    const res = await fetch(`${DISCORD_API_V9}/quests/${quest.id}/enroll`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ location: 11, is_targeted: false, metadata_raw: null }),
    });
    if (res.ok) {
      quest.enrolled = true;
      quest.lastError = null;
      addLog(
        session,
        'quests',
        `تم التسجيل في مهمة «${quest.title}» على حساب (${account.summary.username}).`,
        'info'
      );
      return true;
    }
    if (res.status === 429) {
      const rate = (await res.json().catch(() => ({}))) as { retry_after?: number };
      triggerAccountRateLimit(session, account, Number(rate.retry_after) || 15, 'التسجيل في مهمة');
      quest.lastError = 'فترة تهدئة لحماية الحساب';
      return false;
    }
    const errText = await res.text().catch(() => '');
    quest.lastError = `تعذر التسجيل (${res.status})`;
    if (res.status === 401 || res.status === 403 || res.status === 400) {
      // Auto-pause to avoid repeating rejected enroll requests
      quest.status = 'available';
      account.nextAutoQueueAt = 0;
    }
    addLog(
      session,
      'quests',
      `تم إيقاف مهمة «${quest.title}» احترازياً عند التسجيل (${res.status}): ${errText.slice(0, 120)}`,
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
  // Conservative Discord Desktop intervals (~26-31s for Play/Stream, ~4.5-6.5s for Video)
  const baseMs = isVideo ? 4600 : 25_500;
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
  if (quest.status !== 'running' || !validateSnowflake(quest.id)) {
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
      await new Promise((r) => setTimeout(r, 1800));
    }
  }

  const isVideo =
    quest.type === 'WATCH_VIDEO' || quest.type === 'WATCH_VIDEO_ON_MOBILE';

  try {
    const headers = await buildDiscordUserHeaders(account.token);
    let resp: globalThis.Response;

    if (isVideo) {
      const step = session.state.safeQuestMode ? 5 : 6;
      const nextTimestamp = Math.min(quest.targetSeconds, quest.progressSeconds + step);
      resp = await fetch(`${DISCORD_API_V9}/quests/${quest.id}/video-progress`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ timestamp: nextTimestamp }),
      });
    } else {
      const streamKey =
        quest.type === 'STREAM_ON_DESKTOP' &&
        validateSnowflake(session.state.voiceConfig.guildId) &&
        validateSnowflake(session.state.voiceConfig.channelId)
          ? `guild:${session.state.voiceConfig.guildId}:${session.state.voiceConfig.channelId}:${account.id}`
          : `call:${account.id}:1`;

      resp = await fetch(`${DISCORD_API_V9}/quests/${quest.id}/heartbeat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          stream_key: streamKey,
          terminal: false,
        }),
      });
    }

    if (resp.status === 429) {
      const rate = (await resp.json().catch(() => ({}))) as { retry_after?: number };
      const retrySec = Number(rate.retry_after) || 15;
      triggerAccountRateLimit(session, account, retrySec, `مهمة «${quest.title}»`);
      account.nextQuestTickAt.set(quest.id, account.rateLimitedUntilMs + 1500);
      return;
    }

    if (resp.status === 401 || resp.status === 403) {
      const errBody = await resp.text().catch(() => '');
      quest.status = 'available';
      account.nextAutoQueueAt = 0;
      quest.lastError = `توقف احترازي (HTTP ${resp.status})`;
      addLog(
        session,
        'quests',
        `حماية الحساب: تم إيقاف مهمة «${quest.title}» تلقائياً بعد استجابة ${resp.status}: ${errBody.slice(0, 100)}`,
        'warning'
      );
      syncAccountPresence(session, account);
      return;
    }

    if (!resp.ok) {
      const errBody = await resp.text().catch(() => '');
      quest.lastError = `استجابة ديسكورد (${resp.status})`;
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
    };

    quest.lastError = null;
    const reportedVal = Number(payload.progress?.[quest.type]?.value);
    if (Number.isFinite(reportedVal)) {
      quest.progressSeconds = Math.min(
        quest.targetSeconds,
        Math.max(quest.progressSeconds, reportedVal)
      );
    } else if (isVideo) {
      quest.progressSeconds = Math.min(quest.targetSeconds, quest.progressSeconds + 5);
    }

    if (payload.completed_at || quest.progressSeconds >= quest.targetSeconds) {
      quest.completedAt = payload.completed_at ?? new Date().toISOString();
      quest.progressSeconds = quest.targetSeconds;
      quest.status = 'completed';

      if (!isVideo) {
        await fetch(`${DISCORD_API_V9}/quests/${quest.id}/heartbeat`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ terminal: true }),
        }).catch(() => undefined);
      }

      addLog(
        session,
        'quests',
        `اكتملت مهمة «${quest.title}» على حساب (${account.summary.username}) — المكافأة: ${quest.rewardName}.`,
        'success'
      );
      syncAccountPresence(session, account);

      // In safeQuestMode, wait 7-11 seconds before queueing next active quest
      if (session.state.safeQuestMode) {
        account.nextAutoQueueAt = Date.now() + 7000 + Math.floor(Math.random() * 4000);
      }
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
  publicOrigin?: string | null
): Promise<{ assetPath: string; appId: string } | null> {
  const trimmed = rawImgUrl.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('mp:')) {
    const fallbackId =
      preferredAppIds.find((id) => id && validateSnowflake(id))?.trim() ??
      FALLBACK_DISCORD_RPC_APP_IDS[0];
    return { assetPath: trimmed, appId: fallbackId };
  }

  const targetUrl = toResolvableExternalUrl(trimmed, publicOrigin);
  if (!targetUrl) return null;

  const candidates = Array.from(
    new Set(
      [...preferredAppIds, ...FALLBACK_DISCORD_RPC_APP_IDS]
        .filter((id): id is string => Boolean(id && validateSnowflake(id)))
        .map((id) => id.trim())
    )
  );

  for (const appId of candidates) {
    const cacheKey = `${appId}::${trimmed}`;
    const cached = externalAssetCache.get(cacheKey);
    if (cached) return cached;
  }
  const autoCached = externalAssetCache.get(`auto::${trimmed}`);
  if (autoCached) return autoCached;

  const headers = await buildDiscordUserHeaders(token);
  for (const appId of candidates) {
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
          externalAssetCache.set(`auto::${trimmed}`, entry);
          return entry;
        }
      } else if (res.status === 429) {
        break;
      }
    } catch {
      // Try next candidate app ID
    }
  }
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

  for (const item of activities) {
    if (!item.enabled) continue;
    const rawImg = (item.imageUrl || '').trim();
    if (!rawImg) continue;

    const resolved = await resolveSingleExternalAsset(
      token,
      rawImg,
      [item.applicationId, botUserId],
      publicOrigin
    );
    if (resolved) {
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
    const item = uploadedMediaMap.get(id);
    if (item) {
      return `data:${item.mime};base64,${item.data.toString('base64')}`;
    }
    return null;
  }

  const safeUrl = sanitizeHttpUrl(trimmed);
  if (!safeUrl.startsWith('http://') && !safeUrl.startsWith('https://')) {
    return null;
  }

  try {
    const res = await fetch(safeUrl, {
      headers: {
        'User-Agent': DISCORD_DESKTOP_UA,
        Accept: 'image/avif,image/webp,image/png,image/jpeg,image/gif,*/*',
      },
      signal: AbortSignal.timeout(7500),
    });
    if (!res.ok) return null;
    const rawMime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    const arrayBuf = await res.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 6 * 1024 * 1024) {
      return null;
    }
    const mime =
      rawMime.startsWith('image/') && !rawMime.includes('svg')
        ? rawMime === 'image/jpg'
          ? 'image/jpeg'
          : rawMime
        : safeUrl.toLowerCase().includes('.gif')
          ? 'image/gif'
          : safeUrl.toLowerCase().includes('.png')
            ? 'image/png'
            : safeUrl.toLowerCase().includes('.webp')
              ? 'image/webp'
              : 'image/jpeg';
    return `data:${mime};base64,${Buffer.from(arrayBuf).toString('base64')}`;
  } catch {
    return null;
  }
}

async function createAndStoreProfileBackup(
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

  const store = loadProfileBackupsStore();
  const existing = Array.isArray(store[account.id]) ? store[account.id] : [];
  const nextList = [record, ...existing].slice(0, 5);
  store[account.id] = nextList;
  saveProfileBackupsStore(store);
  account.summary.profileBackups = toBackupSummaries(nextList);
  return record;
}

async function fetchDiscordProfileAndBadges(
  session: ServerSession,
  account: AccountRuntime
): Promise<DiscordProfileInfo | null> {
  if (Date.now() < account.rateLimitedUntilMs) {
    return account.summary.profile ?? null;
  }

  try {
    const headers = await buildDiscordUserHeaders(account.token);
    const meRes = await fetch(`${DISCORD_API_V10}/users/@me`, {
      headers,
      signal: AbortSignal.timeout(4500),
    });
    if (meRes.status === 429) {
      const rate = (await meRes.json().catch(() => ({}))) as { retry_after?: number };
      triggerAccountRateLimit(session, account, Number(rate.retry_after) || 15, 'جلب البروفايل');
      return account.summary.profile ?? null;
    }
    if (!meRes.ok) return account.summary.profile ?? null;

    const me = (await meRes.json()) as {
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

    interface RawDiscordProfilePayload {
      user_profile?: { bio?: string | null; banner?: string | null; accent_color?: number | null };
      badges?: Array<{ id?: string; description?: string; icon?: string; link?: string }>;
      guild_badges?: Array<{ id?: string; description?: string; icon?: string; link?: string }>;
      premium_type?: number;
      premium_since?: string | null;
      premium_guild_since?: string | null;
      legacy_username?: string | null;
      user?: { public_flags?: number; flags?: number; banner?: string | null; accent_color?: number | null };
    }
    let profileData: RawDiscordProfilePayload | null = null;

    const profRes = await fetch(
      `${DISCORD_API_V9}/users/${account.id}/profile?with_mutual_guilds=true&with_mutual_friends=false&with_mutual_friends_count=false`,
      { headers, signal: AbortSignal.timeout(5000) }
    );
    if (profRes.status === 429) {
      const rate = (await profRes.json().catch(() => ({}))) as { retry_after?: number };
      triggerAccountRateLimit(session, account, Number(rate.retry_after) || 15, 'جلب الشارات');
    } else if (profRes.ok) {
      profileData = (await profRes.json()) as RawDiscordProfilePayload;
    }

    const mergedBadgesMap = new Map<string, DiscordBadgeInfo>();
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

    const flagsVal = Number(
      profileData?.user?.public_flags ?? profileData?.user?.flags ?? me.public_flags ?? me.flags ?? 0
    );
    const premVal = Number(profileData?.premium_type ?? me.premium_type ?? 0);
    for (const decoded of decodeDiscordPublicFlagsBadges(flagsVal, premVal)) {
      if (!mergedBadgesMap.has(decoded.id)) {
        mergedBadgesMap.set(decoded.id, decoded);
      }
    }

    const completedQuestsCount = account.summary.quests.filter((q) => q.status === 'completed').length;
    const derivedExtra = deriveAdditionalDiscordBadges({
      premiumSince: profileData?.premium_since ?? null,
      premiumGuildSince: profileData?.premium_guild_since ?? null,
      legacyUsername: profileData?.legacy_username ?? null,
      completedQuestsCount,
    });
    for (const extraBadge of derivedExtra) {
      if (!mergedBadgesMap.has(extraBadge.id)) {
        mergedBadgesMap.set(extraBadge.id, extraBadge);
      }
    }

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
      bio: profileData?.user_profile?.bio ?? me.bio ?? '',
      avatarUrl,
      bannerUrl,
      accentColor,
      premiumType: premVal,
      badges: Array.from(mergedBadgesMap.values()),
      fetchedAt: new Date().toISOString(),
    };

    account.summary.avatarUrl = avatarUrl;
    account.summary.globalName = profile.globalName;
    account.summary.profile = profile;
    const backupsStore = loadProfileBackupsStore();
    if (Array.isArray(backupsStore[account.id])) {
      account.summary.profileBackups = toBackupSummaries(backupsStore[account.id]);
    }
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
      const raw = (await res.json()) as Array<{ id?: string; name?: string; icon?: string | null }>;
      cachedDetectableGames = raw
        .filter((g) => typeof g.id === 'string' && typeof g.name === 'string')
        .map((g) => ({
          id: g.id!,
          name: g.name!,
          iconUrl:
            g.icon && /^[a-zA-Z0-9_-]+$/.test(g.icon)
              ? `https://cdn.discordapp.com/app-icons/${g.id!}/${g.icon}.png?size=256`
              : null,
        }));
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

// 1-second scheduler for multi-account Safe Quests & Voice Stream Badge
setInterval(() => {
  const now = Date.now();
  for (const [id, session] of sessions.entries()) {
    if (now - session.lastSeenAt > 12 * 3600 * 1000) {
      for (const acc of session.accounts.values()) {
        closeGatewayHandle(acc.gw);
      }
      closeGatewayHandle(session.botGw);
      sessions.delete(id);
      continue;
    }

    for (const account of session.accounts.values()) {
      if (account.rateLimitedUntilMs > 0 && now >= account.rateLimitedUntilMs) {
        account.rateLimitedUntilMs = 0;
        account.summary.rateLimitedUntil = null;
      }
      if (now < account.rateLimitedUntilMs) {
        continue;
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
        const nextAvail = account.summary.quests.find((q) => q.status === 'available');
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
  const session = getSessionFromRequest(req);
  if (!session) {
    res.status(401).json({ error: 'انتهت صلاحية الجلسة.' });
    return;
  }
  session.lastSeenAt = Date.now();
  req.engineSession = session;
  next();
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));

  app.post('/api/session/init', (req, res) => {
    if (!validateSameOriginOrXhr(req)) {
      res.status(403).json({ error: 'طلب غير موثق المصدر.' });
      return;
    }
    let session = getSessionFromRequest(req);
    if (!session) {
      session = createSession();
    } else {
      session.lastSeenAt = Date.now();
    }
    setSessionCookie(req, res, session.id);
    res.json({ sessionToken: session.id, state: session.state });
  });

  app.get('/api/state', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    syncAccountsArray(session);
    res.json({ state: session.state });
  });

  app.get('/api/games/search', requireSession, async (req: AuthedRequest, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q : '';
    const games = await getDetectableGames();
    res.json({ games: filterDetectableGames(games, q, 24) });
  });

  // Public Internet Music Search (iTunes API -> real song covers & metadata)
  app.get('/api/search/music', requireSession, async (req: AuthedRequest, res) => {
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim() || 'Fairuz';
    try {
      const url = `https://itunes.apple.com/search?term=${encodeURIComponent(
        q.slice(0, 80)
      )}&media=music&entity=song&limit=10`;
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
          coverUrl: t.artworkUrl100!.replace('100x100bb', '600x600bb'),
          trackViewUrl: t.trackViewUrl,
        }));
      res.json({ tracks });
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
    if (uploadedMediaMap.size > 120) {
      const oldestKey = uploadedMediaMap.keys().next().value;
      if (oldestKey) uploadedMediaMap.delete(oldestKey);
    }

    const url = `/api/media/${id}.${ext}`;
    res.json({ url });
  });

  app.get('/api/media/:file', (req, res) => {
    const file = String(req.params.file || '');
    const id = file.split('.')[0];
    if (!/^[a-f0-9]{16,32}$/.test(id)) {
      res.status(404).end();
      return;
    }
    const entry = uploadedMediaMap.get(id);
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
        results.push({
          id: `tv-${s.id ?? results.length}`,
          title: s.name,
          subtitle: (s.genres && s.genres.slice(0, 2).join(' · ')) || 'مسلسل / عرض',
          imageUrl: img,
          url: s.url || '',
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
        });
      }
    }

    if (itunesVideoRes.status === 'fulfilled' && itunesVideoRes.value.ok) {
      const mvPayload = (await itunesVideoRes.value.json().catch(() => ({}))) as {
        results?: Array<{
          trackId?: number;
          trackName?: string;
          artistName?: string;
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

  // Public Internet Discord Profile Avatars, Banners & Video/Movie Scene Profiles (AniList + TVMaze Backgrounds)
  app.get('/api/search/profiles', requireSession, async (req: AuthedRequest, res) => {
    const q = (typeof req.query.q === 'string' ? req.query.q : '').trim() || 'Gojo';
    const category = typeof req.query.category === 'string' ? req.query.category : 'all';
    const profiles: ProfileIdeaResult[] = [];

    const wantAnime = category === 'all' || category === 'anime';
    const wantVideo = category === 'all' || category === 'video';

    const requests: Promise<void>[] = [];

    if (wantAnime) {
      requests.push(
        (async () => {
          try {
            const r = await fetch('https://graphql.anilist.co', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                query: `query ($search: String) {
                  chars: Page(perPage: 6) {
                    characters(search: $search) {
                      id
                      name { full native }
                      image { large }
                      siteUrl
                      media(perPage: 1, sort: POPULARITY_DESC) {
                        nodes { title { romaji } bannerImage coverImage { extraLarge } }
                      }
                    }
                  }
                  media: Page(perPage: 6) {
                    media(search: $search, sort: POPULARITY_DESC) {
                      id
                      title { romaji english }
                      format
                      coverImage { extraLarge large }
                      bannerImage
                      siteUrl
                    }
                  }
                }`,
                variables: { search: q.slice(0, 80) },
              }),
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
                media?: {
                  media?: Array<{
                    id?: number;
                    title?: { romaji?: string; english?: string };
                    format?: string;
                    coverImage?: { extraLarge?: string; large?: string };
                    bannerImage?: string | null;
                    siteUrl?: string;
                  }>;
                };
              };
            };

            for (const c of json.data?.chars?.characters ?? []) {
              const avatar = c.image?.large;
              if (!c.name?.full || !avatar) continue;
              const node = c.media?.nodes?.[0];
              profiles.push({
                id: `ani-char-${c.id}`,
                title: c.name.full,
                subtitle: node?.title?.romaji
                  ? `${node.title.romaji} · شخصية + بنر`
                  : c.name.native || 'شخصية مع بنر',
                avatarUrl: avatar,
                bannerUrl: node?.bannerImage || node?.coverImage?.extraLarge || null,
                sourceUrl: c.siteUrl || '',
                category: 'anime',
                isVideoProfile: false,
              });
            }

            for (const m of json.data?.media?.media ?? []) {
              const title = m.title?.english || m.title?.romaji;
              const avatar = m.coverImage?.extraLarge || m.coverImage?.large;
              if (!title || !avatar || !m.bannerImage) continue;
              profiles.push({
                id: `ani-media-${m.id}`,
                title,
                subtitle: `لقطة وبنر ${m.format || 'فيديو'}`,
                avatarUrl: avatar,
                bannerUrl: m.bannerImage,
                sourceUrl: m.siteUrl || '',
                category: 'video',
                isVideoProfile: true,
              });
            }
          } catch {
            // Ignore AniList transient errors
          }
        })()
      );
    }

    if (wantVideo) {
      requests.push(
        (async () => {
          try {
            const videoQuery = category === 'video' && q === 'Gojo' ? 'Batman' : q;
            const tvRes = await fetch(
              `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(videoQuery.slice(0, 80))}`,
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

            const topShows = shows.filter((e) => e.show?.id && e.show?.image?.original).slice(0, 4);
            const enriched = await Promise.all(
              topShows.map(async ({ show }) => {
                let bgUrl: string | null = null;
                try {
                  const imgRes = await fetch(`https://api.tvmaze.com/shows/${show!.id}/images`, {
                    signal: AbortSignal.timeout(3500),
                  });
                  if (imgRes.ok) {
                    const imgs = (await imgRes.json()) as Array<{
                      type?: string;
                      resolutions?: { original?: { url?: string }; medium?: { url?: string } };
                    }>;
                    const bg = imgs.find((i) => i.type === 'background' && i.resolutions?.original?.url);
                    bgUrl = bg?.resolutions?.original?.url ?? null;
                  }
                } catch {
                  // Ignore show background timeout
                }
                return {
                  id: `tv-prof-${show!.id}`,
                  title: show!.name!,
                  subtitle: `${(show!.genres && show!.genres[0]) || 'مشهد فيديو'} · صورة وبنر`,
                  avatarUrl: show!.image!.original || show!.image!.medium || '',
                  bannerUrl: bgUrl || show!.image!.original || null,
                  sourceUrl: show!.url || '',
                  category: 'video' as const,
                  isVideoProfile: true,
                };
              })
            );
            profiles.push(...enriched);
          } catch {
            // Ignore TVMaze errors
          }
        })()
      );
    }

    await Promise.all(requests);
    res.json({ profiles: profiles.slice(0, 12) });
  });

  // Add or update a Discord user account (supports unlimited concurrent accounts in RAM)
  app.post('/api/accounts/add', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const rawToken =
      typeof req.body?.userToken === 'string'
        ? req.body.userToken.trim().replace(/^"(.*)"$/, '$1')
        : '';

    const check = validateDiscordTokenFormat(rawToken, 'user');
    if (!check.valid) {
      res.status(400).json({ error: check.reason });
      return;
    }

    try {
      const headers = await buildDiscordUserHeaders(rawToken);
      const userRes = await fetch(`${DISCORD_API_V10}/users/@me`, { headers });
      if (!userRes.ok) {
        res.status(401).json({
          error: 'رفضت خوادم ديسكورد هذا التوكن. تأكد من نسخه بشكل صحيح وأنه ما زال صالحاً.',
        });
        return;
      }

      const user = (await userRes.json()) as {
        id: string;
        username: string;
        global_name?: string | null;
        avatar?: string | null;
      };

      const existing = session.accounts.get(user.id);
      if (existing) {
        closeGatewayHandle(existing.gw);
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
        guilds: existing?.summary.guilds ?? [],
        quests: existing?.summary.quests ?? [],
        expiredHiddenCount: existing?.summary.expiredHiddenCount ?? 0,
        lastQuestsSyncAt: existing?.summary.lastQuestsSyncAt ?? null,
        lastQuestsError: null,
        rateLimitedUntil: null,
        voiceConnected: existing?.summary.voiceConnected ?? false,
        voiceGuildId: existing?.summary.voiceGuildId ?? null,
        voiceChannelId: existing?.summary.voiceChannelId ?? null,
        isStreaming: existing?.summary.isStreaming ?? false,
      };

      const runtime: AccountRuntime = {
        id: user.id,
        token: rawToken,
        gw: createGatewayHandle(),
        summary,
        nextQuestTickAt: existing?.nextQuestTickAt ?? new Map(),
        nextAutoQueueAt: existing?.nextAutoQueueAt ?? 0,
        rateLimitedUntilMs: existing?.rateLimitedUntilMs ?? 0,
        lastQuestsFetchMs: existing?.lastQuestsFetchMs ?? 0,
      };

      session.accounts.set(user.id, runtime);
      session.state.selectedAccountId = user.id;
      syncAccountsArray(session);

      // Guilds & Voice Channels arrive directly in Gateway READY (0 extra REST calls!)
      connectAccountGateway(session, runtime);

      try {
        const quests = await fetchRealQuests(session, runtime);
        const incompleteCount = quests.filter((q) => q.status !== 'completed').length;
        const completedCount = quests.filter((q) => q.status === 'completed').length;
        addLog(
          session,
          'quests',
          `تم ربط حساب (${user.username}) وجلب ${quests.length} مهمة نشطة (${incompleteCount} غير منجزة · ${completedCount} منجزة).`,
          'success'
        );
      } catch (err) {
        addLog(
          session,
          'quests',
          err instanceof Error ? err.message : `تعذر جلب مهام حساب (${user.username}).`,
          'warning'
        );
      }

      // Safely fetch profile & badges for the newly connected account
      await fetchDiscordProfileAndBadges(session, runtime);

      syncAccountsArray(session);
      res.json({ state: session.state });
    } catch {
      res.status(502).json({ error: 'تعذر الاتصال بخوادم ديسكورد حالياً.' });
    }
  });

  app.post('/api/accounts/:id/select', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const accountId = String(req.params.id || '');
    if (!session.accounts.has(accountId)) {
      res.status(404).json({ error: 'الحساب غير موجود في الجلسة.' });
      return;
    }
    session.state.selectedAccountId = accountId;
    syncAccountsArray(session);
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
    closeGatewayHandle(acc.gw);
    session.accounts.delete(accountId);
    session.state.voiceConfig.watchStreamAccountIds =
      session.state.voiceConfig.watchStreamAccountIds.filter((id) => id !== accountId);
    if (session.state.selectedAccountId === accountId) {
      session.state.selectedAccountId = null;
    }
    syncAccountsArray(session);
    savePersistedPreferences(session.state);
    addLog(session, 'bot', `تم فصل الحساب (${acc.summary.username}) من الجلسة.`, 'info');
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
    savePersistedPreferences(session.state);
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

  app.post('/api/quests/start-all', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const account = getSelectedAccount(session);
    if (!account) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }
    const incomplete = account.summary.quests.filter((q) => q.status === 'available');
    if (incomplete.length === 0) {
      res.json({ state: session.state });
      return;
    }

    account.summary.quests = startAllIncompleteQuests(
      account.summary.quests,
      session.state.safeQuestMode
    );
    syncAccountsArray(session);
    syncAccountPresence(session, account);

    for (const q of account.summary.quests) {
      if (q.status === 'running') {
        account.nextQuestTickAt.set(q.id, 0);
        void sendRealQuestTick(session, account, q);
      }
    }

    addLog(
      session,
      'quests',
      session.state.safeQuestMode
        ? `بدأ الطابور الآمن لإنجاز ${incomplete.length} مهمة واحدة تلو الأخرى لحماية حساب (${account.summary.username}).`
        : `بدأ إنجاز ${incomplete.length} مهام على حساب (${account.summary.username}).`,
      'success'
    );
    res.json({ state: session.state });
  });

  app.post('/api/quests/:id/toggle', requireSession, async (req: AuthedRequest, res) => {
    const questId = String(req.params.id || '');
    const session = req.engineSession!;
    const account = getSelectedAccount(session);
    if (!account) {
      res.status(400).json({ error: 'يرجى ربط حساب ديسكورد أولاً.' });
      return;
    }

    const quest = account.summary.quests.find((q) => q.id === questId);
    if (!quest) {
      res.status(404).json({ error: 'المهمة غير موجودة.' });
      return;
    }
    if (quest.status === 'completed') {
      res.json({ state: session.state });
      return;
    }

    const nextStatus = quest.status === 'running' ? 'available' : 'running';
    quest.status = nextStatus;
    quest.lastError = null;
    syncAccountsArray(session);
    syncAccountPresence(session, account);

    if (nextStatus === 'running') {
      if (
        quest.type === 'STREAM_ON_DESKTOP' &&
        !session.state.voiceSession.connected &&
        validateSnowflake(session.state.voiceConfig.guildId) &&
        validateSnowflake(session.state.voiceConfig.channelId)
      ) {
        session.state.voiceConfig.goLiveEnabled = true;
        session.state.voiceSession.connected = true;
        session.state.voiceSession.accountInRoom = true;
        session.state.voiceSession.isStreaming = true;
        savePersistedPreferences(session.state);
        syncVoiceAndStreamGateway(session);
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
      addLog(session, 'quests', `تم إيقاف مهمة «${quest.title}» مؤقتاً.`, 'warning');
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
    const accentHex =
      typeof req.body?.accentColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(req.body.accentColor.trim())
        ? parseInt(req.body.accentColor.trim().slice(1), 16)
        : undefined;

    if (
      globalName === undefined &&
      bio === undefined &&
      avatarSource === undefined &&
      bannerSource === undefined &&
      accentHex === undefined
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
        acc,
        `نسخة تلقائية قبل التعديل (${new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })})`
      );

      const headers = await buildDiscordUserHeaders(acc.token);
      const warnings: string[] = [];

      // 2) Resolve Avatar & Banner to Data URIs if provided
      let avatarDataUri: string | null = null;
      if (avatarSource) {
        avatarDataUri = await resolveImageSourceToDataUri(avatarSource);
        if (!avatarDataUri) {
          warnings.push('تعذر تحميل صورة البروفايل المختارة من المصدر.');
        }
      }

      let bannerDataUri: string | null = null;
      if (bannerSource) {
        bannerDataUri = await resolveImageSourceToDataUri(bannerSource);
        if (!bannerDataUri) {
          warnings.push('تعذر تحميل صورة البنر المختارة من المصدر.');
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
        if (!meRes.ok) {
          const errTxt = await meRes.text().catch(() => '');
          // If both avatar & global_name failed together, retry avatar alone in case global_name was rate-limited/rejected
          if (mePatch.avatar && mePatch.global_name) {
            const retryAvatar = await fetch(`${DISCORD_API_V9}/users/@me`, {
              method: 'PATCH',
              headers,
              body: JSON.stringify({ avatar: mePatch.avatar }),
            });
            if (retryAvatar.ok) {
              warnings.push('تم تطبيق الصورة بنجاح، بينما رفض ديسكورد تغيير الاسم مؤقتاً (انتظر قليلًا).');
            } else {
              res.status(400).json({
                error: `رفض ديسكورد تعديل البروفايل (${meRes.status}): ${errTxt.slice(0, 120)}`,
              });
              return;
            }
          } else {
            res.status(400).json({
              error: `رفض ديسكورد تعديل البروفايل (${meRes.status}): ${errTxt.slice(0, 120)}`,
            });
            return;
          }
        }
      }

      // 4) Update /users/@me/profile (bio, accent_color, banner)
      const profilePatch: Record<string, unknown> = {};
      if (bio !== undefined) profilePatch.bio = bio;
      if (accentHex !== undefined) profilePatch.accent_color = accentHex;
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
        } else if (!profPatchRes.ok && bannerDataUri) {
          // Non-Nitro accounts cannot upload image banners; retry bio + accent_color cleanly
          const fallbackPatch: Record<string, unknown> = {};
          if (bio !== undefined) fallbackPatch.bio = bio;
          if (accentHex !== undefined) fallbackPatch.accent_color = accentHex;
          if (Object.keys(fallbackPatch).length > 0) {
            await fetch(`${DISCORD_API_V9}/users/@me/profile`, {
              method: 'PATCH',
              headers,
              body: JSON.stringify(fallbackPatch),
            }).catch(() => undefined);
          }
          warnings.push('ملاحظة: ديسكورد يشترط اشتراك Nitro لرفع صورة البنر، بينما تم تطبيق الصورة والباقي بنجاح.');
        }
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
    const store = loadProfileBackupsStore();
    const list = Array.isArray(store[acc.id]) ? store[acc.id] : [];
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
        const entry = uploadedMediaMap.get(id);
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
          [raw.applicationId, session.botUserId],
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

  // Simultaneous Multi-Activity Presence Studio (Playing + Listening + Watching + Streaming + Competing)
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

    const allowedTypes: ActivityType[] = [0, 2, 3, 1, 5];
    const incomingList = Array.isArray(req.body?.activities) ? req.body.activities : [];
    const sanitizedActivities: ActivityItem[] = allowedTypes.map((t) => {
      const raw = incomingList.find((x: unknown) => {
        if (!x || typeof x !== 'object') return false;
        return Number((x as { activityType?: unknown }).activityType) === t;
      }) as Partial<ActivityItem> | undefined;

      const rawImg = typeof raw?.imageUrl === 'string' ? raw.imageUrl.trim().slice(0, 400) : '';
      const safeImg = rawImg.startsWith('mp:') ? rawImg : sanitizeHttpUrl(rawImg);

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
        startedAt: typeof raw?.startedAt === 'string' ? raw.startedAt : new Date().toISOString(),
      });
    });

    const activeEnabled = sanitizedActivities.filter((a) => a.enabled && a.name.trim());
    if (activeEnabled.length === 0) {
      res.status(400).json({ error: 'يرجى تفعيل نشاط واحد على الأقل وكتابة اسمه.' });
      return;
    }

    const selected = getSelectedAccount(session);
    const publicOrigin = getPublicOriginFromRequest(req);
    let assetWarnings: string[] = [];
    if (selected) {
      const resolution = await resolveExternalAssetsForActivities(
        selected.token,
        activeEnabled,
        session.botUserId,
        publicOrigin
      );
      assetWarnings = resolution.failedNames;
    }

    session.state.presence = {
      active: true,
      onlineStatus,
      applyToAllAccounts,
      activities: sanitizedActivities,
      startedAt: new Date().toISOString(),
    };

    savePersistedPreferences(session.state);
    syncAllAccountsPresence(session);

    const summaryLabels = activeEnabled
      .map((a) => `${getActivityTypeLabel(a.activityType).split(' ')[0]}: ${a.name}`)
      .join(' + ');

    addLog(
      session,
      'presence',
      `تم تفعيل وحفظ (${activeEnabled.length}) حالات معاً: ${summaryLabels}${
        applyToAllAccounts ? ' على جميع الحسابات' : ''
      }.${assetWarnings.length > 0 ? ` (تنبيه صور: ${assetWarnings.join('، ')})` : ''}`,
      assetWarnings.length > 0 ? 'warning' : 'success'
    );
    res.json({ state: session.state, assetWarnings });
  });

  app.post('/api/presence/clear', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    session.state.presence = {
      ...session.state.presence,
      active: false,
      startedAt: null,
    };
    savePersistedPreferences(session.state);
    syncAllAccountsPresence(session);
    addLog(session, 'presence', 'تم إيقاف الحالات المخصصة.', 'info');
    res.json({ state: session.state });
  });

  app.post('/api/discord/connect-bot', requireSession, async (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    const rawToken = typeof req.body?.botToken === 'string' ? req.body.botToken.trim() : '';
    const check = validateDiscordTokenFormat(rawToken, 'bot');
    if (!check.valid) {
      res.status(400).json({ error: check.reason });
      return;
    }

    try {
      const userRes = await fetch(`${DISCORD_API_V10}/users/@me`, {
        headers: { Authorization: `Bot ${rawToken}` },
      });
      if (!userRes.ok) {
        res.status(401).json({ error: 'رفضت خوادم ديسكورد توكن البوت.' });
        return;
      }
      const botUser = (await userRes.json()) as { id?: string; username?: string };
      session.botToken = rawToken;
      session.botUserId = botUser.id && validateSnowflake(botUser.id) ? botUser.id : null;
      session.state.bot.connected = true;
      session.state.bot.username = botUser.username ?? 'Watcher Bot';
      session.state.bot.guilds = [];

      // Bot guilds & voice channels arrive via Gateway GUILD_CREATE events (0 REST burst)
      connectBotGateway(session, rawToken);
      res.json({ state: session.state });
    } catch {
      res.status(502).json({ error: 'تعذر الوصول إلى خوادم ديسكورد.' });
    }
  });

  app.post('/api/discord/disconnect', requireSession, (req: AuthedRequest, res) => {
    const session = req.engineSession!;
    for (const acc of session.accounts.values()) {
      closeGatewayHandle(acc.gw);
    }
    session.accounts.clear();
    closeGatewayHandle(session.botGw);
    session.botToken = null;
    session.botUserId = null;
    session.state = createInitialEngineState();
    savePersistedPreferences(session.state);
    addLog(session, 'bot', 'تم فصل جميع الحسابات والبوت ومسح مفاتيح الجلسة من الذاكرة.', 'info');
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

    savePersistedPreferences(session.state);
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
    syncVoiceAndStreamGateway(session);
    addLog(session, 'voice', 'تمت مغادرة الروم الصوتي وإيقاف البث.', 'warning');
    res.json({ state: session.state });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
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
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
