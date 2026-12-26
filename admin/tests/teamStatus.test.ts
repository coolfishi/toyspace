import { describe, expect, it } from 'vitest'
import { refundLeftFirst, remainText, soonestFirst, teamInvite, teamReply, teamView } from '@/teamStatus'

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
    expect(teamView(team(0, 0, 0, -5), NOW)).toMatchObject({ label: '已超时', tone: 'muted', note: '没有要退的钱', alert: false })
  })

  it('已成团、没见过的状态不多说', () => {
    expect(teamView(team(1, 5, 5, -5), NOW)).toMatchObject({ label: '已成团', note: '', remain: '' })
    expect(teamView(team(9, 1, 1, 5), NOW).label).toBe('9')
    expect(teamView(team(3, 4, 4, -5), NOW)).toMatchObject({ label: '已成团（含退单）', note: '1 人退了单', alert: false })
    expect(teamView(team(2, 0, 0, -5), NOW)).toMatchObject({ label: '全部退单', tone: 'muted', note: '' })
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

it('回买家的话：还差几人、几点截止、钱怎么退，看这笔付没付', () => {
  const at = new Date(NOW + 90 * 60_000)
  const time = `${at.getMonth() + 1} 月 ${at.getDate()} 日 ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`
  expect(teamReply(team(0, 3, 2, 90), NOW)).toBe(`您好，您的拼团满 5 人成团，已有 2 人付款，还差 2 人，另有 1 人占了名额还没付款，${time} 截止。到时没凑齐会自动退款，钱原路退回。`)
  expect(teamReply(team(0, 1, 0, 90), NOW, 0)).toMatch(/^您好，您这笔还没付款，付了款才算数。您的拼团满 5 人成团，还没有人付款/)
  expect(teamReply(team(0, 4, 2, 90), NOW, 0)).toContain('已有 2 人付款，还差 1 人，另有 1 人占了名额还没付款')
  expect(teamReply(team(0, 5, 4, 90), NOW, 0)).toContain('名额占满了，就等您付款')
  expect(teamReply(team(0, 5, 3, 90), NOW, 0)).toContain('就等您和另外 1 人付款')
  expect(teamReply(team(0, 5, 3, 90), NOW)).toContain('就等 2 人付款')
  expect(teamReply(team(0, 2, 2, 90), NOW, 2)).toBe('您好，这笔已经退单了，付过的钱会原路退回。')
  expect(teamReply(team(0, 2, 2, -5), NOW)).toContain('没有凑齐 5 人，系统会自动退款')
  expect(teamReply(team(0, 2, 2, -31), NOW)).toContain('点“申请退单”')
  expect(teamReply(team(0, 0, 0, -31), NOW)).toContain('已经原路退款')
  expect(teamReply(team(0, 0, 0, -5), NOW)).toContain('已经原路退款')
  expect(teamReply(team(0, 1, 0, -5), NOW, 0)).toContain('不会扣钱')
  expect(teamReply(team(2, 0, 0, -5), NOW)).toContain('成功过，后来成员都退了单')
  expect(teamReply(team(1, 5, 5, -5), NOW, 1)).toBe('您好，您的拼团已经凑齐 5 人，正在等待发货。')
})

describe('跟在回话后面的邀请链接', () => {
  const link = (t: ReturnType<typeof team>, goods?: string) => teamInvite({ ...t, team_id: '82345601' }, NOW, goods, 'https://shop.test')
  it('还有空位才给，和商城的邀请地址一样', () => {
    expect(link(team(0, 3, 2, 60), 'JJ-01')).toBe('https://shop.test/products/JJ-01?team=82345601')
  })
  it('占满了、到期了、已成团、不知道是哪件商品的，都不给', () => {
    expect(link(team(0, 5, 3, 60), 'JJ-01')).toBe('')
    expect(link(team(0, 3, 2, 0), 'JJ-01')).toBe('')
    expect(link(team(1, 5, 5, 60), 'JJ-01')).toBe('')
    expect(link(team(0, 3, 2, 60))).toBe('')
  })
})
