# Changelog

## 1.7.0 — 2026-12-23

- Auto-detected default log path: when a server has no explicit `logPath`, the watcher reads the
  panel's `GET /api/servers/{id}` (cached 5 min) for `dir` and `game_id` and uses the game's default
  log under `SERVER_FILES_ROOT` (default `/gameap`): `minecraft` → `logs/latest.log`, `sotf` →
  `config/logs/sotf_log_*.txt`. Nothing to configure per server once the panel's servers root is
  mounted (`GAMEAP_SERVERS_DIR=/srv/gameap`); an explicit `logPath` still wins and unknown games
  fall back to RCON.
- Plugin page: hint under the Log path field (Servers tab and per-server Discord tab) explaining
  the auto-detection.
- Docs updated (`feed.md`, `configuration.md` with `SERVER_FILES_ROOT`, `gameap-api.md`,
  `operations.md`).

## 1.6.0 — 2026-12-23

- Player feed from **Sons of the Forest** logs: `parsePlayerEvent` now understands the SOTF lines
  `Steam auth successful for client N with steam id ..., username <name>` (join) and
  `Unregistering client N with steam id ..., username <name>` (leave).
- `logPath` accepts a **glob or directory** (newest matching file is used and re-baselined when a
  new file appears), so per-run logs like `config/logs/sotf_log_*.txt` work without a symlink.
- The watcher no longer skips a server marked `unsupported` once a `logPath` is configured: adding
  the log path in the panel re-enables the feed on the next cycle.
- Docs updated (`bot/docs/feed.md`, `configuration.md`).

## 1.5.0 — 2026-12-23

- Server lifecycle announcements: the Discord Bot Config plugin subscribes to the panel's
  `SERVER_POST_START/STOP/RESTART` events (permission `listen_events` — grant it in Panel → Plugins
  → Discord Bot Config → Permissions after updating), records `kind: "server_action"` notices in
  storage (`lifecycle` queue: monotonic ids, cap 200, 7-day TTL, mutex) and serves them at
  `GET /api/plugins/discordconfig/notices`. Only user-initiated events are recorded (`user_id`
  present: panel UI and PAT API calls, including the bot's control commands); events without a user
  (Idle Auto-Stop via `gameap-servercontrol`, daemon) are ignored so their own `stopped` notices are
  not duplicated.
- `sections.notices.lifecycle = {start, stop, restart}` (default all true): three switches in the
  plugin's **Notices → Server actions** card; `sources.discordconfig` is managed automatically; the
  section validation, defaults and stored-bundle migration (adds `lifecycle` + self source once)
  were updated.
- Bot: new `serverActionEmbed` (start green, stop red, restart orange) and `buildNoticeEmbed` handle
  `kind: "server_action"` in EN and es-MX; `contract/notices.schema.json` documents `action` and
  `actor_id`.
- Docs and skills updated (plugin README, bot manual, contracts, operations permissions/troubleshooting).

## 1.4.0 — 2026-12-23

- Plugin page: the **Servers** tab now has an invite card ("Invite the bot to another Discord
  server"): builds the OAuth2 link from the application id in the bot presence
  (`presence.app.id`), with Copy link and Open invite link buttons; shows a hint when the bot is
  offline. The onboarding wizard reuses the same card (`ui/InviteCard.vue`, `invite.js`) instead
  of duplicating the link.

## 1.3.0 — 2026-12-22

- Gated commands (`/start`, `/stop`, `/restart`, `/rcon`) are now registered **visible to everyone**
  in Discord: `deployBody()` no longer sets `default_member_permissions: "0"`. Permissions are
  enforced at runtime only (`guardOperator`: `commandRoles.<command>` → `operatorRoleIds` →
  everyone, Administrator bypass unless `adminBypass: false`; denied members get the ephemeral
  "You are not allowed to use this command."). This removes the per-guild manual grants in Server
  Settings → Integrations (which drifted on every redeploy and hid `/start` in guilds without them).
- Removed `src/check-permissions.js`, `src/command-permissions.js`, their tests and the
  `check:permissions` npm script; `gating.test.js` now asserts all built-ins are registered visible.
  Custom commands marked `hidden: true` keep `default_member_permissions: "0"`.
- Docs updated (commands, operations visibility/onboarding/troubleshooting, architecture,
  development, custom commands, README).
- After deploying: run `docker exec gameap-bot node src/deploy-commands.js` once to clear the old
  hidden registration, then `Ctrl+R` in Discord.

## 1.2.0 — 2026-12-22

- Panel UI parity (plugin page): dropdowns, numeric inputs, date/time pickers, alerts, tabs, empty
  states and tables now use the panel's own controls instead of native HTML:
  - new `ui/` wrappers over `window.NaiveUI` (the panel exposes every naive-ui export globally; the
    plugin SDK does not externalize `naive-ui`): `Select` (`NSelect`), `NumberInput`
    (`NInputNumber`), `DateTimeInput` (`NDatePicker`), `Alert` (`NAlert`), `Field` (`NFormItem`);
  - the 16 native `<select>` and the native number/datetime inputs are gone (Guilds, Servers,
    Commands, Events, onboarding wizard, quick message);
  - bot actions table uses `GDataTable` + `GStatusBadge`; empty states use `GEmpty`; page tabs use
    `NTabs`/`NTabPane` when the panel exposes them (button tabs remain as harness fallback);
  - `GButton` palette follows the panel (green primary save, blue form submits, orange destructive
    rotate, black secondary, white neutral/back, red remove) with panel icons (`GIcon`) and
    `:loading` states on async actions.
- Skill `gameap-plugin-development` gained `references/panel-ui-components.md` (panel components,
  GButton palette, naive controls, theme tokens, anti-patterns, harness stubs).

## 1.1.0 — 2026-12-22

- The Discord bot configures **nothing**: the `/feed` and `/language` commands and the whole
  runtime-overrides mechanism are removed. Feed channel, server allowlist and language live only in
  the panel sections (Guilds tab: feed channel, allowlist, language; Servers tab: announce, plugin
  notices).
- Bot: now 8 commands (`servers`, `status`, `players`, `start`, `stop`, `restart`, `rcon`, `help`)
  plus per-guild custom commands; gated commands are `start`, `stop`, `restart`, `rcon`.
  `src/overrides.js`, `src/commands/feed.js`, `src/commands/language.js` and their tests removed;
  `config.js` no longer has override maps; locale resolution is guild → defaults → `en`;
  `feedTarget()` uses the guild's configured channel and the server `announce` flag only.
- Plugin: bundle is `{schemaVersion, revision, seeded, sections}` — the `overrides` member is gone
  (`ApplyOverride`, override validation, `/admin/overrides` and `/bot/overrides` routes removed);
  the stored bundle is migrated once (top-level `overrides` dropped, revision bumped). Page: the
  Overrides tab is gone; built-in command list for role assignments is the 8-command set.
- Plugin page: browser tab title no longer shows `@:title` (literal route meta + localized
  `document.title` on mount) — carried from 1.0.2.

### Upgrading from 1.0.x

1. Upload the 1.1.0 wasm in the panel (in-place update; stored data is migrated: `overrides` is
   dropped and the revision bumped).
2. Update the bot image to `ghcr.io/neyzerth/gameap-discord:1.1.0` (or `:latest`), `docker compose
   pull && docker compose up -d`.
3. Remove the old global commands from Discord once: `docker exec gameap-bot node
   src/deploy-commands.js` (drops `/feed` and `/language`).

## 1.0.2 — 2026-12-22

- Fix (plugin page): the browser tab title showed the literal `@:title` because the panel assigns
  `document.title` from the route meta without resolving `@:` translation references. The route meta
  now carries a literal title and the page sets a localized `document.title` on mount.

## 1.0.1 — 2026-12-22

- Fix: the panel → bot action inbox compared `expiresAt` (Unix seconds, as defined in
  `contract/inbox.example.json`) against `Date.now()` (milliseconds), so every queued action — test
  message, `sync_now`, re-register commands — was acknowledged as `expired` almost immediately.
  Expiry is now compared in Unix seconds; regression test added (`inbox.test.js`).

## 1.0.0 — 2026-12-22

First release of the unified repository: the GameAP panel plugin (`discordconfig`) and the
Discord bot are versioned and released together.

### Architecture

- Monorepo: `plugin/` (Go WASM + Vue, runs inside the GameAP panel) and `bot/` (Node 22 +
  discord.js v14), one `VERSION`, one CI workflow.
- Contracts under `contract/`: config bundle (`schemaVersion: 1`), presence, action inbox and the
  plugin notices schema (see [`docs/contracts.md`](docs/contracts.md)).
- The panel plugin is the single source of truth; the bot keeps no local configuration files and
  can run on a different server (outbound only).

### Added

- Panel plugin: bot presence (`POST /bot/ping`), panel → bot action inbox (`POST /admin/actions`,
  `GET /bot/inbox`, `POST /bot/ack`: send a message, apply now, re-register commands), onboarding
  progress (`GET/PUT /admin/onboarding`), `notices` section with migration default and status API
  (`GET /admin/status`).
- Panel page: Start tab with the onboarding wizard (connect `.env`/compose snippets, invite link,
  guilds, servers, test message), bot status header (online/offline, version, applied revision,
  "Apply now"), Notices tab, Bot tab with presence details, bridge token and recent actions. Saving
  a section queues `sync_now`; changes reach the bot in seconds without restarting it.
- Bot: generic notices relay (`GET /api/plugins/<id>/notices`; kinds `idle`, `stopped`, `message`;
  cursor per source and target), presence heartbeat, inbox polling, `schemaVersion` /
  `minBotVersion` checks, `message` embed support.
- Contracts and docs are English-only; `check-docs.mjs` validates links, anchors and leak patterns
  across `docs/`, `bot/docs/`, READMEs and code.

### Removed

- Bot: own idle auto-stop (`/autostop`, idle clock, `autoStop` config), UPS/NUT power watch
  (`power-watch`, `nut`, power embeds, `AUTOSTOP_*` / `POWER_*` env), local `config/*.json`
  fallback, `data/feeds.json` / `data/locale.json` / `data/autostop.json`, `BOT_CONFIG_AUTO_SEED`,
  `/bot/import`, `/bot/meta`, `DEFAULT_LOCALE`.
- Plugin: `power` section and page tab, `autostop` override kind, per-server `autoStop` fields
  (removed on upgrade by the migration).
- Repo: Spanish documentation mirrors; the plugin was a separate repository before this one.

### Upgrade notes

See [`docs/upgrade-1.0.md`](docs/upgrade-1.0.md).
