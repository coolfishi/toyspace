import type { Page } from '@/api'
import { needsTeam, orderWait, type PaidOrder, type WaitTeam } from '@/orderWait'

type Get = <T>(path: string) => Promise<T>
type Row = PaidOrder & { order_id: string }

/** 接口一页最多给这么多 */
const RECENT = 100
/** 不在两张名单里的队伍逐个查，最多查几个 */
const ONE_BY_ONE = 10

/**
 * 付了款却卡住的拼团单，只看最近 100 笔“支付完成”。
 * 单独购买的订单会一直是“支付完成”，所以不能直接数，要看队伍：
 * 先拿还在拼的和超时的两张名单，两边都没有的多半已成团，再逐个查。
 */
export async function findStuck(get: Get, now = new Date()): Promise<{ ids: string[]; partial: boolean }> {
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
  return {
    ids: orders.list.filter((o) => orderWait(o, teams.get(String(o.team_id)), now)?.alert).map((o) => o.order_id),
    partial: orders.total > orders.list.length || unknown.length > ONE_BY_ONE,
  }
}
