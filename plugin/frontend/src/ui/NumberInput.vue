<template>
  <component
    :is="ui.NInputNumber"
    v-if="ui.NInputNumber"
    class="dbc-nnumber"
    :value="model"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    :show-button="showButton"
    :size="size"
    data-dbc-number
    @update:value="onUpdate"
  />
  <input
    v-else
    class="dbc-input"
    :value="value ?? ''"
    type="number"
    :min="min"
    :max="max"
    :step="step"
    :disabled="disabled"
    data-dbc-number
    @input="onFallback"
  />
</template>

<script setup>
import { computed } from 'vue'
import { naive } from './naive.js'

// Numeric input backed by the panel's NInputNumber.
const props = defineProps({
  value: { type: [Number, String], default: null },
  min: { type: Number, default: undefined },
  max: { type: Number, default: undefined },
  step: { type: Number, default: 1 },
  disabled: { type: Boolean, default: false },
  showButton: { type: Boolean, default: false },
  size: { type: String, default: 'small' },
})
const emit = defineEmits(['update:value'])

const ui = naive()

const model = computed(() => {
  if (props.value === '' || props.value === null || props.value === undefined) return null
  const n = Number(props.value)
  return Number.isFinite(n) ? n : null
})

function onUpdate(value) {
  emit('update:value', value === null || value === undefined ? '' : value)
}

function onFallback(event) {
  const raw = event.target.value
  emit('update:value', raw === '' ? '' : Number(raw))
}
</script>
