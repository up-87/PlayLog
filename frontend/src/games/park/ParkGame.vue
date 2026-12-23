<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { sfx } from '../audio'
import { notForGame, useTouchScreen } from '../controls'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { canAdd, COASTER_TYPES, COASTERS, completion, type CoasterType, coasterCost, endOf, ghostOf, isCurve, type LaidKind, newCoaster, pieceCost, piecesOf, readTrack, addPiece, sample } from './coaster'
import { type Layout, LAYOUTS, layoutsOf } from './layouts'
import PieceIcon from './PieceIcon.vue'
import { clampView, drawPark, fitView, type Preview, project, thumbnail, tileAt, type View, zoomStep } from './draw'
import { settle, STEP, stepPark } from './guests'
import {
  addTrack, borrow, coasterChanged, setSections, TOWER_SECTIONS, onMap, placeLayout, SIZE, tryLayout, type Building, bulldoze, coasterGround, dayOf, fire, freeArea, GOALS, goalParts, hire, inPark, isRide, MAX_LOAN, monthOf, type Park, PATH_COST, PLAIN_LOOK, type Theme, THEMES,
  placePath, placeRide, placeScenery, placeStall, type Refusal, removeBuilding, removeTrack, repay, RIDES, type RideKind, SCENERY, type SceneryKind, SEASON, STAFF,
  type StaffKind, startCoaster, STALLS, type StallKind, valueOf, yearOf,
} from './park'
import { chosenScenario } from './scenarioIds'
import { SCENARIOS, scenarioPark } from './scenarios'

/**
 * Thrill Acres: a theme park on the canvas, the tools below it, figures above. Lay paths from the
 * gate, put down rides and stalls, build roller coasters piece by piece; guests come if the park is
 * good, and the level's goal must stand at the end of its last season. Kept on the device.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const keeper = useGameSave<Park>()

function load(): Park {
  const saved = keeper.restored
  if (!saved || saved.v !== 1) return scenarioPark(chosenScenario(props.seed) ?? 'free', props.seed, props.level)
  // Parks saved before there were scenarios are on open land.
  saved.scenario ??= 'free'
  saved.goal ??= GOALS[saved.level]
  saved.look ??= PLAIN_LOOK
  for (const b of saved.buildings) {
    // Parks saved before there were kinds of coaster have steel loopers.
    if (b.coaster && !b.coaster.type) b.coaster.type = 'looping'
    // Track laid before it had pitch and bank is taken up for what it cost: the station stays, to build on.
    if (b.coaster && b.coaster.pieces.some(p => p.pitch === undefined)) {
      saved.cash += (b.coaster.pieces.length - 3) * COASTERS[b.coaster.type].track
      Object.assign(b.coaster, { pieces: b.coaster.pieces.slice(0, 3).map(p => ({ ...p, pitch: 0, bank: 0 })), closed: false, test: undefined })
      b.open = false
      saved.building ??= b.id
    }
    if (b.coaster?.closed) b.coaster.path = sample(b.coaster)
  }
  for (const b of saved.buildings) if (b.coaster && !b.coaster.closed) coasterChanged(saved, b)
  return saved
}
const park = load()
settle(park)
const goal = park.goal
const scenario = park.scenario as keyof typeof SCENARIOS
/** A scenario's story and mission, shown before its gates open. */
const briefing = ref(park.scenario !== 'free' && park.clock === 0)

function save() {
  // The coaster paths are found again on loading.
  const paths = park.buildings.map(b => b.coaster?.path)
  for (const b of park.buildings) if (b.coaster) b.coaster.path = undefined
  keeper.save(JSON.parse(JSON.stringify(park)) as Park)
  park.buildings.forEach((b, i) => {
    if (b.coaster) b.coaster.path = paths[i]
  })
}

type Tool = 'look' | 'path' | 'bulldoze' | { coaster: CoasterType; layout?: string } | { ride: RideKind } | { stall: StallKind } | { scenery: SceneryKind }
const tool = ref<Tool>('look')
const menu = ref<'rides' | 'stalls' | 'scenery' | 'staff' | 'money' | 'guests' | 'goal' | null>(null)
const turn = ref(0)
const speed = ref(briefing.value ? 0 : 1)
const selected = ref<number>()
const refusal = ref<Refusal | 'noWay'>()
let refusalTimer = 0
const toolKey = (each: Tool) => (typeof each === 'string' ? each : 'ride' in each ? `ride:${each.ride}` : 'stall' in each ? `stall:${each.stall}` : 'coaster' in each ? `coaster:${each.coaster}:${each.layout ?? ''}` : `scenery:${each.scenery}`)

/** The figures shown, copied from the park a few times a second. */
const hud = reactive({ cash: park.cash, guests: 0, rating: park.rating, month: 0, day: 1, year: 1, loan: park.loan, fee: park.entryFee, tick: 0 })
function copyHud() {
  Object.assign(hud, { cash: park.cash, guests: inPark(park), rating: park.rating, month: monthOf(park) % SEASON, day: dayOf(park), year: yearOf(park), loan: park.loan, fee: park.entryFee, tick: hud.tick + 1 })
}

// ── Time ──

const SPEEDS = [0, 1, 2, 4]
let owed = 0
let lastMonth = monthOf(park)
let finishTimer = 0
let hudTimer = 0
function frameStep() {
  if (park.outcome) return
  owed += (1 / 60) * SPEEDS[speed.value]!
  while (owed >= STEP) {
    owed -= STEP
    stepPark(park)
    if (park.outcome) return finish()
  }
  if (monthOf(park) !== lastMonth) {
    lastMonth = monthOf(park)
    sfx('coin')
    save()
  }
  if (++hudTimer % 15 === 0) copyHud()
}
function finish() {
  copyHud()
  save()
  sfx(park.outcome === 'WON' ? 'win' : 'lose')
  finishTimer = window.setTimeout(() => emit('finished', { outcome: park.outcome!, score: valueOf(park) }), 3500)
}
watch(paused, now => now && save())
onBeforeUnmount(() => {
  window.clearTimeout(finishTimer)
  window.clearTimeout(refusalTimer)
  if (!park.outcome) save()
})

// ── The canvas ──

const stage = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
let view: View = fitView(800, 500)
let ctx: CanvasRenderingContext2D | null = null
let hover: [number, number] | undefined
const started = performance.now()

function resize() {
  const el = stage.value
  const c = canvas.value
  if (!el || !c) return
  const rect = el.getBoundingClientRect()
  const dpr = Math.min(3, window.devicePixelRatio || 1)
  c.width = Math.round(rect.width * dpr)
  c.height = Math.round(rect.height * dpr)
  const fresh = view.width === 800 && view.height === 500
  if (fresh) view = fitView(rect.width, rect.height, dpr)
  view.width = rect.width
  view.height = rect.height
  if (view.dpr !== dpr) {
    view.want = (view.want * view.dpr) / dpr
    view.dpr = dpr
    clampView(view)
  }
  ctx = c.getContext('2d')
}
let observer: ResizeObserver | undefined
onMounted(() => {
  resize()
  observer = new ResizeObserver(resize)
  if (stage.value) observer.observe(stage.value)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('keydown', onKey)
})

const buildingCoaster = computed(() => {
  void hud.tick
  const b = park.buildings.find(o => o.id === selected.value)
  return b?.coaster && !b.coaster.closed ? b : undefined
})

function footprint(x: number, y: number): { x: number; y: number; w: number; d: number } | undefined {
  const each = tool.value
  if (typeof each === 'string') return each === 'look' ? undefined : { x, y, w: 1, d: 1 }
  if ('coaster' in each) {
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][turn.value]!
    return { x: Math.min(x, x + dx! * 2), y: Math.min(y, y + dy! * 2), w: dx ? 3 : 1, d: dy ? 3 : 1 }
  }
  if ('ride' in each) {
    const spec = RIDES[each.ride]
    const [w, d] = turn.value % 2 ? [spec.d, spec.w] : [spec.w, spec.d]
    return { x: x - Math.floor((w - 1) / 2), y: y - Math.floor((d - 1) / 2), w, d }
  }
  return { x, y, w: 1, d: 1 }
}

/** The design the coaster tool builds, if it builds one whole. */
const design = computed<Layout | undefined>(() => {
  const each = tool.value
  return typeof each !== 'string' && 'coaster' in each && each.layout ? LAYOUTS.find(l => l.id === each.layout) : undefined
})
/** Designs face the other way round. */
const mirrored = ref(false)

function previewAt(): Preview | undefined {
  if (!hover || tool.value === 'look' || buildingCoaster.value) return undefined
  if (design.value) {
    const trial = tryLayout(park, hover[0], hover[1], turn.value, design.value, mirrored.value)
    return { tiles: trial.tiles, ok: !trial.refused }
  }
  const area = footprint(hover[0], hover[1])
  if (!area) return undefined
  const tiles = []
  for (let j = area.y; j < area.y + area.d; j++) for (let i = area.x; i < area.x + area.w; i++) tiles.push({ x: i, y: j })
  let ok = true
  const each = tool.value
  if (typeof each !== 'string' && ('ride' in each || 'stall' in each || 'coaster' in each)) ok = !freeArea(park, area.x, area.y, area.w, area.d)
  return { tiles, ok }
}

function draw() {
  if (!ctx) return
  drawPark(ctx, { park, view, time: (performance.now() - started) / 1000, preview: previewAt(), selected: selected.value, building: buildingCoaster.value, ghost: ghostNow(), thoughts: view.zoom * view.dpr >= 1 })
}
useFixedLoop(frameStep, draw, computed(() => paused.value))

// ── Pointing ──

const pointers = new Map<number, { x: number; y: number }>()
let dragged = 0
let painting = false
let pinch: { d: number; zoom: number } | undefined
let lastTouchTile = ''

function local(event: PointerEvent | WheelEvent): [number, number] {
  const rect = canvas.value!.getBoundingClientRect()
  return [event.clientX - rect.left, event.clientY - rect.top]
}
const paints = () => tool.value === 'path' || tool.value === 'bulldoze' || (typeof tool.value !== 'string' && 'scenery' in tool.value)

function down(event: PointerEvent) {
  canvas.value?.setPointerCapture(event.pointerId)
  const [x, y] = local(event)
  pointers.set(event.pointerId, { x, y })
  dragged = 0
  hover = tileAt(view, x, y)
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    pinch = { d: Math.hypot(a!.x - b!.x, a!.y - b!.y), zoom: view.want }
    painting = false
    return
  }
  painting = event.button === 0 && paints() && !buildingCoaster.value
  if (painting) act(hover[0], hover[1])
}
function move(event: PointerEvent) {
  const [x, y] = local(event)
  const before = pointers.get(event.pointerId)
  if (!before) {
    if (event.pointerType === 'mouse') hover = tileAt(view, x, y)
    return
  }
  pointers.set(event.pointerId, { x, y })
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    view.want = pinch.zoom * (Math.hypot(a!.x - b!.x, a!.y - b!.y) / pinch.d)
    view.x -= (x - before.x) / 2 / view.zoom
    view.y -= (y - before.y) / 2 / view.zoom
    clampView(view)
    return
  }
  dragged += Math.abs(x - before.x) + Math.abs(y - before.y)
  const tile = tileAt(view, x, y)
  if (painting) {
    if (!hover || tile[0] !== hover[0] || tile[1] !== hover[1]) act(tile[0], tile[1])
    hover = tile
    return
  }
  hover = tile
  if (dragged > 6) {
    view.x -= (x - before.x) / view.zoom
    view.y -= (y - before.y) / view.zoom
    clampView(view)
  }
}
function up(event: PointerEvent) {
  const had = pointers.delete(event.pointerId)
  if (pointers.size < 2) pinch = undefined
  if (!had || painting || dragged > 6 || pointers.size) {
    painting = false
    return
  }
  const [x, y] = local(event)
  const [tx, ty] = tileAt(view, x, y)
  // On a touch screen a build is tapped twice: once to see where it goes, then to put it there.
  const builds = tool.value !== 'look' && !paints()
  if (event.pointerType === 'touch' && builds) {
    const key = `${tx},${ty},${turn.value},${toolKey(tool.value)}`
    if (lastTouchTile !== key) {
      lastTouchTile = key
      hover = [tx, ty]
      return
    }
    lastTouchTile = ''
  }
  act(tx, ty)
}
function wheel(event: WheelEvent) {
  event.preventDefault()
  const [x, y] = local(event)
  const before = tileAt(view, x, y)
  view.want *= Math.exp(-Math.max(-200, Math.min(200, event.deltaY)) * 0.004)
  clampView(view)
  const [ax, ay] = project(view, before[0] + 0.5, before[1] + 0.5)
  view.x += (ax - x) / view.zoom
  view.y += (ay - y) / view.zoom
  clampView(view)
}

function refuse(why: Refusal | 'noWay') {
  refusal.value = why
  sfx('wrong')
  window.clearTimeout(refusalTimer)
  refusalTimer = window.setTimeout(() => (refusal.value = undefined), 1600)
}

function act(x: number, y: number) {
  if (park.outcome) return
  const each = tool.value
  const area = footprint(x, y)
  if (each === 'look') {
    const id = onMap(x, y) ? park.taken[x + y * SIZE] : 0
    const b = id ? park.buildings.find(o => o.id === id) : undefined
    selected.value = b?.id
    if (b) {
      menu.value = null
      sfx('click')
    }
    return
  }
  let result: unknown
  if (each === 'path') result = placePath(park, x, y)
  else if (each === 'bulldoze') result = bulldoze(park, x, y) ? undefined : 'none'
  else if ('coaster' in each && design.value) {
    result = placeLayout(park, x, y, turn.value, design.value, mirrored.value)
    if (typeof result === 'object') {
      selected.value = (result as Building).id
      tool.value = 'look'
    }
  } else if ('coaster' in each) {
    const [dx, dy] = [[1, 0], [0, 1], [-1, 0], [0, -1]][turn.value]!
    // Started from the end the arrow points away from.
    const sx = dx! < 0 || dy! < 0 ? area!.x + area!.w - 1 : area!.x
    const sy = dx! < 0 || dy! < 0 ? area!.y + area!.d - 1 : area!.y
    result = startCoaster(park, sx, sy, turn.value, each.coaster)
    if (typeof result === 'object') {
      selected.value = (result as Building).id
      tool.value = 'look'
    }
  } else if ('ride' in each) result = placeRide(park, each.ride, area!.x, area!.y, turn.value)
  else if ('stall' in each) result = placeStall(park, each.stall, x, y, turn.value)
  else result = placeScenery(park, each.scenery, x, y)
  if (typeof result === 'string') {
    if (result !== 'none' && !painting) refuse(result as Refusal)
    else if (result === 'cash') refuse('cash')
    return
  }
  sfx(each === 'bulldoze' ? 'push' : each === 'path' ? 'click' : 'place')
  copyHud()
}

// ── Keys ──

const held = new Set<string>()
function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  const key = event.key.toLowerCase()
  const pan = 40 / view.zoom
  if (key === 'r') turn.value = (turn.value + 1) % 4
  else if (key === 'm') mirrored.value = !mirrored.value
  else if (key === 'escape') {
    tool.value = 'look'
    menu.value = null
    selected.value = undefined
  } else if (key === 'arrowleft' || key === 'a') view.x -= pan
  else if (key === 'arrowright' || key === 'd') view.x += pan
  else if (key === 'arrowup' || key === 'w') view.y -= pan
  else if (key === 'arrowdown' || key === 's') view.y += pan
  else if (key === '+' || key === '=') zoomStep(view, 1)
  else if (key === '-') zoomStep(view, -1)
  else if (key === ' ') speed.value = speed.value ? 0 : 1
  else return
  clampView(view)
  held.add(key)
  event.preventDefault()
}

// ── Panels ──

const STALL_ICON: Record<StallKind, string> = { burger: '🍔', drinks: '🥤', icecream: '🍦', balloons: '🎈', toilets: '🚻' }
/** The scenery by theme, the scenario's own first, the plain kinds before them all. */
const SCENERY_GROUPS = computed(() => {
  const own = SCENARIOS[scenario]?.theme
  const themes: (Theme | 'plain')[] = ['plain', ...(own ? [own] : []), ...THEMES.filter(theme => theme !== own)]
  return themes.map(theme => ({ theme, kinds: (Object.keys(SCENERY) as SceneryKind[]).filter(kind => (SCENERY[kind].theme ?? 'plain') === theme) }))
})
const parts = computed(() => (void hud.tick, goalParts(park)))
function openGates() {
  briefing.value = false
  speed.value = 1
  sfx('click')
}
const STAFF_ICON: Record<StaffKind, string> = { handyman: '🧹', mechanic: '🔧', entertainer: '🤡' }
/** The pieces of a coaster of [type], in the builder's groups. */
function pieceGroups(type: CoasterType): { group: 'track' | 'turns' | 'bank' | 'special'; kinds: LaidKind[] }[] {
  const all = piecesOf(type)
  const groups = [
    { group: 'track' as const, kinds: all.filter(k => k === 'straight' || k === 'up' || k === 'down') },
    { group: 'turns' as const, kinds: all.filter(isCurve) },
    { group: 'bank' as const, kinds: all.filter(k => k === 'bankLeft' || k === 'unbank' || k === 'bankRight') },
    { group: 'special' as const, kinds: all.filter(k => ['loop', 'corkLeft', 'corkRight', 'launch', 'brakes'].includes(k)) },
  ]
  return groups.filter(g => g.kinds.length)
}
/** What a design costs to build whole on open land. */
const designCost = (layout: Layout) => {
  const coaster = newCoaster(0, 20, 0, layout.type)
  for (const { kind, chain } of readTrack(layout.track)) addPiece(coaster, kind, chain, () => 'free')
  return coasterCost(coaster)
}
const DESIGN_COST = Object.fromEntries(LAYOUTS.map(l => [l.id, designCost(l)]))
/** What a coaster of [type] can do beyond plain track, as piece pictures. */
const featuresOf = (type: CoasterType): string[] => {
  const spec = COASTERS[type]
  return [...(spec.bank ? ['bankRight'] : []), ...(spec.loop ? ['loop'] : []), ...(spec.cork ? ['corkRight'] : []), ...(spec.launch ? ['launch'] : []), ...(spec.chain ? ['chain'] : [])]
}
/** The piece pointed at in the builder, shown on the track before it is laid. */
const ghostKind = ref<LaidKind>()
function ghostNow() {
  const b = buildingCoaster.value
  const kind = ghostKind.value
  if (!b || !kind) return undefined
  return { samples: ghostOf(b.coaster!, kind), ok: !!canLay.value[kind] }
}
/** Where the track being built ends: its height, slope and bank. */
const trackState = computed(() => {
  void hud.tick
  const b = buildingCoaster.value
  if (!b) return ''
  const end = endOf(b.coaster!)
  return t('games.park.trackState', { h: Math.round(end.h), pitch: t(`games.park.pitches.${end.pitch}`), bank: t(`games.park.banks.${end.bank}`) })
})
const chain = ref(true)
/** The flat rides, cheapest first. */
const FLAT = (Object.keys(RIDES) as RideKind[]).sort((a, b) => RIDES[a].cost - RIDES[b].cost)
const picture = (what: Parameters<typeof thumbnail>[0]) => thumbnail(what)
const pictureOf = (b: Building) => (b.coaster ? picture({ coaster: b.coaster.type }) : b.kind in RIDES ? picture({ ride: b.kind as RideKind }) : picture({ stall: b.kind as StallKind }))

const chosen = computed(() => {
  void hud.tick
  return park.buildings.find(b => b.id === selected.value)
})
function pick(each: Tool) {
  tool.value = each
  menu.value = null
  selected.value = undefined
  sfx('click')
}
function toggleMenu(which: NonNullable<typeof menu.value>) {
  menu.value = menu.value === which ? null : which
  selected.value = undefined
}
const isTool = (each: Tool) => toolKey(each) === toolKey(tool.value)

function lay(kind: LaidKind) {
  const b = buildingCoaster.value
  if (!b) return
  if (addTrack(park, b, kind, chain.value)) {
    sfx(b.coaster!.closed ? (b.coaster!.test?.ok ? 'win' : 'wrong') : 'place')
    if (b.coaster!.closed && b.coaster!.test?.ok) b.open = true
  } else refuse(park.cash < pieceCost(b.coaster!.type, kind, endOf(b.coaster!).pitch) ? 'cash' : 'blocked')
  if (!canLay.value[kind]) ghostKind.value = undefined
  copyHud()
}
/** Lays the shortest track that brings the coaster back to its station, as far as the money goes. */
function complete() {
  const b = buildingCoaster.value
  if (!b) return
  const kinds = completion(b.coaster!, coasterGround(park, b))
  if (!kinds) return refuse('noWay')
  for (const kind of kinds) if (!addTrack(park, b, kind, chain.value && COASTERS[b.coaster!.type].chain)) return lay(kind)
  sfx(b.coaster!.closed ? (b.coaster!.test?.ok ? 'win' : 'wrong') : 'place')
  if (b.coaster!.closed && b.coaster!.test?.ok) b.open = true
  copyHud()
}
function unlay() {
  const b = chosen.value
  if (b && removeTrack(park, b)) sfx('pop')
  copyHud()
}
const canLay = computed(() => {
  void hud.tick
  const b = buildingCoaster.value
  if (!b) return {} as Record<string, boolean>
  const ground = coasterGround(park, b)
  return Object.fromEntries(piecesOf(b.coaster!.type).map(kind => [kind, canAdd(b.coaster!, kind, ground)]))
})
/** How tall a tower ride stands, in metres (two to a unit of height). */
const towerHeight = (b: Building) => Math.round(((b.kind === 'sky' ? 26.4 : 23) + (b.sections ?? 0) * (TOWER_SECTIONS[b.kind as RideKind]?.metres ?? 0)) * 2)
function section(b: Building, change: number) {
  if (setSections(park, b, (b.sections ?? 0) + change)) sfx(change > 0 ? 'place' : 'pop')
  else refuse('cash')
  copyHud()
}
function setPrice(b: Building, change: number) {
  b.price = Math.max(0, Math.min(20, b.price + change))
  copyHud()
}
function toggleOpen(b: Building) {
  if (b.coaster && !b.coaster.test?.ok) return
  b.open = !b.open
  sfx('click')
  copyHud()
}
function demolish(b: Building) {
  removeBuilding(park, b)
  selected.value = undefined
  sfx('push')
  copyHud()
}
function setFee(change: number) {
  park.entryFee = Math.max(0, Math.min(40, park.entryFee + change))
  copyHud()
}
function hireOne(kind: StaffKind) {
  hire(park, kind)
  sfx('click')
  copyHud()
}
function fireOne(kind: StaffKind) {
  const s = [...park.staff].reverse().find(o => o.kind === kind)
  if (s) fire(park, s.id)
  copyHud()
}
const staffCount = (kind: StaffKind) => (void hud.tick, park.staff.filter(s => s.kind === kind).length)
const money = (value: number) => `${value < 0 ? '−' : ''}$${Math.abs(Math.round(value)).toLocaleString()}`
const thisMonth = computed(() => {
  void hud.tick
  const income = Object.entries(park.month.income)
  const spent = Object.entries(park.month.spent)
  return { income, spent }
})
const history = computed(() => (void hud.tick, park.history.slice(-12)))
const mood = computed(() => {
  void hud.tick
  const guests = park.guests.filter(g => g.state !== 'gone')
  const avg = (f: (g: (typeof guests)[number]) => number) => (guests.length ? guests.reduce((s, g) => s + f(g), 0) / guests.length : 0)
  const thoughts = new Map<string, number>()
  for (const g of guests) if (g.thought) thoughts.set(g.thought.icon, (thoughts.get(g.thought.icon) ?? 0) + 1)
  return {
    happy: avg(g => g.happiness), hunger: avg(g => g.hunger), thirst: avg(g => g.thirst), bladder: avg(g => g.bladder), energy: avg(g => g.energy), nausea: avg(g => g.nausea),
    thoughts: [...thoughts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
  }
})
const rideName = (b: Building) => (b.coaster ? t(`games.park.coasters.${b.coaster.type}`) : b.kind in RIDES ? t(`games.park.rides.${b.kind}`) : t(`games.park.stalls.${b.kind}`))
const ratingPercent = (v: number) => `${Math.min(100, v * 10)}%`
</script>

<template>
  <div class="park relative mx-auto flex h-full w-full max-w-6xl flex-col gap-1 p-1 text-sm" data-park>
    <!-- Figures -->
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border-2 border-foreground/80 bg-card px-2 py-1 font-mono text-xs font-bold shadow-[3px_3px_0_var(--hard-shadow)]">
      <span :class="hud.cash < 0 ? 'text-destructive' : ''" data-cash><GameIcon name="coin" /> {{ money(hud.cash) }}</span>
      <span data-guests><GameIcon name="people" /> {{ hud.guests }}<span v-if="goal.guests" class="text-muted-foreground">/{{ goal.guests }}</span></span>
      <span data-rating><GameIcon name="star" /> {{ hud.rating }}<span v-if="goal.rating" class="text-muted-foreground">/{{ goal.rating }}</span></span>
      <span><GameIcon name="calendar" /> {{ t(`games.park.months.${hud.month}`) }} {{ hud.day }} · {{ t('games.park.year', { year: hud.year, of: goal.year }) }}</span>
      <button type="button" class="border-2 px-1 font-black" :class="menu === 'goal' ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/30 bg-card'" v-tooltip="t('games.park.goalTitle')" :aria-label="t('games.park.goalTitle')" data-goal-button @click="toggleMenu('goal')">
        <GameIcon name="target" /> {{ parts.filter(p => p.done).length }}/{{ parts.length }}
      </button>
      <span class="ml-auto flex gap-0.5">
        <button v-for="(each, i) in SPEEDS" :key="i" type="button" class="min-w-7 border-2 px-1 font-black" :class="speed === i ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/30 bg-card'" :data-speed="i" @click="speed = i"><span v-if="each" class="inline-flex"><GameIcon v-for="n in i" :key="n" name="play" class="-mx-0.5" /></span><GameIcon v-else name="pause" /></button>
      </span>
    </div>

    <div ref="stage" class="relative min-h-0 flex-1 overflow-hidden border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]" style="min-height: 18rem">
      <canvas
        ref="canvas"
        class="absolute inset-0 h-full w-full touch-none select-none"
        :class="tool === 'look' ? 'cursor-grab' : 'cursor-crosshair'"
        data-park-map
        @pointerdown="down"
        @pointermove="move"
        @pointerup="up"
        @pointercancel="up"
        @pointerleave="hover = undefined"
        @wheel="wheel"
        @contextmenu.prevent
      />
      <div v-if="refusal" class="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 border-2 border-foreground bg-card px-2 py-1 text-xs font-bold text-destructive" data-refusal>
        {{ t(`games.park.refused.${refusal}`) }}
      </div>
      <div v-if="park.outcome" class="absolute inset-0 grid place-items-center bg-black/40" data-park-over>
        <p class="m-0 border-2 border-foreground bg-card px-4 py-3 text-center text-lg font-black shadow-[4px_4px_0_var(--hard-shadow)]">
          <GameIcon :name="park.outcome === 'WON' ? 'trophy' : 'frown'" /> {{ park.outcome === 'WON' ? t('games.park.won', { guests: hud.guests, rating: hud.rating }) : t('games.park.lost', { guests: hud.guests, rating: hud.rating }) }}
        </p>
      </div>

      <div v-if="briefing" class="absolute inset-0 z-10 grid place-items-center bg-black/45 p-2" data-briefing>
        <div class="w-96 max-w-full border-2 border-foreground bg-card p-3 text-sm shadow-[4px_4px_0_var(--hard-shadow)]">
          <h2 class="m-0 text-lg font-black">{{ t(`games.park.choice.scenario.${scenario}`) }}</h2>
          <p class="mb-2 mt-1 text-muted-foreground">{{ t(`games.park.stories.${scenario}`) }}</p>
          <b class="text-xs uppercase tracking-wide">{{ t('games.park.goalTitle') }}</b>
          <ul class="mb-2 mt-1 grid gap-0.5 pl-0">
            <li v-for="part in parts" :key="part.key" class="flex list-none gap-1"><GameIcon name="target" /> {{ t(`games.park.goal.${part.key}`, { want: part.key === 'value' ? money(part.want) : part.want, at: part.at, year: goal.year }) }}</li>
            <li class="flex list-none gap-1"><GameIcon name="calendar" /> {{ t('games.park.goal.by', { year: goal.year }) }}</li>
          </ul>
          <button type="button" class="w-full border-2 border-foreground bg-primary px-2 py-1 font-black text-primary-foreground shadow-[2px_2px_0_var(--hard-shadow)]" data-open-gates @click="openGates"><GameIcon name="ticket" /> {{ t('games.park.openGates') }}</button>
        </div>
      </div>

      <!-- A ride, a stall, or a coaster being built -->
      <div v-if="chosen" class="absolute left-1 top-1 w-60 max-w-[85%] border-2 border-foreground bg-card p-2 text-xs shadow-[3px_3px_0_var(--hard-shadow)]" data-chosen>
        <div class="flex items-center gap-1 font-bold">
          <img v-if="pictureOf(chosen)" :src="pictureOf(chosen)" alt="" class="h-8 w-10 object-contain" />
          <span>{{ rideName(chosen) }}</span>
          <button type="button" class="ml-auto px-1" :aria-label="t('games.park.close')" @click="selected = undefined">✕</button>
        </div>
        <template v-if="buildingCoaster">
          <p class="my-1 text-[11px] leading-snug text-muted-foreground">{{ t(COASTERS[chosen.coaster!.type].chain ? 'games.park.trackHint' : 'games.park.trackHintLaunch') }}</p>
          <p class="m-0 font-mono font-bold" data-track-state>{{ trackState }}</p>
          <div class="mt-1 grid gap-1" data-pieces @mouseleave="ghostKind = undefined">
            <div v-for="{ group, kinds } in pieceGroups(chosen.coaster!.type)" :key="group" class="flex items-center gap-1">
              <span class="w-14 shrink-0 text-[10px] font-bold uppercase text-muted-foreground">{{ t(`games.park.pieceGroups.${group}`) }}</span>
              <div class="flex flex-wrap gap-1">
                <button
                  v-for="kind in kinds" :key="kind" type="button" class="grid size-8 place-items-center border-2 disabled:opacity-30"
                  :class="canLay[kind] ? 'border-foreground/60 bg-background hover:bg-primary/20' : 'border-foreground/20'" :disabled="!canLay[kind]"
                  v-tooltip="`${t(`games.park.pieces.${kind}`)} · ${money(pieceCost(chosen.coaster!.type, kind, endOf(chosen.coaster!).pitch))}`"
                  :aria-label="t(`games.park.pieces.${kind}`)" :data-piece="kind"
                  @mouseenter="ghostKind = kind" @focus="ghostKind = kind" @blur="ghostKind = undefined" @click="lay(kind)"
                ><PieceIcon :kind="kind" /></button>
              </div>
            </div>
          </div>
          <div class="mt-1 flex gap-1">
            <button v-if="COASTERS[chosen.coaster!.type].chain" type="button" class="flex flex-1 items-center justify-center gap-1 border-2 px-1 py-0.5 font-bold" :class="chain ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/30'" :aria-pressed="chain" data-chain @click="chain = !chain"><PieceIcon kind="chain" />{{ t('games.park.pieces.chain') }}</button>
            <span v-else class="flex-1" />
            <button type="button" class="border-2 border-foreground/40 px-1.5 py-0.5" v-tooltip="t('games.park.pieces.complete')" :aria-label="t('games.park.pieces.complete')" data-complete @click="complete"><PieceIcon kind="complete" /></button>
            <button type="button" class="border-2 border-foreground/40 px-1.5 py-0.5" v-tooltip="t('games.park.pieces.undo')" :aria-label="t('games.park.pieces.undo')" data-undo @click="unlay"><PieceIcon kind="undo" /></button>
          </div>
          <p class="mb-0 mt-1 text-muted-foreground">{{ t('games.park.pieceCount', { n: chosen.coaster!.pieces.length }) }}</p>
        </template>
        <template v-else>
          <div class="mt-1 flex flex-wrap gap-x-2 font-mono">
            <span :class="chosen.broken ? 'text-destructive' : chosen.open ? '' : 'text-muted-foreground'"><GameIcon :name="chosen.broken ? 'wrench' : chosen.open ? 'check' : 'cross'" /> {{ chosen.broken ? t('games.park.broken') : chosen.open ? t('games.park.open') : t('games.park.closed') }}</span>
            <span><GameIcon name="person" /> {{ chosen.riders }}</span>
            <span v-if="isRide(chosen)"><GameIcon name="hourglass" /> {{ chosen.queue.length }}</span>
            <span><GameIcon name="coin" /> {{ money(chosen.takings) }}</span>
          </div>
          <div v-if="isRide(chosen)" class="mt-1 grid gap-0.5" data-ratings>
            <div v-for="what in ['excitement', 'intensity', 'nausea'] as const" :key="what" class="grid grid-cols-[5.5rem_1fr_2rem] items-center gap-1">
              <span>{{ t(`games.park.${what}`) }}</span>
              <div class="h-2 border border-foreground/50 bg-background"><div class="h-full" :class="what === 'excitement' ? 'bg-amber-400' : what === 'intensity' ? 'bg-rose-500' : 'bg-lime-500'" :style="{ width: ratingPercent(chosen[what]) }" /></div>
              <span class="text-right font-mono">{{ chosen[what].toFixed(1) }}</span>
            </div>
            <p v-if="chosen.theme" class="m-0 font-bold text-amber-600" data-themed>🎭 {{ t('games.park.themedRide', { theme: t(`games.park.themes.${chosen.theme}`), bonus: Math.round((chosen.themeBonus ?? 0) * 100) }) }}</p>
            <p v-if="chosen.coaster?.test" class="m-0 font-mono text-[10px] text-muted-foreground">
              {{ t('games.park.test', { speed: Math.round(chosen.coaster.test.maxSpeed * 3.6), drop: Math.round(chosen.coaster.test.highestDrop), g: chosen.coaster.test.maxVertical.toFixed(1) }) }}
            </p>
            <p v-if="chosen.coaster && chosen.coaster.closed && !chosen.coaster.test?.ok" class="m-0 font-bold text-destructive">{{ t('games.park.stalled') }}</p>
          </div>
          <div v-if="TOWER_SECTIONS[chosen.kind as RideKind]" class="mt-1 flex items-center gap-1" data-sections>
            <span>{{ t('games.park.height') }}</span>
            <button type="button" class="border-2 border-foreground/50 px-1.5 disabled:opacity-30" :disabled="!chosen.sections" v-tooltip="t('games.park.sectionDown')" :aria-label="t('games.park.sectionDown')" data-section="down" @click="section(chosen, -1)">−</button>
            <span class="font-mono font-bold" data-height>{{ towerHeight(chosen) }} m</span>
            <button type="button" class="border-2 border-foreground/50 px-1.5 disabled:opacity-30" :disabled="(chosen.sections ?? 0) >= TOWER_SECTIONS[chosen.kind as RideKind]!.most" v-tooltip="t('games.park.sectionUp', { cost: money(TOWER_SECTIONS[chosen.kind as RideKind]!.cost) })" :aria-label="t('games.park.sectionUp', { cost: money(TOWER_SECTIONS[chosen.kind as RideKind]!.cost) })" data-section="up" @click="section(chosen, 1)">+</button>
          </div>
          <div v-if="chosen.kind !== 'toilets'" class="mt-1 flex items-center gap-1">
            <span>{{ t('games.park.price') }}</span>
            <button type="button" class="border-2 border-foreground/50 px-1.5" data-price="down" @click="setPrice(chosen, -1)">−</button>
            <span class="font-mono font-bold" data-price-value>{{ money(chosen.price) }}</span>
            <button type="button" class="border-2 border-foreground/50 px-1.5" data-price="up" @click="setPrice(chosen, 1)">+</button>
          </div>
          <div class="mt-1 flex gap-1">
            <button v-if="isRide(chosen)" type="button" class="flex-1 border-2 border-foreground/60 px-1 py-0.5 font-bold disabled:opacity-40" :disabled="!!chosen.coaster && !chosen.coaster.test?.ok" data-toggle-open @click="toggleOpen(chosen)">{{ chosen.open ? t('games.park.close') : t('games.park.openIt') }}</button>
            <button v-if="chosen.coaster" type="button" class="border-2 border-foreground/40 px-2 py-0.5" v-tooltip="t('games.park.pieces.undo')" :aria-label="t('games.park.pieces.undo')" @click="unlay">⌫</button>
            <button type="button" class="border-2 border-destructive/70 px-2 py-0.5" v-tooltip="t('games.park.demolish')" :aria-label="t('games.park.demolish')" data-demolish @click="demolish(chosen)"><GameIcon name="burst" /></button>
          </div>
        </template>
      </div>

      <!-- Menus -->
      <div v-if="menu" class="absolute bottom-1 left-1 right-1 max-h-[70%] overflow-y-auto border-2 border-foreground bg-card p-2 text-xs shadow-[3px_3px_0_var(--hard-shadow)] sm:right-auto sm:w-[30rem]" :data-menu="menu">
        <div v-if="menu === 'rides'" class="grid gap-1">
          <b>{{ t('games.park.coastersTitle') }}</b>
          <div class="grid grid-cols-2 gap-1">
            <div v-for="type in COASTER_TYPES" :key="type" class="grid border-2" :class="isTool({ coaster: type }) || layoutsOf(type).some(l => isTool({ coaster: type, layout: l.id })) ? 'border-foreground bg-primary/10' : 'border-foreground/30'">
              <button type="button" class="flex items-center gap-1 px-1 py-1 text-left" :data-build="`coaster:${type}`" @click="pick({ coaster: type })">
                <img :src="picture({ coaster: type })" alt="" class="h-10 w-14 shrink-0 object-contain" />
                <span class="min-w-0 break-words leading-tight"><b>{{ t(`games.park.coasters.${type}`) }}</b><br><span class="font-mono">{{ money(COASTERS[type].station) }}+ · {{ COASTERS[type].maxH }} m</span>
                  <span class="mt-0.5 flex gap-0.5 text-muted-foreground" data-features><PieceIcon v-for="k in featuresOf(type)" :key="k" :kind="k" class="!size-3.5" /></span></span>
              </button>
              <div class="flex flex-wrap gap-0.5 border-t border-foreground/20 p-0.5">
                <button v-for="l in layoutsOf(type)" :key="l.id" type="button" class="border px-1 text-[10px] leading-tight" :class="isTool({ coaster: type, layout: l.id }) ? 'border-foreground bg-primary text-primary-foreground' : 'border-foreground/30'" :data-design="l.id" @click="pick({ coaster: type, layout: l.id })">{{ t(`games.park.layouts.${l.id}`) }} <span class="font-mono">{{ money(DESIGN_COST[l.id]!) }}</span></button>
              </div>
            </div>
          </div>
          <b>{{ t('games.park.flatTitle') }}</b>
          <div class="grid grid-cols-2 gap-1">
            <button v-for="kind in FLAT" :key="kind" type="button" class="flex items-center gap-1 border-2 px-1 py-1 text-left" :class="isTool({ ride: kind }) ? 'border-foreground bg-primary/20' : 'border-foreground/30'" :data-build="kind" @click="pick({ ride: kind })">
              <img :src="picture({ ride: kind })" alt="" class="h-10 w-12 shrink-0 object-contain" />
              <span class="min-w-0 break-words leading-tight"><b>{{ t(`games.park.rides.${kind}`) }}</b><br><span class="font-mono">{{ money(RIDES[kind].cost) }} · {{ RIDES[kind].w }}×{{ RIDES[kind].d }}</span></span>
            </button>
          </div>
        </div>
        <div v-else-if="menu === 'stalls'" class="grid grid-cols-2 gap-1">
          <button v-for="(spec, kind) in STALLS" :key="kind" type="button" class="flex items-center gap-1 border-2 px-1 py-1 text-left" :class="isTool({ stall: kind }) ? 'border-foreground bg-primary/20' : 'border-foreground/30'" :data-build="kind" @click="pick({ stall: kind })">
            <img v-if="picture({ stall: kind })" :src="picture({ stall: kind })" alt="" class="h-9 w-8 shrink-0 object-contain" />
            <span v-else class="text-xl">{{ STALL_ICON[kind] }}</span>
            <span><b>{{ t(`games.park.stalls.${kind}`) }}</b><br><span class="font-mono">{{ money(spec.cost) }}</span></span>
          </button>
        </div>
        <div v-else-if="menu === 'scenery'" class="grid gap-1">
          <p class="m-0 text-muted-foreground">{{ t('games.park.themeHint', { n: 3 }) }}</p>
          <template v-for="group in SCENERY_GROUPS" :key="group.theme">
            <b>{{ t(`games.park.themes.${group.theme}`) }}</b>
            <div class="grid grid-cols-4 gap-1 sm:grid-cols-8">
              <button v-for="kind in group.kinds" :key="kind" type="button" class="grid justify-items-center border-2 px-0.5 py-1" :class="isTool({ scenery: kind }) ? 'border-foreground bg-primary/20' : 'border-foreground/30'" v-tooltip="t(`games.park.scenery.${kind}`)" :aria-label="t(`games.park.scenery.${kind}`)" :data-build="kind" @click="pick({ scenery: kind })">
                <img v-if="picture({ scenery: kind })" :src="picture({ scenery: kind })" alt="" class="h-9 w-9 object-contain" />
                <span v-else class="text-xl">🌳</span>
                <span class="font-mono text-[10px]">{{ money(SCENERY[kind].cost) }}</span>
              </button>
            </div>
          </template>
        </div>
        <div v-else-if="menu === 'goal'" class="grid gap-1" data-goal>
          <b>{{ scenario === 'free' ? t('games.park.goalTitle') : t(`games.park.choice.scenario.${scenario}`) }}</b>
          <div v-for="part in parts" :key="part.key" class="flex items-center gap-1" :data-part="part.key">
            <GameIcon :name="part.done ? 'check' : 'starOutline'" :class="part.done ? '' : 'opacity-40'" />
            <span class="flex-1">{{ t(`games.park.goal.${part.key}`, { want: part.key === 'value' ? money(part.want) : part.want, at: part.at, year: goal.year }) }}</span>
            <span v-if="part.key !== 'noLoan'" class="font-mono">{{ part.key === 'value' ? money(part.have) : part.have }}</span>
          </div>
          <p class="m-0 text-muted-foreground"><GameIcon name="calendar" /> {{ t('games.park.goal.by', { year: goal.year }) }}</p>
        </div>
        <div v-else-if="menu === 'staff'" class="grid gap-1">
          <div v-for="(spec, kind) in STAFF" :key="kind" class="flex items-center gap-1" :data-staff="kind">
            <span class="text-xl">{{ STAFF_ICON[kind] }}</span>
            <span class="flex-1"><b>{{ t(`games.park.staff.${kind}`) }}</b><br><span class="font-mono">{{ t('games.park.wage', { wage: money(spec.wage) }) }}</span></span>
            <button type="button" class="border-2 border-foreground/50 px-2" @click="fireOne(kind)">−</button>
            <span class="w-5 text-center font-mono font-bold">{{ staffCount(kind) }}</span>
            <button type="button" class="border-2 border-foreground/50 px-2" data-hire @click="hireOne(kind)">+</button>
          </div>
        </div>
        <div v-else-if="menu === 'money'" class="grid gap-1" data-money>
          <div class="flex items-center gap-1">
            <span class="flex-1"><GameIcon name="ticket" /> {{ t('games.park.entry') }}</span>
            <button type="button" class="border-2 border-foreground/50 px-2" data-fee="down" @click="setFee(-1)">−</button>
            <span class="w-10 text-center font-mono font-bold" data-fee-value>{{ money(hud.fee) }}</span>
            <button type="button" class="border-2 border-foreground/50 px-2" data-fee="up" @click="setFee(1)">+</button>
          </div>
          <div class="flex items-center gap-1">
            <span class="flex-1"><GameIcon name="bank" /> {{ t('games.park.loan') }} <span class="font-mono">{{ money(hud.loan) }}/{{ money(MAX_LOAN) }}</span></span>
            <button type="button" class="border-2 border-foreground/50 px-1" @click="repay(park, 2000); copyHud()">−2k</button>
            <button type="button" class="border-2 border-foreground/50 px-1" @click="borrow(park, 2000); copyHud()">+2k</button>
          </div>
          <div class="grid grid-cols-2 gap-2 font-mono">
            <div><b class="text-emerald-600">+</b><div v-for="[what, amount] in thisMonth.income" :key="what">{{ t(`games.park.money.${what}`) }} {{ money(amount) }}</div></div>
            <div><b class="text-destructive">−</b><div v-for="[what, amount] in thisMonth.spent" :key="what">{{ t(`games.park.money.${what}`) }} {{ money(amount) }}</div></div>
          </div>
          <div class="flex h-14 items-center gap-0.5 border border-foreground/30 bg-background px-1" v-tooltip="t('games.park.profit')">
            <div v-for="(m, i) in history" :key="i" class="relative h-full flex-1">
              <div class="absolute inset-x-0" :class="m.profit >= 0 ? 'bottom-1/2 bg-emerald-500' : 'top-1/2 bg-rose-500'" :style="{ height: `${Math.min(50, (Math.abs(m.profit) / 3000) * 50)}%` }" />
            </div>
            <div v-if="!history.length" class="w-full text-center text-muted-foreground">{{ t('games.park.profit') }}</div>
          </div>
        </div>
        <div v-else-if="menu === 'guests'" class="grid gap-1" data-mood>
          <div v-for="what in ['happy', 'hunger', 'thirst', 'bladder', 'energy', 'nausea'] as const" :key="what" class="grid grid-cols-[1.5rem_1fr] items-center gap-1">
            <span class="text-base">{{ { happy: '😊', hunger: '🍔', thirst: '🥤', bladder: '🚻', energy: '⚡', nausea: '🤢' }[what] }}</span>
            <div class="h-2.5 border border-foreground/50 bg-background"><div class="h-full" :class="what === 'happy' || what === 'energy' ? 'bg-emerald-500' : 'bg-amber-500'" :style="{ width: `${mood[what] * 100}%` }" /></div>
          </div>
          <div class="flex flex-wrap gap-2 text-base">
            <span v-for="[icon, count] in mood.thoughts" :key="icon">{{ icon }}<sub class="font-mono text-[10px]">{{ count }}</sub></span>
          </div>
        </div>
      </div>
    </div>

    <!-- Tools -->
    <div class="flex flex-wrap items-center gap-1" role="toolbar" :aria-label="t('games.park.tools')">
      <button type="button" class="tool" :class="{ on: tool === 'look' }" v-tooltip="t('games.park.tool.look')" :aria-label="t('games.park.tool.look')" data-tool="look" @click="pick('look')">👆</button>
      <button type="button" class="tool" :class="{ on: tool === 'path' }" v-tooltip="t('games.park.tool.path', { cost: PATH_COST })" :aria-label="t('games.park.tool.path', { cost: PATH_COST })" data-tool="path" @click="pick('path')">🟫</button>
      <button type="button" class="tool" :class="{ on: menu === 'rides' || (typeof tool !== 'string' && ('ride' in tool || 'coaster' in tool)) }" v-tooltip="t('games.park.tool.rides')" :aria-label="t('games.park.tool.rides')" data-tool="rides" @click="toggleMenu('rides')">🎡</button>
      <button type="button" class="tool" :class="{ on: menu === 'stalls' || (typeof tool !== 'string' && 'stall' in tool) }" v-tooltip="t('games.park.tool.stalls')" :aria-label="t('games.park.tool.stalls')" data-tool="stalls" @click="toggleMenu('stalls')">🍔</button>
      <button type="button" class="tool" :class="{ on: menu === 'scenery' || (typeof tool !== 'string' && 'scenery' in tool) }" v-tooltip="t('games.park.tool.scenery')" :aria-label="t('games.park.tool.scenery')" data-tool="scenery" @click="toggleMenu('scenery')">🌷</button>
      <button type="button" class="tool" :class="{ on: tool === 'bulldoze' }" v-tooltip="t('games.park.tool.bulldoze')" :aria-label="t('games.park.tool.bulldoze')" data-tool="bulldoze" @click="pick('bulldoze')"><GameIcon name="burst" /></button>
      <button type="button" class="tool" v-tooltip="t('games.park.tool.turn')" :aria-label="t('games.park.tool.turn')" data-tool="turn" @click="turn = (turn + 1) % 4">
        <span class="inline-block transition-transform" :style="{ transform: `rotate(${turn * 90}deg)` }">➡️</span>
      </button>
      <button v-if="design" type="button" class="tool" :class="{ on: mirrored }" v-tooltip="t('games.park.mirror')" :aria-label="t('games.park.mirror')" :aria-pressed="mirrored" data-tool="mirror" @click="mirrored = !mirrored">
        <svg viewBox="0 0 24 24" class="mx-auto block size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18" stroke-dasharray="2 2" /><path d="M9 6L3 18h6zM15 6l6 12h-6z" /></svg>
      </button>
      <span class="mx-1 h-6 w-px bg-foreground/30" />
      <button type="button" class="tool" :class="{ on: menu === 'staff' }" v-tooltip="t('games.park.tool.staff')" :aria-label="t('games.park.tool.staff')" data-tool="staff" @click="toggleMenu('staff')">👷</button>
      <button type="button" class="tool" :class="{ on: menu === 'money' }" v-tooltip="t('games.park.tool.money')" :aria-label="t('games.park.tool.money')" data-tool="money" @click="toggleMenu('money')"><GameIcon name="coin" /></button>
      <button type="button" class="tool" :class="{ on: menu === 'guests' }" v-tooltip="t('games.park.tool.guests')" :aria-label="t('games.park.tool.guests')" data-tool="guests" @click="toggleMenu('guests')"><GameIcon name="smile" /></button>
      <span v-if="!touch" class="ml-auto hidden text-[10px] text-muted-foreground md:inline">{{ t('games.park.hint') }}</span>
    </div>
  </div>
</template>

<style scoped>
.tool { min-width: 2.4rem; border: 2px solid rgb(127 127 127 / 0.35); background: var(--card); padding: 0.2rem 0.35rem; font-size: 1.15rem; line-height: 1.2; }
.tool.on { border-color: var(--foreground); background: var(--primary); box-shadow: 2px 2px 0 var(--hard-shadow); }
</style>
