/**
 * The battle commands' icons, painted a pixel at a time (16 × 16), as data URLs for the menus.
 * Letters stand for colours; `.` is empty.
 */

const COLORS: Record<string, string> = {
  o: '#1a120a', // outline
  s: '#d8dce4', // steel
  S: '#8a92a0', // steel shadow
  w: '#fff6dc', // shine
  g: '#e8b850', // gold
  G: '#a8742a', // gold shadow
  b: '#7a4a2a', // leather
  B: '#4a2c18', // leather shadow
  v: '#c8a0ff', // gale violet
  V: '#7a52c0',
  r: '#ff6a3a', // flame
  R: '#b8341a',
  t: '#6ad0f0', // tide
  T: '#2a7aa8',
  e: '#b8b0a0', // stone
  E: '#6a6458',
}

const ICONS = {
  attack: [
    '............oo..',
    '...........owso.',
    '..........owsSo.',
    '.........owsSo..',
    '........owsSo...',
    '.......owsSo....',
    '......owsSo.....',
    '..oo.owsSo......',
    '..ogoosSo.......',
    '...oggoo........',
    '....oGgo........',
    '...obogGo.......',
    '..obBo.oGo......',
    '.obBo...oo......',
    '.oBo............',
    '..o.............',
  ],
  arts: [
    '.......oo.......',
    '......ogwo......',
    '......oggo......',
    '.....oggggo.....',
    'ooooogwgggGooooo',
    'oggggggggggggGGo',
    '.oGggggwggggGGo.',
    '..ooGggggggGoo..',
    '....oGggggGo....',
    '...oGggooggGo...',
    '...oggo..oggo...',
    '..oGgo....oGGo..',
    '..oGo......oGo..',
    '..oo........oo..',
    '................',
    '................',
  ],
  wisps: [
    '.......oo.......',
    '......ovvo......',
    '.....ovwvVo.....',
    '....ovwvvVVo....',
    '...ovvvvvvVVo...',
    '..otvvvvvvVVro..',
    '.ottTvvvvVVrrRo.',
    'otttTTvvVVrrrRRo',
    '.otttTTeeRrrRRo.',
    '..ottTeeeERrRo..',
    '...otTeeeEERo...',
    '....oeeeeEEo....',
    '.....oeeEEo.....',
    '......oeEo......',
    '.......oo.......',
    '................',
  ],
  summon: [
    '.......oo.......',
    '...o...og...o...',
    '....o..og..o....',
    '.....oogggo.....',
    '....ogggwggo....',
    '...ogggwwgggo...',
    'oooggggwgggGgooo',
    '.gggggggggggGGg.',
    'oooggggggggGgooo',
    '...ogGgggggGo...',
    '....oGGgggGo....',
    '.....ooGGoo.....',
    '....o..og..o....',
    '...o...og...o...',
    '.......oo.......',
    '................',
  ],
  items: [
    '................',
    '.....oooooo.....',
    '....obbggbbo....',
    '.....oogGoo.....',
    '....obbbbbbo....',
    '...obbwbbbbBo...',
    '..obbwbbbbbbBo..',
    '..obwbbbbbbbBo..',
    '.obbbbbggbbbbBo.',
    '.obbbbgGGgbbbBo.',
    '.obbbbbggbbbbBo.',
    '.obbbbbbbbbbBBo.',
    '..obbbbbbbbBBo..',
    '...oBBBBBBBBo...',
    '....oooooooo....',
    '................',
  ],
  defend: [
    '..oooooooooooo..',
    '.ossssssssssSSo.',
    '.oswsssggsssSSo.',
    '.oswssgGGgssSSo.',
    '.osssggGGggsSSo.',
    '.ossgggGGgggSSo.',
    '.ossssgGGgssSSo.',
    '.ossssgGGgssSSo.',
    '..ossssggsssSo..',
    '..osssssssssSo..',
    '...ossssssssSo..',
    '...osssssssSo...',
    '....ossssssSo...',
    '.....osssSSo....',
    '......ossSo.....',
    '.......oo.......',
  ],
  flee: [
    '................',
    '......oooo......',
    '.....obbbbo.....',
    '.....obbbbo.....',
    '.....obbbbo..oo.',
    '.....obbbbo.owo.',
    '.....obbbbooowo.',
    '.....obbbbbbbwo.',
    '....obbbbbbbbbo.',
    '...obbbbbbbbbbo.',
    '..obbbbbbbbbbBo.',
    '..oBBBBBBBBBBBo.',
    '..ooooooooooooo.',
    '..oEoEoEoEoEoEo.',
    '...o.o.o.o.o.o..',
    '................',
  ],
} as const

export type IconId = keyof typeof ICONS

const urls = new Map<IconId, string>()

/** An icon as a data URL (empty outside the browser). */
export function iconUrl(id: IconId): string {
  if (typeof document === 'undefined') return ''
  let url = urls.get(id)
  if (!url) {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 16
    const c = canvas.getContext('2d')!
    ICONS[id].forEach((row, y) => [...row].forEach((ch, x) => {
      const color = COLORS[ch]
      if (!color) return
      c.fillStyle = color
      c.fillRect(x, y, 1, 1)
    }))
    url = canvas.toDataURL()
    urls.set(id, url)
  }
  return url
}
