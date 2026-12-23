import type { SoundName } from '../retro/sound'
import type { Dir, EffectKind, Game, Line } from './engine'

/**
 * Little cut scenes: a list of beats played one after the other while no one is at the keys,
 * with black bars above and below. A beat moves the camera, walks the hero or a stand-in actor,
 * says lines, flashes the screen or fades it, plays a sound; `all` plays several at once.
 * The engine runs the scene (engine.stepCine) and the look draws the actors and bars.
 */
export type Actor = {
  id: string
  /** How the game draws it: a person's look, 'foe:<kind>', 'icon:<thing>', 'hero'. */
  look: string
  x: number
  y: number
  dir: Dir
  /** Height above its shadow. */
  z?: number
  alpha?: number
  /** Walking, for the steps of its drawing. */
  walk?: number
}

type Point = { x: number; y: number }

export type Beat =
  | { wait: number }
  | { pan: Point | 'hero'; time: number }
  | { say: Line[]; speaker?: string }
  | { move: string; to: Point; time: number; dir?: Dir; arc?: number }
  | { orbit: string; around: Point | 'hero'; from: number; to: number; turns: number; time: number }
  | { add: Actor }
  | { remove: string }
  | { face: string; dir: Dir }
  | { fade: 'out' | 'in'; time: number }
  | { flash: number }
  | { shake: number }
  | { sound: SoundName }
  | { effect: EffectKind; at: Point | 'hero' | string; color?: string }
  | { title: string; time: number }
  | { run: (g: Game) => void }
  | { all: Beat[] }

export type Cine = {
  beats: Beat[]
  i: number
  t: number
  /** The black bars, 0 (gone) to 1 (in). */
  bars: number
  actors: Actor[]
  /** Black over the view (a fade), 0–1. */
  dark: number
  flash: number
  /** A title shown big in the middle. */
  title?: { key: string; t: number; time: number }
  /** Where things were when the beat began, for moving between. */
  start: Map<Beat, unknown>
  done: boolean
  then?: (g: Game) => void
  /** The camera's place before the scene, to go back to at the end. */
  home: Point
}

export function cine(g: Game, beats: Beat[], then?: (g: Game) => void) {
  g.cine = { beats, i: 0, t: 0, bars: g.cine?.bars ?? 0, actors: [], dark: 0, flash: 0, start: new Map(), done: false, then, home: { ...g.camera } }
}

const lengthOf = (beat: Beat): number => {
  if ('wait' in beat) return beat.wait
  if ('pan' in beat || 'move' in beat || 'orbit' in beat || 'fade' in beat) return beat.time
  if ('title' in beat) return 0
  if ('all' in beat) return Math.max(0, ...beat.all.map(lengthOf))
  return 0
}

const ease = (k: number) => (k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2)

function where(g: Game, c: Cine, at: Point | 'hero' | string): Point {
  if (at === 'hero') return { x: g.save.x, y: g.save.y }
  if (typeof at === 'string') {
    const actor = c.actors.find(a => a.id === at)
    return actor ? { x: actor.x, y: actor.y } : { x: g.save.x, y: g.save.y }
  }
  return at
}

/** The camera that puts [p] in the middle of the view, kept inside the map. */
function centred(g: Game, p: Point, viewW: number, viewH: number): Point {
  const w = (g.tiles[0]?.length ?? 0) * 16
  const h = g.tiles.length * 16
  return {
    x: Math.max(0, Math.min(w - viewW, p.x - viewW / 2)),
    y: Math.max(0, Math.min(h - viewH, p.y - viewH / 2)),
  }
}

type Mover = { x: number; y: number }
function mover(c: Cine, id: string): Mover & { dir: Dir; walk?: number } | undefined {
  if (id === 'hero') return undefined
  return c.actors.find(a => a.id === id)
}

/** Plays beat [beat] at [t] seconds into it; true once it is over. */
function play(g: Game, c: Cine, beat: Beat, t: number, first: boolean, view: { w: number; h: number }): boolean {
  if ('all' in beat) {
    let over = true
    for (const part of beat.all) over = play(g, c, part, t, first, view) && over
    return over
  }
  if ('wait' in beat) return t >= beat.wait
  if ('pan' in beat) {
    if (first) c.start.set(beat, { ...g.camera })
    const from = c.start.get(beat) as Point
    const to = centred(g, beat.pan === 'hero' ? { x: g.save.x, y: g.save.y } : beat.pan, view.w, view.h)
    const k = ease(Math.min(1, t / Math.max(0.01, beat.time)))
    g.camera = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k }
    return t >= beat.time
  }
  if ('say' in beat) {
    if (first) {
      g.talk = { lines: beat.say, index: 0, speaker: beat.speaker }
      g.phase = 'talk'
      return false
    }
    return true
  }
  if ('move' in beat) {
    const who = mover(c, beat.move)
    const now = who ?? { x: g.save.x, y: g.save.y }
    if (first) c.start.set(beat, { x: now.x, y: now.y })
    const from = c.start.get(beat) as Point
    const k = Math.min(1, t / Math.max(0.01, beat.time))
    const x = from.x + (beat.to.x - from.x) * k
    const y = from.y + (beat.to.y - from.y) * k - Math.sin(k * Math.PI) * (beat.arc ?? 0)
    const dx = beat.to.x - from.x
    const dy = beat.to.y - from.y
    const dir: Dir = beat.dir ?? (Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up')
    if (who) {
      who.x = x
      who.y = y
      who.dir = dir
      who.walk = k < 1 ? (who.walk ?? 0) + 1 / 60 : 0
    } else {
      g.save.x = x
      g.save.y = y
      g.save.dir = dir
      g.walk = k < 1 ? g.walk + 1 / 60 : 0
    }
    return t >= beat.time
  }
  if ('orbit' in beat) {
    const who = mover(c, beat.orbit)
    if (!who) return true
    const centre = where(g, c, beat.around)
    const k = Math.min(1, t / Math.max(0.01, beat.time))
    const r = beat.from + (beat.to - beat.from) * k
    const a = k * beat.turns * Math.PI * 2
    who.x = centre.x + Math.cos(a) * r
    who.y = centre.y + Math.sin(a) * r * 0.6 - 10
    return t >= beat.time
  }
  if (first) {
    if ('add' in beat) c.actors.push({ ...beat.add })
    if ('remove' in beat) c.actors = c.actors.filter(a => a.id !== beat.remove)
    if ('face' in beat) {
      const who = mover(c, beat.face)
      if (who) who.dir = beat.dir
      else g.save.dir = beat.dir
    }
    if ('flash' in beat) c.flash = beat.flash
    if ('shake' in beat) g.shake = beat.shake
    if ('sound' in beat) g.sounds.push(beat.sound)
    if ('effect' in beat) g.effects.push({ ...where(g, c, beat.at), kind: beat.effect, t: 0, color: beat.color })
    if ('title' in beat) c.title = { key: beat.title, t: 0, time: beat.time }
    if ('run' in beat) beat.run(g)
  }
  if ('fade' in beat) {
    const k = Math.min(1, t / Math.max(0.01, beat.time))
    c.dark = beat.fade === 'out' ? k : 1 - k
    return t >= beat.time
  }
  return true
}

/** One step of the scene playing; the engine calls it while [Game.cine] is set. */
export function stepCine(g: Game, view: { w: number; h: number }, dt: number) {
  const c = g.cine!
  if (c.flash > 0) c.flash = Math.max(0, c.flash - dt * 2)
  if (c.title) {
    c.title.t += dt
    if (c.title.t >= c.title.time) c.title = undefined
  }
  if (c.done) {
    c.bars = Math.max(0, c.bars - dt * 3)
    if (c.bars <= 0) {
      g.cine = undefined
      c.then?.(g)
    }
    return
  }
  c.bars = Math.min(1, c.bars + dt * 3)
  // Beats with no length run straight on in the same step.
  for (let guard = 0; guard < 50; guard++) {
    const beat = c.beats[c.i]
    if (!beat) {
      c.done = true
      return
    }
    const first = c.t === 0
    if (!first) c.t += dt
    else c.t = 1e-9
    const over = play(g, c, beat, first ? 0 : c.t, first, view)
    if (g.phase === 'talk') return
    if (!over) return
    c.i++
    c.t = 0
    if (lengthOf(beat) > 0) return
  }
}

export { lengthOf }
