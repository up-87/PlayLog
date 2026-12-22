import { flushPromises, mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { i18n } from '@/i18n'
import MatchPage from '@/games/match/MatchPage.vue'
import { act } from '@/games/cards/session'
import { firstWaiting, type Detail, type Summary } from '@/games/match/match'

const apiFetch = vi.hoisted(() => vi.fn())
vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ apiFetch }) }))

const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:any(.*)*', component: { template: '<span />' } }] })

/** A game of Four in a Row in which the reader, the host, is to move. */
function fourGame(): Detail {
  // A seed whose first move is the host's.
  const seed = ['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE', 'FFFF'].find(each => firstWaiting('four', each)[0] === 0)!
  const summary: Summary = { id: 'g1', game: 'four', status: 'ACTIVE', you: 0, opponent: 'Bob', invited: false, yourTurn: true, waiting: [0], winner: null, resigned: null, ply: 0, updatedAt: '2026-12-22T10:00:00Z' }
  return { summary, seed, names: ['Ann', 'Bob'], moves: [], createdAt: '2026-12-22T10:00:00Z' }
}

const mountPage = (props: Record<string, unknown>) => mount(MatchPage, { props, global: { plugins: [i18n, router] } })

describe('games with friends', () => {
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    apiFetch.mockReset()
  })

  it('lists the games, whose move it is, and starts a new one by link with the first moves it waits for', async () => {
    const running: Summary = { ...fourGame().summary, id: 'r1', game: 'chess', yourTurn: false }
    apiFetch.mockImplementation(async (url: string, options?: RequestInit) => {
      if (url === '/api/matches' && !options) return { matches: [running], opponents: ['Bob'] }
      if (url === '/api/matches') return { ...fourGame(), summary: { ...fourGame().summary, id: 'new1' } }
      return undefined
    })
    const push = vi.spyOn(router, 'push')
    const page = mountPage({ game: 'reversi' })
    await flushPromises()
    expect(page.get('[data-match-row="r1"]').text()).toContain('Their move')
    expect(page.get('[data-match-game="reversi"]').attributes('aria-pressed')).toBe('true')
    await page.get('[data-match-by-link]').trigger('click')
    await flushPromises()
    const body = JSON.parse(String(apiFetch.mock.calls.find(([url, options]) => url === '/api/matches' && options)![1].body))
    expect(body).toMatchObject({ game: 'reversi', opponent: null })
    expect(body.waiting).toEqual(firstWaiting('reversi', body.seed))
    expect(push).toHaveBeenCalledWith('/match/new1')
    page.unmount()
  })

  it('shows the game on the table board and sends a move the rules allow, with what the game waits for next', async () => {
    const game = fourGame()
    apiFetch.mockImplementation(async (url: string, options?: RequestInit) => {
      if (url === '/api/matches/g1') return game
      if (url === '/api/matches/g1/moves') {
        const sent = JSON.parse(String(options!.body))
        return { ...game, moves: [{ seat: 0, action: sent.action, at: 1 }], summary: { ...game.summary, yourTurn: false, waiting: sent.waiting, ply: 1 } }
      }
      return undefined
    })
    const page = mountPage({ matchId: 'g1' })
    await vi.waitFor(async () => {
      await flushPromises()
      expect(page.find('[data-four]').exists()).toBe(true)
    })
    expect(page.get('[data-match-status]').text()).toBe('Your move')
    // A board's move goes to this page, not to a table.
    act({ move: 9 })
    await flushPromises()
    expect(page.get('[data-match-notice]').text()).not.toBe('')
    act({ move: 3 })
    await flushPromises()
    const [, options] = apiFetch.mock.calls.find(([url]) => url === '/api/matches/g1/moves')!
    expect(JSON.parse(String(options.body))).toEqual({ ply: 0, action: { move: 3 }, waiting: [1], over: false, winner: null })
    expect(page.get('[data-match-status]').text()).toBe('Their move')
    expect(page.findAll('[data-chip]')).toHaveLength(1)
    page.unmount()
  })

  it('lets someone who opened a link take the open seat', async () => {
    const game = fourGame()
    const open: Detail = { ...game, names: ['Ann', null], summary: { ...game.summary, status: 'OPEN', you: -1, opponent: null, yourTurn: false } }
    apiFetch.mockImplementation(async (url: string) => {
      if (url === '/api/matches/g1') return open
      if (url === '/api/matches/g1/join') return { ...game, summary: { ...game.summary, you: 1, yourTurn: false } }
      return undefined
    })
    const page = mountPage({ matchId: 'g1' })
    await flushPromises()
    expect(page.get('[data-match-invite]').text()).toContain('Ann invites you to a game of Four in a Row.')
    await page.get('[data-match-join]').trigger('click')
    await flushPromises()
    expect(page.find('[data-match-invite]').exists()).toBe(false)
    page.unmount()
  })
})
