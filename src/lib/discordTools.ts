import { validateSnowflake, decodeDiscordSnowflakeTimestamp } from './questEngine';

export type DiscordPermissionCategory = 'general' | 'text' | 'voice' | 'moderation';

export interface DiscordPermissionItem {
  key: string;
  bit: bigint;
  labelAr: string;
  labelEn: string;
  category: DiscordPermissionCategory;
}

export const DISCORD_PERMISSIONS_CATALOG: DiscordPermissionItem[] = [
  { key: 'ADMINISTRATOR', bit: 1n << 3n, labelAr: 'مدير كامل (Administrator)', labelEn: 'Administrator', category: 'general' },
  { key: 'VIEW_AUDIT_LOG', bit: 1n << 7n, labelAr: 'عرض سجل التدقيق', labelEn: 'View Audit Log', category: 'general' },
  { key: 'MANAGE_GUILD', bit: 1n << 5n, labelAr: 'إدارة السيرفر', labelEn: 'Manage Server', category: 'general' },
  { key: 'MANAGE_ROLES', bit: 1n << 28n, labelAr: 'إدارة الرتب', labelEn: 'Manage Roles', category: 'general' },
  { key: 'MANAGE_CHANNELS', bit: 1n << 4n, labelAr: 'إدارة القنوات', labelEn: 'Manage Channels', category: 'general' },
  { key: 'MANAGE_GUILD_EXPRESSIONS', bit: 1n << 30n, labelAr: 'إدارة الإيموجي والملصقات', labelEn: 'Manage Expressions', category: 'general' },
  { key: 'MANAGE_WEBHOOKS', bit: 1n << 29n, labelAr: 'إدارة الويبهوك', labelEn: 'Manage Webhooks', category: 'general' },
  { key: 'VIEW_CHANNEL', bit: 1n << 10n, labelAr: 'رؤية القنوات', labelEn: 'View Channels', category: 'text' },
  { key: 'SEND_MESSAGES', bit: 1n << 11n, labelAr: 'إرسال الرسائل', labelEn: 'Send Messages', category: 'text' },
  { key: 'SEND_MESSAGES_IN_THREADS', bit: 1n << 38n, labelAr: 'الكتابة في الثريدات', labelEn: 'Send in Threads', category: 'text' },
  { key: 'MANAGE_MESSAGES', bit: 1n << 13n, labelAr: 'حذف وتثبيت الرسائل', labelEn: 'Manage Messages', category: 'text' },
  { key: 'EMBED_LINKS', bit: 1n << 14n, labelAr: 'إرسال الإيمبد والروابط', labelEn: 'Embed Links', category: 'text' },
  { key: 'ATTACH_FILES', bit: 1n << 15n, labelAr: 'إرفاق الملفات', labelEn: 'Attach Files', category: 'text' },
  { key: 'READ_MESSAGE_HISTORY', bit: 1n << 16n, labelAr: 'قراءة سجل الرسائل', labelEn: 'Read History', category: 'text' },
  { key: 'MENTION_EVERYONE', bit: 1n << 17n, labelAr: 'منشن @everyone', labelEn: 'Mention Everyone', category: 'text' },
  { key: 'ADD_REACTIONS', bit: 1n << 6n, labelAr: 'إضافة الريأكشنات', labelEn: 'Add Reactions', category: 'text' },
  { key: 'USE_EXTERNAL_EMOJIS', bit: 1n << 18n, labelAr: 'إيموجيات خارجية', labelEn: 'External Emojis', category: 'text' },
  { key: 'CONNECT', bit: 1n << 20n, labelAr: 'دخول الرومات الصوتية', labelEn: 'Connect Voice', category: 'voice' },
  { key: 'SPEAK', bit: 1n << 21n, labelAr: 'التحدث بالصوت', labelEn: 'Speak', category: 'voice' },
  { key: 'STREAM', bit: 1n << 9n, labelAr: 'البث ومشاركة الشاشة', labelEn: 'Video / Go Live', category: 'voice' },
  { key: 'MUTE_MEMBERS', bit: 1n << 22n, labelAr: 'كتم الأعضاء صوتياً', labelEn: 'Mute Members', category: 'voice' },
  { key: 'MOVE_MEMBERS', bit: 1n << 24n, labelAr: 'سحب ونقل الأعضاء', labelEn: 'Move Members', category: 'voice' },
  { key: 'KICK_MEMBERS', bit: 1n << 1n, labelAr: 'طرد الأعضاء', labelEn: 'Kick Members', category: 'moderation' },
  { key: 'BAN_MEMBERS', bit: 1n << 2n, labelAr: 'حظر الأعضاء', labelEn: 'Ban Members', category: 'moderation' },
  { key: 'MODERATE_MEMBERS', bit: 1n << 40n, labelAr: 'إعطاء تايم أوت', labelEn: 'Timeout Members', category: 'moderation' },
];

export function computeDiscordPermissionsBitfield(selectedKeys: string[]): string {
  const keySet = new Set(selectedKeys);
  let total = 0n;
  for (const perm of DISCORD_PERMISSIONS_CATALOG) {
    if (keySet.has(perm.key)) {
      total |= perm.bit;
    }
  }
  return total.toString();
}

export function decodeDiscordPermissionsBitfield(bitfieldInput: string): string[] {
  const cleaned = bitfieldInput.trim();
  if (!/^\d{1,20}$/.test(cleaned)) return [];
  try {
    const value = BigInt(cleaned);
    return DISCORD_PERMISSIONS_CATALOG.filter((perm) => (value & perm.bit) === perm.bit).map(
      (perm) => perm.key
    );
  } catch {
    return [];
  }
}

export function buildBotInviteUrl(options: {
  clientId: string;
  permissionsBitfield?: string;
  guildId?: string;
  includeSlashCommands?: boolean;
}): string | null {
  const clientId = options.clientId.trim();
  if (!validateSnowflake(clientId)) return null;
  const perms = /^\d{1,20}$/.test((options.permissionsBitfield ?? '').trim())
    ? options.permissionsBitfield!.trim()
    : '0';
  const scopes = options.includeSlashCommands !== false ? 'bot applications.commands' : 'bot';
  const params = new URLSearchParams({
    client_id: clientId,
    permissions: perms,
    scope: scopes,
  });
  if (options.guildId && validateSnowflake(options.guildId)) {
    params.set('guild_id', options.guildId.trim());
    params.set('disable_guild_select', 'false');
  }
  return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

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

export interface AnsiColorOption {
  code: number;
  labelAr: string;
  previewCss: string;
}

export const ANSI_FG_COLORS: AnsiColorOption[] = [
  { code: 37, labelAr: 'أبيض', previewCss: '#ffffff' },
  { code: 30, labelAr: 'رمادي داكن', previewCss: '#71717a' },
  { code: 31, labelAr: 'أحمر', previewCss: '#f87171' },
  { code: 32, labelAr: 'أخضر', previewCss: '#34d399' },
  { code: 33, labelAr: 'ذهبي', previewCss: '#fbbf24' },
  { code: 34, labelAr: 'أزرق', previewCss: '#60a5fa' },
  { code: 35, labelAr: 'وردي', previewCss: '#f472b6' },
  { code: 36, labelAr: 'سماوي', previewCss: '#22d3ee' },
];

export const ANSI_BG_COLORS: AnsiColorOption[] = [
  { code: 0, labelAr: 'بدون خلفية', previewCss: 'transparent' },
  { code: 40, labelAr: 'كحلي داكن', previewCss: '#0f172a' },
  { code: 41, labelAr: 'برتقالي داكن', previewCss: '#7c2d12' },
  { code: 42, labelAr: 'رمادي مزرق', previewCss: '#334155' },
  { code: 45, labelAr: 'بنفسجي ملكي', previewCss: '#4c1d95' },
  { code: 47, labelAr: 'فاتح', previewCss: '#e4e4e7' },
];

export function buildAnsiCodeBlock(options: {
  text: string;
  fg?: number;
  bg?: number;
  bold?: boolean;
  underline?: boolean;
}): string {
  const cleanText = options.text.replace(/```/g, 'ʼʼʼ');
  const codes: number[] = [];
  if (options.bold) codes.push(1);
  if (options.underline) codes.push(4);
  if (options.fg && options.fg >= 30 && options.fg <= 37) codes.push(options.fg);
  if (options.bg && options.bg >= 40 && options.bg <= 47) codes.push(options.bg);
  const esc = '\u001b';
  const styled =
    codes.length > 0 ? `${esc}[${codes.join(';')}m${cleanText}${esc}[0m` : cleanText;
  return `\`\`\`ansi\n${styled}\n\`\`\``;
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

export function hexToDiscordColorInt(hex: string): number | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(cleaned)) return null;
  return parseInt(cleaned, 16);
}

export function discordColorIntToHex(colorInt: number): string {
  if (!Number.isFinite(colorInt) || colorInt < 0 || colorInt > 0xffffff) {
    return '#000000';
  }
  return `#${Math.floor(colorInt).toString(16).padStart(6, '0').toUpperCase()}`;
}

export function hexToRgbString(hex: string): string | null {
  const intVal = hexToDiscordColorInt(hex);
  if (intVal === null) return null;
  const r = (intVal >> 16) & 0xff;
  const g = (intVal >> 8) & 0xff;
  const b = intVal & 0xff;
  return `rgb(${r}, ${g}, ${b})`;
}

export type DiscordSyntaxKind =
  | 'user'
  | 'role'
  | 'channel'
  | 'slash'
  | 'emoji'
  | 'animated_emoji'
  | 'spoiler'
  | 'subtext'
  | 'blockquote';

export function buildDiscordSyntax(options: {
  kind: DiscordSyntaxKind;
  primary: string;
  secondary?: string;
}): string {
  const primary = options.primary.trim();
  const secondary = (options.secondary ?? '').trim();
  switch (options.kind) {
    case 'user':
      return `<@${primary || 'USER_ID'}>`;
    case 'role':
      return `<@&${primary || 'ROLE_ID'}>`;
    case 'channel':
      return `<#${primary || 'CHANNEL_ID'}>`;
    case 'slash':
      return `</${(secondary || 'command').replace(/[^a-zA-Z0-9_-]/g, '')}:${primary || 'COMMAND_ID'}>`;
    case 'emoji':
      return `<:${(secondary || 'emoji').replace(/[^a-zA-Z0-9_]/g, '')}:${primary || 'EMOJI_ID'}>`;
    case 'animated_emoji':
      return `<a:${(secondary || 'emoji').replace(/[^a-zA-Z0-9_]/g, '')}:${primary || 'EMOJI_ID'}>`;
    case 'spoiler':
      return `||${primary || 'نص مخفي'}||`;
    case 'subtext':
      return `-# ${primary || 'ملاحظة صغيرة أسفل الرسالة'}`;
    case 'blockquote':
      return primary
        ? primary
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n')
        : '> اقتباس مميز';
  }
}

export interface ServerBoostEvaluation {
  boosts: number;
  tier: 0 | 1 | 2 | 3;
  tierLabelAr: string;
  emojiSlots: number;
  stickerSlots: number;
  soundboardSlots: number;
  uploadLimitMb: number;
  audioBitrateKbps: number;
  bannerUnlocked: boolean;
  vanityUnlocked: boolean;
  nextTier: 1 | 2 | 3 | null;
  boostsNeededForNext: number;
}

export function evaluateServerBoostTier(rawBoosts: number): ServerBoostEvaluation {
  const boosts = Math.max(0, Math.floor(Number.isFinite(rawBoosts) ? rawBoosts : 0));
  if (boosts >= 14) {
    return {
      boosts,
      tier: 3,
      tierLabelAr: 'المستوى 3 (أقصى مزايا)',
      emojiSlots: 250,
      stickerSlots: 60,
      soundboardSlots: 48,
      uploadLimitMb: 100,
      audioBitrateKbps: 384,
      bannerUnlocked: true,
      vanityUnlocked: true,
      nextTier: null,
      boostsNeededForNext: 0,
    };
  }
  if (boosts >= 7) {
    return {
      boosts,
      tier: 2,
      tierLabelAr: 'المستوى 2',
      emojiSlots: 150,
      stickerSlots: 30,
      soundboardSlots: 36,
      uploadLimitMb: 50,
      audioBitrateKbps: 256,
      bannerUnlocked: true,
      vanityUnlocked: false,
      nextTier: 3,
      boostsNeededForNext: 14 - boosts,
    };
  }
  if (boosts >= 2) {
    return {
      boosts,
      tier: 1,
      tierLabelAr: 'المستوى 1',
      emojiSlots: 100,
      stickerSlots: 15,
      soundboardSlots: 24,
      uploadLimitMb: 10,
      audioBitrateKbps: 128,
      bannerUnlocked: false,
      vanityUnlocked: false,
      nextTier: 2,
      boostsNeededForNext: 7 - boosts,
    };
  }
  return {
    boosts,
    tier: 0,
    tierLabelAr: 'الأساسي (بدون مستوى)',
    emojiSlots: 50,
    stickerSlots: 5,
    soundboardSlots: 8,
    uploadLimitMb: 10,
    audioBitrateKbps: 96,
    bannerUnlocked: false,
    vanityUnlocked: false,
    nextTier: 1,
    boostsNeededForNext: 2 - boosts,
  };
}

export interface DiscordSlowmodePreset {
  seconds: number;
  labelAr: string;
  recommendedFor: string;
}

export const DISCORD_SLOWMODE_PRESETS: DiscordSlowmodePreset[] = [
  { seconds: 0, labelAr: 'إيقاف التباطؤ', recommendedFor: 'غرف الدردشة السريعة والخاصة' },
  { seconds: 5, labelAr: '5 ثوانٍ', recommendedFor: 'الشات العام متوسط النشاط' },
  { seconds: 10, labelAr: '10 ثوانٍ', recommendedFor: 'قنوات المساعدة والدعم' },
  { seconds: 30, labelAr: '30 ثانية', recommendedFor: 'تخفيف السبام في السيرفرات الكبيرة' },
  { seconds: 60, labelAr: 'دقيقة واحدة', recommendedFor: 'قنوات البيع والشراء والعروض' },
  { seconds: 300, labelAr: '5 دقائق', recommendedFor: 'قنوات البحث عن فريق أو نشر الروابط' },
  { seconds: 900, labelAr: '15 دقيقة', recommendedFor: 'قنوات الاقتراحات والأفكار' },
  { seconds: 3600, labelAr: 'ساعة واحدة', recommendedFor: 'قنوات الترويج والإعلانات المحدودة' },
  { seconds: 21600, labelAr: '6 ساعات (الحد الأقصى)', recommendedFor: 'قنوات مشاركة الحسابات أو البورتفوليو' },
];

export interface DiscordServerTemplate {
  id: string;
  titleAr: string;
  categoryAr: string;
  content: string;
}

export const DISCORD_SERVER_TEMPLATES: DiscordServerTemplate[] = [
  {
    id: 'rules',
    titleAr: 'قوانين السيرفر الرسمية',
    categoryAr: 'الإدارة والتنظيم',
    content: `# قوانين السيرفر\n> التزامك بهذه القوانين يحفظ للجميع تجربة ممتعة وآمنة.\n\n**1. الاحترام المتبادل:** يُمنع السب أو التنمر أو الاستفزاز بأي شكل.\n**2. منع الإعلانات:** يُحظر إرسال روابط سيرفرات أو حسابات خارجية في العام أو الخاص.\n**3. المحتوى المناسب:** يُمنع نشر أي محتوى مخالف لسياسات ديسكورد.\n**4. الالتزام بالقنوات:** استخدم كل قناة في غرضها المخصص.\n\n-# تخضع جميع الحسابات لإشراف الإدارة العليا — مخالفة القوانين تعرضك للتنبيه أو الحظر.`,
  },
  {
    id: 'verify',
    titleAr: 'رسالة بوابة التفعيل (Verification)',
    categoryAr: 'الأمان والاستقبال',
    content: `## مرحباً بك في السيرفر\nلفتح باقي القنوات والوصول إلى الدردشة والرومات الصوتية، اضغط على زر التفعيل بالأسفل.\n\n- تأكد من تفعيل استقبال الرسائل الخاصة إذا لزم الأمر.\n- في حال واجهت مشكلة تواصل مع الإدارة.\n-# بمجرد تفعيل حسابك فأنت توافق تلقائياً على قوانين المجتمع.`,
  },
  {
    id: 'tickets',
    titleAr: 'لوحة فتح التذاكر والدعم الفني',
    categoryAr: 'الدعم والطلبات',
    content: `## مركز الدعم والتذاكر\nهل لديك استفسار، شكوى، أو طلب شراكة؟\n\n**خطوات فتح التذكرة:**\n1. اختر القسم المناسب لموضوعك من القائمة.\n2. اكتب التفاصيل بوضوح فور فتح التذكرة.\n3. تحلَّ بالصبر وسيتم الرد عليك من فريق الدعم.\n\n-# يُمنع منشن الإدارة بشكل متكرر داخل التذاكر.`,
  },
  {
    id: 'giveaway',
    titleAr: 'إعلان سحب وجائزة احترافي',
    categoryAr: 'الفعاليات',
    content: `# فعالية وسحب جديد\nالجائزة: **Discord Nitro**\nالشروط:\n- التواجد في الروم الصوتي أو تفاعل مع الرسالة\n- تطبيق القوانين\n\nينتهي السحب: ||ضع التوقيت الديناميكي هنا <t:UNIX:R>||\n-# بالتوفيق لجميع المشاركين!`,
  },
  {
    id: 'staff-app',
    titleAr: 'إعلان فتح التقديم للإدارة',
    categoryAr: 'التوظيف والإشراف',
    content: `## فتح باب التقديم لفريق الإشراف\nنبحث عن أعضاء نشيطين وملتزمين للانضمام لطاقم الإدارة.\n\n**المتطلبات الأساسية:**\n- عمر الحساب أكثر من 3 أشهر في ديسكورد\n- تفاعل يومي ومعرفة تامة بالقوانين\n- أسلوب راقٍ في التعامل مع الأعضاء\n\n-# قدّم طلبك في قناة التقديم المخصصة فقط.`,
  },
];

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
