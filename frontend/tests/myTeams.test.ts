import { expect, it } from 'vitest'
import type { Order, OrderStatus, Team, User } from '@/types'
import { saveAwaited } from '@/utils/orderNews'
import { busyAhead, lapsedOf, leftOf, markMine, saveBusy, teamsOf, unpaidOf, waitingOf, withoutLeft } from '@/utils/myTeams'

const order = (teamId: string | null, status: OrderStatus) => ({ orderId: `o${teamId}`, status, team: teamId ? { teamId } : undefined }) as Order

it('从订单里认出自己参加的团：单买的没有团，退掉的不算', () => {
  expect([...teamsOf([order('A', 'PAY_SUCCESS'), order('B', 'PAY_WAIT'), order('C', 'CLOSE'), order('D', 'WAIT_REFUND'), order(null, 'PAY_SUCCESS')])]).toEqual(['A', 'B'])
})

it('只标自己的，别的原样', () => {
  const teams = [{ teamId: 'A', isMine: false }, { teamId: 'B', isMine: false }] as Team[]
  expect(markMine(teams, new Set(['B'])).map((t) => t.isMine)).toEqual([false, true])
})

it('没付款、还来得及付的才提醒，先到时限的在前', () => {
  const now = 1_000 * 60_000
  const at = (id: string, minutesAgo: number, status: OrderStatus = 'PAY_WAIT') => ({ ...order(null, status), orderId: id, orderTime: now - minutesAgo * 60_000 })
  expect(unpaidOf([at('新', 1), at('过时限', 40), at('付了', 2, 'PAY_SUCCESS'), at('旧', 10)], 15, now).map((o) => o.orderId)).toEqual(['旧', '新'])
})

it('等着人的团：付过款、没到期、还有空位的才算，快到期的在前', () => {
  const now = 1_000 * 60_000
  const at = (id: string, minutes: number, lockCount = 1, status: OrderStatus = 'PAY_SUCCESS') =>
    ({ ...order(id, status), orderId: id, team: { teamId: id, state: 'open', targetCount: 3, lockCount, validEndTime: now + minutes * 60_000 } }) as Order
  const list = [at('慢', 90), at('到期', -1), at('满了', 5, 3), at('没付', 5, 1, 'PAY_WAIT'), at('快', 10), order(null, 'PAY_SUCCESS')]
  expect(waitingOf(list, now).map((o) => o.orderId)).toEqual(['快', '慢'])
})

it('没赶上付款的团：时限过了还没关掉才算；还能付、付过、拼团已结束的都不算', () => {
  const now = 1_000 * 60_000
  const at = (id: string, minutesAgo: number, status: OrderStatus = 'PAY_WAIT', left = 60) =>
    ({ ...order(id, status), orderTime: now - minutesAgo * 60_000, team: { teamId: id, state: 'open', targetCount: 3, lockCount: 1, validEndTime: now + left * 60_000 } }) as Order
  const list = [at('超时', 40), at('还能付', 1), at('付了', 40, 'PAY_SUCCESS'), at('结束了', 40, 'PAY_WAIT', -1), at('关了', 40, 'CLOSE')]
  expect([...lapsedOf(list, 15, now)]).toEqual(['超时'])
  // 不限时
  expect(lapsedOf(list, 0, now).size).toBe(0)
})

it('订单关了就不再是自己的团：还缺人的照常列出来，满了或到期的去掉；又参加了的仍是自己的', () => {
  const left = leftOf([order('退', 'CLOSE'), order('散', 'WAIT_REFUND'), order('又来', 'CLOSE'), order('又来', 'PAY_WAIT'), order(null, 'CLOSE')])
  expect([...left]).toEqual(['退', '散'])
  const team = (teamId: string, lockCount: number, isMine = true) => ({ teamId, targetCount: 3, lockCount, isMine, validEndTime: 2 }) as Team
  expect(withoutLeft([team('退', 1), team('散', 3), team('又来', 1), team('别人', 3, false)], left, 1).map((t) => [t.teamId, t.isMine])).toEqual([
    ['退', false],
    ['又来', true],
    ['别人', false],
  ])
  expect(withoutLeft([team('退', 1)], left, 3)).toEqual([])
})

it('加载时留不留那排按钮：上次有团在等人的商品才留；换了人、没有订单在等就不留', () => {
  localStorage.clear()
  const user = { userId: 'u1', displayName: '小明' } as User
  saveBusy('u1', [
    { ...order('T', 'PAY_SUCCESS'), productId: 'A', team: { teamId: 'T', state: 'open', targetCount: 3, lockCount: 1, validEndTime: Date.now() + 60_000 } } as Order,
    { ...order(null, 'CLOSE'), productId: 'B', orderTime: Date.now() },
  ])
  expect(busyAhead(user, 'A')).toBe(false)
  saveAwaited({ o1: 'PAY_SUCCESS' })
  expect([busyAhead(user, 'A'), busyAhead(user, 'B'), busyAhead(null, 'A'), busyAhead({ ...user, userId: 'u2' }, 'A')]).toEqual([true, false, false, false])
})
