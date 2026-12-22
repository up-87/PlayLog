import { Random } from '../random'
import type { Level } from '../registry'
import { stageOf, STAGES, type StageId } from './stages'

export { STAGE_IDS, STAGES, stageOf, type StageId } from './stages'

/**
 * Firewall Defense: packets of malware run along a wire from the left edge to the server on the
 * right; defences built on the free tiles beside the wire shoot them down. Each packet that gets
 * through costs the server integrity; each one stopped pays bytes to build with. Last all waves.
 *
 * Each stage has wires of its own: one winding, two coming in and joining, one forking and
 * joining again, a long spiral, two crossing, or one dealt from the seed. The packets take the
 * wires in turn. Waves come by themselves, a few seconds after the last was held; one can be
 * called early, for a little pay.
 *
 * Positions are in tiles; time in seconds. A wire is a list of tiles, a packet's place on it a
 * distance from its start.
 */
export const COLS = 14
export const ROWS = 9

export type TowerKind = 'blaster' | 'cannon' | 'throttle' | 'sniper'
export const TOWER_KINDS: readonly TowerKind[] = ['blaster', 'cannon', 'throttle', 'sniper']
export type EnemyKind = 'ping' | 'worm' | 'trojan' | 'swarm' | 'rootkit'

type TowerLevel = { cost: number; range: number; damage: number; rate: number; splash?: number; slow?: number }
/** Each defence's three levels: the first its price, the others the upgrade's. */
export const TOWERS: Record<TowerKind, readonly TowerLevel[]> = {
  blaster: [
    { cost: 40, range: 2.3, damage: 9, rate: 2.5 },
    { cost: 50, range: 2.5, damage: 16, rate: 3 },
    { cost: 90, range: 2.8, damage: 28, rate: 3.6 },
  ],
  cannon: [
    { cost: 70, range: 2.2, damage: 22, rate: 0.7, splash: 1 },
    { cost: 80, range: 2.4, damage: 40, rate: 0.8, splash: 1.2 },
    { cost: 140, range: 2.6, damage: 75, rate: 0.9, splash: 1.4 },
  ],
  throttle: [
    { cost: 60, range: 1.8, damage: 2, rate: 4, slow: 0.55 },
    { cost: 60, range: 2.1, damage: 4, rate: 4, slow: 0.45 },
    { cost: 100, range: 2.4, damage: 7, rate: 4, slow: 0.35 },
  ],
  sniper: [
    { cost: 100, range: 4.5, damage: 60, rate: 0.45 },
    { cost: 110, range: 5, damage: 120, rate: 0.5 },
    { cost: 180, range: 5.5, damage: 230, rate: 0.55 },
  ],
}

type EnemyBase = { hp: number; speed: number; reward: number; leak: number; armor: number }
export const ENEMIES: Record<EnemyKind, EnemyBase> = {
  ping: { hp: 18, speed: 2.2, reward: 4, leak: 1, armor: 0 },
  worm: { hp: 40, speed: 1.3, reward: 6, leak: 1, armor: 0 },
  trojan: { hp: 120, speed: 0.85, reward: 14, leak: 2, armor: 4 },
  swarm: { hp: 10, speed: 1.7, reward: 2, leak: 1, armor: 0 },
  rootkit: { hp: 900, speed: 0.6, reward: 120, leak: 10, armor: 8 },
}

export const RULES: Record<Level, { waves: number; bytes: number; integrity: number; toughness: number }> = {
  easy: { waves: 20, bytes: 160, integrity: 25, toughness: 0.8 },
  medium: { waves: 25, bytes: 140, integrity: 20, toughness: 1 },
  hard: { waves: 30, bytes: 120, integrity: 15, toughness: 1.25 },
}

export type Tile = { x: number; y: number }
export type Tower = { id: number; kind: TowerKind; level: number; x: number; y: number; cooldown: number; spent: number; aim?: number }
export type Enemy = { id: number; kind: EnemyKind; hp: number; maxHp: number; route: number; dist: number; speed: number; slowFor: number; slow: number }
/** What is shown for a moment: a beam from a defence to its target, a blast, a packet popping. */
export type Flash = { kind: 'beam' | 'blast' | 'pop' | 'leak' | 'pulse'; x: number; y: number; tx?: number; ty?: number; radius?: number; tower?: TowerKind; enemy?: EnemyKind; left: number; total: number }

// ---- The stages ----

/** The tiles of a wire through [corners]. */
export function wireOf(corners: readonly (readonly [number, number])[]): Tile[] {
  const tiles: Tile[] = [{ x: corners[0]![0], y: corners[0]![1] }]
  for (const [x, y] of corners.slice(1)) {
    let last = tiles.at(-1)!
    while (last.x !== x || last.y !== y) {
      last = { x: last.x + Math.sign(x - last.x), y: last.y + Math.sign(y - last.y) }
      tiles.push(last)
    }
  }
  return tiles
}

/** Seconds to build before the first wave, and between waves. */
export const FIRST_WAIT = 15
export const WAVE_WAIT = 5

export type Game = {
  level: Level
  stage: StageId
  /** The wires; [path] is the first. */
  paths: Tile[][]
  path: Tile[]
  /** Seconds until the next wave comes by itself. */
  countdown: number
  /** Packets let in so far, to send them down the wires in turn. */
  sent: number
  towers: Tower[]
  enemies: Enemy[]
  flashes: Flash[]
  bytes: number
  integrity: number
  wave: number
  /** Packets still to come this wave, with how long until each. */
  queue: { kind: EnemyKind; after: number }[]
  waveRunning: boolean
  score: number
  nextId: number
  over?: 'WON' | 'LOST'
}

/** The wire, dealt from [random]: in from the left, across in runs, up and down between them, to the server at the right. */
export function makePath(random: Random): Tile[] {
  const path: Tile[] = []
  let y = random.between(1, ROWS - 2)
  let x = 0
  path.push({ x, y })
  while (x < COLS - 1) {
    const run = Math.min(COLS - 1 - x, random.between(2, 3))
    for (let n = 0; n < run; n++) path.push({ x: ++x, y })
    if (x >= COLS - 1) break
    let to = y
    while (Math.abs(to - y) < 2) to = random.between(0, ROWS - 1)
    while (y !== to) {
      y += Math.sign(to - y)
      path.push({ x, y })
    }
  }
  return path
}

export function newGame(seed: string, level: Level): Game {
  const random = new Random(seed, `defense|path`)
  const rules = RULES[level]
  const stage = stageOf(seed)
  const wires = STAGES[stage].wires
  const paths = wires ? wires.map(wireOf) : [makePath(random)]
  return { level, stage, paths, path: paths[0]!, countdown: FIRST_WAIT, sent: 0, towers: [], enemies: [], flashes: [], bytes: rules.bytes, integrity: rules.integrity, wave: 0, queue: [], waveRunning: false, score: 0, nextId: 1 }
}

export const onPath = (game: Game, x: number, y: number) => game.paths.some(path => path.some(tile => tile.x === x && tile.y === y))
export const towerAt = (game: Game, x: number, y: number) => game.towers.find(tower => tower.x === x && tower.y === y)
export const canBuild = (game: Game, x: number, y: number) => x >= 0 && y >= 0 && x < COLS && y < ROWS && !onPath(game, x, y) && !towerAt(game, x, y)

/** Where along the wire [dist] is, in tiles (the centre of a tile at whole numbers + 0.5). */
export function pointAt(path: readonly Tile[], dist: number): { x: number; y: number } {
  const index = Math.max(0, Math.min(path.length - 1, Math.floor(dist)))
  const a = path[index]!
  const b = path[Math.min(path.length - 1, index + 1)]!
  const t = Math.max(0, Math.min(1, dist - index))
  return { x: a.x + 0.5 + (b.x - a.x) * t, y: a.y + 0.5 + (b.y - a.y) * t }
}

/** The packets of wave [wave] (from 1), in the order they come and the gaps between. */
export function waveOf(wave: number, total: number): { kind: EnemyKind; after: number }[] {
  const list: { kind: EnemyKind; after: number }[] = []
  const add = (kind: EnemyKind, count: number, gap: number) => {
    for (let n = 0; n < count; n++) list.push({ kind, after: n === 0 && list.length ? 1.2 : gap })
  }
  if (wave === total || wave % 10 === 0) add('rootkit', wave === total ? 2 : 1, 4)
  const base = 5 + Math.floor(wave * 1.4)
  switch (wave % 5) {
    case 1: add('worm', base, 0.9); break
    case 2: add('ping', base + 3, 0.55); break
    case 3: add('worm', Math.ceil(base / 2), 0.9); add('trojan', 1 + Math.floor(wave / 4), 2); break
    case 4: add('swarm', base * 2, 0.25); break
    default: add('trojan', 2 + Math.floor(wave / 4), 1.6); add('ping', base, 0.5); break
  }
  return list
}

/** How much tougher each wave's packets are than the first's. */
const hpScale = (game: Game) => RULES[game.level].toughness * STAGES[game.stage].toughness * Math.pow(1.16, game.wave - 1)

/** Starts the next wave; called while packets of the last are still running, it pays a little for the haste. */
export function startWave(game: Game): boolean {
  if (game.over || game.queue.length || game.wave >= RULES[game.level].waves) return false
  if (game.enemies.length) {
    game.bytes += 5 + game.wave
    game.score += 20 * game.wave
  }
  game.wave++
  game.queue = waveOf(game.wave, RULES[game.level].waves)
  game.queue[0]!.after = 0.3
  game.waveRunning = true
  return true
}

export function build(game: Game, kind: TowerKind, x: number, y: number): boolean {
  const cost = TOWERS[kind][0]!.cost
  if (!canBuild(game, x, y) || game.bytes < cost) return false
  game.bytes -= cost
  game.towers.push({ id: game.nextId++, kind, level: 0, x, y, cooldown: 0, spent: cost })
  return true
}

export const upgradeCost = (tower: Tower) => TOWERS[tower.kind][tower.level + 1]?.cost
export function upgrade(game: Game, tower: Tower): boolean {
  const cost = upgradeCost(tower)
  if (cost === undefined || game.bytes < cost) return false
  game.bytes -= cost
  tower.level++
  tower.spent += cost
  return true
}

/** Selling gives back 70 % of all put into it. */
export const refund = (tower: Tower) => Math.floor(tower.spent * 0.7)
export function sell(game: Game, tower: Tower) {
  game.bytes += refund(tower)
  game.towers = game.towers.filter(each => each !== tower)
}

function hurt(enemy: Enemy, damage: number) {
  const dealt = Math.max(damage * 0.25, damage - ENEMIES[enemy.kind].armor)
  enemy.hp -= dealt
}

/** Moves everything on by [dt] seconds. */
export function step(game: Game, dt: number) {
  if (game.over) return
  for (const flash of game.flashes) flash.left -= dt
  game.flashes = game.flashes.filter(flash => flash.left > 0)

  // The next wave comes by itself once the last is held.
  if (!game.waveRunning && !game.queue.length && game.wave < RULES[game.level].waves) {
    game.countdown -= dt
    if (game.countdown <= 0) startWave(game)
  }

  // New packets come in.
  if (game.queue.length) {
    game.queue[0]!.after -= dt
    while (game.queue.length && game.queue[0]!.after <= 0) {
      const { kind } = game.queue.shift()!
      const base = ENEMIES[kind]
      const hp = Math.round(base.hp * hpScale(game))
      game.enemies.push({ id: game.nextId++, kind, hp, maxHp: hp, route: game.sent++ % game.paths.length, dist: 0, speed: base.speed, slowFor: 0, slow: 1 })
    }
  }

  // They run along the wire; those through hit the server.
  for (const enemy of game.enemies) {
    const path = game.paths[enemy.route]!
    const end = path.length - 1
    enemy.slowFor = Math.max(0, enemy.slowFor - dt)
    const factor = enemy.slowFor > 0 ? enemy.slow : 1
    enemy.dist += enemy.speed * factor * dt
    if (enemy.dist >= end) {
      game.integrity = Math.max(0, game.integrity - ENEMIES[enemy.kind].leak)
      enemy.hp = -Infinity
      const at = pointAt(path, end)
      game.flashes.push({ kind: 'leak', x: at.x, y: at.y, left: 0.4, total: 0.4 })
    }
  }

  // The defences fire at the packet furthest along within their reach.
  for (const tower of game.towers) {
    tower.cooldown = Math.max(0, tower.cooldown - dt)
    if (tower.cooldown > 0) continue
    const stats = TOWERS[tower.kind][tower.level]!
    const cx = tower.x + 0.5
    const cy = tower.y + 0.5
    let target: Enemy | undefined
    let targetAt = { x: 0, y: 0 }
    for (const enemy of game.enemies) {
      if (enemy.hp <= 0) continue
      const at = enemyAt(game, enemy)
      if (Math.hypot(at.x - cx, at.y - cy) > stats.range) continue
      if (!target || enemy.dist > target.dist) {
        target = enemy
        targetAt = at
      }
    }
    if (!target) continue
    tower.cooldown = 1 / stats.rate
    tower.aim = Math.atan2(targetAt.y - cy, targetAt.x - cx)
    if (stats.splash) {
      for (const enemy of game.enemies) {
        if (enemy.hp <= 0) continue
        const at = enemyAt(game, enemy)
        if (Math.hypot(at.x - targetAt.x, at.y - targetAt.y) <= stats.splash) hurt(enemy, stats.damage)
      }
      game.flashes.push({ kind: 'blast', x: targetAt.x, y: targetAt.y, radius: stats.splash, left: 0.3, total: 0.3 })
    } else hurt(target, stats.damage)
    if (stats.slow) {
      // The throttle slows all within its reach, not only the one it aims at.
      for (const enemy of game.enemies) {
        const at = enemyAt(game, enemy)
        if (enemy.hp > 0 && Math.hypot(at.x - cx, at.y - cy) <= stats.range) {
          enemy.slowFor = 1.2
          enemy.slow = Math.min(enemy.kind === 'rootkit' ? 0.75 : 1, stats.slow)
        }
      }
      if (!game.flashes.some(flash => flash.kind === 'pulse' && flash.x === cx && flash.y === cy)) game.flashes.push({ kind: 'pulse', x: cx, y: cy, radius: stats.range, left: 0.6, total: 0.6 })
    }
    const shown = tower.kind === 'sniper' ? 0.22 : tower.kind === 'cannon' ? 0.3 : 0.12
    if (tower.kind !== 'throttle') game.flashes.push({ kind: 'beam', x: cx, y: cy, tx: targetAt.x, ty: targetAt.y, tower: tower.kind, left: shown, total: shown })
  }

  // Those shot down pay out.
  for (const enemy of game.enemies) {
    if (enemy.hp <= 0 && enemy.hp > -Infinity) {
      const reward = ENEMIES[enemy.kind].reward
      game.bytes += reward
      game.score += reward * 10
      const at = enemyAt(game, enemy)
      game.flashes.push({ kind: 'pop', x: at.x, y: at.y, enemy: enemy.kind, left: 0.45, total: 0.45 })
    }
  }
  game.enemies = game.enemies.filter(enemy => enemy.hp > 0)

  if (game.integrity <= 0) {
    game.over = 'LOST'
    return
  }
  if (game.waveRunning && !game.queue.length && !game.enemies.length) {
    game.waveRunning = false
    game.countdown = WAVE_WAIT
    // A bonus for the wave held, larger the less leaked.
    const bonus = 20 + game.wave * 3
    game.bytes += bonus
    game.score += game.wave * 50
    if (game.wave >= RULES[game.level].waves) {
      game.over = 'WON'
      game.score += game.integrity * 100
    }
  }
}

/** Where a packet is now. */
export const enemyAt = (game: Game, enemy: Enemy) => pointAt(game.paths[enemy.route]!, enemy.dist)

/** How many tiles a defence of [kind] at [level] reaches, for drawing its circle. */
export const rangeOf = (kind: TowerKind, level: number) => TOWERS[kind][level]!.range
