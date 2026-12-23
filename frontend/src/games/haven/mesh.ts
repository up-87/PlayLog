import { tileUv } from './textures'
import { AIR, BLOCKS, blockAt, GLASS, H, lightAt, WATER, type World } from './world'

/**
 * Turns a chunk of the world (16 by 16 columns, all the way up) into triangles: only the faces next
 * to something clear are drawn, each corner darkened by the blocks round it and lit by the light
 * in front of it. Water is a mesh of its own, drawn after the rest, see-through.
 */

export const CHUNK = 16
/** Floats a corner: position 3, texture 2, sky light, torch light, shade, colour 3. */
export const FLOATS = 11

export type ChunkMesh = { solid: Float32Array; water: Float32Array }

type Face = { normal: readonly [number, number, number]; corners: (readonly [number, number, number])[]; shade: number }

/** The six faces, each with its corners wound so that its front faces out. */
const FACES: Face[] = (() => {
  const raw: [readonly [number, number, number], (readonly [number, number, number])[], number][] = [
    [[1, 0, 0], [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], 0.8],
    [[-1, 0, 0], [[0, 0, 0], [0, 1, 0], [0, 1, 1], [0, 0, 1]], 0.8],
    [[0, 1, 0], [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], 1],
    [[0, -1, 0], [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]], 0.5],
    [[0, 0, 1], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], 0.65],
    [[0, 0, -1], [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], 0.65],
  ]
  return raw.map(([normal, corners, shade]) => ({ normal, corners: facesOut(normal, corners), shade }))
})()

/** [corners] in the order whose turn, by the right hand, points along [normal]. */
export function facesOut(normal: readonly number[], corners: (readonly [number, number, number])[]) {
  const [a, b, c] = corners as unknown as [readonly number[], readonly number[], readonly number[]]
  const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!]
  const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!]
  const cross = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
  const along = cross[0]! * normal[0]! + cross[1]! * normal[1]! + cross[2]! * normal[2]!
  return along > 0 ? corners : [...corners].reverse()
}

const AO = [0.45, 0.65, 0.82, 1]

/** Grows by doubling, as a chunk's corners are not known before they are counted. */
class Floats {
  data = new Float32Array(4096)
  length = 0
  push(...values: number[]) {
    if (this.length + values.length > this.data.length) {
      const grown = new Float32Array(this.data.length * 2)
      grown.set(this.data)
      this.data = grown
    }
    for (const value of values) this.data[this.length++] = value
  }
  done() {
    return this.data.slice(0, this.length)
  }
}

const opaque = (block: number) => BLOCKS[block]!.shape === 'cube'

/** The triangles of chunk ([cx], [cz]). */
export function meshChunk(world: World, cx: number, cz: number): ChunkMesh {
  const solid = new Floats()
  const water = new Floats()
  const x0 = cx * CHUNK
  const z0 = cz * CHUNK
  for (let y = 0; y < H; y++) {
    for (let z = z0; z < z0 + CHUNK; z++) {
      for (let x = x0; x < x0 + CHUNK; x++) {
        const block = blockAt(world, x, y, z)
        if (block === AIR) continue
        const info = BLOCKS[block]!
        if (info.shape === 'cross' || info.shape === 'torch') {
          cross(world, solid, x, y, z, info.tiles[1], info.shape === 'torch')
          continue
        }
        for (const face of FACES) {
          const [nx, ny, nz] = face.normal
          const next = blockAt(world, x + nx, y + ny, z + nz)
          if (block === WATER) {
            if (next === WATER || opaque(next)) continue
          } else if (opaque(next) || (next === GLASS && block === GLASS)) continue
          const tile = ny > 0 ? info.tiles[0] : ny < 0 ? info.tiles[2] : info.tiles[1]
          quad(world, block === WATER ? water : solid, x, y, z, face, tile, block === WATER && blockAt(world, x, y + 1, z) !== WATER)
        }
      }
    }
  }
  return { solid: solid.done(), water: water.done() }
}

function quad(world: World, out: Floats, x: number, y: number, z: number, face: Face, tile: number, lowered: boolean) {
  const [nx, ny, nz] = face.normal
  const [u0, v0, u1, v1] = tileUv(tile)
  const fx = x + nx
  const fy = y + ny
  const fz = z + nz
  // The two axes across the face.
  const ta = nx ? [0, 1, 0] : [1, 0, 0]
  const tb = nz ? [0, 1, 0] : ny ? [0, 0, 1] : [0, 0, 1]
  const corners = face.corners.map(([cx, cy, cz]) => {
    const da = (ta[0]! ? cx : ta[1]! ? cy : cz) * 2 - 1
    const db = (tb[0]! ? cx : tb[1]! ? cy : cz) * 2 - 1
    const at = (a: number, b: number) => [fx + ta[0]! * a + tb[0]! * b, fy + ta[1]! * a + tb[1]! * b, fz + ta[2]! * a + tb[2]! * b] as const
    const s1 = at(da, 0)
    const s2 = at(0, db)
    const c = at(da, db)
    const side1 = opaque(blockAt(world, ...s1))
    const side2 = opaque(blockAt(world, ...s2))
    const corner = opaque(blockAt(world, ...c))
    const ao = side1 && side2 ? 0 : 3 - Number(side1) - Number(side2) - Number(corner)
    // Smooth light: the cells in front round this corner that are open.
    let sky = 0
    let lamp = 0
    let n = 0
    for (const [cell, open] of [[[fx, fy, fz] as const, true], [s1, !side1], [s2, !side2], [c, !corner && !(side1 && side2)]] as const) {
      if (!open) continue
      const [s, l] = lightAt(world, cell[0], cell[1], cell[2])
      sky += s
      lamp += l
      n++
    }
    const u = ny ? cx : nx ? cz : cx
    const v = ny ? cz : 1 - cy
    return { x: x + cx, y: y + (lowered && cy === 1 ? 0.875 : cy), z: z + cz, u: u0 + (u1 - u0) * u, v: v0 + (v1 - v0) * v, sky: sky / n / 15, lamp: lamp / n / 15, ao: AO[ao]! }
  })
  // Split along the brighter diagonal, so the darkening runs smooth.
  const order = corners[0]!.ao + corners[2]!.ao < corners[1]!.ao + corners[3]!.ao ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3]
  for (const k of order) {
    const p = corners[k]!
    out.push(p.x, p.y, p.z, p.u, p.v, p.sky, p.lamp, p.ao * face.shade, 1, 1, 1)
  }
}

/** A plant or torch: two planes crossing, seen from both sides. */
function cross(world: World, out: Floats, x: number, y: number, z: number, tile: number, torch: boolean) {
  const [u0, v0, u1, v1] = tileUv(tile)
  const [sky, lamp] = lightAt(world, x, y, z)
  const s = sky / 15
  const l = Math.max(lamp, torch ? 15 : 0) / 15
  const inset = torch ? 0.35 : 0.15
  const planes = [
    [[x + inset, z + inset], [x + 1 - inset, z + 1 - inset]],
    [[x + 1 - inset, z + inset], [x + inset, z + 1 - inset]],
  ] as const
  for (const [[ax, az], [bx, bz]] of planes) {
    const corner = (px: number, py: number, pz: number, u: number, v: number) => [px, py, pz, u0 + (u1 - u0) * u, v0 + (v1 - v0) * v, s, l, 0.9, 1, 1, 1]
    const a = corner(ax, y, az, 0, 1)
    const b = corner(bx, y, bz, 1, 1)
    const c = corner(bx, y + 1, bz, 1, 0)
    const d = corner(ax, y + 1, az, 0, 0)
    for (const p of [a, b, c, a, c, d, a, c, b, a, d, c]) out.push(...p)
  }
}

/** A box of colour [rgb] (0–1) from (x0, y0, z0) to (x1, y1, z1), lit by [sky] and [lamp] (0–1): the critters, the things dropped. */
export function pushBox(out: { push: (...values: number[]) => void }, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, rgb: readonly [number, number, number], sky: number, lamp: number, uv: readonly [number, number, number, number], yaw = 0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2) {
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const turn = (px: number, pz: number) => [cx + (px - cx) * cos - (pz - cz) * sin, cz + (px - cx) * sin + (pz - cz) * cos] as const
  for (const face of FACES) {
    const corners = face.corners.map(([a, b, c]) => {
      const px = a ? x1 : x0
      const py = b ? y1 : y0
      const pz = c ? z1 : z0
      const [tx, tz] = turn(px, pz)
      const ny = face.normal[1]
      const u = ny ? a : face.normal[0] ? c : a
      const v = ny ? c : 1 - b
      return [tx, py, tz, uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v, sky, lamp, face.shade, rgb[0], rgb[1], rgb[2]]
    })
    for (const k of [0, 1, 2, 0, 2, 3]) out.push(...corners[k]!)
  }
}
