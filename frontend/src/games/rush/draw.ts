import { RANGE, ROAD, soldierSpot, squadRadius, type Crate, type Enemy, type Game, type Gate } from './logic'

/** The screen, in pixels: upright, as a phone is held. */
export const W = 240
export const H = 400
/** The camera: behind the squad and high above it, looking up the road. */
const BEHIND = 7
const HEIGHT = 10
const FOCAL = 150
const HORIZON = 112

/** What the page adds to the game for the eye alone: sparks, numbers rising, a shake. */
export type View = {
  bits: { x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; color: string; size: number }[]
  pops: { x: number; y: number; z: number; text: string; color: string; life: number; big?: boolean }[]
  banner?: { text: string; sub?: string; color: string; life: number }
  shake: number
  /** The count on the squad's badge bumps when it changes. */
  bump: number
  time: number
}

type Point = { x: number; y: number; s: number }

function project(game: Game, x: number, y: number, z: number): Point | undefined {
  const dz = z - (game.z - BEHIND)
  if (dz < 0.8) return undefined
  const s = FOCAL / dz
  return { x: W / 2 + x * s, y: HORIZON + (HEIGHT - y) * s, s }
}

/** Where on the road, across it, a point of the screen lies at the squad's distance. */
export function roadX(screenX: number): number {
  return ((screenX - W / 2) * BEHIND) / FOCAL
}

const GOOD = { fill: 'rgba(40, 150, 255, 0.42)', edge: '#7fd0ff', post: '#1b5fd1', text: '#ffffff' }
const BAD = { fill: 'rgba(255, 50, 70, 0.42)', edge: '#ff9aa6', post: '#b3122b', text: '#ffffff' }

export const gateText = (gate: Pick<Gate, 'op' | 'value'>) =>
  gate.op === 'x' ? `×${gate.value}` : gate.op === '/' ? `÷${gate.value}` : gate.value >= 0 ? `+${gate.value}` : `−${-gate.value}`
export const gateGood = (gate: Pick<Gate, 'op' | 'value'>) => gate.op === 'x' || (gate.op === '+' && gate.value >= 0)

export function paint(context: CanvasRenderingContext2D, game: Game, view: View) {
  context.save()
  if (view.shake > 0) context.translate(Math.round(Math.sin(view.time * 70) * view.shake * 4), Math.round(Math.cos(view.time * 53) * view.shake * 3))
  scenery(context, game, view)
  road(context, game)
  things(context, game, view)
  context.restore()
  overlay(context, view)
}

function scenery(context: CanvasRenderingContext2D, game: Game, view: View) {
  const sky = context.createLinearGradient(0, 0, 0, HORIZON)
  sky.addColorStop(0, '#3fa9ff')
  sky.addColorStop(1, '#bfe8ff')
  context.fillStyle = sky
  context.fillRect(-8, -8, W + 16, HORIZON + 8)
  // Clouds drifting slowly by.
  context.fillStyle = 'rgba(255,255,255,0.85)'
  for (let n = 0; n < 4; n++) {
    const x = ((n * 83 + view.time * (4 + n)) % (W + 80)) - 40
    const y = 18 + n * 17
    context.fillRect(Math.round(x), y, 30 + n * 4, 5)
    context.fillRect(Math.round(x) + 6, y - 4, 16, 4)
  }
  // Far hills and towers.
  context.fillStyle = '#7cc4a0'
  for (let x = -8; x < W + 8; x += 4) {
    const h = 8 + Math.round(6 * Math.sin(x * 0.05) + 4 * Math.sin(x * 0.13 + 1))
    context.fillRect(x, HORIZON - h, 4, h)
  }
  context.fillStyle = '#5a9fc7'
  for (const [x, w, h] of [[22, 8, 22], [34, 6, 15], [180, 10, 26], [194, 6, 18], [206, 7, 12]] as const) context.fillRect(x, HORIZON - h, w, h)
  // Water on both sides, with ripples running by.
  const water = context.createLinearGradient(0, HORIZON, 0, H)
  water.addColorStop(0, '#5ec8f0')
  water.addColorStop(1, '#1689c9')
  context.fillStyle = water
  context.fillRect(-8, HORIZON, W + 16, H - HORIZON + 8)
  context.fillStyle = 'rgba(255,255,255,0.35)'
  for (let n = 0; n < 26; n++) {
    const z = game.z - BEHIND + 2 + ((n * 7.3 - game.z * 0.25) % 70 + 70) % 70
    const side = n % 2 ? 1 : -1
    const p = project(game, side * (ROAD + 2 + (n * 13 % 9)), 0, z)
    if (!p) continue
    context.fillRect(Math.round(p.x - p.s * 0.6), Math.round(p.y), Math.max(1, Math.round(p.s * 1.2)), Math.max(1, Math.round(p.s * 0.12)))
  }
}

function quad(context: CanvasRenderingContext2D, game: Game, x0: number, x1: number, z0: number, z1: number, color: string, y = 0) {
  const a = project(game, x0, y, z0)
  const b = project(game, x1, y, z0)
  const c = project(game, x1, y, z1)
  const d = project(game, x0, y, z1)
  if (!a || !b || !c || !d) return
  context.fillStyle = color
  context.beginPath()
  context.moveTo(a.x, a.y)
  context.lineTo(b.x, b.y)
  context.lineTo(c.x, c.y)
  context.lineTo(d.x, d.y)
  context.closePath()
  context.fill()
}

function road(context: CanvasRenderingContext2D, game: Game) {
  const near = game.z - BEHIND + 1
  const far = game.z + 72
  const band = 4
  const start = Math.floor(near / band) * band
  // The bridge's side below the deck, all of it first, so no band of it shows across the deck.
  for (let z = start; z < far; z += band) quad(context, game, -ROAD - 0.6, ROAD + 0.6, Math.max(z, near), z + band, '#2c4a6b', -0.5)
  for (let z = start; z < far; z += band) {
    const z0 = Math.max(z, near)
    const even = Math.floor(z / band) % 2 === 0
    // The deck in bands, the kerbs red and white.
    quad(context, game, -ROAD, ROAD, z0, z + band, even ? '#8e9bb0' : '#8394aa')
    quad(context, game, -ROAD - 0.5, -ROAD, z0, z + band, even ? '#e8394a' : '#ffffff')
    quad(context, game, ROAD, ROAD + 0.5, z0, z + band, even ? '#e8394a' : '#ffffff')
    // The line down the middle, where gates part.
    if (even) quad(context, game, -0.08, 0.08, z0, z + band * 0.6, 'rgba(255,255,255,0.75)')
  }
  // A faint mark of how far the guns reach.
  quad(context, game, -ROAD, ROAD, game.z + RANGE, game.z + RANGE + 0.25, 'rgba(255,255,255,0.18)')
}

type Drawable = { z: number; draw: () => void }

function things(context: CanvasRenderingContext2D, game: Game, view: View) {
  const list: Drawable[] = []
  // A gate passed fades as the squad goes through, and is gone once behind it, so it never hides the squad.
  for (const gate of game.gates) if (gate.z > game.z - 1) list.push({ z: gate.z, draw: () => drawGate(context, game, gate) })
  for (const crate of game.crates) list.push({ z: crate.z, draw: () => drawCrate(context, game, crate) })
  for (const enemy of game.enemies) list.push({ z: enemy.z, draw: () => drawEnemy(context, game, enemy, view) })
  const shown = Math.min(game.count, 160)
  for (let n = 0; n < shown; n++) {
    const spot = soldierSpot(n)
    list.push({ z: game.z + spot.dz, draw: () => drawSoldier(context, game, game.x + spot.dx, game.z + spot.dz, n, view) })
  }
  for (const bullet of game.bullets) list.push({ z: bullet.z, draw: () => {
    const head = project(game, bullet.x, 0.5, bullet.z)
    const tail = project(game, bullet.x, 0.5, bullet.z - 0.9)
    if (!head || !tail) return
    context.strokeStyle = '#ffe14a'
    context.lineWidth = Math.max(1, head.s * 0.12)
    context.beginPath()
    context.moveTo(head.x, head.y)
    context.lineTo(tail.x, tail.y)
    context.stroke()
  } })
  for (const bit of view.bits) list.push({ z: bit.z, draw: () => {
    const p = project(game, bit.x, bit.y, bit.z)
    if (!p) return
    const size = Math.max(1, Math.round(p.s * bit.size))
    context.globalAlpha = Math.min(1, bit.life * 3)
    context.fillStyle = bit.color
    context.fillRect(Math.round(p.x - size / 2), Math.round(p.y - size / 2), size, size)
    context.globalAlpha = 1
  } })
  list.sort((a, b) => b.z - a.z)
  for (const item of list) item.draw()
  if (game.count > 0) badge(context, game, view)
  for (const pop of view.pops) {
    const p = project(game, pop.x, pop.y, pop.z)
    if (!p) continue
    const size = Math.round(Math.max(pop.big ? 14 : 8, Math.min(pop.big ? 30 : 16, p.s * (pop.big ? 1.6 : 0.9))))
    context.globalAlpha = Math.min(1, pop.life * 2)
    text(context, pop.text, p.x, p.y, size, pop.color)
    context.globalAlpha = 1
  }
}

/** Bold text with a dark outline, as the ads have it. */
function text(context: CanvasRenderingContext2D, words: string, x: number, y: number, size: number, color: string, outline = '#14213d') {
  context.font = `900 ${size}px ui-sans-serif, system-ui, sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.lineJoin = 'round'
  context.lineWidth = Math.max(2, size / 5)
  context.strokeStyle = outline
  context.strokeText(words, Math.round(x), Math.round(y))
  context.fillStyle = color
  context.fillText(words, Math.round(x), Math.round(y))
}

function drawGate(context: CanvasRenderingContext2D, game: Game, gate: Gate) {
  const look = gateGood(gate) ? GOOD : BAD
  const inner = gate.side * 0.15
  const outer = gate.side * ROAD
  const top = 2.6
  const a = project(game, inner, 0, gate.z)
  const b = project(game, outer, 0, gate.z)
  const c = project(game, outer, top, gate.z)
  const d = project(game, inner, top, gate.z)
  if (!a || !b || !c || !d) return
  context.globalAlpha = gate.passed ? 0.35 : 1
  context.fillStyle = look.fill
  context.fillRect(Math.min(a.x, b.x), c.y, Math.abs(b.x - a.x), a.y - c.y)
  // A shimmer running up the panel.
  const shine = ((game.time * 0.8 + gate.id * 0.3) % 1) * (a.y - c.y)
  context.fillStyle = 'rgba(255,255,255,0.18)'
  context.fillRect(Math.min(a.x, b.x), a.y - shine - Math.max(1, a.s * 0.2), Math.abs(b.x - a.x), Math.max(1, a.s * 0.2))
  const post = Math.max(2, a.s * 0.25)
  context.fillStyle = look.post
  context.fillRect(a.x - post / 2, d.y, post, a.y - d.y)
  context.fillRect(b.x - post / 2, c.y, post, b.y - c.y)
  context.fillRect(Math.min(c.x, d.x) - post / 2, c.y - post / 2, Math.abs(c.x - d.x) + post, post)
  context.fillStyle = look.edge
  context.fillRect(Math.min(c.x, d.x), c.y - post / 2, Math.abs(c.x - d.x), Math.max(1, post / 3))
  const size = Math.round(Math.max(7, Math.min(34, a.s * 1.25)))
  text(context, gateText(gate), (a.x + b.x) / 2, (a.y + c.y) / 2, size, look.text)
  context.globalAlpha = 1
}

function drawCrate(context: CanvasRenderingContext2D, game: Game, crate: Crate) {
  const p = project(game, crate.x, 0, crate.z)
  if (!p) return
  const w = 2 * p.s
  const h = 1.6 * p.s
  const x = p.x - w / 2
  const y = p.y - h
  context.fillStyle = crate.hit > 0 ? '#ffffff' : '#c98a3c'
  context.fillRect(x, y, w, h)
  context.fillStyle = '#8a5520'
  const edge = Math.max(1, p.s * 0.18)
  context.fillRect(x, y, w, edge)
  context.fillRect(x, y + h - edge, w, edge)
  context.fillRect(x, y, edge, h)
  context.fillRect(x + w - edge, y, edge, h)
  context.fillRect(x + w / 2 - edge / 2, y, edge, h)
  const icon = crate.gift === 'rate' ? '⚡' : crate.gift === 'power' ? '💥' : '👥'
  context.font = `${Math.round(Math.max(7, p.s * 0.9))}px sans-serif`
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(icon, p.x, y + h * 0.4)
  text(context, String(Math.ceil(crate.hp)), p.x, y - Math.max(5, p.s * 0.5), Math.round(Math.max(7, Math.min(22, p.s * 0.9))), '#ffe14a')
}

/** A soldier of the squad, legs going as it runs. */
function drawSoldier(context: CanvasRenderingContext2D, game: Game, x: number, z: number, n: number, view: View) {
  const foot = project(game, x, 0, z)
  if (!foot) return
  const s = foot.s
  const step = Math.sin(view.time * 16 + n * 1.7)
  const body = Math.max(2, s * 0.36)
  const tall = Math.max(4, s * 0.72)
  context.fillStyle = '#163b8c'
  const leg = Math.max(1, s * 0.12)
  context.fillRect(foot.x - body * 0.35, foot.y - tall * 0.35 + step * leg, leg, tall * 0.35)
  context.fillRect(foot.x + body * 0.35 - leg, foot.y - tall * 0.35 - step * leg, leg, tall * 0.35)
  context.fillStyle = '#2f7bff'
  context.fillRect(foot.x - body / 2, foot.y - tall * 0.8, body, tall * 0.48)
  context.fillStyle = '#ffd2a1'
  const head = Math.max(1.5, s * 0.15)
  context.fillRect(foot.x - head, foot.y - tall - head * 0.6, head * 2, head * 2)
  context.fillStyle = '#1d4fc4'
  context.fillRect(foot.x - head * 1.1, foot.y - tall - head * 0.9, head * 2.2, head)
  // The gun, pointing up the road.
  context.fillStyle = '#20242c'
  context.fillRect(foot.x + body * 0.3, foot.y - tall * 0.9, Math.max(1, s * 0.08), tall * 0.4)
}

/** A grunt: a red creature with horns; a boss: the same, huge, its strength above it. */
function drawEnemy(context: CanvasRenderingContext2D, game: Game, enemy: Enemy, view: View) {
  const foot = project(game, enemy.x, 0, enemy.z)
  if (!foot) return
  const big = enemy.kind === 'brute' ? 2.8 : 1
  const s = foot.s * big
  const step = enemy.awake ? Math.sin(view.time * 14 + enemy.id) : 0
  const body = Math.max(2, s * 0.42)
  const tall = Math.max(3, s * 0.7)
  const flash = enemy.hit > 0
  const skin = flash ? '#ffffff' : enemy.kind === 'brute' ? '#8f1d4a' : '#e3263a'
  const dark = enemy.kind === 'brute' ? '#4e0a26' : '#8d0f1e'
  context.fillStyle = dark
  const leg = Math.max(1, s * 0.13)
  context.fillRect(foot.x - body * 0.35, foot.y - tall * 0.3 + step * leg, leg, tall * 0.3)
  context.fillRect(foot.x + body * 0.35 - leg, foot.y - tall * 0.3 - step * leg, leg, tall * 0.3)
  context.fillStyle = skin
  context.fillRect(foot.x - body / 2, foot.y - tall, body, tall * 0.75)
  // Horns and eyes.
  const horn = Math.max(1, s * 0.1)
  context.fillStyle = dark
  context.fillRect(foot.x - body / 2, foot.y - tall - horn * 1.5, horn, horn * 1.5)
  context.fillRect(foot.x + body / 2 - horn, foot.y - tall - horn * 1.5, horn, horn * 1.5)
  if (s > 5) {
    context.fillStyle = '#ffe14a'
    const eye = Math.max(1, s * 0.08)
    context.fillRect(foot.x - body * 0.25, foot.y - tall * 0.8, eye, eye)
    context.fillRect(foot.x + body * 0.25 - eye, foot.y - tall * 0.8, eye, eye)
  }
  if (enemy.kind === 'brute') {
    const barW = body * 1.3
    const y = foot.y - tall - horn * 3
    context.fillStyle = '#14213d'
    context.fillRect(foot.x - barW / 2 - 1, y - 1, barW + 2, 4)
    context.fillStyle = '#ff4757'
    context.fillRect(foot.x - barW / 2, y, barW * Math.max(0, enemy.hp / enemy.maxHp), 2)
    text(context, String(Math.ceil(enemy.hp)), foot.x, y - 8, Math.round(Math.max(8, Math.min(20, s * 0.45))), '#ffffff', '#4e0a26')
  }
}

/** The squad's number, on a badge above it. */
function badge(context: CanvasRenderingContext2D, game: Game, view: View) {
  const radius = squadRadius(game.count)
  const p = project(game, game.x, 1.4, game.z + radius * 0.8 + 0.6)
  if (!p) return
  const label = String(game.count)
  const size = Math.round(13 + view.bump * 6)
  context.font = `900 ${size}px ui-sans-serif, system-ui, sans-serif`
  const w = context.measureText(label).width + 10
  context.fillStyle = '#14213d'
  context.fillRect(Math.round(p.x - w / 2) + 2, Math.round(p.y - size / 2 - 3) + 2, Math.round(w), size + 6)
  context.fillStyle = '#2f7bff'
  context.fillRect(Math.round(p.x - w / 2), Math.round(p.y - size / 2 - 3), Math.round(w), size + 6)
  text(context, label, p.x, p.y, size, '#ffffff')
}

function overlay(context: CanvasRenderingContext2D, view: View) {
  const banner = view.banner
  if (!banner) return
  const grow = Math.min(1, (2.2 - banner.life) * 6)
  context.globalAlpha = Math.min(1, banner.life * 2)
  context.fillStyle = 'rgba(20, 33, 61, 0.55)'
  context.fillRect(0, 150, W, banner.sub ? 62 : 44)
  text(context, banner.text, W / 2, 172, Math.round(26 * (0.6 + 0.4 * grow)), banner.color)
  if (banner.sub) text(context, banner.sub, W / 2, 198, 11, '#ffffff')
  context.globalAlpha = 1
}
