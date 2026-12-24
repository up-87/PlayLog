import type { Event, Run } from './logic'

/**
 * Comet Wing's radio: the squad talks to the pilot, and each boss talks too, mostly to taunt. What
 * happens in the run (logic events) turns into lines, which wait their turn in a short queue; a
 * boss's words go before the squad's chatter. Each line is a text, games.wing.radio.<id>, said by
 * one speaker; the game shows it with the speaker's face and reads it out loud.
 */

export type Speaker = 'juno' | 'bix' | 'sable' | `boss${number}`

/** How each one looks and sounds: a face, and the pitch and pace of the voice (speech synthesis). */
export const VOICES: Record<string, { face: string; pitch: number; rate: number; color: string }> = {
  juno: { face: '🦅', pitch: 1.1, rate: 1.02, color: '#4ad8c8' },
  bix: { face: '🦝', pitch: 1.6, rate: 1.18, color: '#ffd23a' },
  sable: { face: '🐕', pitch: 0.75, rate: 0.9, color: '#b8c0d0' },
  boss1: { face: '🦀', pitch: 0.4, rate: 0.85, color: '#ff5a3a' },
  boss2: { face: '🐝', pitch: 0.9, rate: 1.05, color: '#ffb030' },
  boss3: { face: '👁️', pitch: 0.55, rate: 0.8, color: '#d06aff' },
  boss4: { face: '⛈️', pitch: 0.5, rate: 1.0, color: '#8ab0ff' },
  boss5: { face: '❄️', pitch: 0.65, rate: 0.75, color: '#9ae8ff' },
  boss6: { face: '👑', pitch: 0.1, rate: 0.78, color: '#ff3a6a' },
}

export type Line = { id: string; who: Speaker }

/** Who briefs each stage as it begins, and who tells how to beat its boss. */
const BRIEF: Speaker[] = ['juno', 'sable', 'juno', 'bix', 'sable', 'juno']
const HINT: Speaker[] = ['juno', 'sable', 'bix', 'juno', 'sable', 'bix']

/** Lines said by turns, so the same one does not come twice in a row: [id, speaker]. */
const TURNS: Record<string, [string, Speaker][]> = {
  behind: [['behind1', 'juno'], ['behind2', 'sable'], ['behind3', 'bix']],
  lowShield: [['low1', 'juno'], ['low2', 'bix'], ['low3', 'sable']],
  power: [['power1', 'bix'], ['power2', 'juno']],
  lost: [['lost1', 'juno'], ['lost2', 'sable'], ['lost3', 'bix']],
  chargeKill: [['charge1', 'bix'], ['charge2', 'sable'], ['charge3', 'juno']],
  clear: [['clear1', 'juno'], ['clear2', 'bix'], ['clear3', 'sable']],
}

/** Seconds before an event of the same kind is talked about again. */
const QUIET: Record<string, number> = { behind: 14, lowShield: 25, power: 30, chargeKill: 18, lost: 0, clear: 0 }

const isBoss = (who: Speaker) => who.startsWith('boss')

export class Radio {
  /** What waits to be said. */
  queue: Line[] = []
  /** What is being said, and until when (seconds of the game). */
  now: { line: Line; until: number } | null = null
  private said = new Map<string, number>()
  private turns = new Map<string, number>()

  /** A line to say: a boss's goes before the squad's; the squad's oldest is dropped when four wait. */
  say(line: Line) {
    if (isBoss(line.who)) {
      const at = this.queue.findIndex(waiting => !isBoss(waiting.who))
      this.queue.splice(at < 0 ? this.queue.length : at, 0, line)
    } else this.queue.push(line)
    while (this.queue.length > 4) {
      const drop = this.queue.findIndex(waiting => !isBoss(waiting.who))
      this.queue.splice(drop < 0 ? 0 : drop, 1)
    }
  }

  /** The next of the lines said by turns for [kind], unless it was talked about too lately. */
  private turn(kind: string, time: number) {
    const last = this.said.get(kind)
    if (last !== undefined && time - last < (QUIET[kind] ?? 10)) return
    this.said.set(kind, time)
    const options = TURNS[kind]!
    const n = this.turns.get(kind) ?? 0
    this.turns.set(kind, n + 1)
    const [id, who] = options[n % options.length]!
    this.say({ id, who })
  }

  /** The briefing as a stage begins (on the first, a word on the charged shot too). */
  stage(n: number) {
    this.queue = this.queue.filter(line => !isBoss(line.who))
    this.say({ id: `brief${n}`, who: BRIEF[n - 1] ?? 'juno' })
    if (n === 1) this.say({ id: 'chargeTip', who: 'bix' })
  }

  /** What a step's events give to say. */
  hear(events: readonly Event[], run: Run, time: number) {
    const n = run.stageNo
    const boss = `boss${n}` as Speaker
    for (const event of events) {
      switch (event.kind) {
        case 'say':
          if (event.what) this.say({ id: event.what, who: 'sable' })
          break
        case 'behind':
        case 'lowShield':
        case 'chargeKill':
          this.turn(event.kind, time)
          break
        case 'ring':
          if (event.what === 'blue') this.turn('power', time)
          break
        case 'lost':
          // A boss in the fight gloats first.
          if (run.bossUp) this.say({ id: `b${n}gloat`, who: boss })
          this.turn('lost', time)
          break
        case 'rescue':
          this.say({ id: `help_${event.who}`, who: event.who as Speaker })
          break
        case 'saved':
          this.say({ id: `saved_${event.who}`, who: event.who as Speaker })
          break
        case 'mateHit':
          this.say({ id: `hit_${event.who}`, who: event.who as Speaker })
          break
        case 'boss':
          this.say({ id: `b${n}intro`, who: boss })
          this.say({ id: `b${n}hint`, who: HINT[n - 1] ?? 'juno' })
          break
        case 'armorDown':
          this.say({ id: `b${n}down`, who: boss })
          break
        case 'bossLow':
          this.say({ id: `b${n}low`, who: boss })
          break
        case 'clear':
          this.say({ id: `b${n}death`, who: boss })
          this.turn('clear', time)
          break
        case 'won':
          this.say({ id: 'won', who: 'juno' })
          break
      }
    }
  }

  /**
   * On to the next line when the one being said is done: returns the line begun, if any. [length]
   * tells how long a line is held at most, in seconds (its text read at an easy pace).
   */
  update(time: number, length: (line: Line) => number): Line | null {
    if (this.now && time < this.now.until) return null
    this.now = null
    const line = this.queue.shift()
    if (!line) return null
    this.now = { line, until: time + length(line) }
    return line
  }

  /** The voice finished the line: it stays on screen a moment more. */
  finish(time: number) {
    if (this.now) this.now.until = Math.min(this.now.until, time + 0.6)
  }

  clear() {
    this.queue = []
    this.now = null
  }
}
