import type { Level } from '../registry'
import { addFoe, burst, type Core, type Cue, DT, fire, type Foe, H, hitsWall, hurt, makeWalls, newCore, openWave, type Stage, stepCore, W, wallsAt } from '../shmup/core'

/**
 * Void Lance: a side-scrolling shooter through three stages of a drifting ring station. The ship
 * fires pellets, or holds fire to charge a lance that goes through everything in its way. A pod,
 * once picked up, clamps to the ship's nose or tail (whichever side touches it), soaks up bullets,
 * grinds what it touches and fires with the ship; launched, it flies ahead and fights on its own
 * until called back. Crystals give the pod a weapon: red a fan of shots, blue long rays.
 * One hit and the ship is lost; it comes back at the last checkpoint. Each stage ends in a boss.
 */

export const STAGES = 3
export const SHIP_R = 3
export const POD_R = 7

export type Weapon = 'none' | 'red' | 'blue'
export type Pod = { x: number; y: number; state: 'front' | 'back' | 'free' | 'away'; vx: number; vy: number; recall: boolean }
export type Ship = { x: number; y: number; speed: number; invuln: number; cool: number; charge: number; holding: boolean; held: number; missiles: boolean; missileCool: number }

export type Run = Core & {
  stageNo: number
  ship: Ship
  pod?: Pod
  weapon: Weapon
  power: number
  lives: number
  phase: 'play' | 'dying' | 'clear' | 'over' | 'won'
  timer: number
  checkpoint: number
  bossUp: boolean
  /** Seed and salt for the stages after the first. */
  seed: string
  kills: number
}

export type Input = { x: number; y: number; fire: boolean; pod: boolean }

export const RULES: Record<Level, { lives: number; wallsKill: boolean; keepOnDeath: boolean }> = {
  easy: { lives: 5, wallsKill: false, keepOnDeath: true },
  medium: { lives: 3, wallsKill: true, keepOnDeath: false },
  hard: { lives: 2, wallsKill: true, keepOnDeath: false },
}

const SPEEDS = [78, 98, 118, 138]
export const CHARGE_TIME = 1.1

// ── The stages ───────────────────────────────────────────────────────────────

/** A stage's walls and script. Stage 1 opens in empty space; 2 is a crystal cave; 3 the reactor's ducts. */
export function makeStage(n: number, seed: string): Stage {
  const run = newCore(seed, `lance-stage-${n}`, 'medium', { length: 0, speed: 0, cues: [] })
  const rng = run.rng
  const length = [3600, 3800, 4000][n - 1]!
  const speed = 42
  const cues: Cue[] = []
  const at = (x: number, wave: string, y?: number, extra: Partial<Cue> = {}) => cues.push({ at: x, wave, y, ...extra })
  let walls
  if (n === 1) {
    // Open space, then the station's hull closes in from below, then a duct with a lid.
    walls = makeWalls(length, wx => {
      if (wx < 1500) return [0, 0]
      const t = Math.min(1, (wx - 1500) / 200)
      const floor = (26 + Math.round(Math.sin(wx / 90) * 2) * 6 + (Math.floor(wx / 160) % 3 === 0 ? 14 : 0)) * t
      const lid = wx > 2600 ? Math.min(1, (wx - 2600) / 200) * (18 + (Math.floor(wx / 120) % 2) * 10) : 0
      return [lid, floor]
    })
    at(120, 'darts', 50); at(300, 'weavers', 120); at(480, 'darts', 130); at(620, 'carrier', 70, { prize: 'pod' })
    at(800, 'weavers', 60); at(950, 'drones'); at(1100, 'darts', 90); at(1250, 'rocks'); at(1420, 'carrier', 110, { prize: 'red' })
    at(1650, 'turrets'); at(1800, 'weavers', 70); at(1950, 'crawlers'); at(2100, 'drones'); at(2250, 'carrier', 80, { prize: 'speed' })
    at(2400, 'darts', 60); at(2550, 'turrets'); at(2700, 'mines'); at(2850, 'weavers', 90); at(3000, 'hulk')
    at(3250, 'drones'); at(3400, 'carrier', 90, { prize: 'blue' })
  } else if (n === 2) {
    // A cave whose walls wander, crystals hanging and growing.
    let top = 20
    let bottom = 20
    const shape: [number, number][] = []
    for (let k = 0; k * 40 <= length + W * 2; k++) {
      top = Math.max(8, Math.min(58, top + (rng.next() - 0.5) * 22))
      bottom = Math.max(8, Math.min(58, bottom + (rng.next() - 0.5) * 22))
      // Never closer than 70 pixels.
      if (H - top - bottom < 78) bottom = H - top - 78
      shape.push([top, bottom])
    }
    walls = makeWalls(length, wx => {
      const k = Math.floor(wx / 40)
      const t = (wx % 40) / 40
      const a = shape[k] ?? [20, 20]
      const b = shape[k + 1] ?? a
      const spike = (Math.floor(wx / COLUMN_SPIKE) * 7919) % 11 === 0 ? 10 : 0
      return [a[0] + (b[0] - a[0]) * t + spike, a[1] + (b[1] - a[1]) * t + ((Math.floor(wx / COLUMN_SPIKE) * 104729) % 13 === 0 ? 10 : 0)]
    })
    at(100, 'weavers'); at(260, 'turrets'); at(420, 'carrier', undefined, { prize: 'pod' }); at(560, 'crawlers'); at(700, 'darts')
    at(860, 'mines'); at(1000, 'turrets'); at(1150, 'weavers'); at(1300, 'carrier', undefined, { prize: 'blue' }); at(1450, 'crawlers')
    at(1600, 'drones'); at(1750, 'turrets'); at(1900, 'darts'); at(2050, 'hulk'); at(2300, 'mines'); at(2450, 'carrier', undefined, { prize: 'missile' })
    at(2600, 'crawlers'); at(2750, 'weavers'); at(2900, 'turrets'); at(3050, 'drones'); at(3200, 'carrier', undefined, { prize: 'red' }); at(3350, 'darts'); at(3500, 'mines')
  } else {
    // The reactor's ducts: square steps, a shaft every so often.
    walls = makeWalls(length, wx => {
      const block = Math.floor(wx / 96)
      const r = (block * 2654435761) >>> 0
      const top = 14 + (r % 4) * 9
      const bottom = 14 + ((r >> 3) % 4) * 9
      return block % 7 === 3 ? [8, 8] : [top, bottom]
    })
    at(100, 'darts'); at(250, 'turrets'); at(400, 'carrier', undefined, { prize: 'pod' }); at(550, 'weavers'); at(700, 'mines')
    at(850, 'crawlers'); at(1000, 'drones'); at(1150, 'turrets'); at(1300, 'carrier', undefined, { prize: 'red' }); at(1450, 'darts'); at(1600, 'hulk')
    at(1850, 'rocks'); at(2000, 'mines'); at(2150, 'weavers'); at(2300, 'carrier', undefined, { prize: 'speed' }); at(2450, 'turrets'); at(2600, 'crawlers')
    at(2750, 'drones'); at(2900, 'hulk'); at(3150, 'mines'); at(3300, 'carrier', undefined, { prize: 'blue' }); at(3450, 'darts'); at(3600, 'turrets')
  }
  at(length, 'boss')
  return { length, speed, cues, walls }
}
const COLUMN_SPIKE = 56

export function newRun(seed: string, level: Level): Run {
  const stage = makeStage(1, seed)
  const core = newCore(seed, `lance-${level}`, level, stage)
  return {
    ...core,
    stageNo: 1,
    ship: { x: 50, y: H / 2, speed: 0, invuln: 2, cool: 0, charge: 0, holding: false, held: 0, missiles: false, missileCool: 0 },
    weapon: 'none',
    power: 0,
    lives: RULES[level].lives,
    phase: 'play',
    timer: 0,
    checkpoint: 0,
    bossUp: false,
    seed,
    kills: 0,
  }
}

// ── Waves ────────────────────────────────────────────────────────────────────

function spawn(run: Run, cue: Cue) {
  const r = run.rng
  const open = () => {
    const [top, bottom] = wallsAt(run, run.scroll + W)
    return { top: top + 14, bottom: bottom - 14 }
  }
  const { top, bottom } = open()
  const y = cue.y ?? top + r.next() * (bottom - top)
  switch (cue.wave) {
    case 'darts': {
      for (let k = 0; k < 4; k++) addFoe(run, { kind: 'dart', x: W + 10 + k * 18, y: Math.max(top, Math.min(bottom, y + (k % 2) * 10 - 5)), vx: -110, vy: 0, hp: 1, r: 5, score: 100, move: { kind: 'line' } })
      break
    }
    case 'weavers': {
      const wave = openWave(run, r.next() < 0.3 ? 'speed' : undefined)
      for (let k = 0; k < 5; k++) addFoe(run, { kind: 'weaver', x: W + 10 + k * 20, y, vx: -70, vy: 0, hp: 1, r: 5, score: 100, wave, move: { kind: 'sine', base: Math.max(top + 20, Math.min(bottom - 20, y)), amp: 22, freq: 3, phase: -k * 0.6 } })
      break
    }
    case 'drones': {
      for (let k = 0; k < 3; k++) {
        const toY = top + ((k + 0.5) / 3) * (bottom - top)
        addFoe(run, { kind: 'drone', x: W + 10 + k * 30, y: k % 2 ? top : bottom, vx: -90, vy: 0, hp: 2, r: 6, score: 200, move: { kind: 'swoop', turnX: 120 + k * 30, toY }, gun: { every: 9, pattern: 'aimed', speed: 80, wait: 0.6 + k * 0.3 } })
      }
      break
    }
    case 'turrets': {
      for (let k = 0; k < 3; k++) {
        const side = k % 2 && wallsAt(run, run.scroll + W + 10 + k * 40)[0] > 0 ? -1 : 1
        addFoe(run, { kind: 'turret', x: W + 10 + k * 40, y: 0, vx: 0, vy: 0, hp: 3, r: 6, score: 300, move: { kind: 'mount', side }, gun: { every: 1.8, pattern: 'aimed', speed: 75, wait: 0.8 + k * 0.4 }, s: { side } })
      }
      break
    }
    case 'crawlers': {
      for (let k = 0; k < 2; k++) addFoe(run, { kind: 'crawler', x: W + 10 + k * 50, y: bottom, vx: -20, vy: 0, hp: 4, r: 7, score: 400, move: { kind: 'walk', speed: 20 }, gun: { every: 2.4, pattern: 'spread', count: 3, spread: 0.6, speed: 70, wait: 1 + k } })
      break
    }
    case 'carrier': {
      addFoe(run, { kind: 'carrier', x: W + 14, y, vx: -40, vy: 0, hp: 6, r: 9, score: 500, drop: cue.prize ?? 'red', move: { kind: 'line' } })
      break
    }
    case 'mines': {
      for (let k = 0; k < 4; k++) addFoe(run, { kind: 'mine', x: W + 10 + k * 26, y: top + r.next() * (bottom - top), vx: -50, vy: 0, hp: 2, r: 5, score: 150, move: { kind: 'chase', speed: 45, turn: 1.2 }, s: { burst: run.level === 'hard' ? 1 : 0 } })
      break
    }
    case 'rocks': {
      for (let k = 0; k < 5; k++) addFoe(run, { kind: 'rock', x: W + 14 + k * 46, y: top + r.next() * (bottom - top), vx: -55 - r.next() * 20, vy: (r.next() - 0.5) * 16, hp: 99, r: 8 + r.int(4), score: 0, armored: true, move: { kind: 'line' }, s: { spin: r.next() * 6 } })
      break
    }
    case 'hulk': {
      addFoe(run, { kind: 'hulk', x: W + 30, y: H / 2, vx: -30, vy: 0, hp: 30, r: 14, score: 2000, drop: 'missile', move: { kind: 'hover', x: W - 70, y: H / 2, stay: 9 }, gun: { every: 1.6, pattern: 'ring', count: 10, speed: 55, wait: 1.5 } })
      break
    }
    case 'boss':
      spawnBoss(run)
      break
  }
}

// ── Bosses ───────────────────────────────────────────────────────────────────

/** The bosses: 1 the Warden, an armoured eye; 2 the Shard Serpent, a worm of crystal; 3 the Heart, a core behind turning plates. */
function spawnBoss(run: Run) {
  run.bossUp = true
  run.events.push({ kind: 'boss' })
  const hp = { easy: 0.7, medium: 1, hard: 1.3 }[run.level]
  if (run.stageNo === 1) {
    const warden = addFoe(run, { kind: 'warden', x: W + 50, y: H / 2, vx: 0, vy: 0, hp: Math.round(90 * hp), r: 13, score: 10000, boss: true, armored: true, move: { kind: 'script' } })
    for (const side of [-1, 1]) addFoe(run, { kind: 'arm', x: W + 50, y: H / 2 + side * 40, vx: 0, vy: 0, hp: Math.round(25 * hp), r: 8, score: 1500, move: { kind: 'script' }, gun: { every: 2, pattern: 'spread', count: 3, spread: 0.5, speed: 80, wait: 2 + side }, s: { side, owner: warden.id } })
  } else if (run.stageNo === 2) {
    const head = addFoe(run, { kind: 'serpent', x: W + 30, y: H / 2, vx: 0, vy: 0, hp: Math.round(110 * hp), r: 10, score: 12000, boss: true, move: { kind: 'script' } })
    for (let k = 1; k <= 9; k++) addFoe(run, { kind: 'segment', x: W + 30 + k * 12, y: H / 2, vx: 0, vy: 0, hp: 99, r: 7, score: 0, armored: true, move: { kind: 'script' }, s: { owner: head.id, k }, gun: k % 3 === 0 ? { every: 3, pattern: 'aimed', speed: 70, wait: 1 + k * 0.3 } : undefined })
  } else {
    const heart = addFoe(run, { kind: 'heart', x: W + 40, y: H / 2, vx: 0, vy: 0, hp: Math.round(140 * hp), r: 12, score: 15000, boss: true, move: { kind: 'script' } })
    for (let k = 0; k < 6; k++) addFoe(run, { kind: 'plate', x: W + 40, y: H / 2, vx: 0, vy: 0, hp: 99, r: 7, score: 0, armored: true, move: { kind: 'script' }, s: { owner: heart.id, k } })
  }
}

function stepBoss(run: Run, foe: Foe) {
  const t = foe.age
  const owner = (id: number | undefined) => run.foes.find(other => other.id === id && !other.dead)
  switch (foe.kind) {
    case 'warden': {
      foe.x += (W - 70 - foe.x) * Math.min(1, DT * 1.2)
      foe.y = H / 2 + Math.sin(t * 0.7) * 30
      // The eye opens for two seconds in every five, and while open it fires rings.
      const open = t % 5 > 3
      foe.armored = !open
      foe.s.open = open ? 1 : 0
      if (open) {
        foe.s.gun = (foe.s.gun ?? 0) - DT * run.heat
        if (foe.s.gun <= 0) {
          foe.s.gun = 0.6
          fire(run, foe, { every: 0, pattern: 'ring', count: 12, speed: 60, wait: 0 })
        }
      } else if (Math.floor(t * 60) % 90 === 0) fire(run, foe, { every: 0, pattern: 'aimed', speed: 95, wait: 0 })
      break
    }
    case 'arm': {
      const warden = owner(foe.s.owner)
      if (!warden) {
        foe.dead = true
        break
      }
      foe.x = warden.x - 6
      foe.y = warden.y + foe.s.side! * (38 + Math.sin(t * 2) * 6)
      break
    }
    case 'serpent': {
      // The head winds in a figure of eight over the right two thirds of the screen.
      const speed = foe.hp < foe.max / 2 ? 1.3 : 1
      foe.s.phase = (foe.s.phase ?? 0) + DT * speed
      const p = foe.s.phase
      const tx = W * 0.62 + Math.sin(p * 0.9) * W * 0.28
      const ty = H / 2 + Math.sin(p * 1.8) * (H / 2 - 30)
      foe.x += (tx - foe.x) * Math.min(1, DT * 3)
      foe.y += (ty - foe.y) * Math.min(1, DT * 3)
      const path = (foe.path ??= [])
      path.unshift(foe.x, foe.y)
      if (path.length > 400) path.length = 400
      if (Math.floor(t * 60) % Math.round(100 / run.heat) === 0) fire(run, foe, { every: 0, pattern: 'spread', count: 5, spread: 0.9, speed: 75, wait: 0 })
      break
    }
    case 'segment': {
      const head = owner(foe.s.owner)
      if (!head) {
        foe.dead = true
        burst(run, foe.x, foe.y, ['#9ff', '#fff', '#6cf'])
        break
      }
      const path = head.path ?? []
      const i = Math.min(path.length - 2, foe.s.k! * 8 * 2)
      if (i >= 0) {
        foe.x = path[i] ?? foe.x
        foe.y = path[i + 1] ?? foe.y
      }
      break
    }
    case 'heart': {
      foe.x += (W - 60 - foe.x) * Math.min(1, DT)
      foe.y = H / 2 + Math.sin(t * 0.5) * 24
      const angry = foe.hp < foe.max / 2
      foe.s.gun = (foe.s.gun ?? 2) - DT * run.heat
      if (foe.s.gun <= 0) {
        foe.s.gun = angry ? 1.1 : 1.6
        fire(run, foe, { every: 0, pattern: angry ? 'burst' : 'spread', count: angry ? 8 : 5, spread: 1.2, speed: 70, wait: 0 })
      }
      // Darts come out of it now and then.
      if (Math.floor(t * 60) % 300 === 150) {
        for (const dy of [-20, 20]) addFoe(run, { kind: 'dart', x: foe.x - 10, y: foe.y + dy, vx: -120, vy: dy * 0.6, hp: 1, r: 5, score: 100, move: { kind: 'line' } })
      }
      break
    }
    case 'plate': {
      const heart = owner(foe.s.owner)
      if (!heart) {
        foe.dead = true
        break
      }
      const spin = heart.hp < heart.max / 2 ? 1.6 : 1
      const angle = t * spin + (foe.s.k! / 6) * Math.PI * 2
      foe.x = heart.x + Math.cos(angle) * 26
      foe.y = heart.y + Math.sin(angle) * 26
      break
    }
  }
}

// ── The ship ─────────────────────────────────────────────────────────────────

function shoot(run: Run) {
  const ship = run.ship
  run.shots.push({ x: ship.x + 8, y: ship.y, vx: 300, vy: 0, r: 2, dmg: 1, kind: 'pellet', pierce: false, life: 2 })
  const pod = run.pod
  if (!pod || pod.state === 'away') return
  const dir = pod.state === 'back' ? -1 : 1
  const level = run.power
  if (run.weapon === 'red') {
    const fan = level >= 2 ? [-0.5, -0.25, 0, 0.25, 0.5] : [-0.3, 0, 0.3]
    for (const a of fan) run.shots.push({ x: pod.x + dir * 6, y: pod.y, vx: Math.cos(a) * 260 * dir, vy: Math.sin(a) * 260, r: 2, dmg: 1, kind: 'red', pierce: false, life: 2 })
  } else if (run.weapon === 'blue') {
    run.shots.push({ x: pod.x + dir * 10, y: pod.y, vx: 380 * dir, vy: 0, r: 3, dmg: level >= 2 ? 2 : 1.5, kind: 'blue', pierce: true, life: 1.5 })
    if (pod.state !== 'free') for (const vy of [-1, 1]) run.shots.push({ x: pod.x, y: pod.y, vx: 200 * dir, vy: vy * 200, r: 2, dmg: 1, kind: 'blue', pierce: false, life: 2, bounce: 3 })
  } else run.shots.push({ x: pod.x + dir * 6, y: pod.y, vx: 300 * dir, vy: 0, r: 2, dmg: 1, kind: 'pellet', pierce: false, life: 2 })
}

function lance(run: Run, charge: number) {
  const ship = run.ship
  const size = 3 + charge * 9
  run.shots.push({ x: ship.x + 12, y: ship.y, vx: 420, vy: 0, r: size, dmg: 2 + charge * 10, kind: 'lance', pierce: true, life: 1.5 })
  run.events.push({ kind: charge > 0.9 ? 'bigLance' : 'lance' })
}

function stepShip(run: Run, input: Input) {
  const ship = run.ship
  const speed = SPEEDS[ship.speed]!
  const len = Math.hypot(input.x, input.y)
  const k = len > 1 ? 1 / len : 1
  ship.x = Math.max(8, Math.min(W - 12, ship.x + input.x * k * speed * DT))
  ship.y = Math.max(6, Math.min(H - 6, ship.y + input.y * k * speed * DT))
  run.ship.invuln = Math.max(0, ship.invuln - DT)
  // Fire: a pellet when pressed, the lance charging while held, let go when charged.
  ship.cool -= DT
  if (input.fire) {
    if (!ship.holding) {
      ship.holding = true
      ship.held = 0
      if (ship.cool <= 0) {
        shoot(run)
        ship.cool = 0.12
      }
    } else {
      ship.held += DT
      if (ship.held > 0.22) ship.charge = Math.min(1, ship.charge + DT / CHARGE_TIME)
      else if (ship.cool <= 0) {
        shoot(run)
        ship.cool = 0.12
      }
    }
  } else if (ship.holding) {
    ship.holding = false
    if (ship.charge > 0.25) lance(run, ship.charge)
    ship.charge = 0
  }
  // A pod flying free keeps firing; missiles go on their own.
  const pod = run.pod
  if (pod?.state === 'free' && Math.floor(run.time * 60) % 14 === 0) {
    run.shots.push({ x: pod.x + 8, y: pod.y, vx: 300, vy: 0, r: 2, dmg: 1, kind: run.weapon === 'none' ? 'pellet' : run.weapon, pierce: run.weapon === 'blue', life: 2 })
  }
  if (ship.missiles) {
    ship.missileCool -= DT
    if (ship.missileCool <= 0 && run.foes.some(foe => !foe.armored && foe.x > ship.x)) {
      ship.missileCool = 1.1
      for (const vy of [-60, 60]) run.shots.push({ x: ship.x, y: ship.y, vx: 120, vy, r: 2, dmg: 2, kind: 'missile', pierce: false, life: 3, homing: 3 })
    }
  }
  stepPod(run, input)
}

function stepPod(run: Run, input: Input) {
  const pod = run.pod
  if (!pod) return
  const ship = run.ship
  if (input.pod) {
    if (pod.state === 'front' || pod.state === 'back') {
      pod.vx = pod.state === 'back' ? -260 : 260
      pod.state = 'free'
      pod.recall = false
      run.events.push({ kind: 'podOut' })
    } else if (pod.state === 'free') {
      pod.recall = true
      run.events.push({ kind: 'podCall' })
    }
  }
  switch (pod.state) {
    case 'away': {
      // Flying in from the left to be caught.
      pod.x += 70 * DT
      pod.y += (ship.y - pod.y) * Math.min(1, DT * 1.5)
      if (pod.x > W + 20) pod.x = -10
      tryClamp(run, pod)
      break
    }
    case 'front':
      pod.x = ship.x + 12
      pod.y = ship.y
      break
    case 'back':
      pod.x = ship.x - 12
      pod.y = ship.y
      break
    case 'free': {
      if (pod.recall) {
        const dx = ship.x - pod.x
        const dy = ship.y - pod.y
        const d = Math.hypot(dx, dy) || 1
        pod.x += (dx / d) * 220 * DT
        pod.y += (dy / d) * 220 * DT
        tryClamp(run, pod)
      } else {
        // Out to the right, then it holds there, drifting towards the ship's height.
        if (pod.vx > 0 && pod.x >= W - 50) pod.vx = 0
        if (pod.vx < 0 && pod.x <= 20) pod.vx = 0
        pod.x += pod.vx * DT
        pod.y += (ship.y - pod.y) * Math.min(1, DT * 0.8)
        if (Math.abs(pod.vx) < 1) tryClamp(run, pod)
      }
      break
    }
  }
  // It soaks up bullets and grinds what it touches.
  run.foeShots = run.foeShots.filter(shot => Math.hypot(shot.x - pod.x, shot.y - pod.y) > POD_R + shot.r)
  if (pod.state === 'away') return
  for (const foe of run.foes) {
    if (foe.dead || Math.hypot(foe.x - pod.x, foe.y - pod.y) > foe.r + POD_R) continue
    if (hurt(run, foe, foe.boss ? 0.15 : 0.5)) kill(run, foe)
  }
}

/** The pod clamps to whichever end of the ship touches it. */
function tryClamp(run: Run, pod: Pod) {
  const ship = run.ship
  if (Math.hypot(pod.x - ship.x, pod.y - ship.y) > POD_R + 8) return
  pod.state = pod.x >= ship.x ? 'front' : 'back'
  pod.recall = false
  pod.vx = 0
  run.events.push({ kind: 'clamp' })
}

function pick(run: Run, kind: string) {
  const ship = run.ship
  run.events.push({ kind: 'pickup', text: kind })
  if (kind === 'speed') ship.speed = Math.min(SPEEDS.length - 1, ship.speed + 1)
  else if (kind === 'missile') ship.missiles = true
  else if (kind === 'life') run.lives++
  else {
    if (!run.pod) run.pod = { x: -10, y: ship.y, state: 'away', vx: 0, vy: 0, recall: false }
    if (kind === 'red' || kind === 'blue') {
      run.power = run.weapon === kind ? Math.min(2, run.power + 1) : 1
      run.weapon = kind
    }
  }
  run.score += 200
}

function kill(run: Run, foe: Foe) {
  run.kills++
  const big = foe.boss || foe.kind === 'hulk'
  burst(run, foe.x, foe.y, big ? ['#fff', '#ffd23a', '#ff7a2a', '#9ff'] : ['#fff', '#ffd23a', '#ff7a2a'], big ? 40 : 12, big ? 120 : 70)
  run.events.push({ kind: big ? 'bigBoom' : 'boom', x: foe.x, y: foe.y })
  if (foe.kind === 'mine' && foe.s.burst) fire(run, foe, { every: 0, pattern: 'ring', count: 8, speed: 50, wait: 0 })
  if (foe.boss) {
    for (const other of run.foes) if (!other.dead && other.s.owner === foe.id) {
      other.dead = true
      burst(run, other.x, other.y, ['#fff', '#ffd23a'], 10)
    }
    run.foeShots = []
    run.phase = 'clear'
    run.timer = 0
    run.events.push({ kind: 'clear' })
  }
}

function loseShip(run: Run) {
  if (run.ship.invuln > 0 || run.phase !== 'play') return
  run.phase = 'dying'
  run.timer = 0
  burst(run, run.ship.x, run.ship.y, ['#fff', '#7df', '#ffd23a', '#ff7a2a'], 36, 110)
  run.events.push({ kind: 'lost' })
}

function respawn(run: Run) {
  run.lives--
  if (run.lives <= 0) {
    run.phase = 'over'
    run.events.push({ kind: 'over' })
    return
  }
  const L = run.stage.length
  run.checkpoint = run.scroll >= L ? L - 220 : run.scroll >= L / 2 ? L / 2 : 0
  run.scroll = run.checkpoint
  run.cue = run.stage.cues.findIndex(cue => cue.at > run.checkpoint)
  if (run.cue < 0) run.cue = run.stage.cues.length
  run.foes = []
  run.foeShots = []
  run.pickups = []
  run.waves = {}
  run.bossUp = false
  const ship = run.ship
  ship.x = 50
  ship.y = H / 2
  ship.invuln = 2.5
  ship.charge = 0
  ship.holding = false
  if (!RULES[run.level].keepOnDeath) {
    ship.speed = 0
    ship.missiles = false
    run.pod = undefined
    run.weapon = 'none'
    run.power = 0
  } else if (run.pod) run.pod = { ...run.pod, x: -10, state: 'away' }
  // Clear a path in the walls: the ship comes back where it is open.
  const [top, bottom] = wallsAt(run, run.scroll + ship.x)
  ship.y = (top + bottom) / 2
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
  run.checkpoint = 0
  run.foes = []
  run.foeShots = []
  run.pickups = []
  run.waves = {}
  run.bossUp = false
  run.ship.x = 50
  run.ship.y = H / 2
  run.ship.invuln = 2
  if (run.pod && run.pod.state !== 'away') run.pod.state = run.pod.state === 'free' ? 'front' : run.pod.state
  run.phase = 'play'
}

export function step(run: Run, input: Input) {
  run.events.length = 0
  if (run.phase === 'over' || run.phase === 'won') return
  run.timer += DT
  if (run.phase === 'dying') {
    stepCore(run, () => {}, () => {}, true)
    if (run.timer > 2) respawn(run)
    return
  }
  if (run.phase === 'clear') {
    stepCore(run, () => {}, () => {}, true)
    stepShip(run, { ...input, fire: false, pod: false })
    run.ship.x += 120 * DT * Math.max(0, run.timer - 1.5)
    if (run.timer > 4) nextStage(run)
    return
  }
  stepShip(run, input)
  run.ship.x = Math.min(run.ship.x, W - 12)
  stepCore(run, cue => spawn(run, cue), foe => kill(run, foe), run.bossUp)
  for (const foe of run.foes) if (foe.move.kind === 'script' && !foe.dead) stepBoss(run, foe)
  const ship = run.ship
  // Walls: deadly, or on the easy level only pushing.
  if (hitsWall(run, ship.x, ship.y, SHIP_R)) {
    if (RULES[run.level].wallsKill) loseShip(run)
    else {
      const [top, bottom] = wallsAt(run, run.scroll + ship.x)
      ship.y = Math.max(top + SHIP_R + 1, Math.min(bottom - SHIP_R - 1, ship.y))
      if (hitsWall(run, ship.x, ship.y, SHIP_R)) ship.x = Math.max(8, ship.x - 2)
    }
  }
  if (ship.invuln <= 0) {
    for (const shot of run.foeShots) if (Math.hypot(shot.x - ship.x, shot.y - ship.y) < shot.r + SHIP_R) loseShip(run)
    for (const foe of run.foes) if (!foe.dead && Math.hypot(foe.x - ship.x, foe.y - ship.y) < foe.r + SHIP_R - 1) loseShip(run)
  }
  run.pickups = run.pickups.filter(p => {
    if (Math.hypot(p.x - ship.x, p.y - ship.y) > 10) return true
    pick(run, p.kind)
    return false
  })
}
