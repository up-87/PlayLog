import { Random } from '../random'
import type { Level } from '../registry'
import { CARD_IDS, CARDS, EARLY, ELITES, FOES, LATE, RELIC_IDS, STARTER, stats, type Card, type CardId, type FoeId, type Intent, type RelicId } from './cards'

/**
 * Delve Deck: down twelve floors with a deck of cards. Each floor offers two or three rooms: a
 * fight, a stronger elite, a campfire, a shop, a chest or a stranger. Floors 6 and 12 hold a boss.
 * In a fight you have three energy a turn and draw five cards; foes show what they mean to do.
 * Cards won after fights make the deck stronger; the run ends when your hit points do, or with the
 * last boss beaten. All luck comes from the seed and a counter, so a kept run goes on the same.
 */
export const FLOORS = 12
export const BOSS_FLOORS = [6, 12]
export type RoomKind = 'fight' | 'elite' | 'rest' | 'shop' | 'chest' | 'stranger' | 'boss'

export type Foe = { id: FoeId; hp: number; max: number; block: number; strength: number; weak: number; vulnerable: number; poison: number; move: number; intent: Intent }
export type Fighter = { block: number; strength: number; weak: number; vulnerable: number; poison: number; thorns: number; plating: number }
export type Fight = {
  foes: Foe[]
  draw: Card[]
  hand: Card[]
  discard: Card[]
  exhausted: Card[]
  energy: number
  turn: number
  me: Fighter
  elite: boolean
  boss: boolean
}
export type Reward = { gold: number; cards: CardId[]; relic?: RelicId; taken: boolean }
export type Shop = { cards: { id: CardId; price: number; sold: boolean }[]; relic?: { id: RelicId; price: number; sold: boolean }; removePrice: number; removed: boolean }
export type Stranger = { kind: 'gold' | 'card' | 'heal' | 'gamble' }

export type Run = {
  v: 1
  seed: string
  level: Level
  rolls: number
  hp: number
  maxHp: number
  gold: number
  deck: Card[]
  relics: RelicId[]
  floor: number
  /** Per floor, the rooms offered (column positions 0–2). */
  map: RoomKind[][]
  /** The room chosen on each floor so far. */
  path: number[]
  screen: { kind: 'map' } | { kind: 'fight'; fight: Fight } | { kind: 'reward'; reward: Reward } | { kind: 'rest'; done: boolean } | { kind: 'shop'; shop: Shop } | { kind: 'chest'; relic?: RelicId; gold: number } | { kind: 'stranger'; stranger: Stranger; done?: string } | { kind: 'over'; won: boolean }
}

const SCALE: Record<Level, { foeHp: number; foeDamage: number; hp: number }> = {
  easy: { foeHp: 0.85, foeDamage: 0.8, hp: 80 },
  medium: { foeHp: 0.95, foeDamage: 0.9, hp: 72 },
  hard: { foeHp: 1.1, foeDamage: 1.05, hp: 65 },
}

/** The run's luck for the next thing: a fresh generator from the seed and a counter, so a kept run deals on the same. */
function luck(run: Run): Random {
  run.rolls++
  return new Random(run.seed, `delve|${run.level}|${run.rolls}`)
}

export function newRun(seed: string, level: Level): Run {
  const random = new Random(seed, `delve-map|${level}`)
  const map: RoomKind[][] = []
  for (let floor = 1; floor <= FLOORS; floor++) {
    if (BOSS_FLOORS.includes(floor)) {
      map.push(['boss'])
      continue
    }
    if (floor === 1) {
      map.push(['fight', 'fight'])
      continue
    }
    if (floor === 5 || floor === 11) {
      map.push(['rest', random.next() < 0.5 ? 'shop' : 'chest'])
      continue
    }
    const count = random.next() < 0.5 ? 2 : 3
    const pool: RoomKind[] = ['fight', 'fight', 'fight', 'elite', 'rest', 'shop', 'chest', 'stranger', 'stranger']
    const rooms: RoomKind[] = []
    while (rooms.length < count) {
      const room = random.pick(pool)
      if (floor < 3 && room === 'elite') continue
      if (rooms.filter(each => each === room).length >= (room === 'fight' ? 2 : 1)) continue
      rooms.push(room)
    }
    map.push(rooms)
  }
  const hp = SCALE[level].hp
  return { v: 1, seed, level, rolls: 0, hp, maxHp: hp, gold: 99, deck: STARTER.map(id => ({ id, up: false })), relics: [], floor: 0, map, path: [], screen: { kind: 'map' } }
}

// ---- the map ----

/** Goes into room [index] of the next floor. */
export function enter(run: Run, index: number) {
  if (run.screen.kind !== 'map') return
  const floor = run.floor + 1
  const room = run.map[floor - 1]![index]!
  run.floor = floor
  run.path.push(index)
  const random = luck(run)
  if (room === 'fight' || room === 'elite' || room === 'boss') {
    const groups = room === 'boss' ? [[floor === 6 ? 'warden' : 'king'] as FoeId[]] : room === 'elite' ? ELITES : floor <= 5 ? EARLY : LATE
    run.screen = { kind: 'fight', fight: startFight(run, random.pick(groups), random, room) }
  } else if (room === 'rest') run.screen = { kind: 'rest', done: false }
  else if (room === 'shop') run.screen = { kind: 'shop', shop: newShop(run, random) }
  else if (room === 'chest') {
    const relic = freshRelic(run, random)
    run.screen = { kind: 'chest', relic, gold: relic ? 0 : 40 + random.int(30) }
  } else run.screen = { kind: 'stranger', stranger: { kind: random.pick(['gold', 'card', 'heal', 'gamble'] as const) } }
}

function freshRelic(run: Run, random: Random): RelicId | undefined {
  const left = RELIC_IDS.filter(id => !run.relics.includes(id))
  return left.length ? random.pick(left) : undefined
}

export function gainRelic(run: Run, relic: RelicId) {
  if (run.relics.includes(relic)) return
  run.relics.push(relic)
  if (relic === 'heart') {
    run.maxHp += 10
    run.hp += 10
  }
}

/** Three cards to choose from, rarer ones deeper down and after elites. */
function cardChoice(run: Run, random: Random, better: boolean): CardId[] {
  const pool = CARD_IDS.filter(id => CARDS[id].rarity !== 'starter')
  const picks: CardId[] = []
  while (picks.length < 3) {
    const roll = random.next() + (better ? 0.2 : 0) + run.floor * 0.015
    const rarity = roll > 0.93 ? 'rare' : roll > 0.6 ? 'uncommon' : 'common'
    const options = pool.filter(id => CARDS[id].rarity === rarity && !picks.includes(id))
    if (options.length) picks.push(random.pick(options))
  }
  return picks
}

function newShop(run: Run, random: Random): Shop {
  const price = (id: CardId) => ({ common: 50, uncommon: 75, rare: 120, starter: 40 })[CARDS[id].rarity] + random.int(15)
  const cards = cardChoice(run, random, false).concat(cardChoice(run, random, true).slice(0, 2)).filter((id, i, all) => all.indexOf(id) === i)
  const relic = freshRelic(run, random)
  return { cards: cards.map(id => ({ id, price: price(id), sold: false })), relic: relic && { id: relic, price: 150 + random.int(40), sold: false }, removePrice: 75, removed: false }
}

export function buyCard(run: Run, index: number) {
  if (run.screen.kind !== 'shop') return
  const offer = run.screen.shop.cards[index]!
  if (offer.sold || run.gold < offer.price) return
  run.gold -= offer.price
  offer.sold = true
  run.deck.push({ id: offer.id, up: false })
}
export function buyRelic(run: Run) {
  if (run.screen.kind !== 'shop') return
  const offer = run.screen.shop.relic
  if (!offer || offer.sold || run.gold < offer.price) return
  run.gold -= offer.price
  offer.sold = true
  gainRelic(run, offer.id)
}
/** Takes card [index] out of the deck, for a price, once per shop. */
export function removeCard(run: Run, index: number) {
  if (run.screen.kind !== 'shop') return
  const shop = run.screen.shop
  if (shop.removed || run.gold < shop.removePrice || run.deck.length <= 5) return
  run.gold -= shop.removePrice
  shop.removed = true
  run.deck.splice(index, 1)
}

export function rest(run: Run, choice: 'heal' | number) {
  if (run.screen.kind !== 'rest' || run.screen.done) return
  if (choice === 'heal') run.hp = Math.min(run.maxHp, run.hp + Math.round(run.maxHp * 0.3))
  else if (!run.deck[choice]!.up) run.deck[choice] = { ...run.deck[choice]!, up: true }
  else return
  run.screen.done = true
}

export function openChest(run: Run) {
  if (run.screen.kind !== 'chest') return
  if (run.screen.relic) gainRelic(run, run.screen.relic)
  run.gold += run.screen.gold
}

/** The stranger's offer, taken or turned down; returns what happened, for the page to tell. */
export function meetStranger(run: Run, take: boolean): string {
  if (run.screen.kind !== 'stranger' || run.screen.done) return ''
  const random = luck(run)
  let done = 'left'
  if (take) {
    const kind = run.screen.stranger.kind
    if (kind === 'gold') {
      run.gold += 50
      run.hp = Math.max(1, run.hp - 6)
      done = 'gold'
    } else if (kind === 'card') {
      const pool = CARD_IDS.filter(id => CARDS[id].rarity === 'uncommon' || CARDS[id].rarity === 'rare')
      run.deck.push({ id: random.pick(pool), up: false })
      done = 'card'
    } else if (kind === 'heal') {
      run.hp = Math.min(run.maxHp, run.hp + 20)
      run.gold = Math.max(0, run.gold - 30)
      done = 'heal'
    } else if (random.next() < 0.5) {
      run.gold += 80
      done = 'gambleWon'
    } else {
      run.hp = Math.max(1, run.hp - 12)
      done = 'gambleLost'
    }
  }
  run.screen.done = done
  return done
}

/** Back to the map from a room, or on to the end. */
export function leave(run: Run) {
  run.screen = run.floor >= FLOORS ? { kind: 'over', won: true } : { kind: 'map' }
}

// ---- fights ----

const fighter = (): Fighter => ({ block: 0, strength: 0, weak: 0, vulnerable: 0, poison: 0, thorns: 0, plating: 0 })

function startFight(run: Run, ids: FoeId[], random: Random, room: RoomKind): Fight {
  const scale = SCALE[run.level]
  const deep = run.floor > 6 ? 1.1 : 1
  const foes = ids.map(id => {
    const def = FOES[id]
    const max = Math.round((def.hp[0] + random.int(def.hp[1] - def.hp[0] + 1)) * scale.foeHp * deep)
    const foe: Foe = { id, hp: max, max, ...fighter(), move: -1, intent: {} }
    return foe
  })
  const me = fighter()
  if (run.relics.includes('anchor')) me.block = 10
  if (run.relics.includes('whetstone')) me.strength = 1
  if (run.relics.includes('ring')) me.thorns = 2
  const fight: Fight = { foes, draw: random.shuffle(run.deck), hand: [], discard: [], exhausted: [], energy: 0, turn: 0, me, elite: room === 'elite', boss: room === 'boss' }
  for (const foe of foes) nextIntent(run, foe, random)
  startTurn(run, fight, random)
  return fight
}

function nextIntent(run: Run, foe: Foe, random: Random) {
  const def = FOES[foe.id]
  const moves = def.moves as readonly Intent[]
  let move: number
  if ('cycle' in def && def.cycle) move = (foe.move + 1) % moves.length
  else {
    move = random.int(moves.length)
    if (move === foe.move && moves.length > 1) move = (move + 1) % moves.length
  }
  foe.move = move
  const base = moves[move]!
  const scale = SCALE[run.level].foeDamage * (run.floor > 6 ? 1.1 : 1)
  foe.intent = { ...base, damage: base.damage === undefined ? undefined : Math.round(base.damage * scale) }
}

function drawCards(fight: Fight, count: number, random: Random) {
  for (let k = 0; k < count; k++) {
    if (!fight.draw.length) {
      if (!fight.discard.length) return
      fight.draw = random.shuffle(fight.discard)
      fight.discard = []
    }
    if (fight.hand.length >= 10) return
    fight.hand.push(fight.draw.shift()!)
  }
}

function startTurn(run: Run, fight: Fight, random: Random) {
  fight.turn++
  const me = fight.me
  if (fight.turn > 1) me.block = 0
  if (me.poison > 0) {
    run.hp -= me.poison
    me.poison--
  }
  fight.energy = 3 + (fight.turn === 1 && run.relics.includes('lantern') ? 1 : 0)
  drawCards(fight, 5 + (run.relics.includes('pack') ? 1 : 0) + (fight.turn === 1 && run.relics.includes('watch') ? 2 : 0), random)
  if (run.hp <= 0) run.screen = { kind: 'over', won: false }
}

/** What [card] would deal to [foe] now, all hits together, for the card to show. */
export function damageOf(fight: Fight, damage: number, foe?: Foe): number {
  let value = damage + fight.me.strength
  if (fight.me.weak > 0) value = Math.floor(value * 0.75)
  if (foe && foe.vulnerable > 0) value = Math.floor(value * 1.5)
  return Math.max(0, value)
}

function hitFoe(foe: Foe, amount: number) {
  const soaked = Math.min(foe.block, amount)
  foe.block -= soaked
  foe.hp -= amount - soaked
}

export function canPlay(fight: Fight, index: number): boolean {
  const card = fight.hand[index]
  return !!card && stats(card).cost <= fight.energy
}

/** Plays the card at [index] of the hand, at foe [target] if it needs one. */
export function playCard(run: Run, index: number, target = 0) {
  if (run.screen.kind !== 'fight') return
  const fight = run.screen.fight
  const card = fight.hand[index]
  if (!card || !canPlay(fight, index)) return
  const s = stats(card)
  const def = CARDS[card.id]
  const random = luck(run)
  fight.energy -= s.cost
  fight.hand.splice(index, 1)
  const alive = fight.foes.filter(foe => foe.hp > 0)
  const foe = def.targeted ? (fight.foes[target]?.hp ?? 0) > 0 ? fight.foes[target]! : alive[0] : undefined
  const targets = s.all ? alive : foe ? [foe] : []
  if (s.selfDamage) run.hp -= s.selfDamage
  if (s.damage !== undefined) {
    for (let hit = 0; hit < (s.hits ?? 1); hit++)
      for (const each of targets) {
        if (each.hp <= 0) continue
        let amount = damageOf(fight, s.damage, each)
        if (s.execute && each.hp * 2 < each.max) amount += damageOf(fight, s.execute, each) - fight.me.strength
        hitFoe(each, amount)
        if (s.heal) run.hp = Math.min(run.maxHp, run.hp + s.heal)
      }
  } else if (s.heal) run.hp = Math.min(run.maxHp, run.hp + s.heal)
  if (s.block) fight.me.block += s.block
  if (s.doubleBlock) fight.me.block *= 2
  for (const each of s.damage === undefined ? (s.all ? alive : foe ? [foe] : []) : targets) {
    if (s.weak) each.weak += s.weak
    if (s.vulnerable) each.vulnerable += s.vulnerable
    if (s.poison) each.poison += s.poison + (run.relics.includes('vial') ? 1 : 0)
    if (s.poisonTimes) each.poison *= s.poisonTimes
  }
  if (s.strength) fight.me.strength += s.strength
  if (s.thorns) fight.me.thorns += s.thorns
  if (s.plating) fight.me.plating += s.plating
  if (s.energy) fight.energy += s.energy
  if (s.draw) drawCards(fight, s.draw, random)
  if (def.type === 'power' || s.exhaust) fight.exhausted.push(card)
  else fight.discard.push(card)
  checkFight(run, random)
}

function checkFight(run: Run, random: Random) {
  if (run.screen.kind !== 'fight') return
  const fight = run.screen.fight
  if (run.hp <= 0) {
    run.screen = { kind: 'over', won: false }
    return
  }
  if (fight.foes.every(foe => foe.hp <= 0)) {
    if (run.relics.includes('herb')) run.hp = Math.min(run.maxHp, run.hp + 6)
    const purse = run.relics.includes('purse') ? 1.25 : 1
    const gold = Math.round((fight.boss ? 100 : fight.elite ? 45 : 18 + random.int(12)) * purse)
    if (fight.boss && run.floor >= FLOORS) {
      run.screen = { kind: 'over', won: true }
      return
    }
    run.screen = { kind: 'reward', reward: { gold, cards: cardChoice(run, random, fight.elite || fight.boss), relic: fight.elite || fight.boss ? freshRelic(run, random) : undefined, taken: false } }
  }
}

/** What the foes did, blow by blow, for the page to show. */
export type Blow = { foe: number; damage?: number; blocked?: number; block?: number; buff?: boolean; debuff?: boolean; thorns?: number }

/** Ends your turn: the hand is put away, each foe does what it showed, and your next turn begins. */
export function endTurn(run: Run): Blow[] {
  if (run.screen.kind !== 'fight') return []
  const fight = run.screen.fight
  const random = luck(run)
  const blows: Blow[] = []
  fight.discard.push(...fight.hand)
  fight.hand = []
  const me = fight.me
  if (me.plating) me.block += me.plating
  // Your debuffs wear off at the end of your turn.
  if (me.weak > 0) me.weak--
  if (me.vulnerable > 0) me.vulnerable--
  fight.foes.forEach((foe, index) => {
    if (foe.hp <= 0) return
    foe.block = 0
    if (foe.poison > 0) {
      foe.hp -= foe.poison
      foe.poison--
      if (foe.hp <= 0) return
    }
    const intent = foe.intent
    const blow: Blow = { foe: index }
    if (intent.block) {
      foe.block += intent.block
      blow.block = intent.block
    }
    if (intent.strength) {
      foe.strength += intent.strength
      blow.buff = true
    }
    if (intent.damage !== undefined) {
      let dealt = 0
      let blocked = 0
      for (let hit = 0; hit < (intent.hits ?? 1); hit++) {
        let amount = intent.damage + foe.strength
        if (foe.weak > 0) amount = Math.floor(amount * 0.75)
        if (me.vulnerable > 0) amount = Math.floor(amount * 1.5)
        const soaked = Math.min(me.block, amount)
        me.block -= soaked
        blocked += soaked
        dealt += amount - soaked
        if (me.thorns) {
          foe.hp -= me.thorns
          blow.thorns = (blow.thorns ?? 0) + me.thorns
        }
      }
      run.hp -= dealt
      blow.damage = dealt
      blow.blocked = blocked
    }
    if (intent.weak) me.weak += intent.weak
    if (intent.vulnerable) me.vulnerable += intent.vulnerable
    if (intent.poison) me.poison += intent.poison
    if (intent.weak || intent.vulnerable || intent.poison) blow.debuff = true
    if (foe.weak > 0) foe.weak--
    if (foe.vulnerable > 0) foe.vulnerable--
    blows.push(blow)
    nextIntent(run, foe, random)
  })
  if (run.hp <= 0) {
    run.screen = { kind: 'over', won: false }
    return blows
  }
  checkFight(run, random)
  if (run.screen.kind === 'fight') startTurn(run, fight, random)
  return blows
}

export function takeReward(run: Run, card?: CardId) {
  if (run.screen.kind !== 'reward' || run.screen.reward.taken) return
  const reward = run.screen.reward
  reward.taken = true
  run.gold += reward.gold
  if (reward.relic) gainRelic(run, reward.relic)
  if (card) run.deck.push({ id: card, up: false })
  leave(run)
}

/** How far a run got, for its score: floors, with a bonus for winning. */
export const scoreOf = (run: Run) => run.floor * 10 + (run.screen.kind === 'over' && run.screen.won ? 100 + run.hp : 0)
