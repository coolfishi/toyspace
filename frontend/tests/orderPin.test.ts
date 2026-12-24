import { expect, it } from 'vitest'
import type { Order } from '@/types'
import { nextPins, pinnedFirst, unseen } from '@/utils/orderPin'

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

it('等人的排在待付款后面、别的前面，先到期的在前；成团、到期的不提', () => {
  const inTeam = (id: string, mins: number, state: 'open' | 'done' = 'open') =>
    ({ ...order(id, 50, 'PAY_SUCCESS'), team: { teamId: id, state, targetCount: 3, lockCount: 1, completeCount: 1, validEndTime: NOW + mins * 60_000, members: [] } }) as Order
  const list = [inTeam('a', 1200), inTeam('b', 60, 'done'), inTeam('c', 12), order('d', 5), inTeam('e', -1)]
  const pins = nextPins([], list, 30, NOW)
  expect(pins).toEqual(['d', 'c', 'a'])
  // 成团了留在原处；新来的待付款插到前面
  const later = [order('f', 1), ...list.map((o) => (o.orderId === 'c' ? inTeam('c', 12, 'done') : o))]
  expect(nextPins(pins, later, 30, NOW)).toEqual(['f', 'd', 'c', 'a'])
})

it('翻页翻出来的留在下面，刷新时也不往上提；新下的单照样提', () => {
  const first = [order('a', 5), order('b', 60, 'CLOSE')]
  const pins = nextPins([], unseen(first, []), 30, NOW)
  // c 是往下翻出来的
  const more = [...first, order('c', 20)]
  const kept = nextPins(pins, unseen(more, more), 30, NOW)
  expect(ids(pinnedFirst(more, kept))).toBe('abc')
  const later = [order('n', 1), ...more]
  expect(ids(pinnedFirst(later, nextPins(kept, unseen(later, more), 30, NOW)))).toBe('nabc')
})
