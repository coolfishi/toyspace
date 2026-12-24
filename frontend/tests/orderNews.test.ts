import { afterEach, describe, expect, it } from 'vitest'
import type { Order, OrderStatus } from '@/types'
import { newsLine, nextAwaited, readAwaited, saveAwaited, settledSince } from '@/utils/orderNews'

const team = { teamId: '1', state: 'open', targetCount: 3, lockCount: 1, completeCount: 1, validEndTime: 9e15, members: [] } as Order['team']
const order = (orderId: string, status: OrderStatus, x: Partial<Order> = {}) =>
  ({ orderId, status, productName: 'x', payAmount: 1, orderTime: 1, team, ...x }) as Order
const EXPIRED = '拼团到期未成团，已自动退款'

describe('等到结果的订单', () => {
  afterEach(() => window.localStorage.clear())

  it('只记还没出结果的；没加载到的沿用', () => {
    const list = [order('1', 'PAY_SUCCESS'), order('2', 'PAY_SUCCESS', { team: undefined }), order('3', 'WAIT_REFUND'), order('4', 'CLOSE'), order('5', 'PAY_WAIT')]
    expect(nextAwaited({ '4': 'WAIT_REFUND', '9': 'PAY_SUCCESS' }, list)).toEqual({ '1': 'PAY_SUCCESS', '3': 'WAIT_REFUND', '5': 'PAY_WAIT', '9': 'PAY_SUCCESS' })
  })

  it('成团、到期退款都算；没变的和第一次见到的不算', () => {
    const before = { '1': 'PAY_SUCCESS', '2': 'PAY_SUCCESS', '3': 'PAY_SUCCESS' } as const
    const list = [order('1', 'DEAL_DONE'), order('2', 'WAIT_REFUND', { closeReason: EXPIRED }), order('3', 'PAY_SUCCESS'), order('5', 'DEAL_DONE')]
    expect(settledSince(before, list, false).map((o) => o.orderId)).toEqual(['1', '2'])
  })

  it('自己申请的退款：停在页面上不重复说，离开期间到账了才说', () => {
    const mine = order('1', 'CLOSE', { closeReason: '已退款' })
    expect(settledSince({ '1': 'PAY_SUCCESS' }, [order('1', 'WAIT_REFUND')], false)).toEqual([])
    expect(settledSince({ '1': 'WAIT_REFUND' }, [mine], false)).toEqual([])
    expect(settledSince({ '1': 'WAIT_REFUND' }, [mine], true)).toEqual([mine])
    expect(settledSince({ '1': 'WAIT_REFUND' }, [order('1', 'CLOSE', { closeReason: '已取消订单' })], true)).toEqual([])
  })

  it('说法跟着订单走，不把自己退的说成没凑齐', () => {
    expect(newsLine(order('1', 'DEAL_DONE'))).toMatchObject({ good: true, title: '拼团成功' })
    expect(newsLine(order('1', 'WAIT_REFUND', { closeReason: EXPIRED }))).toMatchObject({ title: '没凑齐，正在退款', detail: '付的 ¥1 正在原路退回，到账后订单状态会更新。' })
    expect(newsLine(order('1', 'CLOSE', { closeReason: '已退款' })).detail).toBe('付的 ¥1 已原路退回。')
  })

  it('存的内容坏了当没有', () => {
    saveAwaited({ '1': 'PAY_SUCCESS' })
    expect(readAwaited()).toEqual({ '1': 'PAY_SUCCESS' })
    window.localStorage.setItem(window.localStorage.key(0)!, '坏的')
    expect(readAwaited()).toEqual({})
  })
})
