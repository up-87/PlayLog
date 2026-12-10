import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

/**
 * The version of the games two phones play together: a hash of every game's code, made when the
 * build starts. Phones with different game code refuse to pair, since one could not read the
 * other's moves; a change elsewhere in the app (a page, a text) leaves it as it was.
 */
export function tableVersion(): string {
  const root = path.resolve(__dirname, 'src/games')
  const hash = createHash('sha256')
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const file = path.join(dir, entry.name)
      if (entry.isDirectory()) walk(file)
      else if (/\.(ts|vue)$/.test(entry.name)) hash.update(path.relative(root, file)).update(readFileSync(file))
    }
  }
  walk(root)
  return hash.digest('hex').slice(0, 10)
}
