import { describe, expect, it } from 'vitest'
import { missNote, nearOrders, offByOne } from '@/trace/miss'
import type { TraceOrder } from '@/trace/timeline'

const o = (order_id: string, team_id: string | null = null) => ({ order_id, team_id }) as TraceOrder

describe('链路没查到', () => {
  it('按输的内容说差在哪', () => {
    expect(missNote('19999999999').detail).toContain('输了 11 位')
    expect(missNote('2026122422001412345678901234').detail).toContain('支付宝')
    expect(missNote('D00000000001').detail).toContain('示例队伍')
    expect(missNote('82345671').team).toBe('82345671')
    expect(missNote('五条悟').detail).toContain('只能查号码')
    expect(missNote('五条悟').keyword).toBeUndefined()
    expect(missNote('JJ-01').keyword).toBe('JJ-01')
  })
  it('只差一位的算相近', () => {
    for (const near of ['123456789013', '12345678901', '1234567890122', '123456789102', '023456789012']) expect(offByOne(near, '123456789012'), near).toBe(true)
    for (const far of ['123456789012', '123456789033', '1234567890', '210456789012']) expect(offByOne(far, '123456789012'), far).toBe(false)
  })
  it('后几位、抄错一位、队伍号抄错都能找到，太短不找', () => {
    const list = [o('123456789012', '82345671'), o('555566667777')]
    expect(nearOrders('9012', list).map((x) => x.order_id)).toEqual(['123456789012'])
    expect(nearOrders('555566667778', list).map((x) => x.order_id)).toEqual(['555566667777'])
    expect(nearOrders('82345672', list).map((x) => x.order_id)).toEqual(['123456789012'])
    expect(nearOrders('901', list)).toEqual([])
    expect(nearOrders('abcd', list)).toEqual([])
  })
})
