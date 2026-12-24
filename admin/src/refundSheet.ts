import { fmtTime } from './api'
import { orderView } from './orderStatus'

interface RefundOrder {
  order_id: string
  product_name: string
  pay_amount: number
  pay_time: string | null
  status: string
  market_type: number
  settle_status: number
  close_reason: string | null
}

/** 贴到表格里会当成数字：0 开头的订单号要写成文字，不然少一位，在支付宝里查不到 */
const idCell = (id: string) => (id.startsWith('0') ? `="${id}"` : id)
/** 名称里的换行、制表符会把表格撑乱 */
const text = (s: string) => s.replace(/\s+/g, ' ').trim()

/** 没退出去的订单清单：制表符分列，直接贴进表格。订单号就是支付宝后台的“商户订单号” */
export function refundSheet(orders: RefundOrder[]): string {
  const rows = orders.map((o) => [idCell(o.order_id), Number(o.pay_amount).toFixed(2), fmtTime(o.pay_time), text(orderView(o).note), text(o.product_name)])
  return [['商户订单号', '金额', '付款时间', '退款原因', '商品'], ...rows].map((r) => r.join('\t')).join('\n')
}
