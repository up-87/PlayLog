import { buyToy, canPlace, COST, fight, moveToy, reroll, sellToy, TEAM, TOYS, type Game } from '@/games/brawl/logic'

/** A plain player: merges when it can, else buys the highest tier into a free slot (or over the weakest), rerolls with spare gold, sturdy toys up front. */
export function playGame(game: Game): Game {
  for (let round = 0; round < 60 && !game.over; round++) {
    for (let guard = 0; guard < 30 && game.gold >= 1; guard++) {
      let done = false
      if (game.gold >= COST) {
        for (let i = 0; i < game.shop.length && !done; i++)
          for (let slot = 0; slot < TEAM && !done; slot++) if (game.team[slot]?.id === game.shop[i] && canPlace(game, i, slot)) done = buyToy(game, i, slot)
        if (!done) {
          const order = game.shop.map((id, i) => ({ id, i })).filter(e => e.id).sort((a, b) => TOYS[b.id!].tier - TOYS[a.id!].tier)
          const best = order[0]
          if (best) {
            let free = game.team.findIndex(t => !t)
            if (free < 0) {
              const weakest = game.team.reduce((low, t, i) => (t!.attack + t!.hp < game.team[low]!.attack + game.team[low]!.hp ? i : low), 0)
              if (TOYS[best.id!].tier > TOYS[game.team[weakest]!.id].tier) {
                sellToy(game, weakest)
                free = weakest
              }
            }
            if (free >= 0) done = buyToy(game, best.i, free)
          }
        }
      }
      if (!done && !reroll(game)) break
    }
    for (let a = 0; a < TEAM; a++) for (let b = a + 1; b < TEAM; b++) {
      const x = game.team[a], y = game.team[b]
      if (!x && y) moveToy(game, b, a)
      else if (x && y && y.hp > x.hp) moveToy(game, b, a)
    }
    fight(game)
  }
  return game
}
