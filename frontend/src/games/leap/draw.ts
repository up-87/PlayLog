import { hash, stamp, write, textWidth } from '../retro/gfx'
import { TILE } from '../retro/platform'
import { HEALTH, ROWS, SCREEN_H, SCREEN_W, type Game } from './logic'

export type Look = 'meadow' | 'cave'

const SKY = {
  meadow: ['#7ec8f0', '#8fd2f2', '#a2dbf4', '#b6e4f6', '#cbecf7'],
  cave: ['#120e1e', '#161226', '#1a152c', '#1e1832', '#221b38'],
}
const GROUND = {
  meadow: { top: '#5cc83c', topDark: '#3a9a28', dirt: '#9a6232', dirtDark: '#7a4a24', pebble: '#b88a5a' },
  cave: { top: '#7a7a9a', topDark: '#5a5a7a', dirt: '#3e3a52', dirtDark: '#2e2a40', pebble: '#5a5672' },
}

// ---- Sprites: a letter a colour, a dot nothing ----

const SPROUT_COLORS = { g: '#5ad83c', d: '#2e8a22', b: '#f4d488', o: '#c89a4a', k: '#1a1a1a', w: '#ffffff', r: '#e85a5a', s: '#7a4a24' }
const SPROUT = {
  stand: [
    '...gg.gg....',
    '..gggdggg...',
    '...gdgdg....',
    '.....d......',
    '...bbbbb....',
    '..bbbbbbb...',
    '..bbkbbkb...',
    '..bbwbbwb...',
    '..rbbbbbr...',
    '..bbbbbbb...',
    '...bbbbb....',
    '...obbbo....',
    '....o.o.....',
    '...ss.ss....',
  ],
  run1: [
    '...gg.gg....',
    '..gggdggg...',
    '...gdgdg....',
    '.....d......',
    '...bbbbb....',
    '..bbbbbbb...',
    '..bbbkbbk...',
    '..bbbwbbw...',
    '..rbbbbbr...',
    '..bbbbbbb...',
    '...bbbbb....',
    '..obbbbo....',
    '..o....o....',
    '.ss.....ss..',
  ],
  run2: [
    '...gg.gg....',
    '..gggdggg...',
    '...gdgdg....',
    '.....d......',
    '...bbbbb....',
    '..bbbbbbb...',
    '..bbbkbbk...',
    '..bbbwbbw...',
    '..rbbbbbr...',
    '..bbbbbbb...',
    '...bbbbb....',
    '....obo.....',
    '....oo......',
    '...sss......',
  ],
  jump: [
    '..gg...gg...',
    '..gggdggg...',
    '...gdgdg....',
    '.....d......',
    '...bbbbb....',
    '..bbbbbbb...',
    '..bbbkbbk...',
    '..bbbwbbw...',
    'o.rbbbbbr.o.',
    '.obbbbbbbo..',
    '...bbbbb....',
    '...o...o....',
    '..ss...ss...',
    '............',
  ],
}

const BEETLE_COLORS = { r: '#d83a3a', d: '#8a1a1a', k: '#1a1a1a', w: '#ffffff', y: '#ffe066' }
const BEETLE = [[
  '....kkkk....',
  '..krrrrrrk..',
  '.krrdrrdrrk.',
  'kwkrrrdrrrrk',
  'kkkrrdrrdrrk',
  '.krrrrrrrrk.',
  '..kkkkkkkk..',
  '..k..k..k...',
], [
  '....kkkk....',
  '..krrrrrrk..',
  '.krrdrrdrrk.',
  'kwkrrrdrrrrk',
  'kkkrrdrrdrrk',
  '.krrrrrrrrk.',
  '..kkkkkkkk..',
  '...k..k..k..',
]]
const BEETLE_FLAT = ['..kkkkkkkk..', '.krrdrrdrrk.', 'kkkkkkkkkkkk']

const HOG_COLORS = { b: '#8a6a4a', d: '#5a4030', s: '#e8d8c0', k: '#1a1a1a', p: '#f0a0a0' }
const HOG = [[
  '..d.d.d.d.....',
  '.dbdbdbdbd....',
  'dbdbdbdbdbd...',
  'dbdbdbdbdbsss.',
  'dbdbdbdbdssks.',
  '.dbdbdbdbsssp.',
  '..ssssssss....',
  '..k..k..k.....',
], [
  '..d.d.d.d.....',
  '.dbdbdbdbd....',
  'dbdbdbdbdbd...',
  'dbdbdbdbdbsss.',
  'dbdbdbdbdssks.',
  '.dbdbdbdbsssp.',
  '..ssssssss....',
  '...k..k..k....',
]]

const BIRD_COLORS = { b: '#3a6ad8', l: '#7aa8ff', y: '#ffc83a', k: '#1a1a1a', w: '#ffffff' }
const BIRD = [[
  'l..........l',
  'bl........lb',
  '.bl.bbbb.lb.',
  '..bbbwkbbb..',
  '...bbbbbbyy.',
  '....bbbb....',
], [
  '............',
  '....bbbb....',
  '..lbbwkbbl..',
  '.lbbbbbbbyy.',
  'lb..bbbb..bl',
  'b..........b',
]]

const COIN = [
  ['..yyyy..', '.yywwyy.', 'yywyyyyy', 'yywyyyyy', 'yyyyyyyy', 'yyyyyyoy', '.yyyyoy.', '..yyyy..'],
  ['...yy...', '..yway..', '..ywyy..', '..ywyy..', '..yyyy..', '..yyoy..', '..yyoy..', '...yy...'],
  ['...yy...', '...yy...', '...yy...', '...yy...', '...yy...', '...yy...', '...yy...', '...yy...'],
]
const COIN_COLORS = { y: '#ffd23f', w: '#fff6c0', o: '#c8901c', a: '#ffe680' }
const HEART = ['.rr.rr.', 'rwrrrrr', 'rrrrrrr', '.rrrrr.', '..rrr..', '...r...']
const HEART_COLORS = { r: '#e83a4a', w: '#ffc0c8' }

function drawTile(context: CanvasRenderingContext2D, game: Game, look: Look, char: string, col: number, row: number, x: number, y: number, time: number) {
  const g = GROUND[look]
  const above = row > 0 ? game.tiles[row - 1]![col]! : '.'
  switch (char) {
    case '#': {
      context.fillStyle = g.dirt
      context.fillRect(x, y, TILE, TILE)
      context.fillStyle = g.dirtDark
      for (let i = 0; i < 3; i++) context.fillRect(x + Math.floor(hash(col * 31 + row * 7 + i) * 14), y + Math.floor(hash(col * 13 + row * 3 + i) * 14), 2, 2)
      context.fillStyle = g.pebble
      context.fillRect(x + Math.floor(hash(col + row * 99) * 13), y + 6 + Math.floor(hash(col * 5 + row) * 8), 2, 1)
      if (above !== '#') {
        context.fillStyle = g.top
        context.fillRect(x, y, TILE, 4)
        context.fillStyle = g.topDark
        context.fillRect(x, y + 4, TILE, 1)
        for (let i = 0; i < TILE; i += 3) context.fillRect(x + i, y + 4, 1, 1 + ((i + col) % 2))
        if (look === 'meadow' && hash(col * 3.3) > 0.7) {
          context.fillStyle = '#ffffff'
          context.fillRect(x + 6, y - 2, 1, 1)
          context.fillStyle = '#ffe066'
          context.fillRect(x + 6, y - 1, 1, 1)
        }
      }
      break
    }
    case 'B': {
      context.fillStyle = look === 'cave' ? '#4a3a5a' : '#c0602c'
      context.fillRect(x, y, TILE, TILE)
      context.fillStyle = look === 'cave' ? '#2a2036' : '#6a2a10'
      for (let r = 0; r < 4; r++) {
        context.fillRect(x, y + r * 4 + 3, TILE, 1)
        const shift = r % 2 ? 4 : 0
        context.fillRect(x + shift + 7, y + r * 4, 1, 3)
        if (shift) context.fillRect(x + shift - 4 + 15, y + r * 4, 1, 3)
      }
      context.fillStyle = look === 'cave' ? '#6a5a7a' : '#e08a4c'
      context.fillRect(x, y, TILE, 1)
      break
    }
    case '?':
    case '!': {
      const bright = Math.floor(time * 4) % 4 === 0
      context.fillStyle = '#1a1a1a'
      context.fillRect(x, y, TILE, TILE)
      context.fillStyle = bright ? '#ffe680' : '#ffc83a'
      context.fillRect(x + 1, y + 1, 14, 14)
      context.fillStyle = '#c8901c'
      context.fillRect(x + 1, y + 14, 14, 1)
      context.fillRect(x + 14, y + 1, 1, 14)
      context.fillStyle = '#1a1a1a'
      for (const [px, py] of [[2, 2], [13, 2], [2, 13], [13, 13]] as const) context.fillRect(x + px, y + py, 1, 1)
      if (char === '?') write(context, '?', x + 7, y + 5, '#8a4a10')
      else stamp(context, HEART, HEART_COLORS, x + 5, y + 5)
      break
    }
    case 'U': {
      context.fillStyle = '#1a1a1a'
      context.fillRect(x, y, TILE, TILE)
      context.fillStyle = '#9a7a5a'
      context.fillRect(x + 1, y + 1, 14, 14)
      context.fillStyle = '#7a5a3a'
      context.fillRect(x + 1, y + 14, 14, 1)
      break
    }
    case 'x': {
      const state = game.crumbles.get(row * game.w + col) ?? 0
      if (state < 0) break
      const dx = state > 0 ? Math.round(Math.sin(time * 60) * 1) : 0
      context.fillStyle = '#b89a6a'
      context.fillRect(x + dx, y, TILE, TILE)
      context.fillStyle = '#7a5a3a'
      context.fillRect(x + dx, y + 15, TILE, 1)
      context.fillRect(x + dx + 4, y + 2, 1, 6)
      context.fillRect(x + dx + 5, y + 7, 4, 1)
      context.fillRect(x + dx + 9, y + 7, 1, 6)
      context.fillRect(x + dx + 12, y + 3, 1, 4)
      context.fillStyle = '#d8c09a'
      context.fillRect(x + dx, y, TILE, 1)
      break
    }
    case '=': {
      context.fillStyle = '#8a5a2a'
      context.fillRect(x, y, TILE, 5)
      context.fillStyle = '#c08a4a'
      context.fillRect(x, y, TILE, 1)
      context.fillStyle = '#5a3a1a'
      context.fillRect(x, y + 5, TILE, 1)
      context.fillRect(x + 7, y + 1, 1, 4)
      break
    }
    case '^': {
      for (let i = 0; i < 4; i++) {
        const sx = x + i * 4
        context.fillStyle = '#c8c8d8'
        context.fillRect(sx + 1, y + 9, 2, 7)
        context.fillRect(sx + 1, y + 7, 1, 2)
        context.fillStyle = '#ffffff'
        context.fillRect(sx + 1, y + 6, 1, 1)
        context.fillStyle = '#8a8aa0'
        context.fillRect(sx + 3, y + 10, 1, 6)
      }
      break
    }
    case 'o': {
      const frame = [0, 1, 2, 1][Math.floor(time * 6 + col * 0.7) % 4]!
      stamp(context, COIN[frame]!, COIN_COLORS, x + 4, y + 4, frame === 1 && Math.floor(time * 3) % 2 === 1)
      break
    }
    case 'S': {
      context.fillStyle = '#5a5a6a'
      context.fillRect(x + 2, y + 13, 12, 3)
      context.fillStyle = '#c8c8d8'
      for (let i = 0; i < 3; i++) context.fillRect(x + 4 + (i % 2) * 2, y + 9 + i * 1.3, 6, 1)
      context.fillStyle = '#e83a4a'
      context.fillRect(x + 1, y + 7, 14, 3)
      context.fillStyle = '#ff8a8a'
      context.fillRect(x + 1, y + 7, 14, 1)
      break
    }
    case 'C': {
      const reached = game.checkpoint?.col === col
      context.fillStyle = '#5a5a6a'
      context.fillRect(x + 7, y - 16, 2, 32)
      context.fillStyle = reached ? '#5ad83c' : '#8a8a9a'
      const wave = reached ? Math.round(Math.sin(time * 6)) : 0
      context.fillRect(x + 9, y - (reached ? 16 : 2), 6, 4 + wave)
      context.fillRect(x + 9, y - (reached ? 12 : 2), 4, 2)
      break
    }
    case 'G': {
      context.fillStyle = '#e8e8f0'
      context.fillRect(x + 7, y - 48, 2, 64)
      context.fillStyle = '#ffd23f'
      context.fillRect(x + 6, y - 51, 4, 4)
      const wave = Math.round(Math.sin(time * 5) * 1.5)
      context.fillStyle = '#e83a4a'
      context.fillRect(x + 9, y - 46, 10, 6 + wave)
      context.fillRect(x + 9, y - 40 + wave, 6, 2)
      context.fillStyle = '#ffffff'
      context.fillRect(x + 12, y - 44, 3, 2)
      context.fillStyle = '#5a5a6a'
      context.fillRect(x + 4, y + 12, 8, 4)
      break
    }
  }
}

function backdrop(context: CanvasRenderingContext2D, look: Look, camera: number, time: number) {
  const bands = SKY[look]
  const h = Math.ceil(SCREEN_H / bands.length)
  bands.forEach((color, i) => {
    context.fillStyle = color
    context.fillRect(0, i * h, SCREEN_W, h)
  })
  if (look === 'meadow') {
    // Clouds far off, hills nearer: each moves slower than the ground.
    context.fillStyle = '#ffffff'
    for (let i = 0; i < 6; i++) {
      const cx = ((i * 97 - camera * 0.15 + time * 4) % (SCREEN_W + 80) + SCREEN_W + 80) % (SCREEN_W + 80) - 40
      const cy = 18 + (i % 3) * 16
      context.fillRect(cx, cy, 28, 6)
      context.fillRect(cx + 5, cy - 4, 14, 4)
      context.fillRect(cx + 16, cy - 2, 8, 2)
    }
    context.fillStyle = '#8ad08a'
    for (let x = 0; x < SCREEN_W; x++) {
      const wx = x + camera * 0.35
      const top = 112 + Math.round(Math.sin(wx / 37) * 10 + Math.sin(wx / 15) * 4)
      context.fillRect(x, top, 1, SCREEN_H - top)
    }
    context.fillStyle = '#6ab86a'
    for (let x = 0; x < SCREEN_W; x++) {
      const wx = x + camera * 0.55
      const top = 136 + Math.round(Math.sin(wx / 23 + 1) * 8)
      context.fillRect(x, top, 1, SCREEN_H - top)
    }
  } else {
    // Stalactites far off and crystals that glow.
    for (let i = 0; i < 14; i++) {
      const x = ((i * 53 - camera * 0.3) % (SCREEN_W + 40) + SCREEN_W + 40) % (SCREEN_W + 40) - 20
      const len = 10 + Math.floor(hash(i) * 30)
      context.fillStyle = '#2a2240'
      for (let k = 0; k < len; k++) context.fillRect(x + Math.floor(k / 4), k + 16, Math.max(1, 6 - Math.floor(k / 3)), 1)
    }
    for (let i = 0; i < 9; i++) {
      const x = ((i * 71 - camera * 0.5) % (SCREEN_W + 40) + SCREEN_W + 40) % (SCREEN_W + 40) - 20
      const y = 60 + Math.floor(hash(i + 50) * 80)
      const glow = 0.5 + Math.sin(time * 2 + i) * 0.5
      context.fillStyle = `rgba(120,220,255,${0.15 + glow * 0.25})`
      context.fillRect(x - 3, y - 3, 9, 9)
      context.fillStyle = i % 2 ? '#7ae0ff' : '#c07aff'
      context.fillRect(x, y, 3, 3)
      context.fillRect(x + 1, y - 2, 1, 2)
    }
  }
}

export function paint(context: CanvasRenderingContext2D, game: Game, look: Look, time: number) {
  const cam = Math.round(game.camera)
  backdrop(context, look, cam, time)
  const first = Math.max(0, Math.floor(cam / TILE) - 1)
  const last = Math.min(game.w - 1, Math.ceil((cam + SCREEN_W) / TILE) + 1)
  for (let row = 0; row < ROWS; row++) {
    for (let col = first; col <= last; col++) {
      const char = game.tiles[row]![col]!
      if (char !== '.') drawTile(context, game, look, char, col, row, col * TILE - cam, row * TILE, time)
    }
  }
  // Moving platforms: stone slabs two tiles wide.
  for (const m of game.movers) {
    const x = Math.round(m.x - cam)
    const y = Math.round(m.y)
    context.fillStyle = '#1a1a1a'
    context.fillRect(x, y, 32, 7)
    context.fillStyle = m.vertical ? '#5a9ad8' : '#d8a03a'
    context.fillRect(x + 1, y + 1, 30, 5)
    context.fillStyle = '#ffffff'
    context.fillRect(x + 1, y + 1, 30, 1)
    context.fillStyle = '#1a1a1a'
    for (let i = 6; i < 30; i += 8) context.fillRect(x + i, y + 3, 2, 2)
  }
  // Enemies.
  for (const enemy of game.enemies) {
    const b = enemy.body
    const x = Math.round(b.x - cam)
    if (x < -20 || x > SCREEN_W + 20) continue
    const frame = Math.floor(time * 6) % 2
    if (!enemy.alive) {
      if (enemy.kind === 'beetle' && enemy.squashed > 0 && enemy.squashed < 0.6) stamp(context, BEETLE_FLAT, BEETLE_COLORS, x - 6, Math.round(b.y) - 3)
      if (enemy.kind === 'bird' && enemy.squashed > 0 && enemy.squashed < 0.6) stamp(context, BIRD[0]!, BIRD_COLORS, x - 6, Math.round(b.y - 8 + enemy.squashed * 60))
      continue
    }
    if (enemy.kind === 'beetle') stamp(context, BEETLE[frame]!, BEETLE_COLORS, x - 6, Math.round(b.y) - 8, enemy.dir > 0)
    else if (enemy.kind === 'hedgehog') stamp(context, HOG[frame]!, HOG_COLORS, x - 7, Math.round(b.y) - 8, enemy.dir > 0)
    else stamp(context, BIRD[Math.floor(time * 8) % 2]!, BIRD_COLORS, x - 6, Math.round(b.y) - 8, enemy.dir > 0)
  }
  // The sprout, blinking while it cannot be hurt.
  const p = game.player
  if (!(p.hurt > 0 && Math.floor(time * 16) % 2 === 0) || game.phase === 'dying') {
    const moving = Math.abs(p.vx) > 10
    const rows = game.phase === 'dying' ? SPROUT.jump : !p.ground ? SPROUT.jump : moving ? (Math.floor(time * 10) % 2 ? SPROUT.run1 : SPROUT.run2) : SPROUT.stand
    stamp(context, rows, SPROUT_COLORS, Math.round(p.x - cam) - 6, Math.round(p.y) - 14, p.facing < 0)
  }
  // What pops up: coins, hearts, dust, points.
  for (const pop of game.pops) {
    const x = Math.round(pop.x - cam)
    const y = Math.round(pop.y - pop.t * 30)
    if (pop.kind === 'coin') stamp(context, COIN[Math.floor(pop.t * 12) % 3]!, COIN_COLORS, x - 4, y - 4)
    else if (pop.kind === 'heart') stamp(context, HEART, HEART_COLORS, x - 3, y - 3)
    else if (pop.kind === 'points') write(context, String(pop.value), x - textWidth(String(pop.value)) / 2, y, '#ffffff', '#1a1a1a')
    else if (pop.kind === 'star') {
      context.fillStyle = '#ffe066'
      for (let i = 0; i < 6; i++) context.fillRect(x + Math.cos(i) * pop.t * 30, y + Math.sin(i) * pop.t * 30, 2, 2)
    } else {
      context.fillStyle = '#b89a6a'
      for (let i = 0; i < 6; i++) context.fillRect(x - 6 + i * 2, pop.y + pop.t * 40 + (i % 3) * 3, 2, 2)
    }
  }
  hud(context, game)
}

function hud(context: CanvasRenderingContext2D, game: Game) {
  context.fillStyle = 'rgba(0,0,0,0.45)'
  context.fillRect(0, 0, SCREEN_W, 11)
  write(context, String(game.score).padStart(6, '0'), 4, 3, '#ffffff')
  stamp(context, COIN[0]!, COIN_COLORS, 34, 2)
  write(context, `x${game.coins}`, 44, 3, '#ffe066')
  for (let i = 0; i < Math.max(game.player.health, 0); i++) stamp(context, HEART, HEART_COLORS, 76 + i * 8, 3)
  for (let i = game.player.health; i < HEALTH[game.difficulty]; i++) stamp(context, HEART, { r: '#5a3a3a', w: '#5a3a3a' }, 76 + i * 8, 3)
  if (!game.trial) {
    write(context, `LIVES ${game.lives}`, SCREEN_W - 92, 3, '#a8ffa8')
    const clock = String(Math.ceil(game.clock))
    write(context, clock, SCREEN_W - 4 - textWidth(clock), 3, game.clock < 30 ? '#ff6a6a' : '#ffffff')
  } else write(context, 'TRY OUT', SCREEN_W - 32, 3, '#a8e8ff')
}

/** A small map of a level for the editor and the list: a pixel a tile. */
export function overview(context: CanvasRenderingContext2D, rows: readonly string[], scale = 1) {
  const colors: Record<string, string> = {
    '#': '#7a4a24', B: '#c0602c', '=': '#c08a4a', '?': '#ffc83a', '!': '#ff8a8a', U: '#9a7a5a', x: '#b89a6a', '^': '#c8c8d8',
    o: '#ffd23f', S: '#e83a4a', C: '#5ad83c', G: '#ffffff', P: '#5ad8ff', e: '#d83a3a', h: '#8a6a4a', b: '#3a6ad8', M: '#d8a03a', V: '#5a9ad8',
  }
  context.fillStyle = '#7ec8f0'
  context.fillRect(0, 0, context.canvas.width, context.canvas.height)
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      const color = colors[row[c]!]
      if (!color) continue
      context.fillStyle = color
      context.fillRect(c * scale, r * scale, scale, scale)
    }
  })
}
