import { BOX, CAPSULE, CONE as SHARP, type Frame, type Look, MAT, mix, PYRAMID, rgb, type Rgb, ROUND_CONE as CONE, Scene, shade, SPHERE as BALL, TUBE as POST, turnPoint, WEDGE } from '../poly/render'
import { BEASTS, BLOWS, type Attack, type Looks, type WeaponType } from './data'
import { type BeastState, partsOf, type World } from './logic'
import { heightAt, LAVA, lavaDepth, type Place, poolDepth, WATER } from './world'

/** Ashen Hunt in dark, rough low-poly: cold moonlight, fog close in, torchlight, ash and rain. */

type V3 = [number, number, number]
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v)
  return [v[0] / l, v[1] / l, v[2] / l]
}
const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}

const C = {
  earth: rgb('#3a3428'), moss: rgb('#34402a'), mud: rgb('#2e2a22'), mire: rgb('#2a3224'), basalt: rgb('#242022'), ash: rgb('#4a4442'), cobble: rgb('#4a4640'), cobble2: rgb('#3e3a36'),
  cliff: rgb('#4a4440'), cliff2: rgb('#3a3632'), bark: rgb('#2a2220'), pine: rgb('#1e2a22'), pine2: rgb('#26342a'), dead: rgb('#3a322c'), rock: rgb('#4e4a48'), stone: rgb('#5a5650'),
  wood: rgb('#4a3a2a'), roof: rgb('#2e2a2c'), wall: rgb('#5a524a'), plaster: rgb('#6a5e50'), iron: rgb('#5a5a60'), flame: rgb('#ffa040'), ember: rgb('#ff6a20'), lava: rgb('#ff5a10'),
  water: rgb('#1e2a22'), blood: rgb('#6a0a0a'), dark: rgb('#0e0c0c'), bone: rgb('#d8ccb0'), shadow: rgb('#000000'), warn: rgb('#c81a1a'), poison: rgb('#6aa82a'),
}

// ── Light ────────────────────────────────────────────────────────────────────

const LOOKS: Record<string, Omit<Look, 'time'>> = {
  town: { sun: norm([-0.4, 0.75, 0.5]), sunColor: rgb('#6a78a0'), ambient: rgb('#2a2a38'), fog: rgb('#141820'), sky: rgb('#0c1018'), fogNear: 18, fogFar: 85, clouds: 0.7, soft: { sky: rgb('#3a4258'), ground: rgb('#1a1610') } },
  wood: { sun: norm([0.3, 0.8, -0.4]), sunColor: rgb('#5a6a8a'), ambient: rgb('#1e2420'), fog: rgb('#1a2018'), sky: rgb('#0e1210'), fogNear: 12, fogFar: 70, clouds: 0.8, soft: { sky: rgb('#2e3a3a'), ground: rgb('#14160e') } },
  mire: { sun: norm([0.5, 0.7, 0.3]), sunColor: rgb('#6a7a5a'), ambient: rgb('#20261c'), fog: rgb('#2a3426'), sky: rgb('#1a2018'), fogNear: 10, fogFar: 60, clouds: 0.9, soft: { sky: rgb('#3a4a34'), ground: rgb('#16180e') } },
  rift: { sun: norm([0.2, 0.6, 0.6]), sunColor: rgb('#8a5a4a'), ambient: rgb('#2a1a18'), fog: rgb('#2a1612'), sky: rgb('#1a0c0a'), fogNear: 16, fogFar: 90, clouds: 0.6, soft: { sky: rgb('#4a2a24'), ground: rgb('#3a1408') } },
}

export function lookOf(w: World, time: number, glows: { x: number; y: number; z: number; reach: number; color: Rgb }[]): Look {
  const h = w.hunter
  const look: Look = { ...LOOKS[w.place.id]!, time, shadows: { x: h.x, y: h.y, z: h.z, radius: 30 } }
  const lamps = [] as { x: number; y: number; z: number; reach: number; color: Rgb; d: number }[]
  // The hunter's own lantern, the torches, glowing eyes, fire.
  lamps.push({ x: h.x, y: h.y + 2.2, z: h.z, reach: 9, color: rgb('#b08050'), d: 0 })
  for (const torch of w.place.torches) {
    const flicker = 1 + Math.sin(time * 13 + torch.x) * 0.07 + Math.sin(time * 29 + torch.z) * 0.05
    lamps.push({ x: torch.x, y: torch.y + 0.6, z: torch.z, reach: 13 * flicker, color: shade(C.flame, flicker), d: Math.hypot(torch.x - h.x, torch.z - h.z) })
  }
  for (const glow of glows) lamps.push({ ...glow, d: Math.hypot(glow.x - h.x, glow.z - h.z) + 2 })
  look.lamps = lamps.sort((a, b) => a.d - b.d).slice(0, 8)
  return look
}

// ── The ground ───────────────────────────────────────────────────────────────

function groundColor(place: Place, x: number, y: number, z: number, up: number): Rgb {
  const n = hash(Math.floor(x * 1.3), Math.floor(z * 1.3)) * 0.12 - 0.06
  if (up < 0.7) return shade(mix(C.cliff, C.cliff2, hash(Math.floor(y * 3), 1)), 0.9 + n)
  switch (place.id) {
    case 'town': {
      const c = Math.hypot(x - place.size / 2, z - place.size / 2) < 12 || Math.abs(x - place.size / 2) < 3
      const tile = (Math.floor(x * 0.8) + Math.floor(z * 0.8)) % 2 === 0
      return c ? shade(tile ? C.cobble : C.cobble2, 1 + n) : shade(mix(C.mud, C.earth, 0.5), 1 + n)
    }
    case 'wood':
      return shade(mix(C.earth, C.moss, Math.max(0, Math.min(1, 0.5 + Math.sin(x * 0.11) * Math.cos(z * 0.09)))), 1 + n)
    case 'mire': {
      const pool = poolDepth(place, x, z)
      return shade(pool > 0.1 ? C.mud : mix(C.mire, C.moss, 0.3 + Math.sin(x * 0.2 + z * 0.13) * 0.2), 1 + n)
    }
    case 'rift': {
      const lava = lavaDepth(place, x, z)
      const near = Math.max(0, 1 - Math.abs(lava) * 0)
      return lava > 0 ? C.lava : shade(mix(C.basalt, C.ash, Math.max(0, Math.sin(x * 0.07) * 0.5 + 0.3)), (1 + n) * (0.9 + near * 0.1))
    }
  }
}

/** The ground of [place] as triangles of a metre. */
export function groundMesh(place: Place): Float32Array {
  const step = 1
  const margin = 8
  const n = Math.round((place.size + margin * 2) / step) + 1
  const x0 = -margin
  const height = new Float32Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height[j * n + i] = heightAt(place, x0 + i * step, x0 + j * step)
  const normal = (i: number, j: number): V3 => norm([height[j * n + Math.max(0, i - 1)]! - height[j * n + Math.min(n - 1, i + 1)]!, step * 2, height[Math.max(0, j - 1) * n + i]! - height[Math.min(n - 1, j + 1) * n + i]!])
  const out = new Float32Array((n - 1) * (n - 1) * 54)
  let o = 0
  const corner = (i: number, j: number) => {
    const x = x0 + i * step
    const z = x0 + j * step
    const y = height[j * n + i]!
    const nn = normal(i, j)
    const color = groundColor(place, x, y, z, nn[1])
    out[o++] = x; out[o++] = y; out[o++] = z
    out[o++] = nn[0]; out[o++] = nn[1]; out[o++] = nn[2]
    out[o++] = color[0]; out[o++] = color[1]; out[o++] = color[2]
  }
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    if ((i + j) % 2 === 0) {
      corner(i, j); corner(i, j + 1); corner(i + 1, j)
      corner(i + 1, j); corner(i, j + 1); corner(i + 1, j + 1)
    } else {
      corner(i, j); corner(i + 1, j + 1); corner(i + 1, j)
      corner(i, j); corner(i, j + 1); corner(i + 1, j + 1)
    }
  }
  return out
}

// ── What stands still ────────────────────────────────────────────────────────

export function fixedScene(place: Place): Scene {
  const scene = new Scene(4096)
  for (const tree of place.trees) {
    const g = heightAt(place, tree.x, tree.z)
    const h = hash(tree.x, tree.z)
    if (tree.kind === 'pine') {
      scene.add(POST, tree.x, g + tree.h * 0.35, tree.z, 0.5, tree.h * 0.7, 0.5, C.bark, 0, tree.lean, 0, 1, 0, MAT.bark)
      for (let k = 0; k < 4; k++) scene.add(SHARP, tree.x + tree.lean * k * 1.5, g + tree.h * (0.35 + k * 0.15), tree.z, 3.4 - k * 0.7, tree.h * 0.28, 3.4 - k * 0.7, k % 2 ? C.pine : C.pine2, h * 9 + k, 0, 0, 1, 0, MAT.leaf)
    } else {
      // Bare and twisted: the trunk and a few crooked limbs.
      scene.add(POST, tree.x, g + tree.h * 0.4, tree.z, 0.45, tree.h * 0.8, 0.45, tree.kind === 'drowned' ? rgb('#2a2a24') : C.dead, h * 6, tree.lean, 0, 1, 0, MAT.bark)
      for (let k = 0; k < 5; k++) {
        const a = h * 6 + k * 1.3
        const y = g + tree.h * (0.45 + k * 0.08)
        scene.add(CAPSULE, tree.x + Math.sin(a) * 0.9, y + 0.5, tree.z + Math.cos(a) * 0.9, 0.16, 2.2 - k * 0.2, 0.16, C.dead, a, 0.9 + hash(k, h) * 0.4, 0, 1, 0, MAT.bark)
      }
      if (tree.kind === 'drowned') for (let k = 0; k < 4; k++) scene.add(CAPSULE, tree.x + Math.sin(k * 1.6 + h) * 0.7, g + 0.2, tree.z + Math.cos(k * 1.6 + h) * 0.7, 0.2, 1.6, 0.2, rgb('#24241e'), k * 1.6 + h, 1.2, 0, 1, 0, MAT.bark)
    }
  }
  for (const rock of place.rocks) {
    const g = heightAt(place, rock.x, rock.z)
    const h = hash(rock.x, rock.z)
    if (rock.kind === 'grave') {
      scene.add(BOX, rock.x, g + 0.5, rock.z, 0.6, 1, 0.18, C.stone, h * 0.4 - 0.2, h * 0.3 - 0.15, 0, 1, 0, MAT.stone)
      scene.add(BOX, rock.x, g + 0.05, rock.z + 0.7, 0.8, 0.12, 1.4, C.earth, 0, 0, 0, 1, 0, MAT.ground)
    } else if (rock.kind === 'pillar') {
      const color = place.id === 'town' ? C.stone : C.basalt
      if (place.id === 'town') {
        // The statue of the first hunter, sword down, in the square.
        scene.add(BOX, rock.x, g + 0.8, rock.z, 3, 1.6, 3, C.stone, 0, 0, 0, 1, 0, MAT.stone)
        scene.add(CAPSULE, rock.x, g + 3.0, rock.z, 0.9, 2.8, 0.7, shade(C.stone, 0.85), 0, 0, 0, 1, 0, MAT.stone)
        scene.add(BALL, rock.x, g + 4.6, rock.z, 0.6, 0.7, 0.6, shade(C.stone, 0.85), 0, 0, 0, 1, 0, MAT.stone)
        scene.add(BOX, rock.x, g + 2.6, rock.z + 0.6, 0.18, 3.4, 0.06, shade(C.stone, 0.75), 0, 0, 0, 1, 0, MAT.stone)
      } else for (let k = 0; k < 3; k++) scene.add(POST, rock.x + (k - 1) * rock.r * 0.4, g + rock.h * (0.5 - k * 0.1), rock.z + (k % 2) * rock.r * 0.3, rock.r * 0.7, rock.h * (1 - k * 0.2), rock.r * 0.7, shade(color, 1 - k * 0.08), h * 5 + k, 0, 0, 1, 0, MAT.stone)
    } else {
      scene.add(BALL, rock.x, g + rock.h * 0.35, rock.z, rock.r * 2.1, rock.h * 1.1, rock.r * 1.8, place.id === 'rift' ? C.basalt : C.rock, h * 6, h * 0.3, 0, 1, 0, MAT.stone)
      scene.add(BALL, rock.x + rock.r * 0.4, g + rock.h * 0.6, rock.z - rock.r * 0.2, rock.r, rock.h * 0.6, rock.r * 0.9, shade(place.id === 'rift' ? C.basalt : C.rock, 1.1), h * 4, 0, 0, 1, 0, MAT.stone)
    }
  }
  for (const rect of place.rects) {
    const cx = (rect.x0 + rect.x1) / 2
    const cz = (rect.z0 + rect.z1) / 2
    const w = rect.x1 - rect.x0
    const d = rect.z1 - rect.z0
    const g = heightAt(place, cx, cz)
    const wall = Math.min(w, d) < 2
    if (wall) {
      scene.add(BOX, cx, g + rect.h / 2, cz, w, rect.h, d, C.wall, 0, 0, 0, 1, 0, MAT.brick)
      // Battlements on the town wall, broken stone on the chapel.
      if (place.id === 'town') for (let k = 0; k < Math.max(w, d) / 2; k++) {
        const along = -Math.max(w, d) / 2 + 1 + k * 2
        scene.add(BOX, cx + (w > d ? along : 0), g + rect.h + 0.4, cz + (w > d ? 0 : along), w > d ? 1 : w, 0.8, w > d ? d : 1, C.wall, 0, 0, 0, 1, 0, MAT.brick)
      }
    } else {
      // A house: stone below, dark timber and plaster above, a steep roof.
      scene.add(BOX, cx, g + rect.h * 0.3, cz, w, rect.h * 0.6, d, C.wall, 0, 0, 0, 1, 0, MAT.brick)
      scene.add(BOX, cx, g + rect.h * 0.75, cz, w - 0.2, rect.h * 0.3, d - 0.2, C.plaster, 0, 0, 0, 1, 0, MAT.plain)
      for (let k = 0; k <= 3; k++) scene.add(BOX, rect.x0 + (k / 3) * w, g + rect.h * 0.75, cz, 0.2, rect.h * 0.32, d, C.wood, 0, 0, 0, 1, 0, MAT.wood)
      const long = w >= d
      scene.add(WEDGE, cx, g + rect.h + 1.2, cz - (long ? d * 0.25 : 0), long ? w + 0.6 : w * 0.55, 2.4, long ? d * 0.55 : d + 0.6, C.roof, long ? 0 : Math.PI / 2, 0, 0, 1, 0, MAT.roof)
      scene.add(WEDGE, cx, g + rect.h + 1.2, cz + (long ? d * 0.25 : 0), long ? w + 0.6 : w * 0.55, 2.4, long ? d * 0.55 : d + 0.6, C.roof, long ? Math.PI : -Math.PI / 2, 0, 0, 1, 0, MAT.roof)
      // Lit windows.
      for (let k = 0; k < 2; k++) scene.add(BOX, cx + (k ? 1 : -1) * w * 0.25, g + rect.h * 0.45, rect.z1 + 0.02, 0.8, 1, 0.05, rgb('#ffb060'), 0, 0, 0, 1, 0.9, MAT.plain)
    }
  }
  // Torch posts and braziers; flames are drawn each frame.
  for (const torch of place.torches) scene.add(POST, torch.x, torch.y - 0.9, torch.z, 0.16, 1.8, 0.16, C.iron, 0, 0, 0, 1, 0, MAT.metal)
  if (place.id === 'town') {
    const s = place.size
    const c = s / 2
    // The forge's anvil and hearth, the board, the chest, the gate's arch.
    scene.add(BOX, 17.5, 0.45, c - 4, 1.2, 0.5, 0.6, C.iron, 0, 0, 0, 1, 0, MAT.metal)
    scene.add(BOX, 17.5, 0.2, c - 4, 0.6, 0.4, 0.4, C.iron, 0, 0, 0, 1, 0, MAT.metal)
    scene.add(BOX, 16.6, 0.6, c + 1.5, 1.6, 1.2, 1.6, C.wall, 0, 0, 0, 1, 0, MAT.brick)
    scene.add(BOX, 16.6, 1.0, c + 1.5, 1.0, 0.4, 1.0, C.ember, 0, 0, 0, 1, 1, MAT.plain)
    for (const side of [-1, 1]) scene.add(POST, c + side * 1.4, 1.1, 18.2, 0.15, 2.2, 0.15, C.wood, 0, 0, 0, 1, 0, MAT.wood)
    scene.add(BOX, c, 1.8, 18.2, 3.2, 1.6, 0.15, C.wood, 0, 0, 0, 1, 0, MAT.wood)
    for (let k = 0; k < 6; k++) scene.add(BOX, c - 1.2 + (k % 3) * 1.2, 1.5 + Math.floor(k / 3) * 0.7, 18.3, 0.8, 0.55, 0.02, rgb(['#c8b898', '#b8a888', '#d8c8a0'][k % 3]!), 0, 0, (k - 2.5) * 0.06, 1, 0, MAT.plain)
    scene.add(BOX, s - 17.5, 0.4, c - 5.6, 1.6, 0.8, 0.9, C.wood, 0, 0, 0, 1, 0, MAT.wood)
    scene.add(BOX, s - 17.5, 0.84, c - 5.6, 1.7, 0.1, 1.0, C.iron, 0, 0, 0, 1, 0, MAT.metal)
    for (const side of [-1, 1]) scene.add(BOX, c + side * 4.4, 4.5, s - 4.6, 1.6, 9, 1.6, C.wall, 0, 0, 0, 1, 0, MAT.brick)
    scene.add(BOX, c, 8.4, s - 4.6, 10.4, 1.4, 1.6, C.wall, 0, 0, 0, 1, 0, MAT.brick)
    // The gibbet by the gate, empty and creaking.
    scene.add(POST, c + 8, 2.5, s - 9, 0.25, 5, 0.25, C.wood, 0, 0, 0, 1, 0, MAT.wood)
    scene.add(BOX, c + 7, 4.9, s - 9, 2.2, 0.2, 0.2, C.wood, 0, 0, 0, 1, 0, MAT.wood)
    scene.add(POST, c + 6.2, 3.8, s - 9, 0.8, 1.6, 0.8, C.iron, 0, 0, 0, 1, 0, MAT.metal)
  } else {
    // The camp: a tent, a cold firepit, crates.
    const [cx, cz] = place.camp
    const g = heightAt(place, cx, cz)
    scene.add(PYRAMID, cx - 5, g + 1.2, cz + 3, 3.4, 2.4, 3.4, rgb('#4a3e30'), 0.785, 0, 0, 1, 0, MAT.cloth)
    for (let k = 0; k < 6; k++) scene.add(BALL, cx + Math.sin(k) * 0.9, g + 0.1, cz - 2 + Math.cos(k) * 0.9, 0.5, 0.3, 0.5, C.stone, 0, 0, 0, 1, 0, MAT.stone)
    scene.add(BOX, cx + 5, g + 0.4, cz + 2, 1, 0.8, 1, C.wood, 0.3, 0, 0, 1, 0, MAT.wood)
    // Lava runs in the rift.
    if (place.id === 'rift') for (let z = 0; z < place.size; z += 2) for (let x = 0; x < place.size; x += 2) if (lavaDepth(place, x + 1, z + 1) > 0.15) scene.add(BOX, x + 1, LAVA + heightAt(place, x + 1, z + 1) * 0 + 0.1, z + 1, 2.1, 0.2, 2.1, C.lava, 0, 0, 0, 1, 1, MAT.plain)
  }
  return scene
}

/** The mire's pools: drawn each frame, see-through. */
export function waterCells(place: Place): [number, number][] {
  const out: [number, number][] = []
  if (place.id !== 'mire') return out
  for (let z = 0; z < place.size; z += 3) for (let x = 0; x < place.size; x += 3) if (poolDepth(place, x + 1.5, z + 1.5) > 0.05 || heightAt(place, x + 1.5, z + 1.5) < WATER + 0.1) out.push([x + 1.5, z + 1.5])
  return out
}

// ── Hunters ──────────────────────────────────────────────────────────────────

type Put = (shape: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, color: Rgb, pitch?: number, roll?: number, glow?: number, mat?: number) => void
function parts(scene: Scene, x: number, y: number, z: number, yaw: number, pitch: number, pivot: number): Put {
  return (shape, ox, oy, oz, sx, sy, sz, color, ownPitch = 0, roll = 0, glow = 0, mat = scene.mat) => {
    const [px, py, pz] = turnPoint(ox, oy - pivot, oz, yaw, pitch)
    scene.add(shape, x + px, y + pivot + py, z + pz, sx, sy, sz, color, yaw, pitch + ownPitch, roll, 1, glow, mat)
  }
}
function bone(scene: Scene, a: V3, b: V3, r: number, color: Rgb, mat: number, shape = CAPSULE, flat = 1) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const dz = b[2] - a[2]
  const length = Math.hypot(dx, dy, dz)
  scene.add(shape, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r * 2, length + (shape === CAPSULE ? r * 2 : 0), r * 2 * flat, color, Math.atan2(dx, dz), Math.atan2(Math.hypot(dx, dz), dy), 0, 1, 0, mat)
}
const swingFrom = (from: V3, swing: number, length: number): V3 => [from[0], from[1] - Math.cos(swing) * length, from[2] - Math.sin(swing) * length]

export type HunterPose = { walk: number; speed: number; act: string; actT: number; combo: number; charge: number; weapon: WeaponType; tier: number; armor: number; time: number }

const ARMOR_COLOR = ['#5a4e44', '#c8bca0', '#5a3a2a', '#2e4030', '#3a2e2e']
const ARMOR_TRIM = ['#6a6a70', '#e8dcc0', '#d8c8a8', '#7aa04a', '#ff8a30']
const BLADE_COLOR = ['#8a8a92', '#d8ccb0', '#a88a6a', '#5a7a4a', '#4a3a3a']

/** How the arms stand for a blow: raised as it winds up, down through the cut, back after. */
function armSwing(pose: HunterPose): number | undefined {
  const t = pose.actT
  if (pose.act === 'charge') return -2.5 + Math.sin(pose.time * 40) * 0.04
  if (pose.act === 'light' || pose.act === 'heavy') {
    const hit = pose.weapon === 'twin' ? 0.12 : pose.weapon === 'blade' ? (pose.act === 'heavy' ? 0.3 : 0.4) : 0.32
    if (pose.weapon === 'twin' && pose.act === 'heavy') return -1.6
    if (t < hit) return 0.2 + (-2.6 - 0.2) * (t / hit)
    const after = Math.min(1, (t - hit) / 0.14)
    return -2.6 + (0.9 + 2.6) * after
  }
  if (pose.act === 'drink') return -2.2
  if (pose.act === 'carve') return -0.9 + Math.sin(pose.time * 14) * 0.4
  return undefined
}

/** A hunter of natural build in cloak and the armour of their tier, the weapon on the back or in hand. */
export function hunter(scene: Scene, x: number, y: number, z: number, face: number, looks: Looks, pose: HunterPose) {
  const phase = pose.walk * 2.2
  const stride = Math.min(1.6, pose.speed / 4.2)
  const moving = pose.speed > 0.3 && pose.act !== 'roll'
  const down = pose.act === 'down'
  const roll = pose.act === 'roll' ? Math.min(1, pose.actT / 0.55) * Math.PI * 2 : 0
  const pitch = roll ? roll : down ? -1.45 : moving ? stride * 0.12 : 0
  const pivot = roll ? 0.55 : 0.9
  const lift = y - (roll ? 0.35 * Math.sin(roll / 2) : 0) + (down ? -0.6 : 0) - (moving ? Math.abs(Math.cos(phase)) * 0.04 * stride : 0)
  const put = parts(scene, x, lift, z, face, pitch, pivot)
  const at = (ox: number, oy: number, oz: number): V3 => {
    const [px, py, pz] = turnPoint(ox, oy - pivot, oz, face, pitch)
    return [x + px, lift + pivot + py, z + pz]
  }
  const local = (p: V3) => at(p[0], p[1], p[2])
  const armor = rgb(ARMOR_COLOR[pose.armor] ?? ARMOR_COLOR[0]!)
  const trim = rgb(ARMOR_TRIM[pose.armor] ?? ARMOR_TRIM[0]!)
  const cloak = rgb(looks.cloak)
  const skin = rgb(looks.skin)
  const legs = shade(armor, 0.7)
  const boots = rgb('#1e1a18')
  const tuck = roll ? 1.6 : 0
  for (const side of [-1, 1]) {
    const step = Math.sin(phase + (side > 0 ? Math.PI : 0))
    const swing = moving ? step * 0.55 * stride : tuck ? -1.4 : 0
    const knee = moving ? 0.15 + Math.max(0, Math.cos(phase + (side > 0 ? Math.PI : 0) + 0.6)) * 0.9 * stride : tuck ? 2.2 : 0.12
    const hip: V3 = [side * 0.12, 0.93, 0]
    const kneeAt = swingFrom(hip, swing, 0.45)
    const ankle = swingFrom(kneeAt, swing + knee, 0.43)
    bone(scene, local(hip), local(kneeAt), 0.095, legs, MAT.cloth)
    bone(scene, local(kneeAt), local(ankle), 0.085, boots, MAT.wood)
    const toe: V3 = [ankle[0], ankle[1] - Math.sin(swing + knee) * 0.18, ankle[2] + Math.cos(swing + knee) * 0.18]
    bone(scene, local(ankle), local(toe), 0.07, boots, MAT.wood)
    if (pose.armor >= 2) put(BALL, kneeAt[0], kneeAt[1], kneeAt[2] + 0.06, 0.16, 0.14, 0.12, trim, 0, 0, 0, MAT.metal)
  }
  // Body: a cuirass over a tunic, a belt, the cloak behind.
  put(CAPSULE, 0, 1.26, 0, 0.46, 0.62, 0.3, armor, 0, 0, 0, pose.armor ? MAT.metal : MAT.cloth)
  put(BOX, 0, 1.0, 0, 0.44, 0.08, 0.3, rgb('#2a1e16'), 0, 0, 0, MAT.wood)
  put(BOX, 0, 0.82, 0.02, 0.42, 0.3, 0.3, shade(armor, 0.8), 0, 0, 0, MAT.cloth)
  const flutter = moving ? Math.sin(pose.time * 8) * 0.06 + stride * 0.25 : 0.05
  put(BOX, 0, 1.0, -0.2, 0.52, 0.95, 0.04, cloak, flutter, 0, 0, MAT.cloth)
  // Pauldrons, bigger with each tier; horns of the beast on the high ones.
  for (const side of [-1, 1]) {
    put(BALL, side * 0.27, 1.5, 0, 0.24 + pose.armor * 0.03, 0.18 + pose.armor * 0.02, 0.26, pose.armor ? trim : cloak, 0, side * 0.3, pose.armor === 4 ? 0.2 : 0, MAT.metal)
    if (pose.armor >= 2) put(SHARP, side * 0.36, 1.66, -0.02, 0.08, 0.22, 0.08, rgb('#d8ccb0'), 0, side * -0.7, 0, MAT.plain)
  }
  // Arms, and the weapon.
  const swingAll = armSwing(pose)
  const hands: V3[] = []
  for (const side of [-1, 1]) {
    const step = Math.sin(phase + (side > 0 ? 0 : Math.PI))
    let swing = moving ? step * 0.5 * stride : tuck ? -1.2 : 0.1
    if (swingAll !== undefined) swing = pose.weapon === 'twin' && pose.act === 'light' ? (side > 0 === (pose.combo % 2 === 0) ? swingAll : 0.2) : swingAll
    if (pose.weapon === 'twin' && pose.act === 'heavy') swing = -1.6
    if (pose.act === 'drink' && side < 0) swing = 0.1
    const shoulder: V3 = [side * 0.25, 1.46, 0]
    const inward = swingAll !== undefined && pose.weapon !== 'twin' ? -side * 0.1 : 0
    const elbow = swingFrom(shoulder, swing, 0.3)
    const wrist = swingFrom(elbow, swing - (swingAll !== undefined ? 0.15 : 0.35), 0.28)
    elbow[0] += inward
    wrist[0] += inward * 1.8
    bone(scene, local(shoulder), local(elbow), 0.07, shade(armor, 0.85), MAT.cloth)
    bone(scene, local(elbow), local(wrist), 0.065, pose.armor ? trim : shade(armor, 0.85), MAT.metal)
    const hand = local([wrist[0], wrist[1] - 0.04, wrist[2]])
    scene.add(BALL, hand[0], hand[1], hand[2], 0.11, 0.12, 0.1, rgb('#2a2220'), face, pitch, 0, 1, 0, MAT.cloth)
    hands.push(hand)
    if (pose.act === 'drink' && side > 0) scene.add(CAPSULE, hand[0], hand[1] + 0.1, hand[2], 0.08, 0.18, 0.08, rgb('#5aa84a'), 0, 0, 0, 1, 0.6, MAT.plain)
  }
  // Neck and head under a hood, or a helm.
  put(POST, 0, 1.56, 0, 0.13, 0.12, 0.13, skin, 0, 0, 0, MAT.skin)
  put(BALL, 0, 1.69, 0.01, 0.23, 0.27, 0.25, skin, 0, 0, 0, MAT.skin)
  for (const side of [-1, 1]) put(BALL, side * 0.05, 1.71, 0.115, 0.035, 0.025, 0.02, rgb('#0a0808'), 0, 0, 0, MAT.plain)
  put(BALL, 0, 1.76, -0.03, 0.26, 0.2, 0.27, rgb(looks.hair), 0, 0, 0, MAT.cloth)
  if (pose.armor >= 3) {
    put(BALL, 0, 1.73, 0, 0.31, 0.32, 0.32, armor, 0, 0, 0, MAT.metal)
    put(BOX, 0, 1.69, 0.15, 0.22, 0.04, 0.04, rgb('#0a0606'), 0, 0, pose.armor === 4 ? 0.8 : 0, MAT.plain)
    put(SHARP, 0, 1.95, -0.04, 0.06, 0.2, 0.18, trim, -0.3, 0, 0, MAT.metal)
  } else if (looks.hood) put(BALL, 0, 1.71, -0.04, 0.32, 0.34, 0.32, cloak, 0, 0, 0, MAT.cloth)
  // The weapon.
  const color = rgb(BLADE_COLOR[pose.tier] ?? BLADE_COLOR[0]!)
  const glow = pose.act === 'charge' ? Math.min(1, pose.charge / 1.6) * 0.8 : pose.tier === 4 ? 0.3 : 0
  if (swingAll === undefined || pose.act === 'drink' || pose.act === 'carve') {
    // On the back.
    const top = at(0.18, 1.75, -0.24)
    const bottom = at(-0.2, 0.55, -0.24)
    if (pose.weapon === 'blade') {
      bone(scene, top, bottom, 0.12, color, MAT.metal, BOX, 0.2)
      scene.add(BALL, top[0], top[1] + 0.05, top[2], 0.12, 0.12, 0.12, rgb('#3a2a1a'), 0, 0, 0, 1, 0, MAT.wood)
    } else if (pose.weapon === 'hammer') {
      bone(scene, top, bottom, 0.035, C.wood, MAT.wood)
      scene.add(BOX, bottom[0], bottom[1], bottom[2], 0.45, 0.3, 0.3, color, face, 0, 0, 1, 0, MAT.metal)
    } else for (const side of [-1, 1]) bone(scene, at(side * 0.15, 1.2, -0.22), at(side * 0.24, 0.6, -0.22), 0.05, color, MAT.metal, BOX, 0.3)
    return
  }
  if (pose.weapon === 'twin') {
    for (const hand of hands) {
      const dir = [hand[0] - x, 0, hand[2] - z]
      const tip: V3 = [hand[0] + Math.sin(face) * 0.7 + dir[0] * 0.2, hand[1] + 0.15, hand[2] + Math.cos(face) * 0.7 + dir[2]! * 0.2]
      bone(scene, hand, tip, 0.05, color, MAT.metal, BOX, 0.3)
    }
    return
  }
  // Two-handed: from the hands out along the arms' swing.
  const grip: V3 = [(hands[0]![0] + hands[1]![0]) / 2, (hands[0]![1] + hands[1]![1]) / 2, (hands[0]![2] + hands[1]![2]) / 2]
  const sw = swingAll
  const reach = pose.weapon === 'blade' ? 1.7 : 1.3
  const [dx, dy, dz] = turnPoint(0, -Math.cos(sw), -Math.sin(sw), face, pitch)
  const tip: V3 = [grip[0] + dx * reach, grip[1] + dy * reach, grip[2] + dz * reach]
  if (pose.weapon === 'blade') {
    bone(scene, grip, tip, 0.14, color, MAT.metal, BOX, 0.18)
    if (glow) scene.add(BALL, tip[0], tip[1], tip[2], 0.3, 0.3, 0.3, C.flame, 0, 0, 0, 0.8, glow, MAT.plain)
  } else {
    bone(scene, grip, tip, 0.04, C.wood, MAT.wood)
    scene.add(BOX, tip[0], tip[1], tip[2], 0.5, 0.34, 0.34, color, face, Math.atan2(Math.hypot(dx, dz), dy), 0, 1, glow, MAT.metal)
  }
}

// ── Beasts ───────────────────────────────────────────────────────────────────

/** A beast: four legs, a long body, a head with jaws, a tail of segments; the kind's horns, frills or wings. */
export function beast(scene: Scene, see: Scene, place: Place, b: BeastState, time: number) {
  const kind = BEASTS[b.kind]
  const s = kind.size
  const g = heightAt(place, b.x, b.z)
  const color = rgb(kind.color)
  const belly = rgb(kind.belly)
  const dead = b.act === 'dead'
  const moving = b.act === 'walk' || b.act === 'flee' || (b.act === 'charge' && b.t > BLOWS.charge.windup)
  const pace = b.act === 'charge' ? 3 : b.act === 'flee' ? 0.7 : 1.2
  const phase = time * 5 * pace + b.id
  const t = b.t
  const blow = b.act in BLOWS ? BLOWS[b.act as Attack] : undefined
  const winding = blow ? t < blow.windup : false
  const striking = blow ? t >= blow.windup && t < blow.windup + blow.active : false
  // Leaning: back on the haunches winding up a bite, low for a charge, high for a roar.
  let lean = 0
  if (b.act === 'bite') lean = winding ? -0.15 : striking ? 0.25 : 0
  if (b.act === 'roar' || b.act === 'breath') lean = winding ? -0.3 : -0.12
  if (b.act === 'charge') lean = winding ? 0.15 : 0.1
  if (b.act === 'stomp') lean = winding ? -0.45 * Math.min(1, t / blow!.windup) : 0.1
  let rise = 0
  if (b.act === 'leap' && striking) rise = Math.sin(((t - blow!.windup) / blow!.active) * Math.PI) * 4
  const stunSway = b.act === 'stun' ? Math.sin(time * 3) * 0.2 : 0
  const roll = dead ? Math.PI / 2 * 0.92 : stunSway
  const pivotY = s * 0.9
  const y = g + rise + (dead ? -s * 0.35 : 0)
  const put = (shape: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, c: Rgb, pitch = 0, yawOff = 0, glow = 0, mat: number = MAT.skin) => {
    const [px, py, pz] = turnPoint(ox, oy - pivotY, oz, b.face, lean, roll)
    scene.add(shape, b.x + px, y + pivotY + py, b.z + pz, sx, sy, sz, c, b.face + yawOff, lean + pitch, roll, 1, glow, mat)
  }
  const tailSwing = b.act === 'tail' ? (winding ? -0.6 : striking ? Math.sin(((t - blow!.windup) / blow!.active) * Math.PI) * 2.6 : 0) : Math.sin(time * 1.5 + b.id) * 0.25
  const low = b.kind === 'mirewyrm' ? 0.65 : 1
  // Body.
  put(CAPSULE, 0, s * 0.95 * low, 0, s * 1.3, s * 2.8, s * 1.15 * low, color, Math.PI / 2)
  put(BALL, 0, s * 0.72 * low, 0.1, s * 1.05, s * 0.7, s * 2.2, belly, 0)
  if (b.kind === 'gorehorn') put(BALL, 0, s * 1.5, s * 0.4, s * 1.2, s * 0.9, s * 1.3, shade(color, 0.85))
  if (b.kind === 'mirewyrm') for (let k = 0; k < 6; k++) put(SHARP, 0, s * 1.35 * low, s * (0.9 - k * 0.45), s * 0.1, s * 0.5, s * 0.4, rgb('#4a5a2a'), -0.3)
  if (b.kind === 'ashmaw') {
    for (let k = 0; k < 5; k++) put(BALL, (k % 2 ? 0.3 : -0.3) * s, s * 1.3, s * (0.8 - k * 0.4), s * 0.22, s * 0.1, s * 0.3, C.ember, 0, 0, b.rage ? 1 : 0.6, MAT.plain)
    // Wings: folded along the sides, spread for a roar or a leap.
    const spread = b.act === 'roar' || b.act === 'leap' || b.act === 'breath' ? 1 : 0.15
    for (const side of [-1, 1]) {
      const flap = spread > 0.5 ? Math.sin(time * 8) * 0.2 : 0
      put(BOX, side * s * (0.7 + spread * 1.4), s * (1.5 + spread * 0.4), s * 0.2, s * (0.4 + spread * 2.6), s * 0.05, s * 1.8, shade(color, 0.7), 0, 0, 0, MAT.cloth)
      put(CAPSULE, side * s * (0.7 + spread * 1.2), s * (1.6 + spread * 0.5 + flap), s * 0.6, s * 0.12, s * (1 + spread * 2.4), s * 0.12, shade(color, 0.6), 0, side * (Math.PI / 2 - spread * 0.3))
    }
  }
  // Legs, front and back.
  for (const [fz, side] of [[0.9, -1], [0.9, 1], [-0.9, -1], [-0.9, 1]] as const) {
    const stepA = moving ? Math.sin(phase + (side > 0 ? 0 : Math.PI) + (fz > 0 ? 0 : Math.PI / 2)) * 0.5 : 0
    const hip: V3 = [side * s * 0.55, s * 0.95 * low, fz * s]
    const knee: V3 = [hip[0] + side * s * (b.kind === 'mirewyrm' ? 0.4 : 0.1), hip[1] - s * 0.45 * low, hip[2] - Math.sin(stepA) * s * 0.4]
    const foot: V3 = [knee[0], 0.05 - (y - g), knee[2] + Math.sin(stepA) * s * 0.2 + s * 0.1]
    const [ax, ay, az] = turnPoint(hip[0], hip[1] - pivotY, hip[2], b.face, lean, roll)
    const [bx, by, bz] = turnPoint(knee[0], knee[1] - pivotY, knee[2], b.face, lean, roll)
    const [cx, cy, cz] = turnPoint(foot[0], foot[1] - pivotY + (dead ? s : 0), foot[2], b.face, dead ? lean : 0, roll)
    bone(scene, [b.x + ax, y + pivotY + ay, b.z + az], [b.x + bx, y + pivotY + by, b.z + bz], s * 0.2, shade(color, 0.9), MAT.skin)
    bone(scene, [b.x + bx, y + pivotY + by, b.z + bz], [b.x + cx, y + pivotY + cy, b.z + cz], s * 0.15, shade(color, 0.8), MAT.skin)
    scene.add(SHARP, b.x + cx, y + pivotY + cy + s * 0.05, b.z + cz, s * 0.25, s * 0.15, s * 0.25, C.bone, b.face, Math.PI / 2, roll, 1, 0, MAT.plain)
  }
  // Neck and head; the jaw opens winding up a bite, a roar or the breath.
  const hz = s * 1.65
  const hy = s * (b.kind === 'mirewyrm' ? 0.85 : 1.25)
  put(CAPSULE, 0, s * 1.1 * low, s * 1.25, s * 0.6, s * 0.9, s * 0.6, color, 1.1)
  put(BALL, 0, hy, hz, s * 0.8, s * 0.6, s * 1.0, color)
  const open = b.act === 'bite' ? (winding ? Math.min(1, t / 0.3) : striking ? 0.1 : 0.3) : b.act === 'roar' || b.act === 'breath' || b.act === 'spit' ? 0.9 : dead ? 0.5 : 0.1
  put(BALL, 0, hy - s * 0.25 - open * s * 0.12, hz + s * 0.2, s * 0.6, s * 0.22, s * 0.8, shade(color, 0.85), open * 0.5)
  for (let k = 0; k < 4; k++) put(SHARP, (k - 1.5) * s * 0.14, hy - s * 0.12, hz + s * 0.52, s * 0.05, s * 0.14, s * 0.05, C.bone, Math.PI)
  // Eyes: glowing, brighter in rage; dark in death.
  const eye = b.rage ? rgb('#ff2a1a') : rgb(kind.eyes)
  for (const side of [-1, 1]) put(BALL, side * s * 0.28, hy + s * 0.12, hz + s * 0.35, s * 0.12, s * 0.08, s * 0.08, dead ? C.dark : eye, 0, 0, dead ? 0 : 1, MAT.plain)
  if (b.kind === 'gorehorn') for (const side of [-1, 1]) {
    if (b.broke.head && side > 0) continue
    put(CONE, side * s * 0.38, hy + s * 0.45, hz + s * 0.1, s * 0.22, s * 1.1, s * 0.22, C.bone, 0.9, side * -0.4, 0, MAT.plain)
    put(CONE, side * s * 0.25, hy - s * 0.2, hz + s * 0.5, s * 0.1, s * 0.5, s * 0.1, C.bone, 1.9, side * 0.3, 0, MAT.plain)
  }
  if (b.kind === 'mirewyrm' && !b.broke.head) for (const side of [-1, 1]) put(BOX, side * s * 0.45, hy + s * 0.1, hz - s * 0.1, s * 0.06, s * 0.6, s * 0.5, rgb('#5a6a2a'), -0.3, side * 0.6, 0, MAT.cloth)
  if (b.kind === 'ashmaw') for (const side of [-1, 1]) if (!(b.broke.head && side > 0)) put(SHARP, side * s * 0.3, hy + s * 0.45, hz - s * 0.2, s * 0.14, s * 0.7, s * 0.14, rgb('#1a1414'), -0.7, 0, 0, MAT.plain)
  if (b.kind === 'gnasher') for (const side of [-1, 1]) put(PYRAMID, side * s * 0.25, hy + s * 0.45, hz - s * 0.1, s * 0.25, s * 0.4, s * 0.12, color, -0.2)
  if ((b.act === 'spit' && winding) || (b.act === 'breath' && winding)) put(BALL, 0, hy - s * 0.1, hz + s * 0.6, s * 0.4, s * 0.4, s * 0.4, b.act === 'spit' ? C.poison : C.flame, 0, 0, 1, MAT.plain)
  // The tail: segments following round as it swings; shorter once cut.
  const segments = b.broke.tail ? 3 : b.kind === 'mirewyrm' ? 7 : 5
  let px = 0
  let pz = -s * 1.3
  let angle = 0
  for (let k = 0; k < segments; k++) {
    angle += tailSwing * 0.22 + Math.sin(time * 2 + k) * 0.03
    const len = s * (b.kind === 'mirewyrm' ? 0.7 : 0.6)
    const nx = px - Math.sin(angle) * len
    const nz = pz - Math.cos(angle) * len
    const r = s * (0.45 - k * 0.06)
    put(CAPSULE, (px + nx) / 2, s * (0.95 - k * 0.1) * low, (pz + nz) / 2, Math.max(0.08, r), len + r, Math.max(0.08, r), k % 2 ? color : shade(color, 0.9), Math.PI / 2, angle)
    if (b.kind === 'gorehorn' && k === segments - 1 && !b.broke.tail) put(BALL, nx, s * (0.95 - k * 0.1), nz, s * 0.5, s * 0.4, s * 0.5, C.bone, 0, 0, 0, MAT.stone)
    px = nx
    pz = nz
  }
  // A dazed beast sees stars.
  if (b.act === 'stun') for (let k = 0; k < 3; k++) {
    const a = time * 4 + (k * Math.PI * 2) / 3
    const head = partsOf(b).head
    see.add(BALL, head.x + Math.sin(a) * s * 0.6, g + hy + s * 0.8, head.z + Math.cos(a) * s * 0.6, 0.18, 0.18, 0.18, rgb('#ffe080'), 0, 0, 0, 0.9, 1, MAT.plain)
  }
  // Under it, a shadow.
  see.add(POST, b.x, g + 0.05, b.z, s * 3, 0.02, s * 4, C.shadow, b.face, 0, 0, dead ? 0.15 : 0.3)
}

/** The warning on the ground of a big blow winding up: where it will land. */
export function warning(see: Scene, place: Place, b: BeastState) {
  if (!(b.act in BLOWS) || b.kind === 'gnasher') return
  const blow = BLOWS[b.act as Attack]
  if (b.t > blow.windup + (b.act === 'breath' ? blow.active : 0.05)) return
  const k = Math.min(1, b.t / blow.windup)
  const alpha = 0.12 + k * 0.2
  const s = BEASTS[b.kind].size
  const g = (x: number, z: number) => heightAt(place, x, z) + 0.08
  switch (b.act) {
    case 'stomp':
      see.add(POST, b.x, g(b.x, b.z), b.z, blow.reach * (s / 1.5) * 2 * k, 0.02, blow.reach * (s / 1.5) * 2 * k, C.warn, 0, 0, 0, alpha, 0.5)
      break
    case 'leap':
      see.add(POST, b.aim[0], g(b.aim[0], b.aim[1]), b.aim[1], blow.reach * 2 * k, 0.02, blow.reach * 2 * k, C.warn, 0, 0, 0, alpha, 0.5)
      break
    case 'spit':
      see.add(POST, b.aim[0], g(b.aim[0], b.aim[1]), b.aim[1], 4.8 * k, 0.02, 4.8 * k, C.poison, 0, 0, 0, alpha, 0.5)
      break
    case 'charge': {
      const len = 14
      see.add(BOX, b.x + Math.sin(b.face) * len / 2, g(b.x, b.z), b.z + Math.cos(b.face) * len / 2, s * 2, 0.02, len * k, C.warn, b.face, 0, 0, alpha * 0.7, 0.5)
      break
    }
    case 'breath': {
      const head = partsOf(b).head
      for (let r = 1; r <= 4; r++) see.add(POST, head.x + Math.sin(b.face) * r * 2, g(head.x, head.z), head.z + Math.cos(b.face) * r * 2, r * 1.3, 0.02, r * 1.3, C.warn, 0, 0, 0, alpha * 0.6, 0.5)
      break
    }
  }
}

// ── Each frame ───────────────────────────────────────────────────────────────

export type HunterView = { name: string; x: number; y: number; z: number; face: number; looks: Looks; pose: HunterPose }

export function buildFrame(w: World, frame: Frame, others: HunterView[], water: [number, number][], time: number, extra: (solid: Scene, see: Scene) => void) {
  const { solid, see } = frame
  solid.clear()
  see.clear()
  const h = w.hunter
  const tier = w.save.weapons[w.save.weapon] ?? 0
  hunter(solid, h.x, h.y, h.z, h.face, w.save.looks, { walk: h.walk, speed: h.speed, act: h.act, actT: h.actT, combo: h.combo, charge: h.charge, weapon: w.save.weapon, tier, armor: w.save.armor, time })
  see.add(POST, h.x, h.y + 0.05, h.z, 0.9, 0.02, 0.9, C.shadow, 0, 0, 0, 0.35)
  for (const other of others) {
    hunter(solid, other.x, other.y, other.z, other.face, other.looks, other.pose)
    see.add(POST, other.x, other.y + 0.05, other.z, 0.9, 0.02, 0.9, C.shadow, 0, 0, 0, 0.35)
  }
  for (const b of w.beasts) {
    if (Math.hypot(b.x - h.x, b.z - h.z) > 90) continue
    beast(solid, see, w.place, b, time)
    warning(see, w.place, b)
    for (const [px, pz] of b.pools) {
      const g = heightAt(w.place, px, pz) + 0.06
      see.add(POST, px, g, pz, 4.8, 0.04, 4.8, C.poison, 0, 0, 0, 0.45, 0.4, MAT.water)
      for (let k = 0; k < 3; k++) {
        const bt = (time * 0.8 + k / 3 + px) % 1
        see.add(BALL, px + Math.sin(k * 2.1 + px) * 1.2, g + bt * 0.4, pz + Math.cos(k * 2.1) * 1.2, 0.2 * (1 - bt), 0.2 * (1 - bt), 0.2 * (1 - bt), rgb('#a8e84a'), 0, 0, 0, 0.6, 0.6, MAT.plain)
      }
    }
  }
  // Torch flames.
  for (const torch of w.place.torches) {
    if (Math.hypot(torch.x - h.x, torch.z - h.z) > 60) continue
    for (let k = 0; k < 3; k++) {
      const f = (time * 3 + k / 3 + torch.x) % 1
      see.add(BALL, torch.x + Math.sin(time * 9 + k) * 0.05, torch.y + 0.1 + f * 0.6, torch.z, 0.35 * (1 - f), 0.5 * (1 - f), 0.35 * (1 - f), k ? C.flame : C.ember, 0, 0, 0, 0.85, 1, MAT.plain)
    }
  }
  // The mire's black water.
  for (const [x, z] of water) {
    if (Math.abs(x - h.x) > 60 || Math.abs(z - h.z) > 60) continue
    see.add(BOX, x, WATER, z, 3.05, 0.06, 3.05, C.water, 0, 0, 0, 0.82, 0, MAT.water)
  }
  extra(solid, see)
}
