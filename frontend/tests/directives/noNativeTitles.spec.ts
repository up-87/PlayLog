import { describe, expect, it } from 'vitest'

/*
 * PlayLog shows its own tooltips (v-tooltip): the browser's `title` looks foreign, waits long, and
 * never shows on a phone. A component's `title` prop (ConfirmDialog, TargetPicker) is no tooltip.
 */
const sources = import.meta.glob<string>('../../src/**/*.vue', { eager: true, query: '?raw', import: 'default' })

function nativeTitles(file: string, source: string): string[] {
  const start = source.indexOf('<template')
  if (start < 0) return []
  const template = source.slice(start)
  const tags = [...template.matchAll(/<([A-Za-z][\w-]*)/g)].map(match => ({ at: match.index, tag: match[1]! }))
  return [...template.matchAll(/(?<![-\w.])(:title|title)=/g)].flatMap(match => {
    const tag = tags.filter(each => each.at < match.index).at(-1)?.tag ?? ''
    const native = /^[a-z]/.test(tag) && !tag.includes('-')
    return native ? [`${file.replace('../../', '')}:${source.slice(0, start + match.index).split('\n').length} <${tag}>`] : []
  })
}

describe('tooltips', () => {
  it('uses v-tooltip, never the browser\'s title, on any element', () => {
    expect(Object.keys(sources).length).toBeGreaterThan(100)
    expect(nativeTitles('probe.vue', '<template><button :title="x">?</button><ConfirmDialog :title="y" /></template>')).toEqual(['probe.vue:1 <button>'])
    const found = Object.entries(sources).flatMap(([file, source]) => nativeTitles(file, source))
    expect(found).toEqual([])
  })
})
