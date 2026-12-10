/**
 * The optional room-code fast path: while online, PlayLog's own server keeps a host's offer under
 * a four-letter room code and passes a player's answer back, so nobody has to show or copy a code.
 * Without a connection, or with the server unreachable, the offline ways of pairing remain.
 */

const BASE = '/public/cards/rooms'
export const ROOM_CODE = /^[A-Z]{4}$/

export type Room = { code: string; secret: string }

async function call<T>(path: string, init?: RequestInit): Promise<T | undefined> {
  const response = await fetch(`${BASE}${path}`, {
    ...init,
    headers: init?.body ? { 'Content-Type': 'application/json' } : undefined,
    credentials: 'omit',
  })
  if (response.status === 204 || response.status === 404) return undefined
  if (!response.ok) throw new Error(String(response.status))
  return (await response.json()) as T
}

/** Whether room codes can be used now: online, and the server answers. */
export async function relayAvailable(): Promise<boolean> {
  if (!navigator.onLine) return false
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 3000)
    const response = await fetch(`${BASE}/status`, { signal: controller.signal, credentials: 'omit' })
    clearTimeout(timer)
    return response.ok
  } catch {
    return false
  }
}

/** Opens a room for the host's [offer]. */
export function openRoom(offer: string) {
  return call<Room>('', { method: 'POST', body: JSON.stringify({ offer }) })
}

/** Puts the host's next offer into its room, for the next player. */
export function renewRoom(room: Room, offer: string) {
  return call<{ ok: boolean }>(`/${room.code}`, { method: 'PUT', body: JSON.stringify({ secret: room.secret, offer }) })
}

/** A player's answer waiting in the host's room, if one came. */
export async function takeAnswer(room: Room): Promise<string | undefined> {
  return (await call<{ answer: string }>(`/${room.code}/answer?secret=${encodeURIComponent(room.secret)}`))?.answer
}

/** The host's offer in room [code], with its version to answer. */
export function fetchOffer(code: string) {
  return call<{ offer: string; version: number }>(`/${code}`)
}

/** Leaves the player's answer for the host; false when another player answered this offer first. */
export async function leaveAnswer(code: string, version: number, answer: string): Promise<boolean> {
  try {
    await call(`/${code}/answer`, { method: 'POST', body: JSON.stringify({ version, answer }) })
    return true
  } catch {
    return false
  }
}

export function closeRoom(room: Room) {
  return call(`/${room.code}?secret=${encodeURIComponent(room.secret)}`, { method: 'DELETE' }).catch(() => undefined)
}
