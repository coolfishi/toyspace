import { serverNow } from '@/utils/serverClock'
import type { Order, Product } from '@/types'

/** 整数不带小数，否则两位小数；先取到分，去掉相减留下的误差 */
export function formatPrice(value: number): string {
  const cents = Number(value.toFixed(2))
  const [yuan, fen] = (Number.isInteger(cents) ? String(cents) : cents.toFixed(2)).split('.')
  // 上千的每三位加逗号，一眼看出量级
  return groupDigits(yuan) + (fen ? `.${fen}` : '')
}

/** 商品名去掉系列前缀后的角色名，例如“POP UP PARADE 五条悟” → “五条悟” */
export function characterName(product: Pick<Product, 'name'>): string {
  const parts = product.name.trim().split(/\s+/)
  return parts[parts.length - 1] || product.name
}

export function formatDateTime(ms: number): string {
  if (!ms) return ''
  const d = new Date(ms)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/** 剩余时间 → HH:MM:SS，超过一天显示天数 */
export function formatCountdown(remainingMs: number): string {
  if (remainingMs <= 0) return '00:00:00'
  const total = Math.floor(remainingMs / 1000)
  const days = Math.floor(total / 86400)
  const pad = (n: number) => String(n).padStart(2, '0')
  const hms = `${pad(Math.floor((total % 86400) / 3600))}:${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`
  return days > 0 ? `${days} 天 ${hms}` : hms
}

/** 不到半小时就截止，倒计时要醒目 */
export function endsSoon(remainingMs: number): boolean {
  return remainingMs > 0 && remainingMs <= 30 * 60_000
}

export interface StatusView {
  label: string
  tone: 'wait' | 'paid' | 'done' | 'refund' | 'closed'
  note?: string
}

/** 只看队伍有没有结束时，用得到的几项 */
export interface TeamClock {
  team?: Pick<NonNullable<Order['team']>, 'state' | 'validEndTime'>
}

/** 队伍到期没凑齐；接口还没刷新时按截止时间判断 */
export function teamEnded(order: TeamClock, now = serverNow()): boolean {
  const team = order.team
  return !!team && (team.state === 'failed' || (team.state === 'open' && team.validEndTime <= now))
}

/** 还空着几个位子。各处“还差几人”都按它算：占了位还没付款的，再喊人也补不上，要另外说 */
export function openSeats(team: { targetCount: number; lockCount: number; completeCount: number }): number {
  return Math.max(0, team.targetCount - Math.max(team.lockCount, team.completeCount))
}

/** 付过款、退完了才关闭的订单 */
export function isRefunded(order: Order): boolean {
  return order.status === 'CLOSE' && !!order.closeReason?.includes('退款')
}

export function orderStatusView(order: Order, now = serverNow()): StatusView {
  switch (order.status) {
    case 'CREATE':
    case 'PAY_WAIT':
      // 队伍已经结束，付款会被拒绝，不能再让人去付
      if (teamEnded(order, now)) return { label: '待付款', tone: 'closed', note: '拼团已结束，不用再付款；取消后可以重新下单' }
      return { label: '待付款', tone: 'wait', note: '还没付款，可以继续付款或取消订单' }
    case 'PAY_SUCCESS':
      if (teamEnded(order, now)) {
        // 商城一分多钟后自动退：标签先换掉，别和还在拼的一样
        return { label: '等待退款', tone: 'refund', note: '拼团到期没凑齐，会自动退款，不用申请' }
      }
      // 人齐了，只是商城还没收到拼团服务的通知（失败时要等到 0 点补发）：对买家来说就是成了
      if (order.team?.state === 'done') return { label: '拼团成功', tone: 'done', note: '已成团，等待发货' }
      if (order.teamProgress) {
        const { complete, target } = order.teamProgress
        // 买家最想知道成没成团，标签直接说，和筛选按钮同一个词
        return { label: '拼团中', tone: 'paid', note: `已有 ${complete}/${target} 人付款` }
      }
      return order.purchaseType === 'single' ? { label: '待发货', tone: 'paid', note: '已付款，单独购买' } : { label: '已付款', tone: 'paid' }
    case 'DEAL_DONE':
      return {
        label: order.purchaseType === 'single' ? '待发货' : '拼团成功',
        tone: 'done',
        note: order.purchaseType === 'single' ? '已付款，单独购买' : '已成团，等待发货',
      }
    case 'WAIT_REFUND':
      return {
        label: '退款处理中',
        tone: 'refund',
        note: order.closeReason?.includes('到期') ? '没凑齐，正在退款，一般几分钟退回' : '一般几分钟退回，这里会自动更新',
      }
    case 'CLOSE':
      if (isRefunded(order)) {
        // 标签已经写了“已退款”，说明里只留原因
        const why = order.closeReason?.replace(/，?已(自动)?退款$/, '')
        return { label: '已退款', tone: 'closed', note: why ? `${why}，已原路退回` : '付的钱已原路退回' }
      }
      return { label: '已关闭', tone: 'closed', note: order.closeReason }
  }
}

export function canRefund(order: Order): boolean {
  return order.status === 'PAY_WAIT' || order.status === 'CREATE' || order.status === 'PAY_SUCCESS' || order.status === 'DEAL_DONE'
}

export function groupDigits(n: number | string): string {
  return String(n).replace(/\B(?=(\d{3})+$)/g, ',')
}

/** 拼团没凑齐退的，不是买家自己申请的 */
export const refundedByTeam = (o: Order) => /到期|结束/.test(o.closeReason ?? '')

/** 退款怎么说：付款结果和订单提示用同一套 */
export function refundLine(o: Order): { title: string; detail: string } {
  const why = refundedByTeam(o) ? '没凑齐，' : ''
  const money = o.payAmount > 0 ? `付的 ¥${formatPrice(o.payAmount)} ` : '付的钱'
  if (o.status === 'WAIT_REFUND') return { title: `${why}正在退款`, detail: `${money}正在原路退回，到账后订单状态会更新。` }
  return { title: `${why}已退款`, detail: `${money}已原路退回。` }
}
