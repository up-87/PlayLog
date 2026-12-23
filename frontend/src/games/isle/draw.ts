import { Random } from '../random'
import { BALL, BOX, Boxes, CONE, CYLINDER, FLARE, GLOW, HAZE, LEAF, type Light, type Mesh, mix, rgb, type Rgb, SEA, shade, SHADOW, WINDOWS } from './engine'
import { blimpAt, type Fighter, type Game, PLAYER, type PieceKind, placement, TIER_COLORS } from './sim'
import { CELL, GRID_N, HALF, heightAt, PIECE, SIZE, STOREY, type World } from './world'

/**
 * Last Isle drawn: the island as one mesh (beaches, meadows, dirt roads, rock and snow on the
 * mountains) with grass, flowers and bushes strewn over it, houses with windows and chimneys;
 * each frame the trees, rocks, chests, loot, what was built, the fighters (jointed, dressed each
 * their own way, walking, running, aiming, gliding), the blimp, the haze and the bursts of a fight.
 */

const SUN = (() => {
  const v = [0.5, 0.7, 0.42]
  const l = Math.hypot(v[0]!, v[1]!, v[2]!)
  return [v[0]! / l, v[1]! / l, v[2]! / l] as const
})()
export const LIGHT: Light = {
  sun: SUN, sunColor: [0.62, 0.56, 0.46], ambient: [0.5, 0.56, 0.66], zenith: rgb('#3f86d8'), horizon: rgb('#bcdcf0'), fogNear: 120, fogFar: 420,
}

/** The ground: coloured by height, slope and roads. */
function land(world: World): Mesh {
  const positions = new Float32Array(GRID_N * GRID_N * 3)
  const normals = new Float32Array(GRID_N * GRID_N * 3)
  const colors = new Float32Array(GRID_N * GRID_N * 4)
  const sand = rgb('#e8d8a0')
  const wetSand = rgb('#c9b47a')
  const grass = rgb('#74b34c')
  const lush = rgb('#4e9a3e')
  const dry = rgb('#a5b85a')
  const rock = rgb('#8a8680')
  const dark = rgb('#6c6a66')
  const snow = rgb('#f4f7fb')
  const earth = rgb('#b08f60')
  const seabed = rgb('#c4b27c')
  const roadDistance = (x: number, z: number) => {
    let best = Infinity
    for (const [ax, az, bx, bz] of world.roads) {
      const dx = bx - ax
      const dz = bz - az
      const length = Math.hypot(dx, dz) || 1
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (length * length)))
      // A little wander, so roads are not ruled lines.
      const wobble = Math.sin(t * 9 + ax) * 4 * Math.sin(t * Math.PI)
      const px = ax + dx * t - (dz / length) * wobble
      const pz = az + dz * t + (dx / length) * wobble
      best = Math.min(best, Math.hypot(x - px, z - pz))
    }
    return best
  }
  for (let j = 0; j < GRID_N; j++) {
    for (let i = 0; i < GRID_N; i++) {
      const k = i + j * GRID_N
      const x = i * CELL - HALF
      const z = j * CELL - HALF
      const y = world.heights[k]!
      positions.set([x, y, z], k * 3)
      const dx = heightAt(world, x + 1, z) - heightAt(world, x - 1, z)
      const dz = heightAt(world, x, z + 1) - heightAt(world, x, z - 1)
      const n = [-dx / 2, 1, -dz / 2]
      const l = Math.hypot(n[0]!, n[1]!, n[2]!)
      normals.set([n[0]! / l, n[1]! / l, n[2]! / l], k * 3)
      const steep = 1 - n[1]! / l
      const meadow = (Math.sin(x * 0.045 + Math.cos(z * 0.03) * 2) * Math.cos(z * 0.05) + 1) / 2
      let color: Rgb = y < 0.1 ? seabed : y < 0.9 ? wetSand : y < 1.8 ? sand : mix(mix(grass, lush, meadow), dry, Math.max(0, Math.min(1, (y - 12) / 14)))
      if (y >= 1.8 && y < 2.6) color = mix(sand, color, (y - 1.8) / 0.8)
      if (y > 1.8 && (steep > 0.2 || y > 26)) color = mix(color, mix(rock, dark, meadow), Math.max(0, Math.min(1, (steep - 0.12) * 4 + Math.max(0, y - 26) * 0.25)))
      if (y > 31) color = mix(color, snow, Math.min(1, (y - 31) / 4) * (steep < 0.45 ? 0.95 : 0.25))
      if (y > 1.8 && y < 26) {
        const road = roadDistance(x, z)
        if (road < 4) color = mix(earth, color, Math.max(0, (road - 1.5) / 2.5))
      }
      for (const spot of world.spots) {
        const d = Math.hypot(x - spot.x, z - spot.z)
        if (d < 10) color = mix(earth, color, d / 10)
      }
      colors.set([color[0], color[1], color[2], 1], k * 4)
    }
  }
  const indices = new Uint32Array((GRID_N - 1) * (GRID_N - 1) * 6)
  let o = 0
  for (let j = 0; j < GRID_N - 1; j++) {
    for (let i = 0; i < GRID_N - 1; i++) {
      const a = i + j * GRID_N
      indices.set([a, a + GRID_N, a + 1, a + 1, a + GRID_N, a + GRID_N + 1], o)
      o += 6
    }
  }
  return { positions, normals, colors, indices }
}

/** What never moves: the ground, the sea, the houses, and grass, flowers, bushes and pebbles strewn about. */
export function fixedScene(world: World) {
  const solid = new Boxes(16384)
  const see = new Boxes(16)
  see.add(0, -3, 0, SIZE * 4, 2.45, SIZE * 4, 0, rgb('#2a86c8'), 0.8, SEA)
  const frame = rgb('#5a3f28')
  for (const h of world.houses) {
    const wall = rgb(h.wall)
    const roof = rgb(h.roof)
    const trim = shade(wall, 0.72)
    for (const box of world.boxes.values()) {
      if (box.id !== h.id) continue
      const cx = (box.x0 + box.x1) / 2
      const cz = (box.z0 + box.z1) / 2
      if (box.kind === 'wall') solid.add(cx, box.y0, cz, box.x1 - box.x0, box.y1 - box.y0, box.z1 - box.z0, 0, wall, 1, box.y1 - box.y0 > 2 ? WINDOWS : 0)
      else solid.add(cx, box.y0, cz, box.x1 - box.x0 + 0.3, box.y1 - box.y0, box.z1 - box.z0 + 0.3, 0, trim)
    }
    // A footing of stone, planks inside, a pitched roof, a chimney.
    solid.add(h.x, h.y - 0.8, h.z, h.w + 0.25, 0.85, h.d + 0.25, 0, rgb('#8e8a84'))
    solid.add(h.x, h.y - 0.4, h.z, h.w - 0.4, 0.45, h.d - 0.4, 0, rgb('#9a7448'))
    const along = h.w >= h.d
    solid.roof(h.x, h.y + 3.7, h.z, h.w + 0.9, 2.2, h.d + 0.9, along ? 0 : Math.PI / 2, roof)
    solid.add(h.x + h.w * 0.25, h.y + 4.2, h.z + (along ? h.d * 0.18 : 0), 0.7, 2.4, 0.7, 0, rgb('#8a5a44'))
    solid.add(h.x + h.w * 0.25, h.y + 6.5, h.z + (along ? h.d * 0.18 : 0), 0.85, 0.2, 0.85, 0, rgb('#5b5b5b'))
    // The door's frame.
    const [ddx, ddz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][h.door]!
    const fx = h.x + ddx! * (h.w / 2 + 0.02)
    const fz = h.z + ddz! * (h.d / 2 + 0.02)
    for (const side of [-1, 1]) solid.add(fx + ddz! * side * 0.95, h.y, fz + ddx! * side * 0.95, ddx ? 0.36 : 0.14, 2.35, ddx ? 0.14 : 0.36, 0, frame)
    solid.add(fx, h.y + 2.3, fz, ddx ? 0.36 : 2.1, 0.16, ddx ? 2.1 : 0.36, 0, frame)
  }
  // Strewn about: grass tufts, flowers, bushes, pebbles. Not in the way of anything.
  const random = new Random(String(world.heights[1234]), 'isle:decor')
  const flowers = ['#ff6b9a', '#ffd23f', '#ffffff', '#b38cff', '#ff8f3f'].map(rgb)
  for (let k = 0; k < 26000; k++) {
    const x = (random.next() - 0.5) * SIZE * 0.96
    const z = (random.next() - 0.5) * SIZE * 0.96
    const y = heightAt(world, x, z)
    if (y < 2 || y > 30) continue
    if (world.houses.some(h => Math.abs(h.x - x) < h.w / 2 + 1 && Math.abs(h.z - z) < h.d / 2 + 1)) continue
    const roll = random.next()
    const green = mix(rgb('#5ea83e'), rgb('#8cc152'), random.next())
    if (roll < 0.78) {
      // A tuft: three blades.
      for (let b = 0; b < 3; b++) solid.part(CONE, x + (b - 1) * 0.12, y + 0.22, z + Math.sin(b * 2.1) * 0.1, 0.12, 0.5 + random.next() * 0.3, 0.06, random.next() * 6, (b - 1) * 0.35, 0, green)
    } else if (roll < 0.9) {
      solid.cylinder(x, y, z, 0.03, 0.45, 0.03, 0, rgb('#4c8a32'))
      solid.ball(x, y + 0.4, z, 0.22, 0.14, 0.22, 0, flowers[k % flowers.length]!)
    } else if (roll < 0.97) {
      const r = 0.6 + random.next() * 0.7
      solid.ball(x, y - 0.2, z, r * 2, r * 1.3, r * 1.8, random.next() * 6, shade(green, 0.85), 1, LEAF)
      solid.ball(x + r * 0.4, y - 0.1, z - r * 0.3, r * 1.4, r, r * 1.4, 0, green, 1, LEAF)
    } else {
      solid.part(BALL, x, y + 0.05, z, 0.35 + random.next() * 0.4, 0.2, 0.3 + random.next() * 0.3, random.next() * 6, random.next() * 0.4, 0, rgb('#9a958c'))
    }
  }
  return { land: land(world), solid, see }
}

// ── Effects: bursts of bits that fly and fall ────────────────────────────────

type Bit = { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; color: Rgb; born: number; life: number; glow: boolean }
const bits: Bit[] = []
let bitSeed = 1
const rnd = () => {
  bitSeed = (bitSeed * 16807) % 2147483647
  return bitSeed / 2147483647
}

/** Bits flying out from a point: a knock-out, a chip of wood or stone, a puff of dust. */
export function burst(x: number, y: number, z: number, color: string, time: number, count = 14, speed = 6, glow = false) {
  const c = rgb(color)
  for (let k = 0; k < count; k++) {
    const a = rnd() * Math.PI * 2
    const up = rnd()
    bits.push({ x, y, z, vx: Math.cos(a) * speed * (0.4 + rnd()), vy: speed * (0.3 + up), vz: Math.sin(a) * speed * (0.4 + rnd()), size: 0.12 + rnd() * 0.18, color: shade(c, 0.8 + rnd() * 0.4), born: time, life: 0.6 + rnd() * 0.7, glow })
  }
  if (bits.length > 600) bits.splice(0, bits.length - 600)
}

// ── Each frame ───────────────────────────────────────────────────────────────

const FIGHTER_COLORS = ['#ffd23f', '#ff6b6b', '#6bc7ff', '#9b7bff', '#ff9f43', '#2ed1a2', '#ff7ad9', '#c4e36b', '#f7f1e3', '#8e9aaf', '#e84a5f', '#3d5af1']
export const fighterColor = (id: number) => rgb(FIGHTER_COLORS[id % FIGHTER_COLORS.length]!)
const SKINS = ['#f6d3b3', '#eab78f', '#c98d62', '#9a6440', '#6e4428'].map(rgb)
const HAIRS = ['#2a1d14', '#5a3a1e', '#c99a4a', '#e0d4b0', '#b4411f', '#3a3a44', '#ff7ad9', '#4ac0ff'].map(rgb)
const PANTS = ['#2f3a4f', '#3b3b3b', '#4a5a3a', '#5a4632', '#20304a'].map(rgb)
const MATS: Record<'wood' | 'stone', Rgb> = { wood: rgb('#b98a55'), stone: rgb('#9aa0a6') }
const WHITE = rgb('#ffffff')
const GUN = rgb('#2a2d33')
const GUN_LIGHT = rgb('#474c55')

export function movingScene(game: Game, scene: { solid: Boxes; see: Boxes; glow: Boxes }, time: number, preview: PieceKind | undefined, eye: readonly [number, number, number]) {
  const { solid, see, glow } = scene
  solid.clear()
  see.clear()
  glow.clear()
  const far = 230
  const close = (x: number, z: number, r = far) => Math.abs(x - eye[0]) < r && Math.abs(z - eye[2]) < r
  const shadow = (x: number, y: number, z: number, r: number, a = 0.45) => see.add(x, y + 0.02, z, r * 2, 0.04, r * 2, 0, WHITE, a, SHADOW)

  for (const tree of game.world.trees) {
    if (!close(tree.x, tree.z)) continue
    const nearby = close(tree.x, tree.z, 90)
    const sway = Math.sin(time * 1.3 + tree.id) * 0.03
    if (nearby) shadow(tree.x, tree.y, tree.z, tree.r * 1.3, 0.35)
    if (tree.kind === 'leafy') {
      const bark = rgb('#6b4a2e')
      solid.cylinder(tree.x, tree.y - 0.5, tree.z, 0.7, tree.tall * 0.55 + 0.5, 0.7, 0, bark)
      const crown = tree.y + tree.tall * 0.62
      const leaf = rgb(tree.id % 3 ? '#3f8f3a' : tree.id % 2 ? '#4fa042' : '#5a9a32')
      if (nearby) {
        // Branches out to the clumps of leaves.
        for (let k = 0; k < 3; k++) solid.limb(tree.x, tree.y + tree.tall * 0.42, tree.z, tree.r * 0.9, 0.24, tree.id * 1.7 + k * 2.1, Math.PI - 0.9, 0, bark)
      }
      solid.part(BALL, tree.x, crown, tree.z, tree.r * 1.7, tree.tall * 0.5, tree.r * 1.7, 0, sway, 0, leaf, 1, LEAF)
      const clumps = nearby ? 4 : 2
      for (let k = 0; k < clumps; k++) {
        const a = tree.id * 1.7 + k * ((Math.PI * 2) / clumps)
        const r = tree.r * 0.75
        solid.ball(tree.x + Math.cos(a) * r, crown - tree.r * 0.7 + (k % 2) * 0.8, tree.z + Math.sin(a) * r, tree.r * 1.15, tree.r * 1.0, tree.r * 1.15, a, shade(leaf, 0.92 + (k % 3) * 0.06), 1, LEAF)
      }
    } else {
      solid.cylinder(tree.x, tree.y - 0.5, tree.z, 0.5, tree.tall * 0.35 + 0.5, 0.5, 0, rgb('#5a3d26'))
      const needles = rgb(tree.id % 2 ? '#2f6e44' : '#3a7a4a')
      const layers = nearby ? 4 : 3
      for (let k = 0; k < layers; k++) {
        const w = tree.r * 2.3 * (1 - k / (layers + 0.6))
        solid.part(CONE, tree.x, tree.y + tree.tall * (0.28 + (k * 0.64) / layers) + tree.tall * 0.14, tree.z, w, tree.tall * 0.36, w, k, sway, 0, shade(needles, 0.9 + k * 0.05), 1, LEAF)
      }
    }
  }
  for (const rock of game.world.rocks) {
    if (!close(rock.x, rock.z)) continue
    const stone = rgb(rock.id % 2 ? '#8f8c86' : '#9a968e')
    solid.part(BALL, rock.x, rock.y + rock.r * 0.25, rock.z, rock.r * 2.1, rock.r * 1.7, rock.r * 1.8, rock.id, 0.2, 0.15, stone)
    solid.part(BALL, rock.x + rock.r * 0.6, rock.y + rock.r * 0.05, rock.z - rock.r * 0.4, rock.r * 1.2, rock.r * 1.0, rock.r * 1.1, rock.id * 2, -0.3, 0.2, shade(stone, 0.9))
    if (close(rock.x, rock.z, 60)) solid.ball(rock.x - rock.r * 0.3, rock.y + rock.r * 0.95, rock.z + rock.r * 0.2, rock.r * 0.9, rock.r * 0.3, rock.r * 0.8, 0, rgb('#6f9a4a'), 1, LEAF)
  }
  for (const chest of game.chests) {
    if (!close(chest.x, chest.z, 140)) continue
    const color = chest.open ? rgb('#6b5434') : rgb('#e0ab22')
    solid.add(chest.x, chest.y, chest.z, 1.1, 0.6, 0.7, 0, color)
    for (const side of [-0.42, 0.42]) solid.add(chest.x + side, chest.y, chest.z, 0.08, 0.62, 0.74, 0, rgb('#7a5a20'))
    if (chest.open) solid.part(BOX, chest.x, chest.y + 0.85, chest.z - 0.36, 1.15, 0.08, 0.6, 0, 0, -1.2, shade(color, 0.85))
    else {
      solid.part(CYLINDER, chest.x, chest.y + 0.6, chest.z, 0.72, 1.15, 0.7, 0, Math.PI / 2, 0, shade(color, 0.92))
      solid.add(chest.x, chest.y + 0.3, chest.z + 0.36, 0.22, 0.25, 0.05, 0, rgb('#fff3a0'), 1, GLOW)
      glow.add(chest.x, chest.y + 0.05, chest.z, 4.5, 0.02, 4.5, 0, rgb('#ffd23f'), 0.4 + Math.sin(time * 3) * 0.12, FLARE)
      // Sparkles rising.
      for (let k = 0; k < 3; k++) {
        const t = (time * 0.6 + k / 3 + chest.id * 0.13) % 1
        const a = k * 2.1 + chest.id
        glow.ball(chest.x + Math.cos(a) * 0.5, chest.y + 0.5 + t * 1.6, chest.z + Math.sin(a) * 0.4, 0.09, 0.09, 0.09, 0, shade(rgb('#ffe680'), 1 - t), 1, GLOW)
      }
    }
  }
  for (const loot of game.loot) {
    if (!close(loot.x, loot.z, 110)) continue
    const bob = 0.4 + Math.sin(time * 2.5 + loot.id) * 0.12
    const spin = time * 1.5 + loot.id
    const item = loot.item
    if (item.type === 'weapon') {
      const color = rgb(TIER_COLORS[item.weapon.tier]!)
      gun(solid, item.weapon.kind, item.weapon.tier, loot.x, loot.y + bob, loot.z, spin, 0)
      glow.add(loot.x, loot.y + 0.05, loot.z, 2.4, 0.02, 2.4, 0, color, 0.55, FLARE)
      // A beam of its colour, to see it from afar.
      see.cylinder(loot.x, loot.y, loot.z, 0.18, 6, 0.18, 0, color, 0.18 + 0.06 * Math.sin(time * 4), GLOW)
    } else {
      const color = rgb(item.type === 'bandage' ? '#f2f2f2' : item.type === 'medkit' ? '#ff5a5a' : item.type === 'shield' ? '#4ac0ff' : item.type === 'wood' ? '#b98a55' : '#9aa0a6')
      if (item.type === 'shield') solid.part(CYLINDER, loot.x, loot.y + bob + 0.2, loot.z, 0.26, 0.42, 0.26, spin, 0.3, 0, color, 1, GLOW)
      else if (item.type === 'wood') for (let k = 0; k < 3; k++) solid.part(CYLINDER, loot.x, loot.y + bob + k * 0.16, loot.z, 0.16, 0.6, 0.16, spin + k * 0.5, Math.PI / 2, 0, shade(color, 0.9 + k * 0.05))
      else solid.add(loot.x, loot.y + bob, loot.z, 0.42, 0.32, 0.3, spin, color)
      if (item.type === 'medkit') solid.add(loot.x, loot.y + bob + 0.32, loot.z, 0.26, 0.02, 0.08, spin, WHITE)
      glow.add(loot.x, loot.y + 0.05, loot.z, 1.6, 0.02, 1.6, 0, color, 0.35, FLARE)
    }
  }
  for (const piece of game.pieces) {
    if (!close(piece.x, piece.z)) continue
    const color = shade(MATS[piece.mat], 0.55 + 0.45 * (piece.hp / piece.max))
    const grow = 0.25 + 0.75 * piece.grow
    if (piece.box) {
      const b = piece.box
      solid.add((b.x0 + b.x1) / 2, b.y0, (b.z0 + b.z1) / 2, b.x1 - b.x0, (b.y1 - b.y0) * grow, b.z1 - b.z0, 0, color)
      if (piece.kind === 'wall') {
        for (let k = 1; k < 4; k++) solid.add((b.x0 + b.x1) / 2, b.y0 + k * STOREY * 0.25 * grow, (b.z0 + b.z1) / 2, b.x1 - b.x0 + 0.05, 0.07, b.z1 - b.z0 + 0.05, 0, shade(color, 0.72))
        // Posts at its ends.
        const vertical = b.x1 - b.x0 < b.z1 - b.z0
        for (const end of [0, 1]) {
          const px = vertical ? (b.x0 + b.x1) / 2 : end ? b.x1 - 0.1 : b.x0 + 0.1
          const pz = vertical ? (end ? b.z1 - 0.1 : b.z0 + 0.1) : (b.z0 + b.z1) / 2
          solid.add(px, b.y0, pz, 0.32, (b.y1 - b.y0) * grow, 0.32, 0, shade(color, 0.8))
        }
      }
    } else if (piece.ramp) {
      rampShapes(solid, piece.ramp.x0, piece.ramp.z0, piece.ramp.y, piece.ramp.dir, color, 1, grow)
    }
  }

  for (const f of game.fighters) {
    if (!f.alive || f.phase === 'blimp') continue
    if (!close(f.x, f.z)) continue
    fighter(solid, f, time, game.clock - f.hitAt < 0.1)
    if (f.phase === 'ground') shadow(f.x, f.y, f.z, 0.55)
  }

  // The blimp, high over the island, until everyone is out.
  if (game.blimp.t < 1 || game.fighters.some(f => f.phase === 'blimp')) {
    const at = blimpAt(game)
    const yaw = Math.atan2(game.blimp.dz, game.blimp.dx)
    const c = Math.cos(yaw)
    const s = Math.sin(yaw)
    const bob = Math.sin(time * 0.8) * 0.4
    solid.ball(at.x, at.y - 5.5 + bob, at.z, 40, 13, 13, yaw, rgb('#f4efe2'))
    for (const k of [-1, 0, 1]) solid.part(CYLINDER, at.x + c * k * 10, at.y + 1 + bob, at.z + s * k * 10, 13.3 - Math.abs(k) * 2.2, 0.8, 13.3 - Math.abs(k) * 2.2, yaw, Math.PI / 2, 0, rgb('#ffd23f'))
    solid.add(at.x + c * 2, at.y - 9.2 + bob, at.z + s * 2, 12, 2.6, 3.6, yaw, rgb('#3a3f4a'), 1, WINDOWS)
    for (const side of [-1, 1]) {
      // Fins at the back, and engines whose blades turn.
      solid.part(BOX, at.x - c * 18 - s * side * 4, at.y - 5.5 + bob, at.z - s * 18 + c * side * 4, 6, 0.4, 5, yaw, 0, side * 0.8, rgb('#ff6b6b'))
      const ex = at.x - s * side * 7.5
      const ez = at.z + c * side * 7.5
      solid.part(CYLINDER, ex, at.y - 7.5 + bob, ez, 1.4, 3, 1.4, yaw, Math.PI / 2, 0, rgb('#5a5f6a'))
      for (let b = 0; b < 3; b++) solid.part(BOX, ex - c * 1.7, at.y - 7.5 + bob, ez - s * 1.7, 0.15, 3.4, 0.4, yaw, 0, time * 14 + (b * Math.PI * 2) / 3, rgb('#2a2d33'))
    }
    solid.part(BOX, at.x - c * 19, at.y + 0.5 + bob, at.z - s * 19, 6, 5, 0.4, yaw, 0, 0, rgb('#ff6b6b'))
  }

  // The wall of haze: a ring of tall glowing panels.
  const h = game.haze
  if (h.r < HALF * 1.25) {
    const panels = 128
    for (let k = 0; k < panels; k++) {
      const a = (k / panels) * Math.PI * 2
      const x = h.cx + Math.cos(a) * h.r
      const z = h.cz + Math.sin(a) * h.r
      if (!close(x, z, 300)) continue
      const width = ((Math.PI * 2 * Math.max(h.r, 1)) / panels) * 1.06
      see.add(x, -3, z, 0.6, 110, width, a, rgb('#9a3cff'), 0.32, HAZE)
    }
  }

  for (const tracer of game.tracers) {
    const n = 8
    const fade = Math.max(0, 1 - tracer.age * 8)
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n
      const x = tracer.x0 + (tracer.x1 - tracer.x0) * t
      const y = tracer.y0 + (tracer.y1 - tracer.y0) * t
      const z = tracer.z0 + (tracer.z1 - tracer.z0) * t
      glow.ball(x, y - 0.05, z, 0.1, 0.1, 0.1, 0, shade(rgb('#fff1b0'), 0.6 + fade * 0.4), 1, GLOW)
    }
    if (tracer.age < 0.05) glow.ball(tracer.x0, tracer.y0 - 0.25, tracer.z0, 0.5, 0.5, 0.5, 0, rgb('#ffd27a'), 1, GLOW)
    glow.ball(tracer.x1, tracer.y1 - 0.15, tracer.z1, 0.3, 0.3, 0.3, 0, rgb(tracer.color), 1, GLOW)
  }

  // Bursts.
  for (let k = bits.length - 1; k >= 0; k--) {
    const b = bits[k]!
    const t = time - b.born
    if (t > b.life || t < 0) {
      bits.splice(k, 1)
      continue
    }
    const x = b.x + b.vx * t
    const z = b.z + b.vz * t
    const y = Math.max(heightAt(game.world, x, z), b.y + b.vy * t - 9 * t * t)
    const size = b.size * (1 - t / b.life)
    if (b.glow) glow.ball(x, y, z, size, size, size, 0, b.color, 1, GLOW)
    else solid.part(BOX, x, y, z, size, size, size, t * 9, t * 7, 0, b.color)
  }

  const me = game.fighters[PLAYER]!
  if (preview && me.alive && me.phase === 'ground') {
    const { ci, cj, dir, base } = placement(game, me, preview)
    const white = rgb('#bfe8ff')
    const x0 = ci * PIECE
    const z0 = cj * PIECE
    if (preview === 'wall') {
      const vertical = dir === 0 || dir === 2
      const ex = dir === 0 ? x0 + PIECE : x0
      const ez = dir === 1 ? z0 + PIECE : z0
      if (vertical) see.add(ex, base, z0 + PIECE / 2, 0.25, STOREY, PIECE, 0, white, 0.4)
      else see.add(x0 + PIECE / 2, base, ez, PIECE, STOREY, 0.25, 0, white, 0.4)
    } else if (preview === 'floor') see.add(x0 + PIECE / 2, base - 0.2, z0 + PIECE / 2, PIECE, 0.2, PIECE, 0, white, 0.4)
    else rampShapes(see, x0, z0, base, dir, white, 0.4, 1)
  }
}

/** A ramp as six steps. */
function rampShapes(boxes: Boxes, x0: number, z0: number, y: number, dir: number, color: Rgb, alpha: number, grow: number) {
  const steps = 6
  for (let k = 0; k < steps; k++) {
    const along = (k + 0.5) / steps
    const top = ((k + 1) / steps) * STOREY * grow
    const across = PIECE / 2
    const at = dir === 0 ? [x0 + along * PIECE, z0 + across] : dir === 2 ? [x0 + PIECE - along * PIECE, z0 + across] : dir === 1 ? [x0 + across, z0 + along * PIECE] : [x0 + across, z0 + PIECE - along * PIECE]
    const sx = dir === 0 || dir === 2 ? PIECE / steps : PIECE
    const sz = dir === 0 || dir === 2 ? PIECE : PIECE / steps
    const tread = Math.min(top, 0.5)
    boxes.add(at[0]!, y + top - tread, at[1]!, sx, tread, sz, 0, k % 2 ? shade(color, 0.92) : color, alpha)
  }
}

/** A weapon, its muzzle along [yaw] tipped up by [pitch]: stock, body, barrel, magazine, sights, a stripe of its tier's colour. */
function gun(solid: Boxes, kind: string, tier: number, x: number, y: number, z: number, yaw: number, pitch: number) {
  const long = kind === 'sniper' ? 1.25 : kind === 'rifle' ? 0.95 : kind === 'shotgun' ? 0.85 : kind === 'pistol' ? 0.32 : 0.7
  const dx = Math.cos(yaw) * Math.cos(pitch)
  const dy = Math.sin(pitch)
  const dz = Math.sin(yaw) * Math.cos(pitch)
  const at = (along: number, up = 0): [number, number, number] => [x + dx * along - Math.cos(yaw) * Math.sin(pitch) * up, y + dy * along + up * Math.cos(pitch), z + dz * along - Math.sin(yaw) * Math.sin(pitch) * up]
  const color = rgb(TIER_COLORS[tier]!)
  let p = at(0)
  solid.part(BOX, p[0], p[1], p[2], long * 0.55, 0.16, 0.11, yaw, pitch, 0, GUN)
  p = at(long * 0.1, 0.09)
  solid.part(BOX, p[0], p[1], p[2], long * 0.3, 0.05, 0.12, yaw, pitch, 0, color, 1, GLOW)
  p = at(long * 0.45)
  solid.part(CYLINDER, p[0], p[1], p[2], kind === 'shotgun' ? 0.11 : 0.07, long * 0.55, kind === 'shotgun' ? 0.11 : 0.07, yaw, pitch - Math.PI / 2, 0, GUN_LIGHT)
  if (kind !== 'pistol') {
    p = at(-long * 0.38, -0.02)
    solid.part(BOX, p[0], p[1], p[2], long * 0.28, 0.14, 0.09, yaw, pitch - 0.15, 0, rgb(kind === 'shotgun' ? '#7a5530' : '#33363d'))
    p = at(long * 0.05, -0.16)
    solid.part(BOX, p[0], p[1], p[2], 0.09, kind === 'smg' ? 0.32 : 0.22, 0.07, yaw, pitch + 0.2, 0, GUN)
  } else {
    p = at(-0.08, -0.13)
    solid.part(BOX, p[0], p[1], p[2], 0.1, 0.2, 0.08, yaw, pitch + 0.3, 0, GUN)
  }
  if (kind === 'sniper' || kind === 'rifle') {
    p = at(long * 0.05, 0.15)
    solid.part(CYLINDER, p[0], p[1], p[2], 0.08, kind === 'sniper' ? 0.42 : 0.22, 0.08, yaw, pitch - Math.PI / 2, 0, rgb('#1a1c20'))
  }
}

/**
 * A fighter, jointed: shoes, legs bending at the knee, hips, a jacket in their colour, arms that
 * swing or hold the weapon up, hands, a head with eyes, hair or a hat, a pack on the back; a glider
 * over them when gliding, arms and legs spread when falling.
 */
function fighter(solid: Boxes, f: Fighter, time: number, flash: boolean) {
  const look = f.id * 7919 + 13
  const jacket = flash ? WHITE : fighterColor(f.id)
  const skin = flash ? WHITE : SKINS[look % SKINS.length]!
  const hair = HAIRS[(look >> 3) % HAIRS.length]!
  const pants = flash ? WHITE : PANTS[(look >> 5) % PANTS.length]!
  const hat = (look >> 7) % 4
  const yaw = f.yaw
  const c = Math.cos(yaw)
  const s = Math.sin(yaw)
  /** A point ahead of, beside and above the fighter's feet. */
  const at = (ahead: number, side: number, up: number): [number, number, number] => [f.x + c * ahead - s * side, f.y + up, f.z + s * ahead + c * side]
  const speed = Math.hypot(f.vx, f.vz)
  const ground = f.phase === 'ground'
  const falling = f.phase === 'fall'
  const run = ground ? Math.min(1, speed / 7) : 0
  const phase = time * (5 + speed * 1.1) + f.id
  const lean = ground ? run * 0.18 : falling ? 0.5 : 0.1
  const weapon = f.held ? f.slots[f.held] : null
  const bob = ground ? Math.abs(Math.sin(phase)) * 0.06 * run : 0

  // Legs: thigh from the hip, shin from the knee, a shoe at the foot.
  const hipY = 0.95 + bob
  for (const side of [-1, 1]) {
    const step = phase + (side > 0 ? 0 : Math.PI)
    let swing = ground ? Math.sin(step) * 0.75 * run : falling ? -0.6 : 0.25
    const out = falling ? -side * 0.5 : -side * 0.04
    if (ground && !f.ground) swing = side > 0 ? 0.7 : -0.3
    const hip = at(0, side * 0.13, hipY)
    const knee = solid.limb(hip[0], hip[1], hip[2], 0.48, 0.2, yaw, swing, out, pants)
    solid.part(BALL, knee[0], knee[1], knee[2], 0.2, 0.2, 0.2, yaw, 0, 0, pants)
    const bend = ground ? Math.max(0, Math.sin(step - 1.2)) * 1.1 * run + 0.05 : falling ? 1.2 : 0.4
    const foot = solid.limb(knee[0], knee[1], knee[2], 0.44, 0.17, yaw, swing - bend, out, pants)
    solid.part(BALL, foot[0] + c * 0.07, foot[1] + 0.02, foot[2] + s * 0.07, 0.34, 0.15, 0.21, yaw, 0, 0, rgb('#2c2c30'))
  }
  // Hips, the body leaning into a run, a belt, a zip, the pack.
  solid.part(BALL, ...at(0, 0, hipY + 0.02), 0.32, 0.3, 0.44, yaw, 0, 0, pants)
  const chest = at(Math.sin(lean) * 0.3, 0, hipY + 0.42)
  solid.part(BALL, chest[0], chest[1], chest[2], 0.36, 0.7, 0.54, yaw, -lean, 0, jacket)
  solid.part(CYLINDER, ...at(Math.sin(lean) * 0.08, 0, hipY + 0.12), 0.34, 0.08, 0.47, yaw, -lean, 0, rgb('#3a2a1a'))
  solid.part(BOX, ...at(Math.sin(lean) * 0.3 + 0.175, 0, hipY + 0.45), 0.02, 0.42, 0.05, yaw, -lean, 0, shade(jacket, 0.65))
  const pack = at(Math.sin(lean) * 0.3 - 0.25, 0, hipY + 0.45)
  solid.part(BOX, pack[0], pack[1], pack[2], 0.2, 0.44, 0.38, yaw, -lean, 0, rgb('#5a4a36'))
  solid.part(BALL, pack[0] - c * 0.04, pack[1] + 0.22, pack[2] - s * 0.04, 0.24, 0.16, 0.4, yaw, -lean, 0, rgb('#6a5a42'))

  // Neck and head.
  const neck = at(Math.sin(lean) * 0.55, 0, hipY + 0.8)
  solid.part(CYLINDER, neck[0], neck[1], neck[2], 0.14, 0.14, 0.14, yaw, 0, 0, skin)
  const head = at(Math.sin(lean) * 0.6 + 0.02, 0, hipY + 1.0)
  solid.part(BALL, head[0], head[1], head[2], 0.36, 0.38, 0.34, yaw, 0, 0, skin)
  for (const side of [-1, 1]) {
    solid.part(BALL, head[0] + c * 0.16 - s * side * 0.075, head[1] + 0.03, head[2] + s * 0.16 + c * side * 0.075, 0.05, 0.07, 0.05, yaw, 0, 0, rgb('#1a1a1a'))
    solid.part(BALL, head[0] - s * side * 0.18, head[1], head[2] + c * side * 0.18, 0.05, 0.1, 0.05, yaw, 0, 0, shade(skin, 0.9))
  }
  solid.part(BALL, head[0] + c * 0.18, head[1] - 0.04, head[2] + s * 0.18, 0.06, 0.06, 0.06, yaw, 0, 0, shade(skin, 0.9))
  if (hat === 0) {
    solid.part(BALL, head[0] - c * 0.04, head[1] + 0.07, head[2] - s * 0.04, 0.4, 0.32, 0.38, yaw, 0.25, 0, hair)
  } else if (hat === 1) {
    // A cap, its peak forward.
    solid.part(BALL, head[0] - c * 0.01, head[1] + 0.1, head[2] - s * 0.01, 0.38, 0.26, 0.37, yaw, 0, 0, jacket)
    solid.part(CYLINDER, head[0] + c * 0.17, head[1] + 0.09, head[2] + s * 0.17, 0.2, 0.03, 0.26, yaw, -0.15, 0, shade(jacket, 0.7))
  } else if (hat === 2) {
    // A bobble hat.
    solid.part(BALL, head[0] - c * 0.02, head[1] + 0.1, head[2] - s * 0.02, 0.39, 0.3, 0.38, yaw, 0, 0, rgb('#e84a5f'))
    solid.part(BALL, head[0] - c * 0.02, head[1] + 0.28, head[2] - s * 0.02, 0.12, 0.12, 0.12, yaw, 0, 0, WHITE)
  } else {
    // A helmet with goggles.
    solid.part(BALL, head[0], head[1] + 0.08, head[2], 0.41, 0.33, 0.39, yaw, 0, 0, rgb('#5a6a4a'))
    solid.part(BOX, head[0] + c * 0.17, head[1] + 0.13, head[2] + s * 0.17, 0.05, 0.08, 0.3, yaw, 0, 0, rgb('#4ac0ff'), 1, GLOW)
  }

  // Arms: up to the weapon when holding one, the pickaxe in one hand, or swinging; wide when falling.
  const pitch = Math.max(-0.9, Math.min(0.9, f.pitch))
  const shoulderY = hipY + 0.66
  for (const side of [-1, 1]) {
    const shoulder = at(Math.sin(lean) * 0.42, side * 0.27, shoulderY)
    solid.part(BALL, shoulder[0], shoulder[1], shoulder[2], 0.2, 0.2, 0.2, yaw, 0, 0, jacket)
    let upper: number
    let lower: number
    let out = -side * 0.12
    if (falling) {
      upper = 0.3
      lower = 0.6
      out = -side * 1.35
    } else if (f.phase === 'glide') {
      upper = Math.PI - 0.25
      lower = Math.PI - 0.1
      out = -side * 0.2
    } else if (weapon) {
      upper = 1.0 + pitch * 0.8
      lower = 1.5 + pitch
      out = side > 0 ? 0.25 : -0.75
    } else {
      const chop = side > 0 && f.cooldown > 0 ? Math.min(1, f.cooldown * 3) : 0
      upper = chop ? 0.6 + chop * 2 : Math.sin(phase + (side > 0 ? Math.PI : 0)) * 0.7 * run + 0.05
      lower = upper + 0.3 + run * 0.5
    }
    const elbow = solid.limb(shoulder[0], shoulder[1], shoulder[2], 0.32, 0.15, yaw, upper, out, jacket)
    const hand = solid.limb(elbow[0], elbow[1], elbow[2], 0.3, 0.13, yaw, lower, out * 0.6, skin)
    solid.part(BALL, hand[0], hand[1], hand[2], 0.13, 0.13, 0.13, yaw, 0, 0, skin)
    if (side > 0 && !weapon && ground) {
      // The pickaxe: its handle on along the forearm, its head across the top.
      const top = solid.limb(hand[0], hand[1], hand[2], 0.75, 0.06, yaw, lower + Math.PI, 0, rgb('#7a5530'))
      solid.part(BOX, top[0], top[1], top[2], 0.08, 0.08, 0.6, yaw, lower, 0, rgb('#c9ced6'))
    }
  }
  if (weapon && ground) {
    // Held at the shoulder, along the aim.
    const grip = at(Math.sin(lean) * 0.42 + 0.3 * Math.cos(pitch), 0.12, shoulderY - 0.12 + Math.sin(pitch) * 0.3)
    gun(solid, weapon.kind, weapon.tier, grip[0], grip[1], grip[2], yaw, pitch)
  } else if (weapon && f.phase !== 'glide') {
    const back = at(-0.36, 0, hipY + 0.5)
    gun(solid, weapon.kind, weapon.tier, back[0], back[1], back[2], yaw + Math.PI / 2, 0.9)
  }
  if (f.healing) {
    const spin = time * 4
    const color = rgb(f.healing.type === 'shield' ? '#4ac0ff' : '#ff5a5a')
    for (let k = 0; k < 3; k++) solid.ball(f.x + Math.cos(spin + k * 2.1) * 0.6, f.y + 0.6 + ((time + k * 0.3) % 1) * 1.6, f.z + Math.sin(spin + k * 2.1) * 0.6, 0.14, 0.14, 0.14, 0, color, 1, GLOW)
  }
  if (f.phase === 'glide') {
    // A curved canopy in their colour with white stripes, on lines to the shoulders.
    for (let k = -3; k <= 3; k++) {
      const p = at(0.1, k * 0.55, 3.1 - k * k * 0.06)
      solid.part(BOX, p[0], p[1], p[2], 1.5, 0.12, 0.6, yaw, 0, -k * 0.16, k % 2 ? WHITE : fighterColor(f.id))
    }
    for (const side of [-1, 1]) {
      const shoulder = at(0, side * 0.27, shoulderY)
      const tip = at(0.1, side * 1.65, 2.9)
      const length = Math.hypot(tip[0] - shoulder[0], tip[1] - shoulder[1], tip[2] - shoulder[2])
      solid.limb(tip[0], tip[1], tip[2], length, 0.03, yaw, 0, Math.asin(Math.max(-1, Math.min(1, (side * 1.38) / length))), WHITE)
    }
  }
  if (falling) {
    // Wind streaming past.
    for (let k = 0; k < 3; k++) {
      const t = (time * 3 + k / 3) % 1
      solid.part(CYLINDER, f.x + Math.cos(k * 2.1) * 0.9, f.y + 2.5 - t * 4, f.z + Math.sin(k * 2.1) * 0.9, 0.03, 1.2, 0.03, 0, 0, 0, WHITE, 1, GLOW)
    }
  }
}

/** Perspective times a view from [eye] toward [at], the upright up; column-major. Also the camera's axes, for the sky. */
export function chase(eye: readonly [number, number, number], at: readonly [number, number, number], aspect: number, fov: number) {
  const f = 1 / Math.tan(fov / 2)
  const near = 0.15
  const far = 1200
  const p = [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]
  let zx = eye[0] - at[0]
  let zy = eye[1] - at[1]
  let zz = eye[2] - at[2]
  let l = Math.hypot(zx, zy, zz)
  zx /= l
  zy /= l
  zz /= l
  let xx = zz
  let xy = 0
  let xz = -zx
  l = Math.hypot(xx, xy, xz) || 1
  xx /= l
  xy /= l
  xz /= l
  const yx = zy * xz - zz * xy
  const yy = zz * xx - zx * xz
  const yz = zx * xy - zy * xx
  const v = [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * eye[0] + xy * eye[1] + xz * eye[2]), -(yx * eye[0] + yy * eye[1] + yz * eye[2]), -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1]
  const out = new Float32Array(16)
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    let sum = 0
    for (let k = 0; k < 4; k++) sum += p[k * 4 + r]! * v[c * 4 + k]!
    out[c * 4 + r] = sum
  }
  const spread: [number, number] = [Math.tan(fov / 2) * aspect, Math.tan(fov / 2)]
  return { matrix: out, eye: { at: eye, forward: [-zx, -zy, -zz], right: [xx, xy, xz], up: [yx, yy, yz], spread } }
}
