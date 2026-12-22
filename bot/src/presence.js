// Bot presence reported to the panel plugin so its page can show the bot as
// online (with its version, application id, guilds/channels/roles and the
// applied configuration revision) and the onboarding can detect it.
//
// Best effort: without BOT_CONFIG_TOKEN (or when the plugin is unreachable) the
// ping is skipped; the configuration itself is read with the PAT only.

import { readFileSync } from 'node:fs';
import { botPing } from './gameap.js';
import { appliedRevisionOf } from './config-source.js';
import { log } from './logger.js';

export const BOT_VERSION = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;

const PING_MS = Number(process.env.PRESENCE_PING_MS ?? 30000);
const STARTED_AT = Date.now();

let deps = { ping: (payload, token) => botPing(payload, token) };

export function __setPresenceDeps(next) {
  deps = { ...deps, ...next };
}

// The payload described in contract/presence.example.json.
export function buildPresence(client, { now = Date.now(), appliedRevision = appliedRevisionOf() } = {}) {
  const guilds = [];
  for (const guild of client?.guilds?.cache?.values?.() ?? []) {
    const channels = [...(guild.channels?.cache?.values?.() ?? [])]
      .filter((c) => c?.isTextBased?.() && !c?.isThread?.())
      .map((c) => ({ id: String(c.id), name: String(c.name ?? '') }))
      .slice(0, 500);
    const roles = [...(guild.roles?.cache?.values?.() ?? [])]
      .filter((r) => r && String(r.id) !== String(guild.id) && !r.managed)
      .map((r) => ({ id: String(r.id), name: String(r.name ?? '') }))
      .slice(0, 500);
    guilds.push({ id: String(guild.id), name: String(guild.name ?? ''), channels, roles });
  }
  const appId = client?.application?.id ?? client?.user?.id ?? '';
  return {
    version: BOT_VERSION,
    startedAt: STARTED_AT,
    at: now,
    app: { id: String(appId), tag: String(client?.user?.tag ?? '') },
    guilds,
    latencyMs: Number.isFinite(client?.ws?.ping) ? client.ws.ping : null,
    appliedRevision: appliedRevision == null ? null : Number(appliedRevision),
  };
}

// Starts the periodic ping (on start and every PING_MS). `publish()` sends one
// immediately (after ready, guild changes or a newly applied revision).
export function startPresence(client) {
  const token = () => process.env.BOT_CONFIG_TOKEN ?? '';

  const publish = async (extra = {}) => {
    const bridge = token();
    if (!bridge) return false;
    try {
      await deps.ping(buildPresence(client, extra), bridge);
      return true;
    } catch (err) {
      log.debug(`presence ping failed (${err.status ?? 'net'} ${err.message})`);
      return false;
    }
  };

  publish();
  const timer = setInterval(() => {
    publish().catch(() => {});
  }, PING_MS);
  timer.unref?.();
  return { publish, stop: () => clearInterval(timer) };
}
