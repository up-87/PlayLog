import { area, ask, center, DT, flag, give, goTo, has, mark, say, type Game, type Line, type Npc, type Spot, type Story } from '../quest/engine'
import { cine, type Beat } from '../quest/cine'
import { SPOTS } from './overworld'
import { KERNEL_START, START, type Chip } from './world'

/**
 * Kernel Quest's story: the Kernel split into three chips by Null, once the Grid's own garbage
 * collector, who came to think every value unused; Echo, booted by old Sudo to win them back; and
 * the processes of the Grid, each knowing a little about where to go next.
 */
const lines = (...keys: string[]): Line[] => keys.map(key => ({ key }))
const chips = (g: Game) => g.save.prizes as Chip[]
const hasChip = (g: Game, chip: Chip) => chips(g).includes(chip)
const changed = (g: Game, s: Spot) => g.save.changed[`over:${s.col},${s.row}`] !== undefined

/** What to do next, for the map and for those who ask: a line, and where on the Grid it is. */
export function goal(g: Game): { key: string; spot?: Spot } {
  if (!has(g, 'sword')) return { key: 'goal.sudo', spot: SPOTS.sudoDoor }
  if (!has(g, 'shield')) return { key: 'goal.archivist', spot: SPOTS.studyDoor }
  if (!hasChip(g, 'logic')) return { key: 'goal.cache', spot: SPOTS.cacheDoor }
  if (!hasChip(g, 'memory')) return flag(g, 'blue:over') ? { key: 'goal.archive', spot: SPOTS.archiveDoor } : { key: 'goal.orb', spot: SPOTS.orb }
  if (!hasChip(g, 'power')) return changed(g, SPOTS.chips) ? { key: 'goal.firewall', spot: SPOTS.firewallDoor } : { key: 'goal.chips', spot: SPOTS.chips }
  if (g.save.area !== 'kernel') return { key: 'goal.kernel', spot: SPOTS.kernelDoor }
  return { key: 'goal.null' }
}

function talk(g: Game, npc: Npc) {
  const n = chips(g).length
  const pick = (...keys: string[]) => keys[Math.min(keys.length - 1, n)]!
  switch (npc.id) {
    case 'sudo':
      if (!has(g, 'sword')) return say(g, lines('sudo.first1', 'sudo.first2', 'sudo.first3'), 'sudo', game => give(game, 'blade'))
      return say(g, [{ key: goal(g).key.replace('goal.', 'sudo.') }], 'sudo')
    case 'archivist':
      if (!has(g, 'sword')) return say(g, lines('archivist.early'), 'archivist')
      if (!has(g, 'shield')) return say(g, lines('archivist.hello1', 'archivist.hello2'), 'archivist', game => give(game, 'checksum'))
      if (hasChip(g, 'memory') && !flag(g, 'record')) return say(g, lines('archivist.record1', 'archivist.record2', 'archivist.record3'), 'archivist', game => mark(game, 'record'))
      return say(g, lines(pick('archivist.cache', 'archivist.archive', 'archivist.firewall', 'archivist.kernel')), 'archivist')
    case 'vendor': return openShop(g)
    case 'cron': return say(g, lines(pick('cron.0', 'cron.1', 'cron.2', 'cron.3')), 'cron')
    case 'fork':
      if (flag(g, 'mouse') && !flag(g, 'mouseThanks')) return say(g, lines('fork.thanks'), 'fork', game => { mark(game, 'mouseThanks'); give(game, 'piece') })
      return say(g, lines(flag(g, 'mouse') ? 'fork.later' : 'fork.lost'), 'fork')
    case 'mouse':
      return say(g, lines('mouse.found'), undefined, game => {
        mark(game, 'mouse')
        game.sounds.push('secret')
        say(game, lines('mouse.home'))
      })
    case 'mousehome': return say(g, lines('mouse.squeak'))
    case 'kilo':
      if (hasChip(g, 'logic') && !has(g, 'glove')) return say(g, lines('kilo.grip1', 'kilo.grip2'), 'kilo', game => give(game, 'grip'))
      return say(g, lines(has(g, 'glove') ? 'kilo.later' : 'kilo.first'), 'kilo')
    case 'defrag':
      if (hasChip(g, 'memory') && !has(g, 'flippers')) return say(g, lines('defrag.codec1', 'defrag.codec2'), 'defrag', game => give(game, 'codec'))
      return say(g, lines(has(g, 'flippers') ? 'defrag.later' : 'defrag.first'), 'defrag')
    case 'porter': return say(g, lines(has(g, 'boomerang') ? 'porter.ping' : 'porter.first'), 'porter')
  }
}

const PRICES = { repair: 10, bombs: 25, cell: 120 }

function openShop(g: Game) {
  const options: Line[] = [{ key: 'shop.repair', values: { price: PRICES.repair } }]
  const offers: ('repair' | 'bombs' | 'cell' | 'leave')[] = ['repair']
  if (has(g, 'bomb')) { options.push({ key: 'shop.bombs', values: { price: PRICES.bombs } }); offers.push('bombs') }
  if (!flag(g, 'cell')) { options.push({ key: 'shop.cell', values: { price: PRICES.cell } }); offers.push('cell') }
  options.push({ key: 'shop.leave' })
  offers.push('leave')
  ask(g, [{ key: 'shop.hello', values: { bits: g.save.shells } }], 'vendor', options, (game, choice) => {
    const offer = offers[choice]!
    if (offer === 'leave') return say(game, lines('shop.bye'), 'vendor')
    const price = PRICES[offer]
    if (game.save.shells < price) return say(game, lines('shop.poor'), 'vendor')
    game.save.shells -= price
    game.sounds.push('coin')
    game.dirty = true
    if (offer === 'repair') game.save.hp = game.save.maxHp
    if (offer === 'bombs') game.save.bombs = Math.min(30, game.save.bombs + 10)
    if (offer === 'cell') { mark(game, 'cell'); game.save.maxHp += 2; game.save.hp = game.save.maxHp }
    say(game, lines(`shop.bought.${offer}`), 'vendor')
  })
}

const atSpot = (at: Spot, s: Spot) => at.col === s.col && at.row === s.row
const atSeal = (g: Game, at: Spot) => g.save.area === 'over' && (atSpot(at, SPOTS.kernelDoor) || atSpot(at, { col: SPOTS.kernelDoor.col + 1, row: SPOTS.kernelDoor.row }))

/** The Kernel's seal: three slots, a chip for each. */
function seal(g: Game): boolean {
  if (chips(g).length < 3) say(g, [{ key: 'seal.locked', values: { chips: chips(g).length } }])
  else say(g, lines('seal.open'), undefined, game => {
    // The three chips leave Echo, find their places in the seal, and it opens in a flash.
    const door = { x: (SPOTS.kernelDoor.col + 1) * 16, y: SPOTS.kernelDoor.row * 16 + 8 }
    const kinds = ['logic', 'memory', 'power'] as const
    cine(game, [
      ...kinds.map((chip, i): Beat => ({ add: { id: chip, look: `icon:${chip}`, x: game.save.x + (i - 1) * 10, y: game.save.y - 4, dir: 'down' } })),
      { all: [{ sound: 'secret' }, ...kinds.map((chip, i): Beat => ({ move: chip, to: { x: door.x + (i - 1) * 12, y: door.y + 14 }, time: 0.9 + i * 0.2, arc: 26 }))] },
      { all: kinds.map((chip, i): Beat => ({ orbit: chip, around: door, from: 16, to: 3, turns: 1.5 + i * 0.25, time: 1.3 })) },
      ...kinds.map((chip): Beat => ({ remove: chip })),
      { all: [{ flash: 1 }, { shake: 0.5 }, { sound: 'boom' }, { effect: 'ring', at: door }] },
      { wait: 0.8 },
    ], after => goTo(after, 'kernel', center(KERNEL_START.at), 'up', inside => {
      if (!flag(inside, 'nullSpoke')) { mark(inside, 'nullSpoke'); say(inside, lines('null.1', 'null.2'), 'null') }
    }))
  })
  return true
}

/** Walking into something that will not give way: what it is, and a hint at what would move it. */
function bump(g: Game, at: Spot, char: string): boolean {
  if (atSeal(g, at)) return seal(g)
  const hints: Record<string, string> = { R: 'corrupt', P: 'pegs', r: 'block', c: 'cracked' }
  const hint = hints[char]
  if (!hint) return false
  if (char === 'P' && g.save.area !== 'over') return false
  if (char === 'r' && has(g, 'glove')) return false
  const have = { R: has(g, 'bomb'), c: has(g, 'bomb'), P: has(g, 'boomerang'), r: false }[char as 'R']
  say(g, lines(`hints.${hint}${have ? 'Have' : ''}`))
  return true
}

function interact(g: Game, at: Spot, char: string): boolean {
  if (char === 'L' && atSeal(g, at)) return seal(g)
  return false
}

/** The master's chip taken: Echo carries it, and the sector lets it go home. */
function prize(g: Game, chip: string) {
  const exit = Object.values(area(g).warps)[0]!
  const left = 3 - chips(g).length
  const next: Line = left > 0 ? { key: 'chips.more', values: { left } } : { key: 'chips.all' }
  say(g, [{ key: `chips.${chip}` }, { key: `chips.${chip}Power` }, next], undefined, game => goTo(game, exit.area, center(exit.at), 'down'))
}

/** The Grid boots again: rings of light go out over the board, then the last words. */
function scene(g: Game) {
  const sc = g.scene!
  const before = sc.t
  sc.t += DT
  const at = (moment: number) => before < moment && sc.t >= moment
  for (const moment of [0.3, 1.1, 1.9]) if (at(moment)) g.sounds.push('secret')
  if (at(2.8)) { g.sounds.push('heart'); g.shake = 0.3; mark(g, 'booted') }
  if (sc.t < 4.2) return
  g.scene = undefined
  say(g, lines('ending.2', 'ending.3'), undefined, game => say(game, lines('sudo.end1', 'sudo.end2'), 'sudo', last => say(last, lines('ending.4'), undefined, done => { done.phase = 'won' })))
}

/**
 * The first boot: the view on the Kernel's island; Null comes down on it and splits it, the three
 * chips fly off to their sectors; then down to the plaza, where Echo starts up.
 */
function intro(g: Game) {
  if (g.quiet) return say(g, lines('intro.1', 'intro.2', 'intro.3'))
  const kernel = { x: (SPOTS.kernelDoor.col + 1) * 16, y: SPOTS.kernelDoor.row * 16 + 20 }
  const hero = { x: g.save.x, y: g.save.y }
  const away = { logic: SPOTS.cacheDoor, memory: SPOTS.archiveDoor, power: SPOTS.firewallDoor }
  const chipsOut = Object.entries(away).map(([chip, spot]) => {
    const dx = spot.col * 16 - kernel.x
    const dy = spot.row * 16 - kernel.y
    const d = Math.hypot(dx, dy)
    return { chip, to: { x: kernel.x + (dx / d) * 150, y: kernel.y + (dy / d) * 90 + 30 } }
  })
  cine(g, [
    { fade: 'out', time: 0.01 },
    { pan: kernel, time: 0.01 },
    { add: { id: 'kernel', look: 'icon:kernel', x: kernel.x, y: kernel.y, dir: 'down' } },
    { fade: 'in', time: 1 },
    { say: lines('intro.1') },
    { add: { id: 'null', look: 'foe:null', x: kernel.x, y: kernel.y - 90, dir: 'down' } },
    { all: [{ move: 'null', to: { x: kernel.x, y: kernel.y - 22 }, time: 1.4 }, { sound: 'boss' }] },
    { wait: 0.4 },
    { all: [{ flash: 1 }, { shake: 0.7 }, { sound: 'boom' }, { remove: 'kernel' }, { effect: 'ring', at: kernel }] },
    ...chipsOut.map(({ chip }): Beat => ({ add: { id: chip, look: `icon:${chip}`, x: kernel.x, y: kernel.y, dir: 'down' } })),
    { all: chipsOut.map(({ chip, to }): Beat => ({ move: chip, to, time: 1.1, arc: 30 })) },
    ...chipsOut.map(({ chip }): Beat => ({ remove: chip })),
    { all: [{ move: 'null', to: { x: kernel.x + 40, y: kernel.y - 120 }, time: 0.9 }, { sound: 'hurt' }] },
    { remove: 'null' },
    { say: lines('intro.2') },
    { pan: hero, time: 2.2 },
    { all: [{ flash: 0.8 }, { sound: 'secret' }, { effect: 'ring', at: 'hero' }, { face: 'hero', dir: 'down' }] },
    { wait: 0.6 },
    { say: lines('intro.3') },
  ])
}

export const STORY: Story = {
  start(g) {
    g.save.dir = 'up'
    // The ping lights beacon nodes it passes: Kernel's sectors have no fire.
    mark(g, 'rangFire')
    intro(g)
  },
  talk,
  interact,
  bump,
  prize,
  scene,
  warp(g, warp) {
    if (has(g, 'sword') || warp.area === 'inside' || warp.area === 'over') return true
    say(g, lines('noBlade'))
    return false
  },
  bossDown(g, foe) {
    if (foe.kind === 'null') g.ending = 2
  },
  ended(g) {
    say(g, lines('ending.1'), undefined, game => goTo(game, 'over', center(START.at), 'up', after => { after.scene = { id: 'boot', t: 0 } }))
  },
  canSpin: g => hasChip(g, 'logic'),
  reflect: g => hasChip(g, 'memory'),
  power: g => (hasChip(g, 'power') ? 2 : 1),
  beam: () => true,
}
