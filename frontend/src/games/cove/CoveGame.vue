<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../../composables/useAuth'
import { notForGame, useTouchScreen } from '../controls'
import { keyOf, lerp, lerpAngle, LiveLink, type Note, type Place, worldApi } from '../online/live'
import { camera, type Frame, project, Renderer, Scene } from '../poly/render'
import { newSeed } from '../random'
import { useGamePaused, useGameSave, type GameProps } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { sfx, type SoundName } from '../retro/sound'
import { FISH, FLOORS, FLOWER_COLORS, FOSSILS, FURNITURE, FURS, iconOf, type Looks, priceOf, SHIRTS, SHOP_EXTRAS, SPECIES, VILLAGERS, WALLS, BUGS } from './data'
import { buildFrame, fixedScene, groundMesh, isNight, lookOf, mapColors, type PeerView, roomMesh, roomScene } from './draw'
import {
  actionOf, applyCell, BOOK, buy, decorate, DT, emote, type Emote, EMOTES, friendship, giftTo, hourOf, type Mode, newWorld, placeFromBag, receiveGift, saveOf, sell, step, talkedTo, type Tool, TOOLS, type World,
} from './logic'
import { CELL, newSave, ROOM, type Save } from './world'

/**
 * Clover Cove: a village of one's own on an island, with animal neighbours, fruit trees, critters
 * and fish to catch, fossils to dig, and a house to fill. Signed in, it is kept on the server:
 * others can sail over and visit it, meet whoever is there, and everyone meets at the plaza.
 */
defineProps<GameProps>()
const { t, tm } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const keeper = useGameSave<Save>()
const { apiFetch, isAuthenticated, currentUser } = useAuth()
const api = worldApi(apiFetch, 'cove')
const link = new LiveLink<PeerState>(apiFetch)

type PeerState = { x: number; y: number; z: number; f: number; a: string; s: number; w: number; act: string; at: number; tool: string; e?: string; say?: string; sn?: number; lk: Looks; bob?: [number, number, number]; m: Mode; o: string }

const phase = ref<'loading' | 'create' | 'play'>('loading')
const world = shallowRef<World>()
const hud = reactive({ clovers: 0, tool: 'hand' as Tool, action: '', area: 'out', mode: 'home' as Mode, owner: '', hour: 12, online: 0, status: 'off' })
const panel = ref<'' | 'bag' | 'shop' | 'talk' | 'board' | 'travel' | 'book' | 'looks' | 'chat' | 'emote'>('')
const banner = ref<{ text: string; until: number } | null>(null)
const failed = ref(false)
const bagVersion = ref(0)
let time = 0
let yaw = Math.PI
let yawWant = Math.PI

// ── Starting: one's own village from the server or the device, or a new one ──

const draft = reactive({ seed: newSeed(), looks: { sp: 'cat', fur: FURS[1]!, shirt: SHIRTS[4]! } as Looks })

async function start() {
  let save: Save | undefined
  if (isAuthenticated.value) {
    try {
      save = (await api.mine<Save>())?.data
    } catch {
      /* Offline: the device's copy, if any. */
    }
  }
  save = save ?? (keeper.restored?.v === 1 ? keeper.restored : undefined)
  if (save) {
    enter(newWorld(save, 'home'))
    phase.value = 'play'
  } else {
    // A preview of a fresh island behind the chooser.
    enter(newWorld(newSave(draft.seed, { ...draft.looks }), 'home'))
    phase.value = 'create'
  }
}

function reroll() {
  draft.seed = newSeed()
  enter(newWorld(newSave(draft.seed, { ...draft.looks }), 'home'))
}

function settle() {
  const w = world.value!
  w.save.looks = { ...draft.looks }
  phase.value = 'play'
  panel.value = ''
  w.dirty = true
  keep(true)
  shout(t('games.cove.welcome'))
}

watch(() => ({ ...draft.looks }), looks => {
  if (world.value && (phase.value === 'create' || panel.value === 'looks')) world.value.save.looks = { ...looks }
})

function enter(w: World) {
  world.value = w
  fixedFor = ''
  hud.mode = w.mode
  hud.owner = w.owner
  joinRoom()
}

// ── Keeping: on the device, and on the server when signed in ─────────────────

let lastKept = 0
let keeping = false
async function keep(now = false) {
  const w = world.value
  if (!w || phase.value !== 'play' || !w.dirty) return
  if (!now && time - lastKept < 20) return
  lastKept = time
  w.dirty = false
  const save = JSON.parse(JSON.stringify(saveOf(w))) as Save
  keeper.save(save)
  if (!isAuthenticated.value || keeping) return
  keeping = true
  try {
    await api.keep(save)
  } catch {
    w.dirty = true
  } finally {
    keeping = false
  }
}

// ── Travel: home, the plaza, someone's village ───────────────────────────────

const places = ref<Place[]>([])
const query = ref('')
const travelError = ref('')
const myRoom = computed(() => (currentUser.value ? `cove:v:${keyOf(currentUser.value)}` : ''))

function roomOf(w: World) {
  if (!isAuthenticated.value) return ''
  if (w.mode === 'plaza') return 'cove:plaza'
  if (w.mode === 'visit') return `cove:v:${keyOf(w.owner)}`
  return myRoom.value
}
function joinRoom() {
  const w = world.value
  if (!w || phase.value === 'create') return link.join('')
  link.join(roomOf(w))
}

async function loadPlaces() {
  travelError.value = ''
  if (!isAuthenticated.value) return
  try {
    places.value = (await api.places(query.value.trim())).places
  } catch {
    travelError.value = t('games.cove.offline')
  }
}

async function travel(to: 'home' | 'plaza' | string) {
  const w = world.value
  if (!w) return
  await keep(true)
  panel.value = ''
  if (to === 'home') enter(newWorld(w.save, 'home'))
  else if (to === 'plaza') enter(newWorld(w.save, 'plaza'))
  else {
    try {
      const found = await api.of<Save>(to)
      if (!found) throw new Error('none')
      enter(newWorld(w.save, 'visit', found.data, found.name))
    } catch {
      travelError.value = t('games.cove.noVillage')
      panel.value = 'travel'
      return
    }
  }
  sfx('door')
  shout(placeName())
}

const placeName = () => {
  const w = world.value!
  return w.mode === 'plaza' ? t('games.cove.plaza') : w.mode === 'visit' ? t('games.cove.villageOf', { name: w.owner }) : t('games.cove.home')
}

/** Where someone in the list is: at home, out (at the plaza or visiting), or away. */
function whereIs(place: Place) {
  if (!place.room) return ''
  if (place.room === `cove:v:${keyOf(place.name)}`) return 'home'
  if (place.room === 'cove:plaza') return 'plaza'
  return 'visiting'
}

// ── The board: notes ─────────────────────────────────────────────────────────

const notes = ref<Note[]>([])
const noteText = ref('')
const noteError = ref('')
async function openBoard() {
  const w = world.value!
  panel.value = 'board'
  notes.value = []
  noteError.value = ''
  if (!isAuthenticated.value) return
  try {
    if (w.mode === 'plaza') await loadPlaces()
    else notes.value = await api.notes(w.mode === 'visit' ? w.owner : undefined)
  } catch {
    noteError.value = t('games.cove.offline')
  }
}
async function postNote() {
  const w = world.value!
  const text = noteText.value.trim()
  if (!text || w.mode !== 'visit') return
  try {
    notes.value = [await api.note(w.owner, text), ...notes.value]
    noteText.value = ''
    sfx('place')
  } catch {
    noteError.value = t('games.cove.noteFailed')
  }
}
async function dropNote(note: Note) {
  try {
    await api.dropNote(note.id)
    notes.value = notes.value.filter(each => each !== note)
  } catch {
    noteError.value = t('games.cove.offline')
  }
}

// ── Neighbours ───────────────────────────────────────────────────────────────

const talk = reactive({ who: '', line: '', giving: false, n: 0 })
function lineFor(who: string, extra?: string) {
  const villager = VILLAGERS.find(each => each.id === who)!
  const w = world.value!
  const name = w.save.looks && currentUser.value ? currentUser.value : t('games.cove.you')
  if (extra) return t(`games.cove.gift.${extra}`, { name })
  const lines = tm(`games.cove.talk.${villager.mood}`) as unknown
  const count = Array.isArray(lines) ? lines.length : 1
  if (talk.n === 0) return t(`games.cove.greet.${friendship(w, who)}`, { name })
  return t(`games.cove.talk.${villager.mood}.${(talk.n + Math.floor(time)) % count}`, { name, hour: Math.floor(hourOf(w)) })
}
function startTalk(who: string) {
  talk.who = who
  talk.n = 0
  talk.giving = false
  talk.line = lineFor(who)
  talkedTo(world.value!, who)
  panel.value = 'talk'
  sfx('talk')
}
function moreTalk() {
  talk.n++
  talk.line = lineFor(talk.who)
  sfx('talk')
}
function giveToVillager(slot: number) {
  const w = world.value!
  const got = giftTo(w, talk.who, slot)
  talk.giving = false
  bagVersion.value++
  if (!got) return
  talk.line = lineFor(talk.who, got.liked) + (got.back ? ` ${t('games.cove.giftBack', { item: itemName(got.back) })}` : '')
  sfx(got.liked === 'love' ? 'heart' : 'coin')
}

// ── The bag, the shop ────────────────────────────────────────────────────────

const chosen = ref(-1)
const bag = computed(() => {
  void bagVersion.value
  return world.value?.save.inv ?? []
})
function itemName(id: string): string {
  const [kind, name] = id.includes(':') ? (id.split(':') as [string, string]) : ['', id]
  if (kind === 'bug') return t(`games.cove.bugs.${name}`)
  if (kind === 'fish') return t(`games.cove.fish.${name}`)
  if (kind === 'fossil') return t(`games.cove.fossils.${name}`)
  if (kind === 'f') return t(`games.cove.furniture.${name}`)
  if (kind === 'flower' || kind === 'bulb' || kind === 'wall' || kind === 'floor') return t(`games.cove.items.${kind}`)
  return t(`games.cove.items.${name}`)
}
const swatch = (id: string) => {
  const [kind, n] = id.split(':') as [string, string]
  if (kind === 'flower' || kind === 'bulb') return FLOWER_COLORS[Number(n)]
  if (kind === 'wall') return WALLS[Number(n)]
  if (kind === 'floor') return FLOORS[Number(n)]
  return undefined
}
const chosenItem = computed(() => (chosen.value >= 0 ? bag.value[chosen.value] : null))
const canPlace = computed(() => {
  const item = chosenItem.value
  const w = world.value
  if (!item || !w || w.mode !== 'home') return false
  if (w.area === 'room') return item.id.startsWith('f:')
  return item.id.startsWith('f:') || item.id.startsWith('flower:') || item.id.startsWith('bulb:') || ['apple', 'pear', 'peach', 'cherry', 'orange', 'coconut', 'sapling'].includes(item.id)
})
const canDecorate = computed(() => {
  const item = chosenItem.value
  return !!item && world.value?.mode === 'home' && world.value.area === 'room' && (item.id.startsWith('wall:') || item.id.startsWith('floor:'))
})
function placeChosen() {
  const w = world.value!
  if (placeFromBag(w, chosen.value)) {
    if (!w.save.inv[chosen.value]) chosen.value = -1
    bagVersion.value++
    panel.value = ''
  } else shout(t('games.cove.cantPlace'))
}
function decorateChosen() {
  if (decorate(world.value!, chosen.value)) {
    chosen.value = -1
    bagVersion.value++
  }
}
function dropChosen() {
  const w = world.value!
  w.save.inv[chosen.value] = null
  w.dirty = true
  chosen.value = -1
  bagVersion.value++
}

const shopTab = ref<'buy' | 'sell'>('buy')
const stock = computed(() => [...FURNITURE.filter(f => f.buy).map(f => ({ id: `f:${f.id}`, price: f.price })), ...SHOP_EXTRAS])
function buyItem(id: string, price: number) {
  if (buy(world.value!.save, id, price)) {
    world.value!.dirty = true
    bagVersion.value++
    sfx('coin')
  } else sfx('wrong')
}
function sellSlot(slot: number) {
  const got = sell(world.value!.save, slot)
  if (got) {
    world.value!.dirty = true
    bagVersion.value++
    sfx('coin')
  }
}
function sellAll(kind: string) {
  const w = world.value!
  w.save.inv.forEach((item, slot) => {
    if (item && item.id.startsWith(kind)) sell(w.save, slot)
  })
  w.dirty = true
  bagVersion.value++
  sfx('coin')
}

// ── Others here: gifts, chat, emotes ─────────────────────────────────────────

const nearby = computed(() => {
  void bagVersion.value
  const w = world.value
  if (!w) return []
  return [...link.peers.values()].filter(peer => peer.state.a === w.area && Math.hypot(peer.state.x - w.me.x, peer.state.z - w.me.z) < 6).map(peer => peer.name)
})
function giftToPlayer(name: string) {
  const w = world.value!
  const item = w.save.inv[chosen.value]
  if (!item) return
  link.send({ k: 'gift', to: name, id: item.id })
  item.n--
  if (item.n <= 0) w.save.inv[chosen.value] = null
  w.dirty = true
  chosen.value = -1
  bagVersion.value++
  sfx('item')
}

const chatText = ref('')
const said = reactive({ text: '', n: 0, until: 0 })
function say(text: string) {
  const clean = text.trim().slice(0, 80)
  if (!clean) return
  said.text = clean
  said.n++
  said.until = time + 6
  chatText.value = ''
  panel.value = ''
  sfx('talk')
}
const QUICK = ['hi', 'thanks', 'nice', 'follow', 'bye', 'gift']
function doEmote(which: Emote) {
  emote(world.value!, which)
  panel.value = ''
}

// ── Input ────────────────────────────────────────────────────────────────────

type Button = 'up' | 'down' | 'left' | 'right' | 'act' | 'run' | 'turnLeft' | 'turnRight'
const KEYS: Record<string, Button> = { arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right', w: 'up', s: 'down', a: 'left', d: 'right', ' ': 'act', j: 'act', enter: 'act', shift: 'run', q: 'turnLeft', e: 'turnRight' }
const holders = new Map<Button, Set<string>>()
const fresh = new Set<Button>()
const held = (button: Button) => (holders.get(button)?.size ?? 0) > 0
function press(source: string, button: Button, on: boolean) {
  let set = holders.get(button)
  if (!set) holders.set(button, (set = new Set()))
  if (on && !set.has(source)) {
    set.add(source)
    fresh.add(button)
  } else if (!on) set.delete(source)
}
function onKey(event: KeyboardEvent) {
  if (event.key === 'Meta') return holders.clear()
  if (notForGame(event)) return
  const key = event.key.toLowerCase()
  if (event.type === 'keydown' && !event.repeat && phase.value === 'play') {
    const shortcut: Record<string, () => void> = {
      i: () => toggle('bag'), b: () => toggle('book'), v: () => toggle('travel'), g: () => toggle('emote'), t: () => toggle('chat'), escape: () => (panel.value = ''),
      r: () => setTool(TOOLS[(TOOLS.indexOf(hud.tool) + 1) % TOOLS.length]!), '1': () => setTool('hand'), '2': () => setTool('net'), '3': () => setTool('rod'), '4': () => setTool('shovel'),
    }
    if (shortcut[key]) {
      event.preventDefault()
      shortcut[key]()
      return
    }
  }
  const button = KEYS[key]
  if (!button) return
  if (panel.value && button === 'act') return
  event.preventDefault()
  if (event.type === 'keydown' && event.repeat) return
  press(`key:${key}`, button, event.type === 'keydown')
}
const letGo = () => holders.clear()

function toggle(which: typeof panel.value) {
  if (panel.value === which) {
    panel.value = ''
    return
  }
  chosen.value = -1
  panel.value = which
  if (which === 'travel') void loadPlaces()
}
function setTool(tool: Tool) {
  const w = world.value
  if (!w) return
  w.me.tool = tool
  hud.tool = tool
  sfx('flip')
}

const stick = reactive({ pointer: -1, x: 0, y: 0 })
function steer(event: PointerEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect()
  const dx = event.clientX - (box.left + box.width / 2)
  const dy = event.clientY - (box.top + box.height / 2)
  const r = box.width * 0.36
  const far = Math.hypot(dx, dy)
  const k = far > r ? r / far : 1
  stick.x = (dx * k) / r
  stick.y = (dy * k) / r
}
function stickDown(event: PointerEvent) {
  if (stick.pointer >= 0) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  stick.pointer = event.pointerId
  steer(event)
}
const stickMove = (event: PointerEvent) => event.pointerId === stick.pointer && steer(event)
function stickUp(event: PointerEvent) {
  if (event.pointerId !== stick.pointer) return
  stick.pointer = -1
  stick.x = stick.y = 0
}
let drag: { id: number; x: number } | undefined
function dragDown(event: PointerEvent) {
  if (drag || event.target !== canvas.value) return
  drag = { id: event.pointerId, x: event.clientX }
}
function dragMove(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  yawWant -= (event.clientX - drag.x) * 0.006
  drag.x = event.clientX
}
const dragUp = (event: PointerEvent) => drag?.id === event.pointerId && (drag = undefined)

// ── Each step ────────────────────────────────────────────────────────────────

const SOUND: Record<string, SoundName> = { swing: 'swing', whip: 'whip', bounce: 'bounce', pop: 'pop', secret: 'secret', item: 'item', drop: 'drop', hit: 'hit', place: 'place', door: 'door', tick: 'tick' }

function shout(text: string, seconds = 3) {
  banner.value = { text, until: time + seconds }
}

let fixedFor = ''
let nightWas = false
function tick() {
  const w = world.value
  if (!w) return
  time += DT
  if (banner.value && time > banner.value.until) banner.value = null
  const playing = phase.value === 'play' && !panel.value
  const x = playing ? (held('right') ? 1 : 0) - (held('left') ? 1 : 0) + stick.x : 0
  const y = playing ? (held('down') ? 1 : 0) - (held('up') ? 1 : 0) + stick.y : 0
  yawWant += ((held('turnRight') ? 1 : 0) - (held('turnLeft') ? 1 : 0)) * DT * 2.2
  yaw += (yawWant - yaw) * Math.min(1, DT * 6)
  step(w, { x, y, run: held('run') || Math.hypot(stick.x, stick.y) > 0.92, act: playing && fresh.has('act') }, yaw)
  fresh.clear()
  for (const event of w.events) {
    switch (event.k) {
      case 'sound':
        if (SOUND[event.s]) sfx(SOUND[event.s]!)
        break
      case 'got':
        bagVersion.value++
        shout(event.id === 'clovers' ? t('games.cove.gotClovers', { n: event.n }) : (event.n ?? 1) > 1 ? t('games.cove.gotMany', { item: itemName(event.id), n: event.n }) : t('games.cove.got', { item: itemName(event.id) }), 2.2)
        break
      case 'caught':
        bagVersion.value++
        shout(t(event.first ? 'games.cove.caughtFirst' : 'games.cove.caught', { item: itemName(event.id) }), 3.4)
        break
      case 'full':
        shout(t('games.cove.bagFull'))
        sfx('wrong')
        break
      case 'talk':
        startTalk(event.who)
        break
      case 'say':
        shout(t(`games.cove.${event.key}`))
        break
      case 'open':
        if (event.what === 'shop') {
          panel.value = 'shop'
          shopTab.value = 'buy'
          sfx('open')
        } else if (event.what === 'board') void openBoard()
        else if (event.what === 'dock') toggle('travel')
        else if (event.what === 'cafe') shout(t('games.cove.cafe'))
        else if (event.what === 'fountain') {
          shout(t('games.cove.wish'))
          sfx('secret')
        }
        break
      case 'area':
        fixedFor = ''
        break
      case 'cell':
        fixedFor = ''
        if (w.mode === 'home') link.send({ k: 'cell', i: event.i, j: event.j, o: event.o })
        break
      case 'room':
        fixedFor = ''
        if (w.mode === 'home') link.send({ k: 'room' })
        break
    }
  }
  // Others: what they sent.
  for (const { from, data } of link.take()) {
    const event = data as { k: string; i?: number; j?: number; o?: never; to?: string; id?: string }
    if (event.k === 'cell' && w.mode === 'visit' && from.toLowerCase() === w.owner.toLowerCase()) {
      applyCell(w, event.i!, event.j!, event.o ?? null)
      fixedFor = ''
    } else if (event.k === 'gift' && event.to === link.me && event.id) {
      if (receiveGift(w, event.id)) {
        bagVersion.value++
        shout(t('games.cove.giftFrom', { name: from, item: itemName(event.id) }), 4)
        sfx('secret')
      }
    }
  }
  link.tick(DT, () => stateOf(w))
  // The night lights the windows: the still scene is drawn again when it falls or ends.
  const night = isNight(w)
  if (night !== nightWas) {
    nightWas = night
    fixedFor = ''
  }
  Object.assign(hud, { clovers: w.save.clovers, tool: w.me.tool, action: actionOf(w) ?? '', area: w.area, hour: hourOf(w), online: link.peers.size, status: link.status })
  void keep()
}

function stateOf(w: World): PeerState {
  const me = w.me
  return {
    x: Math.round(me.x * 100) / 100, y: Math.round(me.y * 100) / 100, z: Math.round(me.z * 100) / 100, f: Math.round(me.face * 100) / 100, a: w.area, s: Math.round(me.speed * 10) / 10, w: Math.round(me.walk * 10) / 10,
    act: me.act, at: Math.round(me.actT * 100) / 100, tool: me.tool, e: me.emote, say: said.until > time ? said.text : undefined, sn: said.n, lk: w.save.looks, m: w.mode, o: w.owner,
    bob: w.bobber ? [Math.round(w.bobber.x * 10) / 10, Math.round((w.bobber.y - w.bobber.dip) * 100) / 100, Math.round(w.bobber.z * 10) / 10] : undefined,
  }
}

// ── Drawing ──────────────────────────────────────────────────────────────────

const stage = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const minimap = ref<HTMLCanvasElement | null>(null)
let renderer: Renderer | undefined
const frame: Frame = { solid: new Scene(4096), see: new Scene(2048) }
let mapImage: HTMLCanvasElement | undefined
const tags = ref<{ name: string; x: number; y: number; say?: string; emote?: string }[]>([])
const thoughts = ref<{ id: string; x: number; y: number; icon: string }[]>([])
const mySay = ref<{ x: number; y: number; text?: string; emote?: string } | null>(null)
const EMOTE_ICON: Record<string, string> = { wave: '👋', happy: '😊', heart: '💗', dance: '🎵', music: '🎶', surprise: '❗', sad: '💧', sleepy: '💤' }

function setScene(w: World, ground: boolean) {
  if (!renderer) return
  fixedFor = 'set'
  if (w.area === 'room') {
    renderer.setGround(roomMesh(w.mode === 'visit' ? w.host.room : w.save.room))
    renderer.setFixed(roomScene(w))
    return
  }
  if (ground) renderer.setGround(groundMesh(w.island))
  renderer.setFixed(fixedScene(w))
  const colors = mapColors(w)
  mapImage = document.createElement('canvas')
  mapImage.width = w.island.w
  mapImage.height = w.island.h
  const ctx = mapImage.getContext('2d')
  if (ctx) colors.forEach((color, k) => {
    ctx.fillStyle = color
    ctx.fillRect(k % w.island.w, Math.floor(k / w.island.w), 1, 1)
  })
}
let groundFor = ''
let groundDue = true

function peerViews(w: World): PeerView[] {
  const out: PeerView[] = []
  for (const peer of link.peers.values()) {
    const s = peer.state
    const b = peer.before
    const k = link.blend(peer)
    out.push({
      name: peer.name, x: lerp(b.x, s.x, k), y: lerp(b.y, s.y, k), z: lerp(b.z, s.z, k), face: lerpAngle(b.f, s.f, k), looks: s.lk, area: s.a, bob: s.bob,
      pose: { walk: lerp(b.w, s.w, k), speed: s.s, act: s.act, actT: s.at, tool: s.tool, emote: s.e, sit: s.act === 'sit', time },
    })
  }
  void w
  return out
}

function render() {
  const w = world.value
  if (!renderer || !canvas.value || !w) return
  const key = `${w.mode}|${w.owner}|${w.area}|${w.island.name}|${w.host.seed}`
  if (groundFor !== key) {
    groundFor = key
    groundDue = true
    fixedFor = ''
  }
  if (!fixedFor) {
    setScene(w, groundDue)
    groundDue = false
  }
  const peers = peerViews(w)
  buildFrame(w, frame, peers, time)
  const aspect = canvas.value.width / canvas.value.height
  const room = w.area === 'room'
  const pitch = room ? 0.95 : 0.78
  const dist = room ? 10.5 : touch.value ? 15 : 13.5
  const at: [number, number, number] = room ? [(ROOM * 1.5) / 2 + (w.me.x - (ROOM * 1.5) / 2) * 0.4, 0.6, (ROOM * 1.5) / 2 + (w.me.z - (ROOM * 1.5) / 2) * 0.4] : [w.me.x, w.me.y + 0.8, w.me.z]
  const ry = room ? Math.PI : yaw
  const eye: [number, number, number] = [at[0] - Math.sin(ry) * Math.cos(pitch) * dist, at[1] + Math.sin(pitch) * dist, at[2] - Math.cos(ry) * Math.cos(pitch) * dist]
  const matrix = camera(eye, at, aspect, 0.75, [0, 1, 0], 0.3, 400)
  renderer.draw(matrix, eye, frame, lookOf(w, time))
  // Names and words over the others, thoughts over the neighbours.
  tags.value = peers.filter(peer => peer.area === w.area).flatMap(peer => {
    const p = project(matrix, [peer.x, peer.y + 1.55, peer.z], 100, 100)
    const state = link.peers.get(peer.name)?.state
    return p ? [{ name: peer.name, x: p.x, y: p.y, say: state?.say, emote: state?.e ? EMOTE_ICON[state.e] : undefined }] : []
  })
  thoughts.value = room ? [] : w.folk.flatMap(each => {
    if (each.thinkT <= 0 || !each.think) return []
    const p = project(matrix, [each.x, 1.9, each.z], 100, 100)
    return p ? [{ id: each.id, x: p.x, y: p.y, icon: EMOTE_ICON[each.think] ?? '♪' }] : []
  })
  const mine = project(matrix, [w.me.x, w.me.y + 1.55, w.me.z], 100, 100)
  mySay.value = mine && (said.until > time || w.me.emote) ? { x: mine.x, y: mine.y, text: said.until > time ? said.text : undefined, emote: w.me.emote ? EMOTE_ICON[w.me.emote] : undefined } : null
  drawMap(w)
}

function drawMap(w: World) {
  const element = minimap.value
  if (!element || !mapImage || w.area === 'room') return
  const ctx = element.getContext('2d')
  if (!ctx) return
  const size = element.width
  ctx.clearRect(0, 0, size, size)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(mapImage, 0, 0, size, size)
  const k = size / w.island.w
  const dot = (x: number, z: number, color: string, r: number) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc((x / CELL) * k, (z / CELL) * k, r, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = '#000'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  for (const each of w.folk) dot(each.x, each.z, '#ffffff', 2.2)
  for (const peer of link.peers.values()) if (peer.state.a === 'out') dot(peer.state.x, peer.state.z, '#f8d040', 3)
  dot(w.me.x, w.me.z, '#ff5a3a', 3.4)
}

useFixedLoop(tick, render, paused)

function fit() {
  const holder = stage.value
  const element = canvas.value
  if (!holder || !element) return
  const area = holder.closest<HTMLElement>('[data-game-area]')
  const reserve = touch.value ? 170 : 34
  const roomFor = Math.max(300, (area?.clientHeight || window.innerHeight * 0.8) - reserve)
  const width = holder.parentElement!.clientWidth
  const height = Math.min(roomFor, Math.max(300, width * 0.62))
  holder.style.height = `${height}px`
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const scale = Math.min(dpr, Math.sqrt(2_200_000 / Math.max(1, width * height)))
  element.width = Math.round(width * scale)
  element.height = Math.round(height * scale)
}

let observer: ResizeObserver | undefined
function leaving() {
  void keep(true)
  link.leave()
}
onMounted(() => {
  try {
    renderer = new Renderer(canvas.value!, { antialias: true })
  } catch {
    failed.value = true
  }
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  window.addEventListener('blur', letGo)
  window.addEventListener('pagehide', leaving)
  observer = new ResizeObserver(fit)
  observer.observe(stage.value!.parentElement!)
  fit()
  void start()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  window.removeEventListener('blur', letGo)
  window.removeEventListener('pagehide', leaving)
  observer?.disconnect()
  leaving()
  renderer?.dispose()
})
watch(isAuthenticated, () => joinRoom())

// ── What the screen shows ────────────────────────────────────────────────────

const clock = computed(() => {
  const h = Math.floor(hud.hour)
  const m = Math.floor((hud.hour - h) * 60)
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
})
const actionLabel = computed(() => (hud.action ? t(`games.cove.actions.${hud.action}`) : ''))
const TOOL_ICON: Record<Tool, string> = { hand: '✋', net: '🥅', rod: '🎣', shovel: '⛏️' }
const book = computed(() => {
  void bagVersion.value
  const have = new Set(world.value?.save.book ?? [])
  return {
    bug: BOOK.bug.map(id => ({ id: `bug:${id}`, got: have.has(`bug:${id}`), color: BUGS.find(b => b.id === id)!.color })),
    fish: BOOK.fish.map(id => ({ id: `fish:${id}`, got: have.has(`fish:${id}`), color: FISH.find(f => f.id === id)!.color })),
    fossil: BOOK.fossil.map(id => ({ id: `fossil:${id}`, got: have.has(`fossil:${id}`), color: '#c8a878' })),
  }
})
void FOSSILS
const visiting = computed(() => hud.mode !== 'home')
</script>

<template>
  <div class="grid w-full justify-items-center gap-1" data-cove>
    <div class="w-full">
      <div
        ref="stage"
        class="relative mx-auto w-full touch-none overflow-hidden border-2 border-foreground bg-[#7ac4f8] shadow-[4px_4px_0_var(--hard-shadow)] select-none"
        data-cove-stage
        @contextmenu.prevent
        @pointerdown="dragDown"
        @pointermove="dragMove"
        @pointerup="dragUp"
        @pointercancel="dragUp"
      >
        <canvas ref="canvas" class="absolute inset-0 block h-full w-full" :aria-label="t('games.cove.name')" data-cove-screen />
        <p v-if="failed" class="absolute inset-0 m-0 grid place-items-center p-6 text-center text-sm text-white">{{ t('games.cove.noWebgl') }}</p>

        <!-- Names and words over the others; thoughts over the neighbours. -->
        <div v-for="tag in tags" :key="tag.name" class="pointer-events-none absolute -translate-x-1/2 -translate-y-full text-center" :style="{ left: `${tag.x}%`, top: `${tag.y}%` }" data-cove-tag>
          <div v-if="tag.say || tag.emote" class="mb-1 max-w-[12rem] rounded-xl border-2 border-[#5a4030] bg-[#fffaf0] px-2 py-1 text-xs leading-snug text-[#3a2a20] shadow-[2px_2px_0_#5a4030]">
            <span v-if="tag.emote" class="text-lg">{{ tag.emote }}</span> {{ tag.say }}
          </div>
          <span class="rounded-full bg-black/45 px-2 py-0.5 text-[0.65rem] font-bold text-white">{{ tag.name }}</span>
        </div>
        <div v-if="mySay" class="pointer-events-none absolute max-w-[12rem] -translate-x-1/2 -translate-y-full rounded-xl border-2 border-[#5a4030] bg-[#fffaf0] px-2 py-1 text-xs leading-snug text-[#3a2a20] shadow-[2px_2px_0_#5a4030]" :style="{ left: `${mySay.x}%`, top: `${mySay.y}%` }" data-cove-mine>
          <span v-if="mySay.emote" class="text-lg">{{ mySay.emote }}</span> {{ mySay.text }}
        </div>
        <span v-for="each in thoughts" :key="each.id" class="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-full border-2 border-[#5a4030] bg-white px-1.5 text-base shadow-[2px_2px_0_#5a4030]" :style="{ left: `${each.x}%`, top: `${each.y}%` }">{{ each.icon }}</span>

        <!-- Top: clovers, the clock and where one is; the map. -->
        <div v-if="phase === 'play'" class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2">
          <div class="grid gap-1">
            <div class="flex items-center gap-2">
              <span class="rounded-full border-2 border-[#3a6a2a] bg-[#f0ffe0] px-2.5 py-0.5 text-sm font-black text-[#2a5a1a] shadow-[2px_2px_0_#3a6a2a]" data-cove-clovers>🍀 {{ hud.clovers.toLocaleString() }}</span>
              <span class="rounded-full border-2 border-[#5a4030] bg-[#fffaf0] px-2.5 py-0.5 font-mono text-sm font-bold text-[#3a2a20] shadow-[2px_2px_0_#5a4030]" data-cove-clock>{{ clock }}</span>
            </div>
            <span class="w-fit rounded-full bg-black/40 px-2.5 py-0.5 text-xs font-bold text-white" data-cove-where>
              {{ hud.mode === 'plaza' ? t('games.cove.plaza') : hud.mode === 'visit' ? t('games.cove.villageOf', { name: hud.owner }) : t('games.cove.home') }}
              <template v-if="hud.status === 'on'"> · 👥 {{ hud.online + 1 }}</template>
              <template v-else-if="hud.status === 'lost'"> · {{ t('games.cove.reconnecting') }}</template>
              <template v-else-if="hud.status === 'full'"> · {{ t('games.cove.full') }}</template>
            </span>
          </div>
          <canvas v-show="hud.area === 'out'" ref="minimap" width="112" height="112" class="size-[84px] rounded-xl border-2 border-[#5a4030] shadow-[2px_2px_0_#5a4030] sm:size-[112px]" data-cove-map />
        </div>

        <!-- Banner: what was found, caught, said. -->
        <Transition enter-from-class="opacity-0 translate-y-2" leave-to-class="opacity-0" enter-active-class="transition duration-200" leave-active-class="transition duration-500">
          <div v-if="banner" :key="banner.text" class="pointer-events-none absolute inset-x-6 top-[22%] mx-auto w-fit max-w-[90%] rounded-2xl border-2 border-[#5a4030] bg-[#fffaf0] px-4 py-2 text-center text-sm font-bold text-[#3a2a20] shadow-[3px_3px_0_#5a4030] sm:text-base" data-cove-banner>{{ banner.text }}</div>
        </Transition>

        <!-- Bottom: the tools, the menu, what the act button does. -->
        <div v-if="phase === 'play'" class="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2">
          <div class="flex gap-1" data-cove-tools>
            <button
              v-for="tool in TOOLS"
              :key="tool"
              type="button"
              class="grid size-10 place-items-center rounded-xl border-2 border-[#5a4030] text-xl shadow-[2px_2px_0_#5a4030]"
              :class="hud.tool === tool ? 'bg-[#f8d870]' : 'bg-[#fffaf0]/90'"
              :aria-label="t(`games.cove.tools.${tool}`)"
              :data-cove-tool="tool"
              @click="setTool(tool)"
            >{{ TOOL_ICON[tool] }}</button>
          </div>
          <div v-if="!touch && hud.action && !panel" class="pointer-events-none rounded-full border-2 border-[#5a4030] bg-[#fffaf0] px-3 py-0.5 text-xs font-bold text-[#3a2a20] shadow-[2px_2px_0_#5a4030]" data-cove-action>Space · {{ actionLabel }}</div>
          <div class="flex gap-1" data-cove-menu>
            <button v-for="each in (['bag', 'book', 'travel', 'emote', 'chat'] as const)" :key="each" type="button" class="grid size-10 place-items-center rounded-xl border-2 border-[#5a4030] bg-[#fffaf0]/90 text-xl shadow-[2px_2px_0_#5a4030]" :class="panel === each ? 'bg-[#f8d870]!' : ''" :aria-label="t(`games.cove.menu.${each}`)" :data-cove-open="each" @click="toggle(each)">
              {{ { bag: '🎒', book: '📖', travel: '⛵', emote: '😊', chat: '💬' }[each] }}
            </button>
            <button v-if="hud.area === 'room' && !visiting" type="button" class="grid size-10 place-items-center rounded-xl border-2 border-[#5a4030] bg-[#fffaf0]/90 text-xl shadow-[2px_2px_0_#5a4030]" :aria-label="t('games.cove.menu.looks')" data-cove-open="looks" @click="draft.looks = { ...world!.save.looks }; toggle('looks')">👕</button>
          </div>
        </div>

        <!-- Panels. -->
        <div v-if="panel || phase !== 'play'" class="absolute inset-x-2 top-12 bottom-14 flex items-start justify-center overflow-hidden sm:inset-x-8">
          <div class="max-h-full w-full max-w-xl overflow-y-auto rounded-2xl border-2 border-[#5a4030] bg-[#fffaf0]/97 p-3 text-[#3a2a20] shadow-[4px_4px_0_#5a4030]" data-cove-panel>
            <!-- Loading. -->
            <p v-if="phase === 'loading'" class="m-0 p-4 text-center font-bold">{{ t('games.cove.loading') }}</p>

            <!-- Making one's islander, or changing clothes. -->
            <template v-else-if="phase === 'create' || panel === 'looks'">
              <h3 class="m-0 mb-2 text-center text-lg font-black">{{ phase === 'create' ? t('games.cove.createTitle') : t('games.cove.menu.looks') }}</h3>
              <p v-if="phase === 'create'" class="m-0 mb-2 text-center text-sm">{{ t('games.cove.createHint') }}</p>
              <div class="mb-2 flex flex-wrap justify-center gap-1">
                <button v-for="sp in SPECIES" :key="sp" type="button" class="rounded-lg border-2 px-2 py-1 text-xs font-bold" :class="draft.looks.sp === sp ? 'border-[#5a4030] bg-[#f8d870]' : 'border-[#c8b8a0] bg-white'" :data-cove-species="sp" @click="draft.looks.sp = sp">{{ t(`games.cove.species.${sp}`) }}</button>
              </div>
              <div class="mb-1 flex flex-wrap items-center justify-center gap-1">
                <span class="text-xs font-bold">{{ t('games.cove.fur') }}</span>
                <button v-for="color in FURS" :key="color" type="button" class="size-6 rounded-full border-2" :class="draft.looks.fur === color ? 'border-[#3a2a20] ring-2 ring-[#f8d870]' : 'border-[#c8b8a0]'" :style="{ background: color }" :aria-label="color" @click="draft.looks.fur = color" />
              </div>
              <div class="mb-3 flex flex-wrap items-center justify-center gap-1">
                <span class="text-xs font-bold">{{ t('games.cove.shirt') }}</span>
                <button v-for="color in SHIRTS" :key="color" type="button" class="size-6 rounded-full border-2" :class="draft.looks.shirt === color ? 'border-[#3a2a20] ring-2 ring-[#f8d870]' : 'border-[#c8b8a0]'" :style="{ background: color }" :aria-label="color" @click="draft.looks.shirt = color" />
              </div>
              <div class="flex flex-wrap justify-center gap-2">
                <template v-if="phase === 'create'">
                  <button type="button" class="rounded-xl border-2 border-[#5a4030] bg-white px-3 py-1.5 text-sm font-bold shadow-[2px_2px_0_#5a4030]" data-cove-reroll @click="reroll">🏝️ {{ t('games.cove.another') }}</button>
                  <button type="button" class="rounded-xl border-2 border-[#5a4030] bg-[#8ad870] px-3 py-1.5 text-sm font-black shadow-[2px_2px_0_#5a4030]" data-cove-settle @click="settle">{{ t('games.cove.settle') }}</button>
                </template>
                <button v-else type="button" class="rounded-xl border-2 border-[#5a4030] bg-[#8ad870] px-3 py-1.5 text-sm font-black shadow-[2px_2px_0_#5a4030]" @click="world!.save.looks = { ...draft.looks }; world!.dirty = true; panel = ''">{{ t('games.cove.done') }}</button>
              </div>
              <p v-if="phase === 'create' && !isAuthenticated" class="m-0 mt-2 text-center text-xs opacity-75">{{ t('games.cove.guestHint') }}</p>
            </template>

            <!-- The bag. -->
            <template v-else-if="panel === 'bag' || (panel === 'talk' && talk.giving)">
              <h3 class="m-0 mb-2 text-center text-base font-black">{{ talk.giving && panel === 'talk' ? t('games.cove.chooseGift') : t('games.cove.menu.bag') }}</h3>
              <div class="grid grid-cols-5 gap-1.5" data-cove-bag>
                <button
                  v-for="(item, slot) in bag"
                  :key="slot"
                  type="button"
                  class="relative grid aspect-square place-items-center rounded-xl border-2 text-2xl"
                  :class="chosen === slot ? 'border-[#3a2a20] bg-[#f8d870]' : item ? 'border-[#c8b8a0] bg-white' : 'border-dashed border-[#d8c8b0] bg-transparent'"
                  :disabled="!item"
                  :aria-label="item ? itemName(item.id) : ''"
                  :data-cove-slot="slot"
                  @click="panel === 'talk' ? giveToVillager(slot) : (chosen = chosen === slot ? -1 : slot)"
                >
                  <template v-if="item">
                    <span>{{ iconOf(item.id) }}</span>
                    <span v-if="swatch(item.id)" class="absolute top-1 left-1 size-2.5 rounded-full border border-black/40" :style="{ background: swatch(item.id) }" />
                    <span v-if="item.n > 1" class="absolute right-0.5 bottom-0 text-[0.65rem] font-black">{{ item.n }}</span>
                  </template>
                </button>
              </div>
              <div v-if="chosenItem && panel === 'bag'" class="mt-2 grid gap-1.5 rounded-xl bg-[#f4ecd8] p-2 text-sm">
                <b>{{ iconOf(chosenItem.id) }} {{ itemName(chosenItem.id) }} <span class="font-normal opacity-70">· 🍀 {{ priceOf(chosenItem.id) }}</span></b>
                <div class="flex flex-wrap gap-1.5">
                  <button v-if="canPlace" type="button" class="rounded-lg border-2 border-[#5a4030] bg-[#8ad870] px-2 py-1 text-xs font-bold" data-cove-place @click="placeChosen">{{ chosenItem.id.startsWith('f:') ? t('games.cove.place') : t('games.cove.plant') }}</button>
                  <button v-if="canDecorate" type="button" class="rounded-lg border-2 border-[#5a4030] bg-[#8ad870] px-2 py-1 text-xs font-bold" @click="decorateChosen">{{ t('games.cove.use') }}</button>
                  <button v-for="name in nearby" :key="name" type="button" class="rounded-lg border-2 border-[#5a4030] bg-[#f8c8e0] px-2 py-1 text-xs font-bold" data-cove-give @click="giftToPlayer(name)">🎁 {{ t('games.cove.giveTo', { name }) }}</button>
                  <button type="button" class="rounded-lg border-2 border-[#c8b8a0] bg-white px-2 py-1 text-xs font-bold" @click="dropChosen">{{ t('games.cove.throwAway') }}</button>
                </div>
              </div>
              <button v-if="panel === 'talk'" type="button" class="mt-2 rounded-lg border-2 border-[#c8b8a0] bg-white px-2 py-1 text-xs font-bold" @click="talk.giving = false">{{ t('games.cove.back') }}</button>
            </template>

            <!-- Talking with a neighbour. -->
            <template v-else-if="panel === 'talk'">
              <div class="rounded-2xl border-2 border-[#5a4030] bg-white p-3" data-cove-talk>
                <b class="block text-xs tracking-wider uppercase opacity-70">{{ t(`games.cove.villagers.${talk.who}`) }} · {{ '💗'.repeat(friendship(world!, talk.who)) || '🤍' }}</b>
                <p class="m-0 mt-1 text-base leading-snug">{{ talk.line }}</p>
              </div>
              <div class="mt-2 flex flex-wrap justify-center gap-1.5">
                <button type="button" class="rounded-xl border-2 border-[#5a4030] bg-white px-3 py-1 text-sm font-bold shadow-[2px_2px_0_#5a4030]" @click="moreTalk">💬 {{ t('games.cove.chatMore') }}</button>
                <button type="button" class="rounded-xl border-2 border-[#5a4030] bg-[#f8c8e0] px-3 py-1 text-sm font-bold shadow-[2px_2px_0_#5a4030]" data-cove-gift @click="talk.giving = true">🎁 {{ t('games.cove.giveGift') }}</button>
                <button type="button" class="rounded-xl border-2 border-[#5a4030] bg-white px-3 py-1 text-sm font-bold shadow-[2px_2px_0_#5a4030]" @click="panel = ''">👋 {{ t('games.cove.bye') }}</button>
              </div>
            </template>

            <!-- Burl's shop. -->
            <template v-else-if="panel === 'shop'">
              <h3 class="m-0 mb-1 text-center text-base font-black">{{ t('games.cove.shopTitle') }}</h3>
              <p class="m-0 mb-2 text-center text-sm italic">{{ t('games.cove.shopHello') }}</p>
              <div class="mb-2 flex justify-center gap-1">
                <button v-for="tab in (['buy', 'sell'] as const)" :key="tab" type="button" class="rounded-lg border-2 px-3 py-1 text-sm font-bold" :class="shopTab === tab ? 'border-[#5a4030] bg-[#f8d870]' : 'border-[#c8b8a0] bg-white'" @click="shopTab = tab">{{ t(`games.cove.${tab}`) }}</button>
              </div>
              <div v-if="shopTab === 'buy'" class="grid grid-cols-2 gap-1.5 sm:grid-cols-3" data-cove-stock>
                <button v-for="each in stock" :key="each.id" type="button" class="flex items-center gap-2 rounded-xl border-2 border-[#c8b8a0] bg-white p-1.5 text-left text-xs disabled:opacity-40" :disabled="hud.clovers < each.price" :data-cove-buy="each.id" @click="buyItem(each.id, each.price)">
                  <span class="relative text-xl">{{ iconOf(each.id) }}<span v-if="swatch(each.id)" class="absolute -top-0.5 -left-0.5 size-2.5 rounded-full border border-black/40" :style="{ background: swatch(each.id) }" /></span>
                  <span class="grid leading-tight"><b>{{ itemName(each.id) }}</b><span>🍀 {{ each.price.toLocaleString() }}</span></span>
                </button>
              </div>
              <template v-else>
                <div class="mb-2 flex flex-wrap justify-center gap-1">
                  <button v-for="kind in ['fish:', 'bug:', 'fossil:']" :key="kind" type="button" class="rounded-lg border-2 border-[#c8b8a0] bg-white px-2 py-0.5 text-xs font-bold" @click="sellAll(kind)">{{ t(`games.cove.sellAll.${kind.slice(0, -1)}`) }}</button>
                </div>
                <div class="grid grid-cols-2 gap-1.5 sm:grid-cols-3" data-cove-sell>
                  <template v-for="(item, slot) in bag" :key="slot">
                    <button v-if="item" type="button" class="flex items-center gap-2 rounded-xl border-2 border-[#c8b8a0] bg-white p-1.5 text-left text-xs" :data-cove-sell-slot="slot" @click="sellSlot(slot)">
                      <span class="text-xl">{{ iconOf(item.id) }}</span>
                      <span class="grid leading-tight"><b>{{ itemName(item.id) }}<template v-if="item.n > 1"> ×{{ item.n }}</template></b><span>🍀 {{ (priceOf(item.id) * item.n).toLocaleString() }}</span></span>
                    </button>
                  </template>
                </div>
              </template>
            </template>

            <!-- The board. -->
            <template v-else-if="panel === 'board'">
              <h3 class="m-0 mb-2 text-center text-base font-black">{{ hud.mode === 'plaza' ? t('games.cove.whoIsOnline') : t('games.cove.boardTitle') }}</h3>
              <p v-if="!isAuthenticated" class="m-0 text-center text-sm">{{ t('games.cove.signIn') }}</p>
              <p v-if="noteError" class="m-0 text-center text-sm text-[#c03a2a]">{{ noteError }}</p>
              <template v-if="hud.mode === 'plaza'">
                <ul class="m-0 grid list-none gap-1 p-0">
                  <li v-for="place in places.filter(p => p.room)" :key="place.name" class="flex items-center justify-between gap-2 rounded-lg bg-white px-2 py-1 text-sm">
                    <span>🟢 <b>{{ place.name }}</b> · {{ t(`games.cove.where.${whereIs(place)}`) }}</span>
                    <button type="button" class="rounded-lg border-2 border-[#5a4030] bg-[#8ad870] px-2 py-0.5 text-xs font-bold" @click="travel(place.name)">⛵ {{ t('games.cove.visit') }}</button>
                  </li>
                  <li v-if="!places.some(p => p.room)" class="text-center text-sm opacity-70">{{ t('games.cove.nobodyOnline') }}</li>
                </ul>
              </template>
              <template v-else>
                <div v-if="hud.mode === 'visit' && isAuthenticated" class="mb-2 flex gap-1">
                  <input v-model="noteText" maxlength="200" class="min-w-0 flex-1 rounded-lg border-2 border-[#c8b8a0] bg-white px-2 py-1 text-sm" :placeholder="t('games.cove.notePlaceholder')" data-cove-note @keydown.enter="postNote" />
                  <button type="button" class="rounded-lg border-2 border-[#5a4030] bg-[#8ad870] px-2 py-1 text-xs font-bold" @click="postNote">📌 {{ t('games.cove.pin') }}</button>
                </div>
                <ul class="m-0 grid list-none gap-1 p-0">
                  <li v-for="note in notes" :key="note.id" class="rounded-lg bg-white px-2 py-1 text-sm">
                    <b>{{ note.author }}:</b> {{ note.text }}
                    <button v-if="hud.mode === 'home' || note.author === currentUser" type="button" class="float-right text-xs opacity-60" :aria-label="t('games.cove.unpin')" @click="dropNote(note)">✕</button>
                  </li>
                  <li v-if="isAuthenticated && !notes.length" class="text-center text-sm opacity-70">{{ t('games.cove.noNotes') }}</li>
                </ul>
              </template>
            </template>

            <!-- Sailing: home, the plaza, others' villages. -->
            <template v-else-if="panel === 'travel'">
              <h3 class="m-0 mb-2 text-center text-base font-black">{{ t('games.cove.travelTitle') }}</h3>
              <div class="mb-2 flex flex-wrap justify-center gap-1.5">
                <button v-if="hud.mode !== 'home'" type="button" class="rounded-xl border-2 border-[#5a4030] bg-[#8ad870] px-3 py-1 text-sm font-bold shadow-[2px_2px_0_#5a4030]" data-cove-go="home" @click="travel('home')">🏡 {{ t('games.cove.goHome') }}</button>
                <button v-if="hud.mode !== 'plaza'" type="button" class="rounded-xl border-2 border-[#5a4030] bg-[#f8d870] px-3 py-1 text-sm font-bold shadow-[2px_2px_0_#5a4030]" data-cove-go="plaza" @click="travel('plaza')">⛲ {{ t('games.cove.goPlaza') }}</button>
              </div>
              <p v-if="!isAuthenticated" class="m-0 text-center text-sm">{{ t('games.cove.signIn') }}</p>
              <template v-else>
                <div class="mb-2 flex gap-1">
                  <input v-model="query" class="min-w-0 flex-1 rounded-lg border-2 border-[#c8b8a0] bg-white px-2 py-1 text-sm" :placeholder="t('games.cove.searchPlaceholder')" @keydown.enter="loadPlaces" />
                  <button type="button" class="rounded-lg border-2 border-[#5a4030] bg-white px-2 py-1 text-xs font-bold" @click="loadPlaces">🔎</button>
                </div>
                <p v-if="travelError" class="m-0 text-center text-sm text-[#c03a2a]">{{ travelError }}</p>
                <ul class="m-0 grid list-none gap-1 p-0" data-cove-places>
                  <li v-for="place in places" :key="place.name" class="flex items-center justify-between gap-2 rounded-lg bg-white px-2 py-1 text-sm">
                    <span>{{ place.room ? '🟢' : '⚪' }} <b>{{ place.name }}</b><span v-if="place.room" class="opacity-70"> · {{ t(`games.cove.where.${whereIs(place)}`) }}</span></span>
                    <button type="button" class="rounded-lg border-2 border-[#5a4030] bg-[#8ad870] px-2 py-0.5 text-xs font-bold" :data-cove-visit="place.name" @click="travel(place.name)">⛵ {{ t('games.cove.visit') }}</button>
                  </li>
                  <li v-if="!places.length && !travelError" class="text-center text-sm opacity-70">{{ t('games.cove.noPlaces') }}</li>
                </ul>
              </template>
            </template>

            <!-- The field book. -->
            <template v-else-if="panel === 'book'">
              <h3 class="m-0 mb-2 text-center text-base font-black">{{ t('games.cove.menu.book') }}</h3>
              <div v-for="(list, kind) in book" :key="kind" class="mb-2">
                <b class="text-xs tracking-wider uppercase">{{ t(`games.cove.bookKinds.${kind}`) }} · {{ list.filter(e => e.got).length }}/{{ list.length }}</b>
                <div class="mt-1 grid grid-cols-6 gap-1">
                  <div v-for="entry in list" :key="entry.id" class="grid aspect-square place-items-center rounded-lg border-2 text-xl" :class="entry.got ? 'border-[#c8b8a0] bg-white' : 'border-dashed border-[#d8c8b0] opacity-40 grayscale'" :aria-label="entry.got ? itemName(entry.id) : '?'">
                    <span :style="entry.got ? {} : { filter: 'brightness(0)' }">{{ iconOf(entry.id) }}</span>
                  </div>
                </div>
              </div>
            </template>

            <!-- Emotes. -->
            <template v-else-if="panel === 'emote'">
              <div class="grid grid-cols-4 gap-1.5">
                <button v-for="each in EMOTES" :key="each" type="button" class="grid place-items-center rounded-xl border-2 border-[#c8b8a0] bg-white p-1 text-2xl" :aria-label="t(`games.cove.emotes.${each}`)" :data-cove-emote="each" @click="doEmote(each)">
                  {{ EMOTE_ICON[each] }}<span class="text-[0.6rem] font-bold">{{ t(`games.cove.emotes.${each}`) }}</span>
                </button>
              </div>
            </template>

            <!-- Saying something. -->
            <template v-else-if="panel === 'chat'">
              <div class="mb-2 flex flex-wrap justify-center gap-1">
                <button v-for="each in QUICK" :key="each" type="button" class="rounded-full border-2 border-[#c8b8a0] bg-white px-2 py-0.5 text-xs font-bold" @click="say(t(`games.cove.quick.${each}`))">{{ t(`games.cove.quick.${each}`) }}</button>
              </div>
              <div class="flex gap-1">
                <input v-model="chatText" maxlength="80" class="min-w-0 flex-1 rounded-lg border-2 border-[#c8b8a0] bg-white px-2 py-1 text-sm" :placeholder="t('games.cove.chatPlaceholder')" data-cove-chat @keydown.enter="say(chatText)" />
                <button type="button" class="rounded-lg border-2 border-[#5a4030] bg-[#8ad870] px-2 py-1 text-xs font-bold" @click="say(chatText)">{{ t('games.cove.say') }}</button>
              </div>
              <p v-if="!isAuthenticated" class="m-0 mt-1 text-center text-xs opacity-70">{{ t('games.cove.aloneHint') }}</p>
            </template>
            <div v-if="panel && phase === 'play' && panel !== 'talk'" class="mt-2 text-center">
              <button type="button" class="rounded-lg border-2 border-[#c8b8a0] bg-white px-3 py-0.5 text-xs font-bold" data-cove-close @click="panel = ''">{{ t('games.cove.close') }}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <!-- The touch pad. -->
    <div v-if="touch && phase === 'play'" class="flex w-full max-w-[680px] items-end justify-between gap-3 px-1 pt-1 select-none" data-cove-pad>
      <div class="relative size-32 shrink-0 touch-none rounded-full border-2 border-foreground/40 bg-foreground/5" @pointerdown.prevent="stickDown" @pointermove="stickMove" @pointerup="stickUp" @pointercancel="stickUp">
        <span class="pointer-events-none absolute top-1/2 left-1/2 size-12 rounded-full border-2 border-foreground bg-primary/80" :style="{ transform: `translate(calc(-50% + ${stick.x * 40}px), calc(-50% + ${stick.y * 40}px))` }" />
      </div>
      <button
        type="button"
        class="h-20 w-24 touch-none rounded-2xl border-2 border-foreground bg-card text-sm font-black uppercase shadow-[3px_3px_0_var(--hard-shadow)]"
        data-cove-act
        @pointerdown.prevent="press('touch:act', 'act', true)"
        @pointerup="press('touch:act', 'act', false)"
        @pointercancel="press('touch:act', 'act', false)"
        @contextmenu.prevent
      >{{ actionLabel || t('games.cove.actions.act') }}</button>
    </div>
  </div>
</template>
