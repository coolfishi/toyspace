import { describe, expect, it } from 'vitest'
import type { Order, PurchaseRequest } from '@/types'
import { isLostOrder } from '@/utils/lostOrder'

const order = (status: string, teamId?: string) => ({ orderId: '1', status, team: teamId ? { teamId } : undefined }) as unknown as Order
const req = (type: string, teamId?: string) => ({ type, teamId, productId: 'JJ-01' }) as unknown as PurchaseRequest

describe('下单没等到回信，查到的是不是那一笔', () => {
  it('没付款、买法一样才算', () => {
    expect(isLostOrder(order('PAY_WAIT', 't1'), req('open'))).toBe(true)
    expect(isLostOrder(order('PAY_WAIT', 't1'), req('join', 't1'))).toBe(true)
    expect(isLostOrder(order('PAY_WAIT'), req('single'))).toBe(true)
  })
  it('别的团、别的买法、已付款或还没下完的不算', () => {
    expect(isLostOrder(order('PAY_WAIT', 't2'), req('join', 't1'))).toBe(false)
    expect(isLostOrder(order('PAY_WAIT', 't1'), req('single'))).toBe(false)
    expect(isLostOrder(order('PAY_WAIT'), req('open'))).toBe(false)
    expect(isLostOrder(order('PAY_SUCCESS', 't1'), req('open'))).toBe(false)
    expect(isLostOrder(order('CREATE', 't1'), req('open'))).toBe(false)
    expect(isLostOrder(null, req('open'))).toBe(false)
  })
})
