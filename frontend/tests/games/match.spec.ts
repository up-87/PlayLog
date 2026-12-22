import { describe, expect, it } from 'vitest'
import * as m from '@/games/match/match'
import type { GridState } from '@/games/cards/games/duels'

/** Plays [columns] of Four in a Row in turn from the start of [seed], each by the seat to move. */
function playFour(seed: string, columns: number[]) {
  const moves: m.Move[] = []
  for (const column of columns) {
    const { state } = m.replay('four', seed, ['Ann', 'Bob'], moves)
    const seat = (state as GridState).turn
    const tried = m.tryMove('four', seed, ['Ann', 'Bob'], moves, seat, { move: column })
    if ('problem' in tried) throw new Error(tried.problem)
    moves.push(tried.move)
  }
  return moves
}

describe('games by correspondence', () => {
  it('replays the same game from the same seed and moves, who starts drawn from the seed', () => {
    const moves = playFour('SEED1', [3, 3, 4, 4])
    const a = m.replay('four', 'SEED1', ['Ann', 'Bob'], moves).state as GridState
    const b = m.replay('four', 'SEED1', ['Ann', 'Bob'], moves).state as GridState
    expect(a.board).toEqual(b.board)
    expect(a.board.filter(Boolean)).toHaveLength(4)
    const firsts = new Set(['A1', 'B2', 'C3', 'D4', 'E5', 'F6', 'G7', 'H8'].map(seed => m.firstWaiting('four', seed)[0]))
    expect(firsts).toEqual(new Set([0, 1]))
  })

  it('refuses a move out of turn or against the rules, and says when a move ends the game', () => {
    const seed = 'SEED2'
    const first = m.firstWaiting('four', seed)[0]!
    expect(m.tryMove('four', seed, [null, null], [], 1 - first, { move: 0 })).toEqual({ problem: 'cards.errors.notYourTurn' })
    expect(m.tryMove('four', seed, [null, null], [], first, { move: 9 })).toEqual({ problem: 'cards.errors.notAllowed' })
    const moves = playFour(seed, [0, 1, 0, 1, 0, 1])
    const { state } = m.replay('four', seed, [null, null], moves)
    const winning = m.tryMove('four', seed, [null, null], moves, (state as GridState).turn, { move: 0 })
    expect(winning).toMatchObject({ over: true, winner: first, waiting: [] })
  })

  it('stops at a move the rules would not take, keeping the game as it was before it', () => {
    const moves = playFour('SEED3', [2, 2])
    const bad: m.Move = { seat: moves[0]!.seat, action: { move: 2 }, at: 0 }
    const replayed = m.replay('four', 'SEED3', [null, null], [...moves, moves[0]!, bad, bad])
    expect(replayed.broken).toBe(3)
    expect((replayed.state as GridState).board.filter(Boolean)).toHaveLength(3)
  })

  it('deals every game of two, and Sea Battle waits for both to place their ships', () => {
    for (const game of m.MATCH_GAMES) expect(m.firstWaiting(game, 'ABCD').length, game).toBeGreaterThan(0)
    expect(m.firstWaiting('fleet', 'ABCD')).toEqual([0, 1])
  })

  it('tells how a game ended for the one looking', () => {
    const base: m.Summary = { id: 'x', game: 'chess', status: 'FINISHED', you: 1, opponent: 'Ann', invited: false, yourTurn: false, waiting: [], winner: 1, resigned: null, ply: 9, updatedAt: '' }
    expect(m.outcomeOf(base)).toBe('WON')
    expect(m.outcomeOf({ ...base, winner: 0 })).toBe('LOST')
    expect(m.outcomeOf({ ...base, winner: null })).toBe('DRAW')
    expect(m.outcomeOf({ ...base, status: 'DECLINED' })).toBe('DECLINED')
    expect(m.outcomeOf({ ...base, status: 'ACTIVE' })).toBeUndefined()
  })
})
