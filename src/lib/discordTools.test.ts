import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAnsiCodeBlock,
  buildBotInviteUrl,
  buildDiscordSyntax,
  computeChannelEffectivePermissions,
  computeDiscordPermissionsBitfield,
  decodeDiscordPermissionsBitfield,
  discordColorIntToHex,
  evaluateServerBoostTier,
  formatDmTranscriptText,
  hexToDiscordColorInt,
  hexToRgbString,
  inspectDiscordSnowflake,
  parseDiscordMarkdownBlocks,
  parseDiscordMessageLink,
  resolveAnnouncementVariables,
  splitDiscordMessage,
} from './discordTools';
import { generateQrMatrix, qrMatrixToSvg } from './qrCode';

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

test('computeChannelEffectivePermissions applies @everyone deny, role allow, and admin override', () => {
  const SEND_MESSAGES = 1n << 11n;
  const VIEW_CHANNEL = 1n << 10n;
  const base = (VIEW_CHANNEL | SEND_MESSAGES).toString();
  const res = computeChannelEffectivePermissions({
    baseRoleBitfields: [base],
    everyoneDeny: SEND_MESSAGES.toString(),
    roleOverwrites: [{ allow: SEND_MESSAGES.toString(), deny: '0' }],
  });
  assert.equal(res.isAdmin, false);
  assert.ok(res.allowedKeys.includes('VIEW_CHANNEL'));
  assert.ok(res.allowedKeys.includes('SEND_MESSAGES'));

  const deniedRes = computeChannelEffectivePermissions({
    baseRoleBitfields: [base],
    everyoneDeny: SEND_MESSAGES.toString(),
  });
  assert.ok(!deniedRes.allowedKeys.includes('SEND_MESSAGES'));

  const adminRes = computeChannelEffectivePermissions({
    baseRoleBitfields: [(1n << 3n).toString()],
    everyoneDeny: (VIEW_CHANNEL | SEND_MESSAGES).toString(),
    memberDeny: (VIEW_CHANNEL | SEND_MESSAGES).toString(),
  });
  assert.equal(adminRes.isAdmin, true);
  assert.ok(adminRes.allowedKeys.includes('SEND_MESSAGES'));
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

test('resolveAnnouncementVariables substitutes {user}, {server}, {date}, {time}', () => {
  const out = resolveAnnouncementVariables('أهلاً {user} في {server} بتاريخ {date} - {time}', {
    user: '@Ahmad',
    server: 'Damnit VIP',
    now: new Date('2026-06-15T14:30:00.000Z'),
  });
  assert.ok(out.includes('@Ahmad'));
  assert.ok(out.includes('Damnit VIP'));
  assert.ok(!out.includes('{user}'));
  assert.ok(!out.includes('{server}'));
  assert.ok(!out.includes('{date}'));
});

test('parseDiscordMarkdownBlocks parses headings, subtext, quotes, and inline tokens safely', () => {
  const blocks = parseDiscordMarkdownBlocks('# عنوان\n> **مهم** و `كود` و ||مخفي||\n-# هامش');
  assert.equal(blocks.length, 3);
  assert.equal(blocks[0].blockType, 'h1');
  assert.equal(blocks[1].blockType, 'quote');
  assert.ok(blocks[1].tokens.some((t) => t.kind === 'bold' && t.value === 'مهم'));
  assert.ok(blocks[1].tokens.some((t) => t.kind === 'code' && t.value === 'كود'));
  assert.ok(blocks[1].tokens.some((t) => t.kind === 'spoiler' && t.value === 'مخفي'));
  assert.equal(blocks[2].blockType, 'subtext');
});

test('generateQrMatrix and qrMatrixToSvg produce valid QR matrices for invites and empty check', () => {
  assert.equal(generateQrMatrix(''), null);
  const qr = generateQrMatrix('https://discord.gg/damnit');
  assert.ok(qr);
  assert.ok(qr.size >= 21);
  assert.equal(qr.modules.length, qr.size);
  assert.equal(qr.modules[0][0], true); // Top-left finder corner
  const svg = qrMatrixToSvg(qr);
  assert.ok(svg.startsWith('<svg'));
  assert.ok(svg.includes('<rect'));
});
