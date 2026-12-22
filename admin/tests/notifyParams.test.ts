import { describe, expect, it } from 'vitest'
import { paramRows } from '../src/notifyParams'

describe('通知参数', () => {
  it('成团结算：队伍在前，订单可跳转', () => {
    expect(paramRows('{"outTradeNoList":["100000000001","100000000002"],"teamId":"82345671"}')).toEqual([
      { label: '队伍', values: ['82345671'], order: false },
      { label: '商城订单', values: ['100000000001', '100000000002'], order: true },
    ])
  })
  it('退单：类型写成中文，用户 ID 打码，不认识的字段保留', () => {
    const rows = paramRows('{"type":"paid_unformed","userId":"oUser99881","extra":{"a":1}}')!
    expect(rows.map((r) => [r.label, r.values[0]])).toEqual([
      ['用户', 'oUs***881'],
      ['退单类型', '已付款，未成团'],
      ['extra', '{"a":1}'],
    ])
  })
  it('不是 JSON 对象时交给页面原样显示', () => {
    expect(paramRows('abc')).toBeNull()
    expect(paramRows('[1]')).toBeNull()
    expect(paramRows(null)).toBeNull()
  })
})
