// Player events from the server log.
//
// The feed used to ask the panel for `rcon/players` every cycle. On Minecraft
// that costs a `list` command, and the server writes two lines per connection
// into its own log ("Thread RCON Client ... started" / "shutting down"). On a
// normal day those lines were ~75% of the console the panel shows, burying the
// real events.
//
// The log the server already writes is enough: it says who joined and who left,
// costs no RCON traffic and keeps working when the query is slow.
//
// Formats understood:
//   Minecraft vanilla / NeoForge/Forge (`logs/latest.log`):
//     [20Oct2026 11:35:56.482] [Server thread/INFO] [net.minecraft.server.MinecraftServer/]: alice joined the game
//     [20Oct2026 12:41:56.507] [Server thread/INFO] [net.minecraft.server.MinecraftServer/]: alice left the game
//   Sons of the Forest (`config/logs/sotf_log_<date>_<time>.txt`, one file per run):
//     [03:37:07.518][Log]  Steam auth successful for client 2 with steam id 7656119..., username YoyiGamer12
//     [03:39:22.215][Log]  Unregistering client 2 with steam id 7656119..., username YoyiGamer12
//
// `logPath` may be a file, a directory or a glob (the newest matching file is
// used, so per-run files like the SOTF ones work without a symlink). When the
// chosen file changes or is replaced/truncated the source re-baselines from it.

import { closeSync, openSync, readFileSync, readSync, readdirSync, statSync } from 'node:fs';

// Player names are [A-Za-z0-9_]{3,16}; anchored at the end so chat lines that
// happen to contain the phrase never count as events.
const JOIN = /([A-Za-z0-9_]{1,16}) joined the game\s*$/;
const LEAVE = /([A-Za-z0-9_]{1,16}) left the game\s*$/;
// Sons of the Forest: Steam auth registers the player; Unregistering on leave.
// The username runs to the end of the line (it may contain spaces).
const SOTF_JOIN = /Steam auth successful for client \d+ with steam id \d+, username (.+?)\s*$/;
const SOTF_LEAVE = /Unregistering client \d+ with steam id \d+, username (.+?)\s*$/;
// Every successful start ends with this line. Anything before it belongs to a
// previous run, and its players cannot be trusted (they were disconnected when
// that run ended).
const RUN_START = /Done \([0-9.]+s\)! For help/;

export function parsePlayerEvent(line) {
  const join = JOIN.exec(line);
  if (join) return { type: 'join', name: join[1] };
  const leave = LEAVE.exec(line);
  if (leave) return { type: 'leave', name: leave[1] };
  const sotfJoin = SOTF_JOIN.exec(line);
  if (sotfJoin) return { type: 'join', name: sotfJoin[1].trim() };
  const sotfLeave = SOTF_LEAVE.exec(line);
  if (sotfLeave) return { type: 'leave', name: sotfLeave[1].trim() };
  return null;
}

// Players online according to the log of the current run (the text after the
// last "Done (...)" line). Pure: the same text always yields the same list.
export function playersSinceRunStart(text) {
  const lines = text.split('\n');
  let start = 0;
  for (let i = 0; i < lines.length; i += 1) {
    if (RUN_START.test(lines[i])) start = i + 1;
  }

  const players = new Set();
  for (let i = start; i < lines.length; i += 1) {
    const event = parsePlayerEvent(lines[i]);
    if (!event) continue;
    if (event.type === 'join') players.add(event.name);
    else players.delete(event.name);
  }
  return [...players];
}

function globToRegExp(pattern) {
  const escaped = pattern.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`);
}

// Resolves a `logPath` that may be a plain file, a directory (newest file in
// it) or a glob such as `/gameap/.../logs/sotf_log_*.txt` (newest match, so a
// server that writes one file per run is followed automatically). A plain
// missing file is returned unchanged so the read reports ENOENT to the caller.
export function resolveLogPath(pathSpec) {
  const spec = String(pathSpec ?? '');
  let dir = spec;
  let matcher = null;
  if (spec.includes('*')) {
    const slash = spec.lastIndexOf('/');
    dir = slash === -1 ? '.' : spec.slice(0, slash) || '/';
    matcher = globToRegExp(spec.slice(slash + 1));
  } else {
    let info;
    try {
      info = statSync(spec);
    } catch {
      return spec;
    }
    if (!info.isDirectory()) return spec;
  }

  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return spec;
  }

  let best = null;
  for (const entry of entries) {
    if (!entry.isFile() && !entry.isSymbolicLink()) continue;
    if (matcher) {
      if (!matcher.test(entry.name)) continue;
    } else if (entry.name.startsWith('.')) {
      continue;
    }
    const full = `${dir === '/' ? '' : dir}/${entry.name}`;
    let info;
    try {
      info = statSync(full);
    } catch {
      continue;
    }
    if (!best || info.mtimeMs > best.mtimeMs || (info.mtimeMs === best.mtimeMs && entry.name > best.name)) {
      best = { path: full, mtimeMs: info.mtimeMs, name: entry.name };
    }
  }
  return best ? best.path : spec;
}

// Incremental reader for one log (or the newest file of a directory/glob).
//
// - The first read (or the first read after the file is replaced, truncated or
//   a newer file appears, which is what a server restart looks like) re-reads
//   the whole chosen file and baselines from its last run start.
// - After that it only reads the bytes appended since the previous read, keeping
//   a partial last line for the next one (writes can split a line).
export function createLogSource(pathSpec) {
  let offset = 0;
  let ino = null;
  let activePath = null;
  let primed = false;
  let carry = '';
  let players = new Set();

  const baseline = (path) => {
    const text = readFileSync(path, 'utf8');
    players = new Set(playersSinceRunStart(text));
    offset = Buffer.byteLength(text, 'utf8');
    carry = '';
    ino = statSync(path).ino;
    activePath = path;
    primed = true;
    return [...players];
  };

  const apply = (text) => {
    for (const line of text.split('\n')) {
      const event = parsePlayerEvent(line);
      if (!event) continue;
      if (event.type === 'join') players.add(event.name);
      else players.delete(event.name);
    }
  };

  return {
    read() {
      const current = resolveLogPath(pathSpec);
      const info = statSync(current); // throws ENOENT: the caller marks the server unknown
      if (!primed || current !== activePath || info.ino !== ino || info.size < offset) {
        return baseline(current);
      }
      if (info.size === offset) return [...players];

      const length = info.size - offset;
      const buffer = Buffer.allocUnsafe(length);
      const fd = openSync(current, 'r');
      try {
        readSync(fd, buffer, 0, length, offset);
      } finally {
        closeSync(fd);
      }
      offset = info.size;

      const text = carry + buffer.toString('utf8');
      const lastNewline = text.lastIndexOf('\n');
      carry = lastNewline === -1 ? text : text.slice(lastNewline + 1);
      if (lastNewline !== -1) apply(text.slice(0, lastNewline));
      return [...players];
    },
  };
}
