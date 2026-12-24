import { describe, expect, it } from 'vitest'
import * as c from '@/games/cove/logic'
import { CELL, cellAt, idx, isWater, newDay, newSave, standAt, type Obj } from '@/games/cove/world'

const looks = { sp: 'cat', fur: '#f4a261', shirt: '#3a86ff' } as const
const noon = () => new Date(2026, 11, 24, 12, 0).getTime()
const idle: c.Input = { x: 0, y: 0, run: false, act: false }

/** The cells one can walk to from where one starts, stepping from cell centre to cell centre. */
function reachable(w: c.World): Set<number> {
  const island = w.island
  const start = [Math.floor(w.me.x / CELL), Math.floor(w.me.z / CELL)] as const
  const seen = new Set([idx(island, start[0], start[1])])
  const todo: [number, number][] = [[start[0], start[1]]]
  while (todo.length) {
    const [i, j] = todo.pop()!
    const from = standAt(island, (i + 0.5) * CELL, (j + 0.5) * CELL)
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const ni = i + di
      const nj = j + dj
      if (!cellAt(island, ni, nj) || seen.has(idx(island, ni, nj))) continue
      // Through the middle of the shared edge and on to the centre: trees stand only at their trunk.
      const ex = (i + 0.5 + di / 2) * CELL
      const ez = (j + 0.5 + dj / 2) * CELL
      const cx = (ni + 0.5) * CELL
      const cz = (nj + 0.5) * CELL
      const edge = c.walkable(w, ex, ez, from)
      const centre = c.walkable(w, cx, cz, Math.max(from, standAt(island, ex, ez))) || (edge && c.walkable(w, cx + 0.8, cz + 0.8, from))
      if (!edge || !centre) continue
      seen.add(idx(island, ni, nj))
      todo.push([ni, nj])
    }
  }
  return seen
}

describe('Clover Cove', () => {
  it('lets one walk from home to every door, the dock and most of the land', () => {
    for (const seed of ['alpha', 'bramble', 'cove-7']) {
      const w = c.newWorld(newSave(seed, { ...looks }), 'home', undefined, '', noon)
      const seen = reachable(w)
      for (const b of w.island.blds) {
        if (b.id === 'dock' || b.id === 'fountain') continue
        const door = idx(w.island, b.i + Math.floor(b.w / 2), b.j + b.h)
        expect(seen.has(door), `${seed}: the door of ${b.id}`).toBe(true)
      }
      const land = w.island.cells.filter(cell => !isWater(cell.k)).length
      expect(seen.size / land, seed).toBeGreaterThan(0.75)
    }
  })

  it('lets one walk round the plaza', () => {
    const w = c.newWorld(newSave('alpha', { ...looks }), 'plaza', undefined, '', noon)
    const land = w.island.cells.filter(cell => !isWater(cell.k)).length
    expect(reachable(w).size / land).toBeGreaterThan(0.75)
  })

  it('walks the way the camera looks', () => {
    const w = c.newWorld(newSave('alpha', { ...looks }), 'home', undefined, '', noon)
    const z = w.me.z
    for (let k = 0; k < 40; k++) c.step(w, { ...idle, y: -1 }, Math.PI)
    expect(w.me.z).toBeLessThan(z - 1)
  })

  it('shakes fruit from a tree once a day', () => {
    const w = c.newWorld(newSave('alpha', { ...looks }), 'home', undefined, '', noon)
    let found: [number, number] | undefined
    w.objs.forEach((obj, k) => {
      const i = k % w.island.w
      const j = Math.floor(k / w.island.w)
      if (found || obj?.t !== 'tree' || !['apple', 'pear', 'peach', 'cherry', 'orange'].includes(obj.f)) return
      if (c.walkable(w, (i + 0.5) * CELL, (j + 1.5) * CELL, standAt(w.island, (i + 0.5) * CELL, (j + 1.5) * CELL)) && !w.objs[idx(w.island, i, j + 1)]) found = [i, j]
    })
    expect(found).toBeDefined()
    const [i, j] = found!
    w.me.x = (i + 0.5) * CELL
    w.me.z = (j + 1.5) * CELL
    w.me.face = Math.PI
    w.folk = []
    const fruit = (w.objs[idx(w.island, i, j)] as Extract<Obj, { t: 'tree' }>).f
    c.step(w, { ...idle, act: true }, Math.PI)
    for (let k = 0; k < 60; k++) c.step(w, idle, Math.PI)
    expect(w.save.inv.find(item => item?.id === fruit)?.n).toBe(3)
    c.step(w, { ...idle, act: true }, Math.PI)
    for (let k = 0; k < 60; k++) c.step(w, idle, Math.PI)
    expect(w.save.inv.find(item => item?.id === fruit)?.n).toBe(3)
  })

  it('keeps a bag of stacks and sells to Burl', () => {
    const save = newSave('alpha', { ...looks })
    for (let k = 0; k < 12; k++) c.give(save, 'apple')
    expect(save.inv.filter(item => item?.id === 'apple').map(item => item!.n)).toEqual([10, 2])
    const before = save.clovers
    const slot = save.inv.findIndex(item => item?.id === 'apple')
    expect(c.sell(save, slot)).toBeGreaterThan(0)
    expect(save.clovers).toBeGreaterThan(before)
    expect(c.buy(save, 'sapling', 10 ** 9)).toBe(false)
  })

  it('brings weeds, shells and fossils with a new day, once', () => {
    const save = newSave('alpha', { ...looks })
    const w = c.newWorld(save, 'home', undefined, '', noon)
    const cracks = save.objs.filter(([, , o]) => o.t === 'crack').length
    expect(cracks).toBeGreaterThan(0)
    expect(newDay(save, w.island, save.day, noon())).toBe(false)
    expect(newDay(save, w.island, '2026-12-25', noon() + 86_400_000)).toBe(true)
  })

  it('does not let a visitor change the village', () => {
    const host = newSave('bramble', { ...looks })
    const w = c.newWorld(newSave('alpha', { ...looks }), 'visit', host, 'someone', noon)
    expect(c.mine(w)).toBe(false)
    expect(w.host).toBe(host)
  })
})
