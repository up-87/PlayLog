<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { sfx, type SoundName } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, inject, onBeforeUnmount, ref, shallowRef, triggerRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { newSeed } from '../random'
import { PLAY_CODE, RESULT_ACTION, useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import FrontBoard, { type Pop } from './FrontBoard.vue'
import FrontEditor from './FrontEditor.vue'
import { blankMap, decodeMap, dropMap, handedMap, handMap, parseMapText, savedMaps, type SavedMap } from './maps'
import {
  act, ARMY, BOT, botStep, build, BUILDS, canBuild, canCapture, DAY_LIMIT, destinations, distance, endTurn, forecast, makeMap, newGame, pathTo, propertiesOf, reach,
  shown, STARS, targetsFrom, TYPES, unitAt, unitById, YOU,
  type Entry, type Game, type Kind, type MapDeal, type Order, type Unit,
} from './logic'
import { paint, SIDE, sideColor, sideDark, TERRAIN_ICON, UNIT_SPRITES } from './look'

/*
 * Grid Front against a bot. The reader taps a unit, then where it goes, then what it does there
 * (strike, capture or wait); a free factory or airfield opens what it builds. The bot moves one unit
 * at a time, each move walked along its way, strikes shown as numbers over the tiles. The game is
 * kept on this device after every step.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Game>()

const restored = keeper.restored
/** A map from the editor, handed to this game by its seed. */
const handed = handedMap(props.seed)
const game = shallowRef<Game>(restored && restored.v === 1 ? restored : handed ? newGame(props.seed, props.level, false, handed.deal, handed.name) : newGame(props.seed, props.level))
const playCode = inject(PLAY_CODE, undefined)
const version = ref(0)
const copy = (g: Game) => g.units.map(unit => ({ ...unit }))
/** The units as shown: behind the game while a move is walked. */
const view = shallowRef<Unit[]>(copy(game.value))
const busy = ref(false)
const pops = ref<Pop[]>([])
const bubbles = ref<Record<number, { text: string; id: number }>>({})
let popId = 0
let seen = game.value.nextEntry
let timer: number | undefined
let finishTimer: number | undefined
const timers = new Set<number>()
function later(run: () => void, ms: number) {
  const id = window.setTimeout(() => {
    timers.delete(id)
    run()
  }, ms)
  timers.add(id)
}
onBeforeUnmount(() => {
  window.clearTimeout(timer)
  window.clearTimeout(finishTimer)
  timers.forEach(id => window.clearTimeout(id))
})

type Mode =
  | { kind: 'idle' }
  | { kind: 'inspect'; tile: number }
  | { kind: 'selected'; uid: number }
  | { kind: 'moved'; uid: number; to: number }
  | { kind: 'aim'; uid: number; to: number; target: number }
  | { kind: 'build'; tile: number }
const mode = ref<Mode>({ kind: 'idle' })
const panel = ref<'log' | 'maps'>()
/** The map open in the editor, if any: the game waits meanwhile. */
const editing = ref<{ name: string; deal: MapDeal; id?: string }>()

const over = computed(() => (void version.value, game.value.phase.kind === 'over'))
const yours = computed(() => (void version.value, !over.value && game.value.turn === YOU))
const free = computed(() => yours.value && !busy.value)
const sideName = (p: number) => t(`games.front.sides.${p}`)
const kindName = (kind: Kind) => t(`games.front.units.${kind}.name`)

// ---- moving on ----

const STEP_MS = 90

/** Walks [uid] along [path] in the view, then runs [done]. */
function walk(uid: number, path: number[], done: () => void) {
  busy.value = true
  path.slice(1).forEach((tile, index) => later(() => {
    view.value = view.value.map(unit => (unit.id === uid ? { ...unit, at: tile } : unit))
  }, (index + 1) * STEP_MS))
  later(() => {
    busy.value = false
    done()
  }, path.length * STEP_MS + 40)
}

/** After a change to the game: walks the newest move (unless the reader walked it already), then shows the rest and goes on. */
function commit(walked = false) {
  version.value++
  triggerRef(game)
  const g = game.value
  const news = g.log.filter(entry => entry.id >= seen)
  seen = g.nextEntry
  keeper.save(g)
  const moved = walked ? undefined : news.find(entry => entry.kind === 'moved')
  const settle = () => {
    view.value = copy(g)
    for (const entry of news) show(entry)
    schedule()
  }
  if (moved?.path && moved.uid !== undefined) walk(moved.uid, moved.path, settle)
  else settle()
}

function schedule() {
  window.clearTimeout(timer)
  const g = game.value
  if (g.phase.kind === 'over') return finishSoon()
  if (paused.value || busy.value || editing.value || !g.players[g.turn]!.bot) return
  const last = g.log.at(-1)?.kind
  const wait = last === 'struck' || last === 'destroyed' ? 900 : last === 'turn' ? 800 : last === 'built' ? 500 : 420
  timer = window.setTimeout(() => {
    botStep(g)
    commit()
  }, wait)
}
watch([paused, editing], schedule)
schedule()

function finishSoon() {
  if (finishTimer !== undefined || game.value.phase.kind !== 'over') return
  const g = game.value
  const phase = g.phase as { winner: number; why: 'hq' | 'rout' | 'days' }
  finishTimer = window.setTimeout(() => {
    emit('finished', {
      outcome: phase.winner === YOU ? 'WON' : 'LOST',
      text: t(`games.front.end.${phase.winner === YOU ? 'won' : 'lost'}.${phase.why}`, { day: g.day }),
    })
  }, 2200)
}

/** A pop-up over the map, or a bubble at a side's box, for what just happened. */
/** What each happening sounds like. */
const SOUNDS: Partial<Record<Entry['kind'], SoundName>> = { struck: 'hit', destroyed: 'boom', capturing: 'tick', captured: 'key', built: 'power', repaired: 'heart', moved: 'push' }
function show(entry: Entry) {
  const sound = SOUNDS[entry.kind]
  if (sound) sfx(sound)
  switch (entry.kind) {
    case 'struck': return pop(entry.at!, `−${entry.n}`, 'hit')
    case 'destroyed': return later(() => pop(entry.at!, '💥', 'boom'), 250)
    case 'capturing': return pop(entry.at!, `🚩${entry.n}`, 'flag')
    case 'captured': return pop(entry.at!, '🚩', 'flag')
    case 'built': say(entry.p, `−${entry.n}`); return pop(entry.at!, '✨', 'good')
    case 'repaired': return pop(entry.at!, `+${entry.n}`, 'good')
    case 'turn': return say(entry.p, `+${entry.n}`)
    case 'won': return say(entry.p, '🏆')
  }
}
function pop(at: number, text: string, tone: Pop['tone']) {
  const id = ++popId
  pops.value = [...pops.value, { id, at, text, tone }]
  later(() => { pops.value = pops.value.filter(each => each.id !== id) }, 1150)
}
function say(side: number, text: string) {
  const id = Math.random()
  bubbles.value = { ...bubbles.value, [side]: { text, id } }
  later(() => {
    if (bubbles.value[side]?.id !== id) return
    const { [side]: _, ...rest } = bubbles.value
    bubbles.value = rest
  }, 1700)
}

// ---- what the reader taps ----

const unitOf = (uid: number) => unitById(game.value, uid)

const marks = computed(() => {
  void version.value
  const none = { move: [] as number[], strike: [] as number[], threat: [] as number[] }
  const g = game.value
  const m = mode.value
  if (m.kind === 'selected') {
    const unit = unitOf(m.uid)
    if (!unit) return none
    const r = reach(g, unit)
    const move = destinations(g, unit, r)
    const strike = new Set<number>()
    for (const tile of TYPES[unit.kind].min > 1 ? [unit.at] : move) for (const target of targetsFrom(g, unit, tile)) strike.add(target.at)
    return { ...none, move, strike: [...strike] }
  }
  if (m.kind === 'moved' || m.kind === 'aim') {
    const unit = unitOf(m.uid)
    return unit ? { ...none, strike: targetsFrom(g, unit, m.to).map(target => target.at) } : none
  }
  if (m.kind === 'inspect') {
    const unit = unitAt(g, m.tile)
    if (!unit) return none
    return { ...none, threat: threatOf(unit) }
  }
  return none
})

/** The tiles [unit] could strike from where it may go now. */
function threatOf(unit: Unit): number[] {
  const g = game.value
  const type = TYPES[unit.kind]
  const out = new Set<number>()
  for (const stand of type.min > 1 ? [unit.at] : destinations(g, { ...unit, done: false })) {
    for (let tile = 0; tile < g.terrain.length; tile++) {
      const d = distance(tile, stand)
      if (d >= type.min && d <= type.max) out.add(tile)
    }
  }
  return [...out]
}

const selectedId = computed(() => ('uid' in mode.value ? mode.value.uid : undefined))
const picked = computed(() => (mode.value.kind === 'inspect' || mode.value.kind === 'build' ? mode.value.tile : mode.value.kind === 'aim' ? unitOf(mode.value.target)?.at : undefined))

function onTile(tile: number) {
  if (panel.value) return
  const g = game.value
  const m = mode.value
  const unit = unitAt(g, tile)
  if (busy.value) return
  if (!free.value) {
    mode.value = m.kind === 'inspect' && m.tile === tile ? { kind: 'idle' } : { kind: 'inspect', tile }
    return
  }
  if (m.kind === 'selected') {
    const chosen = unitOf(m.uid)!
    const r = reach(g, chosen)
    if (destinations(g, chosen, r).includes(tile)) {
      const path = pathTo(r, tile)
      if (path.length > 1) walk(chosen.id, path, () => { mode.value = { kind: 'moved', uid: chosen.id, to: tile } })
      else mode.value = { kind: 'moved', uid: chosen.id, to: tile }
      return
    }
    mode.value = { kind: 'idle' }
    if (unit?.owner === YOU && unit.id === m.uid) return
  }
  if (m.kind === 'moved' || m.kind === 'aim') {
    const chosen = unitOf(m.uid)!
    const target = unit && targetsFrom(g, chosen, m.to).find(each => each.id === unit.id)
    if (target) {
      if (m.kind === 'aim' && m.target === target.id) return order({ unit: m.uid, to: m.to, action: 'strike', target: target.id })
      mode.value = { kind: 'aim', uid: m.uid, to: m.to, target: target.id }
      return
    }
    return back()
  }
  if (unit && unit.owner === YOU && !unit.done) {
    mode.value = { kind: 'selected', uid: unit.id }
    return
  }
  if (!unit && g.owner[tile] === YOU && BUILDS[g.terrain[tile]!]) {
    mode.value = { kind: 'build', tile }
    return
  }
  mode.value = m.kind === 'inspect' && m.tile === tile ? { kind: 'idle' } : { kind: 'inspect', tile }
}

/** From a move not yet acted on back to choosing where the unit goes. */
function back() {
  const m = mode.value
  view.value = copy(game.value)
  mode.value = m.kind === 'moved' || m.kind === 'aim' ? { kind: 'selected', uid: m.uid } : { kind: 'idle' }
}

function order(what: Order) {
  mode.value = { kind: 'idle' }
  if (act(game.value, what)) commit(true)
  else view.value = copy(game.value)
}

const moved = computed(() => {
  void version.value
  const m = mode.value
  if (m.kind !== 'moved' && m.kind !== 'aim') return undefined
  const unit = unitOf(m.uid)
  if (!unit) return undefined
  return { unit, to: m.to, targets: targetsFrom(game.value, unit, m.to), capture: canCapture(game.value, unit, m.to) }
})

function aimFirst() {
  const m = moved.value
  if (m?.targets.length) mode.value = { kind: 'aim', uid: m.unit.id, to: m.to, target: m.targets[0]!.id }
}

const aim = computed(() => {
  void version.value
  const m = mode.value
  if (m.kind !== 'aim') return undefined
  const unit = unitOf(m.uid)
  const target = unitOf(m.target)
  return unit && target ? { target, ...forecast(game.value, unit, m.to, target) } : undefined
})
const range = (pair: readonly [number, number]) => (pair[0] === pair[1] ? `${pair[0]}` : `${pair[0]}–${pair[1]}`)

function finishTurn() {
  mode.value = { kind: 'idle' }
  endTurn(game.value)
  commit()
}

// ---- maps of one's own ----

const maps = ref<SavedMap[]>([])
const pasted = ref('')
const pasteFailed = ref(false)
const dropping = ref<string>()
function openMaps() {
  maps.value = savedMaps()
  pasted.value = ''
  pasteFailed.value = false
  dropping.value = undefined
  panel.value = panel.value === 'maps' ? undefined : 'maps'
}
function edit(name: string, deal: MapDeal, id?: string) {
  panel.value = undefined
  mode.value = { kind: 'idle' }
  editing.value = { name, deal, id }
}
/** The map of this game as it was at the start: the bases as dealt, captures undone. */
function thisMap(): MapDeal {
  const g = game.value
  const start = g.name === undefined ? makeMap(g.seed) : handedMap(g.seed)?.deal
  return { terrain: [...g.terrain], owner: [...(start?.owner ?? g.owner)] }
}
function editSaved(map: SavedMap) {
  edit(map.name, decodeMap(map.map)!, map.id)
}
function drop(map: SavedMap) {
  if (dropping.value !== map.id) {
    dropping.value = map.id
    return
  }
  dropMap(map.id)
  dropping.value = undefined
  maps.value = savedMaps()
}
function importMap() {
  const found = parseMapText(pasted.value)
  pasteFailed.value = !found
  if (found) edit(found.name, found.deal)
}
/** Plays [text] (a map from the editor) as a new game against the bot. */
function playMap(text: string) {
  const seed = newSeed()
  handMap(seed, text)
  editing.value = undefined
  if (playCode) return playCode(seed)
  // Without a play page (tests): the new game right here.
  const found = parseMapText(text)!
  game.value = newGame(seed, props.level, false, found.deal, found.name)
  seen = game.value.nextEntry
  view.value = copy(game.value)
  commit()
}
inject(RESULT_ACTION, undefined)?.({ label: t('games.front.maps.editThis'), run: () => edit(game.value.name ?? '', thisMap()) })

// ---- building ----

const buildTile = computed(() => (mode.value.kind === 'build' ? mode.value.tile : undefined))
const buildable = computed(() => (buildTile.value === undefined ? [] : BUILDS[game.value.terrain[buildTile.value]!] ?? []))
const armySize = (p: number) => game.value.units.filter(unit => unit.owner === p).length
function buy(kind: Kind) {
  const tile = buildTile.value
  mode.value = { kind: 'idle' }
  if (tile !== undefined && build(game.value, tile, kind)) commit()
}

// ---- what the bar below says ----

/** What the tapped tile holds, for its card. */
const inspected = computed(() => {
  void version.value
  const m = mode.value
  const tile = m.kind === 'inspect' ? m.tile : m.kind === 'selected' ? unitOf(m.uid)?.at : undefined
  if (tile === undefined) return undefined
  const g = game.value
  const kind = g.terrain[tile]!
  return { tile, kind, holder: g.owner[tile], stars: STARS[kind], unit: unitAt(g, tile) }
})

const hint = computed(() => {
  const g = game.value
  if (g.phase.kind === 'over') return g.phase.winner === YOU ? t('games.front.youWon') : t('games.front.botWon')
  if (!yours.value) return t('games.front.botTurn')
  return t('games.front.yourTurn')
})

const unitPaint = (kind: Kind, owner: number) => paint(UNIT_SPRITES[kind], sideColor(owner), sideDark(owner))

const logShown = computed(() => (void version.value, [...game.value.log].reverse().filter(entry => entry.kind !== 'moved').slice(0, 100)))
function logText(entry: Entry): string {
  return t(`games.front.log.${entry.kind}`, {
    side: sideName(entry.p),
    other: entry.to === undefined ? t('games.front.neutral') : sideName(entry.to),
    unit: entry.unit ? kindName(entry.unit) : '',
    target: entry.other ? kindName(entry.other) : '',
    n: entry.n ?? 0,
  })
}
</script>

<template>
  <FrontEditor v-if="editing" :name="editing.name" :deal="editing.deal" :id="editing.id" @back="editing = undefined" @play="playMap" />
  <div v-else class="front mx-auto flex h-full w-full max-w-xl flex-col gap-1.5" data-front>
    <!-- Both sides, and the day. -->
    <div class="grid grid-cols-[1fr_auto_1fr] items-stretch gap-1.5">
      <div
        v-for="p in [YOU, BOT]"
        :key="p"
        class="relative flex min-w-0 items-center gap-1.5 border-2 bg-card px-1.5 py-1 shadow-[2px_2px_0_var(--hard-shadow)]"
        :class="[game.turn === p && !over ? 'border-foreground ring-2 ring-offset-1' : 'border-foreground/40', p === BOT ? 'order-3 flex-row-reverse text-right' : 'order-1']"
        :style="{ '--tw-ring-color': SIDE[p] }"
        :data-side="p"
      >
        <span class="size-3 shrink-0 border border-black/60" :style="{ background: SIDE[p] }" />
        <div class="grid min-w-0 flex-1 leading-tight">
          <span class="truncate text-xs font-black">{{ sideName(p) }}</span>
          <span class="flex gap-1.5 font-mono text-[0.65rem] tabular-nums" :class="p === BOT ? 'justify-end' : ''">
            <span v-tooltip="t('games.front.tips.funds', { n: game.players[p]!.funds })" data-funds><GameIcon name="coin" />{{ game.players[p]!.funds }}</span>
            <span v-tooltip="t('games.front.tips.properties', { n: propertiesOf(game, p) })">🏠{{ propertiesOf(game, p) }}</span>
            <span v-tooltip="t('games.front.tips.units', { n: armySize(p), max: ARMY })"><GameIcon name="swords" />{{ armySize(p) }}</span>
          </span>
        </div>
        <span v-if="bubbles[p]" :key="bubbles[p]!.id" class="front-bubble pointer-events-none absolute bottom-0 z-20 translate-y-1/2 border-2 border-foreground bg-white px-1.5 py-0.5 text-sm font-black whitespace-nowrap text-black shadow-[2px_2px_0_var(--hard-shadow)]" :class="p === BOT ? 'left-1' : 'right-1'" data-bubble>{{ bubbles[p]!.text }}</span>
      </div>
      <div v-tooltip="t('games.front.tips.day', { day: game.day, last: DAY_LIMIT })" class="order-2 grid content-center justify-items-center border-2 border-foreground/40 px-2 font-mono leading-tight" data-day>
        <span class="text-[0.6rem] text-muted-foreground">{{ t('games.front.day') }}</span>
        <span class="text-sm font-black tabular-nums">{{ game.day }}<span class="text-[0.6rem] text-muted-foreground">/{{ DAY_LIMIT }}</span></span>
      </div>
    </div>

    <!-- The map, with the panels over it. -->
    <div class="relative min-h-0 flex-1">
      <div class="relative mx-auto aspect-[10/14] h-full max-w-full border-2 border-foreground shadow-[3px_3px_0_var(--hard-shadow)]">
        <FrontBoard :game="game" :units="view" :version="version" :selected="selectedId" :marks="marks" :picked="picked" :pops="pops" @tile="onTile" />
        <button type="button" class="absolute top-1 left-1 grid size-8 place-items-center border-2 border-white/40 bg-black/50 text-sm" v-tooltip="t('games.front.maps.title')" :aria-label="t('games.front.maps.title')" data-open-maps @click="openMaps">🗺️</button>
        <button type="button" class="absolute top-1 right-1 grid size-8 place-items-center border-2 border-white/40 bg-black/50 text-sm" v-tooltip="t('games.front.logTitle')" :aria-label="t('games.front.logTitle')" data-open-log @click="panel = panel === 'log' ? undefined : 'log'"><GameIcon name="scroll" /></button>
      </div>

      <!-- What a factory or airfield builds. -->
      <div v-if="buildTile !== undefined" class="absolute inset-0 z-10 flex overflow-y-auto bg-black/60 p-2" data-build-panel @click.self="mode = { kind: 'idle' }">
        <div class="m-auto grid w-full max-w-sm gap-1.5 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
          <div class="flex items-center">
            <p class="m-0 flex-1 font-black">{{ TERRAIN_ICON[game.terrain[buildTile]!] }} {{ t('games.front.buildTitle', { funds: game.players[YOU]!.funds }) }}</p>
            <button type="button" class="px-1 text-lg leading-none" v-tooltip="t('games.front.close')" :aria-label="t('games.front.close')" @click="mode = { kind: 'idle' }">✕</button>
          </div>
          <button
            v-for="kind in buildable"
            :key="kind"
            type="button"
            class="flex items-center gap-2 border-2 border-foreground/60 px-2 py-1 text-left disabled:opacity-40"
            :disabled="!canBuild(game, buildTile, kind)"
            :data-buy="kind"
            @click="buy(kind)"
          >
            <svg viewBox="0 0 10 10" class="size-8 shrink-0" shape-rendering="crispEdges" aria-hidden="true"><path v-for="layer in unitPaint(kind, YOU)" :key="layer.fill" :d="layer.d" :fill="layer.fill" /></svg>
            <span class="grid min-w-0 flex-1 leading-tight">
              <span class="text-sm font-black">{{ kindName(kind) }}</span>
              <span class="text-[0.65rem] text-muted-foreground">{{ t(`games.front.units.${kind}.text`) }}</span>
            </span>
            <span class="grid shrink-0 justify-items-end font-mono text-[0.65rem] leading-tight">
              <span class="text-sm font-black"><GameIcon name="coin" />{{ TYPES[kind].cost }}</span>
              <span><GameIcon name="steps" />{{ TYPES[kind].move }} <GameIcon name="target" />{{ TYPES[kind].min === TYPES[kind].max ? TYPES[kind].min : `${TYPES[kind].min}–${TYPES[kind].max}` }}</span>
            </span>
          </button>
          <p v-if="armySize(YOU) >= ARMY" class="m-0 text-xs text-muted-foreground">{{ t('games.front.armyFull', { max: ARMY }) }}</p>
        </div>
      </div>

      <!-- Maps of one's own: laid in the editor, kept on this device. -->
      <div v-else-if="panel === 'maps'" class="absolute inset-0 z-10 flex overflow-y-auto bg-black/60 p-2" data-maps>
        <div class="m-auto grid w-full max-w-sm gap-2 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
          <div class="flex items-center">
            <p class="m-0 flex-1 font-black">🗺️ {{ t('games.front.maps.title') }}</p>
            <button type="button" class="px-1 text-lg leading-none" v-tooltip="t('games.front.close')" :aria-label="t('games.front.close')" @click="panel = undefined">✕</button>
          </div>
          <div class="grid grid-cols-2 gap-1.5">
            <button type="button" class="h-10 border-2 border-foreground bg-primary px-2 text-sm font-black text-primary-foreground" data-new-map @click="edit('', blankMap())">✎ {{ t('games.front.maps.new') }}</button>
            <button type="button" class="h-10 border-2 border-foreground/70 px-2 text-sm font-bold" data-edit-this-map @click="edit(game.name ?? '', thisMap())">✎ {{ t('games.front.maps.fromThis') }}</button>
          </div>
          <ul v-if="maps.length" class="m-0 grid list-none gap-1 p-0">
            <li v-for="map in maps" :key="map.id" class="flex items-center gap-1 border-2 border-foreground/40 p-1" :data-saved-map="map.id">
              <span class="min-w-0 flex-1 truncate px-1 text-sm font-bold">{{ map.name }}</span>
              <button type="button" class="h-8 border-2 border-foreground bg-primary px-2 text-xs font-black text-primary-foreground" v-tooltip="t('games.front.maps.play')" :aria-label="t('games.front.maps.play')" data-play-saved @click="playMap(`GF1:${map.map}:${map.name}`)">▶</button>
              <button type="button" class="h-8 border-2 border-foreground/70 px-2 text-xs font-bold" v-tooltip="t('games.front.maps.edit')" :aria-label="t('games.front.maps.edit')" data-edit-saved @click="editSaved(map)">✎</button>
              <button type="button" class="h-8 border-2 px-2 text-xs font-bold" :class="dropping === map.id ? 'border-destructive bg-destructive text-white' : 'border-foreground/70'" v-tooltip="t('games.front.maps.delete')" :aria-label="t('games.front.maps.delete')" data-drop-saved @click="drop(map)"><template v-if="dropping === map.id">{{ t('games.front.maps.deleteSure') }}</template><GameIcon v-else name="trash" /></button>
            </li>
          </ul>
          <p v-else class="m-0 text-sm text-muted-foreground">{{ t('games.front.maps.none') }}</p>
          <form class="grid gap-1" @submit.prevent="importMap">
            <label class="text-xs font-bold" for="front-map-paste">{{ t('games.front.maps.paste') }}</label>
            <div class="flex gap-1">
              <input id="front-map-paste" v-model="pasted" class="h-9 min-w-0 flex-1 border-2 border-input bg-background px-2 font-mono text-xs" placeholder="GF1:…" data-paste-map />
              <button type="submit" class="h-9 border-2 border-foreground/70 px-2 text-sm font-bold disabled:opacity-40" :disabled="!pasted.trim()" data-import-map>{{ t('games.front.maps.open') }}</button>
            </div>
            <p v-if="pasteFailed" class="m-0 text-xs text-destructive" role="alert">{{ t('games.front.maps.pasteFailed') }}</p>
          </form>
          <p class="m-0 text-xs text-muted-foreground">{{ t('games.front.maps.hint') }}</p>
        </div>
      </div>

      <!-- The log, for those who want it in words. -->
      <div v-else-if="panel === 'log'" class="absolute inset-0 z-10 grid bg-black/60 p-2" data-log>
        <div class="flex min-h-0 flex-col gap-1 border-2 border-foreground bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]">
          <div class="flex items-center">
            <p class="m-0 flex-1 font-black"><GameIcon name="scroll" /> {{ t('games.front.logTitle') }}</p>
            <button type="button" class="px-1 text-lg leading-none" v-tooltip="t('games.front.close')" :aria-label="t('games.front.close')" @click="panel = undefined">✕</button>
          </div>
          <ol class="m-0 min-h-0 flex-1 list-none overflow-y-auto p-0 text-xs">
            <li v-for="entry in logShown" :key="entry.id" class="flex items-center gap-1.5 border-b border-foreground/10 py-0.5">
              <span class="size-2 shrink-0" :style="{ background: SIDE[entry.p as 0 | 1] }" />{{ logText(entry) }}
            </li>
          </ol>
        </div>
      </div>
    </div>

    <!-- One row of fixed height, whatever it holds, so the map above never changes size. -->
    <div class="relative flex h-14 shrink-0 items-center gap-1.5 border-2 border-foreground bg-card p-1.5 shadow-[3px_3px_0_var(--hard-shadow)]" data-bar>
      <!-- A strike lined up: what it would do. -->
      <template v-if="free && aim">
        <div class="grid min-w-0 flex-1 leading-tight" data-forecast>
          <span class="text-xs font-black"><GameIcon name="target" /> {{ kindName(aim.target.kind) }}</span>
          <span class="font-mono text-xs">
            <span v-tooltip="t('games.front.tips.deal')"><GameIcon name="burst" />{{ range(aim.deal) }}%</span>
            <span v-if="aim.kills[1]" class="font-black"> ☠️</span>
            <span v-if="aim.take" v-tooltip="t('games.front.tips.take')" class="ml-2">↩️{{ range(aim.take) }}%</span>
          </span>
        </div>
        <button type="button" class="h-full border-2 border-foreground bg-primary px-3 text-sm font-black text-primary-foreground" data-fire @click="order({ unit: moved!.unit.id, to: moved!.to, action: 'strike', target: aim.target.id })"><GameIcon name="fire" /> {{ t('games.front.fire') }}</button>
        <button type="button" class="grid size-11 shrink-0 place-items-center border-2 border-foreground/70 text-lg" v-tooltip="t('games.front.back')" :aria-label="t('games.front.back')" @click="mode = { kind: 'moved', uid: moved!.unit.id, to: moved!.to }">✕</button>
      </template>
      <!-- A move made: what to do there. -->
      <template v-else-if="free && moved">
        <button v-if="moved.targets.length" type="button" class="h-full flex-1 border-2 border-foreground bg-primary px-2 text-sm font-black text-primary-foreground" data-strike-button @click="aimFirst"><GameIcon name="swords" /> {{ t('games.front.strike') }}</button>
        <button v-if="moved.capture" type="button" class="h-full flex-1 border-2 border-foreground bg-primary px-2 text-sm font-black text-primary-foreground" data-capture-button @click="order({ unit: moved.unit.id, to: moved.to, action: 'capture' })"><GameIcon name="flag" /> {{ t('games.front.capture') }}</button>
        <button type="button" class="h-full flex-1 border-2 border-foreground px-2 text-sm font-black" data-wait @click="order({ unit: moved.unit.id, to: moved.to, action: 'wait' })">✋ {{ t('games.front.wait') }}</button>
        <button type="button" class="grid size-11 shrink-0 place-items-center border-2 border-foreground/70 text-lg" v-tooltip="t('games.front.back')" :aria-label="t('games.front.back')" data-back @click="back">✕</button>
      </template>
      <!-- A tile or unit looked at. -->
      <template v-else-if="inspected">
        <svg v-if="inspected.unit" viewBox="0 0 10 10" class="size-10 shrink-0" shape-rendering="crispEdges" aria-hidden="true"><path v-for="layer in unitPaint(inspected.unit.kind, inspected.unit.owner)" :key="layer.fill" :d="layer.d" :fill="layer.fill" /></svg>
        <span v-else class="grid size-10 shrink-0 place-items-center text-2xl">{{ TERRAIN_ICON[inspected.kind] }}</span>
        <div class="grid min-w-0 flex-1 leading-tight" data-card>
          <span v-if="inspected.unit" class="truncate text-xs font-black">
            {{ kindName(inspected.unit.kind) }} · <GameIcon name="heart" />{{ shown(inspected.unit.hp) }}/10 · <GameIcon name="steps" />{{ TYPES[inspected.unit.kind].move }} · <GameIcon name="target" />{{ TYPES[inspected.unit.kind].min === TYPES[inspected.unit.kind].max ? TYPES[inspected.unit.kind].min : `${TYPES[inspected.unit.kind].min}–${TYPES[inspected.unit.kind].max}` }}
          </span>
          <span class="truncate text-xs" :class="inspected.unit ? 'text-muted-foreground' : 'font-black'">
            {{ t(`games.front.terrain.${inspected.kind}`) }} · {{ '★'.repeat(inspected.stars) || t('games.front.noCover') }}<template v-if="inspected.holder !== null && inspected.holder !== undefined"> · {{ sideName(inspected.holder) }}</template><template v-if="game.capture[inspected.tile]! < 20"> · <GameIcon name="flag" />{{ game.capture[inspected.tile] }}</template>
          </span>
          <span v-if="inspected.unit && mode.kind === 'inspect' && inspected.unit.owner !== YOU" class="truncate text-[0.65rem] text-muted-foreground">{{ t('games.front.threatHint') }}</span>
        </div>
        <button type="button" class="grid size-11 shrink-0 place-items-center border-2 border-foreground/70 text-lg" v-tooltip="t('games.front.close')" :aria-label="t('games.front.close')" data-close-card @click="mode = { kind: 'idle' }">✕</button>
      </template>
      <!-- Otherwise: whose turn, and the end of yours. -->
      <template v-else>
        <span class="size-3 shrink-0 border-2 border-black/70" :style="{ background: SIDE[over ? (game.phase as { winner: 0 | 1 }).winner : (game.turn as 0 | 1)] }" />
        <p class="m-0 min-w-0 flex-1 text-sm leading-tight font-black" :class="{ 'text-muted-foreground': !yours && !over }" role="status" aria-live="polite" data-banner>{{ hint }}<span v-if="!yours && !over" class="front-dots"> •••</span></p>
        <button v-if="yours" type="button" class="h-full border-2 border-foreground bg-foreground px-3 text-sm font-black text-background disabled:opacity-40" :disabled="busy" data-end-turn @click="finishTurn">⏭️ {{ t('games.front.endTurn') }}</button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.front-bubble { animation: front-bubble 0.25s ease-out; }
.front-dots { animation: front-dots 1s steps(3) infinite; }
@keyframes front-bubble { from { transform: translateY(50%) scale(0.7); opacity: 0; } }
@keyframes front-dots { 50% { opacity: 0.3; } }
@media (prefers-reduced-motion: reduce) {
  .front-bubble, .front-dots { animation: none; }
}
</style>
