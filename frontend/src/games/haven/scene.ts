import { FLOATS, pushBox } from './mesh'
import { daylight, DAY, isBlock, type Game } from './sim'
import { tileUv } from './textures'
import { BLOCKS, blockAt, lightAt, TILE } from './world'

/**
 * What moves in Blockhaven, built anew each frame as boxes: the critters, the things dropped, the
 * puffs, the clouds and the sun or moon, the cracks in a block being broken and the frame round the
 * block aimed at. Also the sky's colour at the hour.
 */

type Rgb = readonly [number, number, number]

class Floats {
  data = new Float32Array(FLOATS * 6 * 6 * 400)
  length = 0
  push(...values: number[]) {
    if (this.length + values.length > this.data.length) {
      const grown = new Float32Array(this.data.length * 2)
      grown.set(this.data)
      this.data = grown
    }
    for (const value of values) this.data[this.length++] = value
  }
}
const out = new Floats()
const WHITE = tileUv(TILE.white)

const ITEM_COLORS: Record<number, Rgb> = {
  100: [0.55, 0.38, 0.2], 101: [0.12, 0.12, 0.12], 102: [0.88, 0.88, 0.88], 103: [0.95, 0.78, 0.2], 104: [0.3, 0.9, 0.85], 105: [0.85, 0.2, 0.22], 106: [0.75, 0.3, 0.28],
}

/** The sky's colour and the daylight at [clock]: blue by day, orange at dusk and dawn, deep blue at night. */
export function skyAt(clock: number): { daylight: number; clear: Rgb } {
  const light = daylight(clock)
  const t = (clock / DAY) % 1
  const day: Rgb = [0.53, 0.74, 0.98]
  const night: Rgb = [0.02, 0.03, 0.08]
  const k = (light - 0.15) / 0.85
  let clear: Rgb = [night[0] + (day[0] - night[0]) * k, night[1] + (day[1] - night[1]) * k, night[2] + (day[2] - night[2]) * k]
  // A blush of orange round sunset and sunrise.
  const dusk = Math.max(0, 1 - Math.abs(t - 0.56) / 0.06) + Math.max(0, 1 - Math.abs(t - 0.98) / 0.04) + Math.max(0, 1 - Math.abs(t + 1 - 0.98) / 0.04)
  if (dusk > 0) clear = [clear[0] + (0.95 - clear[0]) * dusk * 0.55, clear[1] + (0.55 - clear[1]) * dusk * 0.45, clear[2] + (0.35 - clear[2]) * dusk * 0.4]
  return { daylight: light, clear }
}

/** Everything that moves this frame, as corners for the renderer. */
export function movingScene(game: Game, time: number, eye: readonly [number, number, number], target?: { x: number; y: number; z: number }): Float32Array {
  out.length = 0
  if (target) outline(target)
  const lit = (x: number, y: number, z: number) => {
    const [s, l] = lightAt(game.world, Math.floor(x), Math.floor(y), Math.floor(z))
    return [s / 15, l / 15] as const
  }

  for (const c of game.critters) {
    const [s, l] = lit(c.x, c.y + 0.5, c.z)
    const flash = c.hurt > 0 ? 1.6 : 1
    const fx = Math.cos(c.yaw)
    const fz = Math.sin(c.yaw)
    const walk = Math.sin(time * 9 + c.id) * Math.min(1, Math.hypot(c.vx, c.vz)) * 0.12
    if (c.kind === 'woolie') {
      const wool = BLOCKS[c.wool]!.tiles[1]
      const body = tileUv(wool)
      // Legs, a fleecy body, a dark face in front.
      for (const [a, b] of [[0.25, 0.22], [0.25, -0.22], [-0.25, 0.22], [-0.25, -0.22]] as const) {
        const lx = c.x + fx * a - fz * b
        const lz = c.z + fz * a + fx * b
        const swing = (a > 0 === b > 0 ? 1 : -1) * walk
        pushBox(out, lx - 0.08 + fx * swing, c.y, lz - 0.08 + fz * swing, lx + 0.08 + fx * swing, c.y + 0.45, lz + 0.08 + fz * swing, [0.25 * flash, 0.2 * flash, 0.18 * flash], s, l, WHITE, c.yaw)
      }
      pushBox(out, c.x - 0.45, c.y + 0.4, c.z - 0.3, c.x + 0.45, c.y + 0.95, c.z + 0.3, [flash, flash, flash], s, l, body, c.yaw, c.x, c.z)
      const hx = c.x + fx * 0.52
      const hz = c.z + fz * 0.52
      pushBox(out, hx - 0.17, c.y + 0.7, hz - 0.17, hx + 0.17, c.y + 1.08, hz + 0.17, [0.32 * flash, 0.26 * flash, 0.22 * flash], s, l, WHITE, c.yaw)
      for (const side of [-1, 1]) {
        const ex = hx + fx * 0.17 - fz * side * 0.09
        const ez = hz + fz * 0.17 + fx * side * 0.09
        pushBox(out, ex - 0.035, c.y + 0.92, ez - 0.035, ex + 0.035, c.y + 0.99, ez + 0.035, [0.05, 0.05, 0.05], 1, 1, WHITE)
      }
    } else {
      // A shade: a dark hooded blob that bobs, with two eyes that glow.
      const bob = Math.abs(Math.sin(time * 5 + c.id)) * 0.12
      const dark: Rgb = [0.22 * flash, 0.1 * flash, 0.3 * flash]
      pushBox(out, c.x - 0.33, c.y + bob, c.z - 0.33, c.x + 0.33, c.y + 1.1 + bob, c.z + 0.33, dark, s, l, WHITE, c.yaw, c.x, c.z)
      pushBox(out, c.x - 0.28, c.y + 1.1 + bob, c.z - 0.28, c.x + 0.28, c.y + 1.48 + bob, c.z + 0.28, [dark[0] * 0.8, dark[1] * 0.8, dark[2] * 0.8], s, l, WHITE, c.yaw, c.x, c.z)
      for (const side of [-1, 1]) {
        const ex = c.x + fx * 0.29 - fz * side * 0.12
        const ez = c.z + fz * 0.29 + fx * side * 0.12
        pushBox(out, ex - 0.05, c.y + 1.22 + bob, ez - 0.05, ex + 0.05, c.y + 1.32 + bob, ez + 0.05, [2.4, 1.4, 3], 1, 1, WHITE)
      }
    }
  }

  for (const drop of game.drops) {
    const [s, l] = lit(drop.x, drop.y + 0.2, drop.z)
    const spin = time * 2 + drop.id
    const bob = Math.sin(time * 3 + drop.id) * 0.06 + 0.1
    const r = isBlock(drop.item) ? 0.14 : 0.1
    const uv = isBlock(drop.item) ? tileUv(BLOCKS[drop.item]!.tiles[1]) : WHITE
    const color = isBlock(drop.item) ? ([1, 1, 1] as Rgb) : (ITEM_COLORS[drop.item] ?? [0.7, 0.6, 0.5])
    pushBox(out, drop.x - r, drop.y + bob, drop.z - r, drop.x + r, drop.y + bob + r * 2, drop.z + r, color, s, l, uv, spin)
  }

  for (const puff of game.puffs) {
    const size = 0.12 * (1 - puff.age / 0.8)
    const y = puff.y + puff.age * 1.2
    pushBox(out, puff.x - size, y, puff.z - size, puff.x + size, y + size * 2, puff.z + size, puff.color, 1, 0.6, WHITE)
  }

  // The block being broken: cracks over its faces; the block aimed at: a dark frame.
  const b = game.breaking
  if (b) {
    const stage = Math.min(9, Math.floor(b.done * 10))
    const e = 0.004
    const [s, l] = lit(b.x + 0.5, b.y + 1.2, b.z + 0.5)
    pushBox(out, b.x - e, b.y - e, b.z - e, b.x + 1 + e, b.y + 1 + e, b.z + 1 + e, [1, 1, 1], Math.max(s, 0.6), l, tileUv(TILE.crack0 + stage))
  }

  // Clouds drifting west, high up; the sun or the moon.
  const drift = (time * 0.6) % 256
  for (let k = 0; k < 14; k++) {
    const cx = ((k * 53 + drift) % 192) - 32
    const cz = (k * 97) % 160 - 16
    const w = 6 + (k % 4) * 3
    const d = 4 + (k % 3) * 3
    const day = daylight(game.clock)
    pushBox(out, cx, 54, cz, cx + w, 55, cz + d, [day * 1.15, day * 1.15, day * 1.2], 1, 0, WHITE)
  }
  const t = (game.clock / DAY) % 1
  const angle = t * Math.PI * 2 + Math.PI * 0.08
  const sunX = eye[0] + Math.cos(angle) * 40
  const sunY = eye[1] + Math.sin(angle) * 40
  const moonX = eye[0] - Math.cos(angle) * 40
  const moonY = eye[1] - Math.sin(angle) * 40
  pushBox(out, sunX - 2.4, sunY - 2.4, eye[2] - 2.4, sunX + 2.4, sunY + 2.4, eye[2] + 2.4, [2.6, 2.3, 1.4], 1, 1, WHITE)
  pushBox(out, moonX - 1.6, moonY - 1.6, eye[2] - 1.6, moonX + 1.6, moonY + 1.6, eye[2] + 1.6, [1.5, 1.6, 1.8], 1, 1, WHITE)
  return out.data.subarray(0, out.length)
}

/** The edges of the block aimed at, as thin dark boxes. */
function outline(target: { x: number; y: number; z: number }) {
  const { x, y, z } = target
  const t = 0.012
  const e = 0.002
  const black: Rgb = [0.05, 0.05, 0.05]
  for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    pushBox(out, x + a - t - e + a * 2 * e, y - e, z + b - t - e + b * 2 * e, x + a + t - e + a * 2 * e, y + 1 + e, z + b + t - e + b * 2 * e, black, 1, 1, WHITE)
    pushBox(out, x - e, y + a - t - e + a * 2 * e, z + b - t - e + b * 2 * e, x + 1 + e, y + a + t - e + a * 2 * e, z + b + t - e + b * 2 * e, black, 1, 1, WHITE)
    pushBox(out, x + a - t - e + a * 2 * e, y + b - t - e + b * 2 * e, z - e, x + a + t - e + a * 2 * e, y + b + t - e + b * 2 * e, z + 1 + e, black, 1, 1, WHITE)
  }
}

/** Whether the eye is under water, for a blue veil. */
export const eyeInWater = (game: Game, eye: readonly [number, number, number]) => blockAt(game.world, Math.floor(eye[0]), Math.floor(eye[1]), Math.floor(eye[2])) === 6
