import { BISHOP, KING, KNIGHT, PAWN, QUEEN, ROOK } from './logic'

/** The pieces as pixel art, 12 × 12: o the outline, w the body, h a highlight. */
const ROWS: Record<number, string[]> = {
  [PAWN]: [
    '............',
    '............',
    '............',
    '.....oo.....',
    '....owwo....',
    '....owho....',
    '.....oo.....',
    '....owwo....',
    '....owwo....',
    '...owwwwo...',
    '..owwwwwwo..',
    '..oooooooo..',
  ],
  [KNIGHT]: [
    '............',
    '.....o.o....',
    '....owowo...',
    '...owwwwwo..',
    '..owwowhwwo.',
    '.owwwwwhwwo.',
    '.oowoowwhwo.',
    '....owwwhwo.',
    '...owwwwwo..',
    '..owwwwwwwo.',
    '.owwwwwwwwwo',
    '.ooooooooooo',
  ],
  [BISHOP]: [
    '............',
    '.....oo.....',
    '....owwo....',
    '...owwowo...',
    '...owowwo...',
    '...owhwwo...',
    '....owwo....',
    '.....oo.....',
    '....owwo....',
    '...owwwwo...',
    '..owwwwwwo..',
    '..oooooooo..',
  ],
  [ROOK]: [
    '............',
    '............',
    '............',
    '..oo.oo.oo..',
    '..oooooooo..',
    '...owhwwo...',
    '...owhwwo...',
    '...owwwwo...',
    '...owwwwo...',
    '..owwwwwwo..',
    '.owwwwwwwwo.',
    '.oooooooooo.',
  ],
  [QUEEN]: [
    '............',
    '.o...oo...o.',
    '.oo.owwo.oo.',
    '.owoowwoowo.',
    '.owwwwwwwwo.',
    '..owhwwwwo..',
    '...owhwwo...',
    '...owwwwo...',
    '....owwo....',
    '...owwwwo...',
    '.owwwwwwwwo.',
    '.oooooooooo.',
  ],
  [KING]: [
    '.....oo.....',
    '....oooo....',
    '.....oo.....',
    '..oooooooo..',
    '.owwwoowwwo.',
    '.owhwwwwwwo.',
    '..owhwwwwo..',
    '...owwwwo...',
    '...owwwwo...',
    '..owwwwwwo..',
    '.owwwwwwwwo.',
    '.oooooooooo.',
  ],
}

/** The pixels of [letter] in a piece's rows as one SVG path, a rectangle for each run in a row. */
function path(rows: string[], letters: string): string {
  let d = ''
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      if (!letters.includes(row[x]!)) {
        x++
        continue
      }
      const from = x
      while (x < row.length && letters.includes(row[x]!)) x++
      d += `M${from} ${y}h${x - from}v1h${from - x}z`
    }
  })
  return d
}

export const PIECE_PATHS: Record<number, { outline: string; body: string; shine: string }> = Object.fromEntries(
  Object.entries(ROWS).map(([kind, rows]) => [kind, { outline: path(rows, 'o'), body: path(rows, 'w'), shine: path(rows, 'h') }]),
)

/** White pieces light with a dark outline; black pieces dark with a lighter shine. */
export const PIECE_COLORS = {
  white: { outline: '#14120c', body: '#fbf8ef', shine: '#ffffff' },
  black: { outline: '#14120c', body: '#2c2a33', shine: '#5a5866' },
}
