import { describe, expect, it } from 'vitest'
import { newGame, step, TILE, type Controls, type Game } from '@/games/kernel/logic'
import { AREAS, KERNEL_SEAL, ROOM_H, ROOM_SPECS, ROOM_W, spot, START, type AreaId, type Item, type Spot } from '@/games/kernel/world'

const SOLID = new Set([...'#TbrRwoNnGKCOLcZFv'])
type Tool = Item | 'chips'

/**
 * Which tiles can be walked to from [from], carrying [tools]: doors count as open (keys are found
 * on the way), gates open (their nodes with a ping), cracks and corrupted chips break with bombs,
 * the seal opens with the chips, and the pointer crosses streams and voids in a straight line to
 * the tile before a port.
 */
function reach(area: AreaId, from: Spot, tools: Tool[]): Set<string> {
  const map = AREAS[area]
  const at = (col: number, row: number) => map.tiles[row]?.[col] ?? '#'
  const roomHasNode = (col: number, row: number) => {
    const cx = Math.floor(col / ROOM_W)
    const cy = Math.floor(row / ROOM_H)
    for (let r = cy * ROOM_H; r < (cy + 1) * ROOM_H; r++) if (map.tiles[r]!.slice(cx * ROOM_W, (cx + 1) * ROOM_W).includes('N')) return true
    return false
  }
  const open = (col: number, row: number) => {
    const char = at(col, row)
    if (char === 'S') return area !== 'over'
    if ('LHD'.includes(char)) return area !== 'over'
    if (char === 'G') return !roomHasNode(col, row) || tools.includes('ping')
    if (char === 'c' || char === 'R') return tools.includes('bombs')
    if (char === 'K') return tools.includes('chips')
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
      if (!tools.includes('pointer')) continue
      for (let d = 1; d <= 7; d++) {
        const col = s.col + dx * d
        const row = s.row + dy * d
        if (Math.floor(col / ROOM_W) !== Math.floor(s.col / ROOM_W) || Math.floor(row / ROOM_H) !== Math.floor(s.row / ROOM_H)) break
        const char = at(col, row)
        if (char === 'o') {
          if (d > 1) queue.push({ col: col - dx, row: row - dy })
          break
        }
        if (SOLID.has(char) && char !== 'w' && char !== 'v') break
      }
    }
  }
  return seen
}

const nextTo = (seen: Set<string>, s: Spot) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => seen.has(`${s.col + dx!},${s.row + dy!}`))
const warpTile = (area: AreaId) => Object.keys(AREAS.over.warps).find(k => AREAS.over.warps[k]!.area === area)!
const entry = (area: AreaId) => AREAS.over.warps[warpTile(area)]!.at
const chestOf = (area: AreaId, treasure: string): Spot => {
  const [col, row] = Object.entries(AREAS[area].chests).find(([, what]) => what === treasure)![0].split(',').map(Number)
  return { col: col!, row: row! }
}
const idle: Controls = { dx: 0, dy: 0, attack: false, item: false, next: false, up: false, down: false }
const press = (g: Game, input: Partial<Controls>) => { step(g, { ...idle, ...input }); step(g, idle) }
/** Presses A until the talking is over (or a choice waits). */
function readAll(g: Game) {
  for (let i = 0; i < 40 && g.phase === 'talk'; i++) press(g, { attack: true })
}
const walkable = (char: string) => !SOLID.has(char) && char !== 'S' && char !== 'E'

describe('Kernel Quest', () => {
  it('has maps of whole rooms, and every room inside its walls is 14 × 9', () => {
    for (const map of Object.values(AREAS)) {
      expect(map.cols % ROOM_W).toBe(0)
      expect(map.rows % ROOM_H).toBe(0)
      expect(map.tiles.length).toBe(map.rows)
      for (const line of map.tiles) expect(line.length, map.id).toBe(map.cols)
    }
    for (const [area, rooms] of Object.entries(ROOM_SPECS)) {
      for (const room of rooms) {
        expect(room.inside.length, `${area} ${room.at}`).toBe(9)
        for (const line of room.inside) expect(line.length, `${area} ${room.at}: ${line}`).toBe(14)
      }
    }
  })

  it('joins the screens of the Grid without walking into a wall', () => {
    const tiles = AREAS.over.tiles
    const free = (col: number, row: number) => walkable(tiles[row]![col]!)
    for (let row = 0; row < AREAS.over.rows; row++) {
      for (let col = ROOM_W - 1; col < AREAS.over.cols - 1; col += ROOM_W) expect(free(col, row), `${col},${row}`).toBe(free(col + 1, row))
    }
    for (let row = ROOM_H - 1; row < AREAS.over.rows - 1; row += ROOM_H) {
      for (let col = 0; col < AREAS.over.cols; col++) expect(free(col, row), `${col},${row}`).toBe(free(col, row + 1))
    }
  })

  it('opens the Grid in order: Cache, Archive, Firewall, Kernel', () => {
    const at = (tools: Tool[]) => reach('over', START, tools)
    expect(at([]).has(warpTile('cache'))).toBe(true)
    expect(at([]).has(warpTile('archive'))).toBe(false)
    expect(at(['ping']).has(warpTile('archive'))).toBe(true)
    expect(at(['ping']).has(warpTile('firewall'))).toBe(false)
    expect(at(['ping', 'bombs']).has(warpTile('firewall'))).toBe(true)
    expect(nextTo(at(['ping', 'bombs']), KERNEL_SEAL)).toBe(false)
    expect(nextTo(at(['ping', 'bombs', 'pointer']), KERNEL_SEAL)).toBe(true)
    expect(at(['ping', 'bombs', 'pointer']).has(warpTile('kernel'))).toBe(false)
    expect(at(['ping', 'bombs', 'pointer', 'chips']).has(warpTile('kernel'))).toBe(true)
  })

  it('reaches every screen of the Grid, and every cache on it with the tools', () => {
    const all = reach('over', START, ['ping', 'bombs', 'pointer', 'chips'])
    for (let cy = 0; cy < 3; cy++) {
      for (let cx = 0; cx < 5; cx++) {
        const any = [...all].some(k => { const [c, r] = k.split(',').map(Number); return Math.floor(c! / ROOM_W) === cx && Math.floor(r! / ROOM_H) === cy })
        expect(any, `screen ${cx},${cy}`).toBe(true)
      }
    }
    for (const k of Object.keys(AREAS.over.chests)) {
      const [col, row] = k.split(',').map(Number)
      expect(nextTo(all, { col: col!, row: row! }), `cache ${k}`).toBe(true)
      expect(nextTo(reach('over', START, []), { col: col!, row: row! }), `cache ${k} is a secret`).toBe(false)
    }
  })

  it('lets each sector be finished with what one has by then', () => {
    const plan: [AreaId, Item[], Item | null][] = [['cache', ['blade'], 'ping'], ['archive', ['blade', 'ping'], 'bombs'], ['firewall', ['blade', 'ping', 'bombs'], 'pointer'], ['kernel', ['blade', 'ping', 'bombs', 'pointer'], null]]
    for (const [area, before, found] of plan) {
      const start = entry(area)
      if (found) expect(nextTo(reach(area, start, before), chestOf(area, found)), `${found} in ${area}`).toBe(true)
      const after = reach(area, start, found ? [...before, found] : before)
      for (const k of Object.keys(AREAS[area].chests)) {
        const [c, r] = k.split(',').map(Number)
        expect(nextTo(after, { col: c!, row: r! }), `cache ${k} in ${area}`).toBe(true)
      }
      const bossRow = AREAS[area].tiles.findIndex(line => line.includes('Y'))
      expect(after.has(`${AREAS[area].tiles[bossRow]!.indexOf('Y')},${bossRow}`), `master of ${area}`).toBe(true)
      if (found) {
        const without = reach(area, start, before)
        expect(without.has(`${AREAS[area].tiles[bossRow]!.indexOf('Y')},${bossRow}`), `${area} needs its tool`).toBe(false)
      }
    }
  })

  it('has as many keys in each sector as locked doors', () => {
    for (const area of ['cache', 'archive', 'firewall', 'kernel'] as const) {
      const keys = Object.values(AREAS[area].chests).filter(what => what === 'key').length
      const tiles = AREAS[area].tiles
      const seen = new Set<string>()
      let locks = 0
      tiles.forEach((line, row) => [...line].forEach((char, col) => {
        if (char !== 'L' || seen.has(`${col},${row}`)) return
        locks++
        const queue = [[col, row]]
        while (queue.length) {
          const [c, r] = queue.pop()!
          if (seen.has(`${c},${r}`) || tiles[r!]?.[c!] !== 'L') continue
          seen.add(`${c},${r}`)
          queue.push([c! + 1, r!], [c! - 1, r!], [c!, r! + 1], [c!, r! - 1])
        }
      }))
      expect(keys, area).toBe(locks)
    }
  })

  it('arrives below the stairs in each sector, and back on the Grid on floor', () => {
    for (const area of ['cache', 'archive', 'firewall', 'kernel'] as const) {
      const at = entry(area)
      expect(walkable(AREAS[area].tiles[at.row]![at.col]!), area).toBe(true)
      expect(AREAS[area].tiles[at.row - 1]![at.col], area).toBe('S')
      const exit = AREAS[area].exit!
      expect(walkable(AREAS.over.tiles[exit.row]![exit.col]!), `exit of ${area}`).toBe(true)
    }
  })

  it('starts with the story, and Sudo hands over the blade', () => {
    const g = newGame('medium')
    expect(g.phase).toBe('talk')
    readAll(g)
    expect(g.phase).toBe('play')
    expect(g.save.items).toEqual([])
    // Stand below Sudo in the booth and talk.
    const below = spot(2, 1, 3, 4)
    g.save.x = below.col * TILE + 8
    g.save.y = below.row * TILE + 8
    g.save.dir = 'up'
    press(g, { attack: true })
    expect(g.phase).toBe('talk')
    expect(g.talk?.speaker).toBe('sudo')
    readAll(g)
    expect(g.save.items).toContain('blade')
    readAll(g)
    expect(g.phase).toBe('play')
  })

  it('will not go down without the blade, and goes down with it', () => {
    const g = newGame('easy')
    readAll(g)
    const way = spot(1, 2, 7, 3)
    g.room = { cx: 1, cy: 2 }
    g.save.x = way.col * TILE + 8
    g.save.y = way.row * TILE + 8 + 10
    for (let i = 0; i < 20 && g.phase === 'play'; i++) step(g, { ...idle, dy: -1 })
    expect(g.phase).toBe('talk')
    expect(g.talk?.lines[0]?.key).toBe('noBlade')
    readAll(g)
    g.save.items.push('blade')
    for (let i = 0; i < 40 && g.phase === 'play'; i++) step(g, { ...idle, dy: -1 })
    for (let i = 0; i < 60 && g.phase === 'fade'; i++) step(g, idle)
    expect(g.save.area).toBe('cache')
  })

  it('brings a chip home and opens the seal with all three', () => {
    const g = newGame('easy')
    readAll(g)
    g.save.items.push('blade', 'ping', 'bombs', 'pointer')
    g.save.chips = ['logic', 'memory']
    // Into the Firewall's master room, the master already deleted.
    g.save.beaten.push('rootkit')
    const middle = spot(2, 0, 8, 6)
    g.save.area = 'firewall'
    ;(g as { phase: string }).phase = 'fade'
    g.fade = 0
    g.fadeTo = { area: 'firewall', x: middle.col * TILE + 8, y: middle.row * TILE + 8 }
    for (let i = 0; i < 60 && g.phase === 'fade'; i++) step(g, idle)
    const chip = g.drops.find(drop => drop.kind === 'chip')!
    expect(chip).toBeDefined()
    g.save.x = chip.x
    g.save.y = chip.y
    step(g, idle)
    expect(g.save.chips).toContain('power')
    readAll(g)
    for (let i = 0; i < 60 && g.phase === 'fade'; i++) step(g, idle)
    expect(g.save.area).toBe('over')
    // Push against the seal.
    const seal = KERNEL_SEAL
    g.room = { cx: 2, cy: 0 }
    g.save.x = seal.col * TILE + 8
    g.save.y = (seal.row + 1) * TILE + 8
    for (let i = 0; i < 40 && g.phase === 'play'; i++) step(g, { ...idle, dy: -1 })
    expect(g.talk?.lines[0]?.key).toBe('seal.open')
    expect(g.tiles[seal.row]![seal.col]).toBe('.')
  })
})
