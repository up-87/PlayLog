import { sprite } from '../pixels'
import type { Symbol } from './machine'

/** The reels' pictures, 14 × 14 pixels each: a letter is a colour, a dot nothing. */
const ART: Record<Exclude<Symbol, 'blank'>, { rows: string[]; colors: Record<string, string> }> = {
  cherry: {
    rows: [
      '.........gg...',
      '........gG....',
      '.......g.g....',
      '......g...g...',
      '.....g.....g..',
      '....g......g..',
      '..rrrr...rrrr.',
      '.rRwrrr.rRwrrr',
      '.rRrrrr.rRrrrr',
      '.rrrrrr.rrrrrr',
      '.rrrrrd.rrrrrd',
      '..rrdd...rrdd.',
      '..............',
      '..............',
    ],
    colors: { g: '#2f8f3a', G: '#6fd46f', r: '#d7263d', R: '#ff6b7d', w: '#ffffff', d: '#8a1426' },
  },
  lemon: {
    rows: [
      '..............',
      '.......gg.....',
      '....yyyyyy....',
      '...yYYyyyyy...',
      '..yYwyyyyyyy..',
      '.yyYyyyyyyyyy.',
      'yyyyyyyyyyyyyo',
      'yyyyyyyyyyyyyo',
      '.yyyyyyyyyyyo.',
      '..yyyyyyyyyo..',
      '...yyyyyyoo...',
      '....oooooo....',
      '..............',
      '..............',
    ],
    colors: { y: '#ffd23f', Y: '#fff2a8', w: '#ffffff', o: '#c99a1c', g: '#2f8f3a' },
  },
  plum: {
    rows: [
      '......g.......',
      '......gGG.....',
      '....pppgpp....',
      '...pPPppppp...',
      '..pPwpppppdp..',
      '..pPppppppdp..',
      '.ppppppppdppp.',
      '.ppppppppdppp.',
      '.ppppppppdppp.',
      '..ppppppdppp..',
      '..pppppppppq..',
      '...pppppppq...',
      '....qqqqqq....',
      '..............',
    ],
    colors: { p: '#7b3fb8', P: '#b98cf0', w: '#ffffff', d: '#5b2a8e', q: '#4a1f75', g: '#2f8f3a', G: '#6fd46f' },
  },
  bell: {
    rows: [
      '......kk......',
      '.....kyyk.....',
      '....kyYyyk....',
      '...kyYwyyyk...',
      '...kyYyyyyk...',
      '...kyyyyyyk...',
      '..kyYyyyyyyk..',
      '..kyyyyyyyyk..',
      '.kyyyyyyyyyyk.',
      'kooooooooooook',
      'kkkkkkkkkkkkkk',
      '......ko......',
      '......kk......',
      '..............',
    ],
    colors: { k: '#5a3a10', y: '#ffc21f', Y: '#fff0a0', w: '#ffffff', o: '#c98a10' },
  },
  bar: {
    rows: [
      '..............',
      '..............',
      'kkkkkkkkkkkkkk',
      'kwwwwwwwwwwwwk',
      'kwkkkkkkkkkkwk',
      'kwkWWkWWkWWkwk',
      'kwkWkWkWWkWkwk',
      'kwkWWkWkWkWkwk',
      'kwkWWkWkWkWWwk',
      'kwkkkkkkkkkkwk',
      'kwwwwwwwwwwwwk',
      'kkkkkkkkkkkkkk',
      '..............',
      '..............',
    ],
    colors: { k: '#14120c', w: '#d0d0d0', W: '#ffffff' },
  },
  seven: {
    rows: [
      '..............',
      '.kkkkkkkkkkkk.',
      '.krRRRRRRRRrk.',
      '.krrrrrrrrrrk.',
      '.kkkkkkkkrrk..',
      '.......krrk...',
      '......krrk....',
      '.....krRrk....',
      '.....krrk.....',
      '....krRrk.....',
      '....krrk......',
      '....krrk......',
      '....kkkk......',
      '..............',
    ],
    colors: { k: '#3a0a10', r: '#d7263d', R: '#ff8090' },
  },
}

export const SYMBOL_SIZE = 14

/** Draws [symbol] with its top left at [x], [y]; a blank is nothing. */
export function drawSymbol(context: CanvasRenderingContext2D, symbol: Symbol, x: number, y: number) {
  if (symbol === 'blank') return
  const art = ART[symbol]
  sprite(context, art.rows, x, y, art.colors)
}
