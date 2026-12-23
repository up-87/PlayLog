<script setup lang="ts">
import { computed, nextTick, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTouchScreen } from '../controls'
import { usePixelScreen } from '../pixels'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { usePad } from '../retro/pad'
import { sfx } from '../retro/sound'
import TouchPad from '../retro/TouchPad.vue'
import { personSprite, portrait } from './art'
import type { LookId } from './world'
import { alive, canSummon, giveOrder, takeBack, tryFlee, wispHolders, type Order } from './battle'
import { iconUrl } from './icons'
import { bust } from './battleArt'
import { drawBattle, type Aim } from './battleDraw'
import { ARTS, artsAt, ELEMENT_COLOR, GEAR, HERO_DATA, ITEM_DATA, SUMMON_IDS, SUMMONS, WISP_DATA, type ArtId, type ItemId, type SummonId, type Target, type WispId } from './data'
import { drawField } from './draw'
import { buyItem, fieldArts, has, leaveBattle, memberMax, newGame, snapshot, startScene, step, stepBattle, useItemInField, VIEW_H, VIEW_W, wakeAgain, type Line, type Save } from './logic'
import { SHOPS } from './world'

/**
 * Wellsong: a journey of four young keepers after the seals of the four Wells, seen from above, with
 * arts for the field and for battle, wisps to let loose and summon with, and turn-based fights on a
 * turning stage. Kept on this device as it goes.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const keeper = useGameSave<Save>()

const seedNumber = [...props.seed].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7)
const game = shallowRef(newGame(props.level, keeper.restored, seedNumber))
if (!has(game.value, 'woke')) startScene(game.value, 'wake')
const pad = usePad()
const touch = useTouchScreen()
let done = false

/** What the HTML over the screen shows; refreshed from the game each frame. */
const view = reactive({
  phase: 'field' as string,
  talk: undefined as undefined | { text: string; speaker?: string; face?: string; thought: boolean; more: boolean; options?: string[]; pick: number },
  notice: undefined as string | undefined,
  banner: undefined as string | undefined,
  art: '' as string,
  gold: 0,
  shop: undefined as string | undefined,
  menu: false,
  tick: 0,
})

const tw = (key: string, values?: Record<string, unknown>) => t(`games.wells.${key}`, (values ?? {}) as Record<string, string>)
const lineText = (line: Line) => {
  const values: Record<string, unknown> = { ...(line.values ?? {}) }
  if (typeof values.item === 'string') values.item = tw(`items.${values.item}.name`)
  if (typeof values.wisp === 'string') values.wisp = tw(`wisps.${values.wisp}.name`)
  if (typeof values.hero === 'string') values.hero = tw(`names.${values.hero}`)
  return tw(line.key, values)
}
const faces = new Map<string, string>()
const faceOf = (look: string) => {
  let url = faces.get(look)
  if (url === undefined) faces.set(look, (url = bust(look as never) ?? portrait(look as never)))
  return url
}

// ── Menus ──────────────────────────────────────────────────────────────────

type Tab = 'party' | 'items' | 'wisps'
const TABS: Tab[] = ['party', 'items', 'wisps']
const menu = reactive({ tab: 'party' as Tab, row: 0, choosingHero: false, hero: 0, message: '' })
const shopState = reactive({ row: 0, message: '' })

type Command = 'attack' | 'arts' | 'wisps' | 'summon' | 'items' | 'defend' | 'flee'
const COMMANDS: Command[] = ['attack', 'arts', 'wisps', 'summon', 'items', 'defend', 'flee']
const bm = reactive({ level: 'command' as 'command' | 'list' | 'target', command: 0, list: 0, kind: '' as '' | 'arts' | 'wisps' | 'summon' | 'items', order: undefined as Order | undefined, target: 'foe' as Target, aim: 0 })

type Entry = { id: string; label: string; detail: string; enabled: boolean; color?: string; target: Target }

function listFor(kind: string): Entry[] {
  const b = game.value.battle
  if (!b) return []
  const hero = b.heroes[b.asking]
  if (!hero) return []
  if (kind === 'arts') {
    return artsAt(hero.id as never, hero.level).map(id => {
      const art = ARTS[id]
      return { id, label: tw(`arts.${id}.name`), detail: `${art.ap} AP`, enabled: hero.ap >= art.ap, color: ELEMENT_COLOR[art.element], target: art.target }
    })
  }
  if (kind === 'wisps') {
    const party = b.heroes.map(u => ({ id: u.id }) as never)
    const holders = wispHolders(party, b.wisps)
    return b.wisps.filter(w => holders.get(w.id) === hero.id).map(w => ({ id: w.id, label: tw(`wisps.${w.id}.name`), detail: tw(`wispState.${w.state}`), enabled: w.state === 'set', color: ELEMENT_COLOR[WISP_DATA[w.id].element], target: WISP_DATA[w.id].target }))
  }
  if (kind === 'summon') {
    return SUMMON_IDS.filter(id => Object.keys(SUMMONS[id].need).every(el => game.value.save.wisps.some(w => WISP_DATA[w].element === el))).map(id => ({
      id, label: tw(`summons.${id}.name`), detail: Object.entries(SUMMONS[id].need).map(([el, n]) => `${n}${tw(`elements.${el}`).slice(0, 1)}`).join(' '), enabled: canSummon(b, id), color: SUMMONS[id].element ? ELEMENT_COLOR[SUMMONS[id].element!] : '#ffffff', target: 'foes' as Target,
    }))
  }
  if (kind === 'items') {
    return (Object.entries(b.items) as [ItemId, number][]).filter(([, n]) => n > 0).map(([id, n]) => ({ id, label: tw(`items.${id}.name`), detail: `×${n}`, enabled: true, target: ITEM_DATA[id].target === 'none' ? 'allies' : ITEM_DATA[id].target as Target }))
  }
  return []
}

const battleList = computed(() => {
  void view.tick
  return bm.level === 'command' ? [] : listFor(bm.kind)
})

function aimFor(): Aim {
  const b = game.value.battle
  if (!b || b.phase !== 'orders' || bm.level !== 'target') return undefined
  if (bm.target === 'foes') return { side: 'foe', index: 0, all: true }
  if (bm.target === 'allies') return { side: 'hero', index: 0, all: true }
  if (bm.target === 'foe') return { side: 'foe', index: bm.aim }
  return { side: 'hero', index: bm.aim }
}

function candidates(target: Target): number[] {
  const b = game.value.battle!
  if (target === 'foe') return b.foes.filter(alive).map(u => u.index)
  if (target === 'ally') return b.heroes.filter(alive).map(u => u.index)
  if (target === 'fallen') return b.heroes.filter(u => !alive(u)).map(u => u.index)
  return [0]
}

function beginTarget(order: Order, target: Target) {
  bm.order = order
  bm.target = target
  const list = candidates(target)
  if (!list.length) {
    sfx('wrong')
    return
  }
  bm.aim = target === 'ally' ? (game.value.battle!.asking) : list[0]!
  if (!list.includes(bm.aim)) bm.aim = list[0]!
  bm.level = 'target'
}

function confirmTarget() {
  if (!bm.order) return
  const order = { ...bm.order } as Order
  if ('target' in order) (order as { target: number }).target = bm.aim
  give(order)
}

function give(order: Order) {
  const b = game.value.battle!
  giveOrder(b, order)
  sfx('click')
  bm.level = 'command'
  bm.list = 0
  bm.order = undefined
}

function chooseCommand(index: number) {
  const b = game.value.battle
  if (!b || b.phase !== 'orders') return
  bm.command = index
  const command = COMMANDS[index]!
  if (command === 'attack') return beginTarget({ kind: 'attack', target: 0 }, 'foe')
  if (command === 'defend') return give({ kind: 'defend' })
  if (command === 'flee') {
    if (b.boss || b.noFlee) {
      sfx('wrong')
      return
    }
    tryFlee(b)
    bm.level = 'command'
    return
  }
  bm.kind = command
  bm.list = 0
  if (!listFor(command).length) {
    sfx('wrong')
    return
  }
  bm.level = 'list'
}

function chooseEntry(index: number) {
  const entry = battleList.value[index]
  if (!entry) return
  bm.list = index
  if (!entry.enabled) {
    sfx('wrong')
    return
  }
  const b = game.value.battle!
  if (bm.kind === 'arts') return beginTarget({ kind: 'art', art: entry.id as ArtId, target: 0 }, entry.target)
  if (bm.kind === 'wisps') return beginTarget({ kind: 'wisp', wisp: entry.id as WispId, target: 0 }, entry.target)
  if (bm.kind === 'summon') return beginTarget({ kind: 'summon', summon: entry.id as SummonId, target: 0 }, 'foes')
  if (bm.kind === 'items') {
    const item = entry.id as ItemId
    if (ITEM_DATA[item].flee) {
      if (b.boss || b.noFlee) return sfx('wrong')
      b.items[item]! -= 1
      b.end = 'fled'
      b.phase = 'end'
      return
    }
    return beginTarget({ kind: 'item', item, target: 0 }, entry.target)
  }
}

function battleBack() {
  if (bm.level === 'target') bm.level = bm.order?.kind === 'attack' ? 'command' : 'list'
  else if (bm.level === 'list') bm.level = 'command'
  else takeBack(game.value.battle!)
}

function battleInput() {
  const b = game.value.battle!
  if (b.phase === 'end') {
    if (pad.pressed('a') || pad.pressed('b')) finishBattle()
    return
  }
  if (b.phase !== 'orders') return
  const up = pad.pressed('up')
  const down = pad.pressed('down')
  const left = pad.pressed('left')
  const right = pad.pressed('right')
  if (bm.level === 'command') {
    if (up || left) bm.command = (bm.command + COMMANDS.length - 1) % COMMANDS.length, sfx('tick')
    if (down || right) bm.command = (bm.command + 1) % COMMANDS.length, sfx('tick')
    if (pad.pressed('a')) chooseCommand(bm.command)
    else if (pad.pressed('b')) battleBack()
  } else if (bm.level === 'list') {
    const n = battleList.value.length
    if (n && (up || left)) bm.list = (bm.list + n - 1) % n, sfx('tick')
    if (n && (down || right)) bm.list = (bm.list + 1) % n, sfx('tick')
    if (pad.pressed('a')) chooseEntry(bm.list)
    else if (pad.pressed('b')) battleBack()
  } else {
    const list = candidates(bm.target)
    if (list.length > 1 && (left || right || up || down)) {
      const at = Math.max(0, list.indexOf(bm.aim))
      bm.aim = list[(at + (left || up ? list.length - 1 : 1)) % list.length]!
      sfx('tick')
    }
    if (pad.pressed('a')) confirmTarget()
    else if (pad.pressed('b')) battleBack()
  }
}

function finishBattle() {
  const g = game.value
  if (g.battle?.end === 'lost') {
    leaveBattle(g)
    return
  }
  leaveBattle(g)
  bm.level = 'command'
  bm.command = 0
}

// ── Field menu and shop ────────────────────────────────────────────────────

const ownedItems = computed(() => {
  void view.tick
  return (Object.entries(game.value.save.items) as [ItemId, number][]).filter(([, n]) => n > 0)
})

function menuInput() {
  const g = game.value
  if (pad.pressed('start')) return closeMenu()
  if (menu.choosingHero) {
    const n = g.save.party.length
    if (pad.pressed('up') || pad.pressed('left')) menu.hero = (menu.hero + n - 1) % n
    if (pad.pressed('down') || pad.pressed('right')) menu.hero = (menu.hero + 1) % n
    if (pad.pressed('a')) useOn(menu.hero)
    if (pad.pressed('b')) menu.choosingHero = false
    return
  }
  if (pad.pressed('left') || pad.pressed('c')) menu.tab = TABS[(TABS.indexOf(menu.tab) + 2) % 3]!, menu.row = 0, sfx('tick')
  if (pad.pressed('right')) menu.tab = TABS[(TABS.indexOf(menu.tab) + 1) % 3]!, menu.row = 0, sfx('tick')
  const rows = menu.tab === 'items' ? ownedItems.value.length : menu.tab === 'party' ? g.save.party.length : g.save.wisps.length
  if (rows && pad.pressed('up')) menu.row = (menu.row + rows - 1) % rows
  if (rows && pad.pressed('down')) menu.row = (menu.row + 1) % rows
  if (pad.pressed('a') && menu.tab === 'items') pickItem(menu.row)
  if (pad.pressed('b')) closeMenu()
}

function pickItem(row: number) {
  const entry = ownedItems.value[row]
  if (!entry) return
  menu.row = row
  if (ITEM_DATA[entry[0]].flee) {
    menu.message = tw('menu.notHere')
    return
  }
  menu.choosingHero = true
  menu.hero = 0
}

function useOn(hero: number) {
  const entry = ownedItems.value[menu.row]
  if (!entry) return
  menu.hero = hero
  if (useItemInField(game.value, entry[0], hero)) menu.message = tw('menu.used', { item: tw(`items.${entry[0]}.name`), hero: tw(`names.${game.value.save.party[hero]!.id}`) })
  else menu.message = tw('menu.noEffect')
  menu.choosingHero = false
  const left = ownedItems.value.length
  if (menu.row >= left) menu.row = Math.max(0, left - 1)
}

function closeMenu() {
  game.value.menu = false
  menu.choosingHero = false
  menu.message = ''
}

type Ware = { kind: 'item'; id: ItemId; price: number } | { kind: 'gear'; slot: 'weapon' | 'armor'; tier: number; price: number }
const wares = computed<Ware[]>(() => {
  void view.tick
  const shop = game.value.shop ? SHOPS[game.value.shop] : undefined
  if (!shop) return []
  const list: Ware[] = shop.items.map(id => ({ kind: 'item', id, price: ITEM_DATA[id].price }))
  for (const slot of ['weapon', 'armor'] as const) {
    const top = shop[slot]
    if (!top) continue
    const have = Math.min(...game.value.save.party.map(m => m[slot]))
    for (let tier = have + 1; tier <= top; tier++) list.push({ kind: 'gear', slot, tier, price: GEAR[slot][tier]!.price * game.value.save.party.length })
  }
  return list
})

function buy(index: number) {
  const g = game.value
  const ware = wares.value[index]
  if (!ware) return
  shopState.row = index
  if (g.save.gold < ware.price) {
    shopState.message = tw('shop.poor')
    sfx('wrong')
    return
  }
  if (ware.kind === 'item') buyItem(g, ware.id)
  else {
    g.save.gold -= ware.price
    for (const member of g.save.party) member[ware.slot] = Math.max(member[ware.slot], ware.tier)
    g.dirty = true
    sfx('coin')
  }
  shopState.message = tw('shop.thanks')
}

function shopInput() {
  const n = wares.value.length
  if (n && pad.pressed('up')) shopState.row = (shopState.row + n - 1) % n
  if (n && pad.pressed('down')) shopState.row = (shopState.row + 1) % n
  if (pad.pressed('a')) buy(shopState.row)
  if (pad.pressed('b') || pad.pressed('start')) leaveShop()
}
function leaveShop() {
  game.value.shop = undefined
  shopState.message = ''
  shopState.row = 0
}

// ── The loop ───────────────────────────────────────────────────────────────

function tick() {
  const g = game.value
  if (g.phase === 'battle' && g.battle) {
    battleInput()
    stepBattle(g, 1 / 60)
  } else if (g.phase === 'over') {
    if (pad.pressed('a')) wakeAgain(g)
  } else if (g.shop) shopInput()
  else if (g.menu) menuInput()
  else if (pad.pressed('start') && g.phase === 'field' && !g.talk && !g.notice && !g.scene && !g.fade) {
    g.menu = true
    menu.tab = 'party'
    menu.row = 0
    menu.message = ''
    sfx('click')
  } else {
    const axis = pad.axis()
    step(g, { dx: axis.x, dy: axis.y, a: pad.pressed('a'), b: pad.pressed('b'), c: pad.pressed('c'), up: pad.pressed('up'), down: pad.pressed('down'), left: pad.pressed('left'), right: pad.pressed('right') })
  }
  if (g.phase === 'battle' && g.battle) {
    // Fades and flashes still run beneath a battle.
    g.flash = Math.max(0, g.flash - 1 / 30)
  }
  pad.endStep()
  for (const sound of g.sounds) sfx(sound)
  g.sounds.length = 0
  if (g.dirty && g.phase === 'field' && !g.scene && !g.talk && !g.fade) {
    g.dirty = false
    keeper.save(snapshot(g))
  }
  if (g.phase === 'won' && g.ending > 4 && !done && (pad.pressed('a') || g.ending > 30)) finishGame()
}

function finishGame() {
  if (done) return
  done = true
  const g = game.value
  const seconds = Math.floor(g.save.time)
  const time = `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
  emit('finished', { outcome: 'WON', text: tw('result', { time, level: g.save.party[0]!.level }) })
}

const canvas = ref<HTMLCanvasElement | null>(null)
const screen = usePixelScreen(canvas, VIEW_W, VIEW_H, () => (touch.value ? 250 : 40), context => {
  const g = game.value
  const time = performance.now() / 1000
  if (g.phase === 'battle' && g.battle) drawBattle(context, g.battle, aimFor(), 0)
  else if (g.phase === 'won') drawEnding(context, g.ending)
  else drawField(context, g, time)
})

/** The end: dawn over Aranth, the four Wells singing up from the Crown, and the keepers watching it. */
function drawEnding(c: CanvasRenderingContext2D, k: number) {
  const W = VIEW_W
  const H = VIEW_H
  const dawn = Math.min(1, k / 8)
  // Sky, from the last of the night to sunrise.
  const sky = c.createLinearGradient(0, 0, 0, 130)
  sky.addColorStop(0, dawn < 0.5 ? '#1a1238' : '#3a3478')
  sky.addColorStop(0.6, dawn < 0.5 ? '#4a2a5a' : '#c86a7a')
  sky.addColorStop(1, '#ffb86a')
  c.fillStyle = sky
  c.fillRect(0, 0, W, H)
  c.globalAlpha = 1 - dawn * 0.8
  for (let i = 0; i < 60; i++) {
    const x = Math.floor((Math.sin(i * 91.3) * 0.5 + 0.5) * W)
    const y = Math.floor((Math.cos(i * 37.1) * 0.5 + 0.5) * 90)
    c.fillStyle = i % 7 === 0 ? '#ffe8b0' : '#c8d0ff'
    c.fillRect(x, y, 1, 1)
  }
  c.globalAlpha = 1
  // The sun coming up behind the far hills.
  const sunY = 128 - dawn * 26
  const sun = c.createRadialGradient(W / 2, sunY, 4, W / 2, sunY, 70)
  sun.addColorStop(0, '#fff4c0')
  sun.addColorStop(0.25, '#ffd07a88')
  sun.addColorStop(1, '#ff9a5a00')
  c.fillStyle = sun
  c.fillRect(0, 0, W, H)
  c.fillStyle = '#fff0b0'
  c.beginPath()
  c.arc(W / 2, sunY, 14, 0, Math.PI * 2)
  c.fill()
  // Hills, far to near.
  const hills: [string, number, number, number][] = [['#6a4a7a', 118, 10, 0.03], ['#4a3a5a', 132, 8, 0.05], ['#2a2a3a', 146, 6, 0.08]]
  for (const [color, base, amp, freq] of hills) {
    c.fillStyle = color
    for (let x = 0; x < W; x++) {
      const y = Math.round(base + Math.sin(x * freq + base) * amp + Math.sin(x * freq * 2.7) * amp * 0.4)
      c.fillRect(x, y, 1, H - y)
    }
  }
  // The Wells' song: four lights rising from the Crown.
  const colors = ['#e0a040', '#ff5a3c', '#b48cff', '#4cc8ff']
  const cx = W / 2
  const wellY = 152
  c.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 4; i++) {
    const rise = Math.min(1, Math.max(0, (k - 1 - i * 0.6) / 2))
    if (!rise) continue
    const sway = Math.sin(k * 1.3 + i * 1.7) * 6
    const top = wellY - rise * 150
    const beam = c.createLinearGradient(0, wellY, 0, top)
    beam.addColorStop(0, `${colors[i]}cc`)
    beam.addColorStop(1, `${colors[i]}00`)
    c.fillStyle = beam
    const bx = cx - 9 + i * 6 + sway * (top < wellY - 60 ? 1 : 0.3)
    c.fillRect(Math.round(bx), Math.round(top), 3, Math.round(wellY - top))
    for (let j = 0; j < 6; j++) {
      const up = ((k * 30 + j * 25 + i * 11) % 140)
      c.fillStyle = colors[i]!
      c.globalAlpha = rise * (1 - up / 140)
      c.fillRect(Math.round(bx + 1 + Math.sin(k * 3 + j + i) * 8), Math.round(wellY - up), 2, 2)
    }
    c.globalAlpha = 1
  }
  c.globalCompositeOperation = 'source-over'
  // The Well itself: a ring of stone.
  c.fillStyle = '#1a1420'
  c.fillRect(cx - 17, wellY - 5, 34, 13)
  c.fillStyle = '#8a7ab0'
  c.fillRect(cx - 16, wellY - 4, 32, 11)
  c.fillStyle = '#b8a8e0'
  c.fillRect(cx - 16, wellY - 4, 32, 2)
  c.fillStyle = '#ffffff'
  c.globalAlpha = 0.6 + Math.sin(k * 4) * 0.2
  c.fillRect(cx - 12, wellY - 2, 24, 3)
  c.globalAlpha = 1
  // The keepers, seen from behind, and Saffra a little apart.
  c.fillStyle = '#1a1a28'
  c.fillRect(0, 170, W, H - 170)
  const keepers: LookId[] = ['brann', 'rowan', 'mira', 'kestrel']
  keepers.forEach((look, i) => {
    const sprite = personSprite(look, 'up', 0)
    const x = cx - 52 + i * 26 + (i >= 2 ? 26 : 0)
    c.drawImage(sprite, Math.round(x - sprite.width / 2), 170 - sprite.height + 6)
  })
  const saffra = personSprite('saffra', 'up', 0)
  c.drawImage(saffra, Math.round(cx + 104 - saffra.width / 2), 168 - saffra.height + 6)
}

const frameWidth = ref('0px')

function draw() {
  screen.draw()
  const width = canvas.value?.style.width
  if (width && width !== frameWidth.value) frameWidth.value = width
  const g = game.value
  view.tick++
  view.phase = g.phase
  view.menu = g.menu
  view.shop = g.shop
  view.gold = g.save.gold
  const arts = fieldArts(g)
  view.art = arts.length ? (arts.includes(g.save.art) ? g.save.art : arts[0]!) : ''
  if (g.talk) {
    const talk = g.talk
    const line = talk.lines[talk.index]!
    const last = talk.index >= talk.lines.length - 1
    view.talk = {
      text: lineText(line), speaker: talk.speaker ? tw(`names.${talk.speaker}`) : undefined, face: talk.speaker ? faceOf(talk.speaker) : undefined,
      thought: !!talk.thought, more: !last, options: last ? talk.choice?.options.map(lineText) : undefined, pick: talk.choice?.pick ?? 0,
    }
  } else view.talk = undefined
  view.notice = g.notice ? lineText(g.notice) : undefined
  view.banner = g.banner ? tw(g.banner.key, g.banner.values) : undefined
}

useFixedLoop(tick, draw, paused)
watch(touch, () => nextTick(screen.fit))

// ── What the panels show ───────────────────────────────────────────────────

const goal = computed(() => {
  void view.tick
  const g = game.value
  const steps: [string, string][] = [['brann', 'brann'], ['sealSeen', 'sanctum'], ['sanctumDone', 'escape'], ['kestrel', 'wood'], ...(has(g, 'mira') ? [] : [['skyreachDone', 'skyreach'] as [string, string]]), ['mira', 'saltmere'], ['grottoDone', 'grotto'], ['cindralDone', 'cindral'], ['dunmereMet', 'dunmere'], ['wardDown', 'spire'], ['crownDone', 'crown']]
  const next = steps.find(([flag]) => !has(g, flag))
  if (next?.[1] === 'saltmere' && (g.map.id === 'saltmere' || g.map.id === 'temple')) return tw('goal.miraTemple')
  if (next?.[1] === 'skyreach' && has(g, 'orielMet')) return tw('goal.galeTower')
  return tw(`goal.${next ? next[1] : 'done'}`)
})

const party = computed(() => {
  void view.tick
  const g = game.value
  const holders = wispHolders(g.save.party, g.save.wisps.map(id => ({ id })))
  return g.save.party.map(m => {
    const max = memberMax(g, m)
    const stats = { atk: max.atk + (GEAR.weapon[m.weapon]?.bonus ?? 0), def: max.def + (GEAR.armor[m.armor]?.bonus ?? 0), agi: max.agi }
    for (const w of g.save.wisps) if (holders.get(w) === m.id) {
      const bonus = WISP_DATA[w].bonus
      stats.atk += bonus.atk ?? 0
      stats.def += bonus.def ?? 0
      stats.agi += bonus.agi ?? 0
    }
    return { m, max, stats, element: HERO_DATA[m.id].element, arts: artsAt(m.id, m.level), wisps: g.save.wisps.filter(w => holders.get(w) === m.id) }
  })
})

const battleHeroes = computed(() => {
  void view.tick
  return game.value.battle?.heroes ?? []
})
const battle = computed(() => {
  void view.tick
  return game.value.battle
})
const deedName = computed(() => {
  const deed = battle.value?.deed
  if (!deed?.name) return undefined
  const { kind, id } = deed.name
  if (kind === 'note') return tw(`battle.${id}`)
  if (kind === 'move') return tw(`moves.${id}`)
  const who = deed.actor.side === 'hero' ? tw(`names.${battle.value!.heroes[deed.actor.index]!.id}`) : tw(`foes.${battle.value!.foes[deed.actor.index]!.id}`)
  return `${who}: ${tw(`${kind === 'art' ? 'arts' : kind === 'wisp' ? 'wisps' : kind === 'summon' ? 'summons' : 'items'}.${id}.name`)}`
})
const askingName = computed(() => {
  const b = battle.value
  return b && b.phase === 'orders' ? tw(`names.${b.heroes[b.asking]!.id}`) : ''
})
const aimName = computed(() => {
  const b = battle.value
  if (!b || bm.level !== 'target') return ''
  if (bm.target === 'foes') return tw('battle.allFoes')
  if (bm.target === 'allies') return tw('battle.allAllies')
  return bm.target === 'foe' ? tw(`foes.${b.foes[bm.aim]?.id}`) : tw(`names.${b.heroes[bm.aim]?.id}`)
})
const listHelp = computed(() => {
  const entry = battleList.value[bm.list]
  if (!entry || bm.level !== 'list') return ''
  const key = bm.kind === 'arts' ? 'arts' : bm.kind === 'wisps' ? 'wisps' : bm.kind === 'summon' ? 'summons' : 'items'
  return tw(`${key}.${entry.id}.text`)
})

const pct = (a: number, b: number) => `${Math.max(0, Math.min(100, (a / Math.max(1, b)) * 100))}%`

const touchButtons = computed(() => [
  { button: 'c' as const, label: '⟳', title: tw('touch.next') },
  { button: 'start' as const, label: '☰', title: tw('touch.menu') },
  { button: 'b' as const, label: 'B', title: tw('touch.art') },
  { button: 'a' as const, label: 'A', title: tw('touch.talk') },
])
</script>

<template>
  <div class="grid justify-items-center gap-1" data-wells>
    <div class="relative w-full">
      <canvas ref="canvas" class="mx-auto block border-2 border-foreground bg-black [image-rendering:pixelated] shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.wells.name')" data-wells-screen />
      <div class="pointer-events-none absolute inset-y-0 left-1/2 -translate-x-1/2 font-mono text-[0.72rem] leading-snug text-white sm:text-sm" :style="{ width: frameWidth }">
        <!-- The place's name. -->
        <p v-if="view.banner && view.phase === 'field'" class="absolute inset-x-0 top-[10%] m-0 text-center text-base font-black tracking-[0.25em] text-[#f4dca0] uppercase [text-shadow:0_0_8px_#e0a040,2px_2px_0_#000]" data-wells-banner>{{ view.banner }}</p>

        <!-- Field: the chosen art and the coins. -->
        <template v-if="view.phase === 'field' && !view.talk && !view.menu && !view.shop && !view.notice">
          <span v-if="view.art" class="win absolute bottom-[3%] left-[2%] px-2 py-0.5 text-[0.65rem] sm:text-xs" data-wells-art>B ▸ {{ tw(`fieldArts.${view.art}`) }}</span>
          <span class="win absolute top-[3%] right-[2%] px-2 py-0.5 text-[0.65rem] text-[#f0c868] sm:text-xs" data-wells-gold>{{ view.gold }} ¤</span>
        </template>

        <!-- Talk. -->
        <div v-if="view.talk" class="win pointer-events-auto absolute inset-x-[3%] bottom-[4%] flex gap-2 px-2 py-1.5" :class="view.talk.thought ? 'thought' : ''" data-wells-talk>
          <img v-if="view.talk.face" :src="view.talk.face" alt="" class="size-12 shrink-0 border-2 border-[#9a7440] bg-[#3a2a1e] [image-rendering:pixelated] sm:size-16" />
          <div class="min-w-0 flex-1">
            <p v-if="view.talk.speaker" class="m-0 text-[0.65rem] font-black tracking-wide text-[#f0c868] uppercase sm:text-xs">{{ view.talk.speaker }}<span v-if="view.talk.thought"> · {{ tw('thinking') }}</span></p>
            <p class="m-0 whitespace-pre-line" :class="view.talk.thought ? 'italic text-[#e8d8ff]' : ''">{{ view.talk.text }}</p>
            <ul v-if="view.talk.options" class="m-0 mt-1 grid list-none gap-0.5 p-0">
              <li v-for="(option, index) in view.talk.options" :key="index" :class="index === view.talk.pick ? 'text-[#f0c868]' : 'text-white/60'">{{ index === view.talk.pick ? '▶' : ' ' }} {{ option }}</li>
            </ul>
          </div>
          <span v-if="view.talk.more" class="absolute right-2 bottom-1 animate-bounce text-[#f0c868]">▼</span>
        </div>

        <!-- Something found or learnt. -->
        <div v-if="view.notice" class="win absolute top-[38%] left-1/2 -translate-x-1/2 px-4 py-2 text-center font-bold text-[#f4dca0]" data-wells-notice>✦ {{ view.notice }} ✦</div>

        <!-- The menu. -->
        <div v-if="view.menu" class="win pointer-events-auto absolute inset-[3%] flex flex-col gap-1 overflow-hidden p-2" data-wells-menu>
          <div class="flex items-center gap-1">
            <button v-for="tab in TABS" :key="tab" type="button" class="tab" :class="menu.tab === tab ? 'on' : ''" @click="menu.tab = tab; menu.row = 0">{{ tw(`menu.${tab}`) }}</button>
            <span class="ml-auto text-[#f0c868]">{{ view.gold }} ¤</span>
            <button type="button" class="tab" @click="closeMenu">✕</button>
          </div>
          <p class="m-0 text-[0.65rem] text-[#c8b088] sm:text-xs">▸ {{ goal }}</p>
          <div class="min-h-0 flex-1 overflow-y-auto">
            <div v-if="menu.tab === 'party'" class="grid gap-1 sm:grid-cols-2">
              <div v-for="(p, i) in party" :key="p.m.id" class="row" :class="[menu.row === i ? 'on' : '', menu.choosingHero ? 'cursor-pointer' : '']" @click="menu.choosingHero ? useOn(i) : (menu.row = i)">
                <div class="flex items-center gap-2">
                  <img :src="faceOf(p.m.id)" alt="" class="size-8 border border-[#9a7440] [image-rendering:pixelated]" />
                  <div class="flex-1">
                    <p class="m-0 font-black"><span :style="{ color: ELEMENT_COLOR[p.element] }">●</span> {{ tw(`names.${p.m.id}`) }} <span class="text-white/70">Lv {{ p.m.level }}</span></p>
                    <div class="bar"><i class="hp" :style="{ width: pct(p.m.hp, p.max.hp) }" /></div>
                    <div class="bar"><i class="ap" :style="{ width: pct(p.m.ap, p.max.ap) }" /></div>
                  </div>
                  <div class="text-right text-[0.65rem]">{{ p.m.hp }}/{{ p.max.hp }}<br />{{ p.m.ap }}/{{ p.max.ap }}</div>
                </div>
                <p v-if="menu.row === i && !menu.choosingHero" class="m-0 mt-1 text-[0.65rem] text-white/80">
                  {{ tw('stats.atk') }} {{ p.stats.atk }} · {{ tw('stats.def') }} {{ p.stats.def }} · {{ tw('stats.agi') }} {{ p.stats.agi }}<br />
                  ✦ {{ p.arts.map(a => tw(`arts.${a}.name`)).join(', ') }}<br />
                  <template v-if="p.wisps.length">❖ {{ p.wisps.map(w => tw(`wisps.${w}.name`)).join(', ') }}</template>
                </p>
              </div>
            </div>
            <div v-else-if="menu.tab === 'items'" class="grid gap-0.5">
              <p v-if="!ownedItems.length" class="m-0 text-white/60">{{ tw('menu.noItems') }}</p>
              <button v-for="([id, n], i) in ownedItems" :key="id" type="button" class="row text-left" :class="menu.row === i ? 'on' : ''" @click="pickItem(i)">
                {{ tw(`items.${id}.name`) }} <span class="float-right">×{{ n }}</span>
                <span v-if="menu.row === i" class="block text-[0.65rem] text-white/70">{{ tw(`items.${id}.text`) }}</span>
              </button>
              <p v-if="menu.choosingHero" class="m-0 text-[#f0c868]">{{ tw('menu.onWhom') }} {{ tw(`names.${game.save.party[menu.hero]!.id}`) }} ◀ ▶</p>
            </div>
            <div v-else class="grid gap-0.5">
              <p v-if="!game.save.wisps.length" class="m-0 text-white/60">{{ tw('menu.noWisps') }}</p>
              <div v-for="(w, i) in game.save.wisps" :key="w" class="row" :class="menu.row === i ? 'on' : ''" @click="menu.row = i">
                <span :style="{ color: ELEMENT_COLOR[WISP_DATA[w].element] }">❖</span> {{ tw(`wisps.${w}.name`) }}
                <span v-if="menu.row === i" class="block text-[0.65rem] text-white/70">{{ tw(`wisps.${w}.text`) }}</span>
              </div>
              <p class="m-0 mt-1 text-[0.65rem] text-white/60">{{ tw('menu.wispHelp') }}</p>
            </div>
          </div>
          <p v-if="menu.message" class="m-0 text-[#f0c868]">{{ menu.message }}</p>
        </div>

        <!-- A shop. -->
        <div v-if="view.shop" class="win pointer-events-auto absolute inset-x-[8%] inset-y-[6%] flex flex-col gap-1 p-2" data-wells-shop>
          <div class="flex items-center">
            <p class="m-0 font-black text-[#f0c868]">{{ tw(`shop.${view.shop}`) }}</p>
            <span class="ml-auto text-[#f0c868]">{{ view.gold }} ¤</span>
            <button type="button" class="tab ml-1" @click="leaveShop">✕</button>
          </div>
          <div class="min-h-0 flex-1 overflow-y-auto">
            <button v-for="(ware, i) in wares" :key="i" type="button" class="row w-full text-left" :class="shopState.row === i ? 'on' : ''" @click="buy(i)">
              <template v-if="ware.kind === 'item'">{{ tw(`items.${ware.id}.name`) }} <span class="text-white/60">×{{ game.save.items[ware.id] ?? 0 }}</span></template>
              <template v-else>{{ tw(`gear.${ware.slot}.${ware.tier}`) }} <span class="text-white/60">({{ tw('shop.forAll') }})</span></template>
              <span class="float-right text-[#f0c868]">{{ ware.price }} ¤</span>
              <span v-if="shopState.row === i" class="block text-[0.65rem] text-white/70">{{ ware.kind === 'item' ? tw(`items.${ware.id}.text`) : tw(`shop.${ware.slot}`, { bonus: GEAR[ware.slot][ware.tier]!.bonus }) }}</span>
            </button>
            <p v-if="!wares.length" class="m-0 text-white/60">{{ tw('shop.nothing') }}</p>
          </div>
          <p class="m-0 text-[#f0c868]">{{ shopState.message || tw('shop.welcome') }}</p>
        </div>

        <!-- Battle. -->
        <template v-if="view.phase === 'battle' && battle">
          <div class="absolute top-[2%] right-[1%] left-[1%] flex justify-end gap-1" data-wells-status>
            <div v-for="(u, i) in battleHeroes" :key="u.id" class="win w-[23%] max-w-36 px-1 py-0.5 text-[0.6rem] sm:text-[0.7rem]" :class="[battle.phase === 'orders' && battle.asking === i ? 'ring-2 ring-[#f0c868]' : '', u.hp <= 0 ? 'opacity-60' : '']">
              <p class="m-0 truncate font-black">{{ tw(`names.${u.id}`) }}<span v-if="u.status.poison" class="text-[#9ae84a]"> ☠</span></p>
              <div class="bar"><i class="hp" :style="{ width: pct(u.shownHp, u.maxHp) }" /></div>
              <div class="bar"><i class="ap" :style="{ width: pct(u.ap, u.maxAp) }" /></div>
              <p class="m-0 flex justify-between"><span>{{ Math.round(u.shownHp) }}</span><span class="text-[#8ad0e0]">{{ u.ap }}</span></p>
            </div>
          </div>
          <p v-if="deedName" class="win absolute top-[22%] left-1/2 m-0 -translate-x-1/2 px-3 py-0.5 text-center font-bold whitespace-nowrap text-[#f4dca0]" data-wells-deed>{{ deedName }}</p>
          <div v-if="battle.phase === 'orders'" class="pointer-events-auto absolute bottom-[3%] left-[2%] flex items-end gap-1" data-wells-commands>
            <div class="grid gap-0.5">
              <p class="win m-0 justify-self-start px-2 py-0.5 text-[0.65rem] sm:text-xs"><span class="font-black text-[#f0c868] uppercase">{{ askingName }}</span> · {{ tw(`commands.${COMMANDS[bm.command]}`) }}</p>
              <div class="win flex gap-0.5 p-1">
                <button v-for="(command, i) in COMMANDS" :key="command" type="button" class="icon" :class="[bm.command === i ? 'on' : '', (command === 'flee' && (battle.boss || battle.noFlee)) ? 'opacity-40' : '']" v-tooltip="tw(`commands.${command}`)" :aria-label="tw(`commands.${command}`)" @click="chooseCommand(i)"><img :src="iconUrl(command)" alt="" /></button>
              </div>
            </div>
            <div v-if="bm.level !== 'command' && bm.order?.kind !== 'attack' && bm.order?.kind !== 'defend'" class="win grid max-h-40 w-36 gap-0 overflow-y-auto p-1 sm:w-44">
              <button v-for="(entry, i) in battleList" :key="entry.id" type="button" class="cmd flex justify-between" :class="[bm.list === i ? 'on' : '', entry.enabled ? '' : 'opacity-40']" @click="chooseEntry(i)">
                <span><span :style="{ color: entry.color }">●</span> {{ entry.label }}</span><span class="text-white/70">{{ entry.detail }}</span>
              </button>
            </div>
            <div v-if="bm.level === 'target'" class="win max-w-40 px-2 py-1 text-[#f0c868]">▸ {{ aimName }}
              <button type="button" class="cmd mt-1 block w-full text-center" @click="confirmTarget">OK</button>
            </div>
          </div>
          <p v-if="listHelp" class="win absolute right-[2%] bottom-[3%] m-0 max-w-[38%] px-2 py-1 text-[0.65rem] text-white/85">{{ listHelp }}</p>
          <div v-if="battle.phase === 'end'" class="win pointer-events-auto absolute top-1/2 left-1/2 w-[70%] -translate-x-1/2 -translate-y-1/2 p-3 text-center" data-wells-result @click="finishBattle">
            <template v-if="battle.end === 'won' && battle.rewards">
              <p class="m-0 text-base font-black text-[#f0c868]">{{ tw('battle.won') }}</p>
              <p class="m-0">{{ tw('battle.rewards', { xp: battle.rewards.xp, gold: battle.rewards.gold }) }}</p>
              <p v-for="item in battle.rewards.items" :key="item" class="m-0 text-[#a8e8ff]">{{ tw('battle.dropped', { item: tw(`items.${item}.name`) }) }}</p>
              <p v-for="up in battle.rewards.levels" :key="up.hero" class="m-0 text-[#7aff9a]">{{ tw('battle.levelUp', { hero: tw(`names.${up.hero}`), level: up.level }) }}<template v-for="art in up.arts" :key="art"><br />✦ {{ tw('battle.learned', { art: tw(`arts.${art}.name`) }) }}</template></p>
            </template>
            <p v-else-if="battle.end === 'fled'" class="m-0 font-black">{{ tw('battle.fled') }}</p>
            <template v-else>
              <p class="m-0 text-base font-black text-[#ff8a8a]">{{ tw('battle.lost') }}</p>
              <p class="m-0">{{ tw('battle.lostHint') }}</p>
            </template>
            <p class="m-0 mt-1 animate-pulse text-[0.65rem] text-white/60">▼</p>
          </div>
        </template>

        <div v-if="view.phase === 'over'" class="win pointer-events-auto absolute top-1/2 left-1/2 w-[70%] -translate-x-1/2 -translate-y-1/2 p-3 text-center" data-wells-over @click="wakeAgain(game)">
          <p class="m-0 text-base font-black text-[#ff8a8a]">{{ tw('battle.lost') }}</p>
          <p class="m-0">{{ tw('battle.wake') }}</p>
        </div>

        <div v-if="view.phase === 'won'" class="pointer-events-auto absolute inset-0 grid place-content-center gap-2 text-center" data-wells-end @click="game.ending > 4 && finishGame()">
          <p class="m-0 text-2xl font-black tracking-[0.3em] text-[#f4dca0] [text-shadow:0_0_10px_#e0a040,2px_2px_0_#000]">{{ tw('theEnd') }}</p>
          <p class="m-0 text-[#e8d8ff] [text-shadow:1px_1px_0_#000]">{{ tw('thanks') }}</p>
        </div>
      </div>
    </div>
    <TouchPad v-if="touch" class="w-full max-w-[640px]" :pad="pad" :buttons="touchButtons" />
  </div>
</template>

<style scoped>
.win {
  /* Dark tooled leather in a bronze frame. */
  border: 2px solid #9a7440;
  background:
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0.35 0'/%3E%3C/filter%3E%3Crect width='96' height='96' filter='url(%23n)'/%3E%3C/svg%3E"),
    linear-gradient(180deg, rgb(52 40 30 / 0.96), rgb(24 18 14 / 0.97));
  box-shadow: 3px 3px 0 #000, inset 0 0 0 1px #1a120a, inset 0 0 0 2px rgb(232 192 120 / 0.28), inset 0 8px 14px -10px rgb(255 220 160 / 0.25);
  color: #ecdcbc;
  text-shadow: 1px 1px 0 #000;
  border-radius: 3px;
}
.win.thought {
  background: linear-gradient(180deg, rgb(56 44 64 / 0.96), rgb(26 20 32 / 0.97));
  border-style: dashed;
  border-color: #a888c0;
}
.tab {
  border: 1px solid rgb(154 116 64 / 0.6);
  padding: 0 0.4rem;
  color: #ecdcbc;
}
.tab.on {
  background: linear-gradient(180deg, #e0b060, #a8743a);
  color: #1a120a;
  text-shadow: none;
}
.row {
  border: 1px solid transparent;
  padding: 0.15rem 0.35rem;
  display: block;
}
.row.on {
  border-color: #c8964a;
  background: rgb(232 176 88 / 0.14);
}
.cmd {
  padding: 0.05rem 0.3rem;
  text-align: left;
  color: #ecdcbc;
}
.cmd.on {
  background: linear-gradient(90deg, rgb(224 168 88 / 0.95), rgb(138 90 42 / 0.6));
  color: #1a120a;
  text-shadow: none;
}
.icon {
  display: grid;
  place-items: center;
  width: 1.75rem;
  height: 1.75rem;
  border: 1px solid #3a2a18;
  background: linear-gradient(180deg, #2e2218, #1a120c);
  border-radius: 2px;
}
.icon img {
  width: 1.25rem;
  height: 1.25rem;
  image-rendering: pixelated;
  opacity: 0.75;
}
.icon.on {
  border-color: #f0c868;
  background: linear-gradient(180deg, #6a4a24, #3a2612);
  box-shadow: 0 0 6px rgb(240 200 104 / 0.6);
  transform: translateY(-2px);
}
.icon.on img {
  opacity: 1;
}
.bar {
  height: 4px;
  background: #140e0a;
  border: 1px solid #000;
  margin-top: 1px;
}
.bar i {
  display: block;
  height: 100%;
}
.bar .hp {
  background: linear-gradient(90deg, #5a8a34, #b8d86a);
}
.bar .ap {
  background: linear-gradient(90deg, #2a6a8a, #8ad0e0);
}
</style>
