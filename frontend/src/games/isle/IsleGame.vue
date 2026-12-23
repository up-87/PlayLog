<script setup lang="ts">
import GameIcon from '../GameIcon.vue'
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { sfx, type SoundName } from '../audio'
import { notForGame, useTouchScreen } from '../controls'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { Boxes, Renderer } from './engine'
import { burst, chase, fighterColor, fixedScene, LIGHT, movingScene } from './draw'
import {
  blimpAt, chestNear, type GameEvent, hazeTimer, healChoice, IDLE, type Input, MAX_HP, MAX_SHIELD, nearestLoot, newGame, PIECE_COST, type PieceKind, placeOf, PLAYER,
  scoreOf, SLOTS, step, TIER_COLORS, WEAPONS,
} from './sim'
import { cast, GRID_N, HALF, heightAt, SIZE } from './world'

/**
 * Last Isle: a battle royale on an island dealt from the seed. Jump from the blimp, loot, build,
 * keep inside the closing haze, and be the last one standing.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()

const game = newGame(props.seed, props.level)
const me = game.fighters[PLAYER]!
const stage = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const map = ref<HTMLCanvasElement | null>(null)
const failed = ref(false)
const locked = ref(false)

const hud = reactive({
  hp: MAX_HP, shield: 0, alive: game.fighters.length, kills: 0, phase: me.phase, held: 0, slots: [] as ({ kind: string; tier: number; ammo: number; mag: number } | null)[],
  wood: 0, stone: 0, bandages: 0, medkits: 0, shields: 0, healing: '' as string, healLeft: 0, reloading: false, timer: 0, shrinking: false, stage: 0,
  inHaze: false, chest: false, swap: false, canHeal: false, hurt: 0, hitMark: 0, over: false, place: 0,
})
const feed = ref<{ id: number; by: string; to: string; weapon: string; mine: boolean }[]>([])
const numbers = ref<{ id: number; x: number; y: number; text: string; color: string }[]>([])
let feedId = 0
/** The piece shown where it would go, while building. */
const buildMode = ref<PieceKind | undefined>()
const aiming = ref(false)

// ── Input ───────────────────────────────────────────────────────────────────

const keys = new Set<string>()
let firing = false
let pressed: Partial<Record<'jump' | 'reload' | 'use' | 'heal', boolean>> = {}
let slotWanted = -1
let buildNow: PieceKind | undefined

const BUILD_KEYS: Record<string, PieceKind> = { q: 'wall', f: 'ramp', v: 'floor' }

function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  const key = event.key.toLowerCase()
  const down = event.type === 'keydown'
  if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
    event.preventDefault()
    if (down) keys.add(key)
    else keys.delete(key)
    if (down && key === ' ') pressed.jump = true
    return
  }
  if (!down || event.repeat) return
  if (/^[1-5]$/.test(key)) {
    slotWanted = Number(key) - 1
    buildMode.value = undefined
  } else if (key === 'r') pressed.reload = true
  else if (key === 'e') pressed.use = true
  else if (key === 'h') pressed.heal = true
  else if (BUILD_KEYS[key]) {
    // A build key once shows the piece; again (or a click) puts it there.
    if (buildMode.value === BUILD_KEYS[key]) buildNow = BUILD_KEYS[key]
    buildMode.value = BUILD_KEYS[key]
  } else return
  event.preventDefault()
}

function onWheel(event: WheelEvent) {
  event.preventDefault()
  const filled = [0, ...[1, 2, 3, 4].filter(k => me.slots[k])]
  const at = filled.indexOf(me.held)
  slotWanted = filled[(at + Math.sign(event.deltaY) + filled.length) % filled.length]!
  buildMode.value = undefined
}

const LOOK = 0.0024
function look(dx: number, dy: number, speed = LOOK) {
  const zoom = aiming.value ? 0.55 : 1
  me.yaw += dx * speed * zoom
  me.pitch = Math.max(-1.3, Math.min(1.2, me.pitch - dy * speed * zoom))
}
function onMouseMove(event: MouseEvent) {
  if (locked.value) look(event.movementX, event.movementY)
}
function onMouseDown(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  if (!locked.value) {
    void canvas.value?.requestPointerLock?.()
    return
  }
  if (event.button === 0) {
    if (buildMode.value) buildNow = buildMode.value
    else firing = true
  }
  if (event.button === 2) aiming.value = true
}
function onMouseUp(event: PointerEvent) {
  if (event.pointerType !== 'mouse') return
  if (event.button === 0) firing = false
  if (event.button === 2) aiming.value = false
}
function onLockChange() {
  locked.value = document.pointerLockElement === canvas.value
  if (!locked.value) releaseAll()
}

// Touch: a stick on the left, looking on the right, buttons for the rest.
const STICK = 44
const stick = reactive({ active: false, pointer: -1, ox: 0, oy: 0, x: 0, y: 0 })
const lookFinger = { pointer: -1, x: 0, y: 0 }
function onStickDown(event: PointerEvent) {
  if (stick.active) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  const box = stage.value!.getBoundingClientRect()
  Object.assign(stick, { active: true, pointer: event.pointerId, ox: event.clientX - box.left, oy: event.clientY - box.top, x: 0, y: 0 })
}
function onStickMove(event: PointerEvent) {
  if (event.pointerId !== stick.pointer) return
  const box = stage.value!.getBoundingClientRect()
  let dx = (event.clientX - box.left - stick.ox) / STICK
  let dy = (event.clientY - box.top - stick.oy) / STICK
  const length = Math.hypot(dx, dy)
  if (length > 1) {
    dx /= length
    dy /= length
  }
  stick.x = dx
  stick.y = dy
}
function onStickUp(event: PointerEvent) {
  if (event.pointerId !== stick.pointer) return
  Object.assign(stick, { active: false, pointer: -1, x: 0, y: 0 })
}
function onLookDown(event: PointerEvent) {
  if (lookFinger.pointer >= 0) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  Object.assign(lookFinger, { pointer: event.pointerId, x: event.clientX, y: event.clientY })
}
function onLookMove(event: PointerEvent) {
  if (event.pointerId !== lookFinger.pointer) return
  look(event.clientX - lookFinger.x, event.clientY - lookFinger.y, 0.007)
  lookFinger.x = event.clientX
  lookFinger.y = event.clientY
}
function onLookUp(event: PointerEvent) {
  if (event.pointerId === lookFinger.pointer) lookFinger.pointer = -1
}
const fireHeld = ref(false)
function touchBuild(kind: PieceKind) {
  buildNow = kind
  buildMode.value = kind
  window.setTimeout(() => {
    if (buildMode.value === kind && touch.value) buildMode.value = undefined
  }, 900)
}
function touchSlot() {
  const filled = [0, ...[1, 2, 3, 4].filter(k => me.slots[k])]
  slotWanted = filled[(filled.indexOf(me.held) + 1) % filled.length]!
}

let camera = { x: me.x, y: me.y, z: me.z }

function input(): Input {
  const has = (...list: string[]) => list.some(key => keys.has(key))
  let forward = (has('w', 'arrowup') ? 1 : 0) - (has('s', 'arrowdown') ? 1 : 0)
  let right = (has('d', 'arrowright') ? 1 : 0) - (has('a', 'arrowleft') ? 1 : 0)
  if (stick.active) {
    forward = -stick.y
    right = stick.x
  }
  const result: Input = {
    ...IDLE, forward, right, jump: !!pressed.jump || (me.phase === 'ground' && has(' ')), fire: firing || fireHeld.value, aim: aiming.value, reload: !!pressed.reload,
    slot: slotWanted, use: !!pressed.use, heal: !!pressed.heal, build: buildNow, from: camera,
  }
  pressed = {}
  slotWanted = -1
  buildNow = undefined
  return result
}

// ── The loop ────────────────────────────────────────────────────────────────

const SOUNDS: Partial<Record<GameEvent['kind'], SoundName>> = { build: 'place', break: 'push', harvest: 'hit', pickup: 'coin', chest: 'open', reload: 'click', heal: 'heart', jump: 'jump', glide: 'flip', land: 'drop', swing: 'whip' }
const SHOT_SOUNDS: Record<string, SoundName> = { pistol: 'shot', smg: 'tick', rifle: 'shot', shotgun: 'boom', sniper: 'rocket' }
let overAt = 0
let ended = false

function tick() {
  if (!game.over) step(game, input())
  for (const event of game.events) heard(event)
  game.events.length = 0
  if (game.over && !overAt) {
    overAt = performance.now()
    hud.over = true
    hud.place = placeOf(game)
    sfx(hud.place === 1 ? 'win' : 'lose')
  }
  if (overAt && !ended && performance.now() - overAt > 3500) {
    ended = true
    const place = placeOf(game)
    emit('finished', { outcome: place === 1 ? 'WON' : 'LOST', score: scoreOf(game), text: t(place === 1 ? 'games.isle.resultWon' : 'games.isle.resultLost', { place, of: game.fighters.length, kills: me.kills }) })
  }
  copyHud()
}

function heard(event: GameEvent) {
  const near = (x?: number, z?: number) => x === undefined || Math.hypot(x - me.x, z! - me.z) < 60
  if (event.kind === 'shot') {
    if (event.by === PLAYER || near(event.x, event.z)) sfx(SHOT_SOUNDS[event.weapon]!)
  } else if (event.kind === 'hit') {
    if (event.by === PLAYER) {
      hud.hitMark = 0.2
      sfx(event.head ? 'key' : 'hit')
      const target = game.fighters[event.to]!
      floatNumber(target.x, target.y + 2, target.z, `${event.damage}`, event.head ? '#ffd23f' : event.shield ? '#6bc7ff' : '#ffffff')
    }
    if (event.to === PLAYER) {
      hud.hurt = 0.35
      sfx('hurt')
    }
  } else if (event.kind === 'elim') {
    const gone = game.fighters[event.to]!
    burst(gone.x, gone.y + 1, gone.z, '#ffffff', clock, 18, 7, true)
    burst(gone.x, gone.y + 1, gone.z, `#${fighterColor(gone.id).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`, clock, 22, 6)
    const name = (id?: number) => (id === undefined ? '' : id === PLAYER ? t('games.isle.you') : game.fighters[id]!.name)
    feed.value = [...feed.value.slice(-4), { id: ++feedId, by: name(event.by), to: name(event.to), weapon: event.weapon ?? '', mine: event.by === PLAYER || event.to === PLAYER }]
    const id = feedId
    window.setTimeout(() => (feed.value = feed.value.filter(f => f.id !== id)), 6000)
    if (event.by === PLAYER) sfx('kill')
  } else if (event.kind === 'haze') sfx('alarm')
  else if ((event.kind === 'harvest' || event.kind === 'land' || event.kind === 'break') && event.x !== undefined && near(event.x, event.z)) {
    const by = game.fighters[event.by]
    const y = by ? by.y : heightAt(game.world, event.x, event.z!)
    if (event.kind === 'land') burst(event.x, y + 0.1, event.z!, '#d8c9a0', clock, 10, 3)
    else burst(event.x, y + 1.2, event.z!, event.kind === 'break' ? '#b98a55' : '#a07850', clock, 8, 4)
  }
  if (event.kind === 'haze' || event.kind === 'shot' || event.kind === 'hit' || event.kind === 'elim') return
  if ('by' in event && (event.by === PLAYER || (event.by === -1 && near(event.x, event.z)))) {
    const sound = SOUNDS[event.kind]
    if (sound) sfx(sound)
  }
}

let lastMatrix: Float32Array | undefined
function floatNumber(x: number, y: number, z: number, text: string, color: string) {
  if (!lastMatrix || !canvas.value) return
  const m = lastMatrix
  const cx = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!
  const cy = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!
  const cw = m[3]! * x + m[7]! * y + m[11]! * z + m[15]!
  if (cw <= 0) return
  const id = ++feedId
  numbers.value = [...numbers.value.slice(-8), { id, x: (cx / cw + 1) * 50, y: (1 - cy / cw) * 50, text, color }]
  window.setTimeout(() => (numbers.value = numbers.value.filter(n => n.id !== id)), 800)
}

function copyHud() {
  hud.hp = Math.max(0, Math.round(me.hp))
  hud.shield = Math.round(me.shield)
  hud.alive = game.fighters.filter(f => f.alive).length
  hud.kills = me.kills
  hud.phase = me.phase
  hud.held = me.held
  hud.slots = me.slots.map((w, k) => (k === 0 || !w ? null : { kind: w.kind, tier: w.tier, ammo: w.ammo, mag: WEAPONS[w.kind].mag }))
  hud.wood = me.wood
  hud.stone = me.stone
  hud.bandages = me.bandages
  hud.medkits = me.medkits
  hud.shields = me.shields
  hud.healing = me.healing?.type ?? ''
  hud.healLeft = me.healing?.left ?? 0
  hud.reloading = me.reloading > 0
  hud.timer = Math.ceil(hazeTimer(game))
  hud.shrinking = game.haze.shrinking
  hud.stage = game.haze.stage
  hud.inHaze = me.phase !== 'blimp' && Math.hypot(me.x - game.haze.cx, me.z - game.haze.cz) > game.haze.r
  hud.chest = !!chestNear(game, me)
  hud.swap = !hud.chest && !!nearestLoot(game, me, item => item.type === 'weapon') && me.slots.slice(1).every(Boolean)
  hud.canHeal = !!healChoice(me)
  hud.hurt = Math.max(0, hud.hurt - 1 / 60)
  hud.hitMark = Math.max(0, hud.hitMark - 1 / 60)
}

let renderer: Renderer | undefined
const scene = { solid: new Boxes(2048), see: new Boxes(256), glow: new Boxes(256) }
let clock = 0

function draw() {
  if (!renderer || !canvas.value) return
  clock += 1 / 60
  const aspect = canvas.value.width / canvas.value.height
  const fx = Math.cos(me.yaw)
  const fz = Math.sin(me.yaw)
  const cp = Math.cos(me.pitch)
  const sp = Math.sin(me.pitch)
  let eye: [number, number, number]
  let at: [number, number, number]
  if (me.phase === 'blimp') {
    const b = blimpAt(game)
    // High behind the blimp, looking down past it at the island ahead.
    eye = [b.x - fx * 52, b.y + 22 - me.pitch * 20, b.z - fz * 52]
    at = [b.x + fx * 40, b.y - 34, b.z + fz * 40]
  } else {
    // Over the right shoulder, pulled in where a wall is behind.
    const back = me.phase === 'ground' ? (aiming.value ? 1.9 : 3.6) : 6.5
    const side = me.phase === 'ground' ? 0.75 : 0
    const head = [me.x, me.y + 1.6, me.z] as const
    let dx = -fx * cp * back - fz * side
    let dy = -sp * back + 0.45
    let dz = -fz * cp * back + fx * side
    const length = Math.hypot(dx, dy, dz)
    const hit = cast(game.world, head[0], head[1], head[2], dx / length, dy / length, dz / length, length + 0.3, true)
    const k = Math.max(0.15, Math.min(1, (hit.distance - 0.3) / length))
    dx *= k
    dy *= k
    dz *= k
    eye = [head[0] + dx, head[1] + dy, head[2] + dz]
    at = [eye[0] + fx * cp * 10, eye[1] + sp * 10, eye[2] + fz * cp * 10]
  }
  camera = { x: eye[0], y: eye[1], z: eye[2] }
  const fov = aiming.value && me.held ? (me.slots[me.held]?.kind === 'sniper' ? 0.32 : 0.62) : 0.95
  const { matrix, eye: view } = chase(eye, at, aspect, fov)
  lastMatrix = matrix
  movingScene(game, scene, clock, buildMode.value, eye)
  renderer.draw(matrix, scene, LIGHT, clock, view, me.phase === 'ground' ? [me.x, me.y + 1, me.z] : undefined)
  drawMap()
}

useFixedLoop(tick, draw, paused)

// ── The map ─────────────────────────────────────────────────────────────────

const MAP = 116
let mapBase: HTMLCanvasElement | undefined
function drawMap() {
  const element = map.value
  if (!element) return
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const size = Math.round(MAP * ratio)
  if (element.width !== size) {
    element.width = size
    element.height = size
  }
  const context = element.getContext('2d')
  if (!context) return
  if (!mapBase) {
    mapBase = document.createElement('canvas')
    mapBase.width = GRID_N
    mapBase.height = GRID_N
    const base = mapBase.getContext('2d')!
    const image = base.createImageData(GRID_N, GRID_N)
    for (let k = 0; k < GRID_N * GRID_N; k++) {
      const y = game.world.heights[k]!
      const c = y < 0.2 ? [47, 127, 192] : y < 1.6 ? [226, 210, 154] : y > 15 ? [141, 138, 130] : [100 - y * 2, 168 - y * 2, 74]
      image.data.set([c[0]!, c[1]!, c[2]!, 255], k * 4)
    }
    base.putImageData(image, 0, 0)
    for (const h of game.world.houses) {
      base.fillStyle = h.roof
      const scale = GRID_N / SIZE
      base.fillRect((h.x - h.w / 2 + HALF) * scale, (h.z - h.d / 2 + HALF) * scale, h.w * scale, h.d * scale)
    }
  }
  context.imageSmoothingEnabled = false
  context.drawImage(mapBase, 0, 0, size, size)
  const px = (x: number) => ((x + HALF) / SIZE) * size
  // The haze outside the circle, the next circle in white.
  const h = game.haze
  context.save()
  context.fillStyle = 'rgba(150, 60, 220, 0.4)'
  context.beginPath()
  context.rect(0, 0, size, size)
  context.arc(px(h.cx), px(h.cz), Math.max(0, (h.r / SIZE) * size), 0, Math.PI * 2, true)
  context.fill('evenodd')
  context.strokeStyle = '#ffffff'
  context.lineWidth = ratio
  context.beginPath()
  context.arc(px(h.to.cx), px(h.to.cz), (h.to.r / SIZE) * size, 0, Math.PI * 2)
  context.stroke()
  context.restore()
  if (game.blimp.t < 1) {
    context.strokeStyle = 'rgba(255,255,255,0.6)'
    context.setLineDash([3 * ratio, 3 * ratio])
    context.beginPath()
    context.moveTo(px(game.blimp.x0), px(game.blimp.z0))
    context.lineTo(px(game.blimp.x0 + game.blimp.dx * game.blimp.length), px(game.blimp.z0 + game.blimp.dz * game.blimp.length))
    context.stroke()
    context.setLineDash([])
  }
  // Me, as an arrow the way I look.
  context.save()
  context.translate(px(me.x), px(me.z))
  context.rotate(me.yaw)
  context.fillStyle = '#ffd23f'
  context.strokeStyle = '#000000'
  context.lineWidth = ratio
  context.beginPath()
  context.moveTo(6 * ratio, 0)
  context.lineTo(-4 * ratio, 4 * ratio)
  context.lineTo(-2 * ratio, 0)
  context.lineTo(-4 * ratio, -4 * ratio)
  context.closePath()
  context.fill()
  context.stroke()
  context.restore()
}

// ── Mounting ────────────────────────────────────────────────────────────────

function fit() {
  const element = canvas.value
  const holder = stage.value
  if (!element || !holder) return
  const area = holder.closest<HTMLElement>('[data-game-area]')
  const room = Math.max(260, (area?.clientHeight || window.innerHeight * 0.75) - 8)
  const width = holder.clientWidth
  const height = Math.min(room, Math.max(260, width * 1.6))
  holder.style.height = `${height}px`
  const pixel = Math.max(1, Math.min(2.2, width / 600))
  element.width = Math.round(width / pixel)
  element.height = Math.round(height / pixel)
}

let observer: ResizeObserver | undefined
onMounted(() => {
  try {
    renderer = new Renderer(canvas.value!)
    const fixed = fixedScene(game.world)
    renderer.setFixed(fixed.land, fixed.solid, fixed.see)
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
  document.addEventListener('pointerlockchange', onLockChange)
  document.addEventListener('mousemove', onMouseMove)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  window.removeEventListener('blur', releaseAll)
  document.removeEventListener('pointerlockchange', onLockChange)
  document.removeEventListener('mousemove', onMouseMove)
  if (document.pointerLockElement) document.exitPointerLock?.()
  renderer?.dispose()
})
watch(paused, now => {
  if (now) {
    if (document.pointerLockElement) document.exitPointerLock?.()
    releaseAll()
  }
})
function releaseAll() {
  keys.clear()
  firing = false
  fireHeld.value = false
  aiming.value = false
}

const timerText = computed(() => `${Math.floor(hud.timer / 60)}:${String(hud.timer % 60).padStart(2, '0')}`)
const heldWeapon = computed(() => hud.slots[hud.held])
</script>

<template>
  <div class="grid w-full justify-items-center" data-isle>
    <div
      ref="stage"
      class="relative w-full touch-none overflow-hidden border-2 border-foreground/80 bg-black select-none shadow-[4px_4px_0_var(--hard-shadow)]"
      data-isle-stage
      @pointerdown="onMouseDown"
      @pointerup="onMouseUp"
      @wheel="onWheel"
      @contextmenu.prevent
    >
      <canvas ref="canvas" class="absolute inset-0 block h-full w-full [image-rendering:pixelated]" :aria-label="t('games.isle.name')" />
      <p v-if="failed" class="absolute inset-0 m-0 grid place-items-center p-6 text-center text-sm text-white">{{ t('games.isle.noWebgl') }}</p>
      <div v-if="hud.inHaze" class="pointer-events-none absolute inset-0 bg-[#9b3cff]/25 shadow-[inset_0_0_80px_#9b3cff]" data-isle-in-haze />
      <div v-if="hud.hurt > 0" class="pointer-events-none absolute inset-0 shadow-[inset_0_0_70px_#ff2020]" />

      <!-- The cross; red ticks when a shot lands. -->
      <div v-if="hud.phase === 'ground'" class="pointer-events-none absolute top-1/2 left-1/2 size-6 -translate-x-1/2 -translate-y-1/2" data-isle-cross>
        <div class="absolute top-1/2 left-0 h-0.5 w-2 -translate-y-1/2 bg-white shadow-[0_0_0_1px_#000]" />
        <div class="absolute top-1/2 right-0 h-0.5 w-2 -translate-y-1/2 bg-white shadow-[0_0_0_1px_#000]" />
        <div class="absolute top-0 left-1/2 h-2 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_#000]" />
        <div class="absolute bottom-0 left-1/2 h-2 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_#000]" />
        <div v-if="hud.hitMark > 0" class="absolute inset-[-4px] rotate-45 border-2 border-[#ff4a4a]" />
      </div>
      <span v-for="n in numbers" :key="n.id" class="isle-rise pointer-events-none absolute -translate-x-1/2 font-mono text-sm font-black [text-shadow:1px_1px_0_#000,-1px_-1px_0_#000]" :style="{ left: `${n.x}%`, top: `${n.y}%`, color: n.color }">{{ n.text }}</span>

      <!-- Top left: alive, kills, the haze; top right: the map and the feed. -->
      <div class="pointer-events-none absolute top-2 left-2 grid gap-1 font-mono text-xs font-bold text-white [text-shadow:1px_1px_0_#000]">
        <div class="flex gap-1">
          <span class="border-2 border-black bg-black/60 px-1.5" data-isle-alive><GameIcon name="person" /> {{ hud.alive }}</span>
          <span class="border-2 border-black bg-black/60 px-1.5" data-isle-kills>✖ {{ hud.kills }}</span>
          <span class="border-2 border-black px-1.5" :class="hud.shrinking ? 'bg-[#9b3cff]/80' : 'bg-black/60'" data-isle-timer><template v-if="hud.shrinking">◎</template><GameIcon v-else name="timer" /> {{ timerText }}</span>
        </div>
        <span v-if="hud.phase === 'blimp'" class="w-fit border-2 border-black bg-[#ffd23f] px-1.5 text-black" data-isle-jump-hint>{{ touch ? t('games.isle.jumpTouch') : t('games.isle.jumpKey') }}</span>
        <span v-if="hud.inHaze" class="w-fit border-2 border-black bg-[#9b3cff] px-1.5">{{ t('games.isle.inHaze') }}</span>
      </div>
      <div class="pointer-events-none absolute top-2 right-2 grid justify-items-end gap-1">
        <canvas ref="map" class="block border-2 border-black" :style="{ width: `${MAP}px`, height: `${MAP}px` }" data-isle-map />
        <div class="grid justify-items-end gap-0.5 font-mono text-[0.65rem] text-white [text-shadow:1px_1px_0_#000]" data-isle-feed>
          <span v-for="line in feed" :key="line.id" class="bg-black/50 px-1" :class="line.mine ? 'text-[#ffd23f]' : ''">
            {{ line.by ? `${line.by} ` : '' }}<span class="opacity-75">[{{ t(`games.isle.weapons.${line.weapon}`) }}]</span>{{ ` ${line.to}` }}
          </span>
        </div>
      </div>

      <!-- What to press near a chest or a weapon. -->
      <div v-if="(hud.chest || hud.swap) && hud.phase === 'ground'" class="pointer-events-none absolute top-[58%] left-1/2 -translate-x-1/2 border-2 border-black bg-black/70 px-2 py-0.5 font-mono text-xs text-white" data-isle-prompt>
        <b class="text-[#ffd23f]">{{ touch ? '✋' : 'E' }}</b> {{ hud.chest ? t('games.isle.openChest') : t('games.isle.swapWeapon') }}
      </div>
      <div v-if="hud.healing" class="pointer-events-none absolute top-[64%] left-1/2 w-32 -translate-x-1/2 border-2 border-black bg-black/60 font-mono text-[0.65rem] text-white" data-isle-healing>
        <div class="h-1.5 bg-[#3ddc84]" :style="{ width: `${100 - (hud.healLeft / (hud.healing === 'medkit' ? 6 : hud.healing === 'shield' ? 3.5 : 3)) * 100}%` }" />
      </div>

      <!-- Bottom: health and shield, the slots, materials and heals. -->
      <div class="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-2 font-mono text-xs font-bold text-white [text-shadow:1px_1px_0_#000]">
        <div class="grid gap-0.5">
          <div class="h-2.5 w-36 border-2 border-black bg-black/60" :aria-label="t('games.isle.shield')" data-isle-shield><div class="h-full bg-[#4ac0ff]" :style="{ width: `${(hud.shield / MAX_SHIELD) * 100}%` }" /></div>
          <div class="relative h-3.5 w-36 border-2 border-black bg-black/60" :aria-label="t('games.isle.health')" data-isle-health>
            <div class="h-full" :class="hud.hp > 30 ? 'bg-[#3ddc84]' : 'bg-[#ff4a4a]'" :style="{ width: `${(hud.hp / MAX_HP) * 100}%` }" />
            <span class="absolute inset-0 grid place-items-center text-[0.6rem] leading-none">{{ hud.hp }}</span>
          </div>
          <div class="flex gap-2 text-[0.7rem]">
            <span v-tooltip="t('games.isle.wood')">🪵 {{ hud.wood }}</span>
            <span v-tooltip="t('games.isle.stone')">🪨 {{ hud.stone }}</span>
            <span v-tooltip="t('games.isle.bandages')">🩹 {{ hud.bandages }}</span>
            <span v-tooltip="t('games.isle.medkits')">✚ {{ hud.medkits }}</span>
            <span v-tooltip="t('games.isle.shields')"><GameIcon name="shield" /> {{ hud.shields }}</span>
          </div>
        </div>
        <div class="flex items-end gap-1" data-isle-slots>
          <div v-if="heldWeapon" class="mr-1 text-right text-sm leading-none" data-isle-ammo>{{ hud.reloading ? '…' : heldWeapon.ammo }}<span class="text-[0.6rem] opacity-70">/{{ heldWeapon.mag }}</span></div>
          <div
            v-for="k in SLOTS"
            :key="k"
            class="grid size-10 place-items-center border-2 bg-black/55 text-[0.6rem] leading-tight"
            :class="k - 1 === hud.held && !buildMode ? 'border-white -translate-y-1' : 'border-black'"
            :style="hud.slots[k - 1] ? { boxShadow: `inset 0 -5px 0 ${TIER_COLORS[hud.slots[k - 1]!.tier]}` } : {}"
            :data-isle-slot="k - 1"
          >
            <template v-if="k === 1">⛏</template>
            <template v-else-if="hud.slots[k - 1]">{{ t(`games.isle.weapons.${hud.slots[k - 1]!.kind}`) }}</template>
          </div>
          <div v-if="buildMode" class="ml-1 border-2 border-white bg-[#4ac0ff]/60 px-1.5 py-1 text-[0.65rem]" data-isle-build-mode>{{ t(`games.isle.pieces.${buildMode}`) }} · {{ PIECE_COST }}</div>
        </div>
      </div>

      <div v-if="hud.over" class="pointer-events-none absolute inset-0 grid place-items-center bg-black/30" data-isle-over>
        <div class="border-4 border-black px-6 py-3 text-center font-mono shadow-[6px_6px_0_#000]" :class="hud.place === 1 ? 'bg-[#ffd23f] text-black' : 'bg-card'">
          <div class="text-4xl font-black">#{{ hud.place }}</div>
          <div class="text-sm font-bold">{{ hud.place === 1 ? t('games.isle.victory') : t('games.isle.eliminated') }}</div>
        </div>
      </div>

      <template v-if="touch">
        <div class="absolute top-28 bottom-28 left-0 w-[42%]" @pointerdown.prevent.stop="onStickDown" @pointermove="onStickMove" @pointerup="onStickUp" @pointercancel="onStickUp" />
        <div class="absolute top-28 right-0 bottom-28 w-[58%]" @pointerdown.prevent.stop="onLookDown" @pointermove="onLookMove" @pointerup="onLookUp" @pointercancel="onLookUp" />
        <div v-if="stick.active" class="pointer-events-none absolute size-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/40" :style="{ left: `${stick.ox}px`, top: `${stick.oy}px` }">
          <div class="absolute top-1/2 left-1/2 size-10 rounded-full bg-white/40" :style="{ transform: `translate(calc(-50% + ${stick.x * STICK}px), calc(-50% + ${stick.y * STICK}px))` }" />
        </div>
        <div class="absolute right-2 bottom-20 grid grid-cols-3 gap-1.5" data-isle-touch>
          <button type="button" class="isle-pad" :aria-label="t('games.isle.pieces.wall')" @pointerdown.prevent.stop="touchBuild('wall')">▮</button>
          <button type="button" class="isle-pad" :aria-label="t('games.isle.pieces.ramp')" @pointerdown.prevent.stop="touchBuild('ramp')">◢</button>
          <button type="button" class="isle-pad" :aria-label="t('games.isle.pieces.floor')" @pointerdown.prevent.stop="touchBuild('floor')">▬</button>
          <button type="button" class="isle-pad" :aria-label="t('games.isle.use')" @pointerdown.prevent.stop="pressed.use = true">✋</button>
          <button type="button" class="isle-pad" :class="hud.canHeal ? '' : 'opacity-40'" :aria-label="t('games.isle.heal')" @pointerdown.prevent.stop="pressed.heal = true">✚</button>
          <button type="button" class="isle-pad" :aria-label="t('games.isle.switch')" @pointerdown.prevent.stop="touchSlot">⇄</button>
          <button type="button" class="isle-pad" :aria-label="t('games.isle.jump')" @pointerdown.prevent.stop="pressed.jump = true; keys.add(' ')" @pointerup="keys.delete(' ')">⤒</button>
          <button type="button" class="isle-pad col-span-2 bg-[#ff4a4a]/70!" :aria-label="t('games.isle.fire')" @pointerdown.prevent.stop="fireHeld = true" @pointerup="fireHeld = false" @pointercancel="fireHeld = false">✹</button>
        </div>
      </template>
      <p v-else-if="!locked && !failed && !hud.over" class="pointer-events-none absolute inset-x-0 top-[40%] m-0 text-center font-mono text-xs text-white/85 [text-shadow:1px_1px_0_#000]" data-isle-click>{{ t('games.isle.clickToLook') }}</p>
    </div>
  </div>
</template>

<style scoped>
.isle-pad {
  display: grid;
  place-items: center;
  width: 3rem;
  height: 3rem;
  border: 2px solid rgb(255 255 255 / 0.6);
  border-radius: 9999px;
  background: rgb(0 0 0 / 0.4);
  color: white;
  font-size: 1.15rem;
}
.isle-rise {
  animation: isle-rise 0.8s ease-out forwards;
}
@keyframes isle-rise {
  to {
    transform: translate(-50%, -28px);
    opacity: 0;
  }
}
</style>
