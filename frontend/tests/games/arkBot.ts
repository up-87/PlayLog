import { aim, answer, autoPower, buyStuff, buyItem, caught, crewAi, flee, jump, leave, newRun, nextSector, roomOf, step, upgrade, upgradeReactor, type Run } from '@/games/ark/logic'
import { upgradeCost, reactorCost, SYSTEMS, WEAPONS, type SystemId } from '@/games/ark/ships'
import type { Level } from '@/games/registry'

/** A plain captain: heads for the exit, shops when rich, powers and crews the ark by rule, shoots the shields first. */
export function playRun(seed: string, level: Level, limit = 400): Run {
  const run = newRun(seed, level)
  for (let turn = 0; turn < limit && run.screen.kind !== 'over'; turn++) {
    const screen = run.screen
    if (screen.kind === 'fight') fightOut(run)
    else if (screen.kind === 'event') {
      if (screen.done) leave(run)
      else answer(run, run.ship.hp > run.ship.maxHp * 0.4)
    } else if (screen.kind === 'reward') leave(run)
    else if (screen.kind === 'store') {
      shop(run)
      leave(run)
    } else if (screen.kind === 'map') {
      improve(run)
      if (nextSector(run)) continue
      const here = run.beacons[run.at]!
      const choices = here.links.map(index => ({ index, beacon: run.beacons[index]! }))
      const score = ({ index, beacon }: (typeof choices)[number]) =>
        beacon.col * 10 - (caught(run, index) ? 30 : 0) + (beacon.kind === 'store' && run.scrap >= 40 && !beacon.visited ? 15 : 0) - (beacon.visited ? 6 : 0) + (beacon.kind === 'boss' || beacon.kind === 'exit' ? 5 : 0)
      choices.sort((a, b) => score(b) - score(a))
      jump(run, choices[0]!.index)
    }
  }
  return run
}

function fightOut(run: Run) {
  for (let tick = 0; tick < 20000 && run.screen.kind === 'fight'; tick++) {
    const fight = run.screen.fight
    if (tick % 10 === 0) {
      crewAi(run.ship)
      autoPower(run.ship)
      const foe = fight.foe
      const shields = roomOf(foe, 'shields')
      const weapons = roomOf(foe, 'weapons')
      const target = foe.guns.some(gun => gun.id === 'missile') && (foe.systems.weapons?.damage ?? 0) < 2 ? weapons : foe.layers > 0 || (foe.systems.shields?.level ?? 0) - (foe.systems.shields?.damage ?? 0) >= 2 ? shields : weapons
      run.ship.guns.forEach((_, index) => aim(run, index, target))
      // Badly hurt, or stuck against shields it cannot break: jump away.
      if ((run.ship.hp <= 6 || fight.time > 240) && fight.foe.plan !== 'warden') flee(run)
    }
    step(run)
  }
}

function shop(run: Run) {
  while (run.ship.hp < run.ship.maxHp * 0.85 && buyStuff(run, 'repair')) {}
  while (run.fuel < 7 && buyStuff(run, 'fuel')) {}
  while (run.missiles < 4 && buyStuff(run, 'missiles')) {}
  const store = run.beacons[run.at]!.store
  store?.items.forEach((item, index) => {
    if (item.kind === 'weapon' && item.id !== 'pulse' && run.ship.guns.length < 3 && run.scrap >= item.price + 10 && (run.ship.systems.weapons?.level ?? 0) >= 3 + WEAPONS[item.id].power) buyItem(run, index)
    if (item.kind === 'crew' && run.ship.crew.length < 5 && run.scrap >= item.price + 30) buyItem(run, index)
  })
}

type Goal = [SystemId | 'reactor', number]
const GOALS: Goal[] = [['shields', 4], ['reactor', 10], ['weapons', 4], ['reactor', 11], ['engines', 3], ['reactor', 12], ['shields', 6], ['reactor', 14], ['weapons', 5], ['reactor', 15], ['engines', 4], ['reactor', 16], ['weapons', 6], ['reactor', 18], ['shields', 8], ['reactor', 20]]
const levelOf = (run: Run, id: Goal[0]) => (id === 'reactor' ? run.ship.reactor : run.ship.systems[id]?.level ?? 0)
function improve(run: Run) {
  for (;;) {
    const goal = GOALS.find(([id, level]) => levelOf(run, id) < (id === 'reactor' ? level : Math.min(SYSTEMS[id].max, level)))
    if (!goal) break
    const [id] = goal
    const cost = id === 'reactor' ? reactorCost(run.ship.reactor) : upgradeCost(id, run.ship.systems[id]!.level)
    if (run.scrap < cost + 10) break
    if (!(id === 'reactor' ? upgradeReactor(run) : upgrade(run, id))) break
  }
}
