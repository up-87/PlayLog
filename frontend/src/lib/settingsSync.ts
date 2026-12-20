/**
 * The settings PlayLog keeps in the browser for its games (localStorage keys playlog.…), kept for a
 * signed-in player on the server too, so they follow to every device. Each setting keeps when it was
 * last changed here; the server keeps the later change of each, a removal as well. What belongs to
 * this device alone stays out: its seat id at the card table, the sign-in, the games still to be
 * sent, kept runs, a visitor's quiz climb.
 *
 * On the first sync of a device for an account, what the device has counts as older than anything
 * on the server: signing in on a new phone brings one's settings, and does not overwrite them with
 * the phone's defaults. A setting the server has not got goes up.
 */

export type SyncedSetting = { key: string; value: string | null; changedAt: string }
type Known = { v: string | null; at: string }
type Meta = { account: string; keys: Record<string, Known>; dirty: string[] }

const META = 'playlog.sync.meta'
const LOCAL_ONLY = ['playlog.sync.', 'playlog.account', 'playlog.sessionQueue', 'playlog.save.', 'playlog.cards.playerId', 'playlog.cards.nameAccount', 'playlog.quiz.climb']
/** Older than any change: what a device had before its first sync for an account. */
const BEFORE = new Date(0).toISOString()
const MAX_VALUE = 8000
const BATCH = 200

/** Whether [key] is one of the game settings that follow the player. */
export const synced = (key: string) =>
  /^playlog\.[A-Za-z0-9._-]{1,112}$/.test(key) && !LOCAL_ONLY.some(prefix => key === prefix || key.startsWith(prefix))

function readMeta(): Meta | undefined {
  try {
    const meta = JSON.parse(localStorage.getItem(META) ?? 'null') as Meta | null
    return meta && typeof meta.account === 'string' && meta.keys && Array.isArray(meta.dirty) ? meta : undefined
  } catch {
    return undefined
  }
}

function writeMeta(meta: Meta) {
  try { localStorage.setItem(META, JSON.stringify(meta)) } catch { /* Then it looks again next time. */ }
}

function localKeys(): string[] {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key && synced(key)) keys.push(key)
  }
  return keys
}

/**
 * Notes what changed here since the last look, for [account]: each change dated now, or on the first
 * look for this account, dated before anything; answers with the meta to sync with.
 */
export function noteChanges(account: string, now = new Date()): Meta {
  const known = readMeta()
  const first = known?.account !== account
  const meta: Meta = first ? { account, keys: {}, dirty: [] } : known!
  const at = first ? BEFORE : now.toISOString()
  const dirty = new Set(meta.dirty)
  const present = new Set<string>()
  for (const key of localKeys()) {
    const value = localStorage.getItem(key)
    // Too large to keep on the server: it stays on this device.
    if (value === null || value.length > MAX_VALUE) continue
    present.add(key)
    if (meta.keys[key]?.v === value) continue
    meta.keys[key] = { v: value, at }
    dirty.add(key)
  }
  for (const [key, was] of Object.entries(meta.keys)) {
    if (present.has(key) || was.v === null) continue
    meta.keys[key] = { v: null, at }
    dirty.add(key)
  }
  meta.dirty = [...dirty]
  writeMeta(meta)
  return meta
}

/**
 * Takes the server's [entries] where they are newer than what this device knows: written into the
 * browser, or taken away. Answers with the keys it changed here.
 */
export function applyServer(meta: Meta, entries: SyncedSetting[]): string[] {
  const changed: string[] = []
  const dirty = new Set(meta.dirty)
  for (const entry of entries) {
    if (!synced(entry.key)) continue
    const mine = meta.keys[entry.key]
    // As times: the server writes them its own way (no milliseconds), so not as text.
    if (mine && Date.parse(mine.at) >= Date.parse(entry.changedAt)) {
      // The server has the same: nothing is left to send.
      if (mine.v === entry.value) dirty.delete(entry.key)
      continue
    }
    try {
      if (entry.value === null) localStorage.removeItem(entry.key)
      else localStorage.setItem(entry.key, entry.value)
    } catch {
      continue
    }
    meta.keys[entry.key] = { v: entry.value, at: entry.changedAt }
    dirty.delete(entry.key)
    if (mine?.v !== entry.value) changed.push(entry.key)
  }
  meta.dirty = [...dirty]
  writeMeta(meta)
  return changed
}

/** What is to be sent: the settings changed here and not yet on the server, at most one batch. */
export function outgoing(meta: Meta): SyncedSetting[] {
  return meta.dirty.slice(0, BATCH).flatMap(key => {
    const known = meta.keys[key]
    return known ? [{ key, value: known.v, changedAt: known.at }] : []
  })
}

/**
 * One round for [account]: what changed here is noted, sent with [send] (which answers with all the
 * server keeps after merging), and the server's newer settings are written here. Answers with the
 * keys changed on this device. [first]: fetch everything even when nothing is to be sent.
 */
export async function syncSettings(
  account: string,
  send: (entries: SyncedSetting[]) => Promise<{ entries: SyncedSetting[] }>,
  fetchAll: () => Promise<{ entries: SyncedSetting[] }>,
  first = false,
): Promise<string[]> {
  const meta = noteChanges(account)
  const changed: string[] = []
  if (first) changed.push(...applyServer(meta, (await fetchAll()).entries))
  while (meta.dirty.length) {
    const batch = outgoing(meta)
    if (!batch.length) break
    const answer = await send(batch)
    changed.push(...applyServer(meta, answer.entries))
    // Whatever the server answered, this batch is sent.
    const sent = new Set(batch.map(each => each.key))
    meta.dirty = meta.dirty.filter(key => !sent.has(key))
    writeMeta(meta)
  }
  return changed
}
