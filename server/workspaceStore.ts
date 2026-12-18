import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AccountVoiceConfig,
  AppEngineState,
  PresenceConfig,
  ProfileBackupSummary,
  ScheduledMessageTask,
  StatusRotatorConfig,
  VoiceAnchorConfig,
  WebhookAlertConfig,
} from '../src/lib/types.ts';

export interface ProfileBackupRecord extends ProfileBackupSummary {
  avatarDataUri: string | null;
  bannerDataUri: string | null;
}

export interface EncryptedAccountVaultEntry {
  discordId: string;
  encryptedToken: string;
  addedAt: string;
}

export interface PersistedPreferences {
  ownerKey?: string;
  selectedAccountId?: string | null;
  primaryAccountId?: string | null;
  voiceConfig?: VoiceAnchorConfig;
  accountVoiceConfigs?: Record<string, AccountVoiceConfig>;
  voiceConnectedActive?: boolean;
  badgeHoursTotal?: number;
  presence?: PresenceConfig;
  accountPresences?: Record<string, PresenceConfig>;
  statusRotator?: StatusRotatorConfig;
  alertConfig?: WebhookAlertConfig;
  scheduledMessages?: ScheduledMessageTask[];
  safeQuestMode?: boolean;
  autoSolveNewQuests?: boolean;
  includeDesktopPlayInAutoSolve?: boolean;
  encryptedAccounts?: EncryptedAccountVaultEntry[];
  encryptedBotToken?: string | null;
  lastSavedAt?: string;
}

export interface DecryptedVaultAccountRecord {
  discordId: string;
  token: string;
  addedAt: string;
}

const DEFAULT_DATA_DIR = path.resolve(process.cwd(), 'data');
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedCerts: Record<string, string> = {};
let cachedCertsExpiresAt = 0;
const vaultKeyCache = new Map<string, Buffer>();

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

function readProjectAppIdFallback(): string {
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as {
        projectId?: string;
        appId?: string;
        apiKey?: string;
      };
      return `${parsed.projectId || ''}:${parsed.appId || ''}`;
    }
  } catch {
    // Ignore config read errors
  }
  return 'gen-lang-client-0402859988';
}

function getDeterministicVaultKey(): Buffer {
  const envKey = process.env['VAULT_MASTER_KEY'];
  if (envKey && envKey.trim().length >= 16) {
    return crypto.createHash('sha256').update(envKey.trim(), 'utf8').digest();
  }
  const secretSeed = [
    process.env['DISCORD_CLIENT_SECRET'] || '',
    process.env['DISCORD_CLIENT_ID'] || '',
    readProjectAppIdFallback(),
    'damnit-vault-master-v2',
  ].join('|');
  return crypto.createHash('sha256').update(secretSeed, 'utf8').digest();
}

function getLegacyFileVaultKey(dataDir = DEFAULT_DATA_DIR): Buffer | null {
  const resolvedDir = path.resolve(dataDir);
  const cached = vaultKeyCache.get(resolvedDir);
  if (cached) return cached;

  const keyPath = path.join(resolvedDir, '.vault.key');
  try {
    if (fs.existsSync(keyPath)) {
      const existing = fs.readFileSync(keyPath, 'utf8').trim();
      if (existing.length >= 32) {
        const buf = crypto.createHash('sha256').update(existing, 'utf8').digest();
        vaultKeyCache.set(resolvedDir, buf);
        return buf;
      }
    }
  } catch {
    // Ignore read error
  }
  return null;
}

function getVaultMasterKey(dataDir = DEFAULT_DATA_DIR): Buffer {
  // Always use VAULT_MASTER_KEY or deterministic project+secret derivation for NEW writes so Cloud Run restarts never break decryption
  void dataDir;
  return getDeterministicVaultKey();
}

function tryDecryptWithKey(
  key: Buffer,
  iv: Buffer,
  tag: Buffer,
  ciphertext: Buffer,
  aadContext: string
): string | null {
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.from(aadContext, 'utf8'));
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function encryptVaultSecret(
  plaintext: string,
  aadContext = 'damnit-vault',
  dataDir = DEFAULT_DATA_DIR
): string {
  const key = getVaultMasterKey(dataDir);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(aadContext, 'utf8'));
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v2.${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptVaultSecret(
  payload: string | null | undefined,
  aadContext = 'damnit-vault',
  dataDir = DEFAULT_DATA_DIR
): string | null {
  if (!payload || typeof payload !== 'string') return null;
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== 'v2') return null;
  try {
    const iv = Buffer.from(parts[1], 'base64');
    const tag = Buffer.from(parts[2], 'base64');
    const ciphertext = Buffer.from(parts[3], 'base64');
    if (iv.length !== 12 || tag.length !== 16) return null;

    const primaryKey = getDeterministicVaultKey();
    const primaryResult = tryDecryptWithKey(primaryKey, iv, tag, ciphertext, aadContext);
    if (primaryResult !== null) return primaryResult;

    const legacyKey = getLegacyFileVaultKey(dataDir);
    if (legacyKey) {
      return tryDecryptWithKey(legacyKey, iv, tag, ciphertext, aadContext);
    }
    return null;
  } catch {
    return null;
  }
}

const CLIENT_CLOUD_KEY_SALT = 'damnit-workspace-aes-gcm-v1';

export function sealAccountTokenForClientUid(uid: string, plaintextToken: string): string {
  const derivedKey = crypto.pbkdf2Sync(
    Buffer.from(`${uid}:${CLIENT_CLOUD_KEY_SALT}`, 'utf8'),
    Buffer.from(CLIENT_CLOUD_KEY_SALT, 'utf8'),
    60000,
    32,
    'sha256'
  );
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey, iv);
  const encrypted = Buffer.concat([cipher.update(plaintextToken, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  const combined = Buffer.concat([encrypted, tag]);
  return `v1.${iv.toString('base64')}.${combined.toString('base64')}`;
}

export function saveIdentityLink(
  discordId: string,
  fbUid: string,
  dataDir = DEFAULT_DATA_DIR
): void {
  if (!/^[0-9]{10,32}$/.test(discordId) || !/^[a-zA-Z0-9_:-]{3,128}$/.test(fbUid)) return;
  const filePath = path.join(dataDir, 'identity-links.json');
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    let existing: Record<string, string> = {};
    if (fs.existsSync(filePath)) {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, string>;
      if (parsed && typeof parsed === 'object') existing = parsed;
    }
    if (existing[discordId] === fbUid) return;
    existing[discordId] = fbUid;
    fs.writeFileSync(filePath, JSON.stringify(existing, null, 2), { encoding: 'utf8', mode: 0o600 });
  } catch {
    // Ignore filesystem errors gracefully
  }
}

export function getLinkedFirebaseUid(
  discordId: string | null | undefined,
  dataDir = DEFAULT_DATA_DIR
): string | null {
  if (!discordId || !/^[0-9]{10,32}$/.test(discordId)) return null;
  const filePath = path.join(dataDir, 'identity-links.json');
  try {
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Record<string, string>;
    const val = parsed?.[discordId];
    return typeof val === 'string' && /^[a-zA-Z0-9_:-]{3,128}$/.test(val) ? val : null;
  } catch {
    return null;
  }
}

export function saveUploadedMediaToDisk(
  id: string,
  mime: string,
  data: Buffer,
  dataDir = DEFAULT_DATA_DIR
): void {
  if (!/^[a-f0-9]{16,32}$/.test(id)) return;
  const mediaDir = path.join(dataDir, 'media');
  try {
    if (!fs.existsSync(mediaDir)) {
      fs.mkdirSync(mediaDir, { recursive: true });
    }
    fs.writeFileSync(
      path.join(mediaDir, `${id}.json`),
      JSON.stringify({ mime, data: data.toString('base64'), createdAt: Date.now() }),
      { encoding: 'utf8', mode: 0o600 }
    );
  } catch {
    // Ignore disk cache errors gracefully
  }
}

export function loadUploadedMediaFromDisk(
  id: string,
  dataDir = DEFAULT_DATA_DIR
): { mime: string; data: Buffer; createdAt: number } | null {
  if (!/^[a-f0-9]{16,32}$/.test(id)) return null;
  const filePath = path.join(dataDir, 'media', `${id}.json`);
  try {
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
      mime?: string;
      data?: string;
      createdAt?: number;
    };
    if (!parsed?.mime || !parsed?.data) return null;
    return {
      mime: parsed.mime,
      data: Buffer.from(parsed.data, 'base64'),
      createdAt: Number(parsed.createdAt) || Date.now(),
    };
  } catch {
    return null;
  }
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

function readRawWorkspaceFile(
  ownerKey: string,
  dataDir = DEFAULT_DATA_DIR
): PersistedPreferences {
  try {
    const filePath = getWorkspaceFilePath(ownerKey, dataDir);
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw) as PersistedPreferences;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRawWorkspaceFile(
  ownerKey: string,
  payload: PersistedPreferences,
  dataDir = DEFAULT_DATA_DIR
): boolean {
  try {
    const filePath = getWorkspaceFilePath(ownerKey, dataDir);
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

export function loadOwnerPreferences(
  ownerKey: string | null | undefined,
  dataDir = DEFAULT_DATA_DIR
): PersistedPreferences {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return {};
  return readRawWorkspaceFile(normalized, dataDir);
}

export function saveOwnerPreferences(
  ownerKey: string | null | undefined,
  state: AppEngineState,
  dataDir = DEFAULT_DATA_DIR
): boolean {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return false;
  const existing = readRawWorkspaceFile(normalized, dataDir);
  const payload: PersistedPreferences = {
    ...existing,
    ownerKey: normalized,
    selectedAccountId: state.selectedAccountId,
    primaryAccountId: state.primaryAccountId ?? state.selectedAccountId ?? null,
    voiceConfig: state.voiceConfig,
    accountVoiceConfigs: state.accountVoiceConfigs,
    voiceConnectedActive: Boolean(state.voiceSession?.connected),
    badgeHoursTotal: Number((state.voiceSession?.badgeHoursTotal ?? 0).toFixed(4)),
    presence: state.presence,
    accountPresences: state.accountPresences ?? {},
    statusRotator: state.statusRotator,
    alertConfig: state.alertConfig,
    scheduledMessages: Array.isArray(state.scheduledMessages) ? state.scheduledMessages.slice(0, 5) : [],
    safeQuestMode: state.safeQuestMode,
    autoSolveNewQuests: state.autoSolveNewQuests,
    includeDesktopPlayInAutoSolve: Boolean(state.includeDesktopPlayInAutoSolve),
    lastSavedAt: new Date().toISOString(),
  };
  return writeRawWorkspaceFile(normalized, payload, dataDir);
}

export function saveOwnerAccountToken(
  ownerKey: string | null | undefined,
  discordId: string,
  rawToken: string,
  dataDir = DEFAULT_DATA_DIR
): boolean {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized || !discordId || !rawToken) return false;
  const existing = readRawWorkspaceFile(normalized, dataDir);
  const encryptedToken = encryptVaultSecret(rawToken, `acc:${normalized}:${discordId}`, dataDir);
  const prevAccounts = Array.isArray(existing.encryptedAccounts) ? existing.encryptedAccounts : [];
  const filtered = prevAccounts.filter((item) => item.discordId !== discordId);
  const nextAccounts: EncryptedAccountVaultEntry[] = [
    ...filtered,
    {
      discordId,
      encryptedToken,
      addedAt: new Date().toISOString(),
    },
  ].slice(0, 25);

  return writeRawWorkspaceFile(
    normalized,
    {
      ...existing,
      ownerKey: normalized,
      encryptedAccounts: nextAccounts,
      lastSavedAt: new Date().toISOString(),
    },
    dataDir
  );
}

export function removeOwnerAccountToken(
  ownerKey: string | null | undefined,
  discordId: string,
  dataDir = DEFAULT_DATA_DIR
): boolean {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return false;
  const existing = readRawWorkspaceFile(normalized, dataDir);
  const prevAccounts = Array.isArray(existing.encryptedAccounts) ? existing.encryptedAccounts : [];
  const nextAccounts = prevAccounts.filter((item) => item.discordId !== discordId);
  return writeRawWorkspaceFile(
    normalized,
    {
      ...existing,
      ownerKey: normalized,
      encryptedAccounts: nextAccounts,
      lastSavedAt: new Date().toISOString(),
    },
    dataDir
  );
}

export function loadOwnerAccountTokens(
  ownerKey: string | null | undefined,
  dataDir = DEFAULT_DATA_DIR
): DecryptedVaultAccountRecord[] {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return [];
  const existing = readRawWorkspaceFile(normalized, dataDir);
  const entries = Array.isArray(existing.encryptedAccounts) ? existing.encryptedAccounts : [];
  const result: DecryptedVaultAccountRecord[] = [];
  for (const entry of entries) {
    if (!entry || typeof entry.discordId !== 'string' || typeof entry.encryptedToken !== 'string') {
      continue;
    }
    const token = decryptVaultSecret(
      entry.encryptedToken,
      `acc:${normalized}:${entry.discordId}`,
      dataDir
    );
    if (token) {
      result.push({
        discordId: entry.discordId,
        token,
        addedAt: entry.addedAt || new Date().toISOString(),
      });
    }
  }
  return result;
}

export function saveOwnerBotToken(
  ownerKey: string | null | undefined,
  rawBotToken: string | null,
  dataDir = DEFAULT_DATA_DIR
): boolean {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return false;
  const existing = readRawWorkspaceFile(normalized, dataDir);
  const encryptedBotToken = rawBotToken
    ? encryptVaultSecret(rawBotToken, `bot:${normalized}`, dataDir)
    : null;
  return writeRawWorkspaceFile(
    normalized,
    {
      ...existing,
      ownerKey: normalized,
      encryptedBotToken,
      lastSavedAt: new Date().toISOString(),
    },
    dataDir
  );
}

export function loadOwnerBotToken(
  ownerKey: string | null | undefined,
  dataDir = DEFAULT_DATA_DIR
): string | null {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return null;
  const existing = readRawWorkspaceFile(normalized, dataDir);
  if (!existing.encryptedBotToken) return null;
  return decryptVaultSecret(existing.encryptedBotToken, `bot:${normalized}`, dataDir);
}

export function clearOwnerVaultTokens(
  ownerKey: string | null | undefined,
  dataDir = DEFAULT_DATA_DIR
): boolean {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) return false;
  const existing = readRawWorkspaceFile(normalized, dataDir);
  return writeRawWorkspaceFile(
    normalized,
    {
      ...existing,
      ownerKey: normalized,
      encryptedAccounts: [],
      encryptedBotToken: null,
      lastSavedAt: new Date().toISOString(),
    },
    dataDir
  );
}

export function listSavedOwnerWorkspaces(
  dataDir = DEFAULT_DATA_DIR
): Array<{ ownerKey: string; savedAccountsCount: number; hasBotToken: boolean; lastSavedAt: string | null }> {
  const workspacesDir = path.join(dataDir, 'workspaces');
  try {
    if (!fs.existsSync(workspacesDir)) return [];
    const files = fs.readdirSync(workspacesDir);
    const result: Array<{
      ownerKey: string;
      savedAccountsCount: number;
      hasBotToken: boolean;
      lastSavedAt: string | null;
    }> = [];
    for (const file of files) {
      if (!file.endsWith('.json')) continue;
      try {
        const raw = fs.readFileSync(path.join(workspacesDir, file), 'utf8');
        const parsed = JSON.parse(raw) as PersistedPreferences;
        const normalized = normalizeOwnerKey(parsed.ownerKey);
        if (!normalized) continue;
        const accCount = Array.isArray(parsed.encryptedAccounts) ? parsed.encryptedAccounts.length : 0;
        const hasBot = Boolean(parsed.encryptedBotToken);
        if (accCount > 0 || hasBot) {
          result.push({
            ownerKey: normalized,
            savedAccountsCount: accCount,
            hasBotToken: hasBot,
            lastSavedAt: parsed.lastSavedAt ?? null,
          });
        }
      } catch {
        // Ignore malformed workspace file
      }
    }
    return result;
  } catch {
    return [];
  }
}

export function getOwnerVaultMeta(
  ownerKey: string | null | undefined,
  dataDir = DEFAULT_DATA_DIR
): { savedAccountsCount: number; savedBotToken: boolean; lastSavedAt: string | null } {
  const normalized = normalizeOwnerKey(ownerKey);
  if (!normalized) {
    return { savedAccountsCount: 0, savedBotToken: false, lastSavedAt: null };
  }
  const existing = readRawWorkspaceFile(normalized, dataDir);
  return {
    savedAccountsCount: Array.isArray(existing.encryptedAccounts)
      ? existing.encryptedAccounts.length
      : 0,
    savedBotToken: Boolean(existing.encryptedBotToken),
    lastSavedAt: existing.lastSavedAt ?? null,
  };
}

export function loadEncryptedOAuthSessions<T>(dataDir = DEFAULT_DATA_DIR): Record<string, T> {
  const filePath = path.join(dataDir, 'oauth-sessions.enc.json');
  try {
    if (!fs.existsSync(filePath)) return {};
    const envelope = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { payload?: string };
    if (!envelope?.payload) return {};
    const json = decryptVaultSecret(envelope.payload, 'oauth-sessions-v1', dataDir);
    if (!json) return {};
    const parsed = JSON.parse(json) as Record<string, T>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveEncryptedOAuthSessions<T>(
  entries: Record<string, T>,
  dataDir = DEFAULT_DATA_DIR
): boolean {
  const filePath = path.join(dataDir, 'oauth-sessions.enc.json');
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const payload = encryptVaultSecret(JSON.stringify(entries), 'oauth-sessions-v1', dataDir);
    fs.writeFileSync(filePath, JSON.stringify({ payload }, null, 2), { encoding: 'utf8', mode: 0o600 });
    return true;
  } catch {
    return false;
  }
}

export function saveLastPublicOrigin(origin: string, dataDir = DEFAULT_DATA_DIR): void {
  if (!origin || !/^https?:\/\//i.test(origin)) return;
  try {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    const filePath = path.join(dataDir, 'public-origin.json');
    fs.writeFileSync(
      filePath,
      JSON.stringify({ origin: origin.replace(/\/+$/, ''), updatedAt: new Date().toISOString() }),
      { encoding: 'utf8', mode: 0o600 }
    );
  } catch {
    // Ignore filesystem errors gracefully
  }
}

export function loadLastPublicOrigin(dataDir = DEFAULT_DATA_DIR): string | null {
  try {
    const filePath = path.join(dataDir, 'public-origin.json');
    if (!fs.existsSync(filePath)) return null;
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as { origin?: unknown };
    if (typeof parsed?.origin === 'string' && /^https?:\/\//i.test(parsed.origin)) {
      return parsed.origin.replace(/\/+$/, '');
    }
    return null;
  } catch {
    return null;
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
