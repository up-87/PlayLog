import { sprite } from '../pixels'
import { COLS, enemyAt, onPath, pointAt, rangeOf, ROWS, RULES, towerAt, type EnemyKind, type Game, type Tile, type TowerKind } from './logic'

/** Pixels a tile. */
export const T = 16
export const W = COLS * T
export const H = ROWS * T

export const TOWER_COLORS: Record<TowerKind, string> = { blaster: '#ffd23f', cannon: '#ff6a3d', throttle: '#5ad1ff', sniper: '#c38bff' }
const ENEMY_SPRITES: Record<EnemyKind, { rows: string[]; colors: Record<string, string> }> = {
  ping: { rows: ['.oo.', 'oaao', 'oaao', '.oo.'], colors: { o: '#7dff9b', a: '#0b3d1c' } },
  worm: { rows: ['..ooo..', '.oaoao.', 'ooooooo', 'o.o.o.o', '.o...o.'], colors: { o: '#ff4fa3', a: '#14120c' } },
  trojan: { rows: ['..ooooo..', '.oaaaaao.', 'oaoooooao', 'oaobbboao', 'oaoooooao', '.oaaaaao.', '..o...o..'], colors: { o: '#c9a26b', a: '#6b4a24', b: '#ff3b3b' } },
  swarm: { rows: ['.o.', 'ooo', '.o.'], colors: { o: '#ff9f1c' } },
  rootkit: { rows: ['...oooo...', '..oaooao..', '.oooooooo.', 'oooaooaooo', 'oaoaaaaoao', 'oooooooooo', '.o.o..o.o.', 'o..o..o..o'], colors: { o: '#ff3b3b', a: '#fff4c2' } },
}
const ENEMY_COLORS: Record<EnemyKind, string> = { ping: '#7dff9b', worm: '#ff4fa3', trojan: '#c9a26b', swarm: '#ff9f1c', rootkit: '#ff3b3b' }

/** A number from a tile, the same each time: where the board's traces run. */
const hash = (x: number, y: number, salt = 0) => {
  const n = Math.sin(x * 127.1 + y * 311.7 + salt * 74.7) * 43758.5453
  return n - Math.floor(n)
}

function disc(context: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  context.fillStyle = color
  context.beginPath()
  context.arc(x, y, r, 0, Math.PI * 2)
  context.fill()
}

/** The joins of a tile on the wires: which neighbours it runs to. */
function joins(paths: readonly Tile[][], x: number, y: number) {
  const out = new Set<string>()
  for (const path of paths) {
    path.forEach((tile, n) => {
      if (tile.x !== x || tile.y !== y) return
      for (const other of [path[n - 1], path[n + 1]]) if (other) out.add(`${other.x - x},${other.y - y}`)
      // A wire's ends reach out past the board's edge (the way in) or into the server.
      if (n === 0) {
        if (x === 0) out.add('-1,0')
        else if (y === 0) out.add('0,-1')
        else if (y === ROWS - 1) out.add('0,1')
      }
    })
  }
  return out
}

/** The board drawn once: a circuit board, pads to build on, and the wires as conduits. */
function drawBoard(game: Game): HTMLCanvasElement {
  const art = document.createElement('canvas')
  art.width = W
  art.height = H
  const context = art.getContext('2d')!
  context.fillStyle = '#071510'
  context.fillRect(0, 0, W, H)
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      if (onPath(game, x, y)) continue
      const left = x * T
      const top = y * T
      // Traces between the pads, here and there, and a via.
      context.fillStyle = '#0f3324'
      if (hash(x, y) < 0.45) context.fillRect(left, top + 7 + Math.floor(hash(x, y, 1) * 3) - 1, T, 1)
      if (hash(x, y, 2) < 0.35) context.fillRect(left + 7 + Math.floor(hash(x, y, 3) * 3) - 1, top, 1, T)
      // The pad: a square a defence stands on.
      context.fillStyle = '#0b2219'
      context.fillRect(left + 2, top + 2, T - 4, T - 4)
      context.fillStyle = '#16402e'
      context.fillRect(left + 2, top + 2, T - 4, 1)
      context.fillRect(left + 2, top + 2, 1, T - 4)
      context.fillStyle = '#04100b'
      context.fillRect(left + 2, top + T - 3, T - 4, 1)
      context.fillRect(left + T - 3, top + 2, 1, T - 4)
      if (hash(x, y, 4) < 0.2) {
        context.fillStyle = '#1f6b47'
        context.fillRect(left + (hash(x, y, 5) < 0.5 ? 4 : 10), top + (hash(x, y, 6) < 0.5 ? 4 : 10), 2, 2)
      }
    }
  }
  // The conduits: a lit rim, a dark channel, a faint line down the middle.
  const layers: [number, string][] = [[1, '#1d6e52'], [3, '#0a121c'], [7, '#13263a']]
  for (const [inset, color] of layers) {
    context.fillStyle = color
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!onPath(game, x, y)) continue
        const left = x * T
        const top = y * T
        context.fillRect(left + inset, top + inset, T - inset * 2, T - inset * 2)
        for (const join of joins(game.paths, x, y)) {
          const [dx, dy] = join.split(',').map(Number) as [number, number]
          if (dx) context.fillRect(dx < 0 ? left : left + T - inset, top + inset, inset, T - inset * 2)
          if (dy) context.fillRect(left + inset, dy < 0 ? top : top + T - inset, T - inset * 2, inset)
        }
      }
    }
  }
  return art
}

export function createRenderer(game: Game) {
  const board = drawBoard(game)
  const rules = RULES[game.level]
  const server = game.path.at(-1)!
  let clock = 0
  let shake = 0

  function drawServer(context: CanvasRenderingContext2D) {
    const left = server.x * T
    const top = server.y * T
    const share = game.integrity / rules.integrity
    const health = share > 0.5 ? '#40ff7a' : share > 0.25 ? '#ffd23f' : '#ff4040'
    // A shield round it, flickering when low.
    context.globalAlpha = share > 0.25 || Math.sin(clock * 20) > 0 ? 0.25 + 0.1 * Math.sin(clock * 3) : 0.05
    disc(context, left + T / 2, top + T / 2, T * 0.85, health)
    context.globalAlpha = 1
    context.fillStyle = '#05070c'
    context.fillRect(left + 1, top - 2, T - 2, T + 4)
    context.fillStyle = '#9aa3b8'
    context.fillRect(left + 2, top - 1, T - 4, T + 2)
    context.fillStyle = '#4a5268'
    for (let n = 0; n < 4; n++) {
      context.fillRect(left + 3, top + n * 4, T - 6, 3)
      // Each drive's lights: the integrity left, blinking as it works.
      const on = n < Math.ceil(share * 4)
      context.fillStyle = on ? (Math.sin(clock * 9 + n * 1.7) > -0.6 ? health : '#1a1a1a') : '#2a0a0a'
      context.fillRect(left + T - 6, top + n * 4 + 1, 2, 1)
      context.fillStyle = on ? '#3fd0ff' : '#222'
      context.fillRect(left + 4, top + n * 4 + 1, 1, 1)
      context.fillStyle = '#4a5268'
    }
  }

  function drawGates(context: CanvasRenderingContext2D) {
    const seen = new Set<string>()
    for (const path of game.paths) {
      const start = path[0]!
      const name = `${start.x},${start.y}`
      if (seen.has(name)) continue
      seen.add(name)
      const glow = 0.5 + 0.5 * Math.sin(clock * 5)
      context.fillStyle = `rgba(255, 64, 64, ${0.5 + glow * 0.5})`
      if (start.x === 0) for (let n = 0; n < 4; n++) context.fillRect(0, start.y * T + 2 + n * 3, 2, 2)
      else if (start.y === 0) for (let n = 0; n < 4; n++) context.fillRect(start.x * T + 2 + n * 3, 0, 2, 2)
      else for (let n = 0; n < 4; n++) context.fillRect(start.x * T + 2 + n * 3, H - 2, 2, 2)
    }
  }

  /** Data running down the wires towards the server. */
  function drawFlow(context: CanvasRenderingContext2D) {
    context.fillStyle = 'rgba(63, 208, 255, 0.55)'
    for (const path of game.paths) {
      for (let k = (clock * 1.6) % 1; k < path.length - 1; k += 1) {
        const at = pointAt(path, k)
        context.fillRect(Math.round(at.x * T) - 1, Math.round(at.y * T), 2, 1)
      }
    }
  }

  function drawTowers(context: CanvasRenderingContext2D) {
    for (const tower of game.towers) {
      const left = tower.x * T
      const top = tower.y * T
      const cx = left + T / 2
      const cy = top + T / 2
      const color = TOWER_COLORS[tower.kind]
      // A plate, bevelled.
      context.fillStyle = '#05070c'
      context.fillRect(left + 1, top + 1, T - 2, T - 2)
      context.fillStyle = '#262c3c'
      context.fillRect(left + 2, top + 2, T - 4, T - 4)
      context.fillStyle = '#434c66'
      context.fillRect(left + 2, top + 2, T - 4, 1)
      context.fillRect(left + 2, top + 2, 1, T - 4)
      context.fillStyle = '#12151e'
      context.fillRect(left + 2, top + T - 3, T - 4, 1)
      context.fillRect(left + T - 3, top + 2, 1, T - 4)
      const aim = tower.aim ?? -Math.PI / 2
      const barrel = (length: number, width: number, shade: string) => {
        context.strokeStyle = shade
        context.lineWidth = width
        context.lineCap = 'butt'
        context.beginPath()
        context.moveTo(cx, cy)
        context.lineTo(cx + Math.cos(aim) * length, cy + Math.sin(aim) * length)
        context.stroke()
        context.lineWidth = 1
      }
      const r = 3.5 + tower.level * 0.5
      if (tower.kind === 'throttle') {
        // A dish sending out slowing waves.
        const beat = (clock * 1.5 + tower.id * 0.3) % 1
        context.strokeStyle = `rgba(90, 209, 255, ${0.8 - beat * 0.8})`
        context.beginPath()
        context.arc(cx, cy, 3 + beat * 4, 0, Math.PI * 2)
        context.stroke()
        disc(context, cx, cy, r, '#0d3b52')
        disc(context, cx, cy, r - 1, color)
        disc(context, cx, cy, 1.2, '#fffdf4')
      } else {
        if (tower.kind === 'blaster') {
          const side = { x: -Math.sin(aim) * 1.5, y: Math.cos(aim) * 1.5 }
          for (const sign of [-1, 1]) {
            context.strokeStyle = '#d9dce6'
            context.beginPath()
            context.moveTo(cx + side.x * sign, cy + side.y * sign)
            context.lineTo(cx + side.x * sign + Math.cos(aim) * 6.5, cy + side.y * sign + Math.sin(aim) * 6.5)
            context.stroke()
          }
        } else if (tower.kind === 'cannon') barrel(6, 3.2, '#d9dce6')
        else barrel(8.5, 1.4, '#e8e2ff')
        disc(context, cx + 0.5, cy + 1, r, 'rgba(0,0,0,0.5)')
        disc(context, cx, cy, r, color)
        disc(context, cx - 1, cy - 1, r * 0.45, 'rgba(255,255,255,0.55)')
      }
      // Its level as pips.
      context.fillStyle = '#fffdf4'
      for (let n = 0; n <= tower.level; n++) context.fillRect(left + 3 + n * 3, top + T - 4, 2, 1)
    }
  }

  function drawEnemies(context: CanvasRenderingContext2D) {
    for (const enemy of game.enemies) {
      const at = enemyAt(game, enemy)
      const art = ENEMY_SPRITES[enemy.kind]
      const width = art.rows[0]!.length
      const height = art.rows.length
      const left = Math.round(at.x * T - width / 2)
      const top = Math.round(at.y * T - height / 2 + Math.sin(clock * 9 + enemy.id) * 0.6)
      // A dark outline, then the packet; pale blue while slowed.
      const outline = Object.fromEntries(Object.keys(art.colors).map(key => [key, '#020406']))
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) sprite(context, art.rows, left + dx, top + dy, outline)
      sprite(context, art.rows, left, top, enemy.slowFor > 0 ? { ...art.colors, o: '#9fe8ff' } : art.colors)
      if (enemy.hp < enemy.maxHp) {
        const barWidth = Math.max(8, width)
        const barLeft = Math.round(at.x * T - barWidth / 2)
        context.fillStyle = '#020406'
        context.fillRect(barLeft - 1, top - 4, barWidth + 2, 3)
        context.fillStyle = '#5a1010'
        context.fillRect(barLeft, top - 3, barWidth, 1)
        context.fillStyle = enemy.hp / enemy.maxHp > 0.4 ? '#4f4' : '#ffd23f'
        context.fillRect(barLeft, top - 3, Math.max(1, Math.round((barWidth * enemy.hp) / enemy.maxHp)), 1)
      }
    }
  }

  function drawFlashes(context: CanvasRenderingContext2D) {
    for (const flash of game.flashes) {
      const done = 1 - flash.left / flash.total
      const x = flash.x * T
      const y = flash.y * T
      if (flash.kind === 'beam') {
        const tx = flash.tx! * T
        const ty = flash.ty! * T
        const color = TOWER_COLORS[flash.tower!]
        if (flash.tower === 'sniper') {
          // A laser, its white core fading first.
          context.globalAlpha = 1 - done
          context.strokeStyle = color
          context.lineWidth = 3
          context.beginPath()
          context.moveTo(x, y)
          context.lineTo(tx, ty)
          context.stroke()
          context.strokeStyle = '#ffffff'
          context.lineWidth = 1
          context.stroke()
          context.globalAlpha = 1
          disc(context, tx, ty, 3 * (1 - done) + 1, '#ffffff')
        } else if (flash.tower === 'cannon') {
          // A shell in an arc.
          const px = x + (tx - x) * done
          const py = y + (ty - y) * done - Math.sin(done * Math.PI) * 7
          disc(context, px + 1, py + 1, 2, 'rgba(0,0,0,0.5)')
          disc(context, px, py, 2, '#ffe0b0')
        } else {
          // Bolts with a short trail.
          const head = Math.min(1, done * 1.4)
          const tail = Math.max(0, head - 0.35)
          context.strokeStyle = color
          context.lineWidth = 2
          context.beginPath()
          context.moveTo(x + (tx - x) * tail, y + (ty - y) * tail)
          context.lineTo(x + (tx - x) * head, y + (ty - y) * head)
          context.stroke()
          context.lineWidth = 1
        }
      } else if (flash.kind === 'blast') {
        const radius = flash.radius! * T * (0.3 + done * 0.7)
        context.globalAlpha = (1 - done) * 0.7
        disc(context, x, y, radius, '#ff8c3c')
        disc(context, x, y, radius * 0.55, '#fff1a8')
        context.globalAlpha = 1 - done
        context.strokeStyle = '#ffd23f'
        context.beginPath()
        context.arc(x, y, radius + 1, 0, Math.PI * 2)
        context.stroke()
        context.globalAlpha = 1
      } else if (flash.kind === 'pulse') {
        context.strokeStyle = `rgba(90, 209, 255, ${0.45 * (1 - done)})`
        context.beginPath()
        context.arc(x, y, flash.radius! * T * done, 0, Math.PI * 2)
        context.stroke()
      } else if (flash.kind === 'pop') {
        const color = ENEMY_COLORS[flash.enemy ?? 'ping']
        for (let n = 0; n < 8; n++) {
          const angle = (n / 8) * Math.PI * 2 + flash.x
          const spread = 2 + done * 10
          context.fillStyle = n % 2 ? color : '#fffdf4'
          context.fillRect(Math.round(x + Math.cos(angle) * spread), Math.round(y + Math.sin(angle) * spread + done * done * 4), done < 0.6 ? 2 : 1, done < 0.6 ? 2 : 1)
        }
      } else {
        // A leak: the server takes a hit.
        shake = Math.max(shake, 0.25)
        context.strokeStyle = `rgba(255, 64, 64, ${1 - done})`
        context.lineWidth = 2
        context.beginPath()
        context.arc(x, y, 4 + done * 12, 0, Math.PI * 2)
        context.stroke()
        context.lineWidth = 1
      }
    }
  }

  function drawChoice(context: CanvasRenderingContext2D, chosen: Tile | undefined) {
    if (!chosen) return
    const left = chosen.x * T
    const top = chosen.y * T
    const tower = towerAt(game, chosen.x, chosen.y)
    if (tower) {
      context.fillStyle = 'rgba(255, 210, 63, 0.08)'
      context.beginPath()
      context.arc(left + T / 2, top + T / 2, rangeOf(tower.kind, tower.level) * T, 0, Math.PI * 2)
      context.fill()
      context.setLineDash([3, 2])
      context.strokeStyle = 'rgba(255, 210, 63, 0.75)'
      context.stroke()
      context.setLineDash([])
    }
    // Corner brackets, breathing.
    const out = Math.round(Math.sin(clock * 6))
    context.fillStyle = '#ffd23f'
    for (const [cx, cy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
      const x = left + cx * (T - 4) + (cx ? out : -out)
      const y = top + cy * (T - 4) + (cy ? out : -out)
      context.fillRect(x + (cx ? 1 : 0), y + (cy ? 3 : 0), 3, 1)
      context.fillRect(x + (cx ? 3 : 0), y + (cy ? 1 : 0), 1, 3)
    }
  }

  function paint(context: CanvasRenderingContext2D, dt: number, chosen?: Tile) {
    clock += dt
    shake = Math.max(0, shake - dt)
    context.save()
    if (shake > 0) context.translate(Math.round(Math.sin(clock * 70) * 2 * shake * 4) / 2, 0)
    context.drawImage(board, 0, 0)
    drawFlow(context)
    drawGates(context)
    drawChoice(context, chosen)
    drawServer(context)
    drawTowers(context)
    drawEnemies(context)
    drawFlashes(context)
    context.restore()
    if (game.over) {
      context.fillStyle = game.over === 'WON' ? 'rgba(10, 40, 20, 0.55)' : 'rgba(40, 0, 0, 0.6)'
      context.fillRect(0, 0, W, H)
    }
  }

  return { paint }
}
