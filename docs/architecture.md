# Architecture

The repository ships the two halves of the GameAP ↔ Discord integration and the
contracts they use to talk to each other.

## Two halves

```mermaid
flowchart LR
  subgraph PANEL["Server A — GameAP panel + plugin discordconfig (WASM)"]
    PAGE["Vue page (Admin → Discord Bot)"]
    STORE["plugin_storage: bundle · presence · inbox · onboarding · bridge/token"]
    OTHER["Other plugins (autostop, power)\nGET /api/plugins/<id>/notices"]
    PAGE --> STORE
  end

  subgraph BOTBOX["Server B (or the same) — gameap-bot container"]
    BOT["Node 22 · discord.js v14"]
  end

  subgraph DISCORD["Discord"]
    GW["Gateway + slash commands"]
    CH["Channels (feed, notices, events)"]
  end

  BOT -- "PAT: GET /config · GET /bot/inbox · POST /bot/ping · POST /bot/ack\nGET /notices of other plugins" --> STORE
  BOT -- "bridge token: /bot/* writes" --> PAGE
  BOT <--> GW
  BOT --> CH
  OTHER -. "polled by the bot" .-> BOT
```

| Half | Runs in | Responsibility |
|---|---|---|
| `plugin/` | GameAP panel (Go WASM + Vue) | Configuration of everything, onboarding wizard, bot presence, action queue (send message, apply now, re-register commands), notice source list |
| `bot/` | Node container | Discord gateway, slash commands (built-in + custom), player feed, scheduled events, relay of notices from other plugins, presence heartbeat, action inbox |

## How a change travels

1. An admin edits a section in the panel page → `PUT /admin/config` (bumps `revision`) and the page enqueues a `sync_now` action.
2. The bot polls `GET /config` with its PAT (`CONFIG_POLL_MS`, 30 s) and its inbox every 5 s; `sync_now` makes it apply immediately.
3. The bot applies the new revision in memory (no restart), re-registers the guild command sets when needed, and reports `appliedRevision` in its next presence ping.
4. The page reads `GET /admin/status` (presence + inbox) and shows “Bot up to date · rev N”.

## Contracts

- **Config bundle** — `GET /api/plugins/discordconfig/config`: `schemaVersion`, `revision`, `seeded`, `sections` (`servers`, `guilds`, `commands`, `event`, `notices`), `overrides` (`feeds`, `locales`), plus read-only `presence` and `discord` derived from it.
- **Presence** — `POST /api/plugins/discordconfig/bot/ping` (bridge token): version, application id, guilds with channels and roles, latency, applied revision. Stored under `presence`.
- **Action inbox** — `POST /admin/actions` (admin) queues `send_message`, `sync_now` or `reregister_commands`; the bot drains it with `GET /bot/inbox` and acknowledges with `POST /bot/ack`.
- **Notices from other plugins** — the bot polls `GET /api/plugins/<pluginId>/notices` (PAT) for every source enabled in `sections.notices.sources`. Each item has `id`, `kind`, `at`, optional `server_id` / `channel_id` and a payload. Kinds the bot renders: `idle`, `stopped` (Idle Auto-Stop) and `message` (generic).

## Separate servers

- The bot is **outbound-only**: it connects to Discord and to `GAMEAP_API_URL`; no inbound port, no filesystem shared with the panel.
- Per-server log reading (`logPath`) requires the GameAP server logs to be mounted in the bot container (`/gameap/...`). Without that volume, leave `logPath` empty: the watcher falls back to RCON player polling.
- Secrets stay where they run: `DISCORD_TOKEN`, `GAMEAP_TOKEN` and `BOT_CONFIG_TOKEN` live only in the bot's `.env`; the panel stores the bridge token and never sees the Discord token.

## Removed in 1.0

- The bot's own idle auto-shutdown (the Idle Auto-Stop plugin owns it; the bot only announces its notices).
- The bot's UPS/NUT watch (a power plugin will publish notices through the same notice contract).
- Local `config/*.json` files and the file fallback: the panel plugin is the only source of truth; only `data/state.json` (feed baselines, notice cursors, last inbox id) stays on the bot host.
