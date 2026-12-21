import { describe, expect, it } from 'vitest'
import { COURSE } from '@/games/golf/course'
import * as golf from '@/games/golf/logic'

/** How many tiles each tile is from the cup, walking over open ground. */
function distances(board: golf.Board): number[][] {
  const far = board.tiles.map(row => [...row].map(() => Infinity))
  const cx = Math.floor(board.cup.x / golf.TILE)
  const cy = Math.floor(board.cup.y / golf.TILE)
  far[cy]![cx] = 0
  const queue = [[cx, cy]]
  while (queue.length) {
    const [x, y] = queue.shift()!
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x! + dx!
      const ny = y! + dy!
      const char = board.tiles[ny]?.[nx]
      if (!char || char === '#' || char === ' ' || char === '~' || far[ny]![nx]! <= far[y!]![x!]! + 1) continue
      far[ny]![nx] = far[y!]![x!]! + 1
      queue.push([nx, ny])
    }
  }
  return far
}

/** Plays one shot to its end; where the ball came to rest and what happened. */
function shoot(board: golf.Board, from: { x: number; y: number }, angle: number, power: number, time: number) {
  const ball: golf.Ball = { x: from.x, y: from.y, vx: Math.cos(angle) * power, vy: Math.sin(angle) * power, still: 0 }
  for (let t = 0; t < 12; t += 1 / 60) {
    const event = golf.roll(board, ball, 1 / 60, time + t, golf.MOVER_SPEED.medium)
    if (event === 'sunk') return { ball, sunk: true, water: false, time: time + t }
    if (event === 'water') return { ball: { ...ball, x: from.x, y: from.y }, sunk: false, water: true, time: time + t }
    if (golf.resting(ball)) return { ball, sunk: false, water: false, time: time + t }
  }
  return { ball, sunk: false, water: false, time: time + 12 }
}

/** A greedy putter: each stroke the shot that ends nearest the cup by the way there. */
function playHole(index: number): number {
  const board = golf.parseHole(COURSE[index]!)
  const far = distances(board)
  let at = { ...board.tee }
  let time = 0
  for (let strokes = 1; strokes <= golf.STROKE_LIMIT; strokes++) {
    let best: ReturnType<typeof shoot> | undefined
    let bestScore = Infinity
    for (let a = 0; a < 96; a++) {
      for (const power of [25, 45, 65, 90, 120, 170]) {
        const result = shoot(board, at, (a / 96) * Math.PI * 2, power, time)
        if (result.sunk) return strokes
        const tile = far[Math.floor(result.ball.y / golf.TILE)]?.[Math.floor(result.ball.x / golf.TILE)] ?? Infinity
        const score = (result.water ? 1000 : 0) + tile * 8 + Math.hypot(result.ball.x - board.cup.x, result.ball.y - board.cup.y) * 0.1
        if (score < bestScore) {
          bestScore = score
          best = result
        }
      }
    }
    at = { x: best!.ball.x, y: best!.ball.y }
    time = best!.time
  }
  return golf.STROKE_LIMIT
}

describe('Pixel Putt', () => {
  it('has 18 playable holes', () => {
    expect(COURSE).toHaveLength(18)
    COURSE.forEach((hole, index) => {
      expect(hole.rows.every(row => row.length <= golf.COLS), `hole ${index + 1} too wide`).toBe(true)
      expect(golf.checkHole(hole), `hole ${index + 1}`).toBeUndefined()
    })
  })

  it('shares a hole as text and reads it back', () => {
    const code = golf.holeCode(COURSE[13]!)
    expect(code.startsWith('PP1:4:')).toBe(true)
    const back = golf.parseHoleCode(code)!
    expect(golf.parseHole(back).tiles).toEqual(golf.parseHole(COURSE[13]!).tiles)
    expect(golf.parseHoleCode('PP1:3:#####')).toBeUndefined()
  })

  it('sinks a gentle putt straight at the cup, and bounces a hard one off the wall', () => {
    const board = golf.parseHole(COURSE[0]!)
    const sunk = [60, 80, 100, 120, 140].filter(power => shoot(board, board.tee, 0, power, 0).sunk)
    expect(sunk.length).toBeGreaterThan(0)
    expect(sunk).not.toContain(60)
    const hard = shoot(board, board.tee, Math.PI, 150, 0)
    expect(hard.ball.x).toBeGreaterThan(board.tee.x - 20)
  })

  it('every hole can be holed in a few strokes over par by a simple player', () => {
    const scores = COURSE.map((_, index) => playHole(index))
    console.log(scores.map((score, index) => `${index + 1}:${score}/${COURSE[index]!.par}`).join(' '))
    scores.forEach((score, index) => expect(score, `hole ${index + 1}`).toBeLessThanOrEqual(COURSE[index]!.par + 3))
  }, 120000)
})
