<script lang="ts">
/** Whom the welcome was already shown to: it greets once and goes away with the first navigation. */
let welcomed: string | undefined
</script>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../composables/useAuth'
import { Banner } from '../components/ui/banner'
import { MENU_GAMES as GAMES, KINDS, lastPlayed, playersOf, type GameInfo } from '../games/registry'
import { openTable } from '../games/table-door'
import GameLogo from '../games/GameLogo.vue'
import { usePlayLog } from '../composables/usePlayLog'

const { t, locale } = useI18n()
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

/**
 * How the games are grouped: by kind, by how many play, the recently played first, or A to Z.
 * The choice is kept on this device.
 */
const GROUPINGS = ['kind', 'players', 'recent', 'name'] as const
type Grouping = (typeof GROUPINGS)[number]
const GROUPING_KEY = 'playlog.menu.grouping'
function storedGrouping(): Grouping {
  try {
    const stored = localStorage.getItem(GROUPING_KEY)
    return (GROUPINGS as readonly string[]).includes(stored ?? '') ? (stored as Grouping) : 'kind'
  } catch {
    return 'kind'
  }
}
const grouping = ref<Grouping>(storedGrouping())
watch(grouping, value => { try { localStorage.setItem(GROUPING_KEY, value) } catch { /* Then for this visit. */ } })

const nameOf = (game: GameInfo) => t(`games.${game.id}.name`)
/** What a card names beyond the game itself: how many play it, unless alone, and what it keeps. */
function badgesOf(game: GameInfo): string[] {
  const players = playersOf(game)
  return [
    ...(players === 'solo' ? [] : [players]),
    ...(game.highScores ? ['highScores'] : []),
    ...(game.saves ? ['saves'] : []),
    ...(game.editor ? ['editor'] : []),
  ]
}
/** The groups to show, each with its title (none when the games are one list) and its games. */
const groups = computed<{ key: string; title?: string; games: GameInfo[] }[]>(() => {
  if (grouping.value === 'kind') return KINDS.map(kind => ({ key: kind, title: t(`games.menu.kinds.${kind}`), games: GAMES.filter(game => game.kind === kind) }))
  if (grouping.value === 'players') {
    return (['solo', 'two', 'group'] as const).map(players => ({ key: players, title: t(`games.menu.players.${players}`), games: GAMES.filter(game => playersOf(game) === players) }))
  }
  if (grouping.value === 'recent') {
    const played = lastPlayed()
    const recent = GAMES.filter(game => played[game.id]).sort((a, b) => played[b.id]! - played[a.id]!)
    const rest = GAMES.filter(game => !played[game.id])
    return [
      { key: 'recent', title: t('games.menu.recentTitle'), games: recent },
      { key: 'rest', title: recent.length ? t('games.menu.notYet') : undefined, games: rest },
    ].filter(group => group.games.length)
  }
  const collator = new Intl.Collator(locale.value)
  return [{ key: 'all', games: [...GAMES].sort((a, b) => collator.compare(nameOf(a), nameOf(b))) }]
})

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
    <!-- Apart from the list, as they work differently: the lobby for playing together, and Quiz Fight. -->
    <div class="mb-4 grid gap-4" :class="{ 'sm:grid-cols-2': !managing }" data-special-games>
      <!-- Playing together: a lobby is made first, its players then choose the game. -->
      <button
        type="button"
        class="flex w-full gap-4 border-2 border-foreground bg-primary p-4 text-left text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)] transition hover:-translate-y-0.5"
        data-lobby-open
        @click="openTable()"
      >
        <GameLogo game="lobby" class="size-14 border-2 border-foreground" />
        <span class="grid gap-1">
          <strong class="text-lg font-black">{{ t('games.cards.lobbyEntry') }}</strong>
          <span class="text-sm">{{ t('games.cards.lobbyEntryHint') }}</span>
        </span>
      </button>
      <!-- Quiz Fight: duels for those signed in, the climb for everyone. -->
      <a
        v-if="!managing"
        href="/quiz"
        class="flex w-full gap-4 border-2 border-foreground bg-card p-4 text-left shadow-[4px_4px_0_var(--hard-shadow)] transition hover:-translate-y-0.5 hover:border-primary"
        data-quiz-open
      >
        <GameLogo game="quiz" class="size-14 border-2 border-foreground" />
        <span class="grid gap-1">
          <strong class="text-lg font-black">{{ t('games.quiz.tile') }}</strong>
          <span class="text-sm text-muted-foreground">{{ t('games.quiz.tileHint') }}</span>
        </span>
      </a>
    </div>
    <div class="mb-4 flex flex-wrap items-center gap-2 text-sm">
      <span class="font-bold">{{ t('games.menu.groupBy') }}</span>
      <div class="flex flex-wrap border border-border" role="group" :aria-label="t('games.menu.groupBy')">
        <button
          v-for="option in GROUPINGS"
          :key="option"
          type="button"
          class="h-8 px-2.5 font-bold"
          :class="option === grouping ? 'bg-primary text-primary-foreground' : 'bg-card hover:bg-muted'"
          :aria-pressed="option === grouping"
          :data-grouping="option"
          @click="grouping = option"
        >{{ t(`games.menu.by.${option}`) }}</button>
      </div>
    </div>
    <section v-for="group in groups" :key="group.key" class="mb-8" :data-group="group.key">
    <h3 v-if="group.title" class="mt-0 mb-3 text-lg font-black">{{ group.title }} <span class="text-sm font-bold text-muted-foreground">{{ group.games.length }}</span></h3>
    <ul class="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3" data-games>
      <li v-for="game in group.games" :key="game.id">
        <!-- A card: the game's logo, its name and what it is, and what it offers beyond playing. -->
        <a
          :href="`/play/${game.id}`"
          class="group flex h-full gap-3.5 border-2 border-foreground/80 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)] transition hover:-translate-y-0.5 hover:border-foreground hover:shadow-[6px_6px_0_var(--hard-shadow)]"
          :data-game="game.id"
        >
          <GameLogo :game="game.id" class="size-20 border-2 border-foreground shadow-[2px_2px_0_var(--hard-shadow)] transition-transform group-hover:-rotate-3 sm:size-[5.5rem]" />
          <span class="flex min-w-0 flex-1 flex-col gap-1">
            <strong class="text-lg leading-tight font-black">{{ t(`games.${game.id}.name`) }}</strong>
            <span class="line-clamp-3 text-sm text-muted-foreground">{{ t(`games.${game.id}.description`) }}</span>
            <span v-if="badgesOf(game).length" class="mt-auto flex flex-wrap gap-1 pt-1" data-badges>
              <span v-for="badge in badgesOf(game)" :key="badge" class="border border-foreground/25 bg-muted px-1.5 text-[0.7rem] leading-5 font-bold text-muted-foreground uppercase">{{ t(`games.menu.badges.${badge}`) }}</span>
            </span>
          </span>
        </a>
      </li>
    </ul>
    </section>
    <p class="mt-6 text-sm text-muted-foreground">{{ t('games.offlineHint') }}</p>
  </main>
</template>
