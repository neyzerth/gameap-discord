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
        <span class="dbc-badge" :data-ok="seeded ? '1' : '0'">{{ seeded ? t('seeded_yes') : t('seeded_no') }}</span>
        <span class="dbc-muted">{{ t('revision') }}: {{ revision }}</span>
      </div>
      <p v-if="!seeded" class="dbc-hint">{{ t('not_seeded_hint') }}</p>

      <nav class="dbc-tabs">
        <button
          v-for="item in tabs"
          :key="item"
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
        <div v-for="entry in serverEntries" :key="entry.id" class="dbc-card">
          <div class="dbc-cardhead">
            <strong>#{{ entry.id }}</strong>
            <button class="dbc-btn dbc-danger" @click="removeServer(entry.id)">{{ t('remove') }}</button>
          </div>
          <div class="dbc-row">
            <label class="dbc-field">
              <span>{{ t('alias') }}</span>
              <input v-model.trim="servers[entry.id].alias" class="dbc-input" :aria-label="t('alias')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('label') }}</span>
              <input v-model="servers[entry.id].label" class="dbc-input" :aria-label="t('label')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('emoji') }}</span>
              <input v-model="servers[entry.id].emoji" class="dbc-input" :aria-label="t('emoji')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('log_path') }}</span>
              <input v-model.trim="servers[entry.id].logPath" class="dbc-input" placeholder="/gameap/<dir>/logs/latest.log" :aria-label="t('log_path')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('autostop_hours') }}</span>
              <input v-model.number="autoStopDraft[entry.id].hours" type="number" min="0" max="168" class="dbc-input" :aria-label="t('autostop_hours')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('autostop_warn') }}</span>
              <input v-model.number="autoStopDraft[entry.id].warnMinutes" type="number" min="0" max="120" class="dbc-input" :aria-label="t('autostop_warn')" />
            </label>
            <label class="dbc-check">
              <input v-model="servers[entry.id].announce" type="checkbox" />
              <span>{{ t('announce') }}</span>
            </label>
            <label class="dbc-check">
              <input v-model="servers[entry.id].pluginNotices" type="checkbox" />
              <span>{{ t('plugin_notices') }}</span>
            </label>
          </div>
        </div>
        <p v-if="!serverEntries.length" class="dbc-hint">{{ t('no_servers') }}</p>

        <div class="dbc-actions">
          <input v-model.trim="addServerId" class="dbc-input dbc-narrow" inputmode="numeric" :placeholder="t('server_id_note')" :aria-label="t('server_id_note')" />
          <button class="dbc-btn" :disabled="!addServerId" @click="addServer">{{ t('add_server') }}</button>
          <button class="dbc-btn dbc-primary" @click="saveServers">{{ t('save') }}</button>
        </div>
      </section>

      <!-- Guilds -->
      <section v-if="tab === 'guilds'" class="dbc-section">
        <p class="dbc-hint">{{ t('guilds_hint') }}</p>
        <div class="dbc-card">
          <div class="dbc-cardhead"><strong>{{ t('defaults') }}</strong></div>
          <div class="dbc-row">
            <label class="dbc-field">
              <span>{{ t('feed_channel') }}</span>
              <input v-model.trim="guildDefaults.feedChannelId" class="dbc-input" :aria-label="t('feed_channel')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('locale') }}</span>
              <select v-model="guildDefaults.locale" class="dbc-input" :aria-label="t('locale')">
                <option value="">{{ t('inherit') }}</option>
                <option value="en">en</option>
                <option value="es-MX">es-MX</option>
              </select>
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('admin_bypass') }}</span>
              <select v-model="guildDefaults.adminBypass" class="dbc-input" :aria-label="t('admin_bypass')">
                <option value="">{{ t('inherit') }}</option>
                <option value="true">{{ t('true') }}</option>
                <option value="false">{{ t('false') }}</option>
              </select>
            </label>
            <label class="dbc-field">
              <span>{{ t('allowlist') }}</span>
              <input v-model.trim="guildDefaults.serversText" class="dbc-input" :placeholder="t('allowlist_ph')" :aria-label="t('allowlist')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('operator_roles') }}</span>
              <input v-model.trim="guildDefaults.operatorRolesText" class="dbc-input" :placeholder="t('operator_roles_ph')" :aria-label="t('operator_roles')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('command_roles') }}</span>
              <textarea v-model="guildDefaults.commandRolesText" class="dbc-input dbc-textarea-sm" spellcheck="false" :aria-label="t('command_roles')" />
            </label>
          </div>
        </div>

        <div v-for="g in guildDrafts" :key="g.id" class="dbc-card">
          <div class="dbc-cardhead">
            <strong>{{ t('guild_id') }} {{ g.id }}</strong>
            <button class="dbc-btn dbc-danger" @click="removeGuild(g.id)">{{ t('remove') }}</button>
          </div>
          <div class="dbc-row">
            <label class="dbc-field">
              <span>{{ t('feed_channel') }}</span>
              <input v-model.trim="g.feedChannelId" class="dbc-input" :aria-label="t('feed_channel')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('locale') }}</span>
              <select v-model="g.locale" class="dbc-input" :aria-label="t('locale')">
                <option value="">{{ t('inherit') }}</option>
                <option value="en">en</option>
                <option value="es-MX">es-MX</option>
              </select>
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('admin_bypass') }}</span>
              <select v-model="g.adminBypass" class="dbc-input" :aria-label="t('admin_bypass')">
                <option value="">{{ t('inherit') }}</option>
                <option value="true">{{ t('true') }}</option>
                <option value="false">{{ t('false') }}</option>
              </select>
            </label>
            <label class="dbc-field">
              <span>{{ t('allowlist') }}</span>
              <input v-model.trim="g.serversText" class="dbc-input" :placeholder="t('allowlist_ph')" :aria-label="t('allowlist')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('operator_roles') }}</span>
              <input v-model.trim="g.operatorRolesText" class="dbc-input" :placeholder="t('operator_roles_ph')" :aria-label="t('operator_roles')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('command_roles') }}</span>
              <textarea v-model="g.commandRolesText" class="dbc-input dbc-textarea-sm" spellcheck="false" :aria-label="t('command_roles')" />
            </label>
          </div>
        </div>
        <p v-if="!guildDrafts.length" class="dbc-hint">{{ t('no_guilds') }}</p>

        <div class="dbc-actions">
          <input v-model.trim="newGuildId" class="dbc-input dbc-narrow" inputmode="numeric" placeholder="123456789012345678" :aria-label="t('guild_id')" />
          <button class="dbc-btn" :disabled="!newGuildId" @click="addGuild">{{ t('add_guild') }}</button>
          <button class="dbc-btn dbc-primary" @click="saveGuilds">{{ t('save') }}</button>
        </div>
      </section>

      <!-- Power -->
      <section v-if="tab === 'power'" class="dbc-section">
        <p class="dbc-hint">{{ t('power_hint') }}</p>
        <div class="dbc-card">
          <div class="dbc-row">
            <label class="dbc-check">
              <input v-model="powerDraft.enabled" type="checkbox" />
              <span>{{ t('enabled') }}</span>
            </label>
            <label class="dbc-check">
              <input v-model="powerDraft.dryRun" type="checkbox" />
              <span>{{ t('dry_run') }}</span>
            </label>
            <label class="dbc-field">
              <span>{{ t('ups_host') }}</span>
              <input v-model.trim="powerDraft.nutHost" class="dbc-input" :aria-label="t('ups_host')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('ups_port') }}</span>
              <input v-model.number="powerDraft.nutPort" type="number" min="1" max="65535" class="dbc-input" :aria-label="t('ups_port')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('ups_name') }}</span>
              <input v-model.trim="powerDraft.nutUps" class="dbc-input" :aria-label="t('ups_name')" />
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
            <label class="dbc-check">
              <input v-model="powerDraft.notifyEveryoneOnLowBattery" type="checkbox" />
              <span>{{ t('notify_everyone') }}</span>
            </label>
            <label class="dbc-check">
              <input v-model="powerDraft.stopServersOnLowBattery" type="checkbox" />
              <span>{{ t('stop_on_low') }}</span>
            </label>
            <label class="dbc-field">
              <span>{{ t('low_battery_mention') }}</span>
              <input v-model.trim="powerDraft.lowBatteryMention" class="dbc-input" :aria-label="t('low_battery_mention')" />
            </label>
          </div>

          <p class="dbc-hint" style="margin-top: 12px">{{ t('power_servers') }}</p>
          <div class="dbc-actions">
            <label v-for="id in knownServerIds" :key="id" class="dbc-check">
              <input v-model="powerDraft.servers" type="checkbox" :value="id" />
              <span>#{{ id }}</span>
            </label>
          </div>

          <label class="dbc-field" style="margin-top: 12px">
            <span>{{ t('channels') }}</span>
            <textarea v-model="powerDraft.channelsText" class="dbc-input dbc-textarea-sm" spellcheck="false" :aria-label="t('channels')" />
          </label>

          <div class="dbc-actions" style="margin-top: 12px">
            <button class="dbc-btn dbc-primary" @click="savePower">{{ t('save') }}</button>
          </div>
        </div>
      </section>

      <!-- Events -->
      <section v-if="tab === 'events'" class="dbc-section">
        <p class="dbc-hint">{{ t('events_hint') }}</p>
        <div class="dbc-card">
          <label class="dbc-field">
            <span>config/event.json</span>
            <textarea v-model="jsonText.event" class="dbc-input dbc-textarea" spellcheck="false" aria-label="event.json" />
          </label>
          <div class="dbc-actions" style="margin-top: 12px">
            <button class="dbc-btn dbc-primary" @click="saveJsonSection('event')">{{ t('save') }}</button>
          </div>
        </div>
      </section>

      <!-- Commands -->
      <section v-if="tab === 'commands'" class="dbc-section">
        <p class="dbc-hint">{{ t('commands_hint') }}</p>
        <div class="dbc-card">
          <label class="dbc-field">
            <span>config/commands.json</span>
            <textarea v-model="jsonText.commands" class="dbc-input dbc-textarea" spellcheck="false" aria-label="commands.json" />
          </label>
          <div class="dbc-actions" style="margin-top: 12px">
            <button class="dbc-btn dbc-primary" @click="saveJsonSection('commands')">{{ t('save') }}</button>
          </div>
        </div>
      </section>

      <!-- Overrides -->
      <section v-if="tab === 'overrides'" class="dbc-section">
        <p class="dbc-hint">{{ t('overrides_hint') }}</p>
        <div v-if="overrideRows.length" class="dbc-tablescroll">
          <table class="dbc-table">
            <thead>
              <tr>
                <th>{{ t('kind') }}</th>
                <th>{{ t('key') }}</th>
                <th>{{ t('value') }}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="row in overrideRows" :key="row.kind + row.key">
                <td :data-label="t('kind')">{{ row.kind }}</td>
                <td class="dbc-code" :data-label="t('key')">{{ row.key }}</td>
                <td class="dbc-code" :data-label="t('value')">{{ row.value }}</td>
                <td class="dbc-actions" data-label="">
                  <button class="dbc-btn dbc-danger" @click="clearOverride(row)">{{ t('clear') }}</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="dbc-hint">{{ t('no_overrides') }}</p>
      </section>

      <!-- Bridge -->
      <section v-if="tab === 'bridge'" class="dbc-section">
        <div class="dbc-card">
          <div class="dbc-row">
            <label class="dbc-field">
              <span>{{ t('bridge_token') }}</span>
              <input :value="bridge.token" class="dbc-input dbc-code" readonly :aria-label="t('bridge_token')" />
            </label>
            <div class="dbc-actions">
              <button class="dbc-btn" @click="copyToken">{{ t('copy') }}</button>
              <button class="dbc-btn dbc-danger" @click="rotate">{{ t('rotate') }}</button>
            </div>
          </div>
          <p class="dbc-hint" style="margin-top: 10px">{{ t('bridge_hint') }}</p>
          <p class="dbc-hint" style="margin-top: 6px">{{ t('bridge_howto') }}</p>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import {
  getBridge, getConfig, putOverride, putSection, rotateBridge,
} from './api.js'
import { parseJsonObject, t } from './i18n.js'

const tabs = ['servers', 'guilds', 'power', 'events', 'commands', 'overrides', 'bridge']
const tab = ref('servers')
const loading = ref(true)
const loadError = ref(false)
const message = ref('')
const messageKind = ref('hint')

const revision = ref(0)
const seeded = ref(false)
const servers = ref({})
const rawGuilds = ref({})

const autoStopDraft = reactive({})
const guildDefaults = reactive(emptyGuildDraft())
const guildDrafts = ref([])
const newGuildId = ref('')
const addServerId = ref('')

const powerDraft = reactive(emptyPowerDraft())
const jsonText = reactive({ event: '{}', commands: '{}' })
const overrides = ref({ feeds: {}, autostop: {}, locales: {} })
const bridge = reactive({ token: '' })

function emptyGuildDraft() {
  return {
    feedChannelId: '',
    locale: '',
    adminBypass: '',
    serversText: '',
    operatorRolesText: '',
    commandRolesText: '{}',
  }
}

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
    channelsText: '{}',
    notifyEveryoneOnLowBattery: true,
    lowBatteryMention: '@everyone',
    stopServersOnLowBattery: true,
    stopDelayMs: 5000,
    imminentOnBatteryMs: 0,
  }
}

const serverEntries = computed(() => Object.keys(servers.value).map((id) => ({ id })))

const knownServerIds = computed(() => {
  const ids = new Set(Object.keys(servers.value))
  for (const id of powerDraft.servers ?? []) ids.add(String(id))
  return [...ids].sort((a, b) => Number(a) - Number(b))
})

const overrideRows = computed(() => {
  const rows = []
  for (const kind of ['feeds', 'autostop', 'locales']) {
    for (const [key, value] of Object.entries(overrides.value?.[kind] ?? {})) {
      rows.push({ kind, key, value: JSON.stringify(value) })
    }
  }
  return rows
})

function flash(kind, text) {
  messageKind.value = kind
  message.value = text
}

function toGuildDraft(raw) {
  const entry = raw ?? {}
  return {
    feedChannelId: entry.feedChannelId ?? '',
    locale: entry.locale ?? '',
    adminBypass: entry.adminBypass === true ? 'true' : entry.adminBypass === false ? 'false' : '',
    serversText: Array.isArray(entry.servers) ? entry.servers.join(', ') : '',
    operatorRolesText: Array.isArray(entry.operatorRoleIds) ? entry.operatorRoleIds.join(', ') : '',
    commandRolesText: JSON.stringify(entry.commandRoles ?? {}, null, 2),
  }
}

function resetDrafts() {
  for (const key of Object.keys(autoStopDraft)) delete autoStopDraft[key]
  for (const [id, raw] of Object.entries(servers.value)) {
    autoStopDraft[id] = {
      hours: raw?.autoStop?.hours ?? 0,
      warnMinutes: raw?.autoStop?.warnMinutes ?? 15,
    }
  }

  Object.assign(guildDefaults, emptyGuildDraft())
  const root = rawGuilds.value ?? {}
  Object.assign(guildDefaults, toGuildDraft(root.defaults ?? {}))
  guildDrafts.value = Object.entries(root.guilds ?? {}).map(([id, raw]) => ({ id, ...toGuildDraft(raw) }))

  Object.assign(powerDraft, emptyPowerDraft())
  const p = powerDraftSource.value
  if (p && typeof p === 'object') {
    powerDraft.enabled = p.enabled === true
    powerDraft.dryRun = p.dryRun === true
    powerDraft.nutHost = p.nut?.host ?? '127.0.0.1'
    powerDraft.nutPort = p.nut?.port ?? 3493
    powerDraft.nutUps = p.nut?.ups ?? ''
    powerDraft.nutTimeoutMs = p.nut?.timeoutMs ?? 3000
    powerDraft.pollMs = p.pollMs ?? 10000
    powerDraft.servers = Array.isArray(p.servers) ? p.servers.map(String) : []
    powerDraft.channelsText = JSON.stringify(p.channels ?? {}, null, 2)
    powerDraft.notifyEveryoneOnLowBattery = p.notifyEveryoneOnLowBattery !== false
    powerDraft.lowBatteryMention = p.lowBatteryMention ?? '@everyone'
    powerDraft.stopServersOnLowBattery = p.stopServersOnLowBattery !== false
    powerDraft.stopDelayMs = p.stopDelayMs ?? 5000
    powerDraft.imminentOnBatteryMs = p.imminentOnBatteryMs ?? 0
  }

  jsonText.event = JSON.stringify(eventSource.value ?? {}, null, 2)
  jsonText.commands = JSON.stringify(commandsSource.value ?? {}, null, 2)
}

const powerDraftSource = computed(() => sectionsCache.power)
const eventSource = computed(() => sectionsCache.event)
const commandsSource = computed(() => sectionsCache.commands)
const sectionsCache = reactive({ power: null, event: null, commands: null })

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const data = await getConfig()
    revision.value = data.revision ?? 0
    seeded.value = Boolean(data.seeded)
    servers.value = data.sections?.servers ?? {}
    rawGuilds.value = data.sections?.guilds ?? {}
    sectionsCache.commands = data.sections?.commands ?? {}
    sectionsCache.power = data.sections?.power ?? {}
    sectionsCache.event = data.sections?.event ?? {}
    overrides.value = data.overrides ?? { feeds: {}, autostop: {}, locales: {} }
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

async function loadBridge() {
  try {
    const data = await getBridge()
    bridge.token = data.token ?? ''
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  }
}

// navigator.clipboard only exists in a secure context (HTTPS or localhost); the
// panel is often opened over HTTP (ZeroTier / LAN IP), so fall back to the
// classic selected-textarea copy.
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
  // Last resort: leave the token selected so Ctrl+C works.
  const input = document.querySelector('.dbc-section input[readonly]')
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

function slugify(text, id) {
  const base = String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  const used = new Set(Object.values(servers.value).map((s) => s.alias).filter(Boolean))
  const candidate = base || `server-${id}`
  if (!used.has(candidate)) return candidate
  return `${candidate}-${id}`.slice(0, 32)
}

function addServer() {
  const id = String(addServerId.value || '').trim()
  if (!/^\d+$/.test(id)) {
    flash('error', `${t('server_id_note')}: "${id}" is not a numeric id`)
    return
  }
  if (id in servers.value) {
    flash('error', `${t('server_id_note')}: #${id} is already configured`)
    return
  }
  servers.value[id] = { alias: slugify(`server-${id}`, id), label: `#${id}`, emoji: '' }
  autoStopDraft[id] = { hours: 0, warnMinutes: 15 }
  addServerId.value = ''
}

function removeServer(id) {
  delete servers.value[id]
  delete autoStopDraft[id]
}

function buildServersSection() {
  const out = {}
  for (const [id, raw] of Object.entries(servers.value)) {
    const entry = { ...raw }
    for (const key of ['alias', 'label', 'emoji', 'logPath']) {
      const value = raw?.[key]
      if (typeof value === 'string' && value.trim() !== '') entry[key] = value.trim()
      else delete entry[key]
    }
    for (const key of ['announce', 'pluginNotices']) {
      if (raw?.[key] === true) entry[key] = true
      else delete entry[key]
    }
    const hours = Number(autoStopDraft[id]?.hours ?? 0)
    const warnMinutes = Number(autoStopDraft[id]?.warnMinutes ?? 15)
    if (Number.isFinite(hours) && hours > 0) {
      entry.autoStop = {
        ...(entry.autoStop ?? {}),
        hours,
        warnMinutes: Number.isFinite(warnMinutes) ? warnMinutes : 15,
      }
    } else {
      delete entry.autoStop
    }
    out[id] = entry
  }
  return out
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

function saveServers() {
  return saveSection('servers', buildServersSection())
}

function parseIds(text, label) {
  const ids = String(text ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  for (const id of ids) {
    if (!/^\d+$/.test(id)) throw new Error(`${label}: "${id}" is not a numeric id`)
  }
  return ids
}

function applyGuildDraft(draft, original = {}) {
  const entry = { ...original }
  const feedChannel = String(draft.feedChannelId ?? '').trim()
  if (feedChannel && !/^\d+$/.test(feedChannel)) {
    throw new Error(`${t('feed_channel')}: "${feedChannel}" is not a numeric id`)
  }
  entry.feedChannelId = feedChannel || null

  if (draft.locale) entry.locale = draft.locale
  else delete entry.locale

  if (draft.adminBypass === 'true') entry.adminBypass = true
  else if (draft.adminBypass === 'false') entry.adminBypass = false
  else delete entry.adminBypass

  const serverIds = parseIds(draft.serversText, t('allowlist'))
  entry.servers = serverIds.length ? serverIds : null
  entry.operatorRoleIds = parseIds(draft.operatorRolesText, t('operator_roles'))
  entry.commandRoles = parseJsonObject(draft.commandRolesText, t('command_roles'))
  return entry
}

function buildGuildsSection() {
  const root = rawGuilds.value ?? {}
  const rawEntries = root.guilds ?? {}
  const out = {
    defaults: applyGuildDraft(guildDefaults, root.defaults ?? {}),
    guilds: {},
  }
  for (const draft of guildDrafts.value) {
    out.guilds[draft.id] = applyGuildDraft(draft, rawEntries[draft.id] ?? {})
  }
  return out
}

function saveGuilds() {
  let value
  try {
    value = buildGuildsSection()
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
    return
  }
  return saveSection('guilds', value)
}

function addGuild() {
  const id = String(newGuildId.value || '').trim()
  if (!/^\d+$/.test(id) || guildDrafts.value.some((g) => g.id === id)) {
    flash('error', `${t('guild_id')}: "${id}" is not a numeric id or already exists`)
    return
  }
  guildDrafts.value.push({ id, ...emptyGuildDraft() })
  newGuildId.value = ''
}

function removeGuild(id) {
  guildDrafts.value = guildDrafts.value.filter((g) => g.id !== id)
}

function buildPowerSection() {
  const channels = parseJsonObject(powerDraft.channelsText, t('channels'))
  return {
    enabled: Boolean(powerDraft.enabled),
    ...(powerDraft.dryRun ? { dryRun: true } : {}),
    nut: {
      host: String(powerDraft.nutHost ?? '').trim() || '127.0.0.1',
      port: Number(powerDraft.nutPort) || 3493,
      ups: String(powerDraft.nutUps ?? '').trim(),
      timeoutMs: Number(powerDraft.nutTimeoutMs) || 3000,
    },
    pollMs: Number(powerDraft.pollMs) || 10000,
    servers: (powerDraft.servers ?? []).map(String),
    channels,
    notifyEveryoneOnLowBattery: Boolean(powerDraft.notifyEveryoneOnLowBattery),
    lowBatteryMention: String(powerDraft.lowBatteryMention ?? '').trim() || '@everyone',
    stopServersOnLowBattery: Boolean(powerDraft.stopServersOnLowBattery),
    stopDelayMs: Number(powerDraft.stopDelayMs) || 0,
    imminentOnBatteryMs: Number(powerDraft.imminentOnBatteryMs) || 0,
  }
}

function savePower() {
  let value
  try {
    value = buildPowerSection()
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
    return
  }
  return saveSection('power', value)
}

function saveJsonSection(section) {
  let value
  try {
    value = parseJsonObject(jsonText[section], section)
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
    return
  }
  return saveSection(section, value)
}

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

onMounted(load)
</script>
