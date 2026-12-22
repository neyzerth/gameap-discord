[English](../configuration.md) · **Español**

# Configuración

Ocho archivos JSON de configuración/estado y un `.env`. Dentro de `config/`, el repo solo versiona las **plantillas** `*.example.json`: los
`config/servers.json` y `config/guilds.json` reales son locales (están en `.gitignore`) porque llevan
los ids de tus guilds, canales y servidores. Los `data/*.json` son **estado en runtime** y se pueden
borrar sin perder configuración.

```
compose.yaml          contenedor (host network, user 1000, mounts)
.env                  secretos: DISCORD_TOKEN, GAMEAP_TOKEN (chmod 600, nunca al repo)
config/servers.json   catálogo de game servers: alias, label, emoji, announce, autoStop
config/guilds.json    por Discord: canal de feed, roles operadores (por comando), servidores visibles
config/power.json     opcional: avisos de corte de energía (UPS/NUT)
config/event.json     opcional: mensajes programados de una sola vez (fecha, canales, texto)
data/state.json       watcher: jugadores conocidos, reloj de inactividad y suscripciones
data/feeds.json       overrides de /feed (on/off y canal)
data/autostop.json    overrides de /autostop (por servidor)
data/locale.json      overrides de /language (por guild)
```

Primera vez (o clon nuevo):

```bash
cp config/servers.example.json config/servers.json
cp config/guilds.example.json  config/guilds.json    # y editar alias/label/ids reales
```

## Fuente de configuración: el plugin del panel

El plugin de GameAP **Discord Bot Config** (`discordconfig`) es la **fuente de verdad**: las secciones
`servers`, `guilds`, `commands`, `power` y `event` más los overrides de ejecución viven en el
`gameap-storage` del plugin y se editan desde su página en el panel (**Admin → Bot de Discord**, y
una pestaña **Discord** en cada página de servidor). Los archivos de `config/` y `data/` siguen
siendo el **arranque y el respaldo** mientras el plugin no esté instalado, sin sembrar o inaccesible.

El bot consulta `GET /api/plugins/discordconfig/config` con su PAT cada `CONFIG_POLL_MS` (30 s) y
aplica una revisión nueva **sin reiniciar**: `servers`, `guilds` y los overrides los lee en vivo el
siguiente ciclo del watcher, un cambio en `commands` re-registra los comandos por guild en Discord,
y `power`/`event` reinician sus bucles. Los overrides de ejecución (`/feed`, `/autostop`,
`/language`) se persisten con `POST /api/plugins/discordconfig/bot/overrides` usando el token puente de
la pestaña **Acceso del bot** del plugin (`BOT_CONFIG_TOKEN`); el archivo local de `data/*.json` se
escribe también como espejo de respaldo.

El log de arranque dice qué fuente manda: `config source: panel plugin (revision N)` o
`config source: local files`. Para sembrar un plugin vacío: arranca el bot una vez con
`BOT_CONFIG_TOKEN` y `BOT_CONFIG_AUTO_SEED=true`; en el primer sondeo ve `seeded: false` y sube los
`config/*.json` locales y los overrides con `POST /api/plugins/discordconfig/bot/import`. De ahí en
adelante manda el plugin (la siembra solo ocurre mientras no tiene nada guardado).

```mermaid
flowchart LR
  PAGE["Página del panel<br/>Admin → Bot de Discord"] --> PLG["plugin discordconfig<br/>gameap-storage: bundle"]
  BOT["gameap-bot"] -- "GET /config (PAT)<br/>cada CONFIG_POLL_MS" --> PLG
  BOT -- "POST /bot/overrides<br/>X-Bot-Token" --> PLG
  FILES["config/*.json + data/*.json"] -. "respaldo / siembra" .-> BOT
```

## Variables de entorno

| Variable | Default | Para qué |
|---|---|---|
| `DISCORD_TOKEN` | — | Token del bot (obligatorio) |
| `GAMEAP_TOKEN` | — | PAT del panel (obligatorio) |
| `GAMEAP_API_URL` | `http://127.0.0.1:8025` | Base de la API del panel |
| `POLL_INTERVAL_MS` | `20000` | Intervalo del watcher (20 s) |
| `CONFIG_POLL_MS` | `30000` | Cada cuánto pide el bot una revisión nueva de config al plugin del panel (`0` = apagado) |
| `BOT_CONFIG_TOKEN` | — | Token puente (pestaña **Acceso del bot** del plugin) necesario para persistir overrides de ejecución vía el panel |
| `BOT_CONFIG_AUTO_SEED` | `false` | `true` = en el primer sondeo, subir los archivos y overrides locales a un plugin que aún no tiene configuración |
| `LOG_LEVEL` | `info` | `debug`, `info`, `warn`, `error` |
| `DEFAULT_LOCALE` | `en` | Idioma base: `en` o `es-MX` (vacío = `en`) |
| `AUTOSTOP_DRY_RUN` | `false` | `true` = el auto-apagado solo loguea y anuncia lo que haría, **no** apaga (ojo: se lee al crear el contenedor, hace falta `docker compose up -d`) |
| `AUTOSTOP_FILE` | `./data/autostop.json` | Overrides de `/autostop` |
| `SERVERS_FILE` | `./config/servers.json` | Catálogo |
| `GUILDS_FILE` | `./config/guilds.json` | Config por guild |
| `STATE_FILE` | `./data/state.json` | Estado del watcher |
| `FEEDS_STATE_FILE` | `./data/feeds.json` | Overrides de `/feed` |
| `LOCALES_STATE_FILE` | `./data/locale.json` | Overrides de `/language` |
| `DISCORD_APP_ID` | — | Solo informativo: `deploy-commands.js` resuelve el id desde el token |
| `EVENT_FILE` | `./config/event.json` | Mensajes programados (opcional; sin archivo = función apagada) |
| `GAMEAP_SERVERS_DIR` | — (obligatoria en `compose.yaml`) | Directorio del host con los game servers; se monta en `/gameap` en solo lectura para que el feed lea sus logs |

`DISCORD_GUILD_ID` **no** lo usa el código. Antes servía de fallback para el registro por guild y
era la causa de comandos duplicados; hoy el registro por guild exige `--guild <id>` explícito.

## `config/servers.json`

Clave = id del servidor en el panel (string). `announce: true` es lo que mete al servidor en el
sondeo del watcher.

| Campo | Obligatorio | Efecto |
|---|---|---|
| `alias` | recomendado | Nombre corto para los comandos (`/start mc-survival`) y valor del autocompletado |
| `label` | recomendado | Nombre bonito en los embeds (`MC Survival` en vez de `MC Survival Server 1.20`) |
| `emoji` | no | Prefijo del título del embed (`🎲 MC Survival`) |
| `announce` | no | `true` = el watcher lo sondea y puede alimentar feeds |
| `autoStop` | no | `{ "hours": 2, "warnMinutes": 15 }` = apagado automático tras N horas sin jugadores (ver [autostop.md](autostop.md)) |
| `logPath` | no | Ruta (del contenedor) al `latest.log` del servidor. Con ella el feed lee el log en vez de sondear `rcon/players` (ver [feed.md](feed.md)) |

```json
{
  "8": { "alias": "mc-survival", "label": "MC Survival", "emoji": "🎲", "announce": true,
         "autoStop": { "hours": 2, "warnMinutes": 15 } }
}
```

Un servidor con `autoStop` se sondea aunque **no** tenga `announce: true` (el reloj de inactividad se
alimenta del mismo ciclo), pero sin `announce` no habrá feed de jugadores.

Servidores fuera de este archivo **no existen** para el bot (no salen en `/servers` ni en el
autocompletado, y no se pueden usar en ningún comando).

## `config/guilds.json`

```json
{
  "defaults": { "operatorRoleIds": [], "commandRoles": {}, "adminBypass": true, "feedChannelId": null, "servers": null, "locale": null },
  "guilds": {
    "123456789012345678": {
      "feedChannelId": "234567890123456789",
      "operatorRoleIds": ["456789012345678901"],
      "commandRoles": { "rcon": ["567890123456789012"] },
      "servers": ["8"],
      "feeds": { "8": "234567890123456789" },
      "locale": "es-MX"
    },
    "345678901234567890": { "operatorRoleIds": [], "servers": null }
  }
}
```

| Campo | Default | Efecto |
|---|---|---|
| `operatorRoleIds` | `[]` | `[]` → **cualquiera** puede usar los comandos de control, salvo que `commandRoles` restrinja alguno (setup actual de amigos de confianza). Con ids → solo quien tenga uno de esos roles |
| `commandRoles` | `{}` | Roles **por comando**: `{ "<comando>": ["<id rol>"] }`. **Reemplaza** a `operatorRoleIds` en ese comando (puede ser más chico o más amplio). Una lista vacía significa "no definido" y hereda `operatorRoleIds` |
| `adminBypass` | `true` | `true` → quien tenga el flag Administrator de Discord salta todo chequeo de roles. `false` → los roles son obligatorios incluso para admins |
| `servers` | `null` | `null` → ve todos los de `servers.json`. Con lista → solo esos ids. También es la allowlist del **feed**: un servidor fuera de ella nunca anuncia en ese guild |
| `feedChannelId` | `null` | Canal por defecto del feed para ese guild |
| `feeds` | `{}` | Canal específico por servidor: `{ "<serverId>": "<channelId>" }` |
| `locale` | `null` | Idioma de este guild: `en`, `es-MX` o cualquier tag BCP-47 (una variante regional como `es-AR` la sirve el catálogo de su idioma, `es-MX`). `null` → hereda `defaults.locale` (ver [Resolución del idioma](#resolución-del-idioma)) |

`defaults` se aplica a los guilds que no declaran el campo: así un guild nuevo hereda "todos los
servidores, sin operadores restringidos, sin feed" y se ajusta después. `commandRoles` hereda igual
y **por comando**: `defaults.commandRoles.rcon` se aplica a un guild que no declara su propio `rcon`.

El gate de roles se resuelve **por comando** (`src/permissions.js`): `commandRoles.<comando>` →
`operatorRoleIds` → **todos**. Una lista vacía significa "no definido" (hereda el siguiente nivel) y
`commandRoles.<comando>` **reemplaza** la lista de operadores para ese comando en lugar de
intersectarse con ella. Detalle en [commands.md](commands.md).

Un guild que **no** está en el archivo igual puede usar los comandos (con los defaults), pero no
tiene feed hasta que se configure o alguien use `/feed <server> on`.

## Resolución del idioma

El bot resuelve **un idioma por guild**, tomando el primer candidato de esta cadena que corresponda
a un catálogo:

1. Override de `/language` para ese guild, guardado en `data/locale.json` (no versionado).
2. `guilds["<GUILD_ID>"].locale` en `config/guilds.json`.
3. `defaults.locale` en `config/guilds.json`.
4. `DEFAULT_LOCALE` del `.env`.
5. Idioma base: `en`.

Un valor sin catálogo se ignora y la resolución pasa al siguiente candidato — y una variante
regional (`es-AR`, `es-419`) la sirve el catálogo de su idioma (`es-MX`). El idioma afecta todo lo
que el bot escribe en Discord; **los nombres de los comandos siguen en inglés** y los logs de
consola también.

`/language` sin argumento muestra el idioma efectivo y de dónde sale. `/language locale:es-MX`
guarda un override para este guild en `data/locale.json`; `/language locale:auto` lo borra, así la
siguiente resolución vuelve a la cadena de la config.

## Precedencia del canal de feed

El watcher pregunta `feedTarget(guildId, serverId)` y resuelve en este orden: gana el primero que
exista.

```mermaid
flowchart TD
  A["servidor en pollTargets()<br/>announce = true"] --> B{"isAnnounceOn<br/>guild + server"}
  B -- "override off" --> NO["no anuncia"]
  B -- "override on / announce true" --> C{"¿override con canal?<br/>data/feeds.json"}
  C -- sí --> CH1["canal del /feed más reciente"]
  C -- no --> D{"¿feeds del guild?<br/>config/guilds.json"}
  D -- sí --> CH2["feeds[serverId]"]
  D -- no --> E{"¿feedChannelId del guild?"}
  E -- sí --> CH3["feedChannelId"]
  E -- no --> NO2["no anuncia"]
```

Regla corta: **lo que hiciste con `/feed` manda sobre el archivo**, y el archivo manda sobre el
default. Por eso `/feed <server> off` silencia aunque la config diga lo contrario, y `on` apunta al
canal donde lo escribiste.

## `data/feeds.json`

Lo escribe `/feed`; no lo edites a mano salvo emergencia. Cuando el bot corre desde el plugin del
panel el override vive en el storage del plugin (se ve en su pestaña **Overrides**); este archivo es
el espejo local y el respaldo del modo archivos.

```json
{
  "123456789012345678:8": { "on": true, "channelId": "234567890123456789" },
  "123456789012345678:2": { "on": false }
}
```

Clave `"<guildId>:<serverId>"`. Para revertir a lo que dice la config, borra la clave y reinicia
(o reinicia y usa `/feed` de nuevo).

## `data/autostop.json`

Lo escribe `/autostop`; clave = **id del servidor** (no por Discord: el servidor es uno solo y dos
guilds con umbrales distintos se pisarían).

```json
{ "8": { "hours": 2, "warnMinutes": 15 } }
```

Precedencia: override de Discord → `config/servers.json` → desactivado. `/autostop <server> hours:0`
borra la clave (si la config lo activa, vuelve a aplicar). Detalles en [autostop.md](autostop.md).

## `data/state.json`

```json
{
  "servers": { "8": { "players": ["alice"], "initialized": true, "unknown": false } },
  "feeds": { "123456789012345678:8": { "initialized": true } }
}
```

| Campo | Significado |
|---|---|
| `players` | Última lista de jugadores vista |
| `initialized` | Ya se hizo el baseline (la primera lectura no anuncia) |
| `unknown` | El último sondeo falló: se calla y no se inventan salidas |
| `feeds["<guild>:<id>"].initialized` | Esa suscripción ya arrancó en silencio |

Borrar el archivo es seguro: el watcher lo recrea y hace baseline (se pierde el "quién estaba
dentro" pero **no** la configuración).

## `data/locale.json`

Lo escribe `/language`; clave = **id del guild**, valor = el tag de idioma (`es-MX`).

```json
{ "123456789012345678": "es-MX" }
```

Estado en runtime igual que los otros overrides: borra el archivo (o una sola clave) y no se rompe
nada — el guild vuelve a la cadena configurada (`guilds.json` → `DEFAULT_LOCALE` → `en`). No se
versiona (todo `data/` es local) y se puede borrar sin perder configuración.

## Aplicar cambios

| Cambio | Cómo se aplica |
|---|---|
| Cualquier sección u override en el plugin del panel | En el siguiente sondeo de config (≤ `CONFIG_POLL_MS`), sin reiniciar |
| `data/feeds.json` | Inmediato (lo escribe `/feed` y lo recarga en memoria) |
| `data/locale.json` | Inmediato (lo escribe `/language` y lo recarga en memoria) |
| `config/guilds.json` o `config/servers.json` (modo archivos) | Reiniciar el contenedor: `docker compose restart` (se leen una vez y se cachean) |
| `.env` | `docker compose up -d` (recrea con las nuevas variables) |
| Comandos (`src/commands/`) | `npm run deploy` (registro global) + `docker compose pull && docker compose up -d` |

> En modo plugin los `config/*.json` locales solo se leen cuando el plugin del panel no está
> disponible o no tiene configuración sembrada. La recarga en caliente viene de
> `src/config-source.js`: pide el bundle, lo valida y llama a `applyBundle()`, que cambia la
> configuración y le dice a `index.js` qué se movió (re-registro de comandos, reinicio de los
> watchers de energía/eventos).
