import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountVoiceConfig,
  AppEngineState,
  PresenceConfig,
  ProfileBackupSummary,
  VoiceAnchorConfig,
} from '../src/lib/types.ts';

export interface ProfileBackupRecord extends ProfileBackupSummary {
  avatarDataUri: string | null;
  bannerDataUri: string | null;
}

export interface PersistedPreferences {
  voiceConfig?: VoiceAnchorConfig;
  accountVoiceConfigs?: Record<string, AccountVoiceConfig>;
  presence?: PresenceConfig;
  safeQuestMode?: boolean;
  autoSolveNewQuests?: boolean;
  includeDesktopPlayInAutoSolve?: boolean;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;

export function normalizeOwnerKey(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return null;
  if (/^(fb|dc):[a-zA-Z0-9_-]{3,128}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function hashOwnerKey(ownerKey: string): string {
  return crypto.createHash('sha256').update(ownerKey, 'utf8').digest('hex').slice(0, 32);
}

export function buildProfileBackupScopeKey(ownerKey: string, accountId: string): string {
  const safeAccountId = accountId.replace(/[^a-zA-Z0-9_-]/g, '');
  return `${hashOwnerKey(ownerKey)}:${safeAccountId}`;
}

export function getWorkspaceFilePath(ownerKey: string, dataDir = DEFAULT_DATA_DIR): string {
  const workspacesDir = path.join(dataDir, 'workspaces');
  return path.join(workspacesDir, `${hashOwnerKey(ownerKey)}.json`);
}

export function removeLegacyGlobalPreferencesFile(dataDir = DEFAULT_DATA_DIR): void {
  const legacyFile = path.join(dataDir, 'preferences.json');
  try {
    if (fs.existsSync(legacyFile)) {
      fs.unlinkSync(legacyFile);
    }
  } catch {
    // Ignore cleanup errors gracefully
  }
}

export function loadOwnerPreferences(
  ownerKey: string | null | undefined,
  dataDir = DEFAULT_DATA_DIR
): PersistedPreferences {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return {};
  try {
    const filePath = getWorkspaceFilePath(normalized, dataDir);
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as PersistedPreferences;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveOwnerPreferences(
  ownerKey: string | null | undefined,
  state: AppEngineState,
  dataDir = DEFAULT_DATA_DIR
): boolean {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return false;
  try {
    const filePath = getWorkspaceFilePath(normalized, dataDir);
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    // Strictly non-secret workspace preferences only (NO Discord tokens written to workspace files)
    const payload: PersistedPreferences = {
      voiceConfig: state.voiceConfig,
      accountVoiceConfigs: state.accountVoiceConfigs,
      presence: state.presence,
      safeQuestMode: state.safeQuestMode,
      autoSolveNewQuests: state.autoSolveNewQuests,
      includeDesktopPlayInAutoSolve: Boolean(state.includeDesktopPlayInAutoSolve),
    };
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), 'utf8');
    return true;
  } catch {
    return false;
  }
}

function getBackupsV2FilePath(dataDir = DEFAULT_DATA_DIR): string {
  return path.join(dataDir, 'profile-backups-v2.json');
}

function loadScopedBackupsStore(dataDir = DEFAULT_DATA_DIR): Record<string, ProfileBackupRecord[]> {
  try {
    const filePath = getBackupsV2FilePath(dataDir);
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, ProfileBackupRecord[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveScopedBackupsStore(
  store: Record<string, ProfileBackupRecord[]>,
  dataDir = DEFAULT_DATA_DIR
): void {
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(getBackupsV2FilePath(dataDir), JSON.stringify(store, null, 2), 'utf8');
  } catch {
    // Ignore filesystem errors gracefully
  }
}

export function loadProfileBackupsForOwnerAccount(
  ownerKey: string | null | undefined,
  accountId: string,
  dataDir = DEFAULT_DATA_DIR
): ProfileBackupRecord[] {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return [];
  const scopeKey = buildProfileBackupScopeKey(normalized, accountId);
  const store = loadScopedBackupsStore(dataDir);
  return Array.isArray(store[scopeKey]) ? store[scopeKey] : [];
}

export function saveProfileBackupsForOwnerAccount(
  ownerKey: string | null | undefined,
  accountId: string,
  records: ProfileBackupRecord[],
  dataDir = DEFAULT_DATA_DIR
): void {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return;
  const scopeKey = buildProfileBackupScopeKey(normalized, accountId);
  const store = loadScopedBackupsStore(dataDir);
  store[scopeKey] = records.slice(0, 6);
  saveScopedBackupsStore(store, dataDir);
}

function decodeBase64UrlJson<T>(segment: string): T | null {
  try {
    const json = Buffer.from(segment, 'base64url').toString('utf8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

async function getFirebasePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (Object.keys(cachedCerts).length > 0 && now < cachedCertsExpiresAt) {
    return cachedCerts;
  }
  const res = await fetch(FIREBASE_CERTS_URL, {
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    if (Object.keys(cachedCerts).length > 0) return cachedCerts;
    throw new Error(`Failed to load Firebase x509 certs: ${res.status}`);
  }
  const certs = (await res.json()) as Record<string, string>;
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600 * 1000;
  cachedCerts = certs;
  cachedCertsExpiresAt = now + maxAgeMs;
  return cachedCerts;
}

export interface VerifiedFirebaseToken {
  uid: string;
  email: string | null;
  emailVerified: boolean;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string
): Promise<VerifiedFirebaseToken | null> {
  if (!idToken || typeof idToken !== 'string') return null;
  const parts = idToken.trim().split('.');
  if (parts.length !== 3) return null;

  const [headerSeg, payloadSeg, sigSeg] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerSeg);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadSeg);

  if (!header || !payload) return null;
  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== expectedProjectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) return null;
  if (typeof payload.sub !== 'string' || !/^[a-zA-Z0-9_:-]{3,128}$/.test(payload.sub)) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

  try {
    const certs = await getFirebasePublicCerts();
    let pem = certs[header.kid];
    if (!pem) {
      cachedCertsExpiresAt = 0;
      const freshCerts = await getFirebasePublicCerts();
      pem = freshCerts[header.kid];
    }
    if (!pem) return null;

    const sigBuf = Buffer.from(sigSeg, 'base64url');
    const signedInput = Buffer.from(`${headerSeg}.${payloadSeg}`, 'utf8');
    const ok = crypto.verify('RSA-SHA256', signedInput, pem, sigBuf);
    if (!ok) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : null,
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}
