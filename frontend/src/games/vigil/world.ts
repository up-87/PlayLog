/**
 * Night Vigil's keep, built by hand: four stages of two sections each, the second ending in the
 * stage's master. Sections are drawn here with a few strokes (floors, stairs, candles) rather than
 * typed tile by tile, so that every stair meets its floor.
 *
 * # stone  / stair up to the right  \ stair up to the left  x the way on
 * Candles, whipped: c a small heart  G a big heart  $ a money bag  M a roast (health)
 * K dagger  A axe  V holy water  W a longer whip.
 * Foes: 1 where the dead rise  2 bat  3 skeleton  4 armour  5 where wisps come from  Y the master.
 */
export const VIEW_ROWS = 10
export type BossKind = 'bat' | 'colossus' | 'reaper' | 'duke'
export type Section = { tiles: string[]; start: { col: number; row: number }; boss?: BossKind; arena?: number }
export type Stage = { key: 'gate' | 'bones' | 'clock' | 'throne'; sections: Section[] }

class Grid {
  cells: string[][]
  width: number
  height: number
  constructor(width: number, height: number) {
    this.width = width
    this.height = height
    this.cells = Array.from({ length: height }, () => Array.from({ length: width }, () => '.'))
  }
  rect(c0: number, r0: number, c1: number, r1: number, char = '#') {
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.set(c, r, char)
    return this
  }
  set(c: number, r: number, char: string) {
    if (r < 0 || r >= this.height || c < 0 || c >= this.width) throw new Error(`off the grid at ${c},${r}`)
    this.cells[r]![c] = char
    return this
  }
  /** A stair up to the right, its lowest step at [c], [r] (standing on the floor below it). */
  up(c: number, r: number, steps: number) {
    for (let i = 0; i < steps; i++) this.set(c + i, r - i, '/')
    return this
  }
  /** A stair up to the left, its lowest step at [c], [r]. */
  down(c: number, r: number, steps: number) {
    for (let i = 0; i < steps; i++) this.set(c - i, r - i, '\\')
    return this
  }
  marks(list: [number, number, string][]) {
    for (const [c, r, char] of list) this.set(c, r, char)
    return this
  }
  done() {
    return this.cells.map(row => row.join(''))
  }
}

function courtyard(): Section {
  const g = new Grid(64, 10)
  g.rect(0, 9, 63, 9).rect(36, 9, 37, 9, '.')
  g.rect(27, 6, 30, 6).rect(50, 6, 53, 6)
  g.marks([[6, 7, 'c'], [16, 7, 'G'], [23, 7, 'c'], [29, 4, 'K'], [44, 7, 'W'], [52, 4, '$'], [58, 7, 'c']])
  g.marks([[11, 8, '1'], [46, 8, '1'], [63, 6, 'x'], [63, 7, 'x'], [63, 8, 'x']])
  return { tiles: g.done(), start: { col: 2, row: 9 } }
}

function entranceHall(): Section {
  const g = new Grid(48, 10)
  g.rect(0, 0, 47, 0).rect(0, 9, 47, 9).rect(47, 0, 47, 9).rect(0, 0, 0, 5)
  g.rect(12, 5, 24, 5).up(8, 8, 4).down(28, 8, 4)
  g.marks([[5, 7, 'c'], [15, 3, 'c'], [21, 3, 'V'], [18, 7, 'c'], [31, 7, 'G'], [35, 7, 'c']])
  g.marks([[18, 1, '2'], [30, 1, '2'], [40, 2, 'Y']])
  return { tiles: g.done(), start: { col: 2, row: 9 }, boss: 'bat', arena: 32 }
}

function crypt(): Section {
  const g = new Grid(64, 10)
  g.rect(0, 0, 63, 0).rect(0, 5, 15, 9).rect(16, 9, 51, 9).rect(31, 9, 32, 9, '.').rect(52, 5, 63, 9)
  g.down(19, 8, 4).up(48, 8, 4)
  g.marks([[4, 3, 'c'], [12, 3, 'A'], [22, 7, 'c'], [28, 7, 'G'], [36, 7, '$'], [44, 7, 'c'], [56, 3, 'M']])
  g.marks([[10, 1, '2'], [24, 8, '3'], [40, 8, '3'], [34, 4, '5'], [63, 2, 'x'], [63, 3, 'x'], [63, 4, 'x']])
  return { tiles: g.done(), start: { col: 2, row: 5 } }
}

function ossuary(): Section {
  const g = new Grid(48, 10)
  g.rect(0, 0, 47, 0).rect(0, 9, 47, 9).rect(47, 0, 47, 9)
  g.rect(8, 6, 11, 6).rect(18, 5, 21, 5)
  g.marks([[5, 7, 'c'], [10, 4, 'G'], [20, 3, 'c'], [28, 7, 'W'], [35, 7, 'c']])
  g.marks([[14, 8, '3'], [26, 8, '4'], [41, 6, 'Y']])
  return { tiles: g.done(), start: { col: 2, row: 9 }, boss: 'colossus', arena: 32 }
}

function clockTower(): Section {
  const g = new Grid(16, 40)
  g.rect(0, 0, 0, 39).rect(15, 0, 15, 39).rect(0, 0, 15, 0).rect(0, 39, 15, 39)
  g.rect(0, 4, 0, 6, 'x')
  // Flights of four steps, turning at each landing.
  g.up(3, 38, 4).rect(7, 35, 12, 35)
  g.down(11, 34, 4).rect(1, 31, 7, 31)
  g.up(3, 30, 4).rect(7, 27, 13, 27)
  g.down(12, 26, 4).rect(1, 23, 8, 23)
  g.up(3, 22, 4).rect(7, 19, 13, 19)
  g.down(12, 18, 4).rect(1, 15, 8, 15)
  g.up(3, 14, 4).rect(7, 11, 13, 11)
  g.down(12, 10, 4).rect(1, 7, 8, 7)
  g.marks([[13, 37, 'c'], [2, 36, 'G'], [11, 29, 'c'], [4, 25, 'V'], [12, 21, 'c'], [4, 17, '$'], [12, 13, 'G'], [4, 5, 'M']])
  g.marks([[8, 26, '5'], [10, 26, '3'], [13, 20, '2'], [8, 12, '5'], [6, 2, '2']])
  return { tiles: g.done(), start: { col: 8, row: 39 } }
}

function clockworks(): Section {
  const g = new Grid(32, 10)
  g.rect(0, 0, 31, 0).rect(0, 9, 31, 9).rect(31, 0, 31, 9)
  g.rect(20, 6, 22, 6).rect(26, 6, 28, 6)
  g.marks([[4, 7, 'c'], [9, 7, 'G'], [13, 7, 'c'], [24, 3, 'Y']])
  return { tiles: g.done(), start: { col: 2, row: 9 }, boss: 'reaper', arena: 16 }
}

function gallery(): Section {
  const g = new Grid(64, 10)
  g.rect(0, 0, 63, 0).rect(0, 9, 63, 9).rect(20, 9, 21, 9, '.').rect(40, 9, 41, 9, '.')
  g.rect(30, 6, 33, 6).rect(50, 5, 58, 5).up(46, 8, 4).down(62, 8, 4)
  g.marks([[4, 7, 'c'], [9, 7, 'G'], [17, 7, 'c'], [24, 7, 'A'], [32, 3, 'G'], [38, 7, 'c'], [53, 3, 'M'], [56, 3, '$']])
  g.marks([[12, 8, '4'], [36, 8, '4'], [26, 8, '3'], [30, 3, '5'], [54, 1, '2'], [63, 6, 'x'], [63, 7, 'x'], [63, 8, 'x']])
  return { tiles: g.done(), start: { col: 2, row: 9 } }
}

function throne(): Section {
  const g = new Grid(32, 10)
  g.rect(0, 0, 31, 0).rect(0, 9, 31, 9).rect(31, 0, 31, 9)
  g.marks([[3, 7, 'G'], [7, 7, 'c'], [11, 7, 'M'], [14, 7, 'G'], [24, 6, 'Y']])
  return { tiles: g.done(), start: { col: 2, row: 9 }, boss: 'duke', arena: 16 }
}

export const STAGES: Stage[] = [
  { key: 'gate', sections: [courtyard(), entranceHall()] },
  { key: 'bones', sections: [crypt(), ossuary()] },
  { key: 'clock', sections: [clockTower(), clockworks()] },
  { key: 'throne', sections: [gallery(), throne()] },
]

/** A stair: its lowest foothold, its highest, and which way it rises. */
export type Stair = { bottom: { x: number; y: number }; top: { x: number; y: number }; rise: 1 | -1 }

/** The stairs of a section, each run of steps found from its tiles. */
export function stairsOf(tiles: string[]): Stair[] {
  const out: Stair[] = []
  const at = (c: number, r: number) => tiles[r]?.[c]
  tiles.forEach((line, r) => [...line].forEach((char, c) => {
    if (char !== '/' && char !== '\\') return
    const rise = char === '/' ? 1 : -1
    // Only from the lowest step of each run.
    if (at(c - rise, r + 1) === char) return
    let top = { c, r }
    while (at(top.c + rise, top.r - 1) === char) top = { c: top.c + rise, r: top.r - 1 }
    out.push({
      rise,
      bottom: { x: rise > 0 ? c * 16 : (c + 1) * 16, y: (r + 1) * 16 },
      top: { x: rise > 0 ? (top.c + 1) * 16 : top.c * 16, y: top.r * 16 },
    })
  }))
  return out
}
