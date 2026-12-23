# Upgrading to 1.0

> **From 1.0.x to 1.1.0:** upload the 1.1.0 wasm (migrates the bundle by dropping `overrides` and
> bumping the revision), update the bot image to `1.1.0`, and run `docker exec gameap-bot node
> src/deploy-commands.js` once to remove `/feed` and `/language` from Discord. No env changes.

1.0 unifies the panel plugin and the Discord bot in one repository. The plugin becomes the control
plane (configuration, onboarding, presence, action inbox, notice sources) and the bot becomes a
thin Discord runtime driven only by the plugin: `/autostop` and the UPS/NUT power watch are gone
from the bot (the Idle Auto-Stop plugin owns the idle auto-stop, and the notices contract is open
for a future power plugin).

## Before you start

1. Back up the plugin storage (read-only dump):

   ```bash
   docker exec gameap-postgres-1 pg_dump -U gameap -d gameap -t plugin_storage \
     > ~/backups/plugin_storage-$(date +%F).sql
   ```

2. Note the current bot image for rollback: `docker image inspect ghcr.io/neyzerth/gameap-discord:latest --format '{{.Id}}'`.
3. Keep the 0.2.0 wasm around (`discordconfig.wasm` sha256
   `636e9d4ac911c7c2059a11529ac697dfd929e33635039d166f27e6f07898a43b`) in case you need to roll back.

## Order

**Plugin first, then the bot.** The 1.0 plugin still serves the old bot safely (the bot's own
auto-stop and power watch simply stop being configured), so the bot can be updated a few minutes
later.

## 1. Plugin

1. Download `discordconfig.wasm` from the `v1.0.0` GitHub release and upload it in the panel
   (Plugins → Discord Bot Config → update). The plugin id (`discordconfig`) stays the same, so it
   updates in place; no permissions to grant.
2. On the first load the stored bundle is migrated once: `sections.power`, `overrides.autostop` and
   every server's `autoStop` block are removed, a `notices` section is added (`autostop` enabled
   when a server had plugin notices on) and `revision` is bumped.
3. Check `GET /api/plugins/discordconfig/config`: `schemaVersion: 1`, no `power`/`autostop`,
   `servers` without `autoStop`, `notices` present.

## 2. Bot

The image is `ghcr.io/neyzerth/gameap-discord:1.0.0` (also `:1.0`, `:latest`).

1. Edit the stack `.env` (in `/opt/dockge/stacks/gameap-bot`):

   | Keep / set | Remove |
   |---|---|
   | `DISCORD_TOKEN`, `GAMEAP_API_URL`, `GAMEAP_TOKEN`, `BOT_CONFIG_TOKEN` | `BOT_CONFIG_AUTO_SEED`, `AUTOSTOP_DRY_RUN` |
   | `CONFIG_POLL_MS` (30000), `INBOX_POLL_MS` (5000), `POLL_INTERVAL_MS` (20000) | `SERVERS_FILE`, `GUILDS_FILE`, `CUSTOM_COMMANDS_FILE`, `POWER_FILE`, `EVENT_FILE`, `AUTOSTOP_FILE`, `FEEDS_STATE_FILE`, `LOCALES_STATE_FILE`, `DEFAULT_LOCALE` |
   | `LOG_LEVEL`, `STATE_FILE=/app/data/state.json` | |

2. Update `compose.yaml` (see `bot/compose.yaml` in the repo): drop `FEEDS_STATE_FILE` from
   `environment`, drop the `./config:/app/config:ro` volume; keep `./data:/app/data`. The
   `/gameap` logs volume is optional now: mount it only if some server sets `logPath`; otherwise
   leave `logPath` empty in the panel and the feed uses RCON.
3. Remove the old local files from the stack directory: `config/` and `data/feeds.json`,
   `data/locale.json`, `data/autostop.json` (keep `data/state.json` and your `.env`).
4. Pull and recreate: `docker compose pull && docker compose up -d --force-recreate`.
5. Logs should show `config from the panel plugin applied (revision N)` and no `panel config plugin
   unavailable` / `power watch on` lines.

## 3. Verify

- Panel → Admin → Discord Bot → **Start**: the status header shows *Bot online*, the bot version
  and *Bot up to date*; the onboarding wizard is available with the generated `.env`/compose
  snippets if you want to re-run it.
- Change something (a feed channel, a custom command) and save: the page queues `sync_now` and the
  bot applies in a few seconds; the status header confirms the applied revision. No restart.
- **Bot** tab: send a test message to a channel; the action moves to *Done* once the bot acked it.
- **Notices** tab: `autostop` enabled; an Idle Auto-Stop notice (idle warning / server stopped)
  still arrives in the server's feed channel.
- `/autostop` is no longer a bot command; the idle auto-stop is configured in the Idle Auto-Stop
  plugin page.

## Rollback

1. Restore the plugin storage: `psql ... < ~/backups/plugin_storage-YYYY-MM-DD.sql` (restores the
   old bundle including `power`/`autostop`) and re-upload the 0.2.0 wasm.
2. Run the previous bot image (`docker image inspect` id noted above, or the digest from the
   previous CI run) and restore the old `.env`/`compose.yaml` (`./config` mount, `FEEDS_STATE_FILE`,
   `BOT_CONFIG_AUTO_SEED` not needed). The old local `config/` files are only needed if the plugin
   is also rolled back.

## Separate-server deployments

Nothing else changes: the bot still only makes outbound connections (Discord gateway +
`GAMEAP_API_URL`). Set `GAMEAP_API_URL` to the panel's reachable URL in the bot `.env`; no ports
need to be opened toward the bot.
