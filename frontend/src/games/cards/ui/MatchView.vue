<script setup lang="ts">
import GameIcon from '../../GameIcon.vue'
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, provide, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ChatPanel from './ChatPanel.vue'
import HostInvite from './HostInvite.vue'
import ScoreboardDrawer from './ScoreboardDrawer.vue'
import type { CardGameId, TableEvent } from '../engine/types'
import type { Snapshot } from '../protocol'
import { host, rejoin, session } from '../session'
import { describeEvent, describeShort } from './describe'
import { clearLog, logLine, SEAT_NOTES, SEAT_STRIPS, type SeatNote } from './tableLog'
import { flyCards, notePlaces, type Places } from './flights'
import { soundDeal, soundEvents, soundMove } from './tableSounds'

/** A game on: whose turn it is and how long it has, what just happened, the board, and the host's way to end it. */
const props = defineProps<{ snapshot: Snapshot }>()
const { t } = useI18n()
const match = computed(() => props.snapshot.match!)
const isHost = computed(() => props.snapshot.you === props.snapshot.host)
const confirmEnd = ref(false)
/** The chat during a game: closed, with the lines come since it was last looked at. */
const chatOpen = ref(false)
const chatSeen = ref(props.snapshot.chat.at(-1)?.seq ?? 0)
const unread = computed(() => (chatOpen.value ? 0 : props.snapshot.chat.filter(line => line.seq > chatSeen.value && line.from !== props.snapshot.you).length))
watch([chatOpen, () => props.snapshot.chat.length], () => { if (chatOpen.value) chatSeen.value = props.snapshot.chat.at(-1)?.seq ?? 0 })
const hostName = computed(() => props.snapshot.members.find(member => member.id === props.snapshot.host)?.name ?? '')
/** The player the host pairs anew, while the game waits for it. */
const reconnecting = ref('')
watch(() => match.value.paused.map(player => player.id).join(), () => {
  if (!match.value.paused.some(player => player.id === reconnecting.value)) reconnecting.value = ''
})
const reconnectName = computed(() => match.value.paused.find(player => player.id === reconnecting.value)?.name ?? '')

const BOARDS: Record<CardGameId, ReturnType<typeof defineAsyncComponent>> = {
  blackjack: defineAsyncComponent(() => import('./boards/BlackjackBoard.vue')),
  holdem: defineAsyncComponent(() => import('./boards/PokerBoard.vue')),
  draw: defineAsyncComponent(() => import('./boards/PokerBoard.vue')),
  brag: defineAsyncComponent(() => import('./boards/BragBoard.vue')),
  colormatch: defineAsyncComponent(() => import('./boards/ColorMatchBoard.vue')),
  president: defineAsyncComponent(() => import('./boards/PresidentBoard.vue')),
  palace: defineAsyncComponent(() => import('./boards/PalaceBoard.vue')),
  hearts: defineAsyncComponent(() => import('./boards/HeartsBoard.vue')),
  bombdraw: defineAsyncComponent(() => import('./boards/BombBoard.vue')),
  bingo: defineAsyncComponent(() => import('./boards/BingoBoard.vue')),
  skat: defineAsyncComponent(() => import('./boards/SkatBoard.vue')),
  doppelkopf: defineAsyncComponent(() => import('./boards/DoppelkopfBoard.vue')),
  liarsdice: defineAsyncComponent(() => import('./boards/LiarsBoard.vue')),
  fivedice: defineAsyncComponent(() => import('./boards/FiveDiceBoard.vue')),
  dots: defineAsyncComponent(() => import('./boards/DotsBoard.vue')),
  sketch: defineAsyncComponent(() => import('./boards/SketchBoard.vue')),
  ludo: defineAsyncComponent(() => import('./boards/LudoBoard.vue')),
  ladders: defineAsyncComponent(() => import('./boards/LaddersBoard.vue')),
  bunny: defineAsyncComponent(() => import('./boards/BunnyBoard.vue')),
  resort: defineAsyncComponent(() => import('./boards/ResortBoard.vue')),
  estate: defineAsyncComponent(() => import('./boards/EstateBoard.vue')),
  life: defineAsyncComponent(() => import('./boards/LifeBoard.vue')),
  four: defineAsyncComponent(() => import('./boards/FourBoard.vue')),
  chess: defineAsyncComponent(() => import('./boards/ChessBoard.vue')),
  fleet: defineAsyncComponent(() => import('./boards/FleetBoard.vue')),
  ttt: defineAsyncComponent(() => import('./boards/TttBoard.vue')),
  checkers: defineAsyncComponent(() => import('./boards/CheckersTable.vue')),
  reversi: defineAsyncComponent(() => import('./boards/ReversiTable.vue')),
  mill: defineAsyncComponent(() => import('./boards/MillTable.vue')),
  backgammon: defineAsyncComponent(() => import('./boards/BackgammonTable.vue')),
}

// ---- The clock of a turn that runs out ----
const now = ref(Date.now())
let ticker: number | undefined
onMounted(() => { ticker = window.setInterval(() => { now.value = Date.now() }, 250) })
onBeforeUnmount(() => window.clearInterval(ticker))
const secondsLeft = computed(() => {
  const due = match.value.deadline
  if (!due || due.seat < 0) return undefined
  return Math.max(0, Math.ceil((due.at - now.value) / 1000))
})
const clockName = computed(() => (match.value.deadline && match.value.deadline.seat >= 0 ? match.value.seats[match.value.deadline.seat]?.name : undefined))

// ---- Cards in flight: where they were before a change, flown to where they are after ----
const root = ref<HTMLElement>()
let places: Places | undefined
watch(() => match.value.view, () => { places = notePlaces(root.value) }, { flush: 'pre' })
watch(() => match.value.view, () => {
  if (!places) return
  const who = [...match.value.events].reverse().find(event => event.who !== undefined)?.who
  flyCards(root.value, places, who, match.value.you)
  places = undefined
  soundMove(match.value.game)
}, { flush: 'post' })
// A fresh deal: once the board is there (it loads apart), the cards go round the table from the deck.
onMounted(() => {
  let frames = 0
  const deal = () => {
    if (root.value?.querySelector('[data-card-id],[data-backs]')) {
      flyCards(root.value, notePlaces(undefined), undefined, match.value.you, true)
      soundDeal(match.value.game)
    }
    else if (++frames < 90 && root.value?.isConnected !== false) requestAnimationFrame(deal)
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(deal)
})

// ---- What happened: a line at the seat that moved, the sentence in the log ----
// The board shows the moves; a toast is left only for what was done to the player, and what belongs
// to no seat (a shuffle, the blinds going up), or every move in a game of two without seats shown.
/** How many seats' last moves are shown at once, the older ever fainter. */
const NOTES_KEPT = 4
/** Events whose line at the seat is gone after a moment, not left until that seat moves again (in Color Match, any draw). */
const BRIEF = new Set(['cards.events.drawsPenalty'])
const notes = ref<Record<number, SeatNote>>({})
const strips = ref(0)
provide(SEAT_NOTES, notes)
provide(SEAT_STRIPS, strips)
const toast = ref<{ seq: number; text: string; mine: boolean }>()
let seen = Math.max(0, ...props.snapshot.match!.events.map(event => event.seq))
clearLog()
watch(() => match.value.events, (events: TableEvent[]) => {
  const you = match.value.you
  soundEvents(events.filter(event => event.seq > seen))
  for (const event of events) {
    if (event.seq <= seen) continue
    seen = event.seq
    const text = describeEvent(t, event, match.value.seats)
    const toMe = event.target === you && event.who !== you
    logLine({ seq: event.seq, text, mine: event.who === you || event.target === you })
    // An event that begins something new (a turn's word revealed) clears the seats' last moves.
    if (event.values?.fresh) notes.value = {}
    const seat = event.who ?? event.target
    if (seat !== undefined && seat !== you && strips.value > 0) {
      // Each seat's last move stays until its next; only the latest few are kept.
      const next = { ...notes.value, [seat]: { seq: event.seq, text: describeShort(t, event, match.value.seats, seat) } }
      const kept = Object.entries(next).sort(([, a], [, b]) => b.seq - a.seq).slice(0, NOTES_KEPT)
      notes.value = Object.fromEntries(kept)
      // Drawing a penalty is no move of one's own (and the turn is lost with it): its line goes after a moment, not when that seat moves again.
      if (BRIEF.has(event.key) || (event.key === 'cards.events.drew' && match.value.game === 'colormatch')) {
        const seq = event.seq
        window.setTimeout(() => {
          // By its number: what the ref hands back is a reactive copy, never the same object.
          if (notes.value[seat]?.seq !== seq) return
          const { [seat]: _gone, ...rest } = notes.value
          notes.value = rest
        }, 2400)
      }
    }
    if (toMe || seat === undefined || (strips.value === 0 && event.who !== you)) {
      const shown = { seq: event.seq, text, mine: toMe }
      toast.value = shown
      // Gone after a while, unless a newer one took its place (compared by number: the ref holds a reactive copy).
      window.setTimeout(() => { if (toast.value?.seq === shown.seq) toast.value = undefined }, 2400)
    }
  }
})
</script>

<template>
  <div ref="root" class="flex flex-col gap-2 short:gap-1" :data-match="match.game">
    <div v-if="secondsLeft !== undefined || match.autopilot.length || !snapshot.solo || match.locals" class="flex flex-wrap items-center gap-2">
      <!-- Several people on this phone: whose hands it goes to now. -->
      <span v-if="match.locals" :key="match.turn ? match.you : -1" :class="{ invisible: !match.turn }" class="handover border-2 border-foreground bg-primary px-2 py-0.5 text-sm font-black text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]" data-handover>👉 {{ t('games.cards.people.turn', { name: match.seats[match.you]?.name }) }}</span>
      <span v-if="secondsLeft !== undefined" class="border-2 px-2 py-0.5 font-mono text-sm font-black" :class="secondsLeft <= 5 ? 'border-destructive text-destructive' : 'border-foreground/50'" data-turn-clock>
        <GameIcon name="timer" /> {{ clockName }} {{ secondsLeft }}s
      </span>
      <span v-if="match.autopilot.length" class="text-xs text-muted-foreground"><GameIcon name="signal" /> {{ t('games.cards.autopilotHint') }}</span>
      <Button v-if="!snapshot.solo" type="button" variant="outline" size="sm" class="relative ml-auto" :aria-expanded="chatOpen" data-chat-toggle @click="chatOpen = !chatOpen">
        💬 {{ t('games.cards.chat.title') }}
        <span v-if="unread" class="ml-1 bg-destructive px-1 text-xs font-black text-white" data-chat-unread>{{ unread }}</span>
      </Button>
      <Button v-if="isHost && !snapshot.solo" type="button" variant="outline" size="sm" data-end-match @click="confirmEnd = true">{{ t('games.cards.endMatch') }}</Button>
    </div>

    <!-- One short line at most; the whole story is in the log of the top bar. Over the seats, whose bubbles lift them; its row as tall as the line, though the strip itself takes no room. -->
    <div class="pointer-events-none sticky top-0 z-40 -mb-2 grid h-0 grid-rows-[max-content] justify-items-center overflow-visible short:-mb-1" aria-live="polite">
      <Transition name="toast" mode="out-in">
        <p v-if="toast" :key="toast.seq" class="m-0 max-w-full truncate border-2 border-foreground px-2 py-0.5 text-xs font-bold shadow-[2px_2px_0_var(--hard-shadow)]" :class="toast.mine ? 'bg-primary text-primary-foreground' : 'bg-card'" data-toast>{{ toast.text }}</p>
      </Transition>
    </div>

    <p v-if="session.role === 'client' && session.join === 'lost'" class="m-0 flex flex-wrap items-center gap-2 border-2 border-destructive bg-card p-2 text-sm font-bold" role="alert" data-lost>
      <GameIcon name="warning" /> {{ t('games.cards.pause.youLost') }}
      <Button type="button" size="sm" class="ml-auto" data-rejoin-start @click="rejoin"><GameIcon name="signal" /> {{ t('games.cards.pause.reconnectMe') }}</Button>
    </p>

    <ChatPanel v-if="chatOpen" :chat="snapshot.chat" :you="snapshot.you" />

    <component :is="BOARDS[match.game]" class="min-h-0 flex-1" :match="match" />

    <!-- A phone lost its connection: the game waits until the host lets a bot play, or pairs the phone anew. -->
    <div v-if="match.paused.length" class="fixed inset-0 z-40 grid place-items-center overflow-y-auto bg-black/60 p-4" data-paused>
      <section class="grid w-full max-w-md gap-3 border-2 border-foreground bg-card p-4 shadow-[4px_4px_0_var(--hard-shadow)]" role="alertdialog" aria-modal="true" :aria-label="t('games.cards.pause.title')">
        <strong class="text-lg font-black"><GameIcon name="pause" /> {{ t('games.cards.pause.title') }}</strong>
        <div v-for="player in match.paused" :key="player.id" class="grid gap-2 border-t border-border pt-2" :data-paused-player="player.id">
          <p class="m-0 font-bold"><GameIcon name="signal" /> {{ t('games.cards.pause.lost', { name: player.name }) }}</p>
          <div v-if="isHost" class="grid gap-2 sm:grid-cols-2">
            <Button type="button" data-bot-for @click="host()?.botFor(player.id)"><GameIcon name="bot" /> {{ t('games.cards.pause.botPlays') }}</Button>
            <Button type="button" variant="outline" :aria-pressed="reconnecting === player.id" data-reconnect @click="reconnecting = reconnecting === player.id ? '' : player.id"><GameIcon name="signal" /> {{ t('games.cards.pause.reconnect') }}</Button>
          </div>
        </div>
        <template v-if="isHost && reconnecting">
          <p class="m-0 text-sm">{{ t('games.cards.pause.reconnectHint', { name: reconnectName }) }}</p>
          <HostInvite />
        </template>
        <p v-if="!isHost" class="m-0 text-sm text-muted-foreground" role="status"><GameIcon name="hourglass" /> {{ t('games.cards.pause.waitHost', { name: hostName }) }}</p>
        <Button v-if="isHost" type="button" variant="outline" size="sm" class="justify-self-start" @click="confirmEnd = true">{{ t('games.cards.endMatch') }}</Button>
      </section>
    </div>

    <ScoreboardDrawer v-if="!snapshot.solo" :scores="snapshot.scores" :balances="snapshot.balances" :can-reset="false" />

    <ConfirmDialog
      v-if="confirmEnd"
      :title="t('games.cards.endMatchTitle')"
      :description="t('games.cards.endMatchText')"
      :confirm-label="t('games.cards.endMatch')"
      :cancel-label="t('games.cards.keepPlaying')"
      @confirm="confirmEnd = false; host()?.endMatch()"
      @cancel="confirmEnd = false"
    />
  </div>
</template>

<style scoped>
.handover { animation: handover 0.5s ease-out; }
@keyframes handover { from { transform: scale(1.4); } }
@media (prefers-reduced-motion: reduce) { .handover { animation: none; } }
.toast-enter-active, .toast-leave-active { transition: opacity 0.25s, transform 0.25s; }
.toast-enter-from { opacity: 0; transform: translateY(-0.5rem); }
.toast-leave-to { opacity: 0; }
</style>
