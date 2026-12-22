export type Tone = 'warn' | 'violet' | 'ok' | 'danger' | 'muted'

/** 商城订单状态，按订单推进的顺序排 */
export const orderStatuses: Record<string, { label: string; tone: Tone }> = {
  CREATE: { label: '已创建', tone: 'muted' },
  PAY_WAIT: { label: '待支付', tone: 'warn' },
  PAY_SUCCESS: { label: '支付完成', tone: 'violet' },
  DEAL_DONE: { label: '拼团成功', tone: 'ok' },
  WAIT_REFUND: { label: '退款处理中', tone: 'danger' },
  CLOSE: { label: '已关闭', tone: 'muted' },
}
