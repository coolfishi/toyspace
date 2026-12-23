import type { Tone } from '@/orderStatus'

export interface NotifyLike {
  notify_status: number
  notify_count: number
  notify_type: string | null
  notify_category: string | null
}

export const notifyStatus: Record<number, { label: string; tone: Tone }> = {
  0: { label: '待发送', tone: 'muted' },
  1: { label: '已送达', tone: 'ok' },
  2: { label: '待重试', tone: 'warn' },
  3: { label: '失败', tone: 'danger' },
}

/** 拼团服务第 6 次还发不出去就停（TradeTaskService：发送前次数大于 4 且失败，记为失败） */
const MAX_SENDS = 6

/**
 * 现在点按钮会发生什么：
 * now 是 HTTP 回调，点了马上发；queue 是失败的 MQ 消息，点了排到下一次零点；
 * null 是不用点：已送达，或者 MQ 本来就在排队，再点也不会提前。
 */
export function resendMode(t: NotifyLike): 'now' | 'queue' | null {
  if (t.notify_status === 1) return null
  if (t.notify_type !== 'MQ') return 'now'
  return t.notify_status === 3 ? 'queue' : null
}

/** 没送达的写清影响和接下来会怎样；已送达返回 null。拼团服务每天零点补发一次 */
export function notifyNote(t: NotifyLike): { effect: string; next: string } | null {
  if (t.notify_status === 1) return null
  let effect = ''
  if (t.notify_status > 1) {
    if (t.notify_category === 'trade_settlement' && t.notify_type === 'HTTP') effect = '队伍已成团，订单还停在“支付完成”'
    else if (t.notify_category === 'trade_unpaid2refund' || t.notify_category === 'trade_paid2refund') effect = '退出的名额还没放出来'
  }
  let next = '没发出去的，每天 0 点自动补发'
  if (t.notify_status === 2) next = `每天 0 点自动重试，还剩 ${Math.max(1, MAX_SENDS - t.notify_count)} 次`
  if (t.notify_status === 3) next = '已停止自动重试，要手动重发'
  return { effect, next }
}
