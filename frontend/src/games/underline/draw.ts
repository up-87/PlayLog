import type { View } from '../flat/screen'
import { CROWD, geometryOf, handleOf, HUB_CROWD, LINE_COLORS, RIVER_WIDTH, SEATS, SIZE, STATION_R, stationById, type Game, type Shape } from './logic'

export const PAPER = '#f3efe6'
const INK = '#26231f'
const RIVER = '#a9d3ec'

/** What the player is drawing now: a line's stops, and the loose end following the finger. */
export type Draft = {
  color: number; stops: number[]; loop: boolean; pointer: { x: number; y: number } | null; bad: boolean
  /** While a leg is pulled to a new station: the station the line goes on to after the finger, and the leg hidden meanwhile. */
  rejoin?: number
  skip?: { line: number; index: number }
}
/** Something from the bar being dragged onto the map: where it is, and the line or station it would go to. */
export type Carry = { kind: 'train' | 'carriage' | 'hub'; x: number; y: number; line: number | null; station: number | null }

export type Look = {
  draft: Draft | null
  carry: Carry | null
  /** The line picked in the bar, shown above the others. */
  picked: number | null
  /** Expanding rings where something happened, and their age. */
  pings: { x: number; y: number; age: number; color: string }[]
  time: number
}

/** Draws [shape] centred on ([x], [y]), about [r] from its middle to its edge. */
export function shapePath(context: CanvasRenderingContext2D, shape: Shape, x: number, y: number, r: number) {
  context.beginPath()
  if (shape === 'circle') {
    context.arc(x, y, r, 0, Math.PI * 2)
  } else if (shape === 'square') {
    const s = r * 0.88
    context.rect(x - s, y - s, s * 2, s * 2)
  } else if (shape === 'triangle') {
    const s = r * 1.15
    context.moveTo(x, y - s)
    context.lineTo(x + s * 0.94, y + s * 0.62)
    context.lineTo(x - s * 0.94, y + s * 0.62)
    context.closePath()
  } else if (shape === 'diamond') {
    const s = r * 1.15
    context.moveTo(x, y - s)
    context.lineTo(x + s, y)
    context.lineTo(x, y + s)
    context.lineTo(x - s, y)
    context.closePath()
  } else if (shape === 'star') {
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5
      const d = i % 2 ? r * 0.5 : r * 1.2
      if (i) context.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
      else context.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d)
    }
    context.closePath()
  } else if (shape === 'cross') {
    const a = r * 0.36
    const b = r * 1.0
    context.moveTo(x - a, y - b)
    context.lineTo(x + a, y - b)
    context.lineTo(x + a, y - a)
    context.lineTo(x + b, y - a)
    context.lineTo(x + b, y + a)
    context.lineTo(x + a, y + a)
    context.lineTo(x + a, y + b)
    context.lineTo(x - a, y + b)
    context.lineTo(x - a, y + a)
    context.lineTo(x - b, y + a)
    context.lineTo(x - b, y - a)
    context.lineTo(x - a, y - a)
    context.closePath()
  } else {
    // A drop, point up.
    context.moveTo(x, y - r * 1.25)
    context.quadraticCurveTo(x + r * 1.1, y - r * 0.05, x + r * 0.8, y + r * 0.45)
    context.arc(x, y + r * 0.2, r * 0.85, 0.3, Math.PI - 0.3)
    context.quadraticCurveTo(x - r * 1.1, y - r * 0.05, x, y - r * 1.25)
    context.closePath()
  }
}

export function paint(context: CanvasRenderingContext2D, width: number, height: number, game: Game, view: View, look: Look) {
  context.fillStyle = '#e4dfd3'
  context.fillRect(0, 0, width, height)
  context.save()
  view.apply(context)
  const z = 1 / view.scale
  // The city as far as it has grown, the rest left faint.
  context.fillStyle = '#ebe6db'
  context.fillRect(0, 0, SIZE, SIZE)
  const r = game.reveal
  context.fillStyle = PAPER
  context.fillRect(r.x, r.y, r.w, r.h)
  river(context, game)

  const lines = [...game.lines].sort((a, b) => (a.id === look.picked ? 1 : 0) - (b.id === look.picked ? 1 : 0))
  // Lines sharing a leg sit side by side.
  const shared = new Map<string, number[]>()
  for (const line of game.lines) {
    const legs = line.loop ? line.stops.length : line.stops.length - 1
    for (let i = 0; i < legs; i++) {
      const a = line.stops[i]!
      const b = line.stops[(i + 1) % line.stops.length]!
      const key = a < b ? `${a}-${b}` : `${b}-${a}`
      shared.set(key, [...(shared.get(key) ?? []), line.id])
    }
  }
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const line of lines) {
    const legs = line.loop ? line.stops.length : line.stops.length - 1
    context.strokeStyle = LINE_COLORS[line.color]!
    context.lineWidth = line.id === look.picked ? 11 : 8
    for (let i = 0; i < legs; i++) {
      if (look.draft?.skip?.line === line.id && look.draft.skip.index === i) continue
      const a = stationById(game, line.stops[i]!)!
      const b = stationById(game, line.stops[(i + 1) % line.stops.length]!)!
      const key = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`
      const group = shared.get(key)!
      const offset = (group.indexOf(line.id) - (group.length - 1) / 2) * 9
      track(context, a, b, a.id < b.id ? offset : -offset)
    }
    for (const end of ['head', 'tail'] as const) {
      const handle = handleOf(game, line, end)
      if (!handle) continue
      context.lineWidth = 8
      context.beginPath()
      context.moveTo(handle.from.x, handle.from.y)
      context.lineTo(handle.x, handle.y)
      context.stroke()
      const dx = handle.x - handle.from.x
      const dy = handle.y - handle.from.y
      const len = Math.hypot(dx, dy) || 1
      context.lineWidth = 7
      context.beginPath()
      context.moveTo(handle.x - (dy / len) * 10, handle.y + (dx / len) * 10)
      context.lineTo(handle.x + (dy / len) * 10, handle.y - (dx / len) * 10)
      context.stroke()
    }
  }

  const draft = look.draft
  if (draft) {
    context.globalAlpha = 0.75
    context.strokeStyle = draft.bad ? '#999' : LINE_COLORS[draft.color]!
    context.lineWidth = 8
    const stops = draft.stops.map(id => stationById(game, id)!)
    for (let i = 1; i < stops.length; i++) track(context, stops[i - 1]!, stops[i]!, 0)
    if (draft.loop && stops.length > 2) track(context, stops[stops.length - 1]!, stops[0]!, 0)
    const last = stops[stops.length - 1]
    if (draft.pointer && last && !draft.loop) {
      context.setLineDash([10, 8])
      track(context, last, draft.pointer, 0)
      const rejoin = draft.rejoin === undefined ? undefined : stationById(game, draft.rejoin)
      if (rejoin) track(context, draft.pointer, rejoin, 0)
      context.setLineDash([])
    }
    context.globalAlpha = 1
  }

  for (const train of game.trains) {
    const line = game.lines.find(each => each.id === train.line)
    if (!line) continue
    trainShape(context, game, train, LINE_COLORS[line.color]!)
  }

  for (const station of game.stations) stationShape(context, station, game, look)

  const carry = look.carry
  if (carry) {
    // What is carried from the bar, under the finger; the line or station it would go to ringed.
    const line = game.lines.find(each => each.id === carry.line)
    const station = carry.station === null ? undefined : stationById(game, carry.station)
    if (station) {
      context.strokeStyle = INK
      context.lineWidth = 3 * z
      context.setLineDash([6 * z, 4 * z])
      context.beginPath()
      context.arc(station.x, station.y, STATION_R + 9, 0, Math.PI * 2)
      context.stroke()
      context.setLineDash([])
    }
    context.globalAlpha = carry.line === null && carry.station === null ? 0.5 : 0.9
    context.save()
    context.translate(carry.x, carry.y)
    context.fillStyle = carry.kind === 'hub' ? PAPER : line ? LINE_COLORS[line.color]! : '#999'
    context.strokeStyle = INK
    context.lineWidth = carry.kind === 'hub' ? 4 : 1.5
    if (carry.kind === 'hub') {
      context.beginPath()
      context.arc(0, 0, STATION_R + 5, 0, Math.PI * 2)
    } else {
      roundRect(context, -13, -7.5, 26, 15, 3)
    }
    context.fill()
    context.stroke()
    context.restore()
    context.globalAlpha = 1
  }

  for (const ping of look.pings) {
    context.globalAlpha = Math.max(0, 1 - ping.age / 0.8)
    context.strokeStyle = ping.color
    context.lineWidth = 3
    context.beginPath()
    context.arc(ping.x, ping.y, STATION_R + ping.age * 60, 0, Math.PI * 2)
    context.stroke()
  }
  context.globalAlpha = 1
  if (game.phase === 'over' && game.overAt !== null) {
    const station = stationById(game, game.overAt)!
    context.strokeStyle = '#d33'
    context.lineWidth = 4 * Math.max(1, z)
    context.beginPath()
    context.arc(station.x, station.y, STATION_R + 14 + Math.sin(look.time * 6) * 4, 0, Math.PI * 2)
    context.stroke()
  }
  context.restore()
}

function river(context: CanvasRenderingContext2D, game: Game) {
  context.strokeStyle = RIVER
  context.lineWidth = RIVER_WIDTH
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.beginPath()
  game.river.forEach((point, i) => {
    if (i === 0) context.moveTo(point.x, point.y)
    else {
      const prev = game.river[i - 1]!
      context.quadraticCurveTo(prev.x, prev.y, (prev.x + point.x) / 2, (prev.y + point.y) / 2)
    }
  })
  context.stroke()
}

/** The track between two points, straight then diagonal, moved [offset] to its side. */
function track(context: CanvasRenderingContext2D, a: { x: number; y: number }, b: { x: number; y: number }, offset: number) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const ax = Math.abs(dx)
  const ay = Math.abs(dy)
  const len = Math.hypot(dx, dy) || 1
  const nx = (-dy / len) * offset
  const ny = (dx / len) * offset
  context.beginPath()
  context.moveTo(a.x + nx, a.y + ny)
  if (Math.abs(ax - ay) > 1 && ax > 1 && ay > 1) {
    const mid = ax > ay ? { x: a.x + Math.sign(dx) * (ax - ay), y: a.y } : { x: a.x, y: a.y + Math.sign(dy) * (ay - ax) }
    context.lineTo(mid.x + nx, mid.y + ny)
  }
  context.lineTo(b.x + nx, b.y + ny)
  context.stroke()
}

function trainShape(context: CanvasRenderingContext2D, game: Game, train: Game['trains'][number], color: string) {
  const line = game.lines.find(each => each.id === train.line)!
  const geometry = geometryOf(game, line)
  // The carriages follow behind along the track.
  const parts = 1 + train.cars
  for (let p = parts - 1; p >= 0; p--) {
    let x = train.x
    let y = train.y
    let angle = train.angle
    if (p > 0) {
      const back = train.pos - train.dir * p * 30
      const length = geometry.length
      const at = line.loop ? ((back % length) + length) % length : Math.max(0, Math.min(length, back))
      const point = pointOn(geometry, at)
      x = point.x
      y = point.y
      angle = point.angle
    }
    context.save()
    context.translate(x, y)
    context.rotate(angle)
    context.fillStyle = color
    context.strokeStyle = INK
    context.lineWidth = 1.5
    roundRect(context, -13, -7.5, 26, 15, 3)
    context.fill()
    const riders = train.riders.slice(p * SEATS, (p + 1) * SEATS)
    context.fillStyle = '#fff'
    riders.forEach((rider, i) => {
      const col = i % 3
      const row = Math.floor(i / 3)
      shapePath(context, rider, -8 + col * 8, -3.2 + row * 6.4, 2.4)
      context.fill()
    })
    context.restore()
  }
}

function pointOn(geometry: ReturnType<typeof geometryOf>, distance: number) {
  const { points, at } = geometry
  let i = 1
  while (i < points.length - 1 && at[i]! < distance) i++
  const a = points[i - 1] ?? { x: 0, y: 0 }
  const b = points[i] ?? a
  const span = (at[i] ?? 0) - (at[i - 1] ?? 0) || 1
  const t = Math.max(0, Math.min(1, (distance - (at[i - 1] ?? 0)) / span))
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, angle: Math.atan2(b.y - a.y, b.x - a.x) }
}

function roundRect(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  context.beginPath()
  context.moveTo(x + r, y)
  context.arcTo(x + w, y, x + w, y + h, r)
  context.arcTo(x + w, y + h, x, y + h, r)
  context.arcTo(x, y + h, x, y, r)
  context.arcTo(x, y, x + w, y, r)
  context.closePath()
}

function stationShape(context: CanvasRenderingContext2D, station: Game['stations'][number], game: Game, look: Look) {
  const { x, y } = station
  const age = game.time - station.born
  const grow = Math.min(1, age / 0.6)
  // The crowding timer, a grey wedge round the station filling up.
  if (station.danger > 0) {
    context.fillStyle = station.danger > 0.66 ? 'rgba(210,60,50,0.45)' : 'rgba(80,80,80,0.28)'
    context.beginPath()
    context.moveTo(x, y)
    context.arc(x, y, STATION_R + 20, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * station.danger)
    context.closePath()
    context.fill()
  }
  const r = STATION_R * (0.4 + 0.6 * grow) * (station.hub ? 1.2 : 1)
  if (station.hub) {
    context.fillStyle = INK
    context.beginPath()
    context.arc(x, y, r + 7, 0, Math.PI * 2)
    context.fill()
  }
  shapePath(context, station.shape, x, y, r)
  context.fillStyle = '#fff'
  context.fill()
  context.strokeStyle = INK
  context.lineWidth = 4
  context.stroke()
  // Its riders, in rows beside it.
  const room = station.hub ? HUB_CROWD : CROWD
  context.fillStyle = INK
  station.waiting.slice(0, 24).forEach((rider, i) => {
    const col = i % 6
    const row = Math.floor(i / 6)
    context.fillStyle = i >= room ? '#c0392b' : INK
    shapePath(context, rider, x + STATION_R + 9 + col * 9, y - STATION_R + 4 + row * 9, 3.2)
    context.fill()
  })
  if (station.waiting.length > 24) {
    context.font = 'bold 10px system-ui, sans-serif'
    context.fillText(`+${station.waiting.length - 24}`, x + STATION_R + 9, y - STATION_R + 4 + 4 * 9 + 4)
  }
  void look
}
