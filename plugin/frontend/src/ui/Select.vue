<template>
  <component
    :is="ui.NSelect"
    v-if="ui.NSelect"
    class="dbc-nselect"
    :value="model"
    :options="naiveOptions"
    :placeholder="placeholder"
    :clearable="clearable"
    :filterable="filterable"
    :disabled="disabled"
    :loading="loading"
    :size="size"
    data-dbc-select
    @update:value="onUpdate"
  />
  <select
    v-else
    class="dbc-input"
    :value="value ?? ''"
    :disabled="disabled"
    :aria-label="placeholder"
    data-dbc-select
    @change="onFallback"
  >
    <option v-if="placeholder" value="">{{ placeholder }}</option>
    <option v-for="o in naiveOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
  </select>
</template>

<script setup>
import { computed } from 'vue'
import { naive } from './naive.js'

// Dropdown that looks and behaves like the panel's NSelect (Task Scheduler):
// naive-ui theme, clearable, filterable. Our forms model "empty" as '' while
// naive uses null; options with an empty value become the placeholder/clear
// action instead of an item.
const props = defineProps({
  value: { type: [String, Number], default: '' },
  options: { type: Array, default: () => [] },
  placeholder: { type: String, default: '' },
  clearable: { type: Boolean, default: true },
  filterable: { type: Boolean, default: false },
  disabled: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  size: { type: String, default: 'small' },
})
const emit = defineEmits(['update:value'])

const ui = naive()

const model = computed(() => {
  const v = props.value
  return v === '' || v === undefined || v === null ? null : v
})

const naiveOptions = computed(() =>
  props.options
    .filter((o) => o && o.value !== '' && o.value !== null && o.value !== undefined)
    .map((o) => ({ label: String(o.label ?? o.value), value: o.value })),
)

function onUpdate(value) {
  emit('update:value', value === null || value === undefined ? '' : value)
}

function onFallback(event) {
  emit('update:value', event.target.value)
}
</script>
