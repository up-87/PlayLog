import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { close, joinRoom, readLink, session, TABLE_VERSION } from '@/games/cards/session'
import { encodeSignal } from '@/games/cards/network/sdp'
import { tableDoor } from '@/games/table-door'
import * as relay from '@/games/cards/network/relay'

const offer = (invite: string) => encodeSignal({ kind: 'offer', invite, ufrag: 'u', pwd: 'p', fingerprint: 'AB:CD', setup: 'actpass', candidates: [] })

vi.mock('@/games/cards/network/relay', async original => ({
  ...(await original<object>()),
  fetchOffer: vi.fn(),
  leaveAnswer: vi.fn(),
}))
/** The player's link of the last answer made. */
const links: { onMessage: (message: unknown) => void; onStatus: (status: string) => void; sent: unknown[] }[] = []
// No real connection: the answer is made, the link opens when a test says so.
vi.mock('@/games/cards/network/webrtc-hub', async original => ({
  ...(await original<object>()),
  ClientHub: class {
    link = { sent: [] as unknown[], send(message: unknown) { this.sent.push(message); return true }, close: () => {}, onStatus: (_: string) => {}, onMessage: (_: unknown) => {} }
    answer = async () => {
      links.push(this.link)
      return { code: 'answer', link: this.link }
    }
    close() {}
  },
}))

describe('room codes', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    close()
    vi.useRealTimers()
    vi.mocked(relay.fetchOffer).mockReset()
    vi.mocked(relay.leaveAnswer).mockReset()
  })

  it('joins by the room code alone: the answer goes back through the room, nothing to show', async () => {
    vi.mocked(relay.fetchOffer).mockResolvedValue({ offer: offer('a1'), version: 0 })
    vi.mocked(relay.leaveAnswer).mockResolvedValue(true)
    expect(await joinRoom('Bob', 'abcd')).toBe(true)
    expect(relay.fetchOffer).toHaveBeenCalledWith('ABCD')
    expect(session.viaRoom).toBe(true)
    expect(session.join).toBe('waiting')
  })

  it('waits for the host’s next invite when another player answered first, then answers that', async () => {
    vi.mocked(relay.fetchOffer)
      .mockResolvedValueOnce({ offer: offer('a1'), version: 0 })
      .mockResolvedValueOnce({ offer: offer('a1'), version: 0 })
      .mockResolvedValue({ offer: offer('b2'), version: 1 })
    vi.mocked(relay.leaveAnswer).mockResolvedValueOnce(false).mockResolvedValue(true)
    const joined = joinRoom('Bob', 'ABCD')
    await vi.advanceTimersByTimeAsync(5000)
    expect(await joined).toBe(true)
    expect(relay.leaveAnswer).toHaveBeenLastCalledWith('ABCD', 1, 'answer')
  })

  it('says its version on joining, and leaves a host of another version', async () => {
    vi.mocked(relay.fetchOffer).mockResolvedValue({ offer: offer('a1'), version: 0 })
    vi.mocked(relay.leaveAnswer).mockResolvedValue(true)
    await joinRoom('Bob', 'ABCD')
    const link = links.at(-1)!
    link.onStatus('open')
    expect(link.sent).toContainEqual(expect.objectContaining({ type: 'HELLO', version: TABLE_VERSION }))
    link.onMessage({ type: 'SNAPSHOT', snapshot: {}, version: 'older' })
    expect(session.role).toBe(null)
    expect(session.notice).toBe('cards.pair.errors.versionClient')
  })

  it('opens the table for a room link', () => {
    window.location.hash = '#room=wxyz'
    readLink()
    expect(session.invitedRoom).toBe('WXYZ')
    expect(tableDoor.open).toBe(true)
  })
})
