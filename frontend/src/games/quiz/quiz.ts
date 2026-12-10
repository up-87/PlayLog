/** Quiz Fight as the server gives it: /api/quiz/… */

export type Category = { id: string; name: string; icon: string }

export type DuelAction = 'CHOOSE' | 'PLAY' | 'WAIT' | 'MATCHING' | 'FINISHED' | 'DECLINED'
export type DuelOutcome = 'WON' | 'LOST' | 'DRAW'

/** An answer given: its text, none when the time ran out. */
export type GivenAnswer = { text?: string | null; right: boolean }
export type QuestionRow = { question: string; correct: string; mine?: GivenAnswer | null; theirs?: GivenAnswer | null }
/** A leg: the categories offered, who chose, the one chosen, and its questions in the order asked. */
export type Leg = { leg: number; chooser?: string | null; offered: Category[]; category?: Category | null; rows: QuestionRow[] }

export type Duel = {
  id: string
  language: string
  opponent?: string | null
  opponentRating?: number | null
  myRating: number
  invited: boolean
  iStarted: boolean
  action: DuelAction
  offered: Category[]
  legs: Leg[]
  myScore: number
  opponentScore: number
  outcome?: DuelOutcome | null
  ratingChange?: number | null
  forfeited: boolean
  deadline?: string | null
  createdAt: string
  movedAt: string
}

export type Question = { leg: number; slot: number; category: string; question: string; answers: string[]; seconds: number; remainingMillis: number }

export type Reveal = {
  leg: number
  slot: number
  choice?: number | null
  correct: number
  right: boolean
  opponent?: { choice?: number | null; right: boolean } | null
  duel: Duel
}

export type Profile = { rating: number; duels: number; rank?: number | null; mail: boolean; languages: string[]; opponents: string[] }

export type RankEntry = { rank: number; username: string; rating: number; duels: number; mine: boolean }
export type Ranking = { top: RankEntry[]; mine?: RankEntry | null }

export type CategoryInfo = { id: string; language: string; slug: string; name: string; icon: string; active: boolean; questions: number }

export type QuestionStatus = 'ACTIVE' | 'PENDING' | 'RETIRED'
export type BankQuestion = {
  id: string
  categoryId: string
  category: string
  language: string
  question: string
  correct: string
  wrong: string[]
  status: QuestionStatus
  author?: string | null
  asked: number
  answeredRight: number
  createdAt: string
}

export const json = (body: unknown): RequestInit => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** Whose turn it is decides the order of the list: what waits for the reader first. */
export const waitsForMe = (duel: Duel) => duel.action === 'CHOOSE' || duel.action === 'PLAY'
