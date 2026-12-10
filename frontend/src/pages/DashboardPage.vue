<script lang="ts">
/** Whom the welcome was already shown to: it greets once and goes away with the first navigation. */
let welcomed: string | undefined
</script>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../composables/useAuth'
import { Banner } from '../components/ui/banner'
import { GAMES } from '../games/registry'
import { openTable } from '../games/table-door'
import { usePlayLog } from '../composables/usePlayLog'

const { t } = useI18n()
const { apiFetch } = useAuth()
const { pending } = usePlayLog()
const props = defineProps<{
  /** Empty for a visitor, who plays without logging the time. */
  username: string
  /** The administrator: it only looks after the installation. */
  managing?: boolean
  /** The administrator or a moderator: warned here about what the installation still lacks. */
  staff?: boolean
}>()
const showWelcome = ref(!!props.username && welcomed !== props.username)
/** What the administrator should still see to: the legal notice and switching on emails. */
type InstallationStatus = { legalNoticeComplete: boolean; mailEnabled: boolean }
const installation = ref<InstallationStatus>()

function dismissWelcome() {
  welcomed = props.username
  showWelcome.value = false
}

onMounted(() => {
  // The administrator and the moderators see here what the installation still lacks.
  if (props.staff || props.managing) {
    apiFetch<InstallationStatus>('/api/admin/installation').then(status => { installation.value = status }).catch(() => undefined)
  }
})
// Once seen, the welcome stays away for the rest of the visit.
onBeforeUnmount(() => { welcomed = props.username })
</script>

<template>
  <main class="mx-auto max-w-7xl px-4 py-10 sm:px-6">
    <!-- What the installation still lacks before others should use it: for the administrator and
         the moderators until it is fixed, with no way to close it. -->
    <ul v-if="installation && (!installation.legalNoticeComplete || !installation.mailEnabled)" class="mt-0 mb-8 grid list-none gap-3 p-0" data-installation-warnings>
      <li v-if="!installation.legalNoticeComplete" class="rounded-xl border border-warning-border bg-warning p-3 text-sm text-warning-foreground" role="alert" data-warning="legal-notice">
        {{ t(managing ? 'warningLegalNotice' : 'warningLegalNoticeModerator') }}
        <a v-if="managing" href="/settings" class="ml-1 font-bold underline">{{ t('warningLegalNoticeLink') }}</a>
      </li>
      <li v-if="!installation.mailEnabled" class="rounded-xl border border-warning-border bg-warning p-3 text-sm text-warning-foreground" role="alert" data-warning="mail">
        {{ t(managing ? 'warningMailDisabled' : 'warningMailDisabledModerator') }}
        <a v-if="managing" href="/settings" class="ml-1 font-bold underline">{{ t('warningMailLink') }}</a>
      </li>
    </ul>
    <Banner v-if="showWelcome" class="mb-14" :eyebrow="t(managing ? 'adminWelcomeEyebrow' : 'dashboardEyebrow')" data-welcome @close="dismissWelcome">
      <h1 class="m-0 text-4xl font-black tracking-tight sm:text-5xl">{{ t('dashboardWelcome', { name: username }) }}</h1>
      <p class="mt-4 mb-0 text-muted-foreground">{{ t(managing ? 'adminWelcomeIntro' : 'dashboardIntro') }}</p>
    </Banner>
    <div class="mb-6 flex flex-wrap items-end justify-between gap-2">
      <h2 class="m-0 text-2xl font-black">{{ t('games.chooseGame') }}</h2>
      <p v-if="!username" class="m-0 text-sm text-muted-foreground" data-visitor-hint>{{ t('games.visitorHint') }}</p>
      <p v-else-if="pending" class="m-0 text-sm text-muted-foreground" data-pending>{{ t('games.pending', { count: pending }, pending) }}</p>
    </div>
    <!-- Playing together: a lobby is made first, its players then choose the game. -->
    <button
      type="button"
      class="mb-4 flex w-full gap-4 border-2 border-foreground bg-primary p-4 text-left text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)] transition hover:-translate-y-0.5"
      data-lobby-open
      @click="openTable()"
    >
      <span class="text-4xl leading-none" aria-hidden="true">🛋️</span>
      <span class="grid gap-1">
        <strong class="text-lg font-black">{{ t('games.cards.lobbyEntry') }}</strong>
        <span class="text-sm">{{ t('games.cards.lobbyEntryHint') }}</span>
      </span>
    </button>
    <ul class="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3" data-games>
      <li v-for="game in GAMES" :key="game.id">
        <a
          :href="`/play/${game.id}`"
          class="flex h-full gap-4 border-2 border-foreground/80 bg-card p-4 shadow-[4px_4px_0_var(--hard-shadow)] transition hover:-translate-y-0.5 hover:border-primary"
          :data-game="game.id"
        >
          <span class="text-4xl leading-none" aria-hidden="true">{{ game.icon }}</span>
          <span class="grid gap-1">
            <strong class="text-lg font-black">{{ t(`games.${game.id}.name`) }}</strong>
            <span class="text-sm text-muted-foreground">{{ t(`games.${game.id}.description`) }}</span>
          </span>
        </a>
      </li>
    </ul>
    <p class="mt-6 text-sm text-muted-foreground">{{ t('games.offlineHint') }}</p>
  </main>
</template>
