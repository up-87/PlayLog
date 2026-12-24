import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import TitleScreen from '@/games/TitleScreen.vue'
import { GAMES } from '@/games/registry'
import { i18n } from '@/i18n'

describe('TitleScreen', () => {
  const info = GAMES.find(game => game.id === 'codebreaker')!
  const title = (props: Record<string, unknown>) => mount(TitleScreen, { props: { info, level: 'medium', controls: 'Arrow keys move.', ...props }, global: { plugins: [i18n] } })

  it('keeps the controls behind their button on a fresh title', async () => {
    const wrapper = title({})
    expect(wrapper.find('[data-title-controls]').exists()).toBe(false)
    await wrapper.get('[data-title-controls-open]').trigger('click')
    expect(wrapper.get('[data-title-controls]').text()).toBe('Arrow keys move.')
  })

  it('shows the controls at once over a game on hold, and Escape on its Continue', () => {
    const wrapper = title({ onHold: '1:23', showControls: true })
    expect(wrapper.get('[data-title-controls]').text()).toBe('Arrow keys move.')
    expect(wrapper.get('[data-title-resume]').text()).toContain('Esc')
  })
})
