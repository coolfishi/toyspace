import { expect, it } from 'vitest'
import type { Order } from '@/types'
import { joinedNote } from '@/utils/joinedTeam'

const NOW = 1_800_000_000_000
const make = (status: Order['status'], state: string, lock: number, paid: number, more: Partial<Order> = {}) =>
  ({ status, payAmount: 169, team: { teamId: 'A', state, targetCount: 3, lockCount: lock, completeCount: paid, validEndTime: NOW + 1000 }, ...more }) as unknown as Order

it('自己在的团成了、占满了：告诉结果，不当成没找到', () => {
  expect(joinedNote(make('DEAL_DONE', 'done', 3, 3), NOW)).toMatchObject({ going: true, head: '拼团成功' })
  expect(joinedNote(make('PAY_SUCCESS', 'done', 3, 3), NOW)).toMatchObject({ going: true, head: '拼团成功' })
  expect(joinedNote(make('PAY_SUCCESS', 'open', 3, 2), NOW)).toMatchObject({ going: true, head: '就等 1 人付款了' })
})

it('退款的分清是没凑齐还是自己退的', () => {
  expect(joinedNote(make('WAIT_REFUND', 'failed', 1, 1, { closeReason: '拼团到期未成团，已自动退款' }), NOW)).toMatchObject({ going: false, from: '这个团到期没凑齐', head: '正在退款' })
  expect(joinedNote(make('PAY_SUCCESS', 'failed', 1, 1), NOW)).toMatchObject({ from: '这个团到期没凑齐', head: '正在退款' })
  expect(joinedNote(make('CLOSE', 'done', 3, 3, { closeReason: '已退款' }), NOW)).toMatchObject({ from: '你退出了这个团', head: '已退款' })
})

it('没付过款就关掉的、单买的不算在团里', () => {
  expect(joinedNote(make('CLOSE', 'open', 1, 1, { closeReason: '超时未支付' }), NOW)).toBeNull()
  expect(joinedNote({ status: 'PAY_SUCCESS' } as Order, NOW)).toBeNull()
})
