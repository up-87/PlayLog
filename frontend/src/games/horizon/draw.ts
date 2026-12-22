import { bake, hash, write, textWidth, type Art } from '../retro/gfx'
import { curveAt, ROAD_HALF, sideOf, type Run } from './logic'

export const SCREEN_W = 320
export const SCREEN_H = 180
/** The horizon's line, the camera's height and focal length: a row y below the horizon is z = CAM × FOCAL / (y − HORIZON) ahead. */
export const HORIZON = 70
const CAM = 1
const FOCAL = 120
const FAR = 120
/** How far along each look lasts: day, sunset, night, and again. */
export const THEME_LENGTH = 900
const BLEND = 120

type RGB = [number, number, number]
type Theme = {
  sky: RGB[]
  fog: RGB
  ground: [RGB, RGB]
  road: [RGB, RGB]
  rumble: [RGB, RGB]
  line: RGB
  grid?: RGB
  far: RGB
  near: RGB
  body: 'sun' | 'dusk' | 'moon'
}
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
const THEMES: Theme[] = [
  {
    sky: ['#3a8ae8', '#5aa2ee', '#7ab8f2', '#9ccdf6', '#c0e2fa'].map(hex), fog: hex('#c8e6fa'),
    ground: [hex('#4ab83a'), hex('#3ea432')], road: [hex('#6c6c78'), hex('#64646f')], rumble: [hex('#e83a3a'), hex('#f4f4f4')], line: hex('#f4f4f4'),
    far: hex('#7a9ac8'), near: hex('#4a7a5a'), body: 'sun',
  },
  {
    sky: ['#2a1848', '#5a2468', '#a8346a', '#e8645a', '#ffb070'].map(hex), fog: hex('#ffa068'),
    ground: [hex('#d8a05a'), hex('#c8904c')], road: [hex('#4c3c5c'), hex('#463656')], rumble: [hex('#ff4a8a'), hex('#ffe4f0')], line: hex('#ffe4f0'),
    far: hex('#6a2a6a'), near: hex('#3a1a44'), body: 'dusk',
  },
  {
    sky: ['#04041a', '#080828', '#101038', '#1a1a48', '#262658'].map(hex), fog: hex('#262658'),
    ground: [hex('#0c2230'), hex('#0a1c28')], road: [hex('#1e1e2e'), hex('#1a1a28')], rumble: [hex('#ff3aff'), hex('#3affff')], line: hex('#ffff6a'), grid: hex('#2ad8ff'),
    far: hex('#14143a'), near: hex('#0a0a22'), body: 'moon',
  },
]

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const css = (c: RGB) => `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`
const pack = (c: RGB) => (255 << 24) | ((c[2] | 0) << 16) | ((c[1] | 0) << 8) | (c[0] | 0)

/** The look at [v] along the road: one theme, or two blending into each other near the change. */
function themeAt(v: number): { a: Theme; b: Theme; t: number } {
  const index = Math.floor(v / THEME_LENGTH)
  const into = v - index * THEME_LENGTH
  const a = THEMES[index % THEMES.length]!
  const b = THEMES[(index + 1) % THEMES.length]!
  const t = into > THEME_LENGTH - BLEND ? (into - (THEME_LENGTH - BLEND)) / BLEND : 0
  return { a, b, t }
}
const blendTheme = (v: number, pick: (theme: Theme) => RGB) => {
  const { a, b, t } = themeAt(v)
  return t ? mix(pick(a), pick(b), t) : pick(a)
}

// ---- Sprites ----

const ART: Record<string, { rows: string[]; colors: Record<string, string>; w: number; h: number; lift?: number }> = {
  cone: { rows: ['...oo...', '...oo...', '..oooo..', '..wwww..', '..oooo..', '.oooooo.', '.wwwwww.', 'oooooooo', 'kkkkkkkk'], colors: { o: '#ff7a1a', w: '#ffffff', k: '#2a2a2a' }, w: 0.3, h: 0.36 },
  barrel: { rows: ['.rrrrrr.', 'rrrrrrrr', 'yyyyyyyy', 'rrrrrrrr', 'rrrrrrrr', 'yyyyyyyy', 'rrrrrrrr', '.rrrrrr.'], colors: { r: '#d82a2a', y: '#ffd23f' }, w: 0.4, h: 0.5 },
  rock: { rows: ['...gggg....', '..gggwgg...', '.gggggggg..', 'ggdgggggdg.', 'gggggdggggg', 'dggggggggdd', '.ddddddddd.'], colors: { g: '#8a8a96', w: '#c8c8d0', d: '#5a5a66' }, w: 0.56, h: 0.42 },
  truck: { rows: ['bbbbbbbbbbbb', 'bwwwwwwwwwwb', 'bwbbbbbbbbwb', 'bwbyybbyybwb', 'bwbbbbbbbbwb', 'bbbbbbbbbbbb', 'rbbbbbbbbbbr', 'bbbbbbbbbbbb', 'kk........kk'], colors: { b: '#3a5aa8', w: '#c8d8f8', y: '#ffd23f', r: '#ff3a3a', k: '#1a1a1a' }, w: 0.62, h: 0.62 },
  orb: { rows: ['..yyyy..', '.ywwyyy.', 'ywwyyyyy', 'yyyyyyyy', 'yyyyyyoy', 'yyyyyooy', '.yyyooy.', '..yyyy..'], colors: { y: '#5af0ff', w: '#ffffff', o: '#2a9ad8' }, w: 0.3, h: 0.3, lift: 0.25 },
  boost: { rows: ['....yy....', '...yyyy...', '..yy..yy..', '.yy....yy.', 'yy..yy..yy', '...yyyy...', '..yy..yy..', '.yy....yy.'], colors: { y: '#ffe03a' }, w: 0.5, h: 0.22 },
  tree: { rows: ['....gg....', '...gggg...', '..gggggg..', '..ggdggg..', '.gggggggg.', '.gdgggggg.', 'gggggggdgg', 'gggdgggggg', '.gggggggg.', '....tt....', '....tt....', '....tt....'], colors: { g: '#2a8a2a', d: '#1a6a1a', t: '#7a4a24' }, w: 0.9, h: 1.3 },
  palm: { rows: ['gg..gg..gg', '.gggggggg.', 'g..gggg..g', '...gttg...', '....tt....', '....tt....', '.....tt...', '.....tt...', '....tt....', '....tt....'], colors: { g: '#3a8a3a', t: '#a8743a' }, w: 0.9, h: 1.5 },
  cactus: { rows: ['...gg...', '...gg..g', 'g..gg..g', 'g..gggg.', 'gggggg..', '...gg...', '...gg...', '...gg...'], colors: { g: '#3a9a4a' }, w: 0.5, h: 0.8 },
  lamp: { rows: ['ccccc', '..c..', '..p..', '..p..', '..p..', '..p..', '..p..', '..p..', '..p..', '..p..', '.ppp.'], colors: { c: '#3affff', p: '#5a5a7a' }, w: 0.3, h: 1.4 },
  sign: { rows: ['wwwwwwww', 'wrrrrrrw', 'wrwwwwrw', 'wrrrrrrw', 'wwwwwwww', '...pp...', '...pp...', '...pp...'], colors: { w: '#ffffff', r: '#3a6ae8', p: '#7a7a8a' }, w: 0.6, h: 0.8 },
}
const arts = new Map<string, Art>()
const artOf = (kind: string) => {
  let art = arts.get(kind)
  if (!art) arts.set(kind, (art = bake(ART[kind]!.rows, ART[kind]!.colors)))
  return art
}

/** Roadside things every few units, the same for a place every time: by the look of where they stand. */
function scenery(v: number): { u: number; kind: string }[] {
  const n = Math.floor(v / 7)
  const out: { u: number; kind: string }[] = []
  for (const side of [-1, 1]) {
    const h = hash(n * 2 + (side > 0 ? 1 : 0))
    if (h < 0.35) continue
    const theme = Math.floor((n * 7) / THEME_LENGTH) % 3
    const kinds = theme === 0 ? ['tree', 'tree', 'sign'] : theme === 1 ? ['palm', 'cactus', 'palm'] : ['lamp', 'lamp', 'sign']
    out.push({ u: side * (1.55 + hash(n * 5 + side) * 1.2), kind: kinds[Math.floor(h * 10) % 3]! })
  }
  return out
}

const CAR = {
  rows: [
    '.......kkkkkkkkkkkkkkkkkk.......',
    '......kyyyyyyyyyyyyyyyyyyk......',
    '.....kyywwwwwwwwwwwwwwwwyyk.....',
    '....kyywbbbbbbbbbbbbbbbbwyyk....',
    '...kyyywbbbbbbbbbbbbbbbbwyyyk...',
    '..kyyyyyyyyyyyyyyyyyyyyyyyyyyk..',
    '.kyyyyyyyyyyyyyyyyyyyyyyyyyyyyk.',
    'kyrryyyyyyyykkkkkkkkyyyyyyyrryyk',
    'kyrryyyyyyyykggggggkyyyyyyyrryyk',
    'kyyyyyyyyyyykkkkkkkkyyyyyyyyyyyk',
    'kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk',
    'ktttk..........ss..........ktttk',
    'ktttk......................ktttk',
    '.kkk.......................kkk..',
  ],
  colors: { k: '#1a1a1a', y: '#ffd23f', w: '#ffffff', b: '#3a5a8a', r: '#ff3a3a', g: '#8a8a9a', t: '#2a2a2a', s: '#5a5a5a' },
}

export type Extras = { time: number; steer: number; bits: { x: number; y: number; vx: number; vy: number; life: number; color: string }[] }

let image: ImageData | undefined

export function paint(context: CanvasRenderingContext2D, run: Run, extras: Extras) {
  const shake = run.crash > 0 ? Math.round(Math.sin(extras.time * 70) * 3 * run.crash) : 0
  sky(context, run, extras.time)
  ground(context, run)
  sprites(context, run)
  car(context, run, extras, shake)
  for (const bit of extras.bits) {
    context.fillStyle = bit.color
    context.fillRect(Math.round(bit.x), Math.round(bit.y), 2, 2)
  }
  if (run.boost > 0) speedLines(context, extras.time)
  hud(context, run)
}

function sky(context: CanvasRenderingContext2D, run: Run, time: number) {
  const v = run.s + FAR * 0.5
  const bands = THEMES[0]!.sky.map((_, i) => blendTheme(v, theme => theme.sky[i]!))
  const h = Math.ceil(HORIZON / bands.length)
  bands.forEach((color, i) => {
    context.fillStyle = css(color)
    context.fillRect(0, i * h, SCREEN_W, h)
  })
  const { a, b, t } = themeAt(v)
  const body = t > 0.5 ? b.body : a.body
  const turn = run.heading * 160
  // The sun, the evening sun with its bands, or the moon and stars, far off: they move with the bends only a little.
  const bx = ((SCREEN_W / 2 + 60 - turn * 0.3) % (SCREEN_W + 60) + SCREEN_W + 60) % (SCREEN_W + 60) - 30
  if (body === 'moon') {
    for (let i = 0; i < 40; i++) {
      context.fillStyle = hash(i + Math.floor(time * 2) * 0.01) > 0.9 ? '#ffffaa' : '#ffffff'
      context.fillRect(Math.floor((hash(i) * SCREEN_W - turn * 0.2 + SCREEN_W * 4) % SCREEN_W), Math.floor(hash(i + 50) * (HORIZON - 14)), 1, 1)
    }
    // A crescent: the moon's disc, with the sky's own disc laid over part of it.
    for (const [dx, color] of [[0, '#f0f0d8'], [5, css(bands[0]!)]] as const) {
      for (let dy = -8; dy <= 8; dy++) {
        const w = Math.round(Math.sqrt(64 - dy * dy))
        context.fillStyle = color
        context.fillRect(bx + dx - w, 20 + dy - (dx ? 2 : 0), w * 2, 1)
      }
    }
  } else {
    const r = body === 'sun' ? 10 : 20
    const cy = body === 'sun' ? 20 : HORIZON - 14
    for (let dy = -r; dy <= r; dy++) {
      if (body === 'dusk' && dy > 0 && dy % 4 < 2) continue
      const w = Math.round(Math.sqrt(r * r - dy * dy))
      context.fillStyle = body === 'sun' ? '#fff4a0' : dy < 0 ? '#ffe070' : '#ff7a5a'
      context.fillRect(bx - w, cy + dy, w * 2, 1)
    }
  }
  // Two rows of hills: the far one turns slower with the bends than the near one.
  const far = css(blendTheme(v, theme => theme.far))
  const near = css(blendTheme(v, theme => theme.near))
  for (let x = 0; x < SCREEN_W; x++) {
    const wx1 = x + turn * 0.5
    const top1 = HORIZON - 18 - Math.round(Math.sin(wx1 / 41) * 7 + Math.sin(wx1 / 17) * 4 + Math.sin(wx1 / 7) * 1.5)
    context.fillStyle = far
    context.fillRect(x, top1, 1, HORIZON - top1)
    const wx2 = x + turn
    const top2 = HORIZON - 8 - Math.round(Math.sin(wx2 / 29 + 2) * 5 + Math.sin(wx2 / 11) * 2)
    context.fillStyle = near
    context.fillRect(x, top2, 1, HORIZON - top2)
    if (body === 'moon' && hash(Math.floor(wx2 / 3)) > 0.86) {
      context.fillStyle = hash(Math.floor(wx2 / 3) + 1) > 0.5 ? '#ffe07a' : '#7affff'
      context.fillRect(x, top2 + 2 + Math.floor(hash(Math.floor(wx2)) * 4), 1, 1)
    }
  }
}

/** The ground plane, row by row: each row lies z ahead; each pixel is a point of the road, the curb or the land there. */
function ground(context: CanvasRenderingContext2D, run: Run) {
  const rows = SCREEN_H - HORIZON
  if (!image || image.width !== SCREEN_W) image = context.createImageData(SCREEN_W, rows)
  const out = new Uint32Array(image.data.buffer)
  // From the bottom up, z grows: the road's turning adds up as it goes.
  let slope = 0
  let side = 0
  let lastZ = 0
  for (let y = SCREEN_H - 1; y > HORIZON; y--) {
    const z = (CAM * FOCAL) / (y - HORIZON)
    const dz = z - lastZ
    slope += curveAt(run, run.s + lastZ + dz / 2) * dz
    side += slope * dz
    lastZ = z
    const v = run.s + z
    const fog = Math.min(1, Math.pow(z / FAR, 1.4))
    const f = blendTheme(v, theme => theme.fog)
    const { a, b, t } = themeAt(v)
    const pick = (fn: (theme: Theme) => RGB) => pack(mix(t ? mix(fn(a), fn(b), t) : fn(a), f, fog))
    const stripe = Math.floor(v / 3) % 2
    const roadColor = pick(theme => theme.road[stripe]!)
    const rumble = pick(theme => theme.rumble[Math.floor(v / 2) % 2]!)
    const line = Math.floor(v / 5) % 2 === 0 ? pick(theme => theme.line) : roadColor
    const g0 = pick(theme => theme.ground[0])
    const g1 = pick(theme => theme.ground[1])
    const gridOn = (t > 0.5 ? b : a).grid
    const grid = gridOn ? pick(theme => theme.grid ?? theme.ground[0]) : 0
    const vGrid = gridOn && v % 6 < z * 0.012
    const vBand = Math.floor(v / 4)
    const scale = z / FOCAL
    const base = (y - HORIZON - 1) * SCREEN_W
    const shift = run.u - side
    for (let x = 0; x < SCREEN_W; x++) {
      const u = (x - SCREEN_W / 2) * scale + shift
      const au = u < 0 ? -u : u
      let color: number
      if (au < ROAD_HALF) color = au > 0.29 && au < 0.33 ? line : roadColor
      else if (au < ROAD_HALF + 0.12) color = rumble
      else if (gridOn && (vGrid || ((u + 600) % 1.2) < Math.max(0.05, scale * 1.2))) color = grid
      else color = (vBand + Math.floor((u + 600) / 0.8)) % 2 ? g0 : g1
      out[base + x] = color
    }
  }
  context.putImageData(image, 0, HORIZON + 1)
}

type Drawn = { z: number; draw: () => void }

function sprites(context: CanvasRenderingContext2D, run: Run) {
  const list: Drawn[] = []
  const place = (z: number, u: number, kind: string, alpha = 1) => {
    if (z < 0.9 || z > FAR) return
    const spec = ART[kind]!
    const art = artOf(kind)
    const scale = FOCAL / z
    const x = SCREEN_W / 2 + (u + sideOf(run, z, 2) - run.u) * scale
    const groundY = HORIZON + (CAM * FOCAL) / z
    const w = Math.max(1, spec.w * scale)
    const h = Math.max(1, spec.h * scale)
    const lift = (spec.lift ?? 0) * scale
    list.push({
      z,
      draw: () => {
        if (x + w / 2 < 0 || x - w / 2 > SCREEN_W) return
        const fog = Math.min(1, Math.pow(z / FAR, 1.4))
        context.globalAlpha = alpha * (1 - fog * 0.8)
        context.drawImage(art.image, Math.round(x - w / 2), Math.round(groundY - h - lift), Math.round(w), Math.round(h))
        context.globalAlpha = 1
      },
    })
  }
  for (const thing of run.things) {
    if (thing.taken && thing.kind !== 'boost') continue
    place(thing.s - run.s, thing.u, thing.kind, thing.taken ? 0.4 : 1)
  }
  for (let v = Math.floor(run.s / 7) * 7; v < run.s + FAR; v += 7) for (const each of scenery(v)) place(v - run.s, each.u, each.kind)
  for (const each of list.sort((p, q) => q.z - p.z)) each.draw()
}

function car(context: CanvasRenderingContext2D, run: Run, extras: Extras, shake: number) {
  if (run.shield > 0 && run.crash <= 0 && Math.floor(extras.time * 14) % 2 === 0) return
  const art = bake(CAR.rows, CAR.colors)
  const lean = Math.round(extras.steer * 2)
  const bounce = run.offRoad ? Math.round(Math.sin(extras.time * 40)) : Math.round(Math.sin(extras.time * 12) * 0.5)
  const x = SCREEN_W / 2 - 16 + shake
  const y = SCREEN_H - 20 + bounce
  context.fillStyle = 'rgba(0,0,0,0.35)'
  context.fillRect(x + 1, y + 11, 30, 4)
  context.save()
  context.translate(x + 16, y + 7)
  context.transform(1, 0, lean * 0.06, 1, 0, 0)
  context.drawImage(art.image, -16, -7)
  context.restore()
  if (run.boost > 0) {
    const flick = Math.floor(extras.time * 30) % 2
    context.fillStyle = flick ? '#ffe03a' : '#ff8a2a'
    context.fillRect(x + 4, y + 12, 4, 3 + flick * 2)
    context.fillRect(x + 24, y + 12, 4, 3 + (1 - flick) * 2)
  }
}

function speedLines(context: CanvasRenderingContext2D, time: number) {
  context.fillStyle = 'rgba(255,255,255,0.6)'
  for (let i = 0; i < 10; i++) {
    const k = (hash(i) + time * 3) % 1
    const side = i % 2 ? 1 : -1
    const x = SCREEN_W / 2 + side * (40 + k * 140)
    const y = HORIZON + 10 + k * k * 90 + hash(i + 9) * 10
    context.fillRect(Math.round(x), Math.round(y), Math.round(2 + k * 10), 1)
  }
}

function hud(context: CanvasRenderingContext2D, run: Run) {
  context.fillStyle = 'rgba(0,0,0,0.45)'
  context.fillRect(0, 0, SCREEN_W, 11)
  write(context, String(run.score).padStart(6, '0'), 4, 3, '#ffffff')
  context.fillStyle = '#5af0ff'
  context.fillRect(36, 3, 5, 5)
  write(context, `x${run.orbs}`, 44, 3, '#5af0ff')
  for (let i = 0; i < run.lives; i++) {
    context.fillStyle = '#ff4a5a'
    context.fillRect(76 + i * 7, 4, 5, 3)
    context.fillRect(77 + i * 7, 7, 3, 1)
    context.fillRect(76 + i * 7, 3, 2, 1)
    context.fillRect(79 + i * 7, 3, 2, 1)
  }
  const kmh = `${Math.round(run.speed * 4)} KMH`
  write(context, kmh, SCREEN_W - 4 - textWidth(kmh), 3, run.boost > 0 ? '#ffe03a' : '#ffffff')
}
