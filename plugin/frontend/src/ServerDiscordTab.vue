<template>
  <div class="dbc-page">
    <p v-if="loading" class="dbc-hint">{{ t('loading') }}</p>
    <p v-else-if="forbidden" class="dbc-hint">{{ t('admin_only') }}</p>
    <Alert v-else-if="loadError" type="error" :text="t('load_error')" />

    <GCard v-else :title="`${t('tab_title')} · #${serverId}`">
      <p class="dbc-hint dbc-cardhint">{{ t('server_tab_hint') }}</p>

      <template v-if="!missing">
        <div class="dbc-row">
          <Field :label="t('alias')">
            <GInput v-model:value="form.alias" size="small" :aria-label="t('alias')" />
          </Field>
          <Field :label="t('label')">
            <GInput v-model:value="form.label" size="small" :aria-label="t('label')" />
          </Field>
          <Field :label="t('emoji')" narrow>
            <GInput v-model:value="form.emoji" size="small" :aria-label="t('emoji')" />
          </Field>
          <Field :label="t('log_path')">
            <GInput
              v-model:value="form.logPath"
              size="small"
              placeholder="/gameap/<dir>/logs/latest.log"
              :aria-label="t('log_path')"
            />
          </Field>
          <label class="dbc-switch">
            <GSwitch v-model:value="form.announce" size="small" />
            <span>{{ t('announce') }}</span>
          </label>
          <label class="dbc-switch">
            <GSwitch v-model:value="form.pluginNotices" size="small" />
            <span>{{ t('plugin_notices') }}</span>
          </label>
        </div>
        <p class="dbc-hint" style="margin-top: 8px">{{ t('log_path_hint') }}</p>
        <div class="dbc-actions" style="margin-top: 12px">
          <GButton color="green" size="small" :loading="saving" @click="save">
            <GIcon v-if="!saving" name="save" class="dbc-btn-icon" />
            {{ t('save') }}
          </GButton>
          <GButton color="red" size="small" :loading="removing" @click="removeEntry">
            <GIcon v-if="!removing" name="trash" class="dbc-btn-icon" />
            {{ t('remove') }}
          </GButton>
        </div>
      </template>

      <template v-else>
        <GEmpty :description="t('server_missing')" />
        <div class="dbc-actions" style="margin-top: 10px">
          <GButton color="green" size="small" :loading="creating" @click="addEntry">
            <GIcon v-if="!creating" name="plus" class="dbc-btn-icon" />
            {{ t('create_entry') }}
          </GButton>
        </div>
      </template>

      <Alert
        v-if="message"
        class="dbc-inline-alert"
        :type="messageKind === 'error' ? 'error' : 'success'"
        :text="message"
      />
    </GCard>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { GCard, GEmpty, GIcon, GInput, GSwitch } from '@gameap/ui'
import Alert from './ui/Alert.vue'
import Field from './ui/Field.vue'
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
const saving = ref(false)
const removing = ref(false)
const creating = ref(false)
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
  saving.value = true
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
  } finally {
    saving.value = false
  }
}

async function addEntry() {
  message.value = ''
  creating.value = true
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
  } finally {
    creating.value = false
  }
}

async function removeEntry() {
  message.value = ''
  removing.value = true
  try {
    const section = await currentServersSection()
    delete section[String(props.serverId)]
    await putSection('servers', section)
    flash('ok', t('saved'))
    await load()
  } catch (err) {
    if (err.status === 403) forbidden.value = true
    else flash('error', `${t('error')}: ${err.message}`)
  } finally {
    removing.value = false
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