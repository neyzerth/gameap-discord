// Runtime overrides written from Discord commands (/feed, /language).
//
// The panel plugin is the source of truth: the override is persisted through
// POST /api/plugins/discordconfig/bot/overrides with the bridge token. The
// change is applied in memory immediately so the command answers with the new
// value; if the panel write fails the change stays applied locally until the
// panel serves another revision (which then wins).

import {
  currentFeeds,
  currentLocales,
  setLocaleOverrides,
  setOverrides,
} from './config.js';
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

const KINDS = {
  feeds: { current: currentFeeds, apply: setOverrides },
  locales: { current: currentLocales, apply: setLocaleOverrides },
};

function kindOf(kind) {
  const entry = KINDS[kind];
  if (!entry) throw new Error(`unknown override kind ${kind}`);
  return entry;
}

// Sets (or, with value === null, clears) one runtime override. Returns the new
// override map for that kind.
export async function writeOverride(kind, key, value) {
  const entry = kindOf(kind);
  const next = clone(entry.current());
  if (value === null || value === undefined) delete next[key];
  else next[key] = value;

  // Apply locally first: the command must answer with the new value even if
  // the panel is briefly unreachable.
  entry.apply(next);

  const token = BRIDGE_TOKEN();
  if (!token) {
    log.warn(`override ${kind}/${key} applied locally only: BOT_CONFIG_TOKEN is not configured`);
    return next;
  }
  try {
    await writer({ kind, key, value: value ?? null }, token);
  } catch (err) {
    log.warn(
      `override ${kind}/${key} was not persisted to the panel (${err.status ?? 'net'} ${err.message}); ` +
        'applied locally only',
    );
  }
  return next;
}
