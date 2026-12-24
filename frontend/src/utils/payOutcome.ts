import type { Order } from '@/types'
import { formatPrice, isRefunded, teamEnded } from './format'

export type PayOutcome = {
  tone: 'success' | 'closed'
  title: string
  /** 最要紧的一句，加粗放在说明前面 */
  lead?: string
  detail: string
  /** 队伍座位：还在等人，或者已经凑齐 */
  seats?: { total: number; filled: number }
  /** 还在等人，可以邀请朋友 */
  waiting?: boolean
  /** 没付成也没扣钱，可以马上重新下单 */
  retry?: boolean
}

/** 付款后告诉买家结果如何；等人期间订单会变，每次刷新都重新算 */
export function payOutcome(o: Order, now = Date.now(), cancelled = false): PayOutcome {
  if (cancelled) {
    const why = o.closeReason && o.closeReason !== '已取消支付' ? `${o.closeReason}。` : '订单已关闭，没有扣款。'
    return { tone: 'closed', title: '已取消支付', detail: why, retry: true }
  }
  if (o.status === 'CLOSE') {
    // 付过款的订单关闭，是退款到账了
    if (isRefunded(o)) return { tone: 'closed', title: '已退款', detail: `${o.closeReason}。` }
    return {
      tone: 'closed',
      title: '订单已结束',
      detail: `${o.closeReason ? `${o.closeReason}。` : ''}想要的话可以重新下单。`,
      retry: true,
    }
  }
  const money = o.payAmount > 0 ? ` ¥${formatPrice(o.payAmount)} ` : '付的钱'
  if (o.status === 'WAIT_REFUND') {
    const expired = !!o.closeReason?.includes('到期')
    return { tone: 'closed', title: expired ? '没凑齐，正在退款' : '正在退款', detail: `${money}会原路退回，到账后订单状态会更新。`.trim() }
  }
  if (o.purchaseType === 'single') return { tone: 'success', title: '支付完成', detail: '订单已支付，等待发货。' }

  const total = o.teamProgress?.target ?? o.team?.targetCount
  const paid = o.teamProgress?.complete ?? o.team?.completeCount ?? 0
  if (o.status === 'DEAL_DONE' || o.team?.state === 'done') {
    return { tone: 'success', title: '拼团成功', detail: '人已凑齐，等待发货。', seats: total ? { total, filled: total } : undefined }
  }
  if (teamEnded(o, now)) {
    return { tone: 'closed', title: '拼团已结束', detail: `到期没有凑齐，${money.trimStart()}会自动原路退回。` }
  }
  if (total) {
    const left = Math.max(0, total - paid)
    return {
      tone: 'success',
      title: '支付完成',
      lead: left ? `还差 ${left} 人就成团` : undefined,
      detail: left ? '你的名额已锁定，到期没凑齐原路退款。' : '人已凑齐，马上成团。',
      seats: { total, filled: Math.min(total, paid) },
      waiting: left > 0,
    }
  }
  return { tone: 'success', title: '支付完成', detail: '订单已支付，可以在“我的订单”里查看。' }
}
