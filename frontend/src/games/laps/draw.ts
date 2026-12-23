import { bake, hash, write, textWidth, type Art } from '../retro/gfx'
import { beside, CARS, LAPS, placeOf, PLAYER, ROAD, SAMPLES, WORLD_H, WORLD_W, type Car, type Race, type ThemeId, type Track } from './logic'

export const SCREEN_H = 192
/** As wide as the window lets it be, from the old 320 up to 480 pixels. */
export const screenWidth = (room: number) => Math.max(320, Math.min(480, room))

// ---- The six cars, each its own shape; seen from above, nose to the right ----

const ART: Record<string, readonly string[]> = {
  sunny: [
    '..kk....kk..',
    '.bbbbbbbbbb.',
    'bbbllbbbbbbw',
    'bsbllbbbbbbb',
    'bbbllbbbbbbw',
    '.bbbbbbbbbb.',
    '..kk....kk..',
  ],
  blaze: [
    '.kk......kk..',
    'dbbbbbbbbbbb.',
    'dbsbblllbbbbw',
    'dbsbblllbbbbb',
    'dbsbblllbbbbw',
    'dbbbbbbbbbbb.',
    '.kk......kk..',
  ],
  breeze: [
    '..kk...kk..',
    '.bbbbbbbbb.',
    'bbbllbbbbbw',
    'bbbllbsbbbb',
    'bbbllbbbbbw',
    '.bbbbbbbbb.',
    '..kk...kk..',
  ],
  sprout: [
    'kk.....kk.',
    'kkbbbbbkk.',
    '.bbbbbbbbw',
    '.bdlbbbbb.',
    '.bbbbbbbbw',
    'kkbbbbbkk.',
    'kk.....kk.',
  ],
  viper: [
    '.kk......kk..',
    'dbbbbbbbbbbb.',
    'dbbblllbbbbbb',
    'dssssssssssss',
    'dbbblllbbbbbb',
    'dbbbbbbbbbbb.',
    '.kk......kk..',
  ],
  tank: [
    '.kkk.....kkk..',
    'bbbbbbbbbddddd',
    'beeeeebllddddw',
    'beeeeebllddddd',
    'beeeeebllddddd',
    'beeeeebllddddw',
    'bbbbbbbbbddddd',
    '.kkk.....kkk..',
  ],
}

function shade(hex: string, by: number): string {
  const n = parseInt(hex.slice(1), 16)
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * by)))
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => f(v).toString(16).padStart(2, '0')).join('')}`
}

/** The art of car model [model]; in white for a ghost. */
export function carArt(model: number, ghost = false): Art {
  const car = CARS[model]!
  const color = ghost ? '#ffffff' : car.color
  return bake(ART[car.id]!, { k: '#1a1a1a', b: color, d: shade(color, 0.72), e: shade(color, 0.45), s: '#ffffff', l: '#9ad8ff', w: '#fff6c8' })
}

// ---- The four lands ----

type Look = { ground: string; check: string; fleck: string; runoff: string; curbs: [string, string]; road: string; mid: string; skid: string }
const LOOKS: Record<ThemeId, Look> = {
  meadow: { ground: '#4a9a3a', check: '#56a842', fleck: '#3e8a30', runoff: '#d8c48a', curbs: ['#ffffff', '#d83a3a'], road: '#5a5a66', mid: '#64646f', skid: 'rgba(20,20,28,0.22)' },
  dune: { ground: '#e2bf7a', check: '#dab371', fleck: '#c89a5a', runoff: '#c49a5c', curbs: ['#ffffff', '#e87a2a'], road: '#76685a', mid: '#807161', skid: 'rgba(40,24,10,0.22)' },
  frost: { ground: '#e8f0f8', check: '#dde7f3', fleck: '#c6d4e6', runoff: '#a8d0ec', curbs: ['#ffffff', '#3a7ae8'], road: '#6a7488', mid: '#75809a', skid: 'rgba(40,60,90,0.25)' },
  lava: { ground: '#2e2630', check: '#352b37', fleck: '#1e1820', runoff: '#4a3a3a', curbs: ['#1a1a1a', '#ffd23f'], road: '#4a4650', mid: '#544f5a', skid: 'rgba(0,0,0,0.3)' },
}
export const themeLook = (theme: ThemeId) => LOOKS[theme]

function nearRoad(track: Track, x: number, y: number, margin: number) {
  for (let k = 0; k < SAMPLES; k += 4) {
    const p = track.points[k]!
    if ((p.x - x) ** 2 + (p.y - y) ** 2 < margin ** 2) return true
  }
  return false
}

/** The track drawn once into a canvas as big as the world: the ground and what stands on it, curbs, road, line, pads. */
export function bakeTrack(track: Track, theme: ThemeId): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = WORLD_W
  canvas.height = WORLD_H
  const c = canvas.getContext('2d')
  if (!c) return canvas
  const look = LOOKS[theme]
  c.imageSmoothingEnabled = false
  c.fillStyle = look.ground
  c.fillRect(0, 0, WORLD_W, WORLD_H)
  c.fillStyle = look.check
  for (let y = 0; y < WORLD_H; y += 8) for (let x = (y / 8) % 2 ? 8 : 0; x < WORLD_W; x += 16) c.fillRect(x, y, 8, 8)
  c.fillStyle = look.fleck
  for (let i = 0; i < 1400; i++) c.fillRect(Math.floor(hash(i) * WORLD_W), Math.floor(hash(i + 7777) * WORLD_H), 2, 1)
  if (theme === 'dune') {
    // Ripples blown into the sand.
    c.fillStyle = '#d2a862'
    for (let i = 0; i < 260; i++) {
      const x = Math.floor(hash(i * 11 + 3) * WORLD_W)
      const y = Math.floor(hash(i * 13 + 5) * WORLD_H)
      for (let k = 0; k < 4; k++) c.fillRect(x + k * 5, y + (k % 2), 5, 1)
    }
  }
  if (theme === 'lava') {
    // Glowing cracks through the dark rock, under the road.
    for (let i = 0; i < 70; i++) {
      let x = hash(i * 7 + 1) * WORLD_W
      let y = hash(i * 9 + 2) * WORLD_H
      let angle = hash(i * 3 + 4) * Math.PI * 2
      for (let k = 0; k < 18; k++) {
        c.fillStyle = '#ff6a1a'
        c.fillRect(Math.round(x) - 1, Math.round(y) - 1, 3, 3)
        c.fillStyle = '#ffd23f'
        c.fillRect(Math.round(x), Math.round(y), 1, 1)
        angle += (hash(i * 100 + k) - 0.5) * 1.2
        x += Math.cos(angle) * 3
        y += Math.sin(angle) * 3
      }
    }
  }
  const path = new Path2D()
  track.points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)))
  path.closePath()
  c.lineJoin = 'round'
  // Run-off, curbs in two colours, then the road.
  c.strokeStyle = look.runoff
  c.lineWidth = ROAD + 26
  c.stroke(path)
  c.strokeStyle = look.curbs[0]
  c.lineWidth = ROAD + 8
  c.stroke(path)
  c.strokeStyle = look.curbs[1]
  c.setLineDash([10, 10])
  c.stroke(path)
  c.setLineDash([])
  c.strokeStyle = look.road
  c.lineWidth = ROAD
  c.stroke(path)
  c.strokeStyle = look.mid
  c.lineWidth = ROAD - 16
  c.stroke(path)
  c.strokeStyle = 'rgba(255,255,255,0.35)'
  c.lineWidth = 2
  c.setLineDash([12, 16])
  c.stroke(path)
  c.setLineDash([])
  // What stands beside the road, clear of it.
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(hash(i * 3 + 1) * WORLD_W)
    const y = Math.floor(hash(i * 5 + 2) * WORLD_H)
    if (nearRoad(track, x, y, ROAD + 30)) continue
    decor(c, theme, x, y, i)
  }
  // The start line: a chequered band across the road.
  const d = track.dirs[0]!
  for (let k = -ROAD / 2; k < ROAD / 2; k += 4) {
    for (let row = 0; row < 2; row++) {
      const p = beside(track, 0, k + 2)
      c.fillStyle = (Math.floor((k + ROAD) / 4) + row) % 2 ? '#ffffff' : '#1a1a1a'
      c.fillRect(Math.round(p.x + d.x * row * 4 - 2), Math.round(p.y + d.y * row * 4 - 2), 4, 4)
    }
  }
  // Boost pads: yellow arrows along the way.
  for (const pad of track.pads) {
    const p = track.points[pad]!
    const dir = track.dirs[pad]!
    c.save()
    c.translate(Math.round(p.x), Math.round(p.y))
    c.rotate(Math.atan2(dir.y, dir.x))
    c.fillStyle = '#1a1a1a'
    c.fillRect(-15, -11, 30, 22)
    c.fillStyle = '#ffd23f'
    for (let k = -1; k <= 1; k++) {
      c.beginPath()
      c.moveTo(k * 9 - 4, -8)
      c.lineTo(k * 9 + 4, 0)
      c.lineTo(k * 9 - 4, 8)
      c.lineTo(k * 9 - 1, 0)
      c.closePath()
      c.fill()
    }
    c.restore()
  }
  return canvas
}

function decor(c: CanvasRenderingContext2D, theme: ThemeId, x: number, y: number, i: number) {
  const shadow = () => {
    c.fillStyle = 'rgba(0,0,0,0.25)'
    c.fillRect(x - 5, y - 2, 12, 9)
  }
  if (theme === 'meadow') {
    shadow()
    c.fillStyle = '#2a6a22'
    c.fillRect(x - 6, y - 6, 12, 10)
    c.fillRect(x - 4, y - 8, 8, 14)
    c.fillStyle = '#3a8a2e'
    c.fillRect(x - 4, y - 6, 6, 5)
  } else if (theme === 'dune') {
    if (i % 3) {
      // A cactus with two arms.
      c.fillStyle = 'rgba(0,0,0,0.2)'
      c.fillRect(x - 1, y + 4, 9, 3)
      c.fillStyle = '#3a8a4a'
      c.fillRect(x - 2, y - 9, 4, 14)
      c.fillRect(x - 6, y - 5, 3, 5)
      c.fillRect(x - 6, y - 1, 5, 2)
      c.fillRect(x + 3, y - 7, 3, 5)
      c.fillRect(x + 1, y - 3, 5, 2)
      c.fillStyle = '#5aaa5a'
      c.fillRect(x - 1, y - 9, 1, 13)
    } else {
      shadow()
      c.fillStyle = '#9a7a5a'
      c.fillRect(x - 6, y - 4, 12, 8)
      c.fillStyle = '#b8987a'
      c.fillRect(x - 4, y - 4, 6, 3)
    }
  } else if (theme === 'frost') {
    // A pine under snow.
    c.fillStyle = 'rgba(60,80,120,0.2)'
    c.fillRect(x - 5, y + 2, 12, 5)
    c.fillStyle = '#2a5a4a'
    c.fillRect(x - 6, y - 1, 12, 5)
    c.fillRect(x - 4, y - 6, 8, 6)
    c.fillRect(x - 2, y - 10, 4, 5)
    c.fillStyle = '#ffffff'
    c.fillRect(x - 6, y - 1, 5, 1)
    c.fillRect(x - 4, y - 6, 4, 1)
    c.fillRect(x - 2, y - 10, 3, 1)
    c.fillStyle = '#5a3a2a'
    c.fillRect(x - 1, y + 4, 2, 2)
  } else if (i % 2) {
    // A pool of lava.
    c.fillStyle = '#1a1214'
    c.fillRect(x - 8, y - 5, 16, 10)
    c.fillRect(x - 6, y - 7, 12, 14)
    c.fillStyle = '#ff5a1a'
    c.fillRect(x - 7, y - 4, 14, 8)
    c.fillRect(x - 5, y - 6, 10, 12)
    c.fillStyle = '#ffb23a'
    c.fillRect(x - 3, y - 2, 6, 3)
  } else {
    shadow()
    c.fillStyle = '#1a1418'
    c.fillRect(x - 6, y - 5, 12, 9)
    c.fillStyle = '#4a3e4a'
    c.fillRect(x - 4, y - 5, 6, 3)
  }
}

/** Tyre marks left on the baked track by a car that drifts or spins. */
export function skid(trackImage: HTMLCanvasElement, car: Car, theme: ThemeId) {
  const c = trackImage.getContext('2d')
  if (!c) return
  c.fillStyle = LOOKS[theme].skid
  const back = -5
  for (const side of [-3, 3]) {
    const x = car.x + Math.cos(car.heading) * back - Math.sin(car.heading) * side
    const y = car.y + Math.sin(car.heading) * back + Math.cos(car.heading) * side
    c.fillRect(Math.round(x), Math.round(y), 2, 2)
  }
}

// ---- The camera, steady and looking ahead, shaken by a knock ----

export type Spark = { x: number; y: number; life: number; color: string; size?: number; vx?: number; vy?: number }
export type Extras = {
  ghost?: { x: number; y: number; heading: number }
  sparks: Spark[]
  time: number
  /** Where the camera looks, its lead ahead of the car eased in, and seconds of shake left with its strength. */
  cam?: { x: number; y: number; lx: number; ly: number }
  shake: number
  shakeBy: number
}

/** Moves the camera a step: it looks ahead of the player's car the way the car goes, easing so a spin or a bump never swings it. */
export function follow(extras: Extras, race: Race) {
  const me = race.cars[PLAYER]!
  const lead = Math.min(40, Math.max(0, me.speed) * 0.25)
  const tx = Math.cos(me.course) * lead
  const ty = Math.sin(me.course) * lead
  const cam = (extras.cam ??= { x: me.x, y: me.y, lx: tx, ly: ty })
  const ease = me.spin > 0 ? 0.02 : 0.08
  cam.lx += (tx - cam.lx) * ease
  cam.ly += (ty - cam.ly) * ease
  cam.x = me.x + cam.lx
  cam.y = me.y + cam.ly
  extras.shake = Math.max(0, extras.shake - 1 / 60)
}

/** Shakes the screen for [seconds], up to [by] pixels. */
export function shake(extras: Extras, seconds: number, by: number) {
  if (extras.shake > 0 && extras.shakeBy > by) return
  extras.shake = seconds
  extras.shakeBy = by
}

function drawCar(context: CanvasRenderingContext2D, x: number, y: number, heading: number, model: number, alpha = 1, ghost = false) {
  const art = carArt(model, ghost)
  context.save()
  context.globalAlpha = alpha
  context.translate(Math.round(x), Math.round(y))
  context.rotate(heading)
  context.fillStyle = 'rgba(0,0,0,0.3)'
  context.fillRect(-art.w / 2 + 1, -art.h / 2 + 2, art.w, art.h)
  context.drawImage(art.image, -art.w / 2, -art.h / 2)
  context.restore()
}

export function paint(context: CanvasRenderingContext2D, race: Race, trackImage: HTMLCanvasElement, extras: Extras, hudOn = true) {
  const W = context.canvas.width
  const H = context.canvas.height
  const me = race.cars[PLAYER]!
  const cam = extras.cam ?? { x: me.x, y: me.y }
  let jx = 0
  let jy = 0
  if (extras.shake > 0) {
    const by = extras.shakeBy * Math.min(1, extras.shake * 4)
    jx = Math.round((hash(Math.floor(extras.time * 60)) - 0.5) * 2 * by)
    jy = Math.round((hash(Math.floor(extras.time * 60) + 999) - 0.5) * 2 * by)
  }
  const camX = Math.round(Math.max(0, Math.min(WORLD_W - W, cam.x - W / 2))) + jx
  const camY = Math.round(Math.max(0, Math.min(WORLD_H - H, cam.y - H / 2))) + jy
  context.imageSmoothingEnabled = false
  context.fillStyle = LOOKS[race.setup.theme].ground
  context.fillRect(0, 0, W, H)
  context.drawImage(trackImage, camX, camY, W, H, 0, 0, W, H)
  const sx = (x: number) => Math.round(x - camX)
  const sy = (y: number) => Math.round(y - camY)
  for (const box of race.boxes) {
    if (box.back > 0) continue
    const hue = Math.floor(extras.time * 4 + box.at) % 4
    context.fillStyle = '#1a1a1a'
    context.fillRect(sx(box.x) - 5, sy(box.y) - 5, 10, 10)
    context.fillStyle = ['#ff6a6a', '#ffd23f', '#6ad8ff', '#a8ff6a'][hue]!
    context.fillRect(sx(box.x) - 4, sy(box.y) - 4, 8, 8)
    write(context, '?', sx(box.x) - 1, sy(box.y) - 2, '#1a1a1a')
  }
  for (const oil of race.oils) {
    context.fillStyle = '#14101e'
    context.fillRect(sx(oil.x) - 6, sy(oil.y) - 3, 12, 6)
    context.fillRect(sx(oil.x) - 4, sy(oil.y) - 5, 8, 10)
    context.fillStyle = '#5a3a8a'
    context.fillRect(sx(oil.x) - 2, sy(oil.y) - 2, 3, 1)
  }
  if (extras.ghost) drawCar(context, sx(extras.ghost.x), sy(extras.ghost.y), extras.ghost.heading, me.model, 0.35, true)
  for (const each of race.cars) drawCar(context, sx(each.x), sy(each.y), each.heading, each.model)
  // Stars whirl over a car that spins.
  for (const each of race.cars) {
    if (each.spin <= 0) continue
    for (let k = 0; k < 3; k++) {
      const a = extras.time * 9 + (k * Math.PI * 2) / 3
      context.fillStyle = k % 2 ? '#ffffff' : '#ffd23f'
      context.fillRect(sx(each.x + Math.cos(a) * 9) - 1, sy(each.y - 4 + Math.sin(a) * 4) - 1, 2, 2)
    }
  }
  for (const zap of race.zaps) {
    const flicker = Math.floor(extras.time * 20) % 2
    context.fillStyle = flicker ? '#9af0ff' : '#ffffff'
    context.fillRect(sx(zap.x) - 3, sy(zap.y) - 3, 6, 6)
    context.fillStyle = '#3ad0ff'
    context.fillRect(sx(zap.x) - 1 + (flicker ? 3 : -4), sy(zap.y) - 1, 2, 2)
  }
  for (const spark of extras.sparks) {
    const size = spark.size ?? 2
    context.fillStyle = spark.color
    context.fillRect(sx(spark.x) - (size >> 1), sy(spark.y) - (size >> 1), size, size)
  }
  if (hudOn) hud(context, race, W, H)
}

function hud(context: CanvasRenderingContext2D, race: Race, W: number, H: number) {
  const me = race.cars[PLAYER]!
  context.fillStyle = 'rgba(0,0,0,0.5)'
  context.fillRect(0, 0, W, 11)
  const lap = Math.max(1, Math.min(LAPS, me.lap))
  write(context, `LAP ${lap}/${LAPS}`, 4, 3, '#ffffff')
  const place = placeOf(race, PLAYER)
  write(context, `${place}/${race.cars.length}`, 48, 3, place === 1 ? '#ffd23f' : '#ffffff')
  const seconds = race.clock
  const time = `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`
  write(context, time, W - 4 - textWidth(time), 3, '#ffffff')
  // The item held.
  const mid = Math.round(W / 2)
  context.fillStyle = '#1a1a1a'
  context.fillRect(mid - 8, 1, 16, 16)
  context.fillStyle = '#ffffff'
  context.fillRect(mid - 7, 2, 14, 14)
  context.fillStyle = '#1a1a1a'
  context.fillRect(mid - 6, 3, 12, 12)
  if (me.item === 'nitro') {
    context.fillStyle = '#e8403a'
    context.fillRect(mid - 2, 4, 4, 9)
    context.fillStyle = '#ffd23f'
    context.fillRect(mid - 2, 12, 4, 2)
    context.fillStyle = '#c0c0d0'
    context.fillRect(mid - 1, 4, 2, 2)
  } else if (me.item === 'oil') {
    context.fillStyle = '#5a3a8a'
    context.fillRect(mid - 4, 8, 8, 4)
    context.fillRect(mid - 2, 6, 4, 7)
  } else if (me.item === 'zap') {
    context.fillStyle = '#3ad0ff'
    context.fillRect(mid - 3, 6, 6, 6)
    context.fillStyle = '#ffffff'
    context.fillRect(mid - 1, 8, 2, 2)
  }
  if (me.drifting) {
    const level = me.drift > 1.4 ? 2 : me.drift > 0.7 ? 1 : 0
    write(context, ['DRIFT', 'DRIFT!', 'DRIFT!!'][level]!, mid - 12, 20, ['#ffffff', '#6ad8ff', '#ff8a3a'][level]!, '#1a1a1a')
  }
  minimap(context, race, W, H)
  if (race.phase === 'countdown') {
    const n = 3 - Math.floor(race.time)
    const text = n > 0 ? String(n) : 'GO'
    context.save()
    context.scale(4, 4)
    write(context, text, W / 8 - textWidth(text) / 2, H / 8 - 4, '#ffd23f', '#1a1a1a')
    context.restore()
  }
}

function minimap(context: CanvasRenderingContext2D, race: Race, W: number, H: number) {
  const scale = 1 / 16
  const left = W - WORLD_W * scale - 4
  const top = H - WORLD_H * scale - 4
  context.fillStyle = 'rgba(0,0,0,0.45)'
  context.fillRect(left - 2, top - 2, WORLD_W * scale + 4, WORLD_H * scale + 4)
  context.fillStyle = '#c8c8d0'
  for (let i = 0; i < SAMPLES; i += 3) {
    const p = race.track.points[i]!
    context.fillRect(Math.round(left + p.x * scale), Math.round(top + p.y * scale), 1, 1)
  }
  for (const each of [...race.cars].reverse()) {
    context.fillStyle = CARS[each.model]!.color
    const size = each.id === PLAYER ? 3 : 2
    context.fillRect(Math.round(left + each.x * scale) - 1, Math.round(top + each.y * scale) - 1, size, size)
  }
}

/** The outline of a track for the menu, in a [size] square, as an SVG path. */
export function trackPath(track: Track, w: number, h: number): string {
  const s = Math.min(w / WORLD_W, h / WORLD_H)
  return track.points.filter((_, i) => i % 4 === 0).map((p, i) => `${i ? 'L' : 'M'}${(p.x * s).toFixed(1)},${(p.y * s).toFixed(1)}`).join(' ') + ' Z'
}

