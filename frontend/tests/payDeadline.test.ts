import { describe, expect, it } from 'vitest'
import type { Order } from '@/types'
import { payDeadline } from '@/utils/payDeadline'

const NOW = 1_800_000_000_000
const MIN = 60_000
const order = (ago: number, x: Partial<Order> = {}): Order => ({ orderId: '1', productName: 'x', payAmount: 169, orderTime: NOW - ago * MIN, status: 'PAY_WAIT', ...x })
const team = (left: number) => ({ teamId: '1', state: 'open' as const, targetCount: 3, lockCount: 1, completeCount: 0, validEndTime: NOW + left * MIN, members: [] })

describe('还能付多久', () => {
  it('按下单时间算，最后几分钟标出来', () => {
    expect(payDeadline(order(7), 30, NOW)).toMatchObject({ minutes: 23, soon: false })
    expect(payDeadline(order(26), 30, NOW)).toMatchObject({ minutes: 4, soon: true })
  })

  it('不足一分钟就付不了，不写 0 分钟', () => {
    expect(payDeadline(order(29.5), 30, NOW)?.text).toContain('马上到了')
    expect(payDeadline(order(40), 30, NOW)).toMatchObject({ minutes: 0, text: '付款时限到了，稍后自动关闭' })
  })

  it('拼团先到期的以拼团为准；已经到期就不写', () => {
    expect(payDeadline(order(1, { team: team(10) }), 30, NOW)?.minutes).toBe(10)
    expect(payDeadline(order(1, { team: team(-1) }), 30, NOW)).toBeNull()
  })

  it('付过款、不限时、没有下单时间都不写', () => {
    expect(payDeadline(order(1, { status: 'PAY_SUCCESS' }), 30, NOW)).toBeNull()
    expect(payDeadline(order(1), 0, NOW)).toBeNull()
    expect(payDeadline(order(1, { orderTime: 0 }), 30, NOW)).toBeNull()
  })

  it('手机时间慢了也不会超过时限', () => {
    expect(payDeadline(order(-5), 30, NOW)?.minutes).toBe(30)
  })
})
