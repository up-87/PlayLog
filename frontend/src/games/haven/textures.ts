import { Random } from '../random'
import { TILE, TILE_COUNT } from './world'

/**
 * Blockhaven's pictures, all painted here pixel by pixel: one atlas of 16×16 tiles for the blocks
 * (and the cracks over a block being broken), and little icons for the things carried.
 */

export const TILE_SIZE = 16
export const ATLAS_COLUMNS = 8
export const ATLAS_ROWS = Math.ceil(TILE_COUNT / ATLAS_COLUMNS)

type Rgba = [number, number, number, number]
const hex = (value: string, alpha = 255): Rgba => {
  const n = parseInt(value.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, alpha]
}
const jitter = (color: Rgba, by: number): Rgba => [clamp(color[0] + by), clamp(color[1] + by), clamp(color[2] + by), color[3]]
const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))

type Painter = (put: (x: number, y: number, color: Rgba) => void, random: Random) => void

/** Speckles of [colors] over all sixteen by sixteen, each a little lighter or darker. */
const speckle = (colors: string[], spread = 14): Painter => (put, random) => {
  const palette = colors.map(color => hex(color))
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(x, y, jitter(random.pick(palette), (random.next() - 0.5) * spread))
}

/** Stone with flecks of [fleck] in a few clusters: ore. */
const ore = (fleck: string, light: string): Painter => (put, random) => {
  speckle(['#7d7d7d', '#8a8a8a', '#737373', '#858585'], 16)(put, random)
  const f = hex(fleck)
  const l = hex(light)
  for (let n = 0; n < 5; n++) {
    const cx = 2 + random.int(12)
    const cy = 2 + random.int(12)
    put(cx, cy, f)
    put(cx + 1, cy, f)
    put(cx, cy + 1, jitter(f, -20))
    put(cx + 1, cy + 1, l)
  }
}

const cobble: Painter = (put, random) => {
  const stones = ['#6f6f6f', '#8b8b8b', '#7a7a7a', '#999999'].map(c => hex(c))
  const mortar = hex('#4e4e4e')
  // Rough round stones on a grid knocked out of true, mortar between.
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(x, y, mortar)
  const cells = [[0, 0, 6, 5], [6, 0, 10, 4], [0, 5, 5, 6], [5, 4, 7, 7], [12, 4, 4, 5], [0, 11, 7, 5], [7, 11, 5, 5], [12, 9, 4, 7]]
  for (const [cx, cy, w, h] of cells) {
    const base = random.pick(stones)
    for (let y = cy! + 1; y < cy! + h! - 0; y++) for (let x = cx! + 1; x < cx! + w! - 0; x++) put(x, y, jitter(base, (random.next() - 0.5) * 18 + (y === cy! + 1 ? 14 : 0)))
  }
}

const planks: Painter = (put, random) => {
  const colors = ['#b48a52', '#a67d47', '#bd935a'].map(c => hex(c))
  for (let y = 0; y < 16; y++) {
    const board = Math.floor(y / 4)
    const base = colors[board % 3]!
    for (let x = 0; x < 16; x++) {
      let c = jitter(base, (random.next() - 0.5) * 10 + Math.sin((x + board * 5) * 0.9) * 5)
      if (y % 4 === 3) c = hex('#6e4f2a')
      if (x === ((board * 7 + 3) % 16) && y % 4 !== 3) c = hex('#7d5a31')
      put(x, y, c)
    }
  }
}

const bark = (dark: string, light: string): Painter => (put, random) => {
  const d = hex(dark)
  const l = hex(light)
  for (let x = 0; x < 16; x++) {
    const groove = random.next() < 0.3
    for (let y = 0; y < 16; y++) put(x, y, jitter(groove ? d : l, (random.next() - 0.5) * 14 + (groove ? 0 : Math.sin(y * 0.8 + x) * 6)))
  }
}

const rings = (outer: string, inner: string, line: string): Painter => (put, random) => {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const r = Math.hypot(x - 7.5, y - 7.5)
      const edge = x === 0 || y === 0 || x === 15 || y === 15
      put(x, y, jitter(hex(edge ? outer : Math.floor(r) % 3 === 0 ? line : inner), (random.next() - 0.5) * 8))
    }
  }
}

const leaves = (colors: string[]): Painter => (put, random) => {
  const palette = colors.map(c => hex(c))
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      // Holes to see through.
      if (random.next() < 0.16) put(x, y, [0, 0, 0, 0])
      else put(x, y, jitter(random.pick(palette), (random.next() - 0.5) * 22))
    }
  }
}

const wool = (color: string): Painter => (put, random) => {
  const base = hex(color)
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(x, y, jitter(base, (random.next() - 0.5) * 12 + ((x + y * 3) % 5 === 0 ? -10 : 0)))
}

const brick = (bricks: string[], mortar: string, w = 8, h = 4): Painter => (put, random) => {
  const palette = bricks.map(c => hex(c))
  const m = hex(mortar)
  for (let row = 0; row < 16 / h; row++) {
    const shift = row % 2 ? w / 2 : 0
    for (let col = -1; col <= 16 / w; col++) {
      const base = random.pick(palette)
      for (let y = row * h; y < row * h + h; y++) {
        for (let x = col * w + shift; x < col * w + shift + w; x++) {
          if (x < 0 || x > 15) continue
          const line = y === row * h + h - 1 || x === col * w + shift + w - 1
          put(x, y, line ? m : jitter(base, (random.next() - 0.5) * 12))
        }
      }
    }
  }
}

const grassSide: Painter = (put, random) => {
  speckle(['#8a5d3b', '#7a5034', '#93673f'])(put, random)
  const greens = ['#5d9e3a', '#6aae43', '#4f8f33'].map(c => hex(c))
  for (let x = 0; x < 16; x++) {
    const hang = 3 + random.int(3)
    for (let y = 0; y < hang; y++) put(x, y, jitter(random.pick(greens), (random.next() - 0.5) * 12))
  }
}

const snowSide: Painter = (put, random) => {
  speckle(['#8a5d3b', '#7a5034', '#93673f'])(put, random)
  for (let x = 0; x < 16; x++) {
    const hang = 3 + random.int(2)
    for (let y = 0; y < hang; y++) put(x, y, jitter(hex('#f2f6fa'), (random.next() - 0.5) * 10))
  }
}

const glass: Painter = put => {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const frame = x === 0 || y === 0 || x === 15 || y === 15
      const glint = (x - y === 3 || x - y === 4) && x > 4 && x < 12
      put(x, y, frame ? hex('#d6eef5') : glint ? hex('#ffffff', 200) : [0, 0, 0, 0])
    }
  }
}

const water: Painter = (put, random) => {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(x, y, jitter(hex('#2f6fd0', 170), Math.sin((x + y * 2) * 0.7) * 10 + (random.next() - 0.5) * 8))
}

const torch: Painter = put => {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(x, y, [0, 0, 0, 0])
  for (let y = 6; y < 16; y++) {
    put(7, y, hex('#8a5d30'))
    put(8, y, hex('#6b4423'))
  }
  put(7, 5, hex('#ffd23f'))
  put(8, 5, hex('#ffb02e'))
  put(7, 4, hex('#fff3a0'))
  put(8, 4, hex('#ffd23f'))
  put(7, 3, hex('#ff8a3a'))
}

const lamp: Painter = (put, random) => {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const frame = x === 0 || y === 0 || x === 15 || y === 15 || x === 7 || y === 7
      put(x, y, frame ? hex('#8a6a3a') : jitter(hex('#ffe58a'), (random.next() - 0.5) * 30))
    }
  }
}

const flower: Painter = put => {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(x, y, [0, 0, 0, 0])
  for (let y = 8; y < 16; y++) put(7, y, hex('#3d7d2a'))
  put(6, 11, hex('#4f8f33'))
  put(5, 10, hex('#4f8f33'))
  put(8, 12, hex('#4f8f33'))
  put(9, 11, hex('#4f8f33'))
  for (const [x, y] of [[7, 4], [6, 5], [8, 5], [7, 6], [6, 6], [8, 6], [7, 7]] as const) put(x, y, hex('#e8434b'))
  put(7, 5, hex('#ffd23f'))
}

const tallGrass: Painter = (put, random) => {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(x, y, [0, 0, 0, 0])
  for (let blade = 0; blade < 7; blade++) {
    let x = 2 + random.int(12)
    const top = 3 + random.int(8)
    for (let y = 15; y >= top; y--) {
      put(x, y, jitter(hex('#6aae43'), (random.next() - 0.5) * 30))
      if (random.next() < 0.2) x += random.int(3) - 1
      x = Math.max(0, Math.min(15, x))
    }
  }
}

const crack = (stage: number): Painter => (put, random) => {
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(x, y, [0, 0, 0, 0])
  // Cracks spreading from the middle, longer each stage.
  const dark: Rgba = [20, 20, 20, 210]
  for (let line = 0; line < 3 + stage; line++) {
    let x = 8
    let y = 8
    const angle = random.next() * Math.PI * 2
    for (let k = 0; k < 2 + stage * 1.2; k++) {
      x += Math.cos(angle) + (random.next() - 0.5)
      y += Math.sin(angle) + (random.next() - 0.5)
      if (x >= 0 && x < 16 && y >= 0 && y < 16) put(Math.floor(x), Math.floor(y), dark)
    }
  }
}

const PAINTERS: Record<number, Painter> = {
  [TILE.grassTop]: speckle(['#5d9e3a', '#6aae43', '#4f8f33', '#64a63f'], 18),
  [TILE.grassSide]: grassSide,
  [TILE.dirt]: speckle(['#8a5d3b', '#7a5034', '#93673f', '#6f4a2f']),
  [TILE.stone]: speckle(['#7d7d7d', '#8a8a8a', '#737373', '#858585'], 16),
  [TILE.cobble]: cobble,
  [TILE.sand]: speckle(['#e3d39a', '#d9c98c', '#ecdca6'], 12),
  [TILE.water]: water,
  [TILE.logSide]: bark('#4f3a22', '#6b4f2e'),
  [TILE.logTop]: rings('#5a4228', '#b8925a', '#9a7444'),
  [TILE.leaves]: leaves(['#3f8a2e', '#4f9a36', '#357a27']),
  [TILE.planks]: planks,
  [TILE.glass]: glass,
  [TILE.coalOre]: ore('#1e1e1e', '#3a3a3a'),
  [TILE.ironOre]: ore('#c89a74', '#e6c4a4'),
  [TILE.goldOre]: ore('#f2c230', '#fff07a'),
  [TILE.gemOre]: ore('#3ad6c8', '#b4fff6'),
  [TILE.bedrock]: speckle(['#2b2b2b', '#454545', '#1c1c1c', '#5a5a5a'], 30),
  [TILE.snowTop]: speckle(['#f2f6fa', '#e8eef5', '#ffffff'], 8),
  [TILE.snowSide]: snowSide,
  [TILE.torch]: torch,
  [TILE.brick]: brick(['#a6503a', '#b45a42', '#984832'], '#c9bfae'),
  [TILE.wool]: wool('#eeeeee'),
  [TILE.redWool]: wool('#c8403a'),
  [TILE.blueWool]: wool('#3a5ac8'),
  [TILE.yellowWool]: wool('#e8c838'),
  [TILE.paleSide]: bark('#c9c4b4', '#e8e4d8'),
  [TILE.paleTop]: rings('#d8d4c4', '#d8b880', '#c09c64'),
  [TILE.pineLeaves]: leaves(['#2a5a3a', '#306644', '#244e32']),
  [TILE.lamp]: lamp,
  [TILE.gravel]: speckle(['#8c8480', '#6e6662', '#a09894', '#5c5450'], 20),
  [TILE.stoneBrick]: brick(['#8a8a8a', '#7e7e7e', '#949494'], '#5a5a5a', 8, 8),
  [TILE.flower]: flower,
  [TILE.tallGrass]: tallGrass,
  [TILE.white]: put => {
    for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) put(x, y, [255, 255, 255, 255])
  },
}
for (let stage = 0; stage < 10; stage++) PAINTERS[TILE.crack0 + stage] = crack(stage)

/** The atlas of every tile, as pixels: [ATLAS_COLUMNS] tiles across. Painted from a fixed seed, the same everywhere. */
export function paintAtlas(): ImageData | { width: number; height: number; data: Uint8ClampedArray } {
  const width = ATLAS_COLUMNS * TILE_SIZE
  const height = ATLAS_ROWS * TILE_SIZE
  const data = new Uint8ClampedArray(width * height * 4)
  for (let tile = 0; tile < TILE_COUNT; tile++) {
    const painter = PAINTERS[tile]
    if (!painter) continue
    const ox = (tile % ATLAS_COLUMNS) * TILE_SIZE
    const oy = Math.floor(tile / ATLAS_COLUMNS) * TILE_SIZE
    const random = new Random('HAVEN', `tile:${tile}`)
    painter((x, y, color) => {
      if (x < 0 || x > 15 || y < 0 || y > 15) return
      const o = ((oy + y) * width + ox + x) * 4
      data[o] = color[0]
      data[o + 1] = color[1]
      data[o + 2] = color[2]
      data[o + 3] = color[3]
    }, random)
  }
  return { width, height, data }
}

/** Where a tile lies in the atlas, in texture coordinates: left, top, right, bottom. */
export function tileUv(tile: number): [number, number, number, number] {
  const u = (tile % ATLAS_COLUMNS) / ATLAS_COLUMNS
  const v = Math.floor(tile / ATLAS_COLUMNS) / ATLAS_ROWS
  return [u, v, u + 1 / ATLAS_COLUMNS, v + 1 / ATLAS_ROWS]
}

// ── Icons ────────────────────────────────────────────────────────────────────

/** Things that are no blocks, drawn from little maps: a letter a colour, a dot nothing. */
const ICON_MAPS: Record<string, { map: string[]; colors: Record<string, string> }> = {
  stick: { map: ['..........b', '.........bw', '........bw.', '.......bw..', '......bw...', '.....bw....', '....bw.....', '...bw......', '..bw.......', '.bw........', 'bw.........'], colors: { b: '#6b4423', w: '#a67d47' } },
  coal: { map: ['...kkk...', '..kgkkk..', '.kkkkgkk.', '.kgkkkkk.', '.kkkkkgk.', '..kkgkk..', '...kkk...'], colors: { k: '#1e1e1e', g: '#4a4a4a' } },
  iron: { map: ['..wwwwww.', '.wllllllw', 'wllllllw.', 'wddddddw.', '.wwwwww..'], colors: { w: '#ffffff', l: '#d8d8d8', d: '#a8a8a8' } },
  gold: { map: ['..wwwwww.', '.wllllllw', 'wllllllw.', 'wddddddw.', '.wwwwww..'], colors: { w: '#fff6b0', l: '#f2c230', d: '#c8961a' } },
  gem: { map: ['..ccc..', '.cwlcc.', 'cwllldc', 'clllddc', '.cldd c', '..cdc..', '...c...'], colors: { c: '#1a8a80', w: '#ffffff', l: '#7af0e4', d: '#2ab8aa' } },
  apple: { map: ['....g....', '...bgg...', '.rrbrrr..', 'rrwrrrrr.', 'rwrrrrrr.', 'rrrrrrrr.', 'rrrrrrdr.', '.rrrrdr..', '..rr.r...'], colors: { g: '#4f9a36', b: '#6b4423', r: '#d8343a', w: '#ff9a9a', d: '#9a1e24' } },
  mutton: { map: ['...rrrr..', '..rrpprr.', '.rrppppr.', '.rppppr..', 'wwrrrr...', 'ww.......'], colors: { r: '#b4403a', p: '#e88a80', w: '#f2ecdc' } },
}
const TOOL_HEADS: Record<string, string> = { wood: '#a67d47', stone: '#8a8a8a', iron: '#e0e0e0' }

function paintMap(context: CanvasRenderingContext2D, map: string[], colors: Record<string, string>, size: number) {
  const cell = size / 12
  const ox = (size - map[0]!.length * cell) / 2
  const oy = (size - map.length * cell) / 2
  map.forEach((row, y) => [...row].forEach((ch, x) => {
    const color = colors[ch]
    if (!color) return
    context.fillStyle = color
    context.fillRect(Math.floor(ox + x * cell), Math.floor(oy + y * cell), Math.ceil(cell), Math.ceil(cell))
  }))
}

function paintTool(context: CanvasRenderingContext2D, kind: 'pick' | 'sword', grade: string, size: number) {
  const cell = size / 12
  const put = (x: number, y: number, color: string) => {
    context.fillStyle = color
    context.fillRect(Math.floor(x * cell), Math.floor(y * cell), Math.ceil(cell), Math.ceil(cell))
  }
  const head = TOOL_HEADS[grade]!
  // A handle from the lower left corner.
  for (let k = 0; k < 7; k++) put(1 + k, 10 - k, '#6b4423')
  if (kind === 'pick') {
    for (const [x, y] of [[4, 2], [5, 1], [6, 1], [7, 1], [8, 2], [9, 3], [10, 4], [10, 5], [10, 6], [3, 2], [9, 2]] as const) put(x, y, head)
    put(7, 3, head)
    put(8, 3, '#000000')
  } else {
    for (let k = 0; k < 6; k++) put(5 + k, 6 - k, head)
    for (let k = 0; k < 5; k++) put(6 + k, 6 - k, '#ffffff')
    put(3, 6, '#3a3a3a')
    put(5, 8, '#3a3a3a')
  }
}

/** Paints item [name] (a key of ITEMS in sim.ts that is no block) on a square [size] wide. */
export function paintIcon(context: CanvasRenderingContext2D, name: string, size: number) {
  context.imageSmoothingEnabled = false
  const tool = name.match(/^(wood|stone|iron)(Pick|Sword)$/)
  if (tool) return paintTool(context, tool[2] === 'Pick' ? 'pick' : 'sword', tool[1]!, size)
  const icon = ICON_MAPS[name]
  if (icon) paintMap(context, icon.map, icon.colors, size)
}

/**
 * Paints a block as a little cube seen from above at a corner (top, left side, right side), from the
 * atlas [atlas] drawn into a canvas; plants and torches flat.
 */
export function paintBlockIcon(context: CanvasRenderingContext2D, atlas: CanvasImageSource, tiles: readonly [number, number, number], flat: boolean, size: number) {
  context.imageSmoothingEnabled = false
  const source = (tile: number) => [(tile % ATLAS_COLUMNS) * TILE_SIZE, Math.floor(tile / ATLAS_COLUMNS) * TILE_SIZE] as const
  if (flat) {
    const [sx, sy] = source(tiles[1])
    context.drawImage(atlas, sx, sy, TILE_SIZE, TILE_SIZE, size * 0.1, size * 0.1, size * 0.8, size * 0.8)
    return
  }
  const s = size / 2
  const draw = (tile: number, a: number, b: number, c: number, d: number, e: number, f: number, dark: number) => {
    const [sx, sy] = source(tile)
    context.save()
    context.setTransform(a, b, c, d, e, f)
    context.drawImage(atlas, sx, sy, TILE_SIZE, TILE_SIZE, 0, 0, TILE_SIZE, TILE_SIZE)
    if (dark) {
      context.fillStyle = `rgba(0,0,0,${dark})`
      context.fillRect(0, 0, TILE_SIZE, TILE_SIZE)
    }
    context.restore()
  }
  const k = s / TILE_SIZE
  // Top: a diamond.
  draw(tiles[0], k * 0.87, k * 0.5, -k * 0.87, k * 0.5, s, s * 0.08, 0)
  // Left and right sides.
  draw(tiles[1], k * 0.87, k * 0.5, 0, k * 0.98, s - s * 0.87, s * 0.58, 0.18)
  draw(tiles[1], k * 0.87, -k * 0.5, 0, k * 0.98, s, s * 1.08, 0.36)
}
