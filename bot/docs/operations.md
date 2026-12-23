# Operation

Bot runbook: deploy, update, rotate credentials, upgrade and diagnose. Everything runs from
`/opt/gameap-discord-bot` (also visible from Dockge).

## Requirements

| Item | Detail |
|---|---|
| Docker + compose | The bot runs in the `gameap-bot` container (`network_mode: host`) |
| Node 22 on the host | Only for `npm run deploy` and `npm test` (the runtime lives in the image) |
| GameAP panel with the plugin runtime | The `discordconfig` plugin installed and configured in **Admin → Discord Bot** |
| Panel PAT | With the 6 abilities from [gameap-api.md](gameap-api.md#required-pat-abilities) |
| Bridge token | Copied from the plugin's **Bot access** tab into `BOT_CONFIG_TOKEN` |
| Discord bot | Own token; View Channel, Send Messages, Embed Links, Read Message History permissions |

## Deployment

```bash
cd /opt/gameap-discord-bot
cp .env.example .env && chmod 600 .env     # fill DISCORD_TOKEN, GAMEAP_TOKEN and BOT_CONFIG_TOKEN
npm install
npm test                                   # the suite, must pass before deploying
npm run deploy                             # registers the GLOBAL commands (all visible)
docker compose pull && docker compose up -d
docker logs -f gameap-bot                  # "loaded 8 commands" + "logged in as ... — N guild(s)"
```

There is **no configuration file to copy or mount**: servers, guilds, custom commands, events and
notice sources are configured in the panel plugin at **Admin → Discord Bot** (install
`dist/discordconfig.wasm` first; see [plugin/README.md](../../plugin/README.md)). The bot applies
the configuration from the panel after it logs in; if the plugin has not been seeded yet it logs
`panel configuration is empty: finish the onboarding in Admin → Discord Bot`.

Expected startup log:

```text
loaded 8 commands
logged in as gameap-bot#1234 — 2 guild(s)
config from the panel plugin applied (revision 12)
```

Details in the `compose.yaml` that are not cosmetic:

- `network_mode: host` — UFW blocks container → host; this way the bot reaches `127.0.0.1:8025`.
  If the bot runs on a **different server** than the panel, set `GAMEAP_API_URL` in `.env` to the
  panel's reachable URL instead (the bot is outbound-only).
- `image:` + a commented `build:` — the image is built and published by the CI workflow (see
  [Using the published image](#using-the-published-image)); uncomment the block to build locally
  and keep `build.network: host`, because BuildKit can't resolve DNS on this host (`npm ci` inside
  the build used to fail).
- `user: "1000:1000"` — the same uid as the host user, so `./data` doesn't end up root-owned.
- `volumes` — `./data:/app/data` (runtime state `state.json` only). The optional
  `${GAMEAP_SERVERS_DIR}:/gameap:ro` volume is only needed when a server sets `logPath` in the
  panel; otherwise leave `logPath` empty and the feed uses RCON.
- `logging` with `max-size: 10m` / `max-file: 3` — the log doesn't grow unchecked.

## Upgrading from 1.0.x to 1.1.0 (bot + plugin)

1. Upload the 1.1.0 `discordconfig.wasm` in the panel (in-place update). On the first load the stored
   bundle is migrated once: the leftover top-level `overrides` member is dropped and the revision is
   bumped.
2. Update the bot image (`ghcr.io/neyzerth/gameap-discord:1.1.0` or `:latest`):
   `docker compose pull && docker compose up -d`. No `.env` changes.
3. Re-register the global commands once (`docker exec gameap-bot node src/deploy-commands.js`, or
   `npm run deploy` from the host) so Discord drops the removed feed and language commands.
4. The feed and the language now come only from the panel: check **Servers → Announce players**,
   **Guilds → Feed channel** and the guild's **Language**.

## Upgrading from 0.x (bot + plugin 1.0)

1. **Upgrade the panel plugin first**: upload/activate the 1.0 `discordconfig.wasm`. On its first
   load it migrates the stored bundle, dropping legacy 0.x sections and per-server blocks,
   and bumps the revision.
2. **Then update the bot image** (`docker compose pull && docker compose up -d`). Configure the new
   `.env`: `BOT_CONFIG_TOKEN` from the plugin's **Bot access** tab, plus the final variables in
   [configuration.md](configuration.md#environment-variables). Legacy 0.x environment variables are
   no longer read.
3. Move the servers and guilds into the panel page if they existed only in local files; remove the
   old config mount and legacy local state files from the host. Only `data/state.json` is used.
4. Re-register the built-in commands if the command set changed (`npm run deploy`) and verify
   `/servers` plus the bot presence in the panel page.

## Updating the code

```bash
cd /opt/gameap-discord-bot
docker compose pull          # pulls the image the CI published from main
docker compose up -d         # recreates the container with the new code
docker logs -f gameap-bot    # "loaded 8 commands"
```

The suite runs in CI before publishing, so there is nothing to test or build on the host. If you are
working on the code locally and don't want to wait for CI, uncomment the `build:` block in
`compose.yaml` and use `docker compose up -d --build`.

If you touched `src/commands/` (name, description, or options), **also**:

```bash
npm run deploy
```

`deploy` re-registers the global commands; all of them are visible and the operator gate runs at
runtime from the panel configuration (no per-guild grants in Discord).

## Using the published image

The `docker` workflow (`.github/workflows/docker.yml`) runs the whole suite and publishes the image
to the GitHub Container Registry:

| Where the build comes from | Tags published |
|---|---|
| push to `main` | `latest`, `sha-<short>` |
| tag `v1.0.0` | `1.0.0`, `1.0`, `latest`, `sha-<short>` |
| pull request | nothing: it only compiles, to validate the Dockerfile |
| manual ("Run workflow") | the same tags as the ref it runs on |

`compose.yaml` already uses that image; the rest of the service is unchanged (`env_file`, the
`./data` volume, the optional game-logs volume, `network_mode: host`):

```yaml
services:
  gameap-bot:
    image: ghcr.io/neyzerth/gameap-discord:latest
    # build:            # uncomment to build locally instead of pulling
    #   context: .
    #   network: host
```

Then `docker compose pull && docker compose up -d`. Pin a version (`:1.0.0`) if you would rather
not follow `latest`.

The image ships **only** `package*.json` and `src/` — there are no config files in it and
`.dockerignore` keeps `.env` and `data/` out of the build context. That is why a container started
from the image needs `.env` passed with `env_file` and a `./data` volume, and gets its configuration
from the panel plugin over HTTP. The package starts private: adjust its visibility in the package
settings on GitHub if you want it public — and if it stays private, `docker login ghcr.io` on the
host first.

## Separating the bot from the panel

The bot is **outbound-only**: it connects to the Discord gateway/REST and to `GAMEAP_API_URL`; it
opens no inbound port and shares no filesystem with the panel.

- Set `GAMEAP_API_URL` to the panel's URL reachable from the bot host (HTTPS or a private network)
  and keep the panel’s plugin API reachable.
- The bot container does not need host networking when the panel is reachable over the network;
  on the same host it does (`network_mode: host`) to reach `127.0.0.1:8025`.
- To read game logs (explicit `logPath` or the auto-detected defaults for `minecraft`/`sotf`), mount
  the panel's whole servers root read-only at `/gameap` (`GAMEAP_SERVERS_DIR=/srv/gameap`; it is the
  parent of `utt/`, `servers/`, `plebes/`). Without the mount, leave `logPath` empty and the feed
  falls back to RCON.
- Secrets stay local: `DISCORD_TOKEN`, `GAMEAP_TOKEN` and `BOT_CONFIG_TOKEN` live only in the bot's
  `.env`; the panel stores the bridge token and never sees the Discord token.

## Command registration: a single source

```mermaid
flowchart TD
  A["where do I register?"] --> B{"do you want it to work<br/>in all guilds?"}
  B -- yes --> C["npm run deploy<br/>global"]
  B -- "no, just one and done" --> D["node --env-file=.env src/deploy-commands.js --guild ID"]
  C --> E["can take up to ~1 h to refresh<br/>in the client"]
  D --> F["instant in that guild"]
  C --> G["NEVER both for the same command"]
  D --> G
  G --> H["if it happened: empty one side<br/>PUT .../commands with [] and Ctrl+R in Discord"]
```

Clearing the per-guild registration of a server (requires the bot token):

```bash
curl -X PUT "https://discord.com/api/v10/applications/<APP_ID>/guilds/<GUILD_ID>/commands" \
  -H "Authorization: Bot ***" -H 'Content-Type: application/json' -d '[]'
```

Globals are changed with `npm run deploy`. If the client shows old or duplicated commands,
`Ctrl+R` in Discord clears the local cache.

### Visibility: commands are visible, the bot gates at runtime

`default_member_permissions` only takes permission bits, so a role id cannot be expressed in the
command definition; per-guild, per-command permission overwrites would be the only place it can
live — and **the bot cannot write them** (Discord answers `403 {"message":"Bots cannot use this
endpoint","code":20001}` to bot tokens). Hiding the gated commands in Discord would therefore force
every guild to grant roles by hand in *Server Settings → Integrations → the app → Manage*, and the
grants silently drift on every redeploy.

The bot registers **every built-in command visible** (no `default_member_permissions`) and enforces
permissions at runtime: `guardOperator` checks the guild's `commandRoles` for that command, then
`operatorRoleIds`, then everyone (with the Administrator bypass unless `adminBypass: false`) and
answers with an ephemeral *"You are not allowed to use this command."* when denied. The panel is
the only place permissions live; no grants in Discord are needed. Only custom commands explicitly
marked `"hidden": true` in the panel are registered hidden (`default_member_permissions: "0"`).

## Plugin permissions for lifecycle notices (1.5.0+)

The **Discord Bot Config** plugin records `server_action` notices (server started/stopped/restarted
from the panel) by subscribing to the panel's server lifecycle events. Event delivery is gated on the
plugin's `listen_events` grant, and installing or updating a plugin does not widen its grants:

1. Panel → **Plugins** → **Discord Bot Config** → **Permissions** → enable `listen_events` → save.
2. The panel reloads the plugin and refreshes its subscriptions; with the grant missing the panel logs
   `plugin subscribes to events without the listen_events grant, subscriptions ignored`.
3. Toggle which actions are announced in the plugin's **Notices → Server actions** card.

## Credentials

| Secret | Where | Rotation |
|---|---|---|
| `DISCORD_TOKEN` | `.env` (chmod 600) | Developer Portal → Bot → Reset Token → update `.env` → `docker compose up -d --force-recreate` |
| `GAMEAP_TOKEN` (PAT) | `.env` | Panel → Profile → API tokens → create a new one with the same abilities, put it in `.env`, recreate the container, and revoke the old one |
| `BOT_CONFIG_TOKEN` | `.env` | Plugin **Admin → Discord Bot → Bot access** → rotate/regenerate → copy the new token into `.env` → `docker compose up -d --force-recreate` → confirm presence returns in the panel |

Rotating the bridge token invalidates the old one immediately. Environment variables are fixed when
the container is **created**, so `docker restart` is not enough: recreate it with
`docker compose up -d --force-recreate` and check the logs/presence.

Rules: `.env` never goes into the repo (it's already in `.gitignore`), logs never print tokens,
and the panel PAT must be created with **only** the 6 required abilities.

## Adding a new Discord guild

1. Invite the bot with the portal link:
   `https://discord.com/oauth2/authorize?client_id=<APP_ID>&scope=bot%20applications.commands&permissions=84992`
   (permissions: View Channel 1024 + Send Messages 2048 + Embed Links 16384 + Read Message History 65536).
2. Read the logs: on entry, the bot prints `joined guild <name> (<id>) — text channels: #channel(<id>) …`
   and publishes a presence ping so the panel page receives the guild's channel and role names.
3. In the panel: **Admin → Discord Bot → Guilds**, add the guild entry (feed channel, servers
   allowlist, operator roles and per-command roles, language). Saving bumps the revision and the
   page queues `sync_now`; the bot applies it in ≤ 5 s (or the next 30 s poll) with no restart.
4. No Discord-side grant is needed: `/start /stop /restart /rcon` are visible to everyone and the
   gate uses the roles you configured (`operatorRoleIds` / `commandRoles`; empty means everyone,
   Administrator always allowed unless `adminBypass: false`).
5. Real test: inject a fake player in `data/state.json` and restart (see
   [development.md](development.md#testing-the-feed-without-real-players)).

## Adding a game server

1. In the panel: **Admin → Discord Bot → Servers** (or a server's **Discord** tab), add the panel
   server with `alias`, `label`, `emoji`, `announce` and, if needed, `pluginNotices` / `logPath`:

```json
"11": { "alias": "valheim", "label": "Valheim", "emoji": "🪓", "announce": true }
```

2. Save: the revision bumps and the bot applies it on `sync_now` (≤ 5 s) or the next poll; no
   container restart.
3. Check `/servers`. The feed is configured in the panel: the server's **Announce players**
   (`announce`) and the guild's **Feed channel** (`feedChannelId` / `feeds`), with the server in the
   guild's allowlist.
4. If the game doesn't support listing players, the watcher detects it and leaves it out of the
   feed with a warning in the logs (once only).
5. For `logPath`, mount the game logs read-only in the bot container (see
   [feeds and logs](feed.md#where-the-player-list-comes-from)); without the mount leave `logPath`
   empty and use RCON.

## Logs and diagnostics

```bash
docker logs --tail 50 gameap-bot          # normal: loaded 8 commands, logged in, config applied, baselines
docker logs -f gameap-bot | grep -i warn  # panel/RCON/channel issues
docker inspect gameap-bot --format 'restarts={{.RestartCount}} status={{.State.Status}}'
docker stats --no-stream gameap-bot       # footprint: ~30 MB RAM, CPU almost 0
```

For more detail, set `LOG_LEVEL=debug` in `.env` and recreate: you'll see config polls, inbox
checks, presence pings and the cycles with the server off (`server 8 is offline; skipping poll`).

| Symptom | Likely cause | Fix |
|---|---|---|
| `missing required environment variables: DISCORD_TOKEN, GAMEAP_TOKEN` | `.env` missing the variable (or a bad env_file) | Fill `.env`, `docker compose up -d` |
| `BOT_CONFIG_TOKEN is not set: presence, panel actions and override writes are disabled` | Bridge token missing | Copy it from the plugin's **Bot access** tab into `.env` and recreate the container |
| `panel configuration is empty: finish the onboarding in Admin → Discord Bot` | Plugin installed but `seeded: false` | Finish the onboarding / import a configuration in the panel page |
| `panel config plugin unavailable` | Panel down, wrong `GAMEAP_API_URL`, PAT rejected, plugin missing | Check `curl <panel>/api/plugins/discordconfig/config` with the PAT; check the plugin is installed |
| Config edit not applied | `sync_now` not drained (inbox token/polling) or revision not bumped | Check `BOT_CONFIG_TOKEN`, logs for `config applied from the panel (revision N)`, wait one `CONFIG_POLL_MS` |
| Bot shows offline in the panel page | Presence blocked (bridge token, panel URL) | `LOG_LEVEL=debug`, check `presence ping failed`; verify `BOT_CONFIG_TOKEN` |
| `Command failed` on all commands | PAT without abilities, or panel down | `curl /api/servers` with the PAT; check abilities |
| Commands don't show up in Discord | Global registration hasn't propagated | `Ctrl+R`; `/help` in a channel; verify `npm run deploy` |
| A gated command replies "You are not allowed to use this command." | The member holds none of the roles from `commandRoles.<command>` / `operatorRoleIds` (and has no Administrator flag, or `adminBypass: false`) | Add the role in the panel's **Guilds** tab (or enable the Administrator bypass); no Discord grant needed |
| A gated command doesn't show up at all | Old command registration still hides it (`default_member_permissions: "0"`) | `npm run deploy` with the current image, then `Ctrl+R` in Discord |
| Duplicated commands appear | Global + per-guild registration, or app with *user install* | Clear the per-guild set (above) and disable user install in the portal; `Ctrl+R` |
| The feed never publishes | No `announce: true`, no `feedChannelId` / `feeds[<server>]`, server outside the guild allowlist, or `unsupported` | `docker logs` (look for `baseline server`), check the panel's **Servers** and **Guilds** tabs |
| `could not announce to <id>` | Bot lacks permissions in that channel | Grant View Channel + Send Messages + Embed Links |
| Container restarts in a loop | Invalid token or quotes in `.env` | `docker logs --tail 20` (the login error shows up) |
| The server shuts itself down | The Idle Auto-Stop plugin (its notices are relayed by the bot) | Check the notice in the feed channel; configure the threshold in the Idle Auto-Stop plugin |
| No start/stop/restart announcements arrive | The plugin lacks the `listen_events` grant, the action toggle is off in **Notices → Server actions**, or the server lacks `pluginNotices`/`announce`/feed channel | Grant `listen_events` in Panel → Plugins → Discord Bot Config → Permissions; check the toggles and the server's switches; panel logs must show no `without the listen_events grant` warning |
| `/start` starts nothing and the embed stays "Starting…" | **Old systemd socket FIFO** (see below) or another Minecraft running (host limit) | `/srv/gameap/fix-gameap-server-start.sh --check <uuid>`; check the console in the panel |

### `/start` always fails and the panel won't start it either: orphaned FIFO

Symptom in the panel/API: the `gsstart` task exits `success` but the server doesn't start (or the
panel returns an error). In the journal:

```
gameap-server-<uuid>.socket: Failed to open FIFO /srv/gameap/.systemd-services/<uuid>.stdin: File exists
gameap-server-<uuid>.socket: Failed with result 'resources'.
gameap-server-<uuid>.service: Start request repeated too quickly / Failed with result 'start-limit-hit'
```

**Exact** cause (read in systemd 255's `src/core/socket.c`, `fifo_address_create`): when binding a
`ListenFIFO`, systemd accepts an already-existing FIFO **only if** it is a FIFO, its mode is exactly
`SocketMode & ~umask` **using the systemd process's umask** and the uid/gid are systemd's. If not,
it returns `-EEXIST` → *"Failed to open FIFO …: File exists"*. On this host PID1's umask is
**0000** (`/proc/1/status`), so the required mode is **0666**; any FIFO at 0664/0644/0600
fails. Consequence: the socket is `failed`; the service starts **without a socket** (`Got no
socket` in the journal), exits immediately and, with `Restart=always`, falls into
`start-limit-hit`. The panel's `gsstart` task still exits `success`, so the error may only
show up minutes after the attempt.

> **Beware of `UMask=` in the `.socket` unit**: systemd applies the unit's umask when creating the
> node, but compares against the process umask. Setting `UMask=0002` makes systemd create the FIFO
> at 0664 and reject it afterwards. This stack's docs carried `UMask=0002` for a while: it was
> wrong and only traded one EEXIST for another. The correct setting is `UMask=0000` (what's
> created and what's required match at 0666).

Fix (once per server, with sudo):

```bash
sudo /srv/gameap/fix-gameap-server-start.sh <uuid>     # deletes the FIFO, resets units, installs a drop-in
# then /start from the panel or Discord
```

The script installs a drop-in `…<uuid>.socket.d/override.conf` with **`UMask=0000`**, an
`ExecStartPre` that removes leftovers and pre-creates the FIFO at 0666 (`rm -f …; mkfifo -m 0666 …;
chmod 0666 …`) and `RemoveOnStop=true`. Drop-ins survive the daemon rewriting the unit at every
boot. The GameAP daemon does **not** create FIFOs (there's no `mkfifo` in its code), so nobody
competes for the file.

**Plan B** if the FIFO keeps fighting: `sudo /srv/gameap/fix-gameap-server-start.sh --no-socket
<uuid>` removes the socket dependency on the `.service` (empty `Sockets=` + `StandardInput=null`).
The server always starts; you lose **sending** commands through the panel console (reading the log
still works and RCON is untouched).

The uuids: `ls /etc/systemd/system | grep 'gameap-server-.*\.socket$'`.

## Backups

Configuration (servers, guilds, commands, events and the bridge token) lives in the panel's plugin
storage (`gameap-storage`), so back up the panel's database/storage with the rest of the panel.

On the bot host, back up `.env` (encrypted, it holds the secrets) and optionally
`data/state.json` (feed baselines, notice cursors, inbox position — disposable):

```bash
tar czf /var/backups/gameap-bot-env-$(date +%F).tar.gz -C /opt/gameap-discord-bot .env data/state.json
```

`data/state.json` is disposable: deleting it only costs a quiet baseline and a re-read of the
notice/inbox cursors; the bot never stores configuration locally.

## Checklist after any change

- [ ] `npm test` green
- [ ] `docker logs --tail 10` without `ERROR`, with `loaded 8 commands`, `config from the panel plugin applied (revision N)` and `— N guild(s)`
- [ ] Bot presence shows up to date in **Admin → Discord Bot**
- [ ] `docker inspect ... RestartCount` at 0
- [ ] A real command tested (`/servers` and `/players <server>`)
- [ ] If you touched the feed: inject a fake player and see the notice in the right channel
- [ ] If you deployed: `/start` appears in Discord for members without Administrator (runtime gate answers when not allowed)