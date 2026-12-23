import type { FoeLook } from './data'
import { volumize } from './shading'
import type { Dir, LookId } from './world'

/**
 * Wellsong's pixel art, made in code: people built from a head, hair, a body, arms and legs in their
 * own colours, creatures and foes from shaded round shapes; every sprite gets a dark outline. Each
 * is baked once into a small canvas and stamped.
 */

type Grid = (string | undefined)[][]

function makeGrid(w: number, h: number): Grid {
  return Array.from({ length: h }, () => Array.from({ length: w }, () => undefined))
}

function set(g: Grid, x: number, y: number, color: string | undefined) {
  if (y >= 0 && y < g.length && x >= 0 && x < g[0]!.length) g[y]![x] = color
}

function rect(g: Grid, x: number, y: number, w: number, h: number, color: string) {
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) set(g, x + i, y + j, color)
}

/** A dark line round everything drawn, as the old handhelds had it. */
function outline(g: Grid, color: string) {
  const h = g.length
  const w = g[0]!.length
  const out = g.map(row => [...row])
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (g[y]![x]) continue
    if (g[y - 1]?.[x] || g[y + 1]?.[x] || g[y]![x - 1] || g[y]![x + 1]) out[y]![x] = color
  }
  return out
}

function toCanvas(g: Grid, mirror = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const w = g[0]!.length
  canvas.width = w
  canvas.height = g.length
  const c = canvas.getContext('2d')
  if (!c) return canvas
  g.forEach((row, y) => row.forEach((color, x) => {
    if (!color) return
    c.fillStyle = color
    c.fillRect(mirror ? w - 1 - x : x, y, 1, 1)
  }))
  return canvas
}

/** A colour made lighter (amount > 0) or darker. */
export function shade(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1, 7), 16)
  let r = (n >> 16) & 255
  let g = (n >> 8) & 255
  let b = n & 255
  if (amount > 0) {
    r += (255 - r) * amount
    g += (255 - g) * amount
    b += (255 - b) * amount
  } else {
    r *= 1 + amount
    g *= 1 + amount
    b *= 1 + amount
    // Shadows lean blue, as painted ones do.
    b = Math.min(255, b + 12 * -amount)
  }
  return `#${[r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`
}

// ── People ─────────────────────────────────────────────────────────────────

type HairStyle = 'spiky' | 'wild' | 'short' | 'long' | 'pony' | 'bun' | 'hood' | 'bald' | 'cap' | 'pigtails' | 'hat' | 'circlet' | 'flowing'
type Person = {
  skin: string
  hair: string
  style: HairStyle
  top: string
  trim: string
  legs: string
  boots: string
  scarf?: string
  cape?: string
  beard?: string
  robe?: boolean
  broad?: boolean
  staff?: string
  hood?: string
  mask?: boolean
}

const OUTLINE = '#1c1424'

export const PEOPLE: Partial<Record<LookId, Person>> = {
  rowan: { skin: '#f4c8a0', hair: '#8a5428', style: 'spiky', top: '#3a68b8', trim: '#6a4a2a', legs: '#d8c49a', boots: '#6a4026', scarf: '#f2b134' },
  brann: { skin: '#e8b088', hair: '#d0432a', style: 'wild', top: '#8a3426', trim: '#f0c040', legs: '#5a4a3a', boots: '#3a2a20', broad: true },
  kestrel: { skin: '#f6d0b0', hair: '#c4b2ee', style: 'pony', top: '#6a4aa8', trim: '#b8844a', legs: '#4a3a5a', boots: '#5a3a2a', cape: '#3a2a6a' },
  mira: { skin: '#f4d4bc', hair: '#3a8ad8', style: 'long', top: '#eef4fa', trim: '#2ab4d8', legs: '#eef4fa', boots: '#4a6a8a', robe: true },
  tamsin: { skin: '#e8c0a0', hair: '#e8e8ee', style: 'bun', top: '#5a6a48', trim: '#c8a050', legs: '#5a6a48', boots: '#4a3a2a', robe: true, staff: '#8a6a3a' },
  nell: { skin: '#f0c4a0', hair: '#6a3a22', style: 'bun', top: '#a85a6a', trim: '#f4f0e8', legs: '#a85a6a', boots: '#5a3a2a', robe: true },
  hald: { skin: '#e0a880', hair: '#e0a880', style: 'bald', top: '#5a4030', trim: '#8a8a96', legs: '#3a3a44', boots: '#2a2a2a', beard: '#7a4a2a', broad: true },
  edda: { skin: '#ecc4a4', hair: '#b8b8c4', style: 'bun', top: '#6a4a8a', trim: '#d8c8e8', legs: '#6a4a8a', boots: '#3a2a3a', robe: true },
  pip: { skin: '#f4c8a0', hair: '#d8a040', style: 'cap', top: '#4a9a4a', trim: '#e84a3a', legs: '#5a6aa8', boots: '#5a3a2a' },
  man: { skin: '#e8b890', hair: '#5a3a22', style: 'short', top: '#7a8a4a', trim: '#5a4a2a', legs: '#6a5a4a', boots: '#3a2a20' },
  woman: { skin: '#f0c8a8', hair: '#a85a2a', style: 'pony', top: '#d87a4a', trim: '#f4e8d0', legs: '#8a5a3a', boots: '#4a3020', robe: true },
  elder: { skin: '#e0b898', hair: '#e0e0e0', style: 'hood', top: '#4a6a3a', trim: '#8a7a4a', legs: '#4a6a3a', boots: '#3a2a20', robe: true, hood: '#3a5a2a', beard: '#e8e8e8', staff: '#7a5a3a' },
  grunt: { skin: '#e0b090', hair: '#2a1a1a', style: 'hood', top: '#5a5a66', trim: '#8a2a2a', legs: '#3a2a2a', boots: '#2a1a1a', hood: '#8a2a2a', mask: true, cape: '#6a1a1a' },
  saffra: { skin: '#f0c8a0', hair: '#e84a26', style: 'circlet', top: '#a82a2a', trim: '#f4c640', legs: '#4a1a1a', boots: '#3a1a1a', cape: '#6a1a1a' },
  corvin: { skin: '#d8a078', hair: '#3a2a1a', style: 'short', top: '#7a5a34', trim: '#a8a8b8', legs: '#4a3a2a', boots: '#2a1a10', beard: '#3a2a1a', broad: true, cape: '#5a3a1a' },
  ilvane: { skin: '#e8dcd8', hair: '#ecE6f8'.toLowerCase(), style: 'flowing', top: '#2a1a4a', trim: '#b898ff', legs: '#2a1a4a', boots: '#140a24', robe: true, cape: '#1a0e30' },
  oren: { skin: '#e4bc9c', hair: '#c8c8d0', style: 'bald', top: '#2a5a9a', trim: '#e8d070', legs: '#2a5a9a', boots: '#2a3a4a', robe: true, beard: '#d8d8e0' },
  sailor: { skin: '#d8a078', hair: '#2a2a3a', style: 'cap', top: '#e8eef4', trim: '#2a4a8a', legs: '#2a4a8a', boots: '#2a2a2a' },
  merchant: { skin: '#ecc0a0', hair: '#4a3a2a', style: 'cap', top: '#c89a3a', trim: '#3a7a4a', legs: '#5a4a3a', boots: '#3a2a20' },
  priest: { skin: '#f0c8a8', hair: '#3a3a3a', style: 'hood', top: '#eef4fa', trim: '#2ab4d8', legs: '#eef4fa', boots: '#4a6a8a', robe: true, hood: '#dce8f4' },
  girl: { skin: '#f4d0b0', hair: '#e86a9a', style: 'pigtails', top: '#f4d040', trim: '#ffffff', legs: '#e86a6a', boots: '#8a3a3a', robe: true },
  oriel: { skin: '#ecc8b0', hair: '#d8d0f0', style: 'long', top: '#4a5a8a', trim: '#c8b8ff', legs: '#4a5a8a', boots: '#2a2a3a', robe: true, cape: '#2a3a5a', staff: '#8a7a6a' },
  fisher: { skin: '#d8a078', hair: '#6a4a2a', style: 'hat', top: '#5a7a8a', trim: '#d8c070', legs: '#4a4a3a', boots: '#3a3020', beard: '#6a4a2a' },
}

/**
 * A dark line round everything drawn, coloured by what it borders: a deep shade of the hair
 * round hair, of the cloth round cloth, darkest at the bottom and right, away from the light.
 * A plain black line reads as a cut-out; this reads as a rounded thing.
 */
function softOutline(g: Grid) {
  const h = g.length
  const w = g[0]!.length
  const out = g.map(row => [...row])
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (g[y]![x]) continue
    const from = g[y - 1]?.[x] ?? g[y]![x - 1] ?? g[y]![x + 1] ?? g[y + 1]?.[x]
    if (!from) continue
    const lit = !!(g[y + 1]?.[x] || g[y]![x + 1])
    out[y]![x] = mix(shade(from, lit ? -0.62 : -0.74), OUTLINE, lit ? 0.45 : 0.6)
  }
  return out
}

function mix(a: string, b: string, k: number) {
  const pa = parseInt(a.slice(1, 7), 16)
  const pb = parseInt(b.slice(1, 7), 16)
  const ch = (n: number, s: number) => (n >> s) & 255
  const v = (s: number) => Math.round(ch(pa, s) * (1 - k) + ch(pb, s) * k)
  return `#${[v(16), v(8), v(0)].map(n => n.toString(16).padStart(2, '0')).join('')}`
}

/** A row of pixels from [x0] to [x1], both included. */
function span(g: Grid, y: number, x0: number, x1: number, color: string) {
  for (let x = x0; x <= x1; x++) set(g, x, y, color)
}

/**
 * A person facing [dir] in walk [frame] (0–3): 16 × 24 pixels, feet at the bottom, in the round
 * proportions of the old handheld adventures: a big head with hair in clumps and a shine on it,
 * a short tapering body, arms and legs that swing. Right and left are one drawing, mirrored.
 */
function personGrid(p: Person, dir: Dir, frame: number): Grid {
  const g = makeGrid(16, 24)
  const side = dir === 'left' || dir === 'right'
  const back = dir === 'up'
  const bob = frame === 1 || frame === 3 ? -1 : 0
  const skinD = shade(p.skin, -0.2)
  const skinL = shade(p.skin, 0.14)
  const topL = shade(p.top, 0.2)
  const topD = shade(p.top, -0.26)
  const topDD = shade(p.top, -0.42)
  const hairL = shade(p.hair, 0.3)
  const hairD = shade(p.hair, -0.3)
  const legsD = shade(p.legs, -0.26)
  const bootsD = shade(p.boots, -0.3)
  const wide = p.broad ? 1 : 0
  const hy = 2 + bob
  const by = hy + 10

  // ── Legs and boots ──
  if (!side) {
    const liftL = frame === 1 ? 1 : 0
    const liftR = frame === 3 ? 1 : 0
    if (!p.robe) {
      rect(g, 5, 18, 3, 3 - liftL, p.legs)
      rect(g, 8, 18, 3, 3 - liftR, legsD)
      set(g, 5, 18, shade(p.legs, 0.12))
    }
    rect(g, 4, 21 - liftL, 4, 2, p.boots)
    rect(g, 8, 21 - liftR, 4, 2, bootsD)
    span(g, 23 - liftL, 4, 7, bootsD)
    span(g, 23 - liftR, 8, 11, shade(p.boots, -0.45))
    set(g, 5, 21 - liftL, shade(p.boots, 0.25))
  } else {
    const stride = frame === 1 ? 2 : frame === 3 ? -2 : 0
    if (!p.robe) {
      rect(g, 6 - stride / 2, 18, 3, 3, legsD)
      rect(g, 7 + stride / 2, 18, 3, 3, p.legs)
    }
    rect(g, 6 - stride / 2, 21, 3, 2, bootsD)
    rect(g, 7 + stride / 2, 21, 4, 2, p.boots)
    span(g, 23, 6 - stride / 2, 8 - stride / 2, shade(p.boots, -0.45))
    span(g, 23, 7 + stride / 2, 10 + stride / 2, bootsD)
    set(g, 10 + stride / 2, 21, shade(p.boots, 0.25))
  }

  // ── A cape behind ──
  if (p.cape && dir !== 'down') {
    const capeD = shade(p.cape, -0.25)
    if (back) {
      for (let y = by; y <= by + 9; y++) span(g, y, 3 - (y > by + 4 ? 1 : 0), 12 + (y > by + 4 ? 1 : 0), y > by + 7 ? capeD : p.cape)
      for (let y = by + 1; y <= by + 8; y++) set(g, 7, y, capeD)
      set(g, 3, by + 9, undefined), set(g, 12, by + 9, undefined)
    } else for (let y = by; y <= by + 8; y++) span(g, y, 2 - (y > by + 5 ? 1 : 0), 4, y > by + 6 ? capeD : p.cape)
  }

  // ── Body ──
  if (p.robe) {
    for (let y = by; y <= 22; y++) {
      const k = y - by
      const x0 = k < 3 ? 4 : k < 6 ? 4 : 3
      const x1 = 15 - x0
      span(g, y, x0, x1, p.top)
      set(g, x0, y, topL)
      set(g, x1, y, topD)
      set(g, x1 - 1, y, k > 2 ? topD : p.top)
    }
    span(g, 22, 3, 12, topDD)
    span(g, by + 4, 5, 10, p.trim)
    if (!side) for (let y = by + 5; y <= 21; y++) set(g, 7, y, shade(p.top, -0.12)), set(g, 8, y, k8(y))
    if (side) for (let y = by + 5; y <= 21; y++) set(g, 9, y, shade(p.top, -0.15))
  } else {
    span(g, by, 4 - wide, 11 + wide, p.top)
    for (let y = by + 1; y <= by + 3; y++) span(g, y, 4 - wide, 11 + wide, p.top)
    span(g, by + 4, 5 - wide, 10 + wide, p.trim)
    span(g, by + 5, 5 - wide, 10 + wide, shade(p.top, -0.1))
    for (let y = by; y <= by + 5; y++) {
      set(g, (y >= by + 4 ? 5 : 4) - wide, y, y === by + 4 ? shade(p.trim, 0.2) : topL)
      set(g, (y >= by + 4 ? 10 : 11) + wide, y, y === by + 4 ? shade(p.trim, -0.25) : topD)
      if (y < by + 4) set(g, 10 + wide, y, topD)
    }
    set(g, 4 - wide, by, undefined), set(g, 11 + wide, by, undefined)
    if (dir === 'down') span(g, by, 6, 9, shade(p.trim, 0.1)), set(g, 7, by + 1, topD), set(g, 8, by + 1, topD)
    if (dir === 'down') set(g, 7, by + 4, shade(p.trim, 0.45))
  }

  // ── Arms ──
  const swing = frame === 1 ? 1 : frame === 3 ? -1 : 0
  if (!side) {
    const lx = 2 - wide
    const rx = 12 + wide
    rect(g, lx + 1, by + 1 + swing, 1, 3, p.top), set(g, lx, by + 2 + swing, p.top), set(g, lx, by + 3 + swing, topL)
    rect(g, lx, by + 4 + swing, 2, 1, p.skin), set(g, lx, by + 4 + swing, skinL)
    rect(g, rx, by + 1 - swing, 1, 3, topD), set(g, rx + 1, by + 2 - swing, topD), set(g, rx + 1, by + 3 - swing, topDD)
    rect(g, rx, by + 4 - swing, 2, 1, skinD)
  } else {
    const reach = frame === 1 ? 2 : frame === 3 ? -2 : 0
    rect(g, 7, by + 1, 2, 3, topD)
    set(g, 7, by + 1, p.top)
    rect(g, 7 + reach / 2, by + 4, 2, 1, topD)
    rect(g, 7 + reach, by + 5, 2, 1, p.skin)
  }

  // ── Scarf ──
  if (p.scarf) {
    const scarfD = shade(p.scarf, -0.28)
    span(g, by, 4, 11, p.scarf)
    span(g, by + 1, 5, 10, scarfD)
    set(g, 5, by, shade(p.scarf, 0.3))
    if (dir === 'down') rect(g, 9, by + 1, 2, 3, p.scarf), set(g, 10, by + 3, scarfD)
    else if (back) rect(g, 6, by + 1, 3, 4 + (frame % 2), p.scarf), span(g, by + 4 + (frame % 2), 6, 8, scarfD)
    else rect(g, 1, by + 1 + (frame % 2), 4, 2, p.scarf), set(g, 0, by + 2 + (frame % 2), scarfD)
  }

  // ── Head ──
  const headRows: [number, number][] = [[5, 10], [4, 11], [3, 12], [3, 12], [3, 12], [3, 12], [3, 12], [3, 12], [4, 11], [5, 10]]
  headRows.forEach(([x0, x1], r) => {
    span(g, hy + r, x0, x1, p.skin)
    set(g, x1, hy + r, skinD)
    if (r === 9) span(g, hy + r, x0, x1, skinD)
    if (r >= 2 && r <= 7) set(g, x0, hy + r, skinL)
  })
  if (dir === 'down') {
    // Eyes: a dark pupil over a coloured one, a pinch of blush, a mouth.
    for (const ex of [5, 10]) {
      set(g, ex, hy + 5, OUTLINE)
      set(g, ex, hy + 6, '#3a4a7a')
      set(g, ex + (ex === 5 ? 1 : -1), hy + 5, shade(p.skin, 0.4))
    }
    set(g, 4, hy + 7, mix(p.skin, '#e86a6a', 0.35))
    set(g, 11, hy + 7, mix(p.skin, '#e86a6a', 0.45))
    set(g, 7, hy + 8, shade(p.skin, -0.3)), set(g, 8, hy + 8, shade(p.skin, -0.22))
  } else if (side) {
    set(g, 11, hy + 5, OUTLINE)
    set(g, 11, hy + 6, '#3a4a7a')
    set(g, 13, hy + 6, p.skin)
    set(g, 12, hy + 7, mix(p.skin, '#e86a6a', 0.35))
    set(g, 7, hy + 5, skinD), set(g, 7, hy + 6, skinD)
  }

  // ── Hair ──
  const H = (y: number, x0: number, x1: number, color = p.hair) => span(g, hy + y, x0, x1, color)
  const cap = (deep: number) => {
    // The mass of hair over the crown, lit along the top-left, a shine band across it.
    H(-1, 5, 10)
    H(0, 4, 11)
    for (let r = 1; r <= deep; r++) H(r, 3, 12)
    H(0, 5, 7, hairL), H(1, 4, 5, hairL), set(g, 9, hy + 1, hairL)
    set(g, 11, hy, hairD), set(g, 12, hy + 1, hairD)
    if (!back && !side) {
      // A fringe in strands.
      H(deep, 4, 11, hairD)
      for (const x of [4, 6, 9, 11]) set(g, x, hy + deep + 1, p.hair)
      set(g, 7, hy + deep + 1, hairD)
    }
  }
  const backHair = (to: number) => { for (let r = 1; r <= to; r++) H(r, 3, 12); H(to, 4, 11, hairD); for (let r = 3; r < to; r++) set(g, 7 + (r % 2), hy + r, hairD) }
  const sideHair = (to: number) => { for (let r = 0; r <= to; r++) H(r, 3, r < 3 ? 12 : 8); set(g, 8, hy + to, hairD); H(1, 5, 8, hairL) }
  switch (p.style) {
    case 'bald':
      H(0, 6, 9, skinL)
      if (p.hair !== p.skin && !back) set(g, 3, hy + 4, p.hair), set(g, 3, hy + 5, hairD), set(g, 12, hy + 4, hairD), set(g, 12, hy + 5, hairD)
      if (back && p.hair !== p.skin) H(6, 3, 12, p.hair), H(7, 4, 11, hairD)
      break
    case 'spiky':
    case 'wild':
      cap(3)
      if (back) backHair(8)
      if (side) sideHair(7)
      // Spikes, lit on their left.
      for (const [x, hgt] of [[4, 2], [7, 3], [10, 2]] as const) for (let k = 1; k <= hgt; k++) set(g, x, hy - k, k === hgt ? hairL : p.hair), set(g, x + 1, hy - k + (k === hgt ? 1 : 0), hairD)
      if (p.style === 'wild') rect(g, 1, hy + 1, 2, 3, p.hair), rect(g, 13, hy + 1, 2, 3, hairD), set(g, 1, hy + 1, hairL), set(g, 2, hy - 1, p.hair)
      if (!back && !side) set(g, 3, hy + 4, p.hair), set(g, 12, hy + 4, hairD)
      break
    case 'short':
      cap(2)
      if (back) backHair(7)
      if (side) sideHair(6)
      if (!back && !side) set(g, 3, hy + 3, p.hair), set(g, 3, hy + 4, hairD), set(g, 12, hy + 3, hairD)
      break
    case 'long':
    case 'flowing':
    case 'circlet':
      cap(2)
      if (back) { backHair(10); for (let r = 10; r <= 13; r++) H(r, 3, 12, r === 13 ? hairD : p.hair) }
      else if (side) { sideHair(9); rect(g, 2, hy + 3, 2, 9, hairD); rect(g, 4, hy + 8, 4, 4, p.hair) }
      else {
        rect(g, 2, hy + 2, 2, 11, p.hair), rect(g, 12, hy + 2, 2, 11, hairD)
        set(g, 2, hy + 2, hairL), set(g, 2, hy + 3, hairL)
        span(g, hy + 13, 2, 3, hairD), span(g, hy + 13, 12, 13, shade(p.hair, -0.45))
        if (p.style === 'flowing') rect(g, 1, hy + 6, 1, 8, hairD), rect(g, 14, hy + 6, 1, 8, hairD)
      }
      if (p.style === 'circlet') {
        H(1, 3, 12, p.trim)
        H(1, 4, 6, shade(p.trim, 0.35))
        if (!back) set(g, 7, hy + 1, '#ff3a3a'), set(g, 8, hy + 1, '#ff8a6a')
      }
      break
    case 'pony':
      cap(2)
      if (back) { backHair(7); rect(g, 7, hy + 7, 2, 6, p.hair); set(g, 7, hy + 7, hairL); span(g, hy + 12, 7, 8, hairD); span(g, hy + 6, 6, 9, p.trim) }
      else if (side) { sideHair(6); rect(g, 0, hy + 2, 3, 2, p.hair); rect(g, 0, hy + 4, 2, 5, hairD); set(g, 3, hy + 2, p.trim) }
      else set(g, 3, hy + 3, p.hair), set(g, 3, hy + 4, hairD), set(g, 12, hy + 3, hairD), rect(g, 13, hy + 2, 1, 5, hairD)
      break
    case 'pigtails':
      cap(2)
      if (back) backHair(7)
      if (side) sideHair(6)
      if (!side) for (const [x, c] of [[1, p.hair], [13, hairD]] as const) { rect(g, x, hy + 3, 2, 5, c); span(g, hy + 8, x, x + 1, hairD); set(g, x + (x === 1 ? 1 : 0), hy + 3, p.trim) }
      else rect(g, 1, hy + 3, 2, 5, hairD)
      break
    case 'bun':
      cap(2)
      if (back) backHair(7)
      if (side) sideHair(6)
      rect(g, 6, hy - 3, 4, 3, p.hair)
      span(g, hy - 4, 7, 8, p.hair)
      set(g, 6, hy - 3, hairL), set(g, 7, hy - 4, hairL), set(g, 9, hy - 2, hairD)
      if (!back && !side) set(g, 3, hy + 3, p.hair), set(g, 12, hy + 3, hairD)
      break
    case 'cap': {
      const t = p.trim
      if (back) backHair(6)
      if (side) sideHair(5)
      H(-2, 5, 10, t), H(-1, 4, 11, t), H(0, 3, 12, t), H(1, 3, 12, t)
      H(-2, 5, 7, shade(t, 0.3)), H(-1, 4, 5, shade(t, 0.25))
      H(1, 4, 11, shade(t, -0.2))
      set(g, 12, hy, shade(t, -0.3)), set(g, 12, hy + 1, shade(t, -0.35))
      if (dir === 'down') H(2, 3, 12, shade(t, -0.38)), set(g, 3, hy + 3, p.hair), set(g, 12, hy + 3, hairD)
      if (side) span(g, hy + 2, 10, 14, shade(t, -0.25)), span(g, hy + 1, 11, 14, t)
      break
    }
    case 'hat': {
      const straw = '#d8c070'
      if (back) backHair(6)
      if (side) sideHair(5)
      H(-3, 5, 10, straw), H(-2, 4, 11, straw), H(-1, 4, 11, straw), H(0, 4, 11, '#8a5a3a')
      H(1, 1, 14, straw), H(2, 2, 13, '#a8904a')
      H(-3, 5, 6, '#f0dc98'), H(1, 1, 4, '#f0dc98')
      if (!back) set(g, 3, hy + 3, p.hair), set(g, 12, hy + 3, hairD)
      break
    }
    case 'hood': {
      const hood = p.hood ?? p.top
      const hoodD = shade(hood, -0.28)
      const hoodL = shade(hood, 0.2)
      H(-2, 5, 10, hood), H(-1, 4, 11, hood), H(0, 3, 12, hood)
      for (let r = 1; r <= 9; r++) set(g, 2, hy + r, hood), set(g, 3, hy + r, r < 3 || back ? hood : hoodD), set(g, 12, hy + r, hoodD), set(g, 13, hy + r, hoodD)
      if (back || side) for (let r = 1; r <= 9; r++) span(g, hy + r, side ? 2 : 3, side ? 8 : 12, hood)
      if (!back && !side) H(1, 4, 11, hoodD)
      H(-2, 5, 7, hoodL), H(-1, 4, 5, hoodL)
      for (let r = 1; r <= 9; r++) set(g, 2, hy + r, r < 5 ? hoodL : hood)
      break
    }
  }

  // ── Beard, mask ──
  if (p.beard && !back) {
    const bd = shade(p.beard, -0.25)
    if (!side) {
      span(g, hy + 6, 3, 4, p.beard), span(g, hy + 6, 11, 12, bd)
      for (let r = 7; r <= 10; r++) span(g, hy + r, 3 + (r - 7), 12 - (r - 7), p.beard)
      set(g, 12, hy + 7, bd), set(g, 11, hy + 8, bd), set(g, 10, hy + 9, bd)
      span(g, hy + 10, 6, 9, bd)
      set(g, 7, hy + 7, shade(p.skin, -0.3)), set(g, 8, hy + 7, shade(p.skin, -0.3))
    } else rect(g, 8, hy + 6, 4, 4, p.beard), set(g, 11, hy + 9, bd)
  }
  if (p.mask && !back) {
    if (!side) for (let r = 6; r <= 8; r++) span(g, hy + r, r === 8 ? 4 : 3, r === 8 ? 11 : 12, r === 8 ? shade(p.trim, -0.25) : p.trim)
    else rect(g, 7, hy + 6, 6, 3, p.trim)
  }

  // ── A staff ──
  if (p.staff) {
    const sx = side ? 12 : 14
    rect(g, sx, 7 + bob, 1, 16, p.staff)
    set(g, sx, 8 + bob, shade(p.staff, 0.3))
    rect(g, sx - 1, 4 + bob, 3, 3, '#5ac8f0')
    set(g, sx - 1, 4 + bob, '#ffffff'), set(g, sx + 1, 6 + bob, '#2a7ab8')
  }

  return softOutline(g)

  function k8(y: number) {
    return y % 3 === 0 ? topD : shade(p.top, -0.18)
  }
}

const personCache = new Map<string, HTMLCanvasElement>()

export function personSprite(look: LookId, dir: Dir, frame: number): HTMLCanvasElement {
  const key = `${look}:${dir}:${frame}`
  let canvas = personCache.get(key)
  if (!canvas) {
    const p = PEOPLE[look]
    canvas = volumize(p ? toCanvas(personGrid(p, dir === 'left' ? 'right' : dir, frame), dir === 'left') : creatureSprite(look, frame))
    personCache.set(key, canvas)
  }
  return canvas
}

/** A face for the talk box: the sprite's head, facing down. */
export function portrait(look: LookId): string {
  const sprite = personSprite(look, 'down', 0)
  const canvas = document.createElement('canvas')
  const big = !PEOPLE[look]
  canvas.width = 16
  canvas.height = big ? 16 : 13
  const c = canvas.getContext('2d')
  if (!c) return ''
  if (big) c.drawImage(sprite, (sprite.width - 16) / 2, Math.max(0, sprite.height - 20), 16, 16, 0, 0, 16, 16)
  else c.drawImage(sprite, 0, 0, 16, 13, 0, 0, 16, 13)
  return canvas.toDataURL()
}

// ── Shaded shapes ──────────────────────────────────────────────────────────

/** A painter of round, lit shapes on a grid: light comes from the top left. */
class Painter {
  g: Grid
  constructor(w: number, h: number) {
    this.g = makeGrid(w, h)
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, color: string, opts: { flat?: boolean; spec?: boolean } = {}) {
    const light = shade(color, 0.28)
    const dark = shade(color, -0.3)
    const deep = shade(color, -0.5)
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const nx = (x + 0.5 - cx) / rx
        const ny = (y + 0.5 - cy) / ry
        const d = nx * nx + ny * ny
        if (d > 1) continue
        if (opts.flat) {
          set(this.g, x, y, color)
          continue
        }
        const lit = -nx * 0.6 - ny * 0.8
        set(this.g, x, y, d > 0.82 && lit < 0 ? deep : lit > 0.45 ? light : lit < -0.3 ? dark : color)
      }
    }
    if (opts.spec) set(this.g, Math.round(cx - rx * 0.45), Math.round(cy - ry * 0.5), '#ffffff')
  }

  rect(x: number, y: number, w: number, h: number, color: string) {
    rect(this.g, Math.round(x), Math.round(y), Math.round(w), Math.round(h), color)
  }

  /** A filled triangle (spikes, horns, wings). */
  tri(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, color: string) {
    const minX = Math.floor(Math.min(ax, bx, cx))
    const maxX = Math.ceil(Math.max(ax, bx, cx))
    const minY = Math.floor(Math.min(ay, by, cy))
    const maxY = Math.ceil(Math.max(ay, by, cy))
    const sign = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => (px - x2) * (y1 - y2) - (x1 - x2) * (py - y2)
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5
      const py = y + 0.5
      const d1 = sign(px, py, ax, ay, bx, by)
      const d2 = sign(px, py, bx, by, cx, cy)
      const d3 = sign(px, py, cx, cy, ax, ay)
      const neg = d1 < 0 || d2 < 0 || d3 < 0
      const pos = d1 > 0 || d2 > 0 || d3 > 0
      if (!(neg && pos)) set(this.g, x, y, color)
    }
  }

  dot(x: number, y: number, color: string) {
    set(this.g, Math.round(x), Math.round(y), color)
  }

  /** Two eyes: white with a dark pupil, looking a little toward the viewer's left. */
  eyes(x1: number, x2: number, y: number, size = 2, pupil = OUTLINE, white = '#ffffff') {
    for (const x of [x1, x2]) {
      rect(this.g, Math.round(x), Math.round(y), size, size, white)
      rect(this.g, Math.round(x), Math.round(y + size / 2), Math.max(1, size / 2), Math.max(1, size / 2), pupil)
    }
  }

  done(): HTMLCanvasElement {
    return toCanvas(outline(this.g, OUTLINE))
  }
}

// ── Creatures in the field ─────────────────────────────────────────────────

const WISP_COLORS: Record<string, string> = { wispStone: '#e0a040', wispFlame: '#ff5a3c', wispGale: '#b48cff', wispTide: '#4cc8ff' }

function creatureSprite(look: LookId, frame: number): HTMLCanvasElement {
  if (look in WISP_COLORS) {
    const color = WISP_COLORS[look]!
    const p = new Painter(16, 18)
    const bob = frame % 2
    if (look === 'wispFlame') p.tri(5, 7, 11, 7, 8 - bob, 1, shade(color, 0.2))
    if (look === 'wispGale') p.tri(3, 9, 6, 6, 1, 4 + bob, color), p.tri(13, 9, 10, 6, 15, 4 + bob, color)
    if (look === 'wispTide') p.ellipse(8, 4, 2, 2, shade(color, 0.3), { flat: true })
    if (look === 'wispStone') p.tri(5, 7, 8, 2, 11, 7, shade(color, -0.2))
    p.ellipse(8, 10, 5, 5, color, { spec: true })
    p.eyes(6, 9, 9, 1, OUTLINE, OUTLINE)
    p.rect(6, 15, 1, 2, shade(color, -0.3))
    p.rect(9, 15, 1, 2, shade(color, -0.3))
    return p.done()
  }
  if (look === 'cat') {
    const p = new Painter(16, 14)
    p.ellipse(8, 9, 5, 3.5, '#e8a050')
    p.ellipse(5, 6, 3, 3, '#e8a050')
    p.tri(3, 4, 4, 1, 5, 4, '#e8a050')
    p.tri(6, 4, 7, 1, 7.5, 4, '#e8a050')
    p.rect(12, 5 + (frame % 2), 1, 5, '#c87a30')
    p.dot(4, 6, OUTLINE), p.dot(6, 6, OUTLINE)
    p.rect(5, 12, 1, 2, '#c87a30'), p.rect(10, 12, 1, 2, '#c87a30')
    return p.done()
  }
  if (look === 'dog') {
    const p = new Painter(18, 15)
    p.ellipse(9, 9, 6, 3.5, '#a8784a')
    p.ellipse(4, 6, 3.5, 3, '#a8784a')
    p.ellipse(2, 5, 1.5, 2.5, '#6a4a2a')
    p.rect(14, 5 + (frame % 2), 2, 2, '#a8784a')
    p.dot(3, 5, OUTLINE), p.dot(1, 7, OUTLINE)
    p.rect(5, 12, 2, 3, '#8a5a3a'), p.rect(12, 12, 2, 3, '#8a5a3a')
    return p.done()
  }
  if (look === 'thornmaw') return foeSprite('thornmaw', ['#2a7a3a', '#143a1a', '#ff3a6a'], frame, 0.6)
  if (look === 'warden') return foeSprite('warden', ['#3a2a2a', '#1a0a0a', '#ff8a2a'], frame, 0.55)
  return personSprite('man', 'down', 0)
}

// ── Foes in battle ─────────────────────────────────────────────────────────

const foeCache = new Map<string, HTMLCanvasElement>()

/** A foe drawn for battle, [frame] 0 or 1 for its idle motion; [scale] below 1 for the field. */
export function foeSprite(look: FoeLook, colors: readonly [string, string, string], frame: number, scale = 1): HTMLCanvasElement {
  const key = `${look}:${colors.join()}:${frame}:${scale}`
  let canvas = foeCache.get(key)
  if (!canvas) {
    canvas = volumize(drawFoe(look, colors, frame))
    if (scale !== 1) {
      const small = document.createElement('canvas')
      small.width = Math.round(canvas.width * scale)
      small.height = Math.round(canvas.height * scale)
      const c = small.getContext('2d')
      if (c) {
        c.imageSmoothingEnabled = false
        c.drawImage(canvas, 0, 0, small.width, small.height)
      }
      canvas = small
    }
    foeCache.set(key, canvas)
  }
  return canvas
}

function drawFoe(look: FoeLook, [main, dark, accent]: readonly [string, string, string], f: number): HTMLCanvasElement {
  const b = f // a pixel of breathing
  switch (look) {
    case 'slime': {
      const p = new Painter(32, 28)
      p.ellipse(16, 27, 12, 1.5, '#00000044', { flat: true })
      p.ellipse(16, 18 + b, 12 - b, 9 + b * 0, main, { spec: true })
      p.ellipse(16, 10 + b * 2, 5, 5, main)
      p.ellipse(13, 9 + b * 2, 1.5, 2, shade(main, 0.6), { flat: true })
      p.eyes(11, 18, 15 + b, 3)
      p.rect(14, 21 + b, 4, 1, dark)
      return p.done()
    }
    case 'bat': {
      const p = new Painter(44, 28)
      const up = f ? -5 : 3
      p.tri(18, 12, 2, 6 + up, 8, 20, main)
      p.tri(26, 12, 42, 6 + up, 36, 20, main)
      p.tri(8, 20, 4, 14 + up, 12, 16, dark)
      p.tri(36, 20, 40, 14 + up, 32, 16, dark)
      p.ellipse(22, 14, 7, 7, main, { spec: true })
      p.tri(16, 9, 18, 2, 20, 9, main)
      p.tri(24, 9, 26, 2, 28, 9, main)
      p.eyes(18, 24, 12, 2, accent, accent)
      p.tri(20, 18, 21, 21, 22, 18, '#ffffff')
      p.tri(23, 18, 24, 21, 25, 18, '#ffffff')
      return p.done()
    }
    case 'rat': {
      const p = new Painter(32, 22)
      p.ellipse(18, 14, 10, 6, main, { spec: true })
      p.ellipse(9, 12, 6, 5, main)
      p.ellipse(8, 7, 2.5, 3, accent)
      p.dot(4, 13, accent)
      p.eyes(6, 6, 10, 1)
      p.rect(27, 15 - b, 4, 1, accent)
      p.rect(30, 13 - b, 1, 2, accent)
      p.rect(12, 19, 2, 2, dark), p.rect(22, 19, 2, 2, dark)
      return p.done()
    }
    case 'beetle': {
      const p = new Painter(34, 26)
      p.rect(6, 20, 2, 4, dark), p.rect(14, 21, 2, 4, dark), p.rect(22, 21, 2, 4, dark), p.rect(28, 20, 2, 4, dark)
      p.ellipse(18, 14, 12, 8, main, { spec: true })
      p.rect(18, 7, 1, 14, dark)
      p.ellipse(7, 15, 5, 5, dark)
      p.tri(3, 13, 0, 4 + b, 5, 11, accent)
      p.eyes(4, 7, 14, 1, accent, accent)
      return p.done()
    }
    case 'wolf': {
      const p = new Painter(44, 32)
      p.tri(36, 14, 43, 8 + b, 40, 18, main)
      p.ellipse(24, 18, 13, 7, main, { spec: true })
      p.rect(13, 22, 3, 9, dark), p.rect(19, 23, 3, 8, main), p.rect(28, 22, 3, 9, dark), p.rect(33, 23, 3, 8, main)
      p.ellipse(11, 13, 7, 6, main)
      p.ellipse(5, 16, 4, 3, shade(main, 0.2))
      p.tri(8, 8, 10, 1, 13, 8, main)
      p.tri(13, 8, 15, 2, 17, 9, dark)
      p.rect(8, 11, 2, 2, accent)
      p.dot(2, 15, OUTLINE)
      p.tri(4, 18, 5, 21, 6, 18, '#ffffff')
      return p.done()
    }
    case 'shroom': {
      const p = new Painter(32, 32)
      p.ellipse(16, 23, 7, 7, accent === '#ffffff' ? '#f4e8d0' : dark)
      p.ellipse(16, 13 + b, 13, 8, main, { spec: true })
      p.rect(3, 15 + b, 26, 2, shade(main, -0.3))
      for (const [x, y] of [[9, 9], [20, 8], [15, 13], [24, 13]] as const) p.ellipse(x, y + b, 2, 1.5, '#ffffff', { flat: true })
      p.eyes(12, 18, 21, 2)
      p.rect(14, 26, 4, 1, OUTLINE)
      return p.done()
    }
    case 'plant': {
      const p = new Painter(34, 38)
      p.ellipse(17, 34, 9, 3, dark)
      p.rect(16, 18, 3, 16, shade(main, -0.2))
      p.ellipse(8, 28, 6, 3, main), p.ellipse(26, 26 - b, 6, 3, main)
      p.ellipse(17, 12 + b, 10, 9, accent, { spec: true })
      p.ellipse(17, 14 + b, 6, 4, OUTLINE, { flat: true })
      for (let i = 0; i < 4; i++) p.tri(12 + i * 3, 11 + b, 13 + i * 3, 14 + b, 14 + i * 3, 11 + b, '#ffffff')
      p.tri(7, 6 + b, 9, 1, 12, 6 + b, main)
      p.tri(22, 6 + b, 25, 1, 27, 6 + b, main)
      return p.done()
    }
    case 'crab': {
      const p = new Painter(44, 30)
      p.ellipse(7, 10 - b, 6, 5, main), p.ellipse(37, 10 + b, 6, 5, main)
      p.tri(3, 6 - b, 5, 0, 9, 6 - b, shade(main, 0.2)), p.tri(35, 6 + b, 39, 0, 41, 6 + b, shade(main, 0.2))
      p.rect(10, 13, 4, 6, dark), p.rect(30, 13, 4, 6, dark)
      for (const x of [10, 15, 27, 32]) p.rect(x, 22, 2, 7, dark)
      p.ellipse(22, 19, 13, 8, main, { spec: true })
      p.rect(18, 8, 1, 5, dark), p.rect(25, 8, 1, 5, dark)
      p.eyes(17, 24, 6, 2)
      p.rect(19, 22, 6, 1, dark)
      return p.done()
    }
    case 'eel': {
      const p = new Painter(36, 40)
      for (let i = 0; i < 7; i++) p.ellipse(18 + Math.sin(i * 0.9 + f) * 6, 36 - i * 4, 6 - i * 0.2, 4, i % 2 ? main : shade(main, -0.1))
      p.ellipse(18 + Math.sin(7 * 0.9 + f) * 6, 9, 8, 7, main, { spec: true })
      p.tri(14, 3, 22, 3, 18, -2, accent)
      p.eyes(14, 20, 7, 2, OUTLINE, accent)
      p.rect(14, 13, 9, 1, OUTLINE)
      return p.done()
    }
    case 'golem': {
      const p = new Painter(48, 50)
      p.rect(11, 38, 9, 11, dark), p.rect(28, 38, 9, 11, dark)
      p.ellipse(24, 28, 16, 13, main, { spec: true })
      p.ellipse(6, 30 + b, 6, 9, main), p.ellipse(42, 30 - b, 6, 9, main)
      p.ellipse(24, 11, 8, 7, main)
      p.rect(19, 10, 10, 2, OUTLINE)
      p.rect(20, 10, 2, 2, accent), p.rect(26, 10, 2, 2, accent)
      for (const [x, y] of [[16, 24], [30, 30], [22, 34]] as const) p.rect(x, y, 4, 1, accent)
      return p.done()
    }
    case 'imp': {
      const p = new Painter(36, 38)
      p.tri(4, 14, 12, 18, 10, 6 + b * 2, dark), p.tri(32, 14, 24, 18, 26, 6 + b * 2, dark)
      p.ellipse(18, 24, 8, 9, main, { spec: true })
      p.rect(13, 31, 3, 6, dark), p.rect(20, 31, 3, 6, dark)
      p.ellipse(18, 12 + b, 8, 7, main)
      p.tri(11, 8 + b, 10, 0, 14, 6 + b, accent), p.tri(25, 8 + b, 26, 0, 22, 6 + b, accent)
      p.eyes(14, 20, 10 + b, 2, OUTLINE, accent)
      p.tri(15, 15 + b, 18, 18 + b, 21, 15 + b, OUTLINE)
      p.ellipse(30, 30 - b, 3, 3, accent, { spec: true })
      return p.done()
    }
    case 'salamander': {
      const p = new Painter(48, 28)
      p.ellipse(40, 20, 8, 3, main)
      p.ellipse(26, 18, 13, 7, main, { spec: true })
      for (let i = 0; i < 5; i++) p.tri(18 + i * 4, 12, 20 + i * 4, 7 - (i + f) % 2 * 2, 22 + i * 4, 12, accent)
      p.ellipse(10, 17, 8, 6, main)
      p.eyes(5, 9, 13, 2, OUTLINE, accent)
      p.rect(3, 20, 8, 1, dark)
      for (const x of [15, 22, 30, 35]) p.rect(x, 23, 3, 4, dark)
      return p.done()
    }
    case 'harpy': {
      const p = new Painter(48, 40)
      const up = f ? -6 : 2
      p.tri(18, 16, 1, 6 + up, 10, 28, main), p.tri(30, 16, 47, 6 + up, 38, 28, main)
      p.tri(10, 28, 4, 18 + up, 14, 22, dark), p.tri(38, 28, 44, 18 + up, 34, 22, dark)
      p.ellipse(24, 22, 8, 10, shade(main, 0.15), { spec: true })
      p.ellipse(24, 10, 6, 6, '#f0c8a0')
      p.rect(18, 4, 12, 4, accent), p.tri(17, 7, 14, 16, 20, 9, accent), p.tri(31, 7, 34, 16, 28, 9, accent)
      p.eyes(21, 25, 9, 1, OUTLINE, OUTLINE)
      p.rect(19, 32, 2, 6, '#e8c040'), p.rect(27, 32, 2, 6, '#e8c040')
      return p.done()
    }
    case 'wraith': {
      const p = new Painter(36, 44)
      p.tri(6, 20, 18, 43, 10, 43, shade(main, -0.2))
      p.tri(30, 20, 18, 43, 26, 43, shade(main, -0.2))
      p.ellipse(18, 24 + b, 11, 15, main, { spec: true })
      p.ellipse(18, 12 + b, 8, 8, dark)
      p.ellipse(18, 13 + b, 5, 6, OUTLINE, { flat: true })
      p.eyes(15, 20, 12 + b, 2, accent, accent)
      p.ellipse(5, 26 - b, 3, 5, main), p.ellipse(31, 26 + b, 3, 5, main)
      return p.done()
    }
    case 'scorpion': {
      const p = new Painter(48, 40)
      p.ellipse(34, 6 + b, 4, 3, accent)
      p.ellipse(38, 12, 4, 4, main), p.ellipse(39, 20, 4, 4, main), p.ellipse(36, 27, 5, 4, main)
      p.ellipse(24, 30, 12, 6, main, { spec: true })
      p.ellipse(6, 26 - b, 5, 4, main), p.ellipse(42, 32, 0.1, 0.1, main)
      p.tri(2, 23 - b, 4, 17 - b, 8, 23 - b, shade(main, 0.2))
      p.rect(9, 27, 6, 2, dark)
      for (const x of [16, 21, 27, 32]) p.rect(x, 34, 2, 5, dark)
      p.eyes(14, 18, 27, 1, OUTLINE, accent)
      return p.done()
    }
    case 'soldier':
    case 'mage': {
      const p = new Painter(32, 46)
      const mage = look === 'mage'
      p.rect(10, 34, 5, 11, dark), p.rect(17, 34, 5, 11, dark)
      if (mage) p.tri(5, 44, 16, 18, 27, 44, main)
      p.ellipse(16, 26, 9, 11, main, { spec: true })
      p.rect(8, 28, 16, 2, accent)
      p.ellipse(16, 11 + b * 0, 7, 7, mage ? main : '#e0b090')
      if (mage) p.tri(8, 8, 16, -2, 24, 8, main), p.eyes(13, 18, 11, 1, accent, accent)
      else p.rect(9, 5, 14, 5, '#8a8a96'), p.rect(10, 10, 12, 2, OUTLINE), p.rect(12, 10, 2, 2, accent), p.rect(18, 10, 2, 2, accent)
      if (mage) {
        p.rect(27, 6, 1, 38, '#6a4a2a')
        p.ellipse(27.5, 5 + b, 3, 3, accent, { spec: true })
      } else {
        p.rect(27, 4 + b, 2, 28, '#c8c8d8')
        p.rect(25, 28 + b, 6, 2, accent)
        p.ellipse(5, 27, 5, 8, shade(main, -0.15))
      }
      return p.done()
    }
    case 'thornmaw': {
      const p = new Painter(80, 72)
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI + Math.PI
        p.ellipse(40 + Math.cos(a) * 30, 60 + Math.sin(a) * 10 * 0, 8, 4, dark)
      }
      for (const [x, dx] of [[10, -1], [70, 1]] as const) {
        for (let i = 0; i < 6; i++) p.ellipse(x + dx * Math.sin(i * 0.8 + f) * 4, 58 - i * 7, 4, 4, shade(main, -0.1))
        p.tri(x - 4, 18 + b, x, 8, x + 4, 18 + b, accent)
      }
      p.rect(36, 34, 8, 26, shade(main, -0.25))
      p.ellipse(40, 26 + b, 22, 18, main, { spec: true })
      p.ellipse(40, 30 + b, 15, 9, OUTLINE, { flat: true })
      p.ellipse(40, 33 + b, 10, 4, accent, { flat: true })
      for (let i = 0; i < 7; i++) p.tri(28 + i * 4, 23 + b, 30 + i * 4, 28 + b, 32 + i * 4, 23 + b, '#f4f0d8')
      for (let i = 0; i < 6; i++) p.tri(30 + i * 4, 38 + b, 32 + i * 4, 33 + b, 34 + i * 4, 38 + b, '#f4f0d8')
      for (let i = 0; i < 5; i++) p.tri(20 + i * 10, 12 + b, 24 + i * 10, 2 + b + (i % 2) * 3, 28 + i * 10, 12 + b, i % 2 ? accent : main)
      p.eyes(30, 47, 17 + b, 3, OUTLINE, '#ffe85a')
      return p.done()
    }
    case 'brute':
    case 'saffra':
    case 'ilvane': {
      // People as foes: their field sprite, drawn larger and lit.
      const id: LookId = look === 'brute' ? 'corvin' : look
      const p = PEOPLE[id]!
      return scaleUp(toCanvas(personGrid(p, 'down', f ? 2 : 0)), 3)
    }
    case 'warden': {
      const p = new Painter(64, 70)
      p.rect(18, 52, 10, 17, dark), p.rect(36, 52, 10, 17, dark)
      p.ellipse(32, 40, 22, 17, main, { spec: true })
      for (const [x, y] of [[20, 34], [40, 44], [30, 50], [44, 32]] as const) p.rect(x, y, 6, 1, accent), p.rect(x + 2, y + 1, 1, 3, accent)
      p.ellipse(8, 40 + b, 8, 12, main), p.ellipse(56, 40 - b, 8, 12, main)
      p.ellipse(8, 52 + b, 6, 4, accent, { flat: true }), p.ellipse(56, 52 - b, 6, 4, accent, { flat: true })
      p.ellipse(32, 18, 12, 10, main)
      p.tri(20, 14, 14, 0, 26, 10, dark), p.tri(44, 14, 50, 0, 38, 10, dark)
      p.rect(23, 17, 18, 3, OUTLINE)
      p.rect(25, 17, 4, 3, accent), p.rect(35, 17, 4, 3, accent)
      return p.done()
    }
    case 'hollow': {
      const p = new Painter(100, 96)
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 + f * 0.25
        p.tri(50 + Math.cos(a) * 30, 46 + Math.sin(a) * 30, 50 + Math.cos(a + 0.18) * 47, 46 + Math.sin(a + 0.18) * 47, 50 + Math.cos(a + 0.3) * 30, 46 + Math.sin(a + 0.3) * 30, i % 2 ? accent : shade(accent, -0.4))
      }
      p.ellipse(50, 46, 32, 32, '#2a1a4a')
      p.ellipse(50, 46, 27, 27, main, { flat: true })
      p.ellipse(50, 46, 18, 12, dark, { spec: true })
      p.ellipse(50, 46, 9, 9 - f, accent, { flat: true })
      p.ellipse(50, 46, 4, 6, OUTLINE, { flat: true })
      p.dot(47, 42, '#ffffff')
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4
        p.ellipse(50 + Math.cos(a) * 38, 46 + Math.sin(a) * 38, 5, 5, ['#e0a040', '#ff5a3c', '#b48cff', '#4cc8ff'][i]!, { spec: true })
      }
      return p.done()
    }
  }
}

function scaleUp(canvas: HTMLCanvasElement, k: number): HTMLCanvasElement {
  const big = document.createElement('canvas')
  big.width = canvas.width * k
  big.height = canvas.height * k
  const c = big.getContext('2d')
  if (c) {
    c.imageSmoothingEnabled = false
    c.drawImage(canvas, 0, 0, big.width, big.height)
  }
  return big
}

/** A hero seen from behind in battle: their sprite facing up, twice as large. */
export function heroBack(look: LookId, frame: number): HTMLCanvasElement {
  const key = `back:${look}:${frame}`
  let canvas = personCache.get(key)
  if (!canvas) {
    canvas = scaleUp(personSprite(look, 'up', frame), 2)
    personCache.set(key, canvas)
  }
  return canvas
}
