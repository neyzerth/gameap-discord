# Contracts between the panel plugin and the Discord bot

The plugin (`plugin/`, runs inside the GameAP panel) and the bot (`bot/`, Node
container, possibly on another server) talk only through the panel HTTP API and
the JSON documents in this directory.

| Contract | Direction | Where it is defined | Example |
|---|---|---|---|
| Config bundle | bot reads `GET /api/plugins/discordconfig/config` (PAT) | `plugin/store.go` (`Bundle`), `plugin/control.go` (`ValidateNotices`) | sections in `docs/contracts.md` |
| Presence | bot posts `POST /api/plugins/discordconfig/bot/ping` (bridge token) | `plugin/control.go` (`ValidatePresence`) | [presence.example.json](presence.example.json) |
| Action inbox | panel queues `POST /admin/actions`; bot drains `GET /bot/inbox?after=<id>` and acks `POST /bot/ack` | `plugin/control.go` (`Inbox*`) | [inbox.example.json](inbox.example.json) |
| Plugin notices | any panel plugin serves `GET /api/plugins/<pluginId>/notices` (PAT); the bot polls the sources enabled in `sections.notices.sources` | [notices.schema.json](notices.schema.json) | `notices.schema.json` |

## Config bundle

`GET /api/plugins/discordconfig/config` returns:

- `schemaVersion` (currently `1`) — the bot only applies a bundle with the major it understands.
- `revision`, `seeded` — the bot applies when `revision` changes; an unseeded plugin means onboarding is pending.
- `minBotVersion` — oldest bot version that can apply this bundle.
- `sections`: `servers`, `guilds`, `commands`, `event`, `notices`.
  - `notices.lifecycle` is `{ "start": bool, "stop": bool, "restart": bool }`: toggles for the `server_action` notices that `discordconfig` queues from panel start/stop/restart events and publishes on `GET /api/plugins/discordconfig/notices`.
  - `notices.sources` is `{ "<pluginId>": { "enabled": bool } }`: the plugin ids whose `/notices` feed the bot polls (default `autostop` when the section has no `sources`).
- Read-only extras (not stored in the bundle, do not bump `revision`): `discord` (guild/channel/role names for the page) and `presence` (the last heartbeat, or `null`).

## Bridge token

Routes under `/bot/*` require the `X-Bot-Token` header with the token shown on
the plugin page (storage key `bridge/token`). The bot keeps it in
`BOT_CONFIG_TOKEN`; rotating it requires updating the bot `.env` and recreating
its container.

## Protocol rules

- The bot is outbound-only: it polls the panel; the panel never calls the bot.
- An action queued in the inbox expires after 10 minutes; the bot drops expired
  actions and acks them as failed (`error: "expired"`).
- The inbox returns only `queued` actions with `id > after`; an acked action is
  never served again.
- Notice ids are monotonic per plugin and the bot skips whatever is already
  behind its cursor; the first time a source is seen its current backlog is
  skipped.
- The bot never writes configuration: only the admin page edits sections
  (`PUT /admin/config`). Stored bundles from 1.0 carrying a top-level
  `overrides` member are cleaned by the plugin migration (revision bumped).