// Config source: the panel plugin `discordconfig` is the source of truth, the local
// files are the bootstrap/fallback. No network here: the panel fetch and seed
// are injected.
import './test-config.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const {
  __resetConfigSourceForTests, __setConfigSourceDeps, appliedRevisionOf, applyBundle,
  publishDiscordMeta, syncConfig, validateBundle,
} = await import('./config-source.js');
const { __setCustomCommands } = await import('./custom-commands.js');
const {
  configSource, guildConfig, isAnnounceOn, localeFor, localeSource, reloadConfig, serverMeta,
  setAutoStopOverrides, setLocaleOverrides, setOverrides,
} = await import('./config.js');

const validBundle = () => ({
  revision: 3,
  seeded: true,
  sections: {
    servers: { 9: { alias: 'cuervitos', label: 'Cuervitos MC', announce: true } },
    guilds: {
      defaults: { operatorRoleIds: [], commandRoles: {}, adminBypass: true },
      guilds: { '1': { locale: 'es-MX', servers: ['9'], feedChannelId: '155' } },
    },
    commands: { guilds: {} },
    power: {},
    event: {},
  },
  overrides: { feeds: {}, autostop: {}, locales: {} },
});

function isolateOverridesFiles() {
  const dir = mkdtempSync(join(tmpdir(), 'bot-cfgsrc-'));
  process.env.FEEDS_STATE_FILE = join(dir, 'feeds.json');
  process.env.AUTOSTOP_FILE = join(dir, 'autostop.json');
  process.env.LOCALES_STATE_FILE = join(dir, 'locale.json');
}

function resetState() {
  __resetConfigSourceForTests();
  setIsolatedConfig();
}

function setIsolatedConfig() {
  // reloadConfig() re-reads the templates from test-config.js and resets the
  // source to files, so each test starts from the fallback mode.
  reloadConfig();
  setOverrides({});
  setAutoStopOverrides({});
  setLocaleOverrides({});
  __setCustomCommands(null);
}

test('validateBundle accepts a well-formed bundle', () => {
  assert.deepEqual(validateBundle(validBundle()), { ok: true });
});

test('validateBundle rejects malformed bundles', () => {
  const cases = {
    'not an object': null,
    'missing revision': (() => {
      const b = validBundle();
      delete b.revision;
      return b;
    })(),
    'missing sections': (() => {
      const b = validBundle();
      delete b.sections;
      return b;
    })(),
    'servers as array': (() => {
      const b = validBundle();
      b.sections.servers = [];
      return b;
    })(),
    'server entry not an object': (() => {
      const b = validBundle();
      b.sections.servers['9'] = 'cuervitos';
      return b;
    })(),
    'guilds.guilds as array': (() => {
      const b = validBundle();
      b.sections.guilds.guilds = [];
      return b;
    })(),
    'overrides as array': (() => {
      const b = validBundle();
      b.overrides = [];
      return b;
    })(),
    'overrides.feeds as array': (() => {
      const b = validBundle();
      b.overrides.feeds = [];
      return b;
    })(),
  };
  for (const [name, bundle] of Object.entries(cases)) {
    const result = validateBundle(bundle);
    assert.equal(result.ok, false, `${name} should be rejected`);
    assert.ok(result.error, `${name} should carry an error`);
  }
});

test('syncConfig applies a seeded bundle once and skips the same revision', async () => {
  resetState();
  __setConfigSourceDeps({ fetchBundle: async () => validBundle() });

  const first = await syncConfig({ initial: true });
  assert.equal(first.applied, true);
  assert.equal(first.source, 'plugin');
  assert.equal(first.revision, 3);
  assert.equal(first.changes.servers, true);
  assert.equal(configSource(), 'plugin');
  assert.equal(serverMeta('9').alias, 'cuervitos');
  assert.equal(guildConfig('1').locale, 'es-MX');
  assert.equal(isAnnounceOn('1', '9'), true);
  assert.equal(appliedRevisionOf(), 3);

  const second = await syncConfig();
  assert.equal(second.applied, false);
  assert.equal(second.unchanged, true);
});

test('a new revision only reports the parts that moved', async () => {
  resetState();
  let bundle = validBundle();
  __setConfigSourceDeps({ fetchBundle: async () => bundle });
  await syncConfig({ initial: true });

  bundle = validBundle();
  bundle.revision = 4;
  bundle.sections.servers['9'].announce = false;
  const third = await syncConfig();
  assert.equal(third.applied, true);
  assert.equal(third.revision, 4);
  assert.deepEqual(third.changes, {
    servers: true,
    guilds: false,
    commands: false,
    power: false,
    event: false,
    overrides: false,
  });
  assert.equal(isAnnounceOn('1', '9'), false);
});

test('overrides from the bundle win over the base config', async () => {
  resetState();
  const bundle = validBundle();
  bundle.overrides = {
    feeds: { '1:9': { on: false } },
    autostop: { 9: { hours: 2, warnMinutes: 15 } },
    locales: { '1': 'en' },
  };
  __setConfigSourceDeps({ fetchBundle: async () => bundle });
  await syncConfig({ initial: true });
  assert.equal(isAnnounceOn('1', '9'), false);
  assert.equal(localeFor('1'), 'en');
  assert.equal(localeSource('1'), 'override');
});

test('an unseeded plugin leaves the bot on its local files', async () => {
  resetState();
  __setConfigSourceDeps({ fetchBundle: async () => ({ revision: 0, seeded: false }) });
  const result = await syncConfig({ initial: true });
  assert.equal(result.applied, false);
  assert.equal(result.seeded, false);
  assert.equal(configSource(), 'files');
  assert.equal(appliedRevisionOf(), null);
});

test('an invalid bundle is ignored and the last good config stays', async () => {
  resetState();
  let bundle = validBundle();
  __setConfigSourceDeps({ fetchBundle: async () => bundle });
  await syncConfig({ initial: true });

  bundle = validBundle();
  bundle.revision = 9;
  bundle.sections.servers = 'broken';
  const result = await syncConfig();
  assert.equal(result.applied, false);
  assert.match(result.error, /servers/);
  assert.equal(appliedRevisionOf(), 3);
  assert.equal(serverMeta('9').alias, 'cuervitos');
  assert.equal(configSource(), 'plugin');
});

test('an unreachable panel keeps the current configuration', async () => {
  resetState();
  __setConfigSourceDeps({
    fetchBundle: async () => {
      throw new Error('connect ECONNREFUSED');
    },
  });
  const result = await syncConfig({ initial: true });
  assert.equal(result.applied, false);
  assert.equal(result.error, 'unavailable');
  assert.equal(configSource(), 'files');
});

test('BOT_CONFIG_AUTO_SEED uploads the local files once and applies the result', async () => {
  resetState();
  isolateOverridesFiles();
  process.env.BOT_CONFIG_AUTO_SEED = 'true';
  process.env.BOT_CONFIG_TOKEN = 'bridge-token';

  const state = { seeded: false };
  let seedCalls = 0;
  let payload = null;
  __setConfigSourceDeps({
    fetchBundle: async () => (state.seeded ? validBundle() : { revision: 0, seeded: false }),
    seed: async (body) => {
      seedCalls += 1;
      payload = body;
      state.seeded = true;
      return { revision: 1, seeded: true };
    },
  });

  try {
    const result = await syncConfig({ initial: true });
    assert.equal(seedCalls, 1);
    assert.equal(result.applied, true);
    assert.equal(result.source, 'plugin');
    assert.ok(payload.sections.servers);
    assert.ok(payload.sections.guilds);
    assert.ok(payload.overrides.feeds);
  } finally {
    delete process.env.BOT_CONFIG_AUTO_SEED;
    delete process.env.BOT_CONFIG_TOKEN;
  }
});

test('without BOT_CONFIG_TOKEN the seed is refused and local files stay in charge', async () => {
  resetState();
  process.env.BOT_CONFIG_AUTO_SEED = 'true';
  delete process.env.BOT_CONFIG_TOKEN;

  let seedCalls = 0;
  __setConfigSourceDeps({
    fetchBundle: async () => ({ revision: 0, seeded: false }),
    seed: async () => {
      seedCalls += 1;
      return {};
    },
  });
  try {
    const result = await syncConfig({ initial: true });
    assert.equal(seedCalls, 0);
    assert.equal(result.applied, false);
    assert.equal(configSource(), 'files');
  } finally {
    delete process.env.BOT_CONFIG_AUTO_SEED;
  }
});

test('publishDiscordMeta reports guild, channel and role names with the bridge token', async () => {
  __resetConfigSourceForTests();
  process.env.BOT_CONFIG_TOKEN = 'bridge-token';
  const calls = [];
  __setConfigSourceDeps({
    publishMeta: async (payload, token) => {
      calls.push({ payload, token });
      return { ok: true };
    },
  });
  const client = {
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
  try {
    assert.equal(await publishDiscordMeta(client), true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].token, 'bridge-token');
    assert.deepEqual(calls[0].payload, {
      guilds: {
        111: {
          name: 'Cuervitos',
          channels: [{ id: '222', name: 'minecraft-log' }],
          roles: [{ id: '333', name: 'mod' }],
        },
      },
    });
  } finally {
    delete process.env.BOT_CONFIG_TOKEN;
  }
});

test('applyBundle reacts to feeds override changes too', async () => {
  resetState();
  __setConfigSourceDeps({ fetchBundle: async () => validBundle() });
  await syncConfig({ initial: true });

  const next = validBundle();
  next.revision = 5;
  next.overrides.feeds['1:9'] = { on: false };
  const changes = applyBundle(next);
  assert.equal(changes.overrides, true);
  assert.equal(changes.servers, false);
  assert.equal(isAnnounceOn('1', '9'), false);
});
