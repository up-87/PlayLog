import { Boxes, GLOW, rgb, shade, WINDOWS, type Rgb } from './engine'
import { CARS, objective, speedOf, starsOf, type City, type Person } from './sim'
import { BLOCKS, PITCH, ROAD, SIDEWALK, SIZE, node, type World } from './world'

/** What the city and everything in it look like, as boxes. */

export const GIVER_COLORS = ['#e8743b', '#9b5cf0', '#ffd60a'] as const
const ASPHALT = rgb('#34363d')
const PAVEMENT = rgb('#8d8f94')
const KERB = rgb('#a7a9ad')
const GRASS = rgb('#4e8f3e')
const LINE = rgb('#d8c25a')
const WHITE = rgb('#eeeeee')
const BLACK = rgb('#141414')
const GLASS = rgb('#243241')
const TRUNK = rgb('#6b4a2b')

/** A number from 0 to 1 that depends only on where, for details that must stay put. */
const hash = (x: number, z: number) => {
  const s = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453
  return s - Math.floor(s)
}

export function cityBoxes(world: World): Boxes {
  const boxes = new Boxes(4096)
  boxes.add(SIZE / 2, -1, SIZE / 2, SIZE + 400, 1, SIZE + 400, 0, ASPHALT)
  // A low wall round the city.
  for (const [x, z, sx, sz] of [[SIZE / 2, -0.6, SIZE + 1.2, 1.2], [SIZE / 2, SIZE + 0.6, SIZE + 1.2, 1.2], [-0.6, SIZE / 2, 1.2, SIZE], [SIZE + 0.6, SIZE / 2, 1.2, SIZE]] as const) {
    boxes.add(x, 0, z, sx, 1.4, sz, 0, rgb('#6d6f75'))
  }
  // The middle lines, dashed between the crossings.
  for (let k = 0; k <= BLOCKS; k++) {
    const middle = node(k, k)
    for (let n = 0; n < BLOCKS; n++) {
      for (let d = n * PITCH + ROAD + 2; d < (n + 1) * PITCH - 2; d += 5) {
        boxes.add(d + 1.25, 0, middle.z, 2.5, 0.03, 0.3, 0, LINE)
        boxes.add(middle.x, 0, d + 1.25, 0.3, 0.03, 2.5, 0, LINE)
      }
      // Stripes to cross by at the start of each block's side.
      for (let s = -ROAD / 2 + 1.5; s < ROAD / 2 - 1; s += 1.6) {
        boxes.add(n * PITCH + ROAD + 1.2, 0, middle.z + s, 1.6, 0.03, 0.7, 0, WHITE)
        boxes.add(middle.x + s, 0, n * PITCH + ROAD + 1.2, 0.7, 0.03, 1.6, 0, WHITE)
      }
    }
  }
  for (const block of world.blocks) {
    const { rect } = block
    const cx = (rect.x0 + rect.x1) / 2
    const cz = (rect.z0 + rect.z1) / 2
    boxes.add(cx, 0, cz, rect.x1 - rect.x0, 0.22, rect.z1 - rect.z0, 0, PAVEMENT)
    boxes.add(cx, 0, cz, rect.x1 - rect.x0 - 0.4, 0.24, rect.z1 - rect.z0 - 0.4, 0, KERB)
    boxes.add(cx, 0, cz, rect.x1 - rect.x0 - 1, 0.25, rect.z1 - rect.z0 - 1, 0, PAVEMENT)
    if (block.park) boxes.add(cx, 0, cz, rect.x1 - rect.x0 - SIDEWALK * 2, 0.3, rect.z1 - rect.z0 - SIDEWALK * 2, 0, GRASS)
    for (const b of block.buildings) {
      const bx = (b.x0 + b.x1) / 2
      const bz = (b.z0 + b.z1) / 2
      const w = b.x1 - b.x0
      const d = b.z1 - b.z0
      const color = rgb(b.color)
      if (b.kind === 'tree') {
        boxes.add(bx, 0.3, bz, 0.5, 2, 0.5, 0, TRUNK)
        boxes.add(bx, 2, bz, 2.6, b.h - 2, 2.6, hash(bx, bz), color)
        continue
      }
      boxes.add(bx, 0.25, bz, w, b.h, d, 0, color, 1, WINDOWS)
      const top = b.h + 0.25
      boxes.add(bx, top, bz, w - 0.6, 0.5, d - 0.6, 0, shade(color, 0.72))
      if (b.kind === 'house') {
        // Something on the roof now and then.
        if (hash(bx, bz) > 0.4) boxes.add(bx + (hash(bz, bx) - 0.5) * w * 0.5, top, bz + (hash(bx + 1, bz) - 0.5) * d * 0.5, 2, 1.4, 2, 0, rgb('#9aa0a6'))
        if (hash(bx + 3, bz) > 0.75) boxes.add(bx - w * 0.25, top, bz - d * 0.2, 1, 3, 1, 0, rgb('#5a5f66'))
      } else if (b.kind === 'hospital') {
        boxes.add(bx, top + 0.5, bz, 8, 0.15, 2.4, 0, rgb('#e23c3c'), 1, GLOW)
        boxes.add(bx, top + 0.5, bz, 2.4, 0.15, 8, 0, rgb('#e23c3c'), 1, GLOW)
      } else if (b.kind === 'police') {
        boxes.add(bx, top + 0.5, bz, w - 3, 0.6, 1, 0, rgb('#2f6bff'), 1, GLOW)
      } else if (b.kind === 'garage' || b.kind === 'spray') {
        boxes.add(bx, 0.25, b.z1 + 0.05, w * 0.5, 4, 0.2, 0, shade(color, 0.5))
        if (b.kind === 'spray') boxes.add(bx, 4.5, b.z1 + 0.1, w * 0.6, 0.8, 0.2, 0, rgb('#ff4fd8'), 1, GLOW)
      }
    }
  }
  return boxes
}

const hurt = (color: Rgb, part: number): Rgb => shade(color, 0.35 + 0.65 * part)

/** Everything that moves, near the camera: [solid] boxes, and see-through ones in [clear]. */
export function movingBoxes(city: City, solid: Boxes, see: Boxes, focus: { x: number; z: number }, range: number) {
  solid.clear()
  see.clear()
  const near = (x: number, z: number) => Math.abs(x - focus.x) < range && Math.abs(z - focus.z) < range
  const t = city.time
  const stars = starsOf(city.heat)
  for (const car of city.cars) {
    if (!near(car.x, car.z)) continue
    const spec = CARS[car.kind]
    const part = Math.max(0, car.hp / spec.hp)
    const body = car.wreck ? rgb('#2b2522') : hurt(rgb(car.color), 0.4 + 0.6 * part)
    const c = Math.cos(car.a)
    const s = Math.sin(car.a)
    const at = (along: number, aside: number) => [car.x + c * along - s * aside, car.z + s * along + c * aside] as const
    see.add(car.x + 0.4, 0.02, car.z + 0.4, spec.length + 0.3, 0.02, spec.width + 0.3, car.a, BLACK, 0.35)
    const high = car.kind === 'van' ? 1.6 : 0.9
    solid.add(car.x, 0.35, car.z, spec.length, high, spec.width, car.a, body)
    const [cx, cz] = at(car.kind === 'van' ? 0.9 : -0.3, 0)
    const cabin = car.kind === 'van' ? spec.length * 0.35 : spec.length * 0.5
    if (car.kind !== 'van') solid.add(cx, 0.35 + high, cz, cabin, 0.7, spec.width - 0.3, car.a, car.wreck ? BLACK : GLASS)
    else solid.add(cx + c * 0.9, 0.35 + 0.7, cz + s * 0.9, 0.3, 0.6, spec.width - 0.2, car.a, GLASS)
    if (car.kind === 'police') {
      solid.add(car.x + c * 1.4, 0.36, car.z + s * 1.4, 1, high + 0.01, spec.width + 0.02, car.a, BLACK)
      solid.add(car.x - c * 1.6, 0.36, car.z - s * 1.6, 0.8, high + 0.01, spec.width + 0.02, car.a, BLACK)
      const flash = car.chase && stars > 0 && !car.wreck ? Math.floor(t * 6) % 2 : -1
      const [lx, lz] = at(-0.3, spec.width * 0.2)
      const [rx, rz] = at(-0.3, -spec.width * 0.2)
      solid.add(lx, 1.95 + 0.05, lz, 0.5, 0.25, 0.6, car.a, flash === 0 ? rgb('#ff2a2a') : rgb('#7a1a1a'), 1, flash === 0 ? GLOW : 0)
      solid.add(rx, 1.95 + 0.05, rz, 0.5, 0.25, 0.6, car.a, flash === 1 ? rgb('#2a6bff') : rgb('#1a2a7a'), 1, flash === 1 ? GLOW : 0)
    } else if (car.kind === 'sports' || car.kind === 'gold') {
      const [sx, sz] = at(-spec.length / 2 + 0.3, 0)
      solid.add(sx, 0.35 + high, sz, 0.4, 0.25, spec.width, car.a, shade(body, 0.7))
    }
    // Wheels, and lights at both ends.
    for (const along of [spec.length / 2 - 0.9, -spec.length / 2 + 0.9]) {
      for (const aside of [spec.width / 2, -spec.width / 2]) {
        const [wx, wz] = at(along, aside)
        solid.add(wx, 0, wz, 0.9, 0.8, 0.3, car.a, BLACK)
      }
    }
    if (!car.wreck) {
      for (const aside of [spec.width / 2 - 0.35, -spec.width / 2 + 0.35]) {
        const [fx, fz] = at(spec.length / 2, aside)
        solid.add(fx, 0.55, fz, 0.1, 0.3, 0.4, car.a, rgb('#fff6c8'), 1, GLOW)
        const [bx, bz] = at(-spec.length / 2, aside)
        solid.add(bx, 0.55, bz, 0.1, 0.3, 0.4, car.a, rgb('#c21d1d'), 1, GLOW)
      }
    }
  }
  const people: Person[] = city.car < 0 ? [...city.people, city.player] : city.people
  for (const p of people) {
    if (!near(p.x, p.z)) continue
    const shirt = rgb(p.shirt)
    const skin = rgb(p.skin)
    const legs = p.role === 'cop' ? rgb('#16244f') : p.role === 'gang' ? rgb('#222222') : rgb('#3a3f55')
    const c = Math.cos(p.a)
    const s = Math.sin(p.a)
    if (p.down >= 0) {
      solid.add(p.x, 0, p.z, 1.7, 0.4, 0.6, p.a, shirt)
      solid.add(p.x + c * 1, 0, p.z + s * 1, 0.45, 0.4, 0.45, p.a, skin)
      continue
    }
    see.add(p.x + 0.2, 0.02, p.z + 0.2, 0.9, 0.02, 0.9, 0, BLACK, 0.3)
    const swing = Math.sin(p.stride * 2.2) * 0.35
    for (const side of [1, -1]) {
      const lx = p.x - s * 0.17 * side + c * swing * side
      const lz = p.z + c * 0.17 * side + s * swing * side
      solid.add(lx, 0, lz, 0.28, 0.8, 0.26, p.a, legs)
    }
    solid.add(p.x, 0.8, p.z, 0.45, 0.75, 0.75, p.a, shirt)
    solid.add(p.x, 1.55, p.z, 0.42, 0.42, 0.42, p.a, skin)
    if (p.role === 'cop') solid.add(p.x, 1.95, p.z, 0.5, 0.14, 0.5, p.a, rgb('#16244f'))
    if (p.role === 'gang') solid.add(p.x - c * 0.05, 1.93, p.z - s * 0.05, 0.48, 0.12, 0.48, p.a, shade(shirt, 0.6))
    if (p.role === 'player') solid.add(p.x, 1.97, p.z, 0.44, 0.1, 0.44, p.a, rgb('#2a2a2a'))
    if (p.role !== 'civ') solid.add(p.x + c * 0.45, 1.05, p.z + s * 0.45, 0.5, 0.15, 0.15, p.a, BLACK)
    if (p.mission) see.add(p.x, 2.6, p.z, 0.5, 0.5, 0.5, t * 3, rgb('#ff3b3b'), 0.9, GLOW)
  }
  for (const bullet of city.bullets) solid.add(bullet.x, 1.15, bullet.z, 0.8, 0.12, 0.12, Math.atan2(bullet.dz, bullet.dx), rgb('#fff27a'), 1, GLOW)
  for (const pickup of city.pickups) {
    if (!near(pickup.x, pickup.z)) continue
    solid.add(pickup.x, 0.4 + Math.sin(t * 4 + pickup.x) * 0.2, pickup.z, 0.8, 0.5, 0.5, t * 2, rgb('#3ddc84'), 1, GLOW)
  }
  for (const fx of city.fx) {
    const k = fx.t / fx.life
    if (fx.kind === 'boom') {
      const size = 2 + k * 9
      see.add(fx.x, 0.2, fx.z, size, size * 0.7, size, k, rgb(k < 0.3 ? '#fff2a8' : '#ff7a1a'), 0.85 * (1 - k), GLOW)
    } else if (fx.kind === 'fire') {
      see.add(fx.x, fx.y + k * 2, fx.z, 0.9 * (1 - k) + 0.2, 0.9 * (1 - k) + 0.2, 0.9 * (1 - k) + 0.2, k, rgb(k < 0.5 ? '#ffb02e' : '#ff4a1a'), 0.9, GLOW)
    } else if (fx.kind === 'smoke') {
      const size = 0.8 + k * 1.5
      see.add(fx.x, fx.y + k * 4, fx.z, size, size, size, k, rgb('#5a5a5a'), 0.5 * (1 - k))
    } else {
      see.add(fx.x, fx.y, fx.z, 0.5, 0.5, 0.5, 0, rgb(fx.kind === 'flash' ? '#fff27a' : '#ffd27a'), 1 - k, GLOW)
    }
  }
  markers(city, solid, see)
}

function beam(see: Boxes, solid: Boxes, x: number, z: number, color: Rgb, t: number, height = 18) {
  const pulse = 0.25 + 0.1 * Math.sin(t * 4)
  see.add(x, 0, z, 2.6, height, 2.6, t * 0.6, color, pulse, GLOW)
  solid.add(x, 0.26, z, 4.2, 0.06, 4.2, t * 0.6, color, 1, GLOW)
}

function markers(city: City, solid: Boxes, see: Boxes) {
  const t = city.time
  const { world } = city
  const mission = city.mission
  if (!mission && !city.out) {
    world.givers.forEach((spot, giver) => beam(see, solid, spot.x, spot.z, rgb(GIVER_COLORS[giver]!), t))
  }
  if (city.heat > 0) beam(see, solid, world.spray.x, world.spray.z, rgb('#ff4fd8'), t, 8)
  const goal = objective(city)
  const target = goal.target
  if (target && mission && mission.kind !== 'hit') {
    if (mission.kind === 'race') {
      // The gate: two posts and a band across.
      const a = Math.atan2(target.z - city.player.z, target.x - city.player.x)
      for (const side of [1, -1]) solid.add(target.x - Math.sin(a) * 5 * side, 0, target.z + Math.cos(a) * 5 * side, 0.6, 4, 0.6, a, rgb('#ffd60a'), 1, GLOW)
      see.add(target.x, 3.4, target.z, 0.4, 0.6, 10, a, rgb('#ffd60a'), 0.8, GLOW)
    } else {
      beam(see, solid, target.x, target.z, rgb('#ffd60a'), t, mission.kind === 'boost' && mission.stage === 0 ? 8 : 18)
    }
  }
  // An arrow at the player's feet towards where to go.
  if (target && !city.out) {
    const from = city.car >= 0 ? city.cars.find(car => car.id === city.car) ?? city.player : city.player
    const d = Math.hypot(target.x - from.x, target.z - from.z)
    if (d > 8) {
      const a = Math.atan2(target.z - from.z, target.x - from.x)
      const r = city.car >= 0 ? 4.4 : 2.4
      const tip = { x: from.x + Math.cos(a) * r, z: from.z + Math.sin(a) * r }
      for (const side of [1, -1]) {
        const wing = a + side * 2.5
        solid.add(tip.x + Math.cos(wing) * 0.45, 0.3, tip.z + Math.sin(wing) * 0.45, 1, 0.12, 0.22, a - side * 0.65, rgb('#ffd60a'), 1, GLOW)
      }
    }
  }
}

/** Where the camera looks and from how high: higher the faster the player goes. */
export function cameraHeight(city: City): number {
  const car = city.car >= 0 ? city.cars.find(c => c.id === city.car) : undefined
  return car ? 36 + Math.min(34, speedOf(car) * 1.1) : 36
}

