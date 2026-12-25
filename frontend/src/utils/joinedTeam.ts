import { serverNow } from '@/utils/serverClock'
import type { Order } from '@/types'
import { formatPrice, refundedByTeam, teamEnded } from './format'

export interface JoinedNote {
  /** 还算数的（在等付款、已成团）；退掉的是 false */
  going: boolean
  from: string
  head: string
  why: string
}

/** 点开的是自己下过单的团，但已经加不进去了：说清楚结果，不说“没找到”，免得又下一单 */
export function joinedNote(o: Order, now = serverNow()): JoinedNote | null {
  const team = o.team
  if (!team) return null
  const money = o.payAmount > 0 ? `付的 ¥${formatPrice(o.payAmount)} ` : '付的钱'
  if (o.status === 'WAIT_REFUND' || (o.status === 'PAY_SUCCESS' && teamEnded(o, now)) || (o.status === 'CLOSE' && o.closeReason?.includes('退款'))) {
    const back = o.status === 'CLOSE'
    const expired = o.status === 'PAY_SUCCESS' || refundedByTeam(o)
    return { going: false, from: expired ? '这个团到期没凑齐' : '你退出了这个团', head: back ? '已退款' : '正在退款', why: back ? `${money}已原路退回` : `${money}会原路退回` }
  }
  if (o.status === 'DEAL_DONE' || (o.status === 'PAY_SUCCESS' && team.state === 'done')) {
    return { going: true, from: '你在这个团里', head: '拼团成功', why: `${team.targetCount} 人都付款了，等待发货` }
  }
  const left = team.targetCount - team.completeCount
  if (o.status === 'PAY_SUCCESS' && left > 0) return { going: true, from: '你在这个团里', head: `就等 ${left} 人付款了`, why: '名额满了，不用再喊人' }
  return null
}
