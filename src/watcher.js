import { rconFeatures, playerNames, serverStatus, stopServer, pluginNotices } from './gameap.js';
import {
  pollTargets, feedTarget, autoStopConfig, pluginNoticesEnabled, setOverrides, setAutoStopOverrides, setLocaleOverrides,
  logPathFor,
} from './config.js';
import { getState, save, diff, loadFeeds, loadAutoStop, loadLocales } from './state.js';
import { announcePlayers, fanOut, autostopWarningEmbed, autoStopEmbed } from './embeds.js';
import { accumulateIdle, evaluateIdle, formatDuration, newIdle } from './autostop.js';
import { createLogSource } from './logfeed.js';
import { log } from './logger.js';

const INTERVAL = Number(process.env.POLL_INTERVAL_MS ?? 20000);
// Modo seguro para probar el auto-apagado: loguea y anuncia lo que haría, sin llamar al panel.
const AUTOSTOP_DRY_RUN = String(process.env.AUTOSTOP_DRY_RUN ?? 'false') === 'true';

async function fillPlayers(state, serverId, st) {
  const features = await rconFeatures(serverId);
  if (!features?.playersList) {
    if (st.unsupported !== true) {
      st.unsupported = true;
      log.info(`server ${serverId} does not support listing players; feed and auto-stop disabled for it`);
    }
    return null;
  }
  return playerNames(serverId);
}

// A server with `logPath` reads its own log instead of asking for `rcon/players`:
// no RCON traffic for the feed, and the console stops filling with
// "Thread RCON Client ... started" (see docs/feed.md).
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
  setOverrides(loadFeeds());
  setAutoStopOverrides(loadAutoStop());
  setLocaleOverrides(loadLocales());
  let busy = false;
  const lastPollAt = new Map(); // serverId -> ms del último intento (delta del reloj de inactividad)

  const tick = async () => {
    if (busy) return; // never overlap cycles when the panel is slow
    busy = true;
    try {
      for (const serverId of pollTargets()) {
        const st = (state.servers[serverId] ??= { players: [], initialized: false, unknown: false });
        if (st.unsupported) continue;

        const now = Date.now();
        const deltaMs = now - (lastPollAt.get(serverId) ?? now - INTERVAL);
        lastPollAt.set(serverId, now);

        let players = null;
        let ok = false;
        let active = null; // null = no se pudo saber; false = el panel dice que está apagado
        const logPath = logPathFor(serverId);

        try {
          if (logPath) {
            // The log knows who is online; the panel knows whether the server is
            // running. A stopped server leaves its last log behind, and reading it
            // would keep a stale player list alive.
            const status = await serverStatus(serverId);
            if (status?.processActive === false) {
              active = false;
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
            active = false;
            log.debug(`server ${serverId} is offline; skipping poll`);
          } else {
            log.warn(`server ${serverId}: no player data (${err.status ?? 'net'}) ${err.message}`);
          }
        }

        if (ok) {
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

        // --- Reloj de inactividad (auto-apagado) ---
        st.idle = accumulateIdle(st.idle, { ok, players, active, deltaMs, nowMs: now });

        const cfg = autoStopConfig(serverId);
        if (!cfg) continue;

        const verdict = evaluateIdle(st.idle, cfg, {
          nowMs: now,
          lastControlMs: st.lastControlAt ?? null,
        });

        if (verdict.action === 'warn') {
          const minutesLeft = Math.max(1, Math.round(verdict.remainingMs / 60000));
          // El embed se construye por guild: cada Discord lo recibe en su idioma.
          const sent = await fanOut(client, serverId, (locale) =>
            autostopWarningEmbed(locale, serverId, verdict.idleMs, minutesLeft, cfg),
          );
          st.idle.warnedAt = now;
          log.info(
            `server ${serverId} idle ${formatDuration(verdict.idleMs)}: warned ${sent} channel(s), stopping in ${minutesLeft}m`,
          );
        } else if (verdict.action === 'stop') {
          const idleText = formatDuration(verdict.idleMs);
          if (AUTOSTOP_DRY_RUN) {
            log.warn(`[dry-run] would stop server ${serverId} (idle ${idleText})`);
            await fanOut(client, serverId, (locale) =>
              autoStopEmbed(locale, serverId, verdict.idleMs, { dryRun: true }),
            );
          } else {
            try {
              const started = await stopServer(serverId);
              log.info(`auto-stopped server ${serverId} after ${idleText} idle (task ${started?.task_id})`);
              await fanOut(client, serverId, (locale) => autoStopEmbed(locale, serverId, verdict.idleMs));
            } catch (err) {
              log.warn(`auto-stop of server ${serverId} failed: ${err.status ?? ''} ${err.message}`.trim());
            }
          }
          st.idle = { ...newIdle(), autoStoppedAt: now };
          st.lastAutoStop = { at: now, idleMs: verdict.idleMs };
        }
      }
      // --- Avisos del plugin Idle Auto-Stop (puente plugin -> Discord) ---
      // El plugin apaga por sí mismo; aquí solo se anuncia. Un guardián por
      // servidor evita duplicar el /autostop propio del bot en el mismo server.
      try {
        const items = await pluginNotices();
        let changed = false;
        for (const notice of items) {
          const sid = String(notice.server_id ?? '');
          if (!sid || !pluginNoticesEnabled(sid) || autoStopConfig(sid)) continue;
          const st = (state.servers[sid] ??= { players: [], initialized: false, unknown: false });
          if (st.lastPluginNoticeId == null) { st.lastPluginNoticeId = notice.id; changed = true; continue; }
          if (!(notice.id > st.lastPluginNoticeId)) continue;
          st.lastPluginNoticeId = notice.id; changed = true;
          const idleMs = Math.max(0, Number(notice.idle_sec ?? 0)) * 1000;
          if (notice.kind === 'idle') {
            const minutesLeft = Math.max(1, Number(notice.minutes ?? 0) || 1);
            await fanOut(client, sid, (locale) =>
              autostopWarningEmbed(locale, sid, idleMs, minutesLeft, { hours: (notice.idle_limit ?? 120) / 60 }),
            );
          } else if (notice.kind === 'stopped') {
            await fanOut(client, sid, (locale) =>
              autoStopEmbed(locale, sid, idleMs, { dryRun: Boolean(notice.dry_run) }),
            );
          }
        }
        if (changed) save(state);
      } catch (err) {
        log.warn(`plugin notices poll failed: ${err.message}`);
      }
      save(state);
    } catch (err) {
      log.error('watcher cycle failed:', err.message);
    } finally {
      busy = false;
    }
  };

  tick();
  return setInterval(tick, INTERVAL);
}
