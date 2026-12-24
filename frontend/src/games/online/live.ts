/**
 * The online worlds' live link: while a player is in a place (a village, the plaza, the hunters'
 * town, a hunting ground), their browser sends how they stand and what they did a few times a
 * second, and hears back everyone else there. The server only passes it on; each game reads the
 * states and events in its own way. A player who stops sending is gone from the others' screens
 * after a few seconds.
 */

export type Fetch = <T>(url: string, init?: RequestInit) => Promise<T>

/** Someone else in the place: their last two states with when each came, to move them smoothly between. */
export type Peer<S> = { name: string; state: S; before: S; at: number; was: number; order: number }

type LivePlayer = { name: string; state: string; age: number; order: number }
type LiveRoom = { you: string; players: LivePlayer[]; events: { seq: number; from: string; data: string }[]; cursor: number }

export type LinkStatus = 'off' | 'joining' | 'on' | 'full' | 'lost'

/** How often a state goes up: about eight times a second. */
export const SEND_EVERY = 0.125

const json = (body: unknown): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** A short, stable key of [name] (a player's), for a room's address: letters and digits only. */
export function keyOf(name: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (const char of name.toLowerCase()) {
    const code = char.codePointAt(0)!
    h1 = Math.imul(h1 ^ code, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ code, 0x5bd1e995) >>> 0
  }
  return h1.toString(36) + h2.toString(36)
}

export class LiveLink<S extends object> {
  room = ''
  me = ''
  status: LinkStatus = 'off'
  /** Everyone else here, by name. */
  peers = new Map<string, Peer<S>>()
  /** Whether this browser came first of those here now (it then runs what all share, such as monsters). */
  first = true
  private cursor = -1
  private outbox: string[] = []
  private inbox: { from: string; data: unknown }[] = []
  private busy = false
  private wait = 0
  private failures = 0
  private clock = 0

  private readonly fetcher: Fetch

  constructor(fetcher: Fetch) {
    this.fetcher = fetcher
  }

  /** Into [room] (out of the one before); '' to go offline. */
  join(room: string) {
    if (room === this.room) return
    this.room = room
    this.peers.clear()
    this.cursor = -1
    this.outbox = []
    this.inbox = []
    this.first = true
    this.failures = 0
    this.wait = 0
    this.status = room ? 'joining' : 'off'
  }

  /** Tells the others something that happened (a game's own event, as JSON). */
  send(event: unknown) {
    if (!this.room) return
    this.outbox.push(JSON.stringify(event))
    if (this.outbox.length > 24) this.outbox.splice(0, this.outbox.length - 24)
  }

  /** What the others did since the last look. */
  take(): { from: string; data: unknown }[] {
    const out = this.inbox
    this.inbox = []
    return out
  }

  /** Called every frame with the seconds gone and how this player stands now; sends when due. */
  tick(dt: number, state: () => S) {
    this.clock += dt
    if (!this.room || this.busy || this.status === 'full') return
    this.wait -= dt
    if (this.wait > 0) return
    this.wait = this.failures ? Math.min(8, 0.5 * 2 ** this.failures) : SEND_EVERY
    const room = this.room
    const events = this.outbox.splice(0, 12)
    this.busy = true
    this.fetcher<LiveRoom>(`/api/worlds/live/${room}`, json({ state: JSON.stringify(state()), events, after: this.cursor }))
      .then(answer => {
        if (room !== this.room) return
        this.receive(answer)
        this.failures = 0
        this.status = 'on'
      })
      .catch((error: unknown) => {
        if (room !== this.room) return
        this.outbox.unshift(...events)
        const status = (error as { status?: number })?.status
        if (status === 409) this.status = 'full'
        else {
          this.failures = Math.min(4, this.failures + 1)
          if (this.failures >= 2) this.status = 'lost'
        }
      })
      .finally(() => {
        this.busy = false
      })
  }

  private receive(answer: LiveRoom) {
    this.me = answer.you
    this.cursor = answer.cursor
    const now = this.clock
    const here = new Set<string>()
    for (const player of answer.players) {
      if (player.name === answer.you) continue
      here.add(player.name)
      let state: S
      try {
        state = JSON.parse(player.state) as S
      } catch {
        continue
      }
      const known = this.peers.get(player.name)
      if (!known) this.peers.set(player.name, { name: player.name, state, before: state, at: now, was: now - SEND_EVERY, order: player.order })
      else if (JSON.stringify(known.state) !== player.state) {
        known.before = known.state
        known.was = known.at
        known.state = state
        known.at = now
      }
    }
    for (const name of [...this.peers.keys()]) if (!here.has(name)) this.peers.delete(name)
    const mine = answer.players.find(player => player.name === answer.you)
    this.first = !answer.players.some(player => player.name !== answer.you && mine && player.order < mine.order)
    for (const event of answer.events) {
      try {
        this.inbox.push({ from: event.from, data: JSON.parse(event.data) })
      } catch {
        /* Not one of ours. */
      }
    }
  }

  /** How far between a peer's last two states to draw them now: 0 the one before, 1 the latest. */
  blend(peer: Peer<S>): number {
    const span = Math.max(0.05, peer.at - peer.was)
    return Math.min(1, (this.clock - peer.at) / span)
  }

  /** Out of the room, telling the server at once. */
  leave() {
    const was = this.room
    this.join('')
    if (was) void this.fetcher('/api/worlds/live/leave', json({})).catch(() => {})
  }
}

/** A value between [a] and [b]; for angles, the short way round. */
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export function lerpAngle(a: number, b: number, t: number) {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return a + d * t
}

// ── What is kept on the server ───────────────────────────────────────────────

export type WorldGame = 'cove' | 'ashen'
export type SaveView = { name: string; data: string; updatedAt: string }
export type Place = { name: string; updatedAt: string; room: string | null }
export type Places = { places: Place[]; rooms: Record<string, number> }
export type Note = { id: string; author: string; text: string; createdAt: string }

export const worldApi = (fetcher: Fetch, game: WorldGame) => ({
  /** The reader's own save, or undefined for none yet. */
  async mine<T>(): Promise<{ data: T; name: string } | undefined> {
    const view = await fetcher<SaveView | undefined>(`/api/worlds/${game}/save`)
    if (!view || typeof view !== 'object' || !view.data) return undefined
    return { data: JSON.parse(view.data) as T, name: view.name }
  },
  keep: (data: unknown) => fetcher<{ updatedAt: string }>(`/api/worlds/${game}/save`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: JSON.stringify(data) }) }),
  async of<T>(name: string): Promise<{ data: T; name: string } | undefined> {
    const view = await fetcher<SaveView>(`/api/worlds/${game}/saves/${encodeURIComponent(name)}`)
    return view?.data ? { data: JSON.parse(view.data) as T, name: view.name } : undefined
  },
  places: (query = '') => fetcher<Places>(`/api/worlds/${game}/places${query ? `?query=${encodeURIComponent(query)}` : ''}`),
  notes: (owner?: string) => fetcher<Note[]>(`/api/worlds/${game}/notes${owner ? `?owner=${encodeURIComponent(owner)}` : ''}`),
  note: (owner: string, text: string) => fetcher<Note>(`/api/worlds/${game}/notes/${encodeURIComponent(owner)}`, json({ text })),
  dropNote: (id: string) => fetcher<void>(`/api/worlds/notes/${id}`, { method: 'DELETE' }),
})
