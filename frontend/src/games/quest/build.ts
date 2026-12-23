/**
 * Tools for building a world's maps by hand: a grid of tile letters to paint on with shapes and
 * stamps, and rooms of a dungeon joined side by side. All of it is fixed: the same map every time.
 */
export class Grid {
  readonly cells: string[][]
  readonly cols: number
  readonly rows: number
  constructor(cols: number, rows: number, fill: string) {
    this.cols = cols
    this.rows = rows
    this.cells = Array.from({ length: rows }, () => Array.from({ length: cols }, () => fill))
  }

  get(col: number, row: number) {
    return this.cells[row]?.[col] ?? ''
  }

  set(col: number, row: number, char: string) {
    if (row >= 0 && row < this.rows && col >= 0 && col < this.cols) this.cells[row]![col] = char
    return this
  }

  rect(col: number, row: number, w: number, h: number, char: string) {
    for (let r = row; r < row + h; r++) for (let c = col; c < col + w; c++) this.set(c, r, char)
    return this
  }

  /** A blob: an ellipse with a ragged edge. */
  blob(col: number, row: number, rx: number, ry: number, char: string, seed = 1, only?: string) {
    for (let r = Math.floor(row - ry - 2); r <= row + ry + 2; r++) {
      for (let c = Math.floor(col - rx - 2); c <= col + rx + 2; c++) {
        const d = ((c - col) / rx) ** 2 + ((r - row) / ry) ** 2
        const edge = 1 + (noise(c, r, seed) - 0.5) * 0.5
        if (d <= edge && (!only || only.includes(this.get(c, r)))) this.set(c, r, char)
      }
    }
    return this
  }

  /** A band [width] wide along the points, as a path or a river. */
  line(points: [number, number][], width: number, char: string, only?: string) {
    for (let i = 0; i < points.length - 1; i++) {
      const [c0, r0] = points[i]!
      const [c1, r1] = points[i + 1]!
      const steps = Math.max(Math.abs(c1 - c0), Math.abs(r1 - r0)) * 2 || 1
      for (let s = 0; s <= steps; s++) {
        const c = c0 + ((c1 - c0) * s) / steps
        const r = r0 + ((r1 - r0) * s) / steps
        for (let dr = 0; dr < width; dr++) {
          for (let dc = 0; dc < width; dc++) {
            const cc = Math.round(c - (width - 1) / 2 + dc)
            const rr = Math.round(r - (width - 1) / 2 + dr)
            if (!only || only.includes(this.get(cc, rr))) this.set(cc, rr, char)
          }
        }
      }
    }
    return this
  }

  /** Sprinkles [char] over a rectangle where the tile is one of [on], by a fixed noise. */
  scatter(col: number, row: number, w: number, h: number, char: string, density: number, seed: number, on = '.') {
    for (let r = row; r < row + h; r++) {
      for (let c = col; c < col + w; c++) if (on.includes(this.get(c, r)) && noise(c, r, seed) < density) this.set(c, r, char)
    }
    return this
  }

  /** Lays [art] with its top left at [col], [row]; a space leaves the tile as it is. */
  stamp(col: number, row: number, art: readonly string[]) {
    art.forEach((line, r) => [...line].forEach((char, c) => { if (char !== ' ') this.set(col + c, row + r, char) }))
    return this
  }

  /** Turns every [from] tile that touches [near] into [to]: a shore, a hedge. */
  edge(from: string, near: string, to: string) {
    const marks: [number, number][] = []
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        if (!from.includes(this.get(c, r))) continue
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dc, dr]) => near.includes(this.get(c + dc!, r + dr!)))) marks.push([c, r])
      }
    }
    for (const [c, r] of marks) this.set(c, r, to)
    return this
  }

  lines() {
    return this.cells.map(row => row.join(''))
  }
}

/** A fixed noise in 0–1 for a tile. */
export function noise(col: number, row: number, seed: number) {
  let h = (col * 374761393 + row * 668265263 + seed * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

export const CELL_W = 16
export const CELL_H = 13
const WALLS = Array.from({ length: CELL_H }, () => '#'.repeat(CELL_W))

/** Rooms of 16 × 13 side by side into one map; an empty place is solid wall. */
export function join(grid: (readonly string[] | null)[][]): string[] {
  const rows: string[] = []
  for (const line of grid) {
    for (let y = 0; y < CELL_H; y++) rows.push(line.map(room => (room ?? WALLS)[y] ?? '#'.repeat(CELL_W)).join(''))
  }
  return rows
}

/** A tile given by its room in a joined map and its place in that room. */
export const at = (cx: number, cy: number, col: number, row: number) => ({ col: cx * CELL_W + col, row: cy * CELL_H + row })
