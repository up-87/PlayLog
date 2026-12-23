import { area, ask, center, DT, flag, give, goTo, has, mark, say, tileAt, type Game, type Line, type Npc, type Spot, type Story } from '../quest/engine'
import { cine } from '../quest/cine'
import { SPOTS } from './overworld'
import { AREAS, BEACH_START, LAMP_SPOT, TOWER_START, type Flame } from './world'

/**
 * Lantern Isle's story: the night of the storm, Grandpa Moss turned to stone, the four flames of
 * the lighthouse taken by the Drowned King (once Orrin, brother of the first keeper), and the
 * people of Driftwick, who know a little each about where to go next.
 */
const lines = (...keys: string[]): Line[] => keys.map(key => ({ key }))
const flames = (g: Game) => g.save.prizes as Flame[]
const hasFlame = (g: Game, flame: Flame) => flames(g).includes(flame)

/** What to do next, for the map and for those who ask: a line, and where on the island it is. */
export function goal(g: Game): { key: string; spot?: Spot } {
  const s = g.save
  if (!has(g, 'sword')) return { key: 'goal.lamp' }
  if (!flag(g, 'metGran')) return { key: 'goal.gran', spot: SPOTS.doors.gran }
  if (!hasFlame(g, 'ember')) return { key: 'goal.well', spot: SPOTS.wellDoor }
  if (!hasFlame(g, 'tide')) return { key: flag(g, 'thornsBurnt') ? 'goal.shrine' : 'goal.thorns', spot: flag(g, 'thornsBurnt') ? SPOTS.shrineDoor : SPOTS.thorns }
  if (!hasFlame(g, 'stone')) return { key: flag(g, 'blue:over') ? 'goal.mine' : 'goal.orb', spot: flag(g, 'blue:over') ? SPOTS.mineDoor : SPOTS.orb }
  if (!hasFlame(g, 'gale')) return { key: s.changed[`over:${SPOTS.boulders.col},${SPOTS.boulders.row}`] ? 'goal.spire' : 'goal.boulders', spot: s.changed[`over:${SPOTS.boulders.col},${SPOTS.boulders.row}`] ? SPOTS.spireDoor : SPOTS.boulders }
  if (s.area !== 'tower') return { key: 'goal.lighthouse', spot: SPOTS.lighthouseDoor }
  return { key: 'goal.king' }
}

function talk(g: Game, npc: Npc) {
  const s = g.save
  const f = flames(g).length
  const pick = (...keys: string[]) => keys[Math.min(keys.length - 1, f)]!
  switch (npc.id) {
    case 'moss':
      if (flag(g, 'relit')) return say(g, lines('moss.free'), 'moss')
      if (flag(g, 'storm')) return say(g, lines('moss.stone'))
      return say(g, lines('moss.chat'), 'moss')
    case 'gran': {
      if (!flag(g, 'metGran')) {
        mark(g, 'metGran')
        return say(g, lines('gran.first1', 'gran.first2', 'gran.first3'), 'gran', game => give(game, 'shield'))
      }
      const candle = s.changed[`over:${SPOTS.candle.col},${SPOTS.candle.row}`] === 'l'
      if (candle && !flag(g, 'grave')) {
        mark(g, 'grave')
        return say(g, lines('gran.grave'), 'gran', game => give(game, 'piece'))
      }
      const ask2 = !flag(g, 'grave') && has(g, 'fire') ? lines('gran.askGrave') : []
      return say(g, [{ key: goalLine(g) }, ...ask2], 'gran')
    }
    case 'hazel':
      if (!flag(g, 'loaf')) {
        mark(g, 'loaf')
        s.hp = s.maxHp
        g.sounds.push('heart')
        return say(g, lines('hazel.loaf'), 'hazel')
      }
      return say(g, lines(pick('hazel.first', 'hazel.middle', 'hazel.middle', 'hazel.later')), 'hazel')
    case 'pip':
      if (flag(g, 'cat') && !flag(g, 'catThanks')) {
        mark(g, 'catThanks')
        return say(g, lines('pip.thanks'), 'pip', game => give(game, 'piece'))
      }
      return say(g, lines(flag(g, 'cat') ? 'pip.later' : 'pip.lost'), 'pip')
    case 'cat':
      return say(g, lines('cat.found'), 'cat', game => {
        mark(game, 'cat')
        game.sounds.push('secret')
        say(game, lines('cat.home'))
      })
    case 'cathome': return say(g, lines('cat.purr'), 'cat')
    case 'brann': return say(g, lines(has(g, 'hook') ? 'brann.hook' : pick('brann.first', 'brann.middle')), 'brann')
    case 'nell':
      if (hasFlame(g, 'tide') && !has(g, 'flippers')) return say(g, lines('nell.flippers'), 'nell', game => give(game, 'flippers'))
      return say(g, lines(has(g, 'flippers') ? 'nell.later' : 'nell.first'), 'nell')
    case 'fennick': return say(g, lines(hasFlame(g, 'tide') ? (flag(g, 'blue:over') ? 'fennick.open' : 'fennick.orb') : 'fennick.first'), 'fennick')
    case 'wynn': return say(g, lines(has(g, 'hook') ? 'wynn.hook' : 'wynn.first'), 'wynn')
    case 'ansel': return say(g, lines(hasFlame(g, 'gale') ? 'ansel.turning' : 'ansel.still'), 'ansel')
    case 'ilse': return say(g, lines(flag(g, 'ilse') ? pick('ilse.again', 'ilse.again', 'ilse.middle', 'ilse.middle', 'ilse.late') : 'ilse.first'), 'ilse', game => mark(game, 'ilse'))
    case 'marrow':
      if (!has(g, 'glove')) return say(g, lines('marrow.first1', 'marrow.first2'), 'marrow', game => give(game, 'glove'))
      return say(g, lines(hasFlame(g, 'stone') ? 'marrow.after' : 'marrow.mine'), 'marrow')
    case 'alder':
      return say(g, lines('alder.1', 'alder.2', 'alder.3'), 'alder', game => mark(game, 'alderSpoke'))
    case 'guard': return say(g, lines(has(g, 'fire') ? 'guard.fire' : 'guard.first'), 'guard')
    case 'seal': return say(g, lines(f >= 4 ? 'seal.happy' : 'seal.orp'), 'seal')
    case 'tamsin': return openShop(g)
  }
}

function goalLine(g: Game) {
  const key = goal(g).key
  return key.replace('goal.', 'gran.')
}

const PRICES = { bread: 10, bombs: 25, charm: 120 }

function openShop(g: Game) {
  const options: Line[] = [{ key: 'shop.bread', values: { price: PRICES.bread } }]
  const offers: ('bread' | 'bombs' | 'charm' | 'leave')[] = ['bread']
  if (has(g, 'bomb')) { options.push({ key: 'shop.bombs', values: { price: PRICES.bombs } }); offers.push('bombs') }
  if (!flag(g, 'charm')) { options.push({ key: 'shop.charm', values: { price: PRICES.charm } }); offers.push('charm') }
  options.push({ key: 'shop.leave' })
  offers.push('leave')
  ask(g, [{ key: 'shop.hello', values: { shells: g.save.shells } }], 'tamsin', options, (game, choice) => {
    const offer = offers[choice]!
    if (offer === 'leave') return say(game, lines('shop.bye'), 'tamsin')
    const price = PRICES[offer]
    if (game.save.shells < price) return say(game, lines('shop.poor'), 'tamsin')
    game.save.shells -= price
    game.sounds.push('coin')
    game.dirty = true
    if (offer === 'bread') game.save.hp = game.save.maxHp
    if (offer === 'bombs') game.save.bombs = Math.min(30, game.save.bombs + 10)
    if (offer === 'charm') { mark(game, 'charm'); game.save.maxHp += 2; game.save.hp = game.save.maxHp }
    say(game, lines(`shop.bought.${offer}`), 'tamsin')
  })
}

/** Walking into something that will not give way: what it is, and a hint at what would move it. */
function bump(g: Game, at: Spot, char: string): boolean {
  if (g.save.area === 'over' && at.col === SPOTS.lighthouseDoor.col && at.row === SPOTS.lighthouseDoor.row) return lighthouse(g)
  const hints: Record<string, string> = { x: 'thorns', R: 'boulder', P: 'pegs', r: 'stone', c: 'cracked' }
  const hint = hints[char]
  if (!hint) return false
  if (char === 'P' && g.save.area !== 'over') return false
  if (char === 'r' && has(g, 'glove')) return false
  const have = { x: has(g, 'fire'), R: has(g, 'bomb'), c: has(g, 'bomb'), P: has(g, 'boomerang'), r: false }[char as 'x']
  say(g, lines(`hints.${hint}${have ? 'Have' : ''}`))
  return true
}

function lighthouse(g: Game): boolean {
  if (flames(g).length < 4) say(g, [{ key: 'hints.lighthouse', values: { n: flames(g).length } }])
  else say(g, lines('lighthouse.open'), undefined, game => goTo(game, 'tower', center(TOWER_START.at), 'up'))
  return true
}

function interact(g: Game, at: Spot, char: string): boolean {
  if (char === 'A' && g.save.area === 'lamp') {
    if (flag(g, 'storm')) say(g, lines('lamp.cold'))
    else {
      g.scene = { id: 'storm', t: 0 }
      g.save.dir = 'up'
    }
    return true
  }
  if (char === 'L' && g.save.area === 'over') return lighthouse(g)
  if (char === 'g' || char === 'B' || char === 'l') {
    if (at.col === SPOTS.candle.col && at.row === SPOTS.candle.row) say(g, lines(char === 'l' ? 'signs.candleLit' : 'signs.candle'))
    else say(g, lines('signs.grave'))
    return true
  }
  if (char === 'W' && g.save.area === 'over') return say(g, lines('signs.well')), true
  return false
}

/** The master's flame taken: the Wick takes it in, and the way home opens. */
function prize(g: Game, flame: string) {
  const exit = Object.values(area(g).warps)[0]!
  const next = flames(g).length >= 4 ? 'flames.all' : 'flames.next'
  say(g, [{ key: `flames.${flame}` }, { key: `flames.${flame}Power` }, { key: next }], undefined, game => goTo(game, exit.area, center(exit.at), 'down'))
}

/** The scenes: what happens at which moment, then the words after. */
function scene(g: Game) {
  const sc = g.scene!
  const before = sc.t
  sc.t += DT
  const at = (moment: number) => before < moment && sc.t >= moment
  if (sc.id === 'storm') {
    if (at(0.2)) { g.sounds.push('boom'); g.shake = 0.5 }
    if (at(1.2)) { g.sounds.push('boss'); g.shake = 0.3 }
    if (at(2.4)) { g.sounds.push('fire'); g.shake = 0.4 }
    if (at(3.2)) g.sounds.push('secret')
    if (at(4.6)) { g.sounds.push('boom'); g.shake = 0.6 }
    if (sc.t < 5.6) return
    g.scene = undefined
    mark(g, 'storm')
    say(g, lines('storm.king'), 'king', game => say(game, lines('moss.last1', 'moss.last2'), 'moss', after => {
      mark(after, 'stone')
      after.save.items.unshift('sword')
      after.holding = 'sword'
      after.sounds.push('item')
      say(after, lines('items.sword'), undefined, last => goTo(last, 'over', center(BEACH_START), 'down', dawn => {
        dawn.dirty = true
        say(dawn, lines('dawn.1', 'dawn.2', 'dawn.3'))
      }))
    }))
    return
  }
  // The light comes home: the flames leave the Wick for the lamp, and the stone lets Moss go.
  for (const moment of [0.4, 1.0, 1.6, 2.2]) if (at(moment)) g.sounds.push('fire')
  if (at(2.8)) { g.sounds.push('secret'); g.shake = 0.3 }
  if (at(3.8)) { g.sounds.push('heart'); mark(g, 'relit') }
  if (sc.t < 5) return
  g.scene = undefined
  say(g, lines('moss.after1', 'moss.after2'), 'moss', game => say(game, lines('ending.2', 'ending.3'), undefined, mum => say(mum, lines('maren.1', 'maren.2'), 'maren', last => say(last, lines('ending.4'), undefined, done => { done.phase = 'won' }))))
}

export const STORY: Story = {
  start(g) {
    g.save.dir = 'up'
    const talk = (game: Game) => say(game, lines('intro.1', 'intro.2'), undefined, next => say(next, lines('moss.hello1', 'moss.hello2', 'moss.hello3'), 'moss'))
    // Out of the dark into the lantern room, the rain at the windows.
    if (g.quiet) return talk(g)
    cine(g, [{ fade: 'out', time: 0.01 }, { fade: 'in', time: 1.4 }, { wait: 0.4 }], talk)
  },
  talk,
  interact,
  bump,
  prize,
  scene,
  bossDown(g, foe) {
    if (foe.kind === 'king') g.ending = 2
  },
  ended(g) {
    say(g, lines('ending.1'), undefined, game => goTo(game, 'lamp', center(LAMP_SPOT), 'up', after => { after.scene = { id: 'relight', t: 0 } }))
  },
  canSpin: g => hasFlame(g, 'ember'),
  reflect: g => hasFlame(g, 'tide'),
  power: g => (hasFlame(g, 'stone') ? 2 : 1),
  beam: g => hasFlame(g, 'gale'),
  tick(g) {
    if (g.save.area !== 'over') return
    if (!flag(g, 'thornsBurnt') && tileAt(g, SPOTS.thorns.col, SPOTS.thorns.row) !== 'x') mark(g, 'thornsBurnt')
  },
}

export { AREAS }
