import { serverNow } from '@/utils/serverClock'
import { appConfig } from '@/config/env'
import type { Order } from '@/types'
import { teamEnded } from './format'

/** 订单号 → 第一次看到“退款处理中”的时间 */
export type RefundSeen = Record<string, number>

const KEY = `toyspace.${appConfig.mode}.refundSeen`
const KEEP = 50
/** 退款通常几分钟内完成，超过这么久就是慢了 */
const SLOW_MS = 30 * 60_000

export function readRefundSeen(): RefundSeen {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === 'number'))
  } catch {
    return {}
  }
}

export function saveRefundSeen(seen: RefundSeen) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(seen))
  } catch {
    /* 存不了就只按这次打开后算 */
  }
}

/** 新出现的记下时间，退完的去掉；没加载到的那几页沿用原来的 */
export function nextRefundSeen(before: RefundSeen, orders: Order[], now = serverNow()): RefundSeen {
  const listed = new Set(orders.map((o) => o.orderId))
  const waiting = orders.filter((o) => o.status === 'WAIT_REFUND').map((o) => [o.orderId, before[o.orderId] ?? now] as const)
  return Object.fromEntries([...waiting, ...Object.entries(before).filter(([id]) => !listed.has(id))].slice(0, KEEP))
}

/**
 * 退款是不是慢了。接口不给退款开始的时间：到期自动退的从截止时间算，
 * 自己申请的从第一次看到算。只会算短，不会把刚开始的说成慢
 */
export function isRefundSlow(o: Order, seen: RefundSeen, now = serverNow()): boolean {
  // 到期了却一直没开始退
  if (o.status === 'PAY_SUCCESS' && o.team && teamEnded(o, now)) return now - o.team.validEndTime > SLOW_MS
  if (o.status !== 'WAIT_REFUND') return false
  const expired = o.closeReason?.includes('到期') && o.team ? o.team.validEndTime : Infinity
  return now - Math.min(expired, seen[o.orderId] ?? Infinity) > SLOW_MS
}
