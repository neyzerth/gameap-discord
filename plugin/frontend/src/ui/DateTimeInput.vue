<template>
  <component
    :is="ui.NDatePicker"
    v-if="ui.NDatePicker"
    class="dbc-ndate"
    type="datetime"
    :formatted-value="model"
    format="yyyy-MM-dd HH:mm:ss"
    value-format="yyyy-MM-dd HH:mm:ss"
    :clearable="clearable"
    :disabled="disabled"
    :size="size"
    data-dbc-date
    @update:formatted-value="onUpdate"
  />
  <input
    v-else
    class="dbc-input"
    type="datetime-local"
    step="1"
    :value="value ?? ''"
    :disabled="disabled"
    data-dbc-date
    @input="onFallback"
  />
</template>

<script setup>
import { computed } from 'vue'
import { naive } from './naive.js'

// Date/time picker backed by the panel's NDatePicker (type="datetime").
// The model is an ISO-like local string without zone: "YYYY-MM-DDTHH:mm:ss"
// (the format <input type="datetime-local"> produced); naive works with spaces.
const props = defineProps({
  value: { type: String, default: '' },
  clearable: { type: Boolean, default: true },
  disabled: { type: Boolean, default: false },
  size: { type: String, default: 'small' },
})
const emit = defineEmits(['update:value'])

const ui = naive()

const model = computed(() => {
  const v = String(props.value ?? '').trim()
  if (!v) return null
  const normalized = v.replace('T', ' ').slice(0, 19)
  return normalized.length === 16 ? `${normalized}:00` : normalized
})

function onUpdate(value) {
  const text = value == null ? '' : String(value).trim()
  if (!text) {
    emit('update:value', '')
    return
  }
  const withSeconds = text.length === 16 ? `${text}:00` : text
  emit('update:value', withSeconds.replace(' ', 'T').slice(0, 19))
}

function onFallback(event) {
  emit('update:value', event.target.value)
}
</script>
