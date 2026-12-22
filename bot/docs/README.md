# Documentation — GameAP Discord bot

Discord bot that controls the game servers of a **GameAP** panel and posts a message in a separate
channel whenever a player joins or leaves. Configuration and presence live in the panel plugin
`discordconfig`; the bot itself only keeps runtime state.

> Every diagram is **Mermaid**. They render on GitHub/GitLab/Forgejo, in VS Code (Markdown Preview
> Mermaid extension) and in Obsidian. Discord does **not** render them: these are repo docs.

## How it works in 30 seconds

1. The **Discord Bot Config** GameAP plugin (`discordconfig`) is the single source of truth: the
   servers, guilds, custom commands, scheduled events, notice sources and runtime overrides live in
   `gameap-storage` and are edited at **Admin → Discord Bot** in the panel.
2. The bot connects outbound to Discord over the **gateway** (WebSocket) and exposes its 10 slash
   commands; every command talks to the **GameAP panel HTTP API** with a **PAT** (API key).
3. The panel asks its **daemon** to run the actions and the RCON; the bot **never** opens game
   ports or speaks RCON directly.
4. The bot polls the panel plugin for configuration (`GET /config`), reports presence, drains a
   small action inbox (`send_message`, `sync_now`, `reregister_commands`) and relays notices
   published by other plugins.
5. A **watcher** polls the player list of every server with `announce: true` roughly every 20 s and,
   when it detects a change, publishes an embed in the subscribed channels (one per guild/channel).

```mermaid
flowchart LR
  subgraph DISCORD["Discord"]
    U["Server members<br/>slash commands"]
    CH["feed channel<br/>#game-feed"]
  end

  subgraph PANELSIDE["GameAP panel"]
    PLG["discordconfig plugin<br/>config · presence · inbox · notices"]
    OTHER["Other plugins<br/>Idle Auto-Stop notices"]
    DAEMON["GameAP daemon"]
    SRV["game servers<br/>MC, GMod"]
    OTHER --> PLG
    PLG --> DAEMON
    DAEMON -- "RCON / processes" --> SRV
  end

  subgraph BOTSIDE["gameap-bot (outbound only)"]
    BOT["node src/index.js"]
  end

  U -- "gateway WebSocket<br/>interactions" --> BOT
  BOT -- "PAT: GET /config<br/>PAT: GET /notices" --> PLG
  BOT -- "bridge token: /bot/ping<br/>/bot/inbox · /bot/ack · /bot/overrides" --> PLG
  BOT -- "join/leave and notice embeds" --> CH
```

## Index

| Document | Read it to learn… |
|---|---|
| [architecture.md](architecture.md) | How the pieces connect, the flow of a command and of the watcher, and **why** each design decision was made |
| [commands.md](commands.md) | The 10 commands: options, permissions, which embed they return and which errors they can raise |
| [custom-commands.md](custom-commands.md) | Extra per-guild commands defined in the panel's `commands` section, one RCON command each |
| [configuration.md](configuration.md) | Environment variables, the panel plugin sections, `state.json`, locale resolution and hot reload |
| [feed.md](feed.md) | How the watcher detects joins/leaves and how it avoids false announcements |
| [events.md](events.md) | Optional: one-shot messages at a fixed date and time (a single emoji when an event starts), and how the grace window works |
| [gameap-api.md](gameap-api.md) | Panel endpoints the bot uses, the PAT abilities it needs and its error handling |
| [operations.md](operations.md) | Deploy, update, rotate credentials, step-by-step troubleshooting |
| [development.md](development.md) | Code map, how to add a command, how to run the tests |
| [i18n.md](i18n.md) | Locale catalogs, per-guild language resolution, how to add a language |

## Data model (config vs state)

**Configuration** lives only in the panel plugin (`discordconfig`); there are no local
configuration files and no fallback files.

`data/state.json` — the bot's on-disk **runtime state**:

```json
{
  "servers": {
    "8": { "players": ["alice", "bob"], "initialized": true, "unknown": false }
  },
  "feeds": {
    "123456789012345678:8": { "initialized": true }
  },
  "noticeCursors": {
    "<source>|8": 42
  },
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
| `events.sent` (optional) | Scheduled messages already posted or given up on |

Runtime overrides from `/feed` and `/language` are stored as `overrides.feeds` and
`overrides.locales` in the panel plugin's bundle, not in local files.

## Glossary

| Term | What it means here |
|---|---|
| **panel** | The GameAP web UI and API (`:8025`). The only thing the bot talks to. |
| **`discordconfig` plugin** | The GameAP panel plugin that stores and serves the bot configuration, presence, inbox and notice sources. |
| **daemon** | The GameAP process that starts/stops servers and runs RCON. |
| **PAT** | Personal access token of the panel, sent as `Authorization: Bearer ***`. |
| **bridge token** | `BOT_CONFIG_TOKEN`; the shared secret for the plugin's `/bot/*` routes (`X-Bot-Token`). |
| **action inbox** | Queue of panel actions (`send_message`, `sync_now`, `reregister_commands`) the bot drains. |
| **notice** | Message published by another panel plugin (`GET /api/plugins/<id>/notices`) and relayed by the bot. |
| **guild** | A Discord server (not to be confused with "game server"). It shows up as `guilds` in the configuration. |
| **feed** | A channel subscribed to the join/leave announcements of one game server. |
| **baseline** | Silent marking: the first read of a server (or of a new subscription) produces no announcements. |

## Documentation checks

All documentation is written in **English only**. `npm run check:docs` verifies that all relative
links and anchors resolve and that no internal detail leaked into the public repo.

The leak check compares every doc, the root READMEs and `src/` against the patterns in
**`.docs-leaks`** — a gitignored, machine-specific file, one regular expression per line, with the
format and examples in `.docs-leaks.example`. It is the one file that must never be committed,
because the patterns *are* the secret. Without it the check is skipped and reported as skipped.
