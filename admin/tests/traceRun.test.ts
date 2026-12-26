import { describe, expect, it } from 'vitest'
import { markViewed, takeViewed, readRun, runState } from '@/traceRun'

describe('一批订单接着看', () => {
  const state = { back: '/orders', ...runState('退款处理中', ['1', '2', '3']) }
  it('从列表带来的，刷新后还认得', () => {
    expect(readRun(JSON.parse(JSON.stringify(state)), '2')).toEqual({ label: '退款处理中', ids: ['1', '2', '3'] })
  })
  it('从概览来的，返回按钮写概览', () => {
    expect(readRun(runState('卡住的订单', ['1', '2'], '概览'), '1')).toEqual({ label: '卡住的订单', ids: ['1', '2'], from: '概览' })
  })
  it('改搜了别的订单，就不再算这一批', () => {
    expect(readRun(state, '9')).toBeNull()
  })
  it('直接打开、记录不完整时没有', () => {
    expect(readRun(null, '1')).toBeNull()
    expect(readRun({ run: { ids: ['1'] } }, '1')).toBeNull()
  })
})

describe('刚看的那一笔', () => {
  it('取一次就没了，不会留到下次进列表', () => {
    markViewed('200000000001')
    expect(takeViewed()).toBe('200000000001')
    expect(takeViewed()).toBe('')
  })
})
