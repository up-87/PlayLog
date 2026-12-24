<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { notForGame, useTouchScreen } from '../controls'
import GameIcon from '../GameIcon.vue'
import { camera, type Frame, project, Renderer, Scene } from '../poly/render'
import { useGamePaused, useGameSave, type GameProps, type GameResult } from '../registry'
import { useFixedLoop } from '../retro/loop'
import { sfx, type SoundName } from '../retro/sound'
import { Rig } from './camera'
import { buildFrame, chimneys, fixedScene, groundMesh, lookOf, mapColors } from './draw'
import { Fx } from './fx'
import { actionOf, aimRange, DT, type Item, itemsOf, newWorld, type Progress, step } from './logic'
import { TILE } from './world'

/**
 * Ember Vale: a 3D adventure with sword and shield. Walk with the stick or WASD, Space jumps, J
 * swings (or talks, reads, opens), K raises the shield, Shift rolls, L locks on, F uses the item at
 * hand and R switches it; Q and E, a drag or the wheel turn and bring in the camera.
 */
const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const { t, te, tm } = useI18n()
const paused = useGamePaused()
const touch = useTouchScreen()
const keeper = useGameSave<Progress>()

const world = shallowRef(newWorld(props.seed, props.level, keeper.restored))
const hud = reactive({ hp: 6, max: 6, embers: 0, keys: 0, bigKey: false, seeds: 0, bombs: 0, pieces: 0, potion: false, action: '' as string, sword: false, item: '' as Item | '', items: 0, area: 'vale', heading: 0 })
const shout = ref<{ text: string; until: number; big: boolean } | null>(null)
const bubble = ref<{ text: string; x: number; y: number; who: string } | null>(null)
const failed = ref(false)
const showMap = ref(true)
let time = 0
let ended = false
let bubbleKey = ''
let hitStop = 0

// ── Buttons: keys and the touch pad feed one set of held buttons ──────────────

type Button = 'up' | 'down' | 'left' | 'right' | 'sword' | 'shield' | 'lock' | 'roll' | 'item' | 'jump' | 'swap' | 'turnLeft' | 'turnRight'
const KEYS: Record<string, Button> = {
  arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right', w: 'up', s: 'down', a: 'left', d: 'right',
  ' ': 'jump', j: 'sword', z: 'sword', enter: 'sword', k: 'shield', x: 'shield', shift: 'roll', i: 'roll', l: 'lock', c: 'lock', tab: 'lock',
  f: 'item', u: 'item', r: 'swap', o: 'swap', q: 'turnLeft', e: 'turnRight',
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
  if (key === 'm' && event.type === 'keydown' && !event.repeat) {
    showMap.value = !showMap.value
    return
  }
  const button = KEYS[key]
  if (!button) return
  event.preventDefault()
  if (event.type === 'keydown' && event.repeat) return
  press(`key:${key}`, button, event.type === 'keydown')
}
const letGo = () => holders.clear()

/** The thumb stick on a touch screen: −1 to 1 each way. */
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
  if (far < box.width * 0.06) stick.x = stick.y = 0
}
function stickDown(event: PointerEvent) {
  if (stick.pointer >= 0) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  stick.pointer = event.pointerId
  steer(event)
}
function stickMove(event: PointerEvent) {
  if (event.pointerId === stick.pointer) steer(event)
}
function stickUp(event: PointerEvent) {
  if (event.pointerId !== stick.pointer) return
  stick.pointer = -1
  stick.x = stick.y = 0
}
const touched = reactive<Record<string, boolean>>({})
function tap(button: Button, on: boolean) {
  touched[button] = on
  press(`touch:${button}`, button, on)
}

// ── The camera, by hand: drag to turn and tilt, the wheel to bring it in ──────

let drag: { id: number; x: number; y: number } | undefined
function dragDown(event: PointerEvent) {
  if (drag) return
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY }
}
function dragMove(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return
  const w = world.value
  if (w.aim) {
    // Aiming: the drag swings the aim instead of the camera.
    w.aim.yaw -= (event.clientX - drag.x) * 0.005
    const [low, high] = aimRange(w.p.item)
    w.aim.pitch = Math.max(low, Math.min(high, w.aim.pitch - (event.clientY - drag.y) * 0.004))
    drag.x = event.clientX
    drag.y = event.clientY
    return
  }
  w.camYaw -= (event.clientX - drag.x) * 0.007
  w.camPitch = Math.max(0.1, Math.min(1.05, w.camPitch + (event.clientY - drag.y) * 0.004))
  w.camHold = 2
  drag.x = event.clientX
  drag.y = event.clientY
}
function dragUp(event: PointerEvent) {
  if (drag?.id === event.pointerId) drag = undefined
}
function wheel(event: WheelEvent) {
  const w = world.value
  w.camZoom = Math.max(0.55, Math.min(1.7, w.camZoom * Math.exp(event.deltaY * 0.0012)))
}

// ── Sounds, words, the end ───────────────────────────────────────────────────

const SOUND: Record<string, SoundName> = {
  swing: 'swing', throw: 'swing', spin: 'whip', roll: 'dash', hit: 'hit', poof: 'kill', clink: 'tick', block: 'bounce', hurt: 'hurt', cut: 'pop', pot: 'drop', pick: 'coin', bush: 'pop',
  chest: 'secret', unlock: 'key', bigDoor: 'door', shutter: 'open', push: 'push', plate: 'click', eyeHit: 'secret', stun: 'power', bossDown: 'boss', talk: 'talk', read: 'flip',
  sling: 'shot', lock: 'click', potion: 'heart', faint: 'fall', buy: 'coin', item: 'item', roar: 'boom', spit: 'pop', charge: 'dash', thud: 'tick',
  jump: 'jump', longJump: 'rocket', land: 'place', fuse: 'fire', boom: 'boom', rubble: 'secret', rang: 'hook', rangCatch: 'click', stunFoe: 'power', fall: 'fall', swap: 'flip', empty: 'wrong', snort: 'push',
}

function announce(text: string, seconds = 2.6, big = false) {
  shout.value = { text, until: time + seconds, big }
}
announce(t(`games.vale.places.${world.value.area.id}`), 3, true)

/** One of the lines under [key] (an array in the texts), chosen by how often it has been heard. */
const heard = new Map<string, number>()
function line(key: string) {
  const lines = tm(`games.vale.talk.${key}`) as unknown
  if (Array.isArray(lines)) {
    const n = heard.get(key) ?? 0
    heard.set(key, n + 1)
    return t(`games.vale.talk.${key}.${n % lines.length}`)
  }
  return t(`games.vale.talk.${key}`)
}

const rig = new Rig()
const fx = new Fx()
let smoke: [number, number, number][] = []
let fixedArea = ''

function tick() {
  const w = world.value
  time += DT
  if (hitStop > 0) {
    // A moment's stop when a blow lands: the game holds, the camera and the dust go on.
    hitStop--
    rig.step(w, DT)
    fx.step(DT)
    return
  }
  const x = (held('right') ? 1 : 0) - (held('left') ? 1 : 0) + stick.x
  const y = (held('down') ? 1 : 0) - (held('up') ? 1 : 0) + stick.y
  step(w, {
    x, y,
    sword: fresh.has('sword'), swordHeld: held('sword'), shield: held('shield'), lock: fresh.has('lock'), roll: fresh.has('roll'), item: fresh.has('item'), itemHeld: held('item'),
    jump: fresh.has('jump'), swap: fresh.has('swap'), turn: (held('turnRight') ? 1 : 0) - (held('turnLeft') ? 1 : 0),
  })
  fresh.clear()
  if (shout.value && time > shout.value.until) shout.value = null
  const hero = w.hero
  for (const event of w.events) {
    const sound = SOUND[event.kind]
    if (sound) sfx(sound)
    const near = event.x === undefined ? 1 : Math.max(0, 1 - Math.hypot(event.x - hero.x, (event.z ?? 0) - hero.z) / 24)
    switch (event.kind) {
      case 'area':
        announce(t(`games.vale.places.${event.text}`), 3, true)
        fixedArea = ''
        fx.clear()
        break
      case 'save':
        keeper.save(JSON.parse(JSON.stringify(w.p)) as Progress)
        break
      case 'chest':
        announce(t(`games.vale.found.${event.text}`), 3.4)
        break
      case 'item':
        announce(t('games.vale.found.sword'), 3.4)
        break
      case 'pick':
        if (event.text === 'container' || event.text === 'seed' || event.text?.startsWith('piece')) announce(t(`games.vale.found.${event.text}`), 3.5)
        break
      case 'shutter':
        announce(t('games.vale.opened'), 2)
        break
      case 'faint':
        announce(t('games.vale.faint'), 2.5)
        break
      case 'potion':
        announce(t('games.vale.potionUsed'), 2.5)
        break
      case 'room':
        if (event.text === 'den' && !w.p.done.includes('boss')) announce(t('games.vale.boss'), 3, true)
        break
      case 'hit':
        hitStop = Math.max(hitStop, 3)
        rig.kick(0.18)
        break
      case 'poof':
        hitStop = Math.max(hitStop, 4)
        rig.kick(0.25)
        break
      case 'hurt':
        hitStop = Math.max(hitStop, 4)
        rig.kick(0.55)
        break
      case 'boom':
        rig.kick(1.1 * near)
        break
      case 'rubble':
        rig.kick(0.5)
        break
      case 'bossDown':
        hitStop = 12
        rig.kick(1.2)
        break
      case 'land':
        if (event.text === 'hard') rig.kick(0.35)
        break
      case 'stun':
      case 'roar':
        rig.kick(0.4)
        break
    }
  }
  fx.hear(w.events, hero)
  // Chimney smoke, the waterfall's spray.
  if (Math.floor(time * 60) % 20 === 0) for (const [cx, cy, cz] of smoke) fx.puff(cx, cy, cz, 'smoke')
  if (w.area.id === 'vale' && Math.floor(time * 60) % 4 === 0) fx.puff(7 * TILE, -0.6, 38 * TILE + 1.5, 'spray')
  fx.step(DT)
  rig.step(w, DT)
  const p = w.p
  Object.assign(hud, {
    hp: p.hp, max: p.max, embers: p.embers, keys: p.keys, bigKey: p.bigKey, seeds: p.seeds, bombs: p.bombs, pieces: p.pieces % 4, potion: p.potion, sword: p.sword,
    item: p.item ?? '', items: itemsOf(p).length, action: actionOf(w) ?? '', area: w.area.id,
    // Which way the camera looks, clockwise from north (north is up the map, the way of falling z).
    heading: Math.PI - w.camYaw,
  })
  if (w.bubble) {
    if (w.bubble.key + w.bubble.until !== bubbleKey) {
      bubbleKey = w.bubble.key + w.bubble.until
      bubble.value = { text: line(w.bubble.key), x: 0, y: 0, who: w.bubble.who }
    }
  } else if (bubble.value) {
    bubble.value = null
    bubbleKey = ''
  }
  if (w.phase === 'won' && !ended) {
    ended = true
    sfx('win')
    keeper.save(JSON.parse(JSON.stringify(w.p)) as Progress)
    const minutes = Math.round(p.time / 60)
    window.setTimeout(() => emit('finished', { outcome: 'WON', text: t('games.vale.result', { minutes, deaths: p.deaths, embers: p.embers }) }), 3500)
  }
}

// ── Drawing ──────────────────────────────────────────────────────────────────

const stage = ref<HTMLDivElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const minimap = ref<HTMLCanvasElement | null>(null)
let renderer: Renderer | undefined
const frame: Frame = { solid: new Scene(4096), see: new Scene(1024) }
let mapImage: HTMLCanvasElement | undefined

function enterArea() {
  const w = world.value
  if (!renderer) return
  renderer.setFixed(fixedScene(w))
  renderer.setGround(groundMesh(w.area) ?? new Float32Array(0))
  smoke = chimneys(w)
  fixedArea = w.area.id
  // The map: one pixel a tile, drawn once.
  const colors = mapColors(w.area)
  mapImage = document.createElement('canvas')
  mapImage.width = w.area.w
  mapImage.height = w.area.h
  const ctx = mapImage.getContext('2d')
  if (ctx) colors.forEach((row, y) => row.forEach((color, x) => {
    if (!color) return
    ctx.fillStyle = color
    ctx.fillRect(x, y, 1, 1)
  }))
}

function drawMap() {
  const element = minimap.value
  const w = world.value
  if (!element || !mapImage || !showMap.value) return
  const ctx = element.getContext('2d')
  if (!ctx) return
  const size = element.width
  // A window of 28 tiles round Rook, turned with the camera so up is ahead.
  const span = 28
  const scale = size / span
  ctx.clearRect(0, 0, size, size)
  ctx.save()
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2)
  ctx.clip()
  ctx.fillStyle = w.area.id === 'vale' ? '#1f3a20' : '#100808'
  ctx.fillRect(0, 0, size, size)
  ctx.translate(size / 2, size / 2)
  ctx.rotate(Math.PI + w.camYaw)
  ctx.scale(scale, scale)
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(mapImage, -w.hero.x / TILE, -w.hero.z / TILE)
  // Chests not yet opened, people, the way in and out.
  for (const chest of w.area.chests) if (!w.p.done.includes(`chest:${chest.id}`)) {
    ctx.fillStyle = '#ffd23a'
    ctx.fillRect(chest.x - w.hero.x / TILE + 0.1, chest.y - w.hero.z / TILE + 0.1, 0.8, 0.8)
  }
  for (const each of w.area.people) {
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(each.x - w.hero.x / TILE + 0.2, each.y - w.hero.z / TILE + 0.2, 0.6, 0.6)
  }
  ctx.restore()
  // North on the rim, turning with the map.
  const north = Math.PI + w.camYaw
  const nx = size / 2 + Math.sin(north) * (size / 2 - 10)
  const ny = size / 2 - Math.cos(north) * (size / 2 - 10)
  ctx.fillStyle = '#000'
  ctx.beginPath()
  ctx.arc(nx, ny, 8, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ff5a3a'
  ctx.font = 'bold 11px monospace'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(te('games.vale.compass.n') ? t('games.vale.compass.n') : 'N', nx, ny + 0.5)
  // Rook, always in the middle, pointing as Rook faces.
  ctx.save()
  ctx.translate(size / 2, size / 2)
  ctx.rotate(-(w.hero.face - w.camYaw))
  ctx.fillStyle = '#ff5a3a'
  ctx.strokeStyle = '#000'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, -6)
  ctx.lineTo(4.5, 5)
  ctx.lineTo(-4.5, 5)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.restore()
  ctx.strokeStyle = 'rgba(255,255,255,0.8)'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(size / 2, size / 2, size / 2 - 1, 0, Math.PI * 2)
  ctx.stroke()
}

function render() {
  if (!renderer || !canvas.value) return
  const w = world.value
  if (fixedArea !== w.area.id) enterArea()
  buildFrame(w, frame, time, (solid, see) => fx.draw(solid, see))
  const aspect = canvas.value.width / canvas.value.height
  const matrix = camera(rig.eye, rig.at, aspect, rig.fov, rig.up, 0.3, 320)
  renderer.draw(matrix, rig.eye, frame, lookOf(w, time))
  // The speech bubble over whoever speaks.
  if (bubble.value && w.bubble) {
    const at = project(matrix, [w.bubble.x, w.bubble.y + 0.9, w.bubble.z], 100, 100)
    if (at) {
      bubble.value.x = Math.max(14, Math.min(86, at.x))
      bubble.value.y = Math.max(16, Math.min(90, at.y))
    }
  }
  drawMap()
}
useFixedLoop(tick, render, paused)

function fit() {
  const holder = stage.value
  const element = canvas.value
  if (!holder || !element) return
  const area = holder.closest<HTMLElement>('[data-game-area]')
  const reserve = touch.value ? 190 : 34
  const room = Math.max(240, (area?.clientHeight || window.innerHeight * 0.8) - reserve)
  const width = holder.parentElement!.clientWidth
  const height = Math.min(room, Math.max(240, width * 0.6))
  holder.style.height = `${height}px`
  // Sharp on every screen, but not more pixels than a phone can fill sixty times a second.
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const scale = Math.min(dpr, Math.sqrt(2_400_000 / Math.max(1, width * height)))
  element.width = Math.round(width * scale)
  element.height = Math.round(height * scale)
  render()
}

let observer: ResizeObserver | undefined
onMounted(() => {
  try {
    renderer = new Renderer(canvas.value!, { antialias: true })
  } catch {
    failed.value = true
  }
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  window.addEventListener('blur', letGo)
  observer = new ResizeObserver(fit)
  observer.observe(stage.value!.parentElement!)
  const area = stage.value!.closest('[data-game-area]')
  if (area) observer.observe(area)
  rig.step(world.value, DT)
  fit()
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKey)
  window.removeEventListener('blur', letGo)
  observer?.disconnect()
  renderer?.dispose()
})

// ── What the screen shows ────────────────────────────────────────────────────

/** Hearts in halves: full, half, empty. */
const hearts = computed(() => Array.from({ length: hud.max / 2 }, (_, k) => (hud.hp >= (k + 1) * 2 ? 'full' : hud.hp === k * 2 + 1 ? 'half' : 'empty')))
/** The compass across the top: the eight winds within 80° either side of the way the camera looks. */
const WINDS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const
const WIND_FALLBACK = { n: 'N', ne: 'NE', e: 'E', se: 'SE', s: 'S', sw: 'SW', w: 'W', nw: 'NW' }
const compass = computed(() => {
  const marks: { key: string; label: string; at: number; main: boolean }[] = []
  WINDS.forEach((wind, k) => {
    const off = Math.atan2(Math.sin((k * Math.PI) / 4 - hud.heading), Math.cos((k * Math.PI) / 4 - hud.heading))
    if (Math.abs(off) > 1.4) return
    marks.push({ key: wind, label: te(`games.vale.compass.${wind}`) ? t(`games.vale.compass.${wind}`) : WIND_FALLBACK[wind], at: off / 1.4, main: k % 2 === 0 })
  })
  return marks
})
const itemCount = computed(() => (hud.item === 'sling' ? hud.seeds : hud.item === 'bombs' ? hud.bombs : undefined))
const actionLabel = computed(() => (hud.action ? t(`games.vale.actions.${hud.action}`) : ''))
const BUTTONS: { button: Button; size: 'big' | 'small'; key: string }[] = [
  { button: 'lock', size: 'small', key: 'lock' },
  { button: 'swap', size: 'small', key: 'swap' },
  { button: 'item', size: 'small', key: 'item' },
  { button: 'shield', size: 'small', key: 'shield' },
  { button: 'roll', size: 'big', key: 'roll' },
  { button: 'jump', size: 'big', key: 'jump' },
  { button: 'sword', size: 'big', key: 'act' },
]
</script>

<template>
  <div class="grid w-full justify-items-center gap-1" data-vale>
    <div class="w-full">
      <div
        ref="stage"
        class="relative mx-auto w-full touch-none overflow-hidden border-2 border-foreground bg-black shadow-[4px_4px_0_var(--hard-shadow)] select-none"
        data-vale-stage
        @contextmenu.prevent
        @pointerdown="dragDown"
        @pointermove="dragMove"
        @pointerup="dragUp"
        @pointercancel="dragUp"
        @wheel.prevent="wheel"
      >
        <canvas ref="canvas" class="absolute inset-0 block h-full w-full" :aria-label="t('games.vale.name')" data-vale-screen />
        <p v-if="failed" class="absolute inset-0 m-0 grid place-items-center p-6 text-center text-sm text-white">{{ t('games.vale.noWebgl') }}</p>
        <!-- Hearts, heart pieces, embers and keys. -->
        <!-- The compass: north in red, the way the camera looks under the mark. -->
        <div v-if="hud.area === 'vale'" class="pointer-events-none absolute top-1.5 left-1/2 h-7 w-[min(260px,45%)] -translate-x-1/2 overflow-hidden border-2 border-black bg-[#2a1a10]/60 font-mono text-white shadow-[2px_2px_0_#000] [text-shadow:1px_1px_0_#000]" data-vale-compass>
          <span v-for="mark in compass" :key="mark.key" class="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 leading-none font-black" :class="[mark.main ? 'text-sm' : 'text-[10px] opacity-80', mark.key === 'n' ? 'text-[#ff5a3a]' : '']" :style="{ left: `${50 + mark.at * 50}%` }">{{ mark.label }}</span>
          <span class="absolute top-0 left-1/2 -translate-x-1/2 border-x-[5px] border-t-[6px] border-x-transparent border-t-[#ffd23a]" />
        </div>
        <div class="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 p-2 text-white [text-shadow:1px_1px_0_#000]">
          <div class="grid gap-1">
            <div class="flex max-w-[60vw] flex-wrap gap-0.5 text-xl leading-none drop-shadow-[1px_1px_0_#000]" :aria-label="t('games.vale.hearts', { hp: hud.hp / 2, max: hud.max / 2 })" data-vale-hearts>
              <span v-for="(heart, k) in hearts" :key="k" class="relative inline-block">
                <GameIcon :name="heart === 'full' ? 'heart' : 'heartEmpty'" class="text-black" />
                <span v-if="heart === 'half'" class="absolute inset-0 w-1/2 overflow-hidden"><GameIcon name="heart" class="text-black" /></span>
              </span>
            </div>
            <div class="flex items-center gap-2 font-mono text-sm font-bold">
              <svg viewBox="0 0 20 20" class="size-5" :aria-label="t('games.vale.pieces', { n: hud.pieces })" data-vale-pieces>
                <circle cx="10" cy="10" r="8.5" fill="rgba(0,0,0,.45)" stroke="#000" stroke-width="1.5" />
                <path v-if="hud.pieces >= 1" d="M10 10V1.5A8.5 8.5 0 0 1 18.5 10z" fill="#ff5a7a" />
                <path v-if="hud.pieces >= 2" d="M10 10h8.5A8.5 8.5 0 0 1 10 18.5z" fill="#ff5a7a" />
                <path v-if="hud.pieces >= 3" d="M10 10v8.5A8.5 8.5 0 0 1 1.5 10z" fill="#ff5a7a" />
                <path d="M10 1.5v17M1.5 10h17" stroke="#000" stroke-width="1" />
              </svg>
              <span class="flex items-center gap-1 text-[#ffb040]" data-vale-embers>
                <svg viewBox="0 0 20 20" class="size-4"><path d="M10 1l6 9-6 9-6-9z" fill="#ff7a2a" stroke="#000" stroke-width="1.5" /><path d="M10 4l3 6-3 5" fill="none" stroke="#ffd0a0" stroke-width="1.2" /></svg>{{ hud.embers }}
              </span>
              <span v-if="hud.keys > 0 || hud.bigKey" class="flex items-center gap-1 text-[#ffd23a]" data-vale-keys>
                <svg viewBox="0 0 20 20" class="size-4"><circle cx="6" cy="10" r="3.5" fill="none" stroke="#ffd23a" stroke-width="2.4" /><path d="M9.5 10H18M15 10v3M17.5 10v2.5" stroke="#ffd23a" stroke-width="2.4" /></svg>{{ hud.keys }}<span v-if="hud.bigKey" class="text-base">★</span>
              </span>
              <span v-if="hud.potion" class="text-[#ff6a8a]" data-vale-potion>
                <svg viewBox="0 0 20 20" class="size-4"><path d="M8 2h4v5l4 7a3 3 0 0 1-3 4H7a3 3 0 0 1-3-4l4-7z" fill="#ff6a8a" stroke="#000" stroke-width="1.5" /></svg>
              </span>
            </div>
          </div>
          <canvas v-show="showMap" ref="minimap" width="120" height="120" class="size-[92px] sm:size-[120px]" data-vale-map />
        </div>
        <!-- The item at hand, and what A does. -->
        <div v-if="hud.items" class="pointer-events-none absolute right-2 bottom-2 grid justify-items-center gap-0.5" data-vale-item>
          <div class="relative grid size-14 place-items-center border-2 border-black bg-[#2a1a10]/75 shadow-[2px_2px_0_#000]">
            <svg v-if="hud.item === 'sling'" viewBox="0 0 24 24" class="size-9"><path d="M12 22V13M12 13L6 4M12 13l6-9" stroke="#8a5a32" stroke-width="3" stroke-linecap="round" fill="none" /><path d="M6 4q6 7 12 0" stroke="#e8d8a0" stroke-width="1.5" fill="none" /></svg>
            <svg v-else-if="hud.item === 'bombs'" viewBox="0 0 24 24" class="size-9"><circle cx="11" cy="14" r="7" fill="#2a2a3a" stroke="#000" stroke-width="1.5" /><circle cx="8.5" cy="11.5" r="2" fill="#6a6a8a" /><path d="M15 8l3-3" stroke="#c8a060" stroke-width="2" /><circle cx="19" cy="4" r="2" fill="#ffd23a" /></svg>
            <svg v-else viewBox="0 0 24 24" class="size-9"><path d="M4 18L12 4l8 14-3 1-5-9-5 9z" fill="#e0a030" stroke="#000" stroke-width="1.5" stroke-linejoin="round" /><circle cx="12" cy="5.5" r="1.6" fill="#c04a2a" /></svg>
            <span v-if="itemCount !== undefined" class="absolute -right-1.5 -bottom-1.5 border-2 border-black bg-white px-1 font-mono text-xs leading-tight font-black text-black">{{ itemCount }}</span>
          </div>
          <span v-if="!touch" class="font-mono text-[0.65rem] font-bold text-white [text-shadow:1px_1px_0_#000]">F · R</span>
        </div>
        <div v-if="!touch && hud.action && hud.action !== 'sword'" class="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 border-2 border-black bg-[#fff8e8] px-2 py-0.5 font-mono text-xs font-bold text-[#2a1a10] shadow-[2px_2px_0_#000]" data-vale-action>J · {{ actionLabel }}</div>
        <Transition enter-from-class="opacity-0 scale-110" leave-to-class="opacity-0" enter-active-class="transition duration-300" leave-active-class="transition duration-500">
          <div v-if="shout" :key="shout.text" class="pointer-events-none absolute inset-x-4 top-[20%] text-center font-black text-white [text-shadow:2px_2px_0_#000,0_0_12px_rgba(0,0,0,.6)]" :class="shout.big ? 'text-2xl tracking-[0.25em] uppercase sm:text-3xl' : 'text-lg sm:text-xl'" data-vale-banner>
            <span v-if="shout.big" class="mx-auto mb-1 block h-0.5 w-24 bg-[#ffb040]" />{{ shout.text }}<span v-if="shout.big" class="mx-auto mt-1 block h-0.5 w-24 bg-[#ffb040]" />
          </div>
        </Transition>
        <div
          v-if="bubble"
          class="pointer-events-none absolute max-w-[64%] min-w-[9rem] -translate-x-1/2 -translate-y-full border-2 border-[#2a1a10] bg-[#fff8e8] px-2.5 py-1.5 text-sm leading-snug text-[#2a1a10] shadow-[3px_3px_0_#2a1a10]"
          :style="{ left: `${bubble.x}%`, top: `${bubble.y}%` }"
          data-vale-bubble
        >
          <b class="block text-[0.65rem] tracking-wider uppercase opacity-70">{{ t(`games.vale.names.${bubble.who}`) }}</b>
          {{ bubble.text }}
        </div>
      </div>
    </div>
    <!-- The touch pad: a stick on the left, the buttons on the right. -->
    <div v-if="touch" class="flex w-full max-w-[680px] items-end justify-between gap-3 px-1 pt-1 select-none" data-vale-pad>
      <div class="relative size-32 shrink-0 touch-none rounded-full border-2 border-foreground/40 bg-foreground/5" data-vale-stick @pointerdown.prevent="stickDown" @pointermove="stickMove" @pointerup="stickUp" @pointercancel="stickUp">
        <span class="pointer-events-none absolute top-1/2 left-1/2 size-12 rounded-full border-2 border-foreground bg-primary/80" :style="{ transform: `translate(calc(-50% + ${stick.x * 40}px), calc(-50% + ${stick.y * 40}px))` }" />
      </div>
      <div class="grid grid-cols-4 items-end gap-1.5">
        <button
          v-for="each in BUTTONS"
          :key="each.button"
          type="button"
          class="touch-none border-2 border-foreground bg-card px-0.5 text-[0.6rem] leading-tight font-black uppercase shadow-[3px_3px_0_var(--hard-shadow)]"
          :class="[each.size === 'big' ? 'h-14 w-16' : 'h-10 w-16', touched[each.button] ? 'translate-y-0.5 bg-primary! shadow-none' : '', each.button === 'sword' ? 'col-start-4 row-span-1' : '']"
          :aria-label="t(`games.vale.${each.key}`)"
          :data-vale-button="each.button"
          @pointerdown.prevent="tap(each.button, true)"
          @pointerup="tap(each.button, false)"
          @pointercancel="tap(each.button, false)"
          @pointerleave="tap(each.button, false)"
          @contextmenu.prevent
        >{{ each.button === 'sword' && actionLabel ? actionLabel : t(`games.vale.${each.key}`) }}</button>
      </div>
    </div>
  </div>
</template>
