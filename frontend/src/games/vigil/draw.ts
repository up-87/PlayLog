import { write } from '../retro/gfx'
import { TILE } from '../retro/platform'
import { MAX_HP, tileAt, VIEW_H, VIEW_W, whipBox, type Drop, type Foe, type Game, type Shot } from './logic'
import { STAGES } from './world'

/** Night Vigil drawn: a 256 × 192 screen, the bar of 32 above and the keep beneath. */
export const SCREEN_W = VIEW_W
export const HUD = 32
export const SCREEN_H = VIEW_H + HUD
type Ctx = CanvasRenderingContext2D

const INK = '#0a0710'
const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}

type Look = { sky: [string, string]; far: string; near: string; stone: string; light: string; dark: string; mortar: string }
const LOOKS: Record<string, Look> = {
  gate: { sky: ['#0c1030', '#3a1c4a'], far: '#1a1838', near: '#24203e', stone: '#5a6078', light: '#8a90a8', dark: '#363a52', mortar: '#2a2c40' },
  bones: { sky: ['#0e0a0a', '#24140e'], far: '#1c120e', near: '#2a1a12', stone: '#6e5a44', light: '#a08a66', dark: '#46362a', mortar: '#30241c' },
  clock: { sky: ['#140c08', '#3a2410'], far: '#2a1a0e', near: '#3a2412', stone: '#7a5a32', light: '#b88a48', dark: '#4e3a20', mortar: '#30220e' },
  throne: { sky: ['#12040a', '#3a0a18'], far: '#24060e', near: '#380a16', stone: '#6a3040', light: '#a8586a', dark: '#42182a', mortar: '#2a0c16' },
}
const lookOf = (g: Game) => LOOKS[STAGES[g.save.stage]!.key]!

export function drawGame(c: Ctx, g: Game, time: number) {
  c.save()
  c.translate(0, HUD)
  c.beginPath()
  c.rect(0, 0, VIEW_W, VIEW_H)
  c.clip()
  const shake = g.shake > 0 ? Math.round(Math.sin(time * 70) * 2) : 0
  drawBack(c, g, time)
  c.save()
  c.translate(-Math.round(g.cam.x) + shake, -Math.round(g.cam.y))
  drawTiles(c, g, time)
  for (const drop of g.drops) drawDrop(c, drop, time)
  for (const foe of g.foes) drawFoe(c, foe, time)
  drawHunter(c, g, time)
  for (const shot of g.shots) drawShot(c, shot, time)
  for (const e of g.effects) {
    const k = e.t / 0.4
    if (e.kind === 'flare') for (let i = 0; i < 6; i++) box(c, i % 2 ? '#ffd23f' : '#ff7a2a', e.x + Math.cos(i) * k * 12 - 1, e.y + Math.sin(i * 2) * k * 10 - k * 8, 2, 2)
    if (e.kind === 'spark') { box(c, '#ffffff', e.x - 4 + k * 2, e.y - 1, 8 - k * 4, 2); box(c, '#ffffff', e.x - 1, e.y - 4 + k * 2, 2, 8 - k * 4) }
    if (e.kind === 'smoke') for (let i = 0; i < 5; i++) box(c, `rgba(200,190,210,${(1 - k) * 0.8})`, e.x - 10 + i * 5, e.y - k * 16 - (i % 2) * 4, 5, 5)
  }
  c.restore()
  if (g.phase === 'dead') box(c, `rgba(120,0,0,${Math.min(0.5, g.phaseT * 0.4)})`, 0, 0, VIEW_W, VIEW_H)
  if (g.phase === 'card' || g.phase === 'over') box(c, 'rgba(6,4,10,0.86)', 0, 0, VIEW_W, VIEW_H)
  if (g.phase === 'clear') {
    box(c, 'rgba(6,4,10,0.6)', 0, 52, VIEW_W, 46)
    const text = 'STAGE CLEAR'
    write(c, text, VIEW_W / 2 - text.length * 2, 62, '#ffd23f', INK)
    const tally = `HEARTS ${String(g.save.hearts).padStart(2, '0')} x 100`
    write(c, tally, VIEW_W / 2 - tally.length * 2, 78, '#ffffff', INK)
  }
  c.restore()
  drawHud(c, g)
}

// ── The keep ────────────────────────────────────────────────────────────────

function drawBack(c: Ctx, g: Game, time: number) {
  const look = lookOf(g)
  const sky = c.createLinearGradient(0, 0, 0, VIEW_H)
  sky.addColorStop(0, look.sky[0])
  sky.addColorStop(1, look.sky[1])
  c.fillStyle = sky
  c.fillRect(0, 0, VIEW_W, VIEW_H)
  const key = STAGES[g.save.stage]!.key
  const far = -g.cam.x * 0.2
  const farY = -g.cam.y * 0.1
  if (key === 'gate') {
    // The moon, and the keep's towers far off.
    c.fillStyle = '#e8e2c8'
    c.beginPath()
    c.arc(196, 30, 14, 0, Math.PI * 2)
    c.fill()
    box(c, '#c8c2a8', 190, 26, 4, 3)
    box(c, '#c8c2a8', 200, 34, 3, 3)
    for (let i = 0; i < 8; i++) {
      const x = ((far + i * 90) % 720 + 720) % 720 - 120
      const h = 50 + ((i * 37) % 40)
      box(c, look.far, x, VIEW_H - h - 30, 26, h + 30)
      for (let m = 0; m < 3; m++) box(c, look.far, x + m * 10 - 2, VIEW_H - h - 36, 6, 6)
      if (i % 3 === 0) box(c, Math.sin(time * 2 + i) > 0.3 ? '#ffd27a' : '#c89a4a', x + 11, VIEW_H - h - 10, 4, 6)
    }
    // Clouds drifting over the moon.
    for (let i = 0; i < 3; i++) box(c, 'rgba(40,30,70,0.7)', ((time * 6 + i * 110 + far * 0.5) % 380) - 60, 20 + i * 14, 60, 5)
    if (g.save.section === 1) {
      // Inside the hall: a wall with tall arched windows onto the night, and pillars before it.
      const wall = -g.cam.x * 0.5
      c.fillStyle = '#1c1a30'
      c.beginPath()
      c.rect(0, 0, VIEW_W, VIEW_H)
      for (let i = 0; i < 8; i++) {
        const x = ((wall + i * 72) % 576 + 576) % 576 - 72
        c.rect(x + 50, VIEW_H - 24, -28, -76)
        c.arc(x + 36, VIEW_H - 100, 14, Math.PI, 0)
      }
      c.fill('evenodd')
      for (let i = 0; i < 8; i++) {
        const x = ((wall + i * 72) % 576 + 576) % 576 - 72
        box(c, '#2a2844', x - 2, 0, 12, VIEW_H)
        box(c, '#3a3858', x - 2, 0, 2, VIEW_H)
        box(c, '#2a2844', x + 22, VIEW_H - 100, 28, 3)
        box(c, '#2a2844', x + 35, VIEW_H - 112, 2, 88)
      }
    }
  } else if (key === 'bones') {
    for (let i = 0; i < 10; i++) {
      const x = ((far + i * 64) % 640 + 640) % 640 - 64
      box(c, look.far, x, 0, 18, VIEW_H)
      // Skulls in the niches.
      for (let r = 0; r < 4; r++) {
        box(c, '#0a0606', x + 22, 18 + r * 36 + farY, 14, 12)
        box(c, '#8a7a5e', x + 25, 21 + r * 36 + farY, 8, 6)
        box(c, '#0a0606', x + 26, 23 + r * 36 + farY, 2, 2)
        box(c, '#0a0606', x + 30, 23 + r * 36 + farY, 2, 2)
      }
    }
  } else if (key === 'clock') {
    // Great gears turning behind.
    const gears = [[60, 40, 30], [180, 110, 40], [120, 200, 24], [40, 260, 34], [200, 330, 30], [90, 420, 38], [190, 520, 28]] as const
    for (const [gx, gy, r] of gears) {
      const y = gy + farY * 3
      if (y < -60 || y > VIEW_H + 60) continue
      const turn = time * (r % 2 ? 0.4 : -0.5)
      c.fillStyle = look.near
      c.beginPath()
      c.arc(gx, y, r, 0, Math.PI * 2)
      c.fill()
      for (let t = 0; t < 10; t++) {
        const a = turn + (t / 10) * Math.PI * 2
        box(c, look.near, gx + Math.cos(a) * (r + 3) - 4, y + Math.sin(a) * (r + 3) - 4, 8, 8)
      }
      c.fillStyle = look.sky[0]
      c.beginPath()
      c.arc(gx, y, r * 0.35, 0, Math.PI * 2)
      c.fill()
    }
    // A pendulum.
    const swing = Math.sin(time * 1.6) * 0.5
    c.strokeStyle = look.far
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(128, 0)
    c.lineTo(128 + Math.sin(swing) * 120, Math.cos(swing) * 120)
    c.stroke()
  } else {
    // Banners and tall windows of red glass.
    for (let i = 0; i < 8; i++) {
      const x = ((far + i * 80) % 640 + 640) % 640 - 80
      box(c, look.far, x, 16, 30, 90)
      box(c, '#6a1020', x + 4, 20, 22, 70)
      box(c, '#a82030', x + 8, 24, 6, 30)
      box(c, '#a82030', x + 16, 24, 6, 30)
      box(c, '#ffd23f', x + 13, 60, 4, 4)
      box(c, '#5a0a1a', x + 44, 10, 16, 60)
      box(c, '#5a0a1a', x + 44, 70, 6, 6)
      box(c, '#5a0a1a', x + 54, 70, 6, 6)
    }
  }
}

function drawTiles(c: Ctx, g: Game, time: number) {
  const look = lookOf(g)
  const c0 = Math.floor(g.cam.x / TILE) - 1
  const r0 = Math.floor(g.cam.y / TILE) - 1
  for (let row = r0; row < r0 + VIEW_H / TILE + 3; row++) {
    for (let col = c0; col < c0 + VIEW_W / TILE + 3; col++) {
      const char = tileAt(g, col, row)
      const x = col * TILE
      const y = row * TILE
      if (row < 0 || row >= g.tiles.length) continue
      if (char === '#') {
        box(c, look.mortar, x, y, TILE, TILE)
        const shift = row % 2 ? 8 : 0
        for (const [bx, by, bw] of [[0, 0, 16], [0, 8, 16]] as const) {
          for (let k = -1; k < 2; k++) {
            const left = Math.max(0, bx + k * 16 + (by ? shift : 8 - shift))
            const right = Math.min(16, bx + k * 16 + (by ? shift : 8 - shift) + bw - 1)
            if (right <= left) continue
            box(c, look.stone, x + left, y + by, right - left, 7)
            box(c, look.light, x + left, y + by, right - left, 1)
            box(c, look.dark, x + left, y + by + 6, right - left, 1)
          }
        }
        if (tileAt(g, col, row - 1) !== '#') {
          box(c, look.light, x, y, TILE, 2)
          box(c, INK, x, y + 2, TILE, 1)
        }
      } else if (char === '/' || char === '\\') {
        // Two steps per tile, in the stone of the keep.
        const right = char === '/'
        for (const [sx, sy] of right ? [[0, 8], [8, 0]] : [[8, 8], [0, 0]]) {
          box(c, INK, x + sx, y + sy, 8, 8)
          box(c, look.stone, x + sx, y + sy, 8, 4)
          box(c, look.light, x + sx, y + sy, 8, 1)
          box(c, look.dark, x + sx + 1, y + sy + 4, 6, 3)
        }
      } else if (char === 'x') {
        box(c, '#000000', x, y, TILE, TILE)
        if (tileAt(g, col, row - 1) !== 'x') {
          box(c, look.light, x, y - 2, TILE, 2)
          box(c, '#ffd23f', x + 6, y + 4, 4, 2)
        }
      } else if ('cG$MKAVW'.includes(char)) {
        drawCandle(c, x + 8, y + 16, time, col)
      }
    }
  }
}

function drawCandle(c: Ctx, x: number, y: number, time: number, seed: number) {
  // A candle on an iron stand.
  box(c, INK, x - 4, y - 3, 8, 3)
  box(c, '#4a4a5a', x - 3, y - 3, 6, 2)
  box(c, '#4a4a5a', x - 1, y - 7, 2, 4)
  box(c, INK, x - 3, y - 15, 6, 9)
  box(c, '#f4ecd0', x - 2, y - 14, 4, 8)
  box(c, '#c8bc98', x + 1, y - 14, 1, 8)
  const flick = Math.sin(time * 12 + seed) > 0 ? 1 : 0
  box(c, '#ff7a2a', x - 2, y - 19 - flick, 4, 4 + flick)
  box(c, '#ffd23f', x - 1, y - 18 - flick, 2, 3)
  c.fillStyle = 'rgba(255,200,100,0.12)'
  c.beginPath()
  c.arc(x, y - 17, 9 + flick, 0, Math.PI * 2)
  c.fill()
}

// ── The hunter ──────────────────────────────────────────────────────────────

const COAT = '#7a2030'
const COAT_DARK = '#4a1020'
const SKIN = '#f0c8a0'
const HAIR = '#ffd23f'
const BOOT = '#3a2a2a'
const BELT = '#c8901a'

function drawHunter(c: Ctx, g: Game, time: number) {
  const b = g.body
  if (g.hurt > 0 && g.phase === 'play' && Math.floor(time * 20) % 2) return
  const x = Math.round(b.x)
  const y = Math.round(b.y)
  const f = g.facing
  c.save()
  c.translate(x, y)
  c.scale(f, 1)
  if (g.phase === 'dead') {
    // Fallen.
    box(c, INK, -12, -6, 24, 6)
    box(c, COAT, -10, -5, 14, 4)
    box(c, HAIR, 4, -6, 6, 5)
    c.restore()
    return
  }
  const walking = Math.abs(b.vx) > 1 && !g.air
  const stepFrame = walking ? Math.floor(time * 8) % 2 : 0
  const crouch = g.crouch && !g.stair
  const tucked = g.air && !g.knock && b.vy < 160
  const top = crouch || tucked ? -20 : -28
  // Legs.
  if (crouch || tucked) {
    box(c, INK, -6, -9, 13, 9)
    box(c, BOOT, -5, -5, 5, 5)
    box(c, BOOT, 1, -8, 5, 4)
    box(c, COAT_DARK, -5, -9, 10, 4)
  } else if (g.stair) {
    const climb = Math.floor(g.stair.at * 24) % 2
    box(c, INK, -5, -11, 11, 11)
    box(c, BOOT, climb ? -4 : 1, -10, 4, 10)
    box(c, BOOT, climb ? 1 : -4, -6, 4, 6)
  } else {
    box(c, INK, -5, -11, 11, 11)
    box(c, BOOT, stepFrame ? -4 : -3, -10, 4, 10)
    box(c, BOOT, stepFrame ? 1 : 0, -10, 4, 10)
  }
  // The coat, the belt and the head.
  const body = top + 8
  box(c, INK, -6, body - 1, 12, (crouch || tucked ? -9 : -11) - body + 2)
  box(c, COAT, -5, body, 10, (crouch || tucked ? -9 : -11) - body)
  box(c, COAT_DARK, -5, body + 6, 3, 6)
  box(c, BELT, -5, body + 8, 10, 2)
  // A long coat's tail behind.
  if (!crouch && !tucked) box(c, COAT_DARK, -6, body + 10, 2, 7 + stepFrame)
  box(c, INK, -4, top - 1, 9, 10)
  box(c, SKIN, -2, top + 2, 6, 6)
  box(c, HAIR, -4, top, 8, 3)
  box(c, HAIR, -4, top, 3, 9)
  box(c, '#c8901a', -5, top + 3, 2, 7)
  box(c, INK, 2, top + 4, 1, 2)
  // The whip arm.
  const whip = g.whip
  if (whip > 0.24) {
    // Drawn back over the shoulder.
    box(c, COAT, -7, body - 4, 3, 6)
    box(c, '#8a6a4a', -9, body - 8, 2, 6)
  } else if (whip > 0) {
    box(c, COAT, 4, body + 1, 6, 3)
  } else box(c, COAT, 2, body + 2, 3, 6)
  c.restore()
  const reach = whipBox(g)
  if (reach) {
    const long = reach.length
    const wy = reach.y
    const wx = g.body.x + g.facing * 8
    const links = Math.round(long / 3)
    for (let i = 0; i < links; i++) {
      const lx = wx + g.facing * i * 3
      const sag = Math.sin((i / links) * Math.PI) * 1.5
      box(c, INK, lx - 1, wy - 1 + sag, 4, 4)
      box(c, g.save.whip >= 2 ? '#d8d8e8' : '#a87a4a', lx, wy + sag, 2, 2)
    }
    box(c, g.save.whip >= 3 ? '#ffd23f' : '#d8d8e8', wx + g.facing * links * 3 - 2, wy - 2, 5, 5)
  } else if (g.whip > 0.24) {
    // Coiled behind.
    for (let i = 0; i < 6; i++) box(c, '#a87a4a', g.body.x - g.facing * (6 + i * 2), g.body.y - 30 + i, 2, 2)
  }
}

// ── Foes ────────────────────────────────────────────────────────────────────

function drawFoe(c: Ctx, foe: Foe, time: number) {
  const flash = foe.hurt > 0 && Math.floor(time * 30) % 2 === 0
  const x = Math.round(foe.x)
  const y = Math.round(foe.y)
  c.save()
  c.translate(x, y)
  c.scale(foe.kind === 'bat' || foe.kind === 'wisp' ? 1 : foe.dir, 1)
  if (flash) c.filter = 'brightness(3)'
  const t = foe.t
  switch (foe.kind) {
    case 'zombie': {
      const rise = foe.mode === 'rise' ? Math.min(1, t / 0.6) : 1
      c.beginPath()
      c.rect(-12, -40, 24, 40)
      c.clip()
      c.translate(0, (1 - rise) * 26)
      const step = Math.floor(time * 5) % 2
      box(c, INK, -6, -27, 12, 27)
      box(c, '#5a6a4a', -5, -26, 9, 8)
      box(c, '#3a3a5a', -5, -18, 10, 10)
      box(c, '#2a2a3a', step ? -5 : -4, -8, 4, 8)
      box(c, '#2a2a3a', step ? 1 : 0, -8, 4, 8)
      box(c, '#5a6a4a', 3, -18, 8, 3)
      box(c, '#ff3a3a', 1, -23, 2, 2)
      break
    }
    case 'bat':
      if (foe.boss) drawGreatBat(c, foe, time)
      else {
        const flap = foe.mode === 'idle' ? 0 : Math.floor(time * 10) % 2
        box(c, INK, -3, -9, 6, 7)
        box(c, '#4a3a5a', -2, -8, 4, 5)
        box(c, '#ff3a3a', -1, -7, 1, 1)
        box(c, '#ff3a3a', 1, -7, 1, 1)
        if (foe.mode === 'idle') box(c, '#4a3a5a', -3, -10, 6, 2)
        else {
          box(c, '#2a1a3a', -8, flap ? -11 : -6, 6, 3)
          box(c, '#2a1a3a', 2, flap ? -11 : -6, 6, 3)
        }
      }
      break
    case 'skeleton': {
      const bone = '#e8e2d0'
      box(c, INK, -5, -29, 11, 29)
      box(c, bone, -3, -28, 7, 6)
      box(c, INK, 0, -26, 2, 2)
      box(c, bone, -1, -22, 2, 10)
      for (let r = 0; r < 3; r++) box(c, bone, -4, -20 + r * 3, 8, 1)
      box(c, bone, -3, -12, 2, 12)
      box(c, bone, 2, -12, 2, 12)
      // The throwing arm, up just before a throw.
      if (t > 1.6) box(c, bone, 3, -30, 2, 9)
      else box(c, bone, 3, -20, 6, 2)
      break
    }
    case 'knight': {
      const step = Math.floor(time * 3) % 2
      box(c, INK, -8, -31, 16, 31)
      box(c, '#8a90a8', -6, -30, 11, 9)
      box(c, INK, 0, -26, 5, 2)
      box(c, '#6a7088', -7, -21, 13, 12)
      box(c, '#b8c0d8', -7, -21, 13, 2)
      box(c, '#4a5068', step ? -6 : -5, -9, 5, 9)
      box(c, '#4a5068', step ? 1 : 0, -9, 5, 9)
      // The shield and the spear.
      box(c, '#a83030', -9, -20, 4, 11)
      box(c, '#8a6a4a', 6, -34, 2, 26)
      box(c, '#d8d8e8', 5, -38, 4, 5)
      break
    }
    case 'wisp': {
      const glow = c.createRadialGradient(0, -6, 1, 0, -6, 10)
      glow.addColorStop(0, 'rgba(160,220,255,0.9)')
      glow.addColorStop(1, 'rgba(60,120,255,0)')
      c.fillStyle = glow
      c.fillRect(-12, -18, 24, 24)
      box(c, INK, -5, -12, 10, 9)
      box(c, '#d0e8ff', -4, -11, 8, 7)
      box(c, '#1a2a5a', -3, -9, 2, 2)
      box(c, '#1a2a5a', 1, -9, 2, 2)
      for (let i = 0; i < 3; i++) box(c, '#6ab0ff', -4 + i * 3, -15 - (Math.floor(time * 10 + i) % 3), 2, 3)
      break
    }
    case 'colossus':
      drawColossus(c, foe, time)
      break
    case 'reaper':
      drawReaper(c, foe, time)
      break
    case 'duke':
      drawDuke(c, foe, time)
      break
    case 'beast':
      drawBeast(c, foe, time)
      break
  }
  c.restore()
}

function drawGreatBat(c: Ctx, foe: Foe, time: number) {
  const sleeping = foe.mode === 'sleep'
  const flap = sleeping ? 0 : Math.sin(time * 9)
  box(c, INK, -9, -18, 18, 16)
  box(c, '#4a2a5a', -8, -17, 16, 14)
  box(c, '#6a4a7a', -5, -14, 10, 8)
  box(c, '#ff3a3a', -5, -14, 3, 2)
  box(c, '#ff3a3a', 2, -14, 3, 2)
  box(c, '#ffffff', -3, -8, 2, 3)
  box(c, '#ffffff', 1, -8, 2, 3)
  box(c, '#4a2a5a', -7, -21, 3, 4)
  box(c, '#4a2a5a', 4, -21, 3, 4)
  if (sleeping) {
    box(c, '#2a1a3a', -11, -18, 4, 14)
    box(c, '#2a1a3a', 7, -18, 4, 14)
    return
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const wx = side * (10 + i * 6)
      const wy = -12 - flap * (4 + i * 3) + i * 1
      box(c, '#2a1a3a', side > 0 ? wx - 1 : wx - 6, wy, 7, 6 - i)
    }
  }
}

function drawColossus(c: Ctx, foe: Foe, time: number) {
  const bone = '#e8e2d0'
  const shade = '#a8a290'
  const sway = Math.sin(time * 3) * 1
  // A tower of bones: legs, a cage of ribs, and a skull of a head.
  box(c, INK, -14, -47, 28, 47)
  box(c, shade, -11, -14, 6, 14)
  box(c, shade, 5, -14, 6, 14)
  box(c, bone, -12, -16, 24, 3)
  for (let r = 0; r < 5; r++) box(c, bone, -12 + sway, -34 + r * 4, 24, 2)
  box(c, bone, -1 + sway, -36, 3, 22)
  box(c, bone, -9 + sway, -47, 18, 12)
  box(c, INK, -6 + sway, -43, 4, 4)
  box(c, INK, 2 + sway, -43, 4, 4)
  box(c, '#ff3a3a', -5 + sway, -42, 2, 2)
  box(c, '#ff3a3a', 3 + sway, -42, 2, 2)
  box(c, INK, -4 + sway, -38, 8, 2)
  // The throwing arm.
  if (foe.mode === 'throw') box(c, bone, 10, -58, 4, 22)
  else box(c, bone, 12, -32, 10, 4)
  box(c, bone, -18, -32, 6, 4)
}

function drawReaper(c: Ctx, foe: Foe, time: number) {
  const hover = Math.sin(time * 3) * 2
  c.translate(0, hover)
  // A hooded cloak, ragged below, with a clock for a face.
  box(c, INK, -11, -31, 22, 28)
  box(c, '#3a2a4a', -10, -30, 20, 24)
  for (let i = 0; i < 5; i++) box(c, '#3a2a4a', -10 + i * 4, -6, 3, 3 + ((i + Math.floor(time * 6)) % 3))
  box(c, '#1a1028', -6, -28, 12, 10)
  box(c, '#e8d8a0', -5, -27, 10, 8)
  const hand = time * 4
  box(c, INK, -1, -24, 2, 2)
  box(c, INK, Math.round(Math.cos(hand) * 3) - 1, -24 + Math.round(Math.sin(hand) * 3), 2, 2)
  // The scythe.
  box(c, '#8a6a4a', 11, -38, 2, 36)
  const raise = foe.mode === 'cast' ? -4 : 0
  box(c, '#d8d8e8', 1, -40 + raise, 12, 3)
  box(c, '#d8d8e8', 0, -38 + raise, 3, 4)
}

function drawDuke(c: Ctx, foe: Foe, time: number) {
  if (foe.mode === 'gone' || foe.mode === 'idle') {
    // Only bats where he will be: a hint.
    for (let i = 0; i < 3; i++) box(c, '#2a1a3a', Math.sin(time * 8 + i * 2) * 10, -20 - i * 6, 4, 2)
    return
  }
  const appear = Math.min(1, foe.t / 0.3)
  c.globalAlpha = appear
  box(c, INK, -9, -33, 18, 33)
  // The cape, wide, red inside.
  box(c, '#1a0a14', -9, -24, 18, 24)
  box(c, '#a8102a', -7, -22, 14, 20)
  box(c, '#2a1a2a', -4, -24, 8, 22)
  box(c, '#ffd23f', -1, -20, 2, 2)
  box(c, '#e8e0f0', -4, -32, 8, 8)
  box(c, '#2a1a2a', -4, -33, 8, 3)
  box(c, '#ff3a3a', 0, -29, 2, 1)
  box(c, '#1a0a14', -9, -27, 4, 4)
  box(c, '#1a0a14', 5, -27, 4, 4)
  if (foe.t > 0.6 && foe.t < 0.9) {
    // The cape thrown open before the fire.
    box(c, '#a8102a', -14, -24, 6, 20)
    box(c, '#a8102a', 8, -24, 6, 20)
  }
  c.globalAlpha = 1
}

function drawBeast(c: Ctx, foe: Foe, time: number) {
  const rise = foe.mode === 'rise' ? Math.min(1, foe.t) : 1
  c.globalAlpha = rise
  const crouch = foe.mode === 'wait' ? 2 : 0
  box(c, INK, -19, -31 + crouch, 38, 31 - crouch)
  box(c, '#4a1a2a', -17, -28 + crouch, 30, 20)
  box(c, '#7a2a3a', -12, -24 + crouch, 18, 10)
  box(c, '#3a1020', -16, -9, 8, 9)
  box(c, '#3a1020', 6, -9, 8, 9)
  // A horned head forward.
  box(c, '#5a1a2a', 10, -30 + crouch, 10, 10)
  box(c, '#e8e0d0', 12, -34 + crouch, 2, 5)
  box(c, '#e8e0d0', 17, -34 + crouch, 2, 5)
  box(c, '#ffd23f', 15, -27 + crouch, 3, 2)
  // Wings.
  const flap = foe.mode === 'leap' ? -6 : Math.sin(time * 4) * 2
  box(c, '#2a0a14', -22, -40 + flap, 14, 14)
  box(c, '#2a0a14', -6, -42 + flap, 12, 12)
  c.globalAlpha = 1
}

// ── Shots and drops ─────────────────────────────────────────────────────────

function drawShot(c: Ctx, shot: Shot, time: number) {
  const x = Math.round(shot.x)
  const y = Math.round(shot.y)
  const spin = Math.floor(shot.spin * 14) % 4
  switch (shot.kind) {
    case 'bone':
      box(c, INK, x - 4, y - 4, 8, 8)
      if (spin % 2) box(c, '#e8e2d0', x - 3, y - 1, 6, 2)
      else box(c, '#e8e2d0', x - 1, y - 3, 2, 6)
      box(c, '#e8e2d0', x - 1, y - 1, 2, 2)
      break
    case 'fire':
      box(c, '#ff3a1a', x - 3, y - 3, 6, 6)
      box(c, '#ffd23f', x - 1, y - 1, 3, 3)
      box(c, '#ff7a2a', x - Math.sign(shot.vx) * 5, y - 1, 3, 2)
      break
    case 'sickle': {
      c.save()
      c.translate(x, y)
      c.rotate(shot.spin * 10)
      box(c, INK, -5, -5, 10, 3)
      box(c, '#d8d8e8', -4, -4, 8, 1)
      box(c, '#d8d8e8', 3, -4, 1, 6)
      c.restore()
      break
    }
    case 'dagger':
      box(c, INK, x - 6, y - 2, 12, 4)
      box(c, '#e8eef6', x - 5 + (shot.vx > 0 ? 3 : 0), y - 1, 8, 2)
      box(c, BELT, x + (shot.vx > 0 ? -5 : 3), y - 2, 2, 4)
      break
    case 'axe': {
      c.save()
      c.translate(x, y)
      c.rotate(shot.spin * 12 * Math.sign(shot.vx || 1))
      box(c, '#8a6a4a', -1, -6, 2, 12)
      box(c, INK, 0, -7, 7, 7)
      box(c, '#d8d8e8', 1, -6, 5, 5)
      c.restore()
      break
    }
    case 'holy':
      box(c, INK, x - 3, y - 4, 6, 8)
      box(c, '#6ab0ff', x - 2, y - 2, 4, 5)
      box(c, '#e8e8f0', x - 1, y - 4, 2, 2)
      break
    case 'flame':
      for (let i = -1; i <= 1; i++) {
        const h = 8 + ((Math.floor(time * 16) + i * 2) % 3) * 3
        box(c, '#3a7aff', x + i * 5 - 2, y - h, 5, h)
        box(c, '#d0e8ff', x + i * 5 - 1, y - h + 3, 3, h - 4)
      }
      break
  }
}

function drawDrop(c: Ctx, drop: Drop, time: number) {
  if (drop.life < 2 && Math.floor(time * 10) % 2) return
  const x = Math.round(drop.x)
  const y = Math.round(drop.y)
  switch (drop.kind) {
    case 'heart':
      box(c, '#ff3a5a', x - 3, y - 2, 2, 2)
      box(c, '#ff3a5a', x + 1, y - 2, 2, 2)
      box(c, '#ff3a5a', x - 3, y, 6, 2)
      box(c, '#ff3a5a', x - 1, y + 2, 2, 1)
      break
    case 'bigheart':
      box(c, INK, x - 6, y - 5, 12, 11)
      box(c, '#ff3a5a', x - 5, y - 4, 4, 3)
      box(c, '#ff3a5a', x + 1, y - 4, 4, 3)
      box(c, '#ff3a5a', x - 5, y - 1, 10, 3)
      box(c, '#ff3a5a', x - 3, y + 2, 6, 2)
      box(c, '#ff3a5a', x - 1, y + 4, 2, 1)
      box(c, '#ffffff', x - 4, y - 3, 1, 1)
      break
    case 'money':
      box(c, INK, x - 5, y - 6, 10, 12)
      box(c, '#c8901a', x - 4, y - 2, 8, 7)
      box(c, '#c8901a', x - 2, y - 5, 4, 3)
      box(c, '#ffd23f', x - 1, y, 2, 3)
      break
    case 'meat':
      box(c, INK, x - 6, y - 4, 12, 9)
      box(c, '#a84a2a', x - 5, y - 3, 8, 7)
      box(c, '#e8e2d0', x + 3, y - 1, 3, 3)
      box(c, '#d86a3a', x - 4, y - 3, 4, 2)
      break
    case 'dagger':
      box(c, INK, x - 7, y - 2, 14, 5)
      box(c, '#e8eef6', x - 3, y - 1, 9, 2)
      box(c, BELT, x - 6, y - 2, 3, 4)
      break
    case 'axe':
      box(c, '#8a6a4a', x - 1, y - 6, 2, 12)
      box(c, INK, x, y - 7, 7, 7)
      box(c, '#d8d8e8', x + 1, y - 6, 5, 5)
      break
    case 'holy':
      box(c, INK, x - 3, y - 5, 7, 10)
      box(c, '#6ab0ff', x - 2, y - 2, 5, 6)
      box(c, '#e8e8f0', x - 1, y - 5, 2, 3)
      break
    case 'whip':
      for (let i = 0; i < 5; i++) box(c, i % 2 ? '#d8d8e8' : '#ffd23f', x - 6 + i * 3, y - 2 + (i % 2) * 2, 3, 3)
      break
    case 'orb': {
      const pulse = Math.sin(time * 6) * 2
      const glow = c.createRadialGradient(x, y, 1, x, y, 12 + pulse)
      glow.addColorStop(0, 'rgba(255,240,160,1)')
      glow.addColorStop(1, 'rgba(255,120,60,0)')
      c.fillStyle = glow
      c.fillRect(x - 16, y - 16, 32, 32)
      box(c, '#ffd23f', x - 4, y - 4, 8, 8)
      box(c, '#ffffff', x - 2, y - 2, 3, 3)
      break
    }
  }
}

// ── The bar above ───────────────────────────────────────────────────────────

function drawHud(c: Ctx, g: Game) {
  const s = g.save
  box(c, '#000000', 0, 0, SCREEN_W, HUD)
  write(c, `SCORE ${String(s.score).padStart(6, '0')}`, 4, 3, '#ffffff')
  write(c, `STAGE ${s.stage + 1}-${s.section + 1}`, 92, 3, '#ffffff')
  write(c, 'PLAYER', 4, 12, '#ffffff')
  write(c, 'ENEMY', 4, 21, '#ffffff')
  for (let i = 0; i < MAX_HP; i++) {
    box(c, i < s.hp ? '#ff3a5a' : '#3a1a22', 32 + i * 4, 12, 3, 6)
    const boss = g.bossHp
    const enemy = boss ? Math.ceil((boss.hp / boss.max) * MAX_HP) : MAX_HP
    box(c, i < enemy ? '#ffb43a' : '#3a2a12', 32 + i * 4, 21, 3, 6)
  }
  // The sub-weapon in a frame, hearts and lives beside it.
  box(c, '#ff3a5a', 170, 3, 82, 26)
  box(c, '#000000', 171, 4, 80, 24)
  box(c, '#ff3a5a', 172, 5, 26, 22)
  box(c, '#000000', 173, 6, 24, 20)
  if (s.sub) drawDrop(c, { x: 185, y: 16, vy: 0, kind: s.sub, life: 9 }, 0)
  drawDrop(c, { x: 207, y: 9, vy: 0, kind: 'heart', life: 9 }, 0)
  write(c, `-${String(s.hearts).padStart(2, '0')}`, 212, 7, '#ffffff')
  write(c, `P-${String(Math.max(0, s.lives)).padStart(2, '0')}`, 204, 17, '#ffffff')
  for (let i = 0; i < s.whip; i++) box(c, '#ffd23f', 236 + i * 4, 18, 3, 3)
}
