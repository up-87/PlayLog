import { reactive, type Ref } from 'vue'

/**
 * What happened at the table, as sentences: kept here while a game is on, so the table's top bar
 * can open it as a log, where the board itself shows the moves.
 */
export type LogLine = { seq: number; text: string; mine: boolean }

export const tableLog = reactive({
  lines: [] as LogLine[],
  open: false,
  /** Lines come since the log was last open. */
  unread: 0,
})

export function logLine(line: LogLine) {
  tableLog.lines = [...tableLog.lines.slice(-79), line]
  if (!tableLog.open) tableLog.unread++
}

export function clearLog() {
  tableLog.lines = []
  tableLog.unread = 0
  tableLog.open = false
}

import type { InjectionKey } from 'vue'

/** The latest move of each seat, as a few words for a bubble at that seat, gone after a moment. */
export type SeatNote = { seq: number; text: string }
export const SEAT_NOTES: InjectionKey<Ref<Record<number, SeatNote>>> = Symbol('seat-notes')
/** How many seat strips show the seats now: with none (the games of two), the moves are toasts. */
export const SEAT_STRIPS: InjectionKey<Ref<number>> = Symbol('seat-strips')
