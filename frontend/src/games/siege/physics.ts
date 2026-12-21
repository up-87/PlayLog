/**
 * A small rigid-body world for Snowball Siege: boxes that turn and balls, stacked, falling and
 * knocked about, after Box2D Lite (impulses solved over and over each step, warm-started from the
 * step before, and pushed apart where they overlap). Screen pixels and seconds, y downwards.
 *
 * Bodies that have come to rest fall asleep and hold still, so a fort stands until it is hit; a body
 * woken wakes whatever touches it, and so on along the pile, so nothing is left hanging in the air.
 */

export type Shape = { kind: 'box'; hw: number; hh: number } | { kind: 'circle'; r: number }

export type Body = {
  id: number
  shape: Shape
  x: number
  y: number
  /** Turned by this much, in radians, clockwise on the screen. */
  a: number
  vx: number
  vy: number
  w: number
  mass: number
  invMass: number
  invInertia: number
  friction: number
  /** How much of a hit's speed it bounces back with, 0 to 1. */
  bounce: number
  asleep: boolean
  /** How long it has been nearly still, towards falling asleep. */
  still: number
}

/** A hit between two bodies this step: how quickly they met, and the mass that took it. */
export type Impact = { a: Body; b: Body; x: number; y: number; speed: number; mass: number }

type Contact = {
  a: Body
  b: Body
  /** From a towards b. */
  nx: number
  ny: number
  x: number
  y: number
  sep: number
  pn: number
  pt: number
  /** Whether they only met this step: a hit, not a rest. */
  fresh: boolean
  massN: number
  massT: number
  bias: number
}

export const GRAVITY = 300
const ITERATIONS = 20
/** The overlap left alone, so resting bodies keep touching. */
const SLOP = 0.4
const PUSH = 0.2
/** Below this speed a hit does not bounce. */
const BOUNCE_SPEED = 50
const SLEEP_SPEED = 4
const SLEEP_TURN = 0.08
const SLEEP_AFTER = 0.5
/** A sleeper is woken by a body this quick touching it. */
const WAKE_SPEED = 10
/** How quickly a rolling ball slows on what it rolls on, in pixels per second each second. */
const ROLLING = 40

export type World = {
  bodies: Body[]
  nextId: number
  contacts: Map<string, Contact[]>
  /** The hits of the last step, for damage. */
  impacts: Impact[]
}

export function newWorld(): World {
  return { bodies: [], nextId: 1, contacts: new Map(), impacts: [] }
}

/** Adds a body; [density] 0 makes it fixed in place. */
export function addBody(world: World, shape: Shape, x: number, y: number, density: number, options: { a?: number; friction?: number; bounce?: number } = {}): Body {
  const area = shape.kind === 'box' ? 4 * shape.hw * shape.hh : Math.PI * shape.r * shape.r
  const mass = density * area
  const inertia = shape.kind === 'box' ? (mass * (4 * shape.hw * shape.hw + 4 * shape.hh * shape.hh)) / 12 : (mass * shape.r * shape.r) / 2
  const body: Body = {
    id: world.nextId++,
    shape,
    x,
    y,
    a: options.a ?? 0,
    vx: 0,
    vy: 0,
    w: 0,
    mass,
    invMass: mass > 0 ? 1 / mass : 0,
    invInertia: mass > 0 ? 1 / inertia : 0,
    friction: options.friction ?? 0.6,
    bounce: options.bounce ?? 0.1,
    asleep: false,
    still: 0,
  }
  world.bodies.push(body)
  return body
}

/** Takes [body] out, waking what rested on it. */
export function removeBody(world: World, body: Body) {
  const index = world.bodies.indexOf(body)
  if (index < 0) return
  wakeTouching(world, body)
  world.bodies.splice(index, 1)
  for (const key of [...world.contacts.keys()]) {
    const list = world.contacts.get(key)!
    if (list[0] && (list[0].a === body || list[0].b === body)) world.contacts.delete(key)
  }
}

export const isStatic = (body: Body) => body.invMass === 0

/** Wakes [body] and everything that touches it, on along the pile. */
export function wake(world: World, body: Body) {
  if (isStatic(body) || !body.asleep) return
  body.asleep = false
  body.still = 0
  wakeTouching(world, body)
}

function wakeTouching(world: World, body: Body) {
  for (const list of world.contacts.values()) {
    const first = list[0]
    if (!first) continue
    if (first.a === body) wake(world, first.b)
    else if (first.b === body) wake(world, first.a)
  }
}

/** Puts every moving body to sleep, e.g. a fort once it has settled. */
export function sleepAll(world: World) {
  for (const body of world.bodies) {
    if (isStatic(body)) continue
    body.vx = body.vy = body.w = 0
    body.asleep = true
  }
}

/** Whether nothing moves any more. */
export const calm = (world: World) => world.bodies.every(body => isStatic(body) || body.asleep || (Math.hypot(body.vx, body.vy) < SLEEP_SPEED * 2 && Math.abs(body.w) < SLEEP_TURN * 3))

/** The four corners of a box, in order round it, and the outward normals of its sides (side i runs from corner i to i + 1). */
export function corners(body: Body): { points: [number, number][]; normals: [number, number][] } {
  const shape = body.shape as { hw: number; hh: number }
  const c = Math.cos(body.a)
  const s = Math.sin(body.a)
  const local: [number, number][] = [[-shape.hw, -shape.hh], [shape.hw, -shape.hh], [shape.hw, shape.hh], [-shape.hw, shape.hh]]
  const sides: [number, number][] = [[0, -1], [1, 0], [0, 1], [-1, 0]]
  return {
    points: local.map(([x, y]) => [body.x + x * c - y * s, body.y + x * s + y * c]),
    normals: sides.map(([x, y]) => [x * c - y * s, x * s + y * c]),
  }
}

/** How far the body reaches each way. */
export function bounds(body: Body): { left: number; top: number; right: number; bottom: number } {
  if (body.shape.kind === 'circle') return { left: body.x - body.shape.r, top: body.y - body.shape.r, right: body.x + body.shape.r, bottom: body.y + body.shape.r }
  const c = Math.abs(Math.cos(body.a))
  const s = Math.abs(Math.sin(body.a))
  const ex = body.shape.hw * c + body.shape.hh * s
  const ey = body.shape.hw * s + body.shape.hh * c
  return { left: body.x - ex, top: body.y - ey, right: body.x + ex, bottom: body.y + ey }
}

type Touch = { nx: number; ny: number; points: { x: number; y: number; sep: number }[] }

function maxSeparation(a: ReturnType<typeof corners>, b: ReturnType<typeof corners>) {
  let best = -Infinity
  let edge = 0
  for (let i = 0; i < 4; i++) {
    const [nx, ny] = a.normals[i]!
    const [vx, vy] = a.points[i]!
    let least = Infinity
    for (const [px, py] of b.points) least = Math.min(least, (px - vx) * nx + (py - vy) * ny)
    if (least > best) {
      best = least
      edge = i
    }
  }
  return { edge, sep: best }
}

/** Keeps the part of the segment [p] behind the line n·x = offset. */
function clip(p: [number, number][], nx: number, ny: number, offset: number): [number, number][] {
  const out: [number, number][] = []
  const d0 = p[0]![0] * nx + p[0]![1] * ny - offset
  const d1 = p[1]![0] * nx + p[1]![1] * ny - offset
  if (d0 <= 0) out.push(p[0]!)
  if (d1 <= 0) out.push(p[1]!)
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1)
    out.push([p[0]![0] + t * (p[1]![0] - p[0]![0]), p[0]![1] + t * (p[1]![1] - p[0]![1])])
  }
  return out
}

function boxBox(a: Body, b: Body): Touch | undefined {
  const pa = corners(a)
  const pb = corners(b)
  const sa = maxSeparation(pa, pb)
  if (sa.sep > 0) return undefined
  const sb = maxSeparation(pb, pa)
  if (sb.sep > 0) return undefined
  const flip = sb.sep > sa.sep + 0.05
  const ref = flip ? pb : pa
  const inc = flip ? pa : pb
  const edge = flip ? sb.edge : sa.edge
  const [nx, ny] = ref.normals[edge]!
  let incEdge = 0
  let least = Infinity
  for (let i = 0; i < 4; i++) {
    const dot = inc.normals[i]![0] * nx + inc.normals[i]![1] * ny
    if (dot < least) {
      least = dot
      incEdge = i
    }
  }
  let segment: [number, number][] = [inc.points[incEdge]!, inc.points[(incEdge + 1) % 4]!]
  const v1 = ref.points[edge]!
  const v2 = ref.points[(edge + 1) % 4]!
  const tl = Math.hypot(v2[0] - v1[0], v2[1] - v1[1])
  const tx = (v2[0] - v1[0]) / tl
  const ty = (v2[1] - v1[1]) / tl
  segment = clip(segment, -tx, -ty, -(tx * v1[0] + ty * v1[1]))
  if (segment.length < 2) return undefined
  segment = clip(segment, tx, ty, tx * v2[0] + ty * v2[1])
  if (segment.length < 2) return undefined
  const points: Touch['points'] = []
  for (const [px, py] of segment) {
    const sep = (px - v1[0]) * nx + (py - v1[1]) * ny
    if (sep <= 0) points.push({ x: px - (nx * sep) / 2, y: py - (ny * sep) / 2, sep })
  }
  if (!points.length) return undefined
  return flip ? { nx: -nx, ny: -ny, points } : { nx, ny, points }
}

/** A box [a] and a ball [b]: the normal from the box to the ball. */
function boxCircle(a: Body, b: Body): Touch | undefined {
  const box = a.shape as { hw: number; hh: number }
  const r = (b.shape as { r: number }).r
  const c = Math.cos(a.a)
  const s = Math.sin(a.a)
  const rx = b.x - a.x
  const ry = b.y - a.y
  const dx = rx * c + ry * s
  const dy = -rx * s + ry * c
  const qx = Math.max(-box.hw, Math.min(box.hw, dx))
  const qy = Math.max(-box.hh, Math.min(box.hh, dy))
  let lx: number
  let ly: number
  let sep: number
  let px = qx
  let py = qy
  if (qx === dx && qy === dy) {
    // The ball's middle is inside: out through the nearest side.
    const ox = box.hw - Math.abs(dx)
    const oy = box.hh - Math.abs(dy)
    if (ox < oy) {
      lx = Math.sign(dx) || 1
      ly = 0
      sep = -(ox + r)
      px = lx * box.hw
    } else {
      lx = 0
      ly = Math.sign(dy) || 1
      sep = -(oy + r)
      py = ly * box.hh
    }
  } else {
    const ex = dx - qx
    const ey = dy - qy
    const distance = Math.hypot(ex, ey)
    if (distance > r) return undefined
    lx = ex / distance
    ly = ey / distance
    sep = distance - r
  }
  const nx = lx * c - ly * s
  const ny = lx * s + ly * c
  return { nx, ny, points: [{ x: a.x + px * c - py * s + (nx * sep) / 2, y: a.y + px * s + py * c + (ny * sep) / 2, sep }] }
}

function circleCircle(a: Body, b: Body): Touch | undefined {
  const ra = (a.shape as { r: number }).r
  const rb = (b.shape as { r: number }).r
  const dx = b.x - a.x
  const dy = b.y - a.y
  const distance = Math.hypot(dx, dy)
  if (distance > ra + rb) return undefined
  const nx = distance > 1e-6 ? dx / distance : 0
  const ny = distance > 1e-6 ? dy / distance : 1
  const sep = distance - ra - rb
  return { nx, ny, points: [{ x: a.x + nx * (ra + sep / 2), y: a.y + ny * (ra + sep / 2), sep }] }
}

function collide(a: Body, b: Body): Touch | undefined {
  if (a.shape.kind === 'box' && b.shape.kind === 'box') return boxBox(a, b)
  if (a.shape.kind === 'box') return boxCircle(a, b)
  if (b.shape.kind === 'box') {
    const touch = boxCircle(b, a)
    return touch && { nx: -touch.nx, ny: -touch.ny, points: touch.points }
  }
  return circleCircle(a, b)
}

const awakeAndQuick = (body: Body) => !isStatic(body) && !body.asleep && (Math.hypot(body.vx, body.vy) > WAKE_SPEED || Math.abs(body.w) > 1)
/** Whether the body takes part in solving: moving, not fixed or asleep. */
const moving = (body: Body) => !isStatic(body) && !body.asleep

function findContacts(world: World) {
  const found = new Map<string, Contact[]>()
  const bodies = world.bodies
  const boxes = bodies.map(bounds)
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      let a = bodies[i]!
      let b = bodies[j]!
      if (!moving(a) && !moving(b)) {
        // Asleep, the touch is kept as it was, to wake from steadily.
        const key = a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`
        const kept = world.contacts.get(key)
        if (kept) found.set(key, kept.map(contact => ({ ...contact, fresh: false })))
        continue
      }
      const ba = boxes[i]!
      const bb = boxes[j]!
      if (ba.right < bb.left || bb.right < ba.left || ba.bottom < bb.top || bb.bottom < ba.top) continue
      if (a.id > b.id) [a, b] = [b, a]
      const touch = collide(a, b)
      if (!touch) continue
      // A quick body wakes a sleeper it touches.
      if (a.asleep && awakeAndQuick(b)) wake(world, a)
      if (b.asleep && awakeAndQuick(a)) wake(world, b)
      const key = `${a.id}:${b.id}`
      const old = world.contacts.get(key) ?? []
      found.set(key, touch.points.map(point => {
        // Carried on from the step before where it is the same touch, to start the solving from.
        const before = old.find(o => Math.abs(o.x - point.x) + Math.abs(o.y - point.y) < 1.5)
        return { a, b, nx: touch.nx, ny: touch.ny, x: point.x, y: point.y, sep: point.sep, pn: before?.pn ?? 0, pt: before?.pt ?? 0, fresh: !old.length, massN: 0, massT: 0, bias: 0 }
      }))
    }
  }
  world.contacts = found
}

/** Advances the world by [h] seconds (keep it short: 1/120). */
export function stepWorld(world: World, h: number) {
  world.impacts = []
  findContacts(world)
  for (const body of world.bodies) if (moving(body)) body.vy += GRAVITY * h
  // Only what moves is solved; a sleeping pile keeps its touches for later.
  const all = [...world.contacts.values()].flat().filter(contact => moving(contact.a) || moving(contact.b))
  for (const contact of all) prepare(world, contact, h)
  for (let n = 0; n < ITERATIONS; n++) for (const contact of all) solve(contact)
  // A ball on something rolls to a stop, and does not creep off a plank tilted by a hair.
  for (const contact of all) {
    for (const body of [contact.a, contact.b]) {
      if (body.shape.kind !== 'circle' || !moving(body)) continue
      const slow = ROLLING * h
      body.w -= Math.sign(body.w) * Math.min(Math.abs(body.w), slow / body.shape.r)
      body.vx -= Math.sign(body.vx) * Math.min(Math.abs(body.vx), slow)
    }
  }
  for (const body of world.bodies) {
    if (!moving(body)) continue
    body.x += body.vx * h
    body.y += body.vy * h
    body.a += body.w * h
    if (Math.hypot(body.vx, body.vy) < SLEEP_SPEED && Math.abs(body.w) < SLEEP_TURN) {
      body.still += h
      if (body.still > SLEEP_AFTER) {
        body.asleep = true
        body.vx = body.vy = body.w = 0
      }
    } else body.still = 0
  }
}

const cross = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx

function prepare(world: World, c: Contact, h: number) {
  const { a, b } = c
  const rax = c.x - a.x
  const ray = c.y - a.y
  const rbx = c.x - b.x
  const rby = c.y - b.y
  // A sleeper counts as fixed while the other leans on it.
  const ima = moving(a) ? a.invMass : 0
  const imb = moving(b) ? b.invMass : 0
  const iia = moving(a) ? a.invInertia : 0
  const iib = moving(b) ? b.invInertia : 0
  const rna = cross(rax, ray, c.nx, c.ny)
  const rnb = cross(rbx, rby, c.nx, c.ny)
  c.massN = 1 / (ima + imb + iia * rna * rna + iib * rnb * rnb || 1)
  const tx = -c.ny
  const ty = c.nx
  const rta = cross(rax, ray, tx, ty)
  const rtb = cross(rbx, rby, tx, ty)
  c.massT = 1 / (ima + imb + iia * rta * rta + iib * rtb * rtb || 1)
  const dvx = b.vx - b.w * rby - a.vx + a.w * ray
  const dvy = b.vy + b.w * rbx - a.vy - a.w * rax
  const vn = dvx * c.nx + dvy * c.ny
  c.bias = (PUSH / h) * Math.max(0, -c.sep - SLOP)
  if (vn < -BOUNCE_SPEED) c.bias = Math.max(c.bias, -vn * Math.max(a.bounce, b.bounce))
  if (vn < -15 && c.fresh) {
    // The hit: the speed it met at, times the mass that took it.
    world.impacts.push({ a, b, x: c.x, y: c.y, speed: -vn, mass: c.massN })
  }
  // Warm start: what held them apart last step, at once.
  apply(c, c.pn * c.nx + c.pt * tx, c.pn * c.ny + c.pt * ty)
}

function apply(c: Contact, px: number, py: number) {
  const { a, b } = c
  if (moving(a)) {
    a.vx -= px * a.invMass
    a.vy -= py * a.invMass
    a.w -= a.invInertia * cross(c.x - a.x, c.y - a.y, px, py)
  }
  if (moving(b)) {
    b.vx += px * b.invMass
    b.vy += py * b.invMass
    b.w += b.invInertia * cross(c.x - b.x, c.y - b.y, px, py)
  }
}

function solve(c: Contact) {
  const { a, b } = c
  const rax = c.x - a.x
  const ray = c.y - a.y
  const rbx = c.x - b.x
  const rby = c.y - b.y
  let dvx = b.vx - b.w * rby - a.vx + a.w * ray
  let dvy = b.vy + b.w * rbx - a.vy - a.w * rax
  const vn = dvx * c.nx + dvy * c.ny
  const before = c.pn
  c.pn = Math.max(0, before + c.massN * (-vn + c.bias))
  const dpn = c.pn - before
  apply(c, dpn * c.nx, dpn * c.ny)
  dvx = b.vx - b.w * rby - a.vx + a.w * ray
  dvy = b.vy + b.w * rbx - a.vy - a.w * rax
  const tx = -c.ny
  const ty = c.nx
  const vt = dvx * tx + dvy * ty
  const most = Math.sqrt(a.friction * b.friction) * c.pn
  const was = c.pt
  c.pt = Math.max(-most, Math.min(most, was + c.massT * -vt))
  const dpt = c.pt - was
  apply(c, dpt * tx, dpt * ty)
}

/** Pushes everything within [radius] of [x], [y] away, harder the nearer; returns who was pushed and how near (1 at the middle). */
export function blast(world: World, x: number, y: number, radius: number, strength: number): { body: Body; share: number }[] {
  const hit: { body: Body; share: number }[] = []
  for (const body of world.bodies) {
    if (isStatic(body)) continue
    const dx = body.x - x
    const dy = body.y - y
    const distance = Math.hypot(dx, dy)
    if (distance > radius) continue
    const share = 1 - distance / radius
    wake(world, body)
    const nx = distance > 0.01 ? dx / distance : 0
    const ny = distance > 0.01 ? dy / distance : -1
    // Light things fly further.
    const push = (strength * share) / Math.sqrt(body.mass)
    body.vx += nx * push
    body.vy += ny * push - push * 0.3
    body.w += (((body.id * 37) % 7) - 3) * share * 2
    hit.push({ body, share })
  }
  return hit
}
