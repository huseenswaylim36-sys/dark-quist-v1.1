import type { VoiceAnchorConfig } from './types';

export function generateWatcherBotScript(config: VoiceAnchorConfig): string {
  const guildId = config.guildId || 'YOUR_GUILD_ID';
  const channelId = config.channelId || 'YOUR_VOICE_CHANNEL_ID';

  return `// Nujuz — 24/7 Discord Sentinel Bot & Voice Anchor (Node.js 18+)
// Run: DISCORD_BOT_TOKEN="YOUR_BOT_TOKEN" node discord-sentinel-bot.mjs

import WebSocket from 'ws';

const BOT_TOKEN = process.env.DISCORD_BOT_TOKEN;
const GUILD_ID = process.env.GUILD_ID || '${guildId}';
const CHANNEL_ID = process.env.CHANNEL_ID || '${channelId}';
const SELF_MUTE = ${config.selfMute};
const SELF_DEAF = ${config.selfDeaf};

if (!BOT_TOKEN) {
  console.error('Missing DISCORD_BOT_TOKEN environment variable.');
  process.exit(1);
}

let heartbeatTimer = null;
let sequence = null;

function connectGateway() {
  const ws = new WebSocket('wss://gateway.discord.gg/?v=10&encoding=json');

  ws.on('open', () => {
    console.log('[Gateway] Connected to Discord Gateway...');
  });

  ws.on('message', (raw) => {
    const payload = JSON.parse(raw.toString());
    if (payload.s !== null && payload.s !== undefined) {
      sequence = payload.s;
    }

    if (payload.op === 10) {
      const interval = payload.d.heartbeat_interval;
      clearInterval(heartbeatTimer);
      heartbeatTimer = setInterval(() => {
        ws.send(JSON.stringify({ op: 1, d: sequence }));
      }, interval);

      ws.send(
        JSON.stringify({
          op: 2,
          d: {
            token: BOT_TOKEN,
            intents: 1 | (1 << 7),
            properties: {
              os: 'linux',
              browser: 'nujuz-sentinel',
              device: 'nujuz-sentinel',
            },
          },
        })
      );
    }

    if (payload.op === 0 && payload.t === 'READY') {
      console.log('[Ready] Logged in as:', payload.d.user.username);
      ws.send(
        JSON.stringify({
          op: 4,
          d: {
            guild_id: GUILD_ID,
            channel_id: CHANNEL_ID,
            self_mute: SELF_MUTE,
            self_deaf: SELF_DEAF,
          },
        })
      );
      console.log('[Voice] Anchored in voice channel:', CHANNEL_ID);
    }
  });

  ws.on('close', (code) => {
    clearInterval(heartbeatTimer);
    console.warn('[Gateway] Disconnected (code:', code, '), reconnecting in 5s...');
    setTimeout(connectGateway, 5000);
  });
}

connectGateway();
`;
}

export function generateQuestRunnerScript(questIds: string[]): string {
  const safeIds = questIds.length > 0 ? questIds : ['QUEST_ID_HERE'];
  return `// Nujuz — Automated Discord Quest Runner (Node.js 18+)
// Run: DISCORD_USER_TOKEN="YOUR_USER_TOKEN" node quest-auto-runner.mjs

const USER_TOKEN = process.env.DISCORD_USER_TOKEN;
const QUEST_IDS = ${JSON.stringify(safeIds, null, 2)};
const API_BASE = 'https://discord.com/api/v10';

if (!USER_TOKEN) {
  console.error('Missing DISCORD_USER_TOKEN environment variable.');
  process.exit(1);
}

async function enrollQuest(questId) {
  await fetch(\`\${API_BASE}/quests/\${questId}/enroll\`, {
    method: 'POST',
    headers: { Authorization: USER_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ location: 11, is_targeted: false }),
  });
}

async function sendQuestHeartbeat(questId) {
  const res = await fetch(\`\${API_BASE}/quests/\${questId}/heartbeat\`, {
    method: 'POST',
    headers: { Authorization: USER_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ terminal: false }),
  });
  return res.ok ? res.json() : null;
}

async function runLoop() {
  for (const id of QUEST_IDS) {
    await enrollQuest(id);
    const data = await sendQuestHeartbeat(id);
    if (data) console.log(\`[Quest \${id}] Updated:\`, JSON.stringify(data.progress || data));
  }
}

runLoop();
setInterval(runLoop, 20_000);
`;
}
