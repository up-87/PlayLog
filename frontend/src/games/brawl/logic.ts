import { Random } from '../random'
import type { Level } from '../registry'

/**
 * Toybox Brawl: build a team of up to five toys from a shop, then watch it fight a rival's team on
 * its own. The two front toys hit each other at once until one falls, and the next steps up; toys
 * have tricks that fire at the start of a battle, when hurt, when they fall, when bought or at the
 * end of a shop turn. Three copies of a toy make it level 2, six level 3, and tricks grow with the
 * level. Win ten battles before your lives run out.
 */
export type Trigger = 'start' | 'hurt' | 'faint' | 'buy' | 'turn' | 'ahead'
export type ToyDef = { icon: string; tier: number; attack: number; hp: number; trigger?: Trigger; /** The trick's base size, times the level. */ n?: number }

export const TOYS = {
  teddy: { icon: '🧸', tier: 1, attack: 2, hp: 3, trigger: 'faint', n: 1 },
  duck: { icon: '🦆', tier: 1, attack: 1, hp: 3, trigger: 'buy', n: 1 },
  soldier: { icon: '💂', tier: 1, attack: 2, hp: 2, trigger: 'start', n: 1 },
  ball: { icon: '⚽', tier: 1, attack: 1, hp: 2, trigger: 'faint', n: 2 },
  block: { icon: '🧱', tier: 1, attack: 1, hp: 4 },
  robot: { icon: '🤖', tier: 2, attack: 2, hp: 3, trigger: 'turn', n: 1 },
  dino: { icon: '🦖', tier: 2, attack: 2, hp: 4, trigger: 'hurt', n: 2 },
  kite: { icon: '🪁', tier: 2, attack: 2, hp: 3, trigger: 'start', n: 2 },
  yoyo: { icon: '🪀', tier: 2, attack: 3, hp: 2, trigger: 'faint', n: 1 },
  car: { icon: '🏎️', tier: 2, attack: 4, hp: 2 },
  dragon: { icon: '🐉', tier: 3, attack: 4, hp: 4, trigger: 'start', n: 1 },
  horse: { icon: '🐴', tier: 3, attack: 3, hp: 5, trigger: 'ahead', n: 2 },
  rocket: { icon: '🚀', tier: 3, attack: 5, hp: 3, trigger: 'start', n: 3 },
  unicorn: { icon: '🦄', tier: 3, attack: 3, hp: 4, trigger: 'faint', n: 1 },
  castle: { icon: '🏰', tier: 4, attack: 3, hp: 10, trigger: 'hurt', n: 1 },
  ufo: { icon: '🛸', tier: 4, attack: 6, hp: 5, trigger: 'start', n: 2 },
  bear: { icon: '🐻', tier: 4, attack: 5, hp: 7, trigger: 'turn', n: 2 },
  mini: { icon: '🔘', tier: 0, attack: 1, hp: 1 },
} as const satisfies Record<string, ToyDef>
export type ToyId = keyof typeof TOYS
/** A toy's card, with its trick if it has one. */
export const defOf = (id: ToyId): ToyDef => TOYS[id]
export const SHOP_TOYS = (Object.keys(TOYS) as ToyId[]).filter(id => TOYS[id].tier > 0)

export type Toy = { uid: number; id: ToyId; attack: number; hp: number; copies: number }
export const levelOf = (toy: Toy) => (toy.copies >= 6 ? 3 : toy.copies >= 3 ? 2 : 1)
/** How big a toy's trick is now. */
export const trickOf = (toy: Toy) => ((TOYS[toy.id] as ToyDef).n ?? 0) * levelOf(toy)

export const TEAM = 5
export const GOLD = 10
export const COST = 3
export const WINS = 10
export const LIVES: Record<Level, number> = { easy: 6, medium: 5, hard: 4 }
/** How much stronger the rivals shop than you, by level. */
const RIVAL: Record<Level, number> = { easy: 0.8, medium: 0.9, hard: 1 }

export type Game = {
  v: 1
  seed: string
  level: Level
  round: number
  rolls: number
  gold: number
  lives: number
  wins: number
  team: (Toy | undefined)[]
  shop: (ToyId | undefined)[]
  next: number
  /** The last battle, kept to show it again. */
  last?: 'won' | 'lost' | 'draw'
  over: boolean
}

export function tierFor(round: number) {
  return round >= 9 ? 4 : round >= 5 ? 3 : round >= 3 ? 2 : 1
}
export const shopSize = (round: number) => (round >= 5 ? 5 : round >= 3 ? 4 : 3)

function newToy(game: { next: number }, id: ToyId): Toy {
  const def = TOYS[id]
  return { uid: game.next++, id, attack: def.attack, hp: def.hp, copies: 1 }
}

function rollShop(game: Game, random: Random) {
  const tier = tierFor(game.round)
  const pool = SHOP_TOYS.filter(id => TOYS[id].tier <= tier)
  game.shop = Array.from({ length: shopSize(game.round) }, () => random.pick(pool))
}

const luck = (game: Game, salt: string) => {
  game.rolls++
  return new Random(game.seed, `brawl|${salt}|${game.rolls}`)
}

export function newGame(seed: string, level: Level): Game {
  const game: Game = { v: 1, seed, level, round: 1, rolls: 0, gold: GOLD, lives: LIVES[level], wins: 0, team: Array(TEAM).fill(undefined), shop: [], next: 1, over: false }
  rollShop(game, luck(game, 'shop'))
  return game
}

export function reroll(game: Game) {
  if (game.gold < 1 || game.over) return false
  game.gold--
  rollShop(game, luck(game, 'shop'))
  return true
}

/** Whether shop toy [index] can go to team slot [slot]: an empty slot, or the same toy to merge. */
export function canPlace(game: Game, index: number, slot: number) {
  const id = game.shop[index]
  const there = game.team[slot]
  return !!id && game.gold >= COST && (!there || (there.id === id && there.copies < 6))
}

/** Buys shop toy [index] into team slot [slot]; a copy merges into the same toy there. */
export function buyToy(game: Game, index: number, slot: number) {
  if (!canPlace(game, index, slot)) return false
  const id = game.shop[index]!
  game.gold -= COST
  game.shop[index] = undefined
  const there = game.team[slot]
  let toy: Toy
  if (there) {
    there.copies++
    there.attack++
    there.hp++
    toy = there
  } else {
    toy = newToy(game, id)
    game.team[slot] = toy
  }
  if (defOf(id).trigger === 'buy') {
    const others = game.team.filter((each): each is Toy => !!each && each !== toy)
    if (others.length) {
      const friend = luck(game, 'buy').pick(others)
      friend.attack += trickOf(toy)
      friend.hp += trickOf(toy)
    }
  }
  return true
}

export function sellToy(game: Game, slot: number) {
  const toy = game.team[slot]
  if (!toy || game.over) return
  game.gold += levelOf(toy)
  game.team[slot] = undefined
}

/** Moves the toy in [from] to [to], swapping, or merges two of the same toy. */
export function moveToy(game: Game, from: number, to: number) {
  if (from === to) return
  const a = game.team[from]
  const b = game.team[to]
  if (a && b && a.id === b.id && a.copies + b.copies <= 6) {
    b.copies += a.copies
    b.attack = Math.max(a.attack, b.attack) + 1
    b.hp = Math.max(a.hp, b.hp) + 1
    game.team[from] = undefined
    return
  }
  game.team[from] = b
  game.team[to] = a
}

// ---- battle ----

export type Fighter = Toy & { side: 0 | 1 }
/** One picture of the battle: both lines front first, and who just took how much. */
export type Frame = { lines: [Fighter[], Fighter[]]; hits: Record<number, number>; buffs: number[] }

/**
 * Fights [mine] against [theirs] and returns every picture along the way and the outcome. The
 * copies of the toys fight; the team itself is not changed.
 */
export function battle(mine: (Toy | undefined)[], theirs: (Toy | undefined)[], random: Random): { frames: Frame[]; outcome: 'won' | 'lost' | 'draw' } {
  let uid = 10_000
  const lines: [Fighter[], Fighter[]] = [
    mine.filter((t): t is Toy => !!t).map(t => ({ ...t, side: 0 as const })),
    theirs.filter((t): t is Toy => !!t).map(t => ({ ...t, side: 1 as const })),
  ]
  const frames: Frame[] = []
  let hits: Record<number, number> = {}
  let buffs: number[] = []
  const snap = () => {
    frames.push({ lines: [lines[0].map(t => ({ ...t })), lines[1].map(t => ({ ...t }))], hits, buffs })
    hits = {}
    buffs = []
  }
  const hurt = (target: Fighter, amount: number) => {
    if (amount <= 0 || target.hp <= 0) return
    target.hp -= amount
    hits[target.uid] = (hits[target.uid] ?? 0) + amount
    const def = TOYS[target.id] as ToyDef
    if (def.trigger === 'hurt' && target.hp > 0) {
      if (target.id === 'dino') target.attack += trickOf(target)
      else for (const friend of lines[target.side]) if (friend.hp > 0) friend.attack += trickOf(target)
      buffs.push(target.uid)
    }
  }
  const buff = (toy: Fighter, attack: number, hp: number) => {
    toy.attack += attack
    toy.hp += hp
    buffs.push(toy.uid)
  }
  /** Takes out the fallen, firing their tricks, until none are left. */
  const sweep = () => {
    for (let guard = 0; guard < 20; guard++) {
      let fell = false
      for (const side of [0, 1] as const) {
        const line = lines[side]
        const index = line.findIndex(t => t.hp <= 0)
        if (index < 0) continue
        fell = true
        const toy = line[index]!
        line.splice(index, 1)
        const n = trickOf(toy)
        const foes = lines[1 - side]!
        if (toy.id === 'teddy' && line[index]) buff(line[index]!, n, n)
        else if (toy.id === 'ball' && foes[0]) hurt(foes[0], n)
        else if (toy.id === 'yoyo' && line.length < TEAM) for (let k = 0; k < n && line.length < TEAM; k++) line.splice(index, 0, { uid: uid++, id: 'mini', attack: TOYS.mini.attack, hp: TOYS.mini.hp, copies: 1, side })
        else if (toy.id === 'unicorn') for (const friend of line) buff(friend, n, n)
        if (index === 0) for (const friend of line) if (friend.id === 'horse' && friend.hp > 0) buff(friend, trickOf(friend), trickOf(friend))
      }
      if (!fell) return
    }
  }
  snap()
  // Start of battle: the tricks fire, toy by toy, the stronger first.
  const starters = [...lines[0], ...lines[1]].filter(t => (TOYS[t.id] as ToyDef).trigger === 'start').sort((a, b) => b.attack - a.attack)
  if (starters.length) {
    for (const toy of starters) {
      if (toy.hp <= 0) continue
      const n = trickOf(toy)
      const foes = lines[1 - toy.side]!.filter(t => t.hp > 0)
      const friends = lines[toy.side].filter(t => t.hp > 0)
      if (toy.id === 'soldier' && foes.length) hurt(random.pick(foes), n)
      else if (toy.id === 'kite' && friends[0]) buff(friends[0], 0, n)
      else if (toy.id === 'dragon') for (const foe of foes) hurt(foe, n)
      else if (toy.id === 'rocket' && foes.length) hurt(foes[foes.length - 1]!, n)
      else if (toy.id === 'ufo') for (const foe of foes.slice(0, 2)) hurt(foe, n)
    }
    sweep()
    snap()
  }
  for (let round = 0; round < 60 && lines[0].length && lines[1].length; round++) {
    const a = lines[0][0]!
    const b = lines[1][0]!
    const dealA = a.attack
    const dealB = b.attack
    hurt(b, dealA)
    hurt(a, dealB)
    sweep()
    snap()
  }
  const outcome = lines[0].length && !lines[1].length ? 'won' : !lines[0].length && lines[1].length ? 'lost' : 'draw'
  return { frames, outcome }
}

/** The rival's team for [round]: a shopper that plays the same shop from round one, with its own luck. */
export function rivalTeam(seed: string, level: Level, round: number): Toy[] {
  const random = new Random(seed, `brawl-rival|${level}|${round}`)
  const rival = { next: 50_000 }
  const team: Toy[] = []
  let spare = 0
  for (let r = 1; r <= round; r++) {
    let gold = GOLD * RIVAL[level] + spare
    const pool = SHOP_TOYS.filter(id => TOYS[id].tier <= tierFor(r))
    for (const toy of team) if (defOf(toy.id).trigger === 'turn') {
      toy.attack += trickOf(toy)
      toy.hp += toy.id === 'bear' ? trickOf(toy) : 0
    }
    while (gold >= COST) {
      const shop = Array.from({ length: shopSize(r) }, () => random.pick(pool))
      const merge = shop.find(id => team.some(t => t.id === id && t.copies < 6))
      const best = merge ?? shop.sort((x, y) => TOYS[y].tier - TOYS[x].tier)[0]!
      gold -= COST
      const same = team.find(t => t.id === best && t.copies < 6)
      if (same) {
        same.copies++
        same.attack++
        same.hp++
      } else if (team.length < TEAM) team.push(newToy(rival, best))
      else {
        // Swap the weakest out for a better toy.
        const weakest = team.reduce((low, t) => (t.attack + t.hp < low.attack + low.hp ? t : low))
        if (TOYS[best].tier > TOYS[weakest.id].tier) team.splice(team.indexOf(weakest), 1, newToy(rival, best))
        else gold += COST - 1
      }
    }
    spare = gold > 0 ? Math.min(1, gold) : 0
  }
  // Sturdy toys up front.
  return team.sort((x, y) => y.hp - x.hp)
}

/** Fights this round's battle, then brings on the next round's shop; returns the battle to show. */
export function fight(game: Game) {
  const random = luck(game, 'battle')
  const theirs = rivalTeam(game.seed, game.level, game.round)
  const result = battle(game.team, theirs, random)
  game.last = result.outcome
  if (result.outcome === 'won') game.wins++
  else if (result.outcome === 'lost') game.lives -= game.round >= 6 ? 2 : 1
  game.lives = Math.max(0, game.lives)
  if (game.wins >= WINS || game.lives <= 0) game.over = true
  else {
    // End of the shop turn: tricks that grow.
    for (const toy of game.team) if (toy && defOf(toy.id).trigger === 'turn') {
      toy.attack += trickOf(toy)
      if (toy.id === 'bear') toy.hp += trickOf(toy)
    }
    game.round++
    game.gold = GOLD
    rollShop(game, luck(game, 'shop'))
  }
  return { ...result, theirs }
}

export const scoreOf = (game: Game) => game.wins * 10 + game.lives
