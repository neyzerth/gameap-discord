# Contracts

The two halves talk through the panel HTTP API and the JSON documents in
[`contract/`](../contract/README.md):

- **Config bundle** — `GET /api/plugins/discordconfig/config` (PAT): `schemaVersion: 1`,
  `revision`, `seeded`, `minBotVersion`, `sections {servers, guilds, commands, event, notices}`,
  plus read-only `presence` and `discord`. The bot writes no configuration at all: there are no
  runtime overrides and no config-writing slash commands (`/feed` and `/language` were removed in
  1.1; the panel sections are the only source of truth).
- **Presence** — `POST /api/plugins/discordconfig/bot/ping` (bridge token): version, application
  id/tag, guilds with channels and roles, latency, applied revision. Stored under the plugin
  storage key `presence` (see [`contract/presence.example.json`](../contract/presence.example.json)).
- **Action inbox** — `POST /admin/actions` (admin) queues `send_message`, `sync_now` or
  `reregister_commands`; the bot drains `GET /bot/inbox?after=<id>` every `INBOX_POLL_MS` and acks
  with `POST /bot/ack` (`{id, ok, error?, result?}`). Actions expire after 10 minutes; the inbox
  keeps the last 50 (see [`contract/inbox.example.json`](../contract/inbox.example.json)).
- **Notices from other plugins** — any panel plugin serves
  `GET /api/plugins/<pluginId>/notices` (PAT). The bot polls every source enabled in
  `sections.notices.sources` and renders kinds `idle`, `stopped` (Idle Auto-Stop), `server_action` (start/stop/restart queued by `discordconfig` from panel events, toggled by `sections.notices.lifecycle`) and `message`
  (generic embed). Schema:
  [`contract/notices.schema.json`](../contract/notices.schema.json).
- **Loading state from the Ready State plugin** — the standalone `readystate`
  plugin (Minecraft/Hytale/SOTF log markers) serves
  `GET /api/plugins/readystate/state` (PAT, `RequiresAuth` without
  `AdminOnly`): `{"servers": {"<id>": {"state": "starting"|"ready"|"failed"|"stopped"|"unknown", "since", "ready_at", "updated_at"}}}`.
  The bot reads it on demand in `/status` and `/servers` (`pluginReadyState()`)
  and refines the plain process state: 🟠 loading while the game boots, 🔴
  failed-to-load when the process died mid-load. When the plugin is not
  installed the read fails silently and the commands are unchanged.

The bridge token (`X-Bot-Token`) is required on `/bot/*`; rotating it means updating
`BOT_CONFIG_TOKEN` in the bot `.env` and recreating its container. Everything else is hot: the
panel saves a section (bumping `revision`), queues `sync_now`, and the bot applies and reports
`appliedRevision` in its next presence ping.