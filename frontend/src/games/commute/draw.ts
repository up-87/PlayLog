import type { View } from '../flat/screen'
import { COLORS, N, PIN_ROOM, xyOf, type Building, type Car, type Game } from './logic'

const LAND = '#eee6d2'
const LAND_DIM = '#e0d8c4'
const WATER = '#9dcfe6'
const ROAD = '#5b5d62'
const ROAD_EDGE = '#3f4145'
const INK = '#2a2622'

export type Look = {
  /** Cells under the finger while erasing, and where a roundabout would go. */
  hover: { x: number; y: number } | null
  tool: 'road' | 'erase' | 'roundabout'
  pings: { x: number; y: number; age: number; color: string }[]
  time: number
}

export function paint(context: CanvasRenderingContext2D, width: number, height: number, game: Game, view: View, look: Look) {
  context.fillStyle = '#d9d1bd'
  context.fillRect(0, 0, width, height)
  context.save()
  view.apply(context)
  const r = game.reveal
  context.fillStyle = LAND_DIM
  context.fillRect(0, 0, N, N)
  context.fillStyle = LAND
  context.fillRect(r.x, r.y, r.w, r.h)
  // A faint grid on the town as far as it has grown, so cells can be aimed at.
  context.strokeStyle = 'rgba(0,0,0,0.05)'
  context.lineWidth = 0.03
  context.beginPath()
  for (let i = 0; i <= r.w; i++) {
    context.moveTo(r.x + i, r.y)
    context.lineTo(r.x + i, r.y + r.h)
  }
  for (let i = 0; i <= r.h; i++) {
    context.moveTo(r.x, r.y + i)
    context.lineTo(r.x + r.w, r.y + i)
  }
  context.stroke()
  context.fillStyle = WATER
  for (const cell of game.water) {
    const { x, y } = xyOf(cell)
    context.fillRect(x - 0.01, y - 0.01, 1.02, 1.02)
  }

  roads(context, game)
  for (const building of game.buildings) if (building.kind === 'work') work(context, game, building)
  for (const building of game.buildings) if (building.kind === 'house') house(context, game, building)
  for (const car of game.cars) if (car.state === 'out' || car.state === 'back') carShape(context, car)

  if (look.hover && look.tool !== 'road') {
    context.strokeStyle = look.tool === 'erase' ? '#d33' : INK
    context.lineWidth = 0.08
    context.strokeRect(look.hover.x + 0.05, look.hover.y + 0.05, 0.9, 0.9)
  }
  for (const ping of look.pings) {
    context.globalAlpha = Math.max(0, 1 - ping.age / 0.8)
    context.strokeStyle = ping.color
    context.lineWidth = 0.1
    context.beginPath()
    context.arc(ping.x, ping.y, 0.5 + ping.age * 2, 0, Math.PI * 2)
    context.stroke()
  }
  context.globalAlpha = 1
  if (game.phase === 'over' && game.overAt !== null) {
    const building = game.buildings.find(b => b.id === game.overAt)!
    context.strokeStyle = '#d33'
    context.lineWidth = 0.15
    context.beginPath()
    context.arc(building.x + 1, building.y + 1, 2 + Math.sin(look.time * 6) * 0.2, 0, Math.PI * 2)
    context.stroke()
  }
  context.restore()
}

function roads(context: CanvasRenderingContext2D, game: Game) {
  const segments: [number, number, number, number][] = []
  for (const link of game.links) {
    const [a, b] = link.split('|').map(Number) as [number, number]
    const p = xyOf(a)
    const q = xyOf(b)
    segments.push([p.x + 0.5, p.y + 0.5, q.x + 0.5, q.y + 0.5])
  }
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const [width, color] of [[0.62, ROAD_EDGE], [0.5, ROAD]] as const) {
    context.strokeStyle = color
    context.fillStyle = color
    context.lineWidth = width
    context.beginPath()
    for (const [x1, y1, x2, y2] of segments) {
      context.moveTo(x1, y1)
      context.lineTo(x2, y2)
    }
    context.stroke()
    // A road cell with nothing linked yet still shows as a round patch.
    for (const cell of game.roads) {
      const { x, y } = xyOf(cell)
      context.beginPath()
      context.arc(x + 0.5, y + 0.5, width / 2, 0, Math.PI * 2)
      context.fill()
    }
  }
  // Bridges get rails, roundabouts an island.
  for (const cell of game.roads) {
    const { x, y } = xyOf(cell)
    if (game.water.has(cell)) {
      context.strokeStyle = '#f5efe2'
      context.lineWidth = 0.06
      context.strokeRect(x + 0.18, y + 0.18, 0.64, 0.64)
    }
    if (game.roundabouts.has(cell)) {
      context.fillStyle = ROAD
      context.beginPath()
      context.arc(x + 0.5, y + 0.5, 0.42, 0, Math.PI * 2)
      context.fill()
      context.fillStyle = '#7fb36a'
      context.beginPath()
      context.arc(x + 0.5, y + 0.5, 0.17, 0, Math.PI * 2)
      context.fill()
    }
  }
  // Dashes down the middle.
  context.strokeStyle = 'rgba(255,255,255,0.45)'
  context.lineWidth = 0.04
  context.setLineDash([0.12, 0.14])
  context.beginPath()
  for (const [x1, y1, x2, y2] of segments) {
    context.moveTo(x1, y1)
    context.lineTo(x2, y2)
  }
  context.stroke()
  context.setLineDash([])
}

function house(context: CanvasRenderingContext2D, game: Game, building: Building) {
  const grow = Math.min(1, (game.time - building.born) / 0.5)
  const color = COLORS[building.color]!
  const cx = building.x + 0.5
  const cy = building.y + 0.5
  const s = 0.36 * (0.3 + 0.7 * grow)
  context.fillStyle = 'rgba(0,0,0,0.18)'
  context.fillRect(cx - s + 0.06, cy - s + 0.08, s * 2, s * 2)
  context.fillStyle = color
  context.fillRect(cx - s, cy - s, s * 2, s * 2)
  // A roof ridge.
  context.strokeStyle = 'rgba(0,0,0,0.25)'
  context.lineWidth = 0.05
  context.beginPath()
  context.moveTo(cx - s, cy)
  context.lineTo(cx + s, cy)
  context.stroke()
  const car = game.cars.find(each => each.home === building.id)
  if (car?.state === 'home') {
    // The car waits in the drive, a small chip at the house's corner.
    context.fillStyle = color
    context.strokeStyle = INK
    context.lineWidth = 0.03
    context.fillRect(cx + s - 0.12, cy + s - 0.12, 0.22, 0.14)
    context.strokeRect(cx + s - 0.12, cy + s - 0.12, 0.22, 0.14)
  }
}

function work(context: CanvasRenderingContext2D, game: Game, building: Building) {
  const color = COLORS[building.color]!
  const grow = Math.min(1, (game.time - building.born) / 0.6)
  const { x, y } = building
  const inset = 0.08 + (1 - grow) * 0.6
  if (building.danger > 0) {
    context.fillStyle = building.danger > 0.66 ? 'rgba(210,60,50,0.4)' : 'rgba(60,60,60,0.22)'
    context.beginPath()
    context.moveTo(x + 1, y + 1)
    context.arc(x + 1, y + 1, 1.75, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * building.danger)
    context.closePath()
    context.fill()
  }
  context.fillStyle = 'rgba(0,0,0,0.18)'
  rounded(context, x + inset + 0.08, y + inset + 0.1, 2 - inset * 2, 2 - inset * 2, 0.25)
  context.fill()
  context.fillStyle = color
  rounded(context, x + inset, y + inset, 2 - inset * 2, 2 - inset * 2, 0.25)
  context.fill()
  // The door: a dark notch at its corner, where roads join.
  const door = xyOf(building.door)
  context.fillStyle = INK
  context.beginPath()
  context.arc(door.x + 0.5, door.y + 0.5, 0.16, 0, Math.PI * 2)
  context.fill()
  // Its pins, white dots in two rows; red beyond what it can wait for.
  for (let i = 0; i < building.pins; i++) {
    const col = i % 4
    const row = Math.floor(i / 4)
    context.fillStyle = i >= PIN_ROOM ? '#ffdddd' : '#fff'
    context.strokeStyle = i >= PIN_ROOM ? '#c0392b' : 'rgba(0,0,0,0.35)'
    context.lineWidth = 0.04
    context.beginPath()
    context.arc(x + 0.5 + col * 0.33, y + 0.62 + row * 0.36, 0.12, 0, Math.PI * 2)
    context.fill()
    context.stroke()
  }
}

function carShape(context: CanvasRenderingContext2D, car: Car) {
  context.save()
  context.translate(car.x, car.y)
  context.rotate(car.angle)
  // On the right of the road.
  context.translate(0, 0.12)
  context.fillStyle = COLORS[car.color]!
  context.strokeStyle = INK
  context.lineWidth = 0.035
  rounded(context, -0.17, -0.09, 0.34, 0.18, 0.05)
  context.fill()
  context.stroke()
  context.fillStyle = 'rgba(255,255,255,0.7)'
  context.fillRect(0.04, -0.06, 0.07, 0.12)
  context.restore()
}

function rounded(context: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  context.beginPath()
  context.moveTo(x + r, y)
  context.arcTo(x + w, y, x + w, y + h, r)
  context.arcTo(x + w, y + h, x, y + h, r)
  context.arcTo(x, y + h, x, y, r)
  context.arcTo(x, y, x + w, y, r)
  context.closePath()
}
