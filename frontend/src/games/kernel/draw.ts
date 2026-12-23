import { area, bladeAngle, CHARGE, has, roomsOf, TILE, tileAt, VEC, VIEW_H, VIEW_W, type Foe, type Game } from '../quest/engine'
import { noise } from '../quest/paint'
import type { Actor } from '../quest/cine'
import { drawWorld, HUD_H, SCREEN_H, SCREEN_W, type Grade, type Light, type Look } from '../quest/view'
import { write } from '../retro/gfx'
import { chipColors, foeSprite, heroSprite, heroSwim, iconSprite, npcSprite } from './sprites'
import { goal } from './story'
import { groundTile, pegsUp, shadowTile, tallTile, THEMES } from './tiles'
import { CHIPS } from './world'

export { SCREEN_H, SCREEN_W }

/**
 * How Kernel Quest looks: the painted Grid and its sectors (tiles.ts), its programs and foes
 * (sprites.ts), and over them the blade's sweep of light, glows, cells and the bar at the top.
 */
const OUT = '#060a14'

function px(context: CanvasRenderingContext2D, color: string, x: number, y: number, w = 1, h = 1) {
  context.fillStyle = color
  context.fillRect(Math.round(x), Math.round(y), w, h)
}

/** A ring of single pixels: a shock along the floor, the spin's sweep. */
function ring(context: CanvasRenderingContext2D, color: string, x: number, y: number, r: number, squash = 1) {
  context.fillStyle = color
  const steps = Math.max(12, Math.round(r * 2.2))
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2
    context.fillRect(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r * squash), 2, 2)
  }
}

function shadow(context: CanvasRenderingContext2D, x: number, y: number, w: number) {
  context.fillStyle = 'rgba(0,0,0,0.3)'
  context.fillRect(Math.round(x - w / 2) + 1, Math.round(y) - 1, w - 2, 1)
  context.fillRect(Math.round(x - w / 2), Math.round(y), w, 2)
  context.fillRect(Math.round(x - w / 2) + 1, Math.round(y) + 2, w - 2, 1)
}

function flame(context: CanvasRenderingContext2D, x: number, y: number, t: number, size = 1, colors = ['#1a8aff', '#40e0ff', '#e0ffff']) {
  const flick = Math.floor(t * 12 + x) % 3
  px(context, colors[0]!, x - 3 * size, y - 4 * size, 6 * size, 5 * size)
  px(context, colors[0]!, x - 2 * size, y - (7 + flick) * size, 4 * size, 4 * size)
  px(context, colors[1]!, x - 2 * size, y - 4 * size, 4 * size, 4 * size)
  px(context, colors[1]!, x - 1 * size, y - (6 + flick) * size, 2 * size, 3 * size)
  px(context, colors[2]!, x - 1 * size, y - 3 * size, 2 * size, 2 * size)
}

function drawCanvas(context: CanvasRenderingContext2D, canvas: HTMLCanvasElement, x: number, foot: number, alpha = 1) {
  if (alpha < 1) context.globalAlpha = alpha
  context.drawImage(canvas, Math.round(x - canvas.width / 2), Math.round(foot - canvas.height))
  if (alpha < 1) context.globalAlpha = 1
}

// ── The hero ────────────────────────────────────────────────────────────────

function drawSword(context: CanvasRenderingContext2D, g: Game) {
  const s = g.save
  const a = bladeAngle(g)
  const hx = s.x + Math.cos(a) * 4
  const hy = s.y - 2 + Math.sin(a) * 4
  for (let r = 0; r <= 18; r++) {
    const x = hx + Math.cos(a) * r
    const y = hy + Math.sin(a) * r
    if (r < 3) { px(context, '#5a6472', x - 1, y - 1, 3, 3); continue }
    px(context, '#0a6a8a', x - 1, y - 1, 3, 3)
  }
  for (let r = 3; r <= 17; r++) px(context, r > 14 ? '#ffffff' : '#80f0ff', hx + Math.cos(a) * r, hy + Math.sin(a) * r, 1, 1)
  // A trail behind the sweep.
  const back = g.spin > 0 ? 0.9 : 0.5
  for (let k = 1; k <= 3; k++) {
    const b = a - (k * back) / 3 * (g.spin > 0 ? 1 : 1)
    context.globalAlpha = 0.5 - k * 0.13
    for (let r = 10; r <= 18; r += 2) px(context, '#60e8ff', hx + Math.cos(b) * r, hy + Math.sin(b) * r, 2, 2)
  }
  context.globalAlpha = 1
}

function drawShield(context: CanvasRenderingContext2D, g: Game, x: number, y: number) {
  const dir = g.save.dir
  if (dir === 'up') return
  const sx = dir === 'down' ? x - 6 : x + (dir === 'right' ? 5 : -5)
  const sy = y - 6
  const w = dir === 'down' ? 6 : 3
  px(context, OUT, sx - w / 2 - 1, sy - 4, w + 2, 9)
  px(context, '#2a5a8a', sx - w / 2, sy - 3, w, 7)
  px(context, '#30e0ff', sx - 0.5, sy - 2, 1, 5)
  px(context, '#30e0ff', sx - w / 2, sy, w, 1)
}

function drawHero(context: CanvasRenderingContext2D, g: Game, x: number, y: number, t: number) {
  const s = g.save
  if (g.phase === 'dead' && g.dead > 1.2) return
  const foot = y + 7
  if (g.falling > 0) {
    const k = Math.max(0.1, g.falling / 0.5)
    const canvas = heroSprite(s.dir, 0)
    context.drawImage(canvas, Math.round(x - (canvas.width * k) / 2), Math.round(foot - 4 - canvas.height * k / 2), Math.round(canvas.width * k), Math.round(canvas.height * k))
    return
  }
  if (g.swimming) {
    drawCanvas(context, heroSwim(s.dir), x, foot - 4)
    ring(context, 'rgba(230,244,255,0.8)', x, foot - 4, 7 + Math.sin(t * 6), 0.35)
    return
  }
  const blink = g.hurt > 0 && Math.floor(t * 24) % 2 === 0
  if (blink && g.hurt < 0.6) return
  shadow(context, x, foot - 1, 10)
  const moving = g.walk > 0 && g.phase === 'play'
  const frame = moving ? 1 + (Math.floor(g.walk * 9) % 4) : 0
  if (s.dir === 'up' && has(g, 'shield')) px(context, '#2a5a8a', x + 3, y - 7, 4, 7)
  if (g.swing > 0 || g.spin > 0) {
    // The sword behind when it sweeps above the hero, in front below.
    const a = bladeAngle(g)
    const behind = Math.sin(a) < -0.2
    if (behind) drawSword(context, g)
    drawCanvas(context, heroSprite(s.dir, 0, blink), x, foot)
    if (!behind) drawSword(context, g)
  } else {
    drawCanvas(context, heroSprite(s.dir, frame, blink), x, foot)
    if (has(g, 'shield') && !g.carry && !g.holding) drawShield(context, g, x, foot)
    if (g.charge > 0.12) {
      // The sword held out, gathering: it glints when ready.
      const v = VEC[s.dir]
      const tipX = x + v.x * 14
      const tipY = y - 2 + v.y * 14
      for (let r = 4; r < 14; r++) px(context, '#80f0ff', x + v.x * r - (v.y ? 0 : 0), y - 2 + v.y * r, v.y ? 2 : 1, v.x ? 2 : 1)
      if (g.charge >= CHARGE && Math.floor(t * 16) % 2) { px(context, '#ffffff', tipX - 2, tipY, 5, 1); px(context, '#ffffff', tipX, tipY - 2, 1, 5) }
    }
  }
  if (g.carry) {
    const lift = g.lift > 0 ? g.lift * 30 : 0
    if (g.carry === 'r') { context.fillStyle = '#4a5462'; context.fillRect(x - 6, y - 26 + lift, 12, 10); context.fillStyle = '#8a98a8'; context.fillRect(x - 6, y - 26 + lift, 12, 4); context.fillStyle = '#40a8ff'; context.fillRect(x - 3, y - 20 + lift, 6, 2) }
    else if (g.carry === 'b') { context.fillStyle = '#d8dce4'; context.fillRect(x - 5, y - 26 + lift, 10, 11); context.fillStyle = '#5a606a'; context.fillRect(x - 3, y - 23 + lift, 5, 1); context.fillRect(x - 3, y - 20 + lift, 4, 1) }
    else { context.fillStyle = '#8a98a8'; context.fillRect(x - 5, y - 25 + lift, 10, 10); context.fillStyle = '#40a8ff'; context.fillRect(x - 5, y - 21 + lift, 10, 2) }
  }
  if (g.holding && g.phase === 'talk') drawCanvas(context, iconSprite(g.holding === 'prize' ? s.prizes[s.prizes.length - 1] ?? 'logic' : g.holding), x, y - 16 + Math.sin(t * 4))
}

// ── Foes ────────────────────────────────────────────────────────────────────

const TELL = ['wind', 'aim', 'draw', 'cast', 'rise', 'leap']

function drawFoe(context: CanvasRenderingContext2D, _g: Game, foe: Foe, x: number, y: number, t: number) {
  if (foe.hp <= 0) return
  const half = foe.def.half
  const foot = y + half
  const mode = foe.mode
  let alpha = 1
  if (foe.def.ghost && (mode === 'hidden' || mode === 'fade' || mode === 'appear')) alpha = mode === 'hidden' ? 0.15 : 0.5
  if ((foe.kind === 'wisp' || foe.kind === 'mole') && mode === 'hidden') alpha = 0.25
  if (foe.air > 2 || foe.def.fly) shadow(context, x, foot - 1, Math.max(8, half * 1.6))
  const tell = TELL.includes(mode) && Math.floor(t * 14) % 2 === 0
  const flash = (foe.hurt > 0 && Math.floor(t * 30) % 2 === 0) || tell
  const frame = Math.floor((t + foe.seed) * (mode === 'charge' || mode === 'rush' ? 10 : 4)) % 2
  const canvas = foeSprite({ kind: foe.kind, frame, dir: foe.dir, flash, mode, hp: foe.hp, max: foe.max })
  drawCanvas(context, canvas, x, foot - foe.air + 1, alpha)
  if (foe.burn > 0) flame(context, x + Math.sin(t * 9) * 4, foot - foe.air - half, t, 1)
  if (foe.stun > 0 || mode === 'stun' || mode === 'dazed' || mode === 'down') {
    for (let k = 0; k < 3; k++) {
      const a = t * 5 + (k * Math.PI * 2) / 3
      px(context, '#fff070', x + Math.cos(a) * (half + 2), foot - foe.air - half * 2 - 3 + Math.sin(a) * 2, 2, 2)
    }
  }
  if (mode === 'aim' || mode === 'draw') {
    px(context, OUT, x - 1, foot - foe.air - half * 2 - 12, 4, 9)
    px(context, '#ff4060', x, foot - foe.air - half * 2 - 11, 2, 5)
    px(context, '#ff4060', x, foot - foe.air - half * 2 - 5, 2, 1)
  }
}

// ── Shots, drops, effects ───────────────────────────────────────────────────

function drawShot(context: CanvasRenderingContext2D, _g: Game, shot: import('../quest/engine').Shot, x: number, y: number, t: number) {
  switch (shot.kind as string) {
    case 'rock':
      px(context, OUT, x - 3, y - 3, 6, 6); px(context, '#9a8a7a', x - 2, y - 2, 4, 4); px(context, '#c8b8a8', x - 2, y - 2, 2, 1)
      break
    case 'arrow': {
      const len = 9
      const d = Math.hypot(shot.vx, shot.vy) || 1
      for (let r = -len / 2; r <= len / 2; r++) px(context, r > len / 2 - 2 ? '#c8c8d0' : '#8a5a2a', x + (shot.vx / d) * r, y + (shot.vy / d) * r, 2, 2)
      break
    }
    case 'bone': case 'axe': {
      const a = t * 18
      const color = shot.kind === 'bone' ? '#e8e4d4' : '#a8b0b8'
      for (let r = -4; r <= 4; r++) px(context, color, x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 2)
      if (shot.kind === 'axe') px(context, '#7a5a3a', x - 1, y - 1, 3, 3)
      break
    }
    case 'spark':
      px(context, Math.floor(t * 20) % 2 ? '#ffffff' : '#80e0ff', x - 2, y - 2, 4, 4)
      px(context, '#40a0ff', x - 1, y - 3, 2, 6)
      break
    case 'feather':
      px(context, '#f0e8d8', x - 1, y - 3, 3, 6); px(context, '#8a6a42', x, y - 3, 1, 6)
      break
    case 'orb': {
      const r = 4 + Math.sin(t * 20)
      context.fillStyle = shot.mine ? 'rgba(120,255,200,0.4)' : 'rgba(140,80,255,0.4)'
      context.fillRect(x - r - 2, y - r - 2, r * 2 + 4, r * 2 + 4)
      px(context, shot.mine ? '#60ffc0' : '#8a4aff', x - r, y - r, r * 2, r * 2)
      px(context, '#ffffff', x - 2, y - 2, 3, 3)
      break
    }
    case 'flame':
      flame(context, x, y + 4, t, 1)
      break
    case 'beam': {
      const d = Math.hypot(shot.vx, shot.vy) || 1
      for (let r = -6; r <= 6; r++) px(context, Math.floor(t * 30) % 2 ? '#ffffff' : '#a0e0ff', x + (shot.vx / d) * r, y + (shot.vy / d) * r, 2, 2)
      break
    }
    case 'rang': {
      // The ping: a pulse with rings going out from it.
      const r = 3 + ((t * 12) % 4)
      ring(context, 'rgba(64,224,255,0.7)', x, y, r)
      px(context, '#ffffff', x - 2, y - 2, 4, 4)
      px(context, '#30e0ff', x - 1, y - 3, 2, 6)
      px(context, '#30e0ff', x - 3, y - 1, 6, 2)
      break
    }
    case 'thrown':
      shadow(context, x, y + 10, 8)
      if (shot.carry === 'r') { px(context, OUT, x - 6, y - 5, 12, 10); px(context, '#8a98a8', x - 5, y - 4, 10, 8) }
      else { px(context, OUT, x - 5, y - 5, 10, 10); px(context, shot.carry === 'b' ? '#d8dce4' : '#8a98a8', x - 4, y - 4, 8, 8) }
      break
    case 'wave':
      ring(context, 'rgba(160,140,100,0.9)', x, y, shot.r ?? 10, 0.55)
      ring(context, 'rgba(255,240,200,0.7)', x, y, (shot.r ?? 10) - 3, 0.55)
      break
    case 'bomb': {
      // A fork bomb: a red box whose counter runs down.
      const hot = shot.life < 0.5 && Math.floor(t * 20) % 2
      shadow(context, x, y + 5, 10)
      px(context, OUT, x - 5, y - 6, 10, 11)
      px(context, hot ? '#ffffff' : '#e04040', x - 4, y - 5, 8, 9)
      px(context, '#ff9090', x - 4, y - 5, 8, 2)
      px(context, '#200808', x - 2, y - 1, 5, 3)
      px(context, Math.floor(t * 8) % 2 ? '#ff4040' : '#40ff90', x - 1, y, 3, 1)
      break
    }
  }
}

function drawDrop(context: CanvasRenderingContext2D, g: Game, drop: import('../quest/engine').Drop, x: number, y: number, t: number) {
  if (drop.life < 2 && Math.floor(t * 12) % 2) return
  const bob = drop.life === Infinity ? Math.sin(t * 3) * 2 - 4 : 0
  shadow(context, x, y + 5, 8)
  const id = drop.kind === 'prize' ? area(g).prize ?? 'logic' : drop.kind === 'shell' ? 'shells' : drop.kind === 'shells5' ? 'shells' : drop.kind
  drawCanvas(context, iconSprite(id === 'container' ? 'heart' : id), x, y + 6 + bob)
  if (drop.kind === 'prize' || drop.kind === 'container') {
    const [, light] = chipColors(id)
    if (Math.floor(t * 6) % 2) px(context, drop.kind === 'prize' ? light : '#ffffff', x + 6, y - 6 + bob, 2, 2)
  }
}

function drawEffect(context: CanvasRenderingContext2D, _g: Game, e: import('../quest/engine').Effect, x: number, y: number, t: number) {
  const k = e.t
  switch (e.kind) {
    case 'poof':
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2
        const r = 3 + k * 26
        px(context, k < 0.25 ? '#ffffff' : '#c8c8d0', x + Math.cos(a) * r - 2, y + Math.sin(a) * r - 2, 4 - k * 6, 4 - k * 6)
      }
      break
    case 'burn':
      if (k < 0.45) flame(context, x, y + 4 - k * 10, t, 1)
      break
    case 'blast':
      for (const [r, color] of [[k * 60, '#ff3060'], [k * 44, '#ff90c0'], [k * 26, '#ffffff']] as const) {
        context.fillStyle = color
        context.fillRect(x - r / 2, y - r / 2, r, r)
      }
      break
    case 'sparkle': case 'hit': case 'clink': {
      const r = 2 + k * 14
      const color = e.kind === 'clink' ? '#e0e8ff' : e.kind === 'hit' ? '#ffffff' : '#fff8a0'
      px(context, color, x - r, y, r * 2, 1)
      px(context, color, x, y - r, 1, r * 2)
      if (e.kind === 'clink') { px(context, color, x - r / 2, y - r / 2, 2, 2); px(context, color, x + r / 2, y + r / 2, 2, 2) }
      break
    }
    case 'splash':
      for (let i = 0; i < 4; i++) px(context, '#c8ecff', x - 6 + i * 4, y - k * 20 + Math.abs(i - 1.5) * 3 + k * k * 40, 2, 2)
      break
    case 'dust':
      px(context, 'rgba(220,210,190,0.7)', x - 2 - k * 6, y - k * 6, 3, 3)
      break
    case 'leaves':
      for (let i = 0; i < 5; i++) px(context, i % 2 ? '#40e0ff' : '#1f5a6a', x - 8 + i * 4 + Math.sin(k * 12 + i) * 3, y - 4 + k * 20 + i % 3 * 2, 2, 2)
      break
    case 'shatter': case 'rubble':
      for (let i = 0; i < 6; i++) px(context, e.kind === 'rubble' ? '#ff4040' : e.color === 'b' ? '#d8dce4' : '#8a98a8', x - 9 + i * 3.5 + (i - 2.5) * k * 20, y - 4 - k * 18 + k * k * 60, 3, 3)
      break
    case 'spin':
      ring(context, 'rgba(255,255,255,0.8)', x, y - 2, 8 + k * 30)
      break
    case 'ring':
      ring(context, 'rgba(255,240,160,0.9)', x, y, 4 + k * 40)
      break
  }
}

// ── Tiles drawn every frame ─────────────────────────────────────────────────

function liveTile(context: CanvasRenderingContext2D, g: Game, char: string, col: number, row: number, x: number, y: number, t: number) {
  switch (char) {
    case 'w': case 's': {
      // Bits drifting along the stream.
      if (noise(col, row, 7) > 0.3) return
      const drift = (t * 10 + noise(col, row, 8) * 16) % 16
      const gy = y + 3 + Math.floor(noise(col, row, 10) * 10)
      px(context, noise(col, row, 9) < 0.5 ? '#a0f0ff' : '#60b0ff', x + drift, gy, 2, 1)
      return
    }
    case 'T': {
      // A light on a tower now and then.
      if (Math.floor(t * 2 + noise(col, row, 3) * 8) % 5) return
      px(context, '#ffffff', x + 4, y - 6 + Math.floor(noise(col, row, 4) * 4) * 4, 1, 1)
      return
    }
    case 'l': {
      const r = 3 + Math.sin(t * 6 + col) * 0.8
      context.fillStyle = 'rgba(64,224,255,0.35)'
      context.fillRect(x + 8 - r - 3, y + 6 - r - 3, (r + 3) * 2, (r + 3) * 2)
      px(context, '#40e0ff', x + 8 - r, y + 6 - r, r * 2, r * 2)
      px(context, '#ffffff', x + 7, y + 5, 2, 2)
      return
    }
    case 'F': {
      // A pillar's light, breathing.
      const k = 0.5 + Math.sin(t * 3 + col + row) * 0.3
      context.fillStyle = `rgba(64,224,255,${k.toFixed(2)})`
      context.fillRect(x + 5, y - 2, 6, 6)
      px(context, '#e0ffff', x + 7, y, 2, 2)
      return
    }
    case 'L': {
      // The Kernel's seal hums.
      if (g.save.area !== 'over') return
      const k = Math.floor(t * 4 + col) % 4
      px(context, '#e090ff', x + 3, y + 4 + k * 3, 10, 1)
      return
    }
    case 'P': case 'I': {
      const up = pegsUp(g, char)
      const color = char === 'P' ? ['#e04040', '#901c1c', '#ff9090'] : ['#4070e0', '#1c3490', '#90b0ff']
      if (up) {
        px(context, OUT, x + 2, y - 2, 12, 16)
        px(context, color[1]!, x + 3, y + 5, 10, 8)
        px(context, color[0]!, x + 3, y - 1, 10, 7)
        px(context, color[2]!, x + 4, y, 4, 2)
      } else {
        px(context, color[1]!, x + 4, y + 6, 8, 5)
        px(context, color[0]!, x + 5, y + 7, 6, 3)
      }
      return
    }
    case 'J': {
      const blue = g.save.flags.includes(`blue:${g.save.area}`)
      px(context, 'rgba(0,0,0,0.3)', x + 3, y + 12, 10, 3)
      px(context, '#5a5a66', x + 4, y + 10, 8, 4)
      px(context, OUT, x + 3, y + 1, 10, 10)
      px(context, blue ? '#3a6ae0' : '#e03a3a', x + 4, y + 2, 8, 8)
      px(context, blue ? '#a0c0ff' : '#ffa0a0', x + 5, y + 3, 3, 2)
      if (Math.floor(t * 3) % 2) px(context, '#ffffff', x + 9, y + 6, 1, 1)
      return
    }
    case 'H': {
      // Bars that come down while the room's foes live.
      const shut = g.foes.some(f => f.hp > 0 && !f.def.noCount) && g.phase !== 'shift'
      if (!shut) return
      for (let k = 1; k < TILE; k += 4) {
        px(context, '#a02040', x + k, y, 2, TILE)
        px(context, '#ff80a0', x + k, y, 1, TILE)
      }
      return
    }

  }
}

// ── The bar at the top ──────────────────────────────────────────────────────

/** A cell of integrity: a little battery, full, half or spent. */
function heart(context: CanvasRenderingContext2D, x: number, y: number, fill: number) {
  px(context, '#8a98a8', x, y, 6, 6)
  px(context, '#8a98a8', x + 6, y + 2, 1, 2)
  px(context, '#0a1420', x + 1, y + 1, 4, 4)
  if (fill > 0) px(context, fill >= 2 ? '#2aff8a' : '#e8d040', x + 1, y + 1, fill >= 2 ? 4 : 2, 4)
  if (fill >= 2) px(context, '#a0ffc8', x + 1, y + 1, 4, 1)
}

function hud(context: CanvasRenderingContext2D, g: Game, t: number) {
  const s = g.save
  px(context, '#060a14', 0, 0, SCREEN_W, HUD_H)
  px(context, '#1a4a6a', 0, HUD_H - 1, SCREEN_W, 1)
  // The tool in hand.
  px(context, '#40e0ff', 3, 1, 16, 14)
  px(context, '#060a14', 4, 2, 14, 12)
  if (s.selected) context.drawImage(iconSprite(s.selected), 4, 2)
  // Bits, fork bombs, keys.
  let x = 24
  context.drawImage(iconSprite('shells'), x, 1)
  write(context, String(s.shells).padStart(3, '0'), x + 14, 6, '#ffffff', '#000000')
  x += 32
  if (has(g, 'bomb')) {
    context.drawImage(iconSprite('bombs'), x, 1)
    write(context, String(s.bombs).padStart(2, '0'), x + 14, 6, '#ffffff', '#000000')
    x += 28
  }
  if (area(g).dungeon) {
    context.drawImage(iconSprite('key'), x, 1)
    write(context, String(s.keys[s.area] ?? 0), x + 14, 6, '#ffffff', '#000000')
    x += 22
    if (s.bossKeys.includes(s.area)) { context.drawImage(iconSprite('bosskey'), x, 1); x += 14 }
  }
  // The chips won back, as three small squares.
  const fx = SCREEN_W - 98
  for (const [i, chip] of CHIPS.entries()) {
    const got = s.prizes.includes(chip)
    const [base, light] = chipColors(chip)
    px(context, got ? base : '#1a2430', fx + i * 5, 5, 4, 4)
    if (got) px(context, light, fx + i * 5 + 1, 6, 1, 1)
  }
  // Hearts, right-aligned, two rows if need be.
  const hearts = Math.ceil(s.maxHp / 2)
  const perRow = 10
  for (let i = 0; i < hearts; i++) {
    const rowI = Math.floor(i / perRow)
    const colI = i % perRow
    const fill = Math.max(0, Math.min(2, s.hp - i * 2))
    const low = s.hp <= 2 && Math.floor(t * 4) % 2 === 0
    heart(context, SCREEN_W - 80 + colI * 8, (hearts > perRow ? 1 : 4) + rowI * 7 + (low && fill > 0 ? -1 : 0), fill)
  }
  // A master's strength, under the bar while it fights.
  const boss = g.foes.find(f => f.def.boss && f.hp > 0)
  if (boss && g.phase === 'play') {
    const w = 96
    px(context, OUT, SCREEN_W / 2 - w / 2 - 1, HUD_H + 3, w + 2, 5)
    px(context, '#3a0a2a', SCREEN_W / 2 - w / 2, HUD_H + 4, w, 3)
    px(context, '#ff3080', SCREEN_W / 2 - w / 2, HUD_H + 4, Math.round((w * boss.hp) / boss.max), 3)
  }
}

// ── The scenes ──────────────────────────────────────────────────────────────

function over(context: CanvasRenderingContext2D, g: Game, t: number) {
  const sc = g.scene
  if (!sc || sc.id !== 'boot') return
  // The Grid boots again: rings of light run out from Echo over the board.
  const hx = g.save.x - g.camera.x
  const hy = g.save.y - g.camera.y + HUD_H
  for (const [k, start] of [0.3, 1.1, 1.9].entries()) {
    if (sc.t < start) continue
    const r = (sc.t - start) * 160
    if (r > 300) continue
    ring(context, ['rgba(48,224,255,0.9)', 'rgba(176,112,255,0.9)', 'rgba(255,138,48,0.9)'][k]!, hx, hy, r)
  }
  if (sc.t > 2.8) {
    const k = Math.min(1, (sc.t - 2.8) / 1)
    context.fillStyle = `rgba(200,255,255,${(0.6 * (1 - Math.abs(k - 0.5) * 2)).toFixed(3)})`
    context.fillRect(0, HUD_H, VIEW_W, VIEW_H)
  }
  // Scan lines while it starts.
  context.fillStyle = 'rgba(0,0,0,0.15)'
  for (let y = HUD_H + (Math.floor(t * 30) % 4); y < SCREEN_H; y += 4) context.fillRect(0, y, VIEW_W, 1)
}

// ── Glow, scan lines and colour ─────────────────────────────────────────────

/** Everything that gives light on the Grid: traces with pulses running along them, streams, screens, doors. */
function lights(g: Game, t: number): Light[] {
  const out: Light[] = []
  const c0 = Math.floor(g.camera.x / TILE) - 2
  const r0 = Math.floor(g.camera.y / TILE) - 2
  const th = THEMES[g.save.area] ?? THEMES.over!
  const open = area(g).open
  for (let row = r0; row <= r0 + VIEW_H / TILE + 4; row++) {
    for (let col = c0; col <= c0 + VIEW_W / TILE + 4; col++) {
      const char = tileAt(g, col, row)
      const x = col * TILE + 8
      const y = row * TILE + 8
      switch (char) {
        case 'p': {
          // A pulse of current runs along the traces, out from the plaza.
          const wave = Math.sin(t * 4 - (Math.abs(col - 47) + Math.abs(row - 38)) * 0.45)
          if (wave > 0.2) out.push({ x, y, r: 20, color: '#30f0a0', k: (wave - 0.2) * 0.5 })
          break
        }
        case 'w': if ((col + row) % 2 === 0) out.push({ x, y, r: 22, color: '#2060ff', k: 0.22 + Math.sin(t * 2 + col) * 0.06 }); break
        case 'n': out.push({ x, y: y + 4, r: 26, color: '#40d8ff', k: 0.6 }); break
        case 'L': out.push({ x, y: y + 4, r: 30, color: '#c060ff', k: 0.5 + Math.sin(t * 3) * 0.15 }); break
        case 'E': out.push({ x, y, r: 30, color: '#40e0ff', k: 0.6 + Math.sin(t * 5) * 0.2 }); break
        case 'S': case 'Z': case 'q': out.push({ x, y: y - 2, r: 18, color: '#60d8ff', k: 0.4 + (Math.floor(t * 8 + col) % 9 === 0 ? 0.3 : 0) }); break
        case 'l': out.push({ x, y: y - 2, r: 34, color: th.accent, k: 0.75 + Math.sin(t * 9 + col) * 0.08 }); break
        case 'F': out.push({ x, y: y - 6, r: 24, color: th.accent, k: 0.5 }); break
        case 'R': out.push({ x, y, r: 22, color: '#ff3040', k: 0.35 + Math.sin(t * 11 + row) * 0.15 }); break
        case 'T': if (open && (col * 7 + row) % 3 === 0) out.push({ x, y: y - 8, r: 14, color: '#40ff90', k: Math.floor(t * 3 + col) % 4 ? 0.35 : 0.1 }); break
        case 'z': out.push({ x, y: y - 4, r: 20, color: '#ff50c8', k: 0.4 }); break
        case '^': if (Math.floor(t * 12 + col * 3) % 5 === 0) out.push({ x, y, r: 16, color: '#ffe060', k: 0.8 }); break
      }
    }
  }
  // Echo glows a little, the foes a hostile red, the shots their own colour.
  out.push({ x: g.save.x, y: g.save.y - 6, r: 26, color: '#40e8ff', k: 0.35 })
  for (const foe of g.foes) if (foe.hp > 0) out.push({ x: foe.x, y: foe.y - 4, r: foe.def.boss ? 52 : 18, color: foe.def.boss ? '#ff4060' : '#ff3050', k: foe.def.boss ? 0.45 : 0.25 })
  for (const shot of g.shots) out.push({ x: shot.x, y: shot.y, r: shot.mine ? 22 : 16, color: shot.mine ? '#60f0ff' : '#ff6040', k: 0.7 })
  for (const effect of g.effects) if (effect.kind === 'ring' && effect.t < 0.5) out.push({ x: effect.x, y: effect.y, r: 60 * (1 - effect.t), color: '#a0f8ff', k: 0.8 })
  for (const drop of g.drops) if (drop.kind === 'prize') out.push({ x: drop.x, y: drop.y - 6, r: 36 + Math.sin(t * 4) * 4, color: chipColors(area(g).prize ?? 'logic')[0], k: 0.8 })
  for (const actor of g.cine?.actors ?? []) if (actor.look.startsWith('icon:')) out.push({ x: actor.x, y: actor.y - 6, r: 40, color: chipColors(actor.look.slice(5))[0], k: 0.55 })
  return out
}

function grade(g: Game): Grade {
  if (area(g).open) return { multiply: '#c8d4e8', vignette: 0.9 }
  const tint: Record<string, string> = { cache: '#b8e0d4', archive: '#c8c0ec', firewall: '#f0c4b0', kernel: '#d8dce8', caves: '#b8c4d8', inside: '#c8d8ec' }
  return { multiply: tint[g.save.area] ?? '#c8d0e0', vignette: 0.95 }
}

let scanCanvas: HTMLCanvasElement | undefined

/** Scan lines over all, the way an old monitor shows the Grid; on the Grid itself, data falling. */
function sky(context: CanvasRenderingContext2D, g: Game, t: number) {
  if (area(g).open && g.save.area === 'over') {
    // Faint columns of digits falling through the air, slower further off.
    for (let i = 0; i < Math.round(VIEW_W / 14); i++) {
      const speed = 30 + noise(i, 2) * 50
      const colX = ((noise(i, 1) * 400 - g.camera.x * 0.5) % (VIEW_W + 24) + VIEW_W + 24) % (VIEW_W + 24) - 12
      const head = ((t * speed + noise(i, 3) * 400) % (VIEW_H + 80)) - 40
      for (let k = 0; k < 7; k++) {
        const y = head - k * 6
        if (y < 0 || y > VIEW_H) continue
        const a = k === 0 ? 0.55 : 0.28 - k * 0.035
        context.fillStyle = k === 0 ? `rgba(200,255,230,${a})` : `rgba(60,240,160,${a.toFixed(3)})`
        const bit = noise(i, Math.floor(y / 6) + Math.floor(t * 4), 9) < 0.5
        if (bit) context.fillRect(Math.round(colX), Math.round(y) + HUD_H, 1, 4)
        else { context.fillRect(Math.round(colX) - 1, Math.round(y) + HUD_H, 3, 1); context.fillRect(Math.round(colX) - 1, Math.round(y) + HUD_H + 3, 3, 1); context.fillRect(Math.round(colX) - 1, Math.round(y) + HUD_H, 1, 4); context.fillRect(Math.round(colX) + 1, Math.round(y) + HUD_H, 1, 4) }
      }
    }
  }
  if (scanCanvas?.width !== VIEW_W) {
    scanCanvas = document.createElement('canvas')
    scanCanvas.width = VIEW_W
    scanCanvas.height = VIEW_H
    const c = scanCanvas.getContext('2d')
    if (c) {
      c.fillStyle = 'rgba(0,0,0,0.16)'
      for (let y = 1; y < VIEW_H; y += 2) c.fillRect(0, y, VIEW_W, 1)
    }
  }
  context.drawImage(scanCanvas, 0, HUD_H)
  // Now and then a bright band rolls down the screen.
  const roll = (t * 40) % (VIEW_H * 3)
  if (roll < VIEW_H) {
    context.fillStyle = 'rgba(160,240,255,0.035)'
    context.fillRect(0, HUD_H + roll, VIEW_W, 10)
  }
}

function ambient(context: CanvasRenderingContext2D, g: Game, t: number) {
  // Sparks of stray data drifting up, glinting.
  const cam = g.camera
  for (let i = 0; i < 12; i++) {
    const x = cam.x + ((noise(i, 23) * 400 + Math.sin(t * 0.8 + i) * 8) % VIEW_W)
    const y = cam.y + (((noise(i, 24) * 400 - t * (6 + noise(i, 25) * 8)) % VIEW_H) + VIEW_H) % VIEW_H
    px(context, i % 4 ? 'rgba(120,255,220,0.5)' : 'rgba(255,255,255,0.8)', x, y)
  }
}

function drawActor(context: CanvasRenderingContext2D, g: Game, actor: Actor, x: number, y: number, t: number) {
  const z = actor.z ?? 0
  if (actor.look.startsWith('icon:')) {
    const id = actor.look.slice(5)
    const [, light] = chipColors(id)
    shadow(context, x, y + 5, 8)
    drawCanvas(context, iconSprite(id), x, y + 6 - z + Math.sin(t * 6) * 1.5, actor.alpha ?? 1)
    if (Math.floor(t * 10) % 2) px(context, light, x + 5 + Math.cos(t * 7) * 3, y - 8 + Math.sin(t * 7) * 3, 2, 2)
    return
  }
  if (actor.look.startsWith('foe:')) {
    const canvas = foeSprite({ kind: actor.look.slice(4), frame: Math.floor(t * 4) % 2, dir: actor.dir, flash: false, mode: 'idle', hp: 1, max: 1 })
    drawCanvas(context, canvas, x, y + 8 - z, actor.alpha ?? 1)
    return
  }
  if (actor.look === 'hero') return drawHero(context, g, x, y, t)
  shadow(context, x, y + 6, 10)
  drawCanvas(context, npcSprite(actor.look, actor.walk ? 1 + (Math.floor(actor.walk * 8) % 4) : 0, actor.dir), x, y + 7 - z, actor.alpha ?? 1)
}

// ── The look as a whole ─────────────────────────────────────────────────────

const LOOK: Look = {
  ground: groundTile,
  tall: tallTile,
  shadow: shadowTile,
  actor: drawActor,
  lights,
  grade,
  sky,
  ambient,
  live: 'wslFTLPIJH',
  liveTile,
  hero: drawHero,
  foe: drawFoe,
  npc(context, g, npc, x, y, t) {
    const frame = Math.floor(t * 1.6 + npc.at.col) % 2
    const foot = y + 7
    shadow(context, x, foot - 1, 10)
    // They turn to the hero when the hero comes near.
    const hx = g.save.x - x
    const hy = g.save.y - y
    const near = hx * hx + hy * hy < 44 * 44 && g.phase !== 'fade'
    const facing = near ? (Math.abs(hx) > Math.abs(hy) ? (hx > 0 ? 'right' : 'left') : hy > 0 ? 'down' : 'up') : 'down'
    const canvas = npcSprite(npc.look, frame ? 5 : 0, facing)
    // The Vendor's screen flickers; the others stand.
    drawCanvas(context, canvas, x, foot - (npc.look === 'vendor' && Math.floor(t * 3) % 7 === 0 ? 1 : 0))
    void g
  },
  shot: drawShot,
  drop: drawDrop,
  effect: drawEffect,
  block(context, g, _block, x, y) {
    const th = THEMES[g.save.area] ?? THEMES.cache!
    px(context, OUT, x - 8, y - 9, 16, 17)
    px(context, th.wall, x - 7, y - 8, 14, 15)
    px(context, th.light, x - 7, y - 8, 14, 3)
    px(context, th.top, x - 7, y + 4, 14, 3)
    px(context, th.accent, x - 3, y - 2, 6, 3)
  },
  hud,
  over,
  void: '#000000',
  darkness: '#010206',
  sight: () => 40,
}

export function drawGame(context: CanvasRenderingContext2D, g: Game, t: number) {
  LOOK.void = THEMES[g.save.area]?.void ?? '#000000'
  drawWorld(context, LOOK, g, t)
}

// ── The map ─────────────────────────────────────────────────────────────────

const MAP_COLORS: Record<string, string> = {
  '.': '#14263a', ',': '#1f3a52', ';': '#1f5a6a', _: '#5a6e84', p: '#36e0a0', '=': '#80e8ff', s: '#2a78d8', w: '#0f3f8a', '~': '#000000',
  '#': '#4a5a6c', T: '#2a3442', b: '#d8dce4', m: '#5a6a7a', h: '#2a3442', n: '#60d8ff', R: '#ff4040', P: '#e04040', z: '#ff50c8',
  E: '#40e0ff', L: '#c060ff', o: '#c8d4e0', v: '#000000', '^': '#e0a020', S: '#60d8ff', r: '#8a98a8', C: '#f0c040', J: '#e04040',
}

export function drawMap(context: CanvasRenderingContext2D, g: Game, t: number) {
  const s = g.save
  px(context, 'rgba(2,6,14,0.94)', 0, HUD_H, VIEW_W, VIEW_H)
  const blink = Math.floor(t * 3) % 2 === 0
  const aim = goal(g)
  if (area(g).open) {
    const tiles = g.tiles
    const scale = 2
    const ox = Math.floor((VIEW_W - tiles[0]!.length * scale) / 2)
    const oy = HUD_H + 6
    for (let row = 0; row < tiles.length; row++) {
      for (let col = 0; col < tiles[row]!.length; col++) {
        const char = tiles[row]![col]!
        px(context, MAP_COLORS[char] ?? '#14263a', ox + col * scale, oy + row * scale, scale, scale)
      }
    }
    if (aim.spot && blink) {
      const x = ox + aim.spot.col * scale
      const y = oy + aim.spot.row * scale
      px(context, '#ffffff', x - 4, y, 9, 1)
      px(context, '#ffffff', x, y - 4, 1, 9)
      px(context, '#ff4040', x - 1, y - 1, 3, 3)
    }
    const hx = ox + Math.floor(s.x / TILE) * scale
    const hy = oy + Math.floor(s.y / TILE) * scale
    px(context, OUT, hx - 2, hy - 2, 5, 5)
    px(context, blink ? '#40e0ff' : '#ffffff', hx - 1, hy - 1, 3, 3)
    return
  }
  // A dungeon: its rooms in a grid, as far as they are known.
  const def = area(g)
  const { rooms } = roomsOf(def)
  const visited = s.visited[def.id] ?? []
  const hasMap = s.maps.includes(def.id)
  const hasCompass = s.compasses.includes(def.id)
  const cols = def.tiles[0]!.length / 16
  const rowsN = def.tiles.length / 13
  const cell = 26
  const ox = Math.floor((VIEW_W - cols * cell) / 2)
  const oy = HUD_H + Math.floor((VIEW_H - 40 - rowsN * cell) / 2)
  for (const [index, r] of rooms.entries()) {
    const seen = visited.includes(String(index))
    if (!seen && !hasMap) continue
    const x0 = ox + (r.c0 / 16) * cell
    const y0 = oy + (r.r0 / 13) * cell
    const w = ((r.c1 - r.c0 + 1) / 16) * cell
    const h = ((r.r1 - r.r0 + 1) / 13) * cell
    px(context, seen ? '#2a6a8a' : '#1a2a3a', x0 + 1, y0 + 1, w - 2, h - 2)
    if (index === g.room && blink) px(context, '#40e0ff', x0 + w / 2 - 2, y0 + h / 2 - 2, 4, 4)
    if (hasCompass) {
      const bossHere = g.spawns.some(sp => sp.room === index && g.world.foes[sp.kind]?.boss) && !s.beaten.includes(def.boss ?? '')
      if (bossHere) px(context, blink ? '#ff4040' : '#801818', x0 + w / 2 - 3, y0 + h / 2 - 3, 6, 6)
      for (const k of Object.keys(def.chests)) {
        const [cc, rr] = k.split(',').map(Number)
        if (cc! < r.c0 || cc! > r.c1 || rr! < r.r0 || rr! > r.r1 || tileAt(g, cc!, rr!) === 'O') continue
        px(context, '#ffd040', x0 + ((cc! - r.c0) / 16) * cell, y0 + ((rr! - r.r0) / 13) * cell, 2, 2)
      }
    }
  }
}
