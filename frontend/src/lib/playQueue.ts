/**
 * Games played wait on this device until the server has them, so play without a connection counts
 * too. Each waits for the account that played it, so another account signing in on the same device
 * never sends it. The id is made here; the server keeps a game sent twice once.
 */
import type { Outcome } from '../games/registry'

/** A game played, as it goes to POST /api/games/sessions. */
export type PlaySession = {
  id: string
  game: string
  level: string
  seed: string
  /** The language of a game with words, which deals its word with the seed. */
  language?: string
  startedAt: string
  endedAt: string
  /** The time actually played, without pauses and idle minutes. */
  seconds: number
  outcome: Outcome
  score?: number
  /** The variant it was played in, which keeps high scores of its own; none for the plain game. */
  variant?: string
}

export type QueuedSession = { account: string; session: PlaySession }

const QUEUE = 'playlog.sessionQueue'
const ACCOUNT = 'playlog.account'
/** At most this many wait; the oldest go first when a device was offline for very long. */
const LIMIT = 500

function read<T>(key: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(key)
    return stored ? JSON.parse(stored) as T : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    if (value === undefined) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Without storage a game is simply not kept on the device.
  }
}

/** The account's games waiting to be sent, oldest first. */
export function queuedSessions(account: string): PlaySession[] {
  return read<QueuedSession[]>(QUEUE, []).filter(entry => entry.account === account).map(entry => entry.session)
}

export function queueSession(account: string, session: PlaySession) {
  write(QUEUE, [...read<QueuedSession[]>(QUEUE, []), { account, session }].slice(-LIMIT))
}

export function dropSessions(ids: Iterable<string>) {
  const sent = new Set(ids)
  write(QUEUE, read<QueuedSession[]>(QUEUE, []).filter(entry => !sent.has(entry.session.id)))
}

/** The account that last signed in on this device: games played while the server cannot be reached are its own. */
export function deviceAccount(): string | undefined {
  return read<string | undefined>(ACCOUNT, undefined)
}

export function setDeviceAccount(account: string | undefined) {
  write(ACCOUNT, account)
}
