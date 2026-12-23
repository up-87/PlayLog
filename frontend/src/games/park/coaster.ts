/**
 * Thrill Acres' roller coasters: a track laid piece by piece from a station and closed once it comes
 * back round into it, level and straight. The track has a pitch and a bank, as a real one does:
 * slopes ease from flat to a climb or a drop and from there to a steep one through transition
 * pieces; turns are quarter circles of 2, 6 or 10 metres, flat, climbing or diving, plain or banked,
 * the bank rolled in and out by pieces of its own; loops and corkscrews turn riders over. Each kind
 * of coaster has its own pieces, top height, bank, train and feel. The train runs the track by
 * gravity, friction, the chain lift and the launch; a test run measures its speed, drops, forces,
 * inversions and air time and rates it.
 */

/** How steeply the track runs: down steeply, down, level, up, up steeply. */
export type Pitch = -2 | -1 | 0 | 1 | 2
/** How the track is rolled: to the left, not at all, to the right. */
export type Bank = -1 | 0 | 1
/** A quarter turn, small, medium or large. */
export type CurveKind = 'leftS' | 'rightS' | 'leftM' | 'rightM' | 'leftL' | 'rightL' | 'leftX' | 'rightX'
export type LaidKind = 'straight' | 'up' | 'down' | CurveKind | 'bankLeft' | 'bankRight' | 'unbank' | 'loop' | 'corkLeft' | 'corkRight' | 'launch' | 'brakes'
export type PieceKind = 'station' | LaidKind
/**
 * A piece of track from a tile, entered heading [dir] (0 +x, 1 +y, 2 −x, 3 −y) at height [h]
 * (metres), pitched and banked as the piece before left it.
 */
export type Piece = { x: number; y: number; dir: number; h: number; pitch: Pitch; bank: Bank; kind: PieceKind; chain: boolean }

export type CoasterType = 'family' | 'wooden' | 'mine' | 'mouse' | 'looping' | 'inverted' | 'launched' | 'hyper'
export type CurveSize = 'S' | 'M' | 'L' | 'X'

export type CoasterSpec = {
  /** What the station costs, and a tile's length of track. */
  station: number
  track: number
  /** The highest the track may go, in metres. */
  maxH: number
  /** The sizes of turn it can take. */
  curves: CurveSize[]
  /** Whether it has steep slopes, loops, corkscrews, launch track. */
  steep: boolean
  loop: boolean
  cork: boolean
  launch: boolean
  /** How far its banked turns may roll, in degrees, as steep as the train's speed asks; 0 for none (a wild mouse turns flat). */
  bank: number
  /** How many tiles a slope takes to ease from level to a climb, and from a climb to a steep one: big coasters round their valleys wide. */
  ease: readonly [number, number]
  /** Over how many metres its crests and valleys are rounded: wide on the big fast ones, as on real coasters. */
  round: number
  /** Climbs by a chain lift (else by its launch track). */
  chain: boolean
  launchSpeed: number
  cars: number
  seats: number
  friction: number
  /** Added to the excitement, and what intensity and nausea are multiplied by. */
  thrill: number
  intensity: number
  nausea: number
  /** Drawn as: rails, sleepers, supports, cars, and how. Colours are 0xRRGGBB. */
  look: { rail: number; tie: number; support: number; car: number; trim: number; wood?: boolean; hangs?: boolean; mine?: boolean; mouse?: boolean; spine?: number }
}

/** The kinds of coaster, from gentle to wild. */
export const COASTERS: Record<CoasterType, CoasterSpec> = {
  family: {
    station: 250, track: 30, maxH: 10, curves: ['S', 'M'], steep: false, loop: false, cork: false, launch: false, bank: 35, ease: [1, 1], round: 1.5, chain: true, launchSpeed: 0,
    cars: 4, seats: 2, friction: 1, thrill: 0.3, intensity: 0.6, nausea: 0.6,
    look: { rail: 0x3ddc84, tie: 0x2a7a4a, support: 0xffd23f, car: 0xff6b9a, trim: 0xffffff },
  },
  mine: {
    station: 350, track: 38, maxH: 14, curves: ['S', 'M', 'L'], steep: false, loop: false, cork: false, launch: false, bank: 30, ease: [1, 1], round: 2, chain: true, launchSpeed: 0,
    cars: 5, seats: 2, friction: 1.15, thrill: 0.8, intensity: 0.75, nausea: 0.8,
    look: { rail: 0x8a8e96, tie: 0x6b4426, support: 0x8a5a30, car: 0x9a5a2a, trim: 0x3a3a40, wood: true, mine: true },
  },
  wooden: {
    station: 350, track: 36, maxH: 28, curves: ['M', 'L', 'X'], steep: true, loop: false, cork: false, launch: false, bank: 50, ease: [2, 2], round: 5, chain: true, launchSpeed: 0,
    cars: 4, seats: 4, friction: 1.3, thrill: 0.9, intensity: 1.05, nausea: 1.2,
    look: { rail: 0x9a9ca4, tie: 0x7a5432, support: 0xc8a070, car: 0xd8322c, trim: 0xf0d050, wood: true },
  },
  mouse: {
    station: 300, track: 34, maxH: 14, curves: ['S', 'M'], steep: true, loop: false, cork: false, launch: false, bank: 0, ease: [1, 1], round: 1, chain: true, launchSpeed: 0,
    cars: 1, seats: 4, friction: 1.05, thrill: 1.8, intensity: 1, nausea: 1.3,
    look: { rail: 0xe8e8e8, tie: 0x4a4f5a, support: 0x4a90d9, car: 0xffa030, trim: 0x30303a, mouse: true },
  },
  looping: {
    station: 400, track: 44, maxH: 32, curves: ['M', 'L', 'X'], steep: true, loop: true, cork: true, launch: false, bank: 75, ease: [2, 2], round: 5, chain: true, launchSpeed: 0,
    cars: 5, seats: 4, friction: 1, thrill: 0.4, intensity: 1, nausea: 1,
    look: { rail: 0xff4a4a, tie: 0xb02828, support: 0xf2f2f2, car: 0x2850c8, trim: 0xffd23f, spine: 0xc83030 },
  },
  inverted: {
    station: 500, track: 52, maxH: 36, curves: ['M', 'L', 'X'], steep: true, loop: true, cork: true, launch: false, bank: 80, ease: [2, 2], round: 5, chain: true, launchSpeed: 0,
    cars: 6, seats: 4, friction: 1, thrill: 0.9, intensity: 1.08, nausea: 1.1,
    look: { rail: 0x3a6ad8, tie: 0x23408a, support: 0xffc020, car: 0xf0f0f0, trim: 0x3a6ad8, hangs: true, spine: 0x2a50b0 },
  },
  launched: {
    station: 600, track: 56, maxH: 44, curves: ['M', 'L', 'X'], steep: true, loop: true, cork: true, launch: true, bank: 80, ease: [2, 2], round: 5, chain: false, launchSpeed: 28,
    cars: 5, seats: 4, friction: 1, thrill: 1, intensity: 1.05, nausea: 1,
    look: { rail: 0x30303a, tie: 0x18181e, support: 0x9b7bff, car: 0x30d8c0, trim: 0x18181e, spine: 0x48485a },
  },
  hyper: {
    station: 700, track: 60, maxH: 56, curves: ['M', 'L', 'X'], steep: true, loop: false, cork: false, launch: false, bank: 75, ease: [3, 3], round: 8, chain: true, launchSpeed: 0,
    cars: 7, seats: 4, friction: 0.95, thrill: 1, intensity: 0.95, nausea: 0.9,
    look: { rail: 0xffd23f, tie: 0xb08a1a, support: 0x4ab0f0, car: 0xe02850, trim: 0xffffff, spine: 0xd0a020 },
  },
}

export const COASTER_TYPES = Object.keys(COASTERS) as CoasterType[]

const CURVES: Record<CurveKind, { side: 1 | -1; n: number; size: CurveSize }> = {
  leftS: { side: -1, n: 1, size: 'S' }, rightS: { side: 1, n: 1, size: 'S' },
  leftM: { side: -1, n: 2, size: 'M' }, rightM: { side: 1, n: 2, size: 'M' },
  leftL: { side: -1, n: 3, size: 'L' }, rightL: { side: 1, n: 3, size: 'L' },
  // The sweeping turns of the big coasters, eighteen metres round.
  leftX: { side: -1, n: 5, size: 'X' }, rightX: { side: 1, n: 5, size: 'X' },
}
export const isCurve = (kind: PieceKind): kind is CurveKind => kind in CURVES

/** The pieces a coaster of [type] has, in the order the builder shows them. */
export function piecesOf(type: CoasterType): LaidKind[] {
  const spec = COASTERS[type]
  const curves = (['S', 'M', 'L', 'X'] as const).filter(size => spec.curves.includes(size)).flatMap(size => [`left${size}`, `right${size}`] as CurveKind[])
  return [
    'straight', 'up', 'down', ...curves,
    ...(spec.bank ? (['bankLeft', 'unbank', 'bankRight'] as const) : []),
    ...(spec.loop ? (['loop'] as const) : []),
    ...(spec.cork ? (['corkLeft', 'corkRight'] as const) : []),
    ...(spec.launch ? (['launch'] as const) : []),
    'brakes',
  ]
}
export const seatsOf = (coaster: Coaster) => COASTERS[coaster.type].cars * COASTERS[coaster.type].seats

/** How many tiles on a piece runs: a slope easing into or out of a steep one takes two, to round its valley. */
function aheadOf(kind: PieceKind, pitch: Pitch, ease: readonly [number, number]): number {
  if (kind === 'up') return pitch >= 1 || pitch <= -2 ? ease[1] : ease[0]
  if (kind === 'down') return pitch <= -1 || pitch >= 2 ? ease[1] : ease[0]
  return kind === 'loop' ? 2 : kind === 'corkLeft' || kind === 'corkRight' ? 3 : 1
}
/** How long a piece is, in tiles of track. */
function lengthOf(kind: PieceKind, pitch: Pitch, ease: readonly [number, number]): number {
  if (isCurve(kind)) return (Math.PI / 2) * (CURVES[kind].n - 0.5)
  return kind === 'loop' || kind === 'corkLeft' || kind === 'corkRight' ? 4 : aheadOf(kind, pitch, ease)
}
/** What a piece costs on a coaster of [type], laid where the track is pitched [pitch]: by its length, launch track dearer. */
export const pieceCost = (type: CoasterType, kind: PieceKind, pitch: Pitch = 0) =>
  Math.round(COASTERS[type].track * lengthOf(kind, pitch, COASTERS[type].ease) * (kind === 'launch' ? 3 : kind === 'loop' || kind.startsWith('cork') ? 1.3 : 1))
/** What a coaster has cost: station and track. */
export const coasterCost = (coaster: Coaster) => COASTERS[coaster.type].station + coaster.pieces.slice(3).reduce((s, p) => s + pieceCost(coaster.type, p.kind, p.pitch), 0)

export type TestResult = {
  ok: boolean
  /** Why not, when it is not: the train stalls on the way round, or falls out of an inversion too slow. */
  stalled?: boolean
  maxSpeed: number
  length: number
  duration: number
  drops: number
  highestDrop: number
  maxLateral: number
  maxVertical: number
  minVertical: number
  airtime: number
  inversions: number
  excitement: number
  intensity: number
  nausea: number
}

export type Train = { s: number; v: number; state: 'loading' | 'running'; wait: number; best: number; since: number }

export type Coaster = {
  type: CoasterType
  pieces: Piece[]
  closed: boolean
  test?: TestResult
  train: Train
  /** The track, sampled every metre along it: where it is (tiles across, metres up) and how it lies. */
  path?: Sample[]
}

/**
 * A point of the track. [dx, dy] is the heading on the ground; [r] the turn's radius in metres,
 * to the right when positive, 0 when straight; [roll] how far it is rolled, to the right when
 * positive (radians); [loop] how far round a loop, when in one.
 */
export type Sample = {
  x: number; y: number; h: number; dx: number; dy: number; r: number; roll: number
  /** How far into its bank the track is, −1 (left) to 1 (right): the roll it is given follows the speed. */
  bank: number
  chain: boolean; station: boolean; launch: boolean; brake: boolean; loop?: number; cork?: boolean
}

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const
/** Metres to a tile. */
export const TILE_M = 4
/** How much a tile of track climbs at each pitch, in metres: a climb is 27°, a steep one 56°. */
const SLOPE: Record<Pitch, number> = { [-2]: -6, [-1]: -2, 0: 0, 1: 2, 2: 6 }
/** How much a climbing quarter turn climbs, by its size: about a climb's slope along its arc. */
const CURVE_RISE = [0, 2, 5, 8, 11, 14]
/** A loop's radius in metres, and the wider one its forces are felt by (loops are tear-shaped). */
/** A loop's height and its half-width at the bottom, in metres: a teardrop, tight over its top as a real one is. */
export const LOOP_H = 17
const LOOP_W = 5.5
/** How tight it turns over its top, for the speed it needs there. */
export const LOOP_R = 4
const LOOP_FEEL = 16
/** How far round its axis a corkscrew winds the track, in metres. */
const CORK_R = 3.5
const G = 9.81

export function newCoaster(x: number, y: number, dir: number, type: CoasterType = 'looping'): Coaster {
  const [dx, dy] = DIRS[dir]!
  const pieces: Piece[] = [0, 1, 2].map(k => ({ x: x + dx * k, y: y + dy * k, dir, h: 0, pitch: 0, bank: 0, kind: 'station' as const, chain: false }))
  return { type, pieces, closed: false, train: { s: 0, v: 0, state: 'loading', wait: 6, best: 0, since: 0 } }
}

type End = { x: number; y: number; dir: number; h: number; pitch: Pitch; bank: Bank }

const pitchAfter = (p: { pitch: Pitch; kind: PieceKind }): Pitch => (p.kind === 'up' ? p.pitch + 1 : p.kind === 'down' ? p.pitch - 1 : p.pitch) as Pitch
const bankAfter = (p: { bank: Bank; kind: PieceKind }): Bank => (p.kind === 'bankLeft' ? -1 : p.kind === 'bankRight' ? 1 : p.kind === 'unbank' ? 0 : p.bank)
function climbOf(p: { pitch: Pitch; kind: PieceKind }, ease: readonly [number, number]): number {
  if (p.kind === 'loop' || p.kind === 'corkLeft' || p.kind === 'corkRight') return 0
  if (isCurve(p.kind)) return Math.sign(p.pitch) * CURVE_RISE[CURVES[p.kind].n]!
  return (aheadOf(p.kind, p.pitch, ease) * (SLOPE[p.pitch] + SLOPE[pitchAfter(p)])) / 2
}

/** Where the track goes on after [p], on a coaster eased as [ease]: the tile, heading, height, pitch and bank. */
export function after(p: Piece, ease: readonly [number, number]): End {
  const [fx, fy] = DIRS[p.dir]!
  const [rx, ry] = DIRS[(p.dir + 1) % 4]!
  let ahead = aheadOf(p.kind, p.pitch, ease)
  let side = 0
  let dir = p.dir
  if (isCurve(p.kind)) {
    const { side: s, n } = CURVES[p.kind]
    ahead = n - 1
    side = s * n
    dir = (p.dir + (s > 0 ? 1 : 3)) % 4
  } else if (p.kind === 'corkLeft' || p.kind === 'corkRight') side = p.kind === 'corkRight' ? 1 : -1
  return { x: p.x + fx * ahead + rx * side, y: p.y + fy * ahead + ry * side, dir, h: p.h + climbOf(p, ease), pitch: pitchAfter(p), bank: bankAfter(p) }
}

/** Where the track goes on from its last piece. */
export function endOf(coaster: Coaster): End {
  return after(coaster.pieces.at(-1)!, COASTERS[coaster.type].ease)
}

/** A point of a piece before the track is measured out: [t] how far through the piece. */
type Point = Omit<Sample, 'chain' | 'station' | 'launch' | 'brake'> & { t: number }

const smooth = (t: number) => t * t * (3 - 2 * t)

/**
 * A piece's centre line, [n] points a tile: on the ground in tiles (a tile's middle at x + 0.5),
 * up in metres, with its heading, turn and roll, from where it comes in to where it leaves.
 */
function trace(p: Piece, spec: CoasterSpec, n = 16): Point[] {
  const [fx, fy] = DIRS[p.dir]!
  const [rx, ry] = DIRS[(p.dir + 1) % 4]!
  const ex = p.x + 0.5 - fx * 0.5
  const ey = p.y + 0.5 - fy * 0.5
  // Until a test run has measured the speed, a bank rolls half as far as it may.
  const bank = (spec.bank * Math.PI) / 360
  const exit = after(p, spec.ease)
  const bankAt = (t: number) => p.bank + (exit.bank - p.bank) * smooth(t)
  const out: Point[] = []
  if (isCurve(p.kind)) {
    const { side, n: size } = CURVES[p.kind]
    const r = size - 0.5
    const cx = ex + rx * side * r
    const cy = ey + ry * side * r
    const count = Math.max(4, Math.round(n * lengthOf(p.kind, p.pitch, spec.ease)))
    const rise = climbOf(p, spec.ease)
    for (let k = 0; k < count; k++) {
      const t = k / count
      const a = (t * Math.PI) / 2
      out.push({
        t, x: cx - rx * side * r * Math.cos(a) + fx * r * Math.sin(a), y: cy - ry * side * r * Math.cos(a) + fy * r * Math.sin(a), h: p.h + rise * t,
        dx: fx * Math.cos(a) + rx * side * Math.sin(a), dy: fy * Math.cos(a) + ry * side * Math.sin(a), r: side * r * TILE_M, roll: bank * p.bank, bank: p.bank,
      })
    }
    return out
  }
  if (p.kind === 'loop') {
    // A teardrop stood up along the heading over two tiles, wide at its foot and tight over its top,
    // edging aside at the top so it clears itself.
    const count = Math.round(LOOP_H * 3.2) * 2 + 8
    for (let k = 0; k < count; k++) {
      const t = k / count
      const a = t * Math.PI * 2
      const up = (1 - Math.cos(a)) / 2
      const ahead = t * 2 + (LOOP_W * Math.sin(a) * (1 - 0.4 * up)) / TILE_M
      const side = 0.3 * Math.sin(Math.PI * t)
      out.push({ t, x: ex + fx * ahead + rx * side, y: ey + fy * ahead + ry * side, h: p.h + LOOP_H * up, dx: fx, dy: fy, r: 0, roll: 0, bank: 0, loop: a })
    }
    return out
  }
  if (p.kind === 'corkLeft' || p.kind === 'corkRight') {
    // Three tiles on and one aside: the track winds once round a helix [CORK_R] metres about its
    // axis, the riders' heads kept to the axis, so it swings out against the roll, up and over, and
    // back, the riders upside down at its top.
    const side = p.kind === 'corkRight' ? 1 : -1
    const count = n * 6
    const R = CORK_R / TILE_M
    for (let k = 0; k < count; k++) {
      const t = k / count
      const turn = 2 * Math.PI * smooth(t)
      const shift = side * ((0.5 - 0.5 * Math.cos(Math.PI * t)) - R * Math.sin(turn))
      const lean = side * (0.5 * Math.PI * Math.sin(Math.PI * t) / 3 - R * Math.cos(turn) * 2 * Math.PI * (6 * t * (1 - t)) / 3)
      const dx = fx + rx * lean
      const dy = fy + ry * lean
      const l = Math.hypot(dx, dy)
      out.push({
        t, x: ex + fx * 3 * t + rx * shift, y: ey + fy * 3 * t + ry * shift, h: p.h + CORK_R * (1 - Math.cos(turn)),
        dx: dx / l, dy: dy / l, r: 0, roll: side * turn, bank: 0, cork: true,
      })
    }
    return out
  }
  // Straight on: the slope eases from the pitch it comes in at to the one it leaves at.
  const s0 = SLOPE[p.pitch]
  const s1 = SLOPE[exit.pitch]
  const L = aheadOf(p.kind, p.pitch, spec.ease)
  for (let k = 0; k < n * L; k++) {
    const t = k / (n * L)
    out.push({ t, x: ex + fx * L * t, y: ey + fy * L * t, h: p.h + L * (s0 * t + ((s1 - s0) * t * t) / 2), dx: fx, dy: fy, r: 0, roll: bank * bankAt(t), bank: bankAt(t) })
  }
  return out
}

/** The tiles a piece covers, and the heights it fills over each. */
function tilesOf(p: Piece, spec: CoasterSpec): { x: number; y: number; low: number; high: number }[] {
  const tiles = new Map<number, { x: number; y: number; low: number; high: number }>()
  const points = trace(p, spec, 24)
  // The middle of each step, so a point on a tile's edge counts for neither.
  for (let k = 0; k < points.length; k++) {
    const a = points[k]!
    const b = points[k + 1] ?? { ...a, x: a.x + (a.x - (points[k - 1] ?? a).x), y: a.y + (a.y - (points[k - 1] ?? a).y) }
    const x = Math.floor((a.x + b.x) / 2)
    const y = Math.floor((a.y + b.y) / 2)
    const key = y * 1000 + x
    const tile = tiles.get(key) ?? { x, y, low: Infinity, high: -Infinity }
    tile.low = Math.min(tile.low, a.h, b.h)
    tile.high = Math.max(tile.high, a.h, b.h)
    tiles.set(key, tile)
  }
  return [...tiles.values()]
}

/** The tiles the track covers, and how low it runs over each. */
export function trackTiles(coaster: Coaster): { x: number; y: number; low: number; over: boolean }[] {
  const spec = COASTERS[coaster.type]
  return coaster.pieces.flatMap(p => (p.kind === 'station' ? [{ x: p.x, y: p.y, low: 0, high: 0 }] : tilesOf(p, spec)).map(t => ({ x: t.x, y: t.y, low: t.low, over: false })))
}

export type Ground = (x: number, y: number) => 'free' | 'path' | 'water' | 'taken' | 'edge'

/** Whether [kind] may follow a track ending as [end] on a coaster of [type], before looking at the ground. */
export function fits(type: CoasterType, end: End, kind: LaidKind): boolean {
  const spec = COASTERS[type]
  if (!piecesOf(type).includes(kind)) return false
  const top = spec.steep ? 2 : 1
  switch (kind) {
    case 'straight': return true
    case 'up': return end.pitch < top && !(end.bank && end.pitch >= 1)
    case 'down': return end.pitch > -top && !(end.bank && end.pitch <= -1)
    case 'bankLeft': case 'bankRight': return end.bank === 0 && Math.abs(end.pitch) <= 1
    case 'unbank': return end.bank !== 0
    case 'loop': case 'corkLeft': case 'corkRight': case 'launch': case 'brakes': return end.pitch === 0 && end.bank === 0
    default: return Math.abs(end.pitch) <= 1 && (end.bank === 0 || end.bank === CURVES[kind].side)
  }
}

/**
 * Whether a piece of [kind] can go on next: it must follow on (see [fits]), the tiles must be free
 * (or a path the track runs at least 3 m over, or its own track 3 m apart), heights between 0 and
 * the coaster's top, and the station only entered to close the circuit.
 */
export function canAdd(coaster: Coaster, kind: LaidKind, ground: Ground): boolean {
  if (coaster.closed) return false
  const spec = COASTERS[coaster.type]
  const end = endOf(coaster)
  if (!fits(coaster.type, end, kind)) return false
  const piece: Piece = { ...end, kind, chain: false }
  const exit = after(piece, spec.ease)
  if (exit.h < 0 || exit.h > spec.maxH) return false
  if (kind === 'loop' && end.h + LOOP_H > spec.maxH + 4) return false
  // A track running down into the ground cannot level out in time.
  if (exit.h + Math.min(0, SLOPE[exit.pitch] / 2) < 0) return false
  const start = coaster.pieces[0]!
  const mine = coaster.pieces.flatMap(other => (other.kind === 'station' ? [{ x: other.x, y: other.y, low: 0, high: 0 }] : tilesOf(other, spec)))
  for (const t of tilesOf(piece, spec)) {
    if (t.x === start.x && t.y === start.y) return false
    const under = ground(t.x, t.y)
    if (under === 'edge' || under === 'taken') return false
    if (under === 'path' && t.low < 3) return false
    for (const o of mine) {
      if (o.x !== t.x || o.y !== t.y) continue
      if (t.low < o.high + 3 && t.high > o.low - 3) return false
    }
  }
  return true
}

/** Whether pieces laid now can be on the chain: on a climb, or levelling out of one. */
export const onClimb = (end: End, kind: LaidKind) => end.pitch > 0 || (kind === 'up' && end.pitch >= 0)

/** Adds a piece; true if it went on. The circuit closes when the track comes back into the station level, straight and on its heading. */
export function addPiece(coaster: Coaster, kind: LaidKind, chain: boolean, ground: Ground): boolean {
  if (!canAdd(coaster, kind, ground)) return false
  const end = endOf(coaster)
  coaster.pieces.push({ ...end, kind, chain: chain && COASTERS[coaster.type].chain && onClimb(end, kind) })
  const next = endOf(coaster)
  const start = coaster.pieces[0]!
  if (next.x === start.x && next.y === start.y && next.dir === start.dir && next.h === 0 && next.pitch === 0 && next.bank === 0) close(coaster)
  return true
}

export function removeLast(coaster: Coaster): boolean {
  if (coaster.pieces.length <= 3) return false
  coaster.pieces.pop()
  coaster.closed = false
  coaster.path = undefined
  coaster.test = undefined
  return true
}

function close(coaster: Coaster) {
  coaster.closed = true
  coaster.path = sample(coaster)
  coaster.train = { s: 0, v: 0, state: 'loading', wait: 4, best: 0, since: 0 }
}

/** How far apart two points of the track are, in metres. */
const apart = (a: { x: number; y: number; h: number }, b: { x: number; y: number; h: number }) => Math.hypot((b.x - a.x) * TILE_M, (b.y - a.y) * TILE_M, b.h - a.h)

/** [pieces] as points along them, flagged by what they are. */
function traceAll(pieces: Piece[], spec: CoasterSpec): (Point & { chain: boolean; station: boolean; launch: boolean; brake: boolean })[] {
  return pieces.flatMap(p => trace(p, spec).map(point => ({ ...point, chain: p.chain, station: p.kind === 'station', launch: p.kind === 'launch', brake: p.kind === 'brakes' })))
}

/** The track, a sample a metre along it, so a sample's rise is the sine of its slope. */
export function sample(coaster: Coaster): Sample[] {
  return measure(traceAll(coaster.pieces, COASTERS[coaster.type]), coaster.closed, COASTERS[coaster.type].round)
}

/** Points of a track, smoothed where pieces meet, measured out a metre at a time. */
function measure(points: (Point & { chain: boolean; station: boolean; launch: boolean; brake: boolean })[], closed: boolean, round = 1.4): Sample[] {
  const n = points.length
  if (n < 2) return []
  // Round the crests and valleys: a smoothing as wide as [round] metres (the points lie a quarter metre apart).
  const passes = Math.min(2400, Math.round(2 * (round / 0.25) ** 2))
  for (let pass = 0; pass < passes; pass++) {
    const h = points.map(s => s.h)
    for (let i = 0; i < n; i++) {
      const p = points[i]!
      if (p.station || p.loop !== undefined || p.cork) continue
      if (!closed && (i === 0 || i === n - 1)) continue
      p.h = (h[(i - 1 + n) % n]! + h[i]! * 2 + h[(i + 1) % n]!) / 4
    }
  }
  const out: Sample[] = []
  let along = 0
  let next = 0
  const count = closed ? n : n - 1
  for (let i = 0; i < count; i++) {
    const a = points[i]!
    const b = points[(i + 1) % n]!
    const d = apart(a, b)
    while (next <= along + d) {
      const t = d ? (next - along) / d : 0
      const roll = b.cork || a.cork ? a.roll + (b.roll - a.roll) * t : a.roll + (b.roll - a.roll) * t
      out.push({
        x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, dx: a.dx, dy: a.dy, r: a.r, roll, bank: a.bank + (b.bank - a.bank) * t,
        chain: a.chain, station: a.station, launch: a.launch, brake: a.brake,
        ...(a.loop !== undefined ? { loop: a.loop + ((b.loop ?? a.loop + 0.0001) > a.loop ? ((b.loop ?? a.loop) - a.loop) * t : 0) } : {}),
        ...(a.cork ? { cork: true } : {}),
      })
      next++
    }
    along += d
  }
  // The chain starts where the rounded track starts to rise, before its first chained piece.
  for (let i = 0; i < out.length; i++) {
    if (!out[i]!.chain || out[(i - 1 + out.length) % out.length]!.chain) continue
    for (let k = 1; k < out.length; k++) {
      const s = out[(i - k + out.length) % out.length]!
      const next = out[(i - k + 1 + out.length) % out.length]!
      if (s.chain || s.loop !== undefined || s.h >= next.h - 0.001) break
      s.chain = true
    }
  }
  // The chain runs on over the crest, up to where the rounded track stops rising, and a little past.
  for (let i = out.length - 1; i >= 0; i--) {
    if (!out[i]!.chain || out[(i + 1) % out.length]!.chain) continue
    let extra = 3
    for (let k = 1; k < out.length; k++) {
      const s = out[(i + k) % out.length]!
      const prev = out[(i + k - 1) % out.length]!
      if (s.chain || s.station || s.loop !== undefined) break
      if (s.h <= prev.h + 0.002 && --extra < 0) break
      s.chain = true
    }
  }
  return out
}

/** How a piece of [kind] would lie, laid next on [coaster]: its samples, to show before it is laid. */
export function ghostOf(coaster: Coaster, kind: LaidKind): Sample[] {
  const end = endOf(coaster)
  const last = coaster.pieces.at(-1)!
  const spec = COASTERS[coaster.type]
  return measure(traceAll([{ ...last }, { ...end, kind, chain: false }], spec), false).filter((_, i, all) => i >= all.length - Math.ceil(lengthOf(kind, end.pitch, spec.ease) * TILE_M * 1.3) - 2)
}

/** The track at [s] metres from the station's start, between samples. */
export function at(path: Sample[], s: number): Sample & { slope: number } {
  const n = path.length
  const wrapped = ((s % n) + n) % n
  const i = Math.floor(wrapped)
  const t = wrapped - i
  const a = path[i]!
  const b = path[(i + 1) % n]!
  return {
    ...a, x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, h: a.h + (b.h - a.h) * t, roll: a.roll + (b.roll - a.roll) * t,
    loop: a.loop !== undefined ? a.loop + (b.loop !== undefined && b.loop > a.loop ? (b.loop - a.loop) * t : 0) : undefined, slope: b.h - a.h,
  }
}

/** Moves the train on by [dt]; returns 'lap' when it is back in the station, 'stalled' when it has made no headway for long. */
export function runTrain(coaster: Coaster, dt: number): 'lap' | 'stalled' | undefined {
  const path = coaster.path
  if (!path) return undefined
  const spec = COASTERS[coaster.type]
  const train = coaster.train
  const length = path.length
  if (train.state === 'loading') return undefined
  const here = at(path, train.s)
  // As on a real train: rolling resistance of about one per cent of its weight (more on wood),
  // air drag of a 6 t train with a front of some 3 m², and a little more on the wheels in a turn.
  let a = -G * Math.max(-1, Math.min(1, here.slope)) - (0.009 * G * spec.friction + 0.00028 * train.v * train.v) * Math.sign(train.v)
  if (here.r) a -= (0.0012 / Math.max(1, Math.abs(here.r) / 4)) * train.v * train.v * Math.sign(train.v)
  train.v += a * dt
  // The chain pulls the train up at a walking pace; the launch track hurls it; the station's tyres push it out.
  if (here.chain && train.v < 3.2) train.v = 3.2
  if (here.launch && train.v < spec.launchSpeed) train.v = Math.min(spec.launchSpeed, Math.max(train.v, 2) + 30 * dt)
  if (here.station && train.s < length / 2 && train.v < 2.5) train.v = 2.5
  // Drive tyres carry it on from the station to the lift, and along a brake run to the station.
  if ((here.brake || train.s < liftAt(path)) && train.v < 2.5) train.v = 2.5
  // A brake run holds the train to a crawl; the brakes before the station stop it.
  if (here.brake && train.v > 4) train.v = Math.max(4, train.v - 25 * dt)
  if (train.s > length - 10 && train.v > 3) train.v -= 7 * dt
  train.s += train.v * dt
  train.since += dt
  if (train.s < 0) {
    train.s = 0
    train.v = 2.5
  }
  if (train.s > train.best + 0.5) {
    train.best = train.s
    train.since = 0
  }
  if (train.s >= length) {
    train.s = 0
    train.v = 0
    train.state = 'loading'
    train.best = 0
    train.since = 0
    return 'lap'
  }
  if (train.since > 25) return 'stalled'
  return undefined
}

export function dispatch(coaster: Coaster) {
  coaster.train.state = 'running'
  coaster.train.v = 2.5
  coaster.train.best = 0
  coaster.train.since = 0
}

/**
 * Rolls each banked stretch as far as the train's speed through it asks, up to what the coaster
 * may: it runs the train round once, and banks every turn so its push sideways goes into the seat.
 */
export function bankTurns(coaster: Coaster) {
  const spec = COASTERS[coaster.type]
  const path = coaster.path ?? sample(coaster)
  coaster.path = path
  const most = (spec.bank * Math.PI) / 180
  if (!most) return
  const speed = new Float64Array(path.length)
  const copy: Coaster = { ...coaster, train: { s: 0, v: 0, state: 'loading', wait: 0, best: 0, since: 0 } }
  dispatch(copy)
  for (let step = 0; step < 30 * 400; step++) {
    const i = Math.floor(copy.train.s) % path.length
    speed[i] = Math.max(speed[i]!, Math.abs(copy.train.v))
    if (runTrain(copy, 1 / 30)) break
  }
  // Each stretch that is banked at all: as far as its fastest turn needs, a little at least.
  for (let i = 0; i < path.length; ) {
    if (!path[i]!.bank) {
      i++
      continue
    }
    let j = i
    let need = most * 0.3
    while (j < path.length && path[j]!.bank) {
      const s = path[j]!
      if (s.r) need = Math.max(need, Math.atan((speed[j]! * speed[j]!) / (Math.abs(s.r) * G)))
      j++
    }
    const angle = Math.min(most, need)
    for (let k = i; k < j; k++) path[k]!.roll = path[k]!.bank * angle
    i = j
  }
}

const lifts = new WeakMap<Sample[], number>()
/** How far along the track its first chain lift or launch begins. */
function liftAt(path: Sample[]): number {
  let s = lifts.get(path)
  if (s === undefined) {
    s = path.findIndex(p => p.chain || p.launch)
    if (s < 0) s = 0
    lifts.set(path, s)
  }
  return s
}

/** Runs the train once round on its own and rates the ride. */
export function testRun(coaster: Coaster): TestResult {
  const spec = COASTERS[coaster.type]
  bankTurns(coaster)
  const path = coaster.path!
  const copy: Coaster = { ...coaster, train: { s: 0, v: 0, state: 'loading', wait: 0, best: 0, since: 0 } }
  dispatch(copy)
  const dt = 1 / 30
  let maxSpeed = 0
  let maxLateral = 0
  let maxVertical = 1
  let minVertical = 1
  let airtime = 0
  let duration = 0
  let fastTurns = 0
  let lastTurnAt = -10
  let fell = false
  let ended: 'lap' | 'stalled' | undefined
  for (let step = 0; step < 30 * 400 && !ended && !fell; step++) {
    ended = runTrain(copy, dt)
    duration += dt
    const v = Math.abs(copy.train.v)
    maxSpeed = Math.max(maxSpeed, v)
    const here = at(path, copy.train.s)
    if (here.loop !== undefined) {
      // Round a loop: pressed into the seat by speed, less so upside down; too slow over the top and it falls.
      const up = Math.cos(here.loop)
      const vertical = (v * v) / (G * LOOP_FEEL) + up
      maxVertical = Math.max(maxVertical, vertical)
      minVertical = Math.min(minVertical, vertical)
      if (up < 0 && v * v < G * LOOP_R * -up * 0.9) fell = true
      continue
    }
    if (here.cork) {
      // Rolled over at the top of a corkscrew: it needs the speed to carry round.
      if (Math.cos(here.roll) < -0.5 && v < 4.5) fell = true
      minVertical = Math.min(minVertical, Math.cos(here.roll) * 0.6)
      continue
    }
    // Sideways and up: a turn pushes out by v²/r, the bank turns some of that into the seat.
    const turn = here.r ? (v * v) / (here.r * G) : 0
    const lateral = Math.abs(turn * Math.cos(here.roll) - Math.sin(here.roll))
    maxLateral = Math.max(maxLateral, lateral)
    if (here.r && v > 6 && copy.train.s - lastTurnAt > TILE_M) {
      fastTurns++
      lastTurnAt = copy.train.s
    }
    // Up and down forces from how the track bends over and under, over a few metres.
    const before = at(path, copy.train.s - 6)
    const ahead = at(path, copy.train.s + 6)
    if (before.loop !== undefined || ahead.loop !== undefined || before.cork || ahead.cork) continue
    const bend = (ahead.h - 2 * here.h + before.h) / 36
    const vertical = (1 + (v * v * bend) / G) * Math.cos(here.roll) + turn * Math.sin(here.roll)
    maxVertical = Math.max(maxVertical, vertical)
    minVertical = Math.min(minVertical, vertical)
    if (vertical < 0.3) airtime += dt
  }
  // Drops: runs downhill, counted when they fall at least three metres.
  let drops = 0
  let highestDrop = 0
  let fall = 0
  for (let i = 0; i < path.length; i++) {
    const inverted = path[i]!.loop !== undefined || path[i]!.cork
    const d = path[i]!.h - path[(i + 1) % path.length]!.h
    if (!inverted && d > 0.01) fall += d
    else {
      if (fall >= 3) drops++
      highestDrop = Math.max(highestDrop, fall)
      fall = 0
    }
  }
  if (fall >= 3) drops++
  highestDrop = Math.max(highestDrop, fall)
  const inversions = coaster.pieces.filter(p => p.kind === 'loop' || p.kind === 'corkLeft' || p.kind === 'corkRight').length
  const launches = coaster.pieces.some(p => p.kind === 'launch') ? 1 : 0
  const turns = coaster.pieces.filter(p => isCurve(p.kind)).length
  const banked = coaster.pieces.filter(p => isCurve(p.kind) && p.bank).length
  const clamp = (v: number) => Math.max(0, Math.min(10, Math.round(v * 100) / 100))
  const intensity = clamp(
    (maxLateral * 1.0 + Math.max(0, Math.min(6, maxVertical) - 1) * 0.7 + Math.max(0, -minVertical) * 1.2 + maxSpeed * 0.04 + inversions * 0.35) * spec.intensity,
  )
  // Each thing counts less past a point: a long track of many little dips is no wilder for it.
  let excitement = (1 + spec.thrill + maxSpeed * 0.15 + Math.min(drops, 6) * 0.35 + Math.min(airtime, 4) * 0.4 + Math.min(path.length, 400) / 250
    + Math.min(fastTurns, 8) * 0.08 + Math.min(inversions, 4) * 0.5 + launches * 0.4 + Math.min(banked, 6) * 0.05) * 0.78
  if (intensity > 9) excitement *= 0.7
  // Hard sideways jolts make for a rough ride.
  if (maxLateral > 2.5) excitement *= 0.85
  const nausea = clamp((turns * 0.05 + maxLateral * 0.6 + intensity * 0.22 + inversions * 0.4) * spec.nausea)
  const ok = ended === 'lap' && !fell
  return {
    ok, stalled: !ok, maxSpeed, length: path.length, duration, drops, highestDrop, maxLateral, maxVertical, minVertical, airtime, inversions,
    excitement: ok ? clamp(excitement) : 0, intensity: ok ? intensity : 0, nausea: ok ? nausea : 0,
  }
}

// ── Finishing a circuit ──────────────────────────────────────────────────────

type Node = { end: End; kind?: LaidKind; parent?: Node; cost: number; score?: number; v2: number; tiles: { x: number; y: number; low: number; high: number }[] }

/**
 * The pieces that bring [coaster]'s track back round into its station, level and straight, found by
 * a search over the plain pieces (straight, slopes, turns, levelling a bank) that keeps to the ground
 * as [canAdd] does; undefined when none is found within [budget] steps of the search.
 */
export function completion(coaster: Coaster, ground: Ground, budget = 60000): LaidKind[] | undefined {
  if (coaster.closed) return []
  const spec = COASTERS[coaster.type]
  const start = coaster.pieces[0]!
  const moves = piecesOf(coaster.type).filter(kind => kind === 'straight' || kind === 'up' || kind === 'down' || kind === 'unbank' || kind === 'bankLeft' || kind === 'bankRight' || kind === 'brakes' || isCurve(kind))
  // A turn costs more the harder it pushes sideways at the speed the train has there, which
  // the height it has fallen from the top tells; banked into, it pushes less.
  const top = Math.max(...coaster.pieces.map(p => p.h), endOf(coaster).h)
  const most = (spec.bank * Math.PI) / 180
  // The speed squared the train has at the end so far, guessed from how far it has fallen from the
  // top, less what a brake run takes off (each brake piece some 200 m²/s², down to a crawl).
  const fall = (h: number) => 2 * G * Math.max(1, top - h) * 0.8
  let v0 = fall(endOf(coaster).h)
  for (const p of coaster.pieces) if (p.kind === 'brakes') v0 = 16
  const lastBrake = coaster.pieces.map(p => p.kind).lastIndexOf('brakes')
  if (lastBrake >= 0) v0 = Math.min(fall(endOf(coaster).h), 16 + Math.max(0, fall(endOf(coaster).h) - fall(coaster.pieces[lastBrake]!.h)))
  const turnCost = (e: End, kind: CurveKind, v2: number) => {
    const push = v2 / ((CURVES[kind].n - 0.5) * TILE_M * G)
    const roll = e.bank ? Math.min(most, Math.atan(push)) : 0
    // Sideways past 1.2 g, and in all (the bank presses the riders into their seats) past 4 g.
    return 0.3 + Math.max(0, Math.abs(push * Math.cos(roll) - Math.sin(roll)) - 1.2) * 4 + Math.max(0, Math.hypot(1, push) - 4) * 6
  }
  const laid = new Map<number, { low: number; high: number }[]>()
  for (const p of coaster.pieces) {
    for (const t of p.kind === 'station' ? [{ x: p.x, y: p.y, low: 0, high: 0 }] : tilesOf(p, spec)) {
      const k = t.y * 1000 + t.x
      laid.set(k, [...(laid.get(k) ?? []), t])
    }
  }
  const guess = (e: End) => Math.abs(e.x - start.x) + Math.abs(e.y - start.y) + e.h / 3 + Math.abs(e.pitch) + (e.dir === start.dir ? 0 : 2)
  const open: Node[] = [{ end: endOf(coaster), cost: 0, tiles: [], v2: v0 }]
  const seen = new Set<string>()
  const score = (n: Node) => n.cost + 1.6 * guess(n.end)
  // A binary heap on the score, the most promising node on top.
  const push = (n: Node) => {
    n.score = score(n)
    open.push(n)
    for (let i = open.length - 1; i > 0; ) {
      const up = (i - 1) >> 1
      if (open[up]!.score! <= open[i]!.score!) break
      ;[open[up], open[i]] = [open[i]!, open[up]!]
      i = up
    }
  }
  const pop = (): Node => {
    const first = open[0]!
    const last = open.pop()!
    if (open.length) {
      open[0] = last
      for (let i = 0; ; ) {
        const l = 2 * i + 1
        const r = l + 1
        let m = i
        if (l < open.length && open[l]!.score! < open[m]!.score!) m = l
        if (r < open.length && open[r]!.score! < open[m]!.score!) m = r
        if (m === i) break
        ;[open[m], open[i]] = [open[i]!, open[m]!]
        i = m
      }
    }
    return first
  }
  open[0]!.score = score(open[0]!)
  for (let step = 0; step < budget && open.length; step++) {
    const node = pop()
    const e = node.end
    if (e.x === start.x && e.y === start.y && e.dir === start.dir && e.h === 0 && e.pitch === 0 && e.bank === 0 && node.parent) {
      const kinds: LaidKind[] = []
      for (let n: Node | undefined = node; n?.kind; n = n.parent) kinds.unshift(n.kind)
      return kinds
    }
    const key = `${e.x},${e.y},${e.dir},${e.h},${e.pitch},${e.bank},${Math.round(Math.sqrt(node.v2) / 4)}`
    if (seen.has(key)) continue
    seen.add(key)
    for (const kind of moves) {
      if (!fits(coaster.type, e, kind)) continue
      const piece: Piece = { ...e, kind, chain: false }
      const exit = after(piece, spec.ease)
      if (exit.h < 0 || exit.h > spec.maxH || exit.h + Math.min(0, SLOPE[exit.pitch] / 2) < 0) continue
      const tiles = tilesOf(piece, spec)
      const clash = tiles.some(t => {
        if (t.x === start.x && t.y === start.y) return true
        const under = ground(t.x, t.y)
        if (under === 'edge' || under === 'taken' || (under === 'path' && t.low < 3)) return true
        const near = (o: { low: number; high: number }) => t.low < o.high + 3 && t.high > o.low - 3
        if ((laid.get(t.y * 1000 + t.x) ?? []).some(near)) return true
        for (let n: Node | undefined = node; n; n = n.parent) if (n.tiles.some(o => o.x === t.x && o.y === t.y && near(o))) return true
        return false
      })
      if (clash) continue
      // The train crawls over the top: track kept up there, level, stalls it.
      const crawl = e.pitch === 0 && kind !== 'down' && top - e.h < 4 && e.h > 2 ? 3 : 0
      const v2 = kind === 'brakes' ? Math.max(16, node.v2 - 200) : Math.max(4, Math.min(fall(exit.h), node.v2 + 2 * G * (e.h - exit.h) * 0.9))
      push({ end: exit, kind, parent: node, v2, cost: node.cost + lengthOf(kind, e.pitch, spec.ease) + (isCurve(kind) ? turnCost(e, kind, node.v2) : 0) + (kind.startsWith('bank') || kind === 'unbank' ? 0.6 : 0) + (kind === 'brakes' ? 0.5 : 0) + crawl, tiles })
    }
  }
  return undefined
}

/** [track] turned the other way round: every left a right, every right a left. */
export function mirrorTrack(track: string): string {
  const swap: Record<string, string> = { l1: 'r1', r1: 'l1', l2: 'r2', r2: 'l2', l3: 'r3', r3: 'l3', l4: 'r4', r4: 'l4', bl: 'br', br: 'bl', cl: 'cr', cr: 'cl' }
  return track.replace(/\b(\d*)(l1|r1|l2|r2|l3|r3|l4|r4|bl|br|cl|cr)\b/g, (_, n: string, word: string) => n + swap[word])
}

/** [kinds] in the words [readTrack] reads. */
export function writeTrack(kinds: LaidKind[]): string {
  const words = Object.fromEntries(Object.entries(LETTERS).map(([word, kind]) => [kind, word]))
  return kinds.map(kind => words[kind]).join(' ')
}

// ── Layouts in letters ───────────────────────────────────────────────────────

const LETTERS: Record<string, LaidKind> = {
  s: 'straight', b: 'brakes', u: 'up', d: 'down', l1: 'leftS', r1: 'rightS', l2: 'leftM', r2: 'rightM', l3: 'leftL', r3: 'rightL', l4: 'leftX', r4: 'rightX',
  bl: 'bankLeft', br: 'bankRight', bn: 'unbank', o: 'loop', cl: 'corkLeft', cr: 'corkRight', x: 'launch',
}

/**
 * A track written as words: s straight, u and d to pitch up and down, l1 r1 … l4 r4 turns of
 * the three sizes, bl br bn to bank left, right and level out, o a loop, cl cr corkscrews, x launch
 * track, b a brake run; a number before a word lays it that many times (4s). The climbs before the first drop go
 * up by the chain lift; after a ^ the chain also runs along the top, up to the next drop.
 */
export function readTrack(track: string): { kind: LaidKind; chain: boolean }[] {
  const out: { kind: LaidKind; chain: boolean }[] = []
  let lift = true
  let chain = false
  let pitch = 0
  for (const word of track.trim().split(/\s+/)) {
    if (word === '^') {
      chain = true
      continue
    }
    const [, count, letters] = word.match(/^(\d*)([a-z]+\d?)$/) ?? []
    const kind = LETTERS[letters ?? '']
    if (!kind) throw new Error(`No piece "${word}"`)
    for (let k = 0; k < Number(count || 1); k++) {
      const climbing = pitch > 0 || kind === 'up'
      if (kind === 'down' && pitch <= 0) {
        lift = false
        chain = false
      }
      // A lift marked with ^ keeps its chain on along the top, round a turn there, up to the drop.
      out.push({ kind, chain: (climbing && lift) || chain })
      if (kind === 'up') pitch++
      if (kind === 'down') pitch--
    }
  }
  return out
}
