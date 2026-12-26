import { describe, expect, it } from 'vitest'
import type { Order } from '@/types'
import { payOutcome } from '@/utils/payOutcome'

const NOW = 1_800_000_000_000
const make = (status: Order['status'], paid: number, state = 'open', endsIn = 1000, more: Partial<Order> = {}) =>
  ({
    status,
    purchaseType: 'group',
    teamProgress: { complete: paid, target: 3 },
    team: { state, targetCount: 3, completeCount: paid, validEndTime: NOW + endsIn },
    ...more,
  }) as unknown as Order

describe('付款后的结果', () => {
  it('还缺人：写还差几人，可以邀请', () => {
    const r = payOutcome(make('PAY_SUCCESS', 1), NOW)
    expect(r).toMatchObject({ title: '付款成功', waiting: true, seats: { total: 3, filled: 1 } })
    expect(r.lead).toBe('还差 2 人就成团')
  })

  it('名额占满、有人没付款：说等谁，不再让邀请', () => {
    const o = make('PAY_SUCCESS', 2)
    o.team!.lockCount = 3
    const r = payOutcome(o, NOW)
    expect(r.lead).toBe('就等 1 人付款了')
    expect(r.waiting).toBe(false)
    o.team!.lockCount = 2
    expect(payOutcome(o, NOW).waiting).toBe(true)
  })

  it('有人占了位没付款：还差几人只算空位，和邀请里写的一致', () => {
    const o = make('PAY_SUCCESS', 1)
    o.team!.lockCount = 2
    const r = payOutcome(o, NOW)
    expect(r).toMatchObject({ lead: '还差 1 人就成团', waiting: true, seats: { total: 3, filled: 2 } })
    expect(r.detail).toContain('另有 1 人还没付款')
  })

  it('人齐但商城还没更新：说成团，不写还差 0 人', () => {
    for (const r of [payOutcome(make('PAY_SUCCESS', 3, 'done'), NOW), payOutcome(make('PAY_SUCCESS', 3), NOW)]) {
      expect(r.tone).toBe('success')
      expect(r.detail).toContain('人已凑齐')
      expect(r.waiting).toBeFalsy()
    }
  })

  it('到期没凑齐、退款中、已退款：不说名额已锁定', () => {
    expect(payOutcome(make('PAY_SUCCESS', 1, 'open', 0), NOW).title).toBe('拼团已结束')
    expect(payOutcome(make('WAIT_REFUND', 1), NOW)).toMatchObject({ tone: 'closed', title: '正在退款' })
    expect(payOutcome(make('WAIT_REFUND', 1, 'failed', -1, { closeReason: '拼团到期未成团', payAmount: 169 }), NOW)).toMatchObject({ title: '没凑齐，正在退款', detail: '付的 ¥169 正在原路退回，到账后订单状态会更新。' })
    expect(payOutcome(make('CLOSE', 1, 'failed', -1, { closeReason: '拼团到期未成团，已退款' }), NOW).title).toBe('没凑齐，已退款')
    expect(payOutcome(make('CLOSE', 0, 'failed', -1, { closeReason: '超时未支付' }), NOW)).toMatchObject({ detail: '超时未支付。想要的话可以重新下单。', retry: true })
  })

  it('只有没扣钱的才给“重新下单”', () => {
    expect(payOutcome(make('CLOSE', 0), NOW, true).retry).toBe(true)
    expect(payOutcome(make('WAIT_REFUND', 1), NOW).retry).toBeFalsy()
    expect(payOutcome(make('CLOSE', 1, 'failed', -1, { closeReason: '拼团到期未成团，已退款' }), NOW).retry).toBeFalsy()
  })
})
