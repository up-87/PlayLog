import { Random } from '../random'
import { clubById, overall, playerById, ratingAt, slotsOf, squadOf, type Article, type Career, type Player, type Pos } from './model'
import { askingPrice, ownTier, rankOf, standings, wageBill, wageBudget } from './season'

/*
 * The local paper: every week it may print an article or two about how the club, the manager or a
 * player is doing, read from the career as it stands: a losing run, a striker who cannot score, a
 * talent nobody plays, a contract running out, a bigger club watching, a hole the scout could fill.
 * Each article points at what can be done about it (a player's card, a screen), and some let the
 * manager answer the press, which moves the board, the fans or the player a little.
 */

export type { Article }

type Draft = Omit<Article, 'id' | 'week'> & { weight: number }

/** Articles kept, newest first. */
const KEPT = 10
/** The same story about the same one is not told again for this many weeks; some stories wait longer. */
const QUIET = 8
const QUIET_FOR: Record<string, number> = { expiring: 20, interest: 14, star: 14, starContract: 10, scout: 5 }
/** Stories told about anyone: not again soon, whoever they are about. */
const ANYONE = new Set(['scout', 'interest', 'expiring'])

const avgRating = (player: Player) => (player.apps ? player.rating / player.apps : 0)

/** Everything the paper could write about this week. */
function drafts(career: Career): Draft[] {
  const out: Draft[] = []
  const club = clubById(career, career.clubId)
  const squad = squadOf(career, career.clubId)
  const eleven = career.tactics.eleven.map((id) => squad.find((player) => player.id === id)).filter((player): player is Player => !!player)
  const tier = ownTier(career)
  const table = tier < 3 ? standings(career, tier) : []
  const row = table.find((entry) => entry.club === career.clubId)
  const played = row?.played ?? 0
  const base = { club: club.name }

  // ---- The club and its manager ----
  if (row && played >= 3) {
    const form = row.form
    const losses = form.length - form.join('').replace(/L+$/, '').length
    const wins = form.length - form.join('').replace(/W+$/, '').length
    if (losses >= 3) out.push({ key: 'losingRun', params: { ...base, count: losses }, action: 'tactics', reactions: ['promise', 'blame'], tone: 'bad', weight: 6 + losses })
    if (wins >= 4) out.push({ key: 'winningRun', params: { ...base, count: wins }, reactions: ['humble', 'boast'], tone: 'good', weight: 5 + wins })
    const conceded = (entry: typeof row) => entry.ga / Math.max(1, entry.played)
    const scored = (entry: typeof row) => entry.gf / Math.max(1, entry.played)
    if (played >= 6 && [...table].sort((a, b) => conceded(b) - conceded(a)).slice(0, 2).includes(row))
      out.push({ key: 'leaky', params: { ...base, goals: row.ga, games: played }, action: 'market', tone: 'bad', weight: 4 })
    if (played >= 6 && [...table].sort((a, b) => scored(a) - scored(b)).slice(0, 2).includes(row))
      out.push({ key: 'blunt', params: { ...base, goals: row.gf, games: played }, action: 'market', tone: 'bad', weight: 4 })
    const rank = rankOf(career)
    if (career.goal && played >= 10 && rank > career.goal.rank + 3) out.push({ key: 'target', params: { ...base, rank, goal: career.goal.rank }, action: 'table', tone: 'bad', weight: 4 })
    if (rank === 1 && played >= 8) out.push({ key: 'top', params: { ...base, points: row.points }, action: 'table', tone: 'good', weight: 3 })
  }
  if (career.board < 35) out.push({ key: 'pressure', params: base, reactions: ['calm', 'defiant'], tone: 'bad', weight: 7 })
  if (wageBill(career) > wageBudget(career) * 1.05) out.push({ key: 'wages', params: base, action: 'squad', tone: 'bad', weight: 3 })
  if (career.money < 0) out.push({ key: 'broke', params: base, action: 'club', tone: 'bad', weight: 6 })
  const injured = squad.filter((player) => player.inj > 0)
  if (injured.length >= 3) out.push({ key: 'injuries', params: { ...base, count: injured.length }, action: 'club', tone: 'bad', weight: 3 + injured.length })
  if (eleven.length >= 11 && eleven.reduce((sum, player) => sum + player.fit, 0) / eleven.length < 74) out.push({ key: 'tired', params: base, action: 'training', tone: 'bad', weight: 4 })

  // ---- The players ----
  for (const player of squad) {
    const p = { ...base, player: player.name }
    const starts = eleven.includes(player)
    if (player.pos === 'FW' && player.apps >= 5 && player.goals / player.apps < 0.12)
      out.push({ key: 'drought', params: { ...p, games: player.apps, goals: player.goals }, player: player.id, action: 'player', reactions: ['back', 'drop'], tone: 'bad', weight: 5 })
    if (player.apps >= 4 && avgRating(player) >= 7)
      out.push({ key: player.con <= 1 ? 'starContract' : 'star', params: { ...p, rating: avgRating(player).toFixed(1) }, player: player.id, action: 'player', tone: player.con <= 1 ? 'bad' : 'good', weight: player.con <= 1 ? 6 : 4 })
    if (starts && player.form <= -1.5) out.push({ key: 'slump', params: p, player: player.id, action: 'player', reactions: ['back', 'rest'], tone: 'bad', weight: 4 })
    if (player.age <= 20 && player.apps <= 1 && player.pot >= overall(player) + 12 && career.day >= 4)
      out.push({ key: 'kid', params: { ...p, age: player.age }, player: player.id, action: 'tactics', reactions: ['promise', 'patience'], tone: 'neutral', weight: 3 })
  }
  const best = [...squad].sort((a, b) => overall(b) - overall(a))
  for (const player of best.slice(0, 5)) if (player.con <= 1 && career.day >= 8 && avgRating(player) < 7)
    out.push({ key: 'expiring', params: { ...base, player: player.name }, player: player.id, action: 'player', tone: 'bad', weight: 2 })
  // A bigger club watches the best player.
  const star = best[0]
  const bigger = career.clubs.filter((other) => other.tier < 3 && (other.tier < tier || (other.tier === tier && other.rep > club.rep + 10)))
  if (star && bigger.length && career.day >= 3) {
    const suitor = bigger[(star.id + career.season) % bigger.length]!
    out.push({ key: 'interest', params: { ...base, player: star.name, other: suitor.name }, player: star.id, action: 'player', tone: 'neutral', weight: 2 })
  }

  // ---- The scout: a player for the weakest line, one the club can afford ----
  if (eleven.length >= 11) {
    const slots = slotsOf(career.tactics.formation)
    const lines = new Map<Pos, number[]>()
    eleven.forEach((player, index) => {
      const pos = slots[index] ?? player.pos
      lines.set(pos, [...(lines.get(pos) ?? []), ratingAt(player, pos)])
    })
    const weakest = [...lines].map(([pos, values]) => ({ pos, value: values.reduce((a, b) => a + b, 0) / values.length })).sort((a, b) => a.value - b.value)[0]
    if (weakest) {
      const tip = career.market
        .map((id) => playerById(career, id))
        .filter((player): player is Player => !!player && player.club !== career.clubId && player.pos === weakest.pos && overall(player) >= weakest.value + 4 && askingPrice(player) <= Math.max(0, career.money))
        .sort((a, b) => overall(b) - overall(a))[0]
      if (tip) out.push({
        key: 'scout', params: { ...base, player: tip.name, other: tip.club ? clubById(career, tip.club).name : '—', pos: weakest.pos },
        player: tip.id, action: 'player', tone: 'neutral', weight: 2,
      })
    }
  }
  return out
}

/** The paper of the week: up to two new articles, never one told lately about the same one. */
export function writePress(career: Career) {
  if (career.day < 0 || career.sacked) return
  const random = new Random(career.seed, `press|${career.season}|${career.day}|${career.clubId}`)
  const press = career.press ?? []
  const recent = (draft: Draft) => press.some((article) => article.key === draft.key && (ANYONE.has(draft.key) || article.player === draft.player) && article.week > career.week - (QUIET_FOR[draft.key] ?? QUIET))
  let pool = drafts(career).filter((draft) => !recent(draft))
  // Most weeks there is something; a quiet week now and then.
  const count = pool.length ? (random.next() < 0.25 ? 0 : random.next() < 0.35 ? 2 : 1) : 0
  const written: Article[] = []
  for (let i = 0; i < count && pool.length; i++) {
    const total = pool.reduce((sum, draft) => sum + draft.weight, 0)
    let roll = random.next() * total
    const draft = pool.find((entry) => (roll -= entry.weight) < 0) ?? pool[0]!
    pool = pool.filter((entry) => entry !== draft && entry.key !== draft.key)
    const { weight: _weight, ...article } = draft
    void _weight
    written.push({ ...article, id: career.nextArticle ?? 1, week: career.week })
    career.nextArticle = (career.nextArticle ?? 1) + 1
  }
  career.press = [...written, ...press].slice(0, KEPT)
}

const clamp100 = (value: number) => Math.max(0, Math.min(100, Math.round(value * 10) / 10))
const lift = (player: Player | undefined, by: number) => {
  if (player) player.form = Math.max(-3, Math.min(3, player.form + by))
}

/** What the manager's answer to the press does: [board], [fans], the player's form, the squad's form, a rest. */
const ANSWERS: Record<string, { board?: number; fans?: number; form?: number; squad?: number; rest?: boolean }> = {
  'losingRun.promise': { board: 3, fans: 1 },
  'losingRun.blame': { fans: 2, board: -2 },
  'winningRun.humble': { squad: 0.3 },
  'winningRun.boast': { fans: 4, board: 1, squad: -0.3 },
  'pressure.calm': { board: 3 },
  'pressure.defiant': { fans: 4, board: -3 },
  'drought.back': { form: 1.2, fans: -1 },
  'drought.drop': { form: -1, fans: 1 },
  'slump.back': { form: 1 },
  'slump.rest': { form: 0.5, rest: true },
  'kid.promise': { fans: 3, form: 1 },
  'kid.patience': { board: 1 },
}

/** The manager answers article [id] with [choice]. */
export function answerPress(career: Career, id: number, choice: string) {
  const article = career.press?.find((entry) => entry.id === id)
  if (!article || article.reacted || !article.reactions?.includes(choice)) return
  article.reacted = choice
  const effect = ANSWERS[`${article.key}.${choice}`] ?? {}
  career.board = clamp100(career.board + (effect.board ?? 0))
  career.fans = clamp100(career.fans + (effect.fans ?? 0))
  const player = article.player ? playerById(career, article.player) : undefined
  if (player && player.club === career.clubId) {
    lift(player, effect.form ?? 0)
    if (effect.rest) player.fit = Math.min(100, player.fit + 20)
  }
  if (effect.squad) for (const member of squadOf(career, career.clubId)) lift(member, effect.squad)
}

/** The effects of an answer, for its button: board, fans, form. */
export const answerEffect = (key: string, choice: string) => ANSWERS[`${key}.${choice}`] ?? {}
