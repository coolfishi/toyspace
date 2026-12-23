import { describe, expect, it } from 'vitest'
import { missingGlyphs } from '../src/titleFont'

const sources = import.meta.glob<string>('../src/**/*.{vue,ts}', { query: '?raw', import: 'default', eager: true })

describe('标题小字体', () => {
  it('收齐了页面标题；缺字时重跑 frontend/scripts/build-title-font.py', () => {
    const titles = Object.values(sources).flatMap((s) => [
      ...[...s.matchAll(/<h[1-3][^>]*>([^<{]*)</g)].map((m) => m[1]),
      // title: '甲'、title: 条件 ? '甲' : '乙'，以及算出标题的 xxxTitle = computed(...)，和生成脚本认的写法一致
      ...[...s.matchAll(/\btitle: ([^,\n]*)|\b\w*[tT]itle = computed\(([\s\S]*?)\n?\}?\)\n/g)].flatMap((m) =>
        [...(m[1] ?? m[2]).matchAll(/["'`]([^"'`]*)["'`]/g)].map((q) => q[1].replace(/\$\{[^}]*\}?/g, '')),
      ),
    ])
    expect(titles.length).toBeGreaterThan(10)
    expect(missingGlyphs(titles.join(''))).toEqual([])
  })

  it('能认出没收录的字', () => {
    expect(missingGlyphs('概览 龘')).toEqual(['龘'])
  })
})
