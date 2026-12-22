import { sprite } from '../pixels'
import { capOf, H, HEX, hexAt, isTown, upgradeCost, W, type Base, type Game, type Owner, type Squad } from './logic'

/*
 * Takeover drawn: a sea seen from above, with islands made of hexes, each hex coloured by the army
 * holding it, raised a little over a sandy shore; towns as camps of tents, barracks or concrete
 * bunkers with their army's flag; soldiers counted on every hex; squads marching as little soldiers
 * over land and sailing as boats over the sea. All in pixels at 240 × 360.
 */

export const COLOR: Record<Owner, string> = { 0: '#a3a3a3', 1: '#3b82f6', 2: '#ef4444', 3: '#facc15' }
/** The colour of a hex's top, by who holds it (grey land is a muted green, as nobody's yet). */
const FILL: Record<Owner, string> = { 0: '#8fa37a', 1: '#4f8ff7', 2: '#ef5b5b', 3: '#f6cf3a' }
const EDGE: Record<Owner, string> = { 0: '#6d8159', 1: '#2563eb', 2: '#c53030', 3: '#c99a12' }
const SIDE: Record<Owner, string> = { 0: '#55663f', 1: '#1e40af', 2: '#8f1d1d', 3: '#8a6a0a' }
const DARK: Record<Owner, string> = { 0: '#6b6b6b', 1: '#1d4ed8', 2: '#991b1b', 3: '#a16207' }
const LIGHT: Record<Owner, string> = { 0: '#e5e5e5', 1: '#bfdbfe', 2: '#fecaca', 3: '#fef9c3' }

export type Flash = { x: number; y: number; life: number; color: string; kind: 'ring' | 'puff' | 'shot'; fromX?: number; fromY?: number }

export type View = {
  time: number
  /** Hexes chosen to send from. */
  chosen: number[]
  /** Where the finger is while dragging from the chosen hexes. */
  pointer?: { x: number; y: number }
  /** The hex under the finger while dragging. */
  aim?: number
  flashes: Flash[]
  /** Little things on the land and in the sea, laid out once from the seed. */
  decor: { trees: [number, number][]; waves: [number, number][]; reefs: [number, number][] }
}

/** Lays out trees on plain land, waves and reefs in the sea. */
export function decorate(game: Game, seed: string): View['decor'] {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  const rnd = () => {
    h = (h + 0x6d2b79f5) >>> 0
    let t = Math.imul(h ^ (h >>> 15), h | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const trees: [number, number][] = []
  for (const base of game.bases) {
    if (isTown(base) || rnd() < 0.35) continue
    trees.push([base.x - 6 + Math.round(rnd() * 3), base.y - 6 + Math.round(rnd() * 2)])
  }
  const waves: [number, number][] = []
  const reefs: [number, number][] = []
  for (let i = 0; i < 400 && waves.length < 70; i++) {
    const x = Math.round(rnd() * W)
    const y = Math.round(rnd() * H)
    if (!hexAt(game, x, y) && !hexAt(game, x, y + 6)) waves.push([x, y])
  }
  for (let i = 0; i < 200 && reefs.length < 8; i++) {
    const x = Math.round(rnd() * W)
    const y = Math.round(rnd() * H)
    if (game.bases.every(b => Math.hypot(b.x - x, b.y - y) > HEX + 8)) reefs.push([x, y])
  }
  return { trees, waves, reefs }
}

// ---- small pictures ----

const TREE = ['.GG.', 'GgGG', 'GGgG', '.TT.']
const TENT = ['..C..', '.CcC.', 'CcccC', 'CcDcC']
const SOLDIER = ['.h.', 'hhh', 'bbb', 'b.b']
const BOAT = ['..mm...', '.mmmm..', 'HHHHHHH', '.HHHHH.']

function hexPath(c: CanvasRenderingContext2D, x: number, y: number, r: number) {
  c.beginPath()
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3
    const px = x + Math.cos(a) * r
    const py = y + Math.sin(a) * r
    if (i) c.lineTo(px, py)
    else c.moveTo(px, py)
  }
  c.closePath()
}

function drawSea(c: CanvasRenderingContext2D, view: View) {
  const sea = c.createLinearGradient(0, 0, 0, H)
  sea.addColorStop(0, '#1f5f8f')
  sea.addColorStop(1, '#174a75')
  c.fillStyle = sea
  c.fillRect(0, 0, W, H)
  // Waves drifting and glinting.
  for (const [x, y] of view.decor.waves) {
    const phase = Math.sin(view.time * 1.5 + x * 0.3 + y * 0.1)
    if (phase < -0.2) continue
    c.fillStyle = phase > 0.7 ? '#7fb8e0' : '#3f7fae'
    c.fillRect(Math.round(x + phase * 2), y, 4, 1)
  }
  for (const [x, y] of view.decor.reefs) {
    c.fillStyle = '#2f739f'
    c.fillRect(x - 3, y - 1, 6, 3)
    c.fillStyle = '#8a8a7a'
    c.fillRect(x - 1, y, 2, 1)
  }
}

function drawLand(c: CanvasRenderingContext2D, game: Game, view: View) {
  // The shore under every island first: shallow water, then sand.
  for (const base of game.bases) {
    hexPath(c, base.x, base.y + 2, HEX + 3)
    c.fillStyle = '#2f80b0'
    c.fill()
  }
  for (const base of game.bases) {
    hexPath(c, base.x, base.y + 2, HEX + 1)
    c.fillStyle = '#e2cf91'
    c.fill()
  }
  // Each hex raised a little, its side showing below, in its holder's colours.
  for (const base of [...game.bases].sort((a, b) => a.y - b.y)) {
    hexPath(c, base.x, base.y + 2, HEX - 0.5)
    c.fillStyle = SIDE[base.owner]
    c.fill()
    hexPath(c, base.x, base.y, HEX - 0.5)
    c.fillStyle = FILL[base.owner]
    c.fill()
    c.strokeStyle = EDGE[base.owner]
    c.lineWidth = 1
    c.stroke()
    // A lighter rim on top.
    c.fillStyle = 'rgba(255,255,255,0.18)'
    c.fillRect(base.x - 5, base.y - HEX + 3, 10, 1)
  }
  for (const [x, y] of view.decor.trees) {
    const base = hexAt(game, x + 2, y + 4)
    sprite(c, TREE, x, y, { G: base && base.owner ? EDGE[base.owner] : '#3f6b35', g: base && base.owner ? SIDE[base.owner] : '#2f5528', T: '#6b4423' })
  }
}

function drawTown(c: CanvasRenderingContext2D, view: View, base: Base) {
  const { x, owner } = base
  const y = base.y - 2
  if (base.kind === 'camp') {
    sprite(c, TENT, x - 6, y - 3, { C: '#7c8a4a', c: '#a3b468', D: '#3a3f22' })
    sprite(c, TENT, x, y - 1, { C: '#7c8a4a', c: '#a3b468', D: '#3a3f22' })
  } else if (base.kind === 'barracks') {
    c.fillStyle = '#9b7a56'
    c.fillRect(x - 6, y - 2, 12, 6)
    c.fillStyle = '#5e4630'
    c.fillRect(x - 7, y - 5, 14, 3)
    c.fillStyle = '#efe2b5'
    c.fillRect(x - 4, y, 2, 2)
    c.fillRect(x + 2, y, 2, 2)
  } else {
    c.fillStyle = '#9a9a90'
    c.beginPath()
    c.arc(x, y + 3, 6, Math.PI, 0)
    c.fill()
    c.fillStyle = '#2b2b2b'
    c.fillRect(x - 4, y + 1, 8, 1)
    c.fillStyle = '#4b4b4b'
    c.fillRect(x + 3, y + 1, 5, 1)
  }
  // The flag.
  const wave = Math.floor(view.time * 4 + base.id) % 2
  c.fillStyle = '#3a2a1c'
  c.fillRect(x + 5, y - 10, 1, 9)
  c.fillStyle = owner ? COLOR[owner] : '#f4f4f4'
  c.fillRect(x + 6, y - 10, 5, 3 - wave)
  c.fillRect(x + 6, y - 10 + 3 - wave, 3, wave + 1)
  for (let i = 0; i < base.level; i++) {
    c.fillStyle = '#ffe14a'
    c.fillRect(x - 8 + i * 3, y - 8, 2, 2)
  }
}

function drawCount(c: CanvasRenderingContext2D, base: Base) {
  const troops = Math.floor(base.troops)
  if (!isTown(base) && troops < 1) return
  const label = String(troops)
  c.font = isTown(base) ? 'bold 7px monospace' : 'bold 6px monospace'
  c.textBaseline = 'top'
  const width = c.measureText(label).width
  const lx = Math.round(base.x - width / 2)
  const ly = isTown(base) ? base.y + 4 : base.y - 3
  c.fillStyle = 'rgba(15,15,25,0.72)'
  c.fillRect(lx - 1, ly - 1, width + 2, isTown(base) ? 8 : 7)
  c.fillStyle = base.troops >= capOf(base) - 0.5 && base.owner ? LIGHT[base.owner] : '#ffffff'
  c.fillText(label, lx, ly)
}

function drawSquad(c: CanvasRenderingContext2D, game: Game, view: View, squad: Squad) {
  const target = game.bases.find(b => b.id === squad.to)!
  const angle = Math.atan2(target.y - squad.y, target.x - squad.x)
  const onLand = !!hexAt(game, squad.x, squad.y)
  if (onLand) {
    // Soldiers in a block: rows across the way they walk.
    const shown = Math.min(9, squad.count)
    const colors = { h: DARK[squad.owner], b: COLOR[squad.owner] }
    const step = Math.floor(view.time * 8 + squad.id) % 2
    for (let i = 0; i < shown; i++) {
      const back = -Math.floor(i / 3) * 4
      const side = ((i % 3) - 1) * 4
      const sx = squad.x + Math.cos(angle) * back - Math.sin(angle) * side
      const sy = squad.y + Math.sin(angle) * back + Math.cos(angle) * side
      sprite(c, step && i % 2 ? SOLDIER.slice(0, 3).concat(['.b.']) : SOLDIER, sx - 1, sy - 2, colors)
    }
  } else {
    // A boat with a wake behind it, bigger for more soldiers.
    const boats = Math.min(3, Math.ceil(squad.count / 8))
    for (let i = 0; i < boats; i++) {
      const back = -i * 8
      const bx = squad.x + Math.cos(angle) * back + (i % 2 ? -Math.sin(angle) * 5 : 0)
      const by = squad.y + Math.sin(angle) * back + (i % 2 ? Math.cos(angle) * 5 : 0)
      c.fillStyle = 'rgba(255,255,255,0.5)'
      c.fillRect(Math.round(bx - Math.cos(angle) * 6) - 1, Math.round(by - Math.sin(angle) * 6), 3, 1)
      const bob = Math.floor(view.time * 3 + squad.id + i) % 2
      sprite(c, BOAT, bx - 3, by - 3 + bob, { H: DARK[squad.owner], m: COLOR[squad.owner] })
    }
  }
  if (squad.count > 1) {
    const label = String(squad.count)
    c.font = 'bold 6px monospace'
    c.textBaseline = 'top'
    const width = c.measureText(label).width
    c.fillStyle = 'rgba(15,15,25,0.7)'
    c.fillRect(Math.round(squad.x - width / 2) - 1, Math.round(squad.y) - 11, width + 2, 7)
    c.fillStyle = LIGHT[squad.owner]
    c.fillText(label, Math.round(squad.x - width / 2), Math.round(squad.y) - 11)
  }
}

export function paint(c: CanvasRenderingContext2D, game: Game, view: View) {
  c.imageSmoothingEnabled = false
  drawSea(c, view)
  drawLand(c, game, view)
  // Rings round the chosen hexes and the one aimed at.
  for (const base of game.bases) {
    const chosen = view.chosen.includes(base.id)
    const aimed = view.aim === base.id && !chosen
    if (!chosen && !aimed) continue
    hexPath(c, base.x, base.y, HEX - 1.5)
    c.strokeStyle = chosen ? '#ffffff' : base.owner === 1 ? '#ffffff' : '#ffb3b3'
    c.lineWidth = chosen ? 2 : 1
    c.setLineDash(aimed ? [2, 2] : [])
    c.lineDashOffset = -view.time * 10
    c.stroke()
    c.setLineDash([])
    c.lineWidth = 1
  }
  for (const base of game.bases) if (isTown(base)) drawTown(c, view, base)
  // A player's hex that could be built up shows an arrow.
  for (const base of game.bases) {
    const cost = upgradeCost(base)
    if (base.owner !== 1 || cost === undefined || !isTown(base) || base.troops < capOf(base) - 0.5 || base.troops < cost + 1) continue
    const bob = Math.floor(view.time * 3) % 2
    c.fillStyle = '#ffe14a'
    c.fillRect(base.x - 11, base.y - 4 - bob, 3, 1)
    c.fillRect(base.x - 10, base.y - 5 - bob, 1, 4)
  }
  for (const base of game.bases) drawCount(c, base)
  // Faint lines where squads go.
  c.strokeStyle = 'rgba(255,255,255,0.14)'
  for (const squad of game.squads) {
    const target = game.bases.find(b => b.id === squad.to)!
    c.beginPath()
    c.moveTo(squad.x, squad.y)
    c.lineTo(target.x, target.y)
    c.stroke()
  }
  // Arrows from the chosen hexes to the finger while dragging.
  if (view.pointer && view.chosen.length) {
    const aim = view.aim !== undefined ? game.bases.find(b => b.id === view.aim) : undefined
    const to = aim ?? view.pointer
    c.strokeStyle = 'rgba(255,255,255,0.9)'
    c.setLineDash([3, 3])
    c.lineDashOffset = -view.time * 20
    for (const id of view.chosen) {
      const from = game.bases.find(b => b.id === id)
      if (!from || from === aim) continue
      c.beginPath()
      c.moveTo(from.x, from.y)
      c.lineTo(to.x, to.y)
      c.stroke()
    }
    c.setLineDash([])
  }
  for (const squad of game.squads) drawSquad(c, game, view, squad)
  for (const flash of view.flashes) {
    c.globalAlpha = Math.max(0, Math.min(1, flash.life * 2))
    if (flash.kind === 'ring') {
      hexPath(c, flash.x, flash.y, HEX + 6 - flash.life * 8)
      c.strokeStyle = flash.color
      c.lineWidth = 2
      c.stroke()
      c.lineWidth = 1
    } else if (flash.kind === 'puff') {
      c.fillStyle = flash.color
      const r = 3 + (1 - flash.life) * 5
      for (let i = 0; i < 6; i++) c.fillRect(Math.round(flash.x + Math.cos(i) * r), Math.round(flash.y + Math.sin(i * 2) * r), 2, 2)
    } else {
      c.strokeStyle = '#fff3a0'
      c.beginPath()
      c.moveTo(flash.fromX!, flash.fromY!)
      c.lineTo(flash.x, flash.y)
      c.stroke()
    }
    c.globalAlpha = 1
  }
}

/** The hex at a point of the screen, if any. */
export const baseAt = hexAt
