// Config source: the panel plugin `discordconfig` is the only source of truth.
// No network here: the panel fetch is injected.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  __resetConfigSourceForTests, __setConfigSourceDeps, appliedRevisionOf, applyBundle,
  syncConfig, validateBundle, SCHEMA_VERSION,
} = await import('./config-source.js');
const { __setCustomCommands } = await import('./custom-commands.js');
const {
  __setConfig, applyPluginNotices, guildConfig, isAnnounceOn, localeFor, localeSource, noticeSources,
  serverMeta, setLocaleOverrides, setOverrides,
} = await import('./config.js');

const validBundle = () => ({
  schemaVersion: SCHEMA_VERSION,
  revision: 3,
  seeded: true,
  sections: {
    servers: { 9: { alias: 'cuervitos', label: 'Cuervitos MC', announce: true } },
    guilds: {
      defaults: { operatorRoleIds: [], commandRoles: {}, adminBypass: true },
      guilds: { '1': { locale: 'es-MX', servers: ['9'], feedChannelId: '155' } },
    },
    commands: { guilds: {} },
    event: {},
    notices: { sources: { autostop: { enabled: true } } },
  },
  overrides: { feeds: {}, locales: {} },
});

function resetState() {
  __resetConfigSourceForTests();
  __setConfig({}, { defaults: {}, guilds: {} });
  setOverrides({});
  setLocaleOverrides({});
  applyPluginNotices(null);
  __setCustomCommands(null);
}

test('validateBundle accepts a well-formed bundle', () => {
  assert.deepEqual(validateBundle(validBundle()), { ok: true });
});

test('validateBundle rejects malformed bundles', () => {
  const cases = {
    'not an object': null,
    'missing schemaVersion': (() => {
      const b = validBundle();
      delete b.schemaVersion;
      return b;
    })(),
    'unsupported schemaVersion': (() => {
      const b = validBundle();
      b.schemaVersion = SCHEMA_VERSION + 1;
      return b;
    })(),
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
    'notices.sources as array': (() => {
      const b = validBundle();
      b.sections.notices.sources = [];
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
  const mismatch = validateBundle({ ...validBundle(), schemaVersion: SCHEMA_VERSION + 1 });
  assert.match(mismatch.error, /schemaVersion/);
});

test('syncConfig applies a seeded bundle once and skips the same revision', async () => {
  resetState();
  __setConfigSourceDeps({ fetchBundle: async () => validBundle() });

  const first = await syncConfig({ initial: true });
  assert.equal(first.applied, true);
  assert.equal(first.revision, 3);
  assert.equal(first.changes.servers, true);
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
    event: false,
    notices: false,
    overrides: false,
  });
  assert.equal(isAnnounceOn('1', '9'), false);
});

test('overrides from the bundle win over the base config', async () => {
  resetState();
  const bundle = validBundle();
  bundle.overrides = {
    feeds: { '1:9': { on: false } },
    locales: { '1': 'en' },
  };
  __setConfigSourceDeps({ fetchBundle: async () => bundle });
  await syncConfig({ initial: true });
  assert.equal(isAnnounceOn('1', '9'), false);
  assert.equal(localeFor('1'), 'en');
  assert.equal(localeSource('1'), 'override');
});

test('an empty (unseeded) plugin leaves the bot on an empty config and keeps retrying', async () => {
  resetState();
  __setConfigSourceDeps({ fetchBundle: async () => ({ revision: 0, seeded: false }) });
  const result = await syncConfig({ initial: true });
  assert.equal(result.applied, false);
  assert.equal(result.seeded, false);
  assert.equal(appliedRevisionOf(), null);
  assert.equal(serverMeta('9').alias, undefined);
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
});

test('notices sources come from the notices section (default: autostop)', async () => {
  resetState();
  assert.deepEqual(noticeSources(), ['autostop'], 'default while the panel has no notices section');

  const bundle = validBundle();
  bundle.sections.notices = {
    sources: { autostop: { enabled: true }, 'power-ups': { enabled: true }, other: { enabled: false } },
  };
  __setConfigSourceDeps({ fetchBundle: async () => bundle });
  await syncConfig({ initial: true });
  assert.deepEqual(noticeSources().sort(), ['autostop', 'power-ups']);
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
