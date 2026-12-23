import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { i18n } from '@/i18n'
import ManagerGame from '@/games/manager/ManagerGame.vue'
import PitchView from '@/games/manager/ui/PitchView.vue'
import { SAVE_GAME } from '@/games/registry'
import { decide } from '@/games/manager/events'
import { changeFormation, stepMinute } from '@/games/manager/match'
import { available, clubById, countryOfClub, CUP_FIELD, LEAGUES, makeWorld, playerById, type Seat, overall, squadOf, startingClub, TIERS, type Career } from '@/games/manager/model'
import { COUNTRIES, towns } from '@/games/manager/names'
import {
  beginSeason, calendarFor, calendarOf, completeDay, fixtureOn, endSeason, fixtures, matchRandom, newCareer, ownTier, playTournament, prepareMatch, standings, takeOver,
} from '@/games/manager/season'
import { Random } from '@/games/random'
import { appeal, closeDeal, offerFee, offerTerms, startTalk, talkRefusal } from '@/games/manager/negotiation'
import { marketOpen, sell, wageBill, wageBudget } from '@/games/manager/season'
import { START_KINDS, startCareer, startPreviews } from '@/games/manager/starts'
import { playPlayoffDay } from '@/games/manager/playoffs'
import { answerPress, writePress } from '@/games/manager/press'

// Whole seasons are played here: slow when the suite runs in parallel.
vi.setConfig({ testTimeout: 30000 })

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
    for (const size of [18, 20, 22, 24]) {
      const rounds = fixtures('K7F3Q2', 1, 0, size)
      expect(rounds).toHaveLength((size - 1) * 2)
      for (const pairs of rounds) expect(new Set(pairs.flat()).size).toBe(size)
      const games = new Set(rounds.flat().map(([home, away]) => `${home}-${away}`))
      expect(games.size).toBe(size * (size - 1))
    }
  })

  it('gives each country leagues as big as the real ones and a cup of 64', () => {
    for (const country of COUNTRIES) {
      const world = makeWorld('K7F3Q2', 'medium', country)
      expect(world.leagues.map((league) => league.length)).toEqual([...LEAGUES[country].sizes])
      const career = newCareer('K7F3Q2', 'medium', country)
      expect(career.cup.alive).toHaveLength(CUP_FIELD)
    }
  })

  it('spreads a smaller league’s rounds over a longer season', () => {
    const calendar = calendarFor(LEAGUES.en.sizes)
    const weeks = calendar.days.filter((date) => date.kind === 'league')
    expect(weeks).toHaveLength(46)
    const top = weeks.map((date) => date.play![0]!).filter((round) => round >= 0)
    expect(top).toEqual([...Array(38).keys()])
    expect(weeks.every((date) => date.play![1] === date.round)).toBe(true)
    expect(calendar.days.filter((date) => date.kind === 'cup')).toHaveLength(6)
    expect(calendar.days.filter((date) => date.kind === 'cont')).toHaveLength(5)
    // Eighteen clubs everywhere still makes the old calendar.
    expect(calendarFor([18, 18, 18]).days).toHaveLength(45)
    expect(calendarFor([18, 18, 18]).winter).toBe(24)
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
    expect(career.leagues.map((league) => league.length)).toEqual([...LEAGUES.de.sizes])
    // Kept as it is on the device.
    const copy = JSON.parse(JSON.stringify(career)) as Career
    expect(copy.players.length).toBe(career.players.length)
    if (!copy.sacked) {
      playSeason(copy)
      expect(copy.season === 3 || !!copy.sacked).toBe(true)
    }
  })

  it('counts every played league match in the table', () => {
    const career = newCareer('K7F3Q2', 'medium', 'it', undefined)
    takeOver(career, startingClub(career.clubs).id)
    beginSeason(career, 0, 'youth', 1)
    for (let day = 0; day < 10; day++) completeDay(career)
    for (const tier of [0, 1, 2]) {
      const leagueDays = calendarOf(career).days.slice(0, 10).filter((date) => date.kind === 'league' && date.play![tier]! >= 0).length
      expect(standings(career, tier).every((row) => row.played === leagueDays)).toBe(true)
    }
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
    for (let day = 0; day < calendarOf(career).days.length && !career.sacked; day++) {
      career.board = 0.5
      completeDay(career)
    }
    expect(career.sacked).toBeDefined()
    void endSeason
  })
})

describe('football manager play-offs', () => {
  /** Plays [career]'s season up to its last day, the career's club played by the computer too. */
  function toLastDay(career: Career) {
    beginSeason(career, 0, 'attack', 0)
    career.board = 100
    const days = calendarOf(career).days
    while (career.day < days.length - 1) {
      career.board = 100
      career.money = Math.max(career.money, 1000)
      completeDay(career)
    }
  }

  it('keeps every league its size: as many leave a tier as join it', () => {
    for (const country of COUNTRIES) for (const line of LEAGUES[country].lines) {
      const ties = line.playoffs ?? []
      let upper = 0
      const walk = (node: Seat) => ('tie' in node ? node.tie.forEach(walk) : 'up' in node ? upper++ : undefined)
      ties.forEach(walk)
      expect(line.down + upper).toBe(line.up + ties.length)
    }
  })

  it('plays the play-offs after the league and moves their winners', () => {
    for (const country of ['en', 'de', 'it', 'fr'] as const) {
      const career = newCareer('K7F3Q2', 'medium', country)
      takeOver(career, career.clubs.find((club) => club.tier === 0)!.id)
      toLastDay(career)
      expect(career.playoffs?.season).toBe(1)
      const last = calendarOf(career).days.at(-1)!
      expect(last.kind).toBe('playoff')
      playPlayoffDay(career, last.round, new Random('x'))
      const ties = career.playoffs!.ties
      expect(ties.every((entry) => entry.winner !== undefined)).toBe(true)
      const finals = ties.filter((entry) => entry.final)
      endSeason(career)
      for (const final of finals) expect(clubById(career, final.winner!).tier).toBe(final.line)
      for (const entry of ties) for (const club of entry.clubs!) {
        if (!finals.some((final) => final.winner === club && final.line === entry.line) && entry.seats.some((seat) => 'up' in seat) && clubById(career, club).tier !== entry.line) expect(clubById(career, club).tier).toBe(entry.line + 1)
      }
      expect(career.leagues.map((league) => league.length)).toEqual([...LEAGUES[country].sizes])
      expect(career.playoffs).toBeUndefined()
    }
  })

  it('lets the career’s club play both legs, decided by both together', () => {
    const career = newCareer('K7F3Q2', 'medium', 'de')
    takeOver(career, career.clubs.find((club) => club.tier === 0)!.id)
    beginSeason(career, 0, 'attack', 0)
    const days = calendarOf(career).days
    while (days[career.day]!.kind !== 'playoff') {
      career.board = 100
      career.money = Math.max(career.money, 1000)
      completeDay(career)
    }
    const tie = career.playoffs!.ties.find((entry) => entry.line === 0)!
    takeOver(career, tie.clubs![0])
    for (const leg of [1, 2]) {
      const fixture = fixtureOn(career)!
      expect(fixture.kind).toBe('playoff')
      expect(fixture.leg).toBe(leg)
      // The better placed club plays the second leg at home.
      expect(fixture.home === career.clubId).toBe(leg === 2)
      const random = matchRandom(career)
      const prepared = prepareMatch(career, random)!
      while (prepared.state.phase !== 'over') stepMinute(prepared.state, prepared.find, random)
      completeDay(career, prepared)
      if (leg === 1) expect(career.report!.agg).toBeUndefined()
      else expect(career.report!.agg).toBeDefined()
    }
    expect(tie.winner).toBeDefined()
    expect(career.notes.some((entry) => entry.key.startsWith('playoff'))).toBe(true)
  })
})

describe('the football manager’s paper', () => {
  function inSeason() {
    const career = newCareer('K7F3Q2', 'medium', 'en')
    takeOver(career, startingClub(career.clubs).id)
    beginSeason(career, 1, 'attack', 0)
    for (let day = 0; day < 8; day++) completeDay(career)
    return career
  }
  /** Writes papers until one carries [key]: the paper skips a week now and then. */
  function until(career: Career, key: string) {
    for (let tries = 0; tries < 30; tries++) {
      career.week++
      career.day++
      writePress(career)
      const found = career.press?.find((entry) => entry.key === key && entry.week === career.week)
      if (found) return found
    }
    return undefined
  }

  it('writes about a striker who cannot score, and lets the manager back him', () => {
    const career = inSeason()
    const striker = squadOf(career, career.clubId).find((player) => player.pos === 'FW')!
    Object.assign(striker, { apps: 9, goals: 0, rating: 9 * 6 })
    career.press = []
    // Nothing else to write about: only the striker.
    for (const player of squadOf(career, career.clubId)) if (player !== striker) Object.assign(player, { apps: 0, goals: 0, con: 3, form: 0, age: 27 })
    const article = until(career, 'drought')!
    expect(article.player).toBe(striker.id)
    expect(article.action).toBe('player')
    const form = striker.form
    answerPress(career, article.id, 'back')
    expect(striker.form).toBeGreaterThan(form)
    expect(article.reacted).toBe('back')
    answerPress(career, article.id, 'back')
    expect(striker.form).toBeCloseTo(Math.min(3, form + 1.2))
  })

  it('does not tell the same story about the same player again soon', () => {
    const career = inSeason()
    const striker = squadOf(career, career.clubId).find((player) => player.pos === 'FW')!
    Object.assign(striker, { apps: 9, goals: 0 })
    career.press = []
    const first = until(career, 'drought')!
    const again = career.press!.filter((entry) => entry.key === 'drought' && entry.player === striker.id)
    expect(again).toEqual([first])
    expect(career.press!.length).toBeLessThanOrEqual(10)
  })

  it('shows the paper in the office, leading to the player', async () => {
    const career = inSeason()
    const striker = squadOf(career, career.clubId).find((player) => player.pos === 'FW')!
    career.press = [{ id: 1, key: 'drought', week: career.week, params: { club: 'X', player: striker.name, games: 9, goals: 0 }, player: striker.id, action: 'player', reactions: ['back', 'drop'], tone: 'bad' }]
    career.nextArticle = 2
    const wrapper = mount(ManagerGame, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en' },
      global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: JSON.parse(JSON.stringify(career)), save: () => {} } } },
      attachTo: document.body,
    })
    try {
      i18n.global.locale.value = 'en'
      const article = wrapper.get('[data-article="drought"]')
      expect(article.text()).toContain(`${striker.name} can't score`)
      await article.get('[data-reaction="drop"]').trigger('click')
      expect(wrapper.find('[data-reacted]').text()).toContain(striker.name)
      expect(wrapper.find('[data-reaction]').exists()).toBe(false)
      expect(wrapper.find('[data-player-card]').exists()).toBe(false)
      await wrapper.get('[data-article-action]').trigger('click')
      expect(wrapper.get('[data-player-card]').text()).toContain(striker.name)
    } finally {
      wrapper.unmount()
    }
  })
})

describe('football manager cards', () => {
  /** A career on its next match of [kind], the match played to its end, and one of the eleven. */
  function matchOf(kind: 'league' | 'cup') {
    const career = newCareer('K7F3Q2', 'medium', 'de')
    takeOver(career, career.clubs.find((club) => club.tier === 0)!.id)
    beginSeason(career, 0, 'attack', 0)
    while (fixtureOn(career)?.kind !== kind) {
      career.board = 100
      completeDay(career)
    }
    const random = matchRandom(career)
    const prepared = prepareMatch(career, random)!
    while (prepared.state.phase !== 'over') stepMinute(prepared.state, prepared.find, random)
    const side = prepared.state.sides.findIndex((entry) => entry.club === career.clubId)
    const id = prepared.state.sides[side]!.on.find((entry) => entry && !prepared.state.marks.has(-entry))!
    const player = playerById(career, id)!
    player.inj = 0
    return { career, prepared, player }
  }

  it('bans for the next cup match after a second yellow in the cup, not in the league', () => {
    const { career, prepared, player } = matchOf('cup')
    player.cyel = 1
    prepared.state.marks.set(-player.id, 1)
    completeDay(career, prepared)
    expect(player.cyel).toBe(2)
    expect(player.cban).toBe(1)
    expect(available(player, 'cup')).toBe(false)
    expect(available(player, 'league')).toBe(true)
  })

  it('bans after every fifth yellow in the league', () => {
    const { career, prepared, player } = matchOf('league')
    player.yel = 9
    prepared.state.marks.set(-player.id, 1)
    completeDay(career, prepared)
    expect(player.yel).toBe(10)
    expect(player.ban).toBe(1)
    expect(player.cyel ?? 0).toBe(0)
  })

  it('bans one match for a second yellow, one to three for a red, in that competition', () => {
    const { career, prepared, player } = matchOf('league')
    prepared.state.marks.set(-player.id, 2)
    prepared.state.events.push({ minute: 60, extra: 0, side: 0, kind: 'secondYellow', player: player.id, variant: 0, score: [0, 0] })
    completeDay(career, prepared)
    expect(player.ban).toBe(1)
    expect(player.cban ?? 0).toBe(0)
  })

  it('serves a ban only in matches of its competition', () => {
    const { career, prepared, player } = matchOf('league')
    player.ban = 2
    player.cban = 1
    completeDay(career, prepared)
    expect(player.ban).toBe(1)
    expect(player.cban).toBe(1)
  })
})

describe('football manager starting clubs', () => {
  it('offers six different clubs in every country, from the third tier to the top', () => {
    for (const country of COUNTRIES) {
      const previews = startPreviews('K7F3Q2', 'medium', country)
      expect(previews.map((entry) => entry.kind)).toEqual([...START_KINDS])
      expect(new Set(previews.map((entry) => entry.club.id)).size).toBe(6)
      expect(previews.map((entry) => entry.club.tier)).toEqual([2, 2, 1, 1, 0, 0])
    }
  })

  it('lays each setting over its club as the preview says', () => {
    const previews = startPreviews('K7F3Q2', 'medium', 'en')
    for (const kind of START_KINDS) {
      const career = startCareer('K7F3Q2', 'medium', 'en', kind)
      const preview = previews.find((entry) => entry.kind === kind)!
      expect(career.clubId).toBe(preview.club.id)
      expect(career.money).toBe(preview.money)
      expect(career.fans).toBe(preview.fans)
      expect(clubById(career, career.clubId).cap).toBe(preview.seats)
      expect(career.facilities.youth).toBe(preview.youth)
      expect(career.loan).toEqual(preview.loan)
    }
    const academy = startCareer('K7F3Q2', 'medium', 'en', 'academy')
    expect(Math.max(...squadOf(academy, academy.clubId).map((player) => player.age))).toBeLessThan(30)
    const investor = startCareer('K7F3Q2', 'medium', 'en', 'investor')
    expect(investor.money).toBeGreaterThan(startCareer('K7F3Q2', 'medium', 'en', 'fallen').money * 3)
  })

  it('pays a loan back week by week, then stops', () => {
    const career = startCareer('K7F3Q2', 'medium', 'de', 'fallen')
    beginSeason(career, 0, 'attack', 0)
    career.loan!.weeks = 2
    completeDay(career)
    expect(career.ledger.loan).toBe(-career.loan!.weekly)
    completeDay(career)
    expect(career.loan).toBeUndefined()
    expect(career.notes.some((entry) => entry.key === 'loanPaid')).toBe(true)
  })

  it('forgets the setting when the manager moves on', () => {
    const career = startCareer('K7F3Q2', 'medium', 'de', 'fallen')
    takeOver(career, career.clubs.find((club) => club.tier === 0)!.id)
    expect(career.loan).toBeUndefined()
    expect(career.temper).toBeUndefined()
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
    while (marketOpen(career)) completeDay(career)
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
    while (!marketOpen(career)) completeDay(career)
    expect(player.club).toBe(career.clubId)
    expect(player.wage).toBe(talk.demand.wage)
    expect(career.pending).toEqual([])
    expect(career.notes.some((entry) => entry.key === 'arrivals')).toBe(true)
    expect(career.ledger.transfers).toBeLessThanOrEqual(-talk.fee)
  })

  it('signs a player without a club at any time, but those are mostly old, weak or hurt', () => {
    const career = ready()
    beginSeason(career, 1, 'attack', 0)
    while (marketOpen(career)) completeDay(career)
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
  it('shows the starting clubs with their settings, and any club on request', async () => {
    const saves: Career[] = []
    const wrapper = mount(ManagerGame, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en' },
      global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: undefined, save: (state: unknown) => saves.push(state as Career) } } },
      attachTo: document.body,
    })
    try {
      i18n.global.locale.value = 'en'
      await wrapper.get('[data-country="it"]').trigger('click')
      expect(wrapper.findAll('[data-start]')).toHaveLength(6)
      const fallen = startPreviews('K7F3Q2', 'medium', 'it').find((entry) => entry.kind === 'fallen')!
      const card = wrapper.get('[data-start="fallen"]')
      expect(card.text()).toContain(fallen.club.name)
      expect(card.text()).toContain('The fallen giant')
      expect(card.find('[data-icon=coin]').exists()).toBe(true)
      expect(wrapper.find('[data-free-club]').exists()).toBe(false)
      await wrapper.get('[data-free-choice]').trigger('click')
      expect(wrapper.findAll('[data-free-club]').length).toBe(LEAGUES.it.sizes[2])
      await card.trigger('click')
      vi.useFakeTimers()
      await wrapper.get('[data-start-career]').trigger('click')
      vi.advanceTimersByTime(50)
      vi.useRealTimers()
      await flushPromises()
      expect(saves[0]!.clubId).toBe(fallen.club.id)
      expect(saves[0]!.loan).toBeDefined()
    } finally {
      wrapper.unmount()
    }
  })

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

  it('lists the squad without wages, marking contracts that end', async () => {
    const career = newCareer('K7F3Q2', 'medium', 'nl')
    takeOver(career, startingClub(career.clubs).id)
    const squad = squadOf(career, career.clubId)
    for (const player of squad) player.con = 3
    squad[0]!.con = 1
    const wrapper = mount(ManagerGame, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en' },
      global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: JSON.parse(JSON.stringify(career)), save: () => {} } } },
    })
    i18n.global.locale.value = 'en'
    await wrapper.get('[data-screen="squad"]').trigger('click')
    const rows = wrapper.findAll('[data-squad] [data-player]')
    expect(rows.length).toBe(squad.length)
    expect(rows.some((row) => row.text().includes(`/${i18n.global.t('games.manager.weekShort')}`))).toBe(false)
    expect(wrapper.findAll('[data-contract-ends]')).toHaveLength(1)
    expect(wrapper.get(`[data-player="${squad[0]!.id}"]`).find('[data-contract-ends]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('moves the players on the pitch each their own way, not as one block', async () => {
    const career = newCareer('K7F3Q2', 'medium', 'de')
    takeOver(career, startingClub(career.clubs).id)
    beginSeason(career, 0, 'attack', 0)
    const random = matchRandom(career)
    const prepared = prepareMatch(career, random)!
    const home = clubById(career, prepared.state.sides[0].club)
    const away = clubById(career, prepared.state.sides[1].club)
    const wrapper = mount(PitchView, { props: { state: prepared.state, frame: 0, home, away } })
    const spots = () => wrapper.findAll('g.mover').slice(0, 11).map((node) => (node.attributes('style') ?? '').match(/translate\(([\d.-]+)px, ([\d.-]+)px\)/)!.slice(1).map(Number))
    const before = spots()
    stepMinute(prepared.state, prepared.find, random)
    prepared.state.ball = { x: 80, y: 20 }
    prepared.state.holder = 0
    await wrapper.setProps({ frame: 1 })
    const after = spots()
    const moves = after.map(([x, y], index) => [x! - before[index]![0]!, y! - before[index]![1]!])
    const xs = new Set(moves.slice(1).map(([dx]) => dx!.toFixed(1)))
    const ys = new Set(moves.slice(1).map(([, dy]) => dy!.toFixed(1)))
    expect(xs.size).toBeGreaterThan(5)
    expect(ys.size).toBeGreaterThan(5)
    // Each at his own pace.
    const paces = new Set(wrapper.findAll('g.mover').slice(0, 11).map((node) => (node.attributes('style') ?? '').match(/transition-duration: (\d+)ms/)?.[1]))
    expect(paces.size).toBeGreaterThan(4)
    wrapper.unmount()
  })

  it('changes the shape during a match: the keeper stays, the others take the places they play best', () => {
    const career = newCareer('K7F3Q2', 'medium', 'de')
    takeOver(career, startingClub(career.clubs).id)
    beginSeason(career, 0, 'attack', 0)
    const random = matchRandom(career)
    const prepared = prepareMatch(career, random)!
    const side = prepared.state.sides[0]
    const keeper = side.on[0]
    const before = new Set(side.on)
    expect(changeFormation(prepared.state, 0, '3-4-3', prepared.find)).toBe(true)
    expect(side.formation).toBe('3-4-3')
    expect(side.slots.filter((pos) => pos === 'FW')).toHaveLength(3)
    expect(side.on[0]).toBe(keeper)
    expect(new Set(side.on)).toEqual(before)
    // Down to ten: the place furthest forward stays empty.
    side.on[4] = 0
    changeFormation(prepared.state, 0, '4-4-2', prepared.find)
    expect(side.on.filter(Boolean)).toHaveLength(10)
    expect(side.on.at(-1)).toBe(0)
  })

  it('changes the line-up before kick-off without leaving the match, and changes at half time', async () => {
    const career = newCareer('K7F3Q2', 'medium', 'de')
    takeOver(career, startingClub(career.clubs).id)
    beginSeason(career, 0, 'attack', 0)
    while (!fixtureOn(career)) completeDay(career)
    const wrapper = mount(ManagerGame, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en' },
      global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: JSON.parse(JSON.stringify(career)), save: () => {} } } },
      attachTo: document.body,
    })
    try {
      i18n.global.locale.value = 'en'
      await wrapper.get('[data-continue]').trigger('click')
      await wrapper.get('[data-change-lineup]').trigger('click')
      expect(wrapper.find('[data-lineup-editor] [data-tactics]').exists()).toBe(true)
      await wrapper.get('[data-lineup-editor] [data-formation="4-3-3"]').trigger('click')
      await wrapper.get('[data-lineup-done]').trigger('click')
      expect(wrapper.find('[data-lineup-editor]').exists()).toBe(false)
      expect(wrapper.find('[data-match-day]').exists()).toBe(true)
      expect(wrapper.find('[data-match-day]').text()).toContain('4-3-3')
      vi.useFakeTimers()
      await wrapper.get('[data-kick-off-match]').trigger('click')
      for (let i = 0; i < 200 && !wrapper.find('[data-half-time]').exists(); i++) {
        vi.advanceTimersByTime(2000)
        await flushPromises()
      }
      vi.useRealTimers()
      expect(wrapper.find('[data-half-time]').exists()).toBe(true)
      await wrapper.get('[data-talk="calm"]').trigger('click')
      expect(wrapper.find('[data-half-time]').exists()).toBe(true)
      await wrapper.get('[data-shape]').trigger('click')
      await wrapper.get('[data-shape-panel] [data-formation="5-3-2"]').trigger('click')
      expect(wrapper.get('[data-shape]').text()).toContain('5-3-2')
      await wrapper.get('[data-subs]').trigger('click')
      const off = wrapper.findAll('[data-sub-panel] button')[3]!
      await off.trigger('click')
      await wrapper.findAll('[data-sub-panel] button')[0]!.trigger('click')
      expect(wrapper.get('[data-subs]').text()).toContain('4')
      ;(wrapper.get('[data-second-half]').element as HTMLButtonElement).click()
      await flushPromises()
      expect(wrapper.find('[data-half-time]').exists()).toBe(false)
      await wrapper.get('[data-skip]').trigger('click')
      await flushPromises()
      expect(wrapper.find('[data-report]').exists()).toBe(true)
    } finally {
      vi.useRealTimers()
      wrapper.unmount()
    }
  })

  it('draws the pitch with its markings and puts the ball in the net on a goal', async () => {
    const career = newCareer('K7F3Q2', 'medium', 'de')
    takeOver(career, startingClub(career.clubs).id)
    beginSeason(career, 0, 'attack', 0)
    const prepared = prepareMatch(career, matchRandom(career))!
    const home = clubById(career, prepared.state.sides[0].club)
    const away = clubById(career, prepared.state.sides[1].club)
    const wrapper = mount(PitchView, { props: { state: prepared.state, frame: 0, home, away } })
    expect(wrapper.findAll('[data-pitch-view] rect').length).toBeGreaterThan(8)
    expect(wrapper.findAll('[data-goal]')).toHaveLength(2)
    await wrapper.setProps({ flash: 0, frame: 1 })
    const ball = wrapper.get('g.ball').attributes('style')!
    expect(Number(ball.match(/translate\(([\d.-]+)px/)![1])).toBeGreaterThan(99)
    wrapper.unmount()
  })

  it('changes the training and the tactics, and shows the change', async () => {
    const career = newCareer('K7F3Q2', 'medium', 'nl')
    takeOver(career, startingClub(career.clubs).id)
    const saves: Career[] = []
    const wrapper = mount(ManagerGame, {
      props: { seed: 'K7F3Q2', level: 'medium', language: 'en' },
      global: { plugins: [i18n], provide: { [SAVE_GAME as symbol]: { restored: JSON.parse(JSON.stringify(career)), save: (state: unknown) => saves.push(state as Career) } } },
    })
    i18n.global.locale.value = 'en'
    await wrapper.get('[data-screen="training"]').trigger('click')
    await wrapper.get('[data-intensity="2"]').trigger('click')
    await wrapper.get('[data-focus="attack"]').trigger('click')
    expect(wrapper.get('[data-intensity="2"]').classes()).toContain('bg-primary/30')
    expect(wrapper.get('[data-intensity="1"]').classes()).not.toContain('bg-primary/30')
    expect(wrapper.get('[data-focus="attack"]').classes()).toContain('bg-primary/30')
    expect(saves.at(-1)!.training).toEqual({ intensity: 2, focus: 'attack' })
    await wrapper.get('[data-screen="tactics"]').trigger('click')
    await wrapper.get('[data-formation="3-5-2"]').trigger('click')
    expect(wrapper.get('[data-formation="3-5-2"]').classes()).toContain('bg-primary')
    await wrapper.get('[data-mentality="2"]').trigger('click')
    expect(wrapper.get('[data-mentality="2"]').classes()).toContain('bg-foreground')
    wrapper.unmount()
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
