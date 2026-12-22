import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Squad Surge: a squad runs up a road by itself, firing as it goes. Steer it left and right through
 * gates that add to it, multiply it, take from it or halve it (shooting a gate raises its number),
 * through crates to shoot open for better guns, and into swarms of enemies that grow wave by wave.
 * Every enemy that reaches the squad takes a soldier with it; the run is over when none are left.
 *
 * The road runs along z, metres ahead; x goes from −ROAD (left) to ROAD (right). Seeded: the same
 * seed and level lay out the same road.
 */

/** Half the road's width, in metres. */
export const ROAD = 5
/** How fast the squad runs, metres a second. */
export const SPEED = 9
/** How fast it steers sideways at most. */
export const SIDE_SPEED = 13
/** How far its bullets fly. */
export const RANGE = 21
export const BULLET_SPEED = 44
/** How far ahead the road is laid out (and seen). */
export const AHEAD = 70
/** How many shots raise an adding gate by one. */
export const GATE_HITS = 2
/** The most soldiers a squad can have. */
export const MAX_SQUAD = 999

export type Rules = {
  /** Soldiers at the start. */
  start: number
  /** Swarm sizes: the first wave's, and the factor each wave after grows by. */
  horde0: number
  hordeGrow: number
  /** How many shots a second the squad fires at most, however large. */
  maxShots: number
  /** Enemies' pace towards the squad. */
  enemySpeed: number
  /** The first boss's strength, and the factor each one after grows by. */
  boss0: number
  bossGrow: number
}

export const RULES: Record<Level, Rules> = {
  easy: { start: 8, horde0: 5, hordeGrow: 1.2, maxShots: 28, enemySpeed: 3, boss0: 50, bossGrow: 1.8 },
  medium: { start: 6, horde0: 6, hordeGrow: 1.28, maxShots: 24, enemySpeed: 3.6, boss0: 70, bossGrow: 2 },
  hard: { start: 5, horde0: 7, hordeGrow: 1.32, maxShots: 20, enemySpeed: 4.2, boss0: 100, bossGrow: 2.2 },
}

/** A gate adds its value (a negative one takes away), multiplies by it or divides by it. */
export type GateOp = '+' | 'x' | '/'
export type Gate = {
  id: number
  z: number
  /** Which half of the road it fills: −1 the left, 1 the right. */
  side: -1 | 1
  op: GateOp
  value: number
  /** Shots it took; an adding gate grows by one for every [GATE_HITS] of them. */
  hits: number
  passed: boolean
}

export type EnemyKind = 'grunt' | 'brute'
export type Enemy = { id: number; kind: EnemyKind; x: number; z: number; hp: number; maxHp: number; awake: boolean; wave: number; hit: number }

export type Gift = 'rate' | 'power' | 'men'
export type Crate = { id: number; x: number; z: number; hp: number; maxHp: number; gift: Gift; amount: number; hit: number }

export type Bullet = { x: number; z: number; damage: number; travelled: number }

export type Event =
  | { kind: 'kill'; x: number; z: number; enemy: EnemyKind; points: number }
  | { kind: 'hurt'; x: number; z: number; lost: number }
  | { kind: 'gate'; x: number; z: number; op: GateOp; value: number; gained: number }
  | { kind: 'gift'; x: number; z: number; gift: Gift; amount: number }
  | { kind: 'wave'; wave: number }
  | { kind: 'boss'; wave: number }

export type Game = {
  rules: Rules
  level: Level
  random: Random
  /** Only for scattering shots among the soldiers, so the road stays the same however one plays. */
  spread: Random
  /** How far the squad has run. */
  z: number
  /** The squad's middle, across the road, and where it is steered to. */
  x: number
  target: number
  count: number
  /** Better guns from crates: shots a second and damage, as factors. */
  rate: number
  power: number
  reload: number
  gates: Gate[]
  enemies: Enemy[]
  crates: Crate[]
  bullets: Bullet[]
  events: Event[]
  /** The road laid out up to here, section by section. */
  laid: number
  section: number
  /** Swarms laid out so far, and the last one the squad has met (what the HUD calls the wave). */
  waves: number
  wave: number
  bosses: number
  kills: number
  score: number
  nextId: number
  over: boolean
  time: number
}

export function newGame(seed: string, level: Level): Game {
  const rules = RULES[level]
  const game: Game = {
    rules, level, random: new Random(seed, `rush|${level}`), spread: new Random(seed, 'rush|spread'),
    z: 0, x: 0, target: 0, count: rules.start, rate: 1, power: 1, reload: 0,
    gates: [], enemies: [], crates: [], bullets: [], events: [],
    laid: 26, section: 0, waves: 0, wave: 0, bosses: 0, kills: 0, score: 0, nextId: 1, over: false, time: 0,
  }
  layOut(game)
  return game
}

/** How wide the squad stands: soldiers in a round crowd, more of them a wider one. */
export const squadRadius = (count: number) => 0.3 + 0.32 * Math.sqrt(Math.min(Math.max(count, 1), 160))

/** Where soldier [n] of a crowd stands, from its middle: a sunflower's seeds, so any number packs round. */
export function soldierSpot(n: number): { dx: number; dz: number } {
  const r = n === 0 ? 0 : 0.32 * Math.sqrt(n + 0.5)
  const angle = n * 2.39996
  return { dx: Math.cos(angle) * r, dz: Math.sin(angle) * r * 0.8 }
}

/** What passing [gate] makes of [count] soldiers. */
export function through(gate: Pick<Gate, 'op' | 'value'>, count: number): number {
  const after = gate.op === '+' ? count + gate.value : gate.op === 'x' ? count * gate.value : Math.ceil(count / gate.value)
  return Math.max(0, Math.min(MAX_SQUAD, Math.round(after)))
}

/** How many grunts swarm in wave [wave]: more and more, faster than gates can keep up with for long. */
export const hordeSize = (rules: Rules, wave: number) => Math.min(600, Math.round(rules.horde0 * Math.pow(rules.hordeGrow, wave - 1)))

/** How strong an enemy of wave [wave] is: grunts get tougher slowly, so a large squad's heavier shots still count. */
const gruntHp = (wave: number) => 1 + Math.floor(wave / 3) * 0.75

/** Lays out the road ahead of the squad, a section every 24 metres. */
function layOut(game: Game) {
  while (game.laid < game.z + AHEAD + 10) {
    lay(game, game.section, game.laid)
    game.section++
    game.laid += 24
  }
}

/** The kinds of section, in turn: gates between swarms, a crate now and then, a boss to end each round of eight. */
const ROUND = ['gates', 'horde', 'gates', 'horde', 'crate', 'horde', 'gates', 'boss'] as const

function lay(game: Game, section: number, z: number) {
  const { random, rules } = game
  const kind = section === 0 ? 'gates' : ROUND[section % ROUND.length]!
  // How far along: gates' numbers grow with the swarms they prepare for.
  const w = game.waves
  if (kind === 'gates') {
    const plus = () => random.between(4, 8) + Math.round(w * random.between(15, 30) / 10)
    const minus = () => -(random.between(5, 10) + Math.round(w * random.between(20, 40) / 10))
    // Two bad gates only once the squad has had time to grow.
    const pattern = section === 0 ? 0 : section < 6 ? random.pick([0, 1, 2, 4, 5]) : random.int(6)
    const left: Omit<Gate, 'id' | 'z' | 'side' | 'hits' | 'passed'>[] = []
    switch (pattern) {
      case 0: left.push({ op: '+', value: plus() }, { op: 'x', value: 2 }); break
      case 1: left.push({ op: '+', value: plus() }, { op: '+', value: minus() }); break
      case 2: left.push({ op: 'x', value: random.pick([2, 2, 2, 3]) }, { op: '/', value: 2 }); break
      case 3: left.push({ op: '+', value: minus() }, { op: '+', value: Math.round(minus() * 0.6) }); break
      case 4: left.push({ op: 'x', value: 2 }, { op: '+', value: minus() }); break
      default: left.push({ op: '+', value: plus() }, { op: '+', value: plus() + random.between(-3, 6) }); break
    }
    const order = random.next() < 0.5 ? left : [left[1]!, left[0]!]
    order.forEach((gate, index) => game.gates.push({ ...gate, id: game.nextId++, z, side: index ? 1 : -1, hits: 0, passed: false }))
  } else if (kind === 'horde') {
    game.waves++
    const wave = game.waves
    swarm(game, z + 6, random.next() * 4 - 2, hordeSize(rules, wave), wave)
  } else if (kind === 'crate') {
    const gift = random.pick<Gift>(['rate', 'power', 'men'])
    const amount = gift === 'men' ? 6 + w * 2 : gift === 'rate' ? 15 : 25
    const hp = Math.round(15 + w * 9 + random.int(10))
    game.crates.push({ id: game.nextId++, x: random.pick([-1, 1]) * 2.5, z, hp, maxHp: hp, gift, amount, hit: 0 })
    // A small swarm on the other side, to make the crate cost something.
    game.waves++
    swarm(game, z + 10, 0, Math.round(hordeSize(rules, game.waves) * 0.5), game.waves)
  } else {
    game.waves++
    const hp = Math.round(rules.boss0 * Math.pow(rules.bossGrow, game.bosses))
    game.bosses++
    game.enemies.push({ id: game.nextId++, kind: 'brute', x: 0, z: z + 8, hp, maxHp: hp, awake: false, wave: game.waves, hit: 0 })
    swarm(game, z + 4, 0, Math.round(rules.horde0 + game.bosses * 3), game.waves)
  }
}

/** A swarm of [size] grunts in a round crowd around [x], [z]. */
function swarm(game: Game, z: number, x: number, size: number, wave: number) {
  const hp = gruntHp(wave)
  for (let n = 0; n < size; n++) {
    const spot = soldierSpot(n)
    // Wide swarms spread out along the road rather than past its edges.
    const across = spot.dx * 1.25
    const ex = Math.max(-ROAD + 0.4, Math.min(ROAD - 0.4, x + across))
    game.enemies.push({ id: game.nextId++, kind: 'grunt', x: ex, z: z + spot.dz * 1.6 + Math.abs(x + across - ex) * 0.6, hp, maxHp: hp, awake: false, wave, hit: 0 })
  }
}

/** How many shots a second the squad fires, and what each does: more soldiers, more and then heavier shots. */
export function fire(game: Pick<Game, 'count' | 'rate' | 'power' | 'rules'>) {
  const shots = Math.min(game.rules.maxShots, 3 + game.count * 0.8) * game.rate
  const damage = Math.max(1, (game.count * 1.6 * game.power) / shots)
  return { shots, damage }
}

/** The widest the squad's middle may go, so it can stand fully in either half. */
export const reach = (count: number) => ROAD - Math.min(squadRadius(count), ROAD * 0.6)

/** Steers the squad towards [x] across the road. */
export function steer(game: Game, x: number) {
  game.target = Math.max(-ROAD, Math.min(ROAD, x))
}

/** Moves everything on by [dt] seconds. */
export function step(game: Game, dt: number) {
  if (game.over) return
  let left = Math.min(dt, 0.1)
  while (left > 1e-6) {
    const part = Math.min(left, 1 / 60)
    tick(game, part)
    left -= part
    if (game.over) break
  }
}

function tick(game: Game, dt: number) {
  game.time += dt
  const before = game.z
  game.z += SPEED * dt
  const limit = reach(game.count)
  const goal = Math.max(-limit, Math.min(limit, game.target))
  game.x += Math.max(-SIDE_SPEED * dt, Math.min(SIDE_SPEED * dt, goal - game.x))
  const radius = squadRadius(game.count)

  // Shots, from soldiers spread over the crowd's front.
  const { shots, damage } = fire(game)
  game.reload += shots * dt
  while (game.reload >= 1) {
    game.reload -= 1
    const across = (game.spread.next() * 2 - 1) * radius * 0.85
    game.bullets.push({ x: game.x + across, z: game.z + radius * 0.6, damage, travelled: 0 })
  }

  const near = game.enemies.filter(enemy => enemy.z < game.z + RANGE + 4)
  game.bullets = game.bullets.filter(bullet => {
    const from = bullet.z
    bullet.z += BULLET_SPEED * dt
    bullet.travelled += BULLET_SPEED * dt
    for (const enemy of near) {
      if (enemy.hp <= 0) continue
      const size = enemy.kind === 'brute' ? 1.3 : 0.38
      if (Math.abs(enemy.x - bullet.x) < size && enemy.z > from - size && enemy.z < bullet.z + size) {
        enemy.hp -= bullet.damage
        enemy.hit = 0.12
        enemy.awake = true
        if (enemy.hp <= 0) kill(game, enemy)
        return false
      }
    }
    for (const crate of game.crates) {
      if (crate.hp > 0 && Math.abs(crate.x - bullet.x) < 1 && crate.z > from - 0.5 && crate.z < bullet.z + 0.5) {
        crate.hp -= bullet.damage
        crate.hit = 0.12
        if (crate.hp <= 0) open(game, crate)
        return false
      }
    }
    for (const gate of game.gates) {
      if (!gate.passed && gate.z > from && gate.z <= bullet.z && Math.sign(bullet.x) === gate.side && Math.abs(bullet.x) > 0.15) {
        gate.hits++
        if (gate.op === '+' && gate.hits % GATE_HITS === 0) gate.value = Math.min(99, gate.value + 1)
        return false
      }
    }
    return bullet.travelled < RANGE
  })

  // Gates passed: the half the squad's middle is in counts.
  for (const gate of game.gates) {
    if (gate.passed || gate.z > game.z || gate.z <= before) continue
    gate.passed = true
    const side = game.x < 0 ? -1 : 1
    if (gate.side !== side) continue
    const after = through(gate, game.count)
    game.events.push({ kind: 'gate', x: gate.side * ROAD / 2, z: gate.z, op: gate.op, value: gate.value, gained: after - game.count })
    game.count = after
    if (game.count <= 0) return end(game)
  }

  // Enemies: they wake as the squad comes near, run at it and lean towards it.
  for (const enemy of game.enemies) {
    enemy.hit = Math.max(0, enemy.hit - dt)
    if (enemy.hp <= 0) continue
    if (!enemy.awake && enemy.z - game.z < RANGE + 8) {
      enemy.awake = true
      if (enemy.wave > game.wave) {
        game.wave = enemy.wave
        game.events.push(enemy.kind === 'brute' || game.enemies.some(other => other.wave === enemy.wave && other.kind === 'brute') ? { kind: 'boss', wave: enemy.wave } : { kind: 'wave', wave: enemy.wave })
      }
    }
    if (!enemy.awake) continue
    const pace = game.rules.enemySpeed * (enemy.kind === 'brute' ? 0.55 : 1)
    enemy.z -= pace * dt
    const ahead = enemy.z - game.z
    if (ahead < 14) enemy.x += Math.max(-1, Math.min(1, game.x - enemy.x)) * pace * 0.45 * dt
    const size = enemy.kind === 'brute' ? 1.1 : 0.25
    if (Math.abs(enemy.x - game.x) < radius + size && ahead < radius * 0.8 + size && ahead > -radius - size) {
      // It reaches the crowd: a grunt takes one soldier with it, a boss as many as its strength left.
      const lost = Math.min(game.count, enemy.kind === 'brute' ? Math.ceil(enemy.hp / 3) : 1)
      game.count -= lost
      enemy.hp = 0
      game.events.push({ kind: 'hurt', x: enemy.x, z: enemy.z, lost })
      if (game.count <= 0) return end(game)
    }
  }
  for (const crate of game.crates) crate.hit = Math.max(0, crate.hit - dt)

  // What is behind the squad, or gone, is dropped; the road is laid on ahead.
  game.enemies = game.enemies.filter(enemy => enemy.hp > 0 && enemy.z > game.z - 6)
  game.crates = game.crates.filter(crate => crate.hp > 0 && crate.z > game.z - 6)
  game.gates = game.gates.filter(gate => gate.z > game.z - 8)
  game.score = game.kills + Math.floor(game.z)
  layOut(game)
}

function kill(game: Game, enemy: Enemy) {
  const points = enemy.kind === 'brute' ? 250 : 10
  game.kills += points
  game.events.push({ kind: 'kill', x: enemy.x, z: enemy.z, enemy: enemy.kind, points })
}

function open(game: Game, crate: Crate) {
  if (crate.gift === 'men') game.count = Math.min(MAX_SQUAD, game.count + crate.amount)
  else if (crate.gift === 'rate') game.rate = Math.min(3, game.rate * (1 + crate.amount / 100))
  else game.power = Math.min(4, game.power * (1 + crate.amount / 100))
  game.events.push({ kind: 'gift', x: crate.x, z: crate.z, gift: crate.gift, amount: crate.amount })
}

function end(game: Game) {
  game.count = 0
  game.over = true
  game.score = game.kills + Math.floor(game.z)
}

/**
 * Where a plain player would steer: through the gate ahead that leaves the most soldiers, shooting
 * at it on the way; else at the crate ahead, else to the thinnest side of the swarm. For tests.
 */
export function botTarget(game: Game): number {
  const gates = game.gates.filter(gate => !gate.passed && gate.z > game.z && gate.z - game.z < 22)
  if (gates.length) {
    const first = Math.min(...gates.map(gate => gate.z))
    const row = gates.filter(gate => gate.z === first)
    const worth = (side: -1 | 1) => {
      const gate = row.find(each => each.side === side)
      return gate ? through(gate, game.count) : game.count
    }
    return worth(-1) >= worth(1) ? -ROAD : ROAD
  }
  const crate = game.crates.find(each => each.z > game.z && each.z - game.z < 20)
  if (crate) return crate.x
  const awake = game.enemies.filter(enemy => enemy.z > game.z && enemy.z - game.z < 25)
  if (!awake.length) return 0
  const leftSide = awake.filter(enemy => enemy.x < 0).length
  return leftSide > awake.length - leftSide ? 2.5 : -2.5
}
