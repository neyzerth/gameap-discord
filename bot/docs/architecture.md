# Architecture

The bot is a **thin Discord front-end** for a GameAP panel: the panel plugin `discordconfig` owns
the configuration, the bot connects outbound to Discord and to the panel, and every game action goes
through the panel's HTTP API.

## Pieces

```mermaid
flowchart TB
  subgraph PLUGIN["GameAP panel plugin discordconfig (WASM)"]
    CFG["GET /config<br/>bundle: sections + overrides"]
    PRES["POST /bot/ping<br/>presence"]
    INBOX["GET /bot/inbox · POST /bot/ack<br/>panel actions"]
    NOTICES_SRC["Other plugins<br/>GET /api/plugins/<id>/notices"]
  end

  subgraph BOT["One Node process (gameap-bot container)"]
    IDX["src/index.js<br/>discord.js client"]
    SRC["src/config-source.js<br/>poll + apply bundle"]
    REG["src/registry.js<br/>command loading"]
    CMD["src/commands/*.js<br/>10 commands"]
    CTRL["src/control.js<br/>guards + confirmation + tracking"]
    WATCH["src/watcher.js<br/>player + notice loops"]
    PRESC["src/presence.js<br/>presence heartbeat"]
    INB["src/inbox.js<br/>action handler"]
    NOTI["src/notices.js<br/>plugin notice relay"]
    CFGJS["src/config.js<br/>in-memory sections + locale"]
    OV["src/overrides.js<br/>/feed · /language writes"]
    STATE["src/state.js<br/>state.json"]
    EV["src/events.js · event-watch.js<br/>scheduled messages"]
    GA["src/gameap.js<br/>panel API client"]
    EMB["src/embeds.js<br/>embeds and fan-out"]
    I18N["src/i18n<br/>catalogs + t()"]
  end

  DISC["Discord gateway + REST"]
  DISK["data/state.json (rw)"]

  IDX --> REG --> CMD --> CTRL
  IDX --> WATCH
  IDX --> SRC
  IDX --> PRESC
  IDX --> INB
  IDX --> EV
  CMD --> GA
  CMD --> OV
  CTRL --> GA
  WATCH --> GA
  WATCH --> NOTI
  WATCH --> EMB
  CMD --> EMB
  CMD --> I18N
  EMB --> I18N
  EMB --> DISC
  IDX --> DISC
  SRC --> GA
  SRC --> CFGJS
  OV --> GA
  OV --> CFGJS
  NOTI --> GA
  NOTI --> CFGJS
  NOTI --> EMB
  NOTI --> STATE
  INB --> GA
  INB --> STATE
  PRESC --> GA
  STATE --> DISK
  CFGJS --> SRC
  GA --> CFG
  GA --> PRES
  GA --> INBOX
  GA --> NOTICES_SRC
```

Responsibilities, one line each:

| File | Responsibility |
|---|---|
| `src/index.js` | Login, command loading, interaction router, watcher startup, config polling, inbox, presence, `guildCreate`/`guildDelete` |
| `src/registry.js` | Single source of the command list (used by the bot, the deploy and `/help`) and of `GATED_COMMANDS` |
| `src/commands/*.js` | One command per file: `data` (definition), `help`, `execute`, optional `autocomplete` |
| `src/commands/language.js` | `/language`: shows or overrides this guild's locale (persisted in the panel bundle), operators only |
| `src/control.js` | Shared `/start`, `/stop`, `/restart` logic: guard, game server resolution, confirmation, tracking |
| `src/permissions.js` | `isOperator(member, command)`: the Administrator flag (unless `adminBypass: false`), then the guild's `commandRoles` for that command, then `operatorRoleIds`, then everyone |
| `src/command-permissions.js` | **Pure** Discord-side visibility: the permission overwrites a guild gets for a gated command |
| `src/config.js` | In-memory multi-guild resolution: aliases, visible game servers, feed channel, locale, notice sources, runtime overrides; injects the sections served by the panel plugin |
| `src/config-source.js` | Polls `GET /api/plugins/discordconfig/config`, validates `schemaVersion` and shape, applies the bundle on revision change (hot reload), reports which parts changed; no local fallback |
| `src/presence.js` | Builds and posts the presence payload to `POST /api/plugins/discordconfig/bot/ping` (`X-Bot-Token`) every `PRESENCE_PING_MS` |
| `src/inbox.js` | Drains `GET /bot/inbox?after=<lastInboxId>` every `INBOX_POLL_MS`: `send_message`, `sync_now`, `reregister_commands`; acknowledges with `POST /bot/ack` |
| `src/notices.js` | Polls `GET /api/plugins/<pluginId>/notices` for every enabled source in `sections.notices.sources` and relays `idle`, `stopped` and `message` notices to Discord |
| `src/overrides.js` | Persists `/feed` and `/language` overrides through `POST /bot/overrides` (bridge token); applies them in memory first |
| `src/gameap.js` | HTTP panel client (15 s timeout, errors carry `status`; panel, plugin and notices routes) |
| `src/watcher.js` | Player polling loop, announce-or-stay-quiet decision, and one `tickNotices()` pass per cycle |
| `src/logfeed.js` | Reads a server's log file (`logPath`) for the feed instead of RCON |
| `src/state.js` | Disk persistence for `state.json` (baselines, notice cursors, last inbox id) and a pure `diff()` between two player lists |
| `src/events.js` / `src/event-watch.js` | Scheduled one-shot messages: normalization and due/expired logic (pure) + timer that posts the `event` section |
| `src/custom-commands.js` | Per-guild custom commands from the `commands` section: validation, rendering, registration |
| `src/embeds.js` | Embed construction and delivery to the feed channels |
| `src/i18n/` | Locale catalogs (`locales/*.json`) and the translation API: `t()`, `plural()`, per-guild resolution, Discord localizations |
| `src/help.js` | General and per-command help, generated from the live commands |
| `src/logger.js` | Log with levels (`LOG_LEVEL`), no secrets |
| `src/check-permissions.js` | **Read-only** audit of the per-guild grants against the config (`npm run check:permissions`). Discord refuses those writes from a bot, so a guild admin grants them in the client; `src/deploy-commands.js` registers the gated commands hidden (`src/discord-app.js` resolves the app id) |

All user-facing text is localized and the language is **per Discord guild**: the `/language`
override wins, then the guild's locale in the panel plugin's `guilds` section, then `defaults`, then
English. Embeds are built with the locale of the guild they are sent to, so the feed fan-out speaks
each Discord's language — never one global config.

## How a change travels

1. An admin edits a section in the panel page → `PUT /admin/config` bumps `revision` and the page
   queues a `sync_now` action.
2. The bot polls `GET /config` every `CONFIG_POLL_MS` (30 s) and the inbox every `INBOX_POLL_MS`
   (5 s); `sync_now` applies the new revision immediately (≤ 5 s), otherwise the next config poll
   does (≤ 30 s).
3. The bot swaps the affected sections in memory (no restart), re-registers the guild command sets
   when `commands` changed, restarts the event loop when `event` changed, and reports
   `appliedRevision` in its next presence ping.
4. The page reads the presence status and shows the bot as up to date.

## Control command flow (`/stop`)

```mermaid
sequenceDiagram
  actor A as Member
  participant B as Bot
  participant P as Panel
  participant D as Daemon
  participant S as Game server

  A->>B: /stop mc-survival
  B->>B: guardOperator
  B->>B: resolveServer + canUseServer
  B->>A: deferReply visible
  B->>P: GET /api/servers/8/status
  P-->>B: processActive: true
  B->>P: GET /api/servers/8/rcon/players
  P->>D: RCON list
  D->>S: list
  S-->>D: 2 players
  D-->>P: list
  P-->>B: list

  alt players online
    B->>A: embed + Confirm / Cancel buttons
    A->>B: Confirm
  else empty game server
    Note over B: continues without confirmation
  end

  B->>P: POST /api/servers/8/stop
  P->>D: creates task
  P-->>B: task_id
  loop every 4 s up to 120 s
    B->>P: GET /api/servers/8/status
    B->>A: edits the embed with the progress
  end
  B->>A: final Stopped embed
```

If the panel does not respond in time, the final embed says *"Still working — open the GameAP panel
to watch the console"* and the task keeps running in the daemon: the bot cancels nothing.

## Watcher cycle

```mermaid
flowchart TD
  T["tick each POLL_INTERVAL_MS (20 s)"] --> BUSY{"previous loop<br/>still running?"}
  BUSY -- yes --> SKIP["skip this tick"]
  BUSY -- no --> LOOP["for each game server in pollTargets()"]
  LOOP --> SUP{"unsupported?"}
  SUP -- yes --> NEXT["next game server"]
  SUP -- no --> SRC{"logPath set?"}
  SRC -- yes --> STATUS["GET /status"]
  STATUS --> ACTIVE{"processActive?"}
  ACTIVE -- false --> UNKLOG["unknown = true<br/>skip log read"]
  ACTIVE -- true --> LOG["read log bytes"]
  SRC -- no --> FEAT["GET /rcon/features"]
  FEAT --> HAS{"playersList?"}
  HAS -- no --> MARK["mark unsupported<br/>feed disabled for that server"]
  HAS -- yes --> PL["GET /rcon/players"]
  PL --> OK{"did it respond?"}
  LOG --> DIFF["diff(prev, next)"]
  OK -- no --> UNK["unknown = true<br/>no announcements"]
  OK -- yes --> DIFF
  DIFF --> SIL{"baseline<br/>or previous unknown?"}
  SIL -- yes --> QUIET["stay quiet and mark initialized"]
  SIL -- no --> FAN["for each guild with feedTarget()"]
  FAN --> POST["send joined / left embed"]
  UNK --> NOTICES
  UNKLOG --> NOTICES
  QUIET --> NOTICES
  POST --> NOTICES
  NOTICES["tickNotices(): poll enabled sources<br/>deliver idle / stopped / message notices"] --> SAVE["save(state)"]
  SAVE --> T
```

## Design decisions and rationale

| Decision | Why | Discarded alternative |
|---|---|---|
| **Node 22 + discord.js** | The bot is REST + embeds; Node was already on the host and the other projects on the host are Node too | Python: would force pure async and adds nothing here (only worth it if local AI is ever added) |
| **Panel plugin as the single source of truth** | The configuration lives where the operator already is (the GameAP panel): one page for servers, guilds, commands, events, notice sources and the runtime overrides, with hot reload; no ids or host paths in files edited by hand | Local configuration files and a file fallback: two places to edit, no UI, easy to typo, real files never versioned |
| **No local fallback** | On a panel outage the bot keeps the last applied configuration in memory and retries; on an empty plugin it waits for onboarding. The bot host stores only `data/state.json` (server baselines, notice cursors, last inbox id) | Bundling a copy of the config in the container: it silently diverges from the panel and hides a broken plugin |
| **Read with the PAT, write with a bridge token** | The plugin's read route accepts the bot's PAT (`RequiresAuth` without `AdminOnly`), so no second credential for reads; writes go through `/bot/*` guarded by a token shown only on the plugin's admin page | A panel session cookie from the container: impossible, and an admin-only route: PATs are rejected there |
| **Hot reload via revision + `sync_now`** | A saved section bumps `revision`; the page queues `sync_now` and the bot applies it in ≤ 5 s (else next 30 s poll). No restart, no downtime; commands re-register per guild and events restart only when their section changed | Restarting the container on every config edit |
| **Outbound-only bot (separate servers allowed)** | The bot only opens outbound connections: Discord gateway/REST and `GAMEAP_API_URL`. No inbound port, no shared filesystem with the panel. Secrets stay where they run | Exposing a port or sharing volumes with the panel: more surface area, no benefit |
| **No GameAP webhooks** | GameAP v4 has **no** webhooks: the WASM plugin events cover start/stop/restart, daemon tasks and users, but **not** player joins/leaves | Waiting for a player webhook: it does not exist |
| **RCON via the panel** | The panel/daemon runs the RCON, so the bot never needs to touch the game ports or open UFW | Direct RCON from the container: would require exposing 5500-5599 and per-game RCON handling |
| **Notices relayed from other plugins** | Idle Auto-Stop (and a future UPS/battery plugin) own their logic; they publish through `GET /api/plugins/<id>/notices` and the bot only renders `idle`, `stopped` and `message` notices. The bot has no idle-shutdown or UPS code | Duplicating idle-clock/ups logic inside the bot: the bot would need panel internals and two sources of truth |
| **`user: "1000:1000"`** | The host user is 1000; this keeps `./data` from ending up root-owned | Running as root: left files the user could not edit |
| **Global built-in commands (single source)** | They work in any guild where the bot is present and avoid the global+guild pair Discord shows duplicated; custom commands are registered per guild when configured | Per-guild registration for built-ins: instant but duplicated when both coexist |
| **Subscription fan-out** | One polling loop per game server, and the announcement replicates to all subscribed guilds/channels: N channels do not multiply panel calls | One loop per channel: N times more load on the panel |
| **State on disk (baseline + unknown)** | Avoids the "everyone left" spam when the game server is down or the bot restarts; notice cursors and inbox id survive restarts | In-memory state: every restart would announce a false "everyone left" and replay notices/actions |

## Separate servers

- The bot is **outbound-only**: it connects to Discord and to `GAMEAP_API_URL`; no inbound port, no
  filesystem shared with the panel.
- Per-server log reading (`logPath`) requires the GameAP server logs to be mounted in the bot
  container at `/gameap/...` (the optional `GAMEAP_SERVERS_DIR` volume in `compose.yaml`). Without
  that volume, leave `logPath` empty: the watcher falls back to RCON player polling.
- Secrets stay where they run: `DISCORD_TOKEN`, `GAMEAP_TOKEN` and `BOT_CONFIG_TOKEN` live only in
  the bot's `.env`; the panel stores the bridge token and never sees the Discord token.

## Error handling and concurrency

- Every panel call has a **15 s timeout** (`AbortSignal.timeout`); the errors carry `.status`.
- The watcher, config sync and inbox use **busy flags**: if a cycle takes longer than its interval,
  the next tick is skipped (they never overlap).
- An error on one game server does **not** abort the loop for the others.
- `/start`, `/stop` and `/restart` cap the tracking at **120 s**; afterwards the embed warns and the
  user checks the panel.
- The **read** commands (`/servers`, `/status`, `/players`) reply with a descriptive embed when the
  game server is down or the game cannot list players, instead of an error stack.
- A failed notice delivery keeps the cursor and retries on the next cycle; a failed presence ping or
  inbox poll is logged at debug level and retried.

## Known limitations

- If there are **two Minecraft game servers** up at the same time, the second one does not start (a
  host limitation, not the bot's).
- The bot needs **View Channel**, **Send Messages**, **Embed Links** and **Read Message History** in
  the feed channel; it does not ask for or use Administrator.
- Without `announce: true` in the panel's `servers` section, a game server is not polled for players
  and does not appear in the feed. With `pluginNotices: true` it is polled for relayed notices even
  without a player feed.
- `logPath` only works when the game logs are mounted at the same path under `/gameap` in the bot
  container; otherwise leave it empty and use RCON.
- A bridge token is required for presence, panel actions and persisting `/feed`/`/language`
  overrides; without it the bot runs read-only against the panel and its overrides are local to the
  process until the next config revision.
- The bot cannot start with a configuration until the panel plugin is reachable and seeded
  (`seeded: true`); on an outage it keeps the last applied configuration in memory.
