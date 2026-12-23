import { appConfig } from '@/config/env'
import type { Order } from '@/types'

/** 上次看到时，每笔在等人的订单里有哪些朋友付了款（脱敏后的名字） */
export type Joined = Record<string, string[]>

const KEY = `toyspace.${appConfig.mode}.teamJoined`
const KEEP = 50

export function readJoined(): Joined {
  try {
    const raw = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    return Object.fromEntries(Object.entries(raw).filter(([, v]) => Array.isArray(v))) as Joined
  } catch {
    return {}
  }
}

export function saveJoined(j: Joined) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(j))
  } catch {
    /* 存不了就只在停在页面上时提醒 */
  }
}

const waiting = (o: Order) => o.status === 'PAY_SUCCESS' && o.team?.state === 'open'
const friends = (o: Order) => (o.team?.members ?? []).filter((m) => !m.isMe && m.paid).map((m) => m.label)

/** 没加载到的那几页沿用原来的记录 */
export function nextJoined(before: Joined, orders: Order[]): Joined {
  const listed = new Set(orders.map((o) => o.orderId))
  const rest = Object.entries(before).filter(([id]) => !listed.has(id))
  return Object.fromEntries([...orders.filter(waiting).map((o) => [o.orderId, friends(o)] as const), ...rest].slice(0, KEEP))
}

/** 又有谁付款加入了；第一次见到的订单不算，凑齐的另有成团提示 */
export function joinedSince(before: Joined, orders: Order[]): { order: Order; labels: string[] }[] {
  return orders.flatMap((order) => {
    const known = before[order.orderId]
    if (!known || !waiting(order)) return []
    // 名字脱敏后可能重名，一个抵一个
    const left = [...known]
    const labels = friends(order).filter((l) => {
      const i = left.indexOf(l)
      if (i >= 0) left.splice(i, 1)
      return i < 0
    })
    return labels.length ? [{ order, labels }] : []
  })
}
