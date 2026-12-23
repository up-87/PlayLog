import { AIBotRunner } from './engine/ai-bots'
import { cryptoRng, type Rng } from './engine/card-engine'
import { ScoreTracker } from './engine/score-tracker'
import { checkedTokens, DEFAULT_TOKENS, TokenManager } from './engine/token-manager'
import { checkedOptions, type BaseState, type CardGame, type Difficulty, type Seat } from './engine/types'
import { CARD_GAMES } from './games'
import { newId } from '../random'
import type { ChatLine, LastResult, LobbySettings, Member, Snapshot } from './protocol'

/** The names the host's bots start with; the host may rename them. */
export const BOT_NAMES = ['Ace Ada', 'Bluff Bo', 'Captain Clubs', 'Dex Deal', 'Eve Even', 'Flush Flo', 'Gus Gamble', 'Hattie Hearts', 'Ivy Joker']

/** How long the table shows a game that just ended, its winner's empty hand and the last card played, before the summary. */
export const END_PAUSE_MS = 2200

const DEFAULT_SETTINGS: LobbySettings = { game: null, options: {}, tokens: DEFAULT_TOKENS, botLevel: 'medium', botSpeed: 'normal' }

type Match = {
  id: string
  game: CardGame
  seats: Seat[]
  state: BaseState
  startedAt: number
  /** Players whose phone lost its connection: the game waits until the host decides. */
  paused: string[]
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
  chat: ChatLine[] = []
  private chatSeq = 0
  private rev = 0
  private bots: AIBotRunner<BaseState, unknown> | null = null
  private clock: ReturnType<typeof setTimeout> | undefined
  /** Held while the solo player has the settings open over the table. */
  private held = false
  /** A game just ended: its last moves stay in sight a moment before it is scored and the summary shows. */
  private ending: ReturnType<typeof setTimeout> | undefined
  private readonly endPause: number
  private readonly host: string
  private readonly solo: boolean
  private readonly publish: (member: string, snapshot: Snapshot) => void
  private readonly refuse: (member: string, key: string) => void
  private readonly rng: Rng
  /** Players the host let a bot play for while their phone is away. */
  private readonly stand = new Set<string>()
  /** The seat on the host's device that moved last, while several people play on it. */
  private lastLocal = -1

  constructor(parts: {
    host: Member
    solo: boolean
    settings?: Partial<LobbySettings>
    publish: (member: string, snapshot: Snapshot) => void
    refuse: (member: string, key: string) => void
    rng?: Rng
    /** How long an ended game stays on the table before it is scored (ms); 0 scores it at once. */
    endPause?: number
  }) {
    this.endPause = parts.endPause ?? END_PAUSE_MS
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
    // Back in its seat: the game goes on, and the bot standing in steps aside.
    this.stand.delete(id)
    if (this.match) this.match.paused = this.match.paused.filter(each => each !== id)
    this.changed()
  }

  /** A phone lost its connection: a game on waits for it until the host lets a bot play or it comes back. */
  lost(id: string) {
    const member = this.members.find(each => each.id === id)
    if (!member || !member.connected) return
    member.connected = false
    const match = this.match
    if (match && this.seated(id) && !this.stand.has(id) && !match.paused.includes(id)) {
      match.paused.push(id)
      this.bots?.stop()
      clearTimeout(this.clock)
    }
    this.changed()
  }

  /** A phone left for good; its seat stays in a game on, played by the computer without asking. */
  left(id: string) {
    if (this.seated(id)) {
      this.stand.add(id)
      if (this.match) this.match.paused = this.match.paused.filter(each => each !== id)
      const member = this.members.find(each => each.id === id)
      if (member) member.connected = false
      this.changed()
    } else {
      this.members = this.members.filter(member => member.id !== id)
      this.changed()
    }
  }

  /** The host lets a bot play for [id] while its phone is away; the game goes on. */
  botFor(id: string) {
    const match = this.match
    if (!match?.paused.includes(id)) return
    this.stand.add(id)
    match.paused = match.paused.filter(each => each !== id)
    this.changed()
  }

  private seated(id: string) {
    return !!this.match?.seats.some(seat => seat.id === id)
  }

  addBot() {
    if (this.match) return
    const used = new Set(this.members.map(member => member.name))
    const name = BOT_NAMES.find(each => !used.has(each)) ?? `Bot ${this.members.length}`
    this.members.push({ id: `bot-${newId().slice(0, 8)}`, name, bot: true, connected: true })
    this.changed()
  }

  removeBot(id: string) {
    if (this.match) return
    this.members = this.members.filter(member => !(member.bot && member.id === id))
    this.changed()
  }

  /**
   * The people besides the host who play on the host's own device, passing it on (games with
   * nothing hidden): exactly [names], kept in their order; only between games.
   */
  setLocals(names: string[]) {
    if (this.match) return
    const before = this.members.filter(member => member.local)
    this.members = this.members.filter(member => !member.local)
    // After the host, before the bots: people sit first.
    const at = this.members.findIndex(member => member.id === this.host) + 1
    const locals = names.map((name, index) => {
      const id = `local-${index + 1}`
      const clean = cleanName(name)
      if (before.some(member => member.id === id)) this.scores.rename(id, clean)
      return { id, name: clean, bot: false, connected: true, local: true }
    })
    this.members.splice(at, 0, ...locals)
    this.changed()
  }

  rename(id: string, name: string) {
    const member = this.members.find(each => each.id === id)
    if (!member || (!member.bot && !member.local && id !== this.host)) return
    member.name = cleanName(name)
    this.scores.rename(id, member.name)
    // A game on shows the new name at once.
    for (const seat of [...(this.match?.seats ?? []), ...(this.match?.state.seats ?? [])]) if (seat.id === id) seat.name = member.name
    this.changed()
  }

  configure(settings: Partial<LobbySettings>) {
    const next = { ...this.settings, ...settings }
    if (next.game !== null && !(next.game in CARD_GAMES)) next.game = this.settings.game
    next.tokens = checkedTokens(next.tokens)
    if (!['easy', 'medium', 'hard'].includes(next.botLevel)) next.botLevel = 'medium'
    if (!['slow', 'normal', 'fast'].includes(next.botSpeed)) next.botSpeed = 'normal'
    next.options = { ...this.settings.options, ...settings.options }
    this.settings = next
    this.changed()
  }

  /** A line [member] wrote in the chat: at most 200 characters; the last 50 lines are kept. */
  say(member: string, text: string) {
    const from = this.members.find(each => each.id === member)
    const clean = String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 200)
    if (!from || from.bot || !clean) return
    this.chat = [...this.chat.slice(-49), { seq: ++this.chatSeq, from: member, name: from.name, text: clean, at: Date.now() }]
    // Only the phones hear of it: the game and its bots go on as they were.
    this.broadcast()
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

  /** Whether the people at the table fit the chosen game (bots take the empty seats): the key of the reason when not. */
  canStart(): string | undefined {
    if (!this.settings.game) return 'cards.errors.chooseGame'
    const [, max] = CARD_GAMES[this.settings.game].players
    return this.members.filter(member => !member.bot).length > max ? 'cards.errors.tooMany' : undefined
  }

  /** Who plays [game]: everyone, then the bots in their order as far as there are seats, bots added up to what it needs. */
  private seatsFor(game: CardGame): Seat[] {
    const [min, max] = game.players
    const humans = this.members.filter(member => !member.bot).length
    while (this.members.length < min) this.addBot()
    let bots = Math.max(0, Math.min(max, Math.max(min, this.members.length)) - humans)
    return this.members
      .filter(member => !member.bot || bots-- > 0)
      .map(member => ({ id: member.id, name: member.name, bot: member.bot }))
  }

  // ---- The game ----

  start(): string | undefined {
    const problem = this.canStart()
    if (problem || this.match || !this.settings.game) return problem ?? 'cards.errors.notNow'
    const game = CARD_GAMES[this.settings.game]
    const seats = this.seatsFor(game)
    const tokens = game.gambling ? this.tokens.stacksFor(seats, this.settings.tokens) : undefined
    const options = checkedOptions(game.options, this.settings.options[game.id])
    const now = Date.now()
    const state = game.setup(seats, options, { rng: this.rng, tokens, now, botLevel: this.settings.botLevel, botSpeed: this.settings.botSpeed })
    this.stand.clear()
    this.lastLocal = seats.findIndex(seat => seat.id === this.host)
    this.match = { id: newId(), game, seats, state, startedAt: now, paused: [] }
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

  /** Drops the game on without scoring it: solo play deals anew with another number of bots. */
  abandon() {
    if (!this.match) return
    this.bots?.stop()
    clearTimeout(this.clock)
    clearTimeout(this.ending)
    this.ending = undefined
    this.match = null
    this.bots = null
    this.changed()
  }

  /** Exactly [count] bots at the table, those there first kept; only between games. */
  setBots(count: number) {
    if (this.match) return
    const bots = this.members.filter(member => member.bot)
    const kept = new Set(bots.slice(0, count).map(bot => bot.id))
    this.members = this.members.filter(member => !member.bot || kept.has(member.id))
    for (let i = bots.length; i < count; i++) this.addBot()
    this.changed()
  }

  /**
   * Solo, while the settings lie over the table: no bot moves and no clock runs; let go, the game
   * goes on (a bot thinks afresh, a pause between tricks that ran out ends at once).
   */
  hold(on: boolean) {
    if (this.held === on) return
    this.held = on
    if (on) {
      this.bots?.stop()
      clearTimeout(this.clock)
    } else if (this.match && !this.match.paused.length && !this.ending) {
      this.bots?.poke()
      this.schedule()
    }
  }

  /** The host ends the game where it stands; it counts as played. */
  endMatch() {
    if (!this.match) return
    this.conclude(this.match.game.ended(this.match.state) ?? this.match.game.finish(this.match.state))
  }

  /** An action from [member]'s phone. */
  act(member: string, action: unknown) {
    const seat = this.actor(member)
    if (!this.match || seat < 0) return this.refuse(member, 'cards.errors.notPlaying')
    if (this.match.paused.length) return this.refuse(member, 'cards.errors.paused')
    if (this.ending) return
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
    if (member) this.lastLocal = seat
    this.changed()
  }

  /** The seats played on the host's device: the host's own and those of the people passing it on; none without such people. */
  private localSeats(): number[] {
    const match = this.match
    if (!match?.game.open || !this.members.some(member => member.local)) return []
    const here = new Set([this.host, ...this.members.filter(member => member.local).map(member => member.id)])
    return match.seats.map((_, seat) => seat).filter(seat => here.has(match.seats[seat]!.id))
  }

  /**
   * Whose seat [member]'s device plays: its own, but on the host's device, shared, the seat of the
   * one whose turn it is there, else the one that moved last.
   */
  private actor(member: string): number {
    const match = this.match
    if (!match) return -1
    const own = match.seats.findIndex(seat => seat.id === member)
    const locals = member === this.host ? this.localSeats() : []
    if (!locals.length) return own
    const turn = match.game.waiting(match.state).find(seat => locals.includes(seat))
    if (turn !== undefined) return turn
    return locals.includes(this.lastLocal) ? this.lastLocal : own
  }

  private botLevel(seat: number): Difficulty | undefined {
    const seatInfo = this.match?.seats[seat]
    if (!seatInfo) return undefined
    if (seatInfo.bot) return this.settings.botLevel
    // A phone away, once the host let a bot stand in, is played for until it is back.
    const member = this.members.find(each => each.id === seatInfo.id)
    return (!member || !member.connected) && this.stand.has(seatInfo.id) ? 'medium' : undefined
  }

  private conclude(end: ReturnType<CardGame['finish']>) {
    const match = this.match!
    this.bots?.stop()
    clearTimeout(this.clock)
    clearTimeout(this.ending)
    this.ending = undefined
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
      if (end && this.endPause <= 0) return this.conclude(end)
      if (end) {
        // The last card lands and the empty hand shows first; nobody moves meanwhile, then the game is scored.
        if (!this.ending) {
          this.bots?.stop()
          clearTimeout(this.clock)
          this.ending = setTimeout(() => {
            this.ending = undefined
            if (this.match === match) this.conclude(match.game.ended(match.state) ?? end)
          }, this.endPause)
        }
        return this.broadcast()
      }
      // Paused or held, nobody moves and no clock runs.
      if (!match.paused.length && !this.held) {
        this.bots?.poke()
        this.schedule()
      }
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
      if (!member.bot && !member.local && (member.connected || member.id === this.host)) this.publish(member.id, this.snapshot(member.id))
    }
  }

  snapshot(member: string): Snapshot {
    const match = this.match
    let view: Snapshot['match'] = null
    if (match) {
      const you = this.actor(member)
      const locals = member === this.host ? this.localSeats() : []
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
        paused: match.paused.map(id => ({ id, name: this.members.find(each => each.id === id)?.name ?? '' })),
        ...(locals.length
          ? { locals, home: match.seats.findIndex(seat => seat.id === member), turn: match.game.waiting(match.state).includes(you) }
          : {}),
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
      chat: this.chat,
      rev: this.rev,
    }
  }

  close() {
    this.bots?.stop()
    clearTimeout(this.clock)
    clearTimeout(this.ending)
  }

}

/** A name as the table shows it: trimmed, at most 24 characters, never empty. */
export function cleanName(name: string): string {
  const trimmed = name.replace(/\s+/g, ' ').trim().slice(0, 24)
  return trimmed || 'Player'
}
