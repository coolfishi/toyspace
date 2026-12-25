export type Tone = 'warn' | 'violet' | 'ok' | 'danger' | 'muted'

/** 商城订单状态，按订单推进的顺序排 */
export const orderStatuses: Record<string, { label: string; tone: Tone }> = {
  CREATE: { label: '已创建', tone: 'muted' },
  PAY_WAIT: { label: '待付款', tone: 'warn' },
  PAY_SUCCESS: { label: '已付款', tone: 'violet' },
  DEAL_DONE: { label: '拼团成功', tone: 'ok' },
  WAIT_REFUND: { label: '退款处理中', tone: 'danger' },
  CLOSE: { label: '已关闭', tone: 'muted' },
}

interface OrderLike {
  status: string
  market_type?: number
  pay_time?: string | null
  settle_status?: number
  close_reason?: string | null
  refund_time?: string | null
}

/** 关闭原因里“已退款”这半句由状态标签说，这里只留为什么。没有别的原因就是空 */
export function refundReason(reason?: string | null): string {
  return (reason ?? '').replace(/，?已(自动)?退款$/, '')
}

/** 商城只给到期自动退的写原因。其余两种：付款晚了、结算被拒自动退的，和买家自己申请的 */
function refundCause(o: OrderLike): string {
  if (o.settle_status === undefined) return ''
  return Number(o.settle_status) === 2 ? '付款时拼团已结束' : '买家申请退单'
}

/** 还在退款的：付款早的等得最久，排前面（接口只会按最新的排） */
export function longestWaitFirst<T extends { pay_time?: string | null; order_time: string }>(orders: T[]): T[] {
  const at = (o: T) => new Date(o.pay_time ?? o.order_time).getTime()
  return [...orders].sort((a, b) => at(a) - at(b))
}

/** 列表里怎么写这笔订单：和买家在“我的订单”里看到的说法一致，客服对得上 */
export function orderView(o: OrderLike): { label: string; tone: Tone; note: string } {
  const base = orderStatuses[o.status] ?? { label: o.status, tone: 'muted' as Tone }
  // 查出来的数字可能是字符串
  const group = Number(o.market_type) === 1
  if (o.status === 'WAIT_REFUND') return { ...base, note: refundReason(o.close_reason) || refundCause(o) }
  if (o.status === 'CLOSE') {
    if (o.refund_time || o.close_reason?.includes('退款')) return { ...base, label: '已退款', note: refundReason(o.close_reason) }
    return { ...base, note: o.close_reason ?? '' }
  }
  // 单独购买的付完款就等发货，不用凑人
  if (['PAY_SUCCESS', 'DEAL_DONE'].includes(o.status) && o.market_type !== undefined && !group) return { ...base, label: '待发货', note: '' }
  // 正常结算的不用提，没结上的才写
  if (group && o.pay_time && Number(o.settle_status) === 0) return { ...base, note: '等待拼团结算' }
  if (group && o.pay_time && Number(o.settle_status) === 2) return { ...base, note: '拼团结算被拒' }
  return { ...base, note: '' }
}
