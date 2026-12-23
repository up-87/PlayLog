import { mount, type VueWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { i18n } from '@/i18n'
import CardHub from '@/games/cards/CardHub.vue'
import { SHOW_TITLE } from '@/games/registry'
import TableLayer from '@/games/cards/TableLayer.vue'
import ModePicker from '@/games/duel/ModePicker.vue'
import ChatPanel from '@/games/cards/ui/ChatPanel.vue'
import { act, close, host, session } from '@/games/cards/session'
import { openTable, tableDoor } from '@/games/table-door'
import { GAMES } from '@/games/registry'
import { CARD_GAMES } from '@/games/cards/games'
import { encodeRules, groupedCode } from '@/games/cards/engine/rulesCode'
import { defaultOptions } from '@/games/cards/engine/types'
import type { CmState } from '@/games/cards/games/color-match'

/** The settings, as the title screen's ⚙ opens them: the table's top bar has no button for them. */
async function openSettings(layer: VueWrapper) {
  tableDoor.settings = true
  await layer.vm.$nextTick()
}

// Room codes need the server; without it the offline ways remain.
vi.mock('@/games/cards/network/relay', async original => ({ ...(await original<object>()), relayAvailable: () => Promise.resolve(false) }))

vi.mock('@/composables/useAuth', () => ({
  useAuth: () => ({ currentUser: ref('alice'), isAuthenticated: computed(() => true) }),
}))

// No real connections in tests: hosting gets a made-up invite.
vi.mock('@/games/cards/network/webrtc-hub', async original => ({
  ...(await original<object>()),
  HostHub: class {
    onLink = () => {}
    newInvite = () => Promise.resolve('offer')
    acceptAnswer = () => Promise.resolve(undefined)
    close() {}
  },
}))

const showTitle = vi.fn()

const record = vi.fn(() => true)
vi.mock('@/composables/usePlayLog', () => ({ usePlayLog: () => ({ record }) }))

describe('the table', () => {
  let page: VueWrapper | undefined
  let layer: VueWrapper | undefined

  beforeEach(() => {
    i18n.global.locale.value = 'en'
    localStorage.clear()
    record.mockClear()
    showTitle.mockClear()
    vi.useFakeTimers()
  })
  afterEach(() => {
    page?.unmount()
    layer?.unmount()
    page = layer = undefined
    close()
    vi.useRealTimers()
  })

  /** A card game's page, and the table over it once open (as the app shows it). */
  const open = (game = 'colormatch') => {
    page = mount(CardHub, { props: { game }, global: { plugins: [i18n], provide: { [SHOW_TITLE as symbol]: showTitle } }, attachTo: document.body })
    return page
  }
  const table = () => {
    expect(tableDoor.open).toBe(true)
    layer ??= mount(TableLayer, { global: { plugins: [i18n] }, attachTo: document.body })
    return layer
  }
  /** The lobby from the home page, hosted: the way to play with others. */
  const hosted = async (game = '') => {
    openTable(game)
    const layer = table()
    await layer.get('[data-start="host"]').trigger('click')
    await layer.vm.$nextTick()
    return layer
  }

  it('lists each card game in the menu on its own', () => {
    const ids = GAMES.map(game => game.id)
    expect(ids).toEqual(expect.arrayContaining(['blackjack', 'holdem', 'draw', 'brag', 'colormatch', 'president', 'palace', 'hearts', 'bombdraw', 'bingo', 'skat', 'doppelkopf', 'liarsdice', 'fivedice', 'dots', 'sketch', 'ludo', 'ladders', 'bunny', 'resort', 'estate', 'life']))
    expect(ids).not.toContain('cards')
    expect(GAMES.filter(game => game.table)).toHaveLength(22)
  })

  it('deals a card game’s page at once, solo against bots, under the account’s name, over the whole page', async () => {
    open('hearts')
    expect(session.role).toBe('solo')
    expect(session.snapshot?.match?.game).toBe('hearts')
    expect(session.snapshot?.members[0]!.name).toBe('alice')
    const layer = table()
    await layer.vm.$nextTick()
    expect(layer.get('[data-table-layer]').classes()).toContain('fixed')
    expect(layer.find('[data-card-start]').exists()).toBe(false)
    expect(layer.find('[data-lobby]').exists()).toBe(false)
    expect(layer.find('[data-start-game]').exists()).toBe(false)
    // Hearts takes four, no more and no fewer: the bots' strength and pace, but not their number.
    await openSettings(layer)
    expect(layer.find('[data-bot-settings] [data-option="botLevel"]').exists()).toBe(true)
    expect(layer.find('[data-bots-up]').exists()).toBe(false)
  })

  it('sets the number of bots in the header, kept for next time; a game already played in asks first', async () => {
    open()
    const layer = table()
    await layer.vm.$nextTick()
    expect(layer.find('[data-bot-settings]').exists()).toBe(false)
    await openSettings(layer)
    expect(layer.get('[data-bots]').text()).toContain('3')
    await layer.get('[data-bots-up]').trigger('click')
    expect(session.snapshot!.match!.seats).toHaveLength(5)
    expect(localStorage.getItem('playlog.cards.bots.colormatch')).toBe('4')

    act({ type: 'nothing' })
    await layer.get('[data-bots-down]').trigger('click')
    expect(session.snapshot!.match!.seats).toHaveLength(5)
    await vi.waitFor(() => expect(document.body.textContent).toContain('Deal anew?'))
    ;[...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Deal anew')!.click()
    expect(session.snapshot!.match!.seats).toHaveLength(4)
    expect(record).not.toHaveBeenCalled()
  })

  it('changes the bots’ strength, pace and names in the game on', async () => {
    open()
    const layer = table()
    await openSettings(layer)
    const startedAt = session.snapshot!.match!.startedAt
    await layer.get('[data-option="botLevel"] [data-value="hard"]').trigger('click')
    await layer.get('[data-option="botSpeed"] [data-value="fast"]').trigger('click')
    expect(session.snapshot!.settings).toEqual(expect.objectContaining({ botLevel: 'hard', botSpeed: 'fast' }))
    const bot = session.snapshot!.members.find(member => member.bot)!
    await layer.get(`[data-bot-name="${bot.id}"]`).setValue('Robo')
    await layer.get(`[data-bot-name="${bot.id}"]`).trigger('change')
    expect(session.snapshot!.match!.seats.find(seat => seat.id === bot.id)!.name).toBe('Robo')
    expect(session.snapshot!.match!.startedAt).toBe(startedAt)
    await layer.get('[data-bot-settings-close]').trigger('click')
    expect(layer.find('[data-bot-settings]').exists()).toBe(false)
  })

  it('closes a solo game back to its title screen', async () => {
    open()
    const layer = table()
    await layer.get('[data-table-close]').trigger('click')
    expect(tableDoor.open).toBe(false)
    expect(session.role).toBeNull()
    await page!.vm.$nextTick()
    expect(showTitle).toHaveBeenCalled()
  })

  it('opens the lobby from the home page only to play together: host or join, no solo', async () => {
    openTable()
    const layer = table()
    expect(layer.get('[data-table-layer] header').text()).toContain('Lobby')
    expect(layer.find('[data-start="solo"]').exists()).toBe(false)
    expect(layer.find('[data-start="host"]').exists()).toBe(true)
    expect(layer.find('[data-start="join"]').exists()).toBe(true)
  })

  it('makes the lobby first, then the game is chosen in it', async () => {
    const layer = await hosted()
    expect(session.snapshot?.settings.game).toBeNull()
    expect(layer.get<HTMLButtonElement>('[data-start-game]').element.disabled).toBe(true)
    expect(layer.get('[data-choose-first]').text()).toContain('Choose a game first.')
    expect(layer.find('[data-rules]').exists()).toBe(false)
    await layer.get('[data-pick="four"]').trigger('click')
    expect(layer.get('[data-table-layer] header').text()).toContain('Four in a Row')
    expect(layer.get<HTMLButtonElement>('[data-start-game]').element.disabled).toBe(false)
    await layer.get('[data-start-game]').trigger('click')
    await vi.dynamicImportSettled()
    await vi.waitFor(() => expect(layer.find('[data-four]').exists()).toBe(true))
  })

  it('chats: a line written goes to everyone at the table, with its writer’s name', async () => {
    await hosted()
    host()!.join('ann', 'Ann')
    host()!.say('ann', '  hi   all ')
    const chat = mount(ChatPanel, { props: { chat: session.snapshot!.chat, you: session.snapshot!.you }, global: { plugins: [i18n] } })
    expect(chat.get('[data-chat-line]').text()).toContain('Ann')
    expect(chat.get('[data-chat-line]').text()).toContain('hi all')
    await chat.get('[data-chat-input]').setValue('Ready?')
    await chat.get('form').trigger('submit')
    expect(session.snapshot!.chat.map(line => [line.name, line.text])).toEqual([['Ann', 'hi all'], [session.snapshot!.members[0]!.name, 'Ready?']])
    expect((chat.get('[data-chat-input]').element as HTMLInputElement).value).toBe('')
    chat.unmount()
  })

  it('shows the setup guide with its exact words before hosting or joining', () => {
    openTable()
    const guide = table().get('[data-setup-guide]').text()
    expect(guide).toContain('How to Connect Phones (Setup Guide)')
    expect(guide).toContain('One player turns on their phone\'s Personal Hotspot (cellular data can stay OFF).')
    expect(guide).toContain('Host shows QR -> Player scans -> Player shows reply QR -> Host scans back.')
  })

  it('leaves two phones to the lobby: a game of two offers the computer, one device, and a friend by correspondence', () => {
    const picker = mount(ModePicker, { props: { level: 'medium', game: 'chess' }, global: { plugins: [i18n], stubs: { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } } } })
    expect(picker.findAll('[data-mode]').map(each => each.attributes('data-mode'))).toEqual(['computer', 'local', 'online'])
    expect(picker.get('[data-mode="online"]').attributes('href')).toBe('/match?game=chess')
    picker.unmount()
  })

  it('lists the games that fit the people at the table, the others behind a link, and marks where bots fill seats', async () => {
    const layer = await hosted()
    host()!.join('ann', 'Ann')
    host()!.join('bea', 'Bea')
    await layer.vm.$nextTick()
    // Three people: the games of two are not offered.
    expect(layer.find('[data-pick="chess"]').exists()).toBe(false)
    expect(layer.get('[data-unfit-toggle]').text()).toBe("Games that don't work with your current number of players (8)")
    expect(layer.find('[data-unfit]').exists()).toBe(false)
    await layer.get('[data-unfit-toggle]').trigger('click')
    expect(layer.findAll('[data-unfit-game]').map(each => each.attributes('data-unfit-game'))).toEqual(['four', 'chess', 'fleet', 'ttt', 'checkers', 'reversi', 'mill', 'backgammon'])
    // Hearts needs four: a bot takes the empty seat.
    expect(layer.get('[data-pick="hearts"] [data-bot-seats]').text()).toBe('+1')
    expect(layer.find('[data-pick="hearts"] [data-bot-seats] [data-icon=bot]').exists()).toBe(true)
    expect(layer.find('[data-pick="colormatch"] [data-bot-seats]').exists()).toBe(false)
    await layer.get('[data-pick="hearts"]').trigger('click')
    expect(layer.get('[data-bot-note]').text()).toContain('Bots take the empty seats (1).')
  })

  it('opens the settings first, as a page of their own, and deals only when they close', async () => {
    tableDoor.settings = true
    open()
    const layer = table()
    await vi.waitFor(() => expect(layer.find('[data-bot-settings]').exists()).toBe(true))
    expect(session.snapshot?.match).toBeNull()
    // Fewer bots take their seats; still nothing is dealt.
    await layer.get('[data-bots-down]').trigger('click')
    expect(session.snapshot?.match).toBeNull()
    expect(session.snapshot?.members.filter(member => member.bot)).toHaveLength(2)
    await layer.get('[data-bot-settings-close]').trigger('click')
    expect(session.snapshot?.match).not.toBeNull()
    expect(session.snapshot?.match?.seats).toHaveLength(3)
    // Open again during the game, the table is out of sight behind them.
    await vi.dynamicImportSettled()
    await vi.waitFor(() => expect(layer.find('[data-color-match]').isVisible()).toBe(true))
    await openSettings(layer)
    expect(layer.find('[data-color-match]').isVisible()).toBe(false)
  })

  it('takes the rules of a shared link, and keeps, uses and enters rules by their code', async () => {
    const specs = CARD_GAMES.colormatch.options
    const noMirrors = encodeRules(specs, { ...defaultOptions(specs), mirrors: 0 })
    tableDoor.rules = noMirrors
    tableDoor.settings = true
    open()
    const layer = table()
    await vi.waitFor(() => expect(layer.find('[data-bot-settings]').exists()).toBe(true))
    expect(session.snapshot?.settings.options.colormatch?.mirrors).toBe(0)
    expect(tableDoor.rules).toBe('')
    expect(layer.get('[data-rules-code]').text()).toBe(groupedCode(noMirrors))

    // Kept under a name, then the rules changed: the set brings them back.
    await layer.get('[data-rules-save]').trigger('click')
    await layer.get('[data-rules-name]').setValue('No mirrors')
    await layer.get('[data-rules-save-confirm]').trigger('submit')
    expect(layer.find('[data-rule-set="No mirrors"] [data-rule-set-current]').exists()).toBe(true)
    await layer.get('[data-solo-rules] [data-option="mirrors"] [data-value="8"]').trigger('click')
    expect(session.snapshot?.settings.options.colormatch?.mirrors).toBe(8)
    await layer.get('[data-rule-set="No mirrors"] [data-rule-set-use]').trigger('click')
    expect(session.snapshot?.settings.options.colormatch?.mirrors).toBe(0)
    expect(JSON.parse(localStorage.getItem('playlog.cards.ruleSets.colormatch')!)).toEqual([{ name: 'No mirrors', code: noMirrors }])

    // A code typed in: a wrong one is refused, a right one taken.
    await layer.get('[data-rules-enter]').trigger('click')
    await layer.get('[data-rules-code-input]').setValue('ZZZZ')
    await (layer.get('[data-rules-code-input]').element as HTMLInputElement).form!.dispatchEvent(new Event('submit'))
    await layer.vm.$nextTick()
    expect(layer.find('[data-rules-code-wrong]').exists()).toBe(true)
    const defaults = encodeRules(specs, defaultOptions(specs))
    await layer.get('[data-rules-code-input]').setValue(groupedCode(defaults).toLowerCase())
    await (layer.get('[data-rules-code-input]').element as HTMLInputElement).form!.dispatchEvent(new Event('submit'))
    await layer.vm.$nextTick()
    expect(session.snapshot?.settings.options.colormatch?.mirrors).toBe(8)

    await layer.get('[data-rule-set="No mirrors"] [data-rule-set-remove]').trigger('click')
    expect(layer.find('[data-rule-set="No mirrors"]').exists()).toBe(false)

    // A house rule variation in one tap: its rules set, the button marked.
    await layer.get('[data-preset="chaos"]').trigger('click')
    expect(session.snapshot?.settings.options.colormatch).toMatchObject({ handSize: 10, doubles: true, stacking: 'all' })
    expect(layer.get('[data-preset="chaos"]').attributes('aria-pressed')).toBe('true')
    expect(layer.get('[data-preset="pieper"]').attributes('aria-pressed')).toBe('false')
  })

  it('plays Color Match against bots, with the LAST CARD! button, logs the game when it ends, and deals again', async () => {
    open()
    const layer = table()
    await vi.dynamicImportSettled()
    await vi.waitFor(() => expect(layer.find('[data-color-match]').exists()).toBe(true))
    expect(layer.findAll('[data-my-hand] [data-hand-card]')).toHaveLength(7)
    // Solo, the rules are in the settings of the top bar, the bots' pace among them.
    await openSettings(layer)
    await layer.get('[data-solo-rules] [data-option="pace"] [data-value="slow"]').trigger('click')
    expect(session.snapshot?.settings.options.colormatch?.pace).toBe('slow')
    // How the pile shows is the device's, in the settings too: only the top card.
    await layer.get('[data-option="pileStack"] [data-value="top"]').trigger('click')
    // The top card has no ring in the colour in play, unless chosen there.
    expect(layer.find('[data-ring]').exists()).toBe(false)
    await layer.get('[data-option="colorRing"] [data-value="on"]').trigger('click')
    expect(['red', 'yellow', 'green', 'blue']).toContain(layer.get('[data-ring]').attributes('data-ring'))
    expect(localStorage.getItem('playlog.cards.colorRing')).toBe('on')
    await layer.get('[data-option="colorRing"] [data-value="off"]').trigger('click')
    expect(layer.find('[data-ring]').exists()).toBe(false)
    // The cards that may be played are lifted, the rest dimmed, unless turned off there: then none stands out.
    await layer.get('[data-option="colorHints"] [data-value="off"]').trigger('click')
    expect(localStorage.getItem('playlog.cards.colorHints')).toBe('off')
    expect(layer.findAll('[data-my-hand] .color-card.playable, [data-my-hand] .color-card.dim')).toHaveLength(0)
    // On one's turn the hand is lit and the line above it a banner, as at the other tables.
    expect(layer.get('[data-my-hand]').classes('my-turn')).toBe(layer.find('[data-your-turn]').exists())
    await layer.get('[data-option="colorHints"] [data-value="on"]').trigger('click')
    await layer.get('[data-bot-settings-close]').trigger('click')
    expect(localStorage.getItem('playlog.cards.stack.colormatch')).toBe('off')

    // Only the others sit up there, their cards as little backs.
    expect(layer.findAll('[data-seat]')).toHaveLength(3)
    expect(layer.findAll('[data-seat] [data-backs="7"]')).toHaveLength(3)

    // The hand by number: the numbers rise, whatever their colour.
    await layer.get('[data-hand-sort][data-sort="color"]').trigger('click')
    expect(layer.get('[data-hand-sort]').attributes('data-sort')).toBe('number')
    const symbols = layer.findAll('[data-my-hand] [data-hand-card]').map(card => card.attributes('data-hand-card')!.split(':')[1]!)
    const order = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'skip', 'reverse', 'draw2', 'wild', 'wild4', 'mirror']
    expect(symbols.map(symbol => order.indexOf(symbol))).toEqual([...symbols.map(symbol => order.indexOf(symbol))].sort((x, y) => x - y))

    // A bot's move: a bubble at its seat and a line in the log, no toast.
    const bot = host()!.match!.state as CmState
    const seat = bot.current === 0 ? 1 : bot.current
    bot.current = seat
    // A plain number, which does nothing to the player.
    const card = Object.assign(bot.hands[seat]![0]!, { color: 'red', symbol: '5' })
    bot.discard.push({ ...bot.discard.at(-1)!, id: 999, color: 'red', symbol: '5' })
    bot.color = 'red'
    bot.pending = 0
    host()!.act(host()!.match!.seats[seat]!.id, { type: 'play', card: card.id })
    await layer.vm.$nextTick()
    expect(layer.get(`[data-seat="${seat}"] [data-seat-note]`).text()).toMatch(/^plays /)
    expect(layer.get(`[data-seat="${seat}"] [data-seat-note]`).attributes('data-latest')).toBeDefined()
    expect(layer.find('[data-toast]').exists()).toBe(false)
    // The bubble stays; when that seat is to move again it is acting, and its bubble is empty.
    bot.current = seat
    host()!.broadcast()
    await layer.vm.$nextTick()
    expect(layer.find(`[data-seat="${seat}"] [data-seat-note]`).exists()).toBe(false)
    // Another seat's move is the latest; the earlier one, shown again, is fainter.
    const other = [1, 2, 3].find(index => index !== seat)!
    bot.current = other
    const next = Object.assign(bot.hands[other]![0]!, { color: 'red', symbol: '6' })
    host()!.act(host()!.match!.seats[other]!.id, { type: 'play', card: next.id })
    await layer.vm.$nextTick()
    expect(layer.get(`[data-seat="${other}"] [data-seat-note]`).attributes('data-latest')).toBeDefined()
    const older = layer.find(`[data-seat="${seat}"] [data-seat-note]`)
    if (older.exists()) {
      expect(older.attributes('data-latest')).toBeUndefined()
      expect(Number((older.element as HTMLElement).style.opacity)).toBeLessThan(1)
    }
    await layer.get('[data-log-open]').trigger('click')
    expect(layer.get('[data-log-lines]').text()).toContain(`${host()!.match!.seats[seat]!.name} plays`)
    await layer.get('[data-log-close]').trigger('click')

    // Down to two cards, the player calls the last card while playing: on their turn, with a card to play.
    const state = host()!.match!.state as CmState
    state.hands[0] = state.hands[0]!.slice(0, 2)
    state.current = other
    host()!.broadcast()
    await layer.vm.$nextTick()
    expect(layer.find('[data-last-card]').exists()).toBe(false)
    state.current = 0
    state.drawn = null
    state.pending = 0
    Object.assign(state.hands[0]![0]!, { color: state.color, symbol: '7' })
    host()!.broadcast()
    await layer.vm.$nextTick()
    await layer.get('[data-last-card]').trigger('click')
    expect(state.called[0]).toBe(true)

    // Another's call is a sticker on their seat; one who did not call, a warning there.
    state.called[other] = true
    state.hands[other] = state.hands[other]!.slice(0, 2)
    host()!.broadcast()
    await layer.vm.$nextTick()
    expect(layer.get(`[data-seat="${other}"] [data-called]`).text()).toContain('last card!')
    state.called[other] = false
    state.hands[other] = state.hands[other]!.slice(0, 1)
    state.catchable = other
    host()!.broadcast()
    await layer.vm.$nextTick()
    expect(layer.get(`[data-seat="${other}"] [data-uncalled]`).text()).toContain("didn't call!")

    host()!.endMatch()
    await layer.vm.$nextTick()
    expect(layer.get('[data-summary]').text()).toContain('Color Match is over')
    expect(record).toHaveBeenCalledWith(expect.objectContaining({ game: 'colormatch', level: 'medium' }))
    await layer.get('[data-play-again]').trigger('click')
    expect(session.snapshot?.match?.game).toBe('colormatch')
  })

  it('pauses when a phone is lost: the host continues with a bot, or shows a new invite to reconnect', async () => {
    const layer = await hosted('ttt')
    host()!.join('ann', 'Ann')
    host()!.start()
    await vi.dynamicImportSettled()
    await layer.vm.$nextTick()
    expect(host()!.match!.seats.map(seat => seat.id)).toEqual([session.snapshot!.host, 'ann'])
    expect(layer.find('[data-paused]').exists()).toBe(false)

    host()!.lost('ann')
    await layer.vm.$nextTick()
    const paused = layer.get('[data-paused]')
    expect(paused.text()).toContain('Game paused')
    expect(paused.text()).toContain('Ann lost the connection.')
    await paused.get('[data-reconnect]').trigger('click')
    expect(layer.find('[data-paused] [data-host-invite]').exists()).toBe(true)

    await layer.get('[data-bot-for]').trigger('click')
    expect(layer.find('[data-paused]').exists()).toBe(false)
    expect(host()!.match!.paused).toEqual([])
  })

  it('leaves the table from the lobby', async () => {
    const layer = await hosted()
    await layer.get('[data-disconnect]').trigger('click')
    await vi.waitFor(() => expect(document.body.textContent).toContain('Disconnect?'))
    const confirm = [...document.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Leave / Disconnect' && button.closest('[role="alertdialog"], [role="dialog"]:not([data-table-layer])'))
    confirm!.click()
    expect(tableDoor.open).toBe(false)
    expect(session.role).toBeNull()
  })
})
