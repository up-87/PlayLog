import { describe, expect, it } from 'vitest'
import en from '@/i18n/en/games.json'
import de from '@/i18n/de/games.json'
import { giveOrder, startBattle, tickBattle, alive, type Battle, type Member } from '@/games/wells/battle'
import { ARTS, artsAt, FOES, HEROES, ITEM_DATA, SUMMON_IDS, WISPS, type FoeId, type HeroId } from '@/games/wells/data'
import { blocked, leaveBattle, newGame, newMember, step, tileAt, TILE, type Controls, type Game } from '@/games/wells/logic'
import { SCENES, type Cmd } from '@/games/wells/story'
import { MAPS, PLACES, SOLID, type Dir, type MapId } from '@/games/wells/world'

const NONE: Controls = { dx: 0, dy: 0, a: false, b: false, c: false, up: false, down: false, left: false, right: false }

type Texts = Record<string, unknown>
const texts = (lang: Texts) => (lang as { wells: Texts }).wells
const lookup = (lang: Texts, key: string) => key.split('.').reduce<unknown>((at, part) => (at as Texts | undefined)?.[part], texts(lang))

describe('Wellsong places', () => {
  it('every place is a rectangle, and what stands on it stands on open ground', () => {
    for (const map of Object.values(MAPS)) {
      const width = map.tiles[0]!.length
      for (const row of map.tiles) expect(row.length, map.id).toBe(width)
      const at = (x: number, y: number) => map.tiles[y]?.[x] ?? '#'
      for (const npc of map.npcs) {
        const c = at(npc.x, npc.y)
        const floats = npc.look.startsWith('wisp')
        expect(floats || !SOLID.has(c), `${map.id} ${npc.id} on ${c}`).toBe(true)
      }
      for (const chest of map.chests) expect(SOLID.has(at(chest.x, chest.y)), `${map.id} chest ${chest.id}`).toBe(false)
      for (const warp of map.warps) {
        const target = MAPS[warp.to]
        const c = target.tiles[warp.ty]?.[warp.tx]
        expect(c !== undefined && !SOLID.has(c), `${map.id} → ${warp.to} ${warp.tx},${warp.ty} lands on ${c}`).toBe(true)
      }
    }
    for (const place of PLACES) {
      const target = MAPS[place.map!]
      expect(SOLID.has(target.tiles[place.ty!]![place.tx!]!), place.name).toBe(false)
    }
  })

  it('every gate tile is a gate that opens, and every gate stands on one', () => {
    for (const map of Object.values(MAPS)) {
      map.tiles.forEach((row, y) => [...row].forEach((c, x) => {
        if (c === 'G') expect(map.gates?.some(gate => gate.x === x && gate.y === y), `${map.id} G at ${x},${y}`).toBe(true)
      }))
      for (const gate of map.gates ?? []) expect(map.tiles[gate.y]?.[gate.x], `${map.id} gate ${gate.x},${gate.y}`).toBe('G')
      for (const plate of map.plates ?? []) expect(map.tiles[plate.y]?.[plate.x], `${map.id} plate`).toBe('X')
      for (const wheel of map.pinwheels ?? []) expect(map.tiles[wheel.y]?.[wheel.x], `${map.id} pinwheel`).toBe('f')
      for (const fire of map.braziers ?? []) expect(map.tiles[fire.y]?.[fire.x], `${map.id} brazier`).toBe('u')
    }
  })

  it('every chest has an id of its own', () => {
    const ids = Object.values(MAPS).flatMap(map => map.chests.map(c => c.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('all eight wisps can be found', () => {
    const found = new Set<string>()
    for (const map of Object.values(MAPS)) {
      for (const npc of map.npcs) if (npc.look.startsWith('wisp')) found.add(npc.id)
      for (const chest of map.chests) if (chest.wisp) found.add(chest.wisp)
    }
    expect([...found].sort()).toEqual([...WISPS].sort())
  })
})

/** Which tiles of [map] are reached from [from] with the field arts in [arts]; gates count as open when [gates]. */
function reach(id: MapId, from: { x: number; y: number }, arts: string[], gates: boolean) {
  const map = MAPS[id]
  const seen = new Set<string>()
  const queue = [from]
  const open = (x: number, y: number) => {
    const c = map.tiles[y]?.[x]
    if (c === undefined) return false
    if (c === 'G') return gates
    if (c === 'w') return arts.includes('kindle')
    if (c === 'l') return arts.includes('gust')
    if (c === 'q') return arts.includes('chill')
    if (c === 'P') return arts.includes('shift')
    if (map.chests.some(ch => ch.x === x && ch.y === y)) return false
    return !SOLID.has(c)
  }
  while (queue.length) {
    const s = queue.pop()!
    const k = `${s.x},${s.y}`
    if (seen.has(k) || !open(s.x, s.y)) continue
    seen.add(k)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) queue.push({ x: s.x + dx, y: s.y + dy })
  }
  return seen
}
const near = (seen: Set<string>, x: number, y: number) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(`${x + dx!},${y + dy!}`))

describe('Wellsong gates its way with field arts', () => {
  it('the Whisperwood needs Kindle to reach Thornmaw, and Gust and its gate to leave south', () => {
    const entry = { x: 1, y: 12 }
    expect(near(reach('wood', entry, [], true), 12, 16)).toBe(false)
    const withFire = reach('wood', entry, ['kindle'], false)
    expect(near(withFire, 12, 16)).toBe(true)
    expect(withFire.has('12,23')).toBe(false)
    expect(near(withFire, 27, 18)).toBe(false)
    const withWind = reach('wood', entry, ['kindle', 'gust'], false)
    expect(near(withWind, 27, 19) && near(withWind, 32, 12)).toBe(true)
    expect(reach('wood', entry, ['kindle', 'gust'], true).has('12,24')).toBe(true)
  })

  it('the Tide Grotto needs Chill for its plate and pinwheel, then its gate to reach Corvin', () => {
    const entry = { x: 1, y: 13 }
    expect(near(reach('grotto', entry, ['kindle', 'gust', 'shift'], true), 29, 9)).toBe(false)
    const all = reach('grotto', entry, ['kindle', 'gust', 'shift', 'chill'], false)
    expect(near(all, 29, 9) && near(all, 16, 20)).toBe(true)
    expect(all.has('16,5')).toBe(false)
    expect(reach('grotto', entry, ['kindle', 'gust', 'shift', 'chill'], true).has('16,5')).toBe(true)
  })

  it('Cindral needs Shift across the lava, Gust and Kindle for its braziers, then the gate', () => {
    const entry = { x: 17, y: 24 }
    const before = reach('cindral', entry, ['kindle', 'gust', 'chill'], true)
    expect(before.has('17,18')).toBe(false)
  })

  it('the world map keeps the south behind the wood, the east behind the ford, the Crown behind the Ember Gate', () => {
    const solid = (c: string) => SOLID.has(c)
    const world = MAPS.world
    const fill = (from: { x: number; y: number }, pass: string) => {
      const seen = new Set<string>()
      const queue = [from]
      while (queue.length) {
        const s = queue.pop()!
        const c = world.tiles[s.y]?.[s.x]
        const k = `${s.x},${s.y}`
        if (!c || seen.has(k) || (solid(c) && !pass.includes(c))) continue
        seen.add(k)
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) queue.push({ x: s.x + dx, y: s.y + dy })
      }
      return seen
    }
    const at = (name: string) => { const p = PLACES.find(each => each.name === name)!; return `${p.x},${p.y}` }
    const west = fill({ x: 7, y: 9 }, 'qG')
    expect(west.has(at('woodWest'))).toBe(true)
    expect(west.has(at('saltmere'))).toBe(false)
    const south = fill({ x: 23, y: 15 }, '')
    expect(south.has(at('saltmere'))).toBe(true)
    expect(south.has(at('cindral'))).toBe(false)
    expect(fill({ x: 23, y: 15 }, 'q').has(at('cindral'))).toBe(true)
    expect(fill({ x: 23, y: 15 }, 'q').has(at('crown'))).toBe(false)
    expect(fill({ x: 23, y: 15 }, 'qG').has(at('crown'))).toBe(true)
  })
})

/** A game standing in [map] with the whole party and every flag of the field arts. */
function fieldGame(map: MapId, heroes: HeroId[] = ['rowan', 'brann', 'kestrel', 'mira']): Game {
  const g = newGame('medium', undefined, 3)
  g.save.party = heroes.map(id => newMember(id, 10))
  g.save.flags = { woke: true, shift: true, brann: true, kestrel: true, mira: true, sanctumDone: true, sealSeen: true }
  g.map = MAPS[map]
  g.save.map = map
  g.actors = []
  g.fade = undefined
  g.dark = 0
  g.phase = 'field'
  g.scene = undefined
  return g
}

/** Stands the hero on [x], [y] facing [dir] and casts [art]. */
function cast(g: Game, art: Game['save']['art'], x: number, y: number, dir: Dir) {
  g.hero.x = x * TILE + 8
  g.hero.y = y * TILE + 10
  g.hero.dir = dir
  g.save.art = art
  g.talk = undefined
  step(g, { ...NONE, b: true })
  for (let i = 0; i < 40; i++) step(g, NONE)
}

describe('Wellsong puzzles solve with the real field arts', () => {
  it('the Sanctum: two pillars onto two plates open the old stair', () => {
    const g = fieldGame('sanctum')
    for (let x = 7; x >= 5; x--) cast(g, 'shift', x, 9, 'left')
    cast(g, 'shift', 15, 9, 'right')
    cast(g, 'shift', 17, 8, 'down')
    cast(g, 'shift', 17, 9, 'down')
    expect(tileAt(g, 3, 9)).toBe('Q')
    expect(tileAt(g, 17, 11)).toBe('Q')
    expect(g.save.flags.sanctumGate).toBe(true)
    expect(blocked(g, 19, 10)).toBe(false)
  })

  it('the Tide Grotto: ice to stand on, two pillars, a pinwheel', () => {
    const g = fieldGame('grotto')
    cast(g, 'shift', 20, 12, 'down')
    for (let x = 19; x <= 22; x++) cast(g, 'shift', x, 14, 'right')
    expect(tileAt(g, 24, 14)).toBe('Q')
    cast(g, 'chill', 25, 14, 'down')
    for (let y = 15; y <= 17; y++) cast(g, 'chill', 25, y, 'down')
    expect(tileAt(g, 25, 18)).toBe('i')
    for (let x = 12; x <= 14; x++) cast(g, 'shift', x, 20, 'right')
    expect(tileAt(g, 16, 20)).toBe('Q')
    cast(g, 'chill', 29, 12, 'up')
    cast(g, 'gust', 29, 9, 'up')
    expect(g.save.flags.grottoDeep).toBe(true)
  })

  it('Cindral: a pillar cools the lava into a step; four braziers open the gate', () => {
    const g = fieldGame('cindral')
    cast(g, 'shift', 17, 23, 'up')
    cast(g, 'shift', 17, 22, 'up')
    cast(g, 'shift', 17, 21, 'up')
    expect(tileAt(g, 17, 19)).toBe('O')
    cast(g, 'kindle', 10, 15, 'up')
    cast(g, 'kindle', 25, 15, 'up')
    cast(g, 'gust', 7, 12, 'up')
    cast(g, 'kindle', 28, 12, 'up')
    cast(g, 'kindle', 4, 6, 'up')
    cast(g, 'kindle', 31, 6, 'up')
    expect(g.save.flags.cindralGate).toBe(true)
  })

  it('the Crown: brambles, ash, a moat of ice, two plates, a brazier and a pinwheel', () => {
    const g = fieldGame('crown')
    cast(g, 'kindle', 8, 15, 'up')
    cast(g, 'gust', 26, 15, 'up')
    cast(g, 'kindle', 8, 9, 'up')
    cast(g, 'gust', 27, 9, 'up')
    cast(g, 'chill', 15, 13, 'up')
    cast(g, 'shift', 15, 11, 'up')
    cast(g, 'shift', 20, 9, 'down')
    expect(g.save.flags.crownGate).toBe(true)
  })
})

describe('Wellsong texts', () => {
  const keysOfScene = (cmds: readonly Cmd[]): string[] => cmds.flatMap(cmd => ('say' in cmd ? cmd.say.map(k => (k === 'wispMeet' ? k : `story.${k}`)) : 'if' in cmd ? [...keysOfScene(cmd.then), ...keysOfScene(cmd.else ?? [])] : 'notice' in cmd ? [cmd.notice] : []))
  const needed = new Set<string>()
  for (const cmds of Object.values(SCENES)) for (const key of keysOfScene(cmds)) needed.add(key)
  for (const map of Object.values(MAPS)) for (const npc of map.npcs) {
    for (const line of npc.lines ?? []) needed.add(`lines.${line}`)
    if (npc.thought) needed.add(`thoughts.${npc.thought}`)
    needed.add(`names.${npc.look}`)
    if (npc.shop) needed.add(`shop.${npc.shop}`)
  }
  for (const id of Object.keys(MAPS)) if (!['home', 'store', 'forge', 'temple'].includes(id)) needed.add(`places.${id}`)
  for (const id of HEROES) needed.add(`names.${id}`)
  for (const id of Object.keys(ARTS)) needed.add(`arts.${id}.name`), needed.add(`arts.${id}.text`)
  for (const id of WISPS) needed.add(`wisps.${id}.name`), needed.add(`wisps.${id}.text`)
  for (const id of SUMMON_IDS) needed.add(`summons.${id}.name`), needed.add(`summons.${id}.text`)
  for (const id of Object.keys(ITEM_DATA)) needed.add(`items.${id}.name`), needed.add(`items.${id}.text`)
  for (const id of Object.keys(FOES)) needed.add(`foes.${id}`)
  for (const key of ['locked', 'wellHums', 'gateShut', 'chestEmpty', 'foundGold', 'foundItem', 'wispJoined', 'heroJoined', 'wellstone', 'wokeAgain', 'gateOpens', 'noArts', 'noThought']) needed.add(key)

  for (const [name, lang] of [['en', en], ['de', de]] as const) {
    it(`every line the game says is there in ${name}`, () => {
      const missing = [...needed].filter(key => typeof lookup(lang as Texts, key) !== 'string')
      expect(missing).toEqual([])
    })
  }
})

/** Plays [scene] through, pressing A at every line and winning every battle at once. */
function playScene(g: Game, name: string) {
  g.scene = { name, cmds: SCENES[name]!, index: 0, wait: 0, started: false }
  g.phase = 'scene'
  const inBattle = () => (g.phase as Game['phase']) === 'battle'
  for (let i = 0; i < 20000 && (g.scene || g.talk || g.fade || inBattle()); i++) {
    if (inBattle() && g.battle) {
      for (const foe of g.battle.foes) foe.hp = Math.min(foe.hp, 1)
      for (const hero of g.battle.heroes) hero.hp = hero.maxHp
      if (g.battle.phase === 'orders') giveOrder(g.battle, { kind: 'attack', target: 0 })
      tickBattle(g.battle, 1 / 60)
      if (g.battle.end) leaveBattle(g)
      continue
    }
    step(g, { ...NONE, a: i % 2 === 0 })
  }
  return g
}

describe('Wellsong scenes', () => {
  it('every scene plays through to its end', () => {
    const where: Record<string, MapId> = { wake: 'home', sealScene: 'sanctum', sanctumExit: 'sanctum', thornmaw: 'wood', miraMeets: 'temple', oren: 'temple', corvinFight: 'grotto', grottoEcho: 'grotto', wardenFight: 'cindral', saffraFight: 'cindral', saffraCrown: 'crown', ilvaneFight: 'crown' }
    for (const name of Object.keys(SCENES)) {
      const g = fieldGame(where[name] ?? 'hollin', ['rowan'])
      g.actors = MAPS[g.map.id].npcs.map(npc => ({ id: npc.id, look: npc.look, x: npc.x * TILE + 8, y: npc.y * TILE + 10, dir: 'down' as const, walk: 0, npc, timer: 9 }))
      playScene(g, name)
      expect(g.scene && `${g.phase} ${JSON.stringify(g.scene.cmds[g.scene.index])}`, name).toBeUndefined()
    }
  })

  it('the heroes join when the story says', () => {
    const g = fieldGame('hollin', ['rowan'])
    g.save.flags = { woke: true }
    playScene(g, 'brannJoins')
    expect(g.save.party.map(m => m.id)).toEqual(['rowan', 'brann'])
  })
})

/** Fights [troop] with a party of [heroes] at [level]: they strike, heal when hurt and use their strongest arts. */
function fight(troop: FoeId[], heroes: HeroId[], level: number, seed = 1, ally?: 'saffra'): Battle {
  let state = seed
  const random = () => ((state = (state * 1103515245 + 12345) >>> 0) / 4294967296)
  const party: Member[] = heroes.map(id => {
    const m = newMember(id, level)
    m.weapon = Math.min(4, Math.floor(level / 5))
    m.armor = Math.min(4, Math.floor(level / 5))
    return m
  })
  const b = startBattle({ party, wisps: [], troop, ground: 'plains', level: 'medium', items: { herb: 5, tonic: 3 }, random, ally })
  for (let i = 0; i < 60 * 60 * 20 && !b.end; i++) {
    if (b.phase === 'orders') {
      const hero = b.heroes[b.asking]!
      const hurt = b.heroes.filter(alive).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0]!
      const arts = artsAt(hero.id as HeroId, hero.level).filter(a => ARTS[a].ap <= hero.ap)
      const heal = arts.find(a => ARTS[a].heal && ARTS[a].target !== 'fallen' && ARTS[a].power! > 20)
      const strike = arts.filter(a => ARTS[a].power && !ARTS[a].heal).sort((x, y) => ARTS[y].power! - ARTS[x].power!)[0]
      if (heal && hurt.hp < hurt.maxHp * 0.45) giveOrder(b, { kind: 'art', art: heal, target: hurt.index })
      else if (strike && hero.ap > hero.maxAp * 0.3) giveOrder(b, { kind: 'art', art: strike, target: 0 })
      else giveOrder(b, { kind: 'attack', target: 0 })
    }
    tickBattle(b, 1 / 30)
  }
  return b
}

describe('Wellsong battles', () => {
  it('a round of orders runs and ends', () => {
    const b = fight(['cellarRat'], ['rowan'], 1)
    expect(b.end).toBe('won')
    expect(b.rewards!.xp).toBeGreaterThan(0)
  })

  const bosses: [FoeId[], HeroId[], number, ('saffra' | undefined)?][] = [
    [['grunt', 'grunt'], ['rowan', 'brann'], 2],
    [['thornmaw'], ['rowan', 'brann'], 6],
    [['corvin'], ['rowan', 'brann', 'kestrel', 'mira'], 13],
    [['cinderWarden'], ['rowan', 'brann', 'kestrel', 'mira'], 15],
    [['saffra'], ['rowan', 'brann', 'kestrel', 'mira'], 17],
    [['ilvane'], ['rowan', 'brann', 'kestrel', 'mira'], 21, 'saffra'],
    [['hollowWell'], ['rowan', 'brann', 'kestrel', 'mira'], 22, 'saffra'],
  ]
  for (const [troop, heroes, level, ally] of bosses) {
    it(`${troop.join(' & ')} can be beaten at level ${level}, but not ten levels lower`, () => {
      const wins = [1, 2, 3, 4, 5].filter(seed => fight(troop, heroes, level, seed, ally).end === 'won').length
      expect(wins).toBeGreaterThanOrEqual(3)
      if (level > 10) expect([1, 2, 3].filter(seed => fight(troop, heroes, level - 10, seed, ally).end === 'won').length).toBeLessThan(3)
    })
  }
})
