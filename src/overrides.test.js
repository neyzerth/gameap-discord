// Runtime overrides served by /feed, /autostop and /language: persisted through
// the panel plugin when the bot runs from it, mirrored to the local data/ file
// as the fallback. No network here: the panel writer is injected.
import './test-config.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { __setOverrideWriterForTests, writeOverride } = await import('./overrides.js');
const {
  applyPluginSections, configSource, currentAutoStop, currentFeeds, currentLocales,
  reloadConfig, setAutoStopOverrides, setLocaleOverrides, setOverrides,
} = await import('./config.js');

function isolateOverridesFiles() {
  const dir = mkdtempSync(join(tmpdir(), 'bot-overrides-'));
  process.env.FEEDS_STATE_FILE = join(dir, 'feeds.json');
  process.env.AUTOSTOP_FILE = join(dir, 'autostop.json');
  process.env.LOCALES_STATE_FILE = join(dir, 'locale.json');
  return dir;
}

function resetState() {
  reloadConfig();
  setOverrides({});
  setAutoStopOverrides({});
  setLocaleOverrides({});
  __setOverrideWriterForTests(null);
}

test('files mode: writeOverride saves the data file and updates the live overrides', async () => {
  resetState();
  isolateOverridesFiles();

  __setOverrideWriterForTests(async () => {
    throw new Error('the panel must not be called in files mode');
  });
  const next = await writeOverride('feeds', '1:9', { on: true, channelId: '155' });
  assert.deepEqual(next, { '1:9': { on: true, channelId: '155' } });
  assert.deepEqual(JSON.parse(readFileSync(process.env.FEEDS_STATE_FILE, 'utf8')), next);
  assert.deepEqual(currentFeeds(), next);
  assert.equal(configSource(), 'files');
});

test('plugin mode: writeOverride persists through the panel with the bridge token', async () => {
  resetState();
  isolateOverridesFiles();
  applyPluginSections({ servers: {}, guilds: { defaults: {}, guilds: {} } });
  process.env.BOT_CONFIG_TOKEN = 'secret-token';

  const calls = [];
  __setOverrideWriterForTests(async (payload, token) => {
    calls.push({ payload, token });
    return { revision: 5 };
  });

  try {
    await writeOverride('locales', '77', 'es-MX');
    assert.deepEqual(calls, [
      { payload: { kind: 'locales', key: '77', value: 'es-MX' }, token: 'secret-token' },
    ]);
    assert.equal(currentLocales()['77'], 'es-MX');
    assert.deepEqual(JSON.parse(readFileSync(process.env.LOCALES_STATE_FILE, 'utf8')), { 77: 'es-MX' });

    await writeOverride('locales', '77', null);
    assert.deepEqual(calls[1].payload, { kind: 'locales', key: '77', value: null });
    assert.equal(currentLocales()['77'], undefined);
  } finally {
    delete process.env.BOT_CONFIG_TOKEN;
  }
});

test('a failed panel write still applies the override locally', async () => {
  resetState();
  isolateOverridesFiles();
  applyPluginSections({ servers: {}, guilds: { defaults: {}, guilds: {} } });
  process.env.BOT_CONFIG_TOKEN = 'secret-token';

  __setOverrideWriterForTests(async () => {
    const err = new Error('panel unavailable');
    err.status = 503;
    throw err;
  });

  try {
    const next = await writeOverride('autostop', '9', { hours: 3, warnMinutes: 10 });
    assert.deepEqual(next, { 9: { hours: 3, warnMinutes: 10 } });
    assert.deepEqual(currentAutoStop(), next);
  } finally {
    delete process.env.BOT_CONFIG_TOKEN;
  }
});

test('plugin mode without BOT_CONFIG_TOKEN applies locally and never calls the panel', async () => {
  resetState();
  isolateOverridesFiles();
  applyPluginSections({ servers: {}, guilds: { defaults: {}, guilds: {} } });
  delete process.env.BOT_CONFIG_TOKEN;

  let called = false;
  __setOverrideWriterForTests(async () => {
    called = true;
    return {};
  });
  const next = await writeOverride('autostop', '9', { hours: 2, warnMinutes: 15 });
  assert.equal(called, false);
  assert.deepEqual(next, { 9: { hours: 2, warnMinutes: 15 } });
});
