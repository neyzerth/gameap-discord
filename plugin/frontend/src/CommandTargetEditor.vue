<template>
  <div class="dbc-target">
    <div class="dbc-subhead">
      <span class="dbc-label">{{ t('templates') }}</span>
    </div>
    <div v-for="(line, index) in target.templates" :key="index" class="dbc-line">
      <GInput
        v-model:value="target.templates[index]"
        size="small"
        :placeholder="t('template_placeholder')"
        :aria-label="t('templates')"
      />
      <GButton color="red" size="small" :disabled="target.templates.length <= 1" @click="removeLine(index)">
        <GIcon name="trash" class="dbc-btn-icon" />
        {{ t('remove') }}
      </GButton>
    </div>
    <div class="dbc-actions">
      <GButton color="white" size="small" @click="target.templates.push('')">
        <GIcon name="plus" class="dbc-btn-icon" />
        {{ t('add_template') }}
      </GButton>
    </div>

    <div class="dbc-subhead">
      <span class="dbc-label">{{ t('options') }}</span>
    </div>
    <div v-for="(option, index) in target.options" :key="index" class="dbc-opt">
      <div class="dbc-row">
        <Field :label="t('option_name')">
          <GInput v-model:value="option.name" size="small" :aria-label="t('option_name')" />
        </Field>
        <Field :label="t('option_type')" narrow>
          <Select v-model:value="option.type" :options="typeOptions" :clearable="false" />
        </Field>
        <Field :label="t('option_description')">
          <GInput v-model:value="option.description" size="small" :aria-label="t('option_description')" />
        </Field>
        <Field :label="t('option_source')" narrow>
          <Select v-model:value="option.source" :options="sourceOptions" :placeholder="t('option_source_none')" />
        </Field>
        <Field :label="t('option_pattern')">
          <GInput v-model:value="option.pattern" size="small" :aria-label="t('option_pattern')" />
        </Field>
        <label class="dbc-switch">
          <GSwitch v-model:value="option.required" size="small" />
          <span>{{ t('option_required') }}</span>
        </label>
        <div class="dbc-actions">
          <GButton color="red" size="small" @click="target.options.splice(index, 1)">
            <GIcon name="trash" class="dbc-btn-icon" />
            {{ t('remove') }}
          </GButton>
        </div>
      </div>
    </div>
    <div class="dbc-actions">
      <GButton color="white" size="small" @click="target.options.push(newOptionDraft())">
        <GIcon name="plus" class="dbc-btn-icon" />
        {{ t('add_option') }}
      </GButton>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { GIcon, GInput, GSwitch } from '@gameap/ui'
import Field from './ui/Field.vue'
import Select from './ui/Select.vue'
import { t } from './i18n.js'
import { newOptionDraft } from './models.js'

const props = defineProps({
  // Mutable draft object: { templates: [...], options: [...] }.
  target: { type: Object, required: true },
})

const typeOptions = computed(() => [
  { value: 'string', label: t('type_string') },
  { value: 'integer', label: t('type_integer') },
  { value: 'boolean', label: t('type_boolean') },
])

const sourceOptions = computed(() => [{ value: 'players', label: t('option_source_players') }])

function removeLine(index) {
  if (props.target.templates.length <= 1) return
  props.target.templates.splice(index, 1)
}
</script>
