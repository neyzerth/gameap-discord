// Source of the bot configuration: the GameAP panel plugin `discordconfig`.
//
// The bot polls GET /api/plugins/discordconfig/config with its PAT and applies
// the bundle (servers, guilds, custom commands, scheduled events, notice
// sources and the runtime overrides) whenever the revision changes. There are
// no local config files and no fallback: if the panel is unreachable the bot
// keeps the last applied configuration in memory and retries on the next poll.

import { pluginConfig } from './gameap.js';
import {
  applyPluginEvent,
  applyPluginNotices,
  applyPluginSections,
  setLocaleOverrides,
  setOverrides,
} from './config.js';
import { setCustomCommandsConfig } from './custom-commands.js';
import { log } from './logger.js';

export const SCHEMA_VERSION = 1;
const SUPPORTED_SCHEMA_MAJOR = Math.trunc(SCHEMA_VERSION);

const POLL_MS = Number(process.env.CONFIG_POLL_MS ?? 30000);

const SECTION_NAMES = ['servers', 'guilds', 'commands', 'event', 'notices'];
const OVERRIDE_KINDS = ['feeds', 'locales'];
const PART_KEYS = [...SECTION_NAMES, 'overrides'];

// Applied state, so a poll that returns the same revision changes nothing and a
// reload reports which parts actually moved.
let appliedRevision = null;
let appliedParts = null;
let warnedUnavailable = false;
let warnedEmpty = false;

// Injectable for tests (the real function hits the panel over HTTP).
let deps = {
  fetchBundle: () => pluginConfig(),
};

export function __setConfigSourceDeps(next) {
  deps = { ...deps, ...next };
}

export function __resetConfigSourceForTests() {
  appliedRevision = null;
  appliedParts = null;
  warnedUnavailable = false;
  warnedEmpty = false;
}

export function appliedRevisionOf() {
  return appliedRevision;
}

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Structural validation of the bundle the panel serves. The plugin already
// validates on save; this is the bot's own guard so a malformed answer (a bug,
// a proxy page, a half-written document) or a contract mismatch (schemaVersion)
// is ignored instead of corrupting the running config.
export function validateBundle(bundle) {
  if (!isObject(bundle)) return { ok: false, error: 'the bundle is not an object' };
  if (!Number.isFinite(Number(bundle.schemaVersion))) {
    return { ok: false, error: 'missing schemaVersion' };
  }
  if (Math.trunc(Number(bundle.schemaVersion)) !== SUPPORTED_SCHEMA_MAJOR) {
    return {
      ok: false,
      error: `unsupported schemaVersion ${bundle.schemaVersion} (this bot understands ${SUPPORTED_SCHEMA_MAJOR})`,
    };
  }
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
  if (sections.notices != null && sections.notices.sources != null && !isObject(sections.notices.sources)) {
    return { ok: false, error: 'notices.sources must be an object' };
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
    event: JSON.stringify(sections.event ?? {}),
    notices: JSON.stringify(sections.notices ?? {}),
    overrides: JSON.stringify({
      feeds: overrides.feeds ?? {},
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
  applyPluginEvent(sections.event ?? {});
  applyPluginNotices(sections.notices ?? {});
  setOverrides(overrides.feeds ?? {});
  setLocaleOverrides(overrides.locales ?? {});
  setCustomCommandsConfig(sections.commands ?? {});

  const next = partStrings(sections, overrides);
  appliedParts = next;
  appliedRevision = Number(bundle.revision);

  const changes = {};
  for (const key of PART_KEYS) changes[key] = !previous || previous[key] !== next[key];
  return changes;
}

// One sync pass: fetch the bundle, validate and apply on revision change. Never
// throws: the caller keeps running with the last good configuration.
export async function syncConfig({ initial = false } = {}) {
  let bundle;
  try {
    bundle = await deps.fetchBundle();
  } catch (err) {
    if (!warnedUnavailable) {
      warnedUnavailable = true;
      log.warn(
        `panel config plugin unavailable (${err.status ?? 'net'} ${err.message}); keeping the current configuration and retrying`,
      );
    }
    return { applied: false, error: 'unavailable' };
  }
  warnedUnavailable = false;

  if (bundle?.seeded !== true) {
    if (!warnedEmpty) {
      warnedEmpty = true;
      log.info('panel configuration is empty: finish the onboarding in Admin → Discord Bot');
    }
    return { applied: false, seeded: false };
  }
  warnedEmpty = false;

  const check = validateBundle(bundle);
  if (!check.ok) {
    log.warn(`configuration from the panel ignored: ${check.error}`);
    return { applied: false, error: check.error };
  }

  const revision = Number(bundle.revision);
  if (appliedParts && appliedRevision === revision) {
    return { applied: false, revision, unchanged: true };
  }

  const changes = applyBundle(bundle);
  return { applied: true, revision, changes };
}

// Polls the panel in the background. `onChange` runs after a bundle was applied
// (commands re-registration, event watcher restart, presence ping — see index.js).
export function startConfigPolling(onChange) {
  if (!Number.isFinite(POLL_MS) || POLL_MS <= 0) {
    log.warn(`CONFIG_POLL_MS=${process.env.CONFIG_POLL_MS} is not valid; config polling disabled`);
    return null;
  }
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
