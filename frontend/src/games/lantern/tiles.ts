import { area, redUp, tileAt, TILE, type Game } from '../quest/engine'
import { Buf, dither, field2, noise, rgb, shade, type Color } from '../quest/paint'

/**
 * Lantern Isle's ground, painted a pixel at a time: grass with tufts and flowers, paths and sand
 * with soft edges, water with foam where it meets the shore, cliffs with a face and a lit rim,
 * round trees in clumps, roofs of shingle, and in the dungeons walls seen from above with their
 * faces towards the floor. Each dungeon has its stone.
 */
type Theme = { floor: string; grout: string; wall: string; top: string; light: string; void: string; accent: string }

export const THEMES: Record<string, Theme> = {
  well: { floor: '#6f7d68', grout: '#505d4b', wall: '#5d6e58', top: '#3d4b3b', light: '#94a68c', void: '#1a2218', accent: '#5f8a3a' },
  shrine: { floor: '#4f7d93', grout: '#375c6e', wall: '#3f6d84', top: '#284a5c', light: '#80b6cc', void: '#0e1c26', accent: '#4ec0c8' },
  mine: { floor: '#7d6249', grout: '#5c4533', wall: '#6d523a', top: '#453322', light: '#a3825d', void: '#1c140c', accent: '#d08a3a' },
  spire: { floor: '#b3ab93', grout: '#8d8571', wall: '#a2987e', top: '#6c6450', light: '#dcd4b8', void: '#24201a', accent: '#78a8d8' },
  tower: { floor: '#5c5c7c', grout: '#40405c', wall: '#4e4e6e', top: '#2c2c44', light: '#8888b0', void: '#0c0c18', accent: '#9a6ad0' },
  caves: { floor: '#5e4c3b', grout: '#47392c', wall: '#4c3c2d', top: '#2c2118', light: '#7f6852', void: '#120c08', accent: '#a07848' },
  inside: { floor: '#ad7c4c', grout: '#7d5734', wall: '#dccca4', top: '#6a4a30', light: '#f0e4c4', void: '#1a120a', accent: '#c84838' },
  lamp: { floor: '#7c7c88', grout: '#5c5c68', wall: '#5c5c6a', top: '#3a3a46', light: '#a8a8b8', void: '#06060e', accent: '#ffd040' },
}

const C = (hex: string) => rgb(hex)
const P = {
  grass: C('#5aa53a'), grassDark: C('#46902f'), grassDeep: C('#357a28'), grassLight: C('#7cc24a'), grassPale: C('#9ad65e'),
  path: C('#d4b67c'), pathDark: C('#b8975c'), pathLight: C('#e8cf98'), pebble: C('#977445'),
  pathSoftDark: C('#c6a76c'), pathSoftLight: C('#dec28a'),
  sand: C('#ead69a'), sandDark: C('#cfb878'), sandLight: C('#f8eaba'),
  sandSoftDark: C('#dcc689'), sandSoftLight: C('#f2e0aa'),
  water: C('#3480cc'), waterDark: C('#2766ae'), waterLight: C('#6cb0ec'), foam: C('#e6f4ff'), shallow: C('#5aa6dc'), shallowLight: C('#8ccaf0'),
  sea: C('#275ca8'), seaDark: C('#1e4a8e'), seaLight: C('#4c88cc'),
  rock: C('#8e7c64'), rockTop: C('#a99a7c'), rockLight: C('#c8b894'), rockDark: C('#605140'), rockDeep: C('#3e3328'),
  leaf: C('#2f7a34'), leafDark: C('#1f5a2a'), leafLight: C('#4c9e3e'), leafHi: C('#74c04e'), leafLine: C('#11381a'), trunk: C('#6a4628'), trunkDark: C('#47301b'),
  bush: C('#3c8c34'), bushLight: C('#64b04a'), bushDark: C('#245e22'),
  roof: C('#b4473a'), roofDark: C('#86302a'), roofLight: C('#d66a52'), roofLine: C('#5e1e1a'),
  plaster: C('#eadec2'), plasterDark: C('#c8b894'), beam: C('#7a5434'), beamDark: C('#523620'), glass: C('#4a8ac8'), glassLight: C('#a8d8f8'),
  wood: C('#9c6a3c'), woodDark: C('#6e4626'), woodLight: C('#c08a54'), metal: C('#9aa4ac'), metalDark: C('#5c646c'), gold: C('#e8b830'), goldDark: C('#a87818'),
  stone: C('#a0a0a8'), stoneDark: C('#6c6c78'), stoneLight: C('#d0d0d8'), stoneLine: C('#40404a'),
  black: C('#000000'), shadow: C('#00000040'), shadowHard: C('#00000066'), white: C('#ffffff'),
  thorn: C('#5c4a2a'), thornDark: C('#3a2c18'), thornLeaf: C('#4a6a2a'), thornTip: C('#c8b890'),
  flowerA: C('#f4f0e8'), flowerB: C('#f0c83c'), flowerC: C('#e86a8a'), flowerD: C('#8ab0f0'),
  crop: C('#7aa83a'), cropDark: C('#4e7a22'), soil: C('#7a5636'), soilDark: C('#5a3c22'),
  tower: C('#f0ece0'), towerDark: C('#c8c2b0'), towerRed: C('#c84a3a'), towerRedDark: C('#943228'),
}

const groundChars = '.,;_p'
const isWater = (c: string) => c === 'w' || c === 's' || c === '~'
const n = (col: number, row: number, k = 0) => noise(col * 17 + k, row * 31 + k * 7)

/** What lies under a thing standing on the island: the ground most of its neighbours are. */
function underOver(g: Game, col: number, row: number): string {
  const counts: Record<string, number> = {}
  for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]] as const) {
    const c = tileAt(g, col + dc, row + dr)
    if (groundChars.includes(c)) counts[c === ',' || c === ';' ? '.' : c] = (counts[c === ',' || c === ';' ? '.' : c] ?? 0) + 1
  }
  let best = '.'
  let most = 0
  for (const [c, k] of Object.entries(counts)) if (k > most) { best = c; most = k }
  return best
}

// ── The island ──────────────────────────────────────────────────────────────

/** The meadow's four greens, from the shade of a hollow to the sun on a rise. */
const GREENS = [C('#3d8a30'), C('#4c9a35'), C('#5aa83b'), C('#6ab643')]
const GREEN_TIPS = [C('#2c6e26'), C('#3a8430'), C('#78c24c'), C('#8ed058')]

/**
 * Grass in broad patches that run into each other with a dither, as the ground rises and dips;
 * blades drawn in clumps, darker in the hollows, lit on the rises.
 */
function grass(b: Buf, col: number, row: number, x: number, y: number, flowers = false) {
  for (let j = 0; j < TILE; j++) {
    for (let i = 0; i < TILE; i++) {
      const wx = col * TILE + i
      const wy = row * TILE + j
      const v = field2(wx, wy, 56, 3) * 3.2 - 0.1
      // Flat patches, dithered only in a thin seam where one tone meets the next.
      const seam = Math.max(0, Math.min(1, (v - Math.floor(v) - 0.38) / 0.24))
      const k = Math.max(0, Math.min(3, Math.floor(v) + (dither(wx, wy, seam) ? 1 : 0)))
      b.px(x + i, y + j, GREENS[k]!)
    }
  }
  // Blades: little V shapes, the tone of the patch they grow in, a darker foot and a lit tip.
  for (let k = 0; k < 5; k++) {
    if (n(col, row, k) > 0.62) continue
    const tx = x + 1 + Math.floor(n(col, row, k + 5) * 13)
    const ty = y + 3 + Math.floor(n(col, row, k + 9) * 11)
    const level = Math.max(0, Math.min(3, Math.floor(field2(tx - x + col * TILE, ty - y + row * TILE, 56, 3) * 3.2)))
    const dark = level < 2 ? GREEN_TIPS[0]! : GREEN_TIPS[1]!
    const tip = level < 2 ? GREENS[2]! : GREEN_TIPS[3]!
    b.px(tx, ty, dark); b.px(tx + 2, ty, dark); b.px(tx + 1, ty + 1, dark)
    b.px(tx, ty - 1, tip); b.px(tx + 2, ty - 1, level > 1 ? tip : dark); b.px(tx + 1, ty, GREENS[level]!)
  }
  if (flowers) {
    const colors = [P.flowerA, P.flowerB, P.flowerC, P.flowerD]
    for (let k = 0; k < 4; k++) {
      const fx = x + 2 + Math.floor(n(col, row, k + 20) * 12)
      const fy = y + 2 + Math.floor(n(col, row, k + 30) * 12)
      const c = colors[Math.floor(n(col, row, k + 40) * 4)]!
      b.px(fx + 1, fy + 2, GREEN_TIPS[0]!)
      b.px(fx, fy - 1, c); b.px(fx - 1, fy, c); b.px(fx + 1, fy, c); b.px(fx, fy + 1, c); b.px(fx, fy, P.flowerB)
      b.px(fx + 1, fy + 1, GREEN_TIPS[1]!)
    }
  }
}

function tallGrass(b: Buf, col: number, row: number, x: number, y: number) {
  grass(b, col, row, x, y)
  for (let k = 0; k < 7; k++) {
    const tx = x + 1 + ((k * 5 + Math.floor(n(col, row, k) * 3)) % 14)
    const ty = y + 4 + Math.floor(n(col, row, k + 3) * 9)
    for (let h = 0; h < 5; h++) {
      b.px(tx + (h > 2 ? (k % 2 ? 1 : -1) : 0), ty - h, h === 4 ? P.grassPale : h > 1 ? P.grassLight : P.grassDeep)
    }
  }
  b.hline(x + 2, y + 14, 12, P.grassDeep)
}

/** Ground that blends into grass at its edges: a path, sand. */
function blended(b: Buf, g: Game, col: number, row: number, x: number, y: number, kind: 'p' | '_') {
  const base = kind === 'p' ? P.path : P.sand
  const dark = kind === 'p' ? P.pathDark : P.sandDark
  const light = kind === 'p' ? P.pathLight : P.sandLight
  b.rect(x, y, TILE, TILE, base)
  const softDark = kind === 'p' ? P.pathSoftDark : P.sandSoftDark
  const softLight = kind === 'p' ? P.pathSoftLight : P.sandSoftLight
  for (let j = 0; j < TILE; j++) {
    for (let i = 0; i < TILE; i++) {
      const wx = col * TILE + i
      const wy = row * TILE + j
      // Worn and packed in patches, a grain of grit here and there.
      // Soft blotches in flat tones, the way the handhelds painted earth, not a sieve of dots.
      const f = field2(wx, wy, 40, 11)
      if (f < 0.32) b.px(x + i, y + j, softDark)
      else if (f > 0.68) b.px(x + i, y + j, softLight)
      const v = noise(wx + 999, wy)
      if (v < 0.006) { b.px(x + i, y + j, light); b.px(x + i + 1, y + j, base); b.px(x + i, y + j + 1, dark); b.px(x + i + 1, y + j + 1, dark) }
      else if (v > 0.992) b.px(x + i, y + j, softDark)
    }
  }
  if (kind === 'p') for (let k = 0; k < 2; k++) if (n(col, row, k + 50) < 0.5) {
    const px = x + 2 + Math.floor(n(col, row, k + 51) * 12)
    const py = y + 2 + Math.floor(n(col, row, k + 52) * 12)
    b.px(px, py, P.pebble); b.px(px + 1, py, dark); b.px(px, py - 1, light)
  }
  // A path fades into sand where they meet.
  if (kind === 'p') {
    for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
      if (tileAt(g, col + dc, row + dr) !== '_') continue
      for (let s = 0; s < TILE; s++) for (let d = 0; d < 4; d++) {
        if (noise(col * 13 + s, row * 11 + d, dc + dr * 3) > 0.75 - d * 0.2) continue
        const px = dc === 0 ? x + s : dc < 0 ? x + d : x + TILE - 1 - d
        const py = dr === 0 ? y + s : dr < 0 ? y + d : y + TILE - 1 - d
        b.px(px, py, P.sand)
      }
    }
  }
  // Grass creeping in from the sides where grass is.
  const grassy = (c: string) => '.,;TbxgfeiV'.includes(c)
  const sides: [number, number, boolean][] = [[0, -1, grassy(tileAt(g, col, row - 1))], [0, 1, grassy(tileAt(g, col, row + 1))], [-1, 0, grassy(tileAt(g, col - 1, row))], [1, 0, grassy(tileAt(g, col + 1, row))]]
  for (const [dc, dr, on] of sides) {
    if (!on) continue
    for (let s = 0; s < TILE; s++) {
      const depth = 1 + Math.floor(noise(col * 7 + s * (dc || 3), row * 5 + s * (dr || 3)) * 3)
      for (let d = 0; d < depth; d++) {
        const px = dc === 0 ? x + s : dc < 0 ? x + d : x + TILE - 1 - d
        const py = dr === 0 ? y + s : dr < 0 ? y + d : y + TILE - 1 - d
        b.px(px, py, d === depth - 1 ? P.grassDark : P.grass)
      }
    }
  }
}

function water(b: Buf, g: Game, col: number, row: number, x: number, y: number, char: string) {
  const [base, dark, light] = char === '~' ? [P.sea, P.seaDark, P.seaLight] : char === 's' ? [P.shallow, P.water, P.shallowLight] : [P.water, P.waterDark, P.waterLight]
  b.rect(x, y, TILE, TILE, base)
  // Deeper further from the shore: the water darkens, in a dither, with the land out of reach.
  let far = 0
  for (let d = 1; d <= 3; d++) {
    const wet = (c: number, r: number) => r < 0 || r >= g.tiles.length || c < 0 || c >= (g.tiles[0]?.length ?? 0) || isWater(tileAt(g, c, r)) || tileAt(g, c, r) === '='
    const all = wet(col, row + d) && wet(col, row - d) && wet(col + d, row) && wet(col - d, row)
    if (!all) break
    far = d
  }
  if (far > 0) {
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const wx = col * TILE + i
      const wy = row * TILE + j
      const k = far / 3 * 0.7 + (field2(wx, wy, 48, 21) - 0.5) * 0.5
      if (dither(wx, wy, k)) b.px(x + i, y + j, dark)
    }
  }
  // Ripples: short light dashes, set in rows.
  for (let j = 1; j < TILE; j += 4) {
    const off = Math.floor(n(col, row + j, 3) * 8)
    for (let i = 0; i < 4; i++) b.px(x + ((off + i) % TILE), y + j, light)
    b.px(x + ((off + 9) % TILE), y + j + 2, dark)
    b.px(x + ((off + 10) % TILE), y + j + 2, dark)
  }
  if (char === 's') {
    // Sand or stone showing through.
    for (let k = 0; k < 6; k++) b.px(x + Math.floor(n(col, row, k + 60) * 16), y + Math.floor(n(col, row, k + 61) * 16), P.sandDark)
  }
  // Foam and a dark lip where the water meets land.
  const land = (c: string) => !isWater(c) && c !== '=' && c !== 'u'
  const up = land(tileAt(g, col, row - 1))
  const down = land(tileAt(g, col, row + 1))
  const left = land(tileAt(g, col - 1, row))
  const right = land(tileAt(g, col + 1, row))
  for (let s = 0; s < TILE; s++) {
    const wob = noise(col * 3 + s, row * 5) < 0.3 ? 1 : 0
    if (up) { b.px(x + s, y, dark); b.px(x + s, y + 1 + wob, P.foam); b.px(x + s, y + 1, P.foam) }
    if (down) { b.px(x + s, y + TILE - 1, P.foam); b.px(x + s, y + TILE - 2 - wob, P.foam) }
    if (left) { b.px(x, y + s, P.foam); b.px(x + 1 + wob, y + s, P.foam) }
    if (right) { b.px(x + TILE - 1, y + s, P.foam); b.px(x + TILE - 2 - wob, y + s, P.foam) }
  }
  if (up) for (let s = 0; s < TILE; s++) b.px(x + s, y + 2, dark)
}

/** A cliff: a face where the land drops away below, a lit rim along its top edges. */
function cliff(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const solid = (c: string) => c === '#' || c === 'E' && tileAt(g, col, row + 1) !== '#'
  const below = tileAt(g, col, row + 1)
  const face = below !== '#'
  if (![[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dc, dr]) => tileAt(g, col + dc!, row + dr!) === '#')) return crag(b, col, row, x, y)
  if (face) {
    // A face of rock in vertical slabs, dark at the foot.
    b.rect(x, y, TILE, TILE, P.rock)
    for (let i = 0; i < TILE; i++) {
      const seam = noise(col * TILE + i, 5) < 0.18
      for (let j = 0; j < TILE; j++) {
        if (seam) b.px(x + i, y + j, P.rockDark)
        else if (noise(col * TILE + i, row * TILE + j, 2) < 0.1) b.px(x + i, y + j, P.rockLight)
      }
    }
    // In shade towards the foot, and a band of strata across.
    for (let j = 4; j < TILE; j++) for (let i = 0; i < TILE; i++) if (dither(col * TILE + i, row * TILE + j, (j - 4) / 14)) b.shade(x + i, y + j, 0.32)
    const band = 5 + Math.floor(n(col >> 2, row, 3) * 5)
    for (let i = 0; i < TILE; i++) if (noise(col * TILE + i, row, 12) > 0.25) b.px(x + i, y + band, P.rockDark)
    for (let i = 0; i < TILE; i++) {
      b.px(x + i, y + TILE - 1, P.rockDeep)
      b.px(x + i, y + TILE - 2, P.rockDark)
      if (tileAt(g, col, row - 1) !== '#') { b.px(x + i, y, P.rockLight); b.px(x + i, y + 1, P.rockLight) }
    }
  } else {
    // The top: rough ground of stone and scrub.
    b.rect(x, y, TILE, TILE, P.rockTop)
    for (let j = 0; j < TILE; j++) {
      for (let i = 0; i < TILE; i++) {
        const v = noise(col * TILE + i + 77, row * TILE + j)
        if (v < 0.1) b.px(x + i, y + j, P.rock)
        else if (v > 0.95) b.px(x + i, y + j, P.rockLight)
        else if (v > 0.9 && row > 3) b.px(x + i, y + j, P.grassDark)
      }
    }
    const edge = (dc: number, dr: number) => !solid(tileAt(g, col + dc, row + dr)) && tileAt(g, col + dc, row + dr) !== '#'
    if (edge(0, -1)) { b.hline(x, y, TILE, P.rockDark); b.hline(x, y + 1, TILE, P.rockLight) }
    if (edge(-1, 0)) { b.vline(x, y, TILE, P.rockDark); b.vline(x + 1, y, TILE, P.rockLight) }
    if (edge(1, 0)) { b.vline(x + TILE - 1, y, TILE, P.rockDeep); b.vline(x + TILE - 2, y, TILE, P.rockDark) }
  }
}

/** A lone crag of rock standing out of the grass: a mound of facets, lit from the upper left. */
function crag(b: Buf, col: number, row: number, x: number, y: number) {
  grass(b, col, row, x, y)
  b.oval(x + 8, y + 14, 8, 2.5, P.shadowHard)
  const tops = [[5, 6, 5], [10, 5, 5], [8, 9, 7]] as const
  for (const [cx, cy, r] of tops) b.oval(x + cx, y + cy + 1, r + 1, r * 0.9 + 1, P.rockDeep)
  for (const [cx, cy, r] of tops) b.oval(x + cx, y + cy, r, r * 0.9, P.rock)
  for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
    const c = b.get(x + i, y + j)
    if (c !== P.rock) continue
    // Lit faces up and left, shade to the lower right, cracks between the facets.
    const lit = i + j < 11 + Math.floor(n(col, row, 4) * 3)
    if (lit && dither(i, j, 0.6)) b.px(x + i, y + j, P.rockLight)
    else if (i + j > 19 && dither(i, j, 0.7)) b.px(x + i, y + j, P.rockDark)
  }
  b.px(x + 7, y + 6, P.rockDeep); b.px(x + 8, y + 7, P.rockDeep); b.px(x + 8, y + 8, P.rockDeep); b.px(x + 9, y + 9, P.rockDeep)
  b.px(x + 4, y + 3, C('#e8dcc0')); b.px(x + 5, y + 3, C('#e8dcc0')); b.px(x + 9, y + 2, C('#e8dcc0'))
  if (n(col, row, 6) < 0.5) { b.px(x + 12, y + 12, P.grassDeep); b.px(x + 13, y + 11, GREENS[2]!); b.px(x + 2, y + 12, GREENS[1]!) }
}

function fence(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const left = tileAt(g, col - 1, row) === 'f'
  const right = tileAt(g, col + 1, row) === 'f'
  const up = tileAt(g, col, row - 1) === 'f'
  const down = tileAt(g, col, row + 1) === 'f'
  if (left || right || (!up && !down)) {
    b.rect(left ? x : x + 6, y + 5, (left ? 6 : 0) + (right ? 10 : 4), 2, P.wood)
    b.rect(left ? x : x + 6, y + 9, (left ? 6 : 0) + (right ? 10 : 4), 2, P.wood)
    b.hline(left ? x : x + 6, y + 7, (left ? 6 : 0) + (right ? 10 : 4), P.woodDark)
    b.hline(left ? x : x + 6, y + 11, (left ? 6 : 0) + (right ? 10 : 4), P.woodDark)
  }
  if (up || down) b.rect(x + 7, up ? y : y + 4, 2, (up ? 4 : 0) + (down ? 12 : 8), P.wood)
  b.rect(x + 6, y + 3, 4, 10, P.woodLight)
  b.rect(x + 9, y + 3, 1, 10, P.woodDark)
  b.hline(x + 6, y + 13, 4, P.shadowHard)
}

/** The tall things of the island, which reach into the tile above. */
export function tallOver(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const char = tileAt(g, col, row)
  if (char === 'T') {
    // A round crown, lit from the upper left; a trunk below if nothing grows in front.
    const cx = x + 8
    const cy = y + 4 + (col % 2 ? 1 : 0)
    b.disc(cx, cy, 10, P.leafLine)
    b.disc(cx, cy, 9, P.leafDark)
    b.disc(cx - 1, cy - 1, 7.5, P.leaf)
    b.disc(cx - 3, cy - 3, 4, P.leafLight)
    for (let k = 0; k < 7; k++) {
      const a = n(col, row, k) * Math.PI * 2
      const r = 3 + n(col, row, k + 9) * 5
      const lx = Math.round(cx - 1 + Math.cos(a) * r)
      const ly = Math.round(cy - 1 + Math.sin(a) * r)
      b.px(lx, ly, P.leafHi); b.px(lx + 1, ly, P.leafLight); b.px(lx, ly + 1, P.leafDark)
    }
    b.px(cx - 4, cy - 5, P.leafHi); b.px(cx - 3, cy - 5, P.leafHi); b.px(cx - 5, cy - 4, P.leafHi)
    if (tileAt(g, col, row + 1) !== 'T') {
      b.rect(cx - 2, y + 12, 4, 4, P.trunk)
      b.vline(cx + 1, y + 12, 4, P.trunkDark)
      b.hline(cx - 4, y + 15, 8, P.shadowHard)
    }
  } else if (char === 'm') roof(b, g, col, row, x, y)
  else if (char === 'V' && tileAt(g, col, row - 1) !== 'V' && tileAt(g, col - 1, row) !== 'V') {
    // The windmill's cap and sails, over its tower.
    const cx = x + 16
    const cy = y + 2
    b.oval(cx, cy, 10, 6, P.roofDark)
    b.oval(cx, cy - 1, 9, 5, P.roof)
    for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
      for (let s = 3; s < 18; s++) {
        const sx = cx + dx * s * 0.75
        const sy = cy + 6 + dy * s * 0.75
        b.px(sx, sy, P.woodDark)
        if (s > 6) { b.px(sx + dy, sy - dx, P.plaster); b.px(sx + 2 * dy, sy - 2 * dx, P.plasterDark) }
      }
    }
    b.disc(cx, cy + 6, 2, P.woodDark)
  } else if (char === 'y' && tileAt(g, col, row - 1) !== 'y' && tileAt(g, col - 1, row) !== 'y') {
    // The lighthouse rises from its foot: a white and red tower, the dark lamp at the top.
    let w = 0
    while (tileAt(g, col + w, row) === 'y') w++
    const left = x + 2
    const width = w * TILE - 4
    for (let j = -44; j < 2; j++) {
      const band = Math.floor((j + 44) / 9) % 2 === 0
      const narrow = Math.floor((j + 44) / 8)
      b.hline(left + narrow / 2 + 3, y + j, width - narrow - 6, band ? P.tower : P.towerRed)
      b.px(left + narrow / 2 + 3, y + j, band ? P.towerDark : P.towerRedDark)
      b.px(left + width - narrow / 2 - 4, y + j, band ? P.towerDark : P.towerRedDark)
    }
    b.rect(left + 10, y - 56, width - 20, 12, P.metalDark)
    b.rect(left + 12, y - 54, width - 24, 8, g.save.flags.includes('relit') ? C('#ffe070') : C('#384058'))
    b.rect(left + 8, y - 44, width - 16, 2, P.metal)
    b.oval(left + width / 2, y - 58, (width - 20) / 2, 4, P.roofDark)
  }
}

function roof(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const up = tileAt(g, col, row - 1) === 'm'
  const down = tileAt(g, col, row + 1) === 'm'
  const left = tileAt(g, col - 1, row) === 'm'
  const right = tileAt(g, col + 1, row) === 'm'
  b.rect(x, y, TILE, TILE, P.roof)
  // Shingles in rows, each row offset by half.
  for (let j = 0; j < TILE; j += 4) {
    b.hline(x, y + j + 3, TILE, P.roofDark)
    const off = ((row * 4 + j) / 4) % 2 ? 2 : 6
    for (let i = off; i < TILE; i += 8) b.vline(x + i, y + j, 3, P.roofDark)
    b.hline(x, y + j, TILE, P.roofLight)
  }
  if (!up) { b.hline(x, y, TILE, P.roofLine); b.hline(x, y + 1, TILE, P.roofLight); b.hline(x, y + 2, TILE, P.roofLight) }
  if (!down) { b.hline(x, y + TILE - 2, TILE, P.roofLine); b.hline(x, y + TILE - 1, TILE, P.shadowHard) }
  if (!left) b.vline(x, y, TILE, P.roofLine)
  if (!right) { b.vline(x + TILE - 1, y, TILE, P.roofLine); b.vline(x + TILE - 2, y, TILE, P.roofDark) }
  // The ridge across the middle: the far slope in the sun, the near one going into shade.
  let above = 0
  while (tileAt(g, col, row - above - 1) === 'm') above++
  let belowN = 0
  while (tileAt(g, col, row + belowN + 1) === 'm') belowN++
  const height = (above + belowN + 1) * TILE
  const ridge = Math.round(height * 0.42)
  for (let j = 0; j < TILE; j++) {
    const hy = above * TILE + j
    if (hy === ridge || hy === ridge + 1) b.hline(x, y + j, TILE, hy === ridge ? P.roofLight : P.roofLine)
    else if (hy > ridge + 1) for (let i = 0; i < TILE; i++) {
      const k = (hy - ridge) / (height - ridge)
      if (dither(x + i, y + j, 0.5 + k * 0.5)) b.shade(x + i, y + j, 0.12 + k * 0.18)
    }
    else if (hy < ridge - 2 && hy > 2) for (let i = 0; i < TILE; i++) if (dither(x + i, y + j, 0.35)) b.px(x + i, y + j, P.roofLight)
  }
  // A chimney on some roofs.
  if (!up && left && right && noise(col, row, 4) < 0.25) {
    b.rect(x + 5, y - 5, 5, 8, P.stoneDark)
    b.rect(x + 5, y - 5, 4, 7, P.stone)
    b.hline(x + 4, y - 6, 7, P.stoneLine)
  }
}

function groundOver(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const char = tileAt(g, col, row)
  const under = () => {
    const u = underOver(g, col, row)
    if (u === 'p' || u === '_') blended(b, g, col, row, x, y, u)
    else grass(b, col, row, x, y)
  }
  switch (char) {
    case '.': return grass(b, col, row, x, y, n(col, row, 99) < 0.06)
    case ',': return grass(b, col, row, x, y, true)
    case ';': return tallGrass(b, col, row, x, y)
    case 'p': case '_': return blended(b, g, col, row, x, y, char)
    case 'w': case 's': case '~': return water(b, g, col, row, x, y, char)
    case '#': return cliff(b, g, col, row, x, y)
    case 'T': return grass(b, col, row, x, y)
    case 'm': return grass(b, col, row, x, y)
    case 'V': return grass(b, col, row, x, y)
    case 'y': return towerBase(b, g, col, row, x, y)
    case 'h': return houseWall(b, g, col, row, x, y)
    case 'n': return houseDoor(b, x, y)
    case 'L':
      blended(b, g, col, row, x, y, '_')
      houseDoor(b, x, y)
      b.rect(x + 6, y + 8, 4, 3, P.gold)
      return
    case '=':
      water(b, g, col, row, x, y, isWater(tileAt(g, col, row - 1)) || isWater(tileAt(g, col, row + 1)) ? 'w' : 'w')
      bridge(b, g, col, row, x, y)
      return
    default:
      under()
      overObject(b, g, char, col, row, x, y)
  }
}

function bridge(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const across = tileAt(g, col - 1, row) === '=' || tileAt(g, col + 1, row) === '=' || !isWater(tileAt(g, col - 1, row))
  if (across) {
    b.rect(x, y + 1, TILE, 14, P.wood)
    for (let i = 0; i < TILE; i += 4) { b.vline(x + i, y + 1, 14, P.woodDark); b.vline(x + i + 1, y + 1, 14, P.woodLight) }
    b.hline(x, y + 1, TILE, P.woodDark)
    b.hline(x, y + 14, TILE, P.woodDark)
    b.hline(x, y + 15, TILE, P.shadowHard)
  } else {
    b.rect(x + 1, y, 14, TILE, P.wood)
    for (let j = 0; j < TILE; j += 4) { b.hline(x + 1, y + j, 14, P.woodDark); b.hline(x + 1, y + j + 1, 14, P.woodLight) }
    b.vline(x + 1, y, TILE, P.woodDark)
    b.vline(x + 14, y, TILE, P.woodDark)
  }
}

/** The lighthouse's foot: banded stone, round at the sides. */
function towerBase(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  blended(b, g, col, row, x, y, '_')
  const left = tileAt(g, col - 1, row) !== 'y'
  const right = tileAt(g, col + 1, row) !== 'y'
  const bottom = tileAt(g, col, row + 1) !== 'y' && tileAt(g, col, row + 1) !== 'L'
  for (let j = 0; j < TILE; j++) {
    const band = Math.floor((row * TILE + j) / 10) % 2 === 0
    const inset = (left || right) ? Math.round(3 - Math.sqrt(Math.max(0, 9 - ((j + (row % 3) * 16) / 16 - 1.5) ** 2))) : 0
    for (let i = 0; i < TILE; i++) {
      if (left && i < inset) continue
      if (right && i >= TILE - inset) continue
      const edge = (left && i === inset) || (right && i === TILE - 1 - inset)
      b.px(x + i, y + j, edge ? (band ? P.towerDark : P.towerRedDark) : band ? P.tower : P.towerRed)
    }
  }
  if (left) b.vline(x + 1, y, TILE, P.shadowHard)
  if (bottom) b.hline(x, y + TILE - 1, TILE, P.shadowHard)
}

function houseWall(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.plaster)
  for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) if (noise(col * 16 + i, row * 16 + j, 8) < 0.06) b.px(x + i, y + j, P.plasterDark)
  // In the shade of the eaves at the top.
  if (tileAt(g, col, row - 1) === 'm') for (let j = 0; j < 6; j++) for (let i = 0; i < TILE; i++) b.shade(x + i, y + j, 0.5 - j * 0.08)
  b.hline(x, y, TILE, P.beam)
  b.hline(x, y + 1, TILE, P.beamDark)
  b.hline(x, y + 14, TILE, P.beam)
  b.hline(x, y + 15, TILE, P.beamDark)
  if (tileAt(g, col - 1, row) !== 'h' && tileAt(g, col - 1, row) !== 'n') b.rect(x, y, 2, TILE, P.beam)
  if (tileAt(g, col + 1, row) !== 'h' && tileAt(g, col + 1, row) !== 'n') b.rect(x + 14, y, 2, TILE, P.beamDark)
  if ((col + row) % 2 === 0 && tileAt(g, col - 1, row) === 'h' && tileAt(g, col + 1, row) !== 'n') {
    // A window with a box of flowers.
    b.rect(x + 4, y + 3, 8, 7, P.beamDark)
    b.rect(x + 5, y + 4, 6, 5, P.glass)
    b.px(x + 5, y + 4, P.glassLight); b.px(x + 6, y + 4, P.glassLight); b.px(x + 5, y + 5, P.glassLight)
    b.vline(x + 8, y + 4, 5, P.beamDark)
    b.rect(x + 4, y + 10, 8, 2, P.wood)
    b.px(x + 5, y + 9, P.flowerC); b.px(x + 7, y + 9, P.flowerB); b.px(x + 10, y + 9, P.flowerC)
  }
}

function houseDoor(b: Buf, x: number, y: number) {
  b.rect(x + 2, y, 12, TILE, P.beamDark)
  b.rect(x + 3, y + 1, 10, 15, P.wood)
  for (let i = 5; i < 13; i += 3) b.vline(x + i, y + 1, 15, P.woodDark)
  b.px(x + 11, y + 9, P.gold)
  b.hline(x + 1, y, 14, P.beam)
}

function overObject(b: Buf, g: Game, char: string, col: number, row: number, x: number, y: number) {
  switch (char) {
    case 'b': bush(b, x, y); break
    case 'r': stoneLift(b, x, y); break
    case 'R': boulder(b, g, col, row, x, y); break
    case 'x': thorns(b, col, row, x, y); break
    case 'o': post(b, x, y); break
    case 'S': sign(b, x, y); break
    case 'Z': statue(b, x, y, P.stone, P.stoneDark, P.stoneLight); break
    case 'g': grave(b, x, y); break
    case 'f': fence(b, g, col, row, x, y); break
    case 'z': stall(b, col, x, y); break
    case 'u': boat(b, g, col, row, x, y); break
    case 'e': crops(b, x, y); break
    case 'i': lampPost(b, x, y); break
    case 'U': wreck(b, col, row, x, y); break
    case 'W': well(b, x, y); break
    case 'E': caveMouth(b, x, y); break
    case 'B': case 'l': brazier(b, x, y); break
    case 'C': chest(b, x, y, false); break
    case 'O': chest(b, x, y, true); break
    case 'k': pot(b, x, y); break
    case 'F': torch(b, x, y); break
    case 'J': break
    case 'P': case 'I': pegHole(b, x, y); break
  }
}

function bush(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 12, 7, 3, P.shadow)
  b.disc(x + 8, y + 8, 7, P.leafLine)
  b.disc(x + 8, y + 8, 6, P.bushDark)
  b.disc(x + 7, y + 7, 5, P.bush)
  b.disc(x + 6, y + 5, 2, P.bushLight)
  b.px(x + 10, y + 6, P.bushLight); b.px(x + 9, y + 10, P.bushDark); b.px(x + 4, y + 9, P.bushLight)
}

function stoneLift(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 12, 7, 3, P.shadowHard)
  b.oval(x + 8, y + 8, 7, 6, P.stoneLine)
  b.oval(x + 8, y + 8, 6, 5, P.stoneDark)
  b.oval(x + 7, y + 7, 5, 4, P.stone)
  b.disc(x + 6, y + 5, 1.5, P.stoneLight)
}

function boulder(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  // Part of a big cracked boulder: drawn whole from its top left tile.
  const left = tileAt(g, col - 1, row) === 'R'
  const up = tileAt(g, col, row - 1) === 'R'
  b.rect(x, y, TILE, TILE, P.rockDark)
  b.rect(x + (left ? 0 : 2), y + (up ? 0 : 2), TILE - (left ? 0 : 2), TILE - (up ? 0 : 2), P.rock)
  if (!up) b.hline(x + (left ? 0 : 3), y + 3, 12, P.rockLight)
  if (!left) b.vline(x + 3, y + 3, 10, P.rockLight)
  // Cracks.
  for (let s = 0; s < 10; s++) b.px(x + 4 + s, y + 5 + Math.floor(Math.sin(s + col) * 2 + s * 0.6), P.rockDeep)
}

function thorns(b: Buf, col: number, row: number, x: number, y: number) {
  for (let k = 0; k < 9; k++) {
    const sx = x + Math.floor(n(col, row, k) * 14) + 1
    const sy = y + Math.floor(n(col, row, k + 3) * 14) + 1
    const a = n(col, row, k + 6) * Math.PI
    for (let s = -5; s <= 5; s++) {
      const px = sx + Math.round(Math.cos(a) * s)
      const py = sy + Math.round(Math.sin(a) * s)
      b.px(px, py, s % 3 === 0 ? P.thornDark : P.thorn)
      if (s % 3 === 0) b.px(px + 1, py - 1, P.thornTip)
    }
  }
  for (let k = 0; k < 4; k++) b.px(x + Math.floor(n(col, row, k + 30) * 15), y + Math.floor(n(col, row, k + 31) * 15), P.thornLeaf)
}

function post(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 13, 5, 2, P.shadowHard)
  b.rect(x + 5, y + 2, 6, 12, P.woodDark)
  b.rect(x + 5, y + 2, 5, 11, P.wood)
  b.vline(x + 6, y + 3, 9, P.woodLight)
  b.oval(x + 8, y + 2, 3, 1.5, P.woodLight)
  b.hline(x + 5, y + 6, 6, C('#c8b070'))
  b.hline(x + 5, y + 7, 6, C('#a08850'))
}

function sign(b: Buf, x: number, y: number) {
  b.rect(x + 7, y + 9, 2, 6, P.woodDark)
  b.rect(x + 2, y + 2, 12, 8, P.woodDark)
  b.rect(x + 3, y + 3, 10, 6, P.woodLight)
  b.hline(x + 4, y + 5, 7, P.woodDark)
  b.hline(x + 4, y + 7, 5, P.woodDark)
  b.hline(x + 6, y + 15, 5, P.shadowHard)
}

function statue(b: Buf, x: number, y: number, base: Color, dark: Color, light: Color) {
  b.rect(x + 2, y + 11, 12, 5, dark)
  b.rect(x + 3, y + 11, 10, 3, base)
  b.oval(x + 8, y + 7, 5, 6, dark)
  b.oval(x + 8, y + 7, 4, 5, base)
  b.px(x + 6, y + 5, P.black); b.px(x + 10, y + 5, P.black)
  b.px(x + 5, y + 3, light); b.px(x + 6, y + 2, light)
  b.hline(x + 7, y + 8, 3, dark)
  b.px(x + 4, y + 1, dark); b.px(x + 12, y + 1, dark)
}

function grave(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 14, 6, 2, P.shadowHard)
  b.rect(x + 3, y + 4, 10, 11, P.stoneDark)
  b.rect(x + 4, y + 3, 8, 11, P.stone)
  b.hline(x + 5, y + 2, 6, P.stone)
  b.vline(x + 4, y + 4, 9, P.stoneLight)
  b.rect(x + 7, y + 5, 2, 6, P.stoneDark)
  b.rect(x + 5, y + 7, 6, 2, P.stoneDark)
}

function stall(b: Buf, col: number, x: number, y: number) {
  b.rect(x, y + 8, TILE, 8, P.wood)
  b.hline(x, y + 8, TILE, P.woodLight)
  for (let i = 0; i < TILE; i += 4) b.vline(x + i, y + 9, 7, P.woodDark)
  const red = col % 2 ? P.roof : C('#e8d8b0')
  b.rect(x, y, TILE, 6, red)
  for (let i = 0; i < TILE; i += 4) b.rect(x + i, y, 2, 6, col % 2 ? C('#e8d8b0') : P.roof)
  b.hline(x, y + 6, TILE, P.shadowHard)
  b.px(x + 3, y + 10, P.flowerB); b.px(x + 4, y + 10, P.flowerC); b.px(x + 10, y + 11, C('#e87a3a')); b.px(x + 11, y + 10, C('#8ac040'))
}

function boat(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  water(b, g, col, row, x, y, 'w')
  b.oval(x + 8, y + 8, 7, 6, P.woodDark)
  b.oval(x + 8, y + 8, 6, 5, P.wood)
  b.oval(x + 8, y + 8, 4, 3, P.woodDark)
  b.hline(x + 4, y + 8, 9, P.woodLight)
}

function crops(b: Buf, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.soil)
  for (let j = 2; j < TILE; j += 5) {
    b.hline(x, y + j + 2, TILE, P.soilDark)
    for (let i = 1; i < TILE; i += 4) {
      b.px(x + i, y + j, P.crop); b.px(x + i + 1, y + j - 1, P.crop); b.px(x + i - 1, y + j - 1, P.cropDark); b.px(x + i, y + j + 1, P.cropDark)
    }
  }
}

function lampPost(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 15, 3, 1, P.shadowHard)
  b.rect(x + 7, y + 4, 2, 12, P.metalDark)
  b.rect(x + 5, y, 6, 5, P.metalDark)
  b.rect(x + 6, y + 1, 4, 3, C('#f8e088'))
}

function wreck(b: Buf, col: number, row: number, x: number, y: number) {
  for (let i = 0; i < 3; i++) {
    const px = x + 2 + Math.floor(n(col, row, i) * 10)
    b.rect(px, y + 2 + i * 4, 9, 3, P.woodDark)
    b.hline(px, y + 2 + i * 4, 9, P.wood)
  }
  b.rect(x + 7, y, 2, 10, P.trunkDark)
}

function well(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 9, 7, 6, P.stoneLine)
  b.oval(x + 8, y + 9, 6, 5, P.stone)
  b.oval(x + 8, y + 9, 4, 3, C('#1a2a40'))
  b.px(x + 7, y + 8, P.waterLight)
  b.rect(x + 2, y + 1, 2, 9, P.woodDark)
  b.rect(x + 12, y + 1, 2, 9, P.woodDark)
  b.hline(x + 2, y + 2, 12, P.wood)
}

function caveMouth(b: Buf, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.rock)
  b.oval(x + 8, y + 10, 7, 9, P.rockDeep)
  b.oval(x + 8, y + 11, 5, 8, C('#100c08'))
  b.hline(x + 3, y + 15, 10, C('#100c08'))
}

function brazier(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 14, 5, 2, P.shadowHard)
  b.rect(x + 7, y + 9, 2, 5, P.metalDark)
  b.rect(x + 5, y + 13, 6, 2, P.metalDark)
  b.oval(x + 8, y + 8, 6, 3, P.metalDark)
  b.oval(x + 8, y + 7, 5, 2, P.metal)
  b.oval(x + 8, y + 7, 4, 1, C('#2a2a2a'))
}

function chest(b: Buf, x: number, y: number, open: boolean) {
  b.oval(x + 8, y + 14, 7, 2, P.shadowHard)
  b.rect(x + 1, y + 4, 14, 11, C('#3a2210'))
  b.rect(x + 2, y + 8, 12, 6, P.wood)
  b.hline(x + 2, y + 9, 12, P.woodLight)
  b.rect(x + 2, y + 5, 12, 3, open ? C('#1a1008') : P.woodLight)
  if (open) { b.rect(x + 2, y + 1, 12, 4, P.woodDark); b.hline(x + 2, y + 1, 12, P.woodLight) }
  b.vline(x + 4, y + 4, 11, P.gold)
  b.vline(x + 11, y + 4, 11, P.gold)
  if (!open) { b.rect(x + 7, y + 7, 2, 3, P.gold); b.px(x + 7, y + 9, P.goldDark) }
}

function pot(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 14, 6, 2, P.shadowHard)
  b.oval(x + 8, y + 9, 6, 6, C('#5a3420'))
  b.oval(x + 8, y + 9, 5, 5, C('#a8603a'))
  b.oval(x + 7, y + 8, 3, 3, C('#c8804e'))
  b.rect(x + 5, y + 2, 6, 3, C('#5a3420'))
  b.hline(x + 6, y + 3, 4, C('#2a1810'))
  b.hline(x + 4, y + 11, 8, C('#8a4a2a'))
}

function torch(b: Buf, x: number, y: number) {
  b.rect(x + 6, y + 6, 4, 8, P.metalDark)
  b.rect(x + 5, y + 5, 6, 3, P.metal)
  b.hline(x + 5, y + 14, 6, P.shadowHard)
}

function pegHole(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 9, 6, 4, P.stoneLine)
  b.oval(x + 8, y + 9, 5, 3, C('#2a2a32'))
}

// ── Inside: the dungeons, caves, houses ─────────────────────────────────────

const wallish = (c: string) => c === '#' || c === 'c'
const doorish = (c: string) => 'DLKHGE'.includes(c)

function floorAt(b: Buf, th: Theme, id: string, col: number, row: number, x: number, y: number) {
  const floor = C(th.floor)
  const grout = C(th.grout)
  const light = C(shade(th.floor, 0.12))
  if (id === 'inside') {
    // Boards running across.
    b.rect(x, y, TILE, TILE, floor)
    for (let j = 0; j < TILE; j += 4) {
      b.hline(x, y + j + 3, TILE, grout)
      b.hline(x, y + j, TILE, light)
      const joint = (Math.floor(noise(col, row * 4 + j) * 12) + 2) | 0
      b.vline(x + joint, y + j, 3, grout)
    }
    return
  }
  if (id === 'caves') {
    b.rect(x, y, TILE, TILE, floor)
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
      const v = noise(col * 16 + i, row * 16 + j, 5)
      if (v < 0.1) b.px(x + i, y + j, grout)
      else if (v > 0.94) b.px(x + i, y + j, light)
    }
    return
  }
  // Stone flags, two to a tile, with a lit top edge.
  b.rect(x, y, TILE, TILE, floor)
  for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) if (noise(col * 16 + i, row * 16 + j, 6) < 0.05) b.px(x + i, y + j, C(shade(th.floor, -0.08)))
  for (const [fx, fy] of [[0, 0], [8, 8]] as const) {
    b.hline(x + fx, y + fy, 8, light)
    b.vline(x + fx, y + fy, 8, light)
  }
  b.hline(x, y + 7, TILE, grout)
  b.hline(x, y + 15, TILE, grout)
  b.vline(x + 7, y, 8, grout)
  b.vline(x + 15, y + 8, 8, grout)
  b.vline(x + 15, y, 8, grout)
  // Each flag laid a little differently: some worn pale, some sunk dark, a crack, moss in the damp.
  const dark = C(shade(th.floor, -0.1))
  const moss = C(shade(th.accent, -0.35))
  const damp = id === 'well' || id === 'shrine' || id === 'caves'
  for (const [fx, fy] of [[0, 0], [8, 0], [0, 8], [8, 8]] as const) {
    const v = noise(col * 2 + fx, row * 2 + fy, 41)
    if (v < 0.22 || v > 0.86) for (let j = 1; j < 7; j++) for (let i = 1; i < 7; i++) if (dither(i, j, 0.5)) b.px(x + fx + i, y + fy + j, v < 0.22 ? dark : light)
    if (v > 0.5 && v < 0.56) for (let k = 0; k < 5; k++) b.px(x + fx + 1 + k, y + fy + 2 + Math.round(Math.sin(k + col) * 1.5 + k * 0.6), grout)
  }
  if (damp) for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) {
    const wx = col * TILE + i
    const wy = row * TILE + j
    const f = field2(wx, wy, 40, 33)
    if (f > 0.66 && dither(wx, wy, (f - 0.66) * 4) && (b.get(x + i, y + j) === grout || f > 0.74)) b.px(x + i, y + j, moss)
  }
}

/** A wall seen from above: its face where floor lies below it, a rim where floor lies beside, the void beyond. */
function wallAt(b: Buf, g: Game, th: Theme, col: number, row: number, x: number, y: number, cracked: boolean) {
  const open = (c: string) => !wallish(c) && c !== 'K' && c !== 'L' && c !== 'G' && c !== 'H' && c !== 'D' && c !== 'E' || false
  const near = (dc: number, dr: number) => open(tileAt(g, col + dc, row + dr))
  const below = near(0, 1)
  const anyNear = below || near(0, -1) || near(-1, 0) || near(1, 0) || near(-1, -1) || near(1, -1) || near(-1, 1) || near(1, 1)
  const face = C(th.wall)
  const top = C(th.top)
  const light = C(th.light)
  const dark = C(shade(th.wall, -0.35))
  if (below) {
    // A face of blocks, the top course lit.
    b.rect(x, y, TILE, TILE, face)
    for (let j = 0; j < TILE; j += 5) {
      b.hline(x, y + j + 4, TILE, dark)
      const off = (j / 5) % 2 ? 0 : 4
      for (let i = off; i < TILE; i += 8) b.vline(x + i, y + j, 4, dark)
      b.hline(x, y + j, TILE, C(shade(th.wall, 0.1)))
    }
    b.hline(x, y, TILE, light)
    b.hline(x, y + 1, TILE, light)
    for (let j = 6; j < TILE - 1; j++) for (let i = 0; i < TILE; i++) if (dither(x + i, y + j, (j - 6) / 12)) b.shade(x + i, y + j, 0.3)
    b.hline(x, y + TILE - 1, TILE, C(shade(th.wall, -0.55)))
  } else if (anyNear) {
    b.rect(x, y, TILE, TILE, top)
    for (let j = 0; j < TILE; j++) for (let i = 0; i < TILE; i++) if (noise(col * 16 + i, row * 16 + j, 3) < 0.06) b.px(x + i, y + j, C(shade(th.top, 0.15)))
    if (near(0, -1)) { b.hline(x, y, TILE, dark); b.hline(x, y + 1, TILE, light) }
    if (near(-1, 0)) b.vline(x, y, TILE, light)
    if (near(1, 0)) b.vline(x + TILE - 1, y, TILE, light)
    // An inner rim, as a wall's top has thickness.
    b.hline(x, y + TILE - 1, TILE, C(shade(th.top, 0.2)))
  } else {
    b.rect(x, y, TILE, TILE, C(th.void))
    // Where the void meets a wall's top, a faint edge.
    if (tileAt(g, col, row + 1) === '#' && open(tileAt(g, col, row + 2))) b.hline(x, y + TILE - 1, TILE, top)
  }
  if (cracked) {
    for (let s = 0; s < 12; s++) {
      b.px(x + 2 + s, y + 3 + Math.round(Math.sin(s * 1.3) * 2 + s * 0.5), C('#000000'))
      if (s % 3 === 0) b.px(x + 2 + s, y + 9 - Math.round(s * 0.3), C('#000000'))
    }
  }
}

/** Which way a door in a wall is passed: up and down, or side to side. */
function doorVertical(g: Game, col: number, row: number) {
  for (const dr of [-1, -2, 1, 2]) {
    const c = tileAt(g, col, row + dr)
    if (!wallish(c) && !doorish(c)) return true
  }
  return false
}

function door(b: Buf, g: Game, th: Theme, id: string, char: string, col: number, row: number, x: number, y: number) {
  floorAt(b, th, id, col, row, x, y)
  const vertical = doorVertical(g, col, row)
  const face = C(th.wall)
  const dark = C(shade(th.wall, -0.4))
  const light = C(th.light)
  // Jambs: a pillar on the outer side of each half of the doorway.
  const same = (dc: number, dr: number) => tileAt(g, col + dc, row + dr) === char || doorish(tileAt(g, col + dc, row + dr))
  if (vertical) {
    if (!same(-1, 0)) { b.rect(x, y, 3, TILE, face); b.vline(x + 2, y, TILE, dark); b.vline(x, y, TILE, light) }
    if (!same(1, 0)) { b.rect(x + 13, y, 3, TILE, face); b.vline(x + 13, y, TILE, dark); b.vline(x + 15, y, TILE, light) }
  } else {
    if (!same(0, -1)) { b.rect(x, y, TILE, 3, face); b.hline(x, y + 2, TILE, dark); b.hline(x, y, TILE, light) }
    if (!same(0, 1)) { b.rect(x, y + 13, TILE, 3, face); b.hline(x, y + 13, TILE, dark) }
  }
  if (char === 'L' || char === 'K') {
    const wood = char === 'K' ? C('#6a3a7a') : P.woodDark
    const woodLight = char === 'K' ? C('#9a5aaa') : P.wood
    b.rect(x + (vertical ? 2 : 0), y + (vertical ? 0 : 2), vertical ? 12 : TILE, vertical ? TILE : 12, wood)
    for (let k = 0; k < 4; k++) {
      if (vertical) b.vline(x + 3 + k * 3, y, TILE, woodLight)
      else b.hline(x, y + 3 + k * 3, TILE, woodLight)
    }
    b.rect(x + 5, y + 5, 6, 6, char === 'K' ? P.gold : P.metal)
    b.rect(x + 7, y + 6, 2, 3, P.black)
    b.px(x + 7, y + 9, P.black)
    if (char === 'K') { b.px(x + 5, y + 5, P.goldDark); b.px(x + 10, y + 10, P.goldDark) }
  } else if (char === 'G') {
    for (let k = 1; k < TILE; k += 3) {
      if (vertical) { b.vline(x + k, y, TILE, P.metalDark); b.vline(x + k + 1, y, TILE, P.metal) }
      else { b.hline(x, y + k, TILE, P.metalDark); b.hline(x, y + k + 1, TILE, P.metal) }
    }
  } else if (char === 'E') {
    // Steps going down, out.
    for (let j = 0; j < 4; j++) {
      const c = C(shade(th.floor, -0.15 - j * 0.15))
      b.rect(x + 2, y + j * 4, 12, 4, c)
      b.hline(x + 2, y + j * 4, 12, C(shade(th.floor, 0.1 - j * 0.12)))
    }
  }
}

function groundInside(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const id = g.save.area
  const th = THEMES[id] ?? THEMES.well!
  const char = tileAt(g, col, row)
  if (char === '#') return wallAt(b, g, th, col, row, x, y, false)
  if (char === 'c') return wallAt(b, g, th, col, row, x, y, true)
  if ('DLKHGE'.includes(char)) return door(b, g, th, id, char, col, row, x, y)
  // Everything else stands on the floor.
  if (char === 'w' || char === 's') water(b, g, col, row, x, y, char)
  else floorAt(b, th, id, col, row, x, y)
  // The walls throw a shadow onto the floor below and beside them.
  if (char !== 'w' && char !== 's' && char !== 'v') {
    // Deep under the north wall and fading out; thinner beside a west wall; a corner darker.
    if (wallish(tileAt(g, col, row - 1)) || doorish(tileAt(g, col, row - 1))) for (let j = 0; j < 7; j++) for (let i = 0; i < TILE; i++) b.shade(x + i, y + j, 0.6 - j * 0.085)
    if (wallish(tileAt(g, col - 1, row))) for (let i = 0; i < 4; i++) for (let j = 0; j < TILE; j++) b.shade(x + i, y + j, 0.45 - i * 0.1)
    if (wallish(tileAt(g, col - 1, row - 1))) for (let j = 0; j < 4; j++) for (let i = 0; i < 4 - j; i++) b.shade(x + i, y + j, 0.55)
  }
  switch (char) {
    case 'v': pit(b, g, th, col, row, x, y); break
    case '^': spikes(b, x, y); break
    case 'a': carpet(b, g, th, col, row, x, y); break
    case 'X': switchPlate(b, x, y, th); break
    case '=': rails(b, g, col, row, x, y); break
    case 'q': lampWindow(b, x, y); break
    case 'A': break
    case 'd': bed(b, g, col, row, x, y); break
    case 'j': table(b, g, col, row, x, y); break
    case 'N': shelf(b, col, x, y); break
    case '%': hearth(b, x, y); break
    case '&': barrel(b, x, y); break
    case 'Z': statue(b, x, y, C(shade(th.wall, 0.2)), C(shade(th.wall, -0.3)), C(th.light)); break
    case ',': rug(b, x, y, th); break
    case '.': case 'Q': case 'Y': break
    default: overObject(b, g, char, col, row, x, y)
  }
}

function pit(b: Buf, g: Game, th: Theme, col: number, row: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, C('#050505'))
  const edge = (dc: number, dr: number) => tileAt(g, col + dc, row + dr) !== 'v'
  if (edge(0, -1)) {
    // The far side's wall, going down into the dark.
    b.rect(x, y, TILE, 5, C(shade(th.floor, -0.45)))
    b.hline(x, y, TILE, C(shade(th.floor, -0.2)))
    b.hline(x, y + 5, TILE, C(shade(th.floor, -0.7)))
  }
  if (edge(-1, 0)) b.vline(x, y, TILE, C(shade(th.floor, -0.5)))
  if (edge(1, 0)) b.vline(x + TILE - 1, y, TILE, C(shade(th.floor, -0.5)))
  if (edge(0, 1)) b.hline(x, y + TILE - 1, TILE, C(shade(th.floor, 0.1)))
}

function spikes(b: Buf, x: number, y: number) {
  b.rect(x + 1, y + 1, 14, 14, C('#3a3a44'))
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const sx = x + 2 + i * 5
    const sy = y + 3 + j * 5
    b.px(sx + 1, sy - 1, P.stoneLight)
    b.rect(sx, sy, 3, 2, P.metal)
    b.hline(sx, sy + 2, 3, P.metalDark)
  }
}

function carpet(b: Buf, g: Game, th: Theme, col: number, row: number, x: number, y: number) {
  const red = C(th.accent)
  b.rect(x, y, TILE, TILE, red)
  const edge = (dc: number, dr: number) => tileAt(g, col + dc, row + dr) !== 'a'
  if (edge(0, -1)) b.hline(x, y + 1, TILE, P.gold)
  if (edge(0, 1)) b.hline(x, y + 14, TILE, P.gold)
  if (edge(-1, 0)) b.vline(x + 1, y, TILE, P.gold)
  if (edge(1, 0)) b.vline(x + 14, y, TILE, P.gold)
}

function rug(b: Buf, x: number, y: number, th: Theme) {
  b.rect(x + 2, y + 2, 12, 12, C(shade(th.accent, -0.2)))
  b.rect(x + 3, y + 3, 10, 10, C(th.accent))
  b.rect(x + 6, y + 6, 4, 4, P.gold)
}

function switchPlate(b: Buf, x: number, y: number, th: Theme) {
  b.rect(x + 2, y + 2, 12, 12, C(shade(th.floor, -0.4)))
  b.rect(x + 3, y + 3, 10, 10, C(shade(th.accent, -0.1)))
  b.rect(x + 4, y + 4, 8, 8, C(th.accent))
  b.hline(x + 4, y + 4, 8, C(shade(th.accent, 0.4)))
}

function rails(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const across = tileAt(g, col - 1, row) === '=' || tileAt(g, col + 1, row) === '='
  for (let k = 1; k < TILE; k += 4) {
    if (across) b.rect(x + k, y + 3, 2, 10, P.woodDark)
    else b.rect(x + 3, y + k, 10, 2, P.woodDark)
  }
  if (across) { b.hline(x, y + 5, TILE, P.metal); b.hline(x, y + 10, TILE, P.metal) }
  else { b.vline(x + 5, y, TILE, P.metal); b.vline(x + 10, y, TILE, P.metal) }
}

function lampWindow(b: Buf, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.metalDark)
  b.rect(x + 2, y + 2, 12, 12, C('#1a2448'))
  b.px(x + 5, y + 4, P.white); b.px(x + 11, y + 7, C('#c8d0f0'))
  b.vline(x + 8, y + 2, 12, P.metalDark)
}

function greatLamp(b: Buf, x: number, y: number) {
  // Two by two tiles: a great lens on a brass stand.
  b.oval(x + 16, y + 29, 12, 3, P.shadowHard)
  b.rect(x + 6, y + 22, 20, 8, P.goldDark)
  b.rect(x + 7, y + 22, 18, 6, P.gold)
  b.disc(x + 16, y + 13, 12, P.goldDark)
  b.disc(x + 16, y + 13, 10, C('#b8c8d8'))
  b.disc(x + 16, y + 13, 7, C('#d8e4f0'))
  b.disc(x + 13, y + 10, 3, P.white)
  for (let k = 0; k < 4; k++) b.hline(x + 8, y + 7 + k * 4, 16, C('#9aa8b8'))
}

function bed(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const head = tileAt(g, col, row - 1) !== 'd'
  b.rect(x + 1, y, 14, TILE, P.woodDark)
  b.rect(x + 2, y + (head ? 1 : 0), 12, TILE - (head ? 1 : 0), C('#4a6ab0'))
  if (head) { b.rect(x + 3, y + 2, 10, 4, P.white); b.hline(x + 3, y + 6, 10, C('#c8d0e0')) }
  else b.hline(x + 2, y + 2, 12, C('#3a5a98'))
}

function table(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  const up = tileAt(g, col, row - 1) === 'j'
  const down = tileAt(g, col, row + 1) === 'j'
  const left = tileAt(g, col - 1, row) === 'j'
  const right = tileAt(g, col + 1, row) === 'j'
  b.rect(x + (left ? 0 : 1), y + (up ? 0 : 2), TILE - (left ? 0 : 1) - (right ? 0 : 1), TILE - (up ? 0 : 2) - (down ? 0 : 2), P.woodLight)
  if (!down) b.hline(x + (left ? 0 : 1), y + 13, TILE - (left ? 0 : 1) - (right ? 0 : 1), P.woodDark)
  if (!up) b.hline(x + (left ? 0 : 1), y + 2, TILE - (left ? 0 : 1) - (right ? 0 : 1), C('#d8a870'))
  if (noise(col, row, 1) < 0.4) { b.oval(x + 8, y + 7, 3, 2, P.white); b.oval(x + 8, y + 7, 2, 1, C('#c8b890')) }
}

function shelf(b: Buf, col: number, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.woodDark)
  for (let j = 1; j < TILE; j += 5) {
    b.hline(x, y + j + 4, TILE, P.wood)
    for (let i = 1; i < 15; i += 3) {
      const c = [C('#a83a3a'), C('#3a6ab0'), C('#d8b040'), C('#4a904a')][Math.floor(noise(col * 5 + i, j) * 4)]!
      b.rect(x + i, y + j, 2, 4, c)
    }
  }
}

function hearth(b: Buf, x: number, y: number) {
  b.rect(x, y, TILE, TILE, P.stoneDark)
  b.rect(x + 2, y + 4, 12, 12, C('#1a1008'))
  b.rect(x, y, TILE, 4, P.stone)
  b.hline(x, y + 4, TILE, P.stoneLine)
}

function barrel(b: Buf, x: number, y: number) {
  b.oval(x + 8, y + 14, 6, 2, P.shadowHard)
  b.oval(x + 8, y + 8, 6, 7, P.woodDark)
  b.oval(x + 8, y + 8, 5, 6, P.wood)
  b.hline(x + 3, y + 5, 10, P.metalDark)
  b.hline(x + 3, y + 11, 10, P.metalDark)
  b.oval(x + 8, y + 3, 4, 1.5, P.woodLight)
}

// ── Choosing ────────────────────────────────────────────────────────────────

export function groundTile(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  if (area(g).open) groundOver(b, g, col, row, x, y)
  else groundInside(b, g, col, row, x, y)
}

export function tallTile(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  if (area(g).open) tallOver(b, g, col, row, x, y)
  else if (tileAt(g, col, row) === 'A' && tileAt(g, col - 1, row) !== 'A' && tileAt(g, col, row - 1) !== 'A') greatLamp(b, x, y)
}

// ── Shadows ─────────────────────────────────────────────────────────────────

const house = (c: string) => c === 'm' || c === 'h' || c === 'n'

/** The sun stands high in the upper left: what is tall throws its shade down and to the right. */
export function shadowTile(b: Buf, g: Game, col: number, row: number, x: number, y: number) {
  if (!area(g).open) return
  const char = tileAt(g, col, row)
  switch (char) {
    case 'T':
      b.shadowOval(x + 12, y + 11, 10, 7, 0.5)
      return
    case 'm': case 'h': case 'n':
      if (!house(tileAt(g, col + 1, row))) {
        const top = !house(tileAt(g, col, row - 1))
        for (let j = top ? 6 : 0; j < TILE; j++) for (let i = 0; i < 7; i++) if (i < 6 || j % 2) b.shade(x + TILE + i, y + j, i === 6 ? 0.25 : 0.45)
        if (!house(tileAt(g, col, row + 1))) for (let j = 0; j < 3; j++) for (let i = j; i < 7; i++) b.shade(x + TILE + i, y + TILE + j, 0.4 - j * 0.1)
      }
      return
    case '#': {
      if (![[0, 1], [0, -1], [1, 0], [-1, 0]].some(([dc, dr]) => tileAt(g, col + dc!, row + dr!) === '#')) return b.shadowOval(x + 13, y + 13, 7, 3.5, 0.45)
      const right = tileAt(g, col + 1, row)
      if (right !== '#' && right !== 'E') for (let j = 0; j < TILE; j++) for (let i = 0; i < 6; i++) b.shade(x + TILE + i, y + 4 + j, 0.5 - i * 0.05)
      if (tileAt(g, col, row + 1) !== '#' && tileAt(g, col, row + 1) !== 'E') for (let i = 0; i < TILE; i++) { b.shade(x + i + 2, y + TILE, 0.4); b.shade(x + i + 3, y + TILE + 1, 0.2) }
      return
    }
    case 'V':
      if (tileAt(g, col - 1, row) !== 'V' && tileAt(g, col, row - 1) !== 'V') b.shadowOval(x + 34, y + 30, 14, 18, 0.45)
      return
    case 'y':
      if (tileAt(g, col + 1, row) !== 'y') for (let j = 0; j < TILE; j++) for (let i = 0; i < 12; i++) b.shade(x + TILE - 2 + i, y + j + 4, 0.48 - i * 0.02)
      return
    case 'R':
      if (tileAt(g, col + 1, row) !== 'R') for (let j = 0; j < TILE; j++) for (let i = 0; i < 4; i++) b.shade(x + TILE + i, y + j + 3, 0.45)
      return
    case 'b': case 'r': case 'Z': case 'g': case 'S': case 'o': case 'i': case 'W': case 'k':
      b.shadowOval(x + 11, y + 14, 6, 2.5, 0.4)
      return
  }
}

export const pegsUp = (g: Game, char: string) => (char === 'P' ? redUp(g) : !redUp(g))
