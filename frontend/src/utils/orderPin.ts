import type { Order } from '@/types'
import { payDeadline } from './payDeadline'

/**
 * 还能付款的订单提到最前面，先到期的在前：过了时限就关了，不能让人翻几屏才看到。
 * 提上来的在这次打开页面期间不再挪位置，付完、取消了也留在原处，免得刚点完就从眼前跑掉。
 */
export function nextPins(pins: string[], orders: Order[], limit: number, now = Date.now()): string[] {
  const fresh = orders
    .filter((o) => !pins.includes(o.orderId) && (payDeadline(o, limit, now)?.minutes ?? 0) > 0)
    .map((o) => ({ id: o.orderId, ends: Math.min(o.orderTime + limit * 60_000, o.team?.validEndTime ?? Infinity) }))
    .sort((a, b) => a.ends - b.ends)
    .map((x) => x.id)
  return fresh.length ? [...pins, ...fresh] : pins
}

/** 只改显示顺序；其余的照旧按下单时间排 */
export function pinnedFirst(orders: Order[], pins: string[]): Order[] {
  const top = pins.flatMap((id) => orders.find((o) => o.orderId === id) ?? [])
  return top.length ? [...top, ...orders.filter((o) => !pins.includes(o.orderId))] : orders
}
