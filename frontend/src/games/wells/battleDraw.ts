import { foeSprite, shade } from './art'
import { battleBack } from './battleArt'
import { bayer } from './shading'
import { impactTime, type Battle, type Deed, type Unit } from './battle'
import { ELEMENT_COLOR, FOES, type FoeId, type Ground } from './data'
import { VIEW_H, VIEW_W } from './logic'
import type { LookId } from './world'

/**
 * A battle drawn: a field in perspective that the camera circles, the foes on their ground, the
 * party seen from behind, and each deed with its light, its sparks and its numbers.
 */

type Ctx = CanvasRenderingContext2D

const box = (c: Ctx, color: string, x: number, y: number, w: number, h: number) => {
  c.fillStyle = color
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}
function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** What the screen marks for the player: the foe or hero an order aims at, or all of a side. */
export type Aim = { side: 'hero' | 'foe'; index: number; all?: boolean } | undefined

// ── The battlefield ───────────────────────────────────────────────────────
//
// The fight stands on a round field seen in perspective. A camera circles it, slowly while orders
// are given, and swings towards whoever acts; the ground is drawn a row at a time from a texture of
// the place (as the old handhelds' scaled backgrounds were), the horizon is a panorama that turns
// with the camera, and every foe and hero is placed through the same projection.

/** Foes that hover off the ground. */
const FLYING = new Set(['bat', 'harpy', 'wraith', 'imp', 'hollow'])

type Palette = {
  sky: [string, string, string]
  haze: string
  far: [string, string]
  mid: [string, string]
  ground: [string, string, string, string]
  arena: [string, string]
  accent: string
  props: 'hills' | 'trees' | 'pillars' | 'rocks' | 'crystals' | 'spires' | 'void' | 'dunes' | 'waves'
  under?: boolean
  stars?: string
}

const PALETTES: Record<Ground, Palette> = {
  plains: { sky: ['#4a78a8', '#8ab0c8', '#dcd2b0'], haze: '#b8c0a8', far: ['#5a6a88', '#76849c'], mid: ['#34502c', '#4a683a'], ground: ['#2e4422', '#42602e', '#5a7a3a', '#7a8a4a'], arena: ['#6a5638', '#8a7048'], accent: '#a89a5a', props: 'hills' },
  peak: { sky: ['#5a7aa0', '#9ab8d4', '#e8eef4'], haze: '#d8e2ec', far: ['#8a98b0', '#c8d4e4'], mid: ['#6a7890', '#e8eef4'], ground: ['#a8b4c4', '#c4ced8', '#dce4ec', '#f4f8fc'], arena: ['#8a96a8', '#a8b4c4'], accent: '#ffffff', props: 'hills' },
  forest: { sky: ['#1e3428', '#4a6a4e', '#a8b48a'], haze: '#6a8a64', far: ['#1a2e22', '#24402c'], mid: ['#1a3020', '#2a4a2c'], ground: ['#1e3018', '#2c4422', '#3e5a2c', '#5a6a34'], arena: ['#4a3e2a', '#5e4e34'], accent: '#7a8a3a', props: 'trees' },
  coast: { sky: ['#3e6e9e', '#7aa4c4', '#e4d8bc'], haze: '#c8c8b8', far: ['#2e5a7a', '#3e6e8e'], mid: ['#3a6a8a', '#5a8aa4'], ground: ['#8a7650', '#a89068', '#c4ac80', '#d8c498'], arena: ['#7a6a48', '#968260'], accent: '#e8dcb8', props: 'waves' },
  grotto: { sky: ['#040a12', '#0a1a28', '#16344a'], haze: '#1a3a50', far: ['#0a1824', '#12283a'], mid: ['#14304a', '#1e4462'], ground: ['#14222e', '#1e323e', '#2a4450', '#3a5a64'], arena: ['#24384a', '#30485a'], accent: '#5ad8f0', props: 'crystals', under: true, stars: '#5ad8f0' },
  volcano: { sky: ['#140604', '#3a120a', '#7a2a12'], haze: '#5a2214', far: ['#2a0e08', '#3e180e'], mid: ['#2e1610', '#44221a'], ground: ['#24140e', '#3a2418', '#4e3222', '#664430'], arena: ['#3e2a20', '#523828'], accent: '#ff6a2a', props: 'rocks', under: true },
  waste: { sky: ['#b0703e', '#d8a06a', '#f0d4a0'], haze: '#e0c090', far: ['#a87a54', '#c09068'], mid: ['#b88a5c', '#cca070'], ground: ['#8a6a40', '#a8844e', '#c09c60', '#d4b478'], arena: ['#7e6038', '#987448'], accent: '#e8d4a0', props: 'dunes' },
  spire: { sky: ['#0e2a3a', '#2a6a80', '#9ad0d8'], haze: '#2a5a68', far: ['#0e2630', '#163644'], mid: ['#1a4250', '#245a6a'], ground: ['#5a4a30', '#7a6440', '#987c50', '#b89a64'], arena: ['#3a6a78', '#5a9aa8'], accent: '#9af4ff', props: 'crystals', stars: '#e8fbff' },
  cellar: { sky: ['#08070c', '#14121a', '#24202c'], haze: '#24202c', far: ['#18161e', '#22202a'], mid: ['#2a2834', '#363440'], ground: ['#1e1c24', '#2a2832', '#363440', '#46424e'], arena: ['#302e38', '#3c3a46'], accent: '#6a6676', props: 'pillars', under: true, stars: '#4a4658' },
  crown: { sky: ['#08041a', '#1e1240', '#4a2e6a'], haze: '#3a2858', far: ['#140c2c', '#20163e'], mid: ['#24184a', '#30225a'], ground: ['#1a1430', '#262040', '#342c52', '#463c68'], arena: ['#2e2648', '#3e3460'], accent: '#c8a040', props: 'spires', stars: '#e0d0ff' },
  void: { sky: ['#000000', '#0c0414', '#2a0a30'], haze: '#1a0620', far: ['#06020a', '#0e0616'], mid: ['#120818', '#1c0c26'], ground: ['#08040e', '#100818', '#180e24', '#24143a'], arena: ['#140a20', '#20102e'], accent: '#ff4aa8', props: 'void', stars: '#ff8ad8' },
}

const HORIZON = 66
const FOCAL = 300
const CAM_HEIGHT = 46
const CAM_DIST = 160
/** The distances foes and heroes are drawn at their own size. */
const FOE_DEPTH = 330
const HERO_DEPTH = 115

/** Where the camera is: its angle round the field and how far back it stands. */
const cam = { angle: -0.1, dist: CAM_DIST, time: -1 }
/** The point the camera turns round: nearer the party than the foes, so the party stays in view. */
const PIVOT_Z = -45

function aimCamera(b: Battle) {
  const deed = b.deed
  let angle = -0.08 + Math.sin(b.time * 0.3) * 0.11
  let dist = CAM_DIST
  if (deed) {
    const k = Math.min(1, b.deedTime / Math.max(0.2, deed.length))
    if (deed.fx === 'summon') angle = -0.08 + Math.sin(k * Math.PI) * 0.7, dist = CAM_DIST + 40
    else if (deed.actor.side === 'foe') angle = 0.1 + foeX(b, deed.actor.index) * 0.0015, dist = CAM_DIST + 6
    else if (deed.fx === 'slash' || deed.fx === 'bite') angle = -0.2, dist = CAM_DIST - 6
    else angle = -0.24, dist = CAM_DIST + 12
  }
  if (b.phase === 'intro') angle = -0.5 + (1 - b.intro / 1.1) * 0.42
  // Eased, once a frame.
  if (cam.time < 0 || b.time < cam.time) cam.angle = angle, cam.dist = dist
  const step = Math.min(1, (b.time - cam.time) * 3.2)
  cam.angle += (angle - cam.angle) * step
  cam.dist += (dist - cam.dist) * step
  cam.time = b.time
}

type View = { x: number; y: number; depth: number; scale: number }

/** A point on the ground (world x, z) as the camera sees it; [height] lifts it off the ground. */
function project(wx: number, wz: number, height = 0): View {
  const fx = Math.sin(cam.angle)
  const fz = Math.cos(cam.angle)
  const rx = fz
  const rz = -fx
  const relX = wx + fx * cam.dist
  const relZ = wz - PIVOT_Z + fz * cam.dist
  const depth = Math.max(20, relX * fx + relZ * fz)
  const lateral = relX * rx + relZ * rz
  return { x: VIEW_W / 2 + (lateral * FOCAL) / depth, y: HORIZON + ((CAM_HEIGHT - height) * FOCAL) / depth, depth, scale: FOCAL / depth }
}

function foeX(b: Battle, index: number) {
  const n = b.foes.length
  const gap = Math.min(58, 176 / Math.max(1, n))
  return -12 - ((n - 1) * gap) / 2 + index * gap
}

/** Where a foe stands on the field. */
function foeWorld(b: Battle, index: number) {
  return { x: foeX(b, index), z: 40 + (index % 2) * 16 }
}

function heroWorld(b: Battle, index: number) {
  const n = b.heroes.length
  return { x: 22 - ((n - 1) * 17) / 2 + index * 17, z: -95 + (index % 2) * 3 }
}

/** Where each foe stands (its feet, on the screen) and how big it is drawn. */
export function foeSpot(b: Battle, index: number) {
  const w = foeWorld(b, index)
  const v = project(w.x, w.z)
  return { ...v, size: v.depth ? FOE_DEPTH / v.depth : 1 }
}

export function heroSpot(b: Battle, index: number) {
  const w = heroWorld(b, index)
  const v = project(w.x, w.z)
  return { ...v, size: HERO_DEPTH / v.depth }
}

/** Draws a sprite with its feet at [x], [y], at [size] times its own size. */
function drawSprite(c: Ctx, sprite: HTMLCanvasElement, x: number, y: number, size: number, alpha = 1) {
  const w = Math.round(sprite.width * size)
  const h = Math.round(sprite.height * size)
  if (alpha < 1) c.globalAlpha = alpha
  c.drawImage(sprite, Math.round(x - w / 2), Math.round(y - h), w, h)
  c.globalAlpha = 1
  return { left: x - w / 2, top: y - h, w, h }
}

function shadowAt(c: Ctx, x: number, y: number, width: number) {
  c.fillStyle = '#0000005a'
  c.beginPath()
  c.ellipse(Math.round(x), Math.round(y), Math.max(3, width), Math.max(1.5, width * 0.28), 0, 0, Math.PI * 2)
  c.fill()
}

export function drawBattle(c: Ctx, b: Battle, aim: Aim, flashLevel: number) {
  const t = b.time
  const deed = b.deed
  aimCamera(b)
  let shake = 0
  if (deed && b.deedTime > impactTime(deed) - 0.05 && b.deedTime < impactTime(deed) + 0.35) {
    const strong = deed.fx === 'summon' || deed.fx === 'quakeAll' || deed.fx === 'spire' || deed.fx === 'roots' || deed.fx === 'sun' || deed.fx === 'void' || deed.fx === 'wave'
    shake = Math.sin(t * 70) * (strong ? 4 : 1.5)
  }
  c.save()
  c.translate(Math.round(shake), 0)
  drawSky(c, b.ground, t)
  drawGround(c, b.ground, t)

  const intro = b.phase === 'intro' ? b.intro / 1.1 : 0
  type Drawn = { depth: number; draw: () => void }
  const drawn: Drawn[] = []

  // Foes.
  b.foes.forEach((foe, i) => {
    const data = FOES[foe.id as FoeId]
    const fallen = foe.hp <= 0 && foe.shownHp <= 0
    if (fallen && foe.hit > 0.8) return
    const w = foeWorld(b, i)
    let wx = w.x - intro * 160
    let wz = w.z
    let lift = FLYING.has(data.look) ? 12 + Math.sin(t * 3 + i) * 3 : 0
    if (deed?.actor.side === 'foe' && deed.actor.index === i) {
      // The foe springs at the party and back.
      const k = Math.min(1, b.deedTime / (deed.length * 0.4))
      const lunge = Math.sin(k * Math.PI)
      const target = deed.outcomes[0]
      const to = target?.side === 'hero' ? heroWorld(b, target.index) : { x: wx, z: wz - 60 }
      wx += (to.x - wx) * lunge * 0.45
      wz += (to.z - wz) * lunge * 0.45
      lift += lunge * 8
    }
    if (foe.hit < 0.35 && foe.hp >= 0) wx += Math.sin(foe.hit * 60) * 2
    const ground = project(wx, wz)
    const v = project(wx, wz, lift)
    const sprite = foeSprite(data.look, data.colors, Math.floor(t * 2 + i) % 2)
    // Big foes are kept under the top of the screen.
    const size = Math.min(FOE_DEPTH / ground.depth, (v.y - 10) / sprite.height)
    drawn.push({ depth: ground.depth, draw: () => {
      shadowAt(c, ground.x, ground.y, sprite.width * size * 0.36)
      if (fallen) {
        // A fallen foe flashes and sinks away in bands.
        const k = foe.hit / 0.8
        const wd = Math.round(sprite.width * size)
        const hd = Math.round(sprite.height * size)
        c.globalAlpha = 1 - k
        c.drawImage(sprite, 0, 0, sprite.width, sprite.height * (1 - k), Math.round(v.x - wd / 2), Math.round(v.y - hd + hd * k), wd, Math.max(1, Math.round(hd * (1 - k))))
        c.globalAlpha = 1
        return
      }
      const box2 = drawSprite(c, sprite, v.x, v.y, size)
      if (foe.hit < 0.12) {
        c.globalCompositeOperation = 'lighter'
        drawSprite(c, sprite, v.x, v.y, size, 0.7)
        c.globalCompositeOperation = 'source-over'
      }
      if (foe.status.poison) box(c, '#8ae84a', v.x - 2, box2.top - 6 + Math.sin(t * 4) * 2, 4, 4)
      if (foe.status.stun) for (let k = 0; k < 3; k++) box(c, '#ffe85a', v.x + Math.cos(t * 4 + k * 2) * 10, box2.top - 4 + Math.sin(t * 4 + k * 2) * 3, 2, 2)
      if (aim && aim.side === 'foe' && (aim.all || aim.index === i)) drawCursor(c, v.x, box2.top - 4, t)
    } })
  })

  // Saffra at the party's side in the last fights.
  if (b.ally === 'saffra') {
    const ground = project(-36, -92)
    drawn.push({ depth: ground.depth, draw: () => {
      shadowAt(c, ground.x, ground.y, 12)
      drawSprite(c, battleBack('saffra', Math.floor(t * 2) % 4), ground.x, ground.y + 2, HERO_DEPTH / ground.depth)
    } })
  }

  // Heroes from behind.
  b.heroes.forEach((hero, i) => {
    const w = heroWorld(b, i)
    let wx = w.x
    let wz = w.z + intro * -40
    const asking = b.phase === 'orders' && b.asking === i
    const acting = deed?.actor.side === 'hero' && deed.actor.index === i
    let lift = 0
    if (acting && (deed.fx === 'slash' || deed.fx === 'bite')) {
      // A run at the foe, a blow, and back.
      const k = Math.min(1, b.deedTime / (deed.length * 0.55))
      const lunge = Math.sin(k * Math.PI)
      const target = deed.outcomes[0]
      const to = target?.side === 'foe' ? foeWorld(b, target.index) : { x: wx, z: wz + 60 }
      wx += (to.x - wx) * lunge * 0.8
      wz += (to.z - 14 - wz) * lunge * 0.8
      lift = Math.sin(k * Math.PI * 2) > 0 ? Math.sin(k * Math.PI * 2) * 6 : 0
    } else if (acting) lift = 4
    else if (asking) lift = 3 + Math.sin(t * 6) * 1
    if (hero.hit < 0.35) wx += Math.sin(hero.hit * 60) * 1.5
    const ground = project(wx, wz)
    const v = project(wx, wz, lift)
    const size = HERO_DEPTH / ground.depth
    const frame = Math.floor(t * (asking ? 5 : 2) + i) % 4
    const sprite = battleBack(hero.id as LookId, frame)
    drawn.push({ depth: ground.depth, draw: () => {
      shadowAt(c, ground.x, ground.y, 13 * size)
      if (hero.hp <= 0) {
        // Down: kneeling, greyed.
        c.save()
        c.filter = 'grayscale(0.8) brightness(0.7)'
        const h = Math.round(sprite.height * size * 0.7)
        const wd = Math.round(sprite.width * size)
        c.drawImage(sprite, 0, 0, sprite.width, sprite.height * 0.7, Math.round(v.x - wd / 2), Math.round(v.y - h), wd, h)
        c.restore()
        return
      }
      if (acting && deed.fx !== 'slash') {
        // Casting: a glow round the hero in their art's colour.
        const color = ELEMENT_COLOR[deed.element ?? 'stone']
        c.globalCompositeOperation = 'lighter'
        const grad = c.createRadialGradient(v.x, v.y - 30 * size, 0, v.x, v.y - 30 * size, 40 * size)
        grad.addColorStop(0, `${color}88`)
        grad.addColorStop(1, `${color}00`)
        c.fillStyle = grad
        c.fillRect(v.x - 40 * size, v.y - 70 * size, 80 * size, 80 * size)
        c.globalCompositeOperation = 'source-over'
      }
      const box2 = drawSprite(c, sprite, v.x, v.y + 2, size)
      if (hero.hit < 0.12) {
        c.globalCompositeOperation = 'lighter'
        drawSprite(c, sprite, v.x, v.y + 2, size, 0.6)
        c.globalCompositeOperation = 'source-over'
      }
      if (aim && aim.side === 'hero' && (aim.all || aim.index === i)) drawCursor(c, v.x, box2.top + 2, t)
    } })
  })

  drawn.sort((p, q) => q.depth - p.depth)
  for (const d of drawn) d.draw()

  if (deed) drawDeed(c, b, deed)
  c.restore()
  drawGrain(c, b.ground === 'void' || b.ground === 'crown' ? 0.5 : 0.36)

  if (flashLevel > 0) {
    c.globalAlpha = Math.min(1, flashLevel)
    box(c, '#ffffff', 0, 0, VIEW_W, VIEW_H)
    c.globalAlpha = 1
  }
  if (b.phase === 'intro') {
    // The screen breaks open in shards as the fight begins.
    const k = Math.max(0, (b.intro - 0.55) / 0.55)
    c.fillStyle = '#000'
    for (let i = 0; i < 8; i++) {
      const h = VIEW_H / 8
      const reach = VIEW_W * Math.min(1, k * (1.4 - (i % 2) * 0.4))
      if (i % 2) c.fillRect(VIEW_W - reach, i * h, reach, h + 1)
      else c.fillRect(0, i * h, reach, h + 1)
    }
  }
}

function drawCursor(c: Ctx, x: number, y: number, t: number) {
  const bob = Math.round(Math.sin(t * 8) * 2)
  const cx = Math.round(x)
  const cy = Math.round(y) - 8 + bob
  box(c, '#1c1424', cx - 5, cy - 1, 11, 3)
  for (let i = 0; i < 5; i++) box(c, '#1c1424', cx - 4 + i, cy + 1 + i, 9 - i * 2, 1)
  box(c, '#ffd86a', cx - 4, cy, 9, 1)
  for (let i = 0; i < 4; i++) box(c, i < 2 ? '#ffd86a' : '#d89a3a', cx - 3 + i, cy + 1 + i, 7 - i * 2, 1)
}

// ── The sky and the horizon ────────────────────────────────────────────────

/** Smooth noise round the circle: [a] an angle, the same value every full turn. */
function ring(a: number, period: number, seed: number) {
  const u = (((a / (Math.PI * 2)) % 1) + 1) % 1 * period
  const i = Math.floor(u)
  const f = u - i
  const v0 = hash(((i % period) + seed * 131) * 1.7)
  const v1 = hash((((i + 1) % period) + seed * 131) * 1.7)
  const s = f * f * (3 - 2 * f)
  return v0 + (v1 - v0) * s
}

const rgbCache = new Map<string, [number, number, number]>()
function rgb(hex: string): [number, number, number] {
  let v = rgbCache.get(hex)
  if (!v) {
    v = [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)]
    rgbCache.set(hex, v)
  }
  return v
}
function mix(a: string, b: string, k: number) {
  const p = rgb(a)
  const q = rgb(b)
  return `rgb(${Math.round(p[0] + (q[0] - p[0]) * k)},${Math.round(p[1] + (q[1] - p[1]) * k)},${Math.round(p[2] + (q[2] - p[2]) * k)})`
}

/** A band of sky, dithered between its two colours as the old screens did. */
function ditherBand(c: Ctx, top: number, height: number, from: string, to: string) {
  const steps = 6
  for (let s = 0; s < steps; s++) {
    const y0 = Math.round(top + (height * s) / steps)
    const y1 = Math.round(top + (height * (s + 1)) / steps)
    c.fillStyle = mix(from, to, s / steps)
    c.fillRect(0, y0, VIEW_W, y1 - y0)
    // A checker of the next shade on the band's lower rows.
    c.fillStyle = mix(from, to, (s + 1) / steps)
    for (let y = y1 - 2; y < y1; y++) for (let x = (y & 1); x < VIEW_W; x += 2) c.fillRect(x, y, 1, 1)
  }
}

function drawSky(c: Ctx, ground: Ground, t: number) {
  const p = PALETTES[ground]
  ditherBand(c, 0, HORIZON * 0.55, p.sky[0], p.sky[1])
  ditherBand(c, HORIZON * 0.55, HORIZON * 0.45 + 1, p.sky[1], p.sky[2])
  const column = (x: number) => cam.angle + Math.atan((x - VIEW_W / 2) / FOCAL)
  const screenOf = (a: number) => {
    let d = a - cam.angle
    d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI
    if (Math.abs(d) > 0.9) return undefined
    return VIEW_W / 2 + Math.tan(d) * FOCAL
  }

  if (p.stars) {
    for (let i = 0; i < 70; i++) {
      const x = screenOf(hash(i) * Math.PI * 2)
      if (x === undefined) continue
      c.globalAlpha = 0.35 + Math.sin(t * 2 + i) * 0.3
      box(c, p.stars, x, hash(i + 7) * HORIZON * 0.8, 1, 1)
    }
    c.globalAlpha = 1
  }
  if (ground === 'waste' || ground === 'plains' || ground === 'coast' || ground === 'peak') {
    // The sun low in the haze, and long clouds drifting.
    const sx = screenOf(0.9)
    if (sx !== undefined) {
      const sun = c.createRadialGradient(sx, 22, 2, sx, 22, 46)
      sun.addColorStop(0, '#fff4d0')
      sun.addColorStop(0.2, '#ffe0a0aa')
      sun.addColorStop(1, '#ffd08000')
      c.fillStyle = sun
      c.fillRect(sx - 46, 0, 92, HORIZON)
    }
    for (let i = 0; i < 9; i++) {
      const x = screenOf(hash(i * 3) * Math.PI * 2 + t * 0.004)
      if (x === undefined) continue
      const y = 8 + hash(i * 5) * 34
      const w = 24 + hash(i * 7) * 30
      c.fillStyle = mix(p.sky[2], '#ffffff', 0.35)
      c.fillRect(Math.round(x - w / 2), Math.round(y), Math.round(w), 2)
      c.fillRect(Math.round(x - w / 3), Math.round(y - 2), Math.round(w * 0.55), 2)
      c.fillStyle = mix(p.sky[1], p.sky[2], 0.5)
      c.fillRect(Math.round(x - w / 2 + 3), Math.round(y + 2), Math.round(w - 6), 1)
    }
  }

  // Far ridges: a jagged line round the whole horizon, lit on its rim.
  const tall = p.under ? 34 : ground === 'crown' ? 26 : 20
  for (let x = 0; x < VIEW_W; x++) {
    const a = column(x)
    const hgt = (ring(a, 9, 1) * 0.6 + ring(a, 31, 2) * 0.3 + ring(a, 97, 3) * 0.1) * tall + 4
    const top = Math.round(HORIZON - hgt)
    c.fillStyle = p.far[0]
    c.fillRect(x, top, 1, HORIZON - top)
    c.fillStyle = p.far[1]
    c.fillRect(x, top, 1, 1)
    const slope = ring(a + 0.002, 31, 2) - ring(a - 0.002, 31, 2)
    if (slope > 0) c.fillRect(x, top + 1, 1, Math.min(4, Math.round(slope * 400)))
  }
  // Nearer: hills, trees, rocks or spires, also turning with the camera, but faster.
  for (let x = 0; x < VIEW_W; x++) {
    const a = column(x) * 1.25
    let hgt = 0
    switch (p.props) {
      case 'hills': case 'dunes': hgt = ring(a, 13, 5) * 9 + 2; break
      case 'trees': hgt = ring(a, 40, 6) * 10 + Math.abs(Math.sin(a * 60)) * 6 + 8; break
      case 'waves': hgt = 5; break
      default: hgt = ring(a, 20, 7) * 7 + 2
    }
    const top = Math.round(HORIZON - hgt)
    c.fillStyle = p.mid[0]
    c.fillRect(x, top, 1, HORIZON - top + 1)
    if ((x + top) % 3 === 0) {
      c.fillStyle = p.mid[1]
      c.fillRect(x, top, 1, 1)
    }
  }
  // Tall things standing round the field.
  const props = p.props === 'pillars' || p.props === 'spires' || p.props === 'crystals' || p.props === 'rocks'
  if (props) {
    for (let i = 0; i < 14; i++) {
      const x = screenOf((i / 14) * Math.PI * 2 + hash(i) * 0.2)
      if (x === undefined) continue
      const h = 18 + hash(i * 9) * 22
      const w = 6 + hash(i * 4) * 6
      if (p.props === 'crystals') {
        c.fillStyle = i % 2 ? '#1e6a8a' : '#2a8ab0'
        c.beginPath()
        c.moveTo(x - w / 2, HORIZON + 1)
        c.lineTo(x, HORIZON - h)
        c.lineTo(x + w / 2, HORIZON + 1)
        c.fill()
        c.globalAlpha = 0.5 + Math.sin(t * 2 + i) * 0.3
        box(c, '#b8f4ff', x - 1, HORIZON - h + 4, 1, h * 0.5)
        c.globalAlpha = 1
      } else if (p.props === 'rocks') {
        c.fillStyle = p.mid[0]
        c.beginPath()
        c.moveTo(x - w, HORIZON + 1)
        c.lineTo(x - w * 0.3, HORIZON - h)
        c.lineTo(x + w * 0.4, HORIZON - h * 0.8)
        c.lineTo(x + w, HORIZON + 1)
        c.fill()
        box(c, p.accent, x - w * 0.3, HORIZON - h + 2, 1, h * 0.6)
      } else {
        box(c, p.mid[0], x - w / 2, HORIZON - h, w, h + 1)
        box(c, p.mid[1], x - w / 2, HORIZON - h, 2, h + 1)
        box(c, p.mid[1], x - w / 2 - 2, HORIZON - h - 3, w + 4, 3)
        if (p.props === 'spires') {
          c.globalAlpha = 0.6 + Math.sin(t * 2 + i) * 0.3
          box(c, ['#e0a040', '#ff5a3c', '#b48cff', '#4cc8ff'][i % 4]!, x - 1, HORIZON - h + 6, 2, 4)
          c.globalAlpha = 1
        }
      }
    }
  }
  if (p.props === 'rocks') {
    box(c, '#ff5a1a', 0, HORIZON - 2, VIEW_W, 2)
    box(c, '#ffc23a', 0, HORIZON - 2, VIEW_W, 1)
  }
  if (p.props === 'void') {
    for (let i = 0; i < 5; i++) {
      const r = (t * 20 + i * 40) % 200
      c.strokeStyle = `rgba(255,74,168,${0.4 * (1 - r / 200)})`
      c.beginPath()
      c.ellipse(VIEW_W / 2, HORIZON, r * 1.6, r * 0.4, 0, 0, Math.PI * 2)
      c.stroke()
    }
  }
  if (p.under) {
    // A rock ceiling hanging over the field, with teeth.
    for (let x = 0; x < VIEW_W; x++) {
      const a = column(x) * 1.6
      const hgt = 6 + ring(a, 23, 8) * 10 + (ring(a, 90, 9) > 0.7 ? (ring(a, 90, 9) - 0.7) * 80 : 0)
      c.fillStyle = shade(p.far[0], -0.3)
      c.fillRect(x, 0, 1, Math.round(hgt))
      c.fillStyle = p.far[1]
      c.fillRect(x, Math.round(hgt), 1, 1)
    }
  }
}

// ── The ground ─────────────────────────────────────────────────────────────

const TEX = 256
const textures = new Map<Ground, Uint8ClampedArray>()

/** The ground of a place as a texture: earth of three tones dithered, tufts and stones, and the worn round field the fight is on. */
function groundTexture(ground: Ground): Uint8ClampedArray {
  let tex = textures.get(ground)
  if (tex) return tex
  const p = PALETTES[ground]
  tex = new Uint8ClampedArray(TEX * TEX * 3)
  const tones = p.ground.map(rgb)
  const arena = p.arena.map(rgb)
  const accent = rgb(p.accent)
  const noise = (x: number, y: number, size: number, seed: number) => {
    const gx = x / size
    const gy = y / size
    const ix = Math.floor(gx)
    const iy = Math.floor(gy)
    const fx = gx - ix
    const fy = gy - iy
    const n = TEX / size
    const v = (i: number, j: number) => hash((((i % n) + n) % n) * 57 + (((j % n) + n) % n) * 131 + seed * 977)
    const sx = fx * fx * (3 - 2 * fx)
    const sy = fy * fy * (3 - 2 * fy)
    return (v(ix, iy) * (1 - sx) + v(ix + 1, iy) * sx) * (1 - sy) + (v(ix, iy + 1) * (1 - sx) + v(ix + 1, iy + 1) * sx) * sy
  }
  const paved = ground === 'cellar' || ground === 'crown' || ground === 'spire'
  for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
    const n = noise(x, y, 32, 1) * 0.55 + noise(x, y, 8, 2) * 0.3 + hash(x * 7.1 + y * 13.3) * 0.15
    const level = n * 3 + (bayer(x, y) - 0.5) * 0.55
    let color = tones[Math.max(0, Math.min(3, Math.floor(level)))]!
    // The round field in the middle: worn, its edge broken.
    const dx = ((x + TEX / 2) % TEX) - TEX / 2
    const dy = ((y + TEX / 2) % TEX) - TEX / 2
    const r = Math.hypot(dx, dy) + (noise(x, y, 16, 3) - 0.5) * 18
    if (r < 92) color = arena[(noise(x, y, 6, 4) + bayer(x, y) * 0.4) > 0.75 ? 1 : 0]!
    else if (r < 100 && bayer(x, y) > (r - 92) / 8) color = arena[0]!
    if (paved && r > 100) {
      // Flagstones.
      const sx = (x + (Math.floor(y / 24) % 2) * 12) % 24
      if (y % 24 === 0 || sx === 0) color = tones[0]!
      else if (y % 24 === 1 || sx === 1) color = tones[3]!
    }
    const i = (y * TEX + x) * 3
    tex[i] = color[0]
    tex[i + 1] = color[1]
    tex[i + 2] = color[2]
  }
  // Tufts, stones, cracks.
  for (let k = 0; k < 900; k++) {
    const x = Math.floor(hash(k * 3.3) * TEX)
    const y = Math.floor(hash(k * 7.7) * TEX)
    const kind = hash(k * 1.9)
    const put = (px: number, py: number, c: [number, number, number]) => {
      const i = ((((py % TEX) + TEX) % TEX) * TEX + (((px % TEX) + TEX) % TEX)) * 3
      tex![i] = c[0]
      tex![i + 1] = c[1]
      tex![i + 2] = c[2]
    }
    if (kind < 0.55) {
      const tip = hash(k * 5.1) < 0.25 ? accent : tones[3]!
      put(x, y, tip)
      put(x + 1, y - 1, tip)
      put(x - 1, y - 1, tones[3]!)
      put(x, y + 1, tones[0]!)
    } else if (kind < 0.85) {
      put(x, y, tones[3]!)
      put(x + 1, y, tones[3]!)
      put(x, y + 1, tones[0]!)
      put(x + 1, y + 1, tones[0]!)
    } else {
      for (let j = 0; j < 7; j++) put(x + j, y + Math.round(Math.sin(j + k) * 1.5), tones[0]!)
    }
  }
  textures.set(ground, tex)
  return tex
}

let groundImage: ImageData | undefined
let groundCanvas: HTMLCanvasElement | undefined

function drawGround(c: Ctx, ground: Ground, t: number) {
  const rows = VIEW_H - HORIZON
  if (!groundCanvas) {
    groundCanvas = document.createElement('canvas')
    groundCanvas.width = VIEW_W
    groundCanvas.height = rows
    groundImage = groundCanvas.getContext('2d')!.createImageData(VIEW_W, rows)
  }
  const tex = groundTexture(ground)
  const out = groundImage!.data
  const haze = rgb(PALETTES[ground].haze)
  const fx = Math.sin(cam.angle)
  const fz = Math.cos(cam.angle)
  const camX = -fx * cam.dist
  const camZ = PIVOT_Z - fz * cam.dist
  const lava = ground === 'volcano'
  for (let row = 0; row < rows; row++) {
    const depth = (CAM_HEIGHT * FOCAL) / (row + 0.5)
    const fog = Math.min(0.55, Math.max(0, (depth - 400) / 2200))
    const step = depth / FOCAL
    // The row's left end, and how far each pixel goes along it.
    const lateral0 = -VIEW_W / 2 * step
    let wx = camX + fx * depth + fz * lateral0
    let wz = camZ + fz * depth - fx * lateral0
    const dx = fz * step
    const dz = -fx * step
    // Near the camera, a little darker (the foreground in shadow).
    const dim = 1 - Math.max(0, (row - rows * 0.75) / rows) * 0.6
    let o = row * VIEW_W * 4
    for (let x = 0; x < VIEW_W; x++) {
      const u = Math.floor(wx * 1.1) & (TEX - 1)
      const v = Math.floor((wz + 25) * 1.1) & (TEX - 1)
      const i = (v * TEX + u) * 3
      let r = tex[i]! * dim
      let g = tex[i + 1]! * dim
      let b = tex[i + 2]! * dim
      if (fog) {
        r += (haze[0] - r) * fog
        g += (haze[1] - g) * fog
        b += (haze[2] - b) * fog
      }
      out[o] = r
      out[o + 1] = g
      out[o + 2] = b
      out[o + 3] = 255
      o += 4
      wx += dx
      wz += dz
    }
  }
  groundCanvas.getContext('2d')!.putImageData(groundImage!, 0, 0)
  c.drawImage(groundCanvas, 0, HORIZON)
  if (lava) {
    // Lava glow breathing at the horizon.
    const glow = c.createLinearGradient(0, HORIZON, 0, HORIZON + 30)
    glow.addColorStop(0, `rgba(255,90,30,${0.35 + Math.sin(t * 2) * 0.1})`)
    glow.addColorStop(1, 'rgba(255,90,30,0)')
    c.fillStyle = glow
    c.fillRect(0, HORIZON, VIEW_W, 30)
  }
}

// ── Grit ───────────────────────────────────────────────────────────────────

let grainCanvas: HTMLCanvasElement | undefined

/** A fixed grain and a vignette over the picture: the screen of an old handheld, not a clean vector. */
export function drawGrain(c: Ctx, strength: number) {
  if (!grainCanvas) {
    grainCanvas = document.createElement('canvas')
    grainCanvas.width = VIEW_W
    grainCanvas.height = VIEW_H
    const g = grainCanvas.getContext('2d')!
    const image = g.createImageData(VIEW_W, VIEW_H)
    for (let i = 0; i < VIEW_W * VIEW_H; i++) {
      const x = i % VIEW_W
      const y = Math.floor(i / VIEW_W)
      const n = hash(i * 1.37)
      const v = n > 0.5 ? 255 : 0
      image.data[i * 4] = v
      image.data[i * 4 + 1] = v
      image.data[i * 4 + 2] = v
      image.data[i * 4 + 3] = Math.abs(n - 0.5) > 0.42 ? 26 : 0
      // The vignette, in the same picture.
      const ex = (x - VIEW_W / 2) / (VIEW_W / 2)
      const ey = (y - VIEW_H / 2) / (VIEW_H / 2)
      const edge = Math.max(0, Math.hypot(ex * 0.9, ey) - 0.72)
      if (edge > 0 && edge * 2.2 > bayer(x, y) * 0.9) {
        image.data[i * 4] = 0
        image.data[i * 4 + 1] = 0
        image.data[i * 4 + 2] = 0
        image.data[i * 4 + 3] = Math.min(150, 50 + edge * 260)
      }
    }
    g.putImageData(image, 0, 0)
  }
  c.globalAlpha = strength
  c.drawImage(grainCanvas, 0, 0)
  c.globalAlpha = 1
}

// ── Deeds ──────────────────────────────────────────────────────────────────

function unitPoint(b: Battle, side: 'hero' | 'foe', index: number) {
  if (side === 'foe') {
    const spot = foeSpot(b, index)
    const foe = FOES[b.foes[index]!.id as FoeId]
    const lift = FLYING.has(foe.look) ? 12 * spot.scale : 0
    const sprite = foeSprite(foe.look, foe.colors, 0)
    const height = sprite.height * Math.min(spot.size, (spot.y - lift - 10) / sprite.height)
    return { x: spot.x, y: spot.y - lift - height / 2, top: spot.y - lift - height, foot: spot.y }
  }
  const spot = heroSpot(b, index)
  const height = 60 * spot.size
  return { x: spot.x, y: spot.y - height * 0.55, top: spot.y - height, foot: spot.y }
}

function drawDeed(c: Ctx, b: Battle, deed: Deed) {
  const time = b.deedTime
  const impact = impactTime(deed)
  const from = unitPoint(b, deed.actor.side, deed.actor.index)
  const color = deed.element ? ELEMENT_COLOR[deed.element] : '#ffffff'
  const targets = deed.outcomes.map(o => ({ o, p: unitPoint(b, o.side, o.index) }))

  if (deed.fx === 'summon') drawSummon(c, b, deed)
  else {
    c.save()
    c.globalCompositeOperation = 'lighter'
    for (const [n, { p }] of targets.entries()) drawFx(c, deed.fx, from, p, time, impact, deed.length, color, n)
    c.restore()
  }

  // Numbers rise from each target once the blow lands.
  if (time > impact) {
    const k = Math.min(1, (time - impact) / 0.9)
    for (const { o, p } of targets) {
      const y = p.top - 2 - Math.sin(Math.min(1, k * 2) * Math.PI / 2) * 10
      if (o.miss) drawText(c, 'MISS', p.x, y, '#c8c8d8')
      else if (o.damage) drawText(c, String(o.damage), p.x, y, o.crit ? '#ffe85a' : '#ffffff', o.crit ? 3 : 2)
      else if (o.revived) drawText(c, 'UP', p.x, y, '#ffe85a')
      else if (o.heal) drawText(c, String(o.heal), p.x, y, '#7aff9a')
      else if (o.ap) drawText(c, String(o.ap), p.x, y, '#7ad8ff')
      else if (o.buff) drawText(c, o.buff.by > 0 ? `${o.buff.stat}+` : `${o.buff.stat}-`, p.x, y, o.buff.by > 0 ? '#7aff9a' : '#ff8a8a')
      if (o.status) drawText(c, o.status === 'poison' ? 'POISON' : 'STUN', p.x, y + 12, o.status === 'poison' ? '#9ae84a' : '#ffe85a', 1)
      if (o.cured) drawText(c, 'CURED', p.x, y + 12, '#7aff9a', 1)
    }
  }
}

function drawFx(c: Ctx, fx: Deed['fx'], from: { x: number; y: number }, to: { x: number; y: number; top: number; foot: number }, time: number, impact: number, length: number, color: string, n: number) {
  const k = time / length
  const before = Math.min(1, time / impact)
  const after = Math.max(0, (time - impact) / Math.max(0.01, length - impact))
  switch (fx) {
    case 'slash':
    case 'bite': {
      if (time < impact - 0.05) return
      const a = Math.min(1, (time - impact + 0.05) / 0.25)
      c.globalAlpha = 1 - after
      c.strokeStyle = fx === 'bite' ? '#ff6a6a' : '#ffffff'
      c.lineWidth = 2
      c.beginPath()
      if (fx === 'slash') {
        c.moveTo(to.x - 16, to.y - 16)
        c.lineTo(to.x - 16 + 32 * a, to.y - 16 + 32 * a)
        c.moveTo(to.x + 14, to.y - 14)
        c.lineTo(to.x + 14 - 28 * Math.max(0, a - 0.3) / 0.7, to.y - 14 + 28 * Math.max(0, a - 0.3) / 0.7)
      } else {
        for (let i = 0; i < 4; i++) {
          c.moveTo(to.x - 12 + i * 8, to.y - 14 + a * 8)
          c.lineTo(to.x - 8 + i * 8, to.y - 6 + a * 8)
          c.moveTo(to.x - 12 + i * 8, to.y + 14 - a * 8)
          c.lineTo(to.x - 8 + i * 8, to.y + 6 - a * 8)
        }
      }
      c.stroke()
      spark(c, to.x, to.y, after, '#fff4a0', 8, n)
      break
    }
    case 'fire':
    case 'fireAll': {
      if (time < impact) {
        // A ball of fire flies, trailing sparks.
        const x = from.x + (to.x - from.x) * before
        const y = from.y + (to.y - from.y) * before - Math.sin(before * Math.PI) * 30
        orb(c, x, y, 7, '#ff8a2a')
        for (let i = 1; i < 6; i++) {
          const bk = Math.max(0, before - i * 0.04)
          orb(c, from.x + (to.x - from.x) * bk, from.y + (to.y - from.y) * bk - Math.sin(bk * Math.PI) * 30, 5 - i * 0.7, '#ff5a1a')
        }
      } else {
        flames(c, to.x, to.foot, after, fx === 'fireAll' ? 1.3 : 1, n)
      }
      break
    }
    case 'sun': {
      const sx = to.x
      const sy = -30 + before * (to.y + 30)
      if (time < impact) orb(c, 160, sy, 26, '#ffd23a'), orb(c, 160, sy, 16, '#ffffff')
      else flames(c, to.x, to.foot, after, 1.8, n), orb(c, sx, to.y, 40 * (1 - after), '#ffb03a')
      break
    }
    case 'rocks':
    case 'quakeAll': {
      for (let i = 0; i < 7; i++) {
        const delay = (i / 7) * 0.4
        const r = Math.max(0, Math.min(1, (k - delay) * 2.2))
        if (r <= 0) continue
        const x = to.x - 18 + hash(i + n * 7) * 36
        const up = Math.sin(r * Math.PI) * (20 + hash(i * 3) * 16)
        rock(c, x, to.foot - up, 3 + hash(i) * 4)
      }
      if (time > impact) dust(c, to.x, to.foot, after)
      break
    }
    case 'spire': {
      const r = Math.max(0, Math.min(1, (time - impact * 0.6) / (impact * 0.4)))
      const h = r * 60 * (1 - after * 0.6)
      c.globalCompositeOperation = 'source-over'
      c.fillStyle = '#a8906a'
      c.beginPath()
      c.moveTo(to.x - 12, to.foot)
      c.lineTo(to.x, to.foot - h)
      c.lineTo(to.x + 12, to.foot)
      c.fill()
      c.fillStyle = '#d8c090'
      c.beginPath()
      c.moveTo(to.x - 12, to.foot)
      c.lineTo(to.x, to.foot - h)
      c.lineTo(to.x - 3, to.foot)
      c.fill()
      c.globalCompositeOperation = 'lighter'
      if (time > impact) dust(c, to.x, to.foot, after)
      break
    }
    case 'roots': {
      c.globalCompositeOperation = 'source-over'
      for (let i = 0; i < 6; i++) {
        const r = Math.max(0, Math.min(1, (k - i * 0.05) * 2))
        const x = to.x - 20 + i * 8
        c.strokeStyle = i % 2 ? '#6a4a2a' : '#4a8a3a'
        c.lineWidth = 3
        c.beginPath()
        c.moveTo(x, to.foot)
        c.quadraticCurveTo(x + Math.sin(i) * 14, to.foot - 30 * r, x + Math.cos(i) * 10, to.foot - 54 * r)
        c.stroke()
      }
      c.globalCompositeOperation = 'lighter'
      if (time > impact) spark(c, to.x, to.y, after, '#e0a040', 14, n)
      break
    }
    case 'bolt':
    case 'boltAll': {
      if (time < impact * 0.7) {
        c.globalAlpha = 0.3
        orb(c, to.x, to.top - 30, 10 * before, color)
        c.globalAlpha = 1
        return
      }
      if (after > 0.6) return
      c.strokeStyle = '#e8d8ff'
      c.lineWidth = 2
      for (let s = 0; s < 2; s++) {
        c.beginPath()
        let x = to.x + (s ? 6 : -4)
        c.moveTo(x, 0)
        for (let y = 0; y < to.foot; y += 10) {
          x += (hash(y + s * 31 + Math.floor(time * 30)) - 0.5) * 16
          c.lineTo(x, y)
        }
        c.lineTo(to.x, to.y)
        c.stroke()
      }
      orb(c, to.x, to.y, 14 * (1 - after), '#ffffff')
      break
    }
    case 'wind': {
      c.strokeStyle = '#d8c8ff'
      c.lineWidth = 1
      for (let i = 0; i < 4; i++) {
        c.globalAlpha = (1 - after) * 0.9
        c.beginPath()
        const r = 6 + i * 6
        const a0 = time * 14 + i
        c.arc(to.x, to.y - i * 4, r, a0, a0 + Math.PI * 1.3)
        c.stroke()
      }
      spark(c, to.x, to.y, k, '#ffffff', 10, n)
      break
    }
    case 'ice':
    case 'iceAll': {
      for (let i = 0; i < 6; i++) {
        const r = Math.max(0, Math.min(1, (k - i * 0.06) * 2))
        const x = to.x - 16 + hash(i + n * 5) * 32
        const y = -10 + r * (to.y + 10 + hash(i) * 10)
        shard(c, x, y, r < 1)
      }
      if (time > impact) {
        c.globalAlpha = 1 - after
        c.fillStyle = '#bff4ff'
        c.beginPath()
        c.moveTo(to.x - 14, to.foot)
        c.lineTo(to.x - 6, to.y - 10)
        c.lineTo(to.x, to.foot - 6)
        c.lineTo(to.x + 6, to.y - 14)
        c.lineTo(to.x + 14, to.foot)
        c.fill()
      }
      break
    }
    case 'wave': {
      const x = -60 + k * 440
      c.globalCompositeOperation = 'source-over'
      c.globalAlpha = 0.8
      c.fillStyle = '#2a8ad8'
      c.beginPath()
      c.moveTo(x - 80, VIEW_H)
      c.quadraticCurveTo(x - 20, 40, x + 30, 70)
      c.quadraticCurveTo(x, 100, x + 10, VIEW_H)
      c.fill()
      c.fillStyle = '#ffffff'
      for (let i = 0; i < 8; i++) box(c, '#ffffff', x + 20 - i * 6, 66 + i * 4 + Math.sin(time * 10 + i) * 2, 4, 2)
      c.globalAlpha = 1
      c.globalCompositeOperation = 'lighter'
      break
    }
    case 'heal':
    case 'healAll':
    case 'revive': {
      const col = fx === 'revive' ? '#ffe85a' : '#7affb0'
      if (fx === 'revive') {
        c.globalAlpha = Math.sin(Math.min(1, k) * Math.PI) * 0.6
        box(c, col, to.x - 8, 0, 16, to.foot)
        c.globalAlpha = 1
      }
      for (let i = 0; i < 12; i++) {
        const r = (k * 1.4 + hash(i + n) ) % 1
        c.globalAlpha = Math.sin(r * Math.PI)
        box(c, i % 3 ? col : '#ffffff', to.x - 14 + hash(i * 3 + n) * 28, to.foot - r * 50, 2, 2)
      }
      c.globalAlpha = 1
      break
    }
    case 'buff':
    case 'debuff': {
      for (let i = 0; i < 3; i++) {
        const r = (k + i / 3) % 1
        const y = fx === 'buff' ? to.foot - r * 44 : to.top + r * 44
        c.globalAlpha = Math.sin(r * Math.PI)
        arrow(c, to.x - 10 + i * 10, y, fx === 'buff' ? '#7aff9a' : '#ff6a6a', fx === 'buff')
      }
      c.globalAlpha = 1
      break
    }
    case 'spit': {
      if (time < impact) {
        const x = from.x + (to.x - from.x) * before
        const y = from.y + (to.y - from.y) * before - Math.sin(before * Math.PI) * 24
        orb(c, x, y, 5, '#8ae84a')
      } else spark(c, to.x, to.y, after, '#8ae84a', 12, n)
      break
    }
    case 'dark':
    case 'void': {
      const col = fx === 'void' ? '#ff4aa8' : '#9a5aff'
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + time * 3
        const r = (1 - before) * 40 + 6
        orb(c, to.x + Math.cos(a) * r, to.y + Math.sin(a) * r * 0.6, 4, col)
      }
      if (time > impact) {
        c.globalCompositeOperation = 'source-over'
        c.globalAlpha = (1 - after) * 0.8
        c.fillStyle = '#0a0414'
        c.beginPath()
        c.arc(to.x, to.y, 8 + after * (fx === 'void' ? 40 : 20), 0, Math.PI * 2)
        c.fill()
        c.strokeStyle = col
        c.lineWidth = 2
        c.stroke()
        c.globalAlpha = 1
        c.globalCompositeOperation = 'lighter'
      }
      break
    }
  }
  c.globalAlpha = 1
}

function orb(c: Ctx, x: number, y: number, r: number, color: string) {
  if (r <= 0) return
  const grad = c.createRadialGradient(x, y, 0, x, y, r * 2)
  grad.addColorStop(0, '#ffffff')
  grad.addColorStop(0.3, color)
  grad.addColorStop(1, `${color}00`)
  c.fillStyle = grad
  c.beginPath()
  c.arc(x, y, r * 2, 0, Math.PI * 2)
  c.fill()
}

function spark(c: Ctx, x: number, y: number, k: number, color: string, count: number, seed: number) {
  for (let i = 0; i < count; i++) {
    const a = hash(i + seed * 13) * Math.PI * 2
    const r = k * (10 + hash(i * 7) * 20)
    c.globalAlpha = 1 - k
    box(c, color, x + Math.cos(a) * r, y + Math.sin(a) * r, 2, 2)
  }
  c.globalAlpha = 1
}

function flames(c: Ctx, x: number, foot: number, k: number, size: number, seed: number) {
  for (let i = 0; i < 14; i++) {
    const r = (k * 1.5 + hash(i + seed)) % 1
    const fx = x - 14 * size + hash(i * 3 + seed) * 28 * size
    const fy = foot - r * 40 * size
    c.globalAlpha = (1 - k) * Math.sin(r * Math.PI)
    orb(c, fx, fy, (4 + hash(i) * 3) * size * (1 - r * 0.5), i % 3 ? '#ff5a1a' : '#ffd23a')
  }
  c.globalAlpha = 1
}

function rock(c: Ctx, x: number, y: number, r: number) {
  c.globalCompositeOperation = 'source-over'
  box(c, '#1c1424', x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2)
  box(c, '#a8906a', x - r, y - r, r * 2, r * 2)
  box(c, '#d8c090', x - r, y - r, r, r * 0.8)
  c.globalCompositeOperation = 'lighter'
}

function dust(c: Ctx, x: number, foot: number, k: number) {
  c.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 8; i++) {
    c.globalAlpha = (1 - k) * 0.6
    box(c, '#c8b898', x - 20 + i * 5 + Math.sin(i) * 3, foot - k * 16 - (i % 3) * 3, 5, 4)
  }
  c.globalAlpha = 1
  c.globalCompositeOperation = 'lighter'
}

function shard(c: Ctx, x: number, y: number, falling: boolean) {
  c.fillStyle = '#bff4ff'
  c.beginPath()
  c.moveTo(x, y + 8)
  c.lineTo(x - 3, y - 4)
  c.lineTo(x + 3, y - 4)
  c.fill()
  if (falling) box(c, '#ffffff', x - 1, y - 10, 1, 6)
}

function arrow(c: Ctx, x: number, y: number, color: string, up: boolean) {
  c.fillStyle = color
  c.beginPath()
  if (up) {
    c.moveTo(x, y - 5)
    c.lineTo(x - 4, y)
    c.lineTo(x + 4, y)
  } else {
    c.moveTo(x, y + 5)
    c.lineTo(x - 4, y)
    c.lineTo(x + 4, y)
  }
  c.fill()
  box(c, color, x - 1, up ? y : y - 5, 2, 5)
}

// ── Summons ────────────────────────────────────────────────────────────────

function drawSummon(c: Ctx, b: Battle, deed: Deed) {
  // The middle of the foes' ground, where the summon strikes.
  const centre = project(-12, 48)
  const FOE_FLOOR = centre.y
  const sway = centre.x - 140
  const t = b.deedTime
  const length = deed.length
  const impact = impactTime(deed)
  // The sky darkens, and the summon's colour floods in.
  const dim = Math.min(1, t / 0.5) * (1 - Math.max(0, (t - (length - 0.5)) / 0.5))
  c.globalAlpha = dim * 0.55
  box(c, '#000', 0, 0, VIEW_W, VIEW_H)
  c.globalAlpha = 1
  const color = deed.element ? ELEMENT_COLOR[deed.element] : '#ffffff'
  const cx = 140 + sway
  // A circle of runes first.
  if (t < impact) {
    c.save()
    c.globalCompositeOperation = 'lighter'
    c.strokeStyle = color
    c.lineWidth = 1
    c.globalAlpha = Math.min(1, t * 2)
    c.beginPath()
    c.ellipse(cx, FOE_FLOOR, 90 * Math.min(1, t), 16 * Math.min(1, t), 0, 0, Math.PI * 2)
    c.stroke()
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + t * 1.5
      box(c, color, cx + Math.cos(a) * 90 * Math.min(1, t), FOE_FLOOR + Math.sin(a) * 16 * Math.min(1, t), 3, 3)
    }
    c.restore()
  }
  const k = Math.max(0, Math.min(1, (t - 0.6) / (impact - 0.6)))
  switch (deed.summon) {
    case 'monolith': {
      // A great carved stone falls from the sky.
      const y = -120 + k * (FOE_FLOOR + 20)
      box(c, '#1c1424', cx - 32, y - 2, 64, 124)
      box(c, '#8a7a64', cx - 30, y, 60, 120)
      box(c, '#b8a888', cx - 30, y, 16, 120)
      box(c, '#5a4a3a', cx + 18, y, 12, 120)
      box(c, '#e0a040', cx - 6, y + 30, 12, 40)
      box(c, '#e0a040', cx - 16, y + 44, 32, 10)
      if (t > impact) dust(c, cx, FOE_FLOOR + 4, Math.min(1, (t - impact) / 1.2))
      break
    }
    case 'pyrehawk': {
      // A bird of flame sweeps across.
      const x = -80 + k * 400
      const y = 20 + Math.sin(k * Math.PI) * 70
      c.save()
      c.globalCompositeOperation = 'lighter'
      for (let i = 0; i < 20; i++) orb(c, x - i * 8, y + Math.sin(i * 0.6 + t * 8) * 4, 10 - i * 0.4, i % 2 ? '#ff5a1a' : '#ffd23a')
      for (const side of [-1, 1]) {
        c.fillStyle = '#ff8a2a'
        c.beginPath()
        c.moveTo(x, y)
        c.lineTo(x - 30, y + side * (30 + Math.sin(t * 12) * 10))
        c.lineTo(x - 50, y + side * 10)
        c.fill()
      }
      orb(c, x + 6, y, 12, '#ffffff')
      c.restore()
      if (t > impact) flames(c, cx, FOE_FLOOR, Math.min(1, (t - impact) / 1.2), 3, 1)
      break
    }
    case 'stormstag': {
      // A stag of light leaps and lightning follows its antlers down.
      const x = 300 - k * 160
      const y = 40 + Math.abs(Math.sin(k * Math.PI * 2)) * -20
      c.save()
      c.globalCompositeOperation = 'lighter'
      c.fillStyle = '#c8b0ff'
      c.beginPath()
      c.ellipse(x, y + 20, 26, 12, 0, 0, Math.PI * 2)
      c.fill()
      box(c, '#c8b0ff', x - 30, y + 10, 10, 10)
      for (const lx of [-16, -4, 10, 20]) box(c, '#a890ff', x + lx, y + 28, 3, 18)
      c.strokeStyle = '#ffffff'
      c.lineWidth = 2
      c.beginPath()
      c.moveTo(x - 26, y + 10)
      c.lineTo(x - 34, y - 10)
      c.lineTo(x - 40, y - 4)
      c.moveTo(x - 34, y - 10)
      c.lineTo(x - 30, y - 22)
      c.moveTo(x - 24, y + 8)
      c.lineTo(x - 18, y - 12)
      c.lineTo(x - 10, y - 8)
      c.stroke()
      if (t > impact - 0.1 && t < impact + 0.8) {
        for (const o of deed.outcomes) {
          const p = unitPoint(b, o.side, o.index)
          c.beginPath()
          let lx = p.x
          c.moveTo(lx, 0)
          for (let ly = 0; ly < p.foot; ly += 12) {
            lx += (hash(ly + Math.floor(t * 40)) - 0.5) * 20
            c.lineTo(lx, ly)
          }
          c.stroke()
        }
      }
      c.restore()
      break
    }
    case 'deepmaw': {
      // The sea rises, and a vast jaw closes on the foes.
      const rise = k
      c.globalAlpha = 0.85
      box(c, '#1a5aa8', 0, VIEW_H - rise * 110, VIEW_W, 110)
      for (let i = 0; i < 20; i++) box(c, '#8ad8ff', ((i * 17 + t * 40) % VIEW_W), VIEW_H - rise * 110 + Math.sin(i + t * 6) * 3, 8, 2)
      c.globalAlpha = 1
      if (t > impact - 0.3) {
        const close = Math.min(1, (t - impact + 0.3) / 0.3)
        for (const side of [-1, 1]) {
          c.fillStyle = '#2a4a6a'
          c.beginPath()
          const jy = FOE_FLOOR - 40 + side * (60 - close * 50)
          c.moveTo(cx - 110, jy)
          c.quadraticCurveTo(cx, jy + side * 30, cx + 110, jy)
          c.lineTo(cx + 110, jy + side * -40)
          c.lineTo(cx - 110, jy + side * -40)
          c.fill()
          for (let i = 0; i < 10; i++) {
            c.fillStyle = '#f4f0e0'
            c.beginPath()
            const tx = cx - 100 + i * 22
            c.moveTo(tx - 6, jy)
            c.lineTo(tx, jy + side * 14)
            c.lineTo(tx + 6, jy)
            c.fill()
          }
        }
      }
      break
    }
    case 'chorus': {
      // Four lights, one of each Well, spiral in and burst.
      c.save()
      c.globalCompositeOperation = 'lighter'
      const colors = ['#e0a040', '#ff5a3c', '#b48cff', '#4cc8ff']
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + t * 3
        const r = (1 - k) * 120 + 4
        for (let j = 0; j < 8; j++) orb(c, cx + Math.cos(a - j * 0.12) * (r + j * 3), 70 + Math.sin(a - j * 0.12) * (r + j * 3) * 0.5, 8 - j * 0.8, colors[i]!)
      }
      if (t > impact) {
        const e = Math.min(1, (t - impact) / 1.1)
        orb(c, cx, 80, 90 * e, '#ffffff')
      }
      c.restore()
      break
    }
  }
}

// ── Numbers ────────────────────────────────────────────────────────────────

const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
  '5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111',
  M: '101111111101101', I: '111010010010111', S: '011100010001110', U: '101101101101111', P: '110101110100100', O: '010101101101010',
  N: '110101101101101', T: '111010010010010', C: '011100100100011', R: '110101110101101', E: '111100110100111', D: '110101101101110',
  A: '010101111101101', G: '011100101101011', F: '111100110100100', '+': '000010111010000', '-': '000000111000000',
}

/** Writes [text] large in a pixel font with a dark edge, centred on [x]. */
export function drawText(c: Ctx, text: string, x: number, y: number, color: string, scale = 2) {
  const chars = text.toUpperCase().split('')
  const width = chars.length * 4 * scale - scale
  let left = Math.round(x - width / 2)
  const top = Math.round(y)
  for (const char of chars) {
    const glyph = GLYPHS[char]
    if (glyph) {
      for (let i = 0; i < 15; i++) {
        if (glyph[i] !== '1') continue
        const gx = left + (i % 3) * scale
        const gy = top + Math.floor(i / 3) * scale
        box(c, '#1c1424', gx - 1, gy - 1, scale + 2, scale + 2)
      }
      for (let i = 0; i < 15; i++) if (glyph[i] === '1') box(c, color, left + (i % 3) * scale, top + Math.floor(i / 3) * scale, scale, scale)
    }
    left += 4 * scale
  }
}

/** For the screen's tests: the units, in drawing order. */
export const unitsOf = (b: Battle): Unit[] => [...b.foes, ...b.heroes]
