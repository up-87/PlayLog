import { describe, expect, it } from 'vitest'
import * as v from '@/games/vale/logic'
import { type Area, AREAS, isSolid, TILE, treeSpot } from '@/games/vale/world'

const idle: v.Input = { x: 0, y: 0, sword: false, swordHeld: false, shield: false, lock: false, roll: false, item: false }
const run = (w: v.World, frames: number, input: v.Input = idle) => {
  for (let i = 0; i < frames; i++) v.step(w, input)
}
/** Puts Rook on tile [x], [y] facing [face] (0 is south, π north, π/2 east, −π/2 west), on the ground. */
function place(w: v.World, x: number, y: number, face: number) {
  w.hero.x = (x + 0.5) * TILE
  w.hero.z = (y + 0.5) * TILE
  w.hero.y = v.groundAt(w, w.hero.x, w.hero.z)
  w.hero.vx = w.hero.vy = w.hero.vz = 0
  w.hero.ground = true
  w.hero.face = face
  w.camYaw = face
  w.safe = { x: w.hero.x, z: w.hero.z, face }
}
/** Walks towards screen-up (the way the camera faces) for [frames]. */
const walk = (w: v.World, frames: number) => run(w, frames, { ...idle, y: -1 })
const levelAt = (w: v.World) => Math.round(v.groundAt(w, w.hero.x, w.hero.z) * 10) / 10

/**
 * The steps one can take from tile [x], [y] on foot: to a neighbour no more than a jump higher, or
 * down any drop, and over a pit one tile wide; the tiles [open] counted as open.
 */
function stepsFrom(area: Area, x: number, y: number, open: string[]): [number, number][] {
  const free = (tx: number, ty: number) => {
    const tile = area.rows[ty]?.[tx]
    return tile !== undefined && tile !== 'o' && (!isSolid(tile) || open.includes(tile)) && tile !== 'p'
  }
  const out: [number, number][] = []
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    let nx = x + dx
    let ny = y + dy
    // A pit: jumped, to the tile beyond.
    if (area.rows[ny]?.[nx] === 'o') {
      nx += dx
      ny += dy
      if (area.rows[ny]?.[nx] === 'o' || Math.abs(area.level[ny]![nx]! - area.level[y]![x]!) > 0.5) continue
    }
    if (!free(nx, ny) || area.level[ny]![nx]! - area.level[y]![x]! > 1.35) continue
    out.push([nx, ny])
  }
  return out
}

/** Tiles reachable from [from] on foot. */
function reach(area: Area, from: [number, number], open: string[] = []) {
  const seen = new Set<string>([from.join(',')])
  const todo = [from]
  while (todo.length) {
    const [x, y] = todo.pop()!
    for (const next of stepsFrom(area, x, y, open)) {
      const key = next.join(',')
      if (seen.has(key)) continue
      seen.add(key)
      todo.push(next)
    }
  }
  return seen
}

/** Tiles from which [to] can be reached on foot: the steps followed backwards. */
function reachBack(area: Area, to: [number, number], open: string[] = []) {
  const back = new Map<string, [number, number][]>()
  for (let y = 0; y < area.h; y++) for (let x = 0; x < area.w; x++) {
    for (const next of stepsFrom(area, x, y, open)) {
      const key = next.join(',')
      if (!back.has(key)) back.set(key, [])
      back.get(key)!.push([x, y])
    }
  }
  const seen = new Set<string>([to.join(',')])
  const todo = [to]
  while (todo.length) {
    for (const before of back.get(todo.pop()!.join(',')) ?? []) {
      const key = before.join(',')
      if (seen.has(key)) continue
      seen.add(key)
      todo.push(before)
    }
  }
  return seen
}
const has = (seen: Set<string>, x: number, y: number) => seen.has(`${x},${y}`)

describe('Ember Vale', () => {
  it('builds every row of both places to its width, with nothing set inside a wall', () => {
    for (const make of Object.values(AREAS)) {
      const area = make()
      expect(area.rows.length).toBe(area.h)
      for (const row of area.rows) expect(row.length).toBe(area.w)
      for (const row of area.level) expect(row.length).toBe(area.w)
      for (const spot of [...area.foes, ...area.chests, ...area.people, ...area.pieces]) expect(isSolid(area.rows[spot.y]![spot.x]), `${area.id} ${spot.x},${spot.y}`).toBe(false)
      for (const sign of area.signs) expect(area.rows[sign.y]![sign.x]).toBe('n')
    }
  })

  it('can be walked through the vale: up the ledges to the quarry, the boulder before the tree, Watch Hill, the rock', () => {
    const vale = AREAS.vale()
    const start: [number, number] = [19, 50]
    const first = reach(vale, start)
    // The quarry's bombs, up the ledges; the boomerang on top of Watch Hill; the stumps' heart piece; the field.
    expect(has(first, 6, 11)).toBe(true)
    expect(has(first, 3, 34)).toBe(true)
    expect(has(first, 57, 30)).toBe(true)
    expect(has(first, 56, 46)).toBe(true)
    expect(has(first, 59, 56)).toBe(true)
    // Not the door in the great tree, nor inside the cracked rock, nor the island.
    expect(has(first, 48, 9)).toBe(false)
    expect(has(first, 52, 20)).toBe(false)
    expect(has(first, 33, 25)).toBe(false)
    const blown = reach(vale, start, ['O', 'w'])
    expect(has(blown, 48, 9)).toBe(true)
    expect(has(blown, 52, 21)).toBe(true)
    // The Highlands are a cliff all round but for the ledges.
    expect(vale.level[25]![16]! - vale.level[25]![17]!).toBeLessThan(1.35)
    expect(vale.level[30]![16]! - vale.level[30]![17]!).toBeGreaterThan(5)
  })

  it('has no corner of the vale one can drop into and not climb out of again', () => {
    const vale = AREAS.vale()
    const start: [number, number] = [19, 50]
    const open = ['O', 'w']
    const home = reachBack(vale, start, open)
    const traps = [...reach(vale, start, open)].filter(key => !home.has(key))
    expect(traps).toEqual([])
  })

  it('can be walked through the Hollow: each lock opens the way to what opens the next', () => {
    const hollow = AREAS.hollow()
    const start: [number, number] = [17, 32]
    // At first: the small key's chest over the pit, the block, the plate.
    const first = reach(hollow, start)
    expect(has(first, 2, 27)).toBe(true)
    expect(has(first, 26, 30)).toBe(true)
    expect(has(first, 29, 16)).toBe(false)
    expect(has(first, 14, 35)).toBe(false)
    // The plate opens the slingshot room; the key, the great hall with its eye.
    const second = reach(hollow, start, ['2', 'k'])
    expect(has(second, 29, 16)).toBe(true)
    expect(has(second, 17, 20)).toBe(true)
    expect(has(second, 5, 16)).toBe(false)
    // The eye opens the big key's room, over its pit; the big key, the den.
    const third = reach(hollow, start, ['2', 'k', '3', 'K'])
    expect(has(third, 5, 16)).toBe(true)
    expect(has(third, 17, 5)).toBe(true)
    // A bomb opens the nook behind the entry hall.
    expect(has(reach(hollow, start, ['w']), 14, 35)).toBe(true)
  })

  it('gives the sword when Rook talks to the elder, and the kid lets Rook out only then', () => {
    const w = v.newWorld('S', 'medium')
    place(w, 25, 46, Math.PI)
    walk(w, 60)
    expect(w.hero.z).toBeGreaterThan(45.5 * TILE)
    expect(w.bubble?.key).toBe('kid.stop')
    place(w, 23, 49, Math.PI)
    walk(w, 20)
    run(w, 1, { ...idle, sword: true })
    expect(w.p.sword).toBe(true)
    expect(w.bubble?.key).toBe('elder.give')
    run(w, 90)
    place(w, 25, 46, Math.PI)
    walk(w, 60)
    expect(w.hero.z).toBeLessThan(45 * TILE)
  })

  it('breaks from a walk into a run, and comes to a stop not at once', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), sword: true })
    w.foes = []
    place(w, 30, 33, Math.PI)
    walk(w, 6)
    const early = Math.hypot(w.hero.vx, w.hero.vz)
    expect(early).toBeGreaterThan(2)
    expect(early).toBeLessThanOrEqual(v.WALK + 0.5)
    walk(w, 50)
    expect(Math.hypot(w.hero.vx, w.hero.vz)).toBeGreaterThan(v.WALK + 2)
    expect(w.hero.run).toBe(1)
    run(w, 2)
    expect(Math.hypot(w.hero.vx, w.hero.vz)).toBeGreaterThan(3)
    run(w, 30)
    expect(Math.hypot(w.hero.vx, w.hero.vz)).toBeLessThan(0.1)
    expect(w.hero.run).toBe(0)
  })

  it('walks onto a bridge without a jump, and right up to a lone tree, but not through a fence', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), sword: true })
    w.foes = []
    // From the street up onto the bridge's deck.
    place(w, 25, 43, Math.PI)
    walk(w, 90)
    expect(w.hero.z).toBeLessThan(40.5 * TILE)
    expect(w.hero.y).toBeCloseTo(0.3, 1)
    expect(w.hero.ground).toBe(true)
    // Beside the lone tree in the meadow: in the way only at its trunk.
    const [tx, tz] = treeSpot(30, 33)
    expect(w.area.rows[33]![30]).toBe('#')
    w.hero.x = tx + 1.7
    w.hero.z = tz
    w.hero.y = v.groundAt(w, w.hero.x, w.hero.z)
    run(w, 5)
    expect(Math.hypot(w.hero.x - tx, w.hero.z - tz)).toBeLessThan(1.8)
    // The village fence still holds, its rails as much as its posts.
    place(w, 20, 46, Math.PI)
    walk(w, 60)
    expect(w.hero.z).toBeGreaterThan(45.5 * TILE)
  })

  it('jumps up a ledge a step high, but not up the cliff beside it', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), sword: true })
    w.foes = []
    // Walking at the first ledge does not climb it.
    place(w, 21, 25, -Math.PI / 2)
    const foot = levelAt(w)
    walk(w, 60)
    expect(Math.abs(levelAt(w) - foot)).toBeLessThan(0.5)
    expect(w.hero.x).toBeGreaterThan(20.5 * TILE)
    // Jumping while walking does.
    place(w, 21, 25, -Math.PI / 2)
    for (let i = 0; i < 70; i++) v.step(w, { ...idle, y: -1, jump: i === 12 })
    expect(levelAt(w) - foot).toBeGreaterThanOrEqual(1.2)
    // The cliff of the Highlands, 6.5 m, is too high for any jump.
    place(w, 17, 32, -Math.PI / 2)
    const below = levelAt(w)
    for (let i = 0; i < 90; i++) v.step(w, { ...idle, y: -1, jump: i % 30 === 5 })
    expect(levelAt(w) - below).toBeLessThan(1)
    // And all the way up the ledges.
    place(w, 21, 25, -Math.PI / 2)
    for (let i = 0; i < 240; i++) v.step(w, { ...idle, y: -1, jump: i % 30 === 10 })
    expect(levelAt(w) - foot).toBeGreaterThan(5.5)
    // Off Watch Hill onto the shore under it, and back up by the step.
    place(w, 57, 39, Math.PI)
    for (let i = 0; i < 120; i++) v.step(w, { ...idle, y: -1, jump: i % 30 === 5 })
    expect(levelAt(w)).toBeGreaterThan(2)
    expect(w.hero.z).toBeLessThan(39 * TILE)
  })

  it('falls into a pit walking, half a heart the poorer, and clears it rolling into a jump', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), area: 'hollow', sword: true })
    w.foes = []
    w.room = 'west'
    place(w, 8, 29, -Math.PI / 2)
    const hp = w.p.hp
    for (let i = 0; i < 200 && w.p.hp === hp; i++) walk(w, 1)
    expect(w.p.hp).toBe(hp - 1)
    expect(w.hero.x).toBeGreaterThan(7 * TILE)
    // A roll and, during it, a jump: over.
    place(w, 7, 29, -Math.PI / 2)
    run(w, 1, { ...idle, y: -1, roll: true })
    run(w, 6, { ...idle, y: -1 })
    run(w, 1, { ...idle, y: -1, jump: true })
    run(w, 60, { ...idle, y: -1 })
    expect(w.hero.x).toBeLessThan(6 * TILE)
    expect(w.p.hp).toBe(hp - 1)
    expect(w.hero.ground).toBe(true)
  })

  it('blows up the boulder before the great tree with a bomb, and goes into the Hollow and out again', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), sword: true, bombBag: true, bombs: 3, item: 'bombs' })
    w.foes = []
    place(w, 48, 12, Math.PI)
    walk(w, 60)
    expect(v.tileAt(w, 48.5 * TILE, 10.5 * TILE)).toBe('O')
    // A tap throws it at the boulder, against which it drops.
    run(w, 1, { ...idle, item: true })
    run(w, 1)
    expect(w.bombs.length).toBe(1)
    run(w, 40, { ...idle, y: 1 })
    run(w, 120)
    expect(w.p.bombs).toBe(2)
    expect(w.p.done).toContain('blast@vale,48,10')
    expect(w.p.done).toContain('blast@vale,49,10')
    place(w, 48, 12, Math.PI)
    walk(w, 130)
    expect(w.area.id).toBe('hollow')
    // Out again, and the boulder stays gone.
    place(w, 17, 33, 0)
    run(w, 30, { ...idle, y: -1 })
    expect(w.area.id).toBe('vale')
    expect(v.tileAt(w, 48.5 * TILE, 10.5 * TILE)).toBe('.')
  })

  it('dazes a foe with the boomerang, which comes back with what it touched', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), sword: true, rang: true, item: 'rang' })
    w.foes = []
    place(w, 26, 33, Math.PI)
    w.pickups = [{ x: w.hero.x, z: w.hero.z - 8, y: w.hero.y + 0.8, vy: 0, kind: 'ember', age: 1 }]
    // A tap: aimed straight ahead, thrown when let go.
    run(w, 1, { ...idle, item: true })
    run(w, 1)
    expect(w.rang).toBeDefined()
    run(w, 90)
    expect(w.rang).toBeUndefined()
    expect(w.p.embers).toBe(1)
    // A blob in its path stands dazed.
    const blob = v.newWorld('S', 'medium').foes.find(foe => foe.kind === 'blob')!
    blob.x = w.hero.x
    blob.z = w.hero.z - 6
    blob.g = v.groundAt(w, blob.x, blob.z)
    w.foes = [blob]
    run(w, 1, { ...idle, item: true })
    run(w, 20)
    expect(blob.stun).toBeGreaterThan(0)
  })

  it('aims the slingshot by hand with nothing locked on, and shoots only when let go', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), sword: true, sling: true, seeds: 5, item: 'sling' })
    w.foes = []
    place(w, 26, 33, Math.PI)
    // Pressed and held: aiming, nothing shot yet, Rook stands.
    run(w, 1, { ...idle, item: true, itemHeld: true })
    expect(w.aim).toBeDefined()
    run(w, 30, { ...idle, itemHeld: true, x: 1, y: -1 })
    expect(w.shots.length).toBe(0)
    expect(w.p.seeds).toBe(5)
    expect(Math.hypot(w.hero.vx, w.hero.vz)).toBe(0)
    // The stick swung the aim (to the right of where Rook faced) and up.
    expect(w.aim!.yaw).toBeLessThan(Math.PI - 0.5)
    expect(w.aim!.pitch).toBeGreaterThan(0.4)
    expect(v.aimPath(w)!.points.length).toBeGreaterThan(3)
    const yaw = w.aim!.yaw
    const pitch = w.aim!.pitch
    // Let go: one seed flies along the aim.
    run(w, 1)
    expect(w.aim).toBeUndefined()
    expect(w.p.seeds).toBe(4)
    const shot = w.shots[0]!
    expect(Math.atan2(shot.vx, shot.vz)).toBeCloseTo(yaw, 3)
    expect(Math.atan2(shot.vy, Math.hypot(shot.vx, shot.vz))).toBeCloseTo(pitch, 3)
    // A roll breaks off the aim without shooting.
    run(w, 1, { ...idle, item: true, itemHeld: true })
    run(w, 1, { ...idle, itemHeld: true, roll: true, y: -1 })
    expect(w.aim).toBeUndefined()
    expect(w.p.seeds).toBe(4)
    // Locked on, F shoots at once.
    run(w, 40)
    const blob = v.newWorld('S', 'medium').foes.find(foe => foe.kind === 'blob')!
    blob.x = w.hero.x + 6
    blob.z = w.hero.z
    blob.g = v.groundAt(w, blob.x, blob.z)
    w.foes = [blob]
    run(w, 1, { ...idle, lock: true })
    expect(w.lock).toBe(blob.id)
    run(w, 1, { ...idle, item: true, itemHeld: true })
    expect(w.aim).toBeUndefined()
    expect(w.p.seeds).toBe(3)
  })

  it('throws a bomb along the aim, farther aimed higher, and lobs it onto a foe locked on', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), sword: true, bombBag: true, bombs: 5, item: 'bombs' })
    w.foes = []
    place(w, 25, 37, Math.PI)
    const thrown = (frames: number) => {
      place(w, 25, 37, Math.PI)
      w.bombs = []
      run(w, 1, { ...idle, item: true, itemHeld: true })
      expect(w.aim).toBeDefined()
      run(w, frames, { ...idle, itemHeld: true, y: frames ? -1 : 0 })
      const path = v.aimPath(w)!
      run(w, 1)
      const bomb = w.bombs[0]!
      run(w, 60)
      // It comes down where the arc showed, ahead of Rook (north is less z).
      expect(Math.hypot(bomb.x - path.end[0], bomb.z - path.end[2])).toBeLessThan(1)
      return w.hero.z - bomb.z
    }
    const near = thrown(0)
    expect(near).toBeGreaterThan(4)
    const far = thrown(15)
    expect(far).toBeGreaterThan(near + 1)
    // Locked on a blob 9 m off: the bomb falls by it.
    place(w, 25, 37, Math.PI)
    w.bombs = []
    const blob = v.newWorld('S', 'medium').foes.find(foe => foe.kind === 'blob')!
    blob.x = w.hero.x + 9
    blob.z = w.hero.z
    blob.g = v.groundAt(w, blob.x, blob.z)
    blob.stun = 5
    w.foes = [blob]
    run(w, 1, { ...idle, lock: true })
    run(w, 1, { ...idle, item: true, itemHeld: true })
    expect(w.aim).toBeUndefined()
    const bomb = w.bombs[0]!
    run(w, 50)
    expect(Math.hypot(bomb.x - blob.x, bomb.z - blob.z)).toBeLessThan(2.5)
  })

  it('makes a heart of four heart pieces, kept when saved', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), sword: true })
    w.foes = []
    const max = w.p.max
    // The one on the stumps, then three more.
    place(w, 56, 46, 0)
    w.hero.y = v.groundAt(w, w.hero.x, w.hero.z)
    run(w, 30)
    expect(w.p.pieces).toBe(1)
    expect(w.p.done).toContain('piece:stumps')
    expect(w.pickups.some(pickup => pickup.kind === 'piece' && pickup.id === 'stumps')).toBe(false)
    for (const id of ['a', 'b', 'c']) {
      w.pickups.push({ x: w.hero.x, z: w.hero.z, y: w.hero.y + 0.8, vy: 0, kind: 'piece', age: 1, id })
      run(w, 2)
    }
    expect(w.p.pieces).toBe(4)
    expect(w.p.max).toBe(max + 2)
    const again = v.newWorld('S', 'medium', JSON.parse(JSON.stringify(w.p)))
    expect(again.pickups.some(pickup => pickup.id === 'stumps')).toBe(false)
    expect(again.pickups.some(pickup => pickup.id === 'island')).toBe(true)
  })

  it('starts afresh from a save of the old, flat vale', () => {
    const old = { ...v.newProgress(), v: undefined, x: 11.5 * TILE, z: 33.5 * TILE, sword: true } as unknown as v.Progress
    const w = v.newWorld('S', 'medium', old)
    expect(w.p.sword).toBe(false)
    expect(w.hero.x).toBe(v.START.x)
  })

  it('opens a chest, spends the key on the locked door, and keeps both when saved', () => {
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), area: 'hollow', sword: true, x: 17.5 * TILE, z: 32.5 * TILE })
    w.foes = []
    place(w, 2, 27, Math.PI)
    walk(w, 20)
    run(w, 1, { ...idle, sword: true })
    expect(w.p.keys).toBe(1)
    run(w, 90)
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
    const w = v.newWorld('S', 'medium', { ...v.newProgress(), area: 'hollow', sword: true, sling: true, seeds: 5, item: 'sling' })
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
    place(w, 3, 32, Math.PI)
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
      const w = v.newWorld('S', level, { ...v.newProgress(), area: 'hollow', sword: true, sling: true, seeds: 40, item: 'sling', hp: 40, max: 40, x: 17.5 * TILE, z: 10.5 * TILE, face: Math.PI })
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
