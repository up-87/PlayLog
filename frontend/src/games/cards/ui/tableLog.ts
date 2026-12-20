import { reactive, type Ref } from 'vue'

/**
 * What happened at the table, as sentences: kept here while a game is on, so the table's top bar
 * can open it as a log, where the board itself shows the moves.
 */
export type LogLine = { seq: number; text: string; mine: boolean }

export const tableLog = reactive({
  lines: [] as LogLine[],
  open: false,
})

export function logLine(line: LogLine) {
  tableLog.lines = [...tableLog.lines.slice(-79), line]
}

export function clearLog() {
  tableLog.lines = []
  tableLog.open = false
}

import type { InjectionKey } from 'vue'

/** The last move of each seat, as a few words for a bubble at that seat, until its next. */
export type SeatNote = { seq: number; text: string }
export const SEAT_NOTES: InjectionKey<Ref<Record<number, SeatNote>>> = Symbol('seat-notes')
/** How many seat strips show the seats now: with none (the games of two), the moves are toasts. */
export const SEAT_STRIPS: InjectionKey<Ref<number>> = Symbol('seat-strips')

const NOTES_STORAGE = 'playlog.cards.seatNotes'
let notesStored: string | null = null
try { notesStored = localStorage.getItem(NOTES_STORAGE) } catch { /* Then shown. */ }
/** Whether the seats show their last moves in bubbles (the log has them anyway); kept on the device. */
export const seatNotes = reactive({ on: notesStored !== 'off' })
export function showSeatNotes(on: boolean) {
  seatNotes.on = on
  try { localStorage.setItem(NOTES_STORAGE, on ? 'on' : 'off') } catch { /* Kept for this visit only. */ }
}
