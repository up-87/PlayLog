import { bake, hash, write, textWidth } from '../retro/gfx'
import { beside, LAPS, placeOf, PLAYER, ROAD, SAMPLES, WORLD_H, WORLD_W, type Race, type Track } from './logic'

export const SCREEN_W = 320
export const SCREEN_H = 192

export const CAR_COLORS = ['#ffd23f', '#e8403a', '#3a7ae8', '#3ac860', '#b05ae8', '#f08a2a']

const CAR = [
  '..kk....kk..',
  '.bbbbbbbbbb.',
  'bbbllbbbbwbb',
  'bbbllbbbbwbb',
  'bbbllbbbbwbb',
  '.bbbbbbbbbb.',
  '..kk....kk..',
]
const carArt = (color: string, alpha = false) => bake(CAR, { k: '#1a1a1a', b: color, l: alpha ? '#88aaff' : '#9ad8ff', w: '#ffffff' })

/** The track drawn once into a canvas as big as the world: grass, trees, curbs, road, line, pads. */
export function bakeTrack(track: Track): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = WORLD_W
  canvas.height = WORLD_H
  const c = canvas.getContext('2d')
  if (!c) return canvas
  c.imageSmoothingEnabled = false
  c.fillStyle = '#4a9a3a'
  c.fillRect(0, 0, WORLD_W, WORLD_H)
  c.fillStyle = '#56a842'
  for (let y = 0; y < WORLD_H; y += 8) for (let x = (y / 8) % 2 ? 8 : 0; x < WORLD_W; x += 16) c.fillRect(x, y, 8, 8)
  c.fillStyle = '#3e8a30'
  for (let i = 0; i < 1400; i++) c.fillRect(Math.floor(hash(i) * WORLD_W), Math.floor(hash(i + 7777) * WORLD_H), 2, 1)
  const path = new Path2D()
  track.points.forEach((p, i) => (i ? path.lineTo(p.x, p.y) : path.moveTo(p.x, p.y)))
  path.closePath()
  c.lineJoin = 'round'
  // Sand run-off, curbs in red and white, then the road.
  c.strokeStyle = '#d8c48a'
  c.lineWidth = ROAD + 26
  c.stroke(path)
  c.strokeStyle = '#ffffff'
  c.lineWidth = ROAD + 8
  c.stroke(path)
  c.strokeStyle = '#d83a3a'
  c.setLineDash([10, 10])
  c.stroke(path)
  c.setLineDash([])
  c.strokeStyle = '#5a5a66'
  c.lineWidth = ROAD
  c.stroke(path)
  c.strokeStyle = '#64646f'
  c.lineWidth = ROAD - 16
  c.stroke(path)
  c.strokeStyle = 'rgba(255,255,255,0.35)'
  c.lineWidth = 2
  c.setLineDash([12, 16])
  c.stroke(path)
  c.setLineDash([])
  // Trees on the grass, clear of the road.
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(hash(i * 3 + 1) * WORLD_W)
    const y = Math.floor(hash(i * 5 + 2) * WORLD_H)
    let clear = true
    for (let k = 0; k < SAMPLES; k += 4) {
      const p = track.points[k]!
      if ((p.x - x) ** 2 + (p.y - y) ** 2 < (ROAD + 30) ** 2) {
        clear = false
        break
      }
    }
    if (!clear) continue
    c.fillStyle = 'rgba(0,0,0,0.25)'
    c.fillRect(x - 5, y - 2, 12, 9)
    c.fillStyle = '#2a6a22'
    c.fillRect(x - 6, y - 6, 12, 10)
    c.fillRect(x - 4, y - 8, 8, 14)
    c.fillStyle = '#3a8a2e'
    c.fillRect(x - 4, y - 6, 6, 5)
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

export type Extras = {
  ghost?: { x: number; y: number; heading: number }
  sparks: { x: number; y: number; life: number; color: string }[]
  time: number
}

function car(context: CanvasRenderingContext2D, x: number, y: number, heading: number, color: string, alpha = 1) {
  const art = carArt(color)
  context.save()
  context.globalAlpha = alpha
  context.translate(Math.round(x), Math.round(y))
  context.rotate(heading)
  context.fillStyle = 'rgba(0,0,0,0.3)'
  context.fillRect(-5, -2, 12, 7)
  context.drawImage(art.image, -6, -3.5)
  context.restore()
}

export function paint(context: CanvasRenderingContext2D, race: Race, trackImage: HTMLCanvasElement, extras: Extras) {
  const me = race.cars[PLAYER]!
  // The camera looks a little ahead of the car.
  const lead = Math.min(40, Math.abs(me.speed) * 0.25)
  const camX = Math.round(Math.max(0, Math.min(WORLD_W - SCREEN_W, me.x + Math.cos(me.course) * lead - SCREEN_W / 2)))
  const camY = Math.round(Math.max(0, Math.min(WORLD_H - SCREEN_H, me.y + Math.sin(me.course) * lead - SCREEN_H / 2)))
  context.imageSmoothingEnabled = false
  context.drawImage(trackImage, camX, camY, SCREEN_W, SCREEN_H, 0, 0, SCREEN_W, SCREEN_H)
  const sx = (x: number) => x - camX
  const sy = (y: number) => y - camY
  for (const box of race.boxes) {
    if (box.back > 0) continue
    const hue = Math.floor(extras.time * 4 + box.at) % 4
    context.fillStyle = '#1a1a1a'
    context.fillRect(Math.round(sx(box.x)) - 5, Math.round(sy(box.y)) - 5, 10, 10)
    context.fillStyle = ['#ff6a6a', '#ffd23f', '#6ad8ff', '#a8ff6a'][hue]!
    context.fillRect(Math.round(sx(box.x)) - 4, Math.round(sy(box.y)) - 4, 8, 8)
    write(context, '?', Math.round(sx(box.x)) - 1, Math.round(sy(box.y)) - 2, '#1a1a1a')
  }
  for (const oil of race.oils) {
    context.fillStyle = '#14101e'
    context.fillRect(Math.round(sx(oil.x)) - 6, Math.round(sy(oil.y)) - 3, 12, 6)
    context.fillRect(Math.round(sx(oil.x)) - 4, Math.round(sy(oil.y)) - 5, 8, 10)
    context.fillStyle = '#5a3a8a'
    context.fillRect(Math.round(sx(oil.x)) - 2, Math.round(sy(oil.y)) - 2, 3, 1)
  }
  if (extras.ghost) car(context, sx(extras.ghost.x), sy(extras.ghost.y), extras.ghost.heading, '#ffffff', 0.35)
  for (const each of race.cars) car(context, sx(each.x), sy(each.y), each.heading, CAR_COLORS[each.id]!)
  for (const zap of race.zaps) {
    const flicker = Math.floor(extras.time * 20) % 2
    context.fillStyle = flicker ? '#9af0ff' : '#ffffff'
    context.fillRect(Math.round(sx(zap.x)) - 3, Math.round(sy(zap.y)) - 3, 6, 6)
    context.fillStyle = '#3ad0ff'
    context.fillRect(Math.round(sx(zap.x)) - 1 + (flicker ? 3 : -4), Math.round(sy(zap.y)) - 1, 2, 2)
  }
  for (const spark of extras.sparks) {
    context.fillStyle = spark.color
    context.fillRect(Math.round(sx(spark.x)), Math.round(sy(spark.y)), 2, 2)
  }
  hud(context, race)
}

function hud(context: CanvasRenderingContext2D, race: Race) {
  const me = race.cars[PLAYER]!
  context.fillStyle = 'rgba(0,0,0,0.5)'
  context.fillRect(0, 0, SCREEN_W, 11)
  const lap = Math.max(1, Math.min(LAPS, me.lap))
  write(context, `LAP ${lap}/${LAPS}`, 4, 3, '#ffffff')
  const place = placeOf(race, PLAYER)
  write(context, `${place}/${race.cars.length}`, 48, 3, place === 1 ? '#ffd23f' : '#ffffff')
  const seconds = race.clock
  const time = `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`
  write(context, time, SCREEN_W - 4 - textWidth(time), 3, '#ffffff')
  // The item held.
  context.fillStyle = '#1a1a1a'
  context.fillRect(SCREEN_W / 2 - 8, 1, 16, 16)
  context.fillStyle = '#ffffff'
  context.fillRect(SCREEN_W / 2 - 7, 2, 14, 14)
  context.fillStyle = '#1a1a1a'
  context.fillRect(SCREEN_W / 2 - 6, 3, 12, 12)
  if (me.item === 'nitro') {
    context.fillStyle = '#e8403a'
    context.fillRect(SCREEN_W / 2 - 2, 4, 4, 9)
    context.fillStyle = '#ffd23f'
    context.fillRect(SCREEN_W / 2 - 2, 12, 4, 2)
    context.fillStyle = '#c0c0d0'
    context.fillRect(SCREEN_W / 2 - 1, 4, 2, 2)
  } else if (me.item === 'oil') {
    context.fillStyle = '#5a3a8a'
    context.fillRect(SCREEN_W / 2 - 4, 8, 8, 4)
    context.fillRect(SCREEN_W / 2 - 2, 6, 4, 7)
  } else if (me.item === 'zap') {
    context.fillStyle = '#3ad0ff'
    context.fillRect(SCREEN_W / 2 - 3, 6, 6, 6)
    context.fillStyle = '#ffffff'
    context.fillRect(SCREEN_W / 2 - 1, 8, 2, 2)
  }
  if (me.drifting) {
    const level = me.drift > 1.4 ? 2 : me.drift > 0.7 ? 1 : 0
    write(context, ['DRIFT', 'DRIFT!', 'DRIFT!!'][level]!, SCREEN_W / 2 - 12, 20, ['#ffffff', '#6ad8ff', '#ff8a3a'][level]!, '#1a1a1a')
  }
  minimap(context, race)
  if (race.phase === 'countdown') {
    const n = 3 - Math.floor(race.time)
    const text = n > 0 ? String(n) : 'GO'
    context.save()
    context.scale(4, 4)
    write(context, text, SCREEN_W / 8 - textWidth(text) / 2, SCREEN_H / 8 - 4, '#ffd23f', '#1a1a1a')
    context.restore()
  }
}

function minimap(context: CanvasRenderingContext2D, race: Race) {
  const scale = 1 / 16
  const left = SCREEN_W - WORLD_W * scale - 4
  const top = SCREEN_H - WORLD_H * scale - 4
  context.fillStyle = 'rgba(0,0,0,0.45)'
  context.fillRect(left - 2, top - 2, WORLD_W * scale + 4, WORLD_H * scale + 4)
  context.fillStyle = '#c8c8d0'
  for (let i = 0; i < SAMPLES; i += 3) {
    const p = race.track.points[i]!
    context.fillRect(Math.round(left + p.x * scale), Math.round(top + p.y * scale), 1, 1)
  }
  for (const each of [...race.cars].reverse()) {
    context.fillStyle = CAR_COLORS[each.id]!
    const size = each.id === PLAYER ? 3 : 2
    context.fillRect(Math.round(left + each.x * scale) - 1, Math.round(top + each.y * scale) - 1, size, size)
  }
}
