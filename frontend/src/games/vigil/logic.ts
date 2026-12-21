import type { Level } from '../registry'
import { moveBody, TILE, type Body } from '../retro/platform'
import type { SoundName } from '../retro/sound'
import { STAGES, stairsOf, VIEW_ROWS, type Stair } from './world'

/**
 * Night Vigil's rules: a hunter with a chain whip climbing a cursed keep, stage by stage. Jumps are
 * set once leapt, stairs are climbed step by step, candles hide hearts and weapons. Nothing here is
 * drawn.
 */
export const VIEW_W = 256
export const VIEW_H = VIEW_ROWS * TILE
const DT = 1 / 60
const GRAVITY = 900
const JUMP = 305
const WALK = 68
const STAIR_SPEED = 42

export type Sub = 'dagger' | 'axe' | 'holy'
export type Controls = { x: number; up: boolean; down: boolean; jump: boolean; attack: boolean; sub: boolean; confirm: boolean }

export type FoeKind = 'zombie' | 'bat' | 'skeleton' | 'knight' | 'wisp' | 'colossus' | 'reaper' | 'duke' | 'beast'
type Stats = { hp: number; hit: number; hw: number; h: number; points: number }
const STATS: Record<FoeKind, Stats> = {
  zombie: { hp: 1, hit: 2, hw: 6, h: 26, points: 100 },
  bat: { hp: 1, hit: 2, hw: 6, h: 10, points: 200 },
  skeleton: { hp: 3, hit: 3, hw: 6, h: 28, points: 300 },
  knight: { hp: 6, hit: 4, hw: 8, h: 30, points: 400 },
  wisp: { hp: 1, hit: 3, hw: 6, h: 12, points: 300 },
  // The masters. The great bat of the gate shares the small bats' kind, so it has stats of its own.
  colossus: { hp: 28, hit: 4, hw: 14, h: 46, points: 3000 },
  reaper: { hp: 26, hit: 4, hw: 10, h: 30, points: 3000 },
  duke: { hp: 20, hit: 4, hw: 8, h: 32, points: 3000 },
  beast: { hp: 30, hit: 5, hw: 18, h: 30, points: 5000 },
}
const BOSS_BAT: Stats = { hp: 20, hit: 3, hw: 14, h: 16, points: 3000 }
export const isBoss = (foe: Foe) => foe.boss
export const statsOf = (foe: Foe) => (foe.boss && foe.kind === 'bat' ? BOSS_BAT : STATS[foe.kind])

export type Foe = Body & { id: number; kind: FoeKind; boss: boolean; hp: number; max: number; t: number; mode: string; dir: 1 | -1; hurt: number; seed: number; homeX: number; homeY: number; air: boolean }
export type Shot = { x: number; y: number; vx: number; vy: number; kind: 'bone' | 'fire' | 'sickle' | Sub | 'flame'; life: number; mine: boolean; spin: number; hits: Set<number> }
export type Drop = { x: number; y: number; vy: number; kind: 'heart' | 'bigheart' | 'money' | 'meat' | Sub | 'whip' | 'orb'; life: number }
export type Effect = { x: number; y: number; kind: 'flare' | 'spark' | 'smoke'; t: number }

export type Save = { v: 1; stage: number; section: number; score: number; lives: number; hp: number; hearts: number; sub: Sub | null; whip: number; time: number; deaths: number }

export type Phase = 'card' | 'play' | 'dead' | 'clear' | 'over' | 'won'

export type Game = {
  save: Save
  level: Level
  tiles: string[][]
  stairs: Stair[]
  cam: { x: number; y: number }
  body: Body
  facing: 1 | -1
  crouch: boolean
  /** The stair the hunter is on, and how far along it from the bottom (0 to 1). */
  stair?: { stair: Stair; at: number }
  /** A stair the hunter is walking to the foot (or head) of, before climbing it. */
  toStair?: { stair: Stair; up: boolean }
  air: boolean
  jumpVx: number
  whip: number
  whipHits: Set<number>
  hurt: number
  knock: boolean
  foes: Foe[]
  shots: Shot[]
  drops: Drop[]
  effects: Effect[]
  generators: { col: number; row: number; kind: 'zombie' | 'wisp'; t: number }[]
  phase: Phase
  /** The words shown between stages: which, and what happens next. */
  card?: { key: string; then: 'play' | 'next' | 'won' }
  phaseT: number
  arena: boolean
  bossHp?: { hp: number; max: number }
  sounds: SoundName[]
  dirty: boolean
  shake: number
  nextId: number
  random: () => number
}

export const RULES: Record<Level, { lives: number; hurt: number; knock: boolean }> = {
  easy: { lives: 5, hurt: 0.5, knock: false },
  medium: { lives: 3, hurt: 1, knock: true },
  hard: { lives: 2, hurt: 1.5, knock: true },
}
export const MAX_HP = 16

export function newSave(level: Level): Save {
  return { v: 1, stage: 0, section: 0, score: 0, lives: RULES[level].lives, hp: MAX_HP, hearts: 5, sub: null, whip: 1, time: 0, deaths: 0 }
}

export function newGame(level: Level, kept?: Save, seed = 1): Game {
  const save = kept && kept.v === 1 ? structuredClone(kept) : newSave(level)
  const g = {
    save, level, tiles: [], stairs: [], cam: { x: 0, y: 0 }, body: { x: 0, y: 0, hw: 5, h: 28, vx: 0, vy: 0, ground: true, wall: 0, ceiling: false } as Body,
    facing: 1 as const, crouch: false, air: false, jumpVx: 0, whip: 0, whipHits: new Set<number>(), hurt: 0, knock: false,
    foes: [], shots: [], drops: [], effects: [], generators: [], phase: 'card' as Phase, phaseT: 0, arena: false,
    sounds: [], dirty: false, shake: 0, nextId: 1, random: stream(seed),
  } as unknown as Game
  loadSection(g)
  // A new game opens with the story, then the stage's name; a kept one with the stage's name.
  if (save.lives < 0) {
    // Kept after the last life was lost: the choice to go on waits.
    g.phase = 'over'
    return g
  }
  g.card = kept ? { key: `stages.${STAGES[save.stage]!.key}`, then: 'play' } : { key: 'intro', then: 'next' }
  return g
}

export const snapshot = (g: Game): Save => structuredClone(g.save)

function stream(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}

export const section = (g: Game) => STAGES[g.save.stage]!.sections[g.save.section]!
export const tileAt = (g: Game, col: number, row: number) => g.tiles[row]?.[col] ?? (row >= g.tiles.length ? '.' : '#')
const solid = (g: Game, col: number, row: number) => {
  if (col < 0 || col >= (g.tiles[0]?.length ?? 0)) return true
  return tileAt(g, col, row) === '#'
}

function loadSection(g: Game) {
  const sec = section(g)
  g.tiles = sec.tiles.map(line => [...line].map(char => (char === '1' || char === '5' ? '.' : char)))
  g.stairs = stairsOf(sec.tiles)
  g.foes = []
  g.shots = []
  g.drops = []
  g.effects = []
  g.generators = []
  g.arena = false
  g.bossHp = undefined
  g.stair = undefined
  g.toStair = undefined
  sec.tiles.forEach((line, row) => [...line].forEach((char, col) => {
    if (char === '1') g.generators.push({ col, row, kind: 'zombie', t: 0 })
    if (char === '5') g.generators.push({ col, row, kind: 'wisp', t: 0 })
    if ('234'.includes(char)) addFoe(g, ({ 2: 'bat', 3: 'skeleton', 4: 'knight' } as const)[char as '2' | '3' | '4'], col * TILE + 8, (row + 1) * TILE)
  }))
  g.body = { x: sec.start.col * TILE + 8, y: sec.start.row * TILE, hw: 5, h: 28, vx: 0, vy: 0, ground: true, wall: 0, ceiling: false }
  g.facing = 1
  g.air = false
  g.hurt = 0
  g.whip = 0
  centerCamera(g, true)
}

function addFoe(g: Game, kind: FoeKind, x: number, y: number, boss = false): Foe {
  const s = boss && kind === 'bat' ? BOSS_BAT : STATS[kind]
  const foe: Foe = { id: g.nextId++, kind, boss, x, y, hw: s.hw, h: s.h, vx: 0, vy: 0, ground: false, wall: 0, ceiling: false, hp: s.hp, max: s.hp, t: 0, mode: 'idle', dir: -1, hurt: 0, seed: g.random(), homeX: x, homeY: y, air: kind === 'bat' || kind === 'wisp' || kind === 'reaper' }
  g.foes.push(foe)
  return foe
}

function centerCamera(g: Game, snap = false) {
  const width = (g.tiles[0]?.length ?? 16) * TILE
  const height = g.tiles.length * TILE
  const sec = section(g)
  let goalX = Math.max(0, Math.min(width - VIEW_W, g.body.x - VIEW_W / 2))
  if (g.arena && sec.arena !== undefined) goalX = sec.arena * TILE
  else if (sec.arena !== undefined) goalX = Math.min(goalX, sec.arena * TILE)
  const goalY = Math.max(0, Math.min(height - VIEW_H, g.body.y - VIEW_H * 0.65))
  if (snap) g.cam = { x: goalX, y: goalY }
  else {
    g.cam.x += (goalX - g.cam.x) * 0.2
    g.cam.y += (goalY - g.cam.y) * 0.15
    if (Math.abs(goalX - g.cam.x) < 0.5) g.cam.x = goalX
    if (Math.abs(goalY - g.cam.y) < 0.5) g.cam.y = goalY
  }
}

// ── A step ──────────────────────────────────────────────────────────────────

export function step(g: Game, input: Controls) {
  for (const e of g.effects) e.t += DT
  g.effects = g.effects.filter(e => e.t < 0.4)
  if (g.shake > 0) g.shake -= DT
  g.phaseT += DT
  switch (g.phase) {
    case 'card':
      if (input.confirm && g.phaseT > 0.4) closeCard(g)
      return
    case 'dead':
      if (g.phaseT > 2) afterDeath(g)
      return
    case 'clear':
      stepClear(g)
      return
    case 'over':
    case 'won':
      return
  }
  g.save.time += DT
  stepHunter(g, input)
  if (g.phase !== 'play') return
  stepGenerators(g)
  stepFoes(g)
  stepShots(g)
  stepDrops(g)
  centerCamera(g)
}

function closeCard(g: Game) {
  const then = g.card?.then
  g.card = undefined
  g.phaseT = 0
  if (then === 'won') { g.phase = 'won'; return }
  if (then === 'next') {
    g.card = { key: `stages.${STAGES[g.save.stage]!.key}`, then: 'play' }
    return
  }
  g.phase = 'play'
}

function stepHunter(g: Game, input: Controls) {
  const b = g.body
  if (g.hurt > 0) g.hurt -= DT
  if (g.whip > 0) {
    g.whip -= DT
    whipHits(g)
  }
  if (g.stair) return stepStair(g, input)
  if (g.toStair) return walkToStair(g, input)
  if (g.knock) {
    b.vy = Math.min(420, b.vy + GRAVITY * DT)
    moveBody(b, DT, (c, r) => solid(g, c, r))
    if (b.ground) { g.knock = false; b.vx = 0 }
    return afterMove(g)
  }
  if (!g.air) {
    g.crouch = input.down && !input.up
    // Stairs: up at a foot, down at a head.
    if (input.up && !input.attack) {
      const near = g.stairs.find(st => Math.abs(st.bottom.x - b.x) < 12 && Math.abs(st.bottom.y - b.y) < 2)
      if (near) { g.toStair = { stair: near, up: true }; return }
    }
    if (input.down) {
      const near = g.stairs.find(st => Math.abs(st.top.x - b.x) < 12 && Math.abs(st.top.y - b.y) < 2)
      if (near) { g.toStair = { stair: near, up: false }; return }
    }
    if (g.whip > 0) b.vx = 0
    else if (g.crouch) b.vx = 0
    else {
      b.vx = input.x * WALK
      if (input.x) g.facing = input.x > 0 ? 1 : -1
    }
    if (input.jump && g.whip <= 0 && !g.crouch) {
      // The way the jump goes is set as it leaves the ground.
      b.vy = -JUMP
      g.air = true
      g.jumpVx = input.x * WALK
      g.sounds.push('jump')
    }
  } else {
    b.vx = g.jumpVx
    g.crouch = false
  }
  if (input.attack && g.whip <= 0) startWhip(g)
  if ((input.sub || (input.up && input.attack)) && g.whip <= 0) throwSub(g)
  b.vy = Math.min(420, b.vy + GRAVITY * DT)
  b.h = g.crouch ? 18 : 28
  moveBody(b, DT, (c, r) => solid(g, c, r))
  if (b.ground) g.air = false
  else if (!g.air && b.vy > 60) {
    // Walking off an edge: down it goes, straight.
    g.air = true
    g.jumpVx = 0
  }
  afterMove(g)
}

function walkToStair(g: Game, input: Controls) {
  const b = g.body
  const { stair, up } = g.toStair!
  const goal = up ? stair.bottom.x : stair.top.x
  const d = goal - b.x
  if (Math.abs(d) <= 1.5 || !(input.up || input.down)) {
    if (Math.abs(d) > 1.5) { g.toStair = undefined; return }
    b.x = goal
    g.stair = { stair, at: up ? 0 : 1 }
    g.toStair = undefined
    g.air = false
    return
  }
  b.x += Math.sign(d) * Math.min(Math.abs(d), WALK * DT)
  g.facing = d > 0 ? 1 : -1
}

function stepStair(g: Game, input: Controls) {
  const b = g.body
  const on = g.stair!
  const st = on.stair
  const length = Math.abs(st.top.x - st.bottom.x)
  if (input.attack && g.whip <= 0) startWhip(g)
  if ((input.sub || (input.up && input.attack)) && g.whip <= 0) throwSub(g)
  if (g.whip <= 0) {
    // Up the stair with up or toward its top; down with down or toward its foot.
    let way = 0
    if (input.up || input.x === st.rise) way = 1
    else if (input.down || input.x === -st.rise) way = -1
    if (way) {
      on.at += (way * STAIR_SPEED * DT) / length
      g.facing = (way > 0 ? st.rise : -st.rise) as 1 | -1
      g.body.vx = 1
    } else g.body.vx = 0
  }
  on.at = Math.max(0, Math.min(1, on.at))
  b.x = st.bottom.x + (st.top.x - st.bottom.x) * on.at
  b.y = st.bottom.y + (st.top.y - st.bottom.y) * on.at
  b.vy = 0
  if ((on.at >= 1 && (input.up || input.x === st.rise)) || (on.at <= 0 && (input.down || input.x === -st.rise))) {
    g.stair = undefined
    b.ground = true
  }
  afterMove(g)
}

function afterMove(g: Game) {
  const b = g.body
  const sec = section(g)
  // Into the pit: gone.
  if (b.y - b.h > g.tiles.length * TILE) return die(g, true)
  const col = Math.floor(b.x / TILE)
  const row = Math.floor((b.y - 8) / TILE)
  if (tileAt(g, col, row) === 'x') return nextSection(g)
  // The master's room shuts once entered.
  if (sec.arena !== undefined && !g.arena && b.x > sec.arena * TILE + 40) {
    g.arena = true
    const spot = sec.tiles.findIndex(line => line.includes('Y'))
    const col2 = sec.tiles[spot]!.indexOf('Y')
    const boss = addFoe(g, sec.boss!, col2 * TILE + 8, (spot + 1) * TILE, true)
    if (sec.boss === 'bat') { boss.mode = 'sleep'; boss.y = TILE + boss.h + 2 }
    g.bossHp = { hp: boss.hp, max: boss.max }
    g.sounds.push('boss')
  }
  if (g.arena && sec.arena !== undefined) b.x = Math.max(sec.arena * TILE + b.hw + 2, Math.min((sec.arena + 16) * TILE - b.hw - 2, b.x))
}

function nextSection(g: Game) {
  g.save.section++
  g.save.hp = Math.min(MAX_HP, g.save.hp)
  loadSection(g)
  g.dirty = true
  g.sounds.push('door')
}

function startWhip(g: Game) {
  g.whip = 0.36
  g.whipHits = new Set()
  g.sounds.push('whip')
}

/** Where the whip reaches while it is out: nothing while it is drawn back. */
export function whipBox(g: Game) {
  if (g.whip > 0.24 || g.whip <= 0.06) return undefined
  const b = g.body
  const length = g.save.whip >= 2 ? 58 : 42
  const y = g.crouch ? b.y - 12 : b.y - 21
  return { x: b.x + g.facing * (8 + length / 2), y, hw: length / 2, hh: 5, length }
}

function whipHits(g: Game) {
  const box = whipBox(g)
  if (!box) return
  const damage = g.save.whip >= 3 ? 2 : 1
  for (const foe of g.foes) {
    if (foe.hp <= 0 || g.whipHits.has(foe.id)) continue
    const s = statsOf(foe)
    if (Math.abs(foe.x - box.x) > box.hw + s.hw || box.y < foe.y - s.h - box.hh || box.y > foe.y + box.hh) continue
    g.whipHits.add(foe.id)
    hitFoe(g, foe, damage)
  }
  // Candles.
  for (let row = Math.floor((box.y - box.hh) / TILE); row <= Math.floor((box.y + box.hh) / TILE); row++) {
    for (let col = Math.floor((box.x - box.hw) / TILE); col <= Math.floor((box.x + box.hw) / TILE); col++) {
      const char = tileAt(g, col, row)
      if (!'cG$MKAVW'.includes(char)) continue
      g.tiles[row]![col] = '.'
      g.effects.push({ x: col * TILE + 8, y: row * TILE + 8, kind: 'flare', t: 0 })
      const kind = ({ c: 'heart', G: 'bigheart', $: 'money', M: 'meat', K: 'dagger', A: 'axe', V: 'holy', W: 'whip' } as const)[char as 'c']
      g.drops.push({ x: col * TILE + 8, y: row * TILE + 8, vy: -60, kind, life: 7 })
      g.sounds.push('hit')
    }
  }
  // Bones and fire can be struck down.
  for (const shot of g.shots) {
    if (shot.mine || shot.kind === 'flame') continue
    if (Math.abs(shot.x - box.x) < box.hw + 3 && Math.abs(shot.y - box.y) < box.hh + 4) {
      shot.life = 0
      g.effects.push({ x: shot.x, y: shot.y, kind: 'spark', t: 0 })
    }
  }
}

function throwSub(g: Game) {
  const s = g.save
  if (!s.sub || s.hearts < 1 || g.shots.some(shot => shot.mine && shot.kind !== 'flame')) return
  s.hearts--
  const b = g.body
  const y = g.crouch ? b.y - 12 : b.y - 20
  const base = { life: 2, mine: true, spin: 0, hits: new Set<number>() }
  if (s.sub === 'dagger') g.shots.push({ ...base, x: b.x + g.facing * 8, y, vx: g.facing * 240, vy: 0, kind: 'dagger', life: 1.2 })
  if (s.sub === 'axe') g.shots.push({ ...base, x: b.x, y: y - 4, vx: g.facing * 100, vy: -330, kind: 'axe' })
  if (s.sub === 'holy') g.shots.push({ ...base, x: b.x + g.facing * 6, y, vx: g.facing * 110, vy: -120, kind: 'holy' })
  g.whip = 0.2
  g.sounds.push('swing')
}

// ── Hurting ─────────────────────────────────────────────────────────────────

function hurt(g: Game, amount: number, fromX: number) {
  if (g.hurt > 0 || g.phase !== 'play') return
  const s = g.save
  s.hp -= Math.max(1, Math.round(amount * RULES[g.level].hurt))
  g.hurt = 1.4
  g.sounds.push('hurt')
  if (s.hp <= 0) return die(g, false)
  // Struck, the hunter flies back — off a ledge, maybe — except on the stairs.
  if (!g.stair && RULES[g.level].knock) {
    const away = g.body.x < fromX ? -1 : 1
    g.facing = (-away) as 1 | -1
    g.body.vx = away * 80
    g.body.vy = -200
    g.knock = true
    g.air = false
    g.whip = 0
    g.toStair = undefined
  }
}

function die(g: Game, fell: boolean) {
  if (g.phase !== 'play') return
  g.save.hp = 0
  g.phase = 'dead'
  g.phaseT = 0
  g.sounds.push(fell ? 'fall' : 'hurt')
}

function afterDeath(g: Game) {
  const s = g.save
  s.deaths++
  s.lives--
  if (s.lives < 0) {
    g.phase = 'over'
    g.phaseT = 0
    return
  }
  s.hp = MAX_HP
  loadSection(g)
  g.phase = 'play'
  g.phaseT = 0
  g.dirty = true
}

/** After a game over: once more from the start of this stage, with the score back to nothing. */
export function continueGame(g: Game) {
  const s = g.save
  s.lives = RULES[g.level].lives
  s.score = 0
  s.hp = MAX_HP
  s.section = 0
  s.hearts = 5
  s.whip = Math.min(s.whip, 2)
  loadSection(g)
  g.phase = 'card'
  g.card = { key: `stages.${STAGES[s.stage]!.key}`, then: 'play' }
  g.phaseT = 0
  g.dirty = true
}

// ── Foes ────────────────────────────────────────────────────────────────────

function hitFoe(g: Game, foe: Foe, damage: number) {
  if (foe.hurt > 0 || foe.hp <= 0) return
  // The Duke takes a blow only to the head, while he stands visible.
  if (foe.kind === 'duke' && foe.mode !== 'stand') return
  foe.hp -= damage
  foe.hurt = foe.boss ? 0.35 : 0.2
  g.sounds.push('hit')
  g.effects.push({ x: foe.x, y: foe.y - statsOf(foe).h / 2, kind: 'spark', t: 0 })
  if (foe.boss) g.bossHp = { hp: Math.max(0, foe.hp), max: foe.max }
  if (foe.hp > 0) return
  g.save.score += statsOf(foe).points
  g.effects.push({ x: foe.x, y: foe.y - statsOf(foe).h / 2, kind: 'smoke', t: 0 })
  g.sounds.push('kill')
  if (foe.boss) bossDown(g, foe)
}

function bossDown(g: Game, foe: Foe) {
  if (foe.kind === 'duke') {
    // He rises again as a beast.
    const beast = addFoe(g, 'beast', foe.x, (VIEW_ROWS - 1) * TILE, true)
    beast.mode = 'rise'
    g.bossHp = { hp: beast.hp, max: beast.max }
    g.shake = 0.8
    g.sounds.push('boss')
    g.card = { key: 'beast', then: 'play' }
    g.phase = 'card'
    g.phaseT = 0
    return
  }
  g.shake = 0.6
  g.shots = g.shots.filter(shot => shot.mine)
  g.foes = g.foes.filter(other => other === foe)
  g.drops.push({ x: Math.max(section(g).arena! * TILE + 40, Math.min((section(g).arena! + 16) * TILE - 40, foe.x)), y: foe.y - 20, vy: -100, kind: 'orb', life: Infinity })
  g.sounds.push('boom')
}

function stepGenerators(g: Game) {
  const b = g.body
  for (const gen of g.generators) {
    const x = gen.col * TILE + 8
    if (Math.abs(x - b.x) > 160) continue
    gen.t += DT
    if (gen.kind === 'zombie' && gen.t > 2.2 && g.foes.filter(f => f.kind === 'zombie').length < 3) {
      gen.t = 0
      // From the ground, at the edge of sight, walking in.
      const side = g.random() < 0.5 ? -1 : 1
      const zx = Math.max(16, Math.min(g.tiles[0]!.length * TILE - 16, b.x + side * (70 + g.random() * 40)))
      const col = Math.floor(zx / TILE)
      let row = Math.floor(b.y / TILE)
      while (row < g.tiles.length && !solid(g, col, row)) row++
      if (row >= g.tiles.length || solid(g, col, row - 1)) continue
      const zombie = addFoe(g, 'zombie', zx, row * TILE)
      zombie.dir = zx < b.x ? 1 : -1
      zombie.mode = 'rise'
    }
    if (gen.kind === 'wisp' && gen.t > 2.8 && g.foes.filter(f => f.kind === 'wisp').length < 2) {
      gen.t = 0
      const side = g.random() < 0.5 ? -1 : 1
      const wisp = addFoe(g, 'wisp', g.cam.x + (side > 0 ? VIEW_W + 8 : -8), b.y - 18)
      wisp.dir = (-side) as 1 | -1
      wisp.homeY = b.y - 22
    }
  }
}

function stepFoes(g: Game) {
  const b = g.body
  const isSolid = (c: number, r: number) => solid(g, c, r)
  for (const foe of g.foes) {
    if (foe.hp <= 0) continue
    foe.t += DT
    if (foe.hurt > 0) foe.hurt -= DT
    MOVES[foe.kind](g, foe, isSolid)
    const s = statsOf(foe)
    if (foe.mode === 'rise' && foe.kind === 'zombie') continue
    const top = b.y - b.h
    if (Math.abs(foe.x - b.x) < s.hw + b.hw - 1 && foe.y - s.h < b.y - 1 && foe.y > top + 1 && !(foe.kind === 'duke' && foe.mode === 'gone')) hurt(g, s.hit, foe.x)
    // Gone off the edges of the keep.
    if (!foe.boss && (foe.x < g.cam.x - 120 || foe.x > g.cam.x + VIEW_W + 120 || foe.y > g.tiles.length * TILE + 40)) foe.hp = 0
  }
  g.foes = g.foes.filter(foe => foe.hp > 0 || (foe.boss && foe.kind !== 'beast' && foe.kind !== 'duke'))
  // The masters' fallen bodies only linger for the orb; drop them now.
  g.foes = g.foes.filter(foe => foe.hp > 0)
}

type Move = (g: Game, foe: Foe, isSolid: (c: number, r: number) => boolean) => void

function fall(foe: Foe, isSolid: (c: number, r: number) => boolean) {
  foe.vy = Math.min(420, foe.vy + GRAVITY * DT)
  moveBody(foe, DT, isSolid)
}

const toward = (g: Game, foe: Foe): 1 | -1 => (g.body.x < foe.x ? -1 : 1)

const MOVES: Record<FoeKind, Move> = {
  zombie(_g, foe, isSolid) {
    if (foe.mode === 'rise') {
      if (foe.t > 0.6) { foe.mode = 'walk'; foe.t = 0 }
      return
    }
    foe.vx = foe.dir * 32
    fall(foe, isSolid)
    if (foe.wall) foe.hp = 0
  },
  bat(g, foe) {
    if (foe.boss) return bossBat(g, foe)
    const b = g.body
    if (foe.mode === 'idle') {
      if (Math.abs(b.x - foe.x) < 90 && b.y > foe.y - 10) { foe.mode = 'fly'; foe.dir = toward(g, foe); foe.homeY = b.y - 16; foe.t = 0 }
      return
    }
    foe.x += foe.dir * 75 * DT
    foe.y += (foe.homeY + Math.sin(foe.t * 6) * 12 - foe.y) * 0.08
  },
  skeleton(g, foe, isSolid) {
    const d = g.body.x - foe.x
    foe.dir = d < 0 ? -1 : 1
    // Keep at a bone's throw: back off when close, come on when far.
    const want = Math.abs(d) < 60 ? -foe.dir : Math.abs(d) > 110 ? foe.dir : Math.sin(foe.t * 2) > 0 ? 1 : -1
    foe.vx = want * 30
    if (Math.abs(foe.x + foe.vx * DT - foe.homeX) > 50) foe.vx = 0
    const ahead = Math.floor((foe.x + Math.sign(foe.vx) * 8) / TILE)
    if (foe.vx && !isSolid(ahead, Math.floor((foe.y + 2) / TILE))) foe.vx = 0
    fall(foe, isSolid)
    if (foe.t > 2 && Math.abs(d) < 200) {
      foe.t = 0
      g.shots.push({ x: foe.x, y: foe.y - 26, vx: foe.dir * (50 + Math.abs(d) * 0.35), vy: -260, kind: 'bone', life: 3, mine: false, spin: 0, hits: new Set() })
    }
  },
  knight(g, foe, isSolid) {
    if (foe.mode === 'idle') { foe.mode = 'walk'; foe.dir = toward(g, foe) }
    foe.vx = foe.dir * 22
    const ahead = Math.floor((foe.x + foe.dir * 10) / TILE)
    if (!isSolid(ahead, Math.floor((foe.y + 2) / TILE)) || Math.abs(foe.x - foe.homeX) > 64) foe.dir = (-foe.dir) as 1 | -1
    fall(foe, isSolid)
    if (foe.wall) foe.dir = (-foe.dir) as 1 | -1
  },
  wisp(_g, foe) {
    foe.x += foe.dir * 60 * DT
    foe.y = foe.homeY + Math.sin(foe.t * 4) * 26
  },
  colossus(g, foe, isSolid) {
    const angry = foe.hp <= foe.max / 2
    foe.dir = toward(g, foe)
    if (foe.mode === 'idle' || foe.mode === 'walk') {
      foe.mode = 'walk'
      foe.vx = foe.dir * (angry ? 30 : 20)
      if (foe.t > (angry ? 1.8 : 2.5)) { foe.mode = 'throw'; foe.t = 0 }
    } else if (foe.mode === 'throw') {
      foe.vx = 0
      if (foe.t > 0.5) {
        for (let i = 0; i < (angry ? 4 : 3); i++) {
          g.shots.push({ x: foe.x, y: foe.y - 44, vx: foe.dir * (60 + i * 35), vy: -300 + i * 20, kind: 'bone', life: 3, mine: false, spin: 0, hits: new Set() })
        }
        g.sounds.push('swing')
        foe.mode = angry && g.random() < 0.5 ? 'charge' : 'walk'
        foe.t = 0
      }
    } else if (foe.mode === 'charge') {
      foe.vx = foe.dir * 110
      if (foe.t > 0.9 || foe.wall) { foe.mode = 'walk'; foe.t = 0; g.shake = 0.3 }
    }
    fall(foe, isSolid)
  },
  reaper(g, foe) {
    const arena = section(g).arena! * TILE
    const angry = foe.hp <= foe.max / 2
    if (foe.mode === 'idle' || foe.mode === 'float') {
      foe.mode = 'float'
      const goalX = arena + 128 + Math.sin(foe.t * 0.8 + foe.seed * 6) * 90
      const goalY = 64 + Math.sin(foe.t * 1.7) * 20
      foe.x += (goalX - foe.x) * 0.03
      foe.y += (goalY + 30 - foe.y) * 0.05
      if (foe.t > (angry ? 1.4 : 2)) { foe.mode = 'cast'; foe.t = 0 }
    } else if (foe.mode === 'cast' && foe.t > 0.4) {
      const n = angry ? 3 : 2
      for (let i = 0; i < n; i++) {
        const a = Math.atan2(g.body.y - 18 - (foe.y - 20), g.body.x - foe.x) + (i - (n - 1) / 2) * 0.5
        g.shots.push({ x: foe.x, y: foe.y - 20, vx: Math.cos(a) * 90, vy: Math.sin(a) * 90, kind: 'sickle', life: 4, mine: false, spin: 0, hits: new Set() })
      }
      g.sounds.push('swing')
      foe.mode = 'float'
      foe.t = 0
    }
  },
  duke(g, foe) {
    const arena = section(g).arena! * TILE
    const floor = (VIEW_ROWS - 1) * TILE
    if (foe.mode === 'idle' || foe.mode === 'gone') {
      foe.mode = 'gone'
      if (foe.t > 0.9) {
        // Back in sight at one of four places, never on top of the hunter.
        const spots = [arena + 40, arena + 96, arena + 160, arena + 216].filter(x => Math.abs(x - g.body.x) > 48)
        foe.x = spots[Math.floor(g.random() * spots.length)]!
        foe.y = floor
        foe.dir = toward(g, foe)
        foe.mode = 'stand'
        foe.t = 0
      }
    } else if (foe.mode === 'stand') {
      if (Math.abs(foe.t - 0.8) < DT / 2) {
        for (const v of [-50, 0, 50]) g.shots.push({ x: foe.x + foe.dir * 8, y: foe.y - 20, vx: foe.dir * 120, vy: v, kind: 'fire', life: 3, mine: false, spin: 0, hits: new Set() })
        g.sounds.push('fire')
      }
      if (foe.t > 1.8) { foe.mode = 'gone'; foe.t = 0; g.effects.push({ x: foe.x, y: foe.y - 16, kind: 'smoke', t: 0 }) }
    }
  },
  beast(g, foe, isSolid) {
    if (foe.mode === 'rise') {
      if (foe.t > 1) { foe.mode = 'wait'; foe.t = 0 }
      return
    }
    if (foe.mode === 'wait' && foe.ground && foe.t > 0.9) {
      foe.dir = toward(g, foe)
      const distance = Math.min(150, Math.abs(g.body.x - foe.x) + 20)
      foe.vy = -380
      foe.vx = foe.dir * distance / 0.85
      foe.mode = 'leap'
      foe.t = 0
    } else if (foe.mode === 'leap' && foe.ground && foe.t > 0.1) {
      foe.vx = 0
      foe.mode = 'wait'
      foe.t = 0
      g.shake = 0.25
      g.sounds.push('boom')
      for (const d of [-1, 1]) g.shots.push({ x: foe.x + d * 16, y: foe.y - 8, vx: d * 110, vy: 0, kind: 'fire', life: 2, mine: false, spin: 0, hits: new Set() })
    }
    fall(foe, isSolid)
    const arena = section(g).arena! * TILE
    foe.x = Math.max(arena + 24, Math.min(arena + VIEW_W - 24, foe.x))
  },
}

function bossBat(g: Game, foe: Foe) {
  const arena = section(g).arena! * TILE
  const angry = foe.hp <= foe.max / 2
  if (foe.mode === 'sleep') {
    if (foe.t > 1.2) { foe.mode = 'hover'; foe.t = 0 }
    return
  }
  if (foe.mode === 'hover') {
    const goal = { x: arena + 40 + foe.seed * 176, y: 40 + foe.seed * 30 }
    foe.x += (goal.x - foe.x) * 0.04
    foe.y += (goal.y + 16 - foe.y) * 0.04
    if (angry && Math.abs(foe.t - 0.9) < DT / 2) {
      const a = Math.atan2(g.body.y - 16 - foe.y, g.body.x - foe.x)
      g.shots.push({ x: foe.x, y: foe.y - 8, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110, kind: 'fire', life: 3, mine: false, spin: 0, hits: new Set() })
      g.sounds.push('fire')
    }
    if (foe.t > 1.6) {
      foe.mode = 'swoop'
      foe.t = 0
      foe.homeX = g.body.x
      foe.homeY = g.body.y - 10
      foe.vx = foe.x
      foe.vy = foe.y
    }
    return
  }
  // A swoop: down through where the hunter stood, and up the other side.
  const k = Math.min(1, foe.t / (angry ? 1 : 1.3))
  const endX = foe.homeX + (foe.homeX - foe.vx)
  foe.x = foe.vx + (endX - foe.vx) * k
  foe.y = foe.vy + (foe.homeY - foe.vy) * Math.sin(k * Math.PI)
  foe.x = Math.max(arena + 16, Math.min(arena + VIEW_W - 16, foe.x))
  if (k >= 1) { foe.mode = 'hover'; foe.t = 0; foe.seed = g.random() }
}

// ── Shots and drops ─────────────────────────────────────────────────────────

function stepShots(g: Game) {
  const b = g.body
  const added: Shot[] = []
  for (const shot of g.shots) {
    shot.life -= DT
    shot.spin += DT
    if (shot.kind === 'bone' || shot.kind === 'axe' || shot.kind === 'holy') shot.vy += GRAVITY * 0.9 * DT
    if (shot.kind === 'sickle') {
      // It curves round after the hunter.
      const a = Math.atan2(b.y - 18 - shot.y, b.x - shot.x)
      shot.vx += Math.cos(a) * 70 * DT
      shot.vy += Math.sin(a) * 70 * DT
    }
    shot.x += shot.vx * DT
    shot.y += shot.vy * DT
    const col = Math.floor(shot.x / TILE)
    const row = Math.floor(shot.y / TILE)
    if (shot.kind === 'holy' && (solid(g, col, row) || solid(g, col, Math.floor((shot.y + 3) / TILE)))) {
      // Breaks and burns along the floor.
      shot.life = 0
      added.push({ x: shot.x, y: Math.floor((shot.y + 3) / TILE) * TILE, vx: 0, vy: 0, kind: 'flame', life: 1.3, mine: true, spin: 0, hits: new Set() })
      g.sounds.push('fire')
      continue
    }
    if ((shot.kind === 'dagger' || shot.kind === 'fire') && solid(g, col, row)) { shot.life = 0; continue }
    if (shot.mine) {
      for (const foe of g.foes) {
        if (foe.hp <= 0) continue
        const s = statsOf(foe)
        if (Math.abs(foe.x - shot.x) > s.hw + 5 || shot.y < foe.y - s.h - 5 || shot.y > foe.y + 4) continue
        if (shot.kind === 'flame') {
          if (shot.spin > 0.2) { shot.spin = 0; shot.hits.clear() }
          if (shot.hits.has(foe.id)) continue
        } else if (shot.hits.has(foe.id)) continue
        shot.hits.add(foe.id)
        hitFoe(g, foe, shot.kind === 'axe' ? 3 : shot.kind === 'dagger' ? 2 : 1)
        if (shot.kind === 'dagger') { shot.life = 0; break }
      }
    } else if (Math.abs(shot.x - b.x) < b.hw + 3 && shot.y > b.y - b.h && shot.y < b.y) {
      hurt(g, shot.kind === 'fire' ? 3 : 2, shot.x)
      shot.life = 0
    }
    if (shot.y > g.tiles.length * TILE + 32 || shot.x < g.cam.x - 64 || shot.x > g.cam.x + VIEW_W + 64) shot.life = 0
  }
  g.shots = [...g.shots.filter(shot => shot.life > 0), ...added]
}

function stepDrops(g: Game) {
  const b = g.body
  const s = g.save
  for (const drop of g.drops) {
    drop.life -= DT
    // Falls to the floor below its candle.
    drop.vy = Math.min(180, drop.vy + 500 * DT)
    const ny = drop.y + drop.vy * DT
    if (!solid(g, Math.floor(drop.x / TILE), Math.floor((ny + 6) / TILE))) drop.y = ny
    else drop.vy = 0
    if (Math.abs(drop.x - b.x) > 11 || drop.y < b.y - b.h - 8 || drop.y > b.y + 6) continue
    drop.life = 0
    switch (drop.kind) {
      case 'heart': s.hearts = Math.min(99, s.hearts + 1); g.sounds.push('heart'); break
      case 'bigheart': s.hearts = Math.min(99, s.hearts + 5); g.sounds.push('heart'); break
      case 'money': s.score += 1000; g.sounds.push('coin'); break
      case 'meat': s.hp = MAX_HP; g.sounds.push('heart'); break
      case 'whip': s.whip = Math.min(3, s.whip + 1); g.sounds.push('item'); g.shake = 0.15; break
      case 'orb': stageClear(g); break
      default: s.sub = drop.kind; g.sounds.push('item')
    }
  }
  g.drops = g.drops.filter(drop => drop.life > 0)
}

function stageClear(g: Game) {
  g.phase = 'clear'
  g.phaseT = 0
  g.sounds.push('item')
  g.save.hp = MAX_HP
}

/** The tally after a master: hearts left become points, then the next stage's card. */
function stepClear(g: Game) {
  const s = g.save
  if (g.phaseT > 1 && s.hearts > 0 && Math.floor(g.phaseT * 20) !== Math.floor((g.phaseT - DT) * 20)) {
    s.hearts--
    s.score += 100
    g.sounds.push('coin')
  }
  if (g.phaseT > 1 && s.hearts === 0 && g.phaseT > 2.5) {
    s.hearts = 5
    if (s.stage + 1 >= STAGES.length) {
      s.score += s.lives * 5000
      g.card = { key: 'ending', then: 'won' }
      g.phase = 'card'
      g.phaseT = 0
      g.dirty = true
      return
    }
    s.stage++
    s.section = 0
    loadSection(g)
    g.card = { key: `stages.${STAGES[s.stage]!.key}`, then: 'play' }
    g.phase = 'card'
    g.phaseT = 0
    g.dirty = true
  }
}
