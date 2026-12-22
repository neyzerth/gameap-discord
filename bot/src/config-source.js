// Source of the bot configuration.
//
// The GameAP panel plugin `discordconfig` is the source of truth: the bot polls
// GET /api/plugins/discordconfig/config with its PAT and applies the bundle
// (servers, guilds, custom commands, power, events and the runtime overrides)
// whenever the revision changes. The local config/*.json files are the
// bootstrap and the fallback used while the plugin is not installed, not seeded
// or unreachable.
//
// The bot writes its runtime overrides back through the plugin's /bot/overrides
// route (see overrides.js), authenticated with the bridge token.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pluginConfig, pluginBotImport, pluginBotMeta } from './gameap.js';
import {
  applyPluginEvent,
  applyPluginPower,
  applyPluginSections,
  configSource,
  setAutoStopOverrides,
  setLocaleOverrides,
  setOverrides,
} from './config.js';
import { setCustomCommandsConfig } from './custom-commands.js';
import { loadFeeds, loadAutoStop, loadLocales } from './state.js';
import { log } from './logger.js';

const POLL_MS = Number(process.env.CONFIG_POLL_MS ?? 30000);

const SERVERS_FILE = () => process.env.SERVERS_FILE ?? './config/servers.json';
const GUILDS_FILE = () => process.env.GUILDS_FILE ?? './config/guilds.json';
const CUSTOM_COMMANDS_FILE = () =>
  process.env.CUSTOM_COMMANDS_FILE ?? resolve(process.cwd(), 'config', 'commands.json');
const POWER_FILE = () => process.env.POWER_FILE ?? './config/power.json';
const EVENT_FILE = () => process.env.EVENT_FILE ?? './config/event.json';

const SECTION_NAMES = ['servers', 'guilds', 'commands', 'power', 'event'];
const OVERRIDE_KINDS = ['feeds', 'autostop', 'locales'];
const PART_KEYS = [...SECTION_NAMES, 'overrides'];

const BRIDGE_TOKEN = () => process.env.BOT_CONFIG_TOKEN ?? '';
const AUTO_SEED = () => String(process.env.BOT_CONFIG_AUTO_SEED ?? 'false') === 'true';

// Applied state, so a poll that returns the same revision changes nothing and a
// reload reports which parts actually moved.
let appliedRevision = null;
let appliedParts = null;
let warnedUnavailable = false;
let seedAttempted = false;

// Injectable for tests (the real functions hit the panel over HTTP).
let deps = {
  fetchBundle: () => pluginConfig(),
  seed: (payload) => pluginBotImport(payload, BRIDGE_TOKEN()),
  publishMeta: (payload, token) => pluginBotMeta(payload, token),
};

export function __setConfigSourceDeps(next) {
  deps = { ...deps, ...next };
}

export function __resetConfigSourceForTests() {
  appliedRevision = null;
  appliedParts = null;
  warnedUnavailable = false;
  seedAttempted = false;
}

export function appliedRevisionOf() {
  return appliedRevision;
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Structural validation of the bundle the panel serves. The plugin already
// validates on save; this is the bot's own guard so a malformed answer (a bug,
// a proxy page, a half-written document) is ignored instead of corrupting the
// running config.
export function validateBundle(bundle) {
  if (!isObject(bundle)) return { ok: false, error: 'the bundle is not an object' };
  if (!Number.isFinite(Number(bundle.revision))) return { ok: false, error: 'missing revision' };
  if (!isObject(bundle.sections)) return { ok: false, error: 'missing sections' };
  const sections = bundle.sections;
  for (const name of SECTION_NAMES) {
    const value = sections[name];
    if (value == null) continue;
    if (!isObject(value)) return { ok: false, error: `section ${name} must be an object` };
  }
  if (!isObject(sections.servers)) return { ok: false, error: 'section servers must be an object' };
  if (!isObject(sections.guilds)) return { ok: false, error: 'section guilds must be an object' };
  for (const [id, entry] of Object.entries(sections.servers)) {
    if (!isObject(entry)) return { ok: false, error: `servers[${id}] must be an object` };
  }
  if (sections.guilds.guilds != null && !isObject(sections.guilds.guilds)) {
    return { ok: false, error: 'guilds.guilds must be an object' };
  }
  if (sections.guilds.defaults != null && !isObject(sections.guilds.defaults)) {
    return { ok: false, error: 'guilds.defaults must be an object' };
  }
  for (const [id, entry] of Object.entries(sections.guilds.guilds ?? {})) {
    if (!isObject(entry)) return { ok: false, error: `guilds.guilds[${id}] must be an object` };
  }
  if (bundle.overrides != null) {
    if (!isObject(bundle.overrides)) return { ok: false, error: 'overrides must be an object' };
    for (const kind of OVERRIDE_KINDS) {
      const value = bundle.overrides[kind];
      if (value != null && !isObject(value)) {
        return { ok: false, error: `overrides.${kind} must be an object` };
      }
    }
  }
  return { ok: true };
}

function partStrings(sections, overrides) {
  return {
    servers: JSON.stringify(sections.servers ?? {}),
    guilds: JSON.stringify(sections.guilds ?? {}),
    commands: JSON.stringify(sections.commands ?? {}),
    power: JSON.stringify(sections.power ?? {}),
    event: JSON.stringify(sections.event ?? {}),
    overrides: JSON.stringify({
      feeds: overrides.feeds ?? {},
      autostop: overrides.autostop ?? {},
      locales: overrides.locales ?? {},
    }),
  };
}

// Applies a validated bundle to the live configuration modules and reports which
// parts changed since the last applied bundle (all of them on the first one).
export function applyBundle(bundle) {
  const sections = bundle.sections ?? {};
  const overrides = bundle.overrides ?? {};
  const previous = appliedParts;

  applyPluginSections({ servers: sections.servers ?? {}, guilds: sections.guilds ?? {} });
  applyPluginPower(sections.power ?? {});
  applyPluginEvent(sections.event ?? {});
  setOverrides(overrides.feeds ?? {});
  setAutoStopOverrides(overrides.autostop ?? {});
  setLocaleOverrides(overrides.locales ?? {});
  setCustomCommandsConfig(sections.commands ?? {});

  const next = partStrings(sections, overrides);
  appliedParts = next;
  appliedRevision = Number(bundle.revision);

  const changes = {};
  for (const key of PART_KEYS) changes[key] = !previous || previous[key] !== next[key];
  return changes;
}

function readJsonFile(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') log.warn(`cannot read ${file} for seeding: ${err.message}`);
    return fallback;
  }
}

// First-time seed: uploads the local files and data overrides so the plugin
// starts with the configuration the bot is already running with.
async function seedFromLocalFiles() {
  if (!BRIDGE_TOKEN()) {
    log.warn('BOT_CONFIG_AUTO_SEED is set but BOT_CONFIG_TOKEN is missing; cannot seed the panel plugin');
    return false;
  }
  const payload = {
    sections: {
      servers: readJsonFile(SERVERS_FILE(), {}),
      guilds: readJsonFile(GUILDS_FILE(), {}),
      commands: readJsonFile(CUSTOM_COMMANDS_FILE(), {}),
      power: readJsonFile(POWER_FILE(), {}),
      event: readJsonFile(EVENT_FILE(), {}),
    },
    overrides: { feeds: loadFeeds(), autostop: loadAutoStop(), locales: loadLocales() },
  };
  try {
    await deps.seed(payload);
    log.info('seeded the panel plugin configuration from the local files');
    return true;
  } catch (err) {
    log.warn(`could not seed the panel plugin (${err.status ?? 'net'} ${err.message}); using local files`);
    return false;
  }
}

// Discord names (guilds, channels, roles) reported to the plugin so its page can
// show them instead of raw ids. Best effort: a missing plugin or token is just
// ignored — the page falls back to ids and the configuration is unaffected.
export async function publishDiscordMeta(client) {
  const token = BRIDGE_TOKEN();
  if (!token) return false;
  const guilds = {};
  for (const guild of client?.guilds?.cache?.values?.() ?? []) {
    const channels = [...(guild.channels?.cache?.values?.() ?? [])]
      .filter((c) => c?.isTextBased?.() && !c?.isThread?.())
      .map((c) => ({ id: String(c.id), name: String(c.name ?? '') }))
      .slice(0, 500);
    const roles = [...(guild.roles?.cache?.values?.() ?? [])]
      .filter((r) => r && String(r.id) !== String(guild.id) && !r.managed)
      .map((r) => ({ id: String(r.id), name: String(r.name ?? '') }))
      .slice(0, 500);
    guilds[String(guild.id)] = { name: String(guild.name ?? ''), channels, roles };
  }
  try {
    await deps.publishMeta({ guilds }, token);
    return true;
  } catch (err) {
    log.debug(`discord metadata not sent to the panel (${err.status ?? 'net'} ${err.message})`);
    return false;
  }
}

// One sync pass: fetch the bundle, seed if asked and empty, validate, apply on
// revision change. Never throws: the caller keeps running with the last good
// configuration (or the local files).
export async function syncConfig({ initial = false } = {}) {
  let bundle;
  try {
    bundle = await deps.fetchBundle();
  } catch (err) {
    if (!warnedUnavailable) {
      warnedUnavailable = true;
      log.warn(`panel config plugin unavailable (${err.status ?? 'net'} ${err.message}); keeping the current configuration`);
    }
    return { applied: false, source: configSource(), error: 'unavailable' };
  }
  warnedUnavailable = false;

  if (bundle?.seeded !== true) {
    if (AUTO_SEED() && !seedAttempted) {
      seedAttempted = true;
      if (await seedFromLocalFiles()) return syncConfig({ initial });
    }
    if (initial) {
      log.info(
        'panel config plugin has no seeded configuration; using local files ' +
          '(set BOT_CONFIG_AUTO_SEED=true and BOT_CONFIG_TOKEN to seed it)',
      );
    }
    return { applied: false, source: configSource(), seeded: false };
  }

  const check = validateBundle(bundle);
  if (!check.ok) {
    log.warn(`configuration from the panel ignored: ${check.error}`);
    return { applied: false, source: configSource(), error: check.error };
  }

  const revision = Number(bundle.revision);
  if (appliedParts && appliedRevision === revision) {
    return { applied: false, source: 'plugin', revision, unchanged: true };
  }

  const changes = applyBundle(bundle);
  return { applied: true, source: 'plugin', revision, changes };
}

// Polls the panel in the background. `onChange` runs after a bundle was applied
// (commands re-registration, power/event watchers restart — see index.js).
export function startConfigPolling(onChange) {
  if (!Number.isFinite(POLL_MS) || POLL_MS <= 0) return null;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const result = await syncConfig();
      if (result.applied) await onChange?.(result);
    } catch (err) {
      log.error('config sync failed:', err.message);
    } finally {
      busy = false;
    }
  };
  return setInterval(tick, POLL_MS);
}
