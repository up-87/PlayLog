import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineAsyncComponent, defineComponent, h } from 'vue'
import { i18n } from '@/i18n'
import { gameById } from '@/games/registry'

vi.mock('@/games/cards/network/relay', async original => ({ ...(await original<object>()), relayAvailable: () => Promise.resolve(false) }))

describe('the games list', () => {
  it('loads a card game as a page Vue can show, as the play page does', async () => {
    const game = defineAsyncComponent(gameById('colormatch')!.load)
    const page = mount(defineComponent({ setup: () => () => h('div', [h(game)]) }), { global: { plugins: [i18n] } })
    await vi.waitFor(async () => {
      await flushPromises()
      expect(page.find('[data-card-hub]').exists()).toBe(true)
    }, { timeout: 8000 })
    page.unmount()
  })
})
