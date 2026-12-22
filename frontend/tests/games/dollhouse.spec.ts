import { describe, expect, it } from 'vitest'
import * as d from '@/games/dollhouse/house'
import { ICONS } from '@/games/dollhouse/art'

const thing = (id: string) => d.thingById(id)!
const tap = (house: d.House, id: string) => {
  const fx: d.Fx[] = []
  d.tapThing(house, thing(id), fx)
  return fx
}
const at = (id: string): [number, number] => [thing(id).x, thing(id).y - thing(id).size / 2]

describe('Dollhouse', () => {
  it('puts every thing inside its room', () => {
    for (const t of d.THINGS) {
      const box = d.ROOM_BOX[t.room]
      expect(t.x, t.id).toBeGreaterThanOrEqual(box.x)
      expect(t.x, t.id).toBeLessThanOrEqual(box.x + box.w)
      expect(t.y, t.id).toBeLessThanOrEqual(t.room === 'garden' ? 80 : box.y + box.h)
    }
    expect(new Set(d.THINGS.map(t => t.id)).size).toBe(d.THINGS.length)
  })

  it('finds the key in the sofa, and the key opens the trunk', () => {
    const house = d.newHouse()
    tap(house, 'sofa')
    tap(house, 'sofa')
    tap(house, 'sofa')
    const key = house.loose.find(item => item.sign === '🔑')!
    expect(house.found).toContain('key')
    d.dropLoose(house, key, ...at('trunk'), [])
    expect(house.flags.trunk).toBe(1)
    expect(house.found).toContain('treasure')
    expect(house.loose).not.toContain(key)
  })

  it('keeps some secrets for the night and for a season', () => {
    const house = d.newHouse()
    tap(house, 'telescope')
    expect(house.found).not.toContain('star')
    d.toggleNight(house, [])
    tap(house, 'telescope')
    expect(house.found).toContain('star')
    for (let i = 0; i < 3; i++) d.nextSeason(house, [])
    expect(house.season).toBe('spring')
    expect(house.found).toContain('seasons')
  })

  it('seats dolls, lays them in bed, and lets the alarm wake them', () => {
    const house = d.newHouse()
    const ada = house.dolls[0]!
    d.dropDoll(house, ada, ...at('bed'), [])
    expect(ada.seat).toBe('bed')
    tap(house, 'clock')
    expect(ada.seat).toBeUndefined()
    expect(house.found).toContain('alarm')
  })

  it('feeds a doll, the cat its fish, and takes the wardrobe through every hat', () => {
    const house = d.newHouse()
    const lina = house.dolls[2]!
    const apple = d.spawn(house, '🍎', 10, 76)
    d.dropLoose(house, apple, lina.x, lina.y - 3, [])
    expect(house.found).toContain('snack')
    const cat = house.dolls.find(doll => doll.who === d.CAT)!
    const fish = d.spawn(house, '🐟', 10, 76)
    d.dropLoose(house, fish, cat.x, cat.y - 2, [])
    expect(house.found).toContain('catFish')
    for (let i = 0; i < d.HATS.length; i++) d.dropDoll(house, lina, ...at('wardrobe'), [])
    expect(house.found).toContain('fashion')
  })

  it('bakes after a while and opens the parcel the door bell brings', () => {
    const house = d.newHouse()
    const fx = tap(house, 'oven')
    expect(fx).toContainEqual({ kind: 'later', ms: 3000, action: 'baked' })
    d.later(house, 'baked', [])
    expect(house.loose.some(item => item.sign === '🎂')).toBe(true)
    d.later(house, 'parcel', [])
    const parcel = house.loose.find(item => item.sign === '📦')!
    d.tapLoose(house, parcel, [])
    expect(parcel.sign).not.toBe('📦')
    expect(house.found).toContain('parcel')
  })

  it('can find every sticker', () => {
    const house = d.newHouse()
    const fx: d.Fx[] = []
    const drop = (sign: string, id: string) => d.dropLoose(house, d.spawn(house, sign, 50, 76), ...at(id), fx)
    const doll = (who: number, id: string) => d.dropDoll(house, house.dolls.find(x => x.who === who)!, ...at(id), fx)
    for (const t of d.THINGS) if (t.tap) d.tapThing(house, t, fx)
    // Tapping the sun made it night.
    if (house.night) d.toggleNight(house, fx)
    for (let i = 0; i < 14; i++) tap(house, 'piano')
    for (let i = 0; i < 6; i++) ['toybox', 'easel', 'tv', 'plant'].forEach(id => tap(house, id))
    tap(house, 'sofa')
    tap(house, 'sofa')
    drop('🔑', 'trunk')
    drop('🦆', 'tub')
    drop('🧀', 'hole')
    drop('🍞', 'feeder')
    d.later(house, 'baked', fx)
    d.later(house, 'washed', fx)
    d.later(house, 'parcel', fx)
    d.tapLoose(house, house.loose.find(i => i.sign === '📦')!, fx)
    while (house.flags.tub !== 2) tap(house, 'tub')
    doll(0, 'tub')
    doll(2, 'mirror')
    for (let i = 0; i < d.HATS.length; i++) doll(1, 'wardrobe')
    doll(d.BABY, 'crib')
    const cat = house.dolls.find(x => x.who === d.CAT)!
    d.dropLoose(house, d.spawn(house, '🐟', 50, 76), cat.x, cat.y - 2, fx)
    d.dropLoose(house, d.spawn(house, '🍎', 50, 76), house.dolls[3]!.x, house.dolls[3]!.y - 3, fx)
    d.tapDoll(house, cat, fx)
    d.dropDoll(house, cat, 40, 74, fx)
    if (!house.flags.fire) tap(house, 'fireplace')
    d.dropDoll(house, cat, 40, 74, fx)
    for (const who of [0, 2, 3]) d.dropDoll(house, house.dolls.find(x => x.who === who)!, 20, 70, fx)
    if (!house.flags.radio) tap(house, 'radio')
    tap(house, 'radio')
    tap(house, 'radio')
    d.dropDoll(house, house.dolls.find(x => x.who === d.DOG)!, 96, 74, fx)
    tap(house, 'dig')
    // Night: everything lit, then the bedroom dark with someone in bed; the cellar dark for the eyes.
    if (!house.night) d.toggleNight(house, fx)
    if (house.lights.cellar) tap(house, 'bulb')
    tap(house, 'eyes')
    for (const t of d.THINGS.filter(t => t.id.startsWith('lamp-') || t.id === 'bulb')) {
      if (!house.lights[t.room]) d.tapThing(house, t, fx)
    }
    tap(house, 'lamp-bedroom')
    doll(5, 'bed')
    doll(1, 'bed')
    tap(house, 'clock')
    tap(house, 'trunk')
    tap(house, 'telescope')
    d.nextSeason(house, fx)
    tap(house, 'tree')
    d.nextSeason(house, fx)
    tap(house, 'boxes')
    for (let i = 0; i < 3; i++) tap(house, 'flowers')
    d.nextSeason(house, fx)
    d.nextSeason(house, fx)
    tap(house, 'pond')
    expect(d.STICKERS.filter(s => !house.found.includes(s))).toEqual([])
  })

  it('has a pixel picture for everything that can lie about', () => {
    const src = Object.values(import.meta.glob('../../src/games/dollhouse/house.ts', { eager: true, query: '?raw', import: 'default' }))[0] as string
    const lists = ['TOYS', 'FRIDGE', 'BAKES', 'GIFTS'].flatMap(name => [...(src.match(new RegExp(`const ${name} = \\[([^\\]]*)\\]`))?.[1] ?? '').matchAll(/'([^']+)'/g)].map(m => m[1]!))
    const spawned = [...src.matchAll(/spawn\(h, '([^']+)'/g)].map(m => m[1]!)
    expect(lists.length).toBeGreaterThan(20)
    expect([...lists, ...spawned, '🏀'].filter(sign => !ICONS[sign])).toEqual([])
  })
})
