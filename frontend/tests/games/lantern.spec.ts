import { describe, expect, it } from 'vitest'
import { newGame, step, type Controls } from '@/games/lantern/logic'
import { AREAS, BEACH_START, LIGHTHOUSE_DOOR, ROOM_H, ROOM_W, type AreaId, type Item, type Spot } from '@/games/lantern/world'

const SOLID = new Set([...'#TbrRhmnxoSBlFZCOcLKGyWwvEQgVuJizAqd'])

/**
 * Which tiles can be walked to from [from], carrying [items]: doors count as open (keys are found
 * on the way), thorns burn with the lantern, cracks break with bombs, and the hook crosses water
 * and pits in a straight line to the tile before a post.
 */
function reach(area: AreaId, from: Spot, items: Item[]): Set<string> {
  const map = AREAS[area]
  const at = (col: number, row: number) => map.tiles[row]?.[col] ?? '#'
  const open = (col: number, row: number) => {
    const char = at(col, row)
    if (char === 'E' || char === 'S' || char === 'Q') return true
    if ('LKHGD'.includes(char)) return area !== 'over'
    if (char === 'x') return items.includes('lantern')
    if (char === 'c' || char === 'R') return items.includes('bombs')
    if (char === 'b') return true
    return !SOLID.has(char)
  }
  const seen = new Set<string>()
  const queue: Spot[] = [from]
  while (queue.length) {
    const s = queue.pop()!
    const k = `${s.col},${s.row}`
    if (seen.has(k) || !open(s.col, s.row)) continue
    seen.add(k)
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      queue.push({ col: s.col + dx, row: s.row + dy })
      if (!items.includes('hook')) continue
      for (let d = 1; d <= 7; d++) {
        const col = s.col + dx * d
        const row = s.row + dy * d
        const char = at(col, row)
        if (char === 'o') {
          if (d > 1) queue.push({ col: col - dx, row: row - dy })
          break
        }
        if (SOLID.has(char) && char !== 'w' && char !== 'v') break
        if (Math.floor(col / ROOM_W) !== Math.floor(s.col / ROOM_W) || Math.floor(row / ROOM_H) !== Math.floor(s.row / ROOM_H)) break
      }
    }
  }
  return seen
}

/** Whether a solid thing at [s] (a chest, a door) can be stood next to. */
const nextTo = (seen: Set<string>, s: Spot) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(`${s.col + dx!},${s.row + dy!}`))
const chestOf = (area: AreaId, treasure: string) => Object.entries(AREAS[area].chests).find(([, what]) => what === treasure)![0].split(',').map(Number) as [number, number]
const entry = (area: AreaId) => AREAS.over.warps[Object.keys(AREAS.over.warps).find(k => AREAS.over.warps[k]!.area === area)!]!
const warpTile = (area: AreaId) => Object.keys(AREAS.over.warps).find(k => AREAS.over.warps[k]!.area === area)!
const caveTile = (to: number) => Object.keys(AREAS.over.warps).find(k => AREAS.over.warps[k]!.area === 'caves' && Math.floor(AREAS.over.warps[k]!.at.col / ROOM_W) === to)!
const idle: Controls = { dx: 0, dy: 0, attack: false, item: false, next: false, up: false, down: false }

describe('Lantern Isle', () => {
  it('has maps of whole rooms', () => {
    for (const map of Object.values(AREAS)) {
      expect(map.cols % ROOM_W).toBe(0)
      expect(map.rows % ROOM_H).toBe(0)
      for (const line of map.tiles) expect(line.length).toBe(map.cols)
    }
  })

  it('opens the island in order: well, shrine, spire, lighthouse', () => {
    const at = (items: Item[]) => reach('over', BEACH_START, items)
    expect(at([]).has(warpTile('well'))).toBe(true)
    expect(at([]).has(warpTile('shrine'))).toBe(false)
    expect(at(['lantern']).has(warpTile('shrine'))).toBe(true)
    expect(at(['lantern']).has(warpTile('spire'))).toBe(false)
    expect(at(['lantern', 'bombs']).has(warpTile('spire'))).toBe(true)
    expect(nextTo(at(['lantern', 'bombs']), LIGHTHOUSE_DOOR)).toBe(false)
    expect(nextTo(at(['lantern', 'bombs', 'hook']), LIGHTHOUSE_DOOR)).toBe(true)
  })

  it('reaches every part of the island, and hides its two caves behind rock and thorns', () => {
    const all = reach('over', BEACH_START, ['lantern', 'bombs', 'hook'])
    for (let cy = 0; cy < AREAS.over.rows / ROOM_H; cy++) {
      for (let cx = 0; cx < AREAS.over.cols / ROOM_W; cx++) {
        const any = [...all].some(k => { const [c, r] = k.split(',').map(Number); return Math.floor(c! / ROOM_W) === cx && Math.floor(r! / ROOM_H) === cy })
        expect(any, `screen ${cx},${cy}`).toBe(true)
      }
    }
    expect(reach('over', BEACH_START, ['lantern']).has(caveTile(0))).toBe(false)
    expect(reach('over', BEACH_START, ['bombs']).has(caveTile(0))).toBe(true)
    expect(reach('over', BEACH_START, ['bombs']).has(caveTile(1))).toBe(false)
    expect(reach('over', BEACH_START, ['lantern']).has(caveTile(1))).toBe(true)
  })

  it('lets each dungeon be finished with what one has by then', () => {
    const plan: [AreaId, Item[], Item][] = [['well', [], 'lantern'], ['shrine', ['lantern'], 'bombs'], ['spire', ['lantern', 'bombs'], 'hook']]
    for (const [area, before, found] of plan) {
      const start = entry(area).at
      const [col, row] = chestOf(area, found)
      expect(nextTo(reach(area, start, before), { col, row }), `${found} in ${area}`).toBe(true)
      const after = reach(area, start, [...before, found])
      for (const k of Object.keys(AREAS[area].chests)) {
        const [c, r] = k.split(',').map(Number)
        expect(nextTo(after, { col: c!, row: r! }), `chest ${k} in ${area}`).toBe(true)
      }
      const bossRoom = AREAS[area].tiles.findIndex(line => line.includes('Y'))
      expect(after.has(`${AREAS[area].tiles[bossRoom]!.indexOf('Y')},${bossRoom}`), `master of ${area}`).toBe(true)
    }
  })

  it('needs as many small keys as it has locked doors, no more', () => {
    for (const area of ['well', 'shrine', 'spire'] as const) {
      const keys = Object.values(AREAS[area].chests).filter(what => what === 'key').length
      // A door is a cluster of L tiles across the wall.
      const tiles = AREAS[area].tiles
      const seen = new Set<string>()
      let locks = 0
      tiles.forEach((line, row) => [...line].forEach((char, col) => {
        if (char !== 'L' || seen.has(`${col},${row}`)) return
        locks++
        const queue = [[col, row]]
        while (queue.length) {
          const [c, r] = queue.pop()!
          if (tiles[r!]?.[c!] !== 'L' || seen.has(`${c},${r}`)) continue
          seen.add(`${c},${r}`)
          queue.push([c! + 1, r!], [c! - 1, r!], [c!, r! + 1], [c!, r! - 1])
        }
      }))
      expect(locks, area).toBe(keys)
    }
  })

  it('begins in the lantern room the night of the storm, and wakes on the beach with the Wick', () => {
    const g = newGame('medium')
    expect(g.save.area).toBe('lamp')
    expect(g.phase).toBe('talk')
    const press = () => { step(g, { ...idle, attack: true }); step(g, idle) }
    for (let i = 0; i < 10 && g.phase === 'talk'; i++) press()
    expect(g.phase).toBe('play')
    expect(g.save.items).not.toContain('sword')
    // Up to the lamp, and tend it.
    for (let i = 0; i < 18; i++) step(g, { ...idle, dx: -1 })
    for (let i = 0; i < 40; i++) step(g, { ...idle, dy: -1 })
    press()
    expect(g.scene?.id).toBe('storm')
    for (let i = 0; i < 400 && g.scene; i++) step(g, idle)
    for (let i = 0; i < 12 && g.phase === 'talk'; i++) press()
    for (let i = 0; i < 60; i++) step(g, idle)
    expect(g.save.items).toContain('sword')
    expect(g.save.area).toBe('over')
    expect(g.save.flags).toContain('stone')
  })

  it('swings the Wick in a half arc, and spins once it carries the Ember', () => {
    const kept = { ...newGame('medium').save, area: 'over' as const, x: 24 * 16 + 8, y: 18 * 16 + 8, items: ['sword' as const], flags: ['storm', 'stone'] }
    const g = newGame('medium', kept)
    step(g, { ...idle, attack: true })
    expect(g.swing).toBeGreaterThan(0)
    for (let i = 0; i < 30; i++) step(g, idle)
    for (let i = 0; i < 50; i++) step(g, { ...idle, hold: true })
    step(g, idle)
    expect(g.spin).toBe(0)
    const ember = newGame('medium', { ...kept, flames: ['ember'] })
    for (let i = 0; i < 50; i++) step(ember, { ...idle, hold: true })
    step(ember, idle)
    expect(ember.spin).toBeGreaterThan(0)
  })

  it('keeps the way down shut without the sword, and lets one climb back out', () => {
    const below = { x: (16 + 8) * 16 + 8, y: 5 * 16 + 8 }
    const kept = { ...newGame('medium').save, area: 'over' as const, x: below.x, y: below.y, dir: 'up' as const, flags: ['storm', 'stone'] }
    const bare = newGame('medium', kept)
    for (let i = 0; i < 60 && bare.phase === 'play'; i++) step(bare, { ...idle, dy: -1 })
    expect(bare.phase).toBe('talk')
    expect(bare.talk?.lines[0]?.key).toBe('noSword')
    expect(bare.save.area).toBe('over')

    const armed = newGame('medium', { ...kept, items: ['sword'] })
    for (let i = 0; i < 120 && armed.save.area === 'over'; i++) step(armed, { ...idle, dy: -1 })
    for (let i = 0; i < 60; i++) step(armed, idle)
    expect(armed.save.area).toBe('well')
    for (let i = 0; i < 120 && armed.save.area === 'well'; i++) step(armed, { ...idle, dy: 1 })
    for (let i = 0; i < 60; i++) step(armed, idle)
    expect(armed.save.area).toBe('over')
  })
})
