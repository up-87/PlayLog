<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { HUB_BUSY, LOG_GAME } from '../registry'
import LobbyPanel from './ui/LobbyPanel.vue'
import MatchView from './ui/MatchView.vue'
import StartScreen from './ui/StartScreen.vue'
import { listen, playerId, readLink, session } from './session'

/**
 * The card table: nine card games against the computer, or with other phones paired once by a
 * QR code, a link, a code, sound or a room code; scores and bankrolls kept across games until the
 * table breaks up. Each finished game is logged as that game, for this phone's player.
 */
const { t } = useI18n()
const log = inject(LOG_GAME, undefined)
const busy = inject(HUB_BUSY, undefined)
const snapshot = computed(() => session.snapshot)
const notice = computed(() => (session.notice ? t(`games.${session.notice}`) : ''))
let noticeTimer: number | undefined

onMounted(() => {
  listen()
  readLink()
})
onBeforeUnmount(() => window.clearTimeout(noticeTimer))

watch(() => session.noticeSeq, () => {
  window.clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => { session.notice = '' }, 4000)
})

// Closing the tab ends the session for everyone at a shared table; the page asks first.
watch(() => !!session.snapshot?.match || (session.role !== null && session.role !== 'solo'), value => busy?.(value), { immediate: true })

// Each game that ends is logged once, for this phone's player.
const logged = new Set<string>()
watch(() => session.snapshot?.last, last => {
  if (!last || logged.has(last.id) || !log) return
  logged.add(last.id)
  const me = playerId()
  if (!last.seats.some(seat => seat.id === me)) return
  log({
    game: last.game,
    level: last.level,
    outcome: last.end.winners.includes(me) ? 'WON' : 'LOST',
    score: last.end.tokens?.[me],
    startedAt: new Date(last.startedAt),
    endedAt: new Date(last.endedAt),
  })
}, { immediate: true })
</script>

<template>
  <div class="relative mx-auto w-full max-w-2xl" data-card-hub>
    <p v-if="notice" class="sticky top-0 z-30 m-0 mb-2 border-2 border-foreground bg-card px-3 py-2 text-sm font-bold shadow-[3px_3px_0_var(--hard-shadow)]" role="alert" data-notice>{{ notice }}</p>
    <MatchView v-if="snapshot?.match" :key="snapshot.match.startedAt" :snapshot="snapshot" />
    <LobbyPanel v-else-if="snapshot" :snapshot="snapshot" />
    <StartScreen v-else />
  </div>
</template>
