import type { OrderPage } from '@/types'

/**
 * 静默刷新只换最新的一段：商城一次给的有上限，刷新途中也可能刚好翻出了更多。
 * 这一段之后已经显示的旧订单接着留在后面，不会从屏幕上消失。
 */
export function mergeRefreshed(shown: OrderPage, page: OrderPage): OrderPage {
  const last = page.orders[page.orders.length - 1]
  const at = last && page.hasMore ? shown.orders.findIndex((o) => o.orderId === last.orderId) : -1
  if (at < 0 || at === shown.orders.length - 1) return page
  return { orders: [...page.orders, ...shown.orders.slice(at + 1)], lastId: shown.lastId, hasMore: shown.hasMore }
}
