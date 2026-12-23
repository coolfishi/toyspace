import type { Order } from '@/types'
import { teamEnded } from './format'

export type PayOutcome = {
  tone: 'success' | 'closed'
  title: string
  detail: string
  /** 队伍座位：还在等人，或者已经凑齐 */
  seats?: { total: number; filled: number }
  /** 还在等人，可以邀请朋友 */
  waiting?: boolean
}

/** 付款后告诉买家结果如何；等人期间订单会变，每次刷新都重新算 */
export function payOutcome(o: Order, now = Date.now(), cancelled = false): PayOutcome {
  if (cancelled) {
    const why = o.closeReason && o.closeReason !== '已取消支付' ? `${o.closeReason}。` : '订单已关闭，没有扣款。想要的话可以重新下单。'
    return { tone: 'closed', title: '已取消支付', detail: why }
  }
  if (o.status === 'CLOSE') {
    // 付过款的订单关闭，是退款到账了
    if (o.closeReason?.includes('退款')) return { tone: 'closed', title: '已退款', detail: `${o.closeReason}。` }
    return {
      tone: 'closed',
      title: '订单已结束',
      detail: o.closeReason ? `${o.closeReason}。想要的话可以重新下单。` : '想要的话可以重新下单。',
    }
  }
  if (o.status === 'WAIT_REFUND') {
    return { tone: 'closed', title: '正在退款', detail: '付的钱会原路退回，到账后“我的订单”里的状态会更新。' }
  }
  if (o.purchaseType === 'single') return { tone: 'success', title: '支付完成', detail: '订单已支付，等待发货。' }

  const total = o.teamProgress?.target ?? o.team?.targetCount
  const paid = o.teamProgress?.complete ?? o.team?.completeCount ?? 0
  if (o.status === 'DEAL_DONE' || o.team?.state === 'done') {
    return { tone: 'success', title: '拼团成功', detail: '人已凑齐，等待发货。', seats: total ? { total, filled: total } : undefined }
  }
  if (teamEnded(o, now)) {
    return { tone: 'closed', title: '拼团已结束', detail: '到期没有凑齐，付的钱会自动原路退回。' }
  }
  if (total) {
    const left = Math.max(0, total - paid)
    return {
      tone: 'success',
      title: '支付完成',
      detail: left ? `名额已锁定，还差 ${left} 人成团。到期没凑齐会原路退款。` : '人已凑齐，马上成团。',
      seats: { total, filled: Math.min(total, paid) },
      waiting: left > 0,
    }
  }
  return { tone: 'success', title: '支付完成', detail: '订单已支付，可以在“我的订单”里查看。' }
}
