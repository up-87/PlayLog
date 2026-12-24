import { flushPromises, mount } from '@vue/test-utils'
import App from '@/App.vue'
import { i18n } from '@/i18n'
import { router } from '@/router'
import { tableDoor } from '@/games/table-door'

/** What the API answers: a profile, and an empty list for everything else. */
const answer = vi.hoisted(() => (url: string): unknown => {
  if (url === '/api/profile') return { gender: 'UNSPECIFIED' }
  return []
})

const auth = vi.hoisted(() => ({
  currentUser: { __v_isRef: true, value: 'alice' },
  isAuthenticated: { __v_isRef: true, value: true },
  isAdmin: { __v_isRef: true, value: false },
  initialize: vi.fn(),
  dispose: vi.fn(),
  logout: vi.fn(),
  changePassword: vi.fn(),
  apiFetch: vi.fn(async (url: string): Promise<unknown> => answer(url)),
}))

vi.mock('@/composables/useAuth', () => ({ useAuth: () => auth }))

describe('App', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      new Response(JSON.stringify(url === '/public/setup' ? { setupRequired: false } : []), { status: 200 })))
  })

  afterEach(() => vi.unstubAllGlobals())

  it('switches between the start page and the profile and signs out', async () => {
    i18n.global.locale.value = 'en'
    await router.push('/')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    await flushPromises()

    await vi.waitFor(() => expect(wrapper.text()).toContain('Welcome back, alice'))
    expect(wrapper.get('header [aria-current="page"]').text()).toBe('Games')
    await wrapper.get('header [data-profile-link]').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.name).toBe('profile'))
    await vi.waitFor(() => expect(wrapper.text()).toContain('Your profile'))
    await wrapper.findAll('header button').find(button => button.text() === 'Sign out')!.trigger('click')
    expect(auth.logout).toHaveBeenCalledOnce()
    expect(auth.initialize).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('leads an address it does not know to the start page', async () => {
    await router.push('/collection')
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    await flushPromises()

    expect(router.currentRoute.value.path).toBe('/')
    expect(router.currentRoute.value.name).toBe('home')
    await vi.waitFor(() => expect(wrapper.get('header [aria-current="page"]').text()).toBe('Games'))
    wrapper.unmount()
  })

  it('shows nothing but the setup until the administrator has a password', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      new Response(JSON.stringify(url === '/public/setup' ? { setupRequired: true } : []), { status: 200 })))
    auth.initialize.mockClear()
    await router.push('/')
    const wrapper = mount(App, { global: { plugins: [i18n, router] } })
    await flushPromises()

    await vi.waitFor(() => expect(wrapper.find('[data-setup]').exists()).toBe(true))
    expect(wrapper.find('header').exists()).toBe(false)
    // No session is restored before the installation has an owner.
    expect(auth.initialize).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('shows no page for visitors while the session is still being restored', async () => {
    let restored!: () => void
    auth.initialize.mockImplementationOnce(() => new Promise<void>(resolve => { restored = resolve }))
    await router.push('/')
    const wrapper = mount(App, { global: { plugins: [i18n, router] } })
    await flushPromises()

    expect(wrapper.find('header').exists()).toBe(false)
    restored()
    await flushPromises()
    expect(wrapper.find('header').exists()).toBe(true)
    wrapper.unmount()
  })

  it('follows links within the app without loading the page anew', async () => {
    await router.push('/')
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    await flushPromises()
    const link = document.createElement('a')
    link.href = '/help?section=profile'
    document.body.appendChild(link)
    const download = document.createElement('a')
    download.href = '/api/admin/translations/export'
    document.body.appendChild(download)

    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    link.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(true)
    await vi.waitFor(() => expect(router.currentRoute.value.fullPath).toBe('/help?section=profile'))

    // Files from the server are left to the browser.
    const fileClick = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    download.dispatchEvent(fileClick)
    expect(fileClick.defaultPrevented).toBe(false)
    expect(router.currentRoute.value.path).toBe('/help')
    link.remove()
    download.remove()
    wrapper.unmount()
  })

  it('leads back to the top when the page already open is chosen again', async () => {
    await router.push('/help')
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    await flushPromises()
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined)

    const click = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })
    wrapper.get('footer [data-help-link]').element.dispatchEvent(click)

    expect(click.defaultPrevented).toBe(true)
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ top: 0 }))
    expect(router.currentRoute.value.fullPath).toBe('/help')
    scrollTo.mockRestore()
    wrapper.unmount()
  })

  it('tells the account its language once per choice, not with every page that loads', async () => {
    const told = () => auth.apiFetch.mock.calls.filter(([url]) => url === '/api/account/language').map(call => JSON.parse((call as unknown as [string, RequestInit])[1].body as string).language)
    localStorage.removeItem('languageTold')
    i18n.global.locale.value = 'en'
    auth.apiFetch.mockClear()
    await router.push('/')
    const first = mount(App, { global: { plugins: [i18n, router] } })
    await flushPromises()
    expect(told()).toEqual(['en'])
    first.unmount()

    // The page loads again: nothing new to tell.
    const second = mount(App, { global: { plugins: [i18n, router] } })
    await flushPromises()
    expect(told()).toEqual(['en'])

    i18n.global.locale.value = 'de'
    await flushPromises()
    expect(told()).toEqual(['en', 'de'])
    i18n.global.locale.value = 'en'
    await flushPromises()
    second.unmount()
  })

  it('reads where the account stands with the terms on signing in, but never asks the administrator', async () => {
    const asked = () => auth.apiFetch.mock.calls.filter(([url]) => url === '/api/terms/status').length
    auth.apiFetch.mockClear()
    await router.push('/')
    const user = mount(App, { global: { plugins: [i18n, router] } })
    await flushPromises()
    expect(asked()).toBe(1)
    user.unmount()

    auth.apiFetch.mockClear()
    auth.isAdmin.value = true
    try {
      const admin = mount(App, { global: { plugins: [i18n, router] } })
      await flushPromises()
      expect(asked()).toBe(0)
      expect(auth.apiFetch.mock.calls.some(([url]) => url.startsWith('/api/games/'))).toBe(false)
      expect(admin.find('[data-terms-dialog]').exists()).toBe(false)
      admin.unmount()
    } finally {
      auth.isAdmin.value = false
    }
  })

  it('opens a game from the menu, dealt by a seed and a level the address keeps for sharing', async () => {
    i18n.global.locale.value = 'en'
    await router.push('/')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    await flushPromises()

    await vi.waitFor(() => expect(wrapper.find('[data-game="codebreaker"]').exists()).toBe(true))
    await wrapper.get('[data-game="codebreaker"]').trigger('click')
    await vi.waitFor(() => expect(router.currentRoute.value.query.seed).toMatch(/^[A-Z2-9]{6}$/))
    expect(router.currentRoute.value.query.level).toBe('medium')
    // The title screen first: nothing dealt, no clock running, until Play.
    await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(true))
    expect(wrapper.find('[data-codebreaker]').exists()).toBe(false)
    expect(wrapper.find('[data-clock]').exists()).toBe(false)
    await wrapper.get('[data-title-play]').trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[data-codebreaker]').exists()).toBe(true))
    expect(wrapper.find('[data-clock]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('hands a card game\'s rules code from a link to the table, and drops it from the address', async () => {
    i18n.global.locale.value = 'en'
    await router.push('/play/colormatch?rules=ABCD')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    try {
      await vi.waitFor(() => expect(router.currentRoute.value.query.seed).toBeDefined())
      expect(tableDoor.rules).toBe('ABCD')
      expect(router.currentRoute.value.query.rules).toBeUndefined()
    } finally {
      tableDoor.rules = ''
      wrapper.unmount()
    }
  })

  it('explains every game: its goal, how it is played and what each level changes', async () => {
    i18n.global.locale.value = 'en'
    await router.push('/play/codebreaker?level=hard&seed=K7F3Q2')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    try {
      // Each level says what it changes on the title screen too.
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(true))
      expect(wrapper.get('[data-level-hint]').text()).toBe('5 of 8 colours, which may repeat, 10 rows.')
      // How to play opens from the title; in a game there is no help button.
      expect(wrapper.find('[data-help-text]').exists()).toBe(false)
      await wrapper.get('[data-title-help]').trigger('click')
      const help = wrapper.get('[data-help-text]').text()
      expect(help).toContain('Find the hidden colour code')
      expect(help).toContain('A hollow square: one colour is in the code, but elsewhere.')
      expect(wrapper.get('[data-help-level="hard"]').text()).toBe('5 of 8 colours, which may repeat, 10 rows.')
      await wrapper.get('[data-title-play]').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-codebreaker]').exists()).toBe(true))
      expect(wrapper.find('[data-game-help]').exists()).toBe(false)
    } finally {
      wrapper.unmount()
    }
    const games = await import('@/i18n/en/games.json')
    for (const { id } of (await import('@/games/registry')).GAMES) {
      const guide = (games.default as Record<string, { guide?: Record<string, string> }>)[id]!.guide!
      expect(Object.keys(guide).sort()).toEqual(['easy', 'goal', 'hard', 'how', 'medium'])
    }
  })

  it('goes back to the title on Escape, the game on hold, and back into it on Escape', async () => {
    i18n.global.locale.value = 'en'
    await router.push('/play/codebreaker?level=medium&seed=K7F3Q3')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    try {
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(true))
      await wrapper.get('[data-title-play]').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-codebreaker]').exists()).toBe(true))
      await wrapper.get('[data-game-area]').trigger('pointerdown')
      await wrapper.get('[data-color="0"]').trigger('click')
      const board = wrapper.get('[data-codebreaker]').html()

      escape()
      await vi.waitFor(() => expect(wrapper.find('[data-title-resume]').exists()).toBe(true))
      expect(document.body.textContent).not.toContain('Leave this game?')

      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(false))
      expect(wrapper.get('[data-codebreaker]').html()).toBe(board)

      // A game that takes Escape itself (preventing its default) keeps it.
      window.addEventListener('keydown', event => event.preventDefault(), { once: true, capture: true })
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      await new Promise(resolve => setTimeout(resolve, 10))
      expect(wrapper.find('[data-title-screen]').exists()).toBe(false)
    } finally {
      wrapper.unmount()
    }
  })

  it('puts a game begun on hold behind its title, and asks before the title leaves it', async () => {
    i18n.global.locale.value = 'en'
    await router.push('/play/codebreaker?level=medium&seed=K7F3Q2')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    try {
      // On the title screen the level changes at once, and the title stays.
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(true))
      // A tap as a finger makes it (pointer down, then click): the title is no game begun.
      await wrapper.get('[data-title-screen] [data-level="hard"]').trigger('pointerdown')
      await wrapper.get('[data-title-screen] [data-level="hard"]').trigger('click')
      await vi.waitFor(() => expect(router.currentRoute.value.query.level).toBe('hard'))
      expect(document.body.textContent).not.toContain('Leave this game?')
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(true))
      await wrapper.get('[data-title-play]').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-codebreaker]').exists()).toBe(true))

      await wrapper.get('[data-game-area]').trigger('pointerdown')
      await wrapper.get('[data-color="0"]').trigger('click')
      // In a game there are no levels to change. Back puts the game on hold behind the title, as it was.
      expect(wrapper.find('[data-level]').exists()).toBe(false)
      const board = wrapper.get('[data-codebreaker]').html()
      await wrapper.get('[data-back]').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-title-resume]').exists()).toBe(true))
      expect(document.body.textContent).not.toContain('Leave this game?')
      expect(wrapper.get('[data-challenge]').text()).toContain('K7F3Q2')
      expect(wrapper.find('[data-title-share]').exists()).toBe(true)
      await wrapper.get('[data-title-resume]').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(false))
      expect(wrapper.get('[data-codebreaker]').html()).toBe(board)

      // Leaving the title ends the game on hold: asked first, and one may stay.
      await wrapper.get('[data-back]').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-title-resume]').exists()).toBe(true))
      await wrapper.get('[data-title-screen] [data-level="easy"]').trigger('click')
      await vi.waitFor(() => expect(document.body.textContent).toContain('Leave this game?'))
      const button = (label: string) => [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === label)!
      button('Keep playing').click()
      await flushPromises()
      expect(document.body.textContent).not.toContain('Leave this game?')
      expect(wrapper.find('[data-title-resume]').exists()).toBe(true)
      expect(router.currentRoute.value.query.level).toBe('hard')

      // A new game from the title: asked too, then a new board at once.
      await wrapper.get('[data-title-new-game]').trigger('click')
      await vi.waitFor(() => expect(document.body.textContent).toContain('Leave this game?'))
      button('Leave game').click()
      await vi.waitFor(() => expect(router.currentRoute.value.query.seed).not.toBe('K7F3Q2'))
      await vi.waitFor(() => expect(wrapper.find('[data-codebreaker]').exists()).toBe(true))
      expect(wrapper.find('[data-title-screen]').exists()).toBe(false)
    } finally {
      wrapper.unmount()
    }
  })

  it('keeps a Poker Rogue run begun on this device: leaving asks nothing, and its page opens it again', async () => {
    i18n.global.locale.value = 'en'
    localStorage.removeItem('playlog.save.rogue')
    await router.push('/play/rogue?level=hard&seed=K7F3Q2')
    await router.isReady()
    let wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    try {
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(true))
      await wrapper.get('[data-title-play]').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-hand] button').exists()).toBe(true))
      await wrapper.get('[data-game-area]').trigger('pointerdown')
      await wrapper.get('[data-discard]').trigger('click')
      await wrapper.findAll('[data-hand] button')[0]!.trigger('click')
      await wrapper.get('[data-discard]').trigger('click')
      // To the games: no question, the run is kept.
      await router.push('/')
      await flushPromises()
      expect(document.body.textContent).not.toContain('Leave this game?')
      expect(router.currentRoute.value.path).toBe('/')
      expect(JSON.parse(localStorage.getItem('playlog.save.rogue')!)).toMatchObject({ seed: 'K7F3Q2', level: 'hard', state: { discardsLeft: 1 } })
    } finally {
      wrapper.unmount()
    }

    // The game's page without a code: the kept run, waiting behind the title.
    await router.push('/play/rogue')
    wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    try {
      await vi.waitFor(() => expect(wrapper.find('[data-title-resume]').exists()).toBe(true))
      expect(router.currentRoute.value.query).toMatchObject({ seed: 'K7F3Q2', level: 'hard' })
      await wrapper.get('[data-title-resume]').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(false))
      expect(wrapper.get('[data-discards]').text()).toBe('1')
      // Another board of it replaces the kept run: asked first.
      await wrapper.get('[data-back]').trigger('click')
      await vi.waitFor(() => expect(wrapper.find('[data-title-new-game]').exists()).toBe(true))
      await wrapper.get('[data-title-new-game]').trigger('click')
      await vi.waitFor(() => expect(document.body.textContent).toContain('Leave this game?'))
      ;[...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Leave game')!.click()
      await vi.waitFor(() => expect(router.currentRoute.value.query.seed).not.toBe('K7F3Q2'))
      // The new board, kept in its place.
      await vi.waitFor(() => expect(JSON.parse(localStorage.getItem('playlog.save.rogue')!).seed).toBe(router.currentRoute.value.query.seed))
    } finally {
      wrapper.unmount()
      localStorage.removeItem('playlog.save.rogue')
    }
  })

  it('opens endless Poker Rogue only from a run won: its kept run goes on from the title, any other address deals Poker Rogue', async () => {
    i18n.global.locale.value = 'en'
    localStorage.removeItem('playlog.save.rogue')
    await router.push('/play/rogue-endless?level=medium&seed=K7F3Q2')
    await router.isReady()
    let wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    try {
      await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/play/rogue'))
      expect(router.currentRoute.value.query).toMatchObject({ seed: 'K7F3Q2', level: 'medium' })
    } finally {
      wrapper.unmount()
    }

    const now = new Date().toISOString()
    localStorage.setItem('playlog.save.rogue-endless', JSON.stringify({
      seed: 'K7F3Q2', level: 'medium', playedMs: 61_000, startedAt: now, savedAt: now,
      state: { v: 1, phase: 'shop', floor: 8, stage: 2, money: 20, mods: [], levels: {}, runTotal: 9000, bestHand: 1234, nextModId: 1000, deck: [], hand: [], roundScore: 0, handsLeft: 1, discardsLeft: 0, sortBy: 'rank', offers: [{ kind: 'upgrade', hand: 'pair', cost: 3 }], rerolls: 0 },
    }))
    await router.push('/play/rogue')
    wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    try {
      await vi.waitFor(() => expect(wrapper.find('[data-title-go-on]').exists()).toBe(true))
      expect(wrapper.get('[data-title-go-on]').text()).toContain('1:01')
      await wrapper.get('[data-title-go-on]').trigger('click')
      await vi.waitFor(() => expect(router.currentRoute.value.path).toBe('/play/rogue-endless'))
      // Straight back into the endless run, at its shop.
      await vi.waitFor(() => expect(wrapper.find('[data-offer-index="0"]').exists()).toBe(true))
      expect(wrapper.find('[data-title-screen]').exists()).toBe(false)
    } finally {
      wrapper.unmount()
      localStorage.removeItem('playlog.save.rogue-endless')
    }
  })

  it('closes a card game touched at the table back to its title, whose address stays the same', async () => {
    i18n.global.locale.value = 'en'
    await router.push('/play/bingo?level=medium&seed=K7F3Q2')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [i18n, router] }, attachTo: document.body })
    try {
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(true))
      await wrapper.get('[data-title-play]').trigger('click')
      await vi.waitFor(() => expect(document.querySelector('[data-table-close]')).not.toBeNull())
      // A touch counts as having begun.
      await wrapper.get('[data-game-area]').trigger('pointerdown')
      ;(document.querySelector('[data-table-close]') as HTMLElement).click()
      await vi.waitFor(() => expect(wrapper.find('[data-title-screen]').exists()).toBe(true))
      expect(wrapper.find('[data-card-hub]').exists()).toBe(false)
      expect(wrapper.find('[data-back]').exists()).toBe(true)
    } finally {
      const cards = await import('@/games/cards/session')
      cards.close()
      wrapper.unmount()
    }
  })
})
