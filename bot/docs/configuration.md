# Configuration

The bot has **no local configuration files**. Everything it knows — servers, Discord guilds,
custom commands, scheduled events and notice sources — lives in the **Discord Bot Config**
GameAP panel plugin (`discordconfig`) and is edited in the panel at **Admin → Discord Bot**.

The bot host only keeps:

```
.env                  secrets and runtime knobs (chmod 600, never in the repo)
data/state.json       runtime state: feed baselines, notice cursors, last inbox id
```

`data/state.json` is disposable runtime state, not configuration. Deleting it is safe (the bot
re-creates it and starts with a silent baseline); see [state.json](#statejson).

## Where the configuration lives

The plugin stores one **config bundle** in the panel's `gameap-storage` and serves it at
`GET /api/plugins/discordconfig/config`:

```json
{
  "schemaVersion": 1,
  "revision": 12,
  "seeded": true,
  "minBotVersion": "1.0.0",
  "sections": { "servers": {}, "guilds": {}, "commands": {}, "event": {}, "notices": {} },
  "overrides": { "feeds": {}, "locales": {} },
  "discord": {}
}
```

| Part | What it holds |
|---|---|
| `sections.servers` | The game servers the bot knows, keyed by panel server id |
| `sections.guilds` | `defaults` plus one entry per Discord guild |
| `sections.commands` | Per-guild custom slash commands (RCON shortcuts) — see [custom-commands.md](custom-commands.md) |
| `sections.event` | Scheduled one-shot messages — see [events.md](events.md) |
| `sections.notices` | Which other panel plugins may publish notices the bot relays (`sources` map) |
| `overrides.feeds` | Runtime `/feed` overrides (`<guildId>:<serverId>` → `{ on, channelId }`) |
| `overrides.locales` | Runtime `/language` overrides (`<guildId>` → locale tag) |
| `discord` | Read-only guild/channel/role names reported by the bot for the page pickers |

`schemaVersion` and `minBotVersion` are part of the contract between the plugin and the bot: the bot
understands `schemaVersion: 1` and ignores a bundle with a different major version. See
[plugin/README.md](../../plugin/README.md) for the plugin side, the page and the HTTP routes.

### `servers` section

Key = server id in the panel (numeric string). A server not present here **does not exist** for the
bot: it is not listed by `/servers`, not accepted by commands and cannot have a feed.

| Field | Required | Effect |
|---|---|---|
| `alias` | recommended | Short name for commands (`/start mc-survival`) and autocomplete; unique and lowercase |
| `label` | recommended | Nice name in embeds (`MC Survival`) |
| `emoji` | no | Embed title prefix (`🎲 MC Survival`) |
| `announce` | no | `true` = the watcher polls it for player joins/leaves (feed) |
| `pluginNotices` | no | `true` = relay notices for this server from other plugins (e.g. Idle Auto-Stop) to its feed channel |
| `logPath` | no | Container path of the server's log (`/gameap/...`) so the feed reads the log instead of RCON — see [feed.md](feed.md) |

A server with `pluginNotices: true` is polled even without `announce: true` (its notices still need
the feed channel resolution), but without `announce` there is no player feed.

### `guilds` section

```json
{
  "defaults": { "operatorRoleIds": [], "commandRoles": {}, "adminBypass": true, "feedChannelId": null, "servers": null, "locale": null },
  "guilds": {
    "123456789012345678": {
      "feedChannelId": "234567890123456789",
      "operatorRoleIds": ["456789012345678901"],
      "commandRoles": { "rcon": ["567890123456789012"] },
      "servers": ["8"],
      "feeds": { "8": "234567890123456789" },
      "locale": "es-MX"
    }
  }
}
```

| Field | Default | Effect |
|---|---|---|
| `operatorRoleIds` | `[]` | `[]` → **anyone** can use the control commands, unless `commandRoles` narrows one. With ids → only those holding one of those roles |
| `commandRoles` | `{}` | Roles **per command**: `{ "<command>": ["<role id>"] }`. It **replaces** `operatorRoleIds` for that command. An empty list means "not set" and inherits `operatorRoleIds` |
| `adminBypass` | `true` | `true` → a member with Discord's Administrator flag skips every role check. `false` → roles are mandatory even for admins |
| `servers` | `null` | `null` → sees all servers from `sections.servers`. With a list → only those ids. Also the allowlist for the **feed** and notices |
| `feedChannelId` | `null` | Default feed channel for that guild |
| `feeds` | `{}` | Per-server channel: `{ "<serverId>": "<channelId>" }` |
| `locale` | `null` | Language for this guild: `en`, `es-MX` or any BCP-47 tag (a regional variant is served by its language catalog). `null` → inherits `defaults.locale` |

`defaults` applies to guilds that don't declare the field. `commandRoles` inherits the same way and
**per command**: `defaults.commandRoles.rcon` applies to a guild that does not declare its own
`rcon`.

The role gate is resolved **per command** (`src/permissions.js`): `commandRoles.<command>` →
`operatorRoleIds` → **everyone**. An empty list means "not set"; `commandRoles.<command>` replaces
the operator list for that command instead of intersecting with it. Details in
[commands.md](commands.md).

A guild not configured in the panel can still use the commands (with the defaults), but has no
feed until an admin adds it in the panel or someone uses `/feed <server> on`.

### `notices` section

```json
{ "sources": { "autostop": { "enabled": true } } }
```

The bot polls `GET /api/plugins/<pluginId>/notices` for every source whose `enabled` is not `false`.
When the section is absent or has no `sources`, the default source is `autostop` (the Idle Auto-Stop
plugin). Notices are delivered to the server's feed channel when `pluginNotices` is on for that
server, or to an explicit `channel_id` carried by the notice.

### `commands` and `event` sections

- `commands` — per-guild custom slash commands that send a fixed RCON template; see
  [custom-commands.md](custom-commands.md).
- `event` — optional scheduled one-shot messages; see [events.md](events.md).

## Runtime overrides (`/feed` and `/language`)

The slash commands do not edit the configuration. They write **runtime overrides** through the
plugin with the bridge token:

```text
POST /api/plugins/discordconfig/bot/overrides
X-Bot-Token: <BOT_CONFIG_TOKEN>
{ "kind": "feeds" | "locales", "key": "...", "value": ... }
```

| Kind | Key | Value |
|---|---|---|
| `feeds` | `<guildId>:<serverId>` | `{ "on": true, "channelId": "<id>" }` or `{ "on": false }` |
| `locales` | `<guildId>` | A locale tag like `"es-MX"`, or `null` to clear the override |

The change is applied in memory immediately so the command answers with the new value; it is then
persisted to the panel bundle (`overrides.feeds` / `overrides.locales`) and visible on the plugin's
**Overrides** tab. If the panel write fails (or `BOT_CONFIG_TOKEN` is missing) the change stays
applied locally until the panel serves another revision, which wins. Runtime overrides are stored
only in the panel bundle, never in local override files.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `DISCORD_TOKEN` | — | Discord bot token (required) |
| `GAMEAP_API_URL` | `http://127.0.0.1:8025` | Panel API base URL (set the panel's reachable URL when the bot runs on another host) |
| `GAMEAP_TOKEN` | — | Panel PAT (required) with the abilities from [gameap-api.md](gameap-api.md#required-pat-abilities) |
| `BOT_CONFIG_TOKEN` | — | Bridge token shown on the plugin's **Bot access** tab. Required for presence pings, the action inbox and persisting `/feed`/`/language` overrides |
| `CONFIG_POLL_MS` | `30000` | How often the bot polls `GET /config` for a new revision (`0` disables polling) |
| `INBOX_POLL_MS` | `5000` | How often the bot drains the panel action inbox (`0` disables it) |
| `POLL_INTERVAL_MS` | `20000` | Watcher poll interval for players and notices |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |
| `STATE_FILE` | `./data/state.json` | Runtime state file (in Docker: `/app/data/state.json`) |
| `GAMEAP_SERVERS_DIR` | — | **Optional, compose only.** Host directory holding game server logs, mounted read-only at `/gameap`. Only needed when a server sets `logPath` |

`DISCORD_APP_ID` is not needed: `deploy-commands.js` resolves the application id from the token.

Without `BOT_CONFIG_TOKEN` the bot still runs and reads the configuration with its PAT, but presence
is not reported to the panel, the action inbox is not polled and `/feed`/`/language` overrides only
stay in memory.

## How hot reload works

1. An admin saves a section in **Admin → Discord Bot**. The plugin validates it, stores the bundle
   and bumps `revision`; the page also queues a `sync_now` action in the inbox.
2. The bot polls `GET /api/plugins/discordconfig/config` every `CONFIG_POLL_MS` (30 s) and its
   inbox every `INBOX_POLL_MS` (5 s). `sync_now` applies the bundle immediately (≤ 5 s); otherwise
   the next config poll applies it (≤ 30 s).
3. The bot applies the new revision in memory (**no restart**): servers, guilds, overrides and
   notices are read live by the next watcher tick; a `commands` change re-registers the per-guild
   command sets in Discord; an `event` change restarts the event loop.
4. The bot reports the `appliedRevision` in its next presence ping, and the page shows the bot as
   up to date.

```mermaid
flowchart LR
  PAGE["Panel page<br/>Admin → Discord Bot"] --> PLG["discordconfig plugin<br/>bundle in gameap-storage"]
  BOT["gameap-bot"] -- "GET /config (PAT)<br/>every CONFIG_POLL_MS" --> PLG
  BOT -- "POST /bot/ping · /bot/overrides<br/>X-Bot-Token" --> PLG
  BOT -- "GET /bot/inbox · POST /bot/ack<br/>X-Bot-Token" --> PLG
  PLG -. "sync_now via inbox (≤ 5 s)" .-> BOT
  PLG -. "presence + appliedRevision" .-> PAGE
```

While the plugin is unreachable the bot keeps the last applied configuration in memory and retries
on the next poll (there is **no** local file fallback). While `seeded` is `false` the bot waits:
finish the onboarding in **Admin → Discord Bot** (or import a configuration there) and the next
poll applies it.

## Locale resolution

The bot resolves **one locale per guild**, taking the first candidate that maps to a catalog:

1. `/language` override for that guild (`overrides.locales` in the bundle).
2. `guilds.guilds["<GUILD_ID>"].locale` in the panel's `guilds` section.
3. `guilds.defaults.locale` in the panel's `guilds` section.
4. Base language: `en`.

A value with no catalog is ignored and resolution moves to the next candidate — and a regional
variant (`es-AR`, `es-419`) is served by the catalog of its language (`es-MX`). The locale affects
everything the bot writes in Discord; **command names stay in English** and console logs too.

`/language` with no argument shows the effective locale and where it comes from. `/language
locale:es-MX` stores an override in the panel bundle's `overrides.locales`; `/language
locale:auto` clears it (`null`), so the next resolution falls back to the panel's guild/default
configuration.

## Feed channel precedence

The watcher resolves who receives a server's feed with `feedTarget(guildId, serverId)`:

```mermaid
flowchart TD
  A["server in pollTargets()<br/>announce = true"] --> B{"isAnnounceOn<br/>guild + server"}
  B -- "override off" --> NO["does not announce"]
  B -- "override on / announce true" --> C{"override with channel?<br/>overrides.feeds"}
  C -- yes --> CH1["channel of the latest /feed"]
  C -- no --> D{"guild feeds?<br/>guilds.guilds[id].feeds"}
  D -- yes --> CH2["feeds[serverId]"]
  D -- no --> E{"guild feedChannelId?"}
  E -- yes --> CH3["feedChannelId"]
  E -- no --> NO2["does not announce"]
```

Short rule: **the `/feed` override beats the panel guild config**, and the panel guild config beats
nothing. The guild's `servers` list is always an allowlist first: a guild that cannot see a server
never receives its feed or notices.

## `state.json`

Only runtime state lives on the bot host:

```json
{
  "servers": { "8": { "players": ["alice"], "initialized": true, "unknown": false } },
  "feeds": { "123456789012345678:8": { "initialized": true } },
  "noticeCursors": { "<source>|8": 42 },
  "lastInboxId": 17
}
```

| Field | Meaning |
|---|---|
| `servers[<id>].players` | Last seen player list |
| `servers[<id>].initialized` | Baseline already done (the first read doesn't announce) |
| `servers[<id>].unknown` | The last poll failed: stay quiet and don't invent departures |
| `feeds["<guild>:<id>"].initialized` | That subscription already started silently |
| `noticeCursors["<source>\|<serverId or channel:id>"]` | Last notice id delivered for that source and target |
| `lastInboxId` | Last panel inbox action id processed |
| `events.sent` (optional) | Scheduled messages already posted / given up on |

Deleting the file is safe: the watcher recreates it and does a baseline. You lose baselines, notice
cursors and inbox position, but **no configuration** — that lives only in the panel plugin.

## Applying changes

| Change | How it applies |
|---|---|
| Any section, override or onboarding step in the panel plugin | Next config poll (≤ `CONFIG_POLL_MS`) or immediately via the page's `sync_now` action (≤ `INBOX_POLL_MS`), no restart |
| `/feed` or `/language` from Discord | Applied in memory at once, persisted through `POST /bot/overrides` |
| `.env` | Recreate the container: `docker compose up -d --force-recreate` |
| Bot code (`src/commands/`, built-ins) | `npm run deploy` (global registration) + `docker compose pull && docker compose up -d` |
