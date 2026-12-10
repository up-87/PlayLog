import { mount } from '@vue/test-utils'
import PublicHome from '@/pages/PublicHome.vue'
import { i18n } from '@/i18n'

vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({
  login: vi.fn(), register: vi.fn(), isAuthenticated: { value: false },
  apiRequest: (url: string, options?: RequestInit) => fetch(url, options),
}) }))

describe('PublicHome', () => {
  afterEach(() => { i18n.global.locale.value = 'en' })

  it('shows the public pitch beside the login form', () => {
    const wrapper = mount(PublicHome, { global: { plugins: [i18n] } })

    expect(wrapper.get('h1').text()).toBe('A quick game, whenever.')
    expect(wrapper.text()).toContain('every game can be shared by its code')
    expect(wrapper.find('form').exists()).toBe(true)
  })

  it('speaks German as well', () => {
    i18n.global.locale.value = 'de'
    const wrapper = mount(PublicHome, { global: { plugins: [i18n] } })

    expect(wrapper.get('h1').text()).toBe('Ein schnelles Spiel, jederzeit.')
    expect(wrapper.text()).toContain('jedes Spiel lässt sich über seinen Code teilen')
  })
})
