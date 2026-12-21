import { inject, type InjectionKey, type ShallowRef } from 'vue'
import type { Career, Player } from '../model'
import { banIn, overall, type Comp } from '../model'
import { CURRENCY } from '../names'

/** What every screen of the manager gets: the career, and a way to change it that redraws and saves. */
export type ManagerContext = {
  career: ShallowRef<Career>
  /** Runs [change] on the career, then redraws the screens and keeps the career on this device. */
  act: (change: (career: Career) => void) => void
  /** Opens a screen by its key. */
  go: (screen: Screen) => void
  /** Opens a player's card. */
  showPlayer: (id: number) => void
}
export type Screen = 'office' | 'squad' | 'tactics' | 'training' | 'club' | 'table' | 'market'
export const SCREENS: readonly { key: Screen; icon: string }[] = [
  { key: 'office', icon: '🏢' },
  { key: 'squad', icon: '👥' },
  { key: 'tactics', icon: '📋' },
  { key: 'training', icon: '🏃' },
  { key: 'club', icon: '🏟️' },
  { key: 'table', icon: '📊' },
  { key: 'market', icon: '💱' },
]

export const MANAGER: InjectionKey<ManagerContext> = Symbol('manager')
export const useManager = () => inject(MANAGER)!

/** Money in thousands, shortly: €350k, €1.2M. */
export function money(career: Pick<Career, 'country'>, thousands: number, signed = false): string {
  const sign = thousands < 0 ? '−' : signed && thousands > 0 ? '+' : ''
  const value = Math.abs(thousands)
  const currency = CURRENCY[career.country]
  if (value >= 1000) return `${sign}${currency}${(value / 1000).toFixed(value >= 10000 ? 0 : 1)}M`
  return `${sign}${currency}${value >= 10 ? Math.round(value) : value.toFixed(1)}k`
}

/** A colour for an overall: grey, green, gold. */
export const ovrColor = (value: number) => (value >= 75 ? '#d4a017' : value >= 63 ? '#16a34a' : value >= 52 ? '#2563eb' : '#6b7280')
export const POS_COLORS: Record<Player['pos'], string> = { GK: '#f59e0b', DF: '#2563eb', MF: '#16a34a', FW: '#dc2626' }

/** How many stars a scout gives a player's promise, 1–5; undefined without a scout. */
export function promise(career: Career, player: Player): number | undefined {
  const scout = career.staff.scout?.level ?? 0
  if (!scout && player.club !== career.clubId) return undefined
  if (!scout && player.age > 21) return undefined
  // Without a scout only the youngsters of the club are guessed, roughly.
  const fuzz = scout ? Math.max(0, 5 - scout) * 1.5 : 6
  const seen = player.pot + (((player.id * 7919) % 11) - 5) * (fuzz / 5)
  return Math.max(1, Math.min(5, Math.round((seen - 40) / 10)))
}

/** A player's bans, by competition: the league plain, the cup with a cup, abroad with a globe. */
export const COMP_ICONS: Record<Comp, string> = { league: '', cup: '🏆', cont: '🌍' }
export const bansOf = (player: Player) => COMPS.map((comp) => ({ comp, count: banIn(player, comp) })).filter((entry) => entry.count > 0)
const COMPS: readonly Comp[] = ['league', 'cup', 'cont']

export const fitColor = (fit: number) => (fit >= 80 ? '#16a34a' : fit >= 60 ? '#eab308' : '#dc2626')
export const formIcon = (form: number) => (form >= 1.5 ? '⏫' : form >= 0.5 ? '🔼' : form <= -1.5 ? '⏬' : form <= -0.5 ? '🔽' : '▪️')
export { overall }
