import { beforeEach, describe, expect, it } from 'vitest'
import { synced, syncSettings, type SyncedSetting } from '@/lib/settingsSync'

/** A server as the backend keeps it: per key, the later change wins; it answers with all it keeps. */
function server(start: SyncedSetting[] = []) {
  const kept = new Map(start.map(each => [each.key, each]))
  const all = () => ({ entries: [...kept.values()].map(each => ({ ...each, changedAt: each.changedAt.replace('.000Z', 'Z') })) })
  return {
    kept,
    fetchAll: async () => all(),
    send: async (entries: SyncedSetting[]) => {
      for (const entry of entries) {
        const was = kept.get(entry.key)
        if (!was || Date.parse(was.changedAt) < Date.parse(entry.changedAt)) kept.set(entry.key, entry)
      }
      return all()
    },
  }
}

describe('the game settings kept on the server', () => {
  beforeEach(() => localStorage.clear())

  it('keeps what belongs to the device alone off the server', () => {
    expect(synced('playlog.cards.settings')).toBe(true)
    expect(synced('playlog.cards.ruleSets.colormatch')).toBe(true)
    expect(synced('playlog.level.sudoku')).toBe(true)
    for (const key of ['playlog.cards.playerId', 'playlog.account', 'playlog.sessionQueue', 'playlog.save.rogue', 'playlog.sync.meta', 'playlog.quiz.climb', 'other.key']) {
      expect(synced(key), key).toBe(false)
    }
  })

  it('brings the server\'s settings to a new device, and sends up what the server has not got', async () => {
    const remote = server([{ key: 'playlog.cards.seatNotes', value: 'off', changedAt: '2026-12-20T09:00:00Z' }])
    // The new phone had its own value before signing in, and one the server does not know.
    localStorage.setItem('playlog.cards.seatNotes', 'on')
    localStorage.setItem('playlog.cards.colorRing', 'on')
    localStorage.setItem('playlog.cards.playerId', 'device-1')
    const changed = await syncSettings('ann', remote.send, remote.fetchAll, true)
    expect(changed).toEqual(['playlog.cards.seatNotes'])
    expect(localStorage.getItem('playlog.cards.seatNotes')).toBe('off')
    expect(remote.kept.get('playlog.cards.colorRing')?.value).toBe('on')
    expect(remote.kept.has('playlog.cards.playerId')).toBe(false)
  })

  it('sends a change made here, a removal too, and takes a later change from another device', async () => {
    const remote = server()
    localStorage.setItem('playlog.cards.seatNotes', 'on')
    localStorage.setItem('playlog.chess.color', 'white')
    await syncSettings('ann', remote.send, remote.fetchAll, true)

    localStorage.setItem('playlog.cards.seatNotes', 'off')
    localStorage.removeItem('playlog.chess.color')
    await syncSettings('ann', remote.send, remote.fetchAll)
    expect(remote.kept.get('playlog.cards.seatNotes')?.value).toBe('off')
    expect(remote.kept.get('playlog.chess.color')?.value).toBeNull()

    // Another device changed it later: the next round with everything brings it here.
    remote.kept.set('playlog.cards.seatNotes', { key: 'playlog.cards.seatNotes', value: 'on', changedAt: new Date(Date.now() + 60_000).toISOString() })
    expect(await syncSettings('ann', remote.send, remote.fetchAll, true)).toEqual(['playlog.cards.seatNotes'])
    expect(localStorage.getItem('playlog.cards.seatNotes')).toBe('on')
  })

  it('keeps a change that could not be sent, and sends it next time', async () => {
    const remote = server()
    await syncSettings('ann', remote.send, remote.fetchAll, true)
    localStorage.setItem('playlog.cards.colorRing', 'on')
    await expect(syncSettings('ann', async () => { throw new Error('offline') }, remote.fetchAll)).rejects.toThrow('offline')
    expect(remote.kept.has('playlog.cards.colorRing')).toBe(false)
    await syncSettings('ann', remote.send, remote.fetchAll)
    expect(remote.kept.get('playlog.cards.colorRing')?.value).toBe('on')
  })

  it('starts afresh for another account on the same device: its server settings win', async () => {
    const ann = server()
    localStorage.setItem('playlog.cards.seatNotes', 'off')
    await syncSettings('ann', ann.send, ann.fetchAll, true)
    const bea = server([{ key: 'playlog.cards.seatNotes', value: 'on', changedAt: '2026-12-01T00:00:00Z' }])
    await syncSettings('bea', bea.send, bea.fetchAll, true)
    expect(localStorage.getItem('playlog.cards.seatNotes')).toBe('on')
  })
})
