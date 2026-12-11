import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGatewayActivitiesPayload,
  computeActivityTimestamps,
  computeGamingAndStreamingSummary,
  computeStreamingBadgeState,
  createDefaultActivityItem,
  createInitialEngineState,
  decodeDiscordPublicFlagsBadges,
  deriveAdditionalDiscordBadges,
  FALLBACK_DISCORD_RPC_APP_IDS,
  filterDetectableGames,
  formatDuration,
  getDefaultActivityButtonLabel,
  getDiscordAchievementCatalog,
  isActivityTimerExpired,
  isPlayQuestType,
  parseDiscordQuestsResponse,
  resolveActiveScheduledActivities,
  sanitizeHttpUrl,
  startAllIncompleteQuests,
  tickVoiceSession,
  validateDiscordTokenFormat,
  validateSnowflake,
} from './questEngine';
import { generateDecoratedNames, PROFILE_PRESET_IDEAS } from './nameDecorator';
import { buildZipBytes } from './zipBuilder';
import { generateJavaHostFiles } from './javaHostGenerator';

test('initial state starts empty, safeQuestMode & autoSolveNewQuests enabled, simultaneous presence mode default, and 5 presence slots ready', () => {
  const initial = createInitialEngineState();
  assert.equal(initial.accounts.length, 0);
  assert.equal(initial.safeQuestMode, true);
  assert.equal(initial.autoSolveNewQuests, true);
  assert.equal(initial.presence.scheduleMode, 'simultaneous');
  assert.equal(initial.presence.activities.length, 5);
});

test('parseDiscordQuestsResponse handles shapes, resolves real Discord CDN images, and hides expired quests', () => {
  const fixedNow = Date.parse('2026-12-10T12:00:00Z');
  const parsed = parseDiscordQuestsResponse(
    {
      quests: [
        {
          id: '1310482910482910001',
          config: {
            application: { id: '998877665544332211', name: 'VALORANT', icon: 'valicon123' },
            assets: { hero: 'quests/1310482910482910001/hero_banner.jpg', game_tile: 'tile_hash' },
            messages: { quest_name: 'VALORANT Quest', game_title: 'VALORANT' },
            expires_at: '2026-12-20T00:00:00Z',
            task_config_v2: { tasks: { PLAY_ON_DESKTOP: { target: 900 } } },
          },
          user_status: { enrolled_at: null, completed_at: null, progress: {} },
        },
        {
          id: '1310482910482910002',
          config: {
            messages: { quest_name: 'Video Quest', game_title: 'Arcane' },
            expires_at: '2026-12-25T00:00:00Z',
            task_config_v2: { tasks: [{ type: 'WATCH_VIDEO', target: 180 }] },
          },
          user_status: {
            enrolled_at: '2026-12-01T00:00:00Z',
            completed_at: '2026-12-01T00:05:00Z',
            progress: { WATCH_VIDEO: { value: 180 } },
          },
        },
        {
          id: '1310482910482910003',
          config: {
            messages: { quest_name: 'Very Old Expired Incomplete Quest' },
            expires_at: '2025-01-15T00:00:00Z',
            task_config_v2: { tasks: { PLAY_ON_DESKTOP: { target: 900 } } },
          },
          user_status: { enrolled_at: null, completed_at: null, progress: {} },
        },
        {
          id: '1310482910482910004',
          config: {
            messages: { quest_name: 'Very Old Expired Completed Quest' },
            expires_at: '2025-02-01T00:00:00Z',
            task_config_v2: { tasks: { PLAY_ON_DESKTOP: { target: 900 } } },
          },
          user_status: { completed_at: '2025-01-25T00:00:00Z' },
        },
      ],
    },
    new Set(),
    fixedNow
  );

  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].status, 'available');
  assert.equal(parsed[0].enrolled, false);
  assert.equal(
    parsed[0].coverImage,
    'https://cdn.discordapp.com/quests/1310482910482910001/hero_banner.jpg'
  );
  assert.equal(
    parsed[0].gameTileUrl,
    'https://cdn.discordapp.com/quests/1310482910482910001/tile_hash.jpg'
  );
  assert.equal(parsed[1].type, 'WATCH_VIDEO');
  assert.equal(parsed[1].status, 'completed');
});

test('parseDiscordQuestsResponse preserves ACHIEVEMENT_IN_GAME and fallback progress keys', () => {
  const parsed = parseDiscordQuestsResponse({
    quests: [
      {
        id: '1310482910482919999',
        config: {
          messages: { quest_name: 'Achievement Run', game_title: 'Apex' },
          expires_at: '2026-12-30T00:00:00Z',
          task_config: { tasks: { ACHIEVEMENT_IN_GAME: { target: 600 } } },
        },
        user_status: {
          enrolled_at: '2026-12-02T00:00:00Z',
          progress: { ACHIEVEMENT_IN_ACTIVITY: { value: 240 } },
        },
      },
    ],
  });

  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].type, 'ACHIEVEMENT_IN_GAME');
  assert.equal(parsed[0].progressSeconds, 240);
});

test('excludePlayQuests completely hides PLAY_ON_DESKTOP, PLAY_ACTIVITY, and ACHIEVEMENT quests while keeping WATCH_VIDEO and STREAM_ON_DESKTOP', () => {
  const fixedNow = Date.parse('2026-12-10T12:00:00Z');
  const filtered = parseDiscordQuestsResponse(
    [
      {
        id: '1310482910482910001',
        config: {
          messages: { quest_name: 'Desktop Play Only' },
          expires_at: '2026-12-20T00:00:00Z',
          task_config_v2: { tasks: { PLAY_ON_DESKTOP: { target: 900 } } },
        },
        user_status: null,
      },
      {
        id: '1310482910482910002',
        config: {
          messages: { quest_name: 'Activity Achievement Only' },
          expires_at: '2026-12-20T00:00:00Z',
          task_config_v2: { tasks: { ACHIEVEMENT_IN_ACTIVITY: { target: 300 } } },
        },
        user_status: null,
      },
      {
        id: '1310482910482910003',
        config: {
          messages: { quest_name: 'Hybrid Watch or Play' },
          expires_at: '2026-12-20T00:00:00Z',
          task_config_v2: {
            tasks: {
              PLAY_ON_DESKTOP: { target: 900 },
              WATCH_VIDEO: { target: 180 },
            },
          },
        },
        user_status: null,
      },
      {
        id: '1310482910482910004',
        config: {
          messages: { quest_name: 'Voice Stream Quest' },
          expires_at: '2026-12-20T00:00:00Z',
          task_config_v2: { tasks: { STREAM_ON_DESKTOP: { target: 900 } } },
        },
        user_status: null,
      },
    ],
    new Set(),
    fixedNow,
    { excludePlayQuests: true }
  );

  assert.equal(filtered.length, 2);
  assert.equal(filtered[0].id, '1310482910482910003');
  assert.equal(filtered[0].type, 'WATCH_VIDEO');
  assert.equal(filtered[1].type, 'STREAM_ON_DESKTOP');
  assert.equal(isPlayQuestType('PLAY_ON_DESKTOP'), true);
  assert.equal(isPlayQuestType('WATCH_VIDEO'), false);
});

test('startAllIncompleteQuests starts only first eligible non-play quest when safeMode=true', () => {
  const quests = parseDiscordQuestsResponse([
    {
      id: '1310482910482910001',
      config: { messages: { quest_name: 'Q1 Play' }, task_config_v2: { tasks: { PLAY_ON_DESKTOP: { target: 900 } } } },
      user_status: null,
    },
    {
      id: '1310482910482910002',
      config: { messages: { quest_name: 'Q2 Video' }, task_config_v2: { tasks: { WATCH_VIDEO: { target: 60 } } } },
      user_status: null,
    },
    {
      id: '1310482910482910003',
      config: { messages: { quest_name: 'Q3 Stream' }, task_config_v2: { tasks: { STREAM_ON_DESKTOP: { target: 60 } } } },
      user_status: null,
    },
  ]);

  const safeStarted = startAllIncompleteQuests(quests, true);
  assert.equal(safeStarted[0].status, 'available');
  assert.equal(safeStarted[1].status, 'running');
  assert.equal(safeStarted[2].status, 'available');
});

test('buildGatewayActivitiesPayload assigns unique application_ids, supports URL-only link buttons, and resolves images across simultaneous non-music activities', () => {
  const base = createInitialEngineState().presence;
  const stacked = buildGatewayActivitiesPayload(
    {
      ...base,
      active: true,
      scheduleMode: 'simultaneous',
      activities: [
        createDefaultActivityItem(0, {
          enabled: true,
          name: 'VALORANT',
          imageUrl: 'https://example.com/val.jpg',
          button1Label: 'Join Lobby',
          button1Url: 'https://discord.gg/test',
        }),
        createDefaultActivityItem(2, {
          enabled: true,
          name: 'Fairuz',
          details: 'Kifak Inta',
          stateText: 'Morning Vibes',
          imageUrl: 'https://example.com/song.jpg',
          button1Label: 'Listen',
          button1Url: 'https://music.apple.com/song',
        }),
        createDefaultActivityItem(3, {
          enabled: true,
          name: 'Attack on Titan',
          details: 'Episode 12',
          imageUrl: 'https://example.com/aot.jpg',
          button1Label: '',
          button1Url: 'https://example.com/aot',
        }),
        createDefaultActivityItem(1, {
          enabled: true,
          name: 'Live Stream',
          streamUrl: 'https://twitch.tv/nujuz',
          imageUrl: 'https://example.com/live.jpg',
          button1Label: '',
          button1Url: 'https://twitch.tv/nujuz',
        }),
        createDefaultActivityItem(5, {
          enabled: true,
          name: 'Champions Cup',
          imageUrl: 'https://example.com/cup.jpg',
          button1Url: 'https://example.com/cup',
        }),
      ],
    },
    (appId, url) => ({
      assetPath: `mp:external/${url.split('/').pop()}`,
      appId: appId || FALLBACK_DISCORD_RPC_APP_IDS[0],
    })
  );

  assert.equal(stacked.length, 5);
  const appIds = stacked.map((a) => String(a.application_id));
  assert.equal(new Set(appIds).size, 5, 'Every simultaneous activity must have a unique application_id');

  assert.equal(stacked[0].type, 0);
  assert.deepEqual(stacked[0].buttons, ['Join Lobby']);
  assert.deepEqual(stacked[0].assets, { large_image: 'mp:external/val.jpg' });

  assert.equal(stacked[1].type, 2);
  assert.deepEqual(stacked[1].assets, { large_image: 'mp:external/song.jpg' });
  assert.deepEqual(stacked[1].buttons, ['Listen']);

  // Watching, Streaming, and Competing all preserve assets AND auto-labeled clickable buttons when URL is supplied
  assert.equal(stacked[2].type, 3);
  assert.deepEqual(stacked[2].assets, { large_image: 'mp:external/aot.jpg' });
  assert.deepEqual(stacked[2].buttons, [getDefaultActivityButtonLabel(3, 1)]);

  assert.equal(stacked[3].type, 1);
  assert.equal(stacked[3].url, 'https://twitch.tv/nujuz');
  assert.deepEqual(stacked[3].assets, { large_image: 'mp:external/live.jpg' });
  assert.deepEqual(stacked[3].buttons, [getDefaultActivityButtonLabel(1, 1)]);

  assert.equal(stacked[4].type, 5);
  assert.deepEqual(stacked[4].assets, { large_image: 'mp:external/cup.jpg' });
  assert.deepEqual(stacked[4].buttons, [getDefaultActivityButtonLabel(5, 1)]);
});

test('decodeDiscordPublicFlagsBadges, deriveAdditionalDiscordBadges, and getDiscordAchievementCatalog cover all badges & achievements', () => {
  const badges = decodeDiscordPublicFlagsBadges((1 << 6) | (1 << 22), 2);
  assert.equal(badges.some((b) => b.id === 'hypesquad_house_1'), true);
  assert.equal(badges.some((b) => b.id === 'active_developer'), true);
  assert.equal(badges.some((b) => b.id === 'premium'), true);

  const extra = deriveAdditionalDiscordBadges({
    premiumSince: '2024-01-01T00:00:00Z',
    premiumGuildSince: '2025-01-01T00:00:00Z',
    legacyUsername: 'user#1234',
    completedQuestsCount: 2,
  });
  assert.equal(extra.some((b) => b.id.startsWith('premium_tenure')), true);
  assert.equal(extra.some((b) => b.id.startsWith('guild_booster')), true);
  assert.equal(extra.some((b) => b.id === 'legacy_username'), true);
  assert.equal(extra.some((b) => b.id === 'quest_completed'), true);

  const streamingSession = {
    ...createInitialEngineState().voiceSession,
    badgeHoursTotal: 12,
    badgeTier: 1,
  };
  const sampleQuests = parseDiscordQuestsResponse([
    {
      id: '1310482910482918881',
      config: {
        messages: { quest_name: 'Play Quest' },
        task_config_v2: { tasks: { PLAY_ON_DESKTOP: { target: 1800 } } },
      },
      user_status: { completed_at: '2026-12-01T00:30:00Z' },
    },
    {
      id: '1310482910482918882',
      config: {
        messages: { quest_name: 'Stream Quest' },
        task_config_v2: { tasks: { STREAM_ON_DESKTOP: { target: 1800 } } },
      },
      user_status: { completed_at: '2026-12-02T00:30:00Z' },
    },
  ]);

  const gSummary = computeGamingAndStreamingSummary(sampleQuests, streamingSession);
  assert.equal(gSummary.streamingTier, 1);
  assert.equal(gSummary.completedPlayQuests, 1);
  assert.equal(gSummary.completedStreamQuests, 1);
  assert.equal(gSummary.gamingHoursTotal, 1);

  const catalog = getDiscordAchievementCatalog([...badges, ...extra], sampleQuests, streamingSession);
  assert.ok(catalog.length >= 16);
  assert.equal(catalog.find((c) => c.id === 'quest_completed')?.unlocked, true);
  assert.equal(catalog.find((c) => c.id === 'active_developer')?.unlocked, true);
  assert.equal(catalog.find((c) => c.id === 'streaming_badge')?.unlocked, true);
  assert.equal(catalog.find((c) => c.id === 'gaming_hours_badge')?.unlocked, true);
  assert.equal(catalog.find((c) => c.id === 'stream_quests_badge')?.unlocked, true);
  assert.equal(catalog.find((c) => c.id === 'staff')?.unlocked, false);

  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeHttpUrl('/api/media/abc123.png'), '/api/media/abc123.png');
  assert.equal(sanitizeHttpUrl('https://discord.com/app'), 'https://discord.com/app');

  const variants = generateDecoratedNames('Nujuz');
  assert.ok(variants.length >= 8);
  assert.ok(PROFILE_PRESET_IDEAS.length >= 20);
  assert.ok(
    PROFILE_PRESET_IDEAS.every(
      (p) => p.avatarUrl && p.bannerUrl && p.sourceName && p.activities.length > 0
    )
  );

  const init = createInitialEngineState();
  const javaFiles = generateJavaHostFiles(init.voiceConfig, init.presence);
  assert.equal(javaFiles.some((f) => f.path.endsWith('Main.java')), true);
  assert.equal(javaFiles.some((f) => f.path === 'pom.xml'), true);

  const zipBytes = buildZipBytes(javaFiles);
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);
});

test('filterDetectableGames, validateSnowflake, validateDiscordTokenFormat, tickVoiceSession, and formatDuration work cleanly', () => {
  assert.equal(filterDetectableGames([{ id: '1', name: 'Minecraft' }], 'mine').length, 1);
  assert.equal(validateSnowflake('1184920384719204352'), true);
  assert.equal(validateDiscordTokenFormat('MTEw.Gk9x.abcdef123456', 'user').valid, true);
  assert.equal(computeStreamingBadgeState(20).tier, 2);
  assert.equal(formatDuration(3661), '01:01:01');

  const init = createInitialEngineState();
  const v = tickVoiceSession(
    { ...init.voiceSession, connected: true, accountInRoom: true },
    { ...init.voiceConfig, goLiveEnabled: true, watcherEnabled: true },
    1800,
    '2026-12-10T12:00:00.000Z',
    true
  );
  assert.equal(v.viewerCount, 1);
  assert.equal(v.badgeHoursTotal, 0.5);
});

test('resolveActiveScheduledActivities shows strictly one activity per time window including cross-midnight, watching episodes, and duration timestamps', () => {
  const base = createInitialEngineState().presence;
  const scheduledPresence = {
    ...base,
    active: true,
    scheduleMode: 'scheduled' as const,
    timezone: 'UTC',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        scheduleEnabled: true,
        startTime: '14:00',
        endTime: '16:00',
        name: 'League of Legends',
        timerMode: 'countup_open',
      }),
      createDefaultActivityItem(3, {
        enabled: true,
        scheduleEnabled: true,
        startTime: '18:00',
        endTime: '19:00',
        name: 'Attack on Titan',
        episodeNumber: 'الحلقة 12',
        details: 'الموسم الأخير',
        durationMinutes: 24,
        timerMode: 'countdown',
      }),
      createDefaultActivityItem(5, {
        enabled: true,
        scheduleEnabled: true,
        startTime: '22:00',
        endTime: '02:00',
        name: 'Valorant Champions',
        durationMinutes: 60,
        timerMode: 'countup_limit',
      }),
    ],
  };

  // At 14:30 UTC -> ONLY League of Legends (Playing) with count-up (no end timestamp)
  const slot1 = resolveActiveScheduledActivities(
    scheduledPresence,
    Date.parse('2026-12-10T14:30:00Z')
  );
  assert.equal(slot1.length, 1);
  assert.equal(slot1[0].name, 'League of Legends');
  const openCountupTs = computeActivityTimestamps(
    scheduledPresence.activities[0],
    Date.parse('2026-12-10T14:30:00Z'),
    'UTC'
  );
  assert.equal(openCountupTs.end, undefined);

  // At 18:10 UTC -> ONLY Attack on Titan (Watching), with episode merged & countdown end timestamp
  const watchNowMs = Date.parse('2026-12-10T18:10:00Z');
  const watchPayload = buildGatewayActivitiesPayload(scheduledPresence, undefined, watchNowMs);
  assert.equal(watchPayload.length, 1);
  assert.equal(watchPayload[0].type, 3);
  assert.equal(watchPayload[0].details, 'الحلقة 12 · الموسم الأخير');
  const ts = computeActivityTimestamps(scheduledPresence.activities[1], watchNowMs, 'UTC');
  assert.equal(ts.end! - ts.start, 24 * 60 * 1000);

  // Bounded count-up (00:00 -> 10 min) sends only `start`, and expires after 10 minutes
  const boundedItem = createDefaultActivityItem(0, {
    enabled: true,
    name: 'Elden Ring',
    timerMode: 'countup_limit',
    durationMinutes: 10,
    startedAt: '2026-12-10T10:00:00Z',
    autoStopOnTimerEnd: true,
  });
  const boundedTs = computeActivityTimestamps(
    boundedItem,
    Date.parse('2026-12-10T10:04:00Z'),
    'UTC'
  );
  assert.equal(boundedTs.end, undefined);
  assert.equal(
    isActivityTimerExpired(boundedItem, Date.parse('2026-12-10T10:09:59Z')),
    false
  );
  assert.equal(
    isActivityTimerExpired(boundedItem, Date.parse('2026-12-10T10:10:01Z')),
    true
  );

  // At 00:30 UTC -> ONLY cross-midnight Competing activity
  const slotCrossMidnight = resolveActiveScheduledActivities(
    scheduledPresence,
    Date.parse('2026-12-11T00:30:00Z')
  );
  assert.equal(slotCrossMidnight.length, 1);
  assert.equal(slotCrossMidnight[0].name, 'Valorant Champions');

  // At 10:00 UTC -> Outside all windows -> 0 active activities
  const slotOutside = resolveActiveScheduledActivities(
    scheduledPresence,
    Date.parse('2026-12-10T10:00:00Z')
  );
  assert.equal(slotOutside.length, 0);
});
