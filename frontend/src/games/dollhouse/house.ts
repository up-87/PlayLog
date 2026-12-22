/*
 * The dollhouse: rooms, the things in them, the dolls and what lies about, and what happens when a
 * thing is tapped or something is dropped on it. Nothing to win or lose: what is found on the way
 * goes into the sticker book. All state is plain data, kept as it is.
 *
 * Places are in house units: the house is 100 wide and [HEIGHT] high; a thing's x is its middle,
 * its y its bottom (where it stands), its size the height of its sign.
 */

export const HEIGHT = 102

export const ROOMS = ['attic', 'bedroom', 'kids', 'bath', 'living', 'kitchen', 'cellar', 'garden'] as const
export type RoomId = (typeof ROOMS)[number]
export type Box = { x: number; y: number; w: number; h: number }
export const ROOM_BOX: Record<RoomId, Box> = {
  attic: { x: 14, y: 12, w: 52, h: 18 },
  bedroom: { x: 6, y: 31, w: 24, h: 22 },
  kids: { x: 30, y: 31, w: 22, h: 22 },
  bath: { x: 52, y: 31, w: 22, h: 22 },
  living: { x: 6, y: 54, w: 38, h: 22 },
  kitchen: { x: 44, y: 54, w: 30, h: 22 },
  cellar: { x: 6, y: 79, w: 68, h: 21 },
  garden: { x: 74, y: 0, w: 26, h: 76 },
}
export const floorOf = (room: RoomId) => ROOM_BOX[room].y + ROOM_BOX[room].h

/** The room a point is in; outside the house it is the garden (above the ground) or nothing. */
export function roomAt(x: number, y: number): RoomId | undefined {
  for (const room of ROOMS) {
    if (room === 'garden') continue
    const box = ROOM_BOX[room]
    if (x >= box.x && x <= box.x + box.w && y >= box.y - 1 && y <= box.y + box.h + 1) return room
  }
  if (y <= 79 && (x >= 74 || x < 6)) return 'garden'
  return undefined
}

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const
export type Season = (typeof SEASONS)[number]

/** The dolls: their sign; their names are in games.json under `dollhouse.dolls.<index>`. */
export const DOLLS = ['👩', '👨', '👧', '👦', '👶', '👵', '🐕', '🐈'] as const
export const BABY = 4
export const DOG = 6
export const CAT = 7
export const HATS = ['🎩', '👒', '🧢', '👑', '🎀', '🌸'] as const

export type Doll = { who: number; x: number; y: number; seat?: string; hat?: number }
export type Loose = { id: number; sign: string; x: number; y: number; on?: string }

export const STICKERS = [
  'lights', 'sleep', 'flush', 'bubblebath', 'duck', 'brush', 'dressup', 'fashion', 'mirror', 'alarm', 'lullaby', 'toys', 'artist', 'key', 'treasure',
  'ghost', 'star', 'tree', 'spider', 'channels', 'party', 'cozy', 'tune', 'fish', 'bloom', 'parcel', 'snack', 'catFish', 'mouse', 'baker', 'toast',
  'tea', 'bat', 'train', 'honey', 'laundry', 'apple', 'snowman', 'bird', 'bone', 'letter', 'fireflies', 'seasons', 'curious', 'pet',
] as const
export type Sticker = (typeof STICKERS)[number]

export type House = {
  v: 1
  night: boolean
  season: Season
  lights: Partial<Record<RoomId, boolean>>
  /** What things remember: counters and switches by name. */
  flags: Record<string, number>
  dolls: Doll[]
  loose: Loose[]
  nextLoose: number
  found: Sticker[]
  tapped: string[]
  seasonsSeen: Season[]
  hatsWorn: number[]
  eaten: number
}

/** What a tap or a drop shows: a sign over a place, a sound, a sticker found, a thing moving, something that happens a little later. */
export type Fx =
  | { kind: 'say'; x: number; y: number; sign: string }
  | { kind: 'sound'; name: 'coin' | 'key' | 'open' | 'door' | 'push' | 'heart' | 'jump' | 'talk' | 'fall' | 'secret' | 'save' | 'swing' | 'alarm' | 'fire' | 'hook' }
  | { kind: 'note'; frequency: number }
  | { kind: 'sticker'; sticker: Sticker }
  | { kind: 'wiggle'; thing: string }
  | { kind: 'later'; ms: number; action: string }
  | { kind: 'fly'; sign: string; from: [number, number]; to: [number, number]; ms: number }

/** How a thing looks now: its sign, a smaller sign on it, a motion, a drawn box in place of a sign, or nothing (hidden). */
export type Look = { sign?: string; badge?: string; box?: 'fridge' | 'oven' | 'counter' | 'hole' | 'feeder' | 'washer' | 'fireplace' | 'window'; inner?: string; dim?: boolean; hidden?: boolean; anim?: 'rock' | 'spin' | 'shake' | 'float' | 'glow' }

export type Thing = {
  id: string
  room: RoomId
  x: number
  y: number
  size: number
  look: (h: House) => Look
  tap?: (h: House, fx: Fx[]) => void
  /** Whether a doll may sit or lie here, and how: a seat's place relative to the thing. */
  seat?: { dx: number; dy: number; lie?: boolean; many?: number }
  /** What dropping a loose thing here does; true if taken in. */
  take?: (h: House, item: Loose, fx: Fx[]) => boolean
  /** What dropping a doll here does, besides sitting it (true if it was handled). */
  meet?: (h: House, doll: Doll, fx: Fx[]) => boolean
}

const flag = (h: House, name: string) => h.flags[name] ?? 0
const bump = (h: House, name: string, by = 1) => (h.flags[name] = flag(h, name) + by)

export function find(h: House, sticker: Sticker, fx: Fx[]) {
  if (h.found.includes(sticker)) return
  h.found.push(sticker)
  fx.push({ kind: 'sticker', sticker }, { kind: 'sound', name: 'secret' })
}

export function spawn(h: House, sign: string, x: number, y: number): Loose {
  const item: Loose = { id: h.nextLoose++, sign, x, y }
  h.loose.push(item)
  // Not too much lying about: the oldest goes.
  if (h.loose.length > 30) h.loose.shift()
  return item
}

const lit = (h: House, room: RoomId) => (room === 'cellar' ? !!h.lights.cellar : !h.night || !!h.lights[room])
export const isLit = lit
const dollsIn = (h: House, room: RoomId) => h.dolls.filter(d => roomAt(d.x, d.y - 1) === room)
const seated = (h: House, seat: string) => h.dolls.filter(d => d.seat === seat)
const say = (fx: Fx[], thing: { x: number; y: number; size: number }, sign: string) => fx.push({ kind: 'say', x: thing.x, y: thing.y - thing.size - 1, sign })

const TV = ['🦁', '⚽', '🎤', '🌋', '🐧', '🚀']
const PICTURES = ['🌈', '🏠', '🐱', '🌻', '🦄']
const TOYS = ['🪀', '🪁', '🎈', '🧩', '🚂', '🦖', '🏀', '🪅', '🧸']
const FRIDGE = ['🍎', '🧀', '🥛', '🍓', '🥕', '🐟', '🍉']
const BAKES = ['🎂', '🍪', '🥧']
const GIFTS = ['🎁', '🧸', '🪀', '🎈', '🦖', '🪁']
/** Twinkle, twinkle: the piano's tune, a note a tap. */
const TUNE = [262, 262, 392, 392, 440, 440, 392, 349, 349, 330, 330, 294, 294, 262]

const lamp = (room: RoomId, x: number, y: number): Thing => ({
  id: `lamp-${room}`, room, x, y, size: 3.5,
  look: h => ({ sign: '💡', dim: !h.lights[room], anim: h.lights[room] ? 'glow' : undefined }),
  tap: (h, fx) => {
    h.lights[room] = !h.lights[room]
    fx.push({ kind: 'sound', name: 'talk' })
    if (h.night && ROOMS.filter(r => r !== 'garden').every(r => h.lights[r])) find(h, 'lights', fx)
  },
})

export const THINGS: readonly Thing[] = [
  // ---- the attic ----
  lamp('attic', 46, 16),
  { id: 'window', room: 'attic', x: 56, y: 24, size: 6, look: h => ({ box: 'window', inner: h.night ? '🌙' : '☁️' }) },
  {
    id: 'trunk', room: 'attic', x: 22, y: 30, size: 6,
    look: h => ({ sign: flag(h, 'trunk') ? '💎' : '🧳', badge: flag(h, 'trunk') ? undefined : '🔒' }),
    tap: (h, fx) => {
      if (h.night) {
        say(fx, { x: 22, y: 30, size: 6 }, '👻')
        fx.push({ kind: 'fly', sign: '👻', from: [22, 22], to: [40, 8], ms: 2200 }, { kind: 'sound', name: 'fall' })
        find(h, 'ghost', fx)
      } else if (!flag(h, 'trunk')) {
        fx.push({ kind: 'wiggle', thing: 'trunk' }, { kind: 'sound', name: 'push' })
        say(fx, { x: 22, y: 30, size: 6 }, '🔑❓')
      } else {
        say(fx, { x: 22, y: 30, size: 6 }, '✨')
        fx.push({ kind: 'sound', name: 'coin' })
      }
    },
    take: (h, item, fx) => {
      if (item.sign !== '🔑' || flag(h, 'trunk')) return false
      h.flags.trunk = 1
      fx.push({ kind: 'sound', name: 'open' })
      say(fx, { x: 22, y: 30, size: 6 }, '💎✨')
      find(h, 'treasure', fx)
      return true
    },
  },
  {
    id: 'horse', room: 'attic', x: 36, y: 30, size: 6, look: () => ({ sign: '🐴' }), seat: { dx: 0, dy: -2 },
    tap: (_, fx) => fx.push({ kind: 'wiggle', thing: 'horse' }, { kind: 'sound', name: 'swing' }),
  },
  {
    id: 'boxes', room: 'attic', x: 30, y: 30, size: 4.5, look: () => ({ sign: '📦' }),
    tap: (h, fx) => {
      fx.push({ kind: 'wiggle', thing: 'boxes' }, { kind: 'sound', name: 'push' })
      if (h.season === 'winter' && !flag(h, 'xmas')) {
        h.flags.xmas = 1
        spawn(h, '🎄', 40, 76)
        say(fx, { x: 30, y: 30, size: 4.5 }, '🎄')
        find(h, 'tree', fx)
      } else say(fx, { x: 30, y: 30, size: 4.5 }, ['🧦', '📷', '🪆', '📚'][bump(h, 'boxes') % 4]!)
    },
  },
  {
    id: 'telescope', room: 'attic', x: 62, y: 30, size: 6, look: () => ({ sign: '🔭' }),
    tap: (h, fx) => {
      if (h.night) {
        fx.push({ kind: 'fly', sign: '🌠', from: [98, 4], to: [70, 14], ms: 1400 }, { kind: 'sound', name: 'key' })
        find(h, 'star', fx)
      } else say(fx, { x: 62, y: 30, size: 6 }, '☁️')
    },
  },
  {
    id: 'web', room: 'attic', x: 17, y: 17, size: 4, look: () => ({ sign: '🕸️' }),
    tap: (h, fx) => {
      fx.push({ kind: 'fly', sign: '🕷️', from: [17, 14], to: [17, 26], ms: 1600 }, { kind: 'sound', name: 'hook' })
      find(h, 'spider', fx)
    },
  },

  // ---- the bedroom ----
  lamp('bedroom', 18, 36),
  {
    id: 'bed', room: 'bedroom', x: 11.5, y: 53, size: 8.5, look: () => ({ sign: '🛏️' }), seat: { dx: 0, dy: -3, lie: true, many: 2 },
    meet: (h, doll, fx) => {
      if (h.night && !h.lights.bedroom) {
        fx.push({ kind: 'say', x: doll.x, y: doll.y - 8, sign: '💤' })
        find(h, 'sleep', fx)
      }
      return false
    },
  },
  {
    id: 'clock', room: 'bedroom', x: 19, y: 53, size: 3, look: () => ({ sign: '⏰' }),
    tap: (h, fx) => {
      fx.push({ kind: 'wiggle', thing: 'clock' }, { kind: 'sound', name: 'alarm' })
      const sleepers = seated(h, 'bed')
      if (sleepers.length) {
        for (const doll of sleepers) {
          doll.seat = undefined
          doll.y = floorOf('bedroom')
          fx.push({ kind: 'say', x: doll.x, y: doll.y - 8, sign: '😲' })
        }
        find(h, 'alarm', fx)
      }
    },
  },
  {
    id: 'mirror', room: 'bedroom', x: 20, y: 47, size: 4, look: () => ({ sign: '🪞' }),
    tap: (_, fx) => say(fx, { x: 20, y: 47, size: 4 }, '✨'),
    meet: (h, doll, fx) => {
      fx.push({ kind: 'say', x: doll.x, y: doll.y - 8, sign: '✨😊✨' })
      find(h, 'mirror', fx)
      return false
    },
  },
  {
    id: 'wardrobe', room: 'bedroom', x: 26, y: 53, size: 7, look: () => ({ sign: '🚪', badge: '👗' }),
    tap: (_, fx) => fx.push({ kind: 'wiggle', thing: 'wardrobe' }, { kind: 'sound', name: 'door' }),
    meet: (h, doll, fx) => {
      if (doll.who >= DOG) return false
      doll.hat = ((doll.hat ?? -1) + 1) % (HATS.length + 1)
      if (doll.hat === HATS.length) doll.hat = undefined
      fx.push({ kind: 'sound', name: 'door' }, { kind: 'say', x: doll.x, y: doll.y - 9, sign: '✨' })
      if (doll.hat !== undefined) {
        find(h, 'dressup', fx)
        if (!h.hatsWorn.includes(doll.hat)) h.hatsWorn.push(doll.hat)
        if (h.hatsWorn.length === HATS.length) find(h, 'fashion', fx)
      }
      return true
    },
  },

  // ---- the children's room ----
  lamp('kids', 41, 36),
  {
    id: 'crib', room: 'kids', x: 34.5, y: 53, size: 5, look: h => ({ sign: '🧺', badge: seated(h, 'crib').length ? '🎶' : undefined }), seat: { dx: 0, dy: -1.5, many: 1 },
    meet: (h, doll, fx) => {
      if (doll.who === BABY) {
        fx.push({ kind: 'say', x: doll.x, y: doll.y - 8, sign: '🌙🎶' }, { kind: 'note', frequency: 523 }, { kind: 'later', ms: 300, action: 'lullaby' })
        find(h, 'lullaby', fx)
      }
      return false
    },
  },
  {
    id: 'toybox', room: 'kids', x: 41, y: 53, size: 5, look: () => ({ sign: '🧸' }),
    tap: (h, fx) => {
      const toy = TOYS[bump(h, 'toys') % TOYS.length]!
      spawn(h, toy, 41 + (flag(h, 'toys') % 3) * 2 - 2, 53)
      fx.push({ kind: 'wiggle', thing: 'toybox' }, { kind: 'sound', name: 'jump' })
      if (flag(h, 'toys') >= 5) find(h, 'toys', fx)
    },
  },
  {
    id: 'easel', room: 'kids', x: 48, y: 53, size: 6, look: h => ({ sign: '🖼️', badge: PICTURES[flag(h, 'easel') % PICTURES.length] }),
    tap: (h, fx) => {
      bump(h, 'easel')
      fx.push({ kind: 'sound', name: 'talk' })
      if (flag(h, 'easel') >= PICTURES.length) find(h, 'artist', fx)
    },
  },

  // ---- the bathroom ----
  lamp('bath', 63, 36),
  {
    id: 'tub', room: 'bath', x: 58, y: 53, size: 7.5, look: h => ({ sign: '🛁', badge: ['', '💧', '🫧'][flag(h, 'tub')] || undefined }), seat: { dx: 0, dy: -2, many: 2 },
    tap: (h, fx) => {
      h.flags.tub = (flag(h, 'tub') + 1) % 3
      fx.push({ kind: 'sound', name: flag(h, 'tub') ? 'push' : 'fall' })
    },
    meet: (h, doll, fx) => {
      if (flag(h, 'tub') === 2 && doll.who < DOG) {
        fx.push({ kind: 'say', x: doll.x, y: doll.y - 8, sign: '🫧😄' })
        find(h, 'bubblebath', fx)
      } else if (doll.who === CAT) fx.push({ kind: 'say', x: doll.x, y: doll.y - 8, sign: '😾' })
      return false
    },
    take: (h, item, fx) => {
      if (item.sign !== '🦆') return false
      item.x = 58 + ((h.nextLoose % 3) - 1) * 1.5
      item.y = 51.5
      item.on = 'tub'
      fx.push({ kind: 'sound', name: 'push' }, { kind: 'say', x: 58, y: 45, sign: '🦆💕' })
      find(h, 'duck', fx)
      return false
    },
  },
  {
    id: 'toilet', room: 'bath', x: 70, y: 53, size: 4.5, look: () => ({ sign: '🚽' }), seat: { dx: 0, dy: -1.5, many: 1 },
    tap: (h, fx) => {
      fx.push({ kind: 'wiggle', thing: 'toilet' }, { kind: 'sound', name: 'fall' }, { kind: 'say', x: 70, y: 46, sign: '🌀' })
      find(h, 'flush', fx)
    },
  },
  {
    id: 'brush', room: 'bath', x: 66, y: 44, size: 3, look: () => ({ sign: '🪥' }),
    tap: (h, fx) => {
      fx.push({ kind: 'sound', name: 'push' }, { kind: 'say', x: 66, y: 40, sign: '🫧✨' })
      find(h, 'brush', fx)
    },
  },
  {
    id: 'cabinet', room: 'bath', x: 70, y: 42, size: 4, look: () => ({ sign: '🧴' }),
    tap: (h, fx) => {
      fx.push({ kind: 'wiggle', thing: 'cabinet' }, { kind: 'sound', name: 'door' })
      spawn(h, h.loose.some(item => item.sign === '🦆') ? '🧼' : '🦆', 66, 53)
    },
  },

  // ---- the living room ----
  lamp('living', 25, 57),
  {
    id: 'door', room: 'living', x: 8.5, y: 76, size: 6.5, look: () => ({ sign: '🚪' }),
    tap: (h, fx) => {
      fx.push({ kind: 'sound', name: 'alarm' })
      if (h.loose.some(item => item.sign === '📦')) {
        say(fx, { x: 8.5, y: 76, size: 6.5 }, '🔔')
        return
      }
      fx.push({ kind: 'later', ms: 900, action: 'parcel' })
      say(fx, { x: 8.5, y: 76, size: 6.5 }, '🔔🔔')
    },
  },
  {
    id: 'sofa', room: 'living', x: 16.5, y: 76, size: 7.5, look: () => ({ sign: '🛋️' }), seat: { dx: 0, dy: -1.5, many: 3 },
    tap: (h, fx) => {
      bump(h, 'sofa')
      fx.push({ kind: 'wiggle', thing: 'sofa' }, { kind: 'sound', name: 'push' })
      if (flag(h, 'sofa') === 3 && !flag(h, 'key')) {
        h.flags.key = 1
        spawn(h, '🔑', 19, 76)
        say(fx, { x: 16.5, y: 76, size: 7.5 }, '🔑')
        find(h, 'key', fx)
      } else if (flag(h, 'sofa') % 4 === 0) {
        spawn(h, '🪙', 14 + Math.random() * 5, 76)
        fx.push({ kind: 'sound', name: 'coin' })
      }
    },
  },
  {
    id: 'radio', room: 'living', x: 12, y: 63, size: 3.5, look: h => ({ sign: '📻', anim: flag(h, 'radio') ? 'shake' : undefined }),
    tap: (h, fx) => {
      h.flags.radio = flag(h, 'radio') ? 0 : 1
      if (flag(h, 'radio')) fx.push({ kind: 'later', ms: 0, action: 'music' })
      fx.push({ kind: 'sound', name: 'talk' })
      checkParty(h, fx)
    },
  },
  {
    id: 'tv', room: 'living', x: 26, y: 76, size: 5.5, look: h => ({ sign: '📺', badge: flag(h, 'tv') ? TV[(flag(h, 'tv') - 1) % TV.length] : undefined }),
    tap: (h, fx) => {
      bump(h, 'tv')
      fx.push({ kind: 'sound', name: 'talk' })
      if (flag(h, 'tv') >= TV.length) find(h, 'channels', fx)
    },
  },
  {
    id: 'fishbowl', room: 'living', x: 26, y: 66, size: 3.5, look: () => ({ sign: '🐠' }),
    tap: (h, fx) => {
      fx.push({ kind: 'wiggle', thing: 'fishbowl' }, { kind: 'sound', name: 'push' }, { kind: 'say', x: 26, y: 61, sign: '·•·🐟' })
      find(h, 'fish', fx)
    },
  },
  {
    id: 'plant', room: 'living', x: 31, y: 76, size: 3.5, look: h => ({ sign: ['🌱', '🪴', '🌻'][Math.min(2, Math.floor(flag(h, 'plant') / 3))] }),
    tap: (h, fx) => {
      bump(h, 'plant')
      say(fx, { x: 31, y: 76, size: 3.5 }, '💧')
      fx.push({ kind: 'sound', name: 'push' })
      if (flag(h, 'plant') >= 6) find(h, 'bloom', fx)
    },
  },
  {
    id: 'piano', room: 'living', x: 35.5, y: 76, size: 5.5, look: () => ({ sign: '🎹' }), seat: { dx: -3, dy: 0, many: 1 },
    tap: (h, fx) => {
      const at = flag(h, 'piano') % TUNE.length
      fx.push({ kind: 'note', frequency: TUNE[at]! }, { kind: 'say', x: 35.5 + (at % 3) - 1, y: 69, sign: '🎵' })
      bump(h, 'piano')
      if (at === TUNE.length - 1) find(h, 'tune', fx)
    },
    meet: (_, doll, fx) => {
      fx.push({ kind: 'later', ms: 0, action: 'tune' }, { kind: 'say', x: doll.x, y: doll.y - 8, sign: '🎶' })
      return false
    },
  },
  {
    id: 'fireplace', room: 'living', x: 41, y: 76, size: 6, look: h => ({ box: 'fireplace', inner: flag(h, 'fire') ? '🔥' : '🪵' }),
    tap: (h, fx) => {
      h.flags.fire = flag(h, 'fire') ? 0 : 1
      fx.push({ kind: 'sound', name: flag(h, 'fire') ? 'fire' : 'push' })
      checkCozy(h, fx)
    },
  },

  // ---- the kitchen ----
  lamp('kitchen', 59, 57),
  {
    id: 'fridge', room: 'kitchen', x: 48, y: 76, size: 12, look: h => ({ box: 'fridge', inner: flag(h, 'fridge') ? 'open' : undefined }),
    tap: (h, fx) => {
      h.flags.fridge = flag(h, 'fridge') ? 0 : 1
      fx.push({ kind: 'sound', name: 'door' })
    },
  },
  {
    id: 'oven', room: 'kitchen', x: 55, y: 76, size: 7, look: h => ({ box: 'oven', inner: flag(h, 'oven') ? '🔥' : undefined }),
    tap: (h, fx) => {
      if (flag(h, 'oven')) return
      h.flags.oven = 1
      fx.push({ kind: 'sound', name: 'fire' }, { kind: 'later', ms: 3000, action: 'baked' })
    },
  },
  { id: 'counter', room: 'kitchen', x: 64, y: 76, size: 6, look: () => ({ box: 'counter' }) },
  {
    id: 'toaster', room: 'kitchen', x: 61, y: 70, size: 3.5, look: () => ({ sign: '🍞' }),
    tap: (h, fx) => {
      fx.push({ kind: 'wiggle', thing: 'toaster' }, { kind: 'sound', name: 'jump' })
      spawn(h, '🍞', 61, 70)
      find(h, 'toast', fx)
    },
  },
  {
    id: 'kettle', room: 'kitchen', x: 66.5, y: 70, size: 3.5, look: () => ({ sign: '🫖' }),
    tap: (h, fx) => {
      fx.push({ kind: 'say', x: 66.5, y: 65, sign: '♨️' }, { kind: 'sound', name: 'fire' })
      spawn(h, '☕', 64, 70)
      find(h, 'tea', fx)
    },
  },
  {
    id: 'bin', room: 'kitchen', x: 69.5, y: 76, size: 3.5, look: () => ({ sign: '🗑️' }),
    tap: (_, fx) => fx.push({ kind: 'wiggle', thing: 'bin' }),
    take: (_, __, fx) => {
      fx.push({ kind: 'sound', name: 'push' })
      return true
    },
  },
  {
    id: 'hole', room: 'kitchen', x: 72.6, y: 76, size: 2.5, look: h => ({ box: 'hole', inner: flag(h, 'hole') % 3 === 2 ? '🐭' : undefined }),
    tap: (h, fx) => {
      bump(h, 'hole')
      fx.push({ kind: 'sound', name: 'talk' })
    },
    take: (h, item, fx) => {
      if (item.sign !== '🧀') return false
      h.flags.hole = 2
      fx.push({ kind: 'say', x: 72, y: 72, sign: '🐭💕' }, { kind: 'sound', name: 'heart' })
      find(h, 'mouse', fx)
      return true
    },
  },

  // ---- the cellar ----
  {
    id: 'bulb', room: 'cellar', x: 40, y: 83, size: 3.5, look: h => ({ sign: '💡', dim: !h.lights.cellar, anim: h.lights.cellar ? 'glow' : undefined }),
    tap: (h, fx) => {
      h.lights.cellar = !h.lights.cellar
      fx.push({ kind: 'sound', name: 'talk' })
      if (h.night && ROOMS.filter(r => r !== 'garden').every(r => h.lights[r])) find(h, 'lights', fx)
    },
  },
  {
    id: 'eyes', room: 'cellar', x: 28, y: 89, size: 3, look: h => ({ sign: '👀', hidden: !!h.lights.cellar }),
    tap: (h, fx) => {
      fx.push({ kind: 'fly', sign: '🦇', from: [28, 88], to: [4, 70], ms: 1500 }, { kind: 'sound', name: 'swing' })
      find(h, 'bat', fx)
    },
  },
  {
    id: 'train', room: 'cellar', x: 16, y: 100, size: 5, look: () => ({ sign: '🚂' }),
    tap: (h, fx) => {
      fx.push({ kind: 'fly', sign: '🚂', from: [10, 97.5], to: [70, 97.5], ms: 2500 }, { kind: 'sound', name: 'alarm' })
      find(h, 'train', fx)
    },
  },
  {
    id: 'bike', room: 'cellar', x: 50, y: 100, size: 6, look: () => ({ sign: '🚲' }),
    tap: (_, fx) => fx.push({ kind: 'note', frequency: 1568 }, { kind: 'say', x: 50, y: 93, sign: '🛎️' }),
  },
  {
    id: 'shelf', room: 'cellar', x: 60, y: 92, size: 4, look: () => ({ sign: '🫙' }),
    tap: (h, fx) => {
      spawn(h, '🍯', 60, 100)
      fx.push({ kind: 'sound', name: 'push' })
      find(h, 'honey', fx)
    },
  },
  {
    id: 'washer', room: 'cellar', x: 68.5, y: 100, size: 6, look: h => ({ box: 'washer', anim: flag(h, 'wash') ? 'shake' : undefined }),
    tap: (h, fx) => {
      if (flag(h, 'wash')) return
      h.flags.wash = 1
      fx.push({ kind: 'sound', name: 'push' }, { kind: 'later', ms: 2500, action: 'washed' })
    },
  },

  // ---- the garden ----
  {
    id: 'sun', room: 'garden', x: 92, y: 13, size: 7, look: h => ({ sign: h.night ? '🌙' : '☀️', anim: 'float' }),
    tap: (h, fx) => {
      h.night = !h.night
      fx.push({ kind: 'sound', name: 'save' })
    },
  },
  {
    id: 'tree', room: 'garden', x: 93, y: 76, size: 13, look: h => ({ sign: { spring: '🌸', summer: '🌳', autumn: '🍂', winter: '🌲' }[h.season] }),
    tap: (h, fx) => {
      fx.push({ kind: 'wiggle', thing: 'tree' }, { kind: 'sound', name: 'push' })
      if (h.season === 'autumn') {
        spawn(h, '🍎', 88 + Math.random() * 8, 76)
        find(h, 'apple', fx)
      } else say(fx, { x: 93, y: 76, size: 13 }, { spring: '🌸', summer: '🐞', autumn: '🍁', winter: '❄️' }[h.season])
    },
  },
  {
    id: 'feeder', room: 'garden', x: 86, y: 62, size: 3.5, look: h => ({ box: 'feeder', inner: flag(h, 'bird') ? '🐦' : undefined }),
    tap: (h, fx) => fx.push({ kind: 'wiggle', thing: 'feeder' }, { kind: 'say', x: 86, y: 57, sign: flag(h, 'bird') ? '🎶' : '🍞❓' }),
    take: (h, item, fx) => {
      if (!['🍞', '🍪', '🍎'].includes(item.sign)) return false
      h.flags.bird = 1
      fx.push({ kind: 'note', frequency: 1318 }, { kind: 'say', x: 86, y: 57, sign: '🐦🎶' })
      find(h, 'bird', fx)
      return true
    },
  },
  {
    id: 'flowers', room: 'garden', x: 79, y: 76, size: 4, look: h => ({ sign: h.season === 'winter' ? (flag(h, 'snow') >= 3 ? '⛄' : '❄️') : { spring: '🌷', summer: '🌻', autumn: '🍁', winter: '' }[h.season] }),
    tap: (h, fx) => {
      if (h.season === 'winter') {
        bump(h, 'snow')
        fx.push({ kind: 'sound', name: 'push' })
        if (flag(h, 'snow') >= 3) find(h, 'snowman', fx)
      } else {
        fx.push({ kind: 'wiggle', thing: 'flowers' }, { kind: 'fly', sign: '🦋', from: [79, 72], to: [84, 40], ms: 2000 })
      }
    },
  },
  {
    id: 'mailbox', room: 'garden', x: 84.5, y: 76, size: 4.5, look: () => ({ sign: '📫' }),
    tap: (h, fx) => {
      fx.push({ kind: 'sound', name: 'door' }, { kind: 'say', x: 84.5, y: 70, sign: ['💌', '🖍️🏠', '🎨🌈', '✉️🐶'][bump(h, 'mail') % 4]! })
      find(h, 'letter', fx)
    },
  },
  {
    id: 'pond', room: 'garden', x: 88, y: 79, size: 3.5, look: h => ({ sign: h.night && h.season === 'summer' ? '✨' : h.season === 'winter' ? '🧊' : '🐸' }),
    tap: (h, fx) => {
      if (h.night && h.season === 'summer') {
        fx.push({ kind: 'fly', sign: '✨', from: [88, 76], to: [80, 50], ms: 2000 }, { kind: 'fly', sign: '✨', from: [88, 76], to: [96, 55], ms: 2400 })
        find(h, 'fireflies', fx)
      } else if (h.season !== 'winter') fx.push({ kind: 'fly', sign: '🐸', from: [88, 77], to: [82, 76], ms: 600 }, { kind: 'note', frequency: 196 })
      else fx.push({ kind: 'say', x: 88, y: 74, sign: '⛸️' })
    },
  },
  {
    id: 'dig', room: 'garden', x: 98, y: 77, size: 3, look: () => ({ sign: '🟫' }),
    tap: (h, fx) => {
      const dog = h.dolls.find(d => d.who === DOG)
      if (dog && roomAt(dog.x, dog.y - 1) === 'garden') {
        spawn(h, '🦴', 96, 76)
        fx.push({ kind: 'say', x: dog.x, y: dog.y - 7, sign: '🐾' }, { kind: 'sound', name: 'push' })
        find(h, 'bone', fx)
      } else fx.push({ kind: 'say', x: 98, y: 72, sign: '🪱' })
    },
  },
]

export const thingById = (id: string) => THINGS.find(thing => thing.id === id)

function checkParty(h: House, fx: Fx[]) {
  if (flag(h, 'radio') && dollsIn(h, 'living').filter(d => d.who < DOG).length >= 3) {
    fx.push({ kind: 'say', x: 25, y: 60, sign: '🪩💃🕺' })
    find(h, 'party', fx)
  }
}
function checkCozy(h: House, fx: Fx[]) {
  const cat = h.dolls.find(d => d.who === CAT)
  if (flag(h, 'fire') && cat && roomAt(cat.x, cat.y - 1) === 'living' && Math.abs(cat.x - 41) < 8) {
    fx.push({ kind: 'say', x: cat.x, y: cat.y - 6, sign: '😻💤' })
    find(h, 'cozy', fx)
  }
}

export function newHouse(): House {
  return {
    v: 1, night: false, season: 'summer', lights: {}, flags: {}, nextLoose: 1, found: [], tapped: [], seasonsSeen: ['summer'], hatsWorn: [], eaten: 0,
    dolls: [
      { who: 0, x: 62, y: 76 },
      { who: 1, x: 15, y: 74.5, seat: 'sofa' },
      { who: 2, x: 44.5, y: 53 },
      { who: 3, x: 81, y: 76 },
      { who: BABY, x: 38, y: 53 },
      { who: 5, x: 21, y: 76 },
      { who: DOG, x: 90, y: 76 },
      { who: CAT, x: 37, y: 76 },
    ],
    loose: [{ id: 0, sign: '🏀', x: 31.5, y: 53 }],
  }
}

/** Taps [thing]. */
export function tapThing(h: House, thing: Thing, fx: Fx[]) {
  if (thing.look(h).hidden) return
  if (!h.tapped.includes(thing.id)) {
    h.tapped.push(thing.id)
    if (THINGS.filter(t => t.tap).every(t => h.tapped.includes(t.id))) find(h, 'curious', fx)
  }
  thing.tap?.(h, fx)
}

/** Takes something out of the open fridge. */
export function takeFromFridge(h: House, index: number, fx: Fx[]) {
  const sign = FRIDGE[index % FRIDGE.length]!
  spawn(h, sign, 52 + (index % 3), 76)
  fx.push({ kind: 'sound', name: 'jump' })
}
export const FRIDGE_FOOD = FRIDGE

export function toggleNight(h: House, fx: Fx[]) {
  h.night = !h.night
  fx.push({ kind: 'sound', name: 'save' })
}
export function nextSeason(h: House, fx: Fx[]) {
  h.season = SEASONS[(SEASONS.indexOf(h.season) + 1) % SEASONS.length]!
  if (!h.seasonsSeen.includes(h.season)) h.seasonsSeen.push(h.season)
  if (h.seasonsSeen.length === SEASONS.length) find(h, 'seasons', fx)
  fx.push({ kind: 'sound', name: 'key' })
}

/** What happens a little after: the oven, the washer, the parcel at the door, a lullaby. */
export function later(h: House, action: string, fx: Fx[]) {
  switch (action) {
    case 'baked': {
      h.flags.oven = 0
      const bake = BAKES[(bump(h, 'bakes') - 1) % BAKES.length]!
      spawn(h, bake, 55, 76)
      fx.push({ kind: 'sound', name: 'coin' }, { kind: 'say', x: 55, y: 68, sign: bake })
      find(h, 'baker', fx)
      break
    }
    case 'washed':
      h.flags.wash = 0
      spawn(h, '🧦', 64, 100)
      fx.push({ kind: 'sound', name: 'coin' })
      find(h, 'laundry', fx)
      break
    case 'parcel':
      spawn(h, '📦', 11, 76)
      fx.push({ kind: 'sound', name: 'door' })
      break
  }
}

/** Taps something lying about: a parcel opens; the rest bounce. */
export function tapLoose(h: House, item: Loose, fx: Fx[]) {
  if (item.sign === '📦') {
    item.sign = GIFTS[bump(h, 'gifts') % GIFTS.length]!
    fx.push({ kind: 'sound', name: 'open' }, { kind: 'say', x: item.x, y: item.y - 5, sign: '🎉' })
    find(h, 'parcel', fx)
  } else fx.push({ kind: 'sound', name: 'jump' })
}

/** Taps a doll: it says how it is; a pet is petted. */
export function tapDoll(h: House, doll: Doll, fx: Fx[]) {
  const moods = doll.who === DOG ? ['🐾', '💕', '🦴❓'] : doll.who === CAT ? ['💕', '😺', '🐟❓'] : doll.who === BABY ? ['👶🍼', '😄', '🧸❓'] : ['😊', '👋', '🎵', '😄', '💭']
  const sign = moods[bump(h, `doll${doll.who}`) % moods.length]!
  fx.push({ kind: 'say', x: doll.x, y: doll.y - 8, sign }, { kind: 'sound', name: 'talk' })
  if (doll.who >= DOG) {
    fx.push({ kind: 'sound', name: 'heart' })
    find(h, 'pet', fx)
  }
}

const near = (thing: Thing, x: number, y: number) => {
  const cy = thing.y - thing.size / 2
  return Math.abs(x - thing.x) < thing.size * 0.6 && Math.abs(y - cy) < thing.size * 0.7
}

/** The place nearest [x], [y] to stand: on the floor of the room there, or in the garden. */
export function standAt(x: number, y: number): { x: number; y: number } {
  const room = roomAt(x, y) ?? roomAt(x, y - 3)
  if (!room) return { x: Math.max(2, Math.min(98, x)), y: y > 79 ? floorOf('cellar') : 76 }
  const box = ROOM_BOX[room]
  return { x: Math.max(box.x + 2, Math.min(box.x + box.w - 2, x)), y: floorOf(room) }
}

/** Drops [doll] at [x], [y]: on a seat if there is one free there, else on the floor; then what the place does. */
export function dropDoll(h: House, doll: Doll, x: number, y: number, fx: Fx[]) {
  doll.seat = undefined
  const thing = THINGS.find(t => (t.seat || t.meet) && near(t, x, y))
  if (thing?.meet?.(h, doll, fx)) {
    Object.assign(doll, standAt(thing.x - thing.size * 0.7, thing.y))
    return
  }
  if (thing?.seat && seated(h, thing.id).length < (thing.seat.many ?? 1)) {
    const index = seated(h, thing.id).length
    doll.seat = thing.id
    doll.x = thing.x + thing.seat.dx + (index - ((thing.seat.many ?? 1) - 1) / 2) * 2.5
    doll.y = thing.y + thing.seat.dy
    fx.push({ kind: 'sound', name: 'push' })
  } else {
    Object.assign(doll, standAt(x, y))
    fx.push({ kind: 'sound', name: 'jump' })
  }
  checkParty(h, fx)
  checkCozy(h, fx)
}

/** Drops [item] at [x], [y]: to a doll that eats it or plays with it, a thing that takes it, or the floor. */
export function dropLoose(h: House, item: Loose, x: number, y: number, fx: Fx[]) {
  item.on = undefined
  const doll = h.dolls.find(d => Math.abs(d.x - x) < 3 && y > d.y - 8 && y < d.y + 1)
  if (doll) {
    const food = ['🍎', '🧀', '🥛', '🍓', '🥕', '🍉', '🎂', '🍪', '🥧', '🍞', '☕', '🍯', '🐟', '🦴']
    if (food.includes(item.sign)) {
      if (item.sign === '🐟' && doll.who !== CAT) return dropLoose(h, item, x + 4, y, fx)
      if (item.sign === '🦴' && doll.who !== DOG) return dropLoose(h, item, x + 4, y, fx)
      h.loose = h.loose.filter(other => other !== item)
      h.eaten++
      fx.push({ kind: 'say', x: doll.x, y: doll.y - 8, sign: doll.who === CAT ? '😻' : doll.who === DOG ? '🐶💕' : '😋' }, { kind: 'sound', name: 'heart' })
      find(h, item.sign === '🐟' ? 'catFish' : 'snack', fx)
      return
    }
    fx.push({ kind: 'say', x: doll.x, y: doll.y - 8, sign: '🥰' }, { kind: 'sound', name: 'heart' })
  }
  const thing = THINGS.find(t => t.take && near(t, x, y))
  if (thing?.take?.(h, item, fx)) {
    h.loose = h.loose.filter(other => other !== item)
    return
  }
  if (item.on) return
  Object.assign(item, standAt(x, y))
}
