/*
 * Server Colony: a game of trade and building on a map of hexagonal tiles. Each tile yields a
 * resource when the dice show its number; nodes on a tile's corners collect it, data centres twice.
 * Cables run along the edges and lead to new corners. A 7 brings the hacker, who blocks a tile and
 * steals a card. The first to 10 uptime points on their own turn wins.
 *
 * Everything here works on a plain JSON game (it is saved as it is) and changes it in place. The
 * dice and the deck come from the seed and a count of draws, so a saved game goes on the same way.
 */
import { Random } from '../random'
import type { Level } from '../registry'

export type Res = 'fibre' | 'power' | 'coffee' | 'water' | 'silicon'
export const RESOURCES: readonly Res[] = ['fibre', 'power', 'coffee', 'water', 'silicon']
export type Hand = Record<Res, number>
export type Cost = Partial<Hand>

export type Build = 'cable' | 'node' | 'centre' | 'card'
export const COSTS: Record<Build, Cost> = {
  cable: { fibre: 1, power: 1 },
  node: { fibre: 1, power: 1, coffee: 1, water: 1 },
  centre: { coffee: 2, silicon: 3 },
  card: { silicon: 1, coffee: 1, water: 1 },
}
/** How many of each piece a player has. */
export const LIMITS = { cable: 15, node: 5, centre: 4 } as const

export type Card = 'firewall' | 'uptime' | 'crew' | 'drop' | 'scrape'
export const CARDS: readonly Card[] = ['firewall', 'uptime', 'crew', 'drop', 'scrape']
const DECK: Record<Card, number> = { firewall: 14, uptime: 5, crew: 2, drop: 2, scrape: 2 }

export const WIN = 10
export const PLAYERS = 4
/** Above this many cards in hand, a 7 costs half of them. */
export const HAND_LIMIT = 7
/** The longest cable and the biggest firewall need at least this much to count. */
export const LONGEST_MIN = 5
export const BIGGEST_MIN = 3

export type Port = Res | 'any'
export type Tile = { x: number; y: number; res: Res | null; num: number | null; corners: number[] }
export type Vertex = { x: number; y: number; tiles: number[]; edges: number[]; near: number[]; port: Port | null }
export type Edge = { a: number; b: number; port: Port | null }
export type Player = { bot: boolean; hand: Hand; cards: Card[]; fresh: Card[]; firewalls: number }

export type Phase =
  | { kind: 'setup'; step: number }
  | { kind: 'roll' }
  | { kind: 'discard'; owed: number[] }
  | { kind: 'hacker' }
  | { kind: 'steal'; victims: number[] }
  | { kind: 'main' }
  | { kind: 'crew'; left: number }
  | { kind: 'over'; winner: number }

export type EntryKind = 'rolled' | 'got' | 'built' | 'bought' | 'played' | 'hacker' | 'stole' | 'bank' | 'traded' | 'discarded' | 'longest' | 'biggest' | 'won'
/** What happened, for the bubbles at the seats and the log: [res] is what [p] got, [lost] what [p] gave. */
export type Entry = { id: number; p: number; kind: EntryKind; n?: number; res?: Cost; lost?: Cost; to?: number; build?: Build; card?: Card }

export type Game = {
  v: 1
  seed: string
  level: Level
  /** How many random numbers the game has drawn: the next comes from the seed and this. */
  draws: number
  tiles: Tile[]
  vertices: Vertex[]
  edges: Edge[]
  hacker: number
  /** Per corner: whose node or data centre stands there. */
  owner: (number | null)[]
  centre: boolean[]
  /** Per edge: whose cable runs there. */
  cable: (number | null)[]
  players: Player[]
  /** Who plays first; the turns go round from there. */
  start: number
  turn: number
  round: number
  phase: Phase
  /** Where the game goes once the hacker is done: before the roll (a firewall played first) or on with the turn. */
  resume: 'roll' | 'main'
  deck: Card[]
  dice: [number, number] | null
  longest: number | null
  biggest: number | null
  playedCard: boolean
  /** In the setup, the node just placed, whose cable comes next. */
  setupNode: number | null
  /** Trades a bot made with the bank this turn. */
  bankTrades: number
  log: Entry[]
  nextEntry: number
}

// ---- hands ----

export const emptyHand = (): Hand => ({ fibre: 0, power: 0, coffee: 0, water: 0, silicon: 0 })
export const handSize = (hand: Cost): number => RESOURCES.reduce((sum, res) => sum + (hand[res] ?? 0), 0)
export const canAfford = (hand: Hand, cost: Cost): boolean => RESOURCES.every(res => hand[res] >= (cost[res] ?? 0))
export const missing = (hand: Hand, cost: Cost): number => RESOURCES.reduce((sum, res) => sum + Math.max(0, (cost[res] ?? 0) - hand[res]), 0)
function pay(hand: Hand, cost: Cost) {
  for (const res of RESOURCES) hand[res] -= cost[res] ?? 0
}
function gain(hand: Hand, got: Cost) {
  for (const res of RESOURCES) hand[res] += got[res] ?? 0
}

// ---- the board ----

const SQ3 = Math.sqrt(3)
const TILE_KINDS: (Res | null)[] = [
  'fibre', 'fibre', 'fibre', 'fibre', 'power', 'power', 'power', 'power', 'coffee', 'coffee', 'coffee', 'coffee',
  'water', 'water', 'water', 'silicon', 'silicon', 'silicon', null,
]
const NUMBERS = [2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12]
const PORT_KINDS: Port[] = ['any', 'any', 'any', 'any', ...RESOURCES]

/** How often a number comes up, in 36ths: the dots under a tile's number. */
export const pips = (num: number | null): number => (num === null ? 0 : 6 - Math.abs(7 - num))

/** The map [seed] deals, whatever the level: tiles, their corners and edges, and the ports on the coast. */
export function makeBoard(seed: string): Pick<Game, 'tiles' | 'vertices' | 'edges' | 'hacker'> {
  const random = new Random(seed, 'colony|board')
  const coords: [number, number][] = []
  for (let r = -2; r <= 2; r++) for (let q = -2; q <= 2; q++) if (Math.abs(q + r) <= 2) coords.push([q, r])
  const kinds = random.shuffle(TILE_KINDS)
  const land = kinds.flatMap((kind, index) => (kind ? [index] : []))
  const neighbours = (a: number, b: number) => {
    const dq = coords[a]![0] - coords[b]![0]
    const dr = coords[a]![1] - coords[b]![1]
    return Math.abs(dq) + Math.abs(dr) + Math.abs(dq + dr) === 2
  }
  // A 6 and an 8 never lie side by side.
  let numbers = random.shuffle(NUMBERS)
  for (let tries = 0; tries < 500; tries++) {
    const hot = land.filter((_, i) => numbers[i] === 6 || numbers[i] === 8)
    if (!hot.some(a => hot.some(b => a < b && neighbours(a, b)))) break
    numbers = random.shuffle(NUMBERS)
  }
  const numberOf = new Map(land.map((tile, i) => [tile, numbers[i]!]))

  const vertices: Vertex[] = []
  const edges: (Edge & { tiles: number })[] = []
  const vertexAt = new Map<string, number>()
  const edgeAt = new Map<string, number>()
  const tiles: Tile[] = coords.map(([q, r], index) => {
    const x = SQ3 * (q + r / 2)
    const y = 1.5 * r
    const corners = [0, 1, 2, 3, 4, 5].map(i => {
      const angle = (Math.PI / 180) * (60 * i - 30)
      const cx = x + Math.cos(angle)
      const cy = y + Math.sin(angle)
      const key = `${Math.round(cx * 100)},${Math.round(cy * 100)}`
      let id = vertexAt.get(key)
      if (id === undefined) {
        id = vertices.push({ x: cx, y: cy, tiles: [], edges: [], near: [], port: null }) - 1
        vertexAt.set(key, id)
      }
      vertices[id]!.tiles.push(index)
      return id
    })
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % 6]!
      const key = a < b ? `${a}-${b}` : `${b}-${a}`
      let id = edgeAt.get(key)
      if (id === undefined) {
        id = edges.push({ a: Math.min(a, b), b: Math.max(a, b), port: null, tiles: 0 }) - 1
        edgeAt.set(key, id)
        vertices[a]!.edges.push(id)
        vertices[b]!.edges.push(id)
        vertices[a]!.near.push(b)
        vertices[b]!.near.push(a)
      }
      edges[id]!.tiles++
    })
    return { x, y, res: kinds[index]!, num: numberOf.get(index) ?? null, corners }
  })

  // Nine ports spread round the coast.
  const coast = edges
    .map((edge, id) => ({ edge, id }))
    .filter(({ edge }) => edge.tiles === 1)
    .map(({ edge, id }) => ({ id, angle: Math.atan2((vertices[edge.a]!.y + vertices[edge.b]!.y) / 2, (vertices[edge.a]!.x + vertices[edge.b]!.x) / 2) }))
    .sort((a, b) => a.angle - b.angle)
  const ports = random.shuffle(PORT_KINDS)
  ports.forEach((port, i) => {
    const edge = edges[coast[Math.floor((i * coast.length) / ports.length)]!.id]!
    edge.port = port
    vertices[edge.a]!.port = port
    vertices[edge.b]!.port = port
  })
  return { tiles, vertices, edges: edges.map(({ a, b, port }) => ({ a, b, port })), hacker: kinds.indexOf(null) }
}

// ---- a new game ----

/** A new game of [seed] at [level]: seat 0 is the reader, unless [allBots] (as the tests play it). */
export function newGame(seed: string, level: Level, allBots = false): Game {
  const board = makeBoard(seed)
  const random = new Random(seed, `colony|deal|${level}`)
  const deck = random.shuffle(CARDS.flatMap(card => Array<Card>(DECK[card]).fill(card)))
  const start = random.int(PLAYERS)
  return {
    v: 1,
    seed,
    level,
    draws: 0,
    ...board,
    owner: board.vertices.map(() => null),
    centre: board.vertices.map(() => false),
    cable: board.edges.map(() => null),
    players: Array.from({ length: PLAYERS }, (_, seat) => ({ bot: allBots || seat > 0, hand: emptyHand(), cards: [], fresh: [], firewalls: 0 })),
    start,
    turn: start,
    round: 0,
    phase: { kind: 'setup', step: 0 },
    resume: 'main',
    deck,
    dice: null,
    longest: null,
    biggest: null,
    playedCard: false,
    setupNode: null,
    bankTrades: 0,
    log: [],
    nextEntry: 0,
  }
}

function draw(game: Game): Random {
  return new Random(game.seed, `colony|${game.level}|${game.draws++}`)
}

function note(game: Game, entry: Omit<Entry, 'id'>) {
  game.log.push({ id: game.nextEntry++, ...entry })
  if (game.log.length > 400) game.log.splice(0, game.log.length - 400)
}

// ---- who acts ----

/** Whose setup placement it is: round the table, then back the other way. */
export function setupPlayer(game: Game): number {
  const step = game.phase.kind === 'setup' ? game.phase.step : 0
  const offset = step < PLAYERS ? step : 2 * PLAYERS - 1 - step
  return (game.start + offset) % PLAYERS
}

/** Who has to act now; in a discard, the first who still owes cards. */
export function actor(game: Game): number {
  if (game.phase.kind === 'setup') return setupPlayer(game)
  if (game.phase.kind === 'discard') {
    const owing = game.phase.owed.findIndex(count => count > 0)
    return owing < 0 ? game.turn : owing
  }
  return game.turn
}

// ---- counting ----

export const piecesLeft = (game: Game, p: number, piece: 'cable' | 'node' | 'centre'): number =>
  LIMITS[piece] -
  (piece === 'cable' ? game.cable.filter(owner => owner === p).length : game.owner.filter((owner, v) => owner === p && game.centre[v] === (piece === 'centre')).length)

/** [p]'s uptime points; [shown] leaves out the uptime cards nobody else sees. */
export function points(game: Game, p: number, shown = false): number {
  let total = 0
  game.owner.forEach((owner, v) => {
    if (owner === p) total += game.centre[v] ? 2 : 1
  })
  if (game.longest === p) total += 2
  if (game.biggest === p) total += 2
  if (!shown) {
    const player = game.players[p]!
    total += [...player.cards, ...player.fresh].filter(card => card === 'uptime').length
  }
  return total
}

/** The longest run of [p]'s cables, which another's node breaks. */
export function cableLength(game: Game, p: number): number {
  let best = 0
  const used = new Set<number>()
  const walk = (v: number, length: number) => {
    best = Math.max(best, length)
    if (length > 0 && game.owner[v] !== null && game.owner[v] !== p) return
    for (const e of game.vertices[v]!.edges) {
      if (game.cable[e] !== p || used.has(e)) continue
      used.add(e)
      const edge = game.edges[e]!
      walk(edge.a === v ? edge.b : edge.a, length + 1)
      used.delete(e)
    }
  }
  game.cable.forEach((owner, e) => {
    if (owner !== p) return
    walk(game.edges[e]!.a, 0)
    walk(game.edges[e]!.b, 0)
  })
  return best
}

/** How many of a resource [p] gives the bank for one: 4, 3 at a 3:1 port, 2 at that resource's port. */
export function ratio(game: Game, p: number, res: Res): number {
  let best = 4
  game.owner.forEach((owner, v) => {
    if (owner !== p) return
    const port = game.vertices[v]!.port
    if (port === res) best = 2
    else if (port === 'any') best = Math.min(best, 3)
  })
  return best
}

// ---- where pieces may go ----

const free = (game: Game, v: number) => game.owner[v] === null && game.vertices[v]!.near.every(n => game.owner[n] === null)

export function legalSetupNodes(game: Game): number[] {
  return game.vertices.flatMap((_, v) => (free(game, v) ? [v] : []))
}

export function legalSetupCables(game: Game): number[] {
  if (game.setupNode === null) return []
  return game.vertices[game.setupNode]!.edges.filter(e => game.cable[e] === null)
}

export function legalNodes(game: Game, p: number): number[] {
  return game.vertices.flatMap((vertex, v) => (free(game, v) && vertex.edges.some(e => game.cable[e] === p) ? [v] : []))
}

export function legalCables(game: Game, p: number): number[] {
  const reaches = (v: number) => game.owner[v] === p || (game.owner[v] === null && game.vertices[v]!.edges.some(e => game.cable[e] === p))
  return game.edges.flatMap((edge, e) => (game.cable[e] === null && (reaches(edge.a) || reaches(edge.b)) ? [e] : []))
}

export function legalCentres(game: Game, p: number): number[] {
  return game.owner.flatMap((owner, v) => (owner === p && !game.centre[v] ? [v] : []))
}

/** The tiles the hacker may move to: any but where it is. */
export function hackerTiles(game: Game): number[] {
  return game.tiles.flatMap((_, t) => (t === game.hacker ? [] : [t]))
}

// ---- the setup ----

export function placeSetupNode(game: Game, v: number) {
  if (game.phase.kind !== 'setup' || game.setupNode !== null || !free(game, v)) return
  const p = setupPlayer(game)
  game.owner[v] = p
  game.setupNode = v
  note(game, { p, kind: 'built', build: 'node' })
  if (game.phase.step >= PLAYERS) {
    // The second node yields its tiles at once.
    const got: Cost = {}
    for (const t of game.vertices[v]!.tiles) {
      const res = game.tiles[t]!.res
      if (res) got[res] = (got[res] ?? 0) + 1
    }
    gain(game.players[p]!.hand, got)
    if (handSize(got)) note(game, { p, kind: 'got', res: got })
  }
}

export function placeSetupCable(game: Game, e: number) {
  if (game.phase.kind !== 'setup' || !legalSetupCables(game).includes(e)) return
  const p = setupPlayer(game)
  game.cable[e] = p
  game.setupNode = null
  note(game, { p, kind: 'built', build: 'cable' })
  const step = game.phase.step + 1
  if (step < 2 * PLAYERS) game.phase = { kind: 'setup', step }
  else {
    game.phase = { kind: 'roll' }
    game.turn = game.start
    game.round = 1
  }
}

// ---- a turn ----

export function rollDice(game: Game, fixed?: [number, number]) {
  if (game.phase.kind !== 'roll') return
  const random = draw(game)
  const dice: [number, number] = fixed ?? [random.between(1, 6), random.between(1, 6)]
  game.dice = dice
  const sum = dice[0] + dice[1]
  note(game, { p: game.turn, kind: 'rolled', n: sum })
  if (sum === 7) {
    const owed = game.players.map(player => (handSize(player.hand) > HAND_LIMIT ? Math.floor(handSize(player.hand) / 2) : 0))
    owed.forEach((count, p) => {
      if (count && game.players[p]!.bot) {
        discard(game, p, botDiscard(game, p, count), true)
        owed[p] = 0
      }
    })
    game.resume = 'main'
    game.phase = owed.some(count => count > 0) ? { kind: 'discard', owed } : { kind: 'hacker' }
    return
  }
  const gains = game.players.map((): Cost => ({}))
  game.tiles.forEach((tile, t) => {
    if (tile.num !== sum || t === game.hacker || !tile.res) return
    for (const v of tile.corners) {
      const owner = game.owner[v]
      if (owner === null) continue
      gains[owner]![tile.res] = (gains[owner]![tile.res] ?? 0) + (game.centre[v] ? 2 : 1)
    }
  })
  gains.forEach((got, p) => {
    if (!handSize(got)) return
    gain(game.players[p]!.hand, got)
    note(game, { p, kind: 'got', res: got })
  })
  game.phase = { kind: 'main' }
}

/** [p] gives up [cards] to a 7; [direct] for a bot, done in the roll itself. */
export function discard(game: Game, p: number, cards: Cost, direct = false) {
  const hand = game.players[p]!.hand
  if (!canAfford(hand, cards)) return
  if (!direct) {
    if (game.phase.kind !== 'discard' || handSize(cards) !== game.phase.owed[p]) return
    game.phase.owed[p] = 0
  }
  pay(hand, cards)
  note(game, { p, kind: 'discarded', n: handSize(cards), lost: cards })
  if (game.phase.kind === 'discard' && game.phase.owed.every(count => count === 0)) game.phase = { kind: 'hacker' }
}

/** Those [p] may steal from with the hacker on [tile]: others with a building there and a card in hand. */
export function victimsAt(game: Game, tile: number, p: number): number[] {
  const victims = new Set<number>()
  for (const v of game.tiles[tile]!.corners) {
    const owner = game.owner[v]
    if (owner !== null && owner !== p && handSize(game.players[owner]!.hand) > 0) victims.add(owner)
  }
  return [...victims].sort((a, b) => a - b)
}

export function moveHacker(game: Game, tile: number) {
  if (game.phase.kind !== 'hacker' || tile === game.hacker || !game.tiles[tile]) return
  game.hacker = tile
  note(game, { p: game.turn, kind: 'hacker', n: tile })
  const victims = victimsAt(game, tile, game.turn)
  if (victims.length === 1) {
    game.phase = { kind: 'steal', victims }
    steal(game, victims[0]!)
  } else if (victims.length) game.phase = { kind: 'steal', victims }
  else game.phase = { kind: game.resume }
}

export function steal(game: Game, victim: number) {
  if (game.phase.kind !== 'steal' || !game.phase.victims.includes(victim)) return
  const hand = game.players[victim]!.hand
  const cards = RESOURCES.flatMap(res => Array<Res>(hand[res]).fill(res))
  if (cards.length) {
    const res = draw(game).pick(cards)
    hand[res]--
    game.players[game.turn]!.hand[res]++
    note(game, { p: game.turn, kind: 'stole', to: victim, res: { [res]: 1 } })
  }
  game.phase = { kind: game.resume }
}

export function canBuild(game: Game, p: number, build: Build): boolean {
  if (game.phase.kind !== 'main' || game.turn !== p || !canAfford(game.players[p]!.hand, COSTS[build])) return false
  if (build === 'card') return game.deck.length > 0
  if (build === 'cable') return piecesLeft(game, p, 'cable') > 0 && legalCables(game, p).length > 0
  if (build === 'node') return piecesLeft(game, p, 'node') > 0 && legalNodes(game, p).length > 0
  return piecesLeft(game, p, 'centre') > 0 && legalCentres(game, p).length > 0
}

/** The current player builds [build] at [at] (a corner, or an edge for a cable), or buys a card. */
export function build(game: Game, build: Build, at = -1) {
  const p = game.turn
  if (!canBuild(game, p, build)) return
  const player = game.players[p]!
  if (build === 'card') {
    pay(player.hand, COSTS.card)
    player.fresh.push(game.deck.pop()!)
    note(game, { p, kind: 'bought', lost: COSTS.card })
  } else if (build === 'cable') {
    if (!legalCables(game, p).includes(at)) return
    pay(player.hand, COSTS.cable)
    game.cable[at] = p
    note(game, { p, kind: 'built', build, lost: COSTS.cable })
  } else if (build === 'node') {
    if (!legalNodes(game, p).includes(at)) return
    pay(player.hand, COSTS.node)
    game.owner[at] = p
    note(game, { p, kind: 'built', build, lost: COSTS.node })
  } else {
    if (!legalCentres(game, p).includes(at)) return
    pay(player.hand, COSTS.centre)
    game.centre[at] = true
    note(game, { p, kind: 'built', build, lost: COSTS.centre })
  }
  awards(game)
  checkWin(game)
}

/** A free cable of the crew card. */
export function buildFreeCable(game: Game, e: number) {
  if (game.phase.kind !== 'crew' || !legalCables(game, game.turn).includes(e)) return
  game.cable[e] = game.turn
  note(game, { p: game.turn, kind: 'built', build: 'cable' })
  const left = game.phase.left - 1
  game.phase = left > 0 && legalCables(game, game.turn).length && piecesLeft(game, game.turn, 'cable') > 0 ? { kind: 'crew', left } : { kind: 'main' }
  awards(game)
  checkWin(game)
}

/** The cards [p] may play now: not one bought this turn, one a turn, a firewall also before the roll. */
export function playable(game: Game, p: number): Card[] {
  if (game.turn !== p || game.playedCard) return []
  const kind = game.phase.kind
  return [...new Set(game.players[p]!.cards)].filter(card => card !== 'uptime' && (kind === 'main' || (kind === 'roll' && card === 'firewall')))
}

/** Plays [card]; [res] names the two resources of a supply drop, or the one a scrape takes. */
export function playCard(game: Game, card: Card, res: Res[] = []) {
  const p = game.turn
  if (!playable(game, p).includes(card)) return
  const player = game.players[p]!
  if ((card === 'drop' && res.length !== 2) || (card === 'scrape' && res.length !== 1)) return
  player.cards.splice(player.cards.indexOf(card), 1)
  game.playedCard = true
  note(game, { p, kind: 'played', card })
  if (card === 'firewall') {
    player.firewalls++
    game.resume = game.phase.kind === 'roll' ? 'roll' : 'main'
    game.phase = { kind: 'hacker' }
    awards(game)
    checkWin(game)
  } else if (card === 'crew') {
    if (legalCables(game, p).length && piecesLeft(game, p, 'cable') > 0) game.phase = { kind: 'crew', left: 2 }
  } else if (card === 'drop') {
    const got: Cost = {}
    for (const each of res) got[each] = (got[each] ?? 0) + 1
    gain(player.hand, got)
    note(game, { p, kind: 'got', res: got })
  } else {
    const taken = res[0]!
    let total = 0
    game.players.forEach((other, o) => {
      if (o === p || !other.hand[taken]) return
      total += other.hand[taken]
      note(game, { p: o, kind: 'discarded', n: other.hand[taken], lost: { [taken]: other.hand[taken] } })
      other.hand[taken] = 0
    })
    player.hand[taken] += total
    if (total) note(game, { p, kind: 'got', res: { [taken]: total } })
  }
}

/** [p] trades with the bank: [give] of one resource, as many as the ratio for each one of [get]. */
export function bankTrade(game: Game, p: number, give: Res, get: Cost): boolean {
  const wanted = handSize(get)
  const cost = ratio(game, p, give) * wanted
  const hand = game.players[p]!.hand
  if (game.phase.kind !== 'main' || game.turn !== p || !wanted || hand[give] < cost || (get[give] ?? 0) > 0) return false
  hand[give] -= cost
  gain(hand, get)
  note(game, { p, kind: 'bank', lost: { [give]: cost }, res: get })
  return true
}

/** [p] gives [give] to [other] for [get]. */
export function trade(game: Game, p: number, other: number, give: Cost, get: Cost): boolean {
  const mine = game.players[p]!.hand
  const theirs = game.players[other]!.hand
  if (game.phase.kind !== 'main' || game.turn !== p || p === other || !canAfford(mine, give) || !canAfford(theirs, get)) return false
  if (!handSize(give) || !handSize(get)) return false
  pay(mine, give)
  gain(theirs, give)
  pay(theirs, get)
  gain(mine, get)
  note(game, { p, kind: 'traded', to: other, lost: give, res: get })
  return true
}

export function endTurn(game: Game) {
  if (game.phase.kind !== 'main') return
  const player = game.players[game.turn]!
  player.cards.push(...player.fresh)
  player.fresh = []
  game.playedCard = false
  game.bankTrades = 0
  game.dice = null
  game.turn = (game.turn + 1) % PLAYERS
  if (game.turn === game.start) game.round++
  game.phase = { kind: 'roll' }
}

/** Hands the longest cable and the biggest firewall to whoever holds them now. */
function awards(game: Game) {
  const lengths = game.players.map((_, p) => cableLength(game, p))
  const longest = Math.max(...lengths)
  const before = game.longest
  if (longest < LONGEST_MIN) game.longest = null
  else if (game.longest === null || lengths[game.longest] !== longest) {
    const top = lengths.flatMap((length, p) => (length === longest ? [p] : []))
    game.longest = top.length === 1 ? top[0]! : game.longest !== null && lengths[game.longest]! >= longest ? game.longest : null
  }
  if (game.longest !== before && game.longest !== null) note(game, { p: game.longest, kind: 'longest' })

  const p = game.turn
  const walls = game.players[p]!.firewalls
  if (walls >= BIGGEST_MIN && game.biggest !== p && (game.biggest === null || walls > game.players[game.biggest]!.firewalls)) {
    game.biggest = p
    note(game, { p, kind: 'biggest' })
  }
}

function checkWin(game: Game) {
  if (game.phase.kind === 'over') return
  if (points(game, game.turn) >= WIN) {
    game.phase = { kind: 'over', winner: game.turn }
    note(game, { p: game.turn, kind: 'won', n: points(game, game.turn) })
  }
}

// ---- the bots ----

/** What [p] collects per resource, in 36ths a roll. */
function production(game: Game, p: number): Hand {
  const made = emptyHand()
  game.owner.forEach((owner, v) => {
    if (owner !== p) return
    for (const t of game.vertices[v]!.tiles) {
      const tile = game.tiles[t]!
      if (tile.res) made[tile.res] += pips(tile.num) * (game.centre[v] ? 2 : 1)
    }
  })
  return made
}

/** How good corner [v] would be for [p]: what it yields, new resources, a port. */
function siteScore(game: Game, v: number, p: number, made = production(game, p)): number {
  let score = 0
  const seen = new Set<Res>()
  for (const t of game.vertices[v]!.tiles) {
    const tile = game.tiles[t]!
    if (!tile.res) continue
    const yields = pips(tile.num) * (t === game.hacker ? 0.5 : 1)
    score += yields * (made[tile.res] < 4 ? 1.25 : 1)
    if (!made[tile.res] && !seen.has(tile.res)) score += 1.5
    seen.add(tile.res)
  }
  const port = game.vertices[v]!.port
  if (port === 'any') score += 1
  else if (port) score += made[port] + game.vertices[v]!.tiles.reduce((sum, t) => sum + (game.tiles[t]!.res === port ? pips(game.tiles[t]!.num) : 0), 0) >= 5 ? 2.5 : 0.5
  return score
}

/** The best of [options] by [score]; an easy bot often takes one of the good ones instead. */
function choose<T>(game: Game, options: readonly T[], score: (option: T) => number): T | undefined {
  if (!options.length) return undefined
  const ranked = options.map(option => ({ option, score: score(option) })).sort((a, b) => b.score - a.score)
  const spread = game.level === 'easy' ? 6 : game.level === 'medium' ? 2 : 1
  return ranked[draw(game).int(Math.min(spread, ranked.length))]!.option
}

function bestSetupNode(game: Game, p: number): number {
  const made = production(game, p)
  return choose(game, legalSetupNodes(game), v => siteScore(game, v, p, made))!
}

/** The value of a cable at [e] for [p]: the best free corner it leads to, near ones counting more. */
function cableTarget(game: Game, p: number, e: number, made: Hand): number {
  const edge = game.edges[e]!
  let best = 0
  for (const end of [edge.a, edge.b]) {
    if (game.owner[end] !== null && game.owner[end] !== p) continue
    if (free(game, end)) best = Math.max(best, siteScore(game, end, p, made))
    for (const next of game.vertices[end]!.near) {
      if (next !== edge.a && next !== edge.b && free(game, next)) best = Math.max(best, siteScore(game, next, p, made) * 0.7)
    }
  }
  return best
}

function bestSetupCable(game: Game, p: number): number {
  const made = production(game, p)
  return choose(game, legalSetupCables(game), e => cableTarget(game, p, e, made))!
}

/** The cable [p] would build now; none when it leads nowhere worth it. */
function bestCable(game: Game, p: number): number | undefined {
  const made = production(game, p)
  const options = legalCables(game, p)
  const best = choose(game, options, e => cableTarget(game, p, e, made))
  if (best === undefined) return undefined
  if (cableTarget(game, p, best, made) > 0) return best
  // Nowhere left to build: a hard bot still runs for the longest cable.
  return game.level === 'hard' && game.longest !== p ? best : undefined
}

/** How much [p] wants each resource now, for trades and discards. */
function wants(game: Game, p: number): Hand {
  const hand = game.players[p]!.hand
  const weight: Hand = { fibre: 1, power: 1, coffee: 1, water: 1, silicon: 1 }
  const goals: Cost[] = []
  if (piecesLeft(game, p, 'node') > 0 && legalNodes(game, p).length) goals.push(COSTS.node)
  else goals.push(COSTS.cable)
  if (legalCentres(game, p).length && piecesLeft(game, p, 'centre') > 0) goals.push(COSTS.centre)
  goals.push(COSTS.card)
  goals.slice(0, 2).forEach((cost, rank) => {
    for (const res of RESOURCES) {
      const short = (cost[res] ?? 0) - hand[res]
      if (short > 0) weight[res] += short * (rank === 0 ? 1 : 0.6)
    }
  })
  for (const res of RESOURCES) if (hand[res] >= 4) weight[res] *= 0.6
  return weight
}

const worth = (weights: Hand, cards: Cost) => RESOURCES.reduce((sum, res) => sum + weights[res] * (cards[res] ?? 0), 0)

function botDiscard(game: Game, p: number, count: number): Cost {
  const hand = { ...game.players[p]!.hand }
  const weight = wants(game, p)
  const dropped: Cost = {}
  for (let i = 0; i < count; i++) {
    const res = RESOURCES.filter(each => hand[each] > 0).sort((a, b) => hand[b] / weight[b] - hand[a] / weight[a])[0]!
    hand[res]--
    dropped[res] = (dropped[res] ?? 0) + 1
  }
  return dropped
}

/** Whether bot [p] takes the offer of the player whose turn it is: it gets [give] and pays [get]. */
export function botAccepts(game: Game, p: number, give: Cost, get: Cost): boolean {
  if (!game.players[p]!.bot || !handSize(give) || !handSize(get) || !canAfford(game.players[p]!.hand, get)) return false
  const leader = points(game, game.turn, true)
  if (leader >= (game.level === 'hard' ? 7 : game.level === 'medium' ? 8 : WIN)) return false
  const weight = wants(game, p)
  const margin = worth(weight, give) - worth(weight, get)
  return margin >= (game.level === 'easy' ? -0.5 : game.level === 'medium' ? 0.1 : 0.6)
}

function botHackerTile(game: Game): number {
  const p = game.turn
  return choose(game, hackerTiles(game), t => {
    let score = 0
    for (const v of game.tiles[t]!.corners) {
      const owner = game.owner[v]
      if (owner === null) continue
      const weight = (game.centre[v] ? 2 : 1) * pips(game.tiles[t]!.num)
      score += owner === p ? -3 * weight : weight * (1 + points(game, owner, true) / 4) * (game.players[owner]!.bot ? 1 : 1.1)
    }
    return score
  })!
}

function botVictim(game: Game, victims: number[]): number {
  return [...victims].sort((a, b) => points(game, b, true) - points(game, a, true) || handSize(game.players[b]!.hand) - handSize(game.players[a]!.hand))[0]!
}

function hackerOnMe(game: Game, p: number) {
  return game.tiles[game.hacker]!.corners.some(v => game.owner[v] === p)
}

function botPlayCard(game: Game): boolean {
  const p = game.turn
  const cards = playable(game, p)
  if (!cards.length) return false
  const player = game.players[p]!
  if (cards.includes('firewall')) {
    const walls = player.firewalls + 1
    const takesBiggest = walls >= BIGGEST_MIN && game.biggest !== p && (game.biggest === null || walls > game.players[game.biggest]!.firewalls)
    if (hackerOnMe(game, p) || (game.phase.kind === 'main' && takesBiggest && game.level !== 'easy')) {
      playCard(game, 'firewall')
      return true
    }
  }
  if (game.phase.kind !== 'main') return false
  if (cards.includes('drop')) {
    const weight = wants(game, p)
    const ranked = [...RESOURCES].sort((a, b) => weight[b] - weight[a])
    playCard(game, 'drop', weight[ranked[0]!] >= weight[ranked[1]!] + 1 ? [ranked[0]!, ranked[0]!] : [ranked[0]!, ranked[1]!])
    return true
  }
  if (cards.includes('scrape') && game.level !== 'easy') {
    const held = (res: Res) => game.players.reduce((sum, other, o) => sum + (o === p ? 0 : other.hand[res]), 0)
    const res = [...RESOURCES].sort((a, b) => held(b) - held(a))[0]!
    if (held(res) >= 3) {
      playCard(game, 'scrape', [res])
      return true
    }
  }
  if (cards.includes('crew') && bestCable(game, p) !== undefined) {
    playCard(game, 'crew')
    return true
  }
  return false
}

/** One trade with the bank towards [goal], from what the goal itself does not need. */
function botBank(game: Game, goal: Cost): boolean {
  const p = game.turn
  const limit = game.level === 'easy' ? 1 : game.level === 'medium' ? 2 : 3
  if (game.bankTrades >= limit) return false
  const hand = game.players[p]!.hand
  if (missing(hand, goal) > (game.level === 'hard' ? 2 : 1)) return false
  const short = RESOURCES.find(res => hand[res] < (goal[res] ?? 0))
  if (!short) return false
  const spare = RESOURCES.filter(res => res !== short && hand[res] - (goal[res] ?? 0) >= ratio(game, p, res)).sort((a, b) => hand[b] - (goal[b] ?? 0) - (hand[a] - (goal[a] ?? 0)))[0]
  if (!spare) return false
  game.bankTrades++
  return bankTrade(game, p, spare, { [short]: 1 })
}

/** One step of a bot's turn after the roll; false when it has nothing more to do. */
function botMain(game: Game): boolean {
  const p = game.turn
  const hand = game.players[p]!.hand
  if (botPlayCard(game)) return true
  const made = production(game, p)
  if (canBuild(game, p, 'centre')) {
    build(game, 'centre', choose(game, legalCentres(game, p), v => siteScore(game, v, p, made))!)
    return true
  }
  const sites = piecesLeft(game, p, 'node') > 0 ? legalNodes(game, p) : []
  if (canBuild(game, p, 'node')) {
    build(game, 'node', choose(game, sites, v => siteScore(game, v, p, made))!)
    return true
  }
  // Cables when there is nowhere to build a node yet, or plenty to spare.
  if (canBuild(game, p, 'cable') && (!sites.length || (hand.fibre >= 3 && hand.power >= 3) || missing(hand, COSTS.node) > 2)) {
    const e = bestCable(game, p)
    if (e !== undefined) {
      build(game, 'cable', e)
      return true
    }
  }
  const centres = piecesLeft(game, p, 'centre') > 0 ? legalCentres(game, p) : []
  const goal = sites.length ? COSTS.node : centres.length && missing(hand, COSTS.centre) <= 2 ? COSTS.centre : COSTS.card
  if (canBuild(game, p, 'card') && (goal === COSTS.card || missing(hand, goal) > 1 || handSize(hand) > HAND_LIMIT)) {
    build(game, 'card')
    return true
  }
  return botBank(game, goal) || (sites.length === 0 && centres.length > 0 && botBank(game, COSTS.centre))
}

/** One step of the bot whose move it is, as the table shows them one by one. */
export function botStep(game: Game) {
  const phase = game.phase
  const p = actor(game)
  if (!game.players[p]!.bot) return
  switch (phase.kind) {
    case 'setup':
      if (game.setupNode === null) placeSetupNode(game, bestSetupNode(game, p))
      else placeSetupCable(game, bestSetupCable(game, p))
      return
    case 'roll':
      if (!botPlayCard(game)) rollDice(game)
      return
    case 'hacker':
      moveHacker(game, botHackerTile(game))
      return
    case 'steal':
      steal(game, botVictim(game, phase.victims))
      return
    case 'crew': {
      const e = bestCable(game, p) ?? legalCables(game, p)[0]
      if (e === undefined) game.phase = { kind: 'main' }
      else buildFreeCable(game, e)
      return
    }
    case 'main':
      if (!botMain(game)) endTurn(game)
      return
    default:
  }
}
