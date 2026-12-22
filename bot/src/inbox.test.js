import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'bot-inbox-'));
process.env.STATE_FILE = join(dir, 'state.json');

const { drainInbox, handleAction, sendPanelMessage, __setInboxDeps } = await import('./inbox.js');
const { getState, save, __resetStateForTests } = await import('./state.js');

function resetState() {
  save({ servers: {}, feeds: {}, noticeCursors: {}, lastInboxId: 0 });
  __resetStateForTests();
  process.env.BOT_CONFIG_TOKEN = 'bridge';
}

function fakeClient({ channels = {} } = {}) {
  const sent = [];
  return {
    sent,
    channels: {
      fetch: async (id) => {
        const channel = channels[id];
        if (!channel) return null;
        return {
          ...channel,
          id,
          send: async (payload) => {
            sent.push({ id, payload });
          },
        };
      },
    },
  };
}

const textChannel = { guildId: '111', isTextBased: () => true };
const nowSec = () => Math.floor(Date.now() / 1000);

test('expiry is compared in unix seconds (contract), not milliseconds', async () => {
  resetState();
  const client = fakeClient({ channels: { 222: textChannel } });
  const acks = [];
  __setInboxDeps({
    inbox: async () => ({
      nextId: 1,
      items: [{ id: 1, kind: 'send_message', payload: { channelId: '222', text: 'hola' }, expiresAt: nowSec() + 600 }],
    }),
    ack: async (payload) => {
      acks.push(payload);
      return { ok: true };
    },
  });
  await drainInbox(client, {});
  assert.equal(client.sent.length, 1, 'a fresh action (seconds) must be executed, not expired');
  assert.equal(acks[0].ok, true);
});

test('sendPanelMessage builds an embed and sends it to the channel', async () => {
  const client = fakeClient({ channels: { 222: textChannel } });
  const result = await sendPanelMessage(client, { channelId: '222', title: 'Aviso', text: 'Hola desde el panel' });
  assert.deepEqual(result, { channelId: '222' });
  assert.equal(client.sent.length, 1);
  const embed = client.sent[0].payload.embeds[0].toJSON();
  assert.equal(embed.title, 'Aviso');
  assert.equal(embed.description, 'Hola desde el panel');
});

test('sendPanelMessage validates its payload', async () => {
  const client = fakeClient({ channels: { 222: textChannel, 223: { isTextBased: () => false } } });
  await assert.rejects(() => sendPanelMessage(client, { channelId: 'abc', text: 'x' }), /numeric channel id/);
  await assert.rejects(() => sendPanelMessage(client, { channelId: '222' }), /text or payload.title/);
  await assert.rejects(() => sendPanelMessage(client, { channelId: '223', text: 'x' }), /not text based/);
  await assert.rejects(() => sendPanelMessage(client, { channelId: '999', text: 'x' }), /not text based|Cannot read/);
});

test('handleAction dispatches each kind and rejects unknown ones', async () => {
  const client = fakeClient({ channels: { 222: textChannel } });
  let synced = 0;
  let reregistered = 0;
  const handlers = {
    syncNow: async () => {
      synced += 1;
      return { applied: true, revision: 4 };
    },
    reregister: async () => {
      reregistered += 1;
      return { ok: true };
    },
  };
  assert.deepEqual(await handleAction(client, { kind: 'sync_now' }, handlers), { applied: true, revision: 4 });
  assert.equal(synced, 1);
  assert.deepEqual(await handleAction(client, { kind: 'reregister_commands' }, handlers), { ok: true });
  assert.equal(reregistered, 1);
  await handleAction(client, { kind: 'send_message', payload: { channelId: '222', text: 'hola' } }, handlers);
  assert.equal(client.sent.length, 1);
  await assert.rejects(() => handleAction(client, { kind: 'nope' }, handlers), /unknown action kind/);
});

test('drainInbox executes, acknowledges and advances lastInboxId', async () => {
  resetState();
  const client = fakeClient({ channels: { 222: textChannel } });

  const inboxCalls = [];
  const acks = [];
  __setInboxDeps({
    inbox: async (after, token) => {
      inboxCalls.push({ after, token });
      return {
        nextId: 3,
        items: [
          { id: 1, kind: 'send_message', payload: { channelId: '222', text: 'hola' }, expiresAt: nowSec() + 600 },
          { id: 2, kind: 'sync_now', expiresAt: nowSec() + 600 },
        ],
      };
    },
    ack: async (payload, token) => {
      acks.push({ payload, token });
      return { ok: true };
    },
  });

  const processed = await drainInbox(client, { syncNow: async () => ({ applied: false }) });
  assert.equal(processed, 2);
  assert.equal(client.sent.length, 1);
  assert.deepEqual(inboxCalls, [{ after: 0, token: 'bridge' }]);
  assert.equal(getState().lastInboxId, 2);
  assert.equal(acks.length, 2);
  assert.equal(acks[0].payload.id, 1);
  assert.equal(acks[0].payload.ok, true);
  assert.equal(acks[1].payload.id, 2);
  assert.equal(acks[1].payload.ok, true);
  assert.equal(acks[0].token, 'bridge');

  // Next poll asks only for what comes after the last processed id.
  await drainInbox(client, {});
  assert.equal(inboxCalls[1].after, 2);
});

test('expired and failing actions are acknowledged as failed and never block the queue', async () => {
  resetState();
  const client = fakeClient({ channels: { 222: textChannel } });
  const acks = [];
  __setInboxDeps({
    inbox: async () => ({
      nextId: 3,
      items: [
        { id: 1, kind: 'send_message', payload: { channelId: '222', text: 'viejo' }, expiresAt: nowSec() - 10 },
        { id: 2, kind: 'explode', expiresAt: nowSec() + 600 },
      ],
    }),
    ack: async (payload) => {
      acks.push(payload);
      return { ok: true };
    },
  });

  const processed = await drainInbox(client, {});
  assert.equal(processed, 2);
  assert.equal(client.sent.length, 0, 'expired actions are not executed');
  assert.deepEqual(acks.map((a) => [a.id, a.ok]), [[1, false], [2, false]]);
  assert.match(acks[0].error, /expired/);
  assert.match(acks[1].error, /unknown action kind/);
  assert.equal(getState().lastInboxId, 2);
});

test('without BOT_CONFIG_TOKEN the inbox is not polled', async () => {
  resetState();
  delete process.env.BOT_CONFIG_TOKEN;
  let called = false;
  __setInboxDeps({
    inbox: async () => {
      called = true;
      return { nextId: 0, items: [] };
    },
  });
  const processed = await drainInbox(fakeClient(), {});
  assert.equal(processed, 0);
  assert.equal(called, false);
});
