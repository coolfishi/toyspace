import { describe, expect, it } from 'vitest'
import type { Order, OrderTeam } from '@/types'
import { formatPrice, orderStatusView, teamEnded } from '@/utils/format'

describe('formatPrice', () => {
  it('整数不带小数，有角分时两位小数', () => {
    expect(formatPrice(169)).toBe('169')
    expect(formatPrice(99.5)).toBe('99.50')
  })

  it('去掉小数相减的误差', () => {
    expect(formatPrice(12999.99 - 12888.88)).toBe('111.11')
    expect(formatPrice(199.9 - 169.9)).toBe('30')
  })
})

describe('订单状态说明', () => {
  const NOW = 1_800_000_000_000
  const make = (status: Order['status'], state: OrderTeam['state'], endsIn: number) =>
    ({
      status,
      purchaseType: 'group',
      teamProgress: { complete: 2, target: 2 },
      team: { state, validEndTime: NOW + endsIn },
    }) as unknown as Order

  it('人齐了但商城还没更新：不再说“拼团中”', () => {
    expect(orderStatusView(make('PAY_SUCCESS', 'done', -1), NOW).note).toBe('已成团，订单状态马上更新')
    expect(orderStatusView(make('PAY_SUCCESS', 'open', 1000), NOW).note).toContain('拼团中')
  })

  it('没付款而队伍到期：不再让人继续付款', () => {
    expect(teamEnded(make('PAY_WAIT', 'open', 1), NOW)).toBe(false)
    // 接口还没刷新，也按截止时间算
    expect(teamEnded(make('PAY_WAIT', 'open', 0), NOW)).toBe(true)
    expect(orderStatusView(make('PAY_WAIT', 'failed', -1), NOW).note).toContain('拼团已结束')
    expect(orderStatusView(make('PAY_WAIT', 'open', 1000), NOW).note).toContain('继续付款')
  })
})
