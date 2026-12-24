import { afterEach, describe, expect, it } from 'vitest'
import type { Order, OrderStatus } from '@/types'
import { isRefundSlow, nextRefundSeen, readRefundSeen, saveRefundSeen } from '@/utils/refundWatch'

const MIN = 60_000
const NOW = 1_800_000_000_000
const order = (orderId: string, status: OrderStatus, x: Partial<Order> = {}) => ({ orderId, status, ...x }) as Order

describe('退款是不是慢了', () => {
  afterEach(() => window.localStorage.clear())

  it('第一次看到的时间不会被后来的刷新改掉；退完就忘掉，没加载到的沿用', () => {
    const list = [order('1', 'WAIT_REFUND'), order('2', 'WAIT_REFUND'), order('3', 'CLOSE')]
    expect(nextRefundSeen({ '1': 5, '3': 6, '9': 7 }, list, NOW)).toEqual({ '1': 5, '2': NOW, '9': 7 })
  })
  it('自己申请的从第一次看到算，没见过的不说慢', () => {
    const o = order('1', 'WAIT_REFUND')
    expect(isRefundSlow(o, { '1': NOW - 29 * MIN }, NOW)).toBe(false)
    expect(isRefundSlow(o, { '1': NOW - 31 * MIN }, NOW)).toBe(true)
    expect(isRefundSlow(o, {}, NOW)).toBe(false)
    expect(isRefundSlow(order('1', 'CLOSE'), { '1': 0 }, NOW)).toBe(false)
  })
  it('到期自动退的从截止时间算', () => {
    const team = { validEndTime: NOW - 40 * MIN } as Order['team']
    expect(isRefundSlow(order('1', 'WAIT_REFUND', { closeReason: '拼团到期未成团，已自动退款', team }), {}, NOW)).toBe(true)
    expect(isRefundSlow(order('1', 'WAIT_REFUND', { team }), {}, NOW)).toBe(false)
  })
  it('到期了一直没开始退，也算慢；还在拼的不算', () => {
    const team = (min: number, state: string) => ({ state, validEndTime: NOW + min * MIN }) as Order['team']
    expect(isRefundSlow(order('1', 'PAY_SUCCESS', { team: team(-2, 'open') }), {}, NOW)).toBe(false)
    expect(isRefundSlow(order('1', 'PAY_SUCCESS', { team: team(-31, 'open') }), {}, NOW)).toBe(true)
    expect(isRefundSlow(order('1', 'PAY_SUCCESS', { team: team(-31, 'done') }), {}, NOW)).toBe(false)
    expect(isRefundSlow(order('1', 'PAY_SUCCESS', { team: team(5, 'open') }), {}, NOW)).toBe(false)
  })
  it('存坏了当没有', () => {
    saveRefundSeen({ '1': 5 })
    expect(readRefundSeen()).toEqual({ '1': 5 })
    window.localStorage.setItem(Object.keys(window.localStorage)[0], '{"1":"x","2":3}')
    expect(readRefundSeen()).toEqual({ '2': 3 })
  })
})
