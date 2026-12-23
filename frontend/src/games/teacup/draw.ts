import { write } from '../retro/gfx'
import { type Foe, H, W } from '../shmup/core'
import { bits, disc, line, rect, ring, walls } from '../shmup/paint'
import { type Craft, CRAFTS, radiusOf, type Run, SUGAR_STEPS } from './logic'

/** Teacup Squadron on its 320 × 180 screen: pastel, round, with faces on everything. */
export const SCREEN_W = W
export const SCREEN_H = H

export type Extras = { time: number; shake: number }

const INK = '#3a2a4a'

/** Two dots of eyes with a shine, looking at [lookX]; shut when [shut]. */
function eyes(c: CanvasRenderingContext2D, x: number, y: number, gap: number, size = 1, shut = false) {
  for (const side of [-1, 1]) {
    const ex = x + side * gap
    if (shut) rect(c, ex - size, y, size * 2 + 1, 1, INK)
    else {
      rect(c, ex - size + 1, y - size, size * 2, size * 2 + 1, INK)
      rect(c, ex - size + 1, y - size, 1, 1, '#fff')
    }
  }
}

export function drawCraft(c: CanvasRenderingContext2D, craft: Craft, x: number, y: number, t: number, scale = 1) {
  c.save()
  c.translate(Math.round(x), Math.round(y))
  if (scale !== 1) c.scale(scale, scale)
  const bob = Math.round(Math.sin(t * 6))
  switch (craft) {
    case 'teapot':
      disc(c, -9, bob, 3, INK)
      disc(c, -9, bob, 2, '#ffb3d1')
      disc(c, 0, bob, 7, INK)
      disc(c, 0, bob, 6, '#fff0f6')
      rect(c, -6, bob + 1, 12, 2, '#ff8ab8')
      line(c, 6, bob, 11, bob - 4, INK)
      line(c, 6, bob + 1, 11, bob - 3, '#fff0f6')
      rect(c, -2, bob - 8, 4, 2, '#ff8ab8')
      rect(c, -1, bob - 9, 2, 1, INK)
      eyes(c, 1, bob - 1, 2)
      if (Math.floor(t * 8) % 2) rect(c, 12, bob - 6, 2, 1, '#fff')
      break
    case 'toaster':
      rect(c, -8, bob - 5, 16, 11, INK)
      rect(c, -7, bob - 4, 14, 9, '#d8dde8')
      rect(c, -7, bob - 4, 14, 2, '#f4f6fa')
      rect(c, -5, bob - 9, 4, 5, '#e8a860')
      rect(c, 1, bob - 8, 4, 4, '#e8a860')
      rect(c, -5, bob - 9, 4, 1, '#c07830')
      line(c, -9, bob - 2, -13, bob - 6 + (Math.floor(t * 12) % 2) * 3, '#fff')
      eyes(c, 1, bob, 3)
      rect(c, 6, bob + 2, 2, 2, '#ff5a5a')
      break
    case 'duck':
      disc(c, -2, bob + 2, 7, INK)
      disc(c, -2, bob + 2, 6, '#ffe066')
      disc(c, 4, bob - 4, 5, INK)
      disc(c, 4, bob - 4, 4, '#ffe066')
      rect(c, 8, bob - 4, 5, 2, '#ff9a3a')
      rect(c, 8, bob - 2, 4, 1, '#e07020')
      rect(c, 2, bob - 7, 6, 2, '#6a4a3a')
      rect(c, 3, bob - 6, 2, 2, '#a0e8ff')
      rect(c, 6, bob - 6, 2, 2, '#a0e8ff')
      line(c, -6, bob, -10, bob - 3 - (Math.floor(t * 10) % 2) * 2, '#ffd23a')
      break
  }
  c.restore()
}

const LOOK = [
  { sky: ['#bfe6ff', '#d8f0ff', '#ffe6f2'], wall: '#fff', edge: '#fff' },
  { sky: ['#cfeff0', '#e4f8f8', '#f4fcfc'], wall: '#9ad8e8', edge: '#e8fbff' },
  { sky: ['#1a0a3a', '#2a1050', '#3a1a60'], wall: '#fff', edge: '#fff' },
]

export function paint(c: CanvasRenderingContext2D, run: Run, extras: Extras) {
  const t = extras.time
  if (run.phase === 'pick') return pickScreen(c, run, t)
  const look = LOOK[run.stageNo - 1]!
  c.save()
  if (extras.shake > 0) c.translate(Math.round((Math.random() - 0.5) * extras.shake * 5), Math.round((Math.random() - 0.5) * extras.shake * 5))
  for (let k = 0; k < 3; k++) rect(c, -4, -4 + (k * (H + 8)) / 3, W + 8, (H + 8) / 3 + 1, look.sky[k]!)
  background(c, run, t)
  walls(c, run, look.wall, look.edge, (x, y0, y1, column, ceiling) => {
    // Tiles of the bathroom, a shelf above.
    if (ceiling) {
      rect(c, x, y1 - 4, 8, 4, '#c8a078')
      rect(c, x, y1 - 4, 8, 1, '#e8c8a0')
    } else {
      rect(c, x, y0, 8, y1 - y0, column % 2 ? '#7ac8dc' : '#8ad4e6')
      rect(c, x, y0 + 8, 8, 1, '#5ab0c8')
      rect(c, x, y0, 8, 1, '#fff')
    }
  })
  for (const p of run.pickups) pickup(c, p.kind, p.x, p.y, p.age)
  for (const foe of run.foes) drawFoe(c, foe, t)
  for (const shot of run.shots) drawShot(c, shot.kind, shot.x, shot.y, shot.r)
  for (const shot of run.foeShots) foeShot(c, shot.kind, shot.x, shot.y, t)
  for (const buddy of run.buddies) biscuit(c, buddy.x, buddy.y, t)
  if (run.phase !== 'dying' && run.phase !== 'over') ship(c, run, t)
  bits(c, run)
  c.restore()
  hud(c, run, t)
}

function background(c: CanvasRenderingContext2D, run: Run, t: number) {
  const s = run.scroll
  const wrap = (x: number, span: number) => ((x % span) + span) % span - 40
  if (run.stageNo === 1) {
    // Clouds like cream puffs, and hills of cake far below.
    for (let k = 0; k < 7; k++) {
      const x = wrap(k * 70 - s * (0.2 + (k % 3) * 0.1), W + 80)
      const y = 20 + ((k * 47) % 100)
      disc(c, x, y, 9, '#fff')
      disc(c, x + 9, y + 2, 7, '#fff')
      disc(c, x - 8, y + 3, 6, '#fff')
    }
    for (let k = 0; k < 6; k++) {
      const x = wrap(k * 80 - s * 0.5, W + 80)
      disc(c, x, H + 10, 34, k % 2 ? '#ffc6dd' : '#ffe0a8')
      rect(c, x - 30, H - 22, 60, 3, '#fff')
      if (k % 2) disc(c, x, H - 26, 3, '#ff4a6a')
    }
  } else if (run.stageNo === 2) {
    // Bathroom tiles, rising bubbles.
    const off = Math.round(s * 0.3) % 16
    for (let x = -off; x < W; x += 16) rect(c, x, 0, 1, H, '#b8e4ea')
    for (let y = 0; y < H; y += 16) rect(c, 0, y, W, 1, '#b8e4ea')
    for (let k = 0; k < 14; k++) {
      const x = wrap(k * 31 - s * 0.4, W + 60)
      const y = H - ((t * (12 + (k % 4) * 6) + k * 40) % (H + 20))
      ring(c, x, y, 2 + (k % 3), '#fff')
    }
  } else {
    // Stars, and a disco floor flashing to the beat.
    for (let k = 0; k < 40; k++) {
      const x = wrap(k * 41 - s * (0.1 + (k % 3) * 0.1), W + 80)
      rect(c, x, (k * 53) % 140, 1, 1, k % 5 ? '#c8a0ff' : '#fff')
    }
    const beat = Math.floor(t / 0.55)
    const off = Math.round(s * 0.8) % 20
    for (let x = -off; x < W; x += 20) {
      for (let row = 0; row < 2; row++) {
        const lit = (Math.floor((x + off + s * 0.8) / 20) + row + beat) % 3 === 0
        rect(c, x, H - 20 + row * 10, 19, 9, lit ? ['#ff5ad0', '#5ad0ff', '#ffe05a'][(beat + row) % 3]! : '#3a1a60')
      }
    }
  }
}

function ship(c: CanvasRenderingContext2D, run: Run, t: number) {
  const s = run.ship
  if (s.invuln > 0 && Math.floor(t * 20) % 2) return
  const scale = s.effect === 'big' ? 2 : s.effect === 'tiny' ? 0.5 : 1
  drawCraft(c, run.craft, s.x, s.y, t, scale)
  if (s.shield) ring(c, s.x, s.y, radiusOf(s) + 9, Math.floor(t * 8) % 2 ? '#a0e8ff' : '#fff')
}

function biscuit(c: CanvasRenderingContext2D, x: number, y: number, t: number) {
  disc(c, x, y, 5, INK)
  disc(c, x, y, 4, '#e8b070')
  for (let k = 0; k < 4; k++) rect(c, x - 2 + (k % 2) * 3, y - 2 + Math.floor(k / 2) * 3, 1, 1, '#a06030')
  eyes(c, x, y - 1, 2, 0.5, Math.floor(t * 2) % 5 === 0)
}

function drawShot(c: CanvasRenderingContext2D, kind: string, x: number, y: number, r: number) {
  switch (kind) {
    case 'steam':
      disc(c, x, y, r, '#fff')
      disc(c, x + 1, y - 1, r - 1, '#f0f8ff')
      break
    case 'crumb':
      rect(c, x - 2, y - 1, 4, 3, '#d89040')
      break
    case 'toast':
      rect(c, x - r, y - r, r * 2, r * 2, '#c07830')
      rect(c, x - r + 1, y - r + 1, r * 2 - 2, r * 2 - 2, '#f0c070')
      break
    case 'bubbleShot':
      ring(c, x, y, r, '#7ad8ff')
      rect(c, x - 1, y - 1, 1, 1, '#fff')
      break
    case 'biscuit':
      disc(c, x, y, 1.5, '#e8b070')
      break
  }
}

function foeShot(c: CanvasRenderingContext2D, kind: string, x: number, y: number, t: number) {
  switch (kind) {
    case 'bubble':
      ring(c, x, y, 3, '#5ab0e8')
      rect(c, x - 1, y - 1, 1, 1, '#fff')
      break
    case 'drop':
      disc(c, x, y, 2, '#3a9ae8')
      rect(c, x, y - 3, 1, 2, '#3a9ae8')
      break
    case 'flame':
      disc(c, x, y, 3, Math.floor(t * 12) % 2 ? '#ff8a2a' : '#ffd23a')
      rect(c, x, y - 4, 1, 2, '#ffe066')
      break
    case 'slice':
      for (let k = 0; k < 5; k++) rect(c, x - 3 + k, y - 2 + Math.floor(k / 2), 6 - k, 1, k < 2 ? '#fff' : '#ff8ab8')
      break
    case 'hairball':
      disc(c, x, y, 3, '#8a7a6a')
      line(c, x - 4, y - 2, x + 3, y + 3, '#5a4a3a')
      break
    case 'zzz':
      write(c, 'Z', x - 1, y - 2, '#5a6ab8', '#fff')
      break
    case 'note':
      rect(c, x - 2, y, 3, 2, Math.floor(t * 4) % 2 ? '#ff5ad0' : '#5ad0ff')
      rect(c, x, y - 4, 1, 4, '#fff')
      rect(c, x + 1, y - 4, 2, 1, '#fff')
      break
    default:
      disc(c, x, y, 2, '#ff5a9a')
      rect(c, x, y, 1, 1, '#fff')
  }
}

function pickup(c: CanvasRenderingContext2D, kind: string, x: number, y: number, age: number) {
  const sparkle = Math.floor(age * 6) % 3 === 0
  if (kind === 'sugar') {
    rect(c, x - 5, y - 5, 10, 10, INK)
    rect(c, x - 4, y - 4, 8, 8, '#fff')
    rect(c, x - 4, y + 2, 8, 2, '#e8e0f0')
    if (sparkle) rect(c, x + 5, y - 7, 1, 3, '#fff')
  } else {
    // A fortune cookie, a slip of paper peeking out.
    disc(c, x, y, 6, INK)
    disc(c, x, y, 5, '#f0c070')
    line(c, x - 4, y + 1, x + 4, y - 1, '#c08030')
    rect(c, x + 3, y - 5, 5, 2, '#fff')
    if (sparkle) rect(c, x - 7, y - 6, 1, 1, '#fff')
  }
}

function drawFoe(c: CanvasRenderingContext2D, foe: Foe, t: number) {
  const white = foe.flash > 0
  const tint = (color: string) => (white ? '#fff' : color)
  const { x, y } = foe
  const wob = Math.sin(t * 8 + foe.id)
  switch (foe.kind) {
    case 'sock':
      rect(c, x - 3, y - 7, 6, 9, tint(INK))
      rect(c, x - 2, y - 6, 4, 8, tint('#fff'))
      rect(c, x - 2, y - 4, 4, 2, tint('#ff6a8a'))
      rect(c, x - 7, y, 8, 5, tint(INK))
      rect(c, x - 6, y + 1, 7, 3, tint('#fff'))
      rect(c, x - 6, y + 1, 2, 3, tint('#ff6a8a'))
      break
    case 'plane':
      for (let k = 0; k < 10; k++) rect(c, x - 5 + k, y - Math.floor((10 - k) / 3), 1, Math.floor((10 - k) / 1.6) + 1, tint(k === 0 ? INK : '#fff'))
      line(c, x - 5, y, x + 5, y, '#c8c8e0')
      break
    case 'jelly':
      disc(c, x, y, 7 + wob * 0.6, tint('#ff8ad0'))
      rect(c, x - 7, y + 3, 15, 4, tint('#ff8ad0'))
      disc(c, x - 2, y - 3, 2, '#ffd0ee')
      eyes(c, x, y, 3)
      break
    case 'umbrella':
      for (let k = -7; k <= 7; k++) rect(c, x + k, y - 6 + Math.round((k * k) / 12), 1, 6 - Math.round((k * k) / 12), tint(k % 4 < 2 ? '#ff5a7a' : '#fff'))
      rect(c, x, y, 1, 7, INK)
      rect(c, x - 2, y + 6, 3, 1, INK)
      break
    case 'soap':
      rect(c, x - 7, y - 4, 14, 9, tint(INK))
      rect(c, x - 6, y - 3, 12, 7, tint('#ffb0d8'))
      rect(c, x - 6, y - 3, 12, 2, tint('#ffd8ec'))
      eyes(c, x, y, 3)
      ring(c, x + 6, y - 7 - wob, 2, '#fff')
      break
    case 'brush':
      rect(c, x - 2, y - 1, 12, 2, tint('#5ad0ff'))
      rect(c, x - 6, y - 4, 5, 3, tint('#fff'))
      rect(c, x - 6, y - 1, 5, 2, tint('#5ad0ff'))
      break
    case 'shower': {
      const side = foe.move.kind === 'mount' ? foe.move.side : -1
      disc(c, x, y, 6, tint('#c8d0dc'))
      rect(c, x - 6, side < 0 ? y + 3 : y - 5, 12, 2, tint('#8a98a8'))
      for (let k = -2; k <= 2; k++) rect(c, x + k * 2, side < 0 ? y + 6 : y - 7, 1, 1, '#5ab0e8')
      eyes(c, x, y - 1, 2)
      break
    }
    case 'bubble':
      ring(c, x, y, 5 + wob * 0.4, tint('#7ad8ff'))
      rect(c, x - 2, y - 2, 2, 1, '#fff')
      break
    case 'ball':
      disc(c, x, y, 7, tint('#c8c8d8'))
      for (let k = 0; k < 12; k++) if ((k + Math.floor(t * 6)) % 3 === 0) rect(c, x - 5 + (k % 4) * 3, y - 4 + Math.floor(k / 4) * 3, 2, 2, ['#ff5ad0', '#5ad0ff', '#ffe05a'][k % 3]!)
      rect(c, x, y - 12, 1, 5, '#fff')
      break
    case 'teeth': {
      const bite = Math.abs(Math.sin(t * 10 + foe.id)) * 3
      rect(c, x - 6, y - 4 - bite, 12, 4, tint('#ff8a9a'))
      rect(c, x - 5, y - 1 - bite, 10, 2, '#fff')
      rect(c, x - 6, y + bite, 12, 4, tint('#ff8a9a'))
      rect(c, x - 5, y + bite - 1, 10, 2, '#fff')
      break
    }
    case 'sushi':
      rect(c, x - 6, y - 1, 12, 5, tint('#fff'))
      rect(c, x - 6, y - 4, 12, 4, tint('#ff8a5a'))
      rect(c, x - 5, y - 3, 2, 1, '#ffc0a0')
      rect(c, x - 1, y - 1, 2, 5, '#2a4a3a')
      eyes(c, x, y + 1, 3, 0.5)
      break
    case 'note':
      disc(c, x - 2, y + 2, 3, tint('#ffe05a'))
      rect(c, x, y - 6, 1, 8, tint('#fff'))
      rect(c, x + 1, y - 6, 3, 2, tint('#fff'))
      break
    case 'cookieJar':
      rect(c, x - 7, y - 6, 14, 13, tint(INK))
      rect(c, x - 6, y - 5, 12, 11, tint('#d8f0ff'))
      rect(c, x - 7, y - 8, 14, 3, tint('#ff8ab8'))
      disc(c, x, y + 1, 3, '#f0c070')
      break
    case 'sponge':
      rect(c, x - 9, y - 7, 18, 14, '#c8a020')
      rect(c, x - 8, y - 6, 16, 12, '#ffe066')
      for (let k = 0; k < 5; k++) disc(c, x - 5 + ((k * 7) % 11), y - 3 + ((k * 5) % 7), 1, '#d8b030')
      eyes(c, x, y - 1, 3, 1, true)
      break
    case 'bigPudding':
      rect(c, x - 14, y - 4, 28, 16, tint('#8a4a2a'))
      disc(c, x, y - 4, 14, tint('#a8603a'))
      for (let k = -12; k <= 12; k += 4) rect(c, x + k, y - 12 + Math.abs(k) / 3, 3, 6 + ((k / 4) % 2 ? 3 : 0), '#fff8e0')
      disc(c, x, y - 18, 3, '#ff3a4a')
      eyes(c, x, y + 2, 5, 1.5)
      break
    case 'bigDuckie':
      disc(c, x + 2, y + 4, 14, tint('#ffd23a'))
      disc(c, x - 6, y - 8, 9, tint('#ffd23a'))
      rect(c, x - 18, y - 8, 7, 4, '#ff8a2a')
      eyes(c, x - 6, y - 10, 3, 1.5)
      rect(c, x - 10, y - 15, 9, 2, INK)
      break
    case 'bigSpeaker':
      rect(c, x - 13, y - 16, 26, 32, tint('#2a1a3a'))
      for (const dy of [-7, 7]) {
        const pump = 1 + (Math.floor(t / 0.275) % 2)
        disc(c, x, y + dy, 6 + pump, '#5a4a6a')
        disc(c, x, y + dy, 3, '#ff5ad0')
      }
      break
    case 'gateau': {
      const angry = foe.hp < foe.max / 2
      for (const [w, dy, color] of [[40, 12, '#ffb3d1'], [30, -2, '#fff0f6'], [20, -14, '#ffb3d1']] as const) {
        rect(c, x - w / 2 - 1, y + dy - 7, w + 2, 14, tint(INK))
        rect(c, x - w / 2, y + dy - 6, w, 12, tint(color))
        for (let k = 0; k < w; k += 4) rect(c, x - w / 2 + k, y + dy - 6, 2, 2 + (k % 8 ? 0 : 2), '#fff')
      }
      for (let k = -1; k <= 1; k++) {
        rect(c, x + k * 6, y - 26, 2, 6, '#9ad0ff')
        disc(c, x + k * 6, y - 28 - (Math.floor(t * 10 + k) % 2), 1.5, '#ffb030')
      }
      eyes(c, x, y - 1, 6, 2)
      if (angry) line(c, x - 9, y - 6, x - 4, y - 4, INK)
      if (angry) line(c, x + 9, y - 6, x + 4, y - 4, INK)
      rect(c, x - 4, y + 4, 8, 2, INK)
      break
    }
    case 'whiskers': {
      const awake = foe.s.awake === 1
      // The tub, the cat's head over its rim, paws on the rim.
      rect(c, x - 30, y + 6, 60, 22, tint('#fff'))
      rect(c, x - 30, y + 6, 60, 3, '#e8f0f8')
      rect(c, x - 26, y + 28, 4, 4, '#c8a020')
      rect(c, x + 22, y + 28, 4, 4, '#c8a020')
      disc(c, x, y - 6, 16, tint('#ffa850'))
      for (const side of [-1, 1]) {
        for (let k = 0; k < 8; k++) rect(c, x + side * (6 + k), y - 20 - Math.min(k, 8 - k), 1, Math.min(k, 8 - k) + 2, tint('#ffa850'))
        disc(c, x + side * 14, y + 7, 4, tint('#ffc890'))
        for (let k = 0; k < 3; k++) line(c, x + side * 8, y - 2 + k * 2, x + side * 20, y - 4 + k * 3, INK)
      }
      for (let k = -1; k <= 1; k++) rect(c, x + k * 6, y - 20, 2, 5, '#d87820')
      eyes(c, x, y - 8, 6, 2, !awake)
      rect(c, x - 1, y - 3, 3, 2, '#ff8a9a')
      for (let k = 0; k < 5; k++) ring(c, x - 24 + k * 12, y + 6 + Math.sin(t * 3 + k), 3, '#fff')
      break
    }
    case 'moon': {
      const bob = Math.round(Math.sin(t / 0.275) * 1.5)
      disc(c, x, y + bob, 22, tint('#e8e4d0'))
      disc(c, x - 8, y + 8 + bob, 4, '#c8c4b0')
      disc(c, x + 9, y - 10 + bob, 3, '#c8c4b0')
      rect(c, x - 14, y - 6 + bob, 28, 6, '#1a1a2a')
      rect(c, x - 13, y - 5 + bob, 3, 1, '#5ad0ff')
      rect(c, x + 2, y - 5 + bob, 3, 1, '#5ad0ff')
      rect(c, x - 4, y + 8 + bob, 8, 2, INK)
      // Headphones.
      for (let k = -18; k <= 18; k++) rect(c, x + k, y - 22 + bob + Math.round((k * k) / 22) - 6, 1, 2, '#ff5ad0')
      rect(c, x - 25, y - 6 + bob, 6, 12, '#ff5ad0')
      rect(c, x + 19, y - 6 + bob, 6, 12, '#ff5ad0')
      break
    }
  }
}

function hud(c: CanvasRenderingContext2D, run: Run, t: number) {
  const dark = run.stageNo === 3
  const ink = dark ? '#fff' : INK
  const shadow = dark ? '#000' : '#fff'
  write(c, `${run.score}`.padStart(7, '0'), 4, 3, ink, shadow)
  for (let k = 0; k < run.lives - 1 && k < 6; k++) {
    disc(c, 8 + k * 9, 14, 3, INK)
    disc(c, 8 + k * 9, 14, 2, '#ffb3d1')
  }
  // Sweetness: five sugar cubes.
  for (let k = 0; k < SUGAR_STEPS; k++) {
    rect(c, W - 62 + k * 8, 3, 6, 6, INK)
    rect(c, W - 61 + k * 8, 4, 4, 4, k < run.ship.sugar ? '#fff' : '#8a7a9a')
  }
  // The kettle's whistle, ready or filling.
  const ready = run.ship.bombCool <= 0
  const fill = ready ? 1 : 1 - run.ship.bombCool / 12
  rect(c, W - 62, 12, 38, 4, INK)
  rect(c, W - 61, 13, 36 * fill, 2, ready ? (Math.floor(t * 4) % 2 ? '#ff8ab8' : '#fff') : '#a0e8ff')
  if (run.bossUp) {
    const boss = run.foes.find(foe => foe.boss)
    if (boss) {
      rect(c, W / 2 - 51, H - 8, 102, 5, INK)
      rect(c, W / 2 - 50, H - 7, 100 * Math.max(0, boss.hp / boss.max), 3, '#ff5a9a')
    }
  }
}

function pickScreen(c: CanvasRenderingContext2D, run: Run, t: number) {
  rect(c, 0, 0, W, H, '#ffe6f2')
  for (let k = 0; k < 12; k++) disc(c, (k * 37 + t * 10) % (W + 20) - 10, 20 + ((k * 53) % 140), 5, '#fff')
  CRAFTS.forEach((craft, i) => {
    const x = W / 2 + (i - 1) * 90
    const chosen = craft === run.craft
    rect(c, x - 32, 52, 64, 64, chosen ? INK : '#d8c0d8')
    rect(c, x - 30, 54, 60, 60, chosen ? '#fff8fc' : '#f8e8f4')
    drawCraft(c, craft, x, 84, chosen ? t : 0, 2)
  })
}
