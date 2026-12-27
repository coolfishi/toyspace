import { serverNow } from '@/utils/serverClock'
import { appConfig } from '@/config/env'
import { api } from '@/services'
import type { Order, Team, User } from '@/types'
import { readAwaited } from './orderNews'
import { payDeadline } from './payDeadline'

/** 公开的拼团列表分不出哪个是自己的：从自己的订单里认。退掉的不算 */
export const teamsOf = (orders: Order[]) =>
  new Set(orders.flatMap((o) => (o.team && o.status !== 'CLOSE' && o.status !== 'WAIT_REFUND' ? o.team.teamId : [])))

/** 订单关了或退了，已经不在里面的团；同一个团后来又参加了的不算 */
export function leftOf(orders: Order[]): Set<string> {
  const still = teamsOf(orders)
  return new Set(orders.flatMap((o) => (o.team && !still.has(o.team.teamId) ? [o.team.teamId] : [])))
}

/** 退出来的团不再标成自己的；人也满了或到期的（多半是散了），不留在列表里 */
export const withoutLeft = <T extends Team>(teams: T[], left: ReadonlySet<string>, now = serverNow()): T[] =>
  teams.flatMap((t) => (!t.isMine || !left.has(t.teamId) ? [t] : t.lockCount < t.targetCount && t.validEndTime > now ? [{ ...t, isMine: false }] : []))

export const markMine = <T extends Team>(teams: T[], joined: ReadonlySet<string>): T[] =>
  teams.map((t) => (joined.has(t.teamId) ? { ...t, isMine: true } : t))

/** 占了名额还没付款、现在还能付的，快到时限的在前 */
export const unpaidOf = (orders: Order[], limit: number, now = serverNow()): Order[] =>
  orders.filter((o) => (payDeadline(o, limit, now)?.minutes ?? 0) > 0).sort((a, b) => a.orderTime - b.orderTime)

/** 占了名额、付款时限已过、商城还没来得及关掉的团：付不了，也不该再叫朋友进来 */
export const lapsedOf = (orders: Order[], limit: number, now = serverNow()): Set<string> =>
  new Set(orders.flatMap((o) => (o.team && payDeadline(o, limit, now)?.minutes === 0 ? [o.team.teamId] : [])))

/** 付过款、还在等人的团，快到期的在前。名额占满、只等别人付款的不算，没有人可以再喊 */
export const waitingOf = (orders: Order[], now = serverNow()): Order[] =>
  orders
    .filter((o) => o.status === 'PAY_SUCCESS' && o.team?.state === 'open' && o.team.validEndTime > now && o.team.lockCount < o.team.targetCount)
    .sort((a, b) => a.team!.validEndTime - b.team!.validEndTime)

const KEEP_MS = 15_000
let last: { key: string; at: number; orders: Promise<Order[] | null> } | null = null

/**
 * 自己最近的订单；有订单在等（付款、成团、退款）时才查，查不到给 null。
 * 首页和商品页前后脚进来共用一次结果；刚下过单时用 fresh 重新查。
 */
export function recentOrders(user: User | null, fresh = false): Promise<Order[] | null> {
  if (!user || !Object.keys(readAwaited()).length) {
    known = null
    return Promise.resolve([])
  }
  // 等着的订单变了（例如刚在订单页付完）也重新查
  const key = user.userId + JSON.stringify(readAwaited())
  if (!fresh && last && last.key === key && Date.now() - last.at < KEEP_MS) return last.orders
  const orders = api.listOrders(user, null, 20).then((page) => page.orders, () => null)
  const mine = (last = { key, at: Date.now(), orders })
  // 没查到就不留着，下次重新查
  void orders.then((v) => {
    if (v) {
      known = { who: user.userId, orders: v }
      saveBusy(user.userId, v)
    }
    else if (last === mine) last = null
  })
  return orders
}

/** 上次查到的：换页回来先按它显示，按钮不会先是“发起拼团”再跳成“去付款” */
let known: { who: string; orders: Order[] } | null = null
export const knownOrders = (user: User | null): Order[] => (user && known?.who === user.userId ? known.orders : [])

// 哪几件商品有单要付、有团在等人：只用来在加载时留出那排按钮的位置，记错了也不影响按钮本身
const BUSY_KEY = `toyspace.${appConfig.mode}.busyGoods`
export function saveBusy(who: string, orders: Order[]) {
  const goods = [...new Set([...unpaidOf(orders, appConfig.payTimeoutMinutes), ...waitingOf(orders)].map((o) => o.productId))]
  try {
    window.localStorage.setItem(BUSY_KEY, JSON.stringify({ who, goods }))
  } catch {
    /* 存不了就不预留 */
  }
}
/** 这件商品多半会多一排“去付款”或“邀请朋友”。查到过就按查到的，刚打开网页就按上次记的 */
export function busyAhead(user: User | null, goodsId: string): boolean {
  if (!user || !Object.keys(readAwaited()).length) return false
  try {
    const raw = JSON.parse(window.localStorage.getItem(BUSY_KEY) ?? 'null') as { who?: string; goods?: unknown } | null
    return raw?.who === user.userId && Array.isArray(raw.goods) && raw.goods.includes(goodsId)
  } catch {
    return false
  }
}

/** 自己正在参加的团，查不到给 null */
export const joinedTeams = (user: User | null): Promise<Set<string> | null> => recentOrders(user).then((o) => o && teamsOf(o))

/** 等到了就用，超过这么久就算了 */
export const within = <T>(p: Promise<T>, ms: number): Promise<T | null> =>
  Promise.race([p, new Promise<null>((done) => setTimeout(() => done(null), ms))])
