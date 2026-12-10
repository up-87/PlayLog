<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlayLog } from '@/composables/usePlayLog'
import { exitFullscreen, fullscreen } from '@/composables/useFullscreen'
import FullscreenButton from '@/components/common/FullscreenButton.vue'
import { newSeed } from '../random'
import { tableDoor } from '../table-door'
import LobbyPanel from './ui/LobbyPanel.vue'
import MatchView from './ui/MatchView.vue'
import StartScreen from './ui/StartScreen.vue'
import { CARD_GAMES } from './games'
import type { CardGameId } from './engine/types'
import { close, listen, playerId, readLink, session } from './session'

/**
 * The table over the whole page: the start (name, solo, host or join), then the lobby and the
 * games, with phones paired once. It stays over every page until the player leaves; each game
 * that ends is logged as that game, for this phone's player.
 */
const { t } = useI18n()
const playLog = usePlayLog()
const snapshot = computed(() => session.snapshot)
/** The game on or chosen, if any: before one is chosen it is the lobby. */
const game = computed(() => (snapshot.value ? snapshot.value.match?.game ?? snapshot.value.settings.game : tableDoor.game in CARD_GAMES ? (tableDoor.game as CardGameId) : null))
const title = computed(() => (game.value ? t(`games.${game.value}.name`) : t('games.cards.lobby')))
const notice = computed(() => (session.notice ? t(`games.${session.notice}`) : ''))
let noticeTimer: number | undefined

/** Whether closing the tab would end something on: a game, or a table shared with other phones. */
const busy = computed(() => !!session.snapshot?.match || session.role === 'host' || session.role === 'client')
function warn(event: BeforeUnloadEvent) {
  if (!busy.value) return
  event.preventDefault()
  event.returnValue = ''
}

onMounted(() => {
  listen()
  readLink()
  document.documentElement.classList.add('table-open')
  window.addEventListener('beforeunload', warn)
})
onBeforeUnmount(() => {
  window.clearTimeout(noticeTimer)
  document.documentElement.classList.remove('table-open')
  void exitFullscreen()
  window.removeEventListener('beforeunload', warn)
})

watch(() => session.noticeSeq, () => {
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => { session.notice = '' }, 4000)
})

// Each game that ends is logged once, for this phone's player: won, lost, or a draw.
const logged = new Set<string>()
watch(() => session.snapshot?.last, last => {
  if (!last || logged.has(last.id)) return
  logged.add(last.id)
  const me = playerId()
  if (!last.seats.some(seat => seat.id === me)) return
  playLog.record({
    id: crypto.randomUUID(),
    game: last.game,
    level: last.level,
    seed: newSeed(),
    startedAt: new Date(last.startedAt).toISOString(),
    endedAt: new Date(last.endedAt).toISOString(),
    seconds: Math.min(86_400, Math.max(0, Math.round((last.endedAt - last.startedAt) / 1000))),
    outcome: last.end.winners.includes(me) ? 'WON' : last.end.losers.includes(me) ? 'LOST' : 'DONE',
    score: last.end.tokens?.[me],
  })
}, { immediate: true })
</script>

<template>
  <div class="table-layer fixed inset-0 z-[55] overflow-y-auto overscroll-contain bg-background text-foreground" role="dialog" aria-modal="true" :aria-label="title" data-table-layer>
    <!-- Held sideways or in full screen, the table uses the whole width. -->
    <div class="mx-auto grid w-full max-w-2xl gap-2 px-3 pt-3 pb-8 short:max-w-4xl short:pt-1 short:pb-3" :class="fullscreen ? 'max-w-4xl' : ''">
      <header class="flex items-center gap-2 border-b-2 border-foreground/80 pb-2 short:pb-1">
        <span class="text-2xl" aria-hidden="true">{{ game ? CARD_GAMES[game].icon : '🛋️' }}</span>
        <strong class="mr-auto truncate text-lg font-black">{{ title }}</strong>
        <FullscreenButton />
        <button v-if="!session.role" type="button" class="grid size-9 place-items-center border-2 border-foreground/70 text-lg font-black hover:border-primary" :aria-label="t('games.close')" data-table-close @click="close">×</button>
      </header>
      <p v-if="notice" class="sticky top-0 z-30 m-0 border-2 border-foreground bg-card px-3 py-2 text-sm font-bold shadow-[3px_3px_0_var(--hard-shadow)]" role="alert" data-notice>{{ notice }}</p>
      <MatchView v-if="snapshot?.match" :key="snapshot.match.startedAt" :snapshot="snapshot" />
      <LobbyPanel v-else-if="snapshot" :snapshot="snapshot" />
      <StartScreen v-else :game="game ?? undefined" />
    </div>
  </div>
</template>

<style>
/* The page under the table does not scroll along. */
html.table-open, html.table-open body { overflow: hidden; }
</style>
