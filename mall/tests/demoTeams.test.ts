import type { Redis } from 'ioredis'
import type { Pool } from 'mysql2/promise'
import { describe, expect, it } from 'vitest'
import { createDemoTeamKeeper, payPriceOf, planTeam, type ActivityCandidate } from '../src/demoTeams.js'

const now = new Date('2026-09-22T12:00:00+08:00')
const c: ActivityCandidate = {
  goodsId: 'JJ-02',
  activityId: 200205,
  target: 3,
  validTime: 120,
  activityStart: new Date('2026-09-01T00:00:00+08:00'),
  activityEnd: new Date('2027-09-01T00:00:00+08:00'),
  originalPrice: 199,
  marketPlan: 'ZJ',
  marketExpr: '30',
  openTeams: 0,
}

describe('演示拼团', () => {
  it('拼团价与 Java 端四种优惠一致', () => {
    expect(payPriceOf(199, 'ZJ', '30')).toBe(169)
    expect(payPriceOf(199, 'MJ', '100,10')).toBe(189)
    expect(payPriceOf(80, 'MJ', '100,10')).toBe(80)
    expect(payPriceOf(199, 'ZK', '0.8')).toBe(159)
    expect(payPriceOf(100, 'ZK', '0.29')).toBe(29)
    expect(payPriceOf(199, 'N', '9.9')).toBe(9.9)
    expect(payPriceOf(10, 'ZJ', '30')).toBe(0.01)
  })

  it('队伍规划：成员数在 1 到 target-1 之间，截止时间在未来且不超过拼团时长', () => {
    for (let i = 0; i < 200; i++) {
      const p = planTeam(c, now)
      expect(p.members.length).toBeGreaterThanOrEqual(1)
      expect(p.members.length).toBeLessThanOrEqual(c.target - 1)
      expect(p.teamId).toMatch(/^\d{8}$/)
      const remain = (p.validEnd.getTime() - now.getTime()) / 60_000
      expect(remain).toBeGreaterThanOrEqual(40)
      expect(remain).toBeLessThanOrEqual(c.validTime)
      expect(p.validEnd.getTime() - p.validStart.getTime()).toBe(c.validTime * 60_000)
      expect(p.validStart.getTime()).toBeLessThanOrEqual(now.getTime())
    }
  })

  it('截止时间不超过活动结束时间', () => {
    const ending = { ...c, activityEnd: new Date(now.getTime() + 10 * 60_000) }
    expect(planTeam(ending, now).validEnd.getTime()).toBe(ending.activityEnd.getTime())
  })
})

describe('正在拼团列表的参团价', () => {
  const row = {
    team_id: '12345678', activity_id: 200205, target_count: 3, lock_count: 1, complete_count: 1,
    valid_end_time: now, goods_id: 'JJ-02', owner_id: 'sakura27',
    original_price: '199.00', discount_type: 0, market_plan: 'ZJ', market_expr: '30',
  }

  async function listOpen(overrides: Record<string, unknown>) {
    const gbmDb = { query: async () => [[{ ...row, ...overrides }]] } as unknown as Pool
    const keeper = createDemoTeamKeeper({
      gbmDb, redis: {} as Redis, source: 's01', channel: 'c01', internalBaseUrl: 'http://mall:3100', minOpen: 0,
    })
    return (await keeper.listOpen(6))[0]
  }

  it('按当前商品价和优惠计算，不用开团时的价格', async () => {
    expect(await listOpen({ pay_price: '150.00' })).toMatchObject({ teamId: '12345678', payPrice: 169 })
    expect((await listOpen({ original_price: '299.00' })).payPrice).toBe(269)
    expect((await listOpen({ market_plan: 'N', market_expr: '9.9' })).payPrice).toBe(9.9)
  })

  it('人群标签优惠、配置缺失或无法识别时不返回价格', async () => {
    const cases = [
      { discount_type: 1 },
      { original_price: null },
      { discount_type: null, market_plan: null, market_expr: null },
      { market_plan: 'XX' },
      { market_expr: 'abc' },
    ]
    for (const o of cases) expect(JSON.parse(JSON.stringify(await listOpen(o)))).not.toHaveProperty('payPrice')
  })
})
