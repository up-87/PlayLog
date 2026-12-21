<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { bestScore, notForGame } from '../controls'
import { usePixelScreen } from '../pixels'
import { Random } from '../random'
import { useGamePaused, type GameProps, type GameResult } from '../registry'
import { FIRE_RATE, GROUND, newGame, pan, PAN, PARALLAX, reload, RELOAD, SCALE, screenX, shoot, spanOf, step, VIEW_H, VIEW_W, type Depth, type Target } from './logic'

const props = defineProps<GameProps>()
const emit = defineEmits<{ finished: [result: GameResult] }>()
const paused = useGamePaused()
const { t } = useI18n()

const W = VIEW_W
const H = VIEW_H
/** Carnage, kept on this device: a machine gun that never runs dry. */
const SETTINGS_KEY = 'playlog.fowl.settings'
function readCarnage() {
  try {
    return (JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as { carnage?: boolean }).carnage === true
  } catch {
    return false
  }
}
const carnage = ref(readCarnage())
const settingsOpen = ref(false)
const game = newGame(props.seed, props.level, carnage.value)
/** Once carnage was on in a game, its score counts for no record. */
let unranked = carnage.value

function toggleCarnage() {
  carnage.value = !carnage.value
  game.carnage = carnage.value
  if (carnage.value) {
    unranked = true
    game.reloading = 0
    game.shells = game.maxShells
  }
  firing = false
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ carnage: carnage.value }))
  } catch {
    // Then for this game only.
  }
  sync()
}
const hud = ref({ time: game.time, score: 0, shells: game.shells, reloading: false })
const best = bestScore(`playlog.fowl.best.${props.level}`)
const bestShown = ref(best.get())
const canvas = ref<HTMLCanvasElement | null>(null)
let frame = 0
let last = 0
let ended = false
/** Where the sight is, on the screen; hidden until a mouse moves over it. */
const sight = { x: W / 2, y: H / 2, shown: false }
/** Panning held by keys or the buttons: -1, 0 or 1. */
let held = 0
let edge = 0
let emptyFlash = 0
/** The machine gun held down, and the time to its next shot. */
let firing = false
let fireIn = 0

type Bit = { x: number; y: number; vx: number; vy: number; life: number; color: string; depth: Depth }
let bits: Bit[] = []
type Pop = { x: number; y: number; depth: Depth; text: string; color: string; life: number }
let popups: Pop[] = []
let flashes: { x: number; y: number; life: number }[] = []

function sync() {
  hud.value = { time: Math.ceil(game.time), score: game.score, shells: game.shells, reloading: game.reloading > 0 }
}

function tick(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000))
  last = now
  if (!paused.value && !game.over) {
    pan(game, (held * 200 + edge) * dt)
    step(game, dt)
    if (firing && game.carnage) {
      fireIn -= dt
      while (fireIn <= 0) {
        // A machine gun spreads a little.
        fire(sight.x + (Math.random() - 0.5) * 5, sight.y + (Math.random() - 0.5) * 5)
        fireIn += 1 / FIRE_RATE
      }
    }
    for (const bit of bits) {
      bit.vy += 120 * dt
      bit.x += bit.vx * dt
      bit.y += bit.vy * dt
      bit.vx *= 0.96
      bit.life -= dt
    }
    bits = bits.filter(bit => bit.life > 0).slice(-500)
    for (const pop of popups) {
      pop.y -= 14 * dt
      pop.life -= dt
    }
    popups = popups.filter(pop => pop.life > 0)
    for (const flash of flashes) flash.life -= dt
    flashes = flashes.filter(flash => flash.life > 0)
    emptyFlash = Math.max(0, emptyFlash - dt)
    sync()
    if (game.over && !ended) finish()
  }
  screen.draw()
  frame = requestAnimationFrame(tick)
}

function finish() {
  ended = true
  firing = false
  if (unranked) {
    // No record for a score shot with a machine gun.
    window.setTimeout(() => emit('finished', { outcome: 'DONE', text: t('games.fowl.carnageResult', { score: game.score }) }), 1200)
    return
  }
  if (best.offer(game.score)) bestShown.value = game.score
  window.setTimeout(() => emit('finished', { outcome: 'DONE', score: game.score }), 1200)
}

/** Starts the machine gun at once, firing on while held. */
function startFiring() {
  firing = true
  fireIn = 0
}

function fire(x: number, y: number) {
  const shot = shoot(game, x, y)
  if (shot.result === 'empty') emptyFlash = 0.4
  if (shot.result === 'empty' || shot.result === 'busy') return
  flashes.push({ x, y, life: 0.12 })
  if (shot.result === 'hit') {
    const target = shot.target
    const layerX = x + game.view * PARALLAX[target.depth]!
    const colors = target.kind === 'balloon' ? ['#ff4a5a', '#fffdf4'] : target.kind === 'sheep' ? ['#fffdf4', '#e8e2d0'] : target.kind === 'gold' ? ['#ffd23f', '#fff2a8'] : ['#8a7a68', '#c9bba8', '#2f8a3e']
    const count = target.kind === 'sheep' ? 6 : game.carnage ? 20 : 12
    for (let n = 0; n < count; n++) {
      const angle = (n / count) * Math.PI * 2
      const speed = (20 + ((n * 37) % 30)) * (target.depth === 2 ? 0.5 : 1)
      bits.push({ x: layerX, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 30, life: 0.9, color: colors[n % colors.length]!, depth: target.depth })
    }
    const text = shot.seconds ? `+${shot.seconds}s` : shot.points > 0 ? `+${shot.points}` : `${shot.points}`
    popups.push({ x: layerX, y: y - 8, depth: target.depth, text, color: shot.points < 0 ? '#ff4040' : shot.seconds ? '#5ad1ff' : '#ffd23f', life: 1 })
  }
  sync()
}

function doReload() {
  if (reload(game)) sync()
}

// ---- Input: a mouse aims and clicks, pans at the screen's edges; a finger taps to shoot and drags to pan ----

let touch: { id: number; x: number; y: number; moved: boolean } | undefined

function onDown(event: PointerEvent) {
  settingsOpen.value = false
  const at = screen.toScreen(event.clientX, event.clientY)
  if (event.pointerType === 'mouse') {
    sight.x = at.x
    sight.y = at.y
    sight.shown = true
    if (event.button === 0 && game.carnage) startFiring()
    else if (event.button === 2) doReload()
    else if (event.button === 0) {
      if (inShells(at.x, at.y)) doReload()
      else fire(at.x, at.y)
    }
    return
  }
  touch = { id: event.pointerId, x: at.x, y: at.y, moved: false }
  ;(event.target as HTMLElement).setPointerCapture?.(event.pointerId)
  if (game.carnage) {
    // A finger held down fires where it is, and aims as it moves; the arrows pan.
    sight.x = at.x
    sight.y = at.y
    sight.shown = true
    startFiring()
  }
}
function onMove(event: PointerEvent) {
  const at = screen.toScreen(event.clientX, event.clientY)
  if (event.pointerType === 'mouse') {
    sight.x = at.x
    sight.y = at.y
    sight.shown = true
    const zone = 20
    edge = at.x < zone ? -260 * (1 - Math.max(0, at.x) / zone) : at.x > W - zone ? 260 * (1 - Math.max(0, W - at.x) / zone) : 0
    return
  }
  if (!touch || touch.id !== event.pointerId) return
  if (game.carnage) {
    sight.x = at.x
    sight.y = at.y
    return
  }
  const dx = at.x - touch.x
  if (!touch.moved && Math.abs(dx) < 6) return
  touch.moved = true
  // The scene follows the finger, as a page does.
  pan(game, -dx * 1.4)
  touch.x = at.x
}
function onUp(event: PointerEvent) {
  if (!touch || touch.id !== event.pointerId) return
  const at = screen.toScreen(event.clientX, event.clientY)
  const tapped = !touch.moved
  touch = undefined
  if (game.carnage) {
    firing = false
    sight.shown = false
    return
  }
  if (!tapped) return
  sight.x = at.x
  sight.y = at.y
  if (inShells(at.x, at.y)) doReload()
  else fire(at.x, at.y)
}
/** A mouse button let go anywhere stops the machine gun; a finger is let go in [onUp]. */
function stopFiring(event: PointerEvent) {
  if (event.pointerType === 'mouse') firing = false
}
function onLeave() {
  edge = 0
  sight.shown = false
}
const inShells = (x: number, y: number) => x > W - 8 - game.maxShells * 5 && y > H - 16

function onKey(event: KeyboardEvent) {
  if (notForGame(event)) return
  if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A') held = -1
  else if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D') held = 1
  else if (event.key === ' ' && game.carnage) {
    if (!event.repeat) startFiring()
  } else if (event.key === ' ' || event.key === 'r' || event.key === 'R') doReload()
  else return
  event.preventDefault()
}
function onKeyUp(event: KeyboardEvent) {
  if (event.key === ' ') firing = false
  if ((held < 0 && ['ArrowLeft', 'a', 'A'].includes(event.key)) || (held > 0 && ['ArrowRight', 'd', 'D'].includes(event.key))) held = 0
}

// ---- The scenery, drawn once per layer from the seed ----

const scenery = new Random(props.seed, 'fowl-scenery')
function layer(depth: Depth, draw: (context: CanvasRenderingContext2D, width: number) => void) {
  const art = document.createElement('canvas')
  art.width = Math.ceil(spanOf(depth))
  art.height = H
  draw(art.getContext('2d')!, art.width)
  return art
}
const hillAt = (x: number, waves: [number, number, number][]) => waves.reduce((sum, [amp, length, phase]) => sum + amp * Math.sin(x / length + phase), 0)

const FAR = layer(2, (context, width) => {
  const waves: [number, number, number][] = [[6, 40, scenery.next() * 6], [3, 13, scenery.next() * 6]]
  for (let x = 0; x < width; x++) {
    const top = Math.round(76 + hillAt(x, waves))
    context.fillStyle = '#7fa8a0'
    context.fillRect(x, top, 1, H - top)
    // Little trees along the far ridge.
    if (scenery.next() < 0.08) {
      context.fillStyle = '#5f8a80'
      context.fillRect(x, top - 3, 2, 3)
    }
  }
})
const MILL_X = 0.62
const MID = layer(1, (context, width) => {
  const waves: [number, number, number][] = [[5, 55, scenery.next() * 6], [2, 17, scenery.next() * 6]]
  const tops: number[] = []
  for (let x = 0; x < width; x++) {
    const top = Math.round(94 + hillAt(x, waves))
    tops.push(top)
    context.fillStyle = '#6aa64a'
    context.fillRect(x, top, 1, H - top)
    context.fillStyle = '#80b85c'
    context.fillRect(x, top, 1, 1)
  }
  // A farmhouse with a red roof.
  const farm = Math.round(width * (0.2 + scenery.next() * 0.2))
  const ground = tops[farm]!
  context.fillStyle = '#efe3c8'
  context.fillRect(farm, ground - 9, 16, 10)
  context.fillStyle = '#b8402e'
  for (let n = 0; n < 6; n++) context.fillRect(farm - 2 + n, ground - 10 - n, 20 - n * 2, 1)
  context.fillStyle = '#5a3a24'
  context.fillRect(farm + 7, ground - 5, 3, 5)
  context.fillStyle = '#5ad1ff'
  context.fillRect(farm + 2, ground - 7, 3, 2)
  context.fillRect(farm + 12, ground - 7, 3, 2)
  // The windmill's tower; its sails turn as it is drawn.
  const mill = Math.round(width * MILL_X)
  const base = tops[mill]!
  context.fillStyle = '#d9d0bc'
  for (let n = 0; n < 22; n++) context.fillRect(mill - 4 + Math.floor(n / 8), base - n, 9 - Math.floor(n / 8) * 2, 1)
  context.fillStyle = '#8a5a3a'
  context.fillRect(mill - 3, base - 24, 7, 3)
  context.fillStyle = '#5a3a24'
  context.fillRect(mill - 1, base - 4, 3, 4)
})
const millTop = { x: Math.round(spanOf(1) * MILL_X), y: 0 }
{
  // Where the sails' hub sits: atop the tower at the hill's height there.
  const context = MID.getContext('2d')!
  const column = context.getImageData(millTop.x, 0, 1, H).data
  let y = 0
  while (y < H && column[y * 4 + 3] === 0) y++
  millTop.y = y + 1
}
const NEAR = layer(0, (context, width) => {
  for (let x = 0; x < width; x++) {
    const top = Math.round(110 + Math.sin(x / 70) * 2 + Math.sin(x / 23) * 1)
    context.fillStyle = '#4f8f2f'
    context.fillRect(x, top, 1, H - top)
    context.fillStyle = '#5ea83a'
    context.fillRect(x, top, 1, 2)
    if (scenery.next() < 0.25) {
      context.fillStyle = '#3f7a25'
      context.fillRect(x, top + 3 + scenery.int(H - top - 4), 1, 2)
    }
  }
  // A fence along the meadow.
  context.fillStyle = '#9a7650'
  for (let x = 4; x < width; x += 14) context.fillRect(x, 106, 2, 9)
  context.fillRect(0, 108, width, 1)
  context.fillRect(0, 111, width, 1)
  // A haystack and a big tree.
  const hay = Math.round(width * (0.15 + scenery.next() * 0.2))
  context.fillStyle = '#e0b84a'
  for (let n = 0; n < 9; n++) context.fillRect(hay - n * 1.4, 112 + n, 4 + n * 2.8, 1)
  context.fillStyle = '#c89a30'
  context.fillRect(hay - 4, 117, 12, 1)
  const tree = Math.round(width * (0.65 + scenery.next() * 0.2))
  context.fillStyle = '#6a4428'
  context.fillRect(tree - 3, 82, 6, 34)
  for (const [dx, dy, radius, color] of [[0, 66, 18, '#2f7a2a'], [-12, 74, 12, '#2f7a2a'], [13, 72, 13, '#2f7a2a'], [-4, 60, 10, '#3c8f34'], [6, 64, 9, '#3c8f34']] as const) {
    context.fillStyle = color
    for (let y = -radius; y <= radius; y++) {
      const half = Math.round(Math.sqrt(radius * radius - y * y))
      context.fillRect(tree + dx - half, dy + y, half * 2, 1)
    }
  }
})

// ---- Sprites ----

const DUCK = {
  up: ['....ww..........', '....www.........', '.....www....gg..', '.....wwww..gkgg.', 'k.bbbwwwbbWggyy.', 'kkbbbbbbbbccc...', '.kbbbbbbbccc....', '..bbbbbbbbc.....', '...bbbbbbb......', '................'],
  down: ['................', '................', '............gg..', '...........gkgg.', 'k.bbbbbbbbWggyy.', 'kkbbbwwwbbccc...', '.kbbbwwwwccc....', '..bbbwwwwbc.....', '...bbbwww.......', '......ww........'],
}
const SMALL = { up: ['..w.....', '.www..g.', 'kbbbbWgy', '.bbbbcc.', '........'], down: ['........', '......g.', 'kbbbbWgy', '.bwwbcc.', '..ww....'] }
const DUCK_COLORS = { g: '#2f8a3e', y: '#ffc23d', b: '#8a7a68', c: '#8a4a2a', w: '#c9bba8', k: '#2a2a2a', W: '#fffdf4' }
const GOLD_COLORS = { g: '#ffe066', y: '#ff9a2e', b: '#e0a820', c: '#c88a10', w: '#fff2a8', k: '#8a6000', W: '#fffdf4' }
const SHEEP = [
  ['..wwwwwwww..', '.wwwwwwwwwwk', 'wwwwwwwwwwkk', 'wwwwwwwwwwk.', '.wwwwwwwww..', '..k.k..k.k..', '..k.k..k.k..'],
  ['..wwwwwwww..', '.wwwwwwwwwwk', 'wwwwwwwwwwkk', 'wwwwwwwwwwk.', '.wwwwwwwww..', '.k..k.k..k..', '.k..k.k..k..'],
]
const SHEEP_COLORS = { w: '#f4f0e4', k: '#2a2a2a' }
const flip = (rows: string[]) => rows.map(row => [...row].reverse().join(''))

/** Draws [rows] of pixels [scale] times as large, centred on [x], [y]. */
function draw(context: CanvasRenderingContext2D, rows: string[], x: number, y: number, colors: Record<string, string>, scale = 1, upside = false) {
  const width = rows[0]!.length * scale
  const left = Math.round(x - width / 2)
  const top = Math.round(y - (rows.length * scale) / 2)
  rows.forEach((row, j) => {
    const line = upside ? rows.length - 1 - j : j
    for (let i = 0; i < row.length; i++) {
      const color = colors[row[i]!]
      if (!color) continue
      context.fillStyle = color
      context.fillRect(left + i * scale, top + line * scale, scale, scale)
    }
  })
}

const DIGITS: Record<string, string[]> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'], '1': ['.#.', '##.', '.#.', '.#.', '###'], '2': ['###', '..#', '###', '#..', '###'], '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'], '5': ['###', '#..', '###', '..#', '###'], '6': ['###', '#..', '###', '#.#', '###'], '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'], '9': ['###', '#.#', '###', '..#', '###'], '+': ['...', '.#.', '###', '.#.', '...'], '-': ['...', '...', '###', '...', '...'],
  s: ['...', '.##', '##.', '.##', '##.'],
}
function text(context: CanvasRenderingContext2D, value: string, x: number, y: number, color: string) {
  const left = Math.round(x - (value.length * 4) / 2)
  ;[...value].forEach((char, n) => {
    const glyph = DIGITS[char]
    if (!glyph) return
    draw(context, glyph, left + n * 4 + 1.5, y, { '#': '#1b1b1b' })
    draw(context, glyph, left + n * 4 + 0.5, y - 1, { '#': color })
  })
}

function mix(a: string, b: string, share: number) {
  const parse = (hex: string) => [1, 3, 5].map(n => parseInt(hex.slice(n, n + 2), 16))
  const [from, to] = [parse(a), parse(b)]
  return `rgb(${from.map((value, n) => Math.round(value + (to[n]! - value) * share)).join(',')})`
}

function paintTarget(context: CanvasRenderingContext2D, target: Target) {
  const x = screenX(game, target)
  if (x < -40 || x > W + 40) return
  if (target.kind === 'sheep') {
    draw(context, target.vx > 0 ? SHEEP[Math.floor(target.age * (target.fleeing ? 12 : 3)) % 2]! : flip(SHEEP[Math.floor(target.age * (target.fleeing ? 12 : 3)) % 2]!), x, target.y - 4, SHEEP_COLORS)
    return
  }
  if (target.kind === 'balloon') {
    const size = target.depth === 0 ? 2 : 1
    if (target.falling !== undefined) {
      // Burst: only the basket falls.
      context.fillStyle = '#8a5a3a'
      context.fillRect(Math.round(x - 2 * size), Math.round(target.y), 4 * size, 3 * size)
      return
    }
    for (let y = -7; y <= 7; y++) {
      const half = Math.round(Math.sqrt(49 - y * y) * (y > 3 ? 1 - (y - 3) / 6 : 1))
      for (let i = -half; i < half; i++) {
        context.fillStyle = Math.floor((i + 7) / 3) % 2 ? '#ff4a5a' : '#fffdf4'
        context.fillRect(Math.round(x + i * size), Math.round(target.y + y * size - 2 * size), size, size)
      }
    }
    context.fillStyle = '#5a3a24'
    context.fillRect(Math.round(x - 2 * size), Math.round(target.y + 6 * size), 1, 4 * size)
    context.fillRect(Math.round(x + 1 * size), Math.round(target.y + 6 * size), 1, 4 * size)
    context.fillStyle = '#8a5a3a'
    context.fillRect(Math.round(x - 2 * size), Math.round(target.y + 9 * size), 4 * size, 3 * size)
    return
  }
  const colors = target.kind === 'gold' ? GOLD_COLORS : DUCK_COLORS
  const falling = target.falling !== undefined
  const flap = falling ? 'down' : Math.floor(target.age * (target.kind === 'gold' ? 14 : 8)) % 2 ? 'up' : 'down'
  const scale = SCALE[target.depth]!
  const rows = scale < 1 ? SMALL[flap] : DUCK[flap]
  const facing = target.vx > 0 ? rows : flip(rows)
  if (target.down !== undefined && target.down > 1.1 && Math.floor(target.down * 12) % 2) return
  draw(context, facing, x, target.y, colors, Math.max(1, scale), falling)
  if (target.kind === 'gold' && !falling && Math.floor(target.age * 10) % 3 === 0) {
    context.fillStyle = '#fffdf4'
    context.fillRect(Math.round(x - target.vx / 6), Math.round(target.y), 1, 1)
  }
}

function paint(context: CanvasRenderingContext2D) {
  // The sky goes towards evening as the time runs out.
  const evening = Math.min(1, game.elapsed / Math.max(game.elapsed + game.time, 1))
  const sky = context.createLinearGradient(0, 0, 0, 90)
  sky.addColorStop(0, mix('#5fb4ec', '#3a3a7a', evening))
  sky.addColorStop(1, mix('#d8f0ff', '#ff9a5a', evening))
  context.fillStyle = sky
  context.fillRect(0, 0, W, H)
  const sunY = 20 + evening * 50
  context.fillStyle = mix('#fff4b0', '#ff7a3a', evening)
  for (let y = -6; y <= 6; y++) {
    const half = Math.round(Math.sqrt(36 - y * y))
    context.fillRect(Math.round(190 - game.view * 0.1 - half), Math.round(sunY + y), half * 2, 1)
  }
  // Clouds drifting.
  context.fillStyle = mix('#ffffff', '#ffc8a0', evening)
  for (const [x0, y, size] of [[20, 18, 10], [140, 30, 7], [260, 14, 12], [380, 26, 8]] as const) {
    const x = ((x0 + game.elapsed * 3 - game.view * 0.2) % 440 + 440) % 440 - 40
    context.fillRect(Math.round(x), y, size * 3, 3)
    context.fillRect(Math.round(x + size * 0.6), y - 3, size * 1.6, 3)
  }
  const at = (depth: Depth) => Math.round(game.view * PARALLAX[depth]!)
  context.drawImage(FAR, -at(2), 0)
  for (const target of game.targets) if (target.depth === 2) paintTarget(context, target)
  context.drawImage(MID, -at(1), 0)
  // The windmill's sails.
  const hub = { x: millTop.x - at(1), y: millTop.y - 2 }
  context.fillStyle = '#efe6d2'
  for (let n = 0; n < 4; n++) {
    const angle = game.elapsed * 1.2 + (n * Math.PI) / 2
    for (let r = 2; r < 15; r++) context.fillRect(Math.round(hub.x + Math.cos(angle) * r), Math.round(hub.y + Math.sin(angle) * r), r > 5 ? 2 : 1, r > 5 ? 2 : 1)
  }
  context.fillStyle = '#5a3a24'
  context.fillRect(hub.x - 1, hub.y - 1, 2, 2)
  for (const target of game.targets) if (target.depth === 1) paintTarget(context, target)
  context.drawImage(NEAR, -at(0), 0)
  for (const target of game.targets) if (target.depth === 0 && target.kind === 'sheep') paintTarget(context, target)
  for (const target of game.targets) if (target.depth === 0 && target.kind !== 'sheep') paintTarget(context, target)
  for (const bit of bits) {
    context.fillStyle = bit.color
    context.fillRect(Math.round(bit.x - at(bit.depth)), Math.round(Math.min(bit.y, GROUND[bit.depth]! + 2)), bit.depth === 2 ? 1 : 2, 1)
  }
  for (const pop of popups) text(context, pop.text, pop.x - at(pop.depth), pop.y, pop.color)
  for (const flash of flashes) {
    context.fillStyle = `rgba(255, 240, 180, ${flash.life * 6})`
    context.fillRect(Math.round(flash.x) - 3, Math.round(flash.y), 7, 1)
    context.fillRect(Math.round(flash.x), Math.round(flash.y) - 3, 1, 7)
  }
  if (game.carnage) {
    // A belt of cartridges that runs through the gun as it fires.
    const run = game.shots % 5
    context.fillStyle = '#1b1b1b'
    context.fillRect(W - 62, H - 13, 56, 10)
    for (let n = 0; n < 12; n++) {
      const x = W - 10 - n * 5 + run
      if (x < W - 62 || x > W - 9) continue
      context.fillStyle = '#e0b84a'
      context.fillRect(x, H - 11, 3, 5)
      context.fillStyle = '#b0702a'
      context.fillRect(x, H - 6, 3, 2)
    }
  } else {
    // The shells, bottom right: tap them to reload.
    const reloaded = game.reloading > 0 ? Math.floor((1 - game.reloading / RELOAD) * game.maxShells) : game.shells
    for (let n = 0; n < game.maxShells; n++) {
      const x = W - 8 - n * 5
      const full = n < reloaded
      context.fillStyle = emptyFlash > 0 && Math.floor(emptyFlash * 10) % 2 ? '#ff4040' : '#1b1b1b'
      context.fillRect(x - 1, H - 13, 5, 10)
      context.fillStyle = full ? '#d8323c' : '#555'
      context.fillRect(x, H - 12, 3, 6)
      context.fillStyle = full ? '#e0b84a' : '#777'
      context.fillRect(x, H - 6, 3, 2)
    }
  }
  // Arrows where the scene goes on.
  context.fillStyle = 'rgba(255, 253, 244, 0.7)'
  if (game.view > 2) for (let n = 0; n < 4; n++) context.fillRect(3 + n, H / 2 - n, 1, n * 2 + 1)
  if (game.view < PAN - 2) for (let n = 0; n < 4; n++) context.fillRect(W - 4 - n, H / 2 - n, 1, n * 2 + 1)
  if (sight.shown && !game.over) {
    const x = Math.round(sight.x)
    const y = Math.round(sight.y)
    for (const [color, offset] of [['#1b1b1b', 1], [game.reloading > 0 ? '#999' : '#ff3030', 0]] as const) {
      context.fillStyle = color
      for (let n = 0; n < 24; n++) {
        const angle = (n / 24) * Math.PI * 2
        context.fillRect(Math.round(x + Math.cos(angle) * 6) + offset, Math.round(y + Math.sin(angle) * 6) + offset, 1, 1)
      }
      context.fillRect(x - 9 + offset, y + offset, 5, 1)
      context.fillRect(x + 5 + offset, y + offset, 5, 1)
      context.fillRect(x + offset, y - 9 + offset, 1, 5)
      context.fillRect(x + offset, y + 5 + offset, 1, 5)
    }
  }
  if (game.over) {
    context.fillStyle = 'rgba(0, 0, 0, 0.45)'
    context.fillRect(0, 0, W, H)
  }
}

const screen = usePixelScreen(canvas, W, H, 150, paint)
onMounted(() => {
  last = performance.now()
  frame = requestAnimationFrame(tick)
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('pointerup', stopFiring)
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('pointerup', stopFiring)
})
</script>

<template>
  <div class="mx-auto grid w-full max-w-4xl justify-items-center gap-2" data-fowl>
    <div class="flex w-full items-baseline gap-3 font-mono text-sm font-black">
      <span :class="hud.time <= 10 ? 'text-destructive' : ''" data-time>⏱ {{ hud.time }}</span>
      <span v-if="carnage" class="border-2 border-foreground/80 bg-destructive px-1.5 text-xs text-white" :title="t('games.fowl.carnageHint')" data-carnage>{{ t('games.fowl.carnage') }}</span>
      <span v-else class="text-xs text-muted-foreground" data-best>{{ t('games.fowl.best', { score: bestShown }) }}</span>
      <span class="ml-auto text-lg tabular-nums" data-score>{{ String(hud.score).padStart(4, '0') }}</span>
    </div>
    <canvas ref="canvas" class="block cursor-none touch-none border-2 border-foreground/80 shadow-[4px_4px_0_var(--hard-shadow)]" :aria-label="t('games.fowl.name')" @pointerdown="onDown" @pointermove="onMove" @pointerup="onUp" @pointerleave="onLeave" @pointercancel="touch = undefined; firing = false" @contextmenu.prevent />
    <div class="flex w-full justify-center gap-2">
      <button type="button" class="border-2 border-foreground/80 bg-card px-4 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)] select-none" :aria-label="t('games.fowl.left')" data-pan-left @pointerdown="held = -1" @pointerup="held = 0" @pointerleave="held = 0" @pointercancel="held = 0">◀</button>
      <button type="button" class="border-2 border-foreground/80 px-4 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)] disabled:opacity-40" v-if="!carnage" :class="hud.shells === 0 ? 'bg-primary text-primary-foreground' : 'bg-card'" :disabled="hud.reloading || hud.shells === game.maxShells" data-reload @click="doReload">⟳ {{ t('games.fowl.reload') }}</button>
      <button type="button" class="border-2 border-foreground/80 bg-card px-4 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)] select-none" :aria-label="t('games.fowl.right')" data-pan-right @pointerdown="held = 1" @pointerup="held = 0" @pointerleave="held = 0" @pointercancel="held = 0">▶</button>
      <div class="relative">
        <button type="button" class="border-2 border-foreground/80 bg-card px-3 py-1.5 font-black shadow-[3px_3px_0_var(--hard-shadow)]" :aria-expanded="settingsOpen" aria-controls="fowl-settings" :aria-label="t('games.fowl.settings')" data-settings @click="settingsOpen = !settingsOpen">⚙</button>
        <div v-if="settingsOpen" id="fowl-settings" class="absolute right-0 bottom-full z-20 mb-2 grid w-72 gap-1 border-2 border-foreground/80 bg-card p-3 shadow-[4px_4px_0_var(--hard-shadow)]" data-settings-menu>
          <strong class="mb-1 text-sm">{{ t('games.fowl.settings') }}</strong>
          <label class="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-sm font-black">
            {{ t('games.fowl.carnage') }}
            <button
              type="button"
              role="switch"
              class="relative h-6 w-11 shrink-0 border-2 border-foreground/70 transition"
              :class="carnage ? 'bg-destructive' : 'bg-muted'"
              :aria-checked="carnage"
              data-setting="carnage"
              @click="toggleCarnage"
            ><span class="absolute top-0.5 size-4 bg-foreground transition-all" :class="carnage ? 'left-[1.4rem]' : 'left-0.5'" /></button>
          </label>
          <p class="m-0 border-t border-border pt-2 text-xs text-muted-foreground">{{ t('games.fowl.carnageHint') }}</p>
        </div>
      </div>
    </div>
  </div>
</template>
