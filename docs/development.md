# Development

## Layout

| Path | What it is |
|---|---|
| `plugin/` | GameAP panel plugin: Go WASM (`main.go`, `http.go`, `store.go`, …) and the Vue page (`plugin/frontend/`) |
| `bot/` | Discord bot: Node 22 ESM (`src/`), tests, Dockerfile, example compose file |
| `scripts/` | Repository guards: `check-docs.mjs` (docs links, anchors, leak patterns) and `check-version.mjs` |
| `docs/` | Shared documentation (English); [`docs/contracts.md`](contracts.md) covers the JSON contracts |
| `contract/` | Versioned JSON contracts: config bundle, presence, action inbox and the plugin notices schema |
| `bot/docs/` | Bot manual (English) |
| `.github/workflows/ci.yml` | CI: bot tests + docs, plugin tests + build + inspect, image publish, GitHub release on tags |

## Requirements

Go 1.27 and Node 22. The plugin builds against a checkout of the GameAP panel
(`plugin/.deps/gameap`, cloned by `make deps` at `GAMEAP_VERSION`, default
`v4.5.11`); the SDK is not a published module.

## Test and build

| Task | Command |
|---|---|
| Bot tests | `cd bot && npm test` |
| Docs check | `cd bot && npm run check:docs` |
| Version consistency | `cd bot && npm run check:version` |
| Plugin Go tests | `cd plugin && make test` |
| Plugin page + wasm | `cd plugin && make build` (runs the frontend build and `check-bundle.mjs`) |
| Plugin host imports | `cd plugin && make inspect` |
| Everything | `make check` from the repository root |

The panel concatenates every plugin frontend bundle into one `/plugins.js`;
`plugin/frontend/vite.config.js` wraps this bundle in an IIFE with a single
top-level export (`discordBotConfigPlugin`) and `check-bundle.mjs` fails the
build if that ever changes.

## Version

The root `VERSION` file is the only version: `plugin/Makefile` passes it to the
wasm with `-ldflags`, `vite.config.js` injects it as `__APP_VERSION__`, and
`bot/package.json` (plus both lockfiles) must match — `npm run check:version`
enforces it in CI. Releases are tags `v1.0.0`: CI attaches
`dist/discordconfig.wasm` to the GitHub release and publishes the bot image.

## Documentation and conventions

- All documentation is written in **English** (no translated mirror trees). `npm run
  check:docs` fails on broken relative links, dead anchors and lines that match a local
  pattern in `.docs-leaks`.
- Never commit secrets or machine-specific data: `.env`, `data/`, real
  `config/*.json` and `.docs-leaks` are gitignored. `.docs-leaks` (one regex
  per line, see `.docs-leaks.example`) marks local strings that must not leak
  into the public repo.
- The plugin imports only `gameap-log` and `gameap-storage`; anything else
  would pull in privileged panel permissions.
- The bot never opens ports and never stores the Discord token outside its own
  `.env`.
