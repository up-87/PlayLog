import { BLADES, BOX, CAPSULE, type Frame, type Look, MAT, mix, PYRAMID, rgb, type Rgb, ROUND_CONE as CONE, Scene, shade, SPHERE as BALL, TUBE as POST, turnPoint, WEDGE } from '../poly/render'
import { FLOORS, FLOWER_COLORS, FRUIT_COLOR, type Fruit, type Looks, type Species, WALLS } from './data'
import { hourOf, ROOM_CELL, type World } from './logic'
import { CELL, cellAt, GRASS, heightAt, HIGH, idx, type Island, isWater, type Obj, ROOM, type Room, SEA, standAt, surfaceOf } from './world'

/** Clover Cove in soft, round low-poly: pastel ground, puffy trees, round animals with big heads. */

type V3 = [number, number, number]
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v)
  return [v[0] / l, v[1] / l, v[2] / l]
}
const hash = (x: number, y: number) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return n - Math.floor(n)
}
const wave = (x: number, z: number) => Math.sin(x * 0.31 + 1.3) * Math.cos(z * 0.27 + 0.4) * 0.5 + Math.sin(x * 0.9 + z * 0.7) * 0.25

const C = {
  grass: rgb('#7cc85a'), grass2: rgb('#68b84c'), grass3: rgb('#9ad468'), high: rgb('#72bc58'), sand: rgb('#f4e2b0'), sand2: rgb('#ead39a'),
  bed: rgb('#5ab0b8'), cliff: rgb('#c8a878'), cliff2: rgb('#b08e64'), paved: rgb('#e4d8c4'), paved2: rgb('#d4c4ac'),
  water: rgb('#5ac8e8'), sea: rgb('#48b0e0'), foam: rgb('#f0fcff'), trunk: rgb('#9a6a42'), leaf: rgb('#5ab84a'), leaf2: rgb('#48a840'), leaf3: rgb('#7ac858'),
  cedar: rgb('#3a8a5a'), palm: rgb('#5ac05a'), rock: rgb('#a8a8b4'), wood: rgb('#c8945a'), plank: rgb('#d8a86a'), wall: rgb('#fff4e0'), door: rgb('#a8683a'),
  window: rgb('#ffe8a0'), windowDay: rgb('#a8d8f0'), dark: rgb('#2a2228'), white: rgb('#ffffff'), cheek: rgb('#ff9aa8'), shadow: rgb('#1a3a1a'), dirt: rgb('#a87a4a'),
}

// ── Light by the hour ────────────────────────────────────────────────────────

/** The light for [hour]: bright day, warm morning and evening, a blue night with lamps. */
export function lookOf(w: World, time: number): Look {
  const hour = hourOf(w)
  const day = Math.max(0, Math.min(1, Math.min((hour - 5) / 2, (20 - hour) / 2)))
  const dusk = Math.max(0, 1 - Math.abs(hour - (hour < 12 ? 6.5 : 18.5)) / 1.6)
  const sunAngle = ((hour - 6) / 12) * Math.PI
  const sun = norm([Math.cos(sunAngle) * 0.7, 0.35 + Math.max(0.15, Math.sin(sunAngle)) * 0.6, 0.45])
  const room = w.area === 'room'
  const sky = mix(mix(rgb('#1a2450'), rgb('#7ac4f8'), day), rgb('#f8a878'), dusk * 0.7)
  const look: Look = {
    sun: room ? norm([0.3, 0.9, 0.5]) : sun,
    sunColor: room ? rgb('#e8dcc8') : mix(mix(rgb('#4a5aa0'), rgb('#fff4dc'), day), rgb('#ffb070'), dusk * 0.6),
    ambient: room ? rgb('#a8a0a8') : mix(rgb('#3a4878'), rgb('#a8b8d0'), day),
    fog: room ? rgb('#3a3038') : mix(sky, rgb('#ffffff'), 0.25),
    sky: room ? rgb('#3a3038') : sky,
    fogNear: room ? 40 : 70,
    fogFar: room ? 80 : 220,
    clouds: room ? 0 : 0.35,
    time,
    soft: room ? { sky: rgb('#d8ccc0'), ground: rgb('#8a6a5a') } : { sky: mix(rgb('#4a5888'), rgb('#b8d0f0'), day), ground: mix(rgb('#2a3a2a'), rgb('#7aa060'), day) },
    shadows: { x: w.me.x, y: w.me.y, z: w.me.z, radius: room ? 14 : 30 },
  }
  // At night, the lamps and windows light the ground round them.
  if (day < 0.6 || room) {
    const lamps: { x: number; y: number; z: number; reach: number; color: Rgb; d: number }[] = []
    const warm = rgb('#ffc870')
    if (room) lamps.push({ x: (ROOM * ROOM_CELL) / 2, y: 3.2, z: (ROOM * ROOM_CELL) / 2, reach: 14, color: shade(warm, 0.8), d: 0 })
    else {
      for (const b of w.island.blds) {
        if (b.id === 'dock' || b.id === 'board') continue
        const x = (b.i + b.w / 2) * CELL
        const z = (b.j + b.h) * CELL + 0.6
        lamps.push({ x, y: GRASS + 2, z, reach: 7, color: warm, d: Math.hypot(x - w.me.x, z - w.me.z) })
      }
      w.objs.forEach((obj, k) => {
        if (obj?.t !== 'f' || obj.id !== 'lantern') return
        const x = ((k % w.island.w) + 0.5) * CELL
        const z = (Math.floor(k / w.island.w) + 0.5) * CELL
        lamps.push({ x, y: heightAt(w.island, x, z) + 2.4, z, reach: 9, color: warm, d: Math.hypot(x - w.me.x, z - w.me.z) })
      })
      for (const bug of w.bugs) if (bug.kind.id === 'firefly') lamps.push({ x: bug.x, y: bug.y, z: bug.z, reach: 2.5, color: rgb('#d8f86a'), d: Math.hypot(bug.x - w.me.x, bug.z - w.me.z) + 4 })
    }
    look.lamps = lamps.sort((a, b) => a.d - b.d).slice(0, 8)
  }
  return look
}

export const isNight = (w: World) => {
  const hour = hourOf(w)
  return hour < 6 || hour >= 19
}

// ── The ground ───────────────────────────────────────────────────────────────

const STEP = 0.5
const MARGIN = 6

function groundColor(island: Island, x: number, y: number, z: number, up: number): Rgb {
  const cell = cellAt(island, Math.floor(x / CELL), Math.floor(z / CELL))
  const n = wave(x * 1.7, z * 1.7)
  if (up < 0.72) return shade(mix(C.cliff, C.cliff2, Math.max(0, Math.sin(y * 5) * 0.5 + 0.5)), 0.95 + n * 0.08)
  if (!cell || cell.k === 'sea') return y < -0.6 ? C.bed : mix(C.sand, C.sand2, 0.5 + n * 0.5)
  if (cell.k === 'sand') return mix(C.sand, C.sand2, 0.5 + n * 0.5)
  if (cell.k === 'river' || cell.k === 'pond' || cell.k === 'bridge') return y < (surfaceOf(cell) ?? 0) - 0.25 ? mix(C.bed, rgb('#7ac0b0'), 0.3) : mix(C.sand, C.dirt, 0.25)
  if (cell.k === 'paved') {
    const tile = (Math.floor(x) + Math.floor(z)) % 2 === 0
    return tile ? C.paved : C.paved2
  }
  const base = cell.k === 'high' ? C.high : C.grass
  return n > 0.15 ? mix(base, C.grass3, Math.min(1, (n - 0.15) * 1.4)) : mix(base, C.grass2, Math.min(1, (0.15 - n) * 1.4))
}

/** The ground of [island] as triangles of half a metre, smooth where gentle, the colour of each cell. */
export function groundMesh(island: Island): Float32Array {
  const x0 = -MARGIN * CELL
  const z0 = -MARGIN * CELL
  const nx = Math.round(((island.w + MARGIN * 2) * CELL) / STEP) + 1
  const nz = Math.round(((island.h + MARGIN * 2) * CELL) / STEP) + 1
  const height = new Float32Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) height[j * nx + i] = heightAt(island, x0 + i * STEP, z0 + j * STEP)
  const normal = (i: number, j: number): V3 => {
    const l = height[j * nx + Math.max(0, i - 1)]!
    const r = height[j * nx + Math.min(nx - 1, i + 1)]!
    const d = height[Math.max(0, j - 1) * nx + i]!
    const u = height[Math.min(nz - 1, j + 1) * nx + i]!
    return norm([l - r, STEP * 2, d - u])
  }
  const out = new Float32Array((nx - 1) * (nz - 1) * 6 * 9)
  let o = 0
  const corner = (i: number, j: number, cx: number, cz: number) => {
    const x = x0 + i * STEP
    const z = z0 + j * STEP
    const y = height[j * nx + i]!
    const n = normal(i, j)
    const color = groundColor(island, x * 0.7 + cx * 0.3, y, z * 0.7 + cz * 0.3, n[1])
    out[o++] = x; out[o++] = y; out[o++] = z
    out[o++] = n[0]; out[o++] = n[1]; out[o++] = n[2]
    out[o++] = color[0]; out[o++] = color[1]; out[o++] = color[2]
  }
  for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const cx = x0 + (i + 0.5) * STEP
    const cz = z0 + (j + 0.5) * STEP
    if ((i + j) % 2 === 0) {
      corner(i, j, cx, cz); corner(i, j + 1, cx, cz); corner(i + 1, j, cx, cz)
      corner(i + 1, j, cx, cz); corner(i, j + 1, cx, cz); corner(i + 1, j + 1, cx, cz)
    } else {
      corner(i, j, cx, cz); corner(i + 1, j + 1, cx, cz); corner(i + 1, j, cx, cz)
      corner(i, j, cx, cz); corner(i, j + 1, cx, cz); corner(i + 1, j + 1, cx, cz)
    }
  }
  return out
}

/** The floor of a house: just a flat square, the walls are shapes. */
export function roomMesh(room: Room): Float32Array {
  const size = ROOM * ROOM_CELL
  const color = rgb(FLOORS[room.floor] ?? FLOORS[0]!)
  const out: number[] = []
  for (let j = 0; j < ROOM; j++) for (let i = 0; i < ROOM; i++) {
    const c = (i + j) % 2 ? shade(color, 0.94) : color
    const x = i * ROOM_CELL
    const z = j * ROOM_CELL
    const s = ROOM_CELL
    for (const [px, pz] of [[x, z], [x, z + s], [x + s, z], [x + s, z], [x, z + s], [x + s, z + s]] as const) out.push(px, 0, pz, 0, 1, 0, ...c)
  }
  // A doormat's worth of floor outside the door, so the way out is plain.
  void size
  return new Float32Array(out)
}

// ── People and animals ───────────────────────────────────────────────────────

type Put = (shape: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, color: Rgb, pitch?: number, roll?: number, glow?: number, yaw?: number, mat?: number) => void
function parts(scene: Scene, x: number, y: number, z: number, face: number, tilt = 0): Put {
  return (shape, ox, oy, oz, sx, sy, sz, color, pitch = 0, roll = 0, glow = 0, yaw = 0, mat = MAT.cloth) => {
    const [px, py, pz] = turnPoint(ox, oy, oz, face, tilt)
    scene.add(shape, x + px, y + py, z + pz, sx, sy, sz, color, face + yaw, tilt + pitch, roll, 1, glow, mat)
  }
}

export type Pose = { walk: number; speed: number; act?: string; actT?: number; tool?: string; emote?: string; sit?: boolean; time: number }

const lighter = (c: Rgb, by = 0.3): Rgb => mix(c, [1, 1, 1], by)

/** A round animal about a metre tall: big head, short body, little limbs, the ears and face of its kind. */
export function animal(scene: Scene, x: number, y: number, z: number, face: number, looks: Looks, pose: Pose) {
  const fur = rgb(looks.fur)
  const shirt = rgb(looks.shirt)
  const sp: Species = looks.sp
  const moving = pose.speed > 0.2
  const phase = pose.walk * 3.1
  const stride = Math.min(1, pose.speed / 3)
  const bounce = moving ? Math.abs(Math.sin(phase)) * 0.06 * (0.5 + stride) : Math.sin(pose.time * 2) * 0.012
  const dance = pose.emote === 'dance' ? Math.sin(pose.time * 9) : 0
  const sit = pose.sit ? -0.22 : 0
  const put = parts(scene, x, y + bounce + sit, z, face + dance * 0.4, moving ? stride * 0.08 : 0)
  // Legs.
  for (const side of [-1, 1]) {
    const swing = moving ? Math.sin(phase + (side > 0 ? Math.PI : 0)) * 0.7 * stride : pose.sit ? -1.4 : 0
    const fy = 0.17 - (1 - Math.cos(swing)) * 0.05
    put(CAPSULE, side * 0.11, fy, -Math.sin(swing) * 0.1 + (pose.sit ? 0.1 : 0), 0.13, 0.26, 0.13, fur, swing, 0, 0, 0, MAT.skin)
    put(BALL, side * 0.11, 0.04 + (pose.sit ? 0.08 : 0), 0.03 - Math.sin(swing) * 0.18 + (pose.sit ? 0.18 : 0), 0.15, 0.09, 0.2, sp === 'duck' ? rgb('#f8a020') : shade(fur, 0.85), 0, 0, 0, 0, MAT.skin)
  }
  // Body and shirt.
  put(BALL, 0, 0.42, 0, 0.46, 0.44, 0.38, shirt)
  put(BALL, 0, 0.3, 0, 0.42, 0.24, 0.35, shade(shirt, 0.85))
  // Arms: swinging, or held up for a tool or a wave.
  const act = pose.act ?? ''
  const t = pose.actT ?? 0
  for (const side of [-1, 1]) {
    let swing = moving ? Math.sin(phase + (side > 0 ? 0 : Math.PI)) * 0.8 * stride : 0
    let out = 0.25
    if (side > 0 && (act === 'net' || act === 'dig' || act === 'hit')) swing = -2.4 + (1 - t / 0.45) * 3
    if (side > 0 && act === 'cast') swing = -1.2
    if (act === 'shake' || act === 'pick' || act === 'plant') swing = -1.3 + Math.sin(pose.time * 30) * 0.2
    if (pose.emote === 'wave' && side > 0) {
      swing = -2.8
      out = 0.6 + Math.sin(pose.time * 12) * 0.35
    }
    if (pose.emote === 'happy' || pose.emote === 'surprise') {
      swing = -2.6
      out = 0.5
    }
    if (pose.emote === 'dance') {
      swing = -2 + Math.sin(pose.time * 9 + side) * 0.8
      out = 0.7
    }
    const sx = side * (0.24 + Math.sin(out) * 0.08)
    const ax = sx + side * Math.sin(out) * 0.06
    put(CAPSULE, ax, 0.48 - Math.cos(swing) * 0.1, -Math.sin(swing) * 0.1, 0.11, 0.26, 0.11, fur, swing, side * out, 0, 0, MAT.skin)
  }
  // The tool in hand.
  if (pose.tool && pose.tool !== 'hand' && !pose.emote && !pose.sit) {
    const swing = act === 'net' || act === 'dig' || act === 'hit' ? -2.4 + (1 - t / 0.45) * 3 : act === 'cast' ? -1.2 : -0.4
    const [hx, hy, hz] = [0.3, 0.48 - Math.cos(swing) * 0.2, -Math.sin(swing) * 0.2]
    if (pose.tool === 'net') {
      put(CAPSULE, hx, hy + Math.cos(swing) * 0.4, hz + Math.sin(swing) * 0.4, 0.04, 0.9, 0.04, C.wood, swing, 0, 0, 0, MAT.wood)
      put(POST, hx, hy + Math.cos(swing) * 0.9, hz + Math.sin(swing) * 0.9, 0.4, 0.04, 0.4, C.white, swing, 0, 0, 0, MAT.cloth)
    } else if (pose.tool === 'rod') {
      put(CAPSULE, hx, hy + Math.cos(swing) * 0.6, hz + Math.sin(swing) * 0.6, 0.035, 1.3, 0.035, C.wood, swing, 0, 0, 0, MAT.wood)
    } else if (pose.tool === 'shovel') {
      put(CAPSULE, hx, hy + Math.cos(swing) * 0.35, hz + Math.sin(swing) * 0.35, 0.04, 0.75, 0.04, C.wood, swing, 0, 0, 0, MAT.wood)
      put(BOX, hx, hy + Math.cos(swing) * 0.75, hz + Math.sin(swing) * 0.75, 0.2, 0.24, 0.04, rgb('#b8c0c8'), swing, 0, 0, 0, MAT.metal)
    }
  }
  // Head.
  const head = 0.92 + (pose.emote === 'sleepy' ? -0.03 : 0)
  const nod = pose.emote === 'sad' ? 0.3 : pose.emote === 'sleepy' ? 0.2 + Math.sin(pose.time * 2) * 0.1 : 0
  const hp = (shape: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, color: Rgb, pitch = 0, roll = 0, glow = 0, mat: number = MAT.skin) => {
    // Parts of the head tip with a nod about its middle.
    const [a, b, c] = turnPoint(ox, oy - head, oz, 0, nod)
    put(shape, a, head + b, c, sx, sy, sz, color, pitch + nod, roll, glow, 0, mat)
  }
  const woolly = sp === 'sheep'
  hp(BALL, 0, head, 0, 0.64, 0.58, 0.58, woolly ? rgb('#f0e8dc') : fur)
  if (woolly) for (let k = 0; k < 7; k++) hp(BALL, Math.cos(k * 0.9) * 0.27, head + 0.18 + Math.sin(k * 2.1) * 0.06, Math.sin(k * 0.9) * 0.2 - 0.05, 0.24, 0.22, 0.24, C.white)
  const faceColor = woolly ? rgb('#e8c8a8') : fur
  // Muzzle, nose, eyes, cheeks.
  if (sp === 'duck') {
    hp(BALL, 0, head - 0.06, 0.29, 0.26, 0.08, 0.2, rgb('#f8a020'))
    hp(BALL, 0, head - 0.1, 0.27, 0.22, 0.05, 0.16, rgb('#e88a18'))
  } else if (sp === 'frog') {
    hp(BOX, 0, head - 0.1, 0.285, 0.3, 0.02, 0.02, C.dark, 0, 0, 0, MAT.plain)
  } else {
    hp(BALL, 0, head - 0.08, 0.24, 0.26, 0.18, 0.16, lighter(faceColor, 0.45))
    hp(BALL, 0, head - 0.04, 0.32, 0.08, 0.06, 0.06, sp === 'bunny' || sp === 'mouse' ? rgb('#f88a9a') : C.dark, 0, 0, 0, MAT.plain)
  }
  const blink = Math.sin(pose.time * 1.3 + x) > 0.985 || pose.emote === 'sleepy' || pose.emote === 'happy'
  const eyeY = sp === 'frog' ? head + 0.26 : head + 0.04
  for (const side of [-1, 1]) {
    if (sp === 'frog') hp(BALL, side * 0.15, head + 0.24, 0.12, 0.2, 0.2, 0.2, C.white)
    if (blink) hp(BOX, side * 0.12, eyeY, sp === 'frog' ? 0.21 : 0.27, 0.09, 0.02, 0.02, C.dark, 0, 0, 0, MAT.plain)
    else {
      hp(BALL, side * 0.12, eyeY, sp === 'frog' ? 0.2 : 0.255, 0.085, 0.11, 0.06, C.dark, 0, 0, 0, MAT.plain)
      hp(BALL, side * 0.11, eyeY + 0.03, sp === 'frog' ? 0.225 : 0.28, 0.03, 0.03, 0.02, C.white, 0, 0, 0.6, MAT.plain)
    }
    if (sp !== 'frog') hp(BALL, side * 0.2, head - 0.06, 0.22, 0.09, 0.05, 0.03, C.cheek, 0, 0, 0.2, MAT.plain)
  }
  // Ears of the kind.
  for (const side of [-1, 1]) {
    switch (sp) {
      case 'cat':
      case 'fox':
        hp(PYRAMID, side * 0.17, head + 0.3, -0.02, sp === 'fox' ? 0.2 : 0.16, sp === 'fox' ? 0.26 : 0.2, 0.1, fur, 0, side * -0.25)
        hp(PYRAMID, side * 0.17, head + 0.29, 0.015, 0.1, 0.14, 0.04, rgb('#f8b0b8'), 0, side * -0.25)
        break
      case 'bunny':
        hp(CAPSULE, side * 0.11, head + 0.42, -0.04, 0.12, 0.42, 0.07, fur, -0.1, side * -0.15)
        hp(CAPSULE, side * 0.11, head + 0.42, -0.005, 0.06, 0.32, 0.02, rgb('#f8b8c8'), -0.1, side * -0.15)
        break
      case 'pup':
        hp(CAPSULE, side * 0.3, head + 0.02, -0.02, 0.12, 0.3, 0.08, shade(fur, 0.75), 0, side * 0.35)
        break
      case 'bear':
        hp(BALL, side * 0.22, head + 0.26, -0.02, 0.16, 0.16, 0.08, fur)
        hp(BALL, side * 0.22, head + 0.26, 0.01, 0.08, 0.08, 0.04, shade(fur, 0.7))
        break
      case 'koala':
        hp(BALL, side * 0.3, head + 0.18, -0.02, 0.28, 0.26, 0.1, fur)
        hp(BALL, side * 0.3, head + 0.18, 0.02, 0.16, 0.14, 0.04, C.white)
        break
      case 'mouse':
        hp(BALL, side * 0.25, head + 0.25, -0.03, 0.26, 0.26, 0.05, fur)
        hp(BALL, side * 0.25, head + 0.25, -0.005, 0.16, 0.16, 0.02, rgb('#f8b8c8'))
        break
      case 'sheep':
        hp(BALL, side * 0.3, head + 0.02, 0, 0.16, 0.08, 0.1, rgb('#e8c8a8'), 0, side * 0.4)
        hp(POST, side * 0.24, head + 0.16, -0.05, 0.12, 0.12, 0.12, rgb('#c8a070'), 0, 1.5, 0, MAT.wood)
        break
      case 'duck':
        if (side > 0) hp(BALL, 0, head + 0.32, -0.04, 0.08, 0.12, 0.06, fur)
        break
    }
  }
  // Tails.
  if (sp === 'fox') {
    put(CAPSULE, 0, 0.32, -0.32, 0.2, 0.5, 0.2, fur, -0.9 + Math.sin(pose.time * 3) * 0.15)
    put(BALL, 0, 0.5, -0.5, 0.16, 0.16, 0.16, C.white)
  } else if (sp === 'cat' || sp === 'mouse') put(CAPSULE, 0, 0.36, -0.28, 0.06, 0.42, 0.06, fur, -0.6 + Math.sin(pose.time * 3) * 0.3)
  else if (sp === 'bunny' || sp === 'sheep' || sp === 'bear' || sp === 'koala') put(BALL, 0, 0.3, -0.2, 0.13, 0.13, 0.13, sp === 'bunny' ? C.white : fur)
  else if (sp === 'pup') put(CAPSULE, 0, 0.38, -0.24, 0.07, 0.24, 0.07, fur, -0.9 + Math.sin(pose.time * 10) * 0.4)
  else if (sp === 'duck') put(PYRAMID, 0, 0.32, -0.24, 0.16, 0.14, 0.1, fur, -1.2)
}

/** A soft round shadow under something. */
export function shadow(see: Scene, x: number, y: number, z: number, r: number) {
  see.add(POST, x, y + 0.04, z, r * 2, 0.02, r * 2, C.shadow, 0, 0, 0, 0.18)
}

// ── Things on cells ──────────────────────────────────────────────────────────

function fruitTree(scene: Scene, x: number, g: number, z: number, h: number, fruit: Fruit | undefined, ripe: boolean, size = 1) {
  scene.add(POST, x, g + 0.9 * size, z, 0.42 * size, 1.8 * size, 0.42 * size, C.trunk, 0, 0, 0, 1, 0, MAT.bark)
  const greens = [C.leaf, C.leaf2, C.leaf3]
  const crown = fruit === 'cherry' ? rgb('#f8b8d0') : greens[Math.floor(h * 3)]!
  scene.add(BALL, x, g + 2.6 * size, z, 2.6 * size, 2.2 * size, 2.6 * size, crown, h * 6, 0, 0, 1, 0, MAT.leaf)
  scene.add(BALL, x + 0.6 * size, g + 2.2 * size, z + 0.4 * size, 1.6 * size, 1.4 * size, 1.6 * size, shade(crown, 0.93), h * 3, 0, 0, 1, 0, MAT.leaf)
  scene.add(BALL, x - 0.5 * size, g + 2.35 * size, z - 0.45 * size, 1.7 * size, 1.4 * size, 1.7 * size, lighter(crown, 0.08), h * 2, 0, 0, 1, 0, MAT.leaf)
  scene.add(BALL, x, g + 3.4 * size, z, 1.5 * size, 1.2 * size, 1.5 * size, lighter(crown, 0.12), h, 0, 0, 1, 0, MAT.leaf)
  if (fruit && ripe) {
    const color = rgb(FRUIT_COLOR[fruit])
    for (let k = 0; k < 3; k++) {
      const a = h * 6 + k * 2.1
      scene.add(BALL, x + Math.sin(a) * 1.15, g + 2.3 + (k % 2) * 0.5, z + Math.cos(a) * 1.15, 0.36, 0.36, 0.36, color, 0, 0, 0, 1, 0, MAT.skin)
    }
  }
}

function cedar(scene: Scene, x: number, g: number, z: number, h: number) {
  scene.add(POST, x, g + 0.6, z, 0.4, 1.2, 0.4, C.trunk, 0, 0, 0, 1, 0, MAT.bark)
  for (let k = 0; k < 3; k++) scene.add(CONE, x, g + 1.5 + k * 1.05, z, 2.6 - k * 0.7, 1.7, 2.6 - k * 0.7, k % 2 ? C.cedar : shade(C.cedar, 1.1), h * 5 + k, 0, 0, 1, 0, MAT.leaf)
}

function palm(scene: Scene, x: number, g: number, z: number, h: number, ripe: boolean) {
  const lean = 0.25 + h * 0.2
  const dir = h * 6.28
  let px = x
  let py = g
  let pz = z
  for (let k = 0; k < 5; k++) {
    const a = lean * (k / 5)
    scene.add(POST, px, py + 0.4, pz, 0.36 - k * 0.03, 0.85, 0.36 - k * 0.03, k % 2 ? C.trunk : shade(C.trunk, 1.12), dir, a, 0, 1, 0, MAT.bark)
    px += Math.sin(dir) * Math.sin(a) * 0.8
    pz += Math.cos(dir) * Math.sin(a) * 0.8
    py += Math.cos(a) * 0.8
  }
  for (let k = 0; k < 7; k++) {
    const a = k * 0.9 + h
    scene.add(CAPSULE, px + Math.sin(a) * 0.8, py + 0.1, pz + Math.cos(a) * 0.8, 0.5, 1.9, 0.1, C.palm, a, 1.15, 0, 1, 0, MAT.leaf)
  }
  if (ripe) for (let k = 0; k < 3; k++) scene.add(BALL, px + Math.sin(k * 2.1) * 0.25, py - 0.15, pz + Math.cos(k * 2.1) * 0.25, 0.3, 0.32, 0.3, rgb(FRUIT_COLOR.coconut))
}

function flower(scene: Scene, x: number, g: number, z: number, c: number, h: number) {
  const color = rgb(FLOWER_COLORS[c] ?? FLOWER_COLORS[0]!)
  for (let k = 0; k < 3; k++) {
    const fx = x + Math.sin(k * 2.1 + h * 4) * 0.35
    const fz = z + Math.cos(k * 2.1 + h * 4) * 0.35
    const tall = 0.35 + hash(k, h) * 0.15
    scene.add(POST, fx, g + tall / 2, fz, 0.04, tall, 0.04, C.leaf2, 0, 0, 0, 1, 0, MAT.leaf)
    scene.add(BALL, fx + 0.06, g + tall * 0.5, fz, 0.14, 0.04, 0.08, C.leaf3, 0.4, 0, 0, 1, 0, MAT.leaf)
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2 + h
      scene.add(BALL, fx + Math.sin(a) * 0.08, g + tall, fz + Math.cos(a) * 0.08, 0.12, 0.05, 0.12, color, a, 0, 0, 1, 0, MAT.cloth)
    }
    scene.add(BALL, fx, g + tall + 0.02, fz, 0.07, 0.05, 0.07, c === 1 ? rgb('#f8f8f8') : rgb('#f8d040'))
  }
}

/** One thing standing on cell [i], [j]. */
function thing(scene: Scene, island: Island, i: number, j: number, obj: Obj, now: number, w?: World) {
  const x = (i + 0.5) * CELL
  const z = (j + 0.5) * CELL
  const g = heightAt(island, x, z)
  const h = hash(i, j)
  switch (obj.t) {
    case 'tree':
      if (obj.f === 'cedar') cedar(scene, x, g, z, h)
      else if (obj.f === 'palm') palm(scene, x, g, z, h, !obj.at || obj.at < now)
      else fruitTree(scene, x, g, z, h, obj.f === 'oak' ? undefined : obj.f, !obj.at || obj.at < now, obj.f === 'oak' ? 1.1 : 1)
      break
    case 'sapling':
      scene.add(POST, x, g + 0.3, z, 0.08, 0.6, 0.08, C.trunk, 0, 0, 0, 1, 0, MAT.bark)
      scene.add(BALL, x + 0.12, g + 0.6, z, 0.28, 0.12, 0.18, C.leaf3, 0.3, 0, 0, 1, 0, MAT.leaf)
      scene.add(BALL, x - 0.12, g + 0.5, z, 0.26, 0.12, 0.16, C.leaf, -0.3, 0, 0, 1, 0, MAT.leaf)
      scene.add(BALL, x, g + 0.03, z, 0.6, 0.12, 0.6, C.dirt, 0, 0, 0, 1, 0, MAT.ground)
      break
    case 'flower':
      flower(scene, x, g, z, obj.c, h)
      break
    case 'bulb':
      scene.add(BALL, x, g + 0.04, z, 0.6, 0.14, 0.6, C.dirt, 0, 0, 0, 1, 0, MAT.ground)
      scene.add(CONE, x, g + 0.18, z, 0.1, 0.25, 0.1, C.leaf3, 0, 0, 0, 1, 0, MAT.leaf)
      break
    case 'weed':
      for (let k = 0; k < 3; k++) scene.add(BLADES, x + Math.sin(k * 2 + h * 5) * 0.4, g + 0.2, z + Math.cos(k * 2 + h * 5) * 0.4, 0.6, 0.45, 0.6, k % 2 ? rgb('#5a9a3a') : rgb('#6aaa40'), k + h)
      break
    case 'rock':
      scene.add(BALL, x, g + 0.5, z, 1.5, 1.1, 1.3, C.rock, h * 4, 0.1, 0, 1, 0, MAT.stone)
      scene.add(BALL, x + 0.3, g + 0.85, z - 0.1, 0.7, 0.5, 0.6, lighter(C.rock, 0.1), h * 3, 0, 0, 1, 0, MAT.stone)
      break
    case 'shell':
      scene.add(BALL, x + (h - 0.5), g + 0.07, z + (hash(j, i) - 0.5), 0.3, 0.12, 0.24, rgb('#f8c8c0'), h * 6, 0, 0, 1, 0, MAT.skin)
      scene.add(CONE, x + (h - 0.5), g + 0.12, z + (hash(j, i) - 0.5) - 0.05, 0.12, 0.12, 0.12, rgb('#f8a8a0'), h * 6, -1.2)
      break
    case 'crack':
      // Only the owner sees where fossils lie.
      if (w && w.mode !== 'home') break
      scene.add(BOX, x, g + 0.03, z, 0.9, 0.02, 0.12, rgb('#6a4a2a'), 0.785, 0, 0, 1, 0, MAT.plain)
      scene.add(BOX, x, g + 0.03, z, 0.9, 0.02, 0.12, rgb('#6a4a2a'), -0.785, 0, 0, 1, 0, MAT.plain)
      break
    case 'hole':
      scene.add(POST, x, g + 0.02, z, 1.1, 0.04, 1.1, rgb('#4a3020'), 0, 0, 0, 1, 0, MAT.plain)
      scene.add(BALL, x + 0.7, g + 0.08, z + 0.4, 0.6, 0.2, 0.5, C.dirt, 0, 0, 0, 1, 0, MAT.ground)
      break
    case 'f':
      furnitureAt(scene, obj.id, x, g, z, (obj.r * Math.PI) / 2, now)
      break
  }
}

/** A piece of furniture standing at [x], [y], [z], facing [face]. */
export function furnitureAt(scene: Scene, id: string, x: number, y: number, z: number, face: number, now = 0, scale = 1) {
  const put = parts(scene, x, y, z, face)
  const s = scale
  const wood = C.wood
  switch (id) {
    case 'chair':
      put(BOX, 0, 0.42 * s, 0, 0.6 * s, 0.08 * s, 0.6 * s, rgb('#c8905a'), 0, 0, 0, 0, MAT.wood)
      put(BOX, 0, 0.75 * s, -0.26 * s, 0.6 * s, 0.6 * s, 0.08 * s, rgb('#c8905a'), 0, 0, 0, 0, MAT.wood)
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) put(POST, a * 0.25 * s, 0.2 * s, b * 0.25 * s, 0.07 * s, 0.4 * s, 0.07 * s, shade(wood, 0.8), 0, 0, 0, 0, MAT.wood)
      put(BOX, 0, 0.5 * s, 0, 0.52 * s, 0.06 * s, 0.52 * s, rgb('#f06a6a'), 0, 0, 0, 0, MAT.cloth)
      break
    case 'stool':
      put(POST, 0, 0.42 * s, 0, 0.5 * s, 0.1 * s, 0.5 * s, rgb('#e8c05a'), 0, 0, 0, 0, MAT.wood)
      put(POST, 0, 0.2 * s, 0, 0.1 * s, 0.4 * s, 0.1 * s, shade(wood, 0.8), 0, 0, 0, 0, MAT.wood)
      break
    case 'table':
      put(POST, 0, 0.72 * s, 0, 1.3 * s, 0.08 * s, 1.3 * s, rgb('#b8804a'), 0, 0, 0, 0, MAT.wood)
      put(POST, 0, 0.36 * s, 0, 0.14 * s, 0.72 * s, 0.14 * s, shade(wood, 0.8), 0, 0, 0, 0, MAT.wood)
      put(POST, 0, 0.78 * s, 0, 0.2 * s, 0.06 * s, 0.2 * s, rgb('#f8f8f8'), 0, 0, 0, 0, MAT.plain)
      break
    case 'bed':
      put(BOX, 0, 0.25 * s, 0, 1.2 * s, 0.4 * s, 1.9 * s, rgb('#a87048'), 0, 0, 0, 0, MAT.wood)
      put(BOX, 0, 0.5 * s, 0.1 * s, 1.1 * s, 0.18 * s, 1.6 * s, rgb('#f4b8c8'), 0, 0, 0, 0, MAT.cloth)
      put(BALL, 0, 0.62 * s, -0.65 * s, 0.8 * s, 0.2 * s, 0.4 * s, rgb('#ffffff'), 0, 0, 0, 0, MAT.cloth)
      put(BOX, 0, 0.7 * s, -0.92 * s, 1.2 * s, 0.9 * s, 0.1 * s, rgb('#a87048'), 0, 0, 0, 0, MAT.wood)
      break
    case 'lamp':
      put(POST, 0, 0.05 * s, 0, 0.4 * s, 0.1 * s, 0.4 * s, rgb('#8a6a4a'), 0, 0, 0, 0, MAT.wood)
      put(POST, 0, 0.6 * s, 0, 0.06 * s, 1.1 * s, 0.06 * s, rgb('#8a6a4a'), 0, 0, 0, 0, MAT.metal)
      put(CONE, 0, 1.25 * s, 0, 0.55 * s, 0.4 * s, 0.55 * s, rgb('#f8e8a8'), 0, 0, 0.8, 0, MAT.cloth)
      break
    case 'plant':
      put(POST, 0, 0.22 * s, 0, 0.45 * s, 0.44 * s, 0.45 * s, rgb('#d8784a'), 0, 0, 0, 0, MAT.brick)
      for (let k = 0; k < 5; k++) put(BALL, Math.sin(k * 1.3) * 0.15 * s, (0.6 + k * 0.08) * s, Math.cos(k * 1.3) * 0.15 * s, 0.3 * s, 0.4 * s, 0.14 * s, k % 2 ? C.leaf : C.leaf3, 0.4, 0, 0, k * 1.3, MAT.leaf)
      break
    case 'shelf':
      put(BOX, 0, 0.9 * s, -0.25 * s, 1.4 * s, 1.8 * s, 0.4 * s, rgb('#9a6a3a'), 0, 0, 0, 0, MAT.wood)
      for (let k = 0; k < 3; k++) for (let b = 0; b < 6; b++) put(BOX, (-0.55 + b * 0.22) * s, (0.4 + k * 0.55) * s, -0.1 * s, 0.14 * s, 0.38 * s, 0.25 * s, rgb(['#d85a5a', '#5a8ad8', '#e8c05a', '#6ab86a', '#a86ad8', '#f8f0e0'][(b + k * 2) % 6]!), 0, 0, 0, 0, MAT.cloth)
      break
    case 'rug':
      put(POST, 0, 0.02 * s, 0, 1.9 * s, 0.02 * s, 1.5 * s, rgb('#d86a5a'), 0, 0, 0, 0, MAT.cloth)
      put(POST, 0, 0.03 * s, 0, 1.4 * s, 0.02 * s, 1.0 * s, rgb('#f8d8a0'), 0, 0, 0, 0, MAT.cloth)
      break
    case 'sofa':
      put(BOX, 0, 0.3 * s, 0, 1.8 * s, 0.4 * s, 0.8 * s, rgb('#6a9ad8'), 0, 0, 0, 0, MAT.cloth)
      put(BOX, 0, 0.7 * s, -0.32 * s, 1.8 * s, 0.6 * s, 0.2 * s, rgb('#5a8ac8'), 0, 0, 0, 0, MAT.cloth)
      for (const side of [-1, 1]) put(BOX, side * 0.85 * s, 0.55 * s, 0, 0.2 * s, 0.4 * s, 0.8 * s, rgb('#5a8ac8'), 0, 0, 0, 0, MAT.cloth)
      break
    case 'clock':
      put(BOX, 0, 0.9 * s, -0.2 * s, 0.6 * s, 1.8 * s, 0.4 * s, rgb('#a8784a'), 0, 0, 0, 0, MAT.wood)
      put(POST, 0, 1.4 * s, 0.01 * s, 0.4 * s, 0.03 * s, 0.4 * s, rgb('#f8f0d8'), Math.PI / 2, 0, 0, 0, MAT.plain)
      put(BOX, 0, 1.45 * s, 0.03 * s, 0.03 * s, 0.14 * s, 0.02 * s, C.dark, 0, (now / 1000) % 6.28, 0, 0, MAT.plain)
      put(BOX, Math.sin((now / 600) % 6.28) * 0.12 * s, 0.6 * s, 0.01 * s, 0.1 * s, 0.1 * s, 0.03 * s, rgb('#e8c05a'), 0, 0, 0, 0, MAT.metal)
      break
    case 'bench':
      put(BOX, 0, 0.45 * s, 0, 1.8 * s, 0.08 * s, 0.55 * s, rgb('#a87048'), 0, 0, 0, 0, MAT.wood)
      put(BOX, 0, 0.8 * s, -0.25 * s, 1.8 * s, 0.35 * s, 0.06 * s, rgb('#a87048'), -0.2, 0, 0, 0, MAT.wood)
      for (const side of [-1, 1]) put(BOX, side * 0.8 * s, 0.22 * s, 0, 0.08 * s, 0.45 * s, 0.5 * s, rgb('#3a3a44'), 0, 0, 0, 0, MAT.metal)
      break
    case 'lantern':
      put(POST, 0, 1.2 * s, 0, 0.12 * s, 2.4 * s, 0.12 * s, rgb('#3a3a44'), 0, 0, 0, 0, MAT.metal)
      put(BOX, 0, 2.45 * s, 0, 0.36 * s, 0.4 * s, 0.36 * s, rgb('#ffe8a0'), 0, 0, 0.9, 0, MAT.plain)
      put(PYRAMID, 0, 2.75 * s, 0, 0.5 * s, 0.25 * s, 0.5 * s, rgb('#3a3a44'), 0, 0, 0, 0, MAT.metal)
      break
    case 'parasol':
      put(POST, 0, 0.36 * s, 0, 0.9 * s, 0.06 * s, 0.9 * s, rgb('#f8f8f8'), 0, 0, 0, 0, MAT.wood)
      put(POST, 0, 1.1 * s, 0, 0.06 * s, 2.2 * s, 0.06 * s, rgb('#f8f8f8'), 0, 0, 0, 0, MAT.metal)
      for (let k = 0; k < 8; k++) put(CONE, 0, 2.2 * s, 0, 2.4 * s, 0.5 * s, 2.4 * s, k % 2 ? rgb('#f86a6a') : rgb('#ffffff'), 0, 0, 0, (k * Math.PI) / 8, MAT.cloth)
      break
    case 'birdhouse':
      put(POST, 0, 0.7 * s, 0, 0.1 * s, 1.4 * s, 0.1 * s, C.wood, 0, 0, 0, 0, MAT.wood)
      put(BOX, 0, 1.55 * s, 0, 0.45 * s, 0.4 * s, 0.4 * s, rgb('#e8d0a0'), 0, 0, 0, 0, MAT.wood)
      put(WEDGE, 0.13 * s, 1.85 * s, 0, 0.28 * s, 0.22 * s, 0.5 * s, rgb('#d85a4a'), 0, 0, 0, Math.PI / 2, MAT.roof)
      put(WEDGE, -0.13 * s, 1.85 * s, 0, 0.28 * s, 0.22 * s, 0.5 * s, rgb('#d85a4a'), 0, 0, 0, -Math.PI / 2, MAT.roof)
      put(POST, 0, 1.56 * s, 0.2 * s, 0.14 * s, 0.02 * s, 0.14 * s, C.dark, Math.PI / 2, 0, 0, 0, MAT.plain)
      break
    case 'musicbox':
      put(BOX, 0, 0.5 * s, 0, 0.7 * s, 0.4 * s, 0.5 * s, rgb('#d8a8e8'), 0, 0, 0, 0, MAT.wood)
      put(BOX, 0, 0.75 * s, -0.22 * s, 0.7 * s, 0.4 * s, 0.05 * s, rgb('#c898d8'), -0.6, 0, 0, 0, MAT.wood)
      put(POST, 0, 0.75 * s, 0, 0.12 * s, 0.1 * s, 0.12 * s, rgb('#f8d040'), 0, 0, 0.3, (now / 300) % 6.28, MAT.metal)
      put(BOX, 0, 0.15 * s, 0, 0.6 * s, 0.3 * s, 0.4 * s, rgb('#8a5a3a'), 0, 0, 0, 0, MAT.wood)
      break
    case 'tank':
      put(BOX, 0, 0.35 * s, 0, 1.2 * s, 0.7 * s, 0.6 * s, rgb('#4a4a54'), 0, 0, 0, 0, MAT.wood)
      put(BOX, 0, 1.0 * s, 0, 1.15 * s, 0.6 * s, 0.55 * s, rgb('#8ad8f8'), 0, 0, 0.35, 0, MAT.water)
      put(BALL, Math.sin(now / 900) * 0.35 * s, 1.0 * s, 0, 0.2 * s, 0.12 * s, 0.06 * s, rgb('#f8901a'), 0, 0, 0, Math.cos(now / 900) > 0 ? 0 : Math.PI, MAT.skin)
      break
    case 'snowman':
      put(BALL, 0, 0.4 * s, 0, 0.8 * s, 0.8 * s, 0.8 * s, C.white, 0, 0, 0.1, 0, MAT.plain)
      put(BALL, 0, 1.0 * s, 0, 0.55 * s, 0.55 * s, 0.55 * s, C.white, 0, 0, 0.1, 0, MAT.plain)
      put(CONE, 0, 1.0 * s, 0.32 * s, 0.08 * s, 0.25 * s, 0.08 * s, rgb('#f8901a'), Math.PI / 2, 0, 0, 0, MAT.plain)
      for (const side of [-1, 1]) put(BALL, side * 0.1 * s, 1.08 * s, 0.24 * s, 0.06 * s, 0.06 * s, 0.04 * s, C.dark, 0, 0, 0, 0, MAT.plain)
      put(POST, 0, 1.35 * s, 0, 0.45 * s, 0.25 * s, 0.45 * s, rgb('#d84a4a'), 0, 0, 0, 0, MAT.cloth)
      break
    case 'hammock':
      for (const side of [-1, 1]) put(POST, side * 1.1 * s, 0.7 * s, 0, 0.12 * s, 1.4 * s, 0.12 * s, C.trunk, 0, 0, 0, 0, MAT.bark)
      put(CAPSULE, 0, 0.55 * s, 0, 0.6 * s, 2 * s, 0.2 * s, rgb('#f8d870'), 0, 0, 0, Math.PI / 2, MAT.cloth)
      break
    case 'telescope':
      for (const a of [0, 2.1, 4.2]) put(CAPSULE, Math.sin(a) * 0.2 * s, 0.45 * s, Math.cos(a) * 0.2 * s, 0.05 * s, 0.95 * s, 0.05 * s, rgb('#8a6a4a'), 0.25, 0, 0, a, MAT.wood)
      put(CAPSULE, 0, 1.05 * s, 0.1 * s, 0.18 * s, 1.0 * s, 0.18 * s, rgb('#4a5a8a'), -1.0, 0, 0, 0, MAT.metal)
      break
    case 'pinwheel':
      put(POST, 0, 0.5 * s, 0, 0.05 * s, 1.0 * s, 0.05 * s, C.white, 0, 0, 0, 0, MAT.wood)
      for (let k = 0; k < 4; k++) put(WEDGE, 0, 1.0 * s, 0.03 * s, 0.25 * s, 0.25 * s, 0.03 * s, rgb(['#5ac8f8', '#f86a6a', '#f8d040', '#7ac86a'][k]!), 0, (now / 200 + (k * Math.PI) / 2) % 6.28, 0, 0, MAT.cloth)
      break
    default:
      put(BOX, 0, 0.3 * s, 0, 0.6 * s, 0.6 * s, 0.6 * s, rgb('#c8a878'), 0, 0, 0, 0, MAT.wood)
  }
}

// ── Buildings ────────────────────────────────────────────────────────────────

function house(scene: Scene, cx: number, g: number, cz: number, w: number, d: number, roof: Rgb, walls: Rgb, night: boolean) {
  scene.add(BOX, cx, g + 0.2, cz, w + 0.3, 0.4, d + 0.3, rgb('#c8b8a0'), 0, 0, 0, 1, 0, MAT.stone)
  scene.add(BOX, cx, g + 1.5, cz, w, 2.4, d, walls, 0, 0, 0, 1, 0, MAT.plain)
  // A round roof: a wedge each side, overhanging.
  scene.add(WEDGE, cx, g + 3.35, cz - d * 0.28, w + 0.6, 1.3, d * 0.58, roof, 0, 0, 0, 1, 0, MAT.roof)
  scene.add(WEDGE, cx, g + 3.35, cz + d * 0.28, w + 0.6, 1.3, d * 0.58, roof, Math.PI, 0, 0, 1, 0, MAT.roof)
  scene.add(CAPSULE, cx, g + 4.0, cz, 0.3, w + 0.7, 0.3, shade(roof, 0.85), 0, 0, Math.PI / 2, 1, 0, MAT.roof)
  scene.add(BOX, cx + w * 0.3, g + 4.1, cz - d * 0.15, 0.45, 1, 0.45, rgb('#c8a088'), 0, 0, 0, 1, 0, MAT.brick)
  // Door, windows, a step, a lamp by the door.
  const front = cz + d / 2
  scene.add(BOX, cx, g + 1.1, front + 0.03, 0.85, 1.6, 0.08, C.door, 0, 0, 0, 1, 0, MAT.wood)
  scene.add(BALL, cx + 0.28, g + 1.05, front + 0.09, 0.08, 0.08, 0.06, rgb('#f8d040'), 0, 0, 0, 1, 0, MAT.metal)
  for (const side of [-1, 1]) {
    scene.add(BOX, cx + side * w * 0.3, g + 1.75, front + 0.03, 0.7, 0.7, 0.06, night ? C.window : C.windowDay, 0, 0, 0, 1, night ? 1 : 0.15, MAT.plain)
    scene.add(BOX, cx + side * w * 0.3, g + 1.75, front + 0.05, 0.08, 0.72, 0.04, C.white, 0, 0, 0, 1, 0, MAT.wood)
    scene.add(BOX, cx + side * w * 0.3, g + 1.32, front + 0.12, 0.8, 0.12, 0.2, rgb('#a8683a'), 0, 0, 0, 1, 0, MAT.wood)
    for (let k = 0; k < 3; k++) scene.add(BALL, cx + side * w * 0.3 + (k - 1) * 0.25, g + 1.45, front + 0.13, 0.16, 0.14, 0.14, rgb(FLOWER_COLORS[(k + (side > 0 ? 2 : 0)) % 6]!))
  }
  scene.add(BOX, cx, g + 0.42, front + 0.4, 1.2, 0.12, 0.6, rgb('#d8c8b0'), 0, 0, 0, 1, 0, MAT.stone)
}

function building(scene: Scene, island: Island, b: Island['blds'][number], w: World, night: boolean) {
  const cx = (b.i + b.w / 2) * CELL
  const cz = (b.j + b.h / 2) * CELL
  const g = island.kind === 'plaza' ? GRASS + 0.05 : GRASS
  const wide = b.w * CELL - 0.5
  const deep = b.h * CELL - 0.5
  if (b.id === 'house') house(scene, cx, g, cz, wide, deep, rgb(w.mode === 'visit' ? w.host.looks.shirt : w.save.looks.shirt), C.wall, night)
  else if (b.id.startsWith('vh:')) {
    const id = b.id.slice(3)
    const colors: Record<string, [string, string]> = {
      juniper: ['#f48ac0', '#fff0f4'], biscuit: ['#5ab8d8', '#f8f0e0'], fennel: ['#5a9a4a', '#f8e8d0'], marlow: ['#a8683a', '#f0e0c8'], pippa: ['#6a8ae8', '#f0f4ff'],
      clover: ['#8ac87a', '#fffaf0'], tadley: ['#e8904a', '#f0f8e0'], nutmeg: ['#d84a4a', '#f8f0f0'], eucy: ['#9a7ad0', '#f4f0f8'], tabitha: ['#4a4a58', '#f8f0e0'],
    }
    const [roof, walls] = colors[id] ?? ['#c86a5a', '#f8f0e0']
    house(scene, cx, g, cz, wide * 0.9, deep * 0.9, rgb(roof), rgb(walls), night)
  } else if (b.id === 'shop' || b.id === 'stall' || b.id === 'cafe') {
    const walls = b.id === 'cafe' ? rgb('#f8e8d0') : rgb('#fff8e8')
    scene.add(BOX, cx, g + 1.4, cz - 0.2, wide, 2.8, deep - 0.4, walls, 0, 0, 0, 1, 0, MAT.plain)
    scene.add(WEDGE, cx, g + 3.3, cz - 0.2, wide + 0.4, 1.1, deep - 0.2, b.id === 'cafe' ? rgb('#8a5a3a') : rgb('#3a8a5a'), Math.PI, 0, 0, 1, 0, MAT.roof)
    // A striped awning over the counter.
    const stripes = Math.round(wide / 0.5)
    for (let k = 0; k < stripes; k++) scene.add(BOX, cx - wide / 2 + (k + 0.5) * (wide / stripes), g + 2.5, cz + deep / 2 - 0.1, wide / stripes, 0.06, 1.2, k % 2 ? C.white : b.id === 'cafe' ? rgb('#d8783a') : rgb('#5ab86a'), 0, -0.35, 0, 1, 0, MAT.cloth)
    scene.add(BOX, cx, g + 0.55, cz + deep / 2 - 0.25, wide - 0.4, 1.1, 0.5, rgb('#c8945a'), 0, 0, 0, 1, 0, MAT.wood)
    scene.add(BOX, cx, g + 1.7, cz + deep / 2 - 0.65, wide - 0.6, 1.1, 0.05, night ? C.window : rgb('#f8f0d8'), 0, 0, 0, 1, night ? 0.8 : 0.1, MAT.plain)
    // The sign: a clover for Burl's, a cup for the café.
    if (b.id === 'cafe') {
      scene.add(POST, cx, g + 3.9, cz + deep / 2 - 0.4, 0.5, 0.45, 0.5, C.white, 0, 0, 0, 1, 0, MAT.plain)
      scene.add(POST, cx, g + 3.9, cz + deep / 2 - 0.4, 0.4, 0.4, 0.4, rgb('#6a3a1a'), 0, 0, 0, 1, 0, MAT.plain)
    } else for (let k = 0; k < 4; k++) scene.add(BALL, cx + Math.sin((k * Math.PI) / 2) * 0.25, g + 3.9 + Math.cos((k * Math.PI) / 2) * 0.25, cz + deep / 2 - 0.3, 0.38, 0.38, 0.1, rgb('#4ab84a'), 0, 0, 0, 1, 0.1, MAT.plain)
    // Burl behind the counter.
    animal(scene, cx, g, cz + deep / 2 - 0.75, 0, b.id === 'cafe' ? { sp: 'duck', fur: '#f8f8f8', shirt: '#6a3a1a' } : { sp: 'bear', fur: '#6a6a70', shirt: '#3a6a4a' }, { walk: 0, speed: 0, time: w.time })
  } else if (b.id === 'board') {
    for (const side of [-1, 1]) scene.add(POST, cx + side * 0.7, g + 0.8, cz, 0.12, 1.6, 0.12, C.wood, 0, 0, 0, 1, 0, MAT.wood)
    scene.add(BOX, cx, g + 1.35, cz, 1.7, 1.0, 0.1, rgb('#b8844a'), 0, 0, 0, 1, 0, MAT.wood)
    for (let k = 0; k < 4; k++) scene.add(BOX, cx - 0.55 + k * 0.37, g + 1.35 + (k % 2) * 0.12 - 0.06, cz + 0.06, 0.3, 0.38, 0.02, rgb(['#fff8e0', '#f8e0e8', '#e0f0f8', '#f0f8e0'][k]!), 0, 0, (k - 1.5) * 0.08, 1, 0, MAT.plain)
    scene.add(WEDGE, cx, g + 2.0, cz, 2, 0.35, 0.5, rgb('#c85a4a'), 0, 0, 0, 1, 0, MAT.roof)
  } else if (b.id === 'dock') {
    const deck = GRASS + 0.1
    for (let k = 0; k < b.h; k++) {
      const z = (b.j + k + 0.5) * CELL
      for (let p = 0; p < 4; p++) scene.add(BOX, cx, deck, z - 0.75 + p * 0.5, b.w * CELL - 0.1, 0.12, 0.44, p % 2 ? C.plank : shade(C.plank, 0.92), 0, 0, 0, 1, 0, MAT.wood)
      for (const side of [-1, 1]) scene.add(POST, cx + side * (b.w * CELL / 2 - 0.1), deck - 0.6, z, 0.18, 1.6, 0.18, C.trunk, 0, 0, 0, 1, 0, MAT.bark)
    }
    // A little boat at the end, to sail to other villages.
    const end = (b.j + b.h) * CELL + 1.2
    scene.add(CAPSULE, cx, SEA + 0.15, end, 1.2, 3.2, 0.6, rgb('#f8f8f0'), 0, Math.PI / 2, 0, 1, 0, MAT.wood)
    scene.add(BOX, cx, SEA + 0.45, end, 1.0, 0.1, 2.4, rgb('#d86a4a'), 0, 0, 0, 1, 0, MAT.wood)
    scene.add(POST, cx, SEA + 1.6, end, 0.08, 2.4, 0.08, C.trunk, 0, 0, 0, 1, 0, MAT.wood)
    scene.add(WEDGE, cx + 0.3, SEA + 1.9, end, 0.05, 1.6, 1.2, C.white, Math.PI / 2, 0, 0, 1, 0, MAT.cloth)
  } else if (b.id === 'fountain') {
    scene.add(POST, cx, g + 0.3, cz, wide + 0.2, 0.6, deep + 0.2, rgb('#d8d0c0'), 0, 0, 0, 1, 0, MAT.stone)
    scene.add(POST, cx, g + 1.0, cz, 0.6, 1.6, 0.6, rgb('#d8d0c0'), 0, 0, 0, 1, 0, MAT.stone)
    scene.add(POST, cx, g + 1.8, cz, 2.2, 0.2, 2.2, rgb('#d8d0c0'), 0, 0, 0, 1, 0, MAT.stone)
  }
}

/** Everything that stands still until it changes: buildings, bridges, trees, flowers, rocks, furniture outside. */
export function fixedScene(w: World): Scene {
  const scene = new Scene(4096)
  const island = w.island
  const now = w.clock()
  const night = isNight(w)
  for (const b of island.blds) building(scene, island, b, w, night)
  island.cells.forEach((cell, k) => {
    const i = k % island.w
    const j = Math.floor(k / island.w)
    if (cell.k === 'bridge') {
      const x = (i + 0.5) * CELL
      const z = (j + 0.5) * CELL
      const deck = (cell.hi ?? GRASS) + 0.06
      scene.add(BOX, x, deck, z, CELL + 0.02, 0.14, CELL * 0.9, C.plank, 0, 0, 0, 1, 0, MAT.wood)
      for (const side of [-1, 1]) {
        scene.add(BOX, x, deck + 0.5, z + side * CELL * 0.42, CELL + 0.02, 0.1, 0.1, C.wood, 0, 0, 0, 1, 0, MAT.wood)
        scene.add(POST, x - CELL * 0.45, deck + 0.25, z + side * CELL * 0.42, 0.12, 0.6, 0.12, C.wood, 0, 0, 0, 1, 0, MAT.wood)
      }
    }
  })
  w.objs.forEach((obj, k) => obj && thing(scene, island, k % island.w, Math.floor(k / island.w), obj, now, w))
  // The plateau's waterfall rocks and the far hills of the sea.
  return scene
}

/** The inside of the house: walls, a window, the furniture. */
export function roomScene(w: World): Scene {
  const scene = new Scene(1024)
  const owner = w.mode === 'visit' ? w.host : w.save
  const size = ROOM * ROOM_CELL
  const wall = rgb(WALLS[owner.room.wall] ?? WALLS[0]!)
  scene.add(BOX, size / 2, 1.6, -0.1, size + 0.4, 3.2, 0.2, wall, 0, 0, 0, 1, 0, MAT.plain)
  scene.add(BOX, -0.1, 1.6, size / 2, 0.2, 3.2, size, shade(wall, 0.92), 0, 0, 0, 1, 0, MAT.plain)
  scene.add(BOX, size + 0.1, 1.6, size / 2, 0.2, 3.2, size, shade(wall, 0.92), 0, 0, 0, 1, 0, MAT.plain)
  scene.add(BOX, size / 2, 0.08, 0.02, size, 0.16, 0.06, rgb('#a87850'), 0, 0, 0, 1, 0, MAT.wood)
  scene.add(BOX, size / 2, 1.8, 0.02, 1.8, 1.2, 0.04, isNight(w) ? rgb('#2a3a6a') : C.windowDay, 0, 0, 0, 1, isNight(w) ? 0.3 : 0.6, MAT.plain)
  scene.add(BOX, size / 2, 1.8, 0.05, 0.08, 1.2, 0.04, C.white, 0, 0, 0, 1, 0, MAT.wood)
  scene.add(BOX, size / 2, 1.8, 0.05, 1.8, 0.08, 0.04, C.white, 0, 0, 0, 1, 0, MAT.wood)
  // The doormat by the way out.
  scene.add(POST, size / 2, 0.02, size - 0.4, 1.4, 0.02, 0.6, rgb('#8a9a5a'), 0, 0, 0, 1, 0, MAT.cloth)
  for (const [i, j, id, r] of owner.room.items) furnitureAt(scene, id, (i + 0.5) * ROOM_CELL, 0, (j + 0.5) * ROOM_CELL, (r * Math.PI) / 2, w.clock(), 0.95)
  return scene
}

// ── Each frame ───────────────────────────────────────────────────────────────

export type PeerView = { name: string; x: number; y: number; z: number; face: number; looks: Looks; pose: Pose; area: string; bob?: [number, number, number] }

const WATER_SPAN = 26

export function buildFrame(w: World, frame: Frame, peers: PeerView[], time: number) {
  const { solid, see } = frame
  solid.clear()
  see.clear()
  const me = w.me
  const room = w.area === 'room'
  if (!room) {
    // The sea all round, the rivers and the pond, rippling.
    see.add(BOX, w.island.w * CELL * 0.5, SEA - 0.05, w.island.h * CELL * 0.5, 900, 0.1, 900, C.sea, 0, 0, 0, 0.78, 0, MAT.water)
    const ci = Math.floor(me.x / CELL)
    const cj = Math.floor(me.z / CELL)
    for (let j = Math.max(0, cj - WATER_SPAN); j <= Math.min(w.island.h - 1, cj + WATER_SPAN); j++) {
      for (let i = Math.max(0, ci - WATER_SPAN); i <= Math.min(w.island.w - 1, ci + WATER_SPAN); i++) {
        const cell = w.island.cells[idx(w.island, i, j)]!
        if (cell.k !== 'river' && cell.k !== 'pond' && cell.k !== 'bridge') continue
        const top = surfaceOf(cell)!
        see.add(BOX, (i + 0.5) * CELL, top - 0.05, (j + 0.5) * CELL, CELL + 0.02, 0.1, CELL + 0.02, C.water, 0, 0, 0, 0.7, 0, MAT.water)
        // A waterfall where the river drops off the plateau.
        const below = cellAt(w.island, i, j + 1)
        if (below && isWater(below.k) && below.lv < cell.lv - 1) {
          const drop = top - (surfaceOf(below) ?? 0)
          for (let k = 0; k < 5; k++) {
            const t = (time * 1.6 + k / 5) % 1
            see.add(BOX, (i + 0.5) * CELL, top - t * drop, (j + 1) * CELL + 0.1 + t * 0.3, CELL, 0.6, 0.15, k % 2 ? C.foam : rgb('#a8e0f8'), 0, -0.1, 0, 0.7, 0.3, MAT.plain)
          }
          see.add(BOX, (i + 0.5) * CELL, top - drop / 2, (j + 1) * CELL + 0.05, CELL, drop, 0.1, rgb('#8ad0f0'), 0, 0, 0, 0.5, 0.2, MAT.water)
        }
      }
    }
    // Foam along the beach where the sea meets the sand.
    const foam = 0.5 + Math.sin(time * 1.3) * 0.5
    for (let j = Math.max(0, cj - WATER_SPAN); j <= Math.min(w.island.h - 1, cj + WATER_SPAN); j++) {
      for (let i = Math.max(0, ci - WATER_SPAN); i <= Math.min(w.island.w - 1, ci + WATER_SPAN); i++) {
        const cell = w.island.cells[idx(w.island, i, j)]!
        if (cell.k !== 'sea') continue
        const landSide = [[0, -1], [0, 1], [-1, 0], [1, 0]].find(([di, dj]) => cellAt(w.island, i + di!, j + dj!)?.k === 'sand')
        if (!landSide) continue
        const x = (i + 0.5 + landSide[0]! * (0.1 + foam * 0.15)) * CELL
        const z = (j + 0.5 + landSide[1]! * (0.1 + foam * 0.15)) * CELL
        see.add(POST, x, SEA + 0.01, z, CELL * 0.9, 0.02, CELL * 0.9, C.foam, 0, 0, 0, 0.35 + foam * 0.2, 0.3, MAT.plain)
      }
    }
  }
  // The player and the others here.
  animal(solid, me.x, me.y, me.z, me.face, w.save.looks, { walk: me.walk, speed: me.speed, act: me.act, actT: me.actT, tool: me.tool, emote: me.emote, sit: me.act === 'sit', time })
  shadow(see, me.x, me.y, me.z, 0.4)
  for (const peer of peers) {
    if (peer.area !== w.area) continue
    animal(solid, peer.x, peer.y, peer.z, peer.face, peer.looks, peer.pose)
    shadow(see, peer.x, peer.y, peer.z, 0.4)
    if (peer.bob) bobber(solid, see, peer.bob[0], peer.bob[1], peer.bob[2], 0)
  }
  if (!room) {
    for (const each of w.folk) {
      const y = standAt(w.island, each.x, each.z)
      animal(solid, each.x, y, each.z, each.face, each.looks, { walk: each.walk, speed: each.speed, time: time + each.home[0] })
      shadow(see, each.x, y, each.z, 0.4)
    }
    for (const bug of w.bugs) {
      const flap = Math.sin(time * 30 + bug.id) * 0.6
      const color = rgb(bug.kind.color)
      if (bug.kind.where === 'flower' || bug.kind.id === 'bluewing' || bug.kind.id === 'moth') {
        for (const side of [-1, 1]) solid.add(BALL, bug.x + side * 0.08, bug.y, bug.z, 0.18, 0.02, 0.14, color, time, 0, side * (0.4 + flap), 1, 0, MAT.cloth)
        solid.add(CAPSULE, bug.x, bug.y, bug.z, 0.03, 0.12, 0.03, C.dark, time, Math.PI / 2)
      } else if (bug.kind.id === 'firefly') {
        see.add(BALL, bug.x, bug.y, bug.z, 0.12, 0.12, 0.12, color, 0, 0, 0, 0.6 + Math.sin(time * 4 + bug.id) * 0.4, 1, MAT.plain)
      } else if (bug.kind.id === 'dragonfly') {
        solid.add(CAPSULE, bug.x, bug.y, bug.z, 0.04, 0.3, 0.04, color, time * 0.3 + bug.id, Math.PI / 2)
        for (const side of [-1, 1]) see.add(BOX, bug.x + side * 0.12, bug.y, bug.z, 0.22, 0.01, 0.06, rgb('#e0f8ff'), time * 0.3 + bug.id, 0, flap * 0.3, 0.5, 0.2, MAT.plain)
      } else {
        solid.add(BALL, bug.x, bug.y, bug.z, 0.14, 0.09, 0.18, color, bug.id, 0, 0, 1, 0, MAT.metal)
      }
    }
    for (const fish of w.fish) {
      const cell = cellAt(w.island, Math.floor(fish.x / CELL), Math.floor(fish.z / CELL))
      const top = surfaceOf(cell) ?? SEA
      const size = 0.25 + (fish.kind.size ?? 2) * 0.12
      see.add(BALL, fish.x, top - 0.12, fish.z, size * 0.55, 0.04, size, rgb('#1a2a3a'), fish.face, 0, 0, 0.45, 0, MAT.plain)
    }
    if (w.bobber) bobber(solid, see, w.bobber.x, w.bobber.y - w.bobber.dip, w.bobber.z, w.bobber.dip)
    // The line from the rod's tip to the bobber.
    if (w.bobber) {
      const tip: V3 = [me.x + Math.sin(me.face) * 1.0 + Math.cos(me.face) * 0.3, me.y + 1.6, me.z + Math.cos(me.face) * 1.0 - Math.sin(me.face) * 0.3]
      const b = w.bobber
      const dx = b.x - tip[0]
      const dy = b.y - tip[1]
      const dz = b.z - tip[2]
      const len = Math.hypot(dx, dy, dz)
      solid.add(CAPSULE, (tip[0] + b.x) / 2, (tip[1] + b.y) / 2, (tip[2] + b.z) / 2, 0.015, len, 0.015, C.white, Math.atan2(dx, dz), Math.atan2(Math.hypot(dx, dz), dy), 0, 1, 0.5, MAT.plain)
    }
  }
}

function bobber(solid: Scene, see: Scene, x: number, y: number, z: number, dip: number) {
  solid.add(BALL, x, y + 0.08, z, 0.2, 0.2, 0.2, rgb('#f84a4a'), 0, 0, 0, 1, 0.2, MAT.plain)
  solid.add(BALL, x, y + 0.16, z, 0.14, 0.1, 0.14, C.white, 0, 0, 0, 1, 0.2, MAT.plain)
  if (dip > 0.05) see.add(POST, x, y + 0.01, z, 0.6 + dip * 2, 0.02, 0.6 + dip * 2, C.foam, 0, 0, 0, 0.5, 0.3, MAT.plain)
}

/** The minimap's colour of each cell. */
export function mapColors(w: World): string[] {
  return w.island.cells.map((cell, k) => {
    if (w.island.bldAt[k]! >= 0) return w.island.blds[w.island.bldAt[k]!]!.id === 'dock' ? '#c8945a' : '#e8705a'
    const obj = w.objs[k]
    if (obj?.t === 'tree') return '#3a8a3a'
    switch (cell.k) {
      case 'sea': return '#48b0e0'
      case 'river': case 'pond': return '#6ad0f0'
      case 'bridge': return '#c8945a'
      case 'sand': return '#f4e2b0'
      case 'high': return '#62a848'
      case 'ramp': return '#a8c878'
      case 'paved': return '#e4d8c4'
      default: return '#7cc85a'
    }
  })
}

export { HIGH }
