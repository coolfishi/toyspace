import { api } from '@/services'
import type { Order, Team, User } from '@/types'
import { readAwaited } from './orderNews'

/** 公开的拼团列表分不出哪个是自己的：从自己的订单里认。退掉的不算 */
export const teamsOf = (orders: Order[]) =>
  new Set(orders.flatMap((o) => (o.team && o.status !== 'CLOSE' && o.status !== 'WAIT_REFUND' ? o.team.teamId : [])))

export const markMine = <T extends Team>(teams: T[], joined: ReadonlySet<string>): T[] =>
  teams.map((t) => (joined.has(t.teamId) ? { ...t, isMine: true } : t))

const KEEP_MS = 15_000
let last: { who: string; at: number; ids: Promise<Set<string> | null> } | null = null

/** 自己正在参加的团；有订单在等时才查，查不到给 null。首页和商品页前后脚进来共用一次结果 */
export function joinedTeams(user: User | null): Promise<Set<string> | null> {
  if (!user || !Object.keys(readAwaited()).length) return Promise.resolve(new Set())
  if (last && last.who === user.userId && Date.now() - last.at < KEEP_MS) return last.ids
  const ids = api.listOrders(user, null, 20).then((page) => teamsOf(page.orders), () => null)
  const mine = (last = { who: user.userId, at: Date.now(), ids })
  // 没查到就不留着，下次重新查
  void ids.then((v) => {
    if (!v && last === mine) last = null
  })
  return ids
}

/** 等到了就用，超过这么久就算了 */
export const within = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((done) => setTimeout(() => done(null), ms))])
