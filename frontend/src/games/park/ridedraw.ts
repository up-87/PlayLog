import { type Building, RIDES, type RideKind, STALLS, type StallKind, TOWER_SECTIONS } from './park'
import { box, cyl, disc, face, flag, HH, HW, P, pen, pole, rider, seg, shadow, sign, top } from './paint'
import { css, dot, ellipse, line, rect, rgb, shade } from './pixels'

/**
 * Thrill Acres' flat rides and stalls in pixel art, each moving its own way while it runs: the
 * carousel's horses bob, the chairs of the swing ride fly out, the ship swings, the octopus lifts
 * its arms, the giant pendulum swings its spinning disc up past the level. Riders sit in their seats.
 */

export type Rider = { id: number; shirt: number }

const TAU = Math.PI * 2
const LIGHT = (3 * Math.PI) / 4
/** How bright a face turned toward [angle] is, lit from the upper left. */
const lit = (angle: number) => 0.86 + 0.2 * Math.cos(angle - LIGHT)
/** Further forward on the screen for a larger x + y: what is drawn later. */
const front = (x: number, y: number) => x + y

/** How far into its run a ride is: 0 standing, 1 at full speed, easing up and down. */
export function ramp(b: Building): number {
  if (b.cycle < 0 || !(b.kind in RIDES)) return 0
  const cycle = RIDES[b.kind as RideKind].cycle
  return Math.max(0, Math.min(1, b.cycle / 3, (cycle - b.cycle) / 3))
}

const phases = new Map<string, { a: number; at: number }>()
/** An angle turning at [rate] a second while the ride runs, eased by its ramp. */
function turnOf(b: Building, key: string, rate: number): number {
  const k = `${b.id}:${key}`
  let p = phases.get(k)
  if (!p) {
    p = { a: (b.id * 1.7) % TAU, at: pen.clock }
    phases.set(k, p)
  }
  const dt = Math.max(0, Math.min(1, pen.clock - p.at))
  p.at = pen.clock
  p.a += dt * rate * ramp(b)
  if (phases.size > 400) phases.clear()
  return p.a
}

/** A cone (a canopy, a roof) striped in [colors], its segments drawn from the back. */
function cone(cx: number, cy: number, r: number, z0: number, z1: number, colors: number[], n: number, turn: number) {
  const segs = Array.from({ length: n }, (_, k) => k).map(k => ({ k, mid: turn + ((k + 0.5) * TAU) / n }))
  segs.sort((a, b) => Math.sin(a.mid + Math.PI / 4) - Math.sin(b.mid + Math.PI / 4))
  for (const { k, mid } of segs) {
    const a0 = turn + (k * TAU) / n
    const a1 = a0 + TAU / n
    face([[cx, cy, z1], [cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, z0], [cx + Math.cos(a1) * r, cy + Math.sin(a1) * r, z0]], shade(colors[k % colors.length]!, lit(mid)))
  }
}

/** Little bulbs round a rim, chasing. */
function bulbs(cx: number, cy: number, r: number, z: number, n: number) {
  const step = Math.floor(pen.time * 5)
  for (let k = 0; k < n; k++) {
    const a = (k * TAU) / n
    const [sx, sy] = P(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z)
    dot(pen.px, sx, sy, (k + step) % 3 ? rgb(0xfff2a0) : rgb(0xff8a3a))
  }
}

export function drawRide(b: Building, riders: Rider[]) {
  const kind = b.kind as RideKind
  const spec = RIDES[kind]
  const main = css(spec.colors[0])
  const second = css(spec.colors[1])
  const cx = b.x + b.w / 2
  const cy = b.y + b.d / 2
  const along = b.w >= b.d
  const ex = along ? 1 : 0
  const ey = along ? 0 : 1
  const go = ramp(b)
  const seat = (k: number) => riders[k]
  const px = pen.px
  switch (kind) {
    case 'carousel': {
      const a = turnOf(b, '', 1.1)
      shadow(cx, cy, 1.55)
      cyl(cx, cy, 1.42, 0, 0.5, rgb(0xd8c8a8))
      disc(cx, cy, 1.3, 0.5, shade(main, 0.55))
      const horses = Array.from({ length: 8 }, (_, k) => ({ k, ang: a + (k * Math.PI) / 4 })).map(h => ({ ...h, x: cx + Math.cos(h.ang) * 0.98, y: cy + Math.sin(h.ang) * 0.98 }))
      horses.sort((p, q) => front(p.x, p.y) - front(q.x, q.y))
      const drawHorse = (h: (typeof horses)[number]) => {
        const bob = go ? Math.sin(pen.clock * 4 + h.k) * 0.35 : 0
        pole(h.x, h.y, 0.5, 4.2, rgb(0xf0c850))
        const [sx, sy] = P(h.x, h.y, 1.6 + bob)
        // Which way it goes on the screen.
        const dir = Math.cos(h.ang + Math.PI / 4) > 0 ? -1 : 1
        const coat = h.k % 2 ? rgb(0xffffff) : rgb(0xb8784a)
        rect(px, sx - 3, sy - 2, 7, 3, coat)
        rect(px, sx + 3 * dir - (dir < 0 ? 1 : 0), sy - 4, 2, 3, coat)
        dot(px, sx + 4 * dir, sy - 4, shade(coat, 0.6))
        dot(px, sx - 2, sy + 1, shade(coat, 0.7))
        dot(px, sx + 2, sy + 1, shade(coat, 0.7))
        dot(px, sx - 3 * dir, sy - 2, rgb(0x5a3a22))
        const who = seat(h.k)
        if (who) rider(sx, sy - 2, who.id, who.shirt)
      }
      for (const h of horses) if (front(h.x, h.y) < cx + cy) drawHorse(h)
      cyl(cx, cy, 0.32, 0.5, 4.2, second)
      for (let k = 0; k < 6; k++) {
        const [sx, sy] = P(cx, cy, 1 + k * 0.5)
        dot(px, sx - 2, sy, rgb(0xd8f0ff))
      }
      for (const h of horses) if (front(h.x, h.y) >= cx + cy) drawHorse(h)
      cone(cx, cy, 1.55, 4.2, 6.4, [main, rgb(0xffffff)], 16, a * 0.999)
      bulbs(cx, cy, 1.52, 4.12, 28)
      flag(cx, cy, 6.4, second)
      break
    }
    case 'wheel': {
      const r = 1.2
      const zc = 6.6
      const turn = turnOf(b, '', 0.45)
      const pt = (a: number, rr: number): [number, number, number] => [cx + Math.cos(a) * rr * ex, cy + Math.cos(a) * rr * ey, zc + Math.sin(a) * rr * 4]
      shadow(cx, cy, 1.3)
      top(b.x + 0.1, b.y + 0.1, b.x + b.w - 0.1, b.y + b.d - 0.1, 0.02, rgb(0xb8b0a0))
      const legs = (side: number) => {
        const ox = side * 0.42 * ey
        const oy = side * 0.42 * ex
        seg(cx + ox - ex * 0.9, cy + oy - ey * 0.9, 0, cx + ox, cy + oy, zc, rgb(0x6a6f78), 2)
        seg(cx + ox + ex * 0.9, cy + oy + ey * 0.9, 0, cx + ox, cy + oy, zc, rgb(0x6a6f78), 2)
      }
      legs(-1)
      for (let k = 0; k < 16; k++) {
        const a = turn + (k * Math.PI) / 8
        if (k % 2 === 0) seg(...pt(a, 0), ...pt(a, r), rgb(0xc8ccd4))
        seg(...pt(a, r), ...pt(a + Math.PI / 8, r), second, 2)
        const [sx, sy] = P(...pt(a + Math.PI / 16, r))
        dot(px, sx, sy - 1, (k + Math.floor(pen.time * 6)) % 4 ? rgb(0xfff2a0) : main)
      }
      for (let k = 0; k < 8; k++) {
        const a = turn + (k * Math.PI) / 4
        const [sx, sy] = P(...pt(a, r))
        const c = k % 2 ? main : rgb(0xffd23f)
        line(px, sx, sy, sx, sy + 2, rgb(0x8a8e96))
        rect(px, sx - 3, sy + 2, 6, 5, c)
        rect(px, sx - 3, sy + 2, 6, 1, shade(c, 1.2))
        rect(px, sx - 2, sy + 4, 4, 1, shade(c, 0.5))
        const who = seat(k)
        if (who) rider(sx, sy + 5, who.id, who.shirt)
      }
      disc(cx, cy, 0.08, zc, rgb(0x4a4f58))
      legs(1)
      break
    }
    case 'cups': {
      const a = turnOf(b, 'a', 0.7)
      const c = turnOf(b, 'c', 2.3)
      shadow(cx, cy, 1.45)
      cyl(cx, cy, 1.4, 0, 0.3, rgb(0xd8d0c0))
      for (let k = 0; k < 12; k++) {
        const a0 = a + (k * TAU) / 12
        face([[cx, cy, 0.31], [cx + Math.cos(a0) * 1.3, cy + Math.sin(a0) * 1.3, 0.31], [cx + Math.cos(a0 + TAU / 12) * 1.3, cy + Math.sin(a0 + TAU / 12) * 1.3, 0.31]], k % 2 ? second : shade(second, 0.85))
      }
      const cups: { x: number; y: number; c: number; k: number }[] = []
      for (let k = 0; k < 3; k++) {
        const pa = a + (k * TAU) / 3
        const pxx = cx + Math.cos(pa) * 0.74
        const pyy = cy + Math.sin(pa) * 0.74
        for (let j = 0; j < 3; j++) {
          const q = c + (j * TAU) / 3
          cups.push({ x: pxx + Math.cos(q) * 0.3, y: pyy + Math.sin(q) * 0.3, c: [main, rgb(0xffd23f), rgb(0x4aa8ff)][j]!, k: k * 3 + j })
        }
      }
      cups.sort((p, q) => front(p.x, p.y) - front(q.x, q.y))
      for (const cup of cups) {
        cyl(cup.x, cup.y, 0.17, 0.3, 1.05, cup.c, false)
        disc(cup.x, cup.y, 0.17, 1.05, shade(cup.c, 0.55))
        const [sx, sy] = P(cup.x, cup.y, 1.05)
        dot(px, sx + 6, sy + 2, shade(cup.c, 0.8))
        const who = seat(cup.k)
        if (who) rider(sx, sy + 1, who.id, who.shirt, go > 0.8)
        const two = seat(cup.k + 9)
        if (two) rider(sx + 2, sy + 2, two.id, two.shirt)
      }
      break
    }
    case 'bumper': {
      shadow(cx, cy, 1.9, 0.8)
      box(b.x + 0.06, b.y + 0.06, b.x + b.w - 0.06, b.y + b.d - 0.06, 0, 0.22, rgb(0x3a3f4a), false)
      for (let j = 0; j < b.d * 2; j++) for (let i = 0; i < b.w * 2; i++) {
        if ((i + j) % 2) continue
        const x0 = b.x + 0.1 + (i * (b.w - 0.2)) / (b.w * 2)
        const y0 = b.y + 0.1 + (j * (b.d - 0.2)) / (b.d * 2)
        top(x0, y0, x0 + (b.w - 0.2) / (b.w * 2), y0 + (b.d - 0.2) / (b.d * 2), 0.23, rgb(0x454b58))
      }
      const roof = 3.1
      for (const [qx, qy] of [[b.x + 0.12, b.y + 0.12], [b.x + b.w - 0.12, b.y + 0.12], [b.x + 0.12, b.y + b.d - 0.12], [b.x + b.w - 0.12, b.y + b.d - 0.12]] as const) {
        if (qx > cx && qy > cy) continue
        pole(qx, qy, 0.2, roof, rgb(0xffd23f), 2)
      }
      const cars = Array.from({ length: 8 }, (_, k) => {
        const tt = go ? pen.clock * (0.35 + k * 0.06) : k
        return { k, x: cx + Math.sin(tt + k * 1.7) * (b.w / 2 - 0.55), y: cy + Math.cos(tt * 1.3 + k) * (b.d / 2 - 0.55) }
      })
      cars.sort((p, q) => front(p.x, p.y) - front(q.x, q.y))
      for (const car of cars) {
        const c = [main, rgb(0x3ddc84), rgb(0x4aa8ff), rgb(0xffd23f)][car.k % 4]!
        cyl(car.x, car.y, 0.24, 0.22, 0.42, rgb(0x22252c))
        box(car.x - 0.17, car.y - 0.17, car.x + 0.17, car.y + 0.17, 0.42, 0.7, c)
        pole(car.x - 0.1, car.y - 0.1, 0.7, roof, rgb(0x9a9ea6))
        const who = seat(car.k)
        if (who) {
          const [sx, sy] = P(car.x, car.y, 0.72)
          rider(sx, sy, who.id, who.shirt)
        }
        if (go && (Math.floor(pen.time * 12) + car.k * 3) % 9 === 0) {
          const [sx, sy] = P(car.x - 0.1, car.y - 0.1, roof)
          dot(px, sx, sy, rgb(0xffffff))
          dot(px, sx - 1, sy + 1, rgb(0xfff2a0))
          dot(px, sx + 1, sy - 1, rgb(0x9ad0ff))
        }
      }
      // The roof's frame, a net of wires.
      const R = (x: number, y: number) => [x, y, roof] as const
      seg(...R(b.x + 0.12, b.y + 0.12), ...R(b.x + b.w - 0.12, b.y + 0.12), rgb(0xffd23f), 2)
      seg(...R(b.x + 0.12, b.y + 0.12), ...R(b.x + 0.12, b.y + b.d - 0.12), rgb(0xffd23f), 2)
      for (let k = 1; k < b.w * 2; k++) seg(...R(b.x + (k * b.w) / (b.w * 2), b.y + 0.12), ...R(b.x + (k * b.w) / (b.w * 2), b.y + b.d - 0.12), rgb(0x6a6e78))
      for (let k = 1; k < b.d * 2; k++) seg(...R(b.x + 0.12, b.y + (k * b.d) / (b.d * 2)), ...R(b.x + b.w - 0.12, b.y + (k * b.d) / (b.d * 2)), rgb(0x6a6e78))
      seg(...R(b.x + b.w - 0.12, b.y + 0.12), ...R(b.x + b.w - 0.12, b.y + b.d - 0.12), rgb(0xffd23f), 2)
      seg(...R(b.x + 0.12, b.y + b.d - 0.12), ...R(b.x + b.w - 0.12, b.y + b.d - 0.12), rgb(0xffd23f), 2)
      pole(b.x + b.w - 0.12, b.y + b.d - 0.12, 0.2, roof, rgb(0xffd23f), 2)
      // A low fence round it, yellow and black.
      for (let k = 0; k <= b.w * 4; k++) {
        const fx = b.x + 0.06 + (k * (b.w - 0.12)) / (b.w * 4)
        pole(fx, b.y + b.d - 0.06, 0.2, 0.7, k % 2 ? rgb(0xffd23f) : rgb(0x22252c))
      }
      for (let k = 0; k <= b.d * 4; k++) {
        const fy = b.y + 0.06 + (k * (b.d - 0.12)) / (b.d * 4)
        pole(b.x + b.w - 0.06, fy, 0.2, 0.7, k % 2 ? rgb(0xffd23f) : rgb(0x22252c))
      }
      break
    }
    case 'swings': {
      const a = turnOf(b, '', 1.5)
      const out = go * 0.95
      shadow(cx, cy, 1.5 + out * 0.4)
      cyl(cx, cy, 1.1, 0, 0.25, rgb(0xd8d0c0))
      const L = 2.7
      const chairs = Array.from({ length: 12 }, (_, k) => {
        const ang = a + (k * TAU) / 12
        const rr = 0.85 + (Math.sin(out) * L) / 4
        return { k, ang, x: cx + Math.cos(ang) * rr, y: cy + Math.sin(ang) * rr, z: 6.1 - Math.cos(out) * L }
      })
      chairs.sort((p, q) => front(p.x, p.y) - front(q.x, q.y))
      const drawChair = (c: (typeof chairs)[number]) => {
        const ax = cx + Math.cos(c.ang) * 0.85
        const ay = cy + Math.sin(c.ang) * 0.85
        seg(ax, ay, 6.1, c.x, c.y, c.z + 0.5, rgb(0x9a9ea6))
        const [sx, sy] = P(c.x, c.y, c.z)
        const col = c.k % 2 ? main : second
        rect(px, sx - 2, sy - 1, 4, 3, col)
        rect(px, sx - 2, sy - 1, 4, 1, shade(col, 1.2))
        const who = seat(c.k)
        if (who) rider(sx, sy, who.id, who.shirt, out > 0.8)
      }
      for (const c of chairs) if (front(c.x, c.y) < cx + cy) drawChair(c)
      cyl(cx, cy, 0.22, 0.25, 6.3, second)
      cone(cx, cy, 1.05, 6.1, 7.4, [main, rgb(0xffffff), second, rgb(0xffffff)], 12, a)
      bulbs(cx, cy, 1.0, 6.05, 18)
      for (const c of chairs) if (front(c.x, c.y) >= cx + cy) drawChair(c)
      flag(cx, cy, 7.4, main)
      break
    }
    case 'ghost': {
      const x0 = b.x + 0.12
      const y0 = b.y + 0.12
      const x1 = b.x + b.w - 0.12
      const y1 = b.y + b.d - 0.12
      const wall = rgb(0x4a3a5e)
      shadow(cx, cy, 1.7, 0.8)
      // A tower at the back corner.
      cyl(x0 + 0.42, y0 + 0.42, 0.38, 0, 5.6, rgb(0x3e3050))
      cone(x0 + 0.42, y0 + 0.42, 0.48, 5.6, 8.2, [rgb(0x2a2236), rgb(0x34293f)], 8, 0)
      flag(x0 + 0.42, y0 + 0.42, 8.2, rgb(0x8fd16a), 5, 3)
      box(x0, y0, x1, y1, 0, 3.3, wall)
      // The roof, hipped, slate.
      const ridge = 5.4
      const m = Math.min(x1 - x0, y1 - y0) / 2
      const slate = rgb(0x2e2838)
      face([[x0, y1, 3.3], [x1, y1, 3.3], [x1 - m, y1 - m, ridge], [x0 + m, y1 - m, ridge]], shade(slate, 0.95))
      face([[x1, y0, 3.3], [x1, y1, 3.3], [x1 - m, y1 - m, ridge], [x1 - m, y0 + m, ridge]], shade(slate, 0.75))
      seg(x0 + m, y1 - m, ridge, x1 - m, y1 - m, ridge, rgb(0x8fd16a))
      // Windows, flickering; now and then a face at one.
      let k = 0
      for (const [wx, wy, side] of [[x0 + 0.5, y1, 0], [x0 + 1.4, y1, 0], [x0 + 2.2, y1, 0], [x1, y0 + 0.6, 1], [x1, y0 + 1.6, 1], [x1, y0 + 2.3, 1]] as const) {
        k++
        for (const wz of [1.2, 2.5]) {
          const [sx, sy] = P(wx, wy, wz)
          const flick = (Math.sin(pen.time * 7 + k * 3.1 + wz) + Math.sin(pen.time * 2.3 + k)) > 0.2
          const c = flick ? rgb(0xffd85a) : rgb(0x6a5a2a)
          rect(px, sx - 1, sy - 3, 3, 4, c)
          dot(px, sx - 1 + side, sy - 3, rgb(0x2a2236))
          if (go && wz === 2.5 && k === 1 + (Math.floor(pen.clock / 3) % 6)) {
            rect(px, sx - 1, sy - 3, 3, 4, rgb(0xf0f0ff))
            dot(px, sx - 1, sy - 2, rgb(0x22201e))
            dot(px, sx + 1, sy - 2, rgb(0x22201e))
          }
        }
      }
      // The door.
      const [dx, dy] = P(cx, y1, 0)
      rect(px, dx - 2, dy - 9, 5, 9, rgb(0x1a1422))
      dot(px, dx - 2, dy - 9, wall)
      dot(px, dx + 2, dy - 9, wall)
      // Gravestones by the door.
      for (const [gx, gy] of [[x0 + 0.2, y1 + 0.02], [x1 - 0.3, y1 + 0.04]] as const) {
        const [sx, sy] = P(gx, gy, 0)
        rect(px, sx - 1, sy - 4, 3, 4, rgb(0x9a9ea6))
        dot(px, sx, sy - 5, rgb(0x9a9ea6))
      }
      // Bats round the roof, and a ghost floating up while it runs.
      for (let n = 0; n < 3; n++) {
        const ang = pen.time * (0.8 + n * 0.2) + n * 2.1
        const [sx, sy] = P(cx + Math.cos(ang) * 1.3, cy + Math.sin(ang) * 1.3, 6.5 + Math.sin(pen.time * 2 + n) * 0.8)
        const up = Math.floor(pen.time * 8 + n) % 2
        dot(px, sx, sy, rgb(0x18141e))
        dot(px, sx - 1, sy - up, rgb(0x18141e))
        dot(px, sx + 1, sy - up, rgb(0x18141e))
        dot(px, sx - 2, sy - 1 + up, rgb(0x18141e))
        dot(px, sx + 2, sy - 1 + up, rgb(0x18141e))
      }
      if (go) {
        const [sx, sy] = P(cx + 0.5, cy + 0.5, 5.8 + Math.sin(pen.time * 2) * 0.5)
        const white = rgb(0xeef0ff)
        rect(px, sx - 2, sy - 5, 5, 5, white)
        rect(px, sx - 1, sy - 6, 3, 1, white)
        dot(px, sx - 2, sy, white)
        dot(px, sx, sy, white)
        dot(px, sx + 2, sy, white)
        dot(px, sx - 1, sy - 4, rgb(0x22201e))
        dot(px, sx + 1, sy - 4, rgb(0x22201e))
        dot(px, sx, sy - 2, rgb(0x22201e))
      }
      break
    }
    case 'slide': {
      const turns = 2.5
      const N = 60
      const r = 0.74
      const z0 = 6.9
      const at = (u: number): [number, number, number] => {
        const ang = u * turns * TAU + Math.PI / 4
        return [cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, z0 - u * 6.4]
      }
      const back = (u: number) => Math.sin(u * turns * TAU + Math.PI / 4 + Math.PI / 4) < 0
      shadow(cx, cy, 1.0)
      const slideColor = second
      const run = (wantBack: boolean) => {
        for (let k = 0; k < N; k++) {
          const u0 = k / N
          if (back(u0 + 0.5 / N) !== wantBack) continue
          const a = at(u0)
          const c = at((k + 1) / N)
          seg(a[0], a[1], a[2] - 0.15, c[0], c[1], c[2] - 0.15, shade(main, 0.6), 1)
          seg(...a, ...c, k % 6 < 3 ? slideColor : shade(slideColor, 0.86), 3)
        }
        // Sliders on their mats.
        if (b.cycle >= 0) for (let n = 0; n < riders.length; n++) {
          const u = b.cycle / RIDES.slide.cycle * 1.6 - n * 0.2
          if (u < 0 || u > 1 || back(u) !== wantBack) continue
          const [sx, sy] = P(...at(u))
          rect(px, sx - 2, sy - 1, 5, 2, rgb(0x8a5a30))
          rider(sx, sy - 1, riders[n]!.id, riders[n]!.shirt, true)
        }
      }
      run(true)
      for (let k = 0; k < 7; k++) cyl(cx, cy, 0.36, k, k + 1, k % 2 ? rgb(0xffffff) : main, k === 6)
      const [dx, dy] = P(cx + 0.36, cy + 0.36, 0)
      rect(px, dx - 2, dy - 7, 4, 7, rgb(0x3a2a22))
      run(false)
      cone(cx, cy, 0.52, 7, 8.8, [main, rgb(0xffffff)], 8, 0)
      flag(cx, cy, 8.8, rgb(0xffd23f))
      break
    }
    case 'ship': {
      const long = (along ? b.w : b.d) / 2 - 0.25
      const L = long * 4
      const pivot = 7.6
      const D = 4.4
      const swing = go ? Math.sin(pen.clock * 1.35) * go * 1.15 : 0
      const perpX = ey
      const perpY = ex
      const toWorld = (u: number, v: number, side: number): [number, number, number] => {
        const uu = u * Math.cos(swing) - v * Math.sin(swing)
        const vv = u * Math.sin(swing) + v * Math.cos(swing)
        return [cx + (ex * uu) / 4 + perpX * side, cy + (ey * uu) / 4 + perpY * side, pivot + vv]
      }
      shadow(cx, cy, 1.4)
      const frame = (side: number) => {
        const ox = side * 0.6 * perpX
        const oy = side * 0.6 * perpY
        seg(cx + ox - ex * 1.1, cy + oy - ey * 1.1, 0, cx + ox, cy + oy, pivot, rgb(0x6a6f78), 2)
        seg(cx + ox + ex * 1.1, cy + oy + ey * 1.1, 0, cx + ox, cy + oy, pivot, rgb(0x6a6f78), 2)
      }
      frame(-1)
      const n = 8
      const hull = (side: number, c: number) => {
        const pts: [number, number, number][] = []
        for (let k = 0; k <= n; k++) {
          const u = -L + (2 * L * k) / n
          pts.push(toWorld(u, -D + Math.abs(u / L) ** 2 * 0.9, side))
        }
        for (let k = n; k >= 0; k--) {
          const u = -L + (2 * L * k) / n
          pts.push(toWorld(u * 0.9, -D - 2.6 * (1 - (u / L) ** 2), side))
        }
        face(pts, c)
        // Planks.
        for (const f of [0.35, 0.7]) {
          for (let k = 0; k < n; k++) {
            const u0 = -L + (2 * L * k) / n
            const u1 = -L + (2 * L * (k + 1)) / n
            const v0 = -D - 2.6 * f * (1 - (u0 / L) ** 2)
            const v1 = -D - 2.6 * f * (1 - (u1 / L) ** 2)
            seg(...toWorld(u0 * (1 - f * 0.08), v0, side), ...toWorld(u1 * (1 - f * 0.08), v1, side), shade(c, 0.78))
          }
        }
      }
      hull(-0.3, shade(main, 0.7))
      // The deck, riders along it.
      for (let k = 0; k < n; k++) {
        const u0 = -L + (2 * L * k) / n
        const u1 = -L + (2 * L * (k + 1)) / n
        const v = (u: number) => -D + Math.abs(u / L) ** 2 * 0.9
        face([toWorld(u0, v(u0), -0.3), toWorld(u1, v(u1), -0.3), toWorld(u1, v(u1), 0.3), toWorld(u0, v(u0), 0.3)], rgb(0x7a4a22))
      }
      for (let k = 0; k < Math.min(riders.length, 16); k++) {
        const u = -L * 0.8 + ((k % 8) * 1.6 * L) / 7
        const side = k < 8 ? -0.12 : 0.14
        const [sx, sy] = P(...toWorld(u, -D + Math.abs(u / L) ** 2 * 0.9 + 0.2, side))
        rider(sx, sy, riders[k]!.id, riders[k]!.shirt, Math.abs(swing) > 0.8)
      }
      seg(cx, cy, pivot, ...toWorld(0, -D, 0), rgb(0xc8ccd4), 2)
      hull(0.3, main)
      // A dragon's head at the bow, a curled tail at the stern.
      const [hx, hy] = P(...toWorld(L * 1.02, -D + 1.3, 0.32))
      rect(px, hx - 1, hy - 2, 3, 4, rgb(0x3aa04a))
      dot(px, hx + (along ? 2 : -2), hy - 2, rgb(0x3aa04a))
      dot(px, hx, hy - 1, rgb(0xffd23f))
      const [tx, ty] = P(...toWorld(-L * 1.02, -D + 1.2, 0.32))
      rect(px, tx - 1, ty - 2, 2, 3, second)
      frame(1)
      break
    }
    case 'octopus': {
      const a = turnOf(b, '', 0.85)
      shadow(cx, cy, 1.55)
      cyl(cx, cy, 1.35, 0, 0.2, rgb(0xc8c0b0))
      const arms = Array.from({ length: 8 }, (_, k) => {
        const ang = a + (k * TAU) / 8
        const lift = go ? Math.sin(pen.clock * 1.7 + (k % 4) * (Math.PI / 2)) * go : -0.6
        return { k, ang, x: cx + Math.cos(ang) * 1.22, y: cy + Math.sin(ang) * 1.22, z: 2.2 + lift * 1.5 }
      })
      arms.sort((p, q) => front(p.x, p.y) - front(q.x, q.y))
      const car = (c: (typeof arms)[number]) => {
        seg(cx, cy, 2.9, c.x, c.y, c.z + 0.6, c.k % 2 ? main : second, 2)
        const col = c.k % 2 ? second : main
        pole(c.x, c.y, c.z, c.z + 0.6, rgb(0x8a8e96))
        cyl(c.x, c.y, 0.2, c.z - 0.75, c.z, col, false)
        disc(c.x, c.y, 0.2, c.z, shade(col, 0.5))
        const [sx, sy] = P(c.x, c.y, c.z)
        const who = seat(c.k)
        if (who) rider(sx - 1, sy + 1, who.id, who.shirt, go > 0.7)
        const two = seat(c.k + 8)
        if (two) rider(sx + 2, sy + 2, two.id, two.shirt, go > 0.7)
      }
      for (const c of arms) if (front(c.x, c.y) < cx + cy) car(c)
      cyl(cx, cy, 0.34, 0.2, 2.9, main)
      cone(cx, cy, 0.5, 2.9, 3.9, [second, rgb(0xffffff)], 8, a)
      for (const c of arms) if (front(c.x, c.y) >= cx + cy) car(c)
      break
    }
    case 'scrambler': {
      const a = turnOf(b, 'a', 0.9)
      const c = turnOf(b, 'c', -2)
      shadow(cx, cy, 1.5)
      cyl(cx, cy, 1.42, 0, 0.18, rgb(0x5a5e66))
      for (let k = 0; k < 24; k++) {
        const ang = (k * TAU) / 24
        const [sx, sy] = P(cx + Math.cos(ang) * 1.38, cy + Math.sin(ang) * 1.38, 0.18)
        dot(px, sx, sy, k % 2 ? main : second)
      }
      cyl(cx, cy, 0.2, 0.18, 1.3, rgb(0x9a9ea6))
      const cars: { x: number; y: number; k: number; hx: number; hy: number }[] = []
      for (let i = 0; i < 3; i++) {
        const pa = a + (i * TAU) / 3
        const hx = cx + Math.cos(pa) * 0.82
        const hy = cy + Math.sin(pa) * 0.82
        seg(cx, cy, 1.2, hx, hy, 1.0, rgb(0x9a9ea6), 2)
        for (let j = 0; j < 4; j++) {
          const q = c + (j * TAU) / 4
          cars.push({ x: hx + Math.cos(q) * 0.42, y: hy + Math.sin(q) * 0.42, k: i * 4 + j, hx, hy })
        }
      }
      cars.sort((p, q) => front(p.x, p.y) - front(q.x, q.y))
      for (const car of cars) {
        seg(car.hx, car.hy, 1.0, car.x, car.y, 0.75, rgb(0x7a7e86))
        const col = car.k % 2 ? main : second
        cyl(car.x, car.y, 0.17, 0.28, 0.72, col, false)
        disc(car.x, car.y, 0.17, 0.72, shade(col, 0.5))
        const who = seat(car.k)
        const [sx, sy] = P(car.x, car.y, 0.72)
        if (who) rider(sx, sy + 1, who.id, who.shirt, go > 0.8)
      }
      break
    }
    case 'sky': {
      const t = b.cycle >= 0 ? b.cycle / RIDES.sky.cycle : 0
      const ease = (u: number) => u * u * (3 - 2 * u)
      const h = t < 0.42 ? ease(t / 0.42) : t < 0.58 ? 1 : 1 - ease((t - 0.58) / 0.42)
      const top = 26.4 + (b.sections ?? 0) * (TOWER_SECTIONS.sky?.metres ?? 4)
      const z = 0.4 + h * (top - 6.4)
      shadow(cx, cy, 0.9)
      box(b.x + 0.15, b.y + 0.15, b.x + b.w - 0.15, b.y + b.d - 0.15, 0, 0.4, rgb(0xb8bcc4))
      for (let k = 0; 0.4 + k * 2 < top; k++) cyl(cx, cy, 0.2, 0.4 + k * 2, Math.min(top, 0.4 + (k + 1) * 2), k % 2 ? second : main, false)
      disc(cx, cy, 0.24, top, rgb(0xd8dce4))
      const [bx, by] = P(cx, cy, top)
      rect(px, bx - 1, by - 3, 2, 3, Math.floor(pen.time * 2) % 2 ? rgb(0xff4a4a) : rgb(0x7a2020))
      const rot = turnOf(b, '', 0.35)
      cyl(cx, cy, 0.64, z, z + 1.7, rgb(0xe8eaee))
      for (let k = 0; k < 10; k++) {
        const ang = rot + (k * TAU) / 10
        if (Math.sin(ang + Math.PI / 4) < 0.1) continue
        const [sx, sy] = P(cx + Math.cos(ang) * 0.64, cy + Math.sin(ang) * 0.64, z + 1.35)
        rect(px, sx - 1, sy, 3, 5, rgb(0x2a4a7a))
        const who = seat(k)
        if (who) {
          dot(px, sx, sy + 2, who.shirt)
          dot(px, sx, sy + 1, rgb(0xf2c79a))
        }
      }
      disc(cx, cy, 0.7, z + 1.75, main)
      bulbs(cx, cy, 0.66, z + 0.05, 14)
      break
    }
    case 'flipper': {
      const perpX = -ey
      const perpY = ex
      const axle = 6
      const R = 3.2
      const theta = turnOf(b, '', 2.1)
      const half = (along ? b.w : b.d) / 2
      shadow(cx, cy, 1.3)
      top(b.x + 0.1, b.y + 0.1, b.x + b.w - 0.1, b.y + b.d - 0.1, 0.02, rgb(0xb8b0a0))
      const tower = (s: number) => {
        const tx = cx + ex * s * (half - 0.25)
        const ty = cy + ey * s * (half - 0.25)
        box(tx - 0.16, ty - 0.16, tx + 0.16, ty + 0.16, 0, axle + 0.3, second)
      }
      const gx = cx + (perpX * Math.sin(theta) * R) / 4
      const gy = cy + (perpY * Math.sin(theta) * R) / 4
      const gz = axle - Math.cos(theta) * R
      const behind = front(gx, gy) < cx + cy
      tower(-1)
      const arm = (s: number) => seg(cx + ex * s * (half - 0.4), cy + ey * s * (half - 0.4), axle, gx + ex * s * (half - 0.4), gy + ey * s * (half - 0.4), gz, rgb(0x8a8e96), 2)
      const gondola = () => {
        arm(-1)
        const a0 = [gx - ex * (half - 0.45), gy - ey * (half - 0.45), gz] as const
        const a1 = [gx + ex * (half - 0.45), gy + ey * (half - 0.45), gz] as const
        seg(...a0, ...a1, main, 5)
        seg(a0[0], a0[1], a0[2] + 0.25, a1[0], a1[1], a1[2] + 0.25, shade(main, 1.25), 1)
        const up = Math.cos(theta) > -0.2
        for (let k = 0; k < Math.min(riders.length, 12); k++) {
          const u = (k % 6) / 5 - 0.5
          const [sx, sy] = P(gx + ex * u * (half - 0.6) * 2, gy + ey * u * (half - 0.6) * 2, gz)
          const who = riders[k]!
          if (up) rider(sx, sy - 2, who.id, who.shirt, go > 0.6)
          else {
            dot(px, sx, sy + 2, who.shirt)
            dot(px, sx, sy + 3, rgb(0xf2c79a))
            dot(px, sx, sy + 4, rgb(0x2a1e16))
          }
        }
        arm(1)
      }
      if (behind) gondola()
      seg(cx - ex * (half - 0.25), cy - ey * (half - 0.25), axle, cx + ex * (half - 0.25), cy + ey * (half - 0.25), axle, rgb(0x5a5e66), 2)
      if (!behind) gondola()
      tower(1)
      break
    }
    case 'pendulum': {
      const pivot = 13
      const L = 10
      const amp = go * 2.0
      const theta = amp * Math.sin(pen.clock * 1.05)
      const spinA = turnOf(b, '', 2.4)
      shadow(cx, cy, 1.5)
      cyl(cx, cy, 1.0, 0, 0.3, rgb(0xc8c0b0))
      const perpX = -ey
      const perpY = ex
      const legs = (side: number) => {
        const ox = side * 1.2 * perpX
        const oy = side * 1.2 * perpY
        seg(cx + ox - ex * 1.25, cy + oy - ey * 1.25, 0, cx + ox * 0.3, cy + oy * 0.3, pivot, second, 3)
        seg(cx + ox + ex * 1.25, cy + oy + ey * 1.25, 0, cx + ox * 0.3, cy + oy * 0.3, pivot, second, 3)
      }
      // Which side of the frame is nearer the eye.
      const near = front(perpX, perpY) > 0 ? 1 : -1
      legs(-near)
      const dx = cx + (ex * Math.sin(theta) * L) / 4
      const dy = cy + (ey * Math.sin(theta) * L) / 4
      const dz = pivot - Math.cos(theta) * L
      seg(cx, cy, pivot, dx, dy, dz, rgb(0x9a9ea6), 3)
      // The disc, tilted with the arm, its seats facing out.
      const seats = Array.from({ length: 16 }, (_, k) => {
        const ang = spinA + (k * TAU) / 16
        const u = Math.cos(ang) * 0.8
        const v = Math.sin(ang) * 0.8
        return { k, x: dx + ex * u * Math.cos(theta) + perpX * v, y: dy + ey * u * Math.cos(theta) + perpY * v, z: dz + u * 4 * Math.sin(theta) }
      })
      const ring = [...seats].sort((p, q) => p.k - q.k)
      face(ring.map(s => [s.x, s.y, s.z]), main)
      face(ring.map(s => [dx + (s.x - dx) * 0.55, dy + (s.y - dy) * 0.55, dz + (s.z - dz) * 0.55]), shade(main, 1.2))
      seats.sort((p, q) => front(p.x, p.y) - front(q.x, q.y))
      for (const s of seats) {
        const [sx, sy] = P(s.x, s.y, s.z)
        rect(px, sx - 1, sy - 2, 3, 3, s.k % 2 ? rgb(0xffd23f) : rgb(0x22252c))
        const who = seat(s.k)
        if (who) rider(sx, sy - 1, who.id, who.shirt, Math.abs(theta) > 1)
      }
      disc(cx, cy, 0.14, pivot, rgb(0x4a4f58))
      legs(near)
      break
    }
    case 'tower': {
      // The column's top and how high the car is hauled, both raised by the sections built on.
      const top = 23 + (b.sections ?? 0) * (TOWER_SECTIONS.tower?.metres ?? 4)
      const peak = top - 3
      const t = b.cycle >= 0 ? b.cycle / RIDES.tower.cycle : 0
      const h = b.cycle >= 0 ? (t < 0.62 ? 1 + (t / 0.62) * (peak - 1) : t < 0.7 ? peak : peak - Math.min(1, (t - 0.7) / 0.08) ** 2 * (peak - 1)) : 1
      const column = (z0: number, z1: number) => {
        if (z1 <= z0) return
        box(cx - 0.2, cy - 0.2, cx + 0.2, cy + 0.2, z0, z1, main)
        // A joint between every two sections, and lights chasing up the column.
        for (let z = 4; z < top - 1; z += 4) if (z > z0 && z < z1) {
          const [sx, sy] = P(cx, cy, z)
          rect(px, sx - 3, sy, 7, 1, shade(main, 0.62))
        }
        for (let k = 0; k * 1.6 + 1 < top - 1; k++) {
          const z = 1 + k * 1.6
          if (z < z0 || z > z1) continue
          const [sx, sy] = P(cx + 0.2, cy + 0.2, z)
          dot(px, sx - 1, sy, (k + Math.floor(pen.time * 8)) % 4 === 0 ? rgb(0xfff2a0) : shade(main, 0.75))
        }
      }
      shadow(cx, cy, 1.0)
      cyl(cx, cy, 0.85, 0, 0.4, rgb(0xa0a4ac))
      // The column up to the car, the car round it, and the column coming out of its middle above.
      column(0.4, h)
      cyl(cx, cy, 0.72, h, h + 1.1, second)
      ellipse(px, ...P(cx, cy, h + 1.1), 0.36 * HW * 1.414, 0.36 * HH * 1.414, shade(second, 0.5))
      column(h + 1.1, top)
      for (let k = 0; k < Math.min(riders.length, 8); k++) {
        const ang = (k * TAU) / 8
        if (Math.sin(ang + Math.PI / 4) < 0) continue
        const [sx, sy] = P(cx + Math.cos(ang) * 0.74, cy + Math.sin(ang) * 0.74, h + 0.6)
        rider(sx, sy, riders[k]!.id, riders[k]!.shirt, t > 0.7 && t < 0.8)
        // Legs dangling below the seat.
        dot(px, sx - 1, sy + 4, pantsColor(riders[k]!.id))
        dot(px, sx, sy + 4, pantsColor(riders[k]!.id))
      }
      disc(cx, cy, 0.3, top + 0.2, rgb(0xff4a4a))
      flag(cx, cy, top + 0.2, second)
      break
    }
  }
}

const pantsColor = (id: number) => [rgb(0x2a3a6a), rgb(0x3a3a42), rgb(0x5a4a32)][id % 3]!

const STALL_SIGN: Record<StallKind, string> = { burger: 'burger', drinks: 'drink', icecream: 'icecream', balloons: 'balloon', toilets: 'toilet' }

export function drawStall(b: Building) {
  const kind = b.kind as StallKind
  const color = css(STALLS[kind].color)
  const x0 = b.x + 0.14
  const y0 = b.y + 0.14
  const x1 = b.x + 0.86
  const y1 = b.y + 0.86
  const px = pen.px
  shadow(b.x + 0.5, b.y + 0.5, 0.48, 0.78)
  if (kind === 'toilets') {
    box(x0, y0, x1, y1, 0, 2.3, rgb(0xe8e4dc))
    box(x0 - 0.04, y0 - 0.04, x1 + 0.04, y1 + 0.04, 2.3, 2.6, color)
    for (const [dx, c] of [[0.3, rgb(0x3a7ae8)], [0.65, rgb(0xe84a7a)]] as const) {
      const [sx, sy] = P(x0 + dx, y1, 0)
      rect(px, sx - 2, sy - 9, 4, 9, shade(c, 0.6))
      dot(px, sx - 1, sy - 7, rgb(0xffffff))
    }
  } else {
    box(x0, y0, x1, y1, 0, 2.2, color)
    // The counter: a dark hatch with the seller in it.
    const [sx, sy] = P(x0 + 0.36, y1, 1.1)
    rect(px, sx - 4, sy - 5, 8, 5, rgb(0x2a2420))
    rect(px, sx - 1, sy - 5, 3, 3, rgb(0xf2c79a))
    rect(px, sx - 2, sy - 2, 5, 2, rgb(0xffffff))
    rect(px, sx - 5, sy, 10, 1, shade(color, 1.25))
    // A striped awning over the front.
    const n = 6
    for (let k = 0; k < n; k++) {
      const a = x0 + ((x1 - x0) * k) / n
      const c = x0 + ((x1 - x0) * (k + 1)) / n
      face([[a, y1, 2.3], [c, y1, 2.3], [c, y1 + 0.2, 1.8], [a, y1 + 0.2, 1.8]], k % 2 ? rgb(0xffffff) : color)
      const p = y0 + ((y1 - y0) * k) / n
      const q = y0 + ((y1 - y0) * (k + 1)) / n
      face([[x1, p, 2.3], [x1, q, 2.3], [x1 + 0.2, q, 1.8], [x1 + 0.2, p, 1.8]], shade(k % 2 ? rgb(0xffffff) : color, 0.8))
    }
    box(x0 - 0.04, y0 - 0.04, x1 + 0.04, y1 + 0.04, 2.3, 2.5, rgb(0xffffff))
  }
  if (kind === 'balloons') {
    for (let k = 0; k < 5; k++) {
      const [sx, sy] = P(b.x + 0.5, b.y + 0.5, 2.5)
      const bx = sx - 6 + k * 3
      const by = sy - 12 - (k % 2) * 4 + Math.round(Math.sin(pen.time * 2 + k))
      line(px, sx, sy, bx, by + 3, rgb(0xdddddd))
      const c = [rgb(0xff4a4a), rgb(0xffd23f), rgb(0x4aa8ff), rgb(0x3ddc84), rgb(0xff8ac8)][k]!
      ellipse(px, bx, by, 2, 3, c)
      dot(px, bx - 1, by - 1, shade(c, 1.4))
    }
  } else {
    const [sx, sy] = P(b.x + 0.5, b.y + 0.5, 2.5)
    sign(sx, sy, STALL_SIGN[kind], rgb(0xffffff))
  }
}

/** The tile's diamond corners on the screen, for outlines. */
export function diamond(x: number, y: number, z = 0): number[] {
  return [...P(x, y, z), ...P(x + 1, y, z), ...P(x + 1, y + 1, z), ...P(x, y + 1, z)]
}
export { HH, HW }
