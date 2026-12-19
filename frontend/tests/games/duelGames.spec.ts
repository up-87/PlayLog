import { describe, expect, it } from 'vitest'
import { Random } from '@/games/random'
import * as reversi from '@/games/reversi/logic'
import * as checkers from '@/games/checkers/logic'
import * as mill from '@/games/mill/logic'
import { CARD_GAMES } from '@/games/cards/games'
import { cryptoRng } from '@/games/cards/engine/card-engine'

const seats = [{ id: 'a', name: 'A', bot: true }, { id: 'b', name: 'B', bot: true }]

/** Plays a whole game at the table, bot against bot, and returns how it ended. */
async function botGame(id: 'reversi' | 'checkers' | 'mill', level: 'easy' | 'medium' = 'easy') {
  const game = CARD_GAMES[id]
  const state = game.setup(seats, {}, { rng: cryptoRng, now: 0 })
  for (let move = 0; move < 600 && !game.ended(state); move++) {
    const seat = game.waiting(state)[0]!
    const action = await game.bot(state, seat, level, cryptoRng)
    expect(game.act(state, seat, action, cryptoRng, 0)).toBeUndefined()
  }
  return game.ended(state)
}

describe('Reversi', () => {
  it('turns the discs shut in, and offers the four opening moves', () => {
    const board = reversi.startBoard()
    expect(reversi.legalMoves(board, 1).sort((a, b) => a - b)).toEqual([19, 26, 37, 44])
    const after = reversi.play(board, 1, 19)
    expect(after[27]).toBe(1)
    expect(reversi.count(after, 1)).toBe(4)
    expect(reversi.nextPlayer(after, 1)).toBe(2)
  })

  it('takes a corner when it can, on medium', () => {
    const board = new Array(64).fill(0)
    board[1] = 2
    board[2] = 1
    board[9] = 2
    board[18] = 1
    expect(reversi.computerMove(board, 1, 'medium', new Random('X'))).toBe(0)
  })

  it('plays to the end at the table', async () => {
    expect(await botGame('reversi', 'medium')).toBeDefined()
  })
})

describe('Checkers', () => {
  it('makes jumping a must and jumps on as far as it goes', () => {
    const board = new Array(64).fill(0)
    board[45] = 1
    board[36] = 2
    board[20] = 2
    board[47] = 1
    const moves = checkers.legalMoves(board, 1)
    expect(moves).toHaveLength(1)
    expect(moves[0]).toMatchObject({ from: 45, path: [27, 13], captures: [36, 20] })
    expect(checkers.play(board, moves[0]!)[13]).toBe(1)
  })

  it('crowns a man on the far row', () => {
    const board = new Array(64).fill(0)
    board[10] = 1
    const move = checkers.legalMoves(board, 1).find((each) => each.path[0] === 1)!
    expect(checkers.play(board, move)[1]).toBe(3)
  })

  it('plays to the end at the table', async () => {
    expect(await botGame('checkers')).toBeDefined()
  })
})

describe('Mill', () => {
  it('knows its lines and mills', () => {
    expect(mill.MILLS).toHaveLength(16)
    expect(mill.NEIGHBOURS.flat()).toHaveLength(64)
    for (const mill_ of mill.MILLS) {
      const [a, b, c] = mill_.map((point) => mill.COORDS[point]!)
      expect(a![0] === b![0] && b![0] === c![0] || a![1] === b![1] && b![1] === c![1]).toBe(true)
    }
  })

  it('takes a piece when a mill closes, never one in a mill while others are free', () => {
    let position = mill.start()
    for (const to of [0, 8, 1, 9]) position = mill.play(position, { to })
    position = { ...position, board: position.board.map((cell, point) => (point === 16 || point === 17 || point === 18 ? 2 : cell)) }
    const closing = mill.legalMoves(position).filter((move) => move.to === 2)
    expect(closing.map((move) => move.remove).sort((a, b) => a! - b!)).toEqual([8, 9])
  })

  it('lets three pieces jump and ends below three', () => {
    const board = new Array(24).fill(0)
    board[0] = 1
    board[12] = 1
    board[20] = 1
    board[5] = 2
    board[6] = 2
    board[7] = 2
    board[15] = 2
    const position: mill.Position = { board, hand: [0, 0], turn: 1, quiet: 0 }
    expect(mill.phaseOf(position, 1)).toBe('fly')
    expect(mill.legalMoves(position).length).toBeGreaterThan(20)
    expect(mill.outcome({ ...position, board: board.map((cell, point) => (point === 0 ? 0 : cell)) })).toBe(2)
  })

  it('plays to the end at the table', async () => {
    expect(await botGame('mill')).toBeDefined()
  })
})
