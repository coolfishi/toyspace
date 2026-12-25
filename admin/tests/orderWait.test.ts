import { describe, expect, it } from 'vitest'
import { orderWait, type WaitTeam } from '@/orderWait'

const NOW = new Date('2026-12-22T12:00:00+08:00')
const at = (h: string) => `2026-12-22T${h}:00+08:00`
const order = { status: 'PAY_SUCCESS', market_type: 1, team_id: '82345671', settle_status: 1, pay_time: at('09:00') }
const team = (p: Partial<WaitTeam> = {}): WaitTeam => ({ team_id: '82345671', status: 0, target_count: 3, lock_count: 1, complete_count: 1, valid_end_time: at('20:00'), ...p })

describe('付了款的拼团单在等什么', () => {
  it('还在拼：写还差几人，不算异常', () => {
    expect(orderWait(order, team(), NOW)).toEqual({ text: '还差 2 人', alert: false, label: '拼团中' })
    expect(orderWait(order, team({ lock_count: 2 }), NOW)?.text).toBe('还差 1 人')
    expect(orderWait(order, team({ lock_count: 3 }), NOW)?.text).toBe('等 2 人付款')
  })
  it('卡住的三种都要提醒', () => {
    expect(orderWait(order, team({ status: 1, complete_count: 3 }), NOW)).toMatchObject({ alert: true, label: '拼团成功', text: expect.stringContaining('还没更新') })
    expect(orderWait(order, team({ valid_end_time: at('09:48') }), NOW)).toEqual({ text: '到期 2 小时，还没退款', alert: true, overdue: true })
    expect(orderWait({ ...order, settle_status: 0 }, undefined, NOW)).toEqual({ text: '付款 3 小时，没计入拼团', alert: true })
  })
  it('刚到期、刚付款的先不提醒', () => {
    expect(orderWait(order, team({ valid_end_time: at('11:50') }), NOW)).toMatchObject({ alert: false, label: '等待退款' })
    expect(orderWait({ ...order, settle_status: 0, pay_time: at('11:55') }, undefined, NOW)).toBeNull()
  })
  it('单独购买、别的状态、没查到队伍：不说', () => {
    expect(orderWait({ ...order, market_type: 0 }, undefined, NOW)).toBeNull()
    expect(orderWait({ ...order, status: 'DEAL_DONE' }, team({ status: 1 }), NOW)).toBeNull()
    expect(orderWait(order, undefined, NOW)).toBeNull()
  })
})
