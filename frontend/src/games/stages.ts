/** A stage as GET /api/games/{game}/stages lists it. */
export type Stage = {
  id: string
  game: string
  code: string
  title: string
  author?: string
  mine: boolean
  curated: boolean
  up: number
  down: number
  vote?: 'UP' | 'DOWN' | null
  createdAt: string
}

export type StageList = 'CURATED' | 'TOP' | 'NEW' | 'MINE'
export const STAGE_LISTS: readonly StageList[] = ['CURATED', 'TOP', 'NEW', 'MINE']

export type Page<T> = { items: T[]; page: number; size: number; totalElements: number; totalPages: number }

export type HighScore = { rank: number; username: string; score: number; at: string; mine: boolean }
export type HighScoreTable = { game: string; level: string; top: HighScore[]; mine?: HighScore | null }

export const json = (body: unknown): RequestInit => ({ headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
