import type {
  ActivityItem,
  ActivityType,
  AppEngineState,
  DetectableGame,
  DiscordAchievementCatalogItem,
  DiscordBadgeInfo,
  DiscordQuest,
  PresenceConfig,
  QuestType,
  ScheduledMessageTask,
  StatusRotatorConfig,
  VoiceAnchorConfig,
  VoiceSessionState,
} from './types';

export const FALLBACK_DISCORD_RPC_APP_IDS = [
  '363445589247131648',
  '700136079562375258',
  '1124381762939273236',
  '356875221078245376',
  '432980957394370572',
  '401518684763586560',
  '363414141800742912',
] as const;

export const DEFAULT_APP_ID_BY_ACTIVITY_TYPE: Record<ActivityType, string> = {
  0: '363445589247131648',
  1: '700136079562375258',
  2: '1124381762939273236',
  3: '356875221078245376',
  5: '432980957394370572',
};

export const DESKTOP_PLAY_QUEST_TYPES: ReadonlySet<QuestType> = new Set([
  'PLAY_ON_DESKTOP',
  'ACHIEVEMENT_IN_GAME',
]);

export const EMBEDDED_ACTIVITY_QUEST_TYPES: ReadonlySet<QuestType> = new Set([
  'PLAY_ACTIVITY',
  'ACHIEVEMENT_IN_ACTIVITY',
]);

export const EXCLUDED_PLAY_QUEST_TYPES: ReadonlySet<QuestType> = new Set([
  'PLAY_ON_DESKTOP',
  'ACHIEVEMENT_IN_GAME',
]);

export function isEmbeddedActivityQuestType(type: QuestType): boolean {
  return EMBEDDED_ACTIVITY_QUEST_TYPES.has(type);
}

export function isDesktopPlayQuestType(type: QuestType): boolean {
  return DESKTOP_PLAY_QUEST_TYPES.has(type);
}

export function isPlayQuestType(type: QuestType): boolean {
  return EXCLUDED_PLAY_QUEST_TYPES.has(type);
}

export function getDefaultActivityButtonLabel(
  type: ActivityType,
  buttonIndex: 1 | 2 = 1
): string {
  if (buttonIndex === 2) {
    switch (type) {
      case 1:
        return 'القناة';
      case 3:
        return 'تفاصيل العرض';
      case 2:
        return 'رابط إضافي';
      case 5:
        return 'جدول البطولة';
      case 0:
      default:
        return 'رابط إضافي';
    }
  }
  switch (type) {
    case 1:
      return 'شاهد البث';
    case 3:
      return 'شاهد الآن';
    case 2:
      return 'استمع الآن';
    case 5:
      return 'شاهد البطولة';
    case 0:
    default:
      return 'انضم الآن';
  }
}

export const STREAMING_BADGE_TIERS = [
  { tier: 1, nameAr: 'بداية البث', hoursRequired: 5 },
  { tier: 2, nameAr: 'بثّاث نشط', hoursRequired: 20 },
  { tier: 3, nameAr: 'صانع محتوى متقدّم', hoursRequired: 50 },
  { tier: 4, nameAr: 'شارة الستريمنغ الذهبية', hoursRequired: 100 },
] as const;

export const ACTIVITY_TYPE_OPTIONS: Array<{
  type: ActivityType;
  labelAr: string;
  placeholderName: string;
  placeholderDetails: string;
}> = [
  {
    type: 0,
    labelAr: 'يلعب لعبة (Playing)',
    placeholderName: 'مثال: VALORANT أو GTA V',
    placeholderDetails: 'مثال: Ranked Match (اختياري)',
  },
  {
    type: 2,
    labelAr: 'يستمع إلى أغنية (Listening)',
    placeholderName: 'مثال: Spotify أو اسم الأغنية',
    placeholderDetails: 'مثال: اسم الفنان أو الألبوم (اختياري)',
  },
  {
    type: 3,
    labelAr: 'يشاهد (Watching)',
    placeholderName: 'مثال: Netflix أو YouTube أو اسم الفيلم',
    placeholderDetails: 'مثال: الحلقة الأولى (اختياري)',
  },
  {
    type: 1,
    labelAr: 'يبث مباشر (Streaming)',
    placeholderName: 'مثال: بث مباشر للألعاب',
    placeholderDetails: 'مثال: تعالوا الدردشة (اختياري)',
  },
  {
    type: 5,
    labelAr: 'ينافس في (Competing)',
    placeholderName: 'مثال: بطولة الأبطال',
    placeholderDetails: 'مثال: الجولة النهائية (اختياري)',
  },
];

export function getActivityTypeLabel(type: ActivityType): string {
  return (
    ACTIVITY_TYPE_OPTIONS.find((item) => item.type === type)?.labelAr ??
    'يلعب لعبة (Playing)'
  );
}

export function validateSnowflake(id: string): boolean {
  return /^\d{17,20}$/.test(id.trim());
}

export function validateDiscordTokenFormat(
  token: string,
  kind: 'bot' | 'user'
): { valid: boolean; reason?: string } {
  const trimmed = token.trim().replace(/^"(.*)"$/, '$1');
  if (!trimmed) {
    return {
      valid: false,
      reason:
        kind === 'bot'
          ? 'الرجاء إدخال توكن البوت أولاً.'
          : 'الرجاء إدخال توكن حساب ديسكورد أولاً.',
    };
  }
  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      reason: 'التوكن يجب ألا يحتوي على مسافات أو أسطر إضافية.',
    };
  }
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts.some((segment) => segment.length < 4)) {
    return {
      valid: false,
      reason: 'صيغة التوكن غير صحيحة (يجب أن تتكون من ثلاثة أجزاء مفصولة بنقطة).',
    };
  }
  return { valid: true };
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

export function getQuestTypeLabel(type: QuestType): string {
  switch (type) {
    case 'PLAY_ON_DESKTOP':
      return 'لعب على الكمبيوتر (15 د)';
    case 'WATCH_VIDEO':
      return 'مشاهدة فيديو';
    case 'WATCH_VIDEO_ON_MOBILE':
      return 'مشاهدة فيديو (جوال)';
    case 'STREAM_ON_DESKTOP':
      return 'بث في روم صوتي';
    case 'PLAY_ACTIVITY':
      return 'لعبة / نشاط داخل ديسكورد';
    case 'ACHIEVEMENT_IN_ACTIVITY':
      return 'إنجاز داخل نشاط ديسكورد';
    case 'ACHIEVEMENT_IN_GAME':
      return 'إنجاز داخل اللعبة';
  }
}

export function getQuestProgressPercent(quest: DiscordQuest): number {
  if (quest.status === 'completed') return 100;
  if (quest.targetSeconds <= 0) return 100;
  return Math.min(100, Math.round((quest.progressSeconds / quest.targetSeconds) * 100));
}

export interface RawDiscordQuest {
  id: string;
  config?: {
    application?: {
      id?: string;
      name?: string;
      icon?: string | null;
    };
    assets?: {
      hero?: string;
      hero_video?: string;
      quest_bar_hero?: string;
      quest_bar_hero_video?: string;
      game_tile?: string;
      game_tile_light?: string;
      game_tile_dark?: string;
      logotype?: string;
      logotype_light?: string;
      logotype_dark?: string;
    };
    messages?: {
      quest_name?: string;
      game_title?: string;
    };
    rewards_config?: {
      rewards?: Array<{
        asset?: string;
        asset_video?: string;
        messages?: { name?: string; name_with_article?: string };
      }>;
    };
    task_config?: {
      tasks?:
        | Record<string, { target?: number; type?: string }>
        | Array<{ type?: string; target?: number }>;
    };
    task_config_v2?: {
      tasks?:
        | Record<string, { target?: number; type?: string }>
        | Array<{ type?: string; target?: number }>;
    };
    starts_at?: string;
    expires_at?: string;
  };
  user_status?: {
    enrolled_at?: string | null;
    completed_at?: string | null;
    dismissed_at?: string | null;
    progress?: Record<string, { value?: number }>;
  } | null;
}

const KNOWN_TASK_PRIORITY: QuestType[] = [
  'WATCH_VIDEO',
  'WATCH_VIDEO_ON_MOBILE',
  'PLAY_ACTIVITY',
  'ACHIEVEMENT_IN_ACTIVITY',
  'STREAM_ON_DESKTOP',
  'PLAY_ON_DESKTOP',
  'ACHIEVEMENT_IN_GAME',
];

function normalizeTasksMap(
  rawTasks:
    | Record<string, { target?: number; type?: string }>
    | Array<{ type?: string; target?: number }>
    | undefined
): Record<string, { target?: number; type?: string }> {
  if (!rawTasks) return {};
  if (Array.isArray(rawTasks)) {
    const map: Record<string, { target?: number; type?: string }> = {};
    for (const item of rawTasks) {
      if (item && typeof item.type === 'string') {
        map[item.type] = item;
      }
    }
    return map;
  }
  if (typeof rawTasks === 'object') {
    return rawTasks;
  }
  return {};
}

function isVideoAsset(value: string): boolean {
  return /\.(mp4|webm|mov)(\?.*)?$/i.test(value.trim());
}

export function resolveDiscordQuestAssetUrl(
  questId: string,
  rawAsset?: string | null
): string | null {
  if (!rawAsset || typeof rawAsset !== 'string') return null;
  const trimmed = rawAsset.trim();
  if (!trimmed || isVideoAsset(trimmed)) return null;

  if (
    trimmed.startsWith('https://cdn.discordapp.com/') ||
    trimmed.startsWith('https://media.discordapp.net/')
  ) {
    return trimmed;
  }

  const cleaned = trimmed.replace(/^\/+/, '');
  if (!/^[a-zA-Z0-9_./-]+$/.test(cleaned) || cleaned.includes('..')) {
    return null;
  }

  const hasImageExt = /\.(png|jpe?g|webp|gif)$/i.test(cleaned);
  if (cleaned.includes('/')) {
    return hasImageExt
      ? `https://cdn.discordapp.com/${cleaned}`
      : `https://cdn.discordapp.com/${cleaned}.jpg`;
  }

  return hasImageExt
    ? `https://cdn.discordapp.com/quests/${questId}/${cleaned}`
    : `https://cdn.discordapp.com/quests/${questId}/${cleaned}.jpg`;
}

export function parseDiscordQuestsWithStats(
  rawPayload: RawDiscordQuest[] | { quests?: RawDiscordQuest[] },
  previousRunningIds: Set<string> = new Set(),
  nowMs: number = Date.now(),
  options: { excludePlayQuests?: boolean } = {}
): { quests: DiscordQuest[]; expiredHiddenCount: number; excludedPlayCount: number } {
  const rawQuests = Array.isArray(rawPayload)
    ? rawPayload
    : Array.isArray(rawPayload?.quests)
      ? rawPayload.quests
      : [];

  const parsed: DiscordQuest[] = [];
  let expiredHiddenCount = 0;
  let excludedPlayCount = 0;

  for (const raw of rawQuests) {
    if (!raw || typeof raw.id !== 'string' || !raw.id.trim()) {
      continue;
    }

    // Completely exclude expired quests so they never appear as incomplete OR completed
    const expiresRaw = raw.config?.expires_at;
    if (expiresRaw) {
      const expiresMs = Date.parse(expiresRaw);
      if (Number.isFinite(expiresMs) && expiresMs <= nowMs) {
        expiredHiddenCount += 1;
        continue;
      }
    }

    const tasksMap = {
      ...normalizeTasksMap(raw.config?.task_config?.tasks),
      ...normalizeTasksMap(raw.config?.task_config_v2?.tasks),
    };
    const availableKeys = Object.keys(tasksMap);

    const chosenKey =
      KNOWN_TASK_PRIORITY.find((k) => availableKeys.includes(k)) ??
      availableKeys[0] ??
      'PLAY_ON_DESKTOP';

    let questType: QuestType = 'PLAY_ON_DESKTOP';
    if (KNOWN_TASK_PRIORITY.includes(chosenKey as QuestType)) {
      questType = chosenKey as QuestType;
    } else if (chosenKey.includes('ACHIEVEMENT')) {
      questType = chosenKey.includes('ACTIVITY')
        ? 'ACHIEVEMENT_IN_ACTIVITY'
        : 'ACHIEVEMENT_IN_GAME';
    } else if (chosenKey.includes('VIDEO')) {
      questType = chosenKey.includes('MOBILE')
        ? 'WATCH_VIDEO_ON_MOBILE'
        : 'WATCH_VIDEO';
    } else if (chosenKey.includes('STREAM')) {
      questType = 'STREAM_ON_DESKTOP';
    } else if (chosenKey.includes('ACTIVITY')) {
      questType = 'PLAY_ACTIVITY';
    }

    if (options.excludePlayQuests && isPlayQuestType(questType)) {
      excludedPlayCount += 1;
      continue;
    }

    const targetSeconds = Math.max(1, Number(tasksMap[chosenKey]?.target) || 900);
    const progressObj = raw.user_status?.progress;
    const directProgress = Number(progressObj?.[chosenKey]?.value);
    const firstFallbackProgress = progressObj
      ? Number(Object.values(progressObj)[0]?.value)
      : 0;
    const rawProgress = Number.isFinite(directProgress)
      ? directProgress
      : Number.isFinite(firstFallbackProgress)
        ? firstFallbackProgress
        : 0;
    const completedAt = raw.user_status?.completed_at ?? null;
    const isCompleted = Boolean(completedAt) || rawProgress >= targetSeconds;
    const enrolled = Boolean(raw.user_status?.enrolled_at);

    const appId = raw.config?.application?.id ?? null;
    const appIcon = raw.config?.application?.icon;
    const appIconUrl =
      appId && appIcon && /^[a-zA-Z0-9_-]+$/.test(appIcon)
        ? `https://cdn.discordapp.com/app-icons/${appId}/${appIcon}.png?size=256`
        : null;

    const assets = raw.config?.assets;
    const heroCandidates = [
      assets?.hero,
      assets?.quest_bar_hero,
      assets?.game_tile,
      assets?.game_tile_dark,
      assets?.game_tile_light,
      assets?.logotype,
    ];
    let resolvedCover: string | null = null;
    for (const candidate of heroCandidates) {
      resolvedCover = resolveDiscordQuestAssetUrl(raw.id, candidate);
      if (resolvedCover) break;
    }

    const gameTileCandidates = [
      assets?.game_tile,
      assets?.game_tile_dark,
      assets?.game_tile_light,
      assets?.logotype,
    ];
    let gameTileUrl: string | null = null;
    for (const candidate of gameTileCandidates) {
      gameTileUrl = resolveDiscordQuestAssetUrl(raw.id, candidate);
      if (gameTileUrl) break;
    }
    if (!gameTileUrl) gameTileUrl = appIconUrl;

    const rewardAssetUrl = resolveDiscordQuestAssetUrl(
      raw.id,
      raw.config?.rewards_config?.rewards?.[0]?.asset
    );

    const coverImage =
      resolvedCover ??
      appIconUrl ??
      rewardAssetUrl ??
      '/src/assets/images/quest_tactical_arena_1796928690834.jpg';

    const gameTitle =
      raw.config?.messages?.game_title ??
      raw.config?.application?.name ??
      'Discord Quest';
    const title = raw.config?.messages?.quest_name ?? gameTitle;
    const rewardName =
      raw.config?.rewards_config?.rewards?.[0]?.messages?.name ??
      raw.config?.rewards_config?.rewards?.[0]?.messages?.name_with_article ??
      'مكافأة ديسكورد';

    parsed.push({
      id: raw.id,
      title,
      gameTitle,
      applicationId: appId,
      type: questType,
      rewardName,
      targetSeconds,
      progressSeconds: isCompleted ? targetSeconds : Math.min(targetSeconds, rawProgress),
      status: isCompleted
        ? 'completed'
        : previousRunningIds.has(raw.id)
          ? 'running'
          : 'available',
      enrolled,
      completedAt,
      expiresAt: (expiresRaw ?? '').slice(0, 10) || 'نشط حالياً',
      coverImage,
      gameTileUrl,
      rewardIconUrl: rewardAssetUrl,
      requiresPartnerWatch: questType === 'STREAM_ON_DESKTOP',
      lastError: null,
    });
  }

  return { quests: parsed, expiredHiddenCount, excludedPlayCount };
}

export function parseDiscordQuestsResponse(
  rawPayload: RawDiscordQuest[] | { quests?: RawDiscordQuest[] },
  previousRunningIds: Set<string> = new Set(),
  nowMs: number = Date.now(),
  options: { excludePlayQuests?: boolean } = {}
): DiscordQuest[] {
  return parseDiscordQuestsWithStats(rawPayload, previousRunningIds, nowMs, options).quests;
}

export function isQuestAutoSolveEligible(
  type: QuestType,
  includeDesktopPlay = false
): boolean {
  if (isDesktopPlayQuestType(type)) {
    return includeDesktopPlay;
  }
  return true;
}

export function getQuestAutoSolvePriority(type: QuestType): number {
  switch (type) {
    case 'WATCH_VIDEO':
    case 'WATCH_VIDEO_ON_MOBILE':
      return 1;
    case 'PLAY_ACTIVITY':
      return 2;
    case 'ACHIEVEMENT_IN_ACTIVITY':
      return 3;
    case 'STREAM_ON_DESKTOP':
      return 4;
    case 'PLAY_ON_DESKTOP':
    case 'ACHIEVEMENT_IN_GAME':
    default:
      return 5;
  }
}

export function pickNextEligibleAutoQuest(
  quests: DiscordQuest[],
  includeDesktopPlay = false,
  cooldownIds?: ReadonlySet<string>
): DiscordQuest | null {
  const candidates = quests.filter(
    (q) =>
      q.status === 'available' &&
      isQuestAutoSolveEligible(q.type, includeDesktopPlay) &&
      (!cooldownIds || !cooldownIds.has(q.id))
  );
  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) => getQuestAutoSolvePriority(a.type) - getQuestAutoSolvePriority(b.type)
  );
  return candidates[0] ?? null;
}

export function startAllIncompleteQuests(
  quests: DiscordQuest[],
  safeMode = true,
  includeDesktopPlay = false,
  cooldownIds?: ReadonlySet<string>
): DiscordQuest[] {
  if (safeMode) {
    const picked = pickNextEligibleAutoQuest(quests, includeDesktopPlay, cooldownIds);
    if (!picked) return quests;
    return quests.map((quest) =>
      quest.id === picked.id ? { ...quest, status: 'running', lastError: null } : quest
    );
  }

  return quests.map((quest) => {
    if (
      quest.status !== 'available' ||
      !isQuestAutoSolveEligible(quest.type, includeDesktopPlay) ||
      (cooldownIds && cooldownIds.has(quest.id))
    ) {
      return quest;
    }
    return { ...quest, status: 'running', lastError: null };
  });
}

export function pickRunningQuestActivityForPresence(
  quests: DiscordQuest[],
  nowMs: number = Date.now()
): Record<string, unknown> | null {
  const runningQuest = quests.find(
    (q) =>
      q.status === 'running' &&
      (q.type === 'PLAY_ON_DESKTOP' ||
        q.type === 'ACHIEVEMENT_IN_GAME' ||
        q.type === 'STREAM_ON_DESKTOP')
  );
  if (!runningQuest) return null;

  const gameName = (runningQuest.gameTitle || runningQuest.title || 'Discord Game').trim().slice(0, 128);
  const startMs = Math.max(0, Math.floor(nowMs - runningQuest.progressSeconds * 1000));
  const payload: Record<string, unknown> = {
    id: `damnit-quest-${runningQuest.id}`,
    name: gameName,
    type: 0,
    created_at: startMs,
    timestamps: { start: startMs },
  };
  if (runningQuest.applicationId && validateSnowflake(runningQuest.applicationId)) {
    payload.application_id = runningQuest.applicationId.trim();
  }
  return payload;
}

export function sanitizeHttpUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/api/media/') || trimmed.startsWith('/src/assets/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export const DEFAULT_ACTIVITY_WINDOWS: Record<
  ActivityType,
  { startTime: string; endTime: string }
> = {
  0: { startTime: '12:00', endTime: '15:00' },
  2: { startTime: '15:00', endTime: '17:00' },
  3: { startTime: '17:00', endTime: '20:00' },
  1: { startTime: '20:00', endTime: '22:00' },
  5: { startTime: '22:00', endTime: '00:00' },
};

export function createDefaultActivityItem(
  type: ActivityType,
  overrides: Partial<ActivityItem> = {}
): ActivityItem {
  const win = DEFAULT_ACTIVITY_WINDOWS[type] ?? { startTime: '12:00', endTime: '15:00' };
  return {
    id: `act-${type}`,
    enabled: false,
    activityType: type,
    name: '',
    details: '',
    stateText: '',
    streamUrl: type === 1 ? 'https://twitch.tv/discord' : '',
    imageUrl: '',
    imageText: '',
    button1Label: '',
    button1Url: '',
    button2Label: '',
    button2Url: '',
    applicationId: null,
    startedAt: null,
    scheduleEnabled: false,
    startTime: win.startTime,
    endTime: win.endTime,
    episodeNumber: '',
    seasonNumber: '',
    showId: null,
    durationMinutes: null,
    durationSeconds: null,
    timerMode: type === 2 || type === 3 ? 'countdown' : 'countup_open',
    autoStopOnTimerEnd: true,
    autoAdvanceQueue: type === 2 || type === 3,
    currentQueueIndex: 0,
    episodesQueue: [],
    tracksQueue: [],
    ...overrides,
  };
}

export function createDefaultPresenceConfig(
  overrides: Partial<PresenceConfig> = {}
): PresenceConfig {
  return {
    active: false,
    onlineStatus: 'online',
    applyToAllAccounts: false,
    scheduleMode: 'simultaneous',
    timezone: 'Asia/Riyadh',
    keepAlive247: true,
    customStatusText: '',
    customStatusEmoji: '',
    activities: [
      createDefaultActivityItem(0),
      createDefaultActivityItem(2),
      createDefaultActivityItem(3),
      createDefaultActivityItem(1),
      createDefaultActivityItem(5),
    ],
    startedAt: null,
    ...overrides,
  };
}

export function resolveAccountEffectivePresence(
  accountPresences: Record<string, PresenceConfig> | undefined,
  globalPresence: PresenceConfig,
  accountId?: string | null
): PresenceConfig {
  if (!globalPresence.applyToAllAccounts && accountId && accountPresences?.[accountId]) {
    const specific = accountPresences[accountId];
    return {
      ...createDefaultPresenceConfig(),
      ...specific,
      activities:
        Array.isArray(specific.activities) && specific.activities.length > 0
          ? specific.activities
          : createDefaultPresenceConfig().activities,
    };
  }
  return {
    ...createDefaultPresenceConfig(),
    ...globalPresence,
    activities:
      Array.isArray(globalPresence.activities) && globalPresence.activities.length > 0
        ? globalPresence.activities
        : createDefaultPresenceConfig().activities,
  };
}

export function decodeDiscordPublicFlagsBadges(
  publicFlags: number,
  premiumType = 0
): DiscordBadgeInfo[] {
  const flagMap: Array<{ bit: bigint; id: string; description: string; iconHash: string }> = [
    { bit: 1n << 0n, id: 'staff', description: 'موظف ديسكورد الرسمي (Discord Staff)', iconHash: '5e74e9b61934fc1f67c65515d1f7e60d' },
    { bit: 1n << 1n, id: 'partner', description: 'شريك ديسكورد (Partnered Server Owner)', iconHash: '3f9748e53446a137a052f3454e2de41e' },
    { bit: 1n << 2n, id: 'hypesquad', description: 'عضو فعاليات HypeSquad', iconHash: 'bf01d1073931f921909045f3a39fd264' },
    { bit: 1n << 3n, id: 'bug_hunter_level_1', description: 'صائد أخطاء ديسكورد (المستوى 1)', iconHash: '2717692c7dca7289b35297368a940dd0' },
    { bit: 1n << 6n, id: 'hypesquad_house_1', description: 'منزل الشجاعة (HypeSquad Bravery)', iconHash: '8a88d63823d8a71cd5e390baa45efa02' },
    { bit: 1n << 7n, id: 'hypesquad_house_2', description: 'منزل التألق (HypeSquad Brilliance)', iconHash: '011940fd013da3f7fb926e4a1cd2e618' },
    { bit: 1n << 8n, id: 'hypesquad_house_3', description: 'منزل التوازن (HypeSquad Balance)', iconHash: '3aa41de486fa12454c3761e8e223442e' },
    { bit: 1n << 9n, id: 'early_supporter', description: 'داعم مبكر لنيترو (Early Supporter)', iconHash: '7060786766c9c840eb3019e725d2b358' },
    { bit: 1n << 14n, id: 'bug_hunter_level_2', description: 'صائد أخطاء ديسكورد الذهبي (المستوى 2)', iconHash: '848f79194d4be5ff5f81505cbd0ce1e6' },
    { bit: 1n << 17n, id: 'verified_developer', description: 'مطور بوتات موثق مبكراً', iconHash: '6df5892e0f35b051f8b61eace34f4937' },
    { bit: 1n << 18n, id: 'certified_moderator', description: 'مشرف خريج برنامج ديسكورد', iconHash: 'fee1624003e2fee35cb398e125dc479b' },
    { bit: 1n << 22n, id: 'active_developer', description: 'مطور نشط (Active Developer)', iconHash: '6bdc42827a38498929a4920da12695d9' },
  ];

  const safeFlags =
    typeof publicFlags === 'number' && Number.isFinite(publicFlags) && publicFlags >= 0
      ? BigInt(Math.floor(publicFlags))
      : 0n;

  const badges: DiscordBadgeInfo[] = [];
  for (const item of flagMap) {
    if ((safeFlags & item.bit) === item.bit) {
      badges.push({
        id: item.id,
        description: item.description,
        iconUrl: `https://cdn.discordapp.com/badge-icons/${item.iconHash}.png`,
      });
    }
  }
  if (premiumType > 0) {
    badges.push({
      id: 'premium',
      description: premiumType === 2 ? 'مشترك ديسكورد نيترو (Nitro)' : 'مشترك ديسكورد نيترو بيسك',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/2ba85e8026a8614b640c2837bcdfe21b.png',
    });
  }
  return badges;
}

export function deriveAdditionalDiscordBadges(input: {
  premiumSince?: string | null;
  premiumGuildSince?: string | null;
  legacyUsername?: string | null;
  completedQuestsCount?: number;
  nowMs?: number;
}): DiscordBadgeInfo[] {
  const nowMs = input.nowMs ?? Date.now();
  const extra: DiscordBadgeInfo[] = [];

  if (input.premiumSince) {
    const startMs = Date.parse(input.premiumSince);
    if (Number.isFinite(startMs) && startMs <= nowMs) {
      const months = (nowMs - startMs) / (1000 * 60 * 60 * 24 * 30.4375);
      const tenureTiers = [
        { minMonths: 72, id: 'premium_tenure_72_month_v2', desc: 'أقدمية نيترو 6+ سنوات (Ruby/Opal)', hash: '5b154df19c53dce2af92c9b61e6be5e2' },
        { minMonths: 60, id: 'premium_tenure_60_month_v2', desc: 'أقدمية نيترو 5+ سنوات', hash: '5b154df19c53dce2af92c9b61e6be5e2' },
        { minMonths: 36, id: 'premium_tenure_36_month_v2', desc: 'أقدمية نيترو 3+ سنوات', hash: '4514fab914bdbfb4ad2fa23df76121a6' },
        { minMonths: 24, id: 'premium_tenure_24_month_v2', desc: 'أقدمية نيترو سنتان', hash: '0d61871f72bb9a33a7ae568c1fb4f20a' },
        { minMonths: 12, id: 'premium_tenure_12_month_v2', desc: 'أقدمية نيترو سنة كاملة', hash: 'cd5e2cfd9d7f27a8cdcd3e8a8d5dc9f4' },
        { minMonths: 6, id: 'premium_tenure_6_month_v2', desc: 'أقدمية نيترو 6 أشهر', hash: '0334688279c8359120922938dcf1d63c' },
        { minMonths: 3, id: 'premium_tenure_3_month_v2', desc: 'أقدمية نيترو 3 أشهر', hash: '4f33c4a9c64ce2219367256c29c1ebd9' },
        { minMonths: 1, id: 'premium_tenure_1_month_v2', desc: 'أقدمية نيترو شهر واحد', hash: '4f33c4a9c64ce2219367256c29c1ebd9' },
      ];
      const matched = tenureTiers.find((t) => months >= t.minMonths);
      if (matched) {
        extra.push({
          id: matched.id,
          description: matched.desc,
          iconUrl: `https://cdn.discordapp.com/badge-icons/${matched.hash}.png`,
        });
      }
    }
  }

  if (input.premiumGuildSince) {
    const startMs = Date.parse(input.premiumGuildSince);
    if (Number.isFinite(startMs) && startMs <= nowMs) {
      const months = (nowMs - startMs) / (1000 * 60 * 60 * 24 * 30.4375);
      const boosterTiers = [
        { minMonths: 24, id: 'guild_booster_lvl9', desc: 'داعم سيرفر (Boost 24+ شهراً)', hash: 'ec92202290b48d0879b7413d2dde3bab' },
        { minMonths: 18, id: 'guild_booster_lvl8', desc: 'داعم سيرفر (Boost 18 شهراً)', hash: '1512925823b7a00b2bb87cf7e4f8c308' },
        { minMonths: 15, id: 'guild_booster_lvl7', desc: 'داعم سيرفر (Boost 15 شهراً)', hash: '991c9f39ee33d7537d9f408c3e53141e' },
        { minMonths: 12, id: 'guild_booster_lvl6', desc: 'داعم سيرفر (Boost سنة)', hash: '991c9f39ee33d7537d9f408c3e53141e' },
        { minMonths: 9, id: 'guild_booster_lvl5', desc: 'داعم سيرفر (Boost 9 أشهر)', hash: '7142225d31238f6387d9f09efaa02759' },
        { minMonths: 6, id: 'guild_booster_lvl4', desc: 'داعم سيرفر (Boost 6 أشهر)', hash: 'df199d2050d3ed4ebf84d64ae83989f8' },
        { minMonths: 3, id: 'guild_booster_lvl3', desc: 'داعم سيرفر (Boost 3 أشهر)', hash: '72bed924410c304dbe3d00a6e593ff59' },
        { minMonths: 2, id: 'guild_booster_lvl2', desc: 'داعم سيرفر (Boost شهران)', hash: '0e4080d1d333bc7ad29ef6528b6f2fb7' },
        { minMonths: 0, id: 'guild_booster_lvl1', desc: 'داعم سيرفر (Server Booster)', hash: '51040c70d4f20a921ad6674ff86fc95c' },
      ];
      const matched = boosterTiers.find((t) => months >= t.minMonths) ?? boosterTiers[boosterTiers.length - 1];
      extra.push({
        id: matched.id,
        description: matched.desc,
        iconUrl: `https://cdn.discordapp.com/badge-icons/${matched.hash}.png`,
      });
    }
  }

  if (input.legacyUsername) {
    extra.push({
      id: 'legacy_username',
      description: `الاسم القديم في ديسكورد (${input.legacyUsername})`,
      iconUrl: 'https://cdn.discordapp.com/badge-icons/6de6d34650760ba5551a79732e98ed60.png',
    });
  }

  if ((input.completedQuestsCount ?? 0) > 0) {
    extra.push({
      id: 'quest_completed',
      description: 'شارة إنجاز مهام ديسكورد (Completed a Quest)',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/7d9ae358c8c5e118768335dbe68b4fb8.png',
    });
  }

  return extra;
}

export interface GamingAndStreamingBadgeSummary {
  streamingTier: number;
  streamingTierNameAr: string;
  streamingHoursTotal: number;
  streamingNextTierHours: number;
  streamingProgressPercent: number;
  completedPlayQuests: number;
  completedStreamQuests: number;
  completedVideoQuests: number;
  gamingHoursTotal: number;
}

export function computeGamingAndStreamingSummary(
  quests: DiscordQuest[] = [],
  voiceSession?: VoiceSessionState | null
): GamingAndStreamingBadgeSummary {
  const safeHours = Math.max(0, voiceSession?.badgeHoursTotal ?? 0);
  const streamingState = computeStreamingBadgeState(safeHours);

  let completedPlayQuests = 0;
  let completedStreamQuests = 0;
  let completedVideoQuests = 0;
  let gamingSeconds = 0;

  for (const q of quests) {
    if (q.status !== 'completed') continue;
    if (
      q.type === 'PLAY_ON_DESKTOP' ||
      q.type === 'PLAY_ACTIVITY' ||
      q.type === 'ACHIEVEMENT_IN_GAME' ||
      q.type === 'ACHIEVEMENT_IN_ACTIVITY'
    ) {
      completedPlayQuests += 1;
      gamingSeconds += Math.max(0, q.targetSeconds || q.progressSeconds || 0);
    } else if (q.type === 'STREAM_ON_DESKTOP') {
      completedStreamQuests += 1;
      gamingSeconds += Math.max(0, q.targetSeconds || q.progressSeconds || 0);
    } else {
      completedVideoQuests += 1;
    }
  }

  return {
    streamingTier: streamingState.tier,
    streamingTierNameAr: streamingState.tierNameAr,
    streamingHoursTotal: safeHours,
    streamingNextTierHours: streamingState.nextTierHours,
    streamingProgressPercent: streamingState.progressPercent,
    completedPlayQuests,
    completedStreamQuests,
    completedVideoQuests,
    gamingHoursTotal: Number((gamingSeconds / 3600).toFixed(2)),
  };
}

export function getDiscordAchievementCatalog(
  unlockedBadges: DiscordBadgeInfo[],
  quests: DiscordQuest[] = [],
  voiceSession?: VoiceSessionState | null
): DiscordAchievementCatalogItem[] {
  const unlockedIds = new Set(unlockedBadges.map((b) => b.id.toLowerCase()));
  const hasPrefix = (prefix: string) =>
    Array.from(unlockedIds).some((id) => id === prefix || id.startsWith(prefix));
  const stats = computeGamingAndStreamingSummary(quests, voiceSession);

  const streamingUnlocked =
    stats.streamingTier >= 1 || hasPrefix('streaming');
  const gamingHoursUnlocked =
    stats.completedPlayQuests > 0 || stats.gamingHoursTotal > 0;
  const streamQuestUnlocked = stats.completedStreamQuests > 0;

  const catalog: Array<Omit<DiscordAchievementCatalogItem, 'unlocked'> & { unlockedOverride?: boolean; matchPrefixes: string[] }> = [
    {
      id: 'streaming_badge',
      titleAr:
        stats.streamingTier >= 1
          ? `شارة الستريمنغ — ${stats.streamingTierNameAr} (${stats.streamingHoursTotal.toFixed(1)} س)`
          : `شارة الستريمنغ وساعات البث (${stats.streamingHoursTotal.toFixed(1)} / 5 س)`,
      descriptionAr:
        stats.streamingTier >= 1
          ? `مفتوحة بالمستوى ${stats.streamingTier} بعد إتمام ${stats.streamingHoursTotal.toFixed(2)} ساعة بث صافي في الرومات.`
          : 'تُفتح عند إتمام 5 ساعات بث داخل الروم الصوتي وتترقى عند 20 و50 و100 ساعة.',
      iconUrl: '/src/assets/images/streaming_badge_emblem_1796928688834.jpg',
      category: 'streaming',
      matchPrefixes: ['streaming'],
      unlockedOverride: streamingUnlocked,
    },
    {
      id: 'gaming_hours_badge',
      titleAr:
        gamingHoursUnlocked
          ? `شارة الألعاب وساعات اللعب (${stats.gamingHoursTotal.toFixed(2)} س)`
          : 'شارة الألعاب وساعات اللعب (0 س)',
      descriptionAr:
        gamingHoursUnlocked
          ? `تم إنجاز ${stats.completedPlayQuests} مهمة ألعاب بإجمالي ${stats.gamingHoursTotal.toFixed(2)} ساعة لعب مسجلة.`
          : 'تُفتح وتزداد ساعاتها عند إكمال مهام الألعاب والتحديات داخل ديسكورد.',
      iconUrl: '/src/assets/images/quest_tactical_arena_1796928690834.jpg',
      category: 'gaming',
      matchPrefixes: [],
      unlockedOverride: gamingHoursUnlocked,
    },
    {
      id: 'stream_quests_badge',
      titleAr: `مهام البث الجماعي (${stats.completedStreamQuests} منجزة)`,
      descriptionAr:
        streamQuestUnlocked
          ? `أكملت ${stats.completedStreamQuests} مهمة بث داخل الرومات الصوتية.`
          : 'تُفتح عند إتمام مهمة بث (Stream Quest) مع مشاهد في الروم الصوتي.',
      iconUrl: '/src/assets/images/quest_cosmic_odyssey_1796928689648.jpg',
      category: 'streaming',
      matchPrefixes: [],
      unlockedOverride: streamQuestUnlocked,
    },
    {
      id: 'quest_completed',
      titleAr: 'إنجاز مهمة ديسكورد (Quest)',
      descriptionAr: 'تُفتح رسمياً على ملفك الشخصي عند إكمال مهمة من مهام ديسكورد.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/7d9ae358c8c5e118768335dbe68b4fb8.png',
      category: 'quest',
      matchPrefixes: ['quest_completed'],
    },
    {
      id: 'orbs_apprentice',
      titleAr: 'متدرّب الأوربس (Orbs Apprentice)',
      descriptionAr: 'تُفتح عند إكمال مهام الأوربس والشراء من متجر Orbs Exclusives.',
      iconUrl: 'https://cdn.discordapp.com/assets/content/615334270467aa3d5adc86cc67efee89f8380a87b945a96e89ec2eb37c27993d.png',
      category: 'quest',
      matchPrefixes: ['orbs_apprentice'],
    },
    {
      id: 'active_developer',
      titleAr: 'المطور النشط (Active Developer)',
      descriptionAr: 'تُمنح عند امتلاك بوت نشط ينفذ أمر Slash خلال آخر 30 يوماً.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/6bdc42827a38498929a4920da12695d9.png',
      category: 'developer',
      matchPrefixes: ['active_developer'],
    },
    {
      id: 'premium',
      titleAr: 'اشتراك ديسكورد نيترو (Nitro)',
      descriptionAr: 'اشتراك Nitro أو Nitro Basic مع أقدمية شهرية وسنوية متطورة.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/2ba85e8026a8614b640c2837bcdfe21b.png',
      category: 'nitro',
      matchPrefixes: ['premium', 'premium_tenure'],
    },
    {
      id: 'guild_booster',
      titleAr: 'داعم السيرفرات (Server Booster)',
      descriptionAr: 'تتطور حسب مدة دعمك لأي سيرفر بالبوست (1 شهر إلى 24 شهراً).',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/51040c70d4f20a921ad6674ff86fc95c.png',
      category: 'nitro',
      matchPrefixes: ['guild_booster'],
    },
    {
      id: 'hypesquad_house_1',
      titleAr: 'منزل الشجاعة (HypeSquad Bravery)',
      descriptionAr: 'تُحصل عليها بالانضمام لمنزل Bravery من إعدادات الحساب.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/8a88d63823d8a71cd5e390baa45efa02.png',
      category: 'account',
      matchPrefixes: ['hypesquad_house_1'],
    },
    {
      id: 'hypesquad_house_2',
      titleAr: 'منزل التألق (HypeSquad Brilliance)',
      descriptionAr: 'تُحصل عليها بالانضمام لمنزل Brilliance من إعدادات الحساب.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/011940fd013da3f7fb926e4a1cd2e618.png',
      category: 'account',
      matchPrefixes: ['hypesquad_house_2'],
    },
    {
      id: 'hypesquad_house_3',
      titleAr: 'منزل التوازن (HypeSquad Balance)',
      descriptionAr: 'تُحصل عليها بالانضمام لمنزل Balance من إعدادات الحساب.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/3aa41de486fa12454c3761e8e223442e.png',
      category: 'account',
      matchPrefixes: ['hypesquad_house_3'],
    },
    {
      id: 'legacy_username',
      titleAr: 'الاسم الكلاسيكي القديم (Legacy)',
      descriptionAr: 'للحسابات التي كانت تمتلك معرف #0000 قبل نظام الأسماء الجديد.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/6de6d34650760ba5551a79732e98ed60.png',
      category: 'account',
      matchPrefixes: ['legacy_username'],
    },
    {
      id: 'early_supporter',
      titleAr: 'الداعم المبكر (Early Supporter)',
      descriptionAr: 'شارة نادرة لمشتركي نيترو الأوائل قبل أكتوبر 2018.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/7060786766c9c840eb3019e725d2b358.png',
      category: 'nitro',
      matchPrefixes: ['early_supporter'],
    },
    {
      id: 'bug_hunter_level_1',
      titleAr: 'صائد الأخطاء (Bug Hunter L1/L2)',
      descriptionAr: 'تُمنح لمكتشفي الثغرات والأخطاء التقنية في ديسكورد.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/2717692c7dca7289b35297368a940dd0.png',
      category: 'developer',
      matchPrefixes: ['bug_hunter_level_1', 'bug_hunter_level_2'],
    },
    {
      id: 'verified_developer',
      titleAr: 'مطور بوتات مبكر موثق',
      descriptionAr: 'شارة نادرة لمطوري البوتات الموثقة في المرحلة الأولى.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/6bdc42827a38498929a4920da12695d9.png',
      category: 'developer',
      matchPrefixes: ['verified_developer'],
    },
    {
      id: 'certified_moderator',
      titleAr: 'مشرف خريج برنامج ديسكورد',
      descriptionAr: 'شارة برنامج المشرفين المعتمدين من ديسكورد.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/fee1624003e2fee35cb398e125dc479b.png',
      category: 'account',
      matchPrefixes: ['certified_moderator'],
    },
    {
      id: 'partner',
      titleAr: 'شريك ديسكورد (Partner)',
      descriptionAr: 'شارة أصحاب السيرفرات الشريكة رسمياً مع ديسكورد.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/3f9748e53446a137a052f3454e2de41e.png',
      category: 'account',
      matchPrefixes: ['partner'],
    },
    {
      id: 'staff',
      titleAr: 'فريق ديسكورد (Discord Staff)',
      descriptionAr: 'شارة الموظفين الرسميين في شركة Discord.',
      iconUrl: 'https://cdn.discordapp.com/badge-icons/5e74e9b61934fc1f67c65515d1f7e60d.png',
      category: 'account',
      matchPrefixes: ['staff'],
    },
  ];

  return catalog.map(({ matchPrefixes, unlockedOverride, ...item }) => ({
    ...item,
    unlocked:
      unlockedOverride !== undefined
        ? unlockedOverride
        : matchPrefixes.some((prefix) => hasPrefix(prefix)),
  }));
}

export function parseTimeToMinutes(hhmm: string | undefined | null): number | null {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const match = hhmm.trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function getTimePartsInTimezone(
  nowMs: number,
  timezone?: string
): { minutes: number; seconds: number; hhmm: string } {
  const tz = timezone && timezone.trim() ? timezone.trim() : 'Asia/Riyadh';
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(new Date(nowMs));
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    const minute = Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
    const second = Number(parts.find((p) => p.type === 'second')?.value ?? '0');
    return {
      minutes: hour * 60 + minute,
      seconds: second,
      hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    };
  } catch {
    const d = new Date(nowMs);
    const hour = d.getHours();
    const minute = d.getMinutes();
    return {
      minutes: hour * 60 + minute,
      seconds: d.getSeconds(),
      hhmm: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
    };
  }
}

export function isTimeInWindow(
  currentMinutes: number,
  startHHMM: string,
  endHHMM: string
): boolean {
  const start = parseTimeToMinutes(startHHMM);
  const end = parseTimeToMinutes(endHHMM);
  if (start === null || end === null) return false;
  if (start === end) return true; // 24h window
  if (start < end) {
    return currentMinutes >= start && currentMinutes < end;
  }
  // Crosses midnight (e.g., 22:00 -> 02:00)
  return currentMinutes >= start || currentMinutes < end;
}

export function getEffectiveDurationSeconds(item: ActivityItem): number | null {
  if (typeof item.durationSeconds === 'number' && Number.isFinite(item.durationSeconds) && item.durationSeconds > 0) {
    return Math.round(item.durationSeconds);
  }
  if (typeof item.durationMinutes === 'number' && Number.isFinite(item.durationMinutes) && item.durationMinutes > 0) {
    return Math.round(item.durationMinutes * 60);
  }
  if (item.activityType === 2 && Array.isArray(item.tracksQueue) && item.tracksQueue.length > 0) {
    const idx = Math.max(0, Math.min(item.tracksQueue.length - 1, item.currentQueueIndex ?? 0));
    const trackDur = item.tracksQueue[idx]?.durationSeconds;
    if (typeof trackDur === 'number' && Number.isFinite(trackDur) && trackDur > 0) {
      return Math.round(trackDur);
    }
  }
  if (item.activityType === 3 && Array.isArray(item.episodesQueue) && item.episodesQueue.length > 0) {
    const idx = Math.max(0, Math.min(item.episodesQueue.length - 1, item.currentQueueIndex ?? 0));
    const epDur = item.episodesQueue[idx]?.durationSeconds;
    if (typeof epDur === 'number' && Number.isFinite(epDur) && epDur > 0) {
      return Math.round(epDur);
    }
  }
  return null;
}

export function extractEpisodeNumberInt(raw: string | undefined | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const matches = raw.match(/\d+/g);
  if (!matches || matches.length === 0) return null;
  const last = Number(matches[matches.length - 1]);
  return Number.isFinite(last) && last > 0 ? last : null;
}

export function formatNextEpisodeLabel(
  currentLabel: string | undefined,
  seasonNumber: string | undefined,
  nextEpisodeNum: number
): string {
  const season = (seasonNumber || '').trim();
  const base = (currentLabel || '').trim();
  if (base && /\d+/.test(base)) {
    return base.replace(/(\d+)(?!.*\d)/, String(nextEpisodeNum));
  }
  if (season) {
    return `الموسم ${season} · الحلقة ${nextEpisodeNum}`;
  }
  return `الحلقة ${nextEpisodeNum}`;
}

export function advanceActivityQueueIfNeeded(
  item: ActivityItem,
  nowMs: number = Date.now(),
  fallbackStartMs: number = nowMs
): { updated: boolean; item: ActivityItem; logMessage?: string } {
  if (!item.enabled || !item.autoAdvanceQueue) {
    return { updated: false, item };
  }
  const effectiveDurationSec = getEffectiveDurationSeconds(item);
  if (!effectiveDurationSec || effectiveDurationSec <= 0) {
    return { updated: false, item };
  }
  const rawStartMs = item.startedAt ? Date.parse(item.startedAt) : fallbackStartMs;
  if (!Number.isFinite(rawStartMs)) {
    return { updated: false, item };
  }
  const durationMs = effectiveDurationSec * 1000;
  if (nowMs < rawStartMs + durationMs) {
    return { updated: false, item };
  }

  // Listening (2): advance through real track queue of same category/artist
  if (item.activityType === 2 && Array.isArray(item.tracksQueue) && item.tracksQueue.length > 0) {
    const curIdx = Math.max(0, item.currentQueueIndex ?? 0);
    const nextIdx = (curIdx + 1) % item.tracksQueue.length;
    const nextTrack = item.tracksQueue[nextIdx];
    if (!nextTrack) {
      return { updated: false, item };
    }
    const nextDurSec = Math.max(15, Math.round(nextTrack.durationSeconds || effectiveDurationSec));
    const nextItem: ActivityItem = {
      ...item,
      name: nextTrack.title.slice(0, 128),
      details: nextTrack.artist.slice(0, 128),
      stateText: (nextTrack.album || nextTrack.genre || item.stateText).slice(0, 128),
      imageUrl: nextTrack.coverUrl || item.imageUrl,
      imageText: `${nextTrack.title} - ${nextTrack.artist}`.slice(0, 128),
      button1Url: nextTrack.trackViewUrl || item.button1Url,
      durationSeconds: nextDurSec,
      durationMinutes: Math.max(1, Math.round(nextDurSec / 60)),
      startedAt: new Date(nowMs).toISOString(),
      currentQueueIndex: nextIdx,
    };
    return {
      updated: true,
      item: nextItem,
      logMessage: `انتقل الاستماع تلقائياً للأغنية التالية: ${nextTrack.title} — ${nextTrack.artist}`,
    };
  }

  // Watching (3): advance through real episodesQueue OR increment episode number
  if (item.activityType === 3) {
    if (Array.isArray(item.episodesQueue) && item.episodesQueue.length > 0) {
      const curIdx = Math.max(0, item.currentQueueIndex ?? 0);
      const nextIdx = curIdx + 1;
      if (nextIdx < item.episodesQueue.length) {
        const nextEp = item.episodesQueue[nextIdx];
        const nextDurSec = Math.max(60, Math.round(nextEp.durationSeconds || effectiveDurationSec));
        const epText = `الحلقة ${nextEp.episode}`;
        const nextItem: ActivityItem = {
          ...item,
          episodeNumber: epText,
          seasonNumber: String(nextEp.season),
          details: nextEp.title ? `الموسم ${nextEp.season} · ${nextEp.title}`.slice(0, 128) : `الموسم ${nextEp.season}`,
          button1Url: nextEp.url || item.button1Url,
          durationSeconds: nextDurSec,
          durationMinutes: Math.max(1, Math.round(nextDurSec / 60)),
          startedAt: new Date(nowMs).toISOString(),
          currentQueueIndex: nextIdx,
        };
        return {
          updated: true,
          item: nextItem,
          logMessage: `انتقلت المشاهدة تلقائياً إلى ${epText}${nextEp.title ? ` (${nextEp.title})` : ''} من ${item.name}`,
        };
      }
    }

    const currentEp = extractEpisodeNumberInt(item.episodeNumber);
    if (currentEp !== null) {
      const nextEp = currentEp + 1;
      const nextLabel = formatNextEpisodeLabel(item.episodeNumber, item.seasonNumber, nextEp);
      const nextItem: ActivityItem = {
        ...item,
        episodeNumber: nextLabel,
        startedAt: new Date(nowMs).toISOString(),
      };
      return {
        updated: true,
        item: nextItem,
        logMessage: `انتقلت المشاهدة تلقائياً إلى ${nextLabel} من ${item.name}`,
      };
    }
  }

  return { updated: false, item };
}

export function isActivityTimerExpired(
  item: ActivityItem,
  nowMs: number,
  fallbackStartMs: number = nowMs
): boolean {
  const mode = item.timerMode ?? 'countup_open';
  if (mode === 'countup_open') return false;
  if (item.autoStopOnTimerEnd === false) return false;
  if (item.autoAdvanceQueue && (item.activityType === 2 || item.activityType === 3)) {
    const hasQueueOrEp =
      (item.activityType === 2 && (item.tracksQueue?.length ?? 0) > 1) ||
      (item.activityType === 3 &&
        ((item.episodesQueue?.length ?? 0) > (item.currentQueueIndex ?? 0) + 1 ||
          extractEpisodeNumberInt(item.episodeNumber) !== null));
    if (hasQueueOrEp) return false;
  }

  const effectiveSec = getEffectiveDurationSeconds(item);
  if (!effectiveSec || effectiveSec <= 0) return false;

  const rawStartMs = item.startedAt ? Date.parse(item.startedAt) : fallbackStartMs;
  if (!Number.isFinite(rawStartMs)) return false;
  return nowMs >= rawStartMs + effectiveSec * 1000;
}

export function resolveActiveScheduledActivities(
  presence: PresenceConfig,
  nowMs: number = Date.now()
): ActivityItem[] {
  if (!presence.active || !Array.isArray(presence.activities)) {
    return [];
  }

  const fallbackStart = presence.startedAt ? Date.parse(presence.startedAt) : nowMs;
  const safeFallbackStart = Number.isFinite(fallbackStart) ? fallbackStart : nowMs;

  const eligible = presence.activities.filter(
    (item) =>
      Boolean(item && item.enabled && item.name.trim()) &&
      !isActivityTimerExpired(item, nowMs, safeFallbackStart)
  );
  if (eligible.length === 0) return [];

  if (presence.scheduleMode === 'simultaneous') {
    return eligible.slice(0, 5);
  }

  // Scheduled mode: strictly ONE active activity matching the current time range
  const { minutes } = getTimePartsInTimezone(nowMs, presence.timezone);
  const scheduledMatch = eligible.find((item) => {
    if (!item.scheduleEnabled) return true;
    return isTimeInWindow(minutes, item.startTime, item.endTime);
  });

  return scheduledMatch ? [scheduledMatch] : [];
}

export function computeActivityTimestamps(
  item: ActivityItem,
  nowMs: number,
  timezone?: string,
  fallbackStartMs: number = nowMs
): { start: number; end?: number } {
  const mode = item.timerMode ?? 'countup_open';
  const rawStartMs = item.startedAt ? Date.parse(item.startedAt) : fallbackStartMs;
  const baseStart = Number.isFinite(rawStartMs) ? rawStartMs : fallbackStartMs;

  // Open count-up OR bounded count-up (00:00 -> X min):
  // Discord renders a clean elapsed count-up clock whenever ONLY `start` is sent (no `end`).
  if (mode === 'countup_open' || mode === 'countup_limit') {
    return { start: baseStart };
  }

  const effectiveSec = getEffectiveDurationSeconds(item);
  if (effectiveSec && effectiveSec > 0) {
    const durationMs = effectiveSec * 1000;
    const startMin = parseTimeToMinutes(item.startTime);
    if (item.scheduleEnabled && startMin !== null && !item.startedAt) {
      const { minutes: curMin, seconds: curSec } = getTimePartsInTimezone(nowMs, timezone);
      let deltaMinutes = curMin - startMin;
      if (deltaMinutes < 0) deltaMinutes += 24 * 60;
      const elapsedMs = (deltaMinutes * 60 + curSec) * 1000;
      if (elapsedMs >= 0 && elapsedMs < durationMs) {
        const start = nowMs - elapsedMs;
        return { start, end: start + durationMs };
      }
    }
    return { start: baseStart, end: baseStart + durationMs };
  }

  return { start: baseStart };
}

export type ExternalAssetResolution =
  | string
  | { assetPath: string; appId?: string | null }
  | null;

export function allocateUniqueActivityAppId(
  preferredAppId: string | null | undefined,
  activityType: ActivityType,
  usedAppIds: Set<string>
): string {
  const candidates = [
    preferredAppId && validateSnowflake(preferredAppId) ? preferredAppId.trim() : null,
    DEFAULT_APP_ID_BY_ACTIVITY_TYPE[activityType],
    ...FALLBACK_DISCORD_RPC_APP_IDS,
  ].filter((id): id is string => Boolean(id));

  for (const candidate of candidates) {
    if (!usedAppIds.has(candidate)) {
      usedAppIds.add(candidate);
      return candidate;
    }
  }
  const fallback = DEFAULT_APP_ID_BY_ACTIVITY_TYPE[activityType] ?? FALLBACK_DISCORD_RPC_APP_IDS[0];
  usedAppIds.add(fallback);
  return fallback;
}

export function buildGatewayActivitiesPayload(
  presence: PresenceConfig,
  externalAssetResolver?: (appId: string, imageUrl: string) => ExternalAssetResolution,
  nowMs: number = Date.now()
) {
  if (!presence.active || !Array.isArray(presence.activities)) {
    return [];
  }

  const defaultStartMs = presence.startedAt ? Date.parse(presence.startedAt) : nowMs;
  const fallbackStart = Number.isFinite(defaultStartMs) ? defaultStartMs : nowMs;
  const activeItems = resolveActiveScheduledActivities(presence, nowMs);
  const result: Array<Record<string, unknown>> = [];
  const usedAppIds = new Set<string>();
  const customText = typeof presence.customStatusText === 'string' ? presence.customStatusText.trim().slice(0, 128) : '';
  const customEmoji = typeof presence.customStatusEmoji === 'string' ? presence.customStatusEmoji.trim().slice(0, 16) : '';
  if (customText || customEmoji) {
    const customActivity: Record<string, unknown> = {
      id: 'custom',
      name: 'Custom Status',
      type: 4,
    };
    if (customText) {
      customActivity.state = customText;
    }
    if (customEmoji) {
      customActivity.emoji = { name: customEmoji };
    }
    result.push(customActivity);
  }
  const isMultiActivity = activeItems.length + (customText || customEmoji ? 1 : 0) > 1;

  for (const item of activeItems) {
    if (!item || !item.enabled || !item.name.trim()) continue;

    const rawTimestamps = computeActivityTimestamps(
      item,
      nowMs,
      presence.timezone,
      fallbackStart
    );
    const startMs = Math.floor(rawTimestamps.start);
    const validEndMs =
      rawTimestamps.end !== undefined && Math.floor(rawTimestamps.end) > nowMs
        ? Math.floor(rawTimestamps.end)
        : undefined;
    const timestamps: { start: number; end?: number } = {
      start: startMs,
      ...(validEndMs !== undefined ? { end: validEndMs } : {}),
    };

    const activity: Record<string, unknown> = {
      id: `damnit-act-${item.activityType}`,
      name: item.name.trim().slice(0, 128),
      type: item.activityType,
      created_at: startMs,
      timestamps,
    };

    const preferredAppId =
      item.applicationId && validateSnowflake(item.applicationId)
        ? item.applicationId.trim()
        : null;

    let effectiveAppId: string | null =
      preferredAppId && !usedAppIds.has(preferredAppId) ? preferredAppId : null;

    if (item.activityType === 1) {
      const cleanUrl = sanitizeHttpUrl(item.streamUrl || '');
      activity.url =
        cleanUrl.startsWith('https://twitch.tv/') ||
        cleanUrl.startsWith('https://www.twitch.tv/') ||
        cleanUrl.startsWith('https://youtube.com/') ||
        cleanUrl.startsWith('https://www.youtube.com/')
          ? cleanUrl
          : 'https://twitch.tv/discord';
    }

    const episode = (item.episodeNumber || '').trim();
    const rawDetails = item.details.trim();
    const mergedDetails =
      item.activityType === 3 && episode
        ? rawDetails && !rawDetails.includes(episode)
          ? `${episode} · ${rawDetails}`
          : rawDetails || episode
        : rawDetails;

    if (mergedDetails) {
      activity.details = mergedDetails.slice(0, 128);
    }
    if (item.stateText.trim()) {
      activity.state = item.stateText.trim().slice(0, 128);
    }

    const lookupAppId = allocateUniqueActivityAppId(
      effectiveAppId,
      item.activityType,
      new Set(usedAppIds)
    );

    const rawImg = item.imageUrl.trim();
    if (rawImg) {
      let resolvedAsset: string | null = null;
      if (rawImg.startsWith('mp:')) {
        resolvedAsset = rawImg;
      } else if (externalAssetResolver) {
        const resolved = externalAssetResolver(lookupAppId, rawImg);
        if (typeof resolved === 'string') {
          resolvedAsset = resolved;
        } else if (resolved && typeof resolved === 'object' && resolved.assetPath) {
          resolvedAsset = resolved.assetPath;
          if (
            resolved.appId &&
            validateSnowflake(resolved.appId) &&
            !usedAppIds.has(resolved.appId.trim())
          ) {
            effectiveAppId = resolved.appId.trim();
          }
        }
      }
      if (resolvedAsset) {
        effectiveAppId = allocateUniqueActivityAppId(
          effectiveAppId ?? lookupAppId,
          item.activityType,
          usedAppIds
        );
        activity.assets = {
          large_image: resolvedAsset,
          ...(item.imageText.trim()
            ? { large_text: item.imageText.trim().slice(0, 128) }
            : {}),
        };
      }
    }

    // Discord Gateway supports up to 2 clickable buttons when application_id is present
    const buttons: string[] = [];
    const buttonUrls: string[] = [];
    const b1Url = sanitizeHttpUrl(item.button1Url || '');
    const b2Url = sanitizeHttpUrl(item.button2Url || '');
    if (b1Url) {
      const label1 =
        item.button1Label.trim() || getDefaultActivityButtonLabel(item.activityType, 1);
      buttons.push(label1.slice(0, 32));
      buttonUrls.push(b1Url);
    }
    if (b2Url) {
      const label2 =
        item.button2Label.trim() || getDefaultActivityButtonLabel(item.activityType, 2);
      buttons.push(label2.slice(0, 32));
      buttonUrls.push(b2Url);
    }
    if (buttons.length > 0) {
      if (!effectiveAppId || !usedAppIds.has(effectiveAppId)) {
        effectiveAppId = allocateUniqueActivityAppId(
          effectiveAppId ?? lookupAppId,
          item.activityType,
          usedAppIds
        );
      }
      activity.buttons = buttons;
      activity.metadata = { button_urls: buttonUrls };
    }

    // Whenever sending multiple concurrent activities, guarantee every activity carries a distinct application_id
    if (isMultiActivity && (!effectiveAppId || !usedAppIds.has(effectiveAppId))) {
      effectiveAppId = allocateUniqueActivityAppId(
        effectiveAppId ?? lookupAppId,
        item.activityType,
        usedAppIds
      );
    }

    if (effectiveAppId) {
      usedAppIds.add(effectiveAppId);
      activity.application_id = effectiveAppId;
    }

    result.push(activity);
    if (result.length >= 5) break;
  }

  return result;
}

export function filterDetectableGames(
  games: DetectableGame[],
  query: string,
  limit = 20
): DetectableGame[] {
  const q = query.trim().toLowerCase();
  if (!q) return games.slice(0, limit);
  const matches: DetectableGame[] = [];
  for (const game of games) {
    if (game.name.toLowerCase().includes(q)) {
      matches.push(game);
      if (matches.length >= limit) break;
    }
  }
  return matches;
}

export function computeStreamingBadgeState(totalHours: number): {
  tier: number;
  tierNameAr: string;
  nextTierHours: number;
  progressPercent: number;
} {
  const safeHours = Math.max(0, totalHours);
  let currentTier = 0;
  let currentName = 'بدون شارة بعد';
  let prevBoundary = 0;
  let nextTarget: number = STREAMING_BADGE_TIERS[0].hoursRequired;

  for (let i = 0; i < STREAMING_BADGE_TIERS.length; i++) {
    const milestone = STREAMING_BADGE_TIERS[i];
    if (safeHours >= milestone.hoursRequired) {
      currentTier = milestone.tier;
      currentName = milestone.nameAr;
      prevBoundary = milestone.hoursRequired;
      nextTarget =
        STREAMING_BADGE_TIERS[i + 1]?.hoursRequired ?? milestone.hoursRequired;
    } else {
      nextTarget = milestone.hoursRequired;
      break;
    }
  }

  if (currentTier === STREAMING_BADGE_TIERS[STREAMING_BADGE_TIERS.length - 1].tier) {
    return {
      tier: currentTier,
      tierNameAr: currentName,
      nextTierHours: nextTarget,
      progressPercent: 100,
    };
  }

  const span = Math.max(1, nextTarget - prevBoundary);
  const progressPercent = Math.min(
    100,
    Math.round(((safeHours - prevBoundary) / span) * 100)
  );

  return {
    tier: currentTier,
    tierNameAr: currentName,
    nextTierHours: nextTarget,
    progressPercent,
  };
}

export function tickVoiceSession(
  session: VoiceSessionState,
  config: VoiceAnchorConfig,
  deltaSeconds: number,
  nowIso: string,
  watcherConnected: boolean
): VoiceSessionState {
  if (!session.connected || deltaSeconds <= 0) {
    return session;
  }

  const watcherInRoom = config.watcherEnabled && watcherConnected && session.connected;
  const isStreaming = config.goLiveEnabled && session.accountInRoom;
  const viewerCount = isStreaming && watcherInRoom ? 1 : 0;

  const earningStreamTime = isStreaming && viewerCount >= 1;
  const nextStreamDuration = earningStreamTime
    ? session.streamDurationSeconds + deltaSeconds
    : session.streamDurationSeconds;
  const addedHours = earningStreamTime ? deltaSeconds / 3600 : 0;
  const nextTotalHours = Number((session.badgeHoursTotal + addedHours).toFixed(4));
  const badgeInfo = computeStreamingBadgeState(nextTotalHours);

  return {
    ...session,
    watcherInRoom,
    isStreaming,
    viewerCount,
    streamDurationSeconds: nextStreamDuration,
    badgeHoursTotal: nextTotalHours,
    badgeTier: badgeInfo.tier,
    lastHeartbeatAt: nowIso,
  };
}

export function decodeDiscordSnowflakeTimestamp(
  snowflakeId: string | null | undefined
): { createdAtIso: string; ageDays: number } | null {
  if (!snowflakeId || !validateSnowflake(snowflakeId)) return null;
  try {
    const DISCORD_EPOCH = 1420070400000n;
    const ms = Number((BigInt(snowflakeId.trim()) >> 22n) + DISCORD_EPOCH);
    if (!Number.isFinite(ms) || ms <= 0) return null;
    const ageDays = Math.max(0, Math.floor((Date.now() - ms) / 86_400_000));
    return {
      createdAtIso: new Date(ms).toISOString(),
      ageDays,
    };
  } catch {
    return null;
  }
}

export function advanceStatusRotatorIfNeeded(
  rotator: StatusRotatorConfig | undefined,
  nowMs: number = Date.now()
): { updated: boolean; rotator: StatusRotatorConfig | undefined; activeItem?: { emoji: string; text: string } } {
  if (!rotator || !rotator.enabled || !Array.isArray(rotator.items)) {
    return { updated: false, rotator };
  }
  const validItems = rotator.items.filter(
    (item) => Boolean(item && (item.text.trim() || item.emoji.trim()))
  );
  if (validItems.length === 0) {
    return { updated: false, rotator };
  }
  const intervalMs = Math.max(20, Math.min(3600, Math.round(rotator.intervalSeconds || 60))) * 1000;
  const lastMs = rotator.lastRotatedAt ? Date.parse(rotator.lastRotatedAt) : 0;
  if (Number.isFinite(lastMs) && lastMs > 0 && nowMs < lastMs + intervalMs) {
    return { updated: false, rotator };
  }
  const nextIndex = lastMs > 0 ? (rotator.currentIndex + 1) % validItems.length : Math.max(0, rotator.currentIndex % validItems.length);
  const chosen = validItems[nextIndex] ?? validItems[0];
  return {
    updated: true,
    rotator: {
      ...rotator,
      currentIndex: nextIndex,
      lastRotatedAt: new Date(nowMs).toISOString(),
    },
    activeItem: {
      emoji: chosen.emoji.trim().slice(0, 16),
      text: chosen.text.trim().slice(0, 128),
    },
  };
}

export function resolveAccountRole(
  accountId: string,
  primaryAccountId: string | null | undefined,
  accountIds: string[]
): 'primary' | 'secondary' {
  if (primaryAccountId && accountIds.includes(primaryAccountId)) {
    return accountId === primaryAccountId ? 'primary' : 'secondary';
  }
  return accountIds[0] === accountId ? 'primary' : 'secondary';
}

export function getNextPrimaryAccountId(
  currentPrimaryId: string | null | undefined,
  accountIds: string[]
): string | null {
  if (accountIds.length === 0) return null;
  if (currentPrimaryId && accountIds.includes(currentPrimaryId)) {
    return currentPrimaryId;
  }
  return accountIds[0];
}

export function computeRateLimitBackoffMs(
  remainingHeader: string | null | undefined,
  resetAfterHeader: string | null | undefined,
  retryAfterSeconds?: number | null
): number {
  if (typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    return Math.min(300_000, Math.max(5_000, Math.ceil((retryAfterSeconds + 2) * 1000)));
  }
  const rem = remainingHeader !== null && remainingHeader !== undefined ? Number(remainingHeader) : NaN;
  const resetSec = resetAfterHeader !== null && resetAfterHeader !== undefined ? Number(resetAfterHeader) : NaN;
  if (Number.isFinite(rem) && rem <= 0 && Number.isFinite(resetSec) && resetSec > 0) {
    return Math.min(120_000, Math.max(1_200, Math.ceil((resetSec + 0.6) * 1000)));
  }
  return 0;
}

export function createInitialEngineState(): AppEngineState {
  return {
    accounts: [],
    selectedAccountId: null,
    primaryAccountId: null,
    bot: {
      connected: false,
      username: null,
      gatewayStatus: 'disconnected',
      guilds: [],
    },
    voiceConfig: {
      guildId: '',
      guildName: 'لم يتم الاختيار',
      channelId: '',
      channelName: 'لم يتم الاختيار',
      selfMute: true,
      selfDeaf: true,
      autoReconnect: true,
      goLiveEnabled: true,
      watcherEnabled: true,
      streamQuality: '720p30',
      watchStreamAccountIds: [],
    },
    accountVoiceConfigs: {},
    voiceSession: {
      connected: false,
      accountInRoom: false,
      watcherInRoom: false,
      isStreaming: false,
      viewerCount: 0,
      streamDurationSeconds: 0,
      badgeHoursTotal: 0,
      badgeTier: 0,
      reconnectCount: 0,
      lastHeartbeatAt: null,
    },
    presence: createDefaultPresenceConfig(),
    accountPresences: {},
    statusRotator: {
      enabled: false,
      intervalSeconds: 600,
      currentIndex: 0,
      lastRotatedAt: null,
      items: [
        { id: 'rot-1', emoji: '🔥', text: 'متصل 24/7 على ديميت' },
        { id: 'rot-2', emoji: '⚡', text: 'إنجاز مهام ديسكورد تلقائياً' },
      ],
    },
    alertConfig: {
      webhookUrl: '',
      notifyOnQuestComplete: true,
      notifyOnNewQuest: false,
      notifyOnVoiceDrop: true,
      notifyOnReconnect: false,
    },
    scheduledMessages: [],
    uptimeInfo: {
      startedAt: new Date().toISOString(),
      publicOrigin: null,
      lastSelfPingAt: null,
    },
    safeQuestMode: true,
    autoSolveNewQuests: false,
    includeDesktopPlayInAutoSolve: false,
    lastAutoQuestScanAt: null,
    nextAutoQuestScanAt: null,
    security: {
      vaultEncrypted: true,
      cipherSuite: 'AES-256-GCM',
      savedAccountsCount: 0,
      savedBotToken: false,
      lastSavedAt: null,
      keepAlive247Active: true,
    },
    logs: [
      {
        id: 'init-1',
        timestamp: new Date().toISOString(),
        source: 'quests',
        message: 'أضف حساب ديسكورد واحد أو أكثر لجلب المهام الحقيقية والتحكم بها بأمان.',
        level: 'info',
      },
    ],
  };
}

export function parseDiscordInviteCode(rawInput: string): string | null {
  if (!rawInput || typeof rawInput !== 'string') return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const bareMatch = trimmed.match(/^[A-Za-z0-9-]{2,64}$/);
  if (bareMatch) return bareMatch[0];

  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const url = new URL(withProto);
    const host = url.hostname.toLowerCase();
    if (
      host === 'discord.gg' ||
      host === 'www.discord.gg' ||
      host === 'discord.com' ||
      host === 'www.discord.com' ||
      host === 'discordapp.com'
    ) {
      const segments = url.pathname
        .split('/')
        .map((s) => s.trim())
        .filter(Boolean);
      const code =
        host.endsWith('discord.gg')
          ? segments[0]
          : segments[0] === 'invite'
            ? segments[1]
            : undefined;
      if (code && /^[A-Za-z0-9-]{2,64}$/.test(code)) {
        return code;
      }
    }
  } catch {
    // Fallback regex below
  }

  const fallbackMatch = trimmed.match(/(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)([A-Za-z0-9-]{2,64})/i);
  return fallbackMatch ? fallbackMatch[1] : null;
}

export function getNextScheduledMessageRun(
  task: ScheduledMessageTask,
  nowMs: number = Date.now()
): { due: boolean; nextRunIso: string } {
  const safeMinutes = Math.max(5, Math.min(1440, Math.round(Number(task.intervalMinutes) || 60)));
  const intervalMs = safeMinutes * 60 * 1000;
  if (!task.enabled || !task.content.trim()) {
    return { due: false, nextRunIso: new Date(nowMs + intervalMs).toISOString() };
  }
  const lastMs = task.lastSentAt ? Date.parse(task.lastSentAt) : Number.NaN;
  if (!Number.isFinite(lastMs)) {
    return { due: true, nextRunIso: new Date(nowMs).toISOString() };
  }
  const targetMs = lastMs + intervalMs;
  return {
    due: nowMs >= targetMs,
    nextRunIso: new Date(Math.max(nowMs, targetMs)).toISOString(),
  };
}

export function advanceScheduledMessageTask(
  task: ScheduledMessageTask,
  sentOk: boolean,
  errorMsg: string | null = null,
  nowMs: number = Date.now()
): ScheduledMessageTask {
  return {
    ...task,
    lastSentAt: new Date(nowMs).toISOString(),
    sentCount: sentOk ? (Number(task.sentCount) || 0) + 1 : Number(task.sentCount) || 0,
    lastError: sentOk ? null : errorMsg || 'تعذر الإرسال في هذه الدورة',
  };
}

