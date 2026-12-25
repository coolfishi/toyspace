import { serverNow } from '@/utils/serverClock'
import type { Order } from '@/types'
import { isRefunded, teamEnded } from './format'

export type OrderFilter = 'all' | 'pay' | 'team' | 'ship' | 'refund'

export const orderFilters: { id: OrderFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'pay', label: '待付款' },
  { id: 'team', label: '拼团中' },
  { id: 'ship', label: '待发货' },
  { id: 'refund', label: '退款' },
]

/** 和订单上写的状态对得上；没付款就关闭的、团结束了付不了的，哪类都不算，只在“全部”里 */
export function orderGroup(o: Order, now = serverNow()): Exclude<OrderFilter, 'all'> | null {
  switch (o.status) {
    case 'CREATE':
    case 'PAY_WAIT':
      // 团已经结束的付不了，不算待付款，免得角标催人去付
      return teamEnded(o, now) ? null : 'pay'
    case 'PAY_SUCCESS':
      if (teamEnded(o, now)) return 'refund'
      return o.purchaseType === 'single' || o.team?.state === 'done' ? 'ship' : 'team'
    case 'DEAL_DONE':
      return 'ship'
    case 'WAIT_REFUND':
      return 'refund'
    case 'CLOSE':
      return isRefunded(o) ? 'refund' : null
  }
}

export const inFilter = (o: Order, filter: OrderFilter, now = serverNow()) => filter === 'all' || orderGroup(o, now) === filter
