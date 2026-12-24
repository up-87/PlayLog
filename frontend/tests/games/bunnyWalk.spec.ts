import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import BunnyBoard from '@/games/cards/ui/boards/BunnyBoard.vue'
import { CARD_GAMES } from '@/games/cards/games'
import { cryptoRng } from '@/games/cards/engine/card-engine'
import type { BunnyState } from '@/games/cards/games/bunny'
import type { MatchView } from '@/games/cards/protocol'

const seats = [0, 1].map((n) => ({ id: `p${n}`, name: `P${n}`, bot: false }))
const matchOf = (state: BunnyState) => ({ match: { view: JSON.parse(JSON.stringify(state)), you: 0, seats } as unknown as MatchView })
/** Where bunny 0 of seat 0 stands in the picture. */
const placeOf = (wrapper: ReturnType<typeof mount>) => (wrapper.find('[data-bunny-piece="0:0"]').element as SVGElement).style.transform

describe('Bunny Hill board', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('walks a bunny once per hop, not again when the next card is turned up', async () => {
    const state = CARD_GAMES.bunny.setup(seats as never, {}, { rng: cryptoRng, now: 0 }) as BunnyState
    state.current = 0
    const wrapper = mount(BunnyBoard, { props: matchOf(state), global: { plugins: [i18n] } })
    state.deck.push(3)
    CARD_GAMES.bunny.act(state, 0, { type: 'draw' }, cryptoRng, 0)
    CARD_GAMES.bunny.act(state, 0, { type: 'hop', bunny: 0 }, cryptoRng, 0)
    await wrapper.setProps(matchOf(state))
    await vi.advanceTimersByTimeAsync(2000)
    const landed = placeOf(wrapper)
    // The next player turns up a card: seq grows, the last hop stays the same.
    state.deck.push(2)
    CARD_GAMES.bunny.act(state, 1, { type: 'draw' }, cryptoRng, 0)
    await wrapper.setProps(matchOf(state))
    await vi.advanceTimersByTimeAsync(100)
    expect(placeOf(wrapper)).toBe(landed)
    wrapper.unmount()
  })
})
