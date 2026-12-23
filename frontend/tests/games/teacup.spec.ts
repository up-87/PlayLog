import { describe, expect, it } from 'vitest'
import { H } from '@/games/shmup/core'
import * as tc from '@/games/teacup/logic'

const idle: tc.Input = { x: 0, y: 0, fire: false, bomb: false }

/** Level with the nearest foe, firing all the time. */
function gunner(run: tc.Run): tc.Input {
  const target = run.foes.filter(foe => !foe.armored && foe.x > run.ship.x).sort((a, b) => a.x - b.x)[0]
  const pickup = run.pickups[0]
  const wantY = pickup && pickup.x < 200 ? pickup.y : target ? target.y : H / 2
  return { x: Math.abs(60 - run.ship.x) > 3 ? Math.sign(60 - run.ship.x) : 0, y: Math.abs(wantY - run.ship.y) > 2 ? Math.sign(wantY - run.ship.y) : 0, fire: true, bomb: false }
}

describe('Teacup Squadron', () => {
  it('starts on the pick screen and takes off with the ship chosen', () => {
    const run = tc.newRun('PICK', 'medium')
    expect(run.phase).toBe('pick')
    tc.step(run, { ...idle, right: true })
    expect(run.craft).toBe('toaster')
    tc.step(run, { ...idle, left: true })
    tc.step(run, { ...idle, left: true })
    expect(run.craft).toBe('duck')
    tc.step(run, { ...idle, fire: true })
    expect(run.phase).toBe('play')
  })

  it('sweetens the ship a step a sugar cube: speed, two shots, buddies, a shield', () => {
    const run = tc.newRun('SUGAR', 'medium', 'teapot')
    const fire = () => {
      run.shots = []
      run.ship.cool = 0
      tc.step(run, { ...idle, fire: true })
      return run.shots.filter(shot => shot.kind === 'steam').length
    }
    expect(fire()).toBe(1)
    for (let k = 0; k < 5; k++) run.pickups.push({ x: run.ship.x, y: run.ship.y, vx: 0, vy: 0, kind: 'sugar', age: 0 })
    tc.step(run, idle)
    expect(run.ship.sugar).toBe(5)
    expect(run.ship.shield).toBe(true)
    expect(run.buddies.length).toBe(2)
    expect(fire()).toBe(3)
    // The shield takes one hit.
    run.ship.invuln = 0
    run.foeShots.push({ x: run.ship.x, y: run.ship.y, vx: 0, vy: 0, r: 2, kind: 'pellet', life: 3 })
    tc.step(run, idle)
    expect(run.phase).toBe('play')
    expect(run.ship.shield).toBe(false)
  })

  it('keeps the daft fortunes off the easy level', () => {
    const run = tc.newRun('LUCK', 'easy', 'duck')
    for (let k = 0; k < 60; k++) {
      run.pickups.push({ x: run.ship.x, y: run.ship.y, vx: 0, vy: 0, kind: 'cookie', age: 0 })
      tc.step(run, idle)
      expect(['slow', 'flip', 'hiccup']).not.toContain(run.ship.effect)
    }
  })

  it('the kettle clears the bullets, then must refill', () => {
    const run = tc.newRun('KETTLE', 'medium', 'toaster')
    run.foeShots.push({ x: 200, y: 50, vx: 0, vy: 0, r: 2, kind: 'pellet', life: 3 })
    tc.step(run, { ...idle, bomb: true })
    expect(run.foeShots.length).toBe(0)
    run.foeShots.push({ x: 200, y: 50, vx: 0, vy: 0, r: 2, kind: 'pellet', life: 3 })
    tc.step(run, { ...idle, bomb: true })
    expect(run.foeShots.length).toBe(1)
  })

  it('every ship can beat all three bosses', () => {
    for (const craft of tc.CRAFTS) {
      const run = tc.newRun('WIN', 'hard', craft)
      const said: string[] = []
      for (let i = 0; i < 60 * 60 * 12 && run.phase !== 'won'; i++) {
        run.ship.invuln = 1
        tc.step(run, gunner(run))
        for (const event of run.events) if (event.kind === 'quip') said.push(event.text!)
      }
      expect(run.phase).toBe('won')
      expect(said).toContain('gateau.hello')
      expect(said).toContain('whiskers.wake')
      expect(said).toContain('moon.bye')
    }
  })
})
