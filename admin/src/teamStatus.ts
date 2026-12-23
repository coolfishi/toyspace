import type { Tone } from '@/orderStatus'

export interface TeamLike {
  target_count: number
  lock_count: number
  complete_count: number
  status: number
  valid_end_time: string
}

export const teamStatus: Record<string, { label: string; tone: Tone }> = {
  0: { label: '拼团中', tone: 'violet' },
  timeout: { label: '已超时', tone: 'muted' },
  1: { label: '已成团', tone: 'ok' },
  2: { label: '已失败', tone: 'danger' },
  3: { label: '已成团（含退单）', tone: 'ok' },
}

/** 和商城一致：剩半小时以内算快结束 */
const SOON_MS = 30 * 60_000

export function remainText(ms: number): string {
  const m = Math.floor(ms / 60_000)
  if (m < 1) return '不到 1 分钟'
  if (m < 60) return `${m} 分钟`
  const h = Math.floor(m / 60)
  if (h < 24) return m % 60 ? `${h} 小时 ${m % 60} 分` : `${h} 小时`
  return h % 24 ? `${Math.floor(h / 24)} 天 ${h % 24} 小时` : `${Math.floor(h / 24)} 天`
}

/** 还在拼的按截止时间排，最急的在前（接口只会按最新的排） */
export function soonestFirst<T extends Pick<TeamLike, 'valid_end_time'>>(teams: T[]): T[] {
  return [...teams].sort((a, b) => new Date(a.valid_end_time).getTime() - new Date(b.valid_end_time).getTime())
}

/** 超时了钱还没退完：付款人数会随退款减到 0 */
export const isRefundLeft = (t: TeamLike, now: number) => teamView(t, now).alert

/** 已超时的：钱还没退完的提到前面，等得最久的在最前；其余保持原来的顺序 */
export function refundLeftFirst<T extends TeamLike>(teams: T[], now: number): T[] {
  return [...soonestFirst(teams.filter((t) => isRefundLeft(t, now))), ...teams.filter((t) => !isRefundLeft(t, now))]
}

/** 接口一页最多给这么多；还在拼的、已超时的一次拿满，才排得出谁最急 */
export const MAX_PAGE = 100

/**
 * 一个队伍现在怎么样。
 * remain 只有还在拼的才有；note 说还差什么；alert 是要人留意的：
 * 退款会让付款人数减下来，所以超时了付款人数还不是 0，就是钱还没退完。
 */
export function teamView(t: TeamLike, now: number) {
  const left = new Date(t.valid_end_time).getTime() - now
  const key = Number(t.status) === 0 && left <= 0 ? 'timeout' : String(t.status)
  const base = teamStatus[key] ?? { label: key, tone: 'muted' as Tone }
  const unpaid = Math.max(0, t.lock_count - t.complete_count)
  const vacant = Math.max(0, t.target_count - t.lock_count)
  if (key === '0') {
    const note = [unpaid && `${unpaid} 人待付`, vacant && `还差 ${vacant} 人`].filter(Boolean).join('，')
    return { ...base, note, alert: false, remain: remainText(left), soon: left <= SOON_MS }
  }
  if (key === 'timeout' && t.complete_count > 0) {
    return { ...base, tone: 'warn' as Tone, note: `${t.complete_count} 人等退款`, alert: true, remain: '', soon: false }
  }
  return { ...base, note: '', alert: false, remain: '', soon: false }
}
