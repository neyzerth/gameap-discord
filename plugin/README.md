# Discord Bot Config — GameAP plugin (control plane)

The plugin inside the **GameAP panel** that owns the configuration and control of the **GameAP
Discord bot** (`bot/` in this repository): the servers it knows, the Discord guilds it serves,
its custom slash commands, the scheduled events, the notice sources, the onboarding wizard, the
bot presence and the panel → bot action inbox (send a message, apply now, re-register commands).
The bot polls the plugin with its PAT and applies a new revision without restarting; the plugin
page never needs to reach the bot.

The plugin never starts, stops or reads anything on a game server: its only host module is
`gameap-storage`. Since 1.5.0 it subscribes to the panel's server lifecycle events
(`SERVER_POST_START/STOP/RESTART`) to queue `server_action` notices, so it declares the
`listen_events` permission — **grant it in Panel → Plugins → Permissions after updating** (an update
does not widen a plugin's grants; without it the panel logs `plugin subscribes to events without the
listen_events grant` and no lifecycle notices are recorded). It still avoids importing other host
modules (`gameap-servers` alone links `delete_server` → `manage_servers`). The two halves and their JSON contracts are described in
[`docs/architecture.md`](../docs/architecture.md) and [`docs/contracts.md`](../docs/contracts.md).

## Requirements

- A GameAP panel with the plugin runtime (v4.5 or newer) and the plugin page slots
  (`server-tabs`, `admin-pages`).
- The Discord bot (`bot/`) with a version that understands the config bundle (`schemaVersion: 1`,
  `minBotVersion`) — the page warns when the bot version does not match the plugin version.

## Build

The plugin SDK lives inside the panel repository and is not published as a versioned Go module, so
the build uses a local checkout (`.deps/gameap`):

```bash
make deps     # git clone --depth 1 the panel at GAMEAP_VERSION (default: v4.5.11)
make test     # pure validation/inbox/presence logic, runs on the host
make build    # dist/discordconfig.wasm (builds the Vue page first)
make inspect  # list the host imports and guest exports of the wasm
```

Go 1.27 or newer, Node 22 for the page bundle. The version comes from the repo `VERSION` file (passed
to the wasm with `-ldflags` and injected into the page as `__APP_VERSION__`).

## Install

1. Panel → **Plugins** → upload `dist/discordconfig.wasm`. No permissions to grant.
2. Open **Admin → Discord Bot**: the **Start** tab runs the onboarding wizard — copy the generated
   `.env` / compose snippet (with the bridge token already filled in), start the bot, invite it,
   pick guilds/channels and servers, send a test message and finish.
3. Nothing to edit by hand in the bot: the plugin is the only source of truth; the bot's `.env`
   only carries `DISCORD_TOKEN`, `GAMEAP_API_URL`, `GAMEAP_TOKEN` and `BOT_CONFIG_TOKEN` (see
   `bot/.env.example`).

## Page

The page uses the panel's own components (`GInput`, `GSwitch`, `GButton`, `GStatusBadge`, `GCard`,
`GIcon`, `GEmpty`, `GDataTable` from `@gameap/ui` / the panel's global `GButton`; `NSelect`,
`NInputNumber`, `NDatePicker`, `NFormItem`, `NAlert` and `NTabs` read from the panel's global
`window.NaiveUI` through the `frontend/src/ui/` wrappers), so dropdowns, inputs, alerts, tabs and
tables match the rest of the panel. There are no raw JSON editors: every section is parsed into
forms. The **Servers** tab also shows an invite card to add the bot to another Discord server: the link is built from the application id the bot reports in its presence.

- **Start** (*Inicio*): bot status (online/offline, version, applied revision, "Apply now" when the
  bot is behind) and, until the onboarding is finished, the onboarding wizard: connect the bot
  (`.env` + compose snippets), invite it (OAuth URL), pick guilds/feed channels/language, pick game
  servers, send a test message and apply. "Run onboarding again" reopens it.
- **Servers**: the game servers the bot knows — alias, label, emoji, player announcements, plugin
  notices and log path (`logPath` requires the bot container to mount the logs; otherwise the feed
  uses RCON). Servers are added from the panel's server list (id, name and game).
- **Guilds**: defaults and per-Discord-server settings — feed channel (picker of the guild's text
  channels), servers allowlist (toggles per configured server, or "All servers"), operator roles
  and per-command roles (chip pickers with role names), language (`en`, `es-MX`), admin bypass.
  Discord server names come from the bot presence; when a name is not there yet the id is shown.
- **Notices**: the sources of notices relayed to Discord (`notices.sources`, e.g. `autostop`).
  An enabled source is polled by the bot at `GET /api/plugins/<id>/notices`; notices go to the feed
  channel of each guild whose server has "Announce plugin notices" on, or to an explicit channel id.
- **Server actions**: three switches (`notices.lifecycle.start/stop/restart`, all on by default) for
  the plugin's own `server_action` notices. When a panel user starts, stops or restarts a server
  (including through the bot commands), the plugin records the event and the bot announces it in the
  feed channel; events without a user (e.g. Idle Auto-Stop) are ignored so their owners' notices are
  not duplicated. The plugin manages its own `discordconfig` source in `notices.sources`
  automatically.
- **Events**: structured list (date/time, channel picker, message).
- **Commands**: structured editor per guild — description, server, ephemeral/hidden, single command
  or subcommands, RCON template lines and typed options. The bot re-registers each guild's set on
  its next applied revision.
- **Bot** (*Bot access*): the bridge token (works over plain HTTP via a copy fallback,
  rotate/regenerate), presence details (tag, application id, guilds, latency, applied revision) and
  the last actions of the inbox with their outcome.
- Every server page gets a **Discord** tab to configure that server without leaving the page.

The page is responsive (tables become cards on mobile) and follows the panel light/dark theme via
the `--gameap-*` tokens; there is no separate dark CSS.

## HTTP API

Served under `/api/plugins/discordconfig/…`. Reads accept the bot's PAT (`RequiresAuth`); admin
routes require a panel admin session; `/bot/*` requires both the PAT and the bridge token in the
`X-Bot-Token` header.

| Route | Methods | Auth | Purpose |
|---|---|---|---|
| `/config` | GET | session or PAT | The bundle: `schemaVersion`, `revision`, `seeded`, `minBotVersion`, `sections{servers,guilds,commands,event,notices}`, plus read-only `presence` and `discord` (guild/channel/role names derived from the presence) |
| `/notices` | GET | session or PAT | Lifecycle notices (`{items: [{id, kind: "server_action", action, at, server_id, actor_id?}]}`, newest last, bounded to 200 / 7 days) |
| `/admin/config` | PUT | admin | `{section, value}` — validate and replace one section |
| `/admin/import` | POST | admin | Replace the whole bundle |
| `/admin/actions` | POST | admin | Queue a panel → bot action: `send_message` (`{channelId, title?, text?}`), `sync_now`, `reregister_commands` |
| `/admin/status` | GET | admin | `{presence, inbox, onboarding, plugin:{version, minBotVersion, schemaVersion}}` |
| `/admin/onboarding` | GET, PUT | admin | Read or update the wizard progress: `{done?, skipped?, testOk?}` |
| `/admin/bridge` | GET, POST | admin | Read or rotate the bridge token |
| `/bot/ping` | POST | PAT + bridge token | Bot presence heartbeat (version, app id, guilds/channels/roles, latency, applied revision) |
| `/bot/inbox` | GET | PAT + bridge token | Queued actions after `?after=<id>` |
| `/bot/ack` | POST | PAT + bridge token | Acknowledge one executed action: `{id, ok, error?, result?}` |

## Storage

`gameap-storage` keys, all separate from each other:

| Key | Content |
|---|---|
| `bundle` | The configuration document (`schemaVersion`, `revision`, `seeded`, `sections`). The revision bumps on every change so the bot notices; identical writes are skipped. |
| `lifecycle` | Queue of `server_action` notices recorded from panel server start/stop/restart events (ids monotonic, capped at 200, entries expire after 7 days). |
| `presence` | Last bot heartbeat (overwritten by `/bot/ping`; never bumps the bundle revision). |
| `inbox` | Panel → bot action queue: `{nextId, items}` (last 50; actions expire after 10 minutes). |
| `onboarding` | Wizard progress: `{doneAt, testOkAt, skippedAt}`. |
| `bridge/token` | The `X-Bot-Token` secret (never part of the read routes). |

Sections are stored as raw JSON objects after validation, so keys written by a newer bot survive a
round trip through this page. Validation covers the shape the bot depends on: numeric ids written
as strings, unique aliases, locale tags, command definitions (name pattern, built-in collisions,
template `{}` placeholders vs options, RCON template safety — no `;` or line breaks), event
dates/content and the notices sources (`notices.sources` plugin ids). Presence, inbox and onboarding
have their own validators in `control.go`.

On upgrade the plugin migrates the stored document once per change and bumps the revision: from
0.2.x it drops the `power` section, the `autostop` override kind and each server's `autoStop`
block; from 1.0.x it drops the top-level `overrides` member (the bot no longer configures anything
or writes runtime overrides: `/feed` and `/language` were removed, feed channel/language/announce
are edited in the Guilds and Servers tabs only). The `notices` section gets its default (`autostop`
enabled when some server has plugin notices on). Those removed features live in their own plugins
(Idle Auto-Stop, and a future power plugin); the bot only relays their notices.

## Security notes

- The bridge token is shown only on the admin page (`AdminOnly` routes). Rotating it invalidates the
  old one immediately; update `BOT_CONFIG_TOKEN` and recreate the bot container after rotating
  (the only change that still needs a container restart).
- Write routes are never exposed without `AdminOnly` unless they also check the bridge token.
- The plugin cannot touch game servers or node files, and holds no secrets beyond its bridge token.
- The Discord bot token never reaches the panel.

## Layout

```
main.go         plugin service (GetInfo/Initialize/Shutdown)
http.go         routes, handlers, storage and bridge-token IO (wasip1)
store.go        pure bundle model, validation and migrations (host-testable)
control.go      pure presence/inbox/onboarding/notices model (host-testable)
store_test.go   bundle, migration and notices validation tests
control_test.go presence, inbox and onboarding tests
ui.go           embedded page bundle
frontend/       Vue page (admin page + per-server Discord tab), built by vite
tools/inspect   lists host imports / guest exports of the wasm
```