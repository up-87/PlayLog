import { BALL, BOX, CONE, type Frame, type Look, mix, POST, PYRAMID, rgb, type Rgb, Scene, TUBE, turnPoint, WEDGE } from '../poly/render'
import { aim, fenceOn, type Foe, type Mate, type Run, type Ship } from './logic'

/** Comet Wing in low-poly 3D: what the camera sees, built afresh each frame. */

type V3 = [number, number, number]

export const LOOKS: Record<Run['stage']['look'], Look & { ground?: Rgb; stripe: Rgb }> = {
  sea: { sun: norm([0.4, 0.8, 0.45]), sunColor: rgb('#fff2d8'), ambient: rgb('#7a90b8'), fog: rgb('#bfe2ff'), sky: rgb('#3a86e0'), fogNear: 60, fogFar: 420, ground: rgb('#1d6fc0'), stripe: rgb('#7ac4ff') },
  space: { sun: norm([-0.5, 0.6, 0.6]), sunColor: rgb('#ffe8d0'), ambient: rgb('#4a4a70'), fog: rgb('#06051a'), sky: rgb('#0e0a30'), fogNear: 120, fogFar: 520, stripe: rgb('#ffffff') },
  lava: { sun: norm([0.2, 0.7, 0.7]), sunColor: rgb('#ffb080'), ambient: rgb('#7a4a40'), fog: rgb('#5a2010'), sky: rgb('#200806'), fogNear: 50, fogFar: 360, ground: rgb('#2a1610'), stripe: rgb('#ff6a1a') },
  storm: { sun: norm([0.1, 0.9, 0.4]), sunColor: rgb('#c8d0e8'), ambient: rgb('#4a5068'), fog: rgb('#3a4256'), sky: rgb('#1e2434'), fogNear: 40, fogFar: 330, ground: rgb('#1a2a3a'), stripe: rgb('#5a7090') },
  ice: { sun: norm([0.6, 0.5, 0.6]), sunColor: rgb('#f0f8ff'), ambient: rgb('#5a6a90'), fog: rgb('#0a1630'), sky: rgb('#081028'), fogNear: 110, fogFar: 500, stripe: rgb('#ffffff') },
  core: { sun: norm([0, 1, 0.3]), sunColor: rgb('#ff9ad0'), ambient: rgb('#4a2a50'), fog: rgb('#1a0820'), sky: rgb('#0a0410'), fogNear: 40, fogFar: 300, ground: rgb('#1e0c24'), stripe: rgb('#ff3a9a') },
}

function norm(v: V3): V3 {
  const l = Math.hypot(...v)
  return [v[0] / l, v[1] / l, v[2] / l]
}

const BOX_X = 24

const C = {
  white: rgb('#eef2f8'),
  orange: rgb('#ff8a2a'),
  blue: rgb('#3a7bd5'),
  dark: rgb('#22283a'),
  glass: rgb('#6ff7ff'),
  flame: rgb('#ffb43a'),
  boost: rgb('#6ac8ff'),
  red: rgb('#d03030'),
  iron: rgb('#4a5060'),
  rust: rgb('#8a4a2a'),
  purple: rgb('#8a4adf'),
  ice: rgb('#bfe8ff'),
  flesh: rgb('#5a1a3a'),
  gold: rgb('#ffd23a'),
}

/** The wingmates' colours: body, nose and wings. */
const MATE_COLORS: Record<string, [Rgb, Rgb, Rgb]> = {
  juno: [rgb('#e8f4f2'), rgb('#2ab8a8'), rgb('#1a7a70')],
  bix: [rgb('#f4eedc'), rgb('#ffc21a'), rgb('#b88a10')],
  sable: [rgb('#c8ccd4'), rgb('#6a7080'), rgb('#3a404c')],
}

/** The camera: behind the ship and a little above, leaning with it. */
export function cameraOf(run: Run): { eye: V3; at: V3; up: V3 } {
  const s = run.ship
  const z = -run.dist
  const eye: V3 = [s.x * 0.65, 5 + s.y * 0.72, z + 15]
  const at: V3 = [s.x * 0.85, 1.5 + s.y * 0.9, z - 30]
  const lean = -s.bank * 0.22
  return { eye, at, up: [Math.sin(lean), Math.cos(lean), 0] }
}

/** Parts of one thing, all turned with it about its middle. */
function parts(scene: Scene, x: number, y: number, z: number, yaw: number, pitch: number, roll: number) {
  return (shape: number, ox: number, oy: number, oz: number, sx: number, sy: number, sz: number, color: Rgb, glow = 0, alpha = 1, flip = false) => {
    const [px, py, pz] = turnPoint(ox, oy, oz, yaw, pitch, roll)
    if (flip) scene.add(shape, x + px, y + py, z + pz, sx, sy, sz, color, yaw + Math.PI, -pitch, -roll, alpha, glow)
    else scene.add(shape, x + px, y + py, z + pz, sx, sy, sz, color, yaw, pitch, roll, alpha, glow)
  }
}

export function buildFrame(run: Run, frame: Frame, time: number) {
  const { solid, see } = frame
  solid.clear()
  see.clear()
  const look = LOOKS[run.stage.look]
  const cam = cameraOf(run)
  const z0 = cam.eye[2]
  ground(run, solid, see, look, z0, time)
  for (const thing of run.stage.things) {
    if (thing.z > z0 + 20 || thing.z < z0 - 480) continue
    drawThing(solid, see, thing, time, run)
  }
  for (const foe of run.foes) if (foe.z < z0 + 10 && foe.z > z0 - 520) drawFoe(solid, see, foe, run, time)
  for (const mate of run.mates) drawMate(solid, see, mate, run, time)
  for (const shot of run.shots) {
    if (shot.kind === 'bolt') solid.add(BOX, shot.x, shot.y, shot.z, 0.28, 0.28, 3.2, rgb('#8affb0'), Math.atan2(shot.vx, -shot.vz) * -1, 0, 0, 1, 1)
    else if (shot.kind === 'charge') {
      solid.add(BALL, shot.x, shot.y, shot.z, 2, 2, 2, rgb('#ffffff'), time * 8, 0, 0, 1, 1)
      see.add(BALL, shot.x, shot.y, shot.z, 4, 4, 4, rgb('#ff8aa0'), 0, 0, 0, 0.45, 1)
      see.add(BALL, shot.x - shot.vx * 0.03, shot.y - shot.vy * 0.03, shot.z - shot.vz * 0.03, 2.6, 2.6, 2.6, rgb('#ffd0e0'), 0, 0, 0, 0.3, 1)
    } else if (shot.kind === 'bomb') {
      solid.add(BALL, shot.x, shot.y, shot.z, 1.6, 1.6, 1.6, rgb('#ffffff'), time * 5, 0, 0, 1, 1)
      see.add(BALL, shot.x, shot.y, shot.z, 3, 3, 3, rgb('#8ad8ff'), 0, 0, 0, 0.4, 1)
    } else {
      const color = shot.kind === 'ring' ? rgb('#ffa030') : rgb('#ff4a8a')
      solid.add(BALL, shot.x, shot.y, shot.z, 1.3, 1.3, 1.3, color, time * 4, 0, 0, 1, 1)
      see.add(BALL, shot.x, shot.y, shot.z, 2.4, 2.4, 2.4, color, 0, 0, 0, 0.35, 1)
    }
  }
  for (const spark of run.sparks) {
    const k = spark.life / spark.max
    const size = spark.size * (0.4 + (1 - k) * 1.2)
    see.add(BALL, spark.x, spark.y, spark.z, size, size, size, rgb(spark.color), 0, 0, 0, Math.min(1, k * 1.5), 1)
  }
  if (run.phase !== 'dying' && run.phase !== 'over') drawShip(solid, see, run, time)
}

function ground(run: Run, solid: Scene, see: Scene, look: (typeof LOOKS)['sea'], z0: number, time: number) {
  if (look.ground) {
    solid.add(BOX, 0, -0.6, z0 - 300, 1200, 1, 700, look.ground)
    // Stripes across, fixed to the ground, so the speed shows.
    const step = 18
    const first = Math.floor(z0 / step) * step
    for (let k = 0; k < 26; k++) {
      const z = first - k * step
      const wave = run.stage.look === 'sea' || run.stage.look === 'storm' ? Math.sin(z * 0.13 + time * (run.stage.look === 'storm' ? 2.6 : 1.5)) * 6 : 0
      solid.add(BOX, wave, -0.05, z, 900, 0.05, run.stage.look === 'lava' ? 0.6 : 1.4, mix(look.ground, look.stripe, run.stage.look === 'lava' ? 0.9 : 0.35), 0, 0, 0, 1, run.stage.look === 'lava' ? 0.8 : 0)
    }
    if (run.stage.look === 'lava') {
      // Rivers of lava running along the way, far below.
      for (const x of [-46, 38, 90, -110]) solid.add(BOX, x, -0.02, z0 - 300, 6, 0.06, 700, rgb('#ff7a20'), 0, 0, 0, 1, 1)
    }
    if (run.stage.look === 'storm') {
      // A flash of lightning across the sky now and then.
      const flash = (time * 0.37) % 1 < 0.03 || (time * 0.37 + 0.5) % 1 < 0.015
      if (flash) see.add(BOX, 0, 60, z0 - 400, 1400, 120, 1, rgb('#e8f0ff'), 0, 0, 0, 0.35, 1)
    }
    if (run.stage.look === 'core') {
      // Walls of the throne on both sides, veined with light.
      for (const side of [-1, 1]) {
        solid.add(BOX, side * (BOX_X + 16), 20, z0 - 300, 6, 44, 700, rgb('#2a1030'))
        const step = 24
        const first = Math.floor(z0 / step) * step
        for (let k = 0; k < 20; k++) solid.add(BOX, side * (BOX_X + 12.9), 6 + ((k * 7) % 22), first - k * step, 0.2, 0.5, 8, look.stripe, 0, 0, 0, 1, 1)
      }
    }
  } else {
    // Stars in deep space, a planet, a glowing nebula.
    for (let k = 0; k < 160; k++) {
      const hx = Math.sin(k * 12.9898) * 43758.5453
      const hy = Math.sin(k * 78.233) * 12345.678
      const hz = Math.sin(k * 39.425) * 24634.6345
      const x = ((hx % 1) + 1) % 1
      const y = ((hy % 1) + 1) % 1
      const wrap = (((((hz % 1) + 1) % 1) * 600 - z0) % 600 + 600) % 600
      const sx = (x - 0.5) * 500
      const sy = (y - 0.5) * 300 + 14
      if (Math.abs(sx) < 30 && Math.abs(sy - 14) < 20) continue
      solid.add(BOX, sx, sy, z0 - 600 + wrap, 0.6, 0.6, 0.6, rgb('#ffffff'), 0, 0, 0, 1, 1)
    }
    if (run.stage.look === 'ice') {
      // A pale giant with its rings, and the ring's ice glittering round the way.
      solid.add(BALL, 150, 40, z0 - 500, 180, 180, 180, rgb('#8ab8d8'), 0, 0.2, 0, 1, 0)
      see.add(POST, 150, 40, z0 - 500, 330, 2, 330, rgb('#e0f4ff'), 0, 0.25, 0.3, 0.35, 1)
      for (let k = 0; k < 40; k++) {
        const wrap = ((((k * 97.31) % 300) - z0) % 300 + 300) % 300
        const side = k % 2 ? 1 : -1
        solid.add(BOX, side * (40 + ((k * 37) % 90)), -6 + ((k * 13) % 50), z0 - 300 + wrap, 1.4, 1.1, 1.3, C.ice, k, k * 0.7, 0)
      }
    } else {
      solid.add(BALL, -160, 70, z0 - 480, 140, 140, 140, rgb('#7a4ab0'), 0, 0.3, 0, 1, 0)
      see.add(BALL, -160, 70, z0 - 480, 150, 150, 150, rgb('#c08aff'), 0, 0, 0, 0.18, 1)
    }
  }
}

function drawThing(solid: Scene, see: Scene, thing: Run['stage']['things'][number], time: number, run: Run) {
  const { x, y, z, w, h, d } = thing
  switch (thing.kind) {
    case 'stack':
      solid.add(POST, x, h / 2 - 1, z, w, h, d, rgb('#7a6a5a'))
      solid.add(POST, x, h - 0.6, z, w * 1.05, 1.2, d * 1.05, rgb('#4aa04a'))
      break
    case 'arch':
      solid.add(BOX, x, y, z, w, h, d, rgb('#8a6a50'))
      break
    case 'island':
      solid.add(CONE, x, h / 2 - 0.5, z, w, h, d, rgb('#5a9a4a'))
      solid.add(POST, x, 0, z, w * 1.15, 1, d * 1.15, rgb('#e8d8a0'))
      break
    case 'hull':
      solid.add(BOX, x, y, z, w, h, d, rgb('#5a6070'), 0.2, 0, 0.1)
      solid.add(BOX, x, y + h / 2 + 0.05, z, w * 0.3, 0.1, d * 0.9, rgb('#ffd060'), 0.2, 0, 0.1, 1, 1)
      break
    case 'gate':
      solid.add(BOX, x, y, z, w, h, d, rgb('#3a2a28'))
      solid.add(BOX, x, y, z + d / 2 + 0.05, w - 0.6, h - 0.6, 0.1, rgb('#5a3a30'))
      break
    case 'fence': {
      const on = fenceOn(thing, run.time)
      for (const side of [-1, 1]) solid.add(BOX, side * (w / 2 + 1), y / 2, z, 1.5, y + 2, 1.5, rgb('#3a2a28'))
      if (on) {
        solid.add(BOX, x, y, z, w, 0.4, 0.4, rgb('#ff3a2a'), 0, 0, 0, 1, 1)
        see.add(BOX, x, y, z, w, h * 1.6, d * 1.6, rgb('#ff6a3a'), 0, 0, 0, 0.35 + 0.15 * Math.sin(time * 20), 1)
      } else solid.add(BOX, x, y, z, w, 0.15, 0.15, rgb('#5a2a20'))
      break
    }
    case 'tower':
      solid.add(BOX, x, h / 2, z, w, h, d, rgb('#3a2620'))
      solid.add(PYRAMID, x, h + 1.5, z, w + 1, 3, d + 1, rgb('#2a1a18'))
      solid.add(BOX, x, h * 0.7, z + d / 2 + 0.05, w * 0.4, 1.2, 0.1, rgb('#ff8a3a'), 0, 0, 0, 1, 1)
      break
    case 'lightning': {
      // A pillar of lightning: a faint glow before it strikes, then a white-hot crackling column.
      const on = fenceOn(thing, run.time)
      const soon = !on && fenceOn(thing, run.time + 0.6)
      solid.add(POST, x, h + 2, z, 10, 3, 10, rgb('#2a3040'))
      if (on) {
        for (let k = 0; k < 6; k++) {
          const jag = Math.sin(time * 50 + k * 1.7) * 0.8
          solid.add(BOX, x + jag, (k + 0.5) * (h / 6), z, 0.7, h / 6 + 0.4, 0.7, rgb('#f0f6ff'), 0, 0, jag * 0.15, 1, 1)
        }
        see.add(POST, x, h / 2, z, w * 2.2, h, d * 2.2, rgb('#8ab0ff'), 0, 0, 0, 0.35, 1)
      } else if (soon) see.add(POST, x, h / 2, z, w * 1.4, h, d * 1.4, rgb('#8ab0ff'), 0, 0, 0, 0.12 + 0.1 * Math.sin(time * 30), 1)
      break
    }
    case 'cloud':
      see.add(BALL, x, y, z, w, h, d, rgb('#8a92a8'), 0, 0, 0, 0.55, 0)
      see.add(BALL, x + w * 0.3, y + h * 0.25, z + 2, w * 0.6, h * 0.8, d * 0.6, rgb('#a8b0c4'), 0, 0, 0, 0.5, 0)
      break
    case 'berg': {
      const spin = (thing.phase ?? 0) + time * 0.15
      solid.add(BOX, x, y, z, w, h, d, C.ice, spin, 0.3, 0.2)
      solid.add(PYRAMID, x, y + h * 0.5, z, w * 0.7, h * 0.8, d * 0.7, rgb('#e8f8ff'), spin, 0, 0)
      break
    }
    case 'piston': {
      // A block that slides out from the wall to shut half the way, then back in.
      const on = fenceOn(thing, run.time)
      const side = Math.sign(x)
      const out = on ? 1 : 0.15
      const wall = side * (BOX_X + 12)
      const reach = w * out
      solid.add(BOX, wall - side * reach / 2, y, z, reach, h, d, rgb('#4a2050'))
      solid.add(BOX, wall - side * (reach + 0.1), y, z, 0.2, h * 0.9, d * 0.6, on ? rgb('#ff3a9a') : rgb('#6a2a60'), 0, 0, 0, 1, on ? 1 : 0)
      break
    }
    case 'rib':
      solid.add(BOX, x, y, z, w, h, d, rgb('#3a1440'))
      for (const side of [-1, 1]) solid.add(BOX, side * (w / 2 - 1.5), y - 6, z, 3, 12, d, rgb('#3a1440'))
      break
    case 'silver':
    case 'gold':
    case 'blue':
    case 'bombRing': {
      if (thing.taken) break
      const color = { silver: rgb('#e8eef8'), gold: rgb('#ffd23a'), blue: rgb('#3ab0ff'), bombRing: rgb('#5aff7a') }[thing.kind]
      const spin = time * 1.5
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * Math.PI * 2 + spin
        solid.add(BOX, x + Math.cos(a) * 2.6, y + Math.sin(a) * 2.6, z, 0.9, 0.9, 0.5, color, 0, 0, -a, 1, 0.5)
      }
      see.add(POST, x, y, z, 4.6, 4.6, 0.2, color, 0, Math.PI / 2, 0, 0.12, 1)
      break
    }
  }
}

/** A Comet-class ship's parts (the pilot's and the wingmates' alike) in [body], [nose] and [wing] colours. */
function craft(put: ReturnType<typeof parts>, body: Rgb, nose: Rgb, wing: Rgb, boosting: boolean, time: number) {
  put(BOX, 0, 0, 0.3, 1.1, 0.7, 3.6, body)
  put(WEDGE, 0, -0.05, -2.3, 1.1, 0.6, 1.4, nose, 0, 1, true)
  put(BALL, 0, 0.42, -0.5, 0.7, 0.5, 1.3, C.glass, 0.35)
  put(BOX, 0, -0.1, 0.9, 5.6, 0.14, 1.7, wing)
  put(BOX, 0, -0.1, 1.35, 3.2, 0.16, 0.8, body)
  for (const side of [-1, 1]) {
    put(BOX, side * 2.75, 0.35, 1.2, 0.14, 0.9, 1.1, nose)
    put(BOX, side * 0.95, -0.05, 1.9, 0.7, 0.6, 1.3, C.dark)
    const flame = boosting ? C.boost : C.flame
    const length = (boosting ? 1.6 : 0.8) + Math.sin(time * 40 + side) * 0.15
    put(BOX, side * 0.95, -0.05, 2.6 + length / 2, 0.45, 0.35, length, flame, 1)
  }
  put(BOX, 0, 0.05, -1.5, 1.9, 0.1, 0.5, wing)
}

function drawShip(solid: Scene, see: Scene, run: Run, time: number) {
  const s = run.ship
  if (s.invuln > 0 && run.phase === 'play' && Math.floor(time * 16) % 2) return
  const z = -run.dist
  const spin = s.rolling > 0 ? s.rollDir * (1 - s.rolling / 0.6) * Math.PI * 2 : 0
  const yaw = -s.vx / 26 * 0.15
  const pitch = s.vy / 26 * 0.2
  const roll = s.bank + spin
  craft(parts(solid, s.x, s.y, z, yaw, pitch, roll), C.white, C.orange, C.blue, s.boosting, time)
  if (s.rolling > 0) see.add(BALL, s.x, s.y, z, 7, 7, 7, rgb('#9ad8ff'), 0, 0, 0, 0.18, 1)
  drawCharge(solid, see, s, z, time)
  // Two squares ahead, where the bolts go.
  const [ax, ay, az] = aim(s)
  const sight = s.charge >= 1 ? rgb('#ff5a7a') : rgb('#8affb0')
  for (const [far, size] of [[18, 1.6], [40, 2.4]] as const) {
    const cx = s.x + ax * far
    const cy = s.y + ay * far
    const cz = z + az * far
    for (let k = 0; k < 4; k++) {
      const horizontal = k < 2
      const off = (k % 2 ? 1 : -1) * size
      see.add(BOX, cx + (horizontal ? 0 : off), cy + (horizontal ? off : 0), cz, horizontal ? size * 2 : 0.18, horizontal ? 0.18 : size * 2, 0.1, sight, 0, 0, 0, 0.85, 1)
    }
  }
  // The foe the charge is locked on to: a red diamond turning round it.
  const locked = s.lock !== undefined ? run.foes.find(foe => foe.id === s.lock) : undefined
  if (locked) {
    const size = locked.r + 2.2 + Math.sin(time * 10) * 0.3
    for (let k = 0; k < 4; k++) {
      const a = time * 3 + (k * Math.PI) / 2
      see.add(BOX, locked.x + Math.cos(a) * size, locked.y + Math.sin(a) * size, locked.z + locked.r + 1, size * 1.3, 0.35, 0.2, rgb('#ff3a5a'), 0, 0, a + Math.PI / 4, 0.95, 1)
    }
  }
}

/** The charge gathering at the nose: a growing glow, pulsing once full. */
function drawCharge(solid: Scene, see: Scene, s: Ship, z: number, time: number) {
  if (s.charge <= 0) return
  const [ax, ay, az] = aim(s)
  const full = s.charge >= 1
  const size = 0.6 + s.charge * 1.4 + (full ? Math.sin(time * 18) * 0.25 : 0)
  const x = s.x + ax * 3.6
  const y = s.y + ay * 3.6
  const cz = z + az * 3.6
  solid.add(BALL, x, y, cz, size * 0.6, size * 0.6, size * 0.6, rgb('#ffffff'), time * 6, 0, 0, 1, 1)
  see.add(BALL, x, y, cz, size * 1.6, size * 1.6, size * 1.6, full ? rgb('#ff8aa0') : rgb('#8affb0'), 0, 0, 0, 0.35, 1)
}

/** A wingmate: its ship, smoking once hit. */
function drawMate(solid: Scene, see: Scene, mate: Mate, run: Run, time: number) {
  const z = -run.dist - mate.ahead
  const [body, nose, wing] = MATE_COLORS[mate.who]!
  const bank = mate.state === 'hit' ? time * 4 : Math.sin(mate.timer * 1.3) * 0.5
  craft(parts(solid, mate.x, mate.y, z, 0, mate.state === 'saved' ? 0.2 : 0, bank), body, nose, wing, mate.state === 'saved', time)
  if (mate.state === 'hit') for (let k = 0; k < 3; k++) see.add(BALL, mate.x - mate.side * k, mate.y + k * 0.6, z + 2 + k * 2.5, 1.4 + k, 1.4 + k, 1.4 + k, rgb('#3a3a40'), 0, 0, 0, 0.5 - k * 0.12, 0)
}

function drawFoe(scene: Scene, see: Scene, foe: Foe, run: Run, time: number) {
  const hit = foe.flash > 0
  const paint = (color: Rgb) => (hit ? rgb('#ffffff') : color)
  const ship = run.ship
  const z = -run.dist
  switch (foe.kind) {
    case 'fighter': {
      const put = parts(scene, foe.x, foe.y, foe.z, Math.PI, 0, Math.sin(foe.age * 2 + (foe.s.phase ?? 0)) * 0.6)
      put(BOX, 0, 0, 0, 0.9, 0.7, 3, paint(rgb('#3a1a28')))
      put(WEDGE, 0, 0, -2, 0.9, 0.6, 1.2, paint(C.red), 0, 1, true)
      put(BOX, -1.6, 0, 0.6, 2.6, 0.12, 1.4, paint(C.red), 0, 1, false)
      put(BOX, 1.6, 0, 0.6, 2.6, 0.12, 1.4, paint(C.red), 0, 1, false)
      put(BOX, 0, 0, 1.6, 0.5, 0.4, 0.3, rgb('#ff5a3a'), 1)
      break
    }
    case 'chaser': {
      const holding = z - foe.z >= 59
      const put = parts(scene, foe.x, foe.y, foe.z, holding ? Math.PI : 0, 0, 0)
      put(PYRAMID, 0, 0, 0, 2.4, 0.9, 3.6, paint(C.purple))
      put(BOX, 0, 0.3, 0.2, 1, 0.5, 1.4, paint(rgb('#2a1440')))
      put(BOX, 0, 0, 1.9, 1.2, 0.4, 0.3, rgb('#c08aff'), 1)
      break
    }
    case 'boat': {
      scene.add(BOX, foe.x, 0.4, foe.z, 3.4, 1.2, 7, paint(rgb('#5a6070')))
      scene.add(WEDGE, foe.x, 0.4, foe.z + 4.2, 3.4, 1.2, 1.6, paint(rgb('#5a6070')), Math.PI)
      scene.add(BOX, foe.x, 1.6, foe.z - 1, 2, 1.4, 2.4, paint(rgb('#c8ccd8')))
      const a = Math.atan2(ship.x - foe.x, z - foe.z)
      scene.add(BOX, foe.x, 2.4, foe.z + 1, 0.3, 0.3, 2.2, paint(C.dark), a)
      break
    }
    case 'turret': {
      scene.add(POST, foe.x, 0.8, foe.z, 4, 1.6, 4, paint(rgb('#4a3028')))
      scene.add(BALL, foe.x, 2, foe.z, 3, 2.4, 3, paint(rgb('#7a5040')))
      const dx = ship.x - foe.x
      const dz = z - foe.z
      const a = Math.atan2(dx, dz)
      const p = -Math.atan2(ship.y - 2, Math.hypot(dx, dz))
      const [bx, by, bz] = turnPoint(0, 0, 1.4, a, p)
      scene.add(BOX, foe.x + bx, 2.2 + by, foe.z + bz, 0.4, 0.4, 2.6, paint(C.dark), a, p)
      scene.add(BALL, foe.x, 2.9, foe.z, 0.6, 0.6, 0.6, rgb('#ff5a2a'), 0, 0, 0, 1, 1)
      break
    }
    case 'mine': {
      const blink = Math.floor(time * 4 + foe.id) % 2
      scene.add(BALL, foe.x, foe.y, foe.z, 2.6, 2.6, 2.6, paint(blink ? rgb('#ff3a3a') : rgb('#7a1a1a')), time, 0, 0, 1, blink ? 0.8 : 0)
      for (let k = 0; k < 3; k++) scene.add(BOX, foe.x, foe.y, foe.z, k === 0 ? 4 : 0.3, k === 1 ? 4 : 0.3, k === 2 ? 4 : 0.3, paint(C.dark), time)
      break
    }
    case 'rock': {
      const size = foe.s.size ?? foe.r
      const spin = (foe.s.spin ?? 0) + time * 0.6
      scene.add(BALL, foe.x, foe.y, foe.z, size * 2, size * 1.7, size * 1.9, paint(rgb('#6a5a50')), spin, spin * 0.7, 0)
      scene.add(BALL, foe.x + size * 0.5, foe.y + size * 0.4, foe.z, size, size, size, paint(rgb('#857060')), spin * 1.3, 0, spin)
      break
    }
    case 'tidewalker': {
      const put = parts(scene, foe.x, foe.y, foe.z, Math.PI, 0, Math.sin(foe.age) * 0.05)
      put(BOX, 0, 0, 0, 14, 5, 11, paint(C.iron))
      put(BOX, 0, 2.8, 0, 10, 1.4, 8, paint(C.rust))
      put(BALL, 0, 0.8, -5.6, 4, 3.4, 2, foe.armored ? rgb('#5a2020') : rgb('#ff3a3a'), foe.armored ? 0 : 0.9)
      for (const side of [-1, 1]) {
        for (let k = 0; k < 3; k++) put(BOX, side * 9, -4 + Math.sin(foe.age * 3 + k * 2 + side) * 0.4, -3 + k * 3, 0.9, 9, 0.9, paint(C.dark))
      }
      break
    }
    case 'claw': {
      const side = foe.s.side ?? 1
      const snap = Math.abs(Math.sin(foe.age * 6)) * 0.5
      const put = parts(scene, foe.x, foe.y, foe.z, Math.PI, 0, 0)
      put(BOX, side * -3, 0, 0, 6, 1.6, 1.6, paint(C.iron))
      put(BOX, 0, 1 + snap, -2, 2.4, 0.8, 4, paint(C.rust))
      put(BOX, 0, -1 - snap, -2, 2.4, 0.8, 4, paint(C.rust))
      break
    }
    case 'carrier': {
      const put = parts(scene, foe.x, foe.y, foe.z, 0, 0, 0)
      put(BOX, 0, 0, 0, 16, 6, 36, paint(rgb('#50586a')))
      put(WEDGE, 0, 0, 22, 16, 6, 8, paint(rgb('#50586a')), 0, 1, true)
      put(BOX, 0, -1, 18.1, 8, 3, 0.2, rgb('#ffb030'), 1)
      put(BOX, 0, 5, 6, 5, 4, 6, foe.armored ? paint(rgb('#3a3f4a')) : paint(rgb('#d84a4a')), foe.armored ? 0 : 0.6)
      put(BOX, 0, 7.3, 6, 3, 0.6, 3, rgb('#6ff7ff'), 1)
      break
    }
    case 'engine': {
      const put = parts(scene, foe.x, foe.y, foe.z, 0, 0, 0)
      put(BOX, 0, 0, 0, 4, 4, 7, paint(rgb('#3a3f4a')))
      put(BOX, 0, 0, -3.6, 3, 3, 0.4, rgb('#6ac8ff'), 1)
      break
    }
    case 'overseer': {
      const pulse = 1 + Math.sin(time * 6) * 0.08
      if (foe.armored) scene.add(BALL, foe.x, foe.y, foe.z, 11, 11, 11, paint(rgb('#2a2038')), time * 0.3, 0.4)
      else scene.add(BALL, foe.x, foe.y, foe.z, 11 * pulse, 11 * pulse, 11 * pulse, paint(rgb('#d06aff')), time, 0, 0, 1, 0.7)
      scene.add(BALL, foe.x, foe.y, foe.z + 4.6, 3, 3, 1.4, rgb('#ffe03a'), 0, 0, 0, 1, 1)
      for (let k = 0; k < 4; k++) scene.add(BOX, foe.x, foe.y, foe.z, 16, 0.6, 0.6, paint(C.dark), 0, 0, (k * Math.PI) / 4 + time * 0.4)
      break
    }
    case 'swooper': {
      const put = parts(scene, foe.x, foe.y, foe.z, Math.PI + Math.sign(foe.vx) * 0.9, 0, -Math.sign(foe.vx) * 0.7)
      put(WEDGE, 0, 0, 0, 3.4, 0.6, 3, paint(rgb('#2a3a5a')), 0, 1, true)
      put(BOX, 0, 0.3, 0.4, 1, 0.5, 1.6, paint(rgb('#8ab0ff')))
      put(BOX, 0, 0, 1.6, 1.4, 0.3, 0.3, rgb('#8ad8ff'), 1)
      break
    }
    case 'hunter': {
      const put = parts(scene, foe.x, foe.y, foe.z, 0, 0, Math.sin(foe.age * 3) * 0.4)
      put(PYRAMID, 0, 0, 0, 2.2, 0.8, 3.4, paint(rgb('#5a1a20')))
      put(BOX, 0, 0.3, 0.2, 0.9, 0.5, 1.3, paint(rgb('#2a0a10')))
      put(BOX, 0, 0, -1.9, 1, 0.4, 0.3, rgb('#ff4a3a'), 1)
      break
    }
    case 'ice': {
      const size = foe.s.size ?? foe.r
      const spin = (foe.s.spin ?? 0) + time * 0.6
      scene.add(BOX, foe.x, foe.y, foe.z, size * 1.7, size * 1.5, size * 1.6, paint(C.ice), spin, spin * 0.7, 0.4)
      scene.add(PYRAMID, foe.x, foe.y + size * 0.6, foe.z, size, size * 1.2, size, paint(rgb('#e8f8ff')), spin, 0, spin * 0.3)
      break
    }
    case 'strike': {
      // Glowing where it will come down, then a column of white fire from the clouds to the sea.
      if (!foe.s.struck) {
        const k = 1 - Math.max(0, foe.s.warn ?? 0)
        see.add(POST, foe.x, 20, foe.z, 4.5, 46, 4.5, rgb('#8ab0ff'), 0, 0, 0, 0.1 + 0.25 * k * (0.6 + 0.4 * Math.sin(time * 40)), 1)
        see.add(POST, foe.x, 0.5, foe.z, 6, 0.4, 6, rgb('#c8d8ff'), 0, 0, 0, 0.3 + 0.4 * k, 1)
      } else {
        for (let k = 0; k < 8; k++) {
          const jag = Math.sin(time * 60 + k * 2.1) * 1.1
          scene.add(BOX, foe.x + jag, (k + 0.5) * 5.5, foe.z, 0.9, 6, 0.9, rgb('#ffffff'), 0, 0, jag * 0.2, 1, 1)
        }
        see.add(POST, foe.x, 22, foe.z, 7, 46, 7, rgb('#a8c8ff'), 0, 0, 0, 0.4, 1)
      }
      break
    }
    case 'thunderhead': {
      // A black ship in a knot of storm cloud, its eye open once the rods are gone.
      for (let k = 0; k < 5; k++) {
        const a = k * 1.3 + time * 0.3
        see.add(BALL, foe.x + Math.cos(a) * 7, foe.y + Math.sin(a * 1.7) * 2.5 + 3.5, foe.z - 4 + Math.sin(a) * 3, 11, 6, 9, rgb('#7a849c'), 0, 0, 0, 0.5, 0)
      }
      const put = parts(scene, foe.x, foe.y, foe.z, Math.PI, 0, Math.sin(time) * 0.05)
      put(BOX, 0, 0, 0, 10, 3.6, 12, paint(rgb('#3a4252')))
      put(WEDGE, 0, 0, -7.5, 10, 3.6, 3, paint(rgb('#3a4252')), 0, 1, true)
      put(BOX, 0, 2.2, 1, 6, 1.2, 6, paint(rgb('#2a303c')))
      // A row of lit windows along each side, and the eye at the front: shut, or wide and blazing.
      for (const side of [-1, 1]) for (let k = 0; k < 4; k++) put(BOX, side * 5.05, 0.4, -4 + k * 2.6, 0.1, 0.6, 1.2, rgb('#ffe9a0'), 1)
      put(BALL, 0, 0.3, -7.6, foe.armored ? 2.4 : 4.2, foe.armored ? 1 : 3.2, 1.6, foe.armored ? rgb('#4a5a80') : rgb('#e0ecff'), foe.armored ? 0.4 : 1)
      if (!foe.armored) see.add(BALL, foe.x, foe.y, foe.z + 7.6, 9, 7, 3, rgb('#a8c8ff'), 0, 0, 0, 0.3 + 0.15 * Math.sin(time * 25), 1)
      if (!foe.armored && Math.floor(time * 12) % 3 === 0) see.add(BALL, foe.x, foe.y, foe.z, 18, 11, 18, rgb('#c8d8ff'), 0, 0, 0, 0.2, 1)
      // While its rods stand, arcs of lightning crackle between them and the hull.
      if (foe.armored) {
        for (const rod of run.foes) {
          if (rod.owner !== foe.id || rod.kind !== 'rod' || rod.dead || Math.floor(time * 14 + rod.id) % 3) continue
          const mx = (rod.x + foe.x) / 2
          const my = (rod.y + 2.8 + foe.y) / 2
          const length = Math.hypot(rod.x - foe.x, rod.y + 2.8 - foe.y)
          see.add(BOX, mx, my, (rod.z + foe.z) / 2, length, 0.25, 0.25, rgb('#e0ecff'), 0, 0, -Math.atan2(rod.y + 2.8 - foe.y, rod.x - foe.x), 0.9, 1)
        }
      }
      break
    }
    case 'rod': {
      scene.add(TUBE, foe.x, foe.y, foe.z, 1, 5, 1, paint(rgb('#6a6e7a')))
      scene.add(BALL, foe.x, foe.y + 2.8, foe.z, 1.8, 1.8, 1.8, rgb('#a8c8ff'), 0, 0, 0, 1, 0.6 + 0.4 * Math.sin(time * 20 + foe.id))
      break
    }
    case 'rimeworm': {
      const put = parts(scene, foe.x, foe.y, foe.z, Math.PI + Math.sin(foe.age * 0.55) * 0.4, 0, Math.sin(foe.age * 0.9) * 0.2)
      put(BALL, 0, 0, 0, 7, 6, 8, paint(rgb('#d8eef8')))
      put(BOX, 0, -1.6, -3.4, 5, 1.2, 3, paint(rgb('#8ab8d8')))
      for (const side of [-1, 1]) {
        put(BALL, side * 1.8, 1.2, -3.4, 1.2, 1.2, 0.8, foe.armored ? rgb('#3a6a8a') : rgb('#5affff'), foe.armored ? 0.3 : 1)
        put(CONE, side * 2.4, 3.6, 1, 0.9, 3, 0.9, paint(C.ice))
      }
      break
    }
    case 'segment':
    case 'node': {
      const k = foe.s.k ?? 1
      const size = 6.2 - k * 0.35
      scene.add(BALL, foe.x, foe.y, foe.z, size, size * 0.85, size, paint(foe.kind === 'node' ? rgb('#5ae8ff') : rgb('#b8d8e8')), 0, 0, 0, 1, foe.kind === 'node' ? 0.8 : 0)
      scene.add(CONE, foe.x, foe.y + size * 0.5, foe.z, 0.8, 2.4, 0.8, rgb('#e8f8ff'))
      break
    }
    case 'sovereign': {
      // A great mask on a throne of light; behind it, once bare, a burning heart.
      const put = parts(scene, foe.x, foe.y, foe.z, Math.PI, 0, Math.sin(time * 0.5) * 0.06)
      if (foe.armored) {
        put(BOX, 0, 0, 0, 11, 13, 3, paint(rgb('#d8c8a0')))
        put(BOX, 0, -3.8, -1.6, 4, 0.6, 0.3, rgb('#2a0a10'))
        put(PYRAMID, 0, 9, 0, 11, 5, 3, paint(C.gold))
        for (const side of [-1, 1]) put(PYRAMID, side * 4.5, 8, 0, 2.6, 4, 2.6, paint(C.gold))
      } else {
        const pulse = 1 + Math.sin(time * 7) * 0.08
        put(BALL, 0, 0, 0, 10 * pulse, 10 * pulse, 10 * pulse, paint(rgb('#ff3a6a')), 0.9)
        put(BOX, 0, 0, 0, 14, 1, 1, paint(C.flesh), 0, 1)
        see.add(BALL, foe.x, foe.y, foe.z, 18, 18, 18, rgb('#ff6a9a'), 0, 0, 0, 0.18, 1)
      }
      for (let k = 0; k < 6; k++) see.add(BOX, foe.x, foe.y, foe.z - 1, 22, 0.3, 0.3, rgb('#ffb0d0'), 0, 0, (k * Math.PI) / 6 + time * 0.25, 0.55, 1)
      break
    }
    case 'eye': {
      scene.add(BALL, foe.x, foe.y, foe.z, 3.4, 2.2, 1.4, paint(rgb('#fff6e8')))
      const dx = Math.max(-0.6, Math.min(0.6, (ship.x - foe.x) * 0.05))
      const dy = Math.max(-0.4, Math.min(0.4, (ship.y - foe.y) * 0.05))
      scene.add(BALL, foe.x + dx, foe.y + dy, foe.z + 0.6, 1.3, 1.3, 0.5, rgb('#ff2a4a'), 0, 0, 0, 1, 1)
      break
    }
    case 'hand': {
      const side = foe.s.side ?? 1
      const put = parts(scene, foe.x, foe.y, foe.z, Math.PI, 0, side * 0.3)
      put(BOX, 0, 0, 0, 5, 4, 2, paint(rgb('#d8c8a0')))
      for (let k = 0; k < 4; k++) put(BOX, -1.8 + k * 1.2, 3, -0.4, 0.8, 2.6 + (k === 1 || k === 2 ? 0.6 : 0), 0.8, paint(rgb('#d8c8a0')))
      put(BOX, side * 2.8, -0.6, 0, 1, 2.2, 0.9, paint(rgb('#d8c8a0')))
      put(BALL, 0, 0, -1.2, 1.4, 1.4, 0.4, rgb('#ff3a6a'), 1)
      break
    }
    case 'panel':
      scene.add(BOX, foe.x, foe.y, foe.z, 4, 4, 0.8, paint(rgb('#6a5a80')), 0, 0, foe.age)
      scene.add(BOX, foe.x, foe.y, foe.z + 0.45, 2, 2, 0.1, rgb('#ff8a3a'), 0, 0, foe.age, 1, 1)
      break
  }
}
