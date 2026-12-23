import { describe, expect, it } from 'vitest'
import { refundLeftFirst, remainText, soonestFirst, teamView } from '@/teamStatus'

const NOW = Date.parse('2026-12-23T12:00:00Z')
const team = (status: number, lock: number, paid: number, minutes: number) => ({
  target_count: 5,
  lock_count: lock,
  complete_count: paid,
  status,
  valid_end_time: new Date(NOW + minutes * 60_000).toISOString(),
})

describe('队伍现在怎么样', () => {
  it('还在拼：写还差几人、几人待付、剩多久', () => {
    expect(teamView(team(0, 4, 3, 55), NOW)).toMatchObject({ label: '拼团中', note: '1 人待付，还差 1 人', remain: '55 分钟', soon: false })
    expect(teamView(team(0, 5, 4, 8), NOW)).toMatchObject({ note: '1 人待付', soon: true })
    expect(teamView(team(0, 2, 2, 90), NOW).note).toBe('还差 3 人')
  })

  it('超时了还有人付着款：提醒等退款；退完就不提醒', () => {
    expect(teamView(team(0, 2, 1, 0), NOW)).toMatchObject({ label: '已超时', tone: 'warn', note: '1 人等退款', alert: true })
    expect(teamView(team(0, 0, 0, -5), NOW)).toMatchObject({ label: '已超时', tone: 'muted', note: '', alert: false })
  })

  it('已成团、没见过的状态不多说', () => {
    expect(teamView(team(1, 5, 5, -5), NOW)).toMatchObject({ label: '已成团', note: '', remain: '' })
    expect(teamView(team(9, 1, 1, 5), NOW).label).toBe('9')
  })

  it('剩余时间按量级说', () => {
    const M = 60_000
    expect([0.5, 8, 60, 125, 1440, 1500].map((m) => remainText(m * M))).toEqual(['不到 1 分钟', '8 分钟', '1 小时', '2 小时 5 分', '1 天', '1 天 1 小时'])
  })
})

it('还在拼的按截止时间排，不改动原来的列表', () => {
  const list = [team(0, 1, 1, 300), team(0, 2, 2, 8), team(0, 3, 3, 90)]
  expect(soonestFirst(list).map((t) => t.lock_count)).toEqual([2, 3, 1])
  expect(list[0].lock_count).toBe(1)
})

it('已超时的：钱没退完的排前面，等得久的最前；退完的顺序不变', () => {
  const now = Date.parse('2026-12-23T12:00:00Z')
  const t = (id: number, paid: number, hoursAgo: number) => ({ id, target_count: 3, lock_count: paid, complete_count: paid, status: 0, valid_end_time: new Date(now - hoursAgo * 3_600_000).toISOString() })
  expect(refundLeftFirst([t(1, 0, 1), t(2, 2, 2), t(3, 0, 9), t(4, 1, 5)], now).map((x) => x.id)).toEqual([4, 2, 1, 3])
})
