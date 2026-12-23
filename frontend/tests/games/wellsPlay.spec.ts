import { describe, expect, it } from 'vitest'
import { alive, canSummon, giveOrder, tickBattle, wispHolders, type Battle } from '@/games/wells/battle'
import { ARTS, artsAt, GEAR, ITEM_DATA, SUMMON_IDS, WISP_DATA, type HeroId, type ItemId } from '@/games/wells/data'
import { snapshot, blocked, fieldArts, leaveBattle, memberMax, newGame, startScene, step, tileAt, TILE, useItemInField, VEC, wakeAgain, WIND, type Controls, type FieldArt, type Game } from '@/games/wells/logic'
import { MAPS, PLACES, SHOPS, type Dir, type MapId } from '@/games/wells/world'

/** WELLS_VERBOSE=1 prints the journey: each stage, boss fight and lost battle. */
const VERBOSE = !!process.env.WELLS_VERBOSE

/**
 * Wellsong played from the first frame to the end by a bot that presses the keys a player would:
 * it walks by the tiles, talks, opens chests, casts field arts, fights every troop it meets with
 * orders a careful player would give, rests at wellstones, buys gear, and grinds when a boss beats it.
 */

const NONE: Controls = { dx: 0, dy: 0, a: false, b: false, c: false, up: false, down: false, left: false, right: false }

type Log = { battles: number; lost: number; bossLosses: Record<string, number>; levels: Record<string, number>; frames: number; notes: string[] }

class Bot {
  g: Game
  want?: MapId
  log: Log = { battles: 0, lost: 0, bossLosses: {}, levels: {}, frames: 0, notes: [] }
  constructor(level: Game['level'], seed: number) {
    this.g = newGame(level, undefined, seed)
    startScene(this.g, 'wake')
  }

  /** One frame with [input], playing any battle and reading any line on the way. */
  frame(input: Partial<Controls> = {}) {
    const g = this.g
    this.log.frames++
    if (this.log.frames > 60 * 60 * 60 * 8) throw new Error(`too long; at ${g.map.id} ${this.tile()} flags ${Object.keys(g.save.flags).join(',')}`)
    if (g.phase === 'battle' && g.battle) return this.fight(g.battle)
    if (g.phase === 'over') {
      this.log.lost++
      wakeAgain(g)
      return
    }
    step(g, { ...NONE, ...input })
  }

  /** Lets lines, notices, scenes and fades run out. */
  settle() {
    const g = this.g
    for (let i = 0; i < 60 * 600; i++) {
      if (!(g.talk || g.notice || g.scene || g.fade || g.phase === 'battle' || g.phase === 'over')) return
      this.frame({ a: i % 3 === 0 })
    }
    throw new Error(`stuck in a scene at ${g.map.id} ${this.tile()} ${g.scene?.name}`)
  }

  tile() {
    return { x: Math.floor(this.g.hero.x / TILE), y: Math.floor(this.g.hero.y / TILE) }
  }

  // ── Battles ──

  fight(b: Battle) {
    const g = this.g
    if (b.phase === 'end') {
      const boss = b.foes.map(f => f.id).join('+')
      if (b.end === 'lost' && g.battleInfo?.story) this.log.bossLosses[boss] = (this.log.bossLosses[boss] ?? 0) + 1
      if (VERBOSE && (g.battleInfo?.story || b.end === 'lost')) console.log(`  ${g.battleInfo?.story ? 'BOSS' : 'troop'} ${boss} ${b.end} in ${b.round} rounds at ${this.levels()}; party hp ${b.heroes.map(u => `${u.hp}/${u.maxHp}`).join(' ')}; foe hp ${b.foes.map(u => `${u.hp}/${u.maxHp}`).join(' ')} on ${g.map.id}`)
      leaveBattle(g)
      return
    }
    if (b.phase === 'intro' || b.phase === 'acting') {
      if (b.round === 0 && b.phase === 'intro' && b.time === 0) this.log.battles++
      tickBattle(b, 1 / 60)
      return
    }
    // Orders, as a careful player gives them.
    const hero = b.heroes[b.asking]!
    const heroes = b.heroes
    const fallen = heroes.filter(u => !alive(u))
    const hurt = heroes.filter(alive).sort((x, y) => x.hp / x.maxHp - y.hp / y.maxHp)[0]!
    const arts = artsAt(hero.id as HeroId, hero.level).filter(a => ARTS[a].ap <= hero.ap)
    const big = b.boss || b.foes.filter(alive).length >= 3
    const items = b.items
    const order = (() => {
      if (fallen.length) {
        const revive = arts.find(a => ARTS[a].revive)
        if (revive) return { kind: 'art' as const, art: revive, target: fallen[0]!.index }
        if ((items.phoenix ?? 0) > 0) return { kind: 'item' as const, item: 'phoenix' as ItemId, target: fallen[0]!.index }
      }
      if (hurt.hp < hurt.maxHp * 0.4) {
        const all = heroes.filter(u => alive(u) && u.hp < u.maxHp * 0.6).length >= 2
        const heals = arts.filter(a => ARTS[a].heal && !ARTS[a].revive && ARTS[a].target !== 'fallen').sort((x, y) => (ARTS[y].power ?? 0) - (ARTS[x].power ?? 0))
        const heal = heals.find(a => all ? ARTS[a].target === 'allies' : true) ?? heals[0]
        if (heal) return { kind: 'art' as const, art: heal, target: hurt.index }
        const item = (['tonic', 'herb', 'elixir'] as ItemId[]).find(i => (items[i] ?? 0) > 0 && (i !== 'elixir' || b.boss))
        if (item) return { kind: 'item' as const, item, target: hurt.index }
      }
      if (b.boss) {
        const summon = SUMMON_IDS.find(s => canSummon(b, s))
        if (summon) return { kind: 'summon' as const, summon, target: 0 }
        const holders = wispHolders(b.heroes.map(u => ({ id: u.id }) as never), b.wisps)
        const wisp = b.wisps.find(w => w.state === 'set' && holders.get(w.id) === hero.id && WISP_DATA[w.id].target !== 'fallen' && WISP_DATA[w.id].target !== 'ally')
        if (wisp && b.round % 2 === 1) return { kind: 'wisp' as const, wisp: wisp.id, target: b.foes.find(alive)!.index }
      }
      const strikes = arts.filter(a => ARTS[a].power && !ARTS[a].heal && (big ? true : ARTS[a].target === 'foe')).sort((x, y) => (ARTS[y].power ?? 0) - (ARTS[x].power ?? 0))
      if (strikes[0] && (big || hero.ap > hero.maxAp * 0.6)) return { kind: 'art' as const, art: strikes[0], target: b.foes.find(alive)!.index }
      return { kind: 'attack' as const, target: b.foes.find(alive)!.index }
    })()
    giveOrder(b, order)
  }

  // ── Walking ──

  /** The tiles to [goal] from here, around what blocks; brambles, leaves and water count when the party can clear them. */
  route(goal: { x: number; y: number }, near = false) {
    const g = this.g
    const arts = fieldArts(g)
    const start = this.tile()
    const key = (x: number, y: number) => y * 1000 + x
    const from = new Map<number, number>([[key(start.x, start.y), -1]])
    const queue = [start]
    const warps = new Set(g.map.warps.map(w => key(w.x, w.y)))
    const places = g.map.id === 'world' ? new Set(PLACES.map(p => key(p.x, p.y))) : new Set<number>()
    const actors = new Set(g.actors.filter(a => !a.hidden).map(a => key(Math.floor(a.x / TILE), Math.floor(a.y / TILE))))
    const ok = (x: number, y: number) => {
      const c = tileAt(g, x, y)
      if (c === 'w' && arts.includes('kindle')) return true
      if (c === 'l' && arts.includes('gust')) return true
      if (c === 'q' && arts.includes('chill')) return true
      return !blocked(g, x, y)
    }
    let end: { x: number; y: number } | undefined
    while (queue.length) {
      const s = queue.shift()!
      if (near ? Math.abs(s.x - goal.x) + Math.abs(s.y - goal.y) === 1 : s.x === goal.x && s.y === goal.y) {
        end = s
        break
      }
      // A current goes one way only: from it, the only next tile is where it sets you down.
      const ride = WIND[tileAt(g, s.x, s.y)] ? [this.rideEnd(s.x, s.y)] : undefined
      for (const dir of ride ? ['down'] as Dir[] : ['down', 'up', 'left', 'right'] as Dir[]) {
        const n = ride ? ride[0]! : { x: s.x + VEC[dir].x, y: s.y + VEC[dir].y }
        const k = key(n.x, n.y)
        if (from.has(k) || !ok(n.x, n.y)) continue
        const isGoal = n.x === goal.x && n.y === goal.y
        if (!isGoal && (warps.has(k) || places.has(k) || actors.has(k))) continue
        from.set(k, key(s.x, s.y))
        queue.push(n)
      }
    }
    if (!end) return undefined
    const path: { x: number; y: number }[] = []
    let k = key(end.x, end.y)
    while (k !== key(start.x, start.y)) {
      path.unshift({ x: k % 1000, y: Math.floor(k / 1000) })
      k = from.get(k)!
    }
    return path
  }

  /** Where a current starting at [x], [y] sets the hero down. */
  rideEnd(x: number, y: number) {
    const g = this.g
    for (let i = 0; i < 40; i++) {
      const dir = WIND[tileAt(g, x, y)]
      if (!dir) break
      const nx = x + VEC[dir].x
      const ny = y + VEC[dir].y
      if (blocked(g, nx, ny)) break
      x = nx
      y = ny
    }
    return { x, y }
  }

  /** Walks to [goal] on this map (or next to it), clearing brambles, leaves and water on the way. */
  walk(goal: { x: number; y: number }, near = false) {
    const g = this.g
    for (let round = 0; round < 6; round++) {
      if (this.want && g.map.id !== this.want) this.reach(this.want)
      this.walkHere(goal, near)
      if (!this.want || g.map.id === this.want) return
    }
  }

  walkHere(goal: { x: number; y: number }, near = false) {
    const g = this.g
    const map = g.map.id
    for (let tries = 0; tries < 60; tries++) {
      this.settle()
      if (g.map.id !== map) return
      const at = this.tile()
      if (near ? Math.abs(at.x - goal.x) + Math.abs(at.y - goal.y) === 1 : at.x === goal.x && at.y === goal.y) return
      const path = this.route(goal, near)
      if (!path) throw new Error(`no way on ${map} from ${at.x},${at.y} to ${goal.x},${goal.y}`)
      for (const next of path) {
        const c = tileAt(g, next.x, next.y)
        const art: FieldArt | undefined = c === 'w' ? 'kindle' : c === 'l' ? 'gust' : c === 'q' ? 'chill' : undefined
        const here = this.tile()
        const dir: Dir = next.x > here.x ? 'right' : next.x < here.x ? 'left' : next.y > here.y ? 'down' : 'up'
        if (art) this.castFacing(art, dir)
        if (!this.stepTo(next)) break
        if (g.map.id !== map || g.phase !== 'field' || g.scene || g.talk) break
      }
    }
    if (g.map.id === map) {
      const at = this.tile()
      if (!(near ? Math.abs(at.x - goal.x) + Math.abs(at.y - goal.y) === 1 : at.x === goal.x && at.y === goal.y)) throw new Error(`never got to ${goal.x},${goal.y} on ${map}, at ${at.x},${at.y}`)
    }
  }

  /** Moves into the middle of the next tile; false when held up (a battle, a scene, someone in the way). */
  stepTo(next: { x: number; y: number }) {
    const g = this.g
    const tx = next.x * TILE + 8
    const ty = next.y * TILE + 10
    for (let i = 0; i < 90; i++) {
      if (g.phase !== 'field' || g.scene || g.talk || g.notice || g.fade) return false
      if (WIND[tileAt(g, this.tile().x, this.tile().y)]) {
        // Carried: wait to be set down, then look again.
        for (let k = 0; k < 120 && WIND[tileAt(g, this.tile().x, this.tile().y)] && g.phase === 'field'; k++) this.frame()
        return false
      }
      const dx = tx - g.hero.x
      const dy = ty - g.hero.y
      if (Math.abs(dx) < 1.5 && Math.abs(dy) < 1.5) return true
      const input = Math.abs(dx) >= 1.5 ? { dx: Math.sign(dx), dy: 0 } : { dx: 0, dy: Math.sign(dy) }
      this.frame(input)
    }
    return false
  }

  face(dir: Dir) {
    const g = this.g
    if (g.hero.dir === dir) return
    const x = g.hero.x
    const y = g.hero.y
    this.frame({ dx: VEC[dir].x, dy: VEC[dir].y })
    g.hero.x = x
    g.hero.y = y
  }

  /** Picks [art] with C and casts it with B, facing [dir]. */
  castFacing(art: FieldArt, dir: Dir) {
    const g = this.g
    if (!fieldArts(g).includes(art)) throw new Error(`no ${art} yet`)
    // A fight can break in while turning: then everything is done again.
    for (let attempt = 0; attempt < 6; attempt++) {
      this.settle()
      this.face(dir)
      for (let i = 0; i < 8 && g.save.art !== art && g.phase === 'field'; i++) {
        this.frame({ c: true })
        this.frame()
      }
      if (g.phase !== 'field' || g.save.art !== art) continue
      this.frame({ b: true })
      if (g.casting > 0) break
    }
    for (let i = 0; i < 40; i++) this.frame()
    this.settle()
  }

  cast(art: FieldArt, x: number, y: number, dir: Dir) {
    this.walk({ x, y })
    this.castFacing(art, dir)
  }

  /** Walks next to someone or something at [x], [y] and presses A. */
  use(x: number, y: number) {
    this.walk({ x, y }, true)
    const at = this.tile()
    this.face(x > at.x ? 'right' : x < at.x ? 'left' : y > at.y ? 'down' : 'up')
    this.frame({ a: true })
    this.frame()
    this.settle()
  }

  /** Walks onto a warp or a world place and waits until the next map is there. */
  go(x: number, y: number, to: MapId) {
    const g = this.g
    for (let tries = 0; tries < 5 && g.map.id !== to; tries++) {
      this.walkHere({ x, y })
      this.settle()
      if (g.map.id !== to) {
        // Step off and on again.
        const path = this.route({ x, y }, true)
        if (path?.length) this.stepTo(path[path.length - 1]!)
      }
    }
    if (g.map.id !== to) throw new Error(`could not go to ${to} from ${g.map.id} at ${x},${y}`)
  }


  /** The exits of map [id] that can be walked to from [from], with where each comes out. */
  exitsFrom(id: MapId, from: { x: number; y: number }) {
    const g = this.g
    const keep = g.map
    g.map = MAPS[id]
    const arts = fieldArts(g)
    const exits = MAPS[id].warps.map(w => ({ x: w.x, y: w.y, to: w.to, at: { x: w.tx, y: w.ty } }))
    if (id === 'world') for (const p of PLACES) exits.push({ x: p.x, y: p.y, to: p.map!, at: { x: p.tx!, y: p.ty! } })
    const seen = new Set<string>()
    const queue = [from]
    const found: typeof exits = []
    while (queue.length) {
      const s = queue.shift()!
      const k = `${s.x},${s.y}`
      if (seen.has(k)) continue
      seen.add(k)
      const exit = exits.filter(e => e.x === s.x && e.y === s.y)
      found.push(...exit)
      if (exit.length && (s.x !== from.x || s.y !== from.y)) continue
      for (const dir of ['down', 'up', 'left', 'right'] as Dir[]) {
        const n = { x: s.x + VEC[dir].x, y: s.y + VEC[dir].y }
        const c = tileAt(g, n.x, n.y)
        const clear = (c === 'w' && arts.includes('kindle')) || (c === 'l' && arts.includes('gust')) || (c === 'q' && arts.includes('chill'))
        if (clear || !blocked(g, n.x, n.y)) queue.push(n)
      }
    }
    g.map = keep
    return found.filter(e => e.to !== id)
  }

  /** Goes to map [to], whatever map the party is on (after waking at a wellstone, say). */
  reach(to: MapId) {
    const g = this.g
    this.want = undefined
    for (let hops = 0; hops < 12 && g.map.id !== to; hops++) {
      this.settle()
      type State = { id: MapId; at: { x: number; y: number }; first?: { x: number; y: number; to: MapId } }
      const seen = new Set<string>()
      const queue: State[] = [{ id: g.map.id, at: this.tile() }]
      let way: State['first']
      while (queue.length && !way) {
        const state = queue.shift()!
        const k = `${state.id}:${state.at.x},${state.at.y}`
        if (seen.has(k)) continue
        seen.add(k)
        for (const e of this.exitsFrom(state.id, state.at)) {
          const first = state.first ?? { x: e.x, y: e.y, to: e.to }
          if (e.to === to) { way = first; break }
          queue.push({ id: e.to, at: e.at, first })
        }
      }
      if (!way) throw new Error(`no way from ${g.map.id} ${this.tile().x},${this.tile().y} to ${to}`)
      this.go(way.x, way.y, way.to)
    }
    if (g.map.id !== to) throw new Error(`never reached ${to}`)
    this.want = to
  }

  /** On the world map, to [place] by name. */
  travel(name: string) {
    const place = PLACES.find(p => p.name === name)!
    this.go(place.x, place.y, place.map!)
  }

  openChests() {
    const g = this.g
    for (const chest of g.map.chests) {
      if (g.save.opened.includes(chest.id)) continue
      if (chest.when && !g.save.flags[chest.when]) continue
      const path = this.route(chest, true)
      if (!path) continue
      this.use(chest.x, chest.y)
    }
  }

  meetWisps() {
    const g = this.g
    for (const actor of [...g.actors]) {
      if (!actor.look.startsWith('wisp') || !g.actors.includes(actor)) continue
      const spot = { x: Math.floor(actor.x / TILE), y: Math.floor(actor.y / TILE) }
      if (!this.route(spot, true)) continue
      this.use(spot.x, spot.y)
    }
  }

  // ── Keeping well ──

  healInField() {
    const g = this.g
    g.save.party.forEach((member, i) => {
      const max = memberMax(g, member)
      for (let n = 0; n < 6 && member.hp > 0 && member.hp < max.hp * 0.6; n++) {
        const item = (['herb', 'tonic'] as ItemId[]).find(id => (g.save.items[id] ?? 0) > 0 && (id === 'herb' ? max.hp - member.hp >= 40 : max.hp - member.hp >= 120))
        if (!item || !useItemInField(g, item, i)) break
      }
      if (member.hp <= 0 && (g.save.items.phoenix ?? 0) > 0) useItemInField(g, 'phoenix', i)
    })
  }

  rest() {
    const g = this.g
    for (let y = 0; y < g.map.tiles.length; y++) {
      const x = g.map.tiles[y]!.indexOf('Y')
      if (x >= 0 && this.route({ x, y }, true)) {
        this.use(x, y)
        return true
      }
    }
    return false
  }

  /** Buys gear for the whole party and a stock of things, as the shop's screen would. */
  shop(id: keyof typeof SHOPS) {
    const g = this.g
    const shop = SHOPS[id]
    for (const slot of ['weapon', 'armor'] as const) {
      const top = shop[slot] ?? 0
      for (let tier = top; tier >= 1; tier--) {
        const have = Math.min(...g.save.party.map(m => m[slot]))
        if (have >= tier) break
        const price = GEAR[slot][tier]!.price * g.save.party.length
        if (g.save.gold >= price) {
          g.save.gold -= price
          for (const m of g.save.party) m[slot] = Math.max(m[slot], tier)
          this.log.notes.push(`bought ${slot} ${tier} at ${id}`)
          break
        }
      }
    }
    const want: Partial<Record<ItemId, number>> = { herb: 8, tonic: 6, phoenix: 3, ether: 3, antidote: 2 }
    for (const item of shop.items) {
      const target = want[item] ?? 0
      while ((g.save.items[item] ?? 0) < target && g.save.gold >= ITEM_DATA[item].price + 40) {
        g.save.gold -= ITEM_DATA[item].price
        g.save.items[item] = (g.save.items[item] ?? 0) + 1
      }
    }
    g.shop = undefined
  }

  /** Walks about here until the party leader reaches [level] (or [frames] run out). */
  grind(level: number, area: { x: number; y: number }[]) {
    const g = this.g
    for (let i = 0; i < 400 && g.save.party[0]!.level < level; i++) {
      this.walk(area[i % area.length]!)
      this.healInField()
      if (g.save.party.some(m => m.hp < memberMax(g, m).hp * 0.35)) this.rest()
    }
  }

  levels() {
    return this.g.save.party.map(m => `${m.id} ${m.level}`).join(', ')
  }
}

export const dumps: Record<string, unknown> = {}

function playThrough(level: Game['level'], seed: number) {
  const bot = new Bot(level, seed)
  const g = bot.g
  const note = (what: string) => { dumps[what] = snapshot(g); const line = `${what}: ${bot.levels()} · ${g.save.gold} coins · ${Math.round(bot.log.frames / 3600)} min · battles ${bot.log.battles} lost ${bot.log.lost}`; bot.log.notes.push(line); if (VERBOSE) console.log(line) }
  const boss = (map: MapId, goal: { x: number; y: number }, retryArea: { x: number; y: number }[], done: string, grindOn: MapId = map) => {
    for (let tries = 0; tries < 8 && !g.save.flags[done]; tries++) {
      if (tries) {
        note(`lost to the boss before ${done}, grinding`)
        bot.reach(grindOn)
        bot.grind(g.save.party[0]!.level + 1, retryArea)
        bot.rest()
      }
      bot.reach(map)
      bot.want = undefined
      try {
        bot.walkHere(goal)
      } catch (error) {
        // Taken elsewhere by the scene or a lost fight.
        if (VERBOSE) console.log('boss walk:', (error as Error).message)
      }
      bot.settle()
    }
    if (!g.save.flags[done]) throw new Error(`could not get past ${done}`)
  }

  // ── The night of the storm ──
  bot.settle()
  bot.openChests()
  bot.reach('hollin')
  bot.use(5, 7)
  bot.use(15, 7)
  expect(g.save.party.map(m => m.id)).toEqual(['rowan', 'brann'])
  bot.reach('sanctum')
  boss('sanctum', { x: 10, y: 5 }, [{ x: 10, y: 15 }, { x: 11, y: 14 }], 'sealSeen')
  bot.settle()
  expect(g.save.flags.shift).toBe(true)
  note('the Sanctum')
  bot.meetWisps()
  bot.openChests()
  bot.cast('shift', 7, 9, 'left')
  bot.cast('shift', 6, 9, 'left')
  bot.cast('shift', 5, 9, 'left')
  bot.cast('shift', 15, 9, 'right')
  bot.cast('shift', 17, 8, 'down')
  bot.cast('shift', 17, 9, 'down')
  expect(g.save.flags.sanctumGate).toBe(true)
  bot.walk({ x: 19, y: 5 })
  bot.reach('hollin')
  bot.settle()
  expect(g.save.flags.sanctumDone).toBe(true)

  // ── Dawn: Hollin, the road east, the Whisperwood ──
  bot.openChests()
  bot.reach('forge')
  bot.openChests()
  bot.shop('forge')
  bot.reach('hollin')
  bot.reach('store')
  bot.shop('hollin')
  bot.reach('hollin')
  bot.reach('world')
  note('leaving Hollin')
  bot.openChests()
  bot.reach('wood')
  boss('wood', { x: 12, y: 17 }, [{ x: 5, y: 12 }, { x: 6, y: 17 }, { x: 15, y: 10 }], 'kestrel')
  note('Thornmaw')
  bot.meetWisps()
  bot.openChests()
  bot.cast('gust', 31, 12, 'right')
  bot.walk({ x: 32, y: 21 })
  bot.walk({ x: 27, y: 19 })
  bot.castFacing('gust', 'up')
  expect(g.save.flags.woodGate).toBe(true)
  bot.openChests()
  bot.healInField()
  bot.reach('world')

  // ── Skyreach and the Gale Tower ──
  bot.reach('skyreach')
  bot.walk({ x: 16, y: 19 })
  bot.settle()
  expect(g.save.flags.skyArrive).toBe(true)
  bot.use(7, 11)
  expect(g.save.flags.orielMet).toBe(true)
  bot.openChests()
  bot.shop('skyreach')
  bot.rest()
  note('Skyreach')
  bot.reach('galeTower')
  bot.walk({ x: 17, y: 21 })
  bot.settle()
  expect(g.save.flags.towerEnter).toBe(true)
  // West: ride the current over the chasm, blow the drift away, spin the pinwheel.
  bot.cast('gust', 6, 9, 'up')
  bot.castFacing('gust', 'up')
  // East: push the pillar out of the wind's way, then spin the other.
  bot.cast('shift', 26, 8, 'right')
  bot.cast('gust', 27, 9, 'up')
  expect(g.save.flags.galeGate).toBe(true)
  bot.cast('kindle', 17, 8, 'left')
  bot.cast('kindle', 18, 8, 'right')
  expect(g.save.flags.galeGate2).toBe(true)
  bot.meetWisps()
  expect(g.save.flags['wisp.pinion']).toBe(true)
  bot.openChests()
  bot.rest()
  bot.healInField()
  boss('galeTop', { x: 11, y: 9 }, [{ x: 17, y: 18 }, { x: 8, y: 20 }], 'skyreachDone', 'galeTower')
  note('the Gale Tower')
  bot.openChests()
  bot.reach('skyreach')
  bot.use(7, 11)
  expect(g.save.flags.orielThanked).toBe(true)
  bot.reach('world')

  // ── Saltmere and the Tide Grotto ──
  bot.reach('saltmere')
  note('Saltmere')
  bot.reach('temple')
  bot.use(6, 3)
  expect(g.save.flags.mira).toBe(true)
  bot.openChests()
  bot.reach('saltmere')
  bot.meetWisps()
  bot.openChests()
  bot.use(26, 7)
  bot.shop('saltmere')
  bot.rest()
  bot.reach('grotto')
  bot.settle()
  bot.meetWisps()
  bot.cast('shift', 20, 12, 'down')
  for (let x = 19; x <= 22; x++) bot.cast('shift', x, 14, 'right')
  for (let x = 12; x <= 14; x++) bot.cast('shift', x, 20, 'right')
  bot.walk({ x: 29, y: 9 }, true)
  bot.cast('gust', 29, 9, 'up')
  expect(g.save.flags.grottoDeep).toBe(true)
  bot.openChests()
  bot.healInField()
  boss('grotto', { x: 16, y: 6 }, [{ x: 16, y: 10 }, { x: 20, y: 12 }], 'grottoDone')
  bot.settle()
  expect(g.map.id).toBe('temple')
  note('Corvin')

  // ── Cindral ──
  bot.reach('saltmere')
  bot.use(26, 7)
  bot.shop('saltmere')
  bot.rest()
  bot.reach('world')
  bot.reach('cindral')
  note('Cindral')
  bot.cast('shift', 17, 23, 'up')
  bot.cast('shift', 17, 22, 'up')
  bot.cast('shift', 17, 21, 'up')
  bot.cast('kindle', 10, 15, 'up')
  bot.cast('kindle', 25, 15, 'up')
  bot.cast('kindle', 4, 6, 'up')
  bot.cast('kindle', 31, 6, 'up')
  expect(g.save.flags.cindralGate).toBe(true)
  bot.meetWisps()
  bot.openChests()
  bot.healInField()
  boss('cindral', { x: 17, y: 10 }, [{ x: 17, y: 16 }, { x: 10, y: 16 }], 'warden')
  note('the Cinder Warden')
  bot.healInField()
  boss('cindral', { x: 17, y: 5 }, [{ x: 17, y: 14 }, { x: 8, y: 14 }], 'cindralDone')
  note('Saffra')

  // ── The ward, Dunmere and the Glass Spire ──
  bot.reach('world')
  bot.walk({ x: 43, y: 20 })
  bot.reach('crown')
  bot.stepTo({ x: 17, y: 26 })
  bot.settle()
  expect(g.save.flags.wardSeenOnce).toBe(true)
  expect(g.map.id).toBe('crown')
  bot.reach('dunmere')
  bot.walk({ x: 16, y: 11 })
  bot.settle()
  expect(g.save.flags.dunmereMet).toBe(true)
  note('Dunmere')
  bot.openChests()
  bot.shop('dunmere')
  bot.rest()
  bot.reach('spire')
  bot.walk({ x: 17, y: 21 })
  bot.settle()
  expect(g.save.flags.spireEnter).toBe(true)
  // The west hall: freeze a lane over the pool, then send the pillar sliding up it onto the plate.
  for (let y = 13; y <= 16; y++) bot.cast('chill', 7, y, 'down')
  bot.cast('shift', 7, 19, 'up')
  expect(g.save.flags.spireWest).toBe(true)
  // The east hall: blow the ash away and light both braziers.
  bot.cast('kindle', 24, 13, 'up')
  bot.cast('kindle', 31, 13, 'up')
  expect(g.save.flags.spireEast).toBe(true)
  bot.meetWisps()
  expect(g.save.flags['wisp.mirage']).toBe(true)
  bot.openChests()
  bot.rest()
  bot.reach('spireTop')
  bot.healInField()
  boss('spireTop', { x: 11, y: 9 }, [{ x: 17, y: 12 }, { x: 17, y: 20 }], 'wardDown', 'spire')
  note('the Spire')
  bot.openChests()
  bot.use(9, 4)
  expect(g.save.flags.journalRead).toBe(true)

  // ── The Crown ──
  bot.reach('crown')
  bot.walk({ x: 17, y: 22 })
  bot.settle()
  expect(g.save.flags.saffraJoined).toBe(true)
  bot.use(7, 19)
  bot.shop('crown')
  note('the Crown')
  bot.openChests()
  bot.cast('kindle', 8, 9, 'up')
  bot.cast('gust', 27, 9, 'up')
  bot.cast('shift', 15, 11, 'up')
  bot.cast('shift', 20, 9, 'down')
  expect(g.save.flags.crownGate).toBe(true)
  bot.healInField()
  boss('crown', { x: 17, y: 6 }, [{ x: 17, y: 16 }, { x: 24, y: 19 }], 'crownDone')
  bot.settle()
  expect(g.phase).toBe('won')
  note('The End')
  return bot
}

describe('Wellsong played through', () => {
  for (const [level, seed] of [['medium', 7], ['medium', 11], ['medium', 23], ['easy', 5], ['hard', 7], ['hard', 19]] as const) {
    it(`a careful player gets from the storm to the end (${level}, ${seed})`, () => {
      const bot = playThrough(level, seed)
      if (process.env.WELLS_DUMP && seed === 7) import('node:fs').then(fs => fs.writeFileSync(process.env.WELLS_DUMP!, JSON.stringify(dumps)))
      if (VERBOSE) console.log(`SUMMARY ${level} ${seed}: battles ${bot.log.battles}, lost ${bot.log.lost}, ${Math.round(bot.log.frames / 3600)} min, ${JSON.stringify(bot.log.bossLosses)}`)
    }, 600_000)
  }
})
