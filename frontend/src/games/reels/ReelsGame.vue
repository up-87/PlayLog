<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { Random } from '../random'
import { useGameSave, type GameProps, type GameResult, type Level } from '../registry'
import { machine, MACHINE_KINDS, type MachineKind } from './machine'
import SlotMachine from './SlotMachine.vue'

/*
 * Lucky Reels: a row of three one-armed bandits and a cup of coins. Play any of them, as long as
 * the coins last; fill the cup to the goal to win, or cash out whenever, and what is in the cup is
 * the score. The sevens machine keeps a top prize growing with every coin put in anywhere.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

type Kept = { v: 1; level: Level; credits: number; jackpot: number; spins: number }
const START = 100
const GOAL: Record<Level, number> = { easy: 250, medium: 400, hard: 600 }
const RETURN: Record<Level, number> = { easy: 0.97, medium: 0.94, hard: 0.91 }
const JACKPOT_START = 500
const COLORS: Record<MachineKind, string> = { classic: '#b3122e', bells: '#1f6f43', sevens: '#3a2a8f' }

const keeper = useGameSave<Kept>()
const restored = keeper.restored?.v === 1 && keeper.restored.level === props.level ? keeper.restored : undefined
const credits = ref(restored?.credits ?? START)
const jackpot = ref(restored?.jackpot ?? JACKPOT_START)
const spins = ref(restored?.spins ?? 0)
const random = new Random(props.seed, `reels:${props.level}:${spins.value}`)
const next = () => random.next()
// The sevens machine gives a little less back on its line, for the top prize growing on top.
const machines = Object.fromEntries(MACHINE_KINDS.map(kind => [kind, machine(kind, RETURN[props.level] - (kind === 'sevens' ? 0.03 : 0))])) as Record<MachineKind, ReturnType<typeof machine>>
const chosen = ref<MachineKind>('classic')
const goal = GOAL[props.level]
const over = ref(false)
let endTimer = 0
onBeforeUnmount(() => window.clearTimeout(endTimer))

function keep() {
  keeper.save({ v: 1, level: props.level, credits: credits.value, jackpot: jackpot.value, spins: spins.value })
}

function spend(coins: number) {
  credits.value -= coins
  spins.value++
  jackpot.value += coins * 0.25
}

function result(outcome: { win: number; top: boolean }) {
  let win = outcome.win
  if (outcome.top && chosen.value === 'sevens') {
    win = Math.floor(jackpot.value)
    jackpot.value = JACKPOT_START
  }
  credits.value += win
  keep()
  if (credits.value >= goal) end({ outcome: 'WON', score: credits.value })
  else if (credits.value <= 0) end({ outcome: 'LOST', score: 0 })
}

function end(result: GameResult) {
  if (over.value) return
  over.value = true
  endTimer = window.setTimeout(() => emit('finished', result), 1400)
}

const progress = computed(() => Math.min(100, (credits.value / goal) * 100))
</script>

<template>
  <div class="mx-auto flex w-full max-w-xl flex-col items-stretch gap-3" data-reels-game>
    <div class="flex flex-wrap items-center gap-2 border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]">
      <span class="font-mono text-lg font-black" data-credits><GameIcon name="coin" /> {{ credits }}</span>
      <div class="h-3 min-w-24 flex-1 border-2 border-foreground bg-muted" role="progressbar" :aria-valuenow="credits" :aria-valuemax="goal" :aria-label="t('games.reels.goal', { goal })">
        <div class="h-full bg-primary" :style="{ width: `${progress}%` }" />
      </div>
      <span class="text-xs font-bold">{{ t('games.reels.goal', { goal }) }}</span>
      <Button type="button" size="sm" variant="outline" :disabled="over" data-cash-out @click="end({ outcome: 'DONE', score: credits })"><GameIcon name="coin" /> {{ t('games.reels.cashOut') }}</Button>
    </div>

    <div class="grid grid-cols-3 gap-1" role="tablist">
      <button
        v-for="kind in MACHINE_KINDS" :key="kind" type="button" role="tab" :aria-selected="chosen === kind"
        class="border-2 border-foreground px-1 py-1.5 text-xs font-black text-white uppercase shadow-[2px_2px_0_var(--hard-shadow)]"
        :class="chosen === kind ? 'translate-y-0.5 shadow-none' : 'opacity-75'" :style="{ background: COLORS[kind] }" :data-machine="kind"
        @click="chosen = kind"
      >{{ t(`games.reels.machines.${kind}`) }}</button>
    </div>

    <SlotMachine
      :key="chosen" :machine="machines[chosen]" :credits="credits" coin-label="1" :title="t(`games.reels.machines.${chosen}`)" :color="COLORS[chosen]"
      :random="next" keys :disabled="over" :jackpot="chosen === 'sevens' ? Math.floor(jackpot) : undefined"
      @spend="spend" @result="result"
    />
  </div>
</template>
