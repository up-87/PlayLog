import { BALL, BOX, CONE, rgb, type Rgb, type Scene } from '../poly/render'
import type { Event } from './logic'

/**
 * What flies about for a moment and means nothing to the game: dust, sparks, leaves, shards,
 * smoke and fire. Made from the game's events, moved and drawn by the view alone.
 */

type Bit = {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  life: number
  age: number
  size: number
  color: Rgb
  /** How much gravity pulls it: 1 falls, 0 floats, below 0 rises. */
  fall: number
  shape: number
  glow: number
  /** Seen through, fading as it goes; or solid, shrinking. */
  see: boolean
  spin: number
}

const DUST = rgb('#d8c8a8')
const SPARK = rgb('#fff2a0')
const LEAF = rgb('#5aa040')
const LEAF2 = rgb('#7ac05a')
const SHARD = rgb('#b06a3a')
const SMOKE = rgb('#d0d0d8')
const FIRE = rgb('#ffb040')
const FIRE2 = rgb('#ff5a1a')
const SPLAT = rgb('#5ad06a')
const ROCK = rgb('#8a8278')

export class Fx {
  bits: Bit[] = []
  private seed = 1

  private random() {
    this.seed = (this.seed * 16807) % 2147483647
    return this.seed / 2147483647
  }

  private spray(n: number, x: number, y: number, z: number, o: { speed: number; up: number; life: number; size: number; color: Rgb | Rgb[]; fall?: number; shape?: number; glow?: number; see?: boolean; spread?: number }) {
    for (let k = 0; k < n; k++) {
      const a = this.random() * Math.PI * 2
      const s = o.speed * (0.4 + this.random() * 0.6)
      const spread = o.spread ?? 0.3
      const colors = Array.isArray(o.color) ? o.color : [o.color]
      this.bits.push({
        x: x + Math.sin(a) * spread * this.random(),
        y,
        z: z + Math.cos(a) * spread * this.random(),
        vx: Math.sin(a) * s,
        vy: o.up * (0.5 + this.random() * 0.7),
        vz: Math.cos(a) * s,
        life: o.life * (0.7 + this.random() * 0.6),
        age: 0,
        size: o.size * (0.7 + this.random() * 0.6),
        color: colors[Math.floor(this.random() * colors.length)]!,
        fall: o.fall ?? 1,
        shape: o.shape ?? BOX,
        glow: o.glow ?? 0,
        see: o.see ?? false,
        spin: this.random() * 6,
      })
    }
  }

  /** Bits for what just happened. */
  hear(events: readonly Event[], heroAt: { x: number; y: number; z: number }) {
    for (const e of events) {
      const x = e.x ?? heroAt.x
      const z = e.z ?? heroAt.z
      const y = e.y ?? heroAt.y
      switch (e.kind) {
        case 'jump':
          this.spray(5, x, y + 0.1, z, { speed: 2.5, up: 0.5, life: 0.4, size: 0.35, color: DUST, see: true, fall: -0.1, shape: BALL })
          break
        case 'step':
          this.spray(2, x, y + 0.05, z, { speed: 0.8, up: 0.5, life: 0.45, size: 0.28, color: DUST, see: true, fall: -0.1, shape: BALL, spread: 0.2 })
          break
        case 'skid':
          this.spray(9, x, y + 0.1, z, { speed: 3.5, up: 0.7, life: 0.55, size: 0.42, color: DUST, see: true, fall: -0.1, shape: BALL, spread: 0.5 })
          break
        case 'longJump':
        case 'roll':
          this.spray(7, x, y + 0.1, z, { speed: 3, up: 0.8, life: 0.5, size: 0.4, color: DUST, see: true, fall: -0.1, shape: BALL })
          break
        case 'land':
          this.spray(e.text === 'hard' ? 14 : 8, x, y + 0.1, z, { speed: e.text === 'hard' ? 6 : 4, up: 0.6, life: 0.5, size: 0.45, color: DUST, see: true, fall: -0.1, shape: BALL, spread: 0.6 })
          break
        case 'hit':
          this.spray(10, x, y, z, { speed: 7, up: 5, life: 0.35, size: 0.18, color: SPARK, glow: 1 })
          break
        case 'clink':
        case 'block':
          this.spray(8, x, y, z, { speed: 6, up: 4, life: 0.3, size: 0.14, color: [SPARK, rgb('#ffffff')], glow: 1 })
          break
        case 'poof':
          this.spray(10, x, y + 0.6, z, { speed: 3, up: 2.5, life: 0.7, size: 0.8, color: SMOKE, see: true, fall: -0.4, shape: BALL, spread: 0.8 })
          if (e.text === 'blob') this.spray(10, x, y + 0.6, z, { speed: 6, up: 6, life: 0.6, size: 0.3, color: SPLAT, shape: BALL })
          break
        case 'cut':
          this.spray(e.text === 'v' ? 6 : 9, x, y + 0.6, z, { speed: 4, up: 5, life: 0.7, size: 0.25, color: e.text === 'v' ? [rgb('#e8c84a'), LEAF] : [LEAF, LEAF2], spread: 1.2 })
          break
        case 'bush':
          this.spray(14, x, y + 1, z, { speed: 5, up: 6, life: 0.8, size: 0.3, color: [LEAF, LEAF2, rgb('#3a7a3a')], spread: 1.2 })
          break
        case 'pot':
          this.spray(12, x, y + 0.7, z, { speed: 5, up: 6, life: 0.8, size: 0.3, color: [SHARD, rgb('#8a4a2a')] })
          break
        case 'rubble':
          this.spray(18, x, y + 1.5, z, { speed: 7, up: 9, life: 1.1, size: 0.6, color: [ROCK, rgb('#6a625a'), rgb('#a09888')], spread: 1.5 })
          break
        case 'boom':
          this.spray(16, x, y + 0.8, z, { speed: 7, up: 5, life: 0.5, size: 0.9, color: [FIRE, FIRE2, SPARK], glow: 1, see: true, fall: -0.3, shape: BALL })
          this.spray(14, x, y + 1, z, { speed: 4, up: 3, life: 1.3, size: 1.3, color: [SMOKE, rgb('#8a8a90')], see: true, fall: -0.5, shape: BALL, spread: 1 })
          this.spray(10, x, y + 0.5, z, { speed: 9, up: 9, life: 0.9, size: 0.2, color: SPARK, glow: 1 })
          break
        case 'stun':
        case 'stunFoe':
          this.spray(6, x, y, z, { speed: 3, up: 3, life: 0.5, size: 0.2, color: rgb('#ffe03a'), glow: 1, shape: CONE })
          break
        case 'pick':
          this.spray(8, x, y, z, { speed: 2.5, up: 4, life: 0.5, size: 0.16, color: e.text === 'heart' ? rgb('#ff8aa0') : e.text?.startsWith('piece') ? rgb('#ff5a7a') : SPARK, glow: 1, fall: 0.2 })
          break
        case 'hurt':
          this.spray(8, x, y + 1.2, z, { speed: 5, up: 4, life: 0.4, size: 0.2, color: rgb('#ff4a4a'), glow: 1 })
          break
        case 'thud':
          this.spray(5, x, y, z, { speed: 3, up: 2, life: 0.35, size: 0.25, color: DUST, see: true, shape: BALL })
          break
        case 'bossDown':
          this.spray(30, x, y + 3, z, { speed: 9, up: 8, life: 1.4, size: 0.5, color: [FIRE, rgb('#c05a8a'), SPARK], glow: 1, fall: 0.3, spread: 2 })
          break
      }
    }
  }

  /** Smoke from a chimney, the waterfall's spray: a bit now and then. */
  puff(x: number, y: number, z: number, kind: 'smoke' | 'spray' | 'ember') {
    if (kind === 'smoke') this.spray(1, x, y, z, { speed: 0.4, up: 1.4, life: 3, size: 1, color: rgb('#e8e8ee'), see: true, fall: -0.05, shape: BALL })
    else if (kind === 'spray') this.spray(1, x, y, z, { speed: 1.6, up: 2, life: 0.9, size: 0.7, color: rgb('#e8f4ff'), see: true, fall: 0.3, shape: BALL, spread: 2 })
    else this.spray(1, x, y, z, { speed: 0.3, up: 1, life: 1.2, size: 0.12, color: FIRE, glow: 1, fall: -0.4 })
  }

  step(dt: number) {
    for (const bit of this.bits) {
      bit.age += dt
      bit.vy -= 22 * bit.fall * dt
      bit.x += bit.vx * dt
      bit.y += bit.vy * dt
      bit.z += bit.vz * dt
      const drag = bit.see ? 0.9 : 0.98
      bit.vx *= drag
      bit.vz *= drag
    }
    this.bits = this.bits.filter(bit => bit.age < bit.life)
    if (this.bits.length > 600) this.bits.splice(0, this.bits.length - 600)
  }

  draw(solid: Scene, see: Scene) {
    for (const bit of this.bits) {
      const t = bit.age / bit.life
      if (bit.see) {
        const size = bit.size * (0.6 + t * 0.9)
        see.add(bit.shape, bit.x, bit.y, bit.z, size, size, size, bit.color, 0, 0, 0, 0.55 * (1 - t), bit.glow)
      } else {
        const size = bit.size * (1 - t * 0.7)
        solid.add(bit.shape, bit.x, bit.y, bit.z, size, size, size, bit.color, bit.spin + t * 8, t * 5, 0, 1, bit.glow)
      }
    }
  }

  clear() {
    this.bits = []
  }
}
