# Changelog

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
