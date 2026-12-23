<template>
  <GCard :title="t('tab_events')">
    <p class="dbc-hint dbc-cardhint">{{ t('events_hint') }}</p>
    <div class="dbc-row">
      <label class="dbc-switch">
        <GSwitch v-model:value="draft.enabled" size="small" />
        <span>{{ t('enabled_feature') }}</span>
      </label>
      <Field :label="t('events_poll_ms')" narrow>
        <NumberInput v-model:value="draft.pollMs" :min="1000" />
      </Field>
      <Field :label="t('grace_hours')" narrow>
        <NumberInput v-model:value="draft.graceHours" :min="0" />
      </Field>
    </div>

    <div v-for="(ev, index) in draft.events" :key="index" class="dbc-subcard">
      <div class="dbc-row">
        <Field :label="t('event_at')">
          <DateTimeInput v-model:value="ev.at" />
        </Field>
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
          <GButton color="red" size="small" @click="draft.events.splice(index, 1)">
            <GIcon name="trash" class="dbc-btn-icon" />
            {{ t('remove') }}
          </GButton>
        </div>
      </div>
      <Field :label="t('event_content')" block>
        <GInput v-model:value="ev.content" type="textarea" :autosize="{ minRows: 2, maxRows: 8 }" :aria-label="t('event_content')" />
      </Field>
    </div>
    <GEmpty v-if="!draft.events.length" :description="t('no_events')" />

    <div class="dbc-actions" style="margin-top: 12px">
      <GButton color="white" size="small" @click="draft.events.push(newEventDraft())">
        <GIcon name="plus" class="dbc-btn-icon" />
        {{ t('add_event') }}
      </GButton>
      <GButton color="green" size="small" @click="save">
        <GIcon name="save" class="dbc-btn-icon" />
        {{ t('save') }}
      </GButton>
    </div>
  </GCard>
</template>

<script setup>
import { ref, watch } from 'vue'
import { GCard, GEmpty, GIcon, GInput, GSwitch } from '@gameap/ui'
import ChipPicker from './ChipPicker.vue'
import Field from './ui/Field.vue'
import NumberInput from './ui/NumberInput.vue'
import DateTimeInput from './ui/DateTimeInput.vue'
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
