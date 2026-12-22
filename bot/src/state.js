import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// Runtime state kept on the bot host: feed baselines, notice cursors and the
// last processed inbox action. Configuration lives only in the panel plugin
// (config-source.js); no config files are read or written here.

const STATE_FILE = () => process.env.STATE_FILE ?? './data/state.json';

function readJson(file, fallback) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2));
}

// { servers: { "<id>": {players, initialized, unknown} },
//   feeds: { "<guild>:<id>": {initialized} },
//   noticeCursors: { "<source>|<serverId|channel:id>": lastNoticeId },
//   lastInboxId: 0 }
export function load() {
  const state = readJson(STATE_FILE(), {});
  state.servers ??= {};
  state.feeds ??= {};
  state.noticeCursors ??= {};
  state.lastInboxId ??= 0;
  return state;
}

export function save(state) {
  writeJson(STATE_FILE(), state);
}

// Estado compartido: el watcher, la bandeja y los comandos deben ver el MISMO
// objeto, porque el watcher guarda cada tick y sobrescribiría lo que hubiera
// escrito un comando.
let shared = null;

export function getState() {
  shared ??= load();
  return shared;
}

// Test hook: drop the memoized object so the next getState() re-reads the file.
export function __resetStateForTests() {
  shared = null;
}

// Marca el momento del último control manual de un servidor (se conserva para
// el estado del servidor; ya no alimenta ningún auto-apagado propio).
export function recordControl(serverId, action, nowMs = Date.now()) {
  const state = getState();
  const st = (state.servers[String(serverId)] ??= { players: [], initialized: false, unknown: false });
  st.lastControlAt = nowMs;
  st.lastControlAction = action;
  return st;
}

// Pure diff: what joined and what left since the last poll.
export function diff(prev, next) {
  if (!prev?.initialized) return { joins: [], leaves: [], baseline: true };

  const before = new Set(prev.players ?? []);
  const after = new Set(next ?? []);

  return {
    joins: [...after].filter((name) => !before.has(name)),
    leaves: [...before].filter((name) => !after.has(name)),
    baseline: false,
  };
}
