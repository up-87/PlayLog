import { readFileSync } from 'node:fs'
import path from 'node:path'
import { GAMES } from '../../src/games/registry'

// Every game shows its logo from logos.svg, on its card, title screen and bar: a game added
// without one would show an empty tile.
const sprite = readFileSync(path.resolve(__dirname, '../../src/games/logos.svg'), 'utf8')
const symbols = [...sprite.matchAll(/<symbol id="([^"]+)" viewBox="0 0 64 64">/g)].map(match => match[1])

describe('game logos', () => {
  it.each([...GAMES.map(game => game.id), 'lobby', 'quiz'])('has a logo for %s', id => {
    expect(symbols).toContain(id)
  })

  it('names each logo once and keeps no ids inside them, which would clash between logos', () => {
    expect(new Set(symbols).size).toBe(symbols.length)
    expect(sprite.match(/ id="/g)!.length).toBe(symbols.length)
  })
})
