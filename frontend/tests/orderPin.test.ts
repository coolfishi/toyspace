import { expect, it } from 'vitest'
import type { Order } from '@/types'
import { nextPins, pinnedFirst } from '@/utils/orderPin'

const NOW = 1_800_000_000_000
const order = (orderId: string, ago: number, status: Order['status'] = 'PAY_WAIT'): Order => ({ orderId, productName: 'x', payAmount: 169, orderTime: NOW - ago * 60_000, status })
const ids = (l: Order[]) => l.map((o) => o.orderId).join('')

it('还能付款的提到最前，先到期的在前；过了时限的不提', () => {
  const list = [order('a', 1, 'PAY_SUCCESS'), order('b', 5), order('c', 20), order('d', 40), order('e', 60, 'CLOSE')]
  const pins = nextPins([], list, 30, NOW)
  expect(pins).toEqual(['c', 'b'])
  expect(ids(pinnedFirst(list, pins))).toBe('cbade')
})

it('付完款留在原处；没有待付款时顺序不变', () => {
  const pins = nextPins([], [order('a', 1, 'PAY_SUCCESS'), order('b', 5)], 30, NOW)
  const after = [order('a', 1, 'PAY_SUCCESS'), order('b', 5, 'PAY_SUCCESS')]
  expect(nextPins(pins, after, 30, NOW)).toBe(pins)
  expect(ids(pinnedFirst(after, pins))).toBe('ba')
  expect(pinnedFirst(after, [])).toBe(after)
  expect(nextPins([], after, 0, NOW)).toEqual([])
})
