import { serverNow } from '@/utils/serverClock'
import type { Order } from '@/types'
import { teamEnded, type TeamClock } from './format'

/** 快到时限了，标出来 */
const SOON_MINUTES = 5

export interface PayWindowView {
  /** 还剩几分钟能付；和商城一样按整分钟算，不足 1 分钟就付不了 */
  minutes: number
  soon: boolean
  text: string
}

/**
 * 没付款的订单还能付多久：下单后 limit 分钟内，拼团先到期的以拼团为准。
 * 算不出来（没有下单时间、不限时）返回 null，页面就不写。最后能不能付以商城返回为准。
 */
export function payDeadline(o: Pick<Order, 'status' | 'orderTime'> & TeamClock, limit: number, now = serverNow()): PayWindowView | null {
  if (o.status !== 'PAY_WAIT' && o.status !== 'CREATE') return null
  if (!(limit > 0) || !(o.orderTime > 0) || teamEnded(o, now)) return null
  const ends = Math.min(o.orderTime + limit * 60_000, o.team?.validEndTime ?? Infinity)
  // 手机时间比服务器慢时会算多，封顶
  const minutes = Math.min(limit, Math.floor((ends - now) / 60_000))
  if (minutes < 1) return { minutes: 0, soon: true, text: ends > now ? '付款时限马上到了' : '付款时限到了，稍后自动关闭' }
  return { minutes, soon: minutes <= SOON_MINUTES, text: `还剩 ${minutes} 分钟付款，超时关闭` }
}
