import { checkedOptions } from '../../engine/types'
import { bingo } from '../../games/bingo'
import { againSolo, host, session } from '../../session'

/** Solo: Bingo dealt anew in the hall or as the calculator; together, the host sets it in the rules. */
export const canSwitchMode = () => session.role === 'solo'
export function switchMode(mode: 'hall' | 'calculator') {
  const current = checkedOptions(bingo.options, session.snapshot?.settings.options.bingo)
  host()?.configure({ options: { bingo: { ...current, mode } } })
  againSolo()
}
