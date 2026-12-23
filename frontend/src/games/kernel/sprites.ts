import type { Dir } from '../quest/engine'
import { ball, chibi, recolorOutline, type Chibi } from '../quest/chibi'
import { Buf, drawing, rgb, shade } from '../quest/paint'

/**
 * Kernel Quest's programs and processes. Echo, the recovery program in the white helmet with the
 * cyan visor, is drawn pixel by pixel; the foes (bugs, spam, worms, viruses, glitches…), the four
 * masters and the Grid's people are built from shapes painted pixel-exact and outlined, so each can
 * turn, blink, wind up and be struck in white.
 */
const OUT = '#060a14'
/** Echo, the recovery program: a white helmet with a cyan visor, a navy suit with lit seams. */
const ECHO: Chibi = { skin: '#e8f0ff', hat: 'helm', hatColor: '#e8f0ff', hatTrim: '#30e0ff', visor: '#30e0ff', top: '#2a3a5c', trim: '#30e0ff', legs: '#1a2442', shoes: '#121a2c', size: 'hero', pale: true }

export function heroSprite(dir: Dir, frame: number, flash = false): HTMLCanvasElement {
  return chibi('k:echo', ECHO, { dir, frame, flash }, OUT)
}

export function heroSwim(dir: Dir): HTMLCanvasElement {
  return chibi('k:echo', ECHO, { dir, frame: 0, swim: true }, OUT)
}

// ── Shapes ──────────────────────────────────────────────────────────────────

const c = rgb
const outline = c(OUT)

function blob(b: Buf, cx: number, cy: number, rx: number, ry: number, base: string, light = 0.3) {
  b.oval(cx, cy, rx + 1, ry + 1, outline)
  ball(b, cx, cy, rx, ry, base)
  if (light > 0.4) b.px(cx - rx * 0.45, cy - ry * 0.55, c('#ffffff'))
}

/** A box with an outline, a lit top and a dark bottom. */
function box(b: Buf, x: number, y: number, w: number, h: number, base: string) {
  b.rect(x - 1, y - 1, w + 2, h + 2, outline)
  b.rect(x, y, w, h, c(base))
  b.hline(x, y, w, c(shade(base, 0.35)))
  b.hline(x, y + h - 1, w, c(shade(base, -0.35)))
}

function whiten(b: Buf) {
  const white = c('#ffffff')
  for (let i = 0; i < b.data.length; i++) if (b.data[i] && b.data[i] !== outline) b.data[i] = white
}

function eyes(b: Buf, x: number, y: number, gap: number, color = '#ffffff', pupil = OUT) {
  for (const ex of [x, x + gap]) {
    b.rect(ex, y, 2, 2, c(color))
    b.px(ex, y + 1, c(pupil))
  }
}

const side = (dir: Dir) => (dir === 'left' ? -1 : dir === 'right' ? 1 : 0)

export type FoeLook = { kind: string; frame: number; dir: Dir; flash: boolean; mode: string; hp: number; max: number }
const BIG = ['overflow', 'crawler', 'rootkit', 'null', 'trojan']

export function foeSprite(f: FoeLook): HTMLCanvasElement {
  const size = BIG.includes(f.kind) ? 48 : 26
  const dir: Dir = f.dir === 'left' ? 'right' : f.dir
  const canvas = drawing(`k:${f.kind}:${f.frame}:${dir}:${f.flash}:${f.mode}`, size, size, b => {
    paintFoe(b, f.kind, f.frame, dir, f.mode)
    if (f.flash) whiten(b)
    else recolorOutline(b, outline)
  })
  if (f.dir !== 'left') return canvas
  return drawing(`k:${f.kind}:${f.frame}:left:${f.flash}:${f.mode}`, size, size, b => {
    const data = canvas.getContext('2d')!.getImageData(0, 0, size, size)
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
    case 'bug': {
      // A beetle of bad code: a green shell split down the middle, six legs, feelers.
      for (const lx of [-5, 0, 5]) for (const sx of [-1, 1]) b.hline(cx + sx * 6 - (sx < 0 ? 2 : 0), foot - 6 + lx / 3 + (f && lx === 0 ? 1 : 0), 3, outline)
      blob(b, cx, foot - 7, 6, 5, '#48c060', 0.5)
      b.vline(cx, foot - 12, 10, outline)
      blob(b, cx, foot - 13, 3, 2, '#2a6a3a')
      b.px(cx - 3, foot - 17, outline); b.px(cx + 3, foot - 17, outline); b.px(cx - 2, foot - 16, outline); b.px(cx + 2, foot - 16, outline)
      b.px(cx - 1, foot - 13, c('#ff4040')); b.px(cx + 1, foot - 13, c('#ff4040'))
      break
    }
    case 'spam': {
      // An envelope on little wings, its flap flapping.
      const flap = f ? 3 : 0
      for (const sx of [-1, 1]) { b.oval(cx + sx * 9, foot - 13 - flap, 4, 3 - flap / 2, outline); b.oval(cx + sx * 9, foot - 13 - flap, 3, 2, c('#f0f0ff')) }
      box(b, cx - 7, foot - 17, 14, 10, '#f0e8c8')
      for (let i = 0; i < 7; i++) { b.px(cx - 7 + i, foot - 17 + i, c('#c8b880')); b.px(cx + 6 - i, foot - 17 + i, c('#c8b880')) }
      b.rect(cx - 1, foot - 12, 3, 3, c('#e03a3a'))
      break
    }
    case 'worm': {
      // A worm of segments, its head lowered when it charges, armoured at the front.
      const segs = 4
      const v = dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : [1, 0]
      for (let k = segs - 1; k >= 0; k--) {
        const sx = cx - v[0]! * (k * 4 - 4) + (v[0] ? 0 : Math.sin(k + f) * 2)
        const sy = foot - 7 - v[1]! * (k * 3 - 3)
        blob(b, sx, sy, k === 0 ? 5 : 4, k === 0 ? 5 : 4, k === 0 ? '#c87a3a' : '#a85a8a')
      }
      const hx = cx + v[0]! * 4
      const hy = foot - 7 + v[1]! * 3
      if (dir !== 'up') eyes(b, hx - 3, hy - 2, 4, mode === 'wind' || mode === 'charge' ? '#ff4040' : '#ffffff')
      b.hline(hx - 4, hy - 5, 9, c('#e0e0f0'))
      break
    }
    case 'watcher': {
      // A camera on a pole: its lens points where it shoots.
      b.vline(cx, foot - 6, 6, outline); b.vline(cx + 1, foot - 6, 6, c('#5a6a7a'))
      box(b, cx - 7, foot - 16, 14, 10, '#5a6a7a')
      const lx = cx + (dir === 'up' ? 0 : s * 5)
      const ly = foot - 11 + (dir === 'up' ? -3 : dir === 'down' ? 1 : 0)
      b.disc(lx, ly, 3.5, outline)
      b.disc(lx, ly, 2.5, c(mode === 'aim' ? '#ff4040' : '#40d0ff'))
      b.px(lx - 1, ly - 1, c('#ffffff'))
      break
    }
    case 'virus': case 'trojan': {
      // A spiked process in a shell; it holds a firewall shard before it. The trojan is a horse of it.
      const big = kind === 'trojan'
      const k = big ? 1.5 : 1
      const body = big ? '#6a4a2a' : '#a03a6a'
      b.rect(cx - 4 * k, foot - 4 * k, 3 * k, 4 * k, c(shade(body, -0.4)))
      b.rect(cx + 1 * k, foot - 4 * k + (f ? -1 : 0), 3 * k, 4 * k, c(shade(body, -0.4)))
      blob(b, cx, foot - 10 * k, 6 * k, 6 * k, body)
      for (let a = 0; a < 8; a++) {
        const ang = (a * Math.PI) / 4
        b.rect(cx + Math.cos(ang) * 7 * k - 1, foot - 10 * k + Math.sin(ang) * 7 * k - 1, 2, 2, c(shade(body, 0.4)))
      }
      if (big) { for (let i = 0; i < 5; i++) b.rect(cx - 4 + i * 2, foot - 21 * k + (i % 2), 2, 4, c('#c8a060')) }
      if (dir !== 'up') eyes(b, cx - 3 * k + s * 2, foot - 12 * k, 4 * k, '#ffe040')
      if (dir !== 'up') {
        const sx = dir === 'down' ? cx : cx + 7 * k
        const sy = foot - 9 * k
        const w = (dir === 'down' ? 8 : 4) * k
        b.rect(sx - w / 2 - 1, sy - 5 * k - 1, w + 2, 10 * k + 2, outline)
        b.rect(sx - w / 2, sy - 5 * k, w, 10 * k, c('#3a6ab0'))
        b.hline(sx - w / 2, sy - 5 * k, w, c('#80c0ff'))
        b.rect(sx - 1, sy - 2 * k, 2, 4 * k, c('#e0f0ff'))
      }
      if (mode === 'lunge' || mode === 'wind') {
        const v = dir === 'up' ? [0, -1] : dir === 'down' ? [0, 1] : [1, 0]
        for (let i = 4; i < 12 * k; i++) b.px(cx + v[0]! * i - 4 * (v[1] ? 1 : 0), foot - 9 * k + v[1]! * i, c('#ff80c0'))
      }
      break
    }
    case 'spider': {
      // A web crawler: a round body on eight jointed legs; it spits packets from afar.
      for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) {
        const y0 = foot - 10 + k * 2
        b.hline(cx + sx * 4 - (sx < 0 ? 4 : 0), y0 - 2, 4, outline)
        b.vline(cx + sx * 8, y0 - 2 + (f && k % 2 ? 1 : 0), 4, outline)
      }
      blob(b, cx, foot - 9, 5, 4, '#4a4a6a')
      blob(b, cx, foot - 14, 3, 3, '#3a3a5a')
      if (dir !== 'up') { b.px(cx - 2, foot - 15, c('#ff4040')); b.px(cx + 1, foot - 15, c('#ff4040')); b.px(cx - 1, foot - 13, c('#ff4040')); b.px(cx, foot - 13, c('#ff4040')) }
      if (mode === 'draw') b.disc(cx, foot - 9, 1.5, c('#80ff80'))
      break
    }
    case 'zombie': {
      // A zombie process: a grey figure in a tattered gown, arms out, a broken status light.
      b.rect(cx - 3, foot - 4, 2, 4, c('#5a6a5a')); b.rect(cx + 1, foot - 4 + (f ? -1 : 0), 2, 4, c('#5a6a5a'))
      box(b, cx - 4, foot - 12, 8, 8, '#7a8a7a')
      for (let i = 0; i < 4; i++) b.px(cx - 4 + i * 2, foot - 5, c('#4a5a4a'))
      blob(b, cx, foot - 16, 4, 4, '#9aa89a', 0.4)
      if (dir !== 'up') { b.rect(cx - 3, foot - 17, 2, 2, outline); b.rect(cx + 1, foot - 17, 2, 2, outline); b.hline(cx - 2, foot - 14, 4, outline) }
      const reach = dir === 'up' ? -1 : 1
      b.hline(cx - 7, foot - 11 + reach, 3, c('#9aa89a')); b.hline(cx + 4, foot - 11 + reach + (f ? 1 : 0), 3, c('#9aa89a'))
      b.px(cx, foot - 21, c(f ? '#ff4040' : '#5a1a1a'))
      b.outline(0, 0, W, W, outline)
      break
    }
    case 'glitch': {
      // A glitch: a ghost of torn pixels that comes and goes; only a beam of light holds it.
      const body = '#c040ff'
      for (let j = 0; j < 14; j++) {
        const off = ((j * 7 + f * 3) % 5) - 2
        const w = j < 3 ? 6 + j * 2 : 12 - (j > 11 ? (j - 11) * 2 : 0)
        b.hline(cx - w / 2 + off, foot - 18 + j, w, c(j % 3 === 0 ? '#40f0ff' : body))
      }
      if (dir !== 'up') { b.rect(cx - 3, foot - 13, 2, 3, c('#ffffff')); b.rect(cx + 2, foot - 13, 2, 3, c('#ffffff')) }
      b.outline(0, 0, W, W, c('#2a0a4a'))
      break
    }
    case 'locker': {
      // A padlock that walks: flip it on its back (a blow on its lock) to strike its underside.
      if (mode === 'flipped') {
        box(b, cx - 7, foot - 9, 14, 7, '#c8a040')
        for (const lx of [-5, 4]) b.vline(cx + lx, foot - 13 + (f ? 1 : 0), 4, c('#5a5a6a'))
        b.disc(cx, foot - 6, 1.5, outline)
        break
      }
      for (const lx of [-5, 4]) b.rect(cx + lx, foot - 3 + (f && lx > 0 ? -1 : 0), 2, 3, c('#5a5a6a'))
      b.rect(cx - 5, foot - 20, 10, 2, outline); b.rect(cx - 5, foot - 20, 2, 7, outline); b.rect(cx + 3, foot - 20, 2, 7, outline)
      b.rect(cx - 4, foot - 19, 8, 1, c('#c8d0d8')); b.rect(cx - 4, foot - 19, 1, 6, c('#c8d0d8')); b.rect(cx + 3, foot - 19, 1, 6, c('#c8d0d8'))
      box(b, cx - 7, foot - 13, 14, 10, '#c8a040')
      if (dir !== 'up') { b.disc(cx, foot - 9, 1.5, outline); b.vline(cx, foot - 8, 3, outline) }
      break
    }
    case 'spark': {
      // A spark of stray current that hides and flares.
      const r = f ? 6 : 5
      b.disc(cx, foot - 12, r + 2, c('#40c0ff50'))
      b.disc(cx, foot - 12, r, c('#40a0ff'))
      b.disc(cx, foot - 13, r - 2, c('#e0ffff'))
      for (let a = 0; a < 4; a++) { const ang = a * Math.PI / 2 + f * 0.7; b.px(cx + Math.cos(ang) * (r + 3), foot - 12 + Math.sin(ang) * (r + 3), c('#ffffff')) }
      break
    }
    case 'turret': {
      box(b, cx - 7, foot - 16, 14, 15, '#3a4656')
      b.rect(cx - 5, foot - 13, 10, 2, c('#1a2028'))
      b.disc(cx, foot - 7, 3, outline)
      b.disc(cx, foot - 7, 2, c(mode === 'aim' ? '#ff4040' : '#40ff90'))
      break
    }
    case 'blade': {
      // A cooling fan run wild: spinning blades on a red hub.
      for (let a = 0; a < 6; a++) {
        const ang = (a * Math.PI) / 3 + (f ? 0.5 : 0)
        for (let r = 2; r < 9; r++) b.px(cx + Math.cos(ang) * r + Math.sin(ang) * (r > 5 ? 1 : 0), foot - 9 + Math.sin(ang) * r, c(r > 6 ? '#e0f0ff' : '#7a8aa0'))
      }
      b.disc(cx, foot - 9, 3, c('#2a3040'))
      b.disc(cx, foot - 9, 1.5, c('#ff4040'))
      break
    }
    // ── The masters ──
    case 'overflow': {
      // Overflow: a stack of memory blocks piled too high, a face on the top one; the ping stuns it.
      const stun = mode === 'stun'
      for (let k = 0; k < 4; k++) {
        const w = 26 - k * 3
        const lean = Math.round(Math.sin(k + f) * (stun ? 0 : 1.5))
        box(b, cx - w / 2 + lean, foot - 8 - k * 8, w, 7, ['#2a8a7a', '#3aa08a', '#4ab89a', '#5ad0aa'][k]!)
        for (let i = 2; i < w - 2; i += 4) b.px(cx - w / 2 + lean + i, foot - 5 - k * 8, c(stun ? '#3a4a4a' : '#a0fff0'))
      }
      b.rect(cx - 7, foot - 30, 5, 3, c(stun ? '#2a3a3a' : '#ffffff')); b.rect(cx + 2, foot - 30, 5, 3, c(stun ? '#2a3a3a' : '#ffffff'))
      if (!stun) { b.px(cx - 5, foot - 29, outline); b.px(cx + 4, foot - 29, outline) }
      if (mode === 'wind') b.rect(cx - 6, foot - 13, 12, 3, c('#ff6040'))
      for (const sx of [-1, 1]) box(b, cx + sx * 17 - 3, foot - 22 + (f ? 1 : 0), 6, 10, '#2a8a7a')
      break
    }
    case 'crawler': {
      // The Crawler: an indexing worm of the Archive that dives under the floor; a fork bomb dazes it.
      if (mode === 'under' || mode === 'sink') {
        for (let k = 0; k < 6; k++) b.disc(cx - 12 + k * 5, foot - 4 + (k % 2), 3, c('#6a5aa0'))
        break
      }
      for (let k = 0; k < 4; k++) blob(b, cx - 12 + k * 5, foot - 6 - k * 2, 5, 4, k % 2 ? '#5a4a90' : '#7a6ab8')
      blob(b, cx + 8, foot - 20, 10, 9, mode === 'dazed' ? '#a89ad8' : '#8a7ac8')
      for (let k = 0; k < 4; k++) b.rect(cx + 2 + k * 3, foot - 29 + (k % 2), 2, 3, c('#e0d8ff'))
      b.oval(cx + 10, foot - 15, 6, 3, outline)
      for (let k = 0; k < 4; k++) b.px(cx + 6 + k * 3, foot - 16, c('#c0ffe0'))
      if (mode === 'dazed') { b.hline(cx + 3, foot - 23, 3, outline); b.hline(cx + 11, foot - 23, 3, outline) }
      else { b.rect(cx + 3, foot - 23, 3, 3, c('#40ffc0')); b.rect(cx + 11, foot - 23, 3, 3, c('#40ffc0')) }
      break
    }
    case 'rootkit': {
      // Rootkit: a hooded thing on wings of code that swoops; the pointer pulls it down.
      const up = f ? -4 : 2
      for (const sx of [-1, 1]) for (let k = 0; k < 16; k++) {
        const x = cx + sx * (5 + k)
        const y = foot - 18 + up * (k / 16) - Math.abs(k - 8) / 3
        b.vline(x, y, 6 - k / 4, c(k % 3 === 2 ? '#ff6a30' : '#3a2a2a'))
      }
      b.outline(0, 0, W, W, outline)
      blob(b, cx, foot - 17, 6, 8, '#2a1e1e')
      blob(b, cx, foot - 26, 5, 4.5, '#3a2424')
      b.rect(cx - 3, foot - 27, 2, 2, c('#ff4020')); b.rect(cx + 2, foot - 27, 2, 2, c('#ff4020'))
      for (const sx of [-2, 2]) b.vline(cx + sx, foot - 9, 3, c('#ff8a30'))
      break
    }
    case 'null': {
      // Null: a figure of nothing, edged with white, a ring of zeroes for a crown.
      b.disc(cx, foot - 12, 12, c('#ffffff18'))
      b.rect(cx - 9, foot - 22, 18, 18, c('#c0c8ff'))
      b.rect(cx - 8, foot - 21, 16, 17, c('#000000'))
      for (let i = 0; i < 16; i++) b.vline(cx - 8 + i, foot - 4, (i + f * 2) % 4 < 2 ? 3 : 1, c('#000000'))
      b.disc(cx, foot - 26, 7, c('#c0c8ff'))
      b.disc(cx, foot - 26, 6, c('#000000'))
      b.rect(cx - 4, foot - 27, 3, 2, c(mode === 'stun' ? '#404040' : '#ffffff')); b.rect(cx + 2, foot - 27, 3, 2, c(mode === 'stun' ? '#404040' : '#ffffff'))
      for (let k = 0; k < 5; k++) { const x = cx - 8 + k * 4; b.oval(x, foot - 35, 1.5, 2, c('#ffffff')); b.px(x, foot - 35, c('#000000')) }
      for (const sx of [-1, 1]) { b.rect(cx + sx * 11 - 2, foot - 18, 4, 8, c('#c0c8ff')); b.rect(cx + sx * 11 - 1, foot - 17, 2, 6, c('#000000')) }
      break
    }
    default:
      blob(b, cx, foot - 7, 6, 6, '#c040c0')
  }
}

// ── The Grid's people ───────────────────────────────────────────────────────

const PEOPLE: Record<string, Chibi> = {
  sudo: { skin: '#e0e8ff', hair: '#e8e8ff', hat: 'hood', hatColor: '#6a4ab0', hatTrim: '#ffd040', top: '#6a4ab0', trim: '#ffd040', robe: true, beard: '#eef0ff', size: 'tall', pale: true, eyes: '#6a4ab0' },
  archivist: { skin: '#f0e0c0', hair: '#8a7aa8', hairStyle: 'bun', top: '#3a5a8a', trim: '#c0a0ff', robe: true, glasses: true, held: 'scroll', size: 'adult' },
  vendor: { skin: '#40ff90', hat: 'crt', hatColor: '#6a7484', top: '#2a3a4a', trim: '#ff50c8', held: 'cart', heldColor: '#ff50c8', size: 'adult' },
  cron: { skin: '#e8e8e8', hair: '#9a9aa8', hairStyle: 'short', hat: 'cap', hatColor: '#4a4a5a', hatTrim: '#ffc040', top: '#5a5a6a', trim: '#ffc040', held: 'clock', size: 'adult', pale: true },
  fork: { skin: '#e0f0ff', hair: '#ff9a40', hairStyle: 'spiky', hat: 'antenna', hatTrim: '#ff8a50', top: '#d8603a', trim: '#ffffff', legs: '#3a3a5a', size: 'kid' },
  kilo: { skin: '#c8d0d8', hair: '#5a5a6a', hairStyle: 'short', hat: 'helm', hatColor: '#8a98a8', hatTrim: '#ffd040', top: '#7a6a3a', trim: '#3a3a2a', held: 'wrench', size: 'tall', pale: true },
  defrag: { skin: '#e0e8f0', hair: '#a0ffff', hairStyle: 'long', top: '#3a8a8a', trim: '#a0ffff', robe: true, held: 'staff', heldColor: '#a0ffff', size: 'adult', pale: true },
  porter: { skin: '#e0e0e0', hair: '#4a4a5a', hairStyle: 'short', hat: 'helm', hatColor: '#8a98a8', hatTrim: '#e04040', top: '#5a6a8a', trim: '#e04040', size: 'adult', pale: true },
}

/** A program of the Grid (or the lost mouse) in [frame] (0 standing, 1–4 walking, 5 breathing), facing [dir]. */
export function npcSprite(look: string, frame: number, dir: Dir = 'down'): HTMLCanvasElement {
  if (look === 'mouse') return drawing(`k:mouse:${frame % 2}`, 16, 14, b => mouse(b, frame % 2))
  const p = PEOPLE[look] ?? PEOPLE.porter!
  return chibi(`k:${look}`, p, { dir, frame }, OUT)
}

function mouse(b: Buf, frame: number) {
  // A lost pointer device that squeaks: a little mouse with a cable for a tail.
  b.oval(8, 9, 5, 3.5, c('#d8dce4'))
  b.vline(8, 6, 3, c('#8a909c'))
  b.rect(10, 7, 2, 2, c('#40c0ff'))
  for (let i = 0; i < 5; i++) b.px(3 - i * 0.6, 9 + Math.round(Math.sin(i + frame) * 1.5), c('#8a909c'))
  b.outline(0, 0, 16, 14, c(OUT))
}

// ── Things: tools, keys, cells ──────────────────────────────────────────────

const CHIP_COLORS: Record<string, [string, string]> = { kernel: ['#e0f0ff', '#ffffff'], logic: ['#30e0ff', '#c0f8ff'], memory: ['#b070ff', '#e8d0ff'], power: ['#ff8a30', '#ffe0a0'] }

export function iconSprite(id: string): HTMLCanvasElement {
  return drawing(`k:icon:${id}`, 14, 14, b => icon(b, id))
}

function icon(b: Buf, id: string) {
  const metal = c('#c8d4e0')
  const metalDark = c('#5a6472')
  const cyan = c('#30e0ff')
  switch (id) {
    case 'blade':
      for (let i = 0; i < 9; i++) { b.px(3 + i, 10 - i, c('#c0f8ff')); b.px(4 + i, 10 - i, cyan) }
      b.rect(2, 9, 4, 2, metalDark); b.rect(3, 8, 2, 4, metalDark); b.px(1, 12, metal); b.px(2, 11, metal)
      break
    case 'checksum':
      // A shield of hexagons.
      b.rect(3, 2, 8, 7, c('#2a5a8a')); b.oval(7, 8, 4, 4, c('#2a5a8a'))
      b.rect(5, 4, 4, 4, cyan); b.rect(6, 5, 2, 2, c('#2a5a8a')); b.px(7, 10, cyan)
      break
    case 'ping':
      b.disc(7, 7, 2, cyan)
      for (const r of [4, 6]) for (let a = -0.9; a <= 0.9; a += 0.15) { b.px(7 + Math.cos(a) * r, 7 + Math.sin(a) * r, cyan); b.px(7 - Math.cos(a) * r, 7 + Math.sin(a) * r, cyan) }
      break
    case 'bombs':
      b.rect(2, 4, 10, 9, c('#2a2a3a')); b.rect(3, 5, 8, 7, c('#e04040')); b.hline(3, 5, 8, c('#ff9090'))
      b.rect(5, 1, 4, 3, metalDark); b.px(6, 7, c('#ffffff')); b.px(8, 9, c('#ffffff')); b.px(4, 9, c('#ffffff'))
      break
    case 'pointer':
      // An arrow cursor on a cable.
      for (let j = 0; j < 9; j++) b.hline(3, 1 + j, Math.min(j + 1, 6), c('#ffffff'))
      b.rect(6, 8, 2, 4, c('#ffffff')); b.vline(3, 1, 10, c('#9aa8b8'))
      b.hline(7, 12, 5, cyan)
      break
    case 'grip':
      b.rect(3, 5, 8, 7, c('#e0a020')); for (let i = 0; i < 4; i++) b.rect(3 + i * 2, 2, 2, 4, c('#e0a020')); b.rect(10, 6, 2, 3, c('#e0a020')); b.hline(3, 9, 8, c('#8a5a10'))
      b.rect(5, 7, 4, 2, cyan)
      break
    case 'codec':
      b.rect(2, 3, 10, 8, metalDark); b.rect(3, 4, 8, 6, c('#1a4a6a'))
      for (let i = 0; i < 8; i++) b.px(3 + i, 7 + Math.round(Math.sin(i) * 2), cyan)
      break
    case 'key':
      b.disc(4, 4, 3, cyan); b.px(4, 4, c('#0a4a5a')); b.rect(6, 4, 7, 2, cyan); b.rect(10, 6, 2, 3, cyan); b.rect(12, 6, 1, 2, cyan)
      break
    case 'bosskey':
      b.disc(4, 5, 4, c('#c850e0')); b.disc(4, 5, 1.5, c('#ffd040')); b.rect(7, 4, 7, 3, c('#c850e0')); b.rect(10, 7, 2, 4, c('#c850e0')); b.rect(12, 7, 2, 3, c('#c850e0'))
      break
    case 'map':
      b.rect(1, 2, 12, 10, c('#1a3a5a')); for (let k = 3; k < 12; k += 3) { b.hline(2, k, 10, c('#2a6a9a')); b.vline(k, 3, 8, c('#2a6a9a')) }
      b.rect(6, 5, 2, 2, c('#ff4040'))
      break
    case 'compass':
      b.disc(7, 7, 6, metalDark); b.disc(7, 7, 4.5, c('#0a2030')); b.vline(7, 3, 4, c('#ff4040')); b.vline(7, 7, 4, cyan)
      break
    case 'heart': case 'container':
      // A cell of integrity: a battery with a green charge.
      b.rect(2, 3, 10, 9, metalDark); b.rect(12, 6, 1, 3, metalDark); b.rect(3, 4, 8, 7, c('#2aff8a')); b.rect(3, 4, 8, 2, c('#a0ffc8'))
      break
    case 'piece':
      b.rect(2, 3, 10, 9, metalDark); b.rect(12, 6, 1, 3, metalDark); b.rect(3, 4, 3, 7, c('#2aff8a'))
      break
    case 'shells': case 'shells20':
      // Bits: two coins with a 1 and a 0 on them.
      for (const [x, y] of [[4, 6], [9, 8]] as const) { b.disc(x, y, 3.5, c('#ffd040')); b.disc(x, y, 2.5, c('#e8a820')); b.vline(x, y - 1, 3, c('#fff0a0')) }
      break
    case 'kernel':
      // The whole Kernel: one die, its three cores side by side.
      for (let k = 3; k < 12; k += 2) { b.px(k, 1, metal); b.px(k, 12, metal); b.px(1, k, metal); b.px(12, k, metal) }
      b.rect(2, 2, 10, 10, c('#1a1e26'))
      b.rect(3, 4, 2, 6, c('#30e0ff')); b.rect(6, 4, 2, 6, c('#b070ff')); b.rect(9, 4, 2, 6, c('#ff8a30'))
      b.hline(3, 3, 8, c('#e0f0ff'))
      break
    default: {
      // A chip: a square die with legs, in its core's colour.
      const [base, light] = CHIP_COLORS[id] ?? CHIP_COLORS.logic!
      for (let k = 3; k < 12; k += 2) { b.px(k, 1, metal); b.px(k, 12, metal); b.px(1, k, metal); b.px(12, k, metal) }
      b.rect(2, 2, 10, 10, c('#1a1e26'))
      b.rect(4, 4, 6, 6, c(base)); b.rect(5, 5, 2, 2, c(light))
    }
  }
  b.outline(0, 0, 14, 14, c(OUT))
}

export const chipColors = (id: string) => CHIP_COLORS[id] ?? CHIP_COLORS.logic!
