# GameAP Discord — panel plugin + bot

One repository for the two halves of the GameAP ↔ Discord integration: the
**Discord Bot Config** plugin that lives inside the GameAP panel and the
**Discord bot** that answers slash commands and posts announcements.

## Halves

| Half | Directory | Runs as | Purpose |
|---|---|---|---|
| Panel plugin | `plugin/` | WASM inside the GameAP panel (plugin id `discordconfig`) | Control plane: configuration, onboarding, presence, actions, notice sources |
| Discord bot | `bot/` | Node 22 container (`ghcr.io/neyzerth/gameap-discord`) | Discord runtime: slash commands, player feed, scheduled events, notices relay |

Both halves share one version (the root `VERSION` file), are built and
released together, and can run on different servers: the bot only makes
outbound connections (Discord gateway + the panel HTTP API), so the panel never
has to reach the bot.

## Documentation

- [Architecture](docs/architecture.md) — the two halves, the contracts between them, separate-server topology.
- [Contracts](docs/contracts.md) — config bundle, presence, inbox and notices (`contract/`).
- [Development](docs/development.md) — layout, tests, build and release.
- [Upgrade to 1.0](docs/upgrade-1.0.md) — plugin-then-bot upgrade order, env cleanup and rollback.
- [Changelog](CHANGELOG.md)
- [Bot manual](bot/docs/README.md) — commands, configuration, feed, events, i18n.
- [Plugin README](plugin/README.md) — building and installing the panel plugin.

## Development quick start

- Bot tests: `cd bot && npm test` · docs check: `npm run check:docs` · version check: `npm run check:version`.
- Plugin tests and build: `cd plugin && make test && make build && make inspect` (Go 1.27, Node 22; `make deps` clones the panel SDK at `GAMEAP_VERSION`, default `v4.5.11`).
- Everything: `make check` from the repository root.
