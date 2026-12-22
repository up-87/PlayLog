import { sprite } from '../pixels'
import { beds, DAY, FLOORS, SLOTS, type Critter, type Game, type Hat, type Room, type RoomKind } from './logic'

/*
 * Snug Vault drawn: the hill and its sky at the top, then the floors of the burrow, each a lift
 * shaft at the left and three rooms. All in pixels at 240 × 368.
 */

export const W = 240
export const H = 368
export const SURFACE = 52
export const FLOOR_H = 45
export const LIFT = 24
export const ROOM_W = 72

export const roomLeft = (slot: number) => LIFT + slot * ROOM_W
export const floorTop = (floor: number) => SURFACE + floor * FLOOR_H

/** What is at a point of the screen: a slot of a floor, the surface, or nothing. */
export function spotAt(x: number, y: number): { floor: number; slot: number } | 'surface' | undefined {
  if (y < SURFACE) return 'surface'
  const floor = Math.floor((y - SURFACE) / FLOOR_H)
  if (floor >= FLOORS || x < LIFT) return undefined
  return { floor, slot: Math.min(SLOTS - 1, Math.floor((x - LIFT) / ROOM_W)) }
}

export const FUR = ['#f6e3c4', '#e0a96d', '#b9b4c7', '#ffc2a8', '#a8e6cf', '#d3b5f5', '#9fd3ff', '#ffffff']
const FUR_DARK = ['#d8b98f', '#b87d45', '#8c879c', '#e8987a', '#72c2a5', '#a985d6', '#6aa9dc', '#d9d9e6']

/** One critter on the screen: where it stands and where it goes (view only, not kept). */
export type Walker = { x: number; target: number; pause: number; facing: 1 | -1; step: number; room: number | undefined; poof: number }

export type Pop = { x: number; y: number; text: string; icon?: Icon; color: string; life: number }
export type Puff = { x: number; y: number; vx: number; vy: number; life: number; color: string }

export type View = {
  time: number
  walkers: Map<number, Walker>
  pops: Pop[]
  puffs: Puff[]
  selected?: { kind: 'room'; id: number } | { kind: 'critter'; id: number } | { kind: 'slot'; floor: number; slot: number } | { kind: 'dig' }
  dragging?: { id: number; x: number; y: number }
  banner?: { text: string; life: number }
  /** Where every napper is drawn: critter id → a beds room's id. */
  napRoom: Map<number, number>
}

// ---- small pictures ----

const BODY = [
  '.E......E.',
  '.EE....EE.',
  '.FFFFFFFF.',
  'FFFFFFFFFF',
  'FFkFFFFkFF',
  'FpFFmmFFpF',
  'FFFFFFFFFF',
  '.FFFFFFFF.',
]
const FEET = ['..D....D..', '...D..D...']
const SLEEP = [
  '..........',
  '.E......E.',
  '.FFFFFFFF.',
  'FFFFFFFFFF',
  'FFccFFccFF',
  'FpFFFFFFpF',
  '.FFFFFFFF.',
]

const HAT_ROWS: Record<Hat, { rows: string[]; colors: Record<string, string> }> = {
  hardhat: { rows: ['..YYYY..', '.YYYYYY.', 'YYYYYYYY'], colors: { Y: '#ffd23f' } },
  propeller: { rows: ['RR.B.BB.', '...B....', '.RRBRRR.', 'RRRRRRRR'], colors: { R: '#ff5c7a', B: '#4a7dff' } },
  flower: { rows: ['......P.', '.....PYP', '......P.'], colors: { P: '#ff8fc7', Y: '#ffe14a' } },
  party: { rows: ['...Y....', '...PP...', '..YPY...', '..PPPP..', '.YPYPY..'], colors: { P: '#b45cff', Y: '#ffe14a' } },
  bobble: { rows: ['...WW...', '..RRRR..', '.RWRWRR.', 'RRRRRRRR'], colors: { R: '#ff7043', W: '#ffffff' } },
  crown: { rows: ['Y..Y..Y.', 'YY.YY.YY', 'YYYYYYYY', 'YRYYBYYY'], colors: { Y: '#ffc83d', R: '#e3263a', B: '#4a7dff' } },
}

export type Icon = 'power' | 'water' | 'food' | 'hat' | 'acorn' | 'heart' | 'bed' | 'shovel'
const ICONS: Record<Icon, { rows: string[]; colors: Record<string, string> }> = {
  power: { rows: ['...YY.', '..YY..', '.YYYY.', '...YY.', '..YY..', '.YY...', '.Y....'], colors: { Y: '#ffc400' } },
  water: { rows: ['..B...', '..B...', '.BBB..', 'BBLBB.', 'BBBBB.', '.BBB..'], colors: { B: '#2f9bff', L: '#bfe6ff' } },
  food: { rows: ['.GGG..', '..G...', '.RRR..', 'RRWRR.', 'RRRRR.', '.RRR..', '..R...'], colors: { G: '#3bb54a', R: '#ff3b5c', W: '#ffd0da' } },
  hat: { rows: ['.PPP..', 'PWPPP.', 'PPWPP.', 'PPPWP.', '.PPP.W'], colors: { P: '#ff7ab8', W: '#ffffff' } },
  acorn: { rows: ['..b...', '.CCCC.', 'CCCCCC', '.AAAA.', '.AAAA.', '..AA..'], colors: { b: '#6b3e1c', C: '#8a5a2b', A: '#d08b45' } },
  heart: { rows: ['.R.R.', 'RRRRR', 'RRRRR', '.RRR.', '..R..'], colors: { R: '#ff4f81' } },
  bed: { rows: ['W.....', 'WPP...', 'WBBBBB', 'W....B'], colors: { W: '#8a5a2b', P: '#ffffff', B: '#7aa8ff' } },
  shovel: { rows: ['...W', '..W.', '.W..', 'GG..', 'GG..'], colors: { W: '#8a5a2b', G: '#c0c6d0' } },
}

export function icon(context: CanvasRenderingContext2D, name: Icon, x: number, y: number) {
  sprite(context, ICONS[name].rows, x, y, ICONS[name].colors)
}

export function drawCritter(context: CanvasRenderingContext2D, critter: Pick<Critter, 'fur' | 'hat'>, x: number, y: number, step = 0, asleep = false, glum = false) {
  // [x] is the middle, [y] the floor it stands on.
  const colors = { F: FUR[critter.fur]!, E: FUR_DARK[critter.fur]!, D: FUR_DARK[critter.fur]!, k: '#2b2233', p: glum ? FUR[critter.fur]! : '#ff9fb8', m: '#7a3a4a', c: '#2b2233' }
  const left = Math.round(x - 5)
  if (asleep) {
    sprite(context, SLEEP, left, y - 7, colors)
    return
  }
  const bob = step % 2 ? 1 : 0
  sprite(context, BODY, left, y - 9 - bob, colors)
  sprite(context, [FEET[step % 2]!], left, y - 1, colors)
  if (glum) {
    // A little drop of a tear.
    context.fillStyle = '#7fc8ff'
    context.fillRect(left + 2, y - 4 - bob, 1, 2)
  }
  if (critter.hat) {
    const hat = HAT_ROWS[critter.hat]
    sprite(context, hat.rows, left + 1, y - 9 - bob - hat.rows.length + 1, hat.colors)
  }
}

// ---- the world ----

function daylight(time: number): number {
  // 0 at midnight, 1 at noon; a day of the vault starts at morning.
  const phase = ((time / DAY + 0.25) % 1) * Math.PI * 2
  return Math.max(0, Math.min(1, 0.5 - Math.cos(phase) * 0.7))
}

function mix(a: string, b: string, t: number): string {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16))
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t)).join(',')})`
}

function drawSurface(context: CanvasRenderingContext2D, game: Game, view: View) {
  const light = daylight(game.time)
  const sky = context.createLinearGradient(0, 0, 0, SURFACE)
  sky.addColorStop(0, mix('#1b1f4a', '#7fc8ff', light))
  sky.addColorStop(1, mix('#3a2f6a', '#d7f0ff', light))
  context.fillStyle = sky
  context.fillRect(0, 0, W, SURFACE)
  // Stars at night, a sun or moon going over.
  if (light < 0.5) {
    context.fillStyle = `rgba(255,255,255,${(0.5 - light) * 1.6})`
    for (let i = 0; i < 18; i++) context.fillRect((i * 53) % W, (i * 17) % 30, 1, 1)
  }
  const arc = ((game.time / DAY + 0.25) % 1)
  const sunX = (arc * 2 % 1) * W
  const sunY = 30 - Math.sin((arc * 2 % 1) * Math.PI) * 24
  context.fillStyle = arc < 0.5 ? '#fff0a0' : '#f4f4ff'
  context.beginPath()
  context.arc(sunX, sunY, 5, 0, Math.PI * 2)
  context.fill()
  // Clouds.
  context.fillStyle = mix('#5a5a8a', '#ffffff', light)
  for (let i = 0; i < 3; i++) {
    const cx = ((view.time * (3 + i) + i * 90) % (W + 40)) - 20
    const cy = 8 + i * 7
    context.fillRect(cx, cy, 16, 4)
    context.fillRect(cx + 4, cy - 2, 8, 2)
  }
  // The hill: grass over the burrow, a round hatch above the door.
  context.fillStyle = mix('#2f5a3a', '#6cd46c', light)
  context.beginPath()
  context.moveTo(0, SURFACE)
  context.lineTo(0, 40)
  context.quadraticCurveTo(50, 24, 110, 38)
  context.quadraticCurveTo(180, 46, W, 36)
  context.lineTo(W, SURFACE)
  context.fill()
  context.fillStyle = mix('#3c7a46', '#8ee68e', light)
  for (let x = 2; x < W; x += 7) context.fillRect(x, SURFACE - 3 - (x % 3), 1, 2)
  // A tree.
  context.fillStyle = '#7a4a24'
  context.fillRect(196, 26, 4, 16)
  context.fillStyle = mix('#2a6a3a', '#4fbf5f', light)
  context.beginPath()
  context.arc(198, 22, 10, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = '#ff3b5c'
  for (const [dx, dy] of [[-4, -2], [3, -5], [5, 2], [-2, 4]]) context.fillRect(198 + dx!, 22 + dy!, 2, 2)
  // The hatch and its little path.
  const hx = roomLeft(0) + 20
  context.fillStyle = '#9a8f80'
  context.beginPath()
  context.arc(hx, SURFACE, 11, Math.PI, 0)
  context.fill()
  context.fillStyle = '#ffcf4a'
  context.beginPath()
  context.arc(hx, SURFACE, 8, Math.PI, 0)
  context.fill()
  context.fillStyle = '#c99a2a'
  context.fillRect(hx - 1, SURFACE - 8, 2, 8)
  // Who knocks.
  if (game.visitor) {
    const bounce = Math.floor(view.time * 4) % 2
    const vx = hx + 22
    drawCritter(context, game.visitor, vx, SURFACE - 1, bounce)
    bubble(context, vx + 3, SURFACE - 26, game.critters.length < beds(game) ? 'heart' : 'bed', game.critters.length >= beds(game))
  }
}



function bubble(context: CanvasRenderingContext2D, x: number, y: number, what: Icon, crossed = false) {
  context.fillStyle = '#ffffff'
  context.fillRect(x, y + 1, 11, 9)
  context.fillRect(x + 1, y, 9, 11)
  context.fillRect(x + 2, y + 11, 2, 2)
  context.strokeStyle = '#2b2233'
  context.lineWidth = 1
  context.strokeRect(x + 0.5, y + 0.5, 10, 10)
  icon(context, what, x + 3 - (what === 'heart' ? 0 : 1), y + 2)
  if (crossed) {
    context.strokeStyle = '#e3263a'
    context.beginPath()
    context.moveTo(x + 2, y + 9)
    context.lineTo(x + 9, y + 2)
    context.stroke()
  }
}

const WALL: Record<RoomKind, string> = {
  door: '#cfc6b8', power: '#ffe7a3', water: '#bfe3ff', garden: '#d5f5c8', beds: '#e8d5ff', lounge: '#ffd0e4', knit: '#ffe0c8',
}

function drawDirt(context: CanvasRenderingContext2D) {
  context.fillStyle = '#7b5634'
  context.fillRect(0, SURFACE, W, H - SURFACE)
  context.fillStyle = '#6a482a'
  for (let i = 0; i < 160; i++) context.fillRect((i * 37) % W, SURFACE + ((i * 61) % (H - SURFACE)), 2, 1)
  context.fillStyle = '#8f6a45'
  for (let i = 0; i < 70; i++) context.fillRect((i * 83 + 11) % W, SURFACE + ((i * 29) % (H - SURFACE)), 1, 1)
}

function drawLift(context: CanvasRenderingContext2D, game: Game, view: View) {
  const bottom = floorTop(game.floors)
  context.fillStyle = '#4a3a55'
  context.fillRect(4, SURFACE - 2, LIFT - 8, bottom - SURFACE + 2)
  context.fillStyle = '#6b5a7a'
  for (let y = SURFACE; y < bottom; y += 6) context.fillRect(5, y, LIFT - 10, 1)
  // The little car going up and down.
  const span = bottom - SURFACE - 16
  const at = SURFACE + (span > 0 ? (Math.sin(view.time * 0.6) * 0.5 + 0.5) * span : 0)
  context.fillStyle = '#ffcf4a'
  context.fillRect(6, at, LIFT - 12, 14)
  context.fillStyle = '#c99a2a'
  context.fillRect(6, at, LIFT - 12, 2)
  context.fillStyle = '#9fe0ff'
  context.fillRect(8, at + 4, LIFT - 16, 5)
}

function drawRoom(context: CanvasRenderingContext2D, game: Game, view: View, room: Room) {
  const x = roomLeft(room.slot) + 1
  const y = floorTop(room.floor) + 1
  const w = ROOM_W - 2
  const h = FLOOR_H - 2
  context.fillStyle = WALL[room.kind]
  context.fillRect(x, y, w, h)
  // Wallpaper dots, floor and ceiling.
  context.fillStyle = 'rgba(0,0,0,0.05)'
  for (let i = 0; i < 12; i++) context.fillRect(x + 4 + ((i * 13) % (w - 8)), y + 5 + ((i * 7) % 18), 2, 2)
  context.fillStyle = '#a77a4f'
  context.fillRect(x, y + h - 4, w, 4)
  context.fillStyle = '#c99a6a'
  context.fillRect(x, y + h - 4, w, 1)
  context.fillStyle = '#5c4632'
  context.fillRect(x, y, w, 2)
  const floor = y + h - 4
  const busy = room.bunnies === 0 && game.critters.some(c => c.room === room.id)
  const t = view.time
  switch (room.kind) {
    case 'door': {
      // A round door with teeth, rolled open.
      context.fillStyle = '#8a8478'
      context.beginPath()
      context.arc(x + 12, floor - 16, 15, 0, Math.PI * 2)
      context.fill()
      context.fillStyle = '#ffcf4a'
      context.beginPath()
      context.arc(x + 12, floor - 16, 12, 0, Math.PI * 2)
      context.fill()
      context.fillStyle = '#c99a2a'
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2
        context.fillRect(x + 12 + Math.cos(a) * 9 - 1, floor - 16 + Math.sin(a) * 9 - 1, 3, 3)
      }
      // A smile on the door.
      context.fillStyle = '#2b2233'
      context.fillRect(x + 8, floor - 19, 2, 2)
      context.fillRect(x + 14, floor - 19, 2, 2)
      context.fillRect(x + 9, floor - 13, 6, 1)
      context.fillStyle = '#ff7ab8'
      context.fillRect(x + 30, floor - 1, 20, 1)
      break
    }
    case 'power': {
      const cx = x + 22
      const cy = floor - 15
      context.strokeStyle = '#8a5a2b'
      context.lineWidth = 2
      context.beginPath()
      context.arc(cx, cy, 12, 0, Math.PI * 2)
      context.stroke()
      context.lineWidth = 1
      const turn = busy ? t * 3 : 0
      for (let i = 0; i < 6; i++) {
        const a = turn + (i / 6) * Math.PI * 2
        context.beginPath()
        context.moveTo(cx, cy)
        context.lineTo(cx + Math.cos(a) * 11, cy + Math.sin(a) * 11)
        context.stroke()
      }
      context.fillStyle = '#8a5a2b'
      context.fillRect(cx - 1, cy, 2, 15)
      icon(context, 'power', x + w - 12, y + 6)
      break
    }
    case 'water': {
      context.fillStyle = '#7aa8c8'
      context.fillRect(x + 6, floor - 26, 22, 26)
      context.fillStyle = '#2f9bff'
      const level = 6 + (busy ? Math.sin(t * 2) * 2 : 0)
      context.fillRect(x + 8, floor - 18 + level / 3, 18, 16 - level / 3)
      context.fillStyle = '#bfe6ff'
      context.fillRect(x + 9, floor - 16 + level / 3, 6, 1)
      context.fillStyle = '#6b7a8a'
      context.fillRect(x + 28, floor - 22, 14, 3)
      context.fillRect(x + 40, floor - 22, 3, 8)
      if (busy) {
        context.fillStyle = '#2f9bff'
        context.fillRect(x + 41, floor - 12 + ((t * 20) % 9), 1, 2)
      }
      break
    }
    case 'garden': {
      context.fillStyle = '#fff3a0'
      context.fillRect(x + 8, y + 3, w - 16, 2)
      for (let i = 0; i < 3; i++) {
        const px = x + 6 + i * 13
        context.fillStyle = '#c0603a'
        context.fillRect(px, floor - 6, 9, 6)
        context.fillStyle = '#3bb54a'
        const sway = busy ? Math.round(Math.sin(t * 2 + i)) : 0
        context.fillRect(px + 3 + sway, floor - 14, 3, 8)
        context.fillRect(px + 1 + sway, floor - 12, 7, 3)
        context.fillStyle = '#ff3b5c'
        context.fillRect(px + 1 + sway, floor - 10, 2, 2)
        context.fillRect(px + 6 + sway, floor - 13, 2, 2)
      }
      break
    }
    case 'beds': {
      context.fillStyle = '#8a5a2b'
      context.fillRect(x + 4, floor - 28, 2, 28)
      context.fillRect(x + 40, floor - 28, 2, 28)
      context.fillStyle = '#7aa8ff'
      context.fillRect(x + 6, floor - 8, 34, 4)
      context.fillRect(x + 6, floor - 24, 34, 4)
      context.fillStyle = '#ffffff'
      context.fillRect(x + 7, floor - 10, 7, 2)
      context.fillRect(x + 7, floor - 26, 7, 2)
      // A moon on the wall.
      context.fillStyle = '#ffe98a'
      context.beginPath()
      context.arc(x + w - 12, y + 12, 5, 0, Math.PI * 2)
      context.fill()
      context.fillStyle = WALL.beds
      context.beginPath()
      context.arc(x + w - 10, y + 10, 4, 0, Math.PI * 2)
      context.fill()
      break
    }
    case 'lounge': {
      context.fillStyle = '#b45cff'
      context.fillRect(x + 4, floor - 4, 26, 4)
      context.fillStyle = '#2b2233'
      context.fillRect(x + w - 18, floor - 12, 12, 12)
      context.fillStyle = '#ffcf4a'
      context.beginPath()
      context.arc(x + w - 12, floor - 6, 3, 0, Math.PI * 2)
      context.fill()
      // A glitter ball and its spots.
      context.fillStyle = '#d0d8e8'
      context.beginPath()
      context.arc(x + w / 2, y + 8, 4, 0, Math.PI * 2)
      context.fill()
      if (busy) {
        const colors = ['#ff7ab8', '#7fd0ff', '#ffe14a', '#a8e6cf']
        for (let i = 0; i < 6; i++) {
          context.fillStyle = colors[(i + Math.floor(t * 3)) % 4]!
          context.fillRect(x + 4 + ((i * 23 + Math.floor(t * 8)) % (w - 8)), y + 12 + ((i * 11) % 20), 2, 2)
        }
      }
      break
    }
    case 'knit': {
      const colors = ['#ff7ab8', '#7fd0ff', '#ffe14a']
      colors.forEach((color, i) => {
        context.fillStyle = color
        context.beginPath()
        context.arc(x + 8 + i * 8, floor - 4, 4, 0, Math.PI * 2)
        context.fill()
      })
      // A spinning wheel.
      context.strokeStyle = '#8a5a2b'
      context.beginPath()
      context.arc(x + w - 16, floor - 14, 9, 0, Math.PI * 2)
      context.stroke()
      const a = busy ? t * 2 : 0
      context.beginPath()
      context.moveTo(x + w - 16 - Math.cos(a) * 9, floor - 14 - Math.sin(a) * 9)
      context.lineTo(x + w - 16 + Math.cos(a) * 9, floor - 14 + Math.sin(a) * 9)
      context.stroke()
      context.fillStyle = '#8a5a2b'
      context.fillRect(x + w - 17, floor - 6, 2, 6)
      break
    }
  }
  // Level pips.
  for (let i = 0; i < room.level; i++) {
    context.fillStyle = '#ffcf4a'
    context.fillRect(x + 2 + i * 4, y + 3, 3, 3)
    context.fillStyle = '#c99a2a'
    context.fillRect(x + 2 + i * 4, y + 5, 3, 1)
  }
  // How far the batch is.
  if (room.kind !== 'beds' && room.kind !== 'lounge' && room.progress > 0 && room.progress < 1) {
    context.fillStyle = 'rgba(0,0,0,0.25)'
    context.fillRect(x + 2, y + h - 2, w - 4, 2)
    context.fillStyle = '#3bd16f'
    context.fillRect(x + 2, y + h - 2, Math.round((w - 4) * room.progress), 2)
  }
}

function readyIcon(room: Room): Icon | undefined {
  switch (room.kind) {
    case 'power': return 'power'
    case 'water': return 'water'
    case 'garden': return 'food'
    case 'knit': return 'hat'
    case 'door': return 'acorn'
    default: return undefined
  }
}

function drawBunnies(context: CanvasRenderingContext2D, view: View, room: Room) {
  const x = roomLeft(room.slot)
  const floor = floorTop(room.floor) + FLOOR_H - 5
  for (let i = 0; i < room.bunnies; i++) {
    const bx = x + 8 + ((i * 17 + Math.floor(view.time * (6 + i))) % (ROOM_W - 16))
    const hop = Math.abs(Math.sin(view.time * 6 + i * 1.7)) * 5
    context.fillStyle = '#9a96a8'
    context.beginPath()
    context.arc(bx, floor - 3 - hop, 4, 0, Math.PI * 2)
    context.fill()
    context.fillStyle = '#c8c4d6'
    context.fillRect(bx - 3, floor - 10 - hop, 2, 4)
    context.fillRect(bx + 1, floor - 10 - hop, 2, 4)
    context.fillStyle = '#2b2233'
    context.fillRect(bx - 2, floor - 4 - hop, 1, 1)
    context.fillRect(bx + 1, floor - 4 - hop, 1, 1)
  }
}

export function paint(context: CanvasRenderingContext2D, game: Game, view: View) {
  context.imageSmoothingEnabled = false
  drawSurface(context, game, view)
  drawDirt(context)
  drawLift(context, game, view)
  // Floors: dug ones show their rooms and empty slots; the next to dig is marked.
  for (let floor = 0; floor < FLOORS; floor++) {
    const top = floorTop(floor)
    if (floor >= game.floors) {
      if (floor === game.floors) {
        context.strokeStyle = 'rgba(255,230,180,0.5)'
        context.setLineDash([3, 3])
        context.strokeRect(LIFT + 2.5, top + 4.5, W - LIFT - 6, FLOOR_H - 9)
        context.setLineDash([])
        icon(context, 'shovel', W / 2 + 6, top + FLOOR_H / 2 - 3)
        icon(context, 'acorn', W / 2 - 10, top + FLOOR_H / 2 - 3)
      }
      continue
    }
    for (let slot = 0; slot < SLOTS; slot++) {
      const room = game.rooms.find(r => r.floor === floor && r.slot === slot)
      if (room) drawRoom(context, game, view, room)
      else {
        context.fillStyle = '#5e422a'
        context.fillRect(roomLeft(slot) + 1, top + 1, ROOM_W - 2, FLOOR_H - 2)
        context.strokeStyle = 'rgba(255,230,180,0.45)'
        context.setLineDash([3, 3])
        context.strokeRect(roomLeft(slot) + 6.5, top + 6.5, ROOM_W - 13, FLOOR_H - 13)
        context.setLineDash([])
        context.fillStyle = 'rgba(255,230,180,0.7)'
        const cx = roomLeft(slot) + ROOM_W / 2
        const cy = top + FLOOR_H / 2
        context.fillRect(cx - 4, cy - 1, 9, 2)
        context.fillRect(cx - 1, cy - 4, 2, 9)
      }
    }
  }
  // Critters.
  for (const critter of game.critters) {
    if (view.dragging?.id === critter.id) continue
    const walker = view.walkers.get(critter.id)
    if (!walker) continue
    const roomId = critter.room ?? view.napRoom.get(critter.id)
    const room = game.rooms.find(r => r.id === roomId)
    if (!room) continue
    const floor = floorTop(room.floor) + FLOOR_H - 5
    const asleep = critter.room === undefined
    const glum = critter.mood < 30
    const x = roomLeft(room.slot) + walker.x
    if (asleep) {
      // Nappers lie on the bunks, more on the floor.
      const index = [...view.napRoom.entries()].filter(([, r]) => r === room.id).findIndex(([id]) => id === critter.id)
      const bunk = index % 2 ? 16 : 0
      const along = Math.floor(index / 2) % 4
      const sx = roomLeft(room.slot) + 14 + along * 8
      drawCritter(context, critter, index < 8 ? sx : x, index < 8 ? floor - 3 - bunk : floor, 0, index < 8)
      if (index < 8 && Math.floor(view.time + critter.id) % 3 === 0) {
        context.fillStyle = '#6a5acd'
        context.font = 'bold 6px monospace'
        context.fillText('z', sx + 3, floor - 10 - bunk - ((view.time * 4) % 4))
      }
    } else {
      drawCritter(context, critter, x, floor, walker.step, false, glum)
    }
    if (view.selected?.kind === 'critter' && view.selected.id === critter.id) {
      context.fillStyle = '#ffffff'
      context.fillRect(x - 1, floor - 16 - (critter.hat ? 4 : 0), 3, 3)
      context.fillStyle = '#2b2233'
      context.fillRect(x, floor - 15 - (critter.hat ? 4 : 0), 1, 1)
    }
    if (walker.poof > 0) {
      context.fillStyle = `rgba(255,255,255,${walker.poof})`
      context.beginPath()
      context.arc(x, floor - 5, 8 * (1.4 - walker.poof), 0, Math.PI * 2)
      context.fill()
    }
  }
  for (const room of game.rooms) {
    if (room.bunnies > 0) drawBunnies(context, view, room)
    const ready = readyIcon(room)
    if (ready && room.progress >= 1 && room.bunnies === 0) {
      const bob = Math.round(Math.sin(view.time * 5 + room.id) * 1.5)
      bubble(context, roomLeft(room.slot) + ROOM_W - 16, floorTop(room.floor) + 4 + bob, ready)
    }
  }
  // What is chosen.
  const chosen = view.selected
  if (chosen && chosen.kind !== 'critter') {
    let box: [number, number, number, number] | undefined
    if (chosen.kind === 'room') {
      const room = game.rooms.find(r => r.id === chosen.id)
      if (room) box = [roomLeft(room.slot), floorTop(room.floor), ROOM_W, FLOOR_H]
    } else if (chosen.kind === 'slot') box = [roomLeft(chosen.slot), floorTop(chosen.floor), ROOM_W, FLOOR_H]
    else box = [LIFT, floorTop(game.floors), W - LIFT, FLOOR_H]
    if (box) {
      context.strokeStyle = '#ffe14a'
      context.lineWidth = 2
      context.strokeRect(box[0] + 1, box[1] + 1, box[2] - 2, box[3] - 2)
      context.lineWidth = 1
    }
  }
  // Puffs, pops and the critter carried.
  for (const puff of view.puffs) {
    context.fillStyle = puff.color
    context.globalAlpha = Math.min(1, puff.life * 2)
    context.fillRect(Math.round(puff.x), Math.round(puff.y), 2, 2)
  }
  context.globalAlpha = 1
  context.font = 'bold 8px monospace'
  context.textBaseline = 'top'
  for (const pop of view.pops) {
    context.globalAlpha = Math.min(1, pop.life * 2)
    const width = context.measureText(pop.text).width
    context.fillStyle = '#2b2233'
    context.fillText(pop.text, Math.round(pop.x - width / 2) + 1, Math.round(pop.y) + 1)
    context.fillStyle = pop.color
    context.fillText(pop.text, Math.round(pop.x - width / 2), Math.round(pop.y))
    if (pop.icon) icon(context, pop.icon, pop.x + width / 2 + 1, pop.y)
  }
  context.globalAlpha = 1
  if (view.dragging) {
    const critter = game.critters.find(c => c.id === view.dragging!.id)
    if (critter) drawCritter(context, critter, view.dragging.x, view.dragging.y + 6, Math.floor(view.time * 8))
  }
  if (view.banner) {
    context.globalAlpha = Math.min(1, view.banner.life)
    context.font = 'bold 10px monospace'
    const width = context.measureText(view.banner.text).width + 12
    const bx = Math.round((W - width) / 2)
    context.fillStyle = '#2b2233'
    context.fillRect(bx + 2, 6, width, 15)
    context.fillStyle = '#ffe14a'
    context.fillRect(bx, 4, width, 15)
    context.fillStyle = '#2b2233'
    context.fillText(view.banner.text, bx + 6, 7)
    context.globalAlpha = 1
  }
}
