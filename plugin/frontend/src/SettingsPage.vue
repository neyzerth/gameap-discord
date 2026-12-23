<template>
  <div class="dbc-page">
    <div class="dbc-head">
      <h2>{{ t('title') }}</h2>
      <p class="dbc-hint">{{ t('intro') }}</p>
    </div>

    <p v-if="loading" class="dbc-hint">{{ t('loading') }}</p>
    <Alert v-else-if="loadError" type="error" :text="t('load_error')" />

    <template v-else>
      <div class="dbc-statusline">
        <GStatusBadge :color="seeded ? 'green' : 'orange'" :text="seeded ? t('seeded_yes') : t('seeded_no')" />
        <span class="dbc-muted">{{ t('revision') }}: {{ revision }}</span>
      </div>
      <p v-if="!seeded" class="dbc-hint">{{ t('not_seeded_hint') }}</p>

      <!-- Bot status header (all tabs) -->
      <div class="dbc-botbar">
        <div class="dbc-statusline">
          <GStatusBadge
            :color="presenceOnline ? 'green' : 'orange'"
            :text="presenceOnline ? t('status_online') : t('status_offline')"
          />
          <span v-if="presence" class="dbc-muted">
            {{ t('status_bot_version') }}: {{ presence.version || t('status_unknown') }}<template v-if="presence.app?.tag"> · {{ presence.app.tag }}</template>
          </span>
          <span v-if="presence && presence.appliedRevision === revision" class="dbc-muted">
            {{ fmt('status_bot_up_to_date', { rev: revision }) }}
          </span>
          <span v-else-if="presence" class="dbc-muted">
            {{ fmt('status_pending', { rev: presence.appliedRevision ?? t('status_unknown') }) }}
          </span>
          <span v-else class="dbc-muted">{{ t('status_waiting') }}</span>
        </div>
        <div class="dbc-actions">
          <GButton
            v-if="presence && presence.appliedRevision !== revision"
            color="black"
            size="small"
            :loading="applying"
            @click="applyNow"
          >
            <GIcon v-if="!applying" name="sync" class="dbc-btn-icon" />
            {{ t('apply_now') }}
          </GButton>
          <GButton color="white" size="small" @click="openTestForm">{{ t('send_test_message') }}</GButton>
        </div>
        <Alert
          v-if="versionMismatch"
          type="warning"
          :text="fmt('status_version_warning', { bot: presence.version, plugin: status.plugin.version })"
        />
      </div>

      <component
        :is="naiveUI.NTabs"
        v-if="naiveUI.NTabs"
        :value="tab"
        type="line"
        animated
        class="dbc-ntabs"
        @update:value="selectTab"
      >
        <component :is="naiveUI.NTabPane" v-for="item in tabs" :key="item" :name="item" :tab="t('tab_' + item)" />
      </component>
      <nav v-else class="dbc-tabs">
        <button
          v-for="item in tabs"
          :key="item"
          type="button"
          :class="['dbc-tab', { active: tab === item }]"
          @click="selectTab(item)"
        >
          {{ t('tab_' + item) }}
        </button>
      </nav>

      <Alert v-if="message" :type="messageKind === 'error' ? 'error' : 'success'" :text="message" />

      <!-- Inicio -->
      <section v-if="tab === 'inicio'" class="dbc-section">
        <OnboardingWizard
          v-if="showWizard"
          ref="wizardRef"
          :config="configObject"
          :status="status"
          :discord="discord"
          :panel-servers="panelServers"
          @refresh="refresh"
        />
        <template v-else>
          <GCard :title="t('bot_status_title')">
            <div class="dbc-kv">
              <div>
                <span class="dbc-muted">{{ t('status_bot_version') }}</span>
                <span class="dbc-kv-value">{{ presence?.version || t('status_unknown') }}</span>
              </div>
              <div>
                <span class="dbc-muted">{{ t('status_bot_tag') }}</span>
                <span class="dbc-kv-value">{{ presence?.app?.tag || t('status_unknown') }}</span>
              </div>
              <div>
                <span class="dbc-muted">{{ t('status_app_id') }}</span>
                <span class="dbc-kv-value">{{ presence?.app?.id || t('status_unknown') }}</span>
              </div>
              <div>
                <span class="dbc-muted">{{ t('status_guilds') }}</span>
                <span class="dbc-kv-value">{{ presence?.guilds?.length ?? 0 }}</span>
              </div>
              <div>
                <span class="dbc-muted">{{ t('status_latency') }}</span>
                <span class="dbc-kv-value">{{ latencyText }}</span>
              </div>
              <div>
                <span class="dbc-muted">{{ t('status_applied_revision') }}</span>
                <span class="dbc-kv-value">{{ presence?.appliedRevision ?? t('status_unknown') }}</span>
              </div>
              <div>
                <span class="dbc-muted">{{ t('status_started_at') }}</span>
                <span class="dbc-kv-value">{{ startedAtText }}</span>
              </div>
            </div>
          </GCard>

          <GCard ref="quickActionsCard" :title="t('quick_actions')">
            <p class="dbc-label">{{ t('messages_section') }}</p>
            <div class="dbc-row">
              <label class="dbc-field">
                <span>{{ t('message_channel') }}</span>
                <Select
                  v-if="channelOptions.length"
                  v-model:value="quickChannel"
                  :options="channelOptions"
                  :placeholder="t('channel_choose')"
                />
                <GInput
                  v-else
                  v-model:value="quickChannel"
                  size="small"
                  placeholder="123456789012345678"
                  :aria-label="t('message_channel')"
                />
              </label>
              <label class="dbc-field">
                <span>{{ t('message_title') }}</span>
                <GInput v-model:value="quickTitle" size="small" :aria-label="t('message_title')" />
              </label>
              <label class="dbc-field" style="grid-column: 1 / -1">
                <span>{{ t('message_text') }}</span>
                <GInput
                  v-model:value="quickText"
                  type="textarea"
                  :autosize="{ minRows: 2, maxRows: 6 }"
                  :aria-label="t('message_text')"
                />
              </label>
            </div>
            <div class="dbc-actions" style="margin-top: 10px">
              <GButton
                color="blue"
                size="small"
                :disabled="!quickChannel || (!quickTitle.trim() && !quickText.trim())"
                :loading="quickBusy"
                @click="sendQuickMessage"
              >
                <GIcon v-if="!quickBusy" name="sync" class="dbc-btn-icon" />
                {{ t('send_message') }}
              </GButton>
            </div>
            <div class="dbc-actions" style="margin-top: 10px">
              <GButton color="white" size="small" @click="applyNow">{{ t('apply_now') }}</GButton>
              <GButton color="white" size="small" @click="reregisterCommands">
                <GIcon name="refresh" class="dbc-btn-icon" />
                {{ t('reregister_commands') }}
              </GButton>
              <GButton color="white" size="small" @click="runOnboardingAgain">{{ t('run_onboarding_again') }}</GButton>
            </div>
          </GCard>
        </template>
      </section>

      <!-- Servers -->
      <section v-if="tab === 'servers'" class="dbc-section">
        <p class="dbc-hint">{{ t('servers_hint') }}</p>
        <InviteCard :app-id="String(presence?.app?.id ?? '')" />
        <GEmpty v-if="!serverEntries.length" :description="t('no_servers')" />

        <GCard v-for="entry in serverEntries" :key="entry.id" :title="serverTitle(entry)">
          <div class="dbc-row">
            <label class="dbc-field">
              <span>{{ t('alias') }}</span>
              <GInput v-model:value="entry.draft.alias" size="small" :aria-label="t('alias')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('label') }}</span>
              <GInput v-model:value="entry.draft.label" size="small" :aria-label="t('label')" />
            </label>
            <label class="dbc-field dbc-narrow">
              <span>{{ t('emoji') }}</span>
              <GInput v-model:value="entry.draft.emoji" size="small" :aria-label="t('emoji')" />
            </label>
            <label class="dbc-field">
              <span>{{ t('log_path') }}</span>
              <GInput
                v-model:value="entry.draft.logPath"
                size="small"
                placeholder="/gameap/<dir>/logs/latest.log"
                :aria-label="t('log_path')"
              />
            </label>
            <label class="dbc-switch">
              <GSwitch v-model:value="entry.draft.announce" size="small" />
              <span>{{ t('announce') }}</span>
            </label>
            <label class="dbc-switch">
              <GSwitch v-model:value="entry.draft.pluginNotices" size="small" />
              <span>{{ t('plugin_notices') }}</span>
            </label>
          </div>
          <p class="dbc-hint dbc-cardhint">{{ t('log_path_hint') }}</p>
          <div class="dbc-actions" style="margin-top: 10px">
            <GButton color="red" size="small" @click="removeServer(entry.id)">{{ t('remove') }}</GButton>
          </div>
        </GCard>

        <div class="dbc-actions">
          <template v-if="panelServerChoices.length">
            <Select
              v-model:value="addServerId"
              class="dbc-select-wide"
              :options="panelServerChoices"
              :placeholder="t('pick_server')"
            />
          </template>
          <template v-else>
            <GInput v-model:value="addServerId" size="small" placeholder="9" :aria-label="t('server_id')" />
            <span class="dbc-hint">{{ t('panel_list_unavailable') }}</span>
          </template>
          <GButton color="white" size="small" :disabled="!addServerId" @click="addServer">
            <GIcon name="plus" class="dbc-btn-icon" />
            {{ t('add_server') }}
          </GButton>
          <GButton color="green" size="small" :loading="saving" @click="saveServers">
            <GIcon v-if="!saving" name="save" class="dbc-btn-icon" />
            {{ t('save') }}
          </GButton>
        </div>
      </section>

      <!-- Guilds -->
      <section v-if="tab === 'guilds'" class="dbc-section">
        <p class="dbc-hint">{{ t('guilds_hint') }}</p>

        <GCard :title="t('defaults')">
          <GuildFields
            :guild="guildsDraft.defaults"
            guild-id=""
            :discord="discord"
            :server-options="serverOptions"
            :command-names="builtinCommands"
          />
        </GCard>

        <GEmpty v-if="!guildEntries.length" :description="t('no_guilds')" />
        <GCard v-for="g in guildEntries" :key="g.id" :title="guildTitle(g.id)">
          <p class="dbc-muted dbc-idline">{{ t('guild_id') }}: {{ g.id }}</p>
          <GuildFields
            :guild="g.draft"
            :guild-id="g.id"
            :discord="discord"
            :server-options="serverOptions"
            :command-names="commandNamesFor(g.id)"
          />
          <div class="dbc-actions" style="margin-top: 10px">
            <GButton color="red" size="small" @click="removeGuild(g.id)">{{ t('remove') }}</GButton>
          </div>
        </GCard>

        <div class="dbc-actions">
          <template v-if="unconfiguredGuildChoices.length">
            <Select
              v-model:value="newGuildId"
              class="dbc-select-wide"
              :options="unconfiguredGuildChoices"
              :placeholder="t('pick_guild')"
            />
          </template>
          <template v-else>
            <GInput v-model:value="newGuildId" size="small" placeholder="123456789012345678" :aria-label="t('guild_id')" />
          </template>
          <GButton color="white" size="small" :disabled="!newGuildId" @click="addGuild">
            <GIcon name="plus" class="dbc-btn-icon" />
            {{ t('add_guild') }}
          </GButton>
          <GButton color="green" size="small" :loading="saving" @click="saveGuilds">
            <GIcon v-if="!saving" name="save" class="dbc-btn-icon" />
            {{ t('save') }}
          </GButton>
        </div>
      </section>

      <!-- Notices -->
      <section v-if="tab === 'notices'" class="dbc-section">
        <p class="dbc-hint">{{ t('notices_hint') }}</p>
        <GCard :title="t('lifecycle_title')">
          <p class="dbc-hint dbc-cardhint">{{ t('lifecycle_hint') }}</p>
          <div class="dbc-switches">
            <label class="dbc-switch">
              <GSwitch v-model:value="lifecycleDraft.start" size="small" />
              <span>{{ t('lifecycle_start') }}</span>
            </label>
            <label class="dbc-switch">
              <GSwitch v-model:value="lifecycleDraft.stop" size="small" />
              <span>{{ t('lifecycle_stop') }}</span>
            </label>
            <label class="dbc-switch">
              <GSwitch v-model:value="lifecycleDraft.restart" size="small" />
              <span>{{ t('lifecycle_restart') }}</span>
            </label>
          </div>
        </GCard>
        <GCard :title="t('notices_sources')">
          <GEmpty v-if="!noticesDraft.length" :description="t('notices_no_sources')" />
          <div v-for="(row, index) in noticesDraft" :key="row.id" class="dbc-line">
            <span class="dbc-label">{{ row.id }}</span>
            <label class="dbc-switch">
              <GSwitch v-model:value="row.enabled" size="small" />
              <span>{{ t('enabled') }}</span>
            </label>
            <GButton color="red" size="small" @click="noticesDraft.splice(index, 1)">{{ t('remove') }}</GButton>
          </div>
          <div class="dbc-line" style="margin-top: 10px">
            <GInput
              v-model:value="newNoticeSource"
              size="small"
              :aria-label="t('notices_plugin_id')"
              :placeholder="t('notices_plugin_id')"
            />
            <GButton color="white" size="small" :disabled="!newNoticeSource" @click="addNoticeSource">
              {{ t('notices_add_source') }}
            </GButton>
          </div>
          <div class="dbc-actions" style="margin-top: 10px">
            <GButton color="green" size="small" :loading="saving" @click="saveNotices">
              <GIcon v-if="!saving" name="save" class="dbc-btn-icon" />
              {{ t('save') }}
            </GButton>
          </div>
        </GCard>
      </section>

      <!-- Events -->
      <section v-if="tab === 'events'" class="dbc-section">
        <EventsEditor
          :event="sections.event"
          :channel-options="channelOptions"
          @save="(value) => saveSection('event', value)"
        />
      </section>

      <!-- Commands -->
      <section v-if="tab === 'commands'" class="dbc-section">
        <CommandsEditor
          :commands="sections.commands"
          :server-options="serverOptions"
          :guild-options="commandGuildOptions"
          @save="(value) => saveSection('commands', value)"
        />
      </section>

      <!-- Bot -->
      <section v-if="tab === 'bot'" class="dbc-section">
        <GCard :title="t('bot_status_title')">
          <div class="dbc-kv">
            <div>
              <span class="dbc-muted">{{ t('status_bot_version') }}</span>
              <span class="dbc-kv-value">{{ presence?.version || t('status_unknown') }}</span>
            </div>
            <div>
              <span class="dbc-muted">{{ t('status_bot_tag') }}</span>
              <span class="dbc-kv-value">{{ presence?.app?.tag || t('status_unknown') }}</span>
            </div>
            <div>
              <span class="dbc-muted">{{ t('status_app_id') }}</span>
              <span class="dbc-kv-value">{{ presence?.app?.id || t('status_unknown') }}</span>
            </div>
            <div>
              <span class="dbc-muted">{{ t('status_guilds') }}</span>
              <span class="dbc-kv-value">{{ presence?.guilds?.length ?? 0 }}</span>
            </div>
            <div>
              <span class="dbc-muted">{{ t('status_latency') }}</span>
              <span class="dbc-kv-value">{{ latencyText }}</span>
            </div>
            <div>
              <span class="dbc-muted">{{ t('status_applied_revision') }}</span>
              <span class="dbc-kv-value">{{ presence?.appliedRevision ?? t('status_unknown') }}</span>
            </div>
            <div>
              <span class="dbc-muted">{{ t('status_started_at') }}</span>
              <span class="dbc-kv-value">{{ startedAtText }}</span>
            </div>
          </div>
        </GCard>

        <GCard ref="bridgeCard" :title="t('tab_bridge')">
          <div class="dbc-row">
            <label class="dbc-field">
              <span>{{ t('bridge_token') }}</span>
              <GInput :value="bridge.token" readonly size="small" :aria-label="t('bridge_token')" />
            </label>
            <div class="dbc-actions">
              <GButton color="white" size="small" @click="copyToken">
                <GIcon name="copy" class="dbc-btn-icon" />
                {{ t('copy') }}
              </GButton>
              <GButton color="orange" size="small" @click="rotate">
                <GIcon name="sync" class="dbc-btn-icon" />
                {{ t('rotate') }}
              </GButton>
            </div>
          </div>
          <p class="dbc-hint" style="margin-top: 10px">{{ t('bridge_hint') }}</p>
          <p class="dbc-hint" style="margin-top: 6px">{{ t('bridge_howto') }}</p>
          <p class="dbc-hint" style="margin-top: 6px">{{ t('bridge_uses') }}</p>
        </GCard>

        <GCard :title="t('actions_title')">
          <div class="dbc-actions" style="margin-bottom: 10px">
            <GButton color="white" size="small" :loading="refreshing" @click="loadStatus">
              <GIcon v-if="!refreshing" name="refresh" class="dbc-btn-icon" />
              {{ t('actions_refresh') }}
            </GButton>
          </div>
          <GDataTable
            v-if="actionRows.length"
            class="dbc-actions-table"
            :columns="actionColumns"
            :data="actionRows"
            :row-key="(row) => row.id"
            :single-line="false"
            :bordered="false"
            :scroll-x="680"
          />
          <GEmpty v-else :description="t('actions_empty')" />
        </GCard>
      </section>
    </template>
  </div>
</template>

<script setup>
import { computed, h, nextTick, onMounted, onUnmounted, reactive, ref } from 'vue'
import { GCard, GDataTable, GEmpty, GIcon, GInput, GStatusBadge, GSwitch } from '@gameap/ui'
import Alert from './ui/Alert.vue'
import InviteCard from './ui/InviteCard.vue'
import Select from './ui/Select.vue'
import { naive } from './ui/naive.js'
import CommandsEditor from './CommandsEditor.vue'
import EventsEditor from './EventsEditor.vue'
import GuildFields from './GuildFields.vue'
import OnboardingWizard from './OnboardingWizard.vue'
import {
  getBridge, getConfig, getPanelServers, getStatus, postAction, putOnboarding, putSection, rotateBridge,
} from './api.js'
import { fmt, t } from './i18n.js'
import {
  allChannelOptions, buildGuildsSection, guildDraftOf, guildLabel, newGuildDraft,
} from './models.js'

const naiveUI = naive()
const tabs = ['inicio', 'servers', 'guilds', 'notices', 'events', 'commands', 'bot']
const BUILTIN_COMMANDS = ['servers', 'status', 'start', 'stop', 'restart', 'players', 'rcon', 'help']

const tab = ref('inicio')
const loading = ref(true)
const loadError = ref(false)
const message = ref('')
const messageKind = ref('hint')
const saving = ref(false)
const applying = ref(false)
const refreshing = ref(false)

const revision = ref(0)
const seeded = ref(false)
const minBotVersion = ref('')
const sections = ref({
  servers: {},
  guilds: { defaults: {}, guilds: {} },
  commands: { guilds: {} },
  event: {},
  notices: { sources: {}, lifecycle: { start: true, stop: true, restart: true } },
})
const discordConfig = ref({ guilds: {} })
const panelServers = ref([])
const presence = ref(null)
const status = ref({
  presence: null,
  inbox: { nextId: 0, items: [] },
  onboarding: {},
  plugin: null,
})
const statusError = ref(false)
const statusTick = ref(0)

const serversDraft = ref({})
const addServerId = ref('')
const guildsDraft = ref({ defaults: newGuildDraft(), guilds: {} })
const newGuildId = ref('')
const noticesDraft = ref([])
const lifecycleDraft = reactive({ start: true, stop: true, restart: true })
const newNoticeSource = ref('')
const bridge = reactive({ token: '' })
const bridgeCard = ref(null)
const wizardRef = ref(null)
const quickActionsCard = ref(null)

const quickChannel = ref('')
const quickTitle = ref('')
const quickText = ref('')
const quickBusy = ref(false)

// --- labels & helpers ---------------------------------------------------------------

function serverDraftLabel(id) {
  const key = String(id)
  const draft = serversDraft.value[key]
  if (draft && (draft.label?.trim() || draft.alias?.trim())) return draft.label?.trim() || draft.alias?.trim()
  const panel = panelServers.value.find((s) => s.id === key)
  return panel?.name || `#${key}`
}

function guildDisplay(guildId) {
  return guildLabel(discord.value, guildId)
}

function guildTitle(guildId) {
  const meta = discord.value?.guilds?.[String(guildId)]
  return meta?.name ? meta.name : `Guild ${guildId}`
}

function toUnixSeconds(value) {
  const n = Number(value)
  if (!Number.isFinite(n)) return NaN
  return n > 1e12 ? n / 1000 : n
}

function formatTime(value) {
  const sec = toUnixSeconds(value)
  if (!Number.isFinite(sec) || sec <= 0) return t('status_unknown')
  return new Date(sec * 1000).toLocaleString()
}

// --- status header ------------------------------------------------------------------

const presenceOnline = computed(() => {
  const p = presence.value
  if (!p) return false
  // read the tick so the freshness re-evaluates on each status refresh
  void statusTick.value
  const at = toUnixSeconds(p.at)
  if (!Number.isFinite(at)) return false
  return Date.now() / 1000 - at < 75
})

const versionMismatch = computed(() => {
  const p = presence.value
  const pluginVersion = status.value?.plugin?.version
  return Boolean(p && pluginVersion && String(p.version ?? '') !== String(pluginVersion))
})

const showWizard = computed(
  () => seeded.value !== true || !presence.value || (!status.value?.onboarding?.doneAt && !status.value?.onboarding?.skippedAt),
)

const latencyText = computed(() =>
  presence.value?.latencyMs != null ? `${presence.value.latencyMs} ms` : t('status_unknown'),
)

const startedAtText = computed(() =>
  presence.value?.startedAt != null ? formatTime(presence.value.startedAt) : t('status_unknown'),
)

const discord = computed(() => {
  const guilds = {}
  for (const [id, meta] of Object.entries(discordConfig.value?.guilds ?? {})) {
    guilds[id] = {
      name: meta?.name ?? '',
      channels: (meta?.channels ?? []).map((c) => ({ id: String(c.id), name: c.name ?? '' })),
      roles: (meta?.roles ?? []).map((r) => ({ id: String(r.id), name: r.name ?? '' })),
    }
  }
  for (const g of presence.value?.guilds ?? []) {
    const id = String(g.id)
    const existing = guilds[id]
    guilds[id] = {
      name: g.name || existing?.name || '',
      channels: (g.channels?.length ? g.channels : existing?.channels ?? []).map((c) => ({
        id: String(c.id),
        name: c.name ?? '',
      })),
      roles: (g.roles?.length ? g.roles : existing?.roles ?? []).map((r) => ({
        id: String(r.id),
        name: r.name ?? '',
      })),
    }
  }
  return { guilds }
})

const configObject = computed(() => ({
  revision: revision.value,
  seeded: seeded.value,
  minBotVersion: minBotVersion.value,
  sections: sections.value,
  discord: discord.value,
  presence: presence.value,
}))

// --- computed -----------------------------------------------------------------------

const serverEntries = computed(() =>
  Object.entries(serversDraft.value).map(([id, draft]) => ({
    id,
    draft,
    panel: panelServers.value.find((s) => s.id === String(id)) ?? null,
  })),
)

function serverTitle(entry) {
  const parts = [`#${entry.id}`]
  if (entry.panel?.name) parts.push(entry.panel.name)
  if (entry.panel?.game) parts.push(entry.panel.game)
  return parts.join(' · ')
}

const serverOptions = computed(() =>
  Object.keys(serversDraft.value).map((id) => ({
    value: id,
    label: `${serverDraftLabel(id)} (#${id})`,
  })),
)

const panelServerChoices = computed(() =>
  panelServers.value
    .filter((s) => !(s.id in serversDraft.value))
    .map((s) => ({ value: s.id, label: `${s.name} (#${s.id}${s.game ? ' · ' + s.game : ''})` })),
)

const guildEntries = computed(() =>
  Object.entries(guildsDraft.value.guilds)
    .map(([id, draft]) => ({ id, draft }))
    .sort((a, b) => guildDisplay(a.id).localeCompare(guildDisplay(b.id))),
)

const knownGuildIds = computed(() => {
  const ids = new Set([
    ...Object.keys(guildsDraft.value.guilds),
    ...Object.keys(discord.value.guilds ?? {}),
    ...Object.keys(sections.value.commands?.guilds ?? {}),
  ])
  return [...ids].filter(Boolean)
})

const unconfiguredGuildChoices = computed(() =>
  Object.keys(discord.value.guilds ?? {})
    .filter((id) => !(id in guildsDraft.value.guilds))
    .map((id) => ({ value: id, label: guildDisplay(id) })),
)

const channelOptions = computed(() => allChannelOptions(discord.value))

function commandNamesFor(guildId) {
  const custom = Object.keys(sections.value.commands?.guilds?.[guildId] ?? {})
  return [...new Set([...BUILTIN_COMMANDS, ...custom])]
}

const commandGuildOptions = computed(() =>
  knownGuildIds.value.map((id) => ({ value: id, label: guildDisplay(id) })),
)

function actionDetail(item) {
  if (item?.error) return String(item.error)
  const result = item?.result
  if (result == null) return ''
  if (typeof result === 'string') return result
  try {
    const text = JSON.stringify(result)
    return text && text !== '{}' ? text : ''
  } catch {
    return ''
  }
}

const actionRows = computed(() => {
  const items = status.value?.inbox?.items ?? []
  const known = ['send_message', 'sync_now', 'reregister_commands']
  return [...items].reverse().map((item) => {
    const kind = String(item?.kind ?? '')
    const st = String(item?.status ?? '')
    const color = st === 'done' ? 'green' : st === 'failed' ? 'red' : 'orange'
    return {
      id: item?.id,
      timeText: formatTime(item?.createdAt),
      kindLabel: known.includes(kind) ? t(`action_${kind}`) : kind,
      statusLabel: ['queued', 'done', 'failed'].includes(st) ? t(`action_${st}`) : st,
      color,
      detail: actionDetail(item),
    }
  })
})

const actionColumns = computed(() => [
  { title: t('action_time'), key: 'timeText', width: 170 },
  { title: t('action_kind'), key: 'kindLabel', width: 170 },
  {
    title: t('action_status'),
    key: 'statusLabel',
    width: 130,
    render: (row) => h(GStatusBadge, { color: row.color, text: row.statusLabel }),
  },
  {
    title: t('action_detail'),
    key: 'detail',
    render: (row) => h('span', { class: 'dbc-action-detail' }, row.detail || '—'),
  },
])

// --- load / save --------------------------------------------------------------------

function resetDrafts() {
  const nextServers = {}
  for (const [id, raw] of Object.entries(sections.value.servers ?? {})) {
    nextServers[id] = {
      alias: String(raw?.alias ?? ''),
      label: String(raw?.label ?? ''),
      emoji: String(raw?.emoji ?? ''),
      logPath: String(raw?.logPath ?? ''),
      announce: raw?.announce === true,
      pluginNotices: raw?.pluginNotices === true,
    }
  }
  serversDraft.value = nextServers

  const root = sections.value.guilds ?? {}
  const guilds = {}
  for (const [id, raw] of Object.entries(root.guilds ?? {})) {
    guilds[id] = guildDraftOf(raw)
  }
  guildsDraft.value = { defaults: guildDraftOf(root.defaults ?? {}), guilds }

  const sources = sections.value.notices?.sources ?? {}
  // The plugin's own source (lifecycle notices) is managed with the switches,
  // never as an editable row.
  noticesDraft.value = Object.entries(sources)
    .filter(([id]) => id !== 'discordconfig')
    .map(([id, entry]) => ({
      id,
      enabled: entry?.enabled === true,
      raw: entry && typeof entry === 'object' ? { ...entry } : {},
    }))
  const life = sections.value.notices?.lifecycle ?? {}
  lifecycleDraft.start = life.start !== false
  lifecycleDraft.stop = life.stop !== false
  lifecycleDraft.restart = life.restart !== false
}

let statusBusy = false

async function loadStatus() {
  if (statusBusy) return
  statusBusy = true
  refreshing.value = true
  try {
    const data = await getStatus()
    status.value = {
      presence: data?.presence ?? null,
      inbox: data?.inbox ?? { nextId: 0, items: [] },
      onboarding: data?.onboarding ?? {},
      plugin: data?.plugin ?? null,
    }
    presence.value = data?.presence ?? null
    statusError.value = false
  } catch (err) {
    console.error('discordconfig: cannot load the bot status', err)
    statusError.value = true
  } finally {
    statusBusy = false
    refreshing.value = false
    statusTick.value += 1
  }
}

async function load(silent = false) {
  if (!silent) loading.value = true
  loadError.value = false
  try {
    const data = await getConfig()
    revision.value = data.revision ?? 0
    seeded.value = Boolean(data.seeded)
    minBotVersion.value = data.minBotVersion ?? ''
    sections.value = {
      servers: data.sections?.servers ?? {},
      guilds: data.sections?.guilds ?? { defaults: {}, guilds: {} },
      commands: data.sections?.commands ?? { guilds: {} },
      event: data.sections?.event ?? {},
      notices: data.sections?.notices ?? { sources: {}, lifecycle: { start: true, stop: true, restart: true } },
    }
    discordConfig.value = data.discord ?? { guilds: {} }
    presence.value = data.presence ?? null
    resetDrafts()
  } catch (err) {
    console.error('discordconfig: cannot load the configuration', err)
    if (!silent) loadError.value = true
  } finally {
    if (!silent) loading.value = false
  }
}

async function refresh() {
  await Promise.all([load(true), loadStatus()])
}

function selectTab(item) {
  tab.value = item
  message.value = ''
  if (item === 'bot') loadBridge()
}

function flash(kind, text) {
  messageKind.value = kind
  message.value = text
}

let statusTimer = null
const pendingTimers = new Set()

function scheduleStatus(ms = 1500) {
  const id = window.setTimeout(() => {
    pendingTimers.delete(id)
    loadStatus()
  }, ms)
  pendingTimers.add(id)
  return id
}

function openTestForm() {
  tab.value = 'inicio'
  message.value = ''
  if (showWizard.value) {
    nextTick(() => wizardRef.value?.goToTest?.())
  } else {
    nextTick(() => quickActionsCard.value?.$el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }))
  }
}

async function loadBridge() {
  try {
    const data = await getBridge()
    bridge.token = data.token ?? ''
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  }
}

async function saveSection(section, value) {
  message.value = ''
  saving.value = true
  try {
    await putSection(section, value)
    postAction('sync_now').catch(() => {})
    scheduleStatus(1500)
    flash('ok', t('saved'))
    await load()
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  } finally {
    saving.value = false
  }
}

// --- quick actions ------------------------------------------------------------------

async function queueAction(kind) {
  message.value = ''
  try {
    const item = await postAction(kind, {})
    flash('ok', fmt('action_queued_id', { id: item?.id ?? '' }))
    scheduleStatus(1500)
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  }
}

async function applyNow() {
  if (applying.value) return
  applying.value = true
  try {
    return await queueAction('sync_now')
  } finally {
    applying.value = false
  }
}

function reregisterCommands() {
  return queueAction('reregister_commands')
}

async function sendQuickMessage() {
  const channelId = String(quickChannel.value || '').trim()
  const title = quickTitle.value.trim()
  const text = quickText.value.trim()
  if (!/^\d+$/.test(channelId)) {
    flash('error', t('channel_choose'))
    return
  }
  if (!title && !text) {
    flash('error', t('message_needs_content'))
    return
  }
  message.value = ''
  quickBusy.value = true
  try {
    const payload = { channelId }
    if (title) payload.title = title
    if (text) payload.text = text
    const item = await postAction('send_message', payload)
    flash('ok', fmt('action_queued_id', { id: item?.id ?? '' }))
    quickTitle.value = ''
    quickText.value = ''
    scheduleStatus(1500)
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  } finally {
    quickBusy.value = false
  }
}

async function runOnboardingAgain() {
  message.value = ''
  try {
    await putOnboarding({ done: false, skipped: false })
    await refresh()
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  }
}

// --- servers --------------------------------------------------------------------------

function slugify(text, id) {
  const base = String(text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  const used = new Set(Object.values(serversDraft.value).map((s) => s.alias).filter(Boolean))
  const candidate = base || `server-${id}`
  if (!used.has(candidate)) return candidate
  return `${candidate}-${id}`.slice(0, 32)
}

function addServer() {
  const id = String(addServerId.value || '').trim()
  if (!/^\d+$/.test(id)) {
    flash('error', `${t('server_id')}: "${id}"`)
    return
  }
  if (id in serversDraft.value) {
    flash('error', `${t('server_id')}: #${id}`)
    return
  }
  const panel = panelServers.value.find((s) => s.id === id)
  serversDraft.value[id] = {
    alias: slugify(panel?.name ?? `server-${id}`, id),
    label: panel?.name ?? `#${id}`,
    emoji: '',
    logPath: '',
    announce: false,
    pluginNotices: false,
  }
  addServerId.value = ''
  message.value = ''
}

function removeServer(id) {
  delete serversDraft.value[id]
}

function buildServersSection() {
  const out = {}
  for (const [id, draft] of Object.entries(serversDraft.value)) {
    const entry = { ...(sections.value.servers?.[id] ?? {}) }
    for (const key of ['alias', 'label', 'emoji', 'logPath']) {
      const value = String(draft[key] ?? '').trim()
      if (value) entry[key] = value
      else delete entry[key]
    }
    if (draft.announce) entry.announce = true
    else delete entry.announce
    if (draft.pluginNotices) entry.pluginNotices = true
    else delete entry.pluginNotices
    out[id] = entry
  }
  return out
}

function saveServers() {
  return saveSection('servers', buildServersSection())
}

// --- guilds ---------------------------------------------------------------------------

function addGuild() {
  const id = String(newGuildId.value || '').trim()
  if (!/^\d+$/.test(id)) {
    flash('error', `${t('guild_id')}: "${id}"`)
    return
  }
  if (id in guildsDraft.value.guilds) return
  guildsDraft.value.guilds[id] = newGuildDraft()
  newGuildId.value = ''
  message.value = ''
}

function removeGuild(id) {
  delete guildsDraft.value.guilds[id]
}

function saveGuilds() {
  const value = buildGuildsSection(
    { defaults: guildsDraft.value.defaults, guilds: guildsDraft.value.guilds },
    sections.value.guilds ?? {},
  )
  return saveSection('guilds', value)
}

// --- notices --------------------------------------------------------------------------

function addNoticeSource() {
  const id = String(newNoticeSource.value || '').trim()
  if (!/^[a-z0-9_-]{1,64}$/.test(id)) {
    flash('error', `${t('notices_plugin_id')}: "${id}"`)
    return
  }
  if (noticesDraft.value.some((row) => row.id === id)) {
    newNoticeSource.value = ''
    return
  }
  noticesDraft.value.push({ id, enabled: true, raw: {} })
  newNoticeSource.value = ''
  message.value = ''
}

function buildNoticesSection() {
  const sources = {}
  for (const row of noticesDraft.value) {
    const id = String(row?.id ?? '').trim()
    if (!id || id === 'discordconfig') continue
    sources[id] = { ...(row.raw ?? {}), enabled: row.enabled === true }
  }
  const lifecycle = {
    start: lifecycleDraft.start === true,
    stop: lifecycleDraft.stop === true,
    restart: lifecycleDraft.restart === true,
  }
  // The bot polls the plugin's own source for lifecycle notices; keep it in
  // sync with the switches.
  sources.discordconfig = { enabled: lifecycle.start || lifecycle.stop || lifecycle.restart }
  return { sources, lifecycle }
}

function saveNotices() {
  return saveSection('notices', buildNoticesSection())
}

// --- bridge / copy ---------------------------------------------------------------

function fallbackCopy(text) {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.top = '-1000px'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  let ok = false
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(area)
  return ok
}

async function copyToken() {
  const token = bridge.token
  if (!token) {
    flash('error', t('copy_error'))
    return
  }
  let ok = false
  if (window.isSecureContext && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(token)
      ok = true
    } catch {
      ok = false
    }
  }
  if (!ok) ok = fallbackCopy(token)
  if (ok) {
    flash('ok', t('copied'))
    return
  }
  const input = bridgeCard.value?.$el?.querySelector?.('input')
  input?.focus()
  input?.select()
  flash('error', t('copy_error'))
}

async function rotate() {
  try {
    const data = await rotateBridge()
    bridge.token = data.token ?? ''
    flash('ok', t('saved'))
  } catch (err) {
    flash('error', `${t('error')}: ${err.message}`)
  }
}

onMounted(async () => {
  // The panel sets document.title straight from route meta (it does not resolve
  // @:translation refs there), so the browser tab title is localized here.
  document.title = t('title')
  const [servers] = await Promise.all([getPanelServers(), load(), loadStatus()])
  panelServers.value = servers
  statusTimer = window.setInterval(() => {
    loadStatus()
  }, 10000)
})

onUnmounted(() => {
  if (statusTimer) {
    clearInterval(statusTimer)
    statusTimer = null
  }
  for (const id of pendingTimers) clearTimeout(id)
  pendingTimers.clear()
})
</script>