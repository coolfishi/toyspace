import { describe, expect, it } from 'vitest'
import { pageChoices, pageSlots } from '../src/pageList'

describe('翻页条', () => {
  it('页码不多时全列，多了固定 7 格', () => {
    expect(pageSlots(1, 3)).toEqual([1, 2, 3])
    expect(pageSlots(7, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect(pageSlots(4, 38)).toEqual([1, 2, 3, 4, 5, 0, 38])
    expect(pageSlots(5, 38)).toEqual([1, 0, 4, 5, 6, 0, 38])
    expect(pageSlots(35, 38)).toEqual([1, 0, 34, 35, 36, 37, 38])
    for (let p = 1; p <= 38; p++) {
      expect(pageSlots(p, 38)).toHaveLength(7)
      expect(pageSlots(p, 38)).toContain(p)
    }
  })
  it('手机上的选项总有当前页和首尾，再多也不会太长', () => {
    expect(pageChoices(1, 38)).toHaveLength(38)
    for (const [page, pages] of [[1, 111], [57, 111], [111, 111], [733, 2000]] as const) {
      const list = pageChoices(page, pages)
      expect(list).toEqual(expect.arrayContaining([1, page, pages]))
      expect(list.length).toBeLessThan(60)
      expect(new Set(list).size).toBe(list.length)
    }
  })
})
