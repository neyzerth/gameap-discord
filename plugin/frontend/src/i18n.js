// Shared UI strings for the Discord bot configuration plugin pages. Language
// follows the panel (window.gameapLang) and falls back to the browser locale.
const DICT = {
  en: {
    title: 'Discord Bot Config',
    intro: 'Source of truth for the GameAP Discord bot. The bot polls this configuration every 30 s with its PAT; runtime overrides written by /feed, /autostop and /language are stored here too.',
    loading: 'Loading…',
    load_error: 'Could not load the configuration',
    saved: 'Saved',
    error: 'Could not save',
    save: 'Save',
    remove: 'Remove',
    add: 'Add',
    copy: 'Copy',
    copied: 'Copied',
    copy_error: 'Could not copy — select the token and press Ctrl+C',
    inherit: 'inherit',
    admin_only: 'Only administrators can change these settings.',
    seeded_yes: 'Configured',
    seeded_no: 'Not configured yet',
    revision: 'Revision',
    not_seeded_hint: 'The plugin has no configuration yet, so the bot keeps using its local config/*.json files. To make the plugin the source of truth, start the bot once with BOT_CONFIG_AUTO_SEED=true and BOT_CONFIG_TOKEN set: it uploads its current files here. From then on, edit everything from this page.',

    tab_servers: 'Servers',
    tab_guilds: 'Guilds',
    tab_power: 'Power',
    tab_events: 'Events',
    tab_commands: 'Commands',
    tab_overrides: 'Overrides',
    tab_bridge: 'Bot access',

    servers_hint: 'Game servers the bot knows, with the alias used in commands and the Discord behavior of each one.',
    no_servers: 'No servers configured yet.',
    pick_server: 'Choose a panel server…',
    add_server: 'Add server',
    alias: 'Alias',
    label: 'Label',
    emoji: 'Emoji',
    announce: 'Announce players',
    plugin_notices: 'Plugin notices',
    log_path: 'Log path (in the bot container)',
    autostop_hours: 'Auto-stop hours',
    autostop_warn: 'Warn minutes',

    guilds_hint: 'Default values and per-Discord-server settings: feed channel, allowlist, operator roles and language.',
    defaults: 'Defaults',
    guilds: 'Discord servers',
    guild_id: 'Guild id',
    add_guild: 'Add guild',
    feed_channel: 'Feed channel id',
    locale: 'Language',
    admin_bypass: 'Admin bypass',
    allowlist: 'Servers allowlist',
    allowlist_ph: 'comma-separated ids; empty = all servers',
    operator_roles: 'Operator role ids',
    operator_roles_ph: 'comma-separated role ids',
    command_roles: 'Command roles (JSON)',
    no_guilds: 'No Discord servers configured yet.',
    true: 'yes',
    false: 'no',

    power_hint: 'UPS (NUT) watch: announces outages and can stop the servers on low battery.',
    enabled: 'Enabled',
    dry_run: 'Dry run',
    ups_host: 'NUT host',
    ups_port: 'NUT port',
    ups_name: 'UPS name',
    ups_timeout: 'NUT timeout (ms)',
    poll_ms: 'Poll interval (ms)',
    power_servers: 'Servers to stop',
    channels: 'Channels per guild (JSON)',
    notify_everyone: 'Mention on low battery',
    low_battery_mention: 'Mention text',
    stop_on_low: 'Stop servers on low battery',
    stop_delay: 'Delay before stopping (ms)',
    imminent_ms: 'Stage 2 after time on battery (ms)',

    events_hint: 'Scheduled one-shot messages (config/event.json shape). Empty object = feature off.',
    commands_hint: 'Custom slash commands per guild (config/commands.json shape). Saving re-registers them in Discord on the next bot poll.',
    overrides_hint: 'Runtime overrides written by the bot commands. The bot wins over the base configuration for these keys; clearing one restores the base value.',
    kind: 'Kind',
    key: 'Key',
    value: 'Value',
    clear: 'Clear',
    no_overrides: 'No runtime overrides.',

    bridge_token: 'Bridge token',
    bridge_hint: 'The bot sends this token in the X-Bot-Token header when it persists a runtime override. Set it as BOT_CONFIG_TOKEN in the bot .env and recreate the container.',
    rotate: 'Rotate token',
    bridge_howto: 'The bot reads GET /api/plugins/discordconfig/config with its PAT (no token needed for reading).',
    json_invalid: 'Invalid JSON:',

    tab_title: 'Discord',
    server_tab_hint: 'Discord settings for this game server inside the bot configuration.',
    server_missing: 'This server is not configured in the bot yet.',
    create_entry: 'Add this server to the bot',
    server_id_note: 'Server id',
  },
  es: {
    title: 'Configuración del bot de Discord',
    intro: 'Fuente de verdad del bot de Discord de GameAP. El bot consulta esta configuración cada 30 s con su PAT; los overrides de ejecución de /feed, /autostop y /language también se guardan aquí.',
    loading: 'Cargando…',
    load_error: 'No se pudo cargar la configuración',
    saved: 'Guardado',
    error: 'No se pudo guardar',
    save: 'Guardar',
    remove: 'Quitar',
    add: 'Agregar',
    copy: 'Copiar',
    copied: 'Copiado',
    copy_error: 'No se pudo copiar — selecciona el token y pulsa Ctrl+C',
    inherit: 'heredar',
    admin_only: 'Solo los administradores pueden cambiar estos ajustes.',
    seeded_yes: 'Configurado',
    seeded_no: 'Sin configurar todavía',
    revision: 'Revisión',
    not_seeded_hint: 'El plugin todavía no tiene configuración, así que el bot sigue usando sus archivos locales config/*.json. Para que el plugin sea la fuente de verdad, arranca el bot una vez con BOT_CONFIG_AUTO_SEED=true y BOT_CONFIG_TOKEN definidos: sube sus archivos actuales aquí. De ahí en adelante, edita todo desde esta página.',

    tab_servers: 'Servidores',
    tab_guilds: 'Guilds',
    tab_power: 'Energía',
    tab_events: 'Eventos',
    tab_commands: 'Comandos',
    tab_overrides: 'Overrides',
    tab_bridge: 'Acceso del bot',

    servers_hint: 'Servidores de juego que conoce el bot, con el alias que se usa en los comandos y el comportamiento de cada uno en Discord.',
    no_servers: 'Todavía no hay servidores configurados.',
    pick_server: 'Elige un servidor del panel…',
    add_server: 'Agregar servidor',
    alias: 'Alias',
    label: 'Etiqueta',
    emoji: 'Emoji',
    announce: 'Anunciar jugadores',
    plugin_notices: 'Avisos del plugin',
    log_path: 'Ruta del log (en el contenedor del bot)',
    autostop_hours: 'Horas de auto-apagado',
    autostop_warn: 'Minutos de aviso',

    guilds_hint: 'Valores por defecto y ajustes por servidor de Discord: canal del feed, allowlist, roles de operador e idioma.',
    defaults: 'Valores por defecto',
    guilds: 'Servidores de Discord',
    guild_id: 'Id del guild',
    add_guild: 'Agregar guild',
    feed_channel: 'Id del canal del feed',
    locale: 'Idioma',
    admin_bypass: 'Bypass de admin',
    allowlist: 'Allowlist de servidores',
    allowlist_ph: 'ids separados por comas; vacío = todos',
    operator_roles: 'Ids de roles de operador',
    operator_roles_ph: 'ids de rol separados por comas',
    command_roles: 'Roles por comando (JSON)',
    no_guilds: 'Todavía no hay servidores de Discord configurados.',
    true: 'sí',
    false: 'no',

    power_hint: 'Vigilancia del UPS (NUT): anuncia cortes y puede apagar los servidores con batería baja.',
    enabled: 'Activo',
    dry_run: 'Simulación',
    ups_host: 'Host de NUT',
    ups_port: 'Puerto de NUT',
    ups_name: 'Nombre del UPS',
    ups_timeout: 'Timeout de NUT (ms)',
    poll_ms: 'Intervalo de sondeo (ms)',
    power_servers: 'Servidores a apagar',
    channels: 'Canales por guild (JSON)',
    notify_everyone: 'Mencionar con batería baja',
    low_battery_mention: 'Texto de la mención',
    stop_on_low: 'Apagar servidores con batería baja',
    stop_delay: 'Espera antes de apagar (ms)',
    imminent_ms: 'Etapa 2 tras tiempo en batería (ms)',

    events_hint: 'Mensajes programados de una sola vez (forma de config/event.json). Objeto vacío = función apagada.',
    commands_hint: 'Comandos slash personalizados por guild (forma de config/commands.json). Al guardar se re-registran en Discord en el siguiente sondeo del bot.',
    overrides_hint: 'Overrides de ejecución escritos por los comandos del bot. El bot gana sobre la configuración base en estas claves; al limpiar uno vuelve el valor base.',
    kind: 'Tipo',
    key: 'Clave',
    value: 'Valor',
    clear: 'Limpiar',
    no_overrides: 'Sin overrides de ejecución.',

    bridge_token: 'Token puente',
    bridge_hint: 'El bot manda este token en el header X-Bot-Token cuando persiste un override de ejecución. Ponlo como BOT_CONFIG_TOKEN en el .env del bot y recrea el contenedor.',
    rotate: 'Rotar token',
    bridge_howto: 'El bot lee GET /api/plugins/discordconfig/config con su PAT (para leer no necesita token).',
    json_invalid: 'JSON inválido:',

    tab_title: 'Discord',
    server_tab_hint: 'Ajustes de Discord de este servidor de juego dentro de la configuración del bot.',
    server_missing: 'Este servidor todavía no está configurado en el bot.',
    create_entry: 'Agregar este servidor al bot',
    server_id_note: 'Id del servidor',
  },
}

function resolveLang() {
  if (typeof window !== 'undefined' && window.gameapLang) return String(window.gameapLang)
  if (typeof navigator !== 'undefined' && navigator.language) return navigator.language
  return 'en'
}

const dict = resolveLang().toLowerCase().startsWith('es') ? DICT.es : DICT.en

export function t(key) {
  return dict[key] ?? key
}

export function fmt(key, params) {
  return t(key).replace(/\{(\w+)\}/g, (_, name) => String(params?.[name] ?? ''))
}

export function tri(value) {
  return value === true || value === 'true' ? true : value === false || value === 'false' ? false : null
}

export function numberOrNull(value) {
  const n = Number(value)
  return value === '' || value === null || value === undefined || Number.isNaN(n) ? null : n
}

export function parseJsonObject(text, label) {
  const raw = String(text ?? '').trim()
  if (!raw) return {}
  let value
  try {
    value = JSON.parse(raw)
  } catch (err) {
    throw new Error(`${t('json_invalid')} ${label} (${err.message})`)
  }
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${t('json_invalid')} ${label} (${t('value')}: object expected)`)
  }
  return value
}
