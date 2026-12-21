import { describe, expect, it } from 'vitest'
import { newGame, step, type Controls } from '@/games/deep/logic'
import { buildMap, ROOMS, SCREEN_COLS, SCREEN_ROWS, type Upgrade } from '@/games/deep/world'

/**
 * A rough walk over the station, tile by tile: a probe two tiles tall stands where floor or a
 * ledge is under it, walks, falls, and jumps three tiles up (six with the thruster, any height up
 * a wall with the grip). Hatches open to shots, red ones to rockets, crystal to the surge.
 */
function reach(items: Upgrade[]) {
  const map = buildMap()
  const has = (item: Upgrade) => items.includes(item)
  const at = (c: number, r: number) => map[r]?.[c] ?? '#'
  const open = (c: number, r: number) => {
    const char = at(c, r)
    if ('#=^'.includes(char)) return false
    if (char === 'R') return has('rockets')
    if (char === 'z') return has('surge')
    return true
  }
  const room = (c: number, r: number) => ROOMS.some(o => c >= o.x * SCREEN_COLS && c < (o.x + o.w) * SCREEN_COLS && r >= o.y * SCREEN_ROWS && r < (o.y + o.h) * SCREEN_ROWS)
  const fits = (c: number, r: number) => room(c, r) && open(c, r) && open(c, r - 1)
  const rise = has('thruster') ? 6 : 3
  const wall = (c: number, r: number) => '#='.includes(at(c - 1, r)) || '#='.includes(at(c + 1, r))
  // With the grip, a wall is somewhere to kick off from as good as a floor.
  const stands = (c: number, r: number) => fits(c, r) && at(c, r) !== '~' && (!open(c, r + 1) || at(c, r + 1) === '-' || (has('grip') && wall(c, r)))
  const seen = new Set<string>()
  const start = ROOMS.find(o => o.id === 'shaft')!
  let sc = start.x * SCREEN_COLS + 6
  let sr = start.y * SCREEN_ROWS + 4
  while (!stands(sc, sr)) sr++
  const queue: [number, number][] = [[sc, sr]]
  while (queue.length) {
    const [c, r] = queue.pop()!
    const k = `${c},${r}`
    if (seen.has(k) || !fits(c, r)) continue
    seen.add(k)
    // Falling.
    if (!stands(c, r)) { queue.push([c, r + 1]); continue }
    for (const d of [-1, 1]) {
      // Walking, or stepping off.
      queue.push([c + d, r])
    }
    // Letting go of a wall.
    if (open(c, r + 1) && at(c, r + 1) !== '-') queue.push([c, r + 1])
    // Straight up, as high as one can, then sideways a few tiles at each height.
    let top = r
    const climb = has('grip') && wall(c, r) ? 40 : rise
    while (top > r - climb && fits(c, top - 1)) {
      top--
      if (has('grip') && wall(c, top)) queue.push([c, top])
      for (const d of [-1, 1]) {
        for (let s = 1; s <= 4 && fits(c + d * s, top); s++) queue.push([c + d * s, top])
      }
    }
    if (has('grip')) for (const d of [-1, 1]) if (fits(c + d, r)) for (let up = r; up > r - 40 && fits(c + d, up) && wall(c + d, up); up--) queue.push([c + d, up])
  }
  const found = (char: string, id: string) => {
    const o = ROOMS.find(x => x.id === id)!
    const cells: string[] = []
    o.tiles.forEach((line, r) => [...line].forEach((ch, c) => { if (ch === char) cells.push(`${o.x * SCREEN_COLS + c},${o.y * SCREEN_ROWS + r}`) }))
    return cells.some(cell => {
      const [c, r] = cell.split(',').map(Number) as [number, number]
      return [-1, 0, 1].some(dc => [-1, 0, 1, 2].some(dr => seen.has(`${c + dc},${r + dr}`)))
    })
  }
  return found
}

describe('Signal Deep', () => {
  it('has rooms of whole screens that do not overlap', () => {
    const taken = new Set<string>()
    for (const room of ROOMS) {
      expect(room.tiles.length, room.id).toBe(room.h * SCREEN_ROWS)
      expect(room.tiles.every(line => line.length === room.w * SCREEN_COLS), room.id).toBe(true)
      for (let x = room.x; x < room.x + room.w; x++) for (let y = room.y; y < room.y + room.h; y++) {
        expect(taken.has(`${x},${y}`), room.id).toBe(false)
        taken.add(`${x},${y}`)
      }
    }
  })

  it('opens the station in order: rockets, the warden, the grip, the wyrm, the heart', () => {
    expect(reach([])('U', 'pumps')).toBe(true)
    expect(reach([])('Y', 'warden')).toBe(false)
    expect(reach(['rockets'])('Y', 'warden')).toBe(true)
    expect(reach(['rockets', 'thruster'])('U', 'chimney')).toBe(true)
    expect(reach(['rockets', 'thruster', 'grip'])('Y', 'wyrm')).toBe(true)
    expect(reach(['rockets', 'thruster', 'grip'])('Y', 'core')).toBe(false)
    expect(reach(['rockets', 'thruster', 'grip', 'surge'])('Y', 'core')).toBe(true)
    expect(reach(['rockets', 'thruster', 'grip', 'surge'])('H', 'shaft')).toBe(true)
  })

  it('starts with the signal, and the probe runs and jumps', () => {
    const g = newGame('medium')
    const idle: Controls = { x: 0, up: false, down: false, use: false, jump: false, jumpHeld: false, fire: false, toggle: false, dash: false, confirm: false }
    expect(g.message?.key).toBe('intro')
    step(g, { ...idle, confirm: true })
    for (let i = 0; i < 30; i++) step(g, idle)
    const x = g.body.x
    for (let i = 0; i < 40; i++) step(g, { ...idle, x: -1 })
    expect(g.body.x).toBeLessThan(x - 20)
  })
})
