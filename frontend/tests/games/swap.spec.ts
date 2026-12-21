import { describe, expect, it } from 'vitest'
import * as sw from '@/games/swap/logic'
import type { Level } from '@/games/registry'

const board = (rows: string[]): sw.Board => {
  let id = 1
  return rows.map(row => [...row].map(letter => (letter === '.' ? null : letter === '*' ? { id: id++, color: -1, special: 'bomb' as const } : { id: id++, color: Number(letter) })))
}
const colors = (game: sw.Game) => game.board.map(row => row.map(sweet => (sweet ? (sweet.color < 0 ? '*' : String(sweet.color)) : '.')).join(''))

/** A plain player: of the moves there are, the one that clears most at once (the first such). */
function autoplay(seed: string, level: Level) {
  const game = sw.newGame(seed, level)
  while (!game.over) {
    let best: [sw.Cell, sw.Cell] | undefined
    let most = -1
    for (let y = 0; y < sw.SIZE; y++) for (let x = 0; x < sw.SIZE; x++) for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
      const a = { x, y }
      const b = { x: x + dx, y: y + dy }
      if (b.x >= sw.SIZE || b.y >= sw.SIZE || !sw.canSwap(game.board, a, b)) continue
      const trial = structuredClone({ ...game, rng: undefined }) as unknown as sw.Game
      trial.rng = { int: () => 0 } as unknown as sw.Game['rng']
      sw.swap(trial, a, b)
      const gained = sw.resolve(trial, 1, [a, b])?.points ?? 0
      if (gained > most) [best, most] = [[a, b], gained]
    }
    expect(sw.playMove(game, best![0], best![1])).toBe(true)
  }
  return game
}

describe('Bonbon Swap', () => {
  it('deals a board with no line standing and a move to make, the same for the same seed', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const game = sw.newGame('ABC', level)
      expect(sw.hasMatch(game.board)).toBe(false)
      expect(sw.findMove(game.board)).toBeDefined()
      expect(colors(sw.newGame('ABC', level))).toEqual(colors(game))
      expect(new Set(game.board.flat().map(sweet => sweet!.color)).size).toBe(sw.RULES[level].colors)
    }
  })

  it('refuses a swap that makes no line, and uses no move for it', () => {
    const game = sw.newGame('X', 'medium')
    game.board = board(['01010101', '23232323', '01010101', '23232323', '01010101', '23232323', '01010101', '23232323'])
    expect(sw.swap(game, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(false)
    expect(game.moves).toBe(sw.RULES.medium.moves)
  })

  it('makes a striped sweet of four, wrapped of an L, a bomb of five, and they clear what they reach', () => {
    const game = sw.newGame('X', 'medium')
    game.board = board(['11012345', '23150123', '34501234', '45012345', '50123450', '01234501', '12345012', '23450123'])
    expect(sw.swap(game, { x: 2, y: 1 }, { x: 2, y: 0 })).toEqual({})
    const step = sw.resolve(game, 1, [{ x: 2, y: 1 }, { x: 2, y: 0 }])!
    expect(step.cleared.length).toBe(4)
    expect(step.made[0]!.piece.special).toBe('col')
    expect(game.board[0]![2]!.special).toBe('col')

    const five = sw.newGame('X', 'medium')
    five.board = board(['22322145', '45254312', '01234501', '12345012', '23450123', '34501234', '45012345', '50123450'])
    expect(sw.swap(five, { x: 2, y: 1 }, { x: 2, y: 0 })).toEqual({})
    expect(sw.resolve(five, 1, [{ x: 2, y: 1 }, { x: 2, y: 0 }])!.made[0]!.piece.special).toBe('bomb')

    const ell = sw.newGame('X', 'medium')
    ell.board = board(['33435012', '45312345', '01334501', '12045012', '23450123', '34501234', '45012345', '50123450'])
    expect(sw.swap(ell, { x: 3, y: 0 }, { x: 2, y: 0 })).toEqual({})
    expect(sw.resolve(ell, 1, [{ x: 2, y: 0 }])!.made[0]!.piece.special).toBe('wrap')

    const striped = sw.newGame('X', 'medium')
    striped.board = board(['01234501', '12345012', '23450123', '34501234', '45012345', '50123450', '01234501', '12345012'])
    striped.board[3]![3] = { id: 999, color: 0, special: 'row' }
    striped.board[3]![2] = { id: 998, color: 0 }
    striped.board[3]![4] = { id: 997, color: 0 }
    const step2 = sw.resolve(striped)!
    expect(step2.blasts.map(blast => blast.special)).toContain('row')
    expect(step2.cleared.filter(({ cell }) => cell.y === 3).length).toBe(sw.SIZE)
  })

  it('a bomb swapped with a sweet clears all of its colour', () => {
    const game = sw.newGame('X', 'medium')
    game.board = board(['*1234501', '12345012', '23450123', '34501234', '45012345', '50123450', '01234501', '12345012'])
    const ones = game.board.flat().filter(sweet => sweet!.color === 1).length
    const done = sw.swap(game, { x: 0, y: 0 }, { x: 1, y: 0 })
    expect(done && done.combo!.cleared.length).toBe(ones + 1)
    expect(game.board.flat().filter(sweet => sweet?.color === 1).length).toBe(0)
  })

  it('fills the gaps from above, and new sweets drop in from the top', () => {
    const game = sw.newGame('X', 'medium')
    game.board[7]![0] = null
    game.board[5]![0] = null
    const above = game.board[6]![0]!
    const falls = sw.collapse(game)
    expect(game.board[7]![0]).toBe(above)
    expect(game.board.flat().every(Boolean)).toBe(true)
    expect(falls.filter(fall => fall.from < 0).length).toBe(2)
  })

  it('can be won by a plain player on easy, and ends once the moves are used', () => {
    const scores = (['easy', 'medium', 'hard'] as const).map(level => ['S1', 'S2', 'S3', 'S4'].map(seed => autoplay(seed, level)))
    console.log(scores.map(games => games.map(game => `${game.over}:${game.score}`).join(' ')).join('\n'))
    for (const games of scores) for (const game of games) expect(game.moves).toBe(0)
    expect(scores[0]!.filter(game => game.over === 'WON').length).toBeGreaterThan(1)
    expect(scores[2]!.filter(game => game.over === 'LOST').length).toBeGreaterThan(0)
  })
})
