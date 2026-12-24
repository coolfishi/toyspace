import { describe, expect, it } from 'vitest'
import { readRun, runState } from '@/traceRun'

describe('一批订单接着看', () => {
  const state = { back: '/orders', ...runState('退款处理中', ['1', '2', '3']) }
  it('从列表带来的，刷新后还认得', () => {
    expect(readRun(JSON.parse(JSON.stringify(state)), '2')).toEqual({ label: '退款处理中', ids: ['1', '2', '3'] })
  })
  it('改搜了别的订单，就不再算这一批', () => {
    expect(readRun(state, '9')).toBeNull()
  })
  it('直接打开、记录不完整时没有', () => {
    expect(readRun(null, '1')).toBeNull()
    expect(readRun({ run: { ids: ['1'] } }, '1')).toBeNull()
  })
})
