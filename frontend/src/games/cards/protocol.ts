import type { BotSpeed } from './engine/ai-bots'
import type { Scoreboard } from './engine/score-tracker'
import type { TokenSettings } from './engine/token-manager'
import type { CardGameId, Difficulty, GameEnd, Options, Seat, TableEvent } from './engine/types'

/** Someone at the table: a phone (by its lasting player id) or one of the host's bots. */
export type Member = {
  id: string
  name: string
  bot: boolean
  connected: boolean
  /** Played on the host's own device, passed from hand to hand (games with nothing hidden). */
  local?: boolean
}

/** What the host chooses in the lobby, which every phone sees. */
export type LobbySettings = {
  /** None until the host chooses one: a lobby is made first, the game chosen in it. */
  game: CardGameId | null
  options: Partial<Record<CardGameId, Options>>
  tokens: TokenSettings
  botLevel: Difficulty
  botSpeed: BotSpeed
}

/** The game being played, as one phone sees it. */
export type MatchView = {
  game: CardGameId
  seats: Seat[]
  /** The seat of the phone looking, -1 for none. */
  you: number
  view: unknown
  events: TableEvent[]
  startedAt: number
  /** The seat whose clock runs, and until when (ms since 1970). */
  deadline: { seat: number; at: number } | null
  /** Seats played by the computer for a phone that lost its connection. */
  autopilot: number[]
  /** Players whose phone lost its connection: the game waits until the host lets a bot play or they are back. */
  paused: { id: string; name: string }[]
  /** Seats played on this device by several people in turn; [you] is the one whose turn it is. */
  locals?: number[]
  /** The seat of this device's owner, which a board may turn toward while the others play on it too. */
  home?: number
  /** Whether [you] has the turn now. */
  turn?: boolean
}

/** How the last game ended, for the summary in the lobby. */
export type LastResult = { game: CardGameId; seats: Seat[]; end: GameEnd; id: string; startedAt: number; endedAt: number; level: Difficulty }

/** Everything a phone shows: the lobby, the scoreboard, and the game when one is on. */
export type Snapshot = {
  you: string
  host: string
  solo: boolean
  members: Member[]
  settings: LobbySettings
  scores: Scoreboard
  balances: Record<string, number>
  match: MatchView | null
  last: LastResult | null
  /** The lobby's chat, the latest lines. */
  chat: ChatLine[]
  rev: number
}

/** A line of the chat: who wrote it (player id and name), what, and when (ms since 1970). */
export type ChatLine = { seq: number; from: string; name: string; text: string; at: number }

/**
 * From a player's phone to the host. [version] is the version of the games' code (__TABLE_VERSION__):
 * phones with different ones do not play together. Phones from before it send none.
 */
export type ClientMessage =
  | { type: 'HELLO'; id: string; name: string; version?: string }
  | { type: 'ACTION'; action: unknown }
  | { type: 'CHAT'; text: string }
  | { type: 'PING' }
  | { type: 'PONG' }
  | { type: 'REQUEST_SYNC' }
  | { type: 'LEAVE' }

/** From the host to a player's phone. */
export type HostMessage =
  | { type: 'SNAPSHOT'; snapshot: Snapshot; version?: string }
  | { type: 'ERROR'; key: string }
  /** The host does not seat this phone: it runs other games' code. */
  | { type: 'REFUSED'; key: string }
  | { type: 'PING' }
  | { type: 'PONG' }
  | { type: 'BYE' }

export type Message = ClientMessage | HostMessage
