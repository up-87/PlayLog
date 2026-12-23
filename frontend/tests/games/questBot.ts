import {
  center, damageFoe, has, HERO_HALF, npcsHere, roomAtSpot, solidTile, step, TILE, tileAt, VEC,
  type Controls, type Dir, type Game, type Spot,
} from '@/games/quest/engine'

const NONE: Controls = { dx: 0, dy: 0, attack: false, item: false, next: false, up: false, down: false }

/**
 * A player for the tests: it walks the hero about with the same controls a person has (a step
 * of the game at a time), finds its way round walls and pits, opens doors, pushes blocks, uses
 * the things it carries, and says where it got stuck if it does. With [peace], foes fall as they
 * appear and the hero takes no harm: the walk is about getting through, not about fighting.
 */
export class Bot {
  frames = 0
  /** Every arrival in a room or area: where, and whether the hero stood clear there. */
  arrivals: string[] = []
  readonly g: Game
  readonly peace: boolean
  constructor(g: Game, peace = true) {
    this.g = g
    this.peace = peace
  }

  get at(): Spot {
    return { col: Math.floor(this.g.save.x / TILE), row: Math.floor(this.g.save.y / TILE) }
  }

  where() {
    const s = this.g.save
    const rows: string[] = []
    for (let row = this.at.row - 3; row <= this.at.row + 3; row++) {
      let line = ''
      for (let col = this.at.col - 6; col <= this.at.col + 6; col++) line += col === this.at.col && row === this.at.row ? '@' : tileAt(this.g, col, row)
      rows.push(line)
    }
    return `${s.area} ${this.at.col},${this.at.row} (${s.x.toFixed(1)},${s.y.toFixed(1)}) room ${this.g.room} phase ${this.g.phase} talk ${this.g.talk?.lines.map(l => l.key).join('|') ?? '-'}\n${rows.join('\n')}`
  }

  fail(why: string): never {
    throw new Error(`${why}\n${this.where()}`)
  }

  /** One step of the game, handling what is in the way of play. */
  tick(input: Partial<Controls> = {}) {
    const g = this.g
    const before = { phase: g.phase, area: g.save.area, room: g.room }
    if (this.peace) {
      g.save.hp = g.save.maxHp
      g.hurt = 0
      for (const foe of g.foes) {
        if (foe.hp <= 0 || foe.def.boss) continue
        foe.hurt = 0
        damageFoe(g, foe, foe.hp, 0, 0)
      }
      g.foes = g.foes.filter(foe => foe.hp > 0 || foe.def.boss)
      g.shots = g.shots.filter(shot => shot.mine)
    }
    step(g, { ...NONE, ...input })
    this.frames++
    if (g.phase === 'play' && (before.phase === 'shift' || before.phase === 'fade') || g.phase === 'play' && before.area !== g.save.area) this.arrived()
    if (g.phase === 'dead') this.fail('the hero died')
  }

  /** Arrived somewhere new: the hero must stand clear of walls, and not on a way out. */
  arrived() {
    const g = this.g
    const s = g.save
    const stuck = this.overlapping()
    this.arrivals.push(`${s.area}:${g.room}`)
    if (stuck) this.fail(`arrived inside something solid at ${stuck}`)
    if (g.world.areas[s.area]!.warps[`${this.at.col},${this.at.row}`]) this.fail('arrived standing on a way out')
  }

  overlapping(): string | undefined {
    const s = this.g.save
    for (const [x, y] of [[s.x - HERO_HALF, s.y - HERO_HALF], [s.x + HERO_HALF - 0.01, s.y - HERO_HALF], [s.x - HERO_HALF, s.y + HERO_HALF - 0.01], [s.x + HERO_HALF - 0.01, s.y + HERO_HALF - 0.01]]) {
      const col = Math.floor(x! / TILE)
      const row = Math.floor(y! / TILE)
      if (solidTile(this.g, col, row, 'hero') && !this.g.world.areas[s.area]!.warps[`${col},${row}`]) return `${col},${row} '${tileAt(this.g, col, row)}'`
    }
    return undefined
  }

  /** Lets the game run until play goes on: talk read to the end, slides and fades over. */
  settle(limit = 3000) {
    for (let i = 0; i < limit; i++) {
      const g = this.g
      if (g.phase === 'play' && !g.scene && !g.cine && g.ending <= 0 && !g.hook && !g.talk) return
      if (g.phase === 'won') return
      this.tick(g.phase === 'talk' && i % 2 === 0 ? { attack: true } : {})
    }
    this.fail('never settled')
  }

  wait(frames: number) {
    for (let i = 0; i < frames; i++) this.tick()
    this.settle()
  }

  passable(col: number, row: number, goal: Spot) {
    const g = this.g
    if (col === goal.col && row === goal.row) return true
    const char = tileAt(g, col, row)
    const def = g.world.areas[g.save.area]!
    if (def.warps[`${col},${row}`]) return false
    if (char === 'v' || char === '^') return false
    if (char === 'L' && def.dungeon) return (g.save.keys[def.id] ?? 0) > 0
    if (char === 'K' && def.dungeon) return g.save.bossKeys.includes(def.id)
    if (npcsHere(g).some(npc => npc.at.col === col && npc.at.row === row)) return false
    return !solidTile(g, col, row, 'hero')
  }

  /** The tiles from here to [goal], round what is in the way. */
  path(goal: Spot): Spot[] | undefined {
    const g = this.g
    const start = this.at
    const w = g.tiles[0]!.length
    const prev = new Map<number, number>()
    const id = (s: Spot) => s.row * w + s.col
    prev.set(id(start), -1)
    const queue = [start]
    while (queue.length) {
      const s = queue.shift()!
      if (s.col === goal.col && s.row === goal.row) {
        const out: Spot[] = []
        let k = id(s)
        while (k !== -1) {
          out.unshift({ col: k % w, row: Math.floor(k / w) })
          k = prev.get(k)!
        }
        return out
      }
      for (const d of Object.values(VEC)) {
        const n = { col: s.col + d.x, row: s.row + d.y }
        if (prev.has(id(n)) || !this.passable(n.col, n.row, goal)) continue
        prev.set(id(n), id(s))
        queue.push(n)
      }
    }
    return undefined
  }

  /** Walks to [goal] (which may be a way out: then on through it). */
  walkTo(goal: Spot, what = '') {
    const g = this.g
    this.settle()
    const area0 = g.save.area
    let route = this.path(goal)
    if (!route) this.fail(`no way to ${goal.col},${goal.row} ${what}`)
    let index = 1
    let still = 0
    let last = { x: g.save.x, y: g.save.y }
    for (let guard = 0; guard < 20000; guard++) {
      if (g.save.area !== area0) return this.settle()
      if (g.phase === 'talk') {
        this.settle()
        continue
      }
      if (g.phase !== 'play' || g.cine) {
        this.tick()
        continue
      }
      if (index >= route.length) return
      // Something rose in the way (a chest shown, a peg): find another way.
      if (!this.passable(route[index]!.col, route[index]!.row, goal) && g.phase === 'play') {
        route = this.path(goal)
        if (!route) this.fail(`the way to ${goal.col},${goal.row} closed ${what}`)
        index = 1
        continue
      }
      const next = route[index]!
      const c = center(next)
      const dx = c.x - g.save.x
      const dy = c.y - g.save.y
      const reached = Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5
      if (reached) {
        index++
        if (index >= route.length) return
        continue
      }
      // Along the way, square to the line between tiles, so doorways are taken straight.
      const prev = route[index - 1]!
      const horizontal = next.row === prev.row
      const input = horizontal
        ? { dx: Math.abs(dx) > 0.75 ? Math.sign(dx) : 0, dy: Math.abs(dy) > 0.75 ? Math.sign(dy) : 0 }
        : { dx: Math.abs(dx) > 0.75 ? Math.sign(dx) : 0, dy: Math.abs(dy) > 0.75 ? Math.sign(dy) : 0 }
      if (horizontal && Math.abs(dy) > 2) input.dx = 0
      if (!horizontal && Math.abs(dx) > 2) input.dy = 0
      this.tick(input)
      if (Math.abs(g.save.x - last.x) + Math.abs(g.save.y - last.y) < 0.01 && g.phase === 'play') still++
      else still = 0
      last = { x: g.save.x, y: g.save.y }
      if (still > 240) this.fail(`stuck walking to ${goal.col},${goal.row} ${what} (next ${next.col},${next.row})`)
    }
    this.fail(`took too long walking to ${goal.col},${goal.row} ${what}`)
  }

  /** Walks next to [target] on a side that can be reached and turns to it. */
  approach(target: Spot, what = '') {
    this.settle()
    const sides: [Dir, Spot][] = (['up', 'down', 'left', 'right'] as Dir[]).map(dir => [dir, { col: target.col - VEC[dir].x, row: target.row - VEC[dir].y }])
    let best: [Dir, Spot, number] | undefined
    for (const [dir, s] of sides) {
      if (!this.passable(s.col, s.row, { col: -1, row: -1 }) && !(s.col === this.at.col && s.row === this.at.row)) continue
      const route = s.col === this.at.col && s.row === this.at.row ? [s] : this.path(s)
      if (route && (!best || route.length < best[2])) best = [dir, s, route.length]
    }
    if (!best) this.fail(`cannot get next to ${target.col},${target.row} ${what}`)
    this.walkTo(best[1], what)
    this.face(best[0])
  }

  face(dir: Dir) {
    this.g.save.dir = dir
  }

  press(button: 'attack' | 'item') {
    this.settle()
    this.tick({ [button]: true })
    this.tick()
  }

  /** Opens the chest at [s] and reads what it says. */
  open(s: Spot, what = 'chest') {
    this.approach(s, what)
    if (tileAt(this.g, s.col, s.row) !== 'C') this.fail(`no chest at ${s.col},${s.row} (${what})`)
    this.press('attack')
    this.settle()
    if (tileAt(this.g, s.col, s.row) !== 'O') this.fail(`chest at ${s.col},${s.row} did not open (${what})`)
  }

  talkTo(id: string) {
    const npc = npcsHere(this.g).find(n => n.id === id)
    if (!npc) this.fail(`${id} is not here`)
    this.approach(npc.at, id)
    this.press('attack')
    if (this.g.phase !== 'talk') this.fail(`${id} did not talk`)
    this.settle()
  }

  /** Uses [item] facing [dir] from where the hero stands, and waits for it to come back or go off. */
  use(item: string, dir: Dir) {
    this.settle()
    if (!this.g.save.items.includes(item)) this.fail(`has no ${item}`)
    this.g.save.selected = item
    this.face(dir)
    this.tick({ item: true })
    for (let i = 0; i < 150; i++) {
      this.tick()
      if (!this.g.hook && !this.g.shots.some(s => s.mine) && !this.g.bombsOut.length && i > 10) break
    }
    this.settle()
  }

  /** Stands at [from] and uses [item] towards [dir]. */
  useFrom(from: Spot, item: string, dir: Dir) {
    this.walkTo(from)
    this.use(item, dir)
  }

  /** Lights every brazier of the room with fire. */
  lightRoom() {
    const g = this.g
    for (let row = 0; row < g.tiles.length; row++) {
      for (let col = 0; col < g.tiles[row]!.length; col++) {
        if (tileAt(g, col, row) !== 'B' || roomAtSpot(g, col, row) !== g.room) continue
        this.approach({ col, row }, 'brazier')
        this.use(g.save.items.find(item => g.world.items[item] === 'fire')!, g.save.dir)
        if (tileAt(g, col, row) !== 'l') this.fail(`brazier at ${col},${row} did not light`)
      }
    }
  }

  /** Pushes the block at [block] [times] tiles towards [dir]. */
  push(block: Spot, dir: Dir, times: number) {
    const g = this.g
    let at = { ...block }
    for (let i = 0; i < times; i++) {
      const stand = { col: at.col - VEC[dir].x, row: at.row - VEC[dir].y }
      this.walkTo(stand, 'to push')
      this.face(dir)
      const v = VEC[dir]
      for (let t = 0; t < 60; t++) {
        this.tick({ dx: v.x, dy: v.y })
        if (g.blocks.some(b => b.col === at.col + v.x && b.row === at.row + v.y)) break
      }
      this.wait(20)
      at = { col: at.col + v.x, row: at.row + v.y }
      if (!g.blocks.some(b => b.col === at.col && b.row === at.row)) this.fail(`block did not move to ${at.col},${at.row}`)
    }
  }

  /** In the master's room: beats it (the fight itself is tested on its own), takes the heart and the prize. */
  beatBoss() {
    const g = this.g
    this.wait(30)
    const boss = g.foes.find(foe => foe.def.boss && foe.hp > 0)
    if (!boss) this.fail('no master here')
    boss.hurt = 0
    damageFoe(g, boss, boss.hp, 0, 0)
    this.wait(5)
    if (g.ending > 0) return this.settle(4000)
    for (const kind of ['container', 'prize'] as const) {
      const drop = g.drops.find(d => d.kind === kind)
      if (!drop) continue
      this.walkTo({ col: Math.floor(drop.x / TILE), row: Math.floor(drop.y / TILE) }, kind)
      this.settle()
    }
  }

  has(kind: Parameters<typeof has>[1]) {
    return has(this.g, kind)
  }
}
