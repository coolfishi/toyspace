import { describe, expect, it } from 'vitest'
import { orderView } from '@/orderStatus'

const T = '2026-12-22T10:20:00+08:00'

describe('订单状态的说法', () => {
  it('退完款写“已退款”，原因单独放；没付款关闭的仍是“已关闭”', () => {
    expect(orderView({ status: 'CLOSE', close_reason: '拼团到期未成团，已自动退款', refund_time: T })).toMatchObject({ label: '已退款', note: '拼团到期未成团' })
    expect(orderView({ status: 'CLOSE', close_reason: '已退款', refund_time: T })).toMatchObject({ label: '已退款', note: '' })
    expect(orderView({ status: 'CLOSE', close_reason: '超时未支付' })).toMatchObject({ label: '已关闭', note: '超时未支付' })
  })

  it('还在退的不写“已自动退款”', () => {
    expect(orderView({ status: 'WAIT_REFUND', close_reason: '拼团到期未成团，已自动退款' })).toMatchObject({ label: '退款处理中', note: '拼团到期未成团' })
  })

  it('正常结算的不多说，没结算上的才提醒', () => {
    const paid = { status: 'PAY_SUCCESS', market_type: 1, pay_time: T }
    expect(orderView({ ...paid, settle_status: 1 }).note).toBe('')
    expect(orderView({ ...paid, settle_status: 0 }).note).toBe('等待拼团结算')
    expect(orderView({ ...paid, settle_status: 2 }).note).toBe('拼团结算被拒')
    expect(orderView({ ...paid, market_type: 0, settle_status: 0 }).note).toBe('')
  })

  it('没见过的状态原样显示', () => {
    expect(orderView({ status: 'NEW_ONE' })).toEqual({ label: 'NEW_ONE', tone: 'muted', note: '' })
  })
})
