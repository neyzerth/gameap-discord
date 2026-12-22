<template>
  <div class="dbc-guild-fields">
    <div class="dbc-row">
      <label class="dbc-field">
        <span>{{ t('feed_channel') }}</span>
        <select v-if="channelOptions.length" v-model="guild.feedChannelId" class="dbc-input" :aria-label="t('feed_channel')">
          <option value="">{{ t('feed_channel_none') }}</option>
          <option v-for="c in feedOptions" :key="c.value" :value="c.value">{{ c.label }}</option>
        </select>
        <GInput
          v-else
          v-model:value="guild.feedChannelId"
          size="small"
          :placeholder="t('no_meta_channels')"
          :aria-label="t('feed_channel')"
        />
      </label>
      <label class="dbc-field dbc-narrow">
        <span>{{ t('locale') }}</span>
        <select v-model="guild.locale" class="dbc-input" :aria-label="t('locale')">
          <option value="">{{ t('inherit') }}</option>
          <option value="en">en</option>
          <option value="es-MX">es-MX</option>
          <option v-if="extraLocale" :value="extraLocale">{{ extraLocale }}</option>
        </select>
      </label>
      <label class="dbc-field dbc-narrow">
        <span>{{ t('admin_bypass') }}</span>
        <select v-model="guild.adminBypass" class="dbc-input" :aria-label="t('admin_bypass')">
          <option value="">{{ t('inherit') }}</option>
          <option value="true">{{ t('yes') }}</option>
          <option value="false">{{ t('no') }}</option>
        </select>
      </label>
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
        <select v-model="row.command" class="dbc-input dbc-narrow" :aria-label="t('command')">
          <option value="">{{ t('command') }}</option>
          <option v-for="name in commandChoices(row.command)" :key="name" :value="name">{{ name }}</option>
        </select>
        <ChipPicker
          v-model="row.roleIds"
          :options="roleOptions"
          :manual="!roleOptions.length"
          :manual-placeholder="t('no_meta_roles')"
          :placeholder="t('pick_role')"
        />
        <GButton color="red" size="small" @click="guild.commandRoles.splice(index, 1)">{{ t('remove') }}</GButton>
      </div>
      <div class="dbc-actions">
        <GButton color="white" size="small" @click="guild.commandRoles.push({ command: '', roleIds: [] })">
          {{ t('add_assignment') }}
        </GButton>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { GInput, GSwitch } from '@gameap/ui'
import ChipPicker from './ChipPicker.vue'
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

function toggleServer(value, on) {
  const list = props.guild.servers
  const index = list.indexOf(value)
  if (on && index === -1) list.push(value)
  if (!on && index !== -1) list.splice(index, 1)
}

function commandChoices(current) {
  const names = [...props.commandNames]
  if (current && !names.includes(current)) names.push(current)
  return names
}
</script>
