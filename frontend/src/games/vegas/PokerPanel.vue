<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { sfx } from '../audio'
import { Random } from '../random'
import PlayingCard from '../cards/ui/PlayingCard.vue'
import { mask } from '../cards/engine/card-engine'
import { options as betOptions, potTotal } from '../cards/engine/betting'
import { holdem, type HoldemAction, type HoldemState } from '../cards/games/texas-holdem'
import { CASINOS, type CasinoId } from './data'

/*
 * The poker room: the card table's Texas Hold'em against three of the house's regulars, played
 * for the chips bought in with. The house takes its cut of every pot the player wins; the house
 * does not mind who wins at poker, so it brings no heat.
 */
const props = defineProps<{
  casino: CasinoId
  chips: number
  seed: string
  /** Takes the buy-in from the player's chips. */
  sit: (amount: number) => boolean
  /** Gives back what is left when the player stands up. */
  stand: (amount: number) => void
  /** A hand was played. */
  played: () => void
}>()
const emit = defineEmits<{ leave: [] }>()
const { t } = useI18n()

const rules = CASINOS[props.casino].poker
const [small, big] = rules.blinds.split('/').map(Number) as [number, number]
const rng = new Random(props.seed, `poker:${props.casino}:${Date.now()}`)
const NAMES = ['Ace', 'Lefty', 'Rosa', 'Doc', 'Kit', 'Vince']
const names = [t('games.vegas.you'), ...[0, 1, 2].map(i => NAMES[(i * 2 + props.casino.length) % NAMES.length]!)]
const state = shallowRef<HoldemState>()
const version = ref(0)
const buyIn = ref(Math.min(props.chips, big * 50))
const rake = ref(0)
let timer = 0
onBeforeUnmount(() => {
  window.clearTimeout(timer)
  standUp(false)
})

function sitDown() {
  const amount = Math.floor(buyIn.value)
  if (amount < big * 10 || !props.sit(amount)) return
  const seats = names.map((name, i) => ({ id: `s${i}`, name, bot: i > 0 }))
  state.value = holdem.setup(seats, { limit: 'nolimit', blinds: rules.blinds, blindTimer: 0, turnTimer: 0 }, { rng, tokens: { stacks: [amount, ...[1, 2, 3].map(i => big * (60 + i * 15))], start: big * 80, rebuys: 'unlimited' }, now: Date.now() })
  sfx('flip')
  changed()
  runBots()
}

function standUp(tell = true) {
  const s = state.value
  if (!s) return
  props.stand(s.bank.stacks[0] ?? 0)
  state.value = undefined
  if (tell) emit('leave')
}

function changed() {
  version.value++
}

const v = computed(() => {
  void version.value
  const s = state.value
  if (!s) return undefined
  return {
    phase: s.phase,
    community: mask(s.community, true),
    holes: s.holes.map((cards, seat) => mask(cards, seat === 0 || s.shown.includes(seat))),
    stacks: s.bank.stacks,
    bets: s.betting.bets,
    folded: s.betting.folded,
    current: s.betting.current,
    dealer: s.dealer,
    pot: potTotal(s.betting),
    won: s.won,
    names: s.handNames,
    can: s.betting.current === 0 ? betOptions(s, 0) : null,
  }
})

let lastHand = 0
function runBots() {
  window.clearTimeout(timer)
  const s = state.value
  if (!s) return
  if (s.phase === 'between') return handOver()
  const seat = s.betting.current
  const busted = s.seats.findIndex((_, i) => i > 0 && s.bank.busted[i])
  const who = busted > 0 ? busted : seat > 0 ? seat : -1
  if (who < 0) return
  const action = holdem.bot!(s, who, rules.bots, rng) as HoldemAction | undefined
  if (!action) return
  timer = window.setTimeout(() => {
    holdem.act(s, who, action, rng, Date.now())
    sfx(action.type === 'fold' ? 'flip' : action.type === 'raise' ? 'coin' : 'click')
    changed()
    runBots()
  }, 650)
}

/** The pot is won: the house takes its cut from the player's share. */
function handOver() {
  const s = state.value!
  if (s.hand === lastHand) return
  lastHand = s.hand
  const won = s.won[0] ?? 0
  if (won > 0) {
    const cut = Math.min(Math.round(won * rules.rake), big * 3)
    s.bank.stacks[0]! -= cut
    rake.value = cut
    sfx('coin')
  } else rake.value = 0
  props.played()
  changed()
}

function act(action: { type: 'fold' } | { type: 'check' } | { type: 'call' } | { type: 'raise'; to: number }) {
  const s = state.value
  if (!s || s.betting.current !== 0) return
  if (holdem.act(s, 0, action, rng, Date.now())) return
  sfx(action.type === 'fold' ? 'flip' : 'click')
  changed()
  runBots()
}

function next() {
  const s = state.value
  if (!s || s.phase !== 'between') return
  // A regular out of chips buys in again; the player, out of chips, has to stand up.
  for (let i = 1; i < s.seats.length; i++) {
    if (s.bank.stacks[i]! < big) {
      s.bank.stacks[i] = big * 80
      s.bank.busted[i] = false
      s.bank.out[i] = false
    }
  }
  if (s.bank.stacks[0]! < big) return standUp()
  s.bank.busted[0] = false
  holdem.act(s, -1 as number, { type: 'next' }, rng, Date.now())
  sfx('flip')
  changed()
  runBots()
}

const raiseTo = ref(0)
const can = computed(() => v.value?.can)
function syncRaise() {
  const c = can.value
  if (c) raiseTo.value = Math.min(c.maxTo, Math.max(c.minTo, raiseTo.value || c.minTo))
}
</script>

<template>
  <div class="flex flex-col gap-2" data-vegas-poker>
    <div class="flex flex-wrap items-center gap-1 text-[0.7rem] font-bold">
      <span class="border border-foreground/60 px-1">{{ t('games.vegas.pokerRules', { small, big }) }}</span>
      <span class="border border-foreground/60 px-1">{{ t('games.vegas.rake', { percent: Math.round(rules.rake * 100) }) }}</span>
    </div>

    <form v-if="!v" class="flex flex-wrap items-center gap-2 border-2 border-foreground bg-card p-3" data-buy-in @submit.prevent="sitDown">
      <span class="text-sm font-bold">{{ t('games.vegas.buyIn', { min: big * 10 }) }}</span>
      <input v-model.number="buyIn" type="number" :min="big * 10" :max="chips" :step="big" class="w-24 border-2 border-foreground bg-background px-1 py-1 font-mono" :aria-label="t('games.vegas.buyIn', { min: big * 10 })" />
      <Button type="submit" :disabled="chips < big * 10" data-sit>{{ t('games.vegas.sit') }}</Button>
      <Button type="button" variant="outline" class="ml-auto" @click="emit('leave')">🚶 {{ t('games.vegas.leaveTable') }}</Button>
      <p v-if="chips < big * 10" class="m-0 w-full text-xs text-muted-foreground">{{ t('games.vegas.needChips', { amount: big * 10 }) }}</p>
    </form>

    <template v-else>
      <section class="grid gap-2 border-2 border-foreground bg-[#1f5f8a] p-2 text-white shadow-[4px_4px_0_var(--hard-shadow)]">
        <div class="grid grid-cols-3 gap-1 text-xs">
          <div v-for="seat in [1, 2, 3]" :key="seat" class="grid justify-items-center gap-0.5 border-2 px-1 py-0.5" :class="[v.current === seat ? 'border-[#ffd23f]' : 'border-transparent', v.folded[seat] ? 'opacity-50' : '']" :data-poker-seat="seat">
            <span class="font-bold">{{ names[seat] }}<template v-if="v.dealer === seat"> Ⓓ</template></span>
            <span class="font-mono">${{ v.stacks[seat] }}</span>
            <span class="flex"><PlayingCard v-for="(card, ci) in v.holes[seat]" :key="ci" :card="card" small /></span>
            <span v-if="v.bets[seat]" class="font-mono text-[#ffd23f]">{{ v.bets[seat] }}</span>
            <span v-if="v.won[seat]" class="font-black text-[#ffd23f]">+{{ v.won[seat] }} <template v-if="v.names[seat]">· {{ v.names[seat] ? t(`games.cards.hands.${v.names[seat]}`) : '' }}</template></span>
          </div>
        </div>
        <div class="grid justify-items-center gap-1">
          <span class="text-sm font-black">{{ t('games.cards.poker.potAmount', { amount: v.pot }) }}</span>
          <div class="flex min-h-[var(--card-h)] justify-center"><PlayingCard v-for="card in v.community" :key="card.id" :card="card" /></div>
        </div>
        <div class="grid justify-items-center gap-1" :class="v.folded[0] ? 'opacity-60' : ''">
          <div class="flex"><PlayingCard v-for="card in v.holes[0]" :key="card.id" :card="card" /></div>
          <span class="text-sm font-black">
            ${{ v.stacks[0] }}<template v-if="v.bets[0]"> · {{ t('games.cards.poker.bet', { amount: v.bets[0] }) }}</template><template v-if="v.dealer === 0"> Ⓓ</template>
            <template v-if="v.won[0]"> · +{{ v.won[0] }}<template v-if="rake"> ({{ t('games.vegas.rakeTaken', { amount: rake }) }})</template></template>
          </span>
        </div>
      </section>

      <div class="flex flex-wrap items-center gap-1.5 border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]">
        <template v-if="can">
          <Button type="button" variant="outline" class="h-11 flex-1 font-black" data-action="fold" @click="act({ type: 'fold' })">{{ t('games.cards.poker.fold') }}</Button>
          <Button v-if="can.canCheck" type="button" class="h-11 flex-1 font-black" data-action="check" @click="act({ type: 'check' })">{{ t('games.cards.poker.check') }}</Button>
          <Button v-else type="button" class="h-11 flex-1 font-black" data-action="call" @click="act({ type: 'call' })">{{ t('games.cards.poker.call', { amount: can.toCall }) }}</Button>
          <template v-if="can.canRaise">
            <input v-model.number="raiseTo" type="range" :min="can.minTo" :max="can.maxTo" :step="big" class="w-24" :aria-label="t('games.cards.poker.raiseTo', { amount: raiseTo })" @focus="syncRaise" @pointerdown="syncRaise" />
            <Button type="button" class="h-11 flex-1 font-black" data-action="raise" @click="syncRaise(); act({ type: 'raise', to: raiseTo })">{{ t('games.cards.poker.raiseTo', { amount: Math.max(can.minTo, Math.min(can.maxTo, raiseTo || can.minTo)) }) }}</Button>
          </template>
        </template>
        <Button v-else-if="v.phase === 'between' || v.phase === 'over'" type="button" class="h-10 font-black" data-next @click="next">{{ t('games.cards.nextHand') }}</Button>
        <span v-else class="text-sm text-muted-foreground">…</span>
        <Button type="button" size="sm" variant="outline" class="ml-auto" :disabled="v.phase !== 'between' && v.phase !== 'over' && !v.folded[0]" data-leave-table @click="standUp()">🚶 {{ t('games.vegas.leaveTable') }}</Button>
      </div>
    </template>
  </div>
</template>
