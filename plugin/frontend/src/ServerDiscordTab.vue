<template>
  <div class="dbc-page">
    <p v-if="loading" class="dbc-hint">{{ t('loading') }}</p>
    <p v-else-if="forbidden" class="dbc-hint">{{ t('admin_only') }}</p>
    <p v-else-if="loadError" class="dbc-error">{{ t('load_error') }}</p>

    <GCard v-else :title="`${t('tab_title')} · #${serverId}`">
      <p class="dbc-hint dbc-cardhint">{{ t('server_tab_hint') }}</p>

      <template v-if="!missing">
        <div class="dbc-row">
          <label class="dbc-field">
            <span>{{ t('alias') }}</span>
            <GInput v-model:value="form.alias" size="small" :aria-label="t('alias')" />
          </label>
          <label class="dbc-field">
            <span>{{ t('label') }}</span>
            <GInput v-model:value="form.label" size="small" :aria-label="t('label')" />
          </label>
          <label class="dbc-field dbc-narrow">
            <span>{{ t('emoji') }}</span>
            <GInput v-model:value="form.emoji" size="small" :aria-label="t('emoji')" />
          </label>
          <label class="dbc-field">
            <span>{{ t('log_path') }}</span>
            <GInput
              v-model:value="form.logPath"
              size="small"
              placeholder="/gameap/<dir>/logs/latest.log"
              :aria-label="t('log_path')"
            />
          </label>
          <label class="dbc-switch">
            <GSwitch v-model:value="form.announce" size="small" />
            <span>{{ t('announce') }}</span>
          </label>
          <label class="dbc-switch">
            <GSwitch v-model:value="form.pluginNotices" size="small" />
            <span>{{ t('plugin_notices') }}</span>
          </label>
        </div>
        <div class="dbc-actions" style="margin-top: 12px">
          <GButton color="green" size="small" @click="save">{{ t('save') }}</GButton>
          <GButton color="red" size="small" @click="removeEntry">{{ t('remove') }}</GButton>
        </div>
      </template>

      <template v-else>
        <p class="dbc-hint">{{ t('server_missing') }}</p>
        <div class="dbc-actions" style="margin-top: 10px">
          <GButton color="green" size="small" @click="addEntry">{{ t('create_entry') }}</GButton>
        </div>
      </template>

      <p v-if="message" :class="['dbc-msg', messageKind === 'error' ? 'dbc-error' : 'dbc-ok']" style="margin-top: 10px">{{ message }}</p>
    </GCard>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { GCard, GInput, GSwitch } from '@gameap/ui'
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
    const value = String(form[key] ?? '').trim()
    if (value) entry[key] = value
    else delete entry[key]
  }
  if (form.announce) entry.announce = true
  else delete entry.announce
  if (form.pluginNotices) entry.pluginNotices = true
  else delete entry.pluginNotices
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
