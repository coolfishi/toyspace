export interface ParamRow {
  label: string
  values: string[]
  /** 商城订单号，可以跳到链路追踪 */
  order?: boolean
}

const names: Record<string, string> = {
  teamId: '队伍',
  outTradeNoList: '商城订单',
  outTradeNo: '商城订单',
  orderId: '拼团订单',
  activityId: '活动',
  userId: '用户',
  type: '退单类型',
}
const types: Record<string, string> = {
  unpaid_unlock: '未付款，释放名额',
  paid_unformed: '已付款，未成团',
  paid_formed: '已付款，已成团',
}
const mask = (id: string) => (id.length <= 6 ? id : `${id.slice(0, 3)}***${id.slice(-3)}`)

/** 这条通知说的是哪几笔商城订单 */
export function notifyOrders(json: string | null | undefined): string[] {
  const values = paramRows(json ?? null)?.filter((r) => r.order).flatMap((r) => r.values.flatMap((v) => v.split(','))) ?? []
  return [...new Set(values.map((v) => v.trim()).filter((v) => /^\d{12}$/.test(v)))]
}

/** 把通知参数翻成能看懂的列表；不是普通 JSON 对象时返回 null，由页面原样显示 */
export function paramRows(json: string | null): ParamRow[] | null {
  let data: unknown
  try {
    data = JSON.parse(json ?? '')
  } catch {
    return null
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const text = (v: unknown) => (v !== null && typeof v === 'object' ? JSON.stringify(v) : String(v ?? '—'))
  const entries = Object.entries(data)
  const order = Object.keys(names)
  const rank = (k: string) => (order.includes(k) ? order.indexOf(k) : order.length)
  return entries
    .sort(([a], [b]) => rank(a) - rank(b))
    .map(([k, v]) => {
      const values = (Array.isArray(v) ? v : [v]).map(text)
      if (k === 'type') return { label: names[k], values: values.map((t) => types[t] ?? t) }
      if (k === 'userId') return { label: names[k], values: values.map(mask) }
      return { label: names[k] ?? k, values, order: k === 'outTradeNo' || k === 'outTradeNoList' }
    })
}
