import { serverNow } from './serverClock'
import type { Page } from '@/api'
import { needsTeam, orderWait, type PaidOrder, type WaitTeam } from '@/orderWait'

type Get = <T>(path: string) => Promise<T>
type Row = PaidOrder & { order_id: string; pay_amount: number | string }

export interface Stuck {
  /** 到期很久还没退款的：买家最急，单独说。since 是等得最久的那笔的截止时间 */
  overdue: { ids: string[]; amount: number; since: string | null }
  /** 其余的：付了款没计入拼团、已成团但订单没更新 */
  other: string[]
  partial: boolean
}

/** 接口一页最多给这么多 */
const RECENT = 100
/** 不在两张名单里的队伍逐个查，最多查几个 */
const ONE_BY_ONE = 10

/**
 * 付了款却卡住的拼团单，只看最近 100 笔“已付款”。
 * 单独购买的订单会一直是“已付款”，所以不能直接数，要看队伍：
 * 先拿还在拼的和超时的两张名单，两边都没有的多半已成团，再逐个查。
 */
export async function findStuck(get: Get, now = new Date(serverNow())): Promise<Stuck> {
  const page = <T>(path: string, q: Record<string, string>) => get<Page<T>>(`${path}?${new URLSearchParams({ page: '1', ...q })}`)
  const size = String(RECENT)
  const [orders, ongoing, expired] = await Promise.all([
    page<Row>('/orders', { pageSize: size, status: 'PAY_SUCCESS' }),
    page<WaitTeam>('/teams', { pageSize: size, status: '0' }),
    page<WaitTeam>('/teams', { pageSize: size, status: 'timeout' }),
  ])
  const teams = new Map([...ongoing.list, ...expired.list].map((t) => [String(t.team_id), t]))
  const unknown = [...new Set(orders.list.filter(needsTeam).map((o) => String(o.team_id)))].filter((id) => !teams.has(id))
  await Promise.all(
    unknown.slice(0, ONE_BY_ONE).map(async (id) => {
      const found = (await page<WaitTeam>('/teams', { pageSize: '5', keyword: id })).list.find((t) => String(t.team_id) === id)
      if (found) teams.set(id, found)
    }),
  )
  const teamOf = (o: Row) => teams.get(String(o.team_id))
  const alerts = orders.list.filter((o) => orderWait(o, teamOf(o), now)?.alert)
  const isOverdue = (o: Row) => !!orderWait(o, teamOf(o), now)?.overdue
  const overdue = alerts.filter(isOverdue)
  const ends = overdue.map((o) => teamOf(o)!.valid_end_time).sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
  return {
    overdue: { ids: overdue.map((o) => o.order_id), amount: overdue.reduce((sum, o) => sum + Number(o.pay_amount), 0), since: ends[0] ?? null },
    other: alerts.filter((o) => !isOverdue(o)).map((o) => o.order_id),
    partial: orders.total > orders.list.length || unknown.length > ONE_BY_ONE,
  }
}

/** 还没退出去的一共多少钱、最早一笔是什么时候付的：只有笔数看不出急不急。太多没查全就不说 */
export interface Owed {
  amount: number
  since: string | null
}
export async function findOwed(get: Get): Promise<Owed | null> {
  const { list, total } = await get<Page<Row>>(`/orders?${new URLSearchParams({ page: '1', pageSize: String(RECENT), status: 'WAIT_REFUND' })}`)
  if (!list.length || total > list.length) return null
  const paid = list.flatMap((o) => o.pay_time ?? []).sort((a, b) => new Date(a).getTime() - new Date(b).getTime())
  return { amount: list.reduce((sum, o) => sum + Number(o.pay_amount), 0), since: paid[0] ?? null }
}
