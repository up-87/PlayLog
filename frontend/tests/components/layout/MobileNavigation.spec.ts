import { mount } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import { i18n } from '@/i18n'
import MobileNavigation from '@/components/layout/MobileNavigation.vue'

vi.mock('@/composables/useAuth', () => ({ useAuth: () => ({ apiFetch: vi.fn().mockResolvedValue([]), currentUser: { __v_isRef: true, value: 'alice' } }) }))

const target = { template: '<div />' }
async function mountAt(path: string, managing = false) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: target },
      { path: '/admin', name: 'admin', component: target },
    ],
  })
  await router.push(path)
  return mount(MobileNavigation, { props: { managing }, global: { plugins: [i18n, router] } })
}

describe('MobileNavigation', () => {
  afterEach(() => { i18n.global.locale.value = 'en' })

  it('leads to the games and to what was played from the bottom of the screen and makes room for itself', async () => {
    i18n.global.locale.value = 'de'
    const wrapper = await mountAt('/')

    expect(wrapper.findAll('[data-tab]').map(tab => tab.text())).toEqual(['Spiele', 'Gespielt'])
    expect(wrapper.get('[aria-current="page"]').attributes('data-tab')).toBe('home')
    expect(document.documentElement.dataset.mobileNavigation).toBe('')
    wrapper.unmount()
    expect(document.documentElement.dataset.mobileNavigation).toBeUndefined()
  })

  it('leads the administrator to the start page and the administration', async () => {
    const wrapper = await mountAt('/admin', true)

    expect(wrapper.findAll('[data-tab]').map(tab => tab.attributes('data-tab'))).toEqual(['home', 'admin'])
    expect(wrapper.get('[aria-current="page"]').attributes('href')).toBe('/admin')
    wrapper.unmount()
  })

})
