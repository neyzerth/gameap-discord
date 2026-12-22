<template>
  <div class="dbc-section">
    <p class="dbc-hint">{{ t('commands_hint') }}</p>

    <div class="dbc-actions dbc-toolbar">
      <label class="dbc-field">
        <span>{{ t('guild') }}</span>
        <select v-model="selectedGuild" class="dbc-input" :aria-label="t('guild')">
          <option v-for="g in guildOptions" :key="g.value" :value="g.value">{{ g.label }}</option>
        </select>
      </label>
      <label class="dbc-field">
        <span>{{ t('new_command') }}</span>
        <GInput v-model:value="newName" size="small" placeholder="mi-comando" :aria-label="t('new_command')" />
      </label>
      <GButton color="white" size="small" :disabled="!canAdd" @click="addCommand">{{ t('add_command') }}</GButton>
    </div>
    <p v-if="addError" class="dbc-error">{{ addError }}</p>

    <p v-if="!guildOptions.length" class="dbc-hint">{{ t('no_guilds') }}</p>
    <p v-else-if="!Object.keys(commandsForGuild).length" class="dbc-hint">{{ t('no_commands') }}</p>

    <GCard v-for="(command, name) in commandsForGuild" :key="selectedGuild + ':' + name" :title="'/' + name">
      <div class="dbc-row">
        <label class="dbc-field">
          <span>{{ t('description') }}</span>
          <GInput v-model:value="command.description" size="small" :aria-label="t('description')" />
        </label>
        <label class="dbc-field dbc-narrow">
          <span>{{ t('server') }}</span>
          <select v-model="command.server" class="dbc-input" :aria-label="t('server')">
            <option value="">{{ t('no_server') }}</option>
            <option v-for="s in serverOptions" :key="s.value" :value="s.value">{{ s.label }}</option>
          </select>
        </label>
        <label class="dbc-field dbc-narrow">
          <span>{{ t('mode') }}</span>
          <select v-model="command.mode" class="dbc-input" :aria-label="t('mode')">
            <option value="single">{{ t('mode_single') }}</option>
            <option value="sub">{{ t('mode_subcommands') }}</option>
          </select>
        </label>
        <label class="dbc-switch">
          <GSwitch v-model:value="command.ephemeral" size="small" />
          <span>{{ t('ephemeral') }}</span>
        </label>
        <label class="dbc-switch">
          <GSwitch v-model:value="command.hidden" size="small" />
          <span>{{ t('hidden') }}</span>
        </label>
      </div>

      <CommandTargetEditor v-if="command.mode === 'single'" :target="command" />

      <template v-else>
        <h4 class="dbc-subhead">{{ t('subcommands') }}</h4>
        <div v-for="(sub, index) in command.subcommands" :key="index" class="dbc-subcard">
          <div class="dbc-row">
            <label class="dbc-field dbc-narrow">
              <span>{{ t('subcommand_name') }}</span>
              <GInput v-model:value="sub.name" size="small" :aria-label="t('subcommand_name')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('description') }}</span>
              <GInput v-model:value="sub.description" size="small" :aria-label="t('description')" />
            </label>
            <div class="dbc-actions">
              <GButton color="red" size="small" @click="command.subcommands.splice(index, 1)">
                {{ t('remove') }}
              </GButton>
            </div>
          </div>
          <CommandTargetEditor :target="sub" />
        </div>
        <div class="dbc-actions">
          <GButton color="white" size="small" @click="command.subcommands.push(newSubcommandDraft())">
            {{ t('add_subcommand') }}
          </GButton>
        </div>
      </template>

      <div class="dbc-actions" style="margin-top: 10px">
        <GButton color="red" size="small" @click="removeCommand(name)">{{ t('remove') }}</GButton>
      </div>
    </GCard>

    <div class="dbc-actions">
      <GButton color="green" size="small" :disabled="!guildOptions.length" @click="save">{{ t('save') }}</GButton>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { GCard, GInput, GSwitch } from '@gameap/ui'
import CommandTargetEditor from './CommandTargetEditor.vue'
import { t } from './i18n.js'
import {
  newCommandDraft, newSubcommandDraft, normalizeCommands, serializeCommands,
} from './models.js'

const props = defineProps({
  commands: { type: Object, default: () => ({}) },
  serverOptions: { type: Array, default: () => [] },
  guildOptions: { type: Array, default: () => [] },
})
const emit = defineEmits(['save'])

const NAME_RE = /^[a-z0-9_-]{1,32}$/
const draft = ref({})
const selectedGuild = ref('')
const newName = ref('')
const addError = ref('')

const commandsForGuild = computed(() => draft.value?.[selectedGuild.value] ?? {})
const canAdd = computed(() => {
  const name = String(newName.value || '').trim().toLowerCase()
  return NAME_RE.test(name) && !(name in commandsForGuild.value) && Boolean(selectedGuild.value)
})

function reset() {
  draft.value = normalizeCommands(props.commands)
  const ids = props.guildOptions.map((g) => g.value)
  if (!ids.includes(selectedGuild.value)) selectedGuild.value = ids[0] ?? ''
  addError.value = ''
}

watch(() => props.commands, reset, { immediate: true })
watch(() => props.guildOptions, () => {
  const ids = props.guildOptions.map((g) => g.value)
  if (!ids.includes(selectedGuild.value)) selectedGuild.value = ids[0] ?? ''
})

function addCommand() {
  addError.value = ''
  const guildId = selectedGuild.value
  const name = String(newName.value || '').trim().toLowerCase()
  if (!NAME_RE.test(name)) {
    addError.value = `${t('new_command')}: ^[a-z0-9_-]{1,32}$`
    return
  }
  if (!guildId) return
  if (!draft.value[guildId]) draft.value[guildId] = {}
  if (name in draft.value[guildId]) {
    addError.value = `${t('new_command')}: /${name}`
    return
  }
  draft.value[guildId][name] = newCommandDraft(name)
  newName.value = ''
}

function removeCommand(name) {
  delete commandsForGuild.value[name]
}

function save() {
  emit('save', serializeCommands(draft.value))
}
</script>
