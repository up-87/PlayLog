import { describe, expect, it } from 'vitest'
import { LEVELS } from '@/games/leap/levels'
import * as l from '@/games/leap/logic'

const NONE: l.Input = { x: 0, jump: false, jumpHeld: false }
const run = (game: l.Game, frames: number, input: l.Input = NONE) => {
  for (let i = 0; i < frames; i++) l.step(game, input)
}

/**
 * Rows made easy to search: platforms that move become ledges all along their way, crumbling
 * blocks stay, and nothing walks or flies.
 */
function stillRows(rows: readonly string[]): string[] {
  const tiles = l.parseRows(rows)
  for (let r = 0; r < l.ROWS; r++) {
    for (let c = 0; c < tiles[0]!.length; c++) {
      const char = tiles[r]![c]!
      if ('ehb'.includes(char)) tiles[r]![c] = '.'
      if (char === 'x') tiles[r]![c] = 'B'
      if (char === 'M') for (let k = 0; k < l.MOVER_ALONG + 2 && tiles[r]![c + k] === '.' || k === 0; k++) tiles[r]![c + k] = '='
      if (char === 'V') for (let k = 0; k <= l.MOVER_UP; k++) for (const d of [0, 1]) if (tiles[r - k]?.[c + d] === '.' || k === 0) tiles[r - k]![c + d] = '='
    }
  }
  return tiles.map(row => row.join(''))
}

/** Whether the goal can be reached from the start, trying walks and jumps of many kinds from every place stood on. */
function reachable(rows: readonly string[]): boolean {
  const base = l.newGame(stillRows(rows), 'easy', 0, undefined, true)
  const seen = new Set<string>()
  const queue: { x: number; y: number }[] = [{ x: base.player.x, y: base.player.y }]
  const actions: { dir: number; jump: number; steer: number; frames: number }[] = []
  for (const dir of [-1, 0, 1]) {
    actions.push({ dir, jump: 0, steer: 10, frames: 90 })
    for (const jump of [5, 12, 60]) for (const steer of [12, 25, 200]) actions.push({ dir, jump, steer, frames: 150 })
  }
  while (queue.length) {
    const from = queue.shift()!
    for (const action of actions) {
      const game: l.Game = { ...base, player: { ...base.player, x: from.x, y: from.y, vx: 0, vy: 0, ground: true }, pops: [], sounds: [], crumbles: new Map() }
      let left = false
      for (let f = 0; f < action.frames; f++) {
        l.step(game, { x: f < action.steer ? action.dir : 0, jump: f === 0 && action.jump > 0, jumpHeld: f < action.jump })
        if (game.phase === 'cleared') return true
        if (game.phase !== 'play') break
        if (!game.player.ground) left = true
        if (left && game.player.ground && game.player.hurt <= 0) {
          const key = `${Math.round(game.player.x / 6)},${Math.round(game.player.y)}`
          if (!seen.has(key)) {
            seen.add(key)
            queue.push({ x: game.player.x, y: game.player.y })
          }
          break
        }
      }
    }
  }
  return false
}

describe('Leaf Leap', () => {
  it('has six levels twelve tiles high, each with one start and a goal', () => {
    expect(LEVELS).toHaveLength(6)
    for (const level of LEVELS) {
      expect(level.rows).toHaveLength(l.ROWS)
      expect(new Set(level.rows.map(row => row.length)).size).toBe(1)
      expect(l.problems(level.rows)).toEqual([])
    }
  })

  it('can be played through: every goal is reached from its start', () => {
    for (const level of LEVELS) expect(reachable(level.rows), level.key).toBe(true)
  }, 60_000)

  it('notices a goal out of reach', () => {
    const rows = l.blankRows(40).map((row, r) => (r >= 10 ? `${'#'.repeat(12)}${'.'.repeat(10)}${'#'.repeat(18)}` : row))
    expect(reachable(rows)).toBe(false)
    expect(reachable(l.blankRows(40))).toBe(true)
  }, 30_000)

  it('runs, jumps about four tiles high, and lands', () => {
    const game = l.newGame(l.blankRows(), 'medium', -1)
    run(game, 10)
    expect(game.player.ground).toBe(true)
    const floor = game.player.y
    run(game, 30, { x: 1, jump: false, jumpHeld: false })
    expect(game.player.vx).toBeCloseTo(l.PHYS.run)
    let top = floor
    l.step(game, { x: 0, jump: true, jumpHeld: true })
    for (let i = 0; i < 80; i++) {
      l.step(game, { x: 0, jump: false, jumpHeld: true })
      top = Math.min(top, game.player.y)
    }
    expect(floor - top).toBeGreaterThan(3.5 * 16)
    expect(floor - top).toBeLessThan(4 * 16)
    expect(game.player.ground).toBe(true)
  })

  it('jumps lower when the button is let go early', () => {
    const game = l.newGame(l.blankRows(), 'medium', -1)
    run(game, 10)
    const floor = game.player.y
    let top = floor
    l.step(game, { x: 0, jump: true, jumpHeld: true })
    for (let i = 0; i < 60; i++) {
      l.step(game, { x: 0, jump: false, jumpHeld: i < 4 })
      top = Math.min(top, game.player.y)
    }
    expect(floor - top).toBeLessThan(2 * 16)
  })

  it('takes coins, opens boxes from below, and gives a life for fifty coins', () => {
    const rows = l.blankRows(30)
    rows[9] = `..Po${'.'.repeat(24)}G.`
    rows[6] = `...?${'.'.repeat(26)}`
    const game = l.newGame(rows, 'medium', -1)
    game.coins = 48
    const lives = game.lives
    run(game, 20, { x: 1, jump: false, jumpHeld: false })
    expect(game.coins).toBe(49)
    expect(game.score).toBe(10)
    game.player.x = 3 * 16 + 8
    game.player.vx = 0
    l.step(game, { x: 0, jump: true, jumpHeld: true })
    run(game, 40, { x: 0, jump: false, jumpHeld: true })
    expect(game.tiles[6]![3]).toBe('U')
    expect(game.coins).toBe(50)
    expect(game.lives).toBe(lives + 1)
  })

  it('squashes a beetle from above, but is hurt walking into one', () => {
    const rows = l.blankRows(40)
    rows[9] = `..P.....e${'.'.repeat(28)}G.`
    const game = l.newGame(rows, 'medium', -1)
    const beetle = game.enemies[0]!
    // Walking in: hurt, one of two hearts gone.
    run(game, 120, { x: 1, jump: false, jumpHeld: false })
    expect(game.player.health).toBe(1)
    // From above: squashed.
    beetle.alive = true
    Object.assign(game.player, { x: beetle.body.x, y: beetle.body.y - 30, vx: 0, vy: 100, hurt: 0 })
    run(game, 25)
    expect(beetle.alive).toBe(false)
    expect(game.score).toBeGreaterThanOrEqual(50)
  })

  it('loses a life falling down a pit, starts again at the last flag, and is over with none left', () => {
    const rows = l.blankRows(40).map((row, r) => (r >= 10 ? `${'#'.repeat(14)}${'.'.repeat(4)}${'#'.repeat(22)}` : row))
    rows[9] = `..P.......C${'.'.repeat(27)}G.`
    const game = l.newGame(rows, 'hard', -1)
    const lives = game.lives
    run(game, 200, { x: 1, jump: false, jumpHeld: false })
    expect(game.checkpoint?.col).toBe(10)
    run(game, 200)
    expect(game.lives).toBe(lives - 1)
    expect(game.phase).toBe('play')
    expect(game.player.x).toBe(10 * 16 + 8)
    game.lives = 1
    run(game, 200, { x: 1, jump: false, jumpHeld: false })
    run(game, 200)
    expect(game.phase).toBe('over')
  })

  it('clears a level past the goal flag with a bonus for the time left, and carries score and lives on', () => {
    const game = l.newGame(l.blankRows(30), 'easy', 0)
    run(game, 400, { x: 1, jump: false, jumpHeld: false })
    expect(game.phase).toBe('cleared')
    expect(game.score).toBeGreaterThan(0)
    const next = l.newGame(LEVELS[1]!.rows, 'easy', 1, l.carryOf(game))
    expect(next.score).toBe(game.score)
    expect(next.lives).toBe(game.lives)
  })

  it('rides a moving platform', () => {
    const rows = l.blankRows(40).map((row, r) => (r >= 10 ? `${'#'.repeat(6)}${'.'.repeat(20)}${'#'.repeat(14)}` : row))
    rows[7] = `......M${'.'.repeat(33)}`
    const game = l.newGame(rows, 'easy', -1, undefined, true)
    Object.assign(game.player, { x: 7 * 16, y: 7 * 16 - 2, vy: 0 })
    run(game, 5)
    expect(game.player.ridden).toBeDefined()
    const x = game.player.x
    run(game, 60)
    expect(game.player.x).toBeGreaterThan(x + 20)
  })

  it('shares a level as packed text and reads it back', () => {
    const rows = l.blankRows(50)
    const text = l.levelText('My: level', rows)
    expect(text.startsWith('LL1:')).toBe(true)
    expect(text.length).toBeLessThan(150)
    expect(l.parseLevelText(text)).toEqual({ name: 'My level', rows })
    expect(l.parseLevelText('LL1:#5|#5:x')).toBeUndefined()
    expect(l.problems(['.'.repeat(30)])).toEqual(['start', 'goal'])
  })
})
