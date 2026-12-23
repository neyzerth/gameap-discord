import { existsSync } from 'node:fs';
import { rconFeatures, playerNames, serverInfo, serverStatus } from './gameap.js';
import { pollTargets, feedTarget, logPathFor } from './config.js';
import { getState, save, diff } from './state.js';
import { announcePlayers } from './embeds.js';
import { tickNotices } from './notices.js';
import { createLogSource, resolveLogPath } from './logfeed.js';
import { buildAutoLogPath, DEFAULT_FILES_ROOT } from './logpaths.js';
import { log } from './logger.js';

const INTERVAL = Number(process.env.POLL_INTERVAL_MS ?? 20000);

async function fillPlayers(state, serverId, st) {
  const features = await rconFeatures(serverId);
  if (!features?.playersList) {
    if (st.unsupported !== true) {
      st.unsupported = true;
      log.info(`server ${serverId} does not support listing players; feed disabled for it`);
    }
    return null;
  }
  return playerNames(serverId);
}

// A server with `logPath` reads its own log instead of asking for `rcon/players`:
// no RCON traffic for the feed, and the console stops filling with
// "Thread RCON Client ... started" (see bot/docs/feed.md). Without an explicit
// logPath, the game's default log under the server dir reported by the panel is
// used when that file exists (Minecraft, Sons of the Forest).
const SERVER_FILES_ROOT = process.env.SERVER_FILES_ROOT || DEFAULT_FILES_ROOT;
const SERVER_INFO_TTL = 5 * 60 * 1000;
const serverInfoCache = new Map(); // serverId -> { value, at }

async function cachedServerInfo(serverId) {
  const hit = serverInfoCache.get(serverId);
  if (hit && Date.now() - hit.at < SERVER_INFO_TTL) return hit.value;
  try {
    const value = await serverInfo(serverId);
    serverInfoCache.set(serverId, { value, at: Date.now() });
    return value;
  } catch {
    return hit?.value ?? null;
  }
}

async function resolvePlayerLog(serverId) {
  const explicit = logPathFor(serverId);
  if (explicit) return explicit;
  const info = await cachedServerInfo(serverId);
  const auto = buildAutoLogPath(info, SERVER_FILES_ROOT);
  if (!auto) return null;
  return existsSync(resolveLogPath(auto)) ? auto : null;
}

const logSources = new Map(); // serverId -> { path, source }

function logPlayers(serverId, logPath) {
  let entry = logSources.get(serverId);
  // The path can change at runtime (config edited from the panel): rebuild the
  // source so the feed follows the new file instead of reading the old one.
  if (!entry || entry.path !== logPath) {
    entry = { path: logPath, source: createLogSource(logPath) };
    logSources.set(serverId, entry);
    log.info(`server ${serverId}: player source = log ${logPath}`);
  }
  return entry.source.read();
}

export function startWatcher(client) {
  const state = getState();
  let busy = false;

  const tick = async () => {
    if (busy) return; // never overlap cycles when the panel is slow
    busy = true;
    try {
      for (const serverId of pollTargets()) {
        const st = (state.servers[serverId] ??= { players: [], initialized: false, unknown: false });

        let players = null;
        let ok = false;

        try {
          // Explicit logPath wins; otherwise the game's default log is derived
          // from the server directory and game the panel reports.
          const logPath = await resolvePlayerLog(serverId);
          // A game without RCON player listing is unsupported only while it has
          // no log source; adding one later re-enables the feed.
          if (st.unsupported && !logPath) continue;

          if (logPath) {
            // The log knows who is online; the panel knows whether the server is
            // running. A stopped server leaves its last log behind, and reading it
            // would keep a stale player list alive.
            const status = await serverStatus(serverId);
            if (status?.processActive === false) {
              st.unknown = true;
              log.debug(`server ${serverId} is offline; skipping log read`);
            } else {
              players = logPlayers(serverId, logPath);
              ok = true;
            }
          } else {
            players = await fillPlayers(state, serverId, st);
            if (players === null) continue; // juego sin soporte para listar jugadores
            ok = true;
          }
        } catch (err) {
          // Server off, RCON down or panel hiccup: never invent "left" events.
          st.unknown = true;
          const status = await serverStatus(serverId).catch(() => null);
          if (status?.processActive === false) {
            log.debug(`server ${serverId} is offline; skipping poll`);
          } else {
            log.warn(`server ${serverId}: no player data (${err.status ?? 'net'}) ${err.message}`);
          }
        }

        if (ok) {
          if (st.unsupported) delete st.unsupported;
          const changes = diff(st, players);
          const silent = changes.baseline || st.unknown;
          st.players = players;
          st.initialized = true;
          st.unknown = false;

          if (silent) {
            log.info(`baseline server ${serverId}: ${players.length} player(s)`);
          }

          for (const guild of client.guilds.cache.values()) {
            if (!feedTarget(guild.id, serverId)) continue;

            const key = `${guild.id}:${serverId}`;
            const feed = (state.feeds[key] ??= { initialized: false });
            // A newly subscribed channel starts silent: no "everybody joined" burst.
            if (silent || !feed.initialized) {
              feed.initialized = true;
              continue;
            }
            if (changes.joins.length || changes.leaves.length) {
              await announcePlayers(client, guild.id, serverId, changes, players.length);
            }
          }
        }
      }

      // Notices from other panel plugins (Idle Auto-Stop today): the plugin
      // decides, the bot only announces them.
      await tickNotices(client).catch((err) => log.warn(`plugin notices poll failed: ${err.message}`));
      save(state);
    } catch (err) {
      log.error('watcher cycle failed:', err.message);
    } finally {
      busy = false;
    }
  };

  tick();
  const timer = setInterval(tick, INTERVAL);
  return timer;
}