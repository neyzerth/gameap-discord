# AGENTS.md — gameap-discord monorepo

One repository for the **GameAP Discord** integration:

- `plugin/` — GameAP panel plugin **Discord Bot Config** (plugin id `discordconfig`): Go WASM
  (`main.go`, `http.go`, `store.go`, `control.go`, `ui.go`) + Vue page in `plugin/frontend/`.
  Control plane: the only place the bot is configured (onboarding, presence, action inbox,
  notice sources).
- `bot/` — Discord bot: Node 22 ESM + discord.js v14 (`bot/src/`). Discord runtime: 8 slash
  commands (`servers status players start stop restart rcon help`), player feed, scheduled events,
  relay of notices from other plugins. The bot never configures anything: no runtime overrides,
  no config-writing commands.
- `scripts/` — `check-docs.mjs` (docs links/anchors/leaks) and `check-version.mjs`.
- `contract/` — JSON contracts between the plugin and the bot (bundle, presence, inbox, notices).
- `docs/` and `bot/docs/` — documentation in **English** (single language, no mirrors);
  `scripts/check-docs.mjs` validates relative links/anchors and local leak patterns.
- `VERSION` — the single version shared by the plugin and the bot.
- `.github/workflows/ci.yml` — CI: bot tests + docs + version; plugin tests + build + inspect;
  bot image publish to `ghcr.io/neyzerth/gameap-discord`; release assets on `v*` tags.

The bot and the plugin can be deployed on **different servers**: the bot is outbound-only
(Discord gateway + panel HTTP API). The bot's `.env` holds `DISCORD_TOKEN`, `GAMEAP_API_URL`,
`GAMEAP_TOKEN`, `BOT_CONFIG_TOKEN`; the panel stores the bridge token and never sees the Discord
token.

## Conventions

- Plugin permissions: import only `gameap-log` and `gameap-storage` (`gameap-servers` would pull in
  `manage_servers`). Keep `make inspect` clean.
- Plugin frontend bundle: `vite.config.js` wraps it in an IIFE with a single top-level export
  `discordBotConfigPlugin`; `frontend/scripts/check-bundle.mjs` must stay green (the panel
  concatenates all plugin bundles into one `/plugins.js`).
- Plugin id `discordconfig` is canonical base32; do not rename it. The plugin `Name` is unique in
  the panel DB.
- UI uses the panel's own components (`GInput`, `GSwitch`, `GButton`, `GCard`, `GStatusBadge`,
  chips with picks); no native checkboxes, no raw JSON editors.
- Documentation is written in **English only** (the bot's user-facing strings are still localized
  EN/es-MX via its i18n catalogs). Never commit `.env`, `data/`, real `bot/config/*.json`,
  `.docs-leaks` or generated artifacts (`plugin/dist`, `plugin/.deps`, `node_modules`).
- Bump versions only in `VERSION`, then `npm version <v> --no-git-tag-version` in `bot/` and
  `plugin/frontend/`; `npm run check:version` enforces it.
- Commands: `make check` (root), `cd bot && npm test`, `cd bot && npm run check:docs`,
  `cd plugin && make test build inspect` (Go 1.27 at `/usr/local/go/bin`, Node 22; set
  `PATH=/usr/local/go/bin:$PATH` if `go` is not on PATH).

## Deployed state on this host (homeserver)

- Panel: `gameap-gameap-1` + `gameap-postgres-1` (`/srv/gameap`); the plugin is installed under
  id `discordconfig` from a wasm uploaded in the panel UI (Admin → Plugins).
- Bot: stack `/opt/dockge/stacks/gameap-bot` — a deployment stack (compose + `.env` + `data/`),
  image `ghcr.io/neyzerth/gameap-discord:latest`, `network_mode: host`, `user: "1000:1000"`.
  It is no longer the development checkout; develop in `~/projects/gameap-discord`.
- Skill knowledge and pitfalls: Hermes skills `gameap-discord-bot`, `gameap-plugin-development`,
  `gameap`.