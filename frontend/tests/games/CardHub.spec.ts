import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { i18n } from '@/i18n'
import { HUB_BUSY, LOG_GAME } from '@/games/registry'
import CardHub from '@/games/cards/CardHub.vue'
import { host, leave, session } from '@/games/cards/session'
import type { CmState } from '@/games/cards/games/color-match'

// Room codes need the server; without it the offline ways remain.
vi.mock('@/games/cards/network/relay', async original => ({ ...(await original<object>()), relayAvailable: () => Promise.resolve(false) }))

vi.mock('@/composables/useAuth', () => ({
  useAuth: () => ({ currentUser: ref('alice'), isAuthenticated: computed(() => true) }),
}))

describe('Card Table', () => {
  let wrapper: VueWrapper
  const logged = vi.fn(() => true)
  const busy = vi.fn()

  beforeEach(() => {
    i18n.global.locale.value = 'en'
    localStorage.clear()
    logged.mockClear()
    vi.useFakeTimers()
  })
  afterEach(() => {
    wrapper?.unmount()
    leave()
    vi.useRealTimers()
  })

  const open = () => {
    wrapper = mount(CardHub, { global: { plugins: [i18n], provide: { [LOG_GAME as symbol]: logged, [HUB_BUSY as symbol]: busy } }, attachTo: document.body })
    return wrapper
  }

  it('offers the account’s name as the player’s name, which can be changed', async () => {
    open()
    const name = wrapper.get<HTMLInputElement>('[data-player-name]')
    expect(name.element.value).toBe('alice')
    await name.setValue('Ally')
    await wrapper.get('[data-start="solo"]').trigger('click')
    expect(session.snapshot?.members[0]!.name).toBe('Ally')
    expect(wrapper.findAll('[data-member="bot"]')).toHaveLength(3)
    expect(wrapper.find('[data-setup-guide]').exists()).toBe(false)
  })

  it('shows the setup guide with its exact words before hosting or joining', () => {
    open()
    const guide = wrapper.get('[data-setup-guide]').text()
    expect(guide).toContain('How to Connect Phones (Setup Guide)')
    expect(guide).toContain('One player turns on their phone\'s Personal Hotspot (cellular data can stay OFF).')
    expect(guide).toContain('Host shows QR -> Player scans -> Player shows reply QR -> Host scans back.')
  })

  it('plays Color Match against bots, with the LAST CARD! button, and logs the game when it ends', async () => {
    open()
    await wrapper.get('[data-start="solo"]').trigger('click')
    await wrapper.get('[data-pick="colormatch"]').trigger('click')
    await wrapper.get('[data-start-game]').trigger('click')
    await vi.dynamicImportSettled()
    await vi.waitFor(() => expect(wrapper.find('[data-color-match]').exists()).toBe(true))
    expect(wrapper.findAll('[data-my-hand] [data-hand-card]')).toHaveLength(7)
    expect(wrapper.findAll('[data-seat]')).toHaveLength(4)

    // Down to two cards, the player may call the last card.
    const state = host()!.match!.state as CmState
    state.hands[0] = state.hands[0]!.slice(0, 2)
    host()!.broadcast()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-last-card]').exists()).toBe(true)
    await wrapper.get('[data-last-card]').trigger('click')
    expect(state.called[0]).toBe(true)
    expect(wrapper.find('[data-last-card]').exists()).toBe(false)

    // After the player's turn, the bots move on their own.
    Object.assign(state, { current: 0, drawn: null, pending: 0 })
    host()!.broadcast()
    await wrapper.vm.$nextTick()
    await wrapper.get('[data-draw-pile]').trigger('click')
    await wrapper.vm.$nextTick()
    if (wrapper.find('[data-pass]').exists()) await wrapper.get('[data-pass]').trigger('click')
    expect(state.current).not.toBe(0)
    const before = state.seq
    await vi.advanceTimersByTimeAsync(3000)
    expect(state.seq).toBeGreaterThan(before)

    host()!.endMatch()
    await wrapper.vm.$nextTick()
    expect(wrapper.find('[data-summary]').text()).toContain('Color Match is over')
    expect(logged).toHaveBeenCalledWith(expect.objectContaining({ game: 'colormatch', level: 'medium' }))
    expect(session.snapshot!.scores[session.snapshot!.you]!.played).toBe(1)
  })

  it('deals Blackjack once the bet is placed, and shows the tokens', async () => {
    open()
    await wrapper.get('[data-start="solo"]').trigger('click')
    await wrapper.get('[data-pick="blackjack"]').trigger('click')
    await wrapper.get('[data-start-game]').trigger('click')
    await vi.dynamicImportSettled()
    await vi.waitFor(() => expect(wrapper.find('[data-blackjack]').exists()).toBe(true))
    expect(wrapper.get('[data-my-stack]').text()).toContain('1,000')
    await wrapper.get('[data-chip="10"]').trigger('click')
    await wrapper.get('[data-bet]').trigger('submit')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(wrapper.findAll('[data-dealer] [data-card]').length).toBeGreaterThanOrEqual(2)
  })

  it('fills the table with bots for a game that needs more players', async () => {
    open()
    await wrapper.get('[data-start="solo"]').trigger('click')
    host()!.removeBot(session.snapshot!.members[1]!.id)
    host()!.removeBot(session.snapshot!.members[1]!.id)
    await wrapper.get('[data-pick="hearts"]').trigger('click')
    expect(wrapper.get<HTMLButtonElement>('[data-start-game]').element.disabled).toBe(true)
    await wrapper.get('[data-fit]').trigger('click')
    expect(session.snapshot!.members).toHaveLength(4)
  })
})
