<template>
  <GCard :title="t('tab_events')">
    <p class="dbc-hint dbc-cardhint">{{ t('events_hint') }}</p>
    <div class="dbc-row">
      <label class="dbc-switch">
        <GSwitch v-model:value="draft.enabled" size="small" />
        <span>{{ t('enabled_feature') }}</span>
      </label>
      <label class="dbc-field dbc-narrow">
        <span>{{ t('events_poll_ms') }}</span>
        <input v-model.number="draft.pollMs" type="number" min="1000" class="dbc-input" :aria-label="t('events_poll_ms')" />
      </label>
      <label class="dbc-field dbc-narrow">
        <span>{{ t('grace_hours') }}</span>
        <input v-model.number="draft.graceHours" type="number" min="0" class="dbc-input" :aria-label="t('grace_hours')" />
      </label>
    </div>

    <div v-for="(ev, index) in draft.events" :key="index" class="dbc-subcard">
      <div class="dbc-row">
        <label class="dbc-field">
          <span>{{ t('event_at') }}</span>
          <input v-model="ev.at" type="datetime-local" step="1" class="dbc-input" :aria-label="t('event_at')" />
        </label>
        <div class="dbc-field">
          <span>{{ t('event_channels') }}</span>
          <ChipPicker
            v-model="ev.channels"
            :options="channelOptions"
            :manual="!channelOptions.length"
            :manual-placeholder="t('no_meta_channels')"
            :placeholder="t('pick_channel')"
          />
        </div>
        <div class="dbc-actions">
          <GButton color="red" size="small" @click="draft.events.splice(index, 1)">{{ t('remove') }}</GButton>
        </div>
      </div>
      <label class="dbc-field" style="margin-top: 10px">
        <span>{{ t('event_content') }}</span>
        <GInput v-model:value="ev.content" type="textarea" :autosize="{ minRows: 2, maxRows: 8 }" :aria-label="t('event_content')" />
      </label>
    </div>
    <p v-if="!draft.events.length" class="dbc-hint">{{ t('no_events') }}</p>

    <div class="dbc-actions" style="margin-top: 12px">
      <GButton color="white" size="small" @click="draft.events.push(newEventDraft())">{{ t('add_event') }}</GButton>
      <GButton color="green" size="small" @click="save">{{ t('save') }}</GButton>
    </div>
  </GCard>
</template>

<script setup>
import { ref, watch } from 'vue'
import { GCard, GInput, GSwitch } from '@gameap/ui'
import ChipPicker from './ChipPicker.vue'
import { t } from './i18n.js'
import { newEventDraft, normalizeEvent, serializeEvent } from './models.js'

const props = defineProps({
  event: { type: Object, default: () => ({}) },
  channelOptions: { type: Array, default: () => [] },
})
const emit = defineEmits(['save'])

const draft = ref(normalizeEvent({}))

function reset() {
  draft.value = normalizeEvent(props.event)
}

watch(() => props.event, reset, { immediate: true })

function save() {
  emit('save', serializeEvent(draft.value))
}
</script>
