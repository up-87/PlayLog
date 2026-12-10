import { describe, expect, it } from 'vitest'
import { computerMove } from '@/games/chess/ai'
import { fromFen, notation } from '@/games/chess/logic'

describe('Chess computer', () => {
  it('takes a queen left hanging, at every level but the weakest', () => {
    const hanging = fromFen('rnb1kbnr/pppp1ppp/8/4p1q1/4P3/3P4/PPP2PPP/RNBQKBNR w KQkq - 0 1')
    expect(notation(computerMove(hanging, 'medium', 'S'))).toBe('c1g5')
    expect(notation(computerMove(hanging, 'hard', 'S'))).toBe('c1g5')
  })

  it('mates in one when it can', () => {
    const mate = fromFen('6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1')
    expect(notation(computerMove(mate, 'medium', 'S'))).toBe('d1d8')
    expect(notation(computerMove(mate, 'hard', 'S'))).toBe('d1d8')
  })
})
