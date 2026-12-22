<template>
  <div class="dbc-page">
    <p v-if="loading" class="dbc-hint">{{ t('loading') }}</p>
    <p v-else-if="forbidden" class="dbc-hint">{{ t('admin_only') }}</p>
    <p v-else-if="loadError" class="dbc-error">{{ t('load_error') }}</p>

    <div v-else class="dbc-card">
      <div class="dbc-cardhead">
        <strong>{{ t('tab_title') }} · {{ t('server_id_note') }} {{ serverId }}</strong>
      </div>
      <p class="dbc-hint" style="margin-bottom: 10px">{{ t('server_tab_hint') }}</p>

      <template v-if="!missing">
        <div class="dbc-row">
          <label class="dbc-field">
            <span>{{ t('alias') }}</span>
            <input v-model.trim="form.alias" class="dbc-input" :aria-label="t('alias')" />
          </label>
          <label class="dbc-field">
            <span>{{ t('label') }}</span>
            <input v-model="form.label" class="dbc-input" :aria-label="t('label')" />
          </label>
          <label class="dbc-field dbc-narrow">
            <span>{{ t('emoji') }}</span>
            <input v-model="form.emoji" class="dbc-input" :aria-label="t('emoji')" />
          </label>
          <label class="dbc-field">
            <span>{{ t('log_path') }}</span>
            <input v-model.trim="form.logPath" class="dbc-input" placeholder="/gameap/<dir>/logs/latest.log" :aria-label="t('log_path')" />
          </label>
          <label class="dbc-field dbc-narrow">
            <span>{{ t('autostop_hours') }}</span>
            <input v-model.number="form.hours" type="number" min="0" max="168" class="dbc-input" :aria-label="t('autostop_hours')" />
          </label>
          <label class="dbc-field dbc-narrow">
            <span>{{ t('autostop_warn') }}</span>
            <input v-model.number="form.warnMinutes" type="number" min="0" max="120" class="dbc-input" :aria-label="t('autostop_warn')" />
          </label>
          <label class="dbc-check">
            <input v-model="form.announce" type="checkbox" />
            <span>{{ t('announce') }}</span>
          </label>
          <label class="dbc-check">
            <input v-model="form.pluginNotices" type="checkbox" />
            <span>{{ t('plugin_notices') }}</span>
          </label>
        </div>
        <div class="dbc-actions" style="margin-top: 12px">
          <button class="dbc-btn dbc-primary" @click="save">{{ t('save') }}</button>
          <button class="dbc-btn dbc-danger" @click="removeEntry">{{ t('remove') }}</button>
        </div>
      </template>

      <template v-else>
        <p class="dbc-hint">{{ t('server_missing') }}</p>
        <div class="dbc-actions" style="margin-top: 10px">
          <button class="dbc-btn dbc-primary" @click="addEntry">{{ t('create_entry') }}</button>
        </div>
      </template>

      <p v-if="message" :class="['dbc-msg', messageKind === 'error' ? 'dbc-error' : 'dbc-ok']" style="margin-top: 10px">{{ message }}</p>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { getConfig, putSection } from './api.js'
import { t } from './i18n.js'

const props = defineProps({
  serverId: { type: Number, required: true },
  server: { type: Object, default: null },
  pluginId: { type: String, default: '' },
})

const loading = ref(true)
const forbidden = ref(false)
const loadError = ref(false)
const missing = ref(false)
const message = ref('')
const messageKind = ref('hint')

const form = reactive({
  alias: '',
  label: '',
  emoji: '',
  announce: false,
  pluginNotices: false,
  logPath: '',
  hours: 0,
  warnMinutes: 15,
})

function flash(kind, text) {
  messageKind.value = kind
  message.value = text
}

function applyEntry(entry) {
  form.alias = entry?.alias ?? ''
  form.label = entry?.label ?? ''
  form.emoji = entry?.emoji ?? ''
  form.announce = entry?.announce === true
  form.pluginNotices = entry?.pluginNotices === true
  form.logPath = entry?.logPath ?? ''
  form.hours = entry?.autoStop?.hours ?? 0
  form.warnMinutes = entry?.autoStop?.warnMinutes ?? 15
}

async function load() {
  loading.value = true
  forbidden.value = false
  loadError.value = false
  try {
    const data = await getConfig()
    const section = data.sections?.servers ?? {}
    const entry = section[String(props.serverId)]
    missing.value = !entry
    if (entry) applyEntry(entry)
  } catch (err) {
    console.error('discordconfig: cannot load the configuration', err)
    if (err.status === 403) forbidden.value = true
    else loadError.value = true
  } finally {
    loading.value = false
  }
}

async function currentServersSection() {
  const data = await getConfig()
  return { ...(data.sections?.servers ?? {}) }
}

function buildEntry(original = {}) {
  const entry = { ...original }
  for (const key of ['alias', 'label', 'emoji', 'logPath']) {
    const value = form[key]
    if (typeof value === 'string' && value.trim() !== '') entry[key] = value.trim()
    else delete entry[key]
  }
  for (const key of ['announce', 'pluginNotices']) {
    if (form[key] === true) entry[key] = true
    else delete entry[key]
  }
  const hours = Number(form.hours ?? 0)
  const warnMinutes = Number(form.warnMinutes ?? 15)
  if (Number.isFinite(hours) && hours > 0) {
    entry.autoStop = {
      ...(entry.autoStop ?? {}),
      hours,
      warnMinutes: Number.isFinite(warnMinutes) ? warnMinutes : 15,
    }
  } else {
    delete entry.autoStop
  }
  return entry
}

async function save() {
  message.value = ''
  try {
    const section = await currentServersSection()
    const id = String(props.serverId)
    section[id] = buildEntry(section[id] ?? {})
    await putSection('servers', section)
    flash('ok', t('saved'))
    await load()
  } catch (err) {
    if (err.status === 403) forbidden.value = true
    else flash('error', `${t('error')}: ${err.message}`)
  }
}

async function addEntry() {
  message.value = ''
  try {
    const section = await currentServersSection()
    const id = String(props.serverId)
    section[id] = {
      alias: `server-${id}`,
      label: props.server?.name ?? `#${id}`,
      emoji: '',
    }
    await putSection('servers', section)
    flash('ok', t('saved'))
    await load()
  } catch (err) {
    if (err.status === 403) forbidden.value = true
    else flash('error', `${t('error')}: ${err.message}`)
  }
}

async function removeEntry() {
  message.value = ''
  try {
    const section = await currentServersSection()
    delete section[String(props.serverId)]
    await putSection('servers', section)
    flash('ok', t('saved'))
    await load()
  } catch (err) {
    if (err.status === 403) forbidden.value = true
    else flash('error', `${t('error')}: ${err.message}`)
  }
}

watch(
  () => props.serverId,
  () => {
    message.value = ''
    load()
  },
)
onMounted(load)
</script>
