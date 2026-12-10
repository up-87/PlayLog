<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import ScoreboardDrawer from './ScoreboardDrawer.vue'
import { CARD_GAMES } from '../games'
import type { CardGameId, TableEvent } from '../engine/types'
import type { Snapshot } from '../protocol'
import { host } from '../session'
import { describeEvent } from './describe'

/** A game on: whose turn it is and how long it has, what just happened, the board, and the host's way to end it. */
const props = defineProps<{ snapshot: Snapshot }>()
const { t } = useI18n()
const match = computed(() => props.snapshot.match!)
const isHost = computed(() => props.snapshot.you === props.snapshot.host)
const confirmEnd = ref(false)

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

// ---- Toasts of what happened ----
type Toast = { seq: number; text: string; mine: boolean }
const toasts = ref<Toast[]>([])
let seen = Math.max(0, ...props.snapshot.match!.events.map(event => event.seq))
watch(() => match.value.events, (events: TableEvent[]) => {
  for (const event of events) {
    if (event.seq <= seen) continue
    seen = event.seq
    const text = describeEvent(t, event, match.value.seats)
    const toast = { seq: event.seq, text, mine: event.who === match.value.you || event.target === match.value.you }
    toasts.value = [...toasts.value.slice(-2), toast]
    window.setTimeout(() => { toasts.value = toasts.value.filter(each => each !== toast) }, 3200)
  }
})
</script>

<template>
  <div class="grid gap-2" :data-match="match.game">
    <div class="flex flex-wrap items-center gap-2">
      <strong class="text-base">{{ CARD_GAMES[match.game].icon }} {{ t(`games.${match.game}.name`) }}</strong>
      <span v-if="secondsLeft !== undefined" class="border-2 px-2 py-0.5 font-mono text-sm font-black" :class="secondsLeft <= 5 ? 'border-destructive text-destructive' : 'border-foreground/50'" data-turn-clock>
        ⏱ {{ clockName }} {{ secondsLeft }}s
      </span>
      <span v-if="match.autopilot.length" class="text-xs text-muted-foreground">📡 {{ t('games.cards.autopilotHint') }}</span>
      <Button v-if="isHost" type="button" variant="outline" size="sm" class="ml-auto" data-end-match @click="confirmEnd = true">{{ t('games.cards.endMatch') }}</Button>
    </div>

    <div class="pointer-events-none sticky top-0 z-20 grid justify-items-center gap-1" aria-live="polite">
      <TransitionGroup name="toast">
        <p v-for="toast in toasts" :key="toast.seq" class="m-0 border-2 border-foreground px-3 py-1 text-sm font-bold shadow-[3px_3px_0_var(--hard-shadow)]" :class="toast.mine ? 'bg-primary text-primary-foreground' : 'bg-card'" data-toast>{{ toast.text }}</p>
      </TransitionGroup>
    </div>

    <component :is="BOARDS[match.game]" :match="match" />

    <ScoreboardDrawer :scores="snapshot.scores" :balances="snapshot.balances" :can-reset="false" />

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
.toast-enter-active, .toast-leave-active { transition: opacity 0.25s, transform 0.25s; }
.toast-enter-from { opacity: 0; transform: translateY(-0.5rem); }
.toast-leave-to { opacity: 0; }
</style>
