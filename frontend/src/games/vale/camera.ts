import type { World } from './logic'
import { groundOf, isLow, isSolid, solidAt, TILE } from './world'

type V3 = [number, number, number]

/**
 * The camera that follows Rook: it trails a little behind and ahead of where Rook runs, rises
 * with the ground but only partly with a jump, leans back when Rook is fast, frames a foe locked
 * on, comes in where a wall, a tree or a hill would come between, keeps over the ground, and
 * shakes when something hits hard. It turns as [World.camYaw] turns (by hand or by following).
 */
export class Rig {
  eye: V3 = [0, 0, 0]
  at: V3 = [0, 0, 0]
  fov = 1
  /** Which way is up for the camera: tipped a little into Rook's turns. */
  up: V3 = [0, 1, 0]
  private bank = 0
  private aiming = 0
  private lastAim = { yaw: 0, pitch: 0 }
  private dist = 9
  private floor = 0
  private ahead: [number, number] = [0, 0]
  private shake = 0
  private time = 0
  private area = ''

  /** A jolt, 0 to 1. */
  kick(amount: number) {
    this.shake = Math.min(1.2, Math.max(this.shake, amount))
  }

  step(w: World, dt: number) {
    const hero = w.hero
    const snap = this.area !== w.area.id
    this.area = w.area.id
    this.time += dt
    const vale = w.area.id === 'vale'
    // Up with the ground; with a jump, only a third of the way; down a drop at once.
    const want = hero.ground || hero.y < this.floor ? hero.y : this.floor + (hero.y - this.floor) * 0.35
    if (hero.ground) this.floor = hero.y
    const k = (rate: number) => (snap ? 1 : 1 - Math.exp(-dt * rate))
    const speed = Math.hypot(hero.vx, hero.vz)
    this.ahead[0] += (hero.vx * 0.28 - this.ahead[0]) * k(3)
    this.ahead[1] += (hero.vz * 0.28 - this.ahead[1]) * k(3)
    const locked = w.lock !== undefined ? w.foes.find(foe => foe.id === w.lock) : undefined
    // At a run, the view bobs a little with Rook's stride.
    const bob = hero.ground ? Math.sin(hero.walk * 4.4) * 0.05 * hero.run : 0
    let target: V3 = [hero.x + this.ahead[0], want + 1.5 + bob, hero.z + this.ahead[1]]
    let extra = 0
    if (locked) {
      const ly = locked.g + locked.y + (locked.kind === 'mother' ? 3 : 0.8)
      target = [hero.x + (locked.x - hero.x) * 0.38, want + 1.4 + (ly - want) * 0.25, hero.z + (locked.z - hero.z) * 0.38]
      extra = Math.min(6, Math.hypot(locked.x - hero.x, locked.z - hero.z) * 0.3)
    }
    this.at[0] += (target[0] - this.at[0]) * k(9)
    this.at[1] += (target[1] - this.at[1]) * k(6)
    this.at[2] += (target[2] - this.at[2]) * k(9)
    // How far back: the usual, zoomed, farther when fast or framing a foe, nearer where something is in the way.
    const far = (vale ? 9.5 : 8) * w.camZoom + extra + Math.min(2, speed * 0.12)
    const pitch = w.camPitch + (locked ? 0.06 : 0) + (hero.act === 'roll' ? -0.04 : 0)
    const yaw = w.camYaw
    const dir: V3 = [-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]
    let room = far
    for (let s = 1.2; s <= far; s += 0.4) {
      const x = this.at[0] + dir[0] * s
      const y = this.at[1] + dir[1] * s
      const z = this.at[2] + dir[2] * s
      const tile = w.area.rows[Math.floor(z / TILE)]?.[Math.floor(x / TILE)]
      const wall = isSolid(tile) && !isLow(tile) && tile !== '~' && (vale ? tile !== '#' || y < 7 : y < 5.8)
      if (wall || groundOf(w.area, x, z) > y - 0.4) {
        room = Math.max(1.6, s - 0.6)
        break
      }
    }
    this.dist += (room - this.dist) * (room < this.dist ? k(14) : k(2.2))
    const d = this.dist
    const eye: V3 = [this.at[0] + dir[0] * d, this.at[1] + dir[1] * d, this.at[2] + dir[2] * d]
    eye[1] = Math.max(eye[1], groundOf(w.area, eye[0], eye[2]) + 0.8)
    // Aiming by hand: over Rook's right shoulder, looking along the aim.
    this.aiming += ((w.aim ? 1 : 0) - this.aiming) * k(8)
    if (this.aiming > 0.01) {
      const aim = w.aim ?? this.lastAim
      this.lastAim = aim
      // A bomb is lobbed high, but the camera looks a little down, toward where it will fall.
      const view = w.p.item === 'bombs' ? -0.2 + aim.pitch * 0.2 : aim.pitch
      const fx = Math.sin(aim.yaw) * Math.cos(view)
      const fz = Math.cos(aim.yaw) * Math.cos(view)
      const fy = Math.sin(view)
      // Right of the way Rook faces.
      const rx = -Math.cos(aim.yaw)
      const rz = Math.sin(aim.yaw)
      // Brought in toward Rook where a wall or a trunk stands behind.
      let back = 1
      while (back > 0.2 && solidAt(w.area, hero.x + (rx * 1.0 - fx * 3.1) * back, hero.z + (rz * 1.0 - fz * 3.1) * back, 0.3)) back -= 0.15
      const shoulder: V3 = [hero.x + (rx * 1.0 - fx * 3.1) * back, hero.y + 2.1 - fy * 3.1 * back, hero.z + (rz * 1.0 - fz * 3.1) * back]
      shoulder[1] = Math.max(shoulder[1], groundOf(w.area, shoulder[0], shoulder[2]) + 0.5)
      const look: V3 = [hero.x + fx * 30, hero.y + 1.2 + fy * 30, hero.z + fz * 30]
      const a = this.aiming
      for (let i = 0; i < 3; i++) {
        eye[i] = eye[i]! + (shoulder[i]! - eye[i]!) * a
        this.at[i] = this.at[i]! + (look[i]! - this.at[i]!) * a
      }
    }
    // The shake: quick, small, fading.
    this.shake *= Math.exp(-dt * 5)
    const s = this.shake * 0.35
    const t = this.time * 40
    this.eye = [eye[0] + Math.sin(t) * s, eye[1] + Math.sin(t * 1.3 + 1) * s, eye[2] + Math.cos(t * 0.9) * s]
    const fov = w.aim ? 0.8 : hero.act === 'roll' || (!hero.ground && speed > 9) ? 1.1 : 1 + hero.run * 0.06
    this.fov += (fov - this.fov) * k(5)
    // Leaning into a turn: up tips toward the side Rook turns to (a turn to the right lowers the face's angle).
    const bank = locked || w.camHold > 0 ? 0 : Math.max(-0.045, Math.min(0.045, -hero.turn * 0.012 * (0.4 + hero.run)))
    this.bank += (bank - this.bank) * k(4)
    this.up = [-Math.cos(yaw) * this.bank, 1, Math.sin(yaw) * this.bank]
  }
}
