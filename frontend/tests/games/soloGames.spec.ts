import { describe, expect, it } from 'vitest'
import { Random } from '@/games/random'
import * as worm from '@/games/worm/logic'
import * as blocks from '@/games/blocks/logic'
import * as crossing from '@/games/crossing/logic'
import * as mines from '@/games/mines/logic'
import * as pipes from '@/games/pipes/logic'
import * as nonogram from '@/games/nonogram/logic'
import * as solitaire from '@/games/solitaire/logic'

describe('Data Worm', () => {
  it('grows by eating, dies biting itself, and wraps around only on easy', () => {
    const random = new Random('WORM', 'test')
    let game = worm.newWorm('medium', random)
    game = { ...game, food: { x: 7, y: worm.SIZE / 2 } }
    game = worm.step(game, 'right', worm.RULES.medium, random)
    expect(game.score).toBe(worm.PACKET)
    game = worm.step(game, 'right', worm.RULES.medium, random)
    expect(game.body).toHaveLength(4)
    // Turning back is no move: it keeps going.
    expect(worm.step(game, 'left', worm.RULES.medium, random).heading).toBe('right')
    const atEdge = { ...game, body: [{ x: worm.SIZE - 1, y: 3 }, { x: worm.SIZE - 2, y: 3 }], food: { x: 0, y: 0 } }
    expect(worm.step(atEdge, 'right', worm.RULES.medium, random).dead).toBe(true)
    expect(worm.step(atEdge, 'right', worm.RULES.easy, random).body[0]).toEqual({ x: 0, y: 3 })
    const coiled = { ...game, body: [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 6, y: 6 }, { x: 5, y: 6 }, { x: 4, y: 6 }], heading: 'up' as const }
    expect(worm.step(coiled, 'down', worm.RULES.easy, random).dead).toBe(false)
    expect(worm.step({ ...coiled, heading: 'left' }, 'down', worm.RULES.easy, random).dead).toBe(true)
  })
})

describe('Block Drop', () => {
  it('turns, drops, clears a full row and scores it', () => {
    let well = blocks.emptyWell()
    const bottom = blocks.HEIGHT + blocks.HIDDEN - 1
    well[bottom] = well[bottom]!.map((_, x) => (x < 6 ? 'G' : null))
    const piece = blocks.dropped(well, { shape: 'I', turn: 0, x: 6, y: 0 })
    const result = blocks.lock(well, piece)
    expect(result.cleared).toEqual([bottom])
    well = result.well
    expect(well[bottom]!.every((cell) => cell === null)).toBe(true)
    // A turn by a wall steps away from it.
    expect(blocks.turned(blocks.emptyWell(), { shape: 'I', turn: 1, x: -2, y: 5 }, 1)).toBeDefined()
    expect(blocks.cellsOf({ shape: 'T', turn: 4, x: 0, y: 0 })).toEqual(blocks.cellsOf({ shape: 'T', turn: 0, x: 0, y: 0 }))
  })

  it('deals every shape once in each bag of seven', () => {
    const bag = new blocks.Bag(new Random('BAGS'))
    const shapes = Array.from({ length: 14 }, () => bag.next())
    expect([...shapes.slice(0, 7)].sort()).toEqual([...blocks.SHAPES].sort())
    expect([...shapes.slice(7)].sort()).toEqual([...blocks.SHAPES].sort())
  })
})

describe('Packet Crossing', () => {
  it('lays out safe rows at both ends and loses a packet to traffic or the stream', () => {
    const lanes = crossing.layout(0, 'medium', new Random('ROAD'))
    expect(lanes).toHaveLength(crossing.ROWS)
    expect(lanes[0]!.kind).toBe('safe')
    expect(lanes.at(-1)!.kind).toBe('safe')
    const road: crossing.Lane = { kind: 'road', speed: 0, period: crossing.COLS, things: [{ x: 3, length: 2, look: 0 }] }
    expect(crossing.fate(road, 3, 0)).toBe('hit')
    expect(crossing.fate(road, 6, 0)).toBe('ok')
    const stream: crossing.Lane = { ...road, kind: 'stream' }
    expect(crossing.fate(stream, 3, 0)).toBe('ok')
    expect(crossing.fate(stream, 8, 0)).toBe('drowned')
    expect(crossing.fate(stream, -1, 0)).toBe('off')
  })
})

describe('Mine Field', () => {
  it('keeps the first cell and its neighbours free and floods open from a zero', () => {
    const rules = mines.RULES.easy
    const field = mines.layField(rules, 'MINE', 'easy', 0)
    expect(field.mines.filter(Boolean)).toHaveLength(rules.mines)
    expect([0, ...mines.neighbours(rules.cols, rules.rows, 0)].some((cell) => field.mines[cell])).toBe(false)
    const open = new Array(rules.cols * rules.rows).fill(false)
    const opened = mines.flood(field, open, open, 0)
    expect(opened.length).toBeGreaterThan(1)
    expect(opened.some((cell) => field.mines[cell])).toBe(false)
    expect(mines.cleared(field, field.mines.map((mine) => !mine))).toBe(true)
  })
})

describe('Cable Link', () => {
  it.each(['easy', 'medium', 'hard'] as const)('draws a %s network that is not solved yet but solves turned back', (level) => {
    const puzzle = pipes.makePuzzle('NETS', level)
    expect(pipes.solved(puzzle.size, puzzle.server, puzzle.solution)).toBe(true)
    expect(pipes.solved(puzzle.size, puzzle.server, puzzle.solution.map((ends, cell) => pipes.rotate(ends, puzzle.turns[cell]!)))).toBe(false)
    expect(puzzle.solution.every((ends) => ends > 0)).toBe(true)
  })
})

describe('Pixel Logic', () => {
  it('reads runs, solves lines and makes pictures that solve by logic', () => {
    expect(nonogram.runs([true, true, false, true, false, true, true, true])).toEqual([2, 1, 3])
    expect(nonogram.solveLine([3], [-1, -1, -1, -1])).toEqual([-1, 1, 1, -1])
    expect(nonogram.solveLine([4], [-1, -1, -1, -1])).toEqual([1, 1, 1, 1])
    expect(nonogram.solveLine([1, 1], [-1, -1, -1])).toEqual([1, 0, 1])
    expect(nonogram.solveLine([2], [1, 1, 1])).toBeUndefined()
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const { size, picture, clues } = nonogram.makePicture(`PIX${level}`, level)
      expect(nonogram.solvable(clues, size)).toBe(true)
      expect(nonogram.matches(picture, clues, size)).toBe(true)
    }
  })
})

describe('Patience', () => {
  it('deals Klondike, FreeCell and Spider in full', () => {
    const klondike = solitaire.deal('klondike', 'easy', 'CARD')
    expect(klondike.columns.map((column) => column.length)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(klondike.stock).toHaveLength(24)
    expect(klondike.columns.every((column) => column.at(-1)!.up && column.slice(0, -1).every((card) => !card.up))).toBe(true)
    const freecell = solitaire.deal('freecell', 'hard', 'CARD')
    expect(freecell.columns.flat()).toHaveLength(52)
    expect(freecell.cells).toHaveLength(3)
    const spider = solitaire.deal('spider', 'medium', 'CARD')
    expect(spider.columns.flat()).toHaveLength(54)
    expect(spider.stock).toHaveLength(50)
    expect(new Set([...spider.columns.flat(), ...spider.stock].map((card) => card.suit)).size).toBe(2)
  })

  it('builds down in alternating colours, aces first on the foundations, and only kings into an empty Klondike column', () => {
    const card = (suit: solitaire.Suit, rank: number, id: number): solitaire.Card => ({ id, suit, rank, up: true })
    const game: solitaire.Game = { ...solitaire.deal('klondike', 'easy', 'X'), columns: [[card('S', 8, 1)], [card('H', 7, 2)], [card('C', 7, 3)], [], [card('D', 1, 4)], [card('H', 12, 5)], [card('S', 13, 6)]] }
    expect(solitaire.move(game, 'col1', 0, 'col0')).toBeDefined()
    expect(solitaire.move(game, 'col2', 0, 'col0')).toBeUndefined()
    expect(solitaire.move(game, 'col4', 0, 'found0')?.foundations[0]).toHaveLength(1)
    expect(solitaire.move(game, 'col5', 0, 'col3')).toBeUndefined()
    expect(solitaire.move(game, 'col6', 0, 'col3')).toBeDefined()
    expect(solitaire.autoTarget(game, 'col4', 0)).toMatch(/^found/)
  })

  it('lifts a finished Spider run off the table', () => {
    const run = Array.from({ length: 13 }, (_, n) => ({ id: n, suit: 'S' as const, rank: 13 - n, up: true }))
    const game: solitaire.Game = { ...solitaire.deal('spider', 'easy', 'X'), columns: [run.slice(0, 12), [run[12]!], ...Array.from({ length: 8 }, (_, n) => [{ id: 100 + n, suit: 'S' as const, rank: 5, up: true }])] }
    const after = solitaire.move(game, 'col1', 0, 'col0')!
    expect(after.done).toBe(1)
    expect(after.columns[0]).toHaveLength(0)
  })
})
