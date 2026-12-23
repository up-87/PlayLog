import { ref } from 'vue'

/**
 * The games' sounds, made on the spot with Web Audio: little chip sounds by name (a sweep of one
 * wave, or a puff of noise), and a few looping tunes played note by note. Sound effects and music
 * are switched on and off apart, for all games at once, on the title screens; kept on this device.
 */
const EFFECTS_KEY = 'playlog.sound.effects'
const MUSIC_KEY = 'playlog.sound.music'
/** Where the retro games kept their one switch, before music: its "off" still counts for effects. */
const OLD_KEY = 'playlog.retro.sound'

function readSwitch(key: string, fallback?: string) {
  try {
    const kept = localStorage.getItem(key) ?? (fallback ? localStorage.getItem(fallback) : null)
    return kept !== '0'
  } catch {
    return true
  }
}
function keepSwitch(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? '1' : '0')
  } catch {
    // Then for this visit only.
  }
}

export const sfxOn = ref(readSwitch(EFFECTS_KEY, OLD_KEY))
export const musicOn = ref(readSwitch(MUSIC_KEY))

export function toggleSfx() {
  sfxOn.value = !sfxOn.value
  keepSwitch(EFFECTS_KEY, sfxOn.value)
}
export function toggleMusic() {
  musicOn.value = !musicOn.value
  keepSwitch(MUSIC_KEY, musicOn.value)
  if (!musicOn.value) stopMusic()
}

type Tone = { wave: OscillatorType | 'noise'; from: number; to: number; ms: number; volume?: number; then?: Tone }

/** A run of notes of one wave, one after the other. */
function notes(wave: OscillatorType, frequencies: readonly number[], ms: number, volume: number, last = ms): Tone {
  const [first, ...rest] = frequencies
  return { wave, from: first!, to: first!, ms: rest.length ? ms : last, volume, then: rest.length ? notes(wave, rest, ms, volume, last) : undefined }
}

/** The sounds by name: what each game asks for. */
const TONES = {
  swing: { wave: 'noise', from: 2400, to: 900, ms: 70, volume: 0.12 },
  whip: { wave: 'noise', from: 3000, to: 700, ms: 110, volume: 0.14 },
  hit: { wave: 'square', from: 300, to: 90, ms: 90, volume: 0.12 },
  hurt: { wave: 'sawtooth', from: 420, to: 120, ms: 220, volume: 0.13 },
  kill: { wave: 'noise', from: 1200, to: 200, ms: 180, volume: 0.15 },
  shot: { wave: 'square', from: 880, to: 440, ms: 70, volume: 0.07 },
  rocket: { wave: 'sawtooth', from: 200, to: 600, ms: 150, volume: 0.1 },
  boom: { wave: 'noise', from: 600, to: 60, ms: 420, volume: 0.22 },
  jump: { wave: 'square', from: 260, to: 520, ms: 90, volume: 0.06 },
  dash: { wave: 'noise', from: 500, to: 2500, ms: 160, volume: 0.1 },
  coin: notes('square', [990, 1320], 50, 0.07, 110),
  heart: { wave: 'triangle', from: 660, to: 990, ms: 120, volume: 0.12 },
  key: { wave: 'triangle', from: 880, to: 1760, ms: 180, volume: 0.12 },
  open: { wave: 'triangle', from: 220, to: 440, ms: 200, volume: 0.12 },
  door: { wave: 'square', from: 140, to: 70, ms: 180, volume: 0.1 },
  push: { wave: 'noise', from: 300, to: 200, ms: 120, volume: 0.08 },
  fire: { wave: 'noise', from: 900, to: 300, ms: 200, volume: 0.1 },
  hook: { wave: 'square', from: 1500, to: 600, ms: 120, volume: 0.06 },
  talk: { wave: 'square', from: 700, to: 700, ms: 25, volume: 0.03 },
  item: notes('triangle', [523, 659, 784, 1047], 140, 0.13, 380),
  secret: notes('square', [784, 740, 622, 440, 415, 659, 831, 1047], 90, 0.07, 200),
  save: notes('triangle', [392, 523], 150, 0.12, 300),
  boss: { wave: 'sawtooth', from: 110, to: 55, ms: 700, volume: 0.15 },
  fall: { wave: 'square', from: 800, to: 100, ms: 450, volume: 0.08 },
  alarm: { wave: 'square', from: 660, to: 440, ms: 300, volume: 0.06 },
  // For the quieter games: a tap, a piece set down, a card turned, a line cleared.
  click: { wave: 'triangle', from: 1200, to: 900, ms: 35, volume: 0.08 },
  place: { wave: 'triangle', from: 330, to: 220, ms: 80, volume: 0.14 },
  flip: { wave: 'noise', from: 3000, to: 1500, ms: 60, volume: 0.07 },
  pop: { wave: 'sine', from: 500, to: 1100, ms: 70, volume: 0.13 },
  match: notes('triangle', [660, 880], 60, 0.1, 120),
  clear: notes('square', [523, 659, 784, 1047], 55, 0.06, 160),
  bounce: { wave: 'square', from: 520, to: 560, ms: 40, volume: 0.05 },
  tick: { wave: 'square', from: 1800, to: 1800, ms: 15, volume: 0.03 },
  wrong: { wave: 'square', from: 180, to: 140, ms: 160, volume: 0.08 },
  drop: { wave: 'sine', from: 300, to: 90, ms: 120, volume: 0.16 },
  power: { wave: 'square', from: 300, to: 1200, ms: 260, volume: 0.06 },
  // The end of a game, played by the game's page.
  win: notes('square', [523, 659, 784, 1047, 784, 1047], 90, 0.06, 360),
  lose: notes('triangle', [392, 370, 349, 294], 160, 0.13, 420),
  over: notes('triangle', [523, 392, 523], 110, 0.12, 260),
} satisfies Record<string, Tone>

export type SoundName = keyof typeof TONES

let audio: AudioContext | undefined
let noise: AudioBuffer | undefined

function context(): AudioContext | undefined {
  if (typeof window === 'undefined' || !('AudioContext' in window)) return undefined
  if (!audio) {
    try {
      audio = new AudioContext()
    } catch {
      return undefined
    }
  }
  if (audio.state === 'suspended') void audio.resume().catch(() => {})
  return audio
}

function noiseBuffer(ctx: AudioContext) {
  if (!noise) {
    noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate)
    const data = noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  return noise
}

function play(tone: Tone, at: number, out: AudioNode) {
  const ctx = audio!
  const gain = ctx.createGain()
  const seconds = tone.ms / 1000
  gain.gain.setValueAtTime(tone.volume ?? 0.1, at)
  gain.gain.exponentialRampToValueAtTime(0.0005, at + seconds)
  gain.connect(out)
  if (tone.wave === 'noise') {
    const source = ctx.createBufferSource()
    source.buffer = noiseBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(tone.from, at)
    filter.frequency.exponentialRampToValueAtTime(Math.max(1, tone.to), at + seconds)
    source.connect(filter)
    filter.connect(gain)
    source.start(at)
    source.stop(at + seconds)
  } else {
    const oscillator = ctx.createOscillator()
    oscillator.type = tone.wave
    oscillator.frequency.setValueAtTime(tone.from, at)
    oscillator.frequency.exponentialRampToValueAtTime(Math.max(1, tone.to), at + seconds)
    oscillator.connect(gain)
    oscillator.start(at)
    oscillator.stop(at + seconds)
  }
  if (tone.then) play(tone.then, at + seconds, out)
}

/** Plays the sound [name], unless sound effects are off. */
export function sfx(name: SoundName) {
  if (!sfxOn.value) return
  const ctx = context()
  if (!ctx) return
  try {
    play(TONES[name], ctx.currentTime + 0.005, ctx.destination)
  } catch {
    // A sound that cannot be made is left out.
  }
}

/** Plays one soft note of [frequency] Hz, unless sound effects are off: for a tune played note by note. */
export function chime(frequency: number, ms = 320) {
  if (!sfxOn.value) return
  const ctx = context()
  if (!ctx) return
  try {
    play({ wave: 'triangle', from: frequency, to: frequency, ms, volume: 0.12 }, ctx.currentTime + 0.005, ctx.destination)
  } catch {
    // A sound that cannot be made is left out.
  }
}

// ---- Music: short loops of a few bars, a lead, a bass and drums, in sixteenths. ----

/**
 * A tune: its speed, key and scale, a chord (a step of the scale) for each bar, and the patterns of
 * sixteen steps its voices play over each chord. In a pattern a digit is that many steps of the
 * scale above the chord's root, `-` holds the note before, `.` rests. The lead plays [lead] and
 * [answer] by turns; drums are k (kick), s (snare) and h (hat).
 */
type Tune = {
  bpm: number
  root: number
  scale: readonly number[]
  chords: readonly number[]
  lead: string
  answer?: string
  bass: string
  drums?: string
  leadWave: OscillatorType
  bassWave: OscillatorType
  volume: number
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11]
const MINOR = [0, 2, 3, 5, 7, 8, 10]
const HARMONIC = [0, 2, 3, 5, 7, 8, 11]
const DORIAN = [0, 2, 3, 5, 7, 9, 10]

export const TUNES = {
  /** Quick and bright, for the arcade games. */
  arcade: {
    bpm: 138, root: 57, scale: MINOR, chords: [0, 5, 3, 4, 0, 5, 6, 4],
    lead: '7.4.2.4.7-9.7.4.', answer: '4-2-0.2.4.2.0-..', bass: '0.0.0.7.0.0.4.7.', drums: 'k.h.s.h.k.k.s.hh',
    leadWave: 'square', bassWave: 'triangle', volume: 0.05,
  },
  /** Calm, for thinking. */
  puzzle: {
    bpm: 84, root: 53, scale: MAJOR, chords: [0, 5, 3, 4, 0, 2, 3, 4],
    lead: '0...4...7...4...', answer: '2...4...9-..7...', bass: '0-------4-------', drums: 'k.......h.......',
    leadWave: 'triangle', bassWave: 'sine', volume: 0.06,
  },
  /** Driving, for the races and runners. */
  race: {
    bpm: 164, root: 52, scale: MINOR, chords: [0, 0, 5, 6, 0, 0, 3, 4],
    lead: '7-7.9.7-4.2.4-..', answer: '4.4.4.2.4-7-9-..', bass: '0.0.7.0.0.0.7.0.', drums: 'k.h.k.h.s.h.k.hs',
    leadWave: 'square', bassWave: 'sawtooth', volume: 0.04,
  },
  /** Out on a journey. */
  adventure: {
    bpm: 118, root: 60, scale: MAJOR, chords: [0, 4, 5, 3, 0, 4, 3, 4],
    lead: '4-2-0-4-7---4-2-', answer: '2-4-5-4-2---0---', bass: '0...0.4.0...0.4.', drums: 'k...s...k.k.s...',
    leadWave: 'square', bassWave: 'triangle', volume: 0.045,
  },
  /** Dark halls and deep caves. */
  spooky: {
    bpm: 78, root: 50, scale: HARMONIC, chords: [0, 0, 5, 4, 0, 3, 5, 4],
    lead: '7---6---4---2---', answer: '4---3---2---6---', bass: '0-------0---4---', drums: 'k.......k...s...',
    leadWave: 'triangle', bassWave: 'sawtooth', volume: 0.05,
  },
  /** A music box, for no hurry. */
  cozy: {
    bpm: 96, root: 67, scale: MAJOR, chords: [0, 3, 4, 0, 5, 3, 4, 4],
    lead: '0.2.4.2.7.4.2.4.', answer: '4.2.0.2.4---....', bass: '0-------4-------',
    leadWave: 'triangle', bassWave: 'sine', volume: 0.05,
  },
  /** A march, for the long games of strategy. */
  strategy: {
    bpm: 100, root: 55, scale: DORIAN, chords: [0, 6, 3, 0, 0, 6, 4, 4],
    lead: '0-.0.2-4---2-0--', answer: '4-.4.5-7---4----', bass: '0...4...0...4...', drums: 'k...s...k.k.s.s.',
    leadWave: 'square', bassWave: 'triangle', volume: 0.04,
  },
  /** Neon and circuits. */
  tech: {
    bpm: 112, root: 57, scale: MINOR, chords: [0, 5, 2, 6, 0, 5, 3, 4],
    lead: '7.....4.....2-4-', answer: '9.....7.....4---', bass: '0.0.0.0.0.0.0.0.', drums: 'k.h.s.h.k.h.s.h.',
    leadWave: 'sawtooth', bassWave: 'square', volume: 0.035,
  },
} satisfies Record<string, Tune>

export type TuneName = keyof typeof TUNES

const midi = (note: number) => 440 * 2 ** ((note - 69) / 12)
function noteOf(tune: Tune, degree: number) {
  const length = tune.scale.length
  const octave = Math.floor(degree / length)
  return tune.root + tune.scale[((degree % length) + length) % length]! + 12 * octave
}

let playing: { name: TuneName; timer: number; out: GainNode; step: number; next: number } | undefined

function voice(ctx: AudioContext, out: AudioNode, wave: OscillatorType, frequency: number, at: number, seconds: number, volume: number) {
  const oscillator = ctx.createOscillator()
  const gain = ctx.createGain()
  oscillator.type = wave
  oscillator.frequency.setValueAtTime(frequency, at)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.01)
  gain.gain.exponentialRampToValueAtTime(volume * 0.6, at + Math.min(0.12, seconds * 0.5))
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds)
  oscillator.connect(gain)
  gain.connect(out)
  oscillator.start(at)
  oscillator.stop(at + seconds + 0.02)
}

function drum(ctx: AudioContext, out: AudioNode, kind: string, at: number) {
  if (kind === 'k') {
    const oscillator = ctx.createOscillator()
    const gain = ctx.createGain()
    oscillator.frequency.setValueAtTime(140, at)
    oscillator.frequency.exponentialRampToValueAtTime(40, at + 0.12)
    gain.gain.setValueAtTime(0.9, at)
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.14)
    oscillator.connect(gain)
    gain.connect(out)
    oscillator.start(at)
    oscillator.stop(at + 0.15)
    return
  }
  const source = ctx.createBufferSource()
  source.buffer = noiseBuffer(ctx)
  const filter = ctx.createBiquadFilter()
  const gain = ctx.createGain()
  const seconds = kind === 's' ? 0.12 : 0.03
  filter.type = kind === 's' ? 'bandpass' : 'highpass'
  filter.frequency.value = kind === 's' ? 1800 : 7000
  gain.gain.setValueAtTime(kind === 's' ? 0.5 : 0.25, at)
  gain.gain.exponentialRampToValueAtTime(0.001, at + seconds)
  source.connect(filter)
  filter.connect(gain)
  gain.connect(out)
  source.start(at, Math.random() * 0.3)
  source.stop(at + seconds)
}

/** How many steps [pattern] holds the note at [at] for. */
function held(pattern: string, at: number) {
  let steps = 1
  while (pattern[at + steps] === '-') steps++
  return steps
}

function playStep(ctx: AudioContext, out: AudioNode, tune: Tune, step: number, at: number) {
  const sixteenth = 60 / tune.bpm / 4
  const bar = Math.floor(step / 16) % tune.chords.length
  const index = step % 16
  const chord = tune.chords[bar]!
  const lead = bar % 2 && tune.answer ? tune.answer : tune.lead
  const note = lead[index]
  if (note && /\d/.test(note)) voice(ctx, out, tune.leadWave, midi(noteOf(tune, chord + Number(note)) + 12), at, sixteenth * held(lead, index) * 0.95, 0.5)
  const bass = tune.bass[index]
  if (bass && /\d/.test(bass)) voice(ctx, out, tune.bassWave, midi(noteOf(tune, chord + Number(bass)) - 12), at, sixteenth * held(tune.bass, index) * 0.9, 0.7)
  const beat = tune.drums?.[index]
  if (beat && beat !== '.') drum(ctx, out, beat, at)
}

/** Plays the tune [name] round and round, unless music is off; another tune playing stops. */
export function startMusic(name: TuneName) {
  if (!musicOn.value) return
  if (playing?.name === name) return
  stopMusic()
  const ctx = context()
  if (!ctx) return
  const tune: Tune = TUNES[name]
  const out = ctx.createGain()
  out.gain.setValueAtTime(0.0001, ctx.currentTime)
  out.gain.exponentialRampToValueAtTime(tune.volume, ctx.currentTime + 0.6)
  out.connect(ctx.destination)
  const state = { name, out, step: 0, next: ctx.currentTime + 0.08, timer: 0 }
  const schedule = () => {
    try {
      while (state.next < ctx.currentTime + 0.15) {
        playStep(ctx, out, tune, state.step, state.next)
        state.next += 60 / tune.bpm / 4
        state.step++
      }
    } catch {
      stopMusic()
    }
  }
  state.timer = window.setInterval(schedule, 30)
  playing = state
  schedule()
}

/** Fades the tune playing out. */
export function stopMusic() {
  if (!playing || !audio) return
  const { out, timer } = playing
  window.clearInterval(timer)
  playing = undefined
  const now = audio.currentTime
  try {
    out.gain.cancelScheduledValues(now)
    out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), now)
    out.gain.exponentialRampToValueAtTime(0.0001, now + 0.3)
  } catch {
    // Gone at once instead.
  }
  window.setTimeout(() => out.disconnect(), 400)
}
