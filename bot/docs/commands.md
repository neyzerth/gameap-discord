# Commands

The 8 commands are registered **globally** (a single source, see
[architecture.md](architecture.md#design-decisions-and-rationale)) and work in any guild where the
bot is present. All declare `setContexts(Guild)`: they do not work over DM.

```mermaid
flowchart LR
  I["interaction<br/>/command"] --> G1{"may run it?<br/>commandRoles / operatorRoleIds"}
  G1 -- no --> E1["ephemeral: You are not allowed"]
  G1 -- yes --> G2{"server exists?<br/>alias or id in panel"}
  G2 -- no --> E2["ephemeral: Unknown server"]
  G2 -- yes --> G3{"allowed in this guild?<br/>guild servers[]"}
  G3 -- no --> E3["ephemeral: not available in this Discord server"]
  G3 -- yes --> RUN["run<br/>panel + embed"]
```

## Summary

| Command | Options | Who? | Reply | Under the hood |
|---|---|---|---|---|
| `/servers` | — | everyone | public | `GET /api/servers` |
| `/status <server>` | server | everyone | public | `GET /status` + `/rcon/features` + `/rcon/players` |
| `/players <server>` | server | everyone | public | `GET /status` + `/rcon/players` |
| `/start <server>` | server | operators | public (progress) | `POST /start` |
| `/stop <server>` | server | operators | public (confirmation) | `POST /stop` |
| `/restart <server>` | server | operators | public (confirmation) | `POST /restart` |
| `/rcon <server> <command>` | server, command | operators | public | `POST /rcon` |
| `/help [command]` | command | everyone | public | commands loaded in memory |

`<server>` accepts the panel **id** (`8`) or the **alias** from the panel plugin's `servers`
section (`mc-survival`); the comparison ignores case. On commands with `autocomplete`, the
dropdown only offers the game servers **visible in that guild** (from the panel's `guilds`
section).

Practical difference: **the information commands** (`/servers`, `/status`, `/players`) **and
`/help` require no permission** (anyone in the Discord server can look), while the gated commands —
`/start`, `/stop`, `/restart` (through `runControl()`) and `/rcon` (directly) — go through
`guardOperator()` with the command name, so each of them can have its own roles.

`GATED_COMMANDS` in `src/registry.js` is exactly `start`, `stop`, `restart` and `rcon`; a test
(`src/gating.test.js`) keeps it in sync with the sources that actually call the guard.

## Who can run what

The gated commands call `guardOperator(interaction, interaction.commandName)`, and
`src/permissions.js` resolves the roles **for that command**:

1. `commandRoles.<command>` of the guild (non-empty) → only those roles.
2. `operatorRoleIds` of the guild (non-empty) → only those roles.
3. neither → **everyone** (the current setup: trusted friends).

An empty list means "not set" and inherits the next level, so `"rcon": []` is **not** "everyone".
`commandRoles.<command>` **replaces** the operator list for that command (it is not intersected with
it): a guild can let moderators `/start` and `/stop` while keeping `/rcon` for admins only. The lists
do **not** accumulate, so list every command that group needs — anything not listed falls back to
`operatorRoleIds`.

```json
"commandRoles": { "start": ["<mod role id>"], "stop": ["<mod role id>"], "rcon": ["<admin role id>"] }
```

A member holding Discord's **Administrator** flag passes every check (useful for the server owner).
`"adminBypass": false` in that guild makes the roles mandatory again, admins included.

The gated commands are registered **visible to everyone** (no `default_member_permissions`): the
panel is the only place permissions are configured, and the gate runs at runtime. A member without
the required roles gets an ephemeral *"You are not allowed to use this command."* instead of the
command silently missing from Discord. Details: [operations.md](operations.md).

Field reference, inheritance from `defaults` and an example: [configuration.md](configuration.md).

Custom commands from the panel's `commands` section run through the same resolution with their own
name, so `commandRoles.<command>` can restrict one of them without touching the rest:
[custom-commands.md](custom-commands.md).

## Information

### `/servers`

Lists all the game servers **visible in that guild** with their status.

- 🟢 `online` · ⚪ `offline` · ❓ no answer from the panel.
- Shows the alias/label from the panel's `servers` section (not the raw panel name), id, game and
  IP:port.
- A game server "down" in the panel is marked offline; a disabled one may not answer and shows ❓.

### `/status <server>`

One game server in detail: status, player count, who is online and whether RCON is configured. It
queries the player list **only if** the game server is active and the game supports listing players,
which is why it works the same with Minecraft and with GMod.

Implementation detail: if `features.rcon === false`, the embed carries the footer *"RCON is not
configured for this server"*.

### `/players <server>`

Player list over RCON. It replies with a clear message instead of an error when:

| Situation | What you will see |
|---|---|
| Game server stopped | `RCON unavailable: the server is stopped.` |
| The game does not support listing players | `This game does not support listing players over RCON.` |
| RCON failed (daemon down, port, etc.) | `RCON error: <status> <message>` |

## Control

`/start`, `/stop` and `/restart` share `runControl()` in `src/control.js`:

1. **Operator guard** → otherwise an ephemeral reply *"You are not allowed to use this command."*
2. **Game server resolution** (alias/id + visibility in the guild, from the panel configuration).
3. `deferReply()` so the interaction is not lost (Discord's 3 s limit).
4. **Already-reached state shortcut**: `/start` on something already running says *"It was already
   running."*; `/stop` on something stopped says *"It was already stopped."* (no order is sent to the
   daemon).
5. **Button confirmation** (only `stop` and `restart`): if there are players, an orange embed showing
   the count and the player list (e.g. **`2` players are online:**, in the guild's language) with
   `Yes, stop` / `Cancel` buttons, 60 s wait, and **only the author** can press them.
   If nobody confirms (or time runs out) → *Cancelled*.
6. **Task submission** to the panel and **tracking** every 4 s up to 120 s, editing the embed with the
   elapsed time. The footer shows `Daemon task #<id>` when the panel returns it.

```mermaid
stateDiagram-v2
  [*] --> Pending: order sent to the panel
  Pending --> Online: processActive = true
  Pending --> Offline: processActive = false
  Online --> Offline: stop
  Offline --> Online: start
  Online --> Online: restart
  note right of Pending
    tracking every 4 s, max 120 s
    if it does not arrive: Still working, check the panel
  end note
```

For `/restart` the bot considers the process finished when it **saw the game server go down** and
then come back: that way it does not mistake the recovery for the old state.

## `/rcon <server> <command>`

Passes your command through, verbatim, to the game server's RCON. It is high-impact and without
validation (beyond rejecting line breaks and `;`), which is why it is operator-only — and why it is
the command that benefits the most from its own `commandRoles.rcon` (a smaller group than the rest
of the control commands).

- Examples: `/rcon mc-survival say Server restarts in 5 minutes`, `/rcon mc-survival list`,
  `/rcon mc-survival whitelist list`.
- The output goes in a code block and is cut at **1800 characters**.
- If the command produces no output: *"RCON command sent (no output)."*

## `/help [command]`

- `/help` → general guide: the commands by category, the game servers available **in that guild**
  and how the feed works.
- `/help command:<name>` → a card with **Usage** (auto-generated from the options), **Options**,
  **Examples** and **Good to know** — the field names follow the guild's language (in Spanish:
  `Uso`, `Opciones`, `Ejemplos`, `Bueno saberlo`).
- The `command` parameter has **autocomplete** that filters the available names.

The help is not hand-written: `src/help.js` builds it from the commands loaded by `src/registry.js`.
To add a command, just export `export const help = { examples: [...], notes: '...' }` and put it into
a category of `CATEGORIES`; if you forget, **the test** `src/help.test.js` **fails**.

## Errors any command can return

| Message | Cause |
|---|---|
| `You are not allowed to use this command.` | The guild restricts that command (`commandRoles[<command>]` or `operatorRoleIds` in the panel) and you hold none of those roles |
| `Unknown server: <value>` | The alias/id is not in the panel plugin's `servers` section |
| `That server is not available in this Discord server.` | The guild's `servers` list in the panel does not include that id |
| `Command failed: <message>` | Uncaught exception (added by the router in `index.js`), ephemeral |
| `RCON failed: <status> <message>` | The panel rejected/failed the RCON (e.g. game server stopped) |
| `Command rejected: line breaks and ";" are not allowed.` | `/rcon` with a line break or `;` |