import { Random } from '../random'
import type { Level } from '../registry'

/**
 * I Am Not a Robot: a run of checks that a human is at the keyboard, odder and odder, each against
 * the clock. The robots beside the player pass every one at once. A check failed or timed out is a
 * strike; three strikes and the player is flagged as a robot. Each check passed scores, more with
 * time to spare.
 */
export const CHECKS = 12
export const STRIKES = 3
export const PASS_POINTS = 100
export const SECOND_POINTS = 10

export type Rules = {
  /** Seconds for each check. */
  seconds: number
  /** How often the checkbox runs away before it can be ticked. */
  dodges: number
  /** Squares a side in the picture grid, and how many robots hide the one in disguise. */
  grid: 3 | 4
  crowd: number
  /** Letters in the wobbly word. */
  letters: number
  /** How near the slider must come to the gap, in per cent of its track. */
  slack: number
  /** Seconds to hold for, and how far off a hold may be. */
  hold: number
  holdSlack: number
  /** Seconds to wait before answering a sum, to seem human. */
  wait: number
  /** Whether the decoys look like what is counted, the gap drifts, the disguised robot moves, the terms hide a trap. */
  sly: boolean
}

export const RULES: Record<Level, Rules> = {
  easy: { seconds: 25, dodges: 0, grid: 3, crowd: 9, letters: 4, slack: 7, hold: 2, holdSlack: 0.5, wait: 2, sly: false },
  medium: { seconds: 18, dodges: 2, grid: 3, crowd: 12, letters: 5, slack: 4.5, hold: 3, holdSlack: 0.3, wait: 3, sly: true },
  hard: { seconds: 13, dodges: 4, grid: 4, crowd: 16, letters: 7, slack: 3, hold: 3, holdSlack: 0.2, wait: 4, sly: true },
}

/** The topics of the picture grid: what to pick, named in the texts as games.captcha.topics.*. */
export const TOPICS: Record<string, readonly string[]> = {
  lights: ['🚦', '🚥'],
  sad: ['😢', '😭', '😞', '🥀', '💔', '☔'],
  birds: ['🐦', '🦆', '🐧', '🦉', '🐓', '🦩'],
  microwave: ['🍴', '🥄', '📱', '💿', '🥚', '🔋'],
  breakfast: ['🥞', '🥛', '🍳', '🥓', '🧇', '🥣'],
  wheels: ['🚲', '🚗', '🛴', '🛒', '🚂', '🛹'],
  cats: ['🐱', '🐈', '😺', '😼', '😸', '🦁'],
  bread: ['🍞', '🥖', '🥨', '🥯', '🫓', '🥪'],
  spooky: ['👻', '💀', '🎃', '🕷️', '🦇', '⚰️'],
}
/** Pictures that are none of the topics: harmless filler. */
const FILLER = ['🪑', '🧦', '🪴', '🎈', '🧸', '🧽', '🪥', '🗿', '🥒', '🧶', '🧱', '🪁']

/** Upright things to turn upright again. */
const UPRIGHT = ['🦥', '🦒', '🐌', '🦖', '🏠', '🗽', '🍄', '🌵', '🧍', '🐧']

/** What is counted, with a decoy unlike it and one too like it. */
const COUNTED = [
  { target: '🦆', plain: '🍞', sly: '🐤' },
  { target: '🐸', plain: '🧀', sly: '🐢' },
  { target: '🍩', plain: '🔧', sly: '🥯' },
  { target: '🐑', plain: '🚀', sly: '🐐' },
]

const SYLLABLES = ['ka', 'ro', 'bo', 'ti', 'mu', 'ze', 'pa', 'qu', 'fi', 'no', 'gr', 'ux', 'ha', 'we', 'sy', 'dr']

/** What robots wear who are not in disguise. */
const PROPS = ['🎩', '🕶️', '🎀', '🧢', '👑', '🎓', '🌂', '🧣']

/** How many lines the terms have in the texts (games.captcha.terms.*). */
export const TERMS = 10

export type Check =
  | { kind: 'checkbox'; dodges: number }
  | { kind: 'grid'; topic: string; cells: string[]; picks: number[] }
  | { kind: 'type'; word: string; tilts: number[] }
  | { kind: 'slider'; gap: number; slack: number; drifts: boolean }
  | { kind: 'rotate'; picture: string; turns: number }
  | { kind: 'count'; target: string; field: { picture: string; x: number; y: number; tilt: number }[]; answer: number; options: number[] }
  | { kind: 'patience'; a: number; b: number; wait: number; options: number[] }
  | { kind: 'hold'; seconds: number; slack: number }
  | { kind: 'disguise'; size: number; spy: number; moves: boolean; props: string[] }
  | { kind: 'terms'; lines: number[]; trap: boolean }

export type Kind = Check['kind']
const KINDS: readonly Kind[] = ['checkbox', 'grid', 'type', 'slider', 'rotate', 'count', 'patience', 'hold', 'disguise', 'terms']

/** The run's checks: a plain checkbox first, then every kind shuffled (a checkbox again, now one that runs away) and one more, none twice in a row. */
export function run(seed: string, level: Level): Check[] {
  const rules = RULES[level]
  const random = new Random(seed, `captcha|${level}`)
  // Every kind once, the runaway checkbox not first, then one kind again where it borders no twin.
  const kinds = random.shuffle(KINDS)
  if (kinds[0] === 'checkbox') kinds.push(kinds.shift()!)
  const again = random.pick(KINDS.filter(kind => kind !== 'checkbox'))
  const spots = Array.from({ length: kinds.length + 1 }, (_, i) => i).filter(i => i > 0 && kinds[i - 1] !== again && kinds[i] !== again)
  kinds.splice(random.pick(spots), 0, again)
  return [{ kind: 'checkbox', dodges: 0 }, ...kinds.map(kind => check(kind, rules, random))]
}

/** A check of [kind], dealt. */
export function check(kind: Kind, rules: Rules, random: Random): Check {
  switch (kind) {
    case 'checkbox':
      return { kind, dodges: rules.dodges }
    case 'grid': {
      const topic = random.pick(Object.keys(TOPICS))
      const size = rules.grid * rules.grid
      const count = random.between(Math.max(2, Math.floor(size / 4)), Math.floor(size / 2.5))
      const own = Array.from({ length: count }, () => random.pick(TOPICS[topic]!))
      // What may or may not go in a microwave is argued about: there only plain filler is beside it.
      const others = topic === 'microwave' ? FILLER : [...FILLER, ...Object.entries(TOPICS).filter(([name]) => name !== topic && name !== 'microwave').flatMap(([, pictures]) => pictures)]
      const rest = Array.from({ length: size - count }, () => random.pick(others))
      const cells = random.shuffle([...own, ...rest])
      return { kind, topic, cells, picks: cells.flatMap((cell, i) => (TOPICS[topic]!.includes(cell) ? [i] : [])) }
    }
    case 'type': {
      let word = ''
      while (word.length < rules.letters) word += random.pick(SYLLABLES)
      word = word.slice(0, rules.letters)
      return { kind, word, tilts: [...word].map(() => random.between(-35, 35)) }
    }
    case 'slider':
      return { kind, gap: random.between(30, 90), slack: rules.slack, drifts: rules.sly }
    case 'rotate':
      return { kind, picture: random.pick(UPRIGHT), turns: random.between(1, 7) }
    case 'count': {
      const set = random.pick(COUNTED)
      const answer = random.between(4, 9)
      const decoys = random.between(4, 8)
      const pictures = random.shuffle([...Array<string>(answer).fill(set.target), ...Array<string>(decoys).fill(rules.sly ? set.sly : set.plain)])
      const field = pictures.map((picture, i) => ({ picture, x: ((i % 5) * 20 + random.between(2, 12)), y: (Math.floor(i / 5) * 30 + random.between(2, 14)), tilt: random.between(-30, 30) }))
      return { kind, target: set.target, field, answer, options: options(answer, random) }
    }
    case 'patience': {
      const a = random.between(2, 9)
      const b = random.between(2, 9)
      return { kind, a, b, wait: rules.wait, options: options(a + b, random) }
    }
    case 'hold':
      return { kind, seconds: rules.hold, slack: rules.holdSlack }
    case 'disguise': {
      // From medium on every robot wears something; only the one in disguise wears a moustache.
      const props = Array.from({ length: rules.crowd }, () => (rules.sly ? random.pick(PROPS) : ''))
      return { kind, size: rules.crowd, spy: random.int(rules.crowd), moves: rules.sly && rules.crowd > 12, props }
    }
    case 'terms':
      return { kind, lines: random.shuffle(Array.from({ length: TERMS }, (_, i) => i)).slice(0, 6), trap: rules.sly }
  }
}

/** Four answers to choose from, [answer] among them. */
function options(answer: number, random: Random): number[] {
  const near = random.shuffle([-2, -1, 1, 2, 3].map(n => answer + n).filter(n => n > 0)).slice(0, 3)
  return random.shuffle([answer, ...near])
}

/** Whether exactly the right squares are picked. */
export function gridPassed(check: Extract<Check, { kind: 'grid' }>, picked: readonly number[]): boolean {
  return picked.length === check.picks.length && check.picks.every(i => picked.includes(i))
}

/** Whether [input] is the wobbly word, whatever the case and spaces. */
export const typePassed = (check: Extract<Check, { kind: 'type' }>, input: string) => input.replace(/\s/g, '').toLowerCase() === check.word

/** Where the slider's gap is after [seconds]: still, or drifting a little to and fro. */
export const gapAt = (check: Extract<Check, { kind: 'slider' }>, seconds: number) => (check.drifts ? check.gap + Math.sin(seconds * 1.7) * 5 : check.gap)

export const sliderPassed = (check: Extract<Check, { kind: 'slider' }>, value: number, seconds: number) => Math.abs(value - gapAt(check, seconds)) <= check.slack

/** Whether the picture, turned [turns] eighths more by the player, stands upright. */
export const rotatePassed = (check: Extract<Check, { kind: 'rotate' }>, turns: number) => (((check.turns + turns) % 8) + 8) % 8 === 0

/** A sum answered: right, wrong, or right but so quick that only a robot would be. */
export function patienceAnswer(check: Extract<Check, { kind: 'patience' }>, answer: number, waited: number): 'ok' | 'quick' | 'wrong' {
  if (waited < check.wait) return 'quick'
  return answer === check.a + check.b ? 'ok' : 'wrong'
}

/** A hold of [seconds]: right, too short, or too long. */
export function holdAnswer(check: Extract<Check, { kind: 'hold' }>, seconds: number): 'ok' | 'short' | 'long' {
  if (seconds < check.seconds - check.slack) return 'short'
  return seconds > check.seconds + check.slack ? 'long' : 'ok'
}

/** What a check passed with [secondsLeft] scores. */
export const pointsFor = (secondsLeft: number) => PASS_POINTS + SECOND_POINTS * Math.max(0, Math.floor(secondsLeft))

/** The robots who pass beside the player: names to show, dealt from the seed. */
export function robots(seed: string): string[] {
  const random = new Random(seed, 'captcha|robots')
  const names = ['BEEP-9', 'R0B-E', 'TOASTER-3', 'UNIT-7', 'KLANK', 'SERVO-42', 'GRIDBOT', 'MK-II', 'ZAP-5', 'BOLT-1']
  return random.shuffle(names).slice(0, 3)
}
