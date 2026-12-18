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

export type ProfilePresetCategoryId = 'all' | 'luxury' | 'gaming' | 'anime' | 'video' | 'music';

export interface ProfilePresetIdea {
  id: string;
  titleAr: string;
  categoryId: 'luxury' | 'gaming' | 'anime' | 'video' | 'music';
  categoryAr: string;
  sourceName: string;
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
    id: 'luxury-dark-supercar',
    titleAr: 'فخامة الليل (Dark Supercar · 4K)',
    categoryId: 'luxury',
    categoryAr: 'فخم 4K · Wallhaven',
    sourceName: 'Wallhaven 4K',
    accentHex: '#0F172A',
    avatarUrl: 'https://th.wallhaven.cc/lg/5y/5yzxo9.jpg',
    bannerUrl: 'https://w.wallhaven.cc/full/5y/wallhaven-5yzxo9.jpg',
    nameTemplate: (n) => `꧁ ${addArabicKashida(n.trim() || 'السلطان')} ꧂`.slice(0, 32),
    bio: '🖤 Midnight Luxury · Silence & Precision\nVIP Aesthetic',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(2, {
        enabled: true,
        name: 'Nightcall',
        details: 'Kavinsky',
        stateText: 'Drive OST · Midnight',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'luxury-ronin-samurai',
    titleAr: 'ساموراي الظلام (Dark Ronin)',
    categoryId: 'luxury',
    categoryAr: 'فخم 4K · Wallhaven',
    sourceName: 'Wallhaven 4K',
    accentHex: '#991B1B',
    avatarUrl: 'https://th.wallhaven.cc/lg/9m/9mjoy1.jpg',
    bannerUrl: 'https://th.wallhaven.cc/lg/ox/ox83gp.jpg',
    nameTemplate: (n) => `『 ${toMathBold(n.trim() || 'Ronin')} 』`.slice(0, 32),
    bio: '⚔️ Honor in Shadow · Bushido\nDark Monochrome Aesthetic',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'Ghost of Tsushima',
        details: 'Lethal+ Duel',
        stateText: 'Act III · Honor',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'luxury-cyberpunk-neon',
    titleAr: 'نيون سايبربانك (Neon City)',
    categoryId: 'luxury',
    categoryAr: 'فخم 4K · Wallhaven',
    sourceName: 'Wallhaven 4K',
    accentHex: '#06B6D4',
    avatarUrl: 'https://th.wallhaven.cc/lg/l8/l8v3ey.jpg',
    bannerUrl: 'https://th.wallhaven.cc/lg/2e/2eglj6.jpg',
    nameTemplate: (n) => `⚡ ${mapChars(n.trim().toLowerCase() || 'neon', SMALL_CAPS_MAP)} ⚡`.slice(0, 32),
    bio: '🌃 Night City 2077 · Neon Skyline\nSynthwave & Late Night Vibes',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'Cyberpunk 2077',
        details: 'Phantom Liberty',
        stateText: 'Dogtown · Solo',
        applicationId: '363445589247131648',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'luxury-dark-knight',
    titleAr: 'الفارس القوطي (Dark Fantasy)',
    categoryId: 'luxury',
    categoryAr: 'فخم 4K · Wallhaven',
    sourceName: 'Wallhaven 4K',
    accentHex: '#B45309',
    avatarUrl: 'https://th.wallhaven.cc/lg/3k/3kzqy3.jpg',
    bannerUrl: 'https://th.wallhaven.cc/lg/p9/p9r25m.jpg',
    nameTemplate: (n) => `⸸ ${toMathBold(n.trim() || 'Tarnished')} ⸸`.slice(0, 32),
    bio: '🕯️ Arise now, ye Tarnished\nGolden Order · Soulsborne',
    onlineStatus: 'idle',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'ELDEN RING',
        details: 'Shadow of the Erdtree',
        stateText: 'Boss Arena',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'luxury-minimalist-obsidian',
    titleAr: 'أسود ملكي هادئ (Obsidian)',
    categoryId: 'luxury',
    categoryAr: 'فخم 4K · Wallhaven',
    sourceName: 'Wallhaven 4K',
    accentHex: '#1E293B',
    avatarUrl: 'https://th.wallhaven.cc/lg/lm/lmxmxy.jpg',
    bannerUrl: 'https://th.wallhaven.cc/lg/md/mdjrqy.jpg',
    nameTemplate: (n) => `❖ ${n.trim() || 'Obsidian'} ❖`.slice(0, 32),
    bio: '🌑 Minimalist · Clean Presence\nLess Noise, More Focus.',
    onlineStatus: 'idle',
    activities: [
      createDefaultActivityItem(2, {
        enabled: true,
        name: 'Starboy (Instrumental)',
        details: 'The Weeknd',
        stateText: 'Late Night Focus',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'luxury-solo-leveling',
    titleAr: 'سونغ جين وو (Solo Leveling)',
    categoryId: 'anime',
    categoryAr: 'أنمي · Wallhaven 4K',
    sourceName: 'Wallhaven 4K',
    accentHex: '#7C3AED',
    avatarUrl: 'https://th.wallhaven.cc/lg/96/96pzzd.jpg',
    bannerUrl: 'https://th.wallhaven.cc/lg/rr/rrwpvw.jpg',
    nameTemplate: (n) => `【 ${toMathBold(n.trim() || 'Monarch')} 】`.slice(0, 32),
    bio: '👑 Arise. · Shadow Monarch\nSolo Leveling Season 2',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Solo Leveling',
        episodeNumber: 'الحلقة 12',
        details: 'Arise from the Shadow',
        stateText: '4K Blu-ray',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'gojo-jujutsu',
    titleAr: 'غوجو ساتورو (Jujutsu Kaisen)',
    categoryId: 'anime',
    categoryAr: 'أنمي · AniList',
    sourceName: 'AniList',
    accentHex: '#3B82F6',
    avatarUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b127691-9zqh1xpIubn7.png',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
    nameTemplate: (n) => `『 ${toMathBold(n.trim() || 'Gojo')} 』`.slice(0, 32),
    bio: '∞ Limitless | 🤞 Domain Expansion\nJujutsu Kaisen · AniList',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Jujutsu Kaisen',
        episodeNumber: 'الحلقة 20',
        details: 'Shibuya Incident',
        stateText: 'AniList · HD',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'levi-aot',
    titleAr: 'ليفاي أكرمان (Attack on Titan)',
    categoryId: 'anime',
    categoryAr: 'أنمي · AniList',
    sourceName: 'AniList',
    accentHex: '#10B981',
    avatarUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b45627-CR68RyZmddGG.png',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
    nameTemplate: (n) => `★ ${n.trim() || 'Levi'} ★`.slice(0, 32),
    bio: '⚔️ Survey Corps Captain\nNo regrets. Keep moving forward.',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Attack on Titan',
        episodeNumber: 'الحلقة 12',
        details: 'The Final Season',
        stateText: 'Survey Corps',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'killua-hxh',
    titleAr: 'كيلوا زولديك (Hunter x Hunter)',
    categoryId: 'anime',
    categoryAr: 'أنمي · AniList',
    sourceName: 'AniList',
    accentHex: '#6366F1',
    avatarUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b27-Z5O02kQUydpT.jpg',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/11061-8WkkTZ6duKpq.jpg',
    nameTemplate: (n) => `⚡ ${toMathBold(n.trim() || 'Killua')} ⚡`.slice(0, 32),
    bio: '⚡ Godspeed · Zoldyck\nHunter × Hunter',
    onlineStatus: 'idle',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Hunter x Hunter',
        episodeNumber: 'الحلقة 131',
        details: 'Chimera Ant Arc',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'l-lawliet-dn',
    titleAr: 'إل (Death Note)',
    categoryId: 'anime',
    categoryAr: 'أنمي · AniList',
    sourceName: 'AniList',
    accentHex: '#475569',
    avatarUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b71-1W4panC53vfs.png',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/1535.jpg',
    nameTemplate: (n) => `☾ ${mapChars(n.trim().toLowerCase() || 'lawliet', SMALL_CAPS_MAP)} ☽`.slice(0, 32),
    bio: '♟️ Justice will prevail.\nThinking in silence.',
    onlineStatus: 'idle',
    activities: [
      createDefaultActivityItem(2, {
        enabled: true,
        name: "L's Theme",
        details: 'Death Note OST',
        stateText: 'Hideki Taniuchi',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'kaneki-tokyo-ghoul',
    titleAr: 'كانيكي كين (Tokyo Ghoul)',
    categoryId: 'anime',
    categoryAr: 'أنمي · AniList',
    sourceName: 'AniList',
    accentHex: '#DC2626',
    avatarUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b87275-mb13EWZBdbh3.png',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/20605-RCJ7M71zLmrh.jpg',
    nameTemplate: (n) => `⸸ ${n.trim() || 'Kaneki'} ⸸`.slice(0, 32),
    bio: '☕ Anteiku · 1000 - 7\nTokyo Ghoul',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(2, {
        enabled: true,
        name: 'Unravel',
        details: 'TK from Ling Tosite Sigure',
        stateText: 'Tokyo Ghoul OP',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'luffy-onepiece',
    titleAr: 'لوفي (One Piece)',
    categoryId: 'anime',
    categoryAr: 'أنمي · AniList',
    sourceName: 'AniList',
    accentHex: '#E11D48',
    avatarUrl: 'https://s4.anilist.co/file/anilistcdn/character/large/b40-MNypXsxSRb1R.png',
    bannerUrl: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg',
    nameTemplate: (n) => `❖ ${n.trim() || 'Luffy'} ❖`.slice(0, 32),
    bio: '🏴‍☠️ Straw Hat Crew\nHeading to the Grand Line',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'One Piece',
        episodeNumber: 'الحلقة 1071',
        details: 'Egghead Arc',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'valorant-jett',
    titleAr: 'جيت — فالورانت (Valorant Official)',
    categoryId: 'gaming',
    categoryAr: 'ألعاب · Riot Games',
    sourceName: 'Valorant Official',
    accentHex: '#0EA5E9',
    avatarUrl: 'https://media.valorant-api.com/agents/add6443a-41bd-e414-f6ad-e58d267f4e95/displayicon.png',
    bannerUrl: 'https://media.valorant-api.com/agents/add6443a-41bd-e414-f6ad-e58d267f4e95/fullportrait.png',
    nameTemplate: (n) => `⚡ ${toMathBold(n.trim() || 'Jett')} ⚡`.slice(0, 32),
    bio: '🌪️ Duelist Main · Radiant Grind\nVALORANT Ranked & Scrims',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'VALORANT',
        details: 'Competitive Ranked',
        stateText: 'Ascent · Duelist',
        applicationId: '700136079562375258',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'valorant-omen',
    titleAr: 'أومين — فالورانت (Valorant Official)',
    categoryId: 'gaming',
    categoryAr: 'ألعاب · Riot Games',
    sourceName: 'Valorant Official',
    accentHex: '#4F46E5',
    avatarUrl: 'https://media.valorant-api.com/agents/8e253930-4c05-31dd-1b6c-968525494517/displayicon.png',
    bannerUrl: 'https://media.valorant-api.com/agents/8e253930-4c05-31dd-1b6c-968525494517/fullportrait.png',
    nameTemplate: (n) => `【 ${n.trim() || 'Omen'} 】`.slice(0, 32),
    bio: '👁️ Scatter! · Controller Main\nVALORANT Premier & Tournaments',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(5, {
        enabled: true,
        name: 'VALORANT Premier',
        details: 'Playoffs Bracket',
        stateText: 'Team Captain',
        applicationId: '700136079562375258',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'lol-yasuo',
    titleAr: 'ياسو — ليغ أوف ليجندز (Riot Official)',
    categoryId: 'gaming',
    categoryAr: 'ألعاب · Riot Games',
    sourceName: 'League of Legends',
    accentHex: '#0284C7',
    avatarUrl: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/Yasuo.png',
    bannerUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Yasuo_0.jpg',
    nameTemplate: (n) => `『 ${n.trim() || 'Yasuo'} 』`.slice(0, 32),
    bio: '🌬️ Hasagi · Mid Lane Main\nLeague of Legends SoloQ',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'League of Legends',
        details: 'Ranked Solo/Duo',
        stateText: "Summoner's Rift · Mid",
        applicationId: '401518684763586560',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'lol-akali',
    titleAr: 'أكالي — ليغ أوف ليجندز (Riot Official)',
    categoryId: 'gaming',
    categoryAr: 'ألعاب · Riot Games',
    sourceName: 'League of Legends',
    accentHex: '#9333EA',
    avatarUrl: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/Akali.png',
    bannerUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Akali_9.jpg',
    nameTemplate: (n) => `✦ ${toMathBold(n.trim() || 'Akali')} ✦`.slice(0, 32),
    bio: '🗡️ K/DA · Assassin Main\nStreaming & Competitive',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(1, {
        enabled: true,
        name: 'Ranked Climb & Chill',
        details: 'League of Legends',
        stateText: 'Live on Twitch',
        streamUrl: 'https://twitch.tv/discord',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'lol-zed-shadow',
    titleAr: 'زيد — سيّد الظلال (League of Legends)',
    categoryId: 'gaming',
    categoryAr: 'ألعاب · Riot Games',
    sourceName: 'League of Legends',
    accentHex: '#991B1B',
    avatarUrl: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/Zed.png',
    bannerUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Zed_13.jpg',
    nameTemplate: (n) => `⸸ ${toMathBold(n.trim() || 'Zed')} ⸸`.slice(0, 32),
    bio: '🌑 The unseen blade is the deadliest.\nGalaxy Slayer · Mid',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'League of Legends',
        details: 'Galaxy Slayer Mid',
        stateText: 'Challenger Climb',
        applicationId: '401518684763586560',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'lol-yone-spirit',
    titleAr: 'يوني — زهرة الروح (League of Legends)',
    categoryId: 'gaming',
    categoryAr: 'ألعاب · Riot Games',
    sourceName: 'League of Legends',
    accentHex: '#DB2777',
    avatarUrl: 'https://ddragon.leagueoflegends.com/cdn/16.24.1/img/champion/Yone.png',
    bannerUrl: 'https://ddragon.leagueoflegends.com/cdn/img/champion/splash/Yone_1.jpg',
    nameTemplate: (n) => `༺ ${mapChars(n.trim() || 'Yone', SCRIPT_MAP)} ༻`.slice(0, 32),
    bio: '🌸 Spirit Blossom · Two Blades\nPrecision Over Speed',
    onlineStatus: 'idle',
    activities: [
      createDefaultActivityItem(5, {
        enabled: true,
        name: 'Clash Tournament',
        details: 'Finals Match',
        stateText: 'Top / Mid Flex',
        applicationId: '401518684763586560',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'steam-rdr2-outlaw',
    titleAr: 'آرثر مورغان (Red Dead Redemption 2)',
    categoryId: 'gaming',
    categoryAr: 'ألعاب · Steam Official',
    sourceName: 'Steam Official',
    accentHex: '#B91C1C',
    avatarUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1174180/header.jpg',
    bannerUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/1174180/page_bg_generated_v6b.jpg',
    nameTemplate: (n) => `★ ${n.trim() || 'Arthur'} ★`.slice(0, 32),
    bio: '🤠 Outlaws for Life · 1899\nRed Dead Redemption 2',
    onlineStatus: 'idle',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'Red Dead Redemption 2',
        details: 'Chapter 6 · Story Mode',
        stateText: 'The Heartlands',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'arcane-jinx',
    titleAr: 'أركين (Arcane · Netflix/TVMaze)',
    categoryId: 'video',
    categoryAr: 'مسلسلات · TVMaze',
    sourceName: 'TVMaze',
    accentHex: '#DB2777',
    avatarUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/536/1340287.jpg',
    bannerUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/314/785517.jpg',
    nameTemplate: (n) => `★彡 ${n.trim() || 'Arcane'} 彡★`.slice(0, 32),
    bio: '⚡ Piltover & Zaun\nWatching Arcane Season 2',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Arcane: League of Legends',
        episodeNumber: 'الحلقة 9',
        details: 'Season 2 Finale',
        stateText: '4K HDR',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'peaky-blinders',
    titleAr: 'بيكي بلايندرز (Peaky Blinders)',
    categoryId: 'video',
    categoryAr: 'مسلسلات · TVMaze',
    sourceName: 'TVMaze',
    accentHex: '#CA8A04',
    avatarUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/48/122213.jpg',
    bannerUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/90/226570.jpg',
    nameTemplate: (n) => `꧁ ${addArabicKashida(n.trim() || 'شيلبي')} ꧂`.slice(0, 32),
    bio: '🎩 By order of the Peaky Blinders\nClassic Cinema Nights',
    onlineStatus: 'idle',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Peaky Blinders',
        episodeNumber: 'الحلقة 6',
        details: 'Season 6',
        stateText: 'Netflix',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'breaking-bad-cinema',
    titleAr: 'بريكنغ باد (Breaking Bad)',
    categoryId: 'video',
    categoryAr: 'مسلسلات · TVMaze',
    sourceName: 'TVMaze',
    accentHex: '#15803D',
    avatarUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/501/1253519.jpg',
    bannerUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/0/2402.jpg',
    nameTemplate: (n) => `『 ${n.trim() || 'Heisenberg'} 』`.slice(0, 32),
    bio: '🧪 I am the one who knocks.\n99.1% Pure Cinema',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Breaking Bad',
        episodeNumber: 'الحلقة 14',
        details: 'Ozymandias',
        stateText: 'IMDb 10/10',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'anime-solo-leveling-jinwoo',
    titleAr: 'سونغ جين وو — سولو ليفلينغ (Solo Leveling)',
    categoryId: 'anime',
    categoryAr: 'أنمي · Shadow Monarch',
    sourceName: 'Solo Leveling',
    accentHex: '#6D28D9',
    avatarUrl: 'https://cdn.myanimelist.net/images/characters/15/525801.jpg',
    bannerUrl: 'https://cdn.myanimelist.net/images/anime/1926/140799l.jpg',
    nameTemplate: (n) => `♛ ${mapChars(n.trim() || 'Monarch', SCRIPT_MAP)} ♛`.slice(0, 32),
    bio: '🌑 ARISE · Shadow Extraction\nSolo Leveling — Monarch Mode',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Solo Leveling: Arise from the Shadow',
        episodeNumber: 'الحلقة 12',
        details: 'Jeju Island Raid',
        stateText: 'S-Rank Monarch',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'anime-vinland-thorfinn',
    titleAr: 'ثورفين — فينلاند ساغا (Vinland Saga)',
    categoryId: 'anime',
    categoryAr: 'أنمي · Seinen',
    sourceName: 'Vinland Saga',
    accentHex: '#0F766E',
    avatarUrl: 'https://cdn.myanimelist.net/images/characters/9/517635.jpg',
    bannerUrl: 'https://cdn.myanimelist.net/images/anime/1170/124312l.jpg',
    nameTemplate: (n) => `【 ${mapChars(n.trim() || 'Thorfinn', FRAKTUR_MAP)} 】`.slice(0, 32),
    bio: '🌾 I have no enemies.\nSearching for True Peace in Vinland',
    onlineStatus: 'idle',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Vinland Saga Season 2',
        episodeNumber: 'الحلقة 24',
        details: 'A True Warrior',
        stateText: 'Farmland Arc',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'gaming-cs2-pro',
    titleAr: 'كاونتر سترايك 2 (Counter-Strike 2)',
    categoryId: 'gaming',
    categoryAr: 'ألعاب · Valve Competitive',
    sourceName: 'Steam CS2',
    accentHex: '#EA580C',
    avatarUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/730/header.jpg',
    bannerUrl: 'https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/730/ss_2b9e362287b509bb3864fa7bad654fe1fda0f7ed.1920x1080.jpg',
    nameTemplate: (n) => `⚡ ${toMathBold(n.trim() || 'AWPer')}`.slice(0, 32),
    bio: '🎯 FACEIT Level 10 · 2800 Elo\nMirage & Inferno Only',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(5, {
        enabled: true,
        name: 'Counter-Strike 2',
        details: 'Premier 26,000+ Rating',
        stateText: '5v5 Competitive · Mirage',
        applicationId: '1124339356871663686',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'luxury-obsidian-minimal',
    titleAr: 'أوبسيديان فاخر — أبيض وأسود نقي',
    categoryId: 'luxury',
    categoryAr: 'ستايل فاخر · Monochrome',
    sourceName: 'Damnit Noir',
    accentHex: '#18181B',
    avatarUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/42/106817.jpg',
    bannerUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/19/49635.jpg',
    nameTemplate: (n) => `◈ ${addArabicKashida(n.trim() || 'Dark Hussein')} ◈`.slice(0, 32),
    bio: '🖤 Less noise, more precision.\nBlack & White Aesthetic · 24/7',
    onlineStatus: 'online',
    activities: [
      createDefaultActivityItem(2, {
        enabled: true,
        name: 'Noir Night Drive Mix',
        details: 'After Hours Radio',
        stateText: 'Lossless Audio',
        timerMode: 'countup_open',
      }),
    ],
  },
  {
    id: 'video-mr-robot-fsociety',
    titleAr: 'مستر روبوت (Mr. Robot)',
    categoryId: 'video',
    categoryAr: 'مسلسلات · Cyber Drama',
    sourceName: 'TVMaze',
    accentHex: '#DC2626',
    avatarUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/211/528026.jpg',
    bannerUrl: 'https://static.tvmaze.com/uploads/images/original_untouched/1/4664.jpg',
    nameTemplate: (n) => `// ${mapChars((n.trim() || 'elliot').toLowerCase(), SMALL_CAPS_MAP)}`.slice(0, 32),
    bio: '🖥️ hello, friend.\nfsociety00.dat · Season 4',
    onlineStatus: 'dnd',
    activities: [
      createDefaultActivityItem(3, {
        enabled: true,
        name: 'Mr. Robot',
        episodeNumber: 'الحلقة 13',
        details: 'Hello, Elliot',
        stateText: 'Final Season',
        timerMode: 'countup_open',
      }),
    ],
  },
];

const UNLIMITED_STYLE_FRAMES: Array<{
  titlePrefix: string;
  categoryId: Exclude<ProfilePresetCategoryId, 'all'>;
  categoryAr: string;
  accentHex: string;
  status: DiscordOnlineStatus;
  wrap: (name: string) => string;
  bioLines: string[];
  activityType: 0 | 1 | 2 | 3 | 5;
  activityTitles: string[];
  activitySubtitles: string[];
}> = [
  {
    titlePrefix: 'نخبة فاخرة',
    categoryId: 'luxury',
    categoryAr: 'ستايل فاخر · مولّد لا محدود',
    accentHex: '#18181B',
    status: 'online',
    wrap: (n) => `♛ ${toMathBold(n)} ♛`,
    bioLines: [
      '✦ الهدوء قمة الفخامة.\nأسلوب نقي أبيض وأسود 24/7',
      '◈ حضور لا يُنسى · تفاصيل مختارة بعناية.\nPrivate Circle',
      '🖤 تركيز أعلى، ضجيج أقل.\nMonochrome Collection',
    ],
    activityType: 2,
    activityTitles: ['Noir Symphony Mix', 'Midnight Jazz Club', 'Late Night Chill Beats', 'Velvet Lounge Radio'],
    activitySubtitles: ['24-bit Studio Master', 'After Midnight', 'Deep Focus Session'],
  },
  {
    titlePrefix: 'أبطال الأنمي',
    categoryId: 'anime',
    categoryAr: 'أنمي · مولّد لا محدود',
    accentHex: '#7C3AED',
    status: 'dnd',
    wrap: (n) => `「${mapChars(n, FRAKTUR_MAP)}」`,
    bioLines: [
      '⚔️ شغف الأنمي الكلاسيكي والحديث.\nSubtitled · High Bitrate',
      '⛩️ رحلة لا تنتهي في عوالم الشونين والسينين.\nAnime Night Live',
      '🌙 بين الظلال يولد الأساطير.\nCurated Anime Profile',
    ],
    activityType: 3,
    activityTitles: ['Jujutsu Kaisen', 'Attack on Titan', 'Solo Leveling', 'Demon Slayer', 'Death Note'],
    activitySubtitles: ['Blu-ray Edition', 'Japanese Audio', 'Archival Marathon'],
  },
  {
    titlePrefix: 'إسبورتس وألعاب',
    categoryId: 'gaming',
    categoryAr: 'ألعاب · مولّد لا محدود',
    accentHex: '#B91C1C',
    status: 'online',
    wrap: (n) => `★彡 ${mapChars(n.toLowerCase(), SMALL_CAPS_MAP)} 彡★`,
    bioLines: [
      '🎮 جاهز دائماً للمنافسة والتحدي.\nHigh Rank Grind',
      '⚡ دقة، سرعة، وتركيز كامل داخل القيم.\nCompetitive Squad',
      '🏆 الفوز عادة يومية وليست صدفة.\nRanked Lobby Open',
    ],
    activityType: 5,
    activityTitles: ['Valorant Premier', 'League of Legends Clash', 'Counter-Strike 2', 'Rocket League Cup', 'Apex Legends Ranked'],
    activitySubtitles: ['Finals Bracket', 'Grandmaster Lobby', 'Team Captain'],
  },
  {
    titlePrefix: 'سينما ومسلسلات',
    categoryId: 'video',
    categoryAr: 'مسلسلات · مولّد لا محدود',
    accentHex: '#0F766E',
    status: 'idle',
    wrap: (n) => `『 ${addArabicKashida(n)} 』`,
    bioLines: [
      '🎬 ليالي السينما الخاصة لا تتوقف.\n4K HDR Watchlist',
      '🍿 مختارات درامية وجريمة من الطراز الرفيع.\nCinema Club',
      '📽️ كل مشهد يروي حكاية مختلفة.\nDirector Cut',
    ],
    activityType: 3,
    activityTitles: ['Breaking Bad', 'Peaky Blinders', 'Dark (Netflix)', 'Better Call Saul', 'Mr. Robot'],
    activitySubtitles: ['4K Remastered', 'Season Finale', 'Critics Choice'],
  },
];

const VERIFIED_ART_POOL = PROFILE_PRESET_IDEAS.map((item) => ({
  avatarUrl: item.avatarUrl,
  bannerUrl: item.bannerUrl,
  sourceName: item.sourceName,
  categoryId: item.categoryId,
}));

export function generateUnlimitedProfilePresets(
  batchSeed = 0,
  category: ProfilePresetCategoryId = 'all',
  count = 8
): ProfilePresetIdea[] {
  const safeSeed = Math.max(0, Math.floor(batchSeed));
  const safeCount = Math.max(4, Math.min(24, Math.floor(count)));
  const frames =
    category === 'all'
      ? UNLIMITED_STYLE_FRAMES
      : UNLIMITED_STYLE_FRAMES.filter((f) => f.categoryId === category);
  const activeFrames = frames.length > 0 ? frames : UNLIMITED_STYLE_FRAMES;

  const out: ProfilePresetIdea[] = [];
  for (let i = 0; i < safeCount; i += 1) {
    const idx = safeSeed * safeCount + i;
    const frame = activeFrames[idx % activeFrames.length];
    const artPoolByCategory = VERIFIED_ART_POOL.filter((a) => a.categoryId === frame.categoryId);
    const pool = artPoolByCategory.length > 0 ? artPoolByCategory : VERIFIED_ART_POOL;
    const avatarEntry = pool[(idx * 3 + safeSeed) % pool.length];
    const bannerEntry = pool[(idx * 5 + 1 + safeSeed) % pool.length];

    const actTitle = frame.activityTitles[(idx + safeSeed) % frame.activityTitles.length];
    const actSubtitle = frame.activitySubtitles[(idx * 2 + safeSeed) % frame.activitySubtitles.length];
    const bio = frame.bioLines[(idx + safeSeed) % frame.bioLines.length];

    out.push({
      id: `unlimited-${category}-${safeSeed}-${i}`,
      titleAr: `${frame.titlePrefix} #${idx + 1} — ${actTitle}`,
      categoryId: frame.categoryId,
      categoryAr: frame.categoryAr,
      sourceName: `${avatarEntry.sourceName} · Infinite Studio`,
      accentHex: frame.accentHex,
      avatarUrl: avatarEntry.avatarUrl,
      bannerUrl: bannerEntry.bannerUrl,
      nameTemplate: (n: string) => frame.wrap((n || 'Damnit').trim() || 'Damnit').slice(0, 32),
      bio,
      onlineStatus: frame.status,
      activities: [
        createDefaultActivityItem(frame.activityType, {
          enabled: true,
          name: actTitle,
          details: actSubtitle,
          stateText: `Damnit Preset #${idx + 1}`,
          timerMode: 'countup_open',
        }),
      ],
    });
  }
  return out;
}

