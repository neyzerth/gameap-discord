// Multi-guild configuration resolution. Everything that depends on "which
// discord server / who" lives here, so adding a new guild is a JSON edit.

import { readFileSync } from 'node:fs';
import { resolveAutoStop } from './autostop.js';
import { normalizePowerConfig } from './power.js';
import { normalizeEventConfig } from './events.js';
import { BASE_LOCALE, canonicalTag, isSupported } from './i18n/index.js';

const SERVERS_FILE = () => process.env.SERVERS_FILE ?? './config/servers.json';
const GUILDS_FILE = () => process.env.GUILDS_FILE ?? './config/guilds.json';
// Optional on purpose: without this file (or with `enabled: false`) the power
// watch never starts and the bot behaves exactly as before. See docs/power.md.
const POWER_FILE = () => process.env.POWER_FILE ?? './config/power.json';
// Optional too: scheduled one-shot messages (see docs/events.md).
const EVENT_FILE = () => process.env.EVENT_FILE ?? './config/event.json';

let serversFile = null;
let guildsFile = null;
let overrides = {}; // runtime /feed toggles: { "<guildId>:<serverId>": true|false|{on, channelId} }
// Where the base config comes from: 'files' (local config/*.json, the bootstrap
// and the fallback) or 'plugin' (the panel plugin `discordconfig`, the source of
// truth; see config-source.js).
let source = 'files';

export function configSource() {
  return source;
}

function ensure() {
  if (serversFile && guildsFile) return;
  serversFile = JSON.parse(readFileSync(SERVERS_FILE(), 'utf8'));
  guildsFile = JSON.parse(readFileSync(GUILDS_FILE(), 'utf8'));
}

// Injects the servers/guilds sections served by the panel plugin.
export function applyPluginSections({ servers, guilds } = {}) {
  serversFile = servers && typeof servers === 'object' ? servers : {};
  guildsFile = guilds && typeof guilds === 'object' ? guilds : { defaults: {}, guilds: {} };
  source = 'plugin';
}

export function reloadConfig() {
  serversFile = null;
  guildsFile = null;
  source = 'files';
  powerFile = null;
  powerSeen = false;
  eventFile = null;
  eventSeen = false;
  ensure();
}

// Test hook: inject config objects without touching the filesystem.
export function __setConfig(servers, guilds) {
  serversFile = servers;
  guildsFile = guilds;
}

export function setOverrides(next) {
  overrides = next ?? {};
}

let autoStopOverrides = {};

export function setAutoStopOverrides(next) {
  autoStopOverrides = next ?? {};
}

// Idioma elegido con /language (se guarda en data/locale.json), por guild.
let localeOverrides = {};

export function setLocaleOverrides(next) {
  localeOverrides = next ?? {};
}

// Read access to the current override maps (overrides.js merges a new value
// into them before persisting).
export function currentFeeds() {
  return overrides;
}

export function currentAutoStop() {
  return autoStopOverrides;
}

export function currentLocales() {
  return localeOverrides;
}

// Idioma efectivo de un guild: override de /language -> guild -> defaults ->
// DEFAULT_LOCALE del entorno -> idioma base. Un valor que no corresponda a ningún
// catálogo se ignora (no se sirve medio idioma): se pasa al siguiente candidato.
export function localeFor(guildId) {
  ensure();
  const candidates = [
    localeOverrides[String(guildId)],
    guildsFile.guilds?.[String(guildId)]?.locale,
    guildsFile.defaults?.locale,
    process.env.DEFAULT_LOCALE,
    BASE_LOCALE,
  ];
  for (const candidate of candidates) {
    if (isSupported(candidate)) return canonicalTag(candidate);
  }
  return BASE_LOCALE;
}

// De dónde sale el idioma efectivo, para poder explicarlo en /language.
export function localeSource(guildId) {
  ensure();
  const candidates = [
    ['override', localeOverrides[String(guildId)]],
    ['guild', guildsFile.guilds?.[String(guildId)]?.locale],
    ['defaults', guildsFile.defaults?.locale],
    ['env', process.env.DEFAULT_LOCALE],
  ];
  for (const [source, candidate] of candidates) {
    if (isSupported(candidate)) return source;
  }
  return 'base';
}

// Config efectiva del auto-apagado para un servidor (override -> config -> desactivado).
export function autoStopConfig(serverId) {
  ensure();
  return resolveAutoStop(serverId, { servers: serversFile, overrides: autoStopOverrides });
}

// --- Corte de energía (opcional: ver docs/power.md) -------------------------------
//
// config/power.json es opcional: sin archivo (o con `enabled: false`) el vigilante
// de energía nunca arranca y el bot se comporta igual que siempre.

let powerFile = null;
let powerSeen = false;

function readPowerFile() {
  if (!powerSeen) {
    powerSeen = true;
    try {
      powerFile = JSON.parse(readFileSync(POWER_FILE(), 'utf8'));
    } catch {
      powerFile = null; // no file at all = feature off
    }
  }
  return powerFile;
}

// Config normalizada, o null cuando la función está apagada o incompleta.
export function powerConfig() {
  return normalizePowerConfig(readPowerFile());
}

// El archivo crudo: permite distinguir "apagado" de "mal configurado" en los logs.
export function powerConfigRaw() {
  return readPowerFile();
}

// Injects the power section served by the panel plugin (null/{} = feature off).
export function applyPluginPower(raw) {
  powerFile = raw && typeof raw === 'object' ? raw : null;
  powerSeen = true;
}

// Mensajes programados (config/event.json). Mismo patrón que power: el archivo es
// opcional y sin él la función queda apagada.
let eventFile = null;
let eventSeen = false;

function readEventFile() {
  if (!eventSeen) {
    eventSeen = true;
    try {
      eventFile = JSON.parse(readFileSync(EVENT_FILE(), 'utf8'));
    } catch {
      eventFile = null; // sin archivo = función apagada
    }
  }
  return eventFile;
}

// Config normalizada, o null cuando la función está apagada o sin entradas válidas.
export function eventConfig() {
  return normalizeEventConfig(readEventFile());
}

export function eventConfigRaw() {
  return readEventFile();
}

// Injects the event section served by the panel plugin (null/{} = feature off).
export function applyPluginEvent(raw) {
  eventFile = raw && typeof raw === 'object' ? raw : null;
  eventSeen = true;
}

// A dónde van los avisos de un servidor dentro de un guild: el mapeo explícito de
// config/power.json o el canal del feed de ese guild. Un guild que no puede ver el
// servidor no recibe nada (misma allowlist que los comandos y el feed).
export function powerChannel(guildId, serverId) {
  ensure();
  if (!canUseServer(guildId, serverId)) return null;
  const configured = readPowerFile()?.channels?.[String(guildId)];
  return configured ? String(configured) : (guildConfig(guildId).feedChannelId ?? null);
}

// Test hook: igual que __setConfig, pero para la config de energía.
export function __setPowerConfig(raw) {
  powerFile = raw;
  powerSeen = true;
}

export function allServers() {
  ensure();
  return serversFile;
}

export function serverMeta(serverId) {
  ensure();
  return serversFile[String(serverId)] ?? {};
}

// Optional: when a server exposes its own log to the bot, the feed reads it
// instead of asking the panel for `rcon/players` (see docs/feed.md).
export function logPathFor(serverId) {
  const path = serverMeta(serverId).logPath;
  return typeof path === 'string' && path.trim() ? path.trim() : null;
}

export function knownServerIds() {
  ensure();
  return Object.keys(serversFile);
}

export function guildConfig(guildId) {
  ensure();
  const defaults = guildsFile.defaults ?? {};
  const guild = guildsFile.guilds?.[String(guildId)] ?? {};
  return { ...defaults, ...guild };
}

export function resolveServer(input) {
  ensure();
  const key = String(input ?? '').trim().toLowerCase();
  if (!key) return null;
  if (serversFile[key]) return key;
  const hit = Object.entries(serversFile).find(
    ([, meta]) => String(meta.alias ?? '').toLowerCase() === key,
  );
  return hit ? hit[0] : null;
}

export function canUseServer(guildId, serverId) {
  const list = guildConfig(guildId).servers;
  return !Array.isArray(list) || list.includes(String(serverId));
}

function overrideFor(guildId, serverId) {
  return overrides[`${guildId}:${serverId}`];
}

export function isAnnounceOn(guildId, serverId) {
  ensure();
  const ov = overrideFor(guildId, serverId);
  if (typeof ov === 'object' && ov !== null) return ov.on !== false;
  return ov ?? Boolean(serversFile[String(serverId)]?.announce);
}

// Which channel (if any) this server announces to, inside this guild.
// Resolution order: runtime override channel -> guild feeds[server] -> guild feedChannelId
//
// A guild only receives the feed of a server it can see: `servers` is the single
// allowlist for "this guild knows about that server". Without this check any
// guild with a `feedChannelId` would receive every `announce` server's feed —
// including servers it cannot use, and that it cannot silence with `/feed`
// either, because that command resolves the server through the same allowlist.
export function feedTarget(guildId, serverId) {
  ensure();
  if (!canUseServer(guildId, serverId)) return null;
  if (!isAnnounceOn(guildId, serverId)) return null;

  const cfg = guildConfig(guildId);
  const ov = overrideFor(guildId, serverId);
  const channelId =
    (typeof ov === 'object' && ov?.channelId) ||
    cfg.feeds?.[String(serverId)] ||
    cfg.feedChannelId ||
    null;

  return channelId;
}

// Servers that need polling (once each, regardless of how many guilds listen).
// Un servidor sin feed pero con auto-apagado también se sondea: el reloj de
// inactividad se alimenta del mismo ciclo.
export function pluginNoticesEnabled(serverId) {
  ensure();
  return Boolean(serversFile[String(serverId)]?.pluginNotices);
}

export function pollTargets() {
  ensure();
  return Object.entries(serversFile)
    .filter(([id, meta]) => meta.announce || autoStopConfig(id) !== null || meta.pluginNotices)
    .map(([id]) => id);
}
