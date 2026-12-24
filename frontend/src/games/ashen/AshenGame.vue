<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuth } from '../../composables/useAuth'
import { notForGame, useTouchScreen } from '../controls'
import { lerp, lerpAngle, LiveLink, worldApi } from '../online/live'
import { camera, type Frame, project, Renderer, rgb, Scene } from '../poly/render'
import { useGamePaused, useGameSave, type GameProps } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { sfx, type SoundName } from '../retro/sound'
import { ARMOR_GUARD, CLOAKS, HAIRS, type Looks, MAT_ICON, MAX_PARTY, QUARRY, RECIPES, SKINS, TIERS, WEAPON_POWER, WEAPONS, type WeaponType, ZONES, type ZoneId } from './data'
import { buildFrame, fixedScene, groundMesh, type HunterView, lookOf, waterCells } from './draw'
import { Fx } from './fx'
import {
  actionOf, blow, buyPotion, canAfford, DT, forge, type HunterSave, maxLife, NEW_WEAPON, newHunterSave, newWorld, packBeasts, POTION_PRICE, POTIONS_MAX, rankOf, restock, rewardHunt, scaleParty, step, takeBeasts, takeWeapon,
  unlocked, unpackBeasts, type World,
} from './logic'
import { heightAt } from './world'

/**
 * Ashen Hunt: a dark online hunt. In Cinderhold, the hunters' town, take a hunt from the board,
 * forge weapons and armour from what the beasts leave, and stock potions; out in the Gallows Wood,
 * the Weeping Mire or the Cinder Rift, hunt the beast together with whoever joins. Signed in, the
 * hunter is kept on the server and every hunter online is met in town and on the hunts.
 */
const props = defineProps<GameProps>()
const HARM = { easy: 0.5, medium: 1, hard: 1.6 } as const
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const keeper = useGameSave<HunterSave>()
const { apiFetch, isAuthenticated } = useAuth()
const api = worldApi(apiFetch, 'ashen')
const link = new LiveLink<PeerState>(apiFetch)

type PeerState = { x: number; y: number; z: number; f: number; s: number; w: number; act: string; at: number; c: number; ch: number; wp: WeaponType; tr: number; ar: number; hp: number; mx: number; lk: Looks; say?: string; bs?: unknown }

const phase = ref<'loading' | 'create' | 'play'>('loading')
const world = shallowRef<World>()
const room = ref('')
const panel = ref<'' | 'board' | 'forge' | 'chest' | 'result' | 'chat'>('')
const hud = reactive({ hp: 100, max: 100, stam: 100, potions: 0, heal: 0, poison: false, marks: 0, action: '', zone: '' as ZoneId | '', time: 0, faints: 0, rank: 1, status: 'off', lock: '', lockHp: 0, lockRage: false, limping: false })
const banner = ref<{ text: string; until: number; big: boolean } | null>(null)
const failed = ref(false)
const version = ref(0)
let time = 0
let camExtra = 0
let shake = 0

// ── Starting ─────────────────────────────────────────────────────────────────

const draft = reactive({ looks: { skin: SKINS[1]!, hair: HAIRS[0]!, cloak: CLOAKS[0]!, hood: true } as Looks, weapon: 'blade' as WeaponType })

async function start() {
  let save: HunterSave | undefined
  if (isAuthenticated.value) {
    try {
      save = (await api.mine<HunterSave>())?.data
    } catch {
      /* The device's copy, if any. */
    }
  }
  save = save ?? (keeper.restored?.v === 1 ? keeper.restored : undefined)
  goTown(save ?? newHunterSave({ ...draft.looks }, draft.weapon))
  phase.value = save ? 'play' : 'create'
  if (save) shout(t('games.ashen.places.town'), 3, true)
}

function create() {
  const save = newHunterSave({ ...draft.looks }, draft.weapon)
  goTown(save)
  phase.value = 'play'
  world.value!.dirty = true
  void keep(true)
  shout(t('games.ashen.welcome'), 4)
}

function goTown(save: HunterSave) {
  world.value = Object.assign(newWorld(save), { harm: HARM[props.level] ?? 1 })
  room.value = isAuthenticated.value ? 'ashen:town' : ''
  link.join(phase.value === 'create' ? '' : room.value)
  sceneFor = ''
  panel.value = ''
}

function goHunt(zone: ZoneId, code: string) {
  const w = world.value!
  void keep(true)
  restock(w.save)
  const next = newWorld(w.save, zone, code)
  next.harm = HARM[props.level] ?? 1
  world.value = next
  room.value = isAuthenticated.value ? `ashen:h:${zone}:${code.toLowerCase()}` : ''
  link.join(room.value)
  sceneFor = ''
  panel.value = ''
  partySize = 1
  sfx('door')
  shout(t(`games.ashen.places.${zone}`), 3.5, true)
  window.setTimeout(() => world.value === next && shout(t('games.ashen.quarry', { beast: t(`games.ashen.beasts.${QUARRY[zone]}`) }), 3.5), 3600)
}

function newCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  return Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('')
}

// ── Keeping ──────────────────────────────────────────────────────────────────

let lastKept = 0
let keeping = false
async function keep(now = false) {
  const w = world.value
  if (!w || phase.value !== 'play' || !w.dirty) return
  if (!now && time - lastKept < 15) return
  lastKept = time
  w.dirty = false
  const save = JSON.parse(JSON.stringify(w.save)) as HunterSave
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

// ── The board: hunts to take or join ─────────────────────────────────────────

const openHunts = ref<{ zone: ZoneId; code: string; hunters: number }[]>([])
const inTown = ref(0)
const boardError = ref('')
async function openBoard() {
  panel.value = 'board'
  boardError.value = ''
  openHunts.value = []
  if (!isAuthenticated.value) return
  try {
    const { rooms } = await api.places()
    inTown.value = rooms['ashen:town'] ?? 0
    openHunts.value = Object.entries(rooms).flatMap(([key, hunters]) => {
      const [, kind, zone, code] = key.split(':')
      return kind === 'h' && ZONES.includes(zone as ZoneId) && code ? [{ zone: zone as ZoneId, code: code.toUpperCase(), hunters }] : []
    })
  } catch {
    boardError.value = t('games.ashen.offline')
  }
}

// ── Forge and chest ──────────────────────────────────────────────────────────

const save = computed(() => {
  void version.value
  return world.value?.save
})
function doForge(what: 'weapon' | 'armor') {
  if (forge(world.value!.save, what)) {
    world.value!.dirty = true
    version.value++
    sfx('power')
    shout(t('games.ashen.forged'))
  } else sfx('wrong')
}
function doTake(type: WeaponType) {
  if (takeWeapon(world.value!.save, type)) {
    world.value!.dirty = true
    version.value++
    sfx('item')
  } else sfx('wrong')
}
function doRestock() {
  restock(world.value!.save)
  world.value!.dirty = true
  version.value++
  sfx('item')
}
function doBuyPotion() {
  if (buyPotion(world.value!.save)) {
    world.value!.dirty = true
    version.value++
    sfx('coin')
  } else sfx('wrong')
}
const nextTier = (what: 'weapon' | 'armor') => {
  const s = save.value
  if (!s) return undefined
  const tier = (what === 'weapon' ? s.weapons[s.weapon] ?? 0 : s.armor) + 1
  return tier < TIERS.length ? tier : undefined
}

// ── Chat ─────────────────────────────────────────────────────────────────────

const chatText = ref('')
const said = reactive({ text: '', until: 0 })
function say(text: string) {
  const clean = text.trim().slice(0, 80)
  if (!clean) return
  said.text = clean
  said.until = time + 6
  chatText.value = ''
  panel.value = ''
}
const QUICK = ['ready', 'help', 'nice', 'potion', 'carve', 'go']

// ── Input ────────────────────────────────────────────────────────────────────

type Button = 'up' | 'down' | 'left' | 'right' | 'sprint' | 'light' | 'heavy' | 'roll' | 'drink' | 'act' | 'lock' | 'turnLeft' | 'turnRight'
const KEYS: Record<string, Button> = {
  arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right', w: 'up', s: 'down', a: 'left', d: 'right', shift: 'sprint', ' ': 'roll',
  j: 'light', k: 'heavy', f: 'drink', e: 'act', enter: 'act', l: 'lock', tab: 'lock', z: 'turnLeft', c: 'turnRight', q: 'turnLeft',
}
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
    if (key === 't') {
      event.preventDefault()
      panel.value = panel.value === 'chat' ? '' : 'chat'
      return
    }
    if (key === 'escape' && panel.value !== 'result') {
      panel.value = ''
      return
    }
  }
  const button = KEYS[key]
  if (!button) return
  event.preventDefault()
  if (event.type === 'keydown' && event.repeat) return
  press(`key:${key}`, button, event.type === 'keydown')
}
const letGo = () => holders.clear()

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
  if (!drag || event.pointerId !== drag.id || !world.value) return
  world.value.camYaw -= (event.clientX - drag.x) * 0.006
  drag.x = event.clientX
}
const dragUp = (event: PointerEvent) => drag?.id === event.pointerId && (drag = undefined)
const touched = reactive<Record<string, boolean>>({})
function tap(button: Button, on: boolean) {
  touched[button] = on
  press(`touch:${button}`, button, on)
}

// ── Each step ────────────────────────────────────────────────────────────────

const SOUND: Record<string, SoundName> = { dash: 'dash', swing: 'swing', whip: 'whip', hit: 'hit', heart: 'heart', hurt: 'hurt', fall: 'fall', secret: 'secret', kill: 'kill', boss: 'boss', power: 'power', item: 'item', boom: 'boom', win: 'win' }
const fx = new Fx()
const pops = ref<{ id: number; x: number; y: number; z: number; text: string; until: number; big: boolean; sx: number; sy: number }[]>([])
let popId = 0
let partySize = 1

function shout(text: string, seconds = 2.6, big = false) {
  banner.value = { text, until: time + seconds, big }
}

function others(): { name: string; x: number; z: number; hp: number }[] {
  return [...link.peers.values()].map(peer => ({ name: peer.name, x: peer.state.x, z: peer.state.z, hp: peer.state.hp }))
}

function tick() {
  const w = world.value
  if (!w) return
  time += DT
  if (banner.value && time > banner.value.until) banner.value = null
  const playing = phase.value === 'play' && (!panel.value || panel.value === 'result')
  const x = playing ? (held('right') ? 1 : 0) - (held('left') ? 1 : 0) + stick.x : 0
  const y = playing ? (held('down') ? 1 : 0) - (held('up') ? 1 : 0) + stick.y : 0
  w.camYaw -= ((held('turnRight') ? 1 : 0) - (held('turnLeft') ? 1 : 0)) * DT * 2.2
  // Online: the first hunter here runs the beasts; the rest take them from it.
  w.runs = !room.value || link.first || link.status !== 'on'
  w.others = others()
  if (!w.runs) {
    const runner = [...link.peers.values()].sort((a, b) => a.order - b.order)[0]
    if (runner?.state.bs) takeBeasts(w, unpackBeasts(runner.state.bs))
  } else if (w.zone && 1 + link.peers.size !== partySize) {
    partySize = 1 + link.peers.size
    scaleParty(w, partySize)
  }
  const go = (b: Button) => playing && fresh.has(b)
  step(w, { x, y, sprint: held('sprint'), light: go('light'), heavy: go('heavy'), heavyHeld: held('heavy'), roll: go('roll'), drink: go('drink'), act: go('act'), lock: go('lock') })
  fresh.clear()
  for (const event of w.events) {
    switch (event.k) {
      case 'sound':
        if (SOUND[event.s]) sfx(SOUND[event.s]!)
        break
      case 'hitFx':
        fx.hit(event.x, event.y, event.z, event.big)
        pops.value.push({ id: popId++, x: event.x, y: event.y + 0.5, z: event.z, text: String(event.dmg), until: time + 0.9, big: event.big || event.part === 'head', sx: 0, sy: 0 })
        if (pops.value.length > 14) pops.value.shift()
        shake = Math.max(shake, event.big ? 0.35 : 0.12)
        break
      case 'blow':
        link.send({ k: 'b', id: event.id, d: event.dmg, p: event.part, s: event.stun })
        break
      case 'hurt':
        shake = Math.max(shake, 0.6)
        break
      case 'quake': {
        const near = Math.max(0, 1 - Math.hypot(event.x - w.hunter.x, event.z - w.hunter.z) / 25)
        shake = Math.max(shake, near * event.power)
        fx.quake(event.x, event.z, heightAt(w.place, event.x, event.z), event.power)
        break
      }
      case 'roar':
        shake = Math.max(shake, 0.5)
        sfx('boom')
        break
      case 'break':
        shout(t(`games.ashen.broke.${event.part}`), 2.4)
        break
      case 'slain':
        if (event.kind !== 'gnasher') {
          rewardHunt(w)
          version.value++
        }
        break
      case 'won':
        shout(t('games.ashen.huntWon'), 5, true)
        version.value++
        void keep(true)
        window.setTimeout(() => world.value === w && w.hunt.state === 'won' && (panel.value = 'result'), 30000)
        break
      case 'failed':
        panel.value = 'result'
        sfx('lose')
        break
      case 'faint':
        shout(t('games.ashen.fainted', { n: w.hunter.faints }), 3)
        break
      case 'carved':
        version.value++
        shout(t('games.ashen.carvedOne', { item: t(`games.ashen.mats.${event.id}`) }), 2)
        break
      case 'open':
        if (event.what === 'board' || event.what === 'gate') void openBoard()
        else panel.value = event.what
        sfx('open')
        break
    }
  }
  // The others' blows on the beasts this browser runs.
  for (const { data } of link.take()) {
    const event = data as { k: string; id?: number; d?: number; p?: 'head' | 'body' | 'tail'; s?: number }
    if (event.k !== 'b' || !w.runs) continue
    const beast = w.beasts.find(each => each.id === event.id)
    if (beast && typeof event.d === 'number' && event.d > 0 && event.d < 400) blow(w, beast, event.d, event.p ?? 'body', Math.min(60, event.s ?? 0))
  }
  link.tick(DT, () => stateOf(w))
  fx.beasts(w, DT)
  fx.weather(w, DT)
  fx.step(DT)
  shake *= Math.exp(-DT * 5)
  pops.value = pops.value.filter(pop => pop.until > time)
  const h = w.hunter
  const locked = w.lock !== undefined ? w.beasts.find(beast => beast.id === w.lock) : undefined
  const quarry = w.zone ? w.beasts.find(beast => beast.kind === QUARRY[w.zone!]) : undefined
  Object.assign(hud, {
    hp: Math.max(0, h.hp), max: h.max, stam: h.stam, potions: w.save.potions, heal: h.heal, poison: h.poison > 0, marks: w.save.marks, action: actionOf(w) ?? '', zone: w.zone ?? '', time: w.hunt.started,
    faints: h.faints, rank: rankOf(w.save), status: link.status, lock: locked ? locked.kind : '', lockHp: locked ? locked.hp / locked.max : 0, lockRage: !!locked?.rage, limping: !!quarry && quarry.act !== 'dead' && quarry.hp < quarry.max * 0.22,
  })
  void keep()
}

function stateOf(w: World): PeerState {
  const h = w.hunter
  const r = (n: number) => Math.round(n * 100) / 100
  return {
    x: r(h.x), y: r(h.y), z: r(h.z), f: r(h.face), s: r(h.speed), w: r(h.walk), act: h.act, at: r(h.actT), c: h.combo, ch: r(h.charge), wp: w.save.weapon, tr: w.save.weapons[w.save.weapon] ?? 0, ar: w.save.armor,
    hp: Math.round(Math.max(0, h.hp)), mx: h.max, lk: w.save.looks, say: said.until > time ? said.text : undefined, bs: w.zone && w.runs ? packBeasts(w.beasts) : undefined,
  }
}

function backToTown() {
  goTown(world.value!.save)
  sfx('door')
  shout(t('games.ashen.places.town'), 3, true)
}

// ── Drawing ──────────────────────────────────────────────────────────────────

const stage = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
let renderer: Renderer | undefined
const frame: Frame = { solid: new Scene(4096), see: new Scene(4096) }
let sceneFor = ''
let water: [number, number][] = []
const tags = ref<{ name: string; x: number; y: number; hp: number; say?: string }[]>([])
const party = ref<{ name: string; hp: number }[]>([])
const mySay = ref<{ x: number; y: number; text: string } | null>(null)

function views(): HunterView[] {
  const out: HunterView[] = []
  for (const peer of link.peers.values()) {
    const s = peer.state
    const b = peer.before
    const k = link.blend(peer)
    out.push({
      name: peer.name, x: lerp(b.x, s.x, k), y: lerp(b.y, s.y, k), z: lerp(b.z, s.z, k), face: lerpAngle(b.f, s.f, k), looks: s.lk,
      pose: { walk: lerp(b.w, s.w, k), speed: s.s, act: s.act, actT: s.at + (time - peer.at) * 0, combo: s.c, charge: s.ch, weapon: s.wp, tier: s.tr, armor: s.ar, time },
    })
  }
  return out
}

function render() {
  const w = world.value
  if (!renderer || !canvas.value || !w) return
  if (sceneFor !== w.place.id) {
    sceneFor = w.place.id
    renderer.setGround(groundMesh(w.place))
    renderer.setFixed(fixedScene(w.place))
    water = waterCells(w.place)
  }
  const others = views()
  buildFrame(w, frame, others, water, time, (_solid, see) => fx.draw(see))
  const h = w.hunter
  const aspect = canvas.value.width / canvas.value.height
  const locked = w.lock !== undefined ? w.beasts.find(beast => beast.id === w.lock) : undefined
  const yaw = w.camYaw + camExtra
  const pitch = locked ? 0.36 : 0.3
  const dist = (locked ? 9.5 : 7.2) + (w.hunt.state === 'none' ? 0.5 : 0)
  const at: [number, number, number] = locked
    ? [h.x + (locked.x - h.x) * 0.3, h.y + 1.7, h.z + (locked.z - h.z) * 0.3]
    : [h.x, h.y + 1.6, h.z]
  const eye: [number, number, number] = [at[0] - Math.sin(yaw) * Math.cos(pitch) * dist, at[1] + Math.sin(pitch) * dist, at[2] - Math.cos(yaw) * Math.cos(pitch) * dist]
  eye[1] = Math.max(eye[1], heightAt(w.place, eye[0], eye[2]) + 0.8)
  const s = shake * 0.3
  eye[0] += Math.sin(time * 41) * s
  eye[1] += Math.sin(time * 37 + 1) * s
  const matrix = camera(eye, at, aspect, 1.0, [0, 1, 0], 0.3, 260)
  const glows = w.beasts.filter(beast => beast.act !== 'dead' && beast.kind !== 'gnasher').map(beast => ({ x: beast.x, y: heightAt(w.place, beast.x, beast.z) + 3, z: beast.z, reach: beast.kind === 'ashmaw' ? 10 : 6, color: rgb(beast.kind === 'ashmaw' ? '#ff6a20' : beast.kind === 'mirewyrm' ? '#6aa82a' : '#8a3a1a') }))
  renderer.draw(matrix, eye, frame, lookOf(w, time, glows))
  // Names and life over the others; damage numbers.
  tags.value = others.flatMap(other => {
    const p = project(matrix, [other.x, other.y + 2.15, other.z], 100, 100)
    const peer = link.peers.get(other.name)
    return p ? [{ name: other.name, x: p.x, y: p.y, hp: peer ? peer.state.hp / Math.max(1, peer.state.mx) : 1, say: peer?.state.say }] : []
  })
  party.value = [...link.peers.values()].map(peer => ({ name: peer.name, hp: peer.state.hp / Math.max(1, peer.state.mx) }))
  for (const pop of pops.value) {
    const rise = (0.9 - (pop.until - time)) * 1.4
    const p = project(matrix, [pop.x, pop.y + rise, pop.z], 100, 100)
    if (p) {
      pop.sx = p.x
      pop.sy = p.y
    }
  }
  const mine = said.until > time ? project(matrix, [h.x, h.y + 2.15, h.z], 100, 100) : undefined
  mySay.value = mine ? { x: mine.x, y: mine.y, text: said.text } : null
}

useFixedLoop(tick, render, paused)

function fit() {
  const holder = stage.value
  const element = canvas.value
  if (!holder || !element) return
  const area = holder.closest<HTMLElement>('[data-game-area]')
  const reserve = touch.value ? 190 : 34
  const roomFor = Math.max(300, (area?.clientHeight || window.innerHeight * 0.8) - reserve)
  const width = holder.parentElement!.clientWidth
  const height = Math.min(roomFor, Math.max(300, width * 0.6))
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

// ── What the screen shows ────────────────────────────────────────────────────

const clockText = computed(() => {
  const s = Math.floor(hud.time)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})
const actionLabel = computed(() => (hud.action ? t(`games.ashen.actions.${hud.action}`) : ''))
const matsList = computed(() => Object.entries(save.value?.mats ?? {}).filter(([, n]) => n > 0))
const hunt = computed(() => {
  void version.value
  return world.value?.hunt
})
const BUTTONS: { button: Button; key: string; big?: boolean }[] = [
  { button: 'lock', key: 'lock' }, { button: 'drink', key: 'drink' }, { button: 'act', key: 'act' },
  { button: 'roll', key: 'roll', big: true }, { button: 'heavy', key: 'heavy', big: true }, { button: 'light', key: 'light', big: true },
]
</script>

<template>
  <div class="grid w-full justify-items-center gap-1" data-ashen>
    <div class="w-full">
      <div
        ref="stage"
        class="relative mx-auto w-full touch-none overflow-hidden border-2 border-foreground bg-black shadow-[4px_4px_0_var(--hard-shadow)] select-none"
        data-ashen-stage
        @contextmenu.prevent
        @pointerdown="dragDown"
        @pointermove="dragMove"
        @pointerup="dragUp"
        @pointercancel="dragUp"
      >
        <canvas ref="canvas" class="absolute inset-0 block h-full w-full" :aria-label="t('games.ashen.name')" data-ashen-screen />
        <p v-if="failed" class="absolute inset-0 m-0 grid place-items-center p-6 text-center text-sm text-white">{{ t('games.ashen.noWebgl') }}</p>
        <!-- A dark vignette, red when hurt badly. -->
        <div class="pointer-events-none absolute inset-0" :style="{ background: `radial-gradient(ellipse at center, transparent 55%, ${hud.hp < hud.max * 0.3 && phase === 'play' ? 'rgba(120,0,0,.55)' : 'rgba(0,0,0,.6)'} 100%)` }" />

        <!-- Names over the other hunters. -->
        <div v-for="tag in tags" :key="tag.name" class="pointer-events-none absolute -translate-x-1/2 -translate-y-full text-center" :style="{ left: `${tag.x}%`, top: `${tag.y}%` }" data-ashen-tag>
          <div v-if="tag.say" class="mb-1 max-w-[12rem] border border-[#8a7a5a] bg-[#14110e]/90 px-2 py-0.5 text-xs text-[#e8dcc0]">{{ tag.say }}</div>
          <span class="block font-serif text-[0.7rem] font-bold tracking-wide text-[#e8dcc0] [text-shadow:1px_1px_0_#000]">{{ tag.name }}</span>
          <span class="mx-auto block h-1 w-12 bg-black/70"><span class="block h-full bg-[#a8241a]" :style="{ width: `${tag.hp * 100}%` }" /></span>
        </div>
        <div v-if="mySay" class="pointer-events-none absolute max-w-[12rem] -translate-x-1/2 -translate-y-full border border-[#8a7a5a] bg-[#14110e]/90 px-2 py-0.5 text-xs text-[#e8dcc0]" :style="{ left: `${mySay.x}%`, top: `${mySay.y}%` }">{{ mySay.text }}</div>
        <span v-for="pop in pops" :key="pop.id" class="pointer-events-none absolute -translate-x-1/2 font-serif font-black [text-shadow:1px_1px_0_#000,0_0_6px_#000]" :class="pop.big ? 'text-xl text-[#ffb040]' : 'text-sm text-[#f0e0c8]'" :style="{ left: `${pop.sx}%`, top: `${pop.sy}%` }">{{ pop.text }}</span>

        <!-- Life, stamina, potions; the party; the hunt's clock. -->
        <div v-if="phase === 'play'" class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 font-serif text-[#e8dcc0] [text-shadow:1px_1px_0_#000]">
          <div class="grid w-[min(46vw,15rem)] gap-1">
            <div class="relative h-3.5 border border-[#6a5a40] bg-black/70" data-ashen-life>
              <span class="absolute inset-y-0 left-0 bg-[#3a8a3a]/60" :style="{ width: `${Math.min(100, ((hud.hp + hud.heal) / hud.max) * 100)}%` }" />
              <span class="absolute inset-y-0 left-0" :class="hud.poison ? 'bg-[#6a2a8a]' : 'bg-[#a8241a]'" :style="{ width: `${(hud.hp / hud.max) * 100}%` }" />
            </div>
            <div class="h-2 border border-[#6a5a40] bg-black/70" data-ashen-stamina><span class="block h-full bg-[#d8a838]" :style="{ width: `${hud.stam}%` }" /></div>
            <div class="flex items-center gap-2 text-xs font-bold">
              <span data-ashen-potions>🧪 {{ hud.potions }}</span>
              <span>⚔ {{ t(`games.ashen.weapons.${save?.weapon ?? 'blade'}`) }} · {{ t(`games.ashen.tiers.${TIERS[save?.weapons[save.weapon] ?? 0]}`) }}</span>
            </div>
            <div v-for="member in party" :key="member.name" class="flex items-center gap-1 text-[0.65rem]">
              <span class="w-20 truncate">{{ member.name }}</span>
              <span class="h-1.5 flex-1 border border-[#6a5a40] bg-black/70"><span class="block h-full bg-[#a8241a]" :style="{ width: `${member.hp * 100}%` }" /></span>
            </div>
          </div>
          <div class="grid justify-items-end gap-0.5 text-right text-xs font-bold">
            <span v-if="hud.zone" data-ashen-clock>⌛ {{ clockText }} · ☠ {{ hud.faints }}/3</span>
            <span v-else>⚜ {{ t('games.ashen.rank', { n: hud.rank }) }} · {{ hud.marks.toLocaleString() }} {{ t('games.ashen.marks') }}</span>
            <span v-if="hud.status === 'on'">👥 {{ party.length + 1 }}</span>
            <span v-else-if="hud.status === 'lost'">{{ t('games.ashen.reconnecting') }}</span>
            <span v-if="hud.limping" class="text-[#ffb040]">{{ t('games.ashen.limping') }}</span>
          </div>
        </div>
        <!-- The beast locked on. -->
        <div v-if="hud.lock" class="pointer-events-none absolute top-14 left-1/2 w-[min(60vw,20rem)] -translate-x-1/2 text-center font-serif text-[#e8dcc0] [text-shadow:1px_1px_0_#000]" data-ashen-lock>
          <span class="text-sm font-black tracking-[0.2em] uppercase" :class="hud.lockRage ? 'text-[#ff5a3a]' : ''">{{ t(`games.ashen.beasts.${hud.lock}`) }}</span>
          <span class="mt-0.5 block h-1.5 border border-[#6a5a40] bg-black/70"><span class="block h-full bg-[#8a1a12]" :style="{ width: `${hud.lockHp * 100}%` }" /></span>
        </div>

        <Transition enter-from-class="opacity-0 scale-110" leave-to-class="opacity-0" enter-active-class="transition duration-500" leave-active-class="transition duration-700">
          <div v-if="banner" :key="banner.text" class="pointer-events-none absolute inset-x-4 top-[24%] text-center font-serif font-black text-[#e8dcc0] [text-shadow:2px_2px_0_#000,0_0_14px_#000]" :class="banner.big ? 'text-2xl tracking-[0.3em] uppercase sm:text-3xl' : 'text-base sm:text-lg'" data-ashen-banner>
            <span v-if="banner.big" class="mx-auto mb-1 block h-px w-32 bg-[#a8241a]" />{{ banner.text }}<span v-if="banner.big" class="mx-auto mt-1 block h-px w-32 bg-[#a8241a]" />
          </div>
        </Transition>
        <div v-if="!touch && hud.action && !panel && phase === 'play'" class="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 border border-[#8a7a5a] bg-[#14110e]/90 px-3 py-0.5 font-serif text-xs font-bold text-[#e8dcc0]" data-ashen-action>E · {{ actionLabel }}</div>
        <button v-if="phase === 'play' && !panel" type="button" class="absolute right-2 bottom-2 border border-[#8a7a5a] bg-[#14110e]/80 px-2 py-1 font-serif text-xs text-[#e8dcc0]" @click="panel = 'chat'">💬</button>
        <button v-if="phase === 'play' && hud.zone && !panel && hunt?.state === 'won'" type="button" class="absolute bottom-2 left-2 border border-[#8a7a5a] bg-[#3a1a14]/90 px-3 py-1 font-serif text-xs font-bold text-[#e8dcc0]" data-ashen-return @click="panel = 'result'">{{ t('games.ashen.returnNow') }}</button>

        <!-- Panels. -->
        <div v-if="panel || phase !== 'play'" class="absolute inset-x-2 top-10 bottom-10 flex items-start justify-center overflow-hidden sm:inset-x-10">
          <div class="max-h-full w-full max-w-xl overflow-y-auto border-2 border-[#6a5a40] bg-[#14110e]/95 p-3 font-serif text-[#e8dcc0] shadow-[4px_4px_0_#000]" data-ashen-panel>
            <p v-if="phase === 'loading'" class="m-0 p-4 text-center">{{ t('games.ashen.loading') }}</p>

            <template v-else-if="phase === 'create'">
              <h3 class="m-0 mb-1 text-center text-lg font-black tracking-widest uppercase">{{ t('games.ashen.createTitle') }}</h3>
              <p class="m-0 mb-3 text-center text-sm opacity-80">{{ t('games.ashen.createHint') }}</p>
              <div v-for="(list, key) in { skin: SKINS, hair: HAIRS, cloak: CLOAKS }" :key="key" class="mb-2 flex flex-wrap items-center justify-center gap-1">
                <span class="w-16 text-xs">{{ t(`games.ashen.look.${key}`) }}</span>
                <button v-for="color in list" :key="color" type="button" class="size-6 border-2" :class="draft.looks[key] === color ? 'border-[#e8dcc0]' : 'border-[#3a3028]'" :style="{ background: color }" :aria-label="color" @click="draft.looks[key] = color" />
              </div>
              <label class="mb-3 flex items-center justify-center gap-2 text-sm"><input v-model="draft.looks.hood" type="checkbox" /> {{ t('games.ashen.look.hood') }}</label>
              <div class="mb-3 grid grid-cols-3 gap-1.5">
                <button v-for="type in WEAPONS" :key="type" type="button" class="border-2 p-2 text-left text-xs" :class="draft.weapon === type ? 'border-[#d8a838] bg-[#2a2018]' : 'border-[#3a3028]'" :data-ashen-weapon="type" @click="draft.weapon = type">
                  <b class="block text-sm">{{ t(`games.ashen.weapons.${type}`) }}</b>{{ t(`games.ashen.weaponHint.${type}`) }}
                </button>
              </div>
              <div class="text-center"><button type="button" class="border-2 border-[#a8241a] bg-[#3a1a14] px-4 py-1.5 font-black tracking-widest uppercase" data-ashen-create @click="create">{{ t('games.ashen.begin') }}</button></div>
              <p v-if="!isAuthenticated" class="m-0 mt-2 text-center text-xs opacity-70">{{ t('games.ashen.guestHint') }}</p>
            </template>

            <!-- The board: hunts. -->
            <template v-else-if="panel === 'board'">
              <h3 class="m-0 mb-2 text-center text-base font-black tracking-widest uppercase">{{ t('games.ashen.boardTitle') }}</h3>
              <div class="grid gap-1.5">
                <div v-for="zone in ZONES" :key="zone" class="flex items-center justify-between gap-2 border border-[#3a3028] p-2 text-sm" :class="save && !unlocked(save, zone) ? 'opacity-40' : ''">
                  <span><b>{{ t(`games.ashen.beasts.${QUARRY[zone]}`) }}</b> · {{ t(`games.ashen.places.${zone}`) }}<br /><span class="text-xs opacity-75">{{ save && unlocked(save, zone) ? t(`games.ashen.huntHint.${zone}`) : t('games.ashen.locked') }}</span></span>
                  <button type="button" class="shrink-0 border-2 border-[#a8241a] bg-[#3a1a14] px-2 py-1 text-xs font-bold disabled:opacity-40" :disabled="!save || !unlocked(save, zone)" :data-ashen-hunt="zone" @click="goHunt(zone, newCode())">{{ isAuthenticated ? t('games.ashen.post') : t('games.ashen.depart') }}</button>
                </div>
              </div>
              <template v-if="isAuthenticated">
                <h4 class="m-0 mt-3 mb-1 text-sm font-black tracking-wider uppercase">{{ t('games.ashen.openHunts') }}</h4>
                <p v-if="boardError" class="m-0 text-sm text-[#ff6a4a]">{{ boardError }}</p>
                <ul class="m-0 grid list-none gap-1 p-0">
                  <li v-for="each in openHunts" :key="each.code + each.zone" class="flex items-center justify-between gap-2 border border-[#3a3028] px-2 py-1 text-sm">
                    <span>{{ t(`games.ashen.beasts.${QUARRY[each.zone]}`) }} · {{ each.code }} · 👥 {{ each.hunters }}/{{ MAX_PARTY }}</span>
                    <button type="button" class="border-2 border-[#d8a838] px-2 py-0.5 text-xs font-bold disabled:opacity-40" :disabled="each.hunters >= MAX_PARTY || !save || !unlocked(save, each.zone)" @click="goHunt(each.zone, each.code)">{{ t('games.ashen.join') }}</button>
                  </li>
                  <li v-if="!openHunts.length && !boardError" class="text-center text-sm opacity-70">{{ t('games.ashen.noHunts') }}</li>
                </ul>
                <p class="m-0 mt-2 text-center text-xs opacity-70">{{ t('games.ashen.inTown', { n: inTown }) }}</p>
              </template>
              <p v-else class="m-0 mt-2 text-center text-xs opacity-70">{{ t('games.ashen.signIn') }}</p>
            </template>

            <!-- The forge. -->
            <template v-else-if="panel === 'forge' && save">
              <h3 class="m-0 mb-1 text-center text-base font-black tracking-widest uppercase">{{ t('games.ashen.forgeTitle') }}</h3>
              <p class="m-0 mb-2 text-center text-sm italic opacity-80">{{ t('games.ashen.forgeHello') }}</p>
              <div class="mb-2 grid grid-cols-3 gap-1">
                <button v-for="type in WEAPONS" :key="type" type="button" class="border-2 p-1.5 text-xs" :class="save.weapon === type ? 'border-[#d8a838] bg-[#2a2018]' : 'border-[#3a3028]'" @click="doTake(type)">
                  <b class="block">{{ t(`games.ashen.weapons.${type}`) }}</b>
                  <span v-if="save.weapons[type] !== undefined">{{ t(`games.ashen.tiers.${TIERS[save.weapons[type]!]}`) }}</span>
                  <span v-else>{{ NEW_WEAPON }} {{ t('games.ashen.marks') }}</span>
                </button>
              </div>
              <div v-for="what in (['weapon', 'armor'] as const)" :key="what" class="mb-2 border border-[#3a3028] p-2 text-sm">
                <b>{{ t(`games.ashen.forge.${what}`) }}:</b>
                {{ t(`games.ashen.tiers.${TIERS[what === 'weapon' ? save.weapons[save.weapon] ?? 0 : save.armor]}`) }}
                <span class="text-xs opacity-75">({{ what === 'weapon' ? `×${WEAPON_POWER[save.weapons[save.weapon] ?? 0]}` : `−${Math.round(ARMOR_GUARD[save.armor]! * 100)}% · ${maxLife(save)} ♥` }})</span>
                <div v-if="nextTier(what) !== undefined" class="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  <span>→ {{ t(`games.ashen.tiers.${TIERS[nextTier(what)!]}`) }}:</span>
                  <span v-for="(n, id) in RECIPES[nextTier(what)!]!.mats" :key="id" :class="(save.mats[id] ?? 0) >= n ? '' : 'text-[#ff6a4a]'">{{ MAT_ICON[id] }} {{ t(`games.ashen.mats.${id}`) }} {{ save.mats[id] ?? 0 }}/{{ n }}</span>
                  <span :class="save.marks >= RECIPES[nextTier(what)!]!.marks ? '' : 'text-[#ff6a4a]'">{{ RECIPES[nextTier(what)!]!.marks }} {{ t('games.ashen.marks') }}</span>
                  <button type="button" class="border-2 border-[#d8a838] px-2 py-0.5 font-bold disabled:opacity-40" :disabled="!canAfford(save, nextTier(what)!)" :data-ashen-forge="what" @click="doForge(what)">{{ t('games.ashen.forgeIt') }}</button>
                </div>
                <div v-else class="mt-1 text-xs opacity-70">{{ t('games.ashen.finest') }}</div>
              </div>
            </template>

            <!-- The chest. -->
            <template v-else-if="panel === 'chest' && save">
              <h3 class="m-0 mb-2 text-center text-base font-black tracking-widest uppercase">{{ t('games.ashen.chestTitle') }}</h3>
              <div class="mb-2 flex flex-wrap items-center justify-center gap-2 text-sm">
                <span>🧪 {{ save.potions }}/{{ POTIONS_MAX }}</span>
                <button type="button" class="border-2 border-[#3a8a3a] px-2 py-0.5 text-xs font-bold" @click="doRestock">{{ t('games.ashen.restock') }}</button>
                <button type="button" class="border-2 border-[#d8a838] px-2 py-0.5 text-xs font-bold disabled:opacity-40" :disabled="save.potions >= POTIONS_MAX || save.marks < POTION_PRICE" @click="doBuyPotion">{{ t('games.ashen.buyPotion', { price: POTION_PRICE }) }}</button>
              </div>
              <div class="grid grid-cols-2 gap-1 sm:grid-cols-3">
                <span v-for="[id, n] in matsList" :key="id" class="border border-[#3a3028] px-2 py-1 text-xs">{{ MAT_ICON[id] }} {{ t(`games.ashen.mats.${id}`) }} × {{ n }}</span>
                <span v-if="!matsList.length" class="col-span-full text-center text-sm opacity-70">{{ t('games.ashen.noMats') }}</span>
              </div>
              <p class="m-0 mt-2 text-center text-xs opacity-75">{{ t('games.ashen.trophies') }}: <template v-for="kind in (['gorehorn', 'mirewyrm', 'ashmaw'] as const)" :key="kind">{{ t(`games.ashen.beasts.${kind}`) }} × {{ save.kills[kind] ?? 0 }} · </template></p>
            </template>

            <!-- The end of a hunt. -->
            <template v-else-if="panel === 'result' && hunt">
              <h3 class="m-0 mb-2 text-center text-xl font-black tracking-[0.3em] uppercase" :class="hunt.state === 'won' ? 'text-[#d8a838]' : 'text-[#a8241a]'">{{ hunt.state === 'won' ? t('games.ashen.huntWon') : t('games.ashen.huntFailed') }}</h3>
              <template v-if="hunt.state === 'won'">
                <p class="m-0 mb-1 text-center text-sm">{{ hunt.marks }} {{ t('games.ashen.marks') }}</p>
                <div class="mb-2 flex flex-wrap justify-center gap-1">
                  <span v-for="(n, id) in hunt.reward" :key="id" class="border border-[#3a3028] px-2 py-0.5 text-xs">{{ MAT_ICON[id] }} {{ t(`games.ashen.mats.${id}`) }} × {{ n }}</span>
                </div>
              </template>
              <p v-else class="m-0 mb-2 text-center text-sm opacity-80">{{ t('games.ashen.failedHint') }}</p>
              <div class="text-center"><button type="button" class="border-2 border-[#a8241a] bg-[#3a1a14] px-4 py-1.5 font-black tracking-widest uppercase" data-ashen-back @click="backToTown">{{ t('games.ashen.toTown') }}</button></div>
            </template>

            <template v-else-if="panel === 'chat'">
              <div class="mb-2 flex flex-wrap justify-center gap-1">
                <button v-for="each in QUICK" :key="each" type="button" class="border border-[#6a5a40] px-2 py-0.5 text-xs" @click="say(t(`games.ashen.quick.${each}`))">{{ t(`games.ashen.quick.${each}`) }}</button>
              </div>
              <div class="flex gap-1">
                <input v-model="chatText" maxlength="80" class="min-w-0 flex-1 border border-[#6a5a40] bg-black px-2 py-1 text-sm text-[#e8dcc0]" :placeholder="t('games.ashen.chatPlaceholder')" @keydown.enter="say(chatText)" />
                <button type="button" class="border-2 border-[#d8a838] px-2 py-1 text-xs font-bold" @click="say(chatText)">{{ t('games.ashen.say') }}</button>
              </div>
            </template>
            <div v-if="panel && panel !== 'result' && phase === 'play'" class="mt-2 text-center">
              <button type="button" class="border border-[#6a5a40] px-3 py-0.5 text-xs" data-ashen-close @click="panel = ''">{{ t('games.ashen.close') }}</button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <div v-if="touch && phase === 'play'" class="flex w-full max-w-[680px] items-end justify-between gap-3 px-1 pt-1 select-none" data-ashen-pad>
      <div class="relative size-32 shrink-0 touch-none rounded-full border-2 border-foreground/40 bg-foreground/5" @pointerdown.prevent="stickDown" @pointermove="stickMove" @pointerup="stickUp" @pointercancel="stickUp">
        <span class="pointer-events-none absolute top-1/2 left-1/2 size-12 rounded-full border-2 border-foreground bg-primary/80" :style="{ transform: `translate(calc(-50% + ${stick.x * 40}px), calc(-50% + ${stick.y * 40}px))` }" />
      </div>
      <div class="grid grid-cols-3 items-end gap-1.5">
        <button
          v-for="each in BUTTONS"
          :key="each.button"
          type="button"
          class="touch-none border-2 border-foreground bg-card px-0.5 text-[0.6rem] leading-tight font-black uppercase shadow-[3px_3px_0_var(--hard-shadow)]"
          :class="[each.big ? 'h-14 w-16' : 'h-10 w-16', touched[each.button] ? 'translate-y-0.5 bg-primary! shadow-none' : '']"
          :data-ashen-button="each.button"
          @pointerdown.prevent="tap(each.button, true)"
          @pointerup="tap(each.button, false)"
          @pointercancel="tap(each.button, false)"
          @pointerleave="tap(each.button, false)"
          @contextmenu.prevent
        >{{ each.button === 'act' && actionLabel ? actionLabel : t(`games.ashen.buttons.${each.key}`) }}</button>
      </div>
    </div>
  </div>
</template>
