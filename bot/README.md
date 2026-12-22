# GameAP Discord bot

Control the game servers of a [GameAP](https://docs.gameap.com/) panel from Discord: start, stop and
restart them, run RCON commands, and get a message in a channel every time a player joins or leaves.

![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
![Node >= 22](https://img.shields.io/badge/node-%3E%3D22-339933.svg?logo=node.js&logoColor=white)
![discord.js v14](https://img.shields.io/badge/discord.js-v14-5865F2.svg?logo=discord&logoColor=white)
[![docker](https://github.com/neyzerth/gameap-discord/actions/workflows/docker.yml/badge.svg)](https://github.com/neyzerth/gameap-discord/actions/workflows/docker.yml)

- **10 slash commands** — `/servers`, `/status`, `/players`, `/start`, `/stop`, `/restart`, `/rcon`,
  `/feed`, `/language`, `/help`, plus per-guild custom commands from the panel's `commands` section.
- **Configuration in the GameAP panel** — the `discordconfig` plugin is the single source of truth:
  servers, guilds, custom commands, events and notice sources are edited at **Admin → Discord Bot**
  and applied by the bot with hot reload (revision + `sync_now`), no restart and no local config
  files.
- **RCON through the panel** — the bot only speaks the panel's HTTP API, so it never opens a game
  port and the firewall can stay closed. It is outbound-only and can run on a different server than
  the panel.
- **Player feed** — a poller announces joins and leaves in the channel you choose, with rules that
  keep false announcements out.
- **Notices from other plugins** — the bot relays notices published through the panel notice
  contract (for example Idle Auto-Stop warnings and shutdowns) into Discord.
- **One bot, many servers** — several Discord guilds with their own channels, **per-command** operator
  roles and visible game servers, all configured in the panel.

## How it works

```mermaid
flowchart LR
  subgraph DISCORD["Discord"]
    U["Discord members<br/>slash commands"]
    CH["feed / notice channel"]
  end

  subgraph PANEL["GameAP panel"]
    PLG["discordconfig plugin<br/>config · presence · inbox · notices"]
    DAEMON["GameAP daemon"]
    SRV["game servers"]
    PLG --> DAEMON
    DAEMON -- "RCON / process control" --> SRV
    SRV -. "player list" .-> DAEMON
  end

  U -- "gateway + interactions" --> BOT["gameap-bot container<br/>node src/index.js"]
  BOT -- "PAT: GET /config · GET /notices" --> PLG
  BOT -- "bridge token: /bot/ping · /bot/inbox<br/>/bot/ack · /bot/overrides" --> PLG
  BOT -- "join/leave and notice embeds" --> CH
```

The daemon runs the RCON on the game server's own host, so the bot never needs the game ports open.

## Quick start

You need Docker + Compose, Node 22+ on the host (only for `npm run deploy` and `npm test`), a GameAP
panel with the plugin runtime, a panel PAT, a config bundle in the plugin, and a Discord application
with its bot token.

```bash
git clone https://github.com/neyzerth/gameap-discord.git && cd gameap-discord/bot

cp .env.example .env && chmod 600 .env                # DISCORD_TOKEN, GAMEAP_TOKEN, BOT_CONFIG_TOKEN

npm install
npm run deploy                                        # register the global slash commands
npm run check:permissions                             # read-only: what each guild still has to grant
docker compose pull && docker compose up -d           # the published image
docker logs -f gameap-bot                             # "loaded 10 commands" / config revision applied
```

Then install the panel plugin (`plugin/dist/discordconfig.wasm`) and finish the onboarding in
**Admin → Discord Bot**: servers, guilds, events, custom commands and the bridge token on the
**Bot access** tab (that token goes into `BOT_CONFIG_TOKEN`). See
[plugin/README.md](../plugin/README.md). There are **no** configuration files to copy or mount: the
bot only keeps `./data/state.json` on its host.

Register the built-in commands **once, globally**: having them global *and* per guild makes Discord
show them twice in some clients. Per-guild custom commands are registered separately by the bot
from the panel's `commands` section.

## Commands

| Command | What it does |
|---|---|
| `/servers` | List the game servers and their state |
| `/status <server>` | Details: state, players, RCON support |
| `/start <server>` | Start it (progress embed until it is online) |
| `/stop <server>` | Stop it (asks for confirmation with buttons when players are online) |
| `/restart <server>` | Restart it (same confirmation) |
| `/players <server>` | Players online right now |
| `/rcon <server> <command>` | Raw RCON command (`say hi`, `whitelist list`) |
| `/feed <server> on\|off` | Subscribe this channel to the join/leave announcements |
| `/language [locale]` | Show this guild's language or change it (`en`, `es-MX`; `auto` goes back to the panel config) |
| `/help [command]` | Overview, or details and examples for one command |

`<server>` accepts the panel id or the alias from the panel's `servers` section (e.g.
`/start mc-survival`). `/help` is generated from the commands the bot actually loaded, and a test
fails if a command ships without help text.

## Languages

The bot ships with **English** as its base language and **Mexican Spanish** (`es-MX`). The language
is **per guild**: `/language` stores an override in the panel bundle, falling back to the guild's
locale in the panel's `guilds` section, `defaults`, and finally English; `/language locale:auto`
clears the override. Adding a language is a JSON catalog plus a deploy — see
[docs/i18n.md](docs/i18n.md).

## Documentation

Full docs live in [`docs/`](docs/README.md).

| Document | Read it to learn… |
|---|---|
| [architecture.md](docs/architecture.md) | How the pieces connect and why each decision was made |
| [commands.md](docs/commands.md) | The 10 commands and their errors |
| [custom-commands.md](docs/custom-commands.md) | Extra per-guild commands from the panel's `commands` section (RCON shortcuts) |
| [configuration.md](docs/configuration.md) | `.env`, the panel plugin sections, `state.json`, locale resolution and hot reload |
| [feed.md](docs/feed.md) | The watcher and its anti-spam rules |
| [events.md](docs/events.md) | Scheduled one-shot messages from the panel's `events` section |
| [gameap-api.md](docs/gameap-api.md) | Panel and plugin endpoints and PAT abilities |
| [operations.md](docs/operations.md) | Deploy, upgrade, rotate credentials, troubleshooting |
| [development.md](docs/development.md) | Code map, tests, adding a command |
| [i18n.md](docs/i18n.md) | Locale catalogs, per-guild language resolution, adding a language |

```bash
npm test            # unit tests
npm run check:docs  # docs: relative links and anchors (English only)
```

## License

MIT — see [LICENSE](LICENSE).
