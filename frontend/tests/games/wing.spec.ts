import { describe, expect, it } from 'vitest'
import * as w from '@/games/wing/logic'

const idle: w.Input = { x: 0, y: 0, fire: false, bomb: false, roll: false, boost: false }

/** Steers towards the nearest foe ahead that can be hurt and keeps firing; bombs a boss now and then. */
function gunner(run: w.Run, frame: number): w.Input {
  const z = -run.dist
  const target = run.foes.filter(foe => !foe.armored && foe.z < z - 5).sort((a, b) => b.z - a.z)[0]
  const tx = target ? target.x : 0
  const ty = target ? target.y : 12
  const s = run.ship
  return { x: Math.abs(tx - s.x) > 0.6 ? Math.sign(tx - s.x) : 0, y: Math.abs(ty - s.y) > 0.6 ? Math.sign(ty - s.y) : 0, fire: true, bomb: run.bossUp && frame % 600 === 0, roll: false, boost: false }
}

describe('Comet Wing', () => {
  it('lays the same stages for the same code', () => {
    expect(w.makeStage(3, 'SEED')).toEqual(w.makeStage(3, 'SEED'))
    expect(w.makeStage(1, 'SEED').things).not.toEqual(w.makeStage(1, 'OTHER').things)
  })

  it('leaves a hole in every gate that the ship fits through', () => {
    const stage = w.makeStage(3, 'GATE')
    const gates = new Map<number, w.Thing[]>()
    for (const thing of stage.things) if (thing.kind === 'gate') gates.set(thing.z, [...(gates.get(thing.z) ?? []), thing])
    expect(gates.size).toBeGreaterThan(5)
    for (const [z, walls] of gates) {
      const hole = walls[2]!
      const x = hole.x
      const y = hole.y + hole.h / 2 + 5.5
      expect(Math.abs(x)).toBeLessThanOrEqual(w.BOX.x)
      expect(y).toBeGreaterThanOrEqual(w.BOX.low)
      expect(y).toBeLessThanOrEqual(w.BOX.high)
      expect(walls.some(wall => w.touches(wall, x, y, z, w.SHIP_R))).toBe(false)
    }
  })

  it('mends the shield in a silver ring and doubles the bolts in a blue one', () => {
    const run = w.newRun('RING', 'medium')
    run.ship.shield = 50
    const z = -run.dist - 3
    run.stage.things.push({ kind: 'silver', x: run.ship.x, y: run.ship.y, z, w: 5, h: 5, d: 1, solid: false })
    run.stage.things.push({ kind: 'blue', x: run.ship.x, y: run.ship.y, z: z - 4, w: 5, h: 5, d: 1, solid: false })
    for (let i = 0; i < 12; i++) w.step(run, idle)
    expect(run.ship.shield).toBe(70)
    expect(run.ship.laser).toBe(2)
    run.ship.cool = 0
    w.step(run, { ...idle, fire: true })
    expect(run.shots.filter(shot => shot.kind === 'bolt').length).toBe(2)
  })

  it('bats bullets away while rolling', () => {
    const run = w.newRun('ROLL', 'medium')
    run.ship.invuln = 0
    w.step(run, { ...idle, roll: true })
    run.shots.push({ x: run.ship.x, y: run.ship.y, z: -run.dist - 2, vx: 0, vy: 0, vz: 0, life: 3, dmg: 8, kind: 'foe', r: 0.9 })
    w.step(run, idle)
    expect(run.ship.shield).toBe(100)
    expect(run.shots.some(shot => shot.kind === 'foe')).toBe(false)
  })

  it('loses a life when the shield runs out, and flies on from the checkpoint', () => {
    const run = w.newRun('LOSE', 'medium')
    run.dist = 2000
    run.cue = run.stage.cues.findIndex(cue => cue.at > 2000)
    run.ship.invuln = 0
    run.ship.shield = 5
    run.shots.push({ x: run.ship.x, y: run.ship.y, z: -run.dist, vx: 0, vy: 0, vz: 0, life: 3, dmg: 8, kind: 'foe', r: 0.9 })
    w.step(run, idle)
    expect(run.phase).toBe('dying')
    for (let i = 0; i < 200; i++) w.step(run, idle)
    expect(run.phase).toBe('play')
    expect(run.lives).toBe(w.RULES.medium.lives - 1)
    expect(run.dist).toBeGreaterThanOrEqual(1800)
    expect(run.dist).toBeLessThan(1900)
  })

  it('can be flown through all three stages and bosses', () => {
    for (const level of ['easy', 'hard'] as const) {
      const run = w.newRun('WIN', level)
      const bosses: number[] = []
      for (let i = 0; i < 60 * 60 * 15 && run.phase !== 'won'; i++) {
        run.ship.invuln = 1
        w.step(run, gunner(run, i))
        if (run.events.some(event => event.kind === 'clear')) bosses.push(run.stageNo)
      }
      expect(bosses).toEqual([1, 2, 3])
      expect(run.phase).toBe('won')
    }
  })
})
