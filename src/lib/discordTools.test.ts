import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeAccountSecurityScore,
  formatDmTranscriptText,
  inspectDiscordSnowflake,
  parseDiscordMessageLink,
  splitDiscordMessage,
} from './discordTools';

test('inspectDiscordSnowflake extracts workerId, processId, increment, and creation date', () => {
  const info = inspectDiscordSnowflake('175928847299117063');
  assert.ok(info);
  assert.equal(info.id, '175928847299117063');
  assert.ok(info.createdAtIso.startsWith('2016-04-30'));
  assert.ok(info.workerId >= 0 && info.workerId <= 31);
  assert.ok(info.processId >= 0 && info.processId <= 31);
  assert.ok(info.increment >= 0 && info.increment <= 4095);
  assert.equal(inspectDiscordSnowflake('abc'), null);
});

test('splitDiscordMessage splits long messages without exceeding maxLength', () => {
  const text = Array.from({ length: 120 }, (_, i) => `سطر رقم ${i + 1} للتجربة المستمرة`).join('\n');
  const parts = splitDiscordMessage(text, 250);
  assert.ok(parts.length > 5);
  for (const part of parts) {
    assert.ok(part.length <= 250, `chunk exceeded limit: ${part.length}`);
  }
  assert.deepEqual(splitDiscordMessage('   ', 2000), []);
});

test('formatDmTranscriptText sorts chronologically and formats readable transcript', () => {
  const txt = formatDmTranscriptText('Ahmed', [
    { id: '2', content: 'الثانية', timestamp: '2026-01-02T12:00:00.000Z' },
    { id: '1', content: 'الأولى', timestamp: '2026-01-01T12:00:00.000Z' },
  ]);
  assert.ok(txt.includes('Damnit DM Transcript — Ahmed'));
  assert.ok(txt.indexOf('الأولى') < txt.indexOf('الثانية'));
});

test('parseDiscordMessageLink parses guild & DM message URLs and builds discord:// deep links', () => {
  const guildMsg = parseDiscordMessageLink(
    'https://discord.com/channels/613425648685547541/613425648685547543/1200000000000000000'
  );
  assert.ok(guildMsg);
  assert.equal(guildMsg.isDm, false);
  assert.equal(guildMsg.guildId, '613425648685547541');
  assert.equal(
    guildMsg.deepLink,
    'discord://discord.com/channels/613425648685547541/613425648685547543/1200000000000000000'
  );

  const dmMsg = parseDiscordMessageLink(
    'https://canary.discord.com/channels/@me/613425648685547543/1200000000000000000'
  );
  assert.ok(dmMsg);
  assert.equal(dmMsg.isDm, true);
  assert.equal(dmMsg.guildId, null);
  assert.equal(parseDiscordMessageLink('https://evil.example/channels/1/2/3'), null);
});

test('computeAccountSecurityScore scores 2FA, verified email, phone, OAuth apps, sessions, and age', () => {
  const strong = computeAccountSecurityScore({
    mfaEnabled: true,
    verifiedEmail: true,
    hasPhone: true,
    accountAgeDays: 450,
    oauthAppsCount: 4,
    activeSessionsCount: 2,
  });
  assert.equal(strong.score, 100);
  assert.equal(strong.gradeLabelAr, 'حماية ممتازة');

  const weak = computeAccountSecurityScore({
    mfaEnabled: false,
    verifiedEmail: true,
    hasPhone: false,
    accountAgeDays: 20,
    oauthAppsCount: 20,
    activeSessionsCount: 9,
  });
  assert.equal(weak.score, 20);
  assert.equal(weak.gradeLabelAr, 'يحتاج تعزيز أمان عاجل');
});
