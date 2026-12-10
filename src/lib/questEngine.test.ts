import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGatewayActivitiesPayload,
  computeStreamingBadgeState,
  createDefaultActivityItem,
  createInitialEngineState,
  decodeDiscordPublicFlagsBadges,
  deriveAdditionalDiscordBadges,
  FALLBACK_DISCORD_RPC_APP_IDS,
  filterDetectableGames,
  formatDuration,
  getDiscordAchievementCatalog,
  parseDiscordQuestsResponse,
  sanitizeHttpUrl,
  startAllIncompleteQuests,
  tickVoiceSession,
  validateDiscordTokenFormat,
  validateSnowflake,
} from './questEngine';
import { generateDecoratedNames, PROFILE_PRESET_IDEAS } from './nameDecorator';
import { buildZipBytes } from './zipBuilder';
import { generateJavaHostFiles } from './javaHostGenerator';

test('initial state starts empty, safeQuestMode enabled, and 5 presence slots ready', () => {
  const initial = createInitialEngineState();
  assert.equal(initial.accounts.length, 0);
  assert.equal(initial.safeQuestMode, true);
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

test('startAllIncompleteQuests starts only first quest when safeMode=true', () => {
  const quests = parseDiscordQuestsResponse([
    {
      id: '1310482910482910001',
      config: { messages: { quest_name: 'Q1' }, task_config_v2: { tasks: { PLAY_ON_DESKTOP: { target: 900 } } } },
      user_status: null,
    },
    {
      id: '1310482910482910002',
      config: { messages: { quest_name: 'Q2' }, task_config_v2: { tasks: { WATCH_VIDEO: { target: 60 } } } },
      user_status: null,
    },
  ]);

  const safeStarted = startAllIncompleteQuests(quests, true);
  assert.equal(safeStarted[0].status, 'running');
  assert.equal(safeStarted[1].status, 'available');
});

test('buildGatewayActivitiesPayload resolves images and buttons across Playing, Listening, Watching, Streaming, and Competing without explicit appId', () => {
  const base = createInitialEngineState().presence;
  const stacked = buildGatewayActivitiesPayload(
    {
      ...base,
      active: true,
      activities: [
        createDefaultActivityItem(0, {
          enabled: true,
          name: 'VALORANT',
          applicationId: '700136079562375258',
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
          button1Label: 'Watch Now',
          button1Url: 'https://example.com/aot',
        }),
        createDefaultActivityItem(1, {
          enabled: true,
          name: 'Live Stream',
          streamUrl: 'https://twitch.tv/nujuz',
          imageUrl: 'https://example.com/live.jpg',
        }),
        createDefaultActivityItem(5, {
          enabled: true,
          name: 'Champions Cup',
          imageUrl: 'https://example.com/cup.jpg',
        }),
      ],
    },
    (_appId, url) => ({
      assetPath: `mp:external/${url.split('/').pop()}`,
      appId: FALLBACK_DISCORD_RPC_APP_IDS[0],
    })
  );

  assert.equal(stacked.length, 5);
  assert.equal(stacked[0].type, 0);
  assert.deepEqual(stacked[0].buttons, ['Join Lobby']);
  assert.deepEqual(stacked[0].assets, { large_image: 'mp:external/val.jpg' });

  // Listening (type 2), Watching (type 3), Streaming (type 1), Competing (type 5) ALL carry assets & fallback application_id
  assert.equal(stacked[1].type, 2);
  assert.deepEqual(stacked[1].assets, { large_image: 'mp:external/song.jpg' });
  assert.deepEqual(stacked[1].buttons, ['Listen']);
  assert.equal(stacked[1].application_id, FALLBACK_DISCORD_RPC_APP_IDS[0]);

  assert.equal(stacked[2].type, 3);
  assert.deepEqual(stacked[2].assets, { large_image: 'mp:external/aot.jpg' });
  assert.deepEqual(stacked[2].buttons, ['Watch Now']);
  assert.equal(stacked[2].application_id, FALLBACK_DISCORD_RPC_APP_IDS[0]);

  assert.equal(stacked[3].type, 1);
  assert.equal(stacked[3].url, 'https://twitch.tv/nujuz');
  assert.deepEqual(stacked[3].assets, { large_image: 'mp:external/live.jpg' });

  assert.equal(stacked[4].type, 5);
  assert.deepEqual(stacked[4].assets, { large_image: 'mp:external/cup.jpg' });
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

  const catalog = getDiscordAchievementCatalog([...badges, ...extra]);
  assert.ok(catalog.length >= 14);
  assert.equal(catalog.find((c) => c.id === 'quest_completed')?.unlocked, true);
  assert.equal(catalog.find((c) => c.id === 'active_developer')?.unlocked, true);
  assert.equal(catalog.find((c) => c.id === 'staff')?.unlocked, false);

  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeHttpUrl('/api/media/abc123.png'), '/api/media/abc123.png');
  assert.equal(sanitizeHttpUrl('https://discord.com/app'), 'https://discord.com/app');

  const variants = generateDecoratedNames('Nujuz');
  assert.ok(variants.length >= 8);
  assert.ok(PROFILE_PRESET_IDEAS.length >= 4);
  assert.ok(PROFILE_PRESET_IDEAS.every((p) => p.avatarUrl && p.bannerUrl));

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
