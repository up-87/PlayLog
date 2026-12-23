import { describe, expect, it } from 'vitest'
import * as v from '@/games/vale/logic'
import { AREAS, isSolid, TILE } from '@/games/vale/world'

const idle: v.Input = { x: 0, y: 0, sword: false, swordHeld: false, shield: false, lock: false, roll: false, item: false }
const run = (w: v.World, frames: number, input: v.Input = idle) => {
  for (let i = 0; i < frames; i++) v.step(w, input)
}
/** Puts Rook on tile [x], [y] facing [face] (0 is south, π north, π/2 east). */
function place(w: v.World, x: number, y: number, face: number) {
  w.hero.x = (x + 0.5) * TILE
  w.hero.z = (y + 0.5) * TILE
  w.hero.face = face
  w.camYaw = face
}
/** Walks towards screen-up (the way the camera faces) for [frames]. */
const walk = (w: v.World, frames: number) => run(w, frames, { ...idle, y: -1 })

/** Tiles reachable from [from], walking, with the extra tiles [open] counted as open. */
function reach(area: ReturnType<(typeof AREAS)['hollow']>, from: [number, number], open: string[]) {
  const seen = new Set<string>([from.join(',')])
  const todo = [from]
  while (todo.length) {
    const [x, y] = todo.pop()!
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = x + dx
      const ny = y + dy
      const key = `${nx},${ny}`
      const tile = area.rows[ny]?.[nx]
      if (seen.has(key) || (isSolid(tile) && !open.includes(tile!) && tile !== 'p')) continue
      seen.add(key)
      todo.push([nx, ny])
    }
  }
  return seen
}

describe('Ember Vale', () => {
  it('builds every row of both places to its width', () => {
    for (const make of Object.values(AREAS)) {
      const area = make()
      expect(area.rows.length).toBe(area.h)
      for (const row of area.rows) expect(row.length).toBe(area.w)
      for (const spot of [...area.foes, ...area.chests, ...area.people]) expect(isSolid(area.rows[spot.y]![spot.x])).toBe(false)
    }
  })

  it('can be walked through: each lock opens the way to what opens the next', () => {
    const hollow = AREAS.hollow()
    const start: [number, number] = [17, 32]
    const has = (seen: Set<string>, x: number, y: number) => seen.has(`${x},${y}`)
    // At first: the small key's chest, the block, the plate.
    const first = reach(hollow, start, [])
    expect(has(first, 2, 26)).toBe(true)
    expect(has(first, 26, 30)).toBe(true)
    expect(has(first, 29, 16)).toBe(false)
    // The plate opens the slingshot room; the key, the great hall with its eye.
    const second = reach(hollow, start, ['2', 'k'])
    expect(has(second, 29, 16)).toBe(true)
    expect(has(second, 17, 20)).toBe(true)
    expect(has(second, 5, 15)).toBe(false)
    // The eye opens the big key's room; the big key, the den.
    const third = reach(hollow, start, ['2', 'k', '3', 'K'])
    expect(has(third, 5, 15)).toBe(true)
    expect(has(third, 17, 5)).toBe(true)
    // The vale: from the village to the great tree's door.
    const vale = AREAS.vale()
    expect(has(reach(vale as never, [11, 33], []), 29, 8)).toBe(true)
  })

  it('gives the sword when Rook talks to the elder, and the kid lets Rook out only then', () => {
    const w = v.newWorld('S', 'medium')
    place(w, 11, 25, Math.PI)
    walk(w, 60)
    expect(w.hero.z).toBeGreaterThan(24.5 * TILE)
    expect(w.bubble?.key).toBe('kid.stop')
    place(w, 9, 31, Math.PI)
    walk(w, 20)
    run(w, 1, { ...idle, sword: true })
    expect(w.p.sword).toBe(true)
    expect(w.bubble?.key).toBe('elder.give')
    place(w, 11, 25, Math.PI)
    walk(w, 60)
    expect(w.hero.z).toBeLessThan(24 * TILE)
  })

  it('enters the Hollow by the door in the great tree and comes out again', () => {
    const w = v.newWorld('S', 'medium')
    w.p.sword = true
    place(w, 29, 9, Math.PI)
    walk(w, 30)
    expect(w.area.id).toBe('hollow')
    place(w, 17, 33, 0)
    run(w, 30, { ...idle, y: -1 })
    expect(w.area.id).toBe('vale')
  })

  it('opens a chest, spends the key on the locked door, and keeps both when saved', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), area: 'hollow', sword: true, x: 17.5 * TILE, z: 32.5 * TILE })
    w.foes = []
    place(w, 2, 27, Math.PI)
    walk(w, 20)
    run(w, 1, { ...idle, sword: true })
    expect(w.p.keys).toBe(1)
    place(w, 17, 24, Math.PI)
    walk(w, 40)
    expect(w.area.rows[23]![17]).toBe('.')
    expect(w.p.keys).toBe(0)
    const again = v.newWorld('S', 'medium', JSON.parse(JSON.stringify(w.p)))
    expect(again.area.rows[23]![17]).toBe('.')
    expect(again.p.done).toContain('chest:westKey')
  })

  it('pushes the block onto the plate, which opens the shutter', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), area: 'hollow', sword: true })
    w.foes = []
    // East four times, then north four times.
    place(w, 26, 30, Math.PI / 2)
    for (let i = 0; i < 600 && w.area.rows[30]![31] !== 'B'; i++) v.step(w, { ...idle, y: -1 })
    expect(w.area.rows[30]![31]).toBe('B')
    run(w, 30)
    place(w, 31, 31, Math.PI)
    for (let i = 0; i < 600 && !w.p.done.includes('plate'); i++) v.step(w, { ...idle, y: -1 })
    expect(w.p.done).toContain('plate')
    expect(w.area.rows[23]![29]).toBe('.')
  })

  it('opens the shutter to the big key with a seed in the eye', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), area: 'hollow', sword: true, sling: true, seeds: 5 })
    w.foes = []
    place(w, 14, 17, Math.PI)
    run(w, 1, { ...idle, item: true })
    run(w, 40)
    expect(w.p.done).toContain('eye')
    expect(w.area.rows[18]![11]).toBe('.')
  })

  it('turns a blade on a shellback until its charge ends in the shield', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), area: 'hollow', sword: true })
    const shell = w.foes.find(foe => foe.kind === 'shell')!
    w.foes = [shell]
    place(w, 5, 30, Math.PI)
    shell.x = w.hero.x
    shell.z = w.hero.z - 3
    shell.face = 0
    w.room = v.roomAt(w, w.hero.x, w.hero.z)
    run(w, 1, { ...idle, sword: true })
    run(w, 20)
    expect(shell.hp).toBe(shell.max)
    shell.state = 'charge'
    shell.t = 0
    run(w, 30, { ...idle, shield: true })
    expect(shell.state).toBe('flipped')
  })

  it('stuns the Thornmother with a seed in her open eye; then the sword gets through', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const w = v.newWorld('S', level, { ...v.newProgress(), area: 'hollow', sword: true, sling: true, seeds: 40, hp: 40, max: 40, x: 17.5 * TILE, z: 10.5 * TILE, face: Math.PI })
      w.foes = w.foes.filter(foe => foe.kind === 'mother')
      const mother = w.foes[0]!
      w.room = 'den'
      let frames = 0
      while (!w.p.done.includes('boss') && frames < 60 * 240) {
        frames++
        w.p.hp = 40
        w.foes = w.foes.filter(foe => foe.kind === 'mother')
        const close = Math.hypot(mother.x - w.hero.x, mother.z - w.hero.z)
        w.hero.face = Math.atan2(mother.x - w.hero.x, mother.z - w.hero.z)
        w.camYaw = w.hero.face
        if (mother.state === 'open') v.step(w, { ...idle, item: frames % 20 === 0 })
        else if (mother.state === 'stunned') v.step(w, close > 4.6 ? { ...idle, y: -1 } : { ...idle, sword: frames % 18 === 0 })
        else v.step(w, close < 8 ? { ...idle, y: 1 } : idle)
      }
      expect(w.p.done).toContain('boss')
      expect(w.pickups.some(pickup => pickup.kind === 'seed')).toBe(true)
    }
  })
})
