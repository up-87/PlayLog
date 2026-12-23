<script setup lang="ts">
import { sfx } from '../audio'
import { vTooltip } from '@/directives/tooltip'
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { notForGame, useTouchScreen } from '../controls'
import { useGamePaused, type GameProps, type GameResult, gameSwitch, setGameSwitch } from '../registry'
import { cameraHeight, cityScene, GIVER_COLORS, GUN_COLORS, lightAt, movingBoxes, SHOP_COLOR } from './draw'
import { Boxes, camera, Renderer } from './engine'
import { ARMED, BREATH, hourOf, buy, trainCars, GUNS, NO_CONTROLS, WEAPONS, type Weapon, newCity, objective, PLAYER_HP, playerAt, playerCar, speedOf, starsOf, step, type CityEvent, type Controls, type Giver, type MissionKind } from './sim'
import { type Gun, BLOCKS, exits, HILL, node, PIER, PITCH, ROAD, SAND, SIZE, TILE, TILES, URBAN, WATER } from './world'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t, tm, rt } = useI18n()

const city = newCity(props.seed, props.level)
const stage = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const map = ref<HTMLCanvasElement | null>(null)
const failed = ref(false)

/** What the overlays show, copied from the city each frame. */
const hud = reactive({ weapon: 'fists' as Weapon, rounds: 0, shop: false, breath: BREATH, hp: PLAYER_HP, lives: city.lives, cash: city.cash, stars: 0, inCar: false, armed: false, out: '' as '' | 'ko' | 'arrested', done: 0, goal: city.rules.goal, objective: objective(city), mph: 0 })
/** A job just taken: who gave it and what it is, for a few seconds. */
const briefing = ref<{ giver: Giver; mission: MissionKind; reward: number } | null>(null)
/** A word or two over the street, as something happens (a job done, cash picked up). */
/** A line someone says, in a bubble over the player. */
const bubble = ref<{ id: number; who: string; text: string; color: string } | null>(null)
let bubbleId = 0
/** Says one of the lines under games.city.quips.[key], at random, in a bubble for a few seconds. */
function say(key: string, who = '', color = '#ffffff', values: Record<string, string | number> = {}) {
  const lines = tm(`games.city.quips.${key}`) as unknown
  if (!Array.isArray(lines) || !lines.length) return
  const line = rt(lines[Math.floor(Math.random() * lines.length)], values)
  const id = ++bubbleId
  bubble.value = { id, who, text: line, color }
  window.setTimeout(() => { if (bubble.value?.id === id) bubble.value = null }, Math.max(2600, line.length * 70))
}
const flashes = ref<{ id: number; text: string; big: boolean; color: string }[]>([])
let flashId = 0

const goalText = computed(() => {
  const { key, values } = hud.objective
  const gang = 'gang' in values ? t(`games.city.gangs.${values.gang}`) : ''
  return t(`games.city.goal.${key}`, { ...values, gang })
})

// ── Input ───────────────────────────────────────────────────────────────────

const held = new Set<string>()
let enterPressed = false
const UP = ['ArrowUp', 'w', 'W']
const DOWN = ['ArrowDown', 's', 'S']
const LEFT = ['ArrowLeft', 'a', 'A']
const RIGHT = ['ArrowRight', 'd', 'D']
const ENTER = ['e', 'E', 'Enter']
const FIRE = ['f', 'F']
const SWAP = ['q', 'Q']
const CAMERA_KEYS = ['c', 'C']
const GAME_KEYS = new Set([...UP, ...DOWN, ...LEFT, ...RIGHT, ...ENTER, ...FIRE, ...SWAP, ...CAMERA_KEYS, ' ', 'Shift', '1', '2', '3'])
let jumpPressed = false
let swapPressed = false
/** The weapon in hand shown: a tap or Q goes to the next one. */
function pressSwap() {
  swapPressed = true
}
/** Buying in the gun shop, by a tap on its card or 1, 2, 3. */
function shopBuy(gun: Gun) {
  if (buy(city, gun)) copyHud()
}
const SPEAKER_COLORS: Record<string, string> = { 0: GIVER_COLORS[0], 1: GIVER_COLORS[1], 2: GIVER_COLORS[2], you: '#ffd60a', cop: '#4a8bff', civ: '#ffffff', mark: '#ff6b6b', walker: '#d9f0ff', radio: '#ff8a5a' }
const WEAPON_ICONS: Record<Weapon, string> = { fists: '👊', pistol: '🔫', smg: '🔫', shotgun: '🔫' }

function onKey(event: KeyboardEvent) {
  // With ⌘ down the browser sends no key-up for letters: let go of everything rather than hold one for ever.
  if (event.key === 'Meta') { releaseAll(); return }
  if (notForGame(event) || !GAME_KEYS.has(event.key)) return
  event.preventDefault()
  if (event.type === 'keydown') {
    if (ENTER.includes(event.key) && !event.repeat) enterPressed = true
    if (event.key === ' ' && !event.repeat) jumpPressed = true
    if (SWAP.includes(event.key) && !event.repeat) swapPressed = true
    if (CAMERA_KEYS.includes(event.key) && !event.repeat) toggleCamera()
    const digit = ['1', '2', '3'].indexOf(event.key)
    if (digit >= 0 && !event.repeat && city.shop) shopBuy(GUNS[digit]!)
    held.add(keyOf(event.key))
  } else {
    held.delete(keyOf(event.key))
  }
}
/**
 * Which camera: one that turns after the player, tilted to look ahead (the default), or the one
 * that always faces north from nearly straight above. Kept as the game's setting on this device.
 */
const fixedCamera = ref(gameSwitch('city', 'fixedCamera'))
function toggleCamera() {
  fixedCamera.value = !fixedCamera.value
  setGameSwitch('city', 'fixedCamera', fixedCamera.value)
}
/** The 🚗 button: in or out at the next step. */
function pressEnter() {
  enterPressed = true
}
/**
 * A letter in one case whatever Shift does: pressing A, then Shift to sprint, then letting go sends
 * key-down "a" but key-up "A", which once left the turn held and the player spinning.
 */
const keyOf = (key: string) => (key.length === 1 ? key.toLowerCase() : key)
const any = (keys: string[]) => keys.some(key => held.has(keyOf(key)))

/** The stick under the left thumb: where it went down and how far it has moved since, −1 to 1 each way. */
/** The thumb stick: where it was put down, how far it is pushed, and which way the screen faced then (it keeps to that). */
const stick = reactive({ active: false, pointer: -1, ox: 0, oy: 0, x: 0, y: 0, yaw: -Math.PI / 2 })
const STICK = 48
const fireHeld = ref(false)
const sprintHeld = ref(false)
/** A mouse button held on the street: shooting. */
let mouseFire = false
function onMouse(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  if (event.type === 'pointerdown' && event.button === 0) mouseFire = true
  else if (event.type === 'pointerup' || event.type === 'pointercancel') mouseFire = false
}
/** The jump button: up at the next step. */
function pressJump() {
  jumpPressed = true
}
/** The stick and buttons, while the game is played by touch. */
const coarse = useTouchScreen()

function onStickDown(event: PointerEvent) {
  if (stick.active) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  const box = stage.value!.getBoundingClientRect()
  Object.assign(stick, { active: true, pointer: event.pointerId, ox: event.clientX - box.left, oy: event.clientY - box.top, x: 0, y: 0, yaw: look.yaw })
}
function onStickMove(event: PointerEvent) {
  if (!stick.active || event.pointerId !== stick.pointer) return
  const box = stage.value!.getBoundingClientRect()
  let dx = (event.clientX - box.left - stick.ox) / STICK
  let dy = (event.clientY - box.top - stick.oy) / STICK
  const length = Math.hypot(dx, dy)
  if (length > 1) { dx /= length; dy /= length }
  stick.x = dx
  stick.y = dy
}
function onStickUp(event: PointerEvent) {
  if (event.pointerId !== stick.pointer) return
  Object.assign(stick, { active: false, pointer: -1, x: 0, y: 0 })
}

/** The stick's push on the ground: up on it is the way the screen faced when it was put down. */
function stickToWorld() {
  const fx = Math.cos(stick.yaw)
  const fz = Math.sin(stick.yaw)
  return { x: -fz * stick.x - fx * stick.y, z: fx * stick.x - fz * stick.y }
}

function controls(): Controls {
  const inCar = city.car >= 0
  const keysX = (any(RIGHT) ? 1 : 0) - (any(LEFT) ? 1 : 0)
  const keysY = (any(DOWN) ? 1 : 0) - (any(UP) ? 1 : 0)
  const result: Controls = { ...NO_CONTROLS, enter: enterPressed, swap: swapPressed }
  enterPressed = false
  swapPressed = false
  // Keys steer like a tank on foot as in a car: up forward, down back, left and right turn.
  result.throttle = -keysY
  result.steer = keysX
  if (inCar) {
    const car = playerCar(city)
    const armed = !!car && ARMED(car.kind)
    result.handbrake = held.has(' ') || (fireHeld.value && !armed)
    if (armed) result.fire = any(FIRE) || fireHeld.value || mouseFire
    if (stick.active) result.heading = stickToWorld()
  } else {
    if (stick.active) {
      const move = stickToWorld()
      result.moveX = move.x
      result.moveZ = move.z
    }
    result.fire = any(FIRE) || fireHeld.value || mouseFire
    result.sprint = held.has('Shift') || sprintHeld.value
    result.jump = jumpPressed
  }
  jumpPressed = false
  return result
}

// ── Drawing ─────────────────────────────────────────────────────────────────

let renderer: Renderer | undefined
/** What moves, drawn anew each frame: solid, see-through, and light thrown on the ground. */
const scene = { solid: new Boxes(1024), see: new Boxes(256), glow: new Boxes(256) }
/**
 * The camera: high over the player and tilted, turned the way they go, so that what lies ahead
 * fills the screen. [yaw] is the way up the screen faces on the ground; it swings round after a
 * car as it turns, more slowly after one on foot.
 */
const look = { x: playerAt(city).x, z: playerAt(city).z, h: 30, yaw: -Math.PI / 2 }

function render() {
  if (!renderer || !canvas.value) return
  const at = playerAt(city)
  const car = playerCar(city)
  const speed = car ? speedOf(car) : Math.hypot(city.player.vx, city.player.vz)
  // Turned after the car once it gets going (forwards; backing up it holds still), after one on foot while they walk.
  const heading = car ? car.a : city.player.a
  const forwards = car ? car.vx * Math.cos(car.a) + car.vz * Math.sin(car.a) > 0 : true
  if (fixedCamera.value) {
    // North up, always.
    look.yaw += Math.atan2(Math.sin(-Math.PI / 2 - look.yaw), Math.cos(-Math.PI / 2 - look.yaw)) * 0.2
  } else if (speed > (car ? 2 : 0.5) && forwards) {
    const off = Math.atan2(Math.sin(heading - look.yaw), Math.cos(heading - look.yaw))
    look.yaw += off * (car ? Math.min(0.09, 0.025 + speed * 0.002) : 0.025)
  }
  const fx = Math.cos(look.yaw)
  const fz = Math.sin(look.yaw)
  look.h += (cameraHeight(city) - look.h) * 0.04
  // Looking ahead of the player, more ahead of a car the faster it goes; from above, a little ahead of a moving car.
  const lead = fixedCamera.value ? 0 : look.h * 0.22 + (car ? Math.min(9, speed * 0.22) : 0)
  const tx = at.x + fx * lead + (fixedCamera.value ? (car?.vx ?? 0) * 0.55 : 0)
  const tz = at.z + fz * lead + (fixedCamera.value ? (car?.vz ?? 0) * 0.55 : 0)
  look.x += (tx - look.x) * 0.14
  look.z += (tz - look.z) * 0.14
  const aspect = canvas.value.width / canvas.value.height
  const back = look.h * (fixedCamera.value ? 0.28 : 0.56)
  const eye = [look.x - fx * back, look.h, look.z - fz * back] as const
  const matrix = camera(eye, [look.x, 0, look.z], aspect, 0.8, [fx, fz])
  const light = lightAt(hourOf(city))
  movingBoxes(city, scene, look, look.h * 1.6 + 20, light)
  renderer.draw(matrix, scene, light, city.time, [at.x, (car ? car.lv : city.player.lv) + 1, at.z], eye)
}

/** A map in a corner: the land about the player, the police, and where to go, an arrow at the edge when it is off the map. */
let mapBase: HTMLCanvasElement | undefined
const MAP = 112
/** Map pixels a metre, on the map drawn once. */
const MAP_SCALE = 0.5
function baseMap(ratio: number): HTMLCanvasElement {
  const scale = MAP_SCALE * ratio
  const base = document.createElement('canvas')
  base.width = Math.ceil(SIZE * scale)
  base.height = base.width
  const paint = base.getContext('2d')!
  paint.fillStyle = '#2b6f9e'
  paint.fillRect(0, 0, base.width, base.height)
  const { world } = city
  for (let tz = 0; tz < TILES; tz++) {
    for (let tx = 0; tx < TILES; tx++) {
      const k = tz * TILES + tx
      const g = world.ground[k]!
      if (g === WATER || g === URBAN) continue
      const h = world.height[k]!
      paint.fillStyle = g === SAND ? '#d9c48a' : g === PIER ? '#9a978e' : g === HILL ? (h < 12 ? '#4c8438' : h < 24 ? '#6e6a52' : h < 36 ? '#8f8c84' : '#e9eef1') : '#5f9a46'
      paint.fillRect(tx * TILE * scale, tz * TILE * scale, TILE * scale + 0.5, TILE * scale + 0.5)
    }
  }
  const rect = (x0: number, z0: number, x1: number, z1: number, color: string) => {
    paint.fillStyle = color
    paint.fillRect(x0 * scale, z0 * scale, (x1 - x0) * scale, (z1 - z0) * scale)
  }
  for (let j = 0; j <= BLOCKS; j++) {
    for (let i = 0; i <= BLOCKS; i++) {
      const at = node(i, j)
      for (const [di, dj] of exits(world, i, j)) {
        if (di < 0 || dj < 0) continue
        rect(at.x - ROAD / 2, at.z - ROAD / 2, at.x + ROAD / 2 + di * PITCH, at.z + ROAD / 2 + dj * PITCH, '#7c7e85')
      }
    }
  }
  for (const block of world.blocks) {
    if (block.kind === 'land') continue
    const r = block.rect
    rect(r.x0, r.z0, r.x1, r.z1, block.kind === 'park' ? '#3f7a34' : block.kind === 'docks' ? '#6d6a62' : block.district === 'suburb' ? '#6f8f5a' : block.district === 'shady' ? '#3a2c2a' : ['#6a3a28', '#4a3a66', '#34465a'][block.turf]!)
  }
  for (const park of world.parks) rect(park.x0, park.z0, park.x1, park.z1, '#3f7a34')
  // The highways, their ramps and the railway, as lines.
  const stroke = (line: { x: number; z: number }[], loop: boolean, color: string, width: number, dash: number[] = []) => {
    if (line.length < 2) return
    paint.strokeStyle = color
    paint.lineWidth = width * scale
    paint.setLineDash(dash.map(d => d * scale))
    paint.beginPath()
    line.forEach((p, k) => (k ? paint.lineTo(p.x * scale, p.z * scale) : paint.moveTo(p.x * scale, p.z * scale)))
    if (loop) paint.closePath()
    paint.stroke()
    paint.setLineDash([])
  }
  stroke(world.rail, world.railLoop, '#5a3f2a', 4, [8, 6])
  for (const ramp of world.ramps) stroke(ramp.line, false, '#b9bbc2', 6)
  for (const way of world.highways) stroke(way.line, false, '#c9cbd2', 15)
  paint.fillStyle = '#2f6bff'
  for (const st of world.stations) paint.fillRect((st.x - 6) * scale, (st.z - 6) * scale, 12 * scale, 12 * scale)
  for (const path of world.paths) stroke(path, false, '#c9b98f', 3)
  const dot = (x: number, z: number, color: string) => rect(x - 4, z - 4, x + 4, z + 4, color)
  dot(world.hospital.x, world.hospital.z, '#ff4a4a')
  dot(world.station.x, world.station.z, '#4a7bff')
  dot(world.spray.x, world.spray.z, '#ff4fd8')
  dot(world.gunshop.x, world.gunshop.z, SHOP_COLOR)
  if (world.runway) rect(world.runway.x0, world.runway.z0, world.runway.x1, world.runway.z1, '#b8b5ac')
  if (world.base) rect(world.base.x0, world.base.z0, world.base.x1, world.base.z1, '#5f6b4a')
  for (const v of world.vehicles) if (v.kind !== 'tank') dot(v.x, v.z, v.kind === 'fire' ? '#ff3b2a' : v.kind === 'plane' ? '#ffffff' : '#8fd6ff')
  return base
}

function drawMap() {
  const element = map.value
  if (!element) return
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const px = Math.round(MAP * ratio)
  if (element.width !== px) { element.width = px; element.height = px; mapBase = undefined }
  const context = element.getContext('2d')
  if (!context) return
  mapBase ??= baseMap(ratio)
  const scale = MAP_SCALE * ratio
  const at = playerAt(city)
  // The map round the player, turned as the view is: the way the screen faces, up.
  const turn = -(look.yaw + Math.PI / 2)
  const c = Math.cos(turn)
  const sn = Math.sin(turn)
  context.fillStyle = '#2b6f9e'
  context.fillRect(0, 0, px, px)
  context.save()
  context.translate(px / 2, px / 2)
  context.rotate(turn)
  context.drawImage(mapBase, -at.x * scale, -at.z * scale)
  context.restore()
  const blink = Math.floor(city.time * 4) % 2 === 0
  const toMap = (x: number, z: number) => {
    const dx = (x - at.x) * scale
    const dz = (z - at.z) * scale
    return [px / 2 + dx * c - dz * sn, px / 2 + dx * sn + dz * c] as const
  }
  const dot = (x: number, z: number, color: string, size: number) => {
    const [mx, my] = toMap(x, z)
    context.fillStyle = color
    context.fillRect(mx - (size * ratio) / 2, my - (size * ratio) / 2, size * ratio, size * ratio)
  }
  /** A spot off the map: a mark on its edge, in its direction. */
  const edge = (x: number, z: number, color: string, size: number) => {
    const [mx, my] = toMap(x, z)
    const margin = 4 * ratio
    if (mx >= margin && my >= margin && mx <= px - margin && my <= px - margin) return dot(x, z, color, size)
    const dx = mx - px / 2
    const dy = my - px / 2
    const k = (px / 2 - margin) / Math.max(Math.abs(dx), Math.abs(dy))
    context.fillStyle = color
    context.fillRect(px / 2 + dx * k - (size * ratio) / 2, px / 2 + dy * k - (size * ratio) / 2, size * ratio, size * ratio)
  }
  if (city.world.rail.length > 1) { const train = trainCars(city.world, city.train)[2]!; dot(train.x, train.z, '#c8281e', 4) }
  city.world.stashes.forEach((stash, k) => { if (!city.stashes[k]) dot(stash.x, stash.z, GUN_COLORS[stash.weapon], 3) })
  if (!city.mission) city.world.givers.forEach((spot, giver) => edge(spot.x, spot.z, GIVER_COLORS[giver]!, 6))
  for (const car of city.cars) if (car.kind === 'police' && car.chase && !car.wreck) dot(car.x, car.z, blink ? '#ff3b3b' : '#3b7bff', 4)
  const target = hud.objective.target
  if (target && blink) edge(target.x, target.z, '#ffd60a', 7)
  const angle = city.car >= 0 ? playerCar(city)!.a : city.player.a
  context.save()
  context.translate(px / 2, px / 2)
  context.rotate(angle + turn)
  context.fillStyle = '#ffffff'
  context.strokeStyle = '#000000'
  context.lineWidth = ratio
  context.beginPath()
  context.moveTo(6 * ratio, 0)
  context.lineTo(-4 * ratio, 4 * ratio)
  context.lineTo(-4 * ratio, -4 * ratio)
  context.closePath()
  context.fill()
  context.stroke()
  context.restore()
}

function fit() {
  const element = canvas.value
  const holder = stage.value
  if (!element || !holder) return
  const area = holder.closest<HTMLElement>('[data-game-area]')
  const room = Math.max(260, (area?.clientHeight || window.innerHeight * 0.75) - 12)
  const width = holder.clientWidth
  const height = Math.min(room, Math.max(260, width * 1.4))
  holder.style.height = `${height}px`
  // Big chunky pixels, about the same size on every screen.
  const pixel = Math.max(1.25, Math.min(2.5, width / 380))
  element.width = Math.round(width / pixel)
  element.height = Math.round(height / pixel)
  render()
}

// ── The loop ────────────────────────────────────────────────────────────────

const STEP = 1 / 60
let frame = 0
let last = 0
let spare = 0
let mapClock = 0
let finished = false

function tick(now: number) {
  const elapsed = Math.min(0.1, (now - last) / 1000)
  last = now
  if (!paused.value && !finished) {
    spare += elapsed
    while (spare >= STEP) {
      step(city, controls(), STEP)
      spare -= STEP
    }
    for (const event of city.events.splice(0)) happened(event)
    copyHud()
  }
  render()
  if (++mapClock % 3 === 0) drawMap()
  frame = requestAnimationFrame(tick)
}

function copyHud() {
  const car = playerCar(city)
  hud.hp = Math.max(0, city.player.hp)
  hud.breath = city.breath
  hud.weapon = city.weapon
  hud.rounds = city.weapon === 'fists' ? 0 : city.ammo[city.weapon]
  hud.shop = city.shop
  hud.lives = city.lives
  hud.cash = city.cash
  hud.stars = starsOf(city.heat)
  hud.inCar = !!car
  hud.armed = !!car && ARMED(car.kind)
  hud.out = city.out?.kind ?? ''
  hud.done = city.done
  hud.objective = objective(city)
  hud.mph = car ? Math.round(speedOf(car) * 3.6) : 0
}

function flash(text: string, color = '#ffd60a', big = false, seconds = 1.6) {
  const id = ++flashId
  flashes.value = [...flashes.value.slice(-3), { id, text, big, color }]
  window.setTimeout(() => { flashes.value = flashes.value.filter(f => f.id !== id) }, seconds * 1000)
}

let briefingTimer = 0
function happened(event: CityEvent) {
  switch (event.kind) {
    case 'quip':
      say(event.key, event.who === undefined ? '' : t(`games.city.speakers.${event.who}`), event.who === undefined ? '#ffffff' : SPEAKER_COLORS[event.who] ?? '#ffffff')
      break
    case 'start':
      briefing.value = { giver: event.giver, mission: event.mission, reward: event.reward }
      window.clearTimeout(briefingTimer)
      briefingTimer = window.setTimeout(() => { briefing.value = null }, 4000)
      sfx('talk')
      break
    case 'done':
      briefing.value = null
      flash(t('games.city.jobDone'), '#3ddc84', true, 2.2)
      sfx('item')
      flash(`+$${event.reward}`, '#3ddc84')
      break
    case 'fail':
      briefing.value = null
      flash(t('games.city.jobFailed'), '#ff4a4a', true, 2.2)
      sfx('lose')
      break
    case 'cash':
      flash(`+$${event.amount}`, '#3ddc84', false, 1)
      sfx('coin')
      break
    case 'spray':
      flash(t('games.city.sprayed'), '#ff4fd8', true)
      sfx('dash')
      break
    case 'weapon':
      flash(`${t(`games.city.weapons.${event.weapon}`)} +${event.ammo}`, GUN_COLORS[event.weapon], event.from !== 'found' && event.from !== 'bought', 1.8)
      if (typeof event.from === 'number') flash(t('games.city.gaveGun', { giver: t(`games.city.givers.${event.from}`) }), GIVER_COLORS[event.from], false, 2.2)
      break
    case 'checkpoint':
      flash('✓', '#ffd60a', true, 0.6)
      sfx('coin')
      break
    case 'won':
    case 'lost':
      finish(event.kind === 'won' ? 'WON' : 'LOST')
      break
    default:
      break
  }
}

function finish(outcome: 'WON' | 'LOST') {
  if (finished) return
  finished = true
  copyHud()
  emit('finished', { outcome, score: city.cash, text: outcome === 'WON' ? t('games.city.wonWith', { cash: `${city.cash}` }) : t('games.city.lostWith', { cash: `${city.cash}`, done: city.done }) })
}

let observer: ResizeObserver | undefined
onMounted(() => {
  try {
    renderer = new Renderer(canvas.value!)
    const fixed = cityScene(city.world)
    renderer.setFixed(fixed.land, fixed.shadows, fixed.solid, fixed.glow, fixed.see)
  } catch {
    failed.value = true
  }
  observer = new ResizeObserver(fit)
  observer.observe(stage.value!)
  const area = stage.value!.closest('[data-game-area]')
  if (area) observer.observe(area)
  fit()
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  window.addEventListener('blur', releaseAll)
  last = performance.now()
  frame = requestAnimationFrame(tick)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  observer?.disconnect()
  window.clearTimeout(briefingTimer)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  window.removeEventListener('blur', releaseAll)
  renderer?.dispose()
})
function releaseAll() {
  held.clear()
  fireHeld.value = false
  sprintHeld.value = false
  mouseFire = false
}

const heartsLeft = computed(() => Array.from({ length: city.rules.lives }, (_, k) => k < hud.lives))
</script>

<template>
  <div class="grid w-full justify-items-center" data-city>
    <div
      ref="stage"
      class="relative w-full touch-none overflow-hidden border-2 border-foreground/80 bg-black select-none shadow-[4px_4px_0_var(--hard-shadow)]"
      data-city-stage
      @pointerdown="onMouse"
      @pointerup="onMouse"
      @pointercancel="onMouse"
      @contextmenu.prevent
    >
      <canvas ref="canvas" class="absolute inset-0 block h-full w-full [image-rendering:pixelated]" :aria-label="t('games.city.name')" />
      <p v-if="failed" class="absolute inset-0 m-0 grid place-items-center p-6 text-center text-sm text-white" data-city-no-webgl>{{ t('games.city.noWebgl') }}</p>

      <!-- Top: health and lives on the left, cash and stars on the right, the job between. -->
      <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start gap-2 p-2 font-mono text-white [text-shadow:1px_1px_0_#000]">
        <div class="grid gap-1">
          <div class="h-2.5 w-24 border-2 border-black bg-black/60" :aria-label="t('games.city.health')" data-city-health>
            <div class="h-full" :class="hud.hp > 35 ? 'bg-[#3ddc84]' : 'bg-[#ff4a4a]'" :style="{ width: `${hud.hp}%` }" />
          </div>
          <div v-if="hud.breath < BREATH" class="h-1.5 w-24 border border-black bg-black/60" :aria-label="t('games.city.breath')" data-city-breath>
            <div class="h-full bg-[#ffd60a]" :style="{ width: `${hud.breath}%` }" />
          </div>
          <div class="flex gap-0.5 text-xs leading-none" :aria-label="t('games.city.lives', { count: hud.lives })" data-city-lives>
            <span v-for="(left, k) in heartsLeft" :key="k" :class="left ? 'text-[#ff4a4a]' : 'text-white/25'">■</span>
          </div>
          <button
            type="button"
            class="pointer-events-auto flex w-fit items-center gap-1 border-2 border-black bg-black/60 px-1 text-xs leading-tight"
            :style="{ color: hud.weapon === 'fists' ? '#ffffff' : GUN_COLORS[hud.weapon] }"
            :aria-label="t('games.city.switchWeapon')"
            data-city-weapon
            @pointerdown.stop.prevent="pressSwap"
          ><span class="text-sm">{{ WEAPON_ICONS[hud.weapon] }}</span>{{ t(`games.city.weapons.${hud.weapon}`) }}<span v-if="hud.weapon !== 'fists'" class="tabular-nums">{{ hud.rounds }}</span></button>
        </div>
        <p class="m-0 mx-auto max-w-[55%] bg-black/55 px-2 py-0.5 text-center text-xs leading-snug sm:text-sm" data-city-goal>{{ goalText }}</p>
        <div class="grid justify-items-end gap-0.5">
          <span class="text-base font-black text-[#3ddc84] tabular-nums sm:text-lg" data-city-cash>${{ hud.cash }}</span>
          <span class="text-sm leading-none tracking-tight" :aria-label="t('games.city.wanted', { count: hud.stars })" data-city-stars>
            <span v-for="n in 5" :key="n" :class="n <= hud.stars ? 'text-[#ffd60a]' : 'text-white/20'">★</span>
          </span>
          <span class="text-[0.65rem] text-white/80" data-city-jobs>{{ t('games.city.jobs', { done: hud.done, goal: hud.goal }) }}</span>
        </div>
      </div>

      <!-- A job taken: who from, what, and the pay. -->
      <div v-if="briefing" class="pointer-events-none absolute inset-x-0 top-16 mx-auto w-fit max-w-[85%] border-2 border-black bg-card px-3 py-2 text-center shadow-[4px_4px_0_#000]" :style="{ borderColor: GIVER_COLORS[briefing.giver] }" data-city-briefing>
        <p class="m-0 text-xs font-bold" :style="{ color: GIVER_COLORS[briefing.giver] }">{{ t(`games.city.givers.${briefing.giver}`) }}</p>
        <p class="m-0 text-sm font-black">{{ t(`games.city.jobsKinds.${briefing.mission}`) }} · ${{ briefing.reward }}</p>
      </div>

      <!-- The gun shop: a card for each gun, its rounds and its price. -->
      <div v-if="hud.shop" class="absolute inset-x-0 bottom-20 mx-auto grid w-fit max-w-[95%] gap-1 border-2 bg-card p-2 shadow-[4px_4px_0_#000]" :style="{ borderColor: SHOP_COLOR }" data-city-shop>
        <p class="m-0 text-center text-xs font-black" :style="{ color: SHOP_COLOR }">{{ t('games.city.shopTitle') }}</p>
        <div class="flex gap-2">
          <button
            v-for="(gun, k) in GUNS"
            :key="gun"
            type="button"
            class="grid min-w-20 justify-items-center border-2 border-black bg-black/70 px-2 py-1 font-mono text-xs text-white disabled:opacity-40"
            :disabled="hud.cash < WEAPONS[gun].price"
            :data-city-buy="gun"
            @pointerdown.stop.prevent="shopBuy(gun)"
          >
            <span class="font-black" :style="{ color: GUN_COLORS[gun] }">🔫 {{ t(`games.city.weapons.${gun}`) }}</span>
            <span>+{{ WEAPONS[gun].ammo }} · ${{ WEAPONS[gun].price }}</span>
            <span v-if="!coarse" class="text-white/50">[{{ k + 1 }}]</span>
          </button>
        </div>
      </div>

      <!-- Who says what: a bubble over the player. -->
      <div v-if="bubble" :key="bubble.id" class="pointer-events-none absolute left-1/2 top-[22%] max-w-[80%] -translate-x-1/2" data-city-bubble>
        <div class="relative border-2 border-black bg-white px-2 py-1 font-mono text-xs text-black shadow-[3px_3px_0_#000] sm:text-sm">
          <span v-if="bubble.who" class="mr-1 font-black [text-shadow:1px_1px_0_#000]" :style="{ color: bubble.color }">{{ bubble.who }}:</span>{{ bubble.text }}
          <span class="absolute -bottom-[9px] left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-r-2 border-b-2 border-black bg-white"></span>
        </div>
      </div>

      <div class="pointer-events-none absolute inset-x-0 top-[38%] grid justify-items-center gap-1">
        <span v-for="f in flashes" :key="f.id" class="font-mono font-black [text-shadow:2px_2px_0_#000]" :class="f.big ? 'text-2xl sm:text-3xl' : 'text-lg'" :style="{ color: f.color }">{{ f.text }}</span>
      </div>

      <div v-if="hud.out" class="pointer-events-none absolute inset-0 grid place-items-center bg-black/35" data-city-out>
        <span class="font-mono text-4xl font-black [text-shadow:3px_3px_0_#000]" :class="hud.out === 'ko' ? 'text-[#ff4a4a]' : 'text-[#4a8bff]'">{{ t(`games.city.${hud.out}`) }}</span>
      </div>

      <!-- The map, bottom right; the speed above it when driving. -->
      <div class="pointer-events-none absolute right-2 bottom-2 grid justify-items-end gap-1" :class="coarse ? 'bottom-auto! top-20' : ''">
        <button
          type="button"
          class="pointer-events-auto border-2 border-black bg-black/60 px-1 text-xs leading-tight text-white"
          :aria-label="t(fixedCamera ? 'games.city.camera.fixed' : 'games.city.camera.turning')"
          v-tooltip="t(fixedCamera ? 'games.city.camera.fixed' : 'games.city.camera.turning')"
          data-city-camera
          @pointerdown.stop.prevent="toggleCamera"
        >{{ fixedCamera ? '🧭' : '🎥' }}</button>
        <span v-if="hud.inCar" class="bg-black/55 px-1 font-mono text-xs text-white tabular-nums">{{ hud.mph }} km/h</span>
        <canvas ref="map" class="block border-2 border-black opacity-90" :style="{ width: `${MAP}px`, height: `${MAP}px` }" data-city-map />
      </div>

      <!-- Touch: a stick wherever the left thumb goes down, and two buttons on the right. -->
      <template v-if="coarse">
        <div class="absolute inset-y-0 left-0 w-[60%]" data-city-stick @pointerdown.prevent="onStickDown" @pointermove="onStickMove" @pointerup="onStickUp" @pointercancel="onStickUp" />
        <div v-if="stick.active" class="pointer-events-none absolute size-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/40" :style="{ left: `${stick.ox}px`, top: `${stick.oy}px` }">
          <div class="absolute top-1/2 left-1/2 size-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/40" :style="{ transform: `translate(calc(-50% + ${stick.x * STICK}px), calc(-50% + ${stick.y * STICK}px))` }" />
        </div>
        <p v-else class="pointer-events-none absolute bottom-3 left-3 m-0 font-mono text-[0.65rem] text-white/60">{{ t('games.city.stickHint') }}</p>
        <div class="absolute right-3 bottom-3 grid grid-cols-2 gap-2">
          <template v-if="!hud.inCar">
            <button
              type="button"
              class="size-14 border-2 border-black bg-white/85 text-xl font-black shadow-[3px_3px_0_#000] active:translate-y-0.5"
              :aria-label="t('games.city.jump')"
              data-city-jump
              @pointerdown.prevent="pressJump"
            >⤒</button>
            <button
              type="button"
              class="size-14 border-2 border-black bg-white/85 text-xl shadow-[3px_3px_0_#000] active:translate-y-0.5"
              :class="sprintHeld ? 'bg-[#ffd60a]!' : ''"
              :aria-label="t('games.city.sprint')"
              data-city-sprint
              @pointerdown.prevent="sprintHeld = true"
              @pointerup="sprintHeld = false"
              @pointercancel="sprintHeld = false"
              @pointerleave="sprintHeld = false"
            >🏃</button>
          </template>
          <button
            type="button"
            class="size-14 border-2 border-black bg-[#ffd60a]/85 text-xl shadow-[3px_3px_0_#000] active:translate-y-0.5"
            :aria-label="hud.inCar ? t('games.city.getOut') : t('games.city.getIn')"
            data-city-enter
            @pointerdown.prevent="pressEnter"
          >{{ hud.inCar ? '🚶' : '🚗' }}</button>
          <button
            type="button"
            class="size-14 border-2 border-black bg-white/85 text-xl shadow-[3px_3px_0_#000] active:translate-y-0.5"
            :aria-label="hud.armed ? t('games.city.shoot') : hud.inCar ? t('games.city.handbrake') : hud.weapon === 'fists' ? t('games.city.punch') : t('games.city.shoot')"
            data-city-fire
            @pointerdown.prevent="fireHeld = true"
            @pointerup="fireHeld = false"
            @pointercancel="fireHeld = false"
            @pointerleave="fireHeld = false"
          >{{ hud.armed ? '💥' : hud.inCar ? '🛑' : hud.weapon === 'fists' ? '👊' : '💥' }}</button>
        </div>
      </template>
      <p v-else class="pointer-events-none absolute bottom-2 left-2 m-0 bg-black/50 px-1.5 font-mono text-[0.65rem] text-white/80" data-city-keys>{{ hud.inCar ? t('games.city.keysCar') : t('games.city.keysFoot') }}</p>
    </div>
  </div>
</template>
