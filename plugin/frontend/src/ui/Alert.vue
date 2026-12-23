<template>
  <component
    :is="ui.NAlert"
    v-if="ui.NAlert"
    class="dbc-alert"
    :type="type"
    :bordered="false"
    :show-icon="true"
    :closable="false"
  >
    <slot>{{ text }}</slot>
  </component>
  <p v-else :class="type === 'error' ? 'dbc-error' : type === 'warning' ? 'dbc-warn' : 'dbc-ok'">
    <slot>{{ text }}</slot>
  </p>
</template>

<script setup>
import { naive } from './naive.js'

// Banner backed by the panel's NAlert (success/error/warning/info).
defineProps({
  type: { type: String, default: 'info' },
  text: { type: String, default: '' },
})

const ui = naive()
</script>
