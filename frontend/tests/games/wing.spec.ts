import { describe, expect, it } from 'vitest'
import * as w from '@/games/wing/logic'
import { Radio } from '@/games/wing/radio'
import { buildFrame } from '@/games/wing/draw'
import { Scene } from '@/games/poly/render'

const idle: w.Input = { x: 0, y: 0, fire: false, bomb: false, roll: false, boost: false }

/** Steers towards the nearest foe ahead that can be hurt and taps fire; bombs a boss now and then. */
function gunner(run: w.Run, frame: number): w.Input {
  const z = -run.dist
  const target = run.foes.filter(foe => !foe.armored && !foe.ghost && foe.z < z - 5).sort((a, b) => b.z - a.z)[0]
  const tx = target ? target.x : 0
  const ty = target ? target.y : 12
  const s = run.ship
  return { x: Math.abs(tx - s.x) > 0.6 ? Math.sign(tx - s.x) : 0, y: Math.abs(ty - s.y) > 0.6 ? Math.sign(ty - s.y) : 0, fire: frame % 6 < 3, bomb: run.bossUp && frame % 600 === 0, roll: false, boost: false }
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
    w.step(run, { ...idle, rollRight: true })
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

  it('can be flown through all six stages and bosses', () => {
    for (const level of ['easy', 'hard'] as const) {
      const run = w.newRun('WIN', level)
      const bosses: number[] = []
      const talk = new Set<string>()
      for (let i = 0; i < 60 * 60 * 30 && run.phase !== 'won'; i++) {
        run.ship.invuln = 1
        w.step(run, gunner(run, i))
        // The picture of every stage and boss is built without a fault, and with something in it.
        if (i % 90 === 0) {
          const frame = { solid: new Scene(64), see: new Scene(64) }
          buildFrame(run, frame, i / 60)
          expect(frame.solid.count).toBeGreaterThan(10)
        }
        for (const event of run.events) if (['armorDown', 'bossLow', 'rescue'].includes(event.kind)) talk.add(`${event.kind}${run.stageNo}`)
        if (run.events.some(event => event.kind === 'clear')) bosses.push(run.stageNo)
      }
      expect(bosses).toEqual([1, 2, 3, 4, 5, 6])
      expect(run.phase).toBe('won')
      // Every boss let its guard down and came near its end, and a wingmate called each stage.
      for (let n = 1; n <= 6; n++) for (const kind of ['armorDown', 'bossLow', 'rescue']) expect(talk).toContain(`${kind}${n}`)
    }
  }, 120_000)

  it('fires a bolt on each press, and charges while fire is held, locking on and homing in when let go', () => {
    const run = w.newRun('CHARGE', 'medium')
    run.foes = []
    w.step(run, { ...idle, fire: true })
    expect(run.shots.filter(shot => shot.kind === 'bolt').length).toBe(1)
    // A foe off to one side of the sights but near enough to lock.
    run.foes.push({ id: 999, kind: 'mine', x: run.ship.x + 6, y: run.ship.y, z: -run.dist - 80, vx: 0, vy: 0, vz: 0, hp: 9, max: 9, r: 1.8, age: 0, flash: 0, score: 80, s: {} })
    for (let i = 0; i < 70; i++) w.step(run, { ...idle, fire: true })
    expect(run.ship.charge).toBe(1)
    expect(run.ship.lock).toBe(999)
    // Held, it fires no more bolts: only the first is still on its way.
    expect(run.shots.filter(shot => shot.kind === 'bolt').length).toBeLessThanOrEqual(1)
    w.step(run, idle)
    expect(run.shots.some(shot => shot.kind === 'charge' && shot.target === 999)).toBe(true)
    expect(run.ship.charge).toBe(0)
    let hit = false
    for (let i = 0; i < 120 && !hit; i++) {
      w.step(run, idle)
      hit = run.events.some(event => event.kind === 'chargeHit')
    }
    expect(hit).toBe(true)
    // Ten points of a hit on a mine of nine: it is gone.
    expect(run.foes.some(foe => foe.id === 999)).toBe(false)
    expect(run.kills).toBe(1)
  })

  it('lets go of a charge not yet full without a shot', () => {
    const run = w.newRun('HALF', 'medium')
    for (let i = 0; i < 30; i++) w.step(run, { ...idle, fire: true })
    expect(run.ship.charge).toBeGreaterThan(0)
    expect(run.ship.charge).toBeLessThan(1)
    w.step(run, idle)
    expect(run.shots.some(shot => shot.kind === 'charge')).toBe(false)
    expect(run.ship.charge).toBe(0)
  })

  it('rolls to the left or the right, throwing the ship aside', () => {
    for (const [input, sign] of [[{ rollLeft: true }, -1], [{ rollRight: true }, 1]] as const) {
      const run = w.newRun('SIDE', 'medium')
      const x = run.ship.x
      w.step(run, { ...idle, ...input })
      expect(run.ship.rollDir).toBe(sign)
      for (let i = 0; i < 40; i++) w.step(run, idle)
      expect((run.ship.x - x) * sign).toBeGreaterThan(4)
    }
  })

  it('saves a wingmate whose hunters are shot down, and loses it when time runs out', () => {
    for (const save of [true, false]) {
      const run = w.newRun('MATE', 'medium')
      run.foes = []
      run.dist = 1350
      run.cue = run.stage.cues.findIndex(cue => cue.what === 'rescue')
      w.step(run, idle)
      expect(run.mates.length).toBe(1)
      expect(run.mates[0]!.who).toBe('bix')
      const kinds: string[] = []
      for (let i = 0; i < 60 * 20; i++) {
        run.ship.invuln = 1
        if (save) for (const foe of run.foes) if (foe.kind === 'hunter') foe.hp = 0.5
        w.step(run, save ? { ...idle, fire: i % 6 < 3, x: 0, y: 0 } : idle)
        if (save) for (const foe of run.foes) if (foe.kind === 'hunter') foe.dead = true
        kinds.push(...run.events.map(event => event.kind))
        if (kinds.includes('saved') || kinds.includes('mateHit')) break
      }
      expect(kinds).toContain(save ? 'saved' : 'mateHit')
    }
  })

  it('puts a boss before the squad on the radio, and keeps the squad from repeating itself', () => {
    const run = w.newRun('RADIO', 'medium')
    const radio = new Radio()
    radio.stage(1)
    expect(radio.queue.map(line => line.id)).toEqual(['brief1', 'chargeTip'])
    radio.hear([{ kind: 'boss' }], run, 0)
    expect(radio.queue[0]).toEqual({ id: 'b1intro', who: 'boss1' })
    radio.hear([{ kind: 'behind' }, { kind: 'behind' }], run, 1)
    expect(radio.queue.filter(line => line.id.startsWith('behind')).length).toBe(1)
    expect(radio.queue.length).toBeLessThanOrEqual(4)
    const first = radio.update(2, () => 3)
    expect(first?.who).toBe('boss1')
    expect(radio.update(3, () => 3)).toBeNull()
    radio.finish(3)
    expect(radio.update(3.7, () => 3)).not.toBeNull()
  })
})
