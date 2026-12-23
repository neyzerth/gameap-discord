<template>
  <div class="dbc-guild-fields">
    <div class="dbc-row">
      <Field :label="t('feed_channel')">
        <Select
          v-if="channelOptions.length"
          v-model:value="guild.feedChannelId"
          :options="feedOptions"
          :placeholder="t('feed_channel_none')"
        />
        <GInput
          v-else
          v-model:value="guild.feedChannelId"
          size="small"
          :placeholder="t('no_meta_channels')"
          :aria-label="t('feed_channel')"
        />
      </Field>
      <Field :label="t('locale')" narrow>
        <Select v-model:value="guild.locale" :options="localeOptions" :placeholder="t('inherit')" />
      </Field>
      <Field :label="t('admin_bypass')" narrow>
        <Select v-model:value="guild.adminBypass" :options="boolOptions" :placeholder="t('inherit')" />
      </Field>
    </div>

    <div class="dbc-field dbc-block">
      <span>{{ t('allowlist') }}</span>
      <div class="dbc-switches">
        <label class="dbc-switch">
          <GSwitch v-model:value="guild.allServers" size="small" />
          <span>{{ t('allowlist_all') }}</span>
        </label>
        <template v-if="!guild.allServers">
          <label v-for="s in serverOptions" :key="s.value" class="dbc-switch">
            <GSwitch
              :value="guild.servers.includes(s.value)"
              size="small"
              @update:value="(on) => toggleServer(s.value, on)"
            />
            <span>{{ s.label }}</span>
          </label>
        </template>
      </div>
      <p class="dbc-hint">{{ t('allowlist_hint') }}</p>
    </div>

    <div class="dbc-field dbc-block">
      <span>{{ t('operator_roles') }}</span>
      <ChipPicker
        v-model="guild.operatorRoleIds"
        :options="roleOptions"
        :manual="!roleOptions.length"
        :manual-placeholder="t('no_meta_roles')"
        :placeholder="t('pick_role')"
      />
      <p v-if="!roleOptions.length" class="dbc-hint">{{ t('no_meta_roles') }}</p>
    </div>

    <div class="dbc-field dbc-block">
      <span>{{ t('command_roles') }}</span>
      <div v-for="(row, index) in guild.commandRoles" :key="index" class="dbc-line">
        <Select
          v-model:value="row.command"
          class="dbc-command-select"
          :options="commandOptionsFor(row.command)"
          :placeholder="t('command')"
        />
        <ChipPicker
          v-model="row.roleIds"
          :options="roleOptions"
          :manual="!roleOptions.length"
          :manual-placeholder="t('no_meta_roles')"
          :placeholder="t('pick_role')"
        />
        <GButton color="red" size="small" @click="guild.commandRoles.splice(index, 1)">
          <GIcon name="trash" class="dbc-btn-icon" />
          {{ t('remove') }}
        </GButton>
      </div>
      <div class="dbc-actions">
        <GButton color="white" size="small" @click="guild.commandRoles.push({ command: '', roleIds: [] })">
          <GIcon name="plus" class="dbc-btn-icon" />
          {{ t('add_assignment') }}
        </GButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { GIcon, GInput, GSwitch } from '@gameap/ui'
import ChipPicker from './ChipPicker.vue'
import Field from './ui/Field.vue'
import Select from './ui/Select.vue'
import { t } from './i18n.js'
import { guildMetaOf } from './models.js'

const props = defineProps({
  guild: { type: Object, required: true },
  guildId: { type: String, default: '' },
  discord: { type: Object, default: () => ({}) },
  serverOptions: { type: Array, default: () => [] },
  commandNames: { type: Array, default: () => [] },
})

const meta = computed(() => (props.guildId ? guildMetaOf(props.discord, props.guildId) : null))

const channelOptions = computed(() =>
  (meta.value?.channels ?? []).map((c) => ({ value: String(c.id), label: `#${c.name}` })),
)

const feedOptions = computed(() => {
  const options = [...channelOptions.value]
  const current = props.guild.feedChannelId
  if (current && !options.some((o) => o.value === current)) {
    options.unshift({ value: current, label: `#${current}` })
  }
  return options
})

const roleOptions = computed(() =>
  (meta.value?.roles ?? []).map((r) => ({ value: String(r.id), label: `@${r.name}` })),
)

const extraLocale = computed(() => {
  const current = props.guild.locale
  return current && !['', 'en', 'es-MX'].includes(current) ? current : ''
})

const localeOptions = computed(() => {
  const options = [
    { value: 'en', label: 'en' },
    { value: 'es-MX', label: 'es-MX' },
  ]
  if (extraLocale.value) options.push({ value: extraLocale.value, label: extraLocale.value })
  return options
})

const boolOptions = computed(() => [
  { value: 'true', label: t('yes') },
  { value: 'false', label: t('no') },
])

function toggleServer(value, on) {
  const list = props.guild.servers
  const index = list.indexOf(value)
  if (on && index === -1) list.push(value)
  if (!on && index !== -1) list.splice(index, 1)
}

function commandOptionsFor(current) {
  const names = [...props.commandNames]
  if (current && !names.includes(current)) names.push(current)
  return names.map((name) => ({ value: name, label: name }))
}
</script>
