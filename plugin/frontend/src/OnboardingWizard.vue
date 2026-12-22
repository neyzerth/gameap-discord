<template>
  <GCard :title="t('onboarding_title')">
    <div class="dbc-section">
      <nav class="dbc-stepper" :aria-label="t('onboarding_title')">
        <button
          v-for="(key, index) in steps"
          :key="key"
          type="button"
          :class="['dbc-step', { active: step === index }]"
          :aria-current="step === index ? 'step' : undefined"
          @click="step = index"
        >
          <span class="dbc-step-num">{{ index + 1 }}</span>
          <span>{{ t('onboarding_step_' + key) }}</span>
        </button>
      </nav>

      <p v-if="message" :class="messageKind === 'error' ? 'dbc-result-err' : 'dbc-result-ok'">{{ message }}</p>

      <!-- 1. Connect -->
      <section v-if="step === 0" class="dbc-section">
        <p class="dbc-hint">{{ t('onboarding_connect_hint') }}</p>

        <p v-if="!presence" class="dbc-hint">{{ t('onboarding_waiting_bot') }}</p>
        <div v-else class="dbc-statusline">
          <GStatusBadge color="green" :text="fmt('onboarding_bot_connected', { tag: presence.app?.tag || presence.app?.id || '—' })" />
          <span v-if="presence.version" class="dbc-muted">{{ presence.version }}</span>
        </div>

        <div class="dbc-code-wrap">
          <span class="dbc-label">{{ t('onboarding_env_snippet') }}</span>
          <pre class="dbc-code">{{ envSnippet }}</pre>
          <div class="dbc-actions">
            <GButton color="white" size="small" @click="copyText('env', envSnippet)">{{ t('onboarding_copy') }}</GButton>
            <span
              v-if="copyState.key === 'env'"
              :class="copyState.ok ? 'dbc-ok' : 'dbc-error'"
            >{{ copyState.text }}</span>
          </div>
        </div>

        <div class="dbc-code-wrap">
          <span class="dbc-label">{{ t('onboarding_compose_snippet') }}</span>
          <pre class="dbc-code">{{ composeSnippet }}</pre>
          <div class="dbc-actions">
            <GButton color="white" size="small" @click="copyText('compose', composeSnippet)">{{ t('onboarding_copy') }}</GButton>
            <span
              v-if="copyState.key === 'compose'"
              :class="copyState.ok ? 'dbc-ok' : 'dbc-error'"
            >{{ copyState.text }}</span>
          </div>
        </div>
      </section>

      <!-- 2. Invite -->
      <section v-if="step === 1" class="dbc-section">
        <p class="dbc-hint">{{ t('onboarding_invite_hint') }}</p>
        <div class="dbc-row">
          <label class="dbc-field">
            <span>{{ t('onboarding_app_id') }}</span>
            <GInput v-model:value="appId" size="small" :aria-label="t('onboarding_app_id')" />
          </label>
        </div>
        <p class="dbc-hint">{{ t('onboarding_app_id_hint') }}</p>
        <div class="dbc-actions">
          <GButton color="white" size="small" :disabled="!inviteUrl" @click="openInvite">
            {{ t('onboarding_open_invite') }}
          </GButton>
        </div>
        <p v-if="presence" class="dbc-hint">
          {{ fmt('onboarding_guild_count', { count: presenceGuilds.length }) }}
        </p>
      </section>

      <!-- 3. Guilds -->
      <section v-if="step === 2" class="dbc-section">
        <p class="dbc-hint">{{ t('onboarding_guilds_hint') }}</p>

        <p v-if="!guildRows.length" class="dbc-hint">{{ t('onboarding_no_guilds') }}</p>

        <div v-for="row in guildRows" :key="row.id" class="dbc-guildrow">
          <div class="dbc-guildhead">
            <label class="dbc-switch">
              <GSwitch :value="row.included" size="small" @update:value="(on) => toggleGuild(row, on)" />
              <span class="dbc-guildname">{{ row.name }}</span>
            </label>
            <span class="dbc-guildid">#{{ row.id }}</span>
          </div>
          <div v-if="row.included" class="dbc-row">
            <label class="dbc-field">
              <span>{{ t('onboarding_feed_channel') }}</span>
              <select v-model="row.feedChannelId" class="dbc-input" :aria-label="t('onboarding_feed_channel')">
                <option value="">{{ t('onboarding_feed_none') }}</option>
                <option v-for="c in feedOptionsFor(row)" :key="c.id" :value="c.id">#{{ c.name || c.id }}</option>
              </select>
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('onboarding_locale') }}</span>
              <select v-model="row.locale" class="dbc-input" :aria-label="t('onboarding_locale')">
                <option value="">{{ t('inherit') }}</option>
                <option value="en">en</option>
                <option value="es-MX">es-MX</option>
                <option v-if="extraLocaleOf(row)" :value="row.locale">{{ row.locale }}</option>
              </select>
            </label>
          </div>
        </div>

        <div v-if="!presence" class="dbc-actions">
          <GInput
            v-model:value="manualGuildId"
            size="small"
            placeholder="123456789012345678"
            :aria-label="t('onboarding_guild_id')"
          />
          <GButton color="white" size="small" :disabled="!manualGuildId" @click="addManualGuild">
            {{ t('onboarding_add_guild') }}
          </GButton>
        </div>

        <div class="dbc-actions">
          <GButton color="green" size="small" :disabled="savingGuilds" @click="saveGuilds">{{ t('save') }}</GButton>
        </div>
      </section>

      <!-- 4. Game servers -->
      <section v-if="step === 3" class="dbc-section">
        <p class="dbc-hint">{{ t('onboarding_servers_hint') }}</p>

        <p v-if="!serverRows.length" class="dbc-hint">{{ t('onboarding_no_servers') }}</p>

        <div v-for="row in serverRows" :key="row.id" class="dbc-guildrow">
          <label class="dbc-switch">
            <GSwitch :value="row.included" size="small" @update:value="(on) => toggleServer(row, on)" />
            <span class="dbc-guildname">{{ row.panel.name }} (#{{ row.id }}{{ row.panel.game ? ' · ' + row.panel.game : '' }})</span>
          </label>
          <span v-if="row.included && row.draft" class="dbc-guildid">{{ t('alias') }}: {{ row.draft.alias }}</span>
        </div>

        <div class="dbc-actions">
          <GButton color="green" size="small" :disabled="savingServers" @click="saveServers">{{ t('save') }}</GButton>
        </div>
      </section>

      <!-- 5. Test -->
      <section v-if="step === 4" class="dbc-section">
        <p class="dbc-hint">{{ t('onboarding_test_hint') }}</p>

        <label class="dbc-field">
          <span>{{ t('message_channel') }}</span>
          <select
            v-if="testGuilds.length"
            v-model="testChannel"
            class="dbc-input dbc-select-wide"
            :aria-label="t('message_channel')"
          >
            <option value="">{{ t('channel_choose') }}</option>
            <optgroup v-for="g in testGuilds" :key="g.id" :label="g.name">
              <option v-for="c in g.channels" :key="c.id" :value="c.id">#{{ c.name || c.id }}</option>
            </optgroup>
          </select>
          <GInput
            v-else
            v-model:value="testChannel"
            size="small"
            placeholder="123456789012345678"
            :aria-label="t('message_channel')"
          />
        </label>

        <div class="dbc-actions">
          <GButton color="white" size="small" :disabled="testState === 'sending' || !testChannel" @click="sendTest">
            {{ testState === 'sending' ? t('onboarding_sending') : t('onboarding_send_test') }}
          </GButton>
          <GButton color="white" size="small" :disabled="applyState === 'applying'" @click="applyNow">
            {{ applyState === 'applying' ? t('onboarding_applying') : t('onboarding_apply_now') }}
          </GButton>
        </div>

        <p v-if="testState === 'ok'" class="dbc-result-ok">{{ t('onboarding_test_ok') }}</p>
        <p v-else-if="testState === 'failed'" class="dbc-result-err">
          {{ testTimedOut ? t('onboarding_test_timeout') : fmt('onboarding_test_failed', { error: testError }) }}
        </p>
        <p v-if="applyState === 'applied'" class="dbc-result-ok">{{ t('onboarding_applied') }}</p>
        <p v-else-if="applyState === 'failed'" class="dbc-result-err">
          {{ applyTimedOut ? t('onboarding_apply_timeout') : fmt('onboarding_test_failed', { error: applyError }) }}
        </p>
      </section>

      <div class="dbc-actions" style="margin-top: 4px">
        <GButton color="white" size="small" :disabled="step === 0" @click="step -= 1">
          {{ t('onboarding_back') }}
        </GButton>
        <template v-if="step < steps.length - 1">
          <GButton color="white" size="small" @click="step += 1">{{ t('onboarding_next') }}</GButton>
        </template>
        <template v-else>
          <GButton color="green" size="small" :disabled="finishBusy" @click="finish">{{ t('onboarding_finish') }}</GButton>
          <GButton color="white" size="small" :disabled="finishBusy" @click="skip">{{ t('onboarding_skip_for_now') }}</GButton>
        </template>
      </div>
    </div>
  </GCard>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { GCard, GInput, GStatusBadge, GSwitch } from '@gameap/ui'
import { getBridge, getStatus, postAction, putOnboarding, putSection } from './api.js'
import { fmt, t } from './i18n.js'

const props = defineProps({
  config: { type: Object, default: () => ({}) },
  status: { type: Object, default: () => ({}) },
  discord: { type: Object, default: () => ({ guilds: {} }) },
  panelServers: { type: Array, default: () => [] },
})
const emit = defineEmits(['refresh'])

const steps = ['connect', 'invite', 'guilds', 'servers', 'test']
const step = ref(0)
const message = ref('')
const messageKind = ref('hint')

function flash(kind, text) {
  messageKind.value = kind
  message.value = text
}

const presence = computed(() => props.status?.presence ?? props.config?.presence ?? null)
const presenceGuilds = computed(() => (Array.isArray(presence.value?.guilds) ? presence.value.guilds : []))
const pluginVersion = computed(() => String(props.status?.plugin?.version || 'latest'))

function guildNameFallback(id) {
  const meta = props.discord?.guilds?.[String(id)] ?? props.config?.discord?.guilds?.[String(id)]
  return meta?.name || `Guild ${id}`
}

// --- copy helpers ------------------------------------------------------------------

const copyState = ref({ key: '', ok: false, text: '' })
let copyTimer = null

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

async function copyText(key, text) {
  let ok = false
  if (typeof window !== 'undefined' && window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      ok = true
    } catch {
      ok = false
    }
  }
  if (!ok) ok = fallbackCopy(text)
  copyState.value = {
    key,
    ok,
    text: ok ? t('onboarding_copied') : t('onboarding_copy_error'),
  }
  if (copyTimer) clearTimeout(copyTimer)
  copyTimer = window.setTimeout(() => {
    copyTimer = null
    copyState.value = { key: '', ok: false, text: '' }
  }, 2500)
}

// --- step 1: connect ----------------------------------------------------------------

const bridgeToken = ref('')

const envSnippet = computed(() => {
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  return [
    'DISCORD_TOKEN=',
    `GAMEAP_API_URL=${origin}`,
    'GAMEAP_TOKEN=',
    `BOT_CONFIG_TOKEN=${bridgeToken.value}`,
    'CONFIG_POLL_MS=30000',
    'INBOX_POLL_MS=5000',
  ].join('\n')
})

const composeSnippet = computed(() => `services:
  gameap-discord:
    image: ghcr.io/neyzerth/gameap-discord:${pluginVersion.value}
    restart: unless-stopped
    user: "1000:1000"
    env_file: .env
    volumes:
      - ./data:/app/data
      # optional: mount the GameAP logs for logPath (RCON feed works without this)
      # - /gameap:/gameap:ro`)

async function loadBridge() {
  try {
    const data = await getBridge()
    bridgeToken.value = data?.token ?? ''
  } catch (err) {
    console.error('discordconfig: cannot load the bridge token', err)
  }
}

// --- step 2: invite -----------------------------------------------------------------

const appId = ref('')

watch(
  () => presence.value?.app?.id,
  (id, old) => {
    if (!id) return
    if (!appId.value || appId.value === String(old ?? '')) appId.value = String(id)
  },
  { immediate: true },
)

const inviteUrl = computed(() => {
  const id = String(appId.value ?? '').trim()
  if (!id) return ''
  return `https://discord.com/api/oauth2/authorize?client_id=${encodeURIComponent(id)}&permissions=104960&scope=bot%20applications.commands`
})

function openInvite() {
  if (!inviteUrl.value) return
  window.open(inviteUrl.value, '_blank', 'noopener,noreferrer')
}

// --- step 3: guilds -----------------------------------------------------------------

const guildRows = ref([])
const manualGuildIds = ref([])
const manualGuildId = ref('')
const savingGuilds = ref(false)

function channelsFor(guildId, presenceGuild) {
  if (presenceGuild?.channels?.length) {
    return presenceGuild.channels.map((c) => ({ id: String(c.id), name: String(c.name ?? '') }))
  }
  const meta = props.discord?.guilds?.[String(guildId)] ?? props.config?.discord?.guilds?.[String(guildId)]
  return (meta?.channels ?? []).map((c) => ({ id: String(c.id), name: String(c.name ?? '') }))
}

function buildGuildRow(id, presenceGuild) {
  const root = props.config?.sections?.guilds ?? {}
  const existing = root.guilds?.[id]
  const channels = channelsFor(id, presenceGuild)
  const firstChannel = channels[0]?.id ?? ''
  const included = Boolean(existing)
  let feedChannelId = included || !existing
    ? (existing?.feedChannelId != null ? String(existing.feedChannelId) : firstChannel)
    : firstChannel
  if (existing && existing.feedChannelId == null) feedChannelId = ''
  return {
    id,
    name: presenceGuild?.name || guildNameFallback(id),
    channels,
    included,
    feedChannelId,
    locale: existing && typeof existing.locale === 'string' ? existing.locale : '',
  }
}

function syncGuildRows() {
  const current = new Map(guildRows.value.map((row) => [row.id, row]))
  const wanted = new Map()
  for (const g of presenceGuilds.value) {
    const id = String(g.id)
    if (id) wanted.set(id, g)
  }
  for (const id of Object.keys(props.config?.sections?.guilds?.guilds ?? {})) {
    if (!wanted.has(id)) wanted.set(id, null)
  }
  for (const id of manualGuildIds.value) {
    if (!wanted.has(id)) wanted.set(id, null)
  }
  const next = []
  for (const [id, presenceGuild] of wanted) {
    const row = current.get(id)
    if (row) {
      row.name = presenceGuild?.name || guildNameFallback(id)
      row.channels = channelsFor(id, presenceGuild)
      next.push(row)
    } else {
      next.push(buildGuildRow(id, presenceGuild))
    }
  }
  guildRows.value = next
}

watch(
  () => [presence.value?.guilds, props.config?.sections?.guilds?.guilds, props.discord?.guilds],
  syncGuildRows,
  { immediate: true, deep: true },
)

function toggleGuild(row, on) {
  row.included = Boolean(on)
  if (on && !row.feedChannelId && row.channels.length) row.feedChannelId = row.channels[0].id
}

function feedOptionsFor(row) {
  const options = [...row.channels]
  if (row.feedChannelId && !options.some((c) => c.id === row.feedChannelId)) {
    options.unshift({ id: row.feedChannelId, name: row.feedChannelId })
  }
  return options
}

function extraLocaleOf(row) {
  return row.locale && !['', 'en', 'es-MX'].includes(row.locale) ? row.locale : ''
}

function addManualGuild() {
  const id = String(manualGuildId.value || '').trim()
  if (!/^\d+$/.test(id)) {
    flash('error', `${t('onboarding_guild_id')}: "${id}"`)
    return
  }
  if (!manualGuildIds.value.includes(id)) manualGuildIds.value.push(id)
  syncGuildRows()
  const row = guildRows.value.find((item) => item.id === id)
  if (row) {
    row.included = true
    if (!row.feedChannelId && row.channels.length) row.feedChannelId = row.channels[0].id
  }
  manualGuildId.value = ''
  flash('hint', '')
}

function serializeGuilds() {
  const rawRoot = props.config?.sections?.guilds ?? {}
  const next = {
    ...rawRoot,
    defaults: rawRoot.defaults ?? {},
    guilds: { ...(rawRoot.guilds ?? {}) },
  }
  for (const row of guildRows.value) {
    if (!row.included) {
      delete next.guilds[row.id]
      continue
    }
    const existing = next.guilds[row.id] && typeof next.guilds[row.id] === 'object'
      ? { ...next.guilds[row.id] }
      : { feedChannelId: '', operatorRoleIds: [], servers: null, locale: null }
    existing.feedChannelId = row.feedChannelId ? String(row.feedChannelId) : null
    existing.locale = row.locale ? String(row.locale) : null
    if (!Array.isArray(existing.operatorRoleIds)) existing.operatorRoleIds = []
    if (!('servers' in existing)) existing.servers = null
    next.guilds[row.id] = existing
  }
  return next
}

async function saveGuilds() {
  message.value = ''
  savingGuilds.value = true
  try {
    await putSection('guilds', serializeGuilds())
    flash('ok', t('saved'))
    emit('refresh')
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  } finally {
    savingGuilds.value = false
  }
}

// --- step 4: game servers -----------------------------------------------------------

const serverDrafts = ref({})
const savingServers = ref(false)

function availableServers() {
  const configured = props.config?.sections?.servers ?? {}
  return props.panelServers.filter((s) => !(String(s.id) in configured))
}

const serverRows = computed(() =>
  availableServers().map((s) => {
    const id = String(s.id)
    return {
      id,
      panel: s,
      included: Boolean(serverDrafts.value[id]),
      draft: serverDrafts.value[id] ?? null,
    }
  }),
)

watch(
  () => props.config?.sections?.servers,
  (servers) => {
    const configured = servers ?? {}
    for (const id of Object.keys(serverDrafts.value)) {
      if (id in configured) delete serverDrafts.value[id]
    }
  },
)

function slugBase(text) {
  return String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
}

function uniqueAlias(text, id, used) {
  let base = slugBase(text) || `server-${id}`
  let candidate = base.slice(0, 32)
  if (!used.has(candidate)) return candidate
  const suffix = `-${id}`
  candidate = (candidate.slice(0, Math.max(1, 32 - suffix.length)) + suffix).slice(0, 32)
  let n = 2
  while (used.has(candidate)) {
    const extra = `-${n}`
    candidate = (candidate.slice(0, Math.max(1, 32 - extra.length)) + extra).slice(0, 32)
    n += 1
  }
  return candidate
}

function toggleServer(row, on) {
  const id = row.id
  if (!on) {
    delete serverDrafts.value[id]
    return
  }
  if (serverDrafts.value[id]) return
  const configured = props.config?.sections?.servers ?? {}
  const used = new Set()
  for (const entry of Object.values(configured)) {
    if (entry?.alias) used.add(String(entry.alias))
  }
  for (const draft of Object.values(serverDrafts.value)) {
    if (draft?.alias) used.add(String(draft.alias))
  }
  const name = row.panel?.name || `#${id}`
  serverDrafts.value[id] = {
    alias: uniqueAlias(name, id, used),
    label: name,
    emoji: '',
    announce: true,
    pluginNotices: true,
  }
}

function serializeServers() {
  const raw = props.config?.sections?.servers ?? {}
  const next = { ...raw }
  for (const [id, draft] of Object.entries(serverDrafts.value)) {
    next[id] = { ...(raw[id] ?? {}), ...draft }
  }
  return next
}

async function saveServers() {
  message.value = ''
  savingServers.value = true
  try {
    await putSection('servers', serializeServers())
    serverDrafts.value = {}
    flash('ok', t('saved'))
    emit('refresh')
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  } finally {
    savingServers.value = false
  }
}

// --- step 5: test / apply / finish --------------------------------------------------

const testChannel = ref('')
const testState = ref('idle')
const testError = ref('')
const testTimedOut = ref(false)
const applyState = ref('idle')
const applyError = ref('')
const applyTimedOut = ref(false)
const finishBusy = ref(false)

const testGuilds = computed(() =>
  presenceGuilds.value.map((g) => {
    const id = String(g.id)
    return {
      id,
      name: g.name || guildNameFallback(id),
      channels: (g.channels ?? []).map((c) => ({ id: String(c.id), name: String(c.name ?? '') })),
    }
  }),
)

const flatTestChannels = computed(() =>
  testGuilds.value.flatMap((g) => g.channels.map((c) => ({ id: c.id }))),
)

watch(
  flatTestChannels,
  (list) => {
    if (!list.length) {
      testChannel.value = ''
      return
    }
    if (!list.some((c) => c.id === testChannel.value)) testChannel.value = list[0].id
  },
  { immediate: true },
)

let testTimer = null
let applyTimer = null

function stopTestPoll() {
  if (testTimer) {
    clearTimeout(testTimer)
    testTimer = null
  }
}

function stopApplyPoll() {
  if (applyTimer) {
    clearTimeout(applyTimer)
    applyTimer = null
  }
}

function pollTest(id, attempt) {
  testTimer = window.setTimeout(async () => {
    testTimer = null
    try {
      const status = await getStatus()
      const items = status?.inbox?.items ?? []
      const found = items.find((item) => Number(item.id) === Number(id))
      if (found && (found.status === 'done' || found.status === 'failed')) {
        if (found.status === 'done') {
          testState.value = 'ok'
          testError.value = ''
          testTimedOut.value = false
          try {
            await putOnboarding({ testOk: true })
          } catch (err) {
            console.error('discordconfig: cannot mark the test as done', err)
          }
          emit('refresh')
        } else {
          testState.value = 'failed'
          testError.value = found.error || 'failed'
          testTimedOut.value = false
        }
        return
      }
      if (attempt >= 8) {
        testState.value = 'failed'
        testError.value = ''
        testTimedOut.value = true
        return
      }
      pollTest(id, attempt + 1)
    } catch (err) {
      if (attempt >= 8) {
        testState.value = 'failed'
        testError.value = err?.message || 'failed'
        testTimedOut.value = false
        return
      }
      pollTest(id, attempt + 1)
    }
  }, 1500)
}

async function sendTest() {
  stopTestPoll()
  const channelId = String(testChannel.value || '').trim()
  if (!/^\d+$/.test(channelId)) {
    flash('error', t('onboarding_no_channel'))
    return
  }
  message.value = ''
  testState.value = 'sending'
  testError.value = ''
  testTimedOut.value = false
  try {
    const item = await postAction('send_message', {
      channelId,
      title: 'GameAP Discord bot',
      text: 'Test message from the panel',
    })
    if (!item?.id) {
      testState.value = 'failed'
      testError.value = 'failed'
      return
    }
    pollTest(item.id, 1)
  } catch (err) {
    testState.value = 'failed'
    testError.value = err?.message || 'failed'
    testTimedOut.value = false
  }
}

function pollApply(attempt) {
  applyTimer = window.setTimeout(async () => {
    applyTimer = null
    try {
      const status = await getStatus()
      const p = status?.presence
      const target = Number(props.config?.revision ?? 0)
      if (p && p.appliedRevision != null && Number(p.appliedRevision) === target) {
        applyState.value = 'applied'
        applyError.value = ''
        applyTimedOut.value = false
        emit('refresh')
        return
      }
      if (attempt >= 8) {
        applyState.value = 'failed'
        applyError.value = ''
        applyTimedOut.value = true
        return
      }
      pollApply(attempt + 1)
    } catch (err) {
      if (attempt >= 8) {
        applyState.value = 'failed'
        applyError.value = err?.message || 'failed'
        applyTimedOut.value = false
        return
      }
      pollApply(attempt + 1)
    }
  }, 1500)
}

async function applyNow() {
  stopApplyPoll()
  message.value = ''
  applyState.value = 'applying'
  applyError.value = ''
  applyTimedOut.value = false
  try {
    await postAction('sync_now')
    pollApply(1)
  } catch (err) {
    applyState.value = 'failed'
    applyError.value = err?.message || 'failed'
    applyTimedOut.value = false
  }
}

async function finish() {
  message.value = ''
  finishBusy.value = true
  try {
    await putOnboarding({ done: true })
    emit('refresh')
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  } finally {
    finishBusy.value = false
  }
}

async function skip() {
  message.value = ''
  finishBusy.value = true
  try {
    await putOnboarding({ skipped: true })
    emit('refresh')
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  } finally {
    finishBusy.value = false
  }
}

// --- lifecycle ----------------------------------------------------------------------

onMounted(loadBridge)

onUnmounted(() => {
  stopTestPoll()
  stopApplyPoll()
  if (copyTimer) {
    clearTimeout(copyTimer)
    copyTimer = null
  }
})

defineExpose({
  goToTest() {
    step.value = steps.length - 1
  },
})
</script>
