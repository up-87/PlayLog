import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import ManagerGame from '@/games/manager/ManagerGame.vue'
import { SAVE_GAME } from '@/games/registry'
import { decide } from '@/games/manager/events'
import { stepMinute } from '@/games/manager/match'
import { clubById, countryOfClub, LEAGUE_SIZE, makeWorld, overall, squadOf, startingClub, TIERS, type Career } from '@/games/manager/model'
import { COUNTRIES, towns } from '@/games/manager/names'
import {
  beginSeason, CALENDAR, completeDay, endSeason, fixtures, matchRandom, newCareer, ownTier, playTournament, prepareMatch, standings, takeOver,
} from '@/games/manager/season'
import { Random } from '@/games/random'
import { appeal, closeDeal, offerFee, offerTerms, startTalk, talkRefusal } from '@/games/manager/negotiation'
import { marketOpen, sell, wageBill, wageBudget } from '@/games/manager/season'

/** Plays [career] on to the season's end, deciding every event with its first choice but never selling. */
function playSeason(career: Career) {
  if (career.day < 0) beginSeason(career, 1, 'attack', 0)
  let guard = 0
  while (career.day >= 0 && guard++ < 80) {
    for (const note of career.notes.filter((entry) => entry.choices)) decide(career, note.id, note.choices!.includes('decline') ? 'decline' : note.choices![0]!, new Random('test', String(note.id)))
    const random = matchRandom(career)
    const prepared = prepareMatch(career, random)
    if (prepared) while (prepared.state.phase !== 'over') stepMinute(prepared.state, prepared.find, random)
    completeDay(career, prepared)
    if (career.sacked) return
  }
}

describe('the football manager world', () => {
  it('never gives a town the club word of its real club', () => {
    for (const country of COUNTRIES) {
      const world = makeWorld('K7F3Q2', 'medium', country)
      const list = towns(country)
      for (const club of world.clubs) {
        const town = list.find((entry) => club.name.includes(entry.name))!
        for (const word of town.not) expect(club.name.replace(town.name, '').split(' ')).not.toContain(word)
      }
      expect(new Set(world.clubs.map((club) => club.short)).size).toBe(world.clubs.length)
      expect(world.clubs.every((club) => countryOfClub(club.id) === country)).toBe(true)
    }
  })

  it('deals the same world from the same seed, another from another', () => {
    const a = makeWorld('K7F3Q2', 'medium', 'de')
    expect(makeWorld('K7F3Q2', 'medium', 'de').clubs.map((club) => club.name)).toEqual(a.clubs.map((club) => club.name))
    expect(makeWorld('ABCDEF', 'medium', 'de').clubs.map((club) => club.name)).not.toEqual(a.clubs.map((club) => club.name))
  })

  it('makes each club meet each other twice, once at home', () => {
    const rounds = fixtures('K7F3Q2', 1, 0)
    expect(rounds).toHaveLength((LEAGUE_SIZE - 1) * 2)
    for (const pairs of rounds) expect(new Set(pairs.flat()).size).toBe(LEAGUE_SIZE)
    const games = new Set(rounds.flat().map(([home, away]) => `${home}-${away}`))
    expect(games.size).toBe(LEAGUE_SIZE * (LEAGUE_SIZE - 1))
  })
})

describe('a football manager career', () => {
  it('starts at the smallest club of the third tier with the other countries kept light', () => {
    const career = newCareer('K7F3Q2', 'medium', 'en')
    expect(career.clubId).toBe(0)
    const club = startingClub(career.clubs)
    takeOver(career, club.id)
    expect(ownTier(career)).toBe(2)
    expect(squadOf(career, club.id).length).toBeGreaterThanOrEqual(20)
    expect(Object.keys(career.foreign).sort()).toEqual(COUNTRIES.filter((country) => country !== 'en').sort())
    expect(career.continental.alive).toHaveLength(32)
  })

  it('plays a whole season to promotion and relegation, and survives being saved', () => {
    const career = newCareer('K7F3Q2', 'easy', 'de')
    takeOver(career, career.clubs.filter((club) => club.tier === 2).sort((a, b) => b.rep - a.rep)[3]!.id)
    playSeason(career)
    expect(career.season).toBe(2)
    expect(career.history).toHaveLength(1)
    expect(career.leagues.every((league) => league.length === LEAGUE_SIZE)).toBe(true)
    // Kept as it is on the device.
    const copy = JSON.parse(JSON.stringify(career)) as Career
    expect(copy.players.length).toBe(career.players.length)
    if (!copy.sacked) {
      playSeason(copy)
      expect(copy.season).toBe(3)
    }
  })

  it('counts every played league match in the table', () => {
    const career = newCareer('K7F3Q2', 'medium', 'it', undefined)
    takeOver(career, startingClub(career.clubs).id)
    beginSeason(career, 0, 'youth', 1)
    for (let day = 0; day < 10; day++) completeDay(career)
    const leagueDays = CALENDAR.slice(0, 10).filter((date) => date.kind === 'league').length
    for (const tier of [0, 1, 2]) expect(standings(career, tier).every((row) => row.played === leagueDays)).toBe(true)
  })

  it('moves the manager abroad with that country’s season played up to the day', () => {
    const career = newCareer('K7F3Q2', 'medium', 'de')
    takeOver(career, startingClub(career.clubs).id)
    beginSeason(career, 1, 'attack', 0)
    for (let day = 0; day < 6; day++) completeDay(career)
    const spanish = career.foreign.es!.find((club) => club.tier === 1)!
    takeOver(career, spanish.id)
    expect(career.country).toBe('es')
    expect(career.foreign.de).toBeDefined()
    expect(career.foreign.es).toBeUndefined()
    expect(clubById(career, spanish.id).name).toBe(spanish.name)
    expect(standings(career, 1).find((row) => row.club === spanish.id)!.played).toBeGreaterThan(0)
  })

  it('sends the best players to the summer tournament every second year', () => {
    const career = newCareer('K7F3Q2', 'medium', 'en')
    takeOver(career, career.clubs.find((club) => club.tier === 0)!.id)
    career.season = 2
    const result = playTournament(career, new Random('x'))!
    expect(result.kind).toBe('world')
    expect(Object.values(result.stages).filter((stage) => stage === 5).length).toBeLessThanOrEqual(1)
    career.season = 3
    expect(playTournament(career, new Random('x'))).toBeUndefined()
  })

  it('offers other jobs or the end of the career after the sack', () => {
    const career = newCareer('K7F3Q2', 'medium', 'fr')
    takeOver(career, startingClub(career.clubs).id)
    beginSeason(career, 2, 'fortress', 0)
    career.board = 1
    for (let day = 0; day < CALENDAR.length && !career.sacked; day++) {
      career.board = 0.5
      completeDay(career)
    }
    expect(career.sacked).toBeDefined()
    void endSeason
  })
})

describe('football manager talks', () => {
  function ready() {
    const career = newCareer('K7F3Q2', 'medium', 'de')
    takeOver(career, startingClub(career.clubs).id)
    career.money = 50000
    return career
  }
  const forSale = (career: Career) => career.market.map((id) => career.players.find((player) => player.id === id)!).find((player) => player.club > 0 && !talkRefusal(career, player))!

  it('buys a player after a fee with his club and a contract on his terms', () => {
    const career = ready()
    const player = forSale(career)
    const talk = startTalk(career, player)
    expect(talk.phase).toBe('fee')
    offerFee(career, talk, talk.ask, 0)
    expect(talk.phase).toBe('contract')
    const money = career.money
    expect(offerTerms(career, talk, { ...talk.demand })).toBe(true)
    expect(closeDeal(career, talk, player, talk.demand)).toBeUndefined()
    expect(player.club).toBe(career.clubId)
    expect(player.wage).toBe(talk.demand.wage)
    expect(player.con).toBe(talk.demand.years)
    expect(player.status).toBe(talk.demand.status)
    expect(career.money).toBeCloseTo(money - talk.fee - talk.demand.signOn, 1)
    expect(wageBill(career)).toBeGreaterThan(0)
    expect(wageBudget(career)).toBeGreaterThan(0)
  })

  it('does a transfer agreed outside a window when the next one opens', () => {
    const career = ready()
    beginSeason(career, 1, 'attack', 0)
    while (marketOpen(career.day)) completeDay(career)
    career.money = 50000
    const player = forSale(career)
    const seller = player.club
    const talk = startTalk(career, player)
    offerFee(career, talk, talk.ask, 0)
    offerTerms(career, talk, { ...talk.demand })
    const money = career.money
    expect(closeDeal(career, talk, player, talk.demand)).toBe('later')
    expect(player.club).toBe(seller)
    expect(career.money).toBe(money)
    expect(talkRefusal(career, player)).toBe('pending')
    while (!marketOpen(career.day)) completeDay(career)
    expect(player.club).toBe(career.clubId)
    expect(player.wage).toBe(talk.demand.wage)
    expect(career.pending).toEqual([])
    expect(career.notes.some((entry) => entry.key === 'arrivals')).toBe(true)
    expect(career.ledger.transfers).toBeLessThanOrEqual(-talk.fee)
  })

  it('signs a player without a club at any time, but those are mostly old, weak or hurt', () => {
    const career = ready()
    beginSeason(career, 1, 'attack', 0)
    while (marketOpen(career.day)) completeDay(career)
    const level = TIERS[ownTier(career)]!.strength
    const free = career.players.filter((player) => player.club === 0)
    expect(free.length).toBeGreaterThanOrEqual(8)
    // Whoever is young and fit is not good: the good ones are signed elsewhere.
    for (const player of free) if (player.age <= 30 && player.inj === 0) expect(overall(player)).toBeLessThan(level - 3)
    expect(free.some((player) => player.inj > 0 || player.age >= 32)).toBe(true)
    const player = free.find((other) => !talkRefusal(career, other))!
    const talk = startTalk(career, player)
    offerTerms(career, talk, { ...talk.demand })
    expect(closeDeal(career, talk, player, talk.demand)).toBeUndefined()
    expect(player.club).toBe(career.clubId)
  })

  it('makes a club hang up on low offers, and then nobody talks for weeks', () => {
    const career = ready()
    const player = forSale(career)
    const talk = startTalk(career, player)
    for (let i = 0; i < 6 && talk.phase === 'fee'; i++) offerFee(career, talk, 5, 0)
    expect(talk.phase).toBe('failed')
    expect(talkRefusal(career, player)).toBe('cooling')
  })

  it('lets a player give way on money when offers come close, and weighs a signing fee against the wage', () => {
    const career = ready()
    const player = forSale(career)
    player.club = 0
    const talk = startTalk(career, player)
    expect(talk.phase).toBe('contract')
    talk.character.greed = 0.2
    talk.demand.wage = 20
    talk.patience = 5
    const offer = { ...talk.demand, wage: 19 }
    expect(appeal(talk.demand, offer, talk.character)).toBeLessThan(0)
    offerTerms(career, talk, offer)
    expect(talk.demand.wage).toBeLessThan(20)
    expect(talk.demand.wage).toBeGreaterThan(19)
    expect(appeal(talk.demand, { ...offer, signOn: talk.demand.signOn * 3 }, talk.character)).toBeGreaterThan(appeal(talk.demand, offer, talk.character))
  })

  it('pays the old club its share of a later sale', () => {
    const career = ready()
    const player = forSale(career)
    const seller = player.club
    const talk = startTalk(career, player)
    offerFee(career, talk, talk.ask, 20)
    offerTerms(career, talk, { ...talk.demand })
    closeDeal(career, talk, player, talk.demand)
    expect(player.sellOn).toEqual({ club: seller, pct: 20 })
    const money = career.money
    sell(career, player, career.clubs.find((club) => club.id !== career.clubId && club.id !== seller)!.id, 1000)
    expect(career.money).toBeCloseTo(money + 800, 1)
    expect(player.sellOn).toBeUndefined()
  })

  it('brings a player promised a key part to the desk after he sat out', () => {
    const career = ready()
    beginSeason(career, 1, 'attack', 0)
    const player = squadOf(career, career.clubId).find((other) => other.pos === 'FW')!
    player.status = 'key'
    career.tactics.auto = false
    for (let day = 0; day < 4 && !career.notes.some((entry) => entry.key === 'promise'); day++) {
      career.tactics.eleven = career.tactics.eleven.map((id) => (id === player.id ? 0 : id))
      career.tactics.bench = career.tactics.bench.filter((id) => id !== player.id)
      const random = matchRandom(career)
      const prepared = prepareMatch(career, random)
      if (prepared) while (prepared.state.phase !== 'over') stepMinute(prepared.state, prepared.find, random)
      completeDay(career, prepared)
    }
    const promise = career.notes.find((entry) => entry.key === 'promise')!
    expect(promise.data!.player).toBe(player.id)
    decide(career, promise.id, 'demote', new Random('x'))
    expect(player.status).toBe('first')
  })

  it('asks a buyer for more: a higher final offer, or it is gone', () => {
    const career = ready()
    const player = squadOf(career, career.clubId)[0]!
    const outcomes = new Set<string>()
    for (let i = 0; i < 20; i++) {
      career.notes = []
      career.notes.push({ id: 900 + i, key: 'offer', params: {}, data: { player: player.id, club: career.clubs[0]!.id, fee: 100 }, choices: ['accept', 'haggle', 'decline'], week: 0 })
      decide(career, 900 + i, 'haggle', new Random('haggle', String(i)))
      const next = career.notes[0]!
      outcomes.add(next.key)
      if (next.key === 'offerUp') expect(next.data!.fee).toBeGreaterThan(100)
    }
    expect([...outcomes].sort()).toEqual(['offerGone', 'offerUp'])
  })
})

describe('the football manager page', () => {
  it('starts a career, kicks off the season and plays a match to its report', async () => {
    const saves: unknown[] = []
    const wrapper = mount(ManagerGame, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en' },
      global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: undefined, save: (state: unknown) => saves.push(state) } } },
      attachTo: document.body,
    })
    try {
      i18n.global.locale.value = 'en'
      await wrapper.get('[data-country="de"]').trigger('click')
      expect(wrapper.find('[data-club] span').exists()).toBe(true)
      vi.useFakeTimers()
      await wrapper.get('[data-start-career]').trigger('click')
      vi.advanceTimersByTime(50)
      vi.useRealTimers()
      await flushPromises()
      expect(wrapper.find('[data-preseason]').exists()).toBe(true)
      expect(saves.length).toBe(1)
      await wrapper.get('[data-ambition="safe"]').trigger('click')
      await wrapper.get('[data-kick-off]').trigger('click')
      expect(wrapper.find('[data-office]').exists()).toBe(true)
      // Every screen opens.
      for (const screen of ['squad', 'tactics', 'training', 'club', 'table', 'market', 'office']) {
        await wrapper.get(`[data-screen="${screen}"]`).trigger('click')
        expect(wrapper.text()).not.toContain('games.manager.')
      }
      await wrapper.get('[data-continue]').trigger('click')
      expect(wrapper.find('[data-match-day]').exists()).toBe(true)
      await wrapper.get('[data-kick-off-match]').trigger('click')
      await wrapper.get('[data-skip]').trigger('click')
      await flushPromises()
      expect(wrapper.find('[data-report]').exists()).toBe(true)
      expect(wrapper.text()).not.toContain('games.manager.')
      await wrapper.get('[data-back-office]').trigger('click')
      expect(wrapper.find('[data-match-day]').exists()).toBe(false)
      expect((saves.at(-1) as Career).day).toBeGreaterThan(0)
    } finally {
      wrapper.unmount()
    }
  })

  it('negotiates a transfer against the clock: the fee, then his contract', async () => {
    const career = newCareer('K7F3Q2', 'medium', 'de')
    takeOver(career, startingClub(career.clubs).id)
    career.money = 50000
    const saves: Career[] = []
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', 'performance', 'Date'] })
    const wrapper = mount(ManagerGame, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en' },
      global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: JSON.parse(JSON.stringify(career)), save: (state: Career) => saves.push(JSON.parse(JSON.stringify(state))) } } },
      attachTo: document.body,
    })
    try {
      i18n.global.locale.value = 'en'
      await wrapper.get('[data-screen="market"]').trigger('click')
      const rows = wrapper.findAll('[data-market] [data-player]')
      const open = async (index: number) => {
        await rows[index]!.trigger('click')
        expect(wrapper.find('[data-card-wage]').exists()).toBe(true)
        await wrapper.get('[data-buy]').trigger('click')
        expect(wrapper.find('[data-negotiation]').exists()).toBe(true)
      }
      const index = rows.findIndex((row) => !row.text().includes('free'))
      await open(index)
      expect(wrapper.find('[data-fee-talk]').exists()).toBe(true)
      for (let i = 0; i < 12 && wrapper.find('[data-fee-talk]').exists(); i++) {
        for (let up = 0; up < 3; up++) await wrapper.get('[data-fee-up]').trigger('click')
        await wrapper.get('[data-offer-fee]').trigger('click')
      }
      expect(wrapper.find('[data-contract-talk]').exists()).toBe(true)
      await wrapper.get('[data-meet-all]').trigger('click')
      await wrapper.get('[data-offer-terms]').trigger('click')
      expect(wrapper.find('[data-talk-end="done"]').exists()).toBe(true)
      expect(wrapper.text()).not.toContain('games.manager.')
      const signed = Number(rows[index]!.attributes('data-player'))
      expect(saves.at(-1)!.players.find((player) => player.id === signed)!.club).toBe(career.clubId)
      await wrapper.get('[data-leave-talk]').trigger('click')
      expect(wrapper.find('[data-negotiation]').exists()).toBe(false)
      expect(wrapper.get('[data-card-message]').text()).toContain('signed')
      await wrapper.get('[data-close-card]').trigger('click')

      // Another one: the clock runs out.
      const next = wrapper.findAll('[data-market] [data-player]')
      await next[0]!.trigger('click')
      await wrapper.get('[data-buy]').trigger('click')
      vi.advanceTimersByTime(61_000)
      await flushPromises()
      expect(wrapper.find('[data-talk-end="failed"]').exists()).toBe(true)
      expect(wrapper.text()).not.toContain('games.manager.')
    } finally {
      wrapper.unmount()
      vi.useRealTimers()
    }
  })

  it('opens the kept career again', () => {
    const career = newCareer('K7F3Q2', 'medium', 'nl')
    takeOver(career, startingClub(career.clubs).id)
    const wrapper = mount(ManagerGame, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en' },
      global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: JSON.parse(JSON.stringify(career)), save: () => {} } } },
    })
    expect(wrapper.get('[data-club-name]').text()).toBe(clubById(career, career.clubId).name)
    expect(wrapper.find('[data-preseason]').exists()).toBe(true)
    wrapper.unmount()
  })
})
