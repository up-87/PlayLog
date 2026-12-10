import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import PacketJam from '@/games/jam/PacketJam.vue'
import { layoutOf as jamLayout } from '@/games/jam/logic'
import PortPush from '@/games/push/PortPush.vue'
import { layoutOf as pushLayout } from '@/games/push/logic'
import { PLAY_CODE } from '@/games/registry'

function mountWith(component: typeof PacketJam | typeof PortPush, played: string[]) {
  return mount(component, {
    props: { seed: 'K7F3Q2', level: 'easy', language: 'en' },
    global: { plugins: [i18n], provide: { [PLAY_CODE as symbol]: (code: string) => played.push(code) } },
    attachTo: document.body,
  })
}

describe('Editors', () => {
  let wrapper: VueWrapper
  beforeEach(() => {
    i18n.global.locale.value = 'en'
    vi.useFakeTimers()
  })
  afterEach(() => {
    wrapper?.unmount()
    vi.useRealTimers()
  })

  it('lays a Packet Jam board, tells how far the way out is, and plays its code', async () => {
    const played: string[] = []
    wrapper = mountWith(PacketJam, played)
    await wrapper.get('[data-edit-board-open]').trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === 'Clear')!.trigger('click')
    expect(wrapper.get('[data-verdict]').text()).toBe('Out in 1 move at best')
    // A block down across the packet's row, at the far right: two moves, it aside, then out.
    await wrapper.get('[data-shape="d3"]').trigger('click')
    await wrapper.get('[data-edit-cell="5"]').trigger('click')
    expect(wrapper.get('[data-verdict]').text()).toBe('Out in 2 moves at best')
    await wrapper.get('[data-play-board]').trigger('click')
    expect(jamLayout(played[0]!)).toEqual([
      { id: 0, row: 2, col: 0, length: 2, across: true },
      { id: 1, row: 0, col: 5, length: 3, across: false },
    ])
  })

  it('lays a Port Push room, counts its pushes, and plays its code', async () => {
    const played: string[] = []
    wrapper = mountWith(PortPush, played)
    await vi.advanceTimersByTimeAsync(50)
    await flushPromises()
    await wrapper.get('[data-edit-board-open]').trigger('click')
    await wrapper.findAll('button').find((b) => b.text() === 'Clear')!.trigger('click')
    await vi.advanceTimersByTimeAsync(200)
    // Player, ball and port in a row: two pushes.
    expect(wrapper.get('[data-verdict]').text()).toBe('In with 2 pushes at best')
    // The ball in a corner can never be pushed out of it.
    await wrapper.get('[data-tool="ball"]').trigger('click')
    await wrapper.get('[data-edit-cell="9"]').trigger('click')
    await vi.advanceTimersByTimeAsync(200)
    expect(wrapper.get('[data-verdict]').text()).toBe('No way into the port')
    expect(wrapper.get('[data-play-board]').attributes('disabled')).toBeDefined()
    await wrapper.get('[data-edit-cell="19"]').trigger('click')
    await vi.advanceTimersByTimeAsync(200)
    await wrapper.get('[data-play-board]').trigger('click')
    expect(pushLayout(played[0]!)).toMatchObject({ port: 21, ball: 19, player: 17, boxes: [] })
  })
})
