import { describe, expect, it } from 'vitest'
import type { Order, OrderTeam } from '@/types'
import { formatPrice, orderStatusView, teamEnded } from '@/utils/format'

describe('formatPrice', () => {
  it('整数不带小数，有角分时两位小数', () => {
    expect(formatPrice(169)).toBe('169')
    expect(formatPrice(99.5)).toBe('99.50')
    expect(formatPrice(1299)).toBe('1,299')
    expect(formatPrice(104335.53)).toBe('104,335.53')
    expect(formatPrice(999.125)).toBe('999.13')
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
    expect(orderStatusView(make('PAY_SUCCESS', 'done', -1), NOW).note).toBe('已成团，等待发货')
    expect(orderStatusView(make('PAY_SUCCESS', 'open', 1000), NOW)).toMatchObject({ label: '拼团中', note: '已有 2/2 人付款' })
  })

  it('没付款而队伍到期：不再让人继续付款', () => {
    expect(teamEnded(make('PAY_WAIT', 'open', 1), NOW)).toBe(false)
    // 接口还没刷新，也按截止时间算
    expect(teamEnded(make('PAY_WAIT', 'open', 0), NOW)).toBe(true)
    expect(orderStatusView(make('PAY_WAIT', 'failed', -1), NOW)).toMatchObject({ label: '拼团已结束', note: '不用再付款，可以重新下单' })
    expect(orderStatusView(make('PAY_WAIT', 'open', 1000), NOW).note).toContain('继续付款')
  })

  it('退完款写“已退款”和原因，没付款的仍是“已关闭”', () => {
    const closed = (closeReason: string) => orderStatusView({ status: 'CLOSE', closeReason } as Order)
    expect(closed('拼团到期未成团，已自动退款')).toMatchObject({ label: '已退款', note: '拼团到期未成团，已原路退回' })
    expect(closed('已退款')).toMatchObject({ label: '已退款', note: '付的钱已原路退回' })
    expect(closed('拼团已结束，未扣款').label).toBe('已关闭')
    expect(closed('超时未支付')).toMatchObject({ label: '已关闭', note: '超时未支付' })
  })
})
