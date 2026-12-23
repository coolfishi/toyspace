import { describe, expect, it } from 'vitest'
import { groupByDay } from '@/days'

describe('按日期分组', () => {
  const now = new Date()
  const at = (days: number, h: number) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, h, 5).toISOString()

  it('今天、昨天写出来，相邻同一天的并在一起', () => {
    const groups = groupByDay([at(0, 9), at(0, 8), at(1, 23), at(400, 7)], (t) => t, now)
    expect(groups.map((g) => g.items.length)).toEqual([2, 1, 1])
    expect(groups.slice(0, 2).map((g) => g.day)).toEqual(['今天', '昨天'])
    expect(groups[2].day).toMatch(/^\d{4}-\d\d-\d\d$/)
    expect(groups[0].items.map((i) => i.time)).toEqual(['09:05', '08:05'])
  })

  it('没有时间的单独一组', () => {
    expect(groupByDay([null], (t) => t)[0].day).toBe('没有时间')
  })
})
