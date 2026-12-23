// Default log location for a game, relative to the server directory. The panel
// knows each server's directory (`dir`, relative to the panel's servers root)
// and its game; the bot container mounts that root read-only (normally at
// /gameap, compose: ${GAMEAP_SERVERS_DIR}:/gameap:ro), so the log path can be
// derived without configuring logPath per server.

export const DEFAULT_FILES_ROOT = '/gameap';

export const GAME_LOG_FILES = Object.freeze({
  minecraft: 'logs/latest.log',
  sotf: 'config/logs/sotf_log_*.txt',
});

// buildAutoLogPath({ dir, game_id }) -> '/gameap/<dir>/<game log>' or null.
export function buildAutoLogPath(server, root = DEFAULT_FILES_ROOT) {
  const dir = String(server?.dir ?? '')
    .trim()
    .replace(/^\/+|\/+$/g, '');
  const game = String(server?.game_id ?? server?.game?.code ?? '')
    .trim()
    .toLowerCase();
  const rel = GAME_LOG_FILES[game];
  if (!dir || !rel) return null;
  if (dir.split('/').some((part) => part === '' || part === '.' || part === '..')) return null;
  const base = String(root || DEFAULT_FILES_ROOT).replace(/\/+$/g, '');
  return `${base}/${dir}/${rel}`;
}
