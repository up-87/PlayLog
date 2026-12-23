import type { Level } from '../registry'
import { addFoe, burst, type Core, type Cue, DT, fire, type Foe, H, hitsWall, hurt, makeWalls, newCore, openWave, type Stage, stepCore, W, wallsAt } from '../shmup/core'

/**
 * Teacup Squadron: a silly side-scrolling shooter. Pick a flying teapot, a toaster or a rubber
 * duck, and fly through a sky of cakes, a bathroom and a disco on the moon, against socks, soap and
 * dancing dentures, to a birthday cake, a cat in a bathtub and a moon with headphones. Sugar cubes
 * sweeten the ship a step at a time (speed, a second shot, biscuit buddies, a shield); fortune
 * cookies open into something random, mostly good, sometimes daft.
 */

export const STAGES = 3
export const SHIP_R = 4

export type Craft = 'teapot' | 'toaster' | 'duck'
export const CRAFTS: readonly Craft[] = ['teapot', 'toaster', 'duck']

/** What a fortune cookie can hold; the last three are the daft ones, not on the easy level. */
export const FORTUNES = ['bomb', 'big', 'tiny', 'life', 'sugar', 'slow', 'flip', 'hiccup'] as const
export type Fortune = (typeof FORTUNES)[number]

export type Buddy = { x: number; y: number }
export type Ship = { x: number; y: number; invuln: number; cool: number; sugar: number; shield: boolean; effect?: Fortune; effectLeft: number; bombCool: number }

export type Run = Core & {
  craft: Craft
  phase: 'pick' | 'play' | 'dying' | 'clear' | 'over' | 'won'
  stageNo: number
  ship: Ship
  buddies: Buddy[]
  /** Where the ship has been, for the buddies to follow. */
  trail: number[]
  lives: number
  timer: number
  bossUp: boolean
  seed: string
  kills: number
  /** A line the boss says now: its key and until when. */
  quip?: { key: string; until: number }
}

export type Input = { x: number; y: number; fire: boolean; bomb: boolean; left?: boolean; right?: boolean }

export const RULES: Record<Level, { lives: number; daft: boolean }> = {
  easy: { lives: 5, daft: false },
  medium: { lives: 4, daft: true },
  hard: { lives: 3, daft: true },
}

/** Sweetness: 1 faster, 2 a second shot, 3 a biscuit buddy, 4 another, 5 a shield. */
export const SUGAR_STEPS = 5

export function makeStage(n: number, seed: string): Stage {
  const rng = newCore(seed, `teacup-stage-${n}`, 'medium', { length: 0, speed: 0, cues: [] }).rng
  const length = 3400
  const cues: Cue[] = []
  const at = (x: number, wave: string, y?: number, extra: Partial<Cue> = {}) => cues.push({ at: x, wave, y, ...extra })
  const kinds = n === 1 ? ['socks', 'planes', 'jellies', 'umbrellas'] : n === 2 ? ['soaps', 'brushes', 'showers', 'bubbles'] : ['balls', 'teeth', 'sushi', 'notes']
  for (let x = 100, k = 0; x < length - 150; x += 120 + rng.int(60), k++) {
    const wave = kinds[k % kinds.length]!
    at(x, wave, undefined, { prize: k % 3 === 1 ? 'sugar' : undefined })
    if (k % 5 === 4) at(x + 60, 'cookie')
    if (k % 7 === 6) at(x + 40, 'sponge')
  }
  at(length * 0.55, 'big')
  at(length, 'boss')
  // The bathroom has a tiled floor and a shelf now and then.
  const walls = n === 2 ? makeWalls(length, wx => [Math.floor(wx / 300) % 3 === 1 ? 26 : 0, 18 + (Math.floor(wx / 200) % 2) * 8]) : undefined
  return { length, speed: 46, cues: cues.sort((a, b) => a.at - b.at), walls }
}

export function newRun(seed: string, level: Level, craft?: Craft): Run {
  const core = newCore(seed, `teacup-${level}`, level, makeStage(1, seed))
  return {
    ...core,
    craft: craft ?? 'teapot',
    phase: craft ? 'play' : 'pick',
    stageNo: 1,
    ship: { x: 50, y: H / 2, invuln: 2, cool: 0, sugar: 0, shield: false, effectLeft: 0, bombCool: 0 },
    buddies: [],
    trail: [],
    lives: RULES[level].lives,
    timer: 0,
    bossUp: false,
    seed,
    kills: 0,
  }
}

// ── Waves ────────────────────────────────────────────────────────────────────

function spawn(run: Run, cue: Cue) {
  const r = run.rng
  const [top0, bottom0] = wallsAt(run, run.scroll + W)
  const top = top0 + 14
  const bottom = bottom0 - 14
  const y = cue.y ?? top + r.next() * (bottom - top)
  const wave = cue.prize ? openWave(run, cue.prize) : undefined
  const add = (kind: string, foe: Partial<Foe> & { x: number; y: number }) =>
    addFoe(run, { kind, vx: -80, vy: 0, hp: 1, r: 6, score: 100, move: { kind: 'line' }, wave, ...foe })
  switch (cue.wave) {
    case 'socks':
      for (let k = 0; k < 5; k++) add('sock', { x: W + 10 + k * 18, y, move: { kind: 'sine', base: Math.max(top + 24, Math.min(bottom - 24, y)), amp: 24, freq: 3.2, phase: -k * 0.7 }, vx: -75 })
      break
    case 'planes':
      for (let k = 0; k < 4; k++) add('plane', { x: W + 10 + k * 24, y: k % 2 ? top : bottom, move: { kind: 'swoop', turnX: 110 + k * 25, toY: y }, vx: -100, gun: k === 1 ? { every: 9, pattern: 'aimed', speed: 75, wait: 0.8 } : undefined })
      break
    case 'jellies':
      for (let k = 0; k < 3; k++) add('jelly', { x: W + 10 + k * 34, y: top + ((k + 0.5) / 3) * (bottom - top), hp: 2, r: 7, score: 150, move: { kind: 'hover', x: 200 + k * 30, y: top + ((k + 0.5) / 3) * (bottom - top), stay: 3 }, gun: { every: 2, pattern: 'spread', count: 3, spread: 0.5, speed: 65, wait: 1.2 + k * 0.4 } })
      break
    case 'umbrellas':
      for (let k = 0; k < 4; k++) add('umbrella', { x: W + 10 + k * 30, y: top + r.next() * 20, vx: -55, vy: 22, r: 7, score: 120, hp: 2 })
      break
    case 'soaps':
      for (let k = 0; k < 3; k++) add('soap', { x: W + 10 + k * 40, y: bottom, vx: -30, hp: 3, r: 7, score: 200, move: { kind: 'walk', speed: 30 }, gun: { every: 2.6, pattern: 'aimed', speed: 60, wait: 1 + k * 0.5, kind: 'bubble' } })
      break
    case 'brushes':
      for (let k = 0; k < 4; k++) add('brush', { x: W + 10 + k * 16, y: y + (k % 2) * 12 - 6, vx: -130, r: 5 })
      break
    case 'showers':
      for (let k = 0; k < 2; k++) {
        const ceiling = wallsAt(run, run.scroll + W + 10 + k * 60)[0] > 0
        add('shower', { x: W + 10 + k * 60, y: 0, hp: 3, r: 7, score: 250, move: { kind: 'mount', side: ceiling ? -1 : 1 }, gun: { every: 1.4, pattern: 'burst', count: 3, spread: 0.6, speed: 70, wait: 0.6 + k, kind: 'drop' } })
      }
      break
    case 'bubbles':
      for (let k = 0; k < 6; k++) add('bubble', { x: W + 10 + k * 22, y: top + r.next() * (bottom - top), vx: -40, vy: -10 - r.next() * 15, r: 5, score: 80 })
      break
    case 'balls':
      for (let k = 0; k < 3; k++) add('ball', { x: W + 10 + k * 36, y: top + ((k + 0.5) / 3) * (bottom - top), hp: 3, r: 7, score: 200, move: { kind: 'hover', x: 180 + k * 40, y: top + ((k + 0.5) / 3) * (bottom - top), stay: 2.5 }, gun: { every: 2.2, pattern: 'ring', count: 8, speed: 55, wait: 1.4 } })
      break
    case 'teeth':
      for (let k = 0; k < 4; k++) add('teeth', { x: W + 10 + k * 26, y: top + r.next() * (bottom - top), vx: -60, hp: 2, r: 6, score: 150, move: { kind: 'chase', speed: 60, turn: 1.4 } })
      break
    case 'sushi':
      for (let k = 0; k < 5; k++) add('sushi', { x: W + 10 + k * 20, y, move: { kind: 'sine', base: Math.max(top + 20, Math.min(bottom - 20, y)), amp: 18, freq: 4, phase: k * 0.9 }, vx: -90 })
      break
    case 'notes':
      for (let k = 0; k < 6; k++) add('note', { x: W + 10 + k * 14, y: y + Math.sin(k) * 20, vx: -110, r: 5, score: 80 })
      break
    case 'cookie':
      addFoe(run, { kind: 'cookieJar', x: W + 12, y, vx: -45, vy: 0, hp: 4, r: 8, score: 300, drop: 'cookie', move: { kind: 'line' } })
      break
    case 'sponge':
      addFoe(run, { kind: 'sponge', x: W + 12, y, vx: -50, vy: 0, hp: 99, r: 9, score: 0, armored: true, move: { kind: 'line' } })
      break
    case 'big': {
      const kind = ['bigPudding', 'bigDuckie', 'bigSpeaker'][run.stageNo - 1]!
      addFoe(run, { kind, x: W + 30, y: H / 2, vx: -30, vy: 0, hp: 28, r: 14, score: 2000, drop: 'sugar', move: { kind: 'hover', x: W - 70, y: H / 2, stay: 8 }, gun: { every: 1.5, pattern: 'spread', count: 5, spread: 1, speed: 60, wait: 1.5 } })
      break
    }
    case 'boss':
      spawnBoss(run)
      break
  }
}

// ── Bosses ───────────────────────────────────────────────────────────────────

/** 1 the Grand Gateau, a birthday cake; 2 Sir Whiskers, a cat in a bathtub; 3 DJ Moon. */
function spawnBoss(run: Run) {
  run.bossUp = true
  run.events.push({ kind: 'boss' })
  const hp = { easy: 0.7, medium: 1, hard: 1.3 }[run.level]
  const kind = ['gateau', 'whiskers', 'moon'][run.stageNo - 1]!
  addFoe(run, { kind, x: W + 60, y: H / 2, vx: 0, vy: 0, hp: Math.round(120 * hp), r: 22, score: 10000 * run.stageNo, boss: true, move: { kind: 'script' } })
  say(run, `${kind}.hello`)
}

function say(run: Run, key: string, seconds = 2.6) {
  run.quip = { key, until: run.time + seconds }
  run.events.push({ kind: 'quip', text: key })
}

function stepBoss(run: Run, foe: Foe) {
  const t = foe.age
  const angry = foe.hp < foe.max / 2
  if (angry && !foe.s.angry) {
    foe.s.angry = 1
    say(run, `${foe.kind}.angry`)
  }
  const every = (seconds: number) => Math.floor((t - DT) / seconds) !== Math.floor(t / seconds)
  switch (foe.kind) {
    case 'gateau': {
      foe.x += (W - 64 - foe.x) * Math.min(1, DT * 1.2)
      foe.y = H / 2 + Math.sin(t * 0.8) * 26
      // Candle flames up and over; slices flung at the ship.
      if (every(angry ? 0.9 : 1.4)) for (let k = 0; k < (angry ? 5 : 3); k++) run.foeShots.push({ x: foe.x - 10 + k * 6, y: foe.y - 24, vx: -40 - k * 15, vy: -80 + k * 10, r: 3, kind: 'flame', life: 5 })
      if (every(2.2)) fire(run, foe, { every: 0, pattern: 'spread', count: 3, spread: 0.4, speed: 80, wait: 0, kind: 'slice' })
      if (every(9)) say(run, 'gateau.taunt')
      break
    }
    case 'whiskers': {
      foe.x += (W - 70 - foe.x) * Math.min(1, DT)
      // Asleep at first, snoring bubbles; once woken it swipes and coughs hairballs.
      const awake = t > 6 || foe.hp < foe.max * 0.9
      foe.s.awake = awake ? 1 : 0
      foe.y = H / 2 + (awake ? Math.sin(t * 1.3) * 34 : 0)
      if (!awake) {
        if (every(0.8)) run.foeShots.push({ x: foe.x - 14, y: foe.y - 10, vx: -50, vy: -10 + run.rng.next() * 20, r: 4, kind: 'zzz', life: 6 })
      } else {
        if (every(angry ? 1.1 : 1.7)) fire(run, foe, { every: 0, pattern: 'aimed', speed: 95, wait: 0, kind: 'hairball' })
        if (every(angry ? 2 : 3)) fire(run, foe, { every: 0, pattern: 'ring', count: angry ? 14 : 10, speed: 55, wait: 0, kind: 'bubble' })
        if (every(10)) say(run, 'whiskers.taunt')
      }
      if (awake && !foe.s.said) {
        foe.s.said = 1
        say(run, 'whiskers.wake')
      }
      break
    }
    case 'moon': {
      foe.x += (W - 66 - foe.x) * Math.min(1, DT)
      foe.y = H / 2 + Math.sin(t * 0.6) * 30
      // Notes on the beat: a ring on every fourth, a spiral between.
      const beat = angry ? 0.42 : 0.55
      if (every(beat)) {
        foe.s.beat = (foe.s.beat ?? 0) + 1
        if (foe.s.beat % 4 === 0) fire(run, foe, { every: 0, pattern: 'ring', count: angry ? 16 : 12, speed: 50, wait: 0, kind: 'note' })
        else {
          const a = foe.s.beat * 0.7
          for (const k of [0, Math.PI]) run.foeShots.push({ x: foe.x, y: foe.y, vx: Math.cos(a + k) * 60 - 20, vy: Math.sin(a + k) * 60, r: 3, kind: 'note', life: 6 })
        }
      }
      if (every(8)) say(run, 'moon.taunt')
      break
    }
  }
}

// ── The ship ─────────────────────────────────────────────────────────────────

function speedOf(ship: Ship) {
  let speed = ship.sugar >= 1 ? 115 : 88
  if (ship.effect === 'slow') speed *= 0.55
  return speed
}
export function radiusOf(ship: Ship) {
  return ship.effect === 'big' ? SHIP_R * 2.2 : ship.effect === 'tiny' ? 2 : SHIP_R
}

function shoot(run: Run) {
  const ship = run.ship
  const big = ship.effect === 'big' ? 2 : 1
  const two = ship.sugar >= 2
  const from = (x: number, y: number) => {
    switch (run.craft) {
      case 'teapot': {
        // Steam: a fan once sweet enough.
        const angles = two ? [-0.18, 0, 0.18] : [0]
        for (const a of angles) run.shots.push({ x: x + 8, y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, r: 3 * big, dmg: 1, kind: 'steam', pierce: false, life: 1.4 })
        break
      }
      case 'toaster':
        run.shots.push({ x: x + 8, y, vx: 300, vy: 0, r: 2 * big, dmg: 1.2, kind: 'crumb', pierce: false, life: 1.5 })
        if (two) run.shots.push({ x: x + 8, y: y + 4, vx: 300, vy: 0, r: 2 * big, dmg: 1.2, kind: 'crumb', pierce: false, life: 1.5 })
        break
      case 'duck':
        run.shots.push({ x: x + 8, y, vx: 220, vy: 0, r: 3 * big, dmg: 1, kind: 'bubbleShot', pierce: false, life: 2, homing: two ? 4 : 1.5 })
        break
    }
  }
  from(ship.x, ship.y)
  for (const buddy of run.buddies) run.shots.push({ x: buddy.x + 4, y: buddy.y, vx: 280, vy: 0, r: 2, dmg: 0.8, kind: 'biscuit', pierce: false, life: 1.5 })
  // The toaster pops toast that falls in an arc.
  if (run.craft === 'toaster' && Math.floor(run.time * 60) % 24 < 6) run.shots.push({ x: ship.x, y: ship.y + 4, vx: 120, vy: 40, r: 3 * big, dmg: 2, kind: 'toast', pierce: false, life: 2 })
}

function bomb(run: Run) {
  run.events.push({ kind: 'bomb' })
  for (const foe of run.foes) if (!foe.dead && !foe.armored && hurt(run, foe, foe.boss ? 12 : 99)) kill(run, foe)
  run.foeShots = []
  burst(run, run.ship.x, run.ship.y, ['#fff', '#ffd6f0', '#a0e8ff'], 40, 200)
}

function open(run: Run): Fortune {
  const daft = RULES[run.level].daft
  const pool = FORTUNES.filter(f => daft || !['slow', 'flip', 'hiccup'].includes(f))
  return pool[run.rng.int(pool.length)]!
}

function pick(run: Run, kind: string) {
  const ship = run.ship
  run.score += 100
  if (kind === 'sugar') {
    ship.sugar = Math.min(SUGAR_STEPS, ship.sugar + 1)
    if (ship.sugar >= 3 && run.buddies.length < ship.sugar - 2 && run.buddies.length < 2) run.buddies.push({ x: ship.x - 10, y: ship.y })
    if (ship.sugar >= 5) ship.shield = true
    run.events.push({ kind: 'sugar', text: `${ship.sugar}` })
    return
  }
  // A fortune cookie.
  const fortune = open(run)
  run.events.push({ kind: 'fortune', text: fortune })
  if (fortune === 'bomb') bomb(run)
  else if (fortune === 'life') run.lives++
  else if (fortune === 'sugar') pick(run, 'sugar')
  else {
    ship.effect = fortune
    ship.effectLeft = fortune === 'big' || fortune === 'tiny' ? 10 : 6
  }
}

function kill(run: Run, foe: Foe) {
  run.kills++
  const big = foe.boss || foe.kind.startsWith('big')
  burst(run, foe.x, foe.y, ['#fff', '#ffd6f0', '#ffe066', '#9ef'], big ? 50 : 10, big ? 140 : 70)
  run.events.push({ kind: big ? 'bigPop' : 'pop', x: foe.x, y: foe.y })
  if (foe.boss) {
    run.foeShots = []
    run.phase = 'clear'
    run.timer = 0
    say(run, `${foe.kind}.bye`, 3.5)
    run.events.push({ kind: 'clear' })
  }
}

function loseShip(run: Run) {
  const ship = run.ship
  if (ship.invuln > 0 || run.phase !== 'play') return
  if (ship.shield) {
    ship.shield = false
    ship.sugar = Math.min(ship.sugar, 4)
    ship.invuln = 1.2
    run.events.push({ kind: 'shield' })
    return
  }
  run.phase = 'dying'
  run.timer = 0
  burst(run, ship.x, ship.y, ['#fff', '#ffd6f0', '#ffe066'], 30, 100)
  run.events.push({ kind: 'lost' })
}

function respawn(run: Run) {
  run.lives--
  if (run.lives <= 0) {
    run.phase = 'over'
    run.events.push({ kind: 'over' })
    return
  }
  const ship = run.ship
  // Some sweetness is kept: it would be too sad otherwise.
  ship.sugar = Math.max(0, ship.sugar - 2)
  ship.shield = false
  ship.effect = undefined
  run.buddies = run.buddies.slice(0, Math.max(0, ship.sugar - 2))
  ship.x = 50
  const [top, bottom] = wallsAt(run, run.scroll + 50)
  ship.y = (top + bottom) / 2
  ship.invuln = 2.5
  run.foeShots = []
  run.phase = 'play'
}

function nextStage(run: Run) {
  if (run.stageNo >= STAGES) {
    run.phase = 'won'
    run.events.push({ kind: 'won' })
    return
  }
  run.stageNo++
  run.stage = makeStage(run.stageNo, run.seed)
  run.scroll = 0
  run.cue = 0
  run.foes = []
  run.foeShots = []
  run.pickups = []
  run.waves = {}
  run.bossUp = false
  run.ship.x = 50
  run.ship.y = H / 2
  run.ship.invuln = 2
  run.phase = 'play'
}

function stepShip(run: Run, input: Input) {
  const ship = run.ship
  let { x, y } = input
  if (ship.effect === 'flip') [x, y] = [-x, -y]
  const len = Math.hypot(x, y)
  const k = len > 1 ? 1 / len : 1
  const speed = speedOf(ship)
  ship.x = Math.max(10, Math.min(W - 14, ship.x + x * k * speed * DT))
  ship.y = Math.max(8, Math.min(H - 8, ship.y + y * k * speed * DT))
  // Hiccups: a little hop now and then.
  if (ship.effect === 'hiccup' && Math.floor(run.time * 60) % 50 === 0) ship.y = Math.max(8, ship.y - 14)
  ship.invuln = Math.max(0, ship.invuln - DT)
  if (ship.effect) {
    ship.effectLeft -= DT
    if (ship.effectLeft <= 0) ship.effect = undefined
  }
  ship.cool -= DT
  if (input.fire && ship.cool <= 0) {
    shoot(run)
    ship.cool = run.craft === 'duck' ? 0.16 : 0.12
  }
  ship.bombCool -= DT
  // The kettle whistle, every twelve seconds: it blows away the bullets and scalds what is just ahead.
  if (input.bomb && ship.bombCool <= 0) {
    ship.bombCool = 12
    run.foeShots = []
    run.events.push({ kind: 'whistle' })
    for (const foe of run.foes) if (!foe.dead && !foe.armored && Math.abs(foe.y - ship.y) < 30 && foe.x > ship.x && hurt(run, foe, 6)) kill(run, foe)
  }
  // Buddies follow the trail.
  run.trail.unshift(ship.x, ship.y)
  if (run.trail.length > 80) run.trail.length = 80
  run.buddies.forEach((buddy, i) => {
    const at = Math.min(run.trail.length - 2, (i + 1) * 24)
    buddy.x = run.trail[at] ?? ship.x
    buddy.y = run.trail[at + 1] ?? ship.y
  })
}

export function step(run: Run, input: Input) {
  run.events.length = 0
  if (run.phase === 'over' || run.phase === 'won') return
  if (run.quip && run.time > run.quip.until) run.quip = undefined
  if (run.phase === 'pick') {
    const i = CRAFTS.indexOf(run.craft)
    if (input.left) run.craft = CRAFTS[(i + CRAFTS.length - 1) % CRAFTS.length]!
    if (input.right) run.craft = CRAFTS[(i + 1) % CRAFTS.length]!
    if (input.left || input.right) run.events.push({ kind: 'choose' })
    if (input.fire) {
      run.phase = 'play'
      run.events.push({ kind: 'start' })
    }
    run.time += DT
    return
  }
  run.timer += DT
  if (run.phase === 'dying') {
    stepCore(run, () => {}, () => {}, true)
    if (run.timer > 1.8) respawn(run)
    return
  }
  if (run.phase === 'clear') {
    stepCore(run, () => {}, () => {}, true)
    stepShip(run, { ...input, fire: false, bomb: false })
    if (run.timer > 4) nextStage(run)
    return
  }
  stepShip(run, input)
  stepCore(run, cue => spawn(run, cue), foe => kill(run, foe), run.bossUp)
  for (const foe of run.foes) if (foe.move.kind === 'script' && !foe.dead) stepBoss(run, foe)
  for (const foe of run.foes) if (foe.kind === 'umbrella' && foe.y > H - 30) foe.vy = -Math.abs(foe.vy)
  const ship = run.ship
  const r = radiusOf(ship)
  // Walls only push: it is a tea party, not a war.
  if (hitsWall(run, ship.x, ship.y, r)) {
    const [top, bottom] = wallsAt(run, run.scroll + ship.x)
    ship.y = Math.max(top + r + 1, Math.min(bottom - r - 1, ship.y))
  }
  // A big ship rams what it touches.
  if (ship.effect === 'big') for (const foe of run.foes) if (!foe.dead && !foe.boss && Math.hypot(foe.x - ship.x, foe.y - ship.y) < foe.r + r && hurt(run, foe, 99)) kill(run, foe)
  if (ship.invuln <= 0) {
    for (const shot of run.foeShots) if (Math.hypot(shot.x - ship.x, shot.y - ship.y) < shot.r + r) loseShip(run)
    for (const foe of run.foes) if (!foe.dead && Math.hypot(foe.x - ship.x, foe.y - ship.y) < foe.r + r - 1) loseShip(run)
  }
  run.pickups = run.pickups.filter(p => {
    if (Math.hypot(p.x - ship.x, p.y - ship.y) > 10 + r) return true
    pick(run, p.kind)
    return false
  })
}
