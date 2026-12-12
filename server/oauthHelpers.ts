import crypto from 'node:crypto';
import {
  loadEncryptedOAuthSessions,
  saveEncryptedOAuthSessions,
} from './workspaceStore.ts';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days persistent Discord OAuth login
const MAX_SESSIONS = 5000;

export interface DiscordOAuthUser {
  id: string;
  username: string;
  globalName: string;
  avatarUrl: string | null;
}

interface PendingStateEntry {
  nonceHash: string;
  redirectUri?: string;
  expiresAt: number;
}

export interface OAuthSessionEntry {
  accessToken: string;
  user: DiscordOAuthUser;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __discordOAuthPendingStates?: Map<string, PendingStateEntry>;
  __discordOAuthSessions?: Map<string, OAuthSessionEntry>;
  __discordOAuthHydrated?: boolean;
};

const pendingStates = (globalStore.__discordOAuthPendingStates ??= new Map());
const oauthSessions = (globalStore.__discordOAuthSessions ??= new Map());

function ensureOAuthSessionsHydrated(): void {
  if (globalStore.__discordOAuthHydrated) return;
  globalStore.__discordOAuthHydrated = true;
  const persisted = loadEncryptedOAuthSessions<OAuthSessionEntry>();
  const now = Date.now();
  for (const [sid, entry] of Object.entries(persisted)) {
    if (
      entry &&
      typeof entry.accessToken === 'string' &&
      entry.user &&
      typeof entry.user.id === 'string' &&
      typeof entry.expiresAt === 'number' &&
      entry.expiresAt > now
    ) {
      oauthSessions.set(sid, entry);
    }
  }
}

function flushOAuthSessionsToDisk(): void {
  const snapshot: Record<string, OAuthSessionEntry> = {};
  const now = Date.now();
  for (const [sid, entry] of oauthSessions.entries()) {
    if (entry.expiresAt > now) {
      snapshot[sid] = entry;
    }
  }
  saveEncryptedOAuthSessions(snapshot);
}

export const OAUTH_STATE_COOKIE_NAME = 'oauth_state_nonce';
export const OAUTH_SESSION_COOKIE_NAME = 'oauth_session';

function extractTrustedOriginFromRequest(req?: {
  headers?: Record<string, string | string[] | undefined>;
  protocol?: string;
}): string | null {
  if (!req?.headers) return null;
  const fwdHost = String(req.headers['x-forwarded-host'] || req.headers['host'] || '')
    .split(',')[0]
    .trim();
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim();
  const hostCandidate =
    fwdHost &&
    !fwdHost.startsWith('localhost') &&
    !fwdHost.startsWith('127.0.0.1') &&
    !fwdHost.startsWith('0.0.0.0')
      ? `${proto === 'http' ? 'http' : 'https'}://${fwdHost}`
      : '';

  const candidates = [hostCandidate, req.headers['origin'], req.headers['referer']];
  for (const raw of candidates) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    try {
      const parsed = new URL(raw.trim());
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname.endsWith('.ai.studio') || parsed.hostname.endsWith('.run.app'))
      ) {
        return parsed.origin;
      }
    } catch {
      // Ignore malformed candidate
    }
  }
  return null;
}

export function getAppUrl(req?: {
  headers?: Record<string, string | string[] | undefined>;
  protocol?: string;
}): string {
  const reqOrigin = extractTrustedOriginFromRequest(req);
  if (reqOrigin) {
    return reqOrigin;
  }
  const raw = process.env['APP_URL'];
  if (raw && raw.trim()) {
    return raw.trim().replace(/\/+$/, '');
  }
  return 'http://localhost:3000';
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function isAllowedRequestOrigin(
  originHeader: string | undefined,
  hostHeader?: string | undefined
): boolean {
  if (!originHeader) return false;
  if (originHeader === getExpectedOrigin()) return true;
  if (hostHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.host === hostHeader) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function getRedirectUri(
  callbackPath = '/auth/callback',
  req?: { headers?: Record<string, string | string[] | undefined>; protocol?: string }
): string {
  return `${getAppUrl(req)}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(redirectUri?: string): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    redirectUri,
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: boolean; redirectUri?: string } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState);
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  const valid =
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf);
  return { valid, redirectUri: entry.redirectUri };
}

export function saveOAuthSession(
  sessionId: string,
  accessToken: string,
  user: DiscordOAuthUser
): void {
  ensureOAuthSessionsHydrated();
  const now = Date.now();
  for (const [key, entry] of oauthSessions.entries()) {
    if (entry.expiresAt <= now) oauthSessions.delete(key);
  }
  while (oauthSessions.size >= MAX_SESSIONS) {
    const oldestKey = oauthSessions.keys().next().value;
    if (!oldestKey) break;
    oauthSessions.delete(oldestKey);
  }
  oauthSessions.set(sessionId, {
    accessToken,
    user,
    expiresAt: now + SESSION_TTL_MS,
  });
  flushOAuthSessionsToDisk();
}

export function getOAuthSession(sessionId: string | undefined): OAuthSessionEntry | null {
  ensureOAuthSessionsHydrated();
  if (!sessionId) return null;
  const entry = oauthSessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    oauthSessions.delete(sessionId);
    flushOAuthSessionsToDisk();
    return null;
  }
  return entry;
}

export function deleteOAuthSession(sessionId: string | undefined): void {
  ensureOAuthSessionsHydrated();
  if (sessionId) {
    oauthSessions.delete(sessionId);
    flushOAuthSessionsToDisk();
  }
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string
): string {
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: errorMessage || 'Authentication failed' };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'تم تسجيل الدخول عبر ديسكورد بنجاح. سيتم إغلاق هذه النافذة تلقائياً.'
    : 'تعذر إتمام تسجيل الدخول. يمكنك إغلاق هذه النافذة والمحاولة مجدداً.';

  return `<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="utf-8" />
    <title>Damnit — Discord OAuth</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: #000000;
        color: #ffffff;
        font-family: system-ui, -apple-system, sans-serif;
        text-align: center;
        padding: 24px;
      }
      .box {
        border: 1px solid rgba(255,255,255,0.18);
        border-radius: 12px;
        padding: 24px 28px;
        background: #0a0a0a;
        max-width: 380px;
      }
    </style>
  </head>
  <body>
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/';
        }
      })();
    </script>
    <div class="box"><p>${statusText}</p></div>
  </body>
</html>`;
}
