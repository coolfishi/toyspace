import { describe, expect, it } from 'vitest'
import { adviceFor, pickKeyword, pickOrderId, pickTeamKeyword } from '../src/trace/advice'
import type { TraceNotify, TraceOrder, TraceTeam } from '../src/trace/timeline'

const NOW = new Date('2026-09-28T12:00:00+08:00')
const t = (hhmm: string) => `2026-09-28T${hhmm}:00+08:00`
const order = (p: Partial<TraceOrder> = {}): TraceOrder => ({
  order_id: '100000000001', product_name: '五条悟', order_time: t('10:00'), pay_amount: '169', market_type: 1, team_id: '12345678',
  status: 'PAY_SUCCESS', pay_time: t('10:01'), trade_no: null, settle_status: 1, close_reason: null, refund_time: null, ...p,
})
const team = (p: Partial<TraceTeam> = {}): TraceTeam => ({
  team_id: '12345678', activity_name: null, target_count: 2, lock_count: 1, complete_count: 1, status: 0,
  valid_start_time: t('10:00'), valid_end_time: t('13:00'), notify_type: 'HTTP', create_time: t('10:00'), ...p,
})
const task = (p: Partial<TraceNotify>): TraceNotify => ({
  id: 1, team_id: '12345678', notify_category: 'trade_settlement', notify_type: 'HTTP', notify_count: 6, notify_status: 3,
  parameter_json: '{"outTradeNoList":["100000000001"],"outTradeNo":"100000000001"}', create_time: t('10:20'), update_time: t('10:20'), ...p,
})

describe('要不要处理、怎么回买家', () => {
  it('还在凑人：不用处理，告诉买家差几人和截止时间', () => {
    const a = adviceFor(order(), team(), [], NOW)
    expect(a.todo).toBe(false)
    expect(a.reply).toContain('还差 1 人，9 月 28 日 13:00 截止，可以把拼团链接发给朋友')
    // 名额占满、有人没付款：再喊人也进不来
    const full = adviceFor(order(), team({ lock_count: 2 }), [], NOW).reply
    expect(full).toContain('就等 1 人付款')
    expect(full).not.toContain('发给朋友')
  })
  it('成团通知失败：要处理；MQ 说明要等到 0 点', () => {
    const formed = team({ status: 1, complete_count: 2 })
    expect(adviceFor(order(), formed, [task({})], NOW)).toMatchObject({ todo: true, resend: { notify_status: 3 } })
    expect(adviceFor(order(), formed, [task({ notify_type: 'MQ' })], NOW).act).toContain('0 点')
    // 待重试的 MQ 点了也不会提前，不给入口
    expect(adviceFor(order(), formed, [task({ notify_type: 'MQ', notify_status: 2 })], NOW).resend).toBeUndefined()
  })
  it('通知算送达了、订单却没变：刚送达先等，过了 5 分钟说明不会再补', () => {
    const formed = team({ status: 1, complete_count: 2 })
    expect(adviceFor(order(), formed, [task({ notify_status: 1, update_time: t('11:58') })], NOW).todo).toBe(false)
    const a = adviceFor(order(), formed, [task({ notify_status: 1, update_time: t('11:40') })], NOW)
    expect(a).toMatchObject({ todo: true, reply: expect.stringContaining('等待发货') })
    expect(a.act).toContain('不会再补')
    expect(a.resend).toBeUndefined()
  })
  it('到期没退款：刚到期先等，超过半小时要查', () => {
    expect(adviceFor(order(), team({ valid_end_time: t('11:55') }), [], NOW).todo).toBe(false)
    const late = adviceFor(order(), team({ valid_end_time: t('11:20') }), [], NOW)
    expect(late.todo).toBe(true)
    expect(late.act).toContain('点“申请退单”')
    expect(late.reply).toContain('点“申请退单”，¥169.00 会原路退回')
  })
  it('退款中：查得到哪天申请的按那时算；单独购买的查不到，付款久了就不答应几分钟到', () => {
    const o = order({ status: 'WAIT_REFUND', close_reason: '买家申请退单' })
    const asked = (at: string) => task({ notify_category: 'trade_paid2refund', notify_status: 1, create_time: t(at) })
    expect(adviceFor(o, team(), [asked('11:50')], NOW).reply).toContain('一般几分钟到')
    expect(adviceFor(o, team(), [asked('11:00')], NOW)).toMatchObject({ todo: true })
    const alone = { market_type: 0, team_id: null, status: 'WAIT_REFUND' }
    const a = adviceFor(order(alone), null, [], NOW)
    expect(a.act).toContain('查不到是什么时候申请的')
    expect(a.reply).not.toContain('几分钟')
    expect(adviceFor(order({ ...alone, pay_time: t('11:50') }), null, [], NOW).reply).toContain('一般几分钟到')
  })
  it('已退款：写明原因、时间和金额；名额没放出来另外提醒', () => {
    const o = order({ status: 'CLOSE', refund_time: t('11:00'), close_reason: '拼团到期未成团，已自动退款' })
    const a = adviceFor(o, team(), [], NOW)
    expect(a.reply).toContain('因为拼团到期未成团，已在 9 月 28 日 11:00 退款 ¥169.00')
    expect(a.todo).toBe(false)
    expect(adviceFor(o, team(), [task({ notify_category: 'trade_paid2refund' })], NOW)).toMatchObject({ todo: true, resend: { notify_status: 3 } })
  })
  it('没付款但拼团已截止：不劝买家去付款', () => {
    const o = order({ status: 'PAY_WAIT', pay_time: null, settle_status: 0 })
    expect(adviceFor(o, team(), [], NOW).reply).toContain('去付款')
    expect(adviceFor(o, team({ valid_end_time: t('11:00') }), [], NOW).reply).toContain('不要再付款')
  })
})

it('从一句话里认出订单号', () => {
  expect(pickOrderId('订单号：100000000001，麻烦看下')).toBe('100000000001')
  expect(pickOrderId(' 1000 0000 0001 ')).toBe('100000000001')
  expect(pickOrderId('手机 13800000000 订单 100000000001')).toBe('100000000001')
  expect(pickOrderId(' 12345 ')).toBe('12345')
})

it('订单列表的搜索词：一整句话只留订单号，编号原样', () => {
  expect(pickKeyword('你好，订单号：1000 0000 0001 怎么还没发货')).toBe('100000000001')
  expect(pickKeyword(' 82345671 ')).toBe('82345671')
  expect(pickKeyword('oUser-100000000001')).toBe('oUser-100000000001')
  expect(pickKeyword('怎么还没发货')).toBe('怎么还没发货')
})

it('队伍搜索：一整句话里认得出订单号和队伍号', () => {
  expect(pickTeamKeyword('订单号 1000 0000 0001 怎么还没成团')).toBe('100000000001')
  expect(pickTeamKeyword('队伍号 82345671，还差几个人？')).toBe('82345671')
  expect(pickTeamKeyword(' 100 ')).toBe('100')
})
