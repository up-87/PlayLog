<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { GO_ON, RESULT_ACTION, useGameSave, type GameProps, type GameResult } from '../registry'
import type { Card, PokerHand } from '../cards/engine/card-engine'
import PlayingCard from '../cards/ui/PlayingCard.vue'
import SortButtons from '../cards/ui/SortButtons.vue'
import { flyCards, notePlaces } from '../cards/ui/flights'
import { countUp, drop, flyTo, pop, reduced, shake, throwAway } from './motion'
import {
  BOSS_ICONS, bossOf, deckFor, evaluate, firstLevels, fullDeck, HAND_VALUES, handValue, MOD_SLOTS, MODS, payout, REROLL_COST,
  muted, roundLimits, RULES, runningAfter, score, sellPrice, shopOffers, sortCards, target,
  type Boss, type HandLevels, type Mod, type ModKey, type Offer, type Scored, type Stage, type Step,
} from './logic'

/** [endless]: no last floor; the run is played for its best single hand. */
const props = defineProps<GameProps & { endless?: boolean }>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()

const rules = RULES[props.level]
/** How long each step of the scoring is shown. */
const STEP_MS = 280

type Phase = 'play' | 'scoring' | 'cleared' | 'shop' | 'over'
const phase = ref<Phase>('play')
const floor = ref(1)
const stage = ref<Stage>(0)
const money = ref(rules.money)
const mods = ref<Mod[]>([])
const levels = ref<HandLevels>(firstLevels())
const runTotal = ref(0)
/** The best single hand of the run: endless play's score. */
const bestHand = ref(0)
let nextModId = 1000

// The round.
const deck = ref<Card[]>([])
const hand = ref<Card[]>([])
const selected = ref<number[]>([])
const roundScore = ref(0)
const handsLeft = ref(0)
const discardsLeft = ref(0)
const sortBy = ref<'rank' | 'suit'>('rank')

// The scoring shown.
const played = ref<Card[]>([])
const scored = ref<Scored>()
const stepIndex = ref(0)
const totalShown = ref<number>()

// Between rounds.
const cashed = ref<ReturnType<typeof payout>>()
const offers = ref<(Offer & { sold?: boolean })[]>([])
const rerolls = ref(0)
const picked = ref<number>()
const showHands = ref(false)
const won = ref(false)

const floorLabel = computed(() => (props.endless ? t('games.rogue.floorEndless', { floor: floor.value }) : t('games.rogue.floor', { floor: floor.value, floors: rules.floors })))
const boss = computed<Boss | undefined>(() => (stage.value === 2 ? bossOf(props.seed, props.level, floor.value) : undefined))
const goal = computed(() => target(floor.value, stage.value, rules))
const limits = computed(() => roundLimits(rules, mods.value, boss.value))
const progress = computed(() => Math.min(100, (shownScore.value / goal.value) * 100))

let alive = true
const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms))

// ---- Motion ----
const root = ref<HTMLElement>()
const find = (selector: string) => root.value?.querySelector<HTMLElement>(selector) ?? null
const findAll = (selector: string) => [...(root.value?.querySelectorAll<HTMLElement>(selector) ?? [])]
/** The round's score and the money as shown: they count up to the real ones. */
const shownScore = ref(0)
const shownMoney = ref(rules.money)
watch(roundScore, (to, from) => (to < from ? (shownScore.value = to) : countUp(from, to, 600, (value) => (shownScore.value = value), () => alive)))
watch(money, (to, from) => {
  countUp(from, to, 400, (value) => (shownMoney.value = value), () => alive)
  pop(find('[data-money]'))
})
watch(handsLeft, (to, from) => { if (to < from) pop(find('[data-hands]')) })
watch(discardsLeft, (to, from) => { if (to < from) pop(find('[data-discards]')) })
/** The round's banner as it starts, sliding over the felt: once a round, gone when it has passed or a card is picked. */
const banner = ref(0)
const bannerOn = ref(false)
/** How long the banner is in sight; its animation (rogue-banner) lasts as long. */
const BANNER_MS = 2600
watch(() => selected.value.length, (count) => { if (count) bannerOn.value = false })
/** A change floated over a mod outside the scoring, e.g. a growing mod. */
const modFloat = ref<{ id: number; text: string; key: number }>()

/** Cards fly from where they were before [change] to where it puts them: dealt, drawn, played. */
async function withFlights(change: () => void, dealing = false) {
  const before = notePlaces(root.value)
  change()
  await nextTick()
  flyCards(root.value, before, undefined, 0, dealing)
}

function startRound() {
  const limit = limits.value
  deck.value = deckFor(props.seed, props.level, floor.value, stage.value)
  hand.value = []
  selected.value = []
  played.value = []
  scored.value = undefined
  totalShown.value = undefined
  roundScore.value = 0
  handsLeft.value = limit.hands
  discardsLeft.value = limit.discards
  phase.value = 'play'
  const shown = ++banner.value
  bannerOn.value = true
  window.setTimeout(() => { if (banner.value === shown) bannerOn.value = false }, BANNER_MS)
  void withFlights(draw, true)
  persist()
}

function draw() {
  const missing = Math.max(0, limits.value.handSize - hand.value.length)
  hand.value = sortCards([...hand.value, ...deck.value.splice(0, missing)], sortBy.value)
}

function toggle(card: Card) {
  if (phase.value !== 'play') return
  const at = selected.value.indexOf(card.id)
  sfx('click')
  if (at >= 0) selected.value.splice(at, 1)
  else if (selected.value.length < limits.value.maxPlay) selected.value.push(card.id)
}

function sort(by: 'rank' | 'suit') {
  sortBy.value = by
  hand.value = sortCards(hand.value, by)
  if (phase.value === 'play') persist()
}

const chosen = computed(() => hand.value.filter((card) => selected.value.includes(card.id)))
/** The poker hand the chosen cards make, before they are played. */
const preview = computed(() => {
  if (phase.value === 'scoring' && scored.value) return { hand: scored.value.hand, ...runningAfter(scored.value, stepIndex.value) }
  if (!chosen.value.length) return undefined
  const made = evaluate(chosen.value).hand
  return { hand: made, ...handValue(made, levels.value[made]) }
})

async function playHand() {
  if (phase.value !== 'play' || !chosen.value.length || handsLeft.value <= 0) return
  const cards = chosen.value
  handsLeft.value--
  const result = score(cards, {
    mods: mods.value, levels: levels.value, boss: boss.value,
    handsLeft: handsLeft.value, discardsLeft: discardsLeft.value, money: money.value,
  })
  bestHand.value = Math.max(bestHand.value, result.total)
  // Kept as it will be once the scoring has been shown, so leaving midway changes nothing.
  const after = roundScore.value + result.total
  const kept = hand.value.filter((card) => !selected.value.includes(card.id))
  persist({
    hand: kept.map((card) => card.id),
    roundScore: after,
    runTotal: runTotal.value + result.total,
    mods: mods.value.map((mod) => (mod.key === 'learner' ? { ...mod, grown: mod.grown + 1 } : { ...mod })),
    phase: after >= goal.value ? 'cleared' : 'play',
  })
  scored.value = result
  stepIndex.value = 0
  totalShown.value = undefined
  phase.value = 'scoring'
  await withFlights(() => {
    hand.value = hand.value.filter((card) => !selected.value.includes(card.id))
    selected.value = []
    played.value = cards
  })
  await wait(STEP_MS * 1.5)
  for (let i = 1; i <= result.steps.length && alive; i++) {
    stepIndex.value = i
    await nextTick()
    hit(result.steps[i - 1]!)
    await wait(STEP_MS)
  }
  if (!alive) return
  totalShown.value = result.total
  await wait(STEP_MS * 2)
  if (!alive) return
  // The total flies into the round's bar, which counts up; the played cards are thrown away.
  await flyTo(find('[data-total] span'), find('[data-progress]'), 420)
  if (!alive) return
  totalShown.value = undefined
  roundScore.value += result.total
  runTotal.value += result.total
  const learner = mods.value.find((mod) => mod.key === 'learner')
  if (learner) {
    learner.grown++
    modFloat.value = { id: learner.id, text: '+1', key: Date.now() }
  }
  throwAway(findAll('[data-played] [data-card-id]'))
  played.value = []
  scored.value = undefined
  await wait(STEP_MS * 2)
  if (!alive) return
  if (roundScore.value >= goal.value) {
    cashed.value = payout(stage.value, handsLeft.value, money.value, mods.value)
    phase.value = 'cleared'
  } else if (handsLeft.value <= 0) {
    drop(findAll('[data-hand] .playing-card'))
    await wait(reduced() ? 0 : 900)
    if (alive) finish(false)
  } else {
    phase.value = 'play'
    void withFlights(draw)
  }
}

/** A step of the scoring as it happens: its card or mod wiggles, the number it changes pops. */
function hit(shown: Step) {
  const element = shown.source === 'card' ? find(`[data-played-id="${shown.id}"]`) : find(`[data-mod-id="${shown.id}"]`)
  if (shown.muted) {
    shake(element)
    sfx('wrong')
    return
  }
  pop(element, true)
  sfx(shown.mult || shown.times ? 'pop' : 'coin')
  if (shown.points) pop(find('[data-points]'))
  if (shown.mult || shown.times) pop(find('[data-mult]'))
}

function discard() {
  if (phase.value !== 'play' || !chosen.value.length || discardsLeft.value <= 0) return
  discardsLeft.value--
  sfx('flip')
  throwAway(selected.value.map((id) => find(`[data-hand] [data-card-id="${id}"]`)).filter((element) => !!element), 1, 40)
  void withFlights(() => {
    hand.value = hand.value.filter((card) => !selected.value.includes(card.id))
    selected.value = []
    draw()
  })
  persist()
}

const cashTotal = computed(() => (cashed.value ? cashed.value.reward + cashed.value.hands + cashed.value.interest + cashed.value.bank : 0))

async function cashOut() {
  if (!cashed.value) return
  const amount = cashTotal.value
  await flyTo(find('[data-cash-out]'), find('[data-money]'), 450)
  if (!alive) return
  money.value += amount
  cashed.value = undefined
  if (!props.endless && floor.value === rules.floors && stage.value === 2) {
    finish(true)
    return
  }
  rerolls.value = 0
  picked.value = undefined
  pickedOffer.value = undefined
  offers.value = shopOffers(props.seed, props.level, floor.value, stage.value, 0, mods.value)
  phase.value = 'shop'
  persist()
}

/** The round after the shop. */
const upcoming = computed(() => {
  const nextStage = ((stage.value + 1) % 3) as Stage
  const nextFloor = stage.value === 2 ? floor.value + 1 : floor.value
  return { floor: nextFloor, stage: nextStage, goal: target(nextFloor, nextStage, rules), boss: nextStage === 2 ? bossOf(props.seed, props.level, nextFloor) : undefined }
})

function nextRound() {
  const next = upcoming.value
  floor.value = next.floor
  stage.value = next.stage
  picked.value = undefined
  pickedOffer.value = undefined
  startRound()
}

const rerollCost = computed(() => REROLL_COST + rerolls.value)
function reroll() {
  if (money.value < rerollCost.value) return
  money.value -= rerollCost.value
  rerolls.value++
  pickedOffer.value = undefined
  offers.value = shopOffers(props.seed, props.level, floor.value, stage.value, rerolls.value, mods.value)
  persist()
}

function canBuy(offer: Offer & { sold?: boolean }) {
  return !offer.sold && money.value >= offer.cost && (offer.kind !== 'mod' || mods.value.length < MOD_SLOTS)
}

async function buy(offer: Offer & { sold?: boolean }, index: number) {
  if (!canBuy(offer)) {
    shake(find(`[data-offer-index="${index}"]`))
    return
  }
  money.value -= offer.cost
  offer.sold = true
  sfx('coin')
  pickedOffer.value = undefined
  const icon = find(`[data-offer-index="${index}"] [data-offer-icon]`)
  if (offer.kind === 'mod') {
    const mod: Mod = { id: nextModId++, key: offer.key, grown: 0 }
    mods.value.push(mod)
    persist()
    await nextTick()
    const slot = find(`[data-mod-id="${mod.id}"]`)
    slot?.style.setProperty('visibility', 'hidden')
    await flyTo(icon, slot, 500)
    slot?.style.removeProperty('visibility')
    pop(slot, true)
  } else {
    levels.value[offer.hand]++
    persist()
    await flyTo(icon, find('[data-hand-table]'), 500)
    pop(find('[data-hand-table]'), true)
  }
}

const selling = ref<number>()
async function sell(mod: Mod) {
  if (phase.value !== 'shop' || selling.value !== undefined) return
  selling.value = mod.id
  picked.value = undefined
  await wait(reduced() ? 0 : 260)
  selling.value = undefined
  money.value += sellPrice(mod.key)
  mods.value = mods.value.filter((owned) => owned.id !== mod.id)
  persist()
}

function finish(cleared: boolean) {
  won.value = cleared
  phase.value = 'over'
  if (props.endless) {
    emit('finished', { outcome: 'DONE', score: bestHand.value, text: t('games.rogue.endlessOut', { floor: floor.value, best: bestHand.value.toLocaleString(), score: runTotal.value.toLocaleString() }) })
    return
  }
  if (cleared) offerEndless()
  emit('finished', cleared
    ? { outcome: 'WON', score: runTotal.value }
    : { outcome: 'DONE', score: runTotal.value, text: t('games.rogue.reached', { floor: floor.value, score: runTotal.value.toLocaleString() }) })
}

// ---- What the scoring shows ----

/** The step just shown, to float its change over its card or mod. */
const step = computed<Step | undefined>(() => (phase.value === 'scoring' && stepIndex.value > 0 ? scored.value?.steps[stepIndex.value - 1] : undefined))
function stepLabel(shown: Step): string {
  if (shown.muted) return '✕'
  if (shown.points) return `+${shown.points}`
  if (shown.mult) return `+${shown.mult} ${t('games.rogue.mult')}`
  if (shown.times) return `×${shown.times}`
  return '↻'
}
const stepKind = (shown: Step) => (shown.muted ? 'muted' : shown.points ? 'points' : 'mult')

const pickedMod = computed(() => mods.value.find((mod) => mod.id === picked.value))
/** An offer in the shop whose whole text is shown, as a card has room for three lines only. */
const pickedOffer = ref<number>()
const offerInfo = computed(() => {
  const offer = pickedOffer.value === undefined ? undefined : offers.value[pickedOffer.value]
  return offer?.kind === 'mod' ? offer : undefined
})
function pickOffer(index: number) {
  picked.value = undefined
  pickedOffer.value = pickedOffer.value === index ? undefined : index
}
function pickMod(id: number | undefined) {
  pickedOffer.value = undefined
  picked.value = picked.value === id ? undefined : id
}
const modName = (key: ModKey) => t(`games.rogue.mods.${key}.name`)
const modText = (mod: { key: ModKey; grown?: number }) => t(`games.rogue.mods.${mod.key}.text`, { grown: mod.grown ?? 0 })
const handName = (made: PokerHand) => t(`games.cards.hands.${made}`)
const formatMult = (mult: number) => (Number.isInteger(mult) ? String(mult) : mult.toFixed(1))

// ---- Kept on this device, to go on with later ----

/** The run at a settled point: in a round (its hand drawn up again as it goes on), its payout waiting, or the shop. */
type Snapshot = {
  v: 1
  phase: 'play' | 'cleared' | 'shop'
  floor: number
  stage: Stage
  money: number
  mods: Mod[]
  levels: HandLevels
  runTotal: number
  bestHand: number
  nextModId: number
  deck: number[]
  hand: number[]
  roundScore: number
  handsLeft: number
  discardsLeft: number
  sortBy: 'rank' | 'suit'
  offers: (Offer & { sold?: boolean })[]
  rerolls: number
}
const keeper = useGameSave<Snapshot>()

function persist(over: Partial<Snapshot> = {}) {
  const settled = phase.value === 'play' || phase.value === 'scoring' ? 'play' : phase.value
  if (settled !== 'over') keeper.save(snapshot({ phase: settled, ...over }))
}
function snapshot(over: Partial<Snapshot> & Pick<Snapshot, 'phase'>): Snapshot {
  return JSON.parse(JSON.stringify({
    v: 1,
    floor: floor.value,
    stage: stage.value,
    money: money.value,
    mods: mods.value,
    levels: levels.value,
    runTotal: runTotal.value,
    bestHand: bestHand.value,
    nextModId,
    deck: deck.value.map((card) => card.id),
    hand: hand.value.map((card) => card.id),
    roundScore: roundScore.value,
    handsLeft: handsLeft.value,
    discardsLeft: discardsLeft.value,
    sortBy: sortBy.value,
    offers: offers.value,
    rerolls: rerolls.value,
    ...over,
  } satisfies Snapshot)) as Snapshot
}

/** A run won goes on as endless play, from the shop after the last boss. */
const goOn = inject(GO_ON, undefined)
const offerResult = inject(RESULT_ACTION, undefined)
function offerEndless() {
  if (props.endless || !goOn || !offerResult) return
  const state = snapshot({ phase: 'shop', offers: shopOffers(props.seed, props.level, floor.value, stage.value, 0, mods.value), rerolls: 0 })
  offerResult({ label: `∞ ${t('games.rogue.goOn')}`, run: () => goOn('rogue-endless', state) })
}
/** Back where [kept] left off; false if it is not a run this game can read. */
function restore(kept: Snapshot | undefined): boolean {
  if (kept?.v !== 1) return false
  const cards = new Map(fullDeck().map((card) => [card.id, card]))
  const byId = (ids: number[]) => ids.map((id) => cards.get(id)).filter((card): card is Card => !!card)
  floor.value = kept.floor
  stage.value = kept.stage
  money.value = kept.money
  shownMoney.value = kept.money
  mods.value = kept.mods
  levels.value = { ...firstLevels(), ...kept.levels }
  runTotal.value = kept.runTotal
  bestHand.value = kept.bestHand ?? 0
  nextModId = kept.nextModId
  sortBy.value = kept.sortBy
  deck.value = byId(kept.deck)
  hand.value = sortCards(byId(kept.hand), kept.sortBy)
  roundScore.value = kept.roundScore
  shownScore.value = kept.roundScore
  handsLeft.value = kept.handsLeft
  discardsLeft.value = kept.discardsLeft
  offers.value = kept.offers
  rerolls.value = kept.rerolls
  if (kept.phase === 'cleared') {
    cashed.value = payout(stage.value, handsLeft.value, money.value, mods.value)
    phase.value = 'cleared'
  } else if (kept.phase === 'shop') {
    phase.value = 'shop'
  } else if (handsLeft.value <= 0 && roundScore.value < goal.value) {
    // Left while its last hand was scored, short of the target: the run is over.
    finish(false)
  } else {
    phase.value = 'play'
    draw()
  }
  return true
}

function onKey(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement || event.metaKey || event.ctrlKey || event.altKey) return
  if (phase.value !== 'play') return
  const digit = Number(event.key)
  if (digit >= 1 && digit <= hand.value.length) {
    toggle(hand.value[digit - 1]!)
  } else if (event.key === 'Enter') {
    void playHand()
  } else if (event.key === 'x' || event.key === 'X' || event.key === 'Backspace') {
    discard()
  } else return
  event.preventDefault()
}

onMounted(() => {
  if (!restore(keeper.restored)) startRound()
  window.addEventListener('keydown', onKey)
})
watch(modFloat, (shown) => { if (shown) window.setTimeout(() => { if (modFloat.value === shown) modFloat.value = undefined }, 800) })
onBeforeUnmount(() => {
  alive = false
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <div ref="root" class="rogue mx-auto flex w-full max-w-[40rem] flex-col gap-2 select-none" data-rogue>
    <!-- The round: floor and stage, target and score, hands, discards and money. -->
    <div class="grid grid-cols-[1fr_auto] gap-2">
      <div class="rogue-panel grid gap-1 px-2 py-1.5" :class="boss ? 'rogue-boss' : ''" data-round>
        <div class="flex items-baseline gap-2 font-mono text-xs font-bold tracking-wider uppercase">
          <span>{{ floorLabel }}</span>
          <span class="text-muted-foreground">·</span>
          <span :class="boss ? 'text-[#ff5d73]' : 'text-primary'">{{ t(`games.rogue.stages.${stage}`) }}</span>
          <span class="ml-auto text-muted-foreground"><GameIcon name="target" /> {{ goal.toLocaleString() }}</span>
        </div>
        <div class="relative h-5 border-2 border-foreground/70 bg-background" data-progress>
          <div class="rogue-bar absolute inset-y-0 left-0" :style="{ width: `${progress}%` }" />
          <span class="absolute inset-0 grid place-items-center font-mono text-xs font-black tabular-nums mix-blend-difference text-white">{{ shownScore.toLocaleString() }}</span>
        </div>
        <p v-if="boss" class="m-0 text-xs font-bold" data-boss>
          <span class="mr-1 inline-grid size-5 place-items-center bg-[#ff5d73] text-[11px] text-black">{{ BOSS_ICONS[boss] }}</span>{{ t(`games.rogue.bosses.${boss}`) }}
        </p>
      </div>
      <div class="grid grid-cols-3 gap-1 text-center font-mono">
        <div class="rogue-stat" v-tooltip="t('games.rogue.hands')"><span>✋</span><b class="text-[#4da3ff]" data-hands>{{ handsLeft }}</b></div>
        <div class="rogue-stat" v-tooltip="t('games.rogue.discards')"><span><GameIcon name="trash" /></span><b class="text-[#ff5d73]" data-discards>{{ discardsLeft }}</b></div>
        <div class="rogue-stat" v-tooltip="t('games.rogue.money')"><span><GameIcon name="coin" /></span><b class="text-primary" data-money>${{ shownMoney }}</b></div>
      </div>
    </div>

    <!-- The mods, applied from left to right. -->
    <div class="grid grid-cols-[repeat(5,1fr)_auto] gap-1" data-mods>
      <button
        v-for="slot in MOD_SLOTS"
        :key="slot"
        type="button"
        class="rogue-mod relative grid h-[min(3rem,7svh)] place-items-center text-xl"
        :class="{ empty: !mods[slot - 1], picked: mods[slot - 1] && picked === mods[slot - 1]!.id, active: step && step.source === 'mod' && mods[slot - 1]?.id === step.id, selling: mods[slot - 1] && selling === mods[slot - 1]!.id }"
        :disabled="!mods[slot - 1]"
        :aria-label="mods[slot - 1] ? modName(mods[slot - 1]!.key) : t('games.rogue.freeSlot')"
        :data-mod="mods[slot - 1]?.key"
        :data-mod-id="mods[slot - 1]?.id"
        @click="pickMod(mods[slot - 1]?.id)"
      >
        <template v-if="mods[slot - 1]">
          <span>{{ MODS[mods[slot - 1]!.key].icon }}</span>
          <span v-if="mods[slot - 1]!.key === 'learner'" class="absolute right-0.5 bottom-0 font-mono text-[10px] font-black">+{{ mods[slot - 1]!.grown }}</span>
          <span
            v-if="step && step.source === 'mod' && mods[slot - 1]!.id === step.id"
            :key="stepIndex"
            class="rogue-float pointer-events-none absolute -top-3 left-1/2 z-10 font-mono text-sm font-black whitespace-nowrap"
            :class="stepKind(step)"
          >{{ stepLabel(step) }}</span>
          <span
            v-if="modFloat && modFloat.id === mods[slot - 1]!.id"
            :key="modFloat.key"
            class="rogue-float mult pointer-events-none absolute -top-3 left-1/2 z-10 font-mono text-sm font-black whitespace-nowrap"
          >{{ modFloat.text }}</span>
        </template>
      </button>
      <button type="button" class="rogue-mod grid place-items-center px-2 text-lg" :aria-label="t('games.rogue.handTable')" v-tooltip="t('games.rogue.handTable')" data-hand-table @click="showHands = !showHands">📊</button>
    </div>

    <!-- The middle: the hand being scored, the round's payout, or the shop. -->
    <div class="rogue-felt relative grid min-h-[min(13rem,30svh)] content-center gap-2 overflow-hidden p-2" data-table-felt>
      <div v-if="bannerOn && phase === 'play'" :key="banner" class="rogue-banner pointer-events-none absolute inset-x-0 top-1/3 z-20 grid justify-items-center gap-0.5 py-2 text-center" :class="boss ? 'boss' : ''" aria-hidden="true">
        <b class="font-mono text-lg tracking-widest uppercase">{{ floorLabel }} · {{ t(`games.rogue.stages.${stage}`) }}</b>
        <span class="font-mono text-sm"><GameIcon name="target" /> {{ goal.toLocaleString() }}<template v-if="boss"> · {{ BOSS_ICONS[boss] }} {{ t(`games.rogue.bosses.${boss}`) }}</template></span>
      </div>
      <div v-if="offerInfo" class="rogue-panel absolute inset-x-1 top-1 z-30 flex items-center gap-2 px-2 py-1 text-sm text-foreground" data-offer-info>
        <span class="text-lg">{{ MODS[offerInfo.key].icon }}</span>
        <span class="min-w-0 flex-1"><b>{{ modName(offerInfo.key) }}</b> — {{ modText({ key: offerInfo.key }) }}</span>
        <button type="button" class="rogue-button shrink-0 bg-card" @click="pickedOffer = undefined">✕</button>
      </div>
      <div v-if="pickedMod" class="rogue-panel absolute inset-x-1 top-1 z-30 flex items-center gap-2 px-2 py-1 text-sm text-foreground" data-mod-info>
        <span class="text-lg">{{ MODS[pickedMod.key].icon }}</span>
        <span class="min-w-0 flex-1"><b>{{ modName(pickedMod.key) }}</b> — {{ modText(pickedMod) }}</span>
        <button v-if="phase === 'shop'" type="button" class="rogue-button shrink-0 bg-[#ff5d73] text-black" data-sell @click="sell(pickedMod)">{{ t('games.rogue.sell', { price: sellPrice(pickedMod.key) }) }}</button>
      </div>
      <div v-if="showHands" class="absolute inset-0 z-20 overflow-auto bg-card p-2 text-foreground" data-hands-table>
        <div class="mb-1 flex items-center"><b class="flex-1">{{ t('games.rogue.handTable') }}</b><button type="button" class="rogue-button bg-card" @click="showHands = false">✕</button></div>
        <table class="w-full font-mono text-xs">
          <tr v-for="made in (Object.keys(HAND_VALUES) as PokerHand[]).slice().reverse()" :key="made">
            <td class="py-0.5 font-sans font-bold">{{ handName(made) }}</td>
            <td class="text-muted-foreground">{{ t('games.rogue.lvl', { level: levels[made] }) }}</td>
            <td class="text-right"><span class="text-[#4da3ff]">{{ handValue(made, levels[made]).points }}</span> × <span class="text-[#ff5d73]">{{ handValue(made, levels[made]).mult }}</span></td>
          </tr>
        </table>
      </div>

      <template v-if="phase === 'play' || phase === 'scoring'">
        <div class="grid justify-items-center gap-1" data-score-panel>
          <p class="m-0 h-5 font-bold">
            <template v-if="preview">{{ handName(preview.hand) }} <span class="text-xs text-muted-foreground">{{ t('games.rogue.lvl', { level: levels[preview.hand] }) }}</span></template>
            <span v-else class="text-sm font-normal text-muted-foreground">{{ t('games.rogue.pick', { count: limits.maxPlay }) }}</span>
          </p>
          <div class="flex items-center gap-2 font-mono text-2xl font-black tabular-nums">
            <span class="rogue-points min-w-20 px-2 text-right" data-points>{{ preview?.points ?? 0 }}</span>
            <span>×</span>
            <span class="rogue-mult min-w-20 px-2" data-mult>{{ formatMult(preview?.mult ?? 0) }}</span>
          </div>
          <p class="m-0 h-8 font-mono text-2xl font-black text-primary" data-total>
            <span v-if="totalShown !== undefined" class="rogue-total inline-block">{{ totalShown.toLocaleString() }}</span>
          </p>
        </div>
        <div class="flex h-[calc(var(--cw)*1.4+1rem)] items-end justify-center gap-1" data-played>
          <div v-for="card in played" :key="card.id" class="relative" :class="scored?.scoring.includes(card.id) ? 'rogue-scoring' : 'opacity-50'" :data-played-id="card.id">
            <PlayingCard :card="card" :selected="step?.source === 'card' && step.id === card.id" />
            <span
              v-if="step && step.source === 'card' && step.id === card.id"
              :key="stepIndex"
              class="rogue-float pointer-events-none absolute -top-4 left-1/2 z-10 font-mono text-base font-black whitespace-nowrap"
              :class="stepKind(step)"
            >{{ stepLabel(step) }}</span>
          </div>
        </div>
      </template>

      <div v-else-if="phase === 'cleared' && cashed" class="grid gap-1 font-mono text-sm" data-cleared>
        <p class="rogue-stamp m-0 text-center text-lg font-black text-primary">{{ t('games.rogue.cleared') }}</p>
        <div class="rogue-row" style="--i: 1"><span><GameIcon name="target" /> {{ t(`games.rogue.stages.${stage}`) }}</span><b>{{ '●'.repeat(cashed.reward) }} ${{ cashed.reward }}</b></div>
        <div v-if="cashed.hands" class="rogue-row" style="--i: 2"><span>✋ {{ t('games.rogue.handsLeft', { count: cashed.hands }) }}</span><b>${{ cashed.hands }}</b></div>
        <div v-if="cashed.interest" class="rogue-row" style="--i: 3"><span>📈 {{ t('games.rogue.interest') }}</span><b>${{ cashed.interest }}</b></div>
        <div v-if="cashed.bank" class="rogue-row" style="--i: 4"><span><GameIcon name="bank" /> {{ modName('bank') }}</span><b>${{ cashed.bank }}</b></div>
        <button type="button" class="rogue-button rogue-row-in mt-1 justify-self-center bg-primary px-6 py-2 text-base text-primary-foreground" style="--i: 5" data-cash-out @click="cashOut">{{ t('games.rogue.cashOut', { amount: cashTotal }) }}</button>
      </div>

      <div v-else-if="phase === 'shop'" class="grid gap-2" data-shop>
        <div class="grid grid-cols-3 gap-2">
          <div
            v-for="(offer, index) in offers"
            :key="`${rerolls}-${index}`"
            class="rogue-offer grid grid-rows-[auto_auto_1fr_auto] gap-1 p-1.5 text-center"
            :class="{ sold: offer.sold, picked: pickedOffer === index }"
            :style="{ '--i': index }"
            :data-offer="offer.kind === 'mod' ? offer.key : `upgrade-${offer.hand}`"
            :data-offer-index="index"
            @click="offer.kind === 'mod' && pickOffer(index)"
          >
            <template v-if="offer.kind === 'mod'">
              <span class="text-3xl leading-none" data-offer-icon>{{ MODS[offer.key].icon }}</span>
              <b class="line-clamp-1 text-xs leading-tight">{{ modName(offer.key) }}</b>
              <span class="rogue-offer-text text-[11px] leading-tight text-muted-foreground">{{ modText({ key: offer.key }) }}</span>
            </template>
            <template v-else>
              <span class="text-3xl leading-none" data-offer-icon>📈</span>
              <b class="line-clamp-1 text-xs leading-tight">{{ handName(offer.hand) }}</b>
              <span class="rogue-offer-text text-[11px] leading-tight text-muted-foreground">
                {{ t('games.rogue.lvl', { level: levels[offer.hand] + 1 }) }}:
                <span class="text-[#4da3ff]">+{{ HAND_VALUES[offer.hand].addPoints }}</span> /
                <span class="text-[#ff5d73]">+{{ HAND_VALUES[offer.hand].addMult }} {{ t('games.rogue.mult') }}</span>
              </span>
            </template>
            <button type="button" class="rogue-button bg-primary px-1 text-primary-foreground" :disabled="offer.sold" :class="{ 'opacity-40': !offer.sold && !canBuy(offer) }" data-buy @click.stop="buy(offer, index)">
              {{ offer.sold ? '✓' : `$${offer.cost}` }}
            </button>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2">
          <button type="button" class="rogue-button bg-card" :disabled="money < rerollCost" data-reroll @click="reroll">🔄 {{ t('games.rogue.reroll', { price: rerollCost }) }}</button>
          <button type="button" class="rogue-button ml-auto bg-primary text-primary-foreground" data-next @click="nextRound">
            {{ t('games.rogue.next') }}: {{ t(`games.rogue.stages.${upcoming.stage}`) }} <GameIcon name="target" /> {{ upcoming.goal.toLocaleString() }}
            <template v-if="upcoming.boss"> · {{ BOSS_ICONS[upcoming.boss] }}</template>
          </button>
        </div>
        <p v-if="upcoming.boss" class="m-0 text-right text-xs text-muted-foreground">{{ t(`games.rogue.bosses.${upcoming.boss}`) }}</p>
        <p v-if="mods.length" class="m-0 text-xs text-muted-foreground">{{ t('games.rogue.sellHint') }}</p>
      </div>

      <div v-else-if="phase === 'over'" class="grid justify-items-center gap-1 text-center" data-over>
        <span class="rogue-over-icon text-4xl"><GameIcon :name="won ? 'trophy' : 'burst'" /></span>
        <p class="m-0 text-lg font-black">{{ won ? t('games.rogue.wonRun') : t('games.rogue.lostRun', { floor }) }}</p>
        <p class="m-0 font-mono text-primary">{{ t('games.rogue.total', { score: runTotal.toLocaleString() }) }}</p>
        <p v-if="bestHand" class="m-0 font-mono text-sm" data-best-hand>{{ t('games.rogue.bestHand', { score: bestHand.toLocaleString() }) }}</p>
      </div>
    </div>

    <!-- The hand: one row of cards, as large as the width allows. -->
    <template v-if="phase === 'play' || phase === 'scoring'">
      <TransitionGroup tag="div" move-class="rogue-move" class="rogue-hand flex justify-center" :style="{ '--n': hand.length || 1 }" data-hand>
        <button
          v-for="(card, index) in hand"
          :key="card.id"
          type="button"
          class="rogue-card"
          :aria-label="`${index + 1}`"
          :aria-pressed="selected.includes(card.id)"
          @click="toggle(card)"
        >
          <PlayingCard :card="card" :selected="selected.includes(card.id)" :dim="phase === 'play' && muted(card, boss)" />
        </button>
      </TransitionGroup>
      <div class="flex items-center gap-2">
        <button type="button" class="rogue-button bg-[#4da3ff] text-black" :disabled="phase !== 'play' || !selected.length" data-play @click="playHand">{{ t('games.rogue.play') }}</button>
        <button type="button" class="rogue-button bg-[#ff5d73] text-black" :disabled="phase !== 'play' || !selected.length || discardsLeft <= 0" data-discard @click="discard">{{ t('games.rogue.discard') }}</button>
        <span class="ml-auto font-mono text-xs text-muted-foreground" data-deck>🂠 {{ deck.length }}</span>
        <SortButtons :modes="['rank', 'suit']" :mode="sortBy" @choose="(mode) => sort(mode as 'rank' | 'suit')" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.rogue {
  container-type: inline-size;
  --cw: clamp(2.2rem, min(calc((100cqw - 1rem) / var(--n, 8)), 9svh), 4.4rem);
}
.rogue :deep(.playing-card) { --w: var(--cw); }
.rogue-hand { --cw: clamp(2rem, min(calc((100cqw - 0.5rem) / var(--n)), 11svh), 4.8rem); padding-top: 0.6rem; }
.rogue-card { padding: 0 1px; }
.rogue-panel, .rogue-stat, .rogue-mod, .rogue-offer {
  border: 2px solid color-mix(in srgb, var(--foreground) 80%, transparent);
  background: var(--color-card);
  box-shadow: 3px 3px 0 var(--hard-shadow);
}
.rogue-stat { display: grid; align-content: center; padding: 0.15rem 0.4rem; min-width: 3rem; }
.rogue-stat span { font-size: 0.8rem; }
.rogue-stat b { font-size: 1.1rem; line-height: 1.1; }
.rogue-boss { border-color: #ff5d73; }
.rogue-bar { background: repeating-linear-gradient(45deg, var(--primary) 0 8px, color-mix(in srgb, var(--primary) 75%, #000) 8px 16px); transition: width 400ms ease-out; }
.rogue-mod.empty { border-style: dashed; opacity: 0.45; box-shadow: none; }
.rogue-mod.picked { outline: 3px solid var(--primary); outline-offset: 1px; }
.rogue-mod.active { border-color: var(--primary); }
.rogue-mod.selling { animation: rogue-sell 260ms ease-in forwards; }
.rogue-move { transition: transform 260ms cubic-bezier(0.2, 0.75, 0.3, 1); }
.rogue-offer { cursor: pointer; animation: rogue-deal 360ms cubic-bezier(0.2, 0.8, 0.3, 1.2) backwards; animation-delay: calc(var(--i) * 90ms); }
.rogue-offer.picked { outline: 3px solid var(--primary); outline-offset: 1px; }
/* Three lines at most, the same height in every card: the whole text shows when the card is tapped. */
.rogue-offer-text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; min-height: calc(3 * 1.25em); overflow-wrap: anywhere; hyphens: auto; }
.rogue-row-in { animation: rogue-row 300ms ease-out backwards; animation-delay: calc(var(--i, 0) * 160ms); }
.rogue-stamp { animation: rogue-stamp 380ms cubic-bezier(0.2, 0.8, 0.3, 1.4); }
.rogue-banner { background: color-mix(in srgb, var(--primary) 92%, transparent); color: #14120c; border-block: 3px solid #000; animation: rogue-banner 2600ms ease-in-out forwards; }
.rogue-banner.boss { background: #ff5d73; }
.rogue-over-icon { display: inline-block; animation: rogue-bounce 900ms ease-out; }
@media (hover: hover) {
  .rogue-card:hover :deep(.playing-card:not(.selected)) { transform: translateY(-0.25rem); }
}
.rogue-felt {
  border: 2px solid color-mix(in srgb, var(--foreground) 80%, transparent);
  background:
    radial-gradient(ellipse at center, rgb(255 255 255 / 0.06), transparent 70%),
    #123524;
  box-shadow: 4px 4px 0 var(--hard-shadow);
  color: #f4fff8;
}
.rogue-felt .text-muted-foreground { color: rgb(244 255 248 / 0.65); }
.rogue-points { background: #4da3ff; color: #08121f; border: 2px solid #000; }
.rogue-mult { background: #ff5d73; color: #1f080c; border: 2px solid #000; }
.rogue-float.points { color: #4da3ff; }
.rogue-float.mult { color: #ff5d73; }
.rogue-float.muted { color: #aaa; }
.rogue-float { animation: rogue-float 600ms ease-out forwards; text-shadow: 2px 2px 0 #000; transform: translateX(-50%); }
.rogue-scoring { transform: translateY(-0.4rem); }
.rogue-total { animation: rogue-pop 300ms ease-out; }
.rogue-row { animation: rogue-row 300ms ease-out backwards; animation-delay: calc(var(--i, 0) * 160ms); display: flex; justify-content: space-between; border-bottom: 1px dashed rgb(255 255 255 / 0.25); padding: 0.15rem 0.25rem; }
.rogue-row b { color: var(--primary); }
.rogue-offer { color: var(--foreground); }
.rogue-offer.sold { opacity: 0.45; }
.rogue-button {
  border: 2px solid #000;
  padding: 0.35rem 0.8rem;
  font-weight: 900;
  box-shadow: 3px 3px 0 var(--hard-shadow);
}
.rogue-button:disabled { opacity: 0.4; box-shadow: none; }
.rogue-button:not(:disabled):active { transform: translate(2px, 2px); box-shadow: 1px 1px 0 var(--hard-shadow); }
@keyframes rogue-float { from { transform: translate(-50%, 0); opacity: 1; } to { transform: translate(-50%, -1.4rem); opacity: 0; } }
@keyframes rogue-sell { to { transform: scale(0) rotate(20deg); opacity: 0; } }
@keyframes rogue-deal { from { transform: translateY(-1.5rem) rotateY(90deg); opacity: 0; } }
@keyframes rogue-row { from { transform: translateX(-1.5rem); opacity: 0; } }
@keyframes rogue-stamp { from { transform: scale(2.2) rotate(-8deg); opacity: 0; } }
@keyframes rogue-banner { 0% { transform: translateX(-110%); } 12%, 88% { transform: translateX(0); } 100% { transform: translateX(110%); } }
@keyframes rogue-bounce { 0% { transform: scale(0); } 50% { transform: scale(1.4) rotate(-10deg); } 70% { transform: scale(0.9) rotate(6deg); } 100% { transform: scale(1); } }
@keyframes rogue-pop { from { transform: scale(0.4); opacity: 0; } 60% { transform: scale(1.25); opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .rogue-float, .rogue-total, .rogue-mod.selling, .rogue-offer, .rogue-row, .rogue-row-in, .rogue-stamp, .rogue-over-icon { animation: none; }
  .rogue-move { transition: none; }
  .rogue-banner { display: none; }
  .rogue-bar { transition: none; }
}
</style>
