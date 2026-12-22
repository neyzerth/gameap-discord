<template>
  <div class="dbc-page">
    <div class="dbc-head">
      <h2>{{ t('title') }}</h2>
      <p class="dbc-hint">{{ t('intro') }}</p>
    </div>

    <p v-if="loading" class="dbc-hint">{{ t('loading') }}</p>
    <p v-else-if="loadError" class="dbc-error">{{ t('load_error') }}</p>

    <template v-else>
      <div class="dbc-statusline">
        <GStatusBadge :color="seeded ? 'green' : 'orange'" :text="seeded ? t('seeded_yes') : t('seeded_no')" />
        <span class="dbc-muted">{{ t('revision') }}: {{ revision }}</span>
      </div>
      <p v-if="!seeded" class="dbc-hint">{{ t('not_seeded_hint') }}</p>

      <nav class="dbc-tabs">
        <button
          v-for="item in tabs"
          :key="item"
          type="button"
          :class="['dbc-tab', { active: tab === item }]"
          @click="selectTab(item)"
        >
          {{ t('tab_' + item) }}
        </button>
      </nav>

      <p v-if="message" :class="['dbc-msg', messageKind === 'error' ? 'dbc-error' : 'dbc-ok']">{{ message }}</p>

      <!-- Servers -->
      <section v-if="tab === 'servers'" class="dbc-section">
        <p class="dbc-hint">{{ t('servers_hint') }}</p>
        <p v-if="!serverEntries.length" class="dbc-hint">{{ t('no_servers') }}</p>

        <GCard v-for="entry in serverEntries" :key="entry.id" :title="serverTitle(entry)">
          <div class="dbc-row">
            <label class="dbc-field">
              <span>{{ t('alias') }}</span>
              <GInput v-model:value="entry.draft.alias" size="small" :aria-label="t('alias')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('label') }}</span>
              <GInput v-model:value="entry.draft.label" size="small" :aria-label="t('label')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('emoji') }}</span>
              <GInput v-model:value="entry.draft.emoji" size="small" :aria-label="t('emoji')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('log_path') }}</span>
              <GInput
                v-model:value="entry.draft.logPath"
                size="small"
                placeholder="/gameap/<dir>/logs/latest.log"
                :aria-label="t('log_path')"
              />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('autostop_hours') }}</span>
              <input
                v-model.number="entry.draft.hours"
                type="number"
                min="0"
                max="168"
                class="dbc-input"
                :aria-label="t('autostop_hours')"
              />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('autostop_warn') }}</span>
              <input
                v-model.number="entry.draft.warnMinutes"
                type="number"
                min="0"
                max="120"
                class="dbc-input"
                :aria-label="t('autostop_warn')"
              />
            </label>
            <label class="dbc-switch">
              <GSwitch v-model:value="entry.draft.announce" size="small" />
              <span>{{ t('announce') }}</span>
            </label>
            <label class="dbc-switch">
              <GSwitch v-model:value="entry.draft.pluginNotices" size="small" />
              <span>{{ t('plugin_notices') }}</span>
            </label>
          </div>
          <p class="dbc-hint" style="margin-top: 8px">{{ t('autostop_hint') }}</p>
          <div class="dbc-actions" style="margin-top: 10px">
            <GButton color="red" size="small" @click="removeServer(entry.id)">{{ t('remove') }}</GButton>
          </div>
        </GCard>

        <div class="dbc-actions">
          <template v-if="panelServerChoices.length">
            <select v-model="addServerId" class="dbc-input dbc-select-wide" :aria-label="t('pick_server')">
              <option value="">{{ t('pick_server') }}</option>
              <option v-for="s in panelServerChoices" :key="s.value" :value="s.value">{{ s.label }}</option>
            </select>
          </template>
          <template v-else>
            <GInput v-model:value="addServerId" size="small" placeholder="9" :aria-label="t('server_id')" />
            <span class="dbc-hint">{{ t('panel_list_unavailable') }}</span>
          </template>
          <GButton color="white" size="small" :disabled="!addServerId" @click="addServer">
            {{ t('add_server') }}
          </GButton>
          <GButton color="green" size="small" @click="saveServers">{{ t('save') }}</GButton>
        </div>
      </section>

      <!-- Guilds -->
      <section v-if="tab === 'guilds'" class="dbc-section">
        <p class="dbc-hint">{{ t('guilds_hint') }}</p>

        <GCard :title="t('defaults')">
          <GuildFields
            :guild="guildsDraft.defaults"
            guild-id=""
            :discord="discord"
            :server-options="serverOptions"
            :command-names="builtinCommands"
          />
        </GCard>

        <p v-if="!guildEntries.length" class="dbc-hint">{{ t('no_guilds') }}</p>
        <GCard v-for="g in guildEntries" :key="g.id" :title="guildTitle(g.id)">
          <p class="dbc-muted dbc-idline">{{ t('guild_id') }}: {{ g.id }}</p>
          <GuildFields
            :guild="g.draft"
            :guild-id="g.id"
            :discord="discord"
            :server-options="serverOptions"
            :command-names="commandNamesFor(g.id)"
          />
          <div class="dbc-actions" style="margin-top: 10px">
            <GButton color="red" size="small" @click="removeGuild(g.id)">{{ t('remove') }}</GButton>
          </div>
        </GCard>

        <div class="dbc-actions">
          <template v-if="unconfiguredGuildChoices.length">
            <select v-model="newGuildId" class="dbc-input dbc-select-wide" :aria-label="t('pick_guild')">
              <option value="">{{ t('pick_guild') }}</option>
              <option v-for="g in unconfiguredGuildChoices" :key="g.value" :value="g.value">{{ g.label }}</option>
            </select>
          </template>
          <template v-else>
            <GInput v-model:value="newGuildId" size="small" placeholder="123456789012345678" :aria-label="t('guild_id')" />
          </template>
          <GButton color="white" size="small" :disabled="!newGuildId" @click="addGuild">{{ t('add_guild') }}</GButton>
          <GButton color="green" size="small" @click="saveGuilds">{{ t('save') }}</GButton>
        </div>
      </section>

      <!-- Power -->
      <section v-if="tab === 'power'" class="dbc-section">
        <p class="dbc-hint">{{ t('power_hint') }}</p>
        <GCard :title="t('tab_power')">
          <div class="dbc-row">
            <label class="dbc-switch">
              <GSwitch v-model:value="powerDraft.enabled" size="small" />
              <span>{{ t('enabled') }}</span>
            </label>
            <label class="dbc-switch">
              <GSwitch v-model:value="powerDraft.dryRun" size="small" />
              <span>{{ t('dry_run') }}</span>
            </label>
            <label class="dbc-field">
              <span>{{ t('ups_host') }}</span>
              <GInput v-model:value="powerDraft.nutHost" size="small" :aria-label="t('ups_host')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('ups_port') }}</span>
              <input v-model.number="powerDraft.nutPort" type="number" min="1" max="65535" class="dbc-input" :aria-label="t('ups_port')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('ups_name') }}</span>
              <GInput v-model:value="powerDraft.nutUps" size="small" :aria-label="t('ups_name')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('ups_timeout') }}</span>
              <input v-model.number="powerDraft.nutTimeoutMs" type="number" min="500" max="15000" class="dbc-input" :aria-label="t('ups_timeout')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('poll_ms') }}</span>
              <input v-model.number="powerDraft.pollMs" type="number" min="2000" max="60000" class="dbc-input" :aria-label="t('poll_ms')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('stop_delay') }}</span>
              <input v-model.number="powerDraft.stopDelayMs" type="number" min="0" max="30000" class="dbc-input" :aria-label="t('stop_delay')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('imminent_ms') }}</span>
              <input v-model.number="powerDraft.imminentOnBatteryMs" type="number" min="0" max="3600000" class="dbc-input" :aria-label="t('imminent_ms')" />
            </label>
            <label class="dbc-switch">
              <GSwitch v-model:value="powerDraft.notifyEveryoneOnLowBattery" size="small" />
              <span>{{ t('notify_everyone') }}</span>
            </label>
            <label class="dbc-switch">
              <GSwitch v-model:value="powerDraft.stopServersOnLowBattery" size="small" />
              <span>{{ t('stop_on_low') }}</span>
            </label>
            <label class="dbc-field">
              <span>{{ t('low_battery_mention') }}</span>
              <GInput v-model:value="powerDraft.lowBatteryMention" size="small" :aria-label="t('low_battery_mention')" />
            </label>
          </div>

          <div class="dbc-field dbc-block">
            <span>{{ t('power_servers') }}</span>
            <div class="dbc-switches">
              <label v-for="s in powerServerChoices" :key="s.value" class="dbc-switch">
                <GSwitch
                  :value="powerDraft.servers.includes(s.value)"
                  size="small"
                  @update:value="(on) => togglePowerServer(s.value, on)"
                />
                <span>{{ s.label }}</span>
              </label>
            </div>
          </div>

          <div class="dbc-field dbc-block">
            <span>{{ t('channels') }}</span>
            <div v-for="(row, index) in powerDraft.channelRows" :key="index" class="dbc-line">
              <select v-model="row.guildId" class="dbc-input" :aria-label="t('guild')">
                <option value="">{{ t('guild') }}</option>
                <option v-for="g in powerGuildChoices(row.guildId)" :key="g.value" :value="g.value">{{ g.label }}</option>
              </select>
              <select
                v-if="channelChoicesFor(row.guildId, row.channelId).length"
                v-model="row.channelId"
                class="dbc-input"
                :aria-label="t('channel')"
              >
                <option value="">{{ t('channel') }}</option>
                <option v-for="c in channelChoicesFor(row.guildId, row.channelId)" :key="c.value" :value="c.value">
                  {{ c.label }}
                </option>
              </select>
              <GInput
                v-else
                v-model:value="row.channelId"
                size="small"
                :placeholder="t('no_meta_channels')"
                :aria-label="t('channel')"
              />
              <GButton color="red" size="small" @click="powerDraft.channelRows.splice(index, 1)">{{ t('remove') }}</GButton>
            </div>
            <div class="dbc-actions">
              <GButton color="white" size="small" @click="addChannelRow">{{ t('add_channel') }}</GButton>
            </div>
          </div>

          <div class="dbc-actions" style="margin-top: 12px">
            <GButton color="green" size="small" @click="savePower">{{ t('save') }}</GButton>
          </div>
        </GCard>
      </section>

      <!-- Events -->
      <section v-if="tab === 'events'" class="dbc-section">
        <EventsEditor
          :event="sections.event"
          :channel-options="channelOptions"
          @save="(value) => saveSection('event', value)"
        />
      </section>

      <!-- Commands -->
      <section v-if="tab === 'commands'" class="dbc-section">
        <CommandsEditor
          :commands="sections.commands"
          :server-options="serverOptions"
          :guild-options="commandGuildOptions"
          @save="(value) => saveSection('commands', value)"
        />
      </section>

      <!-- Overrides -->
      <section v-if="tab === 'overrides'" class="dbc-section">
        <p class="dbc-hint">{{ t('overrides_hint') }}</p>
        <div v-if="overrideRows.length" class="dbc-tablescroll">
          <table class="dbc-table">
            <thead>
              <tr>
                <th>{{ t('kind') }}</th>
                <th>{{ t('target') }}</th>
                <th>{{ t('value') }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in overrideRows" :key="row.kind + row.key">
                <td :data-label="t('kind')">{{ row.kindLabel }}</td>
                <td :data-label="t('target')">{{ row.target }}</td>
                <td :data-label="t('value')">{{ row.value }}</td>
                <td class="dbc-actions" data-label="">
                  <GButton color="red" size="small" @click="clearOverride(row)">{{ t('clear') }}</GButton>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="dbc-hint">{{ t('no_overrides') }}</p>
      </section>

      <!-- Bridge -->
      <section v-if="tab === 'bridge'" class="dbc-section">
        <GCard ref="bridgeCard" :title="t('tab_bridge')">
          <div class="dbc-row">
            <label class="dbc-field">
              <span>{{ t('bridge_token') }}</span>
              <GInput :value="bridge.token" readonly size="small" :aria-label="t('bridge_token')" />
            </label>
            <div class="dbc-actions">
              <GButton color="white" size="small" @click="copyToken">{{ t('copy') }}</GButton>
              <GButton color="red" size="small" @click="rotate">{{ t('rotate') }}</GButton>
            </div>
          </div>
          <p class="dbc-hint" style="margin-top: 10px">{{ t('bridge_hint') }}</p>
          <p class="dbc-hint" style="margin-top: 6px">{{ t('bridge_howto') }}</p>
        </GCard>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { GCard, GInput, GStatusBadge, GSwitch } from '@gameap/ui'
import CommandsEditor from './CommandsEditor.vue'
import EventsEditor from './EventsEditor.vue'
import GuildFields from './GuildFields.vue'
import {
  getBridge, getConfig, getPanelServers, putOverride, putSection, rotateBridge,
} from './api.js'
import { t, fmt } from './i18n.js'
import {
  allChannelOptions, buildGuildsSection, channelName, guildDraftOf, guildLabel, newGuildDraft,
  powerChannelsMap, powerChannelsRows,
} from './models.js'

const tabs = ['servers', 'guilds', 'power', 'events', 'commands', 'overrides', 'bridge']
const BUILTIN_COMMANDS = ['servers', 'status', 'start', 'stop', 'restart', 'players', 'rcon', 'feed', 'autostop', 'language', 'help']

const tab = ref('servers')
const loading = ref(true)
const loadError = ref(false)
const message = ref('')
const messageKind = ref('hint')

const revision = ref(0)
const seeded = ref(false)
const sections = ref({
  servers: {},
  guilds: { defaults: {}, guilds: {} },
  commands: { guilds: {} },
  power: {},
  event: {},
})
const overrides = ref({ feeds: {}, autostop: {}, locales: {} })
const discord = ref({ guilds: {} })
const panelServers = ref([])

const serversDraft = ref({})
const addServerId = ref('')
const guildsDraft = ref({ defaults: newGuildDraft(), guilds: {} })
const newGuildId = ref('')
const powerDraft = ref(emptyPowerDraft())
const bridge = reactive({ token: '' })
const bridgeCard = ref(null)

function emptyPowerDraft() {
  return {
    enabled: false,
    dryRun: false,
    nutHost: '127.0.0.1',
    nutPort: 3493,
    nutUps: '',
    nutTimeoutMs: 3000,
    pollMs: 10000,
    servers: [],
    channelRows: [],
    notifyEveryoneOnLowBattery: true,
    lowBatteryMention: '@everyone',
    stopServersOnLowBattery: true,
    stopDelayMs: 5000,
    imminentOnBatteryMs: 0,
  }
}

// --- labels -----------------------------------------------------------------------

function serverDraftLabel(id) {
  const key = String(id)
  const draft = serversDraft.value[key]
  if (draft && (draft.label?.trim() || draft.alias?.trim())) return draft.label?.trim() || draft.alias?.trim()
  const panel = panelServers.value.find((s) => s.id === key)
  return panel?.name || `#${key}`
}

function guildDisplay(guildId) {
  return guildLabel(discord.value, guildId)
}

function guildTitle(guildId) {
  const meta = discord.value?.guilds?.[String(guildId)]
  return meta?.name ? meta.name : `Guild ${guildId}`
}

// --- computed -----------------------------------------------------------------------

const serverEntries = computed(() =>
  Object.entries(serversDraft.value).map(([id, draft]) => ({
    id,
    draft,
    panel: panelServers.value.find((s) => s.id === String(id)) ?? null,
  })),
)

function serverTitle(entry) {
  const parts = [`#${entry.id}`]
  if (entry.panel?.name) parts.push(entry.panel.name)
  if (entry.panel?.game) parts.push(entry.panel.game)
  return parts.join(' · ')
}

const serverOptions = computed(() =>
  Object.keys(serversDraft.value).map((id) => ({
    value: id,
    label: `${serverDraftLabel(id)} (#${id})`,
  })),
)

const panelServerChoices = computed(() =>
  panelServers.value
    .filter((s) => !(s.id in serversDraft.value))
    .map((s) => ({ value: s.id, label: `${s.name} (#${s.id}${s.game ? ' · ' + s.game : ''})` })),
)

const guildEntries = computed(() =>
  Object.entries(guildsDraft.value.guilds)
    .map(([id, draft]) => ({ id, draft }))
    .sort((a, b) => guildDisplay(a.id).localeCompare(guildDisplay(b.id))),
)

const knownGuildIds = computed(() => {
  const ids = new Set([
    ...Object.keys(guildsDraft.value.guilds),
    ...Object.keys(discord.value.guilds ?? {}),
    ...Object.keys(sections.value.commands?.guilds ?? {}),
  ])
  return [...ids].filter(Boolean)
})

const unconfiguredGuildChoices = computed(() =>
  Object.keys(discord.value.guilds ?? {})
    .filter((id) => !(id in guildsDraft.value.guilds))
    .map((id) => ({ value: id, label: guildDisplay(id) })),
)

const channelOptions = computed(() => allChannelOptions(discord.value))

function commandNamesFor(guildId) {
  const custom = Object.keys(sections.value.commands?.guilds?.[guildId] ?? {})
  return [...new Set([...BUILTIN_COMMANDS, ...custom])]
}

const commandGuildOptions = computed(() =>
  knownGuildIds.value.map((id) => ({ value: id, label: guildDisplay(id) })),
)

const powerServerChoices = computed(() => {
  const ids = new Set([...Object.keys(serversDraft.value), ...powerDraft.value.servers])
  return [...ids].filter(Boolean).map((id) => ({ value: String(id), label: `${serverDraftLabel(id)} (#${id})` }))
})

function powerGuildChoices(current) {
  const ids = new Set([...knownGuildIds.value, ...powerDraft.value.channelRows.map((r) => r.guildId)])
  const options = [...ids]
    .filter(Boolean)
    .map((id) => ({ value: String(id), label: guildDisplay(id) }))
  if (current && !options.some((o) => o.value === current)) {
    options.push({ value: String(current), label: `Guild ${current}` })
  }
  return options
}

function channelChoicesFor(guildId, current) {
  const meta = discord.value?.guilds?.[String(guildId)]
  const options = (meta?.channels ?? []).map((c) => ({ value: String(c.id), label: `#${c.name}` }))
  if (current && options.length && !options.some((o) => o.value === String(current))) {
    options.unshift({ value: String(current), label: `#${current}` })
  }
  return options
}

const overrideRows = computed(() => {
  const rows = []
  const data = overrides.value ?? {}
  for (const [key, value] of Object.entries(data.feeds ?? {})) {
    const [guildId, serverId] = key.split(':')
    const on = value === true || (value && typeof value === 'object' && value.on !== false)
    const channelId = value && typeof value === 'object' ? value.channelId : null
    let text = on ? t('on') : t('off')
    if (channelId) text += ` · #${channelName(discord.value, guildId, channelId) || channelId}`
    rows.push({
      kind: 'feeds',
      kindLabel: t('kind_feeds'),
      key,
      target: `${guildDisplay(guildId)} · ${serverDraftLabel(serverId)}`,
      value: text,
    })
  }
  for (const [serverId, value] of Object.entries(data.autostop ?? {})) {
    const hours = value?.hours ?? 0
    const warn = value?.warnMinutes ?? 15
    rows.push({
      kind: 'autostop',
      kindLabel: t('kind_autostop'),
      key: serverId,
      target: serverDraftLabel(serverId),
      value: `${fmt('hours_short', { hours })} · ${fmt('warn_short', { minutes: warn })}`,
    })
  }
  for (const [guildId, tag] of Object.entries(data.locales ?? {})) {
    rows.push({
      kind: 'locales',
      kindLabel: t('kind_locales'),
      key: guildId,
      target: guildDisplay(guildId),
      value: String(tag),
    })
  }
  return rows
})

// --- load / save --------------------------------------------------------------------

function resetDrafts() {
  const nextServers = {}
  for (const [id, raw] of Object.entries(sections.value.servers ?? {})) {
    nextServers[id] = {
      alias: String(raw?.alias ?? ''),
      label: String(raw?.label ?? ''),
      emoji: String(raw?.emoji ?? ''),
      logPath: String(raw?.logPath ?? ''),
      hours: raw?.autoStop?.hours ?? 0,
      warnMinutes: raw?.autoStop?.warnMinutes ?? 15,
      announce: raw?.announce === true,
      pluginNotices: raw?.pluginNotices === true,
    }
  }
  serversDraft.value = nextServers

  const root = sections.value.guilds ?? {}
  const guilds = {}
  for (const [id, raw] of Object.entries(root.guilds ?? {})) {
    guilds[id] = guildDraftOf(raw)
  }
  guildsDraft.value = { defaults: guildDraftOf(root.defaults ?? {}), guilds }

  const p = sections.value.power ?? {}
  powerDraft.value = {
    ...emptyPowerDraft(),
    enabled: p.enabled === true,
    dryRun: p.dryRun === true,
    nutHost: String(p.nut?.host ?? '127.0.0.1'),
    nutPort: p.nut?.port ?? 3493,
    nutUps: String(p.nut?.ups ?? ''),
    nutTimeoutMs: p.nut?.timeoutMs ?? 3000,
    pollMs: p.pollMs ?? 10000,
    servers: Array.isArray(p.servers) ? p.servers.map(String) : [],
    channelRows: powerChannelsRows(p.channels),
    notifyEveryoneOnLowBattery: p.notifyEveryoneOnLowBattery !== false,
    lowBatteryMention: String(p.lowBatteryMention ?? '@everyone'),
    stopServersOnLowBattery: p.stopServersOnLowBattery !== false,
    stopDelayMs: p.stopDelayMs ?? 5000,
    imminentOnBatteryMs: p.imminentOnBatteryMs ?? 0,
  }
}

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const data = await getConfig()
    revision.value = data.revision ?? 0
    seeded.value = Boolean(data.seeded)
    sections.value = {
      servers: data.sections?.servers ?? {},
      guilds: data.sections?.guilds ?? { defaults: {}, guilds: {} },
      commands: data.sections?.commands ?? { guilds: {} },
      power: data.sections?.power ?? {},
      event: data.sections?.event ?? {},
    }
    overrides.value = data.overrides ?? { feeds: {}, autostop: {}, locales: {} }
    discord.value = data.discord ?? { guilds: {} }
    resetDrafts()
  } catch (err) {
    console.error('discordconfig: cannot load the configuration', err)
    loadError.value = true
  } finally {
    loading.value = false
  }
}

function selectTab(item) {
  tab.value = item
  message.value = ''
  if (item === 'bridge') loadBridge()
}

function flash(kind, text) {
  messageKind.value = kind
  message.value = text
}

async function loadBridge() {
  try {
    const data = await getBridge()
    bridge.token = data.token ?? ''
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  }
}

async function saveSection(section, value) {
  message.value = ''
  try {
    await putSection(section, value)
    flash('ok', t('saved'))
    await load()
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  }
}

// --- servers --------------------------------------------------------------------------

function slugify(text, id) {
  const base = String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  const used = new Set(Object.values(serversDraft.value).map((s) => s.alias).filter(Boolean))
  const candidate = base || `server-${id}`
  if (!used.has(candidate)) return candidate
  return `${candidate}-${id}`.slice(0, 32)
}

function addServer() {
  const id = String(addServerId.value || '').trim()
  if (!/^\d+$/.test(id)) {
    flash('error', `${t('server_id')}: "${id}"`)
    return
  }
  if (id in serversDraft.value) {
    flash('error', `${t('server_id')}: #${id}`)
    return
  }
  const panel = panelServers.value.find((s) => s.id === id)
  serversDraft.value[id] = {
    alias: slugify(panel?.name ?? `server-${id}`, id),
    label: panel?.name ?? `#${id}`,
    emoji: '',
    logPath: '',
    hours: 0,
    warnMinutes: 15,
    announce: false,
    pluginNotices: false,
  }
  addServerId.value = ''
  message.value = ''
}

function removeServer(id) {
  delete serversDraft.value[id]
}

function buildServersSection() {
  const out = {}
  for (const [id, draft] of Object.entries(serversDraft.value)) {
    const entry = { ...(sections.value.servers?.[id] ?? {}) }
    for (const key of ['alias', 'label', 'emoji', 'logPath']) {
      const value = String(draft[key] ?? '').trim()
      if (value) entry[key] = value
      else delete entry[key]
    }
    if (draft.announce) entry.announce = true
    else delete entry.announce
    if (draft.pluginNotices) entry.pluginNotices = true
    else delete entry.pluginNotices
    const hours = Number(draft.hours)
    const warn = Number(draft.warnMinutes)
    if (Number.isFinite(hours) && hours > 0) {
      entry.autoStop = {
        ...(entry.autoStop ?? {}),
        hours,
        warnMinutes: Number.isFinite(warn) ? warn : 15,
      }
    } else {
      delete entry.autoStop
    }
    out[id] = entry
  }
  return out
}

function saveServers() {
  return saveSection('servers', buildServersSection())
}

// --- guilds ---------------------------------------------------------------------------

function addGuild() {
  const id = String(newGuildId.value || '').trim()
  if (!/^\d+$/.test(id)) {
    flash('error', `${t('guild_id')}: "${id}"`)
    return
  }
  if (id in guildsDraft.value.guilds) return
  guildsDraft.value.guilds[id] = newGuildDraft()
  newGuildId.value = ''
  message.value = ''
}

function removeGuild(id) {
  delete guildsDraft.value.guilds[id]
}

function saveGuilds() {
  const value = buildGuildsSection(
    { defaults: guildsDraft.value.defaults, guilds: guildsDraft.value.guilds },
    sections.value.guilds ?? {},
  )
  return saveSection('guilds', value)
}

// --- power ----------------------------------------------------------------------------

function togglePowerServer(value, on) {
  const list = powerDraft.value.servers
  const index = list.indexOf(value)
  if (on && index === -1) list.push(value)
  if (!on && index !== -1) list.splice(index, 1)
}

function addChannelRow() {
  powerDraft.value.channelRows.push({ guildId: '', channelId: '' })
}

function buildPowerSection() {
  const draft = powerDraft.value
  const num = (value, fallback) => {
    const n = Number(value)
    return Number.isFinite(n) ? n : fallback
  }
  return {
    enabled: Boolean(draft.enabled),
    ...(draft.dryRun ? { dryRun: true } : {}),
    nut: {
      host: String(draft.nutHost ?? '').trim() || '127.0.0.1',
      port: num(draft.nutPort, 3493),
      ups: String(draft.nutUps ?? '').trim(),
      timeoutMs: num(draft.nutTimeoutMs, 3000),
    },
    pollMs: num(draft.pollMs, 10000),
    servers: [...draft.servers].map(String),
    channels: powerChannelsMap(draft.channelRows),
    notifyEveryoneOnLowBattery: Boolean(draft.notifyEveryoneOnLowBattery),
    lowBatteryMention: String(draft.lowBatteryMention ?? '').trim() || '@everyone',
    stopServersOnLowBattery: Boolean(draft.stopServersOnLowBattery),
    stopDelayMs: num(draft.stopDelayMs, 5000),
    imminentOnBatteryMs: num(draft.imminentOnBatteryMs, 0),
  }
}

function savePower() {
  return saveSection('power', buildPowerSection())
}

// --- overrides / bridge ----------------------------------------------------------------

async function clearOverride(row) {
  message.value = ''
  try {
    await putOverride(row.kind, row.key, null)
    flash('ok', t('saved'))
    await load()
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  }
}

function fallbackCopy(text) {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-1000px'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(area)
  return ok
}

async function copyToken() {
  const token = bridge.token
  if (!token) {
    flash('error', t('copy_error'))
    return
  }
  let ok = false
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(token)
      ok = true
    } catch {
      ok = false
    }
  }
  if (!ok) ok = fallbackCopy(token)
  if (ok) {
    flash('ok', t('copied'))
    return
  }
  const input = bridgeCard.value?.$el?.querySelector?.('input')
  input?.focus()
  input?.select()
  flash('error', t('copy_error'))
}

async function rotate() {
  try {
    const data = await rotateBridge()
    bridge.token = data.token ?? ''
    flash('ok', t('saved'))
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  }
}

onMounted(async () => {
  const [servers] = await Promise.all([getPanelServers(), load()])
  panelServers.value = servers
})
</script>
