import { describe, expect, it } from 'vitest'
import { findOwed, findStuck } from '@/stuckOrders'

const NOW = new Date('2026-12-22T12:00:00+08:00')
const at = (h: string) => `2026-12-22T${h}:00+08:00`
const order = (id: string, team: string | null, p = {}) => ({ order_id: id, status: 'PAY_SUCCESS', market_type: team ? 1 : 0, team_id: team, settle_status: 1, pay_amount: '169.00', pay_time: at('08:00'), ...p })
const team = (id: string, status: number, end = at('20:00')) => ({ team_id: id, status, target_count: 3, complete_count: 1, valid_end_time: end })
const page = (list: unknown[], total = list.length) => ({ total, page: 1, pageSize: 100, list })

function server(orders: unknown[], teams: ReturnType<typeof team>[], total?: number) {
  const asked: string[] = []
  const get = async (path: string) => {
    asked.push(path)
    const q = new URLSearchParams(path.split('?')[1])
    if (path.startsWith('/orders')) return page(orders, total)
    if (q.get('keyword')) return page(teams.filter((t) => t.team_id === q.get('keyword')))
    const over = (t: ReturnType<typeof team>) => new Date(t.valid_end_time) <= NOW
    return page(teams.filter((t) => t.status === 0 && over(t) === (q.get('status') === 'timeout')))
  }
  return { get: get as <T>(p: string) => Promise<T>, asked }
}

describe('概览：付了款却卡住的订单', () => {
  it('只算卡住的：单独购买、还在拼的不算；还在拼的不用逐个查', async () => {
    const s = server(
      [order('1', null), order('2', '11'), order('3', '12'), order('4', '13'), order('5', '14', { settle_status: 0 })],
      [team('11', 0), team('12', 1), team('13', 0, at('09:00')), team('14', 0)],
    )
    expect(await findStuck(s.get, NOW)).toEqual({ overdue: { ids: ['4'], amount: 169, since: at('09:00') }, other: ['3', '5'], partial: false })
    expect(s.asked.filter((p) => p.includes('keyword'))).toHaveLength(1)
  })
  it('到期没退的合计金额，时间取等得最久的那笔', async () => {
    const s = server([order('1', '11'), order('2', '12'), order('3', '12')], [team('11', 0, at('10:00')), team('12', 0, at('07:30'))])
    expect((await findStuck(s.get, NOW)).overdue).toEqual({ ids: ['1', '2', '3'], amount: 507, since: at('07:30') })
  })
  it('没查全时说明', async () => {
    expect((await findStuck(server([order('1', null)], [], 500).get, NOW)).partial).toBe(true)
  })
})

describe('概览：还没退出去的钱', () => {
  const get = (list: unknown[], total?: number) => (async () => page(list, total)) as <T>(p: string) => Promise<T>
  it('合计金额，时间取付款最早的那笔', async () => {
    const list = [order('1', null, { pay_time: at('10:00') }), order('2', '11', { pay_time: at('07:30') }), order('3', '11', { pay_time: null })]
    expect(await findOwed(get(list))).toEqual({ amount: 507, since: at('07:30') })
  })
  it('没有，或者太多没查全，就不说', async () => {
    expect(await findOwed(get([]))).toBeNull()
    expect(await findOwed(get([order('1', null)], 300))).toBeNull()
  })
})
