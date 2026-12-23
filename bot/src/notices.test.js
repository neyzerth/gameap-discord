import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'bot-notices-'));
process.env.STATE_FILE = join(dir, 'state.json');
process.env.GAMEAP_TOKEN = 'pat';
process.env.GAMEAP_API_URL = 'http://panel.test';

let serverItems = [];
const fetchCalls = [];
globalThis.fetch = async (url) => {
  fetchCalls.push(String(url));
  return { ok: true, status: 200, text: async () => JSON.stringify({ items: serverItems }) };
};

const { buildNoticeEmbed, messageEmbed, tickNotices } = await import('./notices.js');
const { __setConfig, applyPluginNotices } = await import('./config.js');
const { getState, save, __resetStateForTests } = await import('./state.js');

const GUILD_ID = '111';
const CHANNEL_ID = '222';

function setup({ pluginNotices = true } = {}) {
  __setConfig(
    { 9: { alias: 'cuervitos', label: 'Cuervitos MC', announce: true, pluginNotices } },
    {
      defaults: { operatorRoleIds: [], commandRoles: {}, adminBypass: true },
      guilds: { [GUILD_ID]: { feedChannelId: CHANNEL_ID, servers: null, locale: 'en' } },
    },
  );
  applyPluginNotices({ sources: { autostop: { enabled: true } } });
  save({ servers: {}, feeds: {}, noticeCursors: {}, lastInboxId: 0 });
  __resetStateForTests();
  serverItems = [];
  fetchCalls.length = 0;
}

function fakeClient() {
  const sent = [];
  return {
    sent,
    guilds: { cache: { values: () => [{ id: GUILD_ID }] } },
    channels: {
      fetch: async (id) => ({
        id,
        guildId: GUILD_ID,
        isTextBased: () => true,
        send: async (payload) => {
          sent.push({ id, payload });
        },
      }),
    },
  };
}

test('message notices build an embed with title, text, fields and footer', () => {
  const embed = messageEmbed({
    kind: 'message',
    message: {
      title: 'UPS en batería',
      text: 'El UPS reporta 20% de carga',
      color: '#f59e0b',
      fields: [{ name: 'UPS', value: 'cyberpower', inline: true }],
      footer: 'Plugin de energía',
    },
  }).toJSON();
  assert.equal(embed.title, 'UPS en batería');
  assert.equal(embed.description, 'El UPS reporta 20% de carga');
  assert.equal(embed.color, 0xf59e0b);
  assert.deepEqual(embed.fields, [{ name: 'UPS', value: 'cyberpower', inline: true }]);
  assert.equal(embed.footer.text, 'Plugin de energía');
  assert.equal(messageEmbed({ kind: 'message', message: {} }), null);
});

test('buildNoticeEmbed knows idle, stopped, server_action and message; unknown kinds return null', () => {
  assert.ok(buildNoticeEmbed('en', { kind: 'idle', server_id: '9', idle_sec: 1200, minutes: 5, idle_limit: 120 }));
  assert.ok(buildNoticeEmbed('en', { kind: 'stopped', server_id: '9', idle_sec: 7200, dry_run: false }));
  assert.ok(buildNoticeEmbed('en', { kind: 'server_action', server_id: '9', action: 'start' }));
  assert.ok(buildNoticeEmbed('en', { kind: 'message', message: { text: 'hola' } }));
  assert.equal(buildNoticeEmbed('en', { kind: 'something-new', server_id: '9' }), null);
});

test('server_action notices render start/stop/restart embeds in both locales', () => {
  const start = buildNoticeEmbed('en', { kind: 'server_action', server_id: '9', action: 'start' }).toJSON();
  assert.match(start.description, /started/i);
  assert.equal(start.color, 0x57f287);
  const stopEs = buildNoticeEmbed('es-MX', { kind: 'server_action', server_id: '9', action: 'stop' }).toJSON();
  assert.match(stopEs.description, /apagado/i);
  assert.equal(stopEs.color, 0xed4245);
  const restart = buildNoticeEmbed('en', { kind: 'server_action', server_id: '9', action: 'restart' }).toJSON();
  assert.equal(restart.color, 0xeb984e);
  assert.equal(buildNoticeEmbed('en', { kind: 'server_action', server_id: '9', action: 'explode' }), null);
  assert.equal(buildNoticeEmbed('en', { kind: 'server_action', action: 'start' }), null);
});

test('server_action notices from discordconfig are delivered once and respect the feed switches', async () => {
  setup();
  applyPluginNotices({ sources: { discordconfig: { enabled: true } } });
  const client = fakeClient();

  serverItems = [{ id: 1, server_id: 9, kind: 'server_action', action: 'start', at: 1 }];
  await tickNotices(client);
  assert.equal(client.sent.length, 0, 'backlog is skipped on first sight');
  assert.equal(getState().noticeCursors['discordconfig|9'], 1);
  assert.match(fetchCalls[0], /\/api\/plugins\/discordconfig\/notices$/);

  serverItems = [serverItems[0], { id: 2, server_id: 9, kind: 'server_action', action: 'restart', at: 2 }];
  await tickNotices(client);
  assert.equal(client.sent.length, 1);
  assert.match(client.sent[0].payload.embeds[0].data.description, /restarted/i);

  // pluginNotices off: skipped and cursor advances.
  setup({ pluginNotices: false });
  applyPluginNotices({ sources: { discordconfig: { enabled: true } } });
  const offline = fakeClient();
  serverItems = [{ id: 1, server_id: 9, kind: 'server_action', action: 'stop', at: 1 }];
  await tickNotices(offline);
  serverItems.push({ id: 2, server_id: 9, kind: 'server_action', action: 'stop', at: 2 });
  await tickNotices(offline);
  assert.equal(offline.sent.length, 0);
  assert.equal(getState().noticeCursors['discordconfig|9'], 2);
});

test('the first poll registers the cursor and skips the backlog, then delivers new notices once', async () => {
  setup();
  const client = fakeClient();

  serverItems = [{ id: 1, server_id: 9, kind: 'idle', idle_sec: 1200, minutes: 5, idle_limit: 120, at: 1 }];
  await tickNotices(client);
  assert.equal(client.sent.length, 0, 'backlog from before the bot watched is skipped');
  assert.equal(getState().noticeCursors['autostop|9'], 1);
  assert.match(fetchCalls[0], /\/api\/plugins\/autostop\/notices$/);

  serverItems = [
    serverItems[0],
    { id: 2, server_id: 9, kind: 'stopped', idle_sec: 7200, dry_run: false, at: 2 },
  ];
  await tickNotices(client);
  assert.equal(client.sent.length, 1);
  assert.equal(client.sent[0].id, CHANNEL_ID);
  const embed = client.sent[0].payload.embeds[0].toJSON();
  assert.match(embed.description, /2h/);
  assert.equal(getState().noticeCursors['autostop|9'], 2);

  await tickNotices(client);
  assert.equal(client.sent.length, 1, 'same notices are not delivered twice');
});

test('notices with an explicit channel_id go to that channel, even with the server switch off', async () => {
  setup({ pluginNotices: false });
  const client = fakeClient();
  const message = {
    kind: 'message',
    server_id: 9,
    channel_id: CHANNEL_ID,
    message: { title: 'Aviso', text: 'Luz restaurada' },
  };

  serverItems = [{ id: 1, ...message }];
  await tickNotices(client); // first sight: cursor only
  assert.equal(client.sent.length, 0);

  serverItems = [{ id: 1, ...message }, { id: 2, ...message }];
  await tickNotices(client);
  assert.equal(client.sent.length, 1);
  assert.equal(client.sent[0].id, CHANNEL_ID);
  assert.equal(client.sent[0].payload.embeds[0].toJSON().title, 'Aviso');
});

test('notices for a server with pluginNotices off are skipped but the cursor advances', async () => {
  setup({ pluginNotices: false });
  const client = fakeClient();
  serverItems = [{ id: 1, server_id: 9, kind: 'stopped', idle_sec: 60 }];
  await tickNotices(client);
  serverItems.push({ id: 2, server_id: 9, kind: 'stopped', idle_sec: 60 });
  await tickNotices(client);
  assert.equal(client.sent.length, 0);
  assert.equal(getState().noticeCursors['autostop|9'], 2);
});

test('unknown kinds and failed deliveries keep the queue consistent', async () => {
  setup();
  const client = fakeClient();
  let fail = false;
  const originalFetch = client.channels.fetch;
  client.channels.fetch = async (id) => {
    if (fail) throw new Error('discord down');
    return originalFetch(id);
  };

  serverItems = [{ id: 1, server_id: 9, kind: 'stopped', idle_sec: 60 }];
  await tickNotices(client); // cursor at 1

  serverItems.push({ id: 2, server_id: 9, kind: 'brand-new' });
  await tickNotices(client);
  assert.equal(getState().noticeCursors['autostop|9'], 2, 'unknown kind is skipped and the cursor advances');

  serverItems.push({ id: 3, server_id: 9, kind: 'stopped', idle_sec: 120 });
  fail = true;
  await tickNotices(client);
  assert.equal(getState().noticeCursors['autostop|9'], 2, 'failed delivery keeps the cursor for retry');
  fail = false;
  await tickNotices(client);
  assert.equal(getState().noticeCursors['autostop|9'], 3);
  assert.equal(client.sent.length, 1);
});