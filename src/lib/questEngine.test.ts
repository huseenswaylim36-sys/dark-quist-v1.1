import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  advanceActivityQueueIfNeeded,
  advanceScheduledMessageTask,
  advanceStatusRotatorIfNeeded,
  buildGatewayActivitiesPayload,
  computeActivityTimestamps,
  computeGamingAndStreamingSummary,
  computeRateLimitBackoffMs,
  computeStreamingBadgeState,
  createDefaultActivityItem,
  createDefaultPresenceConfig,
  createInitialEngineState,
  decodeDiscordPublicFlagsBadges,
  decodeDiscordSnowflakeTimestamp,
  deriveAdditionalDiscordBadges,
  FALLBACK_DISCORD_RPC_APP_IDS,
  filterDetectableGames,
  formatDuration,
  getDefaultActivityButtonLabel,
  getDiscordAchievementCatalog,
  getEffectiveDurationSeconds,
  getNextPrimaryAccountId,
  getNextScheduledMessageRun,
  isActivityTimerExpired,
  isDesktopPlayQuestType,
  isEmbeddedActivityQuestType,
  isPlayQuestType,
  isQuestAutoSolveEligible,
  parseDiscordInviteCode,
  parseDiscordQuestsResponse,
  pickNextEligibleAutoQuest,
  pickRunningQuestActivityForPresence,
  resolveAccountEffectivePresence,
  resolveAccountRole,
  resolveActiveScheduledActivities,
  sanitizeHttpUrl,
  startAllIncompleteQuests,
  tickVoiceSession,
  validateDiscordTokenFormat,
  validateSnowflake,
} from './questEngine';
import {
  generateDecoratedNames,
  generateUnlimitedProfilePresets,
  PROFILE_PRESET_IDEAS,
} from './nameDecorator';
import { buildZipBytes } from './zipBuilder';
import {
  buildProfileBackupScopeKey,
  clearOwnerVaultTokens,
  getOwnerVaultMeta,
  getWorkspaceFilePath,
  listSavedOwnerWorkspaces,
  loadEncryptedOAuthSessions,
  loadLastPublicOrigin,
  loadOwnerAccountTokens,
  loadOwnerBotToken,
  loadOwnerPreferences,
  loadProfileBackupsForOwnerAccount,
  loadUploadedMediaFromDisk,
  removeLegacyGlobalPreferencesFile,
  removeOwnerAccountToken,
  saveEncryptedOAuthSessions,
  saveLastPublicOrigin,
  saveOwnerAccountToken,
  saveOwnerBotToken,
  saveOwnerPreferences,
  saveProfileBackupsForOwnerAccount,
  saveUploadedMediaToDisk,
} from '../../server/workspaceStore';

test('initial state starts empty, safeQuestMode enabled & autoSolveNewQuests opt-in, simultaneous presence mode default, and 5 presence slots ready', () => {
  const initial = createInitialEngineState();
  assert.equal(initial.accounts.length, 0);
  assert.equal(initial.safeQuestMode, true);
  assert.equal(initial.autoSolveNewQuests, false);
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

test('excludePlayQuests hides desktop play quests (PLAY_ON_DESKTOP) while keeping PLAY_ACTIVITY, ACHIEVEMENT_IN_ACTIVITY, WATCH_VIDEO, and STREAM_ON_DESKTOP', () => {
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

  assert.equal(filtered.length, 3);
  assert.equal(filtered[0].id, '1310482910482910002');
  assert.equal(filtered[0].type, 'ACHIEVEMENT_IN_ACTIVITY');
  assert.equal(filtered[1].type, 'WATCH_VIDEO');
  assert.equal(filtered[2].type, 'STREAM_ON_DESKTOP');
  assert.equal(isPlayQuestType('PLAY_ON_DESKTOP'), true);
  assert.equal(isPlayQuestType('PLAY_ACTIVITY'), false);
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

  const unlimitedBatchA = generateUnlimitedProfilePresets(0, 'all', 8);
  const unlimitedBatchB = generateUnlimitedProfilePresets(1, 'anime', 6);
  assert.equal(unlimitedBatchA.length, 8);
  assert.equal(unlimitedBatchB.length, 6);
  assert.notEqual(unlimitedBatchA[0].id, unlimitedBatchB[0].id);
  assert.ok(unlimitedBatchB.every((p) => p.categoryId === 'anime' && p.avatarUrl && p.bannerUrl));

  const zipBytes = buildZipBytes([
    { path: 'damnit-config.json', content: JSON.stringify({ ok: true }) },
    { path: 'README.txt', content: 'Damnit Archive' },
  ]);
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

test('embedded Discord activity quests (PLAY_ACTIVITY & ACHIEVEMENT_IN_ACTIVITY) take priority over PLAY_ON_DESKTOP and auto-solve by default', () => {
  const fixedNow = Date.parse('2026-12-10T12:00:00Z');
  const quests = parseDiscordQuestsResponse(
    [
      {
        id: '1310482910482920001',
        config: {
          messages: { quest_name: 'Discord Activity Game', game_title: 'Putt Party' },
          expires_at: '2026-12-25T00:00:00Z',
          task_config_v2: {
            tasks: {
              PLAY_ON_DESKTOP: { target: 900 },
              PLAY_ACTIVITY: { target: 300 },
            },
          },
        },
        user_status: null,
      },
      {
        id: '1310482910482920002',
        config: {
          messages: { quest_name: 'Activity Achievement', game_title: 'Poker Night' },
          expires_at: '2026-12-25T00:00:00Z',
          task_config_v2: {
            tasks: {
              ACHIEVEMENT_IN_ACTIVITY: { target: 180 },
            },
          },
        },
        user_status: null,
      },
      {
        id: '1310482910482920003',
        config: {
          messages: { quest_name: 'Desktop Only 15m', game_title: 'Desktop Game' },
          expires_at: '2026-12-25T00:00:00Z',
          task_config_v2: {
            tasks: {
              PLAY_ON_DESKTOP: { target: 900 },
            },
          },
        },
        user_status: null,
      },
    ],
    new Set(),
    fixedNow
  );

  assert.equal(quests.length, 3);
  assert.equal(quests[0].type, 'PLAY_ACTIVITY');
  assert.equal(quests[1].type, 'ACHIEVEMENT_IN_ACTIVITY');
  assert.equal(quests[2].type, 'PLAY_ON_DESKTOP');

  assert.equal(isEmbeddedActivityQuestType('PLAY_ACTIVITY'), true);
  assert.equal(isEmbeddedActivityQuestType('ACHIEVEMENT_IN_ACTIVITY'), true);
  assert.equal(isDesktopPlayQuestType('PLAY_ACTIVITY'), false);
  assert.equal(isDesktopPlayQuestType('PLAY_ON_DESKTOP'), true);

  assert.equal(isQuestAutoSolveEligible('PLAY_ACTIVITY', false), true);
  assert.equal(isQuestAutoSolveEligible('ACHIEVEMENT_IN_ACTIVITY', false), true);
  assert.equal(isQuestAutoSolveEligible('PLAY_ON_DESKTOP', false), false);
  assert.equal(isQuestAutoSolveEligible('PLAY_ON_DESKTOP', true), true);

  // safeMode = false starts embedded activities & skips desktop play when includeDesktopPlay = false
  const startedDefault = startAllIncompleteQuests(quests, false, false);
  assert.equal(startedDefault[0].status, 'running');
  assert.equal(startedDefault[1].status, 'running');
  assert.equal(startedDefault[2].status, 'available');

  // When includeDesktopPlay = true, all 3 start when safeMode = false
  const startedWithDesktop = startAllIncompleteQuests(quests, false, true);
  assert.equal(startedWithDesktop[2].status, 'running');
});

test('getEffectiveDurationSeconds, advanceActivityQueueIfNeeded, and isActivityTimerExpired handle Listening & Watching queues seamlessly', () => {
  const startIso = '2026-12-10T15:00:00.000Z';
  const startMs = Date.parse(startIso);

  const listening = createDefaultActivityItem(2, {
    enabled: true,
    name: 'Track One',
    details: 'Artist A',
    stateText: 'Pop',
    imageUrl: 'https://example.com/t1.jpg',
    durationSeconds: 185,
    autoAdvanceQueue: true,
    currentQueueIndex: 0,
    startedAt: startIso,
    tracksQueue: [
      {
        id: 't1',
        title: 'Track One',
        artist: 'Artist A',
        album: 'Album 1',
        genre: 'Pop',
        coverUrl: 'https://example.com/t1.jpg',
        durationSeconds: 185,
      },
      {
        id: 't2',
        title: 'Track Two',
        artist: 'Artist A',
        album: 'Album 1',
        genre: 'Pop',
        coverUrl: 'https://example.com/t2.jpg',
        durationSeconds: 210,
      },
    ],
  });

  assert.equal(getEffectiveDurationSeconds(listening), 185);
  assert.equal(isActivityTimerExpired(listening, startMs + 200_000), false);
  assert.equal(advanceActivityQueueIfNeeded(listening, startMs + 100_000).updated, false);

  const advMusic = advanceActivityQueueIfNeeded(listening, startMs + 186_000);
  assert.equal(advMusic.updated, true);
  assert.equal(advMusic.item.name, 'Track Two');
  assert.equal(advMusic.item.currentQueueIndex, 1);
  assert.equal(advMusic.item.durationSeconds, 210);

  // Watching with episode queue AND numeric fallback
  const watching = createDefaultActivityItem(3, {
    enabled: true,
    name: 'Solo Leveling',
    seasonNumber: '1',
    episodeNumber: 'الحلقة 1',
    details: 'الموسم 1 · Episode 1',
    durationSeconds: 1440,
    autoAdvanceQueue: true,
    currentQueueIndex: 0,
    startedAt: startIso,
    episodesQueue: [
      { id: 'ep1', season: 1, episode: 1, title: 'Episode 1', durationSeconds: 1440 },
      { id: 'ep2', season: 1, episode: 2, title: 'Episode 2', durationSeconds: 1500 },
    ],
  });

  const advWatch = advanceActivityQueueIfNeeded(watching, startMs + 1441_000);
  assert.equal(advWatch.updated, true);
  assert.equal(advWatch.item.episodeNumber, 'الحلقة 2');
  assert.equal(advWatch.item.durationSeconds, 1500);
  assert.equal(advWatch.item.currentQueueIndex, 1);

  // At end of real episodesQueue, numeric increment fallback advances from الحلقة 2 -> الحلقة 3
  const advFallback = advanceActivityQueueIfNeeded(advWatch.item, startMs + 1441_000 + 1501_000);
  assert.equal(advFallback.updated, true);
  assert.equal(advFallback.item.episodeNumber, 'الحلقة 3');
});

test('workspaceStore strictly isolates preferences and profile backups per ownerKey and cleans up legacy global file', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'damnit-ws-test-'));
  try {
    const legacyFile = path.join(tempDir, 'preferences.json');
    fs.writeFileSync(legacyFile, JSON.stringify({ leaking: true }), 'utf8');
    assert.equal(fs.existsSync(legacyFile), true);
    removeLegacyGlobalPreferencesFile(tempDir);
    assert.equal(fs.existsSync(legacyFile), false);

    const stateA = createInitialEngineState();
    stateA.includeDesktopPlayInAutoSolve = true;
    stateA.accountVoiceConfigs = {
      'acc-1': {
        accountId: 'acc-1',
        enabled: true,
        guildId: '11111111111111111',
        guildName: 'Guild A',
        channelId: '22222222222222222',
        channelName: 'Voice A',
        selfMute: true,
        selfDeaf: false,
        autoReconnect: true,
        goLiveEnabled: true,
      },
    };

    const stateB = createInitialEngineState();
    stateB.includeDesktopPlayInAutoSolve = false;
    stateB.accountVoiceConfigs = {
      'acc-1': {
        accountId: 'acc-1',
        enabled: true,
        guildId: '33333333333333333',
        guildName: 'Guild B',
        channelId: '44444444444444444',
        channelName: 'Voice B',
        selfMute: false,
        selfDeaf: true,
        autoReconnect: true,
        goLiveEnabled: false,
      },
    };

    assert.equal(saveOwnerPreferences('fb:userAlpha', stateA, tempDir), true);
    assert.equal(saveOwnerPreferences('fb:userBeta', stateB, tempDir), true);

    const loadedA = loadOwnerPreferences('fb:userAlpha', tempDir);
    const loadedB = loadOwnerPreferences('fb:userBeta', tempDir);
    const loadedOther = loadOwnerPreferences('dc:999888777', tempDir);

    assert.equal(loadedA.includeDesktopPlayInAutoSolve, true);
    assert.equal(loadedA.accountVoiceConfigs?.['acc-1']?.channelName, 'Voice A');
    assert.equal(loadedB.includeDesktopPlayInAutoSolve, false);
    assert.equal(loadedB.accountVoiceConfigs?.['acc-1']?.channelName, 'Voice B');
    assert.deepEqual(loadedOther, {});

    // Even if both owners inspect the same Discord accountId, backup storage keys stay strictly separated
    assert.notEqual(
      buildProfileBackupScopeKey('fb:userAlpha', '123456789012345678'),
      buildProfileBackupScopeKey('fb:userBeta', '123456789012345678')
    );

    saveProfileBackupsForOwnerAccount(
      'fb:userAlpha',
      '123456789012345678',
      [
        {
          id: 'bk-a',
          accountId: '123456789012345678',
          label: 'Alpha Backup',
          globalName: 'Alpha',
          bio: 'Alpha bio',
          accentColor: '#112233',
          avatarUrl: null,
          bannerUrl: null,
          canRestoreAvatar: true,
          canRestoreBanner: false,
          savedAt: '2026-12-10T00:00:00.000Z',
          avatarDataUri: 'data:image/png;base64,AA==',
          bannerDataUri: null,
        },
      ],
      tempDir
    );

    assert.equal(loadProfileBackupsForOwnerAccount('fb:userAlpha', '123456789012345678', tempDir).length, 1);
    assert.equal(loadProfileBackupsForOwnerAccount('fb:userBeta', '123456789012345678', tempDir).length, 0);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('AES-256-GCM encrypted vault persists account & bot tokens forever across preference writes and isolates per owner', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'damnit-vault-test-'));
  try {
    const ownerFb = 'fb:googleUser123';
    const ownerDc = 'dc:987654321098765432';
    const secretUserToken = 'MTEwMTIzNDU2Nzg5.Gk9xYz.SuperSecretDiscordUserToken12345';
    const secretBotToken = 'OTk4ODc3NjY1NTQ0.AbCdEf.SuperSecretBotToken998877';

    assert.equal(saveOwnerAccountToken(ownerFb, '111222333444555666', secretUserToken, tempDir), true);
    assert.equal(saveOwnerBotToken(ownerFb, secretBotToken, tempDir), true);

    // Ensure raw disk JSON does NOT store plaintext tokens anywhere
    const rawDisk = fs.readFileSync(getWorkspaceFilePath(ownerFb, tempDir), 'utf8');
    assert.equal(rawDisk.includes(secretUserToken), false);
    assert.equal(rawDisk.includes(secretBotToken), false);

    // Saving preferences afterwards must NEVER wipe encrypted tokens
    const state = createInitialEngineState();
    state.selectedAccountId = '111222333444555666';
    state.presence.customStatusText = 'متصل 24/7';
    assert.equal(saveOwnerPreferences(ownerFb, state, tempDir), true);

    const accountsLoaded = loadOwnerAccountTokens(ownerFb, tempDir);
    assert.equal(accountsLoaded.length, 1);
    assert.equal(accountsLoaded[0].token, secretUserToken);
    assert.equal(loadOwnerBotToken(ownerFb, tempDir), secretBotToken);
    assert.equal(loadOwnerPreferences(ownerFb, tempDir).selectedAccountId, '111222333444555666');

    // Cross-owner isolation check
    assert.equal(loadOwnerAccountTokens(ownerDc, tempDir).length, 0);
    assert.equal(loadOwnerBotToken(ownerDc, tempDir), null);

    // Saved workspace boot listing & vault meta
    const savedList = listSavedOwnerWorkspaces(tempDir);
    assert.equal(savedList.length, 1);
    assert.equal(savedList[0].ownerKey, ownerFb);
    assert.equal(savedList[0].savedAccountsCount, 1);
    assert.equal(savedList[0].hasBotToken, true);

    const meta = getOwnerVaultMeta(ownerFb, tempDir);
    assert.equal(meta.savedAccountsCount, 1);
    assert.equal(meta.savedBotToken, true);

    // OAuth encrypted session disk persistence
    const savedOAuth = saveEncryptedOAuthSessions(
      {
        sid123: {
          accessToken: 'oauth_secret_token_xyz',
          user: { id: '555666777', username: 'nujuz', globalName: 'Nujuz', avatarUrl: null },
          createdAt: Date.now(),
        },
      },
      tempDir
    );
    assert.equal(savedOAuth, true);
    const oauthRaw = fs.readFileSync(path.join(tempDir, 'oauth-sessions.enc.json'), 'utf8');
    assert.equal(oauthRaw.includes('oauth_secret_token_xyz'), false);
    const restoredOAuth = loadEncryptedOAuthSessions<{ accessToken: string }>(tempDir);
    assert.equal(restoredOAuth.sid123.accessToken, 'oauth_secret_token_xyz');

    // Remove & clear checks
    assert.equal(removeOwnerAccountToken(ownerFb, '111222333444555666', tempDir), true);
    assert.equal(loadOwnerAccountTokens(ownerFb, tempDir).length, 0);
    assert.equal(clearOwnerVaultTokens(ownerFb, tempDir), true);
    assert.equal(loadOwnerBotToken(ownerFb, tempDir), null);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('buildGatewayActivitiesPayload emits Custom Status (type 4) alongside rich presence', () => {
  const base = createInitialEngineState().presence;
  const payload = buildGatewayActivitiesPayload({
    ...base,
    active: true,
    customStatusEmoji: '🔥',
    customStatusText: 'متصل 24/7 على ديميت',
    activities: [
      createDefaultActivityItem(0, {
        enabled: true,
        name: 'VALORANT',
      }),
    ],
  });
  assert.equal(payload.length, 2);
  assert.equal(payload[0].type, 4);
  assert.equal(payload[0].state, 'متصل 24/7 على ديميت');
  assert.deepEqual(payload[0].emoji, { name: '🔥' });
  assert.equal(payload[0].id, 'custom');
  assert.equal(payload[1].type, 0);
  assert.equal(payload[1].id, 'damnit-act-0');
  assert.equal(typeof payload[1].created_at, 'number');
});

test('buildGatewayActivitiesPayload supports emoji-only custom status and omits past countdown end timestamps', () => {
  const nowMs = Date.parse('2026-12-12T12:00:00Z');
  const base = createInitialEngineState().presence;
  const payload = buildGatewayActivitiesPayload(
    {
      ...base,
      active: true,
      customStatusEmoji: '⚡',
      customStatusText: '',
      activities: [
        createDefaultActivityItem(3, {
          enabled: true,
          name: 'Solo Leveling',
          timerMode: 'countdown',
          durationMinutes: 20,
          autoStopOnTimerEnd: false,
          startedAt: '2026-12-12T11:00:00Z',
        }),
      ],
    },
    undefined,
    nowMs
  );

  assert.equal(payload.length, 2);
  assert.equal(payload[0].id, 'custom');
  assert.equal(payload[0].type, 4);
  assert.equal(payload[0].state, undefined);
  assert.deepEqual(payload[0].emoji, { name: '⚡' });

  const ts = payload[1].timestamps as { start: number; end?: number };
  assert.equal(ts.start, Date.parse('2026-12-12T11:00:00Z'));
  assert.equal(ts.end, undefined);
});

test('deterministic vault key decrypts tokens without relying on .vault.key file and persists uploaded media to disk', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'damnit-media-vault-'));
  try {
    const ownerKey = 'dc:777888999000111';
    const token = 'NzY1NDMyMTA5ODc2.XyZwVu.DeterministicKeySurvivesContainerRestart';
    assert.equal(saveOwnerAccountToken(ownerKey, '999888777666555444', token, tempDir), true);

    // Deterministic key path does not depend on creating data/.vault.key
    assert.equal(fs.existsSync(path.join(tempDir, '.vault.key')), false);
    const loaded = loadOwnerAccountTokens(ownerKey, tempDir);
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].token, token);

    const mediaId = 'a1b2c3d4e5f60718';
    const sampleBuf = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    saveUploadedMediaToDisk(mediaId, 'image/png', sampleBuf, tempDir);
    const restoredMedia = loadUploadedMediaFromDisk(mediaId, tempDir);
    assert.ok(restoredMedia);
    assert.equal(restoredMedia.mime, 'image/png');
    assert.equal(Buffer.compare(restoredMedia.data, sampleBuf), 0);
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('decodeDiscordSnowflakeTimestamp and advanceStatusRotatorIfNeeded work accurately', () => {
  const decoded = decodeDiscordSnowflakeTimestamp('175928847299117063');
  assert.ok(decoded);
  assert.equal(decoded.createdAtIso.startsWith('2016-'), true);
  assert.ok(decoded.ageDays > 1000);
  assert.equal(decodeDiscordSnowflakeTimestamp('invalid-id'), null);

  const initial = createInitialEngineState();
  assert.ok(initial.statusRotator);
  assert.equal(initial.statusRotator.items.length, 2);
  assert.ok(initial.alertConfig);
  assert.equal(initial.alertConfig.notifyOnVoiceDrop, true);

  const now = Date.parse('2026-12-13T10:00:00.000Z');
  const firstStep = advanceStatusRotatorIfNeeded(
    {
      enabled: true,
      intervalSeconds: 30,
      currentIndex: 0,
      lastRotatedAt: null,
      items: [
        { id: '1', emoji: '🔥', text: 'First Status' },
        { id: '2', emoji: '⚡', text: 'Second Status' },
      ],
    },
    now
  );
  assert.equal(firstStep.updated, true);
  assert.equal(firstStep.activeItem?.text, 'First Status');

  // Too soon -> no rotation
  const tooSoon = advanceStatusRotatorIfNeeded(firstStep.rotator, now + 10_000);
  assert.equal(tooSoon.updated, false);

  // After interval -> advances to second status
  const secondStep = advanceStatusRotatorIfNeeded(firstStep.rotator, now + 31_000);
  assert.equal(secondStep.updated, true);
  assert.equal(secondStep.activeItem?.text, 'Second Status');
  assert.equal(secondStep.rotator?.currentIndex, 1);

  // Wraps back to first
  const thirdStep = advanceStatusRotatorIfNeeded(secondStep.rotator, now + 62_000);
  assert.equal(thirdStep.updated, true);
  assert.equal(thirdStep.activeItem?.text, 'First Status');
  assert.equal(thirdStep.rotator?.currentIndex, 0);
});

test('parseDiscordInviteCode handles full URLs, vanity codes, and rejects unsafe inputs', () => {
  assert.equal(parseDiscordInviteCode('https://discord.gg/valorant'), 'valorant');
  assert.equal(parseDiscordInviteCode('http://discord.com/invite/abcXYZ123?ref=1'), 'abcXYZ123');
  assert.equal(parseDiscordInviteCode('discord.gg/chill-zone'), 'chill-zone');
  assert.equal(parseDiscordInviteCode('myserver99'), 'myserver99');
  assert.equal(parseDiscordInviteCode('https://evil.com/invite/test'), null);
  assert.equal(parseDiscordInviteCode('   '), null);
});

test('getNextScheduledMessageRun & advanceScheduledMessageTask enforce interval and update stats', () => {
  const baseNow = Date.parse('2026-12-13T12:00:00.000Z');
  const task = {
    id: 't-1',
    accountId: '123456789012345678',
    guildId: '223456789012345678',
    guildName: 'Test Guild',
    channelId: '323456789012345678',
    channelName: 'bump',
    content: '!d bump',
    intervalMinutes: 120,
    enabled: true,
    lastSentAt: null,
    sentCount: 0,
    lastError: null,
  };

  assert.equal(getNextScheduledMessageRun(task, baseNow).due, true);
  const sent = advanceScheduledMessageTask(task, true, null, baseNow);
  assert.equal(sent.sentCount, 1);
  assert.equal(sent.lastError, null);
  assert.equal(getNextScheduledMessageRun(sent, baseNow + 60 * 60 * 1000).due, false);
  assert.equal(getNextScheduledMessageRun(sent, baseNow + 120 * 60 * 1000).due, true);

  const errored = advanceScheduledMessageTask(sent, false, 'Missing Access', baseNow + 125 * 60 * 1000);
  assert.equal(errored.sentCount, 1);
  assert.equal(errored.lastError, 'Missing Access');
});

test('saveLastPublicOrigin and loadLastPublicOrigin persist public server origin cleanly across cold boots', () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'damnit-origin-'));
  try {
    assert.equal(loadLastPublicOrigin(tempDir), null);
    saveLastPublicOrigin('https://ais-pre-example.run.app/', tempDir);
    assert.equal(loadLastPublicOrigin(tempDir), 'https://ais-pre-example.run.app');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('resolveAccountRole and getNextPrimaryAccountId preserve primary account and treat additional accounts as secondary', () => {
  const ids = ['111', '222', '333'];
  assert.equal(resolveAccountRole('111', null, ids), 'primary');
  assert.equal(resolveAccountRole('222', null, ids), 'secondary');
  assert.equal(resolveAccountRole('222', '222', ids), 'primary');
  assert.equal(resolveAccountRole('111', '222', ids), 'secondary');

  assert.equal(getNextPrimaryAccountId(null, []), null);
  assert.equal(getNextPrimaryAccountId('999', ids), '111');
  assert.equal(getNextPrimaryAccountId('222', ids), '222');
});

test('computeRateLimitBackoffMs calculates proactive header backoff and 429 retry-after bounds safely', () => {
  assert.equal(computeRateLimitBackoffMs('5', '1.2'), 0);
  assert.equal(computeRateLimitBackoffMs('0', '2'), 2600);
  assert.equal(computeRateLimitBackoffMs('0', '0.1'), 1200);
  assert.equal(computeRateLimitBackoffMs(null, null, 1), 5000);
  assert.equal(computeRateLimitBackoffMs(null, null, 12.5), 14500);
  assert.equal(computeRateLimitBackoffMs(null, null, 999), 300000);
});

test('resolveAccountEffectivePresence isolates per-account presence and persists across workspaceStore', () => {
  const init = createInitialEngineState();
  const customA = createDefaultPresenceConfig({
    active: true,
    onlineStatus: 'dnd',
    customStatusText: 'Account A Custom',
  });
  const customB = createDefaultPresenceConfig({
    active: true,
    onlineStatus: 'idle',
    customStatusText: 'Account B Custom',
  });
  const accountPresences = {
    '111111111111111111': customA,
    '222222222222222222': customB,
  };

  assert.equal(
    resolveAccountEffectivePresence(accountPresences, init.presence, '111111111111111111').customStatusText,
    'Account A Custom'
  );
  assert.equal(
    resolveAccountEffectivePresence(accountPresences, init.presence, '222222222222222222').onlineStatus,
    'idle'
  );

  const overrideAll = { ...init.presence, applyToAllAccounts: true, customStatusText: 'Broadcast All' };
  assert.equal(
    resolveAccountEffectivePresence(accountPresences, overrideAll, '111111111111111111').customStatusText,
    'Broadcast All'
  );

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'damnit-acc-presence-'));
  try {
    const ownerKey = 'fb:test-owner-presences';
    const nextState = {
      ...init,
      selectedAccountId: '111111111111111111',
      presence: customA,
      accountPresences,
    };
    assert.equal(saveOwnerPreferences(ownerKey, nextState, tempDir), true);
    const loaded = loadOwnerPreferences(ownerKey, tempDir);
    assert.equal(loaded.accountPresences?.['111111111111111111']?.customStatusText, 'Account A Custom');
    assert.equal(loaded.accountPresences?.['222222222222222222']?.onlineStatus, 'idle');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('pickNextEligibleAutoQuest and startAllIncompleteQuests skip cooled-down desktop quests and advance to runnable quests like ACHIEVEMENT_IN_ACTIVITY', () => {
  const fixedNow = Date.parse('2026-12-18T12:00:00Z');
  const quests = parseDiscordQuestsResponse(
    [
      {
        id: '1310482910482930001',
        config: {
          application: { id: '888111222333444555', name: 'Invokers: Titan Legacy' },
          messages: { quest_name: 'Invokers: Titan Legacy', game_title: 'Invokers' },
          expires_at: '2027-01-01T00:00:00Z',
          task_config_v2: { tasks: { PLAY_ON_DESKTOP: { target: 900 } } },
        },
        user_status: null,
      },
      {
        id: '1310482910482930002',
        config: {
          application: { id: '888111222333444556', name: 'Build a Bakery' },
          messages: { quest_name: 'Build a Bakery', game_title: 'Build a Bakery' },
          expires_at: '2026-12-28T00:00:00Z',
          task_config_v2: { tasks: { PLAY_ON_DESKTOP: { target: 900 } } },
        },
        user_status: null,
      },
      {
        id: '1310482910482930003',
        config: {
          application: { id: '888111222333444557', name: 'WERWULF : LA BETE MAUDITE' },
          messages: { quest_name: 'WERWULF : LA BETE MAUDITE', game_title: 'WERWULF' },
          expires_at: '2026-12-22T00:00:00Z',
          task_config_v2: { tasks: { ACHIEVEMENT_IN_ACTIVITY: { target: 5 } } },
        },
        user_status: null,
      },
    ],
    new Set(),
    fixedNow
  );

  // Even when includeDesktopPlay=true, ACHIEVEMENT_IN_ACTIVITY has higher reliability priority than PLAY_ON_DESKTOP
  const pickedFirst = pickNextEligibleAutoQuest(quests, true);
  assert.equal(pickedFirst?.id, '1310482910482930003');

  // If 1 & 2 are cooled down after 401 and we start incomplete quests safely, #3 runs instead of starving
  const cooldownIds = new Set(['1310482910482930001', '1310482910482930002']);
  const started = startAllIncompleteQuests(quests, true, true, cooldownIds);
  assert.equal(started[0].status, 'available');
  assert.equal(started[1].status, 'available');
  assert.equal(started[2].status, 'running');

  // pickRunningQuestActivityForPresence emits Discord Gateway Playing payload only when a desktop quest is running
  assert.equal(pickRunningQuestActivityForPresence(started, fixedNow), null);
  const desktopRunning = started.map((q, i) => (i === 0 ? { ...q, status: 'running' as const } : q));
  const gwActivity = pickRunningQuestActivityForPresence(desktopRunning, fixedNow);
  assert.ok(gwActivity);
  assert.equal(gwActivity.type, 0);
  assert.equal(gwActivity.application_id, '888111222333444555');
  assert.equal(gwActivity.name, 'Invokers');
});



