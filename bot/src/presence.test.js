import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const { BOT_VERSION, buildPresence, startPresence, __setPresenceDeps } = await import('./presence.js');

function fakeClient() {
  return {
    application: { id: '1234567890' },
    user: { tag: 'Gameap-bot#2986', id: '1234567890' },
    ws: { ping: 42 },
    guilds: {
      cache: {
        values: () => [
          {
            id: '111',
            name: 'Cuervitos',
            channels: {
              cache: {
                values: () => [
                  { id: '222', name: 'minecraft-log', isTextBased: () => true, isThread: () => false },
                  { id: '223', name: 'vc', isTextBased: () => false, isThread: () => false },
                  { id: '224', name: 'thread', isTextBased: () => true, isThread: () => true },
                ],
              },
            },
            roles: {
              cache: {
                values: () => [
                  { id: '111', name: '@everyone', managed: false },
                  { id: '333', name: 'mod', managed: false },
                  { id: '334', name: 'bot', managed: true },
                ],
              },
            },
          },
        ],
      },
    },
  };
}

test('BOT_VERSION comes from package.json', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(BOT_VERSION, pkg.version);
});

test('buildPresence matches contract/presence.example.json', () => {
  const example = JSON.parse(readFileSync(new URL('../../contract/presence.example.json', import.meta.url), 'utf8'));
  const built = buildPresence(fakeClient(), { now: 1_766_503_600_000, appliedRevision: 8 });
  assert.deepEqual(Object.keys(built).sort(), Object.keys(example).sort());
  assert.deepEqual(Object.keys(built.app).sort(), Object.keys(example.app).sort());
  assert.deepEqual(Object.keys(built.guilds[0]).sort(), Object.keys(example.guilds[0]).sort());
});

test('buildPresence reports app, guild names, channels/roles and applied revision', () => {
  const p = buildPresence(fakeClient(), { now: 1_700_000_000_000, appliedRevision: 8 });
  assert.equal(p.version, BOT_VERSION);
  assert.equal(p.at, 1_700_000_000_000);
  assert.deepEqual(p.app, { id: '1234567890', tag: 'Gameap-bot#2986' });
  assert.equal(p.latencyMs, 42);
  assert.equal(p.appliedRevision, 8);
  assert.equal(p.guilds.length, 1);
  assert.deepEqual(p.guilds[0], {
    id: '111',
    name: 'Cuervitos',
    channels: [{ id: '222', name: 'minecraft-log' }],
    roles: [{ id: '333', name: 'mod' }],
  });
});

test('startPresence pings with the bridge token and publish() sends the applied revision', async () => {
  process.env.BOT_CONFIG_TOKEN = 'bridge';
  const calls = [];
  __setPresenceDeps({
    ping: async (payload, token) => {
      calls.push({ payload, token });
      return { ok: true };
    },
  });
  const handle = startPresence(fakeClient());
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.ok(calls.length >= 1, 'the bot must ping on start');
  assert.equal(calls[0].token, 'bridge');

  await handle.publish({ appliedRevision: 12 });
  const last = calls[calls.length - 1];
  assert.equal(last.payload.appliedRevision, 12);
  assert.equal(typeof handle.stop, 'function');
  handle.stop();
  delete process.env.BOT_CONFIG_TOKEN;
});

test('without BOT_CONFIG_TOKEN startPresence does nothing', async () => {
  delete process.env.BOT_CONFIG_TOKEN;
  let called = false;
  __setPresenceDeps({
    ping: async () => {
      called = true;
    },
  });
  const handle = startPresence(fakeClient());
  assert.equal(await handle.publish(), false);
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(called, false);
  handle.stop();
});
