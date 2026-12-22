// In-memory configuration of the bot. The panel plugin `discordconfig` is the
// only source of truth: config-source.js validates the bundle it serves and
// injects the sections here. Nothing is read from local config files.

import { normalizeEventConfig } from './events.js';
import { BASE_LOCALE, canonicalTag, isSupported } from './i18n/index.js';

let servers = {};
let guilds = { defaults: {}, guilds: {} };
let overrides = {}; // runtime /feed toggles: { "<guildId>:<serverId>": true|false|{on, channelId} }
let localeOverrides = {}; // runtime /language overrides: { "<guildId>": "es-MX" }
let eventSection = null; // raw sections.event
let noticesSection = null; // raw sections.notices

const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

// Injects the servers/guilds sections served by the panel plugin.
export function applyPluginSections({ servers: nextServers, guilds: nextGuilds } = {}) {
  servers = isObject(nextServers) ? nextServers : {};
  guilds = isObject(nextGuilds) ? nextGuilds : { defaults: {}, guilds: {} };
}

// Injects the event section (scheduled one-shot messages).
export function applyPluginEvent(raw) {
  eventSection = isObject(raw) ? raw : null;
}

// Injects the notices section: which other plugins may send notices.
export function applyPluginNotices(raw) {
  noticesSection = isObject(raw) ? raw : null;
}

// Test hook: inject config objects without the panel source.
export function __setConfig(nextServers, nextGuilds) {
  servers = isObject(nextServers) ? nextServers : {};
  guilds = isObject(nextGuilds) ? nextGuilds : { defaults: {}, guilds: {} };
}

export function setOverrides(next) {
  overrides = next ?? {};
}

export function setLocaleOverrides(next) {
  localeOverrides = next ?? {};
}

export function currentFeeds() {
  return overrides;
}

export function currentLocales() {
  return localeOverrides;
}

// Idioma efectivo de un guild: override de /language -> guild -> defaults ->
// idioma base. Un valor que no corresponda a ningún catálogo se ignora (no se
// sirve medio idioma): se pasa al siguiente candidato.
export function localeFor(guildId) {
  const candidates = [
    localeOverrides[String(guildId)],
    guilds.guilds?.[String(guildId)]?.locale,
    guilds.defaults?.locale,
    BASE_LOCALE,
  ];
  for (const candidate of candidates) {
    if (isSupported(candidate)) return canonicalTag(candidate);
  }
  return BASE_LOCALE;
}

// De dónde sale el idioma efectivo, para poder explicarlo en /language.
export function localeSource(guildId) {
  const candidates = [
    ['override', localeOverrides[String(guildId)]],
    ['guild', guilds.guilds?.[String(guildId)]?.locale],
    ['defaults', guilds.defaults?.locale],
  ];
  for (const [source, candidate] of candidates) {
    if (isSupported(candidate)) return source;
  }
  return 'base';
}

export function eventConfig() {
  return normalizeEventConfig(eventSection);
}

export function eventConfigRaw() {
  return eventSection;
}

// Plugin ids whose notices the bot polls. The `notices` section is a map
// `{ sources: { <pluginId>: { enabled?: boolean } } }`; until the panel exposes
// it (or when it is empty) the Idle Auto-Stop plugin is the default source.
export function noticeSources() {
  const sources = noticesSection?.sources;
  if (isObject(sources)) {
    return Object.entries(sources)
      .filter(([, value]) => value?.enabled !== false)
      .map(([id]) => id)
      .filter((id) => /^[a-z0-9_-]{1,64}$/.test(id));
  }
  return ['autostop'];
}

export function allServers() {
  return servers;
}

export function serverMeta(serverId) {
  return servers[String(serverId)] ?? {};
}

// Optional: when a server exposes its own log to the bot, the feed reads it
// instead of asking the panel for `rcon/players` (see bot/docs/feed.md).
export function logPathFor(serverId) {
  const path = serverMeta(serverId).logPath;
  return typeof path === 'string' && path.trim() ? path.trim() : null;
}

export function knownServerIds() {
  return Object.keys(servers);
}

export function guildConfig(guildId) {
  const defaults = guilds.defaults ?? {};
  const guild = guilds.guilds?.[String(guildId)] ?? {};
  return { ...defaults, ...guild };
}

export function resolveServer(input) {
  const key = String(input ?? '').trim().toLowerCase();
  if (!key) return null;
  if (servers[key]) return key;
  const hit = Object.entries(servers).find(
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
  const ov = overrideFor(guildId, serverId);
  if (typeof ov === 'object' && ov !== null) return ov.on !== false;
  return ov ?? Boolean(servers[String(serverId)]?.announce);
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

// Per-server switch for notices relayed from other plugins (announcements and
// idle auto-stop warnings go to the guild's feed channel when this is on).
export function pluginNoticesEnabled(serverId) {
  return Boolean(servers[String(serverId)]?.pluginNotices);
}

// Servers that need polling (once each, regardless of how many guilds listen).
export function pollTargets() {
  return Object.entries(servers)
    .filter(([, meta]) => meta.announce || meta.pluginNotices)
    .map(([id]) => id);
}
