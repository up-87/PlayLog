import { build, coverage, H, month, totals, W, type Tool, type Town } from '@/games/borough/logic'

/**
 * A plain player for the tests: lays a grid of streets row by row, homes between them with a park
 * and shops among them, workshops at the edges, and a plant and a pump wherever coverage runs out,
 * building what money allows each month.
 */
export function plan(town: Town): { i: number; tool: Tool }[] {
  void town
  const steps: { i: number; tool: Tool }[] = []
  const at = (x: number, y: number) => y * W + x
  const zoneRows = [0, 2, 3, 5, 6, 8, 9, 11, 12, 14]
  // Block by block: the left half first, then over the river.
  for (const [from, to] of [[0, 11], [11, W]] as const)
    for (const y of [7, 4, 10, 1, 13]) {
      for (let y2 = Math.min(7, y); y2 <= Math.max(7, y); y2++) steps.push({ i: at(1, y2), tool: 'road' })
      for (let x = from; x < to; x++) steps.push({ i: at(x, y), tool: 'road' })
      for (const zy of [y - 1, y + 1]) {
        if (!zoneRows.includes(zy)) continue
        for (let x = Math.max(2, from); x < to; x++) {
          // Workshops in the east, away from homes; a park and a shop in every few lots.
          const tool: Tool = x >= W - 4 || x === 9 || x === 10 ? 'works' : x % 5 === 4 ? 'park' : x % 5 === 2 ? 'shop' : 'home'
          steps.push({ i: at(x, zy), tool })
        }
      }
    }
  return steps
}

/** Plays [town] for up to [months] months with [plan], placing a plant or a pump where zones go without; the people reached. */
export function playPlan(town: Town, months: number): number {
  const steps = plan(town)
  let next = 0
  let lastService = 0
  // A plant and a pump first, by the first streets.
  for (const [x, y, tool] of [[6, 5, 'power'], [6, 9, 'pump']] as const) {
    const i = y * W + x
    if (town.tiles[i]!.kind === 'water') continue
    build(town, i, 'clear')
    build(town, i, tool)
  }
  for (let m = 0; m < months && !town.over; m++) {
    // Fix coverage first, a plant or a pump at a time.
    coverage(town)
    const due = m - lastService >= 4
    const zones = town.tiles.flatMap((tile, i) => (tile.kind === 'home' || tile.kind === 'shop' || tile.kind === 'works' ? [i] : []))
    const darkZone = zones.find(i => !town.powered[i])
    const dryZone = zones.find(i => !town.watered[i])
    for (const [lack, tool] of [[darkZone, 'power'], [dryZone, 'pump']] as const) {
      if (lack === undefined || !due) continue
      const { x, y } = { x: lack % W, y: Math.floor(lack / W) }
      // The nearest free spot to it, on a zone row.
      for (let d = 0; d < 4; d++) {
        let placed = false
        for (let dx = -d; dx <= d && !placed; dx++)
          for (let dy = -d; dy <= d && !placed; dy++) {
            const nx = x + dx
            const ny = y + dy
            if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue
            const j = ny * W + nx
            const tile = town.tiles[j]!
            if (town.money < (tool === 'power' ? 1000 : 600)) continue
            // An empty lot makes way for it.
            if ((tile.kind === 'home' || tile.kind === 'shop') && tile.level === 0) build(town, j, 'clear')
            if (tile.kind === 'grass' || tile.kind === 'trees') placed = build(town, j, tool)
          }
        if (placed) {
          lastService = m
          break
        }
      }
    }
    while (next < steps.length && town.money > 900) {
      const step = steps[next]!
      const tile = town.tiles[step.i]!
      if (tile.kind === 'grass' || tile.kind === 'trees' || (tile.kind === 'water' && step.tool === 'road')) build(town, step.i, step.tool)
      next++
    }
    if ((m === 24 || m === 48) && town.money > 2000) {
      const spot = town.tiles.findIndex((tile, i) => tile.kind === 'home' && tile.level === 0 && i % W < 12)
      if (spot >= 0 && build(town, spot, 'clear')) build(town, spot, 'school')
    }
    month(town)
  }
  return totals(town).people
}
