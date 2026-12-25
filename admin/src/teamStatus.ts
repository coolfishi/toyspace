import type { Tone } from '@/orderStatus'
import { STUCK_MS } from '@/trace/timeline'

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
  // 后端叫“失败”：成了团，后来成员一个个都退了单。已经了结，不用红色
  2: { label: '全部退单', tone: 'muted' },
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
  if (key === 'timeout') return { ...base, note: '没有要退的钱', alert: false, remain: '', soon: false }
  // 成团后每退一人，付款人数减一
  const gone = t.target_count - t.complete_count
  if (key === '3' && gone > 0) return { ...base, note: `${gone} 人退了单`, alert: false, remain: '', soon: false }
  return { ...base, note: '', alert: false, remain: '', soon: false }
}

/** 回给买家的一句话：还差几人、什么时候截止、钱怎么退。own 是这个买家自己那笔的状态（0 没付、1 付了、2 退了） */
export function teamReply(t: TeamLike, now: number, own?: number): string {
  if (own === 2) return '这笔已经退单了，付过的钱会原路退回。'
  const d = new Date(t.valid_end_time)
  const p = (n: number) => String(n).padStart(2, '0')
  const at = `${d.getMonth() + 1} 月 ${d.getDate()} 日 ${p(d.getHours())}:${p(d.getMinutes())}`
  const over = d.getTime() <= now
  if (Number(t.status) === 0 && !over) {
    const need = Math.max(0, t.target_count - t.complete_count)
    // 占了名额没付款的，不把买家自己算进去
    const holding = Math.max(0, t.lock_count - t.complete_count - (own === 0 ? 1 : 0))
    const held = holding ? `（其中 ${holding} 人占了名额还没付款）` : ''
    const paid = t.complete_count ? `已有 ${t.complete_count} 人付款，${own === 0 ? '算上你' : ''}还差 ${need} 人` : `还没有人付款，要 ${need} 人付款才成团`
    return `${own === 0 ? '你这笔还没付款，付了款才算数。' : ''}你的团 ${t.target_count} 人成团，${paid}${held}，${at} 截止。到时没凑齐会自动退款，钱原路退回。`
  }
  if (own === 0) return `你的团 ${at} 已经截止，这笔没有付款，不会扣钱。`
  if (Number(t.status) === 0 && t.complete_count && now - d.getTime() > STUCK_MS)
    return `你的团到 ${at} 没有凑齐 ${t.target_count} 人，自动退款比平时慢。可以打开“我的订单”，在这笔订单上点“申请退单”，钱会原路退回。`
  if (Number(t.status) === 0) return `你的团到 ${at} 没有凑齐 ${t.target_count} 人，${t.complete_count ? '系统会自动退款，钱原路退回' : '付过的钱已经原路退款'}。`
  if (Number(t.status) === 1 || Number(t.status) === 3) return `你的团已经凑齐 ${t.target_count} 人，拼团成功，等待发货。`
  return '你的团拼成过，后来成员都退了单，付过的钱会原路退回。'
}

/** 还有空位、没到期的团：跟在回话后面的邀请链接，和商城“邀请朋友”给的是同一个地址 */
export function teamInvite(t: TeamLike & { team_id: string }, now: number, goodsId: string | undefined, origin: string): string {
  if (!goodsId || Number(t.status) !== 0 || new Date(t.valid_end_time).getTime() <= now || t.lock_count >= t.target_count) return ''
  return `${origin}/products/${encodeURIComponent(goodsId)}?team=${encodeURIComponent(t.team_id)}`
}
