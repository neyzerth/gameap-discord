<template>
  <component
    :is="ui.NFormItem"
    v-if="ui.NFormItem"
    class="dbc-nfield"
    :class="fieldClass"
    :label="label"
    :feedback="feedback"
    :validation-status="error ? 'error' : undefined"
    :show-feedback="Boolean(feedback) || Boolean(error)"
    label-placement="top"
    size="small"
  >
    <slot />
  </component>
  <label v-else class="dbc-field" :class="fieldClass">
    <span>{{ label }}</span>
    <slot />
  </label>
</template>

<script setup>
import { computed } from 'vue'
import { naive } from './naive.js'

// Form field with the panel's NFormItem label/feedback treatment.
const props = defineProps({
  label: { type: String, default: '' },
  error: { type: String, default: '' },
  feedback: { type: String, default: '' },
  narrow: { type: Boolean, default: false },
  block: { type: Boolean, default: false },
})

const ui = naive()
const fieldClass = computed(() => ({ 'dbc-narrow': props.narrow, 'dbc-block': props.block }))
</script>
