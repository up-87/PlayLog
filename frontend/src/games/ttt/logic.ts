import type { Random } from '../random'
import type { Level } from '../registry'

/** Tic Tac Toe: three in a row on a 3 × 3 board. Cells hold 0, or 1 (X) or 2 (O); either may start. */
export const LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]] as const

export function winner(board: readonly number[]): { player: number; cells: readonly number[] } | undefined {
  for (const line of LINES) {
    const first = board[line[0]]
    if (first && line.every((cell) => board[cell] === first)) return { player: first, cells: line }
  }
  return undefined
}

export const free = (board: readonly number[]) => board.flatMap((cell, index) => cell ? [] : [index])

/** The game's value for [player] to move: 1 a win, 0 a draw, -1 a loss, with best play by both. */
function value(board: number[], player: number): number {
  const won = winner(board)
  if (won) return won.player === player ? 1 : -1
  const open = free(board)
  if (!open.length) return 0
  let best = -2
  for (const cell of open) {
    board[cell] = player
    best = Math.max(best, -value(board, player === 1 ? 2 : 1))
    board[cell] = 0
    if (best === 1) break
  }
  return best
}

/**
 * The computer's cell for [player]: on easy mostly at random, on medium it takes a win or blocks
 * one, else at random; on hard it plays perfectly, among equal moves by chance.
 */
export function computerMove(board: readonly number[], player: number, level: Level, random: Random): number {
  const open = free(board)
  const rival = player === 1 ? 2 : 1
  const finishing = (who: number) => open.find((cell) => winner(board.map((value, index) => index === cell ? who : value))?.player === who)
  if (level === 'easy') return random.next() < 0.3 ? finishing(player) ?? random.pick(open) : random.pick(open)
  if (level === 'medium') return finishing(player) ?? finishing(rival) ?? random.pick(open)
  const work = [...board]
  let best = -2
  let choices: number[] = []
  for (const cell of open) {
    work[cell] = player
    const result = -value(work, rival)
    work[cell] = 0
    if (result > best) {
      best = result
      choices = [cell]
    } else if (result === best) choices.push(cell)
  }
  return random.pick(choices)
}
