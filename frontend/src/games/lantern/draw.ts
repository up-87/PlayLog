import { area, bladeAngle, CHARGE, has, roomsOf, TILE, tileAt, VEC, VIEW_H, VIEW_W, type Foe, type Game } from '../quest/engine'
import { noise } from '../quest/paint'
import type { Actor } from '../quest/cine'
import { drawWorld, HUD_H, SCREEN_H, SCREEN_W, type Grade, type Light, type Look } from '../quest/view'
import { write } from '../retro/gfx'
import { foeSprite, flameColors, heroSprite, heroSwim, iconSprite, npcSprite } from './sprites'
import { goal } from './story'
import { groundTile, pegsUp, shadowTile, tallTile, THEMES } from './tiles'
import { FLAMES } from './world'

export { SCREEN_H, SCREEN_W }

/**
 * How Lantern Isle looks: the painted island and its dungeons (tiles.ts), its people and foes
 * (sprites.ts), and over them the sword's sweep, flames, hearts and the bar at the top.
 */
const OUT = '#1c1420'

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
  context.fillStyle = 'rgba(16,24,56,0.34)'
  context.fillRect(Math.round(x - w / 2) + 1, Math.round(y) - 1, w - 2, 1)
  context.fillRect(Math.round(x - w / 2), Math.round(y), w, 2)
  context.fillRect(Math.round(x - w / 2) + 1, Math.round(y) + 2, w - 2, 1)
}

function flame(context: CanvasRenderingContext2D, x: number, y: number, t: number, size = 1, colors = ['#ff6a2a', '#ffb030', '#fff0a0']) {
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
    if (r < 3) { px(context, '#e8b830', x - 1, y - 1, 3, 3); continue }
    px(context, OUT, x - 1, y - 1, 3, 3)
  }
  for (let r = 3; r <= 17; r++) px(context, r > 15 ? '#ffffff' : '#d8e0e8', hx + Math.cos(a) * r, hy + Math.sin(a) * r, 1, 1)
  // A trail behind the sweep.
  const back = g.spin > 0 ? 0.9 : 0.5
  for (let k = 1; k <= 3; k++) {
    const b = a - (k * back) / 3 * (g.spin > 0 ? 1 : 1)
    context.globalAlpha = 0.5 - k * 0.13
    for (let r = 10; r <= 18; r += 2) px(context, '#ffffff', hx + Math.cos(b) * r, hy + Math.sin(b) * r, 2, 2)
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
  px(context, '#3a5aa0', sx - w / 2, sy - 3, w, 7)
  px(context, '#e8d070', sx - 0.5, sy - 2, 1, 5)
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
  if (s.dir === 'up' && has(g, 'shield')) px(context, '#3a5aa0', x + 3, y - 7, 4, 7)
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
      for (let r = 4; r < 14; r++) px(context, '#d8e0e8', x + v.x * r - (v.y ? 0 : 0), y - 2 + v.y * r, v.y ? 2 : 1, v.x ? 2 : 1)
      if (g.charge >= CHARGE && Math.floor(t * 16) % 2) { px(context, '#ffffff', tipX - 2, tipY, 5, 1); px(context, '#ffffff', tipX, tipY - 2, 1, 5) }
    }
  }
  if (g.carry) {
    const lift = g.lift > 0 ? g.lift * 30 : 0
    if (g.carry === 'r') { context.fillStyle = '#8a8a96'; context.fillRect(x - 6, y - 26 + lift, 12, 10); context.fillStyle = '#b0b0bc'; context.fillRect(x - 5, y - 25 + lift, 6, 4) }
    else { context.fillStyle = '#a8603a'; context.fillRect(x - 5, y - 25 + lift, 10, 10); context.fillStyle = '#5a3420'; context.fillRect(x - 3, y - 27 + lift, 6, 3) }
  }
  if (g.holding && g.phase === 'talk') drawCanvas(context, iconSprite(g.holding === 'prize' ? s.prizes[s.prizes.length - 1] ?? 'ember' : g.holding), x, y - 16 + Math.sin(t * 4))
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
    px(context, '#ffe040', x, foot - foe.air - half * 2 - 11, 2, 5)
    px(context, '#ffe040', x, foot - foe.air - half * 2 - 5, 2, 1)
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
      const a = t * 24
      for (const k of [0, Math.PI / 2]) for (let r = 0; r <= 5; r++) px(context, '#9a6a3a', x + Math.cos(a + k) * r, y + Math.sin(a + k) * r, 2, 2)
      px(context, '#f0c030', x - 1, y - 1, 2, 2)
      break
    }
    case 'thrown':
      shadow(context, x, y + 10, 8)
      if (shot.carry === 'r') { px(context, OUT, x - 6, y - 5, 12, 10); px(context, '#9a9aa8', x - 5, y - 4, 10, 8) }
      else { px(context, OUT, x - 5, y - 5, 10, 10); px(context, '#a8603a', x - 4, y - 4, 8, 8) }
      break
    case 'wave':
      ring(context, 'rgba(160,140,100,0.9)', x, y, shot.r ?? 10, 0.55)
      ring(context, 'rgba(255,240,200,0.7)', x, y, (shot.r ?? 10) - 3, 0.55)
      break
    case 'bomb': {
      const hot = shot.life < 0.5 && Math.floor(t * 20) % 2
      shadow(context, x, y + 5, 10)
      px(context, OUT, x - 5, y - 5, 10, 10)
      px(context, hot ? '#ff4030' : '#2a2a4a', x - 4, y - 4, 8, 8)
      px(context, '#8a8ac0', x - 3, y - 3, 2, 2)
      px(context, '#c8a060', x, y - 8, 1, 3)
      px(context, Math.floor(t * 16) % 2 ? '#ffd040' : '#ff6a2a', x, y - 9, 2, 2)
      break
    }
  }
}

function drawDrop(context: CanvasRenderingContext2D, g: Game, drop: import('../quest/engine').Drop, x: number, y: number, t: number) {
  if (drop.life < 2 && Math.floor(t * 12) % 2) return
  const bob = drop.life === Infinity ? Math.sin(t * 3) * 2 - 4 : 0
  shadow(context, x, y + 5, 8)
  const id = drop.kind === 'prize' ? area(g).prize ?? 'ember' : drop.kind === 'shell' ? 'shells' : drop.kind === 'shells5' ? 'shells' : drop.kind
  drawCanvas(context, iconSprite(id === 'container' ? 'heart' : id), x, y + 6 + bob)
  if (drop.kind === 'prize' || drop.kind === 'container') {
    const [, light] = flameColors(id)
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
      for (const [r, color] of [[k * 60, '#ff6a2a'], [k * 44, '#ffd040'], [k * 26, '#ffffff']] as const) {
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
      for (let i = 0; i < 5; i++) px(context, i % 2 ? '#4c9e3e' : '#2f7a34', x - 8 + i * 4 + Math.sin(k * 12 + i) * 3, y - 4 + k * 20 + i % 3 * 2, 2, 2)
      break
    case 'shatter': case 'rubble':
      for (let i = 0; i < 6; i++) px(context, e.kind === 'rubble' ? '#8e7c64' : e.color === 'r' ? '#9a9aa8' : '#a8603a', x - 9 + i * 3.5 + (i - 2.5) * k * 20, y - 4 - k * 18 + k * k * 60, 3, 3)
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
    case 'w': case '~': case 's': {
      if (noise(col, row, 7) > 0.22) return
      const phase = (t * 0.8 + noise(col, row, 8) * 4) % 3
      if (phase > 1) return
      const gx = x + 3 + Math.floor(noise(col, row, 9) * 9)
      const gy = y + 4 + Math.floor(noise(col, row, 10) * 8)
      px(context, '#e6f4ff', gx - (phase < 0.5 ? 0 : 1), gy, phase < 0.5 ? 1 : 3, 1)
      return
    }
    case 'l': flame(context, x + 8, y + 7, t); return
    case 'F': flame(context, x + 8, y + 6, t, 1); return
    case '%': flame(context, x + 8, y + 15, t, 1); return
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
        px(context, '#3a3a44', x + k, y, 2, TILE)
        px(context, '#9aa0a8', x + k, y, 1, TILE)
      }
      return
    }
    case 'A':
      if (g.save.flags.includes('relit') && tileAt(g, col - 1, row) !== 'A' && tileAt(g, col, row - 1) !== 'A') {
        const r = 22 + Math.sin(t * 4) * 3
        context.fillStyle = 'rgba(255,220,100,0.35)'
        context.fillRect(x + 16 - r, y + 13 - r, r * 2, r * 2)
        px(context, '#fff0a0', x + 9, y + 6, 14, 14)
      }
  }
}

// ── The bar at the top ──────────────────────────────────────────────────────

function heart(context: CanvasRenderingContext2D, x: number, y: number, fill: number) {
  const rows = ['.oo.oo.', 'oxxoxxo', 'oxxxxxo', '.oxxxo.', '..oxo..', '...o...']
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const ch = row[i]
      if (ch === 'o') px(context, OUT, x + i, y + j)
      else if (ch === 'x') px(context, (fill >= 2 || (fill === 1 && i < 4)) ? (j === 1 && i < 3 ? '#ff9aa4' : '#e83a4a') : '#5a2a34', x + i, y + j)
    }
  })
}

function hud(context: CanvasRenderingContext2D, g: Game, t: number) {
  const s = g.save
  px(context, '#141018', 0, 0, SCREEN_W, HUD_H)
  px(context, '#3a2a40', 0, HUD_H - 1, SCREEN_W, 1)
  // The thing in hand.
  px(context, '#e8d8a8', 3, 1, 16, 14)
  px(context, '#141018', 4, 2, 14, 12)
  if (s.selected) context.drawImage(iconSprite(s.selected), 4, 2)
  // Shells, bombs, keys.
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
  // The flames found, as small lights.
  const fx = SCREEN_W - 98
  for (const [i, f] of FLAMES.entries()) {
    const got = s.prizes.includes(f)
    const [base, light] = flameColors(f)
    px(context, got ? base : '#2a2430', fx + i * 4, 6, 3, 5)
    if (got) px(context, light, fx + i * 4 + 1, 7, 1, 2)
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
    px(context, '#4a1a20', SCREEN_W / 2 - w / 2, HUD_H + 4, w, 3)
    px(context, '#e83a4a', SCREEN_W / 2 - w / 2, HUD_H + 4, Math.round((w * boss.hp) / boss.max), 3)
  }
}

// ── The scenes ──────────────────────────────────────────────────────────────

function over(context: CanvasRenderingContext2D, g: Game, t: number) {
  const sc = g.scene
  if (!sc) {
    // The night of the storm, before the lamp is touched: rain over the lantern room.
    if (g.save.area === 'lamp' && !g.save.flags.includes('storm')) rain(context, t, 0.5)
    return
  }
  const camX = g.camera.x
  const camY = g.camera.y
  const lamp = { x: 8 * TILE - camX, y: 6 * TILE - camY + HUD_H }
  if (sc.id === 'storm') {
    px(context, 'rgba(10,10,40,0.45)', 0, HUD_H, VIEW_W, VIEW_H)
    rain(context, t, 1)
    const flash = [0.2, 1.2, 4.6].some(m => sc.t > m && sc.t < m + 0.12)
    if (flash) px(context, 'rgba(255,255,255,0.85)', 0, HUD_H, VIEW_W, VIEW_H)
    if (sc.t > 1.2 && sc.t < 5.2) {
      // The Drowned King rises over the lamp.
      const k = Math.min(1, (sc.t - 1.2) / 0.8)
      const canvas = foeSprite({ kind: 'king', frame: Math.floor(t * 4) % 2, dir: 'down', flash: false, mode: 'idle', hp: 1, max: 1 })
      context.globalAlpha = k * (sc.t > 4.6 ? Math.max(0, 1 - (sc.t - 4.6) / 0.6) : 1)
      context.drawImage(canvas, Math.round(lamp.x - canvas.width / 2), Math.round(lamp.y - 30 - canvas.height + 30 * (1 - k)))
      context.globalAlpha = 1
    }
    if (sc.t > 2.4 && sc.t < 4.2) {
      // The four flames torn out of the lamp, spinning away.
      for (const [i, f] of FLAMES.entries()) {
        const k = (sc.t - 2.4) / 1.8
        const a = (i / 4) * Math.PI * 2 + k * 4
        const [base, light] = flameColors(f)
        flame(context, lamp.x + Math.cos(a) * (8 + k * 120), lamp.y + Math.sin(a) * (6 + k * 80), t, 1, [base, light, '#ffffff'])
      }
    }
  } else if (sc.id === 'relight') {
    for (const [i, f] of FLAMES.entries()) {
      const start = 0.4 + i * 0.6
      if (sc.t < start || sc.t > start + 0.7) continue
      const k = (sc.t - start) / 0.7
      const [base, light] = flameColors(f)
      const hx = g.save.x - camX
      const hy = g.save.y - camY + HUD_H
      flame(context, hx + (lamp.x - hx) * k, hy - 10 + (lamp.y - hy + 10) * k - Math.sin(k * Math.PI) * 20, t, 1, [base, light, '#ffffff'])
    }
    if (sc.t > 2.8) {
      const k = Math.min(1, (sc.t - 2.8) / 1)
      context.fillStyle = `rgba(255,230,140,${(0.6 * (1 - Math.abs(k - 0.5) * 2)).toFixed(3)})`
      context.fillRect(0, HUD_H, VIEW_W, VIEW_H)
    }
  }
}

function rain(context: CanvasRenderingContext2D, t: number, amount: number) {
  context.fillStyle = 'rgba(180,200,255,0.5)'
  for (let i = 0; i < 60 * amount; i++) {
    const x = (noise(i, 1) * VIEW_W + t * 60) % VIEW_W
    const y = (noise(i, 2) * VIEW_H + t * 260) % VIEW_H
    context.fillRect(Math.round(x), Math.round(y) + HUD_H, 1, 4)
  }
}

// ── Light, weather and colour ───────────────────────────────────────────────

/** Each dungeon's air: the colour its light takes. */
const AIR: Record<string, string> = {
  well: '#c8dcc0', shrine: '#b4d0ec', mine: '#ecc8a4', spire: '#e8e4f4', tower: '#bcb0e4', caves: '#d8c4b0', inside: '#fff0d4', lamp: '#c4c8e0',
}

function lights(g: Game, t: number): Light[] {
  const out: Light[] = []
  const flick = 1 + Math.sin(t * 13) * 0.05 + Math.sin(t * 7.3) * 0.05
  const c0 = Math.floor(g.camera.x / TILE) - 2
  const r0 = Math.floor(g.camera.y / TILE) - 2
  for (let row = r0; row <= r0 + VIEW_H / TILE + 4; row++) {
    for (let col = c0; col <= c0 + VIEW_W / TILE + 4; col++) {
      const char = tileAt(g, col, row)
      if (char === 'l' || char === 'F') out.push({ x: col * TILE + 8, y: row * TILE + 4, r: 40 * flick, color: '#ff9a38', k: 0.8 })
      else if (char === '%') out.push({ x: col * TILE + 8, y: row * TILE + 12, r: 36 * flick, color: '#ff8a30', k: 0.7 })
      else if (char === 'i' && area(g).open) out.push({ x: col * TILE + 8, y: row * TILE + 3, r: 14, color: '#ffe080', k: 0.4 })
      else if (char === 'q') out.push({ x: col * TILE + 8, y: row * TILE + 8, r: 28, color: '#a0c8ff', k: 0.45 })
    }
  }
  for (const shot of g.shots) if (shot.kind === 'flame') out.push({ x: shot.x, y: shot.y, r: 30 * flick, color: '#ff9030' })
  for (const effect of g.effects) if (effect.kind === 'ring' && effect.t < 0.5) out.push({ x: effect.x, y: effect.y, r: 56 * (1 - effect.t), color: '#fff0a0', k: 0.8 })
  for (const drop of g.drops) if (drop.kind === 'prize') {
    const [base] = flameColors(area(g).prize ?? 'ember')
    out.push({ x: drop.x, y: drop.y - 6, r: 34 + Math.sin(t * 4) * 4, color: base, k: 0.8 })
  }
  for (const actor of g.cine?.actors ?? []) if (actor.look.startsWith('icon:')) {
    const [base] = flameColors(actor.look.slice(5))
    out.push({ x: actor.x, y: actor.y - 6, r: 40, color: base })
  }
  // The hero's lantern, once the ember flame is in it: a warm round about them in the dark.
  if (!area(g).open && has(g, 'fire')) out.push({ x: g.save.x, y: g.save.y - 4, r: 30 * flick, color: '#ffb050', k: 0.35 })
  return out
}

function grade(g: Game): Grade {
  if (area(g).open) {
    // The Murk in the east lies under a sickly haze; the rest of the island in warm sun.
    const murk = g.save.x > 80 * TILE && g.save.y < 20 * TILE
    return murk ? { multiply: '#c4ccb0', screen: 'rgba(60,70,40,0.12)', vignette: 0.7 } : { multiply: '#fff6e4', screen: 'rgba(255,220,160,0.05)', vignette: 0.45 }
  }
  return { multiply: AIR[g.save.area] ?? '#d8d8e0', vignette: 0.85 }
}

let cloudCanvas: HTMLCanvasElement | undefined

/** A cloud's shadow: a soft blob. */
function cloud(): HTMLCanvasElement {
  if (cloudCanvas) return cloudCanvas
  const w = 120
  const h = 70
  cloudCanvas = document.createElement('canvas')
  cloudCanvas.width = w
  cloudCanvas.height = h
  const c = cloudCanvas.getContext('2d')
  if (c) {
    const image = c.createImageData(w, h)
    const puffs = [[40, 36, 26], [64, 30, 30], [86, 38, 24], [56, 46, 24], [30, 44, 16]] as const
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0
      for (const [px, py, r] of puffs) v = Math.max(v, 1 - Math.hypot((x - px) / r, (y - py) / (r * 0.8)))
      if (v <= 0) continue
      // Soft at the rim in three even steps, no checkerboard to crawl over the ground as it drifts.
      const i = (y * w + x) * 4
      image.data[i] = 10
      image.data[i + 1] = 20
      image.data[i + 2] = 50
      image.data[i + 3] = v > 0.3 ? 40 : v > 0.15 ? 27 : 14
    }
    c.putImageData(image, 0, 0)
  }
  return cloudCanvas
}

function sky(context: CanvasRenderingContext2D, g: Game, t: number) {
  if (!area(g).open || g.save.area !== 'over') return
  // Clouds drift slowly over the island from the west, their shadows sliding over hill and roof.
  const drift = t * 7
  const cell = 230
  const x0 = g.camera.x + drift
  const y0 = g.camera.y + t * 2
  for (let cy = Math.floor(y0 / cell) - 1; cy <= Math.floor((y0 + VIEW_H) / cell) + 1; cy++) {
    for (let cx = Math.floor(x0 / cell) - 1; cx <= Math.floor((x0 + VIEW_W) / cell) + 1; cx++) {
      if (noise(cx, cy, 77) > 0.55) continue
      const wx = cx * cell + noise(cx, cy, 78) * 110 - drift
      const wy = cy * cell + noise(cx, cy, 79) * 150 - t * 2
      context.drawImage(cloud(), Math.round(wx - g.camera.x), Math.round(wy - g.camera.y) + HUD_H)
    }
  }
}

function ambient(context: CanvasRenderingContext2D, g: Game, t: number) {
  const cam = g.camera
  if (area(g).open) {
    // Seeds of grass and pollen on the wind, and two butterflies about the meadows.
    for (let i = 0; i < Math.round(VIEW_W / 18); i++) {
      const x = cam.x + ((noise(i, 3) * 900 + t * (14 + noise(i, 4) * 10)) % (VIEW_W + 44)) - 22
      const y = cam.y + ((noise(i, 5) * 300 + Math.sin(t * 1.3 + i) * 10 + t * 3) % (VIEW_H + 22)) - 8
      px(context, i % 3 ? 'rgba(255,250,220,0.7)' : 'rgba(255,240,160,0.9)', x, y)
    }
    if (g.save.area === 'over') for (let i = 0; i < 2; i++) {
      const x = cam.x + 60 + i * 120 + Math.sin(t * 0.7 + i * 3) * 50
      const y = cam.y + 70 + i * 50 + Math.sin(t * 1.1 + i) * 30
      const flap = Math.floor(t * 10 + i) % 2
      const color = i ? '#f8f0a0' : '#f8f8ff'
      px(context, color, x - 2, y - flap, 2, 2)
      px(context, color, x + 1, y - flap, 2, 2)
      px(context, '#40302a', x, y, 1, 2)
    }
  } else {
    // Dust hanging in the air, catching what light there is.
    for (let i = 0; i < 10; i++) {
      const x = cam.x + ((noise(i, 13) * 300 + Math.sin(t * 0.4 + i) * 12) % VIEW_W)
      const y = cam.y + ((noise(i, 14) * 300 - t * (2 + noise(i, 15) * 3)) % VIEW_H + VIEW_H) % VIEW_H
      px(context, 'rgba(255,240,200,0.35)', x, y)
    }
  }
}

function drawActor(context: CanvasRenderingContext2D, g: Game, actor: Actor, x: number, y: number, t: number) {
  const z = actor.z ?? 0
  if (actor.look.startsWith('icon:')) {
    const id = actor.look.slice(5)
    const [, light] = flameColors(id)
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
  live: 'w~slF%PIJHA',
  liveTile,
  hero: drawHero,
  foe: drawFoe,
  npc(context, g, npc, x, y, t) {
    const frame = Math.floor(t * 1.6 + npc.at.col) % 2
    const foot = y + 7
    shadow(context, x, foot - 1, 10)
    let alpha = 1
    if (npc.look === 'spirit') alpha = 0.65 + Math.sin(t * 2) * 0.15
    // They turn to the hero when the hero comes near.
    const hx = g.save.x - x
    const hy = g.save.y - y
    const near = hx * hx + hy * hy < 44 * 44 && g.phase !== 'fade'
    const facing = near ? (Math.abs(hx) > Math.abs(hy) ? (hx > 0 ? 'right' : 'left') : hy > 0 ? 'down' : 'up') : 'down'
    const canvas = npcSprite(npc.look, frame ? 5 : 0, facing)
    // Grandpa Moss turned to stone the night of the storm, until the light comes home.
    if (npc.id === 'moss' && g.save.flags.includes('stone') && !g.save.flags.includes('relit')) context.filter = 'grayscale(1) brightness(0.9)'
    drawCanvas(context, canvas, x, foot - (npc.look === 'spirit' ? 3 + Math.sin(t * 2) * 2 : 0), alpha)
    context.filter = 'none'
  },
  shot: drawShot,
  drop: drawDrop,
  effect: drawEffect,
  block(context, g, _block, x, y) {
    const th = THEMES[g.save.area] ?? THEMES.well!
    px(context, OUT, x - 8, y - 9, 16, 17)
    px(context, th.wall, x - 7, y - 8, 14, 15)
    px(context, th.light, x - 7, y - 8, 14, 3)
    px(context, th.top, x - 7, y + 4, 14, 3)
    px(context, th.top, x - 3, y - 3, 6, 5)
  },
  hud,
  over,
  void: '#000000',
  darkness: '#05040a',
  sight: g => (has(g, 'fire') ? 52 : 26),
}

export function drawGame(context: CanvasRenderingContext2D, g: Game, t: number) {
  LOOK.void = THEMES[g.save.area]?.void ?? '#000000'
  drawWorld(context, LOOK, g, t)
}

// ── The map ─────────────────────────────────────────────────────────────────

const MAP_COLORS: Record<string, string> = {
  '.': '#5aa53a', ',': '#6ab84a', ';': '#3f8a2e', _: '#ead69a', p: '#d4b67c', '=': '#9c6a3c', s: '#5aa6dc', w: '#3480cc', '~': '#275ca8',
  '#': '#8e7c64', T: '#235e2c', b: '#3c8c34', m: '#b4473a', h: '#eadec2', n: '#7a5434', y: '#f0ece0', x: '#5c4a2a', R: '#605140', P: '#e04040',
  E: '#000000', W: '#a0a0a8', g: '#a0a0a8', f: '#9c6a3c', e: '#7aa83a', V: '#eadec2', U: '#47301b', L: '#ffd040', o: '#9c6a3c',
}

export function drawMap(context: CanvasRenderingContext2D, g: Game, t: number) {
  const s = g.save
  px(context, 'rgba(10,8,16,0.92)', 0, HUD_H, VIEW_W, VIEW_H)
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
        px(context, MAP_COLORS[char] ?? '#5aa53a', ox + col * scale, oy + row * scale, scale, scale)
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
    px(context, blink ? '#f2c230' : '#ffffff', hx - 1, hy - 1, 3, 3)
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
    px(context, seen ? '#c8b890' : '#5a5040', x0 + 1, y0 + 1, w - 2, h - 2)
    if (index === g.room && blink) px(context, '#f2c230', x0 + w / 2 - 2, y0 + h / 2 - 2, 4, 4)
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
