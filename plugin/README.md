# Discord Bot Config — GameAP plugin

Source of truth for the configuration of the **GameAP Discord bot**: the servers it knows, the
Discord guilds it serves, its custom slash commands, the power/event features and the runtime
overrides written by `/feed`, `/autostop` and `/language`. Everything is edited from the GameAP
panel; the bot polls the plugin with its PAT and applies a new revision without restarting.

The plugin never starts, stops or reads anything on a game server: it only uses `gameap-storage`,
so it declares **no privileged permissions** (importing any other host module would drag its whole
interface in and pull in grants the plugin does not need — `gameap-servers` alone links
`delete_server` → `manage_servers`).

## Requirements

- A GameAP panel with the plugin runtime (v4.5 or newer) and the plugin page slots
  (`server-tabs`, `admin-pages`).
- The Discord bot (`gameap-bot`) with a version that understands the config bundle (the
  `config-source.js` / `overrides.js` sync, `CONFIG_POLL_MS`, `BOT_CONFIG_TOKEN`,
  `BOT_CONFIG_AUTO_SEED` environment variables).

## Build

The plugin SDK lives inside the panel repository and is not published as a versioned Go module, so
the build uses a local checkout (`.deps/gameap`):

```bash
make deps     # git clone --depth 1 the panel at GAMEAP_VERSION (default: main)
make test     # pure validation logic, runs on the host
make build    # dist/discordconfig.wasm (builds the Vue page first)
make inspect  # list the host imports and guest exports of the wasm
```

Go 1.27 or newer, Node 22 for the page bundle. `GAMEAP_VERSION` can be a tag to build against the
panel you actually run (`git -C .deps/gameap describe --tags`).

## Install

1. Panel → **Plugins** → upload `dist/discordconfig.wasm`. No permissions to grant.
2. Open **Admin → Discord Bot**: the page shows `Not configured yet` until the bot seeds it.
3. On the **Bot access** tab, copy the **bridge token** into the bot's `.env` as
   `BOT_CONFIG_TOKEN`, and add `BOT_CONFIG_AUTO_SEED=true` for the first boot.
4. Restart the bot (`docker compose up -d --force-recreate` so the new `.env` is read). On its
   first poll it uploads its local `config/*.json` and `data/` overrides to the plugin.
5. Reload the page: `Configured` with a revision. From now on the plugin is the source of truth;
   you can remove `BOT_CONFIG_AUTO_SEED` (the seed only runs while the plugin has nothing stored).

## Page

The page uses the panel's own components (`GInput`, `GSwitch`, `GButton`, `GStatusBadge`, `GCard`,
`GIcon` from `@gameap/ui` / the panel's global `GButton`), so it looks and behaves like the rest of
the panel. There are no raw JSON editors: every section is parsed into forms.

- **Servers**: the game servers the bot knows — alias, label, emoji, player announcements, plugin
  notices, log path and per-server auto-stop (`0 hours` = off; the hint next to it says so). Servers
  are added from the panel's server list (id, name and game) instead of typing an id.
- **Guilds**: defaults and per-Discord-server settings — feed channel (picker of the guild's text
  channels), servers allowlist (toggles per configured server, or "All servers"), operator roles
  and per-command roles (chip pickers with role names), language (`en`, `es-MX`), admin bypass.
  Discord server names come from the bot (`/bot/meta`); when a name is not there yet the id is
  shown/typed instead.
- **Power**: UPS/NUT watch (host, port, UPS name, thresholds), servers to stop (toggles) and
  channels per guild (guild picker + channel picker).
- **Events**: structured list (date/time, channel picker, message) instead of JSON.
- **Commands**: structured editor per guild — description, server, ephemeral/hidden, single command
  or subcommands, RCON template lines and typed options. Saving emits `config/commands.json` shape
  and the bot re-registers each guild's set on its next poll.
- **Overrides**: the runtime overrides the bot wrote (`/feed`, `/autostop`, `/language`) with
  readable targets/values and a button to clear one.
- **Bot access**: the bridge token (works over plain HTTP via a copy fallback, rotate/regenerate)
  and how the bot uses it.
- Every server page gets a **Discord** tab to configure that server without leaving the page.

The page is responsive (tables become cards on mobile) and follows the panel light/dark theme via
the `--gameap-*` tokens; there is no separate dark CSS.

## HTTP API

Served under `/api/plugins/discordconfig/…`. Reads accept the bot's PAT (`RequiresAuth`); admin
routes require a panel admin session; `/bot/*` requires both the PAT and the bridge token in the
`X-Bot-Token` header.

| Route | Methods | Auth | Purpose |
|---|---|---|---|
| `/config` | GET | session or PAT | The whole bundle: `revision`, `seeded`, `sections{servers,guilds,commands,power,event}`, `overrides{feeds,autostop,locales}` and `discord` (guild/channel/role names reported by the bot) |
| `/admin/config` | PUT | admin | `{section, value}` — validate and replace one section |
| `/admin/import` | POST | admin | Replace the whole bundle |
| `/admin/overrides` | PUT | admin | `{kind, key, value}` — set one override (`value: null` clears it) |
| `/admin/bridge` | GET, POST | admin | Read or rotate the bridge token |
| `/bot/overrides` | POST | PAT + bridge token | Set/clear one runtime override (used by the bot's slash commands) |
| `/bot/import` | POST | PAT + bridge token | First-time seed of an empty plugin from the bot's local files |
| `/bot/meta` | POST | PAT + bridge token | Discord names for the page: guilds, text channels and roles (stored in `discord/meta`, separate from the bundle so it never bumps its revision) |

## Storage

One document in `gameap-storage` under the key `bundle` (the revision bumps on every change; the
bot applies on a new revision and skips identical writes). The bridge token lives in
`bridge/token`, separate from the bundle, so it is never part of the read route.

Sections are stored as raw JSON objects after validation, so keys written by a newer bot survive a
round trip through this page. Validation covers the shape the bot depends on: numeric ids written
as strings, unique aliases, auto-stop ranges (`hours` > 0 and ≤ 168, `warnMinutes`/`graceMinutes`
0–120), locale tags, command definitions (name pattern, built-in collisions, template `{}`
placeholders vs options, RCON template safety — no `;` or line breaks), power ranges and event
dates/content.

## Security notes

- The bridge token is shown only on the admin page (`AdminOnly` routes). Rotating it invalidates the
  old one immediately; update `BOT_CONFIG_TOKEN` and recreate the bot container after rotating.
- Write routes are never exposed without `AdminOnly` unless they also check the bridge token.
- The plugin cannot touch game servers or node files, and holds no secrets beyond its bridge token.

## Layout

```
main.go        plugin service (GetInfo/Initialize/Shutdown)
http.go        routes, handlers, storage and bridge-token IO (wasip1)
store.go       pure bundle model, validation and mutations (host-testable)
store_test.go  validation and revision tests
ui.go          embedded page bundle
frontend/      Vue page (admin page + per-server Discord tab), built by vite
tools/inspect  lists host imports / guest exports of the wasm
```
