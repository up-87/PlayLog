import { ref } from 'vue'

/**
 * Little chip sounds for the retro games, made on the spot: a sweep of one wave, or a puff of noise.
 * Off and on for all of them at once, kept on this device.
 */
const KEY = 'playlog.retro.sound'
export const soundOn = ref(readSetting())

function readSetting() {
  try {
    return localStorage.getItem(KEY) !== '0'
  } catch {
    return true
  }
}

export function toggleSound() {
  soundOn.value = !soundOn.value
  try {
    localStorage.setItem(KEY, soundOn.value ? '1' : '0')
  } catch {
    // Then for this visit only.
  }
}

type Tone = { wave: OscillatorType | 'noise'; from: number; to: number; ms: number; volume?: number; then?: Tone }

/** The sounds by name: what each retro game asks for. */
const TONES: Record<string, Tone> = {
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
  coin: { wave: 'square', from: 990, to: 990, ms: 50, volume: 0.07, then: { wave: 'square', from: 1320, to: 1320, ms: 110, volume: 0.07 } },
  heart: { wave: 'triangle', from: 660, to: 990, ms: 120, volume: 0.12 },
  key: { wave: 'triangle', from: 880, to: 1760, ms: 180, volume: 0.12 },
  open: { wave: 'triangle', from: 220, to: 440, ms: 200, volume: 0.12 },
  door: { wave: 'square', from: 140, to: 70, ms: 180, volume: 0.1 },
  push: { wave: 'noise', from: 300, to: 200, ms: 120, volume: 0.08 },
  fire: { wave: 'noise', from: 900, to: 300, ms: 200, volume: 0.1 },
  hook: { wave: 'square', from: 1500, to: 600, ms: 120, volume: 0.06 },
  talk: { wave: 'square', from: 700, to: 700, ms: 25, volume: 0.03 },
  item: { wave: 'triangle', from: 523, to: 523, ms: 140, volume: 0.13, then: { wave: 'triangle', from: 659, to: 659, ms: 140, volume: 0.13, then: { wave: 'triangle', from: 784, to: 784, ms: 140, volume: 0.13, then: { wave: 'triangle', from: 1047, to: 1047, ms: 380, volume: 0.13 } } } },
  secret: { wave: 'square', from: 784, to: 784, ms: 90, volume: 0.07, then: { wave: 'square', from: 740, to: 740, ms: 90, volume: 0.07, then: { wave: 'square', from: 622, to: 622, ms: 90, volume: 0.07, then: { wave: 'square', from: 440, to: 440, ms: 90, volume: 0.07, then: { wave: 'square', from: 415, to: 415, ms: 90, volume: 0.07, then: { wave: 'square', from: 659, to: 659, ms: 90, volume: 0.07, then: { wave: 'square', from: 831, to: 831, ms: 90, volume: 0.07, then: { wave: 'square', from: 1047, to: 1047, ms: 200, volume: 0.07 } } } } } } } },
  save: { wave: 'triangle', from: 392, to: 392, ms: 150, volume: 0.12, then: { wave: 'triangle', from: 523, to: 523, ms: 300, volume: 0.12 } },
  boss: { wave: 'sawtooth', from: 110, to: 55, ms: 700, volume: 0.15 },
  fall: { wave: 'square', from: 800, to: 100, ms: 450, volume: 0.08 },
  alarm: { wave: 'square', from: 660, to: 440, ms: 300, volume: 0.06 },
}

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

function play(tone: Tone, at: number) {
  const ctx = audio!
  const gain = ctx.createGain()
  const seconds = tone.ms / 1000
  gain.gain.setValueAtTime(tone.volume ?? 0.1, at)
  gain.gain.exponentialRampToValueAtTime(0.0005, at + seconds)
  gain.connect(ctx.destination)
  if (tone.wave === 'noise') {
    if (!noise) {
      noise = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate)
      const data = noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    const source = ctx.createBufferSource()
    source.buffer = noise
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
  if (tone.then) play(tone.then, at + seconds)
}

/** Plays the sound [name], unless sounds are off. */
export function sfx(name: SoundName) {
  if (!soundOn.value) return
  const ctx = context()
  if (!ctx) return
  try {
    play(TONES[name]!, ctx.currentTime + 0.005)
  } catch {
    // A sound that cannot be made is left out.
  }
}

/** Plays one soft note of [frequency] Hz, unless sounds are off: for a tune played note by note. */
export function chime(frequency: number, ms = 320) {
  if (!soundOn.value) return
  const ctx = context()
  if (!ctx) return
  try {
    play({ wave: 'triangle', from: frequency, to: frequency, ms, volume: 0.12 }, ctx.currentTime + 0.005)
  } catch {
    // A sound that cannot be made is left out.
  }
}
