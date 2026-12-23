import { chibi, CHIBI_H, CHIBI_W, type Chibi } from '../quest/chibi'
import type { Dir } from '../quest/engine'
import { write } from '../retro/gfx'
import { CASINOS, LOOKS, type CasinoId, type LookId } from './data'
import { SIGHT, STRIP_DOOR_ROW, STRIP_PLACES, T, tileAt, blocksSight, type Actor, type Staff, type World } from './world'

/*
 * Painting Vegas Heat: the strip at night with its neon, and the casino floors seen from above,
 * carpet, felt and bandits, the staff with the cones of what they see, and everyone in the
 * handheld adventures' round pixel style, in the order of their feet.
 */

const OUT = '#1a1020'

// ---- People ----

const GUARD: Chibi = { skin: '#c8906a', hair: '#2a2a2a', hairStyle: 'short', hat: 'cap', hatColor: '#1a2440', top: '#1f2f55', trim: '#ffd23f', legs: '#151d33', shoes: '#0a0a0a' }
const BOSS: Chibi = { skin: '#e8b48a', hair: '#9a9aa8', hairStyle: 'short', top: '#3a3a44', trim: '#8a1426', legs: '#2a2a30', shoes: '#0a0a0a', glasses: true, size: 'tall' }
const DEALER: Chibi = { skin: '#d8a070', hair: '#3a2418', hairStyle: 'tail', top: '#f4f4f4', trim: '#7a1f1f', legs: '#1a1a1a', shoes: '#0a0a0a' }
const CASHIER: Chibi = { skin: '#f0c8a0', hair: '#8a4a2a', hairStyle: 'bun', top: '#2a5a3a', trim: '#ffd23f', legs: '#1a1a1a', shoes: '#0a0a0a', glasses: true }

const SKINS = ['#f0c8a0', '#e8b48a', '#c8906a', '#a06a48', '#7a4a30']
const HAIRS = ['#2a2a2a', '#5a3a24', '#d8b060', '#8a4a2a', '#c8c8d0', '#1a1a1a']
const TOPS = ['#d7263d', '#3a6ea8', '#2f8f3a', '#ffd23f', '#7b3fb8', '#f08a3c', '#e8e8e8', '#2a2a2a', '#4fd8c0', '#ff6fae']
const STYLES: Chibi['hairStyle'][] = ['short', 'long', 'bun', 'bald', 'spiky', 'tail']

/** A passer-by or player at a table, made from a number. */
function patron(n: number): Chibi {
  const pick = <T>(list: readonly T[], k: number) => list[Math.floor(n / k) % list.length]!
  return {
    skin: pick(SKINS, 1), hair: pick(HAIRS, 5), hairStyle: pick(STYLES, 7), top: pick(TOPS, 3), legs: pick(['#2a2a3a', '#3a4a7a', '#d8c8a0', '#1a1a1a'], 11),
    shoes: '#1a1a1a', hat: n % 9 === 0 ? 'cap' : n % 13 === 0 ? 'hat' : undefined, hatColor: pick(TOPS, 17), glasses: n % 6 === 0, robe: n % 8 === 3,
    size: n % 10 === 0 ? 'tall' : 'adult',
  }
}

function frameOf(actor: Actor): number {
  return actor.moving ? 1 + (Math.floor(actor.step) % 4) : Math.floor(actor.step) % 3 === 2 ? 5 : 0
}

function person(context: CanvasRenderingContext2D, key: string, look: Chibi, actor: Actor, camX: number, camY: number, dir: Dir = actor.dir, alpha = 1) {
  const canvas = chibi(`vg:${key}`, look, { dir, frame: frameOf(actor) }, OUT)
  context.globalAlpha = alpha
  context.fillStyle = 'rgba(0,0,0,0.3)'
  context.fillRect(Math.round(actor.x - camX - 5), Math.round(actor.y - camY + 2), 10, 2)
  context.drawImage(canvas, Math.round(actor.x - camX - CHIBI_W / 2), Math.round(actor.y - camY - CHIBI_H + 4))
  context.globalAlpha = 1
}

export function playerLook(look: LookId): Chibi {
  return LOOKS[look]
}

// ---- Pixel text, larger ----

const signs = new Map<string, HTMLCanvasElement>()
/** [text] in the pixel font at [scale], with a glow; kept once made. */
function sign(text: string, color: string, glow: string, scale: number): HTMLCanvasElement {
  const key = `${text}|${color}|${glow}|${scale}`
  let canvas = signs.get(key)
  if (!canvas) {
    const small = document.createElement('canvas')
    small.width = text.length * 4 + 2
    small.height = 7
    const c = small.getContext('2d')!
    write(c, text, 1, 1, color)
    canvas = document.createElement('canvas')
    canvas.width = small.width * scale + 8
    canvas.height = small.height * scale + 8
    const big = canvas.getContext('2d')!
    big.imageSmoothingEnabled = false
    big.shadowColor = glow
    big.shadowBlur = 4
    big.drawImage(small, 4, 4, small.width * scale, small.height * scale)
    big.shadowBlur = 0
    big.drawImage(small, 4, 4, small.width * scale, small.height * scale)
    signs.set(key, canvas)
  }
  return canvas
}

const NAMES: Record<CasinoId, string> = { horseshoe: 'LUCKY HORSESHOE', rose: 'DESERT ROSE', oasis: 'OASIS GRAND', comet: 'NEON COMET', monarch: 'THE MONARCH' }

// ---- The strip ----

const hash = (n: number) => {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b)
  x ^= x >>> 13
  x = Math.imul(x, 0xc2b2ae35)
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296
}

function drawStrip(context: CanvasRenderingContext2D, world: World, camX: number, camY: number, W: number, H: number, look: LookId) {
  const t = world.time
  // The sky, and the far towers.
  const sky = context.createLinearGradient(0, 0, 0, 7 * T)
  sky.addColorStop(0, '#0a0620')
  sky.addColorStop(1, '#3a1650')
  context.fillStyle = sky
  context.fillRect(0, 0, W, H)
  for (let i = 0; i < 60; i++) {
    const x = ((hash(i) * 900 - camX * 0.1) % 900 + 900) % 900
    if (x > W) continue
    context.fillStyle = hash(i + 99) > 0.8 && Math.sin(t * 3 + i) > 0.6 ? '#ffffff' : '#8a7ab8'
    context.fillRect(Math.round(x), Math.round(hash(i + 7) * 50), 1, 1)
  }
  for (let i = 0; i < 40; i++) {
    const x = Math.round(i * 46 - camX * 0.35) % 1840
    if (x < -40 || x > W) continue
    const h = 30 + hash(i + 3) * 50
    context.fillStyle = '#1a1030'
    context.fillRect(x, 7 * T - h - camY, 30 + hash(i) * 14, h)
    context.fillStyle = '#ffd27a55'
    for (let wy = 0; wy < h - 8; wy += 6) for (let wx = 3; wx < 26; wx += 6) if (hash(i * 97 + wy * 7 + wx) > 0.6) context.fillRect(x + wx, 7 * T - h - camY + wy + 4, 2, 2)
  }
  // The buildings.
  for (const place of STRIP_PLACES) {
    const left = place.from * T - camX
    const width = (place.to - place.from + 1) * T
    if (left > W || left + width < 0) continue
    const top = (place.place === 'motel' || place.place === 'shop' ? 3 : 1) * T - camY
    const bottom = (STRIP_DOOR_ROW + 1) * T - camY
    const colors = place.place === 'motel' ? { wall: '#4a3a5a', trim: '#8a7a9a', neon: '#ff5a5a', neon2: '#5affc8' } : place.place === 'shop' ? { wall: '#2a4a3a', trim: '#6ac89a', neon: '#ffd23f', neon2: '#ff6fae' } : CASINOS[place.place as CasinoId].colors
    context.fillStyle = colors.wall
    context.fillRect(left, top, width, bottom - top)
    context.fillStyle = colors.trim
    context.fillRect(left, top, width, 2)
    context.fillRect(left, bottom - 18, width, 1)
    // Windows, lit at random.
    for (let wy = top + 8; wy < bottom - 26; wy += 9) {
      for (let wx = left + 6; wx < left + width - 8; wx += 10) {
        const on = hash(Math.round(wx + camX) * 13 + wy * 7) > 0.45
        context.fillStyle = on ? '#ffe7a0' : '#141022'
        context.fillRect(wx, wy, 5, 5)
      }
    }
    // The sign, flickering a little.
    const text = place.place === 'motel' ? 'MOTEL' : place.place === 'shop' ? 'COSTUMES' : NAMES[place.place as CasinoId]
    const flick = Math.sin(t * 9 + place.door) > 0.97 ? 0.4 : 1
    const scale = text.length > 9 ? 2 : 3
    const art = sign(text, colors.neon, colors.neon, scale)
    context.globalAlpha = flick
    context.drawImage(art, Math.round(left + width / 2 - art.width / 2), top - (place.place === 'motel' || place.place === 'shop' ? 4 : 2))
    context.globalAlpha = 1
    // Bulbs running along the edge of a casino's sign.
    if (place.place !== 'motel' && place.place !== 'shop') {
      for (let bx = left + 4; bx < left + width - 4; bx += 6) {
        const lit = (Math.floor(t * 6) + Math.round((bx + camX) / 6)) % 3 === 0
        context.fillStyle = lit ? colors.neon2 : '#3a2a1a'
        context.fillRect(bx, top + art.height - 4, 2, 2)
      }
    }
    // The door, an awning over it.
    const doorX = place.door * T - camX
    context.fillStyle = '#ffe9a8'
    context.fillRect(doorX + 2, bottom - 16, T - 4, 16)
    context.fillStyle = '#c8a060'
    context.fillRect(doorX + 7, bottom - 16, 2, 16)
    context.fillStyle = colors.neon
    context.fillRect(doorX - 6, bottom - 22, T + 12, 5)
    context.fillStyle = colors.neon2
    for (let s = 0; s < T + 12; s += 4) context.fillRect(doorX - 6 + s, bottom - 18, 2, 2)
  }
  // Palms and lamps between them.
  for (let x = 0; x < world.plan.w; x += 6) {
    const px = x * T + 12 - camX
    if (px < -20 || px > W + 20) continue
    const base = (STRIP_DOOR_ROW + 1) * T - camY + 4
    if (x % 12 === 0) {
      context.fillStyle = '#6a4a2a'
      context.fillRect(px, base - 34, 3, 34)
      context.fillStyle = '#2f8f3a'
      for (const [dx, dy] of [[-8, 0], [8, 0], [-6, -3], [6, -3], [0, -4]]) context.fillRect(px + 1 + dx - 4, base - 36 + dy, 9, 2)
    } else {
      context.fillStyle = '#4a4a5a'
      context.fillRect(px, base - 30, 2, 30)
      context.fillStyle = '#fff2b0'
      context.fillRect(px - 2, base - 32, 6, 3)
      context.fillStyle = 'rgba(255,240,170,0.10)'
      context.fillRect(px - 10, base - 4, 22, 10)
    }
  }
  // The pavement and the road.
  for (let y = STRIP_DOOR_ROW + 1; y < world.plan.h; y++) {
    for (let x = Math.floor(camX / T); x <= Math.floor((camX + W) / T); x++) {
      const sx = x * T - camX
      const sy = y * T - camY
      if (y <= 9) {
        context.fillStyle = (x + y) % 2 ? '#5a5466' : '#625c70'
        context.fillRect(sx, sy, T, T)
        if (y === 9) {
          context.fillStyle = '#8a8496'
          context.fillRect(sx, sy + T - 2, T, 2)
        }
      } else {
        context.fillStyle = '#1e1c26'
        context.fillRect(sx, sy, T, T)
        if (y === 10 && x % 3 === 0) {
          context.fillStyle = '#d8c860'
          context.fillRect(sx, sy + T - 1, 8, 2)
        }
      }
    }
  }
  // Cars going by.
  for (let i = 0; i < 6; i++) {
    const speed = 50 + hash(i) * 40
    const dir = i % 2 ? 1 : -1
    const span = world.plan.w * T + 200
    const x = ((((dir * t * speed + hash(i + 5) * span) % span) + span) % span) - 100 - camX
    if (x < -40 || x > W + 10) continue
    const y = (i % 2 ? 10.15 : 10.95) * T - camY
    context.fillStyle = TOPS[i % TOPS.length]!
    context.fillRect(Math.round(x), Math.round(y), 26, 9)
    context.fillStyle = '#9ad8ff'
    context.fillRect(Math.round(x + 7), Math.round(y + 1), 10, 3)
    context.fillStyle = '#111'
    context.fillRect(Math.round(x + 3), Math.round(y + 8), 5, 3)
    context.fillRect(Math.round(x + 18), Math.round(y + 8), 5, 3)
    context.fillStyle = dir > 0 ? '#fff6b0' : '#ff3a3a'
    context.fillRect(Math.round(dir > 0 ? x + 25 : x), Math.round(y + 3), 1, 2)
  }
  // People, by their feet.
  const all: { y: number; paint: () => void }[] = []
  for (const walker of world.walkers) all.push({ y: walker.y, paint: () => person(context, `p${walker.look}`, patron(walker.look), walker, camX, camY) })
  all.push({ y: world.player.y, paint: () => person(context, `me:${look}`, playerLook(look), world.player, camX, camY) })
  all.sort((a, b) => a.y - b.y).forEach(each => each.paint())
}

// ---- A casino floor ----

const carpets = new Map<string, HTMLCanvasElement>()
function carpetTile(casino: CasinoId): HTMLCanvasElement {
  let tile = carpets.get(casino)
  if (!tile) {
    const colors = CASINOS[casino].colors
    tile = document.createElement('canvas')
    tile.width = T
    tile.height = T
    const c = tile.getContext('2d')!
    c.fillStyle = colors.carpet
    c.fillRect(0, 0, T, T)
    c.fillStyle = colors.pattern
    // A diamond and four dots: the loud carpet of a casino.
    for (let i = 0; i < 4; i++) {
      c.fillRect(8 - i, 4 + i, 1 + i * 2, 1)
      c.fillRect(8 - i, 11 - i, 1 + i * 2, 1)
    }
    c.globalAlpha = 0.5
    c.fillRect(0, 0, 1, 1)
    c.fillRect(15, 15, 1, 1)
    c.fillRect(0, 15, 1, 1)
    c.fillRect(15, 0, 1, 1)
    c.globalAlpha = 1
    carpets.set(casino, tile)
  }
  return tile
}

export const STAFF_LOOKS: Record<Staff['kind'], Chibi> = { guard: GUARD, boss: BOSS, dealer: DEALER, cashier: CASHIER }

/** What [who] sees, as a fan stopped by walls and bandits. */
function cone(context: CanvasRenderingContext2D, world: World, who: Staff, camX: number, camY: number, color: string) {
  const range = SIGHT[who.kind]
  const face = { up: -Math.PI / 2, down: Math.PI / 2, left: Math.PI, right: 0 }[who.dir]
  const spread = (50 * Math.PI) / 180
  context.fillStyle = color
  context.beginPath()
  context.moveTo(who.x - camX, who.y - 8 - camY)
  for (let i = 0; i <= 12; i++) {
    const a = face - spread + (i / 12) * spread * 2
    let far = 0
    while (far < range) {
      far += 4
      const x = who.x + Math.cos(a) * far
      const y = who.y - 8 + Math.sin(a) * far
      if (blocksSight(world.plan, Math.floor(x / T), Math.floor(y / T))) break
    }
    context.lineTo(who.x + Math.cos(a) * far - camX, who.y - 8 + Math.sin(a) * far - camY)
  }
  context.closePath()
  context.fill()
}

function drawCasino(context: CanvasRenderingContext2D, world: World, camX: number, camY: number, W: number, H: number, look: LookId) {
  const plan = world.plan
  const casino = plan.casino!
  const colors = CASINOS[casino].colors
  const t = world.time
  context.fillStyle = colors.wall
  context.fillRect(0, 0, W, H)
  const x0 = Math.max(0, Math.floor(camX / T))
  const y0 = Math.max(0, Math.floor(camY / T))
  const x1 = Math.min(plan.w - 1, Math.floor((camX + W) / T))
  const y1 = Math.min(plan.h - 1, Math.floor((camY + H) / T))
  const carpet = carpetTile(casino)
  // The floor first.
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const c = tileAt(plan, x, y)
      const sx = x * T - camX
      const sy = y * T - camY
      if (c === '#' || c === 'O' || c === 'W') {
        context.fillStyle = colors.wall
        context.fillRect(sx, sy, T, T)
        context.fillStyle = colors.trim
        if (tileAt(plan, x, y + 1) !== '#' && y < plan.h - 1) {
          context.fillRect(sx, sy + T - 3, T, 1)
          // Wall lights.
          if (x % 4 === 0) {
            context.fillStyle = colors.neon2
            context.fillRect(sx + 7, sy + 5, 2, 2)
            context.fillStyle = 'rgba(255,255,255,0.08)'
            context.fillRect(sx + 3, sy + 8, 10, 8)
          }
        }
        if (c === 'W' || c === 'O') {
          context.fillStyle = c === 'W' ? '#3a6ea8' : '#5a5a66'
          context.fillRect(sx + 2, sy + 2, T - 4, T - 2)
          context.fillStyle = '#c8c8d0'
          context.fillRect(sx + T - 5, sy + 9, 2, 2)
          if (c === 'W') write(context, 'WC', sx + 4, sy + 4, '#ffffff')
          else {
            // A badge.
            context.fillStyle = '#ffd23f'
            context.fillRect(sx + 6, sy + 4, 4, 5)
            context.fillRect(sx + 7, sy + 9, 2, 1)
          }
        }
        continue
      }
      if (c === 'c' || c === 'x') {
        context.fillStyle = '#2a2a2a'
        context.fillRect(sx, sy, T, T)
        context.fillStyle = '#3a3a3a'
        context.fillRect(sx, sy, T, 1)
        continue
      }
      context.drawImage(carpet, sx, sy)
      if (c === 'E') {
        context.fillStyle = '#2a2a2a'
        context.fillRect(sx, sy, T, T)
        context.fillStyle = '#4fd86a'
        context.fillRect(sx, sy, T, 2)
      }
    }
  }
  // Exit sign over the way out.
  const exit = plan.spawn
  write(context, 'EXIT', exit.x - camX - 7, plan.h * T - T - camY - 6, '#4fd86a', '#0a2a10')

  // Tables: felt, a wood rim, chips and cards.
  for (const table of plan.tables) {
    const sx = table.x * T - camX
    const sy = table.y * T - camY
    const w = table.w * T
    const h = table.h * T
    context.fillStyle = '#5a3418'
    context.fillRect(sx - 1, sy + 2, w + 2, h - 2)
    context.fillRect(sx + 2, sy - 1, w - 4, h + 2)
    context.fillStyle = table.kind === 'poker' ? '#1f5f8a' : '#1f6f43'
    context.fillRect(sx + 2, sy + 2, w - 4, h - 4)
    context.fillStyle = '#ffffff22'
    context.fillRect(sx + 4, sy + h / 2 - 1, w - 8, 1)
    if (table.kind === 'blackjack') {
      for (let i = 0; i < 3; i++) {
        context.fillStyle = '#f4f4f4'
        context.fillRect(sx + 7 + i * 14, sy + h - 11, 5, 7)
        context.fillStyle = ['#d7263d', '#3a6ea8', '#2a2a2a'][i]!
        context.fillRect(sx + 8 + i * 14, sy + h - 14, 3, 2)
      }
      // The shoe.
      context.fillStyle = '#c8a060'
      context.fillRect(sx + w - 10, sy + 4, 6, 5)
    } else {
      for (let i = 0; i < 5; i++) {
        context.fillStyle = '#f4f4f4'
        context.fillRect(sx + 14 + i * 7, sy + h / 2 - 5, 5, 7)
      }
      context.fillStyle = '#ffd23f'
      context.fillRect(sx + w / 2 - 2, sy + h / 2 + 5, 4, 3)
    }
  }

  // Tall things, people and staff in the order of their feet.
  const all: { y: number; paint: () => void }[] = []
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const c = tileAt(plan, x, y)
      const sx = x * T - camX
      const sy = y * T - camY
      if (c === 'S') {
        all.push({ y: y * T + T - 2, paint: () => {
          context.fillStyle = '#2a2a34'
          context.fillRect(sx + 1, sy - 8, T - 2, T + 7)
          context.fillStyle = colors.trim
          context.fillRect(sx + 1, sy - 8, T - 2, 2)
          const on = (Math.floor(t * 4) + x * 3 + y) % 5
          context.fillStyle = ['#ff5a5a', '#ffd23f', '#5affc8', '#b06aff', '#ffffff'][on]!
          context.fillRect(sx + 3, sy - 5, T - 6, 2)
          context.fillStyle = '#e8f4ff'
          context.fillRect(sx + 3, sy - 1, T - 6, 6)
          context.fillStyle = '#d7263d'
          context.fillRect(sx + 4, sy + 1, 2, 2)
          context.fillRect(sx + 7, sy + 1, 2, 2)
          context.fillRect(sx + 10, sy + 1, 2, 2)
          context.fillStyle = '#8a8a96'
          context.fillRect(sx + 3, sy + 7, T - 6, 4)
          context.fillStyle = '#c0c0c0'
          context.fillRect(sx + T - 2, sy - 2, 1, 6)
          context.fillStyle = '#d7263d'
          context.fillRect(sx + T - 3, sy - 4, 3, 2)
        } })
      } else if (c === 'p') {
        all.push({ y: y * T + T - 3, paint: () => {
          context.fillStyle = '#8a5a3a'
          context.fillRect(sx + 4, sy + 8, 8, 7)
          context.fillStyle = '#6a3a2a'
          context.fillRect(sx + 4, sy + 14, 8, 1)
          context.fillStyle = '#2f7f3a'
          for (const [dx, dy, w] of [[1, 0, 14], [3, -4, 10], [0, -8, 7], [9, -8, 7], [5, -12, 6], [2, 4, 12]] as const) context.fillRect(sx + dx, sy + dy, w, 3)
          context.fillStyle = '#5fbf5a'
          for (const [dx, dy] of [[3, 0], [5, -4], [2, -8], [11, -8], [7, -12], [10, 4]] as const) context.fillRect(sx + dx, sy + dy, 3, 1)
        } })
      } else if (c === 'r') {
        context.fillStyle = '#5a3418'
        context.fillRect(sx, sy, T, T)
        context.fillStyle = '#8a5a2a'
        context.fillRect(sx, sy, 3, T)
        context.fillStyle = ['#4fd86a', '#d7263d', '#ffd23f', '#9ad8ff'][(x + y) % 4]!
        context.fillRect(sx + 9, sy + 3, 2, 5)
        context.fillRect(sx + 12, sy + 8, 2, 5)
      } else if (c === 'C') {
        all.push({ y: y * T + T - 1, paint: () => {
          context.fillStyle = '#6a4a2a'
          context.fillRect(sx, sy + 4, T, T - 4)
          context.fillStyle = '#c8a060'
          context.fillRect(sx, sy + 4, T, 2)
          context.fillStyle = '#d8b860'
          for (let b = 1; b < T; b += 4) context.fillRect(sx + b, sy - 14, 1, 18)
          context.fillRect(sx, sy - 14, T, 1)
        } })
      }
    }
  }
  // Cones under the people.
  const chase = world.alert.mode !== 'calm'
  for (const who of world.staff) {
    if (who.kind === 'guard' || who.kind === 'boss') cone(context, world, who, camX, camY, chase ? 'rgba(255,60,60,0.16)' : who.sees ? 'rgba(255,200,60,0.22)' : 'rgba(255,240,170,0.10)')
  }
  for (const walker of world.walkers) all.push({ y: walker.y, paint: () => person(context, `p${walker.look}`, patron(walker.look), walker, camX, camY) })
  for (const who of world.staff) all.push({ y: who.y, paint: () => person(context, `s:${who.kind}`, STAFF_LOOKS[who.kind], who, camX, camY) })
  const p = world.player
  all.push({ y: p.y, paint: () => person(context, `me:${look}`, playerLook(look), p, camX, camY, p.dir, p.hidden ? 0.45 : 1) })
  all.sort((a, b) => a.y - b.y).forEach(each => each.paint())

  // Alarm marks over the staff, and the meter of being known.
  for (const who of world.staff) {
    if (who.kind !== 'guard' && who.kind !== 'boss' && who.kind !== 'cashier') continue
    if (chase && who.kind === 'guard') write(context, '!', who.x - camX - 1, who.y - camY - 34, '#ff3a3a', '#000')
    else if (who.sees && world.alert.meter > 0.05) write(context, '?', who.x - camX - 1, who.y - camY - 34, '#ffd23f', '#000')
  }
  if (world.alert.mode === 'calm' && world.alert.meter > 0.02) {
    const w = 16
    context.fillStyle = '#000'
    context.fillRect(Math.round(p.x - camX - w / 2 - 1), Math.round(p.y - camY - 33), w + 2, 4)
    context.fillStyle = world.alert.meter > 0.66 ? '#ff3a3a' : '#ffd23f'
    context.fillRect(Math.round(p.x - camX - w / 2), Math.round(p.y - camY - 32), Math.round(w * world.alert.meter), 2)
  }
  // The room dims at the edges, lights pooled on the tables.
  const glow = context.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.7)
  glow.addColorStop(0, 'rgba(0,0,0,0)')
  glow.addColorStop(1, chase ? 'rgba(90,0,0,0.38)' : 'rgba(0,0,0,0.35)')
  context.fillStyle = glow
  context.fillRect(0, 0, W, H)
}

/** Paints [world] with the camera at [camX], [camY]. */
export function paintWorld(context: CanvasRenderingContext2D, world: World, camX: number, camY: number, W: number, H: number, look: LookId) {
  context.imageSmoothingEnabled = false
  if (world.plan.kind === 'strip') drawStrip(context, world, camX, camY, W, H, look)
  else drawCasino(context, world, camX, camY, W, H, look)
}

/** A look drawn small, for the shop and the HUD. */
export function lookPicture(look: LookId): HTMLCanvasElement {
  return chibi(`vg:me:${look}`, LOOKS[look], { dir: 'down', frame: 0 }, OUT)
}
