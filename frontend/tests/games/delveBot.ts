import { CARDS, stats } from '@/games/delve/cards'
import { buyCard, canPlay, damageOf, endTurn, enter, leave, meetStranger, openChest, playCard, removeCard, rest, takeReward, type Run } from '@/games/delve/logic'

/** A plain player: blocks what is coming, else hits the weakest foe hardest, and picks attacks and blocks from rewards. */
export function playRun(run: Run, limit = 4000): Run {
  for (let step = 0; step < limit && run.screen.kind !== 'over'; step++) {
    const screen = run.screen
    if (screen.kind === 'map') {
      const rooms = run.map[run.floor]!
      const want = run.hp < run.maxHp * 0.5 ? ['rest', 'chest', 'shop', 'fight', 'stranger', 'elite', 'boss'] : ['fight', 'elite', 'chest', 'shop', 'stranger', 'rest', 'boss']
      const best = [...rooms.keys()].sort((a, b) => want.indexOf(rooms[a]!) - want.indexOf(rooms[b]!))[0]!
      enter(run, best)
    } else if (screen.kind === 'fight') {
      const fight = screen.fight
      const incoming = fight.foes.filter(foe => foe.hp > 0).reduce((sum, foe) => sum + (foe.intent.damage ?? 0) * (foe.intent.hits ?? 1), 0)
      let played = false
      const order = [...fight.hand.keys()].filter(i => canPlay(fight, i))
      const value = (i: number) => {
        const s = stats(fight.hand[i]!)
        const def = CARDS[fight.hand[i]!.id]
        const needBlock = incoming - fight.me.block
        let v = 0
        if (s.block && needBlock > 0) v += Math.min(s.block, needBlock) * 1.2
        if (s.damage !== undefined) v += damageOf(fight, s.damage) * (s.hits ?? 1) * (s.all ? fight.foes.filter(f => f.hp > 0).length : 1)
        if (def.type === 'power') v += 12
        if (s.draw || s.energy) v += 6
        if (s.poison) v += s.poison * 1.5
        if (s.vulnerable || s.weak) v += 5
        return v / Math.max(1, s.cost)
      }
      order.sort((a, b) => value(b) - value(a))
      if (order.length && value(order[0]!) > 0) {
        const target = fight.foes.reduce((best, foe, i) => (foe.hp > 0 && (fight.foes[best]!.hp <= 0 || foe.hp < fight.foes[best]!.hp) ? i : best), 0)
        playCard(run, order[0]!, target)
        played = true
      }
      if (!played) endTurn(run)
    } else if (screen.kind === 'reward') {
      const pick = screen.reward.cards.find(id => CARDS[id].type !== 'skill' || id === 'brace' || id === 'wall') ?? screen.reward.cards[0]
      takeReward(run, run.deck.length < 22 ? pick : undefined)
    } else if (screen.kind === 'rest') {
      if (run.hp < run.maxHp * 0.7) rest(run, 'heal')
      else {
        const index = run.deck.findIndex(card => !card.up && card.id !== 'defend')
        rest(run, index >= 0 ? index : 'heal')
      }
      leave(run)
    } else if (screen.kind === 'shop') {
      const strike = run.deck.findIndex(card => card.id === 'strike')
      if (strike >= 0) removeCard(run, strike)
      screen.shop.cards.forEach((_, i) => buyCard(run, i))
      leave(run)
    } else if (screen.kind === 'chest') {
      openChest(run)
      leave(run)
    } else if (screen.kind === 'stranger') {
      meetStranger(run, screen.stranger.kind !== 'gamble' && run.hp > 30)
      leave(run)
    }
  }
  return run
}
