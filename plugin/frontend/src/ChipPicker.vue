<template>
  <div class="dbc-chips">
    <span v-for="value in modelValue" :key="value" class="dbc-chip">
      <span class="dbc-chip-label">{{ labelOf(value) }}</span>
      <button type="button" class="dbc-chip-x" :aria-label="t('remove')" @click="remove(value)">×</button>
    </span>
    <input
      v-if="manual"
      class="dbc-input dbc-chip-manual"
      :value="modelValue.join(', ')"
      :placeholder="manualPlaceholder || placeholder"
      @input="onManualInput"
    />
    <select v-else-if="available.length" class="dbc-input dbc-chip-select" :value="''" @change="add">
      <option value="">{{ placeholder }}</option>
      <option v-for="o in available" :key="o.value" :value="o.value">{{ o.label }}</option>
    </select>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { t } from './i18n.js'

const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '' },
  manual: { type: Boolean, default: false },
  manualPlaceholder: { type: String, default: '' },
})
const emit = defineEmits(['update:modelValue'])

const labelOf = (value) => props.options.find((o) => o.value === value)?.label ?? `#${value}`
const available = computed(() => props.options.filter((o) => !props.modelValue.includes(o.value)))

function add(event) {
  const value = event.target.value
  event.target.value = ''
  if (!value || props.modelValue.includes(value)) return
  emit('update:modelValue', [...props.modelValue, value])
}

function remove(value) {
  emit('update:modelValue', props.modelValue.filter((v) => v !== value))
}

function onManualInput(event) {
  const ids = String(event.target.value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
  emit('update:modelValue', ids)
}
</script>
