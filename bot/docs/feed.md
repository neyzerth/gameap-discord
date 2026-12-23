# The join and leave feed

The feed is the only part of the bot that does **not** respond to a command: a background cycle watches the player list and publishes what changed.

## Cycle

Every `POLL_INTERVAL_MS` (20 s by default) the watcher polls the servers from `pollTargets()` (those with `announce: true` or `pluginNotices: true` in the panel's `servers` section), **once per server**, regardless of how many channels are watching it.

**Who receives a notice**: only the guilds that can *see* that game server. `servers` in the panel's `guilds` section is the allowlist (when the guild leaves it unset, it sees every configured server) — a guild that does not list the server gets nothing, even when it has a `feedChannelId`. Inside a guild that does see it, the channel comes from the panel's guild config: `feeds[<server>]` if set, otherwise `feedChannelId` (a field the guild leaves unset inherits from `defaults`), and the server must have `announce: true` in the panel's `servers` section. The bot has no command that changes any of this: feed settings live only in the panel.

```mermaid
sequenceDiagram
  participant W as watcher (every 20 s)
  participant P as GameAP panel
  participant D as daemon
  participant C as feed channels

  W->>P: GET /api/servers/8/rcon/features
  P-->>W: { playersList: true }
  W->>P: GET /api/servers/8/rcon/players
  P->>D: RCON list
  D-->>P: ["alice", "bob"]
  P-->>W: ["alice", "bob"]
  W->>W: diff against previous read
  Note over W: joins = ["bob"], leaves = []
  loop over each guild with feedTarget()
    W->>C: embed "🟢 joined: bob"
  end
  W->>W: save data/state.json
```

Before asking for players, the watcher checks `rconFeatures()`. If the game doesn't support `playersList`, it marks the server as `unsupported` in memory, logs once (`server 8 does not support listing players; feed disabled for it`) and doesn't try again in that process: so it doesn't generate errors every 20 s. Adding a `logPath` for that server in the panel re-enables the feed on the next cycle (the flag is cleared).

## Where the player list comes from

Each server picks one of two sources in the panel plugin's `servers` section:

| Source | Needs | Cost per cycle |
|---|---|---|
| **`logPath`** (or the auto-detected default log below) | the server log mounted read-only in the bot container at the same `/gameap/...` path | a `stat` plus the bytes appended since the last read |
| RCON (default) | `playersList` support in the game | a `list` command, and two lines in the server log |

With `logPath` the watcher reads the log the server already writes: the players of the **current run** (everything after the last `Done (...)` line, or the whole file when the game writes one file per run) are the baseline, and from then on only the appended bytes are parsed. Joins and leaves come from the log text, so `list` is never sent and the console stops showing `Thread RCON Client ... started` / `shutting down` every 20 s.

`logPath` may be a plain file, a directory (newest file in it) or a **glob**: a server that writes one file per run is followed with `.../logs/sotf_log_*.txt` (the newest matching file is read and the reader re-baselines when a new run file appears).

Recognized log lines:

| Game | Log file | Join / leave |
|---|---|---|
| Minecraft vanilla / Forge / NeoForge | `logs/latest.log` | `<name> joined the game` / `<name> left the game` (only after the last `Done (...)! For help` line) |
| Sons of the Forest | `config/logs/sotf_log_<date>_<time>.txt` (new file per run → use a glob) | `Steam auth successful for client N with steam id 7656..., username <name>` / `Unregistering client N with steam id 7656..., username <name>` |

```json
"9":  { "alias": "cuervitos", "label": "Cuervitos MC", "announce": true,
        "logPath": "/gameap/utt/cuervitos-mc/logs/latest.log" },
"11": { "alias": "forest", "label": "Sons of the Forest", "announce": true,
        "logPath": "/gameap/servers/forest/config/logs/sotf_log_*.txt" }
```

That path is the container's, not the host's: `compose.yaml` mounts `${GAMEAP_SERVERS_DIR}` at `/gameap` read-only. When the bot runs on a **separate server** from the panel, mount the game logs in the bot container at that path too; otherwise `logPath` stays empty and RCON is used. The panel is still asked for `GET /status` on these servers, because a stopped server keeps its last log and reading it would revive a stale player list.

### Auto-detected default log

With **`logPath` empty** the watcher derives the path from the panel: it reads
`GET /api/servers/{id}` (cached 5 minutes) for the server's `dir` (relative to the panel's servers
root) and `game_id`, and uses the game's default log under that directory when the file exists:

| `game_id` | Default log (under `<root>/<dir>/`) |
|---|---|
| `minecraft` | `logs/latest.log` |
| `sotf` | `config/logs/sotf_log_*.txt` (newest run file) |

`<root>` is `SERVER_FILES_ROOT` (default `/gameap`, where compose mounts `${GAMEAP_SERVERS_DIR}`).
So with the panel's servers root mounted (`GAMEAP_SERVERS_DIR=/srv/gameap`) there is nothing to
configure per server: `dir: "utt/cuervitos-mc"` → `/gameap/utt/cuervitos-mc/logs/latest.log` and
`dir: "servers/forest"` → `/gameap/servers/forest/config/logs/sotf_log_*.txt`. An explicit `logPath`
always wins over the default; games without a known default (e.g. `hytale`) fall back to RCON.

```mermaid
sequenceDiagram
  participant W as watcher (every 20 s)
  participant L as latest.log (read-only)
  participant P as GameAP panel
  participant C as feed channels

  W->>P: GET /api/servers/9/status
  P-->>W: processActive: true
  W->>L: bytes appended since the last cycle
  L-->>W: "bob joined the game"
  W->>W: diff against previous read
  loop over each guild with feedTarget()
    W->>C: embed "🟢 joined: bob"
  end
```

When the server restarts, Minecraft rotates `latest.log` and starts a new one: the reader notices the new file, re-baselines silently and never announces the previous run's players as leaves.

## Anti-spam rules (why you'll almost never see weird notices)

| Situation | Behavior | Reason |
|---|---|---|
| First poll of a server (`initialized: false`) | **Silence**, the list is stored as-is | Otherwise the bot startup would announce "5 joined" to everyone |
| The poll fails (`unknown = true`) | **Silence** until it responds again, and no departures are announced | Don't invent "everyone left" because the panel/RCON failed |
| Guild newly subscribed to a server's feed (first notice for that guild/server pair) | **Silence** the first time (baseline per subscription) | Avoids the "everyone joined" when enabling a feed in a guild |
| Bot restarted | **Silence** (the state is on disk, so it keeps what it knew) | Without persistent state, every restart looked like a stampede |
| Server shut down (`processActive: false`) | **Silence** | A shutdown is not "players left" |
| No changes between two polls | Nothing is sent | No noise |
| Several channels subscribed to the same server | One embed per channel, with a single poll | Efficiency: N channels ≠ N panel calls |

```mermaid
stateDiagram-v2
  [*] --> NoBaseline
  NoBaseline --> Silent: first OK poll
  Silent --> Announcing: next poll with real changes
  Announcing --> Announcing: joins/leaves
  Announcing --> Blind: the poll fails
  Blind --> Announcing: the poll is OK again
  note right of Blind
    the leaves of the gap are not announced
    (nor the joins)
  end note
```

## Notice format

One embed per change, with the same rules in all channels:

- Author: `🎲 MC Survival` (emoji + label from the panel's `servers` section).
- Body: `🟢 joined: alice` and/or `🔴 left: bob` (both can happen in the same cycle).
- Color: green if there were only joins, amber if there were leaves.
- Footer: `Online now: 3`.
- Timestamp of when the notice is sent.

Real verification example:

```
🎲 MC Survival :: 🔴 left: alice            · footer: Online now: 0
```

## Typical operations

**Re-baseline of a server** (for example, after moving players by hand): delete its entry in `data/state.json` and restart the container; the next poll will be silent and store the current list as truth.

```bash
python3 - <<'PY'
import json
p = '/opt/gameap-discord-bot/data/state.json'
s = json.load(open(p)); s['servers'].pop('8', None); json.dump(s, open(p, 'w'), indent=2)
PY
docker restart gameap-bot
```

**Silence a feed in a channel**: remove the guild's feed channel in the panel (**Guilds → Feed
channel**, or the `feeds[<server>]` entry), or turn off **Announce players** (`announce`) for that
server.
**Move the feed to another channel**: change the feed channel in the panel's **Guilds** tab;
saving applies with hot reload (no restart).

## Inactivity auto-stop notices

The bot does **not** shut servers down on its own anymore: the **Idle Auto-Stop** panel plugin owns
that logic and publishes notices through the panel notice contract
(`GET /api/plugins/<pluginId>/notices`). The bot polls the enabled sources in the `notices` section
of its configuration and relays `idle` (advance warning), `stopped` (auto-shutdown) and generic
`message` notices to Discord.

For a server, notices go to the guild's feed channel when **Plugin notices** (`pluginNotices: true`)
is enabled in the panel's `servers` section; a notice with an explicit `channel_id` goes to that
channel. Delivery is idempotent: a cursor per source and server/channel is stored in
`data/state.json` (`noticeCursors`), and the backlog existing when a source is first seen is skipped.
See [configuration.md](configuration.md) for the `notices` section.

## Common problems

| Symptom | Likely cause | What to check |
|---|---|---|
| Nothing ever arrives at the channel | Missing `announce: true`, the server is not in the guild's `servers` allowlist, or the guild has no `feedChannelId` / `feeds[<server>]` | Container `logs`: look for `baseline server 8`; check the panel's **Servers** and **Guilds** tabs |
| One notice arrived and then nothing | Nobody actually joined/left | Try `/players mc-survival` |
| The channel floods with notices on startup | State deleted and server shut down | Check `data/state.json` (it must exist with `players`) |
| `does not support listing players` | The game doesn't support `list` via RCON | Normal: set a `logPath` for that server (Minecraft `latest.log`, Sons of the Forest `config/logs/sotf_log_*.txt`) to re-enable its feed |
| With `logPath`: nothing is ever announced | Wrong path, or the mount is missing | `docker logs`: look for `player source = log ...`; `docker compose exec gameap-bot ls -l <logPath>` |
| `could not announce to <id>` | The bot lost permission in the channel (or it was deleted) | Permissions: View Channel + Send Messages + Embed Links |