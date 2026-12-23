import { describe, expect, it } from 'vitest'
import type { Order, OrderPage } from '@/types'
import { mergeRefreshed } from '@/utils/orderPages'

const page = (ids: number[], hasMore: boolean, status = 'PAY_SUCCESS'): OrderPage => ({
  orders: ids.map((i) => ({ orderId: String(i), status }) as Order),
  lastId: ids.length ? String(ids[ids.length - 1]) : null,
  hasMore,
})
const ids = (p: OrderPage) => p.orders.map((o) => Number(o.orderId))

describe('mergeRefreshed', () => {
  it('刷新的一段比已显示的短：后面的旧订单留着，接着翻的位置不变', () => {
    const r = mergeRefreshed(page([9, 8, 7, 6, 5], true), page([9, 8, 7], true, 'CLOSE'))
    expect(ids(r)).toEqual([9, 8, 7, 6, 5])
    expect(r.orders[0].status).toBe('CLOSE')
    expect(r.lastId).toBe('5')
  })
  it('有新订单挤进来，最后一笔不丢', () => {
    const r = mergeRefreshed(page([8, 7, 6], false), page([9, 8, 7], true))
    expect(ids(r)).toEqual([9, 8, 7, 6])
    expect(r.hasMore).toBe(false)
  })
  it('全部都在这一段里，或者接不上，就以新的为准', () => {
    expect(ids(mergeRefreshed(page([9, 8, 7], true), page([9, 8], false)))).toEqual([9, 8])
    expect(ids(mergeRefreshed(page([3, 2], true), page([9, 8], true)))).toEqual([9, 8])
    expect(ids(mergeRefreshed(page([], false), page([], false)))).toEqual([])
  })
})
