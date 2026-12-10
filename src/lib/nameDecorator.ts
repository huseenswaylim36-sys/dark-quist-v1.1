import type { ActivityItem, DiscordOnlineStatus } from './types';
import { createDefaultActivityItem } from './questEngine';

export interface DecoratedNameVariant {
  id: string;
  labelAr: string;
  value: string;
}

const BOLD_UPPER_START = 0x1d400; // Mathematical Bold A
const BOLD_LOWER_START = 0x1d41a;
const BOLD_DIGIT_START = 0x1d7ce;

const SCRIPT_MAP: Record<string, string> = {
  A: '𝒜', B: 'ℬ', C: '𝒞', D: '𝒟', E: 'ℰ', F: 'ℱ', G: '𝒢', H: 'ℋ', I: 'ℐ',
  J: '𝒥', K: '𝒦', L: 'ℒ', M: 'ℳ', N: '𝒩', O: '𝒪', P: '𝒫', Q: '𝒬', R: 'ℛ',
  S: '𝒮', T: '𝒯', U: '𝒰', V: '𝒱', W: '𝒲', X: '𝒳', Y: '𝒴', Z: '𝒵',
  a: '𝒶', b: '𝒷', c: '𝒸', d: '𝒹', e: 'ℯ', f: '𝒻', g: 'ℊ', h: '𝒽', i: '𝒾',
  j: '𝒿', k: '𝓀', l: '𝓁', m: '𝓂', n: '𝓃', o: 'ℴ', p: '𝓅', q: '𝓆', r: '𝓇',
  s: '𝓈', t: '𝓉', u: '𝓊', v: '𝓋', w: '𝓌', x: '𝓍', y: '𝓎', z: '𝓏',
};

const SMALL_CAPS_MAP: Record<string, string> = {
  a: 'ᴀ', b: 'ʙ', c: 'ᴄ', d: 'ᴅ', e: 'ᴇ', f: 'ғ', g: 'ɢ', h: 'ʜ', i: 'ɪ',
  j: 'ᴊ', k: 'ᴋ', l: 'ʟ', m: 'ᴍ', n: 'ɴ', o: 'ᴏ', p: 'ᴘ', q: 'ǫ', r: 'ʀ',
  s: 's', t: 'ᴛ', u: 'ᴜ', v: 'ᴠ', w: 'ᴡ', x: 'x', y: 'ʏ', z: 'ᴢ',
};

const FRAKTUR_MAP: Record<string, string> = {
  A: '𝔄', B: '𝔅', C: 'ℭ', D: '𝔇', E: '𝔈', F: '𝔉', G: '𝔊', H: 'ℌ', I: 'ℑ',
  J: '𝔍', K: '𝔎', L: '𝔏', M: '𝔐', N: '𝔑', O: '𝔒', P: '𝔓', Q: '𝔔', R: 'ℜ',
  S: '𝔖', T: '𝔗', U: '𝔘', V: '𝔙', W: '𝔚', X: '𝔛', Y: '𝔜', Z: 'ℨ',
  a: '𝔞', b: '𝔟', c: '𝔠', d: '𝔡', e: '𝔢', f: '𝔣', g: '𝔤', h: '𝔥', i: '𝔦',
  j: '𝔧', k: '𝔨', l: '𝔩', m: '𝔪', n: '𝔫', o: '𝔬', p: '𝔭', q: '𝔮', r: '𝔯',
  s: '𝔰', t: '𝔱', u: '𝔲', v: '𝔳', w: '𝔴', x: '𝔵', y: '𝔶', z: '𝔷',
};

function toMathBold(text: string): string {
  return Array.from(text)
    .map((ch) => {
      const code = ch.charCodeAt(0);
      if (code >= 65 && code <= 90) return String.fromCodePoint(BOLD_UPPER_START + (code - 65));
      if (code >= 97 && code <= 122) return String.fromCodePoint(BOLD_LOWER_START + (code - 97));
      if (code >= 48 && code <= 57) return String.fromCodePoint(BOLD_DIGIT_START + (code - 48));
      return ch;
    })
    .join('');
}

function mapChars(text: string, table: Record<string, string>): string {
  return Array.from(text)
    .map((ch) => table[ch] ?? ch)
    .join('');
}

function addArabicKashida(text: string): string {
  return text.replace(/([ب ت ث ج ح خ س ش ص ض ط ظ ع غ ف ق ك ل م ن ه ي])(?=[أ-ي])/g, '$1ـ');
}

export function generateDecoratedNames(rawName: string): DecoratedNameVariant[] {
  const clean = (rawName.trim() || 'نُجُز').slice(0, 26);
  const bold = toMathBold(clean);
  const script = mapChars(clean, SCRIPT_MAP);
  const smallCaps = mapChars(clean.toLowerCase(), SMALL_CAPS_MAP);
  const fraktur = mapChars(clean, FRAKTUR_MAP);
  const kashida = addArabicKashida(clean);

  return [
    { id: 'crown-frame', labelAr: 'إطار ملكي فخم', value: `꧁👑 ${bold} 👑꧂`.slice(0, 32) },
    { id: 'jp-brackets', labelAr: 'أقواس يابانية أنيقة', value: `『 ${smallCaps} 』`.slice(0, 32) },
    { id: 'star-wings', labelAr: 'أجنحة النجوم', value: `★彡 ${bold} 彡★`.slice(0, 32) },
    { id: 'script-royal', labelAr: 'خط مزخرف ناعم', value: `༺ ${script} ༻`.slice(0, 32) },
    { id: 'arabic-kashida', labelAr: 'مدّ عربي كلاسيكي', value: `✦ ${kashida} ✦`.slice(0, 32) },
    { id: 'gothic-dark', labelAr: 'طابع غامض فخم', value: `⸸ ${fraktur} ⸸`.slice(0, 32) },
    { id: 'bracket-clean', labelAr: 'تأطير عصري هادئ', value: `【 ${clean} 】`.slice(0, 32) },
    { id: 'moon-night', labelAr: 'نمط ليلي', value: `☾ ${smallCaps} ☽`.slice(0, 32) },
    { id: 'lightning', labelAr: 'طابع قيمنق سريع', value: `⚡ ${bold} ⚡`.slice(0, 32) },
    { id: 'diamond', labelAr: 'ألماسي نظيف', value: `❖ ${clean} ❖`.slice(0, 32) },
  ];
}

export interface ProfilePresetIdea {
  id: string;
  titleAr: string;
  categoryAr: string;
  accentHex: string;
  avatarUrl: string;
  bannerUrl: string;
  nameTemplate: (baseName: string) => string;
  bio: string;
  onlineStatus: DiscordOnlineStatus;
  activities: ActivityItem[];
}

export const PROFILE_PRESET_IDEAS: ProfilePresetIdea[] = [
  {
    id: 'shadow-cyber-ronin',
    titleAr: 'النينجا الليلي + سايبر نيون',
    categoryAr: 'أنمي وقيمنق',
    accentHex: '#5865F2',
    avatarUrl: '/src/assets/images/profile_ronin_avatar_1796937457061.jpg',
    bannerUrl: '/src/assets/images/profile_ronin_banner_1796937457292.jpg',
    nameTemplate: (n) => `『 ${toMathBold(n.trim() || 'Ronin')} 』`.slice(0, 32),
    bio: '⚔️ Shadow Nights | 🎮 Competitive Ranked\nAlways online in Discord.',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'VALORANT',
        details: 'Competitive Match',
        stateText: 'In Party · Top Fragging',
        applicationId: '700136079562375258',
      }),
      createDefaultActivityItem(2, {
        enabled: true,
        name: 'After Hours',
        details: 'The Weeknd',
        stateText: 'After Hours Album',
      }),
    ],
  },
  {
    id: 'cinema-lofi-night',
    titleAr: 'ليالي السينما + موسيقى هادئة',
    categoryAr: 'سينما وفيديو',
    accentHex: '#D97706',
    avatarUrl: '/src/assets/images/profile_cinema_avatar_1796937458250.jpg',
    bannerUrl: '/src/assets/images/profile_cinema_banner_1796937459228.jpg',
    nameTemplate: (n) => `★彡 ${n.trim() || 'Cinema'} 彡★`.slice(0, 32),
    bio: '🎬 Midnight Cinema & Lo-Fi Sessions\nWatching shows & streaming live.',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(1, {
        enabled: true,
        name: 'Live Chill & Chat',
        details: 'Streaming Live 1080p',
        stateText: 'Twitch Broadcast',
        streamUrl: 'https://twitch.tv/discord',
      }),
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Attack on Titan',
        details: 'Final Season',
        stateText: 'Episode 12',
      }),
    ],
  },
  {
    id: 'obsidian-royal-gold',
    titleAr: 'الفخامة الملكية الذهبية',
    categoryAr: 'كلاسيكي فاخر',
    accentHex: '#CA8A04',
    avatarUrl: '/src/assets/images/profile_royal_avatar_1796937458798.jpg',
    bannerUrl: '/src/assets/images/profile_royal_banner_1796937458194.jpg',
    nameTemplate: (n) => `꧁ ${addArabicKashida(n.trim() || 'السلطان')} ꧂`.slice(0, 32),
    bio: '✦ هدوء، فخامة، وأوقات مميزة ✦',
    onlineStatus: 'idle',
    activities: [
      createDefaultActivityItem(2, {
        enabled: true,
        name: 'كيفك أنت',
        details: 'فيروز',
        stateText: 'كلاسيكيات الصباح',
      }),
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Netflix',
        details: 'سهرة المساء',
        stateText: 'مشاهدة ممتعة',
      }),
    ],
  },
  {
    id: 'esports-champion',
    titleAr: 'بطل بطولات ومنافسات',
    categoryAr: 'بطولات Esports',
    accentHex: '#10B981',
    avatarUrl: '/src/assets/images/quest_tactical_arena_1796928690834.jpg',
    bannerUrl: '/src/assets/images/quest_cosmic_odyssey_1796928689648.jpg',
    nameTemplate: (n) => `⚡ ${toMathBold(n.trim() || 'Pro')} ⚡`.slice(0, 32),
    bio: '🏆 Esports Scrims & Ranked Grind\nAvailable for Tournaments',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(5, {
        enabled: true,
        name: 'Champions Cup 2026',
        details: 'Grand Finals',
        stateText: 'Round 3 · 1st Place',
      }),
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'Counter-Strike 2',
        details: 'Faceit Level 10',
        stateText: 'Inferno',
        applicationId: '1124381762939273236',
      }),
    ],
  },
];
