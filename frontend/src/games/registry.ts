import { defineComponent, h, inject, ref, type Component, type InjectionKey, type Ref } from 'vue'
import { chosenStage, STAGE_IDS, STAGES, stageCode, type StageId } from './defense/stages'
import { chosenBy, codeFor, DAYTIMES, PLACES, type Daytime, type Place } from './fowl/choices'
import { chosenScenario, SCENARIO_ICONS, SCENARIO_IDS, scenarioCode, type ScenarioId } from './park/scenarioIds'
import { newSeed } from './random'

/**
 * The play page's gifts to its game are keyed by registered symbols (Symbol.for): the dev server,
 * swapping this file while a game is open, makes them anew, and a plain Symbol would then no longer
 * match the one the page gave under (a card table closed would leave its page bare).
 */

/** Given by the play page to its game: plays [seed] at once, e.g. a code the game made, without asking to leave. */
export const PLAY_CODE: InjectionKey<(seed: string) => void> = Symbol.for('playlog.playCode')

/** Given by the play page to its game: a button the result offers besides a new game, e.g. back to the editor. */
export type ResultAction = { label: string; run: () => void }
export const RESULT_ACTION: InjectionKey<(action: ResultAction | undefined) => void> = Symbol.for('playlog.resultAction')

/** Given by the play page to an editor: whether someone is signed in, and saving [code] as a stage under [title]; true if it was new. */
export const SAVE_STAGE: InjectionKey<{ signedIn: Ref<boolean>; save: (code: string, title: string) => Promise<boolean> }> = Symbol.for('playlog.saveStage')

/** Back to the game's title screen, as a game of the card table does when its table is closed. */
export const SHOW_TITLE: InjectionKey<() => void> = Symbol.for('playlog.showTitle')

/** Given by the play page to its game: true while the game is on hold behind its title screen. */
export const GAME_PAUSED: InjectionKey<Readonly<Ref<boolean>>> = Symbol.for('playlog.gamePaused')
/** Whether this game is on hold: a game that runs by itself stands still meanwhile. */
export function useGamePaused(): Readonly<Ref<boolean>> {
  return inject(GAME_PAUSED, ref(false))
}

/**
 * Given by the play page to a game that keeps itself ([GameInfo.saves]): the state it saved last
 * time at this address, if any, and saving its state now. A game saves at each settled point (not
 * midway through a move shown), so it goes on later from there; the page clears it at the end.
 */
export type GameSave<T> = { restored: T | undefined; save: (state: T) => void }
export const SAVE_GAME: InjectionKey<GameSave<unknown>> = Symbol.for('playlog.saveGame')
export function useGameSave<T>(): GameSave<T> {
  return inject(SAVE_GAME, { restored: undefined, save: () => {} }) as GameSave<T>
}

/** Given by the play page to a game won: goes on as [game] (one whose [GameInfo.of] it is), from [state], at the same seed and level. */
export const GO_ON: InjectionKey<(game: string, state: unknown) => void> = Symbol.for('playlog.goOn')

/** How hard a game is dealt; every game knows all three. */
export type Level = 'easy' | 'medium' | 'hard'
export const LEVELS: readonly Level[] = ['easy', 'medium', 'hard']

/** How a game ended (with [GameResult.text] to show instead of the usual words, e.g. who of two players won): won, lost, DONE for a game played for its score alone (the runner), ABANDONED when left before its end. */
export type Outcome = 'WON' | 'LOST' | 'DONE' | 'ABANDONED'

/** What a game tells when it is over: how it ended, and its score where it keeps one (e.g. the runner's distance). */
/** How a game ended; [variant] is the one of [GameInfo.scoreVariants] it was played in, none for the first (the plain game). */
export type GameResult = { outcome: Exclude<Outcome, 'ABANDONED'>; score?: number; text?: string; variant?: string }

/**
 * A game's component takes the seed and the level it is dealt with and emits `finished` once. It
 * draws everything random from `new Random(seed, level)`, so the same seed and level deal the same
 * game everywhere; it keeps nothing between games and never talks to the server. [language] is the
 * language a game with words is played in, one of its [GameInfo.languages], else the reader's.
 */
export type GameProps = { seed: string; level: Level; language: string }

export type GameInfo = {
  /** As it is kept and sent to MediaLog; never renamed. */
  id: string
  /** A sign for the menu. */
  icon: string
  /** Whether more of it is hidden in a seed than the level: then sharing the seed shares the game. */
  seeded: boolean
  /** The languages of a game with words, which the address names, as the seed deals another word in each. */
  languages?: readonly string[]
  /**
   * The game this one goes on from once won (e.g. Poker Rogue's endless play): not in the menu,
   * reached only from a run won there, with high scores of its own shown beside that game's.
   */
  of?: string
  /** Whether a game begun is kept on this device (see [useGameSave]), to go on with later. */
  saves?: boolean
  /**
   * Switches of its own, set on its title screen before a game and kept on this device (see
   * [gameSwitch]); each named and explained in games.json under `<id>.switches.<name>`.
   */
  switches?: readonly string[]
  /** Options its code carries, chosen on its title screen (Fowl Play's place and time): a shared code brings them along, and each choice keeps high scores of its own. */
  choices?: SeedChoices
  /** Whether it has an editor, whose boards can be saved as stages for everyone. */
  editor?: boolean
  /** Whether it is played for points, more being better, with global high scores. */
  highScores?: boolean
  /**
   * Variants that keep high scores of their own within each level, shown as tabs: the first is the
   * plain game, which a result names no variant for; another is named in its result. Each is named in
   * games.json under `<id>.variants.<name>`; one named like a switch is the tab shown while it is on.
   */
  scoreVariants?: readonly string[]
  /** Played at the table (alone with bots, or with phones paired): no level, seed or new game of its own; the table logs each game. */
  table?: boolean
  /** What kind of game it is, for the menu's groups: a puzzle, an action game, a board game of two, a game of the table, or a long game of strategy. */
  kind: GameKind
  /** How many play it, where its kind does not say (a card game played alone, e.g. Klondike). */
  players?: Players
  /** The game's component: a module (an import) or the component itself. */
  load: () => Promise<{ default: Component } | Component>
}

export type GameKind = 'puzzle' | 'action' | 'board' | 'cards' | 'strategy'
export const KINDS: readonly GameKind[] = ['puzzle', 'action', 'board', 'cards', 'strategy']

/** How many play a game: alone, two (on one device or two phones), or a group at the card table. */
export type Players = 'solo' | 'two' | 'group'
export const playersOf = (game: GameInfo): Players => game.players ?? (game.kind === 'board' ? 'two' : game.kind === 'cards' ? 'group' : 'solo')

/** When each game was last opened on this device, for the menu's "recently played". */
const PLAYED_KEY = 'playlog.lastPlayed'
export function lastPlayed(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(PLAYED_KEY) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}
export function notePlayed(id: string) {
  try {
    localStorage.setItem(PLAYED_KEY, JSON.stringify({ ...lastPlayed(), [id]: Date.now() }))
  } catch {
    // Then it is not among the recent ones.
  }
}

/**
 * Options a game's code carries: each named in games.json under `<id>.choice.<name>` (its label,
 * and each value's), with a sign for each value.
 */
export type SeedChoices = {
  options: readonly { name: string; values: readonly string[]; icons: Readonly<Record<string, string>> }[]
  /** What [seed] has chosen; undefined for a code that carries no choice (from before, or typed). */
  read: (seed: string) => Record<string, string> | undefined
  /** A new code for [choice]. */
  deal: (choice: Record<string, string>) => string
  /** The high-score table [seed] counts for: the beginning its choice gives it; undefined if none. */
  board: (seed: string) => string | undefined
}

/** What [game] deals next: what [seed] has chosen, else what was last chosen on this device, else the first of each. */
export function currentChoice(game: GameInfo, seed?: string): Record<string, string> {
  const choices = game.choices!
  const read = seed ? choices.read(seed) : undefined
  if (read) return read
  let kept: Record<string, string> = {}
  try {
    kept = JSON.parse(localStorage.getItem(`playlog.${game.id}.choice`) ?? '{}') as Record<string, string>
  } catch {
    // None kept.
  }
  return Object.fromEntries(choices.options.map(option => [option.name, option.values.includes(kept[option.name]!) ? kept[option.name]! : option.values[0]!]))
}
export function keepChoice(game: GameInfo, choice: Record<string, string>) {
  try {
    localStorage.setItem(`playlog.${game.id}.choice`, JSON.stringify(choice))
  } catch {
    // Then the next page starts with the first.
  }
}
/** A new code for [game]: with its choice (as [seed] has it) where it has choices. */
export function freshSeed(game: GameInfo | undefined, seed?: string): string {
  return game?.choices ? game.choices.deal(currentChoice(game, seed)) : newSeed()
}

const FOWL_CHOICES: SeedChoices = {
  options: [
    { name: 'place', values: PLACES, icons: { country: '🌾', seaside: '🌊', city: '🏙️' } },
    { name: 'time', values: DAYTIMES, icons: { morning: '🌅', noon: '☀️', evening: '🌇', night: '🌙' } },
  ],
  read: seed => {
    const chosen = chosenBy(seed)
    return chosen && { place: chosen.place, time: chosen.time }
  },
  deal: choice => codeFor(choice.place as Place, choice.time as Daytime),
  board: seed => (chosenBy(seed) ? seed.slice(0, 2) : undefined),
}

const DEFENSE_CHOICES: SeedChoices = {
  options: [{ name: 'stage', values: STAGE_IDS, icons: Object.fromEntries(STAGE_IDS.map(id => [id, STAGES[id].icon])) }],
  read: seed => {
    const stage = chosenStage(seed)
    return stage && { stage }
  },
  deal: choice => stageCode(choice.stage as StageId, newSeed()),
  board: seed => (chosenStage(seed) ? seed[0] : undefined),
}

const PARK_CHOICES: SeedChoices = {
  options: [{ name: 'scenario', values: SCENARIO_IDS, icons: SCENARIO_ICONS }],
  read: seed => {
    const scenario = chosenScenario(seed)
    return scenario && { scenario }
  },
  deal: choice => scenarioCode(choice.scenario as ScenarioId, newSeed()),
  board: () => undefined,
}

const switchesKey = (game: string) => `playlog.${game}.settings`

/** Whether [game]'s switch [name] is on, as last set on this device. */
export function gameSwitch(game: string, name: string): boolean {
  try {
    return (JSON.parse(localStorage.getItem(switchesKey(game)) ?? '{}') as Record<string, unknown>)[name] === true
  } catch {
    return false
  }
}
export function setGameSwitch(game: string, name: string, on: boolean) {
  try {
    const kept = JSON.parse(localStorage.getItem(switchesKey(game)) ?? '{}') as Record<string, unknown>
    localStorage.setItem(switchesKey(game), JSON.stringify({ ...kept, [name]: on }))
  } catch {
    // Then it is not kept.
  }
}

/** The games, in the menu's order; their names and descriptions are in games.json under their id. */
export const GAMES: readonly GameInfo[] = [
  { id: 'codebreaker', kind: 'puzzle', icon: '🔐', seeded: true, load: () => import('./codebreaker/CodeBreaker.vue') },
  { id: 'sudoku', kind: 'puzzle', icon: '🔢', seeded: true, load: () => import('./sudoku/SudokuGame.vue') },
  { id: 'words', kind: 'puzzle', icon: '🔤', seeded: true, languages: ['en', 'de'], load: () => import('./words/WordGuess.vue') },
  // A grid laid from the clue file of the address's language; a grid begun is kept.
  { id: 'crossword', kind: 'puzzle', icon: '✏️', seeded: true, languages: ['en', 'de'], saves: true, load: () => import('./crossword/CrosswordGame.vue') },
  { id: 'runner', kind: 'action', icon: '🏃', seeded: true, highScores: true, load: () => import('./runner/RunnerGame.vue') },
  { id: 'runner2', kind: 'action', icon: '🛣️', seeded: true, highScores: true, load: () => import('./runner/Runner2.vue') },
  { id: 'bits', kind: 'puzzle', icon: '💾', seeded: true, highScores: true, load: () => import('./bits/BitMerge.vue') },
  { id: 'rogue', kind: 'puzzle', icon: '♣️', seeded: true, highScores: true, saves: true, load: () => import('./rogue/PokerRogue.vue') },
  // A Poker Rogue run won, played on without a last floor: its high score is the best single hand.
  { id: 'rogue-endless', of: 'rogue', kind: 'puzzle', icon: '♾️', seeded: true, highScores: true, saves: true, load: () => endlessRogue() },
  { id: 'jam', kind: 'puzzle', icon: '🚦', seeded: true, editor: true, load: () => import('./jam/PacketJam.vue') },
  { id: 'push', kind: 'puzzle', icon: '🕳️', seeded: true, editor: true, load: () => import('./push/PortPush.vue') },
  { id: 'breaker', kind: 'action', icon: '🧱', seeded: true, editor: true, highScores: true, load: () => import('./breaker/ByteBreaker.vue') },
  { id: 'swarm', kind: 'action', icon: '👾', seeded: true, editor: true, highScores: true, load: () => import('./swarm/BugSwarm.vue') },
  { id: 'mines', kind: 'puzzle', icon: '🚩', seeded: true, load: () => import('./mines/MineField.vue') },
  { id: 'pipes', kind: 'puzzle', icon: '🔌', seeded: true, load: () => import('./pipes/CableLink.vue') },
  { id: 'nonogram', kind: 'puzzle', icon: '🖼️', seeded: true, load: () => import('./nonogram/PixelLogic.vue') },
  { id: 'memory', kind: 'puzzle', icon: '🧠', seeded: true, load: () => import('./memory/MemoryGame.vue') },
  { id: 'worm', kind: 'action', icon: '🐛', seeded: true, highScores: true, load: () => import('./worm/DataWorm.vue') },
  { id: 'blocks', kind: 'action', icon: '🟦', seeded: true, highScores: true, load: () => import('./blocks/BlockDrop.vue') },
  { id: 'crossing', kind: 'action', icon: '📦', seeded: true, highScores: true, load: () => import('./crossing/PacketCrossing.vue') },
  { id: 'captcha', kind: 'puzzle', icon: '🤖', seeded: true, highScores: true, load: () => import('./captcha/CaptchaGame.vue') },
  { id: 'stonks', kind: 'action', icon: '📈', seeded: true, highScores: true, load: () => import('./stonks/StonksGame.vue') },
  { id: 'cat', kind: 'action', icon: '🐈', seeded: true, languages: ['en', 'de'], highScores: true, load: () => import('./cat/CatKeyboard.vue') },
  { id: 'spam', kind: 'action', icon: '📧', seeded: true, languages: ['en', 'de'], highScores: true, load: () => import('./spam/SpamSiege.vue') },
  { id: 'defense', kind: 'strategy', icon: '🛡️', seeded: true, highScores: true, choices: DEFENSE_CHOICES, load: () => import('./defense/DefenseGame.vue') },
  // A course of 18 holes, and holes of one's own kept on the device; up to four take turns.
  { id: 'golf', kind: 'action', icon: '⛳', seeded: false, load: () => import('./golf/GolfGame.vue') },
  { id: 'pinball', kind: 'action', icon: '🪩', seeded: false, highScores: true, load: () => import('./pinball/PinballGame.vue') },
  // Sweets to swap into lines of three or more, for as many points as the moves allow.
  { id: 'swap', kind: 'puzzle', icon: '🍬', seeded: true, editor: true, highScores: true, load: () => import('./swap/SwapGame.vue') },
  // A shooting gallery: ducks at three distances over a meadow wider than the screen.
  { id: 'fowl', kind: 'action', icon: '🦆', seeded: true, highScores: true, switches: ['carnage'], choices: FOWL_CHOICES, load: () => import('./fowl/FowlGame.vue') },
  // A city seen from above: cars to take, jobs for two gangs and a fixer, the police after you.
  { id: 'city', kind: 'action', icon: '🚓', seeded: true, highScores: true, switches: ['fixedCamera'], load: () => import('./city/CityGame.vue') },
  // An island seen from above, a room at a time: three flames in three dungeons, built by hand, kept at every door.
  { id: 'lantern', kind: 'action', icon: '🏮', seeded: false, saves: true, load: () => import('./lantern/LanternGame.vue') },
  // The same kind of journey inside a computer: three chips of the Kernel in three sectors under the Grid, built by hand, kept at every door.
  { id: 'kernel', kind: 'action', icon: '💾', seeded: false, saves: true, load: () => import('./kernel/KernelGame.vue') },
  // A journey of four young keepers after the seals of the four Wells: towns, dungeons with field arts, turn-based battles, wisps and summons; kept on the device.
  { id: 'wells', kind: 'action', icon: '🔮', seeded: false, saves: true, load: () => import('./wells/WellsGame.vue') },
  // Vegas Heat: a week on the strip with a goal, blackjack by each house's rules, heat, costumes, hiding and running from security.
  { id: 'vegas', kind: 'action', icon: '🎲', seeded: false, saves: true, load: () => import('./vegas/VegasGame.vue') },
  // Lucky Reels: three one-armed bandits and a cup of coins.
  { id: 'reels', kind: 'action', icon: '🍒', seeded: false, saves: true, load: () => import('./reels/ReelsGame.vue') },
  // A station under the ice, explored screen by screen: upgrades open the way, save stations keep it.
  { id: 'deep', kind: 'action', icon: '🛰️', seeded: false, saves: true, load: () => import('./deep/DeepGame.vue') },
  // A keep climbed in one night, stage by stage, with a whip: lives, continues, and points.
  { id: 'vigil', kind: 'action', icon: '🦇', seeded: false, highScores: true, saves: true, load: () => import('./vigil/VigilGame.vue') },
  // Data packets from a slingshot at firewalls of glass, circuit boards and steel, to squash the bugs in them; snowballs at snow forts with its switch.
  { id: 'siege', kind: 'action', icon: '🐞', seeded: true, highScores: true, switches: ['snow'], load: () => import('./siege/SiegeGame.vue') },
  // A squad steered left and right through gates that grow or shrink it, firing by itself at ever bigger swarms: the ads' game.
  { id: 'rush', kind: 'action', icon: '🔫', seeded: true, highScores: true, load: () => import('./rush/RushGame.vue') },
  // A burrow of round critters under a hill: rooms to build, work to share out, dust bunnies to shoo; kept on the device.
  { id: 'vault', kind: 'strategy', icon: '🐹', seeded: true, saves: true, load: () => import('./vault/VaultGame.vue') },
  // A dollhouse to explore without hurry or end: things to tap, a family to move about, stickers to find; kept on the device.
  { id: 'dollhouse', kind: 'puzzle', icon: '🏠', seeded: false, saves: true, load: () => import('./dollhouse/DollhouseGame.vue') },
  // Three armies fighting in real time over a map of bases that fill up with soldiers: blue against red and yellow.
  { id: 'takeover', kind: 'strategy', icon: '🚩', seeded: true, load: () => import('./takeover/TakeoverGame.vue') },
  // Forty warehouses built by hand, crates to push onto spots; warehouses of one's own laid in its editor and kept on the device.
  { id: 'crates', kind: 'puzzle', icon: '📦', seeded: false, load: () => import('./crates/CratesGame.vue') },
  // Stones stacked in layers, two free ones of a sign taken at a time; every deal can be cleared, kept on the device.
  { id: 'pairs', kind: 'puzzle', icon: '🪨', seeded: true, saves: true, load: () => import('./pairs/PairsGame.vue') },
  // A sprout running and jumping through six levels built by hand; levels of one's own laid in its editor, kept on the device.
  { id: 'leap', kind: 'action', icon: '🌱', seeded: false, highScores: true, saves: true, load: () => import('./leap/LeapGame.vue') },
  // Little cars seen from above racing for cups of four tracks, in a car of the player's choosing; each cup keeps its own high scores.
  { id: 'laps', kind: 'action', icon: '🏎️', seeded: true, highScores: true, scoreVariants: ['meadow', 'dune', 'frost', 'lava', 'code'], load: () => import('./laps/LapsGame.vue') },
  // An island of blocks seen through the player's eyes: dig, build, craft, and the shades at night; kept on the device.
  { id: 'haven', kind: 'action', icon: '⛏️', seeded: true, saves: true, load: () => import('./haven/HavenGame.vue') },
  // A battle royale on an island: jump from the blimp, loot chests, build walls, floors and ramps, stay out of the closing haze; the last one standing wins.
  { id: 'isle', kind: 'action', icon: '🪂', seeded: true, highScores: true, load: () => import('./isle/IsleGame.vue') },
  // A road to the horizon drawn as a ground plane line by line: it steers itself, the car only dodges left and right.
  { id: 'horizon', kind: 'action', icon: '🛣️', seeded: true, highScores: true, load: () => import('./horizon/HorizonGame.vue') },
  // Tap to lift a bee through gaps between bamboo stalks; items only with the switch.
  { id: 'bumble', kind: 'action', icon: '🐝', seeded: true, highScores: true, switches: ['items'], scoreVariants: ['plain', 'items'], load: () => import('./bumble/BumbleGame.vue') },
  // A side-scrolling shooter through a ring station: a charged lance and a pod that clamps to nose or tail.
  { id: 'lance', kind: 'action', icon: '🚀', seeded: true, highScores: true, load: () => import('./lance/LanceGame.vue') },
  // A silly side-scrolling shooter: a teapot, a toaster or a duck against cakes, soap and a moon with headphones.
  { id: 'teacup', kind: 'action', icon: '🫖', seeded: true, highScores: true, load: () => import('./teacup/TeacupGame.vue') },
  // A 3D shooter on rails, in low-poly: steer the ship about while it flies on, through three stages and their bosses.
  { id: 'wing', kind: 'action', icon: '☄️', seeded: true, highScores: true, switches: ['invert'], load: () => import('./wing/WingGame.vue') },
  // A 3D adventure with sword and shield: a village, a meadow, a dungeon under a great tree and its boss; kept on the device.
  { id: 'vale', kind: 'action', icon: '🗡️', seeded: false, saves: true, load: () => import('./vale/ValeGame.vue') },
  // A career over many seasons: its world is dealt from the seed, kept on the device after every week.
  { id: 'manager', kind: 'strategy', icon: '⚽', seeded: true, saves: true, load: () => import('./manager/ManagerGame.vue') },
  { id: 'colony', kind: 'strategy', icon: '🗺️', seeded: true, saves: true, load: () => import('./colony/ColonyGame.vue') },
  { id: 'front', kind: 'strategy', icon: '🪖', seeded: true, saves: true, load: () => import('./front/FrontGame.vue') },
  ...(['klondike', 'freecell', 'spider'] as const).map((id): GameInfo => ({ id, kind: 'cards', players: 'solo', icon: { klondike: '🂡', freecell: '🗃️', spider: '🕷️' }[id], seeded: true, load: () => solitaire(id) })),
  { id: 'four', kind: 'board', icon: '🟡', seeded: false, load: () => import('./four/FourInARow.vue') },
  { id: 'fleet', kind: 'board', icon: '🚢', seeded: false, load: () => import('./fleet/SeaBattle.vue') },
  { id: 'chess', kind: 'board', icon: '♟️', seeded: false, load: () => import('./chess/ChessGame.vue') },
  { id: 'ttt', kind: 'board', icon: '❌', seeded: false, load: () => import('./ttt/TicTacToe.vue') },
  { id: 'checkers', kind: 'board', icon: '⛀', seeded: false, load: () => import('./checkers/CheckersGame.vue') },
  { id: 'reversi', kind: 'board', icon: '⚫', seeded: false, load: () => import('./reversi/ReversiGame.vue') },
  { id: 'mill', kind: 'board', icon: '⭕', seeded: false, load: () => import('./mill/MillGame.vue') },
  { id: 'backgammon', kind: 'board', icon: '🎲', seeded: false, load: () => import('./backgammon/BackgammonGame.vue') },
  { id: 'mancala', kind: 'board', icon: '🫘', seeded: false, load: () => import('./mancala/MancalaGame.vue') },
  { id: 'hex', kind: 'board', icon: '🔷', seeded: false, load: () => import('./hex/HexGame.vue') },
  { id: 'go', kind: 'board', icon: '⚪', seeded: false, switches: ['big'], load: () => import('./go/GoGame.vue') },
  { id: 'halma', kind: 'board', icon: '⭐', seeded: false, load: () => import('./halma/HalmaGame.vue') },
  { id: 'dominoes', kind: 'board', icon: '⚃', seeded: false, switches: ['block'], load: () => import('./dominoes/DominoesGame.vue') },
  { id: 'xiangqi', kind: 'board', icon: '🐘', seeded: false, load: () => import('./xiangqi/XiangqiGame.vue') },
  { id: 'hedges', kind: 'board', icon: '🌿', seeded: false, load: () => import('./hedges/HedgesGame.vue') },
  { id: 'borough', kind: 'strategy', icon: '🏙️', seeded: true, saves: true, load: () => import('./borough/BoroughGame.vue') },
  // Thrill Acres: a theme park to build, paths, rides, stalls and roller coasters laid piece by piece.
  { id: 'park', kind: 'strategy', icon: '🎢', seeded: true, saves: true, choices: PARK_CHOICES, load: () => import('./park/ParkGame.vue') },
  { id: 'delve', kind: 'strategy', icon: '🗝️', seeded: true, saves: true, load: () => import('./delve/DelveGame.vue') },
  { id: 'hauler', kind: 'strategy', icon: '🪐', seeded: true, saves: true, load: () => import('./hauler/HaulerGame.vue') },
  { id: 'ark', kind: 'strategy', icon: '🛸', seeded: true, saves: true, load: () => import('./ark/ArkGame.vue') },
  { id: 'brawl', kind: 'strategy', icon: '🧸', seeded: true, saves: true, load: () => import('./brawl/BrawlGame.vue') },
  { id: 'realms', kind: 'strategy', icon: '🏯', seeded: true, saves: true, load: () => import('./realms/RealmsGame.vue') },
  // Underline: underground lines drawn between the stations of a growing city; trains carry riders to stations of their shape.
  { id: 'underline', kind: 'strategy', icon: '🚇', seeded: true, highScores: true, load: () => import('./underline/UnderlineGame.vue') },
  // Commute: roads laid on a grid between houses and workplaces of their colour; cars drive by themselves, queueing at crossings.
  { id: 'commute', kind: 'strategy', icon: '🚗', seeded: true, highScores: true, load: () => import('./commute/CommuteGame.vue') },
  ...([
    ['blackjack', '🃏'], ['holdem', '♠️'], ['draw', '🎴'], ['brag', '🎰'], ['colormatch', '🌈'],
    ['president', '👑'], ['palace', '🏰'], ['hearts', '♥️'], ['bombdraw', '💣'], ['bingo', '🎱'],
    ['skat', '♣️'], ['doppelkopf', '👸'], ['liarsdice', '🎲'], ['fivedice', '🎯'], ['dots', '🔳'], ['sketch', '🎨'],
    ['ludo', '🟥'], ['ladders', '🪜'], ['bunny', '🐰'], ['resort', '🏨'], ['estate', '🏘️'], ['life', '🎡'],
  ] as const).map(([id, icon]): GameInfo => ({ id, kind: 'cards', icon, seeded: false, table: true, load: () => cardTable(id) })),
]

/**
 * A card game's page: the start of the table, with that game chosen. The component itself, not
 * wrapped as { default }: Vue unwraps default only from a real module.
 */
async function cardTable(game: string): Promise<Component> {
  const hub = (await import('./cards/CardHub.vue')).default
  return (defineComponent({ name: `CardTable-${game}`, inheritAttrs: false, setup: () => () => h(hub, { game }) }))
}

/** A patience game's page: the one component, dealing [variant]. */
async function solitaire(variant: 'klondike' | 'freecell' | 'spider'): Promise<Component> {
  const game = (await import('./solitaire/Solitaire.vue')).default
  return defineComponent({ name: `Solitaire-${variant}`, inheritAttrs: false, setup: (_, { attrs }) => () => h(game as Component, { ...attrs, variant }) })
}

/** Poker Rogue played on and on. */
async function endlessRogue(): Promise<Component> {
  const game = (await import('./rogue/PokerRogue.vue')).default
  return defineComponent({ name: 'PokerRogueEndless', inheritAttrs: false, setup: (_, { attrs }) => () => h(game as Component, { ...attrs, endless: true }) })
}

/** The games the menu lists: those reached only from another are not among them. */
export const MENU_GAMES: readonly GameInfo[] = GAMES.filter(game => !game.of)

/** The game [id] goes on as once won, if any. */
export const sequelOf = (id: string): GameInfo | undefined => GAMES.find(game => game.of === id)

export function gameById(id: string): GameInfo | undefined {
  return GAMES.find(game => game.id === id)
}

export function isLevel(value: unknown): value is Level {
  return typeof value === 'string' && (LEVELS as readonly string[]).includes(value)
}
