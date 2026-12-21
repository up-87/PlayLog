import { Random } from '../random'
import { GROUND, PARALLAX, SCALE, SKY_BODY, SKY_PARALLAX, screenX, spanOf, spotsOf, VIEW_H, VIEW_W, type Daytime, type Depth, type Game, type Place, type Spot, type Target } from './logic'

/**
 * How Fowl Play looks: the place's three layers of scenery drawn once from the seed, the sky by the
 * time of day (going on towards the next as the round runs), lights in windows and lamps from dusk
 * to dawn, the dark of night with the sight as a torch, and the scenery that answers a shot.
 */
const W = VIEW_W
const H = VIEW_H

// ---- Drawing helpers ----

/** Draws [rows] of pixels [scale] times as large, centred on [x], [y]; upside down if [upside]. */
export function draw(context: CanvasRenderingContext2D, rows: readonly string[], x: number, y: number, colors: Record<string, string>, scale = 1, upside = false) {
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
export const flip = (rows: readonly string[]) => rows.map(row => [...row].reverse().join(''))

function disc(context: CanvasRenderingContext2D, cx: number, cy: number, radius: number, color: string) {
  context.fillStyle = color
  for (let y = -radius; y <= radius; y++) {
    const half = Math.round(Math.sqrt(radius * radius - y * y))
    context.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2, 1)
  }
}

const GLYPHS: Record<string, string[]> = {
  '0': ['###', '#.#', '#.#', '#.#', '###'], '1': ['.#.', '##.', '.#.', '.#.', '###'], '2': ['###', '..#', '###', '#..', '###'], '3': ['###', '..#', '.##', '..#', '###'],
  '4': ['#.#', '#.#', '###', '..#', '..#'], '5': ['###', '#..', '###', '..#', '###'], '6': ['###', '#..', '###', '#.#', '###'], '7': ['###', '..#', '.#.', '.#.', '.#.'],
  '8': ['###', '#.#', '###', '#.#', '###'], '9': ['###', '#.#', '###', '..#', '###'], '+': ['...', '.#.', '###', '.#.', '...'], '-': ['...', '...', '###', '...', '...'],
  s: ['...', '.##', '##.', '.##', '##.'], Q: ['###', '#.#', '#.#', '##.', '.##'], U: ['#.#', '#.#', '#.#', '#.#', '###'], A: ['.#.', '#.#', '###', '#.#', '#.#'],
  C: ['###', '#..', '#..', '#..', '###'], K: ['#.#', '##.', '#..', '##.', '#.#'], '!': ['.#.', '.#.', '.#.', '...', '.#.'],
}
/** Writes [value] in a little pixel font, centred on [x], with a shadow unless [flat]. */
export function text(context: CanvasRenderingContext2D, value: string, x: number, y: number, color: string, flat = false) {
  const left = Math.round(x - (value.length * 4) / 2)
  ;[...value].forEach((char, n) => {
    const glyph = GLYPHS[char]
    if (!glyph) return
    if (!flat) draw(context, glyph, left + n * 4 + 2.5, y + 1, { '#': '#1b1b1b' })
    draw(context, glyph, left + n * 4 + 1.5, y, { '#': color })
  })
}

function rgb(hex: string) {
  return [1, 3, 5].map(n => parseInt(hex.slice(n, n + 2), 16))
}
export function mix(a: string, b: string, share: number) {
  const [from, to] = [rgb(a), rgb(b)]
  return `rgb(${from.map((value, n) => Math.round(value + (to[n]! - value) * share)).join(',')})`
}

// ---- Sprites ----

const DUCK = {
  up: ['....ww..........', '....www.........', '.....www....gg..', '.....wwww..gkgg.', 'k.bbbwwwbbWggyy.', 'kkbbbbbbbbccc...', '.kbbbbbbbccc....', '..bbbbbbbbc.....', '...bbbbbbb......', '................'],
  down: ['................', '................', '............gg..', '...........gkgg.', 'k.bbbbbbbbWggyy.', 'kkbbbwwwbbccc...', '.kbbbwwwwccc....', '..bbbwwwwbc.....', '...bbbwww.......', '......ww........'],
}
const SMALL = { up: ['..w.....', '.www..g.', 'kbbbbWgy', '.bbbbcc.', '........'], down: ['........', '......g.', 'kbbbbWgy', '.bwwbcc.', '..ww....'] }
/** The birds of each place: ducks over the meadow, gulls at the sea, pigeons in town. */
const BIRDS: Record<Place, Record<string, string>> = {
  country: { g: '#2f8a3e', y: '#ffc23d', b: '#8a7a68', c: '#8a4a2a', w: '#c9bba8', k: '#2a2a2a', W: '#fffdf4' },
  seaside: { g: '#f4f4f0', y: '#ffb02e', b: '#e8e8e4', c: '#f4f4f0', w: '#9aa4ae', k: '#3a3a3a', W: '#f4f4f0' },
  city: { g: '#6a6a88', y: '#3a3a3a', b: '#9a9aa8', c: '#5a9a8a', w: '#7a7a8a', k: '#3a3a4a', W: '#b06a9a' },
}
const GOLD = { g: '#ffe066', y: '#ff9a2e', b: '#e0a820', c: '#c88a10', w: '#fff2a8', k: '#8a6000', W: '#fffdf4' }
const CRITTERS: Record<Place, { frames: string[][]; colors: Record<string, string> }> = {
  country: {
    frames: [
      ['..wwwwwwww..', '.wwwwwwwwwwk', 'wwwwwwwwwwkk', 'wwwwwwwwwwk.', '.wwwwwwwww..', '..k.k..k.k..', '..k.k..k.k..'],
      ['..wwwwwwww..', '.wwwwwwwwwwk', 'wwwwwwwwwwkk', 'wwwwwwwwwwk.', '.wwwwwwwww..', '.k..k.k..k..', '.k..k.k..k..'],
    ],
    colors: { w: '#f4f0e4', k: '#2a2a2a' },
  },
  seaside: {
    frames: [
      ['r........r', 'rr......rr', '.r.k..k.r.', '..rrrrrr..', '.rrrrrrrr.', 'r.r....r.r'],
      ['.r......r.', 'rr......rr', '.r.k..k.r.', '..rrrrrr..', '.rrrrrrrr.', '.r.r..r.r.'],
    ],
    colors: { r: '#e8503a', k: '#1b1b1b' },
  },
  city: {
    frames: [
      ['k...........', 'k.........kk', '.k.......kgk', '.kkkkkkkkkkk', '..kkkkkkkk..', '..k.k..k.k..', '..k.k..k.k..'],
      ['.k..........', 'k.........kk', '.k.......kgk', '.kkkkkkkkkkk', '..kkkkkkkk..', '.k..k.k..k..', '.k..k.k..k..'],
    ],
    colors: { k: '#232328', g: '#c8e84a' },
  },
}
const UFO = ['.....cc.....', '....cccc....', '.gggggggggg.', 'gglggllgglgg', '.gggggggggg.']
const RUBBER = ['..yy...', '.yyky..', '.yyyyo.', 'yyyyyy.', '.yyyy..']
const FIN = ['....k', '...kk', '..kkk', '.kkkk', 'kkkkk']

// ---- The sky by the time of day: where it starts and where it goes ----

type Sky = { top: [string, string]; bottom: [string, string]; body: string }
const SKIES: Record<Daytime, Sky> = {
  morning: { top: ['#8a9ad8', '#6ab0ea'], bottom: ['#ffc8a0', '#dff0ff'], body: '#fff0b0' },
  noon: { top: ['#4fa8ec', '#58acea'], bottom: ['#d0eeff', '#e0f2ff'], body: '#fff8c8' },
  evening: { top: ['#5a6ab8', '#2a2a68'], bottom: ['#ffc080', '#ff6a50'], body: '#ffb060' },
  night: { top: ['#060a22', '#04061a'], bottom: ['#1c2858', '#162048'], body: '#f0f0dc' },
}

/** How far the round has gone, 0 to 1: the time of day moves on with it. */
const progress = (game: Game) => Math.min(1, game.elapsed / Math.max(1, game.elapsed + game.time))

/** How bright the lights in windows and lamps are: on all night, coming on late in the evening, going off early in the morning. */
function lightLevel(game: Game) {
  const share = progress(game)
  if (game.daytime === 'night') return 1
  if (game.daytime === 'evening') return Math.max(0, (share - 0.5) / 0.5)
  if (game.daytime === 'morning') return Math.max(0, 1 - share / 0.15)
  return 0
}

type Light = { parallax: number; x: number; y: number; w: number; h: number; color: string; glow?: number }

const hillAt = (x: number, waves: [number, number, number][]) => waves.reduce((sum, [amp, length, phase]) => sum + amp * Math.sin(x / length + phase), 0)

export type Scene = {
  /** Everything up to the targets on the near layer. */
  back: (context: CanvasRenderingContext2D) => void
  /** The light: dusk or the dark of night (the sight a torch at [sight]), the lights in windows and lamps. */
  front: (context: CanvasRenderingContext2D, sight: { x: number; y: number }) => void
}

export function makeScene(game: Game, seed: string): Scene {
  const random = new Random(seed, `fowl-scenery|${game.place}`)
  const lights: Light[] = []
  const spots = Object.fromEntries(spotsOf(game).map(spot => [spot.name, spot])) as Record<string, Spot>

  function layer(depth: Depth, paint: (context: CanvasRenderingContext2D, width: number) => void) {
    const art = document.createElement('canvas')
    art.width = Math.ceil(spanOf(depth))
    art.height = H
    paint(art.getContext('2d')!, art.width)
    return art
  }
  const window_ = (parallax: number, x: number, y: number, w = 2, h = 2) => lights.push({ parallax, x, y, w, h, color: '#ffd86a' })
  const lamp = (parallax: number, x: number, y: number) => lights.push({ parallax, x, y, w: 2, h: 2, color: '#fff2b0', glow: 12 })

  // ---- The country: hills, a farmhouse, a windmill, a meadow with a fence ----
  function country() {
    const far = layer(2, (context, width) => {
      const waves: [number, number, number][] = [[6, 40, random.next() * 6], [3, 13, random.next() * 6]]
      for (let x = 0; x < width; x++) {
        const top = Math.round(76 + hillAt(x, waves))
        context.fillStyle = '#7fa8a0'
        context.fillRect(x, top, 1, H - top)
        if (random.next() < 0.08) {
          context.fillStyle = '#5f8a80'
          context.fillRect(x, top - 3, 2, 3)
        }
      }
    })
    const mid = layer(1, (context, width) => {
      const waves: [number, number, number][] = [[5, 55, random.next() * 6], [2, 17, random.next() * 6]]
      const tops: number[] = []
      for (let x = 0; x < width; x++) {
        const top = Math.round(94 + hillAt(x, waves))
        tops.push(top)
        context.fillStyle = '#6aa64a'
        context.fillRect(x, top, 1, H - top)
        context.fillStyle = '#80b85c'
        context.fillRect(x, top, 1, 1)
      }
      const farm = Math.round(width * (0.2 + random.next() * 0.2))
      const ground = tops[farm]!
      context.fillStyle = '#efe3c8'
      context.fillRect(farm, ground - 9, 16, 10)
      context.fillStyle = '#b8402e'
      for (let n = 0; n < 6; n++) context.fillRect(farm - 2 + n, ground - 10 - n, 20 - n * 2, 1)
      context.fillStyle = '#8a3020'
      context.fillRect(farm + 12, ground - 17, 2, 5)
      context.fillStyle = '#5a3a24'
      context.fillRect(farm + 7, ground - 5, 3, 5)
      context.fillStyle = '#5ad1ff'
      context.fillRect(farm + 2, ground - 7, 3, 2)
      context.fillRect(farm + 12, ground - 7, 3, 2)
      window_(PARALLAX[1]!, farm + 2, ground - 7, 3, 2)
      window_(PARALLAX[1]!, farm + 12, ground - 7, 3, 2)
      // The windmill's tower, up from the hill to the sails' hub.
      const mill = spots.mill!
      const base = tops[mill.x]!
      context.fillStyle = '#d9d0bc'
      for (let y = base; y > mill.y + 3; y--) {
        const half = Math.round(2.5 + ((y - mill.y) / (base - mill.y)) * 2.5)
        context.fillRect(mill.x - half, y, half * 2 + 1, 1)
      }
      context.fillStyle = '#8a5a3a'
      context.fillRect(mill.x - 4, mill.y - 1, 9, 5)
      context.fillStyle = '#5a3a24'
      context.fillRect(mill.x - 1, base - 4, 3, 4)
      window_(PARALLAX[1]!, mill.x, Math.round((base + mill.y) / 2), 1, 2)
    })
    const near = layer(0, (context, width) => {
      meadow(context, width, '#4f8f2f', '#5ea83a', '#3f7a25')
      context.fillStyle = '#9a7650'
      for (let x = 4; x < width; x += 14) context.fillRect(x, 106, 2, 9)
      context.fillRect(0, 108, width, 1)
      context.fillRect(0, 111, width, 1)
      const hay = Math.round(width * (0.12 + random.next() * 0.15))
      context.fillStyle = '#e0b84a'
      for (let n = 0; n < 9; n++) context.fillRect(hay - n * 1.4, 112 + n, 4 + n * 2.8, 1)
      tree(context, Math.round(width * (0.68 + random.next() * 0.15)))
    })
    return { far, mid, near }
  }

  function meadow(context: CanvasRenderingContext2D, width: number, grass: string, edge: string, tuft: string) {
    for (let x = 0; x < width; x++) {
      const top = Math.round(110 + Math.sin(x / 70) * 2 + Math.sin(x / 23))
      context.fillStyle = grass
      context.fillRect(x, top, 1, H - top)
      context.fillStyle = edge
      context.fillRect(x, top, 1, 2)
      if (random.next() < 0.25) {
        context.fillStyle = tuft
        context.fillRect(x, top + 3 + random.int(H - top - 4), 1, 2)
      }
    }
  }

  function tree(context: CanvasRenderingContext2D, at: number) {
    context.fillStyle = '#6a4428'
    context.fillRect(at - 3, 82, 6, 34)
    for (const [dx, dy, radius, color] of [[0, 66, 18, '#2f7a2a'], [-12, 74, 12, '#2f7a2a'], [13, 72, 13, '#2f7a2a'], [-4, 60, 10, '#3c8f34'], [6, 64, 9, '#3c8f34']] as const) disc(context, at + dx, dy, radius, color)
  }

  // ---- The seaside: the open sea with an island and a sail, a lighthouse on a rock, beach huts, sand with sunshades ----
  function seaside() {
    const far = layer(2, (context, width) => {
      context.fillStyle = '#3a7fb8'
      context.fillRect(0, 78, width, H - 78)
      for (let n = 0; n < width / 3; n++) {
        context.fillStyle = random.next() < 0.5 ? '#5a9ad0' : '#2e6aa0'
        context.fillRect(random.int(width), 79 + random.int(H - 80), 2 + random.int(4), 1)
      }
      const island = Math.round(width * (0.15 + random.next() * 0.2))
      context.fillStyle = '#5f8a80'
      for (let x = -18; x <= 18; x++) context.fillRect(island + x, 78 - Math.round(5 * Math.cos((x / 18) * (Math.PI / 2))), 1, Math.round(5 * Math.cos((x / 18) * (Math.PI / 2))))
      const sail = Math.round(width * (0.55 + random.next() * 0.3))
      context.fillStyle = '#6a4a3a'
      context.fillRect(sail - 4, 76, 9, 2)
      context.fillStyle = '#f4f0e4'
      for (let n = 0; n < 6; n++) context.fillRect(sail, 70 + n, Math.ceil(n * 0.7), 1)
      lights.push({ parallax: PARALLAX[2]!, x: sail, y: 75, w: 1, h: 1, color: '#ff6a4a' })
    })
    const mid = layer(1, (context, width) => {
      const tops: number[] = []
      for (let x = 0; x < width; x++) {
        const top = Math.round(100 + Math.sin(x / 31) * 1.5)
        tops.push(top)
        context.fillStyle = '#e8d39a'
        context.fillRect(x, top, 1, H - top)
        context.fillStyle = '#f4f0e4'
        if ((x + Math.round(Math.sin(x / 9) * 3)) % 7 < 4) context.fillRect(x, top - 1, 1, 1)
      }
      // The lighthouse on its rock, red and white up to the lamp.
      const light = spots.lighthouse!
      disc(context, light.x, tops[light.x]! + 2, 10, '#7a7a80')
      disc(context, light.x - 6, tops[light.x]! + 3, 6, '#6a6a70')
      for (let y = tops[light.x]! - 4; y > light.y + 4; y--) {
        const half = Math.round(2 + ((y - light.y) / (tops[light.x]! - light.y)) * 2.5)
        context.fillStyle = Math.floor((y - light.y) / 6) % 2 ? '#d8323c' : '#f4f0e4'
        context.fillRect(light.x - half, y, half * 2 + 1, 1)
      }
      context.fillStyle = '#2a2a2a'
      context.fillRect(light.x - 5, light.y + 4, 11, 1)
      context.fillRect(light.x - 3, light.y - 6, 7, 2)
      context.fillRect(light.x - 1, light.y - 8, 3, 2)
      lamp(PARALLAX[1]!, light.x - 1, light.y - 1)
      // Beach huts in a row.
      const huts = Math.round(width * (0.15 + random.next() * 0.15))
      ;['#3a8ad8', '#ffd23f', '#3ddc6a', '#ff6a8a'].forEach((color, n) => {
        const x = huts + n * 14
        const ground = tops[x]!
        context.fillStyle = color
        context.fillRect(x, ground - 10, 10, 10)
        context.fillStyle = '#f4f0e4'
        for (let stripe = 1; stripe < 10; stripe += 3) context.fillRect(x + stripe, ground - 10, 1, 10)
        context.fillStyle = '#8a4a2a'
        for (let row = 0; row < 4; row++) context.fillRect(x - 1 + row, ground - 11 - row, 12 - row * 2, 1)
        context.fillStyle = '#3a2a1a'
        context.fillRect(x + 3, ground - 6, 4, 6)
        window_(PARALLAX[1]!, x + 4, ground - 6, 2, 2)
      })
    })
    const near = layer(0, (context, width) => {
      for (let x = 0; x < width; x++) {
        const top = Math.round(108 + Math.sin(x / 50) * 2 + Math.sin(x / 17))
        context.fillStyle = '#f0dca8'
        context.fillRect(x, top, 1, H - top)
        if (random.next() < 0.2) {
          context.fillStyle = '#d8c088'
          context.fillRect(x, top + 2 + random.int(H - top - 3), 1, 1)
        }
      }
      // Sunshades with a string of little lights between them.
      const shades = [0.12, 0.52, 0.86].map(share => Math.round(width * share + random.between(-10, 10)))
      shades.forEach((x, n) => {
        context.fillStyle = '#8a6a4a'
        context.fillRect(x, 90, 1, 26)
        for (let y = 0; y < 7; y++) {
          const half = 2 + y * 2
          for (let i = -half; i < half; i++) {
            context.fillStyle = Math.floor((i + 20) / 4) % 2 ? ['#ff4a5a', '#ffd23f', '#ff8a2e'][n]! : '#f4f0e4'
            context.fillRect(x + i, 84 + y, 1, 1)
          }
        }
        context.fillStyle = ['#ff6a8a', '#3ddc6a', '#5ad1ff'][n]!
        context.fillRect(x + 4, 117, 14, 4)
        const next = shades[n + 1]
        if (next !== undefined) {
          for (let k = 1; k < 12; k++) {
            const lx = Math.round(x + ((next - x) * k) / 12)
            const ly = Math.round(90 + Math.sin((k / 12) * Math.PI) * 8)
            context.fillStyle = '#5a5a5a'
            context.fillRect(lx, ly, 1, 1)
            lights.push({ parallax: 1, x: lx, y: ly + 1, w: 1, h: 1, color: ['#ff6a6a', '#ffd86a', '#6aff8a', '#6ac8ff'][k % 4]!, glow: 3 })
          }
        }
      })
    })
    return { far, mid, near }
  }

  // ---- The city: a skyline, roofs with a clock tower and a billboard, a street with lamps ----
  function city() {
    const far = layer(2, (context, width) => {
      for (let x = 0; x < width;) {
        const wide = random.between(10, 22)
        const top = random.between(46, 74)
        context.fillStyle = random.next() < 0.5 ? '#8a98b4' : '#7a88a6'
        context.fillRect(x, top, wide, H - top)
        if (random.next() < 0.2) context.fillRect(x + Math.floor(wide / 2), top - 6, 1, 6)
        for (let wy = top + 3; wy < 90; wy += 4) {
          for (let wx = x + 2; wx < x + wide - 2; wx += 3) {
            context.fillStyle = '#9aa8c4'
            context.fillRect(wx, wy, 1, 2)
            if (random.next() < 0.35) window_(PARALLAX[2]!, wx, wy, 1, 2)
          }
        }
        x += wide + random.int(3)
      }
    })
    const mid = layer(1, (context, width) => {
      const clock = spots.clock!
      const board = spots.billboard!
      for (let x = 0; x < width;) {
        const wide = random.between(18, 32)
        const top = random.between(84, 96)
        const color = random.pick(['#a8604a', '#8a5a4a', '#c8a888', '#9a8a7a'])
        context.fillStyle = color
        context.fillRect(x, top, wide, H - top)
        context.fillStyle = '#5a4a44'
        context.fillRect(x, top, wide, 2)
        for (let wy = top + 5; wy < 110; wy += 6) {
          for (let wx = x + 3; wx < x + wide - 3; wx += 5) {
            context.fillStyle = '#4a5a6a'
            context.fillRect(wx, wy, 2, 3)
            if (random.next() < 0.5) window_(PARALLAX[1]!, wx, wy, 2, 3)
          }
        }
        if (random.next() < 0.4) {
          // A water tank on the roof.
          context.fillStyle = '#6a4a3a'
          context.fillRect(x + 4, top - 8, 7, 6)
          context.fillRect(x + 4, top - 2, 1, 2)
          context.fillRect(x + 10, top - 2, 1, 2)
          context.fillRect(x + 3, top - 9, 9, 1)
        }
        x += wide
      }
      // The clock tower, its face drawn as it turns.
      context.fillStyle = '#b8a888'
      context.fillRect(clock.x - 6, clock.y - 8, 13, H)
      context.fillStyle = '#8a7a5a'
      for (let n = 0; n < 9; n++) context.fillRect(clock.x - 6 + Math.ceil(n * 0.7), clock.y - 9 - n, 13 - Math.ceil(n * 0.7) * 2, 1)
      for (let wy = clock.y + 10; wy < 100; wy += 8) window_(PARALLAX[1]!, clock.x - 1, wy, 2, 4)
      // The billboard's frame and legs; what it shows is drawn as it is shot.
      context.fillStyle = '#4a4a4a'
      context.fillRect(board.x - 12, board.y + 8, 2, 20)
      context.fillRect(board.x + 10, board.y + 8, 2, 20)
      context.fillRect(board.x - board.w / 2 - 1, board.y - board.h / 2 - 1, board.w + 2, board.h + 2)
      lamp(PARALLAX[1]!, board.x - 8, board.y - board.h / 2 - 2)
      lamp(PARALLAX[1]!, board.x + 8, board.y - board.h / 2 - 2)
    })
    const near = layer(0, (context, width) => {
      context.fillStyle = '#9a9a9a'
      context.fillRect(0, 110, width, 10)
      context.fillStyle = '#7a7a7a'
      for (let x = 0; x < width; x += 12) context.fillRect(x, 110, 1, 10)
      context.fillStyle = '#5a5a5a'
      context.fillRect(0, 119, width, 2)
      context.fillStyle = '#3a3a40'
      context.fillRect(0, 121, width, H - 121)
      context.fillStyle = '#e8e0a0'
      for (let x = 4; x < width; x += 20) context.fillRect(x, 128, 9, 1)
      for (let x = 30; x < width; x += 70) {
        context.fillStyle = '#2a2a30'
        context.fillRect(x, 74, 2, 40)
        context.fillRect(x - 3, 72, 8, 3)
        lamp(1, x, 75)
      }
      const bench = Math.round(width * (0.2 + random.next() * 0.2))
      context.fillStyle = '#7a4a2a'
      context.fillRect(bench, 106, 18, 2)
      context.fillRect(bench, 101, 18, 2)
      context.fillStyle = '#2a2a30'
      context.fillRect(bench + 1, 108, 1, 4)
      context.fillRect(bench + 16, 108, 1, 4)
      const bin = Math.round(width * (0.6 + random.next() * 0.2))
      context.fillStyle = '#3a6a4a'
      context.fillRect(bin, 104, 7, 9)
      context.fillStyle = '#2a4a3a'
      context.fillRect(bin - 1, 103, 9, 2)
    })
    return { far, mid, near }
  }

  const layers = game.place === 'seaside' ? seaside() : game.place === 'city' ? city() : country()
  const stars = Array.from({ length: 45 }, () => ({ x: random.int(W + 40), y: random.int(70), twinkle: random.next() * 6 }))
  const clouds = Array.from({ length: 4 }, (_, n) => ({ x: n * 110 + random.int(60), y: 10 + random.int(26), size: 6 + random.int(7) }))

  const at = (parallax: number) => Math.round(game.view * parallax)
  const since = (name: string) => (game.spotHit[name] === undefined ? Infinity : game.elapsed - game.spotHit[name]!)

  /** The stars, and the sun or the moon. */
  function skyLights(context: CanvasRenderingContext2D) {
    const look = SKIES[game.daytime]
    const share = progress(game)
    if (game.daytime === 'night' || (game.daytime === 'evening' && share > 0.6) || (game.daytime === 'morning' && share < 0.12)) {
      const shown = game.daytime === 'night' ? 1 : game.daytime === 'evening' ? (share - 0.6) / 0.4 : 1 - share / 0.12
      for (const star of stars) {
        const twinkle = 0.5 + 0.5 * Math.sin(game.elapsed * 2 + star.twinkle)
        context.fillStyle = `rgba(255, 255, 230, ${shown * (0.35 + twinkle * 0.65)})`
        context.fillRect(Math.round(star.x - game.view * 0.05) % (W + 40) - 20, star.y, 1, 1)
      }
    }
    // The sun or the moon, which answer a shot: shades for the sun, a wink from the moon.
    const body = SKY_BODY[game.daytime]
    const x = body.x - at(SKY_PARALLAX)
    const y = body.y + (game.daytime === 'morning' ? -share * 12 : game.daytime === 'evening' ? share * 12 : 0)
    if (game.daytime === 'night') {
      disc(context, x, y, 7, look.body)
      disc(context, x + 3, y - 2, 2, '#d8d8c4')
      disc(context, x - 3, y + 3, 1, '#d8d8c4')
      if (game.found.includes('moon')) {
        context.fillStyle = '#3a3a4a'
        const winking = since('moon') < 1.2
        context.fillRect(x - 3, y - 1, 2, winking ? 1 : 2)
        context.fillRect(x + 2, y - 1, 2, 2)
        context.fillRect(x - 2, y + 3, 5, 1)
        context.fillRect(x - 3, y + 2, 1, 1)
        context.fillRect(x + 3, y + 2, 1, 1)
      }
    } else {
      disc(context, x, y, 7, look.body)
      if (game.found.includes('sun')) {
        context.fillStyle = '#1b1b1b'
        context.fillRect(x - 6, y - 2, 13, 1)
        context.fillRect(x - 5, y - 2, 5, 3)
        context.fillRect(x + 1, y - 2, 5, 3)
        context.fillStyle = '#c86a2a'
        context.fillRect(x - 2, y + 3, 5, 1)
      }
      if (since('sun') < 0.6) disc(context, x, y, 9 + Math.round(since('sun') * 8), 'rgba(255, 250, 200, 0.35)')
    }
  }

  function sky(context: CanvasRenderingContext2D) {
    const look = SKIES[game.daytime]
    const share = progress(game)
    const gradient = context.createLinearGradient(0, 0, 0, 92)
    gradient.addColorStop(0, mix(look.top[0], look.top[1], share))
    gradient.addColorStop(1, mix(look.bottom[0], look.bottom[1], share))
    context.fillStyle = gradient
    context.fillRect(0, 0, W, H)
    // At night the stars and the moon shine through the dark, so they are drawn over it, in [front].
    if (game.daytime !== 'night') skyLights(context)
    if (game.daytime !== 'night') {
      const share2 = progress(game)
      context.fillStyle = game.daytime === 'evening' ? mix('#ffe8d8', '#ff9a7a', share2) : game.daytime === 'morning' ? mix('#ffd8c8', '#ffffff', share2) : '#ffffff'
      for (const cloud of clouds) {
        const cx = ((cloud.x + game.elapsed * 3 - game.view * 0.2) % 440 + 440) % 440 - 40
        context.fillRect(Math.round(cx), cloud.y, cloud.size * 3, 3)
        context.fillRect(Math.round(cx + cloud.size * 0.6), cloud.y - 3, cloud.size * 1.6, 3)
      }
    }
  }

  /** The scenery on the mid layer that moves or answers a shot. */
  function midSpots(context: CanvasRenderingContext2D) {
    const offset = at(PARALLAX[1]!)
    if (game.place === 'country') {
      const mill = spots.mill!
      const hub = { x: mill.x - offset, y: mill.y }
      const speed = since('mill') < 4 ? 14 : 1.2
      context.fillStyle = '#efe6d2'
      for (let n = 0; n < 4; n++) {
        const angle = spin.mill + (n * Math.PI) / 2
        for (let r = 2; r < 15; r++) context.fillRect(Math.round(hub.x + Math.cos(angle) * r), Math.round(hub.y + Math.sin(angle) * r), r > 5 ? 2 : 1, r > 5 ? 2 : 1)
      }
      spin.mill += speed / 60
      context.fillStyle = '#5a3a24'
      context.fillRect(hub.x - 1, hub.y - 1, 2, 2)
    } else if (game.place === 'seaside') {
      const light = spots.lighthouse!
      const x = light.x - offset
      const party = since('lighthouse') < 4
      context.fillStyle = party ? `hsl(${(game.elapsed * 600) % 360}, 90%, 60%)` : lightLevel(game) > 0.2 ? '#fff2a0' : '#c8d8e0'
      context.fillRect(x - 3, light.y - 4, 7, 8)
      context.fillStyle = '#2a2a2a'
      context.fillRect(x, light.y - 4, 1, 8)
    } else {
      const clock = spots.clock!
      const x = clock.x - offset
      disc(context, x, clock.y, 5, '#f4f0e4')
      context.fillStyle = '#1b1b1b'
      // The hands show the time of day, and whirl when shot.
      const hours = { morning: 8, noon: 12, evening: 19, night: 23 }[game.daytime] + progress(game) * 1.5 + (since('clock') < 3 ? since('clock') * 40 : game.found.includes('clock') ? 40 * 3 : 0)
      for (const [length, angle] of [[3, (hours / 12) * Math.PI * 2], [4.5, hours * Math.PI * 2]] as const) {
        for (let r = 0; r <= length; r += 0.5) context.fillRect(Math.round(x + Math.sin(angle) * r), Math.round(clock.y - Math.cos(angle) * r), 1, 1)
      }
      const board = spots.billboard!
      const bx = board.x - offset - board.w / 2
      const by = board.y - board.h / 2
      if (game.found.includes('billboard')) {
        // Shot once, it gives away the keyboard\'s secret.
        context.fillStyle = '#ffd23f'
        context.fillRect(bx, by, board.w, board.h)
        text(context, 'QUACK!', bx + board.w / 2, by + board.h / 2, '#1b1b1b', true)
      } else {
        context.fillStyle = '#3a8ad8'
        context.fillRect(bx, by, board.w, board.h)
        context.fillStyle = '#f4f0e4'
        context.fillRect(bx + 3, by + 3, 14, 3)
        context.fillRect(bx + 3, by + 8, 10, 2)
        context.fillStyle = '#ff4a5a'
        disc(context, bx + board.w - 8, by + board.h / 2, 5, '#ff4a5a')
        context.fillStyle = '#f4f0e4'
        context.fillRect(bx + board.w - 9, by + board.h / 2 - 3, 2, 6)
      }
      if (since('billboard') < 0.3) {
        context.fillStyle = 'rgba(255,255,255,0.6)'
        context.fillRect(bx, by, board.w, board.h)
      }
    }
  }
  const spin = { mill: 0 }

  /** The scenery on the near layer that answers a shot. */
  function nearSpots(context: CanvasRenderingContext2D) {
    const offset = at(1)
    if (game.place === 'country') {
      const crow = spots.scarecrow!
      const x = crow.x - offset
      context.fillStyle = '#7a5a3a'
      context.fillRect(x, crow.y - 4, 1, 20)
      context.fillRect(x - 7, crow.y + 1, 15, 1)
      context.fillStyle = '#4a7ac8'
      context.fillRect(x - 4, crow.y, 9, 7)
      context.fillStyle = '#e0b84a'
      context.fillRect(x - 6, crow.y + 1, 2, 1)
      context.fillRect(x + 5, crow.y + 1, 2, 1)
      disc(context, x, crow.y - 3, 3, '#e8d8a8')
      context.fillStyle = '#1b1b1b'
      context.fillRect(x - 2, crow.y - 4, 1, 1)
      context.fillRect(x + 1, crow.y - 4, 1, 1)
      // The hat jumps off when shot and comes down again.
      const t = since('scarecrow')
      const lift = t < 1.2 ? Math.round(t * 30 - t * t * 25) : 0
      context.fillStyle = '#6a4a2a'
      context.fillRect(x - 5, crow.y - 7 - lift, 11, 1)
      context.fillRect(x - 3, crow.y - 10 - lift, 7, 3)
    } else if (game.place === 'seaside') {
      const castle = spots.castle!
      const x = castle.x - offset
      const y = castle.y
      context.fillStyle = '#d8b878'
      context.fillRect(x - 8, y - 2, 17, 8)
      context.fillRect(x - 8, y - 6, 4, 4)
      context.fillRect(x + 5, y - 6, 4, 4)
      context.fillRect(x - 2, y - 8, 5, 6)
      context.fillStyle = '#b89858'
      context.fillRect(x - 1, y + 2, 3, 4)
      if (game.found.includes('castle')) {
        context.fillStyle = '#5a5a5a'
        context.fillRect(x, y - 16, 1, 8)
        context.fillStyle = '#ff4a5a'
        const wave = Math.round(Math.sin(game.elapsed * 6))
        context.fillRect(x + 1, y - 16, 5, 2 + wave)
      }
      if (since('castle') < 0.5) {
        context.fillStyle = '#e8d39a'
        for (let n = 0; n < 8; n++) context.fillRect(Math.round(x + Math.cos(n) * since('castle') * 30), Math.round(y - since('castle') * 20 + n), 1, 1)
      }
    }
  }

  function paintTarget(context: CanvasRenderingContext2D, target: Target) {
    const x = screenX(game, target)
    if (x < -40 || x > W + 40) return
    if (target.kind === 'critter') {
      const art = CRITTERS[game.place]
      const frame = art.frames[Math.floor(target.age * (target.fleeing ? 12 : 3)) % 2]!
      draw(context, target.vx > 0 ? frame : flip(frame), x, target.y - 4, art.colors)
      return
    }
    if (target.kind === 'ufo') {
      const lit = Math.floor(game.elapsed * 6) % 2
      draw(context, UFO, x, target.y, { c: '#9ae8ff', g: '#8a8a9a', l: lit ? '#ff4a4a' : '#ffe066' }, 1, target.falling !== undefined)
      return
    }
    if (target.kind === 'fin') {
      if (target.falling !== undefined) draw(context, RUBBER, x, target.y - 3, { y: '#ffd23f', k: '#1b1b1b', o: '#ff8a2e' })
      else {
        draw(context, target.vx > 0 ? FIN : flip(FIN), x, target.y - 3, { k: '#5a6a7a' })
        context.fillStyle = '#e8f4ff'
        context.fillRect(Math.round(x - 4), Math.round(target.y + 1), 9, 1)
      }
      return
    }
    if (target.kind === 'balloon') {
      const size = target.depth === 0 ? 2 : 1
      if (target.falling !== undefined) {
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
    const colors = target.kind === 'gold' ? GOLD : BIRDS[game.place]
    const falling = target.falling !== undefined
    const flap = falling ? 'down' : Math.floor(target.age * (target.kind === 'gold' ? 14 : 8)) % 2 ? 'up' : 'down'
    const scale = SCALE[target.depth]!
    const small = scale < 1
    const rows = small ? SMALL[flap] : DUCK[flap]
    if (target.down !== undefined && target.down > 1.1 && Math.floor(target.down * 12) % 2) return
    draw(context, target.vx > 0 ? rows : flip(rows), x, target.y, colors, Math.max(1, scale), falling)
    if (game.party && !falling) {
      // A party hat on its head.
      const size = Math.max(1, scale)
      const width = (small ? 8 : 16) * size
      const headX = x + (target.vx > 0 ? 1 : -1) * (width / 2 - (small ? 2 : 4) * size)
      const top = target.y - ((small ? 5 : 10) * size) / 2 + (small ? 0 : 2 * size)
      const hue = (target.id * 67) % 360
      for (let n = 0; n < (small ? 2 : 4); n++) {
        context.fillStyle = `hsl(${hue}, 85%, ${55 + (n % 2) * 15}%)`
        context.fillRect(Math.round(headX - (small ? 2 : 4) + n), Math.round(top - n * size), Math.max(1, ((small ? 2 : 4) - n) * 2 - 1), size)
      }
    }
    if (target.kind === 'gold' && !falling && Math.floor(target.age * 10) % 3 === 0) {
      context.fillStyle = '#fffdf4'
      context.fillRect(Math.round(x - target.vx / 6), Math.round(target.y), 1, 1)
    }
  }

  function back(context: CanvasRenderingContext2D) {
    sky(context)
    context.drawImage(layers.far, -at(PARALLAX[2]!), 0)
    if (game.daytime === 'morning') {
      // Morning mist over the far land, lifting.
      context.fillStyle = `rgba(255, 245, 235, ${0.4 * (1 - progress(game))})`
      context.fillRect(0, 66, W, 30)
    }
    for (const target of game.targets) if (target.depth === 2) paintTarget(context, target)
    context.drawImage(layers.mid, -at(PARALLAX[1]!), 0)
    midSpots(context)
    for (const target of game.targets) if (target.depth === 1) paintTarget(context, target)
    context.drawImage(layers.near, -at(1), 0)
    nearSpots(context)
    for (const target of game.targets) if (target.depth === 0 && target.kind === 'critter') paintTarget(context, target)
    for (const target of game.targets) if (target.depth === 0 && target.kind !== 'critter') paintTarget(context, target)
    // Where a duck falls in the sea, a splash.
    if (game.place === 'seaside') {
      for (const target of game.targets) {
        if (target.down === undefined || target.down > 0.4 || target.depth === 0) continue
        context.fillStyle = 'rgba(255,255,255,0.8)'
        const x = screenX(game, target)
        const reach = 2 + target.down * 12
        context.fillRect(Math.round(x - reach), GROUND[target.depth]! - 1, 2, 1)
        context.fillRect(Math.round(x + reach), GROUND[target.depth]! - 1, 2, 1)
      }
    }
  }

  function front(context: CanvasRenderingContext2D, sight: { x: number; y: number }) {
    const share = progress(game)
    if (game.daytime === 'evening') {
      context.fillStyle = `rgba(120, 50, 90, ${0.08 + share * 0.3})`
      context.fillRect(0, 0, W, H)
    } else if (game.daytime === 'morning') {
      context.fillStyle = `rgba(255, 190, 160, ${0.15 * (1 - share)})`
      context.fillRect(0, 0, W, H)
    } else if (game.daytime === 'night') {
      // The dark, and the sight a torch in it.
      const dark = context.createRadialGradient(sight.x, sight.y, 8, sight.x, sight.y, 48)
      dark.addColorStop(0, 'rgba(4, 8, 30, 0.1)')
      dark.addColorStop(1, 'rgba(4, 8, 30, 0.72)')
      context.fillStyle = dark
      context.fillRect(0, 0, W, H)
    }
    if (game.daytime === 'night') skyLights(context)
    const level = lightLevel(game)
    if (level <= 0) return
    context.save()
    for (const light of lights) {
      const x = light.x - game.view * light.parallax
      if (x < -20 || x > W + 20) continue
      if (light.glow) {
        context.globalCompositeOperation = 'lighter'
        const glow = context.createRadialGradient(x, light.y, 0, x, light.y, light.glow)
        glow.addColorStop(0, `rgba(255, 220, 140, ${0.35 * level})`)
        glow.addColorStop(1, 'rgba(255, 220, 140, 0)')
        context.fillStyle = glow
        context.fillRect(x - light.glow, light.y - light.glow, light.glow * 2, light.glow * 2)
        context.globalCompositeOperation = 'source-over'
      }
      context.globalAlpha = level
      context.fillStyle = light.color
      context.fillRect(Math.round(x), light.y, light.w, light.h)
      context.globalAlpha = 1
    }
    if (game.place === 'seaside') {
      // The lighthouse's beam sweeping round.
      const light = spots.lighthouse!
      const x = light.x - game.view * light.parallax
      const angle = game.elapsed * (since('lighthouse') < 4 ? 6 : 1.2)
      const reach = Math.cos(angle) * 140
      context.globalCompositeOperation = 'lighter'
      context.fillStyle = `rgba(255, 240, 160, ${0.22 * level * Math.abs(Math.sin(angle) * 0.5 + 0.5)})`
      context.beginPath()
      context.moveTo(x, light.y)
      context.lineTo(x + reach, light.y - 14)
      context.lineTo(x + reach, light.y + 14)
      context.closePath()
      context.fill()
    }
    context.restore()
  }

  return { back, front }
}
