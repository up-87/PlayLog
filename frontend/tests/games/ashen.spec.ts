import { describe, expect, it } from 'vitest'
import { BEASTS, QUARRY } from '@/games/ashen/data'
import * as a from '@/games/ashen/logic'

const looks = { skin: '#c8a080', hair: '#2a1a10', cloak: '#3a2a2a', hood: true }
const idle: a.Input = { x: 0, y: 0, sprint: false, light: false, heavy: false, heavyHeld: false, roll: false, drink: false, act: false, lock: false }
const run = (w: a.World, frames: number, input: a.Input = idle) => {
  for (let k = 0; k < frames; k++) a.step(w, input)
}

describe('Ashen Hunt', () => {
  it('starts in town with free potions and only the first hunt open', () => {
    const save = a.newHunterSave(looks, 'blade')
    const w = a.newWorld(save)
    expect(w.zone).toBeUndefined()
    expect(w.beasts).toHaveLength(0)
    expect(a.unlocked(save, 'wood')).toBe(true)
    expect(a.unlocked(save, 'rift')).toBe(false)
    a.restock(save)
    expect(save.potions).toBe(a.POTIONS_FREE)
  })

  it('puts the quarry in each hunting ground', () => {
    for (const zone of ['wood', 'mire', 'rift'] as const) {
      const w = a.newWorld(a.newHunterSave(looks, 'blade'), zone, 'seed')
      expect(w.beasts.some(b => b.kind === QUARRY[zone])).toBe(true)
    }
  })

  it('hurts a beast with a light attack in reach', () => {
    const w = a.newWorld(a.newHunterSave(looks, 'blade'), 'wood', 'seed')
    w.runs = true
    const beast = w.beasts.find(b => b.kind === 'gorehorn')!
    w.beasts = [beast]
    const h = w.hunter
    beast.x = h.x
    beast.z = h.z + 3
    beast.face = Math.PI
    h.face = 0
    beast.cool = 99
    const hp = beast.hp
    a.step(w, { ...idle, light: true })
    run(w, 50)
    expect(beast.hp).toBeLessThan(hp)
  })

  it('sends the blow instead when another browser runs the beasts', () => {
    const w = a.newWorld(a.newHunterSave(looks, 'blade'), 'wood', 'seed')
    w.runs = false
    const beast = w.beasts.find(b => b.kind === 'gorehorn')!
    w.beasts = [beast]
    const h = w.hunter
    beast.x = h.x
    beast.z = h.z + 3
    h.face = 0
    const hp = beast.hp
    const sent: a.Ev[] = []
    a.step(w, { ...idle, light: true })
    for (let k = 0; k < 50; k++) {
      a.step(w, idle)
      sent.push(...w.events.filter(e => e.k === 'blow'))
    }
    expect(beast.hp).toBe(hp)
    expect(sent.length).toBeGreaterThan(0)
  })

  it('breaks the head, slays the quarry, rewards the hunt once and lets it be carved', () => {
    const save = a.newHunterSave(looks, 'blade')
    const w = a.newWorld(save, 'wood', 'seed')
    w.runs = true
    const purse = save.marks
    const beast = w.beasts.find(b => b.kind === 'gorehorn')!
    a.blow(w, beast, Math.ceil(beast.max * 0.25), 'head', 0)
    expect(beast.broke.head).toBe(true)
    a.blow(w, beast, beast.max, 'body', 0)
    expect(beast.act).toBe('dead')
    a.rewardHunt(w)
    a.rewardHunt(w)
    expect(w.hunt.state).toBe('won')
    expect(save.kills.gorehorn).toBe(1)
    expect(save.marks).toBe(purse + w.hunt.marks)
    expect(a.unlocked(save, 'mire')).toBe(true)
    w.hunter.x = beast.x + 1
    w.hunter.z = beast.z
    w.hunter.y = 0
    const mats = Object.values(save.mats).reduce((n, k) => n + k, 0)
    for (let k = 0; k < BEASTS.gorehorn.carves + 2; k++) {
      a.step(w, { ...idle, act: true })
      run(w, 90)
    }
    expect(Object.values(save.mats).reduce((n, k) => n + k, 0)).toBe(mats + BEASTS.gorehorn.carves)
  })

  it('makes the quarry tougher for a bigger party', () => {
    const w = a.newWorld(a.newHunterSave(looks, 'blade'), 'wood', 'seed')
    const beast = w.beasts.find(b => b.kind === 'gorehorn')!
    a.scaleParty(w, 3)
    expect(beast.max).toBe(BEASTS.gorehorn.hp * 2)
    expect(beast.hp).toBe(beast.max)
  })

  it('fails the hunt on the third faint', () => {
    const w = a.newWorld(a.newHunterSave(looks, 'blade'), 'wood', 'seed')
    w.beasts = []
    let failed = false
    for (let n = 0; n < 3; n++) {
      w.hunter.hp = 0
      w.hunter.act = 'down'
      w.hunter.actT = 0
      w.hunter.faints = n + 1
      for (let k = 0; k < 600 && !failed; k++) {
        a.step(w, idle)
        failed ||= w.events.some(e => e.k === 'failed')
        if (w.hunter.act !== 'down') break
      }
    }
    expect(failed || w.hunt.state === 'failed').toBe(true)
  })

  it('forges with parts and marks, and sells potions', () => {
    const save = a.newHunterSave(looks, 'blade')
    expect(a.forge(save, 'weapon')).toBe(false)
    const recipe = a.recipeFor(1)!
    save.marks = recipe.marks + 1000
    for (const [id, n] of Object.entries(recipe.mats)) save.mats[id] = n
    expect(a.forge(save, 'weapon')).toBe(true)
    expect(save.weapons.blade).toBe(1)
    save.potions = 0
    expect(a.buyPotion(save)).toBe(true)
    expect(save.potions).toBe(1)
  })

  it('packs the beasts small and back', () => {
    const w = a.newWorld(a.newHunterSave(looks, 'blade'), 'rift', 'seed')
    const back = a.unpackBeasts(JSON.parse(JSON.stringify(a.packBeasts(w.beasts))))
    expect(back.map(b => [b.id, b.kind, b.act, Math.round(b.hp)])).toEqual(w.beasts.map(b => [b.id, b.kind, b.act, Math.round(b.hp)]))
    expect(JSON.stringify(a.packBeasts(w.beasts)).length).toBeLessThan(2500)
  })
})
