import { HEIGHT, type House, type Look } from './house'

/*
 * The dollhouse in pixels: three pixels to a house unit, so the whole house is 300 × 306. Boxy
 * furniture is drawn with rectangles, the rest from little sprites (a letter a colour, a dot
 * nothing). Everything is drawn at its anchor, the middle of its bottom edge, as the house places it.
 */

export const U = 3
export const W = 100 * U
export const H = HEIGHT * U

export const C: Record<string, string> = {
  k: '#2b2233', w: '#ffffff', g: '#c0c6d0', G: '#7a7a86', d: '#4a3a55', b: '#8a5a2b', B: '#5a3a22', t: '#c99a6a', T: '#e8c89a',
  y: '#ffe14a', Y: '#ffb800', o: '#ff9a3c', r: '#e3263a', R: '#9a1a2a', p: '#ff8fc7', q: '#ffd0e0', P: '#b45cff', u: '#4a7dff', U: '#2a4aa8',
  c: '#9fd3ff', l: '#dff2ff', n: '#3bb54a', N: '#2a7a3a', s: '#ffd0a8', S: '#c98a5a', h: '#f4f6fb', m: '#ff5c7a', e: '#6b3e1c', f: '#f6e3c4',
  x: '#1b1f4a', a: '#ff7043', i: '#a8e6cf', z: '#5a5a62',
}

/** Rows of a sprite made even (padded with dots), so it lines up whatever was typed. */
function even(rows: string[]): string[] {
  const width = Math.max(...rows.map(row => row.length))
  return rows.map(row => row.padEnd(width, '.'))
}

export function sprite(c: CanvasRenderingContext2D, rows: readonly string[], left: number, top: number, flip = false) {
  left = Math.round(left)
  top = Math.round(top)
  const width = rows[0]?.length ?? 0
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = C[row[x]!]
      if (!color) continue
      c.fillStyle = color
      c.fillRect(left + (flip ? width - 1 - x : x), top + y, 1, 1)
    }
  })
}
/** A sprite set on its anchor: the middle of its bottom edge. */
export function placed(c: CanvasRenderingContext2D, rows: readonly string[], ax: number, ay: number, flip = false): Box {
  const w = rows[0]!.length
  const left = Math.round(ax - w / 2)
  const top = Math.round(ay - rows.length)
  sprite(c, rows, left, top, flip)
  return [left, top, w, rows.length]
}

export type Box = [number, number, number, number]

const rect = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) => {
  c.fillStyle = C[color] ?? color
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
}
/** A box with a dark edge. */
const framed = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, edge = 'k') => {
  rect(c, x, y, w, h, edge)
  rect(c, x + 1, y + 1, w - 2, h - 2, color)
}
/** A round blob, row by row, so its edge stays crisp. */
export function disk(c: CanvasRenderingContext2D, cx: number, cy: number, radius: number, color: string) {
  c.fillStyle = C[color] ?? color
  for (let dy = -radius; dy <= radius; dy++) {
    const half = Math.floor(Math.sqrt(radius * radius - dy * dy) + 0.3)
    c.fillRect(Math.round(cx - half), Math.round(cy + dy), half * 2 + 1, 1)
  }
}

// ---- little pictures: things lying about, and what bubbles say ----

const ICON_ROWS: Record<string, string[]> = {
  '🍎': ['...N....', '..Nb....', '.rrbrr..', 'rrwrrrr.', 'rrrrrrr.', 'rrrrrrr.', '.rrrrr..', '..r.r...'],
  '🧀': ['......y.', '....yyy.', '..yyYyy.', 'yyyyyyyy', 'yYyyyYyy', 'yyyyyyyy', 'yyyYyyyy'],
  '🥛': ['.gggg.', '.wwww.', 'wwwwww', 'wcccww', 'wwwwww', 'wwwwww', 'wwwwww', '.wwww.'],
  '🍓': ['..nnn...', '.nnNnn..', '.rrrrr..', 'rrwrrrr.', 'rrrrwrr.', '.rwrrr..', '..rrr...', '...r....'],
  '🥕': ['.....nn', '....nN.', '...oo..', '..ooo..', '.ooo...', '.oo....', 'oo.....'],
  '🐟': ['........', '..uuuu..', '.uuuuuu.u', 'ucuuuuuuu', '.uuuuuu.u', '..uuuu..'],
  '🍉': ['nnnnnnnn', 'Nmmmmmmn', '.mmkmkm.', '..mmmm..', '...mm...'],
  '🎂': ['...r....', '...y....', '.pqpqpq.', '.qqqqqq.', 'wwwwwwww', 'tttttttt', 'wwwwwwww', 'tttttttt'],
  '🍪': ['..tttt..', '.tteTtt.', 'tTtttett', 'tteTtttt', 'tttttTet', '.tettt..', '..tttt..'],
  '🥧': ['..TTTT..', '.TtTtTT.', 'TTRTTRTT', 'tttttttt', '.tttttt.'],
  '🍞': ['.tttttt.', 'tTTTTTTt', 'tTTTTTTt', 'tTTTTTTt', 'tTTTTTTt', 'tttttttt'],
  '☕': ['.g.g...', '..g.g..', 'wwwwww.', 'webeewww', 'weeeew.w', 'wwwwwww.', '.wwwww..'],
  '🍯': ['.bbbb.', 'kkkkkk', 'YYYYYY', 'YyyYYY', 'YYwYYY', 'YYYYYY', '.YYYY.'],
  '🪀': ['...k....', '...k....', '..rrrr..', '.rrwrrr.', '.kkkkkk.', '.rrrrrr.', '..rrrr..'],
  '🪁': ['...p...', '..ppp..', '.ppPpp.', 'pPPPPPp', '.ppPpp.', '..ppp..', '...k...', '..k.k..'],
  '🎈': ['.mmmm.', 'mmwmmm', 'mmmmmm', 'mmmmmm', '.mmmm.', '..mm..', '...k..', '..k...'],
  '🧩': ['..uu....', '..uu....', 'uuuuuu..', 'uuuuuuuu', 'uuuuuuuu', 'uuuuuu..', '..uu....'],
  '🚂': ['.k......', '.kk.rrr.', 'rrrrrrr.', 'rkrrryr.', 'rrrrrrrr', 'kk..k.kk'],
  '🦖': ['....nnn.', '....nwkn', '....nnnn', '.n.nnn..', 'nnnnnn..', '.nnnnn..', '..n..n..'],
  '🏀': ['..oooo..', '.okoooo.', 'ooookooo', 'kkkkkkkk', 'ooookooo', '.ooook..', '..oooo..'],
  '🪅': ['.....mm.', '....ymk.', 'mmyyumm.', 'myyuumm.', '.m.m.m..'],
  '🧸': ['.bb..bb.', '.bbbbbb.', '..bkbk..', '..bbtb..', '.bbbbbb.', 'bbbttbbb', '.bbbbbb.', '.bb..bb.'],
  '🔑': ['.YYY....', 'Y...Y...', 'Y...YYYY', 'Y...Y.Y.', '.YYY..Y.'],
  '🪙': ['.YYYY.', 'YyyyyY', 'YyYYyY', 'YyYYyY', 'YyyyyY', '.YYYY.'],
  '🦆': ['...yyy..', '..yyky..', '..yyyyoo', 'y.yyy...', 'yyyyyyy.', 'yyyyyyy.', '.yyyyy..'],
  '🧼': ['..c.....', '.c.c....', '.pppppp.', 'ppqqpppp', 'pppppppp', '.pppppp.'],
  '📦': ['tttttttt', 'tTTkkTTt', 'ttttkttt', 'tbbbkbbt', 'tbbbkbbt', 'tbbbbbbt', 'tttttttt'],
  '🎁': ['..r..r..', '...rr...', 'mmmrrmmm', 'mmmrrmmm', 'rrrrrrrr', 'mmmrrmmm', 'mmmrrmmm', 'mmmrrmmm'],
  '🧦': ['.rrr..', '.www..', '.rrr..', '.www..', '.rrrr.', 'rrrrrr', 'rrrr..'],
  '🦴': ['w....w', 'ww..ww', '.wwww.', '.wwww.', 'ww..ww', 'w....w'],
  '🎄': ['...y....', '...n....', '..nrn...', '..nnn...', '.nnnun..', '.nynnn..', 'nnnnnrn.', '...b....'],
  '🎵': ['..kk', '..kk', '..k.', '..k.', 'kkk.', 'kk..'],
  '🎶': ['.kkkkk', '.k...k', '.k...k', 'kk..kk', 'kk..kk'],
  '💤': ['.kkk', '..k.', '.k..', '.kkk'],
  '✨': ['...y...', '...y...', '.yyyyy.', 'yyywyyy', '.yyyyy.', '...y...', '...y...'],
  '💕': ['.m.m...', 'mmmmm...', '.mmm.m.m', '..m.mmmm', '.....mm.'],
  '❓': ['.kkk.', 'k...k', '...k.', '..k..', '.....', '..k..'],
  '💧': ['..u..', '.uuu.', 'uuuuu', 'uucuu', '.uuu.'],
  '🔔': ['..Y..', '.YYY.', '.YyY.', 'YYYYY', '..k..'],
}
export const ICONS: Record<string, string[]> = Object.fromEntries(Object.entries(ICON_ROWS).map(([k, v]) => [k, even(v)]))

/** Draws [sign]: its own picture where it has one, else the sign itself, small and in pixels like the rest. */
export function drawSign(c: CanvasRenderingContext2D, sign: string, ax: number, ay: number): Box {
  const rows = ICONS[sign]
  if (rows) return placed(c, rows, ax, ay)
  c.font = '8px sans-serif'
  c.textBaseline = 'bottom'
  c.textAlign = 'center'
  c.fillText(sign, Math.round(ax), Math.round(ay) + 1)
  c.textAlign = 'start'
  return [ax - 5, ay - 9, 10, 9]
}

/** Splits a run of signs into the signs (pictures with their joiners and selectors stay whole). */
export const signsOf = (text: string): string[] => {
  const Seg = (Intl as unknown as { Segmenter?: new (l?: string, o?: object) => { segment: (t: string) => Iterable<{ segment: string }> } }).Segmenter
  return Seg ? [...new Seg(undefined, { granularity: 'grapheme' }).segment(text)].map(s => s.segment) : [...text]
}

export function bubble(c: CanvasRenderingContext2D, text: string, ax: number, ay: number) {
  const signs = signsOf(text)
  const width = signs.reduce((sum, sign) => sum + (ICONS[sign] ? ICONS[sign]![0]!.length : 9) + 1, 3)
  const left = Math.round(Math.max(1, Math.min(W - width - 1, ax - width / 2)))
  const top = Math.round(Math.max(1, ay - 13))
  rect(c, left + 1, top + 1, width, 12, 'k')
  framed(c, left, top, width, 12, 'w')
  rect(c, ax - 1, top + 12, 3, 1, 'k')
  rect(c, ax, top + 13, 1, 1, 'k')
  let x = left + 2
  for (const sign of signs) {
    const w = ICONS[sign] ? ICONS[sign]![0]!.length : 9
    drawSign(c, sign, x + w / 2, top + 10)
    x += w + 1
  }
}

// ---- the family ----

type Person = { skin: string; hair: string; style: 'short' | 'long' | 'bun' | 'tails'; shirt: string; legs: string; skirt?: boolean; kid?: boolean }
const PEOPLE: Record<number, Person> = {
  0: { skin: 's', hair: 'e', style: 'long', shirt: 'm', legs: 'u', skirt: true },
  1: { skin: 'S', hair: 'k', style: 'short', shirt: 'n', legs: 'U' },
  2: { skin: 's', hair: 'o', style: 'tails', shirt: 'y', legs: 'p', skirt: true, kid: true },
  3: { skin: 'S', hair: 'e', style: 'short', shirt: 'u', legs: 'G', kid: true },
  5: { skin: 's', hair: 'g', style: 'bun', shirt: 'P', legs: 'b', skirt: true },
}

const BABY = even(['..sss..', '.sssss.', '.sksks.', '.ssmss.', '..lll..', '.lllll.', 'slllllls', '.l...l.'])
const DOG = even(['.bb.........', 'bbbb........', 'bkbbbB......', 'bbbbbB.....b', '.kbbbbbbbbb.', '..bbbbbbbbb.', '..bbtttbbb..', '..b.b..b.b..', '..k.k..k.k..'])
const CAT = even(['k...k.....', 'kk.kk.....', 'kkkkk....k', 'kykyk....k', 'kkpkk...k.', '.kkkkkkkk.', '.kkkkkkkk.', '.k.k..k.k.'])
const HAT_ROWS: Record<number, string[]> = {
  0: even(['.kkkkk.', '.kkkkk.', '.krrrk.', 'kkkkkkk']),
  1: even(['..yyy..', '.yyyyy.', 'yyrrryyy', '.yyyyy.']),
  2: even(['..uuuu.', '.uuuuuu', '.uuuuuuuu']),
  3: even(['Y.Y.Y', 'YYYYY', 'YrYuY']),
  4: even(['pp.pp', 'ppmpp', 'pp.pp']),
  5: even(['.p.p.', 'ppypp', '.p.p.']),
}

/** Draws doll [who] standing on [ax], [ay]; lying down if [lie]. Returns where it is, to be grabbed. */
export function drawDoll(c: CanvasRenderingContext2D, who: number, ax: number, ay: number, hat: number | undefined, lie: boolean, step: number): Box {
  if (lie) {
    c.save()
    c.translate(Math.round(ax), Math.round(ay))
    c.rotate(-Math.PI / 2)
    drawDoll(c, who, 0, 6, hat, false, 0)
    c.restore()
    return [ax - 9, ay - 12, 18, 12]
  }
  if (who === 4) return placed(c, BABY, ax, ay)
  if (who === 6) return placed(c, DOG, ax, ay, step % 2 === 1)
  if (who === 7) return placed(c, CAT, ax, ay)
  const p = PEOPLE[who]!
  const height = p.kid ? 13 : 16
  const left = Math.round(ax - 4)
  const top = Math.round(ay - height)
  const body = p.kid ? 4 : 5
  // Head and hair.
  rect(c, left + 2, top + 1, 5, 5, p.skin)
  rect(c, left + 2, top, 5, 2, p.hair)
  if (p.style === 'long') {
    rect(c, left + 1, top + 1, 1, 7, p.hair)
    rect(c, left + 7, top + 1, 1, 7, p.hair)
  } else if (p.style === 'tails') {
    rect(c, left, top + 1, 2, 3, p.hair)
    rect(c, left + 7, top + 1, 2, 3, p.hair)
  } else if (p.style === 'bun') {
    rect(c, left + 3, top - 2, 3, 2, p.hair)
    rect(c, left + 1, top + 1, 1, 3, p.hair)
    rect(c, left + 7, top + 1, 1, 3, p.hair)
  } else {
    rect(c, left + 2, top + 2, 1, 1, p.hair)
    rect(c, left + 6, top + 2, 1, 1, p.hair)
  }
  rect(c, left + 3, top + 3, 1, 1, 'k')
  rect(c, left + 5, top + 3, 1, 1, 'k')
  rect(c, left + 4, top + 5, 1, 1, 'R')
  if (p.skin === 's') {
    rect(c, left + 2, top + 4, 1, 1, 'q')
    rect(c, left + 6, top + 4, 1, 1, 'q')
  }
  // Body, arms swinging a little as it walks, and legs.
  rect(c, left + 2, top + 6, 5, body, p.shirt)
  const swing = step % 2
  rect(c, left + 1, top + 7 - swing, 1, body - 1, p.shirt)
  rect(c, left + 7, top + 6 + swing, 1, body - 1, p.shirt)
  rect(c, left + 1, top + 6 + body - swing, 1, 1, p.skin)
  rect(c, left + 7, top + 5 + body + swing, 1, 1, p.skin)
  const legTop = top + 6 + body
  const legs = height - 6 - body - 1
  if (p.skirt) rect(c, left + 1, legTop, 7, 2, p.legs)
  rect(c, left + 3, legTop + (p.skirt ? 2 : 0), 1, legs - (p.skirt ? 2 : 0), p.skirt ? p.skin : p.legs)
  rect(c, left + 5, legTop + (p.skirt ? 2 : 0), 1, legs - (p.skirt ? 2 : 0), p.skirt ? p.skin : p.legs)
  rect(c, left + 2, top + height - 1, 2, 1, 'k')
  rect(c, left + 5, top + height - 1, 2, 1, 'k')
  if (hat !== undefined) placed(c, HAT_ROWS[hat]!, ax + 0.5, top + (p.style === 'bun' ? 0 : 1))
  return [left, top - 2, 9, height + 2]
}

// ---- small sprites of the things ----

const S = (rows: string[]) => even(rows)
const ART = {
  bulb: S(['.k.', '.k.', 'ggg', 'yyy', 'yyy', '.y.']),
  bulbOff: S(['.k.', '.k.', 'ggg', 'www', 'wgw', '.w.']),
  horse: S(['..........kk....', '.........kffk...', '........kfkffk..', '...pp..kfffffk..', '..ppppkffffkk...', '..p..kffffffk...', '.....kfffffk....', '.....k.k.k.k....', '.....b.b.b.b....', '...bb.......bb..', 'bbbbbbbbbbbbbbbb', '.bbbbbbbbbbbbbb.']),
  telescope: S(['.........kk.', '.......kkuuk', '.....kkuuuk.', '...kkuuuuk..', '.kkuuuuk....', 'kguuuk......', '.kkk........', '....k.......', '...k.k......', '..k...k.....', '.k.....k....', 'k.......k...']),
  clock: S(['k.....k', '.kkkkk.', 'kwwkwwk', 'kwwkwwk', 'kwwkkwk', 'kwwwwwk', '.kkkkk.', 'k.....k']),
  mirror: S(['..kkkk..', '.kYYYYk.', 'kYlllcYk', 'kYllcwYk', 'kYlcllYk', 'kYcllcYk', 'kYllllYk', 'kYlllcYk', '.kYYYYk.', '..kkkk..']),
  brush: S(['..wuw....', '..www....', 'uuuuuuuuu']),
  kettle: S(['....k.....', '...kkk....', '..kgggk...', '.kgggggk.k', 'kgwgggggkk', 'kggggggkk.', 'kggggggk..', '.kkkkkk...']),
  fishbowl: S(['..kkkkk..', '.k.....k.', 'kcccccccck', 'kccoocccck', 'kcooccccck', 'kccooccnck', 'kcccccnnck', '.kcccccck.', '..kkkkkk..']),
  sprout: S(['..n.n..', '...n...', '...n...', '.aaaaa.', '.aaaaa.', '..aaa..']),
  pot: S(['.n.nn.n.', 'nnNnnNnn', '.nnnnnn.', '..nNnn..', '...nn...', '.aaaaaa.', '.aaaaaa.', '..aaaa..']),
  sunflower: S(['..yyy...', '.yybyy..', '.ybbby..', '.yybyy..', '..yyy...', '...n.nn.', '..nnnn..', '...n....', '.aaaaaa.', '.aaaaaa.', '..aaaa..']),
  bike: S(['..............kk..', '...kkkkkkk...k....', '....k.....k.k.....', '...k.k.....kk.....', '.kkkk.k...k.kkk...', 'k...k..kkk.k...k..', 'k...k.......k..k..', 'k...k.......k..k..', '.kkk.........kk...']),
  train: S(['.kk.............', '.kk..rrrr.......', 'rrrrrrrrrr.uuuu.', 'rkkrrryyrr.uuuu.', 'rrrrrrrrrrkuuuuk', 'rrrrrrrrrr.uuuu.', '.kk.kk..kk..kk..']),
  mouse: S(['g.g....', 'ggg....', 'kgggg..', 'gggggg.', '.g.g..g']),
  bird: S(['..uu....', '.ukuu...', 'yuuuuuu.', '..uuuuuu', '...u.u..']),
  frog: S(['.k...k.', 'nwn.nwn', 'nnnnnnn', 'nnkkknn', '.nnnnn.']),
  ghost: S(['..wwww..', '.wwwwww.', 'wwkwwkww', 'wwwwwwww', 'wwwkkwww', 'wwwwwwww', 'wwwwwwww', 'w.ww.ww.']),
  bat: S(['k.......k', 'kk.k.k.kk', 'kkkkkkkkk', '.kkykykk.', '..k...k..']),
  spider: S(['k.k.k.k', '.kkkkk.', 'kkwkwkk', '.kkkkk.', 'k.k.k.k']),
  star: S(['y......', '.y.....', '..y....', '...yy..', '...yyyy', '....yy.']),
  butterfly: S(['pp.pp', 'pPkPp', '.pkp.', 'pp.pp']),
  firefly: S(['.y.', 'yYy', '.y.']),
  snowman: S(['...kkk...', '...kkk...', '..kkkkk..', '...www...', '..wkwkw..', '..wwoww..', '...www...', '.wwwwwww.', 'wwwkwwwww', 'wwwwwwwww', '.wwwkwww.', '..wwwww..']),
}

/** Draws a thing of the house; [t] is the time, for what moves. Returns where it is drawn, to be tapped. */
export function drawThing(c: CanvasRenderingContext2D, id: string, ax: number, ay: number, house: House, look: Look, t: number): Box {
  const f = house.flags
  const blink = Math.floor(t * 4) % 2
  switch (id) {
    case 'window': {
      disk(c, ax, ay - 8, 8, 'B')
      disk(c, ax, ay - 8, 6, house.night ? 'x' : 'c')
      if (house.night) {
        disk(c, ax + 1, ay - 9, 3, 'y')
        disk(c, ax + 2, ay - 10, 2, 'x')
      } else rect(c, ax - 4, ay - 8, 6, 2, 'w')
      rect(c, ax - 6, ay - 8, 13, 1, 'B')
      rect(c, ax, ay - 14, 1, 13, 'B')
      return [ax - 8, ay - 16, 17, 17]
    }
    case 'trunk': {
      const x = ax - 9
      const y = ay - 12
      if (f.trunk) {
        framed(c, x + 1, y - 3, 16, 5, 'b', 'B')
        rect(c, x + 2, y - 1, 14, 1, 'Y')
        rect(c, x, y + 2, 18, 2, 'k')
        const gems = ['u', 'c', 'P', 'r', 'n', 'y', 'm', 'w']
        gems.forEach((gem, i) => rect(c, x + 1 + i * 2, y + 2 + (i % 2), 2, 1, gem))
        framed(c, x, y + 4, 18, 8, 'b', 'B')
        rect(c, x + 1, y + 6, 16, 1, 'Y')
        rect(c, x + 1, y + 9, 16, 1, 'Y')
      } else {
        framed(c, x, y, 18, 12, 'b', 'B')
        rect(c, x + 1, y + 2, 16, 1, 'Y')
        rect(c, x + 1, y + 8, 16, 1, 'Y')
        rect(c, x + 7, y + 4, 4, 4, 'Y')
        rect(c, x + 8, y + 5, 2, 2, 'k')
      }
      return [x, y - 3, 18, 15]
    }
    case 'horse': {
      const rock = Math.round(Math.sin(t * 5) * (look.anim === 'rock' ? 1 : 0))
      return placed(c, ART.horse, ax + rock, ay)
    }
    case 'boxes': {
      framed(c, ax - 7, ay - 8, 13, 8, 't', 'b')
      rect(c, ax - 1, ay - 8, 1, 8, 'T')
      framed(c, ax - 5, ay - 14, 9, 6, 'T', 'b')
      rect(c, ax - 1, ay - 14, 1, 6, 't')
      return [ax - 7, ay - 14, 13, 14]
    }
    case 'telescope':
      return placed(c, ART.telescope, ax, ay)
    case 'web': {
      c.fillStyle = 'rgba(255,255,255,0.75)'
      for (let i = 0; i < 10; i++) c.fillRect(ax - 6 + i, ay - 12, 1, 1)
      for (let i = 0; i < 10; i++) c.fillRect(ax - 6, ay - 12 + i, 1, 1)
      for (let i = 0; i < 9; i++) c.fillRect(ax - 6 + i, ay - 12 + i, 1, 1)
      for (let i = 0; i < 6; i++) {
        c.fillRect(ax - 6 + i, ay - 7, 1, 1)
        c.fillRect(ax - 1, ay - 12 + i, 1, 1)
      }
      return [ax - 6, ay - 12, 12, 12]
    }
    case 'bed': {
      const x = ax - 13
      rect(c, x, ay - 14, 2, 14, 'B')
      rect(c, x + 24, ay - 9, 2, 9, 'B')
      rect(c, x + 2, ay - 6, 22, 3, 'b')
      rect(c, x + 2, ay - 8, 22, 2, 'w')
      rect(c, x + 3, ay - 10, 6, 3, 'w')
      rect(c, x + 3, ay - 10, 6, 1, 'g')
      rect(c, x + 8, ay - 9, 16, 3, 'u')
      rect(c, x + 8, ay - 9, 16, 1, 'c')
      return [x, ay - 14, 26, 14]
    }
    case 'clock': {
      const ring = look.anim || (house.flags.ring ?? 0)
      return placed(c, ART.clock, ax + (ring ? blink : 0), ay)
    }
    case 'mirror':
      return placed(c, ART.mirror, ax, ay)
    case 'wardrobe': {
      const x = ax - 8
      const y = ay - 21
      framed(c, x, y, 16, 20, 'b', 'B')
      rect(c, x + 7, y + 1, 1, 18, 'B')
      rect(c, x + 5, y + 9, 1, 2, 'Y')
      rect(c, x + 9, y + 9, 1, 2, 'Y')
      rect(c, x + 1, ay - 1, 2, 1, 'B')
      rect(c, x + 13, ay - 1, 2, 1, 'B')
      rect(c, x + 2, y - 1, 12, 1, 'B')
      return [x, y - 1, 16, 22]
    }
    case 'crib': {
      const x = ax - 8
      rect(c, x, ay - 8, 16, 7, 't')
      for (let i = 0; i < 16; i += 2) rect(c, x + i, ay - 8, 1, 7, 'T')
      rect(c, x, ay - 9, 16, 1, 'b')
      rect(c, x + 2, ay - 1, 2, 1, 'b')
      rect(c, x + 12, ay - 1, 2, 1, 'b')
      // A mobile above, turning while someone small lies in it.
      if (look.badge) {
        rect(c, ax, ay - 20, 1, 4, 'k')
        const swing = Math.round(Math.sin(t * 3) * 3)
        rect(c, ax - 4 + swing, ay - 16, 9, 1, 'k')
        rect(c, ax - 4 + swing, ay - 15, 2, 2, 'y')
        rect(c, ax + 3 + swing, ay - 15, 2, 2, 'p')
      }
      return [x, ay - 10, 16, 10]
    }
    case 'toybox': {
      const x = ax - 7
      placed(c, ICONS['🧸']!, ax + 1, ay - 7)
      framed(c, x, ay - 8, 15, 8, 'u', 'U')
      rect(c, x + 2, ay - 6, 3, 3, 'y')
      rect(c, x + 6, ay - 6, 3, 3, 'r')
      rect(c, x + 10, ay - 6, 3, 3, 'n')
      return [x, ay - 15, 15, 15]
    }
    case 'easel': {
      const x = ax - 7
      rect(c, ax - 6, ay - 18, 1, 18, 'b')
      rect(c, ax + 5, ay - 18, 1, 18, 'b')
      rect(c, ax, ay - 20, 1, 20, 'B')
      framed(c, x, ay - 17, 14, 11, 'w', 'b')
      picture(c, (f.easel ?? 0) % 5, x + 1, ay - 16)
      rect(c, x - 1, ay - 6, 16, 1, 'B')
      return [x, ay - 20, 14, 20]
    }
    case 'tub': {
      const x = ax - 12
      rect(c, x, ay - 10, 24, 8, 'w')
      rect(c, x, ay - 10, 24, 1, 'g')
      rect(c, x + 1, ay - 3, 22, 1, 'g')
      rect(c, x + 3, ay - 2, 2, 2, 'Y')
      rect(c, x + 19, ay - 2, 2, 2, 'Y')
      rect(c, x + 21, ay - 16, 1, 6, 'g')
      rect(c, x + 18, ay - 16, 4, 1, 'g')
      const fill = f.tub ?? 0
      if (fill >= 1) rect(c, x + 1, ay - 9, 22, 2, 'c')
      if (fill === 2) for (let i = 0; i < 8; i++) disk(c, x + 3 + i * 2.6, ay - 11 - (i % 2), 1 + (i % 2), 'w')
      return [x, ay - 16, 24, 16]
    }
    case 'toilet': {
      const x = ax - 5
      framed(c, x + 4, ay - 15, 6, 7, 'w', 'g')
      rect(c, x, ay - 8, 10, 2, 'g')
      rect(c, x + 1, ay - 6, 8, 3, 'w')
      rect(c, x + 3, ay - 3, 5, 3, 'w')
      rect(c, x + 6, ay - 14, 2, 1, 'G')
      return [x, ay - 15, 10, 15]
    }
    case 'brush':
      rect(c, ax - 6, ay, 12, 1, 'b')
      return placed(c, ART.brush, ax, ay)
    case 'cabinet': {
      framed(c, ax - 5, ay - 11, 10, 11, 'h', 'g')
      rect(c, ax - 3, ay - 9, 6, 4, 'c')
      rect(c, ax + 2, ay - 4, 1, 2, 'G')
      return [ax - 5, ay - 11, 10, 11]
    }
    case 'door': {
      const x = ax - 7
      framed(c, x, ay - 21, 14, 21, 'b', 'B')
      rect(c, x + 2, ay - 19, 10, 7, 't')
      rect(c, x + 2, ay - 10, 10, 8, 't')
      rect(c, x + 10, ay - 11, 2, 2, 'Y')
      disk(c, ax, ay - 16, 2, 'c')
      return [x, ay - 21, 14, 21]
    }
    case 'sofa': {
      const x = ax - 12
      rect(c, x + 2, ay - 13, 20, 6, 'u')
      rect(c, x + 2, ay - 13, 20, 1, 'c')
      rect(c, x, ay - 9, 4, 7, 'U')
      rect(c, x + 20, ay - 9, 4, 7, 'U')
      rect(c, x + 4, ay - 7, 16, 4, 'u')
      rect(c, x + 4, ay - 7, 8, 1, 'c')
      rect(c, x + 12, ay - 7, 1, 4, 'U')
      rect(c, x + 2, ay - 2, 2, 2, 'B')
      rect(c, x + 20, ay - 2, 2, 2, 'B')
      return [x, ay - 13, 24, 13]
    }
    case 'radio': {
      const shake = look.anim ? blink : 0
      rect(c, ax - 7, ay, 14, 1, 'b')
      framed(c, ax - 5, ay - 8 + shake, 11, 8, 'o', 'B')
      rect(c, ax - 4, ay - 6 + shake, 5, 4, 't')
      for (let i = 0; i < 4; i++) rect(c, ax - 4 + i, ay - 6 + shake + (i % 2), 1, 1, 'B')
      disk(c, ax + 3, ay - 4 + shake, 1, 'k')
      rect(c, ax + 3, ay - 12 + shake, 1, 4, 'k')
      return [ax - 5, ay - 12, 11, 12]
    }
    case 'tv': {
      const x = ax - 8
      rect(c, ax - 1, ay - 3, 3, 3, 'k')
      rect(c, ax - 5, ay - 1, 11, 1, 'k')
      framed(c, x, ay - 15, 16, 12, 'd')
      const channel = f.tv ? ((f.tv - 1) % 6) : -1
      channelPicture(c, channel, x + 2, ay - 13, t)
      rect(c, ax - 4, ay - 19, 1, 4, 'k')
      rect(c, ax + 4, ay - 19, 1, 4, 'k')
      return [x, ay - 19, 16, 19]
    }
    case 'fishbowl': {
      rect(c, ax - 6, ay, 12, 1, 'b')
      const box = placed(c, ART.fishbowl, ax, ay)
      const swim = Math.round(Math.sin(t * 2) * 2)
      rect(c, ax - 1 + swim, ay - 5, 2, 1, 'o')
      return box
    }
    case 'plant': {
      const growth = Math.min(2, Math.floor((f.plant ?? 0) / 3))
      return placed(c, growth === 0 ? ART.sprout : growth === 1 ? ART.pot : ART.sunflower, ax, ay)
    }
    case 'piano': {
      const x = ax - 9
      framed(c, x, ay - 15, 18, 10, 'k', 'k')
      rect(c, x + 1, ay - 14, 16, 4, 'd')
      rect(c, x, ay - 7, 18, 3, 'w')
      for (let i = 1; i < 18; i += 2) rect(c, x + i, ay - 7, 1, 2, 'k')
      rect(c, x + 1, ay - 4, 2, 4, 'k')
      rect(c, x + 15, ay - 4, 2, 4, 'k')
      return [x, ay - 15, 18, 15]
    }
    case 'fireplace': {
      const x = ax - 9
      framed(c, x, ay - 18, 18, 18, 'R', 'k')
      for (let row = 0; row < 8; row++) for (let col = 0; col < 4; col++) rect(c, x + 1 + col * 4 + (row % 2) * 2, ay - 17 + row * 2, 3, 1, 'r')
      rect(c, x - 1, ay - 19, 20, 2, 'B')
      rect(c, x + 4, ay - 11, 10, 11, 'k')
      rect(c, x + 5, ay - 3, 8, 2, 'b')
      if (f.fire) {
        const flick = Math.floor(t * 8) % 3
        rect(c, x + 6, ay - 7 - flick, 2, 4 + flick, 'o')
        rect(c, x + 9, ay - 8 + flick, 2, 5 - flick, 'y')
        rect(c, x + 11, ay - 6, 1, 3, 'o')
        rect(c, x + 7, ay - 5, 4, 2, 'r')
      }
      return [x - 1, ay - 19, 20, 19]
    }
    case 'fridge': {
      const x = ax - 9
      const y = ay - 36
      framed(c, x, y, 18, 36, 'h', 'G')
      rect(c, x + 1, y + 12, 16, 1, 'g')
      if (f.fridge) {
        rect(c, x + 1, y + 1, 16, 34, 'l')
        for (let i = 0; i < 4; i++) rect(c, x + 1, y + 9 + i * 9, 16, 1, 'g')
        rect(c, x + 18, y, 4, 36, 'h')
        rect(c, x + 21, y, 1, 36, 'G')
      } else {
        rect(c, x + 14, y + 5, 1, 5, 'G')
        rect(c, x + 14, y + 16, 1, 7, 'G')
      }
      return [x, y, f.fridge ? 22 : 18, 36]
    }
    case 'oven': {
      const x = ax - 9
      framed(c, x, ay - 18, 18, 18, 'h', 'G')
      for (let i = 0; i < 4; i++) disk(c, x + 3 + i * 4, ay - 15, 1, 'k')
      framed(c, x + 2, ay - 12, 14, 9, f.oven ? 'o' : 'd', 'k')
      if (f.oven) rect(c, x + 4, ay - 8, 10, 3, Math.floor(t * 6) % 2 ? 'y' : 'r')
      rect(c, x + 4, ay - 13, 10, 1, 'G')
      return [x, ay - 18, 18, 18]
    }
    case 'counter': {
      const x = ax - 14
      rect(c, x, ay - 18, 28, 2, 'B')
      framed(c, x + 1, ay - 16, 26, 16, 't', 'b')
      rect(c, ax, ay - 15, 1, 14, 'b')
      rect(c, ax - 3, ay - 10, 2, 1, 'Y')
      rect(c, ax + 2, ay - 10, 2, 1, 'Y')
      return [x, ay - 18, 0, 0]
    }
    case 'toaster': {
      framed(c, ax - 5, ay - 8, 10, 8, 'g', 'G')
      rect(c, ax - 3, ay - 8, 2, 1, 'k')
      rect(c, ax + 1, ay - 8, 2, 1, 'k')
      rect(c, ax + 5, ay - 5, 1, 2, 'k')
      return [ax - 5, ay - 8, 11, 8]
    }
    case 'kettle':
      return placed(c, ART.kettle, ax, ay)
    case 'bin': {
      framed(c, ax - 4, ay - 10, 9, 10, 'g', 'G')
      rect(c, ax - 5, ay - 11, 11, 2, 'G')
      rect(c, ax - 1, ay - 12, 3, 1, 'G')
      for (let i = 0; i < 3; i++) rect(c, ax - 2 + i * 2, ay - 8, 1, 6, 'G')
      return [ax - 5, ay - 12, 11, 12]
    }
    case 'hole': {
      disk(c, ax, ay - 3, 3, 'k')
      rect(c, ax - 3, ay - 3, 7, 3, 'k')
      if (look.inner) placed(c, ART.mouse, ax, ay)
      return [ax - 4, ay - 7, 8, 7]
    }
    case 'bulb':
    case 'lamp-attic':
    case 'lamp-bedroom':
    case 'lamp-kids':
    case 'lamp-bath':
    case 'lamp-living':
    case 'lamp-kitchen': {
      const on = !look.dim
      if (on && (house.night || id === 'bulb')) {
        c.fillStyle = 'rgba(255,225,74,0.22)'
        c.beginPath()
        c.moveTo(ax - 2, ay)
        c.lineTo(ax + 3, ay)
        c.lineTo(ax + 16, ay + 30)
        c.lineTo(ax - 15, ay + 30)
        c.fill()
      }
      rect(c, ax, ay - 8, 1, 4, 'k')
      return placed(c, on ? ART.bulb : ART.bulbOff, ax + 0.5, ay)
    }
    case 'eyes': {
      if (look.hidden) return [0, 0, 0, 0]
      const open = Math.floor(t * 0.7) % 5 !== 0
      if (open) {
        rect(c, ax - 3, ay - 3, 2, 2, 'y')
        rect(c, ax + 1, ay - 3, 2, 2, 'y')
        rect(c, ax - 3, ay - 3, 1, 1, 'k')
        rect(c, ax + 1, ay - 3, 1, 1, 'k')
      }
      return [ax - 5, ay - 6, 10, 7]
    }
    case 'train':
      return placed(c, ART.train, ax, ay)
    case 'bike':
      return placed(c, ART.bike, ax, ay)
    case 'shelf': {
      rect(c, ax - 8, ay, 16, 2, 'b')
      const jars = ['o', 'r', 'P', 'Y']
      jars.forEach((jar, i) => {
        rect(c, ax - 7 + i * 4, ay - 7, 3, 7, 'w')
        rect(c, ax - 7 + i * 4, ay - 5, 3, 5, jar)
        rect(c, ax - 7 + i * 4, ay - 8, 3, 1, 'b')
      })
      return [ax - 8, ay - 9, 16, 11]
    }
    case 'washer': {
      const shake = look.anim ? blink : 0
      const x = ax - 8 + shake
      framed(c, x, ay - 18, 16, 18, 'h', 'G')
      rect(c, x + 1, ay - 17, 14, 3, 'g')
      disk(c, x + 12, ay - 16, 1, 'u')
      disk(c, x + 8, ay - 7, 5, 'G')
      disk(c, x + 8, ay - 7, 4, 'c')
      const spin = look.anim ? t * 8 : 0
      rect(c, x + 8 + Math.round(Math.cos(spin) * 2), ay - 7 + Math.round(Math.sin(spin) * 2), 2, 2, 'w')
      return [x, ay - 18, 16, 18]
    }
    case 'sun': {
      const bob = Math.round(Math.sin(t) * 1.5)
      if (house.night) {
        disk(c, ax, ay - 10 + bob, 7, 'T')
        disk(c, ax + 3, ay - 12 + bob, 6, house.season === 'winter' ? '#14182e' : 'x')
      } else {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + t * 0.3
          rect(c, ax + Math.round(Math.cos(a) * 10), ay - 10 + bob + Math.round(Math.sin(a) * 10), 2, 2, 'Y')
        }
        disk(c, ax, ay - 10 + bob, 7, 'y')
        disk(c, ax - 2, ay - 12 + bob, 2, 'w')
      }
      return [ax - 11, ay - 22, 22, 22]
    }
    case 'tree': {
      const shake = look.anim === 'shake' ? blink : 0
      rect(c, ax - 3, ay - 18, 6, 18, 'B')
      rect(c, ax - 1, ay - 16, 1, 12, 'b')
      const crown: Record<string, [string, string]> = { spring: ['n', 'p'], summer: ['n', 'N'], autumn: ['o', 'a'], winter: ['N', 'w'] }
      const [leaf, dot] = crown[house.season]!
      if (house.season === 'winter') {
        for (let i = 0; i < 4; i++) {
          rect(c, ax - 4 - i * 3 + shake, ay - 34 + i * 5, 9 + i * 6, 5, 'N')
          rect(c, ax - 4 - i * 3 + shake, ay - 34 + i * 5, 9 + i * 6, 1, 'w')
        }
        rect(c, ax - 1 + shake, ay - 37, 2, 3, 'N')
      } else {
        disk(c, ax - 6 + shake, ay - 24, 8, leaf)
        disk(c, ax + 7 + shake, ay - 25, 8, leaf)
        disk(c, ax + shake, ay - 32, 9, leaf)
        for (let i = 0; i < 10; i++) rect(c, ax - 10 + ((i * 7) % 20) + shake, ay - 36 + ((i * 11) % 18), 2, 2, dot)
      }
      return [ax - 14, ay - 41, 28, 41]
    }
    case 'feeder': {
      rect(c, ax, ay - 14, 1, 4, 'k')
      rect(c, ax - 6, ay - 10, 13, 2, 'r')
      rect(c, ax - 5, ay - 11, 11, 1, 'r')
      framed(c, ax - 4, ay - 8, 9, 8, 't', 'b')
      rect(c, ax - 1, ay - 6, 3, 3, 'k')
      if (look.inner) placed(c, ART.bird, ax + 6, ay - 7)
      return [ax - 6, ay - 14, 13, 14]
    }
    case 'flowers': {
      const x = ax - 6
      if (house.season === 'winter') {
        if ((f.snow ?? 0) >= 3) return placed(c, ART.snowman, ax, ay)
        disk(c, ax, ay - 1, 5 + Math.min(2, f.snow ?? 0), 'w')
        return [x, ay - 8, 12, 8]
      }
      const bloom: Record<string, string[]> = { spring: ['r', 'p', 'y'], summer: ['y', 'Y', 'y'], autumn: ['a', 'o', 'R'] }
      bloom[house.season]!.forEach((color, i) => {
        rect(c, x + 2 + i * 4, ay - 8 + (i % 2), 1, 7 - (i % 2), 'n')
        rect(c, x + 1 + i * 4, ay - 10 + (i % 2), 3, 3, color)
        if (house.season === 'summer') rect(c, x + 2 + i * 4, ay - 9 + (i % 2), 1, 1, 'b')
      })
      rect(c, x, ay - 2, 13, 2, 'B')
      return [x, ay - 11, 13, 11]
    }
    case 'mailbox': {
      rect(c, ax, ay - 8, 1, 8, 'b')
      framed(c, ax - 5, ay - 14, 11, 7, 'u', 'U')
      rect(c, ax - 5, ay - 15, 11, 1, 'U')
      rect(c, ax + 4, ay - 18, 1, 6, 'k')
      rect(c, ax + 4, ay - 18, 3, 2, 'r')
      return [ax - 5, ay - 18, 12, 18]
    }
    case 'pond': {
      ay -= 2
      const winter = house.season === 'winter'
      rect(c, ax - 7, ay - 2, 15, 3, winter ? 'l' : 'u')
      rect(c, ax - 6, ay - 3, 13, 1, winter ? 'l' : 'u')
      rect(c, ax - 4, ay - 1, 5, 1, winter ? 'w' : 'c')
      if (house.night && house.season === 'summer') {
        for (let i = 0; i < 3; i++) if ((Math.floor(t * 3) + i) % 2) placed(c, ART.firefly, ax - 6 + i * 6, ay - 6 - (i % 2) * 3)
      } else if (!winter) placed(c, ART.frog, ax + 4, ay - 1)
      return [ax - 7, ay - 6, 15, 7]
    }
    case 'dig': {
      rect(c, ax - 4, ay - 2, 9, 2, 'e')
      rect(c, ax - 2, ay - 3, 5, 1, 'e')
      rect(c, ax - 1, ay - 3, 1, 1, 'b')
      return [ax - 5, ay - 5, 11, 6]
    }
  }
  return [ax - 4, ay - 8, 8, 8]
}

/** The easel's pictures. */
function picture(c: CanvasRenderingContext2D, which: number, x: number, y: number) {
  switch (which) {
    case 0:
      ;['r', 'o', 'y', 'n', 'u'].forEach((color, i) => rect(c, x + 1 + i, y + 2 + i, 10 - i * 2, 1, color))
      break
    case 1:
      rect(c, x + 3, y + 4, 6, 4, 'y')
      for (let i = 0; i < 4; i++) rect(c, x + 2 + i, y + 3 - i, 8 - i * 2, 1, 'r')
      rect(c, x + 5, y + 6, 2, 2, 'b')
      break
    case 2:
      sprite(c, ['k...k', 'kkkkk', 'kykyk', 'kkpkk', '.kkk.'], x + 3, y + 2)
      break
    case 3:
      disk(c, x + 6, y + 3, 2, 'y')
      rect(c, x + 5, y + 3, 2, 2, 'b')
      rect(c, x + 6, y + 6, 1, 3, 'n')
      break
    default:
      sprite(c, ['....y', '.www.', 'wwwww', 'w.w.w'], x + 3, y + 3)
      rect(c, x + 1, y + 1, 2, 1, 'p')
  }
}

/** What the television shows. */
function channelPicture(c: CanvasRenderingContext2D, channel: number, x: number, y: number, t: number) {
  const w = 12
  const h = 8
  switch (channel) {
    case -1:
      rect(c, x, y, w, h, 'k')
      rect(c, x + 1, y + 1, 3, 1, 'd')
      return
    case 0:
      rect(c, x, y, w, h, 'y')
      rect(c, x, y + 6, w, 2, 'Y')
      disk(c, x + 6, y + 4, 3, 'o')
      disk(c, x + 6, y + 4, 2, 'y')
      return
    case 1:
      rect(c, x, y, w, h, 'n')
      rect(c, x + 6, y, 1, h, 'w')
      rect(c, x + 2 + Math.floor(t * 4) % 8, y + 4, 2, 2, 'w')
      return
    case 2:
      rect(c, x, y, w, h, 'P')
      rect(c, x + 5, y + 2, 2, 2, 'g')
      rect(c, x + 6, y + 4, 1, 4, 'k')
      if (Math.floor(t * 3) % 2) rect(c, x + 9, y + 1, 1, 2, 'y')
      return
    case 3:
      rect(c, x, y, w, h, 'c')
      for (let i = 0; i < 5; i++) rect(c, x + 1 + i, y + 7 - i, 10 - i * 2, 1, 'b')
      rect(c, x + 5, y + 1 - (Math.floor(t * 4) % 2), 2, 2, 'r')
      return
    case 4:
      rect(c, x, y, w, h, 'l')
      rect(c, x, y + 6, w, 2, 'w')
      rect(c, x + 4, y + 1, 4, 6, 'k')
      rect(c, x + 5, y + 3, 2, 4, 'w')
      rect(c, x + 5, y + 2, 2, 1, 'o')
      return
    default:
      rect(c, x, y, w, h, 'x')
      rect(c, x + 5, y + 1 + (Math.floor(t * 4) % 2), 2, 5, 'w')
      rect(c, x + 5, y + 6, 2, 2, 'o')
      rect(c, x + 2, y + 2, 1, 1, 'w')
  }
}

/** The flying things' pictures: a sign of [ART] where it has one. */
export const FLYING: Record<string, string[]> = {
  '👻': ART.ghost, '🦇': ART.bat, '🕷️': ART.spider, '🌠': ART.star, '🦋': ART.butterfly, '✨': ART.firefly, '🐸': ART.frog, '🚂': ART.train,
}
