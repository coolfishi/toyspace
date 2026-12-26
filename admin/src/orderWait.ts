import type { Tone } from '@/orderStatus'
import { seats } from '@/seats'
import { sinceText } from '@/trace/gap'
import { STUCK_MS } from '@/trace/timeline'

export interface PaidOrder {
  status: string
  market_type: number
  team_id: string | null
  settle_status: number
  pay_time: string | null
}

export interface WaitTeam {
  team_id: string
  status: number
  target_count: number
  lock_count: number
  complete_count: number
  valid_end_time: string
}

/** 列表里位置窄，只写到最大的单位：“7 小时 12 分”写成“7 小时” */
export const about = (from: string | null, now: Date) => sinceText(from, now).split(' ').slice(0, 2).join(' ')

/** 付了款还没结果的拼团单，要看队伍才知道是在凑人还是卡住了 */
export const needsTeam = (o: PaidOrder) => o.status === 'PAY_SUCCESS' && Number(o.market_type) === 1 && Number(o.settle_status) === 1 && !!o.team_id

/**
 * “已付款”的拼团单在等什么。alert 是不正常的，要人去看。
 * overdue 是其中到期很久还没退款的。label 是买家在“我的订单”里看到的标签，查到队伍才说得准。不是这种订单，或者还没查到队伍，返回 null。时限和链路追踪一致
 */
export function orderWait(o: PaidOrder, team: WaitTeam | undefined, now: Date): { text: string; alert: boolean; overdue?: boolean; label?: string; tone?: Tone } | null {
  if (o.status !== 'PAY_SUCCESS' || Number(o.market_type) !== 1) return null
  if (Number(o.settle_status) === 0) {
    const late = !!o.pay_time && now.getTime() - new Date(o.pay_time).getTime() > STUCK_MS
    return late ? { text: `付款 ${about(o.pay_time, now)}，没计入拼团`, alert: true } : null
  }
  if (!team || !needsTeam(o)) return null
  const status = Number(team.status)
  if (status === 1 || status === 3) return { text: '已成团，订单还没更新', alert: true, label: '拼团成功', tone: 'ok' }
  const past = now.getTime() - new Date(team.valid_end_time).getTime()
  if (past > STUCK_MS) return { text: `到期 ${about(team.valid_end_time, now)}，还没退款`, alert: true, overdue: true }
  if (past >= 0 || status === 2) return { text: '没凑齐，会自动退款', alert: false, label: '等待退款' }
  const { vacant, unpaid } = seats(team)
  return { text: vacant ? `还差 ${vacant} 人` : `等 ${Math.max(1, unpaid)} 人付款`, alert: false, label: '拼团中' }
}
