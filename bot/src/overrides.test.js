// Runtime overrides served by /feed and /language: persisted through the panel
// plugin with the bridge token and applied in memory. No network here: the
// panel writer is injected.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { __setOverrideWriterForTests, writeOverride } = await import('./overrides.js');
const {
  currentFeeds, currentLocales, setLocaleOverrides, setOverrides,
} = await import('./config.js');

function resetState() {
  setOverrides({});
  setLocaleOverrides({});
  __setOverrideWriterForTests(null);
}

test('writeOverride persists through the panel with the bridge token', async () => {
  resetState();
  process.env.BOT_CONFIG_TOKEN = 'secret-token';

  const calls = [];
  __setOverrideWriterForTests(async (payload, token) => {
    calls.push({ payload, token });
    return { revision: 5 };
  });

  try {
    const next = await writeOverride('locales', '77', 'es-MX');
    assert.deepEqual(calls, [
      { payload: { kind: 'locales', key: '77', value: 'es-MX' }, token: 'secret-token' },
    ]);
    assert.equal(currentLocales()['77'], 'es-MX');
    assert.deepEqual(next, { 77: 'es-MX' });

    await writeOverride('locales', '77', null);
    assert.deepEqual(calls[1].payload, { kind: 'locales', key: '77', value: null });
    assert.equal(currentLocales()['77'], undefined);
  } finally {
    delete process.env.BOT_CONFIG_TOKEN;
  }
});

test('feeds overrides are persisted and applied in memory', async () => {
  resetState();
  process.env.BOT_CONFIG_TOKEN = 'secret-token';

  const calls = [];
  __setOverrideWriterForTests(async (payload, token) => {
    calls.push({ payload, token });
    return { revision: 6 };
  });

  try {
    const next = await writeOverride('feeds', '1:9', { on: true, channelId: '155' });
    assert.deepEqual(next, { '1:9': { on: true, channelId: '155' } });
    assert.deepEqual(currentFeeds(), next);
    assert.deepEqual(calls[0].payload, { kind: 'feeds', key: '1:9', value: { on: true, channelId: '155' } });
  } finally {
    delete process.env.BOT_CONFIG_TOKEN;
  }
});

test('a failed panel write still applies the override locally', async () => {
  resetState();
  process.env.BOT_CONFIG_TOKEN = 'secret-token';

  __setOverrideWriterForTests(async () => {
    const err = new Error('panel unavailable');
    err.status = 503;
    throw err;
  });

  try {
    const next = await writeOverride('feeds', '1:9', false);
    assert.deepEqual(next, { '1:9': false });
    assert.deepEqual(currentFeeds(), next);
  } finally {
    delete process.env.BOT_CONFIG_TOKEN;
  }
});

test('without BOT_CONFIG_TOKEN the override applies locally and never calls the panel', async () => {
  resetState();
  delete process.env.BOT_CONFIG_TOKEN;

  let called = false;
  __setOverrideWriterForTests(async () => {
    called = true;
    return {};
  });
  const next = await writeOverride('locales', '77', 'en');
  assert.equal(called, false);
  assert.deepEqual(next, { 77: 'en' });
  assert.equal(currentLocales()['77'], 'en');
});

test('removed override kinds are rejected', async () => {
  resetState();
  await assert.rejects(() => writeOverride('autostop', '9', { hours: 2 }), /unknown override kind/);
});
