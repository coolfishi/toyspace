import { serverNow } from '@/utils/serverClock'
import type { Order } from '@/types'
import { payDeadline } from './payDeadline'

/**
 * 要人动手的订单提到最前面：先是还能付款的，再是付了款、还在等人的（可以喊朋友），各自先到期的在前。
 * 过了时限付款就关了、没凑齐就退了，不能让人翻几屏才看到。
 * 提上来的在这次打开页面期间不再换先后，付完、成团、取消了也留在原处，免得刚点完就从眼前跑掉；
 * 只有新来的待付款订单会插到它们前面。
 */
export function nextPins(pins: string[], orders: Order[], limit: number, now = serverNow()): string[] {
  const fresh = orders.filter((o) => !pins.includes(o.orderId))
  const soonest = (list: Order[], ends: (o: Order) => number) => [...list].sort((a, b) => ends(a) - ends(b)).map((o) => o.orderId)
  const teamEnds = (o: Order) => o.team?.validEndTime ?? Infinity
  const unpaid = soonest(
    fresh.filter((o) => (payDeadline(o, limit, now)?.minutes ?? 0) > 0),
    (o) => Math.min(o.orderTime + limit * 60_000, teamEnds(o)),
  )
  const waiting = soonest(
    fresh.filter((o) => o.status === 'PAY_SUCCESS' && o.team?.state === 'open' && o.team.validEndTime > now),
    teamEnds,
  )
  return unpaid.length || waiting.length ? [...unpaid, ...pins, ...waiting] : pins
}

/** 这次才出现的订单：只有它们会被提到最前，已经摆出来的不挪 */
export function unseen(list: Order[], before: Order[]): Order[] {
  const shown = new Set(before.map((o) => o.orderId))
  return list.filter((o) => !shown.has(o.orderId))
}

/** 只改显示顺序；其余的照旧按下单时间排 */
export function pinnedFirst(orders: Order[], pins: string[]): Order[] {
  const top = pins.flatMap((id) => orders.find((o) => o.orderId === id) ?? [])
  return top.length ? [...top, ...orders.filter((o) => !pins.includes(o.orderId))] : orders
}
