import type { Dir } from '../quest/engine'
import { Buf, drawing, rgb, shade, sprite } from '../quest/paint'

/**
 * Lantern Isle's people and creatures. The hero (Wren, in the yellow hood) is drawn pixel by
 * pixel; the foes, the masters and the villagers are built from shapes painted pixel-exact and
 * outlined, so each can turn, blink, wind up and be struck in white.
 */
const OUT = '#1c1420'
const HERO_COLORS = {
  o: OUT, h: '#f2c230', H: '#b8861a', s: '#f4c494', S: '#c88a62', e: '#1c1420', r: '#8a4a22',
  t: '#3c7cd2', T: '#2a5498', b: '#6a4222', B: '#5a3418', w: '#ffffff',
}

const HERO_DOWN = [
  '....oooooo....',
  '...ohhhhhho...',
  '..ohhhhhhhho..',
  '..ohhhhhhhHo..',
  '.ohhrrrrrrhHo.',
  '.ohrssssssrHo.',
  '.ohsessssesHo.',
  '..osssssssso..',
  '...oSssssSo...',
  '..ottbbbbtto..',
  '.osttttttttso.',
  '.ostTTTTTTtso.',
  '..oTTttttTTo..',
  '..oTTo..oTTo..',
  '..oBBo..oBBo..',
  '..ooo....ooo..',
]
const HERO_UP = [
  '....oooooo....',
  '...ohhhhhho...',
  '..ohhhhhhhho..',
  '..ohhhhhhhHo..',
  '.ohhhhhhhhhHo.',
  '.ohhhhhhhhhHo.',
  '.oHhhhhhhhHHo.',
  '..oHhhhhhHHo..',
  '...oHHHHHHo...',
  '..ottbbbbtto..',
  '.osttttttttso.',
  '.ostTTTTTTtso.',
  '..oTTttttTTo..',
  '..oTTo..oTTo..',
  '..oBBo..oBBo..',
  '..ooo....ooo..',
]
const HERO_SIDE = [
  '....ooooo.....',
  '...ohhhhho....',
  '..ohhhhhhhoo..',
  '..ohhhhhhhhho.',
  '.ohhhhrrrsso..',
  '.ohhhrsssseo..',
  '.oHhhsssssso..',
  '..oHhssssSo...',
  '...oHHSSSo....',
  '...otbbbbo....',
  '..ostttttso...',
  '..otTTTTTto...',
  '...oTTttTo....',
  '...oTo.oTo....',
  '...oBo.oBBo...',
  '...ooo.oooo...',
]
const legsTogether = (rows: string[], side: boolean) => [
  ...rows.slice(0, 13),
  ...(side ? ['....oTTTo.....', '....oBBBo.....', '....ooooo.....'] : ['...oTTooTTo...', '...oBBooBBo...', '...ooo..ooo...']),
]
const HERO_FRAMES: Record<'down' | 'up' | 'side', string[][]> = {
  down: [HERO_DOWN, legsTogether(HERO_DOWN, false)],
  up: [HERO_UP, legsTogether(HERO_UP, false)],
  side: [HERO_SIDE, legsTogether(HERO_SIDE, true)],
}
export const HERO_SWIM = HERO_DOWN.slice(0, 9)

/** The hero's drawing for [dir], step [frame], in white when [flash]. */
export function heroSprite(dir: Dir, frame: number, flash = false): HTMLCanvasElement {
  const rows = HERO_FRAMES[dir === 'left' || dir === 'right' ? 'side' : dir][frame % 2]!
  const colors = flash ? Object.fromEntries(Object.entries(HERO_COLORS).map(([k, v]) => [k, k === 'o' ? v : '#ffffff'])) : HERO_COLORS
  return sprite(rows, colors, dir === 'left')
}

export function heroSwim(dir: Dir): HTMLCanvasElement {
  const rows = HERO_FRAMES[dir === 'left' || dir === 'right' ? 'side' : dir][0]!.slice(0, 9)
  return sprite(rows, HERO_COLORS, dir === 'left')
}

// ── Shapes ──────────────────────────────────────────────────────────────────

const c = rgb
const outline = c(OUT)

/** A rounded body with its shading: outline, dark, base, a light spot. */
function blob(b: Buf, cx: number, cy: number, rx: number, ry: number, base: string, light = 0.3) {
  b.oval(cx, cy, rx + 1, ry + 1, outline)
  b.oval(cx, cy, rx, ry, c(shade(base, -0.3)))
  b.oval(cx - 1, cy - 1, rx - 1, ry - 1, c(base))
  b.oval(cx - rx * 0.4, cy - ry * 0.45, Math.max(1, rx * 0.3), Math.max(1, ry * 0.25), c(shade(base, light)))
}

/** Everything painted turns white but the outline: a foe just struck, or winding up. */
function whiten(b: Buf) {
  const white = c('#ffffff')
  for (let i = 0; i < b.data.length; i++) if (b.data[i] && b.data[i] !== outline) b.data[i] = white
}

function eyes(b: Buf, x: number, y: number, gap: number, color = '#ffffff', pupil = OUT, look = 0) {
  for (const ex of [x, x + gap]) {
    b.rect(ex, y, 2, 3, c(color))
    b.px(ex + (look > 0 ? 1 : 0), y + 1, c(pupil))
    b.px(ex + (look > 0 ? 1 : 0), y + 2, c(pupil))
  }
}

const side = (dir: Dir) => (dir === 'left' ? -1 : dir === 'right' ? 1 : 0)

export type FoeLook = { kind: string; frame: number; dir: Dir; flash: boolean; mode: string; hp: number; max: number }

/** A foe's drawing (centred, feet at the bottom). */
export function foeSprite(f: FoeLook): HTMLCanvasElement {
  const big = ['mire', 'sentinel', 'wyrm', 'hawk', 'king', 'captain'].includes(f.kind)
  const size = big ? 48 : 26
  const dir: Dir = f.dir === 'left' ? 'right' : f.dir
  const canvas = drawing(`${f.kind}:${f.frame}:${dir}:${f.flash}:${f.mode}`, size, size, b => {
    paintFoe(b, f.kind, f.frame, dir, f.mode)
    if (f.flash) whiten(b)
  })
  if (f.dir !== 'left') return canvas
  return drawing(`${f.kind}:${f.frame}:left:${f.flash}:${f.mode}`, size, size, b => {
    const ctx = canvas.getContext('2d')!
    const data = ctx.getImageData(0, 0, size, size)
    const src = new Uint32Array(data.data.buffer)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) b.data[y * size + (size - 1 - x)] = src[y * size + x]!
  })
}

function paintFoe(b: Buf, kind: string, f: number, dir: Dir, mode: string) {
  const W = b.w
  const cx = W / 2
  const foot = W - 2
  const s = side(dir)
  switch (kind) {
    case 'slime': case 'jelly': {
      const big = kind === 'jelly'
      const color = big ? '#a058c8' : '#58b848'
      const squash = f ? 1 : 0
      const rx = (big ? 8 : 6) + squash
      const ry = (big ? 7 : 5) - squash
      blob(b, cx, foot - ry - 1, rx, ry, color, 0.5)
      b.px(cx - rx + 2, foot - ry - 3, c('#ffffff'))
      eyes(b, cx - 3, foot - ry - 2, 4)
      break
    }
    case 'moth': {
      const flap = f ? 3 : 0
      for (const sx of [-1, 1]) {
        b.oval(cx + sx * 6, foot - 12 - flap / 2, 6, 5 - flap / 2, outline)
        b.oval(cx + sx * 6, foot - 12 - flap / 2, 5, 4 - flap / 2, c('#c8a8e0'))
        b.disc(cx + sx * 7, foot - 12 - flap / 2, 1.5, c('#6a4a8a'))
      }
      blob(b, cx, foot - 11, 2.5, 5, '#6a5040')
      b.px(cx - 2, foot - 17, outline); b.px(cx + 1, foot - 17, outline)
      b.px(cx - 1, foot - 14, c('#ff5050')); b.px(cx + 1, foot - 14, c('#ff5050'))
      break
    }
    case 'crab': {
      const shell = '#e0583a'
      blob(b, cx, foot - 7, 8, 5, shell)
      for (let i = -1; i <= 1; i++) { b.vline(cx - 8 + i * 0, foot - 4, 3, outline); b.vline(cx + 8, foot - 4, 3, outline) }
      for (const lx of [-6, -3, 3, 6]) b.vline(cx + lx, foot - 3, 3, c('#a03a24'))
      // Claws held up in front: on the side it faces, or both before it.
      const clawY = dir === 'up' ? foot - 14 : foot - 11
      const claws = s ? [[cx + s * 10, clawY + 2]] : [[cx - 8, clawY], [cx + 8, clawY]]
      for (const [x, y] of claws) {
        blob(b, x!, y!, 3.5, 3, shell)
        b.px(x! + 1, y! - 3, outline); b.px(x!, y! - 2, c('#ffd0c0'))
      }
      if (dir !== 'up') eyes(b, cx - 3, foot - 12, 4)
      break
    }
    case 'spitter': {
      // A round stalk-eyed thing with a snout that points where it spits.
      blob(b, cx, foot - 8, 7, 7, '#c86a3a')
      const v = dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : [1, 0]
      blob(b, cx + v[0]! * 7, foot - 8 + v[1]! * 5, 3, 3, '#a8502a')
      b.disc(cx + v[0]! * 8, foot - 8 + v[1]! * 6, 1.2, outline)
      if (dir !== 'up') eyes(b, cx - 4 + (s > 0 ? 1 : 0), foot - 12, 5, '#ffffff', OUT, s)
      for (const lx of [-5, 5]) b.rect(cx + lx - 1, foot - 2, 3, 2, c('#7a3a1a'))
      break
    }
    case 'rustguard': case 'captain': {
      const big = kind === 'captain'
      const k = big ? 1.4 : 1
      const armor = big ? '#8a8ab8' : '#a8784a'
      const yOff = foot
      // Legs, body, helmet with a slit; a shield on the side it faces.
      b.rect(cx - 4 * k, yOff - 4 * k, 3 * k, 4 * k, c(shade(armor, -0.4)))
      b.rect(cx + 1 * k, yOff - 4 * k + (f ? -1 : 0), 3 * k, 4 * k, c(shade(armor, -0.4)))
      blob(b, cx, yOff - 9 * k, 6 * k, 5 * k, armor)
      blob(b, cx, yOff - 16 * k, 5 * k, 4.5 * k, shade(armor, 0.1))
      if (dir !== 'up') b.hline(cx - 3 * k, yOff - 16 * k, 6 * k, c('#ff4030'))
      b.vline(cx, yOff - 21 * k, 3, c(big ? '#e04040' : '#d8c050'))
      const sx = dir === 'down' ? cx : dir === 'up' ? cx : cx + 7 * k
      if (dir !== 'up') {
        const sy = yOff - 10 * k
        b.rect(sx - 4 * (dir === 'down' ? k : 0.6), sy - 5 * k, (dir === 'down' ? 8 : 4) * k, 10 * k, outline)
        b.rect(sx - 3 * (dir === 'down' ? k : 0.6), sy - 4 * k, (dir === 'down' ? 6 : 3) * k, 8 * k, c('#5a78b0'))
        b.rect(sx - 1, sy - 2 * k, 2, 4 * k, c('#e8d070'))
      }
      if (mode === 'lunge' || mode === 'wind') {
        const v = dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : [1, 0]
        for (let i = 4; i < 12 * k; i++) b.px(cx + v[0]! * i - 4 * (v[1] ? 1 : 0), yOff - 9 * k + v[1]! * i, c('#e0e0f0'))
      }
      break
    }
    case 'archer': {
      b.rect(cx - 3, foot - 4, 2, 4, c('#3a4a2a')); b.rect(cx + 1, foot - 4 + (f ? -1 : 0), 2, 4, c('#3a4a2a'))
      blob(b, cx, foot - 9, 5, 5, '#5a8a3a')
      blob(b, cx, foot - 16, 4.5, 4.5, '#4a6a2a')
      if (dir !== 'up') { b.rect(cx - 2, foot - 16, 5, 3, c('#f0c090')); b.px(cx - 1, foot - 15, outline); b.px(cx + 1, foot - 15, outline) }
      // The bow, drawn when aiming.
      const bx = dir === 'down' ? cx : cx + 6
      for (let i = -5; i <= 5; i++) b.px(bx + Math.round((25 - i * i) / 10), foot - 10 + i, c('#8a5a2a'))
      if (mode === 'draw') b.vline(bx - 1, foot - 15, 10, c('#e8e8e8'))
      break
    }
    case 'skeleton': {
      const bone = '#e8e4d4'
      b.vline(cx - 2, foot - 5, 5, c(bone)); b.vline(cx + 2, foot - 5 + (f ? -1 : 0), 5, c(bone))
      b.rect(cx - 3, foot - 11, 7, 6, c(bone))
      for (let j = 0; j < 3; j++) b.hline(cx - 3, foot - 10 + j * 2, 7, c('#8a8678'))
      blob(b, cx, foot - 16, 5, 4.5, bone, 0.4)
      if (dir !== 'up') { b.rect(cx - 3, foot - 17, 2, 2, outline); b.rect(cx + 1, foot - 17, 2, 2, outline); b.hline(cx - 2, foot - 13, 4, c('#8a8678')) }
      b.vline(cx - 5, foot - 11, 5, c(bone)); b.vline(cx + 5, foot - 11 + (f ? 1 : 0), 5, c(bone))
      b.outline(0, 0, W, W, outline)
      break
    }
    case 'ghost': {
      const body = '#d8e8f0'
      b.disc(cx, foot - 13, 7, c(body))
      b.rect(cx - 7, foot - 13, 15, 8, c(body))
      for (let i = 0; i < 15; i++) b.vline(cx - 7 + i, foot - 5, ((i + f * 2) % 4 < 2 ? 2 : 0), c(body))
      b.oval(cx - 2, foot - 16, 2, 2, c('#a8c0d8'))
      if (dir !== 'up') { b.rect(cx - 3, foot - 13, 2, 3, outline); b.rect(cx + 2, foot - 13, 2, 3, outline); b.oval(cx, foot - 8, 2, 1.5, outline) }
      b.outline(0, 0, W, W, c('#3a4a6a'))
      break
    }
    case 'shellback': {
      const flipped = mode === 'flipped'
      if (flipped) {
        blob(b, cx, foot - 6, 8, 5, '#e0d0a0')
        for (const lx of [-6, -2, 2, 6]) b.vline(cx + lx, foot - 14 + (f ? 1 : 0), 4, c('#6a8a3a'))
      } else {
        for (const lx of [-7, 7]) b.rect(cx + lx - 1, foot - 4 + (f && lx > 0 ? -1 : 0), 3, 3, c('#6a8a3a'))
        blob(b, cx, foot - 8, 8, 6, '#3a7a5a')
        for (const [hx, hy] of [[-3, -2], [3, -2], [0, 1]] as const) b.disc(cx + hx, foot - 8 + hy, 2, c('#5aa07a'))
        const hx = dir === 'up' ? 0 : s * 8
        const hy = dir === 'up' ? -13 : dir === 'down' ? -2 : -7
        blob(b, cx + hx, foot + hy, 3, 2.5, '#6a8a3a')
        if (dir !== 'up') b.px(cx + hx + (s || -1), foot + hy - 1, outline)
      }
      break
    }
    case 'mole': {
      if (mode === 'under' || mode === 'hidden') {
        b.oval(cx, foot - 3, 7, 3, c('#7a5a3a'))
        b.oval(cx, foot - 4, 5, 2, c('#9a7a52'))
        break
      }
      b.oval(cx, foot - 3, 8, 3, c('#7a5a3a'))
      blob(b, cx, foot - 9, 6, 6, '#6a5048')
      b.oval(cx, foot - 7, 3, 2, c('#e8a0a0'))
      b.px(cx - 3, foot - 11, outline); b.px(cx + 2, foot - 11, outline)
      for (const sx of [-1, 1]) b.rect(cx + sx * 7 - 1, foot - 8, 3, 3, c('#e8c8b0'))
      break
    }
    case 'wisp': {
      const r = f ? 6 : 5
      b.disc(cx, foot - 12, r + 2, c('#ff8a2a60'))
      b.disc(cx, foot - 12, r, c('#ffb040'))
      b.disc(cx, foot - 13, r - 2, c('#fff0a0'))
      b.px(cx - 2, foot - 13, outline); b.px(cx + 1, foot - 13, outline)
      break
    }
    case 'turret': {
      b.rect(cx - 7, foot - 16, 14, 16, outline)
      b.rect(cx - 6, foot - 15, 12, 14, c('#7a7a8a'))
      b.rect(cx - 6, foot - 15, 12, 3, c('#a8a8b8'))
      b.disc(cx, foot - 8, 3, outline)
      b.disc(cx, foot - 8, 2, c(mode === 'aim' ? '#ff5040' : '#ffd040'))
      break
    }
    case 'blade': {
      for (let a = 0; a < 8; a++) {
        const ang = (a * Math.PI) / 4 + (f ? 0.39 : 0)
        for (let r = 2; r < 9; r++) b.px(cx + Math.cos(ang) * r, foot - 9 + Math.sin(ang) * r, c(r > 6 ? '#e8e8f0' : '#9aa0b0'))
      }
      b.disc(cx, foot - 9, 3, c('#5a6070'))
      b.disc(cx, foot - 9, 1.5, c('#d04040'))
      break
    }
    // ── The masters ──
    case 'mire': {
      const sq = f ? 2 : 0
      blob(b, cx, foot - 13 + sq, 19 + sq, 13 - sq, '#5a6a2a', 0.25)
      for (let k = 0; k < 9; k++) b.disc(cx - 14 + k * 3.5, foot - 4 + ((k * 7) % 3), 2.5, c('#3a4418'))
      for (const [mx, my] of [[-8, -18], [6, -20], [12, -12], [-12, -9]] as const) b.disc(cx + mx, foot + my, 2, c('#7a8a3a'))
      b.rect(cx - 9, foot - 18, 5, 5, c('#ffe060')); b.rect(cx + 4, foot - 18, 5, 5, c('#ffe060'))
      b.rect(cx - 7, foot - 16, 2, 3, outline); b.rect(cx + 6, foot - 16, 2, 3, outline)
      b.oval(cx, foot - 9, 7, 2, outline)
      break
    }
    case 'sentinel': {
      const stone = mode === 'stun' ? '#9a9aa8' : '#7a7a88'
      b.rect(cx - 14, foot - 26, 28, 26, outline)
      b.rect(cx - 13, foot - 25, 26, 24, c(stone))
      b.rect(cx - 13, foot - 25, 26, 4, c(shade(stone, 0.3)))
      for (let j = 0; j < 4; j++) b.hline(cx - 13, foot - 19 + j * 5, 26, c(shade(stone, -0.3)))
      b.rect(cx - 9, foot - 18, 6, 4, c(mode === 'stun' ? '#4a4a5a' : '#40e0ff'))
      b.rect(cx + 3, foot - 18, 6, 4, c(mode === 'stun' ? '#4a4a5a' : '#40e0ff'))
      for (const sx of [-1, 1]) { b.rect(cx + sx * 17 - 3, foot - 20 + (f ? 1 : 0), 6, 12, outline); b.rect(cx + sx * 17 - 2, foot - 19 + (f ? 1 : 0), 4, 10, c(stone)) }
      if (mode === 'wind') b.rect(cx - 6, foot - 9, 12, 3, c('#ff6040'))
      break
    }
    case 'wyrm': {
      if (mode === 'under' || mode === 'sink') {
        for (let k = 0; k < 6; k++) b.disc(cx - 12 + k * 5, foot - 4 + (k % 2), 3, c('#8a6a4a'))
        break
      }
      for (let k = 0; k < 4; k++) blob(b, cx - 12 + k * 5, foot - 6 - k * 2, 5, 4, '#8a6a4a')
      blob(b, cx + 8, foot - 20, 10, 9, mode === 'dazed' ? '#b8946a' : '#9a7a52')
      for (let k = 0; k < 4; k++) b.rect(cx + 2 + k * 3, foot - 29 + (k % 2), 2, 3, c('#d8c8a0'))
      b.oval(cx + 10, foot - 15, 6, 3, outline)
      for (let k = 0; k < 4; k++) b.px(cx + 6 + k * 3, foot - 16, c('#ffffff'))
      if (mode === 'dazed') { b.px(cx + 4, foot - 22, outline); b.px(cx + 12, foot - 22, outline); b.hline(cx + 3, foot - 23, 3, outline) }
      else { b.rect(cx + 3, foot - 23, 3, 3, c('#ff4020')); b.rect(cx + 11, foot - 23, 3, 3, c('#ff4020')) }
      break
    }
    case 'hawk': {
      const up = f ? -4 : 2
      for (const sx of [-1, 1]) {
        for (let k = 0; k < 16; k++) {
          const x = cx + sx * (5 + k)
          const y = foot - 18 + up * (k / 16) - Math.abs(k - 8) / 3
          b.vline(x, y, 6 - k / 4, c(k % 4 === 3 ? '#e8e0d0' : '#7a5a3a'))
        }
      }
      b.outline(0, 0, W, W, outline)
      blob(b, cx, foot - 17, 6, 8, '#8a6a42')
      blob(b, cx, foot - 26, 4.5, 4, '#e8e0d0')
      b.rect(cx - 1, foot - 24, 3, 3, c('#f0b020'))
      b.px(cx - 2, foot - 27, outline); b.px(cx + 2, foot - 27, outline)
      for (const sx of [-2, 2]) b.vline(cx + sx, foot - 9, 3, c('#f0b020'))
      break
    }
    case 'king': {
      const robe = '#2a3a6a'
      b.disc(cx, foot - 12, 12, c('#6a4ad040'))
      b.rect(cx - 9, foot - 22, 18, 18, outline)
      b.rect(cx - 8, foot - 21, 16, 17, c(robe))
      for (let i = 0; i < 16; i++) b.vline(cx - 8 + i, foot - 4, (i + f * 2) % 4 < 2 ? 3 : 1, c(robe))
      b.rect(cx - 8, foot - 21, 16, 3, c('#4a5a9a'))
      blob(b, cx, foot - 26, 6, 6, '#b8d0e0', 0.4)
      b.rect(cx - 4, foot - 27, 3, 2, c(mode === 'stun' ? OUT : '#60ffc0')); b.rect(cx + 2, foot - 27, 3, 2, c(mode === 'stun' ? OUT : '#60ffc0'))
      // The drowned crown, green with sea.
      for (let k = 0; k < 4; k++) b.rect(cx - 6 + k * 4, foot - 35, 2, 4, c('#c8a830'))
      b.rect(cx - 6, foot - 32, 14, 2, c('#a88820'))
      b.px(cx - 4, foot - 33, c('#40c090'))
      for (const sx of [-1, 1]) { b.rect(cx + sx * 11 - 2, foot - 18, 4, 8, outline); b.rect(cx + sx * 11 - 1, foot - 17, 2, 6, c('#b8d0e0')) }
      break
    }
    default:
      blob(b, cx, foot - 7, 6, 6, '#c040c0')
  }
}

// ── The people of the island ────────────────────────────────────────────────

type Person = { skin: string; hair: string; style: 'short' | 'long' | 'bald' | 'bun' | 'hood' | 'cap' | 'veil' | 'hat'; body: string; extra?: 'beard' | 'apron' | 'staff' | 'net' | 'spyglass' | 'spear' | 'pipe'; height?: number }

const PEOPLE: Record<string, Person> = {
  keeper: { skin: '#e8b890', hair: '#e8e8e8', style: 'bald', body: '#3a4a7a', extra: 'beard' },
  gran: { skin: '#e8b890', hair: '#d8d8d8', style: 'bun', body: '#8a5a8a', extra: 'apron' },
  baker: { skin: '#f0c098', hair: '#a85a2a', style: 'bun', body: '#e8e0d0', extra: 'apron' },
  merchant: { skin: '#c89068', hair: '#2a1a10', style: 'cap', body: '#4a8a5a' },
  netmaker: { skin: '#d8a070', hair: '#5a3a1a', style: 'long', body: '#4a6a9a', extra: 'net' },
  miller: { skin: '#e8b890', hair: '#c8a060', style: 'hat', body: '#c8b080', extra: 'beard' },
  sister: { skin: '#f0c8a0', hair: '#2a2a3a', style: 'veil', body: '#2a2a3a' },
  kid: { skin: '#f0c098', hair: '#d8a030', style: 'short', body: '#d85a3a', height: 0.8 },
  fisher: { skin: '#c88a5a', hair: '#3a2a1a', style: 'cap', body: '#3a5a7a', extra: 'beard' },
  angler: { skin: '#d8a070', hair: '#8a8a8a', style: 'hat', body: '#6a7a4a', extra: 'pipe' },
  lookout: { skin: '#e0a878', hair: '#c84a2a', style: 'short', body: '#7a4a3a', extra: 'spyglass' },
  hermit: { skin: '#d8a878', hair: '#9a9a9a', style: 'hood', body: '#6a5a3a', extra: 'staff' },
  watch: { skin: '#e0b088', hair: '#4a3a2a', style: 'cap', body: '#5a5a7a', extra: 'spear' },
  maren: { skin: '#f0c098', hair: '#c88a3a', style: 'long', body: '#2a6a8a' },
  spirit: { skin: '#c0e0f0', hair: '#e0f0ff', style: 'bald', body: '#80b0d8', extra: 'beard' },
}

export function npcSprite(look: string, frame: number): HTMLCanvasElement {
  if (look === 'seal') return drawing(`seal:${frame}`, 22, 18, b => seal(b, frame))
  if (look === 'cat') return drawing(`cat:${frame}`, 16, 14, b => cat(b, frame))
  const p = PEOPLE[look] ?? PEOPLE.keeper!
  return drawing(`npc:${look}:${frame}`, 18, 24, b => person(b, p, frame))
}

function person(b: Buf, p: Person, frame: number) {
  const k = p.height ?? 1
  const cx = 9
  const foot = 23
  const top = foot - Math.round(20 * k)
  const body = p.body
  // Robe or tunic, feet, arms.
  b.rect(cx - 3, foot - 2, 2, 2, c('#3a2a1a')); b.rect(cx + 1, foot - 2, 2, 2, c('#3a2a1a'))
  const bodyTop = top + Math.round(9 * k)
  for (let y = bodyTop; y < foot - 1; y++) {
    const w = 4 + Math.floor((y - bodyTop) / 3)
    b.hline(cx - w, y, w * 2, c(body))
    b.px(cx + w - 1, y, c(shade(body, -0.3)))
  }
  b.hline(cx - 4, bodyTop, 8, c(shade(body, 0.25)))
  if (p.extra === 'apron') b.rect(cx - 3, bodyTop + 3, 6, foot - bodyTop - 4, c('#f4f0e4'))
  const arm = frame ? 1 : 0
  b.rect(cx - 6, bodyTop + 1 + arm, 2, 6, c(shade(body, -0.15)))
  b.rect(cx + 4, bodyTop + 1 - arm, 2, 6, c(shade(body, -0.15)))
  b.px(cx - 6, bodyTop + 7 + arm, c(p.skin)); b.px(cx + 5, bodyTop + 7 - arm, c(p.skin))
  // Head.
  const hy = top + 4
  b.disc(cx, hy, 4, c(p.skin))
  b.px(cx - 2, hy, c(OUT)); b.px(cx + 1, hy, c(OUT))
  b.px(cx - 3, hy + 1, c(shade(p.skin, -0.15)))
  const hair = c(p.hair)
  switch (p.style) {
    case 'short': b.rect(cx - 4, hy - 4, 8, 3, hair); b.px(cx - 4, hy - 1, hair); b.px(cx + 3, hy - 1, hair); break
    case 'long': b.rect(cx - 4, hy - 4, 8, 3, hair); b.rect(cx - 5, hy - 2, 2, 8, hair); b.rect(cx + 3, hy - 2, 2, 8, hair); break
    case 'bun': b.rect(cx - 4, hy - 4, 8, 2, hair); b.disc(cx, hy - 5, 2, hair); break
    case 'bald': b.hline(cx - 4, hy - 1, 2, hair); b.hline(cx + 2, hy - 1, 2, hair); b.px(cx - 1, hy - 4, c('#ffffff80')); break
    case 'hood': b.rect(cx - 5, hy - 5, 10, 4, c(body)); b.rect(cx - 5, hy - 2, 2, 6, c(body)); b.rect(cx + 3, hy - 2, 2, 6, c(body)); break
    case 'cap': b.rect(cx - 4, hy - 5, 8, 3, c(shade(body, -0.2))); b.hline(cx - 5, hy - 2, 10, c(shade(body, -0.4))); break
    case 'veil': b.rect(cx - 5, hy - 5, 10, 3, hair); b.rect(cx - 5, hy - 2, 2, 9, hair); b.rect(cx + 3, hy - 2, 2, 9, hair); b.hline(cx - 3, hy - 3, 6, c('#f0f0f0')); break
    case 'hat': b.rect(cx - 3, hy - 7, 6, 4, c('#8a6a3a')); b.hline(cx - 6, hy - 3, 12, c('#6a4a2a')); break
  }
  if (p.extra === 'beard') { b.rect(cx - 3, hy + 2, 6, 4, hair); b.px(cx, hy + 6, hair) }
  if (p.extra === 'staff') { b.vline(cx + 7, top - 1, foot - top, c('#7a5a3a')); b.disc(cx + 7, top - 1, 1.5, c('#a0e0ff')) }
  if (p.extra === 'spear') { b.vline(cx + 7, top - 3, foot - top + 2, c('#7a5a3a')); b.rect(cx + 6, top - 5, 3, 3, c('#c8c8d0')) }
  if (p.extra === 'net') for (let i = 0; i < 4; i++) b.hline(cx - 7, bodyTop + 2 + i * 2, 3, c('#d8c8a0'))
  if (p.extra === 'spyglass') b.rect(cx + 4, hy, 5, 2, c('#c8a040'))
  if (p.extra === 'pipe') { b.hline(cx + 1, hy + 3, 4, c('#5a3a1a')); b.px(cx + 5, hy + 2, c('#5a3a1a')) }
  b.outline(0, 0, b.w, b.h, c(OUT))
}

function seal(b: Buf, frame: number) {
  b.oval(11, 12, 9, 5, c('#5a6a7a'))
  b.oval(10, 11, 8, 4, c('#7a8a9a'))
  b.disc(16, 8 - frame, 4, c('#7a8a9a'))
  b.px(17, 7 - frame, c(OUT)); b.px(19, 9 - frame, c(OUT))
  b.rect(2, 13, 4, 2, c('#5a6a7a'))
  b.outline(0, 0, 22, 18, c(OUT))
}

function cat(b: Buf, frame: number) {
  b.oval(7, 10, 5, 3, c('#e89a4a'))
  b.disc(11, 7, 3, c('#e89a4a'))
  b.px(9, 4, c('#e89a4a')); b.px(13, 4, c('#e89a4a'))
  b.px(10, 7, c(OUT)); b.px(12, 7, c(OUT))
  for (let i = 0; i < 4; i++) b.px(2 - (frame ? 1 : 0) + Math.round(Math.sin(i) * 1), 9 - i, c('#e89a4a'))
  b.hline(4, 9, 5, c('#c8783a'))
  b.outline(0, 0, 16, 14, c(OUT))
}

// ── Things: items, keys, hearts ─────────────────────────────────────────────

const FLAMES: Record<string, [string, string]> = { ember: ['#ff6a2a', '#ffd040'], tide: ['#2a8aff', '#a0e8ff'], stone: ['#3ab04a', '#c0f080'], gale: ['#d0d8ff', '#ffffff'] }

export function iconSprite(id: string): HTMLCanvasElement {
  return drawing(`icon:${id}`, 14, 14, b => icon(b, id))
}

function icon(b: Buf, id: string) {
  const metal = c('#c8d0d8')
  const metalDark = c('#6a7480')
  const wood = c('#9a6a3a')
  const gold = c('#f0c030')
  switch (id) {
    case 'sword':
      for (let i = 0; i < 9; i++) { b.px(3 + i, 10 - i, metal); b.px(4 + i, 10 - i, metalDark) }
      b.rect(2, 9, 4, 2, gold); b.rect(3, 8, 2, 4, gold); b.px(1, 12, wood); b.px(2, 11, wood)
      break
    case 'shield':
      b.rect(3, 2, 8, 7, c('#3a5aa0')); b.oval(7, 8, 4, 4, c('#3a5aa0'))
      b.rect(6, 3, 2, 8, c('#e8d070')); b.rect(4, 5, 6, 2, c('#e8d070'))
      break
    case 'lantern':
      b.rect(5, 1, 4, 2, metalDark); b.rect(4, 3, 6, 8, metalDark); b.rect(5, 4, 4, 6, c('#ffd040')); b.rect(6, 5, 2, 3, c('#ff8a2a')); b.rect(4, 11, 6, 2, metalDark)
      break
    case 'boomerang':
      for (let i = 0; i < 8; i++) { b.rect(2 + i, 3 + Math.round(i * 0.2), 2, 2, wood); b.rect(3 + Math.round(i * 0.1), 3 + i, 2, 2, wood) }
      b.px(3, 3, gold)
      break
    case 'bombs':
      b.disc(7, 8, 5, c('#2a2a4a')); b.disc(5, 6, 1.5, c('#8a8ac0')); b.rect(7, 1, 2, 3, c('#c8a060')); b.px(9, 0, c('#ff8a2a'))
      break
    case 'hook':
      b.rect(2, 9, 5, 4, c('#7a5a3a')); for (let i = 0; i < 7; i++) b.px(6 + i, 9 - i, metalDark)
      b.rect(10, 1, 3, 2, metal); b.px(12, 3, metal); b.px(9, 2, metal)
      break
    case 'glove':
      b.rect(3, 5, 8, 7, c('#c87a3a')); for (let i = 0; i < 4; i++) b.rect(3 + i * 2, 2, 2, 4, c('#c87a3a')); b.rect(10, 6, 2, 3, c('#c87a3a')); b.hline(3, 10, 8, c('#8a4a1a'))
      break
    case 'flippers':
      b.oval(4, 7, 3, 5, c('#3aa0b0')); b.oval(10, 7, 3, 5, c('#3aa0b0')); b.vline(4, 4, 6, c('#2a7080')); b.vline(10, 4, 6, c('#2a7080'))
      break
    case 'key':
      b.disc(4, 4, 3, gold); b.px(4, 4, c('#8a6010')); b.rect(6, 4, 7, 2, gold); b.rect(10, 6, 2, 3, gold); b.rect(12, 6, 1, 2, gold)
      break
    case 'bosskey':
      b.disc(4, 5, 4, c('#c850e0')); b.disc(4, 5, 1.5, gold); b.rect(7, 4, 7, 3, c('#c850e0')); b.rect(10, 7, 2, 4, c('#c850e0')); b.rect(12, 7, 2, 3, c('#c850e0'))
      break
    case 'map':
      b.rect(1, 2, 12, 10, c('#e8d8a8')); b.vline(5, 2, 10, c('#b8a070')); b.vline(9, 2, 10, c('#b8a070')); b.rect(6, 5, 2, 2, c('#d04030'))
      break
    case 'compass':
      b.disc(7, 7, 6, gold); b.disc(7, 7, 4.5, c('#f0f0e8')); b.vline(7, 3, 4, c('#d04030')); b.vline(7, 7, 4, c('#3a3a4a'))
      break
    case 'heart': case 'container':
      b.disc(4.5, 5, 3, c('#e83a4a')); b.disc(9.5, 5, 3, c('#e83a4a')); for (let j = 0; j < 6; j++) b.hline(2 + j, 6 + j, 10 - j * 2, c('#e83a4a')); b.px(4, 4, c('#ffa0a8'))
      break
    case 'piece':
      b.disc(4.5, 5, 3, c('#e83a4a')); for (let j = 0; j < 6; j++) b.hline(2 + j, 6 + j, Math.max(0, 5 - j), c('#e83a4a')); b.vline(7, 2, 11, c('#ffffff'))
      break
    case 'shells': case 'shells20':
      for (const [x, y] of [[4, 6], [9, 8]] as const) { b.oval(x, y, 3, 3, c('#f0a0b0')); b.vline(x, y - 3, 6, c('#c86a80')) }
      break
    default: {
      const [base, light] = FLAMES[id] ?? ['#ff6a2a', '#ffd040']
      b.oval(7, 9, 5, 4, c(base)); b.disc(7, 6, 3, c(base)); b.px(7, 2, c(base)); b.oval(7, 9, 3, 2, c(light)); b.px(7, 6, c(light))
    }
  }
  b.outline(0, 0, 14, 14, c(OUT))
}

export const flameColors = (id: string) => FLAMES[id] ?? FLAMES.ember!
