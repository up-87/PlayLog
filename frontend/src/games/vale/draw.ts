import { BLADES, BOX, CAPSULE, type Frame, type Look, MAT, mix, PYRAMID, rgb, type Rgb, ROUND_CONE as CONE, Scene, shade, SPHERE as BALL, TUBE as POST, turnPoint, WEDGE } from '../poly/render'
import { aimPath, type Foe, type World, roomAt } from './logic'
import { type Area, CELL, groundOf, hash, type Holds, isSolid, roll, TILE, treeSpot, waterOf } from './world'

/** Ember Vale in low-poly 3D: the ground as one mesh, the rest of shapes. */

type V3 = [number, number, number]

const norm = (v: V3): V3 => {
  const l = Math.hypot(...v)
  return [v[0] / l, v[1] / l, v[2] / l]
}

export const LOOKS: Record<'vale' | 'hollow', Look> = {
  vale: { sun: norm([0.55, 0.62, 0.38]), sunColor: rgb('#f4e4c8'), ambient: rgb('#7888a8'), fog: rgb('#cfe0ea'), sky: rgb('#5a94d8'), fogNear: 80, fogFar: 260, clouds: 0.42, soft: { sky: rgb('#8a9cb8'), ground: rgb('#4a5034') } },
  hollow: { sun: norm([0.25, 0.92, 0.3]), sunColor: rgb('#5a4838'), ambient: rgb('#6a5660'), fog: rgb('#140a0c'), sky: rgb('#0a0608'), fogNear: 16, fogFar: 64, soft: { sky: rgb('#4a3c44'), ground: rgb('#2a1e1c') } },
}

/** The light of a frame: the sun's shadows round Rook, and the torches nearest lit as lamps. */
export function lookOf(w: World, time: number): Look {
  const hero = w.hero
  const look: Look = { ...LOOKS[w.area.id], time, shadows: { x: hero.x, y: hero.y, z: hero.z, radius: w.area.id === 'vale' ? 48 : 34 } }
  const lamps: { x: number; y: number; z: number; reach: number; color: Rgb; d: number }[] = []
  const flame = rgb('#ff9a40')
  if (w.area.id === 'hollow') {
    const hx = Math.floor(hero.x / TILE)
    const hz = Math.floor(hero.z / TILE)
    for (let y = Math.max(0, hz - 8); y <= Math.min(w.area.h - 1, hz + 8); y++) for (let x = Math.max(0, hx - 8); x <= Math.min(w.area.w - 1, hx + 8); x++) {
      if (w.area.rows[y]![x] !== 't') continue
      const cx = (x + 0.5) * TILE
      const cz = (y + 0.5) * TILE
      const flicker = 1 + Math.sin(time * 11 + x * 3) * 0.06 + Math.sin(time * 23 + y) * 0.04
      lamps.push({ x: cx, y: 3, z: cz, reach: 15 * flicker, color: shade(flame, 1.1 * flicker), d: Math.hypot(cx - hero.x, cz - hero.z) })
    }
  }
  for (const pickup of w.pickups) if (pickup.kind === 'seed') lamps.push({ x: pickup.x, y: groundOf(w.area, pickup.x, pickup.z) + 1.6, z: pickup.z, reach: 12, color: rgb('#ffa040'), d: 0 })
  for (const bomb of w.bombs) lamps.push({ x: bomb.x, y: bomb.y + 1.7, z: bomb.z, reach: 3, color: rgb('#ffd070'), d: 1 })
  look.lamps = lamps.sort((a, b) => a.d - b.d).slice(0, 8)
  return look
}

const C = {
  grass: rgb('#5c9a42'),
  grass2: rgb('#4c8838'),
  grass3: rgb('#84a84c'),
  forest: rgb('#3f7434'),
  path: rgb('#cfae7c'),
  path2: rgb('#bf9c6a'),
  sand: rgb('#dccb98'),
  bed: rgb('#3e6a72'),
  soil: rgb('#7a5a3a'),
  dirt: rgb('#a68c68'),
  cliff: rgb('#8e8070'),
  cliff2: rgb('#7a6e62'),
  water: rgb('#4a9ad8'),
  trunk: rgb('#6a4a30'),
  leaf: rgb('#3a8a3a'),
  leaf2: rgb('#2f7a36'),
  leaf3: rgb('#5aa040'),
  pine: rgb('#2a6a46'),
  pine2: rgb('#1f5a3e'),
  wall: rgb('#ece0c4'),
  beam: rgb('#5a3a26'),
  roof: rgb('#b04a3a'),
  roof2: rgb('#8a3a32'),
  wood: rgb('#8a6040'),
  plank: rgb('#9a7048'),
  rock: rgb('#8a8a90'),
  rock2: rgb('#6e6e78'),
  moss: rgb('#6a9a4a'),
  stone: rgb('#5a5058'),
  stone2: rgb('#4a4248'),
  brick: rgb('#6a5a5a'),
  ruin: rgb('#a8a090'),
  root: rgb('#5a3a2a'),
  flame: rgb('#ffb040'),
  ember: rgb('#ff7a2a'),
  dark: rgb('#140a08'),
  shadow: rgb('#0a140a'),
}

// ── The ground ───────────────────────────────────────────────────────────────

const MARGIN = 14

/** The height of the ground's corner [gx], [gz], also beyond the map, where it rises into wooded hills. */
function cornerAt(area: Area, gx: number, gz: number): number {
  const c = area.corners!
  const cw = area.w * 2 + 1
  const ch = area.h * 2 + 1
  const ix = Math.max(0, Math.min(cw - 1, gx))
  const iz = Math.max(0, Math.min(ch - 1, gz))
  const base = c[iz * cw + ix]!
  const out = Math.hypot(gx - ix, gz - iz)
  if (!out) return base
  return base + out * 0.9 + Math.max(0, roll(gx * 3.1, gz * 2.7)) * Math.min(1, out / 4) * 4
}

/** The ground of the vale as triangles: smooth where it is gentle, sharp at cliffs and steps. */
export function groundMesh(area: Area): Float32Array | undefined {
  if (!area.corners) return undefined
  const x0 = -MARGIN
  const z0 = -MARGIN
  const nx = area.w * 2 + MARGIN * 2 + 1
  const nz = area.h * 2 + MARGIN * 2 + 1
  const height = new Float32Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) height[j * nx + i] = cornerAt(area, i + x0, j + z0)
  const at = (i: number, j: number): V3 => [(i + x0) * CELL, height[j * nx + i]!, (j + z0) * CELL]
  // The triangles, each as three corner indices, and its normal.
  const tris: [number, number, number][] = []
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i
    const b = a + 1
    const d = a + nx
    const e = d + 1
    if (((((i + x0) + (j + z0)) % 2) + 2) % 2 === 0) tris.push([a, d, b], [b, d, e])
    else tris.push([a, e, b], [a, d, e])
  }
  const point = (k: number) => at(k % nx, Math.floor(k / nx))
  const normals = new Float32Array(nx * nz * 3)
  const faces = tris.map(([a, b, c]) => {
    const p = point(a), q = point(b), r = point(c)
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]]
    const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]]
    let n: V3 = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]]
    const unit = norm(n)
    // Only gentle ground smooths the corners it shares.
    if (unit[1] > 0.8) for (const k of [a, b, c]) for (let m = 0; m < 3; m++) normals[k * 3 + m]! += n[m]!
    return unit
  })
  const out = new Float32Array(tris.length * 27)
  let o = 0
  tris.forEach((tri, t) => {
    const face = faces[t]!
    const steep = face[1] <= 0.8
    const middle = tri.map(point).reduce((sum, p) => [sum[0] + p[0] / 3, sum[1] + p[1] / 3, sum[2] + p[2] / 3] as V3, [0, 0, 0] as V3)
    const rock = steep ? groundColor(area, middle[0], middle[1], middle[2], face[1]) : undefined
    for (const k of tri) {
      const p = point(k)
      let n: V3 = face
      if (!steep) {
        const sum: V3 = [normals[k * 3]!, normals[k * 3 + 1]!, normals[k * 3 + 2]!]
        if (sum[1] > 0) n = norm(sum)
      }
      // A corner's colour is that of the tile just inside the triangle from it, so tiles meet cleanly.
      const color = rock ?? groundColor(area, p[0] * 0.8 + middle[0] * 0.2, p[1], p[2] * 0.8 + middle[2] * 0.2, n[1])
      out[o++] = p[0]; out[o++] = p[1]; out[o++] = p[2]
      out[o++] = n[0]; out[o++] = n[1]; out[o++] = n[2]
      out[o++] = color[0]; out[o++] = color[1]; out[o++] = color[2]
    }
  })
  return out
}

function groundColor(area: Area, x: number, y: number, z: number, up: number): Rgb {
  const tx = Math.floor(x / TILE)
  const tz = Math.floor(z / TILE)
  const tile = area.rows[tz]?.[tx]
  // Cliffs and steps: the shader draws the rock; a warm grey under it, darker low down.
  if (up < 0.8) return shade(mix(C.cliff, C.cliff2, Math.max(0, roll(x * 0.3, y * 2))), 0.9 + Math.min(0.15, Math.max(0, y) * 0.02))
  if (tile === undefined) return mix(C.forest, C.grass2, Math.max(0, roll(x * 0.6, z * 0.6)) * 0.4)
  if (tile === '~' || tile === 'b') {
    const surface = waterOf(area, tx, tz)
    return y < surface - 0.4 ? C.bed : C.sand
  }
  if (tile === '=' || tile === 'n' || tile === 'l') return mix(C.path, C.path2, Math.max(0, roll(x * 1.3, z * 1.1)))
  if (tile === 'E' || tile === 'T') return C.root
  if (tile === 'v') return C.soil
  if (tile === 'R' || tile === 'w') return C.dirt
  const level = area.level[tz]![tx]!
  if (level > 3 && level < 4 && tx >= 5 && tx <= 12) return mix(C.dirt, C.grass2, 0.2)
  const n = roll(x * 0.7 + 40, z * 0.7)
  let grass = n > 0.3 ? mix(C.grass, C.grass3, Math.min(1, (n - 0.3) * 1.2)) : mix(C.grass, C.grass2, Math.min(1, (0.3 - n) * 0.9))
  if (tz <= 19 && tx >= 39) grass = mix(grass, C.forest, 0.35)
  if (level >= 6) grass = mix(grass, rgb('#6aa45a'), 0.3)
  return grass
}

// ── What never moves ─────────────────────────────────────────────────────────

/** Where the village's chimneys smoke. */
export function chimneys(w: World): V3[] {
  if (w.area.id !== 'vale') return []
  return houses(w.area).map(house => [house.cx + house.w * 0.3, 10.2, house.cz - house.d * 0.15] as V3)
}

function houses(area: Area) {
  const tiles = new Set<string>()
  for (let y = 0; y < area.h; y++) for (let x = 0; x < area.w; x++) if (area.rows[y]![x] === 'H') tiles.add(`${x},${y}`)
  const seen = new Set<string>()
  const out: { cx: number; cz: number; w: number; d: number }[] = []
  for (const key of tiles) {
    if (seen.has(key)) continue
    const [x0, y0] = key.split(',').map(Number) as [number, number]
    let x1 = x0
    let y1 = y0
    while (tiles.has(`${x1 + 1},${y0}`)) x1++
    while (tiles.has(`${x0},${y1 + 1}`)) y1++
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) seen.add(`${x},${y}`)
    out.push({ cx: ((x0 + x1 + 1) / 2) * TILE, cz: ((y0 + y1 + 1) / 2) * TILE, w: (x1 - x0 + 1) * TILE, d: (y1 - y0 + 1) * TILE })
  }
  return out
}

function pine(scene: Scene, x: number, y: number, z: number, h: number, tall: number) {
  const k0 = scene.mat
  scene.mat = MAT.bark
  scene.add(POST, x, y + 1.4, z, 0.7, 2.8, 0.7, C.trunk)
  scene.mat = MAT.leaf
  const grow = 0.8 + tall * 0.3
  for (let k = 0; k < 4; k++) {
    const size = (4.8 - k * 1.05) * grow
    scene.add(CONE, x, y + 2.4 + k * 1.6 * grow, z, size, 3 * grow, size, k % 2 ? C.pine : C.pine2, h * 7 + k, (hash(k, h) - 0.5) * 0.06)
  }
  scene.mat = k0
}

function oak(scene: Scene, x: number, y: number, z: number, h: number, size: number) {
  const k0 = scene.mat
  scene.mat = MAT.bark
  scene.add(POST, x, y + 1.6 * size, z, 0.9 * size, 3.2 * size, 0.9 * size, C.trunk)
  scene.add(POST, x + 0.0 * size, y + 0.2 * size, z, 1.3 * size, 0.5 * size, 1.3 * size, C.trunk)
  scene.add(CAPSULE, x + 0.6 * size, y + 2.9 * size, z, 0.4 * size, 1.8 * size, 0.4 * size, C.trunk, h * 6, 0, -0.8)
  scene.add(CAPSULE, x - 0.5 * size, y + 3.1 * size, z + 0.2 * size, 0.35 * size, 1.6 * size, 0.35 * size, C.trunk, h * 6 + 1, 0, 0.7)
  scene.mat = MAT.leaf
  const greens = [C.leaf, C.leaf2, C.leaf3]
  scene.add(BALL, x, y + 4.6 * size, z, 4.6 * size, 3.8 * size, 4.6 * size, greens[Math.floor(h * 3)]!, h * 3)
  scene.add(BALL, x + 1.3 * size, y + 4 * size, z + 0.6 * size, 3 * size, 2.6 * size, 3 * size, greens[Math.floor(h * 7) % 3]!, h * 5)
  scene.add(BALL, x - 1.1 * size, y + 4.2 * size, z - 0.8 * size, 3.2 * size, 2.8 * size, 3.2 * size, greens[Math.floor(h * 11) % 3]!, h * 2)
  scene.add(BALL, x + 0.2 * size, y + 5.6 * size, z + 0.4 * size, 2.6 * size, 2 * size, 2.6 * size, greens[Math.floor(h * 13) % 3]!, h * 4)
  scene.mat = k0
}

function tree(scene: Scene, area: Area, x: number, y: number, z: number, h: number, kind: 'pine' | 'oak') {
  const g = groundOf(area, x, z)
  if (kind === 'pine') pine(scene, x, g, z, h, h)
  else oak(scene, x, g, z, h, 0.85 + h * 0.4)
  void y
}

/** A house: a stone footing, walls with dark beams, a gabled roof, a door, windows with shutters, a chimney. */
function house(scene: Scene, cx: number, cz: number, w: number, d: number, k: number) {
  const roofColor = k % 2 ? C.roof : C.roof2
  scene.mat = MAT.stone
  scene.add(BOX, cx, 0.3, cz, w - 0.2, 0.6, d - 0.2, C.rock2)
  scene.mat = MAT.cloth
  scene.add(BOX, cx, 3, cz, w - 0.6, 5, d - 0.6, k === 1 ? rgb('#e4d4b4') : C.wall)
  scene.mat = MAT.wood
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) scene.add(BOX, cx + sx * (w / 2 - 0.35), 3, cz + sz * (d / 2 - 0.35), 0.5, 5, 0.5, C.beam)
  for (const sz of [-1, 1]) {
    scene.add(BOX, cx, 5.4, cz + sz * (d / 2 - 0.32), w - 0.4, 0.35, 0.2, C.beam)
    scene.add(BOX, cx, 0.9, cz + sz * (d / 2 - 0.32), w - 0.4, 0.3, 0.2, C.beam)
  }
  // The roof: two slopes meeting along the ridge, west to east.
  const rise = 3.4
  scene.mat = MAT.roof
  for (const side of [-1, 1]) scene.add(WEDGE, cx, 5.5 + rise / 2, cz + side * (d / 4 + 0.2), w + 1, rise, d / 2 + 0.8, roofColor, side > 0 ? 0 : Math.PI)
  scene.mat = MAT.cloth
  for (const sx of [-1, 1]) scene.add(PYRAMID, cx + sx * (w / 2 - 0.25), 5.5 + rise / 2 - 0.2, cz, 0.3, rise - 0.4, d - 0.8, k === 1 ? rgb('#e4d4b4') : C.wall)
  scene.mat = MAT.wood
  scene.add(BOX, cx, 5.5 + rise + 0.1, cz, w + 1.1, 0.3, 0.5, C.beam)
  // Door, step and lamp on the south side.
  const front = cz + d / 2 - 0.25
  scene.add(BOX, cx, 1.45, front + 0.02, 1.9, 2.9, 0.16, C.beam)
  scene.add(BOX, cx, 1.35, front + 0.08, 1.5, 2.6, 0.12, C.wood)
  scene.add(BALL, cx + 0.5, 1.4, front + 0.18, 0.18, 0.18, 0.12, rgb('#ffd23a'))
  scene.add(BOX, cx, 0.12, front + 0.7, 2.4, 0.24, 1, C.rock)
  scene.add(BOX, cx + 1.4, 3.2, front + 0.3, 0.3, 0.45, 0.3, rgb('#ffe8a0'), 0, 0, 0, 1, 0.8)
  for (const side of [-1, 1]) {
    const wx = cx + side * w * 0.3
    scene.add(BOX, wx, 3, front + 0.04, 1.3, 1.2, 0.1, rgb('#ffe8a0'), 0, 0, 0, 1, 0.5)
    scene.add(BOX, wx, 3, front + 0.1, 0.12, 1.2, 0.08, C.beam)
    for (const s of [-1, 1]) scene.add(BOX, wx + s * 0.95, 3, front + 0.1, 0.55, 1.3, 0.1, rgb('#4a7a6a'))
    scene.add(BOX, wx, 2.3, front + 0.25, 1.5, 0.15, 0.4, C.beam)
    scene.add(BALL, wx - 0.4, 2.5, front + 0.3, 0.4, 0.3, 0.3, rgb('#e05a7a'))
    scene.add(BALL, wx + 0.3, 2.5, front + 0.3, 0.4, 0.3, 0.3, rgb('#ffd04a'))
  }
  // The chimney.
  scene.mat = MAT.brick
  scene.add(BOX, cx + w * 0.3, 8.4, cz - d * 0.15, 0.9, 3.4, 0.9, C.brick)
  scene.add(BOX, cx + w * 0.3, 10.1, cz - d * 0.15, 1.1, 0.3, 1.1, C.stone2)
  scene.mat = MAT.plain
}

/** What never moves in an area: trees, houses, rocks, walls, floors. */
export function fixedScene(w: World): Scene {
  const scene = new Scene(8192)
  const area = w.area
  const rows = area.rows
  const vale = area.id === 'vale'
  if (vale) valeFixed(scene, area)
  else hollowFixed(scene, area)
  void rows
  return scene
}

function valeFixed(scene: Scene, area: Area) {
  const rows = area.rows
  for (let y = 0; y < area.h; y++) {
    for (let x = 0; x < area.w; x++) {
      const tile = rows[y]![x]!
      const cx = (x + 0.5) * TILE
      const cz = (y + 0.5) * TILE
      const h = hash(x, y)
      const g = groundOf(area, cx, cz)
      const level = area.level[y]![x]!
      scene.mat = tile === 'r' || tile === 'R' || tile === 'l' ? MAT.stone : tile === 'f' || tile === 'b' || tile === 'S' || tile === 'n' ? MAT.wood : MAT.plain
      switch (tile) {
        case '#': {
          const [tx, tz] = treeSpot(x, y)
          const highland = level >= 5
          const border = x <= 2 || y <= 2 || x >= area.w - 3 || y >= area.h - 3
          tree(scene, area, tx, g, tz, h, highland || (border && h > 0.45) || (y < 16 && x < 38 && h > 0.6) ? 'pine' : 'oak')
          break
        }
        case 'r': {
          scene.add(BALL, cx, g + 0.8, cz, 3.2, 2.2, 3, mix(C.rock, C.rock2, h), h * 6, 0.2)
          scene.add(BALL, cx + 1.1, g + 0.5, cz + 0.8, 1.6, 1.2, 1.5, C.rock2, h * 4)
          scene.add(BALL, cx - 0.2, g + 1.7, cz - 0.1, 2.2, 0.6, 2, C.moss, h * 6, 0, 0, 1, 0, MAT.leaf)
          break
        }
        case 'R': {
          if (level >= 7) {
            // The ruin on Watch Hill: broken walls of pale stone, the tower in its north-west corner.
            const tall = x === 55 && y === 29 ? 9 : 1.6 + h * 2.6
            scene.add(BOX, cx, g + tall / 2, cz, TILE - 0.3, tall, TILE - 0.3, shade(C.ruin, 0.9 + h * 0.15))
            scene.add(BOX, cx + (h - 0.5), g + tall + 0.3, cz, 1.6, 0.6, 1.6, C.ruin, h * 3)
            if (x === 55 && y === 29) {
              scene.add(BOX, cx, g + tall + 0.6, cz, TILE + 0.4, 0.6, TILE + 0.4, shade(C.ruin, 0.8))
              scene.add(BOX, cx, g + 6, cz + TILE / 2, 1, 1.6, 0.2, C.dark)
            }
          } else {
            // The rock north of the hill.
            scene.add(BOX, cx, g + 3, cz, TILE + 0.4, 6 + h * 1.5, TILE + 0.4, mix(C.cliff, C.cliff2, h), h * 0.4, 0.05)
            scene.add(BALL, cx, g + 6.4 + h, cz, 4, 1.4, 4, C.moss, h * 4)
          }
          break
        }
        case 'f': {
          scene.add(BOX, cx, g + 0.6, cz, 0.3, 1.2, 0.3, C.wood)
          if (rows[y]![x + 1] === 'f') {
            const g2 = groundOf(area, cx + TILE, cz)
            const slope = Math.atan2(g2 - g, TILE)
            for (const k of [0.5, 0.95]) scene.add(BOX, cx + TILE / 2, (g + g2) / 2 + k, cz, TILE, 0.16, 0.14, C.wood, 0, 0, -slope)
          }
          if (rows[y + 1]?.[x] === 'f') for (const k of [0.5, 0.95]) scene.add(BOX, cx, g + k, cz + TILE / 2, 0.14, 0.16, TILE, C.wood)
          break
        }
        case 'b': {
          const deck = level + 0.3
          scene.add(BOX, cx, deck - 0.15, cz, TILE, 0.3, TILE, C.plank)
          for (let k = 0; k < 5; k++) scene.add(BOX, cx, deck + 0.02, cz - 1.6 + k * 0.8, TILE, 0.05, 0.08, shade(C.wood, 0.6))
          const along = rows[y]![x - 1] === '~' || rows[y]![x + 1] === '~' ? 'z' : 'x'
          if (along === 'x') {
            for (const side of [-1, 1]) if (rows[y + side]?.[x] !== 'b') {
              scene.add(BOX, cx, deck + 1, cz + side * 1.85, TILE, 0.14, 0.14, C.wood)
              scene.add(BOX, cx - 1.6, deck + 0.5, cz + side * 1.85, 0.2, 1, 0.2, C.wood)
            }
          } else for (const side of [-1, 1]) if (rows[y]?.[x + side] !== 'b') {
            scene.add(BOX, cx + side * 1.85, deck + 1, cz, 0.14, 0.14, TILE, C.wood)
            scene.add(BOX, cx + side * 1.85, deck + 0.5, cz - 1.6, 0.2, 1, 0.2, C.wood)
          }
          break
        }
        case 'S': {
          scene.add(BOX, cx, 0.6, cz, TILE, 1.2, 1.6, C.wood)
          scene.add(BOX, cx, 1.25, cz, TILE + 0.1, 0.12, 1.8, C.plank)
          scene.add(BOX, cx, 3.4, cz + 0.6, TILE, 0.2, 3, x % 2 ? rgb('#f0e8d8') : rgb('#d04a4a'), 0, 0.25, 0, 1, 0, MAT.cloth)
          scene.add(BOX, cx - 1.8, 1.8, cz + 1.6, 0.2, 3.4, 0.2, C.wood)
          if (x % 2) {
            scene.add(BALL, cx - 0.8, 1.55, cz, 0.5, 0.5, 0.5, rgb('#e04a3a'))
            scene.add(BALL, cx - 0.2, 1.55, cz + 0.2, 0.5, 0.5, 0.5, rgb('#ffb030'))
          } else {
            scene.add(POST, cx + 0.6, 1.6, cz, 0.5, 0.6, 0.5, rgb('#6a8ad0'))
            scene.add(BOX, cx - 0.6, 1.5, cz, 0.6, 0.4, 0.6, rgb('#a07a4a'))
          }
          scene.add(POST, cx + 1, 0.6, cz - 1.6, 1.1, 1.2, 1.1, C.wood)
          break
        }
        case 'l': {
          // A stone base, the water a hand below the rim, and a ring of stones round it: no two faces share a plane.
          scene.add(POST, cx, g + 0.45, cz, 2.6, 0.9, 2.6, C.rock)
          scene.add(POST, cx, g + 0.9, cz, 2.1, 0.16, 2.1, rgb('#2a4a6a'))
          for (let k = 0; k < 10; k++) {
            const a = (k / 10) * Math.PI * 2
            scene.add(BOX, cx + Math.sin(a) * 1.12, g + 1.06 + (k % 2) * 0.02, cz + Math.cos(a) * 1.12, 0.78, 0.36 + (k % 2) * 0.04, 0.36, shade(C.rock, k % 3 ? 1 : 0.9), a)
          }
          for (const side of [-1, 1]) scene.add(BOX, cx + side * 1.15, g + 2, cz, 0.2, 2.8, 0.2, C.wood)
          scene.add(BOX, cx, g + 3.3, cz, 0.15, 0.15, 0.6, C.wood)
          for (const side of [-1, 1]) scene.add(WEDGE, cx, g + 3.9, cz + side * 0.7, 3, 0.9, 1.5, C.roof, side > 0 ? 0 : Math.PI, 0, 0, 1, 0, MAT.roof)
          scene.add(POST, cx, g + 2.3, cz, 0.5, 0.5, 0.5, C.wood)
          break
        }
        case 'n': {
          scene.add(BOX, cx, g + 0.9, cz, 0.2, 1.8, 0.2, C.wood)
          scene.add(BOX, cx, g + 1.7, cz, 1.8, 0.9, 0.14, C.plank, Math.PI / 4)
          scene.add(BOX, cx, g + 1.75, cz, 1.3, 0.08, 0.16, C.beam, Math.PI / 4)
          scene.add(BOX, cx, g + 1.55, cz, 1, 0.08, 0.16, C.beam, Math.PI / 4)
          break
        }
        case 'H':
          break
        default: {
          // Grass tufts and flowers on open ground, more of them away from paths.
          if (tile !== '.' && tile !== ',' && tile !== 'v' && tile !== 'u') break
          grassOn(scene, area, x, y, tile === '.' ? 2 + Math.floor(h * 4) : 1)
          // A jumpable step: a slab of stone on its top shows it.
          if (tile === '.' || tile === ',') {
            const neighbours = [area.level[y]?.[x - 1], area.level[y]?.[x + 1], area.level[y - 1]?.[x], area.level[y + 1]?.[x]]
            if (neighbours.some(n2 => n2 !== undefined && level - n2 > 0.9 && level - n2 < 1.5)) {
              const top = groundOf(area, cx, cz)
              scene.add(BOX, cx, top - 0.2, cz, TILE + 0.05, 0.5, TILE + 0.05, shade(C.ruin, 0.85 + h * 0.15), 0, 0, 0, 1, 0, MAT.stone)
              scene.add(BALL, cx + (h - 0.5) * 2, top + 0.06, cz + (hash(y, x) - 0.5) * 2, 1.4, 0.16, 1.2, C.moss, 0, 0, 0, 1, 0, MAT.leaf)
            }
          }
        }
      }
    }
  }
  // Houses from their tiles.
  houses(area).forEach((each, k) => house(scene, each.cx, each.cz, each.w, each.d, k))
  // The stack of stumps in the field, the heart piece on the tallest.
  scene.mat = MAT.bark
  for (const x of [54, 55, 56]) {
    const cx = (x + 0.5) * TILE
    const cz = 46.5 * TILE
    const top = groundOf(area, cx, cz)
    scene.add(POST, cx, top / 2 - 0.4, cz, 4.4, top + 0.8, 4.4, C.trunk)
    scene.add(POST, cx, top + 0.02, cz, 3.8, 0.06, 3.8, rgb('#c89a6a'))
    scene.add(POST, cx, top + 0.05, cz, 2, 0.06, 2, rgb('#a87a4a'))
  }
  scene.mat = MAT.wood
  // The great tree over the Hollow.
  scene.mat = MAT.bark
  const tx = 49 * TILE
  const tz = 7 * TILE
  scene.add(POST, tx, 8, tz, 14, 16, 14, C.trunk)
  scene.add(POST, tx, 17, tz, 10, 4, 10, shade(C.trunk, 0.9))
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + 0.3
    scene.add(BOX, tx + Math.sin(a) * 7.5, 1, tz + Math.cos(a) * 7.5, 2.4, 2, 7, C.trunk, a, 0.35)
  }
  for (const [ox, oy, oz, s] of [[0, 23, 0, 30], [-8, 20, 5, 16], [8, 21, -4, 16], [3, 27, 6, 14], [-5, 26, -6, 14]] as const) scene.add(BALL, tx + ox, oy, tz + oz, s, s * 0.45, s, ox > 0 ? C.leaf2 : C.leaf, ox * 0.3, 0, 0, 1, 0, MAT.leaf)
  scene.mat = MAT.plain
  // The way in: a dark arched opening reaching back into the trunk, the ember glow a few centimetres in front of it.
  scene.add(BOX, tx, 2.2, tz + 6.4, 4.6, 4.4, 2, C.dark)
  scene.add(POST, tx, 4.4, tz + 6.35, 4.6, 1.9, 4.6, C.dark, 0, Math.PI / 2)
  scene.add(BOX, tx, 2, tz + 7.5, 3.4, 3.6, 0.1, C.ember, 0, 0, 0, 1, 0.5)
  scene.add(POST, tx, 3.8, tz + 7.45, 3.4, 0.1, 3.4, C.ember, 0, Math.PI / 2, 0, 1, 0.5)
  // Hills beyond the map: dark woods on them.
  const margin = MARGIN * CELL
  for (let k = 0; k < 220; k++) {
    const a = hash(k, 3)
    const b = hash(5, k)
    const side = k % 4
    const along = a * (side < 2 ? area.w * TILE + margin * 2 : area.h * TILE + margin * 2) - margin
    const out = 3 + b * (margin - 4)
    const x = side === 0 ? along : side === 1 ? along : side === 2 ? -out : area.w * TILE + out
    const z = side === 0 ? -out : side === 1 ? area.h * TILE + out : along
    const gx = Math.round(x / CELL)
    const gz = Math.round(z / CELL)
    pine(scene, x, cornerAt(area, gx, gz) - 0.3, z, a, 0.6 + b * 0.8)
  }
}

/**
 * Grass on tile [x], [y]: [n] clumps of blades, now and then a broad flat bush of them, and a
 * flower or two; none on ground too steep.
 */
function grassOn(scene: Scene, area: Area, x: number, y: number, n: number) {
  const cx = (x + 0.5) * TILE
  const cz = (y + 0.5) * TILE
  const level = area.level[y]![x]!
  const base = level >= 6 ? mix(C.grass3, rgb('#7ab05a'), 0.4) : y <= 19 && x >= 39 ? mix(C.grass2, C.forest, 0.3) : C.grass
  for (let k = 0; k < n; k++) {
    const a = hash(x * 7 + k, y * 3 - k)
    const b = hash(y * 5 + k, x * 2)
    const px = cx + (a - 0.5) * 3.8
    const pz = cz + (b - 0.5) * 3.8
    const pg = groundOf(area, px, pz)
    if (Math.abs(groundOf(area, px + 0.6, pz) - pg) > 0.3 || Math.abs(groundOf(area, px, pz + 0.6) - pg) > 0.3) continue
    const tint = mix(base, k % 2 ? C.grass3 : C.grass2, hash(a * 9, b * 9) * 0.6)
    if (a > 0.86) {
      const color = [rgb('#ffffff'), rgb('#ffd84a'), rgb('#e86a9a'), rgb('#9a7ae8')][Math.floor(b * 40) % 4]!
      scene.add(POST, px, pg + 0.3, pz, 0.04, 0.6, 0.04, C.grass2, 0, 0, 0, 1, 0, MAT.plain)
      scene.add(BALL, px, pg + 0.62, pz, 0.26, 0.12, 0.26, color, 0, 0, 0, 1, 0.1)
      continue
    }
    // A broad flat bush, or a small clump.
    const wide = b > 0.78 ? 1.8 + a * 0.8 : 0.9 + a * 0.6
    const tall = b > 0.78 ? 0.62 + a * 0.3 : 0.28 + b * 0.3
    scene.add(BLADES, px, pg + tall / 2 - 0.04, pz, wide, tall, wide, tint, a * 7)
  }
}

function hollowFixed(scene: Scene, area: Area) {
  const rows = area.rows
  for (let y = 0; y < area.h; y++) {
    for (let x = 0; x < area.w; x++) {
      const tile = rows[y]![x]!
      const cx = (x + 0.5) * TILE
      const cz = (y + 0.5) * TILE
      const h = hash(x, y)
      const level = area.level[y]![x]!
      if (tile === '~') {
        scene.add(BOX, cx, level - 0.2, cz, TILE, 0.4, TILE, rgb('#1a2a3a'))
        continue
      }
      if (tile === 'o') {
        // A pit: its sides going down into the dark.
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const next = rows[y + dy]?.[x + dx]
          if (next === 'o') continue
          scene.add(BOX, cx + dx * (TILE / 2 - 0.1), -4, cz + dy * (TILE / 2 - 0.1), dx ? 0.2 : TILE, 8, dy ? 0.2 : TILE, shade(C.stone2, 0.6))
          scene.add(BOX, cx + dx * (TILE / 2 - 0.25), 0.02, cz + dy * (TILE / 2 - 0.25), dx ? 0.5 : TILE, 0.1, dy ? 0.5 : TILE, rgb('#8a7a6a'))
        }
        scene.add(BOX, cx, -8.2, cz, TILE, 0.2, TILE, rgb('#050304'))
        continue
      }
      if (tile === '#' || tile === 'x') {
        // Only walls that face a room are drawn.
        const open = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]].some(([dx, dy]) => {
          const next = rows[y + dy!]?.[x + dx!]
          return next !== undefined && next !== '#' && next !== 'x'
        })
        if (!open) continue
        scene.add(BOX, cx, 3, cz, TILE, 6, TILE, shade(C.brick, 0.95 + h * 0.08), 0, 0, 0, 1, 0, MAT.brick)
        scene.add(BOX, cx, 0.2, cz, TILE + 0.1, 0.4, TILE + 0.1, C.stone2, 0, 0, 0, 1, 0, MAT.stone)
        scene.add(BOX, cx, 6.1, cz, TILE + 0.3, 0.4, TILE + 0.3, C.stone2, 0, 0, 0, 1, 0, MAT.stone)
        if (h > 0.6) scene.add(CAPSULE, cx, 1.5 + h * 3, cz, 0.6, TILE + 1, 0.6, C.root, h * 3, Math.PI / 2, 0.3, 1, 0, MAT.bark)
        if (h < 0.2) scene.add(BALL, cx, 5.7, cz, TILE + 0.4, 1, TILE + 0.4, rgb('#4a6a3a'), 0, 0, 0, 1, 0, MAT.leaf)
        continue
      }
      // Floors at their level, of flagstones laid across the tiles.
      const floor = mix(C.stone, C.stone2, 0.4)
      scene.add(BOX, cx, level - 0.2, cz, TILE, 0.4, TILE, floor, 0, 0, 0, 1, 0, MAT.flags)
      if (level > 0.1) scene.add(BOX, cx, level / 2 - 0.2, cz, TILE, level, TILE, shade(C.stone2, 0.8), 0, 0, 0, 1, 0, MAT.stone)
      if (h > 0.8) scene.add(BALL, cx + (h - 0.9) * 8, level + 0.02, cz, 1.4, 0.08, 1.1, rgb('#4a5a3a'), h * 4, 0, 0, 1, 0, MAT.leaf)
      if (tile === 't') {
        scene.add(POST, cx, 1, cz, 0.6, 2, 0.6, C.stone2, 0, 0, 0, 1, 0, MAT.stone)
        scene.add(POST, cx, 2.15, cz, 1.1, 0.3, 1.1, rgb('#3a3038'), 0, 0, 0, 1, 0, MAT.metal)
      }
      if (tile === 'P') scene.add(BOX, cx, 0.05, cz, 3, 0.15, 3, rgb('#b08a3a'))
      if (tile === '<') scene.add(BOX, cx, 0.02, cz, TILE, 0.05, TILE, rgb('#8ad0ff'), 0, 0, 0, 1, 0.6)
    }
  }
}

// ── People ───────────────────────────────────────────────────────────────────

type Put = (shape: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, color: Rgb, pitch?: number, roll?: number, glow?: number, extraYaw?: number, mat?: number) => void

/** Places parts round a body at [x], [y], [z] turned to [yaw], the whole tipped by [pitch] about a point [pivot] up, all [scale] times their size. */
function parts(scene: Scene, x: number, y: number, z: number, yaw: number, pitch = 0, pivot = 1, scale = 1): Put {
  return (shape, ox, oy, oz, sx, sy, sz, color, ownPitch = 0, roll = 0, glow = 0, extraYaw = 0, mat = scene.mat) => {
    const [px, py, pz] = turnPoint(ox * scale, oy * scale - pivot, oz * scale, yaw, pitch)
    scene.add(shape, x + px, y + pivot + py, z + pz, sx * scale, sy * scale, sz * scale, color, yaw + extraYaw, pitch + ownPitch, roll, 1, glow, mat)
  }
}

/** A limb hanging from [ox], [oy], [oz], [length] long, swung by [swing] (forward is negative). */
function limb(put: Put, ox: number, oy: number, oz: number, length: number, thick: number, swing: number, color: Rgb) {
  put(CAPSULE, ox, oy - (Math.cos(swing) * length) / 2, oz - (Math.sin(swing) * length) / 2, thick, length + thick, thick, color, swing)
}

/** A capsule from [a] to [b], [r] thick, in the world. */
function bone(scene: Scene, a: V3, b: V3, r: number, color: Rgb, mat: number) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const dz = b[2] - a[2]
  const length = Math.hypot(dx, dy, dz)
  scene.add(CAPSULE, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, r * 2, length + r * 2, r * 2, color, Math.atan2(dx, dz), Math.atan2(Math.hypot(dx, dz), dy), 0, 1, 0, mat)
}

type Look2 = { skin: Rgb; hair: Rgb; coat: Rgb; legs: Rgb; boots?: Rgb; hat?: 'cap' | 'hood' | 'wide' | 'bald' | 'helmet'; beard?: boolean; size?: number; skirt?: boolean; long?: boolean }
/**
 * How a body stands: its walk cycle, its stride (1 a walk, more a run); tipped forward by [pitch]
 * (or leaning into a run by [lean]); legs and arms set (forward negative) instead of walking;
 * crouched; each arm on its own.
 */
type Pose = { walk: number; stride?: number; lean?: number; pitch?: number; legs?: number; arms?: number; crouch?: number; armL?: number; armR?: number; knees?: number }
type Body = { put: Put; at: (ox: number, oy: number, oz: number) => V3; hands: [V3, V3]; s: number }

/** Where a joint lies after a bone of [length] from [from], swung by [swing] (forward negative) about the body's side-to-side axis. */
const swingFrom = (from: V3, swing: number, length: number): V3 => [from[0], from[1] - Math.cos(swing) * length, from[2] - Math.sin(swing) * length]

/**
 * A person of natural build, about 1.85 m tall: legs that bend at the knee as they walk, arms at
 * the elbow, hips, chest, neck, a head with eyes, nose, ears and hair.
 */
function person(scene: Scene, x: number, y: number, z: number, face: number, look: Look2, pose: Pose, extra?: (body: Body) => void) {
  const s = look.size ?? 1
  const phase = pose.walk * 2.2
  const walking = pose.legs === undefined
  const stride = pose.stride ?? 1
  const bob = pose.pitch ? 0 : Math.abs(Math.cos(phase)) * 0.04 * s * stride * stride
  const crouch = (pose.crouch ?? 0) * s
  const pivot = 0.9 * s
  const pitch = (pose.pitch ?? 0) + (pose.lean ?? 0)
  const lift = y - bob * 0.5 - crouch
  const at = (ox: number, oy: number, oz: number): V3 => {
    const [px, py, pz] = turnPoint(ox * s, oy * s - pivot, oz * s, face, pitch)
    return [x + px, lift + pivot + py, z + pz]
  }
  const put = parts(scene, x, lift, z, face, pitch, pivot, s)
  const local = (p: V3) => at(p[0], p[1], p[2])
  const boots = look.boots ?? shade(look.legs, 0.6)
  const skin = look.skin
  // Legs: thigh and shin, the foot forward from the ankle.
  for (const side of [-1, 1]) {
    const step = Math.sin(phase + (side > 0 ? Math.PI : 0))
    const swing = walking ? step * 0.5 * stride : side < 0 ? pose.legs! : pose.legs! * 0.4
    const knee = walking ? 0.12 + Math.max(0, Math.cos(phase + (side > 0 ? Math.PI : 0) + 0.6)) * 0.85 * stride : pose.knees ?? Math.min(2.2, Math.max(0.1, -pose.legs! * 1.2))
    const hip: V3 = [side * 0.11, 0.93, 0]
    const kneeAt = swingFrom(hip, swing, 0.44)
    const ankle = swingFrom(kneeAt, swing + knee, 0.42)
    const shin = swing + knee
    const toe: V3 = [ankle[0], ankle[1] - Math.sin(shin) * 0.17, ankle[2] + Math.cos(shin) * 0.17]
    const boot = swingFrom(kneeAt, shin, 0.2)
    bone(scene, local(hip), local(kneeAt), 0.085 * s, look.legs, MAT.cloth)
    bone(scene, local(kneeAt), local(boot), 0.07 * s, look.legs, MAT.cloth)
    bone(scene, local(boot), local(ankle), 0.072 * s, boots, MAT.wood)
    bone(scene, local([ankle[0], ankle[1] + 0.01, ankle[2] - 0.03]), local(toe), 0.058 * s, boots, MAT.wood)
  }
  // Hips, the body, a belt, the tunic's hem.
  put(BALL, 0, 0.96, 0, 0.36, 0.24, 0.24, look.legs, 0, 0, 0, 0, MAT.cloth)
  put(CAPSULE, 0, 1.23, -0.005, 0.4, 0.58, 0.25, look.coat, 0, 0, 0, 0, MAT.cloth)
  put(CAPSULE, 0, 1.36, 0.01, 0.44, 0.26, 0.26, look.coat, 0, 0, 0, 0, MAT.cloth)
  put(POST, 0, 1.0, 0, 0.39, 0.07, 0.27, shade(look.coat, 0.45), 0, 0, 0, 0, MAT.wood)
  if (look.skirt || look.long) put(POST, 0, look.long ? 0.62 : 0.88, 0, look.long ? 0.46 : 0.43, look.long ? 0.7 : 0.18, look.long ? 0.34 : 0.3, shade(look.coat, 0.92), 0, 0, 0, 0, MAT.cloth)
  // Arms: upper arm, forearm, hand.
  const hands: V3[] = []
  for (const side of [-1, 1]) {
    const step = Math.sin(phase + (side > 0 ? 0 : Math.PI))
    const own = side < 0 ? pose.armL : pose.armR
    const swing = own ?? (pose.arms !== undefined ? -pose.arms : step * 0.45 * stride)
    const elbow = own !== undefined ? 0.25 : pose.arms !== undefined ? 0.2 : 0.3 + (stride - 1) * 1.6 + Math.max(0, -swing) * 0.6
    const shoulder: V3 = [side * 0.23, 1.44, 0]
    const elbowAt = swingFrom(shoulder, swing, 0.29)
    const wrist = swingFrom(elbowAt, swing - elbow, 0.26)
    const spread = side * 0.03
    put(BALL, shoulder[0], shoulder[1], shoulder[2], 0.17, 0.15, 0.17, look.coat, 0, 0, 0, 0, MAT.cloth)
    bone(scene, local(shoulder), local([elbowAt[0] + spread, elbowAt[1], elbowAt[2]]), 0.062 * s, look.coat, MAT.cloth)
    bone(scene, local([elbowAt[0] + spread, elbowAt[1], elbowAt[2]]), local([wrist[0] + spread, wrist[1], wrist[2]]), 0.052 * s, look.coat, MAT.cloth)
    const hand = local([wrist[0] + spread, wrist[1] - 0.04, wrist[2]])
    scene.add(BALL, hand[0], hand[1], hand[2], 0.1 * s, 0.12 * s, 0.09 * s, skin, face, pitch, 0, 1, 0, MAT.skin)
    hands.push(hand)
  }
  // Neck and head.
  put(POST, 0, 1.53, 0.0, 0.12, 0.14, 0.12, skin, 0, 0, 0, 0, MAT.skin)
  put(BALL, 0, 1.67, 0.01, 0.23, 0.28, 0.25, skin, 0, 0, 0, 0, MAT.skin)
  put(BALL, 0, 1.6, 0.06, 0.17, 0.12, 0.16, skin, 0, 0, 0, 0, MAT.skin)
  put(BALL, 0, 1.655, 0.13, 0.045, 0.07, 0.06, shade(skin, 0.94), 0, 0, 0, 0, MAT.skin)
  for (const side of [-1, 1]) {
    put(BALL, side * 0.05, 1.69, 0.115, 0.04, 0.032, 0.025, rgb('#1e1418'), 0, 0, 0, 0, MAT.plain)
    put(BOX, side * 0.052, 1.722, 0.118, 0.055, 0.014, 0.02, shade(look.hair, 0.8), 0, side * -0.1, 0, 0, MAT.plain)
    put(BALL, side * 0.118, 1.665, 0, 0.035, 0.07, 0.05, skin, 0, 0, 0, 0, MAT.skin)
  }
  put(BOX, 0, 1.6, 0.118, 0.06, 0.012, 0.02, shade(skin, 0.72), 0, 0, 0, 0, MAT.plain)
  if (look.hat === 'bald') put(BALL, 0, 1.65, -0.045, 0.255, 0.17, 0.23, look.hair, 0, 0, 0, 0, MAT.cloth)
  else {
    put(BALL, 0, 1.735, -0.015, 0.258, 0.2, 0.272, look.hair, 0, 0, 0, 0, MAT.cloth)
    put(BALL, 0, 1.66, -0.06, 0.25, 0.24, 0.2, look.hair, 0, 0, 0, 0, MAT.cloth)
    put(BALL, 0.03, 1.79, 0.06, 0.18, 0.08, 0.14, look.hair, -0.4, 0.3, 0, 0, MAT.cloth)
  }
  if (look.hat === 'cap') {
    put(BALL, 0, 1.77, -0.005, 0.27, 0.16, 0.28, look.coat, 0, 0, 0, 0, MAT.cloth)
    put(POST, 0, 1.745, 0.15, 0.22, 0.025, 0.16, shade(look.coat, 0.8), 0, 0, 0, 0, MAT.cloth)
  }
  if (look.hat === 'wide') {
    put(POST, 0, 1.79, 0, 0.62, 0.025, 0.62, rgb('#c8a060'), 0, 0, 0, 0, MAT.wood)
    put(BALL, 0, 1.84, -0.01, 0.27, 0.16, 0.27, rgb('#c8a060'), 0, 0, 0, 0, MAT.wood)
  }
  if (look.hat === 'helmet') {
    put(BALL, 0, 1.76, 0, 0.3, 0.22, 0.31, rgb('#d8b040'), 0, 0, 0, 0, MAT.metal)
    put(POST, 0, 1.72, 0, 0.34, 0.025, 0.35, rgb('#c8a038'), 0, 0, 0, 0, MAT.metal)
    put(BALL, 0, 1.79, 0.15, 0.06, 0.05, 0.03, rgb('#fff6c0'), 0, 0, 0.8, 0, MAT.plain)
  }
  if (look.hat === 'hood') put(BALL, 0, 1.69, -0.04, 0.3, 0.32, 0.3, look.coat, 0, 0, 0, 0, MAT.cloth)
  if (look.beard) {
    put(BALL, 0, 1.565, 0.075, 0.2, 0.17, 0.15, look.hair, 0, 0, 0, 0, MAT.cloth)
    put(BALL, 0, 1.62, 0.12, 0.1, 0.03, 0.04, look.hair, 0, 0, 0, 0, MAT.cloth)
  }
  extra?.({ put, at, hands: hands as [V3, V3], s })
}

/** A blob of shade on the ground under something, smaller and fainter the higher it is. */
function shadow(see: Scene, x: number, g: number, z: number, r: number, height = 0) {
  const fade = Math.max(0, 1 - height / 8)
  if (fade <= 0) return
  const size = r * 2 * (0.6 + fade * 0.4)
  see.add(POST, x, g + 0.07, z, size, 0.02, size, C.shadow, 0, 0, 0, 0.16 * fade)
}

const WHO: Record<string, Look2> = {
  elder: { skin: rgb('#e8bc98'), hair: rgb('#e0e0e8'), coat: rgb('#5e5090'), legs: rgb('#4a3a70'), beard: true, hat: 'bald', size: 0.96, long: true },
  merchant: { skin: rgb('#d8a880'), hair: rgb('#3a2a1a'), coat: rgb('#3a7a60'), legs: rgb('#2a3a30'), hat: 'wide', skirt: true },
  kid: { skin: rgb('#f0c8a0'), hair: rgb('#b8602a'), coat: rgb('#d8a830'), legs: rgb('#3a5aa0'), hat: 'cap', size: 0.68 },
  fisher: { skin: rgb('#c89870'), hair: rgb('#6a6a6a'), coat: rgb('#4a6a90'), legs: rgb('#3a4a5a'), hat: 'wide', beard: true },
  miner: { skin: rgb('#c08a68'), hair: rgb('#2a1a10'), coat: rgb('#7a5030'), legs: rgb('#4a4a50'), hat: 'helmet', skirt: true },
}

// ── Each frame ───────────────────────────────────────────────────────────────

/** Tiles to draw each frame, as play changes them, within this many tiles of Rook. */
const SPAN = 18

export function buildFrame(w: World, frame: Frame, time: number, extra: (solid: Scene, see: Scene) => void) {
  const { solid, see } = frame
  solid.clear()
  see.clear()
  const area = w.area
  const rows = area.rows
  const hero = w.hero
  const vale = area.id === 'vale'
  const hx = Math.floor(hero.x / TILE)
  const hz = Math.floor(hero.z / TILE)
  const room = roomAt(w, hero.x, hero.z)
  // Water everywhere: its surface rippling a little.
  for (let y = 0; y < area.h; y++) {
    for (let x = 0; x < area.w; x++) {
      const tile = rows[y]![x]!
      if (tile !== '~' && tile !== 'b') continue
      if (!vale && Math.abs(x - hx) > SPAN) continue
      const cx = (x + 0.5) * TILE
      const cz = (y + 0.5) * TILE
      const top = waterOf(area, x, y)
      see.add(BOX, cx, top - 0.05, cz, TILE + 0.02, 0.1, TILE + 0.02, vale ? C.water : rgb('#2a5a8a'), 0, 0, 0, vale ? 0.62 : 0.8, 0, MAT.water)
    }
  }
  if (vale) {
    // The waterfall off the Highlands.
    const z = 38 * TILE
    for (let k = 0; k < 8; k++) {
      const t = (time * 1.8 + k / 8) % 1
      const y = 6.4 - t * 7.4
      see.add(BOX, 7 * TILE, y, z + t * 0.6, TILE * 2 - 0.4, 1.1, 0.3, k % 2 ? rgb('#cfe8ff') : rgb('#9ad0f8'), 0, -0.15, 0, 0.55, 0.2)
    }
    see.add(BOX, 7 * TILE, 2.8, z + 0.2, TILE * 2 - 0.5, 7.2, 0.2, rgb('#8ac8f0'), 0, -0.08, 0, 0.35, 0.1)
  }
  // What changes on the tiles: grass, bushes, crops, pots, boulders, cracked walls, doors, shutters, the block, the eye, torch flames.
  for (let y = Math.max(0, hz - SPAN); y <= Math.min(area.h - 1, hz + SPAN); y++) {
    for (let x = Math.max(0, hx - SPAN); x <= Math.min(area.w - 1, hx + SPAN); x++) {
      const tile = rows[y]![x]!
      const cx = (x + 0.5) * TILE
      const cz = (y + 0.5) * TILE
      const h = hash(x, y)
      switch (tile) {
        case ',':
          for (let k = 0; k < 5; k++) {
            const a = k * 1.3 + h * 6
            const px = cx + Math.cos(a) * (k ? 1.1 : 0)
            const pz = cz + Math.sin(a) * (k ? 1.1 : 0)
            const tall = 0.95 + hash(k, h) * 0.35
            solid.add(BLADES, px, groundOf(area, px, pz) + tall / 2 - 0.05, pz, 1.8, tall, 1.8, k % 2 ? C.grass2 : rgb('#6aac4a'), a)
          }
          break
        case 'u': {
          const g = groundOf(area, cx, cz)
          solid.add(BALL, cx, g + 1, cz, 3.2, 2.2, 3.2, C.leaf2, h * 4, 0, 0, 1, 0, MAT.leaf)
          solid.add(BALL, cx + 0.5, g + 1.6, cz - 0.3, 2, 1.4, 2, C.leaf3, h * 2, 0, 0, 1, 0, MAT.leaf)
          for (let k = 0; k < 3; k++) solid.add(BALL, cx + Math.sin(k * 2 + h) * 1.2, g + 1.4 + k * 0.2, cz + Math.cos(k * 2 + h) * 1.2, 0.3, 0.3, 0.3, rgb('#e04a5a'))
          break
        }
        case 'v': {
          const g = groundOf(area, cx, cz)
          for (let k = 0; k < 4; k++) {
            const px = cx - 1.5 + k
            solid.add(BOX, px, g + 0.5, cz, 0.15, 1, 0.15, C.grass2)
            solid.add(BOX, px, g + 1.1, cz, 0.3, 0.6, 0.3, rgb('#e8c84a'), 0, Math.sin(time * 1.5 + px * 0.4) * 0.1)
          }
          break
        }
        case 'p': {
          const g = groundOf(area, cx, cz)
          solid.add(BALL, cx, g + 0.75, cz, 1.6, 1.5, 1.6, rgb('#b06a3a'))
          solid.add(POST, cx, g + 1.55, cz, 0.9, 0.3, 0.9, rgb('#8a4a2a'))
          solid.add(POST, cx, g + 0.8, cz, 1.65, 0.12, 1.65, rgb('#d8a060'))
          break
        }
        case 'O': {
          const g = groundOf(area, cx, cz)
          solid.add(BALL, cx, g + 1.8, cz, 4.2, 3.6, 4, mix(C.rock, C.rock2, h), h * 5, 0.15, 0, 1, 0, MAT.stone)
          for (let k = 0; k < 3; k++) solid.add(BOX, cx + (k - 1) * 0.9, g + 2.6 - k * 0.5, cz + 1.9, 0.1, 0.9, 0.1, rgb('#3a3a40'), 0, 0, 0.6 - k * 0.5)
          break
        }
        case 'w': {
          const g = groundOf(area, cx, cz)
          const color = vale ? mix(C.cliff, C.cliff2, h) : shade(C.brick, 0.95)
          solid.add(BOX, cx, g + 3, cz, TILE + 0.3, 6, TILE + 0.3, color, 0, 0, 0, 1, 0, vale ? MAT.stone : MAT.brick)
          const face = vale ? 1 : -1
          for (let k = 0; k < 4; k++) solid.add(BOX, cx + (k - 1.5) * 0.7, g + 1.5 + k * 0.4, cz + face * (TILE / 2 + 0.17), 0.15, 1.6, 0.05, rgb('#1a1410'), 0, 0, (k % 2 ? 0.6 : -0.5))
          break
        }
        case 'k':
        case 'K': {
          const big = tile === 'K'
          solid.add(BOX, cx, 2.6, cz, TILE, 5.2, 0.8, big ? rgb('#5a3a5a') : rgb('#6a4a2a'), 0, 0, 0, 1, 0, MAT.wood)
          for (let k = -1; k <= 1; k++) solid.add(BOX, cx, 1.6 + k * 1.3 + 1.3, cz, TILE + 0.1, 0.3, 0.9, rgb('#3a3a40'), 0, 0, 0, 1, 0, MAT.metal)
          solid.add(BOX, cx, 2.2, cz, big ? 1.4 : 0.9, big ? 1.4 : 0.9, 1, rgb('#ffd23a'), 0, 0, 0, 1, 0.3)
          break
        }
        case '2':
        case '3':
          for (let k = -1.5; k <= 1.5; k += 1) solid.add(POST, cx + k, 2.6, cz, 0.3, 5.2, 0.3, rgb('#5a5a68'), 0, 0, 0, 1, 0, MAT.metal)
          for (const k of [0.8, 2.6, 4.4]) solid.add(BOX, cx, k, cz, TILE, 0.3, 0.3, rgb('#5a5a68'), 0, 0, 0, 1, 0, MAT.metal)
          break
        case 'x': {
          const done = w.p.done.includes('eye')
          solid.add(BALL, cx, 4, cz + TILE / 2 + 0.1, 1.6, 1.6, 0.8, done ? rgb('#4a4a50') : rgb('#fff6e0'), 0, 0, 0, 1, done ? 0 : 0.6)
          if (!done) solid.add(BALL, cx, 4, cz + TILE / 2 + 0.5, 0.8, 0.8, 0.3, rgb('#d0302a'), 0, 0, 0, 1, 0.8)
          break
        }
        case 'B': {
          let bx = cx
          let bz = cz
          if (w.block && w.block.tx === x && w.block.tz === y) {
            const t = Math.min(1, w.block.t)
            bx = (w.block.fx + 0.5 + (w.block.tx - w.block.fx) * t) * TILE
            bz = (w.block.fz + 0.5 + (w.block.tz - w.block.fz) * t) * TILE
          }
          solid.add(BOX, bx, 1.7, bz, TILE - 0.3, 3.4, TILE - 0.3, rgb('#8a8070'), 0, 0, 0, 1, 0, MAT.stone)
          solid.add(BOX, bx, 3.45, bz, TILE - 1, 0.1, TILE - 1, rgb('#ff9a4a'), 0, 0, 0, 1, 0.5)
          break
        }
        case 't': {
          const flicker = 1 + Math.sin(time * 13 + x * 3) * 0.15
          solid.add(CONE, cx, 2.9, cz, 0.8 * flicker, 1.3 * flicker, 0.8, C.flame, time * 3, 0, 0, 1, 1)
          solid.add(CONE, cx, 2.75, cz, 0.45 * flicker, 0.8 * flicker, 0.45, rgb('#fff0a0'), -time * 4, 0, 0, 1, 1)
          see.add(BALL, cx, 2.9, cz, 1.6, 1.8, 1.6, C.flame, 0, 0, 0, 0.12, 1)
          break
        }
      }
    }
  }
  // Chests.
  for (const chest of area.chests) {
    const open = w.p.done.includes(`chest:${chest.id}`)
    const cx = (chest.x + 0.5) * TILE
    const cz = (chest.y + 0.5) * TILE
    const g = groundOf(area, cx, cz)
    const big = chest.holds === 'bigKey' || chest.holds === 'slingshot' || chest.holds === 'bombs' || chest.holds === 'boomerang'
    const color = big ? rgb('#4a5aa0') : rgb('#8a5a2a')
    solid.add(BOX, cx, g + 0.55, cz, 1.8, 1.1, 1.3, color, 0, 0, 0, 1, 0, MAT.wood)
    for (const side of [-1, 1]) solid.add(BOX, cx + side * 0.75, g + 0.6, cz, 0.16, 1.2, 1.36, rgb('#c8a040'), 0, 0, 0, 1, 0, MAT.metal)
    solid.add(BOX, cx, g + 0.55, cz + 0.66, 0.3, 0.4, 0.05, rgb('#ffd23a'), 0, 0, 0, 1, 0.4)
    if (open) solid.add(BOX, cx, g + 1.5, cz - 0.7, 1.8, 1.1, 0.25, color, 0, 0.1, 0, 1, 0, MAT.wood)
    else {
      solid.add(POST, cx, g + 1.1, cz, 0.7, 1.8, 1.3, shade(color, 1.2), 0, 0, Math.PI / 2, 1, 0, MAT.wood)
      if (Math.hypot(cx - hero.x, cz - hero.z) < 16) see.add(BALL, cx, g + 1, cz, 2.6, 2.6, 2.6, rgb('#fff0a0'), 0, 0, 0, 0.08 + Math.sin(time * 3) * 0.04, 1)
    }
    shadow(see, cx, g, cz, 1.2)
  }
  // People.
  for (const each of area.people) {
    const px = (each.x + 0.5) * TILE
    const pz = (each.y + 0.5) * TILE
    const g = groundOf(area, px, pz)
    const face = Math.hypot(hero.x - px, hero.z - pz) < 8 ? Math.atan2(hero.x - px, hero.z - pz) : each.face
    const talking = w.bubble?.who === each.who
    const breathe = Math.sin(time * 2 + each.x) * 0.03
    const who = each.who
    const pose: Pose = { walk: 0, armL: talking ? -0.5 + Math.sin(time * 5) * 0.35 : 0.08, armR: who === 'elder' ? -0.45 : who === 'fisher' ? -0.9 : who === 'miner' ? -0.35 : talking ? -0.2 + Math.sin(time * 4 + 1) * 0.2 : -0.08 }
    person(solid, px, g + breathe, pz, face, WHO[who]!, pose, ({ put }) => {
      if (who === 'elder') {
        put(POST, 0.27, 0.95, 0.3, 0.06, 1.95, 0.06, C.wood, 0, 0, 0, 0, MAT.wood)
        put(BALL, 0.27, 1.98, 0.3, 0.14, 0.14, 0.14, C.ember, 0, 0, 1, 0, MAT.plain)
      } else if (who === 'fisher') put(POST, 0.3, 1.35, 1.3, 0.035, 2.6, 0.035, C.wood, -1.0, 0, 0, 0, MAT.wood)
      else if (who === 'miner') {
        put(POST, 0.3, 0.85, 0.28, 0.06, 1.1, 0.06, C.wood, -0.25, 0, 0, 0, MAT.wood)
        put(BOX, 0.3, 1.38, 0.42, 0.55, 0.07, 0.1, rgb('#8a8a90'), -0.25, 0, 0, 0, MAT.metal)
      }
    })
    shadow(see, px, g, pz, 0.9)
  }
  // Signs and their shade.
  for (const sign of area.signs) {
    const cx = (sign.x + 0.5) * TILE
    const cz = (sign.y + 0.5) * TILE
    shadow(see, cx, groundOf(area, cx, cz), cz, 0.7)
  }
  // Foes.
  for (const foe of w.foes) {
    if (!vale && roomAt(w, foe.x, foe.z) !== room && Math.hypot(foe.x - hero.x, foe.z - hero.z) > 18) continue
    if (vale && Math.hypot(foe.x - hero.x, foe.z - hero.z) > SPAN * TILE) continue
    drawFoe(solid, foe, time)
    if (foe.stun > 0) for (let k = 0; k < 3; k++) {
      const a = time * 5 + (k * Math.PI * 2) / 3
      solid.add(PYRAMID, foe.x + Math.sin(a) * 0.9, foe.g + foe.y + 2, foe.z + Math.cos(a) * 0.9, 0.3, 0.3, 0.3, rgb('#ffe03a'), a, 0, 0, 1, 1)
    }
    shadow(see, foe.x, foe.g, foe.z, foe.r, foe.y)
  }
  // The boss's vine.
  const mother = w.foes.find(foe => foe.kind === 'mother')
  if (w.vine && mother) {
    const warn = w.vine.t < 0.7
    for (let k = 0; k < 8; k++) {
      const r = 3 + k * 1.05
      solid.add(BOX, mother.x + Math.sin(w.vine.angle) * r, warn ? 0.1 : 0.6, mother.z + Math.cos(w.vine.angle) * r, 0.9, warn ? 0.1 : 0.9, 1.2, warn ? rgb('#ff4a4a') : rgb('#4a8a3a'), w.vine.angle, 0, 0, 1, warn ? 0.8 : 0)
      if (!warn && k % 2) solid.add(CONE, mother.x + Math.sin(w.vine.angle) * r, 1.2, mother.z + Math.cos(w.vine.angle) * r, 0.3, 0.6, 0.3, rgb('#c8e8a0'), w.vine.angle)
    }
  }
  // Seeds in flight.
  for (const shot of w.shots) {
    solid.add(BALL, shot.x, shot.y, shot.z, 0.45, 0.45, 0.45, shot.mine ? rgb('#e8d8a0') : rgb('#8ad04a'), 0, 0, 0, 1, shot.mine ? 0.2 : 0.4)
    see.add(BOX, shot.x - shot.vx * 0.012, shot.y - shot.vy * 0.012, shot.z - shot.vz * 0.012, 0.2, 0.2, 0.7, shot.mine ? rgb('#fff8e0') : rgb('#c8f0a0'), Math.atan2(shot.vx, shot.vz), 0, 0, 0.4, 1)
  }
  // Bombs, fizzing, flashing faster as they go.
  for (const bomb of w.bombs) {
    const flash = bomb.t > 1.4 && Math.floor(bomb.t * (bomb.t > 1.9 ? 18 : 9)) % 2 === 0
    solid.add(BALL, bomb.x, bomb.y + 0.6, bomb.z, 1.2, 1.2, 1.2, flash ? rgb('#ff5a3a') : rgb('#2a2a3a'), 0, 0, 0, 1, flash ? 0.6 : 0)
    solid.add(POST, bomb.x, bomb.y + 1.25, bomb.z, 0.4, 0.2, 0.4, rgb('#6a6a70'))
    solid.add(BOX, bomb.x, bomb.y + 1.45, bomb.z, 0.06, 0.35, 0.06, rgb('#c8a060'), 0, 0.3)
    see.add(BALL, bomb.x, bomb.y + 1.65, bomb.z, 0.4 + Math.sin(time * 30) * 0.1, 0.4, 0.4, rgb('#ffe07a'), 0, 0, 0, 0.9, 1)
    shadow(see, bomb.x, groundOf(area, bomb.x, bomb.z), bomb.z, 0.6)
  }
  // The boomerang, spinning.
  if (w.rang) {
    const rang = w.rang
    drawItem(solid, see, 'boomerang', rang.x, rang.y, rang.z, rang.t * 26, 1)
    shadow(see, rang.x, groundOf(area, rang.x, rang.z), rang.z, 0.5, rang.y - groundOf(area, rang.x, rang.z))
  }
  // What lies about to pick up.
  for (const pickup of w.pickups) {
    const y = pickup.y + 0.15 + Math.sin(pickup.age * 4) * 0.15
    const spin = pickup.age * 3
    const g = groundOf(area, pickup.x, pickup.z)
    if (pickup.kind !== 'seed') shadow(see, pickup.x, g, pickup.z, 0.5, pickup.y - g)
    if (pickup.age > 11 && pickup.kind !== 'piece' && pickup.kind !== 'container' && Math.floor(time * 10) % 2) continue
    switch (pickup.kind) {
      case 'heart':
        drawItem(solid, see, 'heart', pickup.x, y, pickup.z, spin, 0.8)
        break
      case 'piece':
        drawItem(solid, see, 'piece', pickup.x, y + 0.4, pickup.z, spin, 1)
        see.add(BALL, pickup.x, y + 0.4, pickup.z, 2.2, 2.2, 2.2, rgb('#ff8aa0'), 0, 0, 0, 0.18, 1)
        break
      case 'seeds':
        solid.add(BOX, pickup.x, y, pickup.z, 0.7, 0.5, 0.7, rgb('#c8a878'), spin)
        solid.add(BALL, pickup.x, y + 0.35, pickup.z, 0.4, 0.3, 0.4, rgb('#e8d8a0'), spin)
        break
      case 'bombs':
        drawItem(solid, see, 'bombs', pickup.x, y, pickup.z, spin, 0.7)
        break
      case 'seed':
        solid.add(BALL, pickup.x, g + 1.6 + Math.sin(pickup.age * 2) * 0.3, pickup.z, 1.4, 1.8, 1.4, rgb('#ffb030'), spin, 0, 0, 1, 1)
        see.add(BALL, pickup.x, g + 1.6, pickup.z, 4, 4, 4, C.ember, 0, 0, 0, 0.25, 1)
        break
      case 'container':
        drawItem(solid, see, 'heart', pickup.x, g + 1.2, pickup.z, spin, 1.6)
        see.add(BALL, pickup.x, g + 1.2, pickup.z, 2.4, 2.4, 2.4, rgb('#ff8aa0'), 0, 0, 0, 0.3, 1)
        break
      default: {
        const big = pickup.kind === 'bigEmber'
        const s = big ? 0.8 : 0.5
        solid.add(PYRAMID, pickup.x, y + 0.25, pickup.z, s, s * 0.9, s, big ? rgb('#ff4a2a') : C.ember, spin, 0, 0, 1, 0.8)
        solid.add(PYRAMID, pickup.x, y - 0.1, pickup.z, s, s * 0.9, s, big ? rgb('#ff4a2a') : C.ember, spin, Math.PI, 0, 1, 0.8)
      }
    }
  }
  drawHero(solid, see, w, time)
  // Aiming by hand: a dotted line where the shot will fly, a ring where it will strike, red on a foe.
  const path = aimPath(w)
  if (path) {
    const mark = path.foe ? rgb('#ff5a3a') : rgb('#fff4c0')
    path.points.forEach(([x, y, z], k) => see.add(BALL, x, y, z, 0.13, 0.13, 0.13, mark, 0, 0, 0, 0.75 - k * 0.03, 1))
    const [x, y, z] = path.end
    const pulse = 1 + Math.sin(time * 8) * 0.12
    see.add(POST, x, y, z, 0.9 * pulse, 0.05, 0.9 * pulse, mark, Math.atan2(x - hero.x, z - hero.z), Math.PI / 2, 0, 0.8, 1)
    see.add(BALL, x, y, z, 0.22, 0.22, 0.22, mark, 0, 0, 0, 0.9, 1)
  }
  shadow(see, hero.x, groundOf(area, hero.x, hero.z), hero.z, 0.8, hero.y - groundOf(area, hero.x, hero.z))
  // The marker over the foe locked on.
  const locked = w.lock !== undefined ? w.foes.find(foe => foe.id === w.lock) : undefined
  if (locked) {
    const top = locked.g + locked.y + (locked.kind === 'mother' ? 8 : 2.8) + Math.sin(time * 6) * 0.2
    solid.add(PYRAMID, locked.x, top, locked.z, 0.8, 0.8, 0.8, rgb('#ffd23a'), time * 3, Math.PI, 0, 1, 1)
    for (let k = 0; k < 4; k++) {
      const a = time * 2 + (k * Math.PI) / 2
      const r = locked.r + 0.9
      see.add(BOX, locked.x + Math.sin(a) * r, locked.g + 0.1, locked.z + Math.cos(a) * r, 0.8, 0.05, 0.25, rgb('#ffd23a'), a + Math.PI / 2, 0, 0, 0.7, 1)
    }
  }
  extra(solid, see)
}

/** One of the things Rook finds, at [x], [y], [z], turned [spin], [scale] times its size in the hand. */
export function drawItem(solid: Scene, see: Scene, what: Holds | 'heart' | 'bombs' | 'sword' | 'seed', x: number, y: number, z: number, spin: number, scale = 1) {
  const s = scale
  switch (what) {
    case 'heart':
    case 'piece': {
      const color = what === 'piece' ? rgb('#ff5a7a') : rgb('#ff3a5a')
      solid.add(BALL, x - Math.cos(spin) * 0.22 * s, y + 0.12 * s, z + Math.sin(spin) * 0.22 * s, 0.55 * s, 0.55 * s, 0.4 * s, color, spin, 0, 0, 1, 0.4)
      solid.add(BALL, x + Math.cos(spin) * 0.22 * s, y + 0.12 * s, z - Math.sin(spin) * 0.22 * s, 0.55 * s, 0.55 * s, 0.4 * s, color, spin, 0, 0, 1, 0.4)
      solid.add(PYRAMID, x, y - 0.22 * s, z, 0.9 * s, 0.65 * s, 0.4 * s, color, spin, Math.PI, 0, 1, 0.4)
      if (what === 'piece') solid.add(BOX, x, y, z, 0.05 * s, 1 * s, 0.45 * s, rgb('#fff0f0'), spin, 0, 0, 1, 0.8)
      break
    }
    case 'bombs':
      solid.add(BALL, x, y, z, 0.9 * s, 0.9 * s, 0.9 * s, rgb('#2a2a3a'), spin)
      solid.add(POST, x, y + 0.5 * s, z, 0.3 * s, 0.2 * s, 0.3 * s, rgb('#6a6a70'))
      see.add(BALL, x, y + 0.7 * s, z, 0.3 * s, 0.3 * s, 0.3 * s, rgb('#ffe07a'), 0, 0, 0, 0.9, 1)
      break
    case 'boomerang':
      for (const side of [-1, 1]) {
        const a = spin + side * 0.75
        solid.add(BOX, x + Math.sin(a) * 0.45 * s, y, z + Math.cos(a) * 0.45 * s, 0.28 * s, 0.12 * s, 1 * s, rgb('#e0a030'), a)
      }
      solid.add(BOX, x, y + 0.02, z, 0.3 * s, 0.14 * s, 0.3 * s, rgb('#c04a2a'), spin)
      break
    case 'slingshot':
      solid.add(BOX, x, y - 0.3 * s, z, 0.14 * s, 0.7 * s, 0.14 * s, C.wood, spin)
      for (const side of [-1, 1]) solid.add(BOX, x + Math.cos(spin) * side * 0.22 * s, y + 0.2 * s, z - Math.sin(spin) * side * 0.22 * s, 0.12 * s, 0.6 * s, 0.12 * s, C.wood, spin, 0, side * 0.4)
      solid.add(BOX, x, y + 0.35 * s, z, 0.5 * s, 0.05 * s, 0.05 * s, rgb('#e8d8a0'), spin)
      break
    case 'key':
    case 'bigKey': {
      const big = what === 'bigKey' ? 1.5 : 1
      solid.add(POST, x, y + 0.3 * s * big, z, 0.5 * s * big, 0.1 * s, 0.5 * s * big, rgb('#ffd23a'), spin, Math.PI / 2, 0, 1, 0.4)
      solid.add(BOX, x, y - 0.15 * s * big, z, 0.12 * s, 0.7 * s * big, 0.12 * s, rgb('#ffd23a'), spin, 0, 0, 1, 0.4)
      solid.add(BOX, x + Math.cos(spin) * 0.12 * s, y - 0.4 * s * big, z - Math.sin(spin) * 0.12 * s, 0.25 * s, 0.1 * s, 0.12 * s, rgb('#ffd23a'), spin, 0, 0, 1, 0.4)
      break
    }
    case 'embers':
      for (let k = 0; k < 3; k++) solid.add(PYRAMID, x + (k - 1) * 0.35 * s, y, z, 0.4 * s, 0.5 * s, 0.4 * s, C.ember, spin + k, 0, 0, 1, 0.8)
      break
    default:
      solid.add(BALL, x, y, z, 0.6 * s, 0.6 * s, 0.6 * s, rgb('#ffd23a'), spin, 0, 0, 1, 0.6)
  }
}

function drawHero(solid: Scene, see: Scene, w: World, time: number) {
  const hero = w.hero
  if (hero.invuln > 0 && hero.act !== 'roll' && hero.act !== 'lift' && Math.floor(time * 18) % 2) return
  const look: Look2 = { skin: rgb('#ecc09a'), hair: rgb('#5a3a22'), coat: rgb('#2a56a8'), legs: rgb('#4a3e38'), boots: rgb('#5a3a22'), size: 1.06, skirt: true }
  const rolling = hero.act === 'roll'
  const lifting = hero.act === 'lift'
  const air = !hero.ground
  // Longer strides and a lean forward as a walk becomes a run.
  const speed = Math.hypot(hero.vx, hero.vz)
  const pose: Pose = { walk: hero.walk, stride: 1 + hero.run * 0.5, lean: hero.ground ? Math.min(0.2, speed * 0.008 + hero.run * 0.09) : 0 }
  if (rolling) {
    // A tumble forward, head over heels, curled up.
    pose.pitch = Math.min(1, hero.actT / 0.42) * Math.PI * 2
    pose.legs = -1.5
    pose.knees = 2.2
    pose.arms = -1.2
    pose.crouch = 0.4
  } else if (air) {
    pose.legs = hero.vy > 0 ? -0.8 : -0.35
    pose.knees = hero.vy > 0 ? 1.3 : 0.6
    pose.arms = hero.vy > 0 ? -2.4 : -1.6
  } else if (lifting) {
    pose.arms = -2.9
    pose.legs = 0
    pose.knees = 0.1
  }
  const sword = w.p.sword && !rolling && !lifting
  const charging = hero.held && hero.charge > 0.25
  const out = hero.act === 'slash' || hero.act === 'spin'
  let sweep = 0
  if (hero.act === 'slash') sweep = (hero.combo % 2 ? 1 : -1) * (1.3 - Math.min(1, hero.actT / 0.2) * 2.6)
  if (hero.act === 'spin') sweep = -hero.actT * 14
  if (sword && (out || charging)) pose.armR = -1.45
  if (sword && hero.shield) pose.armL = -1.25
  // Aiming: both arms up before Rook, along the aim.
  if (w.aim && w.p.item === 'bombs') {
    // A bomb held up behind the shoulder, ready to throw; the other arm points the way.
    pose.armR = 2.6
    pose.armL = -1.3 - w.aim.pitch * 0.5
  } else if (w.aim) {
    pose.armL = -1.5 - w.aim.pitch
    pose.armR = -1.2 - w.aim.pitch
  }
  const red = rgb('#c8342a')
  const steel = rgb('#dfe6f0')
  person(solid, hero.x, hero.y, hero.z, hero.face, look, pose, ({ put, hands }) => {
    // The bomb about to be thrown, in the raised hand.
    if (w.aim && w.p.item === 'bombs') {
      const [bx, by, bz] = hands[1]
      solid.add(BALL, bx, by + 0.18, bz, 0.42, 0.42, 0.42, rgb('#2a2a3a'))
      see.add(BALL, bx, by + 0.45, bz, 0.15 + Math.sin(time * 30) * 0.04, 0.15, 0.15, rgb('#ffe07a'), 0, 0, 0, 0.9, 1)
    }
    // The scarf round the neck, its tail flying behind.
    put(POST, 0, 1.5, 0, 0.24, 0.09, 0.22, red, 0, 0, 0, 0, MAT.cloth)
    put(CAPSULE, -0.06, 1.33, -0.17, 0.1, 0.36, 0.05, red, 0.5 + Math.sin(time * 8) * 0.15 + (air ? 0.7 : 0) + Math.min(0.6, Math.hypot(hero.vx, hero.vz) * 0.06), 0, 0, 0, MAT.cloth)
    put(BOX, 0.08, 1.0, 0.14, 0.08, 0.06, 0.03, rgb('#e8c040'), 0, 0, 0, 0, MAT.metal)
    if (!w.p.sword) return
    // The shield: on the back, on the arm, or raised before Rook.
    const shield = (ox: number, oy: number, oz: number, yaw: number) => {
      put(POST, ox, oy, oz, 0.56, 0.05, 0.56, rgb('#7a8aa0'), Math.PI / 2, 0, 0, yaw, MAT.metal)
      const [fx, fz] = [Math.sin(yaw) * 0.03, Math.cos(yaw) * 0.03]
      put(POST, ox + fx, oy, oz + fz, 0.44, 0.03, 0.44, rgb('#2a4a8a'), Math.PI / 2, 0, 0, yaw, MAT.cloth)
      put(BALL, ox + fx * 2, oy, oz + fz * 2, 0.12, 0.12, 0.06, rgb('#e8c040'), 0, 0, 0, yaw, MAT.metal)
    }
    if (!sword) {
      shield(0, 1.2, -0.17, Math.PI)
      return
    }
    if (hero.shield) shield(-0.12, 1.28, 0.42, 0)
    else shield(-0.36, 1.08, 0.02, -Math.PI / 2)
    // The sword: swung across in a slash, round in a spin, else in its sheath at the side.
    if (out || charging) {
      const sx = Math.sin(sweep)
      const sz = Math.cos(sweep)
      put(BOX, 0.18 + sx * 0.85, 1.22, 0.12 + sz * 0.85, 0.06, 0.03, 0.85, charging ? rgb('#ffe8a0') : steel, 0, 0, charging ? 0.6 : 0, sweep, MAT.metal)
      put(BOX, 0.18 + sx * 0.4, 1.22, 0.12 + sz * 0.4, 0.26, 0.05, 0.05, rgb('#c8a040'), 0, 0, 0, sweep, MAT.metal)
      put(CAPSULE, 0.18 + sx * 0.32, 1.22, 0.12 + sz * 0.32, 0.05, 0.16, 0.05, rgb('#5a3a22'), Math.PI / 2, 0, 0, sweep, MAT.wood)
      if (out) for (let k = 1; k <= 4; k++) {
        const back = sweep + (hero.act === 'spin' ? 0.3 : hero.combo % 2 ? 0.25 : -0.25) * k
        put(BOX, 0.18 + Math.sin(back) * 1.05, 1.22, 0.12 + Math.cos(back) * 1.05, 0.04, 0.3 - k * 0.05, 0.7, rgb('#c8f0ff'), 0, 0, 0.8, back, MAT.plain)
      }
    } else {
      // Sheathed across the back, the hilt over the right shoulder.
      put(BOX, 0.02, 1.16, -0.2, 0.08, 0.8, 0.04, rgb('#5a3a22'), 0, 0.55, 0, 0, MAT.wood)
      put(BOX, 0.26, 1.55, -0.2, 0.2, 0.05, 0.05, rgb('#c8a040'), 0, 0.55, 0, 0, MAT.metal)
      put(CAPSULE, 0.32, 1.64, -0.2, 0.05, 0.16, 0.05, rgb('#3a2414'), 0, 0.55, 0, 0, MAT.wood)
    }
  })
  // Holding up what came out of the chest.
  if (lifting && hero.lift) drawItem(solid, see, hero.lift, hero.x, hero.y + 2.55 + Math.min(0.3, hero.actT), hero.z, time * 2, 1.2)
  if (hero.held && hero.charge > 0.55) see.add(BALL, hero.x, hero.y + 1.1, hero.z, 2.6, 2.6, 2.6, rgb('#ffe8a0'), 0, 0, 0, 0.2 + Math.sin(time * 20) * 0.08, 1)
  if (hero.act === 'spin') see.add(POST, hero.x, hero.y + 1.2, hero.z, 4.4, 0.06, 4.4, rgb('#c8f0ff'), hero.actT * 14, 0, 0, 0.35 * (1 - hero.actT / 0.5), 1)
}

function drawFoe(solid: Scene, foe: Foe, time: number) {
  const white = foe.flash > 0
  const paint = (color: Rgb) => (white ? rgb('#ffffff') : color)
  const put = parts(solid, foe.x, foe.g + foe.y, foe.z, foe.face)
  switch (foe.kind) {
    case 'blob': {
      const squash = foe.state === 'hop' ? 1.15 : 1 - Math.abs(Math.sin(time * 4 + foe.id)) * 0.12
      put(BALL, 0, 0.6 * squash, 0, 1.6 / squash, 1.25 * squash, 1.6 / squash, paint(rgb('#5ad06a')), 0, 0, 0.1, 0, MAT.metal)
      put(BALL, 0.3, 0.9, 0.55, 0.3, 0.4, 0.2, rgb('#1a2a1a'))
      put(BALL, -0.3, 0.9, 0.55, 0.3, 0.4, 0.2, rgb('#1a2a1a'))
      put(BALL, 0.3, 0.98, 0.62, 0.1, 0.12, 0.06, rgb('#ffffff'), 0, 0, 1)
      put(BALL, -0.3, 0.98, 0.62, 0.1, 0.12, 0.06, rgb('#ffffff'), 0, 0, 1)
      break
    }
    case 'thorn':
      put(POST, 0, 0.6, 0, 0.5, 1.2, 0.5, paint(rgb('#3a6a2a')))
      put(BALL, 0, 1.5, 0, 1.5, 1.2, 1.5, paint(rgb('#8a3a6a')))
      put(CONE, 0, 1.5, 0.9, 0.7, 0.9, 0.7, paint(rgb('#c05a8a')), Math.PI / 2)
      for (let k = 0; k < 5; k++) put(CONE, Math.sin(k * 1.26) * 0.9, 0.2, Math.cos(k * 1.26) * 0.9, 0.6, 0.5, 1.2, paint(rgb('#4a8a3a')), 0.6, 0, 0, k * 1.26)
      for (let k = 0; k < 4; k++) put(CONE, Math.sin(k * 1.6) * 0.6, 2, Math.cos(k * 1.6) * 0.6, 0.2, 0.5, 0.2, rgb('#e8e0c0'), 0, 0, 0, k)
      break
    case 'boar': {
      const run = foe.state === 'charge' ? time * 20 : foe.state === 'idle' ? time * 6 : foe.state === 'aim' ? time * 14 : 0
      const lean = foe.state === 'aim' ? 0.15 : foe.state === 'dazed' ? -0.1 : 0
      put(BALL, 0, 1.1, 0, 1.5, 1.3, 2.3, paint(rgb('#6a4a3a')), lean)
      put(BOX, 0, 1.75, -0.1, 0.3, 0.4, 1.8, paint(rgb('#3a2a20')), lean)
      put(BALL, 0, 1.05, 1.2, 1.1, 1, 1, paint(rgb('#7a5a4a')))
      put(POST, 0, 0.95, 1.7, 0.6, 0.4, 0.6, paint(rgb('#c08a7a')), Math.PI / 2)
      for (const side of [-1, 1]) {
        put(CONE, side * 0.35, 0.8, 1.7, 0.16, 0.6, 0.16, rgb('#fff6e0'), -0.6, side * 0.3)
        put(BOX, side * 0.3, 1.35, 1.6, 0.12, 0.12, 0.05, foe.state === 'charge' || foe.state === 'aim' ? rgb('#ff3a2a') : rgb('#1a1010'), 0, 0, foe.state === 'charge' ? 1 : 0)
        put(PYRAMID, side * 0.4, 1.7, 1, 0.3, 0.4, 0.2, paint(rgb('#5a3a2a')))
        for (const end of [-1, 1]) limb(put, side * 0.45, 0.7, end * 0.7, 0.6, 0.3, Math.sin(run + side + end) * 0.6, paint(rgb('#4a3428')))
      }
      if (foe.state === 'dazed') for (let k = 0; k < 3; k++) {
        const a = time * 5 + (k * Math.PI * 2) / 3
        solid.add(PYRAMID, foe.x + Math.sin(a) * 0.9, foe.g + 2.4, foe.z + Math.cos(a) * 0.9, 0.3, 0.3, 0.3, rgb('#ffe03a'), a, 0, 0, 1, 1)
      }
      break
    }
    case 'shell': {
      const flipped = foe.state === 'flipped'
      const roll = flipped ? Math.PI : 0
      put(CONE, 0, flipped ? 0.5 : 0.7, 0, 2, 1.2, 2.2, paint(rgb('#8a6a3a')), 0, roll)
      for (let k = 0; k < 6; k++) put(CONE, Math.sin(k * 1.05) * 0.7, flipped ? 0.2 : 1.1, Math.cos(k * 1.05) * 0.7, 0.35, 0.7, 0.35, paint(rgb('#e8d8b0')), 0, roll)
      if (!flipped) {
        put(BALL, 0, 0.4, 1, 0.8, 0.6, 0.6, paint(rgb('#5a4a3a')))
        put(BOX, 0.2, 0.5, 1.3, 0.12, 0.12, 0.05, rgb('#ff4a2a'), 0, 0, 1)
        put(BOX, -0.2, 0.5, 1.3, 0.12, 0.12, 0.05, rgb('#ff4a2a'), 0, 0, 1)
      } else for (let k = 0; k < 4; k++) put(BOX, (k % 2 ? 1 : -1) * 0.5, 0.9 + Math.sin(time * 14 + k) * 0.15, (k < 2 ? -1 : 1) * 0.4, 0.15, 0.6, 0.15, rgb('#5a4a3a'))
      break
    }
    case 'bat': {
      const flap = Math.sin(time * 16 + foe.id) * 0.8
      put(BALL, 0, 0, 0, 0.8, 0.7, 0.8, paint(rgb('#4a3a5a')))
      put(BOX, 0.9, 0.1, 0, 1.4, 0.08, 0.8, paint(rgb('#6a4a7a')), 0, -flap)
      put(BOX, -0.9, 0.1, 0, 1.4, 0.08, 0.8, paint(rgb('#6a4a7a')), 0, flap)
      put(BOX, 0.18, 0.1, 0.38, 0.1, 0.1, 0.05, rgb('#ffe03a'), 0, 0, 1)
      put(BOX, -0.18, 0.1, 0.38, 0.1, 0.1, 0.05, rgb('#ffe03a'), 0, 0, 1)
      break
    }
    case 'mother': {
      const stunned = foe.state === 'stunned'
      const open = foe.state === 'open'
      const droop = stunned ? -1.6 : 0
      // Roots, the bulb, petals that open, the eye on top.
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + 0.2
        put(BOX, Math.sin(a) * 4, 0.4, Math.cos(a) * 4, 1.2, 0.8, 5, paint(C.root), 0.1, 0, 0, a)
      }
      put(BALL, 0, 3 + droop, 0, 6, 5.4 + (stunned ? -1 : 0), 6, paint(stunned ? rgb('#c86a8a') : rgb('#6a2a4a')))
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + time * 0.2
        const tilt = open ? 1.1 : stunned ? 1.5 : 0.45
        put(CONE, Math.sin(a) * 1.8, 5.6 + droop, Math.cos(a) * 1.8, 1.8, 3.6, 1, paint(rgb('#3a8a4a')), tilt, 0, 0, a)
      }
      if (open || stunned) {
        put(BALL, 0, 6 + droop, 0, 2, 2, 2, rgb('#fff6e0'), 0, 0, 0.6)
        put(BALL, 0, 6 + droop, 0.75, 1, 1, 0.6, stunned ? rgb('#5a5a5a') : rgb('#e02a2a'), 0, 0, stunned ? 0 : 0.8)
      }
      if (stunned) for (let k = 0; k < 3; k++) {
        const a = time * 4 + (k * Math.PI * 2) / 3
        solid.add(PYRAMID, foe.x + Math.sin(a) * 2, foe.g + 8, foe.z + Math.cos(a) * 2, 0.5, 0.5, 0.5, rgb('#ffe03a'), a, 0, 0, 1, 1)
      }
      break
    }
  }
}

/** The map in the corner: each tile one dot. */
export function mapColors(area: Area): (string | undefined)[][] {
  return area.rows.map((row, y) => row.map((tile, x) => {
    const level = area.level[y]![x]!
    if (area.id === 'hollow') return tile === '#' || tile === 'x' ? undefined : tile === 'o' ? '#000000' : tile === '~' ? '#2a5a8a' : '#6a5a5a'
    if (tile === '~') return '#4a9ad8'
    if (tile === '#') return level >= 5 ? '#2a5a3a' : '#2f6a30'
    if (tile === 'H' || tile === 'S') return '#c05a40'
    if (tile === '=' || tile === 'b') return '#d8b880'
    if (tile === 'T' || tile === 'E') return '#6a4a30'
    if (tile === 'R' || tile === 'r' || tile === 'O' || tile === 'w') return '#8a8070'
    if (isSolid(tile) && tile !== 'f') return '#8a6a4a'
    const shadeBy = Math.min(1, Math.max(0, level / 8))
    return `rgb(${Math.round(106 - shadeBy * 30)}, ${Math.round(176 - shadeBy * 20)}, ${Math.round(74 + shadeBy * 40)})`
  }))
}

