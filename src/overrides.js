// Runtime overrides written from Discord commands (/feed, /autostop, /language).
//
// The panel plugin is the source of truth: when the bot runs from it, the
// override is persisted through POST /api/plugins/discordconfig/bot/overrides with
// the bridge token. The local data/*.json files stay as the fallback (files
// mode, or when the panel is unreachable at the moment of the write), so the
// command keeps working and the bot self-heals to the panel state on the next
// applied revision.

import {
  configSource,
  currentAutoStop,
  currentFeeds,
  currentLocales,
  setAutoStopOverrides,
  setLocaleOverrides,
  setOverrides,
} from './config.js';
import {
  loadAutoStop,
  loadFeeds,
  loadLocales,
  saveAutoStop,
  saveFeeds,
  saveLocales,
} from './state.js';
import { pluginBotOverride } from './gameap.js';
import { log } from './logger.js';

const BRIDGE_TOKEN = () => process.env.BOT_CONFIG_TOKEN ?? '';

let writer = (payload, token) => pluginBotOverride(payload, token);

// Tests: replace the panel writer (null restores the real one).
export function __setOverrideWriterForTests(fn) {
  writer = fn ?? ((payload, token) => pluginBotOverride(payload, token));
}

function clone(value) {
  return JSON.parse(JSON.stringify(value ?? {}));
}

function currentFor(kind) {
  if (kind === 'feeds') return currentFeeds() ?? loadFeeds();
  if (kind === 'autostop') return currentAutoStop() ?? loadAutoStop();
  if (kind === 'locales') return currentLocales() ?? loadLocales();
  throw new Error(`unknown override kind ${kind}`);
}

function saveFor(kind, value) {
  if (kind === 'feeds') return saveFeeds(value);
  if (kind === 'autostop') return saveAutoStop(value);
  return saveLocales(value);
}

function applyFor(kind, value) {
  if (kind === 'feeds') return setOverrides(value);
  if (kind === 'autostop') return setAutoStopOverrides(value);
  return setLocaleOverrides(value);
}

// Sets (or, with value === null, clears) one runtime override. Returns the new
// override map for that kind.
export async function writeOverride(kind, key, value) {
  const next = clone(currentFor(kind));
  if (value === null || value === undefined) delete next[key];
  else next[key] = value;

  if (configSource() === 'plugin') {
    try {
      const token = BRIDGE_TOKEN();
      if (!token) throw new Error('BOT_CONFIG_TOKEN is not configured');
      await writer({ kind, key, value: value ?? null }, token);
    } catch (err) {
      log.warn(
        `override ${kind}/${key} was not persisted to the panel (${err.status ?? 'net'} ${err.message}); ` +
          'applied locally only',
      );
    }
  }

  saveFor(kind, next);
  applyFor(kind, next);
  return next;
}
