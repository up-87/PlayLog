import { buy, canFly, fly, GOODS, price, refuel, sell, sellPrice, trip, upgrade, upgradeCost, used, wait, worth, type Game, type Good } from '@/games/hauler/logic'

/** A plain trader: sells what pays, buys the good with the best profit a day to the best planet in reach, and upgrades the hold when rich. */
export function playGame(game: Game, smart = true): Game {
  for (let step = 0; step < 400 && !game.over; step++) {
    for (const good of GOODS) if (game.cargo[good]) sell(game, good, game.cargo[good])
    if (smart && game.planets[game.at]!.shipyard) {
      for (const kind of ['hold', 'engine', 'hold', 'shields'] as const) {
        const cost = upgradeCost(game, kind)
        if (cost !== undefined && game.credits > cost * 2.2) upgrade(game, kind)
      }
    }
    refuel(game)
    let best: { good?: Good; to: number; rate: number } | undefined
    for (let to = 0; to < game.planets.length; to++) {
      if (!canFly(game, to)) continue
      const { days } = trip(game, to)
      let rate = -1
      let pick: Good | undefined
      for (const good of GOODS) {
        const cost = price(game, game.at, good)
        const units = Math.min(game.ship.hold - used(game), Math.floor(game.credits / cost))
        const gain = (sellPrice(game, to, good) * 0.9 - cost) * units
        if (gain / days > rate) {
          rate = gain / days
          pick = gain > 0 ? good : undefined
        }
      }
      if (!best || rate > best.rate) best = { good: pick, to, rate }
    }
    if (!best) {
      wait(game)
      continue
    }
    if (best.good) buy(game, best.good, game.ship.hold)
    fly(game, best.to)
  }
  return game
}
export { worth }
