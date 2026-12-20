import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import ManagerGame from '@/games/manager/ManagerGame.vue'
import { SAVE_GAME } from '@/games/registry'
import { decide } from '@/games/manager/events'
import { stepMinute } from '@/games/manager/match'
import { clubById, countryOfClub, LEAGUE_SIZE, makeWorld, squadOf, startingClub, type Career } from '@/games/manager/model'
import { COUNTRIES, towns } from '@/games/manager/names'
import {
  beginSeason, CALENDAR, completeDay, endSeason, fixtures, matchRandom, newCareer, ownTier, playTournament, prepareMatch, standings, takeOver,
} from '@/games/manager/season'
import { Random } from '@/games/random'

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
