import { decodeDiscordSnowflakeTimestamp, validateSnowflake } from './questEngine';

export interface SnowflakeInspectionDetails {
  id: string;
  createdAtIso: string;
  ageDays: number;
  timestampMs: number;
  workerId: number;
  processId: number;
  increment: number;
}

export function inspectDiscordSnowflake(snowflakeId: string): SnowflakeInspectionDetails | null {
  const base = decodeDiscordSnowflakeTimestamp(snowflakeId);
  if (!base) return null;
  try {
    const id = BigInt(snowflakeId.trim());
    const DISCORD_EPOCH = 1420070400000n;
    const timestampMs = Number((id >> 22n) + DISCORD_EPOCH);
    const workerId = Number((id >> 17n) & 0x1fn);
    const processId = Number((id >> 12n) & 0x1fn);
    const increment = Number(id & 0xfffn);
    return {
      id: snowflakeId.trim(),
      createdAtIso: base.createdAtIso,
      ageDays: base.ageDays,
      timestampMs,
      workerId,
      processId,
      increment,
    };
  } catch {
    return null;
  }
}

export function splitDiscordMessage(text: string, maxLength: number = 2000): string[] {
  const limit = Math.max(100, Math.min(4000, Math.floor(maxLength)));
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= limit) return [normalized];

  const chunks: string[] = [];
  let remaining = normalized;

  while (remaining.length > limit) {
    const slice = remaining.slice(0, limit);
    let breakAt = slice.lastIndexOf('\n\n');
    if (breakAt < limit * 0.4) {
      breakAt = slice.lastIndexOf('\n');
    }
    if (breakAt < limit * 0.4) {
      breakAt = slice.lastIndexOf(' ');
    }
    if (breakAt <= 0) {
      breakAt = limit;
    }
    chunks.push(remaining.slice(0, breakAt).trimEnd());
    remaining = remaining.slice(breakAt).trimStart();
  }

  if (remaining.length > 0) {
    chunks.push(remaining);
  }
  return chunks.filter(Boolean);
}

export function formatDmTranscriptText(
  dmName: string,
  messages: Array<{ id: string; content: string; timestamp: string }>
): string {
  const header = [
    `Damnit DM Transcript — ${dmName}`,
    `Exported At: ${new Date().toISOString()}`,
    `Messages Count: ${messages.length}`,
    '========================================',
    '',
  ];
  const sorted = [...messages].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  const lines = sorted.map((msg) => {
    const ts = msg.timestamp || '';
    const body = (msg.content || '[محتوى غير نصي أو مرفق]').replace(/\r\n/g, '\n');
    return `[${ts}] (#${msg.id})\n${body}\n`;
  });
  return [...header, ...lines].join('\n');
}

export interface ParsedDiscordMessageLink {
  isDm: boolean;
  guildId: string | null;
  channelId: string;
  messageId: string;
  webUrl: string;
  deepLink: string;
  createdAtIso: string | null;
}

export function parseDiscordMessageLink(rawInput: string): ParsedDiscordMessageLink | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const host = url.hostname.toLowerCase();
    const allowedHosts = new Set([
      'discord.com',
      'ptb.discord.com',
      'canary.discord.com',
      'discordapp.com',
      'ptb.discordapp.com',
      'canary.discordapp.com',
    ]);
    if (!allowedHosts.has(host)) return null;

    const parts = url.pathname.split('/').filter(Boolean);
    if (parts[0] !== 'channels' || parts.length !== 4) return null;
    const [, rawGuild, channelId, messageId] = parts;
    const isDm = rawGuild === '@me';
    if (!isDm && !validateSnowflake(rawGuild)) return null;
    if (!validateSnowflake(channelId) || !validateSnowflake(messageId)) return null;

    const sf = inspectDiscordSnowflake(messageId);
    const guildSeg = isDm ? '@me' : rawGuild;
    return {
      isDm,
      guildId: isDm ? null : rawGuild,
      channelId,
      messageId,
      webUrl: `https://discord.com/channels/${guildSeg}/${channelId}/${messageId}`,
      deepLink: `discord://discord.com/channels/${guildSeg}/${channelId}/${messageId}`,
      createdAtIso: sf?.createdAtIso ?? null,
    };
  } catch {
    return null;
  }
}

export interface AccountSecurityCheckItem {
  id: string;
  labelAr: string;
  passed: boolean;
  hintAr: string;
}

export interface AccountSecurityScoreResult {
  score: number;
  gradeLabelAr: string;
  checks: AccountSecurityCheckItem[];
}

export function computeAccountSecurityScore(input: {
  mfaEnabled: boolean;
  verifiedEmail: boolean;
  hasPhone: boolean;
  accountAgeDays: number | null;
  oauthAppsCount: number;
  activeSessionsCount: number;
}): AccountSecurityScoreResult {
  const checks: AccountSecurityCheckItem[] = [
    {
      id: 'mfa',
      labelAr: 'التحقق بخطوتين (2FA)',
      passed: input.mfaEnabled,
      hintAr: input.mfaEnabled
        ? 'الحساب محمي برمز مصادقة ثنائي ضد الاختراق.'
        : 'فعّل 2FA من إعدادات ديسكورد فوراً لحماية حسابك.',
    },
    {
      id: 'email',
      labelAr: 'البريد الإلكتروني موثق',
      passed: input.verifiedEmail,
      hintAr: input.verifiedEmail
        ? 'البريد الإلكتروني مؤكد لاسترجاع الحساب عند الحاجة.'
        : 'وثّق بريدك الإلكتروني في ديسكورد.',
    },
    {
      id: 'phone',
      labelAr: 'رقم الهاتف مربوط',
      passed: input.hasPhone,
      hintAr: input.hasPhone
        ? 'رقم الهاتف مربوط ويعزز ثقة ديسكورد بالحساب.'
        : 'ربط رقم الهاتف يحمي من قيود التحقق المفاجئة.',
    },
    {
      id: 'oauth',
      labelAr: 'التطبيقات المصرح لها (OAuth2)',
      passed: input.oauthAppsCount <= 12,
      hintAr:
        input.oauthAppsCount <= 12
          ? `عدد معقول (${input.oauthAppsCount} تطبيق مصرح له).`
          : `يوجد ${input.oauthAppsCount} تطبيق متصل — راجع وألغِ ما لا تستخدمه.`,
    },
    {
      id: 'sessions',
      labelAr: 'الأجهزة والجلسات النشطة',
      passed: input.activeSessionsCount <= 6,
      hintAr:
        input.activeSessionsCount <= 6
          ? `عدد طبيعي (${input.activeSessionsCount} جهاز نشط).`
          : `يوجد ${input.activeSessionsCount} جلسات نشطة — أغلِق الأجهزة غير المعروفة.`,
    },
    {
      id: 'age',
      labelAr: 'أقدمية الحساب',
      passed: (input.accountAgeDays ?? 0) >= 90,
      hintAr:
        (input.accountAgeDays ?? 0) >= 90
          ? `حساب قديم ومستقر (${input.accountAgeDays ?? 0} يوم).`
          : 'حساب حديث النسبيّة — حافظ على نشاط طبيعي ومستقر.',
    },
  ];

  const weights = [30, 20, 15, 15, 10, 10];
  let score = 0;
  checks.forEach((c, idx) => {
    if (c.passed) score += weights[idx];
  });

  const gradeLabelAr =
    score >= 85
      ? 'حماية ممتازة'
      : score >= 65
        ? 'حماية جيدة — قابلة للتحسين'
        : 'يحتاج تعزيز أمان عاجل';

  return { score, gradeLabelAr, checks };
}
