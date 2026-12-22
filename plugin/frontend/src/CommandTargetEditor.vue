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
        {{ t('remove') }}
      </GButton>
    </div>
    <div class="dbc-actions">
      <GButton color="white" size="small" @click="target.templates.push('')">{{ t('add_template') }}</GButton>
    </div>

    <div class="dbc-subhead">
      <span class="dbc-label">{{ t('options') }}</span>
    </div>
    <div v-for="(option, index) in target.options" :key="index" class="dbc-opt">
      <div class="dbc-row">
        <label class="dbc-field">
          <span>{{ t('option_name') }}</span>
          <GInput v-model:value="option.name" size="small" :aria-label="t('option_name')" />
        </label>
        <label class="dbc-field dbc-narrow">
          <span>{{ t('option_type') }}</span>
          <select v-model="option.type" class="dbc-input" :aria-label="t('option_type')">
            <option value="string">{{ t('type_string') }}</option>
            <option value="integer">{{ t('type_integer') }}</option>
            <option value="boolean">{{ t('type_boolean') }}</option>
          </select>
        </label>
        <label class="dbc-field">
          <span>{{ t('option_description') }}</span>
          <GInput v-model:value="option.description" size="small" :aria-label="t('option_description')" />
        </label>
        <label class="dbc-field dbc-narrow">
          <span>{{ t('option_source') }}</span>
          <select v-model="option.source" class="dbc-input" :aria-label="t('option_source')">
            <option value="">{{ t('option_source_none') }}</option>
            <option value="players">{{ t('option_source_players') }}</option>
          </select>
        </label>
        <label class="dbc-field">
          <span>{{ t('option_pattern') }}</span>
          <GInput v-model:value="option.pattern" size="small" :aria-label="t('option_pattern')" />
        </label>
        <label class="dbc-switch">
          <GSwitch v-model:value="option.required" size="small" />
          <span>{{ t('option_required') }}</span>
        </label>
        <div class="dbc-actions">
          <GButton color="red" size="small" @click="target.options.splice(index, 1)">{{ t('remove') }}</GButton>
        </div>
      </div>
    </div>
    <div class="dbc-actions">
      <GButton color="white" size="small" @click="target.options.push(newOptionDraft())">
        {{ t('add_option') }}
      </GButton>
    </div>
  </div>
</template>

<script setup>
import { GInput, GSwitch } from '@gameap/ui'
import { t } from './i18n.js'
import { newOptionDraft } from './models.js'

const props = defineProps({
  // Mutable draft object: { templates: [...], options: [...] }.
  target: { type: Object, required: true },
})

function removeLine(index) {
  if (props.target.templates.length <= 1) return
  props.target.templates.splice(index, 1)
}
</script>
