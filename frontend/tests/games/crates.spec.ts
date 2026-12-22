import { describe, expect, it } from 'vitest'
import { LEVELS } from '@/games/crates/levels'
import * as c from '@/games/crates/logic'

describe('Crate Shift', () => {
  it('has forty warehouses that fit the screen, each solved by its own solution', () => {
    expect(LEVELS).toHaveLength(40)
    for (const built of LEVELS) {
      const level = c.parseLevel(built.rows)
      expect(level.w).toBeLessThanOrEqual(c.MAX_W)
      expect(level.h).toBeLessThanOrEqual(c.MAX_H)
      expect(c.problems(level)).toEqual([])
      const play = c.replay(level, built.solution)
      expect(play).toBeDefined()
      expect(c.solved(play!)).toBe(true)
    }
  })

  it('gets harder: later warehouses hold more crates', () => {
    const crates = LEVELS.map(built => c.parseLevel(built.rows).crates.length)
    expect(crates[0]).toBe(1)
    expect(crates.at(-1)).toBeGreaterThanOrEqual(4)
    for (let i = 1; i < crates.length; i++) expect(crates[i]).toBeGreaterThanOrEqual(crates[i - 1]!)
  })

  it('pushes a crate only into free floor, and never two at once', () => {
    const play = c.startPlay(c.parseLevel(['########', '#@$$-.-#', '#-----.#', '########']))
    expect(c.move(play, 'r')).toBe('blocked')
    expect(play.worker).toBe(9)
    expect(c.move(play, 'd')).toBe('walk')
    expect(c.move(play, 'r')).toBe('walk')
    expect(c.move(play, 'u')).toBe('blocked')
    expect(c.move(play, 'r')).toBe('walk')
    expect(c.move(play, 'u')).toBe('blocked')
    expect(play.moves).toBe('drr')
  })

  it('takes moves back, crates too', () => {
    const level = c.parseLevel(LEVELS[0]!.rows)
    const play = c.startPlay(level)
    c.move(play, 'r')
    c.move(play, 'r')
    expect(play.moves).toBe('rR')
    expect(play.crates).not.toEqual(level.crates)
    c.undo(play)
    c.undo(play)
    expect(play.crates).toEqual(level.crates)
    expect(play.worker).toBe(level.worker)
    expect(c.undo(play)).toBe(false)
  })

  it('walks round crates to a tile, and finds no way through walls', () => {
    const play = c.startPlay(c.parseLevel(LEVELS[1]!.rows))
    const behind = 1 * 7 + 3
    expect(c.walkTo(play, behind)).toBe('lluuurr')
    expect(c.walkTo(play, 0)).toBeUndefined()
  })

  it('gives three stars at the known solution or better, fewer for more moves', () => {
    expect(c.starsFor(20, 20)).toBe(3)
    expect(c.starsFor(18, 20)).toBe(3)
    expect(c.starsFor(30, 20)).toBe(2)
    expect(c.starsFor(31, 20)).toBe(1)
  })

  it('solves small warehouses and knows when one cannot be', () => {
    const found = c.solve(c.parseLevel(LEVELS[4]!.rows))
    expect(found.moves).toBeDefined()
    expect(c.solved(c.replay(c.parseLevel(LEVELS[4]!.rows), found.moves!)!)).toBe(true)
    // The crate is in a corner: it can never leave it.
    expect(c.solve(c.parseLevel(['#####', '#$-.#', '#-@-#', '#####'])).exhausted).toBe(true)
  })

  it('tells what keeps a laid warehouse from being played', () => {
    expect(c.problems(c.parseLevel(['#####', '#@$.#', '#####']))).toEqual([])
    expect(c.problems(c.parseLevel(['#####', '#-$.#', '#####']))).toContain('worker')
    expect(c.problems(c.parseLevel(['######', '#@$$.#', '######']))).toContain('balance')
    expect(c.problems(c.parseLevel(['####', '#@*#', '####']))).toContain('done')
    expect(c.problems(c.parseLevel(['#####', '#@$.-', '#####']))).toContain('open')
  })

  it('shares a warehouse as text and reads it back', () => {
    const text = c.levelText('Tiny: room', ['  #####', '  #@$.#', '  #####', ''])
    expect(text).toBe('CS1:#####|#@$.#|#####:Tiny room')
    expect(c.parseLevelText(`  ${text}\n`)).toEqual({ name: 'Tiny room', rows: ['#####', '#@$.#', '#####'] })
    expect(c.parseLevelText('GF1:abc:x')).toBeUndefined()
    expect(c.parseLevelText('CS1:#X#:x')).toBeUndefined()
  })

  it('keeps the best moves per warehouse and laid warehouses on the device', () => {
    localStorage.clear()
    expect(c.offerBest(3, 50)).toBe(true)
    expect(c.offerBest(3, 60)).toBe(false)
    expect(c.offerBest(3, 40)).toBe(true)
    expect(c.bestMoves()[3]).toBe(40)
    const id = c.keepLevel('Mine', ['#####', '#@$.#', '#####'])
    expect(c.savedLevels()).toEqual([expect.objectContaining({ id, name: 'Mine', rows: ['#####', '#@$.#', '#####'] })])
    c.dropLevel(id)
    expect(c.savedLevels()).toEqual([])
  })
})
