// Pure conversions between the configuration sections served by the plugin and
// the editable drafts the page shows. No Vue, no fetch: the sections the bot
// reads stay the single wire format; the page only translates to/from forms.

// --- labels -------------------------------------------------------------------

export function serverLabel(serversSection, panelServers, id) {
  const key = String(id)
  const entry = serversSection?.[key]
  const fromPanel = (panelServers ?? []).find((s) => String(s.id) === key)
  return entry?.label || entry?.alias || fromPanel?.name || `#${key}`
}

export function guildMetaOf(discord, guildId) {
  return discord?.guilds?.[String(guildId)] ?? null
}

export function guildLabel(discord, guildId) {
  const meta = guildMetaOf(discord, guildId)
  return meta?.name || `Guild ${guildId}`
}

export function channelName(discord, guildId, channelId) {
  const meta = guildMetaOf(discord, guildId)
  const hit = (meta?.channels ?? []).find((c) => String(c.id) === String(channelId))
  return hit?.name || null
}

export function roleName(discord, guildId, roleId) {
  const meta = guildMetaOf(discord, guildId)
  const hit = (meta?.roles ?? []).find((r) => String(r.id) === String(roleId))
  return hit?.name || null
}

// All text channels across every guild, flattened for pickers.
export function allChannelOptions(discord) {
  const out = []
  for (const [guildId, meta] of Object.entries(discord?.guilds ?? {})) {
    for (const channel of meta?.channels ?? []) {
      out.push({
        value: String(channel.id),
        label: `${meta.name || `Guild ${guildId}`} · #${channel.name}`,
      })
    }
  }
  return out
}

// --- commands -------------------------------------------------------------------

function templateLines(def) {
  if (Array.isArray(def?.templates)) return def.templates.map((t) => String(t ?? ''))
  if (typeof def?.template === 'string') return [def.template]
  return ['']
}

function optionDraft(option) {
  return {
    name: String(option?.name ?? ''),
    type: ['string', 'integer', 'boolean'].includes(option?.type) ? option.type : 'string',
    description: String(option?.description ?? ''),
    required: option?.required === true,
    source: option?.source === 'players' ? 'players' : '',
    pattern: String(option?.pattern ?? ''),
  }
}

function targetDraft(def) {
  const options = Array.isArray(def?.options) ? def.options.map(optionDraft) : []
  return { templates: templateLines(def), options }
}

export function normalizeCommands(section) {
  const out = {}
  for (const [guildId, defs] of Object.entries(section?.guilds ?? {})) {
    out[guildId] = {}
    for (const [name, def] of Object.entries(defs ?? {})) {
      const target = targetDraft(def)
      out[guildId][name] = {
        name,
        description: String(def?.description ?? ''),
        server: def?.server == null ? '' : String(def.server),
        ephemeral: def?.ephemeral === true,
        hidden: def?.hidden === true,
        mode: def?.subcommands && typeof def.subcommands === 'object' ? 'sub' : 'single',
        templates: target.templates,
        options: target.options,
        subcommands: def?.subcommands
          ? Object.entries(def.subcommands).map(([subName, subDef]) => ({
              name: subName,
              description: String(subDef?.description ?? ''),
              ...targetDraft(subDef),
            }))
          : [],
      }
    }
  }
  return out
}

export function newCommandDraft(name = '') {
  return {
    name,
    description: '',
    server: '',
    ephemeral: false,
    hidden: false,
    mode: 'single',
    templates: [''],
    options: [],
    subcommands: [],
  }
}

export function newSubcommandDraft() {
  return { name: '', description: '', templates: [''], options: [] }
}

export function newOptionDraft() {
  return { name: '', type: 'string', description: '', required: false, source: '', pattern: '' }
}

function serializeOption(option) {
  const name = String(option.name ?? '').trim()
  const description = String(option.description ?? '').trim()
  const out = { name, type: option.type || 'string', description: description || name }
  if (option.required) out.required = true
  if (option.source === 'players') out.source = 'players'
  const pattern = String(option.pattern ?? '').trim()
  if (pattern) out.pattern = pattern
  return out
}

function serializeTarget(target) {
  const lines = (target?.templates ?? []).map((t) => String(t ?? '').trim()).filter(Boolean)
  const out = lines.length === 1 ? { template: lines[0] } : { templates: lines }
  const options = (target?.options ?? [])
    .filter((o) => String(o.name ?? '').trim() || String(o.description ?? '').trim() || String(o.pattern ?? '').trim())
    .map(serializeOption)
  if (options.length) out.options = options
  return out
}

export function serializeCommands(draft) {
  const guilds = {}
  for (const [guildId, commands] of Object.entries(draft ?? {})) {
    const defs = {}
    for (const command of Object.values(commands ?? {})) {
      const name = String(command.name ?? '').trim()
      const def = { description: String(command.description ?? '').trim() }
      if (command.server) def.server = String(command.server)
      if (command.ephemeral) def.ephemeral = true
      if (command.hidden) def.hidden = true
      if (command.mode === 'sub') {
        const subcommands = {}
        for (const sub of command.subcommands ?? []) {
          const subName = String(sub.name ?? '').trim()
          if (!subName && !String(sub.description ?? '').trim() && !(sub.templates ?? []).some((t) => String(t).trim())) {
            continue
          }
          const out = serializeTarget(sub)
          if (String(sub.description ?? '').trim()) out.description = String(sub.description).trim()
          subcommands[subName] = out
        }
        if (Object.keys(subcommands).length) def.subcommands = subcommands
      } else {
        Object.assign(def, serializeTarget(command))
      }
      defs[name] = def
    }
    if (Object.keys(defs).length) guilds[guildId] = defs
  }
  return { guilds }
}

// --- events ---------------------------------------------------------------------

const pad = (n) => String(n).padStart(2, '0')

export function isoToLocalInput(value) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function localInputToIso(value) {
  if (!value) return ''
  const d = new Date(value)
  if (Number.isNaN(d.getTime())) return String(value)
  return d.toISOString()
}

function channelsOf(value) {
  const list = Array.isArray(value) ? value : value == null ? [] : [value]
  return list.map((c) => String(c)).filter(Boolean)
}

export function normalizeEvent(section) {
  const raw = section && typeof section === 'object' ? section : {}
  return {
    enabled: raw.enabled === true,
    pollMs: raw.pollMs ?? '',
    graceHours: raw.graceHours ?? '',
    events: (Array.isArray(raw.events) ? raw.events : []).map((ev) => ({
      at: isoToLocalInput(ev?.at),
      channels: channelsOf(ev?.channels),
      content: String(ev?.content ?? ''),
    })),
  }
}

export function newEventDraft() {
  return { at: '', channels: [], content: '' }
}

export function serializeEvent(draft) {
  const out = { enabled: draft.enabled === true }
  if (draft.pollMs !== '' && draft.pollMs != null) out.pollMs = Number(draft.pollMs)
  if (draft.graceHours !== '' && draft.graceHours != null) out.graceHours = Number(draft.graceHours)
  out.events = (draft.events ?? []).map((ev) => ({
    at: localInputToIso(ev.at),
    channels: [...(ev.channels ?? [])],
    content: String(ev.content ?? ''),
  }))
  return out
}

// --- guilds helpers -------------------------------------------------------------

export function parseIdList(text) {
  return String(text ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
}

export function guildDraftOf(entry) {
  const raw = entry && typeof entry === 'object' ? entry : {}
  const servers = Array.isArray(raw.servers) ? raw.servers.map(String) : null
  const commandRoles = raw.commandRoles && typeof raw.commandRoles === 'object' ? raw.commandRoles : {}
  return {
    feedChannelId: raw.feedChannelId != null ? String(raw.feedChannelId) : '',
    locale: raw.locale ?? '',
    adminBypass: raw.adminBypass === true ? 'true' : raw.adminBypass === false ? 'false' : '',
    allServers: servers === null,
    servers: servers ?? [],
    operatorRoleIds: Array.isArray(raw.operatorRoleIds) ? raw.operatorRoleIds.map(String) : [],
    commandRoles: Object.entries(commandRoles).map(([command, roles]) => ({
      command,
      roleIds: Array.isArray(roles) ? roles.map(String) : [],
    })),
  }
}

export function newGuildDraft() {
  return {
    feedChannelId: '',
    locale: '',
    adminBypass: '',
    allServers: true,
    servers: [],
    operatorRoleIds: [],
    commandRoles: [],
  }
}

export function applyGuildDraft(draft, original = {}) {
  const entry = { ...original }
  const feed = String(draft.feedChannelId ?? '').trim()
  entry.feedChannelId = feed || null
  if (draft.locale) entry.locale = draft.locale
  else delete entry.locale
  if (draft.adminBypass === 'true') entry.adminBypass = true
  else if (draft.adminBypass === 'false') entry.adminBypass = false
  else delete entry.adminBypass
  entry.servers = draft.allServers ? null : [...draft.servers]
  entry.operatorRoleIds = [...draft.operatorRoleIds]
  const commandRoles = {}
  for (const row of draft.commandRoles ?? []) {
    const command = String(row.command ?? '').trim()
    if (!command) continue
    const roles = (row.roleIds ?? []).map(String).filter(Boolean)
    if (roles.length) commandRoles[command] = roles
    else commandRoles[command] = []
  }
  entry.commandRoles = commandRoles
  return entry
}

export function buildGuildsSection(drafts, rawRoot = {}) {
  const rawGuilds = rawRoot?.guilds ?? {}
  const out = {
    defaults: applyGuildDraft(drafts.defaults, rawRoot?.defaults ?? {}),
    guilds: {},
  }
  for (const [id, draft] of Object.entries(drafts.guilds ?? {})) {
    out.guilds[id] = applyGuildDraft(draft, rawGuilds[id] ?? {})
  }
  return out
}

// --- power channels ---------------------------------------------------------------

export function powerChannelsRows(channels) {
  return Object.entries(channels ?? {}).map(([guildId, channelId]) => ({
    guildId: String(guildId),
    channelId: String(channelId),
  }))
}

export function powerChannelsMap(rows) {
  const out = {}
  for (const row of rows ?? []) {
    const guildId = String(row.guildId ?? '').trim()
    const channelId = String(row.channelId ?? '').trim()
    if (guildId && channelId) out[guildId] = channelId
  }
  return out
}
