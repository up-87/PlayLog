import { BALL, BOX, MAT, rgb, type Rgb, type Scene } from '../poly/render'
import { BLOWS } from './data'
import { type BeastState, partsOf, type World } from './logic'
import { heightAt } from './world'

/** Ashen Hunt's sparks and weather: blood and sparks where blows land, dust where beasts slam, fire and ash, rain. */

type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; max: number; size: number; color: Rgb; glow: number; fall: number }

const SPARK = rgb('#ffc060')
const BLOOD = rgb('#7a0e0e')
const DUST = rgb('#5a5048')
const FIRE = rgb('#ff8a2a')
const SMOKE = rgb('#2a2422')
const RAIN = rgb('#8a9ab0')
const ASH = rgb('#9a8a80')
const EMBER = rgb('#ff6a20')

export class Fx {
  bits: Bit[] = []
  private rng = 1

  private random() {
    this.rng = (this.rng * 16807) % 2147483647
    return this.rng / 2147483647
  }

  private add(bit: Omit<Bit, 'max'>) {
    if (this.bits.length > 700) this.bits.shift()
    this.bits.push({ ...bit, max: bit.life })
  }

  hit(x: number, y: number, z: number, big: boolean) {
    for (let k = 0; k < (big ? 18 : 9); k++) {
      const a = this.random() * Math.PI * 2
      const up = this.random()
      const speed = 2 + this.random() * (big ? 6 : 3.5)
      this.add({ x, y, z, vx: Math.cos(a) * speed, vy: 1 + up * 4, vz: Math.sin(a) * speed, life: 0.3 + this.random() * 0.4, size: 0.06 + this.random() * 0.08, color: k % 3 ? BLOOD : SPARK, glow: k % 3 ? 0 : 1, fall: 12 })
    }
  }

  quake(x: number, z: number, y: number, power: number) {
    for (let k = 0; k < 24 * power; k++) {
      const a = this.random() * Math.PI * 2
      const r = this.random() * 3
      this.add({ x: x + Math.cos(a) * r, y: y + 0.2, z: z + Math.sin(a) * r, vx: Math.cos(a) * 3, vy: 1 + this.random() * 2, vz: Math.sin(a) * 3, life: 0.8 + this.random() * 0.6, size: 0.3 + this.random() * 0.4, color: DUST, glow: 0, fall: 1.5 })
    }
  }

  /** What the beasts are doing that throws off sparks: fire breath, a charge's dust. */
  beasts(w: World, dt: number) {
    for (const beast of w.beasts) this.beast(w, beast, dt)
  }

  private beast(w: World, b: BeastState, dt: number) {
    if (b.act === 'breath' && b.t > BLOWS.breath.windup && b.t < BLOWS.breath.windup + BLOWS.breath.active) {
      const head = partsOf(b).head
      const y = heightAt(w.place, head.x, head.z) + 2
      for (let k = 0; k < 5; k++) {
        const spread = (this.random() - 0.5) * 0.7
        const speed = 10 + this.random() * 4
        this.add({ x: head.x, y, z: head.z, vx: Math.sin(b.face + spread) * speed, vy: -1 + this.random() * 1.5, vz: Math.cos(b.face + spread) * speed, life: 0.55 + this.random() * 0.25, size: 0.4 + this.random() * 0.4, color: k % 2 ? FIRE : EMBER, glow: 1, fall: -1 })
      }
    }
    if (b.act === 'charge' && b.t > BLOWS.charge.windup && this.random() < dt * 30) {
      const y = heightAt(w.place, b.x, b.z)
      this.add({ x: b.x + (this.random() - 0.5) * 2, y: y + 0.2, z: b.z + (this.random() - 0.5) * 2, vx: 0, vy: 1.5, vz: 0, life: 0.8, size: 0.5, color: DUST, glow: 0, fall: 0.5 })
    }
  }

  /** The air of the place round the hunter: rain in the wood and the town, ash and embers in the rift, motes over the mire. */
  weather(w: World, dt: number) {
    const h = w.hunter
    const id = w.place.id
    const rate = id === 'rift' ? 40 : id === 'mire' ? 6 : 90
    for (let k = 0; k < rate * dt * 2; k++) {
      const x = h.x + (this.random() - 0.5) * 36
      const z = h.z + (this.random() - 0.5) * 36
      const y = h.y + 6 + this.random() * 8
      if (id === 'rift') this.add({ x, y, z, vx: 0.6, vy: -1, vz: 0.3, life: 6, size: 0.06 + this.random() * 0.06, color: this.random() < 0.15 ? EMBER : ASH, glow: this.random() < 0.15 ? 1 : 0, fall: 0 })
      else if (id === 'mire') this.add({ x, y: h.y + 0.5 + this.random() * 2, z, vx: 0, vy: 0.15, vz: 0, life: 3, size: 0.07, color: rgb('#b8e070'), glow: 1, fall: 0 })
      else this.add({ x, y, z, vx: -1, vy: -18, vz: 0, life: 0.9, size: 0.02, color: RAIN, glow: 0, fall: 0 })
    }
  }

  step(dt: number) {
    for (const bit of this.bits) {
      bit.life -= dt
      bit.vy -= bit.fall * dt
      bit.x += bit.vx * dt
      bit.y += bit.vy * dt
      bit.z += bit.vz * dt
    }
    this.bits = this.bits.filter(bit => bit.life > 0)
  }

  draw(see: Scene) {
    for (const bit of this.bits) {
      const fade = Math.min(1, bit.life / bit.max * 2)
      if (bit.color === RAIN) see.add(BOX, bit.x, bit.y, bit.z, 0.02, 0.6, 0.02, bit.color, 0, 0, 0.05, 0.35, 0, MAT.plain)
      else see.add(BALL, bit.x, bit.y, bit.z, bit.size, bit.size, bit.size, bit.color === FIRE || bit.color === EMBER ? bit.color : bit.color, 0, 0, 0, (bit.color === DUST || bit.color === SMOKE ? 0.4 : 0.9) * fade, bit.glow, MAT.plain)
    }
  }
}
