import { describe, expect, it } from 'vitest'
import * as l from '@/games/lance/logic'
import { H, W } from '@/games/shmup/core'

const idle: l.Input = { x: 0, y: 0, fire: false, pod: false }

/** Runs [frames] steps with the ship kept safe, steering by [steer]. */
function fly(run: l.Run, frames: number, steer: (run: l.Run, frame: number) => l.Input = () => idle, safe = true) {
  for (let i = 0; i < frames && run.phase !== 'over' && run.phase !== 'won'; i++) {
    if (safe) run.ship.invuln = 1
    l.step(run, steer(run, i))
  }
}

/** Stays in the open middle of the screen, level with the nearest foe, firing pellets. */
function gunner(run: l.Run, frame: number): l.Input {
  const target = run.foes.filter(foe => !foe.armored && foe.x > run.ship.x).sort((a, b) => a.x - b.x)[0]
  const wantY = target ? target.y : H / 2
  const wantX = 60
  return { x: Math.sign(wantX - run.ship.x) * (Math.abs(wantX - run.ship.x) > 3 ? 1 : 0), y: Math.abs(wantY - run.ship.y) > 2 ? Math.sign(wantY - run.ship.y) : 0, fire: frame % 6 < 3, pod: false }
}

describe('Void Lance', () => {
  it('lays the same stages for the same code', () => {
    expect(l.makeStage(2, 'SEED')).toEqual(l.makeStage(2, 'SEED'))
    expect(l.makeStage(2, 'SEED').walls).not.toEqual(l.makeStage(2, 'OTHER').walls)
  })

  it('leaves room to fly through every wall', () => {
    for (const n of [1, 2, 3]) {
      const stage = l.makeStage(n, 'ROOM')
      const walls = stage.walls!
      for (let k = 0; k < walls.top.length; k++) expect(H - walls.top[k]! - walls.bottom[k]!).toBeGreaterThanOrEqual(56)
    }
  })

  it('fires a pellet on a tap and a lance through foes when charged', () => {
    const run = l.newRun('FIRE', 'medium')
    l.step(run, { ...idle, fire: true })
    expect(run.shots.some(shot => shot.kind === 'pellet')).toBe(true)
    run.shots = []
    fly(run, 90, () => ({ ...idle, fire: true }))
    expect(run.ship.charge).toBeGreaterThan(0.9)
    l.step(run, idle)
    const lance = run.shots.find(shot => shot.kind === 'lance')!
    expect(lance.pierce).toBe(true)
    expect(lance.dmg).toBeGreaterThan(10)
  })

  it('clamps the pod to the side that touches, launches it and calls it back', () => {
    const run = l.newRun('POD', 'medium')
    run.ship.x = 100
    run.ship.y = 90
    run.pod = { x: 80, y: 90, state: 'away', vx: 0, vy: 0, recall: false }
    fly(run, 30)
    expect(run.pod.state).toBe('back')
    l.step(run, { ...idle, pod: true })
    expect(run.pod.state).toBe('free')
    fly(run, 60)
    expect(run.pod.x).toBeLessThan(run.ship.x)
    l.step(run, { ...idle, pod: true })
    fly(run, 120)
    expect(['front', 'back']).toContain(run.pod.state)
    // It soaks up bullets.
    run.foeShots.push({ x: run.pod.x, y: run.pod.y, vx: 0, vy: 0, r: 2, kind: 'pellet', life: 5 })
    fly(run, 1)
    expect(run.foeShots.length).toBe(0)
  })

  it('loses the ship to a bullet and brings it back at the checkpoint', () => {
    const run = l.newRun('HIT', 'medium')
    run.ship.invuln = 0
    run.foeShots.push({ x: run.ship.x, y: run.ship.y, vx: 0, vy: 0, r: 2, kind: 'pellet', life: 5 })
    l.step(run, idle)
    expect(run.phase).toBe('dying')
    fly(run, 150, undefined, false)
    expect(run.phase).toBe('play')
    expect(run.lives).toBe(l.RULES.medium.lives - 1)
  })

  it('can be flown through all three stages and bosses by a steady gunner', () => {
    for (const level of ['easy', 'hard'] as const) {
      const run = l.newRun('WIN', level)
      fly(run, 60 * 60 * 12, gunner)
      expect(run.phase).toBe('won')
      expect(run.score).toBeGreaterThan(30000)
      expect(run.ship.x).toBeLessThanOrEqual(W)
    }
  })
})
