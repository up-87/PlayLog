<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { usePlayLog } from '@/composables/usePlayLog'
import { exitFullscreen } from '@/composables/useFullscreen'
import FullscreenButton from '@/components/common/FullscreenButton.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { newId, newSeed } from '../random'
import { tableDoor } from '../table-door'
import LobbyPanel from './ui/LobbyPanel.vue'
import MatchView from './ui/MatchView.vue'
import BotSettings from './ui/BotSettings.vue'
import ScoreboardDrawer from './ui/ScoreboardDrawer.vue'
import StartScreen from './ui/StartScreen.vue'
import { tableLog } from './ui/tableLog'
import { CARD_GAMES } from './games'
import { checkedOptions, irrelevantOf, type CardGameId } from './engine/types'
import { againSolo, botRange, close, holdTable, listen, playerId, readLink, seatSoloBots, session, soloBots } from './session'

/**
 * The table over the whole page. Solo, a game's page deals its game at once, the bots counted in
 * the header; together, from the home page, the start (name, host or join), then the lobby and
 * the games, with phones paired once. It stays over every page until the player leaves; each game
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
const solo = computed(() => session.role === 'solo')

// ---- Solo: how many bots, and dealing anew ----
const soloGame = computed(() => (solo.value ? snapshot.value?.settings.game ?? null : null))
const range = computed(() => (soloGame.value ? botRange(soloGame.value) : [0, 0]))
/** The bots at the table; in a game whose bots play inside it (Bingo's hall), as many as its rules say. */
/** Rules under which no bot plays (Bingo's calculator): the top bar counts none. */
const noBots = computed(() => !!soloGame.value && !!irrelevantOf(CARD_GAMES[soloGame.value], checkedOptions(CARD_GAMES[soloGame.value].options, snapshot.value?.settings.options[soloGame.value])).bots)
const bots = computed(() => {
  const game = soloGame.value
  if (game && CARD_GAMES[game].crowd) {
    const options = checkedOptions(CARD_GAMES[game].options, snapshot.value?.settings.options[game])
    // The calculator plays alone.
    return options.mode === 'calculator' ? 0 : Number(options.crowd ?? 0)
  }
  return snapshot.value?.members.filter(member => member.bot).length ?? 0
})
/** A change that would drop a game the player has already played in waits for a yes. */
const pending = ref<number | null>(null)
const botsOpen = ref(false)
// While the settings lie over the table, the game waits: no bot plays on behind them.
watch(() => botsOpen.value && !!soloGame.value, open => holdTable(open), { immediate: true })
// The title screen's ⚙: the table opens with its settings and rules shown.
watch(() => [tableDoor.settings, soloGame.value] as const, ([asked, game]) => {
  if (asked && game) {
    botsOpen.value = true
    tableDoor.settings = false
  }
}, { immediate: true })
function changeBots(count: number) {
  if (!soloGame.value || count < range.value[0] || count > range.value[1]) return
  ask(count)
}
function ask(count: number) {
  // No game on: other bots only take their seats; the deal waits for the settings to close.
  if (!snapshot.value?.match && count >= 0) seatSoloBots(count)
  else if (snapshot.value?.match && session.soloPlayed) pending.value = count
  else againSolo(count < 0 ? undefined : count)
}
function confirmed() {
  const count = pending.value
  pending.value = null
  if (count !== null) againSolo(count < 0 ? undefined : count)
}
/** The settings closed: a game not dealt yet (they came first) is dealt now. */
function closeSettings() {
  botsOpen.value = false
  if (solo.value && !snapshot.value?.match && !last.value) againSolo()
}
function openLog() {
  tableLog.open = !tableLog.open
  botsOpen.value = false
}
const last = computed(() => snapshot.value?.last)
const outcomeOf = (id: string) => (last.value?.end.winners.includes(id) ? 'won' : 'lost')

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
  holdTable(false)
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
    id: newId(),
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
    <!-- At least as tall as the screen, the game in the room left; held sideways or in full screen, the table uses the whole width. -->
    <div class="relative mx-auto flex min-h-full w-full flex-col gap-2 px-3 pt-2 pb-2 sm:px-6 short:gap-1 short:pt-1 short:pb-1">
      <header class="flex items-center gap-1.5 border-b-2 border-foreground/80 pb-1.5 short:pb-1">
        <span class="hidden text-2xl leading-none sm:inline" aria-hidden="true">{{ game ? CARD_GAMES[game].icon : '🛋️' }}</span>
        <strong class="mr-auto min-w-0 truncate text-lg font-black">{{ title }}</strong>
        <button v-if="soloGame" type="button" class="flex h-9 shrink-0 items-center gap-1 border-2 px-2 text-sm font-black tabular-nums hover:border-primary" :class="botsOpen ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/70'" :aria-expanded="botsOpen" :aria-label="t('games.cards.botSettings')" :title="t('games.cards.botSettings')" data-bot-count @click="botsOpen ? closeSettings() : (botsOpen = true); tableLog.open = false"><span class="text-base leading-none">⚙</span><!-- On a phone the bar keeps to the gear: the title has the room. --><span v-if="!noBots" class="hidden sm:inline"> 🤖 <span data-bots-shown>{{ bots }}</span></span> <span class="hidden text-[0.6rem] sm:inline" aria-hidden="true">▼</span></button>
        <!-- What happened, as sentences: the board shows the moves, this tells them all. -->
        <button v-if="snapshot?.match" type="button" class="grid size-9 shrink-0 place-items-center border-2 text-base hover:border-primary" :class="tableLog.open ? 'border-foreground bg-primary' : 'border-foreground/70'" :aria-expanded="tableLog.open" :aria-label="t('games.cards.log')" :title="t('games.cards.log')" data-log-open @click="openLog">
          📜
        </button>
        <button v-if="solo && snapshot?.match" type="button" class="grid size-9 shrink-0 place-items-center border-2 border-foreground/70 text-lg font-black hover:border-primary" :aria-label="t('games.cards.dealAgain')" :title="t('games.cards.dealAgain')" data-deal-again @click="ask(-1)">↻</button>
        <FullscreenButton />
        <button v-if="!session.role || solo" type="button" class="grid size-9 shrink-0 place-items-center border-2 border-foreground/70 text-lg font-black hover:border-primary" :aria-label="t('games.close')" data-table-close @click="close">×</button>
      </header>

      <section v-if="tableLog.open && snapshot?.match" class="absolute inset-x-3 top-12 z-40 grid max-h-[min(70dvh,30rem)] grid-rows-[auto_1fr] border-2 border-foreground bg-card shadow-[4px_4px_0_var(--hard-shadow)] sm:left-auto sm:w-96 short:top-11" :aria-label="t('games.cards.log')" data-log @keydown.esc="tableLog.open = false">
        <div class="flex items-center gap-2 border-b-2 border-foreground/15 p-2">
          <strong class="mr-auto text-base">📜 {{ t('games.cards.log') }}</strong>
          <button type="button" class="grid size-8 place-items-center border-2 border-foreground/70 font-black hover:border-primary" :aria-label="t('games.close')" data-log-close @click="tableLog.open = false">✓</button>
        </div>
        <ol class="m-0 grid list-none content-start gap-0.5 overflow-y-auto overscroll-contain p-2 text-sm" data-log-lines>
          <li v-for="line in [...tableLog.lines].reverse()" :key="line.seq" class="border-l-4 pl-2" :class="line.mine ? 'border-primary font-bold' : 'border-foreground/15'">{{ line.text }}</li>
          <li v-if="!tableLog.lines.length" class="text-muted-foreground">{{ t('games.cards.logEmpty') }}</li>
        </ol>
      </section>
      <p v-if="notice" class="sticky top-0 z-30 m-0 border-2 border-foreground bg-card px-3 py-2 text-sm font-bold shadow-[3px_3px_0_var(--hard-shadow)]" role="alert" data-notice>{{ notice }}</p>
      <!-- The settings are a page of their own, in the table's place: the game waits out of sight, as it was. -->
      <BotSettings v-if="soloGame && botsOpen && snapshot" class="mx-auto w-full max-w-md" :snapshot="snapshot" @count="changeBots" @deal="botsOpen = false; ask(-1)" @close="closeSettings" />
      <MatchView v-if="snapshot?.match" v-show="!botsOpen" :key="snapshot.match.startedAt" class="min-h-0 flex-1" :snapshot="snapshot" />
      <!-- Solo, between games: how the last ended, and the next deal. -->
      <section v-else-if="snapshot && solo" v-show="!botsOpen" class="mx-auto grid w-full max-w-md content-start gap-3 py-2" data-solo-end>
        <div v-if="last" class="grid gap-2 border-2 border-primary bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" data-summary>
          <strong class="text-base">🏁 {{ t('games.cards.summary', { game: t(`games.${last.game}.name`) }) }}</strong>
          <ol class="m-0 grid gap-1 pl-5 text-sm">
            <li v-for="id in last.end.ranking" :key="id" :class="outcomeOf(id) === 'won' ? 'font-black' : ''">
              {{ last.seats.find(seat => seat.id === id)?.name }}
              <span v-if="last.end.tokens" class="text-muted-foreground"> · 🪙 {{ last.end.tokens[id]?.toLocaleString() }}</span>
              <span v-else-if="last.end.points" class="text-muted-foreground"> · {{ t('games.cards.points', { count: last.end.points[id] ?? 0 }) }}</span>
              <span> · {{ t(`games.cards.${outcomeOf(id)}`) }}</span>
            </li>
          </ol>
        </div>
        <button type="button" class="border-2 border-foreground bg-primary px-4 py-3 text-lg font-black text-primary-foreground shadow-[4px_4px_0_var(--hard-shadow)]" data-play-again @click="againSolo(soloGame ? soloBots(soloGame) : undefined)">▶ {{ t('games.cards.playAgain') }}</button>
        <ScoreboardDrawer :scores="snapshot.scores" :balances="snapshot.balances" :can-reset="true" />
      </section>
      <LobbyPanel v-else-if="snapshot" :snapshot="snapshot" />
      <StartScreen v-else :game="game ?? undefined" />
    </div>
    <ConfirmDialog
      v-if="pending !== null"
      :title="t('games.cards.dealAgainTitle')"
      :description="t('games.cards.dealAgainText')"
      :confirm-label="t('games.cards.dealAgain')"
      :cancel-label="t('games.cards.keepPlaying')"
      @confirm="confirmed"
      @cancel="pending = null"
    />
  </div>
</template>

<style>
/* The page under the table does not scroll along. */
html.table-open, html.table-open body { overflow: hidden; }
</style>
