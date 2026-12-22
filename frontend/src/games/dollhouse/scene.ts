import { bubble, C, disk, drawDoll, drawSign, drawThing, FLYING, ICONS, placed, U, W, H, type Box } from './art'
import { FRIDGE_FOOD, HEIGHT, isLit, ROOM_BOX, ROOMS, THINGS, thingById, type House, type Look, type RoomId } from './house'

/* The whole house painted for one frame, and what is where on it to be tapped or grabbed. */

export type Bubble = { x: number; y: number; sign: string; life: number }
export type Flight = { sign: string; from: [number, number]; to: [number, number]; ms: number; age: number }
export type Grab = { kind: 'doll'; who: number } | { kind: 'loose'; id: number }

export type Scene = {
  t: number
  bubbles: Bubble[]
  flights: Flight[]
  /** Things wiggling, until when (scene time). */
  wiggle: Record<string, number>
  twinkle?: string
  held?: Grab
  /** Where everything was drawn last, for the hands. */
  boxes: Map<string, Box>
  dolls: Map<number, Box>
  loose: Map<number, Box>
  fridge: Box[]
}

export const newScene = (): Scene => ({ t: 0, bubbles: [], flights: [], wiggle: {}, boxes: new Map(), dolls: new Map(), loose: new Map(), fridge: [] })

const px = (units: number) => Math.round(units * U)

function rect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  c.fillStyle = C[color] ?? color
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

const SKY: Record<string, [string, string]> = { day: ['#7fc8ff', '#d9f2ff'], night: ['#0d1035', '#3a2f6a'], winterDay: ['#a8b8cc', '#eef4fa'], winterNight: ['#0d1035', '#2a3050'] }

function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map(i => parseInt(a.slice(i, i + 2), 16))
  const pb = [1, 3, 5].map(i => parseInt(b.slice(i, i + 2), 16))
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t)).join(',')})`
}

function paintOutside(c: CanvasRenderingContext2D, house: House, t: number) {
  const winter = house.season === 'winter'
  const [top, bottom] = SKY[(winter ? 'winter' : '') + (house.night ? (winter ? 'Night' : 'night') : winter ? 'Day' : 'day')]!
  // The sky in bands, as a pixel game would.
  const groundY = px(76)
  for (let band = 0; band < 12; band++) {
    rect(c, 0, (band * groundY) / 12, W, groundY / 12 + 1, mix(top, bottom, band / 11))
  }
  if (house.night) {
    for (let i = 0; i < 40; i++) {
      const twinkle = (Math.floor(t * 2) + i) % 7 === 0
      rect(c, (i * 73) % W, (i * 37) % (groundY - 40), 1, 1, twinkle ? '#ffffff' : 'rgba(255,255,255,0.6)')
    }
  } else {
    for (let i = 0; i < 3; i++) {
      const cx = ((t * (2 + i) + i * 110) % (W + 60)) - 30
      const cy = 20 + i * 18
      rect(c, cx, cy, 22, 5, 'w')
      rect(c, cx + 5, cy - 3, 11, 3, 'w')
      rect(c, cx + 2, cy + 5, 18, 1, winter ? 'g' : '#cfe8fa')
    }
  }
  if (winter) {
    for (let i = 0; i < 50; i++) {
      const x = (i * 47 + t * (8 + (i % 4) * 3)) % W
      const y = (i * 29 + t * (12 + (i % 3) * 4)) % groundY
      rect(c, x, y, 1, 1, 'w')
    }
  }
  // The ground: grass, and earth below.
  rect(c, 0, groundY, W, H - groundY, '#7b5634')
  for (let i = 0; i < 120; i++) rect(c, (i * 37) % W, groundY + 6 + ((i * 53) % (H - groundY - 6)), 2, 1, '#6a482a')
  const grass = winter ? 'w' : house.season === 'autumn' ? '#c8a040' : '#5cbf4a'
  rect(c, 0, groundY, W, 4, grass)
  for (let x = 1; x < W; x += 4) rect(c, x, groundY - 1 - (x % 3 === 0 ? 1 : 0), 1, 1 + (x % 3 === 0 ? 1 : 0), grass)
}

function paintShell(c: CanvasRenderingContext2D, house: House, t: number) {
  const winter = house.season === 'winter'
  // Walls.
  rect(c, px(3), px(30), px(74), px(71), '#5a3a22')
  rect(c, px(3) + 2, px(30), px(74) - 4, px(71) - 2, '#b9774a')
  // Floors between storeys.
  for (const y of [53, 76]) rect(c, px(3) + 2, px(y), px(74) - 4, px(1), '#8a5530')
  // The chimney, smoking while the fire burns.
  rect(c, px(58), px(3), px(4), px(10), '#4a2a1a')
  rect(c, px(58) + 1, px(3) + 1, px(4) - 2, px(10), '#8a4a32')
  for (let y = px(3) + 3; y < px(13); y += 3) rect(c, px(58) + 1 + ((y / 3) % 2) * 3, y, 4, 1, '#6a3a26')
  if (winter) rect(c, px(58), px(3) - 2, px(4), 3, 'w')
  if (house.flags.fire) {
    for (let i = 0; i < 4; i++) {
      const rise = (t * 8 + i * 6) % 24
      const r = 2 + Math.floor(rise / 8)
      disk(c, px(60) + Math.sin(t + i) * 3 + rise / 3, px(3) - rise, r, `rgba(220,220,230,${0.8 - rise / 30})`)
    }
  }
  // The roof, row by row from its top.
  const peak = px(1)
  const eaves = px(31)
  for (let y = peak; y < eaves; y++) {
    const half = ((y - peak) / (eaves - peak)) * px(38)
    const color = winter && y < peak + (eaves - peak) * 0.3 ? '#ffffff' : (y - peak) % 6 === 5 ? '#9a2e26' : '#c8463a'
    rect(c, px(40) - half, y, half * 2, 1, color)
  }
  rect(c, px(2), eaves - 2, px(76), 3, '#7a2a22')
}

/** A window onto the sky outside, with curtains. */
function window_(c: CanvasRenderingContext2D, house: House, x: number, y: number, w: number, h: number, curtain: string) {
  rect(c, x - 1, y - 1, w + 2, h + 2, '#6a4a2a')
  rect(c, x, y, w, h, house.night ? '#1b1f4a' : house.season === 'winter' ? '#dde8f2' : '#9fd8ff')
  if (house.night) rect(c, x + w - 4, y + 2, 2, 2, '#ffe98a')
  else rect(c, x + 2, y + 3, 5, 2, '#ffffff')
  rect(c, x + Math.floor(w / 2), y, 1, h, '#6a4a2a')
  rect(c, x, y + Math.floor(h / 2), w, 1, '#6a4a2a')
  rect(c, x - 3, y - 2, 4, h + 3, curtain)
  rect(c, x + w - 1, y - 2, 4, h + 3, curtain)
  rect(c, x - 4, y - 3, w + 8, 1, '#6a4a2a')
  rect(c, x - 2, y + h + 1, w + 4, 1, '#c99a6a')
}

/** What hangs on a room's walls. */
function decorate(c: CanvasRenderingContext2D, room: RoomId, house: House, x: number, y: number) {
  switch (room) {
    case 'bedroom':
      window_(c, house, x + 8, y + 12, 14, 12, '#ff8fc7')
      break
    case 'kids': {
      const colors = ['#e3263a', '#ffe14a', '#4a7dff', '#3bb54a', '#b45cff']
      for (let i = 0; i < 9; i++) {
        const fx = x + 4 + i * 7
        const sag = Math.round(Math.sin((i / 8) * Math.PI) * 3)
        rect(c, fx, y + 6 + sag, 5, 1, colors[i % 5]!)
        rect(c, fx + 1, y + 7 + sag, 3, 1, colors[i % 5]!)
        rect(c, fx + 2, y + 8 + sag, 1, 1, colors[i % 5]!)
      }
      window_(c, house, x + 10, y + 16, 12, 12, '#ffe14a')
      break
    }
    case 'bath':
      disk(c, x + 20, y + 18, 6, '#6a4a2a')
      disk(c, x + 20, y + 18, 5, house.night ? '#1b1f4a' : '#9fd8ff')
      break
    case 'living':
      // A painting of hills, and a rug.
      rect(c, x + 34, y + 12, 18, 13, '#c99a2a')
      rect(c, x + 35, y + 13, 16, 11, '#9fd8ff')
      disk(c, x + 40, y + 24, 6, '#3bb54a')
      disk(c, x + 48, y + 25, 5, '#2a7a3a')
      rect(c, x + 35, y + 24, 16, 1, '#c99a2a')
      rect(c, x + 46, y + 15, 2, 2, '#ffe14a')
      window_(c, house, x + 80, y + 12, 14, 12, '#3bb54a')
      rect(c, x + 26, y + 63, 40, 2, '#c8463a')
      break
    case 'kitchen':
      window_(c, house, x + 56, y + 9, 16, 11, '#ff9a3c')
      // A shelf of plates.
      rect(c, x + 26, y + 22, 20, 1, '#8a5a2b')
      for (let i = 0; i < 4; i++) disk(c, x + 29 + i * 5, y + 19, 2, i % 2 ? '#9fd3ff' : '#ffffff')
      break
    case 'cellar':
      rect(c, x + 90, y + 6, 14, 6, '#3a3a40')
      rect(c, x + 91, y + 7, 12, 4, house.night ? '#141830' : '#5a7a5a')
      break
  }
}

const FLOORING: Record<RoomId, [string, string]> = {
  attic: ['#9a6a3a', '#7a4a24'], bedroom: ['#b07a4a', '#8a5530'], kids: ['#7ab0d8', '#5a90b8'], bath: ['#e8e8f0', '#c0c0cc'],
  living: ['#a8683a', '#7a4a24'], kitchen: ['#d8c8a8', '#b0a080'], cellar: ['#5a5a62', '#44444c'], garden: ['', ''],
}

function paintRoom(c: CanvasRenderingContext2D, room: RoomId, house: House) {
  const box = ROOM_BOX[room]
  const x = px(box.x)
  const y = px(box.y)
  const w = px(box.w)
  const h = px(box.h)
  c.save()
  c.beginPath()
  c.rect(x, y, w, h)
  c.clip()
  switch (room) {
    case 'attic':
      rect(c, x, y, w, h, '#d9b98c')
      for (let i = 0; i < w; i += 7) rect(c, x + i, y, 1, h, '#b8946a')
      for (let i = 0; i < 12; i++) rect(c, x + ((i * 31) % w), y + ((i * 13) % h), 1, 2, '#c4a070')
      break
    case 'bedroom':
      rect(c, x, y, w, h, '#ffe4ee')
      for (let j = 0; j < h; j += 7) for (let i = (j / 7) % 2 ? 3 : 0; i < w; i += 7) rect(c, x + i, y + j + 2, 2, 2, '#ffc0d6')
      break
    case 'kids':
      rect(c, x, y, w, h, '#e4f4ff')
      for (let j = 0; j < h; j++) for (let i = -h; i < w; i += 10) rect(c, x + i + j, y + j, 4, 1, '#cde6ff')
      break
    case 'bath':
      rect(c, x, y, w, h, '#bde9e4')
      for (let i = 0; i < w; i += 6) rect(c, x + i, y, 1, h, '#e8fbf8')
      for (let j = 0; j < h; j += 6) rect(c, x, y + j, w, 1, '#e8fbf8')
      break
    case 'living':
      rect(c, x, y, w, h, '#fff1c7')
      for (let i = 0; i < w; i += 8) rect(c, x + i, y, 4, h, '#ffe8a8')
      rect(c, x, y + h - 14, w, 1, '#c99a6a')
      break
    case 'kitchen':
      rect(c, x, y, w, h, '#ffffff')
      for (let j = 0; j < h; j += 6) for (let i = (j / 6) % 2 ? 6 : 0; i < w; i += 12) rect(c, x + i, y + j, 6, 6, '#ffd9b0')
      break
    case 'cellar':
      rect(c, x, y, w, h, '#7a7a86')
      for (let j = 0; j < h; j += 6) {
        rect(c, x, y + j, w, 1, '#62626e')
        for (let i = (j / 6) % 2 ? 0 : 6; i < w; i += 12) rect(c, x + i, y + j, 1, 6, '#62626e')
      }
      // Rails for the train.
      rect(c, x, y + h - 5, w, 1, '#3a3a40')
      for (let i = 0; i < w; i += 4) rect(c, x + i, y + h - 4, 2, 1, '#6a482a')
      break
  }
  decorate(c, room, house, x, y)
  const [floor, edge] = FLOORING[room]
  rect(c, x, y + h - 3, w, 3, floor)
  rect(c, x, y + h - 3, w, 1, edge)
  c.restore()
}

/** Draws the house as it is now, and notes where everything went. */
export function paint(c: CanvasRenderingContext2D, house: House, scene: Scene, looks: Record<string, Look>) {
  const t = scene.t
  c.imageSmoothingEnabled = false
  paintOutside(c, house, t)
  paintShell(c, house, t)
  for (const room of ROOMS) if (room !== 'garden') paintRoom(c, room, house)

  scene.boxes.clear()
  scene.fridge = []
  const late: (() => void)[] = []
  for (const thing of THINGS) {
    const look = looks[thing.id]!
    if (look.hidden) continue
    const wiggle = (scene.wiggle[thing.id] ?? 0) > t ? (Math.floor(t * 20) % 2 ? 1 : -1) : 0
    const draw = () => {
      const box = drawThing(c, thing.id, px(thing.x) + wiggle, px(thing.y), house, look, t)
      scene.boxes.set(thing.id, box)
      if (scene.twinkle === thing.id && Math.floor(t * 3) % 2) {
        rect(c, box[0] + box[2] - 1, box[1] - 2, 1, 3, 'w')
        rect(c, box[0] + box[2] - 2, box[1] - 1, 3, 1, 'w')
      }
      if (thing.id === 'fridge' && house.flags.fridge) {
        FRIDGE_FOOD.forEach((food, i) => {
          const fx = box[0] + 1 + (i % 2) * 8 + 4
          const fy = box[1] + 9 + Math.floor(i / 2) * 9
          drawSign(c, food, fx, fy)
          scene.fridge.push([fx - 4, fy - 8, 8, 8])
        })
      }
    }
    // Lamps and the eyes in the dark come after the dark, so they show through it.
    if (thing.id.startsWith('lamp-') || thing.id === 'bulb' || thing.id === 'eyes') late.push(draw)
    else draw()
  }

  // Loose things, then the family.
  scene.loose.clear()
  for (const item of house.loose) {
    const held = scene.held?.kind === 'loose' && scene.held.id === item.id
    const box = drawSign(c, item.sign, px(item.x), px(item.y) - (held ? 2 : 0))
    scene.loose.set(item.id, box)
  }
  scene.dolls.clear()
  for (const doll of house.dolls) {
    const held = scene.held?.kind === 'doll' && scene.held.who === doll.who
    const seat = doll.seat ? thingById(doll.seat)?.seat : undefined
    const step = held ? Math.floor(t * 8) : 0
    const box = drawDoll(c, doll.who, px(doll.x), px(doll.y) - (held ? 2 : 0), doll.hat, !!seat?.lie, step)
    scene.dolls.set(doll.who, box)
  }

  // The dark of rooms without light.
  for (const room of ROOMS) {
    if (room === 'garden' || isLit(house, room)) continue
    const box = ROOM_BOX[room]
    c.fillStyle = room === 'cellar' ? 'rgba(8,8,22,0.86)' : 'rgba(16,20,58,0.58)'
    c.fillRect(px(box.x), px(box.y), px(box.w), px(box.h))
  }
  for (const draw of late) draw()

  // Things flying, and what is said.
  for (const flight of scene.flights) {
    const k = Math.min(1, flight.age / flight.ms)
    const ease = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2
    const x = px(flight.from[0] + (flight.to[0] - flight.from[0]) * ease)
    const y = px(flight.from[1] + (flight.to[1] - flight.from[1]) * ease)
    const rows = FLYING[flight.sign] ?? ICONS[flight.sign]
    if (rows) placed(c, rows, x, y + rows.length / 2, flight.to[0] < flight.from[0] && flight.sign !== '🚂')
    else drawSign(c, flight.sign, x, y + 4)
  }
  for (const say of scene.bubbles) bubble(c, say.sign, px(say.x), px(say.y))
}

const inside = (box: Box | undefined, x: number, y: number, slack = 1) => !!box && box[2] > 0 && x >= box[0] - slack && x < box[0] + box[2] + slack && y >= box[1] - slack && y < box[1] + box[3] + slack

/** What is at a point of the picture: a doll or a loose thing to grab, food in the open fridge, a thing to tap, or nothing. */
export function hit(house: House, scene: Scene, x: number, y: number): Grab | { kind: 'food'; index: number } | { kind: 'thing'; id: string } | undefined {
  for (const doll of [...house.dolls].reverse()) if (inside(scene.dolls.get(doll.who), x, y)) return { kind: 'doll', who: doll.who }
  for (const item of [...house.loose].reverse()) if (inside(scene.loose.get(item.id), x, y, 2)) return { kind: 'loose', id: item.id }
  const food = scene.fridge.findIndex(box => inside(box, x, y, 0))
  if (food >= 0) return { kind: 'food', index: food }
  for (const thing of [...THINGS].reverse()) if (thing.tap && inside(scene.boxes.get(thing.id), x, y)) return { kind: 'thing', id: thing.id }
  return undefined
}

export const SCENE_HEIGHT_UNITS = HEIGHT
