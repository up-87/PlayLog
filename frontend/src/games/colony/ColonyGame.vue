<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, ref, shallowRef, triggerRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import ColonyBoard from './ColonyBoard.vue'
import {
  actor, bankTrade, botAccepts, botStep, build, buildFreeCable, canBuild, CARDS, COSTS, discard, emptyHand, endTurn, handSize, hackerTiles,
  legalCables, legalCentres, legalNodes, legalSetupCables, legalSetupNodes, moveHacker, placeSetupCable, placeSetupNode, playable, playCard,
  points, ratio, RESOURCES, rollDice, steal, trade, WIN, newGame,
  type Build, type Card, type Entry, type Game, type Hand, type Res,
} from './logic'
import { BUILD_ICON, CARD_ICON, icons, RES_COLOR, RES_ICON, SEAT_COLORS } from './look'

/*
 * Server Colony against three bots. The bots move one step at a time, each step shown as a bubble at
 * their seat; the reader acts by tapping the map (corners, edges, tiles) and the buttons below it.
 * The game is kept on this device after every step.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Game>()

const YOU = 0
const BOTS = [1, 2, 3]
const restored = keeper.restored
const game = shallowRef<Game>(restored && restored.v === 1 ? restored : newGame(props.seed, props.level))

const version = ref(0)
const placing = ref<Exclude<Build, 'card'>>()
const panel = ref<'trade' | 'cards' | 'log'>()
const flash = ref<number[]>([])
const bubbles = ref<Record<number, { text: string; id: number }>>({})
let seen = game.value.nextEntry
let timer: number | undefined
let flashTimer: number | undefined
let finishTimer: number | undefined
const bubbleTimers: Record<number, number> = {}
onBeforeUnmount(() => {
  window.clearTimeout(timer)
  window.clearTimeout(flashTimer)
  window.clearTimeout(finishTimer)
  Object.values(bubbleTimers).forEach(id => window.clearTimeout(id))
})

const seatName = (p: number) => t(`games.colony.seats.${p}`)
const now = computed(() => actor(game.value))
const over = computed(() => game.value.phase.kind === 'over')
const yours = computed(() => !over.value && now.value === YOU)
const me = computed(() => game.value.players[YOU]!)

// ---- moving on ----

function commit() {
  version.value++
  triggerRef(game)
  showNews()
  keeper.save(game.value)
  schedule()
}

function schedule() {
  window.clearTimeout(timer)
  const g = game.value
  if (g.phase.kind === 'over') return finishSoon()
  if (paused.value || g.phase.kind === 'discard' || !g.players[actor(g)]!.bot) return
  const last = g.log.at(-1)?.kind
  const wait = g.phase.kind === 'setup' ? 450 : last === 'rolled' || last === 'got' ? 1100 : last === 'stole' || last === 'hacker' ? 900 : 650
  timer = window.setTimeout(() => {
    botStep(g)
    commit()
  }, wait)
}
watch(paused, schedule)
schedule()

function finishSoon() {
  if (finishTimer !== undefined || game.value.phase.kind !== 'over') return
  const g = game.value
  const winner = (g.phase as { winner: number }).winner
  finishTimer = window.setTimeout(() => {
    emit('finished', {
      outcome: winner === YOU ? 'WON' : 'LOST',
      score: points(g, YOU),
      text: winner === YOU ? t('games.colony.wonText', { round: g.round }) : t('games.colony.lostText', { player: seatName(winner), points: points(g, YOU) }),
    })
  }, 2200)
}

/** Bubbles for what happened since the last look, newest at each seat; a roll lights its tiles. */
function showNews() {
  const g = game.value
  for (const entry of g.log.filter(each => each.id >= seen)) {
    for (const [seat, text] of bubblesOf(entry)) say(seat, text)
    if (entry.kind === 'rolled') sfx('flip')
    else if (entry.kind === 'built') sfx('place')
    else if (entry.kind === 'traded' || entry.kind === 'bank') sfx('coin')
    else if (entry.kind === 'stole' || entry.kind === 'hacker') sfx('alarm')
    if (entry.kind === 'rolled') {
      flash.value = g.tiles.flatMap((tile, index) => (tile.num === entry.n && index !== g.hacker ? [index] : []))
      window.clearTimeout(flashTimer)
      flashTimer = window.setTimeout(() => { flash.value = [] }, 1100)
    }
  }
  seen = g.nextEntry
}

function say(seat: number, text: string) {
  bubbles.value = { ...bubbles.value, [seat]: { text, id: Math.random() } }
  window.clearTimeout(bubbleTimers[seat])
  bubbleTimers[seat] = window.setTimeout(() => {
    const { [seat]: _, ...rest } = bubbles.value
    bubbles.value = rest
  }, 1900)
}

function bubblesOf(entry: Entry): [number, string][] {
  const mine = entry.p === YOU || entry.to === YOU
  switch (entry.kind) {
    case 'rolled': return [[entry.p, `🎲 ${entry.n}`]]
    case 'got': return [[entry.p, `+${icons(entry.res)}`]]
    case 'built': return [[entry.p, BUILD_ICON[entry.build!]]]
    case 'bought': return [[entry.p, '🃏']]
    case 'played': return [[entry.p, CARD_ICON[entry.card!]]]
    case 'hacker': return [[entry.p, '🦹']]
    case 'stole': return [[entry.p, `🦹 +${mine ? icons(entry.res) : '❔'}`], [entry.to!, `−${mine ? icons(entry.res) : '❔'}`]]
    case 'bank': return [[entry.p, `🏦 ${icons(entry.lost)} → ${icons(entry.res)}`]]
    case 'traded': return [[entry.p, `🤝 +${icons(entry.res)}`], [entry.to!, `🤝 +${icons(entry.lost)}`]]
    case 'discarded': return [[entry.p, `🗑️ −${icons(entry.lost)}`]]
    case 'longest': return [[entry.p, '🔗 +2']]
    case 'biggest': return [[entry.p, '🛡️ +2']]
    case 'won': return [[entry.p, '🏆']]
  }
}

function logText(entry: Entry): string {
  const params = {
    player: seatName(entry.p),
    other: entry.to === undefined ? '' : seatName(entry.to),
    n: entry.n ?? 0,
    got: icons(entry.res),
    gave: icons(entry.lost),
    build: entry.build ? t(`games.colony.build.${entry.build}`) : '',
    card: entry.card ? t(`games.colony.cards.${entry.card}.name`) : '',
  }
  if (entry.kind === 'stole' && entry.p !== YOU && entry.to !== YOU) return t('games.colony.log.stoleHidden', params)
  return t(`games.colony.log.${entry.kind}`, params)
}
const logShown = computed(() => [...game.value.log].reverse().slice(0, 80))

// ---- what the reader may tap ----

const targets = computed(() => {
  const none = { vertices: [] as number[], edges: [] as number[], tiles: [] as number[] }
  const g = game.value
  if (!yours.value || panel.value) return none
  switch (g.phase.kind) {
    case 'setup': return g.setupNode === null ? { ...none, vertices: legalSetupNodes(g) } : { ...none, edges: legalSetupCables(g) }
    case 'hacker': return { ...none, tiles: hackerTiles(g) }
    case 'crew': return { ...none, edges: legalCables(g, YOU) }
    case 'main':
      if (placing.value === 'cable') return { ...none, edges: legalCables(g, YOU) }
      if (placing.value === 'node') return { ...none, vertices: legalNodes(g, YOU) }
      if (placing.value === 'centre') return { ...none, vertices: legalCentres(g, YOU) }
      return none
    default: return none
  }
})

function onVertex(v: number) {
  const g = game.value
  if (g.phase.kind === 'setup') placeSetupNode(g, v)
  else if (placing.value === 'node' || placing.value === 'centre') build(g, placing.value, v)
  placing.value = undefined
  commit()
}
function onEdge(e: number) {
  const g = game.value
  if (g.phase.kind === 'setup') placeSetupCable(g, e)
  else if (g.phase.kind === 'crew') buildFreeCable(g, e)
  else if (placing.value === 'cable') build(g, 'cable', e)
  placing.value = undefined
  commit()
}
function onTile(tile: number) {
  moveHacker(game.value, tile)
  commit()
}
function onSeat(seat: number) {
  const g = game.value
  if (yours.value && g.phase.kind === 'steal' && g.phase.victims.includes(seat)) {
    steal(g, seat)
    commit()
  }
}
const victims = computed(() => (yours.value && game.value.phase.kind === 'steal' ? game.value.phase.victims : []))

function roll() {
  rollDice(game.value)
  commit()
}
function choose(what: Build) {
  if (what === 'card') {
    build(game.value, 'card')
    placing.value = undefined
    commit()
  } else placing.value = placing.value === what ? undefined : what
}
function finishTurn() {
  placing.value = undefined
  endTurn(game.value)
  commit()
}

const banner = computed(() => {
  const g = game.value
  if (g.phase.kind === 'over') return g.phase.winner === YOU ? t('games.colony.youWon') : t('games.colony.botWon', { player: seatName(g.phase.winner) })
  if (!yours.value) return t('games.colony.botTurn', { player: seatName(now.value) })
  switch (g.phase.kind) {
    case 'setup': return t(g.setupNode === null ? 'games.colony.setupNode' : 'games.colony.setupCable')
    case 'roll': return t('games.colony.yourRoll')
    case 'discard': return t('games.colony.discard', { count: g.phase.owed[YOU] })
    case 'hacker': return t('games.colony.moveHacker')
    case 'steal': return t('games.colony.steal')
    case 'crew': return t('games.colony.crew', { count: g.phase.left })
    default: return placing.value ? t(`games.colony.place.${placing.value}`) : t('games.colony.yourMain')
  }
})

// ---- trading ----

const give = ref<Hand>(emptyHand())
const want = ref<Hand>(emptyHand())
const answers = ref<Record<number, boolean>>()
function step(hand: Hand, res: Res, by: number, max: number) {
  hand[res] = Math.max(0, Math.min(max, hand[res] + by))
  answers.value = undefined
}
function openTrade() {
  give.value = emptyHand()
  want.value = emptyHand()
  answers.value = undefined
  placing.value = undefined
  panel.value = 'trade'
}
const bankDeal = computed(() => {
  const kinds = RESOURCES.filter(res => give.value[res] > 0)
  if (kinds.length !== 1) return undefined
  const res = kinds[0]!
  const count = handSize(want.value)
  return count && !want.value[res] && give.value[res] === count * ratio(game.value, YOU, res) ? res : undefined
})
function ask() {
  const g = game.value
  answers.value = Object.fromEntries(BOTS.map(bot => [bot, botAccepts(g, bot, give.value, want.value)]))
  for (const bot of BOTS) say(bot, answers.value[bot] ? '✅' : '❌')
}
function tradeWith(bot: number) {
  if (trade(game.value, YOU, bot, { ...give.value }, { ...want.value })) {
    panel.value = undefined
    commit()
  }
}
function tradeBank() {
  if (bankDeal.value && bankTrade(game.value, YOU, bankDeal.value, { ...want.value })) {
    give.value = emptyHand()
    want.value = emptyHand()
    commit()
  }
}

// ---- discarding to a 7 ----

const dropping = ref<Hand>(emptyHand())
const owed = computed(() => (game.value.phase.kind === 'discard' ? game.value.phase.owed[YOU] ?? 0 : 0))
function drop(res: Res, by: number) {
  const next = dropping.value[res] + by
  if (next < 0 || next > me.value.hand[res] || (by > 0 && handSize(dropping.value) >= owed.value)) return
  dropping.value = { ...dropping.value, [res]: next }
}
function confirmDrop() {
  discard(game.value, YOU, { ...dropping.value })
  dropping.value = emptyHand()
  commit()
}

// ---- patch cards ----

const picks = ref<Res[]>([])
const held = computed(() => CARDS.flatMap(card => {
  const count = me.value.cards.filter(each => each === card).length
  const fresh = me.value.fresh.filter(each => each === card).length
  return count + fresh ? [{ card, count, fresh }] : []
}))
const cardCount = computed(() => me.value.cards.length + me.value.fresh.length)
const canPlay = computed(() => (yours.value ? playable(game.value, YOU) : []))
function pick(res: Res, card: Card) {
  const max = card === 'drop' ? 2 : 1
  picks.value = picks.value.length >= max ? [res] : [...picks.value, res]
}
function play(card: Card) {
  playCard(game.value, card, card === 'drop' || card === 'scrape' ? picks.value : [])
  picks.value = []
  panel.value = undefined
  commit()
}

const shownPoints = (p: number) => points(game.value, p, p !== YOU)
const builds: Build[] = ['cable', 'node', 'centre', 'card']
/** What a build button makes and costs, in words: Node: 1 Fibre, 1 Power, … */
const buildTip = (what: Build) =>
  `${t(`games.colony.build.${what}`)}: ${RESOURCES.flatMap(res => (COSTS[what][res] ? [`${COSTS[what][res]} ${t(`games.colony.res.${res}`)}`] : [])).join(', ')}`
</script>

<template>
  <div class="colony mx-auto flex h-full w-full max-w-3xl flex-col gap-2" data-colony>
    <!-- The bots' seats. -->
    <div class="grid grid-cols-3 gap-1.5">
      <button
        v-for="seat in BOTS"
        :key="seat"
        type="button"
        class="relative flex min-w-0 flex-col gap-0.5 border-2 bg-card px-1.5 py-1 text-left shadow-[2px_2px_0_var(--hard-shadow)] transition"
        :class="[now === seat && !over ? 'border-foreground ring-2 ring-offset-1' : 'border-foreground/40', victims.includes(seat) ? 'colony-victim cursor-pointer ring-4 ring-yellow-400' : 'cursor-default']"
        :style="{ '--tw-ring-color': victims.includes(seat) ? undefined : SEAT_COLORS[seat] }"
        :data-seat="seat"
        @click="onSeat(seat)"
      >
        <span class="flex items-center gap-1 text-xs font-black">
          <span class="size-3 shrink-0 border border-black/60" :style="{ background: SEAT_COLORS[seat] }" />
          <span class="truncate">{{ seatName(seat) }}</span>
          <span v-tooltip="t('games.colony.tips.points', { points: shownPoints(seat), win: WIN })" class="ml-auto font-mono tabular-nums" data-points><GameIcon name="star" />{{ shownPoints(seat) }}</span>
        </span>
        <span v-tooltip="t('games.colony.handCount', { count: handSize(game.players[seat]!.hand) })" class="flex h-4 items-center gap-px overflow-hidden" :aria-label="t('games.colony.handCount', { count: handSize(game.players[seat]!.hand) })">
          <span v-for="n in Math.min(handSize(game.players[seat]!.hand), 9)" :key="n" class="h-3.5 w-2 shrink-0 rounded-[1px] border border-black/50" :style="{ background: SEAT_COLORS[seat] }" />
          <span v-if="handSize(game.players[seat]!.hand) > 9" class="pl-0.5 font-mono text-[0.6rem] font-bold">+{{ handSize(game.players[seat]!.hand) - 9 }}</span>
        </span>
        <span class="flex items-center gap-1.5 font-mono text-[0.65rem] text-muted-foreground">
          <span v-tooltip="t('games.colony.tips.cards', { count: game.players[seat]!.cards.length + game.players[seat]!.fresh.length })">🃏{{ game.players[seat]!.cards.length + game.players[seat]!.fresh.length }}</span>
          <span v-tooltip="t('games.colony.tips.firewalls', { count: game.players[seat]!.firewalls })"><GameIcon name="shield" />{{ game.players[seat]!.firewalls }}</span>
          <span v-if="game.longest === seat" v-tooltip="t('games.colony.log.longest', { player: seatName(seat) })" class="text-foreground"><GameIcon name="link" />+2</span>
          <span v-if="game.biggest === seat" v-tooltip="t('games.colony.log.biggest', { player: seatName(seat) })" class="text-foreground"><GameIcon name="shield" />+2</span>
          <span v-if="now === seat && !over" class="colony-dots ml-auto">•••</span>
        </span>
        <span v-if="bubbles[seat]" :key="bubbles[seat]!.id" class="colony-bubble pointer-events-none absolute right-1 bottom-0 z-20 translate-y-1/3 border-2 border-foreground bg-white px-1.5 py-0.5 text-sm font-black whitespace-nowrap text-black shadow-[2px_2px_0_var(--hard-shadow)]" data-bubble>{{ bubbles[seat]!.text }}</span>
      </button>
    </div>

    <!-- The map, with the panels over it. -->
    <div class="relative min-h-0 flex-1">
      <!-- The map's own box, as wide as it is drawn: the dice and the log sit in its sea's corners. -->
      <div class="relative mx-auto aspect-[106/98] h-full max-w-full">
      <ColonyBoard :game="game" :targets="targets" :flash="flash" :version="version" @vertex="onVertex" @edge="onEdge" @tile="onTile" />
      <span v-if="game.dice" v-tooltip="t('games.colony.tips.dice', { n: game.dice[0] + game.dice[1] })" class="absolute top-1.5 left-1.5 flex gap-1" data-dice>
        <span v-for="(die, index) in game.dice" :key="`${index}-${game.nextEntry}`" class="colony-roll grid size-7 place-items-center rounded-md border-2 border-black/70 font-mono text-base font-black" :class="game.dice[0] + game.dice[1] === 7 ? 'bg-red-600 text-white' : 'bg-white text-black'">{{ die }}</span>
      </span>
      <button type="button" class="absolute top-1.5 right-1.5 grid size-8 place-items-center border-2 border-white/40 bg-black/50 text-sm" v-tooltip="t('games.colony.logTitle')" :aria-label="t('games.colony.logTitle')" data-open-log @click="panel = panel === 'log' ? undefined : 'log'"><GameIcon name="scroll" /></button>
      </div>

      <!-- Dropping cards to a 7. -->
      <div v-if="owed > 0" class="absolute inset-0 z-10 flex overflow-y-auto bg-black/60 p-2" data-discard>
        <div class="m-auto grid w-full max-w-sm gap-2 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
          <p class="m-0 font-black">🦹 {{ t('games.colony.discard', { count: owed }) }}</p>
          <div class="grid grid-cols-5 gap-1">
            <div v-for="res in RESOURCES" :key="res" class="grid justify-items-center gap-1">
              <button type="button" class="grid w-full justify-items-center border-2 border-foreground py-1 disabled:opacity-40" :style="{ background: RES_COLOR[res] }" :disabled="me.hand[res] - dropping[res] <= 0" :data-keep="res" @click="drop(res, 1)">
                <span class="text-xl">{{ RES_ICON[res] }}</span><span class="font-mono text-xs font-black text-black">{{ me.hand[res] - dropping[res] }}</span>
              </button>
              <button type="button" class="h-7 w-full border border-dashed border-foreground/50 font-mono text-xs font-black" :disabled="!dropping[res]" :data-dropped="res" @click="drop(res, -1)">{{ dropping[res] ? `🗑️${dropping[res]}` : '' }}</button>
            </div>
          </div>
          <button type="button" class="border-2 border-foreground bg-primary px-3 py-1 font-black text-primary-foreground disabled:opacity-40" :disabled="handSize(dropping) !== owed" data-confirm-discard @click="confirmDrop">
            {{ t('games.colony.discardButton', { count: handSize(dropping), owed }) }}
          </button>
        </div>
      </div>

      <!-- Trading. -->
      <div v-else-if="panel === 'trade'" class="absolute inset-0 z-10 flex overflow-y-auto bg-black/60 p-2" data-trade>
        <div class="m-auto grid w-full max-w-sm gap-2 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
          <div class="flex items-center">
            <p class="m-0 flex-1 font-black">🤝 {{ t('games.colony.trade') }}</p>
            <button type="button" class="px-1 text-lg leading-none" v-tooltip="t('games.colony.close')" :aria-label="t('games.colony.close')" @click="panel = undefined">✕</button>
          </div>
          <template v-for="row in (['give', 'want'] as const)" :key="row">
            <p class="m-0 text-xs font-bold text-muted-foreground">{{ t(`games.colony.${row}`) }}</p>
            <div class="grid grid-cols-5 gap-1">
              <div v-for="res in RESOURCES" :key="res" class="grid justify-items-center border-2 border-foreground/60" :style="{ background: `color-mix(in srgb, ${RES_COLOR[res]} 45%, transparent)` }" :data-row="row" :data-res="res">
                <button type="button" class="w-full text-xs leading-tight font-black" @click="step(row === 'give' ? give : want, res, 1, row === 'give' ? me.hand[res] : 9)">▲</button>
                <span class="text-lg leading-none">{{ RES_ICON[res] }}</span>
                <span class="font-mono text-sm font-black">{{ (row === 'give' ? give : want)[res] }}</span>
                <button type="button" class="w-full text-xs leading-tight font-black" @click="step(row === 'give' ? give : want, res, -1, 9)">▼</button>
                <span v-if="row === 'give'" v-tooltip="t('games.colony.tips.ratio', { n: ratio(game, YOU, res) })" class="font-mono text-[0.6rem] text-muted-foreground">{{ ratio(game, YOU, res) }}:1</span>
              </div>
            </div>
          </template>
          <div class="grid grid-cols-2 gap-2">
            <button type="button" class="border-2 border-foreground bg-primary px-2 py-1 text-sm font-black text-primary-foreground disabled:opacity-40" :disabled="!handSize(give) || !handSize(want)" data-ask @click="ask">{{ t('games.colony.ask') }}</button>
            <button type="button" class="border-2 border-foreground px-2 py-1 text-sm font-black disabled:opacity-40" :disabled="!bankDeal" data-bank @click="tradeBank"><GameIcon name="bank" /> {{ t('games.colony.bank') }}</button>
          </div>
          <div v-if="answers" class="grid gap-1">
            <button
              v-for="bot in BOTS"
              :key="bot"
              type="button"
              class="flex items-center gap-2 border-2 px-2 py-1 text-sm font-bold disabled:opacity-50"
              :class="answers[bot] ? 'border-foreground' : 'border-foreground/30'"
              :disabled="!answers[bot]"
              :data-accept="bot"
              @click="tradeWith(bot)"
            >
              <span class="size-3 border border-black/60" :style="{ background: SEAT_COLORS[bot] }" />
              {{ seatName(bot) }}
              <span class="ml-auto"><GameIcon :name="answers[bot] ? 'check' : 'cross'" /> {{ answers[bot] ? t('games.colony.deal') : '' }}</span>
            </button>
          </div>
          <p class="m-0 text-xs text-muted-foreground">{{ t('games.colony.tradeHint') }}</p>
        </div>
      </div>

      <!-- Patch cards. -->
      <div v-else-if="panel === 'cards'" class="absolute inset-0 z-10 flex overflow-y-auto bg-black/60 p-2" data-cards>
        <div class="m-auto grid w-full max-w-sm gap-2 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
          <div class="flex items-center">
            <p class="m-0 flex-1 font-black">🃏 {{ t('games.colony.patchCards') }}</p>
            <button type="button" class="px-1 text-lg leading-none" v-tooltip="t('games.colony.close')" :aria-label="t('games.colony.close')" @click="panel = undefined">✕</button>
          </div>
          <div v-for="each in held" :key="each.card" class="grid gap-1 border-2 border-foreground/50 p-2" :data-card="each.card">
            <div class="flex items-center gap-2">
              <span class="text-2xl">{{ CARD_ICON[each.card] }}</span>
              <span class="flex-1 font-black">{{ t(`games.colony.cards.${each.card}.name`) }} <span class="font-mono text-xs">×{{ each.count + each.fresh }}</span></span>
              <span v-if="each.fresh" class="border border-foreground/40 px-1 text-[0.6rem] font-bold">{{ t('games.colony.fresh') }}</span>
            </div>
            <p class="m-0 text-xs text-muted-foreground">{{ t(`games.colony.cards.${each.card}.text`) }}</p>
            <template v-if="canPlay.includes(each.card)">
              <div v-if="each.card === 'drop' || each.card === 'scrape'" class="flex gap-1">
                <button
                  v-for="res in RESOURCES"
                  :key="res"
                  type="button"
                  class="flex-1 border-2 py-0.5 text-lg"
                  :class="picks.includes(res) ? 'border-foreground' : 'border-transparent'"
                  :style="{ background: `color-mix(in srgb, ${RES_COLOR[res]} 45%, transparent)` }"
                  :data-pick="res"
                  @click="pick(res, each.card)"
                >{{ RES_ICON[res] }}<sup v-if="picks.filter(p => p === res).length > 1">2</sup></button>
              </div>
              <button
                type="button"
                class="border-2 border-foreground bg-primary px-2 py-1 text-sm font-black text-primary-foreground disabled:opacity-40"
                :disabled="(each.card === 'drop' && picks.length !== 2) || (each.card === 'scrape' && picks.length !== 1)"
                :data-play="each.card"
                @click="play(each.card)"
              >{{ t('games.colony.play') }}</button>
            </template>
          </div>
          <p v-if="!held.length" class="m-0 text-sm text-muted-foreground">{{ t('games.colony.noCards') }}</p>
          <p class="m-0 text-xs text-muted-foreground">{{ t('games.colony.cardsHint') }}</p>
        </div>
      </div>

      <!-- The log, for those who want it in words. -->
      <div v-else-if="panel === 'log'" class="absolute inset-0 z-10 grid bg-black/60 p-2" data-log>
        <div class="flex min-h-0 flex-col gap-1 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
          <div class="flex items-center">
            <p class="m-0 flex-1 font-black"><GameIcon name="scroll" /> {{ t('games.colony.logTitle') }}</p>
            <button type="button" class="px-1 text-lg leading-none" v-tooltip="t('games.colony.close')" :aria-label="t('games.colony.close')" @click="panel = undefined">✕</button>
          </div>
          <ol class="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 text-xs">
            <li v-for="entry in logShown" :key="entry.id" class="flex items-center gap-1.5 border-b border-foreground/10 py-0.5">
              <span class="size-2 shrink-0" :style="{ background: SEAT_COLORS[entry.p] }" />{{ logText(entry) }}
            </li>
          </ol>
        </div>
      </div>
    </div>

    <!-- Your hand, your points, what you can do. -->
    <div class="relative grid gap-1.5 border-2 border-foreground bg-card p-1.5 shadow-[3px_3px_0_var(--hard-shadow)]" :class="{ 'ring-2 ring-offset-1': yours }" :style="{ '--tw-ring-color': SEAT_COLORS[YOU] }" data-you>
      <span v-if="bubbles[YOU]" :key="bubbles[YOU]!.id" class="colony-bubble pointer-events-none absolute bottom-full left-1/2 z-20 mb-1 -translate-x-1/2 border-2 border-foreground bg-white px-1.5 py-0.5 text-sm font-black whitespace-nowrap text-black shadow-[2px_2px_0_var(--hard-shadow)]" data-bubble>{{ bubbles[YOU]!.text }}</span>
      <div class="flex items-stretch gap-1">
        <div v-for="res in RESOURCES" :key="res" class="grid flex-1 justify-items-center border-2 border-foreground/70 py-0.5" :style="{ background: RES_COLOR[res] }" v-tooltip="t('games.colony.tips.hand', { res: t(`games.colony.res.${res}`), count: me.hand[res] })" :data-hand="res">
          <span class="text-lg leading-none">{{ RES_ICON[res] }}</span>
          <span class="font-mono text-sm font-black text-black tabular-nums">{{ me.hand[res] }}</span>
        </div>
        <div v-tooltip="t('games.colony.tips.points', { points: shownPoints(YOU), win: WIN })" class="grid min-w-12 content-center justify-items-center border-2 border-foreground/70 px-1" data-my-points>
          <span class="font-mono text-sm font-black"><GameIcon name="star" />{{ shownPoints(YOU) }}<span class="text-[0.6rem] text-muted-foreground">/{{ WIN }}</span></span>
          <span class="flex gap-0.5 text-[0.6rem]"><span v-if="game.longest === YOU" v-tooltip="t('games.colony.log.longest', { player: seatName(YOU) })"><GameIcon name="link" /></span><span v-if="game.biggest === YOU" v-tooltip="t('games.colony.log.biggest', { player: seatName(YOU) })"><GameIcon name="shield" /></span><span v-tooltip="t('games.colony.tips.firewalls', { count: me.firewalls })"><GameIcon name="shield" />{{ me.firewalls }}</span></span>
        </div>
      </div>

      <!-- One row of fixed height, whatever it holds, so the map above never changes size. -->
      <div v-if="yours && game.phase.kind === 'roll'" class="flex h-11 gap-1">
        <button type="button" class="flex-1 border-2 border-foreground bg-primary px-3 font-black text-primary-foreground" data-roll @click="roll"><GameIcon name="dice" /> {{ t('games.colony.roll') }}</button>
        <button v-tooltip="t('games.colony.patchCards')" type="button" class="border-2 border-foreground px-3 font-black disabled:opacity-40" :disabled="!cardCount" :aria-label="t('games.colony.tips.cards', { count: cardCount })" data-open-cards @click="panel = 'cards'">🃏{{ cardCount }}</button>
      </div>
      <div v-else-if="yours && game.phase.kind === 'main' && placing" class="flex h-11 items-center gap-2">
        <p class="m-0 min-w-0 flex-1 text-sm leading-tight font-black" role="status" aria-live="polite" data-banner>{{ BUILD_ICON[placing] }} {{ banner }}</p>
        <button type="button" class="grid size-11 shrink-0 place-items-center border-2 border-foreground/70 text-lg" v-tooltip="t('games.colony.close')" :aria-label="t('games.colony.close')" data-cancel-placing @click="placing = undefined">✕</button>
      </div>
      <div v-else-if="yours && game.phase.kind === 'main'" class="grid h-11 grid-cols-7 gap-1">
        <button
          v-for="what in builds"
          :key="what"
          type="button"
          class="grid justify-items-center border-2 px-0.5 py-0.5 disabled:opacity-35"
          :class="placing === what ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/70'"
          :disabled="!canBuild(game, YOU, what)"
          v-tooltip="buildTip(what)"
          :aria-label="buildTip(what)"
          :data-build="what"
          @click="choose(what)"
        >
          <span class="text-lg leading-none">{{ BUILD_ICON[what] }}</span>
          <span class="text-[0.5rem] leading-tight tracking-tighter">{{ icons(COSTS[what]) }}</span>
        </button>
        <button type="button" class="grid content-center justify-items-center border-2 border-foreground/70 disabled:opacity-35" :disabled="!cardCount" v-tooltip="t('games.colony.patchCards')" :aria-label="t('games.colony.tips.cards', { count: cardCount })" data-open-cards @click="panel = 'cards'">
          <span class="text-lg leading-none">🎴</span><span class="font-mono text-[0.6rem] font-bold">{{ cardCount }}</span>
        </button>
        <button type="button" class="grid content-center justify-items-center border-2 border-foreground/70" v-tooltip="t('games.colony.trade')" :aria-label="t('games.colony.trade')" data-open-trade @click="openTrade">
          <span class="text-lg leading-none">🤝</span>
        </button>
        <button type="button" class="grid content-center justify-items-center border-2 border-foreground bg-foreground text-background" v-tooltip="t('games.colony.endTurn')" :aria-label="t('games.colony.endTurn')" data-end-turn @click="finishTurn">
          <span class="text-lg leading-none">⏭️</span>
        </button>
      </div>
      <div v-else class="flex h-11 items-center gap-2 px-1" data-waiting>
        <span class="size-3 shrink-0 border-2 border-black/70" :style="{ background: SEAT_COLORS[over ? (game.phase as { winner: number }).winner : now] }" />
        <p class="m-0 min-w-0 flex-1 text-sm leading-tight font-black" :class="{ 'text-muted-foreground': !yours && !over }" role="status" aria-live="polite" data-banner>{{ banner }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.colony-bubble { animation: colony-bubble 0.25s ease-out; }
.colony-roll { animation: colony-roll 0.4s ease-out; }
.colony-dots { animation: colony-dots 1s steps(3) infinite; }
.colony-victim { animation: colony-victim 0.8s ease-in-out infinite; }
@keyframes colony-bubble { from { transform: scale(0.7); opacity: 0; } }
@keyframes colony-roll { from { transform: rotate(-200deg) scale(0.5); } }
@keyframes colony-dots { 50% { opacity: 0.3; } }
@keyframes colony-victim { 50% { transform: translateY(-2px); } }
@media (prefers-reduced-motion: reduce) {
  .colony-bubble, .colony-roll, .colony-dots, .colony-victim { animation: none; }
}
</style>
