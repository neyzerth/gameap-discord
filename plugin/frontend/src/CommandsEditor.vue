<template>
  <div class="dbc-section">
    <p class="dbc-hint">{{ t('commands_hint') }}</p>

    <div class="dbc-actions dbc-toolbar">
      <Field :label="t('guild')">
        <Select v-model:value="selectedGuild" :options="guildOptions" :clearable="false" />
      </Field>
      <Field :label="t('new_command')">
        <GInput v-model:value="newName" size="small" placeholder="mi-comando" :aria-label="t('new_command')" />
      </Field>
      <GButton color="white" size="small" :disabled="!canAdd" @click="addCommand">
        <GIcon name="plus" class="dbc-btn-icon" />
        {{ t('add_command') }}
      </GButton>
    </div>
    <Alert v-if="addError" type="error" :text="addError" />

    <GEmpty v-if="!guildOptions.length" :description="t('no_guilds')" />
    <GEmpty v-else-if="!Object.keys(commandsForGuild).length" :description="t('no_commands')" />

    <GCard v-for="(command, name) in commandsForGuild" :key="selectedGuild + ':' + name" :title="'/' + name">
      <div class="dbc-row">
        <Field :label="t('description')">
          <GInput v-model:value="command.description" size="small" :aria-label="t('description')" />
        </Field>
        <Field :label="t('server')" narrow>
          <Select v-model:value="command.server" :options="serverOptions" :placeholder="t('no_server')" />
        </Field>
        <Field :label="t('mode')" narrow>
          <Select v-model:value="command.mode" :options="modeOptions" :clearable="false" />
        </Field>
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
            <Field :label="t('subcommand_name')" narrow>
              <GInput v-model:value="sub.name" size="small" :aria-label="t('subcommand_name')" />
            </Field>
            <Field :label="t('description')">
              <GInput v-model:value="sub.description" size="small" :aria-label="t('description')" />
            </Field>
            <div class="dbc-actions">
              <GButton color="red" size="small" @click="command.subcommands.splice(index, 1)">
                <GIcon name="trash" class="dbc-btn-icon" />
                {{ t('remove') }}
              </GButton>
            </div>
          </div>
          <CommandTargetEditor :target="sub" />
        </div>
        <div class="dbc-actions">
          <GButton color="white" size="small" @click="command.subcommands.push(newSubcommandDraft())">
            <GIcon name="plus" class="dbc-btn-icon" />
            {{ t('add_subcommand') }}
          </GButton>
        </div>
      </template>

      <div class="dbc-actions" style="margin-top: 10px">
        <GButton color="red" size="small" @click="removeCommand(name)">
          <GIcon name="trash" class="dbc-btn-icon" />
          {{ t('remove') }}
        </GButton>
      </div>
    </GCard>

    <div class="dbc-actions">
      <GButton color="green" size="small" :disabled="!guildOptions.length" @click="save">
        <GIcon name="save" class="dbc-btn-icon" />
        {{ t('save') }}
      </GButton>
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { GCard, GEmpty, GIcon, GInput, GSwitch } from '@gameap/ui'
import Alert from './ui/Alert.vue'
import Field from './ui/Field.vue'
import Select from './ui/Select.vue'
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

const modeOptions = computed(() => [
  { value: 'single', label: t('mode_single') },
  { value: 'sub', label: t('mode_subcommands') },
])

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
