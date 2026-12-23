import { stamp, write } from '../retro/gfx'
import { type Foe, H, W } from '../shmup/core'
import { bits, disc, line, rect, ring, stars, walls } from '../shmup/paint'
import type { Run } from './logic'

/** Void Lance on its 320 × 180 screen. */
export const SCREEN_W = W
export const SCREEN_H = H

export type Extras = { time: number; shake: number }

const SHIP = [
  '.....kk..........',
  '....kbbk.........',
  '.ookbbbbkkkk.....',
  'oyykwwwwbbbbkk...',
  'oyykwwccwwwwwbbk.',
  'oyykwwwwbbbbkk...',
  '.ookbbbbkkkk.....',
  '....kbbk.........',
  '.....kk..........',
]
const SHIP_COLORS = { k: '#14203a', b: '#3a7bd5', w: '#cfe8ff', c: '#6ff7ff', o: '#ff8a2a', y: '#ffe03a' }

const DART = [
  '......kkk..',
  '...kkrrrk..',
  'kkkrrrwrrkk',
  '...kkrrrk..',
  '......kkk..',
]
const CRAWLER = [
  '....kkkkkkk....',
  '..kkoooooookk..',
  '.koooyoooyoook.',
  'kooooooooooooook',
  '.kkkkkkkkkkkkk.',
]

const STAGE_LOOK = [
  { sky: '#05081a', far: '#0d1838', stars: ['#334', '#668', '#ccf'], wall: '#2a3350', edge: '#8fa6d8', dark: '#1a2036' },
  { sky: '#0e0618', far: '#1e0f33', stars: ['#2a1a3a', '#53306e', '#b98cff'], wall: '#2b1640', edge: '#c27bff', dark: '#1a0c28' },
  { sky: '#160604', far: '#2e0f08', stars: ['#3a1a10', '#6e3018', '#ffb070'], wall: '#3a2018', edge: '#ff9a4a', dark: '#22100a' },
]

export function paint(c: CanvasRenderingContext2D, run: Run, extras: Extras) {
  const look = STAGE_LOOK[run.stageNo - 1]!
  const t = extras.time
  c.save()
  if (extras.shake > 0) c.translate(Math.round((Math.random() - 0.5) * extras.shake * 6), Math.round((Math.random() - 0.5) * extras.shake * 6))
  rect(c, -4, -4, W + 8, H + 8, look.sky)
  background(c, run, t, look)
  stars(c, run.scroll, t, look.stars)
  walls(c, run, look.wall, look.edge, (x, y0, y1, column, ceiling) => wallDetail(c, run.stageNo, x, y0, y1, column, ceiling, look))
  for (const p of run.pickups) pickup(c, p.kind, p.x, p.y, p.age)
  for (const foe of run.foes) drawFoe(c, run, foe, t)
  for (const shot of run.shots) drawShot(c, shot.kind, shot.x, shot.y, shot.r, shot.vx, t)
  for (const shot of run.foeShots) {
    disc(c, shot.x, shot.y, 2, Math.floor(t * 12) % 2 ? '#ff5a7a' : '#ffd0e0')
    rect(c, shot.x, shot.y, 1, 1, '#fff')
  }
  if (run.phase !== 'dying' && run.phase !== 'over') drawShip(c, run, t)
  if (run.pod) drawPod(c, run, t)
  bits(c, run)
  c.restore()
  hud(c, run, t)
  if (run.bossUp && run.phase === 'play') bossBar(c, run)
}

function background(c: CanvasRenderingContext2D, run: Run, t: number, look: (typeof STAGE_LOOK)[number]) {
  const s = run.scroll
  if (run.stageNo === 1) {
    // A pale planet, and the ring station far off, its spokes going by.
    disc(c, 250 - s * 0.02, 50, 34, '#1c2a55')
    disc(c, 244 - s * 0.02, 44, 30, '#253a70')
    for (let k = 0; k < 6; k++) {
      const x = ((k * 140 - s * 0.12) % (W + 140) + W + 140) % (W + 140) - 70
      rect(c, x, 120, 70, 6, look.far)
      rect(c, x + 30, 40, 8, 80, look.far)
      rect(c, x + 5, 118, 4, 2, '#4a6aa8')
    }
  } else if (run.stageNo === 2) {
    // Crystals far back in the cave, glinting.
    for (let k = 0; k < 14; k++) {
      const x = ((k * 53 - s * 0.25) % (W + 60) + W + 60) % (W + 60) - 30
      const h = 20 + ((k * 37) % 40)
      const up = k % 2
      for (let i = 0; i < h; i++) rect(c, x + i / 3, up ? i : H - i, Math.max(1, 6 - i / 5), 1, look.far)
      if (Math.floor(t * 2 + k) % 7 === 0) rect(c, x + 2, up ? h / 2 : H - h / 2, 1, 1, '#e8d0ff')
    }
  } else {
    // Pipes and glowing vents behind the ducts.
    for (let k = 0; k < 8; k++) {
      const x = ((k * 64 - s * 0.3) % (W + 64) + W + 64) % (W + 64) - 32
      rect(c, x, 0, 10, H, look.far)
      rect(c, x + 3, 0, 2, H, '#3a160c')
      const glow = 0.5 + 0.5 * Math.sin(t * 3 + k)
      rect(c, x - 4, 80 + (k % 3) * 10, 18, 3, glow > 0.6 ? '#ff6a2a' : '#7a2a10')
    }
  }
}

function wallDetail(c: CanvasRenderingContext2D, stage: number, x: number, y0: number, y1: number, column: number, ceiling: boolean, look: (typeof STAGE_LOOK)[number]) {
  const h = y1 - y0
  if (h < 6) return
  if (stage === 1) {
    if (column % 4 === 0) rect(c, x, y0, 1, h, look.dark)
    if (column % 4 === 2) rect(c, x + 3, ceiling ? y1 - 6 : y0 + 4, 2, 2, look.edge)
  } else if (stage === 2) {
    if ((column * 7) % 5 === 0) rect(c, x + 2, ceiling ? y1 - 5 : y0 + 2, 3, 3, '#e0a8ff')
    if (column % 3 === 0) rect(c, x, ceiling ? y0 : y0 + 6, 8, 1, look.dark)
  } else {
    if (column % 2 === 0) rect(c, x, y0, 8, h, look.dark)
    rect(c, x + 1, ceiling ? y1 - 5 : y0 + 3, 6, 2, column % 6 === 0 ? '#ffcf4a' : '#5a3020')
  }
}

function drawShip(c: CanvasRenderingContext2D, run: Run, t: number) {
  const ship = run.ship
  if (ship.invuln > 0 && Math.floor(t * 20) % 2) return
  const colors = Math.floor(t * 20) % 2 ? SHIP_COLORS : { ...SHIP_COLORS, y: '#ff8a2a', o: '#ffe03a' }
  stamp(c, SHIP, colors, ship.x - 9, ship.y - 4)
  // The lance gathering at the nose.
  if (ship.charge > 0) {
    const r = 1 + ship.charge * 4
    disc(c, ship.x + 10, ship.y, r, ship.charge >= 1 ? (Math.floor(t * 20) % 2 ? '#fff' : '#6ff7ff') : '#3ac8ff')
    for (let k = 0; k < 4; k++) {
      const a = t * 9 + (k * Math.PI) / 2
      rect(c, ship.x + 10 + Math.cos(a) * (r + 4), ship.y + Math.sin(a) * (r + 4), 1, 1, '#cff')
    }
  }
}

function drawPod(c: CanvasRenderingContext2D, run: Run, t: number) {
  const pod = run.pod!
  const color = run.weapon === 'red' ? '#ff5a3a' : run.weapon === 'blue' ? '#3ab0ff' : '#c8f'
  // A crystal hexagon, its core pulsing, and three claws turning round it.
  disc(c, pod.x, pod.y, 6, '#1a1030')
  disc(c, pod.x, pod.y, 5, color)
  disc(c, pod.x, pod.y, 2 + Math.sin(t * 8), '#fff')
  for (let k = 0; k < 3; k++) {
    const a = t * (pod.state === 'free' ? 8 : 3) + (k * Math.PI * 2) / 3
    line(c, pod.x + Math.cos(a) * 5, pod.y + Math.sin(a) * 5, pod.x + Math.cos(a) * 8, pod.y + Math.sin(a) * 8, '#e8e0ff')
  }
  if (pod.state === 'away' && Math.floor(t * 4) % 2) ring(c, pod.x, pod.y, 10, '#fff')
}

function drawShot(c: CanvasRenderingContext2D, kind: string, x: number, y: number, r: number, vx: number, t: number) {
  switch (kind) {
    case 'pellet':
      rect(c, x - 3, y - 1, 6, 2, '#fff6a0')
      rect(c, x - 1, y - 1, 3, 2, '#fff')
      break
    case 'red':
      rect(c, x - 2, y - 1, 4, 3, '#ff5a3a')
      rect(c, x - 1, y, 2, 1, '#ffd0a0')
      break
    case 'blue':
      rect(c, x - 8 * Math.sign(vx || 1), y - 1, 16, 2, '#3ab0ff')
      rect(c, x - 6 * Math.sign(vx || 1), y, 12, 1, '#e0f4ff')
      break
    case 'missile':
      rect(c, x - 2, y - 1, 5, 2, '#c8c8d8')
      rect(c, x - 4, y - 1, 2, 2, Math.floor(t * 20) % 2 ? '#ff8a2a' : '#ffe03a')
      break
    case 'lance': {
      const len = 10 + r * 3
      for (let k = 0; k < len; k += 2) {
        const wave = Math.sin(k * 0.6 - t * 30) * r * 0.4
        rect(c, x - k, y - r * 0.6 + wave, 2, r * 1.2, k < 6 ? '#fff' : k % 4 ? '#6ff7ff' : '#3a8cff')
      }
      disc(c, x, y, r * 0.7, '#fff')
      break
    }
  }
}

function pickup(c: CanvasRenderingContext2D, kind: string, x: number, y: number, age: number) {
  const color = { red: '#ff5a3a', blue: '#3ab0ff', pod: '#c8f', speed: '#5aff7a', missile: '#ffd23a', life: '#ff8ad0' }[kind] ?? '#fff'
  const pulse = Math.floor(age * 6) % 2
  // A crystal in a little cage.
  rect(c, x - 5, y - 5, 10, 10, '#101020')
  rect(c, x - 4, y - 4, 8, 8, pulse ? color : '#fff')
  rect(c, x - 2, y - 2, 4, 4, pulse ? '#fff' : color)
  const letter = { red: 'R', blue: 'B', pod: 'P', speed: 'S', missile: 'M', life: '+' }[kind] ?? '?'
  write(c, letter, x - 1, y - 9, '#fff', '#000')
}

function drawFoe(c: CanvasRenderingContext2D, run: Run, foe: Foe, t: number) {
  const white = foe.flash > 0
  const tint = (color: string) => (white ? '#fff' : color)
  const { x, y } = foe
  switch (foe.kind) {
    case 'dart':
      stamp(c, DART, white ? { k: '#fff', r: '#fff', w: '#fff' } : { k: '#3a0a10', r: '#ff4a4a', w: '#ffe0a0' }, x - 5, y - 2)
      break
    case 'weaver':
      disc(c, x, y, 5, tint('#1a3a1a'))
      ring(c, x, y, 4, tint('#5aff7a'))
      disc(c, x + Math.cos(t * 4), y, 1.5, tint('#ffe03a'))
      break
    case 'drone':
      rect(c, x - 6, y - 1, 12, 3, tint('#8a4adf'))
      disc(c, x, y - 2, 3, tint('#c89aff'))
      rect(c, x - 1, y - 3, 2, 1, '#fff')
      line(c, x - 4, y + 2, x - 6, y + 5, tint('#5a2a9f'))
      line(c, x + 4, y + 2, x + 6, y + 5, tint('#5a2a9f'))
      break
    case 'turret': {
      const side = foe.move.kind === 'mount' ? foe.move.side : 1
      const a = Math.atan2(run.ship.y - y, run.ship.x - x)
      disc(c, x, y + side * 2, 6, tint('#4a5a6a'))
      rect(c, x - 7, side > 0 ? y + 4 : y - 6, 14, 3, tint('#2a3440'))
      line(c, x, y, x + Math.cos(a) * 8, y + Math.sin(a) * 8, tint('#c8d4e0'))
      rect(c, x - 1, y - 1, 2, 2, tint('#ff4a4a'))
      break
    }
    case 'crawler': {
      stamp(c, CRAWLER, white ? { k: '#fff', o: '#fff', y: '#fff' } : { k: '#3a1a0a', o: '#e07a2a', y: '#ffe03a' }, x - 7, y - 4)
      const step = Math.floor(t * 8) % 2
      for (let k = 0; k < 4; k++) line(c, x - 6 + k * 4, y + 1, x - 7 + k * 4 + (step ^ k % 2) * 2, y + 6, tint('#7a3a10'))
      break
    }
    case 'carrier':
      rect(c, x - 9, y - 6, 18, 12, tint('#5a6070'))
      rect(c, x - 8, y - 5, 16, 3, tint('#8a92a8'))
      rect(c, x - 11, y - 3, 3, 6, tint('#3a3f4a'))
      rect(c, x - 2, y - 2, 4, 4, Math.floor(t * 4) % 2 ? '#ffe03a' : '#ff8a2a')
      break
    case 'mine': {
      const blink = Math.floor(t * 6 + foe.id) % 2
      for (let k = 0; k < 6; k++) {
        const a = t * 2 + (k * Math.PI) / 3
        line(c, x, y, x + Math.cos(a) * 6, y + Math.sin(a) * 6, tint('#8a2a2a'))
      }
      disc(c, x, y, 4, tint(blink ? '#ff3a3a' : '#a01a1a'))
      rect(c, x - 1, y - 1, 2, 2, '#fff')
      break
    }
    case 'rock': {
      disc(c, x, y, foe.r, '#4a4450')
      disc(c, x - 1, y - 1, foe.r - 2, '#6a6270')
      const spin = (foe.s.spin ?? 0) + t
      for (let k = 0; k < 3; k++) disc(c, x + Math.cos(spin + k * 2) * foe.r * 0.5, y + Math.sin(spin + k * 2) * foe.r * 0.5, 1.5, '#3a343e')
      break
    }
    case 'hulk': {
      rect(c, x - 16, y - 10, 32, 20, tint('#3a4260'))
      rect(c, x - 18, y - 4, 4, 8, tint('#2a3048'))
      rect(c, x - 12, y - 12, 20, 4, tint('#5a6a90'))
      rect(c, x - 12, y + 8, 20, 4, tint('#5a6a90'))
      disc(c, x - 4, y, 5, tint('#141828'))
      disc(c, x - 4, y, 3, Math.floor(t * 5) % 2 ? '#ff5a3a' : '#ffd23a')
      rect(c, x + 14, y - 6, 4, 12, Math.floor(t * 20) % 2 ? '#ff8a2a' : '#ffe03a')
      break
    }
    case 'warden': {
      const open = foe.s.open === 1
      disc(c, x, y, 24, tint('#2a3248'))
      disc(c, x, y, 20, tint('#4a5878'))
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + t * 0.3
        rect(c, x + Math.cos(a) * 21 - 1, y + Math.sin(a) * 21 - 1, 3, 3, tint('#8fa6d8'))
      }
      if (open) {
        disc(c, x, y, 13, '#fff')
        disc(c, x - 2, y, 8, white ? '#fff' : '#ff3a5a')
        disc(c, x - 4, y, 3, '#200')
      } else {
        rect(c, x - 14, y - 2, 28, 4, '#1a2030')
        rect(c, x - 14, y - 1, 28, 1, '#8fa6d8')
      }
      break
    }
    case 'arm':
      disc(c, x, y, 8, tint('#3a4460'))
      rect(c, x - 12, y - 2, 8, 4, tint('#8fa6d8'))
      disc(c, x, y, 3, Math.floor(t * 3) % 2 ? '#ffe03a' : '#ff8a2a')
      line(c, x + 8, y, x + 16, y + (foe.s.side ?? 1) * -10, '#2a3248')
      break
    case 'serpent':
      disc(c, x, y, 11, tint('#3a1a5a'))
      disc(c, x, y, 9, tint('#b06aff'))
      rect(c, x - 9, y - 4, 4, 3, '#fff')
      rect(c, x - 9, y + 2, 4, 3, '#fff')
      rect(c, x - 8, y - 3, 2, 2, '#f03')
      rect(c, x - 8, y + 3, 2, 2, '#f03')
      line(c, x - 10, y - 8, x - 4, y - 14, '#e0c0ff')
      line(c, x - 10, y + 8, x - 4, y + 14, '#e0c0ff')
      break
    case 'segment':
      disc(c, x, y, 7, '#2a1440')
      disc(c, x, y, 5, (foe.s.k ?? 0) % 2 ? '#8a5ad0' : '#a87aff')
      rect(c, x - 1, y - 6, 2, 3, '#e0c0ff')
      break
    case 'heart': {
      const beat = 1 + Math.max(0, Math.sin(t * (foe.hp < foe.max / 2 ? 9 : 5))) * 2
      disc(c, x, y, 16, tint('#3a1008'))
      disc(c, x, y, 11 + beat, tint('#c02a10'))
      disc(c, x - 2, y - 2, 6 + beat / 2, tint('#ff7a3a'))
      disc(c, x - 3, y - 3, 2, '#ffe0a0')
      break
    }
    case 'plate': {
      rect(c, x - 5, y - 5, 10, 10, '#2a1a14')
      rect(c, x - 4, y - 4, 8, 8, '#7a5a4a')
      rect(c, x - 2, y - 2, 4, 4, '#c8a080')
      break
    }
  }
}

function hud(c: CanvasRenderingContext2D, run: Run, t: number) {
  write(c, `${run.score}`.padStart(7, '0'), 4, 3, '#fff', '#000')
  for (let k = 0; k < run.lives - 1 && k < 8; k++) stamp(c, SHIP, SHIP_COLORS, 4 + k * 12, 10)
  write(c, `STAGE ${run.stageNo}`, W - 34, 3, '#cfe8ff', '#000')
  // The lance's charge, bottom middle.
  const charge = run.ship.charge
  rect(c, W / 2 - 31, H - 7, 62, 5, '#000')
  rect(c, W / 2 - 30, H - 6, 60, 3, '#14203a')
  rect(c, W / 2 - 30, H - 6, 60 * charge, 3, charge >= 1 ? (Math.floor(t * 12) % 2 ? '#fff' : '#6ff7ff') : '#3a8cff')
}

function bossBar(c: CanvasRenderingContext2D, run: Run) {
  const boss = run.foes.find(foe => foe.boss)
  if (!boss) return
  rect(c, W / 2 - 51, 12, 102, 5, '#000')
  rect(c, W / 2 - 50, 13, 100 * Math.max(0, boss.hp / boss.max), 3, '#ff3a5a')
}
