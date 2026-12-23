import { describe, expect, it } from 'vitest'
import { activityProblem, activityView, whyNoTeam } from '@/activityStatus'

const NOW = Date.parse('2026-12-23T12:00:00Z')
const DAY = 86_400_000
const act = (status: number, start: number, end: number, sku_count = 1) => ({
  status,
  start_time: new Date(NOW + start * DAY).toISOString(),
  end_time: new Date(NOW + end * DAY).toISOString(),
  sku_count,
})

describe('活动现在能不能拼', () => {
  it('开着并且在有效期里才算生效中；一周内结束写还剩多久', () => {
    expect(activityView(act(1, -1, 30), NOW)).toMatchObject({ label: '生效中', live: true, when: '', soon: false })
    expect(activityView(act(1, -1, 2), NOW)).toMatchObject({ label: '生效中', live: true, when: '还剩 2 天', soon: true })
  })

  it('开着但没到时间、过了时间，不能写生效中', () => {
    expect(activityView(act(1, 3, 30), NOW)).toMatchObject({ label: '待开始', live: false, when: '3 天后开始' })
    expect(activityView(act(1, -60, -3), NOW)).toMatchObject({ label: '已结束', live: false, when: '3 天前结束' })
  })

  it('没开的照原来的状态写', () => {
    expect(activityView(act(3, -1, 30), NOW)).toMatchObject({ label: '已废弃', live: false, when: '' })
  })

  it('活动和商品对不上时提醒', () => {
    expect(activityProblem(act(1, -1, 30, 0), NOW)).toContain('没绑商品')
    expect(activityProblem(act(1, -60, -3, 2), NOW)).toBe('2 件商品不能拼团')
    expect(activityProblem(act(2, -1, 30, 1), NOW)).toBe('1 件商品不能拼团')
    expect(activityProblem(act(1, 3, 30, 1), NOW)).toBe('')
    expect(activityProblem(act(3, -1, 30, 0), NOW)).toBe('')
  })

  it('商品列表写清为什么不能拼', () => {
    expect(whyNoTeam(act(1, -1, 30), NOW)).toBe('')
    expect(whyNoTeam(undefined, NOW)).toBe('')
    expect(whyNoTeam(act(1, 3, 30), NOW)).toBe('活动 3 天后开始')
    expect(whyNoTeam(act(1, -60, -3), NOW)).toBe('活动已结束，不能拼团')
  })
})
