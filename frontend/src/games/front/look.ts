import type { Kind, Terrain } from './logic'

/*
 * How Grid Front looks: pixel sprites of 10 × 10 drawn as SVG paths (one per colour), the sides'
 * colours and the terrain's. In a sprite a letter is a colour, a dot nothing; `o` and `d` are the
 * holder's colour and its darker shade, so one sprite serves both sides and the neutral cities.
 */

/** You, then the bot; null: no one's. */
export const SIDE = ['#dc2626', '#2563eb'] as const
export const SIDE_DARK = ['#7f1d1d', '#1e3a8a'] as const
export const NEUTRAL = '#d4d4d8'
export const NEUTRAL_DARK = '#71717a'

export const GROUND: Record<Terrain, string> = {
  plain: '#86c95a', road: '#86c95a', bridge: '#86c95a', forest: '#86c95a', mountain: '#86c95a', river: '#86c95a',
  sea: '#2f6fb3', city: '#86c95a', factory: '#86c95a', airfield: '#86c95a', hq: '#86c95a',
}
export const ROAD = '#d8c79a'
export const ROAD_EDGE = '#a8956a'
export const WATER = '#3b82c4'
export const WATER_LIGHT = '#7dd3fc'

const FIXED: Record<string, string> = {
  k: '#111827', w: '#f8fafc', g: '#6b7280', s: '#f5c9a0', y: '#facc15',
  f: '#1f6b2a', l: '#2f8f3a', t: '#7c4a1e', m: '#8b8f98', n: '#f1f5f9', h: '#5b5f68', c: '#a3e3ff',
}

export const UNIT_SPRITES: Record<Kind, readonly string[]> = {
  trooper: [
    '...kkkk...',
    '..kddddk..',
    '..kssssk..',
    '...kssk...',
    '..koooookg',
    '.kooooookg',
    '.ksooooskg',
    '..kokkok..',
    '..kok.kok.',
    '..kk...kk.',
  ],
  breaker: [
    '..kkkk....',
    '.kddddk...',
    '.kssssk...',
    'gggggggggk',
    '..koook...',
    '.kooooook.',
    '.kooooook.',
    '..kokkok..',
    '..kok.kok.',
    '..kk...kk.',
  ],
  buggy: [
    '..........',
    '..........',
    '....kkk...',
    '...kccok..',
    '.koooooook',
    'kddddddddk',
    '.kkkkkkkk.',
    '.kgk..kgk.',
    '..k....k..',
    '..........',
  ],
  tank: [
    '..........',
    '....kkkk..',
    '...kooook.',
    'gggkoooook',
    '...kddddk.',
    '.koooooook',
    'kddddddddk',
    'kgkgkgkgkk',
    '.kkkkkkkk.',
    '..........',
  ],
  heavy: [
    '...kkkkk..',
    '..kooooook',
    'ggkooooook',
    'ggkddddddk',
    'kooooooook',
    'kddddddddk',
    'kddddddddk',
    'kgkgkgkgkk',
    'kgkgkgkgkk',
    '.kkkkkkkk.',
  ],
  mortar: [
    'g.........',
    '.g........',
    '..g.......',
    '...gkkk...',
    '...kooook.',
    '..kooooook',
    '.kddddddk.',
    'kgkgkgkgk.',
    '.kkkkkkk..',
    '..........',
  ],
  launcher: [
    '..........',
    '.kwwwwwk..',
    '.kyyyyyk..',
    '..kgggk...',
    'kooooookck',
    'kddddddddk',
    'kddddddddk',
    '.kgk..kgk.',
    '..k....k..',
    '..........',
  ],
  flak: [
    '.g..g.....',
    '..g..g....',
    '...g..g...',
    '...kkkkk..',
    '..kooooook',
    '.koooooook',
    'kddddddddk',
    'kgkgkgkgkk',
    '.kkkkkkkk.',
    '..........',
  ],
  copter: [
    'gggggggg..',
    '....k.....',
    '..kkkk....',
    '.kocck....',
    'kooooookkk',
    'koooookook',
    '.kddddk...',
    '..k..k....',
    '.kkkkkk...',
    '..........',
  ],
}

export const TERRAIN_SPRITES: Partial<Record<Terrain, readonly string[]>> = {
  forest: [
    '...l......',
    '..lll..l..',
    '.lllll.ll.',
    'llfllfllll',
    '.lfffl.lf.',
    '..ft...ff.',
    '..t..l.t..',
    '....lll...',
    '...lffll..',
    '....tt....',
  ],
  mountain: [
    '..........',
    '....n.....',
    '...nnm....',
    '...nmmm...',
    '..nmmhm.n.',
    '..mmmhmnmm',
    '.mmmhhmmmm',
    '.mmhhhhmhm',
    'mmhhhhhhhm',
    '..........',
  ],
  city: [
    '..........',
    '.kkkk.....',
    '.kook.....',
    '.kcck.kkkk',
    '.kook.kook',
    '.kcck.kcck',
    '.kook.kook',
    '.kcck.kcck',
    '.kkkk.kkkk',
    '..........',
  ],
  factory: [
    '.......kk.',
    '.......kk.',
    '.k..k..kk.',
    '.kk.kk.kk.',
    '.kooooook.',
    '.kocckcok.',
    '.kooooook.',
    '.kokkkook.',
    '.kokkkook.',
    '..........',
  ],
  airfield: [
    '..........',
    '..kkk.....',
    '..kck.....',
    '..kok.....',
    '..kok.....',
    'gggggggggg',
    'gwwgwwgwwg',
    'gggggggggg',
    '..........',
    '..........',
  ],
  hq: [
    '....kooo..',
    '....koo...',
    '....k.....',
    '..kkkkkk..',
    '.kocccok..',
    'kooooooook',
    'koccookcck',
    'koccookcck',
    'koookkoook',
    'kkkkkkkkkk',
  ],
}

export type Paint = { fill: string; d: string }[]
const painted = new Map<string, Paint>()

/** [rows] as one path per colour, in the sprite's own pixels; [own] and [dark] stand for `o` and `d`. */
export function paint(rows: readonly string[], own: string, dark: string): Paint {
  const key = `${rows.join('/')}|${own}|${dark}`
  const known = painted.get(key)
  if (known) return known
  const byColor = new Map<string, string>()
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const letter = row[x]!
      const fill = letter === 'o' ? own : letter === 'd' ? dark : FIXED[letter]
      if (!fill) continue
      byColor.set(fill, `${byColor.get(fill) ?? ''}M${x} ${y}h1v1h-1z`)
    }
  })
  const out = [...byColor].map(([fill, d]) => ({ fill, d }))
  painted.set(key, out)
  return out
}

export const sideColor = (holder: number | null | undefined) => (holder === 0 || holder === 1 ? SIDE[holder] : NEUTRAL)
export const sideDark = (holder: number | null | undefined) => (holder === 0 || holder === 1 ? SIDE_DARK[holder] : NEUTRAL_DARK)

/** A sign for each terrain, for the tile's card. */
export const TERRAIN_ICON: Record<Terrain, string> = {
  plain: '🌱', road: '🛣️', bridge: '🌉', forest: '🌲', mountain: '⛰️', river: '🏞️', sea: '🌊', city: '🏙️', factory: '🏭', airfield: '🛫', hq: '🏰',
}
