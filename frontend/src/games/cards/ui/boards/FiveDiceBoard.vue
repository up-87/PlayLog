<script setup lang="ts">
import GameIcon from '../../../GameIcon.vue'
import { vTooltip } from '@/directives/tooltip'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import DieView from '../DieView.vue'
import SeatStrip from '../SeatStrip.vue'
import { BONUS_AT, BOXES, scoreFor, type Box, type Sheet } from '../../games/five-dice'
import type { MatchView } from '../../protocol'
import { act } from '../../session'

/** Five Dice: the dice of the player whose turn it is, and everyone's score sheet. */
type View = {
  dice: number[]; held: boolean[]; rolls: number; current: number; sheets: Sheet[]; round: number; phase: 'play' | 'over'; rollId: number
  last?: { seat: number; box: Box; points: number }; totals: { upper: number; bonus: number; lower: number; total: number }[]
}
const props = defineProps<{ match: MatchView }>()
const { t } = useI18n()
const view = computed(() => props.match.view as View)
const you = computed(() => props.match.you)
const myTurn = computed(() => view.value.phase === 'play' && view.value.current === you.value)
/** The dice kept for the next roll, chosen here until the roll is made. */
const keep = ref<boolean[]>([false, false, false, false, false])
watch(() => [view.value.rollId, view.value.current], () => { keep.value = [...view.value.held] })
/** The roll each die last tumbled in: a die kept stays still. */
const dieRolls = ref<number[]>(new Array(5).fill(view.value.rollId))
watch(() => view.value.rollId, (id) => { dieRolls.value = dieRolls.value.map((roll, index) => (view.value.held[index] ? roll : id)) })
const shownHeld = computed(() => (myTurn.value ? keep.value : view.value.held))
function toggle(index: number) {
  if (!myTurn.value || view.value.rolls === 0 || view.value.rolls >= 3) return
  keep.value = keep.value.map((held, at) => (at === index ? !held : held))
}
const canRoll = computed(() => myTurn.value && view.value.rolls < 3 && !(view.value.rolls > 0 && keep.value.every(Boolean)))
function score(box: Box) {
  if (myTurn.value && view.value.rolls > 0 && view.value.sheets[you.value]?.[box] === undefined) act({ type: 'score', box })
}
const preview = (box: Box) => scoreFor(box, view.value.dice)
const COLS = computed(() => props.match.seats.map((seat, index) => ({ seat, index })))
</script>

<template>
  <div class="flex flex-col gap-2" data-five-dice>
    <div class="board-side">
      <div class="flex justify-between text-xs font-bold text-muted-foreground">
        <span>{{ t('games.cards.fiveDice.round', { round: Math.min(view.round, BOXES.length), total: BOXES.length }) }}</span>
        <span>{{ myTurn ? t('games.cards.yourTurn') : view.phase === 'play' ? t('games.cards.turnOf', { name: match.seats[view.current]?.name }) : '' }}</span>
      </div>
      <SeatStrip v-if="match.seats.length > 1" :seats="match.seats" :you="you" :current="view.phase === 'play' ? view.current : undefined" :autopilot="match.autopilot">
        <template #detail="{ seat }"><span class="font-bold">{{ t('games.cards.points', { count: view.totals[seat]?.total ?? 0 }) }}</span></template>
      </SeatStrip>
      <!-- The tray: the dice, a tap keeping one for the next roll. -->
      <section class="tray grid justify-items-center gap-3 border-2 border-foreground/40 p-3" data-tray>
        <div class="flex min-h-16 items-end justify-center gap-[clamp(0.4rem,2.5vw,1rem)]">
          <button v-for="(die, index) in view.dice" :key="index" type="button" class="p-0" :disabled="!myTurn || view.rolls === 0 || view.rolls >= 3" :aria-pressed="shownHeld[index]" :aria-label="t('games.cards.fiveDice.keep', { face: die })" :data-hold="index" @click="toggle(index)">
            <DieView :value="view.rolls ? die : null" :roll="dieRolls[index]" :held="shownHeld[index] && view.rolls > 0" size="clamp(2.4rem, 12vw, 3.6rem)" />
          </button>
        </div>
        <div class="flex items-center gap-3">
          <Button v-if="myTurn" type="button" class="font-black" :disabled="!canRoll" data-roll @click="act({ type: 'roll', held: keep })"><GameIcon name="dice" /> {{ view.rolls === 0 ? t('games.cards.fiveDice.roll') : t('games.cards.fiveDice.rollAgain') }}</Button>
          <span class="flex gap-1" v-tooltip="t('games.cards.fiveDice.rollsLeft', { count: 3 - view.rolls })" :aria-label="t('games.cards.fiveDice.rollsLeft', { count: 3 - view.rolls })">
            <span v-for="n in 3" :key="n" class="size-3 border-2 border-white/80" :class="n <= view.rolls ? 'bg-white/80' : ''" />
          </span>
        </div>
        <p v-if="myTurn && view.rolls > 0" class="m-0 text-xs font-bold text-white/85">{{ view.rolls < 3 ? t('games.cards.fiveDice.hint') : t('games.cards.fiveDice.mustScore') }}</p>
      </section>
    </div>
    <div class="board-side">
      <table class="sheet w-full border-2 border-foreground/80 bg-card text-sm" data-sheet>
        <thead>
          <tr>
            <th class="text-left">{{ t('games.cards.fiveDice.box') }}</th>
            <th v-for="col in COLS" :key="col.seat.id" class="max-w-16 truncate" :class="{ now: col.index === view.current && view.phase === 'play' }">{{ col.index === you ? t('games.cards.you') : col.seat.name }}</th>
          </tr>
        </thead>
        <tbody>
          <template v-for="(box, row) in BOXES" :key="box">
            <tr :class="{ split: row === 6 }">
              <td class="text-left font-bold">{{ t(`games.cards.fiveDice.boxes.${box}`) }}</td>
              <td v-for="col in COLS" :key="col.seat.id" class="text-center tabular-nums" :class="{ now: col.index === view.current && view.phase === 'play', fresh: view.last?.seat === col.index && view.last.box === box }">
                <template v-if="view.sheets[col.index]?.[box] !== undefined">{{ view.sheets[col.index]![box] }}</template>
                <button v-else-if="col.index === you && myTurn && view.rolls > 0" type="button" class="option w-full font-black" :class="preview(box) ? '' : 'zero'" :data-score-box="box" @click="score(box)">{{ preview(box) }}</button>
                <template v-else-if="col.index === view.current && view.phase === 'play' && view.rolls > 0"><span class="text-muted-foreground/70">{{ preview(box) }}</span></template>
              </td>
            </tr>
            <tr v-if="row === 5" class="sub">
              <td class="text-left text-xs">{{ t('games.cards.fiveDice.bonus', { at: BONUS_AT }) }}</td>
              <td v-for="col in COLS" :key="col.seat.id" class="text-center text-xs tabular-nums">{{ view.totals[col.index]?.bonus || `${view.totals[col.index]?.upper ?? 0}/${BONUS_AT}` }}</td>
            </tr>
          </template>
          <tr class="total">
            <td class="text-left font-black">{{ t('games.cards.fiveDice.total') }}</td>
            <td v-for="col in COLS" :key="col.seat.id" class="text-center font-black tabular-nums">{{ view.totals[col.index]?.total ?? 0 }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>

<style scoped>
.tray { background: radial-gradient(circle at 50% 30%, #1f7a4a, #0f4a2b); box-shadow: inset 0 0 0 4px rgb(0 0 0 / 0.25); }
.sheet { border-collapse: collapse; box-shadow: 3px 3px 0 var(--hard-shadow); }
.sheet th, .sheet td { border-bottom: 1px solid var(--border); padding: 0.15rem 0.35rem; }
.sheet thead th { border-bottom: 2px solid var(--foreground); font-size: 0.75rem; }
.sheet .split td { border-top: 2px solid var(--foreground); }
.sheet .sub td { color: var(--muted-foreground); }
.sheet .total td { border-top: 2px solid var(--foreground); }
.sheet .now { background: color-mix(in srgb, var(--primary) 22%, transparent); }
.sheet .fresh { animation: sheet-fresh 1.2s ease-out; }
.option { color: var(--primary-ink); text-decoration: underline dotted; }
.option:hover { background: var(--primary); color: var(--primary-foreground); }
.option.zero { color: var(--muted-foreground); }
@keyframes sheet-fresh { from { background: var(--primary); } }
@media (prefers-reduced-motion: reduce) { .sheet .fresh { animation: none; } }
</style>
