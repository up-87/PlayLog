import { Random } from '../random'
import { available, bestBench, bestEleven, ratingAt, slotsOf, strengthOf, type Comp, type Formation, type Mentality, type Player, type Pos, type Strength } from './model'

/*
 * A match, played minute by minute so that it can be watched: each minute the sides' lines decide
 * who has the ball, and now and then something happens (a shot, a foul, a goal), with the player it
 * happens to. Players tire as they run; the manager may change the mentality and bring players on.
 */

export type Side = 0 | 1
export type MatchEventKind =
  | 'kickoff' | 'half' | 'end' | 'goal' | 'penGoal' | 'penMiss' | 'save' | 'miss' | 'post' | 'block' | 'bigSave'
  | 'yellow' | 'secondYellow' | 'red' | 'injury' | 'sub'

export type MatchEvent = {
  minute: number
  extra: number
  side: Side
  kind: MatchEventKind
  player?: number
  /** The one who laid it on, came on, or was fouled. */
  other?: number
  /** Which of the texts tells it, so that the same thing reads differently. */
  variant: number
  score: [number, number]
}

export type MatchSide = {
  club: number
  formation: Formation
  slots: Pos[]
  mentality: Mentality
  familiarity: number
  /** The players on the pitch by place; 0 where one was sent off. */
  on: number[]
  bench: number[]
  subsLeft: number
  home: boolean
  /** Played by the computer: it changes players by itself. */
  auto: boolean
}

export type MatchState = {
  sides: [MatchSide, MatchSide]
  minute: number
  extra: number
  stoppage: [number, number]
  phase: 'first' | 'break' | 'second' | 'over'
  score: [number, number]
  events: MatchEvent[]
  /** Where the ball is, 0–100 from the home goal to the away goal, and across. */
  ball: { x: number; y: number }
  possession: [number, number]
  /** Who had the ball this minute: for the pitch drawn from above. */
  holder?: Side
  shots: [number, number]
  /** Who got hurt, by id: the weeks follow after the match. */
  hurt: number[]
  /** Everyone who played, for the ratings and appearances. */
  played: Set<number>
  /** Goals and assists, saves and cards, by id, for the ratings. */
  marks: Map<number, number>
}

export const SUBS = 5
const INCIDENT = 0.3

export type Lookup = (id: number) => Player | undefined

/** A side as it starts: the given eleven and bench, or the best ones. */
export function makeSide(club: number, squad: readonly Player[], home: boolean, plan?: { formation: Formation; mentality: Mentality; eleven: number[]; bench: number[]; familiarity: number }, comp: Comp = 'league'): MatchSide {
  const formation = plan?.formation ?? '4-4-2'
  const fit = (ids: number[]) => ids.filter((id) => squad.some((player) => player.id === id && available(player, comp)))
  const eleven = plan ? plan.eleven.map((id) => (fit([id]).length ? id : 0)) : bestEleven(squad, formation, comp)
  // A place left empty (a player hurt or banned since) is filled from the squad.
  const filled = eleven.some((id) => !id) ? fillGaps(eleven, squad, formation, comp) : eleven
  const bench = plan ? fit(plan.bench).filter((id) => !filled.includes(id)) : bestBench(squad, filled, comp)
  return { club, formation, slots: slotsOf(formation), mentality: plan?.mentality ?? 1, familiarity: plan?.familiarity ?? 80, on: filled, bench: bench.slice(0, 7), subsLeft: SUBS, home, auto: !plan }
}

function fillGaps(eleven: number[], squad: readonly Player[], formation: Formation, comp: Comp): number[] {
  const best = bestEleven(squad.filter((player) => !eleven.includes(player.id)), formation, comp)
  return eleven.map((id, index) => id || best[index] || 0)
}

export function startMatch(home: MatchSide, away: MatchSide, random: Random): MatchState {
  return {
    sides: [home, away], minute: 0, extra: 0, stoppage: [random.between(1, 3), random.between(2, 5)], phase: 'first', score: [0, 0],
    events: [{ minute: 0, extra: 0, side: 0, kind: 'kickoff', variant: random.int(3), score: [0, 0] }],
    ball: { x: 50, y: 50 }, possession: [0, 0], shots: [0, 0], hurt: [], played: new Set([...home.on, ...away.on].filter(Boolean)), marks: new Map(),
  }
}

export function sideStrength(side: MatchSide, find: Lookup): Strength {
  return strengthOf(side.on.map((id) => (id ? find(id) : undefined)), side.slots, side.mentality, side.familiarity, side.home)
}

const mark = (state: MatchState, id: number | undefined, value: number) => { if (id) state.marks.set(id, (state.marks.get(id) ?? 0) + value) }

/** Picks a player of [side] by weight; undefined if none is on. */
function pickBy(side: MatchSide, find: Lookup, random: Random, weight: (player: Player, pos: Pos) => number, except?: number): Player | undefined {
  const pool = side.on.flatMap((id, index) => {
    const player = id && id !== except ? find(id) : undefined
    return player ? [{ player, w: Math.max(0.01, weight(player, side.slots[index]!)) }] : []
  })
  let roll = random.next() * pool.reduce((sum, entry) => sum + entry.w, 0)
  for (const entry of pool) if ((roll -= entry.w) <= 0) return entry.player
  return pool.at(-1)?.player
}

const SHOOT: Record<Pos, number> = { GK: 0, DF: 0.6, MF: 2.2, FW: 5 }
const PASS: Record<Pos, number> = { GK: 0.05, DF: 0.7, MF: 3, FW: 1.6 }
const FOUL: Record<Pos, number> = { GK: 0.1, DF: 3, MF: 2, FW: 0.7 }

/** The clock as it is shown: 45+2 in added time. */
export const clockOf = (state: Pick<MatchState, 'minute' | 'extra'>) => (state.extra ? `${state.minute}+${state.extra}` : `${state.minute}`)

/** One minute of play; [injuries] scales how often players get hurt. Returns the events it brought. */
export function stepMinute(state: MatchState, find: Lookup, random: Random, injuries = 1): MatchEvent[] {
  if (state.phase === 'over') return []
  const before = state.events.length
  const add = (event: Omit<MatchEvent, 'minute' | 'extra' | 'score' | 'variant'> & { variant?: number }) =>
    state.events.push({ minute: state.minute, extra: state.extra, score: [...state.score], variant: random.int(3), ...event })
  if (state.phase === 'break') {
    state.phase = 'second'
    state.minute = 45
    state.extra = 0
  }
  // The clock: 45 minutes and added time, the break, 45 more and added time.
  const half = state.phase === 'first' ? 0 : 1
  const end = half === 0 ? 45 : 90
  if (state.minute < end) state.minute++
  else if (state.extra < state.stoppage[half]!) state.extra++
  else {
    if (half === 0) {
      state.phase = 'break'
      add({ side: 0, kind: 'half' })
    } else {
      state.phase = 'over'
      add({ side: 0, kind: 'end' })
    }
    return state.events.slice(before)
  }

  // Everyone on the pitch tires; some get hurt.
  for (const side of state.sides) {
    side.on.forEach((id) => {
      const player = id ? find(id) : undefined
      if (!player) return
      player.fit = Math.max(0, player.fit - (0.1 + (100 - player.st[4]!) / 600) * (side.mentality === 2 ? 1.12 : side.mentality === 0 ? 0.92 : 1))
      const risk = 0.00011 * injuries * (1.7 - player.fit / 100) * (player.trait === 'glass' ? 2.5 : 1)
      if (random.next() < risk && !state.hurt.includes(player.id)) {
        state.hurt.push(player.id)
        add({ side: state.sides.indexOf(side) as Side, kind: 'injury', player: player.id })
      }
    })
  }
  // A hurt player goes off: changed if the side can, else his side plays one short.
  for (const [index, side] of state.sides.entries()) {
    for (const id of side.on) {
      if (!id || !state.hurt.includes(id)) continue
      const replacement = side.subsLeft > 0 ? bestFor(side, side.on.indexOf(id), find) : undefined
      if (replacement) substitute(state, index as Side, id, replacement, random)
      else side.on[side.on.indexOf(id)] = 0
    }
  }
  for (const [index, side] of state.sides.entries()) if (side.auto) autoChanges(state, index as Side, find, random)

  const strength = state.sides.map((side) => sideStrength(side, find)) as [Strength, Strength]
  const [home, away] = strength
  const share = Math.pow(home.mid, 1.6) / (Math.pow(home.mid, 1.6) + Math.pow(away.mid, 1.6))
  const side: Side = random.next() < share ? 0 : 1
  state.possession[side]++
  state.holder = side
  const other: Side = side === 0 ? 1 : 0
  const towards = (depth: number) => (side === 0 ? 50 + depth / 2 : 50 - depth / 2)
  state.ball = { x: state.ball.x * 0.5 + towards(random.between(10, 60)) * 0.5, y: random.between(15, 85) }

  if (random.next() >= INCIDENT) return state.events.slice(before)
  const attack = state.sides[side]
  const defence = state.sides[other]
  const roll = random.next()
  if (roll < 0.74) {
    // A shot.
    state.shots[side]++
    const shooter = pickBy(attack, find, random, (player, pos) => SHOOT[pos] * player.st[3]!)
    const assist = random.next() < 0.7 ? pickBy(attack, find, random, (player, pos) => PASS[pos] * player.st[2]!, shooter?.id) : undefined
    const keeper = defence.on[0] ? find(defence.on[0]) : undefined
    const keeping = keeper ? ratingAt(keeper, 'GK') * (0.7 + 0.3 * keeper.fit / 100) : 15
    const big = random.next() < 0.15
    const shot = shooter ? ratingAt(shooter, 'FW') * (0.7 + 0.3 * shooter.fit / 100) : 30
    const chance = Math.min(0.45, Math.max(0.02, 0.08 * Math.pow(strength[side].att / strength[other].def, 1.4) * Math.pow(shot / keeping, 0.6) * (big ? 2.3 : 1)))
    state.ball = { x: side === 0 ? 93 : 7, y: random.between(35, 65) }
    if (random.next() < chance) {
      state.score[side]++
      mark(state, shooter?.id, 10)
      mark(state, assist?.id, 5)
      if (keeper) mark(state, keeper.id, -3)
      // The text that names who laid it on only where someone did.
      add({ side, kind: 'goal', player: shooter?.id, other: assist?.id, variant: assist ? random.int(3) : random.pick([0, 2]) })
    } else {
      const outcome = random.next()
      if (outcome < 0.42) {
        if (keeper) mark(state, keeper.id, big ? 3 : 1)
        add({ side, kind: big ? 'bigSave' : 'save', player: shooter?.id, other: keeper?.id })
      } else if (outcome < 0.8) add({ side, kind: 'miss', player: shooter?.id })
      else if (outcome < 0.88) add({ side, kind: 'post', player: shooter?.id })
      else add({ side, kind: 'block', player: shooter?.id })
    }
  } else if (roll < 0.96) {
    // A foul by the defending side, maybe a card.
    const fouler = pickBy(defence, find, random, (_, pos) => FOUL[pos])
    if (!fouler) return state.events.slice(before)
    const card = random.next()
    if (card < 0.025) sendOff(state, other, fouler, 'red', add)
    else if (card < 0.36) {
      if (state.marks.has(-fouler.id)) sendOff(state, other, fouler, 'secondYellow', add)
      else {
        state.marks.set(-fouler.id, 1)
        mark(state, fouler.id, -2)
        add({ side: other, kind: 'yellow', player: fouler.id })
      }
    }
  } else {
    // A penalty.
    state.shots[side]++
    const taker = pickBy(attack, find, random, (player) => player.st[3]! * player.st[3]!)
    state.ball = { x: side === 0 ? 89 : 11, y: 50 }
    if (random.next() < 0.76) {
      state.score[side]++
      mark(state, taker?.id, 8)
      add({ side, kind: 'penGoal', player: taker?.id })
    } else {
      const keeper = defence.on[0]
      mark(state, keeper, 4)
      add({ side, kind: 'penMiss', player: taker?.id, other: keeper || undefined })
    }
  }
  return state.events.slice(before)
}

function sendOff(state: MatchState, side: Side, player: Player, kind: 'red' | 'secondYellow', add: (event: Omit<MatchEvent, 'minute' | 'extra' | 'score' | 'variant'>) => void) {
  const on = state.sides[side].on
  on[on.indexOf(player.id)] = 0
  state.marks.set(-player.id, 2)
  mark(state, player.id, -8)
  add({ side, kind, player: player.id })
}

/** The bench player who fits place [slot] best. */
function bestFor(side: MatchSide, slot: number, find: Lookup): number | undefined {
  const pos = side.slots[slot]!
  let best: Player | undefined
  for (const id of side.bench) {
    const player = find(id)
    if (player && (!best || ratingAt(player, pos) > ratingAt(best, pos))) best = player
  }
  return best?.id
}

/** The computer's changes: tired players make way from the hour on. */
function autoChanges(state: MatchState, index: Side, find: Lookup, random: Random) {
  const side = state.sides[index]
  if (side.subsLeft <= 0 || state.minute < 58 || state.extra || random.next() > 0.15) return
  let tired: { id: number; fit: number } | undefined
  for (const id of side.on) {
    const player = id ? find(id) : undefined
    if (player && player.pos !== 'GK' && player.fit < 70 && (!tired || player.fit < tired.fit)) tired = { id, fit: player.fit }
  }
  if (!tired) return
  const replacement = bestFor(side, side.on.indexOf(tired.id), find)
  if (replacement) substitute(state, index, tired.id, replacement, random)
}

/** [onId] comes on for [offId]; false if that cannot be done. */
export function substitute(state: MatchState, index: Side, offId: number, onId: number, random: Random): boolean {
  const side = state.sides[index]
  const slot = side.on.indexOf(offId)
  if (slot < 0 || side.subsLeft <= 0 || !side.bench.includes(onId) || state.phase === 'over') return false
  side.on[slot] = onId
  side.bench = side.bench.filter((id) => id !== onId)
  side.subsLeft--
  state.played.add(onId)
  state.events.push({ minute: state.minute, extra: state.extra, side: index, kind: 'sub', player: onId, other: offId, variant: random.int(3), score: [...state.score] })
  return true
}

/**
 * The side changes its shape during the match: the keeper stays in goal, the others take the new
 * places where they play best; a side short of players leaves the places furthest forward empty.
 * An unpractised change costs a little understanding.
 */
export function changeFormation(state: MatchState, index: Side, formation: Formation, find: Lookup): boolean {
  const side = state.sides[index]
  if (side.formation === formation || state.phase === 'over') return false
  const slots = slotsOf(formation)
  const keeper = side.on[0] ?? 0
  const field = side.on.slice(1).filter(Boolean)
  const on: number[] = [keeper, ...Array<number>(slots.length - 1).fill(0)]
  // Places in the order they matter: defenders first, forwards last, so a side down to ten loses a forward.
  const order = slots.map((pos, slot) => ({ pos, slot })).slice(1).sort((a, b) => POS_ORDER.indexOf(a.pos) - POS_ORDER.indexOf(b.pos))
  const left = new Set(field)
  for (const { pos, slot } of order) {
    let best: number | undefined
    let bestValue = -1
    for (const id of left) {
      const player = find(id)
      const value = player ? ratingAt(player, pos) : 0
      if (value > bestValue) { best = id; bestValue = value }
    }
    if (best === undefined) break
    on[slot] = best
    left.delete(best)
  }
  side.formation = formation
  side.slots = slots
  side.on = on
  side.familiarity = Math.max(40, side.familiarity - 6)
  return true
}
const POS_ORDER: readonly Pos[] = ['GK', 'DF', 'MF', 'FW']

/** A cup tie drawn after ninety minutes: five penalties each, then one by one. */
export function shootout(random: Random): [number, number] {
  const score: [number, number] = [0, 0]
  for (let round = 0; round < 5; round++) for (const side of [0, 1] as const) if (random.next() < 0.75) score[side]++
  while (score[0] === score[1]) {
    const a = random.next() < 0.75
    const b = random.next() < 0.75
    score[0] += Number(a)
    score[1] += Number(b)
  }
  return score
}

/** Each player's rating 1–10 after the match, from what he did and how his side fared. */
export function ratingsOf(state: MatchState, find: Lookup, random: Random): Map<number, number> {
  const ratings = new Map<number, number>()
  for (const id of state.played) {
    const index: Side = state.sides[0].on.includes(id) || state.events.some((event) => event.side === 0 && (event.player === id || event.other === id) && event.kind === 'sub') || state.sides[0].bench.includes(id) ? 0 : 1
    const side = sideOf(state, id) ?? index
    const player = find(id)
    if (!player) continue
    const diff = state.score[side] - state.score[side === 0 ? 1 : 0]
    const conceded = state.score[side === 0 ? 1 : 0]
    const back = player.pos === 'GK' || player.pos === 'DF' ? conceded * -0.25 + (conceded === 0 ? 0.5 : 0) : 0
    const value = 6 + random.between(-4, 4) / 10 + Math.sign(diff) * 0.4 + back + (state.marks.get(id) ?? 0) / 10
    ratings.set(id, Math.round(Math.max(3, Math.min(10, value)) * 10) / 10)
  }
  return ratings
}

/** Which side [id] played for. */
export function sideOf(state: MatchState, id: number): Side | undefined {
  for (const index of [0, 1] as const) {
    const side = state.sides[index]
    if (side.on.includes(id) || side.bench.includes(id)) return index
    if (state.events.some((event) => event.side === index && (event.player === id || event.other === id) && event.kind !== 'save' && event.kind !== 'bigSave' && event.kind !== 'penMiss')) return index
  }
  return undefined
}

/** A match between two sides the computer plays, at once: just the goals. */
export function quickMatch(home: Strength, away: Strength, random: Random): [number, number] {
  const goals = (attack: Strength, defence: Strength, base: number) => poisson(base * Math.pow(attack.att / defence.def, 2.1) * Math.pow(attack.mid / defence.mid, 0.8) * Math.pow(62 / defence.gk, 0.5), random)
  return [goals(home, away, 1.45), goals(away, home, 1.12)]
}

function poisson(mean: number, random: Random): number {
  const limit = Math.exp(-Math.min(6, mean))
  let count = 0
  let product = random.next()
  while (product > limit && count < 9) {
    count++
    product *= random.next()
  }
  return count
}

export const newRandom = (seed: string, salt: string) => new Random(seed, salt)
