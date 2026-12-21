/** A font of 3 × 5 dots for the score display: each glyph five rows of three bits. */
const GLYPHS: Record<string, string> = {
  '0': '111101101101111', '1': '010110010010111', '2': '111001111100111', '3': '111001111001111', '4': '101101111001001',
  '5': '111100111001111', '6': '111100111101111', '7': '111001010010010', '8': '111101111101111', '9': '111101111001111',
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111',
  F: '111100110100100', G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010',
  K: '101101110101101', L: '100100100100111', M: '101111111101101', N: '110101101101101', O: '010101101101010',
  P: '110101110100100', Q: '010101101110011', R: '110101110101101', S: '011100010001110', T: '111010010010010',
  U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101', Y: '101101010010010',
  Z: '111001010100111', ' ': '000000000000000', ',': '000000000010100', '.': '000000000000010', '!': '010010010000010',
  '-': '000000111000000', ':': '000010000010000', '+': '000010111010000', "'": '010010000000000', '×': '000101010101000',
  '?': '111001010000010', '/': '001001010100100',
}

/** [text] as the display can show it: capitals, umlauts spelled out. */
export function displayText(text: string): string {
  return text.toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß/g, 'SS')
}

/** Calls [dot] for every lit dot of [text], each glyph 4 dots wide with its gap. */
export function eachDot(text: string, dot: (x: number, y: number) => void) {
  ;[...displayText(text)].forEach((char, index) => {
    const glyph = GLYPHS[char] ?? GLYPHS['?']!
    for (let n = 0; n < 15; n++) if (glyph[n] === '1') dot(index * 4 + (n % 3), Math.floor(n / 3))
  })
}

export const textWidth = (text: string) => displayText(text).length * 4 - 1

/** A number with thousands marked, as the display shows scores. */
export const grouped = (value: number) => Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
