import { reactive } from 'vue'
import type { LobbySettings, Message, Snapshot } from './protocol'
import { cleanName, TableHost } from './table'
import { ClientHub, HostHub, type LinkStatus, type PeerLink } from './network/webrtc-hub'
import { closeRoom, fetchOffer, leaveAnswer, openRoom, relayAvailable, renewRoom, takeAnswer, type Room } from './network/relay'
import { decodeSignal } from './network/sdp'
import { openTable, tableDoor } from '../table-door'
import type { CardGameId, Difficulty, Options } from './engine/types'
import { decodeRules } from './engine/rulesCode'
import { CARD_GAMES } from './games'
import { newId } from '../random'

/**
 * The card table session of this tab. It lives outside the page, so the table and its connections
 * stay while the page is shown anew (an invite link opened over it, or a visit to another page of
 * PlayLog), and goes only when the player leaves or disconnects.
 */

export type Role = 'solo' | 'host' | 'client'
export type JoinStatus = 'idle' | 'answering' | 'queued' | 'waiting' | 'connected' | 'lost' | 'closed'

export const session = reactive({
  role: null as Role | null,
  name: '',
  snapshot: null as Snapshot | null,
  /** The host's open invite. */
  invite: '',
  inviteBusy: false,
  room: null as Room | null,
  relay: false,
  /** The player's answer to show the host. */
  answer: '',
  /** The answer went to the host through a room: nothing to show, only to wait. */
  viaRoom: false,
  join: 'idle' as JoinStatus,
  /** An offer from an invite link, waiting for the player's name. */
  invitedWith: '',
  /** A room code from an invite link, waiting for the player's name. */
  invitedRoom: '',
  /** A player whose connection was lost reads the host's new invite to come back to its seat. */
  rejoining: false,
  /** A text key to show once, e.g. why a code was refused. */
  notice: '',
  noticeSeq: 0,
  /** Solo: whether the player has acted in the game on, so dealing anew would drop something. */
  soloPlayed: false,
})

const STORAGE_ID = 'playlog.cards.playerId'
const STORAGE_NAME = 'playlog.cards.name'
const STORAGE_SETTINGS = 'playlog.cards.settings'
const CHANNEL = 'playlog-cards'
/** The version of the games' code: a host seats only phones with the same, and a player plays only with such a host. */
// Builds and tests set it; the dev server does not replace it, and phones on one dev server match anyway.
export const TABLE_VERSION = typeof __TABLE_VERSION__ === 'string' ? __TABLE_VERSION__ : 'dev'

let table: TableHost | null = null
let hostHub: HostHub | null = null
let clientHub: ClientHub | null = null
const links = new Map<string, PeerLink>()
let roomTimer: ReturnType<typeof setInterval> | undefined
let wakeLock: { release(): Promise<void> } | null = null
let broadcast: BroadcastChannel | null = null

/** This phone's lasting player id. */
export function playerId(): string {
  try {
    let id = localStorage.getItem(STORAGE_ID)
    if (!id) {
      id = newId()
      localStorage.setItem(STORAGE_ID, id)
    }
    return id
  } catch {
    return (session as unknown as { fallbackId?: string }).fallbackId ??= newId()
  }
}

/** The name entered last on this phone, if any. */
export function storedName(): string {
  try {
    return localStorage.getItem(STORAGE_NAME) ?? ''
  } catch {
    return ''
  }
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Then it is asked again next time.
  }
}

function storedSettings(): Partial<LobbySettings> | undefined {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_SETTINGS) ?? 'null') ?? undefined
  } catch {
    return undefined
  }
}

/** The bots' strength solo, as the title screen chooses it: kept with the table's settings, and applied to a table on. */
export function soloBotLevel(): Difficulty {
  const level = storedSettings()?.botLevel
  return level === 'easy' || level === 'hard' ? level : 'medium'
}
export function setSoloBotLevel(level: Difficulty) {
  remember(STORAGE_SETTINGS, JSON.stringify({ ...storedSettings(), botLevel: level }))
  if (session.role === 'solo') table?.configure({ botLevel: level })
}

export function notify(key: string) {
  session.notice = key
  session.noticeSeq++
}

// ---- Starting ----

/** The rules of a shared link for [game], once: decoded, or undefined (none, another game's, or not a code). */
function linkRules(game: string | undefined): Options | undefined {
  const code = tableDoor.rules
  if (!code || !game || !(game in CARD_GAMES)) return undefined
  tableDoor.rules = ''
  const options = decodeRules(CARD_GAMES[game as CardGameId].options, code)
  notify(options ? 'cards.rulesCode.fromLink' : 'cards.rulesCode.wrong')
  return options
}

/** [settings] with the rules of a shared link for its game, if there are any. */
function withLinkRules<T extends { game: CardGameId | null; options?: Partial<Record<CardGameId, Options>> }>(settings: T): T {
  const options = linkRules(settings.game ?? undefined)
  return options && settings.game ? { ...settings, options: { ...settings.options, [settings.game]: options } } : settings
}

/** A solo game of [game] taken up again: the rules of a shared link hold from its next deal. */
export function takeLinkRules(game: CardGameId) {
  const options = linkRules(game)
  if (options && table) table.configure({ options: { [game]: options } })
}

function hostTable(name: string, solo: boolean, game?: string) {
  const me = { id: playerId(), name: cleanName(name), bot: false, connected: true }
  session.name = me.name
  remember(STORAGE_NAME, me.name)
  table = new TableHost({
    host: me,
    solo,
    // A lobby is made first and the game chosen in it; a game's page chooses its own.
    settings: withLinkRules({ ...storedSettings(), game: game && game in CARD_GAMES ? (game as CardGameId) : null }),
    publish: (member, snapshot) => {
      if (member === me.id) {
        session.snapshot = structuredClone(snapshot)
        remember(STORAGE_SETTINGS, JSON.stringify(snapshot.settings))
      } else links.get(member)?.send({ type: 'SNAPSHOT', snapshot, version: TABLE_VERSION })
    },
    refuse: (member, key) => {
      if (member === me.id) notify(key)
      else links.get(member)?.send({ type: 'ERROR', key })
    },
  })
  return table
}

const STORAGE_BOTS = 'playlog.cards.bots.'

/** The fewest and most bots [game] takes beside the [people] playing on this phone. */
export function botRange(game: CardGameId, people = 1 + soloPeople(game)): [number, number] {
  const [min, max] = CARD_GAMES[game].players
  return [Math.max(0, min - people), Math.max(0, max - people)]
}

const STORAGE_PEOPLE = 'playlog.cards.people.'
const STORAGE_PEOPLE_NAMES = 'playlog.cards.peopleNames'

/** How many people besides its owner play [game] on this phone, passing it on: games with nothing hidden only. */
export function soloPeople(game: CardGameId): number {
  if (!CARD_GAMES[game].open) return 0
  let stored = NaN
  try { stored = Number(localStorage.getItem(STORAGE_PEOPLE + game) ?? 0) } catch { /* Then none. */ }
  return Math.min(CARD_GAMES[game].players[1] - 1, Math.max(0, Number.isInteger(stored) ? stored : 0))
}

/** The names of the people passing this phone on, as entered last; [fallback] names the others. */
export function peopleNames(count: number, fallback: (index: number) => string = index => `Player ${index + 2}`): string[] {
  let stored: unknown = []
  try { stored = JSON.parse(localStorage.getItem(STORAGE_PEOPLE_NAMES) ?? '[]') } catch { /* Then the fallbacks. */ }
  const names = Array.isArray(stored) ? stored : []
  return Array.from({ length: count }, (_, index) => (typeof names[index] === 'string' && names[index].trim()) || fallback(index))
}

/** Solo: [count] people besides the owner on this phone from now on, the game dealt anew if one is on. */
export function seatSoloPeople(count: number, fallback?: (index: number) => string) {
  const game = table?.settings.game as CardGameId | undefined
  if (session.role !== 'solo' || !table || !game || !CARD_GAMES[game].open) return
  const people = Math.min(CARD_GAMES[game].players[1] - 1, Math.max(0, count))
  remember(STORAGE_PEOPLE + game, String(people))
  const deal = !!table.match
  table.abandon()
  const names = peopleNames(people, fallback)
  remember(STORAGE_PEOPLE_NAMES, JSON.stringify([...names, ...peopleNames(8).slice(people).filter(name => !/^Player \d+$/.test(name))].slice(0, 8)))
  table.setLocals(names)
  table.setBots(soloBots(game))
  if (deal) table.start()
  session.soloPlayed = false
}

/** Names the [index]th person passing this phone on, kept for next time. */
export function renamePerson(index: number, name: string) {
  let names: unknown = []
  try { names = JSON.parse(localStorage.getItem(STORAGE_PEOPLE_NAMES) ?? '[]') } catch { /* Start afresh. */ }
  const list = Array.isArray(names) ? names : []
  list[index] = cleanName(name)
  remember(STORAGE_PEOPLE_NAMES, JSON.stringify(list))
  table?.rename(`local-${index + 1}`, name)
}

/** How many bots play [game] solo: the number set last on this phone, else three where it fits. */
export function soloBots(game: CardGameId): number {
  const [min, max] = botRange(game)
  // Its bots play inside the game, as many as its rules say.
  if (CARD_GAMES[game].crowd) return min
  let stored = NaN
  try { stored = Number(localStorage.getItem(STORAGE_BOTS + game) ?? NaN) } catch { /* Then three. */ }
  return Math.min(max, Math.max(min, Number.isInteger(stored) ? stored : 3))
}

/** The player's name in solo play, never asked: the one entered last, else [fallback]. */
export function soloName(fallback: string): string {
  return storedName() || fallback
}

/**
 * Solo: this phone and the computer's bots, no connection needed. The game is dealt at once, unless
 * [deal] is false (the settings come first); when it ends, the same game is dealt again by [againSolo].
 */
export function startSolo(name: string, game: CardGameId, deal = true) {
  leave()
  openTable(game)
  session.role = 'solo'
  const host = hostTable(name, true, game)
  host.setLocals(peopleNames(soloPeople(game)))
  host.setBots(soloBots(game))
  if (deal) host.start()
  session.soloPlayed = false
}

/** [bots] within what [game] seats, kept for next time. */
function keepBots(game: CardGameId, bots: number): number {
  const [min, max] = botRange(game)
  const kept = Math.min(max, Math.max(min, bots))
  remember(STORAGE_BOTS + game, String(kept))
  return kept
}

/** Solo, with no game on: [bots] bots at the table for the next deal, nothing dealt. */
export function seatSoloBots(bots: number) {
  const game = table?.settings.game as CardGameId | undefined
  if (session.role !== 'solo' || !table || !game || table.match) return
  table.setBots(keepBots(game, bots))
}

/** Solo: the game anew with [bots] bots, the one on dropped unscored; the number is kept for next time. */
export function againSolo(bots?: number) {
  const game = table?.settings.game
  if (session.role !== 'solo' || !table || !game) return
  if (bots !== undefined) bots = keepBots(game as CardGameId, bots)
  table.abandon()
  table.setBots(bots ?? soloBots(game))
  table.start()
  session.soloPlayed = false
}

/** Hosting: the lobby opens at once, with an invite for the first player. */
export function startHost(name: string, game?: string) {
  leave()
  openTable(game)
  session.role = 'host'
  hostTable(name, false, game)
  hostHub = new HostHub()
  hostHub.onLink = link => welcome(link)
  void keepAwake()
  const hub = hostHub
  // Online, a room opens at once: players then need only its four letters, or its QR code or link.
  void Promise.all([refreshInvite(), relayAvailable()]).then(([, online]) => {
    if (hostHub !== hub) return
    session.relay = online
    if (online) void openRoomCode()
  })
}

/** A player's link opened: it says who it is, then plays. */
function welcome(link: PeerLink) {
  let member: string | undefined
  link.onMessage = (message: Message) => {
    if (!table) return
    switch (message.type) {
      case 'HELLO': {
        if (message.version !== TABLE_VERSION) {
          // Another version of the games: it would misread the table. A phone from before versions knows only goodbyes.
          link.send(message.version ? { type: 'REFUSED', key: 'cards.pair.errors.versionClient' } : { type: 'BYE' })
          notify('cards.pair.errors.versionHost')
          setTimeout(() => link.close(), 500)
          return
        }
        member = message.id
        const previous = links.get(member)
        if (previous && previous !== link) previous.close()
        links.set(member, link)
        table.join(member, message.name)
        break
      }
      case 'ACTION':
        if (member) table.act(member, message.action)
        break
      case 'CHAT':
        if (member) table.say(member, message.text)
        break
      case 'REQUEST_SYNC':
        if (member) link.send({ type: 'SNAPSHOT', snapshot: table.snapshot(member), version: TABLE_VERSION })
        break
      case 'LEAVE':
        if (member) {
          links.delete(member)
          table.left(member)
        }
        link.close()
        break
    }
  }
  link.onStatus = (status: LinkStatus) => {
    if (!table || !member) return
    if (status === 'lost' || status === 'closed') {
      if (status === 'closed' && links.get(member) === link) links.delete(member)
      table.lost(member)
    } else if (status === 'open') table.join(member, table.members.find(each => each.id === member)?.name ?? 'Player')
  }
}

/** A new invite for the next player, also into the room if there is one. */
export async function refreshInvite() {
  if (!hostHub) return
  session.inviteBusy = true
  try {
    session.invite = await hostHub.newInvite()
    if (session.room) await renewRoom(session.room, session.invite).catch(() => undefined)
  } finally {
    session.inviteBusy = false
  }
}

/** The host takes a player's answer, pasted, scanned, heard or from a link. */
export async function acceptAnswer(input: string): Promise<boolean> {
  if (!hostHub) {
    notify('cards.pair.errors.notHosting')
    return false
  }
  const problem = await hostHub.acceptAnswer(input)
  if (problem) notify(problem)
  // The answered invite is used up: the next player gets a new one at once.
  else void refreshInvite()
  return !problem
}

/** Opens a room code for the open invite, and waits there for answers. */
export async function openRoomCode() {
  if (!hostHub || !session.invite || session.room) return
  try {
    session.room = (await openRoom(session.invite)) ?? null
  } catch {
    session.room = null
  }
  if (!session.room) {
    session.relay = false
    return notify('cards.pair.errors.relayDown')
  }
  clearInterval(roomTimer)
  roomTimer = setInterval(async () => {
    if (!session.room) return clearInterval(roomTimer)
    const answer = await takeAnswer(session.room).catch(() => undefined)
    if (answer) await acceptAnswer(answer)
  }, 2500)
}

// ---- Joining ----

/** A player answers the host's offer (a code or an invite link); the answer then goes back to the host. */
export async function answerOffer(name: string, input: string, viaRoom = false): Promise<string | undefined> {
  if (!decodeSignal(input) || decodeSignal(input)?.kind !== 'offer') {
    notify('cards.pair.errors.notAnOffer')
    return undefined
  }
  if (session.rejoining) quietly()
  else leave()
  tableDoor.open = true
  session.rejoining = false
  session.role = 'client'
  session.viaRoom = viaRoom
  session.name = cleanName(name)
  remember(STORAGE_NAME, session.name)
  session.join = 'answering'
  clientHub = new ClientHub()
  const result = await clientHub.answer(input)
  if ('error' in result) {
    notify(result.error)
    session.join = 'idle'
    session.role = null
    return undefined
  }
  session.answer = result.code
  session.join = 'waiting'
  const link = result.link
  link.onStatus = status => {
    if (status === 'open') {
      session.join = 'connected'
      link.send({ type: 'HELLO', id: playerId(), name: session.name, version: TABLE_VERSION })
    } else session.join = status === 'lost' ? 'lost' : status === 'closed' ? 'closed' : session.join
  }
  link.onMessage = message => {
    if (message.type === 'SNAPSHOT' && message.version !== TABLE_VERSION) {
      // A host from before versions seats anyone: this phone leaves by itself.
      leave()
      notify('cards.pair.errors.versionClient')
    } else if (message.type === 'SNAPSHOT') session.snapshot = message.snapshot
    else if (message.type === 'REFUSED') {
      leave()
      notify(message.key)
    } else if (message.type === 'ERROR') notify(message.key)
    else if (message.type === 'BYE') {
      notify('cards.pair.hostLeft')
      leave()
    }
  }
  return result.code
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
/** How long a player waits in a room while others join first. */
const ROOM_PATIENCE = 30000

/**
 * Joins by a room code: the offer comes from the room and the answer goes back there. When
 * another player answered the same offer first, it waits for the host's next one and tries again.
 */
export async function joinRoom(name: string, code: string): Promise<boolean> {
  const room = code.trim().toUpperCase()
  const until = Date.now() + ROOM_PATIENCE
  let taken = -1
  while (Date.now() < until) {
    let offer: { offer: string; version: number } | undefined
    try {
      offer = await fetchOffer(room)
    } catch {
      notify('cards.pair.errors.relayDown')
      return false
    }
    if (!offer) {
      notify('cards.pair.errors.noRoom')
      return false
    }
    if (offer.version === taken) {
      await pause(1500)
      // The player gave up waiting.
      if (session.join !== 'queued') return false
      continue
    }
    const answer = await answerOffer(name, offer.offer, true)
    if (!answer) return false
    if (await leaveAnswer(room, offer.version, answer)) return true
    taken = offer.version
    session.join = 'queued'
  }
  leave()
  notify('cards.pair.errors.roomBusy')
  return false
}

// ---- Playing ----

/**
 * Where a board's moves go instead of the table, while a page outside it shows the board (a game by
 * correspondence): set while it is open, undefined again after.
 */
let actionRoute: ((action: unknown) => void) | undefined
export function routeActions(route: ((action: unknown) => void) | undefined) {
  actionRoute = route
}

export function act(action: unknown) {
  if (actionRoute) return actionRoute(action)
  if (session.role === 'client') {
    if (!clientHub?.link?.send({ type: 'ACTION', action })) notify('cards.pair.errors.offline')
  } else {
    if (session.role === 'solo') session.soloPlayed = true
    table?.act(playerId(), action)
  }
}

/** Writes [text] in the table's chat. */
export function say(text: string) {
  if (session.role === 'client') {
    if (!clientHub?.link?.send({ type: 'CHAT', text })) notify('cards.pair.errors.offline')
  } else table?.say(playerId(), text)
}

/** Solo, the game waits while [on]: the settings are open over the table. */
export function holdTable(on: boolean) {
  if (session.role === 'solo') table?.hold(on)
}

/** The host's own controls of the lobby and the game; a player's phone has none. */
export function host(): TableHost | null {
  return session.role === 'client' ? null : table
}

/**
 * A player whose connection is lost reads the host's new invite and so comes back to its seat:
 * the old connection goes without a goodbye, which would give the seat to a bot.
 */
export function rejoin() {
  quietly()
  Object.assign(session, { role: null, snapshot: null, answer: '', join: 'idle', rejoining: true })
}

function quietly() {
  clientHub?.close()
  clientHub = null
}

/** Leaves the table: the host sends everyone away, a player says goodbye; this tab forgets the session. */
export function leave() {
  if (session.role === 'client') {
    clientHub?.link?.send({ type: 'LEAVE' })
    clientHub?.close()
  }
  if (table) {
    for (const link of links.values()) {
      link.send({ type: 'BYE' })
      link.close()
    }
    table.close()
  }
  if (session.room) void closeRoom(session.room)
  clearInterval(roomTimer)
  hostHub?.close()
  links.clear()
  table = null
  hostHub = null
  clientHub = null
  void wakeLock?.release().catch(() => undefined)
  wakeLock = null
  Object.assign(session, { role: null, snapshot: null, invite: '', room: null, relay: false, answer: '', viaRoom: false, join: 'idle', rejoining: false })
}

/** Leaves the table and closes it, back to the page under it. */
export function close() {
  leave()
  session.invitedWith = ''
  session.invitedRoom = ''
  tableDoor.open = false
}

async function keepAwake() {
  try {
    const wake = (navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock
    if (wake && document.visibilityState === 'visible') wakeLock = await wake.request('screen')
  } catch {
    // Without it the screen may sleep; the connection survives a short while.
  }
}

// ---- Invite links and other tabs ----

/**
 * Reads an invite link (#offer=…) or an answer link (#answer=…) from the address and clears it.
 * An answer opened in another tab is handed to the tab that hosts, over a broadcast channel.
 */
export function readLink() {
  const match = /^#(offer|answer|room)=(.+)$/.exec(window.location.hash)
  if (!match) return
  history.replaceState(history.state, '', window.location.pathname + window.location.search)
  const [, kind, code] = match
  if (kind === 'room') {
    if (session.role === 'client' && session.join !== 'idle') return
    session.invitedRoom = code!.toUpperCase()
    tableDoor.open = true
    return
  }
  if (kind === 'offer') {
    if (session.role === 'client' && session.join !== 'idle') return
    session.invitedWith = code!
    tableDoor.open = true
    return
  }
  if (session.role === 'host') {
    void acceptAnswer(code!)
    return
  }
  // This tab does not host: the tab that does takes it, and says so.
  broadcast?.postMessage({ type: 'answer', code })
  notify('cards.pair.answerSent')
}

export function listen() {
  if (broadcast || typeof BroadcastChannel === 'undefined') return
  broadcast = new BroadcastChannel(CHANNEL)
  broadcast.onmessage = event => {
    const data = event.data as { type: string; code?: string }
    if (data.type === 'answer' && data.code && session.role === 'host') {
      void acceptAnswer(data.code).then(ok => broadcast?.postMessage({ type: ok ? 'taken' : 'refused' }))
    } else if (data.type === 'taken') notify('cards.pair.answerTaken')
  }
  window.addEventListener('hashchange', readLink)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return
    if (session.role === 'client') clientHub?.link?.send({ type: 'REQUEST_SYNC' })
    if (session.role === 'host') void keepAwake()
  })
}
