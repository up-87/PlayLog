import type { Level } from '../registry'
import {
  ARTS, artsAt, FOE_MOVES, FOES, GEAR, HERO_DATA, ITEM_DATA, OPPOSITE, RULES, statsAt, SUMMONS, WISP_DATA, xpFor, MAX_LEVEL,
  type ArtId, type Buff, type Element, type FoeId, type Fx, type Ground, type HeroId, type ItemId, type Stats, type Status, type SummonId, type Target, type WispId,
} from './data'

/**
 * Wellsong's battles, without pictures: heroes and foes take turns by speed each round, the heroes'
 * orders given first. Every action resolved becomes a [Deed] for the screen to show; the numbers
 * are settled when the deed starts and shown as it lands.
 */

/** A hero as the journey keeps them. */
export type Member = { id: HeroId; level: number; xp: number; hp: number; ap: number; poison: boolean; weapon: number; armor: number }

/** A wisp's state: with its hero (giving its bonus), let loose (waiting to be called), or recovering after a summon. */
export type WispState = { id: WispId; state: 'set' | 'spent' | 'recovering'; turns: number }

export type Unit = {
  side: 'hero' | 'foe'
  /** The hero's id or the foe's kind. */
  id: string
  index: number
  hp: number
  maxHp: number
  ap: number
  maxAp: number
  stats: Stats
  /** A hero's stats with gear but without wisps, for working out what their wisps add. */
  bare?: Stats
  element?: Element
  level: number
  status: Partial<Record<Status, number>>
  buffs: Partial<Record<Buff, { stage: number; turns: number }>>
  defending: boolean
  /** What the screen shows of its health, easing toward [hp] as blows land. */
  shownHp: number
  /** Seconds since it was last hit, to shake it. */
  hit: number
}

export type Order =
  | { kind: 'attack'; target: number }
  | { kind: 'art'; art: ArtId; target: number }
  | { kind: 'wisp'; wisp: WispId; target: number }
  | { kind: 'summon'; summon: SummonId; target: number }
  | { kind: 'item'; item: ItemId; target: number }
  | { kind: 'defend' }

/** What happened to one unit in a deed. */
export type Outcome = { side: 'hero' | 'foe'; index: number; damage?: number; heal?: number; ap?: number; miss?: boolean; crit?: boolean; status?: Status; cured?: boolean; revived?: boolean; buff?: { stat: Buff; by: number }; fell?: boolean }

export type Deed = {
  actor: { side: 'hero' | 'foe'; index: number }
  /** The words above the fight: an art's, a wisp's, a summon's or an item's name, or none for a blow. */
  name?: { kind: 'art' | 'wisp' | 'summon' | 'item' | 'move' | 'note'; id: string }
  fx: Fx | 'summon'
  summon?: SummonId
  element?: Element
  outcomes: Outcome[]
  /** How long the screen shows it, in seconds. */
  length: number
}

export type BattleEnd = 'won' | 'lost' | 'fled'

export type Battle = {
  heroes: Unit[]
  foes: Unit[]
  wisps: WispState[]
  ground: Ground
  boss: boolean
  /** Whose order is asked for now (an index into heroes), while [phase] is 'orders'. */
  asking: number
  orders: (Order | undefined)[]
  queue: { side: 'hero' | 'foe'; index: number }[]
  phase: 'intro' | 'orders' | 'acting' | 'end'
  deed?: Deed
  deedTime: number
  round: number
  end?: BattleEnd
  /** Saffra stands with the heroes (the last fight): her flame helps at the end of each round. */
  ally?: 'saffra'
  /** The battle cannot be lost to flight or won by fleeing (a story fight). */
  noFlee: boolean
  random: () => number
  level: Level
  items: Partial<Record<ItemId, number>>
  rewards?: { xp: number; gold: number; items: ItemId[]; levels: { hero: HeroId; level: number; arts: ArtId[] }[] }
  /** Seconds the battle has run, for the screen's motion. */
  time: number
  intro: number
  /** The round is over once the deed shown now ends. */
  roundOver?: boolean
}

// ── Stats ──────────────────────────────────────────────────────────────────

/** Which hero each wisp rests with: its element's hero if they are along, else whoever has fewest. */
export function wispHolders(party: readonly Member[], wisps: readonly { id: WispId }[]): Map<WispId, HeroId> {
  const holders = new Map<WispId, HeroId>()
  const count = new Map<HeroId, number>(party.map(m => [m.id, 0]))
  for (const wisp of wisps) {
    const element = WISP_DATA[wisp.id].element
    let hero = party.find(m => HERO_DATA[m.id].element === element)?.id
    if (!hero) hero = [...count.entries()].sort((a, b) => a[1] - b[1])[0]?.[0]
    if (!hero) continue
    holders.set(wisp.id, hero)
    count.set(hero, (count.get(hero) ?? 0) + 1)
  }
  return holders
}

/** A hero's stats with gear and the wisps resting with them ([setOnly]: only wisps set count). */
export function heroStats(member: Member, wisps: readonly WispState[], party: readonly Member[], setOnly = true): Stats {
  const stats = statsAt(member.id, member.level)
  stats.atk += GEAR.weapon[member.weapon]?.bonus ?? 0
  stats.def += GEAR.armor[member.armor]?.bonus ?? 0
  const holders = wispHolders(party, wisps)
  for (const wisp of wisps) {
    if (holders.get(wisp.id) !== member.id || (setOnly && wisp.state !== 'set')) continue
    for (const [key, value] of Object.entries(WISP_DATA[wisp.id].bonus)) stats[key as keyof Stats] += value
  }
  return stats
}

const stage = (unit: Unit, stat: Buff) => unit.buffs[stat]?.stage ?? 0
const eff = (unit: Unit, stat: Buff) => unit.stats[stat] * (1 + 0.25 * stage(unit, stat))

// ── Starting ───────────────────────────────────────────────────────────────

export function startBattle(options: {
  party: readonly Member[]
  wisps: readonly { id: WispId }[]
  troop: readonly FoeId[]
  ground: Ground
  level: Level
  items: Partial<Record<ItemId, number>>
  random: () => number
  ally?: 'saffra'
  noFlee?: boolean
}): Battle {
  const rules = RULES[options.level]
  const wisps: WispState[] = options.wisps.map(w => ({ id: w.id, state: 'set', turns: 0 }))
  const heroes: Unit[] = options.party.map((member, index) => {
    const stats = heroStats(member, wisps, options.party)
    const bare = heroStats(member, [], options.party)
    return { side: 'hero', id: member.id, index, bare, hp: Math.min(member.hp, stats.hp), maxHp: stats.hp, ap: Math.min(member.ap, stats.ap), maxAp: stats.ap, stats, element: HERO_DATA[member.id].element, level: member.level, status: member.poison ? { poison: 99 } : {}, buffs: {}, defending: false, shownHp: Math.min(member.hp, stats.hp), hit: 9 }
  })
  const foes: Unit[] = options.troop.map((id, index) => {
    const foe = FOES[id]
    const hp = Math.round(foe.hp * rules.foeHp)
    return { side: 'foe', id, index, hp, maxHp: hp, ap: 999, maxAp: 999, stats: { hp, ap: 999, atk: Math.round(foe.atk * rules.foeAtk), def: foe.def, agi: foe.agi }, element: foe.element, level: Math.max(1, Math.round(foe.atk / 2.6)), status: {}, buffs: {}, defending: false, shownHp: hp, hit: 9 }
  })
  const battle: Battle = {
    heroes, foes, wisps, ground: options.ground, boss: options.troop.some(id => FOES[id].boss), asking: 0, orders: [], queue: [], phase: 'intro', deedTime: 0, round: 0,
    ally: options.ally, noFlee: options.noFlee ?? false, random: options.random, level: options.level, items: options.items, time: 0, intro: 1.1,
  }
  return battle
}

export const alive = (unit: Unit) => unit.hp > 0
export const canAct = (unit: Unit) => alive(unit) && !unit.status.stun

/** The first hero from [from] on who can be given an order, or −1. */
function nextAsking(b: Battle, from: number) {
  for (let i = from; i < b.heroes.length; i++) if (canAct(b.heroes[i]!)) return i
  return -1
}

function beginOrders(b: Battle) {
  b.round++
  b.orders = b.heroes.map(() => undefined)
  for (const unit of [...b.heroes, ...b.foes]) unit.defending = false
  const first = nextAsking(b, 0)
  if (first < 0) return beginActing(b)
  b.phase = 'orders'
  b.asking = first
}

/** Gives the hero being asked [order]; once every hero has one, the round is fought. */
export function giveOrder(b: Battle, order: Order) {
  if (b.phase !== 'orders') return
  b.orders[b.asking] = order
  const next = nextAsking(b, b.asking + 1)
  if (next < 0) beginActing(b)
  else b.asking = next
}

/** Back to the hero before, to change their order. */
export function takeBack(b: Battle) {
  if (b.phase !== 'orders') return
  for (let i = b.asking - 1; i >= 0; i--) {
    if (canAct(b.heroes[i]!)) {
      b.asking = i
      b.orders[i] = undefined
      return
    }
  }
}

/** The whole party tries to run; fails against a boss, and more often against quicker foes. */
export function tryFlee(b: Battle): boolean {
  if (b.phase !== 'orders' || b.boss || b.noFlee) return false
  const ours = b.heroes.filter(alive).reduce((sum, u) => sum + eff(u, 'agi'), 0) / Math.max(1, b.heroes.filter(alive).length)
  const theirs = b.foes.filter(alive).reduce((sum, u) => sum + u.stats.agi, 0) / Math.max(1, b.foes.filter(alive).length)
  const chance = Math.min(0.9, Math.max(0.25, 0.55 + (ours - theirs) / 60 + b.round * 0.08))
  if (b.random() < chance) {
    finish(b, 'fled')
    return true
  }
  // A failed flight costs the round: the foes act alone.
  b.orders = b.heroes.map(() => undefined)
  b.queue = b.foes.filter(alive).map(u => ({ side: 'foe' as const, index: u.index }))
  b.phase = 'acting'
  b.deed = { actor: { side: 'hero', index: 0 }, name: { kind: 'note', id: 'noEscape' }, fx: 'buff', outcomes: [], length: 0.9 }
  b.deedTime = 0
  return false
}

function beginActing(b: Battle) {
  const actors = [...b.heroes, ...b.foes].filter(alive).map(u => ({ unit: u, speed: eff(u, 'agi') * (0.85 + b.random() * 0.3) + (u.side === 'hero' && b.orders[u.index]?.kind === 'defend' ? 999 : 0) }))
  actors.sort((a, b2) => b2.speed - a.speed)
  b.queue = actors.map(a => ({ side: a.unit.side, index: a.unit.index }))
  b.phase = 'acting'
  b.deed = undefined
  advance(b)
}

// ── Each step of the screen ────────────────────────────────────────────────

/** Moves the battle on by [dt] seconds: the intro, then each deed in turn while it is shown. */
export function tickBattle(b: Battle, dt: number) {
  b.time += dt
  for (const unit of [...b.heroes, ...b.foes]) {
    unit.hit += dt
    if (unit.shownHp !== unit.hp && (!b.deed || b.deedTime > impactTime(b.deed))) {
      const speed = Math.max(40, unit.maxHp * 1.2) * dt
      unit.shownHp = unit.shownHp < unit.hp ? Math.min(unit.hp, unit.shownHp + speed) : Math.max(unit.hp, unit.shownHp - speed)
    }
  }
  if (b.phase === 'intro') {
    b.intro -= dt
    if (b.intro <= 0) beginOrders(b)
    return
  }
  if (b.phase !== 'acting') return
  if (b.deed) {
    const before = b.deedTime
    b.deedTime += dt
    const at = impactTime(b.deed)
    if (before <= at && b.deedTime > at) for (const o of b.deed.outcomes) if (o.damage) unitOf(b, o.side, o.index).hit = 0
    if (b.deedTime < b.deed.length) return
    b.deed = undefined
  }
  advance(b)
}

/** When in a deed its blows land. */
export const impactTime = (deed: Deed) => deed.fx === 'summon' ? 2.2 : deed.length * 0.55

const unitOf = (b: Battle, side: 'hero' | 'foe', index: number) => (side === 'hero' ? b.heroes : b.foes)[index]!

function advance(b: Battle) {
  if (b.end) return
  if (b.roundOver) {
    // The end-of-round deed (poison, Saffra's flame) has been shown.
    b.roundOver = false
    if (!b.foes.some(alive)) return finish(b, 'won')
    if (!b.heroes.some(alive)) return finish(b, 'lost')
    return beginOrders(b)
  }
  if (!b.foes.some(alive)) return finish(b, 'won')
  if (!b.heroes.some(alive)) return finish(b, 'lost')
  while (b.queue.length) {
    const next = b.queue.shift()!
    const unit = unitOf(b, next.side, next.index)
    if (!alive(unit)) continue
    if (unit.status.stun) {
      unit.status.stun = undefined
      show(b, { actor: next, name: { kind: 'note', id: 'stunned' }, fx: 'buff', outcomes: [], length: 0.7 })
      return
    }
    const deed = next.side === 'hero' ? heroDeed(b, unit) : foeDeed(b, unit)
    if (deed) return show(b, deed)
  }
  endRound(b)
}

function show(b: Battle, deed: Deed) {
  b.deed = deed
  b.deedTime = 0
  for (const o of deed.outcomes) if (o.fell) b.queue = b.queue.filter(q => !(q.side === o.side && q.index === o.index))
}

function endRound(b: Battle) {
  const outcomes: Outcome[] = []
  for (const unit of [...b.heroes, ...b.foes]) {
    if (!alive(unit)) continue
    for (const [stat, buff] of Object.entries(unit.buffs)) if (buff && --buff.turns <= 0) delete unit.buffs[stat as Buff]
    if (unit.status.poison) {
      const damage = Math.max(1, Math.round(unit.maxHp * (unit.side === 'foe' && FOES[unit.id as FoeId].boss ? 0.02 : 0.08)))
      unit.hp = Math.max(0, unit.hp - damage)
      outcomes.push({ side: unit.side, index: unit.index, damage, fell: unit.hp <= 0 })
    }
  }
  for (const wisp of b.wisps) if (wisp.state === 'recovering' && --wisp.turns <= 0) wisp.state = 'set'
  refreshHeroStats(b)
  if (b.ally === 'saffra' && b.heroes.some(alive) && b.foes.some(alive)) {
    // Saffra's flame: it mends the party when they are hurt, else it burns the foe.
    const hurt = b.heroes.filter(alive).filter(u => u.hp < u.maxHp * 0.6)
    if (hurt.length) for (const u of b.heroes.filter(alive)) {
      const heal = Math.min(u.maxHp - u.hp, Math.round(u.maxHp * 0.14))
      u.hp += heal
      outcomes.push({ side: 'hero', index: u.index, heal })
    }
    else for (const u of b.foes.filter(alive)) {
      const damage = Math.round(100 + b.random() * 30)
      u.hp = Math.max(0, u.hp - damage)
      outcomes.push({ side: 'foe', index: u.index, damage, fell: u.hp <= 0 })
    }
    b.deed = { actor: { side: 'hero', index: 0 }, name: { kind: 'note', id: hurt.length ? 'saffraHeals' : 'saffraBurns' }, fx: hurt.length ? 'healAll' : 'fireAll', element: 'flame', outcomes, length: 1.4 }
    b.deedTime = 0
    b.queue = []
    b.phase = 'acting'
    // The round ends once her deed is shown: then orders again.
    b.roundOver = true
    return
  }
  if (outcomes.length) {
    b.deed = { actor: { side: 'hero', index: 0 }, name: { kind: 'note', id: 'poison' }, fx: 'spit', outcomes, length: 0.9 }
    b.deedTime = 0
    b.roundOver = true
    return
  }
  if (!b.foes.some(alive)) return finish(b, 'won')
  if (!b.heroes.some(alive)) return finish(b, 'lost')
  beginOrders(b)
}

/** A hero's stats follow their wisps: a wisp let loose takes its bonus with it. */
function refreshHeroStats(b: Battle) {
  const party = b.heroes.map(u => ({ id: u.id as HeroId }))
  const holders = wispHolders(party as Member[], b.wisps)
  for (const unit of b.heroes) {
    if (!unit.bare) continue
    const stats = { ...unit.bare }
    for (const wisp of b.wisps) {
      if (wisp.state !== 'set' || holders.get(wisp.id) !== unit.id) continue
      for (const [key, value] of Object.entries(WISP_DATA[wisp.id].bonus)) stats[key as keyof Stats] += value
    }
    unit.stats = stats
    unit.maxHp = stats.hp
    unit.maxAp = stats.ap
    unit.hp = Math.min(unit.hp, unit.maxHp)
    unit.shownHp = Math.min(unit.shownHp, unit.maxHp)
    unit.ap = Math.min(unit.ap, unit.maxAp)
  }
}

function finish(b: Battle, end: BattleEnd) {
  b.end = end
  b.phase = 'end'
  b.deed = undefined
  if (end !== 'won') return
  const rules = RULES[b.level]
  let xp = 0
  let gold = 0
  const items: ItemId[] = []
  for (const foe of b.foes) {
    const data = FOES[foe.id as FoeId]
    xp += data.xp
    gold += data.gold
    if (data.drop && b.random() < data.drop.chance) items.push(data.drop.item)
  }
  b.rewards = { xp: Math.round(xp * rules.xp), gold, items, levels: [] }
}

/** Puts what the battle did back on the journey: health, wisps, experience, gold and things. */
export function settle(b: Battle, party: Member[], gold: { value: number }, items: Partial<Record<ItemId, number>>) {
  for (const unit of b.heroes) {
    const member = party[unit.index]!
    member.hp = Math.max(b.end === 'won' && unit.hp <= 0 ? 1 : 0, unit.hp)
    member.ap = unit.ap
    member.poison = !!unit.status.poison && unit.hp > 0
  }
  if (b.end !== 'won' || !b.rewards) return
  gold.value += b.rewards.gold
  for (const item of b.rewards.items) items[item] = (items[item] ?? 0) + 1
  for (const member of party) {
    const before = member.level
    const unit = b.heroes[party.indexOf(member)]
    if (unit && unit.hp <= 0) continue
    member.xp += b.rewards.xp
    while (member.level < MAX_LEVEL && member.xp >= xpFor(member.level + 1)) member.level++
    if (member.level > before) {
      const old = statsAt(member.id, before)
      const now = statsAt(member.id, member.level)
      member.hp += now.hp - old.hp
      member.ap += now.ap - old.ap
      const learnt = artsAt(member.id, member.level).filter(art => !artsAt(member.id, before).includes(art))
      b.rewards.levels.push({ hero: member.id, level: member.level, arts: learnt })
    }
  }
}

// ── Deeds ──────────────────────────────────────────────────────────────────

function pickAlive(b: Battle, side: 'hero' | 'foe', wanted: number): Unit | undefined {
  const list = side === 'hero' ? b.heroes : b.foes
  if (list[wanted] && alive(list[wanted]!)) return list[wanted]
  const living = list.filter(alive)
  return living[Math.floor(b.random() * living.length)]
}

function elementMult(element: Element | undefined, target: Unit) {
  if (!element || !target.element) return 1
  if (OPPOSITE[element] === target.element) return 1.5
  if (element === target.element) return 0.6
  return 1
}

function strike(b: Battle, actor: Unit, target: Unit, mult = 1, element?: Element): Outcome {
  const hitChance = 0.96 - Math.max(0, (eff(target, 'agi') - eff(actor, 'agi')) / 300)
  if (b.random() > hitChance) return { side: target.side, index: target.index, miss: true }
  const crit = b.random() < 1 / 14
  let damage = Math.max(1, (eff(actor, 'atk') - eff(target, 'def') / 2) * (0.9 + b.random() * 0.2)) * mult * elementMult(element, target)
  if (crit) damage *= 1.6
  return hurt(target, damage, crit)
}

function hurt(target: Unit, raw: number, crit = false): Outcome {
  let damage = Math.max(1, Math.round(raw * (target.defending ? 0.5 : 1)))
  damage = Math.min(damage, 9999)
  target.hp = Math.max(0, target.hp - damage)
  const fell = target.hp <= 0
  if (fell) {
    target.status = {}
    target.buffs = {}
  }
  return { side: target.side, index: target.index, damage, crit: crit || undefined, fell: fell || undefined }
}

function artDamage(b: Battle, actor: Unit, target: Unit, power: number, element: Element | undefined, all = false) {
  if (actor.side === 'foe') {
    // A foe's art is its strike made stronger by the art: a little less than a strike on each of the
    // party for one on everyone, a good deal more for one on a single hero.
    const scale = Math.min(1.7, Math.max(0.9, power / 40)) * (all ? 0.62 : 1.15)
    const base = Math.max(2, eff(actor, 'atk') - eff(target, 'def') / 2)
    return hurt(target, base * scale * elementMult(element, target) * (0.92 + b.random() * 0.16))
  }
  const raw = (power * (1 + actor.level * 0.045) + eff(actor, 'atk') * 0.3 - eff(target, 'def') * 0.3) * elementMult(element, target) * (0.92 + b.random() * 0.16)
  return hurt(target, Math.max(power * 0.3, raw))
}

function heal(target: Unit, amount: number): Outcome {
  const given = Math.max(0, Math.min(target.maxHp - target.hp, Math.round(amount)))
  target.hp += given
  return { side: target.side, index: target.index, heal: given }
}

function applyBuff(target: Unit, stat: Buff, by: number): Outcome {
  const now = target.buffs[stat]?.stage ?? 0
  target.buffs[stat] = { stage: Math.max(-2, Math.min(2, now + by)), turns: 5 }
  return { side: target.side, index: target.index, buff: { stat, by } }
}

function tryStatus(b: Battle, target: Unit, status: { kind: Status; chance: number } | undefined, outcome: Outcome) {
  if (!status || !alive(target) || target.status[status.kind]) return
  const boss = target.side === 'foe' && FOES[target.id as FoeId].boss
  if (b.random() < status.chance * (boss ? 0.25 : 1)) {
    target.status[status.kind] = 1
    outcome.status = status.kind
  }
}

/** Every unit an aim reaches: one ([wanted], or another if it has fallen) or all of a side. */
function aims(b: Battle, actor: Unit, target: Target, wanted: number): Unit[] {
  const foeSide = actor.side === 'hero' ? 'foe' : 'hero'
  const ownSide = actor.side
  if (target === 'foes') return (foeSide === 'hero' ? b.heroes : b.foes).filter(alive)
  if (target === 'allies') return (ownSide === 'hero' ? b.heroes : b.foes).filter(alive)
  if (target === 'fallen') {
    const list = ownSide === 'hero' ? b.heroes : b.foes
    const chosen = list[wanted]
    if (chosen && !alive(chosen)) return [chosen]
    const fallen = list.find(u => !alive(u))
    return fallen ? [fallen] : []
  }
  const unit = pickAlive(b, target === 'foe' ? foeSide : ownSide, wanted)
  return unit ? [unit] : []
}

function heroDeed(b: Battle, unit: Unit): Deed | undefined {
  const order = b.orders[unit.index] ?? { kind: 'attack', target: 0 }
  const actor = { side: 'hero' as const, index: unit.index }
  switch (order.kind) {
    case 'defend':
      unit.defending = true
      return undefined
    case 'attack': {
      const target = pickAlive(b, 'foe', order.target)
      if (!target) return undefined
      return { actor, fx: 'slash', element: unit.element, outcomes: [strike(b, unit, target)], length: 0.95 }
    }
    case 'art': {
      const art = ARTS[order.art]
      if (unit.ap < art.ap) return { actor, name: { kind: 'note', id: 'noAp' }, fx: 'buff', outcomes: [], length: 0.8 }
      unit.ap -= art.ap
      return castArt(b, unit, order.art, order.target)
    }
    case 'wisp': {
      const wisp = b.wisps.find(w => w.id === order.wisp)
      if (!wisp || wisp.state !== 'set') {
        const target = pickAlive(b, 'foe', order.target)
        return target ? { actor, fx: 'slash', element: unit.element, outcomes: [strike(b, unit, target)], length: 0.95 } : undefined
      }
      wisp.state = 'spent'
      const data = WISP_DATA[order.wisp]
      const outcomes: Outcome[] = []
      for (const target of aims(b, unit, data.target, order.target)) {
        if (data.revive) {
          if (!alive(target)) {
            target.hp = Math.round(target.maxHp * data.revive)
            outcomes.push({ side: target.side, index: target.index, heal: target.hp, revived: true })
          }
        } else if (data.heal) outcomes.push(heal(target, data.power ?? 0))
        else if (data.buff) outcomes.push(applyBuff(target, data.buff.stat, data.buff.by))
        else {
          const outcome = strike(b, unit, target, data.power ?? 1, data.element)
          if (!outcome.miss) {
            tryStatus(b, target, data.status, outcome)
            if (data.debuff && alive(target)) applyBuff(target, data.debuff.stat, -data.debuff.by)
          }
          outcomes.push(outcome)
        }
      }
      refreshHeroStats(b)
      return { actor, name: { kind: 'wisp', id: order.wisp }, fx: data.fx, element: data.element, outcomes, length: 1.4 }
    }
    case 'summon': {
      const summon = SUMMONS[order.summon]
      if (!canSummon(b, order.summon)) return { actor, name: { kind: 'note', id: 'noWisps' }, fx: 'buff', outcomes: [], length: 0.8 }
      for (const [element, count] of Object.entries(summon.need)) {
        let left = count
        for (const wisp of b.wisps) if (left > 0 && wisp.state === 'spent' && WISP_DATA[wisp.id].element === element) {
          wisp.state = 'recovering'
          wisp.turns = 2 + count
          left--
        }
      }
      const outcomes: Outcome[] = []
      const level = b.heroes.reduce((sum, u) => sum + u.level, 0) / b.heroes.length
      for (const target of b.foes.filter(alive)) {
        const raw = summon.power * (1 + level * 0.07) * elementMult(summon.element, target) * (0.95 + b.random() * 0.1)
        outcomes.push(hurt(target, raw))
      }
      if (summon.heal) for (const hero of b.heroes.filter(alive)) outcomes.push(heal(hero, hero.maxHp * summon.heal))
      return { actor, name: { kind: 'summon', id: order.summon }, fx: 'summon', summon: order.summon, element: summon.element, outcomes, length: 3.4 }
    }
    case 'item': {
      const item = ITEM_DATA[order.item]
      if (!(b.items[order.item]! > 0)) return undefined
      b.items[order.item]! -= 1
      const outcomes: Outcome[] = []
      const target = item.target === 'fallen' ? aims(b, unit, 'fallen', order.target)[0] : pickAlive(b, 'hero', order.target)
      if (target) {
        if (item.revive) {
          if (!alive(target)) {
            target.hp = Math.round(target.maxHp * item.revive)
            outcomes.push({ side: 'hero', index: target.index, heal: target.hp, revived: true })
          }
        } else {
          const outcome: Outcome = item.heal ? heal(target, item.heal) : { side: 'hero', index: target.index }
          if (item.ap) {
            const given = Math.min(target.maxAp - target.ap, item.ap)
            target.ap += given
            outcome.ap = given
          }
          if (item.cure) {
            target.status = {}
            outcome.cured = true
          }
          outcomes.push(outcome)
        }
      }
      return { actor, name: { kind: 'item', id: order.item }, fx: item.revive ? 'revive' : 'heal', outcomes, length: 1.1 }
    }
  }
}

/** Whether enough wisps are let loose for [summon]. */
export function canSummon(b: Pick<Battle, 'wisps'>, summon: SummonId): boolean {
  return Object.entries(SUMMONS[summon].need).every(([element, count]) => b.wisps.filter(w => w.state === 'spent' && WISP_DATA[w.id].element === element).length >= count)
}

function castArt(b: Battle, unit: Unit, id: ArtId, wanted: number): Deed {
  const art = ARTS[id]
  const outcomes: Outcome[] = []
  for (const target of aims(b, unit, art.target, wanted)) {
    if (art.revive) {
      if (!alive(target)) {
        target.hp = Math.round(target.maxHp * art.revive)
        outcomes.push({ side: target.side, index: target.index, heal: target.hp, revived: true })
      }
      continue
    }
    if (art.heal) {
      const outcome = heal(target, (art.power ?? 0) * (1 + unit.level * 0.04))
      if (art.cure) {
        target.status = {}
        outcome.cured = true
      }
      outcomes.push(outcome)
      continue
    }
    if (art.buff) {
      outcomes.push(applyBuff(target, art.buff.stat, art.buff.by))
      continue
    }
    const outcome = art.power ? artDamage(b, unit, target, art.power, art.element, art.target === 'foes') : { side: target.side, index: target.index }
    if (art.debuff && alive(target)) applyBuff(target, art.debuff.stat, -art.debuff.by)
    tryStatus(b, target, art.status, outcome)
    outcomes.push(outcome)
  }
  return { actor: { side: unit.side, index: unit.index }, name: { kind: 'art', id }, fx: art.fx, element: art.element, outcomes, length: art.target === 'foes' || art.target === 'allies' ? 1.5 : 1.25 }
}

function foeDeed(b: Battle, unit: Unit): Deed | undefined {
  const foe = FOES[unit.id as FoeId]
  const actor = { side: 'foe' as const, index: unit.index }
  const roll = b.random()
  let sum = 0
  for (const { art, chance } of foe.arts ?? []) {
    sum += chance
    if (roll >= sum) continue
    if (art in ARTS) {
      const id = art as ArtId
      const data = ARTS[id]
      // A foe heals or guards only when it helps.
      if (data.heal && unit.hp > unit.maxHp * 0.6) break
      const target = data.target === 'foe' ? Math.floor(b.random() * b.heroes.length) : 0
      return castArt(b, unit, id, target)
    }
    const move = FOE_MOVES[art as keyof typeof FOE_MOVES]
    const targets = move.target === 'foes' ? b.heroes.filter(alive) : [pickAlive(b, 'hero', Math.floor(b.random() * b.heroes.length))!].filter(Boolean)
    const outcomes: Outcome[] = []
    for (const target of targets) {
      if (move.debuff) {
        outcomes.push(applyBuff(target, move.debuff.stat, -move.debuff.by))
        continue
      }
      const outcome = strike(b, unit, target, move.power)
      if (!outcome.miss) {
        tryStatus(b, target, move.status, outcome)
        if (move.drain && outcome.damage) unit.hp = Math.min(unit.maxHp, unit.hp + Math.round(outcome.damage * 0.6))
      }
      outcomes.push(outcome)
    }
    return { actor, name: { kind: 'move', id: art }, fx: move.fx, outcomes, length: move.target === 'foes' ? 1.4 : 1.1 }
  }
  // Foes go for the weaker heroes a little more often.
  const living = b.heroes.filter(alive)
  const weights = living.map(u => 1 + (1 - u.hp / u.maxHp))
  let pick = b.random() * weights.reduce((s, w) => s + w, 0)
  let target = living[0]!
  for (let i = 0; i < living.length; i++) {
    pick -= weights[i]!
    if (pick <= 0) {
      target = living[i]!
      break
    }
  }
  return { actor, fx: foe.look === 'bat' || foe.look === 'wolf' || foe.look === 'rat' ? 'bite' : 'slash', outcomes: [strike(b, unit, target)], length: 0.95 }
}
