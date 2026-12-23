<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { Button } from '@/components/ui/button'
import { sfx } from '../audio'
import { Random } from '../random'
import PlayingCard from '../cards/ui/PlayingCard.vue'
import ShoeGauge from '../cards/ui/ShoeGauge.vue'
import { blackjackTotal, mask, type Card } from '../cards/engine/card-engine'
import { blackjack, bjChoices, newShoe, type BjAction, type BjState } from '../cards/games/blackjack'
import { CASINOS, type CasinoId } from './data'
import { hiLo, trueCount } from './logic'

/*
 * A seat at a casino's blackjack table: the card table's Black Jack, dealt by the house's rules
 * (decks, soft 17, what a blackjack pays, doubling after a split, surrender, the limits), with the
 * others at the table played by its bots. After each hand the page hears the bet, the count the
 * bet was made at and what it won, and answers with what the pit does about it.
 */
const props = defineProps<{
  casino: CasinoId
  /** The others at the table. */
  bots: number
  chips: number
  cash: number
  seed: string
  /** The counting manual: the count is shown. */
  counting: boolean
  watched: boolean
  /** Turns cash into chips; false if there is not enough. */
  buy: (amount: number) => boolean
  /** A hand is over: what the pit does. */
  hand: (info: { bet: number; trueCount: number; net: number; stack: number; blackjack: boolean }) => 'none' | 'watch' | 'backoff' | 'escort'
}>()
const emit = defineEmits<{ leave: [] }>()
const { t } = useI18n()

const rules = CASINOS[props.casino].blackjack
const BOT_NAMES = ['Dot', 'Hank', 'Lou', 'Mae']
const rng = new Random(props.seed, `bj:${props.casino}:${Date.now()}`)
const seats = [{ id: 'you', name: t('games.vegas.you'), bot: false }, ...Array.from({ length: props.bots }, (_, i) => ({ id: `b${i}`, name: BOT_NAMES[(i + props.casino.length) % 4]!, bot: true }))]
const state = shallowRef<BjState>(blackjack.setup(seats, { ...rules, rounds: 0 }, { rng, tokens: { stacks: [props.chips, ...seats.slice(1).map(() => rules.maxBet * 4)], start: rules.maxBet * 4, rebuys: 'unlimited' }, now: Date.now() }))
const version = ref(0)
type Hand = { cards: Card[]; bet: number; result?: string; paid?: number; total: number }
const v = computed(() => {
  void version.value
  const s = state.value
  return {
    phase: s.phase,
    dealer: mask(s.dealer, false),
    dealerTotal: s.phase === 'play' ? blackjackTotal(s.dealer.filter(card => card.faceUp)).total : blackjackTotal(s.dealer).total,
    hands: s.hands.map(hands => hands.map(hand => ({ ...hand, total: blackjackTotal(hand.cards).total }))) as Hand[][],
    current: s.current,
    stack: s.bank.stacks[0] ?? 0,
    stacks: s.bank.stacks,
    choices: bjChoices(s, 0),
    shoe: s.shoe.length,
    cutAt: s.cutAt,
    cutOut: s.cutOut,
  }
})

// ---- the count ----
let running = 0
let seen = new Set<number>()
let lastShoe = state.value.shoe.length
const shown = ref({ running: 0, true: 0 })
function count() {
  const s = state.value
  if (s.shoe.length > lastShoe) {
    running = 0
    seen = new Set()
  }
  lastShoe = s.shoe.length
  for (const card of [...s.dealer, ...s.hands.flat().flatMap(hand => hand.cards)]) {
    if (!card.faceUp || seen.has(card.id)) continue
    seen.add(card.id)
    running += hiLo(card)
  }
  shown.value = { running, true: Math.round(trueCount(running, s.shoe.length) * 2) / 2 }
}

// ---- playing ----
const bet = ref(Math.min(rules.minBet * 2, Math.max(rules.minBet, props.chips)))
const lastBet = ref(0)
const betAt = ref({ bet: 0, tc: 0 })
const speech = ref<{ who: 'dealer' | 'boss'; text: string }>()
const pit = ref<'none' | 'watch' | 'backoff'>(props.watched ? 'watch' : 'none')
const busy = ref(false)
let timer = 0
onBeforeUnmount(() => window.clearTimeout(timer))

function changed() {
  count()
  version.value++
}

function say(who: 'dealer' | 'boss', key: string) {
  speech.value = { who, text: t(`games.vegas.lines.${key}`) }
}

/** Lets the bots at the table move, one at a time, until it is the player's turn or the hand is over. */
function runBots() {
  window.clearTimeout(timer)
  const s = state.value
  const waiting = blackjack.waiting!(s).filter(seat => seat > 0)
  // The table's bots answer at once (only a remote bot would answer later).
  const action = (waiting.length ? blackjack.bot!(s, waiting[0]!, 'medium', rng) : undefined) as BjAction | undefined
  if (action) {
    busy.value = true
    timer = window.setTimeout(() => {
      blackjack.act(s, waiting[0]!, action, rng, Date.now())
      if (action.type !== 'bet') sfx('flip')
      changed()
      afterMove()
    }, s.phase === 'bet' ? 150 : 520)
    return
  }
  busy.value = false
}

function afterMove() {
  if (state.value.phase === 'settled') settled()
  else runBots()
}

function deal() {
  const s = state.value
  if (s.phase !== 'bet' || busy.value || pit.value === 'backoff') return
  const amount = Math.round(bet.value)
  if (amount < rules.minBet || amount > rules.maxBet || amount > v.value.stack) return
  // A watched player who raises the bet sharply at a good count: the dealer shuffles up.
  const tc = trueCount(running, s.shoe.length)
  if (pit.value === 'watch' && CASINOS[props.casino].shufflesUp && lastBet.value && amount >= lastBet.value * 3 && tc >= 1) {
    newShoe(s, rng)
    lastShoe = 0
    say('dealer', 'shuffleUp')
    sfx('flip')
    changed()
  }
  betAt.value = { bet: amount, tc: trueCount(running, s.shoe.length) }
  lastBet.value = amount
  speech.value = undefined
  blackjack.act(s, 0, { type: 'bet', amount }, rng, Date.now())
  sfx('place')
  changed()
  afterMove()
}

function move(type: 'hit' | 'stand' | 'double' | 'split' | 'surrender') {
  const s = state.value
  if (busy.value || s.phase !== 'play' || s.current.seat !== 0) return
  if (blackjack.act(s, 0, { type }, rng, Date.now())) return
  sfx(type === 'stand' ? 'click' : 'flip')
  changed()
  afterMove()
}

function settled() {
  busy.value = false
  const s = state.value
  const mine = s.hands[0] ?? []
  const staked = mine.reduce((sum, hand) => sum + hand.bet, 0)
  const paid = mine.reduce((sum, hand) => sum + (hand.paid ?? 0), 0)
  const net = paid - staked
  const natural = mine.some(hand => hand.result === 'blackjack')
  if (!mine.length) return
  if (net > 0) sfx(natural ? 'item' : 'coin')
  else if (net < 0) sfx('wrong')
  const answer = props.hand({ bet: betAt.value.bet, trueCount: betAt.value.tc, net, stack: s.bank.stacks[0]!, blackjack: natural })
  if (answer === 'watch' && pit.value !== 'watch') {
    pit.value = 'watch'
    say('boss', 'watching')
  } else if (answer === 'backoff') {
    pit.value = 'backoff'
    say('boss', 'backoff')
  } else if (natural) say('dealer', 'niceHand')
}

function next() {
  const s = state.value
  if (s.phase !== 'settled') return
  blackjack.act(s, -1 as number, { type: 'next' }, rng, Date.now())
  // The player is never out: short of the minimum, more chips are bought, or the table left.
  s.bank.busted[0] = false
  s.bank.out[0] = false
  changed()
  runBots()
}

const buyAmount = ref(Math.min(props.cash, rules.minBet * 20))
function buyIn() {
  const amount = Math.floor(buyAmount.value)
  if (amount <= 0 || !props.buy(amount)) return
  const s = state.value
  s.bank.stacks[0]! += amount
  s.bank.invested[0]! += amount
  s.bank.busted[0] = false
  s.bank.out[0] = false
  sfx('coin')
  changed()
  runBots()
}

const chipsFor = computed(() => [1, 2, 5, 10, 25, 50].map(n => n * rules.minBet).filter(n => n <= Math.min(rules.maxBet, v.value.stack)))
const canBet = computed(() => v.value.phase === 'bet' && !busy.value && pit.value !== 'backoff' && v.value.stack >= rules.minBet)
const short = computed(() => v.value.phase === 'bet' && v.value.stack < rules.minBet)
const myTurn = computed(() => v.value.phase === 'play' && v.value.current.seat === 0 && !busy.value)
const MOVES = ['hit', 'stand', 'double', 'split', 'surrender'] as const
const houseRules = computed(() => [
  t('games.vegas.rules.decks', { n: rules.decks }),
  t('games.vegas.rules.cut', { cut: rules.cut }),
  rules.soft17 === 'S17' ? t('games.vegas.rules.s17') : t('games.vegas.rules.h17'),
  t('games.vegas.rules.pays', { pays: rules.payout }),
  ...(rules.doubleAfterSplit ? [t('games.vegas.rules.das')] : []),
  ...(rules.surrender ? [t('games.vegas.rules.surrender')] : []),
  `$${rules.minBet}–$${rules.maxBet.toLocaleString()}`,
])
// Bets wait until the bots have put theirs.
runBots()
changed()
</script>

<template>
  <div class="flex flex-col gap-2" data-vegas-blackjack>
    <div class="flex flex-wrap items-center gap-1 text-[0.7rem] font-bold">
      <span v-for="rule in houseRules" :key="rule" class="border border-foreground/60 px-1">{{ rule }}</span>
      <span v-if="pit === 'watch'" class="border border-destructive px-1 text-destructive" data-pit-watching>👔 {{ t('games.vegas.pitWatching') }}</span>
    </div>

    <section class="relative flex flex-col justify-between gap-2 border-2 border-foreground bg-[#1f6f43] p-2 text-white shadow-[4px_4px_0_var(--hard-shadow)]">
      <div class="flex items-center justify-between gap-2 text-[0.7rem] font-bold">
        <ShoeGauge :decks="rules.decks" :left="v.shoe" :cut-at="v.cutAt" :cut-out="v.cutOut" />
        <span v-if="counting" data-count>{{ t('games.vegas.count', { running: shown.running > 0 ? `+${shown.running}` : shown.running, true: shown.true > 0 ? `+${shown.true}` : shown.true }) }}</span>
      </div>
      <div class="grid justify-items-center gap-1" data-dealer>
        <span class="text-sm font-black">{{ t('games.cards.dealer') }} · {{ v.dealerTotal }}</span>
        <div class="flex min-h-[var(--card-h)] justify-center">
          <PlayingCard v-for="(card, index) in v.dealer" :key="index" :card="card" />
        </div>
        <p v-if="speech" class="m-0 max-w-full border-2 border-foreground bg-card px-2 py-0.5 text-xs font-bold text-foreground" data-speech>{{ speech.who === 'boss' ? '👔' : '🎩' }} {{ speech.text }}</p>
      </div>
      <div v-if="bots" class="flex flex-wrap justify-center gap-3 text-xs">
        <div v-for="seat in bots" :key="seat" class="grid justify-items-center gap-0.5 opacity-90">
          <span class="font-bold">{{ seats[seat]!.name }}</span>
          <span v-for="(hand, index) in v.hands[seat]" :key="index" class="flex items-center gap-1">
            <span class="flex"><PlayingCard v-for="(card, ci) in hand.cards" :key="ci" :card="card" small /></span>
            <b>{{ hand.total }}</b>
          </span>
        </div>
      </div>
      <div class="flex flex-wrap items-end justify-center gap-2" data-my-hands>
        <div v-for="(hand, index) in v.hands[0]" :key="index" class="grid justify-items-center gap-1 border-2 px-2 py-1" :class="myTurn && v.current.hand === index ? 'border-[#ffd23f] bg-white/15' : 'border-transparent'">
          <div class="flex justify-center"><PlayingCard v-for="card in hand.cards" :key="card.id" :card="card" /></div>
          <span class="text-sm font-black">
            {{ t('games.cards.blackjack.total', { total: hand.total }) }} · ${{ hand.bet }}
            <template v-if="hand.result"> · {{ t(`games.cards.blackjack.results.${hand.result}`) }}</template>
          </span>
        </div>
        <span v-if="!v.hands[0]?.length" class="min-h-[var(--card-h)] text-sm font-bold opacity-80">{{ t('games.cards.blackjack.placeBet', { min: rules.minBet, max: rules.maxBet }) }}</span>
      </div>
    </section>

    <div class="flex flex-wrap items-center gap-1.5 border-2 border-foreground bg-card p-2 shadow-[3px_3px_0_var(--hard-shadow)]">
      <span class="mr-1 font-mono font-black" data-table-stack><GameIcon name="coin" /> ${{ v.stack.toLocaleString() }}</span>
      <template v-if="myTurn">
        <Button v-for="m in MOVES.filter(each => v.choices[each])" :key="m" type="button" class="h-11 flex-1 px-1 font-black" :data-move="m" @click="move(m)">{{ t(`games.cards.blackjack.moves.${m}`) }}</Button>
      </template>
      <template v-else-if="canBet">
        <Button v-for="amount in chipsFor" :key="amount" type="button" size="sm" :variant="bet === amount ? 'default' : 'outline'" class="font-mono font-black" :data-chip="amount" @click="bet = amount">{{ amount }}</Button>
        <input v-model.number="bet" type="number" :min="rules.minBet" :max="Math.min(rules.maxBet, v.stack)" :step="rules.minBet" class="w-20 border-2 border-foreground bg-background px-1 py-1 font-mono" :aria-label="t('games.cards.blackjack.betAmount')" data-bet-input />
        <Button type="button" class="h-10 font-black" data-deal @click="deal">{{ t('games.cards.blackjack.deal', { amount: bet }) }}</Button>
      </template>
      <Button v-else-if="v.phase === 'settled'" type="button" class="h-10 font-black" data-next @click="next">{{ t('games.cards.nextHand') }}</Button>
      <span v-else-if="busy" class="text-sm text-muted-foreground">…</span>
      <template v-if="short || (v.phase !== 'play' && cash > 0)">
        <input v-model.number="buyAmount" type="number" min="1" :max="cash" class="ml-auto w-20 border-2 border-foreground bg-background px-1 py-1 font-mono" :aria-label="t('games.vegas.buyChips')" data-buy-input />
        <Button type="button" size="sm" variant="outline" :disabled="cash <= 0" data-buy @click="buyIn"><GameIcon name="coin" /> {{ t('games.vegas.buyChips') }}</Button>
      </template>
      <Button type="button" size="sm" variant="outline" :class="{ 'ml-auto': !(short || (v.phase !== 'play' && cash > 0)) }" :disabled="v.phase === 'play'" data-leave-table @click="emit('leave')">🚶 {{ t('games.vegas.leaveTable') }}</Button>
    </div>
  </div>
</template>
