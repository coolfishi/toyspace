import { fmtShortTime } from '@/api'
import { notifyOrders } from '@/notifyParams'
import type { Tone } from '@/orderStatus'

export interface NotifyLike {
  notify_status: number
  notify_count: number
  notify_type: string | null
  notify_category: string | null
  parameter_json?: string | null
}

export const notifyStatus: Record<number, { label: string; tone: Tone }> = {
  0: { label: '待发送', tone: 'muted' },
  1: { label: '已送达', tone: 'ok' },
  2: { label: '待重试', tone: 'warn' },
  3: { label: '失败', tone: 'danger' },
}

/** 发过几次；还没发的不写“0 次” */
export const sentText = (count: number) => (count ? `发送 ${count} 次` : '还没发送')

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
  const count = notifyOrders(t.parameter_json).length
  if (t.notify_status > 1) {
    if (t.notify_category === 'trade_settlement' && t.notify_type === 'HTTP') effect = `队伍已成团，${count > 1 ? `${count} 笔` : ''}订单还停在“已付款”`
    else if (t.notify_category === 'trade_unpaid2refund' || t.notify_category === 'trade_paid2refund') effect = '退出的名额还没放出来'
  }
  let next = '没发出去的，每天 0 点自动补发'
  if (t.notify_status === 2) next = `每天 0 点自动重试，还剩 ${Math.max(1, MAX_SENDS - t.notify_count)} 次`
  if (t.notify_status === 3) next = '已停止自动重试，要手动重发'
  return { effect, next }
}

/** 一串能重发的合起来看：点了什么时候发、发给谁、集中在什么时候、重发前先查什么 */
export function undelivered(list: (NotifyLike & { create_time: string })[]): { where: string; when: string; check: string; stuck: number } | null {
  if (list.length < 2) return null
  const settle = list.filter((t) => t.notify_status > 1 && t.notify_category === 'trade_settlement' && t.notify_type === 'HTTP')
  const mq = list.filter((t) => t.notify_type === 'MQ').length
  const http = list.length - mq
  const times = list.map((t) => new Date(t.create_time).getTime()).filter((t) => !Number.isNaN(t))
  const from = fmtShortTime(new Date(Math.min(...times)))
  const to = fmtShortTime(new Date(Math.max(...times)))
  const [fromDay] = from.split(' ')
  // 跨了几天时只写日期，短一些；同一天才写到几点
  const [toDay, toTime = ''] = to.split(' ')
  return {
    where: !mq ? '点了马上发给商城' : !http ? '点了排到 0 点，发给消息队列' : `${http} 条马上发给商城，${mq} 条 0 点发给消息队列`,
    when: !times.length ? '' : from === to ? `${from} 产生` : fromDay === toDay ? `${from} 到 ${toTime} 产生` : `${fromDay} 到 ${toDay} 产生`,
    /** 因此还停在“已付款”的订单一共几笔 */
    stuck: new Set(settle.flatMap((t) => notifyOrders(t.parameter_json))).size,
    check: `先确认${!mq ? '商城服务' : !http ? '消息队列' : '商城服务和消息队列'}正常，再重发`,
  }
}
