import { AIBotRunner } from './engine/ai-bots'
import { cryptoRng, type Rng } from './engine/card-engine'
import { ScoreTracker } from './engine/score-tracker'
import { checkedTokens, DEFAULT_TOKENS, TokenManager } from './engine/token-manager'
import { checkedOptions, type BaseState, type CardGame, type CardGameId, type Difficulty, type Seat } from './engine/types'
import { CARD_GAMES } from './games'
import type { LastResult, LobbySettings, Member, Snapshot } from './protocol'

/** The names the host's bots start with; the host may rename them. */
export const BOT_NAMES = ['Ace Ada', 'Bluff Bo', 'Captain Clubs', 'Dex Deal', 'Eve Even', 'Flush Flo', 'Gus Gamble', 'Hattie Hearts', 'Ivy Joker']

const DEFAULT_SETTINGS: LobbySettings = { game: 'colormatch', options: {}, tokens: DEFAULT_TOKENS, botLevel: 'medium', botSpeed: 'normal' }

type Match = {
  id: string
  game: CardGame
  seats: Seat[]
  state: BaseState
  startedAt: number
}

/**
 * The card table on the host's phone, or on the only phone in solo play: the members, the lobby's
 * settings, the session's scores and bankrolls, and the game on. Every action, a person's or a
 * bot's, goes through here; after each the host sends every phone its own snapshot.
 */
export class TableHost {
  members: Member[] = []
  settings: LobbySettings = structuredClone(DEFAULT_SETTINGS)
  readonly scores = new ScoreTracker()
  readonly tokens = new TokenManager()
  match: Match | null = null
  last: LastResult | null = null
  private rev = 0
  private bots: AIBotRunner<BaseState, unknown> | null = null
  private clock: ReturnType<typeof setTimeout> | undefined
  private readonly host: string
  private readonly solo: boolean
  private readonly publish: (member: string, snapshot: Snapshot) => void
  private readonly refuse: (member: string, key: string) => void
  private readonly rng: Rng

  constructor(parts: {
    host: Member
    solo: boolean
    settings?: Partial<LobbySettings>
    publish: (member: string, snapshot: Snapshot) => void
    refuse: (member: string, key: string) => void
    rng?: Rng
  }) {
    this.host = parts.host.id
    this.solo = parts.solo
    this.publish = parts.publish
    this.refuse = parts.refuse
    this.rng = parts.rng ?? cryptoRng
    this.members = [parts.host]
    if (parts.settings) this.configure(parts.settings)
  }

  // ---- The lobby ----

  /** A phone joined, or came back with the same player id. */
  join(id: string, name: string) {
    const existing = this.members.find(member => member.id === id)
    const clean = cleanName(name)
    if (existing) Object.assign(existing, { name: clean, connected: true })
    else this.members.push({ id, name: clean, bot: false, connected: true })
    this.scores.rename(id, clean)
    this.changed()
  }

  /** A phone lost its connection: in a game the computer plays its seat until it is back. */
  lost(id: string) {
    const member = this.members.find(each => each.id === id)
    if (!member) return
    member.connected = false
    this.changed()
  }

  /** A phone left for good; its seat stays in a game on, played by the computer. */
  left(id: string) {
    const playing = this.match?.seats.some(seat => seat.id === id)
    if (playing) this.lost(id)
    else {
      this.members = this.members.filter(member => member.id !== id)
      this.changed()
    }
  }

  addBot() {
    if (this.match) return
    const used = new Set(this.members.map(member => member.name))
    const name = BOT_NAMES.find(each => !used.has(each)) ?? `Bot ${this.members.length}`
    this.members.push({ id: `bot-${crypto.randomUUID().slice(0, 8)}`, name, bot: true, connected: true })
    this.changed()
  }

  removeBot(id: string) {
    if (this.match) return
    this.members = this.members.filter(member => !(member.bot && member.id === id))
    this.changed()
  }

  rename(id: string, name: string) {
    const member = this.members.find(each => each.id === id)
    if (!member || (!member.bot && id !== this.host)) return
    member.name = cleanName(name)
    this.scores.rename(id, member.name)
    this.changed()
  }

  configure(settings: Partial<LobbySettings>) {
    const next = { ...this.settings, ...settings }
    if (!(next.game in CARD_GAMES)) next.game = this.settings.game
    next.tokens = checkedTokens(next.tokens)
    if (!['easy', 'medium', 'hard'].includes(next.botLevel)) next.botLevel = 'medium'
    if (!['slow', 'normal', 'fast'].includes(next.botSpeed)) next.botSpeed = 'normal'
    next.options = { ...this.settings.options, ...settings.options }
    this.settings = next
    this.changed()
  }

  resetScores() {
    this.scores.reset()
    this.last = null
    this.changed()
  }

  resetTokens() {
    this.tokens.reset()
    this.changed()
  }

  /** Whether the members fit the chosen game: the key of the reason when not. */
  canStart(): string | undefined {
    const [min, max] = CARD_GAMES[this.settings.game].players
    const count = this.members.length
    if (count < min) return 'cards.errors.tooFew'
    if (count > max) return 'cards.errors.tooMany'
    return undefined
  }

  // ---- The game ----

  start(): string | undefined {
    const problem = this.canStart()
    if (problem || this.match) return problem ?? 'cards.errors.notNow'
    const game = CARD_GAMES[this.settings.game]
    const seats: Seat[] = this.members.map(member => ({ id: member.id, name: member.name, bot: member.bot }))
    const tokens = game.gambling ? this.tokens.stacksFor(seats, this.settings.tokens) : undefined
    const options = checkedOptions(game.options, this.settings.options[game.id])
    const now = Date.now()
    const state = game.setup(seats, options, { rng: this.rng, tokens, now })
    this.match = { id: crypto.randomUUID(), game, seats, state, startedAt: now }
    this.bots = new AIBotRunner({
      game,
      state: () => this.match?.state,
      revision: () => this.rev,
      botLevel: seat => this.botLevel(seat),
      apply: (seat, action) => this.apply(seat, action),
      rng: this.rng,
      speed: () => this.settings.botSpeed,
    })
    this.changed()
    return undefined
  }

  /** The host ends the game where it stands; it counts as played. */
  endMatch() {
    if (!this.match) return
    this.conclude(this.match.game.finish(this.match.state))
  }

  /** An action from [member]'s phone. */
  act(member: string, action: unknown) {
    const seat = this.match?.seats.findIndex(each => each.id === member) ?? -1
    if (!this.match || seat < 0) return this.refuse(member, 'cards.errors.notPlaying')
    this.apply(seat, action, member)
  }

  private apply(seat: number, action: unknown, member?: string) {
    const match = this.match
    if (!match) return
    let error: string | undefined | void
    try {
      error = match.game.act(match.state, seat, action, this.rng, Date.now())
    } catch {
      error = 'cards.errors.notAllowed'
    }
    if (error) {
      if (member) this.refuse(member, error)
      return
    }
    this.changed()
  }

  private botLevel(seat: number): Difficulty | undefined {
    const seatInfo = this.match?.seats[seat]
    if (!seatInfo) return undefined
    if (seatInfo.bot) return this.settings.botLevel
    // A phone that lost its connection is played for until it is back.
    const member = this.members.find(each => each.id === seatInfo.id)
    return !member || !member.connected ? 'medium' : undefined
  }

  private conclude(end: ReturnType<CardGame['finish']>) {
    const match = this.match!
    this.bots?.stop()
    clearTimeout(this.clock)
    this.scores.record(match.game.id, match.seats, end)
    if (match.game.gambling) this.tokens.settle(end, this.settings.tokens)
    this.last = { game: match.game.id, seats: match.seats, end, id: match.id, startedAt: match.startedAt, endedAt: Date.now(), level: this.settings.botLevel }
    this.match = null
    this.bots = null
    // Members who left during the game go now.
    this.members = this.members.filter(member => member.bot || member.connected || member.id === this.host)
    this.changed()
  }

  /** After every change: an ended game is scored, the bots and the clock look again, and every phone hears of it. */
  private changed() {
    this.rev++
    const match = this.match
    if (match) {
      const end = match.game.ended(match.state)
      if (end) return this.conclude(end)
      this.bots?.poke()
      this.schedule()
    }
    this.broadcast()
  }

  private schedule() {
    clearTimeout(this.clock)
    const match = this.match
    const due = match?.game.deadline?.(match.state)
    if (!match || !due) return
    const rev = this.rev
    this.clock = setTimeout(() => {
      if (this.match !== match || this.rev !== rev) return
      this.apply(due.seat, due.action)
    }, Math.max(0, due.deadline - Date.now()))
  }

  broadcast() {
    for (const member of this.members) {
      if (!member.bot && (member.connected || member.id === this.host)) this.publish(member.id, this.snapshot(member.id))
    }
  }

  snapshot(member: string): Snapshot {
    const match = this.match
    let view: Snapshot['match'] = null
    if (match) {
      const you = match.seats.findIndex(seat => seat.id === member)
      const due = match.game.deadline?.(match.state)
      view = {
        game: match.game.id,
        seats: match.seats,
        you,
        view: match.game.view(match.state, you),
        events: match.state.events,
        startedAt: match.startedAt,
        deadline: due ? { seat: due.seat, at: due.deadline } : null,
        autopilot: match.seats.map((_, seat) => seat).filter(seat => !match.seats[seat]!.bot && this.botLevel(seat) !== undefined),
      }
    }
    return {
      you: member,
      host: this.host,
      solo: this.solo,
      members: this.members.map(each => ({ ...each })),
      settings: structuredClone(this.settings),
      scores: structuredClone(this.scores.board),
      balances: { ...this.tokens.balances },
      match: view,
      last: this.last,
      rev: this.rev,
    }
  }

  close() {
    this.bots?.stop()
    clearTimeout(this.clock)
  }

  get gameId(): CardGameId {
    return this.settings.game
  }
}

/** A name as the table shows it: trimmed, at most 24 characters, never empty. */
export function cleanName(name: string): string {
  const trimmed = name.replace(/\s+/g, ' ').trim().slice(0, 24)
  return trimmed || 'Player'
}
