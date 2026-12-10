import { describe, expect, it } from 'vitest'
import { ending, fromFen, key, legalMoves, play, start, type Position } from '@/games/chess/logic'

function perft(position: Position, depth: number): number {
  if (!depth) return 1
  return legalMoves(position).reduce((sum, move) => sum + perft(play(position, move), depth - 1), 0)
}

describe('Chess rules', () => {
  it('counts the known numbers of move sequences from the start', () => {
    expect([1, 2, 3].map((depth) => perft(start(), depth))).toEqual([20, 400, 8902])
  })

  it('counts them for a position full of castling, en passant and promotion (Kiwipete)', () => {
    const kiwipete = fromFen('r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1')
    expect([1, 2, 3].map((depth) => perft(kiwipete, depth))).toEqual([48, 2039, 97862])
  })

  it('counts them for endgame pins and promotions (positions 3 and 4)', () => {
    expect([1, 2, 3, 4].map((depth) => perft(fromFen('8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'), depth))).toEqual([14, 191, 2812, 43238])
    expect([1, 2, 3].map((depth) => perft(fromFen('r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1'), depth))).toEqual([6, 264, 9467])
  })

  it('tells mate, stalemate, too little material and repetition', () => {
    expect(ending(fromFen('7k/6Q1/6K1/8/8/8/8/8 b - - 0 1'), new Map())).toEqual({ kind: 'mate', winner: 1 })
    expect(ending(fromFen('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'), new Map())).toEqual({ kind: 'stalemate' })
    expect(ending(fromFen('7k/8/6K1/8/8/8/8/5B2 b - - 0 1'), new Map())).toEqual({ kind: 'material' })
    const position = start()
    expect(ending(position, new Map([[key(position), 3]]))).toEqual({ kind: 'repetition' })
  })
})
