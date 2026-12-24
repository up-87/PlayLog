/**
 * Clover Cove's catalogue: the animals one can be and who may move in, the critters, fish and
 * fossils to find, the fruit, and the furniture Burl sells, with what each fetches. Names are
 * looked up in the texts by these ids.
 */

export type Species = 'cat' | 'pup' | 'bunny' | 'bear' | 'fox' | 'duck' | 'sheep' | 'frog' | 'mouse' | 'koala'
export const SPECIES: readonly Species[] = ['cat', 'pup', 'bunny', 'bear', 'fox', 'duck', 'sheep', 'frog', 'mouse', 'koala']

/** How someone looks: their kind, their fur (or feathers), their shirt. */
export type Looks = { sp: Species; fur: string; shirt: string }

export const FURS = ['#f4d6a8', '#e8a868', '#c87848', '#8a5a3a', '#f8f4ec', '#b8b8c0', '#5a5a64', '#f4b8c8', '#a8d8a0', '#a8c8f0']
export const SHIRTS = ['#f06a6a', '#f4a84a', '#f4d84a', '#7ac86a', '#5ab8d8', '#6a8ae8', '#b87ae0', '#f48ac0', '#f8f4ec', '#4a4a58']

/** The neighbours who may live in a village: four move into each, chosen by its seed. */
export type Villager = { id: string; looks: Looks; mood: 'peppy' | 'lazy' | 'smug' | 'grumpy' | 'sweet' }
export const VILLAGERS: readonly Villager[] = [
  { id: 'juniper', looks: { sp: 'bunny', fur: '#f8f4ec', shirt: '#f48ac0' }, mood: 'peppy' },
  { id: 'biscuit', looks: { sp: 'pup', fur: '#e8a868', shirt: '#5ab8d8' }, mood: 'lazy' },
  { id: 'fennel', looks: { sp: 'fox', fur: '#e87a3a', shirt: '#7ac86a' }, mood: 'smug' },
  { id: 'marlow', looks: { sp: 'bear', fur: '#8a5a3a', shirt: '#f4d84a' }, mood: 'grumpy' },
  { id: 'pippa', looks: { sp: 'duck', fur: '#f4e070', shirt: '#6a8ae8' }, mood: 'sweet' },
  { id: 'clover', looks: { sp: 'sheep', fur: '#f8f4ec', shirt: '#a8d8a0' }, mood: 'sweet' },
  { id: 'tadley', looks: { sp: 'frog', fur: '#7ac86a', shirt: '#f4a84a' }, mood: 'lazy' },
  { id: 'nutmeg', looks: { sp: 'mouse', fur: '#b8b8c0', shirt: '#f06a6a' }, mood: 'peppy' },
  { id: 'eucy', looks: { sp: 'koala', fur: '#9a9aa8', shirt: '#b87ae0' }, mood: 'smug' },
  { id: 'tabitha', looks: { sp: 'cat', fur: '#5a5a64', shirt: '#f4d84a' }, mood: 'grumpy' },
]

/** Burl the badger, who keeps the shop in every village and at the plaza. */
export const BURL: Looks = { sp: 'bear', fur: '#6a6a70', shirt: '#3a6a4a' }

export type Fruit = 'apple' | 'pear' | 'peach' | 'cherry' | 'orange' | 'coconut'
export const FRUITS: readonly Fruit[] = ['apple', 'pear', 'peach', 'cherry', 'orange']
export const FRUIT_COLOR: Record<Fruit, string> = { apple: '#e8403a', pear: '#c8d84a', peach: '#f8a890', cherry: '#c81a3a', orange: '#f8941a', coconut: '#8a5a32' }

export const FLOWER_COLORS = ['#f04a5a', '#f8d83a', '#f8f8f8', '#f88ac8', '#8a6af0', '#f8903a']

/** A critter or fish: where and when it shows, how rare it is (1 common to 4 rare) and what Burl pays. */
export type Critter = { id: string; price: number; rare: number; hours: [number, number]; where: 'flower' | 'tree' | 'air' | 'water' | 'ground' | 'sea' | 'river' | 'pond'; size?: number; color: string }

export const BUGS: readonly Critter[] = [
  { id: 'cabbage', price: 60, rare: 1, hours: [6, 18], where: 'flower', color: '#f8f8e8' },
  { id: 'monarch', price: 140, rare: 2, hours: [7, 17], where: 'flower', color: '#f8901a' },
  { id: 'bluewing', price: 300, rare: 3, hours: [8, 16], where: 'air', color: '#3a8af8' },
  { id: 'ladybird', price: 100, rare: 1, hours: [7, 19], where: 'flower', color: '#e8302a' },
  { id: 'bee', price: 120, rare: 2, hours: [8, 17], where: 'flower', color: '#f8c81a' },
  { id: 'dragonfly', price: 180, rare: 2, hours: [8, 19], where: 'air', color: '#3ac8b8' },
  { id: 'cicada', price: 220, rare: 2, hours: [8, 17], where: 'tree', color: '#5a8a4a' },
  { id: 'stag', price: 900, rare: 4, hours: [17, 23], where: 'tree', color: '#4a2a1a' },
  { id: 'firefly', price: 300, rare: 2, hours: [19, 4], where: 'air', color: '#d8f86a' },
  { id: 'moth', price: 130, rare: 1, hours: [19, 4], where: 'air', color: '#c8b898' },
  { id: 'cricket', price: 90, rare: 1, hours: [17, 5], where: 'ground', color: '#6a5a3a' },
  { id: 'snail', price: 250, rare: 3, hours: [0, 24], where: 'ground', color: '#c8a87a' },
]

export const FISH: readonly Critter[] = [
  { id: 'minnow', price: 60, rare: 1, hours: [0, 24], where: 'river', size: 1, color: '#8a9aa8' },
  { id: 'carp', price: 160, rare: 1, hours: [0, 24], where: 'pond', size: 3, color: '#a88a5a' },
  { id: 'koi', price: 900, rare: 4, hours: [16, 9], where: 'pond', size: 4, color: '#f86a3a' },
  { id: 'trout', price: 300, rare: 2, hours: [4, 21], where: 'river', size: 3, color: '#8aa86a' },
  { id: 'catfish', price: 400, rare: 3, hours: [16, 9], where: 'pond', size: 4, color: '#5a5a4a' },
  { id: 'goldfish', price: 1100, rare: 4, hours: [9, 16], where: 'river', size: 1, color: '#f8a81a' },
  { id: 'sardine', price: 80, rare: 1, hours: [0, 24], where: 'sea', size: 2, color: '#9ab8c8' },
  { id: 'mackerel', price: 160, rare: 1, hours: [0, 24], where: 'sea', size: 3, color: '#4a7aa8' },
  { id: 'seabass', price: 300, rare: 2, hours: [0, 24], where: 'sea', size: 5, color: '#6a7a8a' },
  { id: 'octopus', price: 700, rare: 3, hours: [0, 24], where: 'sea', size: 3, color: '#e85a5a' },
  { id: 'sunfish', price: 2600, rare: 4, hours: [4, 21], where: 'sea', size: 6, color: '#b8c8d8' },
  { id: 'eel', price: 650, rare: 3, hours: [16, 9], where: 'river', size: 4, color: '#3a3a2a' },
]

export const FOSSILS: readonly { id: string; price: number }[] = [
  { id: 'ammonite', price: 1100 }, { id: 'trilobite', price: 1300 }, { id: 'amber', price: 1200 }, { id: 'tooth', price: 1600 },
  { id: 'fern', price: 900 }, { id: 'skull', price: 3000 }, { id: 'egg', price: 2200 }, { id: 'claw', price: 1800 },
]

/** Furniture: its footprint, where it may stand, the shapes are in draw.ts by [id]. */
export type Furniture = { id: string; price: number; color: string; outdoor?: boolean; flat?: boolean; buy?: boolean; sit?: boolean }
export const FURNITURE: readonly Furniture[] = [
  { id: 'chair', price: 500, color: '#c8905a', buy: true, sit: true },
  { id: 'table', price: 800, color: '#b8804a', buy: true },
  { id: 'bed', price: 1800, color: '#f4b8c8', buy: true },
  { id: 'lamp', price: 600, color: '#f8e8a8', buy: true },
  { id: 'plant', price: 400, color: '#5aa84a', buy: true, outdoor: true },
  { id: 'shelf', price: 1200, color: '#9a6a3a', buy: true },
  { id: 'rug', price: 700, color: '#d86a5a', buy: true, flat: true },
  { id: 'sofa', price: 2200, color: '#6a9ad8', buy: true, sit: true },
  { id: 'stool', price: 300, color: '#e8c05a', buy: true, outdoor: true, sit: true },
  { id: 'clock', price: 1400, color: '#a8784a', buy: true },
  { id: 'bench', price: 1500, color: '#a87048', buy: true, outdoor: true, sit: true },
  { id: 'lantern', price: 1000, color: '#3a3a44', buy: true, outdoor: true },
  { id: 'parasol', price: 1600, color: '#f86a6a', buy: true, outdoor: true },
  { id: 'birdhouse', price: 900, color: '#e8d0a0', buy: true, outdoor: true },
  { id: 'musicbox', price: 2500, color: '#d8a8e8', buy: true },
  { id: 'tank', price: 3000, color: '#8ad8f8' },
  { id: 'snowman', price: 2000, color: '#f8f8f8', outdoor: true },
  { id: 'hammock', price: 2400, color: '#f8d870', outdoor: true },
  { id: 'telescope', price: 2800, color: '#4a5a8a', outdoor: true },
  { id: 'pinwheel', price: 600, color: '#5ac8f8', outdoor: true },
]
export const furniture = (id: string) => FURNITURE.find(each => each.id === id)

export const WALLS = ['#f4ecd8', '#d8ecd0', '#d0e0f4', '#f8d8e0', '#e8dcc8', '#c8b8e0']
export const FLOORS = ['#c8905a', '#e8d8b8', '#a8c098', '#8a6a5a', '#d8b0b0', '#b0b8c8']

/** Daily things: how many weeds, shells and buried fossils a village gets each new day. */
export const DAILY = { weeds: 6, shells: 5, fossils: 3, rockHits: 3 }

/**
 * Prices of what is not a critter, fish, fossil or furniture. A sale fetches the price; buying
 * furniture costs [Furniture.price]; seeds and saplings cost what is listed under [SHOP_EXTRAS].
 */
export const PRICES: Record<string, number> = {
  apple: 100, pear: 100, peach: 100, cherry: 100, orange: 100, coconut: 250,
  shell: 120, branch: 10, stone: 75, iron: 375, weed: 10, flower: 80, sapling: 200, bulb: 60,
  wall: 300, floor: 300,
}
/** What Burl sells besides furniture: saplings, bulbs of each flower colour, wallpaper and floors. */
export const SHOP_EXTRAS: readonly { id: string; price: number }[] = [
  { id: 'sapling', price: 640 },
  ...FLOWER_COLORS.map((_, c) => ({ id: `bulb:${c}`, price: 240 })),
  ...WALLS.map((_, c) => ({ id: `wall:${c}`, price: 1200 })),
  ...FLOORS.map((_, c) => ({ id: `floor:${c}`, price: 1200 })),
]

/** What [id] (an item's id, e.g. "fish:carp", "f:chair", "apple") fetches at Burl's. */
export function priceOf(id: string): number {
  const [kind, name] = id.includes(':') ? (id.split(':') as [string, string]) : ['', id]
  if (kind === 'bug') return BUGS.find(bug => bug.id === name)?.price ?? 0
  if (kind === 'fish') return FISH.find(fish => fish.id === name)?.price ?? 0
  if (kind === 'fossil') return FOSSILS.find(fossil => fossil.id === name)?.price ?? 0
  if (kind === 'f') return Math.round((furniture(name)?.price ?? 0) / 4)
  if (kind === 'flower') return PRICES.flower!
  if (kind === 'bulb') return PRICES.bulb!
  if (kind === 'wall' || kind === 'floor') return PRICES[kind]!
  if (kind === 'sapling') return PRICES.sapling!
  return PRICES[name] ?? 0
}

/** Whether [hour] (0–23) lies in [hours], which may run over midnight. */
export const inHours = (hour: number, [from, to]: readonly [number, number]) => (from <= to ? hour >= from && hour < to : hour >= from || hour < to)

const ICONS: Record<string, string> = {
  apple: '🍎', pear: '🍐', peach: '🍑', cherry: '🍒', orange: '🍊', coconut: '🥥', shell: '🐚', branch: '🪵', stone: '🪨', iron: '🔩', weed: '🌿', sapling: '🌱',
  cabbage: '🦋', monarch: '🦋', bluewing: '🦋', ladybird: '🐞', bee: '🐝', dragonfly: '🪰', cicada: '🪲', stag: '🪲', firefly: '✨', moth: '🦋', cricket: '🦗', snail: '🐌',
  octopus: '🐙', koi: '🐠', goldfish: '🐠', sunfish: '🐡',
  chair: '🪑', stool: '🪑', table: '🍽️', bed: '🛏️', lamp: '💡', plant: '🪴', shelf: '📚', rug: '🟥', sofa: '🛋️', clock: '🕰️', bench: '🪑', lantern: '🏮',
  parasol: '⛱️', birdhouse: '🏠', musicbox: '🎶', tank: '🐠', snowman: '⛄', hammock: '🏝️', telescope: '🔭', pinwheel: '🎐',
}

/** A picture for bag item [id]. */
export function iconOf(id: string): string {
  const [kind, name] = id.includes(':') ? (id.split(':') as [string, string]) : ['', id]
  if (kind === 'flower') return '🌸'
  if (kind === 'bulb') return '🌱'
  if (kind === 'wall') return '🖼️'
  if (kind === 'floor') return '🟫'
  if (kind === 'fossil') return name === 'amber' ? '🟠' : name === 'ammonite' ? '🐚' : '🦴'
  if (kind === 'fish') return ICONS[name] ?? '🐟'
  return ICONS[name] ?? '📦'
}
