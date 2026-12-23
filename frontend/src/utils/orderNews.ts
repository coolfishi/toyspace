import { appConfig } from '@/config/env'
import type { Order, OrderStatus } from '@/types'
import { isRefunded } from './format'

/** 上次看到时还没出结果的订单：在等成团，或者在等退款 */
export type Awaited = Record<string, OrderStatus>

// 演示和真实分开存，同一个域名下不会混
const KEY = `toyspace.${appConfig.mode}.orderAwaited`
const KEEP = 50

export function readAwaited(): Awaited {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as unknown
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Awaited) : {}
  } catch {
    return {}
  }
}

export function saveAwaited(a: Awaited) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(a))
  } catch {
    /* 存不了就只在停在页面上时提醒 */
  }
}

/** 记下还没出结果的；没加载到的那几页沿用原来的记录 */
export function nextAwaited(before: Awaited, orders: Order[]): Awaited {
  const listed = new Set(orders.map((o) => o.orderId))
  const waiting = orders.filter((o) => (o.status === 'PAY_SUCCESS' && !!o.team) || o.status === 'WAIT_REFUND')
  const rest = Object.entries(before).filter(([id]) => !listed.has(id))
  return Object.fromEntries([...waiting.map((o) => [o.orderId, o.status] as const), ...rest].slice(0, KEEP))
}

const byTeam = (o: Order) => /到期|结束/.test(o.closeReason ?? '')

/** 等到结果的订单。away 表示离开期间变的：自己申请的退款到账也要说（停在页面上时另有提示） */
export function settledSince(before: Awaited, orders: Order[], away: boolean): Order[] {
  return orders.filter((o) => {
    const was = before[o.orderId]
    if (was === 'PAY_SUCCESS') return o.status === 'DEAL_DONE' || (o.status === 'WAIT_REFUND' && byTeam(o)) || (isRefunded(o) && (away || byTeam(o)))
    return was === 'WAIT_REFUND' && away && isRefunded(o)
  })
}

export interface NewsLine {
  good: boolean
  title: string
  detail: string
}

export function newsLine(o: Order): NewsLine {
  if (o.status === 'DEAL_DONE') return { good: true, title: '拼团成功', detail: '人已凑齐，等待发货。' }
  const why = byTeam(o) ? '拼团没凑齐，' : ''
  if (o.status === 'WAIT_REFUND') return { good: false, title: '正在退款', detail: `${why}付的钱正在原路退回。` }
  return { good: false, title: '已退款', detail: `${why}付的钱已原路退回。` }
}
