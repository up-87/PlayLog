import { hash, write } from '../retro/gfx'
import { GROUND, H, SHOTS, SLING, W, type Game, type Material, type Piece, type ShotKind } from './logic'

/**
 * Packet Sling's screen, in one of two looks that play alike. Tech, the game's own: data packets
 * flung at firewalls of glass, circuit boards and steel, the bugs nesting in them squashed, before a
 * skyline of data towers on a circuit board. Snow, a switch on the title screen: snowballs at snow
 * forts of ice, wood and stone, snowmen in them, in a winter valley. Each fort comes at one of three
 * times of day; blocks show cracks as they weaken.
 */
export type ThemeName = 'tech' | 'snow'

type Sky = { top: string; bottom: string; far: string; near: string; ground: string; edge: string; accent: string; dark: boolean }
type Look = { fill: string; light: string; dark: string; line: string }

type Theme = {
  skies: readonly Sky[]
  looks: Record<Material, Look>
  balls: Record<ShotKind, { fill: string; shade: string; mark: string }>
  fork: { dark: string; light: string; band: string }
  /** What a block bursts into, and a knocked-out target. */
  shards: Record<Material, readonly string[]>
  out: readonly string[]
  words: { cleared: string; failed: string }
  scenery: (context: CanvasRenderingContext2D, sky: Sky, seed: number) => void
  ground: (context: CanvasRenderingContext2D, sky: Sky, seed: number) => void
  texture: (context: CanvasRenderingContext2D, piece: Piece, hw: number, hh: number, look: Look) => void
  target: (context: CanvasRenderingContext2D, piece: Piece, r: number, time: number) => void
  rock: (context: CanvasRenderingContext2D, sky: Sky, left: number, top: number, width: number, time: number) => void
  /** What drifts over it all: snow, or bits. */
  drift: (context: CanvasRenderingContext2D, sky: Sky, time: number, seed: number) => void
}

/** A bit flying about: a shard, a puff, a spark. */
export type Bit = { x: number; y: number; vx: number; vy: number; life: number; color: string; size: number; fall: number }
export type Pop = { x: number; y: number; text: string; color: string; life: number }
export type Flash = { x: number; y: number; life: number; radius: number }

export type View = {
  /** The pull being made, if aiming: from the pouch's rest. */
  pull?: { dx: number; dy: number }
  dots: { x: number; y: number }[]
  bits: Bit[]
  pops: Pop[]
  flashes: Flash[]
  /** A tap would do the shot's trick now. */
  trick: boolean
  time: number
}

function disc(context: CanvasRenderingContext2D, cx: number, cy: number, r: number) {
  for (let y = -r; y <= r; y++) {
    const half = Math.round(Math.sqrt(r * r - y * y))
    context.fillRect(Math.round(cx - half), Math.round(cy + y), half * 2 + 1, 1)
  }
}

// ---- Tech: firewalls and bugs ----

/** The server racks along the back, where their lights blink. */
const racks = (seed: number) => Array.from({ length: 7 }, (_, n) => ({ x: 8 + n * 22 + Math.floor(hash(seed + n * 3.7) * 8), height: 18 + Math.floor(hash(seed + n * 1.9) * 16) })).filter(rack => rack.x < 150)

const TECH: Theme = {
  skies: [
    { top: '#070b1e', bottom: '#1c2a58', far: '#141e46', near: '#0c1432', ground: '#0d4a34', edge: '#2ad08a', accent: '#3af0ff', dark: true },
    { top: '#14072a', bottom: '#6a2a78', far: '#331650', near: '#1e0c36', ground: '#0c3e3a', edge: '#ff5ad8', accent: '#ff5ad8', dark: true },
    { top: '#010605', bottom: '#0a2c1a', far: '#08321c', near: '#052114', ground: '#0a3424', edge: '#4aff7a', accent: '#4aff7a', dark: true },
  ],
  looks: {
    ice: { fill: '#6fd2ea', light: '#dcfaff', dark: '#26809e', line: '#b4eefa' },
    wood: { fill: '#24844a', light: '#46b06a', dark: '#114a28', line: '#d8b444' },
    stone: { fill: '#848c98', light: '#c0c8d2', dark: '#444c58', line: '#646c78' },
  },
  balls: {
    snow: { fill: '#9af6ff', shade: '#1aa8c8', mark: '#ffffff' },
    split: { fill: '#ff8ae4', shade: '#c02a9e', mark: '#ffffff' },
    ice: { fill: '#ffb85a', shade: '#d0621a', mark: '#fff4c0' },
    boom: { fill: '#4a4a5a', shade: '#1e1e28', mark: '#ffd23f' },
  },
  fork: { dark: '#4a525e', light: '#a0a8b4', band: '#16161c' },
  shards: { ice: ['#dcfaff', '#6fd2ea', '#26809e'], wood: ['#46b06a', '#24844a', '#d8b444'], stone: ['#c0c8d2', '#848c98', '#444c58'] },
  out: ['#9ae04a', '#ff5ad8', '#ffffff', '#3af0ff'],
  words: { cleared: 'BREACHED!', failed: 'TRY AGAIN' },
  scenery(context, sky, seed) {
    // The stars, few and faint, over a skyline of data towers.
    for (let n = 0; n < 30; n++) {
      context.fillStyle = hash(seed + n) > 0.7 ? '#ffffff' : sky.far
      context.fillRect(Math.floor(hash(seed + n * 3.1) * W), Math.floor(hash(seed + n * 7.7) * 60), 1, 1)
    }
    let x = 0
    for (let n = 0; x < W; n++) {
      const width = 10 + Math.floor(hash(seed + n * 2.3) * 18)
      const height = 30 + Math.floor(hash(seed + n * 5.1) * 60)
      const top = GROUND - 14 - height
      context.fillStyle = sky.far
      context.fillRect(x, top, width - 2, GROUND - top)
      // Lit windows, a few of them.
      for (let wy = top + 3; wy < GROUND - 18; wy += 4) {
        for (let wx = x + 2; wx < x + width - 4; wx += 3) {
          if (hash(wx * 7 + wy * 13 + seed) > 0.82) {
            context.fillStyle = hash(wx + wy) > 0.5 ? sky.accent : '#c8d0e8'
            context.globalAlpha = 0.55
            context.fillRect(wx, wy, 1, 1)
            context.globalAlpha = 1
          }
        }
      }
      // An aerial on the tall ones.
      if (height > 70) {
        context.fillRect(x + Math.floor(width / 2), top - 6, 1, 6)
      }
      x += width
    }
    // The racks behind the slingshot.
    for (const rack of racks(seed)) {
      context.fillStyle = sky.near
      context.fillRect(rack.x, GROUND - rack.height, 16, rack.height)
      context.fillStyle = sky.far
      for (let y = GROUND - rack.height + 2; y < GROUND - 2; y += 4) context.fillRect(rack.x + 2, y, 12, 2)
    }
  },
  ground(context, sky, seed) {
    context.fillStyle = sky.ground
    context.fillRect(0, GROUND, W, H - GROUND)
    context.fillStyle = sky.edge
    context.fillRect(0, GROUND, W, 1)
    // Copper traces, each turning down to a pad.
    for (let n = 0; n < 9; n++) {
      const y = GROUND + 4 + Math.floor(hash(seed + n * 4.3) * (H - GROUND - 7))
      const x = Math.floor(hash(seed + n * 9.1) * W)
      const length = 20 + Math.floor(hash(seed + n) * 50)
      context.fillStyle = '#b08a30'
      context.fillRect(x, y, length, 1)
      context.fillRect(x + length, y, 1, Math.min(4, H - y - 1))
      context.fillStyle = '#e8c860'
      context.fillRect(x - 1, y - 1, 3, 3)
      context.fillRect(x + length - 1, y + Math.min(4, H - y - 1) - 1, 3, 2)
    }
  },
  texture(context, piece, hw, hh, look) {
    const long = hw >= hh
    const id = piece.body.id
    if (piece.material === 'ice') {
      // Glass: a slant of light across it.
      context.fillStyle = look.line
      for (let k = 0; k < Math.min(hw, hh) * 2; k++) context.fillRect(-hw + 2 + k, -hh + 1 + k, 1, 1)
      context.fillStyle = '#ffffff'
      context.fillRect(-hw + 1, -hh + 1, 1, 1)
    } else if (piece.material === 'wood') {
      // A circuit board: gold traces along it and the pads they join.
      context.fillStyle = look.line
      if (long) {
        for (let y = -hh + 1; y < hh - 1; y += 2) context.fillRect(-hw + 2, y, hw * 2 - 4, 1)
        for (let x = -hw + 3; x < hw - 2; x += 6) context.fillRect(x, -hh + 1, 1, hh * 2 - 2)
      } else {
        for (let x = -hw + 1; x < hw - 1; x += 2) context.fillRect(x, -hh + 2, 1, hh * 2 - 4)
        for (let y = -hh + 3; y < hh - 2; y += 6) context.fillRect(-hw + 1, y, hw * 2 - 2, 1)
      }
      context.fillStyle = '#1e1e24'
      if (hash(id) > 0.4) context.fillRect(-1, -1, 2, 2)
    } else {
      // Steel: rivets at the ends and vents between.
      context.fillStyle = look.light
      const ends: [number, number][] = long ? [[-hw + 1, 0], [hw - 2, 0]] : [[0, -hh + 1], [0, hh - 2]]
      for (const [x, y] of ends) context.fillRect(Math.round(x), Math.round(y) - (long ? 0 : 0), 1, 1)
      context.fillStyle = look.line
      if (long) for (let x = -hw + 4; x < hw - 4; x += 3) context.fillRect(x, -hh + 1, 1, hh * 2 - 2)
      else for (let y = -hh + 4; y < hh - 4; y += 3) context.fillRect(-hw + 1, y, hw * 2 - 2, 1)
    }
  },
  target(context, piece, r, time) {
    // A bug: a round shell, two big eyes, feelers and little legs.
    const body = piece.body
    const shell = body.id % 2 ? '#8ae04a' : '#e85ac8'
    const dark = body.id % 2 ? '#2a5a14' : '#6a1a5a'
    context.fillStyle = '#1e1e24'
    for (const side of [-1, 1]) {
      for (const y of [-2, 1, 4]) context.fillRect(side * (r + 1) - (side < 0 ? 1 : 0), y - 1, 2, 1)
    }
    context.fillStyle = dark
    disc(context, 0, 0, r)
    context.fillStyle = shell
    disc(context, -0.5, -0.5, r - 1)
    context.fillStyle = dark
    context.fillRect(0, -r + 1, 1, r * 2 - 2)
    // Feelers, twitching.
    const twitch = Math.floor(time * 3 + body.id) % 4 === 0 ? 1 : 0
    context.fillStyle = '#1e1e24'
    context.fillRect(-3, -r - 2, 1, 2)
    context.fillRect(-4 - twitch, -r - 3, 1, 1)
    context.fillRect(2, -r - 2, 1, 2)
    context.fillRect(3 + twitch, -r - 3, 1, 1)
    const hurt = piece.hp < piece.maxHp
    context.fillStyle = '#ffffff'
    context.fillRect(-4, -2, 3, 3)
    context.fillRect(1, -2, 3, 3)
    context.fillStyle = '#1e1e24'
    if (hurt) {
      for (const x of [-4, 1]) {
        context.fillRect(x, -2, 1, 1)
        context.fillRect(x + 2, -2, 1, 1)
        context.fillRect(x + 1, -1, 1, 1)
        context.fillRect(x, 0, 1, 1)
        context.fillRect(x + 2, 0, 1, 1)
      }
    } else {
      // Looking at the slingshot.
      context.fillRect(-4, -1, 1, 2)
      context.fillRect(1, -1, 1, 2)
    }
    context.fillRect(-1, 3, 3, 1)
  },
  rock(context, sky, left, top, width, time) {
    // A server chassis to build on.
    context.fillStyle = '#20263a'
    context.fillRect(left, top, width, GROUND - top)
    context.fillStyle = '#343c54'
    for (let y = top + 4; y < GROUND - 1; y += 4) context.fillRect(left + 2, y, width - 4, 1)
    context.fillStyle = sky.accent
    context.fillRect(left, top, width, 1)
    for (let x = left + 3; x < left + width - 3; x += 6) {
      context.fillStyle = Math.floor(time * 2 + x) % 3 ? '#2aff6a' : '#ffb02a'
      context.fillRect(x, top + 2, 1, 1)
    }
  },
  drift(context, sky, time, seed) {
    // The racks' lights blinking, and bits rising through the air.
    for (const rack of racks(seed)) {
      for (let y = GROUND - rack.height + 2; y < GROUND - 2; y += 4) {
        const on = hash(rack.x * 3 + y + Math.floor(time * (1 + hash(y) * 3))) > 0.45
        context.fillStyle = on ? (hash(rack.x + y) > 0.3 ? '#2aff6a' : '#ffb02a') : '#0a0e1a'
        context.fillRect(rack.x + 12, y, 1, 1)
      }
    }
    context.globalAlpha = 0.35
    for (let n = 0; n < 18; n++) {
      const x = (hash(n * 3.3 + seed) * W + Math.sin(time * 0.5 + n) * 3) % W
      const y = H - ((hash(n * 1.7) * H + time * (8 + hash(n * 2) * 8)) % H)
      write(context, hash(n * 5.3) > 0.5 ? '1' : '0', x, y, sky.accent)
    }
    context.globalAlpha = 1
  },
}

// ---- Snow: snow forts and snowmen ----

function pine(context: CanvasRenderingContext2D, x: number, foot: number, height: number, green: string, snow: string) {
  context.fillStyle = '#4a3424'
  context.fillRect(x, foot - 2, 1, 3)
  for (let y = 0; y < height; y++) {
    const half = Math.floor((y / height) * (height / 3)) + (y % 3 === 2 ? 1 : 0)
    context.fillStyle = y % 3 === 0 ? snow : green
    context.fillRect(x - half, foot - 2 - height + y, half * 2 + 1, 1)
  }
}

const SNOW: Theme = {
  skies: [
    { top: '#7ec4f0', bottom: '#e4f4ff', far: '#9cb8d8', near: '#6f93b8', ground: '#ffffff', edge: '#d4e6f4', accent: '#ffffff', dark: false },
    { top: '#5a5a9e', bottom: '#f6b89a', far: '#8a7aa8', near: '#5e5a88', ground: '#fff2ec', edge: '#e8c8cc', accent: '#fff2ec', dark: false },
    { top: '#0c1430', bottom: '#2a3a6a', far: '#2c3c64', near: '#1e2a4c', ground: '#c8d8f0', edge: '#94a8cc', accent: '#c8d8f0', dark: true },
  ],
  looks: {
    ice: { fill: '#a8e4f8', light: '#e8fbff', dark: '#5ab0d8', line: '#7ccbe8' },
    wood: { fill: '#c08a4a', light: '#dcaa68', dark: '#7a5028', line: '#9a6a36' },
    stone: { fill: '#9aa0a8', light: '#c4c8ce', dark: '#5e646c', line: '#80868e' },
  },
  balls: {
    snow: { fill: '#ffffff', shade: '#c4d8ec', mark: '#c4d8ec' },
    split: { fill: '#d8ecff', shade: '#88b4e8', mark: '#88b4e8' },
    ice: { fill: '#9ee8ff', shade: '#3aa8d8', mark: '#ffffff' },
    boom: { fill: '#fff4f0', shade: '#e0a8a0', mark: '#d8323c' },
  },
  fork: { dark: '#5a3a1e', light: '#7a5230', band: '#5a2a1a' },
  shards: { ice: ['#e8fbff', '#a8e4f8', '#5ab0d8'], wood: ['#dcaa68', '#c08a4a', '#7a5028'], stone: ['#c4c8ce', '#9aa0a8', '#5e646c'] },
  out: ['#ffffff', '#e4f0ff', '#ff8a1a', '#1e1e24'],
  words: { cleared: 'FORT TAKEN!', failed: 'TRY AGAIN' },
  scenery(context, sky, seed) {
    if (sky.dark) {
      for (let n = 0; n < 60; n++) {
        context.fillStyle = hash(seed + n) > 0.8 ? '#ffffff' : '#8ea0d0'
        context.fillRect(Math.floor(hash(seed + n * 3.1) * W), Math.floor(hash(seed + n * 7.7) * 90), 1, 1)
      }
      context.fillStyle = '#f4f0d8'
      disc(context, 260 - (seed % 60), 26, 7)
      context.fillStyle = sky.top
      disc(context, 263 - (seed % 60), 24, 6)
    } else {
      context.fillStyle = seed % 3 === 1 ? '#ffd8a0' : '#fffbe0'
      disc(context, 60 + (seed % 200), 24 + (seed % 3) * 6, 8)
    }
    for (let x = 0; x < W; x++) {
      const height = 36 + Math.sin((x + seed) * 0.03) * 14 + Math.sin((x + seed) * 0.071) * 8 + Math.abs(Math.sin((x + seed) * 0.013)) * 14
      const top = GROUND - 22 - height
      context.fillStyle = sky.far
      context.fillRect(x, Math.round(top), 1, GROUND - top)
      context.fillStyle = sky.ground
      context.fillRect(x, Math.round(top), 1, Math.max(1, Math.round(6 - (GROUND - top - 60) * 0.1)))
    }
    for (let x = 0; x < W; x++) {
      const top = GROUND - 20 - Math.sin((x + seed * 2) * 0.02) * 8 - Math.sin((x + seed) * 0.05) * 4
      context.fillStyle = sky.edge
      context.fillRect(x, Math.round(top), 1, GROUND - top)
    }
    for (let n = 0; n < 16; n++) {
      const x = Math.floor(hash(seed + n * 13.3) * W)
      if (x > 150 && x < 316 && hash(seed + n) < 0.6) continue
      pine(context, x, GROUND - 14 - Math.floor(hash(seed + n * 2.2) * 6), 10 + Math.floor(hash(seed + n * 5.5) * 12), sky.near, sky.ground)
    }
  },
  ground(context, sky, seed) {
    context.fillStyle = sky.ground
    context.fillRect(0, GROUND, W, H - GROUND)
    context.fillStyle = sky.edge
    context.fillRect(0, GROUND, W, 1)
    for (let n = 0; n < 12; n++) {
      const x = Math.floor(hash(seed + n * 9.1) * W)
      const y = GROUND + 4 + Math.floor(hash(seed + n * 4.3) * (H - GROUND - 6))
      context.fillRect(x, y, 6 + Math.floor(hash(seed + n) * 10), 1)
    }
  },
  texture(context, piece, hw, hh, look) {
    const long = hw >= hh
    const id = piece.body.id
    context.fillStyle = look.line
    if (piece.material === 'wood') {
      if (long) for (let y = -hh + 2; y < hh - 1; y += 2) context.fillRect(-hw + 2, y, hw * 2 - 4, 1)
      else for (let x = -hw + 2; x < hw - 1; x += 2) context.fillRect(x, -hh + 2, 1, hh * 2 - 4)
    } else if (piece.material === 'stone') {
      for (let n = 0; n < (hw * hh) / 6; n++) context.fillRect(Math.floor(-hw + 1 + hash(id * 7 + n) * (hw * 2 - 2)), Math.floor(-hh + 1 + hash(id * 3 + n * 5) * (hh * 2 - 2)), 1, 1)
    } else {
      context.fillStyle = '#ffffff'
      if (long) context.fillRect(-hw + 2, -hh + 1, Math.min(4, hw), 1)
      else context.fillRect(-hw + 1, -hh + 2, 1, Math.min(4, hh))
    }
  },
  target(context, piece, r, time) {
    const body = piece.body
    context.fillStyle = '#9ab0c8'
    disc(context, 0, 0, r)
    context.fillStyle = '#ffffff'
    disc(context, -0.5, -0.5, r - 1)
    // A hat: a black top hat or a red bobble hat.
    if (body.id % 2) {
      context.fillStyle = '#1e1e24'
      context.fillRect(-4, -r - 1, 8, 1)
      context.fillRect(-3, -r - 5, 6, 4)
      context.fillStyle = '#c8323c'
      context.fillRect(-3, -r - 2, 6, 1)
    } else {
      context.fillStyle = '#d8323c'
      context.fillRect(-4, -r - 1, 8, 2)
      context.fillRect(-3, -r - 3, 6, 2)
      context.fillStyle = '#ffffff'
      context.fillRect(-1, -r - 5, 2, 2)
    }
    const hurt = piece.hp < piece.maxHp
    const blink = Math.floor(time * 1.3 + body.id) % 5 === 0 && Math.floor(time * 8) % 3 === 0
    context.fillStyle = '#1e1e24'
    if (hurt) {
      for (const x of [-3, 1]) {
        context.fillRect(x, -2, 1, 1)
        context.fillRect(x + 1, -1, 1, 1)
        context.fillRect(x, 0, 1, 1)
        context.fillRect(x + 1, -2, 1, 1)
      }
    } else if (blink) {
      context.fillRect(-3, -1, 2, 1)
      context.fillRect(1, -1, 2, 1)
    } else {
      context.fillRect(-3, -2, 1, 2)
      context.fillRect(1, -2, 1, 2)
    }
    // The carrot, pointing at the slingshot, and a coal smile.
    context.fillStyle = '#ff8a1a'
    context.fillRect(-4, 0, 3, 1)
    context.fillRect(-6, 1, 5, 1)
    context.fillStyle = '#1e1e24'
    context.fillRect(-2, 3, 1, 1)
    context.fillRect(0, 3, 1, 1)
    context.fillRect(2, 2, 1, 1)
  },
  rock(context, sky, left, top, width) {
    context.fillStyle = '#6a7078'
    context.fillRect(left, top, width, GROUND - top)
    context.fillStyle = '#8a9098'
    context.fillRect(left + 1, top + 2, width - 2, 2)
    context.fillStyle = sky.ground
    context.fillRect(left, top, width, 2)
  },
  drift(context, sky, time) {
    context.fillStyle = sky.dark ? '#c8d8f0' : '#ffffff'
    for (let n = 0; n < 40; n++) {
      const fx = (hash(n * 3.3) * W + time * (6 + hash(n) * 8) + Math.sin(time + n) * 4) % W
      const fy = (hash(n * 1.7) * H + time * (12 + hash(n * 2) * 10)) % H
      context.fillRect(Math.floor(fx), Math.floor(fy), 1, 1)
    }
  },
}

export const THEMES: Record<ThemeName, Theme> = { tech: TECH, snow: SNOW }
const skyOf = (theme: Theme, game: Game) => theme.skies[game.scenery % theme.skies.length]!

/** The backdrop, drawn once per fort: sky, what stands behind, the ground and the slingshot's trunk. */
export function backdrop(game: Game, theme: Theme): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const context = canvas.getContext('2d')!
  const sky = skyOf(theme, game)
  const gradient = context.createLinearGradient(0, 0, 0, GROUND)
  gradient.addColorStop(0, sky.top)
  gradient.addColorStop(1, sky.bottom)
  context.fillStyle = gradient
  context.fillRect(0, 0, W, H)
  theme.scenery(context, sky, game.scenery)
  theme.ground(context, sky, game.scenery)
  const { dark, light } = theme.fork
  context.fillStyle = dark
  context.fillRect(SLING.x - 2, SLING.y + 4, 4, GROUND - SLING.y - 4)
  context.fillStyle = light
  context.fillRect(SLING.x - 1, SLING.y + 4, 2, GROUND - SLING.y - 4)
  for (let n = 0; n < 8; n++) {
    context.fillStyle = dark
    context.fillRect(SLING.x - 2 - Math.floor(n / 2), SLING.y + 4 - n, 2, 1)
    context.fillRect(SLING.x + Math.floor(n / 2), SLING.y + 4 - n, 2, 1)
  }
  return canvas
}

const FORK_BACK = { x: SLING.x + 4, y: SLING.y - 4 }
const FORK_FRONT = { x: SLING.x - 5, y: SLING.y - 4 }

function band(context: CanvasRenderingContext2D, color: string, from: { x: number; y: number }, to: { x: number; y: number }) {
  context.strokeStyle = color
  context.lineWidth = 2
  context.beginPath()
  context.moveTo(from.x, from.y)
  context.lineTo(to.x, to.y)
  context.stroke()
}

function ball(context: CanvasRenderingContext2D, theme: Theme, kind: ShotKind, x: number, y: number, r: number, time: number, lit = false) {
  const colors = theme.balls[kind]
  context.fillStyle = colors.shade
  disc(context, x, y, r)
  context.fillStyle = colors.fill
  disc(context, x - 0.6, y - 0.6, Math.max(1, r - 1))
  const cx = Math.round(x)
  const cy = Math.round(y)
  context.fillStyle = colors.mark
  if (kind === 'split') {
    context.fillRect(cx - 2, cy, 1, 1)
    context.fillRect(cx, cy - 1, 1, 1)
    context.fillRect(cx + 1, cy + 1, 1, 1)
  } else if (kind === 'ice') {
    context.fillRect(cx - 1, cy - 2, 1, 1)
  } else if (kind === 'snow' && theme === TECH) {
    // A packet's core.
    context.fillRect(cx - 1, cy - 1, 2, 2)
  } else if (kind === 'boom') {
    // The fuse.
    context.fillRect(cx + 1, Math.round(y - r) - 2, 2, 3)
    context.fillStyle = lit && Math.floor(time * 20) % 2 ? '#ffe066' : '#3a2a2a'
    context.fillRect(cx + 2, Math.round(y - r) - 3, 1, 1)
    if (lit) {
      context.fillStyle = '#ff9a3a'
      context.fillRect(cx + 3, Math.round(y - r) - 4, 1, 1)
    }
  }
}

function block(context: CanvasRenderingContext2D, theme: Theme, piece: Piece) {
  const body = piece.body
  if (body.shape.kind !== 'box' || !piece.material) return
  const { hw, hh } = body.shape
  const look = theme.looks[piece.material]
  context.save()
  context.translate(body.x, body.y)
  context.rotate(body.a)
  context.fillStyle = look.dark
  context.fillRect(-hw, -hh, hw * 2, hh * 2)
  context.fillStyle = look.fill
  context.fillRect(-hw + 1, -hh + 1, hw * 2 - 2, hh * 2 - 2)
  context.fillStyle = look.light
  context.fillRect(-hw + 1, -hh + 1, hw * 2 - 2, 1)
  theme.texture(context, piece, hw, hh, look)
  // Cracks as it weakens.
  const long = hw >= hh
  const worn = 1 - piece.hp / piece.maxHp
  context.fillStyle = look.dark
  const cracks = worn > 0.66 ? 3 : worn > 0.33 ? 2 : worn > 0.05 ? 1 : 0
  for (let n = 0; n < cracks; n++) {
    const along = (hash(body.id + n * 11) - 0.5) * (long ? hw * 2 - 4 : hh * 2 - 4)
    for (let k = 0; k < (long ? hh * 2 : hw * 2); k++) {
      const wiggle = Math.round(hash(body.id * 5 + n * 3 + k) * 2 - 1)
      if (long) context.fillRect(Math.round(along) + wiggle, -hh + k, 1, 1)
      else context.fillRect(-hw + k, Math.round(along) + wiggle, 1, 1)
    }
  }
  context.restore()
}

/** The whole screen for this moment. */
export function paint(context: CanvasRenderingContext2D, game: Game, view: View, back: HTMLCanvasElement, theme: Theme) {
  context.drawImage(back, 0, 0)
  const time = view.time
  const sky = skyOf(theme, game)
  // The last fling's path, faint, and this one's.
  context.fillStyle = 'rgba(255, 255, 255, 0.35)'
  for (const dot of game.lastTrail) context.fillRect(Math.round(dot.x), Math.round(dot.y), 1, 1)
  context.fillStyle = 'rgba(255, 255, 255, 0.8)'
  for (const dot of game.trail) context.fillRect(Math.round(dot.x), Math.round(dot.y), 2, 2)
  for (const piece of game.pieces.values()) {
    if (piece.role !== 'ground' || piece.body.shape.kind !== 'box' || piece.body.shape.hw >= W) continue
    const { x, y } = piece.body
    const { hw, hh } = piece.body.shape
    theme.rock(context, sky, Math.round(x - hw), Math.round(y - hh), hw * 2, time)
  }
  for (const piece of game.pieces.values()) if (piece.role === 'block') block(context, theme, piece)
  for (const piece of game.pieces.values()) {
    if (piece.role !== 'head') continue
    const body = piece.body
    context.save()
    context.translate(body.x, body.y)
    context.rotate(body.a)
    theme.target(context, piece, body.shape.kind === 'circle' ? body.shape.r : 5, time)
    context.restore()
  }
  // The slingshot: the back band, the shot in the pouch, the front band.
  const ready = game.phase === 'aim' && game.queue.length > 0
  const pouchAt = view.pull ? { x: SLING.x + view.pull.dx, y: SLING.y + view.pull.dy } : SLING
  band(context, theme.fork.band, FORK_BACK, ready ? pouchAt : FORK_FRONT)
  if (ready) ball(context, theme, game.queue[0]!, pouchAt.x, pouchAt.y, SHOTS[game.queue[0]!].r, time)
  for (const piece of game.pieces.values()) if (piece.role === 'ball' && piece.shot) ball(context, theme, piece.shot, piece.body.x, piece.body.y, piece.body.shape.kind === 'circle' ? piece.body.shape.r : 3, time, piece.fuse !== undefined)
  if (ready) band(context, theme.fork.band, FORK_FRONT, pouchAt)
  context.fillStyle = theme.fork.dark
  context.fillRect(FORK_BACK.x - 1, FORK_BACK.y - 1, 2, 3)
  context.fillRect(FORK_FRONT.x, FORK_FRONT.y - 1, 2, 3)
  // The shots still to come, waiting by the slingshot.
  let x = SLING.x - 10
  for (const kind of game.queue.slice(ready ? 1 : 0)) {
    const r = SHOTS[kind].r
    ball(context, theme, kind, x - r, GROUND - r - 1, r, time)
    x -= r * 2 + 2
    if (x < 4) break
  }
  // Where the pull would send it.
  context.fillStyle = '#ffffff'
  for (const [n, dot] of view.dots.entries()) if (n % 2 === 0) context.fillRect(Math.round(dot.x), Math.round(dot.y), 1, 1)
  for (const bit of view.bits) {
    context.fillStyle = bit.color
    context.fillRect(Math.round(bit.x), Math.round(bit.y), bit.size, bit.size)
  }
  for (const flash of view.flashes) {
    context.fillStyle = `rgba(255, 230, 140, ${Math.min(1, flash.life * 3)})`
    disc(context, flash.x, flash.y, Math.round(flash.radius * (1.2 - flash.life)))
  }
  theme.drift(context, sky, time, game.scenery)
  for (const pop of view.pops) write(context, pop.text, pop.x - (pop.text.length * 4) / 2, pop.y, pop.color, '#1e1e24')
  if (view.trick) {
    const lead = game.flying[0]
    if (lead && Math.floor(time * 6) % 2) write(context, 'TAP!', lead.body.x - 7, lead.body.y - 14, '#ffe066', '#1e1e24')
  }
  if (game.phase === 'cleared' || game.phase === 'failed') {
    context.fillStyle = 'rgba(10, 20, 40, 0.45)'
    context.fillRect(0, 70, W, 30)
    const words = game.phase === 'cleared' ? theme.words.cleared : theme.words.failed
    context.save()
    context.scale(2, 2)
    write(context, words, (W / 2 - words.length * 4) / 2 + 0.5, 40, game.phase === 'cleared' ? '#ffe066' : '#ff8a8a', '#1e1e24')
    context.restore()
  }
}
