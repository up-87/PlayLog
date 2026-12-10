import { computerMove as tttMove, free as tttFree, winner as tttWinner } from '@/games/ttt/logic'
import { COLS as FOUR_COLS, computerMove, emptyBoard as fourEmpty, landing as fourLanding, winner as fourWinner } from '@/games/four/logic'
import { advance, BALL, bounce, layoutCode, layoutOf, PADDLE_Y, RULES as BREAKER_RULES, wall } from '@/games/breaker/logic'
import { beat, firewalls, formation, march, patternCode as swarmCode, patternOf as swarmPattern } from '@/games/swarm/logic'
import { EXIT_ROW, layoutCode as jamCode, layoutOf as jamLayout, MOVES, movesOf, occupancy, out, puzzle, reach, shift, solve } from '@/games/jam/logic'
import { emptyRoom, fewestPushes, layoutCode as pushCode, layoutOf as pushLayout, move, room as pushRoom, ROOMS, solved } from '@/games/push/logic'
import { canMove, caption, label, randomFor, RULES as BIT_RULES, slide, spawn } from '@/games/bits/logic'
import { newSeed, normalizeSeed, Random } from '@/games/random'
import { dealCode, judge, RULES as CODE_RULES } from '@/games/codebreaker/logic'
import { CLUES, conflicts, countSolutions, dealSudoku } from '@/games/sudoku/logic'
import { dealWord, score, strictViolation } from '@/games/words/logic'
import { wordsOf } from '@/games/words/wordLists'
import { collects, COIN_SIZE, Course, GRAVITY, hits, JUMP_SPEED, jumpHeight, MAX_LIFT, RUNNER, SPEEDS, takeOff, WORLD, WORLD2, floorUnder, keepToSlope, MAX_SLOPE, roadAt } from '@/games/runner/logic'

describe('seeds', () => {
  it('deals the same numbers from the same seed and salt, others from another', () => {
    const draw = (seed: string, salt: string) => { const random = new Random(seed, salt); return Array.from({ length: 5 }, () => random.int(1000)) }
    expect(draw('K7F3Q2', 'a')).toEqual(draw('K7F3Q2', 'a'))
    expect(draw('K7F3Q2', 'a')).not.toEqual(draw('K7F3Q2', 'b'))
    expect(draw('K7F3Q2', 'a')).not.toEqual(draw('K7F3Q3', 'a'))
  })

  it('makes codes that read back as themselves, and refuses what is none', () => {
    const seed = newSeed()
    expect(seed).toMatch(/^[A-Z2-9]{6}$/)
    expect(normalizeSeed(` ${seed.toLowerCase().slice(0, 3)}-${seed.slice(3)} `)).toBe(seed)
    expect(normalizeSeed('AB')).toBeUndefined()
    expect(normalizeSeed('HELLO0')).toBeUndefined()
  })
})

describe('Code Breaker', () => {
  it('deals a code by the level’s rules, the same for the same seed', () => {
    const code = dealCode('K7F3Q2', 'easy')
    expect(code).toEqual(dealCode('K7F3Q2', 'easy'))
    expect(code).toHaveLength(CODE_RULES.easy.pegs)
    expect(new Set(code).size).toBe(code.length)
    expect(dealCode('K7F3Q2', 'hard')).toHaveLength(5)
  })

  it('counts colours in place and elsewhere, each peg once', () => {
    expect(judge([0, 1, 2, 3], [0, 1, 2, 3])).toEqual({ exact: 4, near: 0 })
    expect(judge([1, 0, 3, 2], [0, 1, 2, 3])).toEqual({ exact: 0, near: 4 })
    expect(judge([0, 0, 1, 1], [0, 1, 0, 2])).toEqual({ exact: 1, near: 2 })
    expect(judge([5, 5, 5, 5], [5, 1, 2, 3])).toEqual({ exact: 1, near: 0 })
  })
})

describe('Sudoku', () => {
  it('deals a puzzle with one solution, its clues from that solution, the same for the same seed', () => {
    const { puzzle, solution } = dealSudoku('K7F3Q2', 'hard')
    expect(dealSudoku('K7F3Q2', 'hard').puzzle).toEqual(puzzle)
    expect(conflicts(solution).size).toBe(0)
    expect(solution.every(value => value >= 1 && value <= 9)).toBe(true)
    puzzle.forEach((value, cell) => { if (value) expect(value).toBe(solution[cell]) })
    expect(countSolutions(puzzle)).toBe(1)
    expect(puzzle.filter(Boolean).length).toBeGreaterThanOrEqual(CLUES.hard)
    expect(dealSudoku('K7F3Q2', 'easy').puzzle.filter(Boolean).length).toBe(CLUES.easy)
  })
})

describe('Word Guess', () => {
  it('deals a listed word of the language, the same for the same seed', () => {
    const word = dealWord('K7F3Q2', 'medium', 'de')
    expect(wordsOf('de')).toContain(word)
    expect(dealWord('K7F3Q2', 'medium', 'de')).toBe(word)
    expect(wordsOf('fr')).toEqual(wordsOf('en'))
  })

  it('marks a doubled letter only as often as the word has it', () => {
    expect(score('APPLE', 'PAPER')).toEqual(['present', 'present', 'correct', 'absent', 'present'])
    expect(score('LLAMA', 'HELLO')).toEqual(['present', 'present', 'absent', 'absent', 'absent'])
  })

  it('holds a strict guess to what was found', () => {
    const earlier = [{ guess: 'CRANE', states: score('CRANE', 'CHART') }]
    expect(strictViolation('CLAMP', earlier)).toEqual({ kind: 'missing', letter: 'R' })
    expect(strictViolation('BRAVO', earlier)).toEqual({ kind: 'place', letter: 'C', position: 1 })
    expect(strictViolation('CHART', earlier)).toBeUndefined()
  })
})

describe('Runner', () => {
  it('lays the same course for the same seed, however far it is asked for at a time', () => {
    const once = new Course('K7F3Q2', 'hard').until(20_000)
    const stepwise = new Course('K7F3Q2', 'hard')
    for (let distance = 0; distance <= 20_000; distance += 137) stepwise.until(distance)
    expect(stepwise.until(20_000)).toEqual(once)
    expect(once.some(obstacle => obstacle.kind === 'drone')).toBe(true)
    expect(new Course('K7F3Q2', 'easy').until(20_000).every(obstacle => obstacle.kind === 'block')).toBe(true)
  })

  it('jumps high enough for the highest stack, and never out of the picture; ducks only from medium on', () => {
    expect(jumpHeight()).toBeGreaterThan(42 + 20)
    expect(WORLD.ground - jumpHeight() - RUNNER.height).toBeGreaterThanOrEqual(0)
    expect([SPEEDS.easy.duck, SPEEDS.medium.duck, SPEEDS.hard.duck]).toEqual([false, true, true])
  })

  it('lays coins the runner can reach, never inside an obstacle, and the same for the same seed', () => {
    const course = new Course('K7F3Q2', 'hard')
    const obstacles = course.until(30_000)
    expect(course.coins.length).toBeGreaterThan(20)
    const again = new Course('K7F3Q2', 'hard')
    again.until(30_000)
    expect(again.coins).toEqual(course.coins)
    for (const coin of course.coins) {
      expect(coin.lift - COIN_SIZE / 2).toBeLessThan(jumpHeight() + RUNNER.height)
      for (const obstacle of obstacles) {
        const overlaps = coin.at < obstacle.at + obstacle.width && coin.at + COIN_SIZE > obstacle.at &&
          coin.lift - COIN_SIZE / 2 < obstacle.lift + obstacle.height && coin.lift + COIN_SIZE / 2 > obstacle.lift
        expect(overlaps).toBe(false)
      }
    }
    expect(collects({ at: 70, lift: 12 }, 0, 0, false)).toBe(true)
    expect(collects({ at: 70, lift: 72 }, 0, 0, false)).toBe(false)
    expect(collects({ at: 70, lift: 72 }, 0, 40, false)).toBe(true)
  })

  it('marks where to jump on easy so that the jump clears the stack', () => {
    expect([SPEEDS.easy.marks, SPEEDS.medium.marks, SPEEDS.hard.marks]).toEqual([true, false, false])
    const course = new Course('K7F3Q2', 'easy')
    for (const speed of [SPEEDS.easy.start, SPEEDS.easy.max]) for (const obstacle of course.until(30_000)) {
      const start = takeOff(obstacle, speed)
      // Following the arc from the mark, frame by frame, never touches the stack.
      for (let time = 0; time <= (2 * JUMP_SPEED) / GRAVITY; time += 1 / 120) {
        const feet = JUMP_SPEED * time - (GRAVITY * time * time) / 2
        expect(hits(obstacle, start + speed * time, Math.max(0, feet), false)).toBe(false)
      }
    }
  })

  it('hits a block on the ground and clears it in the air; ducks under a high drone', () => {
    const block = { at: 70, width: 20, height: 30, lift: 0, kind: 'block' as const }
    expect(hits(block, 0, 0, false)).toBe(true)
    expect(hits(block, 0, 40, false)).toBe(false)
    const drone = { at: 70, width: 34, height: 18, lift: 30, kind: 'drone' as const }
    expect(hits(drone, 0, 0, false)).toBe(true)
    expect(hits(drone, 0, 0, true)).toBe(false)
  })
})

describe('Bit Merge', () => {
  const tile = (value: number, row: number, col: number, id = row * 4 + col + 1) => ({ id, value, row, col })
  const ids = () => { let next = 100; return () => next++ }
  const values = (tiles: { value: number; row: number; col: number }[]) => [...tiles].sort((a, b) => a.row - b.row || a.col - b.col).map((t) => `${t.row}${t.col}:${t.value}`)

  it('slides tiles to the edge and merges each pair once, the pair nearer the edge first', () => {
    const move = slide([tile(2, 0, 0), tile(2, 0, 1), tile(2, 0, 2), tile(2, 0, 3)], 4, 'left', ids())
    expect(values(move.tiles)).toEqual(['00:4', '01:4'])
    expect(move.gained).toBe(8)
    expect(move.gone).toHaveLength(4)

    const three = slide([tile(2, 1, 0), tile(2, 1, 2), tile(2, 1, 3)], 4, 'right', ids())
    expect(values(three.tiles)).toEqual(['12:2', '13:4'])

    const noChain = slide([tile(4, 0, 0), tile(2, 0, 1), tile(2, 0, 2)], 4, 'left', ids())
    expect(values(noChain.tiles)).toEqual(['00:4', '01:4'])

    const down = slide([tile(8, 0, 2), tile(8, 3, 2)], 4, 'down', ids())
    expect(values(down.tiles)).toEqual(['32:16'])
  })

  it('tells a move that changes nothing, and when no move is left', () => {
    expect(slide([tile(2, 0, 0), tile(4, 0, 1)], 4, 'left', ids()).moved).toBe(false)
    const full = [...Array(16).keys()].map((cell) => tile(cell % 2 === Math.floor(cell / 4) % 2 ? 2 : 4, Math.floor(cell / 4), cell % 4))
    expect(canMove(full, 4)).toBe(false)
    expect(canMove(full.slice(1), 4)).toBe(true)
  })

  it('brings the same new tiles for the same seed', () => {
    const one = randomFor('K7F3Q2', 'hard')
    const two = randomFor('K7F3Q2', 'hard')
    const draw = (random: ReturnType<typeof randomFor>) => [spawn([], BIT_RULES.hard, random, 1), spawn([tile(2, 0, 0)], BIT_RULES.hard, random, 2)]
    expect(draw(one)).toEqual(draw(two))
  })

  it('labels sizes as computers count them, with their bits', () => {
    expect([2, 512, 1024, 2048, 1024 ** 2].map(label)).toEqual(['2', '512', '1K', '2K', '1M'])
    expect([2, 8, 256, 2048].map(caption)).toEqual(['10', '1000', '100000000', '2^11'])
  })
})

describe('Packet Jam', () => {
  it('deals the packet at the left, with a way out as long as the level asks, the same for the same seed', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const { blocks, best } = puzzle('K7F3Q2', level)
      expect(blocks[0]).toMatchObject({ row: EXIT_ROW, col: 0, across: true })
      expect(movesOf(solve(blocks)!)).toBe(best)
      expect(best).toBeGreaterThanOrEqual(MOVES[level].min)
      expect(puzzle('K7F3Q2', level)).toEqual({ blocks, best })
    }
  })

  it('slides blocks only as far as there is room, and is out with the packet at the exit', () => {
    const blocks = [{ id: 0, row: 2, col: 0, length: 2, across: true }, { id: 1, row: 1, col: 3, length: 2, across: false }]
    const packet = blocks[0]!
    expect(reach(packet, occupancy(blocks))).toEqual([0, 1])
    const moved = shift(blocks, 1, 2)
    expect(reach(packet, occupancy(moved))).toEqual([0, 4])
    expect(out(shift(moved, 0, 4))).toBe(true)
  })
})

describe('Port Push', () => {
  const plain = (rows: string[]) => {
    const width = rows[0]!.length
    const cells = rows.join('')
    const all = (letter: string) => [...cells].flatMap((c, i) => c === letter ? [i] : [])
    return { width, height: rows.length, walls: [...cells].map((c) => c === '#'), port: all('O')[0]!, ball: all('b')[0]!, boxes: all('x'), player: all('p')[0]! }
  }

  it('walks, pushes one piece at a time, and never a box into the port', () => {
    const room = plain(['#######', '#p.bO.#', '#..x..#', '#..x..#', '#######'])
    expect(move(room, 'right')!.room.player).toBe(room.player + 1)
    const pushed = move(move(room, 'right')!.room, 'right')!
    expect(pushed.pushed).toBe('ball')
    expect(solved(pushed.room)).toBe(true)
    const down = plain(['#######', '#..p..#', '#..x..#', '#..x..#', '#######'])
    expect(move(down, 'down')).toBeUndefined()
    const toPort = plain(['#######', '#.px.O#', '#.b...#', '#######'])
    expect(move(move(toPort, 'right')!.room, 'right')).toBeUndefined()
  })

  it('deals rooms that need a box moved, solvable in the pushes it says, the same for the same seed', () => {
    for (const level of ['easy', 'medium'] as const) {
      const { room, best } = pushRoom('K7F3Q2', level)
      expect(fewestPushes(room)).toBe(best)
      expect(fewestPushes(room, true)).toBeUndefined()
      expect(best).toBeGreaterThanOrEqual(ROOMS[level].pushes[0])
      expect(pushRoom('K7F3Q2', level)).toEqual({ room, best })
    }
  })
})

describe('Byte Breaker', () => {
  it('builds its rows from bytes of the seed, a brick for every 1', () => {
    const { bytes, bricks } = wall('K7F3Q2', 'medium')
    expect(bytes).toHaveLength(BREAKER_RULES.medium.rows)
    expect(bricks).toHaveLength(bytes.reduce((sum, byte) => sum + byte.toString(2).split('1').length - 1, 0))
    expect(wall('K7F3Q2', 'medium')).toEqual({ bytes, bricks })
    expect(wall('K7F3Q2', 'easy').bricks.every((brick) => brick.hits === 1)).toBe(true)
  })

  it('bounces off the walls and the paddle, flatter towards its edge, and loses the ball below', () => {
    const offWall = advance({ x: 158, y: 100, vx: 60, vy: 0 }, 0.1, 80, 30, [])
    expect(offWall.ball.vx).toBeLessThan(0)
    const middle = bounce({ x: 80 - BALL / 2, y: PADDLE_Y, vx: 0, vy: 100 }, 80, 30)
    expect(middle.vy).toBeCloseTo(-100)
    const edge = bounce({ x: 94, y: PADDLE_Y, vx: 0, vy: 100 }, 80, 30)
    expect(edge.vx).toBeGreaterThan(50)
    expect(advance({ x: 10, y: 198, vx: 0, vy: 100 }, 0.1, 80, 30, []).lost).toBe(true)
  })

  it('clears a brick it hits and turns back', () => {
    const brick = { row: 0, col: 0, x: 50, y: 50, hits: 1 }
    const moved = advance({ x: 55, y: 60, vx: 0, vy: -100 }, 0.1, 80, 30, [brick])
    expect(moved.hit).toEqual([brick])
    expect(brick.hits).toBe(0)
    expect(moved.ball.vy).toBeGreaterThan(0)
  })
})

describe('Bug Swarm', () => {
  it('marches the swarm aside, and at the edge a row down and back', () => {
    const bugs = formation('easy', 0)
    expect(bugs).toHaveLength(24)
    const x = bugs[0]!.x
    expect(march(bugs, 1)).toBe(1)
    expect(bugs[0]!.x).toBe(x + 2)
    let direction: 1 | -1 = 1
    let beats = 0
    while (direction === 1 && beats++ < 100) direction = march(bugs, direction)
    expect(direction).toBe(-1)
    expect(bugs[0]!.y).toBe(formation('easy', 0)[0]!.y + 4)
    expect(Math.max(...bugs.map((bug) => bug.x + 9))).toBeLessThanOrEqual(157)
  })

  it('beats faster as the swarm thins, and starts each wave lower', () => {
    expect(beat('medium', 4, 32)).toBeLessThan(beat('medium', 32, 32))
    expect(formation('hard', 2)[0]!.y).toBeGreaterThan(formation('hard', 0)[0]!.y)
    expect(firewalls().length).toBeGreaterThan(60)
  })
})

describe('Byte Breaker walls of ones own', () => {
  it('makes a wall a 14-character code and plays it back, fewer bricks on easier levels', () => {
    const bytes = [0b10100101, 0xff, 0, 0b00011000]
    const code = layoutCode(bytes)
    expect(code).toMatch(/^X[A-Z2-9]{13}$/)
    expect(normalizeSeed(code)).toBe(code)
    expect(layoutOf(code)).toEqual(bytes)
    expect(wall(code, 'hard').bricks).toHaveLength(4 + 8 + 2)
    expect(wall(code, 'hard').bricks.every((brick) => brick.hits === 1)).toBe(true)
    expect(layoutOf('K7F3Q2')).toBeUndefined()
    const count = (level: 'easy' | 'medium' | 'hard') => wall('K7F3Q2', level).bricks.length
    expect(count('easy')).toBeLessThan(count('medium'))
    expect(count('medium')).toBeLessThan(count('hard'))
  })
})

describe('Boards of ones own', () => {
  it('writes any Packet Jam board as a 16-character code and reads it back', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const { blocks, best } = puzzle('K7F3Q2', level)
      const code = jamCode(blocks)
      expect(normalizeSeed(code)).toBe(code)
      expect(jamLayout(code)!.map(({ row, col, length, across }) => [row, col, length, across]).sort())
        .toEqual(blocks.map(({ row, col, length, across }) => [row, col, length, across]).sort())
      expect(puzzle(code, 'easy').best).toBe(best)
    }
    expect(jamLayout(jamCode([{ id: 0, row: 2, col: 0, length: 2, across: true }]))).toHaveLength(1)
    expect(jamLayout('K7F3Q2')).toBeUndefined()
  })

  it('writes any Port Push room of the editor as a code and reads it back, with its fewest pushes', () => {
    const room = { ...emptyRoom() }
    room.walls = [...room.walls]
    room.walls[3 * 8 + 4] = true
    room.boxes = [3 * 8 + 3, 4 * 8 + 5]
    const code = pushCode(room)
    expect(normalizeSeed(code)).toBe(code)
    expect(pushLayout(code)).toEqual(room)
    expect(pushRoom(code, 'hard')).toEqual({ room, best: fewestPushes(room) })
    expect(pushLayout('K7F3Q2')).toBeUndefined()
  })
})

describe('Four in a Row', () => {
  const put = (moves: number[]) => {
    const board = fourEmpty()
    moves.forEach((col, index) => { board[fourLanding(board, col) * FOUR_COLS + col] = (index % 2) + 1 })
    return board
  }

  it('drops chips to the lowest free place and finds four in a line', () => {
    const board = put([0, 1, 0, 1, 0, 1])
    expect(fourLanding(board, 0)).toBe(2)
    expect(fourWinner(board)).toBeUndefined()
    expect(fourWinner(put([0, 1, 0, 1, 0, 1, 0]))).toMatchObject({ player: 1 })
    expect(fourWinner(put([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]))?.player).toBe(1)
  })

  it('takes a win and blocks one at medium and hard', () => {
    const random = new Random('K7F3Q2', 'four')
    // Player 2 has three in the bottom row: player 1 blocks them; given the move, player 2 completes them.
    expect(computerMove(put([0, 4, 0, 5, 1, 6]), 1, 'hard', random)).toBe(3)
    expect(computerMove(put([0, 4, 0, 5, 1, 6, 6]), 2, 'hard', random)).toBe(3)
    // Player 1 threatens three in column 0: player 2 blocks.
    expect(computerMove(put([0, 3, 0, 4, 0]), 2, 'medium', random)).toBe(0)
  })
})

describe('Tic Tac Toe', () => {
  it('never loses on hard, and takes a win or blocks on medium', () => {
    const random = new Random('K7F3Q2', 'ttt')
    // The hard computer as O against every reply of X, through all games: X never wins.
    const explore = (board: number[]): boolean => {
      if (tttWinner(board) || !tttFree(board).length) return tttWinner(board)?.player !== 1
      return tttFree(board).every((cell) => {
        const afterX = board.map((value, index) => index === cell ? 1 : value)
        if (tttWinner(afterX) || !tttFree(afterX).length) return tttWinner(afterX)?.player !== 1
        const reply = tttMove(afterX, 2, 'hard', random)
        return explore(afterX.map((value, index) => index === reply ? 2 : value))
      })
    }
    expect(explore(new Array(9).fill(0))).toBe(true)
    expect(tttMove([1, 1, 0, 2, 0, 0, 2, 0, 0], 2, 'medium', random)).toBe(2)
    expect(tttMove([2, 2, 0, 1, 1, 0, 0, 0, 0], 2, 'medium', random)).toBe(2)
  })
})

describe('Bug Swarm patterns', () => {
  it('writes a swarm of ones own as a code and sends it in every wave', () => {
    const pattern = { rows: [0b10011001, 0, 0xff], waves: 3 }
    const code = swarmCode(pattern)
    expect(normalizeSeed(code)).toBe(code)
    expect(swarmPattern(code)).toEqual(pattern)
    expect(formation('hard', 0, pattern)).toHaveLength(4 + 8)
    expect(swarmPattern('K7F3Q2')).toBeUndefined()
  })
})

describe('Byte Runner 2', () => {
  it('lays gaps and ledges that a jump from the mark makes, at every level', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const course = new Course('K7F3Q2', level, true)
      course.until(30_000)
      expect(course.holes.length).toBeGreaterThan(5)
      expect(course.ledges.length).toBeGreaterThan(2)
      // Jumping at each mark at the slowest the place allows, the runner never ends below the road.
      const speed = SPEEDS[level].start
      const air = (2 * JUMP_SPEED) / GRAVITY
      for (const thing of [...course.holes.filter((hole) => !course.ledges.some((ledge) => ledge.at < hole.at && hole.at < ledge.at + ledge.width)), ...course.ledges.filter((ledge) => ledge.from === 0).map((ledge) => ({ at: ledge.at, width: 24 }))]) {
        const start = takeOff(thing, speed)
        let feet = 0
        for (let time = 0; time <= air * 3; time += 0.005) {
          const rising = JUMP_SPEED - GRAVITY * Math.min(time, 10)
          const next = time === 0 ? 0 : feet + rising * 0.005
          const floor = floorUnder(course, start + speed * time, feet)
          feet = next <= floor ? floor : next
          if (time > 0.05 && next <= floor) break
        }
        expect(feet).toBeGreaterThanOrEqual(0)
      }
    }
  })

  it('climbs in tiers: each higher ledge is reached by a jump from the one below, slow or fast, and stays in the picture', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const course = new Course('K7F3Q2', level, true)
      course.until(40_000)
      const upper = course.ledges.filter((ledge) => ledge.from > 0)
      expect(upper.length).toBeGreaterThan(2)
      for (const ledge of course.ledges) expect(WORLD2.ground - ledge.lift - jumpHeight() - RUNNER.height).toBeGreaterThanOrEqual(0)
      expect(Math.max(...course.ledges.map((ledge) => ledge.lift))).toBeLessThanOrEqual(MAX_LIFT)
      for (const ledge of upper) {
        const below = course.ledges.filter((other) => other.at < ledge.at).reverse()[0]
        expect(below.lift).toBe(ledge.from)
        for (const speed of [SPEEDS[level].start, SPEEDS[level].max]) {
          // Some place on the lower ledge to jump from lands the runner on the higher one.
          let landed = false
          for (let start = below.at - RUNNER.x; start < below.at + below.width - RUNNER.x && !landed; start += 4) {
            let feet = below.lift
            for (let time = 0.005; time < 1.5; time += 0.005) {
              const before = feet
              feet = below.lift + JUMP_SPEED * time - (GRAVITY * time * time) / 2
              const floor = floorUnder(course, start + speed * time, before)
              if (feet <= floor) {
                landed = floor === ledge.lift
                break
              }
              if (feet < -10) break
            }
          }
          expect(landed, `ledge at ${ledge.at}, ${level}, speed ${speed}`).toBe(true)
        }
      }
    }
  })

  it('hangs firewalls only where the runner can duck, low enough that only ducking passes under', () => {
    expect(new Course('K7F3Q2', 'easy', true).until(40_000).some((obstacle) => obstacle.kind === 'wall')).toBe(false)
    const walls = new Course('K7F3Q2', 'hard', true).until(40_000).filter((obstacle) => obstacle.kind === 'wall')
    expect(walls.length).toBeGreaterThan(2)
    expect(new Course('K7F3Q2', 'hard').until(40_000).some((obstacle) => obstacle.kind === 'wall')).toBe(false)
    const wall = { ...walls[0]!, at: RUNNER.x }
    expect(hits(wall, 0, 0, false)).toBe(true)
    expect(hits(wall, 0, 0, true)).toBe(false)
    expect(hits(wall, 0, 30, false)).toBe(true)
  })

  it('carries the runner on a ledge it lands on, and drops it into a gap without one', () => {
    const course = { holes: [{ at: 200, width: 80 }], ledges: [{ at: 400, width: 150, lift: 40, from: 0 }] }
    expect(floorUnder(course, 0, 0)).toBe(0)
    expect(floorUnder(course, 200 - RUNNER.x - 6, 0)).toBe(-Infinity)
    expect(floorUnder(course, 420 - RUNNER.x, 45)).toBe(40)
    // From below, the ledge does not carry it.
    expect(floorUnder(course, 420 - RUNNER.x, 10)).toBe(0)
  })

  it('raises hills no steeper than a slope, with stacks only on their tops', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const course = new Course('K7F3Q2', level, true)
      const obstacles = course.until(40_000)
      expect(course.hills.length).toBeGreaterThan(1)
      for (const hill of course.hills) {
        expect(hill.lift / hill.rise).toBeLessThanOrEqual(MAX_SLOPE)
        expect(hill.lift / hill.fall).toBeLessThanOrEqual(MAX_SLOPE)
        expect(WORLD2.ground - hill.lift - 34 - jumpHeight() - RUNNER.height).toBeGreaterThanOrEqual(0)
        // Nothing else of the road lies on a hill.
        const end = hill.at + hill.rise + hill.top + hill.fall
        expect(course.holes.some((hole) => hole.at < end && hole.at + hole.width > hill.at)).toBe(false)
        expect(course.ledges.some((ledge) => ledge.at < end && ledge.at + ledge.width > hill.at)).toBe(false)
      }
      for (const obstacle of obstacles.filter((obstacle) => obstacle.lift > 0 && obstacle.kind === 'block')) {
        const hill = course.hills.find((hill) => hill.at + hill.rise <= obstacle.at && obstacle.at + obstacle.width <= hill.at + hill.rise + hill.top)
        expect(hill?.lift).toBe(obstacle.lift)
      }
    }
  })

  it('runs the runner up a hill and down again on the road, without leaving it', () => {
    const hill = { at: 300, rise: 100, top: 120, fall: 100, lift: 40 }
    expect([roadAt([hill], 300), roadAt([hill], 350), roadAt([hill], 450), roadAt([hill], 570), roadAt([hill], 700)]).toEqual([0, 20, 40, 20, 0])
    const course = { holes: [], ledges: [], hills: [hill] }
    for (const speed of [SPEEDS.easy.start, SPEEDS.hard.max]) {
      let feet = 0
      let rising = 0
      let grounded = true
      for (let distance = 0; distance < 800; distance += speed / 60) {
        rising -= GRAVITY / 60
        const before = feet
        feet += rising / 60
        const floor = floorUnder(course, distance, before)
        feet = keepToSlope(feet, floor, grounded, rising, speed / 60)
        grounded = feet <= floor
        if (grounded) {
          feet = floor
          rising = 0
        }
        expect(grounded, `at ${distance}, speed ${speed}`).toBe(true)
        expect(feet).toBeCloseTo(roadAt([hill], distance + RUNNER.x + RUNNER.width / 2))
      }
    }
    // Off a ledge's end, it falls rather than snapping down.
    expect(keepToSlope(40, 0, true, -10, 12)).toBe(40)
    // Jumping, it leaves the slope.
    expect(keepToSlope(25, 20, true, 300, 12)).toBe(25)
  })
})
