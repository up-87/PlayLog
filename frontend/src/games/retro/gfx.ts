/**
 * Pixel art for the retro games: sprites written as rows of letters (a letter a colour, a dot
 * nothing), baked once into small canvases and then stamped, as is or mirrored.
 */
export type Art = { image: HTMLCanvasElement; mirrored: HTMLCanvasElement; w: number; h: number }

const baked = new WeakMap<readonly string[], Map<string, Art>>()

function paintRows(rows: readonly string[], colors: Readonly<Record<string, string>>, mirror: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const w = Math.max(...rows.map(row => row.length))
  canvas.width = w
  canvas.height = rows.length
  const context = canvas.getContext('2d')
  if (!context) return canvas
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const color = colors[row[x]!]
      if (!color) continue
      context.fillStyle = color
      context.fillRect(mirror ? w - 1 - x : x, y, 1, 1)
    }
  })
  return canvas
}

/** [rows] in [colors], baked once per palette. */
export function bake(rows: readonly string[], colors: Readonly<Record<string, string>>): Art {
  let byPalette = baked.get(rows)
  if (!byPalette) baked.set(rows, (byPalette = new Map()))
  const key = JSON.stringify(colors)
  let art = byPalette.get(key)
  if (!art) {
    art = { image: paintRows(rows, colors, false), mirrored: paintRows(rows, colors, true), w: Math.max(...rows.map(row => row.length)), h: rows.length }
    byPalette.set(key, art)
  }
  return art
}

/** Stamps [rows] with its top left at [x], [y], mirrored left to right when [mirror]. */
export function stamp(context: CanvasRenderingContext2D, rows: readonly string[], colors: Readonly<Record<string, string>>, x: number, y: number, mirror = false) {
  const art = bake(rows, colors)
  context.drawImage(mirror ? art.mirrored : art.image, Math.round(x), Math.round(y))
}

/** Turns rows a quarter clockwise (for a sprite that faces four ways from one drawing). */
export function turn(rows: readonly string[]): string[] {
  const h = rows.length
  const w = Math.max(...rows.map(row => row.length))
  return Array.from({ length: w }, (_, x) => Array.from({ length: h }, (_, y) => rows[h - 1 - y]![x] ?? '.').join(''))
}

/** Rows upside down. */
export const flipRows = (rows: readonly string[]) => [...rows].reverse()

/** A tiny pixel font, 3 × 5, for the numbers and short words on the screen. */
const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
  '5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111',
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', ':': '000010000010000', '/': '001001010100100', '-': '000000111000000', '+': '000010111010000',
  '.': '000000000000010', '!': '010010010000010', '?': '111001010000010', x: '000101010101000', '%': '101001010100101',
}

/** Writes [text] in the pixel font at [x], [y] (its top left), 4 pixels a letter. */
export function write(context: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, shadow?: string) {
  if (shadow) write(context, text, x + 1, y + 1, shadow)
  context.fillStyle = color
  let left = Math.round(x)
  for (const char of text.toUpperCase()) {
    const glyph = GLYPHS[char] ?? GLYPHS[char.toUpperCase()]
    if (glyph) {
      for (let i = 0; i < 15; i++) if (glyph[i] === '1') context.fillRect(left + (i % 3), Math.round(y) + Math.floor(i / 3), 1, 1)
    }
    left += 4
  }
}

/** How wide [text] is in the pixel font. */
export const textWidth = (text: string) => text.length * 4 - 1

/** A number from 0 to 1 that is always the same for [n]: where a bit of decoration goes, and which. */
export function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

/** A small random stream of its own, for what may differ from game to game (a drop, a hop). */
export function stream(seed: number) {
  let state = seed >>> 0 || 1
  return () => {
    state ^= state << 13
    state ^= state >>> 17
    state ^= state << 5
    return (state >>> 0) / 4294967296
  }
}
