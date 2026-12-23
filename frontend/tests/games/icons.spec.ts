import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const sprite = readFileSync(join(__dirname, '../../src/games/icons.svg'), 'utf8')
const symbols = new Set([...sprite.matchAll(/<symbol id="(\w+)"/g)].map(m => m[1]))

function vueFiles(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? vueFiles(path) : name.endsWith('.vue') ? [path] : []
  })
}

describe('the status icons', () => {
  it('has a symbol for every icon a page or game asks for', () => {
    const asked = new Set<string>()
    for (const file of vueFiles(join(__dirname, '../../src'))) {
      const text = readFileSync(file, 'utf8')
      for (const tag of text.matchAll(/<GameIcon\b[^>]*>/g)) {
        const plain = tag[0].match(/\sname="(\w+)"/)
        if (plain) asked.add(plain[1]!)
        const bound = tag[0].match(/:name="([^"]+)"/)
        if (bound) for (const word of bound[1]!.matchAll(/(?:^|[?:])\s*'(\w+)'/g)) asked.add(word[1]!)
      }
    }
    expect(asked.size).toBeGreaterThan(20)
    for (const name of asked) expect(symbols.has(name), name).toBe(true)
  })

  it('keeps each symbol on its own grid, with no ids inside that could clash', () => {
    for (const body of sprite.matchAll(/<symbol id="\w+" viewBox="([^"]+)">(.*?)<\/symbol>/gs)) {
      expect(body[1]).toBe('0 0 24 24')
      expect(body[2]).not.toMatch(/\sid=/)
    }
  })
})
