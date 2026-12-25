import { describe, expect, it } from 'vitest'
import type { Order } from '@/types'
import { inFilter, orderGroup } from '@/utils/orderFilter'

const now = 1_800_000_000_000
const team = (state: 'open' | 'done' | 'failed', left = 60_000) =>
  ({ teamId: '1', state, targetCount: 2, lockCount: 1, completeCount: 1, validEndTime: now + left, members: [] }) as Order['team']
const order = (o: Partial<Order>) => ({ orderId: '1', productName: 'x', payAmount: 1, orderTime: now, status: 'CLOSE', ...o }) as Order

describe('订单按状态筛选', () => {
  it.each([
    ['没付款', { status: 'PAY_WAIT', team: team('open') }, 'pay'],
    ['没付款、团已经结束，付不了', { status: 'PAY_WAIT', team: team('open', -1) }, null],
    ['付了款在等人', { status: 'PAY_SUCCESS', purchaseType: 'open', team: team('open') }, 'team'],
    ['人齐了、商城还没更新', { status: 'PAY_SUCCESS', purchaseType: 'open', team: team('done') }, 'ship'],
    ['到期没凑齐，等着退', { status: 'PAY_SUCCESS', purchaseType: 'open', team: team('open', -1) }, 'refund'],
    ['单独买的', { status: 'PAY_SUCCESS', purchaseType: 'single' }, 'ship'],
    ['成团', { status: 'DEAL_DONE' }, 'ship'],
    ['退款中', { status: 'WAIT_REFUND' }, 'refund'],
    ['已退款', { status: 'CLOSE', closeReason: '买家申请退单，已退款' }, 'refund'],
    ['没付款就关了', { status: 'CLOSE', closeReason: '超时未付款' }, null],
  ] as [string, Partial<Order>, string | null][])('%s', (_, o, group) => {
    expect(orderGroup(order(o), now)).toBe(group)
    expect(inFilter(order(o), 'all', now)).toBe(true)
  })
})
