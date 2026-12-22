import { describe, expect, it } from 'vitest'
import { missingGlyphs } from '../src/titleFont'

const sources = import.meta.glob<string>('../src/**/*.{vue,ts}', { query: '?raw', import: 'default', eager: true })

describe('标题小字体', () => {
  it('收齐了页面标题；缺字时重跑 frontend/scripts/build-title-font.py', () => {
    const titles = Object.values(sources).flatMap((s) => [
      ...[...s.matchAll(/<h[1-3][^>]*>([^<{]*)</g)].map((m) => m[1]),
      ...[...s.matchAll(/title: '([^']*)'/g)].map((m) => m[1]),
    ])
    expect(titles.length).toBeGreaterThan(10)
    expect(missingGlyphs(titles.join(''))).toEqual([])
  })

  it('能认出没收录的字', () => {
    expect(missingGlyphs('概览 龘')).toEqual(['龘'])
  })
})
