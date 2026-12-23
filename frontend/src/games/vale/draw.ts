import { BALL, BOX, CONE, type Frame, type Look, POST, PYRAMID, rgb, type Rgb, Scene, shade, turnPoint } from '../poly/render'
import { type Foe, type World, roomAt, tileAt } from './logic'
import { isSolid, TILE } from './world'

/** Ember Vale in low-poly 3D. */

type V3 = [number, number, number]

const norm = (v: V3): V3 => {
  const l = Math.hypot(...v)
  return [v[0] / l, v[1] / l, v[2] / l]
}

export const LOOKS: Record<'vale' | 'hollow', Look> = {
  vale: { sun: norm([0.45, 0.8, 0.35]), sunColor: rgb('#fff0d0'), ambient: rgb('#8a9ab8'), fog: rgb('#cfe8f0'), sky: rgb('#6aa8e8'), fogNear: 40, fogFar: 140 },
  hollow: { sun: norm([0.3, 0.9, 0.2]), sunColor: rgb('#806040'), ambient: rgb('#5a4a50'), fog: rgb('#140c10'), sky: rgb('#0a0608'), fogNear: 14, fogFar: 52 },
}

const C = {
  grass: rgb('#6ab04a'),
  grass2: rgb('#5aa040'),
  path: rgb('#c8a878'),
  water: rgb('#3a8ad0'),
  trunk: rgb('#6a4a30'),
  leaf: rgb('#3a8a3a'),
  leaf2: rgb('#2a7a3a'),
  wall: rgb('#e8dcc0'),
  roof: rgb('#b04a3a'),
  wood: rgb('#8a6040'),
  rock: rgb('#8a8a90'),
  stone: rgb('#5a5058'),
  stone2: rgb('#4a4248'),
  brick: rgb('#6a5a5a'),
  root: rgb('#5a3a2a'),
  flame: rgb('#ffb040'),
  ember: rgb('#ff7a2a'),
}

const hash = (x: number, y: number) => {
  const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return v - Math.floor(v)
}

/** What never moves in an area: the ground, trees, houses, walls. */
export function fixedScene(w: World): Scene {
  const scene = new Scene(4096)
  const area = w.area
  const rows = area.rows
  const vale = area.id === 'vale'
  const houses = new Set<string>()
  for (let y = 0; y < area.h; y++) {
    for (let x = 0; x < area.w; x++) {
      const tile = rows[y]![x]!
      const cx = (x + 0.5) * TILE
      const cz = (y + 0.5) * TILE
      const h = hash(x, y)
      if (vale) {
        if (tile === '~') {
          scene.add(BOX, cx, -0.6, cz, TILE, 0.4, TILE, shade(C.water, 0.95 + h * 0.1), 0, 0, 0, 1, 0.15)
          continue
        }
        const ground = tile === '=' || tile === 'E' ? C.path : (x + y) % 2 ? C.grass : C.grass2
        if (tile !== 'b') scene.add(BOX, cx, -0.2, cz, TILE, 0.4, TILE, shade(ground, 0.94 + h * 0.12))
        switch (tile) {
          case '#': {
            const tall = 5 + h * 3
            scene.add(POST, cx, 1.5, cz, 0.9, 3, 0.9, C.trunk)
            scene.add(CONE, cx, 3 + tall * 0.35, cz, 4.2, tall * 0.7, 4.2, h > 0.5 ? C.leaf : C.leaf2, h * 3)
            scene.add(CONE, cx, 3 + tall * 0.75, cz, 3, tall * 0.55, 3, h > 0.5 ? C.leaf2 : C.leaf, h * 5)
            break
          }
          case 'r':
            scene.add(BALL, cx, 0.8, cz, 3.2, 2.2, 3, C.rock, h * 6, 0.2)
            break
          case 'f':
            scene.add(BOX, cx, 0.6, cz, 0.3, 1.2, 0.3, C.wood)
            if (rows[y]![x + 1] === 'f') scene.add(BOX, cx + TILE / 2, 0.85, cz, TILE, 0.18, 0.16, C.wood)
            if (rows[y + 1]?.[x] === 'f') scene.add(BOX, cx, 0.85, cz + TILE / 2, 0.16, 0.18, TILE, C.wood)
            break
          case 'b':
            scene.add(BOX, cx, -0.1, cz, TILE, 0.3, TILE, C.wood)
            for (let k = 0; k < 4; k++) scene.add(BOX, cx, 0.06, cz - 1.5 + k, TILE, 0.05, 0.1, shade(C.wood, 0.7))
            break
          case 'S':
            scene.add(BOX, cx, 0.6, cz, TILE, 1.2, 1.6, C.wood)
            scene.add(BOX, cx, 3.2, cz + 0.6, TILE, 0.2, 3, (x % 2 ? rgb('#e8e0d0') : rgb('#d04a4a')), 0, 0.25)
            scene.add(BOX, cx, 1.8, cz + 1.6, 0.2, 2.6, 0.2, C.wood)
            break
          case 'H':
            houses.add(`${x},${y}`)
            break
        }
      } else {
        if (tile === '~') {
          scene.add(BOX, cx, -1.2, cz, TILE, 0.4, TILE, rgb('#1a3a5a'), 0, 0, 0, 1, 0.3)
          continue
        }
        if (tile === '#' || tile === 'x') {
          // Only walls that face a room are drawn.
          const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !isSolid(rows[y + dy!]?.[x + dx!]) || rows[y + dy!]?.[x + dx!] === 't' || rows[y + dy!]?.[x + dx!] === 'p' || rows[y + dy!]?.[x + dx!] === 'B')
          const inner = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => rows[y + dy!]?.[x + dx!] === '.')
          if (!open && !inner) continue
          scene.add(BOX, cx, 2.75, cz, TILE, 5.5, TILE, shade(C.brick, 0.85 + h * 0.2))
          scene.add(BOX, cx, 5.6, cz, TILE + 0.2, 0.3, TILE + 0.2, C.stone2)
          if (h > 0.7) scene.add(BOX, cx, 1 + h * 3, cz, TILE + 0.1, 0.5, 0.6, C.root, h * 3)
          continue
        }
        scene.add(BOX, cx, -0.2, cz, TILE, 0.4, TILE, (x + y) % 2 ? C.stone : C.stone2)
        if (tile === 't') {
          scene.add(POST, cx, 1, cz, 0.7, 2, 0.7, C.stone2)
          scene.add(POST, cx, 2.1, cz, 1.1, 0.3, 1.1, rgb('#3a3038'))
        }
        if (tile === 'P') scene.add(BOX, cx, 0.05, cz, 3, 0.15, 3, rgb('#b08a3a'))
        if (tile === '<') scene.add(BOX, cx, 0.02, cz, TILE, 0.05, TILE, rgb('#8ad0ff'), 0, 0, 0, 1, 0.6)
      }
    }
  }
  if (vale) {
    // Houses from their tiles, each a block of walls with a roof and a door.
    const seen = new Set<string>()
    for (const key of houses) {
      if (seen.has(key)) continue
      const [x0, y0] = key.split(',').map(Number) as [number, number]
      let x1 = x0
      let y1 = y0
      while (houses.has(`${x1 + 1},${y0}`)) x1++
      while (houses.has(`${x0},${y1 + 1}`)) y1++
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) seen.add(`${x},${y}`)
      const cx = ((x0 + x1 + 1) / 2) * TILE
      const cz = ((y0 + y1 + 1) / 2) * TILE
      const w = (x1 - x0 + 1) * TILE
      const d = (y1 - y0 + 1) * TILE
      scene.add(BOX, cx, 2.5, cz, w - 0.6, 5, d - 0.6, C.wall)
      scene.add(PYRAMID, cx, 6.5, cz, w + 0.6, 3, d + 0.6, C.roof)
      scene.add(BOX, cx, 1.3, cz + d / 2 - 0.25, 1.6, 2.6, 0.1, C.wood)
      for (const side of [-1, 1]) scene.add(BOX, cx + side * w * 0.28, 2.8, cz + d / 2 - 0.25, 1.2, 1, 0.1, rgb('#ffe8a0'), 0, 0, 0, 1, 0.5)
      scene.add(BOX, cx + w * 0.3, 7, cz - d * 0.1, 0.8, 2.4, 0.8, C.brick)
    }
    // The great tree over the Hollow.
    const tx = 30 * TILE
    const tz = 6 * TILE
    scene.add(POST, tx, 7, tz, 13, 14, 13, C.trunk)
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2
      scene.add(BOX, tx + Math.sin(a) * 7, 0.8, tz + Math.cos(a) * 7, 2, 1.6, 6, C.trunk, a, 0.3)
    }
    scene.add(BALL, tx, 19, tz, 26, 12, 26, C.leaf)
    scene.add(BALL, tx - 6, 16, tz + 4, 14, 9, 14, C.leaf2)
    scene.add(BALL, tx + 7, 17, tz - 3, 14, 9, 14, C.leaf2)
    scene.add(BOX, tx, 2, tz + 6.4, 4.4, 4, 0.3, rgb('#1a0c08'))
    scene.add(BOX, tx, 2, tz + 6.5, 3.4, 3.4, 0.1, C.ember, 0, 0, 0, 1, 0.5)
  }
  return scene
}

/** The camera: behind Rook, pulled in where a wall or tree would come between. */
export function cameraOf(w: World): { eye: V3; at: V3 } {
  const hero = w.hero
  const locked = w.lock !== undefined ? w.foes.find(foe => foe.id === w.lock) : undefined
  const yaw = w.camYaw
  const far = w.area.id === 'hollow' ? 8.5 : 10
  const high = w.area.id === 'hollow' ? 5.2 : 5.5
  let d = far
  for (let s = 0.5; s <= far; s += 0.4) {
    const x = hero.x - Math.sin(yaw) * s
    const z = hero.z - Math.cos(yaw) * s
    const tile = tileAt(w, x, z)
    if (isSolid(tile) && tile !== '~' && tile !== 'f' && tile !== 'S' && tile !== 'r' && tile !== 'B' && tile !== 't') {
      d = Math.max(1.5, s - 0.6)
      break
    }
  }
  const eye: V3 = [hero.x - Math.sin(yaw) * d, high * (0.55 + 0.45 * (d / far)), hero.z - Math.cos(yaw) * d]
  const at: V3 = locked ? [(hero.x + locked.x) / 2, 1.2, (hero.z + locked.z) / 2] : [hero.x + Math.sin(yaw) * 3, 1.3, hero.z + Math.cos(yaw) * 3]
  return { eye, at }
}

function parts(scene: Scene, x: number, y: number, z: number, yaw: number) {
  return (shape: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, color: Rgb, pitch = 0, roll = 0, glow = 0, extraYaw = 0) => {
    const [px, py, pz] = turnPoint(ox, oy, oz, yaw)
    scene.add(shape, x + px, y + py, z + pz, sx, sy, sz, color, yaw + extraYaw, pitch, roll, 1, glow)
  }
}

/** A limb hanging from [ox], [oy], [oz], [length] long, swung by [swing] (forward is negative). */
function limb(put: ReturnType<typeof parts>, ox: number, oy: number, oz: number, length: number, thick: number, swing: number, color: Rgb) {
  put(BOX, ox, oy - (Math.cos(swing) * length) / 2, oz - (Math.sin(swing) * length) / 2, thick, length, thick, color, swing)
}

type Look2 = { skin: Rgb; hair: Rgb; coat: Rgb; legs: Rgb; hat?: 'cap' | 'hood' | 'wide' | 'bald'; beard?: boolean }

/** A person in the chibi way: a big head, a small body, arms and legs that swing as they walk. */
function person(scene: Scene, x: number, z: number, face: number, look: Look2, walk: number, extra?: (put: ReturnType<typeof parts>) => void) {
  const bob = Math.abs(Math.sin(walk * 2.2)) * 0.12
  const put = parts(scene, x, bob, z, face)
  const swing = Math.sin(walk * 2.2) * 0.7
  limb(put, -0.25, 0.75, 0, 0.75, 0.3, swing, look.legs)
  limb(put, 0.25, 0.75, 0, 0.75, 0.3, -swing, look.legs)
  put(BOX, 0, 1.15, 0, 0.9, 0.8, 0.6, look.coat)
  limb(put, -0.58, 1.45, 0, 0.7, 0.24, -swing * 0.8, look.coat)
  limb(put, 0.58, 1.45, 0, 0.7, 0.24, swing * 0.8, look.coat)
  put(BALL, 0, 2.05, 0, 1.15, 1.1, 1.1, look.skin)
  for (const side of [-1, 1]) put(BOX, side * 0.2, 2.05, 0.54, 0.12, 0.2, 0.05, rgb('#2a1a20'))
  if (look.hat === 'bald') put(BALL, 0, 2.2, -0.1, 1.05, 0.9, 1.05, look.hair)
  else put(BALL, 0, 2.3, -0.12, 1.22, 0.85, 1.2, look.hair)
  if (look.hat === 'cap') put(BOX, 0, 2.6, 0.1, 1.1, 0.3, 1.3, look.coat)
  if (look.hat === 'wide') {
    put(POST, 0, 2.62, 0, 1.9, 0.1, 1.9, rgb('#c8a060'))
    put(POST, 0, 2.8, 0, 1, 0.4, 1, rgb('#c8a060'))
  }
  if (look.hat === 'hood') put(BALL, 0, 2.15, -0.25, 1.35, 1.2, 1.25, look.coat)
  if (look.beard) put(BALL, 0, 1.7, 0.35, 0.8, 0.6, 0.4, look.hair)
  extra?.(put)
}

export function buildFrame(w: World, frame: Frame, time: number) {
  const { solid, see } = frame
  solid.clear()
  see.clear()
  const rows = w.area.rows
  const hero = w.hero
  const vale = w.area.id === 'vale'
  const span = 14
  const hx = Math.floor(hero.x / TILE)
  const hz = Math.floor(hero.z / TILE)
  const room = roomAt(w, hero.x, hero.z)
  // What changes on the tiles: grass, pots, doors, shutters, the block, the eye, torch flames.
  for (let y = Math.max(0, hz - span); y <= Math.min(w.area.h - 1, hz + span); y++) {
    for (let x = Math.max(0, hx - span); x <= Math.min(w.area.w - 1, hx + span); x++) {
      const tile = rows[y]![x]!
      const cx = (x + 0.5) * TILE
      const cz = (y + 0.5) * TILE
      const h = hash(x, y)
      switch (tile) {
        case ',':
          for (let k = 0; k < 5; k++) {
            const a = k * 1.3 + h * 6
            solid.add(CONE, cx + Math.cos(a) * 1.1, 0.5, cz + Math.sin(a) * 1.1, 0.7, 1.1 + h * 0.4, 0.7, k % 2 ? C.grass2 : rgb('#7ac05a'), a, Math.sin(time * 2 + x + k) * 0.08)
          }
          break
        case 'p':
          solid.add(BALL, cx, 0.75, cz, 1.6, 1.5, 1.6, rgb('#b06a3a'))
          solid.add(POST, cx, 1.55, cz, 0.9, 0.3, 0.9, rgb('#8a4a2a'))
          break
        case 'k':
        case 'K': {
          const big = tile === 'K'
          solid.add(BOX, cx, 2.6, cz, TILE, 5.2, 0.8, big ? rgb('#5a3a5a') : rgb('#6a4a2a'))
          for (let k = -1; k <= 1; k++) solid.add(BOX, cx, 1.6 + k * 1.3 + 1.3, cz, TILE + 0.1, 0.3, 0.9, rgb('#3a3a40'))
          solid.add(BOX, cx, 2.2, cz, big ? 1.4 : 0.9, big ? 1.4 : 0.9, 1, rgb('#ffd23a'), 0, 0, 0, 1, 0.3)
          break
        }
        case '2':
        case '3':
          for (let k = -1.5; k <= 1.5; k += 1) solid.add(BOX, cx + k, 2.6, cz, 0.35, 5.2, 0.35, rgb('#5a5a68'))
          for (const k of [0.8, 2.6, 4.4]) solid.add(BOX, cx, k, cz, TILE, 0.3, 0.3, rgb('#5a5a68'))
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
          solid.add(BOX, bx, 1.7, bz, TILE - 0.3, 3.4, TILE - 0.3, rgb('#8a8070'))
          solid.add(BOX, bx, 3.45, bz, TILE - 1, 0.1, TILE - 1, rgb('#ff9a4a'), 0, 0, 0, 1, 0.5)
          break
        }
        case 't': {
          const flicker = 1 + Math.sin(time * 13 + x * 3) * 0.15
          solid.add(CONE, cx, 2.9, cz, 0.8 * flicker, 1.3 * flicker, 0.8, C.flame, time * 3, 0, 0, 1, 1)
          see.add(BALL, cx, 2.8, cz, 3, 3, 3, C.flame, 0, 0, 0, 0.18, 1)
          break
        }
      }
    }
  }
  // Chests.
  for (const chest of w.area.chests) {
    const open = w.p.done.includes(`chest:${chest.id}`)
    const cx = (chest.x + 0.5) * TILE
    const cz = (chest.y + 0.5) * TILE
    const big = chest.holds === 'bigKey' || chest.holds === 'slingshot'
    const color = big ? rgb('#4a5aa0') : rgb('#8a5a2a')
    solid.add(BOX, cx, 0.55, cz, 1.8, 1.1, 1.3, color)
    solid.add(BOX, cx, 0.55, cz + 0.66, 0.3, 0.4, 0.05, rgb('#ffd23a'), 0, 0, 0, 1, 0.4)
    if (open) solid.add(BOX, cx, 1.5, cz - 0.7, 1.8, 1.1, 0.25, color, 0, 0.1)
    else solid.add(BOX, cx, 1.3, cz, 1.8, 0.4, 1.3, shade(color, 1.2))
  }
  // People.
  for (const each of w.area.people) {
    const px = (each.x + 0.5) * TILE
    const pz = (each.y + 0.5) * TILE
    const face = Math.hypot(hero.x - px, hero.z - pz) < 8 ? Math.atan2(hero.x - px, hero.z - pz) : each.face
    if (each.who === 'elder')
      person(solid, px, pz, face, { skin: rgb('#f0c8a0'), hair: rgb('#e8e8f0'), coat: rgb('#6a5aa0'), legs: rgb('#4a3a70'), beard: true, hat: 'bald' }, 0, put => {
        put(BOX, 0.75, 1.5, 0.3, 0.14, 3, 0.14, C.wood)
        put(BALL, 0.75, 3.05, 0.3, 0.4, 0.4, 0.4, C.ember, 0, 0, 1)
      })
    else if (each.who === 'merchant') person(solid, px, pz, face, { skin: rgb('#e8b890'), hair: rgb('#3a2a1a'), coat: rgb('#3a8a6a'), legs: rgb('#2a4a3a'), hat: 'wide' }, 0)
    else if (each.who === 'kid') person(solid, px, pz, face, { skin: rgb('#f0c8a0'), hair: rgb('#c86a2a'), coat: rgb('#e0b030'), legs: rgb('#3a5aa0'), hat: 'cap' }, 0)
    else
      person(solid, px, pz, face, { skin: rgb('#d8a880'), hair: rgb('#5a5a5a'), coat: rgb('#5a7aa0'), legs: rgb('#3a4a5a'), hat: 'wide', beard: true }, 0, put => {
        put(BOX, 0.4, 1.7, 1.4, 0.08, 0.08, 3.2, C.wood, -0.5)
      })
  }
  // Foes.
  for (const foe of w.foes) {
    if (!vale && roomAt(w, foe.x, foe.z) !== room && Math.hypot(foe.x - hero.x, foe.z - hero.z) > 18) continue
    drawFoe(solid, foe, time)
  }
  // The boss's vine.
  const mother = w.foes.find(foe => foe.kind === 'mother')
  if (w.vine && mother) {
    const warn = w.vine.t < 0.7
    for (let k = 0; k < 8; k++) {
      const r = 3 + k * 1.05
      solid.add(BOX, mother.x + Math.sin(w.vine.angle) * r, warn ? 0.1 : 0.6, mother.z + Math.cos(w.vine.angle) * r, 0.9, warn ? 0.1 : 0.9, 1.2, warn ? rgb('#ff4a4a') : rgb('#4a8a3a'), w.vine.angle, 0, 0, 1, warn ? 0.8 : 0)
    }
  }
  // Seeds in flight.
  for (const shot of w.shots) solid.add(BALL, shot.x, shot.y, shot.z, 0.45, 0.45, 0.45, shot.mine ? rgb('#e8d8a0') : rgb('#8ad04a'), 0, 0, 0, 1, shot.mine ? 0.2 : 0.4)
  // What lies about to pick up.
  for (const pickup of w.pickups) {
    const y = 0.7 + Math.sin(pickup.age * 4) * 0.15
    const spin = pickup.age * 3
    if (pickup.kind === 'heart') {
      solid.add(BALL, pickup.x - 0.2, y + 0.1, pickup.z, 0.5, 0.5, 0.4, rgb('#ff3a5a'), spin, 0, 0, 1, 0.4)
      solid.add(BALL, pickup.x + 0.2, y + 0.1, pickup.z, 0.5, 0.5, 0.4, rgb('#ff3a5a'), spin, 0, 0, 1, 0.4)
      solid.add(PYRAMID, pickup.x, y - 0.2, pickup.z, 0.8, 0.6, 0.4, rgb('#ff3a5a'), spin, Math.PI, 0, 1, 0.4)
    } else if (pickup.kind === 'seeds') solid.add(BOX, pickup.x, y, pickup.z, 0.7, 0.5, 0.7, rgb('#c8a878'), spin)
    else if (pickup.kind === 'seed') {
      solid.add(BALL, pickup.x, 1.6 + Math.sin(pickup.age * 2) * 0.3, pickup.z, 1.4, 1.8, 1.4, rgb('#ffb030'), spin, 0, 0, 1, 1)
      see.add(BALL, pickup.x, 1.6, pickup.z, 4, 4, 4, C.ember, 0, 0, 0, 0.25, 1)
    } else if (pickup.kind === 'container') {
      solid.add(BALL, pickup.x, 1.2, pickup.z, 1.2, 1.2, 1.2, rgb('#ff3a5a'), spin, 0, 0, 1, 0.6)
      see.add(BALL, pickup.x, 1.2, pickup.z, 2, 2, 2, rgb('#ff8aa0'), 0, 0, 0, 0.3, 1)
    } else {
      const big = pickup.kind === 'bigEmber'
      solid.add(PYRAMID, pickup.x, y + 0.25, pickup.z, big ? 0.8 : 0.5, big ? 0.7 : 0.45, big ? 0.8 : 0.5, big ? rgb('#ff4a2a') : C.ember, spin, 0, 0, 1, 0.8)
      solid.add(PYRAMID, pickup.x, y - 0.1, pickup.z, big ? 0.8 : 0.5, big ? 0.7 : 0.45, big ? 0.8 : 0.5, big ? rgb('#ff4a2a') : C.ember, spin, Math.PI, 0, 1, 0.8)
    }
  }
  drawHero(solid, see, w, time)
  // The marker over the foe locked on.
  const locked = w.lock !== undefined ? w.foes.find(foe => foe.id === w.lock) : undefined
  if (locked) {
    const top = locked.y + (locked.kind === 'mother' ? 7 : 2.6) + Math.sin(time * 6) * 0.2
    solid.add(PYRAMID, locked.x, top, locked.z, 0.8, 0.8, 0.8, rgb('#ffd23a'), time * 3, Math.PI, 0, 1, 1)
  }
}

function drawHero(solid: Scene, see: Scene, w: World, time: number) {
  const hero = w.hero
  if (hero.invuln > 0 && hero.act !== 'roll' && Math.floor(time * 18) % 2) return
  const look: Look2 = { skin: rgb('#f0c8a0'), hair: rgb('#5a3a22'), coat: rgb('#2a5ab0'), legs: rgb('#3a3040') }
  const rolling = hero.act === 'roll'
  if (rolling) {
    // Curled up in a ball, tumbling.
    const spin = hero.actT * 16
    solid.add(BALL, hero.x, 0.8, hero.z, 1.5, 1.5, 1.5, look.coat, hero.face, spin)
    solid.add(BALL, hero.x, 0.95, hero.z, 1, 1, 1, look.hair, hero.face, spin + 1)
    return
  }
  person(solid, hero.x, hero.z, hero.face, look, hero.walk, put => {
    // The scarf, red, its tail flying behind.
    put(BOX, 0, 1.58, 0, 1, 0.24, 0.75, rgb('#d83a2a'))
    put(BOX, -0.25, 1.4, -0.55, 0.3, 0.7, 0.14, rgb('#d83a2a'), 0.4 + Math.sin(time * 8) * 0.15)
    if (!w.p.sword) return
    // The shield: on the arm, or raised before Rook.
    if (hero.shield) put(POST, -0.25, 1.35, 0.75, 1.3, 0.15, 1.3, rgb('#8a9ab0'), Math.PI / 2)
    else put(POST, -0.7, 1.3, -0.05, 1.1, 0.12, 1.1, rgb('#8a9ab0'), Math.PI / 2, 0, 0, Math.PI / 2)
    if (hero.shield) put(BALL, -0.25, 1.35, 0.85, 0.4, 0.4, 0.12, rgb('#d83a2a'))
    // The sword: swung across in a slash, round in a spin, else held down at the side.
    const charging = hero.held && hero.charge > 0.25
    let sweep = 0
    if (hero.act === 'slash') sweep = (hero.combo % 2 ? 1 : -1) * (1.3 - Math.min(1, hero.actT / 0.2) * 2.6)
    if (hero.act === 'spin') sweep = -hero.actT * 14
    const out = hero.act === 'slash' || hero.act === 'spin'
    if (out || charging) {
      const sx = Math.sin(sweep) * 1.2
      const sz = Math.cos(sweep) * 1.2
      put(BOX, 0.4 + sx * 0.9, 1.3, 0.2 + sz * 0.9, 0.16, 0.12, 1.9, charging ? rgb('#ffe8a0') : rgb('#e8eef8'), 0, 0, charging ? 0.6 : 0, sweep)
      put(BOX, 0.4 + sx * 0.15, 1.3, 0.2 + sz * 0.15, 0.6, 0.16, 0.16, rgb('#c8a040'), 0, 0, 0, sweep)
      if (out) for (let k = 1; k <= 3; k++) {
        const back = sweep + (hero.act === 'spin' ? 0.35 : (hero.combo % 2 ? 0.3 : -0.3)) * k
        put(BOX, 0.4 + Math.sin(back) * 1.6, 1.3, 0.2 + Math.cos(back) * 1.6, 0.1, 0.4, 1.2, rgb('#c8f0ff'), 0, 0, 0.8, back)
      }
    } else put(BOX, 0.65, 0.9, -0.1, 0.12, 0.12, 1.5, rgb('#e8eef8'), -1.1)
  })
  if (hero.held && hero.charge > 0.55) see.add(BALL, hero.x, 1.3, hero.z, 3, 3, 3, rgb('#ffe8a0'), 0, 0, 0, 0.2 + Math.sin(time * 20) * 0.08, 1)
}

function drawFoe(solid: Scene, foe: Foe, time: number) {
  const white = foe.flash > 0
  const paint = (color: Rgb) => (white ? rgb('#ffffff') : color)
  const put = parts(solid, foe.x, foe.y, foe.z, foe.face)
  switch (foe.kind) {
    case 'blob': {
      const squash = foe.state === 'hop' ? 1.15 : 1 - Math.abs(Math.sin(time * 4 + foe.id)) * 0.12
      put(BALL, 0, 0.6 * squash, 0, 1.6 / squash, 1.25 * squash, 1.6 / squash, paint(rgb('#5ad06a')), 0, 0, 0.15)
      put(BALL, 0.3, 0.9, 0.55, 0.3, 0.4, 0.2, rgb('#1a2a1a'))
      put(BALL, -0.3, 0.9, 0.55, 0.3, 0.4, 0.2, rgb('#1a2a1a'))
      break
    }
    case 'thorn':
      put(POST, 0, 0.6, 0, 0.5, 1.2, 0.5, paint(rgb('#3a6a2a')))
      put(BALL, 0, 1.5, 0, 1.5, 1.2, 1.5, paint(rgb('#8a3a6a')))
      put(CONE, 0, 1.5, 0.9, 0.7, 0.9, 0.7, paint(rgb('#c05a8a')), Math.PI / 2)
      for (let k = 0; k < 5; k++) put(CONE, Math.sin(k * 1.26) * 0.9, 0.2, Math.cos(k * 1.26) * 0.9, 0.6, 0.5, 1.2, paint(rgb('#4a8a3a')), 0.6, 0, 0, k * 1.26)
      break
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
        const [px, , pz] = [Math.sin(a) * 1.8, 0, Math.cos(a) * 1.8]
        put(CONE, px, 5.6 + droop, pz, 1.8, 3.6, 1, paint(rgb('#3a8a4a')), tilt, 0, 0, a)
      }
      if (open || stunned) {
        put(BALL, 0, 6 + droop, 0, 2, 2, 2, rgb('#fff6e0'), 0, 0, 0.6)
        put(BALL, 0, 6 + droop, 0.75, 1, 1, 0.6, stunned ? rgb('#5a5a5a') : rgb('#e02a2a'), 0, 0, stunned ? 0 : 0.8)
      }
      if (stunned) for (let k = 0; k < 3; k++) {
        const a = time * 4 + (k * Math.PI * 2) / 3
        solid.add(PYRAMID, foe.x + Math.sin(a) * 2, 8, foe.z + Math.cos(a) * 2, 0.5, 0.5, 0.5, rgb('#ffe03a'), a, 0, 0, 1, 1)
      }
      break
    }
  }
}
