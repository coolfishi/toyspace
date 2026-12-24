import { expect, it } from 'vitest'
import type { Order, OrderStatus, Team } from '@/types'
import { markMine, teamsOf } from '@/utils/myTeams'

const order = (teamId: string | null, status: OrderStatus) => ({ orderId: `o${teamId}`, status, team: teamId ? { teamId } : undefined }) as Order

it('从订单里认出自己参加的团：单买的没有团，退掉的不算', () => {
  expect([...teamsOf([order('A', 'PAY_SUCCESS'), order('B', 'PAY_WAIT'), order('C', 'CLOSE'), order('D', 'WAIT_REFUND'), order(null, 'PAY_SUCCESS')])]).toEqual(['A', 'B'])
})

it('只标自己的，别的原样', () => {
  const teams = [{ teamId: 'A', isMine: false }, { teamId: 'B', isMine: false }] as Team[]
  expect(markMine(teams, new Set(['B'])).map((t) => t.isMine)).toEqual([false, true])
})
