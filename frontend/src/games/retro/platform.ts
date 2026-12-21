/**
 * A body standing, running and falling among tiles of 16 pixels: [x] its middle, [y] its feet,
 * [hw] half its width, [h] its height. Solid tiles stop it from every side; platforms only from
 * above, when it comes down onto them.
 */
export type Body = { x: number; y: number; hw: number; h: number; vx: number; vy: number; ground: boolean; wall: -1 | 0 | 1; ceiling: boolean }

export const TILE = 16

export function moveBody(b: Body, dt: number, solid: (col: number, row: number) => boolean, platform: (col: number, row: number) => boolean = () => false) {
  b.wall = 0
  if (b.vx) {
    let nx = b.x + b.vx * dt
    const right = b.vx > 0
    const edge = right ? nx + b.hw : nx - b.hw
    const col = Math.floor((right ? edge - 0.001 : edge) / TILE)
    const top = Math.floor((b.y - b.h + 0.5) / TILE)
    const bottom = Math.floor((b.y - 0.5) / TILE)
    for (let row = top; row <= bottom; row++) {
      if (!solid(col, row)) continue
      nx = right ? col * TILE - b.hw : (col + 1) * TILE + b.hw
      b.wall = right ? 1 : -1
      b.vx = 0
      break
    }
    b.x = nx
  }
  b.ground = false
  b.ceiling = false
  const left = Math.floor((b.x - b.hw + 0.5) / TILE)
  const right = Math.floor((b.x + b.hw - 0.5) / TILE)
  let ny = b.y + b.vy * dt
  if (b.vy >= 0) {
    const row = Math.floor(ny / TILE)
    const before = b.y
    for (let col = left; col <= right; col++) {
      if (solid(col, row) || (platform(col, row) && before <= row * TILE + 0.01)) {
        if (ny >= row * TILE) {
          ny = row * TILE
          b.ground = true
          b.vy = 0
        }
        break
      }
    }
  } else {
    const row = Math.floor((ny - b.h) / TILE)
    for (let col = left; col <= right; col++) {
      if (!solid(col, row)) continue
      ny = (row + 1) * TILE + b.h
      b.ceiling = true
      b.vy = 0
      break
    }
  }
  b.y = ny
}

/** Whether a body is touching a wall at its [side] (−1 left, 1 right). */
export function touchingWall(b: Body, side: -1 | 1, solid: (col: number, row: number) => boolean): boolean {
  const col = Math.floor((side > 0 ? b.x + b.hw + 1 : b.x - b.hw - 1) / TILE)
  const top = Math.floor((b.y - b.h + 2) / TILE)
  const bottom = Math.floor((b.y - 2) / TILE)
  for (let row = top; row <= bottom; row++) if (solid(col, row)) return true
  return false
}
