import { RESOURCES, type Build, type Card, type Cost, type Port, type Res } from './logic'

/** How Server Colony looks: the resources' signs and colours, the seats' colours. */
export const RES_ICON: Record<Res, string> = { fibre: '🧵', power: '⚡', coffee: '☕', water: '💧', silicon: '🪨' }
export const RES_COLOR: Record<Res, string> = { fibre: '#84cc16', power: '#facc15', coffee: '#a16207', water: '#38bdf8', silicon: '#94a3b8' }
export const WASTE_ICON = '♻️'
export const WASTE_COLOR = '#d6d3d1'
export const PORT_ICON: Record<Port, string> = { ...RES_ICON, any: '🏦' }
export const BUILD_ICON: Record<Build, string> = { cable: '🔗', node: '🖥️', centre: '🏢', card: '🃏' }
export const CARD_ICON: Record<Card, string> = { firewall: '🛡️', uptime: '⭐', crew: '👷', drop: '📦', scrape: '🧲' }
/** You, then the three bots. */
export const SEAT_COLORS = ['#dc2626', '#2563eb', '#9333ea', '#0d9488'] as const

/** [cards] as signs, e.g. ⚡⚡☕; past four of one kind as ⚡×5. */
export function icons(cards: Cost | undefined): string {
  if (!cards) return ''
  return RESOURCES.flatMap(res => {
    const count = cards[res] ?? 0
    if (!count) return []
    return [count > 4 ? `${RES_ICON[res]}×${count}` : RES_ICON[res].repeat(count)]
  }).join('')
}
