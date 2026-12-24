import { describe, expect, it } from 'vitest'
import { longestWaitFirst, orderView } from '@/orderStatus'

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

  it('退款中写明为什么退；不知道结算情况的不猜', () => {
    expect(orderView({ status: 'WAIT_REFUND', settle_status: 2 }).note).toBe('付款时拼团已结束')
    expect(orderView({ status: 'WAIT_REFUND', settle_status: 1 }).note).toBe('买家申请退单')
    expect(orderView({ status: 'WAIT_REFUND' }).note).toBe('')
  })

  it('还在退款的，付款早的排前面', () => {
    const o = (order_time: string, pay_time: string | null) => ({ order_time, pay_time })
    const list = [o('2026-12-23T10:00:00Z', '2026-12-23T10:05:00Z'), o('2026-12-23T09:00:00Z', '2026-12-23T10:20:00Z'), o('2026-12-22T09:00:00Z', null)]
    expect(longestWaitFirst(list)).toEqual([list[2], list[0], list[1]])
  })

  it('正常结算的不多说，没结算上的才提醒', () => {
    const paid = { status: 'PAY_SUCCESS', market_type: 1, pay_time: T }
    expect(orderView({ ...paid, settle_status: 1 }).note).toBe('')
    expect(orderView({ ...paid, settle_status: 0 }).note).toBe('等待拼团结算')
    expect(orderView({ ...paid, settle_status: 2 }).note).toBe('拼团结算被拒')
    expect(orderView({ ...paid, market_type: 0, settle_status: 0 }).note).toBe('')
  })

  it('标签和买家看到的一致：单独购买付完款是待发货，拼团的查到队伍前只写已付款', () => {
    for (const status of ['PAY_SUCCESS', 'DEAL_DONE']) expect(orderView({ status, market_type: 0 }).label).toBe('待发货')
    expect(orderView({ status: 'PAY_SUCCESS', market_type: 1 }).label).toBe('已付款')
    expect(orderView({ status: 'DEAL_DONE', market_type: 1 }).label).toBe('拼团成功')
    expect(orderView({ status: 'PAY_WAIT' }).label).toBe('待付款')
  })

  it('没见过的状态原样显示', () => {
    expect(orderView({ status: 'NEW_ONE' })).toEqual({ label: 'NEW_ONE', tone: 'muted', note: '' })
  })
})
