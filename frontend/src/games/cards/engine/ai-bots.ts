import { bestPokerHand, evaluateBrag, shuffle, standardDeck, type Card, type Rng } from './card-engine'
import { options as betOptions, potTotal, type BetAction, type PokerState } from './betting'
import type { BaseState, CardGame, Difficulty } from './types'

/** How long a bot thinks before it moves, at normal speed. */
export const THINKING_MS: readonly [number, number] = [600, 1200]
export type BotSpeed = 'slow' | 'normal' | 'fast'
export const BOT_SPEEDS: readonly BotSpeed[] = ['slow', 'normal', 'fast']
const SPEED_FACTOR: Record<BotSpeed, number> = { slow: 1.6, normal: 1, fast: 0.4 }
/** How long a card flies at the table, and the step between two cards dealt (ui/flights). */
export const FLIGHT_MS = 380
export const DEAL_STEP_MS = 45
/**
 * The time a fresh deal takes to fly round the table. Bots wait for it, and for a card in flight,
 * whether the cards fly or not (reduced motion), so the game is never quicker without them.
 */
const dealMs = (seats: number) => DEAL_STEP_MS * 8 * seats + FLIGHT_MS

/**
 * Runs the bots on the host. After every change of the table it asks the game whose move it waits
 * for; the first bot (or player on autopilot) with a move gets it played after a thinking pause.
 * Every bot decision is made here and nowhere else, so all phones see the same game.
 */
export class AIBotRunner<S extends BaseState, A> {
  private timer: ReturnType<typeof setTimeout> | undefined
  private planned: { seat: number; revision: number } | undefined
  /** The game last dealt, and until when its cards are on their way round the table. */
  private dealt: S | undefined
  private dealUntil = 0

  private readonly game: CardGame<S, A>
  private readonly state: () => S | undefined
  /** Grows with every change of the game, so a plan made before a change is dropped. */
  private readonly revision: () => number
  /** Whether [seat] is played by the computer, and how well. */
  private readonly botLevel: (seat: number) => Difficulty | undefined
  private readonly apply: (seat: number, action: A) => void
  private readonly rng: Rng
  private readonly speed: () => BotSpeed

  constructor(parts: {
    game: CardGame<S, A>
    state: () => S | undefined
    revision: () => number
    botLevel: (seat: number) => Difficulty | undefined
    apply: (seat: number, action: A) => void
    rng: Rng
    speed: () => BotSpeed
  }) {
    this.game = parts.game
    this.state = parts.state
    this.revision = parts.revision
    this.botLevel = parts.botLevel
    this.apply = parts.apply
    this.rng = parts.rng
    this.speed = parts.speed
  }

  /** Looks again whether a bot is to move; called after every change of the game. */
  poke() {
    const state = this.state()
    if (!state || this.game.ended(state)) return this.stop()
    // A plan made on the same state stays; a changed table is looked at anew.
    if (this.planned && this.planned.revision === this.revision()) return
    this.stop()
    if (state !== this.dealt) {
      this.dealt = state
      this.dealUntil = Date.now() + dealMs(state.seats.length)
    }
    for (const seat of this.game.waiting(state)) {
      const level = seat >= 0 ? this.botLevel(seat) : undefined
      if (!level) continue
      const action = this.game.bot(state, seat, level, this.rng)
      if (action === undefined) continue
      const [low, high] = THINKING_MS
      const least = this.game.minThinkingMs?.(state, seat, this.rng) ?? 0
      const thinking = (low + this.rng.next() * (high - low)) * SPEED_FACTOR[this.speed()]
      // A game that leaves people time to act in between: never quicker than that, whatever the speed.
      const paced = least > 0 ? Math.max(thinking, least + this.rng.next() * 400) : thinking
      const delay = Math.max(paced, FLIGHT_MS + 120, this.dealUntil - Date.now())
      const revision = this.revision()
      const planned = { seat, revision }
      this.planned = planned
      const play = (chosen: A | undefined, wait: number) => {
        // Stopped, or another plan made meanwhile.
        if (this.planned !== planned) return
        this.timer = setTimeout(() => {
          this.planned = undefined
          this.timer = undefined
          // The table may have moved on meanwhile; then the bot thinks again.
          if (this.state() !== state || this.revision() !== revision) return this.poke()
          if (chosen !== undefined) this.apply(seat, chosen)
        }, wait)
      }
      if (action instanceof Promise) {
        // Thinking long counts as the pause.
        const begun = Date.now()
        void action.then(chosen => play(chosen, Math.max(0, delay - (Date.now() - begun))), () => play(undefined, 0))
      } else play(action, delay)
      return
    }
  }

  stop() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
    this.planned = undefined
  }
}

// ---- Poker: how strong a hand is, and what to do with it ----

/**
 * The share of the pot [hole] wins against [opponents] random hands, by playing the rest out
 * [rounds] times: with [community] cards still to come up to five, or none in draw poker.
 */
export function pokerEquity(hole: Card[], community: Card[], opponents: number, rng: Rng, rounds = 160, communitySize = 5): number {
  const known = new Set([...hole, ...community].map(card => `${card.suit}${card.rank}`))
  const rest = standardDeck().filter(card => !known.has(`${card.suit}${card.rank}`))
  const handSize = hole.length
  let won = 0
  for (let round = 0; round < rounds; round++) {
    shuffle(rest, rng)
    let next = 0
    const board = [...community]
    while (board.length < communitySize) board.push(rest[next++]!)
    const mine = bestPokerHand([...hole, ...board]).score
    let best = true
    let ties = 1
    for (let opponent = 0; opponent < opponents && best; opponent++) {
      const theirs = bestPokerHand([...rest.slice(next, next + handSize), ...board]).score
      next += handSize
      if (theirs > mine) best = false
      else if (theirs === mine) ties++
    }
    if (best) won += 1 / ties
  }
  return won / rounds
}

/** The same for three-card brag. */
export function bragEquity(hand: Card[], opponents: number, rng: Rng, rounds = 200): number {
  const known = new Set(hand.map(card => `${card.suit}${card.rank}`))
  const rest = standardDeck().filter(card => !known.has(`${card.suit}${card.rank}`))
  const mine = evaluateBrag(hand).score
  let won = 0
  for (let round = 0; round < rounds; round++) {
    shuffle(rest, rng)
    let best = true
    for (let opponent = 0; opponent < opponents && best; opponent++) {
      if (evaluateBrag(rest.slice(opponent * 3, opponent * 3 + 3)).score > mine) best = false
    }
    if (best) won++
  }
  return won / rounds
}

/**
 * A poker bot's bet: it compares its chance to win with the price of calling (pot odds), raises
 * strong hands, and bluffs now and then on medium and hard. On easy it plays loose and passive.
 */
export function pokerBet(state: PokerState, seat: number, equity: number, difficulty: Difficulty, rng: Rng): BetAction {
  const can = betOptions(state, seat)
  const pot = potTotal(state.betting)
  const odds = can.toCall > 0 ? can.toCall / (pot + can.toCall) : 0
  const raiseTo = (share: number) => {
    const wanted = state.betting.highBet + Math.max(state.betting.unit, Math.round(pot * share))
    return Math.max(can.minTo, Math.min(can.maxTo, wanted))
  }
  const passive = (): BetAction => (can.canCheck ? { type: 'check' } : { type: 'call' })
  if (difficulty === 'easy') {
    if (can.canRaise && equity > 0.75 && rng.next() < 0.5) return { type: 'raise', to: raiseTo(0.5) }
    if (can.canCheck) return { type: 'check' }
    return equity + rng.next() * 0.3 > odds + 0.05 || rng.next() < 0.2 ? { type: 'call' } : { type: 'fold' }
  }
  const bluffs = difficulty === 'hard' ? 0.08 : 0.05
  const margin = difficulty === 'hard' ? 0.02 : 0.06
  if (can.canRaise && (equity > 0.7 || (equity > 0.55 && rng.next() < 0.5))) return { type: 'raise', to: raiseTo(equity > 0.85 ? 1 : 0.6) }
  if (can.canRaise && can.canCheck && rng.next() < bluffs) return { type: 'raise', to: raiseTo(0.5) }
  if (can.canCheck) return { type: 'check' }
  // A call that would cost most of the stack wants a better hand.
  const stack = state.bank.stacks[seat]!
  const risky = can.toCall > stack * 0.5 ? 0.1 : 0
  if (equity >= odds + margin + risky) return passive()
  return { type: 'fold' }
}
