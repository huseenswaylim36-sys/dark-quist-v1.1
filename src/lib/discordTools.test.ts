import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnsiCodeBlock,
  buildBotInviteUrl,
  buildDiscordSyntax,
  computeDiscordPermissionsBitfield,
  decodeDiscordPermissionsBitfield,
  discordColorIntToHex,
  evaluateServerBoostTier,
  formatDmTranscriptText,
  hexToDiscordColorInt,
  hexToRgbString,
  inspectDiscordSnowflake,
  splitDiscordMessage,
} from './discordTools';

test('computeDiscordPermissionsBitfield and decodeDiscordPermissionsBitfield round-trip accurately', () => {
  const keys = ['VIEW_CHANNEL', 'SEND_MESSAGES', 'EMBED_LINKS', 'MODERATE_MEMBERS'];
  const bitfield = computeDiscordPermissionsBitfield(keys);
  assert.equal(typeof bitfield, 'string');
  assert.ok(BigInt(bitfield) > 0n);

  const decoded = decodeDiscordPermissionsBitfield(bitfield);
  for (const k of keys) {
    assert.ok(decoded.includes(k), `expected ${k} to decode`);
  }
  assert.ok(!decoded.includes('ADMINISTRATOR'));
  assert.deepEqual(decodeDiscordPermissionsBitfield('not-a-number'), []);
});

test('buildBotInviteUrl validates Snowflake client ID and generates official OAuth2 link', () => {
  assert.equal(buildBotInviteUrl({ clientId: 'invalid' }), null);
  const url = buildBotInviteUrl({
    clientId: '123456789012345678',
    permissionsBitfield: '8',
    guildId: '987654321098765432',
    includeSlashCommands: true,
  });
  assert.ok(url);
  assert.ok(url.startsWith('https://discord.com/oauth2/authorize?'));
  assert.ok(url.includes('client_id=123456789012345678'));
  assert.ok(url.includes('permissions=8'));
  assert.ok(url.includes('guild_id=987654321098765432'));
  assert.ok(url.includes('applications.commands'));
});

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

test('buildAnsiCodeBlock generates escaped ANSI markdown block cleanly', () => {
  const out = buildAnsiCodeBlock({ text: 'مرحباً ديسكورد', fg: 32, bg: 40, bold: true });
  assert.ok(out.startsWith('```ansi\n'));
  assert.ok(out.endsWith('\n```'));
  assert.ok(out.includes('\u001b[1;32;40mمرحباً ديسكورد\u001b[0m'));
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

test('color converters convert between Hex, Discord color int, and RGB', () => {
  assert.equal(hexToDiscordColorInt('#10b981'), 0x10b981);
  assert.equal(hexToDiscordColorInt('invalid'), null);
  assert.equal(discordColorIntToHex(0x10b981), '#10B981');
  assert.equal(hexToRgbString('#10b981'), 'rgb(16, 185, 129)');
});

test('buildDiscordSyntax generates correct mentions, slash commands, emojis, and markdown', () => {
  assert.equal(buildDiscordSyntax({ kind: 'user', primary: '111' }), '<@111>');
  assert.equal(buildDiscordSyntax({ kind: 'role', primary: '222' }), '<@&222>');
  assert.equal(buildDiscordSyntax({ kind: 'channel', primary: '333' }), '<#333>');
  assert.equal(buildDiscordSyntax({ kind: 'slash', primary: '444', secondary: 'help' }), '</help:444>');
  assert.equal(buildDiscordSyntax({ kind: 'animated_emoji', primary: '555', secondary: 'fire' }), '<a:fire:555>');
  assert.equal(buildDiscordSyntax({ kind: 'spoiler', primary: 'سر' }), '||سر||');
  assert.equal(buildDiscordSyntax({ kind: 'subtext', primary: 'ملاحظة' }), '-# ملاحظة');
  assert.equal(buildDiscordSyntax({ kind: 'blockquote', primary: 'أول\nثاني' }), '> أول\n> ثاني');
});

test('evaluateServerBoostTier computes accurate boost tiers and upgrade steps', () => {
  const t0 = evaluateServerBoostTier(0);
  assert.equal(t0.tier, 0);
  assert.equal(t0.boostsNeededForNext, 2);

  const t1 = evaluateServerBoostTier(3);
  assert.equal(t1.tier, 1);
  assert.equal(t1.boostsNeededForNext, 4);

  const t2 = evaluateServerBoostTier(10);
  assert.equal(t2.tier, 2);
  assert.equal(t2.bannerUnlocked, true);
  assert.equal(t2.boostsNeededForNext, 4);

  const t3 = evaluateServerBoostTier(18);
  assert.equal(t3.tier, 3);
  assert.equal(t3.vanityUnlocked, true);
  assert.equal(t3.boostsNeededForNext, 0);
});

test('formatDmTranscriptText sorts chronologically and formats readable transcript', () => {
  const txt = formatDmTranscriptText('Ahmed', [
    { id: '2', content: 'الثانية', timestamp: '2026-01-02T12:00:00.000Z' },
    { id: '1', content: 'الأولى', timestamp: '2026-01-01T12:00:00.000Z' },
  ]);
  assert.ok(txt.includes('Damnit DM Transcript — Ahmed'));
  assert.ok(txt.indexOf('الأولى') < txt.indexOf('الثانية'));
});
