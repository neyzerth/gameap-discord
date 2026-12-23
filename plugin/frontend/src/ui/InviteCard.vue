<template>
  <GCard :title="t('invite_title')">
    <p class="dbc-hint dbc-cardhint">{{ t('invite_hint') }}</p>
    <template v-if="url">
      <div class="dbc-code-wrap">
        <code class="dbc-code" data-invite-url>{{ url }}</code>
      </div>
      <div class="dbc-actions" style="margin-top: 10px">
        <GButton color="white" size="small" @click="copy">
          <GIcon name="copy" class="dbc-btn-icon" />
          {{ t('invite_copy') }}
        </GButton>
        <GButton color="blue" size="small" @click="open">
          <GIcon name="plus" class="dbc-btn-icon" />
          {{ t('invite_open') }}
        </GButton>
      </div>
      <Alert
        v-if="copyState"
        class="dbc-inline-alert"
        :type="copyState.ok ? 'success' : 'error'"
        :text="copyState.ok ? t('invite_copied') : t('copy_error')"
      />
    </template>
    <p v-else class="dbc-hint">{{ t('invite_needs_bot') }}</p>
  </GCard>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { GCard, GIcon } from '@gameap/ui'
import Alert from './Alert.vue'
import { buildInviteUrl } from '../invite.js'
import { t } from '../i18n.js'

const props = defineProps({ appId: { type: String, default: '' } })

const url = computed(() => buildInviteUrl(props.appId))
const copyState = ref(null)

watch(
  () => props.appId,
  () => {
    copyState.value = null
  },
)

async function copy() {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url.value)
    } else {
      const area = document.createElement('textarea')
      area.value = url.value
      area.style.position = 'fixed'
      area.style.opacity = '0'
      document.body.appendChild(area)
      area.select()
      const ok = document.execCommand('copy')
      document.body.removeChild(area)
      if (!ok) throw new Error('copy failed')
    }
    copyState.value = { ok: true }
  } catch {
    copyState.value = { ok: false }
  }
}

function open() {
  window.open(url.value, '_blank', 'noopener,noreferrer')
}
</script>
